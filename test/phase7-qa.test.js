'use strict';
/* Phase 7 QA: state-machine fuzz (menu/play/pause/exit/results/shop/
   daily/city/stats/share) at the logic/meta/save API level, mirroring
   main.js credit semantics (shouldCreditRun + once-flag + dailyCounts
   + recordDailyResult bonus credited by caller), plus regression
   tests for every Phase 7 fix in save.js / meta.js / spawn.js.
   Seeded throughout: failures reproduce from the printed seed. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BR, fakeStorage, freshRun } = require('./load-br');
require('../src/main.js'); // pure helpers only (DOM guard); no DOM in Node
require('../src/render.js'); // uiButtons contract

function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const MODES = ['ready', 'playing', 'paused', 'revive', 'over'];
const SCREENS = [null, 'daily', 'city', 'stats', 'achievements', 'share'];

test('phase7 state fuzz: 1500 seeded transition sequences, no stuck state, no double-apply', () => {
  const ITEMS = BR.SHOP_ITEMS.map((i) => i.id).concat(['nope', null, 42]);
  const CITIES = BR.CITIES.map((c) => c.id).concat(['atlantis']);
  let credits = 0, buys = 0, dailyBonuses = 0;
  for (let seq = 0; seq < 1500; seq++) {
    const rand = rng(0x5EED + seq * 7919);
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    const save = BR.defaultSave();
    save.coins = 400 + Math.floor(rand() * 2000);
    save.tutorialDone = rand() < 0.7;
    let ledger = save.coins; // expected coins from credited returns - spends
    let state = BR.createGame({ seed: seq + 1, tutorial: !save.tutorialDone });
    state.mode = 'ready';
    let screen = null, showShop = false, showHowTo = false;
    let overHandled = false; // main's once-flag
    let dayOffset = 0;
    const dateKey = () => new Date(Date.UTC(2026, 11, 14 + dayOffset))
      .toISOString().slice(0, 10);
    const unlockedSeen = new Set();
    let lastRuns = 0, lastDailyPlays = 0;

    // Mirror of main.creditRun: daily first (bonus credited by caller),
    // then applyRunToSave; returns feed the coin ledger exactly.
    function credit(stats, voluntary) {
      if (overHandled) return false;
      overHandled = true;
      credits++;
      if ((stats.daily || stats.dateKey) && BR.dailyCounts(stats, voluntary)) {
        const dr = BR.recordDailyResult(save, stats, stats.dateKey || dateKey());
        if (dr.bonus > 0) {
          dailyBonuses++;
          save.coins += dr.bonus;
          if (save.stats) save.stats.totalCoinsEarned += dr.bonus;
          ledger += dr.bonus;
        }
      }
      const res = BR.applyRunToSave(save, stats);
      ledger += stats.coins + res.coinsEarned +
        res.achievements.reduce((n, a) => n + a.reward, 0);
      return true;
    }
    function startPlaying(daily) {
      if (['playing', 'paused', 'revive'].includes(state.mode) &&
          BR.shouldCreditRun(state.mode, overHandled, BR.runStats(state))) {
        credit(BR.runStats(state), true);
      }
      const opts = daily
        ? { seed: BR.dailySeed(dateKey()), tutorial: false, daily: true,
            dateKey: dateKey(), city: save.city }
        : { seed: Math.floor(rand() * 1e9), tutorial: !save.tutorialDone };
      state = BR.createGame(opts);
      BR.startRun(state, save, opts);
      state.mode = 'playing';
      overHandled = false;
      screen = null; showShop = false; showHowTo = false;
    }
    function exitToMenu() {
      const mode = state.mode;
      const stats = BR.exitToMenu(state);
      if (BR.shouldCreditRun(mode, overHandled, stats)) credit(stats, true);
      state = BR.createGame({ seed: Math.floor(rand() * 1e9), tutorial: false });
      state.mode = 'ready';
      screen = null; showShop = false; showHowTo = false;
    }
    function checkInvariants(step) {
      const ctx = `seq ${seq} step ${step} mode=${state.mode}`;
      assert.ok(MODES.includes(state.mode), `${ctx}: known mode`);
      assert.ok(SCREENS.includes(screen), `${ctx}: known screen`);
      assert.ok(Number.isInteger(save.coins) && save.coins >= 0, `${ctx}: coins ${save.coins}`);
      assert.equal(save.coins, ledger, `${ctx}: coin ledger (double-apply?)`);
      assert.ok(save.runs >= lastRuns, `${ctx}: runs monotonic`);
      assert.ok((save.daily.plays || 0) >= lastDailyPlays, `${ctx}: daily plays monotonic`);
      lastRuns = save.runs; lastDailyPlays = save.daily.plays || 0;
      for (const id of Object.keys(save.achievements.unlocked)) {
        unlockedSeen.add(id);
      }
      assert.equal(Object.keys(save.achievements.unlocked).length,
        unlockedSeen.size, `${ctx}: achievements never un-unlock`);
      assert.ok(Number.isFinite(state.player.x) && Number.isFinite(state.player.y),
        `${ctx}: player finite`);
      assert.ok(state.line.length <= BR.CONFIG.LINE_CAP, `${ctx}: line cap`);
    }

    for (let step = 0; step < 30; step++) {
      const action = Math.floor(rand() * 18);
      if (action === 0) startPlaying(false);
      else if (action === 1) startPlaying(true);
      else if (action === 2) BR.pauseGame(state);
      else if (action === 3) BR.resumeGame(state);
      else if (action === 4) exitToMenu();
      else if (action === 5) { // play a slice with rapid tap/drag inputs
        const ticks = 5 + Math.floor(rand() * 25);
        for (let t = 0; t < ticks; t++) {
          const tap = rand() < 0.25;
          const phase = BR.tapBeatPhase(rand(), tap ? rand() * 8 : 40 + rand() * 80,
            tap ? 40 + rand() * 180 : 300 + rand() * 400);
          BR.stepGame(state, 1 / 60, {
            targetX: rand() < 0.8 ? 70 + rand() * 400 : null,
            steer: rand() < 0.3 ? (rand() < 0.5 ? -1 : 1) : 0,
            blast: phase !== null, beatPhase: phase === null ? 0.5 : phase,
          });
          state.events.length = 0;
          if (state.mode === 'over') { credit(BR.runStats(state), false); break; }
          if (state.mode === 'revive' && rand() < 0.5) break;
        }
      } else if (action === 6) { // revive / decline (double-tap safe)
        if (rand() < 0.5) { BR.revive(state); BR.revive(state); }
        else if (BR.declineRevive(state)) credit(BR.runStats(state), false);
        BR.declineRevive(state);
      } else if (action === 7) { // shop open/close only from menu/results
        if (state.mode === 'ready' || state.mode === 'over') showShop = !showShop;
        if (showShop) screen = null;
      } else if (action === 8) { // buy (rapid double-buy included)
        if (showShop) {
          const id = pick(ITEMS);
          for (let k = 0; k < 2; k++) {
            const res = BR.buyItem(save, id);
            if (res.ok) { buys++; ledger -= res.price; }
            else assert.ok(save.coins >= 0, 'failed buy never overdraws');
          }
          const ach = BR.checkAchievements(save, dateKey());
          ledger += ach.reduce((n, a) => n + a.reward, 0);
        }
      } else if (action === 9) { if (showShop) BR.equipItem(save, pick(ITEMS)); }
      else if (action === 10) { // screens
        if (state.mode === 'ready' || state.mode === 'over') {
          screen = pick(SCREENS); showShop = false;
        }
      } else if (action === 11) { // share from whatever lastRun exists
        const data = BR.shareCardData(state.lastRun || save.lastRun || {}, save,
          { dateKey: dateKey(), daily: !!state.daily });
        const text = BR.shareText(data);
        assert.ok(!text.includes('[object'), `seq ${seq}: share text clean`);
        assert.ok(!text.includes('NaN'), `seq ${seq}: share text no NaN`);
      } else if (action === 12) { // daily screen info + day rollover
        const info = BR.dailyInfo(save, new Date(dateKey() + 'T10:00:00Z'));
        assert.equal(info.dateKey, dateKey());
        assert.ok(info.nextInMs > 0 && info.nextInMs <= 86400000);
        if (rand() < 0.4) dayOffset += 1 + Math.floor(rand() * 3);
      } else if (action === 13) BR.equipCity(save, pick(CITIES));
      else if (action === 14) { // difficulty / festival / howto toggles
        save.difficulty = BR.nextDifficulty(save.difficulty);
        const order = ['auto', 'diwali', 'holi', 'monsoon', 'off'];
        save.festival = order[(order.indexOf(save.festival) + 1) % order.length];
        showHowTo = !showHowTo;
      } else if (action === 15) { // persist + reload mid-sequence
        const store = fakeStorage();
        assert.equal(BR.persistSave(store, save), true);
        const reloaded = BR.loadSave(store);
        assert.equal(reloaded.coins, save.coins, `seq ${seq}: reload keeps coins`);
        Object.assign(save, reloaded);
      } else if (action === 16) { // blast spam / pause spam
        for (let k = 0; k < 5; k++) BR.dholBlast(state, rand());
        BR.pauseGame(state); BR.resumeGame(state);
      } else { // achievement / loadout / mission views are read-safe
        BR.achievementProgress(save);
        const lo = BR.loadout(save);
        for (const v of Object.values(lo.perks)) assert.ok(Number.isFinite(v));
        BR.activeMissions(save);
      }
      checkInvariants(step);
    }
    // No stuck state: from anywhere, exit -> ready -> start works.
    exitToMenu();
    assert.equal(state.mode, 'ready', `seq ${seq}: exit reaches menu`);
    startPlaying(false);
    assert.equal(state.mode, 'playing', `seq ${seq}: restart reaches play`);
    checkInvariants(99);
  }
  assert.ok(credits > 500, `fuzz actually credited runs (${credits})`);
  assert.ok(buys > 100, `fuzz actually bought items (${buys})`);
});

test('phase7 UI contract: every mode/screen/shop/howto combo has an exit and fits the stage', () => {
  const { state, save } = freshRun();
  save.coins = 5000;
  const view = { w: 540, h: 960, t: 0, save, beatPulse: 0, beatPhase: 0.5 };
  for (const mode of MODES) {
    for (const screen of SCREENS) {
      for (const showShop of [false, true]) {
        for (const showHowTo of [false, true]) {
          state.mode = mode; state.screen = screen;
          state.showShop = showShop; state.showHowTo = showHowTo;
          state.shopTab = 'character';
          const btns = BR.uiButtons(state, view);
          assert.ok(btns.length > 0, `${mode}/${screen}/shop=${showShop}: has buttons`);
          for (const b of btns) {
            assert.ok(b.w > 0 && b.h > 0 && b.x >= -60 && b.y >= -60 &&
              b.x + b.w <= 600 && b.y + b.h <= 1020,
              `${mode}/${screen}: ${b.id} on stage (resize/orientation safe)`);
          }
          for (let i = 0; i < btns.length; i++) {
            for (let j = i + 1; j < btns.length; j++) {
              const a = btns[i], b = btns[j];
              assert.ok(!(a.x < b.x + b.w && b.x < a.x + a.w &&
                a.y < b.y + b.h && b.y < a.y + a.h),
                `${mode}/${screen}/shop=${showShop}/how=${showHowTo}: ${a.id} overlaps ${b.id}`);
            }
          }
        }
      }
    }
  }
  // Named exits: screens back out, shop backs out, pause exits/resumes.
  const ids = (patch) => {
    Object.assign(state, { mode: 'ready', screen: null, showShop: false,
      showHowTo: false }, patch);
    return BR.uiButtons(state, view).map((b) => b.id);
  };
  for (const screen of SCREENS.slice(1)) assert.ok(ids({ screen }).includes('screenBack'), screen);
  assert.ok(ids({ showShop: true }).includes('shopBack'));
  assert.ok(ids({ mode: 'paused' }).includes('exit'));
  assert.ok(ids({ mode: 'paused' }).includes('resume'));
  assert.ok(ids({ mode: 'over' }).includes('again'));
  assert.ok(ids({ mode: 'revive' }).includes('skip'));
});

test('phase7 shop edges: exact balance, double-buy, equip locked, max level, perk stacking', () => {
  const save = BR.defaultSave();
  save.coins = 350;
  assert.deepEqual(BR.buyItem(save, 'dj'), { ok: true, reason: 'ok', price: 350, level: null });
  assert.equal(save.coins, 0, 'exact-balance buy drains to zero, not below');
  assert.equal(BR.buyItem(save, 'dj').reason, 'already-owned');
  assert.equal(save.coins, 0, 'double-buy charges nothing');
  assert.equal(BR.equipItem(save, 'queen'), false, 'equip locked rejected');
  assert.equal(save.shop.equipped.character, 'classic');
  assert.equal(BR.equipItem(save, 'dj'), true);

  const rich = BR.defaultSave();
  rich.coins = 100000;
  for (const id of ['dj', 'groom', 'queen', 'bhangra']) assert.ok(BR.buyItem(rich, id).ok, id);
  for (const id of ['upMagnet', 'upMood', 'upBlast', 'upRevive', 'upCoin']) {
    let res;
    do { res = BR.buyItem(rich, id); } while (res.ok);
    assert.equal(res.reason, 'max-level', `${id} stops at max`);
    assert.equal(BR.upgradePrice(rich, id), null, `${id} no price at max`);
  }
  assert.equal(BR.equipItem(rich, 'bhangra'), true);
  const perks = BR.loadout(rich).perks;
  assert.equal(perks.joinR, 66); // 46 + 5*4 magnet
  assert.equal(perks.magnetR, 218); // 138 + 5*16
  assert.equal(perks.revives, 3); // 1 base + 2 Encore
  assert.equal(perks.coinMult, 1.3784); // 1.08 * 1.05^5
  assert.equal(perks.moodMult, 0.8154); // 0.96^5
  assert.equal(perks.blastCdMult, 0.6591); // 0.92^5
  assert.ok(rich.coins >= 0);
  assert.equal(rich.stats.totalCoinsSpent, 100000 - rich.coins);
});

test('phase7 regression: invalid catalogue price/perks cannot mint NaN coins or perks', () => {
  BR.SHOP_ITEMS.push({ id: 'qaBadPrice', cat: 'character', name: 'Bad', perkStats: {} });
  BR.SHOP_ITEMS.push({ id: 'qaBadUp', cat: 'upgrade', upgradeKey: 'magnet',
    name: 'BadUp', price: 100, maxLevel: 5, prices: [NaN], perkStats: {} });
  BR.SHOP_ITEMS.push({ id: 'qaBadPerk', cat: 'character', name: 'BadPerk', price: 0,
    perkStats: { joinRBonus: 'x', moodMult: 'y', coinMult: NaN, revives: '2' } });
  try {
    const save = BR.defaultSave();
    save.coins = 100;
    assert.equal(BR.buyItem(save, 'qaBadPrice').reason, 'invalid-price');
    assert.equal(BR.buyItem(save, 'qaBadUp').reason, 'invalid-price');
    assert.equal(BR.upgradePrice(save, 'qaBadUp'), null);
    assert.equal(save.coins, 100, 'coins untouched, not NaN');
    save.shop.owned.push('qaBadPerk');
    save.shop.equipped.character = 'qaBadPerk';
    const perks = BR.loadout(save).perks;
    for (const [k, v] of Object.entries(perks)) {
      assert.ok(Number.isFinite(v), `perk ${k}=${v} finite`);
    }
    assert.equal(perks.joinR, BR.CONFIG.JOIN_R, 'garbage bonus ignored');
    assert.equal(perks.revives, 1, 'string revives ignored');
  } finally {
    BR.SHOP_ITEMS.splice(BR.SHOP_ITEMS.length - 3, 3);
  }
});

test('phase7 daily: IST boundary, freeze across ISO year boundary, streak edges', () => {
  assert.equal(BR.istDateKey(new Date('2026-12-18T18:29:59Z')), '2026-12-18');
  assert.equal(BR.istDateKey(new Date('2026-12-18T18:30:00Z')), '2026-12-19');
  const run = { banked: 10, coins: 30, distance: 400 };
  // Missed day spanning the ISO week/year turn: freeze still covers once.
  const save = BR.defaultSave();
  BR.recordDailyResult(save, run, '2026-12-31'); // Thu, 2026-W53
  BR.recordDailyResult(save, run, '2027-01-01');
  const after = BR.recordDailyResult(save, run, '2027-01-03'); // missed Sat
  assert.equal(after.freezeUsed, true);
  assert.equal(after.streak, 3);
  const again = BR.recordDailyResult(save, run, '2027-01-05'); // missed Mon, new week
  assert.equal(again.freezeUsed, true, 'new ISO week replenishes freeze');
  assert.equal(again.streak, 4);
  // dailyInfo nextInMs hugs IST midnight.
  const info = BR.dailyInfo(save, new Date('2026-12-18T18:29:00Z')); // 23:59 IST
  assert.ok(info.nextInMs > 0 && info.nextInMs <= 61000, `nextInMs ${info.nextInMs}`);
});

test('phase7 regression: clock skew (future lastDate) cannot make today\'s mission impossible', () => {
  const save = BR.defaultSave();
  BR.recordDailyResult(save, { banked: 1, coins: 1, distance: 200 }, '2026-12-19');
  const huge = { banked: 999, coins: 9999, distance: 99999, maxLine: 99,
    onBeats: 99, venues: 99 };
  const res = BR.recordDailyResult(save, huge, '2026-12-18');
  assert.equal(res.bonus, BR.DAILY_MISSION_BONUS, 'mission earnable despite skew');
  assert.equal(BR.recordDailyResult(save, huge, '2026-12-18').bonus, 0,
    'still once per date');
  assert.equal(save.daily.lastDate, '2026-12-19', 'lastDate not rewound');
});

test('phase7 regression: recordDailyResult with no save mints no bonus; best survives corrupt stamp', () => {
  const huge = { banked: 999, coins: 9999, distance: 99999, maxLine: 99,
    onBeats: 99, venues: 99 };
  assert.equal(BR.recordDailyResult(null, huge, '2026-12-18').bonus, 0);
  assert.equal(BR.recordDailyResult(null, huge, '2026-12-18').bonus, 0);
  assert.equal(BR.recordDailyResult('save', huge, '2026-12-18').bonus, 0);
  const save = BR.defaultSave();
  save.daily.best = { dateKey: null, banked: 50, coins: 9, distance: 900 };
  const info = BR.dailyInfo(save, new Date('2026-12-18T10:00:00Z'));
  assert.equal(info.best.banked, 50, 'daily best kept when only stamp corrupt');
});

test('phase7 daily targets: sized to bot-measured good runs (see meta.js note)', () => {
  // Post-feel-tuning Baraat medians (dodger/seeker full runs): banked
  // 67/115, distance 1077/1355, maxLine 28/30, venues 3/4, coins 197/341.
  // Easy = solid run, hard = strong run (achievable-but-stretch).
  const seen = {};
  for (let d = 1; d <= 28; d++) {
    for (const mo of ['01', '02', '03', '04']) {
      const m = BR.dailyMission(`2027-${mo}-${String(d).padStart(2, '0')}`);
      (seen[m.metric] = seen[m.metric] || new Set()).add(m.target);
    }
  }
  const bounds = { banked: [30, 70], distance: [550, 1000], maxLine: [14, 26],
    onBeats: [3, 8], venues: [2, 3], coins: [110, 260] };
  for (const [metric, [lo, hi]] of Object.entries(bounds)) {
    assert.ok(seen[metric] && seen[metric].size >= 1, `${metric} rotates in`);
    for (const t of seen[metric]) {
      assert.ok(t >= lo && t <= hi, `${metric} target ${t} within [${lo},${hi}]`);
    }
  }
});

test('phase7 regression: share data/text/card survive garbage fields', () => {
  const data = BR.shareCardData({ banked: '42', tier: { x: 1 }, character: 42,
    city: {} }, null, { headline: { y: 2 } });
  assert.equal(data.banked, 0, 'wrong-type banked sanitizes');
  assert.equal(typeof data.tier, 'string');
  assert.equal(typeof data.headline, 'string');
  assert.equal(typeof data.characterId, 'string');
  const text = BR.shareText({ banked: 'x', daily: true, dateKey: 'garbage',
    character: {}, city: [], tier: {} });
  assert.ok(!text.includes('[object') && !text.includes('garbage'), text);
  assert.equal(BR.drawShareCard({ fillRect() {}, fillText() {} }, 1080, 1350, null),
    false, 'partial ctx returns false instead of throwing');
  assert.equal(BR.drawShareCard(null, 1080, 1350, null), false);
});

test('phase7 regression: spawn garbage inputs cannot stamp NaN or certify unfair chunks', () => {
  assert.equal(BR.spawnDifficulty(NaN), BR.spawnDifficulty(0));
  assert.ok(BR.spawnDifficulty() >= 0 && BR.spawnDifficulty() <= 1);
  assert.ok(BR.spawnDifficulty('x') >= 0 && BR.spawnDifficulty(Infinity) <= 1);
  assert.equal(BR.validateChunk([null], 0, 1200), true, 'null entity ignored');
  assert.equal(BR.validateChunk('junk', 0, 1200), false);
  assert.equal(BR.validateChunk([{ type: 'obstacle', kind: 'cow', x: 270, y: 600 }],
    NaN, 1200), false, 'NaN origin cannot certify');
  assert.equal(BR.validateChunk([{ type: 'obstacle', kind: 'cow', x: NaN, y: 600 }],
    0, 1200), false, 'NaN obstacle cannot certify');
  for (const chunk of [
    BR.makeChunk(BR.createRng(1), 0, NaN, 0.5),
    BR.makeChunk({ next: () => NaN }, 0, 0, 0.5),
    BR.makeChunk({ next: 5 }, 0, 0, 0.5),
    BR.makeChunk(BR.createRng(1), NaN, 0, NaN),
    BR.makeChunk(null, -3, -500, Infinity),
  ]) {
    assert.ok(chunk.entities.length > 0, 'chunk has substance');
    for (const e of chunk.entities) {
      assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y),
        `entity ${e.type}/${e.kind} finite coords`);
    }
    assert.equal(BR.validateChunk(chunk.entities, chunk.entities[0].y - 1200, 2400),
      true, 'chunk validates');
  }
});

test('phase7 regression: spawnAhead heals NaN cursors instead of sticking/wiping', () => {
  const a = freshRun();
  a.state.nextVenueY = NaN;
  a.state.spawnY = a.state.player.y + 100000;
  BR.spawnAhead(a.state);
  assert.ok(Number.isFinite(a.state.nextVenueY), 'venue cursor rescheduled');
  const b = freshRun();
  const before = b.state.entities.length;
  b.state.player.y = NaN;
  BR.spawnAhead(b.state);
  assert.equal(b.state.entities.length, before, 'NaN player y leaves world untouched');
  const c = freshRun();
  c.state.spawnY = NaN; c.state.entities = [];
  BR.spawnAhead(c.state);
  assert.ok(c.state.entities.length > 0, 'NaN spawnY refills');
  assert.ok(Number.isFinite(c.state.spawnY));
  const d = freshRun();
  d.state.entities = 'junk'; d.state.chunkIndex = NaN; d.state.nextId = NaN;
  d.state.spawnY = d.state.player.y;
  assert.doesNotThrow(() => BR.spawnAhead(d.state));
  assert.ok(Array.isArray(d.state.entities) && d.state.entities.length > 0);
  for (const e of d.state.entities) assert.ok(Number.isFinite(e.id), 'ids finite');
});

test('phase7 revive/decline + rapid inputs at logic level', () => {
  const { state } = freshRun();
  state.mode = 'revive'; state.reviveT = 5; state.revivesLeft = 1;
  assert.equal(BR.pauseGame(state), false, 'cannot pause revive overlay');
  assert.equal(BR.revive(state), true);
  assert.equal(BR.revive(state), false, 'double revive rejected');
  assert.equal(state.revivesLeft, 0);
  state.mode = 'revive'; state.reviveT = 5;
  assert.equal(BR.declineRevive(state), true);
  assert.equal(BR.declineRevive(state), false, 'double decline rejected');
  assert.equal(BR.revive(state), false, 'no revive after decline');
  // Blast spam in one tick fires once (cooldown), coins paid once.
  const r = freshRun();
  let fired = 0;
  for (let i = 0; i < 100; i++) if (BR.dholBlast(r.state, 0)) fired++;
  assert.equal(fired, 1);
  assert.equal(r.state.stats.blasts, 1);
  // Garbage dt/input never throws or NaNs the player.
  for (const dt of ['x', NaN, -1, 0, Infinity, null]) BR.stepGame(r.state, dt, {});
  BR.stepGame(r.state, 1 / 60, { targetX: NaN, steer: NaN, blast: true, beatPhase: NaN });
  BR.stepGame(r.state, 1 / 60, { targetX: Infinity, steer: Infinity });
  assert.ok(Number.isFinite(r.state.player.x));
});
