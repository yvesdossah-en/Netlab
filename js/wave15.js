/* NETLAB — VoIP / téléphonie (Cisco CME simplifié).
   Un routeur avec telephony-service (source-address + ephone-dn) sert de Call Manager Express.
   Les téléphones IP qui l'atteignent s'enregistrent et obtiennent une extension (ephone-dn libre).
   Un appel aboutit si le numéro appelé correspond à un autre téléphone enregistré et actif.
   Tout est simulé en local (pas de SCCP/SIP ni de média RTP réels). */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype;
  const { inNet } = NL;

  P.computeVoip = function () {
    const cmes = Object.values(this.devices).filter(d => d.type === 'router' && d.telephony && d.telephony.on && d.telephony.source);
    for (const c of cmes) c._reg = {};
    for (const ph of Object.values(this.devices)) {
      if (ph.type !== 'phone') continue;
      ph._ext = null; ph._cme = null;
      const ifc = this.l3Ifaces(ph)[0];
      if (!ifc || !ifc.up || !ifc.ip) continue;
      const cme = cmes.find(c => inNet(c.telephony.source, ifc.ip, ifc.mask) || !!ph.gw);
      if (!cme) continue;
      const used = new Set(Object.values(cme._reg));
      const dn = (cme.telephony.dns || []).find(d => d.ext && !used.has(d.ext));
      if (!dn) continue;
      cme._reg[ph.id] = dn.ext; ph._ext = dn.ext; ph._cme = cme.id;
    }
  };

  P.voipCall = function (fromId, ext) {
    const from = this.devices[fromId];
    if (!from || from.type !== 'phone' || !from._ext) return { status: 'not-registered', msg: 'téléphone non enregistré auprès d\'un CME' };
    ext = String(ext).trim();
    if (ext === from._ext) return { status: 'busy', msg: 'vous ne pouvez pas vous appeler vous-même' };
    const peer = Object.values(this.devices).find(p => p.type === 'phone' && p._ext === ext && p._cme && p.powered !== false);
    if (!peer) return { status: 'unreachable', msg: 'numéro inconnu ou poste non enregistré' };
    if (peer._cme !== from._cme) return { status: 'unreachable', msg: 'poste géré par un autre CME' };
    return { status: 'connected', peer: peer.name, ext };
  };

  const origRecompute = P.recompute;
  P.recompute = function () { const r = origRecompute.call(this); this.computeVoip(); return r; };

  P.voipStatusText = function (dev) {
    if (dev.type === 'phone') return dev._ext ? `Téléphone ${dev.name} — poste ${dev._ext} (enregistré auprès de ${this.devices[dev._cme].name})` : 'Non enregistré (vérifier IP, joignabilité du CME et extensions disponibles)';
    if (dev.type === 'router' && dev.telephony) {
      const reg = dev._reg || {};
      const dns = (dev.telephony.dns || []).map(d => `  DN ${d.tag}: poste ${d.ext || '(non défini)'}${Object.values(reg).includes(d.ext) ? ' — enregistré' : ''}`);
      return `CME (telephony-service)\n  Source : ${dev.telephony.source || '(non définie)'}\n  Téléphones enregistrés : ${Object.keys(reg).length}\n` + (dns.join('\n') || '  (aucun ephone-dn)');
    }
    return 'Pas un équipement de téléphonie.';
  };

  G.NLW15 = {};
})(window);
