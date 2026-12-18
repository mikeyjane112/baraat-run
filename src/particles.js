// Baraat Run — particles.js (v2 juice)
// Pooled screen-space particles, zero steady-state allocation: the
// pool is preallocated, burst() reuses slots ring-fashion (oldest
// Reduced motion: far fewer, slower particles, no firework flash,
// blast becomes a slow soft ring (no fast shockwave), rain thins out.
globalThis.BR = globalThis.BR || {};
(function (BR) {
  'use strict';

  var CAP = 220;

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
                colors: ['#BFE7F7', '#DFF3FA', '#7FB6C9'] },
    powder:   { n: 22, sp: [30, 150],  life: [0.8, 1.6],  size: [5, 11],  grav: 60,  drag: 2.4, up: -70,  shape: 7,
                grow: [10, 26], alpha: 0.4,
                colors: ['#EF476F', '#0E7C7B', '#FFB627', '#7C4DBD', '#4CC9F0'] },
    diyaGlow: { n: 12, sp: [8, 42],    life: [1.1, 2.0],  size: [3, 6],   grav: -46, drag: 1.2, up: -64,  shape: 10,
                alpha: 0.85, colors: ['#FFC94D', '#FFE9A8', '#F2762E'] },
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

  BR.createParticles = function (reducedMotion) {
    var items = new Array(CAP);
    for (var i = 0; i < CAP; i++) {
      items[i] = {
        active: false, x: 0, y: 0, vx: 0, vy: 0,
        life: 0, maxLife: 1, size: 4, rot: 0, vr: 0,
        color: '#FFF3D6', shape: 0, grav: 0, drag: 0, phase: 0,
        grow: 0, alpha: 1
      };
    }
    return { items: items, cap: CAP, cursor: 0, reduced: !!reducedMotion, alive: 0 };
  };

  function spawnOne(pool, sx, sy, kind, spec, part) {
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

    var ci = (Math.random() * spec.colors.length) | 0;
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
    if (!pool || !pool.items || !(dt > 0)) return;
    if (dt > 0.05) dt = 0.05;
    var scroll = (typeof scrollY === 'number' && isFinite(scrollY)) ? scrollY * dt : 0;
    var items = pool.items;
    for (var i = 0; i < pool.cap; i++) {
      var p = items[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; pool.alive--; continue; }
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

  BR.drawParticles = function (ctx, pool) {
    if (!ctx || !pool || !pool.items) return;
    var items = pool.items;
    for (var i = 0; i < pool.cap; i++) {
      var p = items[i];
      if (!p.active) continue;
      var t = p.life / p.maxLife;
      var fade = t < 0.6 ? t / 0.6 : 1;
      ctx.globalAlpha = fade * p.alpha;
      var s = p.size;

      if (p.shape === 6) { // ring / shockwave
        ctx.globalAlpha = t * p.alpha;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, 6 * t);
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === 8) { // spark streak along velocity
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, s * t);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
      } else if (p.shape === 9) { // rain streak along fall velocity
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, s * 0.7);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.02, p.y - p.vy * 0.028);
        ctx.stroke();
      } else if (p.shape === 10) { // diya glow mote: halo + warm core
        ctx.save();
        ctx.globalAlpha = fade * p.alpha * 0.35;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s * 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s * (0.6 + 0.4 * t), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 7) { // dust / powder puff
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 0 || p.shape === 5) {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s * (0.5 + 0.5 * t), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 3) { // coin: disc + darker inner ring
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(146,90,0,0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s * 0.62, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === 1) { // petal
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.beginPath();
        if (typeof ctx.ellipse === 'function') ctx.ellipse(0, 0, s, s * 0.55, 0, 0, Math.PI * 2);
        else ctx.arc(0, 0, s * 0.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.shape === 2) { // confetti rect, flips via cos(rot)
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        var w = s * 1.5, h = s * 0.7 * Math.abs(Math.cos(p.rot * 1.7)) + 1;
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.restore();
      } else { // heart
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.sin(p.phase) * 0.25);
        ctx.beginPath();
        ctx.moveTo(0, s * 0.9);
        ctx.bezierCurveTo(-s * 1.3, -s * 0.1, -s * 0.6, -s * 1.1, 0, -s * 0.35);
        ctx.bezierCurveTo(s * 0.6, -s * 1.1, s * 1.3, -s * 0.1, 0, s * 0.9);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  };
})(globalThis.BR);

if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
