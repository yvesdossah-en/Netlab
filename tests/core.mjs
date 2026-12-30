// NetLab — cœur L2/L3 IPv4 (commutation, VLAN, routage connecté/statique, inter-VLAN).
export const name = 'Cœur L2/L3 IPv4';
export default async function (pg) {
  const raw = await pg.evaluate(() => {
    const NL = window.NL, CiscoCLI = window.CiscoCLI, out = [];
    const host = (n, x, y, nm, ip, mask, gw) => { const d = n.addDevice('pc', x, y, nm); Object.assign(d, { ipMode: 'static', ip: ip || '', mask: mask || '255.255.255.0', gw: gw || '', dns: '' }); return d; };
    const run = (n, d, c) => { const cli = new CiscoCLI(n, d.id); for (const x of c) cli.exec(x); };
    const conv = n => { for (let i = 0; i < 6; i++) n.recompute(); };
    const rep = (n, s, dst) => { conv(n); return n.ping(s, dst).status === 'reply'; };
    const P = (name, exp, got, d) => out.push({ name, exp, got, d: d || '' });

    { const n = new NL.Net(); const sw = n.addDevice('switch', 0, 0, 'SW'); const a = host(n, -1, 0, 'A', '192.168.1.11'), b = host(n, 1, 0, 'B', '192.168.1.12'); n.connect(a.id, 'FastEthernet0', sw.id, 'FastEthernet0/1', 'auto'); n.connect(b.id, 'FastEthernet0', sw.id, 'FastEthernet0/2', 'auto'); P('LAN même /24 (A→B)', 'ok', rep(n, a.id, '192.168.1.12') ? 'ok' : 'échec'); }
    { const n = new NL.Net(); const sw = n.addDevice('switch', 0, 0, 'SW'); const a = host(n, -1, 0, 'A', '192.168.1.11', '255.255.255.0', ''), b = host(n, 1, 0, 'B', '10.0.0.5', '255.255.255.0', ''); n.connect(a.id, 'FastEthernet0', sw.id, 'FastEthernet0/1', 'auto'); n.connect(b.id, 'FastEthernet0', sw.id, 'FastEthernet0/2', 'auto'); P('Sous-réseaux différents sans passerelle (échec attendu)', 'échec', rep(n, a.id, '10.0.0.5') ? 'ok' : 'échec'); }
    { const n = new NL.Net(); const sw = n.addDevice('switch', 0, 0, 'SW'); const a = host(n, -1, 0, 'A', '192.168.1.11'), b = host(n, 1, 0, 'B', '192.168.1.12'); n.connect(a.id, 'FastEthernet0', sw.id, 'FastEthernet0/1', 'auto'); n.connect(b.id, 'FastEthernet0', sw.id, 'FastEthernet0/2', 'auto'); run(n, sw, ['enable', 'conf t', 'vlan 10', 'vlan 20', 'exit', 'interface f0/1', 'switchport mode access', 'switchport access vlan 10', 'interface f0/2', 'switchport mode access', 'switchport access vlan 20', 'end']); P('Isolation VLAN même /24 sans routeur (échec attendu)', 'échec', rep(n, a.id, '192.168.1.12') ? 'ok' : 'échec'); }
    { const n = new NL.Net(); const r1 = n.addDevice('router', 0, -1, 'R1'); const sw = n.addDevice('switch', 0, 0, 'SW'); const a = host(n, -1, 1, 'A', '192.168.10.11', '255.255.255.0', '192.168.10.254'), b = host(n, 1, 1, 'B', '192.168.20.11', '255.255.255.0', '192.168.20.254'); n.connect(a.id, 'FastEthernet0', sw.id, 'FastEthernet0/1', 'auto'); n.connect(b.id, 'FastEthernet0', sw.id, 'FastEthernet0/11', 'auto'); n.connect(sw.id, 'GigabitEthernet0/1', r1.id, 'GigabitEthernet0/0', 'auto'); run(n, sw, ['enable', 'conf t', 'vlan 10', 'vlan 20', 'exit', 'interface f0/1', 'switchport mode access', 'switchport access vlan 10', 'interface f0/11', 'switchport mode access', 'switchport access vlan 20', 'interface g0/1', 'switchport mode trunk', 'switchport trunk allowed vlan 10,20', 'end']); run(n, r1, ['enable', 'conf t', 'interface g0/0', 'no shutdown', 'interface g0/0.10', 'encapsulation dot1Q 10', 'ip address 192.168.10.254 255.255.255.0', 'interface g0/0.20', 'encapsulation dot1Q 20', 'ip address 192.168.20.254 255.255.255.0', 'end']); P('Routage inter-VLAN (dot1Q, VLAN10→VLAN20)', 'ok', rep(n, a.id, '192.168.20.11') ? 'ok' : 'échec'); }
    return out;
  });
  return raw.map(x => ({ suite: 'Cœur L2/L3 IPv4', ...x, pass: x.got === x.exp }));
}
