// Frame pacing as a 120 Hz phone screen delivers it (Pixel 7 Pro): steady, jittery, with missed refreshes, and with
// the panel switching between 120 and 60 Hz. For every frame: game time advanced, divided by the real time that
// frame was on screen. 1.00 is right; a frame at 0 (nothing moved) or 2 (moved twice) is a visible judder.
module.exports = async (page, { out }) => {
  const res = await page.evaluate(() => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.fade = 0;
    let seed = 99173; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const P = 1 / 120, j = (ms) => (rnd() - 0.5) * 2 * ms / 1000;
    // each case yields [reported gap, real periods of 1/120 s that the frame lasted]
    const cases = {
      '120 Hz, times off by up to 1 ms': () => [P + j(1), 1],
      '120 Hz, times off by up to 2.5 ms': () => [P + j(2.5), 1],
      '120 Hz, 1 frame in 4 misses a refresh': () => { const k = rnd() < 0.25 ? 2 : 1; return [k * P + j(1), k]; },
      '120 Hz, half the frames miss a refresh': () => { const k = rnd() < 0.5 ? 2 : 1; return [k * P + j(1), k]; },
      'panel switching 120 / 60 Hz every 3 s': (t) => { const k = Math.floor(t / 3) % 2 ? 2 : 1; return [k * P + j(1), k]; },
      '60 Hz, times off by up to 2 ms': () => [2 * P + j(2), 2],
    };
    const out = {};
    for (const [name, next] of Object.entries(cases)) {
      g.acc = 0; if (g.paceReset) g.paceReset();
      const ratios = []; let real = 0, game = 0, t = 0;
      for (let i = 0; i < 1800; i++) {
        const [gap, k] = next(t), t0 = g.time; t += k * P;
        g.input.down.clear();
        if (g.pace) g.advance(g.pace(gap)); else g.advance(Math.min(0.05, gap));
        if (i >= 150) { ratios.push((g.time - t0) / (k * P)); real += k * P; game += g.time - t0; }
      }
      const bad = ratios.filter((r) => Math.abs(r - 1) > 0.25).length / ratios.length, stuck = ratios.filter((r) => r < 0.05).length / ratios.length;
      out[name] = { badFrames: +(bad * 100).toFixed(1) + '%', framesThatDidNotMove: +(stuck * 100).toFixed(1) + '%', min: +Math.min(...ratios).toFixed(2), max: +Math.max(...ratios).toFixed(2), gameVsRealTime: +(game / real).toFixed(3) };
    }
    return out;
  });
  for (const [k, v] of Object.entries(res)) console.log('PIXEL ' + k.padEnd(42) + JSON.stringify(v));
};
