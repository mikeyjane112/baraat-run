'use strict';
/* V3 contract tests (Phase 4): src/meta.js daily / festival / share APIs
   + daily spawn determinism. Written to ARCHITECTURE.md "V3 CONTRACT";
   all dates injected, no Date.now dependence. If meta.js has not landed
   yet these fail per-test with a clear message (load-br keeps the rest
   of the harness alive). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BR, missingOptional } = require('./load-br');

function needApi(name) {
  assert.equal(typeof BR[name], 'function',
    `BR.${name} missing — src/meta.js ${missingOptional.includes('meta')
      ? 'not landed yet' : 'landed but does not export it'} (V3 CONTRACT)`);
  return BR[name];
}
const huge = { banked: 999, coins: 9999, distance: 99999, maxLine: 99,
  venues: 99, nearMisses: 99, joined: 999, blasts: 99, onBeats: 99 };
const run = (banked) => ({ banked, coins: banked * 3, distance: banked * 40 });

// ---------- istDateKey / dailySeed / dailyMission ----------

test('v3 daily: istDateKey flips at IST midnight (18:30Z), not UTC midnight', () => {
  const istDateKey = needApi('istDateKey');
  // Task boundary: 18:29Z is 23:59 IST same day; 18:31Z is next IST day.
  assert.equal(istDateKey(new Date('2026-12-17T18:29:00Z')), '2026-12-17');
  assert.equal(istDateKey(new Date('2026-12-17T18:31:00Z')), '2026-12-18');
  assert.equal(istDateKey(new Date('2026-12-17T18:29:59Z')), '2026-12-17');
  assert.equal(istDateKey(new Date('2026-12-17T18:30:00Z')), '2026-12-18');
  // UTC midnight is already 05:30 IST; year boundary flips in IST first.
  assert.equal(istDateKey(new Date('2026-12-18T00:00:00Z')), '2026-12-18');
  assert.equal(istDateKey(new Date('2025-12-31T18:30:00Z')), '2026-01-01');
  assert.equal(istDateKey(new Date('2026-06-15T12:00:00Z')), '2026-06-15');
});

test('v3 daily: dailySeed is a deterministic uint32 that differs by date', () => {
  const dailySeed = needApi('dailySeed');
  const seeds = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17',
    '2026-12-18', '2026-12-19', '2026-12-20'].map(dailySeed);
  for (const s of seeds) {
    assert.ok(Number.isInteger(s) && s >= 0 && s <= 0xFFFFFFFF,
      `uint32 seed, got ${s}`);
  }
  assert.equal(dailySeed('2026-12-18'), dailySeed('2026-12-18'), 'deterministic');
  assert.equal(new Set(seeds).size, seeds.length,
    `a week of dailies must not collide: ${seeds.join(',')}`);
  assert.notEqual(dailySeed('2026-12-18'), dailySeed('2027-12-18'));
});

test('v3 daily: dailyMission deterministic, well-formed, varies over time', () => {
  const dailyMission = needApi('dailyMission');
  const m = dailyMission('2026-12-18');
  assert.deepEqual(dailyMission('2026-12-18'), m, 'same date, same mission');
  assert.ok(typeof m.id === 'string' && m.id.length > 0, 'mission id');
  assert.ok(typeof m.text === 'string' && m.text.length > 0, 'mission text');
  assert.ok(typeof m.metric === 'string' && m.metric.length > 0, 'mission metric');
  assert.ok(Number.isFinite(m.target) && m.target > 0, 'mission target > 0');
  const seen = new Set();
  for (let d = 1; d <= 28; d++) {
    for (const mo of ['01', '02']) {
      const mm = dailyMission(`2027-${mo}-${String(d).padStart(2, '0')}`);
      seen.add(mm.id + ':' + mm.target);
    }
  }
  assert.ok(seen.size >= 3, `missions rotate (saw ${seen.size} variants in 56 days)`);
});

// ---------- recordDailyResult: streak / freeze / replay / best ----------
// 2026-12-14 is a Monday, so 14..20 share one ISO week, 21 starts the next.

test('v3 daily: streak counts consecutive IST days', () => {
  const record = needApi('recordDailyResult');
  const save = BR.defaultSave();
  assert.equal(record(save, run(10), '2026-12-14').streak, 1);
  assert.equal(record(save, run(10), '2026-12-15').streak, 2);
  const third = record(save, run(10), '2026-12-16');
  assert.equal(third.streak, 3);
  assert.equal(third.freezeUsed, false);
  assert.equal(save.daily.streak, 3);
  assert.equal(save.daily.lastDate, '2026-12-16');
});

test('v3 daily: a single missed day auto-uses the weekly freeze, streak survives', () => {
  const record = needApi('recordDailyResult');
  const save = BR.defaultSave();
  record(save, run(10), '2026-12-14');
  record(save, run(10), '2026-12-15');
  const after = record(save, run(10), '2026-12-17'); // missed Wed 16th
  assert.equal(after.freezeUsed, true, 'freeze auto-applied on single miss');
  assert.equal(after.streak, 3, 'streak preserved + today');
});

test('v3 daily: second single miss in the same ISO week has no freeze left, streak resets', () => {
  const record = needApi('recordDailyResult');
  const save = BR.defaultSave();
  record(save, run(10), '2026-12-14');
  record(save, run(10), '2026-12-15');
  record(save, run(10), '2026-12-17'); // freeze spent on missed 16th
  const after = record(save, run(10), '2026-12-19'); // missed 18th, same week
  assert.equal(after.freezeUsed, false, 'only 1 freeze per ISO week');
  assert.equal(after.streak, 1, 'streak resets without a freeze');
});

test('v3 daily: missing two or more days resets even with freeze available', () => {
  const record = needApi('recordDailyResult');
  const save = BR.defaultSave();
  record(save, run(10), '2026-12-14');
  record(save, run(10), '2026-12-15');
  const after = record(save, run(10), '2026-12-18'); // missed 16th + 17th
  assert.equal(after.freezeUsed, false, 'freeze covers a single missed day only');
  assert.equal(after.streak, 1);
});

test('v3 daily: freeze replenishes in a new ISO week', () => {
  const record = needApi('recordDailyResult');
  const save = BR.defaultSave();
  record(save, run(10), '2026-12-14');
  record(save, run(10), '2026-12-16'); // missed 15th -> freeze (week of 14th)
  for (const d of ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']) {
    record(save, run(10), d);
  }
  const after = record(save, run(10), '2026-12-22'); // missed Mon 21st, new week
  assert.equal(after.freezeUsed, true, 'new ISO week, new freeze');
  assert.equal(after.streak, 7);
});

test('v3 daily: same-day replay updates best only — no streak/bonus double-count', () => {
  const record = needApi('recordDailyResult');
  const save = BR.defaultSave();
  const first = record(save, huge, '2026-12-18');
  assert.equal(first.streak, 1);
  assert.equal(first.missionDone, true, 'huge run completes the daily mission');
  assert.ok(first.bonus > 0, `mission bonus credited once (got ${first.bonus})`);
  const replay = record(save, huge, '2026-12-18');
  assert.equal(replay.streak, 1, 'replay does not extend the streak');
  assert.equal(replay.bonus, 0, 'replay does not re-pay the mission bonus');
  const third = record(save, huge, '2026-12-18');
  assert.equal(third.bonus, 0);
  assert.equal(save.daily.streak, 1);
});

test('v3 daily: best tracks the best daily run and only moves up', () => {
  const record = needApi('recordDailyResult');
  const dailyInfo = needApi('dailyInfo');
  const save = BR.defaultSave();
  assert.equal(record(save, run(10), '2026-12-17').isBest, true);
  assert.equal(record(save, run(25), '2026-12-17').isBest, true, 'same-day better run');
  assert.equal(record(save, run(5), '2026-12-17').isBest, false, 'worse replay');
  let info = dailyInfo(save, new Date('2026-12-17T10:00:00Z'));
  assert.equal(info.best.banked, 25);
  assert.equal(info.best.dateKey, '2026-12-17');
  assert.equal(record(save, run(20), '2026-12-18').isBest, false,
    'next-day lower run does not replace the best');
  info = dailyInfo(save, new Date('2026-12-18T10:00:00Z'));
  assert.equal(info.best.banked, 25);
  assert.equal(record(save, run(30), '2026-12-19').isBest, true);
  info = dailyInfo(save, new Date('2026-12-19T10:00:00Z'));
  assert.equal(info.best.banked, 30);
  assert.equal(info.best.dateKey, '2026-12-19');
  assert.ok(Number.isFinite(info.best.coins) && Number.isFinite(info.best.distance));
});

test('v3 daily: dailyInfo shape, playedToday, and sane nextInMs to IST midnight', () => {
  const dailyInfo = needApi('dailyInfo');
  const record = needApi('recordDailyResult');
  const save = BR.defaultSave();
  // 18:29Z = 23:59 IST: next daily is ~60s away, still the 17th.
  let info = dailyInfo(save, new Date('2026-12-17T18:29:00Z'));
  assert.equal(info.dateKey, '2026-12-17');
  assert.equal(info.seed, BR.dailySeed('2026-12-17'));
  assert.deepEqual(info.mission, BR.dailyMission('2026-12-17'));
  assert.equal(info.streak, 0);
  assert.equal(info.playedToday, false);
  assert.equal(info.best, null);
  assert.equal(typeof info.freezeAvailable, 'boolean');
  assert.ok(info.nextInMs > 0 && info.nextInMs <= 120000,
    `nextInMs at 23:59 IST ~60s, got ${info.nextInMs}`);
  // 19:00Z = 00:30 IST next day: ~23.5h to the following midnight.
  info = dailyInfo(save, new Date('2026-12-17T19:00:00Z'));
  assert.equal(info.dateKey, '2026-12-18');
  assert.ok(info.nextInMs > 23 * 3600e3 && info.nextInMs <= 24 * 3600e3,
    `nextInMs at 00:30 IST ~23.5h, got ${info.nextInMs}`);
  record(save, run(10), '2026-12-18');
  info = dailyInfo(save, new Date('2026-12-18T10:00:00Z'));
  assert.equal(info.playedToday, true);
  assert.equal(info.streak, 1);
});

// ---------- spawn determinism for the daily ----------

function chunkSequence(seed, chunks) {
  const rng = BR.createRng(seed);
  const out = [];
  let y0 = 0;
  for (let i = 0; i < chunks; i++) {
    const chunk = BR.makeChunk(rng, i, y0, 0.5);
    for (const e of chunk.entities) out.push([e.type, e.kind, e.x, e.y]);
    y0 += chunk.height;
  }
  return out;
}

test('v3 daily: same daily seed spawns the identical chunk sequence, different date differs', () => {
  const dailySeed = needApi('dailySeed');
  const a = chunkSequence(dailySeed('2026-12-18'), 6);
  const b = chunkSequence(dailySeed('2026-12-18'), 6);
  assert.ok(a.length > 20, `sequence has substance (${a.length} entities)`);
  assert.deepEqual(a, b, 'same seed -> identical type/kind/x/y sequence');
  const c = chunkSequence(dailySeed('2026-12-19'), 6);
  assert.notDeepEqual(a, c, 'different date -> different street');
});

test('v3 daily: startRun with daily seed/opts is reproducible and stored on state', () => {
  const dailySeed = needApi('dailySeed');
  const snapshot = (dateKey) => {
    const save = BR.defaultSave();
    const seed = dailySeed(dateKey);
    const state = BR.createGame({ seed, tutorial: false });
    BR.startRun(state, save, { tutorial: false, seed, daily: true,
      dateKey, city: 'mumbai', festival: null });
    return { state, ents: state.entities.map((e) => [e.type, e.kind, e.x, e.y]) };
  };
  const a = snapshot('2026-12-18');
  const b = snapshot('2026-12-18');
  assert.ok(a.ents.length > 0, 'daily run spawns entities');
  assert.deepEqual(a.ents, b.ents, 'same daily -> same opening street');
  assert.notDeepEqual(a.ents, snapshot('2026-12-19').ents);
  assert.ok(a.state.daily, 'state.daily stored');
  assert.equal(a.state.city, 'mumbai', 'state.city stored');
  const stats = BR.runStats(a.state);
  assert.equal(typeof stats.tier, 'string', 'runStats.tier name');
  assert.equal(stats.city, 'mumbai', 'runStats.city');
  assert.ok(stats.daily, 'runStats.daily');
  for (const k of ['cowNearMisses', 'onBeats', 'blasts', 'playtime']) {
    assert.ok(Number.isFinite(stats[k]), `runStats.${k} numeric, got ${stats[k]}`);
  }
});

// ---------- festival ----------

test('v3 festival: season windows, off/auto/override, null outside', () => {
  const festivalFor = needApi('festivalFor');
  const id = (d, o) => { const f = festivalFor(d, o); return f && f.id; };
  assert.equal(id('2026-11-08'), 'diwali', 'Diwali 2026 season');
  assert.equal(id('2026-03-04'), 'holi', 'Holi 2026 season');
  assert.equal(id('2026-07-15'), 'monsoon');
  assert.equal(id('2026-06-15'), 'monsoon', 'monsoon opens Jun 15');
  assert.equal(id('2026-09-15'), 'monsoon', 'monsoon closes Sep 15');
  assert.equal(festivalFor('2026-06-14'), null);
  assert.equal(festivalFor('2026-09-16'), null);
  assert.equal(festivalFor('2026-01-15'), null, 'no festival in mid-January');
  assert.equal(festivalFor('2026-12-18'), null, 'no festival on 18 Dec');
  assert.equal(festivalFor('2026-05-01'), null);
  // Override wins over the calendar; off suppresses; auto = calendar.
  assert.equal(id('2026-01-15', 'diwali'), 'diwali');
  assert.equal(id('2026-01-15', 'holi'), 'holi');
  assert.equal(id('2026-01-15', 'monsoon'), 'monsoon');
  assert.equal(festivalFor('2026-11-08', 'off'), null);
  assert.equal(id('2026-11-08', 'auto'), 'diwali');
  assert.equal(festivalFor('2026-01-15', 'auto'), null);
  const f = festivalFor('2026-11-08');
  assert.ok(typeof f.name === 'string' && f.name.length > 0, 'festival name');
  assert.ok(typeof f.tagline === 'string' && f.tagline.length > 0, 'festival tagline');
});

// ---------- share card ----------

const shareStats = { banked: 42, coins: 310, distance: 1234, maxLine: 18,
  tier: 'Full Baraat', city: 'mumbai', daily: true };

test('v3 share: shareCardData carries run fields, city/character, headline', () => {
  const shareCardData = needApi('shareCardData');
  const data = shareCardData(shareStats, BR.defaultSave(),
    { dateKey: '2026-12-18', daily: true });
  assert.equal(data.banked, 42);
  assert.equal(data.coins, 310);
  assert.equal(data.distance, 1234);
  assert.equal(data.maxLine, 18);
  assert.ok(typeof data.tier === 'string' && data.tier.length > 0, 'tier');
  assert.ok(typeof data.character === 'string' && data.character.length > 0, 'character');
  assert.ok(/mumbai/i.test(String(data.city)), `city, got ${data.city}`);
  assert.equal(data.dateKey, '2026-12-18');
  assert.equal(data.daily, true);
  assert.ok(typeof data.headline === 'string' && data.headline.length > 0, 'headline');
});

test('v3 share: shareText contains banked count and a challenge line', () => {
  const shareText = needApi('shareText');
  const data = needApi('shareCardData')(shareStats, BR.defaultSave(),
    { dateKey: '2026-12-18', daily: true });
  const text = shareText(data);
  assert.ok(typeof text === 'string' && text.length > 20, 'share text');
  assert.ok(text.includes('42'), `banked count in text: ${text}`);
  assert.ok(/baraat/i.test(text), 'names the game');
  assert.ok(/beat|challenge|can you|top that/i.test(text),
    `challenge line: ${text}`);
});

test('v3 share: drawShareCard paints a 1080x1350 card via stub ctx, no NaN, no emoji', () => {
  const drawShareCard = needApi('drawShareCard');
  const data = needApi('shareCardData')(shareStats, BR.defaultSave(),
    { dateKey: '2026-12-18', daily: true });
  const calls = [];
  const store = {};
  const ctx = new Proxy(store, {
    get(t, prop) {
      if (prop in t) return t[prop];
      return (...args) => {
        calls.push([String(prop), args]);
        if (prop === 'measureText') return { width: 120 };
        if (String(prop).startsWith('create')) return { addColorStop() {} };
        return undefined;
      };
    },
    set(t, prop, v) { t[prop] = v; return true; },
  });
  drawShareCard(ctx, 1080, 1350, data);
  assert.ok(calls.length >= 10, `card actually draws (${calls.length} calls)`);
  for (const [name, args] of calls) {
    for (const a of args) {
      if (typeof a === 'number') {
        assert.ok(Number.isFinite(a), `${name} got non-finite coord ${a}`);
      }
    }
  }
  const flat = calls.flatMap(([, args]) => args);
  assert.ok(flat.includes(1080) && flat.includes(1350),
    'layout uses the full 1080x1350 card');
  const texts = calls.filter(([n]) => n === 'fillText' || n === 'strokeText');
  assert.ok(texts.length >= 3, `card text drawn (${texts.length} fillText)`);
  const drawn = texts.map(([, a]) => String(a[0])).join(' | ');
  assert.ok(drawn.includes('42'), `banked count drawn: ${drawn}`);
  assert.ok(!/[\u{1F000}-\u{1FAFF}]/u.test(drawn), `no emoji in drawn text: ${drawn}`);
  for (const [, a] of texts) {
    assert.ok(a[1] >= 0 && a[1] <= 1080 && a[2] >= 0 && a[2] <= 1350,
      `text inside card at ${a[1]},${a[2]}`);
  }
});
