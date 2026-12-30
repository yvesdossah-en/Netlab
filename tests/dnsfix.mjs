// NetLab — Atelier DNS : réseau joignable mais nom non résolu → correction → accès au service.
// Oracle : avant correction, l'IP répond mais le nom renvoie NXDOMAIN (le DNS fonctionne pour un autre nom) ;
// après ajout de l'enregistrement A, le nom résout vers la bonne IP et le service web (TCP 80) est accessible.
export const name = 'Atelier DNS (résolution + accès au service)';
export default async function (pg) {
  const raw = await pg.evaluate(async () => {
    const NL = window.NL, NLApps = window.NLApps, out = [];
    const conv = n => { for (let i = 0; i < 8; i++) n.recompute(); };
    const P = (name, exp, got, d) => out.push({ name, exp, got, d: d || '' });

    const n = new NL.Net();
    const sw = n.addDevice('switch', 0, 0, 'SW');
    const r = n.addDevice('router', 0, -1, 'R'); const srv = n.addDevice('server', 0, 1, 'SRV'); const pc = n.addDevice('pc', -1, 1, 'PC');
    const run = (d, c) => { const CiscoCLI = window.CiscoCLI; const x = new CiscoCLI(n, d.id); for (const l of c) x.exec(l); };
    run(r, ['enable', 'conf t', 'int g0/0', 'ip address 192.168.20.254 255.255.255.0', 'no shutdown', 'end']);
    Object.assign(srv, { ipMode: 'static', ip: '192.168.20.1', mask: '255.255.255.0', gw: '192.168.20.254', dns: '192.168.20.1' }); srv.os = { installed: true };
    srv.services.dhcp.installed = true; srv.services.dhcp.on = true;
    srv.services.dhcp.pools = [{ name: 'LAN', gw: '192.168.20.254', dns: '192.168.20.1', start: '192.168.20.100', mask: '255.255.255.0', max: 50 }];
    srv.services.dns.installed = true; srv.services.dns.on = true;
    srv.services.dns.records = [{ name: 'srv.lab', type: 'A', ip: '192.168.20.1' }]; // intranet.lab MANQUANT (panne)
    srv.apps.web = { running: true, kind: 'apache' };
    Object.assign(pc, { ipMode: 'dhcp', ip: '', mask: '', gw: '', dns: '' }); pc.os = { installed: true };
    n.connect(r.id, 'GigabitEthernet0/0', sw.id, 'GigabitEthernet0/1', 'auto');
    n.connect(srv.id, srv.portOrder[0], sw.id, 'FastEthernet0/1', 'auto');
    n.connect(pc.id, 'FastEthernet0', sw.id, 'FastEthernet0/2', 'auto');
    conv(n); n.dhcpRenew(pc.id); conv(n);

    // ---- AVANT correction ----
    P('Réseau joignable par IP (ping 192.168.20.1)', 'reply', n.ping(pc.id, '192.168.20.1').status, 'pc=' + (pc.ip || '∅'));
    P('Le DNS fonctionne pour un nom connu (srv.lab)', '192.168.20.1', n.resolve(pc.id, 'srv.lab').ip || '(aucun)', '');
    const nx = n.resolve(pc.id, 'intranet.lab');
    P('Nom manquant → impossible à résoudre (NXDOMAIN)', 'nxdomain', nx.err || ('résolu ' + nx.ip), 'serveur=' + (nx.server || '∅'));
    const httpBefore = await NLApps.http(n, pc, 'http://intranet.lab');
    P('Requête HTTP par nom AVANT correction → nom non résolu', 'nom non résolu', /Serveur introuvable/.test(httpBefore.title) ? 'nom non résolu' : httpBefore.title, 'code navigateur NXDOMAIN');

    // ---- CORRECTION : ajout de l'enregistrement A ----
    srv.services.dns.records.push({ name: 'intranet.lab', type: 'A', ip: '192.168.20.1' }); conv(n);

    // ---- APRÈS correction ----
    const ok = n.resolve(pc.id, 'intranet.lab');
    P('Nom résolu après ajout de l’enregistrement A', '192.168.20.1', ok.ip || '(aucun)', 'err=' + (ok.err || 'none'));
    // Deux niveaux distincts : (a) le port TCP 80 est ouvert (socket joignable) ; (b) une réponse HTTP est réellement servie.
    const sock = ok.ip ? n.tcpConnect(pc.id, ok.ip, 80).status : 'nom non résolu';
    P('Accès réseau : port TCP 80 ouvert (socket, ≠ réponse applicative)', 'open', sock, 'ip=' + (ok.ip || '∅'));
    const httpAfter = await NLApps.http(n, pc, 'http://intranet.lab');
    P('Réponse HTTP EFFECTIVE reçue via le nom (page « It works! »)', 'oui', /It works!/.test(httpAfter.html || '') ? 'oui' : 'non', 'title=' + (httpAfter.title || '∅'));

    return out;
  });
  return raw.map(x => ({ suite: 'Atelier DNS', ...x, pass: x.got === x.exp }));
}
