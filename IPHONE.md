# NetLab sur iPhone — procédure de vérification

À exécuter sur l'appareil réel. Ces étapes vérifient ce qu'une émulation **ne** prouve **pas** : installation, persistance, hors‑ligne, et mise à jour. Notez le résultat de chaque étape (OK / KO + ce que vous observez).

La version de l'application est affichée en bas à droite (barre d'état), p. ex. `NetLab v1.2.0 · 2026-12-30`. Notez‑la avant et après une mise à jour.

## 1. Installation depuis Safari
1. Ouvrir **https://yvesdossah-en.github.io/Netlab/** dans **Safari** (pas l'app Claude).
2. Bouton **Partager** → **Sur l'écran d'accueil** → **Ajouter**.
3. Lancer depuis l'icône NetLab : l'app doit s'ouvrir en **plein écran** (sans barre Safari).
   - ✔️ Attendu : icône NetLab présente, ouverture plein écran, version visible en bas.

## 2. Créer / modifier / enregistrer / récupérer un laboratoire
1. Poser un **routeur** et deux **PC**, les câbler, configurer des IP, faire un **ping** (doit réussir).
2. **Fichier → Enregistrer** (conserve dans « Mes travaux » du navigateur).
3. **Fichier → Nouveau**, puis **Fichier → Ouvrir** / « Mes travaux » : le labo enregistré doit revenir **à l'identique**.
   - ✔️ Attendu : équipements, câbles et configurations restaurés.

## 3. Fermeture complète puis réouverture
1. Fermer l'app (balayer pour la retirer du sélecteur d'apps).
2. La rouvrir depuis l'icône.
   - ✔️ Attendu : le dernier travail (sauvegarde automatique) est toujours là.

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
