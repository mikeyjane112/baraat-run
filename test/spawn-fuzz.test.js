'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BR, entity, freshRun, stepFor } = require('./load-br');

test('spawn: makeChunk shape, entities inside street and chunk band', () => {
  const C = BR.CONFIG;
  const rng = BR.createRng(31337);
  for (let i = 0; i < 50; i++) {
    const y0 = i * 1000;
    const chunk = BR.makeChunk(rng, i, y0, (i % 5) / 4);
    assert.ok(chunk && Array.isArray(chunk.entities), 'chunk.entities array');
    assert.ok(Number.isFinite(chunk.height) && chunk.height > 0, 'chunk.height > 0');
    for (const e of chunk.entities) {
      // v2: 'gate' choice-gate entities join the v1 types.
      assert.ok(['dancer', 'obstacle', 'pickup', 'venue', 'gate'].includes(e.type), `entity type ${e.type}`);
      assert.ok(e.x >= 0 && e.x <= C.W, `entity x=${e.x} on screen width`);
      assert.ok(e.y >= y0 - 80 && e.y <= y0 + chunk.height + 80,
        `entity y=${e.y} within chunk [${y0}, ${y0 + chunk.height}]`);
      if (e.type === 'obstacle') {
        // v2: scooter/barrel/shifter moving hazards join the v1 obstacles.
        assert.ok(['puddle', 'barricade', 'cow', 'scooter', 'barrel', 'shifter'].includes(e.kind), `obstacle kind ${e.kind}`);
      }
      if (e.type === 'dancer') {
        // v2 dancer kinds (null tolerated for v1-style plain dancers).
        assert.ok(e.kind == null || ['normal', 'kid', 'aunty', 'vip', 'uncle'].includes(e.kind),
          `dancer kind ${e.kind}`);
      }
      if (e.type === 'gate') {
        assert.ok(['dancers', 'coins', 'magnet', 'shield'].includes(e.kind), `gate kind ${e.kind}`);
        assert.ok(e.side === -1 || e.side === 1, `gate side ${e.side}`);
        assert.ok(e.pairId != null, 'gate has pairId');
      }
      if (e.type === 'pickup') {
        // v2: shield pickup joins garland/chai/dj.
        assert.ok(['garland', 'chai', 'dj', 'shield'].includes(e.kind), `pickup kind ${e.kind}`);
      }
    }
  }
});

test('spawn: makeChunk is seeded/deterministic', () => {
  const a = BR.makeChunk(BR.createRng(4242), 7, 5000, 0.6);
  const b = BR.makeChunk(BR.createRng(4242), 7, 5000, 0.6);
  const shape = (chunk) => chunk.entities.map((e) => [e.type, e.kind, Math.round(e.x), Math.round(e.y)]);
  assert.deepEqual(shape(a), shape(b), 'same seed+index+difficulty -> same chunk');
  assert.equal(a.height, b.height);
});

test('spawn: validateChunk rejects a full-width wall, accepts empty chunk', () => {
  assert.equal(BR.validateChunk([], 0, 800), true, 'empty chunk passable');
  const wall = [];
  for (let x = 40; x <= 500; x += 46) {
    wall.push(entity('obstacle', 'barricade', x, 400, { r: 40, w: 80, h: 60 }));
  }
  assert.equal(BR.validateChunk(wall, 0, 800), false,
    'solid wall across street must be unsolvable (validator not vacuous)');
  // Wall with one clear gap is passable.
  const gapped = wall.filter((e) => Math.abs(e.x - 270) > 60);
  assert.equal(BR.validateChunk(gapped, 0, 800), true, 'wall with gap passable');
});

test('spawn: FAIRNESS FUZZ — 10,000 chunks all validate (headline gate)', (t) => {
  const difficulties = [0, 0.2, 0.4, 0.6, 0.8, 1];
  const SEEDS = 100;
  const PER_SEED = 100;
  let checked = 0;
  let obstacles = 0;
  const failures = [];
  const t0 = Date.now();
  for (let s = 0; s < SEEDS; s++) {
    const rng = BR.createRng(1000 + s * 7919);
    let y0 = 0;
    for (let i = 0; i < PER_SEED; i++) {
      const difficulty = difficulties[(s + i) % difficulties.length];
      const chunk = BR.makeChunk(rng, i, y0, difficulty);
      obstacles += chunk.entities.filter((e) => e.type === 'obstacle').length;
      if (!BR.validateChunk(chunk.entities, y0, chunk.height)) {
        failures.push({ seed: 1000 + s * 7919, chunkIndex: i, y0, difficulty,
          obstacles: chunk.entities.filter((e) => e.type === 'obstacle')
            .map((e) => `${e.kind}@${Math.round(e.x)},${Math.round(e.y)}`) });
        if (failures.length >= 5) break;
      }
      checked++;
      y0 += chunk.height;
    }
    if (failures.length >= 5) break;
  }
  const ms = Date.now() - t0;
  t.diagnostic(`fuzz: ${checked} chunks, ${obstacles} obstacles, ${ms}ms`);
  assert.equal(checked, SEEDS * PER_SEED, 'all 10,000 chunks generated');
  assert.ok(obstacles > 1000, `fuzz actually exercised obstacles (${obstacles})`);
  assert.deepEqual(failures, [], `unsolvable chunks: ${JSON.stringify(failures)}`);
  assert.ok(ms < 60000, `fuzz runtime ${ms}ms < 60s`);
});

test('spawn: spawnAhead fills ahead, places venues, prunes behind', () => {
  const { state } = freshRun();
  // freshRun already started; run 20s of sim with no steering and confirm
  // the world keeps materialising ahead without unbounded growth.
  stepFor(state, 20, {});
  assert.ok(state.mode === 'playing' || state.mode === 'revive' || state.mode === 'over');
  assert.ok(state.entities.length < 600,
    `entity count bounded (${state.entities.length}) — pruning works`);
  const behind = state.entities.filter((e) => e.y < state.player.y - 900);
  assert.equal(behind.length, 0, 'nothing left far behind player');
  if (state.mode === 'playing') {
    assert.ok(state.spawnY >= state.player.y + 1000,
      `spawned ahead: spawnY-player.y=${Math.round(state.spawnY - state.player.y)}`);
  }
});
