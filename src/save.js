// Baraat Run — versioned, defensive save + missions + coin shop.
// Pure logic, no DOM: storage is injected (localStorage in the
// browser, a stub in tests). Shop is coins only — no real money/ads;
// catalogue + economy notes live in config.js BR.SHOP_ITEMS.
globalThis.BR = globalThis.BR || {};
(function (BR) {
  'use strict';

  BR.SAVE_KEY = 'baraat-run-save-v1';
  var SAVE_VERSION = 1;

  // Missions run in tiers of three; activeMissions deals the first three
  // unfinished. `metric` names match BR.runStats keys. Progress is
  // cumulative across runs, except maxLine which tracks the best line.
  BR.MISSIONS = [
    { id: 'bank-25', text: 'Bank 25 dancers at venues', target: 25, metric: 'banked' },
    { id: 'join-30', text: 'Invite 30 dancers to join', target: 30, metric: 'joined' },
    { id: 'run-800', text: 'Run 800m in total', target: 800, metric: 'distance' },
    { id: 'venue-3', text: 'Deliver to 3 venues', target: 3, metric: 'venues' },
    { id: 'wah-5', text: 'Pull off 5 near misses', target: 5, metric: 'nearMisses' },
    { id: 'line-15', text: 'Grow a line of 15 dancers', target: 15, metric: 'maxLine' },
    { id: 'bank-100', text: 'Bank 100 dancers at venues', target: 100, metric: 'banked' },
    { id: 'run-2500', text: 'Run 2500m in total', target: 2500, metric: 'distance' },
    { id: 'coins-300', text: 'Collect 300 coins', target: 300, metric: 'coins' },
    { id: 'venue-10', text: 'Deliver to 10 venues', target: 10, metric: 'venues' },
    { id: 'line-30', text: 'Grow a line of 30 dancers', target: 30, metric: 'maxLine' },
    { id: 'bank-300', text: 'Bank 300 dancers at venues', target: 300, metric: 'banked' },
    { id: 'blast-10', text: 'Fire 10 dhol blasts', target: 10, metric: 'blasts' },
    { id: 'onbeat-15', text: 'Hit 15 on-beat blasts', target: 15, metric: 'onBeats' },
    { id: 'gate-12', text: 'Choose 12 choice gates', target: 12, metric: 'gates' }
  ];

  function missionReward(mission) {
    var idx = BR.MISSIONS.indexOf(mission);
    var tier = idx < 0 ? 0 : Math.floor(idx / 3);
    return 30 + tier * 30; // 30 / 60 / 90 / 120 coins by tier
  }

  // ---------- shop ----------
  var SHOP_CATS = ['character', 'dhol', 'outfit', 'theme'];
  var UPGRADE_KEYS = ['magnet', 'mood', 'blast', 'revive', 'coin'];

  function shopItems() {
    return Array.isArray(BR.SHOP_ITEMS) ? BR.SHOP_ITEMS : [];
  }

  function findItem(id) {
    if (typeof id !== 'string') return null;
    var items = shopItems();
    for (var i = 0; i < items.length; i++) {
      if (items[i] && items[i].id === id) return items[i];
    }
    return null;
  }

  // Catalogue lookup for shop UI. Returns a shallow copy (perkStats /
  // prices copied too) so callers cannot mutate the catalogue, or
  // null for an unknown id.
  BR.shopItem = function (id) {
    var item = findItem(id);
    if (!item) return null;
    var copy = {};
    for (var k in item) copy[k] = item[k];
    if (item.perkStats) copy.perkStats = Object.assign({}, item.perkStats);
    if (Array.isArray(item.prices)) copy.prices = item.prices.slice();
    return copy;
  };

  function starters() {
    var s = BR.SHOP_STARTERS || {};
    return {
      character: s.character || 'classic',
      dhol: s.dhol || 'dholClassic',
      outfit: s.outfit || 'outfitClassic',
      theme: s.theme || 'themeClassic'
    };
  }

  function defaultShop() {
    var st = starters();
    return {
      owned: [st.character, st.dhol, st.outfit, st.theme],
      equipped: {
        character: st.character, dhol: st.dhol,
        outfit: st.outfit, theme: st.theme
      },
      upgrades: { magnet: 0, mood: 0, blast: 0, revive: 0, coin: 0 }
    };
  }
  BR.defaultShop = defaultShop;

  function maxLevelOf(item) {
    return item && typeof item.maxLevel === 'number' && item.maxLevel > 0
      ? Math.floor(item.maxLevel) : 0;
  }

  // Defensive shop sanitize: starters always owned; unknown ids and
  // upgrade ids dropped from owned; equipped must be an owned item of
  // the right category else the starter; upgrade levels floored and
  // clamped to [0, maxLevel]. Missing shop (v1/v2 save) -> defaults,
  // which is the migration path: coins/best/etc. are untouched.
  function sanitizeShop(raw) {
    var shop = defaultShop();
    if (!raw || typeof raw !== 'object') return shop;
    if (Array.isArray(raw.owned)) {
      raw.owned.forEach(function (id) {
        var item = findItem(id);
        if (item && item.cat !== 'upgrade' &&
            shop.owned.indexOf(id) < 0) {
          shop.owned.push(id);
        }
      });
    }
    if (raw.equipped && typeof raw.equipped === 'object') {
      SHOP_CATS.forEach(function (cat) {
        var item = findItem(raw.equipped[cat]);
        if (item && item.cat === cat &&
            shop.owned.indexOf(item.id) >= 0) {
          shop.equipped[cat] = item.id;
        }
      });
    }
    if (raw.upgrades && typeof raw.upgrades === 'object') {
      UPGRADE_KEYS.forEach(function (key) {
        var item = findItem('up' + key.charAt(0).toUpperCase() + key.slice(1));
        var max = item ? maxLevelOf(item) : 5;
        var lvl = Math.floor(num(raw.upgrades[key], 0));
        shop.upgrades[key] = Math.max(0, Math.min(max, lvl));
      });
    }
    return shop;
  }

  // Canonicalize a live save's shop + coins in place (buy/equip/loadout
  // all go through this, so a hand-edited or pre-shop save heals).
  function ensureShop(save) {
    save.shop = sanitizeShop(save.shop);
    save.coins = Math.floor(num(save.coins, 0));
    return save.shop;
  }

  function priceForLevel(item, level) {
    if (Array.isArray(item.prices) && typeof item.prices[level] === 'number') {
      return item.prices[level];
    }
    var growth = typeof item.growth === 'number' && item.growth > 1
      ? item.growth : 1.8;
    return Math.round(item.price * Math.pow(growth, level) / 5) * 5;
  }

  // Next upgrade price for `id`, or null if unknown / not an upgrade /
  // already maxed.
  BR.upgradePrice = function (save, id) {
    var item = findItem(id);
    if (!item || item.cat !== 'upgrade' || !save || typeof save !== 'object') {
      return null;
    }
    var shop = ensureShop(save);
    var level = shop.upgrades[item.upgradeKey] || 0;
    if (level >= maxLevelOf(item)) return null;
    return priceForLevel(item, level);
  };

  // Buy a character/cosmetic (grants ownership, does NOT auto-equip —
  // UI calls equipItem) or one upgrade level. Deducts coins, never
  // below zero; rejects broke / already-owned / maxed / unknown with
  // no state change. Returns {ok, reason, price, level}: price is the
  // price charged (or that would be charged), level is the resulting
  // upgrade level (null for non-upgrades).
  BR.buyItem = function (save, id) {
    if (!save || typeof save !== 'object') {
      return { ok: false, reason: 'invalid-save', price: null, level: null };
    }
    var item = findItem(id);
    if (!item) {
      return { ok: false, reason: 'unknown-item', price: null, level: null };
    }
    var shop = ensureShop(save);
    if (item.cat === 'upgrade') {
      var level = shop.upgrades[item.upgradeKey] || 0;
      if (level >= maxLevelOf(item)) {
        return { ok: false, reason: 'max-level', price: null, level: level };
      }
      var upPrice = priceForLevel(item, level);
      if (save.coins < upPrice) {
        return { ok: false, reason: 'insufficient-coins', price: upPrice, level: level };
      }
      save.coins -= upPrice;
      shop.upgrades[item.upgradeKey] = level + 1;
      return { ok: true, reason: 'ok', price: upPrice, level: level + 1 };
    }
    if (shop.owned.indexOf(item.id) >= 0) {
      return { ok: false, reason: 'already-owned', price: item.price, level: null };
    }
    if (save.coins < item.price) {
      return { ok: false, reason: 'insufficient-coins', price: item.price, level: null };
    }
    save.coins -= item.price;
    shop.owned.push(item.id);
    return { ok: true, reason: 'ok', price: item.price, level: null };
  };

  // Equip an owned character/cosmetic. Upgrades, unknown and unowned
  // ids return false with no state change.
  BR.equipItem = function (save, id) {
    if (!save || typeof save !== 'object') return false;
    var item = findItem(id);
    if (!item || item.cat === 'upgrade' || SHOP_CATS.indexOf(item.cat) < 0) {
      return false;
    }
    var shop = ensureShop(save);
    if (shop.owned.indexOf(item.id) < 0) return false;
    shop.equipped[item.cat] = item.id;
    return true;
  };

  function round4(n) { return Math.round(n * 10000) / 10000; }

  // Effective loadout for a run / shop preview: equipped ids, upgrade
  // levels, and aggregated numeric perks (character perk + upgrades).
  // Radii are absolute px, multipliers are factors, revives is the
  // total per run (1 base + Encore levels). Starter loadout is
  // exactly neutral (v2 behaviour): joinR=JOIN_R, magnetR=MAGNET_R,
  // moodMult/blastCdMult/coinMult/comboWindowMult=1, revives=1.
  BR.loadout = function (save) {
    var shop = (save && typeof save === 'object')
      ? ensureShop(save) : defaultShop();
    var cfg = BR.CONFIG || {};
    var perks = {
      joinR: typeof cfg.JOIN_R === 'number' ? cfg.JOIN_R : 46,
      magnetR: typeof cfg.MAGNET_R === 'number' ? cfg.MAGNET_R : 138,
      moodMult: 1,
      blastCdMult: 1,
      blastR: typeof cfg.BLAST_R === 'number' ? cfg.BLAST_R : 205,
      revives: 1,
      extraRevives: 0,
      coinMult: 1,
      comboWindowMult: 1
    };
    function applyStats(stats, times) {
      if (!stats) return;
      perks.joinR += (stats.joinRBonus || 0) * times;
      perks.magnetR += (stats.magnetRBonus || 0) * times;
      perks.blastR += (stats.blastRBonus || 0) * times;
      perks.extraRevives += (stats.revives || 0) * times;
      if (stats.moodMult) perks.moodMult *= Math.pow(stats.moodMult, times);
      if (stats.blastCdMult) {
        perks.blastCdMult *= Math.pow(stats.blastCdMult, times);
      }
      if (stats.coinMult) perks.coinMult *= Math.pow(stats.coinMult, times);
      if (stats.comboWindowMult) {
        perks.comboWindowMult *= Math.pow(stats.comboWindowMult, times);
      }
    }
    var character = findItem(shop.equipped.character);
    if (character) applyStats(character.perkStats, 1);
    UPGRADE_KEYS.forEach(function (key) {
      var lvl = shop.upgrades[key] || 0;
      if (!lvl) return;
      var item = findItem('up' + key.charAt(0).toUpperCase() + key.slice(1));
      if (item) applyStats(item.perkStats, lvl);
    });
    perks.revives = 1 + perks.extraRevives;
    perks.moodMult = round4(perks.moodMult);
    perks.blastCdMult = round4(perks.blastCdMult);
    perks.coinMult = round4(perks.coinMult);
    perks.comboWindowMult = round4(perks.comboWindowMult);
    return {
      character: shop.equipped.character,
      dhol: shop.equipped.dhol,
      outfit: shop.equipped.outfit,
      theme: shop.equipped.theme,
      upgrades: Object.assign({}, shop.upgrades),
      perks: perks
    };
  };

  BR.defaultSave = function () {
    return {
      v: SAVE_VERSION,
      best: { distance: 0, banked: 0, line: 0 },
      coins: 0,
      runs: 0,
      missions: {},
      doneMissions: [],
      muted: false,
      reducedMotion: false,
      tutorialDone: false,
      difficulty: 'baraat', // v2: chill|baraat|dhamaka (v1 saves default here)
      lastRun: null, // v2: stats of last exited/finished run for menu card
      shop: defaultShop() // shop add-on: owned/equipped/upgrades
    };
  };

  function num(v, fallback) {
    var n = typeof v === 'number' ? v : Number(v);
    return isFinite(n) && n >= 0 ? n : fallback;
  }

  // Merge whatever survived into a clean save of the exact shape.
  // Unknown/garbage fields are dropped, numbers clamped, never throws.
  function sanitize(raw) {
    var save = BR.defaultSave();
    if (!raw || typeof raw !== 'object') return save;
    if (raw.best && typeof raw.best === 'object') {
      save.best.distance = num(raw.best.distance, 0);
      save.best.banked = num(raw.best.banked, 0);
      save.best.line = num(raw.best.line, 0);
    }
    save.coins = num(raw.coins, 0);
    save.runs = Math.floor(num(raw.runs, 0));
    if (raw.missions && typeof raw.missions === 'object') {
      for (var i = 0; i < BR.MISSIONS.length; i++) {
        var m = BR.MISSIONS[i];
        var p = num(raw.missions[m.id], 0);
        if (p > 0) save.missions[m.id] = Math.min(p, m.target);
      }
    }
    if (Array.isArray(raw.doneMissions)) {
      var known = {};
      BR.MISSIONS.forEach(function (m) { known[m.id] = true; });
      raw.doneMissions.forEach(function (id) {
        if (typeof id === 'string' && known[id] && save.doneMissions.indexOf(id) < 0) {
          save.doneMissions.push(id);
        }
      });
    }
    save.muted = raw.muted === true;
    save.reducedMotion = raw.reducedMotion === true;
    save.tutorialDone = raw.tutorialDone === true;
    save.difficulty = (raw.difficulty === 'chill' || raw.difficulty === 'dhamaka')
      ? raw.difficulty : 'baraat';
    if (raw.lastRun && typeof raw.lastRun === 'object') {
      save.lastRun = {
        distance: num(raw.lastRun.distance, 0),
        banked: num(raw.lastRun.banked, 0),
        coins: num(raw.lastRun.coins, 0),
        maxLine: num(raw.lastRun.maxLine, 0),
        venues: num(raw.lastRun.venues, 0)
      };
    }
    // Shop migration: pre-shop (v1/v2) saves have no shop field and
    // get starter defaults; coins/best above are preserved as-is.
    save.shop = sanitizeShop(raw.shop);
    return save;
  }

  // Copy the canonical shape back onto the caller's save object, so
  // persist/applyRun never wipe fields (incl. shop) they don't touch.
  function assignCanonical(save, clean) {
    save.v = clean.v;
    save.best = clean.best;
    save.coins = clean.coins;
    save.runs = clean.runs;
    save.missions = clean.missions;
    save.doneMissions = clean.doneMissions;
    save.muted = clean.muted;
    save.reducedMotion = clean.reducedMotion;
    save.tutorialDone = clean.tutorialDone;
    save.difficulty = clean.difficulty;
    save.lastRun = clean.lastRun;
    save.shop = clean.shop;
  }

  function resolveStorage(storage) {
    if (storage) return storage;
    try {
      if (typeof localStorage !== 'undefined') return localStorage;
    } catch (err) { /* storage blocked (private mode etc.) */ }
    return null;
  }

  // Defensive load: missing storage, corrupt JSON, or a save from an
  // incompatible version all fall back to a fresh default save.
  BR.loadSave = function (storage) {
    var store = resolveStorage(storage);
    if (!store) return BR.defaultSave();
    var raw = null;
    try {
      if (typeof store === 'string') raw = store;
      else if (typeof store.getItem === 'function') raw = store.getItem(BR.SAVE_KEY);
      else raw = store[BR.SAVE_KEY];
    } catch (err) {
      return BR.defaultSave();
    }
    if (raw == null || raw === '') return BR.defaultSave();
    var parsed = raw;
    if (typeof raw === 'string') {
      try { parsed = JSON.parse(raw); } catch (err) { return BR.defaultSave(); }
    }
    if (!parsed || typeof parsed !== 'object') return BR.defaultSave();
    if (typeof parsed.v === 'number' && parsed.v !== SAVE_VERSION) {
      return BR.defaultSave(); // incompatible version: start clean
    }
    return sanitize(parsed);
  };

  // Persist; returns true on success, false if storage is unavailable
  // or full. Never throws into gameplay.
  BR.persistSave = function (storage, save) {
    var store = resolveStorage(storage);
    if (!store || !save) return false;
    var clean = sanitize(save);
    // Keep the caller's object in the canonical shape too.
    assignCanonical(save, clean);
    try {
      var text = JSON.stringify(clean);
      if (typeof store.setItem === 'function') store.setItem(BR.SAVE_KEY, text);
      else if (typeof store === 'object') store[BR.SAVE_KEY] = text;
      else return false;
      return true;
    } catch (err) {
      return false;
    }
  };

  // The three missions currently on the card: first unfinished, in order.
  BR.activeMissions = function (save) {
    var done = (save && Array.isArray(save.doneMissions)) ? save.doneMissions : [];
    var active = [];
    for (var i = 0; i < BR.MISSIONS.length && active.length < 3; i++) {
      if (done.indexOf(BR.MISSIONS[i].id) < 0) active.push(BR.MISSIONS[i]);
    }
    return active;
  };

  // Fold a finished run (BR.runStats shape) into the save, in place.
  // ONLY the 3 missions active BEFORE this run progress/complete:
  // previously all 15 progressed at once, so one strong first run
  // completed ~7 missions and paid out the whole ladder up front.
  // Missions unlocked by this run start progressing next run.
  // Returns missions completed by this run and the bonus coins they paid;
  // run coins are added to save.coins on top of that bonus.
  BR.applyRunToSave = function (save, stats) {
    if (!save || typeof save !== 'object') save = BR.defaultSave();
    // Canonicalize first; shop survives a run untouched (assignCanonical).
    assignCanonical(save, sanitize(save));

    stats = stats || {};
    var distance = num(stats.distance, 0);
    var banked = num(stats.banked, 0);
    var coins = num(stats.coins, 0);
    var maxLine = num(stats.maxLine != null ? stats.maxLine : stats.line, 0);

    save.runs += 1;
    save.coins += coins;
    if (distance > save.best.distance) save.best.distance = distance;
    if (banked > save.best.banked) save.best.banked = banked;
    if (maxLine > save.best.line) save.best.line = maxLine;
    if (stats.tutorialDone === true) save.tutorialDone = true;

    var values = {
      distance: distance,
      banked: banked,
      coins: coins,
      maxLine: maxLine,
      nearMisses: num(stats.nearMisses, 0),
      venues: num(stats.venues, 0),
      joined: num(stats.joined, 0),
      blasts: num(stats.blasts, 0),
      onBeats: num(stats.onBeats, 0),
      gates: num(stats.gates, 0)
    };

    var completed = [];
    var coinsEarned = 0;
    // Snapshot the active 3 before applying anything (see above).
    BR.activeMissions(save).forEach(function (mission) {
      if (save.doneMissions.indexOf(mission.id) >= 0) return;
      var gain = values[mission.metric] || 0;
      var prev = save.missions[mission.id] || 0;
      var progress = mission.metric === 'maxLine'
        ? Math.max(prev, gain)
        : prev + gain;
      progress = Math.min(progress, mission.target);
      if (progress > 0) save.missions[mission.id] = progress;
      if (progress >= mission.target) {
        save.doneMissions.push(mission.id);
        completed.push(mission);
        coinsEarned += missionReward(mission);
      }
    });
    save.coins += coinsEarned;
    return { completed: completed, coinsEarned: coinsEarned };
  };
})(globalThis.BR);
if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
