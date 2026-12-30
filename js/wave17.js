/* NETLAB — OT / industriel (automate PLC + Modbus TCP).
   Un automate programmable (PLC) lit les capteurs industriels et pilote les actionneurs via Modbus
   TCP (port 502). La logique (type échelle) : « SI <entrée> <condition> ALORS <sortie> suit ».
   Le contrôle n'opère que si le PLC atteint l'équipement sur le réseau et que le Modbus y est actif
   — couper le lien ou désactiver Modbus interrompt la commande. Tout est simulé en local. */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype;
  const { inNet } = NL;
  const evalCond = (G.NLW16 && G.NLW16.evalCond) || function () { return false; };
  const OT_SENSORS = ['level', 'pressure', 'flow', 'tempsensor'];
  const OT_ACTUATORS = ['valve', 'pump', 'motor', 'conveyor'];

  // Rôles industriels (complète la détection IoT).
  const origRole = P.iotKindRole;
  P.iotKindRole = function (kind) {
    if (OT_SENSORS.includes(kind)) return 'sensor';
    if (OT_ACTUATORS.includes(kind)) return 'actuator';
    return origRole ? origRole.call(this, kind) : 'sensor';
  };

  // Modbus TCP (502) ouvert sur les équipements industriels/IoT qui l'exposent.
  const origTcpOpen = P.tcpOpen;
  P.tcpOpen = function (dev, port) {
    if (port === 502 && (dev.type === 'iot' || dev.type === 'plc') && dev.modbus !== false) return true;
    return origTcpOpen.call(this, dev, port);
  };

  P._otReach = function (plc, dev, pifc) {
    const ifc = this.l3Ifaces(dev)[0];
    if (!ifc || !ifc.up || !ifc.ip || dev.modbus === false) return false;
    return inNet(ifc.ip, pifc.ip, pifc.mask) || !!plc.gw;
  };

  P.computeOt = function () {
    for (const plc of Object.values(this.devices)) {
      if (plc.type !== 'plc') continue;
      plc._otStatus = [];
      const pifc = this.l3Ifaces(plc)[0];
      if (!pifc || !pifc.up || !pifc.ip) continue;
      for (const r of (plc.plcRules || [])) {
        const src = this.devices[r.src], dst = this.devices[r.dst];
        if (!src || !dst) continue;
        const okSrc = this._otReach(plc, src, pifc), okDst = this._otReach(plc, dst, pifc);
        if (!okSrc || !okDst) { plc._otStatus.push({ src, dst, ok: false }); continue; }
        dst.iotState = evalCond(src, r.cmp, r.val);
        plc._otStatus.push({ src, dst, ok: true, on: dst.iotState });
      }
    }
  };

  const origRecompute = P.recompute;
  P.recompute = function () { const r = origRecompute.call(this); this.computeOt(); return r; };

  P.plcText = function (plc) {
    const rules = (plc.plcRules || []).map((r, i) => { const s = this.devices[r.src], d = this.devices[r.dst]; const st = (plc._otStatus || [])[i]; return `  ${i + 1}. SI ${s ? s.name : r.src} ${r.cmp} ${r.val !== undefined ? r.val : ''} → ${d ? d.name : r.dst} ${st ? (st.ok ? '[OK ' + (st.on ? 'ON' : 'OFF') + ']' : '[Modbus injoignable]') : ''}`; });
    return `Automate ${plc.name} — Modbus TCP/502\nLogique :\n` + (rules.join('\n') || '  (aucune règle)');
  };

  G.NLW17 = { OT_SENSORS, OT_ACTUATORS };
})(window);
