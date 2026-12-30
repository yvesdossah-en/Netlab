/* NETLAB — Redondance & routage.
   EIGRP (routage dynamique), HSRP / VRRP (redondance de passerelle, IP+MAC virtuelles),
   PPP avec authentification CHAP sur liaisons série. Tout est simulé en local. */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype, BCAST = 'ffff.ffff.ffff';
  const { n2ip, netN, inNet, ip2n, wildToMask, classfulMask } = NL;

  // ================= EIGRP =================
  function eigrpMatch(r, ip) {
    for (const n of (r.eigrp.networks || [])) {
      const m = n.wild != null ? wildToMask(n.wild) : classfulMask(n.net);
      if (inNet(ip, n.net, m)) return true;
    }
    return false;
  }
  P.computeEigrp = function () {
    const routers = Object.values(this.devices).filter(d => d.type === 'router' && d.eigrp);
    for (const r of routers) r._eigrpNbrs = [];
    if (!routers.length) return;
    const byAs = {};
    for (const r of routers) (byAs[r.eigrp.as] = byAs[r.eigrp.as] || []).push(r);
    for (const as of Object.keys(byAs)) {
      const R = byAs[as], part = {};
      for (const r of R) part[r.id] = this.l3Ifaces(r).filter(i => i.up && i.ip && i.mask && eigrpMatch(r, i.ip));
      const adj = {};
      for (const r of R) {
        adj[r.id] = [];
        for (const i of part[r.id]) {
          if ((r.eigrp.passive || []).includes(i.key)) continue;
          for (const e of this.l2Endpoints(r, i)) {
            if (e.dev.type !== 'router' || !e.dev.eigrp || e.dev.id === r.id || String(e.dev.eigrp.as) !== String(r.eigrp.as)) continue;
            const ei = (part[e.dev.id] || []).find(x => x.key === e.iface.key);
            if (!ei || !inNet(ei.ip, i.ip, i.mask) || ei.mask !== i.mask) continue;
            if ((e.dev.eigrp.passive || []).includes(ei.key)) continue;
            adj[r.id].push({ to: e.dev.id, nh: ei.ip, iface: i.key, cost: 1 });
            r._eigrpNbrs.push({ addr: ei.ip, iface: i.key });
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
        const connected = new Set(this.l3Ifaces(r).filter(i => i.up && i.ip && i.mask).map(i => n2ip(netN(i.ip, i.mask)) + '/' + i.mask));
        const best = {};
        for (const sid in dist) {
          if (sid === r.id) continue;
          for (const i of part[sid]) {
            const key = n2ip(netN(i.ip, i.mask)) + '/' + i.mask;
            if (connected.has(key)) continue;
            const metric = dist[sid] * 256000; // métrique composite EIGRP simplifiée
            if (!best[key] || metric < best[key].metric) best[key] = { code: 'D', net: n2ip(netN(i.ip, i.mask)), mask: i.mask, ad: 90, metric, nh: first[sid].nh, iface: first[sid].iface };
          }
        }
        r._dyn.push(...Object.values(best));
      }
    }
  };
  const origComputeDyn = P.computeDyn;
  P.computeDyn = function () { const ev = origComputeDyn.call(this); this.computeEigrp(); return ev; };

  // ================= HSRP / VRRP =================
  function vmac(proto, group) {
    const g = (+group).toString(16).padStart(2, '0');
    return proto === 'vrrp' ? '0000.5e00.01' + g : '0000.0c07.ac' + g;
  }
  P.computeFhrp = function () {
    const routers = Object.values(this.devices).filter(d => d.type === 'router');
    for (const r of routers) for (const p of r.portOrder) { const P2 = r.ports[p]; if (P2.fhrp) { P2._activeVips = []; P2._activeVmacs = []; } }
    for (const r of routers) {
      for (const i of this.l3Ifaces(r)) {
        const P2 = r.ports[i.key];
        if (!P2 || !P2.fhrp || !P2.fhrp.length || !i.up || !i.ip) continue;
        for (const g of P2.fhrp) {
          if (!g.vip) continue;
          let best = { dev: r, pr: g.priority || 100, ip: ip2n(i.ip) };
          for (const e of this.l2Endpoints(r, i)) {
            if (e.dev.type !== 'router') continue;
            const eP = e.dev.ports[e.iface.key];
            const eg = eP && eP.fhrp && eP.fhrp.find(x => x.vip === g.vip && x.proto === g.proto);
            if (!eg || !e.iface.up || !e.iface.ip) continue;
            const cand = { dev: e.dev, pr: eg.priority || 100, ip: ip2n(e.iface.ip) };
            if (cand.pr > best.pr || (cand.pr === best.pr && cand.ip > best.ip)) best = cand;
          }
          if (best.dev === r) { P2._activeVips.push(g.vip); P2._activeVmacs.push(vmac(g.proto, g.group)); }
        }
      }
    }
  };

  const origOwns = P.ownsIP;
  P.ownsIP = function (dev, ip) {
    if (origOwns.call(this, dev, ip)) return true;
    if (dev.type === 'router') for (const p of dev.portOrder) { const P2 = dev.ports[p]; if (P2._activeVips && P2._activeVips.includes(ip)) return true; }
    return false;
  };

  const origL3Receive = P.l3Receive;
  P.l3Receive = function (dev, port, frame) {
    if (dev.type === 'router' && frame.dst && frame.dst !== BCAST) {
      const P2 = dev.ports[port];
      if (P2 && P2._activeVmacs && P2._activeVmacs.includes(frame.dst)) {
        const i = this.rxIface(dev, port, frame.tag);
        if (i) this.l3Handle(dev, i, frame);
        return;
      }
    }
    return origL3Receive.call(this, dev, port, frame);
  };

  const origL3Handle = P.l3Handle;
  P.l3Handle = function (dev, ifc, frame) {
    if (frame.type === 'arp' && frame.payload && frame.payload.op === 'req' && dev.type === 'router') {
      const P2 = dev.ports[ifc.key];
      if (P2 && P2._activeVips && P2._activeVips.includes(frame.payload.tpa)) {
        const g = P2.fhrp.find(x => x.vip === frame.payload.tpa);
        const vm = vmac(g.proto, g.group);
        this.learnArp(dev, frame.payload.spa, frame.payload.sha, ifc.key);
        this.transmit(dev.id, ifc.port, { src: vm, dst: frame.payload.sha, type: 'arp', tag: ifc.vlan && !ifc.native ? ifc.vlan : null, payload: { op: 'rep', spa: frame.payload.tpa, sha: vm, tpa: frame.payload.spa, tha: frame.payload.sha } });
        return;
      }
    }
    return origL3Handle.call(this, dev, ifc, frame);
  };

  // ================= PPP + authentification CHAP =================
  const origLinkUp = P.linkUp;
  P.linkUp = function (L) {
    if (!origLinkUp.call(this, L)) return false;
    if (L && typeof L.cable === 'string' && L.cable.startsWith('serial-')) {
      const A = this.devices[L.a.dev], B = this.devices[L.b.dev];
      const pa = A.ports[L.a.port], pb = B.ports[L.b.port];
      const ppp = pa.encap === 'ppp' || pb.encap === 'ppp';
      const authOn = ppp && (pa.pppAuth === 'chap' || pb.pppAuth === 'chap');
      if (authOn) {
        const ua = (A.users || {})[B.name], ub = (B.users || {})[A.name];
        if (!ua || !ub || ua !== ub) return false; // CHAP échoue : line protocol down
      }
    }
    return true;
  };

  // ================= recompute : ajoute l'élection FHRP =================
  const origRecompute = P.recompute;
  P.recompute = function () { const r = origRecompute.call(this); this.computeFhrp(); return r; };

  // ---------- Textes show ----------
  P.standbyBriefText = function (dev) {
    const rows = [];
    for (const i of this.l3Ifaces(dev)) {
      const P2 = dev.ports[i.key]; if (!P2 || !P2.fhrp) continue;
      for (const g of P2.fhrp) {
        if (g.proto !== 'hsrp') continue;
        const active = (P2._activeVips || []).includes(g.vip);
        rows.push(`${(NL.shortIf ? NL.shortIf(i.key) : i.key).padEnd(11)}${String(g.group).padEnd(4)}${String(g.priority || 100).padEnd(5)}${g.preempt ? 'P ' : '  '} ${(active ? 'Active' : 'Standby').padEnd(9)}${(active ? 'local' : '-').padEnd(16)}${g.vip}`);
      }
    }
    if (!rows.length) return 'Aucun groupe HSRP configuré.';
    return 'Interface  Grp Pri P State     Active IP       Virtual IP\n' + rows.join('\n');
  };
  P.eigrpNeighborText = function (dev) {
    if (!dev.eigrp) return 'Aucun processus EIGRP.';
    const rows = (dev._eigrpNbrs || []).map((n, k) => `${String(k).padEnd(4)}${n.addr.padEnd(16)}${(NL.shortIf ? NL.shortIf(n.iface) : n.iface)}`);
    return `EIGRP-IPv4 Neighbors for AS(${dev.eigrp.as})\n` +
      (rows.length ? 'H   Address         Interface\n' + rows.join('\n') : '(aucun voisin)') +
      `\nTotal : ${(dev._eigrpNbrs || []).length} voisin(s)`;
  };

  G.NLW3 = { vmac, eigrpMatch };
})(window);
