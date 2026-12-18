// Baraat Run — core simulation. Pure logic, no DOM: main.js feeds input,
// render.js draws state, audio/particles consume state.events.
// Rules per ARCHITECTURE.md (+ V2 CONTRACT): shed dancers instead of
// dying, bank the line at venues, mood is the clock, tutorial minute
// cannot kill you. V2 adds: pause/exit, dhol blast (tap on the beat),
// choice gates, typed dancers, moving hazards, shield, combo tiers,
// streets, difficulty profiles and a harder post-tutorial curve.
// Shop add-on: startRun reads BR.loadout(save) and applies its small
// perks (join/magnet radius, mood drain, blast cd/radius, extra
// revives, venue coin bonus, combo window). Starter loadout is
// exactly neutral, so default difficulty/fairness numbers are v2's.
globalThis.BR = globalThis.BR || {};
(function (BR) {
  'use strict';

  function C() { return BR.CONFIG; }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  // Feedback feel tier for an event type (CONFIG.FEEL): main/render
  // read event.feel.trauma / hitStopMs / popMs instead of hard-coding
  // shake + freeze per type. Returns a fresh object (callers may
  // scale by reduced-motion settings); unknown types get a neutral
  // small tier so consumers never need a null check. Big banks
  // (amount>=15, same threshold as main's celebration/haptics)
  // escalate. Haptic patterns stay main-owned (BR.hapticPattern).
  BR.feelFor = function (type, amount) {
    var table = C().FEEL || {};
    var f = table[type] ||
      { tier: 'small', trauma: 0, hitStopMs: 0, popMs: 0 };
    var out = {
      tier: f.tier, trauma: f.trauma,
      hitStopMs: f.hitStopMs, popMs: f.popMs
    };
    if (type === 'bank' && isNum(amount) && amount >= 15) {
      out.trauma = 0.62;
      out.hitStopMs = 75;
    }
    if (type === 'hit' && isNum(amount) && amount <= 0) {
      // Shield-absorbed / empty-line hit: still reads, less violent.
      out.trauma = 0.45;
      out.hitStopMs = 50;
    }
    return out;
  };

  function pushEvent(state, type, x, y, text, amount) {
    var ev = {
      type: type,
      x: isNum(x) ? x : state.player.x,
      y: isNum(y) ? y : state.player.y,
      text: text || '',
      amount: isNum(amount) ? amount : 0,
      feel: BR.feelFor(type, amount)
    };
    state.events.push(ev);
    return ev;
  }

  // ---------- ghost dancers ----------
  // Dancers used to pop out of existence on shed/bank. They now
  // leave a short-lived ghost in state.ghosts (render draws/fades
  // them by life/maxLife): shed ghosts scatter outward/back, bank
  // ghosts pour up toward the venue gate. Capped at GHOST_CAP
  // (oldest dropped) so the pool is bounded even on a 30-line bank.
  // Shape: {x,y,color,kind,scale,vx,vy,life,maxLife,mode} where
  // kind is the dancer kind and mode is 'shed'|'bank'.
  function spawnGhost(state, d, vx, vy, mode) {
    if (!state.ghosts) state.ghosts = [];
    var life = C().GHOST_T || 0.9;
    state.ghosts.push({
      x: d.x, y: d.y, color: d.color, kind: d.kind || 'normal',
      scale: d.scale || 1, vx: vx, vy: vy,
      life: life, maxLife: life, mode: mode
    });
    var cap = C().GHOST_CAP || 30;
    while (state.ghosts.length > cap) state.ghosts.shift();
  }

  function updateGhosts(state, dt) {
    var ghosts = state.ghosts;
    if (!ghosts || !ghosts.length) return;
    for (var i = ghosts.length - 1; i >= 0; i--) {
      var g = ghosts[i];
      g.life -= dt;
      if (g.life <= 0) { ghosts.splice(i, 1); continue; }
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      if (g.mode === 'shed') { // scatter settles, doesn't fly off
        var damp = Math.max(0, 1 - 2.2 * dt);
        g.vx *= damp; g.vy *= damp;
      }
    }
  }

  function isGrace(state) {
    // First tutorial minute: cannot die, mood floored, hits shed less.
    return !!(state.tutorial && state.tutorial.active &&
      state.time < C().TUTORIAL_GRACE_T);
  }

  // ---------- difficulty ----------
  BR.difficultyProfile = function (name) {
    var table = C().DIFFICULTIES || {};
    var p = table[name] || table[C().DEFAULT_DIFFICULTY] ||
      { name: 'baraat', label: 'Baraat', speed: 1, mood: 1, density: 1, shed: 1 };
    // Copy so callers/render cannot mutate the tuning table.
    return {
      name: p.name, label: p.label || p.name,
      speed: p.speed, mood: p.mood, density: p.density, shed: p.shed
    };
  };

  function resolveDifficulty(state, save, opts) {
    var name = (opts && opts.difficulty) || (save && save.difficulty) ||
      (state && state.difficulty) || C().DEFAULT_DIFFICULTY;
    return BR.difficultyProfile(name).name;
  }

  // Curve time: tutorial runs the hard curve TUTORIAL_CURVE_OFFSET late,
  // so when grace ends at 60s the ramp is at its gentle 30s point and
  // climbs smoothly instead of jumping.
  function curveTime(state) {
    return Math.max(0, (state.time || 0) - (state._curveOffset || 0));
  }

  function curveSpeed(ct) {
    var cfg = C();
    var span = cfg.SPEED_MAX - cfg.SPEED0;
    if (ct <= cfg.SPEED_GENTLE_T) {
      var g = ct / cfg.SPEED_GENTLE_T;
      return cfg.SPEED0 + span * cfg.SPEED_GENTLE_FRAC * g * g;
    }
    var t = clamp((ct - cfg.SPEED_GENTLE_T) /
      (cfg.SPEED_RAMP_T - cfg.SPEED_GENTLE_T), 0, 1);
    var frac = cfg.SPEED_GENTLE_FRAC +
      (1 - cfg.SPEED_GENTLE_FRAC) * Math.pow(t, 0.9);
    return cfg.SPEED0 + span * frac;
  }

  // Continuous ramp through the config anchors (no drain cliff at 30s):
  // GENTLE at t=0 -> MID at 30 -> LATE at 60 -> MAX at 90+.
  function moodTimeMult(ct) {
    var cfg = C();
    if (ct < 30) return cfg.MOOD_GENTLE_MULT +
      (cfg.MOOD_MID_MULT - cfg.MOOD_GENTLE_MULT) * (ct / 30);
    if (ct < 60) return cfg.MOOD_MID_MULT +
      (cfg.MOOD_LATE_MULT - cfg.MOOD_MID_MULT) * ((ct - 30) / 30);
    if (ct < 90) return cfg.MOOD_LATE_MULT +
      (cfg.MOOD_MAX_MULT - cfg.MOOD_LATE_MULT) * ((ct - 60) / 30);
    return cfg.MOOD_MAX_MULT;
  }

  // Live difficulty numbers for QA sims / spawn / render. `speed` and
  // `moodDrain` are the EFFECTIVE values right now (tutorial grace pins
  // speed to SPEED0 and mood drain to 0); curveSpeed/curveMoodDrain are
  // the underlying post-grace curve at the same moment. density is what
  // spawn should scale by (profile x street x gentle x silent easing).
  BR.difficultyAt = function (state) {
    var cfg = C();
    state = state || {};
    var profile = BR.difficultyProfile(state.difficulty);
    var street = Math.max(1, state.street || 1);
    var ct = curveTime(state);
    // Street steps run at full rate to their caps, then keep going
    // at a reduced late rate instead of flattening dead after
    // street ~6 (speed +8->+3/street, mood +6%->+2%/street).
    var past = street - 1;
    var speedFull = cfg.STREET_SPEED_CAP / cfg.STREET_SPEED_STEP;
    var streetSpeed = Math.min(cfg.STREET_SPEED_CAP,
      past * cfg.STREET_SPEED_STEP) +
      Math.max(0, past - speedFull) * (cfg.STREET_SPEED_STEP_LATE || 0);
    var ease = state.easeT > 0;
    var cSpeed = (curveSpeed(ct) + streetSpeed) * profile.speed *
      (ease ? cfg.EASE_SPEED_MULT : 1);
    var moodFull = cfg.STREET_MOOD_CAP / cfg.STREET_MOOD_STEP;
    var streetMood = 1 + Math.min(cfg.STREET_MOOD_CAP,
      past * cfg.STREET_MOOD_STEP) +
      Math.max(0, past - moodFull) * (cfg.STREET_MOOD_STEP_LATE || 0);
    var cMood = cfg.MOOD_DRAIN * profile.mood * streetMood * moodTimeMult(ct);
    var density = profile.density *
      (1 + Math.min(cfg.STREET_DENSITY_CAP, (street - 1) * cfg.STREET_DENSITY_STEP)) *
      (ct < cfg.SPEED_GENTLE_T
        ? cfg.DENSITY_GENTLE_MULT +
          (1 - cfg.DENSITY_GENTLE_MULT) * (ct / cfg.SPEED_GENTLE_T)
        : 1) *
      (ease ? cfg.EASE_DENSITY_MULT : 1);
    var grace = isGrace(state);
    // Shop perk: effective mood drain scales by loadout moodMult
    // (1 for the starter loadout). curveMoodDrain stays the raw
    // difficulty curve so QA can tell perk from profile.
    var moodMult = state.loadout && state.loadout.perks &&
      isNum(state.loadout.perks.moodMult)
      ? clamp(state.loadout.perks.moodMult, 0.5, 1.5) : 1;
    var shed = grace ? cfg.SHED_GRACE
      : clamp(Math.round((cfg.SHED_BASE +
          (cSpeed >= cfg.SHED_HIGH_SPEED ? 1 : 0)) * profile.shed),
        2, cfg.SHED_MAX);
    return {
      difficulty: profile.name,
      profile: profile,
      street: street,
      time: state.time || 0,
      curveTime: ct,
      grace: grace,
      speed: grace ? cfg.SPEED0 : cSpeed,
      curveSpeed: cSpeed,
      moodDrain: grace ? 0 : cMood * moodMult,
      curveMoodDrain: cMood,
      density: density,
      streetSpeed: streetSpeed,
      streetMoodMult: streetMood,
      shed: shed,
      easeT: state.easeT || 0
    };
  };

  // ---------- combo tiers ----------
  BR.comboTier = function (state) {
    var cfg = C();
    var line = state && state.line ? state.line.length : 0;
    var combo = state && state.player ? (state.player.combo || 0) : 0;
    var score = line + combo * cfg.COMBO_TIER_WEIGHT;
    var tiers = cfg.TIERS;
    var tier = tiers[0];
    for (var i = 0; i < tiers.length; i++) {
      if (score >= tiers[i].minScore) tier = tiers[i];
    }
    return { level: tier.level, name: tier.name, mult: tier.mult, score: score };
  };

  function checkTier(state) {
    var tier = BR.comboTier(state);
    if (tier.level > (state._tierLevel || 0)) {
      pushEvent(state, 'tier', state.player.x, state.player.y,
        tier.name.toUpperCase() + '!', tier.level);
    }
    state._tierLevel = tier.level;
    if (state.stats && tier.level > (state.stats.bestTierLevel || 0)) {
      state.stats.bestTierLevel = tier.level; // v3 DHAMAKA achievement
    }
    return tier;
  }

  function addCombo(state, n, x, y) {
    var p = state.player;
    p.combo = (p.combo || 0) + n;
    // Bhangra Star perk: longer combo window (x1 for everyone else).
    p.comboT = C().COMBO_WINDOW * perksOf(state).comboWindowMult;
    p.nearCombo = p.combo; // v1 compat mirror
    if (p.combo > p.bestCombo) p.bestCombo = p.combo;
    state._comboT = p.comboT;
    pushEvent(state, 'combo', x, y, '', p.combo);
    checkTier(state);
  }

  function resetCombo(state) {
    var p = state.player;
    p.combo = 0;
    p.comboT = 0;
    p.nearCombo = 0;
    p.onBeatStreak = 0;
    state._comboT = 0;
    state._tierLevel = BR.comboTier(state).level;
  }

  // ---------- state construction ----------
  // Recorded head path, seeded straight behind the start so a line
  // (e.g. the 5 revive dancers) has somewhere to stand immediately.
  function seedTrail(x) {
    var trail = [];
    for (var y = -1440; y < 0; y += C().TRAIL_STEP) {
      trail.push({ x: x, y: y, d: y });
    }
    trail.push({ x: x, y: 0, d: 0 });
    return trail;
  }

  // ---------- shop loadout ----------
  // Neutral (starter) perks = exact v2 numbers. Used when save.js
  // shop APIs are absent (feature-detect) or no save is supplied.
  function neutralPerks() {
    var cfg = C();
    return {
      joinR: cfg.JOIN_R, magnetR: cfg.MAGNET_R, moodMult: 1,
      blastCdMult: 1, blastR: cfg.BLAST_R, revives: 1,
      extraRevives: 0, coinMult: 1, comboWindowMult: 1
    };
  }

  function neutralLoadout() {
    var st = BR.SHOP_STARTERS || {};
    return {
      character: st.character || 'classic',
      dhol: st.dhol || 'dholClassic',
      outfit: st.outfit || 'outfitClassic',
      theme: st.theme || 'themeClassic',
      upgrades: { magnet: 0, mood: 0, blast: 0, revive: 0, coin: 0 },
      perks: neutralPerks()
    };
  }

  // Validate/clamp a loadout from BR.loadout (or opts) so a corrupt
  // save can never break fairness: small percentages only.
  function sanitizeLoadout(raw) {
    var out = neutralLoadout();
    if (!raw || typeof raw !== 'object') return out;
    ['character', 'dhol', 'outfit', 'theme'].forEach(function (k) {
      if (typeof raw[k] === 'string' && raw[k]) out[k] = raw[k];
    });
    if (raw.upgrades && typeof raw.upgrades === 'object') {
      Object.keys(out.upgrades).forEach(function (k) {
        if (isNum(raw.upgrades[k])) {
          out.upgrades[k] = clamp(Math.floor(raw.upgrades[k]), 0, 5);
        }
      });
    }
    var p = raw.perks || {};
    var cfg = C();
    if (isNum(p.joinR)) out.perks.joinR = clamp(p.joinR, cfg.JOIN_R, cfg.JOIN_R + 60);
    if (isNum(p.magnetR)) out.perks.magnetR = clamp(p.magnetR, cfg.MAGNET_R, cfg.MAGNET_R + 160);
    if (isNum(p.moodMult)) out.perks.moodMult = clamp(p.moodMult, 0.6, 1);
    if (isNum(p.blastCdMult)) out.perks.blastCdMult = clamp(p.blastCdMult, 0.5, 1);
    if (isNum(p.blastR)) out.perks.blastR = clamp(p.blastR, cfg.BLAST_R, cfg.BLAST_R + 80);
    if (isNum(p.revives)) out.perks.revives = clamp(Math.floor(p.revives), 1, 3);
    out.perks.extraRevives = out.perks.revives - 1;
    if (isNum(p.coinMult)) out.perks.coinMult = clamp(p.coinMult, 1, 1.5);
    if (isNum(p.comboWindowMult)) {
      out.perks.comboWindowMult = clamp(p.comboWindowMult, 1, 1.5);
    }
    return out;
  }

  function resolveLoadout(save, opts, state) {
    if (opts && opts.loadout) return sanitizeLoadout(opts.loadout);
    if (save && typeof BR.loadout === 'function') {
      try { return sanitizeLoadout(BR.loadout(save)); } catch (err) { /* fall through */ }
    }
    // No save supplied: keep a loadout already on the state (e.g.
    // createGame({save}) then startRun(state)), else neutral.
    if (!save && state && state.loadout) return sanitizeLoadout(state.loadout);
    return neutralLoadout();
  }

  function perksOf(state) {
    return (state && state.loadout && state.loadout.perks) || neutralPerks();
  }

  // Stamp loadout onto state for render/main: state.loadout plus flat
  // character/dholSkin/outfit/shopTheme ids. NOTE state.theme stays
  // the numeric street theme (0..3); the shop theme id is shopTheme.
  function applyLoadout(state, loadout) {
    state.loadout = loadout;
    state.character = loadout.character;
    state.dholSkin = loadout.dhol;
    state.outfit = loadout.outfit;
    state.shopTheme = loadout.theme;
    state.revivesMax = loadout.perks.revives;
    state.revivesLeft = loadout.perks.revives;
    state.revivesUsed = 0;
    state.reviveUsed = false; // v1/v2 compat: true once any revive used
    state.reviveAvailable = state.revivesLeft > 0;
    if (state.player) {
      state.player.blastCdMax = C().BLAST_CD * loadout.perks.blastCdMult;
    }
  }

  function freshPlayer(loadout) {
    var perks = loadout && loadout.perks ? loadout.perks : neutralPerks();
    return {
      x: C().PLAYER_START_X, y: 0, speed: C().SPEED0, mood: 100,
      invuln: 0, magnetT: 0, djT: 0, coins: 0, banked: 0, venues: 0,
      nearCombo: 0, bestCombo: 0,
      // v2 (blastCdMax shortened by Turbo Dhol upgrades; =BLAST_CD stock)
      shieldT: 0, blastCd: 0, blastCdMax: C().BLAST_CD * perks.blastCdMult,
      combo: 0, comboT: 0, onBeatStreak: 0,
      wobbleT: 0, bankCoinMult: 1
    };
  }

  function freshStats() {
    return {
      joined: 0, shed: 0, maxLine: 0, nearMisses: 0, bankedBest: 0,
      // v2
      blasts: 0, onBeats: 0, gates: 0, choiceGates: 0,
      hits: 0, shieldSaves: 0, bankedValueBest: 0, overflow: 0,
      cowNearMisses: 0, bestTierLevel: 0 // v3
    };
  }

  // V3 city/festival/daily resolution. City id validated against
  // BR.CITIES when present (unknown -> mumbai); emphasis is the
  // obstacle kind spawn weights. Daily may be true or a dateKey
  // string; festival may be an id string or a meta festival object,
  // stored as given for render (null = none/off resolved by main).
  function resolveCity(id, save, state) {
    var want = id || (save && save.city) || (state && state.city) || 'mumbai';
    var cities = Array.isArray(BR.CITIES) ? BR.CITIES : [];
    for (var i = 0; i < cities.length; i++) {
      if (cities[i] && cities[i].id === want) return cities[i];
    }
    return cities[0] || { id: 'mumbai', emphasis: null };
  }
  function applyRunContext(state, save, opts) {
    var city = resolveCity(opts.city, save, state);
    state.city = city.id;
    state.cityEmphasis = opts.cityEmphasis || city.emphasis || null;
    state.daily = opts.daily != null ? opts.daily
      : (state.daily != null && opts.keepDaily ? state.daily : false);
    state.dailyDate = typeof state.daily === 'string' ? state.daily
      : (opts.dateKey || null);
    state.festival = opts.festival !== undefined ? opts.festival : null;
    state.festivalSetting = (save && save.festival) || 'auto';
  }

  BR.createGame = function (opts) {
    opts = opts || {};
    var seed = opts.seed != null ? opts.seed : 20261217;
    var state = {
      mode: 'ready',
      time: 0,
      seed: seed,
      rng: BR.createRng(seed),
      player: freshPlayer(),
      line: [],
      ghosts: [], // shed/bank ghost dancers (see spawnGhost)
      trail: seedTrail(C().PLAYER_START_X),
      entities: [],
      events: [],
      tutorial: { active: !!opts.tutorial, done: false },
      coach: null,
      spawnY: 420,
      nextVenueY: C().VENUE_GAP[0],
      chunkIndex: 0,
      reviveUsed: false,
      reviveT: 0,
      overReason: null,
      stats: freshStats(),
      showHowTo: false,
      // v2
      difficulty: BR.difficultyProfile(opts.difficulty).name,
      street: 1,
      theme: 0, // (street-1)%4: day, golden, dusk, night (render)
      lastRun: null,
      // shop add-on (filled by applyLoadout below / startRun)
      loadout: null, character: 'classic', dholSkin: 'dholClassic',
      outfit: 'outfitClassic', shopTheme: 'themeClassic',
      revivesMax: 1, revivesLeft: 1, revivesUsed: 0, reviveAvailable: true,
      easeT: 0,
      // v3 run context (set properly by startRun)
      daily: false, dailyDate: null, city: 'mumbai',
      cityEmphasis: null, festival: null, festivalSetting: 'auto',
      // internal feel timers (not part of the render contract)
      _vx: 0, _comboT: 0, _venueEaseT: 0, _hitSlowT: 0, _pruneT: 0,
      _tierLevel: 0, _curveOffset: 0, _blastCoachUntil: 0, _fails: 0
    };
    if (opts.difficulty == null && opts.save && opts.save.difficulty) {
      state.difficulty = BR.difficultyProfile(opts.save.difficulty).name;
    }
    applyLoadout(state, resolveLoadout(opts.save, opts, null));
    applyRunContext(state, opts.save, opts);
    return state;
  };

  BR.worldToScreen = function (state, x, y) {
    var py = state && state.player ? state.player.y : 0;
    return { x: x, y: C().PLAYER_SCREEN_Y - (y - py) };
  };

  // Camera lookahead suggestion for render (logic owns no camera;
  // PLAYER_SCREEN_Y is fixed). At top speed the street ahead is the
  // scarce resource, so render may draw the head lower on screen
  // (screenY = PLAYER_SCREEN_Y + y, +0 at SPEED0 easing to +45 at
  // SPEED_MAX) and lean the world slightly against lateral velocity
  // (translate by x, capped +-24px) so steering reads as travel.
  // Pure + bounded; render should ease toward these, not snap, and
  // scale both by its reduced-motion setting. Zero in ready/menu
  // speeds (player.speed is SPEED0 there).
  BR.cameraLookahead = function (state) {
    var cfg = C();
    var p = (state && state.player) || {};
    var speed = isNum(p.speed) ? p.speed : cfg.SPEED0;
    var span = Math.max(1, cfg.SPEED_MAX - cfg.SPEED0);
    var frac = clamp((speed - cfg.SPEED0) / span, 0, 1);
    var vx = state && isNum(state._vx) ? state._vx : 0;
    return {
      y: Math.round(45 * frac * frac), // ease-in: only fast = far
      x: Math.round(clamp(-vx * 0.045, -24, 24)) || 0 // no -0
    };
  };

  BR.lineMultiplier = function (state) {
    var n = state && state.line ? state.line.length : 0;
    return Math.min(C().MULT_CAP, 1 + Math.floor(n / 5));
  };

  BR.runStats = function (state) {
    var p = state.player;
    var s = state.stats || {};
    return {
      distance: Math.floor(Math.max(0, p.y) / 50),
      banked: p.banked,
      coins: p.coins,
      maxLine: s.maxLine || 0,
      nearMisses: s.nearMisses || 0,
      venues: p.venues,
      joined: s.joined || 0,
      // v2 (extra keys; save/missions ignore unknown metrics)
      shed: s.shed || 0,
      blasts: s.blasts || 0,
      onBeats: s.onBeats || 0,
      gates: s.gates || 0,
      choiceGates: s.choiceGates || 0,
      hits: s.hits || 0,
      shieldSaves: s.shieldSaves || 0,
      overflow: s.overflow || 0,
      bestCombo: p.bestCombo || 0,
      // shop add-on (results/menu cards; save ignores unknown keys)
      character: state.character || 'classic',
      revivesUsed: state.revivesUsed || 0,
      revivesLeft: isNum(state.revivesLeft) ? state.revivesLeft : 0,
      street: state.street || (p.venues + 1),
      difficulty: state.difficulty || C().DEFAULT_DIFFICULTY,
      tier: BR.comboTier(state).name,
      tierLevel: Math.max(s.bestTierLevel || 0, BR.comboTier(state).level),
      time: state.time || 0,
      // v3 (save/history/share/achievements read these)
      playtime: state.time || 0,
      city: state.city || 'mumbai',
      daily: !!state.daily,
      dateKey: state.dailyDate || null,
      festival: state.festival && typeof state.festival === 'object'
        ? state.festival.id : (state.festival || null),
      cowNearMisses: s.cowNearMisses || 0,
      // Tutorial counts as done ONLY after the first bank AND the
      // blast-teach window that follows it (~35s bank + teach, so
      // time>40, or a blast actually fired). Exiting at 120m with
      // no bank must NOT mark it done (main/save read this flag;
      // applyRunToSave already honours stats.tutorialDone).
      tutorialDone: !!(p.venues >= 1 &&
        (state.time > 40 || (s.blasts || 0) > 0))
    };
  };

  // ---------- pause / exit ----------
  BR.pauseGame = function (state) {
    if (!state || state.mode !== 'playing') return false;
    state.mode = 'paused';
    return true;
  };

  BR.resumeGame = function (state) {
    if (!state || state.mode !== 'paused') return false;
    state.mode = 'playing';
    return true;
  };

  // Any mode -> ready menu. Records lastRun, clears coach/how-to.
  // NO extra banking: line/coins/banked are left exactly as they were;
  // startRun resets for the next run.
  BR.exitToMenu = function (state) {
    if (!state || !state.player) return null;
    var stats = BR.runStats(state);
    state.lastRun = stats;
    state.mode = 'ready';
    state.coach = null;
    state.ghosts = [];
    state.showHowTo = false;
    state.reviveT = 0;
    state._vx = 0;
    return stats;
  };

  // ---------- coach ----------
  function fallbackCoach(state) {
    var t = state.time;
    if (t < 6) return 'Drag to steer!';
    if (t < 16) return 'Collect the dancers!';
    if (t < 26) return 'Puddles scatter your line!';
    if (t < 40) return 'Deliver them to the venue!';
    if (t < 52) return 'Tap anywhere on the beat — DHOL BLAST!';
    if (t < 60) return 'Find the gap in the barricade!';
    return null;
  }

  function updateCoach(state, emit) {
    var text = null;
    if (isGrace(state)) {
      // Teach the blast right after the first bank (~35s): it overrides
      // the spawn coach for a few seconds, grace still protects the run.
      if (state.time >= (state._blastCoachFrom || 0) && state._blastCoachUntil > state.time &&
          state.stats.blasts === 0) {
        text = 'Tap anywhere on the beat — DHOL BLAST!';
      } else if (typeof BR.tutorialCoach === 'function') {
        text = BR.tutorialCoach(state) || null;
      } else {
        text = fallbackCoach(state);
      }
    }
    if (text !== state.coach) {
      state.coach = text;
      if (emit && text) pushEvent(state, 'coach', state.player.x, state.player.y, text, 0);
    }
  }

  // ---------- run start ----------
  BR.startRun = function (state, save, opts) {
    opts = opts || {};
    if (!state) state = BR.createGame(opts);
    if (opts.seed != null) {
      state.seed = opts.seed;
      state.rng = BR.createRng(opts.seed);
    }
    save = save || opts.save || null;
    var tutorial = typeof opts.tutorial === 'boolean'
      ? opts.tutorial
      : !(save && save.tutorialDone);
    // Shop: equipped character/cosmetics + upgrade perks for this run.
    var loadout = resolveLoadout(save, opts, state);

    state.mode = 'playing';
    state.time = 0;
    state.player = freshPlayer(loadout);
    state.line = [];
    state.ghosts = [];
    state.trail = seedTrail(state.player.x);
    state.entities = [];
    state.events = [];
    state.tutorial = { active: tutorial, done: false };
    state.coach = null;
    state.chunkIndex = 0;
    applyLoadout(state, loadout); // resets reviveUsed/revivesLeft too
    state.reviveT = 0;
    state.overReason = null;
    state.stats = freshStats();
    state.showHowTo = false;
    state.difficulty = resolveDifficulty(state, save, opts);
    applyRunContext(state, save, opts); // v3 daily/city/festival
    state.street = 1;
    state.theme = 0;
    state.easeT = 0;
    // lastRun intentionally preserved for the ready menu.
    state._vx = 0; state._comboT = 0; state._venueEaseT = 0;
    state._hitSlowT = 0; state._pruneT = 0;
    state._tierLevel = 0; state._fails = 0; state._blastCoachUntil = 0;
    state._curveOffset = tutorial ? C().TUTORIAL_CURVE_OFFSET : 0;
    state._tutorialSeeded = false;

    if (tutorial) {
      // Scripted street first; random spawning resumes after it.
      state.nextVenueY = C().SPEED0 * 35; // first bank ~35s in
      state.spawnY = 1400;
      if (typeof BR.tutorialEntities === 'function') {
        var scripted = BR.tutorialEntities() || [];
        state.entities = scripted.slice();
        // spawnAhead also seeds the tutorial street; flag it done so
        // the scripted entities are not added twice.
        state._tutorialSeeded = true;
        state.tutorial.seeded = true;
        var maxY = 0;
        scripted.forEach(function (e) { if (e && e.y > maxY) maxY = e.y; });
        if (maxY > 0) state.spawnY = maxY + 600;
      }
    } else {
      state.spawnY = 420; // a breath before the first chunk
      // Shorter first leg (FIRST_VENUE_FRAC): first bank ~38s in,
      // before the mood clock starts to bite on street 2+.
      state.nextVenueY = state.rng.range(C().VENUE_GAP[0], C().VENUE_GAP[1]) *
        (C().FIRST_VENUE_FRAC || 1);
    }

    if (typeof BR.spawnAhead === 'function') BR.spawnAhead(state);
    updateCoach(state, false);
    return state;
  };

  function updateFollowers(state) {
    var spacing = C().DANCER_SPACING;
    for (var i = 0; i < state.line.length; i++) {
      var pos = BR.sampleTrail(state.trail, (i + 1) * spacing);
      state.line[i].x = pos.x;
      state.line[i].y = pos.y;
    }
  }

  function targetSpeed(state) {
    var p = state.player;
    var cfg = C();
    var base = BR.difficultyAt(state).speed;
    if (state._venueEaseT > 0) base *= 1 - 0.18 * (state._venueEaseT / 1.1);
    if (state._hitSlowT > 0) base *= 1 - 0.25 * (state._hitSlowT / 0.35);
    if (p.djT > 0) base *= cfg.DJ_SPEED_MULT;
    var profile = BR.difficultyProfile(state.difficulty);
    // Cap tracks the (now uncapped, late-rate) street speed bonus,
    // else targetSpeed would re-flatten streets past ~6.
    var cap = (cfg.SPEED_MAX + BR.difficultyAt(state).streetSpeed) *
      profile.speed * (p.djT > 0 ? cfg.DJ_SPEED_MULT : 1);
    return Math.min(base, cap);
  }

  function endRun(state, reason) {
    state.overReason = reason;
    resetCombo(state);
    // Revive count, not a single bool: 1 base + Encore upgrades.
    // reviveUsed stays as the compat flag (any revive spent).
    if (!isNum(state.revivesLeft)) {
      state.revivesLeft = state.reviveUsed ? 0 : perksOf(state).revives;
    }
    if (state.revivesLeft > 0) {
      state.mode = 'revive';
      state.reviveT = C().REVIVE_T;
      state.reviveAvailable = true;
    } else {
      state.mode = 'over';
      state.reviveT = 0;
      state.reviveAvailable = false;
      pushEvent(state, 'over', state.player.x, state.player.y, reason, state.player.banked);
    }
  }

  // ---------- dancers ----------
  function dancerKind(e) {
    var k = e && e.kind;
    return (k && C().DANCER_VALUES[k] != null) ? k : 'normal';
  }

  // Join mood with diminishing returns: full while the line is
  // small, fading to 25% by line ~30, so a huge line no longer
  // refills mood faster than it drains (mood pinned at 100 before).
  function joinMoodGain(state, kind) {
    var base = C().DANCER_JOIN_MOOD[kind];
    if (!isNum(base)) base = C().JOIN_MOOD;
    var over = Math.max(0, state.line.length - 15);
    return base * clamp(1 - over / 20, 0.25, 1);
  }

  // Adds a dancer unless the line is at LINE_CAP. Past the cap the
  // join converts to OVERFLOW_COINS (+ floater event) and returns
  // null, unless opts.noOverflow (revive grants: cap silently).
  // opts.x/y position the overflow floater.
  function addLineDancer(state, kind, color, phase, opts) {
    var p = state.player;
    if (state.line.length >= (C().LINE_CAP || 30)) {
      if (!(opts && opts.noOverflow)) {
        p.coins += C().OVERFLOW_COINS;
        state.stats.overflow = (state.stats.overflow || 0) + 1;
        pushEvent(state, 'coin',
          opts && isNum(opts.x) ? opts.x : p.x,
          opts && isNum(opts.y) ? opts.y : p.y,
          'LINE FULL +' + C().OVERFLOW_COINS, C().OVERFLOW_COINS);
      }
      return null;
    }
    var entry = {
      color: color || state.rng.pick(C().PALETTE),
      phase: isNum(phase) ? phase : state.rng.range(0, Math.PI * 2),
      x: p.x,
      y: p.y - state.line.length * C().DANCER_SPACING,
      kind: kind,
      value: C().DANCER_VALUES[kind] || 1,
      scale: C().DANCER_SCALES[kind] || 1,
      // Join motion for render: scale-in / slide from where the
      // dancer was gathered (fromX/fromY) to its line slot, timed
      // from joinedAt vs state.time. No more pop-in.
      joinedAt: state.time,
      fromX: opts && isNum(opts.fromX) ? opts.fromX : p.x,
      fromY: opts && isNum(opts.fromY) ? opts.fromY : p.y
    };
    state.line.push(entry);
    state.stats.joined += 1;
    if (state.line.length > state.stats.maxLine) {
      state.stats.maxLine = state.line.length;
    }
    return entry;
  }

  function joinDancer(state, e) {
    var p = state.player;
    var kind = dancerKind(e);
    e.taken = true;
    // Value+scale are config-owned (DANCER_VALUES/DANCER_SCALES are
    // the single source; spawn stamps the same numbers on e, and
    // e.scale is the FINAL render scale). At LINE_CAP this returns
    // null and pays overflow coins instead of growing the line.
    var entry = addLineDancer(state, kind, e.color, e.phase,
      { x: e.x, y: e.y, fromX: e.x, fromY: e.y });
    p.mood = Math.min(100, p.mood +
      joinMoodGain(state, kind) * (entry ? 1 : 0.5));
    if (!entry) return false;
    updateFollowers(state);
    var text = '';
    if (state.stats.joined === 1) text = 'SHABASH!';
    else if (kind === 'vip') text = 'VIP JOINED!';
    else if (kind === 'aunty') text = 'AUNTY POWER!';
    else if (kind === 'uncle') text = 'UNCLE WOBBLE!';
    else if (kind === 'kid') text = 'KID ENERGY!';
    pushEvent(state, 'join', e.x, e.y, text, state.line.length);
    if (kind === 'kid') addCombo(state, 1, e.x, e.y);
    if (kind === 'uncle') p.wobbleT = C().WOBBLE_T;
    checkTier(state);
    return true;
  }

  function hasVip(state) {
    for (var i = 0; i < state.line.length; i++) {
      if (state.line[i].kind === 'vip') return true;
    }
    return false;
  }

  // Shed `count` dancers from the tail, value-aware: among the tail
  // window, the cheapest dancers scatter first, so a VIP/aunty near the
  // tail survives a hit that a normal dancer would have taken.
  function shedFromLine(state, count) {
    var n = Math.min(count, state.line.length);
    if (n <= 0) return 0;
    var windowSize = Math.min(state.line.length, n + 3);
    var start = state.line.length - windowSize;
    var idx = [];
    for (var i = start; i < state.line.length; i++) idx.push(i);
    idx.sort(function (a, b) {
      var va = state.line[a].value || 1;
      var vb = state.line[b].value || 1;
      if (va !== vb) return va - vb; // cheapest first
      return b - a; // tie: nearer the tail first
    });
    var remove = idx.slice(0, n).sort(function (a, b) { return b - a; });
    remove.forEach(function (i) {
      var d = state.line[i];
      // Scatter outward/back from the line instead of vanishing.
      var dir = d.x < state.player.x ? -1 : 1;
      spawnGhost(state, d,
        dir * (70 + state.rng.range(0, 90)),
        -(50 + state.rng.range(0, 80)), 'shed');
      state.line.splice(i, 1);
    });
    state.stats.shed += n;
    updateFollowers(state);
    state._tierLevel = BR.comboTier(state).level;
    return n;
  }

  BR.revive = function (state) {
    if (!state || state.mode !== 'revive') return false;
    var p = state.player;
    state.revivesLeft = Math.max(0, (isNum(state.revivesLeft)
      ? state.revivesLeft : 1) - 1);
    state.revivesUsed = (state.revivesUsed || 0) + 1;
    state.reviveUsed = true; // compat: at least one revive spent
    state.reviveAvailable = state.revivesLeft > 0;
    state.reviveT = 0;
    state.mode = 'playing';
    p.mood = 60;
    p.invuln = 2.5;
    p.blastCd = 0;
    state.easeT = Math.max(state.easeT || 0, C().EASE_T);
    state._vx = 0;
    for (var i = 0; i < 5; i++) addLineDancer(state, 'normal', null, null, { noOverflow: true });
    updateFollowers(state);
    pushEvent(state, 'revive', p.x, p.y, 'BARAAT IS BACK!', 5);
    checkTier(state);
    return true;
  };

  BR.declineRevive = function (state) {
    if (!state || state.mode !== 'revive') return false;
    state.mode = 'over';
    state.reviveT = 0;
    state.reviveAvailable = false;
    pushEvent(state, 'over', state.player.x, state.player.y,
      state.overReason || '', state.player.banked);
    return true;
  };

  // ---------- dhol blast ----------
  // Shockwave around the head:
  //  - dancers in BLAST_R are pulled to the head and join (nearest
  //    first, capped);
  //  - soft hazards (puddle, barrel) in radius are CLEARED;
  //  - hard hazards (barricade, cow, scooter, shifter) are pushed
  //    sideways and STUNNED for STUN_T: they stop moving and do not
  //    collide while stunned, so a well-timed blast saves the line;
  //  - djtruck zones are unaffected (bass beats bass).
  // On-beat (beatPhase within ONBEAT_WINDOW of 0): cooldown cut by
  // 40%, bonus coins, combo+1, streak++. Off-beat resets the streak.
  // No beatPhase supplied = plain blast, no bonus, streak untouched.
  BR.dholBlast = function (state, beatPhase) {
    if (!state || state.mode !== 'playing') return false;
    var p = state.player;
    var cfg = C();
    if (p.blastCd > 0) return false;

    var onBeat = false;
    var hasPhase = isNum(beatPhase);
    if (hasPhase) {
      var phase = ((beatPhase % 1) + 1) % 1;
      onBeat = phase < cfg.ONBEAT_WINDOW || phase > 1 - cfg.ONBEAT_WINDOW;
    }
    // Shop perks: Turbo Dhol shortens cooldown, Dhol Queen widens
    // radius (both neutral on the starter loadout).
    var perks = perksOf(state);
    p.blastCdMax = cfg.BLAST_CD * perks.blastCdMult;
    p.blastCd = p.blastCdMax * (onBeat ? cfg.BLAST_ONBEAT_CD_MULT : 1);
    state.stats.blasts += 1;

    var R = perks.blastR;
    var dancers = [];
    var cleared = 0;
    var stunned = 0;
    for (var i = 0; i < state.entities.length; i++) {
      var e = state.entities[i];
      if (!e || e.taken) continue;
      var dx = e.x - p.x;
      var dy = e.y - p.y;
      if (dx * dx + dy * dy > R * R) continue;
      if (e.type === 'dancer') {
        dancers.push({ e: e, d2: dx * dx + dy * dy });
      } else if (e.type === 'obstacle') {
        if (e.kind === 'puddle' || e.kind === 'barrel') {
          e.taken = true;
          cleared += 1;
        } else if (e.kind === 'djtruck') {
          // zone: unaffected
        } else {
          var dir = e.x < p.x ? -1 : 1;
          var push = dir * cfg.STUN_PUSH;
          e.x = clamp(e.x + push, cfg.STREET_L + 20, cfg.STREET_R - 20);
          if (isNum(e.baseX)) e.baseX = clamp(e.baseX + push,
            cfg.STREET_L + 20, cfg.STREET_R - 20);
          e.stunT = cfg.STUN_T;
          stunned += 1;
        }
      }
    }
    dancers.sort(function (a, b) { return a.d2 - b.d2; });
    var joined = 0;
    for (var j = 0; j < dancers.length && joined < cfg.BLAST_MAX_JOINS; j++) {
      var de = dancers[j].e;
      // No teleport-snap toward the head: joinDancer stamps
      // joinedAt + fromX/fromY (the dancer's real spot) and render
      // slides/scales them into their line slot.
      joinDancer(state, de);
      joined += 1;
    }

    pushEvent(state, 'blast', p.x, p.y, 'DHOL BLAST!', joined + cleared);
    if (onBeat) {
      p.onBeatStreak = (p.onBeatStreak || 0) + 1;
      state.stats.onBeats += 1;
      var bonus = cfg.ONBEAT_COINS + Math.min(cfg.ONBEAT_STREAK_COIN_CAP,
        p.onBeatStreak - 1);
      p.coins += bonus;
      pushEvent(state, 'onbeat', p.x, p.y, 'ON BEAT! +' + bonus, bonus);
      addCombo(state, 1, p.x, p.y);
    } else if (hasPhase) {
      p.onBeatStreak = 0;
    }
    checkTier(state);
    return true;
  };

  // ---------- pickups / gates / venue ----------
  function collectPickup(state, e) {
    var p = state.player;
    e.taken = true;
    var text = '';
    var amount = 0;
    if (e.kind === 'chai') {
      p.mood = Math.min(100, p.mood + C().CHAI_MOOD);
      text = 'CHAI +' + C().CHAI_MOOD;
      amount = C().CHAI_MOOD;
    } else if (e.kind === 'garland') {
      p.magnetT = C().MAGNET_T;
      text = 'GARLAND MAGNET!';
      amount = C().MAGNET_T;
    } else if (e.kind === 'dj' || e.kind === 'djtruck') {
      p.djT = C().DJ_T;
      text = 'DJ ZONE!';
      amount = C().DJ_T;
    } else if (e.kind === 'shield') {
      p.shieldT = C().SHIELD_T;
      text = 'SHIELD UP!';
      amount = C().SHIELD_T;
      pushEvent(state, 'shield', e.x, e.y, text, amount);
      pushEvent(state, 'pickup', e.x, e.y, text, amount);
      return;
    }
    pushEvent(state, 'pickup', e.x, e.y, text, amount);
  }

  // Choice gate: a pair (same pairId, side -1|1). Crossing the gate y
  // applies ONLY the side nearest the head x (between = nearest side),
  // then the whole pair is consumed. Kinds:
  //  dancers -> +GATE_DANCERS join now
  //  coins   -> bankCoinMult x2 for the NEXT bank (refresh, no stack)
  //  magnet  -> garland magnet now
  //  shield  -> shield now
  function applyGate(state, chosen, pair) {
    var p = state.player;
    var cfg = C();
    pair.forEach(function (g) { g.taken = true; });
    state.stats.gates += 1;
    state.stats.choiceGates += 1;
    var text = '';
    var amount = 0;
    if (chosen.kind === 'dancers') {
      var added = 0;
      for (var i = 0; i < cfg.GATE_DANCERS; i++) {
        if (addLineDancer(state, 'normal', null, null,
            { x: chosen.x, y: chosen.y,
              fromX: chosen.x, fromY: chosen.y })) added++;
      }
      updateFollowers(state);
      text = added > 0 ? '+' + added + ' DANCERS!' : 'LINE FULL!';
      amount = added;
    } else if (chosen.kind === 'coins') {
      p.bankCoinMult = cfg.GATE_COIN_MULT;
      text = 'x' + cfg.GATE_COIN_MULT + ' COINS AT VENUE!';
      amount = cfg.GATE_COIN_MULT;
    } else if (chosen.kind === 'magnet') {
      p.magnetT = cfg.MAGNET_T;
      text = 'GARLAND MAGNET!';
      amount = cfg.MAGNET_T;
    } else if (chosen.kind === 'shield') {
      p.shieldT = cfg.SHIELD_T;
      text = 'SHIELD UP!';
      amount = cfg.SHIELD_T;
      pushEvent(state, 'shield', chosen.x, chosen.y, text, amount);
    } else {
      text = 'GATE!';
    }
    pushEvent(state, 'gate', chosen.x, chosen.y, text, amount);
    addCombo(state, 1, chosen.x, chosen.y);
    checkTier(state);
  }

  function checkGates(state, prevY) {
    var p = state.player;
    var handled = {};
    for (var i = 0; i < state.entities.length; i++) {
      var e = state.entities[i];
      if (!e || e.taken || e.type !== 'gate') continue;
      if (!(prevY < e.y && p.y >= e.y)) continue;
      var key = e.pairId != null ? 'pair:' + e.pairId : 'solo:' + i;
      if (handled[key]) continue;
      handled[key] = true;
      var pair = [e];
      if (e.pairId != null) {
        pair = state.entities.filter(function (g) {
          return g && !g.taken && g.type === 'gate' && g.pairId === e.pairId;
        });
        if (!pair.length) pair = [e];
      }
      var chosen = pair[0];
      for (var j = 1; j < pair.length; j++) {
        if (Math.abs(pair[j].x - p.x) < Math.abs(chosen.x - p.x)) {
          chosen = pair[j];
        }
      }
      applyGate(state, chosen, pair);
    }
  }

  function bankAtVenue(state, e) {
    var p = state.player;
    e.taken = true;
    var count = state.line.length;
    var valueSum = 0;
    state.line.forEach(function (d) { valueSum += d.value || 1; });
    var mult = BR.lineMultiplier(state);
    var tier = BR.comboTier(state); // tier at the moment of banking
    var coinMult = p.bankCoinMult || 1; // choice-gate x2, next bank
    // Shop coin bonus (Shagun Envelope / Bhangra Star; x1 stock)
    // applies to venue banking, including gate-doubled banks.
    var shopCoinMult = perksOf(state).coinMult;
    // Soft cap: value past BANK_VALUE_SOFT pays at the excess rate,
    // so banking a capped 30-line is good, not economy-breaking.
    var soft = C().BANK_VALUE_SOFT || 15;
    var effValue = valueSum <= soft ? valueSum
      : soft + (valueSum - soft) * (C().BANK_VALUE_EXCESS || 0.35);
    // Gate x2 + tier + line multiplier stack only up to BANK_MULT_CAP
    // (pre-shop): DHAMAKA+gate was x9.6 and overwhelmed the soft cap.
    var bankMult = Math.min(mult * tier.mult * coinMult,
      C().BANK_MULT_CAP || 7.5);
    var gain = count > 0
      ? Math.round(effValue * bankMult * shopCoinMult)
      : Math.round(10 * coinMult * shopCoinMult); // empty: small coins
    p.bankCoinMult = 1;
    p.coins += gain;
    p.banked += count;
    p.venues += 1;
    p.mood = 100;
    // Pour-in: banked dancers stream up through the venue gate as
    // ghosts (toward gate centre x, fast +y) instead of vanishing.
    state.line.forEach(function (d) {
      spawnGhost(state, d, (p.x - d.x) * 0.9,
        300 + state.rng.range(0, 90), 'bank');
    });
    state.line = [];
    state.street = p.venues + 1;
    state.theme = (state.street - 1) % 4;
    if (count > state.stats.bankedBest) state.stats.bankedBest = count;
    if (valueSum > state.stats.bankedValueBest) {
      state.stats.bankedValueBest = valueSum;
    }
    state._venueEaseT = 1.1; // brief breath before the next street
    state._tierLevel = BR.comboTier(state).level;
    // Teach the blast after the first tutorial bank.
    if (state.tutorial.active && p.venues === 1 && state.stats.blasts === 0) {
      state._blastCoachFrom = state.time + 2; state._blastCoachUntil = state.time + 10;
    }
    // Logic owns nextVenueY; spawn places the gate there. If spawn has
    // already advanced it past this venue, keep spawn's value.
    if (!(state.nextVenueY > e.y + 1)) {
      state.nextVenueY = e.y + state.rng.range(C().VENUE_GAP[0], C().VENUE_GAP[1]);
    }
    pushEvent(state, 'venue', p.x, e.y, '', count);
    pushEvent(state, 'bank', p.x, e.y,
      count > 0 ? '+' + gain + ' COINS' : 'MOOD REFILLED', count);
    if (gain > 0) pushEvent(state, 'coin', p.x, e.y, '', gain);
    pushEvent(state, 'street', p.x, e.y, 'STREET ' + state.street, state.street);
  }

  // ---------- hazards ----------
  function hitObstacle(state, e) {
    var p = state.player;
    var grace = isGrace(state);
    e.taken = true; // spent: the line behind you does not re-hit it

    // Shield absorbs the whole hit: no shed, combo kept.
    if (p.shieldT > 0) {
      p.shieldT = 0;
      p.invuln = C().INVULN_T;
      state.stats.shieldSaves += 1;
      state._hitSlowT = 0.35;
      pushEvent(state, 'shield', e.x, e.y, 'SHIELD SAVED YOU!', 1);
      pushEvent(state, 'hit', e.x, e.y, '', 0);
      return;
    }

    p.invuln = C().INVULN_T;
    resetCombo(state);
    state._hitSlowT = 0.35;
    state.stats.hits += 1;
    state._fails = (state._fails || 0) + 1;
    // Silent easing: street breathes after a hit (longer after 3+).
    state.easeT = Math.max(state.easeT || 0,
      state._fails >= 3 ? C().EASE_T_HARD : C().EASE_T);
    p.mood = Math.max(grace ? 50 : 0, p.mood - C().HIT_MOOD);

    if (e.kind === 'cow') {
      // Placid cow: bounce off sideways, line splits around her path.
      var dir = p.x < e.x ? -1 : 1;
      p.x = clamp(p.x + dir * 48, C().PLAYER_X_MIN, C().PLAYER_X_MAX);
      state._vx = dir * 260;
    }

    if (state.line.length === 0) {
      pushEvent(state, 'hit', e.x, e.y, grace ? 'OOF!' : '', 0);
      if (!grace) endRun(state, 'hit');
      return;
    }
    // Proportional shed: a long line loses a real chunk per head
    // hit (20% of line: 30->6, 20->4, min the difficulty base,
    // scaled by profile, capped SHED_MAX), so hoarding 30 dancers
    // is fragile. Tutorial grace keeps its gentle cap.
    var profile = BR.difficultyProfile(state.difficulty);
    var shedN = grace ? BR.difficultyAt(state).shed
      : Math.min(C().SHED_MAX, Math.max(BR.difficultyAt(state).shed,
          Math.ceil(state.line.length * (C().SHED_FRAC || 0.2) *
            profile.shed)));
    var shed = shedFromLine(state, shedN);
    pushEvent(state, 'hit', e.x, e.y, '', shed);
    pushEvent(state, 'shed', e.x, e.y, '-' + shed, shed);
  }

  function isSolidObstacle(e) {
    // djtruck is a bass zone (pushes steering), never a solid.
    return e && e.type === 'obstacle' && e.kind !== 'djtruck' &&
      !(e.stunT > 0);
  }

  // Moving hazards, deterministic from state.time:
  //  anything with amp (barrel/shifter, and spawn's half-street scooter
  //    sweep): x = baseX + sin(time*freq + phase) * amp — vx on such a
  //    scooter is its peak sweep speed, not a constant crossing velocity
  //  amp-less scooter: crosses with vx, despawns off-street (wraps if
  //    e.wrap)
  //  stunned hazards freeze (stunT counts down here)
  function updateMoving(state, dt) {
    var cfg = C();
    for (var i = 0; i < state.entities.length; i++) {
      var e = state.entities[i];
      if (!e || e.taken || e.type !== 'obstacle') continue;
      e._prevX = e.x;
      if (e.stunT > 0) {
        e.stunT = Math.max(0, e.stunT - dt);
        continue;
      }
      if (e.kind === 'scooter' && !(isNum(e.amp) && e.amp > 0)) {
        var vx = isNum(e.vx) && e.vx !== 0 ? e.vx
          : (e.side === 1 || e.x > 270 ? -cfg.SCOOTER_VX : cfg.SCOOTER_VX);
        e.vx = vx;
        e.x += vx * dt;
        if (e.x < cfg.STREET_L - 70 || e.x > cfg.STREET_R + 70) {
          if (e.wrap) {
            e.x = vx > 0 ? cfg.STREET_L - 60 : cfg.STREET_R + 60;
          } else {
            e.taken = true; // crossed and gone
          }
        }
        e.baseX = e.x;
      } else if (e.kind === 'barrel' || e.kind === 'shifter' ||
          e.kind === 'scooter' || isNum(e.amp)) {
        var amp = isNum(e.amp) ? e.amp
          : (e.kind === 'shifter' ? cfg.SHIFTER_AMP : cfg.BARREL_AMP);
        var freq = isNum(e.freq) ? e.freq
          : (e.kind === 'shifter' ? cfg.SHIFTER_FREQ : cfg.BARREL_FREQ);
        var phase = isNum(e.phase) ? e.phase : 0;
        // No baseX from spawn: derive it so the hazard starts exactly
        // where spawn placed it instead of jumping on the first frame.
        if (!isNum(e.baseX)) {
          e.baseX = e.x - Math.sin(state.time * freq + phase) * amp;
        }
        e.amp = amp; e.freq = freq;
        e.x = clamp(e.baseX + Math.sin(state.time * freq + phase) * amp,
          cfg.STREET_L + 24, cfg.STREET_R - 24);
      }
    }
  }

  function interactions(state, prevY, prevX) {
    var p = state.player;
    var cfg = C();
    // Shop perks widen base join / magnet radius (DJ Bhai, Garland
    // Magnet+); DJ zone keeps its stock +26 over base join radius.
    var perks = perksOf(state);
    var joinR = p.magnetT > 0
      ? perks.magnetR + (p.djT > 0 ? 18 : 0)
      : (p.djT > 0
          ? Math.max(cfg.DJ_JOIN_R, perks.joinR + (cfg.DJ_JOIN_R - cfg.JOIN_R))
          : perks.joinR);
    if (hasVip(state)) joinR += cfg.VIP_JOIN_BONUS_R;
    var i, e, dx, dy;

    checkGates(state, prevY);

    // Dancers join, pickups collect, venue banks (forgiving first).
    for (i = 0; i < state.entities.length; i++) {
      e = state.entities[i];
      if (!e || e.taken) continue;
      dy = e.y - p.y;
      if (e.type === 'dancer') {
        if (dy > joinR || dy < -joinR) continue;
        dx = e.x - p.x;
        if (dx * dx + dy * dy <= joinR * joinR) joinDancer(state, e);
      } else if (e.type === 'pickup') {
        if (dy > cfg.PICKUP_R || dy < -cfg.PICKUP_R) continue;
        dx = e.x - p.x;
        if (dx * dx + dy * dy <= cfg.PICKUP_R * cfg.PICKUP_R) collectPickup(state, e);
      } else if (e.type === 'venue') {
        // Gate spans the street: crossing its line banks, any x.
        if (e.y <= p.y && e.y > p.y - 300) bankAtVenue(state, e);
      }
    }

    // Head vs obstacle: shed, don't die (unless the line is empty).
    // Swept segment check so fast heads / crossing scooters cannot
    // tunnel through each other between substeps.
    if (p.invuln <= 0) {
      for (i = 0; i < state.entities.length; i++) {
        e = state.entities[i];
        if (!e || e.taken || !isSolidObstacle(e)) continue;
        if (Math.abs(e.y - p.y) > 160) continue;
        var hb = BR.entityHitbox(e);
        var hit = BR.circleHit(p.x, p.y, cfg.HEAD_R, hb.x, hb.y, hb.r);
        if (!hit && typeof BR.segmentCircleHit === 'function') {
          // Head path this substep vs hazard, and hazard's own motion.
          hit = BR.segmentCircleHit(prevX, prevY, p.x, p.y,
              hb.x, hb.y, hb.r + cfg.HEAD_R) ||
            (isNum(e._prevX) && e._prevX !== e.x &&
              BR.segmentCircleHit(e._prevX, e.y, e.x, e.y,
                p.x, p.y, hb.r + cfg.HEAD_R));
        }
        if (hit) {
          hitObstacle(state, e);
          break;
        }
      }
      if (state.mode !== 'playing') return;
    }

    // Line vs obstacle: a clipping follower sheds alone. Every
    // follower is checked with a forgiving radius; each obstacle can
    // only claim one dancer before it is spent. Stunned hazards and
    // the djtruck zone never claim followers.
    if (state.line.length > 1) {
      var tailY = p.y - (state.line.length + 2) * cfg.DANCER_SPACING - 80;
      var shedIdx = [];
      for (i = 0; i < state.entities.length; i++) {
        e = state.entities[i];
        if (!e || e.taken || !isSolidObstacle(e)) continue;
        if (e.y >= p.y - 24 || e.y < tailY) continue;
        var ohb = BR.entityHitbox(e);
        for (var f = 1; f < state.line.length; f++) { // every follower (was every other)
          if (shedIdx.indexOf(f) >= 0) continue;
          var fol = state.line[f];
          if (BR.circleHit(fol.x, fol.y, cfg.FOLLOWER_R, ohb.x, ohb.y, ohb.r * 0.85)) {
            shedIdx.push(f);
            e.taken = true;
            state.stats.shed += 1;
            pushEvent(state, 'shed', fol.x, fol.y, '-1', 1);
            break;
          }
        }
      }
      if (shedIdx.length > 0) {
        shedIdx.sort(function (a, b) { return b - a; });
        shedIdx.forEach(function (idx) {
          var d = state.line[idx];
          var dir = d.x < state.player.x ? -1 : 1;
          spawnGhost(state, d,
            dir * (70 + state.rng.range(0, 90)),
            -(50 + state.rng.range(0, 80)), 'shed');
          state.line.splice(idx, 1);
        });
        updateFollowers(state);
        state._tierLevel = BR.comboTier(state).level;
      }
    }

    // Near miss: obstacle slips past the head inside the near band.
    for (i = 0; i < state.entities.length; i++) {
      e = state.entities[i];
      if (!e || e.type !== 'obstacle' || e._nearDone) continue;
      if (prevY < e.y && p.y >= e.y) {
        e._nearDone = true;
        if (e.taken || !isSolidObstacle(e)) continue; // hit/stunned/zone: no WAH
        var nhb = BR.entityHitbox(e);
        var lateral = Math.abs(e.x - p.x);
        var hitDist = nhb.r + cfg.HEAD_R;
        if (lateral > hitDist && lateral <= hitDist + cfg.NEAR_BAND) {
          state.stats.nearMisses += 1;
          if (e.kind === 'cow') {
            state.stats.cowNearMisses = (state.stats.cowNearMisses || 0) + 1;
          }
          addCombo(state, 1, e.x, e.y);
          p.coins += Math.min(p.combo, cfg.NEAR_COIN_CAP || 4);
          // clearance = px between the head hitbox edge and the
          // hazard edge (0 = grazed it): render/main can scale the
          // WAH emphasis so a true graze reads bigger than a
          // comfortable thread. kind lets audio/UI name the hazard.
          var nmEv = pushEvent(state, 'nearmiss', e.x, e.y, '', p.combo);
          nmEv.clearance = Math.round(lateral - hitDist);
          nmEv.kind = e.kind;
          if (p.combo >= 2) {
            pushEvent(state, 'wah', p.x, p.y, 'WAH! x' + p.combo, p.combo);
          }
        }
      }
    }
  }

  function prune(state) {
    var p = state.player;
    var keepBehind = Math.max(1000, state.line.length * C().DANCER_SPACING + 400);
    state.entities = state.entities.filter(function (e) {
      if (!e) return false;
      if (e.taken && e.y < p.y - 350) return false;
      return e.y > p.y - keepBehind;
    });
    var head = state.trail[state.trail.length - 1];
    if (head && state.trail.length > 760) {
      var minD = head.d - 3400;
      var cut = 0;
      while (cut < state.trail.length - 2 && state.trail[cut].d < minD) cut++;
      if (cut > 0) state.trail.splice(0, cut);
    }
  }

  function substep(state, dt, input) {
    var cfg = C();
    var p = state.player;
    state.time += dt;

    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.magnetT > 0) p.magnetT = Math.max(0, p.magnetT - dt);
    if (p.djT > 0) p.djT = Math.max(0, p.djT - dt);
    if (p.shieldT > 0) p.shieldT = Math.max(0, p.shieldT - dt);
    if (p.blastCd > 0) p.blastCd = Math.max(0, p.blastCd - dt);
    if (p.wobbleT > 0) p.wobbleT = Math.max(0, p.wobbleT - dt);
    if (state.easeT > 0) state.easeT = Math.max(0, state.easeT - dt);
    if (state._venueEaseT > 0) state._venueEaseT = Math.max(0, state._venueEaseT - dt);
    if (state._hitSlowT > 0) state._hitSlowT = Math.max(0, state._hitSlowT - dt);
    if (p.comboT > 0) {
      p.comboT -= dt;
      state._comboT = p.comboT;
      if (p.comboT <= 0) {
        p.combo = 0;
        p.nearCombo = 0;
        p.onBeatStreak = 0;
        state._tierLevel = BR.comboTier(state).level;
      }
    }

    updateMoving(state, dt);

    // Speed eases toward its target: rest beats and venue breaths are
    // felt as a settle, never a jolt. (Rest beats now come from spawn
    // density + venue ease + silent easing, not a speed sawtooth.)
    var target = targetSpeed(state);
    var rate = target > p.speed ? 55 : 260;
    p.speed += clamp(target - p.speed, -rate * dt, rate * dt);

    // Steering: keys steer directly; drag chases targetX with eased
    // velocity (proportional gain + cap), so the head leans into the
    // move instead of snapping or skating.
    var steer = isNum(input.steer) ? clamp(input.steer, -1, 1) : 0;
    var desiredVx = 0;
    if (Math.abs(steer) > (cfg.STEER_DEADZONE || 0.08)) {
      // Analog curve: fine control low, full speed at full tilt.
      // Digital keys (|steer|=1) are unchanged.
      var shaped = Math.sign(steer) *
        Math.pow(Math.abs(steer), cfg.STEER_CURVE || 1.25);
      desiredVx = shaped * cfg.STEER_SPEED;
    } else if (isNum(input.targetX)) {
      var dxT = clamp(input.targetX, cfg.PLAYER_X_MIN, cfg.PLAYER_X_MAX) - p.x;
      desiredVx = Math.abs(dxT) < (cfg.DRAG_DEADZONE || 3)
        ? 0
        : clamp(dxT * cfg.DRAG_GAIN, -cfg.DRAG_MAX_SPEED, cfg.DRAG_MAX_SPEED);
    }
    // Uncle wobble: steering oscillates briefly after he joins.
    if (p.wobbleT > 0) {
      desiredVx += Math.sin(state.time * 11) * cfg.WOBBLE_PUSH *
        Math.min(1, p.wobbleT);
    }
    // DJ truck bass zone: shoves steering away from the truck.
    for (var i = 0; i < state.entities.length; i++) {
      var te = state.entities[i];
      if (!te || te.taken || te.type !== 'obstacle' || te.kind !== 'djtruck') continue;
      var tdy = te.y - p.y;
      var tdx = p.x - te.x;
      if (Math.abs(tdy) < cfg.DJTRUCK_ZONE_H &&
          Math.abs(tdx) < cfg.DJTRUCK_ZONE_R) {
        var fall = 1 - Math.abs(tdx) / cfg.DJTRUCK_ZONE_R;
        desiredVx += (tdx < 0 ? -1 : 1) * cfg.DJTRUCK_PUSH * (0.35 + fall);
      }
    }
    state._vx += (desiredVx - state._vx) * Math.min(1, cfg.STEER_EASE * dt);
    var prevX = p.x;
    p.x += state._vx * dt;
    if (p.x < cfg.PLAYER_X_MIN) { p.x = cfg.PLAYER_X_MIN; if (state._vx < 0) state._vx = 0; }
    if (p.x > cfg.PLAYER_X_MAX) { p.x = cfg.PLAYER_X_MAX; if (state._vx > 0) state._vx = 0; }

    var prevY = p.y;
    p.y += p.speed * dt;

    // Record the exact head path for the conga line.
    var last = state.trail[state.trail.length - 1];
    var tdx2 = p.x - last.x;
    var tdy2 = p.y - last.y;
    var seg = Math.sqrt(tdx2 * tdx2 + tdy2 * tdy2);
    if (seg >= cfg.TRAIL_STEP) {
      state.trail.push({ x: p.x, y: p.y, d: last.d + seg });
    }
    updateFollowers(state);

    interactions(state, prevY, prevX);
    if (state.mode !== 'playing') return;

    // Mood is the clock. Paused and floored during the tutorial minute.
    if (isGrace(state)) {
      if (p.mood < 50) p.mood = 50;
    } else {
      p.mood -= BR.difficultyAt(state).moodDrain * dt;
      if (p.mood <= 0) {
        p.mood = 0;
        endRun(state, 'mood');
        return;
      }
    }

    if (state.tutorial.active && state.time >= cfg.TUTORIAL_GRACE_T) {
      state.tutorial.active = false;
      state.tutorial.done = true;
    }

    state._pruneT += dt;
    if (state._pruneT >= 1) {
      state._pruneT = 0;
      prune(state);
    }
  }

  // Advance the simulation. Only 'playing' runs the world; 'paused'
  // freezes time/entities completely, 'revive' counts down to game
  // over (unchanged from v1). Input: {steer, targetX, blast, beatPhase}
  // — blast is an edge (tap/Space/button); cooldown makes repeats safe.
  // Large dt is substepped so collisions and the recorded path stay
  // honest at any frame rate.
  BR.stepGame = function (state, dt, input) {
    if (!state || !isNum(dt) || dt <= 0) return state;
    input = input || {};

    if (state.mode === 'revive') {
      updateGhosts(state, Math.min(dt, 5)); // finishes behind overlay
      state.reviveT -= dt;
      if (state.reviveT <= 0) {
        state.reviveT = 0;
        state.mode = 'over';
        state.reviveAvailable = false;
        pushEvent(state, 'over', state.player.x, state.player.y,
          state.overReason || '', state.player.banked);
      }
      return state;
    }
    if (state.mode === 'over') {
      updateGhosts(state, Math.min(dt, 5)); // final scatter settles
      return state;
    }
    if (state.mode !== 'playing') return state; // ready/paused: frozen

    if (input.blast) BR.dholBlast(state, input.beatPhase);

    dt = Math.min(dt, 5);
    var startY = state.player.y;
    if (typeof BR.spawnAhead === 'function') BR.spawnAhead(state);

    var steps = Math.max(1, Math.ceil(dt / (1 / 60)));
    var h = dt / steps;
    for (var i = 0; i < steps && state.mode === 'playing'; i++) {
      substep(state, h, input);
    }
    updateGhosts(state, dt);

    if (state.mode === 'playing' && state.player.y - startY > 500 &&
        typeof BR.spawnAhead === 'function') {
      BR.spawnAhead(state);
    }
    updateCoach(state, true);
    return state;
  };
})(globalThis.BR);
if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
