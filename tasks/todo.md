# Noter un morceau à ajouter (touche N) — implémenté

Objectif (demande de Louis, 2026-12-19) : en live, noter vite un morceau demandé qu'on n'a pas, même mal orthographié ; le retoucher ensuite avant qu'il entre dans la liste des morceaux à ajouter. Choix de Louis : retouche dans Tabmania, liste finale = « Demandes des invités » de Tabmania, touche N.
- [x] `src/shared/lib/data/songNotes.ts` (+ `songNotesFile.ts`) : `.morceaux-a-ajouter.json` dans le dossier des chansons, écrit par l'appli seule (écriture atomique, comme `.grilles-a-corriger.json`), exclu de la liste des chansons.
- [x] Endpoints admin `POST /song-notes/add` et `/song-notes/remove` (`src/shared/endpoints/songNotes.ts`).
- [x] `SongNoteButton` : touche N (admin, pas pendant une saisie ni une autre fenêtre), bouton dans l'en-tête sur écran large (≥ 1280 px ; l'en-tête doit tenir sur un iPad), champ libre, Entrée enregistre, message « Noté : … » avec Annuler. Les touches tapées dans le champ sont arrêtées en phase de capture : P, S, R, T, flèches… ne se déclenchent pas.
- [x] Tabmania (`~/dev/tabmania`, hors de ce dépôt) : section « À vérifier · noté en live » en haut de « Demandes des invités » (⌘P), champs artiste / titre, suggestions iTunes Search, Valider (Entrée) → demande « noté en live » (`editeur-donnees/notes-live.json`), ✕ = supprimer, Annuler.

## What I tested

- `npm run typecheck` OK ; `npm run test:regression` 85/85 (4 nouveaux tests `song-notes.test.ts`).
- `npm run test:electron` OK en entier (nouvelle étape « song notes » : invité refusé, N ouvre le champ, « pr tq stromae » tapé sans marquer la grille ni ouvrir les réglages, Entrée enregistre avec la chanson en cours, l'invité ne bouge pas, Annuler supprime, fichier pas listé comme chanson). Deux passages précédents avaient échoué sur des étapes sans rapport (alignement des fenêtres, fenêtre chanteuse), puis réussi.
- Tabmania sur une copie des données (port 8779) : notes affichées, suggestion iTunes choisie, Entrée valide, la demande apparaît « noté en live », grille existante reconnue (✓ Dalida), Annuler la validation, ✕ puis remettre.
- Non fait : `test:champion`, vrai serveur Tabmania (port 8777) pas relancé, pas d'essai pendant un vrai live.

# Mon retour (table XR18) façon MX-Q — implémenté (sans vu-mètres)

Objectif (demande de Louis, 2026-12-07/08) : chaque musicien règle son propre retour (bus aux mono de la XR18) depuis son iPad, dans HappiKaraoke, comme MX-Q. Prototype validé : `tasks/mockups/mon-retour-ipad.html` (en ligne : https://claude.ai/artifact/UhSQYULhZAR17izYwiBDGU).

Décisions de Louis :
- **Pas de réglage par chanson.**
- **iPad en paysage.**
- **Panneau à côté de la grille.**
- **Séparation très visible entre groupes et voies.**
- **Rien tant que l'admin n'a pas activé.**
- **Code à 4 chiffres** : il reste le même d'une session à l'autre jusqu'à « Nouveau code ». L'appareil le retient.
- **4 groupes par musicien**, façon MCA.

- [x] Protocole et table :
  - `src/shared/lib/mixer/osc.ts` : codec OSC, sans librairie.
  - `faderLaw.ts` : loi fader X Air ↔ dB.
  - `groups.ts` : groupes par défaut d'après les noms, une voie dans un seul groupe, décalage du même nombre de dB.
  - `driver.ts` : interface du pilote de table.
- [x] `src/server/mixer/xair.ts` (serveur uniquement, UDP) :
  - recherche par `/xinfo`, en broadcast général et par réseau local, ou sur une IP saisie à la main ;
  - abonnement `/xremote` renouvelé toutes les 8 s, table « perdue » après 20 s sans réponse ;
  - lecture des noms, couleurs, mutes, envois aux et niveaux des bus ;
  - écrit **uniquement** les envois aux et le niveau général des bus.
  - Injecté au démarrage dans `server.ts` (`MIXER_PORT` pour les tests).
- [x] `src/shared/lib/mixer/controller.ts` :
  - réglages dans la table `config` (`mixer_enabled`, `mixer_code`, `mixer_ip`, `mixer_buses`), donc pas de migration ;
  - accès : admin (userId) ou code ;
  - liste blanche : bus proposés, voies connues, `master` ;
  - messages `mixer:status`, `mixer:state`, `mixer:level`.
- [x] Endpoints `src/shared/endpoints/mixer.ts` : status, state (en POST, pour que le code n'apparaisse jamais dans une URL), level, et settings réservés à l'admin. Le contrôleur est chargé à la demande pour rester hors du bundle client.
- [x] Client :
  - `MixerButton` (🎧 dans l'en-tête : admin ou Musicien, seulement si activé) ;
  - `MixerPanel` par-dessus la droite de la grille, **sans la redimensionner** : volume général + 4 groupes fixes, bande turquoise, voies qui défilent, filtres, choix du retour ;
  - `MixerCodePrompt`, `MixerGroupsEditor`, `MixerFader` ;
  - `MixerSettings` dans les réglages admin : interrupteur, état de la connexion, IP manuelle, code + « Nouveau code », retours proposés ;
  - stockage sur l'appareil dans `lib/mixerLocal.ts`.
- [x] Fausse XR18 (`tests/support/fakeXr18.ts`, lancée par `node scripts/fake-xr18.mjs`), tests `tests/regression/mixer.test.ts`, bloc « Mon retour » dans `tests/electron/smoke.cjs`.
- [ ] Vu-mètres (`/meters`) : pas encore faits.
- [ ] Essai sur la vraie XR18 de Louis.

## What I tested

- `npm run typecheck` : OK.
- `npm run test:regression` : 56/56 (OSC, loi de fader, groupes, pilote contre une fausse XR18, droits des endpoints, code qui persiste).
- `npm run test:electron` : 26 PASS, dont 3 « Mon retour » : rien tant que l'admin n'active pas, code demandé une fois puis mémorisé, bus lus sur la table, envoi écrit sur la fausse XR18 (seulement des sends / masters de bus), changements faits sur la table suivis, grille ni redimensionnée ni scrollée, désactivation = panneau fermé et bouton caché.
- Captures relues : out/electron-smoke/mixer-admin.png, mixer-band.png.
- Vu-mètres (2026-12-08) : régression 59/59 (décodage /meters/1, abonnement seulement quand demandé, diffusion ~10/s seulement quand un panneau est ouvert, code exigé) ; test Electron : ch Louis à −6 dB affiché, master avec la sortie du bus ; capture mixer-band.png relue.
- Pas testé : la vraie XR18 de Louis. À vérifier dessus : ordre des retours stéréo dans /meters/1 (aux puis FX 1–4 supposé) et que les barres bougent avec le son.

# Mesure à cheval : `->` et accord tenu `(X)` — implémenté (version A, turquoise)

Objectif (demande de Louis, 2026-12-04) : quand la dernière ligne chantée d'une partie enchaîne sur un instrumental dont la 1re mesure est déjà commencée, on écrit `| Eb  ->` puis, dans la partie suivante, une ligne sans `| ` en tête qui commence par `(Eb)` (accord tenu, pas rejoué). Maquette : `tasks/mockups/mesure-a-cheval.html` ; Louis a choisi A (surlignage turquoise de l'appli, complété).

- [x] Appli : `src/client/lib/chordToken.ts` (`parseChordToken` : `(X)`, `X->`, `(X)->`, `->`), utilisé par `ChordOrWord.tsx` (lignes d'accords seules) et `ChordAndLyrics.tsx` (accords au-dessus des paroles). `->` dessiné comme une barre (jamais surligné) ; `(X)` surligné atténué, parenthèses comprises (`ChordLabel held`, classe `.chord-held` dans `base.css`, couleurs dédiées clair/sombre) et **transposé** (avant : jamais transposé). Lecteur `song.ts` / `chord.ts` inchangé.
- [x] Éditeur de grilles (Dropbox `Claude-grilles/editeur`, sauvegarde dans `sauvegardes-editeur/2026-12-04-mesure-a-cheval/`) : `->` en bleu comme les barres, `(X)` en orange atténué (`--held`), vue grille et mode texte ; le % de barres (éditeur et page Structure) compte comme barré tout ce qui précède la 1re barre d'une ligne qui commence par `(X)`, et la page Structure ne propose plus de barrer ces accords.
- [x] Cas ajouté à `Accords crash test.txt` (bibliothèque Dropbox et `songs-library/`), test `tests/regression/chord-token.test.ts`, bloc « mesure à cheval » dans `tests/electron/smoke.cjs`.
- [ ] Skill happikaraoke-grille (plugin claude.ai) : texte à coller par Louis (sections « Flèche » et « Barres de mesure »).

## What I tested

- `npm run typecheck` OK.
- `npm run test:regression` : 66/66 (dont 13 cas `parseChordToken`).
- `npm run test:electron` : tout PASS, dont « mesure à cheval » (admin + invité : `(Eb)` atténué, `->` jamais surligné, transposition +2 → `(F)` chez les deux, retour à 0) ; captures `out/electron-smoke/cheval-*.png` (clair, sombre transposé, invité).
- Éditeur sur le vrai crash test : `(Eb)` en `--held`, deux `->` en bleu, aucun `->` coloré comme un accord, ligne `(Eb) Bb/Eb | …` absente des « accords sans barre » ; mode texte idem ; page Structure : 11/11 sur l'extrait.
- Pas testé : recopie des barres R / L / G de l'éditeur sur un paragraphe qui contient `(X)` ; iPad / téléphones réels.

# CI guard `le_champion.webp` & symlinks multi-CLI — implémenté

Objectif : empêcher toute modification de l'affichage de l'easter egg `le_champion.webp` dans `FlexModal` via un check CI requis sur toutes les PR, et ajouter les symlinks de parité multi-CLI (`GEMINI.md`, `AGENTS.md`, `.agents/skills`).

- [x] Garde-fou statique et intégrité binaire (`scripts/check-le-champion.mjs`) : SHA-256 + taille exacte de `src/client/assets/le_champion.webp`, import & `<img src={image} alt="#flex" />` exact dans `FlexModal.tsx`, `modalSize="w-[60vw]"`, montage `<FlexModal />` dans `SettingsPanel.tsx` / `Menu.tsx`, scan anti-masquage CSS/Tailwind.
- [x] Garde-fou runtime Electron (`tests/electron/le-champion.cjs` + `scripts/run-le-champion-check.mjs`, script `npm run test:champion`) : lance l'app Electron isolée (port 18082), ouvre la modale depuis Settings, vérifie le SHA-256 des octets servis au navigateur, les dimensions naturelles (1200×800), la taille rendue (`>100px` et `>=45%` du viewport) + ratio d'aspect, les styles calculés de l'`<img>` et de tous ses ancêtres, l'absence d'occlusion sur 5 points (`elementFromPoint`), et la richesse des pixels capturés (`capturePage`).
- [x] Job CI dédié `le-champion-guard` dans `.github/workflows/ci.yml` (en parallèle de `test`, à rendre requis dans la branch protection de `main`).
- [x] Symlinks agent : `GEMINI.md -> CLAUDE.md`, `AGENTS.md -> CLAUDE.md`, `.agents/skills -> ../.claude/skills`.

## What I tested

- `npm run typecheck` OK (client + server).
- `npm test` OK (`test:invariants` + `test:regression`).
- `npm run test:champion` OK en local : garde-fou statique PASS + runtime Electron PASS (image rendue 442×295px, 150 buckets couleur, SHA-256 vérifié).

# Lives ↔ Data Karaoké — implémenté

Objectif (demande de Louis) : la fenêtre Lives parle de publication sur Data Karaoké (plus de « stats officielles »), montre si chaque live est en ligne, et ouvre sa page sur le site.

- [x] Libellés : « Seuls les lives de type « Live » sont publiés sur Data Karaoké », type « Live (publié sur Data Karaoké) », « (non publié) » dans la liste.
- [x] État de publication : la synchro écrit `HappiKaraoke lives/.data-karaoke-publie.json` ({ publishedAt, hash, lives: [ids] }) ; `listSoirees` en déduit `web` = en ligne / mise à jour en attente (fichier modifié après la publication) / en attente / non publié.
- [x] Liste : petit ✓ vert après le titre d’un live en ligne ; « ⏳ … » ou « Non publié » sous les autres ; détail : bouton « Voir sur Data Karaoké » pour un live déjà en ligne.
- [x] Electron : les liens https://claude.ai/ s'ouvrent dans le navigateur (setWindowOpenHandler), le reste ne change pas.
- [x] Synchro (hors dépôt app) : `build-site-data.mjs --mark-published` (PR #21), tâche de 6 h et skill mis à jour.

## What I tested

- `npm run typecheck` OK ; `npm run test:regression` 49/49 (nouveau : en attente → en ligne → modifié depuis, répète jamais publiée, fichier d'état illisible ignoré, ancre de la page du live).
- `npm run test:electron` : toutes les étapes PASS ; nouvelle étape « Lives window » : libellés Data Karaoké, ✓ vert après le titre, « Non publié », lien vers la page du live. Captures : `out/electron-smoke/lives-data-karaoke.png`, `lives-data-karaoke-detail.png`.
- Fichier d'état réel écrit pour l'état actuel du site (65 lives, hash identique à la dernière publication).
- Non testé : le clic réel sur « Voir sur Data Karaoké » (ouverture dans le navigateur via `shell.openExternal`), ni l'app installée.

# Nouveau menu (admin, chanteur, musicien) — implémenté

Objectif (demande de Louis, maquette validée) : un menu rangé, sans ce qu'il n'utilise pas, et des invités chanteur / musicien.

- [x] Admin : blocs « Réglages » (accords, barre de structure, scroll musicien, mode sombre, modes guitariste et batteur), « Lives » (Lives, Grilles à corriger), « Bibliothèque » (Ajouter une grille Ultimate Guitar, Catalogue · N chansons, dossier des chansons), « Plus » replié (ancien historique CSV, diagnostics scroll), déconnexion.
- [x] Scroll master sorti du menu : bouton 👑 dans l'en-tête (`ScrollMasterButton`, même id `scroll-master`) ; le dernier admin qui appuie prend la main.
- [x] Invités : « Chanteur | Musicien » en haut du menu, mémorisé par appareil (`karaoke:guestRole`), Chanteur par défaut (paroles seules) ; Musicien active accords, barre de structure et scroll musicien ; chaque réglage reste modifiable. « Scroll musicien » n'apparaît qu'en Musicien.
- [x] Emoji du menu en noir et blanc (`grayscale` dans `SettingEmoji`).
- [x] IA / clé Perplexity supprimées (composants et endpoints `ai.ts`) ; remplacées par « Ajouter une grille (Ultimate Guitar) » qui passe par l'éditeur de grilles local (`/api/importer`, port 8777) : visible seulement si l'éditeur répond, ne remplace jamais une grille existante.
- [x] « Stats » renommé « Catalogue · N chansons ». En-tête : espacement réduit pour tenir sur une largeur iPad.

## What I tested

- `npm run typecheck` OK ; `npm run test:regression` 36/36.
- `npm run test:electron` : toutes les étapes PASS. L'invité du test joue « iPad musician » en profil Musicien ; nouvelle étape « menu » : blocs admin, IA et Perplexity absents, couronne dans l'en-tête qui tient dans 820 px, invité Chanteur par défaut sans accords ni scroll musicien, passage en Musicien. Captures : `out/electron-smoke/menu-admin.png`, `menu-chanteur.png`, `menu-musicien.png`.
- Non testé : l'import Ultimate Guitar de bout en bout (éditeur de grilles lancé), iPad / téléphones réels.

# Journal des morceaux dans Dropbox — implémenté

Objectif (demande de Louis) : l'historique des morceaux joués ne doit plus dépendre de la base SQLite rangée dans l'application (remplacée à chaque mise à jour).

- [x] `src/shared/lib/data/journal.ts` : chaque morceau lancé est ajouté à `HappiKaraoke lives/journal/AAAA-MM_<ordinateur>.jsonl` (une ligne JSON, un fichier par mois et par Mac pour éviter les conflits Dropbox). Rien n'est jamais effacé : la règle des 2 minutes est appliquée à la lecture ; doublons fusionnés ; ligne illisible ignorée.
- [x] `addSessionLog` écrit aussi dans le journal (sans jamais bloquer un changement de morceau si Dropbox ou le dossier manquent).
- [x] Les lives (■, « À qualifier », ajout manuel) lisent le journal ; à la première lecture, la base actuelle est recopiée une fois dans le journal (`.import-base-faite`).
- [x] La base SQLite garde son rôle (invités, file d'attente, ancien historique CSV) : aucune migration.

## What I tested

- `npm run typecheck` OK ; `npm run test:regression` 36/36 (3 nouveaux : règle des 2 minutes et doublons, import unique puis survie à une base vidée, écriture au lancement d'un morceau).
- `npm run test:electron` : toutes les étapes PASS ; le journal du test contient bien les morceaux lancés.
- Non testé : deux Mac en même temps sur le même Dropbox.

# Lives (▶ / ■, qualification, setlist WhatsApp) — implémenté

Objectif (demande de Louis) : une « session » = un live, pas l'appli ouverte pour vérifier des grilles. Le live est marqué en direct (▶ / ■) ou retrouvé après coup, qualifié à la main, et seuls les lives de type « Live » comptent dans les stats officielles. Les lives sont écrits en JSON dans un dossier Dropbox, car la base SQLite de l'appli installée vit dans le bundle et est remplacée par une mise à jour (constaté : l'historique d'avril à octobre 2026 n'est plus dans la base installée).

- [x] `src/shared/lib/data/soireeFormat.ts` (pur) : types, type de live (`live` / `repete` / `amis`), découpage « Artiste - Titre » sur le premier « - », texte WhatsApp (en-tête 🤖🤖 habituel + commentaires), détection `detectLives` (≥ 10 morceaux, ≥ 1 h, pause > 45 min = coupure ; testée sur le journal réel du 13 au 22/11 : retrouve exactement les 3 lives, rien d'autre).
- [x] `src/shared/lib/data/soirees.ts` : un fichier par live dans `<parent du dossier des chansons>/HappiKaraoke lives/`, live en cours dans `.live-en-cours.json`, groupes ignorés dans `.lives-ignores.json` ; création depuis ▶/■, depuis un groupe détecté ou depuis un premier/dernier morceau choisi à la main. Aucune migration de la base.
- [x] Endpoints `/soirees/*` (admin vérifié côté serveur) + message socket `soiree:changed` pour garder le bouton synchro entre admins.
- [x] En-tête admin : ▶ démarre (ce qui a été lancé avant — balance, tests — ne compte pas) ; ■ rouge avec le temps écoulé (écrans larges) → titre, type, commentaires, puis setlist à décocher + « Copier pour WhatsApp ».
- [x] Réglages → « Lives » : « À qualifier » (Qualifier / Ignorer), « + Ajouter un live » (jour 06:00 → 06:00, clic premier puis dernier morceau), liste des lives (type hors stats signalé), suppression.
- [x] Texte WhatsApp (format choisi par Louis) : `🤖🤖 2026-11-21 · Titre - Timelapse 04h07, 46 morceaux 🤖🤖`, une ligne par morceau joué, puis `*Commentaires*` et les commentaires tels quels.
- [x] Bouton de la file d'attente : icône liste (☰) au lieu d'un « play », pour ne pas le confondre avec ▶.
- [x] Bouton « Terminer la session » supprimé (la session technique se ferme toujours seule après 4 h sans morceau). Le test Electron qui le cliquait vérifie maintenant son absence et le bouton ▶ / ■.

## What I tested

- `npm run typecheck` OK ; `npm run test:regression` 33/33 (7 nouveaux : ▶/■, cases décochées et texte WhatsApp, live vide, découpage des noms, ids sûrs, détection, qualification / ignorer / ajout manuel / type).
- `npm run test:electron` : toutes les étapes PASS, dont « Electron live button replaces the end-of-session button ». Capture : `out/electron-smoke/live-stop.png`.
- Non testé : un vrai live de bout en bout dans l'appli de Louis (l'appli installée occupait le port 8081), le copier-coller dans WhatsApp, l'iPad. Après les tests Electron, faire un `npm run build` complet avant toute release.

# Couleurs des voix dans les duos — implémenté

Objectif (demande de Louis, maquette validée sur 70 duos réécrits) : voir qui chante quoi, en vue chanteurs comme en vue musicien / admin, sans rien décaler.

- [x] `src/shared/lib/song/voices.ts` (fonctions pures) : voix trouvées dans les titres de paragraphes (`[Couplet 1 (Andrea, piano solo)]`) et les préfixes `Nom :` ; `Duo` / `Tous` / `?` réservés ; parenthèses = l'autre voix, `(Céline : …)` = voix nommée, `(Solo)`, `(Instru)`… = indication grise. Activé seulement si la grille nomme au moins 2 voix (ou 1 dans un morceau tagué `duo`).
- [x] Faux positifs écartés en scannant les 2 012 grilles : paroles avec deux-points (« Elle m'dit : »), indications musicales en titre (`+ Drums`, `Gitarre Electrique`, `Modulation F`), solfège, majuscules criées. Restent activés : les duos et quelques vrais morceaux à plusieurs voix (Destiny's Child, Fredericks Goldman Jones, Notre-Dame de Paris, Starmania…).
- [x] `SongComponent` annote les lignes (voix courante portée de ligne en ligne, remise à zéro à chaque titre) ; `VoiceText.tsx` peint les morceaux de texte ; `Section` affiche la puce du chanteur et l'indication.
- [x] Couleurs uniquement (fond + `box-shadow`, pas de marge ni de padding, pas de gras) : basculer les accords ne décale aucune ligne. Paroles seules : tout le texte en couleur. Accords : paroles neutres, seuls les noms, les puces et les parenthèses en couleur.
- [x] Doc : section « Voices in Duets » dans `SONG_FORMAT.md`.

## What I tested

- `npm run typecheck` OK ; `npm run test:regression` 35/35 (9 nouveaux tests dans `voices.test.ts`).
- Appli en dev sur un dossier de test (70 duos réécrits + quelques grilles normales) : invité navigateur sur Manhattan-Kaboul, accords affichés puis masqués, thème clair puis sombre : couleurs correctes, lignes à la même place (même décalage vertical pour toutes, aucun retour à la ligne nouveau).
- Non testé : vrai iPad / téléphone, fenêtre Electron admin à la main.

# Barre de structure à droite du morceau — implémenté

Objectif (demande de Louis, maquette A validée) : savoir où on en est dans la structure, avec les couleurs des parties, et avoir un « ascenseur » qu'on n'a pas.

- [x] `StructureBar` (écran de session, par-dessus le bord droit de la zone de défilement, hors du contenu : ne décale aucune ligne ni aucune ancre de défilement) : un segment par partie titrée, longueur réelle, couleurs de `.section-color-bar` (famille inconnue en gris clair), repères courts (Intro, C1, PR, R, Pont, Solo, Outro ; cachés sur petit écran et sous 13 px), cadre = partie visible, partie en cours en gras.
- [x] Partie en cours = dernière ancre de section atteinte (`useSongSections`), comme ↑ / ↓ : l'appli garde la dernière ligne de la partie précédente en haut, donc la règle « tiers de l'écran » se trompait.
- [x] Scroll master : un toucher sur un segment saute à la partie par le même chemin que ↑ / ↓ (`animateJumpToAnchor` + instantané `transition: 'section'` aux invités), via l'événement `karaoke:section-jump` (`lib/sectionJump.ts`). Les autres (invités, admin non master) voient la barre sans pouvoir toucher.
- [x] Réglage « Barre de structure » (par appareil, `localStorage` `karaoke:structureBar`, activé par défaut).
- [x] Retour de Louis : barre trop fine → bande de 16 px, repères en 12 px, cadre de 3 px. Palette plus vive, refrains en **rouge**, partagée par les barres de gauche, le fond des titres et la barre de structure (variables `--section-*` dans `base.css`) : intro/outro gris, couplet bleu, pré-refrain violet, refrain rouge, pont orange, solo/interlude jaune.
- [x] Bug signalé par Louis : la barre n'apparaissait qu'après avoir désactivé / réactivé le réglage. Cause : à l'ouverture d'un morceau, `#song-lines` n'était pas encore rendu, la barre abandonnait sans plus jamais réessayer. Elle cherche maintenant les paroles à chaque mesure et observe la zone de défilement. Test Electron ajouté (recharger un invité sur un morceau en cours → barre visible) : échoue avec l'ancien code, passe avec le nouveau.

## What I tested

- `npm run typecheck` OK ; `npm run test:regression` 26/26.
- `npm run test:electron` : toutes les étapes PASS, dont la nouvelle « structure bar » : un segment par partie titrée chez l'admin et l'invité, boutons seulement chez le scroll master, cadre visible, toucher sur « Outro » chez l'admin → l'invité suit et la barre met « Outro » en gras, réglage masque la barre chez l'invité seulement. Captures : `out/electron-smoke/structure-bar-admin.png`, `structure-bar-follower.png`.
- Non testé : vrais téléphones / iPad (largeur, toucher), longue chanson réelle avec beaucoup de parties.

# Images de couverture (⌘Y / ⌘U / ⌘I) — implémenté

Objectif : l'admin recouvre l'écran de tous les invités avec une image du dossier `<dossier des chansons>/images` (ordre alphabétique du Finder). ⌘Y = 1re image, ⌘U = 2e, ⌘I = 3e ; le même raccourci ou Échap la retire ; un autre raccourci passe à l'autre image. Les admins ne sont jamais recouverts : ils voient un bandeau « Couverture n affichée aux invités ». Image entière sur fond noir (bandes noires si le format diffère).

Choix : ⌘K (recherche) et ⌘O (dossier des chansons) étaient pris ; ⌘Y, ⌘U, ⌘I sont libres dans l'appli et dans le menu Electron par défaut.

- [x] `src/shared/lib/data/coverImages.ts` : liste des images (jpg, jpeg, png, webp, gif ; fichiers cachés et autres ignorés), tri « Finder » (`localeCompare` fr, insensible à la casse, nombres naturels), image n → état `{ index, file, version }` (version = date du fichier, pour que le navigateur recharge une image remplacée).
- [x] État `cover` dans la config de session (donc renvoyé par `fetchSessionConfig` aux invités qui arrivent en cours de route) ; message socket `cover:changed`.
- [x] Endpoints : `POST /cover` (admin vérifié côté serveur, `requireAdminInOpenSession` exporté ; 404 « Pas d'image n°3… » si l'image n'existe pas) et `GET /cover-image?index=n` (sert le fichier).
- [x] Le dossier `images` n'apparaît plus comme une chanson.
- [x] `CoverLayer` (écran de session) : raccourcis admin, couverture plein écran (z-index au-dessus de tout) pour les invités, bandeau pour l'admin. Échap ne retire la couverture que si aucune fenêtre (recherche, transposition, QR, IA) n'est ouverte.
- [x] `assets/CHEATSHEET.md` : ⌘Y / ⌘U / ⌘I et Échap ajoutés (après fusion de « grilles à corriger » dans `main`).

## What I tested

- `npm run typecheck` OK ; `npm test` (comme la CI) : invariants Vitest 7/7, régression 19/19 dont 2 nouveaux tests (ordre Finder, fichiers non-images ignorés, nombres naturels, image manquante, dossier absent).
- `npm run test:electron` : 19 étapes PASS, dont 2 nouvelles : ⌘Y recouvre l'invité (image chargée, plein écran) mais pas l'admin, qui voit le bandeau ; l'invité qui recharge la page retrouve la couverture ; ⌘U passe à l'image 2, ⌘U à nouveau la retire ; ⌘I sans 3e image affiche une erreur à l'admin et ne recouvre personne ; Échap retire ; ⌘Y sur un invité ne fait rien ; `images` absent de la liste des chansons. Captures : `out/electron-smoke/cover-admin.png`, `cover-follower.png`.
- Non testé : tes vraies images Dropbox sur de vrais téléphones / la TV (format, poids ~1 Mo par image sur le Wi-Fi).

# Préférence ♯ / ♭ (touche B) — PLAN validé, pas encore implémenté

Objectif : comme sur Ultimate Guitar, l'admin choisit l'écriture des altérations pour tout le monde. La touche `B` fait tourner : **Bémols ♭** → **Dièses ♯** → **Auto** (comportement actuel). **Le mode revient en Auto dès qu'on change de morceau ou de transposition** (demande de Louis : une nouvelle tonalité doit repartir de l'écriture par défaut). Il revient aussi en Auto au redémarrage de l'appli.

Faits vérifiés : tous les accords passent par `ChordLabel` (`Chord.tsx`) → `transposeChord(songKey, transpo, label)`. Sans transposition, l'accord est affiché tel qu'écrit dans le fichier ; en transposant, ♯/♭ dépend de la tonalité d'arrivée (`tonality.ts`). La transposition est diffusée à tous via `setTranspo` + message `transpo:changed`.

Branche : `feat/accidental-preference`, à créer depuis `main` au moment de l'implémentation.

## Étapes

- [ ] 1. `src/shared/lib/transpose/tonality.ts` : `type AccidentalMode = 'auto' | 'flat' | 'sharp'` et 4e paramètre optionnel de `transposeChord` (défaut `'auto'`). **En `'auto'`, le code actuel est exécuté tel quel** (aucun changement de comportement). En `'flat'`/`'sharp'` : fondamentale et basse réécrites avec l'altération choisie, y compris sans transposition et sans tonalité connue. Pas de `Cb`, `Fb`, `E#`, `B#` ; les notes naturelles ne bougent pas.
- [ ] 2. Test de régression sur **tous les accords de `songs-library`** : en `auto`, résultat identique à aujourd'hui pour chaque transposition (−11…+11) ; en `flat`/`sharp`, même hauteur que `auto`, aucune altération opposée, et même nombre de caractères (la mise en page ne peut pas bouger).
- [ ] 3. État partagé : `accidentalMode` dans la config de session (serveur) et le store (client) ; endpoint `setAccidentalMode` + message socket `accidental:changed` (calqués sur la transposition) ; lu au chargement via `fetchSessionConfig` pour les invités qui arrivent en cours de route. **Retour en Auto côté serveur** dans `changeSong` et `setTranspo` (avec diffusion du message), pour que tous les écrans repassent en Auto en même temps.
- [ ] 4. `ChordLabel` passe `accidentalMode` à `transposeChord`.
- [ ] 5. Touche `B` (admin, désactivée quand une fenêtre est ouverte) + court message « Bémols ♭ / Dièses ♯ / Auto » ; mode affiché dans la fenêtre de transposition (`T`). `assets/CHEATSHEET.md` mis à jour.

## Risques (chemins critiques : `transpose/**`, `SongComponents/**`)

- Parsing des accords (invariant 1) : `chord.ts` et `note.ts` ne changent pas ; le test couvre tout le répertoire.
- Affichage identique partout / pas de décalage (invariant 2) : même longueur garantie par le test, et vérifiée dans Electron (positions des lignes avant/après `B`, admin et invité).
- Scroll (invariant 3) : non touché ; le changement de mode ne doit pas déplacer le scroll (vérifié dans Electron).

## What I tested (à remplir)

- `npm run typecheck`, `npm run test:regression` (nouveau test sur tout le répertoire).
- `npm run test:electron` : `B` sur l'admin → l'invité affiche `Bb` au lieu de `A#` puis `A#` au lieu de `Bb`, puis Auto ; après un changement de morceau et après une transposition, admin et invité sont revenus en Auto ; positions des lignes et scroll inchangés ; `B` sur un invité sans effet ; un invité qui rejoint après reçoit le mode.

# Fix : scroll master perdu après avoir quitté et relancé l'appli

Cause : chaque `/login` crée un compte admin, jamais supprimé, et tous sont rattachés à chaque nouvelle session (base réelle : 17 admins). Après une relance, si la session a expiré, la session de remplacement n'a pas d'hôte : `/user` ne le fixait que s'il n'y avait qu'un seul admin, ce qui n'arrive plus. Le scroll revenait donc par défaut au plus petit id (admin n° 1, compte périmé). Session ouverte réelle : `scrollHostUserId` vide.

- [x] `/user` (admin qui reprend sa connexion au lancement) : devient hôte de la session si elle n'en a pas encore, quel que soit le nombre d'admins. Une session qui a déjà un hôte n'est pas modifiée (le test « another login does not steal ownership » reste valable).

## What I tested

- Nouveau test de régression : 3 comptes admin, session de remplacement sans hôte → le scroll va à l'admin 1 ; l'admin 3 reprend via `/user` → hôte et scroll master ; un autre admin qui reprend ensuite ne le récupère pas. Échoue sans la correction, passe avec.
- `npm run typecheck` OK, `npm run test:regression` 17/17, `npm run test:electron` : 16 étapes PASS.
- Non testé : une vraie relance de l'appli packagée sur ta base (nécessite un nouveau build).
# Grilles à corriger (touche P) — implémenté

Objectif : pendant qu'il joue, l'admin appuie sur `P` pour marquer la chanson en cours comme « grille à corriger ». La liste est visible dans l'app (Réglages) et dans l'éditeur de grilles (Claude-grilles). Dès que le fichier de la grille est modifié, la chanson sort de la liste.

Faits vérifiés : l'app et l'éditeur travaillent sur le même dossier (`Dropbox/…/KARAOKE_sn/03-HappiKaraoke songs`). L'éditeur est un petit serveur Python (`editeur/serveur.py`, port 8777) qui écrit directement les `.txt`. L'app surveille déjà ce dossier (`src/shared/lib/data/watcher.ts`).

## Choix : un fichier partagé dans le dossier des chansons

`03-HappiKaraoke songs/.grilles-a-corriger.json`, une entrée par chanson :
`{ file, title, markedAt, sections: [{ name, markedAt }], hash, note? }` (`hash` = SHA-1 du contenu du `.txt` au moment de la marque).

- Pourquoi pas SQLite : l'éditeur (Python, autre projet) doit lire la liste sans que l'app tourne ; le fichier voyage avec les grilles via Dropbox. Pas de migration.
- **Un seul écrivain : l'app.** L'éditeur ne fait que lire. Pas de conflit d'écriture.
- « Corrigée » = le contenu actuel du `.txt` n'a plus le même SHA-1 que `hash`. Une synchro qui touche le fichier sans le changer ne retire rien.

## Étapes côté app (branche `feat/grid-flags`)

- [x] 1. `src/shared/lib/data/gridFlags.ts` : lire / écrire le JSON (écriture atomique : fichier temporaire puis renommage), ajouter une marque (fusion si la chanson est déjà marquée), retirer, purger les entrées dont le hash ne correspond plus. Types en interfaces, pas de `any`.
- [x] 2. Endpoints via `createEndpoint` (`src/shared/endpoints/gridFlags.ts`, exportés dans `index.ts`) : `flagCurrentSong` (admin seulement, contrôlé côté serveur), `fetchGridFlags`, `unflagSong`, `setGridFlagNote`.
- [x] 3. Purge : dans `watcher.ts`, à chaque changement d'un `.txt` marqué ; et au démarrage du serveur (grilles modifiées pendant que l'app était fermée).
- [x] 4. Exclure le JSON de la liste des chansons (`songs.ts` charge tout le dossier, il faut l'ignorer).
- [x] 5. Touche `P` (admin seulement, désactivée quand une fenêtre est ouverte), via `useKeyboardShortcut` : enregistre la chanson et la section affichée (même calcul que la navigation ↑/↓, `useSongSections`). Petit message « Grille marquée · Refrain 2 » ; un 2e appui dans les 5 s annule.
- [x] 6. Réglages → « Grilles à corriger » (modèle de `SessionLogs`) : chanson, date, sections, note modifiable, boutons « Ouvrir » et « Retirer ». Petit ⚠ devant les chansons marquées dans la recherche `Cmd + K`.
- [x] 7. Mettre à jour `assets/CHEATSHEET.md` (tous les raccourcis, y compris `P`).

## Étape côté éditeur (Claude-grilles, autre dossier, en lecture seule)

- [x] 8. `serveur.py` : `GET /api/a-corriger` lit le JSON, garde les entrées dont le SHA-1 du fichier correspond encore, renvoie la liste. `index.html` : un filtre / une section « À corriger » (comme le top 100 prioritaires), avec les sections et la note. Aucune écriture du JSON par l'éditeur. Sauvegarde de `serveur.py` et `index.html` avant modification.

## Risques

- Scroll / affichage : on ne touche ni au rendu des chansons ni au scroll ; la touche `P` ne fait que lire la section courante.
- Dossier de chansons inaccessible (Dropbox hors ligne) : la marque échoue avec un message, rien ne plante.
- Encodage des noms (accents NFC/NFD sur macOS) : comparer les noms normalisés NFC, comme le fait déjà l'éditeur.

## What I tested

- `npm run typecheck` : OK. `npm run build:client` : OK (le hash utilise un import par défaut de `crypto`, car le code partagé est aussi empaqueté pour le navigateur ; la config de build n'est pas modifiée).
- `npm run test:regression` : 22/22, dont 6 nouveaux tests `grid-flags` (ajout, fusion des sections, annulation, purge par hash, fichier touché sans changement conservé, nouvelle marque après modification, noms accentués NFD, note, retrait, fichier JSON corrompu, chanson inconnue).
- `npm run test:electron` : tout passe, avec une nouvelle étape : `P` sur l'invité ne marque rien ; `P` sur l'admin enregistre la chanson et la section affichée (« Verse 3 ») ; un 2e `P` annule ; la liste « Grilles à corriger » s'affiche dans les Réglages ; modifier le `.txt` retire la marque du fichier partagé ; le JSON n'apparaît pas dans la liste des chansons. Capture : `out/electron-smoke/grid-flags.png`.
- Éditeur (copie isolée dans le scratchpad, port 8799, sur des marques écrites par le module de l'app) : `/api/a-corriger` renvoie les 2 grilles marquées (dont un nom accentué stocké en NFD) ; après `/api/enregistrer`, la grille corrigée n'est plus renvoyée et l'éditeur n'a pas écrit dans le JSON ; la case « à corriger (marquées pendant le jeu) » affiche la grille restante avec section et note. Sauvegarde des fichiers d'origine : `Claude-grilles/sauvegardes-editeur/avant-a-corriger-2026-11-08/`.
- Non testé : la marque pendant une vraie session sur ton dossier Dropbox, et le ⚠ dans la recherche `Cmd + K` (vérifié seulement par le typecheck).
# Couleurs de sections (mode accords) — implémenté

Objectif : quand les accords sont affichés, chaque type de section a toujours la même couleur (barre à gauche + titre teinté). En paroles seules, rien ne change par rapport à aujourd'hui.

Palette : intro/outro gris · couplet/verse bleu · pré-… (pre-chorus, pre-verse) violet · refrain/chorus vert · pont/bridge orange · solo/instrumental/interlude rose · nom inconnu → pas de couleur.

Principe de sécurité : **aucune modification du DOM des lignes ni de la mise en page**. Les barres sont dessinées dans une couche superposée en position absolue (comme `SectionScrollDebugMarkers`), le titre est teinté via `background` + `box-shadow` (pas de padding). Donc ni le scroll, ni l'alignement accords/paroles, ni la bascule accords ne peuvent bouger.

Branche : `feat/section-colors` depuis `fix/session-usability` (on garde `resources/db.sqlite` hors commit).

- [x] 1. `src/client/lib/sectionKind.ts` : fonction pure `getSectionKind(title: string): SectionKind | null` (union de chaînes `'intro' | 'verse' | 'prechorus' | 'chorus' | 'bridge' | 'solo' | 'outro'`), insensible à la casse, aux accents, aux numéros, `#` et `[ ]`. Couleurs en variables CSS dans `base.css` (une valeur qui marche en thème clair et sombre).
- [x] 2. Test de régression `tests/regression/section-kind.test.ts` : les titres réels du répertoire (Couplet 1, # Verse 2, [Chorus], Pre-Chorus, Pré-refrain, Pont, Bridge, Instrumental, Interlude, Solo, Intro, Outro, titre vide, titre inconnu).
- [x] 3. `Section.tsx` : ajoute `data-section-kind` sur le `h3.song-section` (classe et texte inchangés, car `useSongSections` les lit). Style du titre appliqué seulement sous `.song-lines--chords-on`.
- [x] 4. `SectionColorBars.tsx` dans `SongWrapper` : couche `absolute`, `pointer-events: none`, `aria-hidden`, rendue seulement si `chordsEnabled`. Mesure les `.song-section` ayant un type et trace une barre de 4 px de chaque titre jusqu'au titre suivant (les titres vides créés entre deux strophes prolongent la section en cours). Recalcul avec `ResizeObserver` sur `#song-lines` (police, fenêtre, transposition, rechargement du fichier).
- [x] 5. Barre placée à 10 px à gauche du texte, dans la marge existante : visible et non coupée dans Electron (vérifié par le test).

Risques et parades :
- Scroll / sections (invariant 3) : on ne touche ni à `useSongSections`, ni à `useAutoScroller`, ni à la structure des lignes ; la couche est hors flux.
- Affichage identique admin/invités (invariant 2) : même rendu partout, couleurs calculées depuis le texte du fichier, pas de réglage serveur.
- Bascule accords sans décalage : la couche disparaît, le titre perd sa teinte, aucune dimension ne change. Vérifié par capture avant/après bascule (positions des lignes identiques au pixel).
- Fluidité admin (invariant 4) : mesure regroupée dans un `requestAnimationFrame`, uniquement au redimensionnement, pas au scroll.

## What I tested

- `npm run typecheck` : OK (client + serveur).
- `npm run test:regression` : 17/17, dont le nouveau test `section-kind` (titres réels du répertoire). Sur les 14 745 titres de sections de `songs-library`, 97,3 % reçoivent une couleur ; le reste (« A », « Day », noms de personnages…) reste neutre.
- `npm run test:electron` : tout passe, avec une nouvelle étape « section colours » sur admin + invité : une barre par section connue, aucune pour un titre inconnu, strophe sans titre rattachée à la section en cours, 5 couleurs distinctes, titre teinté ; positions de toutes les lignes identiques avec ou sans couleurs ; en paroles seules ni barre ni teinte, et l'invité garde ses couleurs (réglage par appareil) ; la bascule accords ne change pas le scroll. Captures : `out/electron-smoke/section-colours-*.png` (admin, follower, lyrics-only, dark, space-oddity).
- Tout le reste du smoke test (transitions de sections, scroll musicien, auto-scroll, changement de chanson, reprise en cours de chanson) passe toujours.
- Non vérifié à la main : navigateur d'un vrai téléphone invité.

# Session usability fixes

## Follow-up: reset everyone when changing songs

- [x] Reproduce retained scroll positions in Electron with scroll master disabled (900 px retained).
- [x] Reset each screen on song changes and stop previous scrolling. Preserve explicit zero in follower anchor mapping; wait for rendered lyrics before restoring saved positions when joining.
- [x] Verify normal and musician followers, master enabled/disabled, and mid-song joining; run typechecks/regressions and commit.

Review: full Electron smoke flow passes with two songs, master disabled, musician mode, active auto-scroll, and follower reload. Explicit master position zero now stays zero instead of mapping to the first section at 33 px. Client/server typechecks and all 16 regression tests pass. The smoke app uses port 18081 and disposable data so the running app on 8081 is unaffected.

## Follow-up: diagnostics off by default

- [x] Reset scroll markers, diagnostic logging, and verbose logging when opening the session screen, including old saved enabled preferences.
- [x] Make an absent logging preference mean disabled; honor the disabled setting for console output and automatic diagnostic-file export.
- [x] Verify defaults, manual opt-in, and reopening in regression tests and actual Electron windows; commit the focused fix.

Verification: 16 regression tests pass; client/server typechecks and client build pass. The full Electron smoke flow passes with legacy enabled preferences preloaded, manual toggles, a window reload, and no diagnostic file written at closure while disabled.

## Plan

Implement and commit each fix in order, as authorized. Test the actual Electron app via `npm run dev`; do not launch a browser. Preserve the pre-existing database change and exclude unrelated lessons from fix commits.

- [x] 1. Enable scroll master for the creator. Regression reproduced (old admin ID 1 retained instead of creator ID 2), then fixed. Both real SQLite/HTTP regression tests and client/server typechecks pass; explicit release and later logins retain intended ownership. Desktop flow will be exercised in the final Electron harness.
- [x] 2. Animate discrete jumps. Publish section targets immediately and animate for 170 ms. Seven regression checks pass, including cancellation, replacement, reduced motion, and server propagation. Electron host/follower frame sampling verified forward/reverse sections, musician steps, rapid presses, chord toggle stability, and continuous-scroll resume. Initial desktop check reproduced the instantaneous follower jump before the fix.
- [x] 3. Return closed sessions newest first with an ID tie-breaker. Query regression reproduced oldest-first behavior, then passed with descending date/ID. Eight regression tests and Electron's visible session list pass.
- [x] 4. Delete sessions with 0–4 recorded entries on explicit or timeout closure; retain at least 5. All 13 regression tests pass, covering boundaries, queued guests/foreign keys, repeated closure, admin continuity, ID reuse, and rollback. Electron's close button removed the short fixture session and preserved historical sessions. Full typecheck passed.
- [x] 5. Render QR codes black on white with a white quiet zone in both themes. Electron reproduced the transparent surround before the fix; afterward it verifies black/white paths, at least four modules of quiet zone, both themes, and a 380 px window. Screenshots inspected in `out/electron-smoke/`.

## Verification

- Baseline client/server typecheck passed.
- `npm run dev` started Electron successfully.
- Use focused regression tests executed by Electron's Node runtime, preserving its SQLite binary.
- Run tests before each commit; run final typechecks and client/server builds.

## Review

All five fixes implemented. Final regression run: 13/13 pass. Final Electron smoke run passes creation, section/musician transitions, rapid navigation, chord toggles, auto-scroll resume, mode changes during a jump, log ordering, QR rendering, and short-session closure. Client/server typechecks and both builds pass. Server build passed after allowing tsx's required IPC socket.

Review corrections were folded into their respective fixes: broadcast creator ownership to connected admins, and preserve active transitions across musician preference changes. Test fixtures use temporary SQLite databases and songs, never the user's session history.

Existing warnings remain: the command-menu dialog lacks an accessible title, and the Vite build reports existing bundling/Browserslist warnings. The legacy `test:invariants` script still depends on absent Jest/Vitest; the new executable regression suite is `npm run test:regression`. Physical iPad/Safari verification remains for the user.
