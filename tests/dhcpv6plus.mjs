// NetLab — DHCPv6 approfondi : stateful (options DNS + domaine, stabilité du bail), stateless
// (information-request : SLAAC garde l'adresse, options seules) et relais (serveur central via routeur).
// Oracle : on vérifie les PARAMÈTRES obtenus (adresse, DNS, domaine, passerelle) et le fait que
// le stateless NE modifie PAS l'adresse — jamais un simple ping.
export const name = 'DHCPv6 approfondi (stateful/stateless/relais)';
export default async function (pg) {
  const raw = await pg.evaluate(() => {
    const NL = window.NL, CiscoCLI = window.CiscoCLI, V6 = window.NLV6, out = [];
    const run = (n, d, c) => { const cli = new CiscoCLI(n, d.id); for (const x of c) cli.exec(x); };
    const conv = n => { for (let i = 0; i < 10; i++) n.recompute(); };
    const P = (name, exp, got, d) => out.push({ name, exp, got, d: d || '' });
    const inPfx = (ip, pfx) => ip && V6.isV6(ip) && V6.sameNet(pfx, ip, 64);

    // ===================== A) STATEFUL : adresse + options DNS/domaine + stabilité =====================
    {
      const n = new NL.Net();
      const r = n.addDevice('router', 0, 0, 'R'); const sw = n.addDevice('switch', 0, 1, 'SW');
      const h1 = n.addDevice('pc', -1, 2, 'H1'); const h2 = n.addDevice('pc', 1, 2, 'H2'); h1.os = { installed: true }; h2.os = { installed: true };
      n.connect(r.id, 'GigabitEthernet0/0', sw.id, 'FastEthernet0/1', 'auto');
      n.connect(h1.id, 'FastEthernet0', sw.id, 'FastEthernet0/2', 'auto');
      n.connect(h2.id, 'FastEthernet0', sw.id, 'FastEthernet0/3', 'auto');
      run(n, r, ['enable', 'conf t', 'ipv6 unicast-routing',
        'ipv6 dhcp pool LANPOOL', 'address prefix 2001:db8:1::/64', 'dns-server 2001:db8:1::53', 'domain-name lab.local', 'exit',
        'int g0/0', 'ipv6 address 2001:db8:1::1/64', 'ipv6 enable', 'no shutdown', 'ipv6 dhcp server LANPOOL', 'end']);
      conv(n);
      const ok1 = n.dhcpv6Request(h1); const ok2 = n.dhcpv6Request(h2); conv(n);
      P('Stateful : H1 obtient une adresse du préfixe 2001:db8:1::/64', 'oui', (ok1 && inPfx(h1.ip6, '2001:db8:1::')) ? 'oui' : 'non', 'ip6=' + (h1.ip6 || '∅'));
      P('Stateful : option DNS transmise', '2001:db8:1::53', h1.dns6 || '(aucune)', '');
      P('Stateful : option domaine transmise', 'lab.local', h1.domain6 || '(aucun)', '');
      P('Stateful : passerelle = lien-local du serveur (fe80::)', 'oui', (h1.gw6 && String(h1.gw6).toLowerCase().startsWith('fe80')) ? 'oui' : 'non', 'gw6=' + (h1.gw6 || '∅'));
      P('Stateful : deux clients → adresses distinctes', 'oui', (h1.ip6 && h2.ip6 && h1.ip6 !== h2.ip6) ? 'oui' : 'non', h1.ip6 + ' / ' + h2.ip6);
      const first = h1.ip6; n.dhcpv6Request(h1); conv(n);
      P('Stateful : bail stable par MAC (même adresse au renouvellement)', 'oui', h1.ip6 === first ? 'oui' : 'non', first + ' → ' + h1.ip6);
    }

    // ===================== B) STATELESS : SLAAC garde l'adresse, DHCPv6 ne donne que les options =====================
    {
      const n = new NL.Net();
      const r = n.addDevice('router', 0, 0, 'R'); const sw = n.addDevice('switch', 0, 1, 'SW');
      const h = n.addDevice('pc', 0, 2, 'H'); h.os = { installed: true };
      n.connect(r.id, 'GigabitEthernet0/0', sw.id, 'FastEthernet0/1', 'auto');
      n.connect(h.id, 'FastEthernet0', sw.id, 'FastEthernet0/2', 'auto');
      // pool d'OPTIONS sans préfixe d'adresse (stateless pur) + drapeau other-config
      run(n, r, ['enable', 'conf t', 'ipv6 unicast-routing',
        'ipv6 dhcp pool OPTS', 'dns-server 2001:db8:2::53', 'domain-name stateless.lab', 'exit',
        'int g0/0', 'ipv6 address 2001:db8:2::1/64', 'ipv6 enable', 'no shutdown', 'ipv6 nd other-config-flag', 'ipv6 dhcp server OPTS', 'end']);
      conv(n);
      const slaacOk = n.slaac(h); conv(n); const slaacAddr = h.ip6;
      P('Stateless : adresse obtenue par SLAAC (pas par DHCPv6)', 'oui', (slaacOk && inPfx(slaacAddr, '2001:db8:2::')) ? 'oui' : 'non', 'ip6=' + (slaacAddr || '∅'));
      const opt = n.dhcpv6InfoRequest(h); conv(n);
      P('Stateless : information-request fournit le DNS', '2001:db8:2::53', (opt && opt.dns) || h.dns6 || '(aucun)', '');
      P('Stateless : information-request fournit le domaine', 'stateless.lab', (opt && opt.domain) || h.domain6 || '(aucun)', '');
      P('Stateless : l’adresse N’EST PAS modifiée par DHCPv6', 'inchangée', h.ip6 === slaacAddr ? 'inchangée' : 'MODIFIÉE (anormal)', h.ip6);
    }

    // ===================== C) RELAIS : serveur central atteint via un routeur =====================
    {
      const n = new NL.Net();
      const r = n.addDevice('router', 0, 0, 'R');        // routeur-relais
      const srv = n.addDevice('router', 0, -1, 'SRV6');  // serveur DHCPv6 central
      const sw = n.addDevice('switch', 0, 1, 'SWA');     // lien client A
      const h = n.addDevice('pc', 0, 2, 'HA'); h.os = { installed: true };
      n.connect(r.id, 'GigabitEthernet0/1', srv.id, 'GigabitEthernet0/0', 'auto');  // liaison R—SRV (lien F)
      n.connect(r.id, 'GigabitEthernet0/0', sw.id, 'FastEthernet0/1', 'auto');       // R vers lien client A
      n.connect(h.id, 'FastEthernet0', sw.id, 'FastEthernet0/2', 'auto');
      // Serveur central : pool pour le préfixe du LIEN CLIENT (sélection par link-address), non lié à une interface
      run(n, srv, ['enable', 'conf t', 'ipv6 unicast-routing',
        'ipv6 dhcp pool RELAYPOOL', 'address prefix 2001:db8:a::/64', 'dns-server 2001:db8:a::53', 'domain-name relay.lab', 'exit',
        'int g0/0', 'ipv6 address 2001:db8:f::2/64', 'ipv6 enable', 'no shutdown', 'end']);
      // Routeur-relais : interface client avec destination de relais vers le serveur
      run(n, r, ['enable', 'conf t', 'ipv6 unicast-routing',
        'int g0/1', 'ipv6 address 2001:db8:f::1/64', 'ipv6 enable', 'no shutdown', 'exit',
        'int g0/0', 'ipv6 address 2001:db8:a::1/64', 'ipv6 enable', 'no shutdown', 'ipv6 dhcp relay destination 2001:db8:f::2', 'end']);
      conv(n);
      const ok = n.dhcpv6Request(h); conv(n);
      P('Relais : client servi par le serveur central (préfixe du lien 2001:db8:a::/64)', 'oui', (ok && inPfx(h.ip6, '2001:db8:a::')) ? 'oui' : 'non', 'ip6=' + (h.ip6 || '∅'));
      P('Relais : option DNS du serveur central', '2001:db8:a::53', h.dns6 || '(aucune)', '');
      P('Relais : option domaine du serveur central', 'relay.lab', h.domain6 || '(aucun)', '');
      P('Relais : passerelle = routeur-relais sur le lien (fe80::)', 'oui', (h.gw6 && String(h.gw6).toLowerCase().startsWith('fe80')) ? 'oui' : 'non', 'gw6=' + (h.gw6 || '∅'));

      // Contrôle négatif : sans destination de relais, pas de serveur sur le lien → aucune adresse
      const h2 = n.addDevice('pc', 1, 2, 'HB'); h2.os = { installed: true }; n.connect(h2.id, 'FastEthernet0', sw.id, 'FastEthernet0/3', 'auto');
      run(n, r, ['enable', 'conf t', 'int g0/0', 'no ipv6 dhcp relay destination 2001:db8:f::2', 'end']); conv(n);
      const okN = n.dhcpv6Request(h2); conv(n);
      P('Relais retiré : client NON servi (aucun serveur joignable sur le lien)', 'non servi', okN ? 'SERVI (anormal)' : 'non servi', 'ip6=' + (h2.ip6 || 'vide'));
    }

    return out;
  });
  return raw.map(x => ({ suite: 'DHCPv6 approfondi', ...x, pass: x.got === x.exp }));
}
