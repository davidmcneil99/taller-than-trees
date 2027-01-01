# Taller Than Trees: notes for Claude

A side-scrolling action game for a phone held sideways, or a PC, drawn in 3D with Three.js from plain
JavaScript modules. There is no build step for the game itself. README.md says how it plays, how it is
scored and what is in each folder: read it first.

## Run and check

- `npm install`, then `node tools/serve.js 8133` and open http://localhost:8133 .
- After every edit: `bash tools/chk.sh` (every module must parse). A `//` comment in the middle of a long
  line swallows the code after it, so comments go on lines of their own.
- To see or test something: `tools/shot.js` with a scenario. `tools/checks/README.md` lists the checks and
  how to run them; `tools/scenarios/flow.js` is the play-through and `tools/scenarios/touch.js` the touch
  controls. They need Playwright (`npm install --no-save playwright`, then `npx playwright install chromium`).
- In a test, step the game by hand (`g.manual = true; g.stepN(n); g.render()`): a headless browser draws
  slowly, and the game then runs in slow motion if left to the clock. The game is `window.__G`.
- Address parameters for trying things: `seed`, `depth` (start at a later stage), `unlock=all`, `touch`,
  `mute`, `q` (quality 0 to 2), `rate=full|steady`, `upright`. Runs with `depth` or `unlock` never reach
  the leaderboard.

## The website

- `docs/` is the published site (GitHub Pages serves it from `main`). It is built by
  `python3 web/build_site.py`: never edit it by hand, and rebuild it whenever `src/` or `index.html`
  changes, or players get nothing.
- Then `node web/test_site.js` (must end SITE TEST PASS), commit, and push to `main`. The push is the
  release. A phone that already holds the game updates itself the next time it is opened.
- Settings are in `web/site.json` (the address, the text for link previews, the leaderboard's project).

## The leaderboard

- `src/board.js` talks to a Cloud Firestore database with no library and no accounts. The database's
  rules, `web/firestore.rules`, are its only defence; the README says what they allow.
- That rules file also carries the board of another game, Signal Officer, in a marked block: the two games
  share one Firebase project, and publishing the file replaces the rules of both. Keep both blocks.
- `web/test_board.mjs` and the leaderboard part of `web/test_site.js` are for a local emulator only: they
  leave rows that the rules never let go. The real board has `node web/check_board.mjs <project id>`, which
  removes the one row it writes.

## The Android app

- `bash app/build_apk.sh` builds it from Ubuntu's own packages (listed at the top of the script). On
  Windows that means WSL.
- The signing key is not in the repository and must never be committed (`app/keystore/` is ignored). The
  owner holds it. Without it a build is signed with a new key and cannot be installed over the existing app.
- Raise `versionCode` and `versionName` in `app/android/AndroidManifest.xml` for each build that is handed over.

## How work on this game is done

- For anything new, look at references of the real thing first, then get a rough version working from end
  to end.
- Spend most of the time looking at what was made: render it at phone and PC sizes, zoom in, compare
  frames that follow one another for flicker and odd motion, and play it as a player would. Fix what looks
  worst, then look again. If something still looks wrong after a few tweaks, rebuild it.
- When it seems finished, treat that as a first draft: have a fresh reviewer, who has not seen the work,
  criticise the pictures and the code, then take another full pass.
- Finish with a sharp final render, look that over too, and say plainly what is still weak and what could
  not be checked (real phones above all: two faults in this game only ever showed on a real one).
- If a request would be better built with a different engine or tool set, say so before building it.
- It is an original game: nothing is to be copied from an existing game's name, characters, art or levels.
- Words on screen and in these files are plain ones, without em dashes or emojis.

## Not yet checked on real devices

The Android app since version 1.1, and anything on an iPhone.
