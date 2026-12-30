/* NETLAB — Commutation avancée.
   EtherChannel (LACP / PAgP / statique), DTP (négociation de trunk), VTP (base VLAN),
   BPDU Guard / Root Guard / Loop Guard / storm-control, DHCP snooping + Dynamic ARP Inspection.
   Tout est simulé en local. Un agrégat est présenté comme UN lien logique : les membres
   non-agrégateurs sont repliés (invisibles pour STP et le flooding) -> aucune boucle. */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype, BCAST = 'ffff.ffff.ffff';

  // ---------- EtherChannel : modes et compatibilité ----------
  const LACP = { active: 1, passive: 1 }, PAGP = { desirable: 1, auto: 1 };
  function protoOf(mode) { return mode === 'on' ? 'ON' : LACP[mode] ? 'LACP' : PAGP[mode] ? 'PAgP' : null; }
  function compatible(m1, m2) {
    if (!m1 || !m2) return false;
    if (m1 === 'on' && m2 === 'on') return true;
    if (LACP[m1] && LACP[m2]) return !(m1 === 'passive' && m2 === 'passive');
    if (PAGP[m1] && PAGP[m2]) return !(m1 === 'auto' && m2 === 'auto');
    return false; // ON<->LACP/PAgP et LACP<->PAgP incompatibles
  }

  // Calcule les agrégats. Remplit this._po ("dev|port" -> {group,agg,up}) et sw._po (group -> info).
  P.computeBundles = function () {
    this._po = {};
    const physUp = (id, p) => NL.Net.prototype.portUp.call(this, id, p); // état PHYSIQUE (hors repli)
    for (const sw of Object.values(this.devices)) {
      sw._po = {};
      if (sw.type !== 'switch') continue;
      const groups = {};
      for (const p of sw.portOrder) {
        const ch = sw.ports[p].channel;
        if (ch && ch.group) (groups[ch.group] = groups[ch.group] || []).push(p);
      }
      for (const g of Object.keys(groups)) {
        const members = groups[g];
        const operational = []; let partner = null, proto = null, misconfig = false;
        for (const p of members) {
          const P2 = sw.ports[p];
          if (!physUp(sw.id, p)) continue;
          const peer = this.peerOf(sw.id, p); if (!peer) continue;
          const pd = this.devices[peer.dev];
          if (!pd || pd.type !== 'switch') { misconfig = true; continue; }
          const peerCh = pd.ports[peer.port] && pd.ports[peer.port].channel;
          if (!peerCh || !peerCh.group) continue;            // l'autre bout pas (encore) dans un channel
          if (!compatible(P2.channel.mode, peerCh.mode)) continue;
          if (partner === null) partner = peer.dev;
          else if (partner !== peer.dev) { misconfig = true; continue; } // membres vers des voisins différents
          const pn = protoOf(P2.channel.mode);
          if (proto === null) proto = pn; else if (proto !== pn) { misconfig = true; continue; }
          operational.push(p);
        }
        const up = operational.length > 0;
        const agg = up ? operational.slice().sort((a, b) => sw.portOrder.indexOf(a) - sw.portOrder.indexOf(b))[0] : null;
        sw._po[g] = { group: +g, members, operational, agg, protocol: proto || protoOf((sw.ports[members[0]].channel || {}).mode) || 'ON', up, misconfig, partner };
        for (const p of operational) this._po[sw.id + '|' + p] = { group: +g, agg, up: true };
      }
    }
  };

  // Repli : un membre opérationnel non-agrégateur est « down » pour STP et le flooding.
  const origPortUp = P.portUp;
  P.portUp = function (devId, port) {
    const po = this._po && this._po[devId + '|' + port];
    if (po && po.up && po.agg !== port) return false;
    return origPortUp.call(this, devId, port);
  };

  // ---------- DTP : négociation access / trunk ----------
  function intentOf(P2) {
    if (P2.dtp === 'desirable') return 'desirable';
    if (P2.dtp === 'auto') return 'auto';
    return P2.mode === 'trunk' ? 'trunk' : 'access';
  }
  P.resolveDtp = function () {
    for (const sw of Object.values(this.devices)) {
      if (sw.type !== 'switch') continue;
      for (const p of sw.portOrder) {
        const P2 = sw.ports[p];
        if (!P2.dtp) continue;                          // port statique : on ne touche pas à P.mode
        let trunk = false;
        const peer = this.peerOf(sw.id, p); const pd = peer && this.devices[peer.dev];
        if (pd && pd.type === 'switch' && !P2.nonegotiate) {
          const b = intentOf(pd.ports[peer.port]);
          trunk = P2.dtp === 'desirable' ? ['trunk', 'desirable', 'auto'].includes(b) : ['trunk', 'desirable'].includes(b);
        }
        P2.mode = trunk ? 'trunk' : 'access';
        P2._dtpOper = trunk ? 'trunk' : 'access';
      }
    }
  };

  // ---------- VTP : propagation de la base VLAN ----------
  P.computeVtp = function () {
    const sws = Object.values(this.devices).filter(d => d.type === 'switch' && d.vtp && d.vtp.domain);
    const seen = new Set();
    for (const start of sws) {
      if (seen.has(start.id) || start.vtp.mode === 'transparent') continue;
      // domaine connexe (même nom), relié par des trunks, hors transparent
      const domain = start.vtp.domain, comp = [], st = [start];
      const local = new Set([start.id]);
      while (st.length) {
        const s = st.pop(); comp.push(s); seen.add(s.id);
        for (const p of s.portOrder) {
          if (s.ports[p].mode !== 'trunk' || !this.portUp(s.id, p)) continue;
          const peer = this.peerOf(s.id, p); const pd = peer && this.devices[peer.dev];
          if (pd && pd.type === 'switch' && pd.vtp && pd.vtp.domain === domain && pd.vtp.mode !== 'transparent' && !local.has(pd.id)) {
            local.add(pd.id); st.push(pd);
          }
        }
      }
      // le serveur de plus forte révision fait autorité
      let best = null;
      for (const s of comp) if (!best || (s.vtp.rev || 0) > (best.vtp.rev || 0)) best = s;
      if (!best) continue;
      for (const s of comp) {
        if (s === best) continue;
        s.vlans = Object.assign({ 1: 'default' }, best.vlans);
        s.vtp.rev = best.vtp.rev || 0;
      }
    }
  };

  // ---------- Guards STP ----------
  const bid = d => String(d.stpPriority).padStart(6, '0') + d.baseMac;
  P.applySwitchGuards = function () {
    let errChanged = false;
    for (const sw of Object.values(this.devices)) {
      if (sw.type !== 'switch') continue;
      for (const p of sw.portOrder) {
        const P2 = sw.ports[p];
        P2._rootInc = false;
        if (!this.portUp(sw.id, p)) continue;
        const peer = this.peerOf(sw.id, p); const pd = peer && this.devices[peer.dev];
        const peerIsSwitch = pd && pd.type === 'switch';
        // BPDU Guard : PortFast + bpduguard relié à un commutateur -> err-disabled
        if (P2.portfast && P2.bpduguard && peerIsSwitch && !P2.errDisabled) {
          P2.errDisabled = true; P2._errReason = 'bpduguard';
          this.event('warning', 'bpduguard', sw, 'Port passé en err-disabled : BPDU reçu sur un port PortFast', { port: p });
          errChanged = true;
        }
        // Root Guard : BPDU supérieur reçu d'un voisin -> root-inconsistent (bloqué)
        if (P2.guard === 'root' && peerIsSwitch) {
          const myRoot = this.devices[this._stpInfo[sw.id] && this._stpInfo[sw.id].root];
          const peerRoot = this.devices[this._stpInfo[peer.dev] && this._stpInfo[peer.dev].root];
          if (myRoot && peerRoot && bid(peerRoot) < bid(myRoot)) {
            P2._rootInc = true;
            if (!P2._rootIncLogged) { this.event('warning', 'rootguard', sw, 'Port en root-inconsistent : BPDU supérieur rejeté', { port: p }); P2._rootIncLogged = true; }
          } else P2._rootIncLogged = false;
        }
      }
    }
    return errChanged;
  };
  // Réapplique les blocages root-guard après le dernier calcul STP.
  P.enforceRootGuard = function () {
    for (const sw of Object.values(this.devices)) {
      if (sw.type !== 'switch') continue;
      for (const p of sw.portOrder) if (sw.ports[p]._rootInc) this._stp[sw.id + '|' + p] = 'blocked';
    }
  };

  // ---------- recompute : enchaîne DTP -> VTP -> agrégats -> STP -> guards ----------
  const origRecompute = P.recompute;
  P.recompute = function () {
    this.resolveDtp();
    this.computeVtp();
    this.computeBundles();
    const r = origRecompute.call(this);          // computeSTP voit les agrégats repliés
    if (this.applySwitchGuards()) {              // un BPDU guard a désactivé un port -> 2e passe
      this.computeBundles();
      origRecompute.call(this);
      this.applySwitchGuards();
    }
    this.enforceRootGuard();                      // blocages root-inconsistent sur le STP courant
    return r;
  };

  // ---------- DHCP snooping + Dynamic ARP Inspection ----------
  // Table de bindings {mac, ip, vlan, port} apprise des ACK DHCP qui transitent par le switch.
  function snoopVlan(sw, inPort, frame) {
    const P2 = sw.ports[inPort];
    return P2.mode === 'trunk' ? (frame.tag == null ? P2.native : frame.tag) : P2.vlan;
  }
  const origSwReceive = P.swReceive;
  P.swReceive = function (sw, inPort, frame) {
    const P2 = sw.ports[inPort];
    if (this.portState(sw.id, inPort) === 'up' && (sw.dhcpSnoop || sw.arpInspect)) {
      const vlan = snoopVlan(sw, inPort, frame);
      const snoopOn = sw.dhcpSnoop && (sw.dhcpSnoopVlans === 'all' || (sw.dhcpSnoopVlans || []).includes(vlan));
      const daiOn = sw.arpInspect && (sw.arpInspectVlans === 'all' || (sw.arpInspectVlans || []).includes(vlan));
      // Snooping : mémorise l'association MAC/IP annoncée par un ACK DHCP sur un port approuvé
      if (snoopOn && frame.type === 'ip' && frame.payload && frame.payload.sport === 67 && frame.payload.data && frame.payload.data.op === 'ack') {
        if (P2.dhcpTrusted) {
          sw._bindings = sw._bindings || [];
          const d = frame.payload.data;
          if (d.yiaddr && d.chaddr && !sw._bindings.some(b => b.mac === d.chaddr && b.ip === d.yiaddr)) {
            sw._bindings = sw._bindings.filter(b => b.mac !== d.chaddr).slice(-199);
            sw._bindings.push({ mac: d.chaddr, ip: d.yiaddr, vlan, port: inPort });
          }
        }
      }
      // DAI : sur un port non approuvé, l'ARP doit correspondre à un binding
      if (daiOn && frame.type === 'arp' && !P2.arpTrusted && !P2.dhcpTrusted) {
        const a = frame.payload || {};
        const ok = (sw._bindings || []).some(b => b.vlan === vlan && b.mac === a.sha && b.ip === a.spa);
        if (!ok) {
          this.event('warning', 'arp-inspection', sw, 'ARP rejeté par Dynamic ARP Inspection (aucun binding correspondant)', { port: inPort, sender: a.spa, mac: a.sha });
          return;
        }
      }
    }
    return origSwReceive.call(this, sw, inPort, frame);
  };

  // ---------- Textes pour les commandes show ----------
  function shortIf(p) { return p.replace('GigabitEthernet', 'Gi').replace('FastEthernet', 'Fa').replace('Ethernet', 'Et').replace('Serial', 'Se'); }
  P.etherSummaryText = function (sw) {
    const groups = Object.values(sw._po || {});
    if (!groups.length) return 'Aucun EtherChannel configuré.';
    let out = 'Flags:  P - agrégé (bundled)   s - en attente (standby)   D - hors service\n';
    out += 'Group  Port-channel  Protocol    Ports\n';
    for (const g of groups.sort((a, b) => a.group - b.group)) {
      const state = g.misconfig ? 'Po' + g.group + '(SD)' : g.up ? 'Po' + g.group + '(SU)' : 'Po' + g.group + '(SD)';
      const ports = g.members.map(p => shortIf(p) + (g.operational.includes(p) ? '(P)' : physDown(this, sw, p) ? '(D)' : '(s)')).join(' ');
      out += `${String(g.group).padEnd(7)}${state.padEnd(14)}${g.protocol.padEnd(12)}${ports}\n`;
    }
    if (groups.some(g => g.misconfig)) out += '\n⚠ Incohérence EtherChannel : membres incompatibles ou vers des voisins différents.';
    return out.trimEnd();
    function physDown(net, s, p) { return !NL.Net.prototype.portUp.call(net, s.id, p); }
  };
  P.vtpStatusText = function (sw) {
    const v = sw.vtp || { mode: 'server', domain: '', rev: 0, version: 2 };
    const nb = Object.keys(sw.vlans || { 1: 1 }).length;
    return `VTP Version                     : ${v.version || 2}\n` +
      `Configuration Revision          : ${v.rev || 0}\n` +
      `Number of existing VLANs        : ${nb}\n` +
      `VTP Operating Mode              : ${(v.mode || 'server').charAt(0).toUpperCase() + (v.mode || 'server').slice(1)}\n` +
      `VTP Domain Name                 : ${v.domain || '<non défini>'}`;
  };
  P.dhcpSnoopText = function (sw) {
    if (!sw.dhcpSnoop) return 'Switch DHCP snooping is disabled';
    const vl = sw.dhcpSnoopVlans === 'all' ? 'all' : (sw.dhcpSnoopVlans || []).join(',');
    const rows = (sw._bindings || []).map(b => `${b.mac.padEnd(18)}${b.ip.padEnd(16)}dhcp-snooping  ${String(b.vlan).padEnd(6)}${b.port}`);
    return `Switch DHCP snooping is enabled\nDHCP snooping is configured on VLANs: ${vl}\n\n` +
      'MacAddress          IpAddress       Type           VLAN  Interface\n' +
      '------------------  --------------  -------------  ----  -------------\n' +
      (rows.length ? rows.join('\n') : '(aucun binding appris)') +
      `\nTotal number of bindings: ${(sw._bindings || []).length}`;
  };

  G.NLS2 = { compatible, protoOf, intentOf };
})(window);
