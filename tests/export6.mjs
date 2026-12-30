// NetLab — DHCPv6 : distinction configuration / état appris dans l'export, et connectivité après attribution.
// Oracle : la running-config n'émet QUE l'intention (ipv6 address dhcp, pool, route statique) et JAMAIS
// l'état dynamique (adresse obtenue, baux). On vérifie aussi la joignabilité réelle (ping6) après attribution.
export const name = 'DHCPv6 export (config vs état) + connectivité';
export default async function (pg) {
  const raw = await pg.evaluate(() => {
    const NL = window.NL, CiscoCLI = window.CiscoCLI, out = [];
    const conv = n => { for (let i = 0; i < 10; i++) n.recompute(); };
    const P = (name, exp, got, d) => out.push({ name, exp, got, d: d || '' });
    const runcfg = (n, dev) => { const c = new CiscoCLI(n, dev.id); c.exec('enable'); const r = c.exec('show running-config'); return typeof r === 'string' ? r : (r && (r.out || r.output)) || JSON.stringify(r); };

    const n = new NL.Net();
    const srv = n.addDevice('router', 0, -1, 'SRV6'); const r = n.addDevice('router', 0, 0, 'R'); const sw = n.addDevice('switch', 0, 1, 'SW'); const cl = n.addDevice('router', 0, 2, 'CLIENT');
    n.connect(r.id, 'GigabitEthernet0/1', srv.id, 'GigabitEthernet0/0', 'auto');
    n.connect(r.id, 'GigabitEthernet0/0', sw.id, 'FastEthernet0/1', 'auto');
    n.connect(cl.id, 'GigabitEthernet0/0', sw.id, 'FastEthernet0/2', 'auto');
    const run = (d, c) => { const x = new CiscoCLI(n, d.id); for (const l of c) x.exec(l); };
    run(srv, ['enable', 'conf t', 'ipv6 unicast-routing', 'ipv6 dhcp pool RELAYPOOL', 'address prefix 2001:db8:a::/64', 'dns-server 2001:db8:a::53', 'domain-name labo.lab', 'exit', 'int g0/0', 'ipv6 address 2001:db8:f::2/64', 'ipv6 enable', 'no shutdown', 'exit', 'ipv6 route 2001:db8:a::/64 2001:db8:f::1', 'end']);
    run(r, ['enable', 'conf t', 'ipv6 unicast-routing', 'int g0/1', 'ipv6 address 2001:db8:f::1/64', 'ipv6 enable', 'no shutdown', 'exit', 'int g0/0', 'ipv6 address 2001:db8:a::1/64', 'ipv6 enable', 'no shutdown', 'ipv6 dhcp relay destination 2001:db8:f::2', 'end']);
    run(cl, ['enable', 'conf t', 'ipv6 unicast-routing', 'int g0/0', 'ipv6 enable', 'ipv6 address dhcp', 'no shutdown', 'exit', 'ipv6 route ::/0 2001:db8:a::1', 'end']);
    conv(n);

    const learned = cl.ports['GigabitEthernet0/0'].ip6; // état appris (ne doit PAS apparaître en config)
    const cfgCl = runcfg(n, cl), cfgSrv = runcfg(n, srv);

    // ---- Distinction config / état appris ----
    P('Export : interface cliente émet l’intention « ipv6 address dhcp »', 'oui', /ipv6 address dhcp/.test(cfgCl) ? 'oui' : 'non', '');
    P('Export : l’adresse OBTENUE n’est PAS émise comme config statique', 'absente', (learned && cfgCl.includes(learned)) ? 'PRÉSENTE (fuite d’état)' : 'absente', 'apprise=' + (learned || '∅'));
    P('Export : route par défaut STATIQUE présente', 'oui', /ipv6 route ::\/0 2001:db8:a::1/.test(cfgCl) ? 'oui' : 'non', '');
    P('Export serveur : définition de pool présente', 'oui', (/ipv6 dhcp pool RELAYPOOL/.test(cfgSrv) && /address prefix 2001:db8:a::\/64/.test(cfgSrv)) ? 'oui' : 'non', '');
    P('Export serveur : baux (adresses attribuées) ABSENTS de la config', 'absents', (learned && cfgSrv.includes(learned)) ? 'PRÉSENTS (fuite d’état)' : 'absents', 'bail=' + (learned || '∅'));

    // ---- Connectivité après attribution ----
    const onlink = n.ping6(cl.id, '2001:db8:a::1');
    P('Connectivité : passerelle on-link joignable (ping6, sans route par défaut)', 'reply', onlink.status, '');
    const e2e = n.ping6(cl.id, '2001:db8:f::2');
    // La route par défaut utilisée ici est CONFIGURÉE STATIQUEMENT (ipv6 route ::/0 2001:db8:a::1) ;
    // elle n'est PAS apprise par RA dans ce scénario (RA-learned non exercé par le harnais).
    P('Connectivité : serveur central joignable via la route par défaut STATIQUE (ping6)', 'reply', e2e.status, 'adresse=DHCPv6 ; route par défaut=STATIQUE (ipv6 route ::/0), non RA');

    return out;
  });
  return raw.map(x => ({ suite: 'DHCPv6 export + connectivité', ...x, pass: x.got === x.exp }));
}
