// The rules of a cycle's score, played through with the game's own functions.
module.exports = async (page, { out }) => {
  const log = await page.evaluate(async () => {
    const g = window.__G, o = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    g.manual = true; g.meta.name = ''; g.meta.mine = []; g.meta.bestScore = 0; g.begin(); g.stepN(30);
    const exit = () => { const p = g.player; g.enemies.length = 0; p.x = g.level.exit.x; p.y = g.level.exit.y; p.vx = 0; p.vy = 0; let n = 0; while (g.state === 'play' && n++ < 200) g.stepN(1); };
    const rest = () => { let n = 0; while (g.state !== 'rest' && n++ < 600) g.stepN(1); };
    const die = () => { const p = g.player; p.invuln = 0; p.hp = 1; p.takeHit(50, 1, {}); g.stepN(5); };
    // 1. the first gate banks the stage and adds the gate's bonus
    g.addScore(1234); o.before = { score: g.run.score, stage: g.run.stagePts };
    exit(); o.gate1 = { state: g.state, banked: JSON.stringify(g.run.banked), score: g.run.score, stage: g.run.stagePts, plate: g.hud.banked && g.hud.banked.name };
    rest(); o.rest = g.state;
    // 2. a fall in the second stage keeps half of what that stage had earned
    g.leaveRest(); g.stepN(30); g.addScore(801); die();
    o.fell = { state: g.state, result: JSON.stringify(g.run.result), best: g.meta.bestScore, mine: g.meta.mine.length, scoreShown: g.run.score };
    g.addScore(500); o.noScoreAfterTheEnd = g.run.score === g.run.result.total;
    // 3. rising again starts from nothing
    g.stepN(260); g.restart(false); g.stepN(20); o.again = { score: g.run.score, banked: g.run.banked.length, depth: g.run.depth };
    // 4. a whole cycle: two gates and the boss
    g.addScore(3000); exit(); rest(); g.leaveRest(); g.stepN(20);
    g.addScore(4000); exit(); rest(); g.leaveRest(); g.stepN(40);
    const b = g.boss; g.addScore(500); b.hp = 1; g.damageEnemy(b, { dmg: 50, kx: 10, ky: 0, stop: 0.01, shake: 0.1, tag: 'heavy' }, 1, b.x, b.cy, false); g.stepN(400);
    const r = g.run.result; o.dbg = { state: g.state, depth: g.run.depth, biome: g.level.biome, banked: JSON.stringify(g.run.banked), result: JSON.stringify(r), bossDead: b ? b.dead : 'none' }; if (!r || !r.stages[2]) return o; o.won = { state: g.state, stages: r.stages.map((s) => (s ? s.k + ':' + s.pts : '-')).join(' '), total: r.total, sum: r.stages.reduce((a, s) => a + (s ? s.pts : 0), 0), reached: r.reached, won: r.won, cycle: r.cycle, bossAtLeast: r.stages[2].pts >= 500 + 2500 + 2000 };
    // 5. walking on deeper is a new cycle
    g.stepN(500); g.restart(true); o.deeper = { score: g.run.score, banked: g.run.banked.length, done: !!g.run.cycleDone };
    g.menus.items[2] && g.menus.items[2].fn(); g.leaveRest(); g.stepN(30); g.addScore(700); die(); o.cycle2 = { cycle: g.run.result.cycle, total: g.run.result.total, depth: g.run.depth };
    // 6. abandoning counts as a fall
    g.stepN(260); g.restart(false); g.stepN(20); g.addScore(1001); g.pause(); const res0 = g.run; g.abandon(); o.left = { how: res0.result.how, total: res0.result.total, state: g.state };
    // 6b. a cycle that ends after a gate is taken and before the next stage begins keeps the banked stage whole
    g.begin(); g.stepN(20); g.addScore(2000); exit(); const run2 = g.run; g.endCycle('fell'); o.endedAtTheGate = { stages: JSON.stringify(run2.result.stages), total: run2.result.total, reached: run2.result.reached }; g.menus.close(); g.newRun(5); g.state = 'title'; g.menus.show('title'); g.stepN(30);
    // 7. a practice bout is never scored
    g.practice(); g.stepN(30); g.addScore(999); o.practice = { score: g.run.score, practice: !!g.run.practice };
    o.mine = g.meta.mine.map((q) => q.t).join(','); o.best = g.meta.bestScore;
    return o;
  });
  for (const [k, v] of Object.entries(log)) console.log('SCORE ' + k.padEnd(20) + JSON.stringify(v));
};
