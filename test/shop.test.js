'use strict';
/* Shop (coins only): catalogue, buy/equip/upgrade APIs, loadout perks,
   save migration/round-trip, and logic applying perks. Starter loadout
   must stay exactly neutral so v2 difficulty numbers hold. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BR, entity, suppressSpawns, stepFor, giveLine, fakeStorage } =
  require('./load-br');

const C = () => BR.CONFIG;

function richSave(coins) {
  const save = BR.defaultSave();
  save.coins = coins == null ? 100000 : coins;
  return save;
}

/* Fresh playing state from a (possibly shopped) save, spawns suppressed. */
function runWith(save) {
  const state = BR.createGame({ seed: 777, tutorial: false });
  BR.startRun(state, save, { tutorial: false });
  suppressSpawns(state);
  return state;
}

function buyAndEquip(save, id) {
  const res = BR.buyItem(save, id);
  assert.equal(res.ok, true, `buy ${id}: ${res.reason}`);
  assert.equal(BR.equipItem(save, id), true, `equip ${id}`);
}

test('shop catalogue: counts, unique ids, starters free, upgrades leveled', () => {
  const items = BR.SHOP_ITEMS;
  assert.ok(Array.isArray(items) && items.length >= 18, 'catalogue present');
  const ids = new Set();
  for (const it of items) {
    assert.ok(it.id && !ids.has(it.id), `unique id ${it.id}`);
    ids.add(it.id);
    assert.ok(['character', 'dhol', 'outfit', 'theme', 'upgrade'].includes(it.cat),
      `${it.id} cat`);
    assert.ok(it.name && it.desc && it.perk, `${it.id} name/desc/perk`);
    assert.ok(Number.isFinite(it.price) && it.price >= 0, `${it.id} price`);
  }
  const byCat = (cat) => items.filter((i) => i.cat === cat);
  assert.ok(byCat('character').length >= 5, '>=5 characters');
  for (const id of ['classic', 'dj', 'groom', 'queen', 'bhangra']) {
    assert.ok(BR.shopItem(id), `character ${id}`);
    assert.equal(BR.shopItem(id).cat, 'character');
  }
  assert.ok(byCat('dhol').length >= 3, '>=3 dhol skins');
  assert.ok(byCat('outfit').length >= 2, '>=2 outfit packs');
  assert.ok(byCat('theme').length >= 3, '>=3 street themes');
  // Exactly one free starter per equippable category, matching SHOP_STARTERS.
  for (const cat of ['character', 'dhol', 'outfit', 'theme']) {
    const free = byCat(cat).filter((i) => i.price === 0);
    assert.equal(free.length, 1, `${cat} one starter`);
    assert.equal(free[0].id, BR.SHOP_STARTERS[cat], `${cat} starter id`);
  }
  // First paid character ~3-5 typical (~100 coin) runs.
  const dj = BR.shopItem('dj');
  assert.ok(dj.price >= 250 && dj.price <= 550, `dj price ${dj.price} ~3-5 runs`);
  // Upgrades: exact contract ids, max levels, rising per-level prices.
  for (const id of ['upMagnet', 'upMood', 'upBlast', 'upRevive', 'upCoin']) {
    const it = BR.shopItem(id);
    assert.ok(it && it.cat === 'upgrade', `${id} upgrade`);
    assert.ok(it.maxLevel >= 2 && it.maxLevel <= 5, `${id} maxLevel`);
    assert.equal(it.prices.length, it.maxLevel, `${id} price table length`);
    assert.equal(it.price, it.prices[0], `${id} price = first level price`);
    for (let i = 1; i < it.prices.length; i++) {
      assert.ok(it.prices[i] > it.prices[i - 1], `${id} price rises at lvl ${i}`);
    }
  }
  assert.equal(BR.shopItem('upRevive').maxLevel, 2, 'revive max 2 extra');
  assert.equal(BR.shopItem('nope'), null, 'unknown item -> null');
  // shopItem returns a copy: mutating it cannot corrupt the catalogue.
  const copy = BR.shopItem('dj');
  copy.price = 1; copy.perkStats.joinRBonus = 999;
  assert.equal(BR.shopItem('dj').price, dj.price);
  assert.notEqual(BR.shopItem('dj').perkStats.joinRBonus, 999);
});

test('shop defaults: starter owned/equipped, neutral loadout (= v2)', () => {
  const save = BR.defaultSave();
  assert.deepEqual(save.shop.equipped, {
    character: 'classic', dhol: 'dholClassic',
    outfit: 'outfitClassic', theme: 'themeClassic',
  });
  for (const id of Object.values(BR.SHOP_STARTERS)) {
    assert.ok(save.shop.owned.includes(id), `${id} owned by default`);
  }
  assert.deepEqual(save.shop.upgrades,
    { magnet: 0, mood: 0, blast: 0, revive: 0, coin: 0 });
  const lo = BR.loadout(save);
  assert.equal(lo.character, 'classic');
  assert.equal(lo.perks.joinR, C().JOIN_R);
  assert.equal(lo.perks.magnetR, C().MAGNET_R);
  assert.equal(lo.perks.blastR, C().BLAST_R);
  assert.equal(lo.perks.moodMult, 1);
  assert.equal(lo.perks.blastCdMult, 1);
  assert.equal(lo.perks.coinMult, 1);
  assert.equal(lo.perks.comboWindowMult, 1);
  assert.equal(lo.perks.revives, 1);
  // Independent copies, not shared singletons.
  const other = BR.defaultSave();
  save.shop.owned.push('dj'); save.shop.upgrades.magnet = 3;
  assert.ok(!other.shop.owned.includes('dj'));
  assert.equal(other.shop.upgrades.magnet, 0);
  // loadout tolerates garbage saves.
  assert.equal(BR.loadout(null).character, 'classic');
  assert.equal(BR.loadout({}).perks.revives, 1);
});

test('buyItem: deducts + grants, equip switches, rejects broke/owned/unknown', () => {
  const save = richSave(1000);
  const djPrice = BR.shopItem('dj').price;
  const res = BR.buyItem(save, 'dj');
  assert.deepEqual(
    { ok: res.ok, reason: res.reason, price: res.price },
    { ok: true, reason: 'ok', price: djPrice });
  assert.equal(save.coins, 1000 - djPrice, 'coins deducted exactly');
  assert.ok(save.shop.owned.includes('dj'), 'ownership granted');
  assert.equal(save.shop.equipped.character, 'classic',
    'buy does not auto-equip');
  assert.equal(BR.equipItem(save, 'dj'), true);
  assert.equal(save.shop.equipped.character, 'dj');
  assert.equal(BR.equipItem(save, 'classic'), true, 'can re-equip starter');
  assert.equal(save.shop.equipped.character, 'classic');

  // Already owned (incl. free starter): rejected, no charge.
  for (const id of ['dj', 'classic', 'dholClassic']) {
    const before = save.coins;
    const r = BR.buyItem(save, id);
    assert.equal(r.ok, false, `${id} rebuy rejected`);
    assert.equal(r.reason, 'already-owned');
    assert.equal(save.coins, before, 'no charge on owned');
  }
  // Broke: rejected, coins never negative, nothing granted.
  const broke = richSave(BR.shopItem('groom').price - 1);
  const r2 = BR.buyItem(broke, 'groom');
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'insufficient-coins');
  assert.equal(r2.price, BR.shopItem('groom').price);
  assert.ok(broke.coins >= 0 && !broke.shop.owned.includes('groom'));
  // Exact-price purchase succeeds and leaves 0.
  const exact = richSave(BR.shopItem('groom').price);
  assert.equal(BR.buyItem(exact, 'groom').ok, true);
  assert.equal(exact.coins, 0);
  // Unknown / garbage.
  for (const id of ['nope', '', null, 42]) {
    const r = BR.buyItem(save, id);
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'unknown-item');
  }
  assert.equal(BR.buyItem(null, 'dj').ok, false);
  assert.equal(BR.buyItem(null, 'dj').reason, 'invalid-save');
});

test('equipItem: rejects unowned, upgrades and unknown', () => {
  const save = richSave();
  assert.equal(BR.equipItem(save, 'queen'), false, 'unowned character');
  assert.equal(BR.equipItem(save, 'dholNeon'), false, 'unowned cosmetic');
  assert.equal(BR.equipItem(save, 'upMagnet'), false, 'upgrades not equippable');
  assert.equal(BR.equipItem(save, 'nope'), false);
  assert.equal(BR.equipItem(null, 'classic'), false);
  assert.equal(save.shop.equipped.character, 'classic', 'unchanged');
  buyAndEquip(save, 'themeNeonNight');
  assert.equal(save.shop.equipped.theme, 'themeNeonNight');
  assert.equal(BR.loadout(save).theme, 'themeNeonNight');
});

test('upgrades: price rises per level, levels cap, broke/maxed rejected', () => {
  const save = richSave();
  const item = BR.shopItem('upMagnet');
  let spent = 0;
  for (let lvl = 0; lvl < item.maxLevel; lvl++) {
    assert.equal(BR.upgradePrice(save, 'upMagnet'), item.prices[lvl],
      `price at level ${lvl}`);
    const before = save.coins;
    const r = BR.buyItem(save, 'upMagnet');
    assert.equal(r.ok, true);
    assert.equal(r.price, item.prices[lvl]);
    assert.equal(r.level, lvl + 1, 'resulting level reported');
    assert.equal(before - save.coins, item.prices[lvl], 'deducted');
    spent += item.prices[lvl];
  }
  assert.equal(save.shop.upgrades.magnet, item.maxLevel);
  assert.equal(BR.upgradePrice(save, 'upMagnet'), null, 'maxed -> null price');
  const before = save.coins;
  const r = BR.buyItem(save, 'upMagnet');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'max-level');
  assert.equal(save.coins, before, 'no charge when maxed');
  assert.ok(spent > item.price * item.maxLevel, 'total cost rises with levels');

  // Broke mid-ladder: no level, no negative coins.
  const poor = richSave(BR.shopItem('upCoin').prices[0]);
  assert.equal(BR.buyItem(poor, 'upCoin').ok, true);
  assert.equal(poor.coins, 0);
  const r2 = BR.buyItem(poor, 'upCoin');
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'insufficient-coins');
  assert.equal(poor.shop.upgrades.coin, 1);
  assert.ok(poor.coins >= 0);
  // upgradePrice guards.
  assert.equal(BR.upgradePrice(save, 'dj'), null, 'non-upgrade');
  assert.equal(BR.upgradePrice(save, 'nope'), null, 'unknown');
  assert.equal(BR.upgradePrice(null, 'upMood'), null, 'no save');
});

test('loadout: character perk + upgrades aggregate', () => {
  const save = richSave();
  buyAndEquip(save, 'dj');
  BR.buyItem(save, 'upMagnet'); BR.buyItem(save, 'upMagnet');
  let lo = BR.loadout(save);
  assert.equal(lo.perks.joinR, C().JOIN_R + 12 + 2 * 4, 'dj + magnet joinR');
  assert.equal(lo.perks.magnetR, C().MAGNET_R + 18 + 2 * 16, 'dj + magnet magnetR');
  assert.equal(lo.upgrades.magnet, 2);

  const save2 = richSave();
  buyAndEquip(save2, 'groom');
  for (let i = 0; i < 5; i++) BR.buyItem(save2, 'upMood');
  lo = BR.loadout(save2);
  assert.ok(Math.abs(lo.perks.moodMult - 0.92 * Math.pow(0.96, 5)) < 0.001,
    `groom+mood moodMult ${lo.perks.moodMult}`);

  const save3 = richSave();
  buyAndEquip(save3, 'bhangra');
  for (let i = 0; i < 5; i++) BR.buyItem(save3, 'upCoin');
  BR.buyItem(save3, 'upRevive'); BR.buyItem(save3, 'upRevive');
  lo = BR.loadout(save3);
  assert.ok(Math.abs(lo.perks.coinMult - 1.08 * Math.pow(1.05, 5)) < 0.001,
    `bhangra+coin coinMult ${lo.perks.coinMult}`);
  assert.equal(lo.perks.comboWindowMult, 1.25);
  assert.equal(lo.perks.revives, 3, '1 base + 2 Encore');
  assert.equal(lo.perks.extraRevives, 2);

  const save4 = richSave();
  buyAndEquip(save4, 'queen');
  for (let i = 0; i < 5; i++) BR.buyItem(save4, 'upBlast');
  lo = BR.loadout(save4);
  assert.equal(lo.perks.blastR, C().BLAST_R + 30, 'queen blast radius');
  assert.ok(Math.abs(lo.perks.blastCdMult - Math.pow(0.92, 5)) < 0.001,
    `turbo blastCdMult ${lo.perks.blastCdMult}`);
});

test('save: shop round-trip; applyRunToSave does not wipe shop', () => {
  const storage = fakeStorage();
  const save = richSave(5000);
  buyAndEquip(save, 'queen');
  buyAndEquip(save, 'dholNeon');
  BR.buyItem(save, 'upBlast'); BR.buyItem(save, 'upRevive');
  const coins = save.coins;
  assert.equal(BR.persistSave(storage, save), true);
  const loaded = BR.loadSave(storage);
  assert.equal(loaded.coins, coins);
  assert.deepEqual(loaded.shop, save.shop, 'shop survives round-trip');
  assert.equal(BR.loadout(loaded).character, 'queen');

  const shopBefore = JSON.stringify(loaded.shop);
  BR.applyRunToSave(loaded, {
    distance: 500, banked: 10, coins: 80, maxLine: 12,
    nearMisses: 1, venues: 1, joined: 15, blasts: 2, onBeats: 1, gates: 1,
  });
  assert.equal(JSON.stringify(loaded.shop), shopBefore,
    'applyRun preserves shop');
  assert.ok(loaded.coins >= coins + 80, 'run coins still credited');
});

test('save migration: v1 save without shop/difficulty keeps coins/best', () => {
  const v1 = JSON.stringify({
    v: 1, best: { distance: 900, banked: 30, line: 12 },
    coins: 432, runs: 4, missions: {}, doneMissions: [],
    muted: true, reducedMotion: false, tutorialDone: true,
  });
  const save = BR.loadSave(fakeStorage({ [BR.SAVE_KEY]: v1 }));
  assert.equal(save.coins, 432, 'coins preserved');
  assert.deepEqual(save.best, { distance: 900, banked: 30, line: 12 });
  assert.equal(save.difficulty, 'baraat');
  assert.equal(save.shop.equipped.character, 'classic', 'shop defaults added');
  assert.ok(save.shop.owned.includes('classic'));
  assert.deepEqual(save.shop.upgrades,
    { magnet: 0, mood: 0, blast: 0, revive: 0, coin: 0 });
  // And the migrated save can immediately shop with its old coins.
  assert.equal(BR.buyItem(save, 'dj').ok, true, '432 coins buys DJ Bhai');
});

test('save sanitize: corrupt shop healed (unknown/unowned/clamped)', () => {
  const raw = JSON.stringify({
    v: 1, coins: 100,
    shop: {
      owned: ['dj', 'hacker-item', 'upMagnet', 'dj', 42],
      equipped: {
        character: 'queen', // unowned -> starter
        dhol: 'dj', // wrong category -> starter
        outfit: 'outfitRoyal', // unowned -> starter
        theme: 'themeClassic',
      },
      upgrades: { magnet: 99, mood: -3, blast: 2.9, revive: 7, coin: 'x' },
    },
  });
  const save = BR.loadSave(fakeStorage({ [BR.SAVE_KEY]: raw }));
  assert.ok(save.shop.owned.includes('dj'));
  assert.ok(!save.shop.owned.includes('hacker-item'), 'unknown dropped');
  assert.ok(!save.shop.owned.includes('upMagnet'), 'upgrade id dropped');
  assert.equal(save.shop.owned.filter((i) => i === 'dj').length, 1, 'deduped');
  assert.equal(save.shop.equipped.character, 'classic');
  assert.equal(save.shop.equipped.dhol, 'dholClassic');
  assert.equal(save.shop.equipped.outfit, 'outfitClassic');
  assert.equal(save.shop.upgrades.magnet, 5, 'clamped to max');
  assert.equal(save.shop.upgrades.mood, 0, 'negative clamped');
  assert.equal(save.shop.upgrades.blast, 2, 'floored');
  assert.equal(save.shop.upgrades.revive, 2, 'revive clamped to 2');
  assert.equal(save.shop.upgrades.coin, 0, 'garbage -> 0');
  // Garbage shop shapes entirely.
  for (const junk of ['x', 42, [], { owned: 'dj', equipped: 1, upgrades: [] }]) {
    const s = BR.loadSave(fakeStorage({
      [BR.SAVE_KEY]: JSON.stringify({ v: 1, coins: 7, shop: junk }),
    }));
    assert.equal(s.coins, 7);
    assert.equal(s.shop.equipped.character, 'classic');
    assert.equal(BR.loadout(s).perks.revives, 1);
  }
});

test('logic: startRun stamps loadout/character/cosmetics for render', () => {
  const save = richSave();
  buyAndEquip(save, 'groom');
  buyAndEquip(save, 'dholRoyal');
  buyAndEquip(save, 'outfitFestival');
  buyAndEquip(save, 'themeGolden');
  const state = runWith(save);
  assert.equal(state.character, 'groom');
  assert.equal(state.dholSkin, 'dholRoyal');
  assert.equal(state.outfit, 'outfitFestival');
  assert.equal(state.shopTheme, 'themeGolden');
  assert.equal(state.loadout.character, 'groom');
  assert.equal(state.theme, 0, 'numeric street theme untouched');
  assert.equal(state.revivesLeft, 1);
  assert.equal(state.reviveUsed, false);
  // No save at all -> neutral starter, no crash.
  const bare = BR.createGame({ seed: 1, tutorial: false });
  BR.startRun(bare, null, { tutorial: false });
  assert.equal(bare.character, 'classic');
  assert.equal(bare.loadout.perks.coinMult, 1);
  assert.equal(bare.player.blastCdMax, C().BLAST_CD, 'stock blast cd');
});

test('logic: blast cooldown shorter + queen radius pulls farther dancers', () => {
  const save = richSave();
  buyAndEquip(save, 'queen');
  for (let i = 0; i < 5; i++) BR.buyItem(save, 'upBlast');
  const state = runWith(save);
  const expectedCd = C().BLAST_CD * Math.pow(0.92, 5);
  assert.ok(Math.abs(state.player.blastCdMax - expectedCd) < 0.01,
    `blastCdMax ${state.player.blastCdMax} ~ ${expectedCd}`);
  // Dancer 225px away: outside stock BLAST_R (205), inside queen's 235.
  state.entities.push(entity('dancer', 'normal',
    state.player.x, state.player.y + 225));
  assert.equal(BR.dholBlast(state), true);
  assert.equal(state.line.length, 1, 'queen blast pulled the dancer in');
  assert.ok(state.player.blastCd < C().BLAST_CD, 'cooldown shorter than stock');
  assert.ok(Math.abs(state.player.blastCd - expectedCd) < 0.01);

  // Stock control: same dancer is NOT pulled, cd is exactly BLAST_CD.
  const stock = runWith(BR.defaultSave());
  stock.entities.push(entity('dancer', 'normal',
    stock.player.x, stock.player.y + 225));
  assert.equal(BR.dholBlast(stock), true);
  assert.equal(stock.line.length, 0, 'stock blast radius unchanged');
  assert.equal(stock.player.blastCd, C().BLAST_CD);
});

test('logic: mood drains slower with groom + Chai Stamina', () => {
  const save = richSave();
  buyAndEquip(save, 'groom');
  for (let i = 0; i < 5; i++) BR.buyItem(save, 'upMood');
  const boosted = runWith(save);
  const stock = runWith(BR.defaultSave());
  const ratio = BR.difficultyAt(boosted).moodDrain /
    BR.difficultyAt(stock).moodDrain;
  assert.ok(Math.abs(ratio - 0.92 * Math.pow(0.96, 5)) < 0.001,
    `mood drain ratio ${ratio}`);
  assert.equal(BR.difficultyAt(boosted).curveMoodDrain,
    BR.difficultyAt(stock).curveMoodDrain, 'raw curve unchanged');
  // And it holds in actual stepping, not just the profile readout.
  stepFor(boosted, 3, {});
  stepFor(stock, 3, {});
  assert.ok(boosted.player.mood > stock.player.mood,
    `boosted mood ${boosted.player.mood} > stock ${stock.player.mood}`);
});

test('logic: DJ Bhai join radius catches dancers stock radius misses', () => {
  const save = richSave();
  buyAndEquip(save, 'dj'); // joinR 46 -> 58
  const state = runWith(save);
  state.entities.push(entity('dancer', 'normal',
    state.player.x + 55, state.player.y));
  stepFor(state, 0.1, {});
  assert.equal(state.line.length, 1, 'dancer at 55px joined DJ Bhai');

  const stock = runWith(BR.defaultSave());
  stock.entities.push(entity('dancer', 'normal',
    stock.player.x + 55, stock.player.y));
  stepFor(stock, 0.1, {});
  assert.equal(stock.line.length, 0, 'stock join radius misses at 55px');
});

test('logic: extra revive works twice, then run ends; reviveUsed compat', () => {
  const save = richSave();
  BR.buyItem(save, 'upRevive'); // 2 revives total
  const state = runWith(save);
  assert.equal(state.revivesMax, 2);
  assert.equal(state.revivesLeft, 2);

  const die = () => {
    state.player.mood = 0.01;
    state.player.invuln = 0;
    stepFor(state, 0.2, {});
  };
  die();
  assert.equal(state.mode, 'revive', 'first death offers revive');
  assert.equal(BR.revive(state), true);
  assert.equal(state.mode, 'playing');
  assert.equal(state.reviveUsed, true, 'compat flag set after first use');
  assert.equal(state.revivesLeft, 1);
  assert.equal(state.reviveAvailable, true, 'one Encore left');

  die();
  assert.equal(state.mode, 'revive', 'second death offers Encore revive');
  assert.equal(BR.revive(state), true);
  assert.equal(state.revivesLeft, 0);
  assert.equal(state.reviveAvailable, false);

  die();
  assert.equal(state.mode, 'over', 'third death ends the run');
  assert.equal(BR.runStats(state).revivesUsed, 2);

  // Stock control: one revive only (v2 behaviour).
  const stock = runWith(BR.defaultSave());
  stock.player.mood = 0.01;
  stepFor(stock, 0.2, {});
  assert.equal(stock.mode, 'revive');
  assert.equal(BR.revive(stock), true);
  stock.player.mood = 0.01;
  stepFor(stock, 0.2, {});
  assert.equal(stock.mode, 'over', 'stock second death is final');
});

test('logic: coin bonus applies to venue banking (incl. gate x2)', () => {
  function bankGain(save, gateMult) {
    const state = runWith(save);
    giveLine(state, 10); // valueSum 10, lineMult x3, tier Baraat x1.25
    if (gateMult) state.player.bankCoinMult = gateMult;
    state.entities.push(entity('venue', null,
      state.player.x, state.player.y + 60));
    const coins0 = state.player.coins;
    stepFor(state, 0.5, {}, (s) => s.player.venues >= 1);
    assert.equal(state.player.venues, 1, 'banked at venue');
    return state.player.coins - coins0;
  }
  const stockGain = bankGain(BR.defaultSave());
  assert.equal(stockGain, Math.round(10 * 3 * 1.25), 'stock bank = v2 math');

  const save = richSave();
  buyAndEquip(save, 'bhangra'); // +8%
  for (let i = 0; i < 5; i++) BR.buyItem(save, 'upCoin'); // +5%/lvl
  const mult = BR.loadout(save).perks.coinMult;
  const boostedGain = bankGain(save);
  assert.equal(boostedGain, Math.round(10 * 3 * 1.25 * mult),
    `boosted bank ${boostedGain} = stock x ${mult}`);
  assert.ok(boostedGain > stockGain);
  // Gate x2 and shop bonus stack multiplicatively.
  const gateGain = bankGain(save, 2);
  assert.equal(gateGain, Math.round(10 * 3 * 1.25 * 2 * mult));
});

test('logic: bhangra combo window lasts longer', () => {
  const save = richSave();
  buyAndEquip(save, 'bhangra');
  const state = runWith(save);
  // Near-miss an obstacle to start a combo, then read the window.
  const stock = runWith(BR.defaultSave());
  const hb = BR.entityHitbox(entity('obstacle', 'puddle', 0, 0));
  for (const s of [state, stock]) {
    s.entities.push(entity('obstacle', 'puddle',
      s.player.x + hb.r + 36, s.player.y + 200));
    stepFor(s, 4, {}, (st) => st.player.combo >= 1);
  }
  assert.ok(state.player.combo >= 1 && stock.player.combo >= 1, 'combos started');
  assert.ok(state.player.comboT > stock.player.comboT,
    `bhangra comboT ${state.player.comboT} > stock ${stock.player.comboT}`);
});
