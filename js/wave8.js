/* NETLAB — RIPng (routage dynamique IPv6 à vecteur de distance).
   Adjacences entre routeurs partageant un lien et exécutant RIPng ; métrique = nombre de sauts
   (max 15), AD 120, next-hop lien-local. Les routes R sont fusionnées avec _dyn6 (OSPFv3) par
   meilleure distance administrative. Tout est simulé en local. */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype;
  const net6 = (G.NLW7 && G.NLW7.net6) || function (ip, plen) { const b = G.NLV6.toBig(ip); const mask = ((1n << 128n) - 1n) ^ ((1n << BigInt(128 - plen)) - 1n); return G.NLV6.fromBig(b & mask); };

  P._ripngIfaces = function (r) { return r.portOrder.filter(p => r.ports[p] && r.ports[p].ripng && this.portUp(r.id, p)); };

  P.computeRipng = function () {
    const routers = Object.values(this.devices).filter(d => d.type === 'router');
    const R = routers.filter(r => this._ripngIfaces(r).length);
    if (!R.length) return;
    const adj = {};
    for (const r of R) {
      adj[r.id] = []; r._ripngNbrs = [];
      for (const p of this._ripngIfaces(r)) {
        const ifc4 = this.l3Ifaces(r).find(i => i.key === p); if (!ifc4 || !ifc4.up) continue;
        for (const e of this.l2Endpoints(r, ifc4)) {
          if (e.dev.type !== 'router' || e.dev.id === r.id || !this._ripngIfaces(e.dev).includes(e.iface.key)) continue;
          const peer6 = this.l3Ifaces6(e.dev).find(i => i.key === e.iface.key) || {};
          if (!peer6.ll) continue;
          adj[r.id].push({ to: e.dev.id, nh: peer6.ll, iface: p, cost: 1 });
          r._ripngNbrs.push({ addr: peer6.ll, iface: p });
        }
      }
    }
    for (const r of R) {
      const dist = { [r.id]: 0 }, first = {}, done = new Set();
      for (;;) {
        let u = null;
        for (const id in dist) if (!done.has(id) && (u === null || dist[id] < dist[u])) u = id;
        if (u === null) break; done.add(u);
        for (const e of adj[u] || []) { const c = dist[u] + e.cost; if (dist[e.to] === undefined || c < dist[e.to]) { dist[e.to] = c; first[e.to] = u === r.id ? { nh: e.nh, iface: e.iface } : first[u]; } }
      }
      const connected = new Set(this.l3Ifaces6(r).filter(i => i.up).flatMap(i => i.addrs.map(a => net6(a.ip, a.plen) + '/' + a.plen)));
      const rip = {};
      for (const sid in dist) {
        if (sid === r.id || dist[sid] > 15 || !first[sid]) continue;
        for (const i of this.l3Ifaces6(this.devices[sid]).filter(x => x.up)) {
          for (const a of i.addrs) {
            const net = net6(a.ip, a.plen), key = net + '/' + a.plen;
            if (connected.has(key)) continue;
            if (!rip[key] || dist[sid] < rip[key].metric) rip[key] = { code: 'R', prefix: net, plen: a.plen, nh: first[sid].nh, iface: first[sid].iface, metric: dist[sid], ad: 120 };
          }
        }
      }
      // fusion avec les routes existantes (_dyn6 = OSPFv3) : meilleure AD par préfixe
      const merged = {};
      for (const x of (r._dyn6 || [])) merged[x.prefix + '/' + x.plen] = x;
      for (const x of Object.values(rip)) { const k = x.prefix + '/' + x.plen; if (!merged[k] || x.ad < merged[k].ad) merged[k] = x; }
      r._dyn6 = Object.values(merged);
    }
  };

  const origRecompute = P.recompute;
  P.recompute = function () { const r = origRecompute.call(this); this.computeRipng(); return r; };

  G.NLW8 = {};
})(window);
