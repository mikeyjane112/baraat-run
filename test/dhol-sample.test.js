'use strict';
/* Phase 6: real Indian dhol sample — embedded data, constants,
   phase/rate math, attribution, bundle gate, and the sample engine
   against a fake AudioContext (decode success + failure fallback). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { BR } = require('./load-br');

const root = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const D = BR.DHOL_LOOP;
const CREDIT = 'Dhol: "DHOL BEAT.wav" by Johnny Kalsi, The Dhol Foundation — CC BY 3.0 (trimmed & looped).';

test('dhol data: base64 embeds decode to the exact asset files', () => {
  assert.ok(D, 'BR.DHOL_LOOP present (src/dholloop.js loaded before audio)');
  const files = { loop: 'dhol-loop-4bar-wrap-162.mp3', dha: 'dhol-dha.mp3',
                  tilli: 'dhol-tilli.mp3', dagga: 'dhol-dagga.mp3' };
  for (const [key, file] of Object.entries(files)) {
    const bytes = Buffer.from(D[key], 'base64');
    const onDisk = fs.readFileSync(path.join(root, 'assets', 'audio', file));
    assert.equal(bytes.length, onDisk.length, `${key} length matches ${file}`);
    assert.ok(bytes.equals(onDisk), `${key} bytes identical to ${file}`);
    assert.ok(!/['"\\\n]/.test(D[key]), `${key} is single-line single-quote safe`);
  }
});

test('dhol constants: 162bpm native, 16 matra loop, tilli->dha offset', () => {
  assert.equal(D.bpm, 162);
  assert.equal(D.beats, 16);
  assert.ok(Math.abs(D.loopDur - 16 * 60 / 162) < 0.001,
    `loopDur ${D.loopDur} = 16 matra at 162bpm`);
  assert.ok(Math.abs(D.loopDur / 16 - 0.37037) < 0.0001, 'matra 0.37037s');
  assert.ok(D.wrapHead > 0.05 && D.wrapHead < 0.2, 'wrap head to trim');
  // 119ms tilli->dha at 176bpm stretches to ~129ms at 162bpm.
  assert.ok(Math.abs((D.dhaOffset - D.firstTilli) - 0.1293) < 0.002,
    'tilli precedes dha by ~129ms');
  assert.equal(D.accents.length, 16);
  assert.ok(D.accents.every((a) => a > 0 && a <= 1), 'accents in (0,1]');
  assert.ok(D.accents[6] >= 0.95, 'matra 6 dagga push accented');
});

test('dhol math: loopPhaseAt(dha)=0, matra index, rate clamp, tempo', () => {
  const matra = D.loopDur / 16;
  assert.equal(BR.loopPhaseAt(D.dhaOffset), 0, 'phase 0 on the recorded dha');
  assert.ok(Math.abs(BR.loopPhaseAt(D.dhaOffset + matra)) < 1e-9, 'next matra wraps to 0');
  assert.ok(Math.abs(BR.loopPhaseAt(D.dhaOffset + matra / 2) - 0.5) < 1e-9);
  assert.equal(BR.loopPhaseAt(NaN), 0.5, 'unknown = safely off-beat');
  assert.equal(BR.loopMatraAt(D.dhaOffset), 0);
  assert.equal(BR.loopMatraAt(D.dhaOffset + 6 * matra), 6);
  assert.equal(BR.sampleRateFor(162), 1);
  assert.equal(BR.sampleRateFor(144), 0.89, 'rate clamped low');
  assert.ok(Math.abs(BR.sampleRateFor(174) - 174 / 162) < 1e-9);
  assert.equal(BR.sampleRateFor(999), 1.08, 'rate clamped high');
  assert.equal(BR.dholTempo(220, 0), 154, 'base tempo around native 162');
  assert.equal(BR.dholTempo(440, 30), 174, 'speed+line top out at 174');
  assert.ok(BR.dholTempo(9999, 99) <= 174 && BR.dholTempo(0, 0) >= 144, 'tempo clamped');
  // On-beat window widened for the faster matra: ~+-65ms fairness.
  assert.equal(BR.CONFIG.ONBEAT_WINDOW, 0.18);
  const windowMs = BR.CONFIG.ONBEAT_WINDOW * (60 / 162) * 1000;
  assert.ok(windowMs > 60 && windowMs < 72, `window ${windowMs.toFixed(0)}ms`);
  assert.ok(/: 148/.test(read('src', 'audio.js')), 'menu tempo target 148');
});

test('dhol attribution: in-game credit + credits file + final.md', () => {
  const render = read('src', 'render.js');
  assert.ok(render.includes('Dhol: "DHOL BEAT.wav" by Johnny Kalsi, The Dhol Foundation'),
    'How to Play credit line 1');
  assert.ok(render.includes('— CC BY 3.0 (trimmed & looped).'), 'credit line 2');
  assert.ok(CREDIT.startsWith('Dhol: "DHOL BEAT.wav"'), 'exact credit text locked');
  const credits = read('AUDIO-CREDITS.md');
  assert.ok(credits.includes('Johnny Kalsi') && credits.includes('CC BY 3.0'));
  assert.ok(credits.includes('https://creativecommons.org/licenses/by/3.0/'),
    'license link in AUDIO-CREDITS.md');
  assert.ok(read('final.md').includes('CC BY 3.0'), 'final.md carries the audio credit');
  assert.ok(read('README.md').includes('Johnny Kalsi'), 'README credits the recording');
  assert.ok(!read('src', 'main.js').includes('https://'), 'no https in main.js');
});

test('dhol bundle: gate 450KB, order, sw v4, tokenizer round-trip', (t) => {
  const build = read('tools', 'build.js');
  assert.ok(build.includes('450 * 1024'), 'build gate raised to 450KB');
  assert.ok(build.indexOf("'dholloop'") < build.indexOf("'audio'"),
    'dholloop before audio in build ORDER');
  const loader = read('test', 'load-br.js');
  assert.ok(loader.indexOf("'dholloop'") < loader.indexOf("'audio'"),
    'dholloop before audio in test loader');
  assert.ok(read('sw.js').includes('baraat-run-v4'), 'service worker cache bumped');
  const dist = path.join(root, 'dist', 'index.html');
  if (!fs.existsSync(dist)) return t.skip('dist not built');
  const html = fs.readFileSync(dist, 'utf8');
  assert.ok(html.includes(D.loop.slice(0, 400)), 'loop base64 survives slim() verbatim');
  assert.ok(html.includes(D.dha.slice(0, 200)), 'dha base64 survives slim()');
  assert.ok(Buffer.byteLength(html) < 450 * 1024, 'dist under the 450KB gate');
  assert.ok(!/(src|href)\s*=\s*["']https?:\/\//i.test(html), 'no external refs');
});

/* ---- fake AudioContext with controllable decode ------------------- */
function param(v) {
  return { value: v || 0, setValueAtTime() {}, exponentialRampToValueAtTime() {},
    setTargetAtTime() {}, cancelScheduledValues() {}, linearRampToValueAtTime() {} };
}
let decodeMode = 'ok', decodeCalls = 0, bufferSources = [], oscillators = [];
function fakeBuffer(ch, len, sr) {
  const data = [];
  return { numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr,
    getChannelData(c) { return data[c] || (data[c] = new Float32Array(len)); },
    copyToChannel(d, c) { this.getChannelData(c).set(d); } };
}
function fakeNode() {
  return { gain: param(1), frequency: param(440), Q: param(1), pan: param(0),
    threshold: param(), knee: param(), ratio: param(), attack: param(),
    release: param(), playbackRate: param(1), connect() {}, disconnect() {},
    start(when, offset) { this.started = [when || 0, offset || 0]; },
    stop(when) { this.stopped = when; } };
}
class FakeCtx {
  constructor() {
    this.currentTime = 0; this.sampleRate = 44100; this.state = 'running';
    this.destination = fakeNode(); this.outputLatency = 0; this.baseLatency = 0;
    FakeCtx.last = this;
  }
  createGain() { return fakeNode(); }
  createOscillator() { const n = fakeNode(); oscillators.push(n); return n; }
  createBufferSource() { const n = fakeNode(); bufferSources.push(n); return n; }
  createBiquadFilter() { return fakeNode(); }
  createStereoPanner() { return fakeNode(); }
  createDynamicsCompressor() { return fakeNode(); }
  createConvolver() { return fakeNode(); }
  createBuffer(ch, len, sr) { return fakeBuffer(ch, len, sr || this.sampleRate); }
  decodeAudioData(bytes, ok, bad) {
    decodeCalls++;
    if (decodeMode === 'fail') {
      const err = new Error('decode failed');
      if (bad) queueMicrotask(() => bad(err));
      return Promise.reject(err);
    }
    const dur = bytes.byteLength > 20000 ? 6.143265
      : bytes.byteLength > 4000 ? 0.55 : bytes.byteLength > 2700 ? 0.30 : 0.24;
    const buf = fakeBuffer(1, Math.round(dur * 44100), 44100);
    buf.getChannelData(0).fill(0.1);
    return new Promise((res) => queueMicrotask(() => { if (ok) ok(buf); res(buf); }));
  }
  resume() {}
}
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise(setImmediate); };
function withFake(mode, fn) {
  const prev = globalThis.AudioContext;
  decodeMode = mode; decodeCalls = 0; bufferSources = []; oscillators = [];
  globalThis.AudioContext = FakeCtx;
  const audio = BR.createAudio();
  return Promise.resolve()
    .then(() => fn(audio))
    .finally(() => {
      if (prev === undefined) delete globalThis.AudioContext;
      else globalThis.AudioContext = prev;
    });
}
const playing = (line, speed) => ({ mode: 'playing', line: new Array(line || 0),
  player: { speed: speed || 380, combo: 0 } });
const loopSources = () => bufferSources.filter((s) => s.loop && s.buffer &&
  Math.abs(s.buffer.duration - D.loopDur) < 0.01);
const hitSources = (dur) => bufferSources.filter((s) => s.buffer &&
  Math.abs(s.buffer.duration - dur) < 0.01 && s.started);

test('dhol engine: decode -> loop starts aligned, phase/pulse truthful', async () => {
  await withFake('ok', async (audio) => {
    audio.ensure();
    await flush();
    let st = audio.sampleState();
    assert.equal(st.ready, true, 'loop decoded');
    assert.equal(st.failed, false);
    assert.equal(st.active, false, 'not playing before first update/gate');
    const ctx = FakeCtx.last;
    ctx.currentTime = 0;
    audio.update(playing(8), 0.016);
    st = audio.sampleState();
    assert.equal(st.active, true, 'loop started on gate open');
    assert.ok(Math.abs(st.rate - 148 / 162) < 0.01, `menu-ish start rate ${st.rate}`);
    const src = loopSources()[0];
    assert.ok(src && src.started, 'loop source started');
    assert.equal(src.buffer.length, Math.round(D.loopDur * 44100),
      'wrap head trimmed to exact loopDur window');
    // First dha lands at start + dhaOffset/rate: phase 0, pulse ~1.
    const dhaT = src.started[0] + (D.dhaOffset - src.started[1]) / st.rate;
    ctx.currentTime = dhaT;
    assert.ok(audio.beatPhase() < 0.02 || audio.beatPhase() > 0.98,
      `phase on dha ${audio.beatPhase()}`);
    assert.ok(audio.beatPulse() > 0.9, 'pulse peaks on dha');
    ctx.currentTime = dhaT + (D.loopDur / 16) / st.rate / 2;
    assert.ok(Math.abs(audio.beatPhase() - 0.5) < 0.03, 'half matra = phase 0.5');
    // Tempo follows gameplay: rate climbs toward 380px/s + line 8.
    const rate0 = st.rate;
    for (let t = 0.1; t < 4; t += 0.05) { ctx.currentTime = t; audio.update(playing(8), 0.05); }
    st = audio.sampleState();
    assert.ok(st.rate > rate0 + 0.02, `rate followed tempo ${rate0} -> ${st.rate}`);
    assert.ok(Math.abs(st.bpm - 162 * st.rate) < 0.01, 'scheduler bpm = 162*rate');
    // Synth core is off while the sample plays (line 1: manjira only).
    oscillators = [];
    for (let t = 4; t < 6; t += 0.05) { ctx.currentTime = t; audio.update(playing(1), 0.05); }
    assert.ok(oscillators.length / 2 < 12,
      `core synth off: ${oscillators.length} osc in 2s (layers only)`);
  });
});

test('dhol engine: pause/hidden/muted-menu stop, resume at offset', async () => {
  await withFake('ok', async (audio) => {
    audio.ensure(); await flush();
    const ctx = FakeCtx.last;
    for (let t = 0; t < 2; t += 0.05) { ctx.currentTime = t; audio.update(playing(6), 0.05); }
    assert.equal(audio.sampleState().active, true);
    // Pause: loop stops, position recorded.
    ctx.currentTime = 2; audio.update({ mode: 'paused' }, 0.016);
    let st = audio.sampleState();
    assert.equal(st.active, false, 'paused stops the loop');
    const saved = st.loopPos;
    assert.ok(saved > 0 && saved < D.loopDur, `recorded offset ${saved}`);
    // Resume 6s later: restarts at the recorded offset.
    ctx.currentTime = 8; audio.update(playing(6), 0.016);
    st = audio.sampleState();
    assert.equal(st.active, true, 'resumed');
    const src = loopSources()[loopSources().length - 1];
    assert.ok(Math.abs(src.started[1] - saved) < 0.001,
      `resume offset ${src.started[1]} = recorded ${saved}`);
    // Muted during play: loop keeps running (master is 0).
    audio.setMuted(true);
    ctx.currentTime = 8.5; audio.update(playing(6), 0.016);
    assert.equal(audio.sampleState().active, true, 'muted play keeps loop');
    // Muted menu: loop stops. Unmute: resumes.
    ctx.currentTime = 9; audio.update({ mode: 'ready', line: [], player: {} }, 0.016);
    assert.equal(audio.sampleState().active, false, 'muted menu stops loop');
    audio.setMuted(false);
    ctx.currentTime = 10; audio.update({ mode: 'ready', line: [], player: {} }, 0.016);
    assert.equal(audio.sampleState().active, true, 'unmuted menu resumes loop');
    // Hidden stops immediately; visible resumes.
    audio.setHidden(true);
    assert.equal(audio.sampleState().active, false, 'hidden stops loop');
    audio.setHidden(false);
    ctx.currentTime = 12; audio.update({ mode: 'ready', line: [], player: {} }, 0.016);
    assert.equal(audio.sampleState().active, true, 'visible resumes loop');
    // Menu -> play: same loop source, no restart.
    const before = loopSources().length;
    for (let t = 12; t < 13; t += 0.05) { ctx.currentTime = t; audio.update(playing(4), 0.05); }
    assert.equal(loopSources().length, before, 'menu->play keeps the same loop');
  });
});

test('dhol engine: one-shot accents layer on bank/blast/join/wah', async () => {
  await withFake('ok', async (audio) => {
    audio.ensure(); await flush();
    const ctx = FakeCtx.last;
    ctx.currentTime = 1; audio.update(playing(4), 0.016);
    audio.play('blast'); audio.play('join'); audio.play('wah');
    audio.play('bank', { amount: 10, coins: 40 });
    assert.equal(hitSources(0.24).length, 1, 'dagga on blast');
    assert.equal(hitSources(0.30).length, 2, 'tilli on join + wah');
    assert.equal(hitSources(0.55).length, 1, 'dha on bank');
    const dha = hitSources(0.55)[0];
    assert.ok(Math.abs(dha.started[0] - 1.5) < 0.01, 'dha lands on the fill landing');
  });
});

test('dhol engine: decode failure -> synth forever, no retry', async () => {
  await withFake('fail', async (audio) => {
    audio.ensure(); await flush();
    let st = audio.sampleState();
    assert.equal(st.failed, true, 'failure recorded');
    assert.equal(st.ready, false);
    const calls = decodeCalls;
    audio.ensure(); await flush();
    assert.equal(decodeCalls, calls, 'no decode retry loop');
    const ctx = FakeCtx.last;
    oscillators = [];
    for (let t = 0; t < 2; t += 0.05) { ctx.currentTime = t; audio.update(playing(8), 0.05); }
    st = audio.sampleState();
    assert.equal(st.active, false, 'sample never starts');
    assert.ok(oscillators.length > 40,
      `synth keherwa carries the groove (${oscillators.length} osc in 2s)`);
    assert.ok(audio.beatPhase() >= 0 && audio.beatPhase() < 1, 'synth phase still truthful');
    audio.play('blast'); audio.play('bank', { amount: 10 });
    assert.equal(hitSources(0.24).length + hitSources(0.55).length, 0,
      'no sample accents after failure');
  });
});
