# NetLab — exports : portée et limites

Les exports sont des **supports de laboratoire**, pas des artefacts constructeur. Menu **Fichier → Exporter…**.

## Capture `.pcap` (Wireshark)

- **Nature** : **capture synthétique** reconstruite à partir du trafic *simulé* (pas une vraie capture réseau). Le nom du fichier et le message de confirmation le signalent.
- **Protocoles réellement encodés** :
  - **ARP** (requête/réponse) — complet.
  - **IPv4** + **ICMP** (echo/reply/unreachable/ttl) — **checksums IPv4 et ICMP calculés** (vérifiés par un lecteur indépendant, scapy).
  - **IPv4** + **TCP** et **UDP** — en‑têtes présents (ports, flags TCP) **et checksum de couche 4 calculé** sur le pseudo‑en‑tête IPv4 (checksum TCP vérifié correct par scapy ; UDP utilise la même fonction). Les segments n'ont pas de données applicatives (longueur L4 = en‑tête seul).
  - Les charges **DHCP/DNS** sont rendues au niveau **UDP** (ports 67/68, 53), **sans** les options détaillées.
- **Non encodé** : **IPv6 et ND** (ces trames sont **ignorées**, pas converties — pour éviter toute corruption). Le message indique le nombre de trames ignorées.
- **Vérification** : la capture a été relue par **scapy** (code indépendant de l'encodeur) — dissection ARP/IPv4/ICMP correcte, checksums IPv4 valides. Les checksums IPv4/ICMP seuls **ne valident pas** TCP, UDP ni IPv6.

## Configurations IOS `.txt`

- **Cible** : chaque **routeur** et **commutateur** du laboratoire (`show running-config`). Les hôtes (PC/serveurs) ne sont pas inclus.
- **Nature** : syntaxe **façon IOS, pédagogique**. **Non garantie** compatible avec un équipement Cisco réel (ni avec un vrai ASA/pfSense). À **relire et tester** avant toute réutilisation sur du matériel.
- **Éléments non exportés / approximés** : seules les commandes modélisées par le simulateur apparaissent ; des éléments d'une vraie config (certificats, détails de plateforme, options non simulées) sont absents.
- **Profils pare‑feu** : « ASA » / « pfSense » sont des **étiquettes** d'un même moteur NetLab ; leur export ne constitue **pas** une configuration constructeur équivalente.

## En résumé

Ces fichiers servent à **apprendre, comparer et préparer** un vrai labo. Ils restent des **supports** tant que leur compatibilité réelle n'a pas été vérifiée sur l'équipement cible.
