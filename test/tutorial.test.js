'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BR, freshRun, stepFor } = require('./load-br');

test('tutorial: scripted entities — first dancer <=5s, venue ~30-40s at SPEED0', (t) => {
  const C = BR.CONFIG;
  const entities = BR.tutorialEntities();
  assert.ok(Array.isArray(entities) && entities.length >= 8, 'scripted tutorial entities');
  const dancers = entities.filter((e) => e.type === 'dancer').sort((a, b) => a.y - b.y);
  const venues = entities.filter((e) => e.type === 'venue').sort((a, b) => a.y - b.y);
  assert.ok(dancers.length >= 6, `first dancer + row of 5 (got ${dancers.length} dancers)`);
  assert.ok(venues.length >= 1, 'tutorial venue present');
  const firstDancerSec = dancers[0].y / C.SPEED0;
  const venueSec = venues[0].y / C.SPEED0;
  t.diagnostic(`first dancer at ${firstDancerSec.toFixed(1)}s, venue at ${venueSec.toFixed(1)}s (SPEED0=${C.SPEED0})`);
  assert.ok(firstDancerSec > 0.5 && firstDancerSec <= 5,
    `first reward reachable in ${firstDancerSec.toFixed(1)}s (gate <=5s, spec ~4s)`);
  assert.ok(venueSec >= 27 && venueSec <= 43,
    `first venue bank at ${venueSec.toFixed(1)}s (spec ~35s, gate 30-40s)`);
  // First obstacle comes after the dancer row (one verb at a time), and the
  // scripted set includes a puddle before the venue + dj after it.
  const obstacles = entities.filter((e) => e.type === 'obstacle').sort((a, b) => a.y - b.y);
  assert.ok(obstacles.length >= 1, 'tutorial teaches an obstacle');
  assert.ok(obstacles[0].y > dancers[0].y, 'dancers before first obstacle');
});

test('tutorial: coach strings present early', () => {
  const { state } = freshRun({ tutorial: true });
  const early = BR.tutorialCoach(state);
  assert.ok(typeof early === 'string' && early.length > 0,
    `coach at run start: ${JSON.stringify(early)}`);
  // During the first seconds of sim, a coach banner or coach event shows.
  let sawCoach = typeof state.coach === 'string' && state.coach.length > 0;
  const events = stepFor(state, 3, {}, (s, ev) => {
    if (typeof s.coach === 'string' && s.coach.length > 0) sawCoach = true;
    return sawCoach || ev.some((e) => e.type === 'coach');
  });
  assert.ok(sawCoach || events.some((e) => e.type === 'coach'),
    'coach banner/event visible in first 3s');
});

test('tutorial: end-to-end — joins dancer early, banks at venue, never dies in 60s', (t) => {
  const { state } = freshRun({ tutorial: true });
  let joinedAt = null;
  let bankedAt = null;
  // Steer toward nearest dancer ahead (a new player following the coach),
  // otherwise centre. dt handled by stepFor at 60Hz.
  const input = (s) => {
    let best = null;
    for (const e of s.entities) {
      if (e.type === 'dancer' && !e.taken && e.y > s.player.y - 20 && e.y < s.player.y + 500) {
        if (!best || e.y < best.y) best = e;
      }
    }
    return { targetX: best ? best.x : BR.CONFIG.W / 2 };
  };
  const events = stepFor(state, 50, input, (s, ev) => {
    if (joinedAt === null && s.stats.joined >= 1) joinedAt = s.time;
    if (bankedAt === null && s.player.venues >= 1) bankedAt = s.time;
    return bankedAt !== null && s.time > bankedAt + 1;
  });
  t.diagnostic(`joinedAt=${joinedAt && joinedAt.toFixed(1)}s bankedAt=${bankedAt && bankedAt.toFixed(1)}s ` +
    `banked=${state.player.banked} mode=${state.mode}`);
  assert.ok(joinedAt !== null && joinedAt <= 6,
    `first dancer joined by ${joinedAt && joinedAt.toFixed(1)}s (gate ~<=5s + join radius)`);
  assert.ok(bankedAt !== null && bankedAt >= 25 && bankedAt <= 45,
    `venue banked at ${bankedAt && bankedAt.toFixed(1)}s (spec ~35s)`);
  assert.ok(state.player.banked >= 1, `dancers banked (${state.player.banked})`);
  assert.ok(events.some((e) => e.type === 'bank'), 'bank event fired');
  assert.equal(state.mode, 'playing', 'cannot die during tutorial minute');
});
