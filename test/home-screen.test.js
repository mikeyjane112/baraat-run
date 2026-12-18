'use strict';
/* Phase 5 clean home screen: element count, reachability, relocated
   missions/last-run, conditional festival banner, difficulty pill. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { BR } = require('./load-br');
require('../src/render.js'); // BR.uiButtons / BR.render (Node-safe)
require('../src/main.js'); // DOM-guarded; BR.nextDifficulty

const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
const renderSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'render.js'), 'utf8');

function homeSave(festival) {
  const save = BR.defaultSave();
  save.coins = 123;
  save.best = { distance: 900, banked: 40, line: 20 };
  save.festival = festival || 'off';
  save.lastRun = { distance: 777, banked: 33, coins: 150, maxLine: 18,
    venues: 2, daily: false, dateKey: null, city: 'mumbai', tier: null,
    character: null };
  save.history = [{ banked: 33, distance: 777, coins: 150,
    dateKey: '2026-12-17', city: 'mumbai', tier: 'Baraat', daily: false }];
  return save;
}
const ids = (state, save) => BR.uiButtons(state, { save }).map((b) => b.id);

/* Headless render smoke: capture drawn text, reject NaN coords/emoji. */
function drawnTexts(state, save) {
  const calls = [];
  const ctx = new Proxy({}, {
    get(t, prop) {
      if (prop in t) return t[prop];
      return (...args) => {
        calls.push([String(prop), args]);
        if (prop === 'measureText') return { width: String(args[0]).length * 9 };
        if (String(prop).startsWith('create')) return { addColorStop() {} };
        return undefined;
      };
    },
    set(t, prop, v) { t[prop] = v; return true; },
  });
  BR.render(ctx, state, save, { t: 2, save, beatPulse: 0.5, beatPhase: 0.1 });
  for (const [name, args] of calls) {
    for (const a of args) {
      if (typeof a === 'number') assert.ok(Number.isFinite(a), `${name} NaN coord`);
    }
  }
  const texts = calls.filter(([n]) => n === 'fillText')
    .map(([, a]) => String(a[0])).filter(Boolean);
  assert.ok(!/[\u{1F000}-\u{1FAFF}\u2600-\u27BF]/u.test(texts.join(' ')),
    'no emoji-as-UI in drawn text');
  return texts;
}
const base = { player: { x: 270 }, line: [], entities: [] };

test('home: exactly 9 tappable in 3 grouped rows, PLAY dominant', () => {
  const save = homeSave();
  const btns = BR.uiButtons({ mode: 'ready' }, { save });
  assert.deepEqual(btns.map((b) => b.id),
    ['start', 'difficulty', 'daily', 'shop', 'city',
     'howto', 'mute', 'share', 'stats']);
  // Relocated off home, not deleted (reachability test below).
  for (const gone of ['achievements', 'diffChill', 'diffBaraat',
                      'diffDhamaka', 'festivalCycle']) {
    assert.ok(!btns.some((b) => b.id === gone), `${gone} off home`);
  }
  const play = btns[0];
  for (const b of btns) {
    assert.ok(b.h >= 62 && b.w >= 100, `${b.id} thumb target ${b.w}x${b.h}`);
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= 540 && b.y + b.h <= 960,
      `${b.id} inside 540x960`);
    if (b.id !== 'start') assert.ok(play.w * play.h > b.w * b.h,
      `PLAY larger than ${b.id}`);
  }
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
    const a = btns[i], b = btns[j];
    assert.ok(!(a.x < b.x + b.w && b.x < a.x + a.w &&
      a.y < b.y + b.h && b.y < a.y + a.h), `${a.id} overlaps ${b.id}`);
  }
  // Rows share a y (secondary + quiet icon row), generous gaps between.
  const row = (list) => list.map((id) => btns.find((b) => b.id === id).y);
  assert.equal(new Set(row(['daily', 'shop', 'city'])).size, 1);
  assert.equal(new Set(row(['howto', 'mute', 'share', 'stats'])).size, 1);
});

test('home: every destination still reachable, nothing deleted', () => {
  const save = homeSave();
  const home = ids({ mode: 'ready' }, save);
  for (const id of ['start', 'daily', 'shop', 'city', 'howto', 'mute',
                    'share', 'stats', 'difficulty']) {
    assert.ok(home.includes(id), `${id} on home`);
  }
  // Trophies: home -> Stats -> TROPHIES; back from trophies -> Stats.
  assert.deepEqual(ids({ mode: 'ready', screen: 'stats' }, save),
    ['screenBack', 'achievements']);
  assert.deepEqual(ids({ mode: 'ready', screen: 'achievements' }, save),
    ['screenBack']);
  assert.match(mainSrc, /state\.screen==='achievements'\?'stats':null/);
  // Festival cycling still on City; daily play; shop tabs; how-to close.
  assert.ok(ids({ mode: 'ready', screen: 'city' }, save).includes('festivalCycle'));
  assert.ok(ids({ mode: 'ready', screen: 'daily' }, save).includes('dailyPlay'));
  assert.ok(ids({ mode: 'ready', screen: 'share' }, save).includes('shareSave'));
  const shop = ids({ mode: 'ready', showShop: true, shopTab: 'character' }, save);
  assert.ok(shop.includes('shopBack') && shop.some((id) => id.startsWith('shopTab_')));
  assert.deepEqual(ids({ mode: 'ready', showHowTo: true }, save), ['closeHowto']);
  // Main dispatches every home id.
  for (const id of home) assert.ok(mainSrc.includes(`'${id}'`), `main: ${id}`);
});

test('home: missions + last run moved to Stats, absent from home', () => {
  const save = homeSave();
  const mission = BR.activeMissions(save)[0].text;
  const home = drawnTexts({ mode: 'ready', ...base }, save).join(' | ');
  assert.ok(!home.includes('MISSIONS'), 'no missions panel on home');
  assert.ok(!home.includes(mission), 'no mission text on home');
  assert.ok(!home.includes('777'), 'no last-run strip on home');
  assert.ok(home.includes('PLAY') && home.includes('BEST 900m') &&
    home.includes('123'), 'title/PLAY/coin+best chips on home');
  const stats = drawnTexts({ mode: 'ready', screen: 'stats', ...base }, save)
    .join(' | ');
  assert.ok(stats.includes('LAST RUN') && stats.includes('777m'),
    'last run on Stats');
  assert.ok(stats.includes('MISSIONS') && stats.includes(mission),
    'missions on Stats');
  assert.ok(stats.includes('TROPHIES'), 'trophies entry on Stats');
});

test('home: festival banner only while a festival is active', () => {
  const off = drawnTexts({ mode: 'ready', ...base }, homeSave('off')).join(' | ');
  assert.ok(!/Season/.test(off), 'no banner when festival off');
  const diwali = drawnTexts({ mode: 'ready', ...base }, homeSave('diwali'))
    .join(' | ');
  assert.ok(diwali.includes('Diwali Season'), 'slim banner when active');
});

test('home: difficulty pill cycles, defaults Baraat, persists as before', () => {
  assert.equal(BR.nextDifficulty('chill'), 'baraat');
  assert.equal(BR.nextDifficulty('baraat'), 'dhamaka');
  assert.equal(BR.nextDifficulty('dhamaka'), 'chill');
  assert.equal(BR.nextDifficulty('junk'), 'baraat');
  assert.equal(BR.nextDifficulty(undefined), 'baraat');
  assert.equal(BR.defaultSave().difficulty, 'baraat');
  assert.match(mainSrc, /case'difficulty':setDifficulty\(BR\.nextDifficulty\(save\.difficulty\)\)/);
  assert.match(mainSrc, /save\.difficulty = name;[\s\S]*?BR\.persistSave\(storage, save\)/);
  // All three options visible on the one pill.
  const home = drawnTexts({ mode: 'ready', ...base }, homeSave()).join(' | ');
  for (const label of ['CHILL', 'BARAAT', 'DHAMAKA']) {
    assert.ok(home.includes(label), `${label} on difficulty pill`);
  }
});

test('home: exit-to-menu lands on the clean home, screens smoke-render', () => {
  // exitToMenu resets to a bare ready state: no shop/screen/howto overlay,
  // so uiButtons is exactly the clean-home set asserted above.
  assert.match(mainSrc, /state\.mode = 'ready';\s*\n\s*state\.showHowTo = false;\s*\n\s*state\.showShop = false; state\.screen = null;/);
  const save = homeSave('diwali');
  for (const state of [
    { mode: 'ready', ...base },
    { mode: 'ready', screen: 'stats', ...base },
    { mode: 'ready', screen: 'achievements', ...base },
    { mode: 'ready', screen: 'daily', ...base },
    { mode: 'ready', screen: 'city', ...base },
    { mode: 'ready', screen: 'share', ...base },
    { mode: 'ready', showShop: true, shopTab: 'upgrade', ...base },
    { mode: 'ready', showHowTo: true, ...base },
    { mode: 'paused', ...base },
    { mode: 'over', player: { x: 270 }, line: [], entities: [] },
  ]) {
    assert.ok(drawnTexts(state, save).length > 5,
      `smoke ${state.screen || state.mode} draws text`);
  }
  assert.ok(!/difficultyBtns/.test(renderSrc), 'old 3-button difficulty gone');
});
