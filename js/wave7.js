/* NETLAB — OSPFv3 (routage dynamique IPv6).
   Adjacences entre routeurs partageant un lien L2 et exécutant OSPFv3 sur les interfaces en vis-à-vis.
   Les next-hops sont des adresses lien-local (comme le vrai OSPFv3). Les préfixes globaux distants
   sont installés comme routes O dans dev._dyn6, consommées par lookup6. Tout est simulé en local. */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype, V6 = G.NLV6;

  function net6(ip, plen) {
    const b = V6.toBig(ip);
    const mask = ((1n << 128n) - 1n) ^ ((1n << BigInt(128 - plen)) - 1n);
    return V6.fromBig(b & mask);
  }
  P._ospf6Ifaces = function (r) { return r.portOrder.filter(p => r.ports[p] && r.ports[p].ospf6 && this.portUp(r.id, p)); };
  P._rid6 = function (dev) { return (dev.ospf6 && dev.ospf6.rid) || this.routerId(dev) || dev.id; };

  P.computeOspf6 = function () {
    const routers = Object.values(this.devices).filter(d => d.type === 'router');
    for (const r of routers) { r._dyn6 = []; r._ospf6Nbrs = []; }
    const R = routers.filter(r => this._ospf6Ifaces(r).length);
    const adj = {};
    for (const r of R) {
      adj[r.id] = [];
      for (const p of this._ospf6Ifaces(r)) {
        const ifc4 = this.l3Ifaces(r).find(i => i.key === p); if (!ifc4 || !ifc4.up) continue;
        for (const e of this.l2Endpoints(r, ifc4)) {
          if (e.dev.type !== 'router' || e.dev.id === r.id) continue;
          if (!this._ospf6Ifaces(e.dev).includes(e.iface.key)) continue;
          const peer6 = (this.l3Ifaces6(e.dev).find(i => i.key === e.iface.key) || {});
          if (!peer6.ll) continue;
          adj[r.id].push({ to: e.dev.id, nh: peer6.ll, iface: p, cost: (r.ports[p].ospfCost || 1) });
          r._ospf6Nbrs.push({ rid: this._rid6(e.dev), iface: p, addr: peer6.ll });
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
      const best = {};
      for (const sid in dist) {
        if (sid === r.id) continue;
        const S = this.devices[sid];
        for (const i of this.l3Ifaces6(S).filter(x => x.up)) {
          for (const a of i.addrs) {
            const net = net6(a.ip, a.plen), key = net + '/' + a.plen;
            if (connected.has(key) || !first[sid]) continue;
            const metric = dist[sid];
            if (!best[key] || metric < best[key].metric) best[key] = { code: 'O', prefix: net, plen: a.plen, nh: first[sid].nh, iface: first[sid].iface, metric, ad: 110 };
          }
        }
      }
      r._dyn6 = Object.values(best);
    }
  };

  const origRecompute = P.recompute;
  P.recompute = function () { const r = origRecompute.call(this); this.computeOspf6(); return r; };

  P.ospf6NeighborText = function (dev) {
    if (!this._ospf6Ifaces(dev).length) return 'OSPFv3 non activé sur une interface.';
    const rows = (dev._ospf6Nbrs || []).map(n => `${String(n.rid).padEnd(16)}1   FULL/  -        ${(NL.shortIf ? NL.shortIf(n.iface) : n.iface)}`);
    return 'OSPFv3 Router with ID (' + this._rid6(dev) + ')\n\nNeighbor ID     Pri   State           Interface\n' +
      (rows.length ? rows.join('\n') : '(aucun voisin)');
  };

  G.NLW7 = { net6 };
})(window);
