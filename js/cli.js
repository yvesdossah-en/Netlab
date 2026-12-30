/* NETLAB — CLI type Cisco IOS pour routeurs et switchs */
(function (G) {
  'use strict';
  const NL = G.NL || (typeof require !== 'undefined' ? require('./engine.js') : null);
  const { validIP, validMask, ip2n, n2ip, maskLen, netN, shortIf, inNet, parseVlanList, vlanListStr } = NL;

  const IFTYPES = [['fastethernet', 'FastEthernet'], ['gigabitethernet', 'GigabitEthernet'], ['ethernet', 'FastEthernet'], ['serial','Serial']];
  function normIf(s) {
    const tm = String(s).toLowerCase().match(/^(?:tun|tunnel)(\d+)$/);
    if (tm) return { name: 'Tunnel' + tm[1], full: 'Tunnel' + tm[1], sub: null, tunnel: +tm[1] };
    const m = String(s).toLowerCase().match(/^([a-z]+)(\d+\/\d+(?:\/\d+)?)(?:\.(\d+))?$/);
    if (!m) return null;
    const t = IFTYPES.find(([k]) => k.startsWith(m[1]));
    if (!t) return null;
    return { name: t[1] + m[2], sub: m[3] ? +m[3] : null, full: t[1] + m[2] + (m[3] ? '.' + m[3] : '') };
  }
  const pad = (s, n) => String(s).padEnd(n);
  const lpad = (s, n) => String(s).padStart(n);

  // ---------------------------------------------------------------- command table
  // modes: U user, P priv, C config, I interface, V vlan, R router, D dhcp, L line
  const E = [];
  function cmd(modes, pattern, fn, opts) {
    const toks = pattern.split(' ');
    const restAt = toks.findIndex(t => t.endsWith('...>'));
    const dev = /^(switchport|spanning-tree portfast|spanning-tree vlan|spanning-tree mode|interface vlan|interface range|vlan|ip default-gateway|show vlan|show interfaces trunk|show interfaces status|show mac|show spanning-tree|clear mac)/.test(pattern) ? 'switch'
      : /^(encapsulation|clock rate|ip helper-address|ip ospf|ip access-group|ip route|ip dhcp|router |access-list|show ip route|show ip dhcp|show ip ospf|show ip protocols|show access-lists|clear ip ospf)/.test(pattern) ? 'router' : null;
    E.push(Object.assign({ modes, toks, fn, restAt: restAt < 0 ? undefined : restAt, neg: false, dev }, opts || {}));
  }

  // ---- exec
  cmd('U', 'enable', c => {
    if (c.d.secret) { c.await = { kind: 'enable' }; return 'Password: '; }
    c.mode = 'priv'; return '';
  });
  cmd('P', 'disable', c => { c.mode = 'user'; return ''; });
  cmd('UP', 'exit', c => c.exitSession());
  cmd('UP', 'logout', c => c.exitSession());
  cmd('P', 'configure terminal', c => { c.mode = 'config'; return 'Enter configuration commands, one per line.  End with CNTL/Z.'; });
  cmd('P', 'write memory', c => c.save());
  cmd('P', 'write', c => c.save());
  cmd('P', 'copy running-config startup-config', c => 'Destination filename [startup-config]? \n' + c.save());
  cmd('P', 'reload', c => { c.d._mac = {}; c.d._arp = {}; return 'Proceed with reload? [confirm]\n\n%SYS-5-RELOAD: Reload requested\n\nSystem Bootstrap, Version 15.1(4)M4, RELEASE SOFTWARE (fc1)\nPress RETURN to get started!'; });
  cmd('P', 'erase startup-config', c => { c.d._startup = null; return 'Erasing the nvram filesystem will remove all configuration files! Continue? [confirm]\n[OK]\nErase of nvram: complete'; });
  cmd('P', 'clear mac address-table', c => { c.d._mac = {}; return ''; });
  cmd('P', 'clear mac-address-table', c => { c.d._mac = {}; return ''; });
  cmd('P', 'clear arp-cache', c => { c.d._arp = {}; return ''; });
  cmd('P', 'clear ip ospf process', () => 'Reset ALL OSPF processes? [no]: yes');
  cmd('UP', 'terminal length <num>', () => '');
  cmd('UP', 'ping <word>', (c, a) => c.ping(a[0], 5));
  cmd('UP', 'ping <word> repeat <num>', (c, a) => c.ping(a[0], Math.min(+a[1], 50)));
  cmd('UP', 'traceroute <word>', (c, a) => c.trace(a[0]));
  cmd('UP', 'telnet <ip>', (c, a) => c.remote(a[0], 23));
  cmd('UP', 'ssh -l <word> <ip>', (c, a) => c.remote(a[1], 22, a[0]));

  // ---- show
  const S = (pat, fn, modes) => cmd(modes || 'UP', 'show ' + pat, fn);

  function neighborText(c,proto,detail){const rows=c.net.neighbors(c.d,proto);return (detail?'Voisins '+proto.toUpperCase()+' (modèle immédiat)':'Device ID             Local Interface       Port ID')+'\n'+rows.map(r=>detail?`${r.name}\n  Local: ${r.local}  Distant: ${r.remote}\n  Adresse: ${r.ip||'non configurée'}  Modèle: ${r.model}`:pad(r.name,22)+pad(shortIf(r.local),22)+shortIf(r.remote)).join('\n')+'\nTotal: '+rows.length;}
  cmd('C','lldp run',(c,a,neg)=>{c.d.lldp=!neg;c.changed();return '';},{neg:true});
  cmd('I','cdp enable',(c,a,neg)=>{c.eachIf(p=>p.cdpEnable=!neg);c.changed();return '';},{neg:true});
  for(const field of ['transmit','receive'])cmd('I','lldp '+field,(c,a,neg)=>{c.eachIf(p=>p[field==='transmit'?'lldpTransmit':'lldpReceive']=!neg);c.changed();return '';},{neg:true});
  for(const role of ['inside','outside'])cmd('I','ip nat '+role,(c,a,neg)=>c.l3prop(p=>{p.natRole=neg?'':role;c.d._natTable=[];}),{neg:true,dev:'router'});
  cmd('C','ip nat inside source static <ip> <ip>',(c,a,neg)=>{const n=G.NLX.natConfig(c.d);if(neg)n.statics=n.statics.filter(x=>x.local!==a[0]||x.global!==a[1]);else{if(n.statics.some(x=>x.local===a[0]||x.global===a[1]))return '% Correspondance NAT déjà utilisée';n.statics.push({local:a[0],global:a[1]});}c.d._natTable=[];c.changed();return '';},{neg:true,dev:'router'});
  cmd('C','ip nat pool <word> <ip> <ip> netmask <mask>',(c,a,neg)=>{const n=G.NLX.natConfig(c.d);if(neg)delete n.pools[a[0]];else {const lo=ip2n(a[1]),hi=ip2n(a[2]);if(hi<lo||hi-lo>1023||!inNet(a[2],a[1],a[3]))return '% Pool invalide (1024 adresses maximum dans le même réseau)';n.pools[a[0]]={start:a[1],end:a[2],mask:a[3]};}c.d._natTable=[];c.changed();return '';},{neg:true,dev:'router'});
  for(const kind of ['interface','pool'])for(const overload of [false,true]){if(kind==='interface'&&!overload)continue;cmd('C','ip nat inside source list <word> '+kind+' '+(kind==='interface'?'<if>':'<word>')+(overload?' overload':''),(c,a,neg)=>{const n=G.NLX.natConfig(c.d),value=kind==='interface'?normIf(a[1]).full:a[1];if(kind==='interface'&&!c.d.ports[value]&&!c.d.subifs[value])return '% Interface inexistante';n.rules=n.rules.filter(r=>!(r.acl===a[0]&&r[kind]===value));if(!neg)n.rules.push({acl:a[0],[kind]:value,overload});c.d._natTable=[];c.changed();return '';},{neg:true,dev:'router'});}
  S('ip nat translations',c=>{const n=G.NLX.natConfig(c.d);return 'Pro  Inside global        Inside local         Outside global\n'+n.statics.map(x=>'---  '+pad(x.global,21)+x.local).concat(G.NLX.flows(c.d).map(x=>pad(x.proto,5)+pad(x.global+':'+x.globalPort,21)+pad(x.local+':'+x.localPort,21)+x.remote)).join('\n');});
  S('ip nat statistics',c=>'Traductions dynamiques : '+G.NLX.flows(c.d).length+'\nTraductions statiques : '+G.NLX.natConfig(c.d).statics.length+'\nExpiration pédagogique : 120 s sans trafic.');
  cmd('P','clear ip nat translation *',c=>{c.d._natTable=[];return '';},{dev:'router'});

  S('running-config', c => c.runningConfig(), 'P');
  S('startup-config', c => c.d._startup || 'startup-config is not present', 'P');
  S('version', c => c.showVersion());
  S('ip interface brief', c => c.showIpIntBrief());
  S('interfaces', c => c.showInterfaces());
  S('interfaces status', c => c.showIntStatus());
  S('interfaces trunk', c => c.showTrunk());
  S('ip route', c => c.showIpRoute());
  S('vlan brief', c => c.showVlan());
  S('vlan', c => c.showVlan());
  S('mac address-table', c => c.showMac());
  S('mac-address-table', c => c.showMac());
  S('arp', c => c.showArp());
  S('ip arp', c => c.showArp());
  S('ip dhcp binding', c => c.showDhcpBinding());
  S('ip dhcp pool', c => c.showDhcpPool());
  S('ip ospf neighbor', c => c.showOspfNbr());
  S('ip protocols', c => c.showProtocols());
  S('spanning-tree', c => c.showStp());
  S('etherchannel summary', c => c.d.type === 'switch' ? c.net.etherSummaryText(c.d) : c.inv());
  S('etherchannel', c => c.d.type === 'switch' ? c.net.etherSummaryText(c.d) : c.inv());
  S('vtp status', c => c.d.type === 'switch' ? c.net.vtpStatusText(c.d) : c.inv());
  cmd('UP', 'show ip dhcp snooping binding', c => c.d.type === 'switch' ? c.net.dhcpSnoopText(c.d) : c.inv(), { dev: 'switch' });
  cmd('UP', 'show ip dhcp snooping', c => c.d.type === 'switch' ? c.net.dhcpSnoopText(c.d) : c.inv(), { dev: 'switch' });
  cmd('UP', 'show standby brief', c => c.d.type === 'router' ? c.net.standbyBriefText(c.d) : c.inv(), { dev: 'router' });
  cmd('UP', 'show standby', c => c.d.type === 'router' ? c.net.standbyBriefText(c.d) : c.inv(), { dev: 'router' });
  cmd('UP', 'show ip eigrp neighbors', c => c.d.type === 'router' ? c.net.eigrpNeighborText(c.d) : c.inv(), { dev: 'router' });
  S('access-lists', c => c.showAcl());
  S('cdp neighbors', c => neighborText(c,'cdp'));
  S('cdp neighbors detail', c => neighborText(c,'cdp',true));
  S('lldp neighbors', c => neighborText(c,'lldp'));
  S('lldp neighbors detail', c => neighborText(c,'lldp',true));
  S('history', c => c.history.slice(-20).map(h => '  ' + h).join('\n'));
  S('clock', () => '*' + new Date().toTimeString().slice(0, 8) + '.000 UTC ' + new Date().toDateString());
  // --- Services & sécurité (Vague 4) ---
  const netDev = c => c.d.type === 'router' || c.d.type === 'switch';
  // NTP
  cmd('C', 'ntp server <ip>', (c, a, neg) => { if (!netDev(c)) return c.inv(); c.d.ntp = Object.assign({}, c.d.ntp); if (neg) delete c.d.ntp.server; else c.d.ntp.server = a[0]; c.changed(); return ''; }, { neg: true });
  cmd('C', 'ntp master', (c, a, neg) => { if (!netDev(c)) return c.inv(); c.d.ntp = Object.assign({}, c.d.ntp); if (neg) delete c.d.ntp.master; else { c.d.ntp.master = true; c.d.ntp.stratum = c.d.ntp.stratum || 8; } c.changed(); return ''; }, { neg: true });
  cmd('C', 'ntp master <num>', (c, a, neg) => { if (!netDev(c)) return c.inv(); c.d.ntp = Object.assign({}, c.d.ntp); if (neg) delete c.d.ntp.master; else { c.d.ntp.master = true; c.d.ntp.stratum = +a[0]; } c.changed(); return ''; }, { neg: true });
  // Syslog
  cmd('C', 'logging host <ip>', (c, a, neg) => { c.d.loggingHost = neg ? '' : a[0]; return ''; }, { neg: true });
  cmd('C', 'logging <ip>', (c, a, neg) => { c.d.loggingHost = neg ? '' : a[0]; return ''; }, { neg: true });
  cmd('C', 'logging trap <word>', (c, a, neg) => { c.d.loggingTrap = neg ? '' : a[0]; return ''; }, { neg: true });
  cmd('C', 'logging buffered', (c, a, neg) => '', { neg: true });
  cmd('C', 'logging buffered <num>', (c, a, neg) => '', { neg: true });
  cmd('C', 'service timestamps <text...>', () => '', { neg: true });
  cmd('C', 'service sequence-numbers', () => '', { neg: true });
  // SNMP
  cmd('C', 'snmp-server community <word> <word>', (c, a, neg) => { c.d.snmp = c.d.snmp || { communities: {} }; c.d.snmp.communities = c.d.snmp.communities || {}; if (neg) delete c.d.snmp.communities[a[0]]; else c.d.snmp.communities[a[0]] = a[1].toLowerCase() === 'rw' ? 'RW' : 'RO'; return ''; }, { neg: true });
  cmd('C', 'snmp-server community <word>', (c, a, neg) => { c.d.snmp = c.d.snmp || { communities: {} }; c.d.snmp.communities = c.d.snmp.communities || {}; if (neg) delete c.d.snmp.communities[a[0]]; else c.d.snmp.communities[a[0]] = 'RO'; return ''; }, { neg: true });
  cmd('C', 'snmp-server host <ip> <text...>', (c, a, neg) => { c.d.snmp = c.d.snmp || {}; c.d.snmp.host = neg ? '' : a[0]; return ''; }, { neg: true });
  cmd('C', 'snmp-server host <ip>', (c, a, neg) => { c.d.snmp = c.d.snmp || {}; c.d.snmp.host = neg ? '' : a[0]; return ''; }, { neg: true });
  cmd('C', 'snmp-server location <text...>', (c, a, neg) => { c.d.snmp = c.d.snmp || {}; c.d.snmp.location = neg ? '' : a[0]; return ''; }, { neg: true });
  cmd('C', 'snmp-server contact <text...>', (c, a, neg) => { c.d.snmp = c.d.snmp || {}; c.d.snmp.contact = neg ? '' : a[0]; return ''; }, { neg: true });
  // AAA / RADIUS / 802.1X
  cmd('C', 'aaa new-model', (c, a, neg) => { c.d.aaa = !neg; c.changed(); return ''; }, { neg: true });
  cmd('C', 'aaa authentication dot1x default group radius', (c, a, neg) => { c.d.aaaDot1x = !neg; c.changed(); return ''; }, { neg: true });
  cmd('C', 'aaa authentication login <text...>', () => '', { neg: true });
  cmd('C', 'radius-server host <ip> key <word>', (c, a, neg) => { c.d.radius = c.d.radius || []; c.d.radius = c.d.radius.filter(r => r.host !== a[0]); if (!neg) c.d.radius.push({ host: a[0], key: a[1] }); c.changed(); return ''; }, { neg: true });
  cmd('C', 'radius-server host <ip>', (c, a, neg) => { c.d.radius = c.d.radius || []; c.d.radius = c.d.radius.filter(r => r.host !== a[0]); if (!neg) c.d.radius.push({ host: a[0], key: '' }); c.changed(); return ''; }, { neg: true });
  cmd('C', 'dot1x system-auth-control', (c, a, neg) => { if (c.d.type !== 'switch') return c.inv(); c.d.dot1xSys = !neg; c.changed(); return ''; }, { neg: true, dev: 'switch' });
  cmd('I', 'dot1x port-control <word>', (c, a, neg) => { if (!['auto', 'force-authorized', 'force-unauthorized'].includes(a[0])) return '% Valeur inconnue (auto|force-authorized|force-unauthorized)'; return c.swp(P => { P.dot1x = neg ? null : a[0]; }); }, { neg: true });
  cmd('I', 'authentication port-control <word>', (c, a, neg) => { if (!['auto', 'force-authorized', 'force-unauthorized'].includes(a[0])) return '% Valeur inconnue'; return c.swp(P => { P.dot1x = neg ? null : a[0]; }); }, { neg: true });
  cmd('I', 'dot1x pae authenticator', c => c.swp(() => {}));
  // show
  cmd('UP', 'show ntp status', c => netDev(c) ? c.net.ntpStatusText(c.d) : c.inv());
  cmd('UP', 'show ntp associations', c => netDev(c) ? c.net.ntpAssocText(c.d) : c.inv());
  cmd('UP', 'show logging', c => netDev(c) ? c.net.loggingText(c.d) : c.inv());
  cmd('UP', 'show snmp', c => netDev(c) ? c.net.snmpText(c.d) : c.inv());
  cmd('UP', 'show dot1x', c => c.d.type === 'switch' ? c.net.dot1xText(c.d) : c.inv(), { dev: 'switch' });
  cmd('UP', 'show dot1x all', c => c.d.type === 'switch' ? c.net.dot1xText(c.d) : c.inv(), { dev: 'switch' });
  cmd('UP', 'show authentication sessions', c => c.d.type === 'switch' ? c.net.dot1xText(c.d) : c.inv(), { dev: 'switch' });
  cmd('UP', 'show interfaces tunnel', c => c.d.type === 'router' ? c.net.tunnelBriefText(c.d) : c.inv(), { dev: 'router' });
  cmd('UP', 'show interfaces tunnel <num>', c => c.d.type === 'router' ? c.net.tunnelBriefText(c.d) : c.inv(), { dev: 'router' });
  S('ip ssh', c => c.d.ssh ? 'SSH Enabled - version 2.0\nAuthentication timeout: 120 secs; Authentication retries: 3' : '%SSH has not been enabled');

  // ---- global config
  cmd('C', 'hostname <word>', (c, a) => { c.d.name = a[0]; c.changed(); return ''; });
  cmd('C', 'enable secret <word>', (c, a) => { c.d.secret = a[0]; return ''; }, { neg: true });
  cmd('C', 'enable password <word>', (c, a) => { c.d.secret = a[0]; return ''; }, { neg: true });
  cmd('C', 'banner motd <text...>', (c, a) => { c.d.banner = a[0].replace(/^(.)(.*)\1$/, '$2'); return ''; }, { neg: true });
  cmd('C', 'service password-encryption', c => c.misc('service password-encryption'), { neg: true });
  cmd('C', 'ip domain-lookup', c => c.misc('no ip domain-lookup', true), { neg: true });
  cmd('C', 'ip domain-name <word>', (c, a) => { c.d.domain = a[0]; return ''; }, { neg: true });
  cmd('C', 'username <word> password <word>', (c, a) => { c.users()[a[0]] = a[1]; return ''; }, { neg: true });
  cmd('C', 'username <word> secret <word>', (c, a) => { c.users()[a[0]] = a[1]; return ''; }, { neg: true });
  cmd('C', 'username <word> privilege <num> secret <word>', (c, a) => { c.users()[a[0]] = a[2]; return ''; }, { neg: true });
  cmd('C', 'ip ssh version <num>', () => '');
  cmd('C', 'crypto key generate rsa', c => {
    if (!c.d.domain) return '% Please define a domain-name first.';
    c.d.ssh = true;
    return `The name for the keys will be: ${c.d.name}.${c.d.domain}\nChoose the size of the key modulus in the range of 360 to 4096 for your\n  General Purpose Keys. Choosing a key modulus greater than 512 may take\n  a few minutes.\n\nHow many bits in the modulus [512]: 1024\n% Generating 1024 bit RSA keys, keys will be non-exportable...[OK]\n*Mar 1 0:1:2.123: %SSH-5-ENABLED: SSH 1.99 has been enabled`;
  });
  cmd('C', 'crypto key generate rsa modulus <num>', c => { if (!c.d.domain) return '% Please define a domain-name first.'; c.d.ssh = true; return '% Generating RSA keys...[OK]\n%SSH-5-ENABLED: SSH 1.99 has been enabled'; });
  cmd('C', 'interface <if>', (c, a) => c.enterIf(a[0]));
  cmd('C', 'interface vlan <num>', (c, a) => c.enterSvi(+a[0]), { neg: true });
  cmd('C', 'interface tunnel <num>', (c, a, neg) => c.enterTunnel(+a[0], neg), { neg: true, dev: 'router' });
  cmd('I', 'tunnel source <word>', (c, a, neg) => c.l3prop(o => { o.src = neg ? '' : a[0]; }), { neg: true, dev: 'router' });
  cmd('I', 'tunnel destination <ip>', (c, a, neg) => c.l3prop(o => { o.dst = neg ? '' : a[0]; }), { neg: true, dev: 'router' });
  cmd('I', 'tunnel mode gre ip', c => c.l3prop(o => { o.mode = 'gre'; }), { dev: 'router' });
  cmd('C', 'interface range <list...>', (c, a) => c.enterRange(a[0]));
  cmd('C', 'vlan <list...>', (c, a, neg) => c.enterVlan(a[0], neg), { neg: true });
  cmd('C', 'ip route <ip> <mask> <ip>', (c, a, neg) => c.route(a[0], a[1], a[2], null, 1, neg), { neg: true });
  cmd('C', 'ip route <ip> <mask> <ip> <num>', (c, a, neg) => c.route(a[0], a[1], a[2], null, +a[3], neg), { neg: true });
  cmd('C', 'ip route <ip> <mask> <if>', (c, a, neg) => c.route(a[0], a[1], null, a[2], 1, neg), { neg: true });
  cmd('C', 'ip default-gateway <ip>', (c, a, neg) => { if (c.d.type !== 'switch') return c.inv(); c.d.defaultGw = neg ? '' : a[0]; return ''; }, { neg: true });
  cmd('C', 'ip dhcp pool <word>', (c, a, neg) => c.enterPool(a[0], neg), { neg: true });
  cmd('C', 'ip dhcp excluded-address <ip>', (c, a, neg) => c.excl(a[0], a[0], neg), { neg: true });
  cmd('C', 'ip dhcp excluded-address <ip> <ip>', (c, a, neg) => c.excl(a[0], a[1], neg), { neg: true });
  cmd('C', 'router rip', (c, a, neg) => c.enterRouter('rip', null, neg), { neg: true });
  cmd('C', 'router ospf <num>', (c, a, neg) => c.enterRouter('ospf', +a[0], neg), { neg: true });
  cmd('C', 'router eigrp <num>', (c, a, neg) => c.enterRouter('eigrp', +a[0], neg), { neg: true });
  cmd('C', 'router bgp <num>', (c, a, neg) => c.enterRouter('bgp', +a[0], neg), { neg: true });
  cmd('R', 'neighbor <ip> remote-as <num>', (c, a, neg) => { if (c.ctx.proto !== 'bgp') return c.inv(); const b = c.proto(); if (neg) delete b.neighbors[a[0]]; else b.neighbors[a[0]] = { remoteAs: +a[1] }; c.changed(); return ''; }, { neg: true });
  cmd('R', 'neighbor <ip> <word>', (c, a) => c.ctx.proto === 'bgp' ? '' : c.inv());
  cmd('R', 'neighbor <ip> <word> <word>', (c, a) => c.ctx.proto === 'bgp' ? '' : c.inv());
  cmd('R', 'network <ip> mask <mask>', (c, a, neg) => { if (c.ctx.proto !== 'bgp') return c.inv(); const b = c.proto(); b.networks = b.networks.filter(n => !(n.prefix === a[0] && n.mask === a[1])); if (!neg) b.networks.push({ prefix: a[0], mask: a[1] }); c.changed(); return ''; }, { neg: true });
  cmd('R', 'redistribute <word>', (c, a, neg) => { const p = c.proto(); p.redistribute = (p.redistribute || []).filter(x => x !== a[0]); if (!neg) p.redistribute.push(a[0]); c.changed(); return ''; }, { neg: true });
  cmd('R', 'redistribute <word> <num>', (c, a, neg) => { const p = c.proto(); p.redistribute = (p.redistribute || []).filter(x => x !== a[0]); if (!neg) p.redistribute.push(a[0]); c.changed(); return ''; }, { neg: true });
  cmd('UP', 'show ip bgp', c => c.d.type === 'router' ? c.net.bgpTableText(c.d) : c.inv(), { dev: 'router' });
  cmd('UP', 'show ip bgp summary', c => c.d.type === 'router' ? c.net.bgpSummaryText(c.d) : c.inv(), { dev: 'router' });
  // NetFlow
  cmd('C', 'ip flow-export destination <ip> <num>', (c, a, neg) => { if (c.d.type !== 'router') return c.inv(); c.d.flowExport = neg ? null : Object.assign({}, c.d.flowExport, { dst: a[0], port: +a[1] }); return ''; }, { neg: true, dev: 'router' });
  cmd('C', 'ip flow-export version <num>', (c, a, neg) => { if (c.d.type !== 'router') return c.inv(); c.d.flowExport = Object.assign({ dst: '', port: 9996 }, c.d.flowExport, { version: neg ? 9 : +a[0] }); return ''; }, { neg: true, dev: 'router' });
  cmd('I', 'ip flow ingress', (c, a, neg) => c.l3prop(o => { o.flowIngress = !neg; }), { neg: true, dev: 'router' });
  cmd('I', 'ip flow egress', (c, a, neg) => c.l3prop(o => { o.flowEgress = !neg; }), { neg: true, dev: 'router' });
  cmd('I', 'ip flow monitor <word> input', (c, a, neg) => c.l3prop(o => { o.flowIngress = !neg; }), { neg: true, dev: 'router' });
  cmd('UP', 'show ip cache flow', c => c.d.type === 'router' ? c.net.netflowText(c.d) : c.inv(), { dev: 'router' });
  cmd('UP', 'show ip flow', c => c.d.type === 'router' ? c.net.netflowText(c.d) : c.inv(), { dev: 'router' });
  // Transfert TFTP (sauvegarde/restauration de configuration)
  cmd('P', 'copy running-config tftp: <ip>', (c, a) => c.copyTftp(a[0], 'running-config'));
  cmd('P', 'copy startup-config tftp: <ip>', (c, a) => c.copyTftp(a[0], 'startup-config'));
  cmd('P', 'copy tftp: <ip> running-config', (c, a) => c.copyTftp(a[0], 'running-config'));
  cmd('P', 'copy flash: tftp: <ip>', (c, a) => c.copyTftp(a[0], 'flash'));
  // Frame Relay
  cmd('I', 'encapsulation frame-relay', (c, a, neg) => c.l3prop(o => { o.encap = neg ? '' : 'frame-relay'; }), { neg: true, dev: 'router' });
  cmd('I', 'frame-relay map ip <ip> <num>', (c, a, neg) => c.l3prop(o => { o.frMaps = (o.frMaps || []).filter(m => !(m.ip === a[0] && m.dlci === a[1])); if (!neg) o.frMaps.push({ ip: a[0], dlci: a[1] }); }), { neg: true, dev: 'router' });
  cmd('I', 'frame-relay map ip <ip> <num> broadcast', (c, a, neg) => c.l3prop(o => { o.frMaps = (o.frMaps || []).filter(m => !(m.ip === a[0] && m.dlci === a[1])); if (!neg) o.frMaps.push({ ip: a[0], dlci: a[1], broadcast: true }); }), { neg: true, dev: 'router' });
  cmd('I', 'frame-relay interface-dlci <num>', (c, a, neg) => c.l3prop(o => { o.dlci = neg ? '' : a[0]; }), { neg: true, dev: 'router' });
  cmd('I', 'frame-relay lmi-type <word>', () => '', { neg: true, dev: 'router' });
  cmd('UP', 'show frame-relay map', c => c.d.type === 'router' ? c.net.frMapText(c.d) : c.inv(), { dev: 'router' });
  cmd('UP', 'show frame-relay pvc', c => c.d.type === 'router' ? c.net.frMapText(c.d) : c.inv(), { dev: 'router' });
  // PPPoE
  cmd('C', 'ip local pool <word> <ip> <ip>', (c, a, neg) => { if (c.d.type !== 'router') return c.inv(); c.d.ipLocalPools = c.d.ipLocalPools || {}; if (neg) delete c.d.ipLocalPools[a[0]]; else c.d.ipLocalPools[a[0]] = { start: a[1], end: a[2] }; c.changed(); return ''; }, { neg: true, dev: 'router' });
  cmd('I', 'pppoe enable', (c, a, neg) => c.l3prop(o => { o.pppoe = !neg; }), { neg: true, dev: 'router' });
  cmd('I', 'pppoe-client dial-pool-number <num>', (c, a, neg) => c.l3prop(o => { o.pppoe = !neg; o.ipNego = !neg; }), { neg: true, dev: 'router' });
  cmd('I', 'ip address negotiated', (c, a, neg) => c.l3prop(o => { o.ipNego = !neg; if (!neg) { o.ip = ''; o.mask = ''; } }), { neg: true, dev: 'router' });
  cmd('I', 'peer default ip address pool <word>', (c, a, neg) => c.l3prop(o => { o.pppoePool = neg ? '' : a[0]; }), { neg: true, dev: 'router' });
  cmd('UP', 'show pppoe session', c => c.d.type === 'router' ? c.net.pppoeSessionText(c.d) : c.inv(), { dev: 'router' });
  // Wi-Fi (point d'accès / contrôleur = commutateur de sous-type ap/wlc)
  const isWifiDev = c => c.d.type === 'switch' && ['ap', 'wlc'].includes(c.d.subtype);
  function ssidEntry(d, name) { d.ssids = d.ssids || []; let s = d.ssids.find(x => x.name === name); if (!s) { s = { name, psk: '', vlan: 1 }; d.ssids.push(s); } return s; }
  cmd('C', 'ssid <word>', (c, a, neg) => { if (!isWifiDev(c)) return c.inv(); if (neg) c.d.ssids = (c.d.ssids || []).filter(s => s.name !== a[0]); else ssidEntry(c.d, a[0]); c.changed(); return ''; }, { neg: true });
  cmd('C', 'ssid <word> key <word>', (c, a, neg) => { if (!isWifiDev(c)) return c.inv(); ssidEntry(c.d, a[0]).psk = neg ? '' : a[1]; c.changed(); return ''; }, { neg: true });
  cmd('C', 'ssid <word> vlan <num>', (c, a, neg) => { if (!isWifiDev(c)) return c.inv(); ssidEntry(c.d, a[0]).vlan = neg ? 1 : +a[1]; c.changed(); return ''; }, { neg: true });
  cmd('C', 'ap mode <word>', (c, a) => { if (c.d.subtype !== 'ap') return c.inv(); if (!['autonomous', 'lightweight'].includes(a[0])) return '% Mode inconnu (autonomous|lightweight)'; c.d.mode = a[0]; c.changed(); return ''; });
  cmd('UP', 'show wifi', c => isWifiDev(c) ? c.net.wifiStatusText(c.d) : c.inv());
  cmd('UP', 'show dot11 associations', c => isWifiDev(c) ? c.net.wifiStatusText(c.d) : c.inv());
  // VoIP / CME
  cmd('C', 'telephony-service', (c) => { if (c.d.type !== 'router') return c.inv(); c.d.telephony = c.d.telephony || { on: true, source: '', dns: [] }; c.d.telephony.on = true; c.mode = 'tele'; c.ctx = {}; return ''; }, { dev: 'router' });
  cmd('T', 'ip source-address <ip> port <num>', (c, a) => { c.d.telephony.source = a[0]; c.d.telephony.port = +a[1]; c.changed(); return ''; });
  cmd('T', 'max-ephones <num>', (c, a) => { c.d.telephony.maxEphones = +a[0]; return ''; });
  cmd('T', 'max-dn <num>', (c, a) => { c.d.telephony.maxDn = +a[0]; return ''; });
  cmd('T', 'auto assign <num> to <num>', () => '');
  cmd('C', 'ephone-dn <num>', (c, a) => { if (c.d.type !== 'router') return c.inv(); c.d.telephony = c.d.telephony || { on: false, source: '', dns: [] }; let dn = c.d.telephony.dns.find(x => x.tag === +a[0]); if (!dn) { dn = { tag: +a[0], ext: '' }; c.d.telephony.dns.push(dn); } c.mode = 'edn'; c.ctx = { dn: +a[0] }; return ''; }, { dev: 'router' });
  cmd('E', 'number <word>', (c, a, neg) => { const dn = c.d.telephony.dns.find(x => x.tag === c.ctx.dn); if (dn) dn.ext = neg ? '' : a[0]; c.changed(); return ''; }, { neg: true });
  cmd('UP', 'show telephony-service', c => c.d.type === 'router' ? c.net.voipStatusText(c.d) : c.inv(), { dev: 'router' });
  cmd('UP', 'show ephone', c => c.d.type === 'router' ? c.net.voipStatusText(c.d) : c.inv(), { dev: 'router' });
  cmd('C', 'spanning-tree vlan <num> priority <num>', (c, a, neg) => { if (c.d.type !== 'switch') return c.inv(); c.d.stpPriority = neg ? 32768 : +a[1]; c.changed(); return ''; }, { neg: true });
  cmd('C', 'spanning-tree vlan <num> root primary', (c, a, neg) => { if (c.d.type !== 'switch') return c.inv(); c.d.stpPriority = neg ? 32768 : 24576; c.changed(); return ''; }, { neg: true });
  cmd('C', 'spanning-tree mode <word>', () => '');
  cmd('C', 'line console <num>', c => { c.mode = 'line'; c.ctx = { line: 'con' }; return ''; });
  cmd('C', 'line vty <num> <num>', c => { c.mode = 'line'; c.ctx = { line: 'vty' }; return ''; });
  cmd('C', 'access-list <num> <rule...>', (c, a, neg) => c.acl(a[0], a[1], neg), { neg: true });
  cmd('C', 'access-list <num>', (c, a, neg) => { if (!neg) return '% Incomplete command.'; delete c.d.acls[a[0]]; return ''; }, { neg: true });
  cmd('C', 'cdp run', (c,a,neg)=>{c.d.cdp=!neg;c.changed();return '';}, { neg: true });

  // ---- interface
  cmd('I', 'ip address <ip> <mask>', (c, a, neg) => c.ipAddr(a[0], a[1], neg), { neg: true });
  cmd('I', 'ip address', (c, a, neg) => neg ? c.ipAddr(null, null, true) : '% Incomplete command.', { neg: true });
  // ---- IPv6 ----
  cmd('C', 'ipv6 unicast-routing', (c, a, neg) => { c.d.ipv6Routing = !neg; c.changed(); return ''; }, { neg: true, dev: 'router' });
  cmd('I', 'ipv6 address <word>', (c, a, neg) => c.ipv6Addr(a[0], neg), { neg: true });
  cmd('I', 'ipv6 enable', () => '', { neg: true });
  cmd('C', 'ipv6 route <word> <word>', (c, a, neg) => c.ipv6Route(a[0], a[1], neg), { neg: true, dev: 'router' });
  cmd('C', 'ipv6 router ospf <num>', (c, a, neg) => { if (c.d.type !== 'router') return c.inv(); if (neg) { c.d.ospf6 = null; c.changed(); return ''; } c.d.ospf6 = c.d.ospf6 || { pid: +a[0], rid: '' }; c.mode = 'router'; c.ctx = { proto: 'ospf6' }; return ''; }, { neg: true, dev: 'router' });
  cmd('I', 'ipv6 ospf <num> area <num>', (c, a, neg) => c.l3prop(o => { o.ospf6 = neg ? null : { pid: +a[0], area: +a[1] }; }), { neg: true, dev: 'router' });
  cmd('C', 'ipv6 router rip <word>', (c, a, neg) => { if (c.d.type !== 'router') return c.inv(); c.d.ripng = neg ? null : (c.d.ripng || { name: a[0] }); c.changed(); return ''; }, { neg: true, dev: 'router' });
  cmd('I', 'ipv6 rip <word> enable', (c, a, neg) => c.l3prop(o => { o.ripng = neg ? null : a[0]; }), { neg: true, dev: 'router' });
  // DHCPv6 (stateful)
  cmd('C', 'ipv6 dhcp pool <word>', (c, a, neg) => { if (c.d.type !== 'router') return c.inv(); c.d.dhcp6Pools = c.d.dhcp6Pools || {}; if (neg) { delete c.d.dhcp6Pools[a[0]]; c.changed(); return ''; } c.d.dhcp6Pools[a[0]] = c.d.dhcp6Pools[a[0]] || { name: a[0], prefix: '', plen: 64, dns: '', domain: '' }; c.mode = 'dhcp6'; c.ctx = { pool: a[0] }; return ''; }, { neg: true, dev: 'router' });
  cmd('X', 'address prefix <word>', (c, a) => { const m = /^([0-9a-fA-F:]+)\/(\d+)$/.exec(a[0]); if (!m || !NLV6.isV6(m[1])) return '% Préfixe IPv6 invalide (ex. 2001:db8:1::/64)'; const p = c.d.dhcp6Pools[c.ctx.pool]; p.prefix = m[1]; p.plen = +m[2]; c.changed(); return ''; });
  cmd('X', 'dns-server <word>', (c, a, neg) => { c.d.dhcp6Pools[c.ctx.pool].dns = neg ? '' : a[0]; return ''; }, { neg: true });
  cmd('X', 'domain-name <word>', (c, a, neg) => { c.d.dhcp6Pools[c.ctx.pool].domain = neg ? '' : a[0]; c.changed(); return ''; }, { neg: true });
  cmd('I', 'ipv6 dhcp server <word>', (c, a, neg) => c.l3prop(o => { o.dhcp6server = neg ? '' : a[0]; }), { neg: true, dev: 'router' });
  cmd('I', 'ipv6 dhcp relay destination <word>', (c, a, neg) => { if (!neg && !NLV6.isV6(a[0])) return '% Adresse IPv6 invalide (ex. 2001:db8:f::2)'; return c.l3prop(o => { o.relay6 = neg ? '' : a[0]; }); }, { neg: true, dev: 'router' });
  cmd('I', 'ipv6 nd other-config-flag', (c, a, neg) => c.l3prop(o => { o.ndOther = !neg; }), { neg: true, dev: 'router' });
  cmd('I', 'ipv6 nd managed-config-flag', (c, a, neg) => c.l3prop(o => { o.ndManaged = !neg; }), { neg: true, dev: 'router' });
  cmd('I', 'ipv6 address dhcp', (c, a, neg) => c.l3prop(o => { o.ip6dhcp = !neg; if (neg) { o.ip6 = ''; o.plen6 = 0; } }), { neg: true, dev: 'router' });
  cmd('UP', 'ping ipv6 <word>', (c, a) => c.ping6cli(a[0], 5));
  S('ipv6 interface brief', c => c.showIpv6IntBrief());
  S('ipv6 route', c => c.showIpv6Route());
  cmd('UP', 'show ipv6 ospf neighbor', c => c.d.type === 'router' ? c.net.ospf6NeighborText(c.d) : c.inv(), { dev: 'router' });
  cmd('UP', 'show ipv6 ospf neighbors', c => c.d.type === 'router' ? c.net.ospf6NeighborText(c.d) : c.inv(), { dev: 'router' });
  cmd('UP', 'show ipv6 dhcp pool', c => c.d.type === 'router' ? c.net.dhcp6PoolText(c.d) : c.inv(), { dev: 'router' });
  cmd('UP', 'show ipv6 dhcp binding', c => c.d.type === 'router' ? c.net.dhcp6PoolText(c.d) : c.inv(), { dev: 'router' });
  S('ipv6 neighbors', c => c.showIpv6Neighbors());
  cmd('I', 'shutdown', (c, a, neg) => c.shut(!neg), { neg: true });
  cmd('I', 'description <text...>', (c, a, neg) => { c.eachIf(o => { o.desc = neg ? '' : a[0]; }); return ''; }, { neg: true });
  cmd('I', 'switchport mode access', c => c.swp(P => { P.mode = 'access'; P.dtp = null; }));
  cmd('I', 'switchport mode trunk', c => c.swp(P => { P.mode = 'trunk'; P.dtp = null; }));
  cmd('I', 'switchport mode dynamic <word>', (c, a) => ['auto', 'desirable'].includes(a[0]) ? c.swp(P => { P.dtp = a[0]; }) : '% Mode DTP inconnu (auto|desirable)');
  cmd('I', 'switchport nonegotiate', (c, a, neg) => c.swp(P => { P.nonegotiate = !neg; }), { neg: true });
  cmd('I', 'switchport access vlan <num>', (c, a, neg) => c.accessVlan(+a[0], neg), { neg: true });
  cmd('I', 'switchport trunk native vlan <num>', (c, a, neg) => c.swp(P => { P.native = neg ? 1 : +a[0]; }), { neg: true });
  cmd('I', 'switchport trunk allowed vlan <list...>', (c, a) => c.allowed(a[0]));
  cmd('I', 'switchport trunk encapsulation dot1q', c => c.swp(() => {}));
  cmd('I', 'switchport port-security', (c,a,neg) => c.swp(P=>{P.portSecurity={...(P.portSecurity||{}),enabled:!neg};}), { neg: true });
  cmd('I', 'switchport port-security maximum <num>', (c,a,neg) => c.swp(P=>{P.portSecurity={...(P.portSecurity||{}),maximum:neg?1:Math.max(1,Math.min(128,+a[0]))};}), { neg: true });
  cmd('I', 'switchport port-security mac-address sticky', (c,a,neg) => c.swp(P=>{P.portSecurity={...(P.portSecurity||{}),sticky:!neg};}), { neg: true });
  cmd('I', 'switchport port-security violation <word>', (c,a,neg) => ['shutdown','restrict','protect'].includes(a[0])?c.swp(P=>{P.portSecurity={...(P.portSecurity||{}),violation:neg?'shutdown':a[0]};}):'% Mode inconnu', { neg: true });
  cmd('I', 'spanning-tree portfast', (c, a, neg) => c.swp(P => { P.portfast = !neg; }), { neg: true });
  // --- Commutation avancée (Vague 2) ---
  // EtherChannel
  cmd('I', 'channel-group <num> mode <word>', (c, a, neg) => {
    if (c.d.type !== 'switch') return c.inv();
    const mode = a[1];
    if (!neg && !['on', 'active', 'passive', 'desirable', 'auto'].includes(mode)) return '% Mode inconnu (on|active|passive|desirable|auto)';
    return c.swp(P => { P.channel = neg ? null : { group: +a[0], mode }; }, true);
  }, { neg: true });
  cmd('I', 'channel-protocol <word>', () => '');
  // STP guards
  cmd('I', 'spanning-tree bpduguard enable', (c, a, neg) => c.swp(P => { P.bpduguard = !neg; }, true), { neg: true });
  cmd('I', 'spanning-tree bpdufilter enable', (c, a, neg) => c.swp(P => { P.bpdufilter = !neg; }, true), { neg: true });
  cmd('I', 'spanning-tree guard <word>', (c, a, neg) => {
    if (!['root', 'loop', 'none'].includes(a[0])) return '% Type inconnu (root|loop|none)';
    return c.swp(P => { P.guard = (neg || a[0] === 'none') ? null : a[0]; }, true);
  }, { neg: true });
  cmd('I', 'spanning-tree loopguard default', (c, a, neg) => c.swp(P => { P.guard = neg ? null : 'loop'; }, true), { neg: true });
  // Storm control (seuil, affiché ; pas d'application dynamique du débit)
  cmd('I', 'storm-control <word> level <word>', (c, a, neg) => {
    if (!['broadcast', 'multicast', 'unicast'].includes(a[0])) return '% Type inconnu';
    return c.swp(P => { P.stormControl = { ...(P.stormControl || {}), [a[0]]: neg ? null : a[1] }; }, true);
  }, { neg: true });
  // DHCP snooping / DAI (par interface)
  cmd('I', 'ip dhcp snooping trust', (c, a, neg) => c.swp(P => { P.dhcpTrusted = !neg; }, true), { neg: true });
  cmd('I', 'ip arp inspection trust', (c, a, neg) => c.swp(P => { P.arpTrusted = !neg; }, true), { neg: true });
  // VTP
  cmd('C', 'vtp mode <word>', (c, a, neg) => {
    if (c.d.type !== 'switch') return c.inv();
    if (!['server', 'client', 'transparent'].includes(a[0])) return '% Mode inconnu (server|client|transparent)';
    c.d.vtp = { ...(c.d.vtp || { domain: '', rev: 0, version: 2 }), mode: neg ? 'server' : a[0] }; c.changed(); return '';
  }, { neg: true, dev: 'switch' });
  cmd('C', 'vtp domain <word>', (c, a, neg) => {
    if (c.d.type !== 'switch') return c.inv();
    c.d.vtp = { ...(c.d.vtp || { mode: 'server', rev: 0, version: 2 }), domain: neg ? '' : a[0] }; c.changed();
    return neg ? '' : 'Changing VTP domain name to ' + a[0];
  }, { neg: true, dev: 'switch' });
  cmd('C', 'vtp version <num>', (c, a, neg) => {
    if (c.d.type !== 'switch') return c.inv();
    c.d.vtp = { ...(c.d.vtp || { mode: 'server', domain: '', rev: 0 }), version: neg ? 2 : +a[0] }; c.changed(); return '';
  }, { neg: true, dev: 'switch' });
  // DHCP snooping / Dynamic ARP Inspection (global)
  cmd('C', 'ip dhcp snooping', (c, a, neg) => { if (c.d.type !== 'switch') return c.inv(); c.d.dhcpSnoop = !neg; c.changed(); return ''; }, { neg: true, dev: 'switch' });
  cmd('C', 'ip dhcp snooping vlan <list...>', (c, a, neg) => { if (c.d.type !== 'switch') return c.inv(); c.d.dhcpSnoopVlans = neg ? [] : parseVlanList(a[0]); c.changed(); return ''; }, { neg: true, dev: 'switch' });
  cmd('C', 'ip arp inspection vlan <list...>', (c, a, neg) => { if (c.d.type !== 'switch') return c.inv(); c.d.arpInspect = !neg; c.d.arpInspectVlans = neg ? [] : parseVlanList(a[0]); c.changed(); return ''; }, { neg: true, dev: 'switch' });
  cmd('I', 'encapsulation dot1q <num>', (c, a) => c.encap(+a[0], false));
  cmd('I', 'encapsulation dot1q <num> native', (c, a) => c.encap(+a[0], true));
  cmd('I', 'ip helper-address <ip>', (c, a, neg) => c.l3prop(o => { o.helper = neg ? '' : a[0]; }), { neg: true });
  cmd('I', 'ip ospf cost <num>', (c, a, neg) => c.l3prop(o => { o.ospfCost = neg ? 1 : +a[0]; }), { neg: true });
  cmd('I', 'ip access-group <word> in', (c, a, neg) => c.l3prop(o => { o.aclIn = neg ? '' : a[0]; }), { neg: true });
  cmd('I', 'ip access-group <word> out', (c, a, neg) => c.l3prop(o => { o.aclOut = neg ? '' : a[0]; }), { neg: true });
  cmd('I', 'speed <word>', () => '', { neg: true });
  cmd('I', 'duplex <word>', () => '', { neg: true });
  cmd('I', 'clock rate <num>', (c,a,neg)=>c.l3prop(P=>{if(P.media==='serial')P.clockRate=neg?0:+a[0];}), { neg: true });
  // --- Redondance de passerelle (HSRP / VRRP) + PPP (Vague 3) ---
  function fhrpEntry(P, proto, group) { P.fhrp = P.fhrp || []; let e = P.fhrp.find(x => x.proto === proto && x.group === group); if (!e) { e = { proto, group, vip: null, priority: 100, preempt: false }; P.fhrp.push(e); } return e; }
  for (const [kw, proto] of [['standby', 'hsrp'], ['vrrp', 'vrrp']]) {
    cmd('I', kw + ' <num> ip <ip>', (c, a, neg) => c.l3prop(P => { const e = fhrpEntry(P, proto, +a[0]); if (neg) P.fhrp = P.fhrp.filter(x => x !== e); else e.vip = a[1]; }), { neg: true, dev: 'router' });
    cmd('I', kw + ' <num> priority <num>', (c, a, neg) => c.l3prop(P => { fhrpEntry(P, proto, +a[0]).priority = neg ? 100 : +a[1]; }), { neg: true, dev: 'router' });
    cmd('I', kw + ' <num> preempt', (c, a, neg) => c.l3prop(P => { fhrpEntry(P, proto, +a[0]).preempt = !neg; }), { neg: true, dev: 'router' });
  }
  cmd('I', 'encapsulation ppp', (c, a, neg) => c.l3prop(P => { P.encap = neg ? '' : 'ppp'; }), { neg: true, dev: 'router' });
  cmd('I', 'encapsulation hdlc', (c, a, neg) => c.l3prop(P => { P.encap = 'hdlc'; }), { dev: 'router' });
  cmd('I', 'ppp authentication chap', (c, a, neg) => c.l3prop(P => { P.pppAuth = neg ? '' : 'chap'; }), { neg: true, dev: 'router' });
  cmd('I', 'ppp authentication pap', (c, a, neg) => c.l3prop(P => { P.pppAuth = neg ? '' : 'pap'; }), { neg: true, dev: 'router' });
  // --- VPN IPsec (site-à-site, ISAKMP/IKE + crypto map) ---
  function cry(d) { d.crypto = d.crypto || { policies: {}, keys: {}, transforms: {}, maps: {}, applied: {} }; return d.crypto; }
  cmd('C', 'crypto isakmp policy <num>', (c, a) => { if (c.d.type !== 'router') return c.inv(); const cr = cry(c.d); cr.policies[+a[0]] = cr.policies[+a[0]] || { enc: 'des', hash: 'sha', auth: 'rsa-sig', group: 1 }; c.mode = 'isakmp'; c.ctx = { policy: +a[0] }; return ''; }, { dev: 'router' });
  cmd('K', 'encryption <word>', (c, a) => { cry(c.d).policies[c.ctx.policy].enc = a[0]; c.changed(); return ''; });
  cmd('K', 'hash <word>', (c, a) => { cry(c.d).policies[c.ctx.policy].hash = a[0]; c.changed(); return ''; });
  cmd('K', 'authentication <word>', (c, a) => { cry(c.d).policies[c.ctx.policy].auth = a[0]; c.changed(); return ''; });
  cmd('K', 'group <num>', (c, a) => { cry(c.d).policies[c.ctx.policy].group = +a[0]; c.changed(); return ''; });
  cmd('K', 'lifetime <num>', () => '');
  cmd('C', 'crypto isakmp key <word> address <ip>', (c, a, neg) => { if (c.d.type !== 'router') return c.inv(); const cr = cry(c.d); if (neg) delete cr.keys[a[1]]; else cr.keys[a[1]] = a[0]; c.changed(); return ''; }, { neg: true, dev: 'router' });
  cmd('C', 'crypto ipsec transform-set <word> <word> <word>', (c, a, neg) => { if (c.d.type !== 'router') return c.inv(); const cr = cry(c.d); if (neg) delete cr.transforms[a[0]]; else cr.transforms[a[0]] = { name: a[0], params: [a[1], a[2]] }; c.changed(); return ''; }, { neg: true, dev: 'router' });
  cmd('C', 'crypto ipsec transform-set <word> <word>', (c, a, neg) => { if (c.d.type !== 'router') return c.inv(); const cr = cry(c.d); if (neg) delete cr.transforms[a[0]]; else cr.transforms[a[0]] = { name: a[0], params: [a[1]] }; c.changed(); return ''; }, { neg: true, dev: 'router' });
  cmd('C', 'crypto map <word> <num> ipsec-isakmp', (c, a) => { if (c.d.type !== 'router') return c.inv(); const cr = cry(c.d); cr.maps[a[0]] = Object.assign({ name: a[0], peer: '', transform: '', acl: '' }, cr.maps[a[0]], { seq: +a[1] }); c.mode = 'cmap'; c.ctx = { map: a[0] }; return '% NOTE: Définir peer, transform-set et match address pour activer le SA.'; }, { dev: 'router' });
  cmd('M', 'set peer <ip>', (c, a, neg) => { if (!c.ctx.map) return c.inv(); cry(c.d).maps[c.ctx.map].peer = neg ? '' : a[0]; c.changed(); return ''; }, { neg: true });
  cmd('M', 'set transform-set <word>', (c, a, neg) => { if (!c.ctx.map) return c.inv(); cry(c.d).maps[c.ctx.map].transform = neg ? '' : a[0]; c.changed(); return ''; }, { neg: true });
  cmd('M', 'match address <num>', (c, a, neg) => { if (!c.ctx.map) return c.inv(); cry(c.d).maps[c.ctx.map].acl = neg ? '' : a[0]; c.changed(); return ''; }, { neg: true });
  cmd('M', 'set pfs <word>', () => '');
  cmd('I', 'crypto map <word>', (c, a, neg) => { if (c.d.type !== 'router') return c.inv(); const cr = cry(c.d); for (const k of (c.ctx.ifs || [])) { if (neg) delete cr.applied[k]; else cr.applied[k] = a[0]; } c.changed(); return neg ? '' : '%CRYPTO-6-ISAKMP_ON_OFF: ISAKMP is ON'; }, { neg: true, dev: 'router' });
  cmd('UP', 'show crypto isakmp sa', c => c.d.type === 'router' ? c.net.isakmpSaText(c.d) : c.inv(), { dev: 'router' });
  cmd('UP', 'show crypto ipsec sa', c => c.d.type === 'router' ? c.net.ipsecSaText(c.d) : c.inv(), { dev: 'router' });
  cmd('UP', 'show crypto map', c => c.d.type === 'router' ? c.net.cryptoMapText(c.d) : c.inv(), { dev: 'router' });

  // ---- vlan / router / dhcp / line
  cmd('V', 'name <word>', (c, a) => { for (const v of c.ctx.vlans) c.d.vlans[v] = a[0]; return ''; });
  cmd('R', 'network <ip>', (c, a, neg) => c.network(a[0], null, null, neg), { neg: true });
  cmd('R', 'network <ip> <ip>', (c, a, neg) => c.ctx.proto === 'eigrp' ? c.network(a[0], a[1], null, neg) : c.inv(), { neg: true });
  cmd('R', 'network <ip> <ip> area <num>', (c, a, neg) => c.network(a[0], a[1], +a[2], neg), { neg: true });
  cmd('R', 'auto-summary', (c, a, neg) => { c.proto().noAuto = !!neg; c.changed(); return ''; }, { neg: true });
  cmd('R', 'version <num>', (c, a) => { c.proto().version = +a[0]; return ''; });
  cmd('R', 'auto-summary', (c, a, neg) => { c.proto().noAuto = neg; return ''; }, { neg: true });
  cmd('R', 'passive-interface <if>', (c, a, neg) => {
    const n = normIf(a[0]); const P = c.proto(); P.passive = P.passive || [];
    const k = n.full; P.passive = P.passive.filter(x => x !== k); if (!neg) P.passive.push(k); c.changed(); return '';
  }, { neg: true });
  cmd('R', 'default-information originate', (c, a, neg) => { c.proto().defaultOriginate = !neg; c.changed(); return ''; }, { neg: true });
  cmd('R', 'router-id <ip>', (c, a, neg) => { if (c.ctx.proto !== 'ospf' && c.ctx.proto !== 'ospf6') return c.inv(); c.proto().rid = neg ? '' : a[0]; c.changed(); return 'Reload or use "clear ip ospf process" command, for this to take effect'; }, { neg: true });
  cmd('D', 'network <ip> <mask>', (c, a) => { const p = c.pool(); p.net = a[0]; p.mask = a[1]; return ''; });
  cmd('D', 'default-router <ip>', (c, a) => { c.pool().gw = a[0]; return ''; });
  cmd('D', 'dns-server <ip>', (c, a) => { c.pool().dns = a[0]; return ''; });
  cmd('D', 'domain-name <word>', (c, a) => { c.pool().domain = a[0]; return ''; });
  cmd('L', 'password <word>', (c, a, neg) => { c.lineCfg().password = neg ? '' : a[0]; return ''; }, { neg: true });
  cmd('L', 'login', (c, a, neg) => { c.lineCfg().login = !neg; return ''; }, { neg: true });
  cmd('L', 'login local', (c, a, neg) => { c.lineCfg().login = neg ? false : 'local'; return ''; }, { neg: true });
  cmd('L', 'transport input <word>', (c, a) => { c.lineCfg().transport = a[0]; return ''; });
  cmd('L', 'exec-timeout <num> <num>', () => '');
  cmd('L', 'logging synchronous', () => '', { neg: true });

  // ---- common to every config mode
  cmd('CIVRDLKMXTE', 'exit', c => { c.mode = c.mode === 'config' ? 'priv' : 'config'; c.ctx = {}; return ''; });
  cmd('CIVRDL', 'end', c => { c.mode = 'priv'; c.ctx = {}; return '%SYS-5-CONFIG_I: Configured from console by console'; });
  cmd('CIVRDL', 'do <cmd...>', (c, a) => { const m = c.mode, x = c.ctx; c.mode = 'priv'; const r = c.run(a[0]); c.mode = m; c.ctx = x; return r; });

  const GROUP = { user: 'U', priv: 'P', config: 'C', if: 'I', subif: 'I', range: 'I', svi: 'I', vlan: 'V', router: 'R', dhcp: 'D', line: 'L', isakmp: 'K', cmap: 'M', dhcp6: 'X', tele: 'T', edn: 'E' };
  const SUFFIX = { user: '>', priv: '#', config: '(config)#', if: '(config-if)#', subif: '(config-subif)#', range: '(config-if-range)#', svi: '(config-if)#', vlan: '(config-vlan)#', router: '(config-router)#', dhcp: '(dhcp-config)#', line: '(config-line)#' };

  // ---------------------------------------------------------------- CLI class
  class CiscoCLI {
    constructor(net, devId) {
      this.net = net; this.home = devId; this.devId = devId;
      this.mode = 'user'; this.ctx = {}; this.history = []; this.await = null; this.sessions = []; this.traces = [];
    }
    get d() { return this.net.devices[this.devId]; }
    prompt() { return this.await ? '' : this.d.name + SUFFIX[this.mode]; }
    welcome() {
      const d = this.d;
      return (d.banner ? d.banner + '\n\n' : '') + `${d.type === 'router' ? 'Cisco ISR 2911' : 'Cisco Catalyst 2960'} — NETLAB IOS simulé\n\nPress RETURN to get started!\n`;
    }
    inv() { return "% Invalid input detected at '^' marker."; }
    copyTftp(ip, what) {
      const srv = Object.values(this.net.devices).find(x => this.net.ownsIP(x, ip));
      const reach = this.net.ownsIP(this.d, ip) || !!this.net.lookup(this.d, ip) || this.net.l3Ifaces(this.d).some(i => i.up && i.ip && i.mask && inNet(ip, i.ip, i.mask));
      if (!srv || !reach) return `%Error opening tftp://${ip}/${what} (Timed out) — serveur TFTP injoignable`;
      const on = srv.services && srv.services.tftp && srv.services.tftp.on;
      if (!on) return `%Error opening tftp://${ip}/${what} (connexion refusée : service TFTP désactivé sur ${srv.name})`;
      return `Address or name of remote host [${ip}]? \nDestination filename [${what}]? \n!!\n[OK - 1325 bytes]\n1325 bytes copied in 0.1 secs (13250 bytes/sec)`;
    }

    // entry point
    exec(line) {
      this.traces = [];
      let out;
      if (this.await) out = this.answer(line);
      else {
        if (line.trim()) this.history.push(line.trim());
        this.events = null;
        const pipe = line.match(/^(.*?)\s+\|\s*(include|inc|in|i|exclude|exc|ex|e|begin|beg|b|section|sec|s)\s+(.+)$/i);
        if (pipe) {
          out = String(this.run(pipe[1]) || '');
          const kw = pipe[2][0].toLowerCase(); let re;
          try { re = new RegExp(pipe[3].trim(), 'i'); } catch (x) { re = { test: t => t.includes(pipe[3].trim()) }; }
          const lines = out.split('\n');
          if (kw === 'i') out = lines.filter(l => re.test(l)).join('\n');
          else if (kw === 'e') out = lines.filter(l => !re.test(l)).join('\n');
          else if (kw === 'b') { const k = lines.findIndex(l => re.test(l)); out = k < 0 ? '' : lines.slice(k).join('\n'); }
          else { const r = []; let inSec = false; for (const l of lines) { if (!/^\s/.test(l)) inSec = re.test(l); if (inSec) r.push(l); } out = r.join('\n'); }
        } else out = this.run(line);
        const ev = (this.events || []).filter(e => e.dev === this.devId).map(e => e.msg);
        if (ev.length) out = (out ? out + '\n' : '') + ev.join('\n');
      }
      return { out: out == null ? '' : out, traces: this.traces };
    }

    answer(line) {
      const w = this.await; this.await = null;
      if (w.kind === 'enable') {
        if (line === this.d.secret) { this.mode = 'priv'; return ''; }
        w.tries = (w.tries || 0) + 1;
        if (w.tries < 3) { this.await = w; return 'Password: '; }
        return '% Bad secrets';
      }
      if (w.kind === 'remote') {
        if (line === w.expect) return this.openRemote(w.target, w.ip);
        w.tries = (w.tries || 0) + 1;
        if (w.tries < 3) { this.await = w; return '% Login invalid\n\nPassword: '; }
        return '% Login invalid\n[Connection to ' + w.ip + ' closed by foreign host]';
      }
      return '';
    }

    tokenize(line) {
      const raw = line.trim().split(/\s+/).filter(Boolean);
      // join "gigabitEthernet 0/0" → "gigabitEthernet0/0"
      const t = [];
      for (let i = 0; i < raw.length; i++) {
        const cur = raw[i], nx = raw[i + 1];
        if (/^[a-z]+$/i.test(cur) && nx && /^\d+\/\d+(?:\/\d+)?(\.\d+)?$/.test(nx) && IFTYPES.some(([k]) => k.startsWith(cur.toLowerCase()))) { t.push(cur + nx); i++; }
        else t.push(cur);
      }
      return t;
    }

    validPh(ph, tok) {
      switch (ph) {
        case '<ip>': return validIP(tok);
        case '<mask>': return validMask(tok);
        case '<num>': return /^\d+$/.test(tok);
        case '<if>': return !!normIf(tok);
        default: return true;
      }
    }

    match(tokens, group) {
      let neg = false;
      if (tokens[0] && 'no'.startsWith(tokens[0].toLowerCase()) && tokens[0].length >= 2 && group !== 'U' && group !== 'P') { neg = true; tokens = tokens.slice(1); }
      let cands = E.filter(e => e.modes.includes(group) && (!neg || e.neg) && (!e.dev || e.dev === this.d.type));
      const offset = neg ? 1 : 0;
      for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i].toLowerCase();
        let next = [];
        for (const e of cands) {
          const pt = e.toks[i];
          if (pt === undefined) { if (e.restAt !== undefined && i > e.restAt) next.push(e); continue; }
          if (pt[0] === '<') { if (pt.endsWith('...>') || this.validPh(pt, tokens[i])) next.push(e); }
          else if (pt.startsWith(tok)) next.push(e);
        }
        const kws = new Set(next.map(e => e.toks[i]).filter(p => p && p[0] !== '<'));
        if (kws.has(tok)) next = next.filter(e => !e.toks[i] || e.toks[i][0] === '<' || e.toks[i] === tok);
        else if (kws.size > 1) return { err: 'ambig', i: i + offset, neg };
        if (!next.length) return { err: 'invalid', i: i + offset, neg };
        cands = next;
      }
      const fin = cands.filter(e => e.toks.length === tokens.length || (e.restAt !== undefined && tokens.length > e.restAt));
      if (!fin.length) return { err: 'incomplete', neg };
      fin.sort((a, b) => a.toks.filter(t => t[0] === '<').length - b.toks.filter(t => t[0] === '<').length || a.toks.length - b.toks.length);
      const e = fin[0]; const args = [];
      for (let i = 0; i < e.toks.length; i++) {
        if (e.toks[i][0] !== '<') continue;
        if (e.toks[i].endsWith('...>')) { args.push(tokens.slice(i).join(' ')); break; }
        args.push(tokens[i]);
      }
      return { entry: e, args, neg };
    }

    run(line) {
      const tokens = this.tokenize(line);
      if (!tokens.length) return '';
      const group = GROUP[this.mode];
      let m = this.match(tokens, group);
      // sub-config modes fall back to global config commands (like IOS)
      if (m.err && 'IVRDL'.includes(group)) {
        const g = this.match(tokens, 'C');
        if (!g.err) { this.mode = 'config'; this.ctx = {}; m = g; }
      }
      if (m.err === 'invalid') {
        const raw = line.replace(/^\s+/, '');
        const parts = raw.split(/\s+/);
        let pos = this.prompt().length + (line.length - raw.length);
        for (let i = 0; i < m.i && i < parts.length; i++) pos += parts[i].length + 1;
        return ' '.repeat(pos) + '^\n' + this.inv();
      }
      if (m.err === 'ambig') return `% Ambiguous command: "${line.trim()}"`;
      if (m.err === 'incomplete') return '% Incomplete command.';
      const r = m.entry.fn(this, m.args, m.neg);
      return r == null ? '' : r;
    }

    // '?' help
    help(line) {
      const ends = /\s$/.test(line) || !line.trim();
      const tokens = this.tokenize(line);
      const group = GROUP[this.mode];
      const base = ends ? tokens : tokens.slice(0, -1);
      const partial = ends ? '' : (tokens[tokens.length - 1] || '').toLowerCase();
      let neg = false, b = base;
      if (b[0] && b[0].toLowerCase() === 'no') { neg = true; b = b.slice(1); }
      const set = new Set();
      for (const e of E) {
        if (!e.modes.includes(group) || (neg && !e.neg) || (e.dev && e.dev !== this.d.type)) continue;
        let ok = true;
        for (let i = 0; i < b.length; i++) {
          const pt = e.toks[i]; if (pt === undefined) { ok = false; break; }
          if (pt[0] === '<') { if (!pt.endsWith('...>') && !this.validPh(pt, b[i])) { ok = false; break; } }
          else if (!pt.startsWith(b[i].toLowerCase())) { ok = false; break; }
        }
        if (!ok) continue;
        const nx = e.toks[b.length];
        if (nx === undefined) { if (e.toks.length === b.length) set.add('<cr>'); continue; }
        if (nx[0] === '<' || nx.startsWith(partial)) set.add(nx.replace('...', ''));
      }
      if (!b.length && !ends && 'no'.startsWith(partial) && group !== 'U' && group !== 'P') set.add('no');
      return [...set].sort().map(s => '  ' + s).join('\n') || '% Unrecognized command';
    }
    complete(line) {
      const tokens = this.tokenize(line);
      if (!tokens.length || /\s$/.test(line)) return line;
      const group = GROUP[this.mode];
      const last = tokens[tokens.length - 1].toLowerCase();
      let b = tokens.slice(0, -1); let neg = false;
      if (b[0] && b[0].toLowerCase() === 'no') { neg = true; b = b.slice(1); }
      const set = new Set();
      for (const e of E) {
        if (!e.modes.includes(group) || (neg && !e.neg) || (e.dev && e.dev !== this.d.type)) continue;
        let ok = true;
        for (let i = 0; i < b.length; i++) {
          const pt = e.toks[i]; if (pt === undefined) { ok = false; break; }
          if (pt[0] === '<') continue; if (!pt.startsWith(b[i].toLowerCase())) { ok = false; break; }
        }
        const nx = e.toks[b.length];
        if (ok && nx && nx[0] !== '<' && nx.startsWith(last)) set.add(nx);
      }
      if (set.size === 1) { const w = [...set][0]; return line.replace(/\S+$/, w) + ' '; }
      return line;
    }

    changed() { this.net._dirty = true; const ev = this.net.recompute(); this.events = ev; }
    misc(line, remove) { const m = this.d.misc = this.d.misc || []; const i = m.indexOf(line); if (remove) { if (i >= 0) m.splice(i, 1); } else if (i < 0) m.push(line); return ''; }
    users() { this.d.users = this.d.users || {}; return this.d.users; }
    save() { this.d._startup = this.runningConfig(); this.d.startup = this.d._startup; return 'Building configuration...\n[OK]'; }

    exitSession() {
      if (this.sessions.length) {
        const s = this.sessions.pop(); this.devId = s.devId; this.mode = s.mode; this.ctx = {};
        return '\n[Connection to ' + s.ip + ' closed by foreign host]';
      }
      this.mode = 'user'; this.ctx = {};
      return '\n\n' + this.d.name + ' con0 is now available\n\nPress RETURN to get started.\n';
    }

    // ---------------------------------------------------- interface handling
    enterIf(s) {
      const tm = /^(?:tun|tunnel)\s*(\d+)$/i.exec(String(s).trim());
      if (tm) return this.enterTunnel(+tm[1]);
      const n = normIf(s); const d = this.d;
      if (!n || !d.ports[n.name]) return this.inv();
      if (n.sub != null) {
        if (d.type !== 'router') return this.inv();
        d.subifs[n.full] = d.subifs[n.full] || { name: n.full, parent: n.name, vlan: null, native: false, ip: '', mask: '', shutdown: false, helper: '' };
        this.mode = 'subif'; this.ctx = { sub: n.full };
        return '';
      }
      this.mode = 'if'; this.ctx = { ifs: [n.name] };
      return '';
    }
    enterSvi(v, neg) {
      const d = this.d; if (d.type !== 'switch') return this.inv();
      if (neg) { if (v !== 1) delete d.svi[v]; this.changed(); return ''; }
      if (!d.svi[v]) d.svi[v] = { ip: '', mask: '', shutdown: false };
      this.mode = 'svi'; this.ctx = { svi: v };
      this.changed();
      return '';
    }
    enterRange(spec) {
      const d = this.d; const list = [];
      for (const seg of spec.replace(/\s*-\s*/g, '-').split(',')) {
        const s = seg.replace(/\s+/g, '');
        const m = s.match(/^([a-z]+)(\d+)\/(\d+)(?:-(?:[a-z]+\d+\/)?(\d+))?$/i);
        if (!m) return this.inv();
        const a = +m[3], b = m[4] ? +m[4] : a;
        for (let k = a; k <= b; k++) {
          const n = normIf(m[1] + m[2] + '/' + k);
          if (!n || !d.ports[n.name]) return this.inv();
          list.push(n.name);
        }
      }
      this.mode = 'range'; this.ctx = { ifs: list };
      return '';
    }
    eachIf(fn) {
      const d = this.d;
      if (this.ctx.sub) fn(d.subifs[this.ctx.sub]);
      else if (this.ctx.svi) fn(d.svi[this.ctx.svi]);
      else if (this.ctx.tunnel) fn((d.tunnels || {})[this.ctx.tunnel]);
      else for (const p of this.ctx.ifs || []) fn(d.ports[p]);
    }
    enterTunnel(num, neg) {
      const d = this.d; if (d.type !== 'router') return this.inv();
      const key = 'Tunnel' + num; d.tunnels = d.tunnels || {};
      if (neg) { delete d.tunnels[key]; this.changed(); return ''; }
      d.tunnels[key] = d.tunnels[key] || { name: key, src: '', dst: '', ip: '', mask: '', mode: 'gre', shutdown: false };
      this.mode = 'if'; this.ctx = { tunnel: key };
      return '';
    }
    swp(fn) {
      if (this.d.type !== 'switch' || !this.ctx.ifs) return this.inv();
      this.eachIf(fn); this.changed(); return '';
    }
    accessVlan(v, neg) {
      if (this.d.type !== 'switch' || !this.ctx.ifs) return this.inv();
      let out = '';
      if (!neg && !this.d.vlans[v]) { this.d.vlans[v] = 'VLAN' + String(v).padStart(4, '0'); out = '% Access VLAN does not exist. Creating vlan ' + v; }
      this.eachIf(P => { P.vlan = neg ? 1 : v; });
      this.changed(); return out;
    }
    allowed(spec) {
      if (this.d.type !== 'switch' || !this.ctx.ifs) return this.inv();
      const s = spec.trim().toLowerCase();
      this.eachIf(P => {
        if (s === 'all') P.allowed = 'all';
        else if (s.startsWith('add ')) { const cur = P.allowed === 'all' ? [] : P.allowed; P.allowed = parseVlanList([...cur, ...parseVlanList(s.slice(4))].join(',')); }
        else if (s.startsWith('remove ')) { const rm = parseVlanList(s.slice(7)); const cur = P.allowed === 'all' ? parseVlanList('1-1005') : P.allowed; P.allowed = cur.filter(v => !rm.includes(v)); }
        else if (s === 'none') P.allowed = [];
        else P.allowed = parseVlanList(s);
      });
      this.changed(); return '';
    }
    encap(v, native) {
      if (!this.ctx.sub) return this.inv();
      const S = this.d.subifs[this.ctx.sub]; S.vlan = v; S.native = native;
      this.changed(); return '';
    }
    l3prop(fn) {
      if (this.d.type === 'switch' && !this.ctx.svi) return this.inv();
      this.eachIf(fn); this.changed(); return '';
    }
    ipAddr(ip, mask, neg) {
      const d = this.d;
      if (d.type === 'switch' && !this.ctx.svi) return this.inv();
      if (!neg) {
        if (ip2n(ip) === netN(ip, mask) && maskLen(mask) < 31) return 'Bad mask /' + maskLen(mask) + ' for address ' + ip;
        // overlap check
        for (const i of this.net.l3Ifaces(d)) {
          const self = (this.ctx.sub && i.key === this.ctx.sub) || (this.ctx.ifs && this.ctx.ifs.includes(i.key)) || (this.ctx.svi && i.key === 'Vlan' + this.ctx.svi) || (this.ctx.tunnel && i.key === this.ctx.tunnel);
          if (!self && i.ip && i.mask && (inNet(ip, i.ip, i.mask) || inNet(i.ip, ip, mask))) return `% ${n2ip(netN(ip, mask))} overlaps with ${i.key}`;
        }
      }
      this.eachIf(o => { o.ip = neg ? '' : ip; o.mask = neg ? '' : mask; });
      this.changed(); return '';
    }
    shut(on) {
      const d = this.d; const msgs = [];
      this.eachIf(o => {
        const was = o.shutdown, wasDisabled=o.errDisabled; o.shutdown = on; if(!on) o.errDisabled=false; if(wasDisabled&&!on)this.changed();
        const name = o.name || ('Vlan' + this.ctx.svi);
        if (was === on) return;
        this.changed();
        if (on) msgs.push(`%LINK-5-CHANGED: Interface ${name}, changed state to administratively down\n%LINEPROTO-5-UPDOWN: Line protocol on Interface ${name}, changed state to down`);
        else {
          const port = o.parent || o.name;
          const up = this.ctx.svi ? (this.net.ifaceByKey(d, 'Vlan' + this.ctx.svi) || {}).up : this.net.portUp(d.id, port);
          msgs.push(up ? `%LINK-5-CHANGED: Interface ${name}, changed state to up\n%LINEPROTO-5-UPDOWN: Line protocol on Interface ${name}, changed state to up` : `%LINK-5-CHANGED: Interface ${name}, changed state to down`);
        }
      });
      this.changed();
      return msgs.join('\n');
    }

    enterVlan(spec, neg) {
      const d = this.d; if (d.type !== 'switch') return this.inv();
      const list = parseVlanList(spec);
      if (list === 'all' || !list.length) return this.inv();
      if (list.some(v => v < 1 || v > 4094)) return '% Bad VLAN list';
      if (d.vtp && d.vtp.mode === 'client') return '%VTP VLAN configuration not allowed when device is in CLIENT mode.';
      if (neg) { for (const v of list) if (v !== 1) delete d.vlans[v]; if (d.vtp) d.vtp.rev = (d.vtp.rev || 0) + 1; this.changed(); return ''; }
      for (const v of list) if (!d.vlans[v]) d.vlans[v] = 'VLAN' + String(v).padStart(4, '0');
      if (d.vtp) d.vtp.rev = (d.vtp.rev || 0) + 1;
      this.mode = 'vlan'; this.ctx = { vlans: list }; this.changed();
      return '';
    }
    route(net, mask, nh, ifname, ad, neg) {
      const d = this.d; if (d.type !== 'router') return this.inv();
      let ifk = null;
      if (ifname) { const n = normIf(ifname); if (!n || (!d.ports[n.name])) return this.inv(); ifk = n.full; }
      net = n2ip(netN(net, mask));
      d.routes = d.routes.filter(r => !(r.net === net && r.mask === mask && (r.nh || r.ifname) === (nh || ifk)));
      if (!neg) d.routes.push({ net, mask, nh, ifname: ifk, ad });
      this.changed(); return '';
    }
    enterPool(name, neg) {
      const d = this.d; if (d.type !== 'router') return this.inv();
      if (neg) { delete d.dhcpPools[name]; return ''; }
      d.dhcpPools[name] = d.dhcpPools[name] || { net: '', mask: '', gw: '', dns: '' };
      this.mode = 'dhcp'; this.ctx = { pool: name }; return '';
    }
    pool() { return this.d.dhcpPools[this.ctx.pool]; }
    excl(a, b, neg) {
      const d = this.d; if (d.type !== 'router') return this.inv();
      d.dhcpExcluded = d.dhcpExcluded.filter(x => !(x[0] === a && x[1] === b));
      if (!neg) d.dhcpExcluded.push([a, b]);
      return '';
    }
    enterRouter(proto, pid, neg) {
      const d = this.d; if (d.type !== 'router') return this.inv();
      if (neg) { d[proto] = null; this.changed(); return ''; }
      if (!d[proto]) d[proto] = proto === 'ospf' ? { pid, networks: [], passive: [] } : proto === 'eigrp' ? { as: pid, networks: [], passive: [] } : proto === 'bgp' ? { as: pid, neighbors: {}, networks: [], redistribute: [] } : { version: 1, networks: [], passive: [] };
      this.mode = 'router'; this.ctx = { proto };
      return '';
    }
    proto() { return this.d[this.ctx.proto]; }
    network(net, wild, area, neg) {
      const P = this.proto();
      if (this.ctx.proto === 'ospf') {
        if (wild == null) return '% Incomplete command.';
        P.networks = P.networks.filter(n => !(n.net === net && n.wild === wild));
        if (!neg) P.networks.push({ net, wild, area });
      } else if (this.ctx.proto === 'eigrp') {
        if (wild != null) { P.networks = P.networks.filter(n => !(n.net === net && n.wild === wild)); if (!neg) P.networks.push({ net, wild }); }
        else { const cn = n2ip(netN(net, NL.classfulMask(net))); P.networks = P.networks.filter(n => n.net !== cn || n.wild != null); if (!neg) P.networks.push({ net: cn }); }
      } else {
        if (wild != null) return this.inv();
        const cn = n2ip(netN(net, NL.classfulMask(net)));
        P.networks = P.networks.filter(n => n.net !== cn);
        if (!neg) P.networks.push({ net: cn });
      }
      this.changed(); return '';
    }
    lineCfg() { const d = this.d; d.lines = d.lines || {}; d.lines[this.ctx.line] = d.lines[this.ctx.line] || {}; return d.lines[this.ctx.line]; }

    acl(num, rule, neg) {
      const d = this.d; if (d.type !== 'router') return this.inv();
      d.acls = d.acls || {};
      if (neg) { delete d.acls[num]; this.changed(); return ''; }
      const t = rule.toLowerCase().split(/\s+/);
      const action = t.shift();
      if (action === 'remark') return '';
      if (action !== 'permit' && action !== 'deny') return this.inv();
      const n = +num; const ext = n >= 100 && n <= 199;
      const addr = () => {
        const x = t.shift();
        if (x === 'any') return ['any', null];
        if (x === 'host') return [t.shift(), '0.0.0.0'];
        if (!validIP(x)) throw 0;
        const w = t[0] && validIP(t[0]) ? t.shift() : '0.0.0.0';
        return [x, w];
      };
      try {
        const e = { action, ext };
        if (ext) {
          e.proto = t.shift(); if (!['ip', 'tcp', 'udp', 'icmp'].includes(e.proto)) throw 0;
          [e.src, e.swild] = addr(); [e.dst, e.dwild] = addr();
          if (t[0] === 'eq') { t.shift(); const p = t.shift(); e.port = { www: 80, http: 80, https: 443, ssh: 22, telnet: 23, domain: 53, ftp: 21 }[p] || +p; }
        } else[e.src, e.swild] = addr();
        (d.acls[num] = d.acls[num] || []).push(e);
      } catch (x) { return this.inv(); }
      this.changed(); return '';
    }

    // ---------------------------------------------------- ping / trace / remote
    resolveTarget(host) {
      if (validIP(host)) return host;
      const d = this.net.byName(host);
      if (d) { const i = this.net.l3Ifaces(d).find(x => x.ip); if (i) return i.ip; }
      return null;
    }
    ipv6Addr(word, neg) {
      if (neg) { this.eachIf(o => { o.ip6 = ''; o.plen6 = 0; }); this.changed(); return ''; }
      const m = /^([0-9a-fA-F:]+)\/(\d+)$/.exec(word || ''); if (!m || !NLV6.isV6(m[1])) return '% Adresse IPv6 invalide (ex. 2001:db8:1::1/64)';
      const plen = +m[2]; if (plen < 1 || plen > 128) return '% Longueur de préfixe invalide';
      this.eachIf(o => { o.ip6 = m[1]; o.plen6 = plen; }); this.changed(); return '';
    }
    ipv6Route(pw, nh, neg) {
      const m = /^([0-9a-fA-F:]+)\/(\d+)$/.exec(pw || ''); if (!m || !NLV6.isV6(m[1])) return '% Préfixe IPv6 invalide (ex. 2001:db8:2::/64)';
      if (!NLV6.isV6(nh)) return '% Prochain saut IPv6 invalide';
      this.d.routes6 = this.d.routes6 || [];
      if (neg) this.d.routes6 = this.d.routes6.filter(r => !(r.prefix === m[1] && r.plen === +m[2] && r.nh === nh));
      else if (!this.d.routes6.some(r => r.prefix === m[1] && r.plen === +m[2] && r.nh === nh)) this.d.routes6.push({ prefix: m[1], plen: +m[2], nh });
      this.changed(); return '';
    }
    ping6cli(host, count) {
      if (!NLV6.isV6(host)) return '% Adresse IPv6 invalide';
      const out = ['Type escape sequence to abort.', `Sending ${count}, 100-byte ICMP Echos to ${host}, timeout is 2 seconds:`];
      let s = '', ok = 0;
      for (let i = 0; i < count; i++) { const r = this.net.ping6(this.devId, host); this.traces.push(r.trace); if (r.status === 'reply') { s += '!'; ok++; } else if (r.status === 'unreach') s += 'U'; else s += '.'; }
      out.push(s, `Success rate is ${Math.round(ok * 100 / count)} percent (${ok}/${count})` + (ok ? ', round-trip min/avg/max = 0/0/1 ms' : ''));
      return out.join('\n');
    }
    showIpv6IntBrief() {
      const rows = this.net.l3Ifaces6(this.d).map(i => { const g = i.addrs[0]; return `${i.key}  [${i.up ? 'up/up' : 'administratively down/down'}]\n    ${i.ll}${g ? '\n    ' + g.ip + '/' + g.plen : ''}`; });
      return (this.d.ipv6Routing ? '' : '% Note : routage IPv6 désactivé (ipv6 unicast-routing).\n') + (rows.length ? rows.join('\n') : 'Aucune interface.');
    }
    showIpv6Route() {
      const conn = this.net.l3Ifaces6(this.d).filter(i => i.up && i.addrs[0]).map(i => `C   ${i.addrs[0].ip}/${i.addrs[0].plen} [0/0]\n     via ${i.key}, directly connected`);
      const st = (this.d.routes6 || []).map(r => `S   ${r.prefix}/${r.plen} [1/0]\n     via ${r.nh}`);
      const dyn = (this.d._dyn6 || []).map(r => `${r.code || 'O'}   ${r.prefix}/${r.plen} [${r.ad || 110}/${r.metric || 1}]\n     via ${r.nh}, ${r.iface}`);
      return 'IPv6 Routing Table - default\nCodes: C - Connected, L - Local, S - Static, O - OSPFv3\n' + ([...conn, ...st, ...dyn].join('\n') || '(table vide)');
    }
    showIpv6Neighbors() {
      const n = this.net.neighbors6(this.d);
      return 'IPv6 Address'.padEnd(42) + 'Age  Link-layer Addr  State Interface\n' + (n.length ? n.map(x => x.ip.padEnd(42) + '0    ' + x.mac + '  REACH').join('\n') : '(aucun voisin découvert)');
    }
    ping(host, count) {
      if (host && host.includes(':') && NLV6.isV6(host)) return this.ping6cli(host, count);
      const ip = this.resolveTarget(host);
      if (!ip) return `Translating "${host}"...domain server (255.255.255.255)\n% Unrecognized host or address, or protocol not running.`;
      const out = ['Type escape sequence to abort.', `Sending ${count}, 100-byte ICMP Echos to ${ip}, timeout is 2 seconds:`];
      let s = '', ok = 0;
      for (let i = 0; i < count; i++) {
        const r = this.net.ping(this.devId, ip, { seq: i });
        this.traces.push(r.trace);
        if (r.status === 'reply') { s += '!'; ok++; } else if (r.status === 'unreach') s += 'U'; else s += '.';
      }
      out.push(s);
      out.push(`Success rate is ${Math.round(ok * 100 / count)} percent (${ok}/${count})` + (ok ? ', round-trip min/avg/max = 0/0/1 ms' : ''));
      return out.join('\n');
    }
    trace(host) {
      const ip = this.resolveTarget(host);
      if (!ip) return '% Unrecognized host or address.';
      const r = this.net.traceroute(this.devId, ip, 30);
      this.traces.push(...r.traces);
      const out = ['Type escape sequence to abort.', 'Tracing the route to ' + ip, ''];
      r.hops.forEach((h, i) => {
        if (h.status === 'timeout' || h.status === 'noroute') out.push(`  ${i + 1}   *     *     *`);
        else out.push(`  ${i + 1}   ${pad(h.from, 16)}0 msec    0 msec    0 msec` + (h.status === 'unreach' ? ' !H' : ''));
      });
      return out.join('\n');
    }
    remote(ip, port, user) {
      const r = this.net.tcpConnect(this.devId, ip, port);
      this.traces.push(r.trace);
      const name = port === 22 ? 'SSH' : 'Telnet';
      if (r.status !== 'open') return `Trying ${ip} ...\n% Connection ${r.status === 'closed' ? 'refused by remote host' : 'timed out; remote host not responding'}`;
      const t = this.net.devices[r.targetDeviceId] || this.net.findByIP(ip);
      if (!t || (t.type !== 'router' && t.type !== 'switch')) return `Trying ${ip} ...Open\n% ${name} : l'équipement distant n'est pas un équipement Cisco simulé.`;
      const vty = (t.lines || {}).vty;
      if (!vty || !vty.login) return `Trying ${ip} ...Open\n\n[Connection to ${ip} closed by foreign host]\n% Password required, but none set`;
      if (port === 22 && vty.transport && !/ssh|all/.test(vty.transport)) return '% Connection refused by remote host';
      if (port === 23 && vty.transport && !/telnet|all/.test(vty.transport)) return `Trying ${ip} ...\n% Connection refused by remote host`;
      let expect = vty.password;
      if (vty.login === 'local') { const u = (t.users || {})[user]; if (port === 23) user = null; expect = u; if (!u && port === 22) return '% Authentication failed'; }
      this.await = { kind: 'remote', target: t.id, expect, ip };
      return `Trying ${ip} ...Open\n` + (t.banner ? t.banner + '\n' : '') + '\nUser Access Verification\n\nPassword: ';
    }
    openRemote(id, ip) {
      this.sessions.push({ devId: this.devId, mode: this.mode, ip });
      this.devId = id; this.mode = 'user'; this.ctx = {};
      return '';
    }

    // ---------------------------------------------------- show
    showVersion() {
      const d = this.d;
      return d.type === 'router'
        ? `Cisco IOS Software, C2900 Software (C2900-UNIVERSALK9-M), Version 15.1(4)M4\nNETLAB simulateur\n\n${d.name} uptime is 1 hour, 2 minutes\nSystem image file is "flash0:c2900-universalk9-mz.SPA.151-1.M4.bin"\n\nCisco CISCO2911/K9 (revision 1.0) with 491520K/32768K bytes of memory.\n3 Gigabit Ethernet interfaces\nConfiguration register is 0x2102`
        : `Cisco IOS Software, C2960 Software (C2960-LANBASEK9-M), Version 15.0(2)SE4\nNETLAB simulateur\n\n${d.name} uptime is 1 hour, 2 minutes\n\ncisco WS-C2960-24TT-L (PowerPC405) processor with 65536K bytes of memory.\n24 FastEthernet interfaces\n2 Gigabit Ethernet interfaces\nBase ethernet MAC Address       : ${d.baseMac}\nConfiguration register is 0xF`;
    }
    ifStatus(name, admin, port) {
      if (admin) return ['administratively down', 'down'];
      const up = this.net.portUp(this.devId, port);
      return up ? ['up', 'up'] : ['down', 'down'];
    }
    showIpIntBrief() {
      const d = this.d;
      const out = [pad('Interface', 27) + pad('IP-Address', 16) + 'OK? Method Status                Protocol'];
      const row = (n, ip, st) => pad(n, 27) + pad(ip || 'unassigned', 16) + 'YES ' + pad(ip ? 'manual' : 'unset', 7) + pad(st[0], 22) + st[1];
      if (d.type === 'switch') {
        for (const p of d.portOrder) out.push(row(p, '', this.ifStatus(p, d.ports[p].shutdown, p)));
        for (const v of Object.keys(d.svi).sort((a, b) => a - b)) {
          const S = d.svi[v]; const i = this.net.ifaceByKey(d, 'Vlan' + v);
          out.push(row('Vlan' + v, S.ip, S.shutdown ? ['administratively down', 'down'] : i.up ? ['up', 'up'] : ['up', 'down']));
        }
      } else {
        for (const p of d.portOrder) {
          out.push(row(p, d.ports[p].ip, this.ifStatus(p, d.ports[p].shutdown, p)));
          for (const k of Object.keys(d.subifs).filter(k => d.subifs[k].parent === p).sort((a, b) => +a.split('.')[1] - +b.split('.')[1])) {
            const S = d.subifs[k]; const st = d.ports[p].shutdown || S.shutdown ? ['administratively down', 'down'] : this.ifStatus(k, false, p);
            out.push(row(k, S.ip, st));
          }
        }
        out.push(row('Vlan1', '', ['administratively down', 'down']));
      }
      return out.join('\n');
    }
    showInterfaces() {
      const d = this.d; const out = [];
      for (const p of d.portOrder) {
        const P = d.ports[p]; const st = this.ifStatus(p, P.shutdown, p);
        out.push(`${p} is ${st[0]}, line protocol is ${st[1]}`);
        out.push(`  Hardware is ${p.startsWith('Gig') ? 'Gigabit' : 'Fast'} Ethernet, address is ${P.mac} (bia ${P.mac})`);
        if (P.desc) out.push('  Description: ' + P.desc);
        if (P.ip) out.push(`  Internet address is ${P.ip}/${maskLen(P.mask)}`);
        out.push(`  MTU 1500 bytes, BW ${p.startsWith('Gig') ? '1000000' : '100000'} Kbit, DLY 10 usec,`);
        out.push('  Encapsulation ARPA, loopback not set');
      }
      return out.join('\n');
    }
    showIntStatus() {
      const d = this.d; if (d.type !== 'switch') return this.inv();
      const out = [pad('Port', 10) + pad('Name', 19) + pad('Status', 13) + pad('Vlan', 11) + pad('Duplex', 7) + pad('Speed', 6) + 'Type'];
      for (const p of d.portOrder) {
        const P = d.ports[p]; const st = P.shutdown ? 'disabled' : this.net.portUp(d.id, p) ? 'connected' : 'notconnect';
        out.push(pad(shortIf(p), 10) + pad((P.desc || '').slice(0, 18), 19) + pad(st, 13) + pad(P.mode === 'trunk' ? 'trunk' : P.vlan, 11) + pad('auto', 7) + pad('auto', 6) + (p.startsWith('Gig') ? '10/100/1000BaseTX' : '10/100BaseTX'));
      }
      return out.join('\n');
    }
    showTrunk() {
      const d = this.d; if (d.type !== 'switch') return this.inv();
      const tr = d.portOrder.filter(p => d.ports[p].mode === 'trunk' && this.net.portUp(d.id, p));
      if (!tr.length) return '';
      const o = [pad('Port', 12) + pad('Mode', 13) + pad('Encapsulation', 15) + pad('Status', 14) + 'Native vlan'];
      for (const p of tr) o.push(pad(shortIf(p), 12) + pad('on', 13) + pad('802.1q', 15) + pad('trunking', 14) + d.ports[p].native);
      o.push('', pad('Port', 12) + 'Vlans allowed on trunk');
      for (const p of tr) o.push(pad(shortIf(p), 12) + vlanListStr(d.ports[p].allowed));
      o.push('', pad('Port', 12) + 'Vlans allowed and active in management domain');
      for (const p of tr) { const v = Object.keys(d.vlans).map(Number).filter(x => this.net.vlanAllowed(d.ports[p], x)); o.push(pad(shortIf(p), 12) + vlanListStr(v)); }
      o.push('', pad('Port', 12) + 'Vlans in spanning tree forwarding state and not pruned');
      for (const p of tr) { const v = this.net.portState(d.id, p) === 'blocked' ? [] : Object.keys(d.vlans).map(Number).filter(x => this.net.vlanAllowed(d.ports[p], x)); o.push(pad(shortIf(p), 12) + (vlanListStr(v) || 'none')); }
      return o.join('\n');
    }
    showVlan() {
      const d = this.d; if (d.type !== 'switch') return this.inv();
      const o = [pad('VLAN', 5) + pad('Name', 33) + pad('Status', 10) + 'Ports', '---- -------------------------------- --------- -------------------------------'];
      const vl = Object.keys(d.vlans).map(Number).sort((a, b) => a - b);
      for (const v of vl) {
        const ports = d.portOrder.filter(p => d.ports[p].mode !== 'trunk' && d.ports[p].vlan === v).map(shortIf);
        const lines = []; for (let i = 0; i < ports.length; i += 4) lines.push(ports.slice(i, i + 4).join(', ') + (i + 4 < ports.length ? ',' : ''));
        o.push(pad(v, 5) + pad(d.vlans[v], 33) + pad('active', 10) + (lines[0] || ''));
        for (const l of lines.slice(1)) o.push(' '.repeat(48) + l);
      }
      o.push('1002 fddi-default                     act/unsup', '1003 token-ring-default               act/unsup', '1004 fddinet-default                  act/unsup', '1005 trnet-default                    act/unsup');
      return o.join('\n');
    }
    showMac() {
      const d = this.d; if (d.type !== 'switch') return this.inv();
      const o = ['          Mac Address Table', '-------------------------------------------', '', pad('Vlan', 8) + pad('Mac Address', 18) + pad('Type', 12) + 'Ports', pad('----', 8) + pad('-----------', 18) + pad('--------', 12) + '-----'];
      const rows = Object.entries(d._mac || {}).map(([k, p]) => { const [v, m] = k.split('|'); return [+v, m, p]; }).sort((a, b) => a[0] - b[0]);
      for (const [v, m, p] of rows) o.push(lpad(v, 4) + '    ' + pad(m, 18) + pad('DYNAMIC', 12) + shortIf(p));
      return o.join('\n');
    }
    showArp() {
      const d = this.d;
      const o = [pad('Protocol', 10) + pad('Address', 17) + pad('Age (min)', 11) + pad('Hardware Addr', 16) + pad('Type', 7) + 'Interface'];
      for (const i of this.net.l3Ifaces(d)) if (i.ip && i.up) o.push(pad('Internet', 10) + pad(i.ip, 17) + pad('-', 11) + pad(i.mac, 16) + pad('ARPA', 7) + i.key);
      for (const [ip, e] of Object.entries(d._arp || {})) o.push(pad('Internet', 10) + pad(ip, 17) + pad('0', 11) + pad(e.mac, 16) + pad('ARPA', 7) + e.iface);
      return o.join('\n');
    }
    showIpRoute() {
      const d = this.d; if (d.type !== 'router') { return d.defaultGw ? 'Default gateway is ' + d.defaultGw : 'Default gateway is not set'; }
      const tbl = this.net.routeTable(d);
      const o = ['Codes: L - local, C - connected, S - static, R - RIP, M - mobile, B - BGP', '       D - EIGRP, EX - EIGRP external, O - OSPF, IA - OSPF inter area', '       N1 - OSPF NSSA external type 1, N2 - OSPF NSSA external type 2', '       E1 - OSPF external type 1, E2 - OSPF external type 2, E - EGP', '       i - IS-IS, L1 - IS-IS level-1, L2 - IS-IS level-2, ia - IS-IS inter area', '       * - candidate default, U - per-user static route, o - ODR', '       P - periodic downloaded static route', ''];
      const def = tbl.find(r => r.net === '0.0.0.0' && r.mask === '0.0.0.0');
      o.push(def ? `Gateway of last resort is ${def.nh || '0.0.0.0'} to network 0.0.0.0` : 'Gateway of last resort is not set', '');
      for (const r of tbl) {
        const pre = `${r.net}/${maskLen(r.mask)}`;
        if (r.code === 'C' || r.code === 'L' || r.direct) o.push(pad(r.code, 8) + pre + ' is directly connected, ' + r.iface);
        else if (r.code.startsWith('S')) o.push(pad(r.code, 8) + pre + ` [${r.ad}/0] via ${r.nh}`);
        else o.push(pad(r.code, 8) + pre + ` [${r.ad}/${r.metric}] via ${r.nh}, 00:00:${String(10 + (r.metric * 7) % 50).padStart(2, '0')}, ${r.iface}`);
      }
      return o.join('\n');
    }
    showDhcpBinding() {
      const d = this.d; if (d.type !== 'router') return this.inv();
      const o = [pad('IP address', 17) + pad('Client-ID/', 25) + pad('Lease expiration', 24) + 'Type', pad('', 17) + 'Hardware address'];
      for (const b of Object.values(d.dhcpBindings || {})) o.push(pad(b.ip, 17) + pad(b.mac, 25) + pad('--', 24) + 'Automatic');
      return o.join('\n');
    }
    showDhcpPool() {
      const d = this.d; if (d.type !== 'router') return this.inv();
      const o = [];
      for (const [n, p] of Object.entries(d.dhcpPools)) {
        const leased = Object.values(d.dhcpBindings || {}).filter(b => p.net && inNet(b.ip, p.net, p.mask)).length;
        o.push(`Pool ${n} :`, ' Utilization mark (high/low)    : 100 / 0', ` Subnet size (first/next)       : 0 / 0`, ` Total addresses                : ${p.mask ? Math.pow(2, 32 - maskLen(p.mask)) - 2 : 0}`, ` Leased addresses               : ${leased}`, ` Network                        : ${p.net || '-'} ${p.mask || ''}`, ` Default router                 : ${p.gw || '-'}`, ` DNS server                     : ${p.dns || '-'}`, '');
      }
      return o.join('\n');
    }
    showOspfNbr() {
      const d = this.d; if (d.type !== 'router') return this.inv();
      const o = [pad('Neighbor ID', 16) + pad('Pri', 5) + pad('State', 17) + pad('Dead Time', 12) + pad('Address', 16) + 'Interface'];
      for (const n of d._ospfNbrs || []) o.push(pad(n.rid, 16) + pad(n.pri, 5) + pad('FULL/DR', 17) + pad('00:00:35', 12) + pad(n.addr, 16) + n.iface);
      return o.join('\n');
    }
    showProtocols() {
      const d = this.d; if (d.type !== 'router') return this.inv();
      const o = [];
      if (d.ospf) {
        o.push(`Routing Protocol is "ospf ${d.ospf.pid}"`, `  Router ID ${this.net.routerId(d)}`, '  Routing for Networks:');
        for (const n of d.ospf.networks) o.push(`    ${n.net} ${n.wild} area ${n.area}`);
        if ((d.ospf.passive || []).length) { o.push('  Passive Interface(s):'); for (const p of d.ospf.passive) o.push('    ' + p); }
        o.push('  Routing Information Sources:');
        for (const n of d._ospfNbrs || []) o.push(`    ${pad(n.rid, 16)}110`);
        o.push('  Distance: (default is 110)', '');
      }
      if (d.rip) {
        o.push('Routing Protocol is "rip"', '  Sending updates every 30 seconds', `  Default version control: send version ${d.rip.version || 1}, receive ${d.rip.version === 2 ? '2' : 'any'} version`, `  Automatic network summarization is ${d.rip.noAuto ? 'not ' : ''}in effect`, '  Routing for Networks:');
        for (const n of d.rip.networks) o.push('    ' + n.net);
        o.push('  Routing Information Sources:');
        for (const n of d._ripNbrs || []) o.push(`    ${pad(n.addr, 16)}120`);
        o.push('  Distance: (default is 120)');
      }
      return o.join('\n');
    }
    showStp() {
      const d = this.d; if (d.type !== 'switch') return this.inv();
      const info = this.net._stpInfo[d.id] || {}; const root = this.net.devices[info.root] || d;
      const o = [];
      for (const v of Object.keys(d.vlans).map(Number).sort((a, b) => a - b)) {
        const ports = d.portOrder.filter(p => this.net.portUp(d.id, p) && this.net.portInVlan(d, p, v));
        if (!ports.length) continue;
        o.push('VLAN' + String(v).padStart(4, '0'), '  Spanning tree enabled protocol ieee', `  Root ID    Priority    ${root.stpPriority + v}`, `             Address     ${root.baseMac}`);
        if (info.isRoot) o.push('             This bridge is the root');
        else o.push(`             Cost        ${info.rootCost}`, `             Port        ${(d.portOrder.indexOf(info.rootPort) + 1)}(${info.rootPort})`);
        o.push('             Hello Time  2 sec  Max Age 20 sec  Forward Delay 15 sec', '', `  Bridge ID  Priority    ${d.stpPriority + v}  (priority ${d.stpPriority} sys-id-ext ${v})`, `             Address     ${d.baseMac}`, '', pad('Interface', 20) + pad('Role', 5) + pad('Sts', 4) + pad('Cost', 10) + pad('Prio.Nbr', 9) + 'Type', '---------------- ---- --- --------- -------- --------------------------------');
        for (const p of ports) {
          const role = (this.net._stpRole || {})[d.id + '|' + p] || 'Desg';
          o.push(pad(shortIf(p), 20) + pad(role, 5) + pad(role === 'Altn' ? 'BLK' : 'FWD', 4) + pad(p.startsWith('Gig') ? 4 : 19, 10) + pad('128.' + (d.portOrder.indexOf(p) + 1), 9) + 'P2p');
        }
        o.push('');
      }
      return o.join('\n');
    }
    showAcl() {
      const d = this.d; if (d.type !== 'router') return this.inv();
      const o = [];
      for (const [n, list] of Object.entries(d.acls || {})) {
        o.push(`${+n >= 100 ? 'Extended' : 'Standard'} IP access list ${n}`);
        list.forEach((e, i) => {
          const a = (x, w) => x === 'any' ? 'any' : (w === '0.0.0.0' ? 'host ' + x : x + ' ' + w);
          o.push(`    ${(i + 1) * 10} ${e.action} ${e.ext ? e.proto + ' ' + a(e.src, e.swild) + ' ' + a(e.dst, e.dwild) + (e.port ? ' eq ' + e.port : '') : a(e.src, e.swild)}${e.hits ? ` (${e.hits} match(es))` : ''}`);
        });
      }
      return o.join('\n');
    }
    showCdp() {
      const d = this.d;
      const o = ['Capability Codes: R - Router, T - Trans Bridge, B - Source Route Bridge', '                  S - Switch, H - Host, I - IGMP, r - Repeater, P - Phone', pad('Device ID', 17) + pad('Local Intrfce', 15) + pad('Holdtme', 9) + pad('Capability', 12) + pad('Platform', 10) + 'Port ID'];
      for (const p of d.portOrder) {
        if (!this.net.portUp(d.id, p)) continue;
        const peer = this.net.peerOf(d.id, p); const pd = this.net.devices[peer.dev];
        if (pd.type !== 'router' && pd.type !== 'switch') continue;
        o.push(pad(pd.name, 17) + pad(shortIf(p), 15) + pad('160', 9) + pad(pd.type === 'router' ? 'R' : 'S', 12) + pad(pd.type === 'router' ? 'C2900' : '2960', 10) + shortIf(peer.port));
      }
      return o.join('\n');
    }

    // ---------------------------------------------------- running-config
    runningConfig() {
      const d = this.d; const o = ['Building configuration...', '', 'Current configuration : 1024 bytes', '!', 'version 15.1', 'no service timestamps log datetime msec', 'no service timestamps debug datetime msec'];
      const misc = d.misc || [];
      o.push(misc.includes('service password-encryption') ? 'service password-encryption' : 'no service password-encryption', '!', 'hostname ' + d.name, '!');
      if (d.secret) o.push('enable secret 5 $1$mERr$' + btoa(d.secret).replace(/=/g, '').slice(0, 22), '!');
      if (misc.includes('no ip domain-lookup')) o.push('no ip domain-lookup');
      if (d.domain) o.push('ip domain-name ' + d.domain);
      for (const [u, p] of Object.entries(d.users || {})) o.push(`username ${u} secret 5 $1$mERr$${btoa(p).replace(/=/g, '').slice(0, 10)}`);
      if (d.type === 'router') {
        if (d.ipv6Routing) o.push('ipv6 unicast-routing', '!');
        for (const [a, b] of d.dhcpExcluded) o.push('ip dhcp excluded-address ' + a + (b !== a ? ' ' + b : ''));
        o.push('!');
        for (const [n, p] of Object.entries(d.dhcpPools)) {
          o.push('ip dhcp pool ' + n); if (p.net) o.push(` network ${p.net} ${p.mask}`); if (p.gw) o.push(' default-router ' + p.gw); if (p.dns) o.push(' dns-server ' + p.dns); if (p.domain) o.push(' domain-name ' + p.domain); o.push('!');
        }
        for (const [n, p] of Object.entries(d.dhcp6Pools || {})) {
          o.push('ipv6 dhcp pool ' + n); if (p.prefix) o.push(` address prefix ${p.prefix}/${p.plen}`); if (p.dns) o.push(' dns-server ' + p.dns); if (p.domain) o.push(' domain-name ' + p.domain); o.push('!');
        }
      }
      if (d.ssh) o.push('ip ssh version 2', '!');
      if(d.cdp===false)o.push('no cdp run');if(d.lldp===true)o.push('lldp run');
      if(d.nat){for(const x of d.nat.statics)o.push('ip nat inside source static '+x.local+' '+x.global);for(const [name,p]of Object.entries(d.nat.pools))o.push('ip nat pool '+name+' '+p.start+' '+p.end+' netmask '+p.mask);for(const x of d.nat.rules)o.push('ip nat inside source list '+x.acl+' '+(x.interface?'interface '+x.interface:'pool '+x.pool)+(x.overload?' overload':''));}
      if (d.type === 'switch') o.push(`spanning-tree mode pvst`, ...(d.stpPriority !== 32768 ? [`spanning-tree vlan 1-1005 priority ${d.stpPriority}`] : []), '!');
      for (const p of d.portOrder) {
        const P = d.ports[p];
        o.push('interface ' + p);
        if (P.desc) o.push(' description ' + P.desc);
        if(P.natRole)o.push(' ip nat '+P.natRole);
        if(P.cdpEnable===false)o.push(' no cdp enable');
        if(P.lldpTransmit===false)o.push(' no lldp transmit');
        if(P.lldpReceive===false)o.push(' no lldp receive');
        if (d.type === 'switch') {
          if (P.mode === 'trunk') {
            if (P.native !== 1) o.push(' switchport trunk native vlan ' + P.native);
            if (P.allowed !== 'all') o.push(' switchport trunk allowed vlan ' + vlanListStr(P.allowed));
            o.push(' switchport mode trunk');
          } else {
            if (P.vlan !== 1) o.push(' switchport access vlan ' + P.vlan);
            if (P.vlan !== 1 || P.modeSet) o.push(' switchport mode access');
          }
          if (P.portSecurity?.enabled) {o.push(' switchport port-security', ' switchport port-security maximum '+(P.portSecurity.maximum||1), ' switchport port-security violation '+(P.portSecurity.violation||'shutdown'));if(P.portSecurity.sticky)o.push(' switchport port-security mac-address sticky');}
          if (P.portfast) o.push(' spanning-tree portfast');
        } else {
          o.push(P.ip ? ` ip address ${P.ip} ${P.mask}` : ' no ip address');
          if (P.helper) o.push(' ip helper-address ' + P.helper);
          if (P.aclIn) o.push(` ip access-group ${P.aclIn} in`);
          if (P.aclOut) o.push(` ip access-group ${P.aclOut} out`);
          if (P.ospfCost && P.ospfCost !== 1) o.push(' ip ospf cost ' + P.ospfCost);
          if (P.ip6 || P.ip6dhcp || P.dhcp6server || P.relay6 || P.ndOther || P.ndManaged) o.push(' ipv6 enable');
          // Distinction config / état appris : sur une interface DHCPv6, on n'émet QUE l'intention
          // « ipv6 address dhcp », jamais l'adresse réellement obtenue (état dynamique).
          if (P.ip6dhcp) o.push(' ipv6 address dhcp');
          else if (P.ip6) o.push(` ipv6 address ${P.ip6}/${P.plen6}`);
          if (P.ndManaged) o.push(' ipv6 nd managed-config-flag');
          if (P.ndOther) o.push(' ipv6 nd other-config-flag');
          if (P.dhcp6server) o.push(' ipv6 dhcp server ' + P.dhcp6server);
          if (P.relay6) o.push(' ipv6 dhcp relay destination ' + P.relay6);
          if(P.media==='serial')o.push(' clock rate '+(P.clockRate||0));else o.push(' duplex auto', ' speed auto');
        }
        if (P.shutdown) o.push(' shutdown');
        o.push('!');
        if (d.type === 'router') {
          for (const k of Object.keys(d.subifs).filter(k => d.subifs[k].parent === p)) {
            const S = d.subifs[k];
            o.push('interface ' + k);
            if (S.vlan) o.push(` encapsulation dot1Q ${S.vlan}${S.native ? ' native' : ''}`);
            o.push(S.ip ? ` ip address ${S.ip} ${S.mask}` : ' no ip address');
            if (S.ip6 || S.ip6dhcp || S.dhcp6server || S.relay6) o.push(' ipv6 enable');
            if (S.ip6dhcp) o.push(' ipv6 address dhcp');
            else if (S.ip6) o.push(` ipv6 address ${S.ip6}/${S.plen6}`);
            if (S.dhcp6server) o.push(' ipv6 dhcp server ' + S.dhcp6server);
            if (S.relay6) o.push(' ipv6 dhcp relay destination ' + S.relay6);
            if (S.helper) o.push(' ip helper-address ' + S.helper);
            if(S.natRole)o.push(' ip nat '+S.natRole);
            if (S.aclIn) o.push(` ip access-group ${S.aclIn} in`);
            if (S.shutdown) o.push(' shutdown');
            o.push('!');
          }
        }
      }
      if (d.type === 'switch') {
        for (const v of Object.keys(d.svi).sort((a, b) => a - b)) {
          const S = d.svi[v]; o.push('interface Vlan' + v, S.ip ? ` ip address ${S.ip} ${S.mask}` : ' no ip address'); if (S.shutdown) o.push(' shutdown'); o.push('!');
        }
        if (d.defaultGw) o.push('ip default-gateway ' + d.defaultGw, '!');
      } else {
        if (d.ospf) { o.push('router ospf ' + d.ospf.pid); if (d.ospf.rid) o.push(' router-id ' + d.ospf.rid); for (const p of d.ospf.passive || []) o.push(' passive-interface ' + p); for (const n of d.ospf.networks) o.push(` network ${n.net} ${n.wild} area ${n.area}`); if (d.ospf.defaultOriginate) o.push(' default-information originate'); o.push('!'); }
        if (d.rip) { o.push('router rip'); if (d.rip.version === 2) o.push(' version 2'); for (const p of d.rip.passive || []) o.push(' passive-interface ' + p); for (const n of d.rip.networks) o.push(' network ' + n.net); if (d.rip.defaultOriginate) o.push(' default-information originate'); if (d.rip.noAuto) o.push(' no auto-summary'); o.push('!'); }
        o.push('ip classless');
        for (const r of d.routes) o.push(`ip route ${r.net} ${r.mask} ${r.nh || r.ifname}${r.ad && r.ad !== 1 ? ' ' + r.ad : ''}`);
        for (const r6 of (d.routes6 || [])) o.push(`ipv6 route ${r6.prefix}/${r6.plen} ${r6.nh || r6.ifname}`); // routes v6 STATIQUES (config) ; les routes apprises (_dyn6) ne sont pas émises
        o.push('!');
        for (const [n, list] of Object.entries(d.acls || {})) for (const e of list) {
          const a = (x, w) => x === 'any' ? 'any' : (w === '0.0.0.0' ? 'host ' + x : x + ' ' + w);
          o.push(`access-list ${n} ${e.action} ${e.ext ? e.proto + ' ' + a(e.src, e.swild) + ' ' + a(e.dst, e.dwild) + (e.port ? ' eq ' + e.port : '') : a(e.src, e.swild)}`);
        }
        o.push('!');
      }
      if (d.banner) o.push('banner motd ^C' + d.banner + '^C', '!');
      const L = d.lines || {};
      o.push('line con 0'); if (L.con) { if (L.con.password) o.push(' password ' + L.con.password); if (L.con.login) o.push(L.con.login === 'local' ? ' login local' : ' login'); }
      o.push('!', 'line vty 0 4'); if (L.vty) { if (L.vty.password) o.push(' password ' + L.vty.password); if (L.vty.login) o.push(L.vty.login === 'local' ? ' login local' : ' login'); if (L.vty.transport) o.push(' transport input ' + L.vty.transport); } else o.push(' login');
      o.push('!', 'end');
      return o.join('\n');
    }
  }

  const btoa = G.btoa || (s => Buffer.from(s).toString('base64'));
  const API = { CiscoCLI, normIf };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.CiscoCLI = CiscoCLI;
})(typeof window !== 'undefined' ? window : globalThis);
