// NetLab — Services réseau : DHCP (serveur hôte) et DNS.
// Oracle : on vérifie les PARAMÈTRES obtenus (adresse, masque, passerelle, DNS) et l'ÉTAT de l'échange
// (bail lié, serveur source), ainsi que la résolution DNS — jamais seulement un ping.
export const name = 'Services réseau (DHCP serveur + DNS)';
export default async function (pg) {
  const raw = await pg.evaluate(() => {
    const NL = window.NL, out = [];
    const conv = n => { for (let i = 0; i < 8; i++) n.recompute(); };
    const P = (name, exp, got, d) => out.push({ name, exp, got: got, d: d || '' });
    const inNet = (ip, net, mask) => NL.inNet(ip, net, mask);

    // ---- Montage commun : SRV (serveur DHCP+DNS) — SW — clients ----
    function build(poolMax) {
      const n = new NL.Net();
      const srv = n.addDevice('server', 0, 0, 'SRV');
      const sw = n.addDevice('switch', 0, 1, 'SW');
      Object.assign(srv, { ipMode: 'static', ip: '192.168.10.1', mask: '255.255.255.0', gw: '', dns: '' });
      srv.os = { installed: true };
      srv.services.dhcp.installed = true; srv.services.dhcp.on = true;
      srv.services.dhcp.pools = [{ name: 'LAN', gw: '192.168.10.254', dns: '192.168.10.1', start: '192.168.10.100', mask: '255.255.255.0', max: poolMax || 50 }];
      srv.services.dns.installed = true; srv.services.dns.on = true;
      srv.services.dns.records = [
        { name: 'srv.lab', type: 'A', ip: '192.168.10.1' },
        { name: 'www.lab', type: 'CNAME', ip: 'srv.lab' }
      ];
      n.connect(srv.id, srv.portOrder[0], sw.id, 'FastEthernet0/1', 'auto');
      return { n, srv, sw };
    }
    function addClient(n, sw, port, name) {
      const c = n.addDevice('pc', 0, 2, name); Object.assign(c, { ipMode: 'dhcp', ip: '', mask: '', gw: '', dns: '' }); c.os = { installed: true };
      n.connect(c.id, 'FastEthernet0', sw.id, port, 'auto');
      return c;
    }

    // ===== 1) Attribution : paramètres complets =====
    {
      const { n, srv, sw } = build(); const c1 = addClient(n, sw, 'FastEthernet0/2', 'C1'); conv(n);
      const r = n.dhcpRenew(c1.id); conv(n);
      const ipOk = c1.ip && inNet(c1.ip, '192.168.10.0', '255.255.255.0') && NL.ip2n(c1.ip) >= NL.ip2n('192.168.10.100');
      P('DHCP : bail obtenu (état « bound »)', 'bound', c1._dhcpState, 'ok=' + r.ok);
      P('DHCP : adresse dans la plage 192.168.10.100+', 'oui', ipOk ? 'oui' : 'non', c1.ip);
      P('DHCP : masque transmis', '255.255.255.0', c1.mask, '');
      P('DHCP : passerelle transmise', '192.168.10.254', c1.gw, '');
      P('DHCP : serveur DNS transmis', '192.168.10.1', c1.dns, '');
      P('DHCP : bail lié au bon serveur (sid)', '192.168.10.1', c1._dhcpServer || '(aucun)', '');
      P('DHCP : exclusion de l’adresse du serveur (jamais 192.168.10.1 au client)', 'respecté', c1.ip === '192.168.10.1' ? 'VIOLÉ' : 'respecté', c1.ip);
    }

    // ===== 2) Renouvellement : reste cohérent =====
    {
      const { n, srv, sw } = build(); const c1 = addClient(n, sw, 'FastEthernet0/2', 'C1'); conv(n);
      n.dhcpRenew(c1.id); conv(n); const first = c1.ip;
      const r2 = n.dhcpRenew(c1.id); conv(n);
      P('DHCP : renouvellement réussi', 'ok', r2.ok ? 'ok' : 'échec', 'ip=' + c1.ip);
      P('DHCP : adresse toujours valide après renouvellement', 'oui', (c1.ip && inNet(c1.ip, '192.168.10.0', '255.255.255.0')) ? 'oui' : 'non', first + ' → ' + c1.ip);
    }

    // ===== 3) Épuisement du pool (max=1, deux clients) =====
    {
      const { n, srv, sw } = build(1); const c1 = addClient(n, sw, 'FastEthernet0/2', 'C1'); const c2 = addClient(n, sw, 'FastEthernet0/3', 'C2'); conv(n);
      const r1 = n.dhcpRenew(c1.id); conv(n); const r2 = n.dhcpRenew(c2.id); conv(n);
      P('DHCP : 1er client servi (pool=1)', 'ok', r1.ok ? 'ok' : 'échec', c1.ip);
      P('DHCP : 2e client NON servi (pool épuisé)', 'non servi', r2.ok ? 'SERVI (anormal)' : 'non servi', 'ip2=' + (c2.ip || '(vide)'));
      P('DHCP : 2e client reste sans adresse', 'vide', c2.ip || 'vide', '');
    }

    // ===== 4) Serveur indisponible (service arrêté) =====
    {
      const { n, srv, sw } = build(); const c1 = addClient(n, sw, 'FastEthernet0/2', 'C1'); srv.services.dhcp.on = false; conv(n);
      const r = n.dhcpRenew(c1.id); conv(n);
      P('DHCP : serveur arrêté → pas de bail', 'échec', r.ok ? 'BAIL OBTENU (anormal)' : 'échec', 'état=' + c1._dhcpState);
      P('DHCP : client sans adresse si serveur indisponible', 'vide', c1.ip || 'vide', '');
    }

    // ===== 5) DNS : résolution A et CNAME =====
    {
      const { n, srv, sw } = build(); const c1 = addClient(n, sw, 'FastEthernet0/2', 'C1'); conv(n); n.dhcpRenew(c1.id); conv(n);
      const a = n.resolve(c1.id, 'srv.lab');
      P('DNS : enregistrement A résolu', '192.168.10.1', a.ip || '(aucun)', 'err=' + (a.err || 'none'));
      const cn = n.resolve(c1.id, 'www.lab');
      P('DNS : CNAME résolu vers l’A cible', '192.168.10.1', cn.ip || '(aucun)', 'err=' + (cn.err || 'none'));
      P('DNS : serveur interrogé = DNS reçu en DHCP', '192.168.10.1', cn.server || '(aucun)', '');
    }

    // ===== 6) DNS impossible : NXDOMAIN, pas de DNS, délai (serveur arrêté) =====
    {
      const { n, srv, sw } = build(); const c1 = addClient(n, sw, 'FastEthernet0/2', 'C1'); conv(n); n.dhcpRenew(c1.id); conv(n);
      const nx = n.resolve(c1.id, 'inconnu.lab');
      P('DNS : nom inexistant → NXDOMAIN', 'nxdomain', nx.err || '(résolu ' + nx.ip + ')', '');
      // pas de DNS configuré
      const c2 = addClient(n, sw, 'FastEthernet0/4', 'C2'); Object.assign(c2, { ipMode: 'static', ip: '192.168.10.50', mask: '255.255.255.0', dns: '' }); conv(n);
      const nod = n.resolve(c2.id, 'srv.lab');
      P('DNS : aucun serveur DNS configuré → erreur nodns', 'nodns', nod.err || '(résolu ' + nod.ip + ')', '');
      // serveur DNS arrêté → délai
      srv.services.dns.on = false; conv(n);
      const to = n.resolve(c1.id, 'srv.lab');
      P('DNS : serveur arrêté → délai (timeout)', 'timeout', to.err || '(résolu ' + to.ip + ')', '');
    }

    return out;
  });
  return raw.map(x => ({ suite: 'Services (DHCP serveur + DNS)', ...x, pass: x.got === x.exp }));
}
