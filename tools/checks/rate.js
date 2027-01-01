// The display's refreshes are fed to the game one by one, as a phone would deliver them, and the frames it actually
// draws are counted: how many a second, how evenly spaced, and whether game time keeps up with real time.
module.exports = async (page, { out }) => {
  const res = await page.evaluate(() => {
    const g = window.__G; g.state = 'play'; g.fade = 0; g.manual = false;
    window.requestAnimationFrame = () => 0; // the test supplies the refreshes itself
    let drawn = []; g.render = () => { drawn.push(now); }; let now = 0;
    let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const j = (ms) => (rnd() - 0.5) * 2 * ms;
    const run = (name, mode, secs, periodAt, jitter) => {
      g.rateParam = mode; g.paceReset(); g.tk.ring.fill(16.7); g.tk.fast = false; g.tk.flip = false; g.tk.hz = 0; g.tk.fastMs = 0; g.last = 0; g.tk.last = 0;
      drawn = []; let t = 1000, real0 = 0, game0 = 0; const T0 = t;
      while (t - T0 < secs * 1000) {
        const P = periodAt((t - T0) / 1000); t += P; now = t + j(jitter);
        if (t - T0 > 1000 && !real0) { real0 = t; game0 = g.time; drawn = []; }
        g.input.down.clear(); g.frame(now);
      }
      const gaps = []; for (let i = 1; i < drawn.length; i++) gaps.push(drawn[i] - drawn[i - 1]);
      gaps.sort((a, b) => a - b); const med = gaps[gaps.length >> 1];
      const odd = gaps.filter((x) => Math.abs(x - med) > med * 0.3).length / gaps.length;
      return { mode, drawnPerSecond: +(drawn.length / ((t - real0) / 1000)).toFixed(1), usualGapMs: +med.toFixed(1), unevenGaps: +(odd * 100).toFixed(1) + '%', gameVsRealTime: +((g.time - game0) / ((t - real0) / 1000)).toFixed(3), fastScreenSeen: g.tk.hz };
    };
    const o = {};
    o['120 Hz screen, steady'] = run('120', 'steady', 6, () => 1000 / 120, 1);
    o['120 Hz screen, full'] = run('120f', 'full', 6, () => 1000 / 120, 1);
    o['120 Hz, off by up to 2.5 ms, steady'] = run('120j', 'steady', 6, () => 1000 / 120, 2.5);
    o['panel switching 120 / 60 every 2 s, steady'] = run('ltpo', 'steady', 12, (s) => (Math.floor(s / 2) % 2 ? 1000 / 60 : 1000 / 120), 1);
    o['panel switching 120 / 60 every 2 s, full'] = run('ltpof', 'full', 12, (s) => (Math.floor(s / 2) % 2 ? 1000 / 60 : 1000 / 120), 1);
    o['90 Hz screen, steady'] = run('90', 'steady', 6, () => 1000 / 90, 1);
    o['60 Hz screen, steady'] = run('60', 'steady', 6, () => 1000 / 60, 2);
    o['144 Hz screen, steady'] = run('144', 'steady', 6, () => 1000 / 144, 0.8);
    return o;
  });
  for (const [k, v] of Object.entries(res)) console.log('RATE ' + k.padEnd(44) + JSON.stringify(v));
};
