// Real-time (not stepped) soak: lets the adaptive quality logic run and reports errors.
module.exports = async (page, { out }) => {
  await page.keyboard.press('Enter'); await page.waitForTimeout(600);
  await page.keyboard.down('KeyD');
  for (let i = 0; i < 16; i++) { await page.waitForTimeout(700); await page.keyboard.press('KeyJ'); if (i % 4 === 3) await page.keyboard.press('Space'); }
  await page.keyboard.up('KeyD');
  const r = await page.evaluate(() => { const g = window.__G; return { state: g.state, menu: g.menus.kind, quality: g.quality, dpr: g.L.dpr, errors: g.errors || 0, x: g.player.x | 0, hp: g.player.hp | 0, canvas: g.canvas.width + 'x' + g.canvas.height, tier: g.s3d.tier, calls: g.s3d.renderer.info.render.calls, audio: !!g.audio, ctxState: g.audio && g.audio.ctx && g.audio.ctx.state }; });
  console.log(JSON.stringify(r));
  await page.screenshot({ path: out });
};
