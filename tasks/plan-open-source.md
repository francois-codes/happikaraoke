# Plan : HappiKaraoke en open source, utilisable par d'autres

> Statut : **proposition, à valider** (rien n'est implémenté). Rédigé le 2026-12-02.
> Contexte : aujourd'hui l'app, le répertoire, l'éditeur de grilles et Data Karaoké sont pensés pour une seule
> installation (Louis / François). Le but : qu'une autre personne installe l'app, ait **ses propres stats**,
> **ses propres grilles**, et puisse **cumuler** son répertoire avec celui de Louis (activable / désactivable).

## 1. Constat (état actuel)

| Élément | Où c'est aujourd'hui | Problème pour un autre utilisateur |
|---|---|---|
| Base SQLite (réglages, utilisateurs, sessions, file d'attente) | `resources/db.sqlite`, **versionnée dans git** et copiée **dans le bundle de l'app** (`src/shared/db/index.ts`, `extraResources`) | Livre le `song_folder` de Louis/François et une **clé API Perplexity** (publique). En prod, la base est dans le `.app` : remplacée à chaque mise à jour, et l'app écrit dans son propre bundle. |
| Répertoire | `songs-library/` dans le dépôt (1 830 `.txt`), mais pas dans le DMG | L'app ne sait pas où sont les chansons au premier lancement ; un seul dossier possible (`song_folder`). |
| Lives / soirées | `<parent du dossier de chansons>/HappiKaraoke lives/` (`soirees.ts`) + `journal/` (`journal.ts`) | Données perso rangées **à côté du répertoire** : mélange contenu partagé / données personnelles. |
| Grilles à corriger | `.grilles-a-corriger.json` **dans** le dossier de chansons (`gridFlags.ts`) | Idem : écrit dans un répertoire qui pourrait être celui de quelqu'un d'autre. |
| Images de couverture | `<dossier de chansons>/images/` (`coverImages.ts`) | Personnel, mais rangé dans le répertoire. |
| Éditeur de grilles | Service séparé sur `http://127.0.0.1:8777` (`GRID_EDITOR_URL`, `endpoints/gridEditor.ts`) | Pas livré avec l'app ; l'import Ultimate Guitar n'apparaît que s'il tourne. |
| Data Karaoké | Script `scripts/data-karaoke/build-site-data.mjs` + `catalogue.json` dans le dossier des lives + artifact Claude à URL codée en dur (`DATA_KARAOKE_URL`, `soireeFormat.ts`) | Publication manuelle via Claude, propre à Louis ; pas utilisable par d'autres. |

## 2. Architecture cible : 3 couches séparées

### Couche A — Le logiciel (dépôt `happikaraoke`, open source)
L'app Electron + serveur, **l'éditeur de grilles** (intégré ou module livré avec), **le générateur de stats**.
Ne contient **aucune donnée personnelle ni aucun secret**. Le DMG livre une base **vide** (migrations Drizzle seulement).

### Couche B — Les répertoires (« bibliothèques »)
Une bibliothèque = un dossier de `.txt` au format [SONG_FORMAT.md](../SONG_FORMAT.md) + un manifeste `library.json` :

```json
{ "id": "louis-happikaraoke", "name": "Répertoire HappiKaraoke", "author": "…", "version": "2026.12.02", "format": 1 }
```

- L'app gère une **liste de bibliothèques** (nouvelle table `library` : `id`, `name`, `kind` local/github, `path` ou `source`, `enabled`, `priority`).
- **« Mes grilles »** : bibliothèque locale créée au premier lancement (`~/Documents/HappiKaraoke/Mes grilles`), **la seule modifiable**. L'éditeur et l'import Ultimate Guitar y écrivent.
- **Bibliothèques abonnées** (ex. le répertoire de Louis) : **lecture seule**, mises à jour depuis GitHub (bouton « Mettre à jour », ajoute / met à jour, ne touche jamais « Mes grilles »).
- **Recherche / lecture** : fusion des bibliothèques activées. En cas de doublon (même artiste + titre), la plus prioritaire gagne ; « Mes grilles » est toujours en tête.
- **Modifier une grille abonnée** = la copier dans « Mes grilles » (surcharge locale), jamais écrire dans la bibliothèque abonnée.
- **Identifiant de chanson** = `bibliothèque/fichier` (au lieu du nom de fichier seul), pour que file d'attente, journal et stats restent valides quand on active / désactive une bibliothèque.
- Les métadonnées d'un morceau (année, genre, BPM, nationalité, voix — aujourd'hui `catalogue.json`) passent dans **l'en-tête de la grille** : elles voyagent avec le répertoire.

### Couche C — Les données personnelles (par installation, jamais dans git)
Dans le dossier de données de l'app (`app.getPath('userData')`, soit `~/Library/Application Support/HappiKaraoke`), ou un dossier choisi par l'utilisateur (ex. Dropbox pour le synchroniser entre Macs) :

```
HappiKaraoke/
  db.sqlite              réglages, clés API, utilisateurs, sessions, liste des bibliothèques
  lives/                 <id>.json, .live-en-cours.json, .lives-ignores.json
  journal/               historique des passages
  grilles-a-corriger.json
  images/                images de couverture
  stats/                 site Data Karaoké généré
```

Conséquence : **les stats sont forcément celles de la personne qui a installé l'app**, quel que soit le répertoire utilisé.

## 3. Data Karaoké pour tout le monde
- Une page **`/stats`** servie par l'app (même serveur Express, accessible aux invités sur le réseau) calculée à partir des lives locaux. Reprend la logique de `build-site-data.mjs`.
- **Publication facultative** : « Exporter en HTML » (fichier autonome) ou publication vers une adresse configurée dans les réglages. L'URL de Louis devient **un réglage**, plus une constante.
- Le site public de Louis continue de fonctionner (même format de données), via son réglage.

## 4. Éditeur de grilles
- Court terme : le livrer avec l'app (lancé par Electron) au lieu d'un service à part ; `GRID_EDITOR_URL` reste réglable.
- Moyen terme : mode « Éditer » dans l'app, écrit dans « Mes grilles ».
- À vérifier : dans quel dépôt est l'éditeur aujourd'hui, et sa licence.

## 5. ⚠️ Points à trancher avant de publier quoi que ce soit

1. **Droits sur les paroles.** Le code peut être open source ; les paroles sont protégées par le droit d'auteur, et `songs-library/` est déjà public sur GitHub. Pistes : dépôt du répertoire **privé** (accès sur invitation), ou répertoire public **sans paroles** (accords + structure), ou chacun apporte ses grilles et l'app ne livre que quelques exemples libres de droits. À vérifier avec un juriste et à décider avec François (propriétaire du dépôt).
2. **Clé API Perplexity exposée** (`resources/db.sqlite`, sur `main` et dans les DMG publiés) : **François doit la révoquer** sur son compte Perplexity. Réécrire l'historique git n'y changerait rien.
3. **Licence du code** (MIT, GPL…) : à choisir avec François.
4. **Données existantes de Louis** : migrer ses lives, journal et images depuis Dropbox vers la nouvelle organisation sans rien perdre (ou pointer le dossier de données vers Dropbox).

## 6. Étapes (chacune = une PR, testable seule)

| # | Étape | Contenu | Risque |
|---|---|---|---|
| 1 | **Base sans secrets** (urgent) | Base livrée vide de réglages perso ; au premier lancement, copie de la base dans `userData` ; arrêt du suivi git de `resources/db.sqlite` (remplacée par les migrations / un seed). | Moyen : chemin de la base en prod ; migration de la base existante de Louis. |
| 2 | **Données perso dans `userData`** | Lives, journal, grilles à corriger, images : déplacement + migration automatique depuis les anciens emplacements. Réglage « dossier de données » (pour Dropbox). | Moyen : ne rien perdre, ne pas casser la publication Data Karaoké. |
| 3 | **Plusieurs bibliothèques** | Table `library`, « Mes grilles », fusion à la recherche, priorités, activer / désactiver, identifiant `bibliothèque/fichier`. Répertoire de Louis livré dans le DMG comme bibliothèque désactivable. | **Élevé** : touche `song.ts`, la recherche, la file d'attente → vérifier les invariants (parsing, affichage, scroll). |
| 4 | **Data Karaoké intégré** | Page `/stats`, export HTML, URL de publication en réglage ; métadonnées dans l'en-tête des grilles. | Faible à moyen. |
| 5 | **Éditeur de grilles intégré** | Livré avec l'app, écrit dans « Mes grilles ». | Moyen (packaging). |
| 6 | **Mise à jour des bibliothèques depuis GitHub** | Bouton « Mettre à jour », ajout / mise à jour sans toucher aux surcharges locales. | Faible. |
| 7 | **Documentation open source** | README pour un nouvel utilisateur, `CONTRIBUTING.md`, licence, comment créer et partager sa bibliothèque. | Faible. |

Les étapes 1 et 2 sont utiles même sans projet open source (sécurité, mises à jour de l'app sans perte de données).

## 7. Vérification (à chaque étape)
- `npm run typecheck`, `npm run test:regression`, `npm run test:electron`.
- App réelle : démarrer une session → changer de chanson → synchro du scroll → connexion d'un invité.
- Scénarios : installation neuve (aucune donnée), mise à jour depuis la version actuelle (données de Louis), admin + plusieurs invités.

## Ce que j'ai testé
Rien : document de conception. Constat établi en lisant `src/shared/db/index.ts`, `src/shared/lib/data/*.ts`,
`src/shared/endpoints/gridEditor.ts`, `scripts/data-karaoke/build-site-data.mjs`, `electron-builder.yml`.
