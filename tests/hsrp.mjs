// NetLab — HSRP : rôle actif, continuité du trafic, bascule, retour (preempt) après rétablissement.
export const name = 'HSRP';
export default async function (pg) {
  const raw = await pg.evaluate(() => {
    const NL = window.NL, CiscoCLI = window.CiscoCLI, out = [];
    const run = (n, d, c) => { const cli = new CiscoCLI(n, d.id); for (const x of c) cli.exec(x); };
    const conv = n => { for (let i = 0; i < 8; i++) n.recompute(); };
    const P = (name, exp, got, d) => out.push({ name, exp, got, d: d || '' });
    const activeVip = (r, vip) => { const p = r.ports['GigabitEthernet0/0']; return !!(p && p._activeVips && p._activeVips.includes(vip)); };
    function build() {
      const n = new NL.Net(); const r1 = n.addDevice('router', -1, -1, 'R1'), r2 = n.addDevice('router', 1, -1, 'R2');
      const sw1 = n.addDevice('switch', 0, 0, 'SW1'), sw2 = n.addDevice('switch', 0, 1, 'SW2');
      const a = n.addDevice('pc', -1, 1, 'A'); Object.assign(a, { ipMode: 'static', ip: '192.168.1.10', mask: '255.255.255.0', gw: '192.168.1.254' });
      const b = n.addDevice('pc', 1, 2, 'B'); Object.assign(b, { ipMode: 'static', ip: '192.168.2.10', mask: '255.255.255.0', gw: '192.168.2.254' });
      n.connect(a.id, 'FastEthernet0', sw1.id, 'FastEthernet0/1', 'auto'); n.connect(b.id, 'FastEthernet0', sw2.id, 'FastEthernet0/1', 'auto');
      n.connect(r1.id, 'GigabitEthernet0/0', sw1.id, 'GigabitEthernet0/1', 'auto'); n.connect(r2.id, 'GigabitEthernet0/0', sw1.id, 'GigabitEthernet0/2', 'auto');
      n.connect(r1.id, 'GigabitEthernet0/1', sw2.id, 'GigabitEthernet0/1', 'auto'); n.connect(r2.id, 'GigabitEthernet0/1', sw2.id, 'GigabitEthernet0/2', 'auto');
      run(n, r1, ['enable', 'conf t', 'int g0/0', 'ip add 192.168.1.1 255.255.255.0', 'no sh', 'standby 1 ip 192.168.1.254', 'standby 1 priority 110', 'standby 1 preempt', 'int g0/1', 'ip add 192.168.2.1 255.255.255.0', 'no sh', 'standby 2 ip 192.168.2.254', 'standby 2 priority 110', 'standby 2 preempt', 'end']);
      run(n, r2, ['enable', 'conf t', 'int g0/0', 'ip add 192.168.1.2 255.255.255.0', 'no sh', 'standby 1 ip 192.168.1.254', 'int g0/1', 'ip add 192.168.2.2 255.255.255.0', 'no sh', 'standby 2 ip 192.168.2.254', 'end']);
      conv(n); return { n, r1, r2, a, b };
    }
    const ping = s => { conv(s.n); return s.n.ping(s.a.id, '192.168.2.10').status === 'reply'; };
    const s = build();
    // 1. Rôle actif : R1 (priorité 110) actif, R2 non
    P('Rôle actif : R1 (priorité 110) détient le VIP', 'ok', (activeVip(s.r1, '192.168.1.254') && !activeVip(s.r2, '192.168.1.254')) ? 'ok' : 'échec', 'R1=' + activeVip(s.r1, '192.168.1.254') + ' R2=' + activeVip(s.r2, '192.168.1.254'));
    // 2. Continuité : A→B via le VIP
    P('Continuité : A→B via la passerelle virtuelle', 'ok', ping(s) ? 'ok' : 'échec');
    // 3. Bascule : panne totale de R1 → R2 actif, trafic maintenu
    run(s.n, s.r1, ['enable', 'conf t', 'int g0/0', 'shutdown', 'int g0/1', 'shutdown', 'end']); conv(s.n);
    P('Bascule : R2 reprend le VIP après panne de R1', 'ok', activeVip(s.r2, '192.168.1.254') ? 'ok' : 'échec');
    P('Bascule : A→B maintenu via R2', 'ok', ping(s) ? 'ok' : 'échec');
    // 4. Retour : R1 rétabli → preempt le reprend
    run(s.n, s.r1, ['enable', 'conf t', 'int g0/0', 'no shutdown', 'int g0/1', 'no shutdown', 'end']); conv(s.n);
    P('Retour (preempt) : R1 reprend le rôle actif après rétablissement', 'ok', activeVip(s.r1, '192.168.1.254') ? 'ok' : 'échec', 'R1=' + activeVip(s.r1, '192.168.1.254'));
    P('Retour : A→B toujours fonctionnel', 'ok', ping(s) ? 'ok' : 'échec');
    return out;
  });
  return raw.map(x => ({ suite: 'HSRP', ...x, pass: x.got === x.exp }));
}
