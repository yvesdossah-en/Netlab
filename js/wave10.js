/* NETLAB — BGP (path-vector) + redistribution de base.
   Sessions eBGP/iBGP établies si les voisins se pointent mutuellement avec les bons remote-as et
   sont joignables. Propagation des préfixes (network + redistribute connected/static) avec AS-path,
   prévention de boucle (rejet si l'AS local est déjà dans le chemin), next-hop-self. Routes B
   installées (AD 20 eBGP / 200 iBGP) dans _dyn. Tout est simulé en local. */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype;
  const { n2ip, netN, inNet } = NL;

  P.computeBgp = function () {
    const routers = Object.values(this.devices).filter(d => d.type === 'router' && d.bgp);
    for (const r of routers) { r._bgpPeers = []; r._bgpRib = {}; }
    if (!routers.length) return;

    const ownIp = (dev, ip) => this.l3Ifaces(dev).some(i => i.up && i.ip === ip);
    const connIfaceTo = (dev, ip) => { const i = this.l3Ifaces(dev).find(x => x.up && x.ip && x.mask && inNet(ip, x.ip, x.mask)); return i ? i.key : null; };

    // Sessions : A→nIp établie si B possède nIp, pointe en retour une IP de A, remote-as croisés corrects, et joignable
    const peers = {};
    for (const A of routers) {
      peers[A.id] = [];
      for (const nIp of Object.keys(A.bgp.neighbors || {})) {
        const nbr = A.bgp.neighbors[nIp];
        const B = routers.find(x => ownIp(x, nIp));
        let up = false, backIp = null;
        if (B && B.bgp) {
          backIp = Object.keys(B.bgp.neighbors || {}).find(ip => ownIp(A, ip));
          const reach = connIfaceTo(A, nIp) || !!this.lookup(A, nIp);
          if (backIp && reach && String(nbr.remoteAs) === String(B.bgp.as) && String(B.bgp.neighbors[backIp].remoteAs) === String(A.bgp.as)) up = true;
        }
        A._bgpPeers.push({ ip: nIp, as: nbr.remoteAs, state: up ? 'Established' : 'Idle' });
        if (up) peers[A.id].push({ nIp, B, backIp, ebgp: String(A.bgp.as) !== String(B.bgp.as) });
      }
    }

    // RIB : rib[id][prefix] = {net,mask,asPath,nh,ebgp,local}
    const rib = {}; for (const r of routers) rib[r.id] = {};
    for (const r of routers) {
      for (const n of (r.bgp.networks || [])) rib[r.id][n.prefix + '/' + n.mask] = { net: n.prefix, mask: n.mask, asPath: [], nh: null, local: true };
      const red = r.bgp.redistribute || [];
      if (red.includes('connected')) for (const i of this.l3Ifaces(r).filter(x => x.up && x.ip && x.mask)) { const k = n2ip(netN(i.ip, i.mask)) + '/' + i.mask; rib[r.id][k] = rib[r.id][k] || { net: n2ip(netN(i.ip, i.mask)), mask: i.mask, asPath: [], nh: null, local: true }; }
      if (red.includes('static')) for (const s of (r.routes || [])) if (s.nh || s.ifname) { const k = s.net + '/' + s.mask; rib[r.id][k] = rib[r.id][k] || { net: s.net, mask: s.mask, asPath: [], nh: null, local: true }; }
    }

    // Convergence path-vector
    for (let pass = 0; pass < routers.length + 2; pass++) {
      let changed = false;
      for (const Y of routers) {
        for (const p of peers[Y.id]) {
          const B = p.B;
          for (const k of Object.keys(rib[B.id])) {
            const route = rib[B.id][k];
            const advPath = p.ebgp ? [Number(B.bgp.as), ...route.asPath] : route.asPath.slice();
            if (advPath.includes(Number(Y.bgp.as))) continue; // prévention de boucle
            const cand = { net: route.net, mask: route.mask, asPath: advPath, nh: p.nIp, ebgp: p.ebgp };
            const cur = rib[Y.id][k];
            if (cur && cur.local) continue; // une route locale gagne
            if (!cur || advPath.length < cur.asPath.length || (advPath.length === cur.asPath.length && p.nIp < cur.nh)) {
              if (!cur || cur.nh !== cand.nh || cur.asPath.length !== advPath.length) changed = true;
              rib[Y.id][k] = cand;
            }
          }
        }
      }
      if (!changed) break;
    }

    // Installation dans _dyn (routes B routables)
    for (const r of routers) {
      r._bgpRib = rib[r.id];
      const add = [];
      for (const k of Object.keys(rib[r.id])) {
        const rt = rib[r.id][k];
        if (rt.local || !rt.nh) continue;
        const ifaceKey = connIfaceTo(r, rt.nh);
        if (!ifaceKey) continue; // next-hop non directement joignable (iBGP multi-sauts : simplifié)
        add.push({ code: 'B', net: rt.net, mask: rt.mask, ad: rt.ebgp ? 20 : 200, metric: rt.asPath.length, nh: rt.nh, iface: ifaceKey });
      }
      // fusion : _dyn (IGP) + B par meilleure AD
      const map = {};
      for (const x of (r._dyn || [])) map[x.net + '/' + x.mask] = x;
      for (const x of add) { const kk = x.net + '/' + x.mask; if (!map[kk] || x.ad < map[kk].ad) map[kk] = x; }
      r._dyn = Object.values(map);
    }
  };

  const origRecompute = P.recompute;
  P.recompute = function () { const r = origRecompute.call(this); this.computeBgp(); return r; };

  P.bgpSummaryText = function (dev) {
    if (!dev.bgp) return '% BGP non activé.';
    const rows = (dev._bgpPeers || []).map(p => `${p.ip.padEnd(16)}4   ${String(p.as).padEnd(7)}${p.state === 'Established' ? '    (Established)' : '    Idle'}`);
    return `BGP router identifier ${this.routerId(dev) || dev.id}, local AS number ${dev.bgp.as}\n\nNeighbor        V   AS     State/PfxRcd\n` + (rows.join('\n') || '(aucun voisin)');
  };
  P.bgpTableText = function (dev) {
    if (!dev.bgp) return '% BGP non activé.';
    const rib = dev._bgpRib || {};
    const rows = Object.keys(rib).map(k => { const r = rib[k]; return `${r.local ? '*>' : '*>'} ${r.net}/${NL.maskLen(r.mask)}`.padEnd(24) + `${(r.nh || '0.0.0.0').padEnd(16)}${r.local ? 'i' : r.asPath.join(' ') + ' i'}`; });
    return 'BGP table version 1\n   Network              Next Hop         Path\n' + (rows.join('\n') || '(table vide)');
  };

  G.NLW10 = {};
})(window);
