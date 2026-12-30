// NetLab — pare-feu IPv4 (régression). Relancé après toute modification du module pare-feu.
export const name = 'Pare-feu IPv4';
export default async function (pg) {
  const raw = await pg.evaluate(() => {
    const NL = window.NL, NLFW = window.NLFW, out = [];
    const P = (name, exp, got, d) => out.push({ name, exp, got, d: d || '' });
    function build(extra) {
      const n = new NL.Net(); const fw = NLFW.init(n, n.addDevice('router', 0, 0), 'pfsense');
      if (extra) fw.fwSim.rules.push(...extra);
      const keys = fw.portOrder.slice(0, 3);
      const mk = (ki, ip, srv) => { const h = n.addDevice(srv ? 'server' : 'pc', 0, ki + 1, 'H' + ki); Object.assign(h, { ipMode: 'static', ip, mask: '255.255.255.0', gw: fw.ports[keys[ki]].ip }); if (srv) { window.NLOS && window.NLOS.quickInstall(n, h, 'ubuntusrv'); h.apps = h.apps || {}; h.apps.web = { running: true }; h.apps.ssh = { running: true }; } n.connect(fw.id, keys[ki], h.id, h.portOrder[0], 'auto'); return h; };
      const pub = mk(0, '203.0.113.10'), cli = mk(1, '10.10.0.10'), dmz = mk(2, '172.16.0.10', true);
      for (let i = 0; i < 6; i++) n.recompute();
      return { n, fw, pub, cli, dmz };
    }
    const rep = (n, s, d) => { for (let i = 0; i < 4; i++) n.recompute(); return n.ping(s, d).status === 'reply'; };
    { const s = build(); P('CLIENT(LAN)→PUBLIC(WAN) autorisé (règle par défaut + PAT)', 'ok', rep(s.n, s.cli.id, '203.0.113.10') ? 'ok' : 'échec'); }
    { const s = build(); P('PUBLIC(WAN)→CLIENT(LAN) refusé', 'échec', rep(s.n, s.pub.id, '10.10.0.10') ? 'ok' : 'échec'); }
    { const s = build(); P('CLIENT(LAN)→WEB(DMZ) refusé (pas de règle)', 'échec', rep(s.n, s.cli.id, '172.16.0.10') ? 'ok' : 'échec'); }
    { const s = build([{ id: 'x', label: 'WAN→DMZ 80', action: 'allow', from: 'WAN', to: 'DMZ', proto: 'tcp', source: 'any', destination: 'any', port: '80', hits: 0 }]); P('Règle WAN→DMZ tcp/80 : HTTP PUBLIC→WEB ouvert', 'ouvert', s.n.tcpConnect(s.pub.id, '172.16.0.10', 80).status === 'open' ? 'ouvert' : 'fermé'); P('Règle WAN→DMZ tcp/80 : SSH (22) reste refusé', 'fermé', s.n.tcpConnect(s.pub.id, '172.16.0.10', 22).status === 'open' ? 'ouvert' : 'fermé'); }
    return out;
  });
  return raw.map(x => ({ suite: 'Pare-feu IPv4', ...x, pass: x.got === x.exp }));
}
