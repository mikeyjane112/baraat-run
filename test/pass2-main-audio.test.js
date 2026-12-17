'use strict';
/* Pass-2 fix C: press-time blast judging, latency-compensated phase,
   scheduler step preservation + soft menu groove, node economy,
   prevBest for results. Fake AudioContext counts created nodes. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { BR, freshRun } = require('./load-br');
require('../src/main.js'); // DOM-guarded; attaches tapBeatPhase/lastResultsFor

const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');

/* ---- fake AudioContext ------------------------------------------- */
let nodeCount = 0, lastCtx = null, nextLatency = 0;
function param(v) {
  return { value: v || 0, setValueAtTime() {}, exponentialRampToValueAtTime() {},
    setTargetAtTime() {}, cancelScheduledValues() {}, linearRampToValueAtTime() {} };
}
function fakeNode() {
  nodeCount++;
  return { gain: param(1), frequency: param(440), Q: param(1), pan: param(0),
    threshold: param(), knee: param(), ratio: param(), attack: param(),
    release: param(), connect() {}, disconnect() {}, start() {}, stop() {} };
}
class FakeCtx {
  constructor() {
    this.currentTime = 0; this.sampleRate = 44100; this.state = 'running';
    this.destination = fakeNode();
    this.outputLatency = nextLatency; this.baseLatency = 0;
    lastCtx = this;
  }
  createGain() { return fakeNode(); }
  createOscillator() { return fakeNode(); }
  createBufferSource() { return fakeNode(); }
  createBiquadFilter() { return fakeNode(); }
  createStereoPanner() { return fakeNode(); }
  createDynamicsCompressor() { return fakeNode(); }
  createConvolver() { return fakeNode(); }
  createBuffer(ch, len) { nodeCount++; return { getChannelData: () => new Float32Array(len) }; }
  resume() {}
}
function withFakeAudio(latency, fn) {
  const prev = globalThis.AudioContext;
  nextLatency = latency || 0;
  globalThis.AudioContext = FakeCtx;
  try {
    const audio = BR.createAudio();
    audio.ensure();
    nodeCount = 0; // count only what the scenario creates
    return fn(audio, lastCtx);
  } finally {
    if (prev === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = prev;
    nextLatency = 0;
  }
}
const playing = (line) => ({ mode: 'playing', line: new Array(line || 0),
  player: { speed: 380, combo: 10 } });
function runFor(audio, ctx, state, seconds, from) {
  const t0 = from || 0;
  for (let t = t0; t < t0 + seconds; t += 0.05) { ctx.currentTime = t; audio.update(state, 0.05); }
  ctx.currentTime = t0 + seconds;
  return t0 + seconds;
}
const onBeat = (phase, window) => phase < window || phase > 1 - window;

/* ---- 1. press-time judging --------------------------------------- */
test('pass2 tap: press on beat, release +60/+120/+200ms still judged on-beat', () => {
  // Beat ~140bpm => 429ms/beat; release phases would be .14/.28/.47.
  for (const releaseMs of [60, 120, 200]) {
    const judged = BR.tapBeatPhase(0, 3, releaseMs);
    assert.equal(judged, 0, `release +${releaseMs}ms judged at press phase`);
    assert.ok(onBeat(judged, 0.15), 'on-beat under the widened 0.15 window');
    assert.ok(!onBeat(releaseMs / 429, 0.15) || releaseMs === 60,
      'release-time judging would have missed the slower releases');
  }
  // Integration: logic credits the on-beat for a slow release.
  const { state } = freshRun();
  BR.dholBlast(state, BR.tapBeatPhase(0, 2, 200));
  assert.equal(state.stats.onBeats, 1, 'on-beat credited despite 200ms release');
});

test('pass2 tap: drag/long-press is not a tap; unknown phase stays off-beat', () => {
  assert.equal(BR.tapBeatPhase(0, 40, 100), null, 'moved = drag, no blast');
  assert.equal(BR.tapBeatPhase(0, 3, 400), null, 'long press = no blast');
  assert.equal(BR.tapBeatPhase(undefined, 3, 100), 0.5, 'unknown = safely off-beat');
  assert.equal(BR.tapBeatPhase(NaN, 3, 100), 0.5);
  assert.ok(Math.abs(BR.tapBeatPhase(-0.05, 3, 100) - 0.95) < 1e-9, 'wraps');
  assert.ok(onBeat(BR.tapBeatPhase(0.93, 3, 150), 0.15), 'just-before-beat press counts');
});

/* ---- 2. latency compensation ------------------------------------- */
test('pass2 latency: output/base latency subtracted, unknown = 0, capped', () => {
  assert.equal(BR.outputLatencyOf(null), 0);
  assert.equal(BR.outputLatencyOf({}), 0, 'no latency fields = no compensation');
  assert.equal(BR.outputLatencyOf({ outputLatency: 0.12, baseLatency: 0.01 }), 0.12);
  assert.equal(BR.outputLatencyOf({ outputLatency: 0, baseLatency: 0.008 }), 0.008);
  assert.equal(BR.outputLatencyOf({ outputLatency: 9 }), 0.25, 'capped');
  assert.equal(BR.outputLatencyOf({ outputLatency: NaN }), 0);
  assert.equal(BR.phaseAtTime([], 10), 0.5, 'no grid = unknown/off-beat');
  assert.equal(BR.phaseAtTime(null, 10), 0.5);
  assert.equal(BR.phaseAtTime([{ t: 1, dur: 0.5 }], 1), 0);
  assert.ok(Math.abs(BR.phaseAtTime([{ t: 1, dur: 0.5 }], 1.25) - 0.5) < 1e-9);
});

test('pass2 latency: tap when the beat is HEARD reads phase ~0 (fake ctx)', () => {
  withFakeAudio(0.12, (audio, ctx) => {
    ctx.currentTime = 0;
    audio.update(playing(0), 0.016); // first beat scheduled at 0.06
    ctx.currentTime = 0.06 + 0.12;   // player hears it 120ms later, taps
    assert.ok(audio.beatPhase() < 0.02,
      `heard-beat phase ${audio.beatPhase()} ~0, not ${(0.12 / 0.5).toFixed(2)}`);
    ctx.outputLatency = 0;           // same instant, no compensation
    assert.ok(audio.beatPhase() > 0.15, 'uncompensated would read late/off-beat');
  });
});

/* ---- 3. scheduler: step preserved + menu groove ------------------- */
test('pass2 scheduler: keherwa step preserved across pause and revive', () => {
  withFakeAudio(0, (audio, ctx) => {
    let t = runFor(audio, ctx, playing(8), 2);
    const stepA = audio.stepIndex();
    assert.ok(stepA > 8, `groove running, step=${stepA}`);
    // Pause for 5s of ctx time: silent, step frozen.
    nodeCount = 0;
    t = runFor(audio, ctx, { mode: 'paused' }, 5, t);
    assert.equal(nodeCount, 0, 'paused = no scheduled nodes');
    assert.equal(audio.stepIndex(), stepA, 'step frozen in pause');
    // Resume: cycle continues from stepA, never resets to 0.
    ctx.currentTime = t; audio.update(playing(8), 0.016);
    const stepB = audio.stepIndex();
    assert.ok(stepB >= stepA && stepB < stepA + 8,
      `resumed at preserved step (${stepA} -> ${stepB}), not step 0`);
    // Revive countdown: same preservation.
    t = runFor(audio, ctx, playing(8), 1, t);
    const stepC = audio.stepIndex();
    nodeCount = 0;
    t = runFor(audio, ctx, { mode: 'revive' }, 3, t);
    assert.equal(nodeCount, 0, 'revive = silent');
    assert.equal(audio.stepIndex(), stepC, 'step frozen in revive');
    ctx.currentTime = t; audio.update(playing(8), 0.016);
    assert.ok(audio.stepIndex() >= stepC && audio.stepIndex() < stepC + 8,
      'revive resumes the cycle where it left off');
  });
});

test('pass2 menu groove: soft after ensure, stops muted/hidden, resumes in cycle', () => {
  // Before any gesture (no ctx) update is a silent no-op.
  const cold = BR.createAudio();
  cold.update({ mode: 'ready' }, 0.016);
  assert.equal(cold.beatPhase(), 0.5, 'no grid before ensure');
  withFakeAudio(0, (audio, ctx) => {
    let t = runFor(audio, ctx, { mode: 'ready', line: [], player: {} }, 2);
    assert.ok(nodeCount > 0, 'menu groove schedules after ensure');
    const menuStep = audio.stepIndex();
    assert.ok(menuStep > 4, 'menu cycle advancing');
    // Results screen grooves too.
    nodeCount = 0;
    t = runFor(audio, ctx, { mode: 'over', line: [], player: {} }, 1, t);
    assert.ok(nodeCount > 0, 'results groove, not silence');
    // Muted menu: stops, step preserved.
    audio.setMuted(true);
    nodeCount = 0;
    const stepMuted = audio.stepIndex();
    t = runFor(audio, ctx, { mode: 'ready', line: [], player: {} }, 2, t);
    assert.equal(nodeCount, 0, 'muted menu = silent');
    assert.equal(audio.stepIndex(), stepMuted, 'step preserved while muted');
    audio.setMuted(false);
    nodeCount = 0;
    t = runFor(audio, ctx, { mode: 'ready', line: [], player: {} }, 1, t);
    assert.ok(nodeCount > 0 && audio.stepIndex() > stepMuted, 'unmute resumes groove');
    // Hidden: stops immediately; visible resumes.
    audio.setHidden(true);
    nodeCount = 0;
    const stepHidden = audio.stepIndex();
    t = runFor(audio, ctx, { mode: 'ready', line: [], player: {} }, 2, t);
    assert.equal(nodeCount, 0, 'hidden = silent');
    assert.equal(audio.stepIndex(), stepHidden, 'step preserved while hidden');
    audio.setHidden(false);
    nodeCount = 0;
    runFor(audio, ctx, { mode: 'ready', line: [], player: {} }, 1, t);
    assert.ok(nodeCount > 0, 'visible again = groove resumes');
  });
});

/* ---- 4. node economy ---------------------------------------------- */
test('pass2 nodes: line-30 groove and bank SFX materially cheaper (fake ctx)', () => {
  withFakeAudio(0, (audio, ctx) => {
    runFor(audio, ctx, playing(30), 10);
    const perSec = nodeCount / 10;
    assert.ok(perSec < 170, `line30 ${perSec.toFixed(0)} nodes/s (was ~275)`);
    nodeCount = 0; ctx.currentTime = 20;
    audio.play('bank', { amount: 20, coins: 120 });
    assert.ok(nodeCount < 220, `big bank ${nodeCount} nodes (was ~350)`);
    nodeCount = 0;
    audio.play('bank', { amount: 8, coins: 40 });
    assert.ok(nodeCount < 200, `small bank ${nodeCount} nodes`);
  });
  const audioSrc = src('audio.js');
  assert.ok(!/pendingBankFill/.test(audioSrc),
    'no pending bank fill: immediate fill cannot double with a scheduled one');
  assert.ok(/bankFillAt/.test(audioSrc), 'near scheduled cycle fill suppressed instead');
});

/* ---- 5. prevBest / completed names -------------------------------- */
test('pass2 results: prevBestDistance captured pre-credit; tie is not new best', () => {
  const stats = { distance: 500, banked: 10, coins: 50 };
  const res = { completed: [{ id: 'a', text: 'Bank 10 dancers' }, { id: 'b', name: 'B' }],
    coinsEarned: 25 };
  const out = BR.lastResultsFor({ distance: 500, banked: 8, line: 12 }, stats, res);
  assert.equal(out.prevBestDistance, 500, 'prev best preserved for render');
  assert.ok(!(stats.distance > out.prevBestDistance), 'tie => no NEW BEST');
  assert.deepEqual(out.completedNames, ['Bank 10 dancers', 'B'], 'mission names passed through');
  assert.equal(out.coinsEarned, 25);
  assert.equal(BR.lastResultsFor(null, stats, null).prevBestDistance, 0);
  assert.deepEqual(BR.lastResultsFor(300, stats, {}).completedNames, []);
  // Wiring: creditRun snapshots best BEFORE applyRunToSave mutates it.
  const main = src('main.js');
  const credit = main.slice(main.indexOf('function creditRun'));
  assert.ok(credit.indexOf('prevBest') < credit.indexOf('applyRunToSave'),
    'prevBest captured before crediting');
  assert.ok(/state\.lastResults = BR\.lastResultsFor\(prevBest, stats, res\)/.test(main));
});

/* ---- wiring -------------------------------------------------------- */
test('pass2 main wiring: pointerdown capture, press-time input, hidden stops groove', () => {
  const main = src('main.js');
  assert.ok(/beatPhase: beatPhase\(\)/.test(main), 'phase captured at pointerdown');
  assert.ok(/BR\.tapBeatPhase\(wasDrag\.beatPhase/.test(main), 'tap judged on captured phase');
  assert.ok(/queueBlast\(tapPhase\)/.test(main));
  assert.ok(/input\.beatPhase = pendingBlast \? pendingBlastPhase/.test(main),
    'stepGame input carries press-time phase');
  assert.ok(/pendingBlastPhase = isFinite\(phase\) \?/.test(main),
    'DHOL/Space queueBlast() judges immediately at press');
  assert.ok(/audio\.setHidden\(document\.hidden\)/.test(main), 'hidden stops menu groove');
});
