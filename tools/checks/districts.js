// Generates many districts and checks each for sound structure.
module.exports = async (page, { out, args }) => {
  const res = await page.evaluate(async () => {
    const { generateLevel } = await import('./src/level.js');
    const kinds = {}, bad = []; let n = 0, spire = 0, cliff = 0, shr = 0, minTop = 99;
    for (let seed = 1; seed <= 60; seed++) for (const depth of [0, 1, 3, 4]) for (const heli of [false, true]) {
      const biome = depth % 3 === 1 ? 'stone' : 'clay'; n++;
      let lv; try { lv = generateLevel(seed + depth * 101, biome, depth, { heli, triple: heli }); } catch (e) { bad.push(['throw', seed, depth, heli, String(e).slice(0, 80)]); continue; }
      for (const s of lv.segments) kinds[s.kind] = (kinds[s.kind] || 0) + 1;
      if (!lv.segments.some((s) => s.kind === 'spire')) bad.push(['no spire', seed, depth, heli]); else spire++;
      if (lv.segments.some((s) => s.kind === 'cliff')) { cliff++; if (!heli) bad.push(['cliff without heli', seed, depth]); }
      for (const s of lv.segments) if (s.kind === 'spire') minTop = Math.min(minTop, s.rows[2]);
      for (const s of lv.spawns) { if (s.type === 'shrike') shr++; if (!(s.y > 0 && s.y < lv.pxH)) bad.push(['spawn off the map', seed, depth, s.type]); }
      for (const it of lv.items) { const tx = Math.floor(it.x / 32), ty = Math.round(it.y / 32); if (lv.get(tx, ty) === 0) bad.push(['item on air', seed, depth, it.type, tx, ty]); if (lv.get(tx, ty - 1) === 1) bad.push(['item in a wall', seed, depth, it.type]); }
      if (!(lv.exit.x > 0) || lv.w < 200) bad.push(['no exit', seed, depth]);
      // the low road must be walkable: from the start to the exit no wall higher than a triple-free player can pass (6 tiles), unless a cliff
      let prev = null;
      for (let tx = 4; tx < lv.w - 4; tx++) { let ty = 0; while (ty < lv.h && lv.get(tx, ty) !== 1) ty++; if (prev !== null && prev - ty > 6 && !lv.segments.some((s) => (s.kind === 'cliff' || s.kind === 'tower' || s.kind === 'hall' || s.kind === 'rooftops' || s.kind === 'well' || s.kind === 'passage') && tx >= s.x0 - 1 && tx <= s.x1 + 1)) bad.push(['step up of ' + (prev - ty), seed, depth, tx]); prev = ty; }
    }
    return { n, kinds, spire, cliff, shr, minTop, bad: bad.slice(0, 12), badCount: bad.length };
  });
  console.log(JSON.stringify(res));
};
