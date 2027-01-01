// The game goes out of sight and comes back: it pauses, its sound sleeps and wakes, and nothing throws.
module.exports = async (page, { out }) => {
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  const r = await page.evaluate(async () => {
    const g = window.__G, o = {}; g.manual = true; if (g.state === 'title') g.begin(); g.stepN(30);
    if (g.audio) { g.audio.unlock(); await new Promise((res) => setTimeout(res, 200)); }
    o.audio = g.audio && g.audio.ctx ? g.audio.ctx.state : 'none';
    Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((res) => setTimeout(res, 200));
    o.hidden = { menu: g.menus.kind, audio: g.audio && g.audio.ctx ? g.audio.ctx.state : 'none', slept: !!(g.audio && g.audio.slept) };
    Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((res) => setTimeout(res, 200));
    o.back = { menu: g.menus.kind, audio: g.audio && g.audio.ctx ? g.audio.ctx.state : 'none', slept: !!(g.audio && g.audio.slept) };
    return o;
  });
  console.log('VIS ' + JSON.stringify(r) + ' errors ' + errs.length);
};
