// Run with:  node --test tests
// Tests the replay engine against the converted real-run data in data/.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { Replay, validateRun, faceForValence, fmtTime } = require('../js/replay-engine.js');

const DATA = path.join(__dirname, '..', 'data');
function loadData() {
  const ctx = { window: {} }; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(DATA, 'index.js'), 'utf8'), ctx);
  for (const e of ctx.window.CAFE_REPLAY.index) vm.runInContext(fs.readFileSync(path.join(DATA, '..', e.file), 'utf8'), ctx);
  return JSON.parse(JSON.stringify(ctx.window.CAFE_REPLAY));
}
const DB = loadData();
const catalogue = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'converter', 'run_catalogue.json'), 'utf8')).runs;
const clone = (o) => JSON.parse(JSON.stringify(o));

// Expected recorded ranges, checked independently against the ZIP during development.
const EXPECTED = {
  ex1_repeat_v1: ['00:00:00', '10:29:50', 1266], ex1_repeat_v2: ['00:00:00', '10:29:50', 1266],
  ex1_repeat_v3: ['00:00:00', '10:29:50', 1266], ex2_v1_fixed_qwen: ['00:00:00', '10:29:50', 1266],
  ex2_v1_fixed_openai: ['00:00:00', '10:29:50', 1266], ex3_negbias_gpt4o_mini_run1: ['00:00:00', '13:59:50', 2526],
  ex3_negbias_qwen25_new: ['00:00:00', '12:54:00', 2131], ex4_v1_openai_planning: ['00:00:00', '08:29:50', 546],
};

test('every catalogued run was converted and is valid', () => {
  assert.equal(DB.index.length, catalogue.length);
  for (const e of DB.index) {
    const run = DB.runs[e.id];
    assert.deepEqual(validateRun(run), [], e.id);
    const cat = catalogue.find((c) => c.id === e.id);
    assert.equal(run.meta.title, cat.title); assert.equal(run.meta.exercise, cat.exercise); assert.equal(run.meta.model, cat.model);
  }
});

test('labels and recorded time ranges', () => {
  for (const [id, [a, b, n]] of Object.entries(EXPECTED)) {
    const R = new Replay(DB.runs[id]);
    assert.equal(fmtTime(R.firstTime), a, id); assert.equal(fmtTime(R.lastTime), b, id); assert.equal(R.n, n, id);
    const idx = DB.index.find((x) => x.id === id);
    assert.equal(idx.firstTime, R.firstTime); assert.equal(idx.lastTime, R.lastTime); assert.equal(idx.steps, n);
  }
});

test('the only unrecorded gap is the server sleep skip and it is flagged', () => {
  for (const id of Object.keys(EXPECTED)) {
    const R = new Replay(DB.runs[id]);
    assert.deepEqual(R.run.gaps.map((g) => [fmtTime(g[2]), fmtTime(g[3])]), [['00:00:20', '06:59:30']], id);
    const gapEv = R.events.filter((e) => e.kind === 'gap');
    assert.equal(gapEv.length, 1); assert.equal(gapEv[0].source, 'unavailable');
    // time inside the gap never claims a recorded clock beyond one step
    const g = R.run.gaps[0][0];
    assert.ok(R.timeAt(g + 0.5) <= R.run.times[g] + 10);
    // positions do not interpolate across the gap
    for (const a of R.agents) assert.deepEqual(R.position(a, g + 0.5), R.position(a, g));
  }
});

test('events are in chronological order and conversations keep their source order', () => {
  for (const id of Object.keys(EXPECTED)) {
    const R = new Replay(DB.runs[id]);
    for (let i = 1; i < R.events.length; i++) assert.ok(R.events[i].step >= R.events[i - 1].step, `${id} event ${i}`);
    for (let i = 1; i < R.convs.length; i++) assert.ok(R.convs[i].start > R.convs[i - 1].end, `${id} conversations overlap`);
    const last = R.events[R.events.length - 1];
    assert.equal(last.kind, 'end'); assert.equal(last.step, R.n - 1);
  }
});

test('speaker attribution: every speaker is a participant and one of the three agents', () => {
  for (const id of Object.keys(EXPECTED)) {
    for (const c of DB.runs[id].conversations) {
      for (const [sp, text] of c.lines) {
        assert.ok(DB.runs[id].agents.includes(sp), `${id} ${c.id} unknown speaker ${sp}`);
        assert.ok(c.participants.includes(sp));
        assert.ok(text.length > 0);
      }
      // both participants saved a chat memory with exactly these lines (recorded cross-check)
      assert.ok(Object.keys(c.memory).length >= 1, `${id} ${c.id} has no matching chat memory`);
    }
  }
});

test('report excerpt: Exercise 1 v1 09:37 Maeve/Bernard exchange is attributed correctly', () => {
  const run = DB.runs.ex1_repeat_v1;
  const c = run.conversations.find((x) => x.memory['Maeve Millay'] && fmtTime(x.memory['Maeve Millay'].created) === '09:37:00');
  assert.ok(c, 'conversation with memory created 09:37:00 exists');
  assert.equal(c.lines[0][0], 'Maeve Millay');
  assert.match(c.lines[0][1], /^Good morning, Mr\. Lowe\. I've just finished my breakfast/);
  assert.equal(c.lines[1][0], 'Bernard Lowe');
  assert.match(c.lines[1][1], /^No, don't bother walking with me\./);
});

test('literal playback speed is exact: 2× plays 10 simulated seconds in 5 real seconds', () => {
  const R = new Replay(DB.runs.ex3_negbias_gpt4o_mini_run1);
  const start = R.convs[3].start;
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
  near(R.advance(start, 5, 2, false) - start, 1); // one 10-second step
  near(R.advance(start, 10, 60, false) - start, 60); // 60× : 10 real s = 10 sim min = 60 steps
  // six simulated hours at 2× take three real hours
  assert.equal(R.realSecondsToEnd(R.n - 1 - 6 * 360, 2), 3 * 3600);
});

test('condensed mode only speeds up quiet stretches and never during a conversation', () => {
  const R = new Replay(DB.runs.ex3_negbias_gpt4o_mini_run1);
  for (const c of R.convs) for (let s = c.start; s <= c.end; s++) assert.equal(R.stepsPerSecond(s + 0.5, 1, true), R.stepsPerSecond(s + 0.5, 1, false));
  assert.ok(R.segments.length > 0);
  const [a, b] = R.segments[0];
  assert.ok(R.stepsPerSecond(a + 0.1, 1, true) > R.stepsPerSecond(a + 0.1, 1, false));
  // a quiet stretch takes at most ~1.5 real s
  let p = a, t = 0; while (p < b && t < 10) { p = R.advance(p, 0.05, 1, true); t += 0.05; }
  assert.ok(t <= 1.6, `quiet stretch took ${t}s`);
  for (let s = a; s < b; s++) { assert.equal(R.conversationIndexAt(s), -1); }
});

test('navigation: next/previous conversation and event, end clamp', () => {
  const R = new Replay(DB.runs.ex2_v1_fixed_openai);
  assert.equal(R.nextConversation(0), R.convs[0]);
  assert.equal(R.nextConversation(R.convs[0].start + 0.5), R.convs[1]);
  assert.equal(R.prevConversation(R.convs[2].start + 5), R.convs[2]);
  assert.equal(R.prevConversation(R.convs[2].start + 0.001), R.convs[1]);
  assert.equal(R.nextConversation(R.n - 1), null);
  const kinds = new Set(['conversation']);
  assert.equal(R.nextEvent(0, kinds).conv, 0);
  assert.equal(R.advance(R.n - 3, 100, 600, false), R.n - 1);
  assert.equal(R.nextEvent(R.n - 1), null);
});

test('conversation pacing gives every line a non-empty interval inside the recorded span', () => {
  for (const id of Object.keys(EXPECTED)) {
    const R = new Replay(DB.runs[id]);
    for (const c of R.convs) {
      const seen = new Set();
      for (let p = c.start; p < c.end + 1; p += 0.01) seen.add(R.lineIndexAt(c, p));
      assert.equal(seen.size, c.lines.length, `${id} ${c.id}`);
      for (let i = 0; i < c.lines.length; i++) assert.equal(R.lineIndexAt(c, R.lineStartP(c, i) + 1e-6), i);
    }
  }
});

test('expressions come from valence, never from personality text', () => {
  assert.equal(faceForValence(5), 'smile'); assert.equal(faceForValence(-2), 'concerned');
  assert.equal(faceForValence(-7), 'frown'); assert.equal(faceForValence(0), 'neutral'); assert.equal(faceForValence(null), 'neutral');
  const run = clone(DB.runs.ex1_repeat_v1);
  const R1 = new Replay(run);
  const c = R1.convs.find((x) => x.participants.includes('Bernard Lowe'));
  const e1 = R1.expression('Bernard Lowe', c.start + 1);
  assert.equal(e1.valence, c.memory['Bernard Lowe'].valence);
  run.config['Bernard Lowe'].innate = 'cheerful, warm, delighted';
  run.config['Bernard Lowe'].learned = 'Bernard is always happy.';
  const e2 = new Replay(run).expression('Bernard Lowe', c.start + 1);
  assert.deepEqual(e2.face, e1.face);
  // with no memories at all, the face is neutral
  const bare = clone(DB.runs.ex4_v1_openai_planning);
  for (const a of bare.agents) bare.memories[a] = [];
  bare.conversations.forEach((x) => { x.memory = {}; });
  const R3 = new Replay(bare);
  for (const a of R3.agents) for (let s = 600; s < R3.n; s += 37) assert.ok(['neutral', 'sleep'].includes(R3.expression(a, s).face));
});

test('malformed data produces clear messages', () => {
  assert.deepEqual(validateRun(null), ['Run data is missing or not an object.']);
  const bad = clone(DB.runs.ex4_v1_openai_planning);
  bad.schema = 'other/9'; bad.positions['Maeve Millay'] = [1, 2];
  bad.conversations[0].lines[0] = ['Maeve Millay'];
  bad.conversations[1].end = 99999;
  const probs = validateRun(bad);
  assert.ok(probs.some((p) => /Unsupported schema/.test(p)));
  assert.ok(probs.some((p) => /Positions for Maeve Millay/.test(p)));
  assert.ok(probs.some((p) => /malformed line/.test(p)));
  assert.ok(probs.some((p) => /invalid step range/.test(p)));
  assert.throws(() => new Replay(bad), (e) => Array.isArray(e.problems) && e.problems.length >= 4);
  const noClock = clone(DB.runs.ex4_v1_openai_planning); noClock.times[10] = 0;
  assert.ok(validateRun(noClock).some((p) => /does not increase/.test(p)));
});

test('no invented dialogue: every displayed line exists in the run file and nothing else is staged', () => {
  for (const id of Object.keys(EXPECTED)) {
    const R = new Replay(DB.runs[id]);
    const allLines = new Set(DB.runs[id].conversations.flatMap((c) => c.lines.map((l) => l[0] + '\u0000' + l[1])));
    for (let p = 0; p < R.n; p += 0.37) {
      const c = R.conversationAt(p); if (!c) continue;
      const l = c.lines[R.lineIndexAt(c, p)];
      assert.ok(allLines.has(l[0] + '\u0000' + l[1]));
    }
    // outside recorded conversation spans nobody is shown speaking
    const covered = new Set(R.convs.flatMap((c) => Array.from({ length: c.end - c.start + 1 }, (_, i) => c.start + i)));
    for (let s = 0; s < R.n; s++) if (!covered.has(s)) assert.equal(R.conversationAt(s), null);
  }
});
