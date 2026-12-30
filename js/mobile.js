/* Responsive controls reuse the existing actions and simulator. */
(() => {
'use strict';
const $ = s => document.querySelector(s), body=document.body;
const icon = (mark,label,id) => `<button id="${id}"><span class="dock-icon" aria-hidden="true">${mark}</span>${label}</button>`;
const dock=document.createElement('nav');dock.id='mobileDock';dock.setAttribute('aria-label','Commandes du laboratoire');
dock.innerHTML=icon('＋','Matériel','dockAdd')+icon('⌁','Relier','dockCable')+icon('▷','Labos','dockLabs')+icon('▱','Travaux','dockWorks');body.append(dock);
const more=document.createElement('button');more.id='moreToggle';more.textContent='•••';more.setAttribute('aria-label','Commandes et simulation');more.setAttribute('aria-expanded','false');$('#top').append(more);
const sheet=document.createElement('section');sheet.id='controlSheet';sheet.setAttribute('aria-label','Commandes et simulation');sheet.innerHTML='<div class="sheet-heading">Mon laboratoire<button aria-label="Fermer les commandes">✕</button></div>';body.append(sheet);
const menu=$('.menu'),modes=$('.modes'),top=$('#top'),help=$('#top>.help');
const media=matchMedia('(max-width:1024px)');
function layout(){$('.dd').classList.remove('open');if(media.matches){sheet.append(menu,modes);}else{top.insertBefore(menu,help);top.insertBefore(modes,help);body.classList.remove('controls-open','palopen');}}
media.addEventListener('change',layout);layout();
function close(){$('.dd').classList.remove('open');$('[data-act=labs]').setAttribute('aria-expanded','false');body.classList.remove('controls-open');more.setAttribute('aria-expanded','false');}
function controls(){body.classList.remove('palopen');body.classList.toggle('controls-open');more.setAttribute('aria-expanded',body.classList.contains('controls-open'));}
more.onclick=controls;$('.sheet-heading button').onclick=close;$('#palBackdrop').addEventListener('click',close);
function palette(){close();body.classList.add('palopen');$('#paletteClose').focus();}
const heading=document.createElement('div');heading.className='palette-heading';heading.innerHTML='<div>Équipements<small>Compose ton infrastructure</small></div><button id="paletteClose" aria-label="Fermer le matériel">✕</button>';$('#palette').prepend(heading);
$('#paletteClose').onclick=()=>{body.classList.remove('palopen');$('#dockAdd').focus();};
$('#dockAdd').onclick=palette;$('#startBuild').onclick=()=>{if(media.matches)palette();else $('#palNet button').focus();};
$('#dockCable').onclick=()=>{$('[data-cable="auto"]').click();close();};
function labs(){if(media.matches&&!body.classList.contains('controls-open'))controls();$('.dd').classList.add('open');$('[data-act=labs]').setAttribute('aria-expanded','true');}
$('[data-act=labs]').setAttribute('aria-expanded','false');
$('[data-act=labs]').onclick=()=>{const open=$('.dd').classList.toggle('open');$('[data-act=labs]').setAttribute('aria-expanded',String(open));};
document.addEventListener('click',e=>{if(!e.target.closest('.dd,#dockLabs,#startExample')){$('.dd').classList.remove('open');$('[data-act=labs]').setAttribute('aria-expanded','false');}});
$('#dockLabs').onclick=labs;$('#startExample').onclick=labs;
$('#dockWorks').onclick=()=>{$('[data-act="works"]').click();close();};
sheet.addEventListener('click',e=>{const b=e.target.closest('button');if(b&&(b.closest('#labsMenu')||['new','open','save','works'].includes(b.dataset.act)))close();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){close();body.classList.remove('palopen');}});
if(media.matches){$('#bottom').classList.add('min');$('[data-act="toggleBottom"]').textContent='▴';}

const empty=$('#emptyState');
function refresh(){const n=$('#nodes').childElementCount;empty.hidden=n>0||!!$('#hint').textContent;$('#deviceCount').textContent=n+' équipement'+(n>1?'s':'');}
new MutationObserver(refresh).observe($('#nodes'),{childList:true});new MutationObserver(refresh).observe($('#hint'),{childList:true,characterData:true,subtree:true});refresh();
// Replace the verbose automatic welcome modal with the actionable empty state.
if($('#mTitle').textContent==='Bienvenue dans NETLAB')$('[data-act="closeModal"]').click();
for(const [sel,label] of [['[data-z="in"]','Zoom avant'],['[data-z="out"]','Zoom arrière'],['[data-z="fit"]','Centrer le réseau'],['[data-act="toggleBottom"]','Afficher ou réduire les résultats']])$(sel).setAttribute('aria-label',label);
for(const b of document.querySelectorAll('.btab'))b.addEventListener('click',()=>{$('#bottom').classList.remove('min');$('[data-act="toggleBottom"]').textContent='▾';});
function viewport(){body.style.setProperty('--visual-height',(window.visualViewport?window.visualViewport.height:innerHeight)+'px');}
if(window.visualViewport)window.visualViewport.addEventListener('resize',viewport);viewport();
if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('./sw.js').catch(e=>console.warn('Mode hors ligne indisponible',e));

})();
