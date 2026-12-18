'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { BR, freshRun } = require('./load-br');
require('../src/main.js'); // DOM-guarded; attaches pure coalesce/credit helpers

const ev = (type, text, amount) => ({ type, x: 270, y: 1000, text: text || '', amount: amount || 0 });
const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');

test('pass1 coalesce: venue+bank+coin+street = ONE bank group (one sound)', () => {
  const groups = BR.coalesceEvents([
    ev('venue', '', 12), ev('bank', '+96 COINS', 12), ev('coin', '', 96), ev('street', 'STREET 2', 2),
  ]);
  assert.equal(groups.length, 1, 'single celebration group, not 3-4');
  assert.equal(groups[0].type, 'bank');
  assert.equal(groups[0].amount, 12, 'bank amount = dancers banked');
  assert.equal(groups[0].coinAmount, 96);
  assert.equal(groups[0].streetAmount, 2);
  assert.equal(groups[0].text, '+96 COINS');
});

test('pass1 coalesce: 12 joins / hit+shed / blast+onbeat / wah+nearmiss each one group', () => {
  const joins = BR.coalesceEvents(Array.from({ length: 12 }, (_, i) => ev('join', '', i + 1)));
  assert.equal(joins.length, 1);
  assert.equal(joins[0].count, 12, 'count drives one pitched join sound');

  const hit = BR.coalesceEvents([ev('hit', '', 3), ev('shed', '-3', 3)]);
  assert.equal(hit.length, 1); assert.equal(hit[0].amount, 3); assert.equal(hit[0].text, '-3');

  const blast = BR.coalesceEvents([ev('blast', 'DHOL BLAST!', 5), ev('onbeat', 'ON BEAT! +10', 10)]);
  assert.equal(blast.length, 1); assert.equal(blast[0].type, 'blast');
  assert.equal(blast[0].onBeat, true, 'onBeat folded into blast params');

  const wah = BR.coalesceEvents([ev('nearmiss', '', 4), ev('wah', 'WAH! x4', 4)]);
  assert.equal(wah.length, 1); assert.equal(wah[0].type, 'wah'); assert.equal(wah[0].amount, 4);

  // Shield double-emits: exactly one of the pair speaks.
  const sp = BR.coalesceEvents([ev('shield', 'SHIELD UP!', 8), ev('pickup', 'SHIELD UP!', 8)]);
  assert.equal(sp.find((g) => g.type === 'pickup').silent, true);
  const sg = BR.coalesceEvents([ev('shield', 'SHIELD!', 8), ev('gate', 'SHIELD!', 8)]);
  assert.equal(sg.find((g) => g.type === 'shield').silent, true);
  const sh = BR.coalesceEvents([ev('shield', 'SHIELD SAVED YOU!', 1), ev('hit', '', 0)]);
  assert.equal(sh.find((g) => g.type === 'hit').silent, true, 'shield save: no hit sound');

  // Standalone street/coin stay their own (visual-only) groups.
  assert.equal(BR.coalesceEvents([ev('street', 'STREET 3', 3)])[0].type, 'street');
  assert.equal(BR.coalesceEvents([ev('coin', '', 5)])[0].type, 'coin');
  assert.deepEqual(BR.coalesceEvents([]), []);
});

test('pass1 audio: beatPhase unknown = 0.5 (off-beat), never fakes on-beat', () => {
  const audio = BR.createAudio(); // no AudioContext in Node
  assert.equal(audio.beatPhase(), 0.5);
  audio.ensure();
  assert.equal(audio.beatPhase(), 0.5, 'still unknown before a beat grid exists');
  assert.equal(audio.beatPulse(), 0);
});

test('pass1 rewards: decline-revive and exit credit exactly once', () => {
  const earned = { distance: 400, banked: 20, coins: 150, maxLine: 14, venues: 2 };
  assert.equal(BR.shouldCreditRun('playing', false, earned), true, 'exit mid-run credits');
  assert.equal(BR.shouldCreditRun('paused', false, earned), true);
  assert.equal(BR.shouldCreditRun('revive', false, earned), true);
  assert.equal(BR.shouldCreditRun('over', false, earned), true, 'decline-revive credits');
  assert.equal(BR.shouldCreditRun('over', true, earned), false, 'results exit: no double-pay');
  assert.equal(BR.shouldCreditRun('ready', false, earned), false, 'menu exit: nothing to credit');
  assert.equal(BR.shouldCreditRun('playing', false, { distance: 3, banked: 0, coins: 0 }), false,
    'untouched run is not counted');

  // Composition with real logic+save: decline -> over -> credit once.
  const { state, save } = freshRun();
  state.player.coins = 150; state.player.banked = 20; state.player.y = 20000;
  state.mode = 'revive';
  assert.equal(BR.declineRevive(state), true);
  assert.equal(state.mode, 'over');
  let credited = false;
  const stats = BR.runStats(state);
  if (BR.shouldCreditRun(state.mode, credited, stats)) {
    BR.applyRunToSave(save, stats); credited = true;
  }
  assert.equal(save.coins >= 150, true, 'run coins banked on decline');
  assert.equal(save.runs, 1);
  // Exit from results afterwards must not re-credit.
  assert.equal(BR.shouldCreditRun('over', credited, BR.runStats(state)), false);
  assert.equal(save.runs, 1, 'still exactly one credited run');
});

test('pass1 particles: inherit world scroll velocity; default stays put', () => {
  const pool = BR.createParticles(false);
  BR.burst(pool, 270, 400, 'ring');
  const ring = pool.items.find((p) => p.active && p.shape === 6);
  assert.ok(ring);
  BR.updateParticles(pool, 0.05, 300); // street scrolling 300px/s (dt clamps at 0.05)
  assert.ok(Math.abs(ring.y - 415) < 0.001, `ring centre scrolled with world (y=${ring.y})`);
  BR.updateParticles(pool, 0.05); // menu/shop: no scroll
  assert.ok(Math.abs(ring.y - 415) < 0.001, 'no scroll arg = screen-space');
});

test('pass1 main wiring: params passed, onbeat/revive/venue sounds, SFX cap, view beat', () => {
  const main = src('main.js');
  assert.ok(/play\('pickup', \{ kind:/.test(main), 'pickup kind passed');
  assert.ok(/play\('gate', \{ kind:/.test(main), 'gate kind passed');
  assert.ok(/play\('tier', \{ level:/.test(main), 'tier level passed');
  assert.ok(/play\('bank', \{ amount:[^}]*coins:/.test(main), 'bank amount+coins passed');
  assert.ok(/play\('blast', \{ amount:[^}]*onBeat:/.test(main), 'blast onBeat passed');
  assert.ok(/case 'onbeat':[\s\S]{0,200}play\('onbeat'/.test(main), "onbeat plays 'onbeat'");
  assert.ok(!/audio\.play\('venue'\)/.test(main), 'venue/street visual-only, no extra celebration');
  assert.ok(!/case'revive':[^;]*audio\.play/.test(main), 'revive sound once (event only)');
  assert.ok(/case'skip':if\(BR\.declineRevive\(state\)\)\{handleOver\(\)/.test(main),
    'decline-revive credits via handleOver immediately');
  assert.ok(/sfx < 4/.test(main), 'simultaneous SFX capped per frame');
  assert.ok(/view\.beatPhase = beatPhase\(\)/.test(main), 'view.beatPhase passed to render');
  assert.ok(/view\.beatPulse = beatPulse\(\)/.test(main), 'view.beatPulse passed to render');
  assert.ok(/updateParticles\(particles, dt, scrollVel\)/.test(main), 'scroll velocity to particles');
  assert.ok(/save\.tutorialDone = true; BR\.persistSave/.test(main), 'tutorialDone persists on bank');
});

test('pass1 audio wiring: harmonic, short dark verb, sfx space, ceiling, fill guard', () => {
  const audio = src('audio.js');
  assert.ok(/fEnd \* 2/.test(audio), 'bass octave harmonic partial present');
  assert.ok(/makeImpulse\(1\.05, 4\.4\)/.test(audio), 'reverb shortened from 1.8s');
  assert.ok(/verb == null \? 0\.18/.test(audio), 'sfx default reverb send (same street space)');
  assert.ok(/0 : 0\.72/.test(audio), 'master headroom below old 0.85');
  assert.ok(/fillEndT/.test(audio), 'fill vs next-Dha collision guard');
  assert.ok(/if \(!ctx\) return 0\.5/.test(audio) && /!beats\.length\) return 0\.5/.test(audio),
    'unknown phase = 0.5 (no ctx / no grid; sample phase when loop plays)');
});
