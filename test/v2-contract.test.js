'use strict';
/* Baraat Run v2 (Phase 3) contract tests — ARCHITECTURE.md "V2 CONTRACT".
   Written against contract behaviour, not internals, so they survive the
   concurrent logic/render/audio/spawn rewrites. Where a v2 feature has not
   landed yet these FAIL on purpose (coordinator re-runs after integration);
   do not weaken them to pass unlanded code. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { BR, entity, freshRun, suppressSpawns, stepFor, giveLine, fakeStorage } = require('./load-br');

const C = () => BR.CONFIG;
const has = (name) => typeof BR[name] === 'function';

/* ---------------- pause / resume / exit state machine ---------------- */

test('v2 pause: pauseGame/resumeGame toggle, sim frozen while paused', () => {
  assert.ok(has('pauseGame') && has('resumeGame'), 'BR.pauseGame/resumeGame exist (v2 contract)');
  const { state } = freshRun();
  suppressSpawns(state);
  stepFor(state, 1, {});
  assert.equal(BR.pauseGame(state), true, 'playing -> paused returns true');
  assert.equal(state.mode, 'paused');
  const y = state.player.y, t = state.time;
  stepFor(state, 2, { steer: 1, blast: true, beatPhase: 0 });
  assert.equal(state.player.y, y, 'player does not advance while paused');
  assert.equal(state.time, t, 'run clock frozen while paused');
  assert.equal(state.mode, 'paused', 'input cannot unpause the sim');
  assert.equal(BR.pauseGame(state), false, 'double-pause is a no-op false');
  assert.equal(BR.resumeGame(state), true, 'paused -> playing returns true');
  assert.equal(state.mode, 'playing');
  stepFor(state, 1, {});
  assert.ok(state.player.y > y, 'run advances after resume');
  assert.equal(BR.resumeGame(state), false, 'resume while playing is a no-op false');
});

test('v2 pause: cannot pause from ready/over; how-to over pause keeps mode', () => {
  const save = BR.defaultSave();
  const ready = BR.createGame({ seed: 7, tutorial: false });
  assert.equal(ready.mode, 'ready');
  if (has('pauseGame')) assert.equal(BR.pauseGame(ready), false, 'ready cannot pause');
  assert.equal(ready.mode, 'ready');

  const { state } = freshRun();
  suppressSpawns(state);
  BR.pauseGame(state);
  state.showHowTo = true;               // how-to overlay stacked over pause
  stepFor(state, 1, {});
  assert.equal(state.mode, 'paused', 'how-to over pause does not resume');
  state.showHowTo = false;              // close returns to pause overlay
  assert.equal(state.mode, 'paused', 'closing how-to returns to paused');
  BR.resumeGame(state);
  assert.equal(state.mode, 'playing');
});

test('v2 exit: from playing -> ready, lastRun set, no extra banking', () => {
  assert.ok(has('exitToMenu'), 'BR.exitToMenu exists (v2 contract)');
  const { state } = freshRun();
  suppressSpawns(state);
  giveLine(state, 6);
  state.player.banked = 9; state.player.coins = 40;
  stepFor(state, 2, {});
  state.showHowTo = true; state.coach = 'test banner';
  const bankedBefore = state.player.banked, coinsBefore = state.player.coins;
  const stats = BR.exitToMenu(state);
  assert.equal(state.mode, 'ready', 'exit lands on ready menu');
  assert.ok(stats && typeof stats === 'object', 'exitToMenu returns run stats');
  assert.ok(state.lastRun, 'state.lastRun set for menu card');
  assert.equal(state.lastRun.banked, bankedBefore, 'lastRun.banked matches run');
  assert.ok(state.lastRun.distance > 0, 'lastRun.distance recorded');
  assert.equal(stats.banked, bankedBefore, 'returned stats match run');
  // No extra banking: the 6-dancer line was NOT poured into a venue.
  assert.ok((state.player ? state.player.banked : bankedBefore) <= bankedBefore,
    'exit does not bank the line');
  assert.ok(coinsBefore >= 0);
  assert.equal(state.showHowTo, false, 'how-to cleared on exit');
  assert.ok(!state.coach, 'coach cleared on exit');
});

test('v2 exit: from paused and from over both land clean on ready', () => {
  const a = freshRun().state;
  suppressSpawns(a);
  stepFor(a, 1, {});
  BR.pauseGame(a);
  assert.equal(a.mode, 'paused');
  const statsA = BR.exitToMenu(a);
  assert.equal(a.mode, 'ready', 'exit from paused -> ready');
  assert.ok(a.lastRun && statsA, 'lastRun set exiting from paused');

  const b = freshRun().state;
  suppressSpawns(b);
  b.player.mood = 0.05;
  stepFor(b, 3, {}, (s) => s.mode !== 'playing');
  if (b.mode === 'revive') BR.declineRevive(b);
  assert.equal(b.mode, 'over');
  const statsB = BR.exitToMenu(b);
  assert.equal(b.mode, 'ready', 'exit (Menu) from results -> ready');
  assert.ok(b.lastRun && statsB, 'lastRun set exiting from over');

  // Clean ready: a fresh run can start immediately, no stuck state.
  const save = BR.defaultSave();
  BR.startRun(b, save, { tutorial: false });
  assert.equal(b.mode, 'playing', 'restart after exit plays');
  assert.equal(b.line.length, 0);
  const y0 = b.player.y;
  stepFor(b, 1, {});
  assert.ok(b.player.y > y0, 'restarted run advances');
});

/* ---------------- dhol blast ---------------- */

function blastSetup() {
  const { state } = freshRun();
  suppressSpawns(state);
  stepFor(state, 0.5, {}); // settle speed/cooldowns
  if (state.player.blastCd) state.player.blastCd = 0;
  return state;
}

test('v2 blast: input.blast edge fires blast event + cooldown blocks spam', () => {
  const state = blastSetup();
  assert.ok('blastCd' in state.player, 'player.blastCd exists (v2 state)');
  const ev1 = stepFor(state, 0.2, (s) => ({ blast: true, beatPhase: 0.5 }),
    (s, ev) => ev.some((e) => e.type === 'blast'));
  assert.ok(ev1.some((e) => e.type === 'blast'), 'blast event emitted');
  assert.ok(state.player.blastCd > 0, `cooldown running (${state.player.blastCd})`);
  if (state.stats) assert.ok((state.stats.blasts || 0) >= 1, 'stats.blasts counted');
  // Immediate re-blast during cooldown: no second blast event.
  const ev2 = stepFor(state, 0.15, { blast: true, beatPhase: 0.5 });
  assert.ok(!ev2.some((e) => e.type === 'blast'), 'cooldown blocks blast spam');
  // Cooldown expires and blast is available again.
  stepFor(state, 5, {});
  assert.ok(state.player.blastCd <= 0, 'cooldown expires');
});

test('v2 blast: BR.dholBlast direct API returns bool, respects cooldown', () => {
  assert.ok(has('dholBlast'), 'BR.dholBlast exists (v2 contract)');
  const state = blastSetup();
  assert.equal(BR.dholBlast(state, 0.5), true, 'first blast fires');
  assert.equal(BR.dholBlast(state, 0.5), false, 'second blast on cooldown refused');
  const ready = BR.createGame({ seed: 3, tutorial: false });
  assert.equal(BR.dholBlast(ready, 0), false, 'no blast outside playing');
});

test('v2 blast: on-beat phase (<0.12 or >0.88) fires onbeat, off-beat does not', () => {
  for (const phase of [0, 0.05, 0.95]) {
    const state = blastSetup();
    const ev = stepFor(state, 0.3, { blast: true, beatPhase: phase },
      (s, e) => e.some((x) => x.type === 'onbeat'));
    assert.ok(ev.some((e) => e.type === 'onbeat'), `phase ${phase} is on-beat`);
    if (state.stats) assert.ok((state.stats.onBeats || 0) >= 1, 'stats.onBeats counted');
  }
  const off = blastSetup();
  const evOff = stepFor(off, 0.3, { blast: true, beatPhase: 0.5 });
  assert.ok(evOff.some((e) => e.type === 'blast'), 'off-beat blast still blasts');
  assert.ok(!evOff.some((e) => e.type === 'onbeat'), 'phase 0.5 is not on-beat');
});

test('v2 blast: pulls nearby dancers in (offset dancer joins after blast)', () => {
  // Control: dancer well to the side does not join on its own.
  const control = blastSetup();
  control.entities.push(entity('dancer', 'normal',
    control.player.x + 120, control.player.y + 150));
  stepFor(control, 1.2, {});
  assert.equal(control.line.length, 0, 'control: offset dancer stays out');

  const state = blastSetup();
  const d = entity('dancer', 'normal', state.player.x + 120, state.player.y + 150);
  state.entities.push(d);
  const dist0 = Math.hypot(d.x - state.player.x, d.y - state.player.y);
  stepFor(state, 0.1, { blast: true, beatPhase: 0.5 });
  const ev = stepFor(state, 1.5, {}, (s) => s.line.length >= 1);
  const pulled = state.line.length >= 1 || d.taken ||
    Math.hypot(d.x - state.player.x, d.y - state.player.y) < dist0 - 30;
  assert.ok(pulled, 'blast pulls the offset dancer toward/into the line');
  assert.ok(state.line.length >= 1, 'pulled dancer joins the line');
  void ev;
});

test('v2 blast: clears soft hazard, stuns/shoves hard hazard (no hit taken)', () => {
  // Soft hazard (puddle/barrel) in radius: cleared outright.
  const soft = blastSetup();
  giveLine(soft, 4);
  const puddle = entity('obstacle', 'puddle', soft.player.x, soft.player.y + 130);
  soft.entities.push(puddle);
  stepFor(soft, 0.1, { blast: true, beatPhase: 0.5 });
  const evSoft = stepFor(soft, 1.6, {});
  assert.ok(puddle.taken || !soft.entities.includes(puddle), 'blast clears the puddle');
  assert.ok(!evSoft.some((e) => e.type === 'hit'), 'no hit from cleared puddle');
  assert.equal(soft.line.length, 4, 'line intact after blast-clear');

  // Hard hazard (barricade): shoved aside and/or stunned so it cannot
  // collide while the line passes — the save-the-line verb.
  const hard = blastSetup();
  giveLine(hard, 4);
  const bar = entity('obstacle', 'barricade', hard.player.x, hard.player.y + 130);
  const barX0 = bar.x;
  hard.entities.push(bar);
  stepFor(hard, 0.1, { blast: true, beatPhase: 0.5 });
  const stunnedOrShoved = (bar.stunT || 0) > 0 || Math.abs(bar.x - barX0) > 20 || bar.taken;
  assert.ok(stunnedOrShoved, `barricade stunned/shoved (stunT=${bar.stunT} dx=${(bar.x - barX0).toFixed(0)})`);
  const evHard = stepFor(hard, 1.6, {});
  assert.ok(!evHard.some((e) => e.type === 'hit'), 'no hit from blasted barricade');
  assert.equal(hard.line.length, 4, 'line intact after blast-stun');
});

/* ---------------- choice gates ---------------- */

function gatePair(state, leftKind, rightKind) {
  const y = state.player.y + 60;
  const left = entity('gate', leftKind, 158, y,
    { pairId: 'test-pair', side: -1, w: 224, h: 70, r: 60 });
  const right = entity('gate', rightKind, 382, y,
    { pairId: 'test-pair', side: 1, w: 224, h: 70, r: 60 });
  state.entities.push(left, right);
  return { left, right };
}

test('v2 gate: steering through ONE side applies only that side, pair consumed', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  state.player.x = 158; // commit to the left (coins) gate
  const { left, right } = gatePair(state, 'coins', 'dancers');
  const coins0 = state.player.coins, line0 = state.line.length;
  const events = stepFor(state, 1.5, { targetX: 158 },
    (s, ev) => ev.some((e) => e.type === 'gate'));
  assert.ok(events.some((e) => e.type === 'gate'), 'gate event emitted');
  // Coins side pays as a multiplier on the NEXT bank (x2), not instant
  // coins — assert the multiplier armed and no instant/dancers payout.
  assert.ok((state.player.bankCoinMult || 1) > 1 || state.player.coins > coins0,
    `coins gate armed (bankCoinMult=${state.player.bankCoinMult} coins ${coins0}->${state.player.coins})`);
  assert.equal(state.line.length, line0, 'dancers side did NOT also apply');
  assert.ok(left.taken || !state.entities.includes(left), 'chosen side consumed');
  assert.ok(right.taken || !state.entities.includes(right), 'unchosen side consumed too (pair)');
  if (state.stats) assert.ok((state.stats.gates || 0) >= 1 || (state.stats.choiceGates || 0) >= 1,
    'stats.gates/choiceGates counted');
});

test('v2 gate: dancers side adds dancers, coins side does not pay', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  state.player.x = 382; // commit to the right (dancers) gate
  gatePair(state, 'coins', 'dancers');
  const coins0 = state.player.coins;
  const events = stepFor(state, 1.5, { targetX: 382 },
    (s, ev) => ev.some((e) => e.type === 'gate'));
  assert.ok(events.some((e) => e.type === 'gate'), 'gate event emitted');
  assert.ok(state.line.length >= 1, `dancers gate added to line (${state.line.length})`);
  assert.equal(state.player.coins, coins0, 'coins side did NOT also pay');
});

/* ---------------- dancer types / values ---------------- */

test('v2 dancers: vip/kid/aunty/uncle join with kind+value; vip worth more', () => {
  const values = {};
  for (const kind of ['normal', 'kid', 'aunty', 'vip', 'uncle']) {
    const { state } = freshRun();
    suppressSpawns(state);
    state.entities.push(entity('dancer', kind, state.player.x, state.player.y + 25));
    stepFor(state, 1, {}, (s) => s.line.length >= 1);
    assert.equal(state.line.length, 1, `${kind} joins`);
    const d = state.line[0];
    assert.equal(d.kind, kind, `line dancer keeps kind=${kind}`);
    assert.ok(Number.isFinite(d.value) && d.value > 0, `${kind} has value ${d.value}`);
    values[kind] = d.value;
  }
  assert.ok(values.vip > values.normal,
    `vip value ${values.vip} > normal ${values.normal}`);
});

test('v2 dancers: banking a vip-heavy line pays more than a normal line', () => {
  function bankCoins(kind) {
    const { state } = freshRun();
    suppressSpawns(state);
    for (let i = 0; i < 5; i++) {
      state.entities.push(entity('dancer', kind, state.player.x, state.player.y + 30 + i * 70));
    }
    stepFor(state, 3, {}, (s) => s.line.length >= 5);
    assert.equal(state.line.length, 5, `${kind} line of 5 formed`);
    const coins0 = state.player.coins;
    state.entities.push(entity('venue', null, C().W / 2, state.player.y + 8));
    stepFor(state, 2, {}, (s, ev) => ev.some((e) => e.type === 'bank'));
    return state.player.coins - coins0;
  }
  const normal = bankCoins('normal');
  const vip = bankCoins('vip');
  assert.ok(vip > normal, `vip bank ${vip} coins > normal bank ${normal} coins`);
});

/* ---------------- moving hazards + shield + street ---------------- */

test('v2 hazard: shifter x oscillates around baseX within amp', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  const sh = entity('obstacle', 'shifter', 270, state.player.y + 900,
    { baseX: 270, amp: 90, freq: 2.2, phase: 0, vx: 0 });
  state.entities.push(sh);
  const xs = [];
  for (let i = 0; i < 24; i++) { stepFor(state, 0.1, {}); xs.push(sh.x); }
  const spread = Math.max(...xs) - Math.min(...xs);
  assert.ok(spread > 40, `shifter actually moves (x spread ${spread.toFixed(0)}px)`);
  for (const x of xs) {
    assert.ok(x >= 270 - 95 && x <= 270 + 95, `shifter x=${x.toFixed(0)} within baseX±amp`);
  }
});

test('v2 hazard: scooter crosses the street (vx moves x)', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  const sc = entity('obstacle', 'scooter', 120, state.player.y + 900,
    { baseX: 120, amp: 0, freq: 0, phase: 0, vx: 140 });
  state.entities.push(sc);
  const x0 = sc.x;
  stepFor(state, 1, {});
  assert.ok(Math.abs(sc.x - x0) > 40, `scooter crossed ${x0} -> ${sc.x.toFixed(0)}`);
});

test('v2 shield: pickup grants shieldT; shielded hit sheds nobody', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  giveLine(state, 5);
  state.entities.push(entity('pickup', 'shield', state.player.x, state.player.y + 16));
  const ev = stepFor(state, 1, {}, (s) => (s.player.shieldT || 0) > 0);
  assert.ok(state.player.shieldT > 0, `shield active (${state.player.shieldT})`);
  assert.ok(ev.some((e) => e.type === 'shield' || e.type === 'pickup'), 'shield/pickup event');
  state.player.invuln = 0;
  state.entities.push(entity('obstacle', 'barricade', state.player.x, state.player.y + 14));
  stepFor(state, 1, {});
  assert.equal(state.line.length, 5, 'shield absorbed the hit, line intact');
  assert.equal(state.mode, 'playing');
});

test('v2 street: banking advances street (1+venues) with street event', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  giveLine(state, 3);
  assert.ok(Number.isFinite(state.street), 'state.street exists (v2)');
  const street0 = state.street;
  state.entities.push(entity('venue', null, C().W / 2, state.player.y + 8));
  const events = stepFor(state, 2, {}, (s, ev) => ev.some((e) => e.type === 'bank'));
  assert.equal(state.player.venues, 1);
  assert.equal(state.street, street0 + 1, 'street increments on bank');
  assert.equal(state.street, 1 + state.player.venues, 'street = 1 + venues');
  assert.ok(events.some((e) => e.type === 'street'), 'street event emitted on bank');
});

/* ---------------- combo tiers ---------------- */

test('v2 combo: comboTier names/mult grow with line+combo', () => {
  assert.ok(has('comboTier'), 'BR.comboTier exists (v2 contract)');
  const { state } = freshRun();
  const small = BR.comboTier(state);
  assert.ok(small && Number.isFinite(small.level) && typeof small.name === 'string' &&
    Number.isFinite(small.mult) && small.mult >= 1, `tier shape ${JSON.stringify(small)}`);
  giveLine(state, 25);
  state.player.combo = 12;
  const big = BR.comboTier(state);
  assert.ok(big.level > small.level, `level grows ${small.level} -> ${big.level}`);
  assert.ok(big.mult > small.mult, `mult grows x${small.mult} -> x${big.mult}`);
  const names = ['Warm-up', 'Baraat', 'Full Baraat', 'DHAMAKA'];
  assert.ok(names.some((n) => big.name.toLowerCase().includes(n.toLowerCase().replace('-', '')) ||
    n.toLowerCase().includes(big.name.toLowerCase())),
    `top tier name "${big.name}" is a contract tier`);
});

/* ---------------- difficulty ---------------- */

function profileField(profile, candidates) {
  for (const k of candidates) {
    if (profile && Number.isFinite(profile[k])) return profile[k];
  }
  return null;
}

test('v2 difficulty: profiles order chill < baraat < dhamaka (contract scales)', () => {
  assert.ok(has('difficultyProfile'), 'BR.difficultyProfile exists (v2 contract)');
  const chill = BR.difficultyProfile('chill');
  const baraat = BR.difficultyProfile('baraat');
  const dhamaka = BR.difficultyProfile('dhamaka');
  const axes = [
    ['speed', ['speed', 'speedMult', 'speedScale']],
    ['moodDrain', ['moodDrain', 'mood', 'moodMult', 'moodScale']],
    ['density', ['density', 'densityMult', 'densityScale', 'spawnDensity']],
  ];
  for (const [label, keys] of axes) {
    const c = profileField(chill, keys), b = profileField(baraat, keys), d = profileField(dhamaka, keys);
    assert.ok(c !== null && b !== null && d !== null,
      `${label} present in all profiles (chill=${c} baraat=${b} dhamaka=${d})`);
    assert.ok(c < b && b < d, `${label} orders chill(${c}) < baraat(${b}) < dhamaka(${d})`);
    assert.ok(Math.abs(b - 1) < 0.51, `${label} baraat baseline ~1 (got ${b})`);
  }
  const fallback = BR.difficultyProfile('nonsense');
  assert.ok(fallback && typeof fallback === 'object', 'unknown difficulty falls back, no throw');
});

test('v2 difficulty: state.difficulty from save; dhamaka drains/runs harder than chill', () => {
  function probe(difficulty) {
    const { state } = freshRun({ difficulty });
    assert.equal(state.difficulty, difficulty, `state.difficulty=${difficulty} applied`);
    suppressSpawns(state);
    state.player.mood = 90;
    const y0 = state.player.y;
    stepFor(state, 4, {});
    return { dist: state.player.y - y0, moodLost: 90 - state.player.mood, speed: state.player.speed };
  }
  const chill = probe('chill');
  const dhamaka = probe('dhamaka');
  assert.ok(dhamaka.moodLost > chill.moodLost,
    `mood drain dhamaka ${dhamaka.moodLost.toFixed(1)} > chill ${chill.moodLost.toFixed(1)}`);
  assert.ok(dhamaka.dist > chill.dist,
    `distance in 4s dhamaka ${dhamaka.dist.toFixed(0)} > chill ${chill.dist.toFixed(0)}`);
});

test('v2 difficulty: default is baraat; base curve harder than v1', (t) => {
  const { state } = freshRun();
  assert.equal(state.difficulty || 'baraat', 'baraat', 'default difficulty baraat');
  // v1 tuning: SPEED0=250, SPEED_MAX=380, MOOD_DRAIN=1.3. Pratik: "harder".
  const harder = C().SPEED0 > 250 || C().SPEED_MAX > 380 || C().MOOD_DRAIN > 1.3;
  t.diagnostic(`SPEED0=${C().SPEED0} SPEED_MAX=${C().SPEED_MAX} MOOD_DRAIN=${C().MOOD_DRAIN}`);
  assert.ok(harder, 'v2 base curve harder than v1 on at least one axis');
});

/* ---------------- audio beat helpers ---------------- */

test('v2 audio: beatPhase/beatPulse in [0,1], Node-safe, phase advances', () => {
  const audio = BR.createAudio();
  assert.equal(typeof audio.beatPhase, 'function', 'audio.beatPhase() exists (v2)');
  assert.equal(typeof audio.beatPulse, 'function', 'audio.beatPulse() exists (v2)');
  assert.doesNotThrow(() => audio.ensure());
  const state = { mode: 'playing', time: 0, line: [{}, {}],
    player: { x: 270, y: 0, speed: 300, mood: 80, coins: 0 } };
  const phases = new Set();
  for (let i = 0; i < 120; i++) {
    state.time += 1 / 60;
    audio.update(state, 1 / 60);
    const ph = audio.beatPhase();
    const pu = audio.beatPulse();
    assert.ok(ph >= 0 && ph < 1, `beatPhase ${ph} in [0,1)`);
    assert.ok(pu >= 0 && pu <= 1, `beatPulse ${pu} in [0,1]`);
    phases.add(Math.round(ph * 20));
  }
  // Headless Node has no AudioContext, so there is no scheduler clock and
  // phase truthfully sits at 0.5 (unknown=off-beat); in a browser it must cycle. Only assert
  // cycling where a clock can exist.
  if (typeof AudioContext !== 'undefined' || typeof webkitAudioContext !== 'undefined') {
    assert.ok(phases.size >= 4, `beat phase actually cycles (${phases.size} distinct buckets in 2s)`);
  }
  for (const name of ['blast', 'gate', 'shield', 'tier']) {
    assert.doesNotThrow(() => audio.play(name), `play ${name}`);
  }
});

/* ---------------- save v1 compat ---------------- */

test('v2 save: v1 save without difficulty/lastRun loads with defaults', () => {
  const v1 = JSON.stringify({
    v: 1, best: { distance: 900, banked: 30, line: 12 }, coins: 123, runs: 4,
    missions: {}, doneMissions: [], muted: true, reducedMotion: false, tutorialDone: true,
  });
  const save = BR.loadSave(fakeStorage({ [BR.SAVE_KEY]: v1 }));
  assert.equal(save.difficulty, 'baraat', 'difficulty defaults to baraat');
  assert.equal(save.lastRun, null, 'lastRun defaults to null');
  assert.equal(save.coins, 123, 'v1 fields preserved');
  assert.equal(save.best.distance, 900);
  assert.equal(save.muted, true);
});

test('v2 save: difficulty + lastRun persist roundtrip; junk difficulty sanitised', () => {
  const storage = fakeStorage();
  const save = BR.defaultSave();
  assert.equal(save.difficulty, 'baraat', 'defaultSave difficulty baraat');
  assert.equal(save.lastRun, null, 'defaultSave lastRun null');
  save.difficulty = 'dhamaka';
  save.lastRun = { distance: 640, banked: 21, coins: 88, maxLine: 14, venues: 2 };
  BR.persistSave(storage, save);
  const loaded = BR.loadSave(storage);
  assert.equal(loaded.difficulty, 'dhamaka', 'difficulty persisted');
  assert.ok(loaded.lastRun && loaded.lastRun.distance === 640 &&
    loaded.lastRun.banked === 21, 'lastRun persisted');

  const junk = BR.loadSave(fakeStorage({
    [BR.SAVE_KEY]: JSON.stringify({ v: 1, difficulty: 'insane', lastRun: 'nope' }),
  }));
  assert.equal(junk.difficulty, 'baraat', 'junk difficulty -> baraat');
  assert.equal(junk.lastRun, null, 'junk lastRun -> null');
});

/* ---------------- spawn v2 content ---------------- */

test('v2 spawn: gates + moving hazards appear at high difficulty', (t) => {
  const kinds = new Set();
  let gates = 0;
  for (let s = 0; s < 40; s++) {
    const rng = BR.createRng(5000 + s * 131);
    let y0 = 0;
    for (let i = 0; i < 25; i++) {
      const chunk = BR.makeChunk(rng, i, y0, 1);
      for (const e of chunk.entities) {
        kinds.add(e.type + ':' + e.kind);
        if (e.type === 'gate') gates++;
      }
      y0 += chunk.height;
    }
  }
  t.diagnostic(`kinds seen: ${[...kinds].sort().join(', ')}`);
  assert.ok(gates > 0, `choice gates spawn (${gates} in 1000 hard chunks)`);
  assert.ok([...kinds].some((k) => /scooter|barrel|shifter/.test(k)),
    'moving hazards spawn at high difficulty');
  assert.ok([...kinds].some((k) => /vip|aunty|kid|uncle/.test(k)),
    'typed dancers spawn');
});

/* ---------------- main/index wiring (static regression) ---------------- */

test('v2 main: wiring for pause/exit/difficulty/blast ids + visibility pause', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
  for (const id of ['pause', 'resume', 'restart', 'exit', 'menu', 'blast',
                    'diffChill', 'diffBaraat', 'diffDhamaka',
                    'start', 'again', 'howto', 'closeHowto', 'mute']) {
    assert.ok(main.includes(`'${id}'`), `main dispatches button id '${id}'`);
  }
  assert.ok(/visibilitychange/.test(main), 'visibilitychange auto-pause wired');
  assert.ok(/pauseGame/.test(main) && /exitToMenu/.test(main), 'logic pause/exit APIs used');
  assert.ok(/beatPhase/.test(main), 'blast carries audio.beatPhase()');
  assert.ok(/save\.difficulty/.test(main), 'difficulty persisted in save');
  assert.ok(/save\.lastRun/.test(main), 'lastRun persisted on exit/over');
  assert.ok(!/https?:\/\//.test(main), 'no external URLs in main.js');
});

test('v2 index: placeholder intact, touch-action none, no external refs', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8');
  assert.ok(html.includes('/*__BARAAT_JS__*/'), 'build placeholder present exactly');
  assert.ok(/touch-action:\s*none/.test(html), 'touch-action none (drag steer, no scroll)');
  assert.ok(!/(src|href)\s*=\s*["']https?:\/\//i.test(html), 'no external asset refs');
  assert.ok(/<title>[^<]*Baraat Run/.test(html), 'title present');
  assert.ok(/theme-color/.test(html), 'theme-color meta present');
});
