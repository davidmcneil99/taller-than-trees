// The shared leaderboard: the best cycle score of everyone who plays the same copy of the game.
//
// GitHub Pages can only hand out files, so the scores live in a small database beside it: Cloud Firestore, spoken
// to here over its plain web interface (no library). There are no accounts. A player types a name once, and the
// board keeps one record for each name: that name's best cycle. A finished cycle is offered to the board, which
// takes it if the name is new or the score beats the one it holds. The database's own rules (web/firestore.rules)
// are the gatekeeper: a well-formed first score or a better one is accepted, everything else is refused.
//
// Where no board is set up (the artifact, the phone app, a copy opened from disk) `on` is false and the game
// keeps only the player's own best cycles. A score that could not be sent, for want of a connection, waits in
// local storage and goes out the next time the game is opened or the board is looked at.
const KEEP = 'taller-than-trees.board.v2';
const VERSION = 1; // of the scoring rules: raised if they change, so old and new scores can be told apart
const TOP = 50;    // how many rows the board reads
// A name no player can take. The rules let anyone remove the row under it, so that a board can be checked end to
// end (web/check_board.mjs) without leaving anything behind; the game never shows that row.
export const PROBE = 'ZZ PROBE';

const num = (v) => ({ integerValue: String(Math.max(0, Math.round(v) || 0)) });
const readNum = (f) => (f ? +(f.integerValue !== undefined ? f.integerValue : f.doubleValue !== undefined ? f.doubleValue : 0) || 0 : 0);
const rowOf = (f) => ({ name: (f.name && f.name.stringValue) || '', total: readNum(f.total), s: ((f.s && f.s.arrayValue && f.s.arrayValue.values) || []).map(readNum), reached: readNum(f.reached), cycle: readNum(f.cycle) || 1 });

// names are capitals and digits, in words set apart by single spaces, ten characters at most (the rules check the same)
export function cleanName(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/ +/g, ' ').trimStart().slice(0, 10); }
export function nameOk(s) { return typeof s === 'string' && s.length <= 10 && /^[A-Z0-9]+( [A-Z0-9]+)*$/.test(s) && s !== PROBE; }

export class Board {
  constructor(cfg) {
    this.cfg = cfg && cfg.project ? { host: 'https://firestore.googleapis.com', ...cfg } : null;
    this.rows = null;      // [{ name, total, s: [a, b, c], reached, cycle }], best first
    this.count = 0;        // how many names the board holds
    this.own = null;       // the player's own row and place when it lies below the rows read: { ...row, rank }
    this.status = 'idle';  // idle | loading | ready | error
    // What became of the last score offered, and under which name (`who`): none | sending | sent (it is the name's
    // best now) | kept (the board already holds a better one for the name) | waiting (it could not be sent, and is
    // kept for later) | refused
    this.who = ''; this.sent = 'none';
    this.rank = 0;         // the place of that name's best on the board (1 = first), once known
    this.best = 0;         // that name's best as the board holds it, once known
    this.dirty = false;    // something has been offered since the board was last read
    this.queue = [];
    // this copy has no shared board, but is one of those that could say where there is one: the phone app, the artifact
    this.elsewhere = !this.cfg && typeof window !== 'undefined' && (!!window.Shell || (typeof document !== 'undefined' && !!document.getElementById('share')));
    try { const raw = localStorage.getItem(KEEP); if (raw) { const k = JSON.parse(raw); if (Array.isArray(k.queue)) this.queue = k.queue.slice(0, 8); if (Array.isArray(k.rows)) { this.rows = k.rows; this.count = k.count || 0; } } } catch (e) { /* no storage: nothing waits */ }
    if (this.on && this.queue.length) this.flush();
  }
  get on() { return !!this.cfg; }
  save() { try { localStorage.setItem(KEEP, JSON.stringify({ queue: this.queue, rows: (this.rows || []).slice(0, TOP), count: this.count })); } catch (e) { /* ignore */ } }
  root() { return `projects/${this.cfg.project}/databases/${this.cfg.database || '(default)'}/documents`; }
  async call(path, body, method) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, timer = ctl ? setTimeout(() => ctl.abort(), 9000) : 0;
    try {
      const r = await fetch(`${this.cfg.host}/v1/${this.root()}${path}`, { method: method || (body ? 'POST' : 'GET'), headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, signal: ctl ? ctl.signal : undefined, cache: 'no-store' });
      return { ok: r.ok, status: r.status, json: await r.json().catch(() => null) };
    } catch (e) { return { ok: false, status: 0, json: null }; } finally { if (timer) clearTimeout(timer); }
  }
  async tally(where) {
    const q = { from: [{ collectionId: 'scores' }] }; if (where) q.where = where;
    const c = await this.call(':runAggregationQuery', { structuredAggregationQuery: { structuredQuery: q, aggregations: [{ alias: 'n', count: {} }] } });
    return c.ok && Array.isArray(c.json) && c.json[0] && c.json[0].result ? readNum(c.json[0].result.aggregateFields.n) : -1;
  }
  // the record the board holds under a name: { ok: the board answered, row: the record, or null if there is none }
  async held(name) { const r = await this.call('/scores/' + encodeURIComponent(name)); return { ok: r.ok || r.status === 404, row: r.ok && r.json && r.json.fields ? rowOf(r.json.fields) : null }; }
  // where a score stands among the names: how many hold a better one, plus one (and how many names there are)
  async place(total) {
    const [above, all] = await Promise.all([this.tally({ fieldFilter: { field: { fieldPath: 'total' }, op: 'GREATER_THAN', value: num(total) } }), this.tally()]);
    if (all >= 0) this.count = all;
    return above >= 0 ? above + 1 : 0;
  }

  // ---- offering a finished cycle: { name, total, s: [a, b, c], reached, cycle }
  post(entry) {
    if (!this.on) return Promise.resolve();
    // of several waiting under one name only the best needs to go; the name offered last goes first
    const i = this.queue.findIndex((q) => q.name === entry.name), was = i >= 0 ? this.queue.splice(i, 1)[0] : null;
    this.queue.unshift(was && was.total > entry.total ? was : entry);
    if (this.queue.length > 8) this.queue.pop();
    this.who = entry.name; this.sent = 'sending'; this.rank = 0; this.best = 0; this.dirty = true; this.save();
    return this.flush();
  }
  // Sends what is waiting. One run at a time: a call made while one is going joins it.
  flush() {
    if (!this.on) return Promise.resolve();
    if (!this.flushing) this.flushing = this.send().catch(() => {}).then(() => { this.flushing = null; });
    return this.flushing;
  }
  async send() {
    let shown = 0;
    while (this.queue.length) {
      const q = this.queue[0], mine = q.name === this.who; // (only the name offered last is reported on)
      const say = (sent, best) => { if (!mine) return; this.sent = sent; if (best) this.best = shown = best; };
      const res = await this.call(':commit', { writes: [{
        update: { name: `${this.root()}/scores/${q.name}`, fields: { name: { stringValue: q.name }, total: num(q.total), s: { arrayValue: { values: q.s.map(num) } }, reached: num(q.reached), cycle: num(q.cycle), v: num(VERSION) } },
        updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }],
      }] });
      // (a better score for the same name may have taken this one's place in the queue while it was on its way:
      // then only the reply is noted, and the loop goes round again for the better one)
      const drop = () => { if (this.queue[0] === q) this.queue.shift(); this.save(); };
      if (res.ok) { drop(); say('sent', q.total); continue; }
      if (res.status === 403) {
        // The rules said no. Most often the board already holds as good a score under this name; otherwise the
        // score is one it will never take. But a board that is closed altogether (not set up yet, its rules not
        // published) says no in the same way: what it holds under the name tells the two apart.
        const cur = await this.held(q.name);
        if (!cur.ok) { say('waiting'); break; }
        drop();
        if (cur.row && cur.row.total >= q.total) say('kept', cur.row.total); else say('refused');
        continue;
      }
      // a request the service cannot read will never be read: let it go. Anything else (no connection, no database
      // yet, a database of the wrong kind, the service busy or its daily allowance spent) is not a verdict: it waits.
      if (res.status === 400 && res.json && res.json.error && res.json.error.status === 'INVALID_ARGUMENT') { drop(); say('refused'); continue; }
      say('waiting'); break;
    }
    if (this.sent === 'sending' && this.queue.some((q) => q.name === this.who)) this.sent = 'waiting'; // (held up behind another)
    if (shown) { const r = await this.place(shown); if (this.best === shown) this.rank = r; }
  }

  // ---- reading the board (name: the player's own, to find their row if it lies below the ones read)
  async refresh(name, force) {
    if (!this.on || this.status === 'loading') return;
    if (!force && !this.dirty && this.status === 'ready' && Date.now() - (this.readAt || 0) < 30000) return;
    this.status = 'loading';
    try {
      await this.flush(); // what is on its way goes first, so that the board read after it holds it
      this.dirty = false;
      const res = await this.call(':runQuery', { structuredQuery: { from: [{ collectionId: 'scores' }], orderBy: [{ field: { fieldPath: 'total' }, direction: 'DESCENDING' }], limit: TOP } });
      if (!res.ok || !Array.isArray(res.json)) { this.status = 'error'; return; }
      const rows = [];
      for (const it of res.json) { const f = it.document && it.document.fields; if (!f) continue; const row = rowOf(f); if (nameOk(row.name)) rows.push(row); }
      this.rows = rows; this.own = null;
      const all = await this.tally(); this.count = all >= 0 ? all : rows.length;
      if (name && this.count > rows.length && !rows.some((r) => r.name === name)) { const cur = (await this.held(name)).row; if (cur) { const rank = await this.place(cur.total); if (rank) this.own = { ...cur, rank }; } }
      this.status = 'ready'; this.readAt = Date.now(); this.save();
    } catch (e) { this.status = 'error'; }
  }
}

// Which board, if any, this copy of the game uses. The website's builder writes window.TTT_BOARD into the page
// (from "board" in web/site.json: the id of the Firebase project that holds the scores);
// on a developer's own machine ?boardproject= and ?boardhost= point the game at a local stand-in instead.
export function boardConfig(params) {
  try {
    if (params && params.get('boardproject') && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return { project: params.get('boardproject'), host: params.get('boardhost') || 'http://127.0.0.1:8787' };
    const c = typeof window !== 'undefined' && window.TTT_BOARD; return c && c.project ? c : null;
  } catch (e) { return null; }
}
