// Capture consecutive 60 fps frames of a quiet scene and report frame-to-frame change.
const { execFileSync } = require('child_process');
module.exports = async (page, { args }) => {
  const dir = require('path').join(require('os').tmpdir(), 'taller-than-trees-flicker');
  require('fs').mkdirSync(dir, { recursive: true });
  await page.evaluate(([tx, settle]) => { const g = window.__G; g.manual = true; g.state = 'play'; g.menus.close(); g.fade = 0; g.hud.toast = null; g.enemies.length = 0; const p = g.player, lvl = g.level; p.x = tx * 32 + 16; let ty = 0; while (lvl.get(tx, ty) !== 1) ty++; p.y = ty * 32; g.cam.x = p.x; g.cam.y = p.y - g.camLift; g.stepN(settle); g.render(); }, [+args.tx || 24, +args.settle || 120]);
  const vals = [];
  for (let i = 0; i < 40; i++) {
    await page.evaluate(() => { const g = window.__G; g.stepN(2); g.render(); });
    await page.screenshot({ path: `${dir}/f${i}.png` });
    if (i > 0) { let out = ''; try { out = execFileSync('compare', ['-metric', 'MAE', `${dir}/f${i - 1}.png`, `${dir}/f${i}.png`, 'null:'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString(); } catch (e) { out = (e.stderr || '').toString(); } const m = /\(([\d.e-]+)\)/.exec(out); vals.push(m ? +m[1] : -1); }
  }
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length, max = Math.max(...vals), min = Math.min(...vals);
  console.log(`tile ${args.tx}: frame-to-frame mean abs diff (0..1): mean ${mean.toFixed(5)} min ${min.toFixed(5)} max ${max.toFixed(5)} ratio max/mean ${(max / mean).toFixed(2)}`);
};
