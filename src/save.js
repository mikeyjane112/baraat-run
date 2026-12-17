// Baraat Run — versioned, defensive save + missions. Pure logic, no DOM:
// storage is injected (localStorage in the browser, a stub in tests).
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
    { id: 'bank-300', text: 'Bank 300 dancers at venues', target: 300, metric: 'banked' }
  ];

  function missionReward(mission) {
    var idx = BR.MISSIONS.indexOf(mission);
    var tier = idx < 0 ? 0 : Math.floor(idx / 3);
    return 30 + tier * 30; // 30 / 60 / 90 / 120 coins by tier
  }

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
      tutorialDone: false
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
    return save;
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
    save.v = clean.v;
    save.best = clean.best;
    save.coins = clean.coins;
    save.runs = clean.runs;
    save.missions = clean.missions;
    save.doneMissions = clean.doneMissions;
    save.muted = clean.muted;
    save.reducedMotion = clean.reducedMotion;
    save.tutorialDone = clean.tutorialDone;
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
  // Returns missions completed by this run and the bonus coins they paid;
  // run coins are added to save.coins on top of that bonus.
  BR.applyRunToSave = function (save, stats) {
    if (!save || typeof save !== 'object') save = BR.defaultSave();
    var clean = sanitize(save);
    save.v = clean.v; save.best = clean.best; save.coins = clean.coins;
    save.runs = clean.runs; save.missions = clean.missions;
    save.doneMissions = clean.doneMissions; save.muted = clean.muted;
    save.reducedMotion = clean.reducedMotion; save.tutorialDone = clean.tutorialDone;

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
      joined: num(stats.joined, 0)
    };

    var completed = [];
    var coinsEarned = 0;
    BR.MISSIONS.forEach(function (mission) {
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
