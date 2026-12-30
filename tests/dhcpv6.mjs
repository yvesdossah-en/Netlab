// NetLab — DHCPv6 (serveur + client). Oracle : le client obtient une adresse du préfixe annoncé.
// Si l'attribution client n'est pas modélisée, le test l'indique honnêtement (résultat utile, pas un échec caché).
export const name = 'DHCPv6';
export default async function (pg) {
  const raw = await pg.evaluate(() => {
    const NL = window.NL, CiscoCLI = window.CiscoCLI, NLV6 = window.NLV6, out = [];
    const run = (n, d, c) => { const cli = new CiscoCLI(n, d.id); for (const x of c) cli.exec(x); };
    const conv = n => { for (let i = 0; i < 8; i++) n.recompute(); };
    const P = (name, exp, got, d) => out.push({ name, exp, got, d: d || '' });
    const n = new NL.Net();
    const srv = n.addDevice('router', -1, 0, 'SRV'), cli = n.addDevice('router', 1, 0, 'CLI');
    n.connect(srv.id, 'GigabitEthernet0/0', cli.id, 'GigabitEthernet0/0', 'auto');
    run(n, srv, ['enable', 'conf t', 'ipv6 unicast-routing', 'ipv6 dhcp pool LANPOOL', 'address prefix 2001:db8:1::/64', 'exit', 'int g0/0', 'ipv6 address 2001:db8:1::1/64', 'ipv6 enable', 'no shutdown', 'ipv6 dhcp server LANPOOL', 'end']);
    run(n, cli, ['enable', 'conf t', 'ipv6 unicast-routing', 'int g0/0', 'ipv6 enable', 'ipv6 address dhcp', 'no shutdown', 'end']);
    conv(n);
    // Le pool serveur est-il enregistré ?
    const poolOk = !!(srv.dhcp6Pools && srv.dhcp6Pools.LANPOOL && srv.dhcp6Pools.LANPOOL.prefix);
    P('Serveur : pool DHCPv6 enregistré (préfixe 2001:db8:1::/64)', 'ok', poolOk ? 'ok' : 'échec', JSON.stringify(srv.dhcp6Pools && srv.dhcp6Pools.LANPOOL || {}));
    // Le client a-t-il reçu une adresse du préfixe ?
    const p = cli.ports['GigabitEthernet0/0'];
    const got6 = p && p.ip6 && NLV6 && NLV6.isV6(p.ip6) && NLV6.sameNet(p.ip6, '2001:db8:1::', 64);
    P('Client : adresse DHCPv6 reçue dans le préfixe (attribution côté client)', 'ok', got6 ? 'ok' : 'non modélisé', 'ip6 client=' + ((p && p.ip6) || '∅'));
    return out;
  });
  return raw.map(x => ({ suite: 'DHCPv6', ...x, pass: x.got === x.exp }));
}
