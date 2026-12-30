/* NETLAB — Services & sécurité.
   NTP (synchronisation d'horloge), 802.1X + AAA/RADIUS (contrôle d'accès au port),
   Syslog (journalisation), SNMP (config), FTP/TFTP (services serveur). Tout est simulé en local. */
(function (G) {
  'use strict';
  const { NL } = G, P = NL.Net.prototype;
  const { inNet } = NL;

  // Atteignabilité L3 simplifiée (sans émettre de paquet) : adresse locale, connectée, ou route connue.
  P._reach = function (dev, ip) {
    if (this.ownsIP(dev, ip)) return true;
    if (this.l3Ifaces(dev).some(i => i.up && i.ip && i.mask && inNet(ip, i.ip, i.mask))) return true;
    try { return !!this.lookup(dev, ip); } catch (e) { return false; }
  };

  // ================= NTP =================
  // Un maître est source de temps ; un client se synchronise s'il atteint une source synchronisée.
  P.computeNtp = function () {
    const devs = Object.values(this.devices).filter(d => d.ntp);
    for (const d of devs) { d._ntpSync = false; d._ntpStratum = null; }
    for (const d of devs) if (d.ntp.master) { d._ntpSync = true; d._ntpStratum = d.ntp.stratum || 8; }
    // propagation en chaîne (au plus N passes)
    for (let pass = 0; pass < devs.length + 1; pass++) {
      let changed = false;
      for (const d of devs) {
        if (d._ntpSync || !d.ntp.server) continue;
        const srv = Object.values(this.devices).find(x => this.ownsIP(x, d.ntp.server));
        if (srv && srv._ntpSync && this._reach(d, d.ntp.server)) {
          d._ntpSync = true; d._ntpStratum = (srv._ntpStratum || 8) + 1; changed = true;
        }
      }
      if (!changed) break;
    }
  };
  P.ntpStatusText = function (dev) {
    if (!dev.ntp) return 'Clock is unsynchronized, no reference clock.';
    if (dev._ntpSync) return `Clock is synchronized, stratum ${dev._ntpStratum}, reference is ${dev.ntp.master ? 'local (maître)' : dev.ntp.server}\nnominal freq is 250.0000 Hz, actual freq is 250.0000 Hz`;
    return `Clock is unsynchronized, stratum 16, no reference clock\n` + (dev.ntp.server ? `serveur configuré ${dev.ntp.server} injoignable ou non synchronisé` : 'aucun serveur configuré');
  };
  P.ntpAssocText = function (dev) {
    if (!dev.ntp) return 'Aucune association NTP.';
    const rows = [];
    if (dev.ntp.master) rows.push(`*127.127.1.1      .LOCL.           ${dev._ntpStratum || 8}   l    -    64  377    0.00`);
    if (dev.ntp.server) rows.push(`${dev._ntpSync ? '*' : '~'}${dev.ntp.server.padEnd(16)} .INIT.           ${dev._ntpSync ? (dev._ntpStratum - 1) : 16}   u   32    64  ${dev._ntpSync ? '377' : '  0'}    0.00`);
    return '  address         ref clock        st   when poll reach  delay\n' + (rows.join('\n') || '(aucune)');
  };

  // ================= 802.1X + AAA/RADIUS =================
  // Port d'accès en 'auto' : autorisé seulement si le commutateur a aaa + un serveur RADIUS et dot1x global.
  P.dot1xReady = function (sw) { return !!(sw.dot1xSys && sw.aaaDot1x && sw.radius && sw.radius.length); };
  P.portAuthorized = function (sw, port) {
    const P2 = sw.ports[port];
    if (!P2 || !P2.dot1x || P2.dot1x === 'force-authorized') return true;
    if (P2.dot1x === 'force-unauthorized') return false;
    // 'auto' : autorisé si l'authentification est opérationnelle et l'équipement raccordé est un hôte
    const peer = this.peerOf(sw.id, port);
    const pd = peer && this.devices[peer.dev];
    return this.dot1xReady(sw) && pd && NL.isHost(pd.type);
  };
  const origSwReceive = P.swReceive;
  P.swReceive = function (sw, inPort, frame) {
    const P2 = sw.ports[inPort];
    if (P2 && P2.dot1x && P2.dot1x !== 'force-authorized' && this.portState(sw.id, inPort) === 'up' && !this.portAuthorized(sw, inPort)) {
      this.event('warning', 'dot1x', sw, 'Trame rejetée : port non autorisé (802.1X)', { port: inPort });
      return; // port non autorisé : aucune donnée ne passe
    }
    return origSwReceive.call(this, sw, inPort, frame);
  };
  P.dot1xText = function (sw) {
    const rows = [];
    for (const p of sw.portOrder) {
      const P2 = sw.ports[p]; if (!P2.dot1x) continue;
      rows.push(`${(NL.shortIf ? NL.shortIf(p) : p).padEnd(14)}${P2.dot1x.padEnd(20)}${this.portAuthorized(sw, p) ? 'AUTHORIZED' : 'UNAUTHORIZED'}`);
    }
    return `Sysauthcontrol           ${sw.dot1xSys ? 'Enabled' : 'Disabled'}\nAAA/RADIUS prêt          ${this.dot1xReady(sw) ? 'Oui' : 'Non'}\n\n` +
      (rows.length ? 'Interface     Control             State\n' + rows.join('\n') : 'Aucun port en 802.1X.');
  };

  // ================= Syslog (show logging) =================
  P.loggingText = function (dev) {
    const buf = (this.securityLog || []).filter(e => e.device === dev.id);
    const head = `Syslog logging: enabled\n  Console logging: level debugging\n  Buffer logging: level ${dev.loggingTrap || 'debugging'}\n  Trap logging: ${dev.loggingHost ? 'host ' + dev.loggingHost : 'désactivé'}\n\nLog Buffer :`;
    const lines = buf.slice(-50).map(e => {
      const t = (e.time || '').slice(11, 19);
      const sev = e.level === 'warning' ? 4 : e.level === 'error' ? 3 : 6;
      return `*${t}: %${(e.category || 'LOG').toUpperCase()}-${sev}: ${e.message}${e.details && e.details.port ? ' (' + e.details.port + ')' : ''}`;
    });
    return head + '\n' + (lines.length ? lines.join('\n') : '(journal vide)');
  };

  // ================= SNMP (config + show) =================
  P.snmpText = function (dev) {
    const s = dev.snmp;
    if (!s || (!s.communities && !s.host)) return 'SNMP agent non configuré.';
    let out = `Contact: ${s.contact || ''}\nLocation: ${s.location || ''}\n`;
    out += 'Communautés:\n' + (Object.entries(s.communities || {}).map(([c, m]) => `  ${c} (${m})`).join('\n') || '  (aucune)');
    if (s.host) out += `\nHôte de trappes: ${s.host}`;
    return out;
  };

  // ================= FTP / TFTP (services serveur) =================
  const origTcpOpen = P.tcpOpen;
  P.tcpOpen = function (dev, port) {
    if (NL.isHost(dev.type) && dev.services) {
      if (port === 21 && dev.services.ftp && dev.services.ftp.on) return true;
      if (port === 69 && dev.services.tftp && dev.services.tftp.on) return true; // représentation TCP pédagogique
    }
    return origTcpOpen.call(this, dev, port);
  };

  // ================= recompute : ajoute NTP =================
  const origRecompute = P.recompute;
  P.recompute = function () { const r = origRecompute.call(this); this.computeNtp(); return r; };

  G.NLW4 = {};
})(window);
