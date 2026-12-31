// A staged moment from the boss fight: node tools/shot.js --url "?seed=7&play=1&depth=2" --script tools/scenarios/bossframe.js --out x.png
module.exports = async (page, { out, args }) => {
  const info = await page.evaluate((steps) => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.fade = 0; g.hud.toast = null;
    const p = g.player, b = g.boss; if (!b) return 'no boss';
    p.x = b.x - 330; p.facing = 1; p.invuln = 0; p.takeHit = () => false;
    g.stepN(steps);
    for (let i = 0; i < 3; i++) { g.input.inject('attack'); g.input.attackHeld = false; g.stepN(17); }
    g.stepN(6); g.render();
    return `boss ${b.state} hp ${b.hp}/${b.maxHp} dx ${(b.x - p.x) | 0}`;
  }, +args.steps || 260);
  console.log(info);
  await page.screenshot({ path: out });
};
