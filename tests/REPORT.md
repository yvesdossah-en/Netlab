# NetLab — rapport de tests

- **Commit testé** : `15c6f10267` (`15c6f10267eb6d2ecd0b42ba55b19d18b49fb637`)
- **Navigateur** : Chromium 159.0.8154.112 (via Playwright 1.63.0)
- **Date** : 2026-12-30T12:45:01.138Z
- **Erreurs JS console** : aucune
- **Bilan** : 133 conforme(s) à l'oracle, 0 non conforme(s), 0 non exécutée(s) — sur 133

> « Conforme à l'oracle » = le résultat observé égale le résultat attendu (réussite **ou** échec attendu). Ce n'est pas une preuve d'implémentation réelle ; voir COVERAGE.md pour le périmètre.

## Cœur L2/L3 IPv4

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| LAN même /24 (A→B) | ok | ok | ✅ |
| Sous-réseaux différents sans passerelle (échec attendu) | échec | échec | ✅ |
| Isolation VLAN même /24 sans routeur (échec attendu) | échec | échec | ✅ |
| Routage inter-VLAN (dot1Q, VLAN10→VLAN20) | ok | ok | ✅ |

## Routage

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| OSPF : route vers 10.3.0.0/24 installée (code O) <br><small>code=O nh=172.16.12.2</small> | ok | ok | ✅ |
| OSPF : prochain saut = 172.16.12.2 (R2) <br><small>nh=172.16.12.2</small> | ok | ok | ✅ |
| OSPF : R1→LAN R3 joignable | ok | ok | ✅ |
| OSPF : route retirée après panne du lien | retirée | retirée | ✅ |
| OSPF : R1→LAN R3 injoignable après panne | échec | échec | ✅ |
| EIGRP : route vers 10.3.0.0/24 installée (code D) <br><small>code=D nh=172.16.12.2</small> | ok | ok | ✅ |
| EIGRP : prochain saut = 172.16.12.2 (R2) <br><small>nh=172.16.12.2</small> | ok | ok | ✅ |
| EIGRP : R1→LAN R3 joignable | ok | ok | ✅ |
| EIGRP : route retirée après panne du lien | retirée | retirée | ✅ |
| EIGRP : R1→LAN R3 injoignable après panne | échec | échec | ✅ |
| BGP : route 10.2.0.0/24 installée (code B) <br><small>code=B nh=192.0.2.2</small> | ok | ok | ✅ |
| BGP : R1→LAN R2 joignable | ok | ok | ✅ |
| OSPFv3 : R1→LAN R3 (2001:db8:c::1) joignable | ok | ok | ✅ |
| GRE : tunnel R1→R2 (10.255.0.2) joignable | ok | ok | ✅ |

## RIPng (IPv6)

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| RIPng : R1→LAN R3 (2001:db8:c::1) joignable | ok | ok | ✅ |
| Contrôle négatif : sans RIPng, R1→LAN R3 injoignable | échec | échec | ✅ |

## HSRP

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| Rôle actif : R1 (priorité 110) détient le VIP <br><small>R1=true R2=false</small> | ok | ok | ✅ |
| Continuité : A→B via la passerelle virtuelle | ok | ok | ✅ |
| Bascule : R2 reprend le VIP après panne de R1 | ok | ok | ✅ |
| Bascule : A→B maintenu via R2 | ok | ok | ✅ |
| Retour (preempt) : R1 reprend le rôle actif après rétablissement <br><small>R1=true</small> | ok | ok | ✅ |
| Retour : A→B toujours fonctionnel | ok | ok | ✅ |

## VRRP

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| Rôle maître : R1 (priorité 110) détient le VIP <br><small>R1=true R2=false</small> | ok | ok | ✅ |
| Continuité : A→B via la passerelle virtuelle | ok | ok | ✅ |
| Bascule : R2 reprend le VIP après panne de R1 | ok | ok | ✅ |
| Bascule : A→B maintenu via R2 | ok | ok | ✅ |
| Retour (preempt) : R1 redevient maître après rétablissement | ok | ok | ✅ |

## ACL IPv4

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| Ordre : deny avant permit → bloqué | échec | échec | ✅ |
| Ordre : permit avant deny → autorisé | ok | ok | ✅ |
| Protocole : deny icmp → ping bloqué | échec | échec | ✅ |
| Protocole : deny tcp → ping (icmp) autorisé | ok | ok | ✅ |
| Port : deny tcp eq 80 → port 80 bloqué | fermé | fermé | ✅ |
| Port : deny tcp eq 80 → port 22 ouvert | ouvert | ouvert | ✅ |
| Contrôle : sans ACL → ping autorisé | ok | ok | ✅ |
| Direction : deny appliqué en sortie (out) → bloqué | échec | échec | ✅ |

## DHCP IPv4

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| Attribution : le client reçoit une IP du pool <br><small>C1=192.168.50.1</small> | ok | ok | ✅ |
| Pas de collision avec le routeur (.254) <br><small>C1=192.168.50.1 C2=192.168.50.2 routeur=192.168.50.254</small> | ok | ok | ✅ |
| Deux clients → adresses distinctes (pas de doublon) <br><small>192.168.50.1 / 192.168.50.2</small> | ok | ok | ✅ |
| Exclusion .1–.10 respectée (1re adresse ≥ .11) <br><small>C1=192.168.50.11</small> | ok | ok | ✅ |
| Masque et passerelle fournis au client <br><small>mask=255.255.255.0 gw=192.168.50.254</small> | ok | ok | ✅ |

## Services (DHCP serveur + DNS)

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| DHCP : bail obtenu (état « bound ») <br><small>ok=true</small> | bound | bound | ✅ |
| DHCP : adresse dans la plage 192.168.10.100+ <br><small>192.168.10.100</small> | oui | oui | ✅ |
| DHCP : masque transmis | 255.255.255.0 | 255.255.255.0 | ✅ |
| DHCP : passerelle transmise | 192.168.10.254 | 192.168.10.254 | ✅ |
| DHCP : serveur DNS transmis | 192.168.10.1 | 192.168.10.1 | ✅ |
| DHCP : bail lié au bon serveur (sid) | 192.168.10.1 | 192.168.10.1 | ✅ |
| DHCP : exclusion de l’adresse du serveur (jamais 192.168.10.1 au client) <br><small>192.168.10.100</small> | respecté | respecté | ✅ |
| DHCP : renouvellement réussi <br><small>ip=192.168.10.100</small> | ok | ok | ✅ |
| DHCP : adresse toujours valide après renouvellement <br><small>192.168.10.100 → 192.168.10.100</small> | oui | oui | ✅ |
| DHCP : 1er client servi (pool=1) <br><small>192.168.10.100</small> | ok | ok | ✅ |
| DHCP : 2e client NON servi (pool épuisé) <br><small>ip2=(vide)</small> | non servi | non servi | ✅ |
| DHCP : 2e client reste sans adresse | vide | vide | ✅ |
| DHCP : serveur arrêté → pas de bail <br><small>état=failed</small> | échec | échec | ✅ |
| DHCP : client sans adresse si serveur indisponible | vide | vide | ✅ |
| DNS : enregistrement A résolu <br><small>err=none</small> | 192.168.10.1 | 192.168.10.1 | ✅ |
| DNS : CNAME résolu vers l’A cible <br><small>err=none</small> | 192.168.10.1 | 192.168.10.1 | ✅ |
| DNS : serveur interrogé = DNS reçu en DHCP | 192.168.10.1 | 192.168.10.1 | ✅ |
| DNS : nom inexistant → NXDOMAIN | nxdomain | nxdomain | ✅ |
| DNS : aucun serveur DNS configuré → erreur nodns | nodns | nodns | ✅ |
| DNS : serveur arrêté → délai (timeout) | timeout | timeout | ✅ |

## Atelier DNS

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| Réseau joignable par IP (ping 192.168.20.1) <br><small>pc=192.168.20.100</small> | reply | reply | ✅ |
| Le DNS fonctionne pour un nom connu (srv.lab) | 192.168.20.1 | 192.168.20.1 | ✅ |
| Nom manquant → impossible à résoudre (NXDOMAIN) <br><small>serveur=192.168.20.1</small> | nxdomain | nxdomain | ✅ |
| Requête HTTP par nom AVANT correction → nom non résolu <br><small>code navigateur NXDOMAIN</small> | nom non résolu | nom non résolu | ✅ |
| Nom résolu après ajout de l’enregistrement A <br><small>err=none</small> | 192.168.20.1 | 192.168.20.1 | ✅ |
| Accès réseau : port TCP 80 ouvert (socket, ≠ réponse applicative) <br><small>ip=192.168.20.1</small> | open | open | ✅ |
| Réponse HTTP EFFECTIVE reçue via le nom (page « It works! ») <br><small>title=Apache2 Ubuntu Default Page: It works</small> | oui | oui | ✅ |

## DHCPv6

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| Serveur : pool DHCPv6 enregistré (préfixe 2001:db8:1::/64) <br><small>{"name":"LANPOOL","prefix":"2001:db8:1::","plen":64,"dns":"","domain":""}</small> | ok | ok | ✅ |
| Client : adresse DHCPv6 reçue dans le préfixe (attribution côté client) <br><small>ip6 client=2001:db8:1::1000</small> | ok | ok | ✅ |

## DHCPv6 approfondi

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| Stateful : H1 obtient une adresse du préfixe 2001:db8:1::/64 <br><small>ip6=2001:db8:1::1000</small> | oui | oui | ✅ |
| Stateful : option DNS transmise | 2001:db8:1::53 | 2001:db8:1::53 | ✅ |
| Stateful : option domaine transmise | lab.local | lab.local | ✅ |
| Stateful : passerelle = lien-local du serveur (fe80::) <br><small>gw6=fe80::231:3fff:feec:6e9d</small> | oui | oui | ✅ |
| Stateful : deux clients → adresses distinctes <br><small>2001:db8:1::1000 / 2001:db8:1::1001</small> | oui | oui | ✅ |
| Stateful : bail stable par MAC (même adresse au renouvellement) <br><small>2001:db8:1::1000 → 2001:db8:1::1000</small> | oui | oui | ✅ |
| Stateless : adresse obtenue par SLAAC (pas par DHCPv6) <br><small>ip6=2001:db8:2:0:2b8:d5ff:fe13:feaf</small> | oui | oui | ✅ |
| Stateless : information-request fournit le DNS | 2001:db8:2::53 | 2001:db8:2::53 | ✅ |
| Stateless : information-request fournit le domaine | stateless.lab | stateless.lab | ✅ |
| Stateless : l’adresse N’EST PAS modifiée par DHCPv6 <br><small>2001:db8:2:0:2b8:d5ff:fe13:feaf</small> | inchangée | inchangée | ✅ |
| Relais : client servi par le serveur central (préfixe du lien 2001:db8:a::/64) <br><small>ip6=2001:db8:a::1000</small> | oui | oui | ✅ |
| Relais : option DNS du serveur central | 2001:db8:a::53 | 2001:db8:a::53 | ✅ |
| Relais : option domaine du serveur central | relay.lab | relay.lab | ✅ |
| Relais : passerelle = routeur-relais sur le lien (fe80::) <br><small>gw6=fe80::24a:9fff:feae:cede</small> | oui | oui | ✅ |
| Relais retiré : client NON servi (aucun serveur joignable sur le lien) <br><small>ip6=vide</small> | non servi | non servi | ✅ |

## DHCPv6 export + connectivité

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| Export : interface cliente émet l’intention « ipv6 address dhcp » | oui | oui | ✅ |
| Export : l’adresse OBTENUE n’est PAS émise comme config statique <br><small>apprise=2001:db8:a::1000</small> | absente | absente | ✅ |
| Export : route par défaut STATIQUE présente | oui | oui | ✅ |
| Export serveur : définition de pool présente | oui | oui | ✅ |
| Export serveur : baux (adresses attribuées) ABSENTS de la config <br><small>bail=2001:db8:a::1000</small> | absents | absents | ✅ |
| Connectivité : passerelle on-link joignable (ping6, sans route par défaut) | reply | reply | ✅ |
| Connectivité : serveur central joignable via la route par défaut STATIQUE (ping6) <br><small>adresse=DHCPv6 ; route par défaut=STATIQUE (ipv6 route ::/0), non RA</small> | reply | reply | ✅ |

## SLAAC (IPv6)

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| SLAAC : autoconfiguration réussie <br><small>ip6=2001:db8:a:0:293:edff:fe39:556a</small> | ok | ok | ✅ |
| SLAAC : adresse = préfixe annoncé + EUI-64 <br><small>mac=0093.ed39.556a</small> | 2001:db8:a:0:293:edff:fe39:556a | 2001:db8:a:0:293:edff:fe39:556a | ✅ |
| SLAAC : préfixe /64 appliqué | 64 | 64 | ✅ |
| SLAAC : dans le préfixe 2001:db8:a::/64 <br><small>2001:db8:a:0:293:edff:fe39:556a</small> | oui | oui | ✅ |
| SLAAC : passerelle = lien-local du routeur (fe80::) <br><small>gw6=fe80::23d:3eff:fe00:bb39</small> | oui | oui | ✅ |
| SLAAC : aucun routeur annonceur → pas d’adresse <br><small>ip6=(aucune)</small> | échec attendu | échec attendu | ✅ |

## Wi-Fi

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| Association (SSID+PSK corrects) + ping passerelle <br><small>assoc=true ping=true</small> | ok | ok | ✅ |
| Mauvais PSK → pas d’association | non associé | non associé | ✅ |
| SSID inconnu → pas d’association | non associé | non associé | ✅ |

## IPsec (simulé)

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| SA montée (clés OK, crypto map réciproque) <br><small>state=QM_IDLE</small> | up | up | ✅ |
| ESP : encapsulation effective quand SA active (encaps>0) <br><small>encaps=1</small> | ok | ok | ✅ |
| Trafic protégé PC1→PC2 : OK quand SA active | ok | ok | ✅ |
| Deux sens : PC2→PC1 également OK | ok | ok | ✅ |
| Clés non concordantes → SA DOWN <br><small>raison=clés pré-partagées non concordantes</small> | down | down | ✅ |
| Raison correcte (clés) | ok | ok | ✅ |
| Trafic protégé PC1→PC2 bloqué quand SA inactive (pas de clair) | échec | échec | ✅ |
| Hors ACL crypto (PC1→203.0.113.2) : routé normalement malgré SA inactive | ok | ok | ✅ |
| Panne d’un tunnel établi : trafic protégé retombe | ok/échec | ok/échec | ✅ |

## Pare-feu IPv4

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| CLIENT(LAN)→PUBLIC(WAN) autorisé (règle par défaut + PAT) | ok | ok | ✅ |
| PUBLIC(WAN)→CLIENT(LAN) refusé | échec | échec | ✅ |
| CLIENT(LAN)→WEB(DMZ) refusé (pas de règle) | échec | échec | ✅ |
| Règle WAN→DMZ tcp/80 : HTTP PUBLIC→WEB ouvert | ouvert | ouvert | ✅ |
| Règle WAN→DMZ tcp/80 : SSH (22) reste refusé | fermé | fermé | ✅ |

## Pare-feu IPv6

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| LAN→WAN autorisé (règle) + ND fonctionnel en mode filter | ok | ok | ✅ |
| WAN→LAN nouvelle connexion entrante refusée | échec | échec | ✅ |
| LAN→DMZ refusé (pas de règle) | échec | échec | ✅ |
| État directionnel : réponse autorisée, entrant inverse refusé | ok/échec | ok/échec | ✅ |
| Suivi d’état : corrélation src/dst/proto/id <br><small>{"src":"2001:db8:b::10","dst":"2001:db8:a::10","proto":"icmp6","token":123783627,"from":"LAN","to":"WAN","until":1798634</small> | ok | ok | ✅ |
| Expiration d’état : purge après délai <br><small>avant=1 après=0</small> | ok | ok | ✅ |
| SELF : accès pare-feu refusé sans règle | échec | échec | ✅ |
| SELF : accès pare-feu autorisé avec règle LAN→SELF | ok | ok | ✅ |
| Link-local (fe80::) non routé entre zones | échec | échec | ✅ |
| Mode block : tout IPv6 jeté (défaut sûr) | échec | échec | ✅ |
| Règle WAN→DMZ ICMPv6 → PUBLIC→WEB autorisé | ok | ok | ✅ |
| RA (134) multicast ff02::1 → exempté (portée lien) | exempté | exempté | ✅ |
| Redirect (137) link-local fe80 → exempté (portée lien) | exempté | exempté | ✅ |
| Multicast ff02 (echo) → exempté (non routé entre zones) | exempté | exempté | ✅ |
| RA (134) portée GLOBALE (anormal) → FILTRÉ (pas d’exception trop large) | filtré | filtré | ✅ |

