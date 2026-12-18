'use strict';
/* V3 contract tests (Phase 4): cities, achievements, lifetime stats /
   history, and save migration/sanitizing. Written to ARCHITECTURE.md
   "V3 CONTRACT"; thresholds/targets are read from BR.CITIES /
   BR.ACHIEVEMENTS, never hardcoded. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BR, fakeStorage, missingOptional } = require('./load-br');

function needApi(name) {
  assert.equal(typeof BR[name], 'function',
    `BR.${name} missing — ${missingOptional.includes('meta')
      ? 'src/meta.js not landed yet' : 'owning module landed without it'} (V3 CONTRACT)`);
  return BR[name];
}
const STAT_KEYS = ['totalBanked', 'totalCoinsEarned', 'totalCoinsSpent',
  'playtimeSec', 'bestLine', 'cowNearMisses', 'onBeats', 'blasts'];
const load = (obj) => BR.loadSave(fakeStorage(
  { [BR.SAVE_KEY]: typeof obj === 'string' ? obj : JSON.stringify(obj) }));

function assertV3Defaults(save, label) {
  assert.ok(save.stats && typeof save.stats === 'object', `${label}: save.stats`);
  for (const k of STAT_KEYS) {
    assert.ok(Number.isFinite(save.stats[k]) && save.stats[k] >= 0,
      `${label}: stats.${k} sanitized number, got ${save.stats[k]}`);
  }
  assert.ok(Array.isArray(save.history), `${label}: save.history array`);
  assert.ok(typeof save.city === 'string' && save.city.length > 0, `${label}: save.city`);
  assert.ok(save.achievements && save.achievements.unlocked &&
    typeof save.achievements.unlocked === 'object', `${label}: achievements.unlocked`);
  assert.ok(save.daily && typeof save.daily === 'object', `${label}: save.daily`);
  assert.ok(Number.isFinite(save.daily.streak) && save.daily.streak >= 0,
    `${label}: daily.streak`);
  assert.ok(Number.isFinite(save.daily.plays) && save.daily.plays >= 0,
    `${label}: daily.plays`);
  assert.ok(['auto', 'off', 'diwali', 'holi', 'monsoon'].includes(save.festival),
    `${label}: save.festival valid, got ${save.festival}`);
}

// ---------- cities ----------

test('v3 city: CITIES lists the five contract cities, Mumbai free, thresholds rising', () => {
  assert.ok(Array.isArray(BR.CITIES), 'BR.CITIES missing (config.js, V3 CONTRACT)');
  assert.deepEqual(BR.CITIES.map((c) => c.id),
    ['mumbai', 'delhi', 'jaipur', 'kolkata', 'bengaluru']);
  assert.equal(BR.CITIES[0].unlockBanked, 0, 'Mumbai unlocked at 0');
  for (let i = 0; i < BR.CITIES.length; i++) {
    const c = BR.CITIES[i];
    assert.ok(typeof c.name === 'string' && c.name.length > 0, `${c.id} name`);
    assert.ok(Array.isArray(c.signs) && c.signs.length >= 2 &&
      c.signs.every((s) => typeof s === 'string' && s.length > 0), `${c.id} signs`);
    assert.ok(c.sky && c.accent, `${c.id} sky/accent palette`);
    const kinds = ['puddle', 'barricade', 'cow', 'scooter', 'barrel', 'shifter'];
    const emphasisOk = kinds.includes(c.emphasis) ||
      (c.emphasis && typeof c.emphasis === 'object' &&
        Object.entries(c.emphasis).every(([k, v]) =>
          kinds.includes(k) && Number.isFinite(v) && v >= 0));
    assert.ok(emphasisOk, `${c.id} emphasis is an obstacle kind or kind weights`);
    if (i > 0) {
      assert.ok(c.unlockBanked > BR.CITIES[i - 1].unlockBanked,
        `${c.id} unlock threshold rises (${c.unlockBanked})`);
    }
  }
});

test('v3 city: unlock by lifetime totalBanked, equipCity rejects locked', () => {
  const cityById = needApi('cityById');
  const cityUnlocked = needApi('cityUnlocked');
  const equipCity = needApi('equipCity');
  assert.equal(cityById('mumbai').id, 'mumbai');
  assert.ok(!cityById('atlantis'), 'unknown city -> falsy');
  const save = BR.defaultSave();
  assert.equal(save.city, 'mumbai', 'default city');
  assert.equal(cityUnlocked(save, 'mumbai'), true, 'Mumbai unlocked at 0 banked');
  for (const c of BR.CITIES.slice(1)) {
    assert.equal(cityUnlocked(save, c.id), false, `${c.id} locked on fresh save`);
    save.stats.totalBanked = c.unlockBanked - 1;
    assert.equal(cityUnlocked(save, c.id), false, `${c.id} locked 1 short`);
    save.stats.totalBanked = c.unlockBanked;
    assert.equal(cityUnlocked(save, c.id), true, `${c.id} unlocks at threshold`);
  }
  const fresh = BR.defaultSave();
  assert.equal(equipCity(fresh, 'delhi'), false, 'cannot equip a locked city');
  assert.equal(fresh.city, 'mumbai', 'failed equip leaves city unchanged');
  assert.equal(equipCity(fresh, 'atlantis'), false, 'unknown city rejected');
  fresh.stats.totalBanked = cityById('delhi').unlockBanked;
  assert.equal(equipCity(fresh, 'delhi'), true);
  assert.equal(fresh.city, 'delhi');
  assert.equal(equipCity(fresh, 'mumbai'), true, 'can always go home');
});

test('v3 city: save migration defaults/sanitizes city, keeps an unlocked one', () => {
  assert.equal(load({ v: 1, coins: 5 }).city, 'mumbai', 'old save -> Mumbai');
  assert.equal(load({ v: 1, city: 'atlantis' }).city, 'mumbai', 'corrupt city');
  assert.equal(load({ v: 1, city: 42 }).city, 'mumbai', 'non-string city');
  const jaipur = BR.CITIES.find((c) => c.id === 'jaipur');
  const kept = load({ v: 1, city: 'jaipur',
    stats: { totalBanked: jaipur.unlockBanked } });
  assert.equal(kept.city, 'jaipur', 'unlocked equipped city survives load');
  assert.equal(kept.stats.totalBanked, jaipur.unlockBanked);
  const locked = load({ v: 1, city: 'jaipur', stats: { totalBanked: 0 } });
  assert.equal(locked.city, 'mumbai',
    'equipped-but-locked city falls back (defensive sanitize)');
});

// ---------- achievements ----------

test('v3 achievements: catalogue >=10, unique ids, well-formed', () => {
  assert.ok(Array.isArray(BR.ACHIEVEMENTS) && BR.ACHIEVEMENTS.length >= 10,
    `BR.ACHIEVEMENTS >=10 (config.js), got ${BR.ACHIEVEMENTS && BR.ACHIEVEMENTS.length}`);
  const ids = new Set();
  for (const a of BR.ACHIEVEMENTS) {
    assert.ok(!ids.has(a.id), `duplicate achievement id ${a.id}`);
    ids.add(a.id);
    assert.ok(a.name && a.desc && a.metric, `${a.id} name/desc/metric`);
    assert.ok(Number.isFinite(a.target) && a.target > 0, `${a.id} target`);
    assert.ok(Number.isFinite(a.reward) && a.reward >= 0, `${a.id} reward`);
  }
});

function maxedSave() {
  const save = BR.defaultSave();
  for (const k of STAT_KEYS) save.stats[k] = 100000;
  Object.assign(save.stats, { bestTier: 99, bestVenues: 99, venues: 999 });
  save.best = { distance: 99999, banked: 999, line: 99 };
  save.runs = 999;
  save.daily = { lastDate: '2026-12-18', streak: 99, freezeWeek: null,
    best: { dateKey: '2026-12-18', banked: 99, coins: 999, distance: 9999 },
    missionDate: '2026-12-18', plays: 99 };
  if (Array.isArray(BR.SHOP_ITEMS)) {
    save.shop.owned = BR.SHOP_ITEMS.filter((i) => i.cat !== 'upgrade')
      .map((i) => i.id);
  }
  return save;
}

test('v3 achievements: checkAchievements unlocks once and pays reward once', () => {
  const checkAchievements = needApi('checkAchievements');
  const fresh = BR.defaultSave();
  assert.deepEqual(checkAchievements(fresh), [], 'nothing unlocked on a fresh save');
  assert.equal(fresh.coins, 0);
  const save = maxedSave();
  save.coins = 7;
  const newly = checkAchievements(save);
  assert.ok(Array.isArray(newly) && newly.length >= 6,
    `maxed stats unlock most achievements (got ${newly.length}/${BR.ACHIEVEMENTS.length})`);
  const paid = newly.reduce((sum, a) => sum + (a.reward || 0), 0);
  assert.equal(save.coins, 7 + paid, 'coins credited exactly the rewards');
  for (const a of newly) {
    assert.ok(save.achievements.unlocked[a.id],
      `${a.id} recorded in achievements.unlocked`);
  }
  const again = checkAchievements(save);
  assert.deepEqual(again, [], 'second check unlocks nothing new');
  assert.equal(save.coins, 7 + paid, 'rewards are not paid twice');
});

test('v3 achievements: achievementProgress covers every id with sane values', () => {
  const achievementProgress = needApi('achievementProgress');
  const entriesOf = (p) => {
    if (Array.isArray(p)) return p.map((e) => [e && e.id, e]);
    if (p && typeof p === 'object') return Object.entries(p);
    return [];
  };
  const valueOf = (e) => (typeof e === 'number' ? e
    : e && (e.progress ?? e.current ?? e.value ?? e.count));
  const fresh = entriesOf(achievementProgress(BR.defaultSave()));
  assert.ok(fresh.length >= BR.ACHIEVEMENTS.length,
    `progress covers the catalogue (${fresh.length} entries)`);
  const byId = new Map(fresh);
  for (const a of BR.ACHIEVEMENTS) {
    assert.ok(byId.has(a.id), `progress entry for ${a.id}`);
    const v = valueOf(byId.get(a.id));
    assert.ok(Number.isFinite(v) && v >= 0, `${a.id} progress numeric >=0, got ${v}`);
  }
  const maxed = new Map(entriesOf(achievementProgress(maxedSave())));
  const doneCount = BR.ACHIEVEMENTS.filter((a) => {
    const e = maxed.get(a.id);
    const v = valueOf(e);
    return (e && (e.unlocked || e.done || e.complete)) ||
      v >= a.target || v === 1; // raw count, or 0..1 ratio
  }).length;
  assert.ok(doneCount >= 6,
    `maxed save shows most achievements complete (${doneCount}/${BR.ACHIEVEMENTS.length})`);
});

// ---------- applyRunToSave: stats + history ----------

const runStats = (over) => Object.assign({
  distance: 500, banked: 20, coins: 50, maxLine: 12, venues: 2, joined: 20,
  nearMisses: 3, blasts: 4, onBeats: 2, cowNearMisses: 1,
  playtime: 120, time: 120, tier: 'Baraat', city: 'mumbai', daily: false,
  dateKey: '2026-12-18',
}, over || {});

test('v3 stats: applyRunToSave folds a run into lifetime stats and history', () => {
  const save = BR.defaultSave();
  const out = BR.applyRunToSave(save, runStats());
  assert.ok(Array.isArray(out.completed), 'returns completed missions');
  assert.ok(Number.isFinite(out.coinsEarned), 'returns coinsEarned');
  assert.ok(Array.isArray(out.achievements), 'returns newly unlocked achievements');
  assert.equal(save.stats.totalBanked, 20);
  assert.ok(save.stats.totalCoinsEarned >= 50, 'run coins counted as earned');
  assert.equal(save.stats.bestLine, 12);
  assert.equal(save.stats.cowNearMisses, 1);
  assert.equal(save.stats.onBeats, 2);
  assert.equal(save.stats.blasts, 4);
  assert.equal(save.stats.playtimeSec, 120);
  assert.equal(save.history.length, 1);
  const h = save.history[0];
  assert.equal(h.banked, 20);
  assert.equal(h.distance, 500);
  assert.equal(h.coins, 50);
  assert.equal(h.maxLine, 12);
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(h.dateKey), `history dateKey, got ${h.dateKey}`);
  // Second, smaller run: totals accumulate, bests hold.
  BR.applyRunToSave(save, runStats({ banked: 5, coins: 10, maxLine: 6,
    distance: 200, playtime: 60, time: 60, onBeats: 1, blasts: 1,
    cowNearMisses: 0 }));
  assert.equal(save.stats.totalBanked, 25);
  assert.equal(save.stats.bestLine, 12, 'bestLine is a max, not a sum');
  assert.equal(save.stats.onBeats, 3);
  assert.equal(save.stats.playtimeSec, 180);
  assert.equal(save.runs, 2);
});

test('v3 stats: history keeps the top 5 runs, sorted best-first', () => {
  const save = BR.defaultSave();
  // banked/distance/coins correlated so any sane "top" ranking agrees.
  for (const banked of [10, 50, 30, 70, 20, 60, 40]) {
    BR.applyRunToSave(save, runStats({ banked, distance: banked * 10,
      coins: banked * 2, maxLine: banked }));
  }
  assert.equal(save.history.length, 5, 'history capped at 5');
  assert.deepEqual(save.history.map((h) => h.banked), [70, 60, 50, 40, 30],
    'top 5 by banked, best first, weakest dropped');
});

// ---------- migration / corrupt saves / persist ----------

test('v3 save: minimal v1 save migrates with v3 defaults, old fields preserved', () => {
  const save = load({ v: 1, best: { distance: 100, banked: 9, line: 7 },
    coins: 123, runs: 4, missions: {}, doneMissions: [], muted: true,
    reducedMotion: false, tutorialDone: true });
  assert.equal(save.coins, 123);
  assert.deepEqual(save.best, { distance: 100, banked: 9, line: 7 });
  assert.equal(save.runs, 4);
  assert.equal(save.muted, true);
  assert.equal(save.difficulty, 'baraat');
  assert.equal(save.city, 'mumbai');
  assert.equal(save.festival, 'auto');
  assert.deepEqual(save.history, []);
  assert.deepEqual(save.achievements.unlocked, {});
  assert.equal(save.daily.streak, 0);
  assert.equal(save.daily.plays, 0);
  assert.ok(!save.daily.lastDate, 'no daily played yet');
  assertV3Defaults(save, 'v1 migration');
  // totalBanked/bestLine may be seeded from the old best{} on migration
  // (returning players keep city/achievement credit) — either is
  // contract-valid; every other lifetime stat must start at 0.
  for (const k of STAT_KEYS.filter((x) => x !== 'totalBanked' && x !== 'bestLine')) {
    assert.equal(save.stats[k], 0, `stats.${k} starts 0`);
  }
  assert.ok(save.stats.totalBanked >= 0 && save.stats.bestLine >= 0);
});

test('v3 save: v2 save (difficulty/lastRun/shop) migrates, progress preserved', () => {
  const character = (BR.SHOP_ITEMS || []).find(
    (i) => i.cat === 'character' && i.id !== 'classic');
  const save = load({ v: 1, coins: 321, runs: 9, difficulty: 'dhamaka',
    lastRun: { distance: 800, banked: 21, coins: 90, maxLine: 14, venues: 2 },
    shop: { owned: ['classic', character && character.id].filter(Boolean),
      equipped: { character: character && character.id },
      upgrades: { magnet: 1 } } });
  assert.equal(save.coins, 321);
  assert.equal(save.difficulty, 'dhamaka');
  assert.equal(save.lastRun.banked, 21);
  if (character) {
    assert.ok(save.shop.owned.includes(character.id), 'owned character kept');
    assert.equal(save.shop.equipped.character, character.id);
  }
  assertV3Defaults(save, 'v2 migration');
});

test('v3 save: corrupt v3 fields are sanitized, never throw', () => {
  const validAch = BR.ACHIEVEMENTS && BR.ACHIEVEMENTS[0] && BR.ACHIEVEMENTS[0].id;
  const save = load({ v: 1, coins: -50,
    stats: { totalBanked: -5, totalCoinsEarned: 'lots', bestLine: null,
      playtimeSec: -1, onBeats: '3' },
    history: ['garbage', { banked: 'x', distance: -9 },
      { dateKey: '2026-12-01', distance: 400, banked: 15, coins: 60,
        maxLine: 9, tier: 'Baraat', city: 'mumbai', daily: false }],
    city: 'atlantis',
    achievements: { unlocked: { 'bogus-id': '2026-01-01',
      ...(validAch ? { [validAch]: '2026-01-02' } : {}) } },
    daily: { streak: -3, lastDate: 'not-a-date', plays: 'x',
      best: { banked: -1 }, freezeWeek: {} },
    festival: 'bogus' });
  assertV3Defaults(save, 'corrupt save');
  assert.equal(save.coins, 0);
  assert.equal(save.stats.totalBanked, 0);
  assert.equal(save.daily.streak, 0);
  assert.equal(save.festival, 'auto', 'invalid festival -> auto');
  assert.ok(!('bogus-id' in save.achievements.unlocked),
    'unknown achievement id dropped');
  if (validAch) assert.ok(save.achievements.unlocked[validAch],
    'known achievement unlock kept');
  for (const h of save.history) {
    assert.ok(h && Number.isFinite(h.banked) && h.banked >= 0 &&
      Number.isFinite(h.distance) && h.distance >= 0,
      `history entry sanitized: ${JSON.stringify(h)}`);
  }
  assert.ok(save.history.some((h) => h.banked === 15),
    'the one valid history entry survives');
  const garbage = load('{not json');
  assertV3Defaults(garbage, 'corrupt JSON');
  assert.equal(garbage.coins, 0);
});

test('v3 save: persist/load round-trips v3 fields (stats, history, daily, city)', () => {
  const save = BR.defaultSave();
  BR.applyRunToSave(save, runStats({ banked: 30, distance: 900, coins: 80 }));
  save.city = 'mumbai';
  save.festival = 'diwali';
  save.daily = { lastDate: '2026-12-18', streak: 3, freezeWeek: '2026-W51',
    best: { dateKey: '2026-12-18', banked: 30, coins: 80, distance: 900 },
    missionDate: '2026-12-18', plays: 4 };
  const storage = fakeStorage();
  assert.equal(BR.persistSave(storage, save), true);
  const back = BR.loadSave(storage);
  assert.equal(back.stats.totalBanked, save.stats.totalBanked);
  assert.equal(back.history.length, 1);
  assert.equal(back.history[0].banked, 30);
  assert.equal(back.daily.streak, 3);
  assert.equal(back.daily.plays, 4);
  assert.equal(back.daily.best.banked, 30);
  assert.equal(back.festival, 'diwali');
  assert.deepEqual(Object.keys(back.achievements.unlocked).sort(),
    Object.keys(save.achievements.unlocked).sort());
});
