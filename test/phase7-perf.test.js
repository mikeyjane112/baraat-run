'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { BR } = require('./load-br');
const profile = require('../tools/profile-ops');

test('particles: same-colour runs batch into few fills (firework dots)', () => {
  const pool = BR.createParticles(false, { tier: 'high' });
  BR.burst(pool, 270, 480, 'firework'); // 30 dots, 4 colours, alpha 1
  const ctx = profile.makeCountingCtx({ width: 540, height: 960 });
  BR.drawParticles(ctx, pool);
  assert.equal(pool.drawStats.drawn, 30);
  assert.equal(pool.drawStats.culled, 0);
  // Unbatched this was 30 beginPath+fill pairs (~150 ops); batched by
  // colour runs it is a handful of fills and ~1 arc per particle.
  assert.ok(ctx.counts.byName.fill <= 10,
    `fills ${ctx.counts.byName.fill} <= 10 for 30 dots`);
  assert.ok(ctx.counts.total < 90, `total ops ${ctx.counts.total} < 90`);
  assert.equal(ctx.counts.save, 0, 'dots need no save/restore');
});

test('particles: offscreen cull in draw, early retire in update', () => {
  const pool = BR.createParticles(false, { tier: 'high' });
  BR.burst(pool, -600, -600, 'petal');
  BR.burst(pool, 270, 480, 'ring');
  const ctx = profile.makeCountingCtx({ width: 540, height: 960 });
  BR.drawParticles(ctx, pool);
  assert.equal(pool.drawStats.drawn, 1, 'only the ring is on screen');
  assert.ok(pool.drawStats.culled >= 14, `culled ${pool.drawStats.culled}`);
  // Scrolled past the bottom: update retires instead of drawing.
  const pool2 = BR.createParticles(false, { tier: 'high' });
  BR.burst(pool2, 270, 1200, 'petal');
  const before = pool2.alive;
  BR.updateParticles(pool2, 1 / 60, 330);
  assert.ok(pool2.alive < before, 'offscreen particles retired');
});

test('particles: device tiers cap pool + thin bursts; budget knob works', () => {
  const low = BR.createParticles(false, { tier: 'low' });
  assert.equal(low.cap, 120);
  assert.ok(low.burstScale < 1);
  for (let i = 0; i < 100; i++) BR.burst(low, 270, 480, 'firework');
  assert.ok(low.alive <= 120, `low cap respected (${low.alive})`);

  const hi = BR.createParticles(false, { tier: 'high' });
  const lo = BR.createParticles(false, { tier: 'low' });
  BR.burst(hi, 270, 480, 'confetti');
  BR.burst(lo, 270, 480, 'confetti');
  assert.ok(lo.alive < hi.alive, `low burst ${lo.alive} < high ${hi.alive}`);

  // Shrinking budget retires high slots and keeps alive honest.
  const pool = BR.createParticles(false, { tier: 'high' });
  for (let i = 0; i < 20; i++) BR.burst(pool, 270, 480, 'confettiRain');
  assert.equal(pool.alive, 220);
  BR.setParticleBudget(pool, 'low');
  assert.equal(pool.cap, 120);
  assert.ok(pool.alive <= 120, `alive ${pool.alive} after shrink`);
  assert.equal(pool.alive, pool.items.filter((p) => p.active).length);

  // Quality knob thins bursts but never removes blast rings.
  const q = BR.createParticles(false, { tier: 'high' });
  BR.setParticleBudget(q, 0);
  BR.burst(q, 270, 480, 'blast');
  const rings = q.items.filter((p) => p.active && p.shape === 6).length;
  assert.equal(rings, 2, 'both shockwave rings survive quality 0');
  const full = BR.createParticles(false, { tier: 'high' });
  BR.burst(full, 270, 480, 'blast');
  assert.ok(q.alive < full.alive, 'quality 0 blast is thinner');
});

test('profiler: steady-state ops budgets (regression gate, loose)', (t) => {
  const game = profile.loadGame();
  const menu = profile.runScenario(game,
    { name: 'menu', mode: 'ready', line: 0 }, 30);
  const play = profile.runScenario(game,
    { name: 'play30', mode: 'playing', line: 30 }, 30);
  t.diagnostic(`menu ${menu.per.total.toFixed(0)} ops/f, ` +
    `play30 ${play.per.total.toFixed(0)} ops/f, ` +
    `grad creates/f ${play.per.gradCreate}, sprite builds/f ` +
    `${play.spriteBuildOpsPerFrame.toFixed(1)}`);
  assert.ok(menu.per.total < 7000, `menu ${menu.per.total} ops/f`);
  assert.ok(play.per.total < 7500, `play30 ${play.per.total} ops/f`);
  assert.equal(play.per.gradCreate, 0, 'gradients cached, none per frame');
  assert.equal(play.per.shadowBlurSets, 0, 'no shadowBlur anywhere');
  const parts = profile.runParticles(game, 60, false);
  t.diagnostic(`particles typical ${parts.per.total.toFixed(0)} ops/f ` +
    `at ${parts.aliveAvg.toFixed(0)} alive`);
  assert.ok(parts.per.total < 750, `particles ${parts.per.total} ops/f`);
});

test('bundle: <=380KB, dhol base64 byte-identical, executes + renders', (t) => {
  const dist = path.join(__dirname, '..', 'dist', 'index.html');
  if (!fs.existsSync(dist)) return t.skip('dist not built');
  const html = fs.readFileSync(dist, 'utf8');
  const kb = Buffer.byteLength(html) / 1024;
  t.diagnostic(`dist ${kb.toFixed(1)}KB`);
  assert.ok(kb <= 380, `bundle ${kb.toFixed(1)}KB <= 380KB (Phase 7 target)`);
  assert.ok(!/typeof module/.test(html), 'node guards stripped from bundle');

  const b64 = (s) => (s.match(/[A-Za-z0-9+/=]{1000,}/g) || []).sort();
  const dholSrc = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'dholloop.js'), 'utf8');
  assert.deepEqual(b64(html), b64(dholSrc),
    'embedded dhol base64 runs byte-identical to src/dholloop.js');

  // Execute the shipped script against a stub DOM: proves the build
  // tokenizer transforms (__BR alias, !0/!1, line joins) are semantic.
  const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
  const ctx = profile.makeCountingCtx({ width: 540, height: 960 });
  const canvas = { width: 540, height: 960, style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 540, height: 960 }),
    addEventListener() {} };
  let rafCb = null;
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    performance: { now: () => 1000 },
    navigator: { userAgent: 'node-test', hardwareConcurrency: 8 },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    requestAnimationFrame(cb) { rafCb = cb; return 1; },
    document: {
      getElementById: () => canvas,
      createElement: () => ({ width: 0, height: 0, style: {},
        getContext: () => profile.makeCountingCtx({ width: 0, height: 0 }) }),
      addEventListener() {},
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.innerWidth = 540; sandbox.innerHeight = 960;
  sandbox.devicePixelRatio = 2;
  sandbox.location = { protocol: 'file:' };
  sandbox.addEventListener = () => {};
  sandbox.matchMedia = () => ({ matches: false, addEventListener() {} });
  vm.createContext(sandbox);
  vm.runInContext(js, sandbox, { filename: 'dist-bundle.js' });
  assert.equal(typeof sandbox.BR.render, 'function', 'bundle exposes render');
  assert.equal(typeof sandbox.BR.drawParticles, 'function');
  assert.ok(rafCb, 'main loop scheduled');
  rafCb(1016); // one real frame: update + render + particles
  assert.ok(ctx.counts.total > 500,
    `frame drew (${ctx.counts.total} ops on main canvas)`);
});
