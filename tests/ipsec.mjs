// NetLab — IPsec site-à-site simulé. Modèle pédagogique (pas de vraie crypto ni d'échange IKE réel).
// On observe : état de SA, encapsulation ESP quand active, drop (pas d'envoi en clair) du trafic ACL quand inactive,
// trafic hors-ACL en clair, les deux sens, et la panne d'un tunnel déjà établi.
export const name = 'IPsec (simulé)';
export default async function (pg) {
  const raw = await pg.evaluate(() => {
    const NL = window.NL, CiscoCLI = window.CiscoCLI, out = [];
    const run = (n, d, c) => { const cli = new CiscoCLI(n, d.id); for (const x of c) cli.exec(x); };
    const conv = n => { for (let i = 0; i < 6; i++) n.recompute(); };
    const P = (name, exp, got, d) => out.push({ name, exp, got, d: d || '' });
    function build(keyB) {
      const n = new NL.Net(); const r1 = n.addDevice('router', -1, 0, 'R1'), r2 = n.addDevice('router', 1, 0, 'R2');
      const sw1 = n.addDevice('switch', -1, 1, 'SW1'), sw2 = n.addDevice('switch', 1, 1, 'SW2');
      const p1 = n.addDevice('pc', -1, 2, 'PC1'); Object.assign(p1, { ipMode: 'static', ip: '192.168.1.10', mask: '255.255.255.0', gw: '192.168.1.254' });
      const p2 = n.addDevice('pc', 1, 2, 'PC2'); Object.assign(p2, { ipMode: 'static', ip: '192.168.2.10', mask: '255.255.255.0', gw: '192.168.2.254' });
      n.connect(r1.id, 'GigabitEthernet0/1', r2.id, 'GigabitEthernet0/1', 'auto');
      n.connect(r1.id, 'GigabitEthernet0/0', sw1.id, 'FastEthernet0/1', 'auto'); n.connect(p1.id, 'FastEthernet0', sw1.id, 'FastEthernet0/2', 'auto');
      n.connect(r2.id, 'GigabitEthernet0/0', sw2.id, 'FastEthernet0/1', 'auto'); n.connect(p2.id, 'FastEthernet0', sw2.id, 'FastEthernet0/2', 'auto');
      const cfg = (lan, wan, peer, remote, key) => ['enable', 'conf t', 'int g0/0', 'ip address ' + lan + ' 255.255.255.0', 'no shutdown', 'int g0/1', 'ip address ' + wan + ' 255.255.255.252', 'no shutdown', 'ip route ' + remote + ' 255.255.255.0 ' + peer, 'crypto isakmp policy 10', 'encryption aes', 'hash sha', 'authentication pre-share', 'group 2', 'exit', 'crypto isakmp key ' + key + ' address ' + peer, 'crypto ipsec transform-set TSET esp-aes esp-sha-hmac', 'crypto map CMAP 10 ipsec-isakmp', 'set peer ' + peer, 'set transform-set TSET', 'match address 101', 'exit', 'access-list 101 permit ip ' + lan.replace(/\.\d+$/, '.0') + ' 0.0.0.255 ' + remote + ' 0.0.0.255', 'int g0/1', 'crypto map CMAP', 'end'];
      run(n, r1, cfg('192.168.1.254', '203.0.113.1', '203.0.113.2', '192.168.2.0', 'SECRET'));
      run(n, r2, cfg('192.168.2.254', '203.0.113.2', '203.0.113.1', '192.168.1.0', keyB));
      conv(n); return { n, r1, r2, p1, p2 };
    }
    const saUp = r => (r._ipsecSa || []).some(s => s.up);
    const reason = r => ((r._ipsecSa || [])[0] || {}).reason || '';
    const rep = (n, s, d) => { conv(n); return n.ping(s, d).status === 'reply'; };

    // 1. SA montée (clés OK)
    { const s = build('SECRET'); P('SA montée (clés OK, crypto map réciproque)', 'up', saUp(s.r1) ? 'up' : 'down', 'state=' + ((s.r1._ipsecSa || [])[0] || {}).state); }
    // 2. Encapsulation ESP quand SA active : compteur encaps > 0 après trafic ACL
    { const s = build('SECRET'); rep(s.n, s.p1.id, '192.168.2.10'); conv(s.n); const c = (s.r1._ipsecCount || {})['203.0.113.2'] || {}; P('ESP : encapsulation effective quand SA active (encaps>0)', 'ok', (c.enc || 0) > 0 ? 'ok' : 'échec', 'encaps=' + (c.enc || 0)); }
    // 3. Trafic ACL protégé : OK quand SA active
    { const s = build('SECRET'); P('Trafic protégé PC1→PC2 : OK quand SA active', 'ok', rep(s.n, s.p1.id, '192.168.2.10') ? 'ok' : 'échec'); }
    // 4. Deux sens : PC2→PC1 aussi
    { const s = build('SECRET'); P('Deux sens : PC2→PC1 également OK', 'ok', rep(s.n, s.p2.id, '192.168.1.10') ? 'ok' : 'échec'); }
    // 5. Clé fausse → SA DOWN + raison
    { const s = build('AUTRE'); P('Clés non concordantes → SA DOWN', 'down', saUp(s.r1) ? 'up' : 'down', 'raison=' + reason(s.r1)); P('Raison correcte (clés)', 'ok', /clés|concord/i.test(reason(s.r1)) ? 'ok' : 'autre'); }
    // 6. Pas d'envoi en clair : trafic ACL bloqué quand SA inactive
    { const s = build('AUTRE'); P('Trafic protégé PC1→PC2 bloqué quand SA inactive (pas de clair)', 'échec', rep(s.n, s.p1.id, '192.168.2.10') ? 'ok' : 'échec'); }
    // 7. Trafic HORS ACL crypto : passe normalement même SA inactive (PC1 → WAN de R2)
    { const s = build('AUTRE'); P('Hors ACL crypto (PC1→203.0.113.2) : routé normalement malgré SA inactive', 'ok', rep(s.n, s.p1.id, '203.0.113.2') ? 'ok' : 'échec'); }
    // 8. Panne d'un tunnel établi : SA up puis coupure du lien WAN de R2 → SA down → trafic ACL retombe
    { const s = build('SECRET'); const before = rep(s.n, s.p1.id, '192.168.2.10'); run(s.n, s.r2, ['enable', 'conf t', 'int g0/1', 'shutdown', 'end']); conv(s.n); const after = rep(s.n, s.p1.id, '192.168.2.10'); P('Panne d\u2019un tunnel établi : trafic protégé retombe', 'ok/échec', (before ? 'ok' : 'échec') + '/' + (after ? 'ok' : 'échec')); }
    return out;
  });
  return raw.map(x => ({ suite: 'IPsec (simulé)', ...x, pass: x.got === x.exp }));
}
