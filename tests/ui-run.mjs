// NetLab — Tests d'INTERFACE (parcours utilisateur réels, tactile iPhone).
// Règles : on n'interagit que par des taps/saisies réels sur des éléments visibles. On ne modifie
// jamais le DOM, on ne force aucun clic. Le guide se ferme uniquement par son bouton ✕ visible.
// La lecture de l'état (window.NETLAB) sert uniquement d'ASSERTION, pas à piloter l'app.
// Lancement : PW=/chemin/playwright/index.js CHROME=/usr/bin/google-chrome node tests/ui-run.mjs
import { pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..');
const PW = process.env.PW || 'playwright';
const CHROME = process.env.CHROME || undefined;
const pw = await import(pathToFileURL(PW).href).catch(() => import('playwright'));
const chromium = pw.chromium || pw.default.chromium;
const devices = pw.devices || (pw.default && pw.default.devices) || {};

const results = [];
const rec = (suite, name, pass, detail) => results.push({ suite, name, pass: !!pass, detail: detail || '' });

const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
const url = pathToFileURL(resolve(APP, 'index.html')).href;
const iphone = devices['iPhone 13'] || { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X)' };

async function newApp() {
  const ctx = await b.newContext({ ...iphone });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(url, { waitUntil: 'load' });
  await pg.waitForFunction(() => window.NETLAB && window.NETLAB.net, { timeout: 9000 });
  return { ctx, pg, errs };
}
// Charge un labo par la vraie navigation mobile : dock « Labos » → liste → bouton du labo (taps visibles).
// (La boîte « Bienvenue » est volontairement supprimée par l'app ; l'accueil = canevas vide.)
async function loadLab(pg, rx) {
  await pg.locator('.nlm[data-ddm="fichier"]').tap();          // ouvre le menu Fichier (→ #dd-fichier)
  await pg.waitForSelector('#labsMenu button', { state: 'visible', timeout: 6000 });
  await pg.locator('#labsMenu button', { hasText: rx }).first().tap();
  await pg.waitForTimeout(500); // chargement + affichage du guide du labo
}
const idOf = (pg, name) => pg.evaluate(n => { const d = Object.values(window.NETLAB.net.devices).find(x => x.name === n); return d ? d.id : null; }, name);
const modalHidden = pg => pg.evaluate(() => { const m = document.querySelector('#modal'); if (!m) return true; return m.classList.contains('hidden') || getComputedStyle(m).display === 'none'; });

// ============================ A) Modal : fermeture par ✕ puis interactions non bloquées ============================
async function scenarioModal() {
  const { ctx, pg, errs } = await newApp();
  try {
    await loadLab(pg, /Panne DHCP \/ DNS/i);
    const guideShown = await pg.evaluate(() => { const m = document.querySelector('#modal'); return m && !m.classList.contains('hidden') && /Symptôme|DHCP/i.test(m.textContent); });
    rec('UI', 'Atelier chargé : le guide s’affiche dans un modal', guideShown);
    // Fermer UNIQUEMENT via le bouton ✕ visible
    await pg.locator('#modal .x').tap();
    await pg.waitForTimeout(250);
    rec('UI', 'Guide fermé par son bouton ✕ (modal masqué)', await modalHidden(pg));
    // Prouver que les interactions sous le modal fonctionnent : ouvrir SRV en TAPANT son nœud
    const id = await idOf(pg, 'SRV');
    await pg.locator(`[data-id="${id}"]`).tap();
    await pg.waitForTimeout(400);
    const winOpen = await pg.evaluate(() => !!document.querySelector('#inspector .win'));
    rec('UI', 'Après fermeture, le tap sur un équipement ouvre sa fenêtre (modal ne bloque plus)', winOpen);
    rec('UI', 'Aucune erreur JS (scénario modal)', errs.length === 0, errs.join(' | '));
  } catch (e) { rec('UI', 'Scénario modal', false, 'exception: ' + e.message); }
  await ctx.close();
}

// ============================ B) Atelier DHCP/DNS : corriger le DNS distribué (Windows, Console DHCP) ============================
async function scenarioDhcpAtelier() {
  const { ctx, pg, errs } = await newApp();
  try {
    await loadLab(pg, /Panne DHCP \/ DNS/i);
    await pg.locator('#modal .x').tap(); await pg.waitForTimeout(200);
    const id = await idOf(pg, 'SRV'); await pg.locator(`[data-id="${id}"]`).tap(); await pg.waitForTimeout(400);
    await pg.locator('[data-k="dhcp"]').first().tap();
    await pg.waitForSelector('input[data-f="dns"]', { timeout: 6000 });
    const before = await pg.locator('input[data-f="dns"]').first().inputValue();
    await pg.locator('input[data-f="dns"]').first().fill('192.168.10.1');
    await pg.locator('#dSave').tap(); await pg.waitForTimeout(250);
    const after = await pg.evaluate(() => Object.values(window.NETLAB.net.devices).find(d => d.name === 'SRV').services.dhcp.pools[0].dns);
    rec('UI', 'Console DHCP : DNS distribué corrigé .9 → .1 et enregistré', before === '192.168.10.9' && after === '192.168.10.1', `avant=${before} après=${after}`);
    rec('UI', 'Aucune erreur JS (atelier DHCP)', errs.length === 0, errs.join(' | '));
  } catch (e) { rec('UI', 'Scénario atelier DHCP', false, 'exception: ' + e.message); }
  await ctx.close();
}

// ============================ C) Atelier DNS (Windows/IIS) : ajouter l'A + réponse web effective par le nom ============================
async function scenarioDnsAtelier() {
  const { ctx, pg, errs } = await newApp();
  try {
    await loadLab(pg, /Panne DNS :/i);
    await pg.locator('#modal .x').tap(); await pg.waitForTimeout(200);
    const id = await idOf(pg, 'SRV'); await pg.locator(`[data-id="${id}"]`).tap(); await pg.waitForTimeout(400);
    // Gestionnaire DNS : ajouter intranet.lab → 192.168.20.1
    await pg.locator('[data-k="dns"]').first().tap();
    await pg.waitForSelector('#nName', { timeout: 6000 });
    await pg.locator('#nName').fill('intranet.lab');
    await pg.locator('#nVal').fill('192.168.20.1');
    await pg.locator('#nAdd').tap(); await pg.waitForTimeout(250);
    const recs = await pg.evaluate(() => Object.values(window.NETLAB.net.devices).find(d => d.name === 'SRV').services.dns.records.map(r => r.name));
    rec('UI', 'Gestionnaire DNS : enregistrement A « intranet.lab » ajouté', recs.includes('intranet.lab'), JSON.stringify(recs));
    // Fermer la fenêtre SRV par son ✕ visible pour revenir au plan, puis ouvrir le PC client
    await pg.locator('#inspector .win .whead .x').tap(); await pg.waitForTimeout(250);
    const pcId = await idOf(pg, 'PC-1'); await pg.locator(`[data-id="${pcId}"]`).tap(); await pg.waitForTimeout(400);
    // Le PC obtient son bail DHCP (donc le serveur DNS .1) via le vrai bouton « Renouveler le bail DHCP »
    await pg.locator('[data-k="ipcfg"]').first().tap();
    await pg.waitForSelector('#fRenew', { timeout: 6000 });
    await pg.locator('#fRenew').tap(); await pg.waitForTimeout(300);
    const pcDns = await pg.evaluate(() => Object.values(window.NETLAB.net.devices).find(d => d.name === 'PC-1').dns);
    rec('UI', 'PC-1 obtient le serveur DNS par DHCP (.1)', pcDns === '192.168.20.1', 'dns=' + pcDns);
    await pg.locator('.tbapp[data-k="browser"], .gn-dapp[data-k="browser"]').first().tap(); // bouton visible de la barre des tâches
    await pg.waitForSelector('.bbar input', { timeout: 6000 });
    await pg.locator('.bbar input').fill('http://intranet.lab');
    await pg.locator('.bbar [data-b="go"]').tap(); await pg.waitForTimeout(500);
    const pageText = await pg.evaluate(() => { const v = document.querySelector('.bview'); return v ? v.textContent : ''; });
    const served = /IIS|Internet Information Services/i.test(pageText);
    const notNx = !/introuvable|NXDOMAIN|inaccessible/i.test(pageText);
    rec('UI', 'Réponse web par le nom : page IIS servie (topologie Windows/IIS)', served && notNx, pageText.slice(0, 80));
    rec('UI', 'Aucune erreur JS (atelier DNS)', errs.length === 0, errs.join(' | '));
  } catch (e) { rec('UI', 'Scénario atelier DNS', false, 'exception: ' + e.message); }
  await ctx.close();
}

// ============================ D) Assistant : sélection de PLUSIEURS rôles puis installation à la suite ============================
async function scenarioRoles() {
  const { ctx, pg, errs } = await newApp();
  try {
    await loadLab(pg, /Windows Server DHCP/i); // labo 5 : rôles NON installés
    await pg.locator('#modal .x').tap(); await pg.waitForTimeout(200);
    const id = await idOf(pg, 'SRV-AD01'); await pg.locator(`[data-id="${id}"]`).tap(); await pg.waitForTimeout(400);
    await pg.locator('[data-k="srvmgr"]').first().tap(); await pg.waitForTimeout(300);
    // aller sur « Ajouter des rôles »
    await pg.locator('[data-v="add"], [data-go="add"]').first().tap(); await pg.waitForTimeout(300);
    // cocher DHCP puis DNS (deux cases distinctes), par tap réel
    const boxes = pg.locator('[data-r]:not([disabled])');
    const n = await boxes.count();
    await boxes.nth(0).tap(); await pg.waitForTimeout(150);
    const stillAdd = await pg.evaluate(() => /Ajouter des rôles/.test((document.querySelector('.smgr-body h2') || {}).textContent || ''));
    await pg.locator('[data-r]:not([disabled])').nth(1).tap(); await pg.waitForTimeout(150);
    const checked = await pg.evaluate(() => [...document.querySelectorAll('[data-r]:not([disabled])')].filter(c => c.checked).length);
    await pg.locator('#rInst').tap(); await pg.waitForTimeout(350);
    const inst = await pg.evaluate(() => { const d = Object.values(window.NETLAB.net.devices).find(x => x.name === 'SRV-AD01'); return { dhcp: d.services.dhcp.installed, dns: d.services.dns.installed }; });
    rec('UI', 'Assistant : la vue reste sur « Ajouter des rôles » après avoir coché (pas de ré-ouverture)', stillAdd, 'cases dispo=' + n);
    rec('UI', 'Assistant : deux rôles cochés simultanément', checked === 2, 'cochés=' + checked);
    rec('UI', 'Assistant : installation à la suite → DHCP et DNS installés', inst.dhcp && inst.dns, JSON.stringify(inst));
    rec('UI', 'Aucune erreur JS (assistant rôles)', errs.length === 0, errs.join(' | '));
  } catch (e) { rec('UI', 'Scénario assistant rôles', false, 'exception: ' + e.message); }
  await ctx.close();
}

await scenarioModal();
await scenarioDhcpAtelier();
await scenarioDnsAtelier();
await scenarioRoles();
await b.close();

const passed = results.filter(r => r.pass).length;
console.log('\n===== TESTS D’INTERFACE (tactile iPhone, taps réels) =====');
for (const r of results) console.log(`${r.pass ? '✅' : '❌'} ${r.name}${r.pass ? '' : '  — ' + r.detail}`);
console.log(`\nBILAN UI : ${passed}/${results.length} conforme(s)`);
process.exit(passed === results.length ? 0 : 1);
