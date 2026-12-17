// Baraat Run — spawn.js (Level/Balance)
// Scripted tutorial street + seeded, solver-validated chunks + sawtooth ramp.
// Contract: ARCHITECTURE.md. No DOM. Defensive: works if config/rng/collide
// have not loaded yet (fallbacks below), reads BR.CONFIG fresh on every call.
(function () {
  'use strict';
  var BR = (globalThis.BR = globalThis.BR || {});

  // ---------- config fallbacks ----------
  var FALLBACK_PALETTE = ['#FFB627', '#0E7C7B', '#1D3557', '#E85D9E',
    '#7B5EA7', '#2E9E5B', '#FF7A45', '#3A86FF'];
  function cfg() { return BR.CONFIG || {}; }
  function speed0() { return cfg().SPEED0 || 250; }
  function palette() {
    var p = cfg().PALETTE;
    return (p && p.length) ? p : FALLBACK_PALETTE;
  }
  function venueGapRange() {
    var g = cfg().VENUE_GAP;
    return (g && g.length === 2 && g[1] > g[0]) ? g : [11000, 15000];
  }
  // Playable street / player clamp per contract.
  var STREET_L = 46, STREET_R = 494, CENTRE = 270;
  var X_MIN = 70, X_MAX = 470;           // player head clamp
  var HEAD_R = 20;                       // validator inflation
  var CHUNK_H = 1200;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  // Wrap any rng shape ({next,range,int,pick,chance}) defensively.
  function wrapRng(rng) {
    var next = (rng && rng.next) ? function () { return rng.next(); }
                                 : Math.random;
    return {
      next: next,
      range: (rng && rng.range) ? function (a, b) { return rng.range(a, b); }
        : function (a, b) { return a + next() * (b - a); },
      int: (rng && rng.int) ? function (a, b) { return rng.int(a, b); }
        : function (a, b) { return a + Math.floor(next() * (b - a + 1)); },
      pick: (rng && rng.pick) ? function (arr) { return rng.pick(arr); }
        : function (arr) { return arr[Math.floor(next() * arr.length)]; },
      chance: (rng && rng.chance) ? function (p) { return rng.chance(p); }
        : function (p) { return next() < p; }
    };
  }

  // ---------- entity factory ----------
  var localId = 1; // provisional ids; spawnAhead re-ids from state.nextId
  var KIND_STYLE = {
    puddle:    { r: 44, w: 120, h: 56, color: '#3A86FF' },
    barricade: { r: 38, w: 100, h: 32, color: '#E4572E' },
    cow:       { r: 48, w: 112, h: 64, color: '#FFF3D6' },
    garland:   { r: 20, w: 40, h: 40, color: '#FFB627' },
    chai:      { r: 20, w: 40, h: 40, color: '#0E7C7B' },
    dj:        { r: 24, w: 52, h: 52, color: '#7B5EA7' }
  };
  function ent(type, kind, x, y, rng, color) {
    var s = KIND_STYLE[kind] || {};
    return {
      id: localId++,
      type: type,
      kind: kind || null,
      x: Math.round(x), y: Math.round(y),
      r: s.r || (type === 'venue' ? 30 : 22),
      w: s.w || (type === 'venue' ? STREET_R - STREET_L : 44),
      h: s.h || (type === 'venue' ? 48 : 44),
      taken: false,
      phase: rng ? rng.range(0, Math.PI * 2) : (localId % 8) * 0.79,
      color: color || s.color || null
    };
  }
  function dancer(x, y, rng, colorIdx) {
    var pal = palette();
    var c = (colorIdx != null) ? pal[colorIdx % pal.length]
                               : pal[Math.floor((rng ? rng.next() : Math.random()) * pal.length)];
    return ent('dancer', null, clamp(x, X_MIN, X_MAX), y, rng, c);
  }
  function obstacle(kind, x, y, rng) {
    return ent('obstacle', kind, clamp(x, 86, 454), y, rng);
  }
  function pickup(kind, x, y, rng) {
    return ent('pickup', kind, clamp(x, X_MIN, X_MAX), y, rng);
  }
  function venueEnt(y) { return ent('venue', 'venue', CENTRE, y, null, '#FFB627'); }

  // Barricade wall across the street with one guaranteed gap.
  // Segments every 92px (w=100, so they overlap); any segment whose body
  // would intrude into [gapX-gapW/2, gapX+gapW/2] is skipped.
  function barricadeWall(list, y, gapX, gapW, rng) {
    for (var x = 96; x <= 452; x += 89) {
      if (x + 50 > gapX - gapW / 2 && x - 50 < gapX + gapW / 2) continue;
      list.push(obstacle('barricade', x, y, rng));
    }
  }

  // ---------- tutorial street (scripted, ~0-62s at SPEED0=250) ----------
  // One verb at a time, first reward ~2.8s, no fail state (logic enforces
  // grace); puddle is offset so a centre runner's head misses it and only
  // the snaking line may clip it — teaches "hits cost dancers, not life".
  function tutorialVenueY() { return Math.round(speed0() * 35); } // 8750 @250

  BR.tutorialEntities = function () {
    var list = [], i;
    var vy = tutorialVenueY();
    // 0-5s: one dancer dead ahead, visible from the start line.
    list.push(dancer(CENTRE, 700, null, 0));
    // 5-15s: gentle S-curve of 5, no obstacles.
    var sCurve = [[270, 1500], [196, 1840], [178, 2180], [229, 2520], [312, 2860]];
    for (i = 0; i < sCurve.length; i++)
      list.push(dancer(sCurve[i][0], sCurve[i][1], null, i + 1));
    // Two more to grow the line before the first hazard.
    list.push(dancer(270, 3400, null, 6));
    list.push(dancer(300, 3780, null, 7));
    // 15-25s: first puddle, offset right of centre (head at 270 misses:
    // dx=65 > forgiving hitbox; the S-curve trail may clip it).
    list.push(obstacle('puddle', 335, 4700, null));
    // Regrow arc after the puddle, then run-up to the venue.
    list.push(dancer(200, 5450, null, 2));
    list.push(dancer(270, 5850, null, 3));
    list.push(dancer(340, 6250, null, 4));
    list.push(dancer(270, 6850, null, 5));
    list.push(dancer(235, 7350, null, 0));
    // ~35s: first venue — bank the baraat.
    list.push(venueEnt(vy));
    // 40-60s, new street: fresh dancers, first barricade (wide 164px gap
    // centre-right), first DJ pickup on the gap line, more dancers, chai.
    list.push(dancer(270, vy + 750, null, 1));
    list.push(dancer(210, vy + 1150, null, 2));
    list.push(dancer(330, vy + 1550, null, 3));
    barricadeWall(list, vy + 2450, 320, 164, null); // segments 96,185,452
    list.push(pickup('dj', 320, vy + 3250, null));
    list.push(dancer(270, vy + 3650, null, 4));
    list.push(dancer(200, vy + 4050, null, 5));
    list.push(dancer(340, vy + 4450, null, 6));
    list.push(pickup('chai', 270, vy + 5050, null));
    list.push(dancer(240, vy + 5450, null, 7));
    list.push(dancer(300, vy + 5850, null, 0));
    list.sort(function (a, b) { return a.y - b.y; });
    return list;
  };

  BR.tutorialCoach = function (state) {
    if (!state || !state.player) return null;
    if (state.tutorial && (state.tutorial.done || state.tutorial.active === false))
      return null;
    var y = state.player.y, vy = tutorialVenueY();
    if (y < 700) return 'Drag to steer! 👉';
    if (y < 1450) return 'Shabash! 🎉';
    if (y < 3350) return 'Dancers join your baraat!';
    if (y < 4700) return 'Puddles scatter dancers — keep going!';
    if (y < vy - 950) return 'Keep the baraat growing! 🥁';
    if (y < vy) return 'Deliver everyone to the venue!';
    if (y < vy + 1250) return 'Shabash! Banked! 🎉';
    if (y < vy + 2450) return 'New street — fresh baraat!';
    if (y < vy + 3050) return 'Barricades shed dancers — find the gap!';
    if (y < vy + 4050) return 'DJ zone! Dancers join faster! 🔊';
    if (y < vy + 5050) return 'Chai refills your mood! ☕';
    if (y < vy + 6250) return "You're ready — keep dancing! 💃";
    return null; // past the tutorial zone
  };

  // ---------- chunk patterns ----------
  // Every pattern is built around an explicit safe corridor (gapX) with
  // dancers marking the golden path, then solver-checked; on the (should
  // never happen) validation failure obstacles are stripped as repair.
  function dancerArc(list, rng, cx, y, n, spread, dy) {
    for (var i = 0; i < n; i++) {
      var t = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;      // -1..1
      var x = cx + t * spread;
      list.push(dancer(x, y + Math.abs(t) * dy + i * 46, rng));
    }
  }
  function dancerLine(list, rng, x0, y, n, dxPer, dyPer) {
    var x = x0;
    for (var i = 0; i < n; i++) {
      list.push(dancer(x, y + i * dyPer, rng));
      x = clamp(x + dxPer, 110, 430);
    }
  }
  function pickupKind(rng, difficulty) {
    var r = rng.next();
    if (r < 0.20) return 'dj';
    if (r < 0.20 + (difficulty > 0.55 ? 0.45 : 0.35)) return 'chai';
    return 'garland';
  }

  var PATTERNS = {
    // Rest / coin-shower beat: no obstacles, dancer shower + pickup.
    rest: function (list, rng, y0, d) {
      dancerArc(list, rng, CENTRE, y0 + 220, 5, 150, 130);
      dancerArc(list, rng, CENTRE, y0 + 640, 5, 170, 130);
      list.push(pickup(pickupKind(rng, d), CENTRE, y0 + 1010, rng));
    },
    // Dancer arc/line sweep, at most one gentle puddle off the path.
    arc: function (list, rng, y0, d) {
      var cx = rng.range(180, 360);
      dancerArc(list, rng, cx, y0 + 260, 5 + Math.round(d * 3), 140, 160);
      dancerLine(list, rng, rng.range(150, 390), y0 + 760, 4, rng.range(-46, 46), 105);
      if (d > 0.25 && rng.chance(0.6)) {
        var px = cx < CENTRE ? rng.range(350, 420) : rng.range(120, 190);
        list.push(obstacle('puddle', px, y0 + 620, rng));
      }
    },
    // S-line of dancers + pickup trail along the same line.
    line: function (list, rng, y0, d) {
      var x = rng.range(170, 370), dir = rng.chance(0.5) ? 1 : -1;
      for (var i = 0; i < 7; i++) {
        list.push(dancer(x + Math.sin(i * 0.85) * 95 * dir, y0 + 180 + i * 140, rng));
      }
      list.push(pickup(pickupKind(rng, d), x, y0 + 640, rng));
      if (d > 0.4 && rng.chance(0.5))
        list.push(obstacle('puddle', x < CENTRE ? 400 : 140, y0 + 980, rng));
    },
    // Puddle pair with a clear gap; dancers thread the gap (golden path).
    puddles: function (list, rng, y0, d) {
      var gapX = rng.range(170, 370);
      var gapHalf = 105 - d * 30;                        // 105 -> 75
      var y = y0 + 560;
      list.push(obstacle('puddle', gapX - gapHalf - 58, y, rng));
      list.push(obstacle('puddle', gapX + gapHalf + 58, y + rng.range(-40, 40), rng));
      if (d > 0.55 && rng.chance(0.6))                   // third, far side
        list.push(obstacle('puddle', gapX < CENTRE ? 425 : 115, y + 470, rng));
      dancerLine(list, rng, gapX, y0 + 200, 3, 0, 120);
      dancerLine(list, rng, gapX, y + 190, 3, rng.range(-30, 30), 120);
    },
    // Barricade wall, gap narrows with difficulty (210 -> 135px).
    barricade: function (list, rng, y0, d) {
      var gapX = rng.range(160, 380);
      var gapW = 210 - d * 75;
      barricadeWall(list, y0 + 600, gapX, gapW, rng);
      dancerLine(list, rng, gapX, y0 + 240, 3, 0, 120);
      dancerArc(list, rng, gapX, y0 + 820, 4, 90, 70);
      if (d > 0.5 && rng.chance(0.5))
        list.push(pickup(pickupKind(rng, d), gapX, y0 + 1010, rng));
    },
    // Cow moment: placid cow mid-street, dancer arcs both sides so the
    // line splits around her. No second obstacle in the same beat.
    cow: function (list, rng, y0, d) {
      var cx = rng.range(200, 340);
      list.push(obstacle('cow', cx, y0 + 600, rng));
      dancerArc(list, rng, 140, y0 + 330, 3, 55, 60);
      dancerArc(list, rng, 400, y0 + 330, 3, 55, 60);
      dancerArc(list, rng, CENTRE, y0 + 900, 4, 130, 80);
      if (rng.chance(0.4)) list.push(pickup('garland', cx < CENTRE ? 410 : 130, y0 + 600, rng));
    },
    // Pickup trail with escort dancers, one offset puddle at higher d.
    pickupTrail: function (list, rng, y0, d) {
      var x = rng.range(160, 380), drift = rng.range(-55, 55);
      var kind = pickupKind(rng, d);
      for (var i = 0; i < 3; i++) {
        list.push(pickup(i === 1 ? kind : 'garland',
          clamp(x + drift * i, 100, 440), y0 + 300 + i * 300, rng));
        list.push(dancer(clamp(x + drift * i + 62, 90, 450), y0 + 300 + i * 300, rng));
        list.push(dancer(clamp(x + drift * i - 62, 90, 450), y0 + 300 + i * 300, rng));
      }
      if (d > 0.45 && rng.chance(0.55))
        list.push(obstacle('puddle', x < CENTRE ? 405 : 135, y0 + 760, rng));
    },
    // Two obstacle rows, gaps on opposite sides (d > 0.35). Rows 520px
    // apart: >=1.3s between required inputs even at top speed.
    slalom: function (list, rng, y0, d) {
      var leftFirst = rng.chance(0.5);
      var g1 = leftFirst ? rng.range(150, 210) : rng.range(330, 390);
      var g2 = leftFirst ? rng.range(330, 390) : rng.range(150, 210);
      var gapW = 195 - d * 55;                           // 195 -> 140
      if (rng.chance(0.5)) {
        barricadeWall(list, y0 + 340, g1, gapW, rng);
        barricadeWall(list, y0 + 860, g2, gapW, rng);
      } else {
        list.push(obstacle('puddle', g1 < CENTRE ? 360 : 180, y0 + 340, rng));
        list.push(obstacle('puddle', g1 < CENTRE ? 445 : 95, y0 + 340, rng));
        list.push(obstacle('puddle', g2 < CENTRE ? 360 : 180, y0 + 860, rng));
        list.push(obstacle('puddle', g2 < CENTRE ? 445 : 95, y0 + 860, rng));
      }
      dancerLine(list, rng, g1, y0 + 470, 2, (g2 - g1) / 3, 130);
      list.push(dancer(g2, y0 + 1010, rng));
    },
    // Test beat (d > 0.6): barricade then puddle pair, gaps aligned-ish
    // so the challenge is density, not a teleport.
    gauntlet: function (list, rng, y0, d) {
      var gapX = rng.range(180, 360);
      barricadeWall(list, y0 + 360, gapX, 150 - (d - 0.6) * 40, rng);
      var g2 = clamp(gapX + rng.range(-90, 90), 160, 380);
      list.push(obstacle('puddle', g2 - 128, y0 + 880, rng));
      list.push(obstacle('puddle', g2 + 128, y0 + 880, rng));
      dancerLine(list, rng, gapX, y0 + 500, 2, (g2 - gapX) / 2, 130);
      list.push(pickup('chai', g2, y0 + 1060, rng));
    }
  };

  function pickPattern(rng, chunkIndex, d) {
    if (chunkIndex > 0 && chunkIndex % 9 === 8) return 'rest'; // breather
    // Weighted table; weights shift with difficulty (teach -> test).
    var table = [
      ['rest',        d < 0.18 ? 26 : 5],
      ['arc',         20 - d * 8],
      ['line',        16 - d * 5],
      ['pickupTrail', 12],
      ['puddles',     6 + d * 16],
      ['barricade',   5 + d * 16],
      ['cow',         4 + d * 8],
      ['slalom',      d > 0.35 ? (d - 0.35) * 34 : 0],
      ['gauntlet',    d > 0.60 ? (d - 0.60) * 40 : 0]
    ];
    var total = 0, i;
    for (i = 0; i < table.length; i++) total += Math.max(0, table[i][1]);
    var roll = rng.next() * total;
    for (i = 0; i < table.length; i++) {
      roll -= Math.max(0, table[i][1]);
      if (roll <= 0) return table[i][0];
    }
    return 'arc';
  }

  BR.makeChunk = function (rngIn, chunkIndex, y0, difficulty) {
    var rng = wrapRng(rngIn);
    var d = clamp(difficulty == null ? 0.3 : difficulty, 0, 1);
    var name = pickPattern(rng, chunkIndex || 0, d);
    var list = [];
    PATTERNS[name](list, rng, y0, d);
    // Fairness: never bait a dancer/pickup inside an obstacle hitbox.
    var obs = list.filter(function (e) { return e.type === 'obstacle'; });
    list = list.filter(function (e) {
      if (e.type === 'obstacle') return true;
      for (var i = 0; i < obs.length; i++) {
        var dx = e.x - obs[i].x, dy = e.y - obs[i].y;
        if (dx * dx + dy * dy < Math.pow(obs[i].r + 46, 2)) return false;
      }
      return true;
    });
    // Solver check + repair: guaranteed survivable, by construction AND proof.
    if (!BR.validateChunk(list, y0, CHUNK_H))
      list = list.filter(function (e) { return e.type !== 'obstacle'; });
    list.sort(function (a, b) { return a.y - b.y; });
    return { entities: list, height: CHUNK_H, pattern: name };
  };

  // ---------- validator: discretised reachability (DP over grid) ----------
  // x step 20px across player clamp, y step 40px; obstacle hitboxes
  // inflated by head radius; lateral move <=40px per 40px forward (45°,
  // comfortably inside drag-steer capability). Conservative: barricade
  // segments validate as circles, stricter than their thin visual.
  function hitRadius(e) {
    if (BR.entityHitbox) {
      try { var hb = BR.entityHitbox(e); if (hb && hb.r) return hb.r; } catch (err) {}
    }
    if (e.kind === 'cow') return Math.max(e.r || 48, (e.w || 112) * 0.42);
    if (e.kind === 'barricade') return Math.max(e.r || 38, (e.w || 100) * 0.38);
    return (e.r || 40) * 0.82; // forgiving puddle
  }
  BR.validateChunk = function (entities, y0, height) {
    var obs = (entities || []).filter(function (e) {
      return e.type === 'obstacle' && !e.taken;
    });
    if (!obs.length) return true;
    var h = height || CHUNK_H;
    var cols = [], x;
    for (x = X_MIN; x <= X_MAX; x += 20) cols.push(x);
    var reach = cols.map(function () { return true; });
    for (var y = y0; y <= y0 + h; y += 40) {
      var next = cols.map(function (cx, ci) {
        for (var i = 0; i < obs.length; i++) {
          var dx = cx - obs[i].x, dy = y - obs[i].y;
          var rr = hitRadius(obs[i]) + HEAD_R;
          if (dx * dx + dy * dy < rr * rr) return false;
        }
        // reachable from previous row within lateral budget (2 cols)
        for (var dc = -2; dc <= 2; dc++) {
          var pi = ci + dc;
          if (pi >= 0 && pi < cols.length && reach[pi]) return true;
        }
        return false;
      });
      reach = next;
      if (!reach.some(Boolean)) return false;
    }
    return reach.some(Boolean);
  };

  // ---------- sawtooth difficulty by distance ----------
  // 9000px cycle (~30s): teach -> settle -> REST -> test, so a rest beat
  // always precedes the test/speed-up band. Base density grows with
  // distance; opening stretch is capped gentle (teach band 0-500m).
  BR.spawnDifficulty = function (y) {
    var base = Math.min(0.85, 0.12 + Math.max(0, y) / 75000);
    var phase = ((y % 9000) + 9000) % 9000 / 9000;
    var d;
    if (phase < 0.30) d = base * 0.55;            // teach
    else if (phase < 0.55) d = base * 0.80;       // settle
    else if (phase < 0.70) d = 0.05;              // rest / coin shower
    else d = Math.min(1, base * 1.15 + 0.10);     // test
    if (y < 6000) d = Math.min(d, 0.10 + (y / 6000) * 0.20);
    return clamp(d, 0, 1);
  };

  // ---------- spawnAhead ----------
  BR.spawnAhead = function (state) {
    if (!state || !state.player) return;
    var rng = wrapRng(state.rng);
    state.entities = state.entities || [];
    if (state.nextId == null) state.nextId = 1;
    if (state.chunkIndex == null) state.chunkIndex = 0;
    if (state.spawnY == null) state.spawnY = state.player.y;
    var gap = venueGapRange();
    function rollGap() { return Math.round(rng.range(gap[0], gap[1])); }
    function addAll(list) {
      for (var i = 0; i < list.length; i++) {
        list[i].id = state.nextId++;
        state.entities.push(list[i]);
      }
    }

    // Scripted tutorial street, seeded exactly once.
    if (state.tutorial && state.tutorial.active && !state._tutorialSeeded) {
      state._tutorialSeeded = true;
      state.tutorial.seeded = true;
      var tut = BR.tutorialEntities();
      addAll(tut);
      var lastY = tut[tut.length - 1].y;
      state.spawnY = Math.max(state.spawnY, lastY + 500);
      // Next venue after the scripted one (unless logic already set a
      // later one); a nextVenueY at/before the scripted venue is spent.
      if (state.nextVenueY == null || state.nextVenueY <= tutorialVenueY())
        state.nextVenueY = tutorialVenueY() + rollGap();
    }
    if (state.nextVenueY == null)
      state.nextVenueY = Math.round(state.player.y) + rollGap();

    // Fill chunks until comfortably past the top of the screen.
    var target = state.player.y + 1500;
    var guard = 0;
    while (state.spawnY < target && guard++ < 24) {
      var y0 = state.spawnY;
      var d = BR.spawnDifficulty(y0);
      if (state._spawnRestNext) { d = Math.min(d, 0.12); state._spawnRestNext = false; }
      var chunk = BR.makeChunk(state.rng, state.chunkIndex, y0, d);
      state.chunkIndex++;
      var ents = chunk.entities;

      // Venue gate inside this chunk: clear hazards near the gate so the
      // pour-in is a pure reward beat, then schedule the next venue and
      // force a rest chunk after it (fresh street, fresh baraat).
      if (state.nextVenueY >= y0 && state.nextVenueY < y0 + chunk.height) {
        var vy = state.nextVenueY;
        ents = ents.filter(function (e) {
          if (Math.abs(e.y - vy) < 130) return false;
          if (e.type === 'obstacle' && Math.abs(e.y - vy) < 320) return false;
          return true;
        });
        ents.push(venueEnt(vy));
        ents.sort(function (a, b) { return a.y - b.y; });
        state.nextVenueY = vy + rollGap();
        state._spawnRestNext = true;
      }
      addAll(ents);
      state.spawnY = y0 + chunk.height;
    }

    // Prune behind the player and anything already taken/joined.
    var cutoff = state.player.y - 400;
    state.entities = state.entities.filter(function (e) {
      return !e.taken && e.y >= cutoff;
    });
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = BR;
})();
