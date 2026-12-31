// Checks a real leaderboard database end to end, and leaves nothing behind.
//
//   node web/check_board.mjs <firebase-project-id>
//
// It reads the board, makes sure the rules in force are the ones in firestore.rules (and not an open "test mode"
// database, or one still locked), then writes, reads back, tries to lower and finally removes one row, under the
// name the rules keep for this purpose. It uses the game's own board code for the write and the read.
// (web/test_board.mjs is for the local emulator only: it fills a board with rows that the rules never let go.)
import { Board, PROBE } from '../src/board.js';

const project = process.argv[2];
if (!project) { console.error('usage: node web/check_board.mjs <firebase-project-id>'); process.exit(2); }
const host = process.env.BOARD_HOST || 'https://firestore.googleapis.com', root = `projects/${project}/databases/(default)/documents`, docs = `${host}/v1/${root}`;
const num = (v) => ({ integerValue: String(v) });
let failed = 0;
const check = (what, ok, detail = '') => { if (!ok) failed++; console.log((ok ? 'ok    ' : 'FAIL  ') + what + (detail ? '  ' + detail : '')); };
const call = async (path, body, method) => { try { const r = await fetch(docs + path, { method: method || (body ? 'POST' : 'GET'), headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json().catch(() => null) }; } catch (e) { return { status: 0, json: null }; } };
const row = (total, o = {}) => ({ writes: [{ update: { name: `${root}/scores/${o.name || PROBE}`, fields: { name: { stringValue: o.name || PROBE }, total: num(o.claim || total), s: { arrayValue: { values: [num(total), num(0), num(0)] } }, reached: num(0), cycle: num(1), v: num(1) } }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }] });
const here = encodeURIComponent(PROBE), remove = () => call(':commit', { writes: [{ delete: `${root}/scores/${PROBE}` }] });

const first = await call(':runQuery', { structuredQuery: { from: [{ collectionId: 'scores' }], orderBy: [{ field: { fieldPath: 'total' }, direction: 'DESCENDING' }], limit: 3 } });
check('the board can be read without an account', first.status === 200, `(status ${first.status}${first.status === 403 ? ': the rules are not published, or the project or its database does not exist' : first.status === 0 ? ': the service could not be reached' : ''})`);
if (first.status !== 200) { console.log('\nBOARD CHECK FAIL: nothing further was tried'); process.exit(1); }
check('nothing but the board is open', (await call('/elsewhere/x')).status === 403);
await remove(); // (in case an earlier check was cut short)
check('a score that does not add up is refused', (await call(':commit', row(1, { claim: 5 }))).status === 403);
const b = new Board({ project, host });
await b.post({ name: PROBE, total: 1, s: [1, 0, 0], reached: 0, cycle: 1 });
check('the game\'s own code posts a score', b.sent === 'sent' && b.queue.length === 0, `(sent: ${b.sent})`);
check('... and is told its place', b.rank >= 1 && b.count >= 1, `(place ${b.rank} of ${b.count})`);
const got = await call('/scores/' + here);
check('the score is stored, with the server\'s own time', got.status === 200 && got.json.fields.total.integerValue === '1' && !!got.json.fields.at.timestampValue, got.status === 200 ? got.json.fields.at.timestampValue : `(status ${got.status})`);
check('the same score again is refused', (await call(':commit', row(1))).status === 403);
await b.post({ name: PROBE, total: 2, s: [2, 0, 0], reached: 0, cycle: 1 });
check('a better score replaces it', b.sent === 'sent' && b.best === 2, `(sent: ${b.sent})`);
await b.post({ name: PROBE, total: 1, s: [1, 0, 0], reached: 0, cycle: 1 });
check('a lower one leaves it in place', b.sent === 'kept' && b.best === 2, `(sent: ${b.sent}, best ${b.best})`);
await b.refresh('', true);
check('the game\'s own code reads the board', b.status === 'ready' && Array.isArray(b.rows), `(${(b.rows || []).length} rows shown, ${b.count} stored; the checking row is never shown)`);
check('a player\'s row cannot be removed', (await call(':commit', { writes: [{ delete: `${root}/scores/NOBODY` }] })).status === 403);
const gone = await remove();
check('the checking row is removed again', gone.status === 200 && (await call('/scores/' + here)).status === 404, `(status ${gone.status})`);

console.log(failed ? `\nBOARD CHECK FAIL (${failed})` : '\nBOARD CHECK PASS: the board at project ' + project + ' works, and holds nothing from this check');
process.exit(failed ? 1 : 0);
