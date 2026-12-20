# Cursor Lessons

## Mistake 1: Introduced `any`

**Root cause:** Quick hack in WebSocket handler.
**Prevention:** Always define interfaces first, even for quick fixes.
**Example:** ❌ `any[]` → ✅ `Song[]`

## Mistake 2: Display preference kept across songs by default

**Root cause:** Treated the ♯/♭ preference as a reading preference for the whole session, without checking how it relates to the key of each song.
**Prevention:** Any display setting tied to the key or the song (transposition, accidentals, capo…) resets with the song and with every key change, like `transpo` does in `changeSong`. Ask before making such a setting persist.
**Example:** ❌ B mode kept when changing song or transposing → ✅ back to "Auto" on `changeSong` and `setTranspo`.

## Mistake 3: Invented an exception to a display rule

**Root cause:** Decided on my own that a lyric line entirely in parentheses ("Refrain (chœurs)") should stay plain, because the section header already said "chœurs".
**Prevention:** Apply a style rule the user asked for everywhere it matches. If an exception seems useful, ask before adding it rather than shipping it.
**Example:** ❌ `(Dans ton histoire... Garde en mémoire...)` alone on its line left plain → ✅ grey italic like every backing vocal in parentheses.

## Mistake 4: Designed features on data the app never has

**Root cause:** Proposed per-guest history and "remove once sung" for regulars, assuming each passage is linked to a person. In real lives about 90 % of requests are made orally to Louis, outside the app: nobody is attached to what is sung.
**Prevention:** Before designing a guest feature, check how the live actually runs (who adds songs, from where) and which data really exists. Prefer features that work without attribution, managed by the guest alone, at no cost to Louis during the live.
**Example:** ❌ "My history" built from the queue's `userId` → ✅ favorites and "next time" list fully managed by the guest (they remove songs themselves); no history, no "I sang it" check (too complicated, refused by Louis).

## Mistake 5: Answered Louis in English

**Root cause:** After a context reset, wrote the closing message and recap in English, following the language of the code and system instructions instead of the user's.
**Prevention:** Always write to Louis in French (messages, recaps, questions, buttons), whatever the language of the code or docs. Commit messages keep the repo convention.
**Example:** ❌ "Merged: Mes chansons is now part of Data Karaoké…" → ✅ « C'est fusionné : Mes chansons fait maintenant partie de Data Karaoké… »

## Mistake 9: Said every letter shortcut was taken from a raw grep count

**Root cause:** Counted `KEYS.<letter>` occurrences in `src/client`, which included the label table in `consts.ts` (`[KEYS.p]: 'P'`) and shortcuts that need ⌘ or Ctrl. Concluded "all single letters are taken" and proposed ⇧N without checking.
**Prevention:** To find a free shortcut, list the real `keyboardShortcut`/`key:` registrations outside `consts.ts`, with their modifiers, and name the free letters before proposing one.
**Example:** ❌ « toutes les lettres seules sont prises, donc ⇧N » → ✅ « prises seules : A D O P Q R S T ; libres : B C E F G H J L M N V W X Z ; je propose M ».
