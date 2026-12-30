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
| DHCPv6 | **pool serveur + attribution d'adresse côté client dans le préfixe** | dhcpv6 |
| ACL (standard/étendue) | **ordre (1re correspondance), direction (in/out), protocole, port** | acl |
| DHCP (pool routeur) | **exclusions, pas de collision routeur, pas de doublon, masque/passerelle** | dhcp |
| NAT/PAT | PAT LAN→WAN (via pare‑feu) | fw4 |
| Pare‑feu zones IPv4 | règles, refus implicite, PAT, filtrage par port | fw4 |
| Pare‑feu zones IPv6 | **block/filter, SELF, état directionnel, corrélation id ICMPv6, expiration, link‑local non routé, ND préservé** | fw6 |
| IPsec site‑à‑site (simulé) | **état SA, encaps ESP (compteur), 2 sens, hors‑ACL en clair, drop du trafic ACL si SA down, panne d'un tunnel établi** | ipsec |

## Partiellement testée

| Fonction | Testé | Non encore vérifié |
|---|---|---|
| OSPFv3 (IPv6) | joignabilité routeur→LAN distant | table de routage v6, retrait de route |
| GRE | joignabilité du tunnel | inspection de l'encapsulation, GRE over IPsec |
| NAT statique 1:1 | — (seul le PAT est testé) | traductions statiques, directions |
| IPv6 adressage | même /64, isolation inter‑/64, routage routeur‑niveau | SLAAC bout‑en‑bout, hôte→hôte routé |

## Présente dans le code, **non testée par oracle**

Contrôleur Wi‑Fi (WLC — l'AP autonome est testé) · VoIP / CME · IoT (capteurs/actionneurs) · OT / Modbus · SLAAC (bout‑en‑bout) · AAA / 802.1X · SNMP · Syslog · NTP · NetFlow · FTP / TFTP (serveur) · Frame Relay · PPPoE · PPP/CHAP · redistribution de routes.

➡️ Ces fonctions **existent** mais leur profondeur **n'est pas démontrée**. À traiter par des scénarios dédiés avant toute affirmation de fiabilité.

## Non prise en charge / simplifiée par conception

- **Vrais systèmes constructeurs** : NetLab est un **modèle pédagogique** ; aucun IOS/ASA/pfSense réel n'est exécuté. Les profils « ASA » / « pfSense » sont des étiquettes.
- **Cryptographie réelle** : IPsec modélise l'**état** des SA et le **drop/encapsulation logique**, sans vrai échange IKE ni chiffrement.
- **Capture PCAP** : **synthétique**. Encodés : ARP, IPv4 + ICMP (checksum calculé), UDP/TCP (en‑têtes, checksum L4 = 0). **Non encodés** : IPv6 et ND. Voir `EXPORTS.md`.
- **Configs exportées** : style IOS **pédagogique**, non garanties compatibles avec un équipement réel. Voir `EXPORTS.md`.
- **Persistance** : états de pare‑feu, table PAT et journaux **non restaurés** au rechargement d'un `.netlab`.
- **Mono‑poste** : pas de collaboration multi‑utilisateur.

## Limite de méthode

Tous les tests tournent en **émulation Chromium** (Playwright). Ils ne remplacent pas un essai sur **Safari / iPhone réel** (voir `IPHONE.md`) ni une validation multi‑navigateur.
