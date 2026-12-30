/* NetLab IPv4 zone firewall. Educational model, not ASA/pfSense software. */
(function(G){'use strict';
const {NL,NLA,NLV6}=G,P=NL.Net.prototype,ZONES=['WAN','LAN','DMZ'],KEY='NETLAB_FW_PAT';
const config=d=>d.fwSim;
const inCidr=(ip,c)=>c==='any'||NL.inNet(ip,c.split('/')[0],NL.len2mask(c.includes('/')?+c.split('/')[1]:32));
const validRule=r=>r&&['allow','deny'].includes(r.action)&&['any',...ZONES].includes(r.from)&&['any',...ZONES,'SELF'].includes(r.to)&&NLA.cidr(r.source)&&NLA.cidr(r.destination)&&['any','icmp','tcp','udp'].includes(r.proto)&&(r.port==='any'||(/^\d+$/.test(String(r.port))&&+r.port>=1&&+r.port<=65535));
// ---- IPv6 : CIDR, validation de règle, états ----
const inCidr6=(ip,c)=>{if(c==='any')return true;const parts=String(c).split('/');return NLV6&&NLV6.isV6(parts[0])&&NLV6.isV6(ip)&&NLV6.sameNet(ip,parts[0],parts[1]===undefined?128:+parts[1]);};
const validCidr6=c=>{if(c==='any')return true;const parts=String(c).split('/');return NLV6&&NLV6.isV6(parts[0])&&(parts[1]===undefined||(/^\d+$/.test(parts[1])&&+parts[1]>=0&&+parts[1]<=128));};
const validRule6=r=>r&&['allow','deny'].includes(r.action)&&['any',...ZONES].includes(r.from)&&['any',...ZONES,'SELF'].includes(r.to)&&validCidr6(r.source)&&validCidr6(r.destination)&&['any','icmp6','tcp','udp'].includes(r.proto)&&(r.port==='any'||(/^\d+$/.test(String(r.port))&&+r.port>=1&&+r.port<=65535));
const token6=p=>p.proto==='icmp6'?p.icmp6?.id:null;
const states6=d=>d._fwStates6=(d._fwStates6||[]).filter(s=>s.until>Date.now());
function stateMatch6(s,p,from,to){if(s.proto!==p.proto)return false;const fwd=s.from===from&&s.to===to&&s.src===p.src&&s.dst===p.dst;const rev=s.to===from&&s.from===to&&s.dst===p.src&&s.src===p.dst;if(!fwd&&!rev)return false;if(p.proto==='icmp6')return s.token===token6(p)&&(fwd?p.icmp6?.type===128:p.icmp6?.type===129);if(fwd)return s.sport===p.sport&&s.dport===p.dport;return s.sport===p.dport&&s.dport===p.sport&&(p.proto!=='tcp'||p.data?.op!=='SYN');}
function permit6(net,d,k,p,to){const f=config(d);const from=zone(d,k);if(from==='UNASSIGNED'||to==='UNASSIGNED'){log(net,d,p,'deny','Interface sans zone (IPv6)',from,to);return false;}const est=states6(d).find(s=>stateMatch6(s,p,from,to));if(est){est.hits++;est.until=Date.now()+60000;log(net,d,p,'allow','État existant (IPv6)',from,to);return true;}const rule=(f.rules6||[]).find(r=>validRule6(r)&&(r.from==='any'||r.from===from)&&(r.to==='any'||r.to===to)&&(r.proto==='any'||r.proto===p.proto)&&inCidr6(p.src,r.source)&&inCidr6(p.dst,r.destination)&&(r.port==='any'||(['tcp','udp'].includes(p.proto)&&+r.port===p.dport)));const allowed=rule?.action==='allow';if(rule)rule.hits=(rule.hits||0)+1;log(net,d,p,allowed?'allow':'deny',rule?.label||'Refus par défaut (IPv6)',from,to);return allowed;}
function remember6(d,p,from,to){if(!['icmp6','tcp','udp'].includes(p.proto))return;const list=states6(d);if(list.some(s=>stateMatch6(s,p,from,to)))return;if(p.proto==='icmp6'&&p.icmp6?.type!==128)return;if(list.length>=512)list.shift();list.push({src:p.src,dst:p.dst,proto:p.proto,sport:p.sport,dport:p.dport,token:token6(p),from,to,until:Date.now()+60000,hits:1});}
const zone=(d,k)=>config(d)?.zones?.[k]||'UNASSIGNED';
const token=p=>p.proto==='icmp'?p.icmp?.id:null;
const states=d=>d._fwStates=(d._fwStates||[]).filter(s=>s.until>Date.now());
function log(net,d,p,action,reason,from,to){const e={time:new Date().toISOString(),action,reason,from,to,source:p.src,destination:p.dst,proto:p.proto,port:p.dport||'',token:token(p)};d._fwLog=d._fwLog||[];d._fwLog.push(e);if(d._fwLog.length>200)d._fwLog.shift();if(action==='deny')net.event('warning','zone-firewall',d,reason,e);}
function stateMatch(s,p,from,to){
 if(s.proto!==p.proto)return false;
 const fwd=s.from===from&&s.to===to&&s.src===p.src&&s.dst===p.dst;
 const rev=s.to===from&&s.from===to&&s.dst===p.src&&s.src===p.dst;
 if(!fwd&&!rev)return false;
 if(p.proto==='icmp')return s.token===token(p)&&(fwd?p.icmp?.type==='echo':p.icmp?.type==='reply');
 if(fwd)return s.sport===p.sport&&s.dport===p.dport;
 return s.sport===p.dport&&s.dport===p.sport&&(p.proto!=='tcp'||p.data?.op!=='SYN');
}
function permit(net,d,k,p,to){const f=config(d);if(!f?.enabled)return true;const from=zone(d,k);
 if(from==='UNASSIGNED'||to==='UNASSIGNED'){log(net,d,p,'deny','Interface sans zone',from,to);return false;}
 const established=states(d).find(s=>stateMatch(s,p,from,to));if(established){established.hits++;established.until=Date.now()+60000;log(net,d,p,'allow','État existant',from,to);return true;}
 const rule=f.rules.find(r=>validRule(r)&&(r.from==='any'||r.from===from)&&(r.to==='any'||r.to===to)&&(r.proto==='any'||r.proto===p.proto)&&inCidr(p.src,r.source)&&inCidr(p.dst,r.destination)&&(r.port==='any'||(['tcp','udp'].includes(p.proto)&&+r.port===p.dport)));
 const allowed=rule?.action==='allow';if(rule)rule.hits=(rule.hits||0)+1;log(net,d,p,allowed?'allow':'deny',rule?.label||'Refus par défaut',from,to);return allowed;
}
function remember(d,i,o,p){if(!config(d)?.enabled||!['icmp','tcp','udp'].includes(p.proto))return;
 const from=zone(d,i.key),to=zone(d,o.key),list=states(d);if(list.some(s=>stateMatch(s,p,from,to)))return;
 if(p.proto==='icmp'&&p.icmp?.type!=='echo')return;
 if(list.length>=512)list.shift();list.push({src:p.src,dst:p.dst,proto:p.proto,sport:p.sport,dport:p.dport,token:token(p),from,to,until:Date.now()+60000,hits:1});
}
function flush(d){d._fwStates=[];d._fwStates6=[];d._natTable=[];d._pending=[];d._arp={};}
function syncNat(d){const f=config(d);if(!f)return;const n=G.NLX.natConfig(d);n.rules=n.rules.filter(r=>r.acl!==KEY);delete d.acls[KEY];
 const wan=d.portOrder.find(k=>zone(d,k)==='WAN');for(const k of d.portOrder)d.ports[k].natRole=zone(d,k)==='WAN'?'outside':['LAN','DMZ'].includes(zone(d,k))?'inside':'';
 if(f.pat&&wan){d.acls[KEY]=d.portOrder.filter(k=>['LAN','DMZ'].includes(zone(d,k))&&NL.validIP(d.ports[k].ip)&&NL.validMask(d.ports[k].mask)).map(k=>({action:'permit',src:NL.n2ip(NL.netN(d.ports[k].ip,d.ports[k].mask)),swild:NL.n2ip((~NL.ip2n(d.ports[k].mask))>>>0)}));n.rules.push({acl:KEY,interface:wan,overload:true});}
}
function init(net,d,edition){d.fw=true;d.modelLabel=(edition==='asa'?'ASA':'pfSense')+' — simulation NetLab';d.name=(edition==='asa'?'FW-ASA-':'FW-PF-')+Object.values(net.devices).filter(x=>x.fwSim).length;
 const keys=d.portOrder.slice(0,3);d.fwSim={version:1,edition,enabled:true,pat:true,ipv6:'block',zones:Object.fromEntries(keys.map((k,i)=>[k,['WAN','LAN','DMZ'][i]])),rules:[{id:NL.uid('fwr'),label:'LAN vers WAN',action:'allow',from:'LAN',to:'WAN',proto:'any',source:'any',destination:'any',port:'any',hits:0}],rules6:[{id:NL.uid('fwr6'),label:'LAN vers WAN (IPv6)',action:'allow',from:'LAN',to:'WAN',proto:'any',source:'any',destination:'any',port:'any',hits:0}]};
 const ips=['203.0.113.1','10.10.0.1','172.16.0.1'],ip6s=['2001:db8:a::1','2001:db8:b::1','2001:db8:c::1'];keys.forEach((k,i)=>Object.assign(d.ports[k],{ip:ips[i],mask:'255.255.255.0',ip6:ip6s[i],plen6:64,shutdown:false,desc:['WAN','LAN','DMZ'][i]}));syncNat(d);flush(d);return d;}
// Filter after inbound NAT has restored the internal destination, before routing.
const acl=P.aclPermit;P.aclPermit=function(d,k,dir,p){if(!acl.call(this,d,k,dir,p))return false;if(!config(d)||dir!=='in')return true;const out=this.lookup(d,p.dst);return permit(this,d,k,p,out?zone(d,out.iface.key):'UNASSIGNED');};
const outgoing=P.natOutgoing;P.natOutgoing=function(d,i,o,p){const before=config(d)?JSON.parse(JSON.stringify(p)):null;const result=outgoing.call(this,d,i,o,p);if(result&&before)remember(d,i,o,before);return result;};
const local=P.local;P.local=function(d,i,p){if(config(d)&&!permit(this,d,i.key,p,'SELF'))return;return local.call(this,d,i,p);};
// IPv6 : mode 'block' (défaut) = tout l'IPv6 est jeté (pas de contournement des règles v4) ;
// mode 'filter' = filtrage par zones/règles IPv6, avec ND et link-local toujours permis.
const l3=P.l3Handle;P.l3Handle=function(d,i,frame){
 const f=config(d);
 if(f?.enabled&&(frame.type==='ip6'||frame.type==='nd')){
  if((f.ipv6||'block')!=='filter'){log(this,d,frame.payload||{proto:'icmp6'},'deny','IPv6 non pris en charge (mode block)',zone(d,i.key),'—');return;}
  if(frame.type==='nd')return l3.call(this,d,i,frame); // découverte de voisins (trames ND) : locales, jamais routées
  const pkt=frame.payload||{};const llScope=s=>{s=String(s||'').toLowerCase();return s.startsWith('fe80')||s.startsWith('ff02');};
  const isNDP=pkt.proto==='icmp6'&&pkt.icmp6&&pkt.icmp6.type>=133&&pkt.icmp6.type<=137; // RS/RA/NS/NA/redirect
  // Exemptés UNIQUEMENT à PORTÉE LIEN : destination fe80/ff02 (RS/RA/NS/NA, multicast), ou message NDP de source link-local.
  // Un message NDP (RA/Redirect inclus) à portée GLOBALE est anormal et reste filtré ; l'écho ICMPv6 (128/129) est toujours filtré.
  if(llScope(pkt.dst)||(isNDP&&llScope(pkt.src)))return l3.call(this,d,i,frame);
  let to;if(this.ownsIP6(d,pkt.dst))to='SELF';else{const r=this.lookup6(d,pkt.dst);to=r&&r.iface?zone(d,r.iface.key):'UNASSIGNED';}
  if(!permit6(this,d,i.key,pkt,to))return; // refusé : trame jetée
  remember6(d,pkt,zone(d,i.key),to);
  return l3.call(this,d,i,frame);
 }
 return l3.call(this,d,i,frame);
};
function validateFirewalls(obj){for(const d of Object.values(obj.devices||{})){const f=d.fwSim;if(!f)continue;if(d.type!=='router'||f.version!==1||!['asa','pfsense'].includes(f.edition)||typeof f.enabled!=='boolean'||typeof f.pat!=='boolean'||!f.zones||!Array.isArray(f.rules)||f.rules.some(r=>!validRule(r)||typeof r.label!=='string')||d.portOrder.some(k=>!ZONES.includes(f.zones[k]))||new Set(d.portOrder.map(k=>f.zones[k])).size!==d.portOrder.length||(f.ipv6!==undefined&&!['block','filter'].includes(f.ipv6))||(f.rules6!==undefined&&(!Array.isArray(f.rules6)||f.rules6.some(r=>!validRule6(r)||typeof r.label!=='string'))))throw Error('Configuration de pare-feu NetLab invalide.');}}
const validate=NLA.validateLab;NLA.validateLab=function(obj){validate(obj);validateFirewalls(obj);return true;};
const load=P.load;P.load=function(obj){validateFirewalls(obj);const result=load.call(this,obj);for(const d of Object.values(this.devices))if(config(d)){flush(d);d._fwLog=[];syncNat(d);}return result;};
function demo(edition='pfsense'){const n=new NL.Net();n.notes=[];const d=init(n,n.addDevice('router',0,0),edition);d.name='FW-DEMO';const host=(type,name,x,y,ip,key,web)=>{const h=n.addDevice(type,x,y,name);G.NLOS.quickInstall(n,h,type==='server'?'ubuntusrv':'win11');Object.assign(h,{name,ip,mask:'255.255.255.0',gw:d.ports[key].ip});if(web)h.apps.web={running:true};n.connect(d.id,key,h.id,h.portOrder[0],'auto');return h;};host('server','PUBLIC',0,-170,'203.0.113.10',d.portOrder[0],true);host('pc','CLIENT-LAN',-210,160,'10.10.0.10',d.portOrder[1]);host('server','WEB-DMZ',210,160,'172.16.0.10',d.portOrder[2],true);n.notes.push({id:NL.uid('note'),x:160,y:-155,text:'Pare-feu IPv4 simulé\nLAN → WAN autorisé + PAT\nWAN → LAN et LAN → DMZ bloqués'});n.recompute();return n.toJSON();}
G.NLFW={init,validRule,zone,states,flush,syncNat,demo,inCidr,validRule6,validCidr6,inCidr6,states6};
})(window);
