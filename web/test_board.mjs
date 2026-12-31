// Checks the leaderboard's database rules and the game's board client against a local Firestore emulator.
//
//   cd web && firebase emulators:exec --only firestore --project demo-ttt "node test_board.mjs"
//   (or, with an emulator already running on port 8787:  node web/test_board.mjs)
//
// It tries the writes the game makes (which must be accepted) and a list of writes it must never be able to
// make (which must be refused), then posts and reads the board back the way the game does.
import http from 'node:http';
import { Board, cleanName, nameOk, PROBE } from '../src/board.js';

const HOST = process.env.BOARD_HOST || 'http://127.0.0.1:8787', PROJECT = process.env.BOARD_PROJECT || 'demo-ttt';
const root = `projects/${PROJECT}/databases/(default)/documents`, docs = `${HOST}/v1/${root}`;
const num = (v) => ({ integerValue: String(v) });
let failed = 0;
const check = (what, ok, detail = '') => { if (!ok) failed++; console.log((ok ? 'ok    ' : 'FAIL  ') + what + (detail ? '  ' + detail : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function post(path, body) { const r = await fetch(docs + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, json: await r.json().catch(() => null) }; }
// one write, shaped as the game shapes it unless told otherwise
const write = (fields, o = {}) => post(':commit', { writes: [{ update: { name: `${root}/${o.coll || 'scores'}/${o.id !== undefined ? o.id : fields.name.stringValue}`, fields }, ...(o.noTime ? {} : { updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }) }] });
const good = (o = {}) => ({ name: { stringValue: 'TESTER' }, total: num(6000), s: { arrayValue: { values: [num(3000), num(2000), num(1000)] } }, reached: num(2), cycle: num(1), v: num(1), ...o });
const stages = (a, b, c) => ({ total: num(a + b + c), s: { arrayValue: { values: [num(a), num(b), num(c)] } } });

// start from an empty board (the emulator lets its owner do anything)
await fetch(`${HOST}/emulator/v1/${root}`, { method: 'DELETE' });

// ---- what the rules accept
check('a well-formed first score is accepted', (await write(good())).status === 200);
check('a better score for the same name replaces it', (await write(good({ ...stages(3000, 2500, 1000) }))).status === 200);
check('a one-letter name is accepted', (await write(good({ name: { stringValue: 'A' } }))).status === 200);
check('a name with a space inside is accepted', (await write(good({ name: { stringValue: 'TALL ONE 7' } }))).status === 200);
check('a cycle that ended in the first stage is accepted', (await write(good({ name: { stringValue: 'FIRST' }, ...stages(400, 0, 0), reached: num(0) }))).status === 200);

// ---- what they refuse
const refuse = async (what, fields, opts) => { const r = await write(fields, opts); check('refused: ' + what, r.status === 403, r.status === 403 ? '' : `(got ${r.status})`); };
await refuse('a lower score for a name that has a better one', good({ ...stages(3000, 2000, 0) }));
await refuse('the same score again', good({ ...stages(3000, 2500, 1000) }));
await refuse('a name in small letters', good({ name: { stringValue: 'tester' } }));
await refuse('a name of eleven characters', good({ name: { stringValue: 'ABCDEFGHIJK' } }));
await refuse('a name that starts with a space', good({ name: { stringValue: ' AB' } }));
await refuse('a name with two spaces together', good({ name: { stringValue: 'A  B' } }));
await refuse('a name that ends with a space', good({ name: { stringValue: 'AB ' } }));
await refuse('a name with other characters', good({ name: { stringValue: 'A<B>' } }), { id: 'AB' });
await refuse('an empty name', good({ name: { stringValue: '' } }), { id: 'X' });
await refuse('a name that is not text', good({ name: num(5) }), { id: '5' });
await refuse('a record filed under another name', good({ name: { stringValue: 'SOMEONE' } }), { id: 'OTHER' });
await refuse('a total that is not the sum of the stages', good({ name: { stringValue: 'NEW1' }, total: num(9999) }));
await refuse('a total of nothing', good({ name: { stringValue: 'NEW2' }, ...stages(0, 0, 0) }));
await refuse('a total beyond what a cycle can come to', good({ name: { stringValue: 'NEW3' }, ...stages(9000000, 0, 0), reached: num(0) }));
await refuse('a negative stage', good({ name: { stringValue: 'NEW4' }, total: num(1000), s: { arrayValue: { values: [num(2000), num(-1000), num(0)] } } }));
await refuse('stages so large that their sum wraps round to the total', good({ name: { stringValue: 'NEW4B' }, total: num(6000), s: { arrayValue: { values: [num('9223372036854775807'), num('9223372036854775807'), num(6002)] } }, reached: num(3) }));
await refuse('a stage larger than the total', good({ name: { stringValue: 'NEW4C' }, total: num(6000), s: { arrayValue: { values: [num(7000), num(0), num(0)] } }, reached: num(0) }));
await refuse('a gate taken with less than its bonus', good({ name: { stringValue: 'NEW4D' }, ...stages(500, 300, 0), reached: num(1) }));
await refuse('the boss felled for less than it is worth', good({ name: { stringValue: 'NEW4E' }, ...stages(3000, 3000, 3000), reached: num(3) }));
await refuse('two stages instead of three', good({ name: { stringValue: 'NEW5' }, total: num(5000), s: { arrayValue: { values: [num(3000), num(2000)] } } }));
await refuse('points in a stage that was never reached', good({ name: { stringValue: 'NEW6' }, reached: num(0) }));
await refuse('a fourth stage finished', good({ name: { stringValue: 'NEW7' }, reached: num(4) }));
await refuse('cycle nought', good({ name: { stringValue: 'NEW8' }, cycle: num(0) }));
await refuse('a score with decimals', good({ name: { stringValue: 'NEW9' }, total: { doubleValue: 6000.5 } }));
await refuse('an extra field', good({ name: { stringValue: 'NEW10' }, admin: { booleanValue: true } }));
await refuse('a missing field', (() => { const f = good({ name: { stringValue: 'NEW11' } }); delete f.v; return f; })());
await refuse('a time supplied by the sender', good({ name: { stringValue: 'NEW12' }, at: { timestampValue: '2030-01-01T00:00:00Z' } }), { noTime: true });
await refuse('no time at all', good({ name: { stringValue: 'NEW13' } }), { noTime: true });
await refuse('a write anywhere else in the database', good({ name: { stringValue: 'NEW14' } }), { coll: 'other' });
{ // the one row anyone may remove: the one kept for checking a board end to end
  const up = await write(good({ name: { stringValue: PROBE }, ...stages(1, 0, 0), reached: num(0) }));
  const gone = await post(':commit', { writes: [{ delete: `${root}/scores/${PROBE}` }] });
  const after = await fetch(`${docs}/scores/${encodeURIComponent(PROBE)}`);
  check('the checking row can be written and removed again', up.status === 200 && gone.status === 200 && after.status === 404, `(${up.status}, ${gone.status}, ${after.status})`);
}
{ // removing what is stored, and reading elsewhere
  const del = await post(':commit', { writes: [{ delete: `${root}/scores/TESTER` }] });
  check('refused: deleting a stored score', del.status === 403, `(got ${del.status})`);
  const other = await fetch(`${docs}/other/x`); check('refused: reading anything but the board', other.status === 403, `(got ${other.status})`);
  const kept = await (await fetch(`${docs}/scores/TESTER`)).json();
  check('after all that, the stored score is the best one sent', kept.fields && kept.fields.total.integerValue === '6500', kept.fields ? kept.fields.total.integerValue : 'missing');
  const n = await post(':runAggregationQuery', { structuredAggregationQuery: { structuredQuery: { from: [{ collectionId: 'scores' }] }, aggregations: [{ alias: 'n', count: {} }] } });
  check('none of the refused writes left a record', n.json && n.json[0].result.aggregateFields.n.integerValue === '4', n.json ? n.json[0].result.aggregateFields.n.integerValue : '');
}

// ---- the game's own client
check('names are cleaned as typed', cleanName('  dave 7!') === 'DAVE 7' && cleanName('a   b') === 'A B' && nameOk('DAVE 7') && !nameOk('DAVE ') && !nameOk('') && !nameOk('A  B') && !nameOk('ABCDEFGHIJK') && !nameOk(PROBE));
const b = new Board({ project: PROJECT, host: HOST });
await b.post({ name: 'DAVE', total: 9000, s: [4000, 5000, 0], reached: 1, cycle: 1 });
check('the client posts a first score', b.sent === 'sent' && b.queue.length === 0 && b.best === 9000, `(sent: ${b.sent})`);
check('... and learns its place', b.rank === 1 && b.count === 5, `(rank ${b.rank} of ${b.count})`);
await b.post({ name: 'DAVE', total: 2500, s: [2500, 0, 0], reached: 0, cycle: 1 });
check('a lower score leaves the name\'s best in place', b.sent === 'kept' && b.best === 9000 && b.rank === 1 && b.queue.length === 0, `(sent: ${b.sent}, best ${b.best}, rank ${b.rank})`);
await b.post({ name: 'SAM', total: 15250, s: [5000, 5250, 5000], reached: 3, cycle: 1 });
await b.post({ name: 'DAVE', total: 9100, s: [4000, 5100, 0], reached: 1, cycle: 2 });
check('a better score takes its place', b.sent === 'sent' && b.best === 9100 && b.rank === 2 && b.count === 6, `(sent: ${b.sent}, best ${b.best}, rank ${b.rank} of ${b.count})`);
// the board read straight after a score is offered waits for it, and holds it
{ const f = new Board({ project: PROJECT, host: HOST }); await f.refresh('', true); const p = f.post({ name: 'FRESH', total: 1234, s: [1234, 0, 0], reached: 0, cycle: 1 }); await f.refresh('FRESH'); await p;
  check('a board read while a score is on its way holds that score', f.status === 'ready' && f.rows.some((r) => r.name === 'FRESH' && r.total === 1234), JSON.stringify((f.rows || []).map((r) => r.name)));
  await post(':commit', { writes: [{ delete: `${root}/scores/FRESH` }] }); }
await b.refresh('DAVE', true);
const top = (b.rows || []).map((r) => `${r.name} ${r.total}`);
check('the board reads back best first, one row a name', b.status === 'ready' && top[0] === 'SAM 15250' && top[1] === 'DAVE 9100' && top.length === 7 && new Set(b.rows.map((r) => r.name)).size === 7, JSON.stringify(top));
const row = b.rows.find((r) => r.name === 'SAM'); check('a row carries its stages and how far it got', row && row.s.join(',') === '5000,5250,5000' && row.reached === 3 && row.cycle === 1);
// two scores offered at once for one name: only the better is kept, and neither is lost on the way
const p1 = b.post({ name: 'RACE', total: 1000, s: [1000, 0, 0], reached: 0, cycle: 1 }), p2 = b.post({ name: 'RACE', total: 3000, s: [3000, 0, 0], reached: 0, cycle: 1 });
await p1; await p2; await sleep(300); await b.flush();
const race = (await b.held('RACE')).row; check('two scores offered together end as the better one', race && race.total === 3000 && b.queue.length === 0, race ? String(race.total) : 'missing');
// what is reported is about the name offered last, not about another name that was still waiting
{ const w = new Board({ project: PROJECT, host: 'http://127.0.0.1:9' });
  await w.post({ name: 'SAM', total: 100, s: [100, 0, 0], reached: 0, cycle: 1 }); await w.post({ name: 'NEWCOMER', total: 700, s: [700, 0, 0], reached: 0, cycle: 1 });
  w.cfg.host = HOST; await w.post({ name: 'NEWCOMER', total: 800, s: [800, 0, 0], reached: 0, cycle: 1 });
  check('what is reported is about the name offered last', w.who === 'NEWCOMER' && w.sent === 'sent' && w.best === 800 && w.queue.length === 0, `(who ${w.who}, sent ${w.sent}, best ${w.best}, queue ${w.queue.length})`); }
// a score the rules refuse is dropped, not retried for ever
await b.post({ name: 'SAM', total: 5000000, s: [5000000, 0, 0], reached: 0, cycle: 1 });
check('a score the board will never take is let go', b.sent === 'refused' && b.queue.length === 0, `(sent: ${b.sent})`);
// a board longer than the rows read: the player's own row and place are still found
for (let i = 0; i < 55; i++) await write(good({ name: { stringValue: 'P' + i }, ...stages(20000 + i, 0, 0), reached: num(0) }));
await write(good({ name: { stringValue: 'LOW' }, ...stages(150, 0, 0), reached: num(0) }));
await b.refresh('LOW', true);
check('a long board is read as its top rows', b.rows.length === 50 && b.rows[0].name === 'P54' && b.count === 65, `(rows ${b.rows.length}, first ${b.rows[0].name}, count ${b.count})`);
check('... and the player\'s own row below them is found with its place', b.own && b.own.name === 'LOW' && b.own.rank === 65, JSON.stringify(b.own));
// with the board out of reach, a score waits
const off = new Board({ project: PROJECT, host: 'http://127.0.0.1:9' });
await off.post({ name: 'DAVE', total: 100, s: [100, 0, 0], reached: 0, cycle: 1 });
check('with no connection a score waits', off.sent === 'waiting' && off.queue.length === 1, `(sent: ${off.sent})`);
await off.refresh('DAVE', true); check('with no connection the board says so', off.status === 'error');
// ... and goes out when the board can be reached again
off.cfg.host = HOST; await off.flush();
check('a waiting score goes out once the board is back', off.queue.length === 0 && off.sent === 'kept' && off.best === 9100, `(sent: ${off.sent}, queue ${off.queue.length})`);
// a board that says no to everything (not set up yet, or its rules not published), and one with no database at all:
// neither is a verdict on the score, so it is kept for later rather than thrown away
for (const [what, status, body] of [['a board whose rules are not published yet', 403, { error: { code: 403, status: 'PERMISSION_DENIED' } }], ['a project with no database yet', 404, { error: { code: 404, status: 'NOT_FOUND' } }], ['a database of the wrong kind', 400, { error: { code: 400, status: 'FAILED_PRECONDITION' } }], ['a board whose daily allowance is spent', 429, { error: { code: 429, status: 'RESOURCE_EXHAUSTED' } }]]) {
  const srv = http.createServer((req, res) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const shut = new Board({ project: PROJECT, host: 'http://127.0.0.1:' + srv.address().port });
  await shut.post({ name: 'DAVE', total: 7000, s: [7000, 0, 0], reached: 0, cycle: 1 });
  check(`${what} keeps the score waiting`, shut.sent === 'waiting' && shut.queue.length === 1, `(sent: ${shut.sent}, queue ${shut.queue.length})`);
  await shut.refresh('DAVE', true); check('... and its board shows as unreachable', shut.status === 'error');
  srv.close();
}

console.log(failed ? `\nBOARD TEST FAIL (${failed})` : '\nBOARD TEST PASS'); process.exit(failed ? 1 : 0);
