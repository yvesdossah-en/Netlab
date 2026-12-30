// NetLab — exécuteur de tests reproductible.
// Usage : node tests/run.mjs            (toutes les suites)
//         node tests/run.mjs fw6 ipsec  (suites choisies)
// Pré-requis : Playwright + un Chromium. Variables : CHROME (chemin), PW (chemin du module playwright).
import { execSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { writeFileSync, readFileSync } from 'node:fs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..');
const PW = process.env.PW || 'playwright'; // chemin absolu vers playwright/index.js, ou nom de module si installé localement
const CHROME = process.env.CHROME || undefined; // laisser Playwright choisir si non fourni
const SUITES = (process.argv.slice(2).length ? process.argv.slice(2) : ['core', 'routing', 'ripng', 'hsrp', 'vrrp', 'acl', 'dhcp', 'services', 'dnsfix', 'dhcpv6', 'dhcpv6plus', 'export6', 'slaac', 'wifi', 'ipsec', 'fw4', 'fw6']);

async function loadPw(p) { try { return await import(p.includes('/') ? pathToFileURL(p).href : p); } catch { return await import(pathToFileURL(resolve(p, 'index.js')).href); } }
const pw = await loadPw(PW);
const chromium = pw.chromium || (pw.default && pw.default.chromium);
let pwVersion = '?'; try { pwVersion = JSON.parse(readFileSync(resolve(PW.replace(/\/index\.js$/, ''), 'package.json'))).version; } catch { }
function sh(c) { try { return execSync(c, { cwd: APP }).toString().trim(); } catch { return '(indisponible)'; } }
const commit = process.env.NETLAB_COMMIT || sh('git rev-parse HEAD');
const commitShort = commit.slice(0, 10);

const launchOpts = { args: ['--no-sandbox'] }; if (CHROME) launchOpts.executablePath = CHROME;
const b = await chromium.launch(launchOpts);
const version = b.version ? b.version() : '(n/a)';
const pg = await b.newPage({ viewport: { width: 1280, height: 900 } });
const pageErrors = [];
pg.on('pageerror', e => pageErrors.push(e.message));
await pg.goto(pathToFileURL(resolve(APP, 'index.html')).href, { waitUntil: 'networkidle' });
await pg.waitForTimeout(1000); await pg.keyboard.press('Escape').catch(() => { }); await pg.waitForTimeout(200);

const all = [];
for (const s of SUITES) {
  let mod; try { mod = await import(pathToFileURL(resolve(HERE, s + '.mjs')).href); } catch (e) { all.push({ suite: s, name: '(suite absente/erreur)', exp: '-', got: 'SKIP', pass: null, d: e.message }); continue; }
  try { const res = await mod.default(pg); for (const r of res) all.push(r); } catch (e) { all.push({ suite: s, name: '(exception pendant la suite)', exp: '-', got: 'ERREUR', pass: false, d: e.message }); }
}
await b.close();

const passed = all.filter(r => r.pass === true).length;
const failed = all.filter(r => r.pass === false).length;
const skipped = all.filter(r => r.pass === null).length;
const meta = { commit, commitShort, chromium: 'Chromium ' + version + ' (via Playwright ' + pwVersion + ')', date: new Date().toISOString(), pageErrors, counts: { passed, failed, skipped, total: all.length } };

// JSON
writeFileSync(resolve(HERE, 'REPORT.json'), JSON.stringify({ meta, results: all }, null, 2));
// Markdown
const bySuite = {}; for (const r of all) (bySuite[r.suite] = bySuite[r.suite] || []).push(r);
let md = `# NetLab — rapport de tests\n\n`;
md += `- **Commit testé** : \`${commitShort}\` (\`${commit}\`)\n- **Navigateur** : ${meta.chromium}\n- **Date** : ${meta.date}\n- **Erreurs JS console** : ${pageErrors.length ? pageErrors.join(' | ') : 'aucune'}\n- **Bilan** : ${passed} conforme(s) à l'oracle, ${failed} non conforme(s), ${skipped} non exécutée(s) — sur ${all.length}\n\n`;
md += `> « Conforme à l'oracle » = le résultat observé égale le résultat attendu (réussite **ou** échec attendu). Ce n'est pas une preuve d'implémentation réelle ; voir COVERAGE.md pour le périmètre.\n\n`;
for (const [suite, rows] of Object.entries(bySuite)) {
  md += `## ${suite}\n\n| Scénario | Attendu | Observé | Verdict |\n|---|---|---|---|\n`;
  for (const r of rows) { const v = r.pass === true ? '✅' : r.pass === false ? '❌' : '⏭️'; md += `| ${r.name}${r.d ? ' <br><small>' + String(r.d).replace(/\|/g, '/').slice(0, 120) + '</small>' : ''} | ${r.exp} | ${r.got} | ${v} |\n`; }
  md += `\n`;
}
writeFileSync(resolve(HERE, 'REPORT.md'), md);
console.log(JSON.stringify({ meta, results: all }));
