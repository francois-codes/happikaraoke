# Next Steps

1. **Add automated invariant tests**

   - Create `tests/invariants/chords.spec.ts` (chord parsing not yet automated).
   - **Done:** `tests/invariants/scroll.spec.ts` and `tests/invariants/sections.spec.ts` cover scroll fraction consistency and section fallbacks.
   - Cover chord parsing for `songs-library/Accords crash text.txt` and at least one complex real song.
   - Scroll sync for start/stop, position jumps, and section navigation is covered by the new scroll/sections specs.

2. **Instrument scroll performance**

   - **Done:** `sessionLogger` (`src/shared/lib/sessionLogger.ts`) and scroll position logging in `useSongScroll` capture scroll/section events; use `sessionLogger.export()` for debugging. Optional: add in-app “Export session logs” to dump these.
   - Optional: capture basic metrics (e.g. average RAF loop interval, scroll latency) during development to spot regressions in admin responsiveness.

3. **Harden chord parser edge cases**

   - Collect any problematic real-world songs that nearly break `Chord.CHORD_REGEX`.
   - Extend the regex and/or `Song.isChordLine` heuristics where needed.
   - Add regression tests in `tests/invariants/chords.spec.ts` for those patterns.

4. **Add viewer layout regression checks**

   - Introduce a simple screenshot or DOM snapshot test (Playwright or similar) for a small set of songs across two viewport sizes.
   - Assert that lyrics-only layout stays stable when toggling chords, guitarist, and drummer modes.

5. **Improve onboarding docs for contributors**

   - Keep `README.md`’s Quick Start and invariants section up to date.
   - Link `ARCHITECTURE.md` and `INVARIANTS.md` prominently in any future CONTRIBUTING guide.
   - Add an “invariant-safe change checklist” for new contributors touching chords, display, or scroll code paths.


6. **URL fixe pour rejoindre la session (routeur offline habituel)** — _pistes A (nom `.local`) et C (IP recalculée, jamais 127.0.0.1) faites le 2026-12-19, branche `feat/reseau-local` ; web app d'écran d'accueil aussi (point 8.3, plein écran). Essayé sur vrai iPad le 2026-12-20 ; reste : le nom `.local` sur le GL.iNet._

   Besoin : avec le même routeur offline, toujours la même URL, pour que les iPads se reconnectent direct (favori / écran d'accueil) sans rescanner le QR.

   Constat actuel :
   - `hostUrl` est calculé **une seule fois au chargement du module** (`src/shared/lib/session/index.ts:40`, `ip.address()`). Si l'app démarre avant que le Wi-Fi soit connecté, on reste bloqué sur `http://127.0.0.1:8081` (inutilisable par les iPads) jusqu'au redémarrage.
   - L'IP change selon le bail DHCP → l'origine change → les iPads perdent aussi leur `localStorage` (rôle, session) car il est lié à l'origine.

   Pistes (combinables) :
   - **A. Nom Bonjour `.local`** (recommandé, zéro config routeur) : afficher `http://Louiss-MacBook-Pro.local:8081` (via `scutil --get LocalHostName` / `os.hostname()`). iOS résout `.local` nativement, marche offline. Risque : routeurs avec isolation client ou multicast bloqué → garder l'IP en secours sous le QR.
   - **B. Réservation DHCP** sur ce routeur (MAC du Mac → IP fixe, ex. `192.168.1.50`) : zéro code, URL stable par IP.
   - **C. Correctif à faire de toute façon** : recalculer l'IP au moment d'ouvrir le QR (ou sur changement réseau), préférer l'interface Wi-Fi (`en0`), ne jamais afficher `127.0.0.1` (message « pas de réseau » à la place).
   - Option : nom personnalisable dans les réglages (ex. `karaoke.local`) et/ou port 80 pour supprimer `:8081` (à vérifier sur macOS, ne pas toucher au packaging sans raison).

   À tester : admin seul, admin + plusieurs iPads, démarrage app avant/après connexion Wi-Fi, redémarrage du Mac.

7. **Mode musicien « 2 colonnes » sur iPad en paysage** — _idée notée le 2026-11-29, maquette : [mockups/deux-colonnes-ipad.html](mockups/deux-colonnes-ipad.html)_

   Idée : en paysage, afficher la partition sur 2 colonnes, un peu dézoomée, pour que le musicien voie deux écrans de morceau d'un coup.

   - **Largeur :** sur iPad Pro (paysage, mode accords), environ 70 caractères tiennent par ligne (voir [screen-tests/](screen-tests/)). Pour 2 colonnes de ~45 car., il faut un zoom d'environ 75 %. À valider sur un iPad standard et à distance de pupitre.
   - **Défilement « en serpent » :** la colonne de droite est la suite directe de celle de gauche. Quand la ligne de l'admin passe dans la colonne de droite, on avance d'une colonne (la droite passe à gauche). Une seule position de défilement, ce qui s'accorde avec le « Scroll musicien » actuel (`useSongScroll.ts`, seuil `MUSICIAN_TRIGGER_VH`).
   - **Colonnes remplies de blocs entiers :** on ne coupe jamais une paire accords + paroles entre deux colonnes, et un titre de section reste avec sa première ligne.
   - **Vigilance :**
     - les lignes longues (jusqu'à 78 car. dans « Mano - la tribu de Dana ») passent à la ligne : les accords doivent rester alignés sur la partie coupée ;
     - invariant 2 (« même affichage partout ») : les coupures de ligne diffèrent de l'admin, acceptable pour un mode réservé aux musiciens mais à valider ;
     - les sections peuvent être coupées entre deux colonnes.
