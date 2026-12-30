/* NETLAB — interface : plan de travail, palette, câblage, fenêtres d'équipements, animation des paquets */
(function () {
  'use strict';
  const { NL, NLOS, NLApps, CiscoCLI } = window;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const SVG = 'http://www.w3.org/2000/svg';
  const esc = NLApps.esc;
  const h = (tag, attrs, html) => { const e = document.createElement(tag); if (attrs) for (const k in attrs) { if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); } if (html != null) e.innerHTML = html; return e; };

  // notes persisted with the lab
  const _toJSON = NL.Net.prototype.toJSON, _load = NL.Net.prototype.load;
  NL.Net.prototype.toJSON = function () { const o = _toJSON.call(this); o.notes = this.notes || []; return o; };
  NL.Net.prototype.load = function (o) { _load.call(this, o); this.notes = o.notes || []; };

  const S = {
    iconView: 'logical', net: new NL.Net(), tool: 'select', cable: null, place: null, sel: null,
    view: { x: 0, y: 0, k: 1 }, mode: 'realtime', wins: {}, cli: {}, termBuf: {}, sess: {}, z: 100,
    pduSrc: null, cableStart: null, anim: [], animating: false, events: []
  };
  S.net.notes = [];
  window.NETLAB = S;

  // ------------------------------------------------------------------ icons
  const OSCOL = { win: '#2f80ed', ubuntu: '#e95420', debian: '#c70036', proxmox: '#e57000' };
  function osColor(d) { if (!d.os) return '#6c7a8c'; const o = NLOS.OS[d.os.id]; return o.family === 'win' ? OSCOL.win : OSCOL[o.distro] || '#888'; }
  function icon(type, col, sub) {
    if (type === 'plc') return `<g><rect x="-18" y="-14" width="36" height="28" rx="3" fill="#4a3a12" stroke="#e0b23c" stroke-width="1.5"/><rect x="-14" y="-10" width="28" height="7" rx="1" fill="#1c1608"/><text x="0" y="-4" text-anchor="middle" font-size="5" fill="#e0b23c">PLC</text><g fill="#e0b23c">${[-12,-6,0,6,12].map(x=>`<rect x="${x-1.5}" y="5" width="3" height="6"/>`).join('')}</g></g>`;
    if (type === 'iot') return `<g><rect x="-15" y="-15" width="30" height="30" rx="6" fill="#263445" stroke="${col || '#7cc6ff'}" stroke-width="1.5"/><circle cx="0" cy="0" r="6" fill="none" stroke="${col || '#7cc6ff'}" stroke-width="1.6"/><circle cx="0" cy="0" r="2.2" fill="${col || '#7cc6ff'}"/><path d="M-9-9l3 3M9-9l-3 3M-9 9l3-3M9 9l-3-3" stroke="${col || '#7cc6ff'}" stroke-width="1.4"/></g>`;
    if (type === 'phone') return `<g><rect x="-16" y="-20" width="32" height="40" rx="4" fill="#20304a" stroke="${col}" stroke-width="1.5"/><rect x="-11" y="-15" width="22" height="14" rx="1.5" fill="#2e4a6e"/><circle cx="-7" cy="6" r="2.2" fill="#6fa8dc"/><circle cx="0" cy="6" r="2.2" fill="#6fa8dc"/><circle cx="7" cy="6" r="2.2" fill="#6fa8dc"/><circle cx="-7" cy="13" r="2.2" fill="#6fa8dc"/><circle cx="0" cy="13" r="2.2" fill="#6fa8dc"/><circle cx="7" cy="13" r="2.2" fill="#6fa8dc"/></g>`;
    if (type === 'switch' && sub === 'ap') return `<g><ellipse cx="0" cy="10" rx="24" ry="7" fill="#426672"/><rect x="-24" y="2" width="48" height="10" rx="2" fill="#5d8391" stroke="#355b69" stroke-width=".8"/><circle cx="0" cy="7" r="1.6" fill="#53d77b"/><path d="M-10-10a14 14 0 0 1 20 0M-6-6a8 8 0 0 1 12 0" stroke="${col}" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="0" cy="-2" r="2" fill="${col}"/></g>`;
    if (type === 'switch' && sub === 'wlc') return `<g><rect x="-26" y="-10" width="52" height="24" rx="3" fill="#3a2f6a" stroke="#b0a0ff" stroke-width="1"/><path d="M-16-2h32M-16 4h32" stroke="#b0a0ff" stroke-width="1.4"/><path d="M-20-16a26 26 0 0 1 40 0" stroke="${col}" stroke-width="2" fill="none" stroke-linecap="round"/><text x="0" y="9" text-anchor="middle" font-size="7" fill="#d8ccff">WLC</text></g>`;
    if (S.iconView === 'hardware') return NLR.icon(type,col);
    col = '#6f97aa';
    switch (type) {
      case 'router': return `<g><ellipse cx="0" cy="7" rx="26" ry="10" fill="#426672"/><rect x="-26" y="-5" width="52" height="12" fill="#567e8c"/><ellipse cx="0" cy="-5" rx="26" ry="10" fill="#7c9fa9" stroke="#385e6a" stroke-width="1"/><path d="M-13-5h9m-3-3l3 3-3 3M13-5h-9m3-3l-3 3 3 3M0-13v5m-3-2l3 2 3-2M0 3v-5m-3 2l3-2 3 2" stroke="#fff" stroke-width="1.6" fill="none"/></g>`;
      case 'switch': return `<g><path d="M-30-6l8-8h52l-8 8z" fill="#90aab4"/><path d="M22-6l8-8v20l-8 8z" fill="#426672"/><rect x="-30" y="-6" width="52" height="20" fill="#5d8391" stroke="#355b69" stroke-width=".8"/>${[-22,-12,-2,8].map(x=>`<rect x="${x}" y="-1" width="6" height="4" fill="#e9f2f5"/><rect x="${x}" y="6" width="6" height="4" fill="#e9f2f5"/>`).join('')}</g>`;
      case 'pc': return `<g><rect x="-22" y="-20" width="44" height="30" rx="3" fill="#1a2230" stroke="${col}" stroke-width="2"/><rect x="-18" y="-16" width="36" height="22" fill="${col}" opacity=".85"/><path d="M-6 10h12l3 8h-18z" fill="#56657a"/><rect x="-14" y="17" width="28" height="3" rx="1" fill="#56657a"/></g>`;
      case 'laptop': return `<g><rect x="-20" y="-18" width="40" height="26" rx="3" fill="#1a2230" stroke="${col}" stroke-width="2"/><rect x="-16" y="-14" width="32" height="18" fill="${col}" opacity=".85"/><path d="M-26 9h52l-5 8h-42z" fill="#56657a"/></g>`;
      case 'server': return `<g><rect x="-16" y="-24" width="32" height="46" rx="3" fill="#202a3a" stroke="${col}" stroke-width="2"/>${[-17, -8, 1].map(y => `<rect x="-11" y="${y}" width="22" height="6" rx="1" fill="#33435a"/><circle cx="7" cy="${y + 3}" r="1.6" fill="#53d77b"/>`).join('')}<rect x="-11" y="11" width="22" height="6" rx="1" fill="${col}"/></g>`;
    }
    return '';
  }

  // ------------------------------------------------------------------ palette
  const FW_ICON = '<g><rect x="-22" y="-16" width="44" height="32" rx="3" fill="#c0442f"/><g stroke="#fff" stroke-width="1.4" fill="none"><path d="M-22-5h44M-22 5h44M-8-16v11M8-16v11M0-5v10M-15 5v11M15 5v11"/></g></g>';
  const PAL = {
    palNet: [{type:'router',fw:true,firewallEdition:'asa',desc:'WAN · LAN · DMZ',label:'ASA — simulation'}, {type:'router',fw:true,firewallEdition:'pfsense',desc:'WAN · LAN · DMZ',label:'pfSense — simulation'}, { type: 'router', label: 'Routeur Cisco 2911' }, { type: 'switch', label: 'Switch Catalyst 2960' }, {type:'router',profile:'wan',label:'Routeur WAN modulaire'}, {type:'switch',profile:'sfp',label:'Switch 24 RJ45 + 2 SFP'}, {type:'switch',profile:'gigabit',label:'Switch L2 · 26 Gigabit RJ45'}, {type:'switch',subtype:'ap',label:'Point d\u2019accès Wi-Fi'}, {type:'switch',subtype:'wlc',label:'Contrôleur WLC'}],
    palPc: [{ type: 'pc', os: 'win11', label: 'PC Windows 11' }, { type: 'pc', os: 'win10', label: 'PC Windows 10' }, { type: 'pc', os: 'ubuntu', label: 'PC Ubuntu 24.04' }, { type: 'laptop', os: 'win11', label: 'Portable Windows 11' }, { type: 'phone', label: 'Téléphone IP' }, { type: 'iot', iotKind: 'motion', label: 'Capteur de mouvement' }, { type: 'iot', iotKind: 'thermometer', label: 'Thermomètre' }, { type: 'iot', iotKind: 'lamp', label: 'Lampe connectée' }, { type: 'iot', iotKind: 'fan', label: 'Ventilateur' }, { type: 'iot', iotKind: 'door', label: 'Porte connectée' }, { type: 'plc', label: 'Automate PLC' }, { type: 'iot', iotKind: 'level', label: 'Capteur de niveau' }, { type: 'iot', iotKind: 'pressure', label: 'Capteur de pression' }, { type: 'iot', iotKind: 'pump', label: 'Pompe' }, { type: 'iot', iotKind: 'valve', label: 'Vanne' }],
    palSrv: [{ type: 'server', os: 'winsrv2022', label: 'Windows Server 2022' }, { type: 'server', os: 'winsrv2025', label: 'Windows Server 2025' }, { type: 'server', os: 'ubuntusrv', label: 'Ubuntu Server 24.04' }, { type: 'server', os: 'debian', label: 'Debian 12' }, { type: 'server', os: 'proxmox', label: 'Proxmox VE 8' }]
  };
  function palIcon(it) {
    if (it.fw) return FW_ICON;
    const col = it.os ? (NLOS.OS[it.os].family === 'win' ? OSCOL.win : OSCOL[NLOS.OS[it.os].distro]) : null;
    return icon(it.type, col, it.subtype);
  }
  function nodeIcon(d) { return d.fw ? FW_ICON : icon(d.type, osColor(d), d.subtype); }
  for (const [id, items] of Object.entries(PAL)) {
    const box = $('#' + id); if (!box) continue;
    for (const it of items) {
      const b = h('button', { class: 'pal-card', title: it.label + ' — cliquer puis placer sur le plan' }, `<span class="pc-ic"><svg viewBox="-32 -26 64 50">${palIcon(it)}</svg></span><b>${esc(it.label)}</b><small>${esc(it.desc || (it.profile==='gigabit'?'26 ports RJ45 Gigabit':it.profile==='sfp'?'24 RJ45 + 2 SFP':it.type==='router'?'Routeur simulé':it.type==='switch'?'Commutateur simulé':it.os?'Système à installer':'Équipement simulé'))}</small>`);
      b.onclick = () => setPlace(it, b);
      box.appendChild(b);
    }
  }
  // Connexions (câbles) sous forme de cartes
  (function () {
    const box = $('#palConn'); if (!box) return;
    const CAB = [['auto', 'Automatique', 'Choix auto'], ['straight', 'Droit', 'PC ↔ switch'], ['cross', 'Croisé', 'Switch ↔ switch'], ['fiber-mm', 'Fibre MM', 'Multimode'], ['fiber-sm', 'Fibre SM', 'Monomode'], ['serial-dce', 'Série DCE', 'WAN'], ['serial-dte', 'Série DTE', 'WAN'], ['console', 'Console', 'Administration']];
    for (const [k, lab, d] of CAB) {
      const b = h('button', { class: 'pal-card', 'data-cable': k, title: NLA.CABLES[k] }, `<span class="pc-ic">${NLR.cableSvg(k)}</span><b>${esc(lab)}</b><small>${esc(d)}</small>`);
      b.onclick = () => { setTool('select'); S.cable = k; clearPalette(); b.classList.add('on'); hint('Câble ' + lab.toLowerCase() + ' : clique sur le premier équipement'); };
      box.appendChild(b);
    }
  })();
  function clearPalette() { $$('.pal-card.on, [data-tool].on').forEach(x => x.classList.remove('on')); }
  function setTool(t) {
    S.tool = t; S.place = null; S.cable = null; S.cableStart = null; S.pduSrc = null; $('#ghost').style.display = 'none';
    clearPalette();
    if (t === 'connect') { S.tool = 'select'; S.cable = 'auto'; $$('.tb.tool[data-tool="connect"],.tool[data-tool="connect"]').forEach(x => x.classList.add('on')); hint('Connexion : clique sur le premier équipement, puis le second (câblage automatique)'); return; }
    $$(`[data-tool="${t}"]`).forEach(b=>b.classList.add('on'));
    hint({ select: '', delete: 'Clique sur un équipement, un câble ou une note pour le supprimer', pdu: 'Ping rapide : clique sur l’équipement source', note: 'Clique sur le plan pour poser une note' }[t]);
  }
  function setPlace(it, b) { setTool('select'); S.place = it; clearPalette(); b.classList.add('on'); hint('Clique sur le plan pour placer : ' + it.label + ' (Échap pour annuler)'); }
  $$('[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
  $$('[data-cable]').forEach(b => b.onclick = () => { setTool('select'); S.cable = b.dataset.cable; clearPalette(); b.classList.add('on'); const lab = b.querySelector('b')?.textContent || NLA.CABLES[b.dataset.cable] || 'réseau'; hint('Câble ' + lab.toLowerCase() + ' : clique sur le premier équipement'); });
  function hint(t) { const e = $('#hint'); e.textContent = t || ''; e.style.display = t ? 'block' : 'none'; }
  function status(t) { $('#stLeft').textContent = t; }

  // ------------------------------------------------------------------ render
  const world = $('#world'), gNodes = $('#nodes'), gLinks = $('#links'), gAnim = $('#anim'), gNotes = $('#notes');
  function applyView() { world.setAttribute('transform', `translate(${S.view.x},${S.view.y}) scale(${S.view.k})`); showZoom(); }
  function osLabel(d) {
    if (d.powered === false) return 'Hors tension';
    if(d.modelLabel)return d.modelLabel;
    if (d.type === 'router') return 'ISR 2911'; if (d.type === 'switch') return d.subtype === 'ap' ? 'AP Wi-Fi' : d.subtype === 'wlc' ? 'WLC' : '2960-24TT';
    if (d.type === 'phone') return d._ext ? ('poste ' + d._ext) : (d.ip || 'Téléphone IP');
    if (d.type === 'iot') return (d.iotKind || 'IoT') + ' · ' + (typeof d.iotState === 'number' ? d.iotState : (d.iotState ? 'ON' : 'OFF'));
    if (d.type === 'plc') return 'PLC · ' + (d.ip || 'Modbus');
    if (d.powered === false) return 'Hors tension';
    if (!d.os) return ''; const o = NLOS.OS[d.os.id];
    return d.os.installed ? (o.short + (d.ip ? ' · ' + d.ip : '')) : o.short + ' · à installer';
  }
  function render() {
    const net = S.net; const show = $('#showPorts').checked;
    let L = '';
    for (const l of Object.values(net.links)) {
      const A = net.devices[l.a.dev], B = net.devices[l.b.dev]; if (!A || !B) continue;
      const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
      const bad = !net.cableOK(l); const inactive = l.cable==='console'?net.portState(l.a.dev,l.a.port)!=='up':!net.linkUp(l);
      L += `<g data-link="${l.id}"><title>${esc(A.name)} ${esc(l.a.port)} ↔ ${esc(B.name)} ${esc(l.b.port)}</title><line class="linkhit" x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}"/><line class="link ${l.cable} ${bad ? 'bad' : inactive ? 'inactive' : ''}" x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}"/>`;
      for (const [D, e, s] of [[A, l.a, 1], [B, l.b, -1]]) {
        const st = net.portState(D.id, e.port);
        const down = uy * s > 0.35; // le câble part vers le bas : éviter le nom de l'équipement
        const off = Math.min(down ? 64 : 34, len / 3);
        const px = D.x + ux * off * s, py = D.y + uy * off * s;
        L += `<circle class="pdot ${st}" cx="${px}" cy="${py}" r="4.5"><title>${esc(D.name)} ${esc(e.port)} : ${st === 'up' ? 'actif' : st === 'blocked' ? 'bloqué (STP)' : 'inactif'}</title></circle>`;
        if (show && len > 110) L += `<text class="plab" x="${D.x + ux * (off + 20) * s}" y="${D.y + uy * (off + 20) * s - 5}">${NL.shortIf(e.port)}</text>`;
      }
      L += '</g>';
    }
    gLinks.innerHTML = L;
    let N = '';
    for (const d of Object.values(net.devices)) {
      const sub = firstIP(d) || osLabel(d);
      N += `<g class="node ${S.sel === d.id ? 'sel' : ''} ${d.powered === false ? 'powered-off' : ''}" data-id="${d.id}" transform="translate(${d.x},${d.y})"><rect x="-36" y="-30" width="72" height="88" fill="transparent"/><rect class="selbox" x="-36" y="-30" width="72" height="88" rx="6"/><g class="ico">${nodeIcon(d)}</g><text y="38">${esc(d.name)}</text><text class="sub ${d.os && !d.os.installed ? 'off' : ''}" y="51">${esc(sub)}</text></g>`;
    }
    gNodes.innerHTML = N;
    gNotes.innerHTML = (net.notes || []).map(n => { const lines = String(n.text).split('\n'); const w = Math.max(...lines.map(l => l.length)) * 7 + 16; return `<g class="note" data-note="${n.id}" transform="translate(${n.x},${n.y})"><rect width="${w}" height="${lines.length * 16 + 10}" rx="4"/>${lines.map((l, i) => `<text x="8" y="${18 + i * 16}">${esc(l)}</text>`).join('')}</g>`; }).join('');
    const dt = $('#docMeta'); if (dt) dt.textContent = `${Object.keys(net.devices).length} équipement(s) · ${Object.keys(net.links).length} câble(s) · ${S.mode === 'sim' ? 'Simulation' : 'Temps réel'}`;
  }
  function showZoom() { const p = Math.round(S.view.k * 100) + ' %'; const z = $('#zoomPct'); if (z) z.textContent = p; const sr = $('#stRight'); if (sr) sr.textContent = 'Zoom ' + p; }
  function changed() { S.net.recompute(); render(); refreshWins(); autosave(); }

  // ------------------------------------------------------------------ canvas interactions
  const svg = $('#canvas');
  function toWorld(ev) { const r = svg.getBoundingClientRect(); return { x: (ev.clientX - r.left - S.view.x) / S.view.k, y: (ev.clientY - r.top - S.view.y) / S.view.k }; }
  let drag = null;
  svg.addEventListener('pointerdown', ev => {
    hideCtx();
    if (ev.button !== 0) return;
    if (ev.pointerType === 'touch' && ev.isPrimary) { try { svg.setPointerCapture(ev.pointerId); } catch (e) { } }
    const nodeEl = ev.target.closest('.node'), linkEl = ev.target.closest('[data-link]'), noteEl = ev.target.closest('[data-note]');
    const p = toWorld(ev);
    if (S.place) { const it = S.place; const d = S.net.addDevice(it.type, Math.round(p.x), Math.round(p.y),undefined,it.profile); if (it.os) d.os = { id: it.os, installed: false }; if(it.firewallEdition) NLFW.init(S.net,d,it.firewallEdition); else if (it.fw) { d.fw = true; d.modelLabel = 'Pare-feu'; d.name = 'FW' + (Object.values(S.net.devices).filter(x => x.fw).length - 1); } if (it.subtype) { d.subtype = it.subtype; d.ssids = d.ssids || []; if (it.subtype === 'ap') d.mode = 'autonomous'; } if (it.iotKind) { d.iotKind = it.iotKind; d.iotState = ['thermometer', 'humidity', 'level', 'pressure', 'flow', 'tempsensor'].includes(it.iotKind) ? 20 : false; } S.sel = d.id; changed(); status(`${d.name} ajouté (${it.label}).`); if (!ev.shiftKey) { S.place = null; clearPalette(); $('.tool[data-tool="select"]').classList.add('on'); hint(''); } return; }
    if (S.tool === 'note' && !nodeEl && !noteEl) { const px = p.x, py = p.y; uiPrompt('Texte de la note :').then(t => { if (t) { S.net.notes.push({ id: NL.uid('n'), x: px, y: py, text: t }); changed(); } }); return; }
    if (noteEl) {
      const n = S.net.notes.find(x => x.id === noteEl.dataset.note);
      if (S.tool === 'delete') { S.net.notes = S.net.notes.filter(x => x !== n); changed(); return; }
      drag = { note: n, ox: p.x - n.x, oy: p.y - n.y, moved: false }; return;
    }
    if (nodeEl) {
      const d = S.net.devices[nodeEl.dataset.id];
      if (S.tool === 'delete') { closeWin(d.id); S.net.removeDevice(d.id); changed(); status(d.name + ' supprimé.'); return; }
      if (S.cable) { portMenu(ev, d); return; }
      if (S.tool === 'pdu') { pduClick(d); return; }
      S.sel = d.id; drag = { dev: d, ox: p.x - d.x, oy: p.y - d.y, moved: false }; render(); return;
    }
    if (linkEl) {
      const l = S.net.links[linkEl.dataset.link];
      if (S.tool === 'delete') { S.net.disconnect(l.id); changed(); status('Câble supprimé.'); return; }
      const A = S.net.devices[l.a.dev], B = S.net.devices[l.b.dev];
      inspectCable(l);
      status(`Câble ${NLA.CABLES[l.cable]} : ${A.name} ${l.a.port} ↔ ${B.name} ${l.b.port}` + (S.net.cableOK(l) ? '' : ' — ⚠ mauvais type de câble, le lien est inactif !'));
      return;
    }
    if (S.cableStart) { S.cableStart = null; $('#ghost').style.display = 'none'; hint('Câble annulé. Clique sur le premier équipement'); return; }
    if(S.dockWin)closeWin(S.dockWin.dev.id);S.sel = null; render();
    drag = { pan: true, sx: ev.clientX - S.view.x, sy: ev.clientY - S.view.y };
  });
  window.addEventListener('pointermove', ev => {
    if (S.cableStart) { const p = toWorld(ev); const g = $('#ghost'); const d = S.net.devices[S.cableStart.dev]; g.setAttribute('x1', d.x); g.setAttribute('y1', d.y); g.setAttribute('x2', p.x); g.setAttribute('y2', p.y); g.style.display = ''; }
    if (!drag) return;
    if (drag.dev || drag.note || drag.pan) ev.preventDefault();
    if (drag.pan) { S.view.x = ev.clientX - drag.sx; S.view.y = ev.clientY - drag.sy; applyView(); return; }
    const p = toWorld(ev);
    const o = drag.dev || drag.note;
    const nx = Math.round(p.x - drag.ox), ny = Math.round(p.y - drag.oy);
    if (Math.abs(nx - o.x) + Math.abs(ny - o.y) > 2) drag.moved = true;
    if (drag.moved) { o.x = nx; o.y = ny; render(); }
  });
  window.addEventListener('pointerup', ev => {
    if (!drag) return; const d = drag; drag = null;
    if (d.dev && !d.moved && S.tool === 'select') openWin(d.dev);
    if (d.note && !d.moved) { const note = d.note; uiPrompt('Modifier la note :', note.text).then(t => { if (t !== null) { note.text = t; changed(); } }); }
    if (d.moved) autosave();
  });
  window.addEventListener('pointercancel',()=>{drag=null;});
  svg.addEventListener('wheel', ev => {
    ev.preventDefault(); const r = svg.getBoundingClientRect(); const mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const k2 = Math.min(2.5, Math.max(.3, S.view.k * (ev.deltaY < 0 ? 1.1 : 1 / 1.1)));
    S.view.x = mx - (mx - S.view.x) * k2 / S.view.k; S.view.y = my - (my - S.view.y) * k2 / S.view.k; S.view.k = k2; applyView();
  }, { passive: false });
  svg.addEventListener('contextmenu', ev => {
    ev.preventDefault();
    const noteEl = ev.target.closest('[data-note]');
    if (noteEl) {
      const note = S.net.notes.find(x => x.id === noteEl.dataset.note); if (!note) return;
      showCtx(ev.clientX, ev.clientY, [
        ['Modifier le texte', () => { uiPrompt('Modifier la note :', note.text).then(t => { if (t !== null) { note.text = t; changed(); } }); }],
        ['Supprimer', () => { S.net.notes = S.net.notes.filter(x => x !== note); changed(); status('Note supprimée.'); }]
      ]);
      return;
    }
    const n = ev.target.closest('.node'); if (!n) return;
    const d = S.net.devices[n.dataset.id];
    const items = [['Ouvrir', () => openWin(d)], ['Renommer', () => { uiPrompt('Nouveau nom :', d.name).then(t => { if (t) { d.name = t.trim(); changed(); } }); }]];
    if (d.os) items.push(['Réinstaller le système…', () => { uiConfirm('Effacer le disque de ' + d.name + ' et réinstaller ' + NLOS.OS[d.os.id].name + ' ?').then(ok => { if (!ok) return; closeWin(d.id); d.os.installed = false; d.apps = {}; d.fs = {}; Object.assign(d, { ip: '', mask: '', gw: '', dns: '', ipMode: 'static' }); if (d.services) { d.services.dhcp.installed = d.services.dhcp.on = false; d.services.dns.installed = d.services.dns.on = false; } changed(); openWin(d); }); }]);
    if (d.type === 'router' || d.type === 'switch') items.push(['Effacer la configuration (erase + reload)', () => { uiConfirm('Remettre ' + d.name + ' en configuration usine ?').then(ok => { if (ok) { resetCisco(d); changed(); } }); }]);
    items.push(['Supprimer', () => { closeWin(d.id); S.net.removeDevice(d.id); changed(); }]);
    showCtx(ev.clientX, ev.clientY, items);
  });
  $$('[data-z]').forEach(b => b.onclick = () => {
    if (b.dataset.z === 'fit') return fit();
    const r = svg.getBoundingClientRect(), mx = r.width / 2, my = r.height / 2;
    const k2 = Math.min(2.5, Math.max(.3, S.view.k * (b.dataset.z === 'in' ? 1.2 : 1 / 1.2)));
    S.view.x = mx - (mx - S.view.x) * k2 / S.view.k; S.view.y = my - (my - S.view.y) * k2 / S.view.k; S.view.k = k2; applyView();
  });
  function fit() {
    const ds = Object.values(S.net.devices); const r = svg.getBoundingClientRect();
    if (!ds.length) { S.view = { x: r.width / 2, y: r.height / 2, k: 1 }; applyView(); return; }
    const xs = ds.map(d => d.x), ys = ds.map(d => d.y);
    const minX = Math.min(...xs) - 80, maxX = Math.max(...xs) + 80, minY = Math.min(...ys) - 60, maxY = Math.max(...ys) + 90;
    const k = Math.min(1.4, Math.min(r.width / (maxX - minX), r.height / (maxY - minY)));
    S.view = { k, x: r.width / 2 - (minX + maxX) / 2 * k, y: r.height / 2 - (minY + maxY) / 2 * k }; applyView();
  }
  function resetCisco(d) {
    const fresh = NL.Net.prototype.constructor ? null : null; // keep ports/links
    for (const p of d.portOrder) { const P = d.ports[p]; Object.assign(P, { shutdown: d.type === 'router', desc: '' }); if (d.type === 'router') Object.assign(P, { ip: '', mask: '', helper: '', aclIn: '', aclOut: '' }); else Object.assign(P, { mode: 'access', vlan: 1, native: 1, allowed: 'all' }); }
    if (d.type === 'router') Object.assign(d, { subifs: {}, routes: [], rip: null, ospf: null, dhcpPools: {}, dhcpExcluded: [], dhcpBindings: {}, acls: {} });
    else Object.assign(d, { vlans: { 1: 'default' }, svi: { 1: { ip: '', mask: '', shutdown: true } }, defaultGw: '', stpPriority: 32768, _mac: {} });
    Object.assign(d, { secret: '', banner: '', misc: [], lines: {}, users: {}, ssh: false, domain: '', _arp: {} });
    delete S.cli[d.id]; delete S.termBuf['cli:' + d.id]; closeWin(d.id);
  }

  // context menu
  function showCtx(x, y, items) {
    const c = $('#ctx'); c.innerHTML = ''; c.classList.remove('hidden');
    if(!items.length)c.innerHTML='<p>Aucune action disponible.</p>';
    for (const [l, fn] of items) { const b = h('button', null, esc(l)); b.onclick = () => { hideCtx(); fn(); }; c.appendChild(b); }
    c.style.left = Math.min(x, innerWidth - 240) + 'px'; c.style.top = Math.min(y, innerHeight - c.offsetHeight - 10) + 'px';
  }
  function hideCtx() { $('#ctx').classList.add('hidden');$('#ctx').classList.remove('port-picker'); }
  window.addEventListener('pointerdown', ev => { if (!ev.target.closest('#ctx')) hideCtx(); }, true);

  // ------------------------------------------------------------------ cabling
  function portMenu(ev, d) {
    const source=S.cableStart&&S.net.devices[S.cableStart.dev],sourcePort=S.cableStart?.port;
    const mediaLabel=m=>({'copper':'RJ45 cuivre','fiber':'SFP optique','serial':'Série','console-host':'Console USB','console-device':'Console'}[m]||m);
    const ports=NLA.allPorts(d).filter(p=>{const m=NLA.media(d.ports[p]);return S.cable==='console'?m.startsWith('console'):S.cable.startsWith('fiber')?m==='fiber':S.cable.startsWith('serial')?m==='serial':S.cable==='auto'?!m.startsWith('console'):m==='copper';}).sort((a,b)=>{const rank=p=>p.startsWith('Gigabit')?0:p.startsWith('Fast')?1:2;return rank(a)-rank(b)||a.localeCompare(b,undefined,{numeric:true});});
    const c=$('#ctx');c.classList.add('port-picker');c.innerHTML=`<div class="port-picker-head"><b>${esc(d.name)}</b><button id="closePorts" aria-label="Fermer">×</button></div><p class="port-picker-help">${source?'Vers '+esc(source.name)+' · '+esc(sourcePort):'Choisir le port de départ'}<br>FastEthernet et Gigabit RJ45 peuvent être reliés.</p><input id="portSearch" type="search" placeholder="Rechercher : Gigabit, Fast, SFP…" aria-label="Rechercher un port"><div class="portmenu"></div><small class="port-picker-help">Un port = un câble. Un connecteur SFP exige une fibre.</small>`;c.classList.remove('hidden');
    const pm=c.querySelector('.portmenu');
    function draw(){const q=$('#portSearch').value.toLowerCase(),visible=ports.filter(p=>(p+' '+mediaLabel(NLA.media(d.ports[p]))).toLowerCase().includes(q));pm.innerHTML='';for(const p of visible){const P=d.ports[p],peer=P.link&&S.net.peerOf(d.id,p),cable=source?(S.cable==='auto'?NLA.chooseCable(source,sourcePort,d,p,S.net):S.cable):S.cable;
      const compatible=!source||NLA.compatible(source,sourcePort,d,p,cable),used=!!P.link,btn=h('button',{class:used||!compatible?'used':''},`<b>${esc(p)}</b><small>${esc(mediaLabel(NLA.media(P)))} · ${used?'Occupé → '+esc(S.net.devices[peer.dev].name):!compatible?'Incompatible avec le port source':P.shutdown?'Libre · administrativement désactivé':'Libre'}</small>`);btn.disabled=used||!compatible;if(!btn.disabled)btn.onclick=()=>{hideCtx();cableTo(d,p);};pm.append(btn);}if(!visible.length)pm.innerHTML='<p>Aucun port correspondant. Vérifie le câble choisi ou le modèle de l’appareil.</p>';}
    $('#portSearch').oninput=draw;$('#closePorts').onclick=hideCtx;draw();c.style.left=Math.max(8,Math.min(ev.clientX,innerWidth-Math.min(360,innerWidth-16)-8))+'px';c.style.top=Math.max(8,Math.min(ev.clientY,innerHeight-Math.min(530,innerHeight-32)-8))+'px';
  }
  function cableTo(d, port) {
    if (!S.cableStart) { S.cableStart = { dev: d.id, port }; hint(`${d.name} ${port} → clique sur le second équipement`); return; }
    const a = S.cableStart; S.cableStart = null; $('#ghost').style.display = 'none';
    if (a.dev === d.id && a.port === port) { hint('Même port : câble annulé.'); return; }
    const L = S.net.connect(a.dev, a.port, d.id, port, S.cable);
    if (!L) { status('Connexion impossible : port occupé ou connecteurs incompatibles.'); return; }
    const A = S.net.devices[a.dev];
    const ok = S.net.cableOK(L);
    status(`Câble ${NLA.CABLES[L.cable]} posé : ${A.name} ${NL.shortIf(a.port)} ↔ ${d.name} ${NL.shortIf(port)}` + (ok ? '' : ' — Liaison inactive : vérifier le câble et les modes des connecteurs.'));
    hint('Câble : clique sur le premier équipement (Échap pour terminer)');
    changed();
  }

  // ------------------------------------------------------------------ PDU (simple ping)
  function firstIP(d) { const i = S.net.l3Ifaces(d).find(x => x.ip && x.up) || S.net.l3Ifaces(d).find(x => x.ip); return i ? i.ip : null; }
  function pduClick(d) {
    if (!S.pduSrc) {
      if (d.os && !d.os.installed) { status(d.name + ' : le système n’est pas installé.'); return; }
      if (!firstIP(d)) { status(d.name + ' n’a pas d’adresse IP.'); return; }
      S.pduSrc = d.id; hint(`Source : ${d.name} — clique sur la destination`); return;
    }
    const src = S.net.devices[S.pduSrc]; S.pduSrc = null; hint('Ping rapide : clique sur l’équipement source');
    const ip = firstIP(d);
    if (!ip) { addPdu(false, src, d, 'ICMP', 'La destination n’a pas d’adresse IP'); return; }
    const r = S.net.ping(src.id, ip);
    const ok = r.status === 'reply';
    addPdu(ok, src, d, 'ICMP', ok ? `Réponse de ${ip} (TTL ${r.ttl})` : ({ noroute: 'Pas de route / pas de passerelle', timeout: 'Délai dépassé (aucune réponse)', unreach: `Destination injoignable (signalé par ${r.from})`, ttl: 'TTL expiré' }[r.status] || r.status));
    play([r.trace]);
  }
  function addPdu(ok, a, b, type, det) {
    const tb = $('#bPdu tbody');
    if (tb) tb.insertAdjacentHTML('afterbegin', `<tr><td class="${ok ? 'okx' : 'kox'}">${ok ? '✔ Réussi' : '✘ Échec'}</td><td>${esc(a.name)}</td><td>${esc(b.name)}</td><td><span class="tag k-icmp">${type}</span></td><td>${esc(det)}</td></tr>`);
    const ev = $('#evBody');
    if (ev) {
      ev.insertAdjacentHTML('afterbegin', `<tr title="${esc(det)}"><td><span class="evdot ${ok ? '' : 'ko'}"></span>${esc(a.name)}</td><td>${esc(b.name)}</td><td>${type}</td></tr>`);
      while(ev.rows.length>400)ev.deleteRow(0);const n = ev.children.length; const c = $('#evCount'); if (c) c.textContent = n;
    }
    if (S.mode !== 'sim') showBottom('pdu');
  }

  // ------------------------------------------------------------------ packet animation
  const KCOL = { arp: '#f2d24b', icmp: '#f28ac0', dhcp: '#6fb7ff', dns: '#7be3a0', tcp: '#c7a0ff', udp: '#a0d8ff', other: '#ccc' };
  function play(traces) {
    const all = (traces || []).filter(t => t && t.length);
    if (!all.length) { refreshCapture(); return; }
    for (const t of all) {
      const steps = {}; for (const hop of t) (steps[hop.step] = steps[hop.step] || []).push(hop);
      for (const k of Object.keys(steps).sort((a, b) => a - b)) S.anim.push(steps[k]);
      if (S.mode === 'sim') logEvents(t);
    }
    const cap = S.mode === 'sim' ? 400 : 60;
    if (S.anim.length > cap) S.anim.splice(0, S.anim.length - cap);
    refreshCapture();
    if (!S.animating) animate();
  }
  function animate() {
    if (!S.anim.length) { S.animating = false; gAnim.innerHTML = ''; return; }
    S.animating = true;
    const grp = S.anim.shift(); const sp = +($('#speed')?.value || 6);
    const dur = S.mode === 'sim' ? 1500 - sp * 125 : Math.max(60, 330 - sp * 30);
    const els = grp.map(hp => {
      const A = S.net.devices[hp.from], B = S.net.devices[hp.to]; if (!A || !B) return null;
      const g = document.createElementNS(SVG, 'g'); g.setAttribute('class', 'pkt');
      g.innerHTML = `<circle r="${S.mode === 'sim' ? 8 : 6}" fill="${KCOL[hp.kind] || '#ccc'}"/>${S.mode === 'sim' ? `<text>${hp.kind[0].toUpperCase()}</text>` : ''}<title>${esc(hp.info)}</title>`;
      gAnim.appendChild(g); return { g, A, B };
    }).filter(Boolean);
    const t0 = performance.now();
    const step = now => {
      const t = Math.min(1, (now - t0) / dur);
      for (const e of els) e.g.setAttribute('transform', `translate(${e.A.x + (e.B.x - e.A.x) * t},${e.A.y + (e.B.y - e.A.y) * t})`);
      if (t < 1) requestAnimationFrame(step); else { for (const e of els) e.g.remove(); animate(); }
    };
    requestAnimationFrame(step);
  }
  function logEvents(t) {
    const ev=$('#evBody');for(const hp of t){ev.insertAdjacentHTML('beforeend',`<tr title="${esc(hp.info)}"><td>${esc(S.net.devices[hp.from]?.name||'—')}</td><td>${esc(S.net.devices[hp.to]?.name||'—')}</td><td>${esc(hp.kind.toUpperCase())}</td></tr>`);}while(ev.rows.length>400)ev.deleteRow(0);$('#evCount').textContent=ev.rows.length;
    const tb = $('#bEvents tbody'); const rows = t.map(hp => `<tr><td>${hp.step}</td><td>${esc((S.net.devices[hp.from] || {}).name)}</td><td>${esc((S.net.devices[hp.to] || {}).name)}</td><td><span class="tag k-${hp.kind}">${hp.kind.toUpperCase()}</span></td><td>${esc(hp.info)}</td></tr>`).join('');
    tb.insertAdjacentHTML('beforeend', rows + '<tr><td colspan="5" style="color:var(--mut)">────────</td></tr>');
    while (tb.rows.length > 800) tb.deleteRow(0);
    if ($('#bEvents').classList.contains('hidden') === false) $('#bEvents').scrollTop = 1e9;
  }

  // ------------------------------------------------------------------ bottom panel
  function showBottom(b) { $$('.btab').forEach(x => x.classList.toggle('on', x.dataset.b === b)); $('#bPdu').classList.toggle('hidden', b !== 'pdu'); $('#bEvents').classList.toggle('hidden', b !== 'events'); $('#bCapture').classList.toggle('hidden', b !== 'capture'); if (b === 'capture') refreshCapture(true); }
  $$('.btab').forEach(b => b.onclick = () => showBottom(b.dataset.b));
  let globalWS = null;
  function refreshCapture(force) {
    if ($('#bCapture').classList.contains('hidden') && !force) { for (const w of Object.values(S.wins)) if (w.ws) w.ws.refresh(); return; }
    if (!globalWS) { globalWS = wireshark(null); $('#bCapture').appendChild(globalWS.el); }
    globalWS.refresh();
    for (const w of Object.values(S.wins)) if (w.ws) w.ws.refresh();
  }

  // ------------------------------------------------------------------ terminal widget
  function terminal(key, shell, cls, opts) {
    opts = opts || {};
    const el = h('div', { class: 'term ' + (cls || '') });
    const out = h('div'); const line = h('div', { class: 'in' }); const pr = h('span'); const inp = h('input', { spellcheck: 'false', autocomplete: 'off' });
    line.append(pr, inp); el.append(out, line);
    const buf = S.termBuf[key] = S.termBuf[key] || [];
    const hist = []; let hi = 0; let hide = false; let busy = false;
    const write = t => { if (t == null || t === '') return; buf.push(t); if (buf.length > 1500) buf.splice(0, buf.length - 1500); const d = h('div', { class: 'ln' }); d.textContent = t; out.appendChild(d); while (out.childNodes.length > 1500) out.removeChild(out.firstChild); el.scrollTop = el.scrollHeight; };
    const setPrompt = () => { pr.textContent = shell.prompt(); inp.type = hide ? 'password' : 'text'; };
    for (const t of buf) { const d = h('div', { class: 'ln' }); d.textContent = t; out.appendChild(d); }
    if (!buf.length && shell.welcome) write(shell.welcome());
    setPrompt();
    el.addEventListener('mouseup', () => { if (!getSelection().toString()) inp.focus(); });
    const handle = res => {
      busy = false;
      if (!res) res = {};
      if (res.clear) { out.innerHTML = ''; buf.length = 0; }
      if (res.out) write(res.out.replace(/\n$/, ''));
      if (res.traces) play(res.traces);
      if(res.powerAction && res.powerDeviceId){
        const d=S.net.devices[res.powerDeviceId];if(d){
          d.powered=false;d._arp={};d._mac={};
          if(S.shells)for(const k of Object.keys(S.shells))if(k.startsWith(d.id+':'))delete S.shells[k];
          changed();const target=S.wins[d.id];if(target)buildWin(target);
          if(res.powerAction==='reboot')setTimeout(()=>{if(S.net.devices[d.id]!==d)return;d.powered=true;changed();if(S.wins[d.id])buildWin(S.wins[d.id]);},900);
          return;
        }
      }
      if (res.editor) openEditor(res.editor, shell, write);
      if (res.capture) { write('tcpdump: verbose output suppressed\nlistening on ens33, link-type EN10MB (Ethernet), snapshot length 262144 bytes\n(→ la capture s’ouvre dans la fenêtre Wireshark/Capture)'); if (opts.dev) openApp(opts.dev, 'wireshark'); }
      if (res.close) { write('[session terminée — tape Entrée pour rouvrir]'); if (opts.onClose) opts.onClose(); }
      hide = !!res.hide || !!shell.await;
      setPrompt();
      if (res.changed || res.traces || res.out !== undefined) { S.net.recompute(); render(); refreshWins(opts.self); if (opts.self) { setTitle(opts.self); if (opts.self.drawSide) opts.self.drawSide(); } autosave(); }
    };
    inp.addEventListener('keydown', ev => {
      if (busy) { ev.preventDefault(); return; }
      if (ev.key === 'Enter') {
        const v = inp.value; inp.value = '';
        write(pr.textContent + (hide ? '' : v));
        if (v.trim() && !hide) { hist.push(v); hi = hist.length; }
        busy = true;
        let r; try { r = shell.exec(v); } catch (e) { console.error(e); r = { out: '% Erreur interne : ' + e.message }; }
        Promise.resolve(r).then(handle, e => { console.error(e); handle({ out: 'Erreur : ' + e.message }); });
      } else if (ev.key === 'Tab') {
        ev.preventDefault(); if (shell.complete) inp.value = shell.complete(inp.value);
      } else if (ev.key === '?' && shell.help && !hide) {
        ev.preventDefault(); write(pr.textContent + inp.value + '?'); write(shell.help(inp.value));
      } else if (ev.key === 'ArrowUp') { ev.preventDefault(); if (hi > 0) inp.value = hist[--hi]; }
      else if (ev.key === 'ArrowDown') { ev.preventDefault(); if (hi < hist.length - 1) inp.value = hist[++hi]; else { hi = hist.length; inp.value = ''; } }
      else if (ev.ctrlKey && (ev.key === 'z' || ev.key === 'c') && shell.mode !== undefined) {
        ev.preventDefault(); write(pr.textContent + inp.value + (ev.key === 'z' ? '^Z' : '^C')); inp.value = '';
        if (shell.mode && !['user', 'priv'].includes(shell.mode)) { shell.mode = 'priv'; shell.ctx = {}; } setPrompt();
      } else if (ev.ctrlKey && ev.key === 'c') { ev.preventDefault(); write(pr.textContent + inp.value + '^C'); inp.value = ''; if (shell.sql) shell.sql = null; shell.await = null; hide = false; setPrompt(); }
      else if (ev.ctrlKey && ev.key === 'l') { ev.preventDefault(); out.innerHTML = ''; buf.length = 0; }
    });
    return { el, focus: () => setTimeout(() => inp.focus(), 30), write, refresh: setPrompt };
  }

  function openEditor(ed, shell, write) {
    modal('GNU nano 7.2 — ' + ed.path, '');
    const body = $('#mBody'); body.innerHTML = '';
    const ta = h('textarea', { style: 'width:100%;height:340px;font:13px var(--mono);background:#05080c;color:#ddd' }); ta.value = ed.content;
    if (ed.readonly) { body.appendChild(h('div', { class: 'msg ko' }, '[ Fichier en lecture seule : ouvre-le avec <code>sudo nano</code> pour le modifier ]')); ta.readOnly = true; }
    const save = h('button', { class: 'btn' }, '^O Écrire (enregistrer)'), quit = h('button', { class: 'btn ghost' }, '^X Quitter');
    save.onclick = () => { if (ed.readonly) return; shell.dev.fs[ed.path] = ta.value.endsWith('\n') ? ta.value : ta.value + '\n'; write(`[ ${ta.value.split('\n').length} lignes écrites dans ${ed.path} ]`); closeModal(); autosave(); };
    quit.onclick = closeModal;
    ta.addEventListener('keydown', e => { if (e.ctrlKey && e.key === 'o') { e.preventDefault(); save.click(); } if (e.ctrlKey && e.key === 'x') { e.preventDefault(); quit.click(); } });
    body.append(ta, h('div', { class: 'row', style: 'margin-top:8px' }));
    body.lastChild.append(save, quit);
    setTimeout(() => ta.focus(), 30);
  }

  // ------------------------------------------------------------------ windows
  const INSP_EMPTY = '<div class="insp-empty"><div class="insp-empty-ic">⚙</div>Sélectionne un équipement sur le plan pour afficher ses propriétés et sa configuration.</div>';
  function openWin(d) {
    const insp = $('#inspector');
    if (S.dockWin && S.dockWin.dev.id === d.id) { S.sel = d.id; render(); return; }
    for(const id of Object.keys(S.wins)) closeWin(id);
    insp.innerHTML = '';
    const el = h('div', { class: 'win' });
    const head = h('div', { class: 'whead' }, `<svg viewBox="-32 -26 64 50" width="26" height="20">${nodeIcon(d)}</svg><b></b><small></small><button class="pin" title="Agrandir ou réduire le panneau" aria-label="Agrandir ou réduire le panneau"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M14 3h7v7M21 3l-9 9M9 5H3v16h16v-6" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></button><button class="x" title="Fermer">✕</button>`);
    const body = h('div', { class: 'wbody' });
    el.append(head, body); insp.appendChild(el);
    const w = { dev: d, el, head, body, tab: null };
    S.dockWin = w; S.wins = { [d.id]: w };
    head.querySelector('.x').onclick = () => closeWin(d.id);
    head.querySelector('.pin').onclick=()=>insp.classList.toggle('expanded');
    buildWin(w); S.sel = d.id; render();
  }
  function setTitle(w) { const d = w.dev; w.head.querySelector('b').textContent = d.name; w.head.querySelector('small').textContent = d.modelLabel || (d.type === 'router' ? 'Routeur Cisco ISR 2911' : d.type === 'switch' ? (d.subtype === 'ap' ? 'Point d’accès Wi-Fi' : d.subtype === 'wlc' ? 'Contrôleur WLC' : 'Switch Cisco Catalyst 2960') : d.type === 'phone' ? 'Téléphone IP Cisco' : d.type === 'iot' ? ('Objet IoT · ' + (d.iotKind || '')) : d.type === 'plc' ? 'Automate PLC (Modbus)' : (NLOS.OS[d.os.id].name + (d.os.installed ? '' : ' — non installé'))); }
  function focusWin(w) { }
  function closeWin(id) { const w = S.wins[id]; if (!w) return; if (w.timer) clearInterval(w.timer); if (w.clockTimer) clearInterval(w.clockTimer); if (w.installTimer) clearInterval(w.installTimer); if (w === S.dockWin) { S.dockWin = null; const insp = $('#inspector'); if (insp) {insp.innerHTML = INSP_EMPTY;insp.classList.remove('expanded');} } S.wins = {}; if (S.sel === id) S.sel = null; render(); }
  function refreshWins(except) { for (const w of Object.values(S.wins)) { if (!S.net.devices[w.dev.id]) { closeWin(w.dev.id); continue; } setTitle(w); if (w !== except && w.onRefresh) w.onRefresh(); } }

  function buildWin(w) {
    if (w.clockTimer) { clearInterval(w.clockTimer); w.clockTimer = null; }
    if (w.timer) { clearInterval(w.timer); w.timer = null; }
    if (w.installTimer) { clearInterval(w.installTimer); w.installTimer = null; }
    w.main=null; w.appTitle=null; w.refreshApp=null;
    const d = w.dev; setTitle(w); w.body.innerHTML = ''; w.body.style.display=''; w.onRefresh = null; w.ws = null;
    if (!w.deviceTabs) {
      w.deviceTabs=h('div',{class:'device-tabs'});w.el.insertBefore(w.deviceTabs,w.body);
      w.deviceTabs.onclick=e=>{const b=e.target.closest('[data-device-tab]');if(!b)return;w.deviceTab=b.dataset.deviceTab;w.tab=w.deviceTab;buildWin(w);};
    }
    if(d.fwSim) return NLFW.render(w,changed);
    w.deviceTabs.innerHTML=`<button data-device-tab="system" class="${w.deviceTab!=='hardware'?'on':''}">${d.os ? (d.os.installed?'Système':'Installation') : 'Console & configuration'}</button><button data-device-tab="hardware" class="${w.deviceTab==='hardware'?'on':''}">Matériel & ports</button><span>SIMULATION</span>`;
    if(['router','switch'].includes(d.type)) {
      w.deviceTabs.innerHTML=[['equipment','Équipement'],['cfg','Configuration'],['cli','CLI'],['hardware','Matériel']].map(([key,label])=>`<button data-device-tab="${key}" class="${(w.deviceTab||'equipment')===key?'on':''}">${label}</button>`).join('');
    }
    if (w.deviceTab==='hardware'||d.powered===false) return renderHardware(w);
    if (d.type === 'router' || d.type === 'switch') return buildCisco(w);
    if (d.type === 'phone') return buildPhone(w);
    if (d.type === 'iot') return buildIot(w);
    if (d.type === 'plc') return buildPlc(w);
    if (!d.os.installed) return buildInstaller(w);
    return buildHost(w);
  }

  // ---- Physical devices, connection inspector and native application chrome.
  $$('[data-view]').forEach(b=>b.onclick=()=>{
    S.iconView=b.dataset.view;
    $$('[data-view]').forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-pressed',String(x===b));});
    render();
  });

  function decorateOS(w,shell,main){
    if(isNoGui(w.dev))return;
    const title=h('div',{class:'native-app-title',hidden:''},'<span class="app-title-name"></span><div><button data-native="home" title="Réduire au bureau" aria-label="Retour au bureau">−</button><button data-native="close" title="Fermer cette application" aria-label="Fermer cette application">×</button></div>');
    main.before(title);w.appTitle=title;
    title.onclick=e=>{if(e.target.closest('[data-native]'))openApp(w.dev,'desk');};
  }
  async function powerDevice(w){
    const d=w.dev;
    if(d.powered!==false&&!await uiConfirm('Éteindre '+d.name+' ? Les liaisons réseau seront coupées. La configuration du labo sera conservée.'))return;
    d.powered=d.powered===false;
    if(S.shells)for(const k of Object.keys(S.shells))if(k.startsWith(d.id+':'))delete S.shells[k];
    delete S.cli[d.id];
    // Clear transient forwarding state across the affected network.
    for(const dev of Object.values(S.net.devices)){dev._arp={};dev._mac={};}
    changed();buildWin(w);status(d.name+(d.powered?' : alimentation rétablie.':' : hors tension.'));
  }
  function renderHardware(w){
    const d=w.dev;
    const draw=()=>{
      w.body.innerHTML=NLR.hardware(d,S.net);
      $('[data-hw-power]',w.body).onclick=()=>powerDevice(w);
      $$('[data-hw-port]',w.body).forEach(b=>b.onclick=()=>{
        const p=b.dataset.hwPort,P=d.ports[p],peer=S.net.peerOf(d.id,p),state=S.net.portState(d.id,p),detail=$('.port-detail',w.body);
        $$('[data-hw-port]',w.body).forEach(x=>x.classList.toggle('selected',x===b));
        const desc=d.powered===false?'Appareil hors tension':P.shutdown?'Administrativement désactivé':!P.link?'Aucun câble':!S.net.cableOK(S.net.links[P.link])?'Type de câble incompatible':state==='blocked'?'Bloqué par STP':state==='up'?'Lien actif':'Lien inactif côté distant';
        detail.innerHTML=`<div class="port-detail-head"><b>${esc(p)}</b><span class="state-pill ${state}">${esc(desc)}</span></div><dl><dt>Connecteur</dt><dd>${NLA.media(P)==='copper'?'RJ45 cuivre':NLA.media(P)==='fiber'?'SFP optique · '+(P.optic||'multimode'):NLA.media(P)==='serial'?'Série · '+P.clockRate+' bit/s (horloge configurée)':'Console de gestion'}</dd><dt>Adresse MAC</dt><dd>${esc(P.mac)}</dd><dt>Équipement distant</dt><dd>${peer?esc(S.net.devices[peer.dev].name)+' · '+esc(peer.port):'Non raccordé'}</dd>${d.type==='switch'?`<dt>VLAN / mode</dt><dd>${esc(P.mode)} · ${P.mode==='trunk'?'natif '+P.native:P.vlan}</dd>`:''}</dl><div class="row">${d.powered!==false?'<button data-port-config>Configurer cette interface</button>':''}${P.link?'<button data-port-cable>Inspecter le câble</button>':''}</div>${P.media==='fiber'?`<label class="port-optic">Module SFP <select data-optic><option value="multimode" ${P.optic!=='singlemode'?'selected':''}>Multimode</option><option value="singlemode" ${P.optic==='singlemode'?'selected':''}>Monomode</option></select></label>`:''}`;
        const optic=$('[data-optic]',detail);if(optic)optic.onchange=()=>{P.optic=optic.value;changed();};
        const config=$('[data-port-config]',detail);if(config)config.onclick=()=>{w.deviceTab='system';buildWin(w);if(d.type==='router'||d.type==='switch'){$('[data-t="cfg"]',w.body).click();const row=$$('[data-p]',w.body).find(x=>x.dataset.p===p);if(row){row.scrollIntoView({block:'center'});row.classList.add('port-highlight');}}else if(d.os.installed)openApp(d,'ipcfg');};
        const cable=$('[data-port-cable]',detail);if(cable)cable.onclick=()=>inspectCable(S.net.links[P.link]);
      });
    };
    draw();w.onRefresh=draw;
  }
  function inspectCable(l){
    if(!l)return;
    const A=S.net.devices[l.a.dev],B=S.net.devices[l.b.dev];
    const draw=()=>{
      const a=S.net.portState(A.id,l.a.port),b=S.net.portState(B.id,l.b.port);
      modal('Inspecteur de liaison',`<div class="connection-card"><div class="connection-ends">${[[A,l.a],[B,l.b]].map(([d,e])=>`<div><svg viewBox="-40 -30 80 60">${NLR.icon(d.type,osColor(d))}</svg><b>${esc(d.name)}</b><small>${esc(e.port)}</small></div>`).join('<div class="connection-wire">'+NLR.cableSvg(l.cable)+'</div>')}</div><div class="connection-state"><span class="state-pill ${a}">${a==='up'?'Actif':a==='blocked'?'STP bloqué':'Inactif'}</span><span class="state-pill ${b}">${b==='up'?'Actif':b==='blocked'?'STP bloqué':'Inactif'}</span></div><label>Type de câble<select id="cableType">${Object.entries(NLA.CABLES).filter(([k])=>k!=='auto'&&NLA.compatible(A,l.a.port,B,l.b.port,k)).map(([k,label])=>`<option value="${k}" ${l.cable===k?'selected':''}>${esc(label)}</option>`).join('')}</select></label>${!S.net.cableOK(l)?'<div class="msg ko">Câble ou modes optiques incompatibles : liaison inactive.</div>':''}<p>Vert : actif · orange : bloqué par STP · gris : inactif.</p><div class="row"><button id="cableApply" class="btn">Remplacer le câble</button><button id="cableRemove" class="btn red">Débrancher</button></div><p class="simulation-note">Liaison simulée : modes optiques et horloge série contrôlés ; pas de propagation physique ni de débit mesuré. Le câble console ne transporte pas de trafic IP.</p></div>`);
      $('#cableApply').onclick=()=>{l.cable=$('#cableType').value;changed();draw();};
      $('#cableRemove').onclick=async()=>{if(await uiConfirm('Débrancher cette liaison ?')){S.net.disconnect(l.id);changed();closeModal();}};
    };draw();
  }
  function serialConsole(w,d){
    const v=h('div',{class:'pad serial-console'});w.main.append(v);
    const links=Object.values(S.net.links).filter(l=>l.cable==='console'&&(l.a.dev===d.id||l.b.dev===d.id));
    v.innerHTML='<h3>Terminal série</h3><p>9600 bauds · 8 bits · sans parité · 1 bit d’arrêt (paramètres fixes simulés)</p>'+(links.length?'':'<div class="msg info">Relie USBConsole à Console0 d’un routeur ou switch avec un câble Console.</div>');
    for(const l of links){const end=l.a.dev===d.id?l.b:l.a,target=S.net.devices[end.dev];const b=h('button',{class:'btn'},'Ouvrir '+esc(target.name));v.append(b);b.onclick=()=>{
      const cli=getCli(target),live=()=>S.net.links[l.id]&&target.powered!==false&&d.powered!==false;
      const proxy={prompt:()=>live()?cli.prompt():'[console déconnectée] ',welcome:()=>cli.welcome(),exec:line=>live()?cli.exec(line):{out:'Liaison console indisponible.'},complete:line=>cli.complete?cli.complete(line):line};
      const t=terminal('serial:'+d.id+':'+target.id,proxy,'cisco',{dev:target,self:w});w.main.replaceChildren(t.el);w.refreshApp=t.refresh;
    };}
  }
  function linuxFiles(w,d){
    const v=h('div',{class:'linux-files'});w.main.append(v);let cwd='/home/'+d.os.user;
    const draw=()=>{
      const prefix=cwd==='/'?'/':cwd+'/';const paths=Object.keys(d.fs).filter(p=>p.startsWith(prefix));const dirs=[...new Set(paths.map(p=>p.slice(prefix.length)).filter(p=>p.includes('/')).map(p=>p.split('/')[0]))];const files=paths.filter(p=>!p.slice(prefix.length).includes('/'));
      v.innerHTML=`<div class="file-toolbar"><button data-up aria-label="Dossier parent">↑</button><b>${esc(cwd)}</b><button data-new>Nouveau fichier</button></div><div class="linux-file-layout"><nav><button data-dir="/home/${esc(d.os.user)}">Dossier personnel</button><button data-dir="/">Autres emplacements</button><button data-dir="/etc">Configuration /etc</button><button data-dir="/var/www/html">Serveur web</button></nav><section>${dirs.map(n=>`<button data-dir="${esc(prefix+n)}">${NLR.appIcon('files')}<span>${esc(n)}</span></button>`).join('')}${files.map(n=>`<button data-file="${esc(n)}">${NLR.appIcon('settings')}<span>${esc(n.slice(prefix.length))}</span></button>`).join('')}${!dirs.length&&!files.length?'<p>Dossier vide</p>':''}</section></div>`;
      $('[data-up]',v).onclick=()=>{cwd=cwd.slice(0,cwd.lastIndexOf('/'))||'/';draw();};
      $$('[data-dir]',v).forEach(b=>b.onclick=()=>{cwd=b.dataset.dir;draw();});
      $$('[data-file]',v).forEach(b=>b.onclick=async()=>{const value=await uiPrompt('Modifier '+b.dataset.file,d.fs[b.dataset.file]);if(value!==null){if(d.os.user!=='root'&&!b.dataset.file.startsWith('/home/'+d.os.user+'/')&&!b.dataset.file.startsWith('/tmp/')){await uiAlert('Permission refusée. Utilise sudo nano dans le terminal pour modifier ce fichier système.');return;}d.fs[b.dataset.file]=value;autosave();}});
      $('[data-new]',v).onclick=async()=>{if(d.os.user!=='root'&&!prefix.startsWith('/home/'+d.os.user+'/')&&!prefix.startsWith('/tmp/')){await uiAlert('Écriture non autorisée dans ce dossier. Utilise un terminal administrateur.');return;}const name=await uiPrompt('Nom du fichier','notes.txt');if(!name)return;if(/[\/\\]/.test(name)||['.','..'].includes(name)){await uiAlert('Indique un nom de fichier sans chemin.');return;}const content=await uiPrompt('Contenu du fichier','');if(content!==null){d.fs[prefix+name]=content;autosave();draw();}};
    };draw();
  }
  // ---- Cisco device window
  function getCli(d) { return S.cli[d.id] = S.cli[d.id] || new CiscoCLI(S.net, d.id); }
  function buildCisco(w) {
    const d=w.dev, tab=w.deviceTab||'equipment';w.tab=tab;
    if(tab==='cfg') {const pane=h('div',{class:'pad dock-config'});w.body.append(pane);renderCiscoCfg(w,pane);w.onRefresh=()=>renderCiscoCfg(w,pane);return;}
    w.body.style.display='flex';w.body.style.flexDirection='column';
    const overview=h('section',{class:'dock-equipment'}),termBox=h('section',{class:'dock-terminal'});
    const term=terminal('cli:'+d.id,getCli(d),'cisco',{self:w,dev:d});
    termBox.append(h('h3',null,'Terminal ('+esc(d.name)+')'),term.el);
    const draw=()=>{overview.innerHTML=`<dl><dt>Nom</dt><dd>${esc(d.name)}</dd><dt>Modèle</dt><dd>${esc(d.modelLabel||osLabel(d))}</dd></dl><h3>Ports</h3><div class="dock-port-list"><table class="cfg"><thead><tr><th>Port</th><th>État</th><th>${d.type==='switch'?'VLAN':'Adresse IP'}</th></tr></thead><tbody>${[...d.portOrder].sort((a,b)=>(a.startsWith('Gigabit')?0:1)-(b.startsWith('Gigabit')?0:1)||a.localeCompare(b,undefined,{numeric:true})).map(p=>{const P=d.ports[p],st=S.net.portState(d.id,p);return `<tr><td>${esc(NL.shortIf(p))}</td><td><i class="dock-led ${st}"></i>${st==='up'?'Actif':st==='blocked'?'Bloqué':'Inactif'}</td><td>${esc(String(d.type==='switch'?(P.mode==='trunk'?'Trunk':P.vlan||'—'):(P.ip||'—')))}</td></tr>`;}).join('')}</tbody></table></div>`;termBox.querySelector('h3').textContent='Terminal ('+d.name+')';};
    if(tab!=='cli'){w.body.append(overview);draw();}else termBox.classList.add('full');
    w.body.append(termBox);w.onRefresh=()=>{if(tab!=='cli')draw();term.refresh();};
  }

  function runCmds(d, cmds) {
    const c = new CiscoCLI(S.net, d.id); c.mode = 'priv'; const outs = []; const traces = [];
    c.exec('configure terminal');
    for (const l of cmds) { const r = c.exec(l); if (r.out && !/^%(LINK|LINEPROTO|SYS)/.test(r.out)) outs.push(l + '\n' + r.out); traces.push(...r.traces); }
    c.exec('end');
    // echo into the console
    const buf = S.termBuf['cli:' + d.id] = S.termBuf['cli:' + d.id] || [];
    buf.push(d.name + '(config)# ! commandes générées par l’assistant :', ...cmds.map(x => '  ' + x));
    return { cmds, outs };
  }
  function renderCiscoCfg(w, pane) {
    const d = w.dev; const net = S.net;
    const st = p => net.portState(d.id, p);
    let html = `<h3>Paramètres globaux</h3><div class="row"><label>Nom d’hôte</label><input id="cHost" value="${esc(d.name)}"><button class="btn" data-a="host">Appliquer</button></div>`;
    if (d.type === 'router') {
      html += `<h3 style="margin-top:16px">Interfaces</h3><table class="cfg"><tr><th>Interface</th><th>Lien</th><th>Adresse IP</th><th>Masque</th><th>Activée</th><th></th></tr>` +
        d.portOrder.map(p => { const P = d.ports[p]; return `<tr data-p="${p}"><td>${p}</td><td>${st(p) === 'up' ? '🟢' : '🔴'}</td><td><input class="ip" value="${esc(P.ip)}"></td><td><input class="mk" value="${esc(P.mask || '255.255.255.0')}"></td><td><input type="checkbox" class="on" ${P.shutdown ? '' : 'checked'}></td><td><button data-a="if">Appliquer</button></td></tr>`; }).join('') + '</table>';
      html += `<h3 style="margin-top:16px">Routes statiques</h3><table class="cfg"><tr><th>Réseau</th><th>Masque</th><th>Passerelle (next hop)</th><th></th></tr>${d.routes.map((r, i) => `<tr><td>${r.net}</td><td>${r.mask}</td><td>${r.nh || r.ifname}</td><td><button data-a="delroute" data-i="${i}">Supprimer</button></td></tr>`).join('')}<tr><td><input id="rNet" placeholder="192.168.2.0"></td><td><input id="rMask" placeholder="255.255.255.0"></td><td><input id="rNh" placeholder="10.0.0.2"></td><td><button class="btn" data-a="addroute">Ajouter</button></td></tr></table>`;
    } else {
      const vlanOpts = sel => Object.keys(d.vlans).map(v => `<option value="${v}" ${+sel === +v ? 'selected' : ''}>${v} — ${esc(d.vlans[v])}</option>`).join('');
      html += `<h3 style="margin-top:16px">Base VLAN</h3><table class="cfg"><tr><th>N°</th><th>Nom</th><th></th></tr>` +
        Object.entries(d.vlans).map(([v, n]) => `<tr data-v="${v}"><td>${v}</td><td><input class="vn" value="${esc(n)}"></td><td><div class="row" style="gap:4px"><button data-a="renvlan">Renommer</button>${+v === 1 ? '' : `<button data-a="delvlan">Supprimer</button>`}</div></td></tr>`).join('') +
        `<tr><td><input id="vId" placeholder="N°" style="width:70px"></td><td><input id="vName" placeholder="Nom (ex. ADMIN)"></td><td><button class="btn" data-a="vlan">Ajouter</button></td></tr></table>`;
      html += `<h3 style="margin-top:16px">Ports</h3><div class="portcards">` +
        d.portOrder.map(p => { const P = d.ports[p]; const s = st(p); const allowedStr = P.allowed === 'all' ? 'all' : NL.vlanListStr(P.allowed); const peer = P.link ? ' → ' + esc(net.devices[net.peerOf(d.id, p).dev].name) : ''; const badge = s === 'up' ? '🟢 actif' : s === 'blocked' ? '🟠 bloqué STP' : '⚫ libre'; return `<div class="pcard" data-p="${p}"><div class="pc-h"><b>${NL.shortIf(p)}</b><span class="pc-st">${badge}</span><span class="pc-peer">${peer}</span></div><div class="pc-row"><label>Mode</label><select class="md"><option ${P.mode === 'access' ? 'selected' : ''}>access</option><option ${P.mode === 'trunk' ? 'selected' : ''}>trunk</option></select></div><div class="pc-row"><label>VLAN d’accès</label><select class="vl">${vlanOpts(P.vlan)}</select></div><div class="pc-row"><label>Trunk — natif</label><select class="nv">${vlanOpts(P.native)}</select></div><div class="pc-row"><label>Trunk — autorisés</label><input class="al" value="${esc(allowedStr)}" placeholder="all / 10,20,30"></div><button class="btn" data-a="sw">Appliquer ce port</button></div>`; }).join('') + '</div>';
      html += `<p style="color:var(--mut);font-size:12px;margin-top:8px">« VLAN d’accès » s’applique quand le mode est <b>access</b> ; « natif / autorisés » quand le mode est <b>trunk</b> (autorisés : <code>all</code> ou une liste <code>10,20,30</code>). Choisir un VLAN d’accès inexistant le crée automatiquement.</p>`;
    }
    html += `<h3 style="margin-top:16px">Commandes IOS équivalentes</h3><div class="equiv" id="cEq">${esc((w.eq || []).join('\n')) || 'Les commandes générées par l’assistant apparaissent ici — c’est le meilleur moyen d’apprendre la CLI.'}</div>`;
    pane.innerHTML = html;
    const apply = cmds => { const r = runCmds(d, cmds); w.eq = (w.eq || []).concat(['! ' + new Date().toLocaleTimeString(), ...cmds, ...r.outs.map(o => '% ' + o)]).slice(-60); changed(); renderCiscoCfg(w, pane); };
    pane.onclick = ev => {
      const b = ev.target.closest('button[data-a]'); if (!b) return; const a = b.dataset.a; const tr = b.closest('tr');
      if (a === 'host') { const v = $('#cHost', pane).value.trim(); if (v) apply(['hostname ' + v]); }
      if (a === 'if') { const p = tr.dataset.p; const ip = $('.ip', tr).value.trim(), mk = $('.mk', tr).value.trim(), on = $('.on', tr).checked; const c = ['interface ' + p]; c.push(ip ? `ip address ${ip} ${mk}` : 'no ip address'); c.push(on ? 'no shutdown' : 'shutdown'); c.push('exit'); apply(c); }
      if (a === 'addroute') { const n = $('#rNet', pane).value.trim(), m = $('#rMask', pane).value.trim(), g = $('#rNh', pane).value.trim(); if (n && m && g) apply([`ip route ${n} ${m} ${g}`]); }
      if (a === 'delroute') { const r = d.routes[+b.dataset.i]; apply([`no ip route ${r.net} ${r.mask} ${r.nh || r.ifname}`]); }
      if (a === 'vlan') { const v = $('#vId', pane).value.trim(), n = $('#vName', pane).value.trim(); if (v) apply(['vlan ' + v, ...(n ? ['name ' + n] : []), 'exit']); }
      if (a === 'renvlan') { const v = tr.dataset.v, n = $('.vn', tr).value.trim(); if (n) apply(['vlan ' + v, 'name ' + n, 'exit']); }
      if (a === 'delvlan') { const v = tr.dataset.v; apply(['no vlan ' + v]); }
      if (a === 'sw') { const pc = b.closest('[data-p]'); const p = pc.dataset.p; const md = $('.md', pc).value; const c = ['interface ' + p, 'switchport mode ' + md]; if (md === 'access') { c.push('switchport access vlan ' + $('.vl', pc).value); } else { c.push('switchport trunk native vlan ' + $('.nv', pc).value); const al = $('.al', pc).value.trim(); if (al) c.push('switchport trunk allowed vlan ' + al); } c.push('exit'); apply(c); }
    };
  }

  // ---- OS installer
  function buildInstaller(w) {
    const d = w.dev; const o = NLOS.OS[d.os.id];
    const v = h('div', { class: 'choose boot-choice' });
    v.innerHTML = `<div class="boot-banner"><span>NETLAB UEFI</span><small>Support virtuel d’installation</small></div><div class="boot-machine"><svg viewBox="-40 -30 80 60">${NLR.icon(d.type,osColor(d))}</svg></div><h3>${esc(d.name)} — aucun système installé</h3><p style="color:var(--mut)">Le disque de cette machine est vide. Choisis un système (pas besoin d’ISO) puis lance l’installation.</p>
      <div class="oscard"><label style="flex:1">Système à installer <select id="osSel">${Object.entries(NLOS.OS).filter(([k, x]) => (d.type === 'server') === (x.kind === 'server')).map(([k, x]) => `<option value="${k}" ${k === d.os.id ? 'selected' : ''}>${x.name}</option>`).join('')}</select></label></div>
      <div class="row" style="margin-top:12px"><button class="btn" id="iGuided">▶ Démarrer sur le support virtuel</button><button class="btn ghost" id="iQuick">⚡ Installation rapide</button></div>
      <p style="color:var(--mut);margin-top:10px;font-size:12px">Installation rapide : comptes par défaut — Windows : <code>${o.family === 'win' ? (o.kind === 'server' ? 'Administrateur' : 'Utilisateur') : 'admin'}</code> / <code>P@ssw0rd</code> · Linux : <code>admin</code> / <code>admin</code> (root : <code>root</code>) · Proxmox : <code>root</code> / <code>P@ssw0rd</code>.</p>`;
    w.body.appendChild(v);
    $('#osSel', v).onchange = e => { d.os.id = e.target.value; setTitle(w); render(); buildWin(w); };
    $('#iQuick', v).onclick = () => { NLOS.quickInstall(S.net, d, d.os.id); changed(); buildWin(w); status(d.name + ' : ' + NLOS.OS[d.os.id].name + ' installé.'); };
    $('#iGuided', v).onclick = () => runInstaller(w);
  }
  function runInstaller(w) {
    const d = w.dev; const osId = d.os.id; const steps = NLOS.installerSteps(osId, d); const ans = {}; let i = 0;
    const view = h('div', { class: 'inst' }); w.body.innerHTML = ''; w.body.appendChild(view);
    const draw = (err) => {
      const s = steps[i]; view.className = 'inst b-' + (s.brand || 'win') + ' setup-' + osId + (osId==='proxmox'&&+ans.mode===1?' setup-tui':''); view.dataset.step = s.kind;
      let inner = `<div class="setup-brand">${esc(NLOS.OS[osId].name)}<span>INSTALLATION SIMULÉE</span></div><div class="setup-progress"><span style="width:${Math.round(i/(steps.length-1)*100)}%"></span></div><div class="setup-counter">Étape ${i+1} sur ${steps.length}</div><h2>${esc(s.title)}</h2>` + (s.text ? `<p>${esc(s.text)}</p>` : '');
      if (s.kind === 'form') {
        for (const f of s.fields) {
          if (f.showIf && !f.showIf(ans)) continue;
          if (ans[f.key] === undefined) ans[f.key] = f.type === 'select' ? String(f.default || 0) : (f.default || '');
          inner += `<label>${esc(f.label)}</label>` + (f.type === 'select' ? `<select data-k="${f.key}">${f.options.map((x, j) => `<option value="${j}" ${+ans[f.key] === j ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>` : `<input data-k="${f.key}" type="${f.type}" value="${esc(ans[f.key])}" ${f.readonly ? 'readonly' : ''}>`);
        }
      } else if (s.kind === 'select') {
        if (ans[s.key] === undefined) ans[s.key] = s.default || 0;
        inner += s.options.map((x, j) => `<div class="opt ${+ans[s.key] === j ? 'on' : ''}" role="radio" tabindex="0" aria-checked="${+ans[s.key]===j}" data-o="${j}">${+ans[s.key] === j ? '●' : '○'} ${esc(x)}</div>`).join('');
      } else if (s.kind === 'license') {
        inner += `<div class="lic">${esc(s.text)}</div><label class="chk" style="display:flex"><input type="checkbox" data-k="_lic" ${ans._lic ? 'checked' : ''} style="width:auto"> J’accepte les termes du contrat de licence</label>`;
      } else if (s.kind === 'disk') {
        inner += `<div class="disk"><div class="dl" style="font-weight:600"><span>Nom</span><span>Taille totale</span><span>Espace libre</span></div><div class="dl ${ans._disk ? 'on' : ''}" data-disk="1" style="cursor:pointer"><span>💽 Lecteur 0 — Espace non alloué (/dev/sda)</span><span>${s.size} Go</span><span>${s.size} Go</span></div></div>` + (s.fs ? `<label>Méthode / système de fichiers</label><select data-k="fs">${s.fs.map((x, j) => `<option value="${j}" ${+(ans.fs||0)===j?'selected':''}>${esc(x)}</option>`).join('')}</select>` : '<p style="font-size:12px;color:#555">Sélectionne l’espace non alloué puis clique sur Suivant (Windows crée automatiquement les partitions système).</p>');
      } else if (s.kind === 'checks') {
        ans[s.key] = ans[s.key] || Object.fromEntries(s.options.map(([k, , def]) => [k, def]));
        inner += s.options.map(([k, l]) => `<label class="chk" style="display:flex"><input type="checkbox" data-c="${k}" ${ans[s.key][k] ? 'checked' : ''} style="width:auto"> ${esc(l)}</label>`).join('');
      } else if (s.kind === 'progress') {
        inner += `<div id="phs"></div><div class="bar"><i id="pb"></i></div>`;
      } else if (s.kind === 'done') {
        inner += osId === 'proxmox' ? `<p>Proxmox VE est installé. Interface web : <b>https://${esc(ans.cidr ? ans.cidr.split('/')[0] : '')}:8006</b> (depuis le navigateur d’un poste du labo). Utilisateur : <b>root</b>.</p>` : '<p>Le système est installé. Redémarrage et ouverture de session…</p>';
      }
      if (err) inner += `<div class="ierr">${esc(err)}</div>`;
      const showNav = s.kind !== 'progress';
      inner += showNav ? `<div class="nav"><button class="sec" id="iBack" ${i === 0 ? 'disabled' : ''}>Précédent</button><button id="iNext">${s.kind === 'done' ? 'Démarrer' : s.kind === 'license' ? 'J’accepte' : 'Suivant'}</button></div>` : '';
      view.innerHTML = `<div class="ibox">${inner}</div>`;
      $$('[data-o]',view).forEach(e=>e.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();e.click();}});
      $$('[data-k]', view).forEach(e => e.oninput = e.onchange = () => { ans[e.dataset.k] = e.type === 'checkbox' ? e.checked : e.value; if (s.kind === 'form' && s.fields.some(f => f.showIf)) { const pos = e.selectionStart; draw(); const n = $(`[data-k="${e.dataset.k}"]`, view); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (x) { } } } });
      $$('[data-o]', view).forEach(e => e.onclick = () => { ans[s.key] = +e.dataset.o; draw(); });
      $$('[data-c]', view).forEach(e => e.onchange = () => { ans[s.key][e.dataset.c] = e.checked; });
      const dk = $('[data-disk]', view); if (dk) dk.onclick = () => { ans._disk = true; draw(); };
      if ($('#iBack', view)) $('#iBack', view).onclick = () => { i = Math.max(0, i - 1); if (steps[i].kind === 'progress') i--; draw(); };
      if ($('#iNext', view)) $('#iNext', view).onclick = next;
      if (s.kind === 'progress') {
        let pct = 0; const ph = $('#phs', view), pb = $('#pb', view);
        const tm = w.installTimer = setInterval(() => {
          pct += 4; pb.style.width = pct + '%';
          const k = Math.min(s.phases.length - 1, Math.floor(pct / (100 / s.phases.length)));
          ph.innerHTML = s.phases.map((p, j) => `<div style="color:${j < k ? '#2e7d32' : j === k ? '#111' : '#999'}">${j < k ? '✔' : j === k ? '⏳' : '•'} ${esc(p)}</div>`).join('');
          if (pct >= 100) { clearInterval(tm); w.installTimer=null; i++; draw(); }
        }, 110);
      }
      const first = $('input,select', view); if (first && s.kind === 'form') first.focus();
    };
    const next = () => {
      const s = steps[i];
      if (s.kind === 'form') {
        for (const f of s.fields) {
          if (f.showIf && !f.showIf(ans)) continue;
          const v = ans[f.key];
          if (f.same && v !== ans[f.same]) return draw('Les mots de passe ne correspondent pas.');
          if (f.validate) { const e = f.validate(String(v || ''), ans); if (e) return draw(e); }
        }
      }
      if (s.kind === 'select' && s.validate) { const e = s.validate(+ans[s.key]); if (e) return draw(e); }
      if (s.kind === 'license' && !ans._lic) return draw('Tu dois accepter le contrat de licence pour continuer.');
      if(s.kind==='disk' && osId!=='proxmox' && +ans.fs===2) return draw('Le partitionnement manuel n’est pas encore modélisé. Choisis une méthode assistée.');
      if (s.kind === 'disk' && !ans._disk) return draw('Sélectionne le disque (espace non alloué) sur lequel installer le système.');
      if (s.kind === 'done') {
        const a = Object.assign({}, ans);
        if (a.pkgs) a.pkgs = Object.assign({}, a.pkgs);
        NLOS.applyInstall(S.net, d, osId, a); changed(); buildWin(w); status(`${d.name} : ${NLOS.OS[osId].name} installé.`); return;
      }
      i++; draw();
    };
    draw();
  }

  // ---- host desktop
  function shellFor(d, key) {
    S.shells = S.shells || {};
    const k = d.id + ':' + key;
    if (!S.shells[k]) S.shells[k] = NLOS.OS[d.os.id].family === 'win' ? new NLOS.WinCmd(S.net, d) : new NLOS.LinuxShell(S.net, d);
    if (key === 'ps' && S.shells[k].ps === false && !S.shells[k]._init) { S.shells[k].ps = true; S.shells[k]._init = true; }
    return S.shells[k];
  }
  function isNoGui(d) { const o = NLOS.OS[d.os.id]; return d.os.core || (o.family === 'linux' && o.kind === 'server' && !d.os.desktop); }
  function appList(d) {
    const o = NLOS.OS[d.os.id]; const win = o.family === 'win'; const L = [];
    const desktop = !isNoGui(d);
    if (!isNoGui(d)) L.push(['desk', '🖥️', 'Bureau']);
    if (!win && !isNoGui(d)) L.push(['files','▱','Fichiers']);
    L.push(['ipcfg', '🌐', 'Configuration IP']);
    if (win) { if (!d.os.core) L.push(['cmd', '⬛', 'Invite de commandes']); L.push(['ps', '🟦', 'PowerShell']); }
    else L.push(['term', '🖳', o.distro === 'proxmox' ? 'Shell (console)' : 'Terminal']);
    if(desktop)L.push(['serial','⌁','Terminal console']);
    if (desktop) L.push(['browser', '🧭', win ? 'Microsoft Edge' : 'Firefox']);
    if (win && o.kind === 'server') L.push(['srvmgr', '🧰', 'Gestionnaire de serveur']);
    if (win && d.ad) L.push(['aduc', '🏢', 'Utilisateurs et ordinateurs AD']);
    if (win && !d.ad && !d.os.core) L.push(['sysdom', '🖧', 'Système (domaine)']);
    if (win && !d.os.core) { L.push(['files', '🗂️', 'Explorateur de fichiers']); L.push(['settings', '⚙️', 'Paramètres']); }
    if (d.services && d.services.dhcp.installed) L.push(['dhcp', '📡', win ? 'Console DHCP' : 'DHCP (dhcpd.conf)']);
    if (d.services && d.services.dns.installed) L.push(['dns', '📖', win ? 'Gestionnaire DNS' : 'DNS (bind9)']);
    if (o.kind === 'server') L.push(['netsvc', '🔌', 'Services FTP / TFTP']);
    if (o.distro !== 'proxmox') L.push(['store', '🛍️', win ? 'Centre logiciel' : 'Logithèque (apt)']);
    if (d.apps.wireshark && desktop) L.push(['wireshark', '🦈', 'Wireshark']);
    if (d.apps.tcpdump) L.push(['wireshark', '🦈', 'Capture (tcpdump)']);
    if (d.apps.putty && win) L.push(['putty', '🖧', 'PuTTY']);
    if (o.distro === 'proxmox') L.push(['pveinfo', '🧊', 'Proxmox VE']);
    return L;
  }
  function buildHost(w) {
    const d = w.dev; const o = NLOS.OS[d.os.id];
    const famc = o.family === 'win' ? 'windows' : o.distro === 'ubuntu' ? 'lx' : o.distro === 'debian' ? 'deb' : o.distro === 'proxmox' ? 'pve' : 'lx';
    const noGui = isNoGui(d);
    const clockStr = () => new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const shell = h('div', { class: 'osshell ' + famc + (noGui ? ' cli' : o.family === 'linux' ? ' gnome' : ' winshell') });
    const main = h('div', { class: 'osmain' });
    shell.dataset.os=d.os.id;
    shell.classList.add(d.os.id==='win11'?'modern-win':'classic-win');

    // ---- Serveur sans interface : console en ligne de commande ----
    if (noGui) {
      const top = h('div', { class: 'cli-top' }); top.innerHTML = `<span>${esc(d.name)} — console (tty1)</span><span class="cli-clock">${clockStr()}</span>`;
      shell.append(top, main); w.body.appendChild(shell); w.main = main; decorateOS(w,shell,main);
      w.drawSide = () => { }; w.onRefresh = () => { if (w.refreshApp) w.refreshApp(); };
      w.clockTimer = setInterval(() => { const c = top.querySelector('.cli-clock'); if (c) c.textContent = clockStr(); }, 15000);
      openApp(d, o.family === 'win' ? 'ps' : 'term');
      return;
    }

    // ---- Bureau Linux : barre supérieure + dock (façon GNOME) ----
    if (o.family === 'linux') {
      const top = h('div', { class: 'gn-top' }); const dock = h('div', { class: 'gn-dock' }); const grid = h('div', { class: 'gn-grid hidden' });
      shell.append(top, main, dock, grid); w.body.appendChild(shell); w.main = main; decorateOS(w,shell,main);
      const draw = () => {
        const apps = appList(d); const cur = (apps.find(a => a[0] === w.app) || [, , 'Bureau'])[2];
        top.innerHTML = `<button class="gn-act" data-sb="start">Activités</button><span class="gn-title">${esc(w.app === 'desk' ? 'Bureau' : cur)}</span><span class="gn-tray"><span>${d.ip ? '🖧' : '⚠'}</span><span class="gn-clock">${clockStr()}</span><button class="gn-power" data-power aria-label="Éteindre cet appareil">⏻</button></span>`;
        dock.innerHTML = apps.filter(a => a[0] !== 'desk').map(([k, i, l]) => `<button class="gn-dapp${w.app === k ? ' on' : ''}" data-k="${k}" title="${esc(l)}"><span class="i">${NLR.appIcon(k)}</span></button>`).join('') + `<button class="gn-dapp" data-sb="start" title="Afficher les applications">▦</button>`;
        grid.innerHTML = `<div class="gn-grid-in">${apps.map(([k, i, l]) => `<button data-k="${k}"><span class="i">${NLR.appIcon(k)}</span><span>${esc(l)}</span></button>`).join('')}</div>`;
      };
      w.drawSide = draw; w.onRefresh = () => { draw(); if (w.refreshApp) w.refreshApp(); };
      const toggleGrid = () => grid.classList.toggle('hidden');
      top.onclick = e => { if(e.target.closest('[data-power]'))return powerDevice(w); if (e.target.closest('[data-sb]')) toggleGrid(); };
      dock.onclick = e => { const sb = e.target.closest('[data-sb]'); if (sb) return toggleGrid(); const a = e.target.closest('[data-k]'); if (a) { grid.classList.add('hidden'); openApp(d, a.dataset.k); } };
      grid.onclick = e => { const a = e.target.closest('[data-k]'); if (a) { grid.classList.add('hidden'); openApp(d, a.dataset.k); } };
      main.addEventListener('pointerdown', () => grid.classList.add('hidden'), true);
      draw();
      w.clockTimer = setInterval(() => { const c = top.querySelector('.gn-clock'); if (c) c.textContent = clockStr(); }, 15000);
      openApp(d, 'desk');
      return;
    }

    // ---- Windows : barre des tâches + menu Démarrer ----
    const bar = h('div', { class: 'taskbar' }); const menu = h('div', { class: 'startmenu hidden' });
    shell.append(main, menu, bar); w.body.appendChild(shell); w.main = main; decorateOS(w,shell,main); w.bar = bar; w.menu = menu;
    const drawShell = () => {
      const apps = appList(d);
      bar.innerHTML = `<button class="startbtn" data-sb="start" title="Démarrer"><span class="slogo">⊞</span><span class="stext">Démarrer</span></button>`
        + `<div class="tbapps">${apps.filter(a => a[0] !== 'desk').map(([k, i, l]) => `<button class="tbapp${w.app === k ? ' on' : ''}" data-k="${k}" title="${esc(l)}"><span class="i">${NLR.appIcon(k)}</span></button>`).join('')}</div>`
        + `<div class="systray"><span class="tray-net" title="${d.ip ? 'Connecté · ' + esc(d.ip) : 'Aucune adresse IP'}">${d.ip ? '🖧' : '⚠'}</span><span class="clock">${clockStr()}</span></div>`;
      menu.innerHTML = `<div class="sm-head"><b>${esc(d.name)}</b><span>${esc(o.short || o.name)}${d.os.domain ? ' · ' + esc(d.os.domain) : ''}</span></div>`
        + `<label class="sm-search"><span>⌕</span><input aria-label="Rechercher une application" placeholder="Rechercher une application"></label><div class="sm-pinned">Applications</div><div class="sm-apps">${apps.map(([k, i, l]) => `<button data-k="${k}"><span class="i">${NLR.appIcon(k)}</span><span class="l">${esc(l)}</span></button>`).join('')}</div>`
        + `<div class="sm-foot">👤 ${esc(d.os.user)}${d.os.domain ? ' · ' + esc(d.os.domain) : ' · Groupe de travail'}</div>`;
    };
    w.drawSide = drawShell;
    w.onRefresh = () => { drawShell(); if (w.refreshApp) w.refreshApp(); };
    bar.onclick = e => { const sb = e.target.closest('[data-sb]'); if (sb) { menu.classList.toggle('hidden'); return; } const a = e.target.closest('[data-k]'); if (a) { menu.classList.add('hidden'); openApp(d, a.dataset.k); } };
    menu.addEventListener('input',e=>{if(e.target.matches('.sm-search input')){const q=e.target.value.toLocaleLowerCase();$$('.sm-apps button',menu).forEach(b=>b.hidden=!b.textContent.toLocaleLowerCase().includes(q));}});
    menu.onclick = e => { const a = e.target.closest('[data-k]'); if (a) { menu.classList.add('hidden'); openApp(d, a.dataset.k); } };
    main.addEventListener('pointerdown', () => menu.classList.add('hidden'), true);
    drawShell();
    w.clockTimer = setInterval(() => { const c = bar.querySelector('.clock'); if (c) c.textContent = clockStr(); }, 15000);
    openApp(d, d.os.core ? 'ps' : 'desk');
  }
  function openApp(d, key) {
    const w = S.wins[d.id]; if (!w) { openWin(d); return openApp(d, key); }
    if (!w.main) return;
    if (w.timer) { clearInterval(w.timer); w.timer = null; }
    w.app = key; w.refreshApp = null; w.ws = null; w.main.innerHTML = ''; w.drawSide();
    const o = NLOS.OS[d.os.id]; const win = o.family === 'win';
    const main = w.main;
    if(w.appTitle){w.appTitle.hidden=key==='desk';$('.app-title-name',w.appTitle).textContent=(appList(d).find(a=>a[0]===key)||[,,key])[2];}
    main.dataset.app=key;
    switch (key) {
      case 'desk': {
        const cls = win ? '' : o.distro === 'ubuntu' ? 'lx' : o.distro === 'debian' ? 'deb' : 'pve';
        const v = h('div', { class: 'desk ' + cls });
        v.innerHTML = `<div class="dicons">${appList(d).filter(a => a[0] !== 'desk').map(([k, i, l]) => `<button class="dicon" data-k="${k}"><span class="i">${NLR.appIcon(k)}</span>${esc(l)}</button>`).join('')}</div><div class="osinfo"><b>${esc(d.name)}</b><br>${esc(d.os.edition || o.name)}<br>${d.ip ? 'IPv4 : ' + d.ip : 'Pas d’adresse IP'}<br>${d.os.domain ? 'Domaine : ' + esc(d.os.domain) : win?'Groupe de travail':'Session locale'}<br>Session : ${esc(d.os.user)}</div>`;
        v.onclick = e => { const b = e.target.closest('[data-k]'); if (b) openApp(d, b.dataset.k); };
        main.appendChild(v); w.refreshApp = () => { if (w.app === 'desk') openApp(d, 'desk'); };
        break;
      }
      case 'ipcfg': return ipCfg(w, d);
      case 'cmd': case 'ps': case 'term': {
        const sh = shellFor(d, key);
        if (key === 'ps') sh.ps = true; if (key === 'cmd') sh.ps = false;
        const t = terminal('sh:' + d.id + ':' + key, sh, win ? (key === 'ps' ? 'ps' : 'wincmd') : 'lx', { self: w, dev: d, onClose: () => { } });
        t.el.style.height = '100%'; main.appendChild(t.el); if(!matchMedia('(pointer:coarse)').matches)t.focus(); w.refreshApp = t.refresh;
        break;
      }
      case 'serial': return serialConsole(w,d);
      case 'browser': return browser(w, d);
      case 'srvmgr': return serverManager(w, d);
      case 'aduc': return aduc(w, d);
      case 'sysdom': return sysDom(w, d);
      case 'files': return win?explorer(w,d):linuxFiles(w,d);
      case 'settings': return settings(w, d);
      case 'dhcp': return dhcpConsole(w, d);
      case 'dns': return dnsConsole(w, d);
      case 'netsvc': return netSvcPanel(w, d);
      case 'store': return store(w, d);
      case 'wireshark': { const ws = wireshark(d); main.appendChild(ws.el); w.ws = ws; ws.refresh(); break; }
      case 'putty': return putty(w, d);
      case 'pveinfo': {
        main.innerHTML = `<div class="pad"><h3>Proxmox VE 8.2 — ${esc(d.name)}</h3><div class="msg info">Interface web : <b>https://${esc(d.ip)}:8006</b> — ouvre-la depuis le navigateur d’un PC du labo (Windows 11 / Ubuntu) relié au même réseau. Identifiant : <b>root</b>, royaume « Linux PAM ».</div><p>En ligne de commande (onglet Shell) : <code>qm list</code>, <code>qm create 100 --name web --memory 2048 --cores 2</code>, <code>qm start 100</code>, <code>pct list</code>, <code>pvesm status</code>, <code>pveversion</code>.</p><p>Les VM créées dans Proxmox sont des répliques : elles servent à pratiquer l’administration de l’hyperviseur sans consommer de ressources.</p><h3>Machines</h3>${NLApps.fmtTable ? `<pre class="equiv">${esc(NLApps.fmtTable(['VMID', 'Type', 'Nom', 'État', 'RAM', 'Disque'], d.pve.vms.map(v => [v.id, v.kind === 'qemu' ? 'VM' : 'CT', v.name, v.status, v.mem + ' Mo', v.disk + ' Go'])))}</pre>` : ''}</div>`;
        w.refreshApp = () => { if (w.app === 'pveinfo') openApp(d, 'pveinfo'); };
        break;
      }
    }
  }

  function ipCfg(w, d) {
    const v = h('div', { class: 'pad' });
    const draw = (msg) => {
      const mode6 = (d.ip6mode === 'dhcp6' ? 'dhcp' : d.ip6mode) || (d.ip6 ? 'static' : 'none');
      v.innerHTML = `<h3>Configuration IP — Ethernet (${esc(d.portOrder[0])})</h3>
        <div class="row" style="margin-bottom:10px"><label class="chk"><input type="radio" name="m" value="dhcp" ${d.ipMode === 'dhcp' ? 'checked' : ''}> Obtenir une adresse automatiquement (DHCP)</label><label class="chk"><input type="radio" name="m" value="static" ${d.ipMode !== 'dhcp' ? 'checked' : ''}> Utiliser l’adresse IP suivante (statique)</label></div>
        <div class="form"><label>Adresse IPv4</label><input id="fIp" value="${esc(d.ip)}" ${d.ipMode === 'dhcp' ? 'disabled' : ''}><label>Masque de sous-réseau</label><input id="fMk" value="${esc(d.mask)}" ${d.ipMode === 'dhcp' ? 'disabled' : ''}><label>Passerelle par défaut</label><input id="fGw" value="${esc(d.gw)}" ${d.ipMode === 'dhcp' ? 'disabled' : ''}><label>Serveur DNS</label><input id="fDns" value="${esc(d.dns)}" ${d.ipMode === 'dhcp' ? 'disabled' : ''}><label>Adresse MAC</label><input value="${esc(NLOS.macDash(d.ports[d.portOrder[0]].mac))}" disabled></div>
        <h3 style="margin-top:16px">IPv6</h3>
        <div class="form"><label>Adresse lien-local</label><input value="${esc(NLV6 ? NLV6.linkLocal(d.ports[d.portOrder[0]].mac) : '')}" disabled><label>Mode IPv6</label><select id="f6m"><option value="none" ${mode6 === 'none' ? 'selected' : ''}>Désactivé</option><option value="auto" ${mode6 === 'auto' ? 'selected' : ''}>Automatique (SLAAC)</option><option value="dhcp" ${mode6 === 'dhcp' ? 'selected' : ''}>DHCPv6 (stateful)</option><option value="static" ${mode6 === 'static' ? 'selected' : ''}>Statique</option></select><label>Adresse IPv6</label><input id="f6ip" value="${esc(d.ip6 || '')}" placeholder="2001:db8:1::10" ${mode6 !== 'static' ? 'disabled' : ''}><label>Longueur du préfixe</label><input id="f6pl" value="${esc(d.plen6 || 64)}" ${mode6 !== 'static' ? 'disabled' : ''}><label>Passerelle IPv6</label><input id="f6gw" value="${esc(d.gw6 || '')}" placeholder="fe80::1" ${mode6 !== 'static' ? 'disabled' : ''}></div>
        <h3 style="margin-top:16px">Wi-Fi</h3>
        <div class="form"><label>Réseau (SSID)</label><input id="fwssid" value="${esc(d.wifiSSID || '')}" placeholder="LAB-WIFI (vide = filaire)"><label>Clé (WPA2)</label><input id="fwpsk" value="${esc(d.wifiPsk || '')}" placeholder="laisser vide si réseau ouvert"></div>
        <p style="color:var(--mut);font-size:12px">Renseigne un SSID pour associer cette machine sans fil à un point d'accès qui le diffuse (aucun câble requis).</p>
        <div class="row" style="margin-top:12px"><button class="btn" id="fOk">Appliquer</button>${d.ipMode === 'dhcp' ? '<button class="btn ghost" id="fRenew">Renouveler le bail DHCP</button>' : ''}</div>${msg || ''}
        <p style="color:var(--mut);font-size:12px;margin-top:14px">${NLOS.OS[d.os.id].family === 'win' ? 'Équivalent : <code>netsh interface ip set address "Ethernet" static IP MASQUE PASSERELLE</code> ou <code>New-NetIPAddress</code>.' : NLOS.OS[d.os.id].distro === 'ubuntu' ? 'Équivalent : éditer <code>/etc/netplan/50-cloud-init.yaml</code> puis <code>sudo netplan apply</code>.' : 'Équivalent : éditer <code>/etc/network/interfaces</code> puis <code>sudo systemctl restart networking</code>.'}</p>`;
      $$('input[name=m]', v).forEach(r => r.onchange = () => { d.ipMode = r.value; if (r.value === 'dhcp') doRenew(); else draw(); });
      $('#fOk', v).onclick = () => {
        if ($('#fwssid', v)) { d.wifiSSID = $('#fwssid', v).value.trim(); d.wifiPsk = $('#fwpsk', v).value.trim(); S.net.recompute(); }
        if (d.ipMode === 'dhcp') return doRenew();
        const ip = $('#fIp', v).value.trim(), mk = $('#fMk', v).value.trim(), gw = $('#fGw', v).value.trim(), dns = $('#fDns', v).value.trim();
        if (ip && !NL.validIP(ip)) return draw('<div class="msg ko">Adresse IP invalide.</div>');
        if (ip && !NL.validMask(mk)) return draw('<div class="msg ko">Masque invalide.</div>');
        if (gw && (!NL.validIP(gw) || (ip && !NL.inNet(gw, ip, mk)))) return draw('<div class="msg ko">La passerelle doit être une adresse du même réseau que l’adresse IP.</div>');
        if (dns && !NL.validIP(dns)) return draw('<div class="msg ko">Adresse DNS invalide.</div>');
        // ---- IPv6 ----
        const m6 = $('#f6m', v).value;
        if (m6 === 'none') { d.ip6 = ''; d.plen6 = 0; d.gw6 = ''; d.ip6mode = 'none'; }
        else if (m6 === 'auto') { d.ip6mode = 'auto'; const ok6 = S.net.slaac(d); Object.assign(d, { ip, mask: ip ? mk : '', gw, dns }); changed(); return draw(ok6 ? `<div class="msg ok">Configuration appliquée. IPv6 (SLAAC) : <code>${esc(d.ip6)}</code></div>` : '<div class="msg ko">IPv6 automatique : aucun routeur n’annonce de préfixe sur ce lien (configure <code>ipv6 address</code> et <code>ipv6 unicast-routing</code> sur le routeur).</div>'); }
        else if (m6 === 'dhcp') { d.ip6mode = 'dhcp6'; const ok6 = S.net.dhcpv6Request(d); Object.assign(d, { ip, mask: ip ? mk : '', gw, dns }); changed(); return draw(ok6 ? `<div class="msg ok">Configuration appliquée. IPv6 (DHCPv6) : <code>${esc(d.ip6)}/${d.plen6}</code></div>` : '<div class="msg ko">DHCPv6 : aucun serveur joignable sur ce lien (configure <code>ipv6 dhcp pool</code> et <code>ipv6 dhcp server</code> sur le routeur).</div>'); }
        else { const ip6 = $('#f6ip', v).value.trim(), pl = +$('#f6pl', v).value, gw6 = $('#f6gw', v).value.trim(); if (ip6 && !NLV6.isV6(ip6)) return draw('<div class="msg ko">Adresse IPv6 invalide.</div>'); if (ip6 && (!(pl >= 1 && pl <= 128))) return draw('<div class="msg ko">Longueur de préfixe invalide (1–128).</div>'); if (gw6 && !NLV6.isV6(gw6)) return draw('<div class="msg ko">Passerelle IPv6 invalide.</div>'); d.ip6 = ip6; d.plen6 = ip6 ? pl : 0; d.gw6 = gw6; d.ip6mode = 'static'; }
        Object.assign(d, { ip, mask: ip ? mk : '', gw, dns }); delete d.fs['/etc/netplan/50-cloud-init.yaml']; delete d.fs['/etc/network/interfaces']; changed(); draw('<div class="msg ok">Configuration appliquée.</div>');
      };
      $('#f6m', v) && ($('#f6m', v).onchange = () => { const vv = $('#f6m', v).value; d.ip6mode = vv === 'dhcp' ? 'dhcp6' : vv; draw(); });
      if ($('#fRenew', v)) $('#fRenew', v).onclick = doRenew;
    };
    const doRenew = () => { const r = S.net.dhcpRenew(d.id); play([r.trace]); changed(); draw(r.ok ? `<div class="msg ok">Bail DHCP obtenu : ${d.ip} / ${d.mask}</div>` : '<div class="msg ko">Échec DHCP : aucun serveur n’a répondu (vérifie le câble, le VLAN, le pool DHCP ou le relais ip helper-address).</div>'); };
    draw(); w.main.appendChild(v);
  }

  function browser(w, d) {
    const S2 = S.sess[d.id] = S.sess[d.id] || { hist: [], cookies: {} };
    const v = h('div', { class: 'browser' });
    v.innerHTML = `<div class="bbar"><button data-b="back" title="Précédent">←</button><button data-b="reload" title="Actualiser">⟳</button><input placeholder="Saisis une adresse : http://192.168.1.10/glpi"><button data-b="go">Aller</button></div><div class="bview"><div class="wp"><h2>Nouvel onglet</h2><p>Exemples : <code>http://IP-du-serveur</code>, <code>http://IP/glpi</code>, <code>http://IP/phpmyadmin</code>, <code>https://IP:8006</code> (Proxmox), <code>http://nom.dns</code>.</p></div></div>`;
    w.main.appendChild(v);
    const bar = $('input', v), view = $('.bview', v);
    let base = null;
    const nav = async (url, form) => {
      if (!/^https?:\/\//i.test(url)) url = 'http://' + url;
      bar.value = url; view.innerHTML = '<div class="wp">Chargement…</div>';
      try {
        const r = await NLApps.http(S.net, d, url, form, S2.cookies);
        bar.value = r.url || url; const u = new URL(bar.value.replace(/^https/, 'http')); base = (/^https/.test(bar.value) ? 'https' : 'http') + '://' + u.host;
        if (!form) S2.hist.push(bar.value);
        view.innerHTML = r.html; play(r.traces || []); S2.last = bar.value;
        if (form) autosave();
      } catch (e) { console.error(e); view.innerHTML = `<div class="wp error"><h2>Erreur</h2><pre>${esc(e.message)}</pre></div>`; }
    };
    bar.onkeydown = e => { if (e.key === 'Enter') nav(bar.value.trim()); };
    v.querySelector('.bbar').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.b === 'go') nav(bar.value.trim()); if (b.dataset.b === 'reload' && S2.last) nav(S2.last); if (b.dataset.b === 'back' && S2.hist.length > 1) { S2.hist.pop(); nav(S2.hist.pop()); } };
    view.addEventListener('click', e => { const a = e.target.closest('[data-nav]'); if (a && base) { e.preventDefault(); nav(base + a.dataset.nav); } });
    view.addEventListener('submit', e => {
      const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault();
      const o = { _form: f.dataset.form }; for (const [k, val] of new FormData(f)) o[k] = val;
      nav(base + (f.dataset.action || '/'), o);
    });
    if (S2.last) nav(S2.last);
    if (!matchMedia('(pointer:coarse)').matches) setTimeout(() => bar.focus(), 30);
  }

  // ---------- Active Directory : modèle & aides ----------
  function dcFqdn(d) { return (d.name + '.' + (d.ad ? d.ad.domain : 'lab.local')).toLowerCase(); }
  function adSetRecord(dc, name, ip) {
    name = name.toLowerCase(); const recs = dc.services.dns.records;
    const ex = recs.find(r => (r.type || 'A') === 'A' && r.name.toLowerCase() === name);
    if (ex) ex.ip = ip; else recs.push({ name, type: 'A', ip });
  }
  function findDC(domain) { domain = (domain || '').toLowerCase(); return Object.values(S.net.devices).find(x => x.ad && x.ad.domain === domain); }
  function promoteDC(d, opts) {
    d.services.dns.installed = true; d.services.dns.on = true;
    const domain = (opts.domain || 'lab.local').toLowerCase();
    const netbios = (opts.netbios || domain.split('.')[0]).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15) || 'LAB';
    d.ad = { domain, netbios, forest: domain, dsrm: opts.dsrm || 'Pa$$w0rd', users: [{ sam: 'Administrateur', display: 'Administrateur', pass: opts.adminPass || 'Pa$$w0rd', admin: true, builtin: true }], computers: [] };
    d.os.domain = domain; d.os.domainRole = 'dc';
    if (d.ip) { adSetRecord(d, domain, d.ip); adSetRecord(d, dcFqdn(d), d.ip); }
    changed();
  }

  // ---------- Gestionnaire de serveur (façon Windows Server) ----------
  function serverManager(w, d) {
    const v = h('div', { class: 'smgr' }); w.main.appendChild(v);
    let view = 'dash';
    const st = () => ({ adds: !!d.ad, dhcp: d.services.dhcp.installed, dns: d.services.dns.installed, web: !!d.apps.web });
    const navHtml = () => { const s = st(); const items = [['dash', '▦ Tableau de bord'], ['local', '🖥️ Serveur local']]; if (s.adds) items.push(['adds', '🏢 AD DS']); if (s.dhcp) items.push(['dhcp', '📡 DHCP']); if (s.dns) items.push(['dns', '📖 DNS']); if (s.web) items.push(['web', '🌐 IIS']); items.push(['add', '➕ Ajouter des rôles']); return `<div class="smgr-nav">${items.map(([k, l]) => `<button data-v="${k}" class="${view === k ? 'on' : ''}">${l}</button>`).join('')}</div>`; };
    const tile = (on, icon, name, sub) => `<div class="rtile ${on ? 'ok' : ''}"><div class="rt-h">${icon} ${name} ${on ? '<span class="badge">Actif</span>' : '<span class="badge off">Absent</span>'}</div><div class="rt-s">${sub}</div></div>`;

    function dashHtml() {
      const s = st(); const nb = (s.adds ? 1 : 0) + (s.dhcp ? 1 : 0) + (s.dns ? 1 : 0) + (s.web ? 1 : 0);
      return `<div class="smgr-hero"><div class="eyebrow2">GESTIONNAIRE DE SERVEUR</div><h2>Bienvenue sur ${esc(d.name)}</h2><p class="mut">${esc(d.os.edition || 'Windows Server')} · IPv4 : ${esc(d.ip || 'non configurée')} · ${d.os.domain ? 'Domaine ' + esc(d.os.domain) : 'Groupe de travail WORKGROUP'}</p>
        <div class="qs"><button data-go="local"><b>1</b> Configurer ce serveur local</button><button data-go="add"><b>2</b> Ajouter des rôles et des fonctionnalités</button>${s.adds ? '<button data-app="aduc"><b>3</b> Gérer les utilisateurs et ordinateurs (AD)</button>' : '<button data-go="add"><b>3</b> Promouvoir en contrôleur de domaine</button>'}</div></div>
        <h3>Rôles et groupes de serveurs <span class="mut" style="font-weight:400">· ${nb} rôle(s) installé(s)</span></h3>
        <div class="tiles">${tile(s.adds, '🏢', 'AD DS', s.adds ? 'Domaine : <b>' + esc(d.ad.domain) + '</b> · ' + d.ad.users.length + ' utilisateur(s) · ' + d.ad.computers.length + ' poste(s)' : 'Contrôleur de domaine Active Directory')}
        ${tile(s.dhcp, '📡', 'DHCP', 'Attribution automatique des adresses IP')}
        ${tile(s.dns, '📖', 'DNS', 'Résolution de noms (zones A, CNAME)')}
        ${tile(s.web, '🌐', 'IIS', 'Serveur web (port 80)')}</div>`;
    }
    function localHtml() {
      return `<h2>Serveur local</h2><table class="cfg">
        <tr><td>Nom de l’ordinateur</td><td><b>${esc(d.name)}</b></td></tr>
        <tr><td>Domaine ou groupe de travail</td><td>${d.os.domain ? 'Domaine : <b>' + esc(d.os.domain) + '</b>' + (d.os.domainRole === 'dc' ? ' (contrôleur de domaine)' : '') : 'Groupe de travail : WORKGROUP'}</td></tr>
        <tr><td>Système d’exploitation</td><td>${esc(d.os.edition || 'Windows Server')}</td></tr>
        <tr><td>Adresse IPv4</td><td>${esc(d.ip || 'non configurée')}${d.ipMode === 'dhcp' ? ' (DHCP)' : ''}</td></tr>
        <tr><td>Serveur DNS préféré</td><td>${esc(d.dns || '—')}</td></tr>
        <tr><td>Pare-feu Windows</td><td>Non modélisé dans NETLAB</td></tr>
      </table><p class="mut">L’adresse IP se règle dans « Configuration IP ». Un contrôleur de domaine doit avoir une IPv4 fixe et se pointer lui-même comme serveur DNS.</p>`;
    }
    function roleNodeHtml(k) {
      if (k === 'adds') { const a = d.ad; return `<h2>🏢 AD DS — Services de domaine Active Directory</h2><div class="msg ok">Ce serveur est <b>contrôleur de domaine</b> de la forêt <b>${esc(a.domain)}</b> (NetBIOS : ${esc(a.netbios)}).</div>
        <table class="cfg"><tr><td>Domaine</td><td><b>${esc(a.domain)}</b></td></tr><tr><td>FQDN du contrôleur</td><td>${esc(dcFqdn(d))}</td></tr><tr><td>Utilisateurs</td><td>${a.users.length}</td></tr><tr><td>Ordinateurs joints</td><td>${a.computers.length}</td></tr></table>
        <div class="row" style="margin-top:10px"><button class="btn" data-app="aduc">Ouvrir « Utilisateurs et ordinateurs AD »</button></div>`; }
      const label = { dhcp: 'DHCP', dns: 'DNS', web: 'IIS' }[k];
      return `<h2>${label}</h2><p class="mut">Le rôle ${label} est installé. Ouvre sa console pour le configurer.</p><div class="row"><button class="btn" data-open="${k === 'web' ? 'browser' : k}">Ouvrir la console ${label}</button></div>`;
    }
    function addHtml(msg, promote) {
      const s = st();
      const roles = [['dhcp', 'Serveur DHCP', 'Attribue automatiquement les adresses IP aux clients.'], ['dns', 'Serveur DNS', 'Résolution de noms (zones, enregistrements A et CNAME).'], ['web', 'Serveur Web (IIS)', 'Héberge des sites web (port 80).'], ['adds', 'Services AD DS', 'Promeut ce serveur en contrôleur de domaine Active Directory.']];
      const has = k => s[k];
      if (promote) {
        return `<h2>Assistant Configuration des services de domaine Active Directory</h2>
          <div class="msg info">Nouvelle forêt : saisis le nom de domaine racine. Ce serveur deviendra le premier contrôleur de domaine et serveur DNS.</div>
          <div class="form"><label>Nom de domaine racine (FQDN)</label><input id="pDom" value="lab.local"><label>Nom NetBIOS</label><input id="pNb" value="LAB"><label>Mot de passe administrateur du domaine</label><input id="pPwd" type="text" value="Pa$$w0rd"><label>Mot de passe DSRM (restauration)</label><input id="pDsrm" type="text" value="Pa$$w0rd"></div>
          ${d.ip ? '' : '<div class="msg ko">⚠ Ce serveur n’a pas d’adresse IPv4. Configure une IP fixe dans « Configuration IP » avant de promouvoir (sinon le domaine ne sera pas résolu).</div>'}
          <div class="row" style="margin-top:12px"><button class="btn" id="pGo">Promouvoir ce serveur</button><button class="btn ghost" id="pCancel">Annuler</button></div>
          <p class="mut">Équivalent PowerShell : <code>Install-ADDSForest -DomainName lab.local -DomainNetbiosName LAB</code></p>`;
      }
      return `<h2>Ajouter des rôles et des fonctionnalités</h2><div class="msg info">Coche les rôles à installer sur <b>${esc(d.name)}</b>, puis « Installer ».</div>
        <table class="cfg"><tr><th></th><th>Rôle</th><th>Description</th><th>État</th></tr>${roles.map(([k, l, ds]) => `<tr><td><input type="checkbox" data-r="${k}" ${has(k) ? 'checked disabled' : ''}></td><td>${l}</td><td style="white-space:normal">${ds}</td><td>${has(k) ? '✔ Installé' : '—'}</td></tr>`).join('')}</table>
        <div class="row" style="margin-top:10px"><button class="btn" id="rInst">Installer les rôles cochés</button></div>${msg || ''}
        <p class="mut">Équivalent PowerShell : <code>Install-WindowsFeature DHCP,DNS,Web-Server,AD-Domain-Services -IncludeManagementTools</code></p>`;
    }

    function render(opts) {
      opts = opts || {};
      v.innerHTML = navHtml() + '<div class="smgr-body">' + (view === 'dash' ? dashHtml() : view === 'local' ? localHtml() : view === 'add' ? addHtml(opts.msg, opts.promote) : roleNodeHtml(view)) + '</div>';
      v.querySelector('.smgr-nav').onclick = e => { const b = e.target.closest('button[data-v]'); if (b) { view = b.dataset.v; render(); } };
      const bodyEl = v.querySelector('.smgr-body');
      bodyEl.onclick = e => {
        // On ne considère que les boutons DANS le corps du panneau : le conteneur shell « main »
        // porte lui-même data-app (ligne openApp), donc un closest() non borné le capterait et
        // rouvrirait l'app à chaque clic (ex. cocher un rôle) — c'était la cause du blocage.
        const go = e.target.closest('[data-go]'); if (go && bodyEl.contains(go)) { view = go.dataset.go; return render(); }
        const op = e.target.closest('[data-open]'); if (op && bodyEl.contains(op)) return openApp(d, op.dataset.open);
        const ap = e.target.closest('[data-app]'); if (ap && bodyEl.contains(ap)) return openApp(d, ap.dataset.app);
      };
      if (view === 'add' && !opts.promote) {
        $('#rInst', bodyEl).onclick = () => {
          const sel = $$('[data-r]:checked:not(:disabled)', bodyEl).map(x => x.dataset.r); if (!sel.length) return render({ msg: '<div class="msg ko">Coche au moins un rôle.</div>' });
          const adds = sel.includes('adds');
          for (const k of sel) { if (k === 'adds') continue; if (k === 'web') d.apps.web = { running: true, kind: 'iis' }; else { d.services[k].installed = true; if (k === 'dns') d.services.dns.on = true; } }
          changed(); w.drawSide();
          if (adds) return render({ promote: true });
          render({ msg: `<div class="msg ok">Installation réussie : ${sel.join(', ').toUpperCase()}.</div>` });
        };
      }
      if (view === 'add' && opts.promote) {
        $('#pCancel', bodyEl).onclick = () => render();
        $('#pGo', bodyEl).onclick = () => {
          promoteDC(d, { domain: $('#pDom', bodyEl).value.trim(), netbios: $('#pNb', bodyEl).value.trim(), adminPass: $('#pPwd', bodyEl).value, dsrm: $('#pDsrm', bodyEl).value });
          w.drawSide(); view = 'adds'; render();
          status('Contrôleur de domaine promu : ' + d.ad.domain);
        };
      }
    }
    render(); w.refreshApp = () => { if (w.app === 'srvmgr') render(); };
  }

  // ---------- Utilisateurs et ordinateurs Active Directory ----------
  function aduc(w, d) {
    const v = h('div', { class: 'pad' }); w.main.appendChild(v); const a = d.ad;
    const draw = msg => {
      v.innerHTML = `<h3>Utilisateurs et ordinateurs Active Directory — ${esc(a.domain)}</h3>
        <h3 style="margin-top:8px">Utilisateurs (${a.users.length})</h3>
        <table class="cfg"><tr><th>Ouverture de session</th><th>Nom complet</th><th>Type</th><th></th></tr>
        ${a.users.map((u, i) => `<tr><td>${esc(a.netbios)}\\${esc(u.sam)}</td><td>${esc(u.display || '')}</td><td>${u.admin ? 'Administrateur' : 'Utilisateur'}</td><td>${u.builtin ? '<span class="mut">intégré</span>' : `<button data-du="${i}">Supprimer</button>`}</td></tr>`).join('')}</table>
        <div class="form" style="margin-top:8px"><label>Identifiant (sAMAccountName)</label><input id="uSam" placeholder="jdupont"><label>Nom complet</label><input id="uName" placeholder="Jean Dupont"><label>Mot de passe</label><input id="uPwd" type="text" value="Pa$$w0rd"><label>Administrateur du domaine</label><input id="uAdm" type="checkbox"></div>
        <div class="row" style="margin-top:8px"><button class="btn" id="uAdd">Créer l’utilisateur</button></div>${msg || ''}
        <h3 style="margin-top:14px">Ordinateurs joints (${a.computers.length})</h3>
        <table class="cfg"><tr><th>Nom</th><th>Adresse IP</th></tr>${a.computers.length ? a.computers.map(c => `<tr><td>${esc(c.name)}</td><td>${esc(c.ip || '—')}</td></tr>`).join('') : '<tr><td colspan="2" class="mut">Aucun poste joint. Sur un PC : « Système (domaine) » → Joindre le domaine.</td></tr>'}</table>
        <p class="mut">Équivalent PowerShell : <code>New-ADUser -Name "Jean Dupont" -SamAccountName jdupont -AccountPassword … -Enabled $true</code></p>`;
      $('#uAdd', v).onclick = () => {
        const sam = $('#uSam', v).value.trim().toLowerCase().replace(/\s/g, ''); const name = $('#uName', v).value.trim();
        if (!sam) return draw('<div class="msg ko">Identifiant requis.</div>');
        if (a.users.some(u => u.sam.toLowerCase() === sam)) return draw('<div class="msg ko">Cet identifiant existe déjà.</div>');
        a.users.push({ sam, display: name || sam, pass: $('#uPwd', v).value, admin: $('#uAdm', v).checked });
        changed(); draw(`<div class="msg ok">Utilisateur ${esc(a.netbios)}\\${esc(sam)} créé.</div>`);
      };
      v.onclick = e => { const b = e.target.closest('[data-du]'); if (b) { a.users.splice(+b.dataset.du, 1); changed(); draw(); } };
    };
    draw();
  }

  // ---------- Système : appartenance au domaine (clients / serveurs membres) ----------
  function sysDom(w, d) {
    const v = h('div', { class: 'pad' }); w.main.appendChild(v);
    const draw = msg => {
      const joined = !!d.os.domain;
      v.innerHTML = `<h3>Système — Nom de l’ordinateur et domaine</h3>
        <table class="cfg"><tr><td>Nom de l’ordinateur</td><td><b>${esc(d.name)}</b></td></tr>
        <tr><td>Appartenance</td><td>${joined ? 'Domaine : <b>' + esc(d.os.domain) + '</b>' : 'Groupe de travail : <b>WORKGROUP</b>'}</td></tr>
        <tr><td>Serveur DNS</td><td>${esc(d.dns || '—')}</td></tr></table>
        ${joined ? `<div class="row" style="margin-top:12px"><button class="btn ghost" id="leave">Quitter le domaine</button></div>` :
          `<h3 style="margin-top:12px">Joindre un domaine</h3>
           <div class="form"><label>Domaine</label><input id="jDom" value="lab.local"><label>Compte autorisé</label><input id="jUser" value="Administrateur"><label>Mot de passe</label><input id="jPwd" type="text" value="Pa$$w0rd"></div>
           <div class="row" style="margin-top:10px"><button class="btn" id="join">Joindre le domaine</button></div>`}
        ${msg || ''}
        <p class="mut">Pour joindre un domaine, ce poste doit avoir une IP et pointer vers le <b>DNS du contrôleur de domaine</b> (règle-le dans « Configuration IP »). Équivalent : <code>Add-Computer -DomainName lab.local -Credential (Get-Credential)</code>.</p>`;
      if ($('#join', v)) $('#join', v).onclick = () => {
        const dom = $('#jDom', v).value.trim().toLowerCase(), user = $('#jUser', v).value.trim(), pwd = $('#jPwd', v).value;
        if (!d.ip) return draw('<div class="msg ko">Ce poste n’a pas d’adresse IP. Configure-la d’abord.</div>');
        if (!d.dns) return draw('<div class="msg ko">Aucun serveur DNS configuré sur ce poste. Indique l’IP du contrôleur de domaine comme DNS.</div>');
        const res = S.net.resolve(d.id, dom); play([res.trace || []]);
        const dc = findDC(dom);
        if (!res.ip || !dc) return draw(`<div class="msg ko">Impossible de contacter le domaine « ${esc(dom)} ». Vérifie que le contrôleur est allumé, relié, et que ce poste utilise son IP comme serveur DNS.</div>`);
        const acc = dc.ad.users.find(u => u.sam.toLowerCase() === user.toLowerCase() && u.admin);
        if (!acc || acc.pass !== pwd) return draw('<div class="msg ko">Identifiants invalides ou compte non autorisé à joindre des postes (il faut un administrateur du domaine).</div>');
        d.os.domain = dom; d.os.domainRole = 'member';
        if (!dc.ad.computers.some(c => c.name.toLowerCase() === d.name.toLowerCase())) dc.ad.computers.push({ name: d.name, ip: d.ip });
        adSetRecord(dc, (d.name + '.' + dom).toLowerCase(), d.ip);
        changed(); w.drawSide();
        draw(`<div class="msg ok">Bienvenue dans le domaine <b>${esc(dom)}</b> ! Redémarrage simulé effectué. Tu peux ouvrir une session avec un compte ${esc(dc.ad.netbios)}\\…</div>`);
      };
      if ($('#leave', v)) $('#leave', v).onclick = () => {
        const dc = findDC(d.os.domain); if (dc) { dc.ad.computers = dc.ad.computers.filter(c => c.name.toLowerCase() !== d.name.toLowerCase()); }
        d.os.domain = ''; d.os.domainRole = ''; changed(); w.drawSide(); draw('<div class="msg info">Ce poste a quitté le domaine (groupe de travail WORKGROUP).</div>');
      };
    };
    draw();
  }

  function buildPlc(w) {
    const d = w.dev; const main = h('div', { class: 'osmain' }); w.main = main; w.body.appendChild(main);
    const panel = h('div', { class: 'pad' });
    const iots = () => Object.values(S.net.devices).filter(x => x.type === 'iot');
    const draw = () => {
      const sensors = iots().filter(x => S.net.iotKindRole(x.iotKind) === 'sensor');
      const actuators = iots().filter(x => S.net.iotKindRole(x.iotKind) === 'actuator');
      const opt = list => list.map(x => `<option value="${x.id}">${esc(x.name)} [${esc(x.iotKind)}]</option>`).join('');
      const rules = (d.plcRules || []).map((r, i) => { const s = S.net.devices[r.src], dt = S.net.devices[r.dst], st = (d._otStatus || [])[i]; return `<tr><td>${esc((s || {}).name || '?')}</td><td>${esc(r.cmp)} ${r.val !== undefined && r.cmp !== 'on' && r.cmp !== 'off' ? esc(r.val) : ''}</td><td>${esc((dt || {}).name || '?')}</td><td>${st ? (st.ok ? (st.on ? '🟢 ON' : '⚪ OFF') : '🔴 injoignable') : ''}</td><td><button data-pr="${i}">✕</button></td></tr>`; }).join('');
      panel.innerHTML = `<h3>⚙️ Automate PLC — ${esc(d.name)} <small style="color:var(--mut)">Modbus TCP/502</small></h3>
        <table class="cfg"><tr><th>Entrée (capteur)</th><th>Condition</th><th>Sortie (actionneur)</th><th>État</th><th></th></tr>${rules || '<tr><td colspan="5" style="color:var(--mut)">Aucune logique</td></tr>'}</table>
        <div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px"><select id="pSrc">${opt(sensors)}</select>
          <select id="pCmp"><option value="on">est ON</option><option value="off">est OFF</option><option value=">">&gt;</option><option value="<">&lt;</option><option value=">=">&ge;</option></select>
          <input id="pVal" placeholder="seuil" style="max-width:70px">
          <select id="pDst">${opt(actuators)}</select>
          <button class="btn" id="pAdd">+ Logique</button></div>
        <p style="color:var(--mut);font-size:12px;margin-top:10px">La commande n'opère que si le PLC atteint l'équipement (même réseau/route) et que Modbus (502) y est actif : un lien coupé ou un pare-feu bloquant 502 interrompt la commande (sécurité OT).</p>`;
      panel.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => { d.plcRules.splice(+b.dataset.pr, 1); changed(); draw(); });
      const add = $('#pAdd', panel);
      if (add) add.onclick = () => { const src = $('#pSrc', panel).value, dst = $('#pDst', panel).value, cmp = $('#pCmp', panel).value, val = $('#pVal', panel).value.trim(); if (!src || !dst) return; d.plcRules = d.plcRules || []; d.plcRules.push({ src, cmp, val: val === '' ? undefined : +val, dst }); changed(); draw(); };
    };
    draw(); main.appendChild(panel); w.onRefresh = () => draw(); ipCfg(w, d);
  }
  function buildIot(w) {
    const d = w.dev; const main = h('div', { class: 'osmain' }); w.main = main; w.body.appendChild(main);
    const panel = h('div', { class: 'pad' });
    const role = S.net.iotKindRole(d.iotKind);
    const numeric = d.iotKind === 'thermometer' || d.iotKind === 'humidity';
    const draw = () => {
      const stateTxt = numeric ? (d.iotState + (d.iotKind === 'thermometer' ? ' °C' : ' %')) : (d.iotState ? 'ACTIVÉ' : 'DÉSACTIVÉ');
      panel.innerHTML = `<h3>🧩 Objet IoT — ${esc(d.name)} <small style="color:var(--mut)">(${esc(d.iotKind)} · ${role === 'sensor' ? 'capteur' : 'actionneur'})</small></h3>
        <div>${d._iotReg ? `<span class="msg ok">Enregistré auprès de ${esc((S.net.devices[d._iotReg] || {}).name || 'hub IoT')}</span>` : `<span class="msg ko">Non enregistré — configure l'IP et un serveur d'enregistrement IoT joignable.</span>`}</div>
        <h3 style="margin-top:14px">État : <span style="color:${(!numeric && d.iotState) ? '#53d77b' : 'var(--fg)'}">${esc(stateTxt)}</span></h3>
        ${role === 'sensor' ? (numeric
          ? `<div class="row"><input id="iotv" type="range" min="0" max="50" value="${Number(d.iotState) || 0}" style="flex:1"><span id="iotvl">${Number(d.iotState) || 0}</span></div>`
          : `<div class="row"><button class="btn" id="iottgl">${d.iotState ? 'Désactiver' : 'Activer'}</button></div>`)
          : `<p style="color:var(--mut);font-size:12px">Actionneur piloté par les règles du serveur d'enregistrement IoT (lecture seule).</p>`}`;
      if (role === 'sensor' && !numeric) { const b = $('#iottgl', panel); if (b) b.onclick = () => { d.iotState = !d.iotState; changed(); draw(); }; }
      if (role === 'sensor' && numeric) { const s = $('#iotv', panel); if (s) s.oninput = () => { $('#iotvl', panel).textContent = s.value; d.iotState = +s.value; changed(); }; }
    };
    draw(); main.appendChild(panel);
    w.onRefresh = () => draw();
    ipCfg(w, d);
  }
  function buildPhone(w) {
    const d = w.dev; const main = h('div', { class: 'osmain' }); w.main = main; w.body.appendChild(main);
    const voip = h('div', { class: 'pad' });
    const draw = (msg) => {
      voip.innerHTML = `<h3>📞 Téléphone IP — ${esc(d.name)}</h3>
        <div>${d._ext ? `<span class="msg ok">Enregistré auprès de ${esc((S.net.devices[d._cme] || {}).name || 'CME')} — poste <b>${esc(d._ext)}</b></span>` : `<span class="msg ko">Non enregistré — configure l'adresse IP ci-dessous et un CME joignable (routeur avec <code>telephony-service</code> + <code>ephone-dn</code>).</span>`}</div>
        <h3 style="margin-top:14px">Numéroter</h3>
        <div class="row"><input id="phnum" placeholder="poste (ex. 1001)" style="max-width:160px" ${d._ext ? '' : 'disabled'}><button class="btn" id="phcall" ${d._ext ? '' : 'disabled'}>Appeler</button></div>
        <div id="phres" style="margin-top:10px">${msg || ''}</div>`;
      const cb = $('#phcall', voip);
      if (cb) cb.onclick = () => { const n = $('#phnum', voip).value.trim(); if (!n) return; const r = S.net.voipCall(d.id, n); draw(r.status === 'connected' ? `<span class="msg ok">📞 En communication avec <b>${esc(r.peer)}</b> (poste ${esc(r.ext)})</span>` : `<span class="msg ko">${r.status === 'busy' ? 'Occupé' : 'Échec'} : ${esc(r.msg || 'injoignable')}</span>`); };
    };
    draw(); main.appendChild(voip);
    w.onRefresh = () => draw();
    ipCfg(w, d);
  }
  function netSvcPanel(w, d) {
    d.services = d.services || {};
    d.services.ftp = d.services.ftp || { on: false };
    d.services.tftp = d.services.tftp || { on: false };
    const frame = h('div', { class: 'pad' });
    const draw = () => {
      frame.innerHTML = `<h3>Services de fichiers — ${esc(d.name)}</h3>
        <p style="color:var(--mut);font-size:12px">Active un service pour que ce serveur réponde sur son port et accepte les transferts depuis les équipements du réseau.</p>
        <div class="row"><label class="chk"><input type="checkbox" id="sFtp" ${d.services.ftp.on ? 'checked' : ''}> Serveur <b>FTP</b> (port 21)</label></div>
        <div class="row" style="margin-top:8px"><label class="chk"><input type="checkbox" id="sTftp" ${d.services.tftp.on ? 'checked' : ''}> Serveur <b>TFTP</b> (port 69)</label></div>
        <p style="color:var(--mut);font-size:12px;margin-top:12px">Adresse du serveur : <code>${esc(d.ip || 'non configurée')}</code>. Depuis un routeur : <code>copy running-config tftp: ${esc(d.ip || '…')}</code>.</p>
        <h3 style="margin-top:16px">Enregistrement IoT</h3>
        <div class="row"><label class="chk"><input type="checkbox" id="sIot" ${d.iotHub ? 'checked' : ''}> Serveur d'enregistrement IoT</label></div>
        ${d.iotHub ? iotRulesHtml() : '<p style="color:var(--mut);font-size:12px">Active le hub pour que les objets IoT joignables s\'enregistrent et pour définir des règles.</p>'}`;
      $('#sFtp', frame).onchange = e => { d.services.ftp.on = e.target.checked; changed(); };
      $('#sTftp', frame).onchange = e => { d.services.tftp.on = e.target.checked; changed(); };
      $('#sIot', frame).onchange = e => { d.iotHub = e.target.checked; changed(); draw(); };
      if (d.iotHub) wireIot();
    };
    const iots = () => Object.values(S.net.devices).filter(x => x.type === 'iot');
    function iotRulesHtml() {
      const sensors = iots().filter(x => S.net.iotKindRole(x.iotKind) === 'sensor');
      const actuators = iots().filter(x => S.net.iotKindRole(x.iotKind) === 'actuator');
      const reg = d._iotReg || [];
      const opt = (list, sel) => list.map(x => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
      const rules = (d.iotRules || []).map((r, i) => `<tr><td>${esc((S.net.devices[r.src] || {}).name || '?')}</td><td>${esc(r.cmp)} ${r.val !== undefined && r.cmp !== 'on' && r.cmp !== 'off' ? esc(r.val) : ''}</td><td>${esc((S.net.devices[r.dst] || {}).name || '?')}</td><td><button data-dr="${i}">✕</button></td></tr>`).join('');
      return `<p style="color:var(--mut);font-size:12px">Objets enregistrés : ${reg.length} / ${iots().length}.</p>
        <table class="cfg"><tr><th>Capteur</th><th>Condition</th><th>→ Actionneur suit</th><th></th></tr>${rules || '<tr><td colspan="4" style="color:var(--mut)">Aucune règle</td></tr>'}</table>
        <div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px"><select id="rSrc">${opt(sensors)}</select>
          <select id="rCmp"><option value="on">est ON</option><option value="off">est OFF</option><option value=">">&gt;</option><option value="<">&lt;</option><option value=">=">&ge;</option></select>
          <input id="rVal" placeholder="valeur" style="max-width:80px">
          <select id="rDst">${opt(actuators)}</select>
          <button class="btn" id="rAdd">+ Règle</button></div>`;
    }
    function wireIot() {
      frame.querySelectorAll('[data-dr]').forEach(b => b.onclick = () => { d.iotRules.splice(+b.dataset.dr, 1); changed(); draw(); });
      const add = $('#rAdd', frame);
      if (add) add.onclick = () => { const src = $('#rSrc', frame).value, dst = $('#rDst', frame).value, cmp = $('#rCmp', frame).value, val = $('#rVal', frame).value.trim(); if (!src || !dst) return; d.iotRules = d.iotRules || []; d.iotRules.push({ src, cmp, val: val === '' ? undefined : +val, dst }); changed(); draw(); };
    }
    draw(); w.main.appendChild(frame);
  }
  function dhcpConsole(w, d) {
    const D = d.services.dhcp;
    const frame = h('div', { class: 'mmc' });
    const head = h('div', { class: 'mmc-head' }); head.innerHTML = `<span class="mmc-ic">📡</span> Gestionnaire DHCP <span class="mmc-sub">— ${esc(d.name)}</span>`;
    const tree = h('div', { class: 'mmc-tree' });
    const v = h('div', { class: 'pad mmc-main' });
    const split = h('div', { class: 'mmc-split' }); split.append(tree, v); frame.append(head, split);
    const draw = msg => {
      tree.innerHTML = `<div class="mmc-node root">🖳 ${esc(d.name)} [${esc(d.ip || '…')}]</div><div class="mmc-node l1">▾ IPv4</div>${D.pools.map(p => `<div class="mmc-node l2">📁 Étendue [${esc(p.name)}]</div>`).join('')}<div class="mmc-node l2 mut">📄 Baux d’adresses</div>`;
      const leases = Object.values(d.dhcpBindings || {});
      v.innerHTML = `<h3>Service DHCP — ${esc(d.name)}</h3><div class="row"><label class="chk"><input type="checkbox" id="dOn" ${D.on ? 'checked' : ''}> Service démarré</label></div>
        <h3 style="margin-top:12px">Étendues (pools)</h3><table class="cfg"><tr><th>Nom</th><th>Passerelle par défaut</th><th>Serveur DNS</th><th>Adresse de début</th><th>Masque</th><th>Nb max</th><th></th></tr>
        ${D.pools.map((p, i) => `<tr data-i="${i}"><td><input data-f="name" value="${esc(p.name)}"></td><td><input data-f="gw" value="${esc(p.gw)}"></td><td><input data-f="dns" value="${esc(p.dns)}"></td><td><input data-f="start" value="${esc(p.start)}"></td><td><input data-f="mask" value="${esc(p.mask)}"></td><td><input data-f="max" value="${esc(p.max)}"></td><td><button data-a="del">✕</button></td></tr>`).join('')}</table>
        <div class="row" style="margin-top:8px"><button class="btn" id="dSave">Enregistrer</button><button class="btn ghost" id="dAdd">+ Nouvelle étendue</button></div>${msg || ''}
        <h3 style="margin-top:14px">Baux actifs</h3><table class="cfg"><tr><th>Adresse IP</th><th>Adresse MAC</th></tr>${leases.map(b => `<tr><td>${b.ip}</td><td>${b.mac}</td></tr>`).join('') || '<tr><td colspan="2" style="color:var(--mut)">Aucun bail</td></tr>'}</table>
        <p style="color:var(--mut);font-size:12px">Pour servir d’autres réseaux (VLAN), crée une étendue par réseau et configure <code>ip helper-address ${esc(d.ip || 'IP-du-serveur')}</code> sur l’interface du routeur côté clients.</p>`;
      $('#dOn', v).onchange = e => { D.on = e.target.checked; changed(); };
      const read = () => $$('tr[data-i]', v).forEach(tr => { const p = D.pools[+tr.dataset.i]; $$('[data-f]', tr).forEach(x => p[x.dataset.f] = x.dataset.f === 'max' ? +x.value || 1 : x.value.trim()); });
      $('#dSave', v).onclick = () => { read(); const bad = D.pools.find(p => !NL.validIP(p.start) || !NL.validMask(p.mask)); if (bad) return draw('<div class="msg ko">Adresse de début ou masque invalide dans « ' + esc(bad.name) + ' ».</div>'); changed(); draw('<div class="msg ok">Étendues enregistrées.</div>'); };
      $('#dAdd', v).onclick = () => { read(); D.pools.push({ name: 'pool' + (D.pools.length + 1), gw: '0.0.0.0', dns: '0.0.0.0', start: '192.168.' + (D.pools.length + 1) + '.100', mask: '255.255.255.0', max: 50 }); draw(); };
      v.onclick = e => { const b = e.target.closest('[data-a=del]'); if (b) { read(); D.pools.splice(+b.closest('tr').dataset.i, 1); draw(); } };
    };
    draw(); w.main.appendChild(frame);
  }
  function dnsConsole(w, d) {
    const D = d.services.dns;
    const frame = h('div', { class: 'mmc' });
    const head = h('div', { class: 'mmc-head' }); head.innerHTML = `<span class="mmc-ic">📖</span> Gestionnaire DNS <span class="mmc-sub">— ${esc(d.name)}</span>`;
    const tree = h('div', { class: 'mmc-tree' });
    const v = h('div', { class: 'pad mmc-main' });
    const split = h('div', { class: 'mmc-split' }); split.append(tree, v); frame.append(head, split);
    const draw = msg => {
      const zones = [...new Set(D.records.map(r => (r.name || '').split('.').slice(-2).join('.')).filter(z => z.includes('.')))];
      tree.innerHTML = `<div class="mmc-node root">🖳 ${esc(d.name)}</div><div class="mmc-node l1">▾ Zones de recherche directe</div>${zones.length ? zones.map(z => `<div class="mmc-node l2">🌐 ${esc(z)}</div>`).join('') : '<div class="mmc-node l2 mut">(aucune zone)</div>'}<div class="mmc-node l1 mut">▸ Zones de recherche inversée</div>`;
      v.innerHTML = `<h3>Serveur DNS — ${esc(d.name)}</h3><div class="row"><label class="chk"><input type="checkbox" id="nOn" ${D.on ? 'checked' : ''}> Service démarré</label></div>
        <h3 style="margin-top:12px">Enregistrements</h3><table class="cfg"><tr><th>Nom (FQDN)</th><th>Type</th><th>Valeur</th><th></th></tr>${D.records.map((r, i) => `<tr><td>${esc(r.name)}</td><td>${r.type || 'A'}</td><td>${esc(r.ip)}</td><td><button data-del="${i}">✕</button></td></tr>`).join('')}
        <tr><td><input id="nName" placeholder="glpi.lab.local"></td><td><select id="nType"><option>A</option><option>CNAME</option></select></td><td><input id="nVal" placeholder="192.168.1.10 ou nom cible"></td><td><button class="btn" id="nAdd">Ajouter</button></td></tr></table>${msg || ''}
        <p style="color:var(--mut);font-size:12px">Les clients doivent avoir ${esc(d.ip || 'l’IP de ce serveur')} comme serveur DNS. Test : <code>nslookup glpi.lab.local</code> puis <code>http://glpi.lab.local/glpi</code>.</p>`;
      $('#nOn', v).onchange = e => { D.on = e.target.checked; changed(); };
      $('#nAdd', v).onclick = () => { const n = $('#nName', v).value.trim(), t = $('#nType', v).value, val = $('#nVal', v).value.trim(); if (!n || !val) return draw('<div class="msg ko">Nom et valeur requis.</div>'); if (t === 'A' && !NL.validIP(val)) return draw('<div class="msg ko">Un enregistrement A doit pointer vers une adresse IPv4.</div>'); D.records.push({ name: n, type: t, ip: val }); changed(); draw(); };
      v.onclick = e => { const b = e.target.closest('[data-del]'); if (b) { D.records.splice(+b.dataset.del, 1); changed(); draw(); } };
    };
    draw(); w.main.appendChild(frame);
  }

  // ---------- Explorateur de fichiers (Windows) ----------
  function explorer(w, d) {
    const v = h('div', { class: 'explorer' }); w.main.appendChild(v);
    const user = d.os.user || 'Administrateur';
    const sep = '\\';
    const base = 'C:\\Users\\' + user;
    let cwd = base;
    const quick = [['Bureau', base + '\\Bureau'], ['Documents', base + '\\Documents'], ['Téléchargements', base + '\\Téléchargements'], ['Ce PC', 'C:\\'], ['Windows (C:)', 'C:\\'], ['Program Files', 'C:\\Program Files'], ['Utilisateurs', 'C:\\Users']];
    const baseDirs = { 'C:\\': ['Program Files', 'Program Files (x86)', 'Users', 'Windows'], ['C:\\Users']: ['Administrateur', 'Utilisateur', 'Public'], [base]: ['Bureau', 'Documents', 'Téléchargements', 'Images', 'Musique'], 'C:\\Windows': ['System32', 'Temp'], 'C:\\Program Files': ['Internet Explorer', 'Windows NT'] };
    const children = path => {
      const dirs = new Set(baseDirs[path] || []); const files = [];
      const pfx = path.endsWith('\\') ? path : path + '\\';
      for (const k of Object.keys(d.fs)) { if (k.startsWith(pfx)) { const rest = k.slice(pfx.length); const parts = rest.split('\\'); if (parts.length === 1) files.push(parts[0]); else dirs.add(parts[0]); } }
      return { dirs: [...dirs].sort(), files: files.sort() };
    };
    const draw = () => {
      const { dirs, files } = children(cwd);
      v.innerHTML = `<div class="exp-bar"><button data-up title="Dossier parent">↑</button><div class="exp-path">${esc(cwd)}</div><button class="btn" data-nf>+ Fichier texte</button></div>
        <div class="exp-wrap"><div class="exp-nav">${quick.map(([l, p]) => `<button data-go="${esc(p)}" class="${p === cwd ? 'on' : ''}">${/Ce PC|Windows \(C/.test(l) ? '💻' : /Bureau/.test(l) ? '🖥️' : /Documents/.test(l) ? '📄' : /charg/.test(l) ? '⬇️' : '📁'} ${esc(l)}</button>`).join('')}</div>
        <div class="exp-main">${dirs.length + files.length === 0 ? '<div class="exp-empty">Ce dossier est vide.</div>' : ''}${dirs.map(n => `<button class="exp-item" data-dir="${esc(n)}"><span class="ei">📁</span>${esc(n)}</button>`).join('')}${files.map(n => `<button class="exp-item" data-file="${esc(n)}"><span class="ei">📄</span>${esc(n)}</button>`).join('')}</div></div>`;
      $('[data-up]', v).onclick = () => { if (cwd === 'C:\\') return; const p = cwd.replace(/\\[^\\]+$/, ''); cwd = p.includes('\\') ? p : 'C:\\'; draw(); };
      $('[data-nf]', v).onclick = async () => { const n = await uiPrompt('Nom du nouveau fichier :', 'nouveau.txt'); if (!n) return; const txt = await uiPrompt('Contenu :', ''); d.fs[(cwd.endsWith('\\') ? cwd : cwd + '\\') + n] = (txt || '') + '\n'; changed(); draw(); };
      v.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { cwd = b.dataset.go; draw(); });
      v.querySelectorAll('[data-dir]').forEach(b => b.onclick = () => { cwd = (cwd.endsWith('\\') ? cwd : cwd + '\\') + b.dataset.dir; draw(); });
      v.querySelectorAll('[data-file]').forEach(b => b.onclick = () => { const path = (cwd.endsWith('\\') ? cwd : cwd + '\\') + b.dataset.file; const content = d.fs[path] || ''; modal(b.dataset.file, `<pre style="white-space:pre-wrap;font-family:var(--mono,monospace);font-size:13px;max-height:60vh;overflow:auto">${esc(content) || '<span style=\"color:var(--mut)\">(fichier vide)</span>'}</pre>`); });
    };
    draw();
  }

  // ---------- Paramètres (Windows) ----------
  function settings(w, d) {
    const v = h('div', { class: 'pad settingsview' }); w.main.appendChild(v);
    const o = NLOS.OS[d.os.id];
    const draw = () => {
      v.innerHTML = `<h2>Paramètres</h2>
        <div class="set-sec"><h3>💻 Système</h3><table class="cfg"><tr><td>Nom de l’appareil</td><td><b>${esc(d.name)}</b></td></tr><tr><td>Édition</td><td>${esc(d.os.edition || o.name)}</td></tr><tr><td>Processeur</td><td>Processeur virtuel NETLAB (2 cœurs)</td></tr><tr><td>Mémoire</td><td>${o.kind === 'server' ? '8,0' : '4,0'} Go</td></tr></table><div class="row" style="margin-top:8px"><button class="btn" data-a="rename">Renommer ce PC</button></div></div>
        <div class="set-sec"><h3>🌐 Réseau et Internet</h3><table class="cfg"><tr><td>État</td><td>${S.net.portUp(d.id,d.portOrder[0]) ? (d.ip?'Connecté au réseau local':'Lien actif · sans adresse IP') : 'Câble déconnecté ou lien inactif'}</td></tr><tr><td>Adresse IPv4</td><td>${esc(d.ip || '—')}</td></tr><tr><td>Serveur DNS</td><td>${esc(d.dns || '—')}</td></tr></table><div class="row" style="margin-top:8px"><button class="btn" data-open="ipcfg">Ouvrir la configuration IP</button></div></div>
        <div class="set-sec"><h3>👤 Comptes</h3><table class="cfg"><tr><td>Session</td><td>${esc(d.os.user)}</td></tr><tr><td>Appartenance</td><td>${d.os.domain ? 'Domaine : <b>' + esc(d.os.domain) + '</b>' : 'Groupe de travail : WORKGROUP'}</td></tr></table>${o.family === 'win' && !d.ad ? '<div class="row" style="margin-top:8px"><button class="btn" data-open="sysdom">Accéder au compte professionnel (domaine)</button></div>' : ''}</div>
        <div class="set-sec"><h3>ℹ️ À propos</h3><p class="mut">${esc(o.name)} — système simulé NETLAB. Aucune ISO ni machine virtuelle réelle ; l’ensemble est une réplique pédagogique.</p></div>`;
      const r = $('[data-a=rename]', v); if (r) r.onclick = async () => { const n = await uiPrompt('Nouveau nom de l’appareil :', d.name); if (n && n.trim()) { d.name = n.trim(); changed(); if (w.title) w.title.textContent = d.name; draw(); } };
      v.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openApp(d, b.dataset.open));
    };
    draw();
  }

  const WIN_STORE = [['web', 'Apache HTTP Server 2.4 (XAMPP)', 'Serveur web — port 80', { kind: 'apache' }], ['php', 'PHP 8.3', 'Interpréteur PHP (module Apache)'], ['mysql', 'MySQL Server 8.0', 'Base de données — console « mysql -u root -p »', { kind: 'mysql' }], ['phpmyadmin', 'phpMyAdmin 5.2', 'Administration web de MySQL — http://IP/phpmyadmin', null, ['web', 'php', 'mysql']], ['glpi', 'GLPI 10.0', 'Gestion de parc & helpdesk — http://IP/glpi', null, ['web', 'php', 'mysql']], ['wireshark', 'Wireshark 4.4', 'Analyseur de protocoles réseau'], ['putty', 'PuTTY 0.81', 'Client SSH / Telnet'], ['nmap', 'Nmap 7.95', 'Scanner de ports (commande nmap)'], ['ssh', 'Serveur OpenSSH', 'Accès SSH entrant (port 22)']];
  const LX_STORE = [['apache2', 'web'], ['nginx', 'web'], ['php', 'php'], ['mariadb-server', 'mysql'], ['mysql-server', 'mysql'], ['phpmyadmin', 'phpmyadmin'], ['glpi', 'glpi'], ['openssh-server', 'ssh'], ['isc-dhcp-server', '@dhcp'], ['bind9', '@dns'], ['wireshark', 'wireshark'], ['tcpdump', 'tcpdump'], ['nmap', 'nmap'], ['net-tools', 'nettools'], ['traceroute', 'traceroute'], ['dnsutils', 'dnsutils'], ['curl', 'curl']];
  function store(w, d) {
    const v = h('div', { class: 'pad' }); const win = NLOS.OS[d.os.id].family === 'win';
    const draw = msg => {
      if (win) {
        v.innerHTML = `<h3>Centre logiciel</h3><p style="color:var(--mut)">Logiciels d’administration prêts à l’emploi — rien à télécharger.</p><table class="cfg"><tr><th>Logiciel</th><th>Description</th><th></th></tr>${WIN_STORE.map(([k, n, ds, , needs]) => `<tr><td><b>${n}</b></td><td style="white-space:normal">${ds}${needs ? `<br><small style="color:var(--mut)">Prérequis : ${needs.map(x => ({ web: 'serveur web', php: 'PHP', mysql: 'MySQL' })[x]).join(', ')}</small>` : ''}</td><td>${d.apps[k] ? `<button data-u="${k}">Désinstaller</button>` : `<button class="btn" data-i="${k}">Installer</button>`}</td></tr>`).join('')}</table>${msg || ''}`;
      } else {
        v.innerHTML = `<h3>Logithèque (apt)</h3><p style="color:var(--mut)">Chaque bouton exécute la commande simulée dans un terminal root. Tu peux aussi taper ces commandes toi-même dans le Terminal.</p><table class="cfg"><tr><th>Paquet</th><th>Commande</th><th></th></tr>${LX_STORE.map(([p, k]) => { const inst = k[0] === '@' ? (d.services && d.services[k.slice(1)].installed) : !!d.apps[k]; return `<tr><td><b>${p}</b></td><td><code>sudo apt install ${p}</code></td><td>${inst ? `<button data-ur="${p}">Supprimer</button>` : `<button class="btn" data-ir="${p}">Installer</button>`}</td></tr>`; }).join('')}</table>${msg || ''}`;
      }
    };
    v.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.i) {
        const it = WIN_STORE.find(x => x[0] === b.dataset.i);
        if (it[4]) { const miss = it[4].filter(x => !d.apps[x]); if (miss.length) return draw(`<div class="msg ko">${it[1]} nécessite d’abord : ${miss.map(x => ({ web: 'un serveur web', php: 'PHP', mysql: 'MySQL' })[x]).join(', ')}.</div>`); }
        d.apps[it[0]] = Object.assign({ running: true }, it[3] || {});
        if (it[0] === 'mysql') NLApps.mysqlEnsure(d);
        changed(); w.drawSide(); draw(`<div class="msg ok">${it[1]} installé.${it[0] === 'mysql' ? ' Compte root sans mot de passe : sécurise-le (<code>ALTER USER \'root\'@\'localhost\' IDENTIFIED BY \'...\';</code>).' : ''}${it[0] === 'glpi' ? ' Ouvre http://' + esc(d.ip || 'IP') + '/glpi dans un navigateur.' : ''}</div>`);
      }
      if (b.dataset.u) { delete d.apps[b.dataset.u]; changed(); w.drawSide(); draw(); }
      if (b.dataset.ir || b.dataset.ur) {
        const sh = new NLOS.LinuxShell(S.net, d, 'root');
        const r = sh.apt([b.dataset.ir ? 'install' : 'remove', b.dataset.ir || b.dataset.ur], true);
        changed(); w.drawSide(); draw(`<pre class="equiv"># apt ${b.dataset.ir ? 'install' : 'remove'} ${esc(b.dataset.ir || b.dataset.ur)}\n${esc(r.out)}</pre>`);
      }
    };
    draw(); w.main.appendChild(v);
  }

  function putty(w, d) {
    const v = h('div', { class: 'pad' });
    v.innerHTML = `<h3>PuTTY Configuration</h3><div class="form"><label>Host Name (or IP address)</label><input id="pH" placeholder="192.168.1.1"><label>Port</label><input id="pP" value="22"><label>Connection type</label><select id="pT"><option value="22">SSH</option><option value="23">Telnet</option></select><label>Login (SSH)</label><input id="pU" value="admin"></div><div class="row" style="margin-top:10px"><button class="btn" id="pGo">Open</button></div><div id="pTerm" style="height:300px;margin-top:10px"></div>`;
    w.main.appendChild(v);
    $('#pT', v).onchange = e => $('#pP', v).value = e.target.value;
    $('#pGo', v).onclick = () => {
      const ip = $('#pH', v).value.trim(); const port = +$('#pP', v).value; const user = $('#pU', v).value.trim();
      if (!NL.validIP(ip)) { alert('Adresse IP invalide'); return; }
      const sess = new NLOS.RemoteSession(S.net, d, ip, port, user);
      const shell = { await: null, welcome: () => '', prompt: () => sess.cli ? sess.cli.prompt() : sess.shell ? sess.shell.prompt() : '', exec: l => { if (shell.dead) return { out: '[Session fermée — clique à nouveau sur Open]' }; const r = sess.input(l); const fin = x => { if (x.done) shell.dead = true; return x; }; return r && r.then ? r.then(fin) : fin(r); }, complete: l => l };
      const r = sess.start(); const box = $('#pTerm', v); box.innerHTML = '';
      const key = 'putty:' + d.id + ':' + Date.now();
      const t = terminal(key, shell, 'wincmd', { self: w, dev: d }); t.el.style.height = '100%'; box.appendChild(t.el);
      t.write(`login as: ${user}`); if (r.out) t.write(r.out); if (r.traces) play(r.traces);
      if (r.done) shell.dead = true;
      t.focus();
    };
  }

  // ---- Wireshark-like capture viewer
  function wireshark(dev) {
    const el = h('div', { class: 'ws' });
    el.innerHTML = `<div class="wsbar"><span>🦈</span><input placeholder="Filtre d’affichage… ex : icmp, arp, dhcp, dns, tcp, ip.addr==192.168.1.1, vlan" ><button data-w="clear">Effacer</button><span class="cnt"></span></div><div class="wslist"><table><thead><tr><th>N°</th><th>Temps</th><th>Source</th><th>Destination</th><th>Protocole</th><th>Lg</th><th>Info</th></tr></thead><tbody></tbody></table></div><div class="wsdet">Sélectionne un paquet pour voir son détail (Ethernet, 802.1Q, ARP, IP, ICMP, UDP, DHCP…).</div>`;
    const inp = $('input', el), tb = $('tbody', el), det = $('.wsdet', el), cnt = $('.cnt', el);
    let from = 0; let selIdx = -1; let last = -1; let lastFilter = null;
    const proto = r => r.kind === 'other' ? 'ETH' : r.kind.toUpperCase();
    const srcOf = r => r.frame.type === 'arp' ? r.frame.src : (r.frame.payload.src || '0.0.0.0');
    const dstOf = r => r.frame.type === 'arp' ? (r.frame.dst === NL.BCAST ? 'Broadcast' : r.frame.dst) : r.frame.payload.dst;
    const match = (r, f) => {
      if (!f) return true; f = f.trim().toLowerCase();
      return f.split(/\s*(?:\|\||or)\s*/).some(part => part.split(/\s*(?:&&|and)\s*/).every(t => {
        let m;
        if ((m = t.match(/^!(.+)$/)) || (m = t.match(/^not\s+(.+)$/))) return !match(r, m[1]);
        if ((m = t.match(/^ip\.(src|dst|addr)\s*==\s*([\d.]+)$/))) { if (r.frame.type !== 'ip') return false; const p = r.frame.payload; return m[1] === 'src' ? p.src === m[2] : m[1] === 'dst' ? p.dst === m[2] : p.src === m[2] || p.dst === m[2]; }
        if ((m = t.match(/^eth\.addr\s*==\s*(.+)$/))) return r.frame.src === m[1] || r.frame.dst === m[1];
        if ((m = t.match(/^vlan(?:\.id\s*==\s*(\d+))?$/))) return r.frame.tag != null && (!m[1] || r.frame.tag === +m[1]);
        if ((m = t.match(/^(?:tcp|udp)\.port\s*==\s*(\d+)$/))) return r.frame.type === 'ip' && (r.frame.payload.sport === +m[1] || r.frame.payload.dport === +m[1]);
        if (t === 'ip') return r.frame.type === 'ip';
        if (t === 'udp') return r.frame.type === 'ip' && r.frame.payload.proto === 'udp';
        if (t === 'bootp') return r.kind === 'dhcp';
        return r.kind === t;
      }));
    };
    const valid = f => { try { return !f || /^[\w.=!&|\s\d:-]+$/.test(f); } catch (e) { return false; } };
    const rows = () => S.net.captures.slice(from).map((r, i) => ({ r, n: from + i + 1 })).filter(x => !dev || x.r.from === dev.id || x.r.to === dev.id);
    const refresh = () => {
      const f = inp.value; const caps = S.net.captures;
      if (caps.length === last && f === lastFilter) return; last = caps.length; lastFilter = f;
      inp.className = !f ? '' : valid(f) ? 'okf' : 'badf';
      const list = rows().filter(x => match(x.r, f)).slice(-600);
      tb.innerHTML = list.map(({ r, n }) => `<tr class="${r.kind} ${n === selIdx ? 'sel' : ''}" data-n="${n}"><td>${n}</td><td>${(n * 0.000731).toFixed(6)}</td><td>${esc(srcOf(r))}</td><td>${esc(dstOf(r))}</td><td>${proto(r)}${r.frame.tag != null ? ' (802.1Q)' : ''}</td><td>${r.frame.type === 'arp' ? 42 : 74 + (r.kind === 'dhcp' ? 270 : 0)}</td><td>${esc(r.info)}</td></tr>`).join('');
      cnt.textContent = `${list.length} paquet(s)` + (dev ? ` · interface de ${dev.name}` : ' · tous les liens');
      const wl = $('.wslist', el); wl.scrollTop = wl.scrollHeight;
    };
    inp.addEventListener('input', () => refresh());
    $('[data-w=clear]', el).onclick = () => { from = S.net.captures.length; last = -1; det.textContent = ''; refresh(); };
    tb.addEventListener('click', e => {
      const tr = e.target.closest('tr'); if (!tr) return; selIdx = +tr.dataset.n; $$('tr', tb).forEach(x => x.classList.toggle('sel', x === tr));
      const r = S.net.captures[selIdx - 1]; if (!r) return; const f = r.frame;
      const A = S.net.devices[r.from], B = S.net.devices[r.to];
      let t = `Frame ${selIdx}: capturée sur le lien ${A ? A.name : '?'} (${r.fromPort}) → ${B ? B.name : '?'} (${r.toPort})\nEthernet II, Src: ${f.src}, Dst: ${f.dst === NL.BCAST ? 'Broadcast (ff:ff:ff:ff:ff:ff)' : f.dst}\n    Type: ${f.type === 'arp' ? 'ARP (0x0806)' : 'IPv4 (0x0800)'}\n`;
      if (f.tag != null) t += `802.1Q Virtual LAN, PRI: 0, DEI: 0, ID: ${f.tag}\n`;
      if (f.type === 'arp') { const a = f.payload; t += `Address Resolution Protocol (${a.op === 'req' ? 'request' : 'reply'})\n    Opcode: ${a.op === 'req' ? 'request (1)' : 'reply (2)'}\n    Sender MAC address: ${a.sha}\n    Sender IP address: ${a.spa}\n    Target MAC address: ${a.tha || '00:00:00:00:00:00'}\n    Target IP address: ${a.tpa}`; }
      else {
        const p = f.payload; t += `Internet Protocol Version 4, Src: ${p.src}, Dst: ${p.dst}\n    Time to Live: ${p.ttl}\n    Protocol: ${p.proto.toUpperCase()} (${{ icmp: 1, tcp: 6, udp: 17 }[p.proto]})\n`;
        if (p.proto === 'icmp') t += `Internet Control Message Protocol\n    Type: ${{ echo: '8 (Echo (ping) request)', reply: '0 (Echo (ping) reply)', ttl: '11 (Time-to-live exceeded)', unreach: '3 (Destination unreachable)' }[p.icmp.type]}\n    Identifier: 0x${(p.icmp.id % 65536).toString(16).padStart(4, '0')}\n    Sequence Number: ${p.icmp.seq}`;
        if (p.proto === 'udp' || p.proto === 'tcp') t += `${p.proto === 'udp' ? 'User Datagram Protocol' : 'Transmission Control Protocol'}, Src Port: ${p.sport}, Dst Port: ${p.dport}\n`;
        if (r.kind === 'dhcp') { const x = p.data; t += `Dynamic Host Configuration Protocol (${x.op})\n    Message type: ${x.op === 'discover' || x.op === 'request' ? 'Boot Request (1)' : 'Boot Reply (2)'}\n    Transaction ID: 0x${(x.xid >>> 0).toString(16)}\n    Client MAC address: ${x.chaddr}\n    Your (client) IP address: ${x.yiaddr || '0.0.0.0'}\n    Relay agent IP address: ${x.giaddr || '0.0.0.0'}\n` + (x.mask ? `    Option: (1) Subnet Mask (${x.mask})\n    Option: (3) Router (${x.gw || '-'})\n    Option: (6) Domain Name Server (${x.dns || '-'})\n    Option: (54) DHCP Server Identifier (${x.sid})` : ''); }
        if (r.kind === 'dns') { const x = p.data; t += `Domain Name System (${x.op === 'query' ? 'query' : 'response'})\n    Queries: ${x.name}: type A, class IN` + (x.op === 'answer' ? `\n    Answers: ${x.ip ? x.name + ': type A, class IN, addr ' + x.ip : 'No such name (NXDOMAIN)'}` : ''); }
        if (p.proto === 'tcp') t += `    Flags: ${p.data.op}`;
      }
      det.textContent = t;
    });
    return { el, refresh };
  }

  // ------------------------------------------------------------------ modal, help, files
  function modal(title, html) { $('#mTitle').textContent = title; $('#mBody').innerHTML = html; $('#modal').classList.remove('hidden'); }
  function closeModal() { $('#modal').classList.add('hidden'); }

  // ---- Dialogues internes (remplacent alert/confirm/prompt, bloqués en mode artefact) ----
  function uiDialog(opts) {
    return new Promise(resolve => {
      const ov = h('div', { class: 'uidlg-ov' });
      const box = h('div', { class: 'uidlg' });
      const msg = h('div', { class: 'uidlg-msg' }); msg.textContent = opts.message; box.appendChild(msg);
      let inp = null;
      if (opts.input) { inp = h('input', { class: 'uidlg-in', type: 'text' }); inp.value = opts.def || ''; box.appendChild(inp); }
      const row = h('div', { class: 'uidlg-row' });
      const cancel = h('button', { class: 'uidlg-btn' }, opts.cancelText || 'Annuler');
      const ok = h('button', { class: 'uidlg-btn ok' }, opts.okText || 'OK');
      let settled = false;
      const done = v => { if (settled) return; settled = true; document.removeEventListener('keydown', onkey, true); ov.remove(); resolve(v); };
      const onkey = e => { if (e.key === 'Escape') { e.preventDefault(); done(opts.input ? null : false); } else if (e.key === 'Enter') { e.preventDefault(); done(opts.input ? (inp ? inp.value : '') : true); } };
      cancel.onclick = () => done(opts.input ? null : false);
      ok.onclick = () => done(opts.input ? (inp ? inp.value : '') : true);
      if (opts.alert) cancel.style.display = 'none';
      row.append(cancel, ok); box.appendChild(row); ov.appendChild(box); document.body.appendChild(ov);
      document.addEventListener('keydown', onkey, true);
      if (inp) { setTimeout(() => { inp.focus(); inp.select(); }, 20); } else ok.focus();
    });
  }
  function uiAlert(m) { return uiDialog({ message: String(m), alert: true }); }
  function uiConfirm(m) { return uiDialog({ message: String(m) }); }
  function uiPrompt(m, def) { return uiDialog({ message: String(m), input: true, def: def }); }
  window.alert = uiAlert;   /* les alert() existants passent par la fenêtre interne */
  $('#modal').addEventListener('mousedown', e => { if (e.target.id === 'modal') closeModal(); });
  const HELP = `<h4>Construire un réseau</h4><ul><li>Clique un équipement dans la palette, puis clique sur le plan (Maj+clic pour en poser plusieurs).</li><li>Câbles : choisis <b>Automatique</b>, <b>Droit</b> ou <b>Croisé</b>, clique le 1er équipement → choisis le port → clique le 2e → choisis le port. Pastilles : 🟢 actif, 🔴 inactif, 🟠 bloqué par STP. Un mauvais câble reste rouge.</li><li>Clique un équipement pour ouvrir sa fenêtre · clic droit : renommer, réinstaller, supprimer · molette : zoom · glisser le fond : déplacer la vue.</li></ul>
    <h4>Routeurs et switchs (CLI Cisco IOS simulée)</h4><ul><li><code>enable</code>, <code>configure terminal</code>, <code>interface g0/0</code>, <code>ip address …</code>, <code>no shutdown</code>, <code>end</code>, <code>write memory</code>. Abréviations, <kbd>Tab</kbd> et <kbd>?</kbd> fonctionnent.</li><li>VLAN : <code>vlan 10</code>, <code>name ADMIN</code>, <code>switchport mode access|trunk</code>, <code>switchport access vlan 10</code>, <code>switchport trunk allowed vlan 10,20</code>, <code>interface vlan 1</code>, <code>ip default-gateway</code>.</li><li>Routage : sous-interfaces <code>interface g0/0.10</code> + <code>encapsulation dot1Q 10</code>, <code>ip route</code>, <code>router ospf 1</code> / <code>network … area 0</code>, <code>router rip</code> / <code>version 2</code>.</li><li>Services : <code>ip dhcp pool</code>, <code>ip dhcp excluded-address</code>, <code>ip helper-address</code>, ACL <code>access-list</code> + <code>ip access-group</code>, <code>line vty 0 4</code>, <code>crypto key generate rsa</code>, <code>telnet</code>/<code>ssh</code>.</li><li>Vérifications : <code>show ip interface brief</code>, <code>show ip route</code>, <code>show vlan brief</code>, <code>show interfaces trunk</code>, <code>show mac address-table</code>, <code>show spanning-tree</code>, <code>show ip ospf neighbor</code>, <code>show running-config | include …</code>.</li></ul>
    <h4>Ordinateurs et serveurs</h4><ul><li>Chaque machine s’installe comme en vrai (installation guidée) ou en un clic (installation rapide). Aucun ISO n’est nécessaire.</li><li>Windows : Invite de commandes, PowerShell (<code>ipconfig</code>, <code>ping</code>, <code>tracert</code>, <code>nslookup</code>, <code>netsh</code>, <code>New-NetIPAddress</code>, <code>Test-NetConnection</code>…), Gestionnaire de serveur (DHCP, DNS, IIS), Centre logiciel.</li><li>Linux : <code>ip a</code>, <code>sudo nano /etc/netplan/50-cloud-init.yaml</code> + <code>sudo netplan apply</code>, <code>sudo apt install …</code>, <code>systemctl</code>, <code>ssh</code>, <code>nmap</code>, <code>tcpdump</code>…</li><li>LAMP + GLPI : <code>sudo apt install apache2 php mariadb-server glpi</code>, crée la base dans <code>sudo mysql</code>, puis ouvre <code>http://IP/glpi</code> depuis le navigateur d’un PC.</li><li>Proxmox VE : interface web <code>https://IP:8006</code> ou commandes <code>qm</code>/<code>pct</code>.</li></ul>
    <h4>Analyser le trafic</h4><ul><li>Mode <b>Simulation</b> : chaque paquet est animé (couleur = protocole) et listé dans « Événements ».</li><li>Outil ✉️ <b>Ping (PDU)</b> : test rapide entre deux équipements.</li><li>« Capture globale » et l’application Wireshark d’un poste : filtres <code>arp</code>, <code>icmp</code>, <code>dhcp</code>, <code>dns</code>, <code>tcp</code>, <code>ip.addr==x.x.x.x</code>, <code>vlan.id==10</code>.</li></ul>
    <h4>Fichiers</h4><ul><li><b>Enregistrer</b> conserve le projet dans <b>Mes projets enregistrés</b> (dans l’appareil) — c’est là qu’on les rouvre. <b>Exporter un fichier .netlab</b> crée un fichier à ranger dans Fichiers/iCloud ou à partager ; <b>Importer un fichier .netlab</b> le recharge.</li></ul>`;
  let saveTimer = null;
  function autosave() { if(!S.histLock)histPush(); clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { NLApps.flushDbs(S.net); const j = JSON.stringify(S.net.toJSON()); localStorage.setItem('netlab.autosave', j); } catch (e) { console.warn('autosave', e); } }, 1200); }
  // Historique (annuler / rétablir)
  S.hist = S.hist || []; S.histI = typeof S.histI === 'number' ? S.histI : -1; S.histLock = false;
  function histPush(j) {
    if (S.histLock) return;
    j = j || JSON.stringify(S.net.toJSON());
    if (S.hist[S.histI] === j) return;
    S.hist = S.hist.slice(0, S.histI + 1); S.hist.push(j);
    if (S.hist.length > 50) { S.hist.shift(); } S.histI = S.hist.length - 1;
    updateUndoButtons();
  }
  function histApply() {
    const j = S.hist[S.histI]; if (!j) return;
    clearTimeout(saveTimer);S.histLock = true;
    try {for(const id of Object.keys(S.wins))closeWin(id);S.cli={};S.termBuf={};S.shells={};S.sess={};setTool('select');S.net.load(JSON.parse(j));S.sel=null;S.net.recompute();render();localStorage.setItem('netlab.autosave',j);} finally { S.histLock = false; }
    updateUndoButtons();
  }
  function undo() { if (S.histI > 0) { S.histI--; histApply(); } }
  function redo() { if (S.histI < S.hist.length - 1) { S.histI++; histApply(); } }
  function updateUndoButtons() {
    $$('[data-act="undo"],[data-act="redo"]').forEach(b=>{const disabled=b.dataset.act==='undo'?S.histI<=0:S.histI>=S.hist.length-1;b.disabled=disabled;b.classList.toggle('dis',disabled);});
  }

  function loadLab(obj) {
    setTool('select');clearTimeout(saveTimer);S.hist=[];S.histI=-1;$('#labName').textContent='Laboratoire réseau';status('Laboratoire chargé.');
    $('#evBody').innerHTML='';$('#evCount').textContent='0';
    for (const id of Object.keys(S.wins)) closeWin(id);
    S.cli = {}; S.termBuf = {}; S.shells = {}; S.sess = {}; S.anim = []; S.net.captures = [];
    S.net.load(obj); S.sel = null; render(); setTimeout(fit, 30); autosave();
    $('#bPdu tbody').innerHTML = ''; $('#bEvents tbody').innerHTML = '';
  }
  function newLab() { loadLab({ devices: {}, links: {}, notes: [] });$('#labName').textContent='Nouveau laboratoire';status('Nouveau labo.'); }

  // ---- Enregistrement fiable des travaux (localStorage primaire + miroir IndexedDB + vérification) ----
  const WORKS_KEY = 'netlab.works';
  // Journal de diagnostic (pour comprendre une perte APRÈS coup, y compris sur iPhone sans câble).
  function logDiag(kind, detail) {
    try {
      const a = JSON.parse(localStorage.getItem('netlab.diag') || '[]');
      a.push({ t: Date.now(), kind: String(kind), detail: String(detail == null ? '' : detail) });
      while (a.length > 60) a.shift();
      localStorage.setItem('netlab.diag', JSON.stringify(a));
    } catch (e) { /* le diag ne doit jamais casser l'app */ }
  }
  // État brut/lisibilité : on distingue ABSENT (normal) de ILLISIBLE (corruption) — crucial pour ne pas écraser.
  function worksState() {
    let s; try { s = localStorage.getItem(WORKS_KEY); } catch (e) { return { state: 'read-error', error: String(e) }; }
    if (s == null) return { state: 'absent', bytes: 0, count: 0 };
    let o; try { o = JSON.parse(s); } catch (e) { return { state: 'corrupt', bytes: s.length, error: String(e) }; }
    if (!o || typeof o !== 'object') return { state: 'corrupt', bytes: s.length };
    return { state: 'ok', bytes: s.length, count: Object.keys(o).length };
  }
  function loadWorks() { const st = worksState(); return st.state === 'ok' ? JSON.parse(localStorage.getItem(WORKS_KEY)) : {}; }

  // Miroir IndexedDB (redondance : survit mieux que localStorage sur certains navigateurs ; même origine).
  function idbOpen() { return new Promise((res, rej) => { try { const r = indexedDB.open('netlab', 1); r.onupgradeneeded = () => { try { r.result.createObjectStore('kv'); } catch (_) {} }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }); }
  async function idbPut(key, val) { try { const db = await idbOpen(); await new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(val, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); return true; } catch (e) { return false; } }
  async function idbGet(key) { try { const db = await idbOpen(); return await new Promise((res, rej) => { const tx = db.transaction('kv', 'readonly'); const g = tx.objectStore('kv').get(key); g.onsuccess = () => res(g.result); g.onerror = () => rej(g.error); }); } catch (e) { return undefined; } }

  // Écriture VÉRIFIÉE + garde anti-perte. opt.deleting autorise une réduction (suppression volontaire).
  function storeWorks(w, opt) {
    opt = opt || {};
    let prevRaw = null; try { prevRaw = localStorage.getItem(WORKS_KEY); } catch (e) { return { ok: false, reason: 'read-error' }; }
    if (!opt.deleting && prevRaw) {
      let prev = null; try { prev = JSON.parse(prevRaw); } catch (_) { prev = null; }
      const prevN = prev && typeof prev === 'object' ? Object.keys(prev).length : -1;
      const newN = w && typeof w === 'object' ? Object.keys(w).length : 0;
      // Refuser de détruire : des données existantes illisibles, ou une réduction du nombre de travaux hors suppression.
      if (prev === null && prevRaw) { logDiag('shrink-blocked', 'existant illisible'); return { ok: false, reason: 'existing-unreadable' }; }
      if (prevN > 0 && newN < prevN) { logDiag('shrink-blocked', prevN + '→' + newN); return { ok: false, reason: 'shrink-blocked', prevN: prevN, newN: newN }; }
    }
    let json; try { json = JSON.stringify(w); } catch (e) { return { ok: false, reason: 'stringify', error: String(e) }; }
    try { localStorage.setItem(WORKS_KEY, json); } catch (e) {
      const quota = /quota|exceeded/i.test(String(e && e.name) + ' ' + String(e && e.message));
      logDiag('write-failed', (quota ? 'quota' : 'exception') + ' ' + String(e));
      return { ok: false, reason: quota ? 'quota' : 'exception', error: String(e) };
    }
    // VÉRIFICATION : relire et comparer octet à octet, puis reparser.
    let back; try { back = localStorage.getItem(WORKS_KEY); } catch (e) { return { ok: false, reason: 'readback-error' }; }
    if (back !== json) { logDiag('readback-mismatch', 'len ' + (back ? back.length : 'null') + '≠' + json.length); return { ok: false, reason: 'readback-mismatch' }; }
    let parsed; try { parsed = JSON.parse(back); } catch (e) { return { ok: false, reason: 'readback-unparseable' }; }
    idbPut('works', json); // miroir best-effort (les chemins asynchrones l'attendent explicitement)
    return { ok: true, bytes: json.length, count: Object.keys(parsed).length };
  }

  async function saveWork() {
    NLApps.flushDbs(S.net);
    if (!Object.keys(S.net.devices).length) { if (!await uiConfirm('Le plan est vide. Enregistrer quand même ?')) return; }
    const def = 'Travail du ' + new Date().toLocaleString('fr-FR');
    const name = await uiPrompt('Nom de l’enregistrement :', def); if (name === null) return;
    const nm = name.trim() || def;
    const st = worksState();
    if (st.state === 'corrupt' || st.state === 'read-error') {
      // NE PAS écraser : on met de côté le brut existant avant toute écriture.
      const bk = 'netlab.works.corrompu.' + Date.now();
      try { localStorage.setItem(bk, localStorage.getItem(WORKS_KEY) || ''); } catch (_) {}
      try { localStorage.removeItem(WORKS_KEY); } catch (_) {} // sûr : l'original est préservé sous bk
      logDiag('corrupt-on-save', st.state + ' → copié ' + bk);
      await uiAlert('Attention : les travaux déjà présents sont illisibles. Ils ont été copiés sous « ' + bk + '  » et ne seront pas détruits. Le nouvel enregistrement part d’une base saine.');
    }
    const works = st.state === 'ok' ? loadWorks() : {};
    if (works[nm] && !await uiConfirm('« ' + nm + ' » existe déjà. Le remplacer ?')) return;
    works[nm] = { ts: Date.now(), data: S.net.toJSON() };
    const r = storeWorks(works);
    if (!r.ok) {
      const msg = r.reason === 'quota' ? 'mémoire du navigateur pleine' : r.reason === 'shrink-blocked' ? 'écriture bloquée par la sécurité anti-perte' : r.reason === 'existing-unreadable' ? 'données existantes illisibles' : 'échec d’écriture (' + r.reason + ')';
      await uiAlert('⚠ Enregistrement NON effectué : ' + msg + '.\nTon travail reste à l’écran : exporte-le tout de suite via Fichier → « Exporter un fichier .netlab » pour le mettre en sécurité dans l’app Fichiers.');
      return;
    }
    // Relecture INDÉPENDANTE du contenu réel avant d’annoncer « enregistré ».
    const v = loadWorks()[nm];
    const nd = v && v.data && v.data.devices ? Object.keys(v.data.devices).length : -1;
    if (v && nd === Object.keys(S.net.devices).length) {
      await idbPut('works', localStorage.getItem(WORKS_KEY)); // miroir confirmé avant d'annoncer le succès
      $('#labName').textContent = nm; status('Projet « ' + nm + ' » enregistré et vérifié ✓ — à rouvrir via Fichier ▸ Mes projets enregistrés'); logDiag('save-ok', nm + ' (' + nd + ' équip.)');
    } else {
      await uiAlert('⚠ L’enregistrement n’a pas pu être confirmé à la relecture. N’éteins pas l’appareil : exporte un fichier .netlab (Fichier → Exporter) pour sécuriser ce travail.');
      logDiag('verify-mismatch', nm + ' relu=' + nd + ' attendu=' + Object.keys(S.net.devices).length);
    }
  }

  // Export/Import de secours de TOUTES les sauvegardes (hors de l’appareil).
  function exportAllWorks() {
    const payload = { kind: 'netlab-sauvegardes', version: 1, exportedAt: new Date().toISOString(), works: loadWorks(), autosave: (function () { try { return JSON.parse(localStorage.getItem('netlab.autosave')); } catch (e) { return null; } })() };
    const txt = JSON.stringify(payload, null, 1);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' }));
    a.download = 'netlab-sauvegardes-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
    status('Toutes tes sauvegardes ont été exportées. Range le fichier dans l’app Fichiers (iCloud).');
  }
  async function importAllWorks(text) {
    let p; try { p = JSON.parse(text); } catch (e) { await uiAlert('Fichier de sauvegarde illisible.'); return; }
    const incoming = p && p.works && typeof p.works === 'object' ? p.works : (p && typeof p === 'object' && !p.kind ? p : null);
    if (!incoming) { await uiAlert('Ce fichier ne contient pas de sauvegardes NetLab.'); return; }
    const cur = loadWorks(); let add = 0;
    for (const k of Object.keys(incoming)) { let nk = k; while (cur[nk] && JSON.stringify(cur[nk].data) !== JSON.stringify(incoming[k].data)) nk = nk + ' (importé)'; cur[nk] = incoming[k]; add++; }
    const r = storeWorks(cur);
    if (r.ok) { await idbPut('works', localStorage.getItem(WORKS_KEY)); status(add + ' sauvegarde(s) importée(s) et vérifiée(s).'); logDiag('import-ok', add); worksModal(); }
    else { await uiAlert('Import impossible : ' + r.reason); }
  }

  // Diagnostic du stockage : dit précisément ce qui se passe (écriture / présence / lisibilité / persistance / récupération).
  async function storageDiag() {
    const rows = [];
    // 1) Test d’écriture réel
    let writeOk = false; try { const probe = 'netlab.diag.probe'; localStorage.setItem(probe, '1'); writeOk = localStorage.getItem(probe) === '1'; localStorage.removeItem(probe); } catch (e) { writeOk = false; }
    rows.push(['Écriture dans ce navigateur', writeOk ? '✅ possible' : '❌ IMPOSSIBLE (mode privé ou stockage bloqué)']);
    // 2) Travaux : présence + lisibilité
    const st = worksState();
    const stTxt = st.state === 'ok' ? '✅ ' + st.count + ' travail(aux), ' + st.bytes + ' octets' : st.state === 'absent' ? 'aucune donnée (normal si rien enregistré ici)' : st.state === 'corrupt' ? '❌ ILLISIBLE (corruption) — non écrasé, sauvegardé à part' : '❌ erreur de lecture';
    rows.push(['« Mes projets enregistrés » (localStorage)', stTxt]);
    // 3) Miroir IndexedDB
    const idbRaw = await idbGet('works'); let idbTxt = '—'; try { if (idbRaw) { const o = JSON.parse(idbRaw); idbTxt = '✅ ' + Object.keys(o).length + ' travail(aux) en miroir'; } else idbTxt = 'vide'; } catch (e) { idbTxt = '❌ illisible'; }
    rows.push(['Miroir de secours (IndexedDB)', idbTxt]);
    // 4) Persistance entre lancements (le point clé sur iPhone)
    let launch = {}; try { launch = JSON.parse(localStorage.getItem('netlab.diag.launch') || '{}'); } catch (e) {}
    const stand = (window.navigator.standalone === true) || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
    rows.push(['Mode d’affichage', stand ? 'depuis l’icône (standalone)' : 'onglet navigateur']);
    rows.push(['Lancements comptés ici', (launch.count || 0) + (launch.count > 1 ? ' → le stockage PERSISTE entre les ouvertures ✅' : ' → 1er lancement de ce contexte (rouvre pour confirmer la persistance)')]);
    if (launch.firstStandalone != null) rows.push(['Contexte du 1er lancement', launch.firstStandalone ? 'icône' : 'onglet']);
    if (stand && launch.firstStandalone === false) rows.push(['⚠ Avertissement', 'Le 1er lancement était un ONGLET, celui-ci l’ICÔNE. Sur iPhone ces deux contextes peuvent avoir des stockages séparés : un travail enregistré dans l’onglet peut être invisible depuis l’icône.']);
    // 5) Stockage durable
    let persisted = '—'; try { if (navigator.storage && navigator.storage.persisted) persisted = (await navigator.storage.persisted()) ? 'oui ✅' : 'non (révocable par le système)'; } catch (e) {}
    rows.push(['Stockage marqué « durable »', persisted]);
    let quota = '—'; try { if (navigator.storage && navigator.storage.estimate) { const q = await navigator.storage.estimate(); quota = Math.round((q.usage || 0) / 1024) + ' Ko utilisés / ' + Math.round((q.quota || 0) / 1048576) + ' Mo'; } } catch (e) {}
    rows.push(['Quota', quota]);
    const diag = (function () { try { return JSON.parse(localStorage.getItem('netlab.diag') || '[]'); } catch (e) { return []; } });
    const d = diag().slice(-8).reverse();
    let html = '<table class="cfg">' + rows.map(r => `<tr><td style="white-space:nowrap"><b>${esc(r[0])}</b></td><td>${esc(r[1])}</td></tr>`).join('') + '</table>';
    html += '<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px">'
      + '<button class="btn" data-dg="persist">Demander un stockage durable</button>'
      + '<button class="btn" data-dg="export">Exporter toutes mes sauvegardes</button>'
      + '<button data-dg="import">Importer une sauvegarde</button>'
      + (idbRaw && st.state !== 'ok' ? '<button class="btn" data-dg="recover">Récupérer depuis le miroir</button>' : '')
      + '</div>';
    if (d.length) html += '<h4 style="margin:14px 0 4px">Journal récent</h4><div style="font:12px/1.5 monospace;color:var(--mut)">' + d.map(e => esc(new Date(e.t).toLocaleString('fr-FR') + ' · ' + e.kind + (e.detail ? ' · ' + e.detail : ''))).join('<br>') + '</div>';
    html += '<p style="color:var(--mut);margin-top:12px">Pour ne jamais rien perdre : <b>Exporter toutes mes sauvegardes</b> range un fichier dans l’app Fichiers (iCloud). Tu pourras le réimporter sur n’importe quel appareil.</p>';
    modal('Diagnostic du stockage', html);
    $('#mBody').onclick = async e => {
      const b = e.target.closest('button[data-dg]'); if (!b) return;
      if (b.dataset.dg === 'persist') { try { const ok = navigator.storage && navigator.storage.persist && await navigator.storage.persist(); await uiAlert(ok ? 'Stockage durable accordé ✅' : 'Le navigateur n’a pas accordé le stockage durable (sur iPhone c’est souvent automatique pour une app ajoutée à l’écran d’accueil).'); } catch (_) { await uiAlert('Non disponible sur ce navigateur.'); } storageDiag(); }
      if (b.dataset.dg === 'export') exportAllWorks();
      if (b.dataset.dg === 'import') { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json'; inp.onchange = ev => { const f = ev.target.files[0]; if (f) f.text().then(importAllWorks); }; inp.click(); }
      if (b.dataset.dg === 'recover') { try { const o = JSON.parse(idbRaw); const r = storeWorks(o, { deleting: true }); await uiAlert(r.ok ? 'Récupéré depuis le miroir ✅ (' + r.count + ' travail/aux).' : 'Échec : ' + r.reason); if (r.ok) worksModal(); } catch (_) { await uiAlert('Miroir illisible.'); } }
    };
  }

  function worksModal() {
    const st = worksState();
    const works = loadWorks();
    const names = Object.keys(works).sort((a, b) => (works[b].ts || 0) - (works[a].ts || 0));
    let html = '';
    if (st.state === 'corrupt' || st.state === 'read-error') html += '<p style="color:#c0392b"><b>⚠ Les données enregistrées sont actuellement illisibles.</b> Elles n’ont pas été effacées. Ouvre le <b>Diagnostic</b> ci-dessous pour tenter une récupération depuis le miroir ou un fichier exporté.</p>';
    if (!names.length) html += '<p style="color:var(--mut)">Aucun travail enregistré dans ce contexte. Construis ton labo puis touche <b>Enregistrer</b>. <br>Si tu avais des travaux, ouvre le <b>Diagnostic</b> : ils peuvent être dans un autre contexte (onglet vs icône) ou récupérables depuis le miroir.</p>';
    else html += '<table class="cfg"><tr><th>Nom</th><th>Enregistré le</th><th></th></tr>' + names.map((n, i) => {
      const w = works[n]; const nd = w.data && w.data.devices ? Object.keys(w.data.devices).length : 0;
      const dt = w.ts ? new Date(w.ts).toLocaleString('fr-FR') : '';
      return `<tr data-wi="${i}"><td><b>${esc(n)}</b><br><small style="color:var(--mut)">${nd} équipement(s)</small></td><td style="font-size:12px;color:var(--mut)">${esc(dt)}</td><td><div class="row" style="gap:6px"><button class="btn" data-wa="load">Rappeler</button><button data-wa="del">Supprimer</button></div></td></tr>`;
    }).join('') + '</table>';
    html += '<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px"><button data-wa="diag">🔎 Diagnostic du stockage</button><button data-wa="exportAll">⤓ Exporter toutes mes sauvegardes</button></div>';
    modal('Mes projets enregistrés', html);
    $('#mBody').onclick = e => {
      const b = e.target.closest('button[data-wa]'); if (!b) return;
      if (b.dataset.wa === 'diag') { storageDiag(); return; }
      if (b.dataset.wa === 'exportAll') { exportAllWorks(); return; }
      const row = b.closest('[data-wi]'); if (!row) return;
      const n = names[+row.dataset.wi];
      if (b.dataset.wa === 'load') { const w = loadWorks()[n]; if (w) { loadLab(JSON.parse(JSON.stringify(w.data))); closeModal(); status('Travail rappelé : ' + n); } }
      if (b.dataset.wa === 'del') { uiConfirm('Supprimer l’enregistrement « ' + n + ' » ?').then(ok => { if (ok) { const all = loadWorks(); delete all[n]; storeWorks(all, { deleting: true }); worksModal(); } }); }
    };
  }
  async function saveFile() {
    NLApps.flushDbs(S.net); const txt = JSON.stringify(S.net.toJSON(), null, 1);
    if (window.netlabHost && window.netlabHost.save) { const r = await window.netlabHost.save(txt); if (r) status('Enregistré : ' + r); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' })); a.download = 'labo.netlab'; a.click(); status('Fichier labo.netlab téléchargé.');
  }
  async function openFile() {
    if (window.netlabHost && window.netlabHost.open) { const txt = await window.netlabHost.open(); if (txt) { try { loadLab(JSON.parse(txt)); status('Labo ouvert.'); } catch (e) { alert('Fichier invalide.'); } } return; }
    $('#fileIn').click();
  }
  $('#fileIn').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => { try { const data=JSON.parse(t);NLA.validateLab(data);loadLab(data); $('#labName').textContent=f.name.replace(/\.(netlab|json)$/i,'');status('Labo ouvert : ' + f.name); } catch (x) { alert('Fichier invalide.'); } }); e.target.value = ''; };

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if(a==='firewallDemo'){const run=()=>{loadLab(NLFW.demo());const fw=Object.values(S.net.devices).find(d=>d.fwSim);openWin(fw);};if(Object.keys(S.net.devices).length)uiConfirm('Remplacer le laboratoire actuel par l’atelier pare-feu ? Enregistrez votre travail avant de continuer.').then(ok=>{if(ok)run();});else run();}
    if (a === 'new') { if (!Object.keys(S.net.devices).length) newLab(); else uiConfirm('Effacer le labo actuel et repartir de zéro ?').then(ok => { if (ok) newLab(); }); }
    if (a === 'open') openFile();
    if (a === 'save') saveWork();
    if (a === 'export') saveFile();
    if (a === 'analysis') {$('#analysisPanel').hidden=false;showBottom('pdu');}
    if (a === 'undo') undo();
    if (a === 'redo') redo();
    if (a === 'works') worksModal();
    if (a === 'help') modal('Aide NETLAB', HELP);
    if (a === 'closeModal') closeModal();
    if (a === 'clearBottom') {$('#evBody').innerHTML='';$('#evCount').textContent='0'; $('#bPdu tbody').innerHTML = ''; $('#bEvents tbody').innerHTML = ''; S.net.captures = []; if (globalWS) { globalWS.el.remove(); globalWS = null; } refreshCapture(); }
    if (a === 'toggleBottom') { $('#bottom').classList.toggle('min'); b.textContent = $('#bottom').classList.contains('min') ? '▴' : '▾'; }
  });
  $$('[data-mode]').forEach(b => b.onclick = () => { S.mode = b.dataset.mode; $$('[data-mode]').forEach(x => x.classList.toggle('on', x === b)); if (S.mode === 'sim') showBottom('events'); render(); status(S.mode === 'sim' ? 'Mode Simulation : les paquets sont animés lentement et listés dans Événements.' : 'Mode Temps réel.'); });
  $('#showPorts').onchange = render;
  window.addEventListener('keydown', e => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (e.ctrlKey && e.key === 's') { e.preventDefault(); saveWork(); }
    if (e.ctrlKey && e.key === 'o') { e.preventDefault(); openFile(); }
    if (!typing && e.ctrlKey && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) { e.preventDefault(); undo(); }
    if (!typing && e.ctrlKey && ((e.key === 'z' || e.key === 'Z') && e.shiftKey || e.key === 'y' || e.key === 'Y')) { e.preventDefault(); redo(); }
    if (typing) return;
    if (e.key === 'Escape') { setTool('select'); hideCtx(); closeModal(); }
    if ((e.key === 'Delete' || e.key === 'Backspace') && S.sel) { const d = S.net.devices[S.sel]; if (d) uiConfirm('Supprimer ' + d.name + ' ?').then(ok => { if (ok) { closeWin(d.id); S.net.removeDevice(d.id); S.sel = null; changed(); } }); }
  });
  window.addEventListener('resize', () => { });

  // labs menu (filled by labs.js)
  S.registerLabs = labs => {
    const m = $('#labsMenu'); m.innerHTML = '';
    for (const L of labs) {
      const b = h('button', null, `<b>${esc(L.name)}</b><small>${esc(L.desc)}</small>`);
      b.onclick = async () => { if (Object.keys(S.net.devices).length && !await uiConfirm('Remplacer le labo actuel par « ' + L.name + ' » ?')) return; const n = new NL.Net(); n.notes = []; L.build(n, { CiscoCLI, NLOS, run: (d, cmds) => { const c = new CiscoCLI(n, d.id); for (const x of cmds) c.exec(x); } }); loadLab(JSON.parse(JSON.stringify(n.toJSON()))); if (L.guide) modal(L.name, L.guide); $('#labName').textContent=L.name;status('Labo chargé : ' + L.name); };
      m.appendChild(b);
    }
  };
  S.firstRun = labs => {
    // Le plan démarre toujours vide : on ne restaure pas le labo précédent.
    // Les travaux sont conservés via « Enregistrer » / « Mes projets enregistrés ».
    newLab();
    const saved = Object.keys(loadWorks());
    const resumeBlock = saved.length
      ? `<div style="background:var(--acc,#2d6cdf);background:rgba(45,108,223,.1);border:1px solid rgba(45,108,223,.4);border-radius:8px;padding:12px;margin-bottom:14px"><b>Tu as ${saved.length} projet(s) enregistré(s).</b><br><button class="btn" data-resume style="margin-top:8px">📂 Reprendre un projet enregistré</button></div>`
      : '';
    modal('Bienvenue dans NETLAB', `${resumeBlock}<p>NETLAB est ton laboratoire réseau tout-en-un : routeurs et switchs Cisco, PC et serveurs Windows/Linux/Proxmox à installer, câbles, VLAN, routage, DHCP, DNS, LAMP, GLPI, phpMyAdmin, Wireshark… <b>sans ISO ni machine virtuelle réelle</b>, donc très léger pour ton processeur.</p><p>Pour démarrer, reprends un projet, charge un labo d’exemple ou construis le tien :</p><div class="grid2">${labs.map((L, i) => `<button class="btn ghost" data-lab="${i}" style="text-align:left"><b>${esc(L.name)}</b><br><small style="color:var(--mut)">${esc(L.desc)}</small></button>`).join('')}</div><p style="margin-top:12px;color:var(--mut)">Tes projets enregistrés sont toujours dans <b>Fichier ▸ Mes projets enregistrés</b>. Aide complète : bouton <b>? Aide</b> en haut à droite.</p>`);
    const rb = $('#mBody [data-resume]'); if (rb) rb.onclick = () => { closeModal(); worksModal(); };
    $$('[data-lab]').forEach(b => b.onclick = () => { closeModal(); $$('#labsMenu button')[+b.dataset.lab].click(); });
  };

  S.ui={changed,loadLab,openWin,play,portMenu,confirm:uiConfirm,alert:uiAlert,prompt:uiPrompt,storageDiag};
  // Marqueur de lancement : permet au Diagnostic de dire si le stockage persiste d'une ouverture à l'autre.
  try {
    const stand = (window.navigator.standalone === true) || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
    let lk = {}; try { lk = JSON.parse(localStorage.getItem('netlab.diag.launch') || '{}'); } catch (e) {}
    lk.count = (lk.count || 0) + 1;
    if (lk.firstStandalone == null) lk.firstStandalone = !!stand;
    lk.lastStandalone = !!stand; lk.last = Date.now();
    localStorage.setItem('netlab.diag.launch', JSON.stringify(lk));
  } catch (e) {}
  applyView(); setTimeout(() => { if (!Object.keys(S.net.devices).length) { const r = svg.getBoundingClientRect(); S.view = { x: r.width / 2, y: r.height / 2, k: 1 }; applyView(); } }, 0);
  setInterval(() => { for (const w of Object.values(S.wins)) if (w.ws) w.ws.refresh(); }, 1500);
})();
