// NetLab — RIPng (routage dynamique IPv6). Au-delà du ping : joignabilité + contrôle négatif.
export const name = 'RIPng (IPv6)';
export default async function (pg) {
  const raw = await pg.evaluate(() => {
    const NL = window.NL, CiscoCLI = window.CiscoCLI, out = [];
    const run = (n, d, c) => { const cli = new CiscoCLI(n, d.id); for (const x of c) cli.exec(x); };
    const conv = n => { for (let i = 0; i < 8; i++) n.recompute(); };
    const P = (name, exp, got, d) => out.push({ name, exp, got, d: d || '' });
    function build(withRip) {
      const n = new NL.Net(); const r1 = n.addDevice('router', -2, 0, 'R1'), r2 = n.addDevice('router', 0, 0, 'R2'), r3 = n.addDevice('router', 2, 0, 'R3');
      n.connect(r1.id, 'GigabitEthernet0/1', r2.id, 'GigabitEthernet0/1', 'auto'); n.connect(r2.id, 'GigabitEthernet0/2', r3.id, 'GigabitEthernet0/2', 'auto');
      const s1 = n.addDevice('switch', -2, 1, 'S1'), s3 = n.addDevice('switch', 2, 1, 'S3');
      n.connect(r1.id, 'GigabitEthernet0/0', s1.id, 'FastEthernet0/1', 'auto'); n.connect(r3.id, 'GigabitEthernet0/0', s3.id, 'FastEthernet0/1', 'auto');
      const C = o => ['enable', 'conf t', 'ipv6 unicast-routing', ...o, 'end'];
      const rip = ints => withRip ? ints.flatMap(i => ['int ' + i, 'ipv6 rip RNET enable']) : [];
      run(n, r1, C(['int g0/0', 'ipv6 address 2001:db8:a::1/64', 'ipv6 enable', 'no sh', 'int g0/1', 'ipv6 address 2001:db8:12::1/64', 'ipv6 enable', 'no sh', 'ipv6 router rip RNET', ...rip(['g0/0', 'g0/1'])]));
      run(n, r2, C(['int g0/1', 'ipv6 address 2001:db8:12::2/64', 'ipv6 enable', 'no sh', 'int g0/2', 'ipv6 address 2001:db8:23::2/64', 'ipv6 enable', 'no sh', 'ipv6 router rip RNET', ...rip(['g0/1', 'g0/2'])]));
      run(n, r3, C(['int g0/0', 'ipv6 address 2001:db8:c::1/64', 'ipv6 enable', 'no sh', 'int g0/2', 'ipv6 address 2001:db8:23::3/64', 'ipv6 enable', 'no sh', 'ipv6 router rip RNET', ...rip(['g0/0', 'g0/2'])]));
      conv(n); return { n, r1 };
    }
    { const s = build(true); P('RIPng : R1→LAN R3 (2001:db8:c::1) joignable', 'ok', s.n.ping6(s.r1.id, '2001:db8:c::1').status === 'reply' ? 'ok' : 'échec'); }
    { const s = build(false); P('Contrôle négatif : sans RIPng, R1→LAN R3 injoignable', 'échec', s.n.ping6(s.r1.id, '2001:db8:c::1').status === 'reply' ? 'ok' : 'échec'); }
    return out;
  });
  return raw.map(x => ({ suite: 'RIPng (IPv6)', ...x, pass: x.got === x.exp }));
}
