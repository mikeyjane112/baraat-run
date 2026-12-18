'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { BR } = require('./load-br');
require('../src/render.js'); // attaches BR.uiButtons / BR.render (Node-safe)
require('../src/main.js'); // DOM-guarded; attaches pure helpers

const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');

test('pass3 share: lastRun identity survives persist + reload', () => {
  const save = BR.defaultSave();
  save.lastRun = { distance: 900, banked: 40, coins: 200, maxLine: 22,
    venues: 3, daily: true, dateKey: '2026-12-17', city: 'jaipur',
    tier: 'DHAMAKA', character: 'dj' };
  const store = {};
  const storage = { getItem: (k) => store[k] || null,
    setItem: (k, v) => { store[k] = v; } };
  BR.persistSave(storage, save);
  const loaded = BR.loadSave(storage);
  assert.equal(loaded.lastRun.daily, true);
  assert.equal(loaded.lastRun.dateKey, '2026-12-17');
  assert.equal(loaded.lastRun.city, 'jaipur');
  assert.equal(loaded.lastRun.tier, 'DHAMAKA');
  assert.equal(loaded.lastRun.character, 'dj');
  const data = BR.shareCardData(loaded.lastRun, loaded,
    { dateKey: loaded.lastRun.dateKey, daily: loaded.lastRun.daily,
      city: loaded.lastRun.city, character: loaded.lastRun.character });
  assert.equal(data.city, 'Jaipur');
  assert.equal(data.daily, true);
  assert.match(BR.shareText(data), /Daily Baraat, 2026-12-17/);
});

test('pass3 share: garbage lastRun identity is sanitized, not trusted', () => {
  const save = BR.defaultSave();
  save.lastRun = { distance: 10, banked: 1, coins: 0, maxLine: 1, venues: 0,
    daily: 'yes', dateKey: 'junk', city: 'atlantis', tier: 'GOD', character: 42 };
  BR.persistSave({ getItem: () => null, setItem: () => {} }, save);
  assert.equal(save.lastRun.daily, false);
  assert.equal(save.lastRun.dateKey, null);
  assert.equal(save.lastRun.city, 'mumbai');
  assert.equal(save.lastRun.tier, null);
  assert.equal(save.lastRun.character, null);
});

test('pass3 share: menu has SHARE, festival cycle lives on city screen', () => {
  const save = BR.defaultSave();
  const menu = BR.uiButtons({ mode: 'ready' }, { save }).map((b) => b.id);
  assert.ok(menu.includes('share'), 'share reachable from menu (lastRun)');
  assert.ok(!menu.includes('festivalCycle'));
  const city = BR.uiButtons({ mode: 'ready', screen: 'city' }, { save })
    .map((b) => b.id);
  assert.ok(city.includes('festivalCycle'), 'festival still cyclable');
  assert.equal(city.filter((id) => id.startsWith('city_')).length, 5);
  // No button overlaps on either screen.
  for (const btns of [BR.uiButtons({ mode: 'ready' }, { save }),
    BR.uiButtons({ mode: 'ready', screen: 'city' }, { save })]) {
    for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
      const a = btns[i], b = btns[j];
      assert.ok(!(a.x < b.x + b.w && b.x < a.x + a.w &&
        a.y < b.y + b.h && b.y < a.y + a.h), `${a.id} overlaps ${b.id}`);
    }
  }
});

test('pass3 share: cancelling share sheet does not download; copy failure is honest', () => {
  assert.match(mainSrc, /err\.name!=='AbortError'/);
  assert.match(mainSrc, /Copy failed/);
  assert.ok(!/catch\(function\(\)\{done\(\);\}\)/.test(mainSrc),
    'clipboard failure must not claim Copied');
});

test('pass3 toasts: queued trophies wait instead of expiring unseen', () => {
  const toasts = [0, 1, 2, 3, 4, 5].map((i) => ({ title: 't' + i, t: 0 }));
  const seen = new Set();
  for (let s = 0; s < 300 && toasts.length; s++) {
    toasts.slice(0, 3).forEach((t) => seen.add(t.title)); // render draws 3
    BR.ageToasts(toasts, 0.1);
  }
  assert.equal(seen.size, 6, 'every toast becomes visible');
  assert.equal(toasts.length, 0, 'queue drains');
});

test('pass3 results: coinsExtra (daily + trophies) reaches lastResults', () => {
  const out = BR.lastResultsFor({ distance: 100 }, {},
    { completed: [], coinsEarned: 60, coinsExtra: 525 });
  assert.equal(out.coinsEarned, 60);
  assert.equal(out.coinsExtra, 525);
  assert.equal(BR.lastResultsFor(null, {}, null).coinsExtra, 0);
  assert.match(mainSrc, /res\.coinsExtra = extraCoins/);
});

test('pass3 perf: achievementProgress does not re-sanitize a canonical save', () => {
  const save = BR.defaultSave();
  save.stats.totalBanked = 600;
  const shop = save.shop, stats = save.stats, daily = save.daily;
  const prog = BR.achievementProgress(save);
  assert.equal(save.shop, shop, 'shop object not replaced per call');
  assert.equal(save.stats, stats);
  assert.equal(save.daily, daily);
  assert.equal(prog.find((a) => a.id === 'banked-500').progress, 500);
  // Garbage saves still canonicalize instead of throwing.
  const garbage = {};
  assert.equal(BR.achievementProgress(garbage).length, BR.ACHIEVEMENTS.length);
  assert.ok(garbage.stats && garbage.achievements);
});

test('pass3 daily: false-start exit does not count, game over always does', () => {
  assert.equal(BR.dailyCounts({ distance: 10, banked: 0 }, true), false);
  assert.equal(BR.dailyCounts({ distance: 10, banked: 0 }, false), true);
  assert.equal(BR.dailyCounts({ distance: 150, banked: 0 }, true), true);
  assert.equal(BR.dailyCounts({ distance: 10, banked: 5 }, true), true);
  assert.equal(BR.dailyCounts(null, true), false);
  assert.match(mainSrc, /BR\.dailyCounts\(stats, voluntary\)/);
});

test('pass3 daily: restart / run-again stay on the daily street', () => {
  const save = BR.defaultSave();
  const over = BR.uiButtons({ mode: 'over', daily: '2026-12-18' }, { save });
  assert.equal(over.find((b) => b.id === 'again').label, 'DAILY AGAIN');
  const paused = BR.uiButtons({ mode: 'paused', daily: '2026-12-18' }, { save });
  assert.equal(paused.find((b) => b.id === 'restart').label, 'RESTART DAILY');
  const normal = BR.uiButtons({ mode: 'over' }, { save });
  assert.equal(normal.find((b) => b.id === 'again').label, 'RUN AGAIN');
  assert.match(mainSrc, /case'again':case'restart':startPlaying\(state\.daily/);
});
