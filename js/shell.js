/* NetLab — coque : menus déroulants, catégories de palette, cosmétique (pur DOM). */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const dds = { fichier: '#dd-fichier', edition: '#dd-edition', affichage: '#dd-affichage', outils: '#dd-outils' };
  function closeMenus() { for (const k in dds) { const el = $(dds[k]); if (el) el.hidden = true; } $$('.nlm').forEach(b => b.classList.remove('open')); }
  $$('.nlm[data-ddm]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const el = $(dds[btn.dataset.ddm]); if (!el) return;
      const wasOpen = !el.hidden; closeMenus();
      if (wasOpen) return;
      el.hidden = false; btn.classList.add('open');
      const r = btn.getBoundingClientRect(); el.style.left = Math.min(r.left, innerWidth - 230) + 'px';
    });
  });
  $$('.nl-dd').forEach(dd => dd.addEventListener('click', e => { if (e.target.closest('button,label')) setTimeout(closeMenus, 0); }));
  document.addEventListener('click', closeMenus);

  // Puce « Simulation » (mobile) : ajoutée à la barre de catégories
  const cats = $('.palcats');
  if (cats && !$('.palcat.sim-chip')) {
    const sim = document.createElement('button');
    sim.className = 'palcat sim-chip'; sim.dataset.cat = 'sim';
    sim.innerHTML = '<svg viewBox="0 0 16 16" class="pci"><path d="M5 3l8 5-8 5z"/></svg>Simulation';
    cats.appendChild(sim);
  }

  // Catégories de palette
  $$('.palcat').forEach(c => c.addEventListener('click', () => {
    $$('.palcat').forEach(x => x.classList.toggle('on', x === c));
    if (c.dataset.cat === 'sim') { document.body.classList.add('sim-view'); return; }
    document.body.classList.remove('sim-view');
    const pane = { net: '#palNet', end: '#palEnd', conn: '#palConn' }[c.dataset.cat];
    $$('.palpane').forEach(p => p.classList.toggle('on', '#' + p.id === pane));
  }));

  // État vide du canevas : masqué dès qu'un équipement est présent
  const nodes = $('#nodes'), empty = $('#emptyState'), hint = $('#hint');
  function refreshEmpty() {
    if (!empty) return;
    const has = nodes && nodes.childElementCount > 0;
    const hinted = hint && hint.textContent && hint.style.display !== 'none';
    empty.hidden = has || hinted;
  }
  if (nodes) new MutationObserver(refreshEmpty).observe(nodes, { childList: true });
  if (hint) new MutationObserver(refreshEmpty).observe(hint, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['style'] });
  refreshEmpty();

  // Le gros « + » de l'état vide ouvre la catégorie Réseau
  const plus = $('#emptyState .empty-symbol');
  if (plus) { plus.style.cursor = 'pointer'; plus.addEventListener('click', () => { const net = $('.palcat[data-cat="net"]'); if (net) net.click(); const first = $('#palNet .pal-card'); if (first) first.focus(); }); }

  // Inspecteur en feuille (mobile) : ouvre/ferme selon qu'un équipement est sélectionné
  const insp = $('#inspector');
  if (insp) {
    const sync = () => { document.body.classList.toggle('insp-open', !!insp.querySelector('.win')); };
    new MutationObserver(sync).observe(insp, { childList: true });
    sync();
  }

  // Pas de boîte de bienvenue : l'état vide du canevas sert d'accueil
  const modal = $('#modal');
  if (modal) new MutationObserver(() => {
    const t = $('#mTitle'); if (!modal.classList.contains('hidden') && t && /Bienvenue/i.test(t.textContent)) { const x = modal.querySelector('[data-act="closeModal"]'); if (x) x.click(); }
  }).observe(modal, { attributes: true, attributeFilter: ['class'] });

  // Expose existing capture views without destroying their DOM between dialogs.
  const analysis=document.createElement('section');analysis.id='analysisPanel';analysis.hidden=true;analysis.setAttribute('role','dialog');analysis.setAttribute('aria-label','Analyse des paquets');
  analysis.innerHTML='<header><b>Analyse des paquets</b><button aria-label="Fermer l’analyse">×</button></header>';
  const bottom=$('#bottom');bottom.classList.remove('legacy');analysis.append(bottom);document.body.append(analysis);analysis.querySelector('header button').onclick=()=>analysis.hidden=true;
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeMenus();analysis.hidden=true;}});
  document.addEventListener('DOMContentLoaded',()=>{
    // The feature plugin adds this action to the original, now hidden menu.
    const trigger=$('.menu [data-act="networkPlus"]');if(trigger)$('#dd-outils').append(trigger);
    const board=$('#mTitle');if(board&&/Bienvenue/.test(board.textContent))$('[data-act="closeModal"]').click();
  });
  const fullscreen=$('#fullscreenNetLab');fullscreen.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{$('#stLeft').textContent='Le plein écran n’est pas disponible dans ce navigateur.';}};
  document.addEventListener('fullscreenchange',()=>fullscreen.setAttribute('aria-label',document.fullscreenElement?'Quitter le plein écran':'Plein écran'));
  let installEvent=null;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;$('#installNetLab').hidden=false;});$('#installNetLab').onclick=async()=>{if(installEvent){await installEvent.prompt();installEvent=null;$('#installNetLab').hidden=true;}};
  // ---- Version visible + mécanisme de mise à jour ----
  const NETLAB_VERSION = 'NetLab v1.4.1 · 2026-12-30';
  (function () { const sb = $('#statusbar'); if (sb && !$('#nlVersion')) { const v = document.createElement('span'); v.id = 'nlVersion'; v.textContent = NETLAB_VERSION; v.title = 'Version de l’application'; v.style.cssText = 'margin:0 12px;color:var(--nl-mut,#6b7988);font-size:11px'; const sr = $('#stRight'); sb.insertBefore(v, sr || null); } })();
  function updateBanner() {
    if ($('#nlUpdate')) return;
    const d = document.createElement('div'); d.id = 'nlUpdate';
    d.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9999;background:#13343f;color:#fff;padding:10px 14px;border-radius:10px;box-shadow:0 8px 24px rgba(20,35,55,.35);font-size:13px;display:flex;gap:12px;align-items:center';
    d.innerHTML = '<span>Nouvelle version de NetLab disponible.</span>';
    const btn = document.createElement('button'); btn.textContent = 'Recharger'; btn.style.cssText = 'background:#13a085;color:#fff;border:0;border-radius:7px;padding:6px 12px;cursor:pointer;font:inherit'; btn.onclick = () => location.reload();
    d.appendChild(btn); document.body.appendChild(d);
  }
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('./sw.js').then(reg => {
      reg.addEventListener('updatefound', () => { const w = reg.installing; if (!w) return; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) updateBanner(); }); });
    }).catch(() => { });
    let reloaded = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloaded) return; reloaded = true; location.reload(); });
  }

})();
