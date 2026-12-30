/* NETLAB — VPN IPsec site-à-site (ISAKMP/IKE + crypto map).
   Modélisation de l'ÉTAT des associations de sécurité : une SA monte (QM_IDLE) si, entre deux
   pairs, la destination est joignable, les crypto maps se pointent mutuellement, les clés
   pré-partagées concordent, les transform-sets sont compatibles et une politique ISAKMP existe
   des deux côtés. Pas de chiffrement réel du payload (le trafic circule déjà via le routage) :
   c'est la partie pédagogiquement utile (négociation, concordance, diagnostic d'état). */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype;

  function sortedParams(t) { return t && t.params ? t.params.slice().sort().join(',') : ''; }

  P.computeIpsec = function () {
    const routers = Object.values(this.devices).filter(d => d.type === 'router' && d.crypto);
    for (const r of routers) r._ipsecSa = [];
    for (const r of routers) {
      const cr = r.crypto;
      for (const ifKey of Object.keys(cr.applied || {})) {
        const ifc = this.l3Ifaces(r).find(i => i.key === ifKey);
        if (!ifc || !ifc.up || !ifc.ip) continue;
        const map = cr.maps[cr.applied[ifKey]];
        if (!map || !map.peer) continue;
        const sa = { peer: map.peer, local: ifc.ip, iface: ifKey, transform: map.transform, acl: map.acl, up: false, state: 'MM_NO_STATE', encaps: 0, decaps: 0 };
        const reachable = this._reach(r, map.peer);
        const peerR = Object.values(this.devices).find(x => x.type === 'router' && x.crypto && this.ownsIP(x, map.peer));
        let recip = null;
        if (peerR) for (const pk of Object.keys(peerR.crypto.applied || {})) { const pm = peerR.crypto.maps[peerR.crypto.applied[pk]]; if (pm && pm.peer === ifc.ip) { recip = pm; break; } }
        const keyA = (cr.keys || {})[map.peer], keyB = peerR ? (peerR.crypto.keys || {})[ifc.ip] : null;
        const keysOK = !!keyA && !!keyB && keyA === keyB;
        const tA = cr.transforms[map.transform], tB = (peerR && recip) ? peerR.crypto.transforms[recip.transform] : null;
        const tOK = !!tA && !!tB && sortedParams(tA) === sortedParams(tB);
        const polA = Object.keys(cr.policies || {}).length > 0, polB = peerR ? Object.keys(peerR.crypto.policies || {}).length > 0 : false;
        if (reachable && recip && keysOK && tOK && polA && polB) { sa.up = true; sa.state = 'QM_IDLE'; sa.encaps = 4; sa.decaps = 4; }
        else if (reachable && recip) sa.state = 'MM_ACTIVE'; // négociation en cours ou échec (clé/transform/politique)
        sa.reason = sa.up ? '' : !reachable ? 'pair injoignable' : !recip ? 'pas de crypto map réciproque sur le pair' : !keysOK ? 'clés pré-partagées non concordantes' : !tOK ? 'transform-sets incompatibles' : (!polA || !polB) ? 'politique ISAKMP manquante' : 'incomplet';
        r._ipsecSa.push(sa);
      }
    }
  };

  const origRecompute = P.recompute;
  P.recompute = function () { const r = origRecompute.call(this); this.computeIpsec(); return r; };

  P.isakmpSaText = function (dev) {
    const sas = dev._ipsecSa || [];
    if (!sas.length) return 'IPv4 Crypto ISAKMP SA\n(aucune association — appliquer une crypto map à une interface)';
    let out = 'IPv4 Crypto ISAKMP SA\ndst             src             state           conn-id status\n';
    out += sas.map((s, i) => `${s.peer.padEnd(16)}${s.local.padEnd(16)}${s.state.padEnd(16)}${1001 + i}    ${s.up ? 'ACTIVE' : 'DOWN'}`).join('\n');
    const dn = sas.filter(s => !s.up);
    if (dn.length) out += '\n\nSA non établies :\n' + dn.map(s => `  → ${s.peer} : ${s.reason}`).join('\n');
    return out;
  };
  P.ipsecSaText = function (dev) {
    const sas = dev._ipsecSa || [];
    if (!sas.length) return 'Aucune crypto map appliquée à une interface.';
    return sas.map(s => {
      const aclTxt = s.acl ? ' (ACL ' + s.acl + ')' : '';
      return `interface: ${s.iface}\n` +
        `   Crypto map tag: ${dev.crypto.applied[s.iface]}, local addr ${s.local}\n` +
        `   peer ${s.peer} port 500${aclTxt}\n` +
        `   transform: ${s.transform || '(non défini)'}\n` +
        `   état: ${s.up ? 'ACTIF (QM_IDLE)' : 'INACTIF — ' + s.reason}\n` +
        `   #pkts encaps: ${s.encaps}, #pkts decaps: ${s.decaps}`;
    }).join('\n\n');
  };
  P.cryptoMapText = function (dev) {
    const cr = dev.crypto;
    if (!cr || !Object.keys(cr.maps || {}).length) return 'Aucune crypto map configurée.';
    return Object.values(cr.maps).map(m => {
      const appliedOn = Object.keys(cr.applied || {}).filter(k => cr.applied[k] === m.name);
      return `Crypto Map "${m.name}" ${m.seq || 10} ipsec-isakmp\n` +
        `   Peer = ${m.peer || '(non défini)'}\n` +
        `   Transform sets={ ${m.transform || '(non défini)'} }\n` +
        `   Match address = ${m.acl || '(non défini)'}\n` +
        `   Interfaces using crypto map: ${appliedOn.join(', ') || '(aucune)'}`;
    }).join('\n\n');
  };

  G.NLW6 = {};
})(window);
