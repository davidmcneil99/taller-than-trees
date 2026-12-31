# Taller Than Trees

A side-scrolling action game for a phone held sideways, or a PC. You are a giraffe who fights with her neck
like a staff: tap in rhythm to chain thrusts, sweeps and overhead strikes, guard, dash, and later whirl your
neck like a rotor to climb. Each run crosses a clay quarter and a granite enclosure to a machine called the
Undertaker; what you learn at the staff school between districts is kept.

**Play it:** https://davidmcneil99.github.io/taller-than-trees/

![The title screen](docs/og.jpg)

## Playing

**On a phone.** Open the link and turn the phone sideways. If the screen's rotation is locked, the game turns
itself instead. The left thumb moves and flicks up to jump; the right thumb strikes. Tap in rhythm for
different strings, swipe to dash, hold to charge, and hold with the stick pulled back to guard.
On Android the game takes the whole screen when you tap to begin, so the browser's address bar is out of the
way (FULL SCREEN in the pause menu turns that off). On an iPhone, or to give the game an icon of its own, use
the browser's "Add to Home Screen": it then opens like an app, and after the first visit it works without a
connection.

**On a PC.** `A` `D` move, `W` jump, `J` strike, `K` dash, `C` heal, hold `J` and press back to guard, `Esc` pause.

## Scores and the leaderboard

A cycle is three stages: the Clay Quarter, the Granite Enclosure and the Undertaker. The points earned in a
stage are banked when the stage is finished: walking through a district's gate adds 1,000 to them, felling the
Undertaker adds 2,000. A fall ends the cycle. What was banked is kept, and the stage you fell in counts for
half. The cycle's score is its three stages added together. Walking on after the Undertaker starts a new,
harder cycle with a score of its own.

The website has a leaderboard shared by everyone who plays there: one row for each name, holding that name's
best cycle. Other copies of the game (the Android app, a copy run from this folder) keep a list of your own
best cycles on the device instead.

The shared board is a Cloud Firestore database in a Firebase project; the free plan is enough. To set one up:

1. Create a Firebase project and, in it, a Firestore database: Standard edition, the database id left as
   `(default)`, started in production mode (locked). Leave App Check off: the game sends no credentials.
2. Publish the rules in `web/firestore.rules` for that database. They are the whole of the board's defence:
   anyone may read it, add a well-formed score under a new name, or replace a name's score with a better
   one. Nothing can be lowered, renamed or removed from the game.
3. Put the project's id in `web/site.json` as `"board": { "project": "the-project-id" }` and rebuild the
   site with `npm run build:site`.
4. Check it: `node web/check_board.mjs the-project-id` reads the real board, makes sure those rules are the
   ones in force, and writes and removes one row under a name kept for the purpose. It leaves nothing behind.

There are no accounts. A name belongs to whoever types it: two players who choose the same name share a row,
and a score is checked for its shape, not for whether it was really played. Someone who reads this
repository can post made-up scores or use up the free plan's daily allowance, which silences the board until
the next day; the free plan cannot run up a bill. The project's owner can remove an entry in the Firebase
console: Firestore, the collection `scores`, the document named after the player.

## What is in here

| Path | What it is |
|---|---|
| `index.html`, `src/` | The game: plain JavaScript modules, drawn with Three.js. |
| `docs/` | The website that GitHub Pages serves. It is built from the game by `web/build_site.py`; do not edit it by hand. |
| `web/` | The website builder, its icons and link-preview picture, the leaderboard's database rules, and tests: one opens the built site on a phone-sized screen, online and offline; one checks the rules and the game's leaderboard code. |
| `app/` | The Android app: a small shell that shows the same game full screen from files packed inside it, and its build script. |
| `tools/` | A local server and the screenshot and test tools used while making the game. |

## Working on it

```
npm install            # fetches Three.js
npm run serve          # the game at http://localhost:8133
npm run check          # every module parses
npm run build:site     # rebuilds docs/
npm run test:site      # needs Playwright
npm run test:board     # the leaderboard's rules and code against a local Firestore emulator; needs the
                       # firebase-tools package (npm install -g firebase-tools) and the Java it asks for
```

With an emulator running, `BOARD_HOST=http://127.0.0.1:8787 npm run test:site` also plays through the
leaderboard on the built site by touch. On a developer's machine the game can be pointed at the emulator
with `?boardproject=demo-ttt&boardhost=http://127.0.0.1:8787`. Keep both tests away from the real board:
they fill it with rows that the rules never let go. The real one has `web/check_board.mjs`.

The Android app is built with `bash app/build_apk.sh`; the Ubuntu packages it needs are listed at the top of
that script. The key that signs the app is not in this repository, so a build made elsewhere is signed with a
new key and cannot be installed over an existing copy of the app.

## Credits

- [Three.js](https://threejs.org/), MIT licence.
- The typefaces Unbounded and Saira Condensed, SIL Open Font Licence.

The licence texts travel with the game in `docs/licences/`.
