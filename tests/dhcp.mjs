// NetLab — DHCP IPv4 (pool routeur) : exclusions, absence de collision avec le routeur, masque/passerelle, pas de doublon.
export const name = 'DHCP IPv4';
export default async function (pg) {
  const raw = await pg.evaluate(() => {
    const NL = window.NL, CiscoCLI = window.CiscoCLI, out = [];
    const run = (n, d, c) => { const cli = new CiscoCLI(n, d.id); for (const x of c) cli.exec(x); };
    const conv = n => { for (let i = 0; i < 6; i++) n.recompute(); };
    const P = (name, exp, got, d) => out.push({ name, exp, got, d: d || '' });
    function build(excluded) {
      const n = new NL.Net(); const r = n.addDevice('router', 0, -1, 'R1'); const sw = n.addDevice('switch', 0, 0, 'SW');
      const c1 = n.addDevice('pc', -1, 1, 'C1'); Object.assign(c1, { ipMode: 'dhcp', ip: '', mask: '', gw: '', dns: '' });
      const c2 = n.addDevice('pc', 1, 1, 'C2'); Object.assign(c2, { ipMode: 'dhcp', ip: '', mask: '', gw: '', dns: '' });
      n.connect(c1.id, 'FastEthernet0', sw.id, 'FastEthernet0/1', 'auto'); n.connect(c2.id, 'FastEthernet0', sw.id, 'FastEthernet0/2', 'auto'); n.connect(sw.id, 'GigabitEthernet0/1', r.id, 'GigabitEthernet0/0', 'auto');
      const cfg = ['enable', 'conf t', 'int g0/0', 'ip address 192.168.50.254 255.255.255.0', 'no sh', 'exit'];
      if (excluded) cfg.push('ip dhcp excluded-address 192.168.50.1 192.168.50.10');
      cfg.push('ip dhcp pool LAN', 'network 192.168.50.0 255.255.255.0', 'default-router 192.168.50.254', 'dns-server 192.168.50.254', 'end');
      run(n, r, cfg); conv(n); n.dhcpRenew(c1.id); n.dhcpRenew(c2.id); conv(n);
      return { n, r, c1, c2 };
    }
    const n2 = s => s.toString();
    // 1. Attribution dans le pool
    { const s = build(false); const ok = s.c1.ip && s.c1.ip.startsWith('192.168.50.'); P('Attribution : le client reçoit une IP du pool', 'ok', ok ? 'ok' : 'échec', 'C1=' + (s.c1.ip || '∅')); }
    // 2. Pas de collision avec l'adresse du routeur (192.168.50.254)
    { const s = build(false); const ok = s.c1.ip !== '192.168.50.254' && s.c2.ip !== '192.168.50.254'; P('Pas de collision avec le routeur (.254)', 'ok', ok ? 'ok' : 'échec', 'C1=' + s.c1.ip + ' C2=' + s.c2.ip + ' routeur=192.168.50.254'); }
    // 3. Pas de doublon entre deux clients
    { const s = build(false); const ok = s.c1.ip && s.c2.ip && s.c1.ip !== s.c2.ip; P('Deux clients → adresses distinctes (pas de doublon)', 'ok', ok ? 'ok' : 'échec', s.c1.ip + ' / ' + s.c2.ip); }
    // 4. Exclusion respectée : avec excluded 1-10, la 1re adresse est >= .11
    { const s = build(true); const last = +((s.c1.ip || '0.0.0.0').split('.')[3]); const ok = last >= 11; P('Exclusion .1–.10 respectée (1re adresse ≥ .11)', 'ok', ok ? 'ok' : 'échec', 'C1=' + s.c1.ip); }
    // 5. Masque et passerelle fournis
    { const s = build(false); const ok = s.c1.mask === '255.255.255.0' && s.c1.gw === '192.168.50.254'; P('Masque et passerelle fournis au client', 'ok', ok ? 'ok' : 'échec', 'mask=' + s.c1.mask + ' gw=' + s.c1.gw); }
    return out;
  });
  return raw.map(x => ({ suite: 'DHCP IPv4', ...x, pass: x.got === x.exp }));
}
