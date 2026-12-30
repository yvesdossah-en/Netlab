/* NETLAB — applications simulées : MySQL/MariaDB (vrai moteur SQL), serveur web, PHP, GLPI, phpMyAdmin, Proxmox VE */
(function (G) {
  'use strict';
  const NL = G.NL;
  const { validIP, len2mask, maskLen, inNet } = NL;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ---------------------------------------------------------------- SQL engine (sql.js, chargé à la demande)
  let SQLp = null;
  function loadSQL() {
    if (SQLp) return SQLp;
    SQLp = new Promise((res, rej) => {
      const go = () => G.initSqlJs().then(res, rej);
      if (G.initSqlJs) return go();
      if (typeof document === 'undefined') { try { G.initSqlJs = require('../vendor/sql.js'); return go(); } catch (e) { return rej(e); } }
      const s = document.createElement('script'); s.src = 'vendor/sql.js'; s.onload = go; s.onerror = () => rej(new Error('Moteur SQL introuvable')); document.head.appendChild(s);
    });
    return SQLp;
  }
  const b64 = {
    enc: u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return (G.btoa || (x => Buffer.from(x, 'binary').toString('base64')))(s); },
    dec: str => { const s = (G.atob || (x => Buffer.from(x, 'base64').toString('binary')))(str); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  };

  function mysqlEnsure(dev) {
    const m = dev.apps.mysql = dev.apps.mysql || {};
    if (m.running === undefined) m.running = true;
    m.kind = m.kind || (dev.os && dev.os.family === 'win' ? 'mysql' : 'mariadb');
    m.users = m.users || { 'root@localhost': { pass: '', grants: ['*'], socket: m.kind === 'mariadb' } };
    m.dbs = m.dbs || {};
    return m;
  }
  async function getDb(dev, name) {
    const SQL = await loadSQL();
    dev._dbs = dev._dbs || {};
    if (!dev._dbs[name]) {
      const saved = dev.apps.mysql.dbs[name];
      dev._dbs[name] = saved ? new SQL.Database(b64.dec(saved)) : new SQL.Database();
    }
    return dev._dbs[name];
  }
  function flushDbs(net) {
    for (const d of Object.values(net.devices)) {
      if (!d._dbs || !d.apps || !d.apps.mysql) continue;
      for (const [n, db] of Object.entries(d._dbs)) if (d.apps.mysql.dbs[n] !== undefined) d.apps.mysql.dbs[n] = b64.enc(db.export());
    }
  }

  function fmtTable(cols, rows) {
    const w = cols.map((c, i) => Math.max(String(c).length, ...rows.map(r => String(r[i] == null ? 'NULL' : r[i]).length)));
    const line = '+' + w.map(x => '-'.repeat(x + 2)).join('+') + '+';
    const row = r => '| ' + r.map((v, i) => { const s = String(v == null ? 'NULL' : v); return typeof v === 'number' ? s.padStart(w[i]) : s.padEnd(w[i]); }).join(' | ') + ' |';
    return [line, row(cols), line, ...rows.map(row), line].join('\n');
  }
  const SYSDBS = ['information_schema', 'mysql', 'performance_schema', 'sys'];

  function translate(sql, ctx) {
    let s = sql;
    s = s.replace(/\bVERSION\(\)/gi, `'${ctx.version}'`).replace(/\bDATABASE\(\)/gi, ctx.db ? `'${ctx.db}'` : 'NULL')
      .replace(/\b(CURRENT_)?USER\(\)/gi, `'${ctx.user}'`).replace(/\bNOW\(\)/gi, "datetime('now','localtime')").replace(/\bCURDATE\(\)/gi, "date('now')");
    if (/^\s*create\s+table/i.test(s)) {
      const auto = /`?(\w+)`?\s+(?:INT|INTEGER|BIGINT|SMALLINT|MEDIUMINT|TINYINT)(?:\(\d+\))?(?:\s+UNSIGNED)?(?:\s+NOT\s+NULL)?\s+AUTO_INCREMENT(?:\s+PRIMARY\s+KEY)?/i;
      const m = s.match(auto);
      if (m) { s = s.replace(auto, '`$1` INTEGER PRIMARY KEY AUTOINCREMENT'); s = s.replace(new RegExp(',\\s*PRIMARY\\s+KEY\\s*\\(\\s*`?' + m[1] + '`?\\s*\\)', 'i'), ''); }
      s = s.replace(/\bUNSIGNED\b/gi, '').replace(/\bENUM\s*\([^)]*\)/gi, 'TEXT').replace(/\)\s*(ENGINE|DEFAULT\s+CHARSET|CHARSET|COLLATE|AUTO_INCREMENT)\b[^;]*/i, ')')
        .replace(/\bCHARACTER\s+SET\s+\w+/gi, '').replace(/\bCOLLATE\s+\w+/gi, '').replace(/,\s*(UNIQUE\s+)?KEY\s+`?\w+`?\s*\([^)]*\)/gi, '').replace(/\bON\s+UPDATE\s+CURRENT_TIMESTAMP\b/gi, '');
    }
    return s;
  }

  // executes one MySQL statement. ctx = { dev, user, host, db }
  async function mysqlExec(ctx, sql) {
    const dev = ctx.dev; const m = dev.apps.mysql;
    const t0 = sql.trim().replace(/;+\s*$/, ''); if (!t0) return { out: '' };
    const L = t0.toLowerCase().replace(/\s+/g, ' ');
    const uk = ctx.user + '@' + ctx.host;
    const me = m.users[uk] || m.users[ctx.user + '@%'];
    const canDb = db => me && (me.grants.includes('*') || me.grants.includes(db));
    const isAdmin = me && me.grants.includes('*');
    const ok = (n, extra) => ({ out: `Query OK, ${n || 0} row${n === 1 ? '' : 's'} affected (0.00 sec)` + (extra ? '\n' + extra : '') });
    const err = (code, msg) => ({ out: `ERROR ${code}: ${msg}`, error: true });
    let mt;
    if (/^(exit|quit|\\q)$/.test(L)) return { quit: true, out: 'Bye' };
    if (L === 'show databases') { const dbs = [...SYSDBS, ...Object.keys(m.dbs).filter(canDb)].sort(); return { out: fmtTable(['Database'], dbs.map(x => [x])) + `\n${dbs.length} rows in set (0.00 sec)`, rows: dbs.map(x => [x]), cols: ['Database'] }; }
    if ((mt = t0.match(/^create\s+(?:database|schema)\s+(if\s+not\s+exists\s+)?`?(\w+)`?/i))) {
      if (!isAdmin) return err('1044 (42000)', `Access denied for user '${ctx.user}'@'${ctx.host}' to database '${mt[2]}'`);
      if (m.dbs[mt[2]] !== undefined) return mt[1] ? ok(0) : err('1007 (HY000)', `Can't create database '${mt[2]}'; database exists`);
      m.dbs[mt[2]] = ''; await getDb(dev, mt[2]); return ok(1);
    }
    if ((mt = t0.match(/^drop\s+(?:database|schema)\s+(if\s+exists\s+)?`?(\w+)`?/i))) {
      if (!isAdmin) return err('1044 (42000)', 'Access denied');
      if (m.dbs[mt[2]] === undefined) return mt[1] ? ok(0) : err('1008 (HY000)', `Can't drop database '${mt[2]}'; database doesn't exist`);
      delete m.dbs[mt[2]]; if (dev._dbs) delete dev._dbs[mt[2]]; if (ctx.db === mt[2]) ctx.db = null; return ok(0);
    }
    if ((mt = t0.match(/^use\s+`?(\w+)`?/i))) {
      if (m.dbs[mt[1]] === undefined) return err('1049 (42000)', `Unknown database '${mt[1]}'`);
      if (!canDb(mt[1])) return err('1044 (42000)', `Access denied for user '${ctx.user}'@'${ctx.host}' to database '${mt[1]}'`);
      ctx.db = mt[1]; return { out: 'Database changed' };
    }
    if ((mt = t0.match(/^create\s+user\s+(if\s+not\s+exists\s+)?'?(\w+)'?@'?([\w.%]+)'?\s+identified\s+by\s+'([^']*)'/i))) {
      if (!isAdmin) return err('1227 (42000)', 'Access denied; you need (at least one of) the CREATE USER privilege(s) for this operation');
      const k = mt[2] + '@' + mt[3]; if (m.users[k] && !mt[1]) return err('1396 (HY000)', `Operation CREATE USER failed for '${mt[2]}'@'${mt[3]}'`);
      m.users[k] = { pass: mt[4], grants: [] }; return ok(0);
    }
    if ((mt = t0.match(/^drop\s+user\s+'?(\w+)'?@'?([\w.%]+)'?/i))) { if (!isAdmin) return err('1227 (42000)', 'Access denied'); delete m.users[mt[1] + '@' + mt[2]]; return ok(0); }
    if ((mt = t0.match(/^(?:alter|set)\s+(?:user\s+)?(?:password\s+for\s+)?'?(\w+)'?@'?([\w.%]+)'?\s+(?:identified\s+by|=\s*password\()\s*'([^']*)'/i))) {
      const k = mt[1] + '@' + mt[2]; if (!m.users[k]) return err('1396 (HY000)', `Operation ALTER USER failed for '${mt[1]}'@'${mt[2]}'`);
      if (!isAdmin && k !== uk) return err('1227 (42000)', 'Access denied');
      m.users[k].pass = mt[3]; m.users[k].socket = false; return ok(0);
    }
    if ((mt = t0.match(/^grant\s+(.+?)\s+on\s+`?(\*|\w+)`?\.\*\s+to\s+'?(\w+)'?@'?([\w.%]+)'?(?:\s+identified\s+by\s+'([^']*)')?/i))) {
      if (!isAdmin) return err('1044 (42000)', 'Access denied');
      const k = mt[3] + '@' + mt[4];
      if (!m.users[k]) { if (mt[5] === undefined) return err('1133 (28000)', `Can't find any matching row in the user table`); m.users[k] = { pass: mt[5], grants: [] }; }
      if (!m.users[k].grants.includes(mt[2])) m.users[k].grants.push(mt[2]);
      return ok(0);
    }
    if (/^flush\s+privileges/i.test(L)) return ok(0);
    if ((mt = t0.match(/^show\s+grants(?:\s+for\s+'?(\w+)'?@'?([\w.%]+)'?)?/i))) {
      const k = mt[1] ? mt[1] + '@' + mt[2] : uk; const u = m.users[k]; if (!u) return err('1141 (42000)', 'There is no such grant defined');
      const [n, h] = k.split('@'); const rows = [[`GRANT USAGE ON *.* TO '${n}'@'${h}'`], ...u.grants.map(g => [`GRANT ALL PRIVILEGES ON ${g === '*' ? '*' : '`' + g + '`'}.* TO '${n}'@'${h}'`])];
      return { out: fmtTable([`Grants for ${n}@${h}`], rows) + `\n${rows.length} rows in set (0.00 sec)` };
    }
    if (/^select\s+.*\bfrom\s+mysql\.user\b/i.test(t0)) {
      if (!isAdmin) return err('1142 (42000)', `SELECT command denied to user '${ctx.user}'@'${ctx.host}' for table 'user'`);
      const rows = Object.keys(m.users).map(k => { const [u, h] = k.split('@'); return [u, h]; });
      return { out: fmtTable(['User', 'Host'], rows) + `\n${rows.length} rows in set (0.00 sec)` };
    }
    if (/^select\s+(?!.*\bfrom\b)/i.test(t0) && !ctx.db) {
      const SQL = await loadSQL(); const tmp = new SQL.Database();
      try { const r = tmp.exec(translate(t0, ctx)); if (!r.length) return { out: 'Empty set' }; return { out: fmtTable(r[0].columns, r[0].values) + `\n${r[0].values.length} row${r[0].values.length > 1 ? 's' : ''} in set (0.00 sec)` }; }
      catch (e) { return err('1064 (42000)', 'You have an error in your SQL syntax; ' + e.message); } finally { tmp.close(); }
    }
    if (!ctx.db) return err('1046 (3D000)', 'No database selected');
    const db = await getDb(dev, ctx.db);
    if (L === 'show tables') {
      const r = db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
      const rows = r.length ? r[0].values : [];
      if (!rows.length) return { out: 'Empty set (0.00 sec)', rows: [] };
      return { out: fmtTable(['Tables_in_' + ctx.db], rows) + `\n${rows.length} rows in set (0.00 sec)`, rows, cols: ['Tables_in_' + ctx.db] };
    }
    if ((mt = t0.match(/^(?:describe|desc|show\s+columns\s+from)\s+`?(\w+)`?/i))) {
      const r = db.exec(`PRAGMA table_info("${mt[1]}")`);
      if (!r.length) return err('1146 (42S02)', `Table '${ctx.db}.${mt[1]}' doesn't exist`);
      const rows = r[0].values.map(v => [v[1], v[2] || 'text', v[3] ? 'NO' : 'YES', v[5] ? 'PRI' : '', v[4], v[5] && /INTEGER/i.test(v[2]) ? 'auto_increment' : '']);
      return { out: fmtTable(['Field', 'Type', 'Null', 'Key', 'Default', 'Extra'], rows) + `\n${rows.length} rows in set (0.00 sec)` };
    }
    try {
      const q = translate(t0, ctx);
      const res = db.exec(q);
      const changes = db.getRowsModified();
      if (/^\s*(insert|update|delete|replace)/i.test(q)) m.dbs[ctx.db] = m.dbs[ctx.db] || ''; // mark dirty
      if (res.length && res[0].columns.length) {
        const r = res[res.length - 1];
        return { out: fmtTable(r.columns, r.values) + `\n${r.values.length} row${r.values.length > 1 ? 's' : ''} in set (0.00 sec)`, rows: r.values, cols: r.columns };
      }
      if (/^\s*select/i.test(q)) return { out: 'Empty set (0.00 sec)', rows: [], cols: [] };
      return ok(/^\s*(insert|update|delete|replace)/i.test(q) ? changes : 0);
    } catch (e) {
      const msg = String(e.message || e);
      if (/no such table: (\S+)/.test(msg)) return err('1146 (42S02)', `Table '${ctx.db}.${msg.match(/no such table: (\S+)/)[1]}' doesn't exist`);
      if (/already exists/.test(msg)) return err('1050 (42S01)', `Table already exists`);
      if (/no such column: (\S+)/.test(msg)) return err('1054 (42S22)', `Unknown column '${msg.match(/no such column: (\S+)/)[1]}' in 'field list'`);
      return err('1064 (42000)', `You have an error in your SQL syntax; check the manual that corresponds to your ${m.kind === 'mariadb' ? 'MariaDB' : 'MySQL'} server version for the right syntax to use (${msg})`);
    }
  }
  function mysqlAuth(dev, user, host, pass, viaSudo) {
    const m = dev.apps.mysql; if (!m || m.running === false) return 'down';
    const u = m.users[user + '@' + host] || m.users[user + '@%'] || (host !== 'localhost' ? null : null);
    if (!u) return 'denied';
    if (u.socket && viaSudo && user === 'root') return 'ok';
    if (u.pass === (pass || '')) return 'ok';
    return 'denied';
  }

  // interactive mysql client inside a shell
  class MySQLClient {
    constructor(shell, dev, user) { this.shell = shell; this.dev = dev; this.ctx = { dev, user, host: 'localhost', db: null, version: dev.apps.mysql.kind === 'mariadb' ? '10.11.8-MariaDB-0ubuntu0.24.04.1' : '8.0.39' }; this.buf = ''; }
    prompt() { const k = this.dev.apps.mysql.kind === 'mariadb'; if (this.buf) return k ? '    -> ' : '    -> '; return k ? `MariaDB [${this.ctx.db || '(none)'}]> ` : 'mysql> '; }
    banner() {
      const k = this.dev.apps.mysql.kind === 'mariadb';
      return k ? `Welcome to the MariaDB monitor.  Commands end with ; or \\g.\nYour MariaDB connection id is 31\nServer version: ${this.ctx.version} Ubuntu 24.04\n\nCopyright (c) 2000, 2018, Oracle, MariaDB Corporation Ab and others.\n\nType 'help;' or '\\h' for help. Type '\\c' to clear the current input statement.\n`
        : `Welcome to the MySQL monitor.  Commands end with ; or \\g.\nYour MySQL connection id is 8\nServer version: 8.0.39 MySQL Community Server - GPL\n\nCopyright (c) 2000, 2024, Oracle and/or its affiliates.\n\nType 'help;' or '\\h' for help. Type '\\c' to clear the current input statement.\n`;
    }
    async input(line) {
      const t = line.trim();
      if (!this.buf && /^(exit|quit|\\q);?$/i.test(t)) { this.shell.sql = null; return { out: 'Bye' }; }
      if (/^(help|\\h);?$/i.test(t)) return { out: 'Commandes SQL prises en charge : SHOW DATABASES; CREATE DATABASE x; USE x; SHOW TABLES; CREATE TABLE ...; INSERT, SELECT, UPDATE, DELETE, DESCRIBE t;\nCREATE USER \'u\'@\'localhost\' IDENTIFIED BY \'mdp\'; GRANT ALL PRIVILEGES ON base.* TO \'u\'@\'localhost\'; FLUSH PRIVILEGES; SHOW GRANTS;\nexit pour quitter.' };
      if (t === '\\c') { this.buf = ''; return { out: '' }; }
      this.buf += (this.buf ? '\n' : '') + line;
      if (!/;\s*$|\\g\s*$/.test(this.buf)) return { out: '' };
      const stmts = this.buf.replace(/\\g\s*$/, ';').split(/;(?=(?:[^']*'[^']*')*[^']*$)/).map(s => s.trim()).filter(Boolean);
      this.buf = '';
      const outs = [];
      for (const s of stmts) {
        const r = await mysqlExec(this.ctx, s);
        if (r.quit) { this.shell.sql = null; return { out: 'Bye' }; }
        outs.push(r.out);
      }
      this.dev.apps.mysql.dbs = this.dev.apps.mysql.dbs; // keep
      return { out: outs.join('\n\n') + '\n' };
    }
  }

  async function mysqlStart(shell, args, sudo) {
    const dev = shell.dev;
    const m = dev.apps.mysql;
    if (!m) return { out: dev.os.family === 'win' ? "'mysql' n’est pas reconnu en tant que commande interne ou externe.\n(Installe MySQL Server depuis le Centre logiciel)" : "Command 'mysql' not found, but can be installed with:\nsudo apt install mariadb-server" };
    if (m.running === false) return { out: "ERROR 2002 (HY000): Can't connect to local server through socket '/run/mysqld/mysqld.sock' (2)" };
    await loadSQL();
    let user = dev.os.family === 'win' ? 'ODBC' : ((sudo || shell.root) ? 'root' : shell.user); let askPass = false; let pass = '';
    for (let i = 0; i < args.length; i++) {
      const x = args[i];
      if (x === '-u') user = args[++i]; else if (x.startsWith('-u')) user = x.slice(2);
      else if (x === '-p') askPass = true; else if (x.startsWith('-p')) pass = x.slice(2);
      else if (x.startsWith('--user=')) user = x.slice(7); else if (x.startsWith('--password=')) pass = x.slice(11);
    }
    const finish = p => {
      const r = mysqlAuth(dev, user, 'localhost', p, sudo || shell.root);
      if (r !== 'ok') return { out: `ERROR 1045 (28000): Access denied for user '${user}'@'localhost' (using password: ${p ? 'YES' : 'NO'})` };
      shell.sql = new MySQLClient(shell, dev, user);
      return { out: shell.sql.banner() };
    };
    if (askPass) { shell.await = p => finish(p); return { out: 'Enter password: ', hide: true }; }
    return finish(pass);
  }
  function secureInstall(shell, sudo) {
    const dev = shell.dev; const m = dev.apps.mysql;
    if (!m) return { out: 'mysql_secure_installation: command not found' };
    if (!sudo) return { out: 'ERROR 1698 (28000): Access denied for user \'root\'@\'localhost\'' };
    const steps = [
      ['NOTE: RUNNING ALL PARTS OF THIS SCRIPT IS RECOMMENDED FOR ALL MariaDB\n      SERVERS IN PRODUCTION USE!  PLEASE READ EACH STEP CAREFULLY!\n\nEnter current password for root (enter for none): ', null, true],
      ['OK, successfully used password, moving on...\n\nSwitch to unix_socket authentication [Y/n] ', null],
      ['Change the root password? [Y/n] ', 'chg'],
      ['Remove anonymous users? [Y/n] ', null],
      ['Disallow root login remotely? [Y/n] ', null],
      ['Remove test database and access to it? [Y/n] ', null],
      ['Reload privilege tables now? [Y/n] ', null]
    ];
    let i = 0;
    const next = () => {
      const [q] = steps[i];
      shell.await = ans => {
        if (steps[i][1] === 'chg' && !/^n/i.test(ans)) {
          shell.await = p1 => { shell.await = p2 => { if (p1 !== p2) return { out: 'Sorry, passwords do not match.' }; m.users['root@localhost'].pass = p1; m.users['root@localhost'].socket = false; i++; return { out: 'Password updated successfully!\nReloading privilege tables..\n ... Success!\n\n' + more() }; }; return { out: 'Re-enter new password: ', hide: true }; };
          return { out: 'New password: ', hide: true };
        }
        i++; return { out: (i > 1 ? ' ... Success!\n\n' : '') + more() };
      };
      return q;
    };
    const more = () => i < steps.length ? next() : (shell.await = null, 'Cleaning up...\n\nAll done!  If you\'ve completed all of the above steps, your MariaDB\ninstallation should now be secure.\n\nThanks for using MariaDB!');
    return { out: next(), hide: true };
  }

  // ---------------------------------------------------------------- Web / HTTP
  function parseUrl(u) {
    const m = String(u).trim().match(/^(?:(https?):\/\/)?([^/:]+)(?::(\d+))?(\/.*)?$/i);
    if (!m) return null;
    return { proto: (m[1] || 'http').toLowerCase(), host: m[2], port: m[3] ? +m[3] : ((m[1] || '').toLowerCase() === 'https' ? 443 : 80), path: m[4] || '/' };
  }
  function resolveHost(net, client, host) {
    if (validIP(host)) return { ip: host, trace: [] };
    const hf = (client.fs['/etc/hosts'] || client.fs['C:\\Windows\\System32\\drivers\\etc\\hosts'] || '').split('\n').map(l => l.trim().split(/\s+/)).find(p => p.slice(1).some(x => x.toLowerCase() === host.toLowerCase()));
    if (hf && validIP(hf[0])) return { ip: hf[0], trace: [] };
    return net.resolve(client.id, host);
  }
  async function http(net, client, url, form, sess) {
    const u = parseUrl(url); if (!u) return page('Adresse invalide', `<p>L’adresse « ${esc(url)} » n’est pas valide.</p>`, 'error');
    const traces = [];
    const r = resolveHost(net, client, u.host); traces.push(r.trace);
    if (!r.ip) return Object.assign(page('Serveur introuvable', `<h2>Hmm. Impossible de trouver ce site.</h2><p>Impossible de trouver l’adresse IP du serveur de <b>${esc(u.host)}</b>.</p><ul><li>Vérifie le serveur DNS configuré sur ce poste (${esc(client.dns || 'aucun')}).</li><li>Vérifie l’enregistrement DNS sur le serveur.</li></ul><code>DNS_PROBE_FINISHED_NXDOMAIN</code>`, 'error'), { traces });
    const t = net.tcpConnect(client.id, r.ip, u.port); traces.push(t.trace);
    if (t.status !== 'open') return Object.assign(page('Connexion impossible', `<h2>Ce site est inaccessible</h2><p><b>${esc(u.host)}</b> ${t.status === 'closed' ? 'n’autorise pas la connexion (aucun service web sur le port ' + u.port + ').' : 'met trop de temps à répondre.'}</p><code>${t.status === 'closed' ? 'ERR_CONNECTION_REFUSED' : 'ERR_CONNECTION_TIMED_OUT'}</code>`, 'error'), { traces });
    const srv = net.devices[t.targetDeviceId] || net.findByIP(r.ip);
    const res = await serve(net, srv, client, u, form || null, sess || {});
    res.traces = traces.concat(res.traces2 || []); res.url = `${u.proto}://${u.host}${u.port !== 80 && u.port !== 443 ? ':' + u.port : ''}${res.path || u.path}`;
    return res;
  }
  function page(title, body, kind) { return { title, html: `<div class="wp ${kind || ''}">${body}</div>` }; }

  async function serve(net, srv, client, u, form, sess) {
    const a = srv.apps || {}; const path = u.path.replace(/\/+$/, '') || '/';
    if (u.port === 8006 && srv.os && srv.os.id === 'proxmox') return pveWeb(net, srv, path, form, sess);
    if (/^\/glpi/i.test(path)) {
      if (!a.glpi) return page('404 Not Found', '<h1>Not Found</h1><p>The requested URL was not found on this server.</p><hr><i>Apache/2.4.58 (Ubuntu) Server</i>');
      if (!a.php) return { title: 'index.php', html: `<pre class="raw">&lt;?php\n/**\n * GLPI - Gestionnaire Libre de Parc Informatique\n */\ndefine('GLPI_ROOT', __DIR__);\ninclude(GLPI_ROOT . "/inc/includes.php");</pre><p class="hint">PHP n’est pas installé : le serveur web renvoie le code source au lieu de l’exécuter.</p>` };
      return GLPI.route(net, srv, client, path, form, sess);
    }
    if (/^\/phpmyadmin/i.test(path)) {
      if (!a.phpmyadmin) return page('404 Not Found', '<h1>Not Found</h1><p>The requested URL was not found on this server.</p>');
      return PMA.route(net, srv, path, form, sess);
    }
    if (/^\/(info|phpinfo)\.php$/i.test(path)) {
      if (!a.php) return { title: 'info.php', html: '<pre class="raw">&lt;?php phpinfo(); ?&gt;</pre>' };
      return { title: 'PHP 8.3.6 - phpinfo()', html: `<div class="phpinfo"><h1>PHP Version 8.3.6</h1><table>${[['System', 'Linux ' + srv.name + ' x86_64'], ['Server API', 'Apache 2.0 Handler'], ['Loaded Configuration File', '/etc/php/8.3/apache2/php.ini'], ['memory_limit', '128M'], ['upload_max_filesize', '2M'], ['mysqli', a.mysql ? 'enabled' : 'disabled'], ['pdo_mysql', a.mysql ? 'enabled' : 'disabled'], ['Server', 'SERVER_ADDR ' + srv.ip]].map(([k, v]) => `<tr><td class="k">${k}</td><td>${esc(v)}</td></tr>`).join('')}</table></div>` };
    }
    // static
    // Page par défaut selon le logiciel web réellement en place (IIS vs Apache) ; repli sur la famille d'OS.
    const osFamWin = srv.os && G.NLOS && G.NLOS.OS[srv.os.id] && G.NLOS.OS[srv.os.id].family === 'win';
    const win = a.web ? a.web.kind === 'iis' : osFamWin;
    const file = srv.fs['/var/www/html' + (path === '/' ? '/index.html' : path)] || srv.fs['C:\\inetpub\\wwwroot' + (path === '/' ? '\\iisstart.htm' : path.replace(/\//g, '\\'))];
    if (file) return { title: (file.match(/<title>([^<]*)/i) || file.match(/<h1>([^<]*)/i) || [0, srv.name])[1], html: `<div class="userpage">${file}</div>` };
    if (path === '/' && win) return { title: 'IIS Windows Server', html: '<div class="iis"><div class="iislogo">Internet Information Services</div><p>Bienvenue — le rôle Serveur Web (IIS) fonctionne sur ' + esc(srv.name) + '.</p></div>' };
    if (path === '/') return { title: 'Apache2 Ubuntu Default Page: It works', html: `<div class="apache"><div class="ahead">Apache2 Default Page</div><div class="abody"><b>It works!</b><p>This is the default welcome page used to test the correct operation of the Apache2 server after installation on ${esc(srv.name)}.</p><p>Fichier : <code>/var/www/html/index.html</code> — modifie-le avec <code>sudo nano /var/www/html/index.html</code>.</p></div></div>` };
    return page('404 Not Found', `<h1>Not Found</h1><p>The requested URL ${esc(path)} was not found on this server.</p><hr><i>${win ? 'Microsoft-IIS/10.0' : 'Apache/2.4.58 (Ubuntu)'} Server at ${esc(srv.ip)} Port 80</i>`);
  }

  async function curl(net, client, url) {
    const res = await http(net, client, url, null, {});
    if (/Connexion impossible|Serveur introuvable/.test(res.title)) {
      const u = parseUrl(url) || {};
      return { out: res.title === 'Serveur introuvable' ? `curl: (6) Could not resolve host: ${u.host}` : `curl: (7) Failed to connect to ${u.host} port ${u.port}: Connection refused`, traces: res.traces };
    }
    const txt = res.html.replace(/<pre[^>]*>/g, '').replace(/<\/(p|h\d|div|tr|li)>/g, '\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\n{3,}/g, '\n\n').trim();
    return { out: txt, traces: res.traces };
  }

  // ---------------------------------------------------------------- GLPI
  const GLPI_STATUS = { 1: 'Nouveau', 2: 'En cours (attribué)', 3: 'En cours (planifié)', 4: 'En attente', 5: 'Résolu', 6: 'Clos' };
  const GLPI_PRIO = { 1: 'Très basse', 2: 'Basse', 3: 'Moyenne', 4: 'Haute', 5: 'Très haute', 6: 'Majeure' };
  const GLPI = {
    shell(title, body, user) {
      const menu = [['Parc', [['Ordinateurs', '/glpi/front/computer.php'], ['Matériels réseau', '/glpi/front/networkequipment.php']]], ['Assistance', [['Tickets', '/glpi/front/ticket.php'], ['Créer un ticket', '/glpi/front/ticket.form.php']]], ['Outils', [['Découverte réseau', '/glpi/front/discovery.php']]], ['Administration', [['Utilisateurs', '/glpi/front/user.php']]]];
      return { title: title + ' - GLPI', html: `<div class="glpi"><aside><div class="glogo">GLPI</div>${menu.map(([h, it]) => `<div class="gm"><div class="gmh">${h}</div>${it.map(([l, p]) => `<a data-nav="${p}">${l}</a>`).join('')}</div>`).join('')}</aside><main><header><a data-nav="/glpi/front/central.php">Accueil</a><span class="gu">${esc(user)} · <a data-nav="/glpi/front/logout.php">Déconnexion</a></span></header><section><h2>${esc(title)}</h2>${body}</section></main></div>` };
    },
    table(cols, rows) { return `<table class="gt"><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map(r => `<tr>${r.map(v => `<td>${v}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${cols.length}" class="empty">Aucun élément trouvé</td></tr>`}</tbody></table>`; },
    async q(srv, sql, params) {
      const db = await getDb(srv, srv.apps.glpi.db);
      const st = db.prepare(sql); if (params) st.bind(params);
      const rows = []; while (st.step()) rows.push(st.getAsObject()); st.free();
      srv.apps.mysql.dbs[srv.apps.glpi.db] = srv.apps.mysql.dbs[srv.apps.glpi.db] || '';
      return rows;
    },
    async route(net, srv, client, path, form, sess) {
      const g = srv.apps.glpi; const key = srv.id;
      if (!g.installed) return this.install(net, srv, path, form, sess);
      if (!srv.apps.mysql || srv.apps.mysql.running === false) return page('GLPI', '<div class="gerr"><b>Erreur :</b> la connexion à la base de données a échoué (SQLSTATE[HY000] [2002] Connection refused). Le service MySQL/MariaDB est-il démarré ?</div>');
      sess.glpi = sess.glpi || {};
      if (/logout/.test(path)) { delete sess.glpi[key]; return this.login(''); }
      if (!sess.glpi[key]) {
        if (form && form._form === 'login') {
          const u = await this.q(srv, 'SELECT * FROM glpi_users WHERE name=?', [form.login || '']);
          if (u[0] && u[0].password === form.password) { sess.glpi[key] = u[0].name; path = '/glpi/front/central.php'; }
          else return this.login('Identifiant ou mot de passe incorrect');
        } else return this.login('');
      }
      const user = sess.glpi[key];
      const p = path.replace(/^\/glpi/i, '') || '/';
      if (p === '/' || /central/.test(p)) {
        const [c] = await this.q(srv, 'SELECT COUNT(*) n FROM glpi_computers'); const [n] = await this.q(srv, 'SELECT COUNT(*) n FROM glpi_networkequipments');
        const st = await this.q(srv, 'SELECT status, COUNT(*) n FROM glpi_tickets GROUP BY status');
        const tk = id => (st.find(s => s.status === id) || { n: 0 }).n;
        return this.shell('Tableau de bord', `<div class="gcards"><div class="gc"><b>${c.n}</b>Ordinateurs</div><div class="gc"><b>${n.n}</b>Matériels réseau</div><div class="gc warn"><b>${tk(1)}</b>Tickets nouveaux</div><div class="gc"><b>${tk(2) + tk(3)}</b>Tickets en cours</div><div class="gc ok"><b>${tk(5) + tk(6)}</b>Tickets résolus/clos</div></div>${g.warn ? '<div class="gwarn">Pour des raisons de sécurité, veuillez supprimer le fichier : install/install.php — et changer les mots de passe des comptes par défaut (glpi, tech, normal, post-only).</div>' : ''}<p class="hint">Astuce : lance <a data-nav="/glpi/front/discovery.php">Outils › Découverte réseau</a> pour inventorier automatiquement les équipements joignables depuis ce serveur.</p>`, user);
      }
      if (/computer\.php/.test(p)) {
        const rows = await this.q(srv, 'SELECT * FROM glpi_computers ORDER BY name');
        return this.shell('Ordinateurs', this.table(['Nom', 'Système d’exploitation', 'Adresse IP', 'Adresse MAC', 'Type', 'Dernière modification'], rows.map(r => [esc(r.name), esc(r.os), esc(r.ip), esc(r.mac), esc(r.type), esc(r.date_mod)])), user);
      }
      if (/networkequipment/.test(p)) {
        const rows = await this.q(srv, 'SELECT * FROM glpi_networkequipments ORDER BY name');
        return this.shell('Matériels réseau', this.table(['Nom', 'Modèle', 'Adresse IP', 'Adresse MAC', 'Ports', 'Dernière modification'], rows.map(r => [esc(r.name), esc(r.model), esc(r.ip), esc(r.mac), esc(r.ports), esc(r.date_mod)])), user);
      }
      if (/discovery/.test(p)) {
        let res = '';
        if (form && form._form === 'disc') {
          const found = []; const traces = [];
          for (const d of Object.values(net.devices)) {
            if (d.id === srv.id) continue;
            const ifs = net.l3Ifaces(d).filter(i => i.ip);
            for (const i of ifs) {
              const r = net.ping(srv.id, i.ip); traces.push(r.trace);
              if (r.status === 'reply') { found.push({ d, ip: i.ip, mac: i.mac }); break; }
            }
          }
          const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
          const db = await getDb(srv, g.db);
          // include the server itself
          found.push({ d: srv, ip: srv.ip, mac: srv.ports[srv.portOrder[0]].mac });
          for (const f of found) {
            if (NL.isHost(f.d.type)) {
              db.run('DELETE FROM glpi_computers WHERE name=?', [f.d.name]);
              const osn = f.d.os && f.d.os.installed ? G.NLOS.OS[f.d.os.id].name : 'Inconnu';
              db.run('INSERT INTO glpi_computers(name,os,ip,mac,type,date_mod) VALUES (?,?,?,?,?,?)', [f.d.name, osn, f.ip, f.mac, f.d.type === 'server' ? 'Serveur' : f.d.type === 'laptop' ? 'Portable' : 'Poste de travail', now]);
            } else {
              db.run('DELETE FROM glpi_networkequipments WHERE name=?', [f.d.name]);
              db.run('INSERT INTO glpi_networkequipments(name,model,ip,mac,ports,date_mod) VALUES (?,?,?,?,?,?)', [f.d.name, f.d.type === 'router' ? 'Cisco ISR 2911' : 'Cisco Catalyst 2960-24TT', f.ip, f.mac, f.d.portOrder.length, now]);
            }
          }
          srv.apps.mysql.dbs[g.db] = srv.apps.mysql.dbs[g.db] || '';
          const unreachable = Object.values(net.devices).filter(d => d.id !== srv.id && !found.some(f => f.d.id === d.id));
          res = `<div class="gok">${found.length} équipement(s) découvert(s) et inventorié(s).</div>` + (unreachable.length ? `<div class="gwarn">Non joignables depuis ${esc(srv.name)} (pas d’IP, pas de route ou pare-feu) : ${unreachable.map(d => esc(d.name)).join(', ')}</div>` : '');
          const out = this.shell('Découverte réseau', res + this.discForm(), user); out.traces2 = traces; return out;
        }
        return this.shell('Découverte réseau', this.discForm(), user);
      }
      if (/ticket\.form/.test(p)) {
        if (form && form._form === 'ticket') {
          if (!form.name) return this.shell('Nouveau ticket', '<div class="gerr">Le champ Titre est obligatoire.</div>' + this.ticketForm(form), user);
          const db = await getDb(srv, g.db);
          db.run('INSERT INTO glpi_tickets(name,content,status,priority,type,requester,assign,date,date_mod) VALUES (?,?,?,?,?,?,?,?,?)', [form.name, form.content || '', 1, +form.priority || 3, form.type || 'Incident', user, '', new Date().toISOString().slice(0, 16).replace('T', ' '), new Date().toISOString().slice(0, 16).replace('T', ' ')]);
          srv.apps.mysql.dbs[g.db] = srv.apps.mysql.dbs[g.db] || '';
          return this.route(net, srv, client, '/glpi/front/ticket.php', null, sess);
        }
        const id = (p.match(/id=(\d+)/) || [])[1];
        if (id) {
          if (form && form._form === 'tupd') { const db = await getDb(srv, g.db); db.run('UPDATE glpi_tickets SET status=?, assign=?, solution=?, date_mod=? WHERE id=?', [+form.status, form.assign || '', form.solution || '', new Date().toISOString().slice(0, 16).replace('T', ' '), +id]); }
          const [t] = await this.q(srv, 'SELECT * FROM glpi_tickets WHERE id=?', [+id]);
          if (!t) return this.shell('Ticket', '<div class="gerr">Élément introuvable</div>', user);
          const techs = await this.q(srv, "SELECT name FROM glpi_users");
          return this.shell(`Ticket n°${t.id} — ${t.name}`, `<div class="gtk"><p><b>Demandeur :</b> ${esc(t.requester)} · <b>Type :</b> ${esc(t.type)} · <b>Priorité :</b> ${GLPI_PRIO[t.priority]} · <b>Ouvert le :</b> ${esc(t.date)}</p><div class="gdesc">${esc(t.content).replace(/\n/g, '<br>')}</div>
            <form data-form="tupd" data-action="/glpi/front/ticket.form.php?id=${t.id}"><label>Statut <select name="status">${Object.entries(GLPI_STATUS).map(([k, v]) => `<option value="${k}" ${+k === t.status ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
            <label>Attribué à <select name="assign"><option value="">—</option>${techs.map(u => `<option ${u.name === t.assign ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label>
            <label>Solution <textarea name="solution" rows="3">${esc(t.solution || '')}</textarea></label><button>Mettre à jour</button></form></div>`, user);
        }
        return this.shell('Nouveau ticket', this.ticketForm({}), user);
      }
      if (/ticket\.php/.test(p)) {
        const rows = await this.q(srv, 'SELECT * FROM glpi_tickets ORDER BY id DESC');
        return this.shell('Tickets', `<p><a class="gbtn" data-nav="/glpi/front/ticket.form.php">+ Ajouter</a></p>` + this.table(['ID', 'Titre', 'Statut', 'Priorité', 'Demandeur', 'Attribué à', 'Date'], rows.map(r => [r.id, `<a data-nav="/glpi/front/ticket.form.php?id=${r.id}">${esc(r.name)}</a>`, `<span class="st s${r.status}">${GLPI_STATUS[r.status]}</span>`, GLPI_PRIO[r.priority], esc(r.requester), esc(r.assign), esc(r.date)])), user);
      }
      if (/user\.php/.test(p)) {
        if (form && form._form === 'user' && form.name) { const db = await getDb(srv, g.db); db.run('INSERT INTO glpi_users(name,password,profile,realname) VALUES (?,?,?,?)', [form.name, form.password || '', form.profile || 'Self-Service', form.realname || '']); }
        if (form && form._form === 'pw' && form.password) { const db = await getDb(srv, g.db); db.run('UPDATE glpi_users SET password=? WHERE name=?', [form.password, form.name]); g.warn = false; }
        const rows = await this.q(srv, 'SELECT * FROM glpi_users ORDER BY id');
        return this.shell('Utilisateurs', this.table(['Identifiant', 'Nom', 'Profil', 'Mot de passe'], rows.map(r => [esc(r.name), esc(r.realname), esc(r.profile), `<form data-form="pw" data-action="/glpi/front/user.php" class="inl"><input type="hidden" name="name" value="${esc(r.name)}"><input name="password" type="password" placeholder="nouveau"><button>OK</button></form>`])) +
          `<h3>Ajouter un utilisateur</h3><form data-form="user" data-action="/glpi/front/user.php" class="grow"><input name="name" placeholder="Identifiant"><input name="realname" placeholder="Nom complet"><input name="password" type="password" placeholder="Mot de passe"><select name="profile"><option>Self-Service</option><option>Technician</option><option>Admin</option><option>Super-Admin</option></select><button>Ajouter</button></form>`, user);
      }
      return this.shell('Page introuvable', '<p>Page introuvable.</p>', user);
    },
    discForm() { return `<form data-form="disc" data-action="/glpi/front/discovery.php"><p>La découverte envoie un ping depuis ce serveur vers chaque adresse IP du réseau, puis inventorie les équipements qui répondent (ordinateurs, routeurs, switchs), comme le ferait GLPI Agent / NetDiscovery.</p><button>Lancer la découverte</button></form>`; },
    ticketForm(f) { return `<form data-form="ticket" data-action="/glpi/front/ticket.form.php" class="gform"><label>Type <select name="type"><option>Incident</option><option>Demande</option></select></label><label>Titre <input name="name" value="${esc(f.name || '')}"></label><label>Description <textarea name="content" rows="5">${esc(f.content || '')}</textarea></label><label>Priorité <select name="priority">${Object.entries(GLPI_PRIO).map(([k, v]) => `<option value="${k}" ${k === '3' ? 'selected' : ''}>${v}</option>`).join('')}</select></label><button>Ajouter</button></form>`; },
    login(err) { return { title: 'GLPI - Authentification', path: '/glpi/index.php', html: `<div class="glogin"><div class="glogo big">GLPI</div><form data-form="login" data-action="/glpi/front/login.php"><h3>Connexion à votre compte</h3>${err ? `<div class="gerr">${err}</div>` : ''}<label>Identifiant<input name="login" autocomplete="off"></label><label>Mot de passe<input name="password" type="password"></label><button>Se connecter</button></form><small>GLPI Copyright (C) 2015-2026 Teclib' and contributors</small></div>` }; },
    async install(net, srv, path, form, sess) {
      const g = srv.apps.glpi; g.step = g.step || 0;
      const wrap = (t, b) => ({ title: 'GLPI Setup', path: '/glpi/install/install.php', html: `<div class="ginst"><div class="glogo big">GLPI SETUP</div><div class="gibox"><h3>${t}</h3>${b}</div></div>` });
      let f = form || {};
      if (f._form && f._form !== 'i' + g.step) f = {}; // formulaire d'une autre étape (retour arrière / rechargement)
      if (f._form === 'i0') g.step = 1;
      else if (f._form === 'i1') g.step = f.accept ? 2 : 1;
      else if (f._form === 'i2') g.step = 3;
      else if (f._form === 'i3') g.step = 4;
      else if (f._form === 'i4') {
        const host = (f.host || '').trim(); const u = (f.user || '').trim();
        const local = host === 'localhost' || host === '127.0.0.1' || host === srv.ip;
        if (!local) return wrap('Étape 1 — Configuration de la connexion à la base de données', `<div class="gerr">SQLSTATE[HY000] [2002] Impossible de se connecter à ${esc(host)} (dans ce labo, la base de données doit être sur le même serveur : <b>localhost</b>).</div>` + this.dbForm(f));
        const r = mysqlAuth(srv, u, 'localhost', f.password || '', false);
        if (r === 'down') return wrap('Étape 1', '<div class="gerr">Le serveur MySQL/MariaDB ne répond pas. Démarre le service.</div>' + this.dbForm(f));
        if (r !== 'ok') return wrap('Étape 1 — Configuration de la connexion à la base de données', `<div class="gerr">Impossible de se connecter à la base de données<br>Le serveur a répondu : Access denied for user '${esc(u)}'@'localhost'${u === 'root' && srv.apps.mysql.users['root@localhost'].socket ? '<br><br><i>Sous MariaDB, root utilise l’authentification unix_socket : crée un utilisateur dédié (ex : glpi) avec CREATE USER et GRANT dans la console mysql.</i>' : ''}</div>` + this.dbForm(f));
        g.dbuser = u; g.step = 5;
      } else if (f._form === 'i5') {
        const ctx = { dev: srv, user: g.dbuser, host: 'localhost', db: null, version: '' };
        let name = f.db;
        if (f.newdb && f.newdb.trim()) { const r = await mysqlExec(ctx, 'CREATE DATABASE ' + f.newdb.trim()); if (r.error) return wrap('Étape 2', `<div class="gerr">${esc(r.out)}</div>` + await this.dbChoice(srv)); name = f.newdb.trim(); }
        if (!name) return wrap('Étape 2', '<div class="gerr">Choisis ou crée une base de données.</div>' + await this.dbChoice(srv));
        const r = await mysqlExec(ctx, 'USE ' + name); if (r.error) return wrap('Étape 2', `<div class="gerr">${esc(r.out)}</div>` + await this.dbChoice(srv));
        g.db = name;
        const db = await getDb(srv, name);
        db.run(`CREATE TABLE IF NOT EXISTS glpi_users(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, password TEXT, profile TEXT, realname TEXT, email TEXT);
          CREATE TABLE IF NOT EXISTS glpi_computers(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, serial TEXT, os TEXT, ip TEXT, mac TEXT, type TEXT, location TEXT, date_mod TEXT);
          CREATE TABLE IF NOT EXISTS glpi_networkequipments(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, model TEXT, ip TEXT, mac TEXT, ports INTEGER, date_mod TEXT);
          CREATE TABLE IF NOT EXISTS glpi_tickets(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, content TEXT, status INTEGER, priority INTEGER, type TEXT, requester TEXT, assign TEXT, solution TEXT, date TEXT, date_mod TEXT);
          CREATE TABLE IF NOT EXISTS glpi_configs(name TEXT PRIMARY KEY, value TEXT);
          INSERT OR IGNORE INTO glpi_users(name,password,profile,realname) VALUES ('glpi','glpi','Super-Admin','Administrateur'),('tech','tech','Technician','Technicien'),('normal','normal','Observer','Normal'),('post-only','postonly','Self-Service','Post only');
          INSERT OR REPLACE INTO glpi_configs VALUES ('version','10.0.16');`);
        srv.apps.mysql.dbs[name] = b64.enc(db.export());
        g.step = 6;
      } else if (f._form === 'i6') g.step = 7;
      else if (f._form === 'i7') { g.installed = true; g.warn = true; g.step = 8; return this.login(''); }

      switch (g.step) {
        case 0: return wrap('Sélectionnez votre langue', `<form data-form="i0" data-action="/glpi/install/install.php"><select name="lang"><option>Français</option><option>English</option></select><button>OK</button></form>`);
        case 1: return wrap('Licence', `<div class="glic">GNU GENERAL PUBLIC LICENSE — Version 3, 29 June 2007<br><br>GLPI est un logiciel libre. Réplique pédagogique NETLAB.</div><form data-form="i1" data-action="/glpi/install/install.php"><label class="chk"><input type="checkbox" name="accept" value="1"> J’ai lu et ACCEPTE les termes de la licence énoncés ci-dessus.</label><button>Continuer</button></form>`);
        case 2: return wrap('Début de l’installation', `<p>Installation ou mise à jour de GLPI</p><form data-form="i2" data-action="/glpi/install/install.php"><button>Installer</button></form>`);
        case 3: {
          const a = srv.apps; const rows = [['Version de PHP', !!a.php, '8.3.6'], ['Extension mysqli', !!a.php && !!a.mysql, a.mysql ? 'chargée' : 'manquante'], ['Extensions ctype, fileinfo, json, mbstring, iconv, zlib, curl, gd, intl', !!a.php, 'chargées'], ['Serveur web', !!a.web, a.web ? (a.web.kind || 'apache') : 'absent'], ['Accès en écriture aux dossiers files/ et config/', true, 'OK'], ['Le dossier racine web est sécurisé', false, 'Recommandé : pointer le DocumentRoot sur /glpi/public']];
          const okAll = rows.slice(0, 5).every(r => r[1]);
          return wrap('Étape 0 — Vérification de la compatibilité de votre environnement', `<table class="gt">${rows.map(r => `<tr><td>${r[0]}</td><td class="${r[1] ? 'okc' : 'koc'}">${r[1] ? '✔' : '⚠'} ${r[2]}</td></tr>`).join('')}</table>` + (okAll ? `<form data-form="i3" data-action="/glpi/install/install.php"><button>Continuer</button></form>` : '<div class="gerr">Prérequis manquants : installe les composants signalés puis recharge la page.</div>'));
        }
        case 4: return wrap('Étape 1 — Configuration de la connexion à la base de données', this.dbForm({ host: 'localhost' }));
        case 5: return wrap('Étape 2 — Test de connexion à la base de données', '<div class="gok">Connexion à la base de données réussie</div>' + await this.dbChoice(srv));
        case 6: return wrap('Étape 3 — Initialisation de la base de données', `<div class="gok">OK — La base a bien été initialisée (base « ${esc(g.db)} »).</div><form data-form="i6" data-action="/glpi/install/install.php"><button>Continuer</button></form>`);
        case 7: return wrap('Étape 5 — L’installation est terminée', `<p>Les identifiants et mots de passe par défaut sont :</p><ul><li><b>glpi/glpi</b> pour le compte administrateur</li><li><b>tech/tech</b> pour le compte technicien</li><li><b>normal/normal</b> pour le compte normal</li><li><b>post-only/postonly</b> pour le compte postonly</li></ul><p>Vous pouvez supprimer ou modifier ces comptes ainsi que les données initiales.</p><form data-form="i7" data-action="/glpi/install/install.php"><button>Utiliser GLPI</button></form>`);
      }
      return wrap('GLPI', '');
    },
    dbForm(f) { return `<form data-form="i4" data-action="/glpi/install/install.php" class="gform"><label>Serveur SQL (MariaDB ou MySQL)<input name="host" value="${esc(f.host || 'localhost')}"></label><label>Utilisateur SQL<input name="user" value="${esc(f.user || '')}"></label><label>Mot de passe SQL<input name="password" type="password"></label><button>Continuer</button></form>`; },
    async dbChoice(srv) {
      const dbs = Object.keys(srv.apps.mysql.dbs).filter(n => { const u = srv.apps.mysql.users[srv.apps.glpi.dbuser + '@localhost']; return u && (u.grants.includes('*') || u.grants.includes(n)); });
      return `<form data-form="i5" data-action="/glpi/install/install.php" class="gform"><p>Veuillez sélectionner une base de données :</p>${dbs.map(n => `<label class="chk"><input type="radio" name="db" value="${esc(n)}"> ${esc(n)}</label>`).join('')}<label class="chk">Créer une nouvelle base ou utiliser une base existante : <input name="newdb" placeholder="glpi"></label><button>Continuer</button></form>`;
    }
  };

  // ---------------------------------------------------------------- phpMyAdmin
  const PMA = {
    async route(net, srv, path, form, sess) {
      sess.pma = sess.pma || {}; const k = srv.id;
      const wrap = b => ({ title: 'phpMyAdmin', path: '/phpmyadmin/', html: `<div class="pma"><div class="pmah">php<b>MyAdmin</b></div>${b}</div>` });
      if (/logout/.test(path)) delete sess.pma[k];
      if (!sess.pma[k]) {
        if (form && form._form === 'pmalogin') {
          const r = mysqlAuth(srv, form.user, 'localhost', form.password, false);
          if (r === 'ok') sess.pma[k] = { user: form.user, db: null };
          else return wrap(this.loginForm(r === 'down' ? 'mysqli::real_connect(): (HY000/2002): Connection refused' : `mysqli::real_connect(): (HY000/1045): Access denied for user '${esc(form.user)}'@'localhost'`));
        } else return wrap(this.loginForm(''));
      }
      const s = sess.pma[k]; const ctx = { dev: srv, user: s.user, host: 'localhost', db: s.db, version: '' };
      const dbm = (path.match(/db=(\w+)/) || [])[1]; if (dbm) { const r = await mysqlExec(ctx, 'USE ' + dbm); if (!r.error) s.db = dbm; }
      let out = '';
      if (form && form._form === 'pmasql' && form.sql) { ctx.db = s.db; const r = await mysqlExec(ctx, form.sql); s.db = ctx.db; out = `<pre class="pmaout ${r.error ? 'err' : ''}">${esc(r.out)}</pre>`; }
      const dbs = (await mysqlExec(Object.assign({}, ctx), 'SHOW DATABASES')).rows || [];
      let tables = '';
      if (s.db) { ctx.db = s.db; const r = await mysqlExec(ctx, 'SHOW TABLES'); tables = (r.rows || []).map(t => `<li>${esc(t[0])}</li>`).join(''); }
      return wrap(`<div class="pmab"><nav>${dbs.map(d => `<a data-nav="/phpmyadmin/index.php?db=${d[0]}" class="${d[0] === s.db ? 'on' : ''}">🛢 ${esc(d[0])}</a>`).join('')}${tables ? `<ul>${tables}</ul>` : ''}<a data-nav="/phpmyadmin/logout">Déconnexion (${esc(s.user)})</a></nav><main><h3>Serveur : localhost${s.db ? ' » Base : ' + esc(s.db) : ''}</h3><form data-form="pmasql" data-action="/phpmyadmin/index.php"><textarea name="sql" rows="5" placeholder="SELECT * FROM ...">${form && form.sql ? esc(form.sql) : ''}</textarea><button>Exécuter</button></form>${out}</main></div>`);
    },
    loginForm(err) { return `<form data-form="pmalogin" data-action="/phpmyadmin/index.php" class="pmal"><h3>Bienvenue dans phpMyAdmin</h3>${err ? `<div class="gerr">${err}</div>` : ''}<label>Utilisateur :<input name="user"></label><label>Mot de passe :<input name="password" type="password"></label><button>Exécuter</button></form>`; }
  };

  // ---------------------------------------------------------------- Proxmox VE
  const PVE_ISOS = ['debian-12.7.0-amd64-netinst.iso', 'ubuntu-24.04.1-live-server-amd64.iso', 'Win2022_FR_x64.iso', 'Win11_24H2_French_x64.iso', 'alpine-virt-3.20.3-x86_64.iso'];
  const PVE_CT = ['debian-12-standard_12.7-1_amd64.tar.zst', 'ubuntu-24.04-standard_24.04-2_amd64.tar.zst', 'alpine-3.20-default_20240908_amd64.tar.xz'];
  function pveNextId(srv) { const ids = srv.pve.vms.map(v => v.id); let i = 100; while (ids.includes(i)) i++; return i; }
  function pveCli(shell, c, a) {
    const srv = shell.dev; const P = srv.pve; const tab = (h, rows) => [h, ...rows].join('\n');
    if (c === 'pveversion') return { out: 'pve-manager/8.2.7/3e0176e6bb2ade3b (running kernel: 6.8.12-1-pve)' };
    if (c === 'pvesm') return { out: tab('Name             Type     Status           Total            Used       Available        %', P.storage.map(s => `${s.id.padEnd(17)}${s.type.padEnd(9)}active    ${String(s.size * 1048576).padStart(14)}   ${String(P.vms.filter(v => v.storage === s.id).reduce((x, v) => x + v.disk, 0) * 1048576).padStart(12)}   ${String((s.size - P.vms.filter(v => v.storage === s.id).reduce((x, v) => x + v.disk, 0)) * 1048576).padStart(12)}   0.00%`)) };
    if (c === 'pvecm') return { out: 'Error: Corosync config \'/etc/pve/corosync.conf\' does not exist - is this node part of a cluster?' };
    const kind = c === 'qm' ? 'qemu' : 'lxc';
    const sub = a[0];
    if (sub === 'list') {
      const L = P.vms.filter(v => v.kind === kind);
      return { out: kind === 'qemu' ? tab('      VMID NAME                 STATUS     MEM(MB)    BOOTDISK(GB) PID', L.map(v => `${String(v.id).padStart(10)} ${v.name.padEnd(20)} ${v.status.padEnd(10)} ${String(v.mem).padStart(7)}    ${String(v.disk).padStart(12)}.00 ${v.status === 'running' ? 4000 + v.id : 0}`)) : tab('VMID       Status     Lock         Name', L.map(v => `${String(v.id).padEnd(11)}${v.status.padEnd(11)}             ${v.name}`)) };
    }
    if (sub === 'create') {
      if (!shell.root) return { out: 'Permission check failed (user != root@pam)' };
      const id = +a[1]; if (!id || id < 100) return { out: '400 Parameter verification failed.\nvmid: invalid format - value must be >= 100' };
      if (P.vms.some(v => v.id === id)) return { out: `unable to create VM ${id} - VM ${id} already exists on node '${srv.name}'` };
      const opt = k => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : null; };
      const vm = { id, kind, name: opt('name') || opt('hostname') || (kind === 'qemu' ? 'VM' : 'CT') + id, mem: +(opt('memory') || 2048), cores: +(opt('cores') || 1), disk: +((opt('scsi0') || opt('rootfs') || 'local-lvm:32').split(':')[1] || 32), storage: 'local-lvm', status: 'stopped', iso: opt('cdrom') || a[2] || '', net: 'vmbr0' };
      P.vms.push(vm); return { out: kind === 'lxc' ? `extracting archive '${a[2] || PVE_CT[0]}'\nTotal bytes read: 524288000 (500MiB, 100MiB/s)\nCreating SSH host key 'ssh_host_ed25519_key'\nDetected OS distribution 'debian'` : `Formatting '/dev/pve/vm-${id}-disk-0', fmt=raw size=${vm.disk}G\nLogical volume "vm-${id}-disk-0" created.`, changed: true };
    }
    const vm = P.vms.find(v => v.id === +a[1] && v.kind === kind);
    if (['start', 'stop', 'shutdown', 'destroy', 'config', 'status', 'reboot'].includes(sub)) {
      if (!vm) return { out: `Configuration file 'nodes/${srv.name}/${kind === 'qemu' ? 'qemu-server' : 'lxc'}/${a[1]}.conf' does not exist` };
      if (sub === 'status') return { out: 'status: ' + vm.status };
      if (sub === 'config') return { out: `cores: ${vm.cores}\nmemory: ${vm.mem}\nname: ${vm.name}\nnet0: virtio=BC:24:11:${vm.id.toString(16).padStart(2, '0')}:0A:01,bridge=${vm.net}\nscsi0: ${vm.storage}:vm-${vm.id}-disk-0,size=${vm.disk}G${vm.iso ? '\nide2: local:iso/' + vm.iso + ',media=cdrom' : ''}` };
      if (!shell.root) return { out: 'Permission check failed' };
      if (sub === 'start') vm.status = 'running'; else if (sub === 'destroy') { if (vm.status === 'running') return { out: `${kind === 'qemu' ? 'VM' : 'CT'} ${vm.id} is running - destroy failed` }; P.vms = P.vms.filter(v => v !== vm); } else if (sub !== 'reboot') vm.status = 'stopped';
      return { out: '', changed: true };
    }
    return { out: `ERROR: unknown command '${c} ${sub || ''}'\nUSAGE: ${c} <COMMAND> [ARGS] [OPTIONS]\n       ${c} list | create <vmid> | start <vmid> | stop <vmid> | destroy <vmid> | config <vmid>` };
  }
  function pveWeb(net, srv, path, form, sess) {
    sess.pve = sess.pve || {}; const k = srv.id; const P = srv.pve;
    const wrap = (b, title) => ({ title: (title || srv.name) + ' - Proxmox Virtual Environment', html: `<div class="pve"><div class="pveh"><b>PROXMOX</b> Virtual Environment 8.2.7 <span>${sess.pve[k] ? 'root@pam · <a data-nav="/logout">Déconnexion</a>' : ''}</span></div>${b}</div>` });
    if (/logout/.test(path)) delete sess.pve[k];
    if (!sess.pve[k]) {
      if (form && form._form === 'pvelogin') { if (form.user === 'root' && form.password === srv.os.rootpass) sess.pve[k] = true; else return wrap(pveLogin('Login failed. Please try again'), 'Login'); }
      else return wrap(pveLogin(''), 'Login');
    }
    if (form && form._form === 'pvecreate') {
      const id = +form.vmid || pveNextId(srv);
      if (P.vms.some(v => v.id === id)) return wrap(pveBody(srv, `<div class="gerr">VM ${id} already exists</div>`));
      P.vms.push({ id, kind: form.kind === 'lxc' ? 'lxc' : 'qemu', name: form.name || 'vm' + id, mem: +form.mem || 2048, cores: +form.cores || 1, disk: +form.disk || 32, storage: 'local-lvm', status: 'stopped', iso: form.iso || '', net: 'vmbr0', ostype: form.ostype });
    }
    if (form && form._form === 'pveact') {
      const vm = P.vms.find(v => v.id === +form.vmid);
      if (vm) { if (form.act === 'start') vm.status = 'running'; else if (form.act === 'stop') vm.status = 'stopped'; else if (form.act === 'destroy' && vm.status !== 'running') P.vms = P.vms.filter(v => v !== vm); }
    }
    return wrap(pveBody(srv, /create/.test(path) ? 'create' : ''));
  }
  function pveLogin(err) { return `<form data-form="pvelogin" data-action="/" class="pvel"><h3>Proxmox VE Login</h3>${err ? `<div class="gerr">${err}</div>` : ''}<label>User name<input name="user" value="root"></label><label>Password<input name="password" type="password"></label><label>Realm<select><option>Linux PAM standard authentication</option></select></label><button>Login</button></form>`; }
  function pveBody(srv, mode) {
    const P = srv.pve; const ram = P.vms.filter(v => v.status === 'running').reduce((x, v) => x + v.mem, 0);
    const tree = `<nav><div>🗄 Datacenter</div><div class="n1">🖥 ${esc(srv.name)}</div>${P.vms.map(v => `<div class="n2 ${v.status}">${v.kind === 'qemu' ? '🖵' : '📦'} ${v.id} (${esc(v.name)})</div>`).join('')}<div class="n2">🗃 local (${esc(srv.name)})</div><div class="n2">🗃 local-lvm (${esc(srv.name)})</div></nav>`;
    let main = `<div class="pvebar"><a class="gbtn" data-nav="/create">Create VM</a> <a class="gbtn" data-nav="/create?ct=1">Create CT</a></div><h3>Node ${esc(srv.name)} — Summary</h3><p>CPU usage : ${Math.min(95, P.vms.filter(v => v.status === 'running').length * 7 + 1)}% · RAM : ${(ram / 1024).toFixed(1)} Gio / 64 Gio · IP : ${esc(srv.ip)}</p>`;
    main += `<table class="gt"><thead><tr><th>ID</th><th>Type</th><th>Nom</th><th>Statut</th><th>RAM</th><th>Cœurs</th><th>Disque</th><th>ISO / Modèle</th><th></th></tr></thead><tbody>${P.vms.map(v => `<tr><td>${v.id}</td><td>${v.kind === 'qemu' ? 'VM' : 'CT'}</td><td>${esc(v.name)}</td><td><span class="st ${v.status === 'running' ? 's5' : 's4'}">${v.status}</span></td><td>${v.mem} Mo</td><td>${v.cores}</td><td>${v.disk} Go</td><td>${esc(v.iso)}</td><td><form data-form="pveact" data-action="/" class="inl"><input type="hidden" name="vmid" value="${v.id}"><select name="act"><option value="start">Start</option><option value="stop">Shutdown</option><option value="destroy">Remove</option></select><button>OK</button></form></td></tr>`).join('') || '<tr><td colspan="9" class="empty">Aucune VM ni conteneur. Clique sur « Create VM ».</td></tr>'}</tbody></table>`;
    if (mode === 'create') main = `<h3>Create: Virtual Machine / Container</h3><form data-form="pvecreate" data-action="/" class="gform"><label>Type<select name="kind"><option value="qemu">Virtual Machine (KVM)</option><option value="lxc">LXC Container</option></select></label><label>VM ID<input name="vmid" value="${pveNextId(srv)}"></label><label>Name<input name="name" value="vm${pveNextId(srv)}"></label><label>ISO image / Template<select name="iso">${[...PVE_ISOS, ...PVE_CT].map(i => `<option>${i}</option>`).join('')}</select></label><label>Guest OS<select name="ostype"><option>Linux 6.x - 2.6 Kernel</option><option>Microsoft Windows 11/2022/2025</option></select></label><label>Disk size (GiB)<input name="disk" value="32"></label><label>Cores<input name="cores" value="2"></label><label>Memory (MiB)<input name="mem" value="2048"></label><label>Bridge<select><option>vmbr0</option></select></label><button>Finish</button></form>`;
    else if (mode) main = mode + main;
    return `<div class="pveb">${tree}<main>${main}</main></div>`;
  }

  G.NLApps = { loadSQL, mysqlEnsure, mysqlExec, mysqlStart, secureInstall, flushDbs, http, curl, getDb, pveCli, fmtTable, esc, b64 };
})(typeof window !== 'undefined' ? window : globalThis);
