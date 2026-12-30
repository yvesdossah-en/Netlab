/* NETLAB — IoT (objets connectés).
   Des objets IoT (capteurs : mouvement, bouton, thermomètre ; actionneurs : lampe, ventilateur,
   porte) s'enregistrent auprès d'un serveur d'enregistrement IoT (hub) joignable. Le hub porte des
   règles conditionnelles « SI <capteur> <condition> ALORS <actionneur> suit » qui pilotent l'état
   des actionneurs à chaque recalcul. L'état d'un capteur est fixé par l'utilisateur. Tout est local. */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype;
  const { inNet } = NL;

  const SENSORS = ['motion', 'button', 'thermometer', 'humidity'];
  const ACTUATORS = ['lamp', 'fan', 'door', 'siren', 'ac'];

  function evalCond(src, cmp, val) {
    if (cmp === 'on') return src.iotState === true;
    if (cmp === 'off') return src.iotState !== true;
    const a = Number(src.iotState) || 0, b = Number(val) || 0;
    if (cmp === '>') return a > b; if (cmp === '<') return a < b;
    if (cmp === '>=') return a >= b; if (cmp === '<=') return a <= b;
    if (cmp === '==') return a === b;
    return false;
  }

  P.computeIot = function () {
    const hubs = Object.values(this.devices).filter(d => d.iotHub);
    for (const h of hubs) h._iotReg = [];
    for (const d of Object.values(this.devices)) {
      if (d.type !== 'iot') continue;
      d._iotReg = null;
      const ifc = this.l3Ifaces(d)[0];
      if (!ifc || !ifc.up || !ifc.ip) continue;
      const hub = hubs.find(h => { const hi = this.l3Ifaces(h).find(i => i.up && i.ip && i.mask); return hi && (inNet(hi.ip, ifc.ip, ifc.mask) || !!d.gw); });
      if (hub) { d._iotReg = hub.id; hub._iotReg.push(d.id); }
    }
    // appliquer les règles : un actionneur suit la condition de son capteur
    for (const h of hubs) {
      for (const r of (h.iotRules || [])) {
        const src = this.devices[r.src], dst = this.devices[r.dst];
        if (!src || !dst || src._iotReg !== h.id || dst._iotReg !== h.id) continue;
        dst.iotState = evalCond(src, r.cmp, r.val);
      }
    }
  };

  const origRecompute = P.recompute;
  P.recompute = function () { const r = origRecompute.call(this); this.computeIot(); return r; };

  P.iotKindRole = function (kind) { return SENSORS.includes(kind) ? 'sensor' : ACTUATORS.includes(kind) ? 'actuator' : 'sensor'; };
  P.iotHubText = function (dev) {
    const reg = (dev._iotReg || []).map(id => { const d = this.devices[id]; return `  • ${d.name} [${d.iotKind}] : ${typeof d.iotState === 'number' ? d.iotState : (d.iotState ? 'ON' : 'OFF')}`; });
    const rules = (dev.iotRules || []).map((r, i) => { const s = this.devices[r.src], d = this.devices[r.dst]; return `  ${i + 1}. SI ${s ? s.name : r.src} ${r.cmp} ${r.val !== undefined ? r.val : ''} → ${d ? d.name : r.dst} suit`; });
    return `Registre IoT — ${dev.name}\nObjets enregistrés : ${(dev._iotReg || []).length}\n` + (reg.join('\n') || '  (aucun)') + '\nRègles :\n' + (rules.join('\n') || '  (aucune)');
  };

  G.NLW16 = { SENSORS, ACTUATORS, evalCond };
})(window);
