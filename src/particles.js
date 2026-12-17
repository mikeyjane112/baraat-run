// Baraat Run — particles.js
// Pooled screen-space particles (cap 140, zero steady-state allocation).
// Bazaar Pop colours; chilli is reserved for the splash/hazard burst only.
// Reduced motion: far fewer, slower particles and no firework flash.
globalThis.BR = globalThis.BR || {};
(function (BR) {
  'use strict';

  var CAP = 140;

  // Bazaar Pop defaults; overridden by BR.CONFIG.COLORS when config.js ran first.
  var FALLBACK = {
    marigold: '#FFB627', chilli: '#E4572E', cream: '#FFF3D6',
    teal: '#0E7C7B', indigo: '#1D3557', pink: '#EF476F'
  };
  function col(name) {
    var c = BR.CONFIG && BR.CONFIG.COLORS;
    return (c && c[name]) || FALLBACK[name];
  }

  // shape: 0 dot, 1 petal (ellipse), 2 confetti rect, 3 coin, 4 heart, 5 droplet
  var KINDS = {
    petal:    { n: 14, sp: [40, 190],  life: [0.7, 1.3], size: [4, 8],   grav: 260, drag: 1.6, up: -150, shape: 1,
                colors: ['marigold', 'pink', 'cream', 'marigold'] },
    firework: { n: 30, sp: [120, 340], life: [0.6, 1.15], size: [2.5, 5], grav: 300, drag: 1.1, up: 0,   shape: 0,
                colors: ['marigold', 'teal', 'pink', 'cream'] },
    coin:     { n: 11, sp: [30, 150],  life: [0.55, 0.95], size: [4, 7],  grav: 520, drag: 0.6, up: -260, shape: 3,
                colors: ['marigold', 'marigold', 'cream'] },
    splash:   { n: 13, sp: [60, 230],  life: [0.4, 0.8],  size: [3, 6],   grav: 640, drag: 0.8, up: -190, shape: 5,
                colors: ['teal', 'teal', 'cream', 'chilli'] },
    confetti: { n: 26, sp: [60, 260],  life: [0.9, 1.6],  size: [4, 7],   grav: 340, drag: 1.9, up: -300, shape: 2,
                colors: ['marigold', 'teal', 'pink', 'cream'] },
    heart:    { n: 8,  sp: [15, 70],   life: [0.9, 1.5],  size: [5, 9],   grav: -70, drag: 1.4, up: -90,  shape: 4,
                colors: ['pink', 'pink', 'marigold'] }
  };

  function rand(a, b) { return a + Math.random() * (b - a); }

  BR.createParticles = function (reducedMotion) {
    var items = new Array(CAP);
    for (var i = 0; i < CAP; i++) {
      items[i] = {
        active: false, x: 0, y: 0, vx: 0, vy: 0,
        life: 0, maxLife: 1, size: 4, rot: 0, vr: 0,
        color: '#FFF3D6', shape: 0, grav: 0, drag: 0, phase: 0
      };
    }
    return { items: items, cap: CAP, cursor: 0, reduced: !!reducedMotion, alive: 0 };
  };

  // Spawn a burst at screen-space (sx, sy). Reuses pool slots ring-fashion,
  // overwriting the oldest particles when full — never allocates.
  BR.burst = function (pool, sx, sy, kind) {
    if (!pool || !pool.items) return;
    var spec = KINDS[kind] || KINDS.petal;
    var reduced = !!pool.reduced;
    var n = spec.n;
    if (reduced) n = kind === 'firework' ? 6 : Math.max(2, Math.round(n * 0.3));
    var speedScale = reduced ? 0.5 : 1;

    for (var i = 0; i < n; i++) {
      var p = pool.items[pool.cursor];
      pool.cursor = (pool.cursor + 1) % pool.cap;
      if (!p.active) pool.alive++;

      var ang = Math.random() * Math.PI * 2;
      var sp = rand(spec.sp[0], spec.sp[1]) * speedScale;
      p.active = true;
      p.x = sx + rand(-4, 4);
      p.y = sy + rand(-4, 4);
      p.vx = Math.cos(ang) * sp;
      p.vy = Math.sin(ang) * sp * 0.8 + spec.up * speedScale * rand(0.6, 1.1);
      p.maxLife = rand(spec.life[0], spec.life[1]);
      p.life = p.maxLife;
      p.size = rand(spec.size[0], spec.size[1]) * (reduced ? 0.85 : 1);
      p.rot = Math.random() * Math.PI * 2;
      p.vr = rand(-7, 7) * (reduced ? 0.4 : 1);
      p.shape = spec.shape;
      p.grav = spec.grav;
      p.drag = spec.drag;
      p.phase = Math.random() * Math.PI * 2;
      // Reduced-motion fireworks: no bright cream flash core.
      var ci = (Math.random() * spec.colors.length) | 0;
      var cname = spec.colors[ci];
      if (reduced && kind === 'firework' && cname === 'cream') cname = 'teal';
      p.color = col(cname);
    }
  };

  BR.updateParticles = function (pool, dt) {
    if (!pool || !pool.items || !(dt > 0)) return;
    if (dt > 0.05) dt = 0.05;
    var items = pool.items;
    for (var i = 0; i < pool.cap; i++) {
      var p = items[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; pool.alive--; continue; }
      var d = 1 - p.drag * dt;
      if (d < 0) d = 0;
      p.vx *= d;
      p.vy = p.vy * d + p.grav * dt;
      // Gentle flutter for petals/confetti/hearts so they don't fall like rocks.
      if (p.shape === 1 || p.shape === 2 || p.shape === 4) {
        p.phase += dt * 9;
        p.x += Math.sin(p.phase) * 34 * dt;
      }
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
      // Fade out over the last 60% of life; full strength at birth.
      ctx.globalAlpha = t < 0.6 ? t / 0.6 : 1;
      ctx.fillStyle = p.color;
      var s = p.size;
      if (p.shape === 0 || p.shape === 5) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, s * (0.5 + 0.5 * t), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 3) { // coin: disc + darker inner ring
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(146,90,0,0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s * 0.62, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === 1) { // petal
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.beginPath();
        if (typeof ctx.ellipse === 'function') ctx.ellipse(0, 0, s, s * 0.55, 0, 0, Math.PI * 2);
        else ctx.arc(0, 0, s * 0.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.shape === 2) { // confetti rect, flips via cos(rot)
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        var w = s * 1.5, h = s * 0.7 * Math.abs(Math.cos(p.rot * 1.7)) + 1;
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.restore();
      } else { // heart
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
