/* NETLAB — systèmes d'exploitation simulés : catalogue, installation, invite de commandes Windows, shell Linux */
(function (G) {
  'use strict';
  const NL = G.NL;
  const { validIP, validMask, maskLen, len2mask, n2ip, netN, inNet } = NL;

  // ---------------------------------------------------------------- catalogue
  const OS = {
    win11: { name: 'Windows 11 Pro', short: 'Windows 11', family: 'win', kind: 'desktop', editions: ['Windows 11 Famille', 'Windows 11 Pro', 'Windows 11 Éducation', 'Windows 11 Entreprise'] },
    win10: { name: 'Windows 10 Pro', short: 'Windows 10', family: 'win', kind: 'desktop', editions: ['Windows 10 Famille', 'Windows 10 Pro', 'Windows 10 Éducation', 'Windows 10 Entreprise'] },
    winsrv2022: { name: 'Windows Server 2022', short: 'Win Server 2022', family: 'win', kind: 'server', editions: ['Windows Server 2022 Standard (expérience de bureau)', 'Windows Server 2022 Standard', 'Windows Server 2022 Datacenter (expérience de bureau)', 'Windows Server 2022 Datacenter'] },
    winsrv2025: { name: 'Windows Server 2025', short: 'Win Server 2025', family: 'win', kind: 'server', editions: ['Windows Server 2025 Standard (expérience de bureau)', 'Windows Server 2025 Standard', 'Windows Server 2025 Datacenter (expérience de bureau)', 'Windows Server 2025 Datacenter'] },
    ubuntu: { name: 'Ubuntu 24.04 LTS', short: 'Ubuntu', family: 'linux', distro: 'ubuntu', kind: 'desktop' },
    ubuntusrv: { name: 'Ubuntu Server 24.04 LTS', short: 'Ubuntu Server', family: 'linux', distro: 'ubuntu', kind: 'server' },
    debian: { name: 'Debian 12 (Bookworm)', short: 'Debian 12', family: 'linux', distro: 'debian', kind: 'server' },
    proxmox: { name: 'Proxmox VE 8.2', short: 'Proxmox VE', family: 'linux', distro: 'proxmox', kind: 'server' }
  };

  // ---------------------------------------------------------------- installers
  const pwComplex = p => p.length >= 8 && [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z0-9]/].filter(r => r.test(p)).length >= 3;
  const hostnameOk = h => /^[a-zA-Z0-9][a-zA-Z0-9-]{0,14}$/.test(h);

  function installerSteps(osId, dev) {
    const o = OS[osId]; const S = [];
    if (o.family === 'win') {
      S.push({ kind: 'form', title: 'Installation de Windows', brand: 'win', fields: [
        { key: 'lang', label: 'Langue à installer', type: 'select', options: ['Français (France)', 'English (United States)'] },
        { key: 'kb', label: 'Clavier ou méthode d’entrée', type: 'select', options: ['Français', 'Belge (point)', 'Suisse romand'] }] });
      S.push({ kind: 'select', title: 'Activer Windows', brand: 'win', text: 'Si c’est la première fois que vous installez Windows sur ce PC, vous devez entrer une clé de produit Windows valide.', key: 'key', options: ['Je n’ai pas de clé de produit (activation plus tard)', 'Entrer une clé de produit (non simulé)'], validate:v=>v===1?'L’activation Windows n’est pas simulée. Choisir « Je n’ai pas de clé de produit ».':null });
      S.push({ kind: 'select', title: 'Sélectionnez le système d’exploitation à installer', brand: 'win', key: 'edition', options: o.editions, default: o.kind === 'server' ? 0 : 1 });
      S.push({ kind: 'license', title: 'Avis et termes du contrat de licence', brand: 'win', text: 'TERMES DU CONTRAT DE LICENCE LOGICIEL MICROSOFT (simulation pédagogique NETLAB).\n\nCe système est une réplique simulée destinée à l’entraînement. Aucune licence réelle n’est installée ni requise.' });
      S.push({ kind: 'select', title: 'Quel type d’installation voulez-vous effectuer ?', brand: 'win', key: 'itype', options: ['Personnalisé : installer uniquement Windows (avancé)', 'Mise à niveau : installer Windows et conserver les fichiers'], default: 0, validate: v => v === 1 ? 'La mise à niveau n’est pas possible : aucun Windows n’est présent sur ce disque. Choisissez l’installation personnalisée.' : null });
      S.push({ kind: 'disk', title: 'Où souhaitez-vous installer Windows ?', brand: 'win', size: o.kind === 'server' ? 80 : 64 });
      S.push({ kind: 'progress', title: 'Installation de Windows', brand: 'win', phases: ['Copie des fichiers Windows', 'Préparation des fichiers pour l’installation', 'Installation des fonctionnalités', 'Installation des mises à jour', 'Fin de l’installation'] });
      if (o.kind === 'server') {
        S.push({ kind: 'form', title: 'Personnaliser les paramètres', brand: 'win', text: 'Tapez un mot de passe pour le compte d’administrateur intégré qui peut être utilisé pour vous connecter à cet ordinateur.', fields: [
          { key: 'user', label: 'Nom d’utilisateur', type: 'text', default: 'Administrateur', readonly: true },
          { key: 'pass', label: 'Mot de passe', type: 'password', validate: v => pwComplex(v) ? null : 'Le mot de passe ne répond pas aux exigences de complexité (8 caractères minimum, avec 3 types parmi : minuscules, majuscules, chiffres, symboles).' },
          { key: 'pass2', label: 'Entrer à nouveau le mot de passe', type: 'password', same: 'pass' }] });
        S.push({ kind: 'form', title: 'Nom de l’ordinateur', brand: 'win', text: 'Windows Server reçoit un nom aléatoire (WIN-XXXX). Donne-lui un nom explicite, comme le ferait un administrateur.', fields: [
          { key: 'hostname', label: 'Nom de l’ordinateur', type: 'text', default: 'SRV-' + dev.name.replace(/\D/g, '').padStart(2, '0'), validate: v => hostnameOk(v) ? null : 'Nom NetBIOS invalide (15 caractères max, lettres, chiffres et tirets).' }] });
      } else {
        S.push({ kind: 'select', title: 'Est-ce le bon pays ou la bonne région ?', brand: 'oobe', key: 'region', options: ['France', 'Belgique', 'Suisse', 'Canada', 'Gabon', 'Sénégal', 'Côte d’Ivoire', 'Cameroun'] });
        S.push({ kind: 'select', title: 'Est-ce la bonne disposition de clavier ?', brand: 'oobe', key: 'kb2', options: ['Français', 'Belge (point)', 'Canadien multilingue'] });
        S.push({ kind: 'form', title: 'Nommons votre appareil', brand: 'oobe', fields: [{ key: 'hostname', label: 'Nom de l’appareil', type: 'text', default: 'PC-' + dev.name.replace(/\D/g, '').padStart(2, '0'), validate: v => hostnameOk(v) ? null : '15 caractères maximum, lettres, chiffres et tirets uniquement.' }] });
        S.push({ kind: 'select', title: 'Comment voulez-vous configurer cet appareil ?', brand: 'oobe', key: 'usage', options: ['Configurer pour une utilisation personnelle', 'Configurer pour le travail ou l’établissement scolaire (compte local / domaine)'], default: 1 });
        S.push({ kind: 'form', title: 'Qui va utiliser cet appareil ?', brand: 'oobe', fields: [
          { key: 'user', label: 'Nom d’utilisateur', type: 'text', default: 'Utilisateur', validate: v => v.trim() ? null : 'Nom requis' },
          { key: 'pass', label: 'Mot de passe', type: 'password' },
          { key: 'pass2', label: 'Confirmer le mot de passe', type: 'password', same: 'pass' }] });
        S.push({ kind: 'select', title: 'Choisir les paramètres de confidentialité', brand: 'oobe', key: 'privacy', options: ['Accepter les paramètres recommandés', 'Tout désactiver (diagnostics, localisation, publicité)'], default: 1 });
      }
      S.push({ kind: 'done', brand: 'win', title: o.kind === 'server' ? 'Appuyez sur Ctrl+Alt+Suppr pour déverrouiller' : 'Bienvenue' });
    } else if (o.distro === 'proxmox') {
      S.push({ kind: 'select', title: 'Welcome to Proxmox Virtual Environment', brand: 'pve', key: 'mode', options: ['Install Proxmox VE (Graphical)', 'Install Proxmox VE (Terminal UI)', 'Advanced Options'], validate:v=>v===2?'Les options avancées ne sont pas modélisées. Choisir Graphical ou Terminal UI.':null });
      S.push({ kind: 'license', title: 'END USER LICENSE AGREEMENT (EULA)', brand: 'pve', text: 'Proxmox VE est distribué sous licence GNU AGPL v3. Réplique pédagogique simulée par NETLAB : aucune machine virtuelle réelle n’est créée sur ton ordinateur.' });
      S.push({ kind: 'disk', title: 'Proxmox VE (target harddisk)', brand: 'pve', size: 256, fs: ['ext4', 'xfs', 'zfs (RAID0)'] });
      S.push({ kind: 'form', title: 'Location and Time Zone selection', brand: 'pve', fields: [
        { key: 'country', label: 'Country', type: 'select', options: ['France', 'Belgium', 'Switzerland', 'Canada', 'Gabon'] },
        { key: 'tz', label: 'Time zone', type: 'select', options: ['Europe/Paris', 'Europe/Brussels', 'Africa/Libreville', 'America/Montreal'] },
        { key: 'kb', label: 'Keyboard Layout', type: 'select', options: ['French', 'Belgian', 'Swiss-French'] }] });
      S.push({ kind: 'form', title: 'Administration Password and Email Address', brand: 'pve', fields: [
        { key: 'pass', label: 'Password (root)', type: 'password', validate: v => v.length >= 5 ? null : 'Password is too short (minimum 5 characters).' },
        { key: 'pass2', label: 'Confirm', type: 'password', same: 'pass' },
        { key: 'email', label: 'Email', type: 'text', default: 'admin@lab.local', validate: v => /.+@.+\..+/.test(v) ? null : 'Email address is not valid.' }] });
      S.push({ kind: 'form', title: 'Management Network Configuration', brand: 'pve', fields: [
        { key: 'iface', label: 'Management Interface', type: 'select', options: ['nic0 (GigabitEthernet0) - e1000'] },
        { key: 'fqdn', label: 'Hostname (FQDN)', type: 'text', default: 'pve.lab.local', validate: v => /^[a-z0-9-]+\.[a-z0-9.-]+$/i.test(v) ? null : 'Hostname must be a fully qualified domain name (ex : pve.lab.local).' },
        { key: 'cidr', label: 'IP Address (CIDR)', type: 'text', default: '192.168.1.100/24', validate: v => { const [i, l] = v.split('/'); return validIP(i) && +l >= 1 && +l <= 32 ? null : 'Adresse CIDR invalide.'; } },
        { key: 'gw', label: 'Gateway', type: 'text', default: '192.168.1.1', validate: v => validIP(v) ? null : 'Passerelle invalide.' },
        { key: 'dns', label: 'DNS Server', type: 'text', default: '192.168.1.1', validate: v => validIP(v) ? null : 'DNS invalide.' }] });
      S.push({ kind: 'progress', title: 'Installation', brand: 'pve', phases: ['create partitions', 'create LVM devices', 'extracting base system', 'configuring base system', 'installing Proxmox VE packages', 'make system bootable'] });
      S.push({ kind: 'done', brand: 'pve', title: 'Installation successful!' });
    } else {
      const deb = o.distro === 'debian';
      const srv = o.kind === 'server';
      S.push({ kind: 'form', title: deb ? 'Select a language / Choisir la langue' : 'Willkommen! Bienvenue! Welcome!', brand: deb ? 'debian' : 'ubuntu', fields: [
        { key: 'lang', label: 'Langue', type: 'select', options: ['Français', 'English'] },
        { key: 'kb', label: 'Disposition du clavier', type: 'select', options: ['French', 'French - AZERTY (Macintosh)', 'Belgian', 'Swiss French'] }] });
      if (srv || deb) {
        S.push({ kind: 'form', title: 'Configuration réseau', brand: deb ? 'debian' : 'ubuntu', text: 'Interface ens33 (GigabitEthernet0). Choisis DHCP ou une adresse statique (recommandé pour un serveur).', fields: [
          { key: 'net', label: 'Méthode IPv4', type: 'select', options: ['Automatique (DHCP)', 'Manuelle (statique)'], default: 1 },
          { key: 'ip', label: 'Adresse IP', type: 'text', default: '192.168.1.10', showIf: a => +a.net === 1, validate: (v, a) => +a.net === 1 && !validIP(v) ? 'Adresse IP invalide' : null },
          { key: 'cidr', label: 'Masque (CIDR)', type: 'text', default: '24', showIf: a => +a.net === 1, validate: (v, a) => +a.net === 1 && !(+v >= 1 && +v <= 32) ? 'Préfixe invalide' : null },
          { key: 'gw', label: 'Passerelle', type: 'text', default: '192.168.1.1', showIf: a => +a.net === 1 },
          { key: 'dns', label: 'Serveurs de noms', type: 'text', default: '192.168.1.1', showIf: a => +a.net === 1 }] });
      }
      S.push({ kind: 'disk', title: 'Partitionnement des disques', brand: deb ? 'debian' : 'ubuntu', size: srv ? 40 : 64, fs: ['Assisté - utiliser un disque entier avec LVM', 'Assisté - utiliser un disque entier', 'Manuel'] });
      const prof = [
        { key: 'fullname', label: 'Votre nom', type: 'text', default: 'Administrateur Lab' },
        { key: 'hostname', label: 'Nom du serveur', type: 'text', default: (srv ? 'srv' : 'pc') + '-' + dev.name.toLowerCase().replace(/\D/g, '').padStart(2, '0'), validate: v => /^[a-z0-9][a-z0-9-]*$/.test(v) ? null : 'Nom invalide (minuscules, chiffres, tirets)' },
        { key: 'user', label: 'Nom d’utilisateur', type: 'text', default: 'admin', validate: v => /^[a-z_][a-z0-9_-]*$/.test(v) ? null : 'Nom d’utilisateur invalide (minuscules)' },
        { key: 'pass', label: 'Mot de passe', type: 'password', validate: v => v.length >= 4 ? null : 'Mot de passe trop court' },
        { key: 'pass2', label: 'Confirmer le mot de passe', type: 'password', same: 'pass' }];
      if (deb) prof.unshift({ key: 'rootpass', label: 'Mot de passe du superutilisateur (root)', type: 'password', validate: v => v.length >= 4 ? null : 'Mot de passe root trop court' });
      S.push({ kind: 'form', title: deb ? 'Créer les utilisateurs et choisir les mots de passe' : 'Configuration du profil', brand: deb ? 'debian' : 'ubuntu', fields: prof });
      if (srv) S.push({ kind: 'checks', title: deb ? 'Sélection des logiciels' : 'Configuration SSH et logiciels', brand: deb ? 'debian' : 'ubuntu', key: 'pkgs', options: deb
        ? [['desktop', 'Environnement de bureau GNOME', false], ['ssh', 'serveur SSH', true], ['web', 'serveur web (Apache)', false], ['std', 'utilitaires usuels du système', true]]
        : [['ssh', 'Installer le serveur OpenSSH', true], ['docker', 'docker (snap)', false]] });
      S.push({ kind: 'progress', title: 'Installation du système', brand: deb ? 'debian' : 'ubuntu', phases: ['Partitionnement', 'Installation du système de base', 'Configuration de l’APT', 'Sélection et installation des logiciels', 'Installation du programme de démarrage GRUB', 'Fin de l’installation'] });
      S.push({ kind: 'done', brand: deb ? 'debian' : 'ubuntu', title: 'Installation terminée — redémarrage' });
    }
    return S;
  }

  function applyInstall(net, dev, osId, a) {
    const o = OS[osId];
    dev.os = { id: osId, installed: true, edition: o.editions ? o.editions[a.edition || 0] : o.name, user: a.user || (o.family === 'win' ? 'Administrateur' : 'admin'), pass: a.pass || '', rootpass: a.rootpass || a.pass || '', core: false };
    if (o.family === 'win' && o.kind === 'server') dev.os.core = !/bureau/.test(dev.os.edition);
    if (a.hostname) dev.name = a.hostname;
    dev.installSettings={language:a.lang||0,keyboard:a.kb||0,region:a.region||0};
    dev.disk={sizeGB:osId==='proxmox'?256:o.kind==='server'?(o.family==='win'?80:40):64,scheme:'GPT',filesystem:o.family==='win'?'NTFS':osId==='proxmox'?['ext4','xfs','zfs'][+a.fs||0]:'ext4',layout:o.family==='win'?'EFI / système / Windows':osId==='proxmox'?'EFI / Proxmox / stockage':(+a.fs===1?'Partition racine':'LVM')};
    if (osId === 'proxmox') {
      dev.name = a.fqdn.split('.')[0]; dev.os.domain = a.fqdn.split('.').slice(1).join('.');
      const [ip, l] = a.cidr.split('/'); Object.assign(dev, { ipMode: 'static', ip, mask: len2mask(+l), gw: a.gw, dns: a.dns });
      dev.os.user = 'root'; dev.apps.ssh = { running: true }; dev.apps.web = { running: true, kind: 'pve' };
      dev.pve = { vms: [], storage: [{ id: 'local', type: 'dir', size: 100 }, { id: 'local-lvm', type: 'lvmthin', size: 150 }] };
    }
    if (o.family === 'linux' && a.net !== undefined) {
      if (+a.net === 1) Object.assign(dev, { ipMode: 'static', ip: a.ip, mask: len2mask(+a.cidr), gw: a.gw, dns: a.dns });
      else dev.ipMode = 'dhcp';
    }
    if (a.pkgs) { dev.os.desktop=!!a.pkgs.desktop; if (a.pkgs.ssh) dev.apps.ssh = { running: true }; if (a.pkgs.web) dev.apps.web = { running: true, kind: 'apache' }; }
    dev.fs = defaultFs(dev);
    if (dev.ipMode === 'dhcp') net.dhcpRenew(dev.id);
    net.recompute();
  }
  function quickInstall(net, dev, osId) {
    const o = OS[osId];
    const num = dev.name.replace(/\D/g, '').padStart(2, '0');
    const a = o.family === 'win'
      ? { edition: o.kind === 'server' ? 0 : 1, user: o.kind === 'server' ? 'Administrateur' : 'Utilisateur', pass: 'P@ssw0rd', hostname: (o.kind === 'server' ? 'SRV-' : 'PC-') + num }
      : osId === 'proxmox' ? { pass: 'P@ssw0rd', fqdn: 'pve' + num + '.lab.local', cidr: '192.168.1.' + (100 + (+num % 100)) + '/24', gw: '192.168.1.1', dns: '192.168.1.1' }
        : { user: 'admin', pass: 'admin', rootpass: 'root', hostname: (o.kind === 'server' ? 'srv-' : 'pc-') + num, pkgs: o.kind === 'server' ? { ssh: true } : null };
    applyInstall(net, dev, osId, a);
  }

  function defaultFs(dev) {
    const o = OS[dev.os.id]; const fs = {};
    if (o.family === 'linux') {
      fs['/etc/hostname'] = dev.name + '\n';
      fs['/etc/os-release'] = `PRETTY_NAME="${o.name}"\nNAME="${o.distro === 'debian' ? 'Debian GNU/Linux' : o.distro === 'proxmox' ? 'Debian GNU/Linux (Proxmox VE)' : 'Ubuntu'}"\nVERSION_ID="${o.distro === 'ubuntu' ? '24.04' : '12'}"\nID=${o.distro === 'ubuntu' ? 'ubuntu' : 'debian'}\n`;
      fs['/etc/hosts'] = `127.0.0.1\tlocalhost\n127.0.1.1\t${dev.name}\n`;
      fs['/home/' + dev.os.user + '/.bashrc'] = '# ~/.bashrc\n';
      fs['/var/www/html/index.html'] = '<h1>Apache2 Default Page</h1><p>It works!</p>\n';
    } else {
      fs['C:\\Windows\\System32\\drivers\\etc\\hosts'] = '# Fichier HOSTS de Windows\n127.0.0.1       localhost\n';
    }
    return fs;
  }

  // ---------------------------------------------------------------- shared helpers
  function netcfgText(net, dev) { return { ip: dev.ip, mask: dev.mask, gw: dev.gw, dns: dev.dns }; }
  function macDash(m) { return m.replace(/\./g, '').toUpperCase().match(/.{2}/g).join('-'); }
  function macColon(m) { return m.replace(/\./g, '').match(/.{2}/g).join(':'); }

  // remote Cisco session inside a host shell (ssh / telnet / PuTTY)
  class RemoteSession {
    constructor(net, dev, ip, port, user) { this.net = net; this.dev = dev; this.ip = ip; this.port = port; this.user = user; this.cli = null; this.state = 'init'; }
    start() {
      const r = this.net.tcpConnect(this.dev.id, this.ip, this.port);
      const name = this.port === 22 ? 'ssh' : 'telnet';
      if (r.status !== 'open') return { done: true, out: this.port === 22 ? `${name}: connect to host ${this.ip} port 22: ${r.status === 'closed' ? 'Connection refused' : 'Connection timed out'}` : `Connexion à ${this.ip}...Impossible d’ouvrir une connexion à l’hôte, sur le port 23: Échec lors de la connexion`, traces: [r.trace] };
      const t = this.net.devices[r.targetDeviceId] || this.net.findByIP(this.ip);
      if (!t) return { done: true, out: 'Connection closed.', traces: [r.trace] };
      if (t.type === 'router' || t.type === 'switch') {
        const vty = (t.lines || {}).vty;
        if (!vty || !vty.login) return { done: true, out: '\nPassword required, but none set\n\nConnection closed by foreign host.', traces: [r.trace] };
        if (this.port === 23 && vty.transport && !/telnet|all/.test(vty.transport)) return { done: true, out: 'Connection refused.', traces: [r.trace] };
        if (this.port === 22 && vty.transport && !/ssh|all/.test(vty.transport)) return { done: true, out: 'Connection refused.', traces: [r.trace] };
        this.target = t;
        this.expect = vty.login === 'local' ? (t.users || {})[this.user] : vty.password;
        if (vty.login === 'local' && this.port === 23) { this.state = 'user'; return { out: (t.banner ? t.banner + '\n' : '') + '\nUser Access Verification\n\nUsername: ', traces: [r.trace], hide: false }; }
        this.state = 'pass';
        return { out: (t.banner ? t.banner + '\n' : '') + (this.port === 22 ? `${this.user || 'admin'}@${this.ip}'s password: ` : '\nUser Access Verification\n\nPassword: '), traces: [r.trace], hide: true };
      }
      if (NL.isHost(t.type) && t.os && t.os.installed && OS[t.os.id].family === 'linux') {
        this.target = t; this.state = 'lpass';
        return { out: `${this.user || t.os.user}@${this.ip}'s password: `, traces: [r.trace], hide: true };
      }
      return { done: true, out: 'Connexion établie mais aucun shell distant simulé pour ce système.', traces: [r.trace] };
    }
    input(line) {
      if (this.state === 'user') { this.user = line; this.expect = ((this.target.users || {})[line]); this.state = 'pass'; return { out: 'Password: ', hide: true }; }
      if (this.state === 'pass') {
        if (line !== this.expect || this.expect === undefined) { this.fails = (this.fails || 0) + 1; if (this.fails >= 3) return { done: true, out: '% Authentication failed\nConnection closed by foreign host.' }; return { out: (this.port === 22 ? 'Permission denied, please try again.\n' + (this.user || 'admin') + '@' + this.ip + '\'s password: ' : '% Login invalid\n\nPassword: '), hide: true }; }
        this.cli = new G.CiscoCLI(this.net, this.target.id); this.state = 'cli';
        return { out: '', prompt: this.cli.prompt() };
      }
      if (this.state === 'lpass') {
        const u = this.user || this.target.os.user;
        const ok = (u === 'root' && line === this.target.os.rootpass) || (u === this.target.os.user && line === this.target.os.pass);
        if (!ok) return { out: 'Permission denied, please try again.\n' + u + '@' + this.ip + '\'s password: ', hide: true };
        this.shell = new LinuxShell(this.net, this.target, u); this.state = 'lsh';
        return { out: this.shell.welcome(), prompt: this.shell.prompt() };
      }
      if (this.state === 'lsh') {
        if (/^\s*(exit|logout)\s*$/.test(line)) return { done: true, out: 'logout\nConnection to ' + this.ip + ' closed.' };
        return Promise.resolve(this.shell.exec(line)).then(r => Object.assign({}, r, { prompt: this.shell.prompt() }));
      }
      if (this.state === 'cli') {
        const t = line.trim().toLowerCase();
        if ((this.cli.mode === 'user' || this.cli.mode === 'priv') && !this.cli.sessions.length && (t === 'exit' || t === 'logout' || t === 'quit')) return { done: true, out: '\nConnection to ' + this.ip + ' closed by foreign host.' };
        const r = this.cli.exec(line);
        return { out: r.out, traces: r.traces, prompt: this.cli.prompt(), hide: !!this.cli.await };
      }
      return { done: true, out: '' };
    }
    prompt() { return this.cli ? this.cli.prompt() : this.shell ? this.shell.prompt() : ''; }
  }

  // ---------------------------------------------------------------- Windows cmd / PowerShell
  class WinCmd {
    constructor(net, dev) { this.net = net; this.dev = dev; this.ps = false; this.session = null; this.cwd = 'C:\\Users\\' + ((dev.os && dev.os.user) || 'Utilisateur'); }
    prompt() { if (this.session) return this.session.cli ? this.session.prompt() : ''; if (this.sql) return this.sql.prompt(); if (this.await) return ''; return (this.ps ? 'PS ' : '') + this.cwd + '>'; }
    welcome() { return this.ps ? 'Windows PowerShell\nCopyright (C) Microsoft Corporation. Tous droits réservés.\n' : `Microsoft Windows [version ${/11|2022|2025/.test(this.dev.os.id) ? '10.0.22631.4317' : '10.0.19045.5011'}]\n(c) Microsoft Corporation. Tous droits réservés.\n`; }
    complete(l) { return l; }
    exec(line) {
      if (this.session) {
        const r = this.session.input(line);
        const fin = x => { if (x.done) this.session = null; return x; };
        return r && r.then ? r.then(fin) : fin(r);
      }
      if (this.sql) return this.sql.input(line);
      if (this.await) { const w = this.await; this.await = null; return w(line); }
      const raw = line.trim(); if (!raw) return { out: '' };
      const parts = raw.match(/"[^"]*"|\S+/g).map(s => s.replace(/^"|"$/g, ''));
      const c = parts[0].toLowerCase(), a = parts.slice(1), al = a.map(x => x.toLowerCase());
      const d = this.dev, net = this.net;
      switch (c) {
        case 'help': return { out: 'Commandes disponibles :\n  ipconfig [/all | /release | /renew | /flushdns]   ping [-n N] hôte   tracert hôte\n  nslookup nom   arp -a | -d   netstat -an   hostname   whoami   ver   systeminfo\n  netsh interface ip set address "Ethernet" static IP MASQUE PASSERELLE | dhcp\n  netsh interface ip set dns "Ethernet" static IP\n  telnet IP   ssh utilisateur@IP   curl http://IP   cls   powershell / exit\n  PowerShell : Get-NetIPConfiguration, Test-NetConnection IP -Port N, New-NetIPAddress, Set-DnsClientServerAddress, Rename-Computer, Get-Service' };
        case 'cls': case 'clear': case 'clear-host': return { out: '', clear: true };
        case 'ver': return { out: `\nMicrosoft Windows [version ${/11|2022|2025/.test(d.os.id) ? '10.0.22631.4317' : '10.0.19045.5011'}]` };
        case 'hostname': return { out: d.name };
        case 'whoami': return { out: d.name.toLowerCase() + '\\' + d.os.user.toLowerCase() };
        case 'powershell': this.ps = true; return { out: this.welcome() };
        case 'exit': if (this.ps) { this.ps = false; return { out: '' }; } return { out: '', close: true };
        case 'ipconfig': return this.ipconfig(al);
        case 'ping': return this.ping(a);
        case 'tracert': return this.tracert(a);
        case 'nslookup': return this.nslookup(a);
        case 'arp': return this.arp(al);
        case 'netsh': return this.netsh(parts);
        case 'netstat': return { out: '\nConnexions actives\n\n  Proto  Adresse locale         Adresse distante       État\n' + (d.type === 'server' && d.os.id.startsWith('winsrv') ? `  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING\n  TCP    0.0.0.0:445            0.0.0.0:0              LISTENING\n  TCP    0.0.0.0:3389           0.0.0.0:0              LISTENING\n` : '  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING\n') + (d.apps.web ? '  TCP    0.0.0.0:80             0.0.0.0:0              LISTENING\n' : '') + (d.apps.mysql ? '  TCP    0.0.0.0:3306           0.0.0.0:0              LISTENING\n' : '') };
        case 'systeminfo': return { out: `\nNom de l’hôte:                              ${d.name}\nNom du système d’exploitation:              Microsoft ${d.os.edition}\nVersion du système:                         10.0.22631 N/A version 22631\nFabricant du système d’exploitation:        Microsoft Corporation\nConfiguration du système d’exploitation:    ${d.type === 'server' ? 'Serveur autonome' : 'Station de travail autonome'}\nMémoire physique totale:                    4 096 Mo\nDomaine:                                    WORKGROUP\nCarte(s) réseau:                            1 carte(s) réseau installée(s).\n                                            [01]: Intel(R) PRO/1000 MT Network Connection\n                                                  Adresse(s) IP\n                                                  [01]: ${d.ip || '0.0.0.0'}` };
        case 'telnet': {
          if (!a[0] || !validIP(a[0])) return { out: 'Usage : telnet IP' };
          const s = new RemoteSession(net, d, a[0], +(a[1] || 23)); const r = s.start();
          if (!r.done) this.session = s; return r;
        }
        case 'ssh': {
          const m = (a.find(x => /@/.test(x)) || '').split('@');
          const ip = m[1] || a.find(x => validIP(x)); const user = m[0] || (a[a.indexOf('-l') + 1]) || d.os.user;
          if (!ip) return { out: 'usage: ssh [-l login] utilisateur@hôte' };
          const s = new RemoteSession(net, d, ip, 22, user); const r = s.start();
          if (!r.done) this.session = s; return r;
        }
        case 'curl': case 'invoke-webrequest': case 'iwr': {
          const url = a.find(x => /^https?:\/\/|^\d/.test(x)); if (!url) return { out: 'curl: try \'curl --help\' for more information' };
          return G.NLApps ? G.NLApps.curl(net, d, url) : { out: 'curl indisponible' };
        }
        case 'get-netipconfiguration': case 'gip': return { out: `\nInterfaceAlias       : Ethernet\nInterfaceIndex       : 4\nInterfaceDescription : Intel(R) PRO/1000 MT Network Connection\nIPv4Address          : ${d.ip || ''}\nIPv4DefaultGateway   : ${d.gw || ''}\nDNSServer            : ${d.dns || ''}` };
        case 'get-netadapter': return { out: `\nName                      InterfaceDescription                    ifIndex Status       MacAddress\n----                      --------------------                    ------- ------       ----------\nEthernet                  Intel(R) PRO/1000 MT Network Connection       4 ${net.portUp(d.id, d.portOrder[0]) ? 'Up          ' : 'Disconnected'} ${macDash(d.ports[d.portOrder[0]].mac)}` };
        case 'test-netconnection': case 'tnc': {
          const ip = a[0]; const pi = al.indexOf('-port'); const port = pi >= 0 ? +a[pi + 1] : null;
          if (!ip) return { out: 'Test-NetConnection : paramètre -ComputerName requis' };
          const target = validIP(ip) ? ip : net.resolve(d.id, ip).ip;
          if (!target) return { out: `AVERTISSEMENT : Le nom « ${ip} » n’a pas pu être résolu.` };
          if (port) { const r = net.tcpConnect(d.id, target, port); return { out: `\nComputerName     : ${ip}\nRemoteAddress    : ${target}\nRemotePort       : ${port}\nInterfaceAlias   : Ethernet\nSourceAddress    : ${d.ip}\nTcpTestSucceeded : ${r.status === 'open' ? 'True' : 'False'}`, traces: [r.trace] }; }
          const r = net.ping(d.id, target); return { out: `\nComputerName           : ${ip}\nRemoteAddress          : ${target}\nInterfaceAlias         : Ethernet\nSourceAddress          : ${d.ip}\nPingSucceeded          : ${r.status === 'reply' ? 'True' : 'False'}\nPingReplyDetails (RTT) : 0 ms`, traces: [r.trace] };
        }
        case 'new-netipaddress': {
          const g = k => { const i = al.indexOf(k); return i >= 0 ? a[i + 1] : null; };
          const ip = g('-ipaddress'), pl = g('-prefixlength'), gw = g('-defaultgateway');
          if (!validIP(ip) || !(+pl >= 1 && +pl <= 32)) return { out: 'New-NetIPAddress : paramètres -IPAddress et -PrefixLength requis.' };
          Object.assign(d, { ipMode: 'static', ip, mask: len2mask(+pl), gw: gw && validIP(gw) ? gw : d.gw }); net.recompute();
          return { out: `\nIPAddress         : ${ip}\nInterfaceAlias    : Ethernet\nAddressFamily     : IPv4\nPrefixLength      : ${pl}\nPrefixOrigin      : Manual`, changed: true };
        }
        case 'set-dnsclientserveraddress': { const i = al.indexOf('-serveraddresses'); const ip = i >= 0 ? a[i + 1].replace(/[()"']/g, '').split(',')[0] : null; if (!validIP(ip)) return { out: 'Paramètre -ServerAddresses invalide' }; d.dns = ip; return { out: '', changed: true }; }
        case 'rename-computer': { const i = al.indexOf('-newname'); const n = i >= 0 ? a[i + 1] : a[0]; if (!n || !hostnameOk(n)) return { out: 'Rename-Computer : nom invalide' }; d.name = n; return { out: 'AVERTISSEMENT : Les modifications seront prises en compte après le redémarrage de l’ordinateur ' + n + '.', changed: true }; }
        case 'get-service': return { out: '\nStatus   Name               DisplayName\n------   ----               -----------\nRunning  Dnscache           Client DNS\nRunning  Dhcp               Client DHCP\nRunning  LanmanServer       Serveur\n' + (d.services && d.services.dhcp.on ? 'Running  DHCPServer         Serveur DHCP\n' : '') + (d.services && d.services.dns.on ? 'Running  DNS                Serveur DNS\n' : '') + (d.apps.web ? 'Running  W3SVC              Service de publication World Wide Web\n' : '') + (d.apps.mysql ? 'Running  MySQL80            MySQL80\n' : '') };
        case 'install-windowsfeature': case 'add-windowsfeature': {
          if (d.type !== 'server' || !/srv/.test(d.os.id)) return { out: 'Install-WindowsFeature : cette applet de commande n’est disponible que sur Windows Server.' };
          const feats = a.filter(x => !x.startsWith('-')).join(',').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
          const done = [];
          for (const f of feats) {
            if (f === 'dhcp') { d.services.dhcp.installed = true; done.push('Serveur DHCP'); }
            else if (f === 'dns') { d.services.dns.installed = true; d.services.dns.on = true; done.push('Serveur DNS'); }
            else if (f === 'web-server' || f === 'web-webserver') { d.apps.web = { running: true, kind: 'iis' }; done.push('Serveur Web (IIS)'); }
            else if (f === 'ad-domain-services' || f === 'addomainservices') { d.addsRole = true; done.push('Services AD DS'); }
            else return { out: `Install-WindowsFeature : ArgumentNotValid: Le nom de rôle, de service de rôle ou de fonctionnalité n’est pas valide : « ${f} ».` };
          }
          const hint = d.addsRole && !d.ad ? '\n\nUne configuration supplémentaire est requise : promouvez ce serveur avec Install-ADDSForest -DomainName lab.local.' : '';
          return { out: `\nSuccess Restart Needed Exit Code      Feature Result\n------- -------------- ---------      --------------\nTrue    No             Success        {${done.join(', ')}}` + hint, changed: true };
        }
        case 'install-addsforest': {
          if (d.type !== 'server') return { out: 'Install-ADDSForest : cette applet n’est disponible que sur Windows Server.' };
          const i = al.indexOf('-domainname'); const dom = (i >= 0 ? a[i + 1] : 'lab.local').toLowerCase();
          const j = al.indexOf('-domainnetbiosname'); const nb = (j >= 0 ? a[j + 1] : dom.split('.')[0]).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15) || 'LAB';
          d.services.dns.installed = true; d.services.dns.on = true; d.addsRole = true;
          d.ad = { domain: dom, netbios: nb, forest: dom, dsrm: 'Pa$$w0rd', users: [{ sam: 'Administrateur', display: 'Administrateur', pass: 'Pa$$w0rd', admin: true, builtin: true }], computers: [] };
          d.os.domain = dom; d.os.domainRole = 'dc';
          const rec = (n, ip) => { const ex = d.services.dns.records.find(r => (r.type || 'A') === 'A' && r.name.toLowerCase() === n); if (ex) ex.ip = ip; else d.services.dns.records.push({ name: n, type: 'A', ip }); };
          if (d.ip) { rec(dom, d.ip); rec((d.name + '.' + dom).toLowerCase(), d.ip); }
          return { out: `\nLe serveur a été promu contrôleur de domaine pour la forêt « ${dom} » (NetBIOS : ${nb}).\n\nMessage                         Context           RebootRequired Status\n-------                         -------           -------------- ------\nOpération réussie.              DCPromo.General.3           True Success`, changed: true };
        }
        case 'add-computer': {
          const i = al.indexOf('-domainname'); const dom = (i >= 0 ? a[i + 1] : 'lab.local').toLowerCase();
          if (!d.ip) return { out: 'Add-Computer : SautException — ce poste n’a pas d’adresse IP.' };
          if (!d.dns) return { out: 'Add-Computer : aucun serveur DNS configuré sur ce poste (indique l’IP du contrôleur de domaine).' };
          const res = net.resolve(d.id, dom); const dc = Object.values(net.devices).find(x => x.ad && x.ad.domain === dom);
          if (!res.ip || !dc) return { out: `Add-Computer : impossible de contacter le domaine « ${dom} ». Vérifie le DNS (il doit pointer vers le contrôleur de domaine).`, traces: res.trace ? [res.trace] : [] };
          d.os.domain = dom; d.os.domainRole = 'member';
          if (!dc.ad.computers.some(c => c.name.toLowerCase() === d.name.toLowerCase())) dc.ad.computers.push({ name: d.name, ip: d.ip });
          const rec = (n, ip) => { const ex = dc.services.dns.records.find(r => (r.type || 'A') === 'A' && r.name.toLowerCase() === n); if (ex) ex.ip = ip; else dc.services.dns.records.push({ name: n, type: 'A', ip }); };
          rec((d.name + '.' + dom).toLowerCase(), d.ip);
          return { out: `AVERTISSEMENT : Les modifications prendront effet après le redémarrage de l’ordinateur ${d.name}.\nCe poste a rejoint le domaine ${dom}.`, changed: true, traces: res.trace ? [res.trace] : [] };
        }
        case 'get-windowsfeature': return { out: `\nDisplay Name                                    Name              Install State\n------------                                    ----              -------------\n[${d.services && d.services.dhcp.installed ? 'X' : ' '}] Serveur DHCP                                DHCP              ${d.services && d.services.dhcp.installed ? 'Installed' : 'Available'}\n[${d.services && d.services.dns.installed ? 'X' : ' '}] Serveur DNS                                 DNS               ${d.services && d.services.dns.installed ? 'Installed' : 'Available'}\n[${d.apps.web ? 'X' : ' '}] Serveur Web (IIS)                           Web-Server        ${d.apps.web ? 'Installed' : 'Available'}\n[${d.ad ? 'X' : ' '}] Services AD DS                              AD-Domain-Services ${d.ad ? 'Installed' : 'Available'}` };
        case 'restart-computer': return {out:'Redémarrage du système…',powerAction:'reboot',powerDeviceId:d.id};
        case 'stop-computer': return {out:'Arrêt du système…',powerAction:'off',powerDeviceId:d.id};
        case 'shutdown': if(!a.some(x=>/^\/[sr]$/i.test(x)))return {out:'Usage simulé : shutdown /s /t 0 ou shutdown /r /t 0'}; return {out:'Arrêt du système…',powerAction:a.some(x=>/^\/r$/i.test(x))?'reboot':'off',powerDeviceId:d.id};
        case 'mysql': return G.NLApps ? G.NLApps.mysqlStart(this, a, true) : { out: '' };
        case 'cd': if (a[0]) this.cwd = a[0].includes(':') ? a[0] : this.cwd + '\\' + a[0]; return { out: '' };
        case 'dir': case 'ls': return { out: `\n Répertoire de ${this.cwd}\n\n26/10/2026  10:00    <DIR>          .\n26/10/2026  10:00    <DIR>          Bureau\n26/10/2026  10:00    <DIR>          Documents\n26/10/2026  10:00    <DIR>          Téléchargements\n               0 fichier(s)                0 octets` };
      }
      return { out: this.ps ? `${parts[0]} : Le terme «${parts[0]}» n’est pas reconnu comme nom d’applet de commande, fonction, fichier de script ou programme exécutable.` : `'${parts[0]}' n’est pas reconnu en tant que commande interne\nou externe, un programme exécutable ou un fichier de commandes.` };
    }
    ipconfig(al) {
      const d = this.dev, net = this.net; const traces = [];
      if (al[0] === '/release') { if (d.ipMode !== 'dhcp') return { out: 'L’opération a échoué car aucune carte n’est en mode DHCP.' }; net.dhcpRelease(d.id); return Object.assign(this.ipconfig([]), { changed: true }); }
      if (al[0] === '/renew') {
        if (d.ipMode !== 'dhcp') return { out: 'Une erreur s’est produite lors du renouvellement de l’interface Ethernet : DHCP n’est pas activé sur cette carte.' };
        const r = net.dhcpRenew(d.id); traces.push(r.trace);
        if (!r.ok) return { out: 'Une erreur s’est produite lors du renouvellement de l’interface Ethernet :\nimpossible de contacter votre serveur DHCP. Le délai d’attente de la demande a expiré.', traces, changed: true };
        return Object.assign(this.ipconfig([]), { traces, changed: true });
      }
      if (al[0] === '/flushdns') return { out: '\nConfiguration IP de Windows\n\nCache de résolution DNS vidé.' };
      const all = al[0] === '/all';
      const up = net.portUp(d.id, d.portOrder[0]);
      const o = ['', 'Configuration IP de Windows', ''];
      if (all) o.push(`   Nom de l’hôte . . . . . . . . . . : ${d.name}`, '   Type de noeud. . . . . . . . . .  : Hybride', '   Routage IP activé . . . . . . . . : Non', '');
      o.push('Carte Ethernet Ethernet :', '');
      if (!up) { o.push('   Statut du média. . . . . . . . . . . . : Média déconnecté', '   Suffixe DNS propre à la connexion. . . : '); return { out: o.join('\n') }; }
      o.push('   Suffixe DNS propre à la connexion. . . : ');
      if (all) o.push('   Description. . . . . . . . . . . . . . : Intel(R) PRO/1000 MT Network Connection', `   Adresse physique . . . . . . . . . . . : ${macDash(d.ports[d.portOrder[0]].mac)}`, `   DHCP activé. . . . . . . . . . . . . . : ${d.ipMode === 'dhcp' ? 'Oui' : 'Non'}`, '   Configuration automatique activée. . . : Oui');
      if (d.ip) o.push(`   Adresse IPv4. . . . . . . . . . . . . .: ${d.ip}${all ? '(préféré)' : ''}`, `   Masque de sous-réseau. . . . . . . . . : ${d.mask}`);
      else if (d.ipMode === 'dhcp') o.push(`   Adresse d’autoconfiguration IPv4 . . . : 169.254.${(d.ports[d.portOrder[0]].mac.charCodeAt(5) % 254) + 1}.${(d.ports[d.portOrder[0]].mac.charCodeAt(9) % 254) + 1}(préféré)`, '   Masque de sous-réseau. . . . . . . . . : 255.255.0.0');
      o.push(`   Passerelle par défaut. . . . . . . . . : ${d.gw || ''}`);
      if (all) { if (d.ipMode === 'dhcp' && d._dhcpServer) o.push(`   Serveur DHCP . . . . . . . . . . . . . : ${d._dhcpServer}`); o.push(`   Serveurs DNS. . .  . . . . . . . . . . : ${d.dns || ''}`, '   NetBIOS sur Tcpip. . . . . . . . . . . : Activé'); }
      return { out: o.join('\n') };
    }
    resolveName(host, traces) {
      if (validIP(host)) return host;
      const h = (this.dev.fs['C:\\Windows\\System32\\drivers\\etc\\hosts'] || '').split('\n').map(l => l.trim().split(/\s+/)).find(p => p[1] && p[1].toLowerCase() === host.toLowerCase());
      if (h && validIP(h[0])) return h[0];
      const r = this.net.resolve(this.dev.id, host); traces.push(r.trace);
      return r.ip;
    }
    ping(a) {
      const traces = []; let n = 4; let host = null;
      for (let i = 0; i < a.length; i++) { if (a[i].toLowerCase() === '-n') n = Math.min(+a[++i] || 4, 30); else if (a[i].toLowerCase() === '-t') n = 8; else host = a[i]; }
      if (!host) return { out: '\nSyntaxe : ping [-t] [-n nombre] nom_cible' };
      if (host.includes(':') && window.NLV6 && window.NLV6.isV6(host)) {
        const o = ['', `Envoi d’une requête 'Ping' ${host} avec 32 octets de données :`]; let ok = 0;
        for (let i = 0; i < n; i++) { const r = this.net.ping6(this.dev.id, host); traces.push(r.trace); if (r.status === 'reply') { ok++; o.push(`Réponse de ${r.from} : octets=32 temps<1ms`); } else if (r.status === 'unreach') o.push('Hôte de destination inaccessible.'); else o.push('Délai d’attente de la demande dépassé.'); }
        o.push('', `Statistiques Ping pour ${host} : Paquets : envoyés = ${n}, reçus = ${ok}, perdus = ${n - ok}.`);
        return { out: o.join('\n'), traces };
      }
      const ip = this.resolveName(host, traces);
      if (!ip) return { out: `La requête Ping n’a pas pu trouver l’hôte ${host}. Vérifiez le nom et essayez à nouveau.`, traces };
      const o = ['', `Envoi d’une requête 'Ping'  ${host !== ip ? host + ' [' + ip + '] ' : ip + ' '}avec 32 octets de données :`]; let ok = 0;
      for (let i = 0; i < n; i++) {
        const r = this.net.ping(this.dev.id, ip, { seq: i }); traces.push(r.trace);
        if (r.status === 'reply') { ok++; o.push(`Réponse de ${ip} : octets=32 temps<1ms TTL=${r.ttl}`); }
        else if (r.status === 'noroute') { o.push('PING : échec de la transmission. Défaillance générale.'); }
        else if (r.status === 'unreach') o.push(`Réponse de ${r.from} : Impossible de joindre l’hôte de destination.`);
        else if (r.status === 'ttl') o.push(`Réponse de ${r.from} : Durée de vie TTL expirée lors du transit.`);
        else o.push('Délai d’attente de la demande dépassé.');
      }
      o.push('', `Statistiques Ping pour ${ip}:`, `    Paquets : envoyés = ${n}, reçus = ${ok}, perdus = ${n - ok} (perte ${Math.round((n - ok) * 100 / n)}%),`);
      if (ok) o.push('Durée approximative des boucles en millisecondes :', '    Minimum = 0ms, Maximum = 1ms, Moyenne = 0ms');
      return { out: o.join('\n'), traces };
    }
    tracert(a) {
      const host = a.find(x => !x.startsWith('-')); const traces = [];
      if (!host) return { out: 'Syntaxe : tracert nom_cible' };
      const ip = this.resolveName(host, traces); if (!ip) return { out: `Impossible de résoudre le nom système cible ${host}.`, traces };
      const r = this.net.traceroute(this.dev.id, ip, 30); traces.push(...r.traces);
      const o = ['', `Détermination de l’itinéraire vers ${ip} avec un maximum de 30 sauts.`, ''];
      r.hops.forEach((h, i) => {
        const n = String(i + 1).padStart(3);
        if (h.status === 'timeout' || h.status === 'noroute') o.push(`${n}     *        *        *     Délai d’attente de la demande dépassé.`);
        else if (h.status === 'unreach') o.push(`${n}    <1 ms    <1 ms    <1 ms  ${h.from}  rapports : Hôte de destination inaccessible.`);
        else o.push(`${n}    <1 ms    <1 ms    <1 ms  ${h.from}`);
      });
      o.push('', 'Itinéraire déterminé.');
      return { out: o.join('\n'), traces };
    }
    nslookup(a) {
      const d = this.dev; const name = a[0];
      if (!d.dns) return { out: '*** Le serveur par défaut n’est pas disponible\nServeur :  UnKnown\nAddress:  127.0.0.1' };
      if (!name) return { out: `Serveur par défaut :   UnKnown\nAddress:  ${d.dns}` };
      const r = this.net.resolve(d.id, name);
      const head = `Serveur :   UnKnown\nAddress:  ${d.dns}\n\n`;
      if (r.err === 'timeout' || r.err === 'noroute') return { out: `DNS request timed out.\n    timeout was 2 seconds.\nServeur :   UnKnown\nAddress:  ${d.dns}\n\n*** Le délai de la requête vers UnKnown a expiré`, traces: [r.trace] };
      if (!r.ip) return { out: head + `*** UnKnown ne parvient pas à trouver ${name} : Non-existent domain`, traces: [r.trace] };
      return { out: head + `Nom :    ${name}\nAddress:  ${r.ip}`, traces: [r.trace] };
    }
    arp(al) {
      const d = this.dev;
      if (al[0] === '-d') { d._arp = {}; return { out: '' }; }
      if (al[0] !== '-a' && al[0] !== '-g') return { out: '\nAffiche et modifie les tables de traduction d’adresses IP en adresses physiques.\n\nARP -a | -d' };
      const e = Object.entries(d._arp || {});
      if (!e.length) return { out: 'Aucune entrée ARP trouvée.' };
      return { out: `\nInterface : ${d.ip} --- 0x4\n  Adresse Internet      Adresse physique      Type\n` + e.map(([ip, x]) => `  ${ip.padEnd(22)}${macDash(x.mac).toLowerCase().padEnd(22)}dynamique`).join('\n') };
    }
    netsh(p) {
      const d = this.dev; const l = p.map(x => x.toLowerCase());
      if (l[1] === 'interface' && (l[2] === 'ip' || l[2] === 'ipv4') && l[3] === 'set' && l[4] === 'address') {
        if (l.includes('dhcp')) { d.ipMode = 'dhcp'; const r = this.net.dhcpRenew(d.id); return { out: '', traces: [r.trace], changed: true }; }
        const i = l.indexOf('static'); const [ip, mask, gw] = p.slice(i + 1);
        if (i < 0 || !validIP(ip) || !validMask(mask)) return { out: 'Syntaxe : netsh interface ip set address "Ethernet" static IP MASQUE [PASSERELLE]' };
        Object.assign(d, { ipMode: 'static', ip, mask, gw: gw && validIP(gw) ? gw : '' }); this.net.recompute();
        return { out: '', changed: true };
      }
      if (l[1] === 'interface' && (l[2] === 'ip' || l[2] === 'ipv4') && l[3] === 'set' && (l[4] === 'dns' || l[4] === 'dnsservers')) {
        const ip = p.find(x => validIP(x)); if (!ip) return { out: 'Adresse DNS invalide' }; d.dns = ip; return { out: '', changed: true };
      }
      if (l[1] === 'interface' && l[2] === 'ip' && l[3] === 'show' && l[4] === 'config') return this.ipconfig(['/all']);
      if (l[1] === 'advfirewall') return { out: 'Ok.' };
      return { out: 'La commande suivante est introuvable : ' + p.slice(1).join(' ') };
    }
  }

  // ---------------------------------------------------------------- Linux shell
  const APT = {
    'apache2': { app: 'web', kind: 'apache', desc: 'Apache HTTP Server' },
    'nginx': { app: 'web', kind: 'nginx', desc: 'serveur HTTP nginx' },
    'php': { app: 'php', desc: 'langage de script PHP 8.3' },
    'libapache2-mod-php': { app: 'php', desc: 'module PHP pour Apache' },
    'mariadb-server': { app: 'mysql', kind: 'mariadb', desc: 'serveur de base de données MariaDB' },
    'mysql-server': { app: 'mysql', kind: 'mysql', desc: 'serveur de base de données MySQL' },
    'openssh-server': { app: 'ssh', desc: 'serveur SSH' },
    'isc-dhcp-server': { svc: 'dhcp', desc: 'serveur DHCP ISC' },
    'kea-dhcp4-server': { svc: 'dhcp', desc: 'serveur DHCP Kea' },
    'bind9': { svc: 'dns', desc: 'serveur DNS BIND9' },
    'glpi': { app: 'glpi', desc: 'GLPI 10 — gestion de parc et helpdesk', needs: ['web', 'php', 'mysql'] },
    'phpmyadmin': { app: 'phpmyadmin', desc: 'interface web d’administration MySQL', needs: ['web', 'php', 'mysql'] },
    'wireshark': { app: 'wireshark', desc: 'analyseur de trafic réseau' },
    'tcpdump': { app: 'tcpdump', desc: 'capture de paquets en ligne de commande' },
    'net-tools': { app: 'nettools', desc: 'ifconfig, netstat, route' },
    'traceroute': { app: 'traceroute', desc: 'traceroute' },
    'dnsutils': { app: 'dnsutils', desc: 'dig, nslookup' },
    'curl': { app: 'curl', desc: 'outil de transfert d’URL' },
    'nmap': { app: 'nmap', desc: 'scanner de ports' }
  };
  const SVCMAP = { apache2: 'web', nginx: 'web', mariadb: 'mysql', mysql: 'mysql', ssh: 'ssh', sshd: 'ssh', 'isc-dhcp-server': 'dhcp', 'kea-dhcp4-server': 'dhcp', bind9: 'dns', named: 'dns', networking: 'networking', 'systemd-networkd': 'networking' };

  class LinuxShell {
    constructor(net, dev, user) { this.net = net; this.dev = dev; this.user = user || dev.os.user; this.root = this.user === 'root'; this.cwd = this.root ? '/root' : '/home/' + this.user; this.session = null; this.await = null; }
    prompt() {
      if (this.session) return this.session.prompt();
      if (this.sql) return this.sql.prompt();
      if (this.await) return '';
      const home = this.root ? '/root' : '/home/' + this.user;
      const cwd = this.cwd.startsWith(home) ? '~' + this.cwd.slice(home.length) : this.cwd;
      return `${this.user}@${this.dev.name}:${cwd}${this.root ? '#' : '$'} `;
    }
    welcome() {
      const o = OS[this.dev.os.id];
      if (o.distro === 'proxmox') return `Linux ${this.dev.name} 6.8.12-1-pve #1 SMP PREEMPT_DYNAMIC x86_64\n\nThe programs included with the Debian GNU/Linux system are free software.\n\nWeb interface: https://${this.dev.ip || 'IP-du-serveur'}:8006\n`;
      if (o.distro === 'debian') return `Linux ${this.dev.name} 6.1.0-26-amd64 #1 SMP PREEMPT_DYNAMIC Debian 6.1.112-1 x86_64\n\nThe programs included with the Debian GNU/Linux system are free software.\n`;
      return `Welcome to ${o.name} (GNU/Linux 6.8.0-45-generic x86_64)\n\n * Documentation:  https://help.ubuntu.com\n\n  IPv4 address for ens33: ${this.dev.ip || '(none)'}\n`;
    }
    complete(line) {
      const words = ['apt', 'install', 'systemctl', 'status', 'restart', 'start', 'stop', 'enable', 'ping', 'traceroute', 'ip', 'addr', 'route', 'ifconfig', 'hostname', 'nslookup', 'dig', 'cat', 'nano', 'mysql', 'sudo', 'netplan', 'apply', 'curl', 'ssh', 'telnet', 'clear', 'ls', 'cd', 'pwd', 'whoami', 'uname', 'reboot', 'php', 'tcpdump', 'nmap', 'dhclient', 'echo', 'exit', 'ss', 'netstat', 'mysql_secure_installation', 'qm', 'pct', 'pvesm', 'pvecm', 'pveversion'].concat(Object.keys(APT));
      const m = line.match(/(\S+)$/); if (!m) return line;
      const c = words.filter(w => w.startsWith(m[1]));
      if (c.length === 1) return line.slice(0, line.length - m[1].length) + c[0] + ' ';
      const f = Object.keys(this.dev.fs).filter(p => p.startsWith(this.abs(m[1])));
      if (f.length === 1) return line.slice(0, line.length - m[1].length) + (m[1].startsWith('/') ? f[0] : f[0]) + ' ';
      return line;
    }
    abs(p) { if (!p) return this.cwd; if (p.startsWith('~')) p = (this.root ? '/root' : '/home/' + this.user) + p.slice(1); if (!p.startsWith('/')) p = this.cwd.replace(/\/$/, '') + '/' + p; const out = []; for (const s of p.split('/')) { if (!s || s === '.') continue; if (s === '..') out.pop(); else out.push(s); } return '/' + out.join('/'); }
    isDir(p) { return Object.keys(this.dev.fs).some(f => f.startsWith(p.replace(/\/$/, '') + '/')) || ['/', '/etc', '/home', '/root', '/var', '/tmp', '/usr', '/var/www', '/var/www/html', '/etc/netplan', '/etc/network'].includes(p); }
    netplanFile() { return '/etc/netplan/50-cloud-init.yaml'; }
    genNetFiles() {
      const d = this.dev; const o = OS[d.os.id];
      if (o.distro === 'ubuntu') {
        if (!d.fs[this.netplanFile()]) d.fs[this.netplanFile()] = d.ipMode === 'dhcp' ? 'network:\n  version: 2\n  ethernets:\n    ens33:\n      dhcp4: true\n' : `network:\n  version: 2\n  ethernets:\n    ens33:\n      dhcp4: false\n      addresses:\n        - ${d.ip || '192.168.1.10'}/${d.mask ? maskLen(d.mask) : 24}\n      routes:\n        - to: default\n          via: ${d.gw || '192.168.1.1'}\n      nameservers:\n        addresses: [${d.dns || '192.168.1.1'}]\n`;
      } else if (!d.fs['/etc/network/interfaces']) {
        const ifn = o.distro === 'proxmox' ? 'vmbr0' : 'ens33';
        d.fs['/etc/network/interfaces'] = d.ipMode === 'dhcp' ? `auto lo\niface lo inet loopback\n\nauto ${ifn}\niface ${ifn} inet dhcp\n` : `auto lo\niface lo inet loopback\n\nauto ${ifn}\niface ${ifn} inet static\n        address ${d.ip}/${d.mask ? maskLen(d.mask) : 24}\n        gateway ${d.gw}\n` + (o.distro === 'proxmox' ? '        bridge-ports ens33\n        bridge-stp off\n        bridge-fd 0\n' : '');
      }
      d.fs['/etc/resolv.conf'] = d.fs['/etc/resolv.conf'] || `nameserver ${d.dns || '127.0.0.53'}\n`;
    }
    applyNetplan() {
      const d = this.dev, t = d.fs[this.netplanFile()] || '';
      if (/\t/.test(t)) return 'Error in network definition: tabs are not allowed in YAML (utilise des espaces).';
      if (/dhcp4:\s*(true|yes)/.test(t)) { d.ipMode = 'dhcp'; const r = this.net.dhcpRenew(d.id); return { out: '', traces: [r.trace], changed: true }; }
      const ad = t.match(/addresses:\s*\n\s*-\s*([\d.]+)\/(\d+)/) || t.match(/addresses:\s*\[\s*([\d.]+)\/(\d+)/);
      if (!ad || !validIP(ad[1])) return 'Error in network definition: aucune adresse valide trouvée dans ' + this.netplanFile();
      const gw = (t.match(/via:\s*([\d.]+)/) || t.match(/gateway4:\s*([\d.]+)/) || [])[1];
      const dns = (t.match(/nameservers:\s*\n\s*addresses:\s*\[?\s*([\d.]+)/) || [])[1];
      Object.assign(d, { ipMode: 'static', ip: ad[1], mask: len2mask(+ad[2]), gw: gw || '', dns: dns || d.dns });
      this.net.recompute(); return { out: '', changed: true };
    }
    applyIfaces() {
      const d = this.dev, t = d.fs['/etc/network/interfaces'] || '';
      if (/inet dhcp/.test(t)) { d.ipMode = 'dhcp'; const r = this.net.dhcpRenew(d.id); return { out: '', traces: [r.trace], changed: true }; }
      const ad = t.match(/address\s+([\d.]+)(?:\/(\d+))?/); const nm = t.match(/netmask\s+([\d.]+)/); const gw = t.match(/gateway\s+([\d.]+)/);
      if (!ad || !validIP(ad[1])) return { out: 'Job for networking.service failed because the control process exited with error code.\nSee "systemctl status networking.service" and "journalctl -xeu networking.service" for details.' };
      Object.assign(d, { ipMode: 'static', ip: ad[1], mask: ad[2] ? len2mask(+ad[2]) : (nm ? nm[1] : '255.255.255.0'), gw: gw ? gw[1] : '' });
      const rs = (d.fs['/etc/resolv.conf'] || '').match(/nameserver\s+([\d.]+)/); if (rs) d.dns = rs[1];
      this.net.recompute(); return { out: '', changed: true };
    }
    need(r) { return r ? null : { out: 'Permission denied (es-tu root ? utilise sudo)' }; }
    exec(line) {
      if (this.session) { const r = this.session.input(line); const fin = x => { if (x.done) this.session = null; return x; }; return r && r.then ? r.then(fin) : fin(r); }
      if (this.sql) return this.sql.input(line);
      if (this.await) { const w = this.await; this.await = null; return w(line); }
      let raw = line.trim(); if (!raw) return { out: '' };
      let sudo = this.root;
      if (raw.startsWith('sudo ')) {
        raw = raw.slice(5).trim(); sudo = true;
        if (raw === 'su' || raw === '-i' || raw === 'su -' || raw === '-s') { this.user = 'root'; this.root = true; this.cwd = '/root'; return { out: '' }; }
      }
      // redirection: echo "x" > file
      const red = raw.match(/^(.*?)\s*(>>?)\s*(\S+)$/);
      if (red && /^echo\b/.test(red[1])) {
        const p = this.abs(red[3]); if (!sudo && /^\/(etc|var)/.test(p)) return { out: `-bash: ${red[3]}: Permission denied` };
        const txt = red[1].replace(/^echo\s*/, '').replace(/^["']|["']$/g, '') + '\n';
        this.dev.fs[p] = red[2] === '>>' ? (this.dev.fs[p] || '') + txt : txt; return { out: '' };
      }
      const parts = raw.match(/"[^"]*"|'[^']*'|\S+/g).map(s => s.replace(/^["']|["']$/g, ''));
      const c = parts[0], a = parts.slice(1);
      const d = this.dev, net = this.net, o = OS[d.os.id];
      const pve = G.NLApps && G.NLApps.pveCli && ['qm', 'pct', 'pvesm', 'pvecm', 'pveversion', 'pvesh'].includes(c);
      if (pve) { if (o.distro !== 'proxmox') return { out: c + ': command not found' }; return G.NLApps.pveCli(this, c, a); }
      switch (c) {
        case 'help': return { out: 'Commandes : ip a | ip r | ip link, ifconfig, ping [-c N], traceroute, nslookup/dig, hostname, hostnamectl set-hostname,\ncat / nano / echo > fichier, ls, cd, pwd, apt update | install | remove, systemctl status|start|stop|restart|enable,\nnetplan apply (Ubuntu), systemctl restart networking (Debian), dhclient, ss -tulpn, mysql -u root -p,\nmysql_secure_installation, php -v, curl http://IP, ssh user@IP, telnet IP, tcpdump, nmap, sudo, su, exit\nProxmox : qm list|create|start|stop, pct list|create, pvesm status, pveversion' };
        case 'clear': return { out: '', clear: true };
        case 'exit': case 'logout': if (this.user !== this.dev.os.user && this.dev.os.user !== 'root' && this.root) { this.user = this.dev.os.user; this.root = false; this.cwd = '/home/' + this.user; return { out: 'logout' }; } return { out: 'logout', close: true };
        case 'su': this.await = p => { if (p === d.os.rootpass) { this.user = 'root'; this.root = true; this.cwd = '/root'; return { out: '' }; } return { out: 'su: Authentication failure' }; }; return { out: 'Password: ', hide: true };
        case 'whoami': return { out: this.user };
        case 'pwd': return { out: this.cwd };
        case 'id': return { out: this.root ? 'uid=0(root) gid=0(root) groups=0(root)' : `uid=1000(${this.user}) gid=1000(${this.user}) groups=1000(${this.user}),27(sudo)` };
        case 'uname': return { out: a.includes('-a') ? `Linux ${d.name} ${o.distro === 'ubuntu' ? '6.8.0-45-generic' : o.distro === 'proxmox' ? '6.8.12-1-pve' : '6.1.0-26-amd64'} #1 SMP x86_64 GNU/Linux` : 'Linux' };
        case 'hostname': if (a[0] && a[0] !== '-I') { if (!sudo) return this.need(false); d.name = a[0]; return { out: '', changed: true }; } return { out: a[0] === '-I' ? (d.ip || '') : d.name };
        case 'hostnamectl': if (a[0] === 'set-hostname' && a[1]) { if (!sudo) return { out: 'Could not set hostname: Access denied' }; d.name = a[1]; d.fs['/etc/hostname'] = a[1] + '\n'; return { out: '', changed: true }; } return { out: ` Static hostname: ${d.name}\nOperating System: ${o.name}\n          Kernel: Linux 6.8.0\n    Architecture: x86-64` };
        case 'ls': {
          const p = this.abs(a.find(x => !x.startsWith('-'))); const pre = p.replace(/\/$/, '') + '/';
          const items = new Set();
          for (const f of Object.keys(d.fs)) if (f.startsWith(pre)) items.add(f.slice(pre.length).split('/')[0]);
          if (p === '/') ['bin', 'boot', 'etc', 'home', 'root', 'tmp', 'usr', 'var'].forEach(x => items.add(x));
          if (d.fs[p] !== undefined) return { out: p.split('/').pop() };
          return { out: [...items].sort().join('  ') };
        }
        case 'cd': { const p = this.abs(a[0] || '~'); if (!this.isDir(p)) return { out: `-bash: cd: ${a[0]}: No such file or directory` }; this.cwd = p; return { out: '' }; }
        case 'cat': { if (!a[0]) return { out: '' }; this.genNetFiles(); const p = this.abs(a[0]); if (d.fs[p] === undefined) return { out: `cat: ${a[0]}: No such file or directory` }; return { out: d.fs[p].replace(/\n$/, '') }; }
        case 'rm': { const p = this.abs(a.filter(x => !x.startsWith('-'))[0]); if (d.fs[p] === undefined) return { out: `rm: cannot remove '${a[0]}': No such file or directory` }; delete d.fs[p]; return { out: '' }; }
        case 'touch': { const p = this.abs(a[0]); if (d.fs[p] === undefined) d.fs[p] = ''; return { out: '' }; }
        case 'mkdir': { const p = this.abs(a.filter(x => !x.startsWith('-'))[0]); d.fs[p + '/.keep'] = ''; return { out: '' }; }
        case 'nano': case 'vi': case 'vim': {
          if (!a[0]) return { out: '' }; this.genNetFiles(); const p = this.abs(a[0]);
          if (!sudo && /^\/(etc|var)/.test(p)) return { out: '', editor: { path: p, content: d.fs[p] || '', readonly: true } };
          return { out: '', editor: { path: p, content: d.fs[p] || '' } };
        }
        case 'echo': return { out: a.join(' ') };
        case 'date': return { out: new Date().toString() };
        case 'uptime': return { out: ' ' + new Date().toTimeString().slice(0, 8) + ' up 1:02,  1 user,  load average: 0.00, 0.01, 0.00' };
        case 'free': return { out: '               total        used        free      shared  buff/cache   available\nMem:         4010628      412236     3112048        1184      712356     3598392\nSwap:        2097148           0     2097148' };
        case 'df': return { out: 'Sys. de fichiers        Taille Utilisé Dispo Uti% Monté sur\n/dev/mapper/vg-root       38G    4,1G   32G  12% /\n/dev/sda2                 2,0G    96M  1,7G   6% /boot' };
        case 'reboot': case 'poweroff': if(!sudo)return this.need(false); return {out:c==='reboot'?'Restarting system…':'Powering off…',powerAction:c==='reboot'?'reboot':'off',powerDeviceId:d.id};
        case 'ip': return this.ipCmd(a, sudo);
        case 'ifconfig': return this.ifconfig();
        case 'route': return { out: `Table de routage IP du noyau\nDestination     Passerelle      Genmask         Indic Metric Ref    Use Iface\n0.0.0.0         ${(d.gw || '0.0.0.0').padEnd(16)}0.0.0.0         UG    100    0        0 ens33\n${d.ip ? n2ip(netN(d.ip, d.mask)).padEnd(16) + '0.0.0.0         ' + d.mask.padEnd(16) + 'U     100    0        0 ens33' : ''}` };
        case 'ping': return this.ping(a);
        case 'traceroute': case 'tracepath': return this.traceroute(a);
        case 'nslookup': case 'dig': case 'host': return this.dns(c, a);
        case 'dhclient': { if (!sudo) return this.need(false); if (a.includes('-r')) { net.dhcpRelease(d.id); return { out: '', changed: true }; } d.ipMode = 'dhcp'; const r = net.dhcpRenew(d.id); return { out: r.ok ? '' : 'dhclient: aucune offre DHCP reçue (No DHCPOFFERS received).', traces: [r.trace], changed: true }; }
        case 'netplan': { if (a[0] !== 'apply' && a[0] !== 'try') return { out: 'usage: netplan [-h] [--debug] {apply,generate,try,get,set,info,status}' }; if (o.distro !== 'ubuntu') return { out: 'bash: netplan: command not found' }; if (!sudo) return { out: 'Permission denied: netplan apply needs root' }; const r = this.applyNetplan(); return typeof r === 'string' ? { out: r } : r; }
        case 'systemctl': case 'service': return this.systemctl(c === 'service' ? [a[1], a[0]] : a, sudo);
        case 'ss': case 'netstat': {
          const l = ['Netid State  Recv-Q Send-Q Local Address:Port  Peer Address:Port Process'];
          if (d.apps.ssh) l.push('tcp   LISTEN 0      128          0.0.0.0:22         0.0.0.0:*     users:(("sshd"))');
          if (d.apps.web) l.push(`tcp   LISTEN 0      511                *:80               *:*     users:(("${d.apps.web.kind === 'nginx' ? 'nginx' : 'apache2'}"))`);
          if (d.apps.mysql) l.push('tcp   LISTEN 0      80         127.0.0.1:3306       0.0.0.0:*     users:(("mariadbd"))');
          if (d.services && d.services.dns.on) l.push('udp   UNCONN 0      0            0.0.0.0:53         0.0.0.0:*     users:(("named"))');
          if (d.services && d.services.dhcp.on) l.push('udp   UNCONN 0      0            0.0.0.0:67         0.0.0.0:*     users:(("dhcpd"))');
          if (o.distro === 'proxmox') l.push('tcp   LISTEN 0      4096               *:8006             *:*     users:(("pveproxy"))');
          return { out: l.join('\n') };
        }
        case 'apt': case 'apt-get': return this.apt(a, sudo);
        case 'php': if (!d.apps.php) return { out: "Command 'php' not found, but can be installed with:\nsudo apt install php8.3-cli" }; return { out: a.includes('-m') ? '[PHP Modules]\ncore\nctype\ncurl\ndate\ndom\nfileinfo\ngd\nintl\njson\nldap\nmbstring\nmysqli\nmysqlnd\nopenssl\npdo_mysql\nsession\nxml\nzip' : 'PHP 8.3.6 (cli) (built: Sep 30 2024) (NTS)\nCopyright (c) The PHP Group\nZend Engine v4.3.6, Copyright (c) Zend Technologies\n    with Zend OPcache v8.3.6' };
        case 'mysql': case 'mariadb': return G.NLApps ? G.NLApps.mysqlStart(this, a, sudo) : { out: '' };
        case 'mysql_secure_installation': case 'mariadb-secure-installation': return G.NLApps ? G.NLApps.secureInstall(this, sudo) : { out: '' };
        case 'curl': case 'wget': { const url = a.find(x => !x.startsWith('-')); if (!url) return { out: 'curl: try \'curl --help\'' }; return G.NLApps.curl(net, d, url); }
        case 'ssh': {
          const t = a.find(x => /@/.test(x) || validIP(x)); if (!t) return { out: 'usage: ssh [-l login] destination' };
          const [u, ip] = t.includes('@') ? t.split('@') : [a[a.indexOf('-l') + 1] || this.user, t];
          const s = new RemoteSession(net, d, ip, 22, u); const r = s.start(); if (!r.done) this.session = s; return r;
        }
        case 'telnet': { if (!validIP(a[0] || '')) return { out: 'usage: telnet IP [port]' }; const s = new RemoteSession(net, d, a[0], +(a[1] || 23)); const r = s.start(); if (!r.done) this.session = s; return r; }
        case 'tcpdump': if (!d.apps.tcpdump) return { out: "Command 'tcpdump' not found, but can be installed with:\nsudo apt install tcpdump" }; if (!sudo) return { out: 'tcpdump: ens33: You don\'t have permission to capture on that device' }; return { out: '', capture: true };
        case 'nmap': {
          if (!d.apps.nmap) return { out: "Command 'nmap' not found, but can be installed with:\nsudo apt install nmap" };
          const ip = a.find(x => validIP(x)); if (!ip) return { out: 'Usage : nmap IP' };
          const ports = [[22, 'ssh'], [23, 'telnet'], [53, 'domain'], [80, 'http'], [443, 'https'], [3306, 'mysql'], [3389, 'ms-wbt-server'], [8006, 'wpl-analytics']];
          const traces = []; const rows = [];
          const p = net.ping(d.id, ip); traces.push(p.trace);
          for (const [port, svc] of ports) { const r = net.tcpConnect(d.id, ip, port); traces.push(r.trace); if (r.status === 'open') rows.push(`${(port + '/tcp').padEnd(9)}open  ${svc}`); }
          if (p.status !== 'reply' && !rows.length) return { out: `Starting Nmap 7.94 ( https://nmap.org )\nNote: Host seems down. If it is really up, but blocking our ping probes, try -Pn\nNmap done: 1 IP address (0 hosts up)`, traces };
          return { out: `Starting Nmap 7.94 ( https://nmap.org )\nNmap scan report for ${ip}\nHost is up (0.00031s latency).\nNot shown: ${1000 - rows.length} closed tcp ports (reset)\nPORT     STATE SERVICE\n${rows.join('\n')}\n\nNmap done: 1 IP address (1 host up) scanned in 0.42 seconds`, traces };
        }
      }
      return { out: `${c}: command not found` };
    }
    ipCmd(a, sudo) {
      const d = this.dev, net = this.net; const ifn = OS[d.os.id].distro === 'proxmox' ? 'vmbr0' : 'ens33';
      const up = net.portUp(d.id, d.portOrder[0]); const mac = macColon(d.ports[d.portOrder[0]].mac);
      const sub = (a[0] || 'a').toLowerCase();
      if (sub.startsWith('a')) {
        if (a[1] === 'add' || a[1] === 'del') {
          if (!sudo) return { out: 'RTNETLINK answers: Operation not permitted' };
          const [ip, l] = (a[2] || '').split('/');
          if (a[1] === 'add') { if (!validIP(ip) || !l) return { out: 'Error: any valid prefix is expected rather than "' + a[2] + '".' }; Object.assign(d, { ipMode: 'static', ip, mask: len2mask(+l) }); }
          else { d.ip = ''; d.mask = ''; }
          net.recompute(); return { out: '', changed: true };
        }
        return { out: `1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN group default qlen 1000\n    link/loopback 00:00:00:00:00:00 brd 00:00:00:00:00:00\n    inet 127.0.0.1/8 scope host lo\n2: ${ifn}: <BROADCAST,MULTICAST${up ? ',UP,LOWER_UP' : ''}> mtu 1500 qdisc fq_codel state ${up ? 'UP' : 'DOWN'} group default qlen 1000\n    link/ether ${mac} brd ff:ff:ff:ff:ff:ff` + (d.ip ? `\n    inet ${d.ip}/${maskLen(d.mask)} brd ${n2ip(NL.bcastN(d.ip, d.mask))} scope global ${d.ipMode === 'dhcp' ? 'dynamic ' : ''}${ifn}` : '') };
      }
      if (sub.startsWith('r')) {
        if (a[1] === 'add' && a[2] === 'default' && a[3] === 'via') { if (!sudo) return { out: 'RTNETLINK answers: Operation not permitted' }; if (!validIP(a[4])) return { out: 'Error: inet address is expected' }; d.gw = a[4]; return { out: '', changed: true }; }
        if (a[1] === 'del' && a[2] === 'default') { if (!sudo) return { out: 'RTNETLINK answers: Operation not permitted' }; d.gw = ''; return { out: '', changed: true }; }
        const l = []; if (d.gw) l.push(`default via ${d.gw} dev ${ifn} proto static`);
        if (d.ip) l.push(`${n2ip(netN(d.ip, d.mask))}/${maskLen(d.mask)} dev ${ifn} proto kernel scope link src ${d.ip}`);
        return { out: l.join('\n') };
      }
      if (sub.startsWith('l')) return { out: `1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 state UNKNOWN\n2: ${ifn}: <BROADCAST,MULTICAST${up ? ',UP,LOWER_UP' : ''}> mtu 1500 state ${up ? 'UP' : 'DOWN'}\n    link/ether ${mac} brd ff:ff:ff:ff:ff:ff` };
      if (sub.startsWith('n')) return { out: Object.entries(d._arp || {}).map(([ip, e]) => `${ip} dev ${ifn} lladdr ${macColon(e.mac)} REACHABLE`).join('\n') };
      return { out: 'Usage: ip [ OPTIONS ] OBJECT { COMMAND | help }\nOBJECT := { address | route | link | neigh }' };
    }
    ifconfig() {
      const d = this.dev; if (!d.apps.nettools) return { out: "Command 'ifconfig' not found, but can be installed with:\nsudo apt install net-tools" };
      return { out: `ens33: flags=4163<UP,BROADCAST,RUNNING,MULTICAST>  mtu 1500\n        inet ${d.ip || ''}  netmask ${d.mask || ''}  broadcast ${d.ip ? n2ip(NL.bcastN(d.ip, d.mask)) : ''}\n        ether ${macColon(d.ports[d.portOrder[0]].mac)}  txqueuelen 1000  (Ethernet)\n\nlo: flags=73<UP,LOOPBACK,RUNNING>  mtu 65536\n        inet 127.0.0.1  netmask 255.0.0.0` };
    }
    resolveName(host, traces) {
      if (validIP(host)) return host;
      const h = (this.dev.fs['/etc/hosts'] || '').split('\n').map(l => l.trim().split(/\s+/)).find(p => p.slice(1).some(x => x.toLowerCase() === host.toLowerCase()));
      if (h && validIP(h[0])) return h[0];
      const r = this.net.resolve(this.dev.id, host); traces.push(r.trace); return r.ip;
    }
    ping(a) {
      let n = 4; let host = null; const traces = [];
      for (let i = 0; i < a.length; i++) { if (a[i] === '-c') n = Math.min(+a[++i] || 4, 30); else if (!a[i].startsWith('-')) host = a[i]; }
      if (!host) return { out: 'ping: usage error: Destination address required' };
      if (host.includes(':') && window.NLV6 && window.NLV6.isV6(host)) {
        const o = [`PING ${host}(${host}) 56 data bytes`]; let ok = 0;
        for (let i = 0; i < n; i++) { const r = this.net.ping6(this.dev.id, host); traces.push(r.trace); if (r.status === 'reply') { ok++; o.push(`64 bytes from ${r.from}: icmp_seq=${i + 1} hlim=${r.hlim} time=0.${300 + i * 17} ms`); } else if (r.status === 'unreach') o.push(`From ${host} icmp_seq=${i + 1} Destination unreachable`); else o.push(`icmp_seq=${i + 1} timeout`); }
        o.push('', `--- ${host} ping statistics ---`, `${n} packets transmitted, ${ok} received, ${Math.round((n - ok) / n * 100)}% packet loss`);
        return { out: o.join('\n'), traces };
      }
      const ip = this.resolveName(host, traces);
      if (!ip) return { out: `ping: ${host}: Temporary failure in name resolution`, traces };
      const o = [`PING ${host} (${ip}) 56(84) bytes of data.`]; let ok = 0;
      for (let i = 0; i < n; i++) {
        const r = this.net.ping(this.dev.id, ip, { seq: i }); traces.push(r.trace);
        if (r.status === 'reply') { ok++; o.push(`64 bytes from ${ip}: icmp_seq=${i + 1} ttl=${r.ttl} time=0.${300 + i * 17} ms`); }
        else if (r.status === 'noroute') { o[0] = 'ping: connect: Network is unreachable'; return { out: o[0], traces }; }
        else if (r.status === 'unreach') o.push(`From ${r.from} icmp_seq=${i + 1} Destination Host Unreachable`);
        else if (r.status === 'ttl') o.push(`From ${r.from} icmp_seq=${i + 1} Time to live exceeded`);
      }
      o.push('', `--- ${host} ping statistics ---`, `${n} packets transmitted, ${ok} received, ${Math.round((n - ok) * 100 / n)}% packet loss, time ${n * 1000 - 999}ms`);
      if (ok) o.push('rtt min/avg/max/mdev = 0.301/0.342/0.410/0.041 ms');
      return { out: o.join('\n'), traces };
    }
    traceroute(a) {
      const d = this.dev; if (!d.apps.traceroute && OS[d.os.id].distro === 'ubuntu') return { out: "Command 'traceroute' not found, but can be installed with:\nsudo apt install traceroute" };
      const host = a.find(x => !x.startsWith('-')); const traces = [];
      const ip = host && this.resolveName(host, traces); if (!ip) return { out: `${host || ''}: Name or service not known` };
      const r = this.net.traceroute(d.id, ip, 30); traces.push(...r.traces);
      const o = [`traceroute to ${host} (${ip}), 30 hops max, 60 byte packets`];
      r.hops.forEach((h, i) => o.push(h.status === 'timeout' || h.status === 'noroute' ? ` ${i + 1}  * * *` : ` ${i + 1}  ${h.from} (${h.from})  0.412 ms  0.388 ms  0.371 ms${h.status === 'unreach' ? ' !H' : ''}`));
      return { out: o.join('\n'), traces };
    }
    dns(c, a) {
      const d = this.dev; const name = a.find(x => !x.startsWith('-') && !x.startsWith('@'));
      if ((c === 'dig' || c === 'nslookup') && !d.apps.dnsutils && OS[d.os.id].distro !== 'ubuntu') return { out: `bash: ${c}: command not found (sudo apt install dnsutils)` };
      if (!name) return { out: 'usage: ' + c + ' nom' };
      const r = this.net.resolve(d.id, name);
      if (c === 'dig') return { out: `; <<>> DiG 9.18.28 <<>> ${name}\n;; global options: +cmd\n;; Got answer:\n;; ->>HEADER<<- opcode: QUERY, status: ${r.ip ? 'NOERROR' : r.err === 'nxdomain' ? 'NXDOMAIN' : 'SERVFAIL'}, id: 4242\n\n;; QUESTION SECTION:\n;${name}.\t\t\tIN\tA\n` + (r.ip ? `\n;; ANSWER SECTION:\n${name}.\t\t300\tIN\tA\t${r.ip}\n` : '') + `\n;; SERVER: ${d.dns || '127.0.0.53'}#53(${d.dns || '127.0.0.53'}) (UDP)`, traces: [r.trace] };
      if (c === 'host') return { out: r.ip ? `${name} has address ${r.ip}` : `Host ${name} not found: 3(NXDOMAIN)`, traces: [r.trace] };
      if (r.err === 'timeout' || r.err === 'nodns' || r.err === 'noroute') return { out: ';; connection timed out; no servers could be reached', traces: [r.trace] };
      return { out: `Server:\t\t${d.dns}\nAddress:\t${d.dns}#53\n\n` + (r.ip ? `Name:\t${name}\nAddress: ${r.ip}` : `** server can't find ${name}: NXDOMAIN`), traces: [r.trace] };
    }
    svcState(name) {
      const d = this.dev; const k = SVCMAP[name];
      if (!k) return null;
      if (k === 'networking') return { active: true, label: 'Raise network interfaces' };
      if (k === 'dhcp' || k === 'dns') { if (!d.services || !d.services[k].installed) return null; return { active: d.services[k].on, label: k === 'dhcp' ? 'ISC DHCP IPv4 server' : 'BIND Domain Name Server' }; }
      const app = d.apps[k]; if (!app) return null;
      return { active: app.running !== false, label: { web: 'The Apache HTTP Server', mysql: 'MariaDB 10.11 database server', ssh: 'OpenBSD Secure Shell server' }[k] };
    }
    systemctl(a, sudo) {
      const [act, svc0] = a; const svc = (svc0 || '').replace(/\.service$/, '');
      const d = this.dev; const k = SVCMAP[svc];
      const st = this.svcState(svc);
      if (!act) return { out: 'systemctl [OPTIONS...] COMMAND ...' };
      if (act === 'list-units' || act === '--type=service') return { out: Object.keys(SVCMAP).map(s => [s, this.svcState(s)]).filter(x => x[1]).map(([s, x]) => `${(s + '.service').padEnd(28)}loaded ${x.active ? 'active running' : 'inactive dead  '} ${x.label}`).join('\n') };
      if (!st) return { out: `Unit ${svc}.service could not be found.` };
      if (act === 'status' || act === 'is-active') {
        if (act === 'is-active') return { out: st.active ? 'active' : 'inactive' };
        return { out: `${st.active ? '●' : '○'} ${svc}.service - ${st.label}\n     Loaded: loaded (/usr/lib/systemd/system/${svc}.service; enabled; preset: enabled)\n     Active: ${st.active ? 'active (running) since ' + new Date().toUTCString() : 'inactive (dead)'}\n   Main PID: ${st.active ? 1000 + svc.length * 37 : '-'}` };
      }
      if (!sudo) return { out: `==== AUTHENTICATING FOR org.freedesktop.systemd1.manage-units ====\nAuthentication is required to ${act} '${svc}.service'.\nFailed to ${act} ${svc}.service: Access denied` };
      if (k === 'networking') { const r = this.applyIfaces(); return r; }
      const on = act === 'start' || act === 'restart' || act === 'reload' || act === 'enable';
      if (act === 'stop' || act === 'disable') { if (k === 'dhcp' || k === 'dns') d.services[k].on = false; else d.apps[k].running = false; }
      else if (on) {
        if (k === 'dhcp' || k === 'dns') d.services[k].on = true; else d.apps[k].running = true;
        if (k === 'dhcp' && act !== 'enable' && (!d.ip || !d.services.dhcp.pools.some(p => validIP(p.start) && inNet(d.ip, p.start, p.mask)))) {
          d.services.dhcp.on = false;
          return { out: 'Job for isc-dhcp-server.service failed because the control process exited with error code.\nNo subnet declaration for ens33 (' + (d.ip || 'no IPv4 address') + ').\n** Ignoring requests on ens33.  Configure le pool dans l’onglet Services (équivalent de /etc/dhcp/dhcpd.conf).' };
        }
      }
      return { out: act === 'enable' ? `Created symlink /etc/systemd/system/multi-user.target.wants/${svc}.service → /usr/lib/systemd/system/${svc}.service.` : '', changed: true };
    }
    apt(a, sudo) {
      const d = this.dev;
      if (!a.length) return { out: 'apt 2.7.14 (amd64)\nUsage: apt [options] command' };
      const sub = a[0]; const pk = a.slice(1).filter(x => !x.startsWith('-'));
      if (sub === 'update') { if (!sudo) return { out: 'Reading package lists... Done\nE: Could not open lock file /var/lib/apt/lists/lock - open (13: Permission denied)' }; return this.aptNet('update', () => ({ out: 'Hit:1 http://archive.ubuntu.com/ubuntu noble InRelease\nGet:2 http://security.ubuntu.com/ubuntu noble-security InRelease [126 kB]\nFetched 126 kB in 1s (210 kB/s)\nReading package lists... Done\nBuilding dependency tree... Done\nAll packages are up to date.' })); }
      if (sub === 'search' || sub === 'list') return { out: Object.entries(APT).filter(([n]) => !pk[0] || n.includes(pk[0])).map(([n, p]) => `${n}/stable amd64\n  ${p.desc}`).join('\n') };
      if (sub === 'upgrade' || sub === 'full-upgrade') return sudo ? this.aptNet('upgrade', () => ({ out: 'Reading package lists... Done\nCalculating upgrade... Done\n0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.' })) : { out: 'E: Could not open lock file - are you root?' };
      if (sub === 'install' || sub === 'remove' || sub === 'purge') {
        if (!sudo) return { out: `E: Could not open lock file /var/lib/dpkg/lock-frontend - open (13: Permission denied)\nE: Unable to acquire the dpkg frontend lock, are you root?` };
        if (!pk.length) return { out: '0 upgraded, 0 newly installed, 0 to remove.' };
        const unknown = pk.filter(p => !APT[p] && !/^php/.test(p));
        if (unknown.length) return { out: `Reading package lists... Done\nBuilding dependency tree... Done\nE: Unable to locate package ${unknown[0]}` };
        if (sub !== 'install') {
          for (const p of pk) { const P = APT[p]; if (!P) continue; if (P.app) delete d.apps[P.app]; if (P.svc && d.services) { d.services[P.svc].installed = false; d.services[P.svc].on = false; } }
          return { out: `Reading package lists... Done\nThe following packages will be REMOVED:\n  ${pk.join(' ')}\nRemoving ${pk.join(', ')} ...`, changed: true };
        }
        return this.aptNet('install', () => {
          const out = ['Reading package lists... Done', 'Building dependency tree... Done', 'The following NEW packages will be installed:', '  ' + pk.join(' ')];
          for (const p0 of pk) {
            const p = /^php/.test(p0) && !APT[p0] ? 'php' : p0; const P = APT[p];
            if (P.needs) { const miss = P.needs.filter(n => !d.apps[n]); if (miss.length) { out.push(`E: ${p} dépend de : ${miss.map(m => ({ web: 'apache2', php: 'php', mysql: 'mariadb-server' })[m]).join(', ')} (installe-les d’abord)`); continue; } }
            if (P.app) d.apps[P.app] = Object.assign(d.apps[P.app] || {}, { running: true }, P.kind ? { kind: P.kind } : {});
            if (P.svc) { if (d.type !== 'server' || !d.services) { out.push(`W: ${p} : service réservé aux serveurs dans NETLAB.`); continue; } d.services[P.svc].installed = true; if (P.svc === 'dns') d.services.dns.on = true; }
            if (P.app === 'mysql' && G.NLApps) G.NLApps.mysqlEnsure(d);
            if (P.app === 'web') d.fs['/var/www/html/index.html'] = d.fs['/var/www/html/index.html'] || '<h1>Apache2 Default Page</h1><p>It works!</p>\n';
            out.push(`Setting up ${p} ...`);
            if (P.app === 'glpi') out.push('→ Ouvre http://' + (d.ip || 'IP-DU-SERVEUR') + '/glpi depuis le navigateur d’un poste du labo pour lancer l’assistant d’installation.');
            if (P.svc === 'dhcp') out.push('Job for isc-dhcp-server.service failed. (normal : configure le pool dans l’onglet Services puis « systemctl restart isc-dhcp-server »)');
          }
          out.push('Processing triggers for man-db ...');
          return { out: out.join('\n'), changed: true };
        });
      }
      return { out: 'E: Invalid operation ' + sub };
    }
    aptNet(what, fn) {
      // apt needs Internet: a DNS + default gateway are required (realistic constraint, simplified)
      const d = this.dev;
      if (!d.ip) return { out: 'Ign:1 http://archive.ubuntu.com/ubuntu noble InRelease\nErr:1 http://archive.ubuntu.com/ubuntu noble InRelease\n  Temporary failure resolving \'archive.ubuntu.com\'\nW: Pas d’adresse IP : configure le réseau avant d’utiliser apt.' };
      return fn();
    }
  }

  G.NLOS = { OS, installerSteps, applyInstall, quickInstall, WinCmd, LinuxShell, RemoteSession, defaultFs, macDash };
})(typeof window !== 'undefined' ? window : globalThis);
