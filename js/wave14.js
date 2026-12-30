/* NETLAB — Wi-Fi (sans fil).
   Un point d'accès (AP) est un commutateur de sous-type 'ap' : il réutilise toute la logique L2
   (pont, apprentissage MAC, VLAN). L'association sans fil crée des liens virtuels « wireless »
   entre le port d'un client et un port radio libre de l'AP, reconstruits à chaque recalcul et
   exclus de la sauvegarde. Un AP autonome diffuse ses propres SSID ; un AP léger (lightweight)
   hérite des SSID d'un contrôleur WLC présent sur le réseau (CAPWAP simplifié). Tout est local. */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype;
  const isAp = d => d.type === 'switch' && d.subtype === 'ap';
  const isWlc = d => d.type === 'switch' && d.subtype === 'wlc';

  // SSID effectivement diffusés par un AP (locaux, ou hérités d'un WLC pour un AP léger).
  P.apSsids = function (ap) {
    if (ap.mode === 'lightweight') {
      const wlc = Object.values(this.devices).find(d => isWlc(d) && d.powered !== false && Object.values(d.ports).some(p => p.link));
      ap._wlcJoined = !!wlc;
      return wlc ? (wlc.ssids || []) : [];
    }
    ap._wlcJoined = false;
    return ap.ssids || [];
  };

  P.computeWifi = function () {
    // 1. retirer les liens sans fil précédents
    for (const id of Object.keys(this.links)) {
      const L = this.links[id];
      if (L.cable === 'wireless') { for (const e of [L.a, L.b]) { const d = this.devices[e.dev]; if (d && d.ports[e.port]) d.ports[e.port].link = null; } delete this.links[id]; }
    }
    // 2. associer chaque client sans fil à un AP diffusant son SSID (PSK concordante)
    for (const h of Object.values(this.devices)) {
      if (!NL.isHost(h.type)) continue;
      h._assocAp = null; h._assocSsid = null;
      if (!h.wifiSSID || h.powered === false || (h.os && !h.os.installed)) continue;
      let ap = null, ssid = null;
      for (const d of Object.values(this.devices)) {
        if (!isAp(d) || d.powered === false) continue;
        const s = this.apSsids(d).find(x => x.name === h.wifiSSID && (x.psk || '') === (h.wifiPsk || ''));
        if (s) { ap = d; ssid = s; break; }
      }
      if (!ap) continue;
      const free = ap.portOrder.find(p => !ap.ports[p].link);
      if (!free) continue;
      const L = { id: NL.uid('l'), a: { dev: h.id, port: h.portOrder[0] }, b: { dev: ap.id, port: free }, cable: 'wireless', wireless: true };
      this.links[L.id] = L; h.ports[h.portOrder[0]].link = L.id; ap.ports[free].link = L.id;
      ap.ports[free].mode = 'access'; ap.ports[free].vlan = ssid.vlan || 1;
      h._assocAp = ap.id; h._assocSsid = ssid.name;
    }
  };

  const origLinkUp = P.linkUp;
  P.linkUp = function (L) {
    if (L && L.cable === 'wireless') {
      const a = this.devices[L.a.dev], b = this.devices[L.b.dev];
      if (!a || !b || a.powered === false || b.powered === false) return false;
      return !a.ports[L.a.port].shutdown && !b.ports[L.b.port].shutdown;
    }
    return origLinkUp.call(this, L);
  };

  // Les liens sans fil (virtuels) ne sont pas sauvegardés : ils sont reconstruits au chargement.
  const origToJSON = P.toJSON;
  P.toJSON = function () {
    const o = origToJSON.call(this);
    if (o.links) for (const id of Object.keys(o.links)) if (o.links[id].wireless) delete o.links[id];
    const live = new Set(Object.keys(o.links || {}));
    for (const d of Object.values(o.devices || {})) for (const p of Object.keys(d.ports || {})) if (d.ports[p].link && !live.has(d.ports[p].link)) d.ports[p].link = null;
    return o;
  };

  const origRecompute = P.recompute;
  P.recompute = function () { this.computeWifi(); return origRecompute.call(this); };

  P.wifiStatusText = function (dev) {
    if (isAp(dev)) {
      const ssids = this.apSsids(dev);
      const clients = Object.values(this.devices).filter(h => h._assocAp === dev.id);
      return `Point d'accès ${dev.name} — mode ${dev.mode === 'lightweight' ? 'léger (WLC ' + (dev._wlcJoined ? 'joint' : 'non joint') + ')' : 'autonome'}\n` +
        'SSID diffusés :\n' + (ssids.map(s => `  • ${s.name}  (VLAN ${s.vlan || 1}${s.psk ? ', WPA2' : ', ouvert'})`).join('\n') || '  (aucun)') +
        `\nClients associés : ${clients.length}` + (clients.length ? '\n' + clients.map(c => `  ${c.name} → ${c._assocSsid}`).join('\n') : '');
    }
    if (NL.isHost(dev.type)) return dev._assocAp ? `Associé à ${this.devices[dev._assocAp].name} (SSID ${dev._assocSsid})` : (dev.wifiSSID ? `SSID « ${dev.wifiSSID} » : aucun AP joignable` : 'Wi-Fi non configuré');
    return 'Pas un équipement Wi-Fi.';
  };

  G.NLWIFI = { isAp, isWlc };
})(window);
