// Baraat Run — particles.js (v2 juice)
// Pooled screen-space particles, zero steady-state allocation: the
// pool is preallocated, burst() reuses slots ring-fashion (oldest
// Reduced motion: far fewer, slower particles, no firework flash,
// blast becomes a slow soft ring (no fast shockwave), rain thins out.
globalThis.BR = globalThis.BR || {};
(function (BR) {
  'use strict';

  var CAP = 220;
  // Device tiers (Phase 7 perf): pool storage is always CAP slots, but
  // the effective cap + burst size scale down on weak hardware.
  // Auto-detect only in a real browser — Node/tests default to high.
  var TIERS = {
    low:  { cap: 120, burst: 0.55 },
    mid:  { cap: 170, burst: 0.8 },
    high: { cap: CAP, burst: 1 }
  };
  function detectTier() {
    try {
      if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'high';
      var cores = navigator.hardwareConcurrency || 8;
      var mem = navigator.deviceMemory || 8; // GB, Chrome/Android only
      if (mem <= 2 || cores <= 4) return 'low';
      if (mem <= 4 || cores <= 6) return 'mid';
      return 'high';
    } catch (e) { return 'high'; }
  }
  // Logical playfield (render W/H); draw culls outside it + margin.
  var VIEW_W = 540, VIEW_H = 960;

  var FALLBACK = {
    marigold: '#FFB627', chilli: '#E4572E', cream: '#FFF3D6',
    teal: '#0E7C7B', indigo: '#1D3557', pink: '#EF476F'
  };
  function col(name) {
    var c = BR.CONFIG && BR.CONFIG.COLORS;
    return (c && c[name]) || FALLBACK[name];
  }

  // shape: 0 dot, 1 petal, 2 confetti rect, 3 coin, 4 heart,
  // opacity multiplier), spreadX/yOff (spawn box, for rain),
  // rain (spawn above, fall down), parts (composite burst).
  var KINDS = {
    petal:    { n: 14, sp: [40, 190],  life: [0.7, 1.3],  size: [4, 8],   grav: 260, drag: 1.6, up: -150, shape: 1,
                colors: ['marigold', 'pink', 'cream', 'marigold'] },
    firework: { n: 30, sp: [120, 340], life: [0.6, 1.15], size: [2.5, 5], grav: 300, drag: 1.1, up: 0,    shape: 0,
                colors: ['marigold', 'teal', 'pink', 'cream'] },
    coin:     { n: 11, sp: [30, 150],  life: [0.55, 0.95], size: [4, 7],  grav: 520, drag: 0.6, up: -260, shape: 3,
                colors: ['marigold', 'marigold', 'cream'] },
    splash:   { n: 13, sp: [60, 230],  life: [0.4, 0.8],  size: [3, 6],   grav: 640, drag: 0.8, up: -190, shape: 5,
                colors: ['teal', 'teal', 'cream', 'chilli'] },
    confetti: { n: 26, sp: [60, 260],  life: [0.9, 1.6],  size: [4, 7],   grav: 340, drag: 1.9, up: -300, shape: 2,
                colors: ['marigold', 'teal', 'pink', 'cream'] },
    heart:    { n: 8,  sp: [15, 70],   life: [0.9, 1.5],  size: [5, 9],   grav: -70, drag: 1.4, up: -90,  shape: 4,
                colors: ['pink', 'pink', 'marigold'] },

    ring:     { n: 1,  sp: [0, 0],     life: [0.45, 0.55], size: [10, 14], grav: 0,  drag: 0,   up: 0,    shape: 6,
                grow: [260, 340], alpha: 0.9, colors: ['marigold', 'cream'] },
    dust:     { n: 10, sp: [20, 90],   life: [0.5, 1.0],  size: [6, 13],  grav: -26, drag: 2.2, up: -36,  shape: 7,
                grow: [14, 30], alpha: 0.20, colors: ['cream', 'cream', 'marigold'] },
    spark:    { n: 14, sp: [220, 460], life: [0.22, 0.45], size: [2, 3.5], grav: 520, drag: 1.4, up: -60, shape: 8,
                alpha: 1, colors: ['marigold', 'cream', 'marigold', 'pink'] },
    // Confetti rain for venue bank: spawns in a wide band above the
    confettiRain: { n: 38, sp: [10, 60], life: [1.6, 2.6], size: [4, 7], grav: 90, drag: 1.1, up: 0, shape: 2,
                rain: true, spreadX: 270, yOff: [-190, -30], alpha: 1,
                colors: ['marigold', 'teal', 'pink', 'cream'] },
    // Festival kinds (V3): monsoon rain streaks, holi powder puffs,
    // diwali diya glow motes. Hex colours bypass the CONFIG name map.
    rain:     { n: 26, sp: [0, 0],     life: [0.5, 0.9],  size: [2, 3.5], grav: 0,   drag: 0,   up: 0,    shape: 9,
                rain: true, spreadX: 270, yOff: [-160, -10], fall: [620, 860], alpha: 0.55,
                colors: ['#BFE7F7', '#BFE7F7', '#7FE3D4'] },
    powder:   { n: 22, sp: [30, 150],  life: [0.8, 1.6],  size: [5, 11],  grav: 60,  drag: 2.4, up: -70,  shape: 7,
                grow: [10, 26], alpha: 0.4,
                colors: ['#EF476F', '#0E7C7B', '#FFB627', '#7B2CBF', '#4CC9F0'] },
    diyaGlow: { n: 12, sp: [8, 42],    life: [1.1, 2.0],  size: [3, 6],   grav: -46, drag: 1.2, up: -64,  shape: 10,
                alpha: 0.85, colors: ['#FFB627', '#FFE9A8', '#F2762E'] },
    blast:    { parts: [
                  { kind: 'ring', n: 1, growScale: 1.9, sizeScale: 1.4 },  // shockwave
                  { kind: 'ring', n: 1, growScale: 1.0, sizeScale: 0.8 },  // inner ring
                  { kind: 'spark', n: 18 },
                  { kind: 'dust', n: 10 }
                ] }
  };

  BR.PARTICLE_KINDS = Object.keys(KINDS);
  BR.PARTICLE_CAP = CAP;

  function rand(a, b) { return a + Math.random() * (b - a); }

  BR.PARTICLE_TIERS = TIERS;

  // opts: { tier: 'low'|'mid'|'high', cap: n } — both optional.
  BR.createParticles = function (reducedMotion, opts) {
    var items = new Array(CAP);
    for (var i = 0; i < CAP; i++) {
      items[i] = {
        active: false, x: 0, y: 0, vx: 0, vy: 0,
        life: 0, maxLife: 1, size: 4, rot: 0, vr: 0,
        color: '#FFF3D6', shape: 0, grav: 0, drag: 0, phase: 0,
        grow: 0, alpha: 1
      };
    }
    var tier = (opts && TIERS[opts.tier]) ? opts.tier : detectTier();
    var cap = TIERS[tier].cap;
    if (opts && typeof opts.cap === 'number' && isFinite(opts.cap)) {
      cap = Math.max(1, Math.min(CAP, Math.floor(opts.cap)));
    }
    return { items: items, cap: cap, cursor: 0, reduced: !!reducedMotion,
             alive: 0, tier: tier, burstScale: TIERS[tier].burst, quality: 1,
             drawStats: { drawn: 0, culled: 0, batches: 0 },
             colorScratch: new Int8Array(CAP) };
  };

  // Runtime budget knob for main's adaptive loop: pass a tier name to
  // rescale cap+burst size, or a quality number 0..1 (burst size only,
  // 0.3x..1x; rings always spawn). Shrinking cap retires high slots.
  BR.setParticleBudget = function (pool, budget) {
    if (!pool || !pool.items) return pool;
    if (typeof budget === 'number' && isFinite(budget)) {
      pool.quality = Math.max(0, Math.min(1, budget));
      return pool;
    }
    var t = TIERS[budget];
    if (!t) return pool;
    pool.tier = budget;
    pool.burstScale = t.burst;
    if (t.cap < pool.cap) {
      for (var i = t.cap; i < pool.cap; i++) {
        if (pool.items[i].active) { pool.items[i].active = false; pool.alive--; }
      }
      pool.cursor %= t.cap;
    }
    pool.cap = t.cap;
    return pool;
  };

  function spawnOne(pool, sx, sy, kind, spec, part, colorIdx) {
    var reduced = !!pool.reduced;
    var p = pool.items[pool.cursor];
    pool.cursor = (pool.cursor + 1) % pool.cap;
    if (!p.active) pool.alive++;

    var speedScale = reduced ? 0.5 : 1;
    var sizeScale = (part && part.sizeScale) || 1;
    var growScale = (part && part.growScale) || 1;
    if (reduced && spec.shape === 6) growScale *= 0.45; // no fast shockwave

    p.active = true;
    p.shape = spec.shape;
    p.grav = spec.grav;
    p.drag = spec.drag;
    p.alpha = spec.alpha == null ? 1 : spec.alpha;
    p.grow = spec.grow ? rand(spec.grow[0], spec.grow[1]) * growScale : 0;
    p.maxLife = rand(spec.life[0], spec.life[1]) * (reduced && spec.shape === 6 ? 1.3 : 1);
    p.life = p.maxLife;
    p.size = rand(spec.size[0], spec.size[1]) * sizeScale * (reduced ? 0.85 : 1);
    p.rot = Math.random() * Math.PI * 2;
    p.vr = rand(-7, 7) * (reduced ? 0.4 : 1);
    p.phase = Math.random() * Math.PI * 2;

    if (spec.rain) {
      p.x = sx + rand(-spec.spreadX, spec.spreadX);
      p.y = sy + rand(spec.yOff[0], spec.yOff[1]);
      p.vx = rand(-36, 36) * speedScale;
      p.vy = (spec.fall ? rand(spec.fall[0], spec.fall[1]) : rand(90, 190)) * (reduced ? 0.6 : 1);
    } else if (spec.shape === 6) {
      // Ring: fixed centre, expansion handled by grow in update.
      p.x = sx; p.y = sy; p.vx = 0; p.vy = 0;
    } else {
      var ang = Math.random() * Math.PI * 2;
      var sp = rand(spec.sp[0], spec.sp[1]) * speedScale;
      p.x = sx + rand(-4, 4);
      p.y = sy + rand(-4, 4);
      p.vx = Math.cos(ang) * sp;
      p.vy = Math.sin(ang) * sp * 0.8 + spec.up * speedScale * rand(0.6, 1.1);
      if (spec.shape === 7) p.y = sy + rand(0, 10); // dust hugs the ground
    }

    var ci = colorIdx == null ? (Math.random() * spec.colors.length) | 0 : colorIdx;
    var cname = spec.colors[ci];
    // Reduced-motion fireworks: no bright cream flash core.
    if (reduced && kind === 'firework' && cname === 'cream') cname = 'teal';
    p.color = (cname && cname[0] === '#') ? cname : col(cname);
  }

  function burstKind(pool, sx, sy, kind, part) {
    var spec = KINDS[kind] || KINDS.petal;
    if (spec.parts) {
      for (var j = 0; j < spec.parts.length; j++) {
        burstKind(pool, sx, sy, spec.parts[j].kind, spec.parts[j]);
      }
      return;
    }
    var n = (part && part.n) || spec.n;
    if (pool.reduced) {
      if (kind === 'firework') n = 6;
      else if (kind === 'ring') n = 1;
      else if (kind === 'confettiRain') n = 9;
      else n = Math.max(2, Math.round(n * 0.3));
    }
    // Device tier + adaptive quality thin bursts (never the ring:
    // it is the blast's readable shockwave, n stays 1).
    if (kind !== 'ring') {
      var scale = (pool.burstScale == null ? 1 : pool.burstScale) *
                  (0.3 + 0.7 * (pool.quality == null ? 1 : pool.quality));
      if (scale < 1) n = Math.max(2, Math.round(n * scale));
    }
    // Colour-blocked spawn for batchable shapes: same random colour
    // distribution, but contiguous slots share a colour so draw-time
    // run batching collapses to ~one path per colour.
    var batchable = spec.shape === 0 || spec.shape === 1 || spec.shape === 5 ||
                    spec.shape === 7 || spec.shape === 8 || spec.shape === 9;
    if (batchable && spec.colors.length > 1 && n > 4 && pool.colorScratch) {
      var scratch = pool.colorScratch, nc = spec.colors.length, i2, c2;
      var counts = [0, 0, 0, 0, 0, 0, 0, 0];
      for (i2 = 0; i2 < n; i2++) {
        c2 = (Math.random() * nc) | 0;
        scratch[i2] = c2; counts[c2]++;
      }
      var at = 0;
      for (c2 = 0; c2 < nc; c2++) {
        for (i2 = 0; i2 < counts[c2]; i2++) {
          spawnOne(pool, sx, sy, kind, spec, part, c2);
          at++;
        }
      }
      return;
    }
    for (var i = 0; i < n; i++) spawnOne(pool, sx, sy, kind, spec, part);
  }

  BR.burst = function (pool, sx, sy, kind) {
    if (!pool || !pool.items) return;
    burstKind(pool, sx || 0, sy || 0, kind, null);
  };

  // scrollY = world scroll velocity (px/s, screen-down) from main:
  // particles are born at world points, so they inherit it and stay
  // Reduced motion already thins/slows spawns; scroll itself is
  // world-consistent (less relative motion), so it applies in full.
  BR.updateParticles = function (pool, dt, scrollY) {
    if (!pool || !pool.items || !(dt > 0) || !pool.alive) return;
    if (dt > 0.05) dt = 0.05;
    var scroll = (typeof scrollY === 'number' && isFinite(scrollY)) ? scrollY * dt : 0;
    var items = pool.items;
    for (var i = 0; i < pool.cap; i++) {
      var p = items[i];
      if (!p.active) continue;
      p.life -= dt;
      // Retire far-offscreen particles early (scrolled past the bottom
      // or flung out sideways): frees slots, skips their draw entirely.
      // Margins stay clear of rain spawns (yOff >= -190 from burst y).
      if (p.life <= 0 || p.y > VIEW_H + 110 || p.y < -340 ||
          p.x < -230 || p.x > VIEW_W + 230) {
        p.active = false; pool.alive--; continue;
      }
      p.y += scroll; // inherit world scroll (rings too: centre is a world point)
      if (p.shape === 6) { // ring expands around its scrolling centre
        p.size += p.grow * dt;
        continue;
      }
      var d = 1 - p.drag * dt;
      if (d < 0) d = 0;
      p.vx *= d;
      p.vy = p.vy * d + p.grav * dt;
      if (p.shape === 1 || p.shape === 2 || p.shape === 4 || p.shape === 10) {
        p.phase += dt * 9;
        p.x += Math.sin(p.phase) * (p.shape === 10 ? 16 : 34) * dt;
      }
      if (p.shape === 7) p.size += p.grow * dt; // dust puff expands
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
  };

  // Draw (Phase 7 perf): same-shape/same-colour runs from one burst sit
  // in contiguous pool slots, so batching contiguous runs into a single
  // path preserves paint order exactly while collapsing beginPath/fill
  // and style sets. Effective alpha is quantised to 1/16 steps for the
  // batch key (<=3% opacity error, invisible in motion). Offscreen
  // particles are culled; style sets are cached within the call.
  BR.drawParticles = function (ctx, pool) {
    if (!ctx || !pool || !pool.items || !pool.alive) return;
    var items = pool.items;
    var stats = pool.drawStats || (pool.drawStats = { drawn: 0, culled: 0, batches: 0 });
    stats.drawn = 0; stats.culled = 0; stats.batches = 0;
    var lastAlpha = -1, lastFill = null, lastStroke = null;
    var lastLineWidth = -1, lastLineCap = null;
    // Pending batch: shape 0/5/7 circle-fill, 1 petal-ellipse-fill,
    // 8/9 stroke streaks. -1 = none open.
    var bShape = -1, bColor = null, bAlpha = -1, bWidth = -1;

    function setAlpha(a) {
      if (a !== lastAlpha) { ctx.globalAlpha = a; lastAlpha = a; }
    }
    function setFill(c) {
      if (c !== lastFill) { ctx.fillStyle = c; lastFill = c; }
    }
    function setStroke(c, w) {
      if (c !== lastStroke) { ctx.strokeStyle = c; lastStroke = c; }
      if (w !== lastLineWidth) { ctx.lineWidth = w; lastLineWidth = w; }
    }
    function flush() {
      if (bShape < 0) return;
      if (bShape === 8 || bShape === 9) ctx.stroke(); else ctx.fill();
      stats.batches++;
      bShape = -1; bColor = null; bAlpha = -1; bWidth = -1;
    }
    function openBatch(shape, color, alpha, width) {
      flush();
      bShape = shape; bColor = color; bAlpha = alpha; bWidth = width;
      setAlpha(alpha);
      if (shape === 8 || shape === 9) {
        setStroke(color, width);
        if (shape === 9 && lastLineCap !== 'round') {
          ctx.lineCap = 'round'; lastLineCap = 'round';
        }
      } else setFill(color);
      ctx.beginPath();
    }

    for (var i = 0; i < pool.cap; i++) {
      var p = items[i];
      if (!p.active) continue;
      var s = p.size;
      // Cull: ring radius is its size; everything else fits in 48px.
      var m = p.shape === 6 ? s + 8 : 48;
      if (p.x < -m || p.x > VIEW_W + m || p.y < -m || p.y > VIEW_H + m) {
        stats.culled++; continue;
      }
      stats.drawn++;
      var t = p.life / p.maxLife;
      var fade = t < 0.6 ? t / 0.6 : 1;
      var alpha = Math.round(fade * p.alpha * 16) / 16;
      var shape = p.shape;

      if (shape === 0 || shape === 5 || shape === 7 || shape === 1) {
        if (shape === 1 && typeof ctx.ellipse !== 'function') {
          flush();
          setAlpha(alpha); setFill(p.color);
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
          ctx.beginPath(); ctx.arc(0, 0, s * 0.8, 0, Math.PI * 2);
          ctx.fill(); ctx.restore();
          continue;
        }
        if (bShape !== shape || bColor !== p.color || bAlpha !== alpha) {
          openBatch(shape, p.color, alpha, -1);
        }
        if (shape === 1) ctx.ellipse(p.x, p.y, s, s * 0.55, p.rot, 0, Math.PI * 2);
        else if (shape === 7) ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
        else ctx.arc(p.x, p.y, s * (0.5 + 0.5 * t), 0, Math.PI * 2);
        continue;
      }
      if (shape === 8 || shape === 9) {
        var w = Math.max(1, shape === 8 ? s * t : s * 0.7);
        var wq = Math.round(w * 2) / 2; // width bucket for batching
        if (bShape !== shape || bColor !== p.color || bAlpha !== alpha || bWidth !== wq) {
          openBatch(shape, p.color, alpha, wq);
        }
        if (shape === 8) {
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        } else {
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.02, p.y - p.vy * 0.028);
        }
        continue;
      }

      flush();
      if (shape === 6) { // ring / shockwave
        setAlpha(Math.round(t * p.alpha * 16) / 16);
        setStroke(p.color, Math.max(1, 6 * t));
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
        ctx.stroke();
      } else if (shape === 10) { // diya glow mote: halo + warm core
        setFill(p.color);
        setAlpha(Math.round(fade * p.alpha * 0.35 * 16) / 16);
        ctx.beginPath();
        ctx.arc(p.x, p.y, s * 2.3, 0, Math.PI * 2);
        ctx.fill();
        setAlpha(alpha);
        ctx.beginPath();
        ctx.arc(p.x, p.y, s * (0.6 + 0.4 * t), 0, Math.PI * 2);
        ctx.fill();
      } else if (shape === 3) { // coin: disc + darker inner ring
        setAlpha(alpha); setFill(p.color);
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
        ctx.fill();
        setStroke('rgba(146,90,0,0.55)', 1.5);
        ctx.beginPath();
        ctx.arc(p.x, p.y, s * 0.62, 0, Math.PI * 2);
        ctx.stroke();
      } else if (shape === 2) { // confetti rect, flips via cos(rot)
        setAlpha(alpha); setFill(p.color);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        var cw = s * 1.5, ch = s * 0.7 * Math.abs(Math.cos(p.rot * 1.7)) + 1;
        ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
        ctx.restore();
      } else { // heart: bezier points rotated by hand (no save/restore)
        setAlpha(alpha); setFill(p.color);
        var hr = Math.sin(p.phase) * 0.25;
        var hc = Math.cos(hr), hs = Math.sin(hr);
        // local point (lx,ly) -> screen; inlined for the 7 control pts
        ctx.beginPath();
        ctx.moveTo(p.x - hs * s * 0.9, p.y + hc * s * 0.9);
        ctx.bezierCurveTo(
          p.x + hc * -s * 1.3 - hs * -s * 0.1, p.y + hs * -s * 1.3 + hc * -s * 0.1,
          p.x + hc * -s * 0.6 - hs * -s * 1.1, p.y + hs * -s * 0.6 + hc * -s * 1.1,
          p.x - hs * -s * 0.35, p.y + hc * -s * 0.35);
        ctx.bezierCurveTo(
          p.x + hc * s * 0.6 - hs * -s * 1.1, p.y + hs * s * 0.6 + hc * -s * 1.1,
          p.x + hc * s * 1.3 - hs * -s * 0.1, p.y + hs * s * 1.3 + hc * -s * 0.1,
          p.x - hs * s * 0.9, p.y + hc * s * 0.9);
        ctx.fill();
      }
    }
    flush();
    ctx.globalAlpha = 1;
  };
})(globalThis.BR);

if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
