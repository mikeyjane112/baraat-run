'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BR } = require('./load-br');

test('config: contract constants present and sane', () => {
  const C = BR.CONFIG;
  assert.ok(C, 'BR.CONFIG exists');
  assert.equal(C.W, 540);
  assert.equal(C.H, 960);
  assert.equal(C.PLAYER_SCREEN_Y, 700);
  assert.ok(C.STREET_L < C.STREET_R, 'street bounds ordered');
  assert.ok(C.STREET_L >= 0 && C.STREET_R <= C.W, 'street inside logical width');
  assert.ok(C.SPEED0 > 0 && C.SPEED_MAX > C.SPEED0, 'speed ramp SPEED0 < SPEED_MAX');
  assert.ok(C.MOOD_DRAIN > 0, 'mood drains');
  assert.ok(Array.isArray(C.VENUE_GAP) && C.VENUE_GAP.length === 2 &&
    C.VENUE_GAP[0] > 0 && C.VENUE_GAP[0] < C.VENUE_GAP[1], 'VENUE_GAP [min,max]');
  // Venue every ~45-60s at cruise speed (spec); allow generous tuning slack.
  const gapSec = C.VENUE_GAP[0] / C.SPEED_MAX;
  assert.ok(gapSec > 15, `venue gap not absurdly frequent (${gapSec.toFixed(1)}s at max speed)`);
  assert.ok(C.DANCER_SPACING > 10 && C.DANCER_SPACING < 120, 'dancer spacing sane');
  for (const name of ['marigold', 'chilli', 'cream', 'teal', 'indigo']) {
    assert.ok(C.COLORS && typeof C.COLORS[name] === 'string', `COLORS.${name}`);
  }
  assert.ok(Array.isArray(C.PALETTE) && C.PALETTE.length >= 4, 'dancer palette >=4 colours');
});

test('rng: same seed -> identical sequence (determinism)', () => {
  const a = BR.createRng(42);
  const b = BR.createRng(42);
  const seqA = Array.from({ length: 200 }, () => a.next());
  const seqB = Array.from({ length: 200 }, () => b.next());
  assert.deepEqual(seqA, seqB);
});

test('rng: different seeds -> different sequences', () => {
  const a = BR.createRng(1);
  const b = BR.createRng(2);
  const seqA = Array.from({ length: 50 }, () => a.next());
  const seqB = Array.from({ length: 50 }, () => b.next());
  assert.notDeepEqual(seqA, seqB);
});

test('rng: next() in [0,1), roughly uniform', () => {
  const rng = BR.createRng(20261217);
  let sum = 0;
  const N = 20000;
  for (let i = 0; i < N; i++) {
    const v = rng.next();
    assert.ok(v >= 0 && v < 1, `next()=${v} in [0,1)`);
    sum += v;
  }
  const mean = sum / N;
  assert.ok(mean > 0.47 && mean < 0.53, `mean ${mean.toFixed(3)} ~0.5`);
});

test('rng: range/int/pick/chance respect bounds', () => {
  const rng = BR.createRng(777);
  for (let i = 0; i < 5000; i++) {
    const r = rng.range(10, 20);
    assert.ok(r >= 10 && r <= 20, `range ${r}`);
    const n = rng.int(3, 7);
    assert.ok(Number.isInteger(n) && n >= 3 && n <= 7, `int ${n}`);
  }
  const arr = ['a', 'b', 'c'];
  for (let i = 0; i < 200; i++) assert.ok(arr.includes(rng.pick(arr)));
  for (let i = 0; i < 200; i++) {
    assert.equal(rng.chance(0), false, 'chance(0) never');
    assert.equal(rng.chance(1), true, 'chance(1) always');
  }
  // int should actually cover its range over many draws
  const seen = new Set();
  const rng2 = BR.createRng(99);
  for (let i = 0; i < 2000; i++) seen.add(rng2.int(0, 4));
  assert.equal(seen.size, 5, 'int covers all values 0..4');
});

test('collide: circleHit overlap / miss / tangent', () => {
  assert.equal(BR.circleHit(0, 0, 10, 5, 0, 10), true, 'overlapping');
  assert.equal(BR.circleHit(0, 0, 10, 100, 0, 10), false, 'far apart');
  assert.equal(BR.circleHit(0, 0, 10, 25, 0, 10), false, 'gap of 5');
  assert.equal(BR.circleHit(0, 0, 10, 0, 0, 1), true, 'concentric');
});

test('collide: entityHitbox is forgiving (shrunk), cow wider than puddle', () => {
  const puddle = { type: 'obstacle', kind: 'puddle', x: 270, y: 1000, r: 34, w: 68, h: 68 };
  const cow = { type: 'obstacle', kind: 'cow', x: 270, y: 1000, r: 34, w: 68, h: 68 };
  const hp = BR.entityHitbox(puddle);
  const hc = BR.entityHitbox(cow);
  assert.ok(hp.r > 0 && hp.r <= puddle.r, `puddle hitbox r=${hp.r} <= entity r=${puddle.r}`);
  assert.ok(hc.r > hp.r, `cow hitbox r=${hc.r} wider than puddle r=${hp.r} at same entity r`);
  assert.ok(Math.abs(hp.x - 270) < 1 && Math.abs(hp.y - 1000) < 1, 'hitbox centred on entity');
});

test('collide: sampleTrail returns point distBehind along recorded path', () => {
  // Straight trail heading +y, head at y=600, points every 6px, d cumulative.
  const trail = [];
  for (let y = 0; y <= 600; y += 6) trail.push({ x: 270, y, d: y });
  const p0 = BR.sampleTrail(trail, 0);
  assert.ok(Math.abs(p0.y - 600) <= 7 && Math.abs(p0.x - 270) <= 1, `0 behind = head (${p0.x},${p0.y})`);
  const p50 = BR.sampleTrail(trail, 50);
  assert.ok(Math.abs(p50.y - 550) <= 7, `50 behind y=${p50.y} ~550`);
  const pFar = BR.sampleTrail(trail, 100000);
  assert.ok(pFar.y >= -1 && pFar.y <= 60, `beyond trail start clamps (y=${pFar.y})`);
  // L-shaped path: arc-length, not straight-line distance.
  const bent = [];
  let d = 0;
  for (let x = 100; x <= 300; x += 5) { bent.push({ x, y: 0, d }); d += 5; }
  for (let y = 5; y <= 200; y += 5) { bent.push({ x: 300, y, d }); d += 5; }
  const behind = BR.sampleTrail(bent, 100); // 100 back from (300,200) -> (300,100)
  assert.ok(Math.abs(behind.x - 300) <= 6 && Math.abs(behind.y - 100) <= 6,
    `bent trail 100 behind = (${behind.x},${behind.y}) ~ (300,100)`);
});
