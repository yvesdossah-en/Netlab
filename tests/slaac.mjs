// NetLab — SLAAC (autoconfiguration IPv6 sans état).
// Oracle : l'hôte dérive son adresse du préfixe annoncé (EUI-64) et pointe sa passerelle sur le
// lien-local du routeur. On vérifie l'ADRESSE calculée et la passerelle, pas un ping.
export const name = 'SLAAC (IPv6 autoconfiguration)';
export default async function (pg) {
  const raw = await pg.evaluate(() => {
    const NL = window.NL, CiscoCLI = window.CiscoCLI, V6 = window.NLV6, out = [];
    const run = (n, d, c) => { const cli = new CiscoCLI(n, d.id); for (const x of c) cli.exec(x); };
    const conv = n => { for (let i = 0; i < 8; i++) n.recompute(); };
    const P = (name, exp, got, d) => out.push({ name, exp, got, d: d || '' });

    const n = new NL.Net();
    const r = n.addDevice('router', 0, 0, 'R1');
    const sw = n.addDevice('switch', 0, 1, 'SW');
    const h = n.addDevice('pc', 0, 2, 'PC'); Object.assign(h, { ipMode: 'static' }); h.os = { installed: true };
    n.connect(r.id, 'GigabitEthernet0/0', sw.id, 'FastEthernet0/1', 'auto');
    n.connect(h.id, 'FastEthernet0', sw.id, 'FastEthernet0/2', 'auto');
    run(n, r, ['enable', 'conf t', 'ipv6 unicast-routing', 'int g0/0', 'ipv6 address 2001:db8:a::1/64', 'ipv6 enable', 'no shutdown', 'end']);
    conv(n);

    const ok = n.slaac(h); conv(n);
    const mac = h.ports[h.portOrder[0]].mac;
    const expected = V6.slaacAddr('2001:db8:a::1', 64, mac);
    P('SLAAC : autoconfiguration réussie', 'ok', ok ? 'ok' : 'échec', 'ip6=' + (h.ip6 || '(aucune)'));
    P('SLAAC : adresse = préfixe annoncé + EUI-64', expected, h.ip6 || '(aucune)', 'mac=' + mac);
    P('SLAAC : préfixe /64 appliqué', '64', String(h.plen6 || ''), '');
    P('SLAAC : dans le préfixe 2001:db8:a::/64', 'oui', (h.ip6 && V6.sameNet('2001:db8:a::', h.ip6, 64)) ? 'oui' : 'non', h.ip6 || '');
    P('SLAAC : passerelle = lien-local du routeur (fe80::)', 'oui', (h.gw6 && String(h.gw6).toLowerCase().startsWith('fe80')) ? 'oui' : 'non', 'gw6=' + (h.gw6 || '(aucune)'));

    // Sans routeur IPv6 (ipv6 unicast-routing absent) : pas d'autoconfiguration
    const n2 = new NL.Net();
    const r2 = n2.addDevice('router', 0, 0, 'R2'); const sw2 = n2.addDevice('switch', 0, 1, 'SW2'); const h2 = n2.addDevice('pc', 0, 2, 'PC2'); h2.os = { installed: true };
    n2.connect(r2.id, 'GigabitEthernet0/0', sw2.id, 'FastEthernet0/1', 'auto'); n2.connect(h2.id, 'FastEthernet0', sw2.id, 'FastEthernet0/2', 'auto');
    run(n2, r2, ['enable', 'conf t', 'int g0/0', 'ipv6 address 2001:db8:b::1/64', 'ipv6 enable', 'no shutdown', 'end']); // PAS de ipv6 unicast-routing
    conv(n2);
    const ok2 = n2.slaac(h2);
    P('SLAAC : aucun routeur annonceur → pas d’adresse', 'échec attendu', ok2 ? 'ADRESSE OBTENUE (anormal)' : 'échec attendu', 'ip6=' + (h2.ip6 || '(aucune)'));

    return out;
  });
  return raw.map(x => ({ suite: 'SLAAC (IPv6)', ...x, pass: x.got === x.exp }));
}
