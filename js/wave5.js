/* NETLAB — Tunnels GRE (IP sur IP).
   Une interface Tunnel est une interface L3 logique : montée si le réseau sous-jacent
   atteint la destination du tunnel. Les paquets routés vers le tunnel sont encapsulés
   (IP externe src=source, dst=destination, proto gre) et remis au pair, qui les décapsule.
   Tout est simulé en local ; garde anti-récursion pour éviter le routage récursif. */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype;

  const origL3Ifaces = P.l3Ifaces;

  // Résout l'adresse source du tunnel (IP littérale ou nom d'interface), si elle est locale et up.
  P._tunnelSrc = function (dev, t, base) {
    base = base || origL3Ifaces.call(this, dev);
    if (!t.src) return null;
    if (/\d+\.\d+\.\d+\.\d+/.test(t.src)) { const i = base.find(x => x.ip === t.src && x.up); return i ? t.src : null; }
    const i = base.find(x => x.key === t.src || x.key.toLowerCase() === t.src.toLowerCase());
    return i && i.up && i.ip ? i.ip : null;
  };

  // Tunnel opérationnel : adresse/masque/destination définis, source locale valide,
  // sous-jacent routable vers la destination SANS repasser par un tunnel (anti-récursion).
  P._tunnelUp = function (dev, t, base) {
    if (t.shutdown || !t.ip || !t.mask || !t.dst) return false;
    if (!this._tunnelSrc(dev, t, base)) return false;
    this._inTunnelCalc = true;
    let r; try { r = this.lookup(dev, t.dst); } finally { this._inTunnelCalc = false; }
    if (!r || !r.iface || r.iface.tunnel) return false;
    // anti-récursion : la destination ne doit pas se résoudre via le sous-réseau du tunnel lui-même
    if (r.nh && t.ip && t.mask && NL.inNet(r.nh, t.ip, t.mask)) return false;
    return true;
  };

  P.l3Ifaces = function (dev) {
    const base = origL3Ifaces.call(this, dev);
    if (dev.type !== 'router' || !dev.tunnels || this._inTunnelCalc) return base;
    for (const key of Object.keys(dev.tunnels)) {
      const t = dev.tunnels[key];
      base.push({ key, ip: t.ip, mask: t.mask, mac: dev.baseMac, port: null, vlan: null, native: false, up: this._tunnelUp(dev, t, base), tunnel: t, cost: 1 });
    }
    return base;
  };

  // Encapsulation : un paquet routé vers une interface Tunnel part dans une IP externe.
  const origIpSend = P.ipSend;
  P.ipSend = function (dev, pkt, outKey) {
    if (dev.type === 'router' && dev.tunnels && pkt.proto !== 'gre' && pkt.dst && pkt.dst !== '255.255.255.255' && !this.ownsIP(dev, pkt.dst)) {
      const r = this.lookup(dev, pkt.dst);
      if (r && r.iface && r.iface.tunnel) {
        const t = r.iface.tunnel, src = this._tunnelSrc(dev, t);
        if (src) {
          if (!pkt.src) pkt.src = r.iface.ip; // source interne = IP du tunnel (sinon pas de réponse)
          const outer = { src, dst: t.dst, ttl: 255, proto: 'gre', gre: { proto: 'ip' }, payload: pkt };
          return origIpSend.call(this, dev, outer);
        }
        return 'noroute'; // tunnel non opérationnel
      }
    }
    return origIpSend.call(this, dev, pkt, outKey);
  };

  // Décapsulation : un paquet GRE à destination locale est ouvert et le paquet interne est traité
  // comme s'il arrivait par l'interface Tunnel correspondante.
  const origLocal = P.local;
  P.local = function (dev, ifc, pkt) {
    if (pkt.proto === 'gre' && pkt.payload && dev.tunnels) {
      const t = Object.values(dev.tunnels).find(x => x.dst === pkt.src && this._tunnelSrc(dev, x) === pkt.dst);
      const tun = t ? this.l3Ifaces(dev).find(i => i.tunnel === t) : null;
      this.l3Handle(dev, tun || ifc, { type: 'ip', payload: pkt.payload });
      return;
    }
    return origLocal.call(this, dev, ifc, pkt);
  };

  // Étiquette de capture pour les trames GRE
  const origKind = P.kind;
  if (origKind) P.kind = function (f) { if (f && f.type === 'ip' && f.payload && f.payload.proto === 'gre') return 'gre'; return origKind.call(this, f); };

  P.tunnelBriefText = function (dev) {
    if (!dev.tunnels || !Object.keys(dev.tunnels).length) return 'Aucune interface Tunnel.';
    const rows = Object.values(dev.tunnels).map(t => `${t.name.padEnd(10)}${(t.ip || 'non défini').padEnd(16)}src ${t.src || '-'} → dst ${t.dst || '-'}   ${this._tunnelUp(dev, t) ? 'up/up' : 'up/down'}`);
    return 'Interface  IP               Tunnel                         État\n' + rows.join('\n');
  };

  G.NLW5 = {};
})(window);
