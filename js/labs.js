/* NETLAB — labos d'exemple */
(function () {
  'use strict';
  const { NLOS } = window;
  function host(net, type, os, x, y, name, ip) {
    const d = net.addDevice(type, x, y); d.os = { id: os, installed: false };
    NLOS.quickInstall(net, d, os); d.name = name;
    if (NLOS.OS[os].family === 'linux') d.fs = NLOS.defaultFs(d);
    if (ip === 'dhcp') { d.ipMode = 'dhcp'; d.ip = d.mask = d.gw = d.dns = ''; }
    else if (ip) Object.assign(d, { ipMode: 'static', ip: ip[0], mask: ip[1] || '255.255.255.0', gw: ip[2] || '', dns: ip[3] || '' });
    else Object.assign(d, { ipMode: 'static', ip: '', mask: '', gw: '', dns: '' });
    return d;
  }
  function cisco(net, type, x, y, name) { const d = net.addDevice(type, x, y); d.name = name; return d; }
  const C = (net, a, ap, b, bp) => net.connect(a.id, ap, b.id, bp, 'auto');
  const note = (net, x, y, text) => net.notes.push({ id: 'n' + Math.random().toString(36).slice(2, 8), x, y, text });

  const LABS = [
    {
      name: 'Atelier · Interfaces et matériel',
      desc: 'Parc prêt à explorer : Windows, Server, GNOME, consoles Linux, Proxmox et châssis Cisco.',
      build(net, api) {
        const sw=cisco(net,'switch',0,0,'SW-ATELIER');
        const r=cisco(net,'router',0,-170,'R-PASSERELLE');
        api.run(r,['enable','configure terminal','interface GigabitEthernet0/0','ip address 10.20.0.1 255.255.255.0','no shutdown','end','write memory']);
        C(net,r,'GigabitEthernet0/0',sw,'GigabitEthernet0/1');
        const catalog=[
          ['pc','win11','PC-W11'],['pc','win10','PC-W10'],['pc','ubuntu','UBUNTU'],
          ['server','winsrv2025','SRV-2025'],['server','winsrv2022','SRV-CORE'],['server','debian','DEBIAN-GNOME'],
          ['server','ubuntusrv','UBUNTU-SRV'],['server','debian','DEBIAN-CLI'],['server','proxmox','PVE'],
          ['laptop','win11','LAPTOP-W11']
        ];
        catalog.forEach(([type,os,name],i)=>{
          const d=host(net,type,os,(i%3-1)*250,170+Math.floor(i/3)*180,name,['10.20.0.'+(11+i),'255.255.255.0','10.20.0.1']);
          if(name==='SRV-CORE'){d.os.core=true;d.os.edition='Windows Server 2022 Standard (Server Core)';}
          if(name==='DEBIAN-GNOME')d.os.desktop=true;
          C(net,d,d.portOrder[0],sw,'FastEthernet0/'+(i+1));
        });
        note(net,120,-210,'ATELIER DES INTERFACES\nRéseau 10.20.0.0/24\nProxmox : https://10.20.0.19:8006');
      },
      guide: '<h3>Explorer les machines</h3><p>Touche une machine pour ouvrir son système. Windows et GNOME disposent de menus et d’applications ; Server Core, Ubuntu Server et Debian CLI restent en console.</p><h3>Matériel et câbles</h3><p>Dans chaque fenêtre, ouvre <b>Matériel &amp; ports</b>. Touche un connecteur pour voir son voisin. Éteins le switch pour observer les liaisons tomber, puis rallume-le. Touche un câble sur le plan pour l’inspecter.</p><h3>Administration Proxmox</h3><p>Depuis Edge ou Firefox dans un PC du labo : <b>https://10.20.0.19:8006</b>, compte <b>root</b>, mot de passe de démonstration <b>P@ssw0rd</b>.</p><p>Pour pratiquer une installation, crée un nouveau plan et ajoute une machine depuis le tiroir Matériel. Les étapes sont simulées, sans ISO.</p>'
    },

    {
      name: 'Atelier · Panne DHCP / DNS à diagnostiquer',
      desc: 'Les PC obtiennent bien une adresse, mais aucun nom ne se résout. À toi de trouver et corriger la panne.',
      build(net, api) {
        const sw = cisco(net, 'switch', 0, 0, 'SW');
        const r = cisco(net, 'router', 0, -180, 'R-GW');
        api.run(r, ['enable', 'configure terminal', 'interface GigabitEthernet0/0', 'ip address 192.168.10.254 255.255.255.0', 'no shutdown', 'end']);
        C(net, r, 'GigabitEthernet0/0', sw, 'GigabitEthernet0/1');
        const srv = host(net, 'server', 'winsrv2025', 0, 150, 'SRV', ['192.168.10.1', '255.255.255.0', '192.168.10.254', '192.168.10.1']);
        srv.services.dhcp.installed = true; srv.services.dhcp.on = true;
        // PANNE VOLONTAIRE : le pool distribue un serveur DNS inexistant (192.168.10.9 au lieu de 192.168.10.1)
        srv.services.dhcp.pools = [{ name: 'LAN', gw: '192.168.10.254', dns: '192.168.10.9', start: '192.168.10.100', mask: '255.255.255.0', max: 50 }];
        srv.services.dns.installed = true; srv.services.dns.on = true;
        srv.services.dns.records = [{ name: 'srv.lab', type: 'A', ip: '192.168.10.1' }, { name: 'intranet.lab', type: 'A', ip: '192.168.10.1' }];
        C(net, srv, srv.portOrder[0], sw, 'FastEthernet0/1');
        const pc1 = host(net, 'pc', 'win11', -250, 150, 'PC-1', 'dhcp');
        const pc2 = host(net, 'pc', 'ubuntu', 250, 150, 'PC-2', 'dhcp');
        C(net, pc1, 'FastEthernet0', sw, 'FastEthernet0/2'); C(net, pc2, 'FastEthernet0', sw, 'FastEthernet0/3');
        note(net, 300, -120, 'Réseau 192.168.10.0/24\nSRV : DHCP + DNS (192.168.10.1)\nNoms : srv.lab, intranet.lab\nSymptôme : adresse OK, résolution KO');
      },
      guide: '<h3>Symptôme</h3><p>Les postes reçoivent une adresse par DHCP, mais <b>aucun nom ne se résout</b> (ex. <code>ping srv.lab</code> échoue alors que <code>ping 192.168.10.1</code> fonctionne).</p>' +
        '<h3>1 · Observe les paramètres obtenus</h3><p>Sur <b>PC-1</b> › Invite de commandes : <code>ipconfig /all</code>. Compare l’<b>adresse</b>, la <b>passerelle</b> et surtout le <b>serveur DNS</b> distribué avec la réalité du réseau (le DNS tourne sur <b>192.168.10.1</b>).</p>' +
        '<h3>2 · Vérifie l’échange, pas seulement le ping</h3><p>Teste <code>ping 192.168.10.254</code> (passerelle, doit réussir) puis <code>ping srv.lab</code> (doit échouer : « impossible de résoudre »). Le problème est donc la <b>résolution de noms</b>, pas la connectivité IP.</p>' +
        '<h3>3 · Trouve la cause sur le serveur</h3><p>Ouvre <b>SRV</b> (Windows Server) et lance la <b>Console DHCP</b> (icône du bureau / barre des tâches, ou Gestionnaire de serveur). Dans l’étendue <b>LAN</b>, la colonne <b>Serveur DNS</b> vaut <b>192.168.10.9</b> — une adresse <b>sans serveur DNS</b>. C’est la panne.</p>' +
        '<h3>4 · Corrige et revérifie</h3><p>Mets le champ <b>Serveur DNS</b> de l’étendue à <b>192.168.10.1</b>, puis <b>Enregistrer</b>. Sur chaque PC, <b>renouvelle le bail</b> (<code>ipconfig /renew</code>), refais <code>ipconfig /all</code> (DNS = .1) puis <code>ping srv.lab</code> : la résolution doit réussir.</p>' +
        '<p style="color:var(--mut)">Bonus : arrête le service DNS sur SRV (onglet Services) et observe la différence entre « serveur DNS injoignable » (délai) et « nom inconnu » (<code>ping nexistepas.lab</code>).</p>'
    },

    {
      name: 'Atelier · Panne DHCPv6 (relais) à diagnostiquer',
      desc: 'Le client en « ipv6 address dhcp » n’obtient qu’un lien-local. Trouve pourquoi le relais échoue.',
      build(net, api) {
        const client = cisco(net, 'router', -260, 150, 'CLIENT');
        const r = cisco(net, 'router', 0, 0, 'R-RELAIS');
        const srv = cisco(net, 'router', 260, -40, 'SRV6');
        const sw = cisco(net, 'switch', -130, 150, 'SW-A');
        C(net, client, 'GigabitEthernet0/0', sw, 'FastEthernet0/1');
        C(net, r, 'GigabitEthernet0/0', sw, 'FastEthernet0/2');
        C(net, r, 'GigabitEthernet0/1', srv, 'GigabitEthernet0/0');
        // Serveur central : pool pour le préfixe du lien client, prêt et joignable
        api.run(srv, ['enable', 'configure terminal', 'ipv6 unicast-routing',
          'ipv6 dhcp pool RELAYPOOL', 'address prefix 2001:db8:a::/64', 'dns-server 2001:db8:a::53', 'domain-name labo.lab', 'exit',
          'interface GigabitEthernet0/0', 'ipv6 address 2001:db8:f::2/64', 'ipv6 enable', 'no shutdown', 'exit',
          'ipv6 route 2001:db8:a::/64 2001:db8:f::1', 'end']); // route retour vers le lien client (via le relais)
        // Routeur-relais : PANNE VOLONTAIRE — destination de relais erronée (::9 au lieu de ::2)
        api.run(r, ['enable', 'configure terminal', 'ipv6 unicast-routing',
          'interface GigabitEthernet0/1', 'ipv6 address 2001:db8:f::1/64', 'ipv6 enable', 'no shutdown', 'exit',
          'interface GigabitEthernet0/0', 'ipv6 address 2001:db8:a::1/64', 'ipv6 enable', 'no shutdown', 'ipv6 dhcp relay destination 2001:db8:f::9', 'end']);
        // Client : demande une adresse par DHCPv6
        api.run(client, ['enable', 'configure terminal', 'ipv6 unicast-routing', 'interface GigabitEthernet0/0', 'ipv6 enable', 'ipv6 address dhcp', 'no shutdown', 'end']);
        note(net, -260, 250, 'Lien client : 2001:db8:a::/64\nServeur central SRV6 : 2001:db8:f::2\nSymptôme : CLIENT n’a qu’un lien-local');
      },
      guide: '<h3>Symptôme</h3><p>Le routeur <b>CLIENT</b> est en <code>ipv6 address dhcp</code> mais n’obtient <b>aucune adresse globale</b> : seul un lien-local (<code>FE80::</code>) apparaît. Aucun serveur DHCPv6 n’est sur son lien : il faut passer par un <b>relais</b>.</p>' +
        '<h3>1 · Constate la panne</h3><p>Sur <b>CLIENT</b> › CLI : <code>show ipv6 interface brief</code>. L’interface g0/0 est <i>up</i> mais ne porte qu’une adresse <code>FE80::…</code> — pas de préfixe <code>2001:db8:a::</code>.</p>' +
        '<h3>2 · Vérifie que le serveur est prêt</h3><p>Sur <b>SRV6</b> : <code>show ipv6 dhcp pool</code> → le pool <b>RELAYPOOL</b> sert bien <b>2001:db8:a::/64</b>. Teste la joignabilité depuis <b>R-RELAIS</b> : <code>ping ipv6 2001:db8:f::2</code> (doit réussir). Le serveur n’est donc pas en cause.</p>' +
        '<h3>3 · Localise l’erreur sur le relais</h3><p>Sur <b>R-RELAIS</b> : <code>show running-config interface g0/0</code>. La ligne <code>ipv6 dhcp relay destination <b>2001:db8:f::9</b></code> pointe vers une <b>mauvaise adresse</b> (le serveur est en <b>::2</b>).</p>' +
        '<h3>4 · Corrige et revérifie</h3><p>Sur <b>R-RELAIS</b> : <code>interface g0/0</code> / <code>no ipv6 dhcp relay destination 2001:db8:f::9</code> / <code>ipv6 dhcp relay destination 2001:db8:f::2</code> / <code>end</code>. Reviens sur <b>CLIENT</b> : <code>show ipv6 interface brief</code> → une adresse <b>2001:db8:a::…</b> doit apparaître. Le relais achemine désormais la demande vers le bon serveur.</p>' +
        '<h3>5 · Teste la connectivité après attribution</h3><p>Sur <b>CLIENT</b> : <code>ping ipv6 2001:db8:a::1</code> (la passerelle sur le lien, directement joignable) doit réussir. Pour joindre le serveur central <b>2001:db8:f::2</b> (autre lien), il faut une <b>route par défaut</b> : <code>ping ipv6 2001:db8:f::2</code>.</p>' +
        '<h3>D’où vient la route par défaut ? (indépendante de DHCPv6)</h3><p>Point important : <b>DHCPv6 ne distribue pas de passerelle</b>. En IPv6, un hôte apprend sa route par défaut via les <b>annonces de routeur (RA)</b> émises par le routeur du lien (champ « default router »), c’est‑à‑dire son adresse <b>lien-local</b> — pas par DHCPv6. Sur un <b>routeur</b> client (comme ici), on la pose explicitement : <code>ipv6 route ::/0 2001:db8:a::1</code>. Vérifie ensuite <code>ping ipv6 2001:db8:f::2</code> : la connectivité de bout en bout fonctionne, bien que l’adresse vienne du DHCPv6 et la route du RA / d’une route statique.</p>'
    },

    {
      name: 'Atelier · Panne DNS : nom impossible à résoudre',
      desc: 'Le réseau répond en IP, mais « intranet.lab » ne se résout pas. Diagnostique, corrige, accède au service.',
      build(net, api) {
        const sw = cisco(net, 'switch', 0, 0, 'SW');
        const r = cisco(net, 'router', 0, -180, 'R-GW');
        api.run(r, ['enable', 'configure terminal', 'interface GigabitEthernet0/0', 'ip address 192.168.20.254 255.255.255.0', 'no shutdown', 'end']);
        C(net, r, 'GigabitEthernet0/0', sw, 'GigabitEthernet0/1');
        const srv = host(net, 'server', 'winsrv2025', 0, 160, 'SRV', ['192.168.20.1', '255.255.255.0', '192.168.20.254', '192.168.20.1']);
        // DHCP : distribue bien le serveur DNS (.1) — le réseau fonctionne
        srv.services.dhcp.installed = true; srv.services.dhcp.on = true;
        srv.services.dhcp.pools = [{ name: 'LAN', gw: '192.168.20.254', dns: '192.168.20.1', start: '192.168.20.100', mask: '255.255.255.0', max: 50 }];
        // DNS actif, mais PANNE VOLONTAIRE : l'enregistrement « intranet.lab » MANQUE (srv.lab existe)
        srv.services.dns.installed = true; srv.services.dns.on = true;
        srv.services.dns.records = [{ name: 'srv.lab', type: 'A', ip: '192.168.20.1' }];
        srv.apps.web = { running: true, kind: 'iis' }; // le service à atteindre : site intranet (IIS)
        C(net, srv, srv.portOrder[0], sw, 'FastEthernet0/1');
        const pc = host(net, 'pc', 'win11', -250, 160, 'PC-1', 'dhcp');
        C(net, pc, 'FastEthernet0', sw, 'FastEthernet0/2');
        note(net, 300, -120, 'Réseau 192.168.20.0/24\nSRV : DHCP + DNS + Web (192.168.20.1)\nSite visé : http://intranet.lab\nSymptôme : IP OK, nom KO');
      },
      guide: '<h3>Symptôme</h3><p>Le poste atteint le serveur <b>par son adresse</b> (<code>ping 192.168.20.1</code> réussit) mais <b>pas par son nom</b> : <code>http://intranet.lab</code> et <code>ping intranet.lab</code> échouent. Le réseau fonctionne ; c’est la <b>résolution de noms</b> qui est en cause.</p>' +
        '<h3>1 · Confirme que l’IP marche, pas le nom</h3><p>Sur <b>PC-1</b> › Invite de commandes : <code>ping 192.168.20.1</code> (réussit) puis <code>ping intranet.lab</code> (« impossible de résoudre le nom d’hôte »).</p>' +
        '<h3>2 · Le serveur DNS est-il bien joignable et interrogé ?</h3><p><code>ipconfig /all</code> → le <b>serveur DNS</b> est <b>192.168.20.1</b> (distribué par DHCP). Teste <code>nslookup srv.lab</code> : il <b>répond</b> (le service DNS tourne). Donc le DNS marche, mais il ne connaît pas <b>intranet.lab</b>.</p>' +
        '<h3>3 · Trouve la cause sur le serveur</h3><p>Ouvre <b>SRV</b> (Windows Server) et lance le <b>Gestionnaire DNS</b> (icône du bureau / barre des tâches). La zone contient <code>srv.lab</code> mais <b>pas</b> <code>intranet.lab</code> : l’enregistrement <b>A manquant</b> est la panne.</p>' +
        '<h3>4 · Corrige et accède au service</h3><p>Dans la ligne d’ajout, saisis <b>Nom</b> <code>intranet.lab</code>, <b>Type</b> <code>A</code>, <b>Valeur</b> <code>192.168.20.1</code>, puis <b>Ajouter</b>.</p>' +
        '<p><b>Navigation entre fenêtres (mobile).</b> Sur iPhone, une seule fenêtre d’équipement est ouverte à la fois et elle couvre le plan : <b>ferme la fenêtre de SRV avec son bouton ✕</b> avant de toucher un autre équipement.</p>' +
        '<p><b>Renouvelle le bail DHCP du client.</b> Ouvre <b>PC-1</b> › <b>Configuration IP</b> et touche <b>« Renouveler le bail DHCP »</b> (équivalent <code>ipconfig /renew</code>) : le poste reçoit alors l’adresse et le <b>serveur DNS 192.168.20.1</b>. Sans ce renouvellement, le nom ne se résout pas encore.</p>' +
        '<p>Puis sur <b>PC-1</b> : <code>nslookup intranet.lab</code> (résout vers .1), <code>ping intranet.lab</code> (répond), et ouvre le navigateur (<b>Microsoft Edge</b>) sur <b>http://intranet.lab</b> : la page du site (IIS) doit s’afficher — le service est accessible <b>par son nom</b>.</p>'
    },

    {
      name: '1 · Premier réseau local', desc: 'Deux PC Windows 11 et un switch. Idéal pour découvrir ping, ipconfig et la table MAC.',
      build(net, api) {
        const sw = cisco(net, 'switch', 0, 0, 'SW1');
        const a = host(net, 'pc', 'win11', -200, 150, 'PC-01', ['192.168.1.11', '255.255.255.0']);
        const b = host(net, 'pc', 'win11', 200, 150, 'PC-02', ['192.168.1.12', '255.255.255.0']);
        C(net, a, 'FastEthernet0', sw, 'FastEthernet0/1'); C(net, b, 'FastEthernet0', sw, 'FastEthernet0/2');
        note(net, -260, -120, 'Réseau 192.168.1.0/24\nOuvre PC-01 › Invite de commandes › ping 192.168.1.12\nPuis SW1 › CLI : enable / show mac address-table');
      },
      guide: '<ol><li>Ouvre <b>PC-01</b> › Invite de commandes › <code>ipconfig</code> puis <code>ping 192.168.1.12</code>.</li><li>Passe en mode <b>Simulation</b> et relance le ping : observe l’ARP (jaune) puis l’ICMP (rose).</li><li>Ouvre <b>SW1</b> › CLI : <code>enable</code> puis <code>show mac address-table</code>.</li><li>Défi : ajoute un 3e PC avec l’adresse 192.168.1.13 et teste-le.</li></ol>'
    },
    {
      name: '2 · VLAN, routage inter-VLAN et DHCP', desc: 'Router-on-a-stick : 2 VLAN, sous-interfaces dot1Q, trunk et DHCP sur le routeur. Entièrement configuré.',
      build(net, api) {
        const r = cisco(net, 'router', 0, -170, 'R1'), sw = cisco(net, 'switch', 0, 0, 'SW1');
        const pcs = [['PC-ADM-1', -330, 'win11', 1], ['PC-ADM-2', -110, 'win10', 2], ['PC-ELV-1', 110, 'ubuntu', 11], ['PC-ELV-2', 330, 'win11', 12]].map(([n, x, os, p]) => { const d = host(net, 'pc', os, x, 170, n, 'dhcp'); C(net, d, 'FastEthernet0', sw, 'FastEthernet0/' + p); return d; });
        C(net, sw, 'GigabitEthernet0/1', r, 'GigabitEthernet0/0');
        api.run(sw, ['enable', 'conf t', 'vlan 10', 'name ADMIN', 'vlan 20', 'name ELEVES', 'exit', 'interface range f0/1-10', 'switchport mode access', 'switchport access vlan 10', 'interface range f0/11-20', 'switchport mode access', 'switchport access vlan 20', 'interface g0/1', 'switchport mode trunk', 'switchport trunk allowed vlan 10,20', 'end', 'write memory']);
        api.run(r, ['enable', 'conf t', 'interface g0/0', 'no shutdown', 'interface g0/0.10', 'description VLAN ADMIN', 'encapsulation dot1Q 10', 'ip address 192.168.10.254 255.255.255.0', 'interface g0/0.20', 'description VLAN ELEVES', 'encapsulation dot1Q 20', 'ip address 192.168.20.254 255.255.255.0', 'exit', 'ip dhcp excluded-address 192.168.10.200 192.168.10.254', 'ip dhcp excluded-address 192.168.20.200 192.168.20.254', 'ip dhcp pool ADMIN', 'network 192.168.10.0 255.255.255.0', 'default-router 192.168.10.254', 'dns-server 192.168.10.254', 'ip dhcp pool ELEVES', 'network 192.168.20.0 255.255.255.0', 'default-router 192.168.20.254', 'dns-server 192.168.20.254', 'end', 'write memory']);
        for (const p of pcs) net.dhcpRenew(p.id);
        note(net, -420, -230, 'VLAN 10 ADMIN : 192.168.10.0/24 (Fa0/1-10)\nVLAN 20 ELEVES : 192.168.20.0/24 (Fa0/11-20)\nTrunk SW1 Gi0/1 ↔ R1 Gi0/0 (sous-interfaces .10 et .20)');
      },
      guide: '<ol><li>Les 4 PC ont obtenu leur adresse par DHCP : vérifie avec <code>ipconfig /all</code> (ou <code>ip a</code> sur Ubuntu).</li><li>Depuis PC-ADM-1, ping PC-ELV-2 : le trafic passe par le routeur (routage inter-VLAN). Vérifie avec <code>tracert</code>.</li><li>Sur SW1 : <code>show vlan brief</code>, <code>show interfaces trunk</code>. Sur R1 : <code>show ip interface brief</code>, <code>show ip dhcp binding</code>, <code>show running-config</code>.</li><li>Défi : crée un VLAN 30 « SERVEURS » (ports Fa0/21-24), la sous-interface Gi0/0.30 et un pool DHCP.</li></ol>'
    },
    {
      name: '3 · OSPF entre trois sites', desc: 'Trois routeurs reliés en série, chaque site a son LAN. OSPF zone 0 configuré : observe la convergence.',
      build(net, api) {
        const r = [cisco(net, 'router', -320, 0, 'R-PARIS'), cisco(net, 'router', 0, 0, 'R-LYON'), cisco(net, 'router', 320, 0, 'R-NICE')];
        C(net, r[0], 'GigabitEthernet0/1', r[1], 'GigabitEthernet0/1'); C(net, r[1], 'GigabitEthernet0/2', r[2], 'GigabitEthernet0/2');
        const lan = [['10.1.0', 'PC-PARIS'], ['10.2.0', 'PC-LYON'], ['10.3.0', 'PC-NICE']].map(([n, name], i) => { const sw = cisco(net, 'switch', r[i].x, 150, 'SW-' + name.slice(3)); const p = host(net, 'pc', i === 1 ? 'ubuntu' : 'win11', r[i].x, 290, name, [n + '.10', '255.255.255.0', n + '.1']); C(net, sw, 'GigabitEthernet0/1', r[i], 'GigabitEthernet0/0'); C(net, p, 'FastEthernet0', sw, 'FastEthernet0/1'); return n; });
        api.run(r[0], ['en', 'conf t', 'int g0/0', 'ip add 10.1.0.1 255.255.255.0', 'no sh', 'int g0/1', 'ip add 172.16.12.1 255.255.255.252', 'no sh', 'router ospf 1', 'router-id 1.1.1.1', 'network 10.1.0.0 0.0.0.255 area 0', 'network 172.16.12.0 0.0.0.3 area 0', 'passive-interface g0/0', 'end', 'wr']);
        api.run(r[1], ['en', 'conf t', 'int g0/0', 'ip add 10.2.0.1 255.255.255.0', 'no sh', 'int g0/1', 'ip add 172.16.12.2 255.255.255.252', 'no sh', 'int g0/2', 'ip add 172.16.23.1 255.255.255.252', 'no sh', 'router ospf 1', 'router-id 2.2.2.2', 'network 10.2.0.0 0.0.0.255 area 0', 'network 172.16.0.0 0.0.255.255 area 0', 'passive-interface g0/0', 'end', 'wr']);
        api.run(r[2], ['en', 'conf t', 'int g0/0', 'ip add 10.3.0.1 255.255.255.0', 'no sh', 'int g0/2', 'ip add 172.16.23.2 255.255.255.252', 'no sh', 'router ospf 1', 'router-id 3.3.3.3', 'network 10.3.0.0 0.0.0.255 area 0', 'network 172.16.23.0 0.0.0.3 area 0', 'passive-interface g0/0', 'end', 'wr']);
        note(net, -380, -110, 'Liaisons WAN : 172.16.12.0/30 et 172.16.23.0/30 · OSPF processus 1, zone 0');
      },
      guide: '<ol><li>Sur R-LYON : <code>show ip ospf neighbor</code> puis <code>show ip route</code> (routes « O »).</li><li>Depuis PC-PARIS : <code>tracert 10.3.0.10</code>.</li><li>Coupe le lien : sur R-LYON <code>conf t</code> › <code>int g0/2</code> › <code>shutdown</code>, observe le message OSPF et la table de routage.</li><li>Défi : ajoute un lien direct R-PARIS Gi0/2 ↔ R-NICE Gi0/1 (172.16.13.0/30) pour créer de la redondance.</li></ol>'
    },
    {
      name: '4 · Exercice : serveur GLPI (LAMP)', desc: 'Un serveur Ubuntu vierge et un PC d’administration. À toi d’installer Apache, PHP, MariaDB puis GLPI.',
      build(net) {
        const sw = cisco(net, 'switch', 0, 0, 'SW1');
        const srv = host(net, 'server', 'ubuntusrv', -230, 160, 'srv-glpi', ['192.168.50.10', '255.255.255.0', '192.168.50.254', '192.168.50.10']);
        const pc = host(net, 'pc', 'win11', 230, 160, 'PC-ADMIN', ['192.168.50.20', '255.255.255.0', '192.168.50.254', '192.168.50.10']);
        const p2 = host(net, 'pc', 'win10', 0, 220, 'PC-COMPTA', ['192.168.50.21', '255.255.255.0', '192.168.50.254', '192.168.50.10']);
        C(net, srv, 'GigabitEthernet0', sw, 'FastEthernet0/1'); C(net, pc, 'FastEthernet0', sw, 'FastEthernet0/2'); C(net, p2, 'FastEthernet0', sw, 'FastEthernet0/3');
        note(net, -300, -120, 'srv-glpi : Ubuntu Server 192.168.50.10 (admin / admin)\nPC-ADMIN : 192.168.50.20 — navigateur → http://192.168.50.10/glpi');
      },
      guide: '<ol><li>Ouvre <b>srv-glpi</b> › Terminal : <code>sudo apt update</code> puis <code>sudo apt install apache2 php mariadb-server glpi</code>.</li><li>Crée la base : <code>sudo mysql</code> puis<br><code>CREATE DATABASE glpi;</code><br><code>CREATE USER \'glpi\'@\'localhost\' IDENTIFIED BY \'Glpi2026!\';</code><br><code>GRANT ALL PRIVILEGES ON glpi.* TO \'glpi\'@\'localhost\';</code><br><code>FLUSH PRIVILEGES;</code> puis <code>exit</code>.</li><li>Sur <b>PC-ADMIN</b> › Microsoft Edge : <code>http://192.168.50.10/glpi</code> et suis l’assistant (serveur SQL : localhost, utilisateur glpi).</li><li>Connecte-toi avec <b>glpi / glpi</b>, change les mots de passe par défaut, lance <b>Outils › Découverte réseau</b> et crée un ticket.</li><li>Bonus : vérifie tes tickets en SQL (<code>SELECT * FROM glpi_tickets;</code>) et installe phpMyAdmin.</li></ol>'
    },
    {
      name: '5 · Exercice : Windows Server DHCP & DNS', desc: 'Windows Server 2022 + 3 clients en DHCP. Installe les rôles, crée l’étendue et un enregistrement DNS.',
      build(net) {
        const sw = cisco(net, 'switch', 0, 0, 'SW1');
        const srv = host(net, 'server', 'winsrv2022', 0, -170, 'SRV-AD01', ['192.168.100.10', '255.255.255.0', '192.168.100.254', '192.168.100.10']);
        C(net, srv, 'GigabitEthernet0', sw, 'GigabitEthernet0/1');
        [['PC-01', -260, 'win11'], ['PC-02', 0, 'win10'], ['LAPTOP-01', 260, 'win11']].forEach(([n, x, os], i) => { const d = host(net, i === 2 ? 'laptop' : 'pc', os, x, 170, n, 'dhcp'); C(net, d, 'FastEthernet0', sw, 'FastEthernet0/' + (i + 1)); });
        note(net, -320, -260, 'SRV-AD01 : 192.168.100.10 (Administrateur / P@ssw0rd)\nObjectif : pool 192.168.100.100 → .149, DNS intranet.lab.local');
      },
      guide: '<ol><li>Ouvre <b>SRV-AD01</b> › Gestionnaire de serveur : installe les rôles <b>DHCP</b>, <b>DNS</b> et <b>IIS</b>.</li><li>Console DHCP : étendue début 192.168.100.100, masque 255.255.255.0, 50 adresses, passerelle 192.168.100.254, DNS 192.168.100.10, puis démarre le service.</li><li>Gestionnaire DNS : ajoute <code>intranet.lab.local</code> → A → 192.168.100.10.</li><li>Sur chaque PC : <code>ipconfig /renew</code>, puis <code>nslookup intranet.lab.local</code> et ouvre <code>http://intranet.lab.local</code> dans Edge.</li><li>Passe en mode Simulation pendant un <code>ipconfig /renew</code> pour voir le DORA (Discover, Offer, Request, Ack).</li></ol>'
    },
    {
      name: '6 · Proxmox VE et poste d’administration', desc: 'Un hyperviseur Proxmox VE 8 et un PC Windows 11 pour l’administrer via https://IP:8006.',
      build(net) {
        const sw = cisco(net, 'switch', 0, 0, 'SW1');
        const pve = host(net, 'server', 'proxmox', -220, 160, 'pve01', null);
        Object.assign(pve, { ip: '192.168.1.100', mask: '255.255.255.0', gw: '192.168.1.254', dns: '192.168.1.254' });
        const pc = host(net, 'pc', 'win11', 220, 160, 'PC-ADMIN', ['192.168.1.20', '255.255.255.0', '192.168.1.254']);
        C(net, pve, 'GigabitEthernet0', sw, 'FastEthernet0/1'); C(net, pc, 'FastEthernet0', sw, 'FastEthernet0/2');
        note(net, -300, -110, 'pve01 : https://192.168.1.100:8006 — root / P@ssw0rd');
      },
      guide: '<ol><li>Sur <b>PC-ADMIN</b> › Edge : <code>https://192.168.1.100:8006</code>, connexion <b>root / P@ssw0rd</b>.</li><li>Crée une VM Debian (Create VM) et un conteneur LXC, démarre-les.</li><li>Dans le Shell de <b>pve01</b> : <code>qm list</code>, <code>pct list</code>, <code>pvesm status</code>, <code>qm create 120 --name test --memory 1024</code>.</li></ol>'
    },
    { name: 'Labo vierge', desc: 'Repartir d’un plan de travail vide.', build() { } }
  ];
  window.NETLAB.registerLabs(LABS);
  window.NETLAB.firstRun(LABS);
})();
