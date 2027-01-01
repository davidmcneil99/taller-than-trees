// Plays the clip scenario and, every frame, reads the high-dynamic-range picture and reports any pixel that is
// negative or far brighter than anything in the scene should be. usage: --n frames [--title 1] [--lim 28]
const fs = require('fs'), path = require('path');
module.exports = async (page, { out, args }) => {
  const title = !!args.title, n = +args.n || 120, lim = +args.lim || 28;
  if (!title) {
    const src = fs.readFileSync(path.join(args.proj, 'tools/scenarios/showcase.js'), 'utf8');
    const a = src.indexOf('await page.evaluate(([startTile]) => {') + 'await page.evaluate('.length, b = src.indexOf('}, [+args.tile || 0]);') + 1;
    await page.evaluate('(' + src.slice(a, b) + ')([0])');
  } else await page.evaluate(() => { window.__G.manual = true; window.__scStep = () => window.__G.stepN(2); });
  const bad = []; let top = 0, low = 0;
  for (let i = 0; i < n; i++) {
    const r = await page.evaluate((lim) => {
      window.__scStep(); const g = window.__G; g.render();
      const s = g.s3d, rt = s.post.scene, w = rt.width, h = rt.height, buf = window.__pb || (window.__pb = new Uint16Array(w * h * 4));
      s.renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
      const half = (v) => { const e = (v >> 10) & 31, m = v & 1023, sg = v & 0x8000 ? -1 : 1; return e === 0 ? sg * m * Math.pow(2, -24) : e === 31 ? (m ? NaN : sg * Infinity) : sg * (1 + m / 1024) * Math.pow(2, e - 15); };
      // half floats order like integers within a sign, so the raw words can be screened before decoding
      let mx = 0, mn = 0, cnt = 0, at = null;
      for (let i = 0, L = w * h * 4; i < L; i++) { if ((i & 3) === 3) continue; const v = buf[i]; if (v < 0x4000) continue; const f = half(v); if (f !== f) { cnt++; at = at || [((i >> 2) % w), ((i >> 2) / w) | 0, 'nan']; continue; } if (f > mx) mx = f; if (f < mn) mn = f; if (f > lim || f < -0.05) { cnt++; at = at || [((i >> 2) % w), ((i >> 2) / w) | 0, +f.toPrecision(3)]; } }
      return { mx: +mx.toPrecision(3), mn: +mn.toPrecision(3), cnt, at, state: g.state, menu: g.menus.kind || null };
    }, lim);
    top = Math.max(top, r.mx); low = Math.min(low, r.mn);
    if (r.cnt) bad.push({ frame: i, ...r });
  }
  console.log(JSON.stringify({ tag: args.tag || '', frames: n, brightest: top, lowest: low, badFrames: bad.length, first: bad.slice(0, 6) }));
};
