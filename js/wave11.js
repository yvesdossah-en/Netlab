/* NETLAB — NetFlow (observation de flux).
   Les interfaces en « ip flow ingress » enregistrent les flux IP (src/dst/proto/ports) qui les
   traversent. show ip cache flow liste les flux observés. Export configurable (destination/version).
   Tout est simulé en local (pas d'envoi réel de datagrammes NetFlow). */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype;

  const origL3Handle = P.l3Handle;
  P.l3Handle = function (dev, ifc, frame) {
    if (dev.type === 'router' && frame && frame.type === 'ip' && frame.payload && ifc && dev.ports[ifc.key] && dev.ports[ifc.key].flowIngress) {
      const p = frame.payload;
      const key = `${p.src}|${p.dst}|${p.proto}|${p.sport || 0}|${p.dport || 0}`;
      dev._flows = dev._flows || {};
      const f = dev._flows[key] || (dev._flows[key] = { srcIf: ifc.key, src: p.src, dst: p.dst, proto: p.proto, sport: p.sport || 0, dport: p.dport || 0, pkts: 0 });
      f.pkts++;
      const keys = Object.keys(dev._flows); if (keys.length > 200) delete dev._flows[keys[0]];
    }
    return origL3Handle.call(this, dev, ifc, frame);
  };

  P.netflowText = function (dev) {
    const flows = Object.values(dev._flows || {});
    const pr = { icmp: '01', tcp: '06', udp: '11' };
    const exp = dev.flowExport ? `Exporting flows to ${dev.flowExport.dst} (${dev.flowExport.port || 9996})\nVersion ${dev.flowExport.version || 9}\n\n` : '';
    const head = 'SrcIf         SrcIPaddress    DstIf         DstIPaddress    Pr SrcP DstP  Pkts\n';
    const rows = flows.map(f => `${(NL.shortIf ? NL.shortIf(f.srcIf) : f.srcIf).padEnd(14)}${f.src.padEnd(16)}${'—'.padEnd(14)}${f.dst.padEnd(16)}${(pr[f.proto] || '00')}  ${String(f.sport).padEnd(5)}${String(f.dport).padEnd(5)}${f.pkts}`);
    return exp + 'IP packet size distribution (simulation)\n\n' + head + (rows.join('\n') || '(aucun flux observé — activer « ip flow ingress » puis générer du trafic)') + `\n\nFlux actifs : ${flows.length}`;
  };

  G.NLW11 = {};
})(window);
