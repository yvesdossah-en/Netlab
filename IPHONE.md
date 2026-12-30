# NetLab sur iPhone — procédure de vérification

À exécuter sur l'appareil réel. Ces étapes vérifient ce qu'une émulation **ne** prouve **pas** : installation, persistance, hors‑ligne, et mise à jour. Notez le résultat de chaque étape (OK / KO + ce que vous observez).

La version de l'application est affichée en bas à droite (barre d'état), p. ex. `NetLab v1.4.0 · 2026-12-30`. Notez‑la avant et après une mise à jour.

> **⚠ Point critique — fiabilité des sauvegardes (bug signalé).** Sur iPhone, l'app **ouverte depuis l'icône** (plein écran) et l'app **ouverte dans un onglet Safari** peuvent utiliser **deux stockages séparés** : un travail enregistré dans l'un peut être **invisible** dans l'autre. **Faites donc tout le test depuis l'icône**, de bout en bout. Avant d'enregistrer quoi que ce soit d'important, ouvrez **« Mes travaux » → 🔎 Diagnostic du stockage** : la ligne « Lancements comptés ici » doit augmenter à chaque réouverture (preuve que le stockage persiste), et un avertissement s'affiche si vous mélangez onglet et icône. En cas de doute, **« Exporter toutes mes sauvegardes »** place un fichier dans l'app Fichiers (iCloud), réimportable partout.

## 1. Installation depuis Safari
1. Ouvrir **https://yvesdossah-en.github.io/Netlab/** dans **Safari** (pas l'app Claude).
2. Bouton **Partager** → **Sur l'écran d'accueil** → **Ajouter**.
3. Lancer depuis l'icône NetLab : l'app doit s'ouvrir en **plein écran** (sans barre Safari).
   - ✔️ Attendu : icône NetLab présente, ouverture plein écran, version visible en bas.

## 2. Créer / modifier / enregistrer / récupérer un laboratoire (DEPUIS L'ICÔNE)
1. Poser un **routeur** et deux **PC**, les câbler, configurer des IP, faire un **ping** (doit réussir).
2. **Fichier → Enregistrer**, donner un nom. L'app doit répondre **« Travail enregistré et vérifié ✓ »** (le ✓ signifie qu'elle a **relu** la sauvegarde ; sans ce message, l'enregistrement n'est **pas** confirmé — exporter aussitôt un `.netlab`).
3. Ouvrir **« Mes travaux »** : l'enregistrement doit y figurer avec le bon nombre d'équipements.
4. **Fichier → Nouveau**, puis « Mes travaux » → **Rappeler** : le labo doit revenir **à l'identique**.
   - ✔️ Attendu : message « …vérifié ✓ », entrée visible, labo restauré.

## 3. Parcours réel du bug : Enregistrer → fermer → rouvrir **hors‑ligne** → ouvrir
1. Depuis l'**icône**, enregistrer un travail (voir §2, obtenir le ✓).
2. **Fermer complètement** l'app (balayer pour la retirer du sélecteur d'apps).
3. Activer le **mode Avion**.
4. **Rouvrir depuis l'icône**, ouvrir **« Mes travaux »**.
   - ✔️ Attendu : le travail est **présent** et **rappelable**.
   - ✖️ Si « Mes travaux » est **vide** : ouvrir **🔎 Diagnostic** et noter *Écriture*, *Lancements comptés*, *Mode d'affichage* et l'éventuel avertissement onglet/icône, puis **me transmettre ces lignes** (c'est ce qui dira si l'écriture a échoué, si les données sont absentes, illisibles, ou dans un autre contexte).

## 4. Démarrage en mode Avion (après mise en cache)
1. Lancer l'app **une fois** connecté (pour amorcer le cache).
2. Activer le **mode Avion**.
3. Fermer puis **rouvrir** l'app.
   - ✔️ Attendu : l'app **démarre et fonctionne** hors‑ligne (le service worker sert les fichiers). Si elle refuse de démarrer, le hors‑ligne n'est pas effectif — à signaler.

## 5. Export et réimportation d'un projet
1. **Fichier → Exporter un fichier .netlab** (le fichier est téléchargé).
2. **Fichier → Nouveau**, puis réimporter le `.netlab`.
   - ✔️ Attendu : le projet est **rechargé fidèlement**. (Rappel : états de pare‑feu/PAT et journaux ne sont **pas** restaurés — par conception.)

## 6. Mise à jour de l'application sans perte des travaux
1. Après une nouvelle publication, rouvrir l'app en ligne.
2. Une **bannière « Nouvelle version disponible — Recharger »** doit apparaître (ou fermer/rouvrir deux fois).
3. Toucher **Recharger** : la **version affichée** en bas doit changer.
4. Vérifier que **« Mes travaux »** et la sauvegarde automatique sont **conservés**.
   - ✔️ Attendu : nouvelle version active, travaux intacts.

## Remarques
- L'**enregistrement du service worker** (visible dans les réglages développeur) ne prouve pas, à lui seul, le bon fonctionnement hors‑ligne : seule l'**étape 4** le démontre.
- Les travaux sont stockés **dans le navigateur de l'appareil**. Vider les données de site / changer de navigateur peut les effacer : utilisez l'**export .netlab** (étape 5) pour tout travail important.
