'use strict';
/* Phase 7 game-feel: steering curve/dead-zones, FEEL tiers on events,
   near-miss clarity, camera lookahead bounds, difficulty ordering.
   Balance medians come from headless bot sims (see config comments);
   these tests pin the contracts, not exact tuning values. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BR, entity, freshRun, suppressSpawns, stepFor, giveLine } =
  require('./load-br');

const C = () => BR.CONFIG;

test('feel: every event carries a bounded feel tier', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  state.entities.push(entity('dancer', 'normal', state.player.x, state.player.y + 30));
  const evs = stepFor(state, 0.5, {});
  const join = evs.find((e) => e.type === 'join');
  assert.ok(join, 'dancer joined');
  assert.equal(join.feel.tier, 'small');
  assert.ok(join.feel.trauma > 0 && join.feel.trauma <= 0.2);
  assert.equal(join.feel.hitStopMs, 0, 'routine joins never freeze');
  for (const e of evs) {
    assert.ok(e.feel, `${e.type} has feel`);
    assert.ok(e.feel.trauma >= 0 && e.feel.trauma <= 1);
    assert.ok(e.feel.hitStopMs >= 0 && e.feel.hitStopMs <= 150,
      'hit-stop stays under the input-blocking ceiling');
  }
});

test('feel: tiers are proportional (hit > blast > join, big bank escalates)', () => {
  assert.ok(BR.feelFor('hit', 3).trauma > BR.feelFor('blast', 2).trauma);
  assert.ok(BR.feelFor('blast', 2).trauma > BR.feelFor('join', 1).trauma);
  assert.ok(BR.feelFor('hit', 3).hitStopMs > BR.feelFor('blast', 2).hitStopMs);
  assert.ok(BR.feelFor('bank', 15).trauma > BR.feelFor('bank', 5).trauma);
  assert.ok(BR.feelFor('bank', 15).hitStopMs > BR.feelFor('bank', 5).hitStopMs);
  assert.ok(BR.feelFor('hit', 0).trauma < BR.feelFor('hit', 3).trauma,
    'shield-absorbed hit reads softer');
  const unknown = BR.feelFor('coach', 0);
  assert.equal(unknown.trauma, 0, 'unknown types are neutral, not null');
  // fresh object each call: consumers may scale by reduced motion
  const a = BR.feelFor('hit', 3); a.trauma = 0;
  assert.ok(BR.feelFor('hit', 3).trauma > 0);
});

test('steering: drag crosses fast but not instantly; dead-zone holds still', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  const x0 = state.player.x;
  stepFor(state, 0.25, { targetX: C().PLAYER_X_MAX });
  const dx25 = state.player.x - x0;
  assert.ok(dx25 > 70, `responsive: +${dx25.toFixed(0)}px in 0.25s`);
  assert.ok(dx25 < 200, `not a teleport: +${dx25.toFixed(0)}px in 0.25s`);
  stepFor(state, 1.5, { targetX: C().PLAYER_X_MAX });
  assert.ok(Math.abs(state.player.x - C().PLAYER_X_MAX) < 4, 'settles on target');

  const still = freshRun().state;
  suppressSpawns(still);
  stepFor(still, 0.5, { targetX: still.player.x + 2 });
  assert.ok(Math.abs(still.player.x - C().PLAYER_START_X) < 1,
    'sub-dead-zone drag jitter does not drift the head');
});

test('steering: analog curve gives fine low-end, full tilt is full speed', () => {
  const half = freshRun().state;
  suppressSpawns(half);
  stepFor(half, 1, { steer: 0.5 });
  const dxHalf = half.player.x - C().PLAYER_START_X;
  const full = freshRun().state;
  suppressSpawns(full);
  stepFor(full, 0.4, { steer: 1 });
  const dxFull04 = full.player.x - C().PLAYER_START_X;
  assert.ok(dxHalf > 80 && dxHalf < 230,
    `half tilt ~1s travels ${dxHalf.toFixed(0)}px (shaped, not linear 210+)`);
  assert.ok(dxFull04 > 110, `full tilt is brisk: ${dxFull04.toFixed(0)}px in 0.4s`);
  const rest = freshRun().state;
  suppressSpawns(rest);
  stepFor(rest, 0.5, { steer: 0.05 });
  assert.ok(Math.abs(rest.player.x - C().PLAYER_START_X) < 1,
    'steer inside dead-zone is rest');
});

test('near-miss: gap-threading clearance reads, far side does not', () => {
  const { state } = freshRun();
  suppressSpawns(state);
  giveLine(state, 3);
  const p = state.player;
  // Puddle centre 122px away = threading a late puddle-pair gap
  // dead-centre; hit distance is r(44)+HEAD_R(16)=60.
  const puddle = entity('obstacle', 'puddle', p.x + 122, p.y + 120, { r: 44 });
  const far = entity('obstacle', 'puddle', p.x - 190, p.y + 120, { r: 44 });
  state.entities.push(puddle, far);
  const evs = stepFor(state, 1.2, { targetX: p.x });
  const nm = evs.filter((e) => e.type === 'nearmiss');
  assert.equal(nm.length, 1, 'only the threaded puddle counts');
  assert.equal(nm[0].kind, 'puddle');
  assert.ok(nm[0].clearance > 40 && nm[0].clearance <= C().NEAR_BAND,
    `clearance reported (${nm[0].clearance})`);
  assert.equal(state.stats.nearMisses, 1);
});

test('camera lookahead: bounded, zero at menu speed, grows with speed', () => {
  const { state } = freshRun();
  assert.deepEqual(BR.cameraLookahead(state), { y: 0, x: 0 });
  state.player.speed = C().SPEED_MAX;
  state._vx = -C().DRAG_MAX_SPEED;
  const fast = BR.cameraLookahead(state);
  assert.ok(fast.y > 0 && fast.y <= 45, `lookahead y=${fast.y}`);
  assert.ok(fast.x > 0 && fast.x <= 24, 'lean opposes lateral velocity');
  state._vx = 99999;
  assert.ok(BR.cameraLookahead(state).x >= -24, 'lean capped');
  assert.deepEqual(BR.cameraLookahead(null), { y: 0, x: 0 });
});

test('difficulty: profiles order chill < baraat < dhamaka on mood+speed', () => {
  const at = (difficulty) => BR.difficultyAt(
    { difficulty, time: 90, street: 4, tutorial: { active: false } });
  const chill = at('chill'), baraat = at('baraat'), dhamaka = at('dhamaka');
  assert.ok(chill.moodDrain < baraat.moodDrain);
  assert.ok(baraat.moodDrain < dhamaka.moodDrain);
  assert.ok(chill.speed < baraat.speed && baraat.speed < dhamaka.speed);
  assert.ok(chill.density < baraat.density && baraat.density < dhamaka.density);
  // Mood clock bites late: street-4 drain is a multiple of the opening.
  const opening = BR.difficultyAt(
    { difficulty: 'baraat', time: 5, street: 1, tutorial: { active: false } });
  assert.ok(baraat.moodDrain > opening.moodDrain * 2.5,
    `late drain ${baraat.moodDrain.toFixed(2)} vs opening ${opening.moodDrain.toFixed(2)}`);
});

test('first venue leg is shorter than a full leg (early bank hook)', () => {
  const { state } = freshRun();
  assert.ok(state.nextVenueY < C().VENUE_GAP[1],
    `first venue at ${state.nextVenueY.toFixed(0)}`);
  assert.ok(state.nextVenueY >= C().VENUE_GAP[0] * C().FIRST_VENUE_FRAC - 1);
});
