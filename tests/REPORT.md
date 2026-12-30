# NetLab — rapport de tests

- **Commit testé** : `2a21bf3082` (`2a21bf30822557b14fab2b0d2733fd402f7848be`)
- **Navigateur** : Chromium 159.0.8154.112 (via Playwright 1.63.0)
- **Date** : 2026-12-30T12:12:20.544Z
- **Erreurs JS console** : aucune
- **Bilan** : 26 conforme(s) à l'oracle, 0 non conforme(s), 0 non exécutée(s) — sur 26

> « Conforme à l'oracle » = le résultat observé égale le résultat attendu (réussite **ou** échec attendu). Ce n'est pas une preuve d'implémentation réelle ; voir COVERAGE.md pour le périmètre.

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

## SLAAC (IPv6)

| Scénario | Attendu | Observé | Verdict |
|---|---|---|---|
| SLAAC : autoconfiguration réussie <br><small>ip6=2001:db8:a:0:269:4dff:fe19:9f0</small> | ok | ok | ✅ |
| SLAAC : adresse = préfixe annoncé + EUI-64 <br><small>mac=0069.4d19.09f0</small> | 2001:db8:a:0:269:4dff:fe19:9f0 | 2001:db8:a:0:269:4dff:fe19:9f0 | ✅ |
| SLAAC : préfixe /64 appliqué | 64 | 64 | ✅ |
| SLAAC : dans le préfixe 2001:db8:a::/64 <br><small>2001:db8:a:0:269:4dff:fe19:9f0</small> | oui | oui | ✅ |
| SLAAC : passerelle = lien-local du routeur (fe80::) <br><small>gw6=fe80::216:c8ff:fed8:223c</small> | oui | oui | ✅ |
| SLAAC : aucun routeur annonceur → pas d’adresse <br><small>ip6=(aucune)</small> | échec attendu | échec attendu | ✅ |

