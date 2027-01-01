# Checks

Small scripts that play one part of the game and say what happened. Most are scenarios for `tools/shot.js`,
which opens the game in a headless browser, runs the script and saves pictures:

```
node tools/serve.js 8133                                  # in another terminal
node tools/shot.js --url "?seed=7&mute=1&q=0" --w 960 --h 540 --dpr 1 --wait 2000 \
     --script tools/checks/score.js --out shots/score.png
```

Add `--mobile --w 892 --h 412` for a phone held sideways, `--w 412 --h 892 --mobile` for one held upright.
A scenario steps the game by hand (`g.manual = true; g.stepN(n)`), so it does not depend on how fast the
machine draws. Each prints one or more lines that begin with its own word (SCORE, PAUSE, BEAM ...).

| Script | What it checks |
|---|---|
| `score.js` | Scoring by cycle: banking at a gate, a fall, a whole cycle, walking on deeper, abandoning, practice. |
| `pause.js` | The pause menu with every setting, and the question asked before a run is abandoned. |
| `notes.js` | The words beside the score at a fall and at the boss's fall; the name screen's Enter key. |
| `confirm.js` | The question asked before leaving the stop between districts. |
| `practice.js` | Practice the boss: nothing is kept, and a real run can still be begun afterwards. |
| `abilities.js` | Guard, the jump whips, the whirling neck, with and without `?unlock=all`. |
| `combat.js` | Launch height, juggling, and a turned-back shot flying home. |
| `beam.js` | A turned-back shot leaves nothing on screen a second later. |
| `rotor.js` | The whirling neck cuts machines. |
| `districts.js` | Generates several hundred districts and checks each for sound structure. |
| `popscan.js` | Looks for single-frame flashes in the picture while a clip plays. |
| `visibility.js` | Hidden and shown again: the game pauses, its sound sleeps and wakes. |
| `sideways.js` | A phone held upright: the picture turns, and touches land where they are aimed. |
| `bossphone.js` | The boss fight at phone window sizes: the camera must not jump from side to side. |
| `pace.js`, `pace_pixel.js`, `rate.js`, `stepsize.js` | Even motion at 60, 90, 120 and 144 refreshes a second, with jitter and missed frames; the steady-rate setting; the same jump and run whatever the step. |
| `board_walk.js`, `board_states.js` | Every leaderboard screen, driven by taps and keys. They need a local Firestore emulator (see `web/test_board.mjs`) filled by `seed_board.mjs`, and the game pointed at it: `--url "?seed=7&mute=1&boardproject=demo-ttt&boardhost=http://127.0.0.1:8787"`. `board_states.js --mode local` shows the device-only list instead. |

Three stand on their own (each needs the site built first, `python3 web/build_site.py`, and the server running):

| Script | What it checks |
|---|---|
| `fullscreen.js` | Full screen on a phone: asked for when the finger lifts, kept as a setting, asked again on resume. |
| `update.js` | A phone that already holds the game moves to a new version by itself, once, and never in mid-run. |
| `live_board.js` | The built site in a real browser against the real leaderboard. It removes the one row it posts. |

The wider play-through (`tools/scenarios/flow.js`) and touch controls (`tools/scenarios/touch.js`) are run
the same way. The built website has its own test, `node web/test_site.js`.
