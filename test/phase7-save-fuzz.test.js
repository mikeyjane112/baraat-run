'use strict';
/* Phase 7 QA: save corruption fuzz + migration preservation.
   Seeded mutations/truncations/wrong-types of v1 (minimal), v2
   (difficulty/lastRun/shop) and v3 (stats/history/daily/city) saves.
   Invariants: load never throws, result is canonical, persist->load
   is idempotent, achievements never double-credit, and mutations
   that don't touch coins/shop/best preserve them exactly. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BR, fakeStorage } = require('./load-br');

function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const V1 = { v: 1, coins: 432, runs: 7, best: { distance: 812, banked: 41, line: 19 },
  missions: { 'bank-25': 25 }, doneMissions: ['bank-25'], muted: true,
  tutorialDone: true };
const V2 = { v: 1, coins: 1234, runs: 21, best: { distance: 1500, banked: 63, line: 27 },
  missions: {}, doneMissions: ['bank-25', 'join-30'], difficulty: 'dhamaka',
  tutorialDone: true,
  lastRun: { distance: 900, banked: 40, coins: 120, maxLine: 22, venues: 3 },
  shop: { owned: ['classic', 'dj', 'dholClassic', 'dholNeon', 'outfitClassic',
      'themeClassic', 'themeGolden'],
    equipped: { character: 'dj', dhol: 'dholNeon', outfit: 'outfitClassic',
      theme: 'themeGolden' },
    upgrades: { magnet: 2, mood: 1, blast: 0, revive: 1, coin: 3 } } };
function v3Save() {
  const s = BR.defaultSave();
  s.coins = 987; s.runs = 33;
  s.best = { distance: 2100, banked: 88, line: 30 };
  s.shop.owned.push('queen');
  s.shop.equipped.character = 'queen';
  s.shop.upgrades.magnet = 4;
  s.stats.totalBanked = 640; s.stats.totalCoinsEarned = 5000;
  s.stats.bestLine = 30; s.stats.bestVenues = 5; s.stats.bestTier = 3;
  s.city = 'jaipur';
  s.daily = { lastDate: '2026-12-17', streak: 4, freezeWeek: '2026-W51',
    best: { dateKey: '2026-12-16', banked: 55, coins: 180, distance: 900 },
    missionDate: '2026-12-17', plays: 9 };
  s.achievements.unlocked = { 'first-bank': '2026-12-01', 'line-30': '2026-12-10' };
  s.history = [{ dateKey: '2026-12-17', distance: 900, banked: 55, coins: 180,
    maxLine: 24, tier: 'Full Baraat', city: 'jaipur', daily: true }];
  s.festival = 'diwali';
  return s;
}
const BASES = [V1, V2, v3Save()];

function loadRaw(raw) {
  return BR.loadSave(fakeStorage({ [BR.SAVE_KEY]: raw }));
}
function assertCanonical(save, ctx) {
  assert.equal(save.v, 1, ctx);
  for (const k of ['distance', 'banked', 'line']) {
    assert.ok(Number.isInteger(save.best[k]) && save.best[k] >= 0,
      `${ctx}: best.${k}=${save.best[k]}`);
  }
  assert.ok(Number.isInteger(save.coins) && save.coins >= 0 && save.coins <= 1e9,
    `${ctx}: coins=${save.coins}`);
  assert.ok(Number.isInteger(save.runs) && save.runs >= 0, `${ctx}: runs`);
  const starters = Object.values(BR.SHOP_STARTERS);
  for (const id of starters) assert.ok(save.shop.owned.includes(id), `${ctx}: starter ${id}`);
  assert.equal(new Set(save.shop.owned).size, save.shop.owned.length, `${ctx}: owned unique`);
  for (const id of save.shop.owned) {
    const item = BR.shopItem(id);
    assert.ok(item && item.cat !== 'upgrade', `${ctx}: owned ${id} known non-upgrade`);
  }
  for (const cat of ['character', 'dhol', 'outfit', 'theme']) {
    const item = BR.shopItem(save.shop.equipped[cat]);
    assert.ok(item && item.cat === cat && save.shop.owned.includes(item.id),
      `${ctx}: equipped ${cat}=${save.shop.equipped[cat]}`);
  }
  for (const [key, lvl] of Object.entries(save.shop.upgrades)) {
    assert.ok(Number.isInteger(lvl) && lvl >= 0 && lvl <= 5, `${ctx}: upgrade ${key}=${lvl}`);
  }
  for (const [k, v] of Object.entries(save.stats)) {
    assert.ok(typeof v === 'number' && Number.isFinite(v) && v >= 0, `${ctx}: stats.${k}=${v}`);
  }
  assert.ok(save.history.length <= 5, `${ctx}: history capped`);
  for (let i = 1; i < save.history.length; i++) {
    assert.ok(save.history[i - 1].banked >= save.history[i].banked, `${ctx}: history sorted`);
  }
  assert.ok(BR.cityById(save.city), `${ctx}: city ${save.city}`);
  assert.ok(['auto', 'off', 'diwali', 'holi', 'monsoon'].includes(save.festival), ctx);
  assert.ok(['chill', 'baraat', 'dhamaka'].includes(save.difficulty), ctx);
  const knownAch = new Set(BR.ACHIEVEMENTS.map((a) => a.id));
  for (const id of Object.keys(save.achievements.unlocked)) {
    assert.ok(knownAch.has(id), `${ctx}: achievement ${id} known`);
  }
  if (save.daily.lastDate !== null) {
    assert.match(save.daily.lastDate, /^\d{4}-\d{2}-\d{2}$/, ctx);
    assert.equal(BR.dailySeed(save.daily.lastDate) > 0, true, ctx);
  }
  if (save.daily.freezeWeek !== null) {
    assert.match(save.daily.freezeWeek, /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/, ctx);
  }
}

test('phase7 save fuzz: 4000 seeded mutations/truncations never throw, stay canonical + idempotent', () => {
  const rand = rng(0xBAA7);
  const junk = [null, true, false, 'lots', '500', '', -5, 0, 1e308, NaN, Infinity,
    [], [1, 2], {}, { x: 1 }, '2026-02-30', '2026-13-01', 'garbage', 33.7, 1e9 + 5];
  function mutateValue(v, depth) {
    const r = rand();
    if (r < 0.18) return junk[Math.floor(rand() * junk.length)];
    if (Array.isArray(v)) {
      const out = v.slice();
      if (out.length && rand() < 0.7) out[Math.floor(rand() * out.length)] =
        mutateValue(out[Math.floor(rand() * out.length)], depth + 1);
      if (rand() < 0.2) out.push(junk[Math.floor(rand() * junk.length)]);
      if (rand() < 0.15) out.length = Math.floor(rand() * (out.length + 1));
      return out;
    }
    if (v && typeof v === 'object' && depth < 4) {
      const out = { ...v };
      const keys = Object.keys(out);
      const n = 1 + Math.floor(rand() * 3);
      for (let i = 0; i < n && keys.length; i++) {
        const k = keys[Math.floor(rand() * keys.length)];
        if (rand() < 0.15) delete out[k];
        else out[k] = mutateValue(out[k], depth + 1);
      }
      if (rand() < 0.1) out['junk' + Math.floor(rand() * 99)] = junk[Math.floor(rand() * junk.length)];
      return out;
    }
    if (typeof v === 'number' && rand() < 0.5) return v * (rand() * 4 - 1);
    return v;
  }
  let loaded = 0;
  for (let i = 0; i < 4000; i++) {
    const base = BASES[i % BASES.length];
    let raw;
    const mode = rand();
    if (mode < 0.55) {
      raw = JSON.stringify(mutateValue(JSON.parse(JSON.stringify(base)), 0));
    } else if (mode < 0.8) { // truncation at a random point
      const s = JSON.stringify(base);
      raw = s.slice(0, Math.floor(rand() * s.length));
    } else { // random char flips in the JSON text
      const s = JSON.stringify(base).split('');
      const flips = 1 + Math.floor(rand() * 6);
      for (let f = 0; f < flips; f++) {
        s[Math.floor(rand() * s.length)] = '0123456789{}[]",:truefalsn.x- '[Math.floor(rand() * 28)];
      }
      raw = s.join('');
    }
    let save;
    assert.doesNotThrow(() => { save = loadRaw(raw); }, `iter ${i} raw=${raw.slice(0, 120)}`);
    assertCanonical(save, `iter ${i}`);
    // persist -> reload must be a fixed point (no field decays per cycle)
    const store = fakeStorage();
    assert.equal(BR.persistSave(store, save), true, `iter ${i} persist`);
    const reloaded = BR.loadSave(store);
    assert.deepEqual(reloaded, save, `iter ${i} persist/load idempotent`);
    // achievements credit at most once, even on a corrupted save
    const before = save.coins;
    const first = BR.checkAchievements(save, '2026-12-18');
    const afterFirst = save.coins;
    assert.ok(afterFirst >= before, `iter ${i} achievement credit non-negative`);
    assert.deepEqual(BR.checkAchievements(save, '2026-12-18'), [],
      `iter ${i} second checkAchievements must unlock nothing`);
    assert.equal(save.coins, afterFirst, `iter ${i} no double achievement credit`);
    assert.ok(Array.isArray(first));
    loaded++;
  }
  assert.equal(loaded, 4000);
});

test('phase7 save: v1/v2/v3 migration preserves coins, owned, best exactly', () => {
  for (const base of BASES) {
    const save = loadRaw(JSON.stringify(base));
    assert.equal(save.coins, base.coins);
    assert.deepEqual(save.best, base.best);
    if (base.shop) {
      for (const id of base.shop.owned) assert.ok(save.shop.owned.includes(id), id);
      assert.deepEqual(save.shop.equipped, base.shop.equipped);
      assert.deepEqual(save.shop.upgrades, base.shop.upgrades);
    }
  }
  // Mutations elsewhere must not disturb coins/owned/best.
  const rand = rng(1234);
  for (let i = 0; i < 300; i++) {
    const base = JSON.parse(JSON.stringify(BASES[i % BASES.length]));
    const keep = { coins: base.coins, best: base.best,
      owned: base.shop ? base.shop.owned.slice() : null };
    for (const k of ['muted', 'festival', 'difficulty', 'history', 'daily',
      'achievements', 'stats', 'missions', 'doneMissions', 'city', 'lastRun']) {
      if (rand() < 0.6) base[k] = [null, 'junk', -1, [], {}][Math.floor(rand() * 5)];
    }
    const save = loadRaw(JSON.stringify(base));
    assert.equal(save.coins, keep.coins, `iter ${i} coins preserved`);
    assert.deepEqual(save.best, keep.best, `iter ${i} best preserved`);
    if (keep.owned) for (const id of keep.owned) assert.ok(save.shop.owned.includes(id));
  }
});

test('phase7 regression: corrupted achievement stamp cannot re-credit after persist', () => {
  // Was: {unlocked:{'first-bank':'garbage'}} -> {id:null} -> next
  // sanitize dropped the key -> reward paid again on every cycle.
  for (const stamp of ['garbage', true, null, 0, '2026-02-30']) {
    const save = loadRaw(JSON.stringify({ v: 1, coins: 0,
      stats: { totalBanked: 5 },
      achievements: { unlocked: { 'first-bank': stamp } } }));
    assert.ok('first-bank' in save.achievements.unlocked, `stamp ${stamp} kept`);
    const store = fakeStorage();
    BR.persistSave(store, save);
    const reloaded = BR.loadSave(store);
    assert.ok('first-bank' in reloaded.achievements.unlocked, 'survives persist');
    assert.deepEqual(BR.checkAchievements(reloaded, '2026-12-18'), []);
    assert.equal(reloaded.coins, 0, 'no re-credit');
  }
});

test('phase7 regression: achievementProgress never throws on garbage shapes', () => {
  for (const save of [
    { stats: {}, best: {}, daily: {}, shop: {}, achievements: { unlocked: 'x' } },
    { stats: {}, best: {}, daily: {}, shop: {}, achievements: { unlocked: 5 } },
    { stats: 'x', best: 5, daily: [], shop: 'y', achievements: null },
    null, undefined, 42, 'save',
  ]) {
    let out;
    assert.doesNotThrow(() => { out = BR.achievementProgress(save); });
    assert.equal(out.length, BR.ACHIEVEMENTS.length);
  }
});

test('phase7 regression: impossible calendar dates and freeze weeks are rejected at load', () => {
  const save = loadRaw(JSON.stringify({ v: 1,
    daily: { lastDate: '2026-02-30', streak: 5, freezeWeek: 'garbage!!',
      missionDate: '2026-13-01',
      best: { dateKey: '2026-02-30', banked: 50, coins: 9, distance: 900 } },
    history: [{ dateKey: '2026-02-30', banked: 9 }] }));
  assert.equal(save.daily.lastDate, null);
  assert.equal(save.daily.missionDate, null);
  assert.equal(save.daily.freezeWeek, null);
  assert.equal(save.daily.best.dateKey, null);
  assert.equal(save.daily.best.banked, 50, 'best numbers kept, only stamp healed');
  assert.equal(save.history[0].dateKey, null);
  const leap = loadRaw(JSON.stringify({ v: 1, daily: { lastDate: '2028-02-29' } }));
  assert.equal(leap.daily.lastDate, '2028-02-29', 'real leap day kept');
});

test('phase7 regression: fractional/huge/wrong-type coins, best, runs sanitize whole + capped', () => {
  const save = loadRaw(JSON.stringify({ v: 1, coins: 1e308, runs: 1e308,
    best: { distance: 1e308, banked: 55.9, line: 12.5 } }));
  assert.equal(save.coins, 1e9);
  assert.equal(save.runs, 1e9);
  assert.equal(save.best.distance, 1e9);
  assert.equal(save.best.banked, 55);
  assert.equal(save.best.line, 12);
  for (const coins of ['500', true, [500], null, -10]) {
    assert.equal(loadRaw(JSON.stringify({ v: 1, coins })).coins, 0,
      `coins=${JSON.stringify(coins)} -> 0`);
  }
  assert.equal(loadRaw(JSON.stringify({ v: 1, coins: 33.7 })).coins, 33);
});

test('phase7 regression: wrong-type version is not trusted, missing version migrates', () => {
  assert.equal(loadRaw(JSON.stringify({ v: '1', coins: 500 })).coins, 0);
  assert.equal(loadRaw(JSON.stringify({ v: 1.5, coins: 500 })).coins, 0);
  assert.equal(loadRaw(JSON.stringify({ coins: 500 })).coins, 500);
});

test('phase7 regression: applyRunToSave floors fractional run stats', () => {
  const save = BR.defaultSave();
  BR.applyRunToSave(save, { distance: 100.9, banked: 10.9, coins: 33.7,
    maxLine: 5.5, venues: 1.9, joined: 12.9 });
  assert.ok(Number.isInteger(save.coins), `coins ${save.coins} whole`);
  assert.deepEqual(save.best, { distance: 100, banked: 10, line: 5 });
  assert.equal(save.stats.totalBanked, 10);
  assert.equal(save.history[0].coins, 33);
});

test('phase7 save: hostile storage shapes never throw', () => {
  const throwing = { getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('quota'); } };
  assert.doesNotThrow(() => BR.loadSave(throwing));
  assert.equal(BR.persistSave(throwing, BR.defaultSave()), false);
  assert.equal(BR.persistSave(fakeStorage(), []), false, 'array save rejected');
  assert.equal(BR.persistSave(fakeStorage(), null), false);
  for (const raw of ['', 'null', '42', '"x"', '[1,2]', '{', 'undefined']) {
    assertCanonical(loadRaw(raw), `raw=${raw}`);
  }
});
