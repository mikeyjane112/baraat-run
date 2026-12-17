// Baraat Run — core simulation. Pure logic, no DOM: main.js feeds input,
// render.js draws state, audio/particles consume state.events.
// Rules per ARCHITECTURE.md: shed dancers instead of dying, bank the line
// at venues, mood is the clock, tutorial minute cannot kill you.
globalThis.BR = globalThis.BR || {};
(function (BR) {
  'use strict';

  function C() { return BR.CONFIG; }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function pushEvent(state, type, x, y, text, amount) {
    state.events.push({
      type: type,
      x: isNum(x) ? x : state.player.x,
      y: isNum(y) ? y : state.player.y,
      text: text || '',
      amount: isNum(amount) ? amount : 0
    });
  }

  function isGrace(state) {
    // First tutorial minute: cannot die, mood floored, hits shed less.
    return !!(state.tutorial && state.tutorial.active &&
      state.time < C().TUTORIAL_GRACE_T);
  }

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

  function freshPlayer() {
    return {
      x: C().PLAYER_START_X, y: 0, speed: C().SPEED0, mood: 100,
      invuln: 0, magnetT: 0, djT: 0, coins: 0, banked: 0, venues: 0,
      nearCombo: 0, bestCombo: 0
    };
  }

  function freshStats() {
    return { joined: 0, shed: 0, maxLine: 0, nearMisses: 0, bankedBest: 0 };
  }

  BR.createGame = function (opts) {
    opts = opts || {};
    var seed = opts.seed != null ? opts.seed : 20261217;
    return {
      mode: 'ready',
      time: 0,
      seed: seed,
      rng: BR.createRng(seed),
      player: freshPlayer(),
      line: [],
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
      // internal feel timers (not part of the render contract)
      _vx: 0, _comboT: 0, _venueEaseT: 0, _hitSlowT: 0, _pruneT: 0
    };
  };

  BR.worldToScreen = function (state, x, y) {
    var py = state && state.player ? state.player.y : 0;
    return { x: x, y: C().PLAYER_SCREEN_Y - (y - py) };
  };

  BR.lineMultiplier = function (state) {
    var n = state && state.line ? state.line.length : 0;
    return Math.min(C().MULT_CAP, 1 + Math.floor(n / 5));
  };

  BR.runStats = function (state) {
    var p = state.player;
    return {
      distance: Math.floor(Math.max(0, p.y) / 50),
      banked: p.banked,
      coins: p.coins,
      maxLine: state.stats.maxLine,
      nearMisses: state.stats.nearMisses,
      venues: p.venues,
      joined: state.stats.joined
    };
  };

  function fallbackCoach(state) {
    var t = state.time;
    if (t < 6) return 'Drag to steer!';
    if (t < 16) return 'Collect the dancers!';
    if (t < 26) return 'Puddles scatter your line!';
    if (t < 40) return 'Deliver them to the venue!';
    if (t < 60) return 'Find the gap in the barricade!';
    return null;
  }

  function updateCoach(state, emit) {
    var text = null;
    if (isGrace(state)) {
      if (typeof BR.tutorialCoach === 'function') {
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

  BR.startRun = function (state, save, opts) {
    opts = opts || {};
    if (!state) state = BR.createGame(opts);
    if (opts.seed != null) {
      state.seed = opts.seed;
      state.rng = BR.createRng(opts.seed);
    }
    var tutorial = typeof opts.tutorial === 'boolean'
      ? opts.tutorial
      : !(save && save.tutorialDone);

    state.mode = 'playing';
    state.time = 0;
    state.player = freshPlayer();
    state.line = [];
    state.trail = seedTrail(state.player.x);
    state.entities = [];
    state.events = [];
    state.tutorial = { active: tutorial, done: false };
    state.coach = null;
    state.chunkIndex = 0;
    state.reviveUsed = false;
    state.reviveT = 0;
    state.overReason = null;
    state.stats = freshStats();
    state.showHowTo = false;
    state._vx = 0; state._comboT = 0; state._venueEaseT = 0;
    state._hitSlowT = 0; state._pruneT = 0;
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
      state.nextVenueY = state.rng.range(C().VENUE_GAP[0], C().VENUE_GAP[1]);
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
    var base;
    if (isGrace(state)) {
      base = cfg.SPEED0; // scripted tutorial timings assume this speed
    } else {
      var t = clamp(Math.max(0, p.y) / cfg.SPEED_RAMP_PX, 0, 1);
      base = cfg.SPEED0 + (cfg.SPEED_MAX - cfg.SPEED0) * t;
      // Sawtooth rest beats: ease off ~5% at each 500m band, then recover.
      var phase = ((Math.max(0, p.y) + 12500) % 25000) / 25000;
      if (phase < 0.18) base *= 1 - (1 - phase / 0.18) * 0.05;
    }
    if (state._venueEaseT > 0) base *= 1 - 0.18 * (state._venueEaseT / 1.1);
    if (state._hitSlowT > 0) base *= 1 - 0.25 * (state._hitSlowT / 0.35);
    if (p.djT > 0) base *= cfg.DJ_SPEED_MULT;
    var cap = cfg.SPEED_MAX * (p.djT > 0 ? cfg.DJ_SPEED_MULT : 1);
    return Math.min(base, cap);
  }

  function endRun(state, reason) {
    state.overReason = reason;
    state.player.nearCombo = 0;
    state._comboT = 0;
    if (!state.reviveUsed) {
      state.mode = 'revive';
      state.reviveT = C().REVIVE_T;
    } else {
      state.mode = 'over';
      state.reviveT = 0;
      pushEvent(state, 'over', state.player.x, state.player.y, reason, state.player.banked);
    }
  }

  BR.revive = function (state) {
    if (!state || state.mode !== 'revive') return false;
    var p = state.player;
    state.reviveUsed = true;
    state.reviveT = 0;
    state.mode = 'playing';
    p.mood = 60;
    p.invuln = 2.5;
    state._vx = 0;
    for (var i = 0; i < 5; i++) {
      state.line.push({
        color: state.rng.pick(C().PALETTE),
        phase: state.rng.range(0, Math.PI * 2),
        x: p.x, y: p.y - (state.line.length + 1) * C().DANCER_SPACING
      });
    }
    if (state.line.length > state.stats.maxLine) {
      state.stats.maxLine = state.line.length;
    }
    updateFollowers(state);
    pushEvent(state, 'revive', p.x, p.y, 'BARAAT IS BACK!', 5);
    return true;
  };

  BR.declineRevive = function (state) {
    if (!state || state.mode !== 'revive') return false;
    state.mode = 'over';
    state.reviveT = 0;
    pushEvent(state, 'over', state.player.x, state.player.y,
      state.overReason || '', state.player.banked);
    return true;
  };

  function joinDancer(state, e) {
    var p = state.player;
    e.taken = true;
    state.line.push({
      color: e.color || state.rng.pick(C().PALETTE),
      phase: isNum(e.phase) ? e.phase : state.rng.range(0, Math.PI * 2),
      x: p.x,
      y: p.y - state.line.length * C().DANCER_SPACING
    });
    state.stats.joined += 1;
    if (state.line.length > state.stats.maxLine) {
      state.stats.maxLine = state.line.length;
    }
    p.mood = Math.min(100, p.mood + C().JOIN_MOOD);
    updateFollowers(state);
    pushEvent(state, 'join', e.x, e.y,
      state.stats.joined === 1 ? 'SHABASH!' : '', state.line.length);
  }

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
    } else if (e.kind === 'dj') {
      p.djT = C().DJ_T;
      text = 'DJ ZONE!';
      amount = C().DJ_T;
    }
    pushEvent(state, 'pickup', e.x, e.y, text, amount);
  }

  function bankAtVenue(state, e) {
    var p = state.player;
    e.taken = true;
    var count = state.line.length;
    var mult = BR.lineMultiplier(state);
    var gain = count > 0 ? count * mult : 10; // empty line: small coins
    p.coins += gain;
    p.banked += count;
    p.venues += 1;
    p.mood = 100;
    state.line = [];
    if (count > state.stats.bankedBest) state.stats.bankedBest = count;
    state._venueEaseT = 1.1; // brief breath before the next street
    // Logic owns nextVenueY; spawn places the gate there. If spawn has
    // already advanced it past this venue, keep spawn's value.
    if (!(state.nextVenueY > e.y + 1)) {
      state.nextVenueY = e.y + state.rng.range(C().VENUE_GAP[0], C().VENUE_GAP[1]);
    }
    pushEvent(state, 'venue', p.x, e.y, '', count);
    pushEvent(state, 'bank', p.x, e.y,
      count > 0 ? '+' + gain + ' COINS' : 'MOOD REFILLED', count);
    if (gain > 0) pushEvent(state, 'coin', p.x, e.y, '', gain);
  }

  function hitObstacle(state, e) {
    var p = state.player;
    var grace = isGrace(state);
    e.taken = true; // spent: the line behind you does not re-hit it
    p.invuln = C().INVULN_T;
    p.nearCombo = 0;
    state._comboT = 0;
    state._hitSlowT = 0.35;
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
    var shed = Math.min(grace ? 2 : 3, state.line.length);
    state.line.length -= shed;
    state.stats.shed += shed;
    pushEvent(state, 'hit', e.x, e.y, '', shed);
    pushEvent(state, 'shed', e.x, e.y, '-' + shed, shed);
  }

  function interactions(state, prevY) {
    var p = state.player;
    var cfg = C();
    var joinR = p.magnetT > 0
      ? cfg.MAGNET_R + (p.djT > 0 ? 18 : 0)
      : (p.djT > 0 ? cfg.DJ_JOIN_R : cfg.JOIN_R);
    var i, e, dx, dy;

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
    if (p.invuln <= 0) {
      for (i = 0; i < state.entities.length; i++) {
        e = state.entities[i];
        if (!e || e.taken || e.type !== 'obstacle') continue;
        if (Math.abs(e.y - p.y) > 140) continue;
        var hb = BR.entityHitbox(e);
        if (BR.circleHit(p.x, p.y, cfg.HEAD_R, hb.x, hb.y, hb.r)) {
          hitObstacle(state, e);
          break;
        }
      }
      if (state.mode !== 'playing') return;
    }

    // Line vs obstacle: a clipping follower sheds alone. Every other
    // follower is checked with a forgiving radius; each obstacle can
    // only claim one dancer before it is spent.
    if (state.line.length > 1) {
      var tailY = p.y - (state.line.length + 2) * cfg.DANCER_SPACING - 80;
      var shedIdx = [];
      for (i = 0; i < state.entities.length; i++) {
        e = state.entities[i];
        if (!e || e.taken || e.type !== 'obstacle') continue;
        if (e.y >= p.y - 24 || e.y < tailY) continue;
        var ohb = BR.entityHitbox(e);
        for (var f = 1; f < state.line.length; f += 2) {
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
        shedIdx.forEach(function (idx) { state.line.splice(idx, 1); });
        updateFollowers(state);
      }
    }

    // Near miss: obstacle slips past the head inside the near band.
    for (i = 0; i < state.entities.length; i++) {
      e = state.entities[i];
      if (!e || e.type !== 'obstacle' || e._nearDone) continue;
      if (prevY < e.y && p.y >= e.y) {
        e._nearDone = true;
        if (e.taken) continue; // it hit (or claimed a follower): no WAH
        var nhb = BR.entityHitbox(e);
        var lateral = Math.abs(e.x - p.x);
        var hitDist = nhb.r + cfg.HEAD_R;
        if (lateral > hitDist && lateral <= hitDist + cfg.NEAR_BAND) {
          p.nearCombo += 1;
          if (p.nearCombo > p.bestCombo) p.bestCombo = p.nearCombo;
          state._comboT = cfg.COMBO_WINDOW;
          state.stats.nearMisses += 1;
          p.coins += p.nearCombo;
          pushEvent(state, 'nearmiss', e.x, e.y, '', p.nearCombo);
          if (p.nearCombo >= 2) {
            pushEvent(state, 'wah', p.x, p.y, 'WAH! x' + p.nearCombo, p.nearCombo);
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
    if (state._venueEaseT > 0) state._venueEaseT = Math.max(0, state._venueEaseT - dt);
    if (state._hitSlowT > 0) state._hitSlowT = Math.max(0, state._hitSlowT - dt);
    if (state._comboT > 0) {
      state._comboT -= dt;
      if (state._comboT <= 0) p.nearCombo = 0;
    }

    // Speed eases toward its target: rest beats and venue breaths are
    // felt as a settle, never a jolt.
    var target = targetSpeed(state);
    var rate = target > p.speed ? 55 : 260;
    p.speed += clamp(target - p.speed, -rate * dt, rate * dt);

    // Steering: keys steer directly; drag chases targetX with eased
    // velocity (proportional gain + cap), so the head leans into the
    // move instead of snapping or skating.
    var steer = isNum(input.steer) ? clamp(input.steer, -1, 1) : 0;
    var desiredVx = 0;
    if (Math.abs(steer) > 0.01) {
      desiredVx = steer * cfg.STEER_SPEED;
    } else if (isNum(input.targetX)) {
      var dxT = clamp(input.targetX, cfg.PLAYER_X_MIN, cfg.PLAYER_X_MAX) - p.x;
      desiredVx = Math.abs(dxT) < 2
        ? 0
        : clamp(dxT * cfg.DRAG_GAIN, -cfg.DRAG_MAX_SPEED, cfg.DRAG_MAX_SPEED);
    }
    state._vx += (desiredVx - state._vx) * Math.min(1, cfg.STEER_EASE * dt);
    p.x += state._vx * dt;
    if (p.x < cfg.PLAYER_X_MIN) { p.x = cfg.PLAYER_X_MIN; if (state._vx < 0) state._vx = 0; }
    if (p.x > cfg.PLAYER_X_MAX) { p.x = cfg.PLAYER_X_MAX; if (state._vx > 0) state._vx = 0; }

    var prevY = p.y;
    p.y += p.speed * dt;

    // Record the exact head path for the conga line.
    var last = state.trail[state.trail.length - 1];
    var tdx = p.x - last.x;
    var tdy = p.y - last.y;
    var seg = Math.sqrt(tdx * tdx + tdy * tdy);
    if (seg >= cfg.TRAIL_STEP) {
      state.trail.push({ x: p.x, y: p.y, d: last.d + seg });
    }
    updateFollowers(state);

    interactions(state, prevY);
    if (state.mode !== 'playing') return;

    // Mood is the clock. Paused and floored during the tutorial minute.
    if (isGrace(state)) {
      if (p.mood < 50) p.mood = 50;
    } else {
      p.mood -= cfg.MOOD_DRAIN * dt;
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

  // Advance the simulation. Only 'playing' runs the world; 'revive'
  // counts down to game over. Large dt is substepped so collisions
  // and the recorded path stay honest at any frame rate.
  BR.stepGame = function (state, dt, input) {
    if (!state || !isNum(dt) || dt <= 0) return state;
    input = input || {};

    if (state.mode === 'revive') {
      state.reviveT -= dt;
      if (state.reviveT <= 0) {
        state.reviveT = 0;
        state.mode = 'over';
        pushEvent(state, 'over', state.player.x, state.player.y,
          state.overReason || '', state.player.banked);
      }
      return state;
    }
    if (state.mode !== 'playing') return state;

    dt = Math.min(dt, 5);
    var startY = state.player.y;
    if (typeof BR.spawnAhead === 'function') BR.spawnAhead(state);

    var steps = Math.max(1, Math.ceil(dt / (1 / 60)));
    var h = dt / steps;
    for (var i = 0; i < steps && state.mode === 'playing'; i++) {
      substep(state, h, input);
    }

    if (state.mode === 'playing' && state.player.y - startY > 500 &&
        typeof BR.spawnAhead === 'function') {
      BR.spawnAhead(state);
    }
    updateCoach(state, true);
    return state;
  };
})(globalThis.BR);
if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
