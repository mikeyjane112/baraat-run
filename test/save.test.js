'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BR, fakeStorage } = require('./load-br');

function assertSaveShape(save, label) {
  assert.equal(save.v, 1, `${label}: v=1`);
  assert.ok(save.best && typeof save.best === 'object', `${label}: best object`);
  for (const k of ['distance', 'banked', 'line']) {
    assert.ok(Number.isFinite(save.best[k]) && save.best[k] >= 0, `${label}: best.${k} finite >=0`);
  }
  assert.ok(Number.isFinite(save.coins) && save.coins >= 0, `${label}: coins`);
  assert.ok(Number.isFinite(save.runs) && save.runs >= 0, `${label}: runs`);
  assert.ok(save.missions && typeof save.missions === 'object' && !Array.isArray(save.missions),
    `${label}: missions map`);
  assert.ok(Array.isArray(save.doneMissions), `${label}: doneMissions array`);
  assert.equal(typeof save.muted, 'boolean', `${label}: muted bool`);
  assert.equal(typeof save.reducedMotion, 'boolean', `${label}: reducedMotion bool`);
  assert.equal(typeof save.tutorialDone, 'boolean', `${label}: tutorialDone bool`);
}

test('save: SAVE_KEY and defaultSave shape', () => {
  assert.equal(BR.SAVE_KEY, 'baraat-run-save-v1');
  const save = BR.defaultSave();
  assertSaveShape(save, 'default');
  assert.equal(save.coins, 0);
  assert.equal(save.runs, 0);
  assert.deepEqual(save.doneMissions, []);
  // defaults are fresh objects, not shared singletons
  const other = BR.defaultSave();
  save.coins = 999; save.best.distance = 999;
  assert.equal(other.coins, 0, 'defaultSave returns independent copy');
  assert.equal(other.best.distance, 0);
});

test('save: loadSave defensive — empty / missing / throwing storage', () => {
  assertSaveShape(BR.loadSave(fakeStorage()), 'empty storage');
  assertSaveShape(BR.loadSave(null), 'null storage');
  assertSaveShape(BR.loadSave(undefined), 'undefined storage');
  const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assertSaveShape(BR.loadSave(throwing), 'throwing storage');
});

test('save: loadSave defensive — corrupt JSON resets to default', () => {
  for (const junk of ['{oops', 'not json', '', '42', '"str"', 'null', '[1,2]', '{"v":1,']) {
    const save = BR.loadSave(fakeStorage({ [BR.SAVE_KEY]: junk }));
    assertSaveShape(save, `corrupt ${JSON.stringify(junk)}`);
    assert.equal(save.coins, 0, `corrupt ${JSON.stringify(junk)}: coins reset`);
  }
});

test('save: loadSave defensive — wrong version resets', () => {
  const raw = JSON.stringify({ v: 999, coins: 500, runs: 12, best: { distance: 9000, banked: 9, line: 9 } });
  const save = BR.loadSave(fakeStorage({ [BR.SAVE_KEY]: raw }));
  assertSaveShape(save, 'wrong version');
  assert.equal(save.coins, 0, 'future-version save not trusted');
  assert.equal(save.best.distance, 0);
});

test('save: loadSave defensive — missing/corrupt fields filled, good fields kept', () => {
  const partial = BR.loadSave(fakeStorage({ [BR.SAVE_KEY]: JSON.stringify({ v: 1, coins: 42 }) }));
  assertSaveShape(partial, 'partial');
  assert.equal(partial.coins, 42, 'valid field preserved');

  const corrupt = BR.loadSave(fakeStorage({
    [BR.SAVE_KEY]: JSON.stringify({
      v: 1, coins: 'lots', runs: -5, best: 'x', missions: [1], doneMissions: 'no',
      muted: 'yes', tutorialDone: 1,
    }),
  }));
  assertSaveShape(corrupt, 'corrupt fields sanitised');
});

test('save: persist/load roundtrip with fake storage', () => {
  const storage = fakeStorage();
  const save = BR.defaultSave();
  save.coins = 321;
  save.runs = 7;
  save.best = { distance: 1234, banked: 56, line: 21 };
  save.muted = true;
  save.tutorialDone = true;
  save.doneMissions = [BR.MISSIONS[0].id];
  save.missions = { [BR.MISSIONS[1].id]: 3 };
  BR.persistSave(storage, save);
  assert.ok(storage.map.has(BR.SAVE_KEY), 'persisted under SAVE_KEY');
  const loaded = BR.loadSave(storage);
  assertSaveShape(loaded, 'roundtrip');
  assert.equal(loaded.coins, 321);
  assert.equal(loaded.runs, 7);
  assert.deepEqual(loaded.best, { distance: 1234, banked: 56, line: 21 });
  assert.equal(loaded.muted, true);
  assert.equal(loaded.tutorialDone, true);
  assert.deepEqual(loaded.doneMissions, [BR.MISSIONS[0].id]);
  assert.equal(loaded.missions[BR.MISSIONS[1].id], 3);
});

test('save: persistSave does not throw on hostile storage', () => {
  const throwing = { getItem() { throw new Error('x'); }, setItem() { throw new Error('quota'); } };
  assert.doesNotThrow(() => BR.persistSave(throwing, BR.defaultSave()));
  assert.doesNotThrow(() => BR.persistSave(null, BR.defaultSave()));
});

test('missions: catalogue >=9, well-formed, unique ids', () => {
  assert.ok(Array.isArray(BR.MISSIONS) && BR.MISSIONS.length >= 9,
    `MISSIONS length ${BR.MISSIONS && BR.MISSIONS.length} >= 9`);
  const ids = new Set();
  for (const m of BR.MISSIONS) {
    assert.ok(m.id && typeof m.id === 'string', 'mission id');
    assert.ok(!ids.has(m.id), `unique id ${m.id}`);
    ids.add(m.id);
    assert.ok(typeof m.text === 'string' && m.text.length > 0, `${m.id} text`);
    assert.ok(Number.isFinite(m.target) && m.target > 0, `${m.id} target > 0`);
    assert.ok(typeof m.metric === 'string' && m.metric.length > 0, `${m.id} metric`);
  }
});

test('missions: activeMissions always 3, excludes completed', () => {
  const save = BR.defaultSave();
  const active = BR.activeMissions(save);
  assert.equal(active.length, 3, 'exactly 3 active');
  assert.equal(new Set(active.map((m) => m.id)).size, 3, 'distinct');

  save.doneMissions = active.map((m) => m.id);
  const next = BR.activeMissions(save);
  assert.equal(next.length, 3, 'still 3 after completing first set');
  for (const m of next) assert.ok(!save.doneMissions.includes(m.id), `${m.id} not already done`);
});

/* Stats object covering every mission metric, so the test does not depend
   on the exact metric vocabulary chosen by save.js. */
function statsFor(value) {
  const stats = {
    distance: value, banked: value, coins: 25, maxLine: value,
    nearMisses: value, venues: value, joined: value,
  };
  for (const m of BR.MISSIONS) stats[m.metric] = Math.max(stats[m.metric] || 0, value);
  return stats;
}

test('missions: applyRunToSave records progress toward active mission', () => {
  const save = BR.defaultSave();
  const target = BR.activeMissions(save)[0];
  const stats = statsFor(0);
  stats.coins = 0;
  stats[target.metric] = Math.max(1, Math.floor(target.target / 2));
  if (target.metric === 'distance') stats.distance = stats[target.metric];
  const before = save.missions[target.id] || 0;
  const result = BR.applyRunToSave(save, stats);
  assert.ok(result && Array.isArray(result.completed), 'returns {completed[]}');
  assert.ok(Number.isFinite(result.coinsEarned), 'returns coinsEarned');
  const progressed = (save.missions[target.id] || 0) > before ||
    result.completed.some((m) => m.id === target.id);
  assert.ok(progressed,
    `progress recorded for ${target.id} (metric ${target.metric}): missions=${JSON.stringify(save.missions)}`);
});

test('missions: applyRunToSave completion awards coins, updates best/runs', () => {
  const save = BR.defaultSave();
  const coinsBefore = save.coins;
  // A strong-but-plausible run that completes exactly the active tier:
  // meet each active mission's target on its metric, nothing else huge.
  // (applyRunToSave may also progress later tiers sharing a metric; they
  // must not complete from this, so the next tier of 3 rotates in.)
  const stats = statsFor(0);
  stats.coins = 25;
  for (const m of BR.activeMissions(save)) {
    stats[m.metric] = Math.max(stats[m.metric] || 0, m.target);
  }
  const result = BR.applyRunToSave(save, stats);
  assert.ok(result.completed.length >= 1,
    `at least one mission completes on a huge run (got ${result.completed.length})`);
  assert.ok(result.coinsEarned > 0, `coinsEarned ${result.coinsEarned} > 0`);
  assert.ok(save.coins > coinsBefore, 'save.coins increased');
  assert.ok(save.coins - coinsBefore >= result.coinsEarned,
    'save credited at least the mission coins');
  for (const m of result.completed) {
    assert.ok(save.doneMissions.includes(m.id), `${m.id} in doneMissions`);
  }
  assert.ok(save.best.distance >= stats.distance,
    `best.distance ${save.best.distance} >= run distance ${stats.distance}`);
  assert.ok(save.runs >= 1, 'runs counted');
  // completed missions rotate out; still 3 active
  const active = BR.activeMissions(save);
  assert.equal(active.length, 3);
  for (const m of active) assert.ok(!save.doneMissions.includes(m.id));
  // applying again does not re-complete the same missions
  const again = BR.applyRunToSave(save, stats);
  for (const m of again.completed) {
    assert.ok(!result.completed.some((c) => c.id === m.id), `${m.id} not double-completed`);
  }
});
