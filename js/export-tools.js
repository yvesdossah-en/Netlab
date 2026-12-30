/* NetLab — Exports : configurations IOS (.txt) et capture Wireshark (.pcap).
   Module additif : lit window.NETLAB (= S) et window.CiscoCLI, ne modifie pas le moteur.
   La capture est SYNTHÉTIQUE (trafic simulé), encodée en pcap classique (DLT_EN10MB). */
(function (G) {
  'use strict';
  const S = G.NETLAB, CiscoCLI = G.CiscoCLI, NL = G.NL;
  if (!S || !CiscoCLI) return;

  function download(name, data, mime) {
    const blob = data instanceof Uint8Array ? new Blob([data], { type: mime }) : new Blob([data], { type: mime });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    if (S.ui && S.ui.alert) { /* noop */ }
  }
  const toast = m => { const el = document.querySelector('#stLeft'); if (el) el.textContent = m; };

  // ---------------------------------------------------------------- Configs IOS
  function exportConfigs() {
    const net = S.net, devs = Object.values(net.devices).filter(d => d.type === 'router' || d.type === 'switch');
    if (!devs.length) { toast('Aucun routeur ni commutateur à exporter.'); return; }
    const parts = ['! ============================================================',
      '! NetLab — export des configurations (running-config)',
      '! ' + new Date().toISOString() + ' — ' + devs.length + ' équipement(s)',
      '! Configurations pédagogiques simulées (modèle NetLab, non vendeur).',
      '! ============================================================', ''];
    for (const d of devs) {
      let cfg = '';
      try { const c = new CiscoCLI(net, d.id); cfg = (c.runningConfig ? c.runningConfig() : c.exec('show running-config')) || ''; }
      catch (e) { cfg = '! (erreur de génération : ' + e.message + ')'; }
      parts.push('! ===================== ' + d.name + ' (' + d.type + ') =====================', cfg.trim(), '!', '');
    }
    download('netlab-configs.txt', parts.join('\n'), 'text/plain;charset=utf-8');
    toast(devs.length + ' configuration(s) exportée(s) → netlab-configs.txt');
  }

  // ---------------------------------------------------------------- PCAP
  const bytes = [];
  const reset = () => { bytes.length = 0; };
  const u8 = v => bytes.push(v & 0xff);
  const u16be = v => { u8(v >> 8); u8(v); };
  const u16le = v => { u8(v); u8(v >> 8); };
  const u32be = v => { u8(v >>> 24); u8(v >>> 16); u8(v >>> 8); u8(v); };
  const u32le = v => { u8(v); u8(v >>> 8); u8(v >>> 16); u8(v >>> 24); };
  const mac = s => { const o = String(s || '').split(':'); for (let i = 0; i < 6; i++) u8(parseInt(o[i] || '0', 16) || 0); };
  const ip = s => { const o = String(s || '0.0.0.0').split('.'); for (let i = 0; i < 4; i++) u8(+o[i] || 0); };
  const ipArr = s => { const o = String(s || '0.0.0.0').split('.'); return [+o[0] || 0, +o[1] || 0, +o[2] || 0, +o[3] || 0]; };
  function cksum(arr) { let s = 0; for (let i = 0; i < arr.length; i += 2) { s += ((arr[i] << 8) | (arr[i + 1] || 0)); } while (s >> 16) s = (s & 0xffff) + (s >>> 16); return (~s) & 0xffff; }
  // Checksum TCP/UDP sur pseudo-en-tête IPv4 (src, dst, 0, proto, longueur L4) + segment L4.
  function l4cksum(src, dst, proto, l4) { const ph = [...ipArr(src), ...ipArr(dst), 0, proto, (l4.length >> 8) & 0xff, l4.length & 0xff]; return cksum(ph.concat(l4)); }

  // construit un en-tête IPv4 (20o) + renvoie [octets] avec checksum calculé
  function ipv4(src, dst, proto, payloadLen, ttl) {
    const h = [0x45, 0, 0, 0, 0, 0, 0x40, 0, ttl & 0xff, proto, 0, 0, ...ipArr(src), ...ipArr(dst)];
    const total = 20 + payloadLen; h[2] = total >> 8; h[3] = total & 0xff;
    const c = cksum(h); h[10] = c >> 8; h[11] = c & 0xff; return h;
  }
  const PROTO = { icmp: 1, tcp: 6, udp: 17 };
  const ICMPTYPE = { echo: 8, reply: 0, ttl: 11, unreach: 3 };

  function icmp(p) { const t = ICMPTYPE[p.icmp && p.icmp.type] ?? 8; const id = (p.icmp && p.icmp.id || 0) % 65536, seq = (p.icmp && p.icmp.seq || 0) % 65536; const b = [t, 0, 0, 0, id >> 8, id & 0xff, seq >> 8, seq & 0xff, 0, 0, 0, 0]; const c = cksum(b); b[2] = c >> 8; b[3] = c & 0xff; return b; }
  function udp(p) { const sp = p.sport || 0, dp = p.dport || 0, len = 8; return [sp >> 8, sp & 0xff, dp >> 8, dp & 0xff, len >> 8, len & 0xff, 0, 0]; }
  const TCPFLAG = { SYN: 0x02, 'SYN-ACK': 0x12, SYNACK: 0x12, ACK: 0x10, FIN: 0x01, RST: 0x04, PSH: 0x18 };
  function tcp(p) { const sp = p.sport || 0, dp = p.dport || 0, fl = TCPFLAG[p.data && p.data.op] || 0x02; return [sp >> 8, sp & 0xff, dp >> 8, dp & 0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0x50, fl, 0x10, 0, 0, 0, 0, 0]; }

  // écrit une trame (Ethernet II + ARP, ou + IPv4/ICMP·UDP·TCP) ; renvoie null si non encodable.
  // PROTOCOLES ENCODÉS : ARP ; IPv4 avec ICMP (checksum calculé), UDP et TCP (en-têtes, checksum L4 = 0).
  // NON ENCODÉS (ignorés) : IPv6 et ND (type 'ip6'/'nd'). Les charges DHCP/DNS sont rendues au niveau UDP (ports), sans les options détaillées.
  function frameBytes(f) {
    if (!f || f.type === 'ip6' || f.type === 'nd') return null; // IPv6/ND non encodés (évite toute corruption)
    const b = [];
    const push = a => { for (const x of a) b.push(x & 0xff); };
    const macA = s => { const o = String(s || '0').split(':'); return [0, 1, 2, 3, 4, 5].map(i => parseInt(o[i] || '0', 16) || 0); };
    push(f.dst === (NL && NL.BCAST) ? [255, 255, 255, 255, 255, 255] : macA(f.dst));
    push(macA(f.src));
    if (f.tag != null) { push([0x81, 0x00, (f.tag >> 8) & 0x0f, f.tag & 0xff]); }
    if (f.type === 'arp') {
      push([0x08, 0x06]); const a = f.payload || {};
      push([0, 1, 0x08, 0, 6, 4, 0, a.op === 'reply' ? 2 : 1]);
      push(macA(a.sha)); push(ipArr(a.spa)); push(macA(a.tha)); push(ipArr(a.tpa));
    } else {
      const p = f.payload; if (!p || !p.src || String(p.src).includes(':')) return null; // garde IPv4 uniquement
      let l4 = p.proto === 'icmp' ? icmp(p) : p.proto === 'udp' ? udp(p) : p.proto === 'tcp' ? tcp(p) : icmp(p);
      if (p.proto === 'tcp' || p.proto === 'udp') { let c = l4cksum(p.src, p.dst, PROTO[p.proto], l4); if (p.proto === 'udp' && c === 0) c = 0xffff; const off = p.proto === 'tcp' ? 16 : 6; l4[off] = c >> 8; l4[off + 1] = c & 0xff; }
      push([0x08, 0x00]); push(ipv4(p.src, p.dst, PROTO[p.proto] || 1, l4.length, p.ttl || 64)); push(l4);
    }
    return b;
  }

  function exportPcap() {
    const caps = (S.net.captures || []);
    if (!caps.length) { toast('Capture vide : lance un ping en mode Simulation, puis réessaie.'); return; }
    reset();
    // en-tête global pcap (little-endian, DLT_EN10MB=1)
    u32le(0xa1b2c3d4); u16le(2); u16le(4); u32le(0); u32le(0); u32le(65535); u32le(1);
    const base = Math.floor(Date.now() / 1000); let usec = 0, n = 0, skipped = 0;
    for (const r of caps) {
      const fb = frameBytes(r.frame); if (!fb) { skipped++; continue; }
      usec += 731; let sec = base + Math.floor(usec / 1e6), us = usec % 1e6;
      u32le(sec); u32le(us); u32le(fb.length); u32le(fb.length);
      for (const x of fb) u8(x); n++;
    }
    download('netlab-capture.pcap', Uint8Array.from(bytes), 'application/vnd.tcpdump.pcap');
    toast(n + ' paquet(s) ARP/IPv4 exporté(s) → netlab-capture.pcap' + (skipped ? ' (' + skipped + ' trame(s) IPv6/ND non encodée(s))' : '') + ' — capture SYNTHÉTIQUE');
  }

  // ---------------------------------------------------------------- Menu
  function addMenu() {
    const dd = document.querySelector('#dd-fichier'); if (!dd || dd.querySelector('.nl-export')) return;
    const sep = document.createElement('div'); sep.className = 'nl-dd-sep';
    const mk = (label, fn) => { const btn = document.createElement('button'); btn.className = 'nl-export'; btn.textContent = label; btn.addEventListener('click', fn); return btn; };
    const anchor = dd.querySelector('#labsMenu') || dd.querySelector('.nl-dd-lab');
    const frag = document.createDocumentFragment();
    frag.append(sep, mk('Exporter les configurations (.txt)', exportConfigs), mk('Exporter la capture (.pcap)', exportPcap));
    if (anchor) dd.insertBefore(frag, anchor); else dd.append(frag);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addMenu); else addMenu();
  // exposer pour tests / usage externe
  S.exportConfigs = exportConfigs; S.exportPcap = exportPcap;
})(window);
