// The stop between districts asks before it lets you go: pictures of the question, and how it answers each kind of input.
module.exports = async (page, { out }) => {
  const shot = async (tag) => { await page.evaluate(() => window.__G.render()); await page.screenshot({ path: out.replace(/\.png$/, `_${tag}.png`) }); };
  await page.evaluate(() => {
    const g = window.__G; g.manual = true; g.meta.tech = { sweep: 1 }; if (g.state === 'title') g.begin(); g.stepN(40); g.hud.toast = null; g.level.signs = null;
    const p = g.player; g.enemies.length = 0; g.run.cowries = 150; g.run.score = 6420; p.x = g.level.exit.x; p.y = g.level.exit.y; p.vx = 0; p.vy = 0; g.stepN(420); g.render();
    g.menus.data.tab = 'school'; g.menus.data.focus = null; g.stepN(4); g.render();
    const m = g.menus; m.items[m.items.length - 1].fn(); g.stepN(2); g.render();
  });
  await shot('ask');
  const log = await page.evaluate(() => {
    const g = window.__G, m = g.menus, inp = g.input, o = {}; const draw = () => g.render();
    o.asked = !!m.data.confirm; o.items = m.items.length; o.sel = m.sel;
    // an answer pressed at once (the second half of a double press) is ignored
    inp.edges.confirm = true; g.stepN(1); o.tooSoon = g.state;
    // Esc takes the question back
    g.stepN(60); inp.edges.pause = true; g.stepN(1); draw(); o.afterEsc = { confirm: !!m.data.confirm, state: g.state, items: m.items.length, selIsMainButton: m.sel === m.items.length - 1 };
    // asked again; a tap outside the panel takes it back
    m.items[m.items.length - 1].fn(); g.stepN(30); draw(); g.pointerDown(6, 6); draw(); o.afterTapOutside = { confirm: !!m.data.confirm, state: g.state };
    // asked again; a tap on the panel itself does nothing; NOT YET takes it back
    m.items[m.items.length - 1].fn(); g.stepN(30); draw(); g.pointerDown(g.L.w / 2, g.L.h / 2 - 20 * m.u); draw(); o.afterTapPanel = { confirm: !!m.data.confirm };
    m.items[0].fn(); draw(); o.afterNotYet = { confirm: !!m.data.confirm, state: g.state };
    // asked again; left then right moves between the two answers; Enter on WALK ON leaves
    m.items[m.items.length - 1].fn(); g.stepN(60); draw(); const d0 = g.run.depth;
    inp.down.add('left'); g.stepN(2); inp.down.clear(); g.stepN(2); draw(); o.selAfterLeft = m.sel; inp.down.add('right'); g.stepN(2); inp.down.clear(); g.stepN(2); draw(); o.selAfterRight = m.sel;
    inp.edges.confirm = true; g.stepN(1); g.stepN(30); o.afterYes = { state: g.state, depth: d0 + ' -> ' + g.run.depth, menu: m.kind };
    return o;
  });
  console.log('CONFIRM ' + JSON.stringify(log));
};
