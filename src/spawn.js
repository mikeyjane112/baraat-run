// Baraat Run — spawn.js (Difficulty/Level, v2)
// Scripted tutorial street (steer -> puddle -> bank -> TAP-to-blast ->
// barricade -> DJ -> choice gate -> shield) + seeded, solver-validated
// chunks + sawtooth ramp that bites harder than v1: denser combined
// patterns, narrower-but-validated gaps, moving hazards and choice gates
// from street 2, dancer-type mix, shield/DJ pickups.
// Contract: ARCHITECTURE.md incl. V2 CONTRACT. No DOM. Defensive: works
// if config/rng/collide/logic-v2 have not loaded yet (fallbacks below),
// reads BR.CONFIG / state fields fresh on every call and never depends on
// an unlanded config key or logic API without a fallback.
//
// API (v1, unchanged signatures):
//   BR.tutorialEntities() -> entities[]
//   BR.tutorialCoach(state) -> string|null
//   BR.makeChunk(rng, chunkIndex, y0, difficulty) -> {entities,height,pattern}
//     difficulty may be a number 0..1 (effective difficulty; street is
//     inferred from y0: street 2+ once y0 >= 9000) OR a ctx object
//     {difficulty|d, street, profile|name ('chill'|'baraat'|'dhamaka'),
//      ease} — profile/street/ease then scale the effective difficulty.
//   BR.validateChunk(entities, y0, height) -> bool (see validator notes)
//   BR.spawnDifficulty(y[, state]) -> 0..1 sawtooth by distance; with a
//     state, profile/street/ease multipliers are applied too.
//   BR.spawnAhead(state) fills entities ahead, venues every VENUE_GAP
//     (legs stretch slightly on later streets), prunes behind, honours
//     state.easeT (3-fail easing: density halved, no moving/gate tests).
// (QA-only patternStats/spawnDensityAt/minRowSpacingPx helpers were
// removed in the anti-snowball pass: unused by tests/src, bundle trim.)
(function () {
  'use strict';
  var BR = (globalThis.BR = globalThis.BR || {});

  // ---------- config fallbacks ----------
  var FALLBACK_PALETTE = ['#FFB627', '#0E7C7B', '#1D3557', '#EF476F',
    '#5A6B8A', '#2E9E5B', '#F2762E', '#4361EE'];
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
  // Obstacle rows live in [y0+300, y0+900] so the row gap across a chunk
  // boundary is >= 600px and inside a chunk >= 420px (reaction floor).
  var ROW_MIN = 300, ROW_MAX = 900;

  function clamp(v, a, b) {
    if (typeof v !== 'number' || v !== v) return a; // NaN / wrong type
    return v < a ? a : (v > b ? b : v); // +/-Infinity clamp to bounds
  }
  function finite(v, fallback) {
    return typeof v === 'number' && isFinite(v) ? v : fallback;
  }

  // Wrap any rng shape ({next,range,int,pick,chance}) defensively.
  // Outputs are sanitized to their contract ranges, so a broken rng
  // (NaN / out-of-range / non-function members) cannot stamp NaN
  // coordinates into entities. The real mulberry32 rng already obeys
  // every range, so chunk sequences (and the fairness fuzz) are
  // bit-identical for legitimate callers.
  function wrapRng(rng) {
    // Deterministic fallback (never Math.random): daily runs must be
    // reproducible from seed alone, even if a caller forgets the rng.
    var fb = 123456789;
    function fallbackNext() {
      fb = (fb * 1664525 + 1013904223) >>> 0;
      return fb / 4294967296;
    }
    var rawNext = rng && typeof rng.next === 'function'
      ? function () { return rng.next(); } : fallbackNext;
    function next() {
      var v = rawNext();
      return typeof v === 'number' && isFinite(v)
        ? Math.min(0.999999999, Math.max(0, v)) : fallbackNext();
    }
    return {
      next: next,
      range: (rng && typeof rng.range === 'function')
        ? function (a, b) {
            var v = rng.range(a, b);
            return typeof v === 'number' && isFinite(v)
              ? clamp(v, Math.min(a, b), Math.max(a, b))
              : a + next() * (b - a);
          }
        : function (a, b) { return a + next() * (b - a); },
      int: (rng && typeof rng.int === 'function')
        ? function (a, b) {
            var v = rng.int(a, b);
            return typeof v === 'number' && isFinite(v)
              ? clamp(Math.floor(v), a, b)
              : a + Math.floor(next() * (b - a + 1));
          }
        : function (a, b) { return a + Math.floor(next() * (b - a + 1)); },
      pick: function (arr) {
        if (!arr || !arr.length) return undefined;
        if (rng && typeof rng.pick === 'function') {
          var v = rng.pick(arr);
          if (arr.indexOf(v) >= 0) return v;
        }
        return arr[Math.floor(next() * arr.length)];
      },
      chance: (rng && typeof rng.chance === 'function')
        ? function (p) { return !!rng.chance(p); }
        : function (p) { return next() < p; }
    };
  }

  // ---------- difficulty context (profile / street / ease) ----------
  // Contract profiles: chill density 0.8, baraat 1, dhamaka 1.25. If the
  // logic agent's BR.difficultyProfile has landed, prefer its density.
  var PROFILE_DENSITY = { chill: 0.8, baraat: 1, dhamaka: 1.25 };
  function profileDensity(name) {
    if (name && BR.difficultyProfile) {
      try {
        var p = BR.difficultyProfile(name);
        var v = p && (p.density != null ? p.density
          : (p.densityMult != null ? p.densityMult : p.spawnDensity));
        if (typeof v === 'number' && v > 0) return v;
      } catch (err) { /* fall through to contract table */ }
    }
    return PROFILE_DENSITY[name] || 1;
  }
  // Normalise makeChunk's 4th arg (number | ctx object) into
  // {d (effective 0..1), street, profile, ease, unlock (street>=2 tests)}.
  function normCtx(difficulty, y0) {
    var base = 0.3, street = null, profile = 'baraat', ease = false;
    var emphasis = null; // v3 city obstacle kind to weight up
    if (typeof difficulty === 'number') {
      base = difficulty;
    } else if (difficulty && typeof difficulty === 'object') {
      base = difficulty.difficulty != null ? difficulty.difficulty
        : (difficulty.d != null ? difficulty.d : 0.3);
      street = difficulty.street;
      profile = difficulty.profile || difficulty.name || profile;
      ease = !!difficulty.ease;
      emphasis = difficulty.emphasis || difficulty.cityEmphasis || null;
      if (!emphasis && difficulty.city && BR.CITIES) {
        for (var ci = 0; ci < BR.CITIES.length; ci++) {
          if (BR.CITIES[ci].id === difficulty.city)
            emphasis = BR.CITIES[ci].emphasis;
        }
      }
      // A ctx object carries a BASE difficulty: scale by profile/street.
      base = base * profileDensity(profile) +
        Math.max(0, (street || 1) - 1) * 0.04;
    }
    if (street == null) street = (y0 >= 9000) ? 2 : 1; // past 1st venue
    if (ease) base *= 0.5;
    // NaN/Infinity difficulty or street must not leak into patterns
    // (NaN d silently produced obstacle-free chunks; NaN street
    // disabled the street-2 unlocks forever).
    base = finite(base, 0.3);
    street = clamp(Math.floor(finite(street, 1)), 1, 999);
    return {
      d: clamp(base, 0, 1),
      street: street,
      profile: profile,
      ease: ease,
      emphasis: emphasis,
      unlock: street >= 2 && !ease // moving hazards + choice gates
    };
  }
  function stateCtx(state, y0) {
    var street = state.street ||
      (1 + ((state.player && state.player.venues) || 0));
    // Tutorial script runs into street 2 before the bank is recorded.
    if (state._tutorialSeeded && y0 >= tutorialVenueY())
      street = Math.max(street, 2);
    return {
      difficulty: BR.spawnDifficulty(y0),
      street: street,
      profile: state.difficulty || 'baraat',
      ease: (state.easeT || 0) > 0,
      emphasis: state.cityEmphasis || null, // v3 city flavour
      city: state.city || null
    };
  }

  // Reaction-time floor: patterns keep obstacle rows >=420px apart
  // (~0.95s even at dhamaka top speed).

  // ---------- entity factory ----------
  var localId = 1; // provisional ids; spawnAhead re-ids from state.nextId
  var KIND_STYLE = {
    puddle:    { r: 44, w: 120, h: 56, color: '#4361EE' },
    barricade: { r: 38, w: 100, h: 32, color: '#E4572E' },
    cow:       { r: 48, w: 112, h: 64, color: '#FFF3D6' },
    scooter:   { r: 34, w: 78, h: 42, color: '#E4572E' },
    barrel:    { r: 30, w: 58, h: 58, color: '#B96A1B' },
    shifter:   { r: 38, w: 100, h: 32, color: '#E4572E' },
    garland:   { r: 20, w: 40, h: 40, color: '#FFB627' },
    chai:      { r: 20, w: 40, h: 40, color: '#0E7C7B' },
    dj:        { r: 24, w: 52, h: 52, color: '#5A6B8A' },
    shield:    { r: 20, w: 42, h: 42, color: '#0E7C7B' },
    djtruck:   { r: 64, w: 150, h: 190, color: '#7B2CBF' }
  };
  // Dancer types (v2). value/scale come from config DANCER_VALUES /
  // DANCER_SCALES (single source; fallbacks below mirror config:
  // normal 1/1, kid 1/0.72, aunty 3/1.15, uncle 2/1.05, vip 5/1.1).
  // e.scale is the FINAL render scale. Only r is spawn-local.
  var DANCER_R = { normal: 22, kid: 16, aunty: 24, uncle: 23, vip: 24 };
  var DANCER_FALLBACK = {
    values: { normal: 1, kid: 1, aunty: 3, uncle: 2, vip: 5 },
    scales: { normal: 1, kid: 0.72, aunty: 1.15, uncle: 1.05, vip: 1.1 }
  };
  function dancerValue(kind) {
    var t = cfg().DANCER_VALUES || DANCER_FALLBACK.values;
    return t[kind] != null ? t[kind] : 1;
  }
  function dancerScale(kind) {
    var t = cfg().DANCER_SCALES || DANCER_FALLBACK.scales;
    return t[kind] != null ? t[kind] : 1;
  }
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
  // Type mix shifts richer (and rarer types less rare) as d rises.
  function rollDancerKind(rng, d) {
    if (!rng) return 'normal';
    var r = rng.next();
    var vip = 0.015 + d * 0.025, uncle = 0.03 + d * 0.035;
    var aunty = 0.07 + d * 0.05, kid = 0.11;
    if (r < vip) return 'vip';
    if (r < vip + uncle) return 'uncle';
    if (r < vip + uncle + aunty) return 'aunty';
    if (r < vip + uncle + aunty + kid) return 'kid';
    return 'normal';
  }
  var curD = 0.3; // effective difficulty of the chunk being built
  function dancer(x, y, rng, colorIdx, kind) {
    var pal = palette();
    var ci = Math.floor(finite(colorIdx, 0));
    var c = (colorIdx != null)
      ? pal[((ci % pal.length) + pal.length) % pal.length]
      : pal[0]; // scripted: colour by index only
    var k = kind || rollDancerKind(rng, curD);
    var e = ent('dancer', k, clamp(x, X_MIN, X_MAX), y, rng, c);
    e.scale = dancerScale(k); e.value = dancerValue(k);
    e.r = DANCER_R[k] || DANCER_R.normal;
    e.w = Math.round(44 * e.scale); e.h = e.w;
    return e;
  }
  function obstacle(kind, x, y, rng) {
    return ent('obstacle', kind, clamp(x, 86, 454), y, rng);
  }
  // Moving hazard (v2): logic updates x = baseX + sin(time*freq+phase)*amp
  // (scooter also carries vx, its crossing speed/direction). x starts on
  // that curve so the first frame already agrees with logic.
  function mover(kind, baseX, y, amp, freq, rng, vx) {
    var e = ent('obstacle', kind, baseX, y, rng);
    e.baseX = Math.round(clamp(baseX, 90, 450));
    e.amp = Math.round(amp);
    e.freq = Math.round(freq * 100) / 100;
    e.vx = vx ? Math.round(vx) : 0;
    e.x = Math.round(clamp(e.baseX + Math.sin(e.phase) * e.amp, X_MIN, X_MAX));
    return e;
  }
  function pickup(kind, x, y, rng) {
    return ent('pickup', kind, clamp(x, X_MIN, X_MAX), y, rng);
  }
  function venueEnt(y) { return ent('venue', 'venue', CENTRE, y, null, '#FFB627'); }
  // Choice-gate pair (v2): steer through one side, only that side applies,
  // pair consumed. Halves cover 60..260 / 280..480 — the 20px centre seam
  // is the "neither" line, so picking a side is a real decision.
  var GATE_KIND_COLOR = { dancers: '#FFB627', coins: '#E0AC69',
    magnet: '#EF476F', shield: '#0E7C7B' };
  function gatePair(list, y, kindL, kindR, rng) {
    var pairId = 'gate-' + Math.round(y);
    [[160, kindL, -1], [380, kindR, 1]].forEach(function (g) {
      var e = ent('gate', g[1], g[0], y, rng, GATE_KIND_COLOR[g[1]]);
      // h=150 matches render's gate panel (clamp(e.h,100,210)); logic
      // triggers on crossing centre y, so visual and trigger agree.
      e.w = 200; e.h = 150; e.r = 75;
      e.pairId = pairId; e.side = g[2];
      list.push(e);
    });
  }
  var GATE_PAIRS = [
    ['dancers', 'coins'], ['coins', 'dancers'],
    ['magnet', 'shield'], ['shield', 'magnet'],
    ['dancers', 'shield'], ['shield', 'dancers'],
    ['dancers', 'magnet'], ['coins', 'magnet']
  ];

  // Barricade wall across the street with one guaranteed gap.
  // Segments every 89px (w=100, so they overlap); any segment whose body
  // would intrude into [gapX-gapW/2, gapX+gapW/2] is skipped.
  function barricadeWall(list, y, gapX, gapW, rng) {
    for (var x = 96; x <= 452; x += 89) {
      if (x + 50 > gapX - gapW / 2 && x - 50 < gapX + gapW / 2) continue;
      list.push(obstacle('barricade', x, y, rng));
    }
  }

  // ---------- tutorial street (scripted, ~0-61s at SPEED0=250) ----------
  // One verb at a time, first reward 2.8s, no fail state (logic enforces
  // grace). Gentle first ~30s: steer, grow, puddle sheds (offset so a
  // centre runner's head misses), bank at ~35s. Then, on street 2: a
  // tight dancer cluster + puddle teaches TAP-to-blast, a wide-gap
  // barricade, DJ, the first choice gate (no hazards near it), shield.
  function tutorialVenueY() { return Math.round(speed0() * 35); } // 8750 @250

  BR.tutorialEntities = function () {
    var list = [], i;
    var vy = tutorialVenueY();
    curD = 0.1;
    // 0-5s: one dancer dead ahead, visible from the start line.
    list.push(dancer(CENTRE, 700, null, 0));
    // 5-15s: gentle S-curve of 5, no obstacles (one kid in the row).
    var sCurve = [[270, 1500], [196, 1840], [178, 2180], [229, 2520], [312, 2860]];
    for (i = 0; i < sCurve.length; i++)
      list.push(dancer(sCurve[i][0], sCurve[i][1], null, i + 1,
        i === 2 ? 'kid' : 'normal'));
    // Two more to grow the line before the first hazard.
    list.push(dancer(270, 3400, null, 6));
    list.push(dancer(300, 3780, null, 7, 'aunty'));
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
    // Street 2: regrow a few, then the blast-teach cluster — six dancers
    // bunched left-of-centre with a puddle on their right flank, so a
    // blast gathers them before the puddle can scatter the line.
    list.push(dancer(270, vy + 700, null, 1));
    list.push(dancer(210, vy + 1050, null, 2, 'kid'));
    var cluster = [[240, 1700], [182, 1790], [298, 1790],
                   [212, 1890], [272, 1890], [240, 1980]];
    for (i = 0; i < cluster.length; i++)
      list.push(dancer(cluster[i][0], vy + cluster[i][1], null, i + 1,
        i === 4 ? 'aunty' : (i === 0 ? 'vip' : 'normal')));
    list.push(obstacle('puddle', 405, vy + 1840, null));
    // First barricade (wide 164px gap centre-right), DJ on the gap line.
    list.push(dancer(270, vy + 2400, null, 3));
    barricadeWall(list, vy + 3050, 320, 164, null); // segments 96,185,452
    list.push(pickup('dj', 320, vy + 3750, null));
    list.push(dancer(240, vy + 4100, null, 4));
    list.push(dancer(330, vy + 4400, null, 5));
    // First choice gate, introduced safely: no hazards within 600px,
    // dancers waiting on both sides so either pick feels good.
    gatePair(list, vy + 5050, 'dancers', 'coins', null);
    list.push(dancer(170, vy + 5550, null, 6));
    list.push(dancer(370, vy + 5550, null, 7));
    // Shield showcase, then the tutorial hands over to the real ramp.
    list.push(pickup('shield', 270, vy + 6000, null));
    list.push(dancer(240, vy + 6400, null, 0));
    list.push(dancer(300, vy + 6400, null, 1, 'uncle'));
    list.sort(function (a, b) { return a.y - b.y; });
    return list;
  };

  BR.tutorialCoach = function (state) {
    if (!state || !state.player) return null;
    if (state.tutorial && (state.tutorial.done || state.tutorial.active === false))
      return null;
    var y = state.player.y, vy = tutorialVenueY();
    if (y < 700) return 'Drag to steer!';
    if (y < 1450) return 'Shabash!';
    if (y < 3350) return 'Dancers join your baraat!';
    if (y < 4700) return 'Puddles scatter dancers — keep going!';
    if (y < vy - 950) return 'Keep the baraat growing!';
    if (y < vy) return 'Deliver everyone to the venue!';
    if (y < vy + 800) return 'Shabash! Banked!';
    if (y < vy + 1250) return 'New street — fresh baraat!';
    if (y < vy + 2200) return 'Tap anywhere — dhol blast gathers dancers!';
    if (y < vy + 2650) return 'Blast pulls dancers in — nice!';
    if (y < vy + 3450) return 'Barricades shed dancers — find the gap!';
    if (y < vy + 4150) return 'DJ truck! Dancers join from further away!';
    if (y < vy + 4850) return 'Choice gate ahead — pick a side!';
    if (y < vy + 5450) return 'Dancers or coins — your call!';
    if (y < vy + 6150) return 'Shield protects your baraat!';
    if (y < vy + 6800) return "You're ready — keep dancing!";
    return null; // past the tutorial zone
  };

  // ---------- chunk patterns ----------
  // Every pattern is built around an explicit safe corridor with dancers
  // marking the golden path, then solver-checked (swept ranges for moving
  // hazards); on the (should-never-happen) validation failure, moving
  // hazards are stripped first, then all obstacles, as repair.
  function dancerArc(list, rng, cx, y, n, spread, dy) {
    for (var i = 0; i < n; i++) {
      var t = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;      // -1..1
      list.push(dancer(cx + t * spread, y + Math.abs(t) * dy + i * 46, rng));
    }
  }
  function dancerLine(list, rng, x0, y, n, dxPer, dyPer) {
    var x = x0;
    for (var i = 0; i < n; i++) {
      list.push(dancer(x, y + i * dyPer, rng));
      x = clamp(x + dxPer, 110, 430);
    }
  }
  function pickupKind(rng, d) {
    var r = rng.next();
    if (r < 0.16) return 'dj';
    if (r < 0.16 + 0.10 + d * 0.08) return 'shield';   // more cover late
    if (r < 0.16 + 0.10 + d * 0.08 + (d > 0.55 ? 0.38 : 0.30)) return 'chai';
    return 'garland';
  }
  // Puddle pair flanking a gap (golden path threaded with dancers).
  function puddlePair(list, rng, y, gapX, gapHalf) {
    list.push(obstacle('puddle', gapX - gapHalf - 58, y, rng));
    list.push(obstacle('puddle', gapX + gapHalf + 58, y, rng));
  }

  var PATTERNS = {
    // Rest / coin-shower beat: no obstacles, dancer shower + pickup,
    // sometimes a free choice gate (decision without danger).
    rest: function (list, rng, y0, ctx) {
      dancerArc(list, rng, CENTRE, y0 + 220, 5, 150, 130);
      dancerArc(list, rng, CENTRE, y0 + 640, 5, 170, 130);
      if (ctx.unlock && rng.chance(0.35)) {
        var gp = rng.pick(GATE_PAIRS);
        gatePair(list, y0 + 560, gp[0], gp[1], rng);
      } else {
        list.push(pickup(pickupKind(rng, ctx.d), CENTRE, y0 + 1010, rng));
      }
    },
    // Dancer arc/line sweep; puddle(s) off the path, second row late.
    arc: function (list, rng, y0, ctx) {
      var d = ctx.d, cx = rng.range(180, 360);
      dancerArc(list, rng, cx, y0 + 240, 5 + Math.round(d * 3), 140, 150);
      dancerLine(list, rng, rng.range(150, 390), y0 + 780, 4, rng.range(-46, 46), 100);
      if (d > 0.18 && rng.chance(0.85))
        list.push(obstacle('puddle', cx < CENTRE ? rng.range(355, 425) : rng.range(115, 185), y0 + 430, rng));
      if (d > 0.55 && rng.chance(0.75))
        list.push(obstacle('puddle', cx < CENTRE ? rng.range(115, 185) : rng.range(355, 425), y0 + 870, rng));
    },
    // S-line of dancers + pickup; puddles pinch the line late.
    line: function (list, rng, y0, ctx) {
      var d = ctx.d, x = rng.range(170, 370), dir = rng.chance(0.5) ? 1 : -1;
      for (var i = 0; i < 7; i++)
        list.push(dancer(x + Math.sin(i * 0.85) * 95 * dir, y0 + 170 + i * 140, rng));
      list.push(pickup(pickupKind(rng, d), x, y0 + 640, rng));
      if (d > 0.22 && rng.chance(0.85))
        list.push(obstacle('puddle', x < CENTRE ? 405 : 135, y0 + 420, rng));
      if (d > 0.6 && rng.chance(0.7))
        list.push(obstacle('puddle', x < CENTRE ? 135 : 405, y0 + 860, rng));
    },
    // Pickup trail (DJ/shield/chai/garland) with escort dancers.
    pickupTrail: function (list, rng, y0, ctx) {
      var d = ctx.d, x = rng.range(160, 380), drift = rng.range(-55, 55);
      var kind = pickupKind(rng, d);
      for (var i = 0; i < 3; i++) {
        list.push(pickup(i === 1 ? kind : 'garland',
          clamp(x + drift * i, 100, 440), y0 + 290 + i * 300, rng));
        list.push(dancer(clamp(x + drift * i + 62, 90, 450), y0 + 290 + i * 300, rng));
        list.push(dancer(clamp(x + drift * i - 62, 90, 450), y0 + 290 + i * 300, rng));
      }
      if (d > 0.3 && rng.chance(0.85))
        list.push(obstacle('puddle', x < CENTRE ? 410 : 130, y0 + 450, rng));
      if (d > 0.65 && rng.chance(0.7))
        list.push(obstacle('puddle', x < CENTRE ? 130 : 410, y0 + 890, rng));
    },
    // Puddle pair, gap narrows with d; second shifted pair late (slalom
    // of puddles). Rows 420/860 = 440px apart.
    puddles: function (list, rng, y0, ctx) {
      var d = ctx.d, gapX = rng.range(175, 365);
      puddlePair(list, rng, y0 + 420, gapX, 98 - d * 34);   // half 98->64
      dancerLine(list, rng, gapX, y0 + 180, 2, 0, 110);
      if (d > 0.45 && rng.chance(0.85)) {
        var g2 = clamp(gapX + rng.range(-150, 150), 165, 375);
        puddlePair(list, rng, y0 + 860, g2, 92 - d * 28);
        dancerLine(list, rng, gapX, y0 + 560, 2, (g2 - gapX) / 3, 120);
        list.push(dancer(g2, y0 + 1030, rng));
      } else {
        list.push(obstacle('puddle', gapX < CENTRE ? 428 : 112, y0 + 860, rng));
        dancerLine(list, rng, gapX, y0 + 590, 3, rng.range(-30, 30), 120);
      }
    },
    // Barricade wall, gap narrows 195->125px; puddle pair chaser late.
    barricade: function (list, rng, y0, ctx) {
      var d = ctx.d, gapX = rng.range(165, 375);
      barricadeWall(list, y0 + 400, gapX, 195 - d * 70, rng);
      dancerLine(list, rng, gapX, y0 + 170, 2, 0, 110);
      if (d > 0.5 && rng.chance(0.85)) {
        var g2 = clamp(gapX + rng.range(-110, 110), 175, 365);
        puddlePair(list, rng, y0 + 850, g2, 90 - d * 26);
        dancerLine(list, rng, gapX, y0 + 540, 2, (g2 - gapX) / 3, 120);
        list.push(dancer(g2, y0 + 1020, rng));
      } else {
        dancerArc(list, rng, gapX, y0 + 760, 4, 90, 70);
        if (rng.chance(0.5))
          list.push(pickup(pickupKind(rng, d), gapX, y0 + 1030, rng));
      }
    },
    // Cow moment: placid cow mid-street, arcs both sides so the line
    // splits around her; offset puddle second row late.
    cow: function (list, rng, y0, ctx) {
      var d = ctx.d, cx = rng.range(205, 335);
      list.push(obstacle('cow', cx, y0 + 440, rng));
      dancerArc(list, rng, 140, y0 + 300, 3, 55, 55);
      dancerArc(list, rng, 400, y0 + 300, 3, 55, 55);
      if (d > 0.45 && rng.chance(0.8))
        list.push(obstacle('puddle', cx < CENTRE ? rng.range(360, 425) : rng.range(115, 180), y0 + 880, rng));
      dancerArc(list, rng, CENTRE, y0 + 900, 4, 130, 70);
      if (rng.chance(0.4))
        list.push(pickup('garland', cx < CENTRE ? 415 : 125, y0 + 440, rng));
    },
    // Cow + barricade combo: cow owns one side, boards the other, the
    // only clean line is the slot between them (dancers mark it).
    cowBarricade: function (list, rng, y0, ctx) {
      var d = ctx.d, cowLeft = rng.chance(0.5);
      var cowX = cowLeft ? rng.range(140, 175) : rng.range(365, 400);
      var gapX = cowLeft ? rng.range(285, 325) : rng.range(215, 255);
      list.push(obstacle('cow', cowX, y0 + 460, rng));
      barricadeWall(list, y0 + 460, gapX, 150 - d * 30, rng);
      dancerLine(list, rng, gapX, y0 + 200, 2, 0, 115);
      dancerArc(list, rng, gapX, y0 + 800, 4, 95, 65);
      if (d > 0.7 && rng.chance(0.7))
        list.push(obstacle('puddle', cowLeft ? 130 : 410, y0 + 900, rng));
    },
    // Two obstacle rows, gaps on opposite sides (d > 0.3). Rows 460px
    // apart: >=1.05s between required inputs even at dhamaka top speed.
    slalom: function (list, rng, y0, ctx) {
      var d = ctx.d, leftFirst = rng.chance(0.5);
      var g1 = leftFirst ? rng.range(155, 215) : rng.range(325, 385);
      var g2 = leftFirst ? rng.range(325, 385) : rng.range(155, 215);
      var gapW = 188 - d * 58;                           // 188 -> 130
      if (rng.chance(0.55)) {
        barricadeWall(list, y0 + 360, g1, gapW, rng);
        barricadeWall(list, y0 + 820, g2, gapW, rng);
      } else {
        puddlePair(list, rng, y0 + 360, g1, 88 - d * 24);
        puddlePair(list, rng, y0 + 820, g2, 88 - d * 24);
      }
      dancerLine(list, rng, g1, y0 + 500, 2, (g2 - g1) / 3, 130);
      list.push(dancer(g2, y0 + 1000, rng));
    },
    // Funnel: wide wall then narrow wall, same corridor — commit early,
    // thread the slot. Second gap 150->112px.
    funnel: function (list, rng, y0, ctx) {
      var d = ctx.d, gapX = rng.range(195, 345);
      barricadeWall(list, y0 + 360, gapX, 235 - d * 40, rng);
      var g2 = clamp(gapX + rng.range(-45, 45), 180, 360);
      barricadeWall(list, y0 + 820, g2, 152 - d * 40, rng);
      dancerLine(list, rng, gapX, y0 + 500, 2, (g2 - gapX) / 3, 125);
      list.push(dancer(g2, y0 + 1000, rng));
      if (rng.chance(0.25))
        list.push(pickup(pickupKind(rng, d), g2, y0 + 1080, rng));
    },
    // Test beat (d > 0.5): wall then puddle pair, gaps aligned-ish so
    // the challenge is density, not a teleport.
    gauntlet: function (list, rng, y0, ctx) {
      var d = ctx.d, gapX = rng.range(185, 355);
      barricadeWall(list, y0 + 370, gapX, 162 - (d - 0.5) * 56, rng); // ->134
      var g2 = clamp(gapX + rng.range(-95, 95), 170, 370);
      puddlePair(list, rng, y0 + 830, g2, 86 - d * 22);
      dancerLine(list, rng, gapX, y0 + 510, 2, (g2 - gapX) / 3, 125);
      list.push(pickup('chai', g2, y0 + 1030, rng));
    },
    // Scooter crossing (street 2+): sweeps one half of the street
    // (baseX±amp covers ~70..280 or 260..470); the other half is the
    // safe line, marked with dancers. Late: wall chaser, gap safe-side.
    scooter: function (list, rng, y0, ctx) {
      var d = ctx.d, left = rng.chance(0.5);
      var baseX = left ? 178 : 362, amp = 102 + d * 14;
      var freq = 1.45 + d * 0.55;
      list.push(mover('scooter', baseX, y0 + 460, amp, freq, rng,
        (left ? 1 : -1) * amp * freq));
      var safeX = left ? 400 : 140;
      dancerLine(list, rng, safeX, y0 + 220, 3, 0, 120);
      dancerArc(list, rng, safeX, y0 + 760, 3, 60, 55);
      if (d > 0.5 && rng.chance(0.8))
        barricadeWall(list, y0 + 900, safeX, 175 - d * 45, rng);
    },
    // Rolling barrel (street 2+): oscillates across one lane; puddle
    // guards the far side late so the dodge has a cost either way.
    barrel: function (list, rng, y0, ctx) {
      var d = ctx.d, left = rng.chance(0.5);
      var baseX = left ? rng.range(185, 225) : rng.range(315, 355);
      list.push(mover('barrel', baseX, y0 + 450, 72 + d * 26,
        1.05 + d * 0.5, rng, 0));
      var safeX = left ? 405 : 135;
      dancerLine(list, rng, safeX, y0 + 230, 3, 0, 115);
      if (d > 0.65 && rng.chance(0.85))
        puddlePair(list, rng, y0 + 890, safeX, 88 - d * 24);
      else if (d > 0.4 && rng.chance(0.85))
        list.push(obstacle('puddle', left ? 150 : 390, y0 + 890, rng));
      dancerArc(list, rng, CENTRE, y0 + 920, 4, 120, 65);
    },
    // Shifting barricade (street 2+): wall whose gap-side segment slides
    // (amp ~45). Swept range still leaves a >=110px clean slot; the
    // validator proves it with the capsule, dancers mark the slot.
    shifter: function (list, rng, y0, ctx) {
      var d = ctx.d, gapX = rng.range(185, 355);
      var gapW = 172 - d * 42;                           // 172 -> 130
      var amp = 38 + d * 14, shiftRight = rng.chance(0.5);
      var y = y0 + 460;
      for (var x = 96; x <= 452; x += 89) {
        if (x + 50 > gapX - gapW / 2 && x - 50 < gapX + gapW / 2) continue;
        list.push(obstacle('barricade', x, y, rng));
      }
      // Shifter sits just outside the gap on one side; its swept inner
      // edge never crosses the gap edge (baseX-amp-50 == gap edge).
      var edge = shiftRight ? gapX + gapW / 2 : gapX - gapW / 2;
      var baseX = shiftRight ? edge + 50 + amp : edge - 50 - amp;
      if (baseX - amp > 80 && baseX + amp < 460)
        list.push(mover('shifter', baseX, y, amp, 0.85 + d * 0.4, rng, 0));
      dancerLine(list, rng, gapX, y0 + 210, 2, 0, 115);
      dancerArc(list, rng, gapX, y0 + 790, 4, 90, 65);
      if (d > 0.6 && rng.chance(0.7))
        list.push(obstacle('puddle', gapX < CENTRE ? 420 : 120, y0 + 900, rng));
    },
    // Choice gate (street 2+): dancers both sides, pickup after. The
    // decision is the challenge; no obstacle row in the same beat.
    gate: function (list, rng, y0, ctx) {
      var gp = rng.pick(GATE_PAIRS);
      dancerArc(list, rng, 160, y0 + 260, 3, 65, 55);
      dancerArc(list, rng, 380, y0 + 260, 3, 65, 55);
      gatePair(list, y0 + 540, gp[0], gp[1], rng);
      dancerArc(list, rng, CENTRE, y0 + 860, 4, 130, 65);
      if (rng.chance(0.5))
        list.push(pickup(pickupKind(rng, ctx.d), CENTRE, y0 + 1060, rng));
    },
    // Gate + obstacle decision (street 2+, d > 0.5): pick a side, then
    // immediately thread a puddle pair whose gap favours one side —
    // greed (dancers/coins) vs the easy line.
    gateObstacle: function (list, rng, y0, ctx) {
      var d = ctx.d, gp = rng.pick(GATE_PAIRS);
      gatePair(list, y0 + 380, gp[0], gp[1], rng);
      var gapX = rng.chance(0.5) ? rng.range(155, 215) : rng.range(325, 385);
      if (rng.chance(0.5)) barricadeWall(list, y0 + 840, gapX, 165 - d * 38, rng);
      else puddlePair(list, rng, y0 + 840, gapX, 90 - d * 26);
      dancerLine(list, rng, gapX, y0 + 560, 2, 0, 120);
      list.push(dancer(gapX, y0 + 1020, rng));
    },
    // Dancer trail through the risk line: safe arc one side, a rich
    // trail (vip/uncle seeded in) threading between two puddles.
    riskTrail: function (list, rng, y0, ctx) {
      var d = ctx.d, safeLeft = rng.chance(0.5);
      var safeX = safeLeft ? 140 : 400, riskX = safeLeft ? 372 : 168;
      var p1 = safeLeft ? 288 : 252, p2 = safeLeft ? 456 : 84;
      list.push(obstacle('puddle', p1, y0 + 500, rng));
      list.push(obstacle('puddle', p2, y0 + 500, rng));
      dancerArc(list, rng, safeX, y0 + 380, 3, 55, 55);
      var rich = rng.chance(0.55) ? 'vip' : 'uncle';
      list.push(dancer(riskX, y0 + 330, rng));
      list.push(dancer(riskX, y0 + 500, rng, null, rich));
      list.push(dancer(riskX, y0 + 670, rng));
      if (d > 0.6 && rng.chance(0.75))
        list.push(obstacle('puddle', safeLeft ? 400 : 140, y0 + 920, rng));
      dancerArc(list, rng, CENTRE, y0 + 950, 3, 110, 55);
    },
    // Crossfire (street 2+, d > 0.65): scooter sweeps one half, then a
    // wall whose gap is on the OTHER half — full-street commitment.
    crossfire: function (list, rng, y0, ctx) {
      var d = ctx.d, left = rng.chance(0.5);
      var baseX = left ? 178 : 362, amp = 104 + d * 12, freq = 1.6 + d * 0.5;
      list.push(mover('scooter', baseX, y0 + 360, amp, freq, rng,
        (left ? 1 : -1) * amp * freq));
      var gapX = left ? rng.range(340, 395) : rng.range(145, 200);
      barricadeWall(list, y0 + 830, gapX, 168 - d * 40, rng);
      dancerLine(list, rng, left ? 405 : 135, y0 + 500, 2,
        (gapX - (left ? 405 : 135)) / 3, 125);
      list.push(dancer(gapX, y0 + 1010, rng));
    }
  };

  function patternWeights(ctx) {
    var d = ctx.d, u = ctx.unlock;
    return [
      ['rest',        Math.max(2.5, 22 - d * 48)],
      ['arc',         15 - d * 11],
      ['line',        12 - d * 9],
      ['pickupTrail', 10 - d * 5],
      ['puddles',     7 + d * 18],
      ['barricade',   6 + d * 18],
      ['cow',         4 + d * 6],
      ['cowBarricade', d > 0.35 ? (d - 0.35) * 30 : 0],
      ['slalom',      d > 0.30 ? (d - 0.30) * 38 : 0],
      ['funnel',      d > 0.40 ? (d - 0.40) * 34 : 0],
      ['gauntlet',    d > 0.50 ? (d - 0.50) * 46 : 0],
      ['scooter',     u ? 3 + d * 14 : 0],
      ['barrel',      u ? 3 + d * 12 : 0],
      ['shifter',     u ? 2 + d * 13 : 0],
      ['gate',        u ? Math.max(5, 11 - d * 6) : (d > 0.5 && !ctx.ease ? 4 : 0)],
      ['gateObstacle', u && d > 0.5 ? (d - 0.5) * 40 : 0],
      ['riskTrail',   d > 0.40 ? (d - 0.40) * 26 : 0],
      ['crossfire',   u && d > 0.65 ? (d - 0.65) * 50 : 0]
    ];
  }
  // V3 city emphasis: patterns featuring the city's obstacle kind
  // get ~2.2x weight. Weights ONLY: gated patterns (weight 0 at this
  // difficulty/street) stay gated, pattern geometry and the fairness
  // validator/fuzz are untouched, rest beats are never boosted away.
  var EMPHASIS_PATTERNS = {
    puddle: ['puddles', 'arc', 'line', 'pickupTrail', 'gauntlet', 'riskTrail'],
    barricade: ['barricade', 'slalom', 'funnel', 'gauntlet', 'cowBarricade'],
    cow: ['cow', 'cowBarricade'],
    scooter: ['scooter', 'crossfire'],
    barrel: ['barrel'],
    shifter: ['shifter']
  };
  function pickPattern(rng, chunkIndex, ctx) {
    if (chunkIndex > 0 && chunkIndex % 9 === 8) return 'rest'; // breather
    var table = patternWeights(ctx), total = 0, i;
    var boost = ctx.emphasis ? EMPHASIS_PATTERNS[ctx.emphasis] : null;
    if (boost) {
      for (i = 0; i < table.length; i++) {
        if (table[i][1] > 0 && boost.indexOf(table[i][0]) >= 0)
          table[i][1] *= 2.2;
      }
    }
    for (i = 0; i < table.length; i++) total += Math.max(0, table[i][1]);
    var roll = rng.next() * total;
    for (i = 0; i < table.length; i++) {
      roll -= Math.max(0, table[i][1]);
      if (roll <= 0) return table[i][0];
    }
    return 'arc';
  }
  // Swept x-interval a hazard can occupy. Movers: baseX±amp. A scooter
  // with vx but no amp crosses the whole street (timing unknowable at
  // spawn), so its swept path is the full clamp width — conservative.
  function sweptInterval(e) {
    if (e.amp) {
      var bx = (e.baseX != null ? e.baseX : e.x);
      return [bx - e.amp, bx + e.amp];
    }
    if (e.kind === 'scooter' && e.vx) return [X_MIN, X_MAX];
    return [e.x, e.x];
  }
  // Distance from point to the hazard's swept capsule axis (horizontal
  // segment at e.y). 0 when x is inside the swept range.
  function sweptDist(e, x, y) {
    var iv = sweptInterval(e);
    var dx = x < iv[0] ? iv[0] - x : (x > iv[1] ? x - iv[1] : 0);
    var dy = y - e.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  BR.makeChunk = function (rngIn, chunkIndex, y0, difficulty) {
    var rng = wrapRng(rngIn);
    y0 = finite(y0, 0);
    chunkIndex = Math.max(0, Math.floor(finite(chunkIndex, 0)));
    var ctx = normCtx(difficulty, y0);
    curD = ctx.d;
    var name = pickPattern(rng, chunkIndex || 0, ctx);
    var list = [];
    PATTERNS[name](list, rng, y0, ctx);
    // DJ truck bass zone (street 3+, ~22% of chunks): parked at a
    // street edge, non-blocking zone that shoves steering (logic).
    // Excluded from the validator/bait checks below, so it can never
    // make a chunk unsolvable.
    if (ctx.street >= 3 && !ctx.ease && rng.chance(0.22)) {
      list.push(obstacle('djtruck', rng.chance(0.5) ? 112 : 428,
        y0 + 600, rng));
    }
    // Anti-snowball thinning: patterns showered ~10 dancers/chunk,
    // so even a no-dodge centre run joined 230+ and banked 175+.
    // Keep all typed dancers (kid/aunty/uncle/vip) and ~25% of
    // normals: the golden path stays marked, the line grows to a
    // hard-won ~20s instead of pinning the cap every leg.
    var keepNormal = (chunkIndex || 0) < 2 ? 0.55 : 0.25; // gentle opening
    list = list.filter(function (e) {
      return e.type !== 'dancer' || e.kind !== 'normal' || rng.chance(keepNormal);
    });
    // Fairness: never bait a dancer/pickup inside a hazard's swept zone.
    var obs = list.filter(function (e) {
      return e.type === 'obstacle' && e.kind !== 'djtruck';
    });
    list = list.filter(function (e) {
      if (e.type !== 'dancer' && e.type !== 'pickup') return true;
      for (var i = 0; i < obs.length; i++)
        if (sweptDist(obs[i], e.x, e.y) < hitRadius(obs[i]) + 40) return false;
      return true;
    });
    // Solver check + repair: guaranteed survivable, by construction AND
    // proof. Strip moving hazards first, then all obstacles; gates,
    // dancers and pickups are non-blocking and always survive repair.
    if (!BR.validateChunk(list, y0, CHUNK_H)) {
      list = list.filter(function (e) {
        return !(e.type === 'obstacle' && (e.amp || e.vx));
      });
      if (!BR.validateChunk(list, y0, CHUNK_H))
        list = list.filter(function (e) {
          return e.type !== 'obstacle' || e.kind === 'djtruck';
        });
    }
    list.sort(function (a, b) { return a.y - b.y; });
    return { entities: list, height: CHUNK_H, pattern: name };
  };

  // ---------- validator: discretised reachability (DP over grid) ----------
  // x step 15px across player clamp, y step 30px; obstacle hitboxes
  // inflated by head radius; lateral move <=30px per 30px forward (45°,
  // comfortably inside drag-steer capability). Moving hazards block
  // their whole swept capsule (baseX±amp; vx-only scooter = full-width
  // crossing), so "validated" means survivable at ANY mover phase.
  // Gates/dancers/pickups/venues are non-blocking. Conservative:
  // barricade segments validate as circles, stricter than their visual.
  var HIT_FLOOR = { cow: 50, barricade: 38, shifter: 38, scooter: 30,
    barrel: 28, puddle: 27 };
  function hitRadius(e) {
    var r = HIT_FLOOR[e.kind] || (e.r || 40) * 0.82;
    if (BR.entityHitbox) {
      try {
        var hb = BR.entityHitbox(e);
        if (hb && hb.r) r = Math.max(r, hb.r); // never under-estimate
      } catch (err) { /* floor stands */ }
    }
    return r;
  }
  BR.validateChunk = function (entities, y0, height) {
    // Garbage in must never certify fairness: non-array input, a
    // non-finite origin, or an obstacle with non-finite coords all
    // fail validation (makeChunk's repair then strips obstacles).
    if (!Array.isArray(entities)) return false;
    y0 = finite(y0, NaN);
    if (!isFinite(y0)) return false;
    var obs = entities.filter(function (e) {
      // djtruck is a non-blocking bass zone, never a wall.
      return e && typeof e === 'object' && e.type === 'obstacle' &&
        e.kind !== 'djtruck' && !e.taken;
    });
    for (var oi = 0; oi < obs.length; oi++) {
      var oe = obs[oi];
      if (!isFinite(finite(oe.x, NaN)) || !isFinite(finite(oe.y, NaN)) ||
          (oe.amp != null && !isFinite(finite(oe.amp, NaN))) ||
          (oe.baseX != null && !isFinite(finite(oe.baseX, NaN)))) {
        return false;
      }
    }
    if (!obs.length) return true;
    var h = finite(height, 0) > 0 ? height : CHUNK_H;
    var cols = [], x;
    for (x = X_MIN; x <= X_MAX; x += 15) cols.push(x);
    var reach = cols.map(function () { return true; });
    for (var y = y0; y <= y0 + h; y += 30) {
      var next = cols.map(function (cx, ci) {
        for (var i = 0; i < obs.length; i++) {
          if (sweptDist(obs[i], cx, y) < hitRadius(obs[i]) + HEAD_R)
            return false;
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
  // 9000px cycle (~30s): teach -> settle -> REST -> test, so a short rest
  // beat always precedes the test/speed-up band. Base grows faster than
  // v1 (0.20 + y/52000, cap 0.92 vs v1 0.12 + y/75000 cap 0.85); the
  // opening stretch stays capped gentle. Optional state applies the
  // profile density, per-street step and easeT easing on top.
  BR.spawnDifficulty = function (y, state) {
    y = Math.max(0, finite(y, 0)); // contract: always returns 0..1
    var base = Math.min(0.92, 0.20 + y / 52000);
    var phase = ((y % 9000) + 9000) % 9000 / 9000;
    var d;
    if (phase < 0.30) d = base * 0.60;            // teach
    else if (phase < 0.55) d = base * 0.85;       // settle
    else if (phase < 0.70) d = 0.06;              // rest / coin shower
    else d = Math.min(1, base * 1.18 + 0.12);     // test
    if (y < 6000) d = Math.min(d, 0.12 + (y / 6000) * 0.22);
    if (state && state.player) {
      var ctx = normCtx(stateCtx(state, y), y);
      // stateCtx already folded spawnDifficulty(y); recompute cleanly:
      d = clamp(d * profileDensity(state.difficulty || 'baraat') +
        Math.max(0, ctx.street - 1) * 0.04, 0, 1);
      if ((state.easeT || 0) > 0) d *= 0.5;
    }
    return clamp(d, 0, 1);
  };

  // ---------- spawnAhead ----------
  BR.spawnAhead = function (state) {
    if (!state || !state.player) return;
    // A non-finite player y used to make the prune cutoff NaN and
    // wipe every entity; bail out and leave the world untouched.
    if (!isFinite(finite(state.player.y, NaN))) return;
    var rng = wrapRng(state.rng);
    if (!Array.isArray(state.entities)) state.entities = [];
    if (!isFinite(finite(state.nextId, NaN))) {
      state.nextId = 1;
      state.entities.forEach(function (e) {
        if (e && isFinite(finite(e.id, NaN)) && e.id >= state.nextId) {
          state.nextId = Math.floor(e.id) + 1;
        }
      });
    }
    if (!isFinite(finite(state.chunkIndex, NaN))) state.chunkIndex = 0;
    // NaN cursors used to stick forever: no chunks, no venues, ever.
    if (!isFinite(finite(state.spawnY, NaN))) {
      state.spawnY = state.player.y;
    }
    if (state.nextVenueY != null &&
        !isFinite(finite(state.nextVenueY, NaN))) {
      state.nextVenueY = null; // rescheduled below / by tutorial seed
    }
    var gap = venueGapRange();
    function rollGap() {
      // Legs stretch slightly on later streets (longer baraat, bigger
      // bank) — capped +18% so mood economy still closes.
      var street = state.street ||
        (1 + ((state.player && state.player.venues) || 0));
      var stretch = 1 + Math.min(0.18, Math.max(0, street - 1) * 0.03);
      return Math.round(rng.range(gap[0], gap[1]) * stretch);
    }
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
      var ctx = stateCtx(state, y0);
      if (state._spawnRestNext) {
        ctx.difficulty = Math.min(ctx.difficulty, 0.12);
        state._spawnRestNext = false;
      }
      var chunk = BR.makeChunk(state.rng, state.chunkIndex, y0, ctx);
      state.chunkIndex++;
      var ents = chunk.entities;

      // Venue gate inside this chunk: clear hazards/gates near the gate
      // so the pour-in is a pure reward beat, then schedule the next
      // venue and force a rest chunk after it (fresh street/baraat).
      if (state.nextVenueY >= y0 && state.nextVenueY < y0 + chunk.height) {
        var vy = state.nextVenueY;
        ents = ents.filter(function (e) {
          if (Math.abs(e.y - vy) < 130) return false;
          if ((e.type === 'obstacle' || e.type === 'gate') &&
              Math.abs(e.y - vy) < 340) return false;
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

    // Prune behind the TAIL, not the head: a full 30-line stretches
    // ~1020px behind the player, so the old head-400 cutoff deleted
    // hazards before the tail reached them (tail was immune). Keep
    // max(400, line*spacing+200) behind; ahead fill is capped at
    // player.y+1500, so entity count stays bounded (~one screen of
    // chunks either way) while follower collisions can actually fire.
    var spacing = finite(cfg().DANCER_SPACING, 0) > 0
      ? cfg().DANCER_SPACING : 34;
    var lineLen = Array.isArray(state.line) ? state.line.length : 0;
    var cutoff = state.player.y - Math.max(400, lineLen * spacing + 200);
    state.entities = state.entities.filter(function (e) {
      return e && typeof e === 'object' && !e.taken && e.y >= cutoff;
    });
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = BR;
})();
