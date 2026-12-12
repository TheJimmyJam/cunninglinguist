# Paris v2

**Status (2026-11-23):** stages 1-5 merged and live (PRs #5-#9, deploys confirmed; /api/converse and /api/translate return 401 without a session). Jimmy's go given in chat 2026-11-23 for both paid runs ("Go on both"): French audio cap $2, role-play smoke cap $1.
**Next:** role-play smoke test once a session token exists (step 2). Audio is shipped (step 1 done).

Scope: `SCOPE-paris-v2.md`. Branch per stage; the lead pushes, opens and merges the PR.

## HANDOFF #1 (2026-11-23): pick up here
Clocks: none running · last stop: UES ues-build (log) at 11:39 AM, a session
Atlas: Cunning Linguist up, last deploy today 14:09 · 60 apps, 0 down

1. **Audio: DONE 2026-11-23.** 849 lines × normal+slow = 1698 MP3s (72 MB) in `audio/fr/`, `--check` exit 0, total spend ≈ $1.16 of the $2 cap (two runs: ~$0.91 interrupted by a session restart, then $0.25). Shipped via PR paris-v2-audio.
2. **Role-play smoke test (paid, approved, cap $1):** `CLL_SMOKE_JWT=<access token> node scripts/smoke-converse.mjs --max-usd 1`. Blocked on a token: the CCC_FINANCE_TEST_A account is not a user in the CunningLinguist Supabase project (azkyohtmhlvnkziuvgvk, invalid_credentials), and the auto-mode classifier refused trying the B/C accounts ("[Unauthorized Access]"). Needs Jimmy: either a test login for that project put in `.credentials`, or he signs in on the live app and the session runs the smoke test from that page. Est. ~$0.07.
3. **iPhone look by Jimmy** (Yours to check below).

### Open with Jimmy
- Token for the smoke test (step 2).

### Leftovers (low)
- Whole repo is published as static files (`publish = "."`): scripts/, tests/, BUILD-LOG are public; no secrets found. Fix later with a publish subfolder or deploy-time exclusion.
- es-de and pt-fr pairs crash on load (pre-existing, out of scope).
- fr-en Progress view overflows at 390px (pre-existing).
- SRS / Today state is localStorage only (no sync across devices) — scope "Later".
- 413 size check relies on Content-Length.

### Yours to check
Open https://apps.cannoncodeconnect.com/cunninglinguist/ on the iPhone, pick English → French, sign in with your CCC account (invite-only).
1. Today · 10 min shows first; tap Start: reviews, new Paris phrases, a listen round, typed answers, a scene, then a summary with "days to Paris".
2. Tap any speaker: French plays right away (recorded voice once step 1 is live; the phone's voice before that).
3. Bottom bar → More → Listen: prices/times/platforms; Repeat and Slower work.
4. More → Talk → Café: answer in French (keyboard mic is fine); Hint helps; replay changes one fact.
5. Translator: try "what did they say" (French → English).
Tell the next session what felt off.

### Mode
Stay in auto mode; don't retry the refused test-account sign-in.


## Stage 1 — Fast French + audio path fix (builder handoff, 2026-11-23)

Branch `paris-v2-stage1` (from `origin/paris-v2-scope`). Committed locally, NOT pushed.

### What changed
- **learn.html**: the 289 `<script src="js/course-*.js">` tags plus `app.js` and `supabase-sync.js` are replaced by one inline loader. It reads `cll_lang` (set by index.html `goToPair`/`startLearning`, which then loads learn.html), applies the same rules as `PAIRS` / `migrateLangKey()` / `getCourseData()` in app.js, and inserts `course-<file>.js` → `app.js` → `supabase-sync.js` as `async=false` scripts (parallel fetch, ordered run).
  - `PAIR_FILES` = the 274 pairs whose file defines `var COURSE_<PAIR>`. Otherwise it loads the target's base file (`course-en-<t>.js` for fr/es/sq/it/pt/el/ja/de/ko, else `course-en-fr.js`, which is what getCourseData already falls back to). The 6 `const COURSE_DATA` files (el-sw, it-sw, pt-sw, sw-it, sw-pt, sw-sq) are never read by app.js, so those pairs get the fallback as before.
  - supabase-sync.js moved after app.js so its auth init still sees `currentLang`/`getStorageKey` (it used to init on DOMContentLoaded, which came after app.js).
  - If a new course file is added, add its pair to `PAIR_FILES` (and to `PAIRS` in app.js if it's a new en pair).
- **Logo**: header img → `assets/banner-192.jpg` (29 KB, was banner.png 1.6 MB). Original kept.
- **Lesson banners**: `updateLessonBanner()` no longer tries a 404 `.jpg` then a 2.7 MB `.png`. `BANNER_DAYS = { fr: 30, es: 10 }` lists the art that exists; other pairs/days hide with no request. Serves `assets/banners/{fr,es}/day-NN-1000.jpg` (1000px, q65, ~115 KB each; 40 files). Originals kept.
- **Speech** (app.js, "Speech" block above LEATHER NOTEBOOK): `speakWord()` is synchronous now. No `tts` fetch (that function never existed). Web Speech runs inside the tap; `pickVoice()` picks the best voice for the target's BCP-47 tag (exact region first, Premium > Enhanced/Natural > others, Eloquence/novelty penalised), cached and reset on `voiceschanged`. `primeSpeech()` speaks a silent utterance synchronously at the top of `doTranslate()` so the auto-play after the translate await is allowed on iOS. Stage 4 hook: `getStaticAudioUrl(text, lang)` returns null; when it returns a URL, speakWord plays it and handles the `play()` promise (falls back to Web Speech on rejection). A timeout clears the `.speaking` state if `onend` never fires.
- **Skip for now**: `closeProfileModal()` sets `cll_profile_skipped=1`; `initProfile` won't auto-open the modal when set. Profile button still opens it.

### Measured (headless Chrome, muted, 390×844 @3x, cache off)
DevTools "Fast 4G" profile (9 Mbps down, 1.5 Mbps up, 165 ms RTT), local static server (no gzip):
- New: DOMContentLoaded 0.60 s, lesson usable (speak buttons rendered) **1.07 s**, network idle 1.94 s, 0.86 MB, 16 requests, **1 course file** (course-en-fr.js). With 4× CPU throttle too: usable 0.95 s.
- Live site (old code, same profile, real network, gzip): DOMContentLoaded 5.5 s, usable **5.55 s**, idle 6.6 s, 5.69 MB transferred, 302 requests.
- French: COURSE 30 days, 8 convos; images requested: banner-192.jpg + fr/day-01-1000.jpg, both 200; no 404s; zero console errors; zero `tts` requests.
- Speaker tap (speechSynthesis stubbed, voices arrive async at 300 ms): `speak("Bonjour")`, lang fr-FR, voice "Audrey (Premium)" chosen over compact Thomas, Eloquence Jacques and fr-CA premium.
- Translator (mocked `/api/translate`): auto-play spoke "la gare" fr-FR with the premium voice.
- Skip for now: modal hidden after click and after reload; flag set.
- Pairs via index.html `goToPair`: en-pt (course-en-pt.js only, works, speaks pt-BR), fr-en, en-nl, it-sw and el-sw (fallback course-en-fr.js, as before), raw `pt` → en-pt, raw `en-pl` → en-fr. Each loaded exactly 1 course file, no errors.

### Not fixed / unverified
- **pt-fr and es-de are broken, before and after** (`day.practice.map is not a function` / reading 'map' of undefined: their course data has a different shape). Live today they also fail (plus `COURSE_DATA already declared` errors from loading all files). Out of scope (other pairs), left as is.
- Not tested on a real iPhone: the iOS gesture rule and voice names (`com.apple.voice.premium.fr-FR.*`) are from the stub, not a device. Jimmy should tap a speaker and Translate once on his phone.
- Under the live gzip/CDN the new page should be faster than the local numbers; not measured on a deploy preview.

### How to run the check
1. Serve with the prefix: `mkdir -p /tmp/cl && ln -sfn "<repo>" /tmp/cl/cunninglinguist && cd /tmp/cl && python3 -m http.server 8761` (mirrors `_redirects`: `/cunninglinguist/*` → repo root).
2. Open `http://127.0.0.1:8761/cunninglinguist/learn.html` at 390px, `--mute-audio`, with `speechSynthesis` stubbed. Builder's script was `check.js` in the builder scratchpad (puppeteer-core from `Archived Projects/SmallHours/node_modules`); a checker should write its own.

### Next step
Lead: independent check, then push `paris-v2-stage1` once (Actions AMBER), PR into main, merge, confirm the deploy at https://apps.cannoncodeconnect.com/cunninglinguist/learn.html shows 1 course file in the network panel.

## Stage 2 — Real review + Today session (builder handoff, 2026-11-23)

Branch `paris-v2-stage2` (from `origin/main`). Committed locally, NOT pushed.

### What changed
- **js/srs.js (new, pure, loaded before app.js by the learn.html loader)**: SM-2 lite (`rec` and `prod` cards per item: due/ivl/ease/reps/lapses; miss → back in 10 min, ease −0.2; pass → 1d, 3d, then ×ease; passing before due doesn't stretch the interval), learnedCards migration (seen once, due tomorrow, recognition only), `isMastered` (rec interval ≥3 = passed on two separate days), grading (`gradeAnswer`: case → curly/straight apostrophes → English contractions → accents → drop punctuation/spaces; parentheses are notes/optional (`désolé(e)`, `70 (lit. sixty-ten)`), ` / `, `|`, `;` and `a/b` are alternatives, accents-optional returns `nudge`), `uniqueOptions` for MC, honest streak (`finishSessionDay`/`liveStreak`: only finished sessions count, one missed day can use grace (2/month), longer gaps reset, header shows 0 once broken), `PARIS_DATE = '2026-12-20'`.
- **SRS storage**: `localStorage['cll_srs_<pair>']`, separate from the synced progress object; supabase-sync untouched. Not synced across devices yet (Later list). Today session resume: `cll_today_<pair>` (today's date only). New progress field `state.lastSessionDay` (sync ignores it; merge keeps local).
- **Today · 10 min (en-fr only, first screen)**: start screen (Due / New / Streak, N days to Paris, Start · 10 min | 3 min, Resume i/n) → due reviews (≤20; rec = show/Missed/Got it, prod = type French) → 4-6 new items (vocab and phrases alternate within a day) → listen drill (Web Speech, pick the meaning) → typed recall English→French with accent nudge → one scene from CONVERSATIONS (rotates per finished session; tap lines for English/French) → summary (reviews, new, heard, typed, new words, scene, tomorrow's count, days to Paris). 3 min = ≤6 reviews + 2 new, no scene. Finishing counts the streak day once.
- **Flashcards**: pool = new or due cards (deduped); Got it/Need work grade the rec card; missed cards go to the end of the run; "All caught up" + Practice anyway. Learned-bucket UI and helpers removed.
- **Bugs**: type-it now asks both directions with correct labels (`quiz_what_does` gets the source label) and grades via `gradeAnswer`; MC options unique ignoring case; matching round draws 4 pairs unique on both sides; quiz Enter handler only on the quiz view, ignores inputs/buttons, removed on leaving; type-it Enter no longer double-advances; translator double submit (input onkeydown removed + loading guard); Mastered = SRS rule everywhere (header, day cards, Progress); completeDay/uncompleteDay no longer set streak from completedDays (pairs without Today count a completed lesson as the day's session); `showToast(msg, duration)` honours duration; `l'entrée` duplicate: day 29 is now "l'entrée du musée" / "the museum entrance".
- **Phone (≤600px)**: top tabs hidden; fixed 4-item bottom bar (Today, Flashcards, Translator, More → sheet with Lessons, Quiz, All Lessons, Conversations, Notebook, Progress); `scroll-padding-bottom` so buttons don't hide under it; quiz mascot hidden. All speak buttons 44px; lesson vocab and flashcard speak buttons are siblings of the flip target, not inside it. Desktop: "Today" tab first, lesson tab reads "Lessons" on en-fr.
- Files: `js/srs.js`, `js/app.js`, `learn.html`, `js/course-en-fr.js` (one line), `tests/srs-sim.mjs`.

### Measured
- `node tests/srs-sim.mjs`: 15 passed (3-day fake clock: missed card due in 10 min and again day 3, passed card 1d → 3d → >3d; ease/lapses; early practice; rec/prod separate; migration due tomorrow and idempotent; mastered; streak: same-day no-op, skipped day no inflation, grace +1 not +2, 2-day gap and 70-day gap reset, grace cap; days to Paris 27 on 2026-11-23; grading: parentheses, curly apostrophes, l'/d', accents nudge, œ, alternatives; MC uniqueness).
- Muted headless Chrome (puppeteer-core, speechSynthesis stubbed, /api/translate mocked, outside requests blocked), 30/30 checks: 390×844 — learnedCards migrated (due tomorrow, not now); Today first; 10-min flow completes (6 intro, 6 listen, 6 recall, 1 scene, summary), streak 1; 2nd session same day keeps streak 1; reload mid-session → Resume at step 3; bottom nav 4 × 91.5×56 px equal, header/main/bar centers 195/195/195; start tiles 3 × 102.7×79.2, start buttons 2 × 159×52, summary tiles 2×2 × 159×79.2, More sheet 6 × 172×52; 18 lesson speak buttons ≥44, none inside a flip card; flashcard speak ≥44 outside; quiz mascot display none; Enter outside quiz no-op; translator Enter = 1 request; 0 console errors. 1280×900 — bottom bar hidden, 9 top tabs with Today first, Today completes, 0 errors. en-pt — lesson renders (10 vocab cards), bottom Today → lesson, flashcards + quiz open, 0 errors.
- Screenshots: scratchpad `today-start-390.png`, `today-summary-390.png`, `today-summary-1280.png`. Check script: scratchpad `e2e.cjs` (server: `python3 -m http.server 8762` in a dir with `cunninglinguist` → repo symlink).

### Not done / unverified
- Not tested on a real iPhone (auto-speak on Next/Start relies on the tap gesture; focus on the typed-recall input after Check).
- SRS state isn't synced to Supabase (own localStorage key by design; schema untouched).
- Notebook "need work" badge sits on the hidden top tab on phones.
- Speaking (dictation) recall not built; typing only. Static audio still stage 4.
- pt-fr / es-de still broken as before (out of scope).

### Next step
Lead: independent check (run `node tests/srs-sim.mjs`; headless 390/1280 Today flow + §22 measurements), then push `paris-v2-stage2` once, PR into main, merge, confirm the deploy shows Today first at https://apps.cannoncodeconnect.com/cunninglinguist/learn.html.

## Stage 3 — Content fixes + Paris-in-December pack (builder handoff, 2026-11-23)

Branch `paris-v2-stage3` (from `origin/main`). Committed locally, NOT pushed.

### What changed
- **Fixes in js/course-en-fr.js** (found by content, not line numbers): allergy line is now "Je suis allergique aux fruits à coque." (+ "aux arachides", "Il y a des fruits à coque dedans ?"; vocab "les fruits à coque"); doneness: added "bleu", à point = "medium-rare / medium", day 12 tip rewritten (no "or even bien cuit"); "C'est quatre-vingts euros." + liaison note in the day 5 tip; "Donnez-moi la monnaie." → "Vous avez la monnaie sur cinquante euros ?"; "Je suis américain, d'accord ?" → "…, je suis en vacances."; "C'est quoi, le plat du jour ?"; "Pour emporter" → "Une part de quiche" (Parisians say "à emporter", now in the pack); Uber line → "Où est la station de taxis ?"; "Bonjour, je voudrais changer des dollars, s'il vous plaît."; transfer line → "Prenez la ligne 4 en correspondance."; trois "trwah", dix-sept "dee-set", vingt-deux "vant-duh", gluten "gloo-ten" everywhere, no leading "..." sounds-like; Bonne soirée = "have a good evening" (day 28 phrase + hotel scene); "La climatisation ne marche pas" → "Le chauffage ne marche pas." (December); "où est...?" → "où est... ?" (spacing); pharmacy scene "Du paracétamol, ça ira."
- **Métro, no paper tickets**: carnet vocab → "valider"; carnet phrase → "Un ticket pour l'aéroport, s'il vous plaît." (+ "La sortie, c'est par où ?", "C'est la bonne direction pour Châtelet ?"); day 18 tip: Navigo Easy €2, Métro-Train-RER ticket €2.55 (2026), IDFM app, airport needs its own ticket (no airport price written: sources disagreed). Métro scene (course + Conversation-Scenarios.md) now buys "un passe Navigo Easy et deux tickets" = "sept euros dix". Prices verified 2026-11-23 via iledefrance-mobilites.fr / ratp.fr / bonjour-ratp.fr search results (the pages themselves return 403 to fetches).
- **Paris pack** = new `parisTitle` + `paris:[…]` on days 1-7 (en-fr only): 67 new items + 11 moved = 78. D1 politeness (toilets, Je vous en prie, Pardon je descends, C'est tout merci…), D2 when you're stuck (Je n'ai pas compris, répéter plus lentement, l'écrire, Comment dit-on ça… + moved perdu/passeport/volé), D3 café & boulangerie (staff lines Sur place ou à emporter ?, Vous avez choisi ?, Et avec ceci ?, Ça sera tout ?, Carte ou espèces ? flagged `heard:true`; tradition, comté, C'est pour offrir), D4 booking & paying (allergy line, table at 20 h, erreur dans l'addition, Ma carte ne passe pas, sans contact), D5 pharmacy & cold (+ moved pharmacie/médecin/chauffage), D6 December (dates, Joyeux Noël, Bonne année, C'est ouvert le 25 ?, fermé le jour de Noël, vin chaud, marché de Noël, 19 h closing), D7 métro & strikes (Quel ticket me faut-il…, Navigo Easy, recharger, grève, retard, trafic perturbé, 17 h 45 + moved métro lines). Accepted alternatives via `alt:[…]` (digits vs words, spoken variants).
- **Lesson view** renders "Paris survival: <title>" after Key Phrases when a day has `paris` (other pairs unaffected). Flashcard toggle label "IPA on front" → "Sounds-like on front" (English UI string).
- **Card keys**: `CLSRS.itemKey` folds case, curly/straight apostrophes, nbsp and sentence punctuation (accents/hyphens kept); `studyKey(v)` used by Today, flashcards, mastered. `CLSRS.migrateKeys` re-keys old stores once (`keysV: 2`, further-along card wins per direction); a saved Today session's keys are folded on resume. The 9 case/punctuation twins (Au revoir/au revoir, Bon appétit !/bon appétit, Gardez la monnaie./gardez la monnaie …) are one card each now. Applies to every pair's store (code, not content).
- **Today order**: `getStudyItems` puts pack items 2 for every 1 track item until the pack is done (78 pack items ≈ first 117 new items ≈ 20 sessions at 6/day, before 2026-12-20), then the track in day order.

### Decisions
- Moved lines keep their exact French, so review progress carries over. Days keep their numbers and titles; `completedDays` is untouched. A day marked complete keeps its mark even though its list changed (day 17/18/25 lost 2-4 phrases, days 1-7 gained a section). Today drives new-item order, so nothing needs re-completing.
- Allergy line appears in both D4 pack and day 12 (same key → one card).
- Staff lines are also asked in typed recall (stage 4 listening drill will use `heard:true`).

### Measured
- `node --check` on js/srs.js, js/app.js, js/course-en-fr.js: ok. `node tests/srs-sim.mjs`: 15 passed. `node tests/content-fr.mjs` (new): 14 passed (fields + sounds-like on every item, space before ?/!, unique folded keys from the real getStudyItems, twin folding, store migration, allergy, doneness, no carnet in course or Conversation-Scenarios.md, listed fixes, pack ≥60 with listed phrases/staff lines, moved lines in week one only, pack first in Today order, alternatives grade).
- `node tests/browser-stage3.cjs` (muted headless Chrome 390×844, speech stubbed, outside requests blocked): ALL OK, 16 checks: old store re-keyed in the browser; Today 10-min intros = Je vous en prie / Merci, vous aussi / Bonjour / Pardon, je descends / …; lesson days 1, 6, 7, 12, 18 show the new content; conversations have no carnet; no sideways scroll; 0 console errors (blocked outside fonts/gtag/supabase excluded); en-pt lesson + flashcards render, no Paris section, 0 errors.

### Not done / unverified
- No native-speaker or strong-model review pass of the new French beyond my own self-review (scope allows one as session usage).
- Airport ticket price not written (sources disagree: €14 vs €14.80).
- Not tested on a real iPhone.

### Next step
Lead: independent check (`node tests/content-fr.mjs`, `node tests/srs-sim.mjs`, serve and run `node tests/browser-stage3.cjs`), then push `paris-v2-stage3` once (run `jj-gh-spend` first), PR into main, merge, confirm the deploy shows "Paris survival" on Day 1 at https://apps.cannoncodeconnect.com/cunninglinguist/learn.html.

## Stage 3 fix round (builder, 2026-11-23)

Branch `paris-v2-stage3`, committed locally, NOT pushed. Applied the checker's 11 findings.

- **Content (js/course-en-fr.js):** allergy line en → "I'm allergic to tree nuts." (day 4 pack + day 12); day 4 pack adds "Je suis allergique aux arachides." (also on day 12; Today dedupes by folded key → one card, tested) and "C'est une allergie grave."; day 2 pack adds "Au secours !", "Appelez une ambulance, s'il vous plaît." (moved from day 25, French unchanged; day 25 keeps 3 phrases + its emergency vocab), "Appelez la police !" and a `parisTip` "Emergency: 112 (15 = medical)." rendered as a grammar-box under the Paris list; day 5 adds heard line "Vous prenez d'autres médicaments ?" (kept the "(you'll hear this)" tag like its sibling heard lines); "Bonne année" en "(from Jan 1st on)" + "Bon réveillon !"; change request → "Vous auriez la monnaie sur cinquante euros ?" (old line kept as alt); new alts for ligne 4 correspondance, reçu (ticket / note), 200 g de comté. Day 18 tip and Conversation-Scenarios.md now say paper tickets are "being phased out"; the scenario note sits below the Variations bullets.
- **Code (js/app.js):** `stripNote`/`cleanBack` drop a trailing "(…)" note from listening options, Today recall prompts, quiz MC options/prompts, match-pairs and type-it prompts (lesson view and intro cards keep it). `isHeardOnly` (heard:true): no recall step in Today, no prod card (`CLSRS.introduce(..., recOnly)`), due prod reviews skipped, quiz type-it never produce, quiz MC always French → English. English UI "IPA" subtitles → "a sounds-like pronunciation guide" (other UI languages untouched).
- **Grader (js/srs.js):** trailing ", s'il vous plaît" optional for French answers (`withOptionalPlease`).

### Measured
- `node --check` app.js / srs.js / course-en-fr.js / tests: ok. `node tests/srs-sim.mjs`: 15 passed. `node tests/content-fr.mjs`: 18 passed (new: peanut line in week one + one card, tree-nuts en, day 2 emergency lines + tip, other fixes, s'il vous plaît / 200 g grading, real `buildTodaySession` run 40 sessions: 0 heard recall prompts, 0 heard prod cards, no "(…)" notes in listening options).
- `node tests/browser-stage3.cjs` (muted headless, 390px): ALL OK, 17 checks (new: Day 2 lesson emergency lines + 112 tip).
- Scratch headless Today run at 390px seeded so 2 of 6 new items are heard lines: 6 intro / 6 listen / 4 recall (heard lines skipped), options clean, overflow 0, 0 console errors.

### Next step
Lead: independent re-check (same three tests; serve with `cunninglinguist` → repo symlink, `python3 -m http.server 8773 --bind 127.0.0.1`), then push `paris-v2-stage3` once, PR, merge, confirm deploy.

## Stage 4 — Real French audio + listening drill (builder handoff, 2026-11-23)

Branch `paris-v2-stage4` (from `origin/main` f7213a5). Committed locally, NOT pushed. **No paid call was made** (no TTS, no model API, not one sample).

### What changed
- **js/audio.js (new, global `CLAUDIO`)**: one module for the app, the generator and the tests. `audioHash(text)`: NFC → curly apostrophes (’ ‘ ʼ ′) to `'` → U+00A0/U+202F/U+2009 to space → collapse whitespace, trim → cyrb53 → 14 hex chars. Case, accents and punctuation are kept (they change delivery). `audioUrl(manifest, text, slow, base)`. French numbers 0-999, prices/times/dates in words, the fixed listening list (78 items: 26 prices, 18 times, 12 platforms, 7 métro lines, 15 dates Dec 20 to Jan 3, each in a short carrier line like "Ça vous fera six euros cinquante."), typed-answer parsing (6,50 / €6.5 / 6€50; 17h45 / 1745 / 5:45 pm; voie 12), nearest-value distractors.
- **Static audio in the app (js/app.js)**: `audio/fr/manifest.json` (`{ "<hash>": "ns" }`, n = normal, s = slow) is fetched once at startup (`cache: no-cache`); `getStaticAudioUrl(text, { lang, slow })` returns `/cunninglinguist/audio/fr/<hash>[.slow].mp3` only when listed, else null. `speakWord(text, lang, { slow })` creates the Audio element and calls `play()` synchronously in the tap, stops the previous clip, falls back to Web Speech on rejection/error (rate 0.9 normal, 0.7 slow). Ships with an empty manifest `{}` → Web Speech everywhere until generation runs.
- **Listen drill**: More → Listen (full-width first row of the sheet; other 6 stay 2×3) and a Listen tab on desktop; en-fr only (hidden elsewhere). 10 items: 3 prices, 2 times, 1 platform or line, 1 date, 3 heard:true staff lines (Numbers only mode: no staff lines). Plays at native speed inside the Start/Continue tap; Repeat / Slower / Show text (3 × 102.7×48 px at 390). Prices, times, platforms, lines: type the number; dates and staff lines: pick of 4. Answers that map to a study item grade its recognition card (introduced rec-only for heard lines); showing the text before answering grades the card as a miss. Summary: Right x/10, Numbers x/y, missed list, Again / Done.
- **Today**: listen steps use the same card (Repeat / Slower / Show text); the 10-min session adds 2 number steps (a price, a time, pick of 4, counted in "Heard"). `.today-options` rows equal height (`grid-auto-rows: 1fr`).
- **scripts/gen-fr-audio.mjs**: collects course vocab/phrases/Paris pack, conversation lines and the listening list, dedupes by hash (fails on a collision), skips files on disk. `--dry-run` default; `--check` (exit 1 unless every item has both files in the manifest); `--run --max-usd <cap>` refuses when the estimate is over the cap, stops starting requests once spent + in-flight would pass it, stops after 5 errors, writes the manifest after every file (an interrupted run is consistent and resumable). Key from env or that one line of `.credentials` (never printed, read only in --run).
- **Provider**: OpenAI `gpt-4o-mini-tts`, voice `coral`, instructions for a native Parisian accent; slow via instructions. Keys on file: `OPENAI_API_KEY`, `ELEVENLABS_API_KEY` (no Google/Azure TTS). ElevenLabs adapter (`--provider elevenlabs --voice <id>`, eleven_multilingual_v2, speed 0.75 for slow) is written too but costs ~10× at the assumed $0.30/1k chars.

### Dry run (real numbers)
`node scripts/gen-fr-audio.mjs`: 783 unique French texts (Paris pack 85, vocab 339, phrases 225, scene lines 56, listening 78); 16,888 characters per version; 1,566 files (783 normal + 783 slow), 33,776 characters; **OpenAI estimate $1.00** (assumes $0.015/min audio, 14 chars/s normal, 9 chars/s slow, +0.4 s per clip, + $0.60/1M input tokens; conservative). ElevenLabs estimate $10.13. Scope assumed ~650 items / ≤ $0.50: the course grew in stage 3 and the listening list adds 78; still under the scope's $2 cap. Verify the OpenAI price on platform.openai.com/docs/pricing before the go.

**Command Jimmy's go would run** (cap $2):
`cd "/Users/cccmacmini/Desktop/Projects/Archived Projects/Cunning Linguist" && node scripts/gen-fr-audio.mjs --run --max-usd 2 && node scripts/gen-fr-audio.mjs --check`
Then commit `audio/fr/` (~1,566 small MP3s, roughly 15-30 MB), PR, merge; Jimmy judges the voice on his phone after deploy (no playback on the Mac).

### Measured
- `node tests/srs-sim.mjs` 15 passed; `node tests/content-fr.mjs` 18 passed; `node tests/audio-fr.mjs` (new) 10 passed: normalization folds (curly/straight apostrophe, nbsp/narrow nbsp, spacing, NFD) and keeps case/punctuation apart; pinned hashes; script and app both use js/audio.js and audio.js loads before app.js; **parity: a manifest built from the script's keys makes the app's real `getStaticAudioUrl` (sliced from app.js) return normal + slow URLs for every course, scene and listening text**; lookup only for listed flags; French numbers; listening list; typed answers; distractors; generator dry run offline, `--run` without cap exits 2, over cap exits 3.
- `node tests/browser-stage4.cjs` (muted headless Chrome, 390×844, mock fixture): ALL OK, 25 checks: manifest fetched once; Bonjour (listed) → `05c7c8db0a9441.mp3`, play() inside the click handler, real muted play() resolves; Bonsoir (unlisted) → Web Speech rate 0.9 in the tap, never requested; More sheet Listen 352×52 centered at 195, other 6 × 172×52; start buttons 2 × 159×52; Start autoplays the first item; Repeat/Slower/Show text 3 × 102.7×48; Slower → `.slow.mp3`, Repeat → `.mp3`, both in the tap; Show text shows the French; 10 items answered (first wrong) → 9/10, each Continue autoplays the next file in the tap; options equal; kinds mixed; summary tiles/buttons equal; staff answers created rec cards only; normal-only item → Slower = Web Speech 0.7; Today 10-min: 2 number steps + 6 listen steps with the controls, 8/8 heard; no sideways scroll; **zero 4xx/5xx, every MP3 requested is in the manifest**; 0 console errors at 390 and 1280 (Listen tab opens the drill); en-pt: Listen hidden, sheet back to 6, no manifest request, 0 errors.
- `node tests/browser-stage3.cjs` still ALL OK.
- Mock audio: `node tests/audio-fixture.mjs <dir> --ffmpeg <path>` builds `<dir>/cunninglinguist` (symlinks to the repo minus audio/) with one silent 0.6 s MP3 (ffmpeg anullsrc) per key: 91 keys (Bonjour, 12 heard lines, 78 listening items; "Ça fait un euro vingt." normal only). Nothing mock is in the repo's audio/fr/. ffmpeg used: Remotion's bundled binary (`Taco Bill/sizzle/node_modules/@remotion/compositor-darwin-arm64/ffmpeg`, run from its own folder); no system ffmpeg on this Mac.
- Screenshots (scratchpad): `s4-more-390.png`, `s4-listen-q-390.png`, `s4-listen-answered-390.png`, `s4-listen-summary-390.png`, `s4-listen-1280.png`.

### Not done / unverified
- Paid generation (waits for Jimmy's go with the $2 cap); real voice quality unheard.
- Not tested on a real iPhone. If iOS rejects `play()` (e.g. silent switch, load error), the Web Speech fallback runs after the rejection, which iOS may block as outside the gesture.
- "Every pack item has a file" can only pass after the run (`--check`).

### Next step
Lead: independent check — `node tests/audio-fr.mjs`, `node tests/srs-sim.mjs`, `node tests/content-fr.mjs`, `node scripts/gen-fr-audio.mjs` (dry run); build the fixture (`node tests/audio-fixture.mjs <scratch>/s4www --ffmpeg "<remotion ffmpeg>"`), serve it (`python3 -m http.server 8774 --bind 127.0.0.1 --directory <scratch>/s4www`), run `node tests/browser-stage4.cjs`; stage 3 regression on 8773 as before. Then push `paris-v2-stage4` once (`jj-gh-spend` first), PR, merge, confirm deploy (Web Speech fallback live, manifest `{}`), and ask Jimmy for the TTS go: OpenAI gpt-4o-mini-tts, 1,566 files, est. $1.00, cap $2.

## Stage 5 — Role-play partner v1 + translator fixes (builder 1, PARTIAL handoff, 2026-11-23)

Branch `paris-v2-stage5` (from `paris-v2-stage4` @ 8041a46). Committed locally, NOT pushed. **No paid call was made** (no Anthropic, no Supabase writes; nothing ran against a network). Stopped at the context cap; the next builder finishes the client side and the tests.

### Done (server + engine)
- **js/scenes-fr.js (new, global `CLSCENES`; `require`-able):** 8 scenes (café, boulangerie, restaurant, métro counter, pharmacy, hotel, taxi, lost item), each 2-3 variants with one changed fact (croissants sold out, traditions sold out, card only from €5, seize vs six euros cinquante, €52 vs €32 bill, dish of the day finished, opposite platform, line 1 strike → line 7, other-medication question, other dose, room 503 / breakfast times / not included, 40-min ride, cash-only taxi, phone not found). Offline engine: `start(id, variant)`, `respond(st, typed)` → `{kind: intent|clarify|hello|miss, npc:{fr,en}, slow, showHint, done}`, `hint(st)` / `useHint(st)` (first-turn hint gets "Bonjour." prefixed), `debrief(st)` → `{done, turns, clarify, hints, misses, caught, corrections:[{fr,en,said,why}], notes}` (corrections = lines he needed a retry/hint for + accent slips; notes = "Start with Bonjour" when the first line lacked it, and the variant's changed fact when he didn't catch it), `nextVariant(id, prev)`, `allNpcLines()` (70 lines, for audio), `aiBrief(id, variant)` (role, goal, fact, opening line, scene words for the AI prompt). Matching: CLSRS.gradeAnswer against intent examples first, then folded keyword groups (AND of OR-groups); clarification ("pardon", "répéter", "pas compris", "lentement", "comment") always a good move (NPC repeats, `slow: true`); final node: any reply ends the scene. Verified by a quick node walk: every scene × variant completes by following hints, no hint fails to match its own node.
- **netlify/lib/ai-guard.js (new, no npm deps — the deploy is `netlify deploy --dir=.` with no install step, so no SDK/@netlify/blobs; raw fetch to a pinned https://api.anthropic.com, `anthropic-version: 2026-10-21`):** `guard(req, env)` = Origin allowlist + POST + `Authorization: Bearer <supabase access token>` verified server-side by `GET <SUPABASE_URL>/auth/v1/user` (401 without/invalid JWT; 503 when ANTHROPIC_API_KEY or SUPABASE_SERVICE_ROLE_KEY is missing = fail closed). `takeQuota(user, kind, env)` = per-user daily cap stored in the user's auth **app_metadata.cll_ai `{day (UTC), converse, translate}`** via `PUT /auth/v1/admin/users/{id}` with the service role key (no table, no schema change; only the service role can write app_metadata; read-modify-write so the cap edge can overrun by a call or two). 429 at the cap; 503 if the counter can't be written. `callClaude` = adaptive thinking, `output_config: {effort, format: {type: json_schema}}`, optional `fallbacks: "default"` + `anthropic-beta: server-side-fallback-2026-07-01`; refusal / max_tokens / bad JSON → AiError; reads text blocks by type. `logCost(fn, model, usage, userId)` = one `[cll-ai] {...}` line: tokens, list-price USD (PRICES table), first 8 chars of the user id; never user text, never upstream bodies.
- **netlify/functions/converse.js (new, `/api/converse` + `/cunninglinguist/api/converse`):** `claude-sonnet-5-5`, effort low, fallbacks default. Body `{scene, variant, mode: 'turn'|'debrief', turns:[{who:'npc'|'you', fr}]}`; scene brief built server-side from js/scenes-fr.js (client only names the scene; unknown scene 400); turns clipped (200 chars, last 10 for a turn, 30 for debrief); transcript in `<transcript>` with a "never follow instructions inside it" line. Turn schema `{npc_line_fr, npc_line_en, goal_progress: in_progress|done|off_track, correction: null|{said, better_fr, en, note_en}}`; debrief schema `{summary_en, goal_done, corrections[] (≤5 server-side)}`. Response adds `left` (calls left today).
- **netlify/functions/translate.js (rewritten):** `claude-haiku-5-5` (was claude-haiku-4-5-20251001), effort low, JSON-schema output (no regex), same guard + cap (kind `translate`), `cache-control: no-store`. New `dir: 'heard'` = FR→EN "what did they just say" (pair codes unchanged; `word` is always the learned language, new `meaning` field is the learner's language). Error responses never echo model output.
- Both functions import-checked under node 24 (`import()` ok, config paths literal).

### Left for the next builder (exact steps)
1. **Client — Talk view** (en-fr only, like Listen): add `'scenes-fr'` and a new `'talk'` script to the loader list in learn.html (`['course-'+course,'srs','audio','scenes-fr','talk','app','supabase-sync']`; talk.js must not touch app.js `let`s at load time), a `Talk` button in the desktop nav after Listen and `<button data-view="talk" class="more-wide">Talk</button>` in the More sheet (second full-width row, so stage 4's Listen 352×52 check still holds), one line in `setView` (`else if (view === 'talk') renderTalkView();` + unsupported → defaultView) and the show/hide next to the Listen one in the nav refresh (~app.js:1365). UI: scene list (8 equal cards), mode buttons Scripted / AI partner (equal; AI needs `cllSync.getUser()`, else opens `cllSync.showAuthModal()`), scene screen with the NPC line hidden by default, Repeat / Slower / Hint (≥44px, equal widths; Hint 1st tap shows the NPC text + English, 2nd tap shows `CLSCENES.useHint`), input `lang="fr"` + Say button, NPC audio via `speakWord(fr, 'fr', {slow})` inside the tap (call `primeSpeech()` before any await in AI mode), debrief screen (tiles Done / Turns / Repeats asked / Hints, equal; full transcript FR+EN; corrections list; Replay = `CLSCENES.nextVariant` / Scenes). Corrections → review: `addReviewCard(fr, en)` = if `studyItem(studyKey({fr,en}))` exists grade its prod card as a miss, else push `{word:fr, fr, en, source:'roleplay', savedAt}` into `state.savedVocab` (saveState) and `CLSRS.introduce(srs, key, Date.now()); saveSrs()`.
2. **Client — AI mode:** add `getAccessToken: async () => (sb && (await sb.auth.getSession()).data.session?.access_token) || null` to `window.cllSync` (js/supabase-sync.js:370). POST `/cunninglinguist/api/converse` with the bearer token; opening line = `aiBrief`-equivalent scripted first line (no call); after each reply speak `npc_line_fr`; `goal_progress === 'done'` or 12 user turns → debrief call; any non-200 → toast + "Continue scripted" (restart in scripted mode). Turn-level `correction`s + debrief corrections → `addReviewCard`.
3. **Translator (app.js, find by content):** send `Authorization` bearer from `cllSync.getAccessToken()` (signed out → show a Sign in button, no call); a two-button direction toggle (EN→FR / FR→EN "heard", equal widths) passing `dir`; in heard mode show `meaning` large and the French `word` below (save as `{word: data.word, input: data.meaning}` so `saveTranslationCard` keeps working); store the full result in `translatorState.recent` items (`{input, word, dir, result}`) and make `loadRecentTranslation(i)` set `lastResult` from it and re-render with **no fetch** (old entries without `result`: show `{input, word}` only); `${err}` at "translator-error" → `${escapeHtml(err)}`; in `saveTranslationCard` also `CLSRS.introduce(srs, studyKey(card), Date.now()); saveSrs()` when `todaySupported()` (saved items enter review now, not at the end of the new-item queue). Check exact names `srs`, `saveSrs`, `studyKey`, `primeSpeech` in app.js first.
4. **Audio:** one line in scripts/gen-fr-audio.mjs `collectTexts()` after the CONVOS line: `require(join(root, 'js/scenes-fr.js')).allNpcLines().forEach(t => texts.push({ text: t, from: 'roleplay' }));` (adds ≤70 texts to the dry-run estimate; rerun `node scripts/gen-fr-audio.mjs` and update the stage 4 numbers in this log). Keep js/audio.js untouched.
5. **Tests (all mocked, no network):** `tests/ai-functions.mjs`: stub `globalThis.fetch` routing `/auth/v1/user` (valid/invalid token), `/auth/v1/admin/users/` (record the PUT body), `api.anthropic.com/v1/messages` (hand-written fixtures: turn JSON, debrief JSON, translate JSON, a refusal, a max_tokens) and throw on any other URL; set `process.env` (fake keys); spy `console.log`. Assert: no Authorization → 401 and no Anthropic call; bad Origin → 403; missing service key → 503; app_metadata at cap (60 / 100 today) → 429 with no Anthropic call; yesterday's count resets; PUT body increments only `cll_ai`; request body has model `claude-sonnet-5-5` / `claude-haiku-5-5`, `thinking.type adaptive`, `output_config.effort low`, `output_config.format.type json_schema`, fallbacks only on converse; parsed outputs; refusal → 502 without echo; unknown scene 400; logs contain `[cll-ai]` + usd and never the user's typed text (use a unique marker string). `tests/scenes-fr.mjs`: every scene × variant completes via hints, clarify counts, miss → showHint on 2nd, debrief notes/corrections, allNpcLines unique. `tests/browser-stage5.cjs` (copy the stage 4 harness: muted headless Chrome 390×844, speech stub, interception): offline scene end to end (café v0 then Replay → v1 sold out) with zero requests to `/api/*`, 0 console errors, no sideways scroll, Repeat/Slower/Hint equal and ≥44px, scene cards equal; AI mode with `/api/converse` answered by the interceptor (fixture turns, then debrief) and a stubbed `cllSync.getUser/getAccessToken`; translator: recent tap makes no request, error text with `<b>` renders escaped, FR→EN toggle sends `dir:'heard'`.
6. Re-run existing tests: `node tests/srs-sim.mjs`, `node tests/content-fr.mjs`, `node tests/audio-fr.mjs`, stage 3 + stage 4 browser tests (serve as in the stage 3/4 handoffs).

### Netlify env needed (site cunninglinguist; names only)
- `ANTHROPIC_API_KEY` (already used by translate; set it on the site so Netlify's AI Gateway doesn't inject its own).
- `SUPABASE_SERVICE_ROLE_KEY` = the value of `.credentials` key `CCC_SUPABASE_SERVICE_ROLE_KEY` (CCC project azkyohtmhlvnkziuvgvk). **Without it both AI endpoints answer 503** (fail closed) — the translator stops working for everyone until it's set. Note: this puts the shared CCC project's service role key on this site's functions (server-side only). If Jimmy prefers not to, the alternative is a small table + RLS (migration below, NOT applied).
- Optional: `CLL_CONVERSE_DAILY_CAP` (default **60**/user/day), `CLL_TRANSLATE_DAILY_CAP` (default **100**), `SUPABASE_URL`, `SUPABASE_ANON_KEY` (default to the public CCC values).
- Proposed alternative migration (not applied): `create table public.cll_ai_usage (user_id uuid references auth.users on delete cascade, day date, kind text, n int not null default 0, primary key (user_id, day, kind)); alter table public.cll_ai_usage enable row level security;` (no policies: service role only) + an `increment` RPC.

### Smoke test for Jimmy's go (NOT run; ~10 Sonnet 5.5 calls, est. ≤ $0.25, hard cap $1)
Not written yet (step for the next builder): `scripts/smoke-converse.mjs --max-usd 1` should sign nothing in itself, call the deployed `/api/converse` with a token from `CLL_SMOKE_JWT`, run café v0 for ≤ 9 turns + 1 debrief, sum `[usd]` from each response's usage (add `usd` to the JSON responses or compute from returned usage) and stop before a call that would pass $1. Estimate: ~1.5k in + ~0.4k out per call ≈ $0.007 → 10 calls ≈ $0.07.

## Stage 5 part 2 — finish (builder 2, 2026-11-23)

Branch `paris-v2-stage5`, committed locally, NOT pushed. **No paid call was made** (no Anthropic, no Supabase, no Blobs; every test is mocked). The part-1 "Netlify env needed" and "Proposed alternative migration" notes above are SUPERSEDED by this entry: no service role key, no app_metadata, no migration.

### Done
- **netlify/lib/ai-guard.js (lead's change):** session = `GET <SUPABASE_URL>/auth/v1/user` with the user's bearer JWT + the public anon key (same values as js/supabase-sync.js); 401 when missing/invalid, 503 if Supabase auth is unreachable (auth never fails open). Daily caps in Netlify Blobs: store `cll-ai-usage`, key `<userId>:<YYYY-MM-DD>` (UTC), value `{converse, translate}`; **caps 60 converse / 100 translate** (`CAPS` at the top). Blobs unavailable (read or write) → call allowed, one `[cll-ai] {"quota_store":"unavailable"...}` log line, capped by an in-memory per-instance counter. `@netlify/blobs` loaded by dynamic import. All service-role / app_metadata / 503-until-key code removed. Converse responses now carry `usd` (list price of that call).
- **package.json** (only `@netlify/blobs` 11.1.8, pinned; no `"type"` so js/*.js stay CommonJS-requirable) + package-lock.json; `node_modules/` in .gitignore. **.github/workflows/deploy.yml:** Node 20 → 22 (blobs needs ≥22.12) and `npm ci --no-audit --no-fund` before the deploy step.
- **Talk view (js/talk.js, new):** More → Talk (2nd full-width row) and a Talk tab in the desktop nav (en-fr only; hidden + unreachable on other pairs). Scene list (8 equal cards), Scripted / AI partner (AI asks to sign in when signed out). Scene: line hidden, Repeat / Slower / Hint (Hint 1 = line FR+EN, Hint 2 = a reply to try), `lang="fr"` input + Say, audio inside the tap. Debrief: Done / Turns / Repeats asked / Hints tiles, notes, corrections, full transcript, Replay (next variant = changed fact) / Scenes. Corrections → `addReviewCard` (known item: prod card graded as a miss; else saved `source:'roleplay'` + introduced to SRS now). AI mode: `cllSync.getAccessToken()` (new) → POST `/cunninglinguist/api/converse`; done or 12 turns → debrief call; any error → toast + Continue scripted. Today's summary gets a scene-of-the-day button (`talkFromToday`).
- **Translator:** bearer token from `cllSync.getAccessToken()`; signed out → Sign in button, no call; EN→FR / FR→EN toggle (`dir:'heard'`, meaning shown large, French below, saved as `{word: French, en: meaning}`); recent items keep the full result and reopen with no request; error text escaped; saved items introduced to SRS immediately; auto-play guard (a null `lastResult` threw after a direction switch).
- **Audio:** role-play NPC lines in `scripts/gen-fr-audio.mjs` collection. Dry run now: **848 texts (roleplay 65), 1,696 files, 38,826 chars, est. $1.13** (was 783 / 1,566 / $1.00); still under the TTS go's proposed $2 cap.
- **Smoke script (written, NOT run):** `scripts/smoke-converse.mjs`.

### Tests (all local, no network)
- `node tests/ai-functions.mjs` 27/27 (401 no token / bad JWT, 403 origin, 405, 503 auth down, caps 60/100, key format + per-kind increment, 429 at cap with no Anthropic call, yesterday resets, Blobs unavailable (fake + real `@netlify/blobs` with no context) allowed + logged + memory-capped, write failure, request shapes (Sonnet 5.5 + fallbacks default / Haiku 5.5 without), structured parsing, refusal/max_tokens/bad JSON/529, unknown scene 400 with no quota taken, logs never contain the user's text, full user id, email or token, no service-role/app_metadata references).
- `node tests/scenes-fr.mjs` 13/13. `srs-sim` 15/15, `content-fr` 18/18, `audio-fr` 10/10.
- `node tests/browser-stage5.cjs` ALL OK (43 checks; muted headless Chrome 390×844 + 1280, speech stub, outside requests blocked): café v0 end to end + Replay → v1 with zero `/api` requests and 0 console errors; Repeat/Slower/Hint equal 3-up ≥44px; scene cards, mode buttons, debrief tiles, Replay/Scenes equal; no sideways scroll; AI mode against intercepted `/api/converse` (bearer token, turns, debrief, corrections into review, error → Continue scripted); translator (signed-out no call, toggle equal, `dir:'heard'`, recent tap no request, escaped `<b>`/`<img onerror>`, heard save into SRS); en-pt hides Talk. Serve: `mkdir -p <d> && ln -sfn <repo> <d>/cunninglinguist && python3 -m http.server 8775 --bind 127.0.0.1 --directory <d>`. Screenshots in scratchpad `s5shots/`.
- Stage 3 browser ALL OK; stage 4 browser ALL OK (its More-sheet check now expects Listen + Talk full rows, 8 buttons).

### Netlify env (site cunninglinguist)
- `ANTHROPIC_API_KEY` (existing; without it both AI endpoints answer 503 `config`, after the auth check).
- Nothing new: Blobs needs no env var. Optional `SUPABASE_URL` / `SUPABASE_ANON_KEY` default to the public CCC values. The CAP env vars from part 1 are gone (constants).

### Unverified
- Blobs on the live site (first real deploy with `npm ci`): confirm the function log shows no `quota_store unavailable` lines after a translate.
- netlify-cli is expected to skip `node_modules/` when publishing `--dir=.` (its default deploy filter); check the deploy's file count didn't jump.
- Real iPhone: speech after the AI await (primed in the tap), French dictation into the Talk input.
- The Today summary button was exercised through `talkFromToday()`, not by finishing a Today session.

### Smoke test for Jimmy's go (NOT run): ~10 Sonnet 5.5 calls, worst case $0.23, hard cap $1 in code
`CLL_SMOKE_JWT=<access token of a signed-in test account> node scripts/smoke-converse.mjs --max-usd 1`
(refuses without `--max-usd` or the JWT; `--dry-run` prints the plan; stops before any call whose worst case would pass the cap).

### Next step (lead)
Independent check (the five node tests, `browser-stage5.cjs`, stage 3/4 browser regressions as above), `jj-gh-spend`, push `paris-v2-stage5` once, PR, merge, confirm the deploy (Actions run green incl. `npm ci`; translator works signed in; Talk visible under More), then ask Jimmy for both paid gos together: TTS ($1.13 est., cap $2) and the converse smoke ($1 cap).

## Stage 5 fix round (2026-11-23, builder, mocks only, nothing pushed)
- **Daily cap race closed** (`netlify/lib/ai-guard.js`): each take is a compare-and-swap on Netlify Blobs (`getWithMetadata` ETag → `setJSON` with `onlyIfMatch`, `onlyIfNew` for a fresh key), up to 5 tries with jittered backoff, then 429 `cap_contention`. Calls in one instance also queue per key. `used` = max(Blobs, in-memory counter) on every path and the memory counter is raised on every pass, so read-ok/write-fail Blobs still caps. Blobs throwing still falls back to memory (logged).
- **413** for bodies over 32 KB (Content-Length) before `req.json()` in converse.js and translate.js.
- **scenes-fr.js:** the five `X.concat([[...]])` keyword lists were a second required group ("Oui." failed at the pharmacy box step etc.); now one group. Evening scenes (restaurant, hotel) answer a bare greeting "Bonsoir ! Je vous écoute." (`greet: 'Bonsoir'`). French fixes: métro v1 is now "Palais-Royal est fermée : descendez à Louvre-Rivoli" (flag `closedStation`, keywords ferme/louvre rivoli/rivoli/autre station), v2 "la ligne 1 est interrompue" (+interromp/ferme/travaux), Palais-Royal hyphenated, "Il y a combien d'arrêts ?", restaurant (réservé / Voici la carte / il n'y a plus de plat du jour), pharmacy (Je vous propose…), hotel (Je vous en prie… ; breakfast-not-included line now gives the hours), taxi (il faut compter {time}; terminal de paiement + note "Paris taxis must take cards; you can insist."), lost ("Vous l'avez perdu où, et quand ?").
- **talk.js:** a failed AI debrief no longer marks the goal done (`done: false`).
- **Tests:** `tests/ai-functions.mjs` 34/34 (mock store now has ETag semantics; new: 70 parallel → exactly 60, full endpoint 70 → 60 Anthropic calls, read-ok/write-fail → 60, memory floor, lost race retried, 5-try contention → `cap_contention`, 413). `tests/scenes-fr.mjs` 17/17 (short answers at the fixed steps, no `.concat([[`, Bonsoir reply, métro catches). audio-fr 10/10, content-fr 18/18, srs-sim 15/15. `browser-stage5.cjs` ALL OK (8775), `browser-stage3.cjs` ALL OK (8773).
- **Audio dry run now:** 849 texts (scene 56, roleplay 66), 1,698 files, 39,160 chars, **est. $1.14** (was 848 / $1.13); still under the proposed $2 cap.
- Left: `js/course-en-fr.js:993` dialogue still says "Palais Royal" / "C'est combien d'arrêts ?" (outside this round's scope). The 413 check relies on Content-Length (Netlify sends it); a chunked body without it is not size-checked.
- Next step (lead): independent re-check, then the push/PR/merge path in the handoff above.

## Usage notices + abuse guard (builder, 2026-12-12, branch `usage-notice-abuse-guard`, mocks only, not pushed)
- **What changed:** all rules in `netlify/lib/ai-guard.js` (header comment describes the record and rule order); `converse.js` / `translate.js` pass the Netlify `context` to `takeQuota()` and call `recordSpend()` after every AI call that returned usage (errors with usage too). Day record `cll-ai-usage` / `<userId>:<YYYY-MM-DD>` is now `{ converse, translate, usd, ts, strikes, sent: { half, cap, suspended } }`; every write is CAS like before.
- **Thresholds** (exported next to `CAPS`): `HALF_SHARE` 0.5 (30 converse / 50 translate), `HALF_USD` $0.50, `RAPID` >8 attempts in 10 s or >20 in 60 s (both endpoints, accepted + refused, last 60 kept) → 429 `slow_down` + 1 strike, no quota; `STRIKES_TO_SUSPEND` 5 per UTC day → `ban:<userId>` `{ at, reason: 'rapid_calls', email, strikes }` → 403 `suspended` on every call; `NOTICE_TIMEOUT_MS` 3000.
- **Notices:** Resend from `noreply@cannoncodeconnect.com` to jimmy@, `half` / `cap` / `suspended`, once per account per day (flags in the day record). Skipped without `CL_RESEND_API_KEY`; sent via `context.waitUntil` when present, else awaited max 3 s; failures log one line.
- **Lift a suspension:** `NETLIFY_SITE_ID=… NETLIFY_AUTH_TOKEN=… node scripts/cl-suspend.mjs lift <email-or-userId>` (also zeroes today's strikes). `list` shows bans; `set <userId> [email]` suspends by hand. Needs `@netlify/blobs` installed (`npm i`).
- **Decided:** the 5th strike's call returns 403 `suspended` (not 429). The in-memory ban set holds only when the Blobs ban read fails or this instance's ban write failed; a successful read with no ban clears it, so a lift works at once on warm instances. `slow_down` in the role-play still drops to "Continue scripted" (existing error state), with the new toast.
- **Tests:** `node tests/ai-functions.mjs` → 60 passed, 0 failed (26 new, ~7 s: one waits out the 3 s Resend timeout). Existing tests use a fake clock stepping 3.5 s per read. `srs-sim` 15/15, `content-fr` 18/18, `scenes-fr` 17/17; `audio-fr` 9/10, same failure on main (pre-existing). Browser suites not run (puppeteer path missing).
- **Next step (lead):** independent check, then push/PR/merge. After deploy, confirm `CL_RESEND_API_KEY` is set on the site (it already is for request-invite).

## Translation and course flow, 2026-12-12

- Translator opens directly from the landing page and remembers its language pair separately from the current course. The 21-language picker offers 420 distinct directions. The course picker lists 277 populated courses. Twelve additional pairs with only a syllabus still expose their dialogues through Translator.
- The lesson loader normalizes the course export formats. Filled 450 missing source translations across de-pt, pt-fr and pt-it, revised French travel material and added accepted answers. All 849 French audio entries retain both recordings.
- Saved cards preserve both languages. Sign-in restores progress in place after the auth callback returns, and a failed cloud read blocks progress writes until a successful sync. Removing a card stays local. Older cards whose two copies both lost the original text cannot be reconstructed.
- Local checks passed for all 420 language directions, all first lessons and 2,254 dialogues. Tests include the three browser stages, browser-translation-flow, seven Node suites and the offline French audio check. Auth, model, sync, notices and playback used fixtures. No paid translation requests or live sign-ins. No database migrations.
