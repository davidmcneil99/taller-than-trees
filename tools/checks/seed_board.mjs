// Fills the LOCAL emulator's board with a believable set of scores, through the same door the game uses.
// Never point it at the real board: the rules there never let a row go.
//   node tools/checks/seed_board.mjs [--few | --none]       (an emulator must be running on port 8787: see web/test_board.mjs)
const HOST = 'http://127.0.0.1:8787', PROJECT = 'demo-ttt', root = `projects/${PROJECT}/databases/(default)/documents`;
const num = (v) => ({ integerValue: String(v) });
await fetch(`${HOST}/emulator/v1/${root}`, { method: 'DELETE' });
const few = process.argv.includes('--few'), none = process.argv.includes('--none');
let rows = [
  ['AMARA', [6240, 7110, 5980], 3, 1], ['KWAME', [5870, 6420, 5310], 3, 1], ['ZURI', [7020, 8150, 2140], 2, 2], ['MOSI', [5410, 6030, 4870], 3, 1],
  ['NALA 7', [4980, 5760, 1620], 2, 1], ['JABARI', [5230, 5890, 640], 2, 1], ['IMANI', [4610, 5120, 0], 1, 1], ['SEFU', [4150, 2380, 0], 1, 1],
  ['TAU', [3920, 1410, 0], 1, 1], ['OLU', [3640, 0, 0], 0, 1], ['BISA', [2870, 0, 0], 0, 1], ['TENDAI', [3100, 2950, 0], 1, 1],
  ['KOFI', [2210, 0, 0], 0, 1], ['DEKA', [1530, 0, 0], 0, 1], ['RAFIKI', [980, 0, 0], 0, 1], ['ADA', [5020, 5510, 4630], 3, 1], ['CHIDI', [4470, 4980, 310], 2, 1],
  ['EFUA', [3380, 610, 0], 1, 1], ['FOLA', [2640, 0, 0], 0, 1], ['GAMBA', [4830, 5340, 4610], 3, 3], ['HASANI', [1870, 0, 0], 0, 1], ['IFE', [4020, 3660, 0], 1, 1],
  ['JELANI', [3590, 2240, 0], 1, 1], ['KATO', [1240, 0, 0], 0, 1], ['LULU', [640, 0, 0], 0, 1], ['MAKENA', [5610, 6240, 3980], 2, 1], ['NIA', [2980, 1120, 0], 1, 1],
];
if (few) rows = rows.slice(0, 4); if (none) rows = [];
let ok = 0;
for (const [name, s, reached, cycle] of rows) {
  const r = await fetch(`${HOST}/v1/${root}:commit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [{ update: { name: `${root}/scores/${name}`, fields: { name: { stringValue: name }, total: num(s[0] + s[1] + s[2]), s: { arrayValue: { values: s.map(num) } }, reached: num(reached), cycle: num(cycle), v: num(1) } }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }] }) });
  if (r.status === 200) ok++;
}
console.log('seeded', ok, 'of', rows.length);
