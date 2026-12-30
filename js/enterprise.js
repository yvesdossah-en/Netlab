/* Repeatable enterprise topologies. All traffic stays inside NETLAB. */
(function(G){
'use strict';const {NL,NLOS,NLA}=G;
const rule=(label,proto,source,port='any',action='allow')=>({id:NL.uid('rule'),label,proto,source,port,action,hits:0});
function build(kind='small',count=8){
 if(!['small','medium','large'].includes(kind))throw Error('Modèle inconnu');if(!Number.isInteger(count)||count<1||count>250)throw Error('Choisir entre 1 et 250 postes pour le générateur.');
 if(kind==='small'&&count>120)throw Error('Le modèle petite entreprise accepte 120 postes maximum.');
 const net=new NL.Net();net.notes=[];net._building=true;const sites=kind==='large'?3:1,zones=kind==='small'?[10]:[10,20,30],routers=[],servers=[],clients=[];
 const totalSegments=sites*zones.length;let allocated=0;
 function host(type,os,name,x,y,site,zone,role){const d=net.addDevice(type,x,y,name);d.os={id:os,installed:false};NLOS.quickInstall(net,d,os);d.name=name;d.asset={site:'Site '+site,zone:zone===10?'Administration':zone===20?'Utilisateurs':'DMZ',role,criticality:type==='server'?'haute':'normale'};return d;}
 for(let site=1;site<=sites;site++){
  const baseX=(site-1)*1800,r=net.addDevice('router',baseX+500,-180,'R-SITE-'+site,'wan');r.asset={site:'Site '+site,zone:'Interconnexion',role:'Routeur de site',criticality:'haute'};r.management={disabledPorts:[23]};r.ssh=true;r.lines={vty:{login:'local',transport:'ssh'}};r.users={netadmin:'P@ssw0rd'};routers.push(r);
  for(let zi=0;zi<zones.length;zi++){
   const zone=zones[zi],prefix='10.'+site+'.'+zone+'.',x=baseX+zi*550,adminSource='10.'+site+'.10.0/24',segIndex=(site-1)*zones.length+zi;
   const segmentCount=Math.floor(count/totalSegments)+(segIndex<count%totalSegments?1:0);
   function swBlock(block){const sw=net.addDevice('switch',x+170,block*650,'SW-'+site+'-'+zone+'-'+(block+1),'sfp');sw.asset={site:'Site '+site,zone:'VLAN '+zone,role:'Accès',criticality:'haute'};sw.vlans[zone]=zone===10?'ADMIN':zone===20?'USERS':'DMZ';sw.management={disabledPorts:[23]};sw.dhcpGuard=true;for(const p of sw.portOrder){sw.ports[p].vlan=zone;sw.ports[p].native=zone;if(sw.ports[p].media==='fiber'){sw.ports[p].mode='trunk';sw.ports[p].allowed=[zone];sw.ports[p].dhcpTrusted=true;}}return sw;}
   let sw=swBlock(0);const firstSW=sw;const rp=r.portOrder[zi];Object.assign(r.ports[rp],{ip:prefix+'1',mask:'255.255.255.0',shutdown:false});net.connect(r.id,rp,sw.id,'FastEthernet0/24','auto');sw.ports['FastEthernet0/24'].dhcpTrusted=true;
   const srv=host('server',zone===30?'ubuntusrv':'winsrv2025','SRV-'+site+'-'+zone,x-10,150,site,zone,zone===30?'Web / DNS':'DNS / DHCP');Object.assign(srv,{ip:prefix+'10',mask:'255.255.255.0',gw:prefix+'1',dns:prefix+'10',ipMode:'static'});Object.assign(srv.services.dns,{installed:true,on:true,records:[]});Object.assign(srv.services.dhcp,{installed:true,on:zone!==30,pools:[{name:'VLAN-'+zone,gw:prefix+'1',dns:prefix+'10',start:prefix+'100',mask:'255.255.255.0',max:150}]});srv.apps.web={running:true,kind:zone===30?'apache':'iis'};if(zone===30)srv.apps.ssh={running:true};srv.firewall={enabled:true,defaultAction:'deny',rules:[rule('Diagnostic','icmp','any'),rule('DNS UDP','udp','any',53),rule('DNS TCP','tcp','any',53),rule('DHCP','udp','any',67),rule('Web','tcp','any',80),rule('HTTPS simulé','tcp','any',443),rule('SSH administration','tcp',adminSource,22),rule('RDP administration','tcp',adminSource,3389)]};net.connect(srv.id,srv.portOrder[0],sw.id,'FastEthernet0/1','auto');sw.ports['FastEthernet0/1'].dhcpTrusted=true;servers.push(srv);
   for(let j=0;j<segmentCount;j++){
    const block=Math.floor(j/20),idx=j%20;if(j&&idx===0){const next=swBlock(block);net.connect(sw.id,'GigabitEthernet0/1',next.id,'GigabitEthernet0/2','fiber-mm');sw=next;}
    const d=host('pc',j%5===4?'ubuntu':'win11','PC-'+site+'-'+zone+'-'+String(j+1).padStart(2,'0'),x+(idx%4)*120,250+Math.floor(idx/4)*75+block*650,site,zone,'Poste');Object.assign(d,{ip:prefix+(100+j),mask:'255.255.255.0',gw:prefix+'1',dns:prefix+'10',ipMode:zone===20?'dhcp':'static'});const port='FastEthernet0/'+(idx+2);net.connect(d.id,d.portOrder[0],sw.id,port,'auto');sw.ports[port].portSecurity={enabled:true,maximum:1,sticky:true,violation:'shutdown'};clients.push(d);allocated++;
   }
   net.notes.push({id:NL.uid('note'),x:x-50,y:-90,text:'SITE '+site+' · VLAN '+zone+'\n'+prefix+'0/24 · '+segmentCount+' postes'});
  }
 }
 if(sites>1){for(let i=0;i<sites;i++){const a=routers[i],b=routers[(i+1)%sites],sub='172.16.'+(i+1)+'.';Object.assign(a.ports['Serial0/0/0'],{ip:sub+'1',mask:'255.255.255.252',shutdown:false,clockRate:64000});Object.assign(b.ports['Serial0/0/1'],{ip:sub+'2',mask:'255.255.255.252',shutdown:false});net.connect(a.id,'Serial0/0/0',b.id,'Serial0/0/1','serial-dce');}
  routers.forEach((r,i)=>r.ospf={pid:1,rid:'1.1.1.'+(i+1),networks:[{net:'10.0.0.0',wild:'0.255.255.255',area:0},{net:'172.16.0.0',wild:'0.0.255.255',area:0}],passive:r.portOrder.filter(p=>p.startsWith('Gigabit'))});
 }
 for(const srv of servers)srv.services.dns.records=servers.map(s=>({name:s.name.toLowerCase()+'.entreprise.lab',type:'A',ip:s.ip}));
 net._building=false;net.recompute();for(const d of clients)if(d.ipMode==='dhcp')net.dhcpRenew(d.id);
 net.event('info','template','',kind+' : '+allocated+' postes, '+sites+' site(s)',{kind,count,sites,segments:totalSegments});return net.toJSON();
}
function mediaLab(){const n=new NL.Net();n.notes=[];const a=n.addDevice('switch',-220,0,'SW-SFP-A','sfp'),b=n.addDevice('switch',220,0,'SW-SFP-B','sfp');n.connect(a.id,'GigabitEthernet0/1',b.id,'GigabitEthernet0/1','fiber-mm');a.ports['GigabitEthernet0/2'].optic=b.ports['GigabitEthernet0/2'].optic='singlemode';n.connect(a.id,'GigabitEthernet0/2',b.id,'GigabitEthernet0/2','fiber-sm');
 const r1=n.addDevice('router',-220,-200,'WAN-A','wan'),r2=n.addDevice('router',220,-200,'WAN-B','wan');for(const [r,ip]of [[r1,'192.0.2.1'],[r2,'192.0.2.2']])Object.assign(r.ports['Serial0/0/0'],{ip,mask:'255.255.255.252',shutdown:false,clockRate:64000});n.connect(r1.id,'Serial0/0/0',r2.id,'Serial0/0/0','serial-dce');
 for(const [sw,r,x,ip]of [[a,r1,-220,'10.0.0.11'],[b,r2,220,'10.0.0.12']]){const pc=n.addDevice('pc',x,190,'PC-'+(x<0?'A':'B'));pc.os={id:'win11',installed:false};NLOS.quickInstall(n,pc,'win11');pc.name='PC-'+(x<0?'A':'B');Object.assign(pc,{ip,mask:'255.255.255.0'});n.connect(pc.id,pc.portOrder[0],sw.id,'FastEthernet0/1','straight');n.connect(pc.id,'USBConsole',r.id,'Console0','console');}
 n.notes.push({id:NL.uid('note'),x:-230,y:-320,text:'FIBRE / WAN / CONSOLE\nDeux fibres redondantes : un chemin bloqué par STP\nConsole série depuis le bureau des PC'});n.recompute();return n.toJSON();}
G.NLE={build,mediaLab,rule};
})(window);
