/* NETLAB — IPv6 (adressage, link-local, ICMPv6, découverte de voisins ND, routage statique, SLAAC).
   Tout est simulé en local. Les trames IPv6 utilisent type:'ip6' et la découverte de voisins type:'nd'. */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype, BCAST = 'ffff.ffff.ffff';

  // ---------- Utilitaires d'adresses 128 bits (BigInt) ----------
  function expand(a) {
    a = String(a).trim().toLowerCase().split('%')[0];
    if (!a) return null;
    let head = a, tail = '';
    if (a.indexOf('::') >= 0) { const parts = a.split('::'); if (parts.length > 2) return null; head = parts[0]; tail = parts[1]; }
    const hp = head ? head.split(':') : [], tp = tail ? tail.split(':') : [];
    if (a.indexOf('::') < 0 && hp.length !== 8) return null;
    const miss = 8 - hp.length - tp.length; if (miss < 0) return null;
    const groups = [...hp, ...Array(a.indexOf('::') >= 0 ? miss : 0).fill('0'), ...tp];
    if (groups.length !== 8) return null;
    for (const g of groups) if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    return groups.map(g => g.padStart(4, '0')).join('');
  }
  function toBig(a) { const h = expand(a); return h === null ? null : BigInt('0x' + h); }
  function fromBig(n) {
    const h = n.toString(16).padStart(32, '0'); const g = [];
    for (let i = 0; i < 8; i++) g.push(h.slice(i * 4, i * 4 + 4).replace(/^0+(?=.)/, ''));
    // compression :: de la plus longue suite de 0
    let best = -1, bestLen = 0, i = 0;
    while (i < 8) { if (g[i] === '0') { let j = i; while (j < 8 && g[j] === '0') j++; if (j - i > bestLen) { bestLen = j - i; best = i; } i = j; } else i++; }
    if (bestLen > 1) { const left = g.slice(0, best).join(':'), right = g.slice(best + bestLen).join(':'); return (left + '::' + right).replace(/:::+/, '::') || '::'; }
    return g.join(':');
  }
  const isV6 = a => a != null && String(a).includes(':') && toBig(a) !== null;
  const maskBig = plen => plen <= 0 ? 0n : ((1n << 128n) - 1n) ^ ((1n << BigInt(128 - plen)) - 1n);
  function sameNet(a, b, plen) { const x = toBig(a), y = toBig(b); if (x == null || y == null) return false; const m = maskBig(plen); return (x & m) === (y & m); }
  const isMulticast = a => { const b = toBig(a); return b != null && (b >> 120n) === 0xffn; };
  const isLinkLocal = a => { const b = toBig(a); return b != null && (b >> 118n) === (0xfe80n >> 2n << 0n) >> 0n ? false : a.toLowerCase().startsWith('fe80'); };
  const ALLNODES = 'ff02::1';

  // EUI-64 depuis une MAC Cisco (aaaa.bbbb.cccc)
  function eui64(mac) {
    const hex = mac.replace(/\./g, ''); if (hex.length !== 12) return 0n;
    const b = hex.match(/.{2}/g).map(x => parseInt(x, 16)); b[0] ^= 0x02;
    const id = [b[0], b[1], b[2], 0xff, 0xfe, b[3], b[4], b[5]].map(x => x.toString(16).padStart(2, '0')).join('');
    return BigInt('0x' + id);
  }
  function linkLocal(mac) { return fromBig((0xfe80n << 112n) | eui64(mac)); }
  function slaacAddr(prefix, plen, mac) { const p = toBig(prefix) & maskBig(plen); return fromBig(p | eui64(mac)); }

  // ---------- Config IPv6 par interface ----------
  function cfg6(dev, key) {
    if (NL.isHost(dev.type)) return dev;
    if (dev.subifs && dev.subifs[key]) return dev.subifs[key];
    if (key && key.startsWith('Vlan')) return (dev.svi && dev.svi[key.slice(4)]) || {};
    return dev.ports[key] || {};
  }
  // Interfaces IPv6 : link-local auto + adresse globale configurée
  P.l3Ifaces6 = function (dev) {
    return this.l3Ifaces(dev).map(i => {
      const c = cfg6(dev, i.key), ll = linkLocal(i.mac), addrs = [];
      if (c.ip6 && isV6(c.ip6)) addrs.push({ ip: c.ip6, plen: c.plen6 || 64 });
      return { key: i.key, mac: i.mac, up: i.up, vlan: i.vlan, native: i.native, port: i.port, ll, addrs, all: [ll, ...addrs.map(a => a.ip)] };
    }).filter(i => i.up || NL.isHost(dev.type));
  };
  P.ownsIP6 = function (dev, addr) {
    const t = toBig(addr); if (t == null) return false;
    return this.l3Ifaces6(dev).some(i => i.up && i.all.some(a => toBig(a) === t));
  };
  P.v6Enabled = function (dev) { return NL.isHost(dev.type) ? !!(dev.ip6 || dev.ip6mode === 'auto') : (dev.ipv6Routing || this.l3Ifaces6(dev).some(i => i.addrs.length)); };

  // ---------- Table de routage IPv6 ----------
  P.lookup6 = function (dev, dst) {
    const ifs = this.l3Ifaces6(dev).filter(i => i.up);
    const dstLL = String(dst).toLowerCase().startsWith('fe80');
    // on-link (préfixe connecté) ou lien-local : livraison directe
    for (const i of ifs) {
      if (dstLL && i.ll) return { iface: i, nh: dst, direct: true };
      for (const a of i.addrs) if (sameNet(a.ip, dst, a.plen)) return { iface: i, nh: dst, direct: true };
    }
    // routes statiques + dynamiques (OSPFv3…)
    const routes = [...(dev.routes6 || []), ...(dev._dyn6 || [])].filter(r => sameNet(r.prefix, dst, r.plen)).sort((a, b) => b.plen - a.plen);
    for (const r of routes) { const i = (r.iface && ifs.find(x => x.key === r.iface)) || ifs.find(x => x.all.some(a => sameNet(a, r.nh, 64))) || ifs.find(x => x.addrs.length); if (i) return { iface: i, nh: r.nh }; }
    // passerelle par défaut (hôte)
    if (NL.isHost(dev.type) && dev.gw6) { const i = ifs[0]; if (i) return { iface: i, nh: dev.gw6 }; }
    const def = (dev.routes6 || []).find(r => r.plen === 0); if (def) { const i = ifs.find(x => x.addrs.length) || ifs[0]; if (i) return { iface: i, nh: def.nh }; }
    return null;
  };

  // ---------- Émission IPv6 ----------
  P.ipSend6 = function (dev, pkt, outKey) {
    pkt.v = 6;
    if (this.ownsIP6(dev, pkt.dst)) { const i = this.l3Ifaces6(dev).find(x => x.all.some(a => toBig(a) === toBig(pkt.dst))); if (!pkt.src) pkt.src = i.addrs[0] ? i.addrs[0].ip : i.ll; this.local6(dev, i, pkt); return 'ok'; }
    const r = this.lookup6(dev, pkt.dst); if (!r) return 'noroute';
    const ifc = r.iface, nh = r.nh;
    if (!pkt.src) pkt.src = ifc.addrs[0] ? ifc.addrs[0].ip : ifc.ll;
    dev._nd6 = dev._nd6 || {};
    const key = fromBig(toBig(nh)), e = dev._nd6[key];
    if (e) { this.sendFrame(dev, this._if4(dev, ifc.key), { dst: e.mac, type: 'ip6', payload: pkt }); return 'ok'; }
    dev._pending6 = dev._pending6 || [];
    if (!dev._pending6.some(p => p.nh === key)) {
      this.sendFrame(dev, this._if4(dev, ifc.key), { dst: BCAST, type: 'nd', nd: { op: 'ns', target: nh, src: pkt.src, lla: ifc.mac } });
    }
    dev._pending6.push({ nh: key, iface: ifc.key, pkt });
    return 'ok';
  };
  P._if4 = function (dev, key) { return this.l3Ifaces(dev).find(i => i.key === key); };

  // ---------- Réception IPv6 + ND (branché sur l3Handle) ----------
  const l3Handle = P.l3Handle;
  P.l3Handle = function (dev, ifc, frame) {
    if (frame.type === 'nd') return this.ndHandle(dev, ifc, frame);
    if (frame.type === 'ip6') {
      const pkt = frame.payload;
      if (this.ownsIP6(dev, pkt.dst) || String(pkt.dst).toLowerCase() === ALLNODES) { this.local6(dev, this._if6(dev, ifc.key), pkt); return; }
      if (dev.type !== 'router' || !dev.ipv6Routing) return;
      pkt.hlim = (pkt.hlim || 64) - 1;
      if (pkt.hlim <= 0) { this.icmp6Error(dev, ifc, pkt, 3); return; }
      const r = this.lookup6(dev, pkt.dst); if (!r) { this.icmp6Error(dev, ifc, pkt, 1); return; }
      this.ipSend6(dev, pkt);
      return;
    }
    return l3Handle.call(this, dev, ifc, frame);
  };
  P._if6 = function (dev, key) { return this.l3Ifaces6(dev).find(i => i.key === key); };

  P.ndHandle = function (dev, ifc, frame) {
    const nd = frame.nd, i6 = this._if6(dev, ifc.key); if (!i6) return;
    if (nd.op === 'ns') {
      if (i6.all.some(a => toBig(a) === toBig(nd.target))) {
        dev._nd6 = dev._nd6 || {}; if (nd.src && nd.lla) dev._nd6[fromBig(toBig(nd.src))] = { mac: nd.lla };
        this.sendFrame(dev, this._if4(dev, ifc.key), { dst: nd.lla || BCAST, type: 'nd', nd: { op: 'na', target: nd.target, src: nd.target, lla: ifc.mac } });
      }
    } else if (nd.op === 'na') {
      dev._nd6 = dev._nd6 || {}; dev._nd6[fromBig(toBig(nd.target))] = { mac: nd.lla };
      const key = fromBig(toBig(nd.target)), pend = (dev._pending6 || []).filter(p => p.nh === key);
      dev._pending6 = (dev._pending6 || []).filter(p => p.nh !== key);
      for (const p of pend) { const oi = this._if4(dev, p.iface); if (oi) this.sendFrame(dev, oi, { dst: nd.lla, type: 'ip6', payload: p.pkt }); }
    }
  };

  P.local6 = function (dev, ifc, pkt) {
    dev._inbox6 = dev._inbox6 || [];
    if (pkt.proto === 'icmp6') {
      if (pkt.icmp6.type === 128) { // echo request -> reply
        this.ipSend6(dev, { src: pkt.dst === ALLNODES ? (ifc.addrs[0] ? ifc.addrs[0].ip : ifc.ll) : pkt.dst, dst: pkt.src, hlim: 64, proto: 'icmp6', icmp6: { type: 129, id: pkt.icmp6.id, seq: pkt.icmp6.seq } });
      } else dev._inbox6.push(pkt);
      return;
    }
    if (pkt.proto === 'udp' || pkt.proto === 'tcp') dev._inbox6.push(pkt);
  };
  P.icmp6Error = function (dev, ifc, pkt, type) {
    if (pkt.proto === 'icmp6' && pkt.icmp6.type !== 128) return;
    const i6 = this._if6(dev, ifc.key); const src = i6 && (i6.addrs[0] ? i6.addrs[0].ip : i6.ll); if (!src || !pkt.src) return;
    this.ipSend6(dev, { src, dst: pkt.src, hlim: 64, proto: 'icmp6', icmp6: { type: type === 3 ? 3 : 1, id: pkt.icmp6 ? pkt.icmp6.id : 0, seq: pkt.icmp6 ? pkt.icmp6.seq : 0 } });
  };

  // ---------- API haut niveau ----------
  P.ping6 = function (devId, dst) {
    const dev = this.devices[devId]; if (!dev || dev.powered === false) return { status: 'noroute', trace: [] };
    if (!isV6(dst)) return { status: 'noroute', trace: [] };
    dst = fromBig(toBig(dst));
    dev._inbox6 = [];
    if (this.ownsIP6(dev, dst)) return { status: 'reply', from: dst, hlim: 64, trace: [] };
    const id = Math.floor(Math.random() * 1e9);
    const st = this.ipSend6(dev, { dst, hlim: NL.isHost(dev.type) ? 64 : 255, proto: 'icmp6', icmp6: { type: 128, id, seq: 0 } });
    if (st === 'noroute') { this.run(); return { status: 'noroute', trace: [] }; }
    const trace = this.run();
    const r = (dev._inbox6 || []).find(p => p.proto === 'icmp6' && p.icmp6.id === id && p.icmp6.type === 129);
    if (r) return { status: 'reply', from: r.src, hlim: r.hlim, trace };
    const err = (dev._inbox6 || []).find(p => p.proto === 'icmp6' && p.icmp6.id === id);
    return { status: err ? (err.icmp6.type === 1 ? 'unreach' : 'timeout') : 'timeout', trace };
  };
  P.neighbors6 = function (dev) { return Object.entries(dev._nd6 || {}).map(([ip, e]) => ({ ip: fromBig(toBig(ip)), mac: e.mac })); };

  // SLAAC : un hôte en « auto » dérive son adresse du préfixe annoncé par un routeur voisin
  P.slaac = function (dev) {
    if (!NL.isHost(dev.type)) return false;
    const p = dev.portOrder[0], peer = this.peerOf(dev.id, p); if (!peer) return false;
    // suit la liaison jusqu'à trouver un routeur avec un préfixe /64
    const seen = new Set(); let frontier = [{ dev: this.devices[peer.dev], port: peer.port }];
    while (frontier.length) {
      const { dev: nd } = frontier.shift(); if (!nd || seen.has(nd.id)) continue; seen.add(nd.id);
      if (nd.type === 'router' && nd.ipv6Routing) { const i = this.l3Ifaces6(nd).find(x => x.up && x.addrs[0]); if (i) { dev.ip6 = slaacAddr(i.addrs[0].ip, i.addrs[0].plen, dev.ports[p].mac); dev.plen6 = i.addrs[0].plen; dev.gw6 = i.ll; return true; } }
      if (nd.type === 'switch') for (const q of nd.portOrder) { const pe = this.peerOf(nd.id, q); if (pe && !seen.has(pe.dev)) frontier.push({ dev: this.devices[pe.dev], port: pe.port }); }
    }
    return false;
  };

  // Étiquettes de capture
  const kind = P.kind; P.kind = function (f) { if (f.type === 'ip6') return 'icmp6'; if (f.type === 'nd') return 'nd'; return kind.call(this, f); };
  const describe = P.describe; P.describe = function (f) {
    if (f.type === 'nd') return f.nd.op === 'ns' ? `ND : qui a ${f.nd.target} ?` : `ND : ${f.nd.target} est à ${f.nd.lla}`;
    if (f.type === 'ip6') { const p = f.payload; if (p.proto === 'icmp6') return `ICMPv6 ${p.icmp6.type === 128 ? 'echo request' : p.icmp6.type === 129 ? 'echo reply' : 'type ' + p.icmp6.type} ${p.src} → ${p.dst}`; return `IPv6 ${p.proto} ${p.src} → ${p.dst}`; }
    return describe.call(this, f);
  };

  G.NLV6 = { expand, toBig, fromBig, isV6, sameNet, linkLocal, slaacAddr, eui64, cfg6 };
})(window);
