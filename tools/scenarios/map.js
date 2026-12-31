// Dump the whole tile map as an image: node tools/shot.js --url "?seed=7&play=1" --script tools/scenarios/map.js --out shots/map.png
const fs = require('fs');
module.exports = async (page, { out }) => {
  const data = await page.evaluate(() => {
    const g = window.__G, l = g.level, s = 5;
    let y0 = l.h, y1 = 0;
    for (let y = 0; y < l.h; y++) for (let x = 3; x < l.w - 3; x++) if (l.t[y * l.w + x] === 0) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    y0 = Math.max(0, y0 - 2); y1 = Math.min(l.h - 1, y1 + 4);
    // crop to rows that contain open tiles below the open sky band
    let top = y1; for (const sg of l.segments) top = Math.min(top, sg.y - 22);
    y0 = Math.max(y0, top);
    const c = document.createElement('canvas'); c.width = l.w * s; c.height = (y1 - y0 + 1) * s;
    const x = c.getContext('2d'); x.fillStyle = '#2a2140'; x.fillRect(0, 0, c.width, c.height);
    for (const r of l.rooms) { x.fillStyle = '#3d2c50'; x.fillRect(r.x0 * s, (r.y0 - y0) * s, (r.x1 - r.x0 + 1) * s, (r.y1 - r.y0 + 1) * s); }
    for (const w of l.water) { x.fillStyle = '#2a6f8f'; x.fillRect(w.x0 / 32 * s, (w.y / 32 - y0) * s, (w.x1 - w.x0) / 32 * s, 3 * s); }
    for (let ty = y0; ty <= y1; ty++) for (let tx = 0; tx < l.w; tx++) { const t = l.t[ty * l.w + tx]; if (t === 1) { x.fillStyle = l.mat[ty * l.w + tx] === 2 ? '#b0623e' : '#6b4030'; x.fillRect(tx * s, (ty - y0) * s, s, s); } else if (t === 2) { x.fillStyle = '#e0c080'; x.fillRect(tx * s, (ty - y0) * s, s, 2); } }
    for (const e of l.spawns) { x.fillStyle = e.type === 'hyena' ? '#f44' : e.type === 'drone' ? '#f8f' : '#fa0'; x.fillRect(e.x / 32 * s - 2, (e.y / 32 - y0) * s - 5, 4, 5); }
    for (const e of l.items) { x.fillStyle = e.type === 'chest' ? '#ff0' : '#8f8'; x.fillRect(e.x / 32 * s - 1.5, (e.y / 32 - y0) * s - 3, 3, 3); }
    x.fillStyle = '#0ff'; x.fillRect(l.start.x / 32 * s - 2, (l.start.y / 32 - y0) * s - 12, 4, 12);
    x.fillStyle = '#fff'; x.fillRect(l.exit.x / 32 * s - 2, (l.exit.y / 32 - y0) * s - 12, 4, 12);
    x.fillStyle = '#fff'; x.font = '9px monospace'; for (const sg of l.segments) x.fillText(sg.kind, sg.x0 * s + 2, 10);
    return c.toDataURL('image/png');
  });
  fs.writeFileSync(out, Buffer.from(data.split(',')[1], 'base64'));
};
