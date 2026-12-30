/* NETLAB 3: simulated media, defensive controls, audit and event journal. */
(function(G){
'use strict';
const {NL}=G,P=NL.Net.prototype;
const CABLES={auto:'Automatique',straight:'Cuivre droit',cross:'Cuivre croisé','fiber-mm':'Fibre multimode','fiber-sm':'Fibre monomode','serial-dce':'Série DCE','serial-dte':'Série DTE',console:'Console'};
const PROFILES={gigabit:{type:'switch',name:'Switch L2 · 26 Gigabit RJ45',extra:[]},wan:{type:'router',name:'Routeur WAN modulaire',extra:['Serial0/0/0','Serial0/0/1']},sfp:{type:'switch',name:'Switch L2 · 24 RJ45 + 2 SFP',extra:[]}};
const media=p=>p.media||'copper',allPorts=d=>Object.keys(d.ports);
const mac=()=>Array.from({length:3},()=>Math.floor(Math.random()*65536).toString(16).padStart(4,'0')).join('.');
function upgrade(d,profile){
 if(profile&&PROFILES[profile]?.type===d.type){d.profile=profile;d.modelLabel=PROFILES[profile].name;
  if(profile==='gigabit')for(const old of d.portOrder.slice()){if(old.startsWith('Fast')){const name='GigabitEthernet1/0/'+old.split('/').pop();d.ports[name]={...d.ports[old],name,media:'copper'};delete d.ports[old];d.portOrder[d.portOrder.indexOf(old)]=name;}}
  if(profile==='wan')for(const name of PROFILES.wan.extra)if(!d.ports[name]){d.portOrder.push(name);d.ports[name]={name,mac:mac(),link:null,shutdown:true,desc:'',ip:'',mask:'',helper:'',ospfCost:1,media:'serial',clockRate:64000};}
  if(profile==='sfp')for(const name of d.portOrder.filter(n=>n.startsWith('Gigabit')))Object.assign(d.ports[name],{media:'fiber',optic:'multimode'});
 }
 for(const name of d.portOrder)d.ports[name].media=d.ports[name].media||(name.startsWith('Serial')?'serial':'copper');
 const network=!NL.isHost(d.type),name=network?'Console0':'USBConsole';
 if(!d.ports[name])d.ports[name]={name,mac:'',link:null,shutdown:false,media:network?'console-device':'console-host'};
 d.consolePorts=[name];
}
function compatible(A,ap,B,bp,c){
 const a=media(A.ports[ap]),b=media(B.ports[bp]);
 if(c==='console')return (a==='console-host'&&b==='console-device')||(b==='console-host'&&a==='console-device');
 if(c.startsWith('fiber-'))return a==='fiber'&&b==='fiber';
 if(c.startsWith('serial-'))return a==='serial'&&b==='serial';
 return (c==='straight'||c==='cross')&&a==='copper'&&b==='copper';
}
function chooseCable(A,ap,B,bp,net){const a=media(A.ports[ap]),b=media(B.ports[bp]);if(a.startsWith('console')||b.startsWith('console'))return 'console';if(a==='fiber'&&b==='fiber')return A.ports[ap].optic==='singlemode'?'fiber-sm':'fiber-mm';if(a==='serial'&&b==='serial')return 'serial-dce';return net.correctCable(A.type,B.type);}
P.event=function(level,category,device,message,details={}){this.securityLog=this.securityLog||[];this.securityLog.push({id:NL.uid('event'),time:new Date().toISOString(),level,category,device:device?.id||device||'',name:device?.name||'',message,details});if(this.securityLog.length>800)this.securityLog.splice(0,this.securityLog.length-800);};
const add=P.addDevice;P.addDevice=function(type,x,y,name,profile){const d=add.call(this,type,x,y,name);upgrade(d,profile);this.event('info','inventory',d,'Équipement ajouté');return d;};
const remove=P.removeDevice;P.removeDevice=function(id){const d=this.devices[id];if(d)for(const p of d.consolePorts||[])if(d.ports[p].link)this.disconnect(d.ports[p].link);remove.call(this,id);this.event('info','inventory',d,'Équipement supprimé');};
const connect=P.connect;P.connect=function(ai,ap,bi,bp,c){const A=this.devices[ai],B=this.devices[bi];if(!A?.ports[ap]||!B?.ports[bp])return null;if(!c||c==='auto')c=chooseCable(A,ap,B,bp,this);if(!compatible(A,ap,B,bp,c))return null;const l=connect.call(this,ai,ap,bi,bp,c);if(l)this.event('info','link',A,'Câble raccordé',{peer:B.name,cable:c,port:ap});return l;};
const disconnect=P.disconnect;P.disconnect=function(id,norecompute){const l=this.links[id];disconnect.call(this,id,norecompute);if(l)this.event('info','link',l.a.dev,'Câble débranché',{cable:l.cable});};
P.cableOK=function(l){const A=this.devices[l.a.dev],B=this.devices[l.b.dev];if(!A||!B||!A.ports[l.a.port]||!B.ports[l.b.port]||!compatible(A,l.a.port,B,l.b.port,l.cable))return false;if(l.cable==='console'||l.cable.startsWith('serial-'))return true;if(l.cable.startsWith('fiber-')){const mode=l.cable==='fiber-mm'?'multimode':'singlemode';return (A.ports[l.a.port].optic||'multimode')===mode&&(B.ports[l.b.port].optic||'multimode')===mode;}return l.cable===this.correctCable(A.type,B.type);};
const linkUp=P.linkUp;P.linkUp=function(l){if(!l||l.cable==='console')return false;if(!linkUp.call(this,l))return false;const a=this.devices[l.a.dev].ports[l.a.port],b=this.devices[l.b.dev].ports[l.b.port];if(a.errDisabled||b.errDisabled)return false;if(l.cable.startsWith('serial-')){const end=l.cable==='serial-dce'?l.a:l.b;return +this.devices[end.dev].ports[end.port].clockRate>0;}return true;};
const portState=P.portState;P.portState=function(id,p){const l=this.linkOf(id,p);if(l?.cable==='console')return this.cableOK(l)&&this.devices[l.a.dev].powered!==false&&this.devices[l.b.dev].powered!==false?'up':'down';return portState.call(this,id,p);};
const recompute=P.recompute;P.recompute=function(){if(this._building)return;const r=recompute.call(this);const next={};for(const d of Object.values(this.devices))for(const p of allPorts(d)){const key=d.id+'|'+p,state=this.portState(d.id,p);next[key]=state;if(this._lastPortStates&&this._lastPortStates[key]!==undefined&&this._lastPortStates[key]!==state)this.event(state==='down'?'warning':'info','link',d,p+' → '+state,{port:p,state});}this._lastPortStates=next;return r;};
const save=P.toJSON;P.toJSON=function(){const data=save.call(this);data.version=3;if(Array.isArray(this.notes))data.notes=this.notes;data.securityLog=this.securityLog||[];return data;};
const load=P.load;P.load=function(obj){this._lastPortStates=null;this._returnFlows=[];this.securityLog=Array.isArray(obj.securityLog)?obj.securityLog.slice(-800):[];load.call(this,obj);for(const d of Object.values(this.devices))upgrade(d);this.recompute();};
const tcpOpen=P.tcpOpen;P.tcpOpen=function(d,port){if(d.powered===false)return false;if(d.management?.disabledPorts?.includes(+port))return false;if(!NL.isHost(d.type)){const t=d.lines?.vty?.transport;if(t&&t!=='all'&&((port===23&&!t.includes('telnet'))||(port===22&&!t.includes('ssh'))))return false;}return tcpOpen.call(this,d,port);};
// Ordered endpoint ingress rules. Return traffic is correlated with requests emitted by that device.
function cidr(s){if(s==='any')return true;const [ip,n,...rest]=String(s).split('/');return !rest.length&&NL.validIP(ip)&&(n===undefined||(/^\d+$/.test(n)&&+n>=0&&+n<=32));}
function inSource(ip,source){if(source==='any')return true;const [base,bits]=source.split('/');return NL.inNet(ip,base,NL.len2mask(bits===undefined?32:+bits));}
function validRule(r){return ['allow','deny'].includes(r.action)&&['any','tcp','udp','icmp'].includes(r.proto)&&cidr(r.source)&&((r.proto!=='tcp'&&r.proto!=='udp')||r.port==='any'||(Number.isInteger(+r.port)&&+r.port>=1&&+r.port<=65535));}
const token=p=>p.proto==='icmp'?p.icmp?.id:p.data?.id??p.data?.xid;
const send=P.ipSend;P.ipSend=function(d,p,k){const ret=send.call(this,d,p,k);const outbound=this.l3Ifaces(d).some(i=>i.ip===p.src)||p.src==='0.0.0.0';if(outbound&&token(p)!==undefined){const now=Date.now();this._returnFlows=(this._returnFlows||[]).filter(f=>f.until>now).slice(-399);this._returnFlows.push({device:d.id,peer:p.dst,proto:p.proto,local:p.sport,remote:p.dport,token:token(p),until:now+60000});}return ret;};
P.firewallPermit=function(d,p){const f=d.firewall;if(!f?.enabled)return true;const now=Date.now();const reply=(p.proto==='icmp'&&p.icmp?.type!=='echo')||(p.proto==='tcp'&&['SYN-ACK','RST'].includes(p.data?.op))||(p.proto==='udp'&&['answer','offer','ack'].includes(p.data?.op));if(reply&&(this._returnFlows||[]).some(x=>x.until>now&&x.device===d.id&&x.proto===p.proto&&x.token===token(p)&&(x.peer===p.src||x.peer==='255.255.255.255')&&(p.proto==='icmp'||(x.local===p.dport&&x.remote===p.sport))))return true;
 const rule=(f.rules||[]).find(r=>validRule(r)&&(r.proto==='any'||r.proto===p.proto)&&inSource(p.src,r.source)&&((r.proto!=='tcp'&&r.proto!=='udp')||r.port==='any'||+r.port===p.dport));const allowed=rule?rule.action==='allow':f.defaultAction==='allow';if(rule)rule.hits=(rule.hits||0)+1;if(!allowed)this.event('warning','firewall',d,'Flux entrant bloqué',{source:p.src,destination:p.dst,proto:p.proto,port:p.dport||'',rule:rule?.label||'Politique par défaut'});return allowed;
};
const local=P.local;P.local=function(d,i,p){if(!this.firewallPermit(d,p))return;return local.call(this,d,i,p);};
// Access-port MAC limit and untrusted DHCP server filtering.
const swReceive=P.swReceive;P.swReceive=function(sw,p,frame){const P=sw.ports[p];if(this.portState(sw.id,p)!=='up')return;
 if(sw.dhcpGuard&&frame.type==='ip'&&frame.payload?.proto==='udp'&&frame.payload?.sport===67&&!P.dhcpTrusted){this.event('warning','dhcp-guard',sw,'Réponse DHCP rejetée sur un port non approuvé',{port:p,source:frame.src});return;}
 if(P.portSecurity?.enabled&&P.mode==='access'&&frame.src!==NL.BCAST){const cfg=P.portSecurity,key=cfg.sticky?'secureMacs':'_secureMacs';P[key]=P[key]||[];if(!P[key].includes(frame.src)){if(P[key].length>=Math.max(1,cfg.maximum||1)){cfg.violations=(cfg.violations||0)+1;this.event('warning','port-security',sw,'MAC non autorisée rejetée',{port:p,mac:frame.src,mode:cfg.violation||'shutdown'});if((cfg.violation||'shutdown')==='shutdown'){P.errDisabled=true;this.recompute();}return;}P[key].push(frame.src);}}
 return swReceive.call(this,sw,p,frame);
};
function addresses(net,d){if(NL.isHost(d.type))return d.ip?[{port:d.portOrder[0],ip:d.ip,mask:d.mask}]:[];return [...Object.entries(d.ports),...Object.entries(d.subifs||{}),...Object.entries(d.svi||{}).map(([v,p])=>['Vlan'+v,p])].filter(([,p])=>p.ip).map(([port,p])=>({port,ip:p.ip,mask:p.mask}));}
function audit(net){const findings=[],seen=new Map();const add=(d,level,code,title,fix)=>findings.push({device:d.id,name:d.name,level,code,title,fix});for(const d of Object.values(net.devices)){
 for(const a of addresses(net,d)){if(seen.has(a.ip))add(d,'high','DUPLICATE_IP','Adresse IPv4 dupliquée : '+a.ip,'Vérifier le plan d’adressage ; également configurée sur '+seen.get(a.ip));else seen.set(a.ip,d.name);if(!NL.validMask(a.mask))add(d,'high','BAD_MASK','Masque IPv4 invalide','Corriger le masque de '+a.port);}
 if(d.os?.installed&&!d.ip)add(d,'medium','NO_IP','Aucune adresse IPv4','Configurer une IP ou un bail DHCP.');
 if(d.ip&&d.gw&&(!NL.validIP(d.gw)||!NL.inNet(d.gw,d.ip,d.mask)))add(d,'high','BAD_GATEWAY','Passerelle hors du sous-réseau','Corriger la passerelle dans Configuration IP.');
 if(d.os?.installed&&['','admin','root','P@ssw0rd','Pa$$w0rd'].includes(d.os.pass||''))add(d,'high','DEMO_PASSWORD','Compte avec mot de passe vide ou de démonstration','Utiliser un mot de passe de laboratoire personnalisé ; aucun mot de passe réel.');
 if(net.tcpOpen(d,23))add(d,'high','TELNET','Service Telnet autorisé','Désactiver Telnet et préparer SSH ou une connexion console.');
 if((d.os?.installed||!NL.isHost(d.type))&&!d.firewall?.enabled)add(d,'medium','NO_FIREWALL','Filtrage entrant local désactivé','Définir les flux nécessaires puis activer une politique restrictive.');
 if(d.firewall?.enabled&&(d.firewall.defaultAction==='allow'||d.firewall.rules.some(r=>r.action==='allow'&&r.proto==='any'&&r.source==='any')))add(d,'medium','BROAD_RULE','Politique de filtrage très ouverte','Réduire les autorisations aux sources et services nécessaires.');
 if(net.tcpOpen(d,3389)||net.tcpOpen(d,3306))add(d,'medium','SENSITIVE_SERVICE','RDP ou base de données en écoute','Vérifier l’accessibilité depuis les zones utilisateurs et limiter les sources.');
 if(d.type==='switch'){const unused=d.portOrder.filter(p=>!d.ports[p].link&&!d.ports[p].shutdown);if(unused.length)add(d,'low','UNUSED_PORTS',unused.length+' ports libres administrativement actifs','Désactiver les ports inutilisés.');const trunks=d.portOrder.filter(p=>d.ports[p].mode==='trunk'&&d.ports[p].allowed==='all');if(trunks.length)add(d,'medium','ALL_VLANS','Trunk autorisant tous les VLAN','Limiter la liste de VLAN aux besoins.');}
 for(const [p,cfg] of Object.entries(d.ports))if(cfg.errDisabled)add(d,'high','ERR_DISABLED',p+' : désactivé par port-security','Vérifier l’équipement branché puis réarmer le port.');
 }
 return findings.sort((a,b)=>['high','medium','low'].indexOf(a.level)-['high','medium','low'].indexOf(b.level));}
function validateLab(obj){if(!obj||typeof obj!=='object'||!obj.devices||!obj.links||Array.isArray(obj.devices)||Array.isArray(obj.links))throw Error('Fichier NETLAB invalide.');for(const [id,d]of Object.entries(obj.devices)){if(!d||d.id!==id||!NL.TYPES[d.type]||!d.ports||!Array.isArray(d.portOrder)||!Number.isFinite(d.x)||!Number.isFinite(d.y))throw Error('Équipement invalide : '+id);if(NL.isHost(d.type)&&(!d.os||!G.NLOS.OS[d.os.id]))throw Error('Système inconnu : '+id);for(const p of d.portOrder)if(!d.ports[p])throw Error('Port absent : '+p);if(d.firewall&&(!Array.isArray(d.firewall.rules)||d.firewall.rules.some(r=>!validRule(r))))throw Error('Règles de pare-feu invalides.');}
 for(const [id,l]of Object.entries(obj.links)){if(!l||l.id!==id||!CABLES[l.cable]||l.cable==='auto')throw Error('Câble inconnu');for(const e of [l.a,l.b]){const d=obj.devices[e?.dev];if(!d?.ports[e?.port]||d.ports[e.port].link!==id)throw Error('Liaison incohérente.');}}
 return true;}
G.NLA={CABLES,PROFILES,media,allPorts,compatible,chooseCable,validRule,cidr,audit,addresses,validateLab,upgrade};
})(window);
