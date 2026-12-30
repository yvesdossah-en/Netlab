// NetLab — suite pare-feu IPv6 (durcie). Oracle = résultat attendu fixé d'avance.
// Lancé par tests/run.mjs. Chaque entrée : {suite,name,exp,got,pass,d}.
export const name = 'Pare-feu IPv6';
export default async function (pg) {
  const raw = await pg.evaluate(() => {
    const NL = window.NL, NLFW = window.NLFW; const out = [];
    function build(mode, extraRules) {
      const n = new NL.Net();
      const fw = NLFW.init(n, n.addDevice('router', 0, 0), 'pfsense'); fw.name = 'FW'; fw.ipv6Routing = true;
      fw.fwSim.ipv6 = mode; if (extraRules) fw.fwSim.rules6.push(...extraRules);
      const keys = fw.portOrder.slice(0, 3), nh = ['2001:db8:a::1', '2001:db8:b::1', '2001:db8:c::1'];
      const mk = (ki, nm, addr) => { const h = n.addDevice('pc', 0, ki + 1, nm); Object.assign(h, { ip6: addr, plen6: 64, routes6: [{ prefix: '::', plen: 0, nh: nh[ki] }] }); n.connect(fw.id, keys[ki], h.id, h.portOrder[0], 'auto'); return h; };
      const pub = mk(0, 'PUBLIC', '2001:db8:a::10'), cli = mk(1, 'CLIENT', '2001:db8:b::10'), dmz = mk(2, 'WEB', '2001:db8:c::10');
      for (let i = 0; i < 6; i++) n.recompute();
      return { n, fw, pub, cli, dmz };
    }
    const rep = st => st === 'reply';
    const P = (name, exp, got, d) => out.push({ name, exp, got, d: d || '' });

    { const s = build('filter'); P('LAN→WAN autorisé (règle) + ND fonctionnel en mode filter', 'ok', rep(s.n.ping6(s.cli.id, '2001:db8:a::10').status) ? 'ok' : 'échec'); }
    { const s = build('filter'); P('WAN→LAN nouvelle connexion entrante refusée', 'échec', rep(s.n.ping6(s.pub.id, '2001:db8:b::10').status) ? 'ok' : 'échec'); }
    { const s = build('filter'); P('LAN→DMZ refusé (pas de règle)', 'échec', rep(s.n.ping6(s.cli.id, '2001:db8:c::10').status) ? 'ok' : 'échec'); }
    { const s = build('filter'); const a = rep(s.n.ping6(s.cli.id, '2001:db8:a::10').status); const b = rep(s.n.ping6(s.pub.id, '2001:db8:b::10').status); P('État directionnel : réponse autorisée, entrant inverse refusé', 'ok/échec', (a ? 'ok' : 'échec') + '/' + (b ? 'ok' : 'échec')); }
    { const s = build('filter'); s.n.ping6(s.cli.id, '2001:db8:a::10'); const st = window.NLFW.states6(s.fw) || []; const ok = st.length === 1 && st[0].proto === 'icmp6' && st[0].token != null && st[0].from === 'LAN' && st[0].to === 'WAN'; P('Suivi d\u2019état : corrélation src/dst/proto/id', 'ok', ok ? 'ok' : 'échec', JSON.stringify(st[0] || {})); }
    { const s = build('filter'); s.n.ping6(s.cli.id, '2001:db8:a::10'); const before = (window.NLFW.states6(s.fw) || []).length; if (s.fw._fwStates6[0]) s.fw._fwStates6[0].until = Date.now() - 1; const after = (window.NLFW.states6(s.fw) || []).length; P('Expiration d\u2019état : purge après délai', 'ok', (before === 1 && after === 0) ? 'ok' : 'échec', 'avant=' + before + ' après=' + after); }
    { const s1 = build('filter'); const noSelf = rep(s1.n.ping6(s1.cli.id, '2001:db8:b::1').status); const s2 = build('filter', [{ id: 'self', label: 'LAN→SELF', action: 'allow', from: 'LAN', to: 'SELF', proto: 'icmp6', source: 'any', destination: 'any', port: 'any', hits: 0 }]); const withSelf = rep(s2.n.ping6(s2.cli.id, '2001:db8:b::1').status); P('SELF : accès pare-feu refusé sans règle', 'échec', noSelf ? 'ok' : 'échec'); P('SELF : accès pare-feu autorisé avec règle LAN→SELF', 'ok', withSelf ? 'ok' : 'échec'); }
    { const s = build('filter'); P('Link-local (fe80::) non routé entre zones', 'échec', rep(s.n.ping6(s.cli.id, 'fe80::99').status) ? 'ok' : 'échec'); }
    { const s = build('block'); P('Mode block : tout IPv6 jeté (défaut sûr)', 'échec', rep(s.n.ping6(s.cli.id, '2001:db8:a::10').status) ? 'ok' : 'échec'); }
    { const s = build('filter', [{ id: 'x', label: 'WAN→DMZ ICMPv6', action: 'allow', from: 'WAN', to: 'DMZ', proto: 'icmp6', source: 'any', destination: 'any', port: 'any', hits: 0 }]); P('Règle WAN→DMZ ICMPv6 → PUBLIC→WEB autorisé', 'ok', rep(s.n.ping6(s.pub.id, '2001:db8:c::10').status) ? 'ok' : 'échec'); }

    // --- Exceptions IPv6 (RA 134, Redirect 137, multicast) : exempté SI portée lien, FILTRÉ si portée globale ---
    // Injection boîte-blanche sur l'interface WAN (aucune règle WAN→LAN) ; un paquet filtré produit un refus au journal.
    function inject(frame) {
      const s = build('filter'); const wan = Object.keys(s.fw.fwSim.zones).find(k => s.fw.fwSim.zones[k] === 'WAN');
      const before = (s.fw._fwLog || []).filter(x => x.action === 'deny').length;
      try { s.n.l3Handle(s.fw, { key: wan }, frame); } catch (e) { }
      const after = (s.fw._fwLog || []).filter(x => x.action === 'deny').length;
      return after > before; // true = filtré (refus journalisé) ; false = exempté (passé au traitement local)
    }
    const ip6 = (src, dst, type) => ({ type: 'ip6', payload: { src, dst, proto: 'icmp6', icmp6: { type, id: 0, seq: 0 }, hlim: 255 } });
    P('RA (134) multicast ff02::1 → exempté (portée lien)', 'exempté', inject(ip6('fe80::1', 'ff02::1', 134)) ? 'filtré' : 'exempté');
    P('Redirect (137) link-local fe80 → exempté (portée lien)', 'exempté', inject(ip6('fe80::1', 'fe80::2', 137)) ? 'filtré' : 'exempté');
    P('Multicast ff02 (echo) → exempté (non routé entre zones)', 'exempté', inject(ip6('2001:db8:a::9', 'ff02::1', 128)) ? 'filtré' : 'exempté');
    P('RA (134) portée GLOBALE (anormal) → FILTRÉ (pas d\u2019exception trop large)', 'filtré', inject(ip6('2001:db8:a::9', '2001:db8:b::9', 134)) ? 'filtré' : 'exempté');
    return out;
  });
  return raw.map(x => ({ suite: 'Pare-feu IPv6', ...x, pass: x.got === x.exp }));
}
