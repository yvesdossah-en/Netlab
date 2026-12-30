/* NETLAB — IPsec : plan de données (protection du trafic intéressant).
   Le trafic correspondant à l'ACL crypto d'une crypto map est encapsulé (ESP) vers le pair quand
   la SA est montée (QM_IDLE) ; si la SA est tombée, ce trafic est REJETÉ (jamais envoyé en clair),
   même si une route existe. Le pair décapsule et remet le paquet interne. Compteurs encaps/decaps
   réels. Le chiffrement lui-même est symbolique (pas de transformation binaire). */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype;
  const { inNet, wildToMask } = NL;

  function aclMatch(dev, name, pkt) {
    const acl = dev.acls && dev.acls[name]; if (!acl) return false;
    for (const e of acl) {
      if (e.action !== 'permit') continue;
      const srcOk = e.src === 'any' || inNet(pkt.src, e.src, wildToMask(e.swild || '0.0.0.0'));
      const dstOk = !e.dst || e.dst === 'any' || inNet(pkt.dst, e.dst, wildToMask(e.dwild || '0.0.0.0'));
      if (srcOk && dstOk) return true;
    }
    return false;
  }

  // Trouve une SA dont l'ACL crypto correspond au paquet (montée ou non).
  P._ipsecMatch = function (dev, pkt) {
    for (const sa of (dev._ipsecSa || [])) if (sa.acl && aclMatch(dev, sa.acl, pkt)) return sa;
    return null;
  };
  P._ipsecCount = function (dev, peer, dir) {
    dev._ipsecCount = dev._ipsecCount || {};
    const c = dev._ipsecCount[peer] || (dev._ipsecCount[peer] = { enc: 0, dec: 0 });
    if (dir === 'enc') c.enc++; else c.dec++;
  };

  const origIpSend = P.ipSend;
  P.ipSend = function (dev, pkt, outKey) {
    if (dev.type === 'router' && dev.crypto && pkt.proto !== 'esp' && pkt.proto !== 'gre' && pkt.dst && pkt.dst !== '255.255.255.255' && !this.ownsIP(dev, pkt.dst)) {
      const sa = this._ipsecMatch(dev, pkt);
      if (sa) {
        if (!sa.up) return 'noroute'; // trafic intéressant mais SA down → rejeté (pas en clair)
        if (!pkt.src) pkt.src = sa.local;
        this._ipsecCount(dev, sa.peer, 'enc');
        const outer = { src: sa.local, dst: sa.peer, ttl: 255, proto: 'esp', esp: { spi: 256 }, payload: pkt };
        return origIpSend.call(this, dev, outer);
      }
    }
    return origIpSend.call(this, dev, pkt, outKey);
  };

  const origLocal = P.local;
  P.local = function (dev, ifc, pkt) {
    if (pkt.proto === 'esp' && pkt.payload) {
      this._ipsecCount(dev, pkt.src, 'dec');
      this.l3Handle(dev, ifc, { type: 'ip', payload: pkt.payload });
      return;
    }
    return origLocal.call(this, dev, ifc, pkt);
  };

  // Reporte les compteurs réels dans les SA après recalcul (pour show crypto ipsec sa).
  const origRecompute = P.recompute;
  P.recompute = function () {
    const r = origRecompute.call(this);
    for (const d of Object.values(this.devices)) {
      if (d.type !== 'router' || !d._ipsecSa) continue;
      for (const sa of d._ipsecSa) { const c = (d._ipsecCount || {})[sa.peer]; if (c) { sa.encaps = c.enc; sa.decaps = c.dec; } }
    }
    return r;
  };

  G.NLW13 = {};
})(window);
