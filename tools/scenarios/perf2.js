// Stage-by-stage render cost with a forced raster after each stage (software numbers, relative only).
module.exports = async (page, { args }) => {
  const r = await page.evaluate(([tx]) => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.menus.close(); g.fade = 0;
    const p = g.player, lvl = g.level;
    if (tx) { p.x = tx * 32; let ty = 0; while (lvl.get(tx, ty) !== 1) ty++; p.y = ty * 32; g.cam.x = p.x; g.cam.y = p.y - g.camLift; }
    for (let i = 0; i < 30; i++) { g.stepN(2); g.render(); }
    const ctx = g.ctx, L = g.L, play = L.play, dpr = L.dpr;
    const flush = () => ctx.getImageData(0, 0, 1, 1);
    const T = {}; const N = 20;
    const time = (name, fn) => { flush(); const a = performance.now(); for (let i = 0; i < N; i++) { fn(); flush(); } T[name] = +((performance.now() - a) / N).toFixed(2); };
    const k = L.scale * dpr, vx = g.cam.x - L.viewW / 2, vy = g.cam.y - L.viewH / 2, view = { x: vx, y: vy, w: L.viewW, h: L.viewH };
    const world = (fn) => () => { ctx.save(); ctx.setTransform(k, 0, 0, k, -Math.round(vx * k), -Math.round(vy * k)); fn(); ctx.restore(); };
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    time('flushOnly', () => {});
    time('backdrop', () => g.backdrop.draw(ctx, play.w, play.h, g.cam, L, g.time, g.refY));
    time('back chunks', world(() => g.art.draw(ctx, view, 'back')));
    time('entities', world(() => { for (const en of g.enemies) en.draw(ctx); g.player.draw(ctx); for (const it of g.props) it.draw(ctx); }));
    time('water', world(() => g.art.drawWater(ctx, view, g.time, k)));
    time('front chunks', world(() => g.art.draw(ctx, view, 'front')));
    time('lights', world(() => g.art.drawLights(ctx, view, g.time)));
    time('fx', world(() => { g.fx.drawSolid(ctx); g.fx.drawGlow(ctx); }));
    time('front haze+vignette', () => g.backdrop.drawFront(ctx, play.w, play.h));
    time('hud', () => g.hud.draw(ctx, L));
    time('full render', () => g.render());
    return { canvas: g.canvas.width + 'x' + g.canvas.height, lights: g.art.lights.length, ...T };
  }, [+args.tx || 0]);
  console.log(JSON.stringify(r));
};
