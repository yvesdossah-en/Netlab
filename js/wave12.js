/* NETLAB — WAN Frame Relay + PPPoE (simplifiés).
   Frame Relay : sur une liaison série, la correspondance d'encapsulation est exigée (un côté
   frame-relay et l'autre non → lien down), avec frame-relay map ip pour l'affichage.
   PPPoE : un client (ip address negotiated + pppoe) obtient une IP d'un serveur PPPoE directement
   connecté (interface pppoe + pool ip local), négociation IPCP calculée. Tout est simulé en local. */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype;
  const { ip2n, n2ip } = NL;

  // ---- Frame Relay : correspondance d'encapsulation sur liaison série ----
  const origLinkUp = P.linkUp;
  P.linkUp = function (L) {
    if (!origLinkUp.call(this, L)) return false;
    if (L && typeof L.cable === 'string' && L.cable.startsWith('serial-')) {
      const a = this.devices[L.a.dev].ports[L.a.port], b = this.devices[L.b.dev].ports[L.b.port];
      const fa = a.encap === 'frame-relay', fb = b.encap === 'frame-relay';
      if (fa !== fb) return false; // encapsulations incompatibles
    }
    return true;
  };

  // ---- PPPoE : attribution d'IP négociée (IPCP) ----
  P._pppoeAlloc = function (srv, pool, mac, srvIp, srvMask) {
    srv._pppoeLeases = srv._pppoeLeases || {};
    if (srv._pppoeLeases[mac]) return srv._pppoeLeases[mac];
    const lo = ip2n(pool.start), hi = ip2n(pool.end);
    const idx = Object.keys(srv._pppoeLeases).length;
    if (lo + idx > hi) return null;
    const lease = { ip: n2ip(lo + idx), mask: srvMask || '255.255.255.255', gw: srvIp };
    srv._pppoeLeases[mac] = lease; return lease;
  };
  P.computePppoe = function () {
    for (const r of Object.values(this.devices)) {
      if (r.type !== 'router') continue;
      for (const p of r.portOrder) {
        const P2 = r.ports[p];
        if (!P2.ipNego) continue;
        if (!this.portUp(r.id, p)) { P2.ip = ''; P2.mask = ''; continue; }
        const ifc4 = this.l3Ifaces(r).find(i => i.key === p);
        let got = null;
        for (const e of this.l2Endpoints(r, ifc4)) {
          const sp = e.dev.ports[e.iface.key];
          if (sp && sp.pppoe && sp.pppoePool && e.dev.ipLocalPools && e.dev.ipLocalPools[sp.pppoePool]) {
            got = this._pppoeAlloc(e.dev, e.dev.ipLocalPools[sp.pppoePool], P2.mac, e.iface.ip, e.iface.mask); break;
          }
        }
        if (got) { P2.ip = got.ip; P2.mask = got.mask; P2._pppoeGw = got.gw; } else { P2.ip = ''; P2.mask = ''; }
      }
    }
  };

  const origRecompute = P.recompute;
  P.recompute = function () { const r = origRecompute.call(this); this.computePppoe(); return r; };

  P.frMapText = function (dev) {
    const rows = [];
    for (const p of dev.portOrder) {
      const P2 = dev.ports[p];
      if (P2.encap !== 'frame-relay') continue;
      for (const m of (P2.frMaps || [])) rows.push(`${(NL.shortIf ? NL.shortIf(p) : p)} (up): ip ${m.ip} dlci ${m.dlci}, ${m.broadcast ? 'broadcast,' : ''} status defined, active`);
      if (P2.dlci && !(P2.frMaps || []).length) rows.push(`${(NL.shortIf ? NL.shortIf(p) : p)} (up): interface-dlci ${P2.dlci}, status active`);
    }
    return rows.length ? rows.join('\n') : 'Aucune interface Frame Relay.';
  };
  P.pppoeSessionText = function (dev) {
    const rows = [];
    for (const p of dev.portOrder) {
      const P2 = dev.ports[p];
      if (P2.ipNego) rows.push(`${(NL.shortIf ? NL.shortIf(p) : p)}  client  ${P2.ip ? P2.ip + ' (session UP)' : 'pas d\'IP (aucun serveur PPPoE joignable)'}`);
      if (P2.pppoe && P2.pppoePool) rows.push(`${(NL.shortIf ? NL.shortIf(p) : p)}  serveur  pool ${P2.pppoePool}  baux: ${Object.keys(dev._pppoeLeases || {}).length}`);
    }
    return rows.length ? 'Interface   Rôle     État\n' + rows.join('\n') : 'Aucune session PPPoE.';
  };

  G.NLW12 = {};
})(window);
