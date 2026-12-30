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
    const lease = { ip: V6.fromBig(base + BigInt(0x1000 + idx)), plen: pool.plen, dns: pool.dns, mac };
    srv._dhcp6Leases[mac] = lease; return lease;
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
        const s = ifc4 && this._dhcp6ServerOnLink(r, ifc4);
        if (s) { const l = this._dhcp6Alloc(s.srv, s.pool, P2.mac); P2.ip6 = l.ip; P2.plen6 = l.plen; }
        else { P2.ip6 = ''; P2.plen6 = 0; }
      }
    }
  };

  // Demande DHCPv6 d'un hôte (déclenchée par la GUI, comme SLAAC). Retourne true si une adresse est obtenue.
  P.dhcpv6Request = function (dev) {
    if (!NL.isHost(dev.type)) return false;
    const ifc4 = this.l3Ifaces(dev)[0];
    if (!ifc4 || !ifc4.up) { dev.ip6 = ''; dev.plen6 = 0; return false; }
    const s = this._dhcp6ServerOnLink(dev, ifc4);
    if (!s) { dev.ip6 = ''; dev.plen6 = 0; return false; }
    const l = this._dhcp6Alloc(s.srv, s.pool, ifc4.mac);
    dev.ip6 = l.ip; dev.plen6 = l.plen; if (l.dns) dev.dns6 = l.dns;
    if (s.srvLL) dev.gw6 = s.srvLL; // passerelle = lien-local du serveur sur ce lien
    return true;
  };

  const origRecompute = P.recompute;
  P.recompute = function () { const r = origRecompute.call(this); this.computeDhcpv6(); return r; };

  P.dhcp6PoolText = function (dev) {
    const pools = dev.dhcp6Pools || {};
    if (!Object.keys(pools).length) return 'Aucun pool DHCPv6.';
    return Object.values(pools).map(p => {
      const leases = Object.values(dev._dhcp6Leases || {});
      return `DHCPv6 pool: ${p.name}\n  Address prefix: ${p.prefix || '(non défini)'}/${p.plen}\n  DNS server: ${p.dns || '(aucun)'}\n  Baux actifs: ${leases.length}` +
        (leases.length ? '\n' + leases.map(l => '    ' + l.mac + ' → ' + l.ip).join('\n') : '');
    }).join('\n\n');
  };

  G.NLW9 = {};
})(window);
