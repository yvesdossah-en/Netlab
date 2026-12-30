# NetLab — tests reproductibles

Suite de tests **à oracle** (le résultat attendu, réussite **ou** échec, est fixé d'avance dans chaque scénario) exécutée dans un navigateur réel via Playwright, directement sur le moteur de l'application (`window.NL`, `window.CiscoCLI`, `window.NLFW`).

> **Portée.** « Conforme à l'oracle » = le comportement observé égale le comportement attendu. Cela **ne prouve pas** une implémentation cryptographique ou constructeur réelle. Voir `../COVERAGE.md` pour le périmètre, et `../EXPORTS.md` pour les limites des exports.

## Pré‑requis
- Node.js 18+
- Playwright installé (`npm i -D playwright`) **et** un navigateur Chromium (`npx playwright install chromium`).

## Exécution
Depuis le dossier `app/` :

```sh
# toutes les suites
node tests/run.mjs

# suites choisies
node tests/run.mjs routing hsrp ipsec fw6
```

Variables d'environnement utiles si Playwright/Chromium ne sont pas résolus automatiquement :

```sh
PW=/chemin/vers/playwright/index.js \
CHROME=/chemin/vers/chromium \
NETLAB_COMMIT=$(git rev-parse HEAD) \
node tests/run.mjs
```

## Sorties
- `tests/REPORT.json` — résultats structurés + métadonnées (commit, navigateur, date, erreurs console).
- `tests/REPORT.md` — rapport lisible : par suite, **Scénario | Attendu | Observé | Verdict** (✅ conforme / ❌ non conforme / ⏭️ non exécutée).

Chaque exécution enregistre le **commit testé** et la **version du navigateur**, pour que le rapport soit rattachable à un état précis du code.

## Suites
| Fichier | Contenu |
|---|---|
| `core.mjs` | L2/VLAN, isolation, inter‑VLAN, routage connecté/statique |
| `routing.mjs` | OSPFv2/v3, EIGRP, BGP, GRE — routes installées, prochain saut, retrait après panne |
| `hsrp.mjs` | rôle actif, continuité, bascule, retour (preempt) |
| `acl.mjs` | ordre, direction (in/out), protocole, port |
| `dhcp.mjs` | exclusions, collision routeur, doublons, masque/passerelle |
| `ipsec.mjs` | état SA, encaps ESP, hors‑ACL, deux sens, drop si SA down, panne de tunnel |
| `fw4.mjs` | pare‑feu IPv4 (zones, PAT, port) — **régression** |
| `fw6.mjs` | pare‑feu IPv6 (block/filter, SELF, état, expiration, link‑local, ND) |

## Ajouter une suite
Créer `tests/<nom>.mjs` exportant `export default async function (page) { … return résultats }`, chaque résultat étant `{ suite, name, exp, got, pass }`, puis l'ajouter à la liste par défaut de `run.mjs` (ou la passer en argument).

## Tests d’interface (parcours utilisateur réels)

Séparés des tests moteur. Ils pilotent l’app par des **taps réels** en émulation tactile iPhone (le guide se ferme par son bouton ✕, aucune manipulation du DOM, aucun clic forcé) :

    PW=/chemin/playwright/index.js CHROME=/usr/bin/google-chrome node tests/ui-run.mjs

Couverture : fermeture du guide + non-blocage du modal, atelier DHCP (Console DHCP), atelier DNS (Gestionnaire DNS + renouvellement DHCP client + réponse web IIS par le nom), assistant « Ajouter des rôles » (sélection multiple puis installation).
