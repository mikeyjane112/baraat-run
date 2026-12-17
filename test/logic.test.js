'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BR, entity, freshRun, suppressSpawns, stepFor, giveLine } = require('./load-br');

const C = () => BR.CONFIG;

test('logic: createGame is ready, startRun plays, step only advances in playing', () => {
  const save = BR.defaultSave();
  const state = BR.createGame({ seed: 5, tutorial: false });
  assert.equal(state.mode, 'ready');
  assert.ok(state.player && Number.isFinite(state.player.x) && Number.isFinite(state.player.y));
  assert.ok(Array.isArray(state.line) && Array.isArray(state.entities) && Array.isArray(state.events));
  const y0 = state.player.y;
  BR.stepGame(state, 1 / 60, {});
  assert.equal(state.player.y, y0, 'ready state does not advance');
  BR.startRun(state, save, { tutorial: false });
  assert.equal(state.mode, 'playing');
  assert.equal(state.line.length, 0);
  assert.ok(state.player.mood > 90, `mood starts full-ish (${state.player.mood})`);
  assert.ok(state.player.speed > 0, 'speed set');
});

test('logic: auto-run advances distance at ~SPEED0, runStats metres = y/50', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  const y0 = state.player.y;
  stepFor(state, 2, {});
  const dy = state.player.y - y0;
  assert.ok(dy > C().SPEED0 * 1.2, `advanced ${dy.toFixed(0)}px in 2s (SPEED0=${C().SPEED0})`);
  assert.ok(dy < C().SPEED_MAX * 2.2, `not faster than SPEED_MAX (${dy.toFixed(0)}px)`);
  const stats = BR.runStats(state);
  assert.ok(Math.abs(stats.distance - state.player.y / 50) < 2,
    `distance ${stats.distance} ~ y/50=${(state.player.y / 50).toFixed(1)}`);
  for (const k of ['banked', 'coins', 'maxLine', 'nearMisses', 'venues', 'joined']) {
    assert.ok(Number.isFinite(stats[k]), `runStats.${k} finite`);
  }
  assert.ok(state.time > 1.8 && state.time < 2.2, `time tracks sim (${state.time})`);
});

test('logic: drag targetX steers and clamps to player street [70,470]', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  const x0 = state.player.x;
  stepFor(state, 2, { targetX: 99999 });
  assert.ok(state.player.x > x0 + 60, `steered right ${x0} -> ${state.player.x.toFixed(0)}`);
  assert.ok(state.player.x <= 470 + 0.5, `clamped right at ${state.player.x.toFixed(1)} <= 470`);
  stepFor(state, 3, { targetX: -99999 });
  assert.ok(state.player.x < 200, `steered left to ${state.player.x.toFixed(0)}`);
  assert.ok(state.player.x >= 70 - 0.5, `clamped left at ${state.player.x.toFixed(1)} >= 70`);
});

test('logic: steer keys move x both ways', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  const x0 = state.player.x;
  stepFor(state, 0.7, { steer: 1 });
  assert.ok(state.player.x > x0 + 20, `steer +1: ${x0} -> ${state.player.x.toFixed(0)}`);
  const x1 = state.player.x;
  stepFor(state, 0.7, { steer: -1 });
  assert.ok(state.player.x < x1 - 20, `steer -1: ${x1.toFixed(0)} -> ${state.player.x.toFixed(0)}`);
  assert.ok(state.player.x >= 70 - 0.5 && state.player.x <= 470 + 0.5, 'still clamped');
});

test('logic: dancer ahead joins the line with join event', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  state.entities.push(entity('dancer', null, state.player.x, state.player.y + 25));
  const events = stepFor(state, 1, {}, (s) => s.line.length >= 1);
  assert.equal(state.line.length, 1, 'dancer joined');
  assert.ok(events.some((e) => e.type === 'join'), 'join event emitted');
  assert.ok(state.stats.joined >= 1, 'stats.joined counted');
  assert.ok(state.line[0].color, 'joined dancer has colour');
});

test('logic: followers follow trail at approx DANCER_SPACING', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  for (let i = 0; i < 5; i++) {
    state.entities.push(entity('dancer', null, state.player.x, state.player.y + 30 + i * 70));
  }
  stepFor(state, 4, {});
  assert.ok(state.line.length >= 4, `line grew to ${state.line.length}`);
  const spacing = C().DANCER_SPACING;
  let prev = { x: state.player.x, y: state.player.y };
  for (let i = 0; i < state.line.length; i++) {
    const f = state.line[i];
    const gap = Math.hypot(f.x - prev.x, f.y - prev.y);
    assert.ok(gap > spacing * 0.45 && gap < spacing * 1.7,
      `follower ${i} gap ${gap.toFixed(0)} ~ spacing ${spacing}`);
    assert.ok(f.y < state.player.y, `follower ${i} behind head`);
    prev = f;
  }
});

test('logic: head hit sheds dancers (not instant death) and grants invuln', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  giveLine(state, 6);
  state.entities.push(entity('obstacle', 'puddle', state.player.x, state.player.y + 14));
  const events = stepFor(state, 1, {}, (s, ev) => ev.some((e) => e.type === 'hit'));
  assert.ok(events.some((e) => e.type === 'hit'), 'hit event');
  assert.equal(state.mode, 'playing', 'no instant death with dancers in line');
  assert.ok(state.line.length < 6, `shed dancers: 6 -> ${state.line.length}`);
  assert.ok(state.line.length >= 2, `shed at most ~3 (left ${state.line.length})`);
  assert.ok(state.player.invuln > 0.5, `invuln granted (${state.player.invuln})`);
  assert.ok(state.stats.shed >= 1, 'stats.shed counted');
  // While invulnerable, a second obstacle at the head must not register a hit.
  state.entities.push(entity('obstacle', 'puddle', state.player.x, state.player.y + 10));
  const ev2 = stepFor(state, 0.2, {});
  assert.ok(!ev2.some((e) => e.type === 'hit'), 'no second hit during invuln');
  assert.equal(state.mode, 'playing');
});

test('logic: head hit with empty line (post-tutorial) ends run -> revive offer', () => {
  const { state } = freshRun({ tutorial: false });
  suppressSpawns(state);
  assert.equal(state.line.length, 0);
  state.entities.push(entity('obstacle', 'barricade', state.player.x, state.player.y + 14));
  stepFor(state, 1.5, {}, (s) => s.mode !== 'playing');
  assert.equal(state.mode, 'revive', `empty-line hit -> revive (mode=${state.mode})`);
});

test('logic: tutorial grace — cannot die in first 60s, mood locked >=50', () => {
  const { state } = freshRun({ tutorial: true });
  suppressSpawns(state);
  assert.equal(state.line.length, 0);
  state.player.mood = 55;
  state.entities.push(entity('obstacle', 'barricade', state.player.x, state.player.y + 14));
  stepFor(state, 1, {});
  assert.equal(state.mode, 'playing', 'empty-line hit in tutorial grace does not kill');
  stepFor(state, 3, {});
  assert.equal(state.mode, 'playing');
  assert.ok(state.player.mood >= 50, `mood locked >=50 in grace (mood=${state.player.mood.toFixed(1)})`);
  assert.ok(state.time < 60, 'still inside grace window');
});

test('logic: venue banks whole line -> coins, banked, mood refill, line cleared', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  giveLine(state, 10);
  state.player.mood = 40;
  const coins0 = state.player.coins;
  const mult = BR.lineMultiplier(state);
  assert.ok(mult >= 2, `multiplier for line 10 is ${mult}`);
  state.entities.push(entity('venue', null, C().W / 2, state.player.y + 8));
  const events = stepFor(state, 2, {}, (s, ev) => ev.some((e) => e.type === 'bank'));
  const bank = events.find((e) => e.type === 'bank');
  assert.ok(bank, 'bank event emitted');
  // v2: dancer types carry values, so bank amount may be value-weighted;
  // it must never pay less than the raw line length (v1: exactly 10).
  assert.ok(bank.amount >= 10, `bank amount ${bank.amount} >= line length 10`);
  assert.equal(state.line.length, 0, 'line poured into venue');
  assert.equal(state.player.banked, 10, 'banked += line');
  assert.ok(state.player.coins - coins0 >= 10 * mult,
    `coins +${state.player.coins - coins0} >= line*mult=${10 * mult}`);
  assert.ok(state.player.mood >= 98, `mood refilled (${state.player.mood.toFixed(1)})`);
  assert.equal(state.player.venues, 1, 'venues counted');
  assert.equal(state.mode, 'playing', 'run continues after venue');
});

test('logic: venue with empty line still refills mood, no crash', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  state.player.mood = 30;
  const coins0 = state.player.coins;
  state.entities.push(entity('venue', null, C().W / 2, state.player.y + 8));
  stepFor(state, 2, {}, (s) => s.player.venues >= 1);
  assert.equal(state.player.venues, 1);
  assert.ok(state.player.mood >= 98, `mood refilled from 30 (${state.player.mood.toFixed(1)})`);
  assert.ok(state.player.coins >= coins0, 'coins do not decrease');
  assert.equal(state.mode, 'playing');
});

test('logic: mood drains over time; chai pickup refills +~35', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  state.player.mood = 80;
  stepFor(state, 3, {});
  const drained = 80 - state.player.mood;
  const expected = C().MOOD_DRAIN * 3;
  assert.ok(drained > 0, 'mood drained');
  assert.ok(drained > expected * 0.35 && drained < expected * 2.2,
    `drained ${drained.toFixed(1)} in 3s ~ MOOD_DRAIN*3=${expected.toFixed(1)}`);

  state.player.mood = 50;
  state.entities.push(entity('pickup', 'chai', state.player.x, state.player.y + 16));
  const events = stepFor(state, 1, {}, (s) => s.player.mood > 70);
  assert.ok(state.player.mood >= 75, `chai refilled mood to ${state.player.mood.toFixed(1)} (~85)`);
  assert.ok(state.player.mood <= 100, 'mood capped at 100');
  assert.ok(events.some((e) => e.type === 'pickup'), 'pickup event');
});

test('logic: garland grants magnet; magnet pulls in offset dancer', () => {
  // Control: dancer 85px to the side does NOT join without magnet.
  const control = freshRun().state;
  suppressSpawns(control);
  control.entities.push(entity('dancer', null, control.player.x + 85, control.player.y + 120));
  stepFor(control, 1.2, {});
  assert.equal(control.line.length, 0, 'offset dancer does not join without magnet');

  const { state } = freshRun();
  suppressSpawns(state);
  state.entities.push(entity('pickup', 'garland', state.player.x, state.player.y + 16));
  stepFor(state, 1, {}, (s) => s.player.magnetT > 0);
  assert.ok(state.player.magnetT > 4, `magnet active (${state.player.magnetT.toFixed(1)}s left, contract 8s)`);
  assert.ok(state.player.magnetT <= 8.5, 'magnet duration ~8s max');
  state.entities.push(entity('dancer', null, state.player.x + 85, state.player.y + 60));
  stepFor(state, 1.2, {}, (s) => s.line.length >= 1);
  assert.equal(state.line.length, 1, 'magnet radius reaches dancer 85px to the side');
});

test('logic: near-miss builds combo, second near-miss fires WAH', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  const probe = entity('obstacle', 'puddle', 0, 0);
  const hb = BR.entityHitbox(probe);
  const offset = hb.r + 36; // just outside hitbox+head, inside near band
  const x = state.player.x;
  state.entities.push(entity('obstacle', 'puddle', x + offset, state.player.y + 200));
  state.entities.push(entity('obstacle', 'puddle', x + offset, state.player.y + 560));
  const events = stepFor(state, 4, {}, (s) => s.player.nearCombo >= 2);
  assert.ok(!events.some((e) => e.type === 'hit'), 'near misses did not register as hits');
  assert.ok(state.player.nearCombo >= 2, `combo reached ${state.player.nearCombo}`);
  assert.ok(state.stats.nearMisses >= 2, `nearMisses counted (${state.stats.nearMisses})`);
  assert.ok(state.player.bestCombo >= 2, 'bestCombo tracked');
  const wah = events.find((e) => e.type === 'wah');
  assert.ok(wah, 'wah event on combo>=2');
  assert.match(String(wah.text || ''), /WAH/i, 'wah text');
});

test('logic: lineMultiplier 1+floor(line/5), capped', () => {
  const { state } = freshRun();
  const withLine = (n) => { state.line = Array.from({ length: n }, () => ({})); return BR.lineMultiplier(state); };
  assert.equal(withLine(0), 1);
  assert.equal(withLine(4), 1);
  assert.equal(withLine(5), 2);
  assert.equal(withLine(10), 3);
  const capped = withLine(1000);
  assert.ok(capped >= 3 && capped <= 10, `multiplier capped (1000 dancers -> x${capped})`);
});

test('logic: worldToScreen maps head to PLAYER_SCREEN_Y', () => {
  const { state } = freshRun();
  state.player.y = 1000;
  const head = BR.worldToScreen(state, 200, 1000);
  assert.equal(head.x, 200);
  assert.equal(head.y, C().PLAYER_SCREEN_Y);
  const ahead = BR.worldToScreen(state, 200, 1300);
  assert.equal(ahead.y, C().PLAYER_SCREEN_Y - 300, 'ahead is up-screen');
  const behind = BR.worldToScreen(state, 200, 800);
  assert.equal(behind.y, C().PLAYER_SCREEN_Y + 200, 'behind is down-screen');
});

/* Drive a run to death via mood exhaustion (deterministic, no obstacles). */
function killByMood(state) {
  suppressSpawns(state);
  state.player.mood = 0.05;
  return stepFor(state, 3, {}, (s) => s.mode !== 'playing');
}

test('logic: revive flow — death offers revive, revive() resumes with 5 dancers', () => {
  const { state } = freshRun();
  const events = killByMood(state);
  assert.equal(state.mode, 'revive', `first death -> revive offer (mode=${state.mode})`);
  assert.ok(state.reviveT > 2 && state.reviveT <= 5.5, `revive countdown ~5s (${state.reviveT})`);
  assert.ok(!state.reviveUsed, 'revive not yet used');

  BR.revive(state);
  assert.equal(state.mode, 'playing', 'revive resumes play');
  assert.equal(state.line.length, 5, 'revive grants 5 dancers');
  assert.ok(state.player.mood >= 50 && state.player.mood <= 70,
    `revive mood ~60 (${state.player.mood})`);
  assert.ok(state.player.invuln > 0, 'revive invuln');
  assert.equal(state.reviveUsed, true);

  suppressSpawns(state);
  const y0 = state.player.y;
  stepFor(state, 1, {});
  assert.ok(state.player.y > y0, 'run advances after revive');

  // Second death: no second revive.
  killByMood(state);
  assert.equal(state.mode, 'over', `second death -> over (mode=${state.mode})`);
});

test('logic: revive decline -> over', () => {
  const { state } = freshRun();
  killByMood(state);
  assert.equal(state.mode, 'revive');
  BR.declineRevive(state);
  assert.equal(state.mode, 'over');
});

test('logic: revive countdown expiry -> over (stepGame ticks reviveT)', () => {
  const { state } = freshRun();
  killByMood(state);
  assert.equal(state.mode, 'revive');
  const y0 = state.player.y;
  const events = stepFor(state, 7, {}, (s) => s.mode === 'over');
  assert.equal(state.mode, 'over', 'expired revive ends run');
  assert.equal(state.player.y, y0, 'player does not advance during revive countdown');
  assert.ok(events.some((e) => e.type === 'over') || state.overReason,
    'over event or reason recorded');
});

test('logic: restart resets run state without reload', () => {
  const { state, save } = freshRun();
  suppressSpawns(state);
  giveLine(state, 8);
  state.player.coins = 77;
  state.player.banked = 12;
  stepFor(state, 2, {});
  killByMood(state);
  if (state.mode === 'revive') BR.declineRevive(state);
  assert.equal(state.mode, 'over');

  BR.startRun(state, save, { tutorial: false });
  assert.equal(state.mode, 'playing', 'restart plays immediately');
  assert.equal(state.line.length, 0, 'line reset');
  assert.equal(state.player.coins, 0, 'coins reset');
  assert.equal(state.player.banked, 0, 'banked reset');
  assert.ok(state.player.mood > 90, 'mood reset');
  assert.ok(state.time < 0.1, `time reset (${state.time})`);
  assert.ok(state.player.y < C().SPEED0, `y reset (${state.player.y})`);
  assert.equal(state.reviveUsed, false, 'revive available again');
  const y0 = state.player.y;
  stepFor(state, 1, {});
  assert.ok(state.player.y > y0, 'restarted run advances');
});
