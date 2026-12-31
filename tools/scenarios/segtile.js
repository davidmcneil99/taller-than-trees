// Print the tile column of the first segment of each kind (for pointing other tools at a scene).
module.exports = async (page) => { const r = await page.evaluate(() => { const g = window.__G; const o = {}; for (const s of g.level.segments) if (!(s.kind in o)) o[s.kind] = [s.x0, s.x1]; return o; }); console.log(JSON.stringify(r)); };
