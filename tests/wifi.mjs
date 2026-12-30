// NetLab — Wi-Fi (point d'accès + association WPA2). Oracle : association selon SSID/PSK + connectivité.
export const name = 'Wi-Fi';
export default async function (pg) {
  const raw = await pg.evaluate(() => {
    const NL = window.NL, out = [];
    const conv = n => { for (let i = 0; i < 8; i++) n.recompute(); };
    const P = (name, exp, got, d) => out.push({ name, exp, got, d: d || '' });
    function build(ssid, psk) {
      const n = new NL.Net();
      const r = n.addDevice('router', 0, -1, 'R'); const ap = n.addDevice('switch', 0, 0, 'AP'); ap.subtype = 'ap'; ap.ssids = [{ name: 'NETLAB', psk: 'motdepasse', vlan: 1 }];
      const h = n.addDevice('pc', 0, 1, 'PORTABLE'); window.NLOS && window.NLOS.quickInstall(n, h, 'win11'); Object.assign(h, { ipMode: 'static', ip: '192.168.1.10', mask: '255.255.255.0', gw: '192.168.1.254', wifiSSID: ssid, wifiPsk: psk });
      n.connect(ap.id, 'GigabitEthernet0/1', r.id, 'GigabitEthernet0/0', 'auto');
      // config IP du routeur (passerelle)
      const CiscoCLI = window.CiscoCLI; const c = new CiscoCLI(n, r.id); ['enable', 'conf t', 'int g0/0', 'ip address 192.168.1.254 255.255.255.0', 'no shutdown', 'end'].forEach(x => c.exec(x));
      conv(n); return { n, h, r };
    }
    // 1. SSID + PSK corrects -> association + connectivité vers la passerelle
    { const s = build('NETLAB', 'motdepasse'); const assoc = !!s.h._assocAp; const ping = s.n.ping(s.h.id, '192.168.1.254').status === 'reply'; P('Association (SSID+PSK corrects) + ping passerelle', 'ok', (assoc && ping) ? 'ok' : 'échec', 'assoc=' + assoc + ' ping=' + ping); }
    // 2. Mauvais PSK -> pas d'association
    { const s = build('NETLAB', 'mauvais'); P('Mauvais PSK → pas d\u2019association', 'non associé', s.h._assocAp ? 'associé' : 'non associé'); }
    // 3. SSID inconnu -> pas d'association
    { const s = build('AUTRE', 'motdepasse'); P('SSID inconnu → pas d\u2019association', 'non associé', s.h._assocAp ? 'associé' : 'non associé'); }
    return out;
  });
  return raw.map(x => ({ suite: 'Wi-Fi', ...x, pass: x.got === x.exp }));
}
