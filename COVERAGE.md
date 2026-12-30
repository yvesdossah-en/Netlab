# NetLab — matrice de couverture (honnête)

**Statut au commit indiqué dans `tests/REPORT.md`.** Les résultats ci‑dessous concernent **la version actuelle du moteur**, exécutée dans Chromium via Playwright (voir `tests/REPORT.md` pour le commit et le navigateur exacts). « Testé » signifie *vérifié par un scénario à oracle* (résultat attendu fixé d'avance) ; cela **ne prouve pas** une conformité constructeur ni une implémentation réelle.

Légende : ✅ **Testée** (scénarios précis) · 🟡 **Partiellement testée** · ⚪ **Présente mais non testée** · ⛔ **Non prise en charge / simplifiée par conception**

## Testée par scénarios à oracle (voir `tests/`)

| Fonction | Ce qui est vérifié | Suite |
|---|---|---|
| ARP / ICMP (echo·reply) | résolution + joignabilité, échecs attendus | toutes |
| Commutation L2, VLAN, trunk, isolation | même /24 OK, VLAN différents sans routeur = isolés | core |
| Routage connecté + statique | joignabilité, échec sans passerelle/route | core, acl, ipsec |
| Inter‑VLAN (router‑on‑a‑stick, dot1Q) | VLAN10↔VLAN20 via sous‑interfaces | core |
| OSPFv2 | **route installée (code O), prochain saut, retrait après panne**, joignabilité | routing |
| OSPFv3 (IPv6) | joignabilité routeur→LAN distant | routing |
| EIGRP | **route (code D), prochain saut, retrait après panne**, joignabilité | routing |
| BGP (inter‑AS) | route installée (code B), joignabilité | routing |
| RIPng (IPv6) | propagation de route + contrôle négatif | ripng |
| HSRP | **rôle actif, continuité, bascule, retour (preempt)** | hsrp |
| VRRP | **rôle maître, continuité, bascule, retour (preempt)** | vrrp |
| Wi‑Fi (AP, WPA2) | **association selon SSID/PSK, connectivité, rejet mauvais PSK/SSID** | wifi |
| DHCPv6 | pool serveur + attribution d'adresse côté client dans le préfixe | dhcpv6 |
| DHCPv6 approfondi | **stateful (options DNS + domaine, bail stable par MAC, clients distincts), stateless (information-request : adresse SLAAC inchangée, options seules), relais `ipv6 dhcp relay destination` (serveur central, sélection du pool par le préfixe du lien) + contrôle négatif** | dhcpv6plus |
| SLAAC (IPv6) | **adresse dérivée du préfixe annoncé (EUI‑64), /64, passerelle = lien‑local routeur, échec sans routeur annonceur** | slaac |
| ACL (standard/étendue) | **ordre (1re correspondance), direction (in/out), protocole, port** | acl |
| DHCP (pool routeur) | **exclusions, pas de collision routeur, pas de doublon, masque/passerelle** | dhcp |
| DHCP (serveur hôte) | **paramètres obtenus (adresse/masque/passerelle/DNS), bail lié au bon serveur, renouvellement, épuisement du pool, serveur arrêté → pas de bail** | services |
| DNS (serveur hôte) | **résolution A, CNAME→A, serveur interrogé = DNS reçu en DHCP, NXDOMAIN, aucun DNS configuré (nodns), serveur arrêté (timeout)** | services |
| NAT/PAT | PAT LAN→WAN (via pare‑feu) | fw4 |
| Pare‑feu zones IPv4 | règles, refus implicite, PAT, filtrage par port | fw4 |
| Pare‑feu zones IPv6 | **block/filter, SELF, état directionnel, corrélation id ICMPv6, expiration, link‑local non routé, ND préservé** | fw6 |
| IPsec site‑à‑site (simulé) | **état SA, encaps ESP (compteur), 2 sens, hors‑ACL en clair, drop du trafic ACL si SA down, panne d'un tunnel établi** | ipsec |

## Ateliers guidés avec panne (diagnostic) — utilisables sur iPhone

- **« Panne DHCP / DNS à diagnostiquer »** : les postes reçoivent une adresse mais le pool distribue un **serveur DNS inexistant** → IP OK, **résolution KO**. Diagnostic par `ipconfig /all` + ping passerelle vs `ping srv.lab`, correction du DNS distribué, renouvellement. Reproduit automatiquement (panne → `timeout` ; correction → `192.168.10.1`).
- **« Panne DHCPv6 (relais) à diagnostiquer »** : le client en `ipv6 address dhcp` n'obtient qu'un **lien-local** car la **destination de relais est erronée** (`::9` au lieu de `::2`). Diagnostic (`show ipv6 interface brief`, pool serveur prêt, `show running-config interface`), correction du relais. **Validation complémentaire** (suite `export6`) : **connectivité après attribution** par `ping6` — passerelle on-link (sans route par défaut), puis serveur central via une **route par défaut configurée STATIQUEMENT** (`ipv6 route ::/0`). La route par défaut **apprise par RA** est **expliquée dans le guide mais n'est pas exercée** par le harnais ; l'adresse vient du DHCPv6, la route non.
- **« Panne DNS : nom impossible à résoudre »** : réseau joignable **par IP** mais `intranet.lab` non résolu (**enregistrement A manquant**). Diagnostic (`ping` IP OK, `nslookup srv.lab` OK, `intranet.lab` NXDOMAIN), ajout de l'enregistrement, puis **accès au service web par son nom**. Reproduit automatiquement (suite `dnsfix`), avec deux niveaux **distingués** : avant → NXDOMAIN (pas de réponse HTTP) ; après → résolution `192.168.20.1`, **port TCP 80 ouvert** (socket) **puis réponse HTTP effective** servie (page « It works! »). Port ouvert ≠ réponse applicative : les deux sont vérifiés séparément.

## Export : configuration vs état appris (vérifié)

La suite **`export6`** vérifie que `show running-config` n'émet **que la configuration** et **jamais l'état dynamique** : une interface `ipv6 address dhcp` ressort comme **intention** (pas l'adresse obtenue), les **baux DHCPv6** attribués n'apparaissent **pas** dans la config du serveur, les **routes IPv6 statiques** sont émises mais **pas** les routes apprises.

## Partiellement testée

| Fonction | Testé | Non encore vérifié |
|---|---|---|
| OSPFv3 (IPv6) | joignabilité routeur→LAN distant | table de routage v6, retrait de route |
| GRE | joignabilité du tunnel | inspection de l'encapsulation, GRE over IPsec |
| NAT statique 1:1 | — (seul le PAT est testé) | traductions statiques, directions |
| IPv6 adressage | même /64, isolation inter‑/64, routage routeur‑niveau, **SLAAC bout‑en‑bout (suite slaac)** | hôte→hôte routé en IPv6 de bout en bout |

## Présente dans le code, **non testée par oracle**

Contrôleur Wi‑Fi (WLC — l'AP autonome est testé) · VoIP / CME · IoT (capteurs/actionneurs) · OT / Modbus · AAA / 802.1X · SNMP · Syslog · NTP · NetFlow · FTP / TFTP (serveur) · Frame Relay · PPPoE · PPP/CHAP · redistribution de routes.

➡️ Ces fonctions **existent** mais leur profondeur **n'est pas démontrée**. À traiter par des scénarios dédiés avant toute affirmation de fiabilité.

## Non prise en charge / simplifiée par conception

- **Vrais systèmes constructeurs** : NetLab est un **modèle pédagogique** ; aucun IOS/ASA/pfSense réel n'est exécuté. Les profils « ASA » / « pfSense » sont des étiquettes.
- **Cryptographie réelle** : IPsec modélise l'**état** des SA et le **drop/encapsulation logique**, sans vrai échange IKE ni chiffrement.
- **Capture PCAP** : **synthétique**. Encodés : ARP, IPv4 + ICMP (checksum calculé), UDP/TCP (en‑têtes, checksum L4 = 0). **Non encodés** : IPv6 et ND. Voir `EXPORTS.md`.
- **Configs exportées** : style IOS **pédagogique**, non garanties compatibles avec un équipement réel. `show running-config` émet désormais aussi le **bloc IPv6** (`ipv6 unicast-routing`, `ipv6 address …`, pools DHCPv6, `ipv6 dhcp server`, `ipv6 dhcp relay destination`, drapeaux `ipv6 nd`). Voir `EXPORTS.md`.
- **Persistance** : états de pare‑feu, table PAT et journaux **non restaurés** au rechargement d'un `.netlab`.
- **Sauvegardes (« Mes projets enregistrés »)** : le **parcours Enregistrer → fermer → rouvrir depuis l'icône** a été **confirmé sur un iPhone réel** de l'utilisateur (projet retrouvé, y compris un ancien projet). Ce constat vaut **pour ce parcours précis sur cet appareil** ; il n'est **pas généralisé** aux autres iOS/navigateurs, au mode onglet, à la mémoire saturée ni à l'éviction système. L'écriture est **vérifiée par relecture** avant d'annoncer « enregistré ✓ », avec garde anti‑écrasement, miroir IndexedDB, **Diagnostic** et **export de secours** (voir `IPHONE.md`).
- **Résolution DNS sur IPv6 (AAAA) : non modélisée.** La résolution de noms est **IPv4 uniquement** (enregistrements A/CNAME via le serveur DNS joint en IPv4). L'option **DNS de DHCPv6/SLAAC est bien distribuée** (`dns6`) et affichée, mais elle **n'est pas utilisée pour résoudre un nom** : il n'y a pas d'enregistrements AAAA ni de requête DNS sur IPv6. Les ateliers de résolution DNS sont donc en IPv4.
- **Mono‑poste** : pas de collaboration multi‑utilisateur.

## Limite de méthode

Tous les tests tournent en **émulation Chromium** (Playwright) :
- **Tests moteur** (`tests/run.mjs`, 133 scénarios) : exécutés sur `index.html` chargé en `file://`, sans tactile — ils valident la logique du moteur contre un oracle.
- **Tests d'interface** (`tests/ui-run.mjs`, 14 scénarios) : exécutés en **émulation tactile iPhone** (contexte « iPhone 13 », `hasTouch`), par **taps réels** sur des éléments visibles, sans manipulation du DOM ni clic forcé ; le guide est fermé par son bouton ✕.

Cette **émulation tactile iPhone** reproduit la cinématique d'interaction mais **ne remplace pas** un essai sur **Safari / iPhone réel** (voir `IPHONE.md`) ni une validation multi‑navigateur.
