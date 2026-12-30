/* NETLAB — DHCPv6 (stateful).
   Un routeur peut servir des adresses IPv6 depuis un pool (ipv6 dhcp pool + ipv6 dhcp server sur
   l'interface). Un client (interface routeur « ipv6 address dhcp » ou hôte en mode DHCPv6) obtient
   une adresse d'un serveur joignable sur le même lien. Attribution calculée et stable par MAC.
   Tout est simulé en local (pas d'échange SOLICIT/ADVERTISE/REQUEST/REPLY réel). */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype, V6 = G.NLV6;
  const net6 = (G.NLW7 && G.NLW7.net6) || function (ip, plen) { const b = V6.toBig(ip); const mask = ((1n << 128n) - 1n) ^ ((1n << BigInt(128 - plen)) - 1n); return V6.fromBig(b & mask); };

  // Trouve un serveur DHCPv6 sur le même lien L2 que l'interface du client.
  P._dhcp6ServerOnLink = function (dev, ifc4) {
    for (const e of this.l2Endpoints(dev, ifc4)) {
      const sp = e.dev.ports && e.dev.ports[e.iface.key];
      if (sp && sp.dhcp6server && e.dev.dhcp6Pools && e.dev.dhcp6Pools[sp.dhcp6server]) {
        const pool = e.dev.dhcp6Pools[sp.dhcp6server];
        if (pool.prefix) return { srv: e.dev, pool, srvLL: V6.linkLocal(e.iface.mac) };
      }
    }
    return null;
  };
  // Bail stable par MAC (préfixe du pool + identifiant croissant).
  P._dhcp6Alloc = function (srv, pool, mac) {
    srv._dhcp6Leases = srv._dhcp6Leases || {};
    if (srv._dhcp6Leases[mac]) return srv._dhcp6Leases[mac];
    const base = V6.toBig(net6(pool.prefix, pool.plen));
    const idx = Object.keys(srv._dhcp6Leases).length;
    const lease = { ip: V6.fromBig(base + BigInt(0x1000 + idx)), plen: pool.plen, dns: pool.dns, domain: pool.domain || '', mac };
    srv._dhcp6Leases[mac] = lease; return lease;
  };

  // Serveur DHCPv6 central atteint via un relais (ipv6 dhcp relay destination) sur le routeur du lien.
  // Le serveur choisit le pool par l'adresse du lien (link-address), comme un giaddr IPv6.
  P._dhcp6ServerViaRelay = function (dev, ifc4) {
    for (const e of this.l2Endpoints(dev, ifc4)) {
      const rt = e.dev; if (!rt || rt.type !== 'router') continue;
      const rp = rt.ports[e.iface.key]; if (!rp || !rp.relay6 || !rp.ip6) continue;
      const linkAddr = rp.ip6, dest = rp.relay6;
      const srv = Object.values(this.devices).find(d => d.dhcp6Pools && Object.keys(d.dhcp6Pools).length && this.ownsIP6(d, dest));
      if (!srv) continue;
      const reach = this.ping6(rt.id, dest); // joignabilité L3 relais → serveur
      if (!reach || reach.status !== 'reply') continue;
      const pool = Object.values(srv.dhcp6Pools).find(p => p.prefix && net6(p.prefix, p.plen) === net6(linkAddr, p.plen));
      if (!pool) continue;
      return { srv, pool, srvLL: V6.linkLocal(e.iface.mac), relay: true, via: rt.name };
    }
    return null;
  };

  // Interfaces routeur en « ipv6 address dhcp » : attribution à chaque recalcul.
  P.computeDhcpv6 = function () {
    for (const r of Object.values(this.devices)) {
      if (r.type !== 'router') continue;
      for (const p of r.portOrder) {
        const P2 = r.ports[p];
        if (!P2.ip6dhcp) continue;
        if (!this.portUp(r.id, p)) { P2.ip6 = ''; P2.plen6 = 0; continue; }
        const ifc4 = this.l3Ifaces(r).find(i => i.key === p);
        const s = ifc4 && (this._dhcp6ServerOnLink(r, ifc4) || this._dhcp6ServerViaRelay(r, ifc4));
        if (s) { const l = this._dhcp6Alloc(s.srv, s.pool, P2.mac); P2.ip6 = l.ip; P2.plen6 = l.plen; if (l.dns) P2.dns6 = l.dns; if (l.domain) P2.domain6 = l.domain; }
        else { P2.ip6 = ''; P2.plen6 = 0; }
      }
    }
  };

  // Demande DHCPv6 d'un hôte (déclenchée par la GUI, comme SLAAC). Retourne true si une adresse est obtenue.
  P.dhcpv6Request = function (dev) {
    if (!NL.isHost(dev.type)) return false;
    const ifc4 = this.l3Ifaces(dev)[0];
    if (!ifc4 || !ifc4.up) { dev.ip6 = ''; dev.plen6 = 0; return false; }
    const s = this._dhcp6ServerOnLink(dev, ifc4) || this._dhcp6ServerViaRelay(dev, ifc4);
    if (!s) { dev.ip6 = ''; dev.plen6 = 0; return false; }
    const l = this._dhcp6Alloc(s.srv, s.pool, ifc4.mac);
    dev.ip6 = l.ip; dev.plen6 = l.plen; if (l.dns) dev.dns6 = l.dns; if (l.domain) dev.domain6 = l.domain;
    if (s.srvLL) dev.gw6 = s.srvLL; // passerelle = lien-local du routeur/serveur sur ce lien
    return true;
  };

  // DHCPv6 « stateless » (information-request) : l'hôte garde son adresse SLAAC et ne récupère
  // que les options (DNS, domaine) auprès d'un serveur joignable sur le lien. N'alloue AUCUNE adresse.
  P.dhcpv6InfoRequest = function (dev) {
    if (!NL.isHost(dev.type)) return null;
    const ifc4 = this.l3Ifaces(dev)[0];
    if (!ifc4 || !ifc4.up) return null;
    // Serveur d'options sur le lien : pool lié à l'interface (ipv6 dhcp server) fournissant DNS/domaine,
    // même sans préfixe d'adresse (stateless pur). À défaut, on accepte un pool d'adresses (DNS/domaine).
    let pool = null;
    for (const e of this.l2Endpoints(dev, ifc4)) {
      const sp = e.dev.ports && e.dev.ports[e.iface.key];
      if (sp && sp.dhcp6server && e.dev.dhcp6Pools && e.dev.dhcp6Pools[sp.dhcp6server]) {
        const p = e.dev.dhcp6Pools[sp.dhcp6server];
        if (p.dns || p.domain) { pool = p; break; }
      }
    }
    if (!pool) { const s = this._dhcp6ServerViaRelay(dev, ifc4); if (s) pool = s.pool; }
    if (!pool) return null;
    const opt = { dns: pool.dns || '', domain: pool.domain || '' };
    if (opt.dns) dev.dns6 = opt.dns; if (opt.domain) dev.domain6 = opt.domain;
    return opt; // l'adresse (dev.ip6) n'est pas modifiée : elle reste celle de SLAAC
  };

  const origRecompute = P.recompute;
  P.recompute = function () { const r = origRecompute.call(this); this.computeDhcpv6(); return r; };

  P.dhcp6PoolText = function (dev) {
    const pools = dev.dhcp6Pools || {};
    if (!Object.keys(pools).length) return 'Aucun pool DHCPv6.';
    return Object.values(pools).map(p => {
      const leases = Object.values(dev._dhcp6Leases || {});
      return `DHCPv6 pool: ${p.name}\n  Address prefix: ${p.prefix || '(non défini — pool d’options/stateless)'}${p.prefix ? '/' + p.plen : ''}\n  DNS server: ${p.dns || '(aucun)'}\n  Domain name: ${p.domain || '(aucun)'}\n  Baux actifs: ${leases.length}` +
        (leases.length ? '\n' + leases.map(l => '    ' + l.mac + ' → ' + l.ip + (l.domain ? ' (' + l.domain + ')' : '')).join('\n') : '');
    }).join('\n\n');
  };

  G.NLW9 = {};
})(window);
