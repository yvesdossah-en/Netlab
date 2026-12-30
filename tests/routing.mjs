// NetLab — routage : OSPFv2/v3, EIGRP, BGP, GRE. Au-delà du ping : route installée, prochain saut, retrait après panne.
export const name = 'Routage';
export default async function (pg) {
  const raw = await pg.evaluate(() => {
    const NL = window.NL, CiscoCLI = window.CiscoCLI, out = [];
    const run = (n, d, c) => { const cli = new CiscoCLI(n, d.id); for (const x of c) cli.exec(x); };
    const conv = n => { for (let i = 0; i < 8; i++) n.recompute(); };
    const P = (name, exp, got, d) => out.push({ name, exp, got, d: d || '' });
    const routeTo = (n, dev, netAddr) => (n.routeTable(dev) || []).find(r => r.net === netAddr && r.code !== 'L');

    // Topo 3 routeurs en série, LAN de R1 et R3 rendus actifs par un switch.
    function three(proto) {
      const n = new NL.Net(); const r1 = n.addDevice('router', -2, 0, 'R1'), r2 = n.addDevice('router', 0, 0, 'R2'), r3 = n.addDevice('router', 2, 0, 'R3');
      n.connect(r1.id, 'GigabitEthernet0/1', r2.id, 'GigabitEthernet0/1', 'auto'); n.connect(r2.id, 'GigabitEthernet0/2', r3.id, 'GigabitEthernet0/2', 'auto');
      const s1 = n.addDevice('switch', -2, 1, 'S1'), s3 = n.addDevice('switch', 2, 1, 'S3');
      n.connect(r1.id, 'GigabitEthernet0/0', s1.id, 'FastEthernet0/1', 'auto'); n.connect(r3.id, 'GigabitEthernet0/0', s3.id, 'FastEthernet0/1', 'auto');
      const C = o => ['enable', 'conf t', ...o, 'end'];
      const addr = ['int g0/0', 'ip add 10.1.0.1 255.255.255.0', 'no sh', 'int g0/1', 'ip add 172.16.12.1 255.255.255.252', 'no sh'];
      const addr3 = ['int g0/0', 'ip add 10.3.0.1 255.255.255.0', 'no sh', 'int g0/2', 'ip add 172.16.23.2 255.255.255.252', 'no sh'];
      const addr2 = ['int g0/1', 'ip add 172.16.12.2 255.255.255.252', 'no sh', 'int g0/2', 'ip add 172.16.23.1 255.255.255.252', 'no sh'];
      if (proto === 'ospf') { run(n, r1, C([...addr, 'router ospf 1', 'router-id 1.1.1.1', 'network 10.1.0.0 0.0.0.255 area 0', 'network 172.16.12.0 0.0.0.3 area 0'])); run(n, r2, C([...addr2, 'router ospf 1', 'router-id 2.2.2.2', 'network 172.16.0.0 0.0.255.255 area 0'])); run(n, r3, C([...addr3, 'router ospf 1', 'router-id 3.3.3.3', 'network 10.3.0.0 0.0.0.255 area 0', 'network 172.16.23.0 0.0.0.3 area 0'])); }
      if (proto === 'eigrp') { run(n, r1, C([...addr, 'router eigrp 100', 'network 10.1.0.0 0.0.0.255', 'network 172.16.12.0 0.0.0.3', 'no auto-summary'])); run(n, r2, C([...addr2, 'router eigrp 100', 'network 172.16.12.0 0.0.0.3', 'network 172.16.23.0 0.0.0.3', 'no auto-summary'])); run(n, r3, C([...addr3, 'router eigrp 100', 'network 10.3.0.0 0.0.0.255', 'network 172.16.23.0 0.0.0.3', 'no auto-summary'])); }
      conv(n); return { n, r1, r2, r3 };
    }
    const code = { ospf: 'O', eigrp: 'D' };
    for (const proto of ['ospf', 'eigrp']) {
      const s = three(proto); const rt = routeTo(s.n, s.r1, '10.3.0.0');
      P(proto.toUpperCase() + ' : route vers 10.3.0.0/24 installée (code ' + code[proto] + ')', 'ok', rt && rt.code === code[proto] ? 'ok' : 'échec', rt ? ('code=' + rt.code + ' nh=' + rt.nh) : 'absente');
      P(proto.toUpperCase() + ' : prochain saut = 172.16.12.2 (R2)', 'ok', rt && rt.nh === '172.16.12.2' ? 'ok' : 'échec', rt ? ('nh=' + rt.nh) : 'absente');
      P(proto.toUpperCase() + ' : R1→LAN R3 joignable', 'ok', s.n.ping(s.r1.id, '10.3.0.1').status === 'reply' ? 'ok' : 'échec');
      // Retrait après panne : on coupe le lien R2–R3
      run(s.n, s.r2, ['enable', 'conf t', 'int g0/2', 'shutdown', 'end']); conv(s.n);
      const rt2 = routeTo(s.n, s.r1, '10.3.0.0');
      P(proto.toUpperCase() + ' : route retirée après panne du lien', 'retirée', rt2 ? 'présente' : 'retirée', rt2 ? ('reste ' + rt2.code) : '');
      P(proto.toUpperCase() + ' : R1→LAN R3 injoignable après panne', 'échec', s.n.ping(s.r1.id, '10.3.0.1').status === 'reply' ? 'ok' : 'échec');
    }

    // BGP inter-AS
    { const n = new NL.Net(); const r1 = n.addDevice('router', -1, 0, 'R1'), r2 = n.addDevice('router', 1, 0, 'R2'); n.connect(r1.id, 'GigabitEthernet0/1', r2.id, 'GigabitEthernet0/1', 'auto'); const s1 = n.addDevice('switch', -1, 1, 'S1'), s2 = n.addDevice('switch', 1, 1, 'S2'); n.connect(r1.id, 'GigabitEthernet0/0', s1.id, 'FastEthernet0/1', 'auto'); n.connect(r2.id, 'GigabitEthernet0/0', s2.id, 'FastEthernet0/1', 'auto'); run(n, r1, ['enable', 'conf t', 'int g0/0', 'ip add 10.1.0.1 255.255.255.0', 'no sh', 'int g0/1', 'ip add 192.0.2.1 255.255.255.252', 'no sh', 'router bgp 100', 'neighbor 192.0.2.2 remote-as 200', 'network 10.1.0.0 mask 255.255.255.0', 'end']); run(n, r2, ['enable', 'conf t', 'int g0/0', 'ip add 10.2.0.1 255.255.255.0', 'no sh', 'int g0/1', 'ip add 192.0.2.2 255.255.255.252', 'no sh', 'router bgp 200', 'neighbor 192.0.2.1 remote-as 100', 'network 10.2.0.0 mask 255.255.255.0', 'end']); conv(n); const rt = routeTo(n, r1, '10.2.0.0'); P('BGP : route 10.2.0.0/24 installée (code B)', 'ok', rt && rt.code === 'B' ? 'ok' : 'échec', rt ? ('code=' + rt.code + ' nh=' + rt.nh) : 'absente'); P('BGP : R1→LAN R2 joignable', 'ok', n.ping(r1.id, '10.2.0.1').status === 'reply' ? 'ok' : 'échec'); }

    // OSPFv3 (IPv6) niveau routeur
    { const n = new NL.Net(); const r1 = n.addDevice('router', -2, 0, 'R1'), r2 = n.addDevice('router', 0, 0, 'R2'), r3 = n.addDevice('router', 2, 0, 'R3'); n.connect(r1.id, 'GigabitEthernet0/1', r2.id, 'GigabitEthernet0/1', 'auto'); n.connect(r2.id, 'GigabitEthernet0/2', r3.id, 'GigabitEthernet0/2', 'auto'); const s1 = n.addDevice('switch', -2, 1, 'S1'), s3 = n.addDevice('switch', 2, 1, 'S3'); n.connect(r1.id, 'GigabitEthernet0/0', s1.id, 'FastEthernet0/1', 'auto'); n.connect(r3.id, 'GigabitEthernet0/0', s3.id, 'FastEthernet0/1', 'auto'); const C = o => ['enable', 'conf t', 'ipv6 unicast-routing', ...o, 'end']; run(n, r1, C(['int g0/0', 'ipv6 address 2001:db8:a::1/64', 'ipv6 enable', 'no sh', 'int g0/1', 'ipv6 address 2001:db8:12::1/64', 'ipv6 enable', 'no sh', 'ipv6 router ospf 1', 'router-id 1.1.1.1', 'int g0/0', 'ipv6 ospf 1 area 0', 'int g0/1', 'ipv6 ospf 1 area 0'])); run(n, r2, C(['int g0/1', 'ipv6 address 2001:db8:12::2/64', 'ipv6 enable', 'no sh', 'int g0/2', 'ipv6 address 2001:db8:23::2/64', 'ipv6 enable', 'no sh', 'ipv6 router ospf 1', 'router-id 2.2.2.2', 'int g0/1', 'ipv6 ospf 1 area 0', 'int g0/2', 'ipv6 ospf 1 area 0'])); run(n, r3, C(['int g0/0', 'ipv6 address 2001:db8:c::1/64', 'ipv6 enable', 'no sh', 'int g0/2', 'ipv6 address 2001:db8:23::3/64', 'ipv6 enable', 'no sh', 'ipv6 router ospf 1', 'router-id 3.3.3.3', 'int g0/0', 'ipv6 ospf 1 area 0', 'int g0/2', 'ipv6 ospf 1 area 0'])); conv(n); P('OSPFv3 : R1→LAN R3 (2001:db8:c::1) joignable', 'ok', n.ping6(r1.id, '2001:db8:c::1').status === 'reply' ? 'ok' : 'échec'); }

    // GRE
    { const n = new NL.Net(); const r1 = n.addDevice('router', -2, 0, 'R1'), r2 = n.addDevice('router', 2, 0, 'R2'); n.connect(r1.id, 'GigabitEthernet0/1', r2.id, 'GigabitEthernet0/1', 'auto'); run(n, r1, ['enable', 'conf t', 'int g0/1', 'ip add 203.0.113.1 255.255.255.252', 'no sh', 'interface tunnel 0', 'ip address 10.255.0.1 255.255.255.0', 'tunnel source 203.0.113.1', 'tunnel destination 203.0.113.2', 'tunnel mode gre ip', 'end']); run(n, r2, ['enable', 'conf t', 'int g0/1', 'ip add 203.0.113.2 255.255.255.252', 'no sh', 'interface tunnel 0', 'ip address 10.255.0.2 255.255.255.0', 'tunnel source 203.0.113.2', 'tunnel destination 203.0.113.1', 'tunnel mode gre ip', 'end']); conv(n); P('GRE : tunnel R1→R2 (10.255.0.2) joignable', 'ok', n.ping(r1.id, '10.255.0.2').status === 'reply' ? 'ok' : 'échec'); }
    return out;
  });
  return raw.map(x => ({ suite: 'Routage', ...x, pass: x.got === x.exp }));
}
