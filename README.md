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
For full screen, use the browser's "Add to Home screen": the game then opens like an app, and after the first
visit it works without a connection.

**On a PC.** `A` `D` move, `W` jump, `J` strike, `K` dash, `C` heal, hold `J` and press back to guard, `Esc` pause.

## What is in here

| Path | What it is |
|---|---|
| `index.html`, `src/` | The game: plain JavaScript modules, drawn with Three.js. |
| `docs/` | The website that GitHub Pages serves. It is built from the game by `web/build_site.py`; do not edit it by hand. |
| `web/` | The website builder, its icons and link-preview picture, and a test that opens the built site on a phone-sized screen, online and offline. |
| `app/` | The Android app: a small shell that shows the same game full screen from files packed inside it, and its build script. |
| `tools/` | A local server and the screenshot and test tools used while making the game. |

## Working on it

```
npm install            # fetches Three.js
npm run serve          # the game at http://localhost:8133
npm run check          # every module parses
npm run build:site     # rebuilds docs/
npm run test:site      # needs Playwright
```

The Android app is built with `bash app/build_apk.sh`; the Ubuntu packages it needs are listed at the top of
that script. The key that signs the app is not in this repository, so a build made elsewhere is signed with a
new key and cannot be installed over an existing copy of the app.

## Credits

- [Three.js](https://threejs.org/), MIT licence.
- The typefaces Unbounded and Saira Condensed, SIL Open Font Licence.

The licence texts travel with the game in `docs/licences/`.
