#!/bin/bash
# Final sharp renders of the 2.5D build into shots/final/. Needs the dev server on :8133.
# usage: bash tools/final3d.sh [stills|phone|clips|all]
set -u
cd "$(dirname "$0")/.."
OUT=shots/final
TMP="${TMPDIR:-/tmp}/taller-than-trees-final"
mkdir -p "$OUT" "$TMP"
what=${1:-all}
q() { grep -v "GPU stall" | tail -2 | cut -c1-200; }

if [ "$what" = stills ] || [ "$what" = all ]; then
  # desktop, 1920x1080 at 2x (3840x2160), best picture tier
  node tools/shot.js --url "?seed=7&play=1&mute=1&q=0" --w 1920 --h 1080 --dpr 2 --wait 4000 --script tools/scenarios/gallery.js --kinds "street,hall,canal,rooftops,tower,arena" --out "$TMP/clay.png" 2>&1 | q
  node tools/shot.js --url "?seed=7&play=1&depth=1&mute=1&q=0" --w 1920 --h 1080 --dpr 2 --wait 4000 --script tools/scenarios/gallery.js --kinds "street,terraces,passage,arena" --out "$TMP/stone.png" 2>&1 | q
  node tools/shot.js --url "?seed=7&play=1&depth=2&mute=1&q=0" --w 1920 --h 1080 --dpr 2 --wait 4000 --script tools/scenarios/bossframe.js --out "$TMP/boss.png" 2>&1 | q
  node tools/shot.js --url "?seed=11&mute=1&q=0" --w 1920 --h 1080 --dpr 2 --wait 5000 --out "$TMP/title.png" 2>&1 | q
  for f in clay_street clay_hall clay_canal clay_rooftops clay_tower clay_arena stone_street stone_terraces stone_passage stone_arena boss title; do [ -f "$TMP/$f.png" ] && cp "$TMP/$f.png" "$OUT/$f.png"; done
fi
if [ "$what" = phone ] || [ "$what" = all ]; then
  # phone, 844x390 at 3x; the picture itself is capped at 2x, as it is on a real phone at the best tier
  node tools/shot.js --url "?seed=7&play=1&touch=1&mute=1&q=0" --w 844 --h 390 --dpr 3 --mobile --wait 4000 --script tools/scenarios/gallery.js --kinds "street,canal,rooftops" --out "$TMP/phone.png" 2>&1 | q
  node tools/shot.js --url "?seed=7&play=1&depth=1&touch=1&mute=1&q=0" --w 844 --h 390 --dpr 3 --mobile --wait 4000 --script tools/scenarios/gallery.js --kinds "arena" --out "$TMP/phonestone.png" 2>&1 | q
  node tools/shot.js --url "?seed=11&mute=1&touch=1&q=0" --w 844 --h 390 --dpr 3 --mobile --wait 5000 --out "$TMP/phone_title.png" 2>&1 | q
  for f in phone_street phone_canal phone_rooftops phonestone_arena phone_title; do [ -f "$TMP/$f.png" ] && cp "$TMP/$f.png" "$OUT/$f.png"; done
fi
if [ "$what" = clips ] || [ "$what" = all ]; then
  # software rendering here takes seconds a frame, so the three clips are made side by side; the frames are kept
  # beside each clip so they can be checked one against the next for flicker
  node tools/shot.js --url "?seed=7&play=1&mute=1&q=0" --w 1280 --h 720 --dpr 1 --script tools/scenarios/showcase.js --secs ${CLAY_SECS:-18} --keep 1 --out "$OUT/gameplay_clay.mp4" > "$TMP/clip_clay.log" 2>&1 &
  node tools/shot.js --url "?seed=7&play=1&depth=1&mute=1&q=0" --w 1280 --h 720 --dpr 1 --script tools/scenarios/showcase.js --secs ${STONE_SECS:-14} --keep 1 --out "$OUT/gameplay_stone.mp4" > "$TMP/clip_stone.log" 2>&1 &
  node tools/shot.js --url "?seed=7&play=1&depth=2&mute=1&q=0" --w 1280 --h 720 --dpr 1 --script tools/scenarios/showcase.js --secs ${BOSS_SECS:-16} --keep 1 --out "$OUT/gameplay_boss.mp4" > "$TMP/clip_boss.log" 2>&1 &
  wait
  tail -2 "$TMP"/clip_*.log | cut -c1-200
fi
ls -la "$OUT"
