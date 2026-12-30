// NetLab — ACL IPv4 : ordre (première correspondance), direction, protocole, port.
export const name = 'ACL IPv4';
export default async function (pg) {
  const raw = await pg.evaluate(() => {
    const NL = window.NL, CiscoCLI = window.CiscoCLI, out = [];
    const run = (n, d, c) => { const cli = new CiscoCLI(n, d.id); for (const x of c) cli.exec(x); };
    const conv = n => { for (let i = 0; i < 6; i++) n.recompute(); };
    const P = (name, exp, got, d) => out.push({ name, exp, got, d: d || '' });
    // Topo : A(LAN1) — R1 — SRV(LAN2, web+ssh). ACL appliquée sur g0/0 (entrée depuis LAN1).
    function topo(aclLines, dir) {
      const n = new NL.Net(); const r1 = n.addDevice('router', 0, -1, 'R1'); const sw1 = n.addDevice('switch', -1, 0, 'SW1'), sw2 = n.addDevice('switch', 1, 0, 'SW2');
      const a = n.addDevice('pc', -1, 1, 'A'); Object.assign(a, { ipMode: 'static', ip: '192.168.1.10', mask: '255.255.255.0', gw: '192.168.1.254' });
      const srv = n.addDevice('server', 1, 1, 'SRV'); Object.assign(srv, { ipMode: 'static', ip: '192.168.2.10', mask: '255.255.255.0', gw: '192.168.2.254' }); window.NLOS && window.NLOS.quickInstall(n, srv, 'ubuntusrv'); srv.apps = srv.apps || {}; srv.apps.web = { running: true }; srv.apps.ssh = { running: true };
      n.connect(a.id, 'FastEthernet0', sw1.id, 'FastEthernet0/1', 'auto'); n.connect(srv.id, 'GigabitEthernet0', sw2.id, 'FastEthernet0/1', 'auto');
      n.connect(sw1.id, 'GigabitEthernet0/1', r1.id, 'GigabitEthernet0/0', 'auto'); n.connect(sw2.id, 'GigabitEthernet0/1', r1.id, 'GigabitEthernet0/1', 'auto');
      const cfg = ['enable', 'conf t', 'int g0/0', 'ip address 192.168.1.254 255.255.255.0', 'no sh', 'int g0/1', 'ip address 192.168.2.254 255.255.255.0', 'no sh'];
      aclLines.forEach(l => cfg.push(l));
      if (dir) { const [ifk, d] = dir; cfg.push('interface ' + ifk, 'ip access-group 101 ' + d); }
      cfg.push('end'); run(n, r1, cfg); conv(n);
      return { n, a, srv };
    }
    const ping = s => { conv(s.n); return s.n.ping(s.a.id, '192.168.2.10').status === 'reply'; };
    const tcp = (s, port) => { conv(s.n); return s.n.tcpConnect(s.a.id, '192.168.2.10', port).status === 'open'; };

    // 1. Ordre : deny ip puis permit ip -> bloqué (première correspondance gagne)
    { const s = topo(['access-list 101 deny ip 192.168.1.0 0.0.0.255 192.168.2.0 0.0.0.255', 'access-list 101 permit ip any any'], ['g0/0', 'in']); P('Ordre : deny avant permit → bloqué', 'échec', ping(s) ? 'ok' : 'échec'); }
    // 2. Ordre inverse : permit ip d'abord -> autorisé
    { const s = topo(['access-list 101 permit ip any any', 'access-list 101 deny ip 192.168.1.0 0.0.0.255 192.168.2.0 0.0.0.255'], ['g0/0', 'in']); P('Ordre : permit avant deny → autorisé', 'ok', ping(s) ? 'ok' : 'échec'); }
    // 3. Protocole : deny icmp (+permit ip) -> ping bloqué
    { const s = topo(['access-list 101 deny icmp any any', 'access-list 101 permit ip any any'], ['g0/0', 'in']); P('Protocole : deny icmp → ping bloqué', 'échec', ping(s) ? 'ok' : 'échec'); }
    // 4. Protocole : deny tcp (+permit ip) -> ping (icmp) autorisé
    { const s = topo(['access-list 101 deny tcp any any', 'access-list 101 permit ip any any'], ['g0/0', 'in']); P('Protocole : deny tcp → ping (icmp) autorisé', 'ok', ping(s) ? 'ok' : 'échec'); }
    // 5. Port : deny tcp eq 80 -> port 80 bloqué, 22 ouvert
    { const s = topo(['access-list 101 deny tcp any any eq 80', 'access-list 101 permit ip any any'], ['g0/0', 'in']); P('Port : deny tcp eq 80 → port 80 bloqué', 'fermé', tcp(s, 80) ? 'ouvert' : 'fermé'); P('Port : deny tcp eq 80 → port 22 ouvert', 'ouvert', tcp(s, 22) ? 'ouvert' : 'fermé'); }
    // 6. Direction : sans ACL -> ping autorisé (contrôle)
    { const s = topo([], null); P('Contrôle : sans ACL → ping autorisé', 'ok', ping(s) ? 'ok' : 'échec'); }
    // 7. Direction : ACL out sur g0/1 (sortie vers LAN2) bloque aussi
    { const s = topo(['access-list 101 deny ip 192.168.1.0 0.0.0.255 192.168.2.0 0.0.0.255', 'access-list 101 permit ip any any'], ['g0/1', 'out']); P('Direction : deny appliqué en sortie (out) → bloqué', 'échec', ping(s) ? 'ok' : 'échec'); }
    return out;
  });
  return raw.map(x => ({ suite: 'ACL IPv4', ...x, pass: x.got === x.exp }));
}
