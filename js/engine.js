/* NETLAB — moteur de simulation réseau (L2/L3, VLAN, STP, ARP, IP, ICMP, DHCP, DNS, RIP, OSPF) */
(function (G) {
  'use strict';

  // ---------------------------------------------------------------- IP utils
  function ip2n(s) {
    if (typeof s !== 'string') return null;
    const p = s.trim().split('.');
    if (p.length !== 4) return null;
    let n = 0;
    for (const x of p) {
      if (!/^\d{1,3}$/.test(x)) return null;
      const v = +x; if (v > 255) return null;
      n = n * 256 + v;
    }
    return n >>> 0;
  }
  function n2ip(n) { n >>>= 0; return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.'); }
  function maskLen(m) {
    const n = ip2n(m); if (n === null) return null;
    let len = 0, zero = false;
    for (let i = 31; i >= 0; i--) {
      if ((n >>> i) & 1) { if (zero) return null; len++; } else zero = true;
    }
    return len;
  }
  function len2mask(l) { return n2ip(l === 0 ? 0 : (0xFFFFFFFF << (32 - l)) >>> 0); }
  function netN(ip, mask) { return (ip2n(ip) & ip2n(mask)) >>> 0; }
  function inNet(ip, net, mask) { return netN(ip, mask) === netN(net, mask); }
  function bcastN(ip, mask) { return (netN(ip, mask) | (~ip2n(mask) >>> 0)) >>> 0; }
  function validIP(s) { return ip2n(s) !== null; }
  function validMask(s) { return maskLen(s) !== null; }
  function classfulMask(ip) { const f = ip2n(ip) >>> 24; return f < 128 ? '255.0.0.0' : f < 192 ? '255.255.0.0' : '255.255.255.0'; }
  function wildToMask(w) { return n2ip((~ip2n(w)) >>> 0); }

  const BCAST = 'ffff.ffff.ffff';
  function randMac() {
    const h = () => Math.floor(Math.random() * 65536).toString(16).padStart(4, '0');
    return '00' + Math.floor(Math.random() * 256).toString(16).padStart(2, '0') + '.' + h() + '.' + h();
  }
  let _uid = Date.now() % 100000;
  function uid(p) { return (p || 'd') + (++_uid).toString(36); }
  function shortIf(n) { return String(n).replace('GigabitEthernet', 'Gi').replace('FastEthernet', 'Fa'); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  const TYPES = {
    router: { label: 'Routeur', prefix: 'Router', ports: () => ['GigabitEthernet0/0', 'GigabitEthernet0/1', 'GigabitEthernet0/2'] },
    switch: { label: 'Switch', prefix: 'Switch', ports: () => { const a = []; for (let i = 1; i <= 24; i++) a.push('FastEthernet0/' + i); a.push('GigabitEthernet0/1', 'GigabitEthernet0/2'); return a; } },
    pc: { label: 'PC', prefix: 'PC', ports: () => ['FastEthernet0'] },
    laptop: { label: 'Portable', prefix: 'Laptop', ports: () => ['FastEthernet0'] },
    server: { label: 'Serveur', prefix: 'Server', ports: () => ['GigabitEthernet0'] },
    phone: { label: 'Téléphone IP', prefix: 'Phone', ports: () => ['Switch0'] },
    iot: { label: 'Objet IoT', prefix: 'IoT', ports: () => ['FastEthernet0'] },
    plc: { label: 'Automate PLC', prefix: 'PLC', ports: () => ['FastEthernet0'] }
  };
  const isHost = t => t === 'pc' || t === 'laptop' || t === 'server' || t === 'phone' || t === 'iot' || t === 'plc';

  function parseVlanList(s) {
    if (!s || s === 'all') return 'all';
    const out = new Set();
    for (const part of String(s).split(',')) {
      const m = part.trim().match(/^(\d+)(?:-(\d+))?$/);
      if (!m) continue;
      const a = +m[1], b = m[2] ? +m[2] : a;
      for (let v = a; v <= b && v <= 4094; v++) out.add(v);
    }
    return [...out].sort((x, y) => x - y);
  }
  function vlanListStr(list) {
    if (list === 'all') return '1-1005';
    const r = []; let i = 0;
    while (i < list.length) {
      let j = i; while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++;
      r.push(i === j ? '' + list[i] : list[i] + '-' + list[j]); i = j + 1;
    }
    return r.join(',');
  }

  // ---------------------------------------------------------------- devices
  function createDevice(type, x, y, name) {
    const T = TYPES[type];
    const d = { id: uid('d'), type, name, x, y, ports: {}, portOrder: T.ports() };
    for (const p of d.portOrder) {
      d.ports[p] = { name: p, mac: randMac(), link: null, shutdown: type === 'router', desc: '' };
    }
    if (type === 'router') {
      for (const p of d.portOrder) Object.assign(d.ports[p], { ip: '', mask: '', helper: '', ospfCost: 1 });
      Object.assign(d, { subifs: {}, routes: [], rip: null, ospf: null, dhcpPools: {}, dhcpExcluded: [], dhcpBindings: {}, secret: '', banner: '', misc: [], acls: {} });
    } else if (type === 'switch') {
      for (const p of d.portOrder) Object.assign(d.ports[p], { mode: 'access', vlan: 1, native: 1, allowed: 'all' });
      Object.assign(d, { vlans: { 1: 'default' }, svi: { 1: { ip: '', mask: '', shutdown: true } }, defaultGw: '', stpPriority: 32768, baseMac: randMac(), secret: '', banner: '', misc: [] });
    } else {
      Object.assign(d, { ipMode: 'static', ip: '', mask: '', gw: '', dns: '', apps: {}, fs: {}, os: null });
      if (type === 'server') {
        d.services = {
          dhcp: { on: false, installed: false, pools: [{ name: 'serverPool', gw: '0.0.0.0', dns: '0.0.0.0', start: '192.168.1.100', mask: '255.255.255.0', max: 50 }] },
          dns: { on: false, installed: false, records: [] }
        };
        d.dhcpBindings = {};
      }
    }
    return d;
  }

  // ---------------------------------------------------------------- Net
  class Net {
    constructor() { this.devices = {}; this.links = {}; this._q = []; this._trace = []; this._step = 0; this._stp = {}; this._stpInfo = {}; this.captures = []; }

    // ---- topology
    nextName(type) {
      const pre = TYPES[type].prefix; let i = 0;
      const names = new Set(Object.values(this.devices).map(d => d.name));
      while (names.has(pre + i)) i++;
      return pre + i;
    }
    addDevice(type, x, y, name) { const d = createDevice(type, x, y, name || this.nextName(type)); this.devices[d.id] = d; this.recompute(); return d; }
    removeDevice(id) {
      const d = this.devices[id]; if (!d) return;
      for (const p of d.portOrder) if (d.ports[p].link) this.disconnect(d.ports[p].link, true);
      delete this.devices[id]; this.recompute();
    }
    byName(name) { name = String(name).toLowerCase(); return Object.values(this.devices).find(d => d.name.toLowerCase() === name); }
    correctCable(aType, bType) { return (aType === 'switch') === (bType === 'switch') ? 'cross' : 'straight'; }
    connect(aId, aPort, bId, bPort, cable) {
      const A = this.devices[aId], B = this.devices[bId];
      if (!A || !B || !A.ports[aPort] || !B.ports[bPort]) return null;
      if (A.ports[aPort].link || B.ports[bPort].link) return null;
      if (aId === bId && aPort === bPort) return null;
      if (!cable || cable === 'auto') cable = this.correctCable(A.type, B.type);
      const L = { id: uid('l'), a: { dev: aId, port: aPort }, b: { dev: bId, port: bPort }, cable };
      this.links[L.id] = L; A.ports[aPort].link = L.id; B.ports[bPort].link = L.id;
      this.recompute(); return L;
    }
    disconnect(lid, noRecompute) {
      const L = this.links[lid]; if (!L) return;
      for (const e of [L.a, L.b]) { const d = this.devices[e.dev]; if (d && d.ports[e.port]) d.ports[e.port].link = null; }
      delete this.links[lid];
      if (!noRecompute) this.recompute();
    }
    linkOf(devId, port) { const d = this.devices[devId]; const l = d && d.ports[port] && d.ports[port].link; return l ? this.links[l] : null; }
    peerOf(devId, port) { const L = this.linkOf(devId, port); if (!L) return null; return (L.a.dev === devId && L.a.port === port) ? L.b : L.a; }
    cableOK(L) { return L.cable === this.correctCable(this.devices[L.a.dev].type, this.devices[L.b.dev].type); }
    linkUp(L) {
      if (!L || !this.cableOK(L)) return false;
      if(this.devices[L.a.dev].powered===false||this.devices[L.b.dev].powered===false)return false;
      const a = this.devices[L.a.dev].ports[L.a.port], b = this.devices[L.b.dev].ports[L.b.port];
      return !a.shutdown && !b.shutdown;
    }
    portUp(devId, port) { return this.linkUp(this.linkOf(devId, port)); }
    portState(devId, port) {
      if (!this.portUp(devId, port)) return 'down';
      return this._stp[devId + '|' + port] === 'blocked' ? 'blocked' : 'up';
    }

    // ---- switch helpers
    vlanAllowed(P, v) { return P.allowed === 'all' || (Array.isArray(P.allowed) && P.allowed.includes(v)); }
    portInVlan(sw, p, v) {
      const P = sw.ports[p];
      if (!sw.vlans[v]) return false;
      return P.mode === 'trunk' ? this.vlanAllowed(P, v) : P.vlan === v;
    }

    // ---- L3 interfaces
    l3Ifaces(dev) {
      const out = [];
      if(dev.powered===false)return out;
      if (isHost(dev.type)) {
        const p = dev.portOrder[0];
        out.push({ key: p, ip: dev.ip, mask: dev.mask, mac: dev.ports[p].mac, port: p, vlan: null, native: false, up: this.portUp(dev.id, p) });
      } else if (dev.type === 'router') {
        for (const p of dev.portOrder) {
          const P = dev.ports[p];
          out.push({ key: p, ip: P.ip, mask: P.mask, mac: P.mac, port: p, vlan: null, native: false, up: this.portUp(dev.id, p), helper: P.helper, cost: P.ospfCost || 1 });
        }
        for (const k of Object.keys(dev.subifs)) {
          const S = dev.subifs[k]; const P = dev.ports[S.parent];
          out.push({ key: k, ip: S.ip, mask: S.mask, mac: P.mac, port: S.parent, vlan: S.vlan, native: !!S.native, up: this.portUp(dev.id, S.parent) && !S.shutdown && !!S.vlan, helper: S.helper, cost: 1, sub: true });
        }
      } else if (dev.type === 'switch') {
        for (const v of Object.keys(dev.svi)) {
          const S = dev.svi[v]; const vn = +v;
          const active = !!dev.vlans[vn] && dev.portOrder.some(p => this.portState(dev.id, p) !== 'down' && this.portInVlan(dev, p, vn));
          out.push({ key: 'Vlan' + v, ip: S.ip, mask: S.mask, mac: dev.baseMac, port: null, vlan: vn, native: false, up: !S.shutdown && active, svi: true });
        }
      }
      return out;
    }
    ifaceByKey(dev, key) { return this.l3Ifaces(dev).find(i => i.key === key); }
    ownsIP(dev, ip) { return this.l3Ifaces(dev).some(i => i.ip === ip && i.up); }

    // ---- recompute STP + dynamic routing
    recompute() {
      this.computeSTP();
      return this.computeDyn();
    }

    computeSTP() {
      this._stp = {}; this._stpInfo = {};
      const sws = Object.values(this.devices).filter(d => d.type === 'switch');
      if (!sws.length) return;
      const bidKey = s => String(s.stpPriority).padStart(6, '0') + s.baseMac;
      const portCost = p => p.startsWith('Gigabit') ? 4 : 19;
      // edges
      const edges = {};
      for (const s of sws) {
        edges[s.id] = [];
        for (const p of s.portOrder) {
          if (!this.portUp(s.id, p)) continue;
          const peer = this.peerOf(s.id, p);
          if (this.devices[peer.dev].type === 'switch') edges[s.id].push({ port: p, to: peer.dev, toPort: peer.port });
        }
      }
      let root = sws[0];
      for (const s of sws) if (bidKey(s) < bidKey(root)) root = s;
      // Each connected component gets its own root
      const cost = {}, rootPort = {}, rootOf = {};
      const remaining = new Set(sws.map(s => s.id));
      while (remaining.size) {
        // find component root
        let comp = [...remaining];
        // BFS component from any node
        const seen = new Set([comp[0]]); const st = [comp[0]];
        while (st.length) { const c = st.pop(); for (const e of edges[c]) if (!seen.has(e.to)) { seen.add(e.to); st.push(e.to); } }
        comp = [...seen];
        let r = comp[0];
        for (const id of comp) if (bidKey(this.devices[id]) < bidKey(this.devices[r])) r = id;
        // dijkstra
        for (const id of comp) { cost[id] = Infinity; rootOf[id] = r; remaining.delete(id); }
        cost[r] = 0;
        const done = new Set();
        while (done.size < comp.length) {
          let u = null;
          for (const id of comp) if (!done.has(id) && (u === null || cost[id] < cost[u])) u = id;
          if (u === null || cost[u] === Infinity) break;
          done.add(u);
          for (const e of edges[u]) {
            if (done.has(e.to)) continue;
            const c = cost[u] + portCost(e.toPort);
            const cand = { port: e.toPort, viaBid: bidKey(this.devices[u]), viaPort: e.port };
            const cur = rootPort[e.to];
            const better = c < cost[e.to] || (c === cost[e.to] && cur && (cand.viaBid < cur.viaBid || (cand.viaBid === cur.viaBid && cand.viaPort < cur.viaPort)));
            if (better) { cost[e.to] = c; rootPort[e.to] = cand; }
          }
        }
      }
      // roles
      const role = {};
      for (const s of sws) {
        for (const p of s.portOrder) {
          if (!this.portUp(s.id, p)) continue;
          const peer = this.peerOf(s.id, p); const pd = this.devices[peer.dev];
          let r;
          if (rootPort[s.id] && rootPort[s.id].port === p) r = 'Root';
          else if (pd.type !== 'switch') r = 'Desg';
          else if (peer.dev === s.id) r = p < peer.port ? 'Desg' : 'Altn';
          else {
            const mine = [cost[s.id], bidKey(s), p], theirs = [cost[peer.dev], bidKey(pd), peer.port];
            const iWin = mine[0] < theirs[0] || (mine[0] === theirs[0] && (mine[1] < theirs[1] || (mine[1] === theirs[1] && mine[2] < theirs[2])));
            r = iWin ? 'Desg' : 'Altn';
          }
          role[s.id + '|' + p] = r;
          if (r === 'Altn') this._stp[s.id + '|' + p] = 'blocked';
        }
        const rid = rootOf[s.id];
        this._stpInfo[s.id] = { root: rid, rootCost: cost[s.id], rootPort: rootPort[s.id] ? rootPort[s.id].port : null, isRoot: rid === s.id };
      }
      this._stpRole = role;
    }

    // L2 broadcast-domain exploration: returns L3 endpoints reachable from an iface
    l2Endpoints(dev, ifc) {
      const res = []; const seen = new Set();
      const visitSwitch = (sw, vlan, inPort) => {
        const k = sw.id + '|' + vlan; if (seen.has(k)) return; seen.add(k);
        const svi = sw.svi[vlan];
        if (svi) { const i = this.ifaceByKey(sw, 'Vlan' + vlan); if (i && i.up) res.push({ dev: sw, iface: i }); }
        for (const p of sw.portOrder) {
          if (p === inPort || this.portState(sw.id, p) !== 'up' || !this.portInVlan(sw, p, vlan)) continue;
          const P = sw.ports[p];
          const tag = P.mode === 'trunk' ? (vlan === P.native ? null : vlan) : null;
          arrive(this.peerOf(sw.id, p), tag);
        }
      };
      const arrive = (end, tag) => {
        const d = this.devices[end.dev];
        if (this.portState(end.dev, end.port) !== 'up') return;
        if (d.type === 'switch') {
          const P = d.ports[end.port]; let vlan;
          if (P.mode === 'trunk') { vlan = tag == null ? P.native : tag; if (!this.vlanAllowed(P, vlan)) return; }
          else { if (tag != null) return; vlan = P.vlan; }
          if (!d.vlans[vlan]) return;
          visitSwitch(d, vlan, end.port);
        } else {
          const i = this.rxIface(d, end.port, tag);
          if (i) res.push({ dev: d, iface: i });
        }
      };
      if (ifc.svi) visitSwitch(dev, ifc.vlan, null);
      else if (this.portState(dev.id, ifc.port) === 'up') arrive(this.peerOf(dev.id, ifc.port), ifc.vlan && !ifc.native ? ifc.vlan : null);
      return res.filter(e => !(e.dev.id === dev.id && e.iface.key === ifc.key));
    }

    rxIface(dev, port, tag) {
      const ifs = this.l3Ifaces(dev).filter(i => i.port === port && i.up);
      if (tag != null) return ifs.find(i => i.sub && i.vlan === tag && !i.native) || null;
      if (dev.type !== 'router') return ifs.find(i => !i.sub) || null;
      return ifs.find(i => !i.sub && i.ip) || ifs.find(i => i.sub && i.native) || ifs.find(i => !i.sub) || null;
    }

    routerId(dev) {
      if (dev.ospf && dev.ospf.rid) return dev.ospf.rid;
      let best = null;
      for (const i of this.l3Ifaces(dev)) if (i.ip && i.up && (best === null || ip2n(i.ip) > ip2n(best))) best = i.ip;
      return best || '0.0.0.0';
    }

    computeDyn() {
      const events = [];
      const routers = Object.values(this.devices).filter(d => d.type === 'router');
      const oldNbrs = {};
      for (const r of routers) { oldNbrs[r.id] = new Set((r._ospfNbrs || []).map(n => n.rid + '|' + n.iface)); r._dyn = []; r._ospfNbrs = []; r._ripNbrs = []; }
      for (const proto of ['ospf', 'rip']) {
        const R = routers.filter(r => r[proto]);
        const part = {};
        for (const r of R) {
          part[r.id] = this.l3Ifaces(r).filter(i => i.up && i.ip && i.mask && this.matchesNetwork(r, proto, i.ip));
        }
        const adj = {};
        for (const r of R) {
          adj[r.id] = [];
          for (const i of part[r.id]) {
            if ((r[proto].passive || []).includes(i.key)) continue;
            for (const e of this.l2Endpoints(r, i)) {
              if (e.dev.type !== 'router' || !e.dev[proto] || e.dev.id === r.id) continue;
              const ei = (part[e.dev.id] || []).find(x => x.key === e.iface.key);
              if (!ei || !inNet(ei.ip, i.ip, i.mask) || ei.mask !== i.mask) continue;
              if ((e.dev[proto].passive || []).includes(ei.key)) continue;
              adj[r.id].push({ to: e.dev.id, nh: ei.ip, iface: i.key, cost: proto === 'ospf' ? (i.cost || 1) : 1 });
              if (proto === 'ospf') r._ospfNbrs.push({ rid: this.routerId(e.dev), addr: ei.ip, iface: i.key, pri: 1 });
              else r._ripNbrs.push({ addr: ei.ip, iface: i.key });
            }
          }
        }
        for (const r of R) {
          const dist = { [r.id]: 0 }, first = {}; const done = new Set();
          for (;;) {
            let u = null;
            for (const id in dist) if (!done.has(id) && (u === null || dist[id] < dist[u])) u = id;
            if (u === null) break; done.add(u);
            for (const e of adj[u] || []) {
              const c = dist[u] + e.cost;
              if (dist[e.to] === undefined || c < dist[e.to]) { dist[e.to] = c; first[e.to] = u === r.id ? { nh: e.nh, iface: e.iface } : first[u]; }
            }
          }
          const connected = new Set(this.l3Ifaces(r).filter(i => i.up && i.ip && i.mask).map(i => n2ip(netN(i.ip, i.mask)) + '/' + i.mask));
          const best = {};
          for (const sid in dist) {
            if (sid === r.id) continue;
            const S = this.devices[sid];
            if (proto === 'rip' && dist[sid] > 15) continue;
            for (const i of part[sid]) {
              const key = n2ip(netN(i.ip, i.mask)) + '/' + i.mask;
              if (connected.has(key)) continue;
              const metric = proto === 'ospf' ? dist[sid] + (i.cost || 1) : dist[sid];
              if (!best[key] || metric < best[key].metric) best[key] = { code: proto === 'ospf' ? 'O' : 'R', net: n2ip(netN(i.ip, i.mask)), mask: i.mask, ad: proto === 'ospf' ? 110 : 120, metric, nh: first[sid].nh, iface: first[sid].iface, from: S.name };
            }
            // default route propagation
            if (S[proto].defaultOriginate && S.routes.some(rt => rt.net === '0.0.0.0' && rt.mask === '0.0.0.0')) {
              const key = '0.0.0.0/0.0.0.0'; const metric = dist[sid] + 1;
              if (!best[key] || metric < best[key].metric) best[key] = { code: proto === 'ospf' ? 'O*E2' : 'R*', net: '0.0.0.0', mask: '0.0.0.0', ad: proto === 'ospf' ? 110 : 120, metric, nh: first[sid].nh, iface: first[sid].iface };
            }
          }
          r._dyn.push(...Object.values(best));
        }
      }
      for (const r of routers) {
        const now = new Set(r._ospfNbrs.map(n => n.rid + '|' + n.iface));
        for (const n of r._ospfNbrs) if (!oldNbrs[r.id].has(n.rid + '|' + n.iface)) events.push({ dev: r.id, msg: `%OSPF-5-ADJCHG: Process ${r.ospf.pid}, Nbr ${n.rid} on ${n.iface} from LOADING to FULL, Loading Done` });
        for (const k of oldNbrs[r.id]) if (!now.has(k)) { const [rid, ifc] = k.split('|'); events.push({ dev: r.id, msg: `%OSPF-5-ADJCHG: Process ${r.ospf ? r.ospf.pid : 1}, Nbr ${rid} on ${ifc} from FULL to DOWN, Neighbor Down: Interface down or detached` }); }
      }
      return events;
    }

    matchesNetwork(r, proto, ip) {
      const P = r[proto];
      for (const n of P.networks || []) {
        if (proto === 'ospf') { const m = wildToMask(n.wild); if (inNet(ip, n.net, m)) return true; }
        else { const m = classfulMask(n.net); if (inNet(ip, n.net, m) && netN(ip, classfulMask(ip)) === netN(n.net, m)) return true; }
      }
      return false;
    }

    routeTable(dev) {
      const out = [];
      if (dev.type !== 'router') return out;
      const ifs = this.l3Ifaces(dev).filter(i => i.up && i.ip && i.mask);
      for (const i of ifs) {
        out.push({ code: 'C', net: n2ip(netN(i.ip, i.mask)), mask: i.mask, ad: 0, metric: 0, nh: null, iface: i.key });
        out.push({ code: 'L', net: i.ip, mask: '255.255.255.255', ad: 0, metric: 0, nh: null, iface: i.key });
      }
      for (const r of dev.routes) {
        if (r.nh) {
          const c = ifs.find(i => inNet(r.nh, i.ip, i.mask));
          if (c) out.push({ code: r.net === '0.0.0.0' && r.mask === '0.0.0.0' ? 'S*' : 'S', net: r.net, mask: r.mask, ad: r.ad || 1, metric: 0, nh: r.nh, iface: c.key });
        } else if (r.ifname) {
          const c = ifs.find(i => i.key === r.ifname);
          if (c) out.push({ code: r.net === '0.0.0.0' ? 'S*' : 'S', net: r.net, mask: r.mask, ad: r.ad || 1, metric: 0, nh: null, iface: c.key, direct: true });
        }
      }
      for (const r of dev._dyn || []) out.push(r);
      // keep best AD per prefix
      const best = {};
      for (const r of out) { const k = r.net + '/' + r.mask + (r.code === 'L' ? 'L' : ''); if (!best[k] || r.ad < best[k].ad) best[k] = r; }
      return Object.values(best).sort((a, b) => ip2n(a.net) - ip2n(b.net) || maskLen(a.mask) - maskLen(b.mask));
    }

    lookup(dev, dst) {
      if (dev.type === 'router') {
        const tbl = this.routeTable(dev).filter(r => r.code !== 'L' && inNet(dst, r.net, r.mask));
        if (!tbl.length) return null;
        tbl.sort((a, b) => maskLen(b.mask) - maskLen(a.mask) || a.ad - b.ad);
        const r = tbl[0];
        const ifc = this.ifaceByKey(dev, r.iface);
        if (!ifc) return null;
        return { iface: ifc, nh: (r.code === 'C' || r.direct) ? null : r.nh };
      }
      const ifs = this.l3Ifaces(dev).filter(i => i.up && i.ip && i.mask);
      for (const i of ifs) if (inNet(dst, i.ip, i.mask)) return { iface: i, nh: null };
      const gw = dev.type === 'switch' ? dev.defaultGw : dev.gw;
      if (gw && validIP(gw)) { const i = ifs.find(x => inNet(gw, x.ip, x.mask)); if (i) return { iface: i, nh: gw }; }
      return null;
    }

    // ---- packet engine
    describe(f) {
      if (f.type === 'arp') return f.payload.op === 'req' ? `ARP : Qui a ${f.payload.tpa} ? Répondez à ${f.payload.spa}` : `ARP : ${f.payload.spa} est à ${f.payload.sha}`;
      const p = f.payload;
      if (p.proto === 'icmp') {
        const t = { echo: 'Echo Request', reply: 'Echo Reply', ttl: 'Time Exceeded', unreach: 'Destination Unreachable' }[p.icmp.type];
        return `ICMP ${t} ${p.src} → ${p.dst} (TTL ${p.ttl})`;
      }
      if (p.proto === 'udp') {
        if (p.dport === 67 || p.dport === 68) return `DHCP ${String(p.data.op).toUpperCase()} ${p.src || '0.0.0.0'} → ${p.dst}`;
        if (p.dport === 53 || p.sport === 53) return `DNS ${p.data.op === 'query' ? 'Requête' : 'Réponse'} ${p.data.name}${p.data.ip ? ' = ' + p.data.ip : ''}`;
        return `UDP ${p.src}:${p.sport} → ${p.dst}:${p.dport}`;
      }
      if (p.proto === 'tcp') return `TCP ${p.src}:${p.sport} → ${p.dst}:${p.dport} ${p.data && p.data.op || ''}`;
      return 'Trame';
    }
    kind(f) {
      if (f.type === 'arp') return 'arp';
      const p = f.payload;
      if (p.proto === 'icmp') return 'icmp';
      if (p.proto === 'udp' && (p.dport === 67 || p.dport === 68)) return 'dhcp';
      if (p.proto === 'udp' && (p.dport === 53 || p.sport === 53)) return 'dns';
      return p.proto || 'other';
    }

    transmit(devId, port, frame) {
      const L = this.linkOf(devId, port);
      if (!L || !this.linkUp(L)) return;
      if (this.portState(devId, port) === 'blocked') return;
      const peer = this.peerOf(devId, port);
      if (this.portState(peer.dev, peer.port) === 'blocked') return;
      const step = this._step + 1;
      const f = clone(frame);
      this._q.push({ dev: peer.dev, port: peer.port, frame: f, step });
      const rec = { step, from: devId, to: peer.dev, fromPort: port, toPort: peer.port, link: L.id, kind: this.kind(f), info: this.describe(f), frame: clone(f) };
      this._trace.push(rec);
      this.captures.push(rec);
      if (this.captures.length > 2000) this.captures.splice(0, this.captures.length - 2000);
    }

    run() {
      let guard = 0;
      while (this._q.length && guard < 20000) {
        const ev = this._q.shift(); guard++;
        this._step = ev.step;
        const d = this.devices[ev.dev]; if (!d) continue;
        if (d.type === 'switch') this.swReceive(d, ev.port, ev.frame);
        else this.l3Receive(d, ev.port, ev.frame);
      }
      this._q = []; this._step = 0;
      for (const d of Object.values(this.devices)) d._pending = [];
      const t = this._trace; this._trace = [];
      return t;
    }

    swReceive(sw, inPort, frame) {
      if (this.portState(sw.id, inPort) !== 'up') return;
      const P = sw.ports[inPort]; let vlan;
      if (P.mode === 'trunk') { vlan = frame.tag == null ? P.native : frame.tag; if (!this.vlanAllowed(P, vlan)) return; }
      else { if (frame.tag != null) return; vlan = P.vlan; }
      if (!sw.vlans[vlan]) return;
      sw._mac = sw._mac || {};
      if (frame.src !== BCAST) sw._mac[vlan + '|' + frame.src] = inPort;
      this.swForward(sw, vlan, frame, inPort);
    }
    swForward(sw, vlan, frame, inPort) {
      const fromSvi = inPort === '__svi';
      if (!fromSvi && (frame.dst === sw.baseMac || frame.dst === BCAST)) {
        const i = this.ifaceByKey(sw, 'Vlan' + vlan);
        if (i && i.up) this.l3Handle(sw, i, frame);
        if (frame.dst === sw.baseMac) return;
      }
      sw._mac = sw._mac || {};
      const out = (p) => {
        const P = sw.ports[p];
        const tag = P.mode === 'trunk' ? (vlan === P.native ? null : vlan) : null;
        this.transmit(sw.id, p, Object.assign({}, frame, { tag }));
      };
      const known = frame.dst !== BCAST && sw._mac[vlan + '|' + frame.dst];
      if (known && known !== inPort && this.portState(sw.id, known) === 'up' && this.portInVlan(sw, known, vlan)) { out(known); return; }
      if (known === inPort) return;
      for (const p of sw.portOrder) {
        if (p === inPort || this.portState(sw.id, p) !== 'up' || !this.portInVlan(sw, p, vlan)) continue;
        out(p);
      }
    }

    l3Receive(dev, port, frame) {
      if (dev.os && !dev.os.installed) return; // machine sans système installé : éteinte / en installation
      const i = this.rxIface(dev, port, frame.tag);
      if (!i) return;
      if (frame.dst !== i.mac && frame.dst !== BCAST) return;
      this.l3Handle(dev, i, frame);
    }

    sendFrame(dev, ifc, frame) {
      frame.src = ifc.mac;
      if (dev.type === 'switch') { frame.tag = null; this.swForward(dev, ifc.vlan, frame, '__svi'); return; }
      frame.tag = ifc.vlan && !ifc.native ? ifc.vlan : null;
      this.transmit(dev.id, ifc.port, frame);
    }

    learnArp(dev, ip, mac, key) { dev._arp = dev._arp || {}; dev._arp[ip] = { mac, iface: key }; }

    l3Handle(dev, ifc, frame) {
      if (frame.type === 'arp') {
        const a = frame.payload;
        if (a.op === 'req') {
          if (ifc.ip && (a.tpa === ifc.ip || (dev.type==='router'&&this.natProxy?.(dev,ifc,a.tpa)))) {
            this.learnArp(dev, a.spa, a.sha, ifc.key);
            this.sendFrame(dev, ifc, { dst: a.sha, type: 'arp', payload: { op: 'rep', spa: a.tpa, sha: ifc.mac, tpa: a.spa, tha: a.sha } });
          }
        } else if (a.op === 'rep' && a.tha === ifc.mac) {
          this.learnArp(dev, a.spa, a.sha, ifc.key);
          const pend = (dev._pending || []).filter(p => p.nh === a.spa);
          dev._pending = (dev._pending || []).filter(p => p.nh !== a.spa);
          for (const p of pend) { const oi = this.ifaceByKey(dev, p.iface); if (oi) this.sendFrame(dev, oi, { dst: a.sha, type: 'ip', payload: p.pkt }); }
        }
        return;
      }
      const pkt = frame.payload;
      if(dev.type==='router')this.natIncoming?.(dev,ifc,pkt);
      const mine = pkt.dst === '255.255.255.255' || this.ownsIP(dev, pkt.dst) || (ifc.ip && pkt.dst === n2ip(bcastN(ifc.ip, ifc.mask)));
      if (mine) { this.local(dev, ifc, pkt); return; }
      if (dev.type !== 'router') return;
      // forwarding
      if (dev.acls && !this.aclPermit(dev, ifc.key, 'in', pkt)) { this.icmpError(dev, ifc, pkt, 'unreach', 'Administratively prohibited'); return; }
      pkt.ttl--;
      if (pkt.ttl <= 0) { this.icmpError(dev, ifc, pkt, 'ttl'); return; }
      const r = this.lookup(dev, pkt.dst);
      if (!r) { this.icmpError(dev, ifc, pkt, 'unreach'); return; }
      if (dev.acls && !this.aclPermit(dev, r.iface.key, 'out', pkt)) { this.icmpError(dev, ifc, pkt, 'unreach', 'Administratively prohibited'); return; }
      if(this.natOutgoing&&!this.natOutgoing(dev,ifc,r.iface,pkt))return;
      this.ipSend(dev, pkt);
    }

    aclPermit(dev, ifKey, dir, pkt) {
      const host = dev.ports[ifKey] || dev.subifs[ifKey]; if (!host) return true;
      const name = dir === 'in' ? host.aclIn : host.aclOut; if (!name) return true;
      const acl = dev.acls[name]; if (!acl) return true;
      for (const e of acl) {
        const srcOk = e.src === 'any' || inNet(pkt.src, e.src, wildToMask(e.swild || '0.0.0.0'));
        const dstOk = !e.ext || e.dst === 'any' || inNet(pkt.dst, e.dst, wildToMask(e.dwild || '0.0.0.0'));
        const protoOk = !e.ext || e.proto === 'ip' || e.proto === pkt.proto;
        const portOk = !e.port || (pkt.dport === e.port);
        if (srcOk && dstOk && protoOk && portOk) { e.hits = (e.hits || 0) + 1; return e.action === 'permit'; }
      }
      return false;
    }

    icmpError(dev, inIfc, pkt, type, info) {
      if (pkt.proto === 'icmp' && pkt.icmp.type !== 'echo') return;
      if (!inIfc.ip || !pkt.src || pkt.src === '0.0.0.0') return;
      this.ipSend(dev, { src: inIfc.ip, dst: pkt.src, ttl: 255, proto: 'icmp', icmp: { type, id: pkt.icmp ? pkt.icmp.id : 0, seq: pkt.icmp ? pkt.icmp.seq : 0, info } });
    }

    ipSend(dev, pkt, outKey) {
      if (pkt.dst === '255.255.255.255') {
        const ifs = this.l3Ifaces(dev).filter(i => i.up);
        const ifc = outKey ? ifs.find(i => i.key === outKey) : ifs[0];
        if (!ifc) return 'noiface';
        if (!pkt.src) pkt.src = ifc.ip || '0.0.0.0';
        this.sendFrame(dev, ifc, { dst: BCAST, type: 'ip', payload: pkt });
        return 'ok';
      }
      if (this.ownsIP(dev, pkt.dst)) {
        const own = this.l3Ifaces(dev).find(i => i.ip === pkt.dst && i.up);
        if (!pkt.src) pkt.src = own.ip;
        this.local(dev, own, pkt); return 'ok';
      }
      const r = this.lookup(dev, pkt.dst);
      if (!r) return 'noroute';
      const ifc = r.iface, nh = r.nh || pkt.dst;
      if (!pkt.src) pkt.src = ifc.ip;
      if (nh === n2ip(bcastN(ifc.ip, ifc.mask))) { this.sendFrame(dev, ifc, { dst: BCAST, type: 'ip', payload: pkt }); return 'ok'; }
      dev._arp = dev._arp || {};
      const e = dev._arp[nh];
      if (e) { this.sendFrame(dev, ifc, { dst: e.mac, type: 'ip', payload: pkt }); return 'ok'; }
      dev._pending = dev._pending || [];
      const already = dev._pending.some(p => p.nh === nh);
      dev._pending.push({ nh, iface: ifc.key, pkt });
      if (!already) this.sendFrame(dev, ifc, { dst: BCAST, type: 'arp', payload: { op: 'req', spa: ifc.ip, sha: ifc.mac, tpa: nh, tha: '0000.0000.0000' } });
      return 'ok';
    }

    local(dev, ifc, pkt) {
      dev._inbox = dev._inbox || [];
      if (pkt.proto === 'icmp') {
        if (pkt.icmp.type === 'echo') {
          if (pkt.dst === '255.255.255.255') return;
          this.ipSend(dev, { src: pkt.dst, dst: pkt.src, ttl: dev.type === 'router' || dev.type === 'switch' ? 255 : 128, proto: 'icmp', icmp: { type: 'reply', id: pkt.icmp.id, seq: pkt.icmp.seq } });
        } else dev._inbox.push(pkt);
        return;
      }
      if (pkt.proto === 'udp') {
        const d = pkt.data || {};
        if (pkt.dport === 68 && isHost(dev.type)) return this.dhcpClient(dev, pkt);
        if (pkt.dport === 67) {
          if (dev.type === 'router') return this.dhcpRouter(dev, ifc, pkt);
          if (dev.type === 'server' && dev.services.dhcp.on && (d.op === 'discover' || d.op === 'request')) return this.dhcpServer(dev, ifc, pkt);
          return;
        }
        if (pkt.dport === 53 && dev.type === 'server' && dev.services.dns.on && d.op === 'query') {
          const rec = dev.services.dns.records.find(r => r.name.toLowerCase() === String(d.name).toLowerCase());
          let ip = rec ? rec.ip : null;
          if (rec && rec.type === 'CNAME') { const t = dev.services.dns.records.find(r => r.name.toLowerCase() === rec.ip.toLowerCase()); ip = t ? t.ip : null; }
          this.ipSend(dev, { src: ifc.ip, dst: pkt.src, ttl: 128, proto: 'udp', sport: 53, dport: pkt.sport, data: { op: 'answer', id: d.id, name: d.name, ip } });
          return;
        }
        dev._inbox.push(pkt);
        return;
      }
      if (pkt.proto === 'tcp') {
        const d = pkt.data || {};
        if (d.op === 'SYN') {
          const open = this.tcpOpen(dev, pkt.dport);
          this.ipSend(dev, { src: pkt.dst, dst: pkt.src, ttl: 128, proto: 'tcp', sport: pkt.dport, dport: pkt.sport, data: { op: open ? 'SYN-ACK' : 'RST', id: d.id, banner: open ? this.tcpBanner(dev, pkt.dport) : null } });
        } else dev._inbox.push(pkt);
      }
    }

    tcpOpen(dev, port) {
      if (isHost(dev.type)) {
        const a = dev.apps || {};
        if (dev.os && !dev.os.installed) return false;
        if (port === 80 || port === 443) return !!(a.web && a.web.running !== false);
        if (port === 22) return !!(a.ssh && a.ssh.running !== false);
        if (port === 3306) return !!(a.mysql && a.mysql.running !== false);
        if (port === 3389) return !!(dev.os && /win/.test(dev.os.id) && dev.type === 'server');
        if (port === 8006) return !!(dev.os && dev.os.id === 'proxmox');
        if (port === 53) return !!(dev.services && dev.services.dns.on);
        return false;
      }
      if (dev.type === 'router' || dev.type === 'switch') return port === 23 || (port === 22 && dev.ssh);
      return false;
    }
    tcpBanner(dev, port) { return port === 22 ? 'SSH-2.0-OpenSSH' : port === 23 ? 'Telnet' : port === 80 ? 'HTTP/1.1 200 OK' : 'open'; }

    // ---- DHCP
    allocate(dev, mac, range, exclude) {
      dev.dhcpBindings = dev.dhcpBindings || {};
      const b = dev.dhcpBindings[mac];
      if (b && ip2n(b.ip) >= range[0] && ip2n(b.ip) <= range[1]) return b.ip;
      const used = new Set(Object.values(dev.dhcpBindings).map(x => x.ip));
      for (let n = range[0]; n <= range[1]; n++) {
        const ip = n2ip(n);
        if (used.has(ip) || exclude(ip)) continue;
        dev.dhcpBindings[mac] = { ip, mac };
        return ip;
      }
      return null;
    }
    routerPoolFor(dev, ref) {
      return Object.entries(dev.dhcpPools).find(([, p]) => p.net && p.mask && inNet(ref, p.net, p.mask));
    }
    dhcpRouter(dev, ifc, pkt) {
      const d = pkt.data;
      // relay response from server (unicast to giaddr)
      if ((d.op === 'offer' || d.op === 'ack' || d.op === 'nak') && d.giaddr) {
        const out = this.l3Ifaces(dev).find(i => i.ip === d.giaddr && i.up);
        if (out) this.ipSend(dev, { src: out.ip, dst: '255.255.255.255', ttl: 64, proto: 'udp', sport: 67, dport: 68, data: d }, out.key);
        return;
      }
      if (d.op !== 'discover' && d.op !== 'request') return;
      if (pkt.dst === '255.255.255.255' && ifc.helper && !this.ownsIP(dev, ifc.helper)) {
        this.ipSend(dev, { src: ifc.ip, dst: ifc.helper, ttl: 64, proto: 'udp', sport: 67, dport: 67, data: Object.assign({}, d, { giaddr: ifc.ip }) });
        return;
      }
      const ref = d.giaddr || ifc.ip; if (!ref) return;
      const found = this.routerPoolFor(dev, ref); if (!found) return;
      const [, pool] = found;
      const ownIps = new Set(this.l3Ifaces(dev).map(i => i.ip));
      const excl = ip => ownIps.has(ip) || dev.dhcpExcluded.some(([a, b]) => ip2n(ip) >= ip2n(a) && ip2n(ip) <= ip2n(b || a));
      const range = [netN(pool.net, pool.mask) + 1, bcastN(pool.net, pool.mask) - 1];
      this.dhcpReply(dev, ifc, pkt, { mask: pool.mask, gw: pool.gw || '', dns: pool.dns || '', domain: pool.domain || '' }, range, excl);
    }
    dhcpServer(dev, ifc, pkt) {
      const d = pkt.data;
      const ref = d.giaddr || ifc.ip;
      const pools = dev.services.dhcp.pools;
      let pool = pools.find(p => validIP(p.start) && validMask(p.mask) && inNet(ref, p.start, p.mask));
      if (!pool && !d.giaddr) pool = pools[0];
      if (!pool) return;
      const s = ip2n(pool.start), e = Math.min(s + (+pool.max || 1) - 1, bcastN(pool.start, pool.mask) - 1);
      const excl = ip => ip === dev.ip || ip === pool.gw || ip2n(ip) === netN(pool.start, pool.mask);
      this.dhcpReply(dev, ifc, pkt, { mask: pool.mask, gw: pool.gw === '0.0.0.0' ? '' : pool.gw, dns: pool.dns === '0.0.0.0' ? '' : pool.dns }, [s, e], excl);
    }
    dhcpReply(dev, ifc, pkt, opts, range, excl) {
      const d = pkt.data;
      if (d.op === 'request' && d.sid && d.sid !== ifc.ip) return; // other server chosen
      const ip = this.allocate(dev, d.chaddr, range, excl);
      if (!ip) return;
      const data = { op: d.op === 'discover' ? 'offer' : 'ack', xid: d.xid, chaddr: d.chaddr, yiaddr: ip, mask: opts.mask, gw: opts.gw, dns: opts.dns, sid: ifc.ip, giaddr: d.giaddr };
      if (d.giaddr) this.ipSend(dev, { src: ifc.ip, dst: d.giaddr, ttl: 64, proto: 'udp', sport: 67, dport: 67, data });
      else this.ipSend(dev, { src: ifc.ip, dst: '255.255.255.255', ttl: 64, proto: 'udp', sport: 67, dport: 68, data }, ifc.key);
    }
    dhcpClient(dev, pkt) {
      const d = pkt.data; const mac = dev.ports[dev.portOrder[0]].mac;
      if (d.chaddr !== mac || d.xid !== dev._xid) return;
      if (d.op === 'offer' && dev._dhcpState === 'selecting') {
        dev._dhcpState = 'requesting';
        this.ipSend(dev, { src: '0.0.0.0', dst: '255.255.255.255', ttl: 128, proto: 'udp', sport: 68, dport: 67, data: { op: 'request', xid: d.xid, chaddr: mac, yiaddr: d.yiaddr, sid: d.sid } });
      } else if (d.op === 'ack' && dev._dhcpState === 'requesting') {
        dev._dhcpState = 'bound';
        dev.ip = d.yiaddr; dev.mask = d.mask; dev.gw = d.gw || ''; dev.dns = d.dns || ''; dev._dhcpServer = d.sid;
      }
    }

    // ---------------------------------------------------------------- high level API
    ping(devId, dst, opts) {
      opts = opts || {};
      const dev = this.devices[devId];
      if(dev.powered===false)return {status:'noroute',trace:[]};
      dev._inbox = [];
      if (this.ownsIP(dev, dst) || dst === '127.0.0.1') return { status: 'reply', from: dst, ttl: isHost(dev.type) ? 128 : 255, trace: [] };
      const id = Math.floor(Math.random() * 1e9);
      const pkt = { src: opts.src || '', dst, ttl: opts.ttl || (isHost(dev.type) ? 128 : 255), proto: 'icmp', icmp: { type: 'echo', id, seq: opts.seq || 0 } };
      const st = this.ipSend(dev, pkt);
      if (st === 'noroute' || st === 'noiface') { this.run(); return { status: 'noroute', trace: [] }; }
      const trace = this.run();
      const r = (dev._inbox || []).find(p => p.proto === 'icmp' && p.icmp.id === id);
      if (!r) return { status: 'timeout', trace };
      return { status: r.icmp.type, from: r.src, ttl: r.ttl, info: r.icmp.info, trace };
    }
    traceroute(devId, dst, max) {
      const hops = []; const traces = [];
      for (let t = 1; t <= (max || 30); t++) {
        const r = this.ping(devId, dst, { ttl: t });
        traces.push(r.trace);
        hops.push(r);
        if (r.status === 'reply' || r.status === 'noroute' || r.status === 'unreach') break;
        if (r.status === 'timeout' && hops.length >= 3 && hops.slice(-3).every(h => h.status === 'timeout')) break;
      }
      return { hops, traces };
    }
    dhcpRenew(devId) {
      const dev = this.devices[devId];
      dev.ip = ''; dev.mask = ''; dev.gw = ''; dev.dns = '';
      dev._xid = Math.floor(Math.random() * 1e9); dev._dhcpState = 'selecting';
      const mac = dev.ports[dev.portOrder[0]].mac;
      const st = this.ipSend(dev, { src: '0.0.0.0', dst: '255.255.255.255', ttl: 128, proto: 'udp', sport: 68, dport: 67, data: { op: 'discover', xid: dev._xid, chaddr: mac } });
      const trace = st === 'ok' ? this.run() : [];
      const ok = dev._dhcpState === 'bound';
      if (!ok) { dev._dhcpState = 'failed'; }
      return { ok, trace };
    }
    dhcpRelease(devId) {
      const dev = this.devices[devId];
      const srv = Object.values(this.devices).find(d => d.dhcpBindings && d.dhcpBindings[dev.ports[dev.portOrder[0]].mac]);
      if (srv) delete srv.dhcpBindings[dev.ports[dev.portOrder[0]].mac];
      dev.ip = ''; dev.mask = ''; dev.gw = ''; dev.dns = ''; dev._dhcpState = 'released';
    }
    resolve(devId, name) {
      if (validIP(name)) return { ip: name, trace: [] };
      const dev = this.devices[devId];
      if (!dev.dns || !validIP(dev.dns)) return { ip: null, trace: [], err: 'nodns' };
      dev._inbox = [];
      const id = Math.floor(Math.random() * 1e9);
      const st = this.ipSend(dev, { src: '', dst: dev.dns, ttl: 128, proto: 'udp', sport: 49152 + (id % 10000), dport: 53, data: { op: 'query', id, name } });
      if (st !== 'ok') return { ip: null, trace: [], err: 'noroute' };
      const trace = this.run();
      const r = dev._inbox.find(p => p.proto === 'udp' && p.data && p.data.id === id);
      return { ip: r ? r.data.ip : null, trace, err: r ? (r.data.ip ? null : 'nxdomain') : 'timeout', server: dev.dns };
    }
    tcpConnect(devId, dst, port) {
      const dev = this.devices[devId]; dev._inbox = [];
      const id = Math.floor(Math.random() * 1e9);
      if (this.ownsIP(dev, dst)) return { status: this.tcpOpen(dev, port) ? 'open' : 'closed', trace: [] };
      const st = this.ipSend(dev, { src: '', dst, ttl: 128, proto: 'tcp', sport: 49152 + (id % 10000), dport: port, data: { op: 'SYN', id } });
      if (st !== 'ok') return { status: 'noroute', trace: [] };
      const trace = this.run();
      const r = dev._inbox.find(p => p.proto === 'tcp' && p.data.id === id);
      if (!r) { const u = dev._inbox.find(p => p.proto === 'icmp' && p.icmp.type === 'unreach'); return { status: u ? 'unreach' : 'timeout', trace }; }
      return { status: r.data.op === 'SYN-ACK' ? 'open' : 'closed', banner: r.data.banner, trace };
    }
    findByIP(ip) {
      for (const d of Object.values(this.devices)) if (this.l3Ifaces(d).some(i => i.ip === ip)) return d;
      return null;
    }

    // ---------------------------------------------------------------- persistence
    toJSON() {
      const strip = (k, v) => (k && k[0] === '_') ? undefined : v;
      return JSON.parse(JSON.stringify({ version: 1, devices: this.devices, links: this.links }, strip));
    }
    load(obj) {
      this.devices = obj.devices || {}; this.links = obj.links || {};
      for (const d of Object.values(this.devices)) {
        if (isHost(d.type)) { d.apps = d.apps || {}; d.fs = d.fs || {}; }
        if (d.type === 'router' && !d.acls) d.acls = {};
      }
      this.captures = [];
      this.recompute();
    }
  }

  const NL = { Net, ip2n, n2ip, maskLen, len2mask, inNet, netN, bcastN, validIP, validMask, classfulMask, wildToMask, shortIf, TYPES, isHost, BCAST, parseVlanList, vlanListStr, uid };
  if (typeof module !== 'undefined' && module.exports) module.exports = NL; else G.NL = NL;
})(typeof window !== 'undefined' ? window : globalThis);
