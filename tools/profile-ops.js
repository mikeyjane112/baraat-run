// Baraat Run — headless canvas-op profiler (Phase 7 perf).
// Stub 2D context counts every call + style set, split by category.
// Sprite-cache build ops (offscreen canvases) are counted separately
// from the main-canvas frame cost, so cache warm-up never inflates
// the steady-state ops/frame number. Deterministic (seeded RNG).
// Usage: node tools/profile-ops.js [--json] [--frames N]
'use strict';
const path = require('node:path');

const PAINT = new Set(['fill', 'stroke', 'fillRect', 'strokeRect', 'clearRect',
  'fillText', 'strokeText', 'drawImage']);
const PATH = new Set(['beginPath', 'moveTo', 'lineTo', 'arc', 'ellipse', 'arcTo',
  'bezierCurveTo', 'quadraticCurveTo', 'closePath', 'rect', 'roundRect']);
const STATE = new Set(['save', 'restore', 'translate', 'rotate', 'scale',
  'setTransform', 'transform', 'clip', 'setLineDash', 'resetTransform']);
const STYLE_PROPS = ['fillStyle', 'strokeStyle', 'globalAlpha', 'lineWidth',
  'lineCap', 'lineJoin', 'font', 'textAlign', 'textBaseline', 'shadowBlur',
  'shadowColor', 'shadowOffsetX', 'shadowOffsetY', 'globalCompositeOperation',
  'lineDashOffset', 'miterLimit', 'imageSmoothingEnabled'];

function freshCounts() {
  return { total: 0, paint: 0, path: 0, state: 0, styleSets: 0, save: 0,
    restore: 0, drawImage: 0, fillText: 0, measureText: 0, gradCreate: 0,
    addColorStop: 0, shadowBlurSets: 0, byName: {} };
}
function bump(c, name) {
  c.total++; c.byName[name] = (c.byName[name] || 0) + 1;
  if (PAINT.has(name)) c.paint++;
  else if (PATH.has(name)) c.path++;
  else if (STATE.has(name)) c.state++;
  if (name === 'save') c.save++;
  else if (name === 'restore') c.restore++;
  else if (name === 'drawImage') c.drawImage++;
  else if (name === 'fillText') c.fillText++;
  else if (name === 'measureText') c.measureText++;
  else if (name === 'createLinearGradient' || name === 'createRadialGradient' ||
           name === 'createConicGradient' || name === 'createPattern') c.gradCreate++;
}

function makeCountingCtx(canvas) {
  const counts = freshCounts();
  const store = { font: '10px sans-serif', globalAlpha: 1, lineWidth: 1 };
  const ctx = { canvas, counts };
  for (const prop of STYLE_PROPS) {
    Object.defineProperty(ctx, prop, {
      get() { return store[prop]; },
      set(v) {
        counts.total++; counts.styleSets++;
        counts.byName['set:' + prop] = (counts.byName['set:' + prop] || 0) + 1;
        if (prop === 'shadowBlur' && v) counts.shadowBlurSets++;
        store[prop] = v;
      },
    });
  }
  const methods = [...PAINT, ...PATH, ...STATE, 'measureText',
    'createLinearGradient', 'createRadialGradient', 'createConicGradient',
    'createPattern', 'getLineDash', 'isPointInPath', 'drawFocusIfNeeded'];
  for (const name of methods) {
    ctx[name] = function () {
      bump(counts, name);
      if (name === 'measureText') {
        const size = parseFloat(store.font) || 10;
        return { width: String(arguments[0] == null ? '' : arguments[0]).length * size * 0.58 };
      }
      if (name.startsWith('create') && name !== 'createPattern') {
        return { addColorStop() { bump(counts, 'addColorStop'); counts.addColorStop++; } };
      }
      if (name === 'getLineDash') return [];
      return undefined;
    };
  }
  return ctx;
}

// Sprite canvases created via document.createElement get their own
// counting ctx; the registry lets us report build cost separately.
const spriteCtxs = [];
function installStubDocument() {
  globalThis.document = {
    createElement(tag) {
      if (tag !== 'canvas') return { style: {} };
      const cv = { width: 0, height: 0, _ctx: null,
        getContext() {
          if (!cv._ctx) { cv._ctx = makeCountingCtx(cv); spriteCtxs.push(cv._ctx); }
          return cv._ctx;
        } };
      return cv;
    },
  };
}
function spriteTotals() {
  const t = freshCounts();
  for (const c of spriteCtxs) {
    const k = c.counts;
    for (const key of Object.keys(t)) if (key !== 'byName') t[key] += k[key] || 0;
  }
  t.canvases = spriteCtxs.length;
  return t;
}

function seedRandom(seed) {
  let s = seed >>> 0;
  Math.random = function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function loadGame() {
  installStubDocument();
  const src = path.join(__dirname, '..', 'src');
  for (const m of ['config', 'rng', 'collide', 'save', 'meta', 'spawn',
                   'logic', 'particles', 'dholloop', 'audio', 'render']) {
    require(path.join(src, m + '.js'));
  }
  return globalThis.BR;
}

function makeState(BR, opts) {
  const save = BR.defaultSave();
  save.coins = 5000; save.best = { distance: 1200, banked: 40, line: 18 };
  save.tutorialDone = true;
  if (opts.festival) save.festival = 'diwali'; else save.festival = 'off';
  const state = BR.createGame({ seed: 12345, tutorial: false,
    difficulty: 'baraat', city: 'mumbai',
    festival: opts.festival ? { id: 'diwali', name: 'Diwali' } : null });
  BR.startRun(state, save, { tutorial: false, difficulty: 'baraat' });
  state.mode = opts.mode;
  state.showShop = !!opts.shop; state.shopTab = 'character';
  state.screen = opts.screen || null;
  state.toasts = [];
  if (opts.mode === 'over') {
    state.lastRun = { distance: 1234, banked: 42, coins: 137, maxLine: 21,
      venues: 3, daily: false, dateKey: '2026-12-18', city: 'mumbai' };
    save.lastRun = state.lastRun;
  }
  const n = opts.line || 0;
  const pal = BR.CONFIG.PALETTE;
  state.line.length = 0;
  for (let i = 0; i < n; i++) {
    state.line.push({ color: pal[i % pal.length], phase: i * 0.7,
      x: state.player.x + Math.sin(i * 0.55) * 150,
      y: state.player.y - (i + 1) * 18, kind: 'normal', value: 1, scale: 1 });
  }
  if (BR.spawnAhead) BR.spawnAhead(state);
  return { state, save };
}

// One scenario: warm up (fills sprite/gradient caches), then measure.
function runScenario(BR, opts, frames) {
  seedRandom(987654321);
  const { state, save } = makeState(BR, opts);
  const canvas = { width: 540, height: 960 };
  const ctx = makeCountingCtx(canvas);
  const view = { w: 540, h: 960, t: 0, scale: 1, save,
    beatPulse: 0.5, beatPhase: 0.25, reducedMotion: false };
  const speed = (state.player && state.player.speed) || 330;
  function frame(i) {
    view.t = 10 + i / 60;
    view.beatPhase = (i / 30) % 1;
    view.beatPulse = Math.pow(1 - view.beatPhase, 2);
    if (opts.mode === 'playing') {
      state.player.y += speed / 60;
      state.time = (state.time || 0) + 1 / 60;
      for (let j = 0; j < state.line.length; j++) {
        state.line[j].y = state.player.y - (j + 1) * 18;
        state.line[j].x = state.player.x + Math.sin(j * 0.55 + i * 0.02) * 150;
      }
      if (BR.spawnAhead) BR.spawnAhead(state);
      state.entities = state.entities.filter((e) => e.y > state.player.y - 500);
    }
    BR.render(ctx, state, save, view);
  }
  for (let i = 0; i < 40; i++) frame(i); // warm-up: caches fill here
  const before = { ...ctx.counts, byName: { ...ctx.counts.byName } };
  const sprBefore = spriteTotals();
  const t0 = process.hrtime.bigint();
  for (let i = 40; i < 40 + frames; i++) frame(i);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  const sprAfter = spriteTotals();
  const per = {};
  for (const k of Object.keys(before)) {
    if (k !== 'byName') per[k] = (ctx.counts[k] - before[k]) / frames;
  }
  const top = Object.entries(ctx.counts.byName)
    .map(([k, v]) => [k, (v - (before.byName[k] || 0)) / frames])
    .filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 8);
  return { name: opts.name, per, top, cpuMsPerFrame: ms / frames,
    spriteBuildOpsPerFrame: (sprAfter.total - sprBefore.total) / frames,
    spriteCanvases: sprAfter.canvases };
}

// Particles alone: typical burst cadence + saturated pool worst case.
function runParticles(BR, frames, saturated, tier) {
  seedRandom(192837465);
  const pool = BR.createParticles(false, tier ? { tier } : undefined);
  const ctx = makeCountingCtx({ width: 540, height: 960 });
  let aliveSum = 0, aliveMax = 0;
  function frame(i) {
    if (saturated) {
      if (pool.alive < (BR.PARTICLE_CAP || 220)) {
        BR.burst(pool, 270, 480, 'confettiRain');
        BR.burst(pool, 270, 700, 'blast');
        BR.burst(pool, 200, 400, 'firework');
      }
    } else {
      if (i % 30 === 0) BR.burst(pool, 270, 700, 'blast');
      if (i % 45 === 0) BR.burst(pool, 200, 500, 'petal');
      if (i % 60 === 0) BR.burst(pool, 340, 420, 'coin');
      if (i % 90 === 0) BR.burst(pool, 270, 300, 'confettiRain');
      if (i % 20 === 0) BR.burst(pool, 270, 640, 'dust');
    }
    BR.updateParticles(pool, 1 / 60, 330);
    BR.drawParticles(ctx, pool);
    aliveSum += pool.alive; aliveMax = Math.max(aliveMax, pool.alive);
  }
  for (let i = 0; i < 60; i++) frame(i);
  const before = { ...ctx.counts };
  aliveSum = 0; aliveMax = 0;
  const t0 = process.hrtime.bigint();
  for (let i = 60; i < 60 + frames; i++) frame(i);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  const per = {};
  for (const k of Object.keys(before)) {
    if (k !== 'byName') per[k] = (ctx.counts[k] - before[k]) / frames;
  }
  return { name: (saturated ? 'particles saturated (cap)' : 'particles typical bursts') + (tier ? ' [' + tier + ' tier]' : ''),
    per, cpuMsPerFrame: ms / frames,
    aliveAvg: aliveSum / frames, aliveMax };
}

const SCENARIOS = [
  { name: 'menu (ready)', mode: 'ready', line: 0 },
  { name: 'play line 0', mode: 'playing', line: 0 },
  { name: 'play line 15', mode: 'playing', line: 15 },
  { name: 'play line 30', mode: 'playing', line: 30 },
  { name: 'play line 30 + festival', mode: 'playing', line: 30, festival: true },
  { name: 'menu + festival', mode: 'ready', line: 0, festival: true },
  { name: 'shop', mode: 'ready', line: 0, shop: true },
  { name: 'daily screen', mode: 'ready', line: 0, screen: 'daily' },
  { name: 'results (over)', mode: 'over', line: 0 },
];

function main() {
  const args = process.argv.slice(2);
  const frames = Math.max(10, parseInt((args.find((a) => a.startsWith('--frames=')) || '').split('=')[1], 10) || 120);
  const BR = loadGame();
  const rows = SCENARIOS.map((s) => runScenario(BR, s, frames));
  const parts = [runParticles(BR, frames, false), runParticles(BR, frames, true),
    runParticles(BR, frames, false, 'low'), runParticles(BR, frames, true, 'low')];
  if (args.includes('--json')) {
    console.log(JSON.stringify({ frames, rows, parts }, null, 1));
    return;
  }
  const f1 = (v) => (v == null ? '-' : v.toFixed(1));
  console.log(`canvas ops/frame (steady state, ${frames} frames after 40 warm-up; sprite builds excluded)`);
  console.log('scenario                  total  paint  path  state style  save  drawImg fillTxt measTxt grad  sprBuild/f cpuMs/f');
  for (const r of rows) {
    console.log(
      r.name.padEnd(26) +
      [r.per.total, r.per.paint, r.per.path, r.per.state, r.per.styleSets,
       r.per.save, r.per.drawImage, r.per.fillText, r.per.measureText,
       r.per.gradCreate, r.spriteBuildOpsPerFrame, r.cpuMsPerFrame]
        .map((v) => f1(v).padStart(7)).join(''));
  }
  console.log('');
  for (const p of parts) {
    console.log(`${p.name.padEnd(26)} total ${f1(p.per.total)} paint ${f1(p.per.paint)} ` +
      `path ${f1(p.per.path)} state ${f1(p.per.state)} style ${f1(p.per.styleSets)} ` +
      `save ${f1(p.per.save)} alive avg ${f1(p.aliveAvg)} max ${p.aliveMax} cpuMs/f ${p.cpuMsPerFrame.toFixed(3)}`);
  }
  const worst = rows.reduce((a, b) => (b.per.total > a.per.total ? b : a));
  console.log(`\ntop ops in "${worst.name}": ` +
    worst.top.map(([k, v]) => `${k}=${v.toFixed(1)}`).join(' '));
  const menu = rows[0];
  console.log(`top ops in "${menu.name}": ` +
    menu.top.map(([k, v]) => `${k}=${v.toFixed(1)}`).join(' '));
  console.log(`sprite canvases created total: ${rows[rows.length - 1].spriteCanvases}`);
}

if (require.main === module) main();
module.exports = { makeCountingCtx, loadGame, runScenario, runParticles, SCENARIOS };
