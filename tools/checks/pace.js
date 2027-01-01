// How evenly does game time advance from one displayed frame to the next, for different displays and for the
// uneven frame times a phone reports? 1.00 is perfect; a frame at 0.5 followed by one at 1.5 is a visible judder.
module.exports = async (page, { out }) => {
  const res = await page.evaluate(() => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.fade = 0;
    let seed = 4242; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const cases = {
      '60 Hz, steady': () => 1 / 60,
      '60 Hz, frame times off by up to 2 ms': () => 1 / 60 + (rnd() - 0.5) * 0.004,
      '60 Hz, off by up to 4 ms (busy phone)': () => 1 / 60 + (rnd() - 0.5) * 0.008,
      '90 Hz, steady': () => 1 / 90,
      '90 Hz, off by up to 2 ms': () => 1 / 90 + (rnd() - 0.5) * 0.004,
      '120 Hz, off by up to 1.5 ms': () => 1 / 120 + (rnd() - 0.5) * 0.003,
      '144 Hz, steady': () => 1 / 144,
    };
    const out = {};
    for (const [name, gapOf] of Object.entries(cases)) {
      g.acc = 0; if (g.paceReset) g.paceReset();
      const period = +name.split(' ')[0] ? 1 / +name.split(' ')[0] : 1 / 60, ratios = [];
      for (let i = 0; i < 900; i++) {
        const gap = gapOf(), t0 = g.time;
        g.input.down.clear();
        if (g.pace) g.advance(g.pace(gap)); else g.advance(Math.min(0.05, gap));
        if (i >= 120) ratios.push((g.time - t0) / period); // (the first two seconds let any estimate settle)
      }
      const mean = ratios.reduce((a, b) => a + b, 0) / ratios.length, sd = Math.sqrt(ratios.reduce((a, b) => a + (b - mean) * (b - mean), 0) / ratios.length);
      out[name] = { mean: +mean.toFixed(3), ripple: +sd.toFixed(3), min: +Math.min(...ratios).toFixed(2), max: +Math.max(...ratios).toFixed(2), badFrames: +(ratios.filter((r) => Math.abs(r - 1) > 0.25).length / ratios.length).toFixed(3) };
    }
    return out;
  });
  for (const [k, v] of Object.entries(res)) console.log('PACE ' + k.padEnd(40) + JSON.stringify(v));
};
