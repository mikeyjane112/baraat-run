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
    save.coins = Math.min(1e9, Math.floor(num(save.coins, 0)));
    save.stats = sanitizeStats(save.stats, save.best);
    return save.shop;
  }

  function spendCoins(save, price) {
    save.coins -= price;
    save.stats.totalCoinsSpent += price;
  }

  // A catalogue price must be a finite, non-negative number; anything
  // else (missing/NaN/negative from a bad catalogue edit) is invalid
  // and the buy is rejected instead of minting NaN coins / free items.
  function validPrice(p) {
    return typeof p === 'number' && isFinite(p) && p >= 0
      ? Math.floor(p) : null;
  }
  function priceForLevel(item, level) {
    if (Array.isArray(item.prices) && level < item.prices.length) {
      // A listed-but-invalid price rejects the buy; only a missing
      // entry falls through to the growth formula.
      return validPrice(item.prices[level]);
    }
    var base = validPrice(item.price);
    if (base === null) return null;
    var growth = typeof item.growth === 'number' && isFinite(item.growth) &&
      item.growth > 1 ? item.growth : 1.8;
    return Math.round(base * Math.pow(growth, level) / 5) * 5;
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
      if (upPrice === null) {
        return { ok: false, reason: 'invalid-price', price: null, level: level };
      }
      if (save.coins < upPrice) {
        return { ok: false, reason: 'insufficient-coins', price: upPrice, level: level };
      }
      spendCoins(save, upPrice);
      shop.upgrades[item.upgradeKey] = level + 1;
      return { ok: true, reason: 'ok', price: upPrice, level: level + 1 };
    }
    var price = validPrice(item.price);
    if (price === null) {
      return { ok: false, reason: 'invalid-price', price: null, level: null };
    }
    if (shop.owned.indexOf(item.id) >= 0) {
      return { ok: false, reason: 'already-owned', price: price, level: null };
    }
    if (save.coins < price) {
      return { ok: false, reason: 'insufficient-coins', price: price, level: null };
    }
    spendCoins(save, price);
    shop.owned.push(item.id);
    return { ok: true, reason: 'ok', price: price, level: null };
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
      if (!stats || typeof stats !== 'object') return;
      // Only finite numbers count: a bad catalogue edit must not turn
      // radii/multipliers into NaN (which would poison logic maths).
      function add(key, field) {
        var v = stats[field];
        if (typeof v === 'number' && isFinite(v)) perks[key] += v * times;
      }
      function mult(key, field) {
        var v = stats[field];
        if (typeof v === 'number' && isFinite(v) && v > 0) {
          perks[key] *= Math.pow(v, times);
        }
      }
      add('joinR', 'joinRBonus');
      add('magnetR', 'magnetRBonus');
      add('blastR', 'blastRBonus');
      add('extraRevives', 'revives');
      mult('moodMult', 'moodMult');
      mult('blastCdMult', 'blastCdMult');
      mult('coinMult', 'coinMult');
      mult('comboWindowMult', 'comboWindowMult');
    }
    var character = findItem(shop.equipped.character);
    if (character) applyStats(character.perkStats, 1);
    UPGRADE_KEYS.forEach(function (key) {
      var lvl = shop.upgrades[key] || 0;
      if (!lvl) return;
      var item = findItem('up' + key.charAt(0).toUpperCase() + key.slice(1));
      if (item) applyStats(item.perkStats, lvl);
    });
    // Sane bounds whatever the catalogue says (legit max loadout is
    // joinR 66 / magnetR 218 / blastR 235 / revives 3 / mults < 1.4).
    function clampPerk(v, lo, hi, fallback) {
      return typeof v === 'number' && isFinite(v)
        ? Math.max(lo, Math.min(hi, v)) : fallback;
    }
    perks.joinR = clampPerk(perks.joinR, 0, 1000, 46);
    perks.magnetR = clampPerk(perks.magnetR, 0, 1000, 138);
    perks.blastR = clampPerk(perks.blastR, 0, 1000, 205);
    perks.extraRevives = Math.floor(clampPerk(perks.extraRevives, 0, 9, 0));
    perks.revives = 1 + perks.extraRevives;
    perks.moodMult = clampPerk(perks.moodMult, 0.1, 10, 1);
    perks.blastCdMult = clampPerk(perks.blastCdMult, 0.1, 10, 1);
    perks.coinMult = clampPerk(perks.coinMult, 0.1, 10, 1);
    perks.comboWindowMult = clampPerk(perks.comboWindowMult, 0.1, 10, 1);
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

  // ---------- v3: stats / history / city / achievements / daily ----------
  // All additive with defensive defaults: v1/v2 saves (no v3 fields)
  // migrate by getting zeros/defaults, coins/best/shop untouched.
  function defaultStats() {
    return {
      totalBanked: 0, totalCoinsEarned: 0, totalCoinsSpent: 0,
      playtimeSec: 0, bestLine: 0, cowNearMisses: 0,
      onBeats: 0, blasts: 0,
      // best single-run marks achievements read (not in v3 contract
      // list, additive): venues in one run, highest combo tier level.
      bestVenues: 0, bestTier: 0
    };
  }
  function defaultDaily() {
    return { lastDate: null, streak: 0, freezeWeek: null,
      best: null, missionDate: null, plays: 0 };
  }
  var DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
  // Real calendar dates only: '2026-02-30' / '2026-13-01' used to pass
  // the regex, survive persist, then meta healed them to null and the
  // streak/daily-best silently vanished. Reject them at the save door.
  function dateKeyOrNull(v) {
    if (typeof v !== 'string' || !DATE_KEY_RE.test(v)) return null;
    var y = +v.slice(0, 4), m = +v.slice(5, 7), d = +v.slice(8, 10);
    var t = Date.UTC(y, m - 1, d), dt = new Date(t);
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d ? v : null;
  }
  // IST (UTC+5:30) date key for stamps when caller/meta give none.
  function todayKey() {
    if (typeof BR.istDateKey === 'function') {
      try { return BR.istDateKey(new Date()); } catch (err) { /* fall through */ }
    }
    var d = new Date(Date.now() + 19800000);
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) +
      '-' + pad(d.getUTCDate());
  }
  function clampInt(v, max) {
    return Math.min(max, Math.floor(num(v, 0)));
  }
  function sanitizeStats(raw, best) {
    var st = defaultStats();
    if (raw && typeof raw === 'object') {
      st.totalBanked = clampInt(raw.totalBanked, 1e9);
      st.totalCoinsEarned = clampInt(raw.totalCoinsEarned, 1e9);
      st.totalCoinsSpent = clampInt(raw.totalCoinsSpent, 1e9);
      st.playtimeSec = Math.min(1e8, Math.round(num(raw.playtimeSec, 0) * 10) / 10);
      st.bestLine = clampInt(raw.bestLine, 10000);
      st.cowNearMisses = clampInt(raw.cowNearMisses, 1e9);
      st.onBeats = clampInt(raw.onBeats, 1e9);
      st.blasts = clampInt(raw.blasts, 1e9);
      st.bestVenues = clampInt(raw.bestVenues, 10000);
      st.bestTier = clampInt(raw.bestTier, 3);
    }
    // Migration credit: lifetime totals can never be below the best
    // single run a v1/v2 save already recorded.
    if (best && typeof best === 'object') {
      st.totalBanked = Math.max(st.totalBanked, clampInt(best.banked, 1e9));
      st.bestLine = Math.max(st.bestLine, clampInt(best.line, 10000));
    }
    return st;
  }
  var TIER_NAMES = ['Warm-up', 'Baraat', 'Full Baraat', 'DHAMAKA'];
  function sanitizeHistory(raw) {
    var out = [];
    if (!Array.isArray(raw)) return out;
    // Legit history is <= 6 entries; cap the scan so a pathological
    // hand-edited save cannot make every load walk a huge array.
    raw.slice(0, 10000).forEach(function (h) {
      if (!h || typeof h !== 'object') return;
      out.push({
        dateKey: dateKeyOrNull(h.dateKey),
        distance: clampInt(h.distance, 1e9),
        banked: clampInt(h.banked, 1e9),
        coins: clampInt(h.coins, 1e9),
        maxLine: clampInt(h.maxLine, 10000),
        tier: TIER_NAMES.indexOf(h.tier) >= 0 ? h.tier : 'Warm-up',
        city: BR.cityById(h.city) ? h.city : 'mumbai',
        daily: h.daily === true
      });
    });
    // Top 5 by banked, then distance, then coins.
    out.sort(function (a, b) {
      return b.banked - a.banked || b.distance - a.distance ||
        b.coins - a.coins;
    });
    return out.slice(0, 5);
  }
  function sanitizeDaily(raw) {
    var d = defaultDaily();
    if (!raw || typeof raw !== 'object') return d;
    d.lastDate = dateKeyOrNull(raw.lastDate);
    d.streak = clampInt(raw.streak, 10000);
    d.freezeWeek = (typeof raw.freezeWeek === 'string' &&
      /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/.test(raw.freezeWeek))
      ? raw.freezeWeek : null;
    d.missionDate = dateKeyOrNull(raw.missionDate);
    d.plays = clampInt(raw.plays, 1e9);
    if (raw.best && typeof raw.best === 'object') {
      d.best = {
        dateKey: dateKeyOrNull(raw.best.dateKey),
        banked: clampInt(raw.best.banked, 1e9),
        coins: clampInt(raw.best.coins, 1e9),
        distance: clampInt(raw.best.distance, 1e9)
      };
    }
    return d;
  }
  function sanitizeAchievements(raw) {
    var out = { unlocked: {} };
    var src = raw && typeof raw === 'object' ? raw.unlocked : null;
    if (!src || typeof src !== 'object') return out;
    (BR.ACHIEVEMENTS || []).forEach(function (a) {
      // Presence is the unlock record, not truthiness of the stamp:
      // a corrupted stamp ('garbage', true, null) used to sanitize to
      // {id: null}, then the NEXT sanitize dropped the key entirely
      // and checkAchievements re-credited the reward. Keep the key
      // (stamp healed to null) so unlocks survive persist/reload.
      if (a.id in src) out.unlocked[a.id] = dateKeyOrNull(src[a.id]);
    });
    return out;
  }

  // City catalogue lookup: copy (signs/palette copied) or null.
  BR.cityById = function (id) {
    var cities = Array.isArray(BR.CITIES) ? BR.CITIES : [];
    for (var i = 0; i < cities.length; i++) {
      if (cities[i] && cities[i].id === id) {
        var c = Object.assign({}, cities[i]);
        c.signs = (cities[i].signs || []).slice();
        if (cities[i].palette) c.palette = Object.assign({}, cities[i].palette);
        return c;
      }
    }
    return null;
  };
  BR.cityUnlocked = function (save, id) {
    var city = BR.cityById(id);
    if (!city) return false;
    var total = save && save.stats ? num(save.stats.totalBanked, 0) : 0;
    // A v1/v2 save's best single run also counts (see sanitizeStats).
    if (save && save.best) total = Math.max(total, num(save.best.banked, 0));
    return total >= (city.unlockBanked || 0);
  };
  BR.equipCity = function (save, id) {
    if (!save || typeof save !== 'object') return false;
    if (!BR.cityUnlocked(save, id)) return false;
    save.city = id;
    return true;
  };

  function achievementMetric(save, metric) {
    var st = save.stats || {};
    switch (metric) {
      case 'totalBanked': return num(st.totalBanked, 0);
      case 'bestBanked': return save.best ? num(save.best.banked, 0) : 0;
      case 'bestLine': return Math.max(num(st.bestLine, 0),
        save.best ? num(save.best.line, 0) : 0);
      case 'bestTier': return num(st.bestTier, 0);
      case 'bestVenues': return num(st.bestVenues, 0);
      case 'onBeats': return num(st.onBeats, 0);
      case 'cowNearMisses': return num(st.cowNearMisses, 0);
      case 'blasts': return num(st.blasts, 0);
      case 'totalCoinsEarned': return num(st.totalCoinsEarned, 0);
      case 'shopOwned': return save.shop && Array.isArray(save.shop.owned)
        ? save.shop.owned.length : 0;
      case 'dailyStreak': return save.daily ? num(save.daily.streak, 0) : 0;
      case 'dailyPlays': return save.daily ? num(save.daily.plays, 0) : 0;
      default: return num(st[metric], 0);
    }
  }
  // [{id,progress,target,unlocked,name,desc,reward}] — read-only view
  // (canonicalizes the save in place, never unlocks/credits).
  BR.achievementProgress = function (save) {
    if (!save || typeof save !== 'object') save = BR.defaultSave();
    // Render calls this per frame on the trophies screen: a canonical
    // save (the normal case) must not be re-sanitized/replaced 60x/s.
    if (!save.stats || typeof save.stats !== 'object' ||
        !save.best || typeof save.best !== 'object' ||
        !save.daily || typeof save.daily !== 'object' ||
        !save.shop || typeof save.shop !== 'object' ||
        !save.achievements || typeof save.achievements !== 'object' ||
        !save.achievements.unlocked ||
        typeof save.achievements.unlocked !== 'object') {
      assignCanonical(save, sanitize(save));
    }
    return (BR.ACHIEVEMENTS || []).map(function (a) {
      return {
        id: a.id, name: a.name, desc: a.desc, reward: a.reward,
        progress: Math.min(achievementMetric(save, a.metric), a.target),
        target: a.target,
        unlocked: a.id in save.achievements.unlocked
      };
    });
  };
  // Unlock every achievement whose metric has reached target, credit
  // each reward exactly once (unlocked map is the guard), and return
  // the newly unlocked achievement objects for toasts. Optional
  // dateKey stamps the unlock (daily runs); defaults to today IST.
  BR.checkAchievements = function (save, dateKey) {
    if (!save || typeof save !== 'object') return [];
    assignCanonical(save, sanitize(save));
    var stamp = dateKeyOrNull(dateKey) || todayKey();
    var newly = [];
    (BR.ACHIEVEMENTS || []).forEach(function (a) {
      if (a.id in save.achievements.unlocked) return;
      if (achievementMetric(save, a.metric) >= a.target) {
        save.achievements.unlocked[a.id] = stamp;
        var reward = Math.min(1e9, Math.floor(num(a.reward, 0)));
        save.coins = Math.min(1e9, save.coins + reward);
        save.stats.totalCoinsEarned += reward;
        newly.push(Object.assign({}, a));
      }
    });
    return newly;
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
      haptics: true, // phase7 a11y
      largeHud: false,
      tutorialDone: false,
      difficulty: 'baraat', // v2: chill|baraat|dhamaka (v1 saves default here)
      lastRun: null, // v2: stats of last exited/finished run for menu card
      shop: defaultShop(), // shop add-on: owned/equipped/upgrades
      // v3 (additive; v1/v2 saves migrate to these defaults)
      stats: defaultStats(),
      history: [],
      city: 'mumbai',
      achievements: { unlocked: {} },
      daily: defaultDaily(),
      festival: 'auto'
    };
  };

  // Strict: only real finite numbers count. Wrong types ('500', true,
  // [500]) sanitize to the fallback instead of coercing into progress.
  function num(v, fallback) {
    return typeof v === 'number' && isFinite(v) && v >= 0 ? v : fallback;
  }

  // Merge whatever survived into a clean save of the exact shape.
  // Unknown/garbage fields are dropped, numbers clamped, never throws.
  function sanitize(raw) {
    var save = BR.defaultSave();
    if (!raw || typeof raw !== 'object') return save;
    if (raw.best && typeof raw.best === 'object') {
      save.best.distance = clampInt(raw.best.distance, 1e9);
      save.best.banked = clampInt(raw.best.banked, 1e9);
      save.best.line = clampInt(raw.best.line, 10000);
    }
    // Coins are whole and capped: fractional/huge values (33.7,
    // 1e308) used to persist forever and break shop/display maths.
    save.coins = clampInt(raw.coins, 1e9);
    save.runs = clampInt(raw.runs, 1e9);
    if (raw.missions && typeof raw.missions === 'object') {
      for (var i = 0; i < BR.MISSIONS.length; i++) {
        var m = BR.MISSIONS[i];
        var p = Math.floor(num(raw.missions[m.id], 0));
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
    save.haptics = raw.haptics !== false;
    save.largeHud = raw.largeHud === true;
    save.tutorialDone = raw.tutorialDone === true;
    save.difficulty = (raw.difficulty === 'chill' || raw.difficulty === 'dhamaka')
      ? raw.difficulty : 'baraat';
    if (raw.lastRun && typeof raw.lastRun === 'object') {
      // Share identity rides along: menu Share after exit/reload must
      // still say Daily/date/city/tier/character of THAT run.
      save.lastRun = {
        distance: clampInt(raw.lastRun.distance, 1e9),
        banked: clampInt(raw.lastRun.banked, 1e9),
        coins: clampInt(raw.lastRun.coins, 1e9),
        maxLine: clampInt(raw.lastRun.maxLine, 10000),
        venues: clampInt(raw.lastRun.venues, 10000),
        daily: raw.lastRun.daily === true,
        dateKey: dateKeyOrNull(raw.lastRun.dateKey),
        city: BR.cityById(raw.lastRun.city) ? raw.lastRun.city : 'mumbai',
        tier: TIER_NAMES.indexOf(raw.lastRun.tier) >= 0 ? raw.lastRun.tier : null,
        character: typeof raw.lastRun.character === 'string' &&
          raw.lastRun.character.length <= 24 ? raw.lastRun.character : null
      };
    }
    // Shop migration: pre-shop (v1/v2) saves have no shop field and
    // get starter defaults; coins/best above are preserved as-is.
    save.shop = sanitizeShop(raw.shop);
    // V3 migration: same story — absent fields get defaults, present
    // fields are type/range sanitized. Unknown OR locked city -> mumbai
    // (like shop sanitize falling back when equipped item isn't owned).
    save.stats = sanitizeStats(raw.stats, save.best);
    save.history = sanitizeHistory(raw.history);
    save.city = (BR.cityById(raw.city) && BR.cityUnlocked(save, raw.city))
      ? raw.city : 'mumbai';
    save.achievements = sanitizeAchievements(raw.achievements);
    save.daily = sanitizeDaily(raw.daily);
    save.festival = ['auto', 'off', 'diwali', 'holi', 'monsoon']
      .indexOf(raw.festival) >= 0 ? raw.festival : 'auto';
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
    save.haptics = clean.haptics;
    save.largeHud = clean.largeHud;
    save.tutorialDone = clean.tutorialDone;
    save.difficulty = clean.difficulty;
    save.lastRun = clean.lastRun;
    save.shop = clean.shop;
    save.stats = clean.stats;
    save.history = clean.history;
    save.city = clean.city;
    save.achievements = clean.achievements;
    save.daily = clean.daily;
    save.festival = clean.festival;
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
    // A present-but-wrong version (999, '1', 1.5) is not trusted; a
    // missing version is a pre-version/partial save and migrates.
    if ('v' in parsed && parsed.v !== SAVE_VERSION) {
      return BR.defaultSave(); // incompatible version: start clean
    }
    return sanitize(parsed);
  };

  // Persist; returns true on success, false if storage is unavailable
  // or full. Never throws into gameplay.
  BR.persistSave = function (storage, save) {
    var store = resolveStorage(storage);
    if (!store || !save || typeof save !== 'object' ||
        Array.isArray(save)) return false;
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
  // V3: also folds lifetime stats + top-5 history, then checks
  // achievements (rewards credited inside checkAchievements, NOT in
  // coinsEarned, which keeps its v2 mission-bonus meaning) and
  // returns them as `achievements`. Exactly-once is the caller's job,
  // as before: calling this twice for one run double-counts the run.
  BR.applyRunToSave = function (save, stats) {
    if (!save || typeof save !== 'object') save = BR.defaultSave();
    // Canonicalize first; shop survives a run untouched (assignCanonical).
    assignCanonical(save, sanitize(save));

    stats = stats || {};
    // Whole, capped run stats: fractional coins (33.7) used to leak
    // into save.coins/best and persist as fractions forever.
    var distance = clampInt(stats.distance, 1e9);
    var banked = clampInt(stats.banked, 1e9);
    var coins = clampInt(stats.coins, 1e9);
    var maxLine = clampInt(
      stats.maxLine != null ? stats.maxLine : stats.line, 10000);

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
      nearMisses: clampInt(stats.nearMisses, 1e9),
      venues: clampInt(stats.venues, 10000),
      joined: clampInt(stats.joined, 1e9),
      blasts: clampInt(stats.blasts, 1e9),
      onBeats: clampInt(stats.onBeats, 1e9),
      gates: clampInt(stats.gates, 1e9)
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

    // V3 lifetime stats + history. Playtime accepts runStats.playtime
    // (v3) or .time (v2). Tier accepts tierLevel or the tier name.
    var st = save.stats;
    st.totalBanked += Math.floor(banked);
    st.totalCoinsEarned += Math.floor(coins) + coinsEarned;
    st.playtimeSec = Math.round((st.playtimeSec + Math.min(1e8,
      num(stats.playtime != null ? stats.playtime : stats.time, 0))) * 10) / 10;
    st.bestLine = Math.max(st.bestLine, Math.floor(maxLine));
    st.cowNearMisses += clampInt(stats.cowNearMisses, 1e9);
    st.onBeats += Math.floor(values.onBeats);
    st.blasts += Math.floor(values.blasts);
    st.bestVenues = Math.max(st.bestVenues, Math.floor(values.venues));
    var tierLevel = typeof stats.tierLevel === 'number'
      ? clampInt(stats.tierLevel, 3)
      : Math.max(0, TIER_NAMES.indexOf(stats.tier));
    st.bestTier = Math.max(st.bestTier, tierLevel);
    var dateKey = dateKeyOrNull(stats.dateKey) ||
      dateKeyOrNull(stats.daily) || todayKey();
    save.history = sanitizeHistory(save.history.concat([{
      dateKey: dateKey,
      distance: distance, banked: banked, coins: coins,
      maxLine: maxLine,
      tier: TIER_NAMES[tierLevel],
      city: BR.cityById(stats.city) ? stats.city : save.city,
      daily: stats.daily === true || !!dateKeyOrNull(stats.daily)
    }]));
    var achievements = BR.checkAchievements(save, dateKey);
    return { completed: completed, coinsEarned: coinsEarned,
      achievements: achievements };
  };
})(globalThis.BR);
if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
