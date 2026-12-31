module.exports = async (page, { args }) => {
  const r = await page.evaluate(() => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.menus.close(); g.fade = 0;
    const p = g.player; g.input.down.add('right');
    for (let i = 0; i < 60; i++) { g.stepN(2); g.render(); }
    const t = { step: 0, render: 0, back: 0, water: 0, n: 0, max: 0 };
    for (let i = 0; i < 240; i++) {
      p.hp = p.maxHp;
      if (i % 20 === 0) { g.input.inject('attack'); g.input.attackHeld = false; }
      let a = performance.now(); g.stepN(2); let b = performance.now(); g.render(); let c = performance.now();
      t.step += b - a; t.render += c - b; t.max = Math.max(t.max, c - a); t.n++;
    }
    // isolate the backdrop cost
    const ctx = g.ctx, L = g.L; let a = performance.now(); for (let i = 0; i < 60; i++) g.backdrop.draw(ctx, L.play.w, L.play.h, g.cam, L, g.time, g.refY); t.back = (performance.now() - a) / 60;
    return { step: (t.step / t.n).toFixed(2), render: (t.render / t.n).toFixed(2), max: t.max.toFixed(1), backdrop: t.back.toFixed(2), canvas: g.canvas.width + 'x' + g.canvas.height, chunks: g.art.cache.size, parts: g.fx.parts.length };
  });
  console.log(JSON.stringify(r));
};
