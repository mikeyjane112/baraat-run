'use strict';
/* Shared loader + helpers for the Baraat Run QA suite.
   Loads src modules in build order (config,rng,collide,save,meta,spawn,
   logic,particles,dholloop,audio) exactly as ARCHITECTURE.md / tools/build.js
   specify; each attaches to global BR. Tests assert the contract,
   reading tuning from BR.CONFIG.
   v3: 'meta' is OPTIONAL at load time — while the Phase 4 swarm is still
   landing it, a missing src/meta.js must not crash the whole harness
   (the 110 v2 tests keep running). It is reported via `missingOptional`
   so v3 tests can fail clearly, naming the missing module. Every other
   module is required and still throws here if absent. */
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', 'src');
const ORDER = ['config', 'rng', 'collide', 'save', 'meta', 'spawn', 'logic', 'particles', 'dholloop', 'audio'];
const OPTIONAL = ['meta'];

const missing = ORDER.filter((m) => !OPTIONAL.includes(m) &&
  !fs.existsSync(path.join(SRC, m + '.js')));
if (missing.length) {
  throw new Error('Baraat Run src modules missing (parallel build not landed yet): ' +
    missing.map((m) => 'src/' + m + '.js').join(', '));
}
const missingOptional = OPTIONAL.filter((m) =>
  !fs.existsSync(path.join(SRC, m + '.js')));
for (const m of ORDER) {
  if (missingOptional.includes(m)) continue;
  require(path.join(SRC, m + '.js'));
}
const BR = globalThis.BR;
if (!BR) throw new Error('src modules did not attach global BR');

let nextId = 100000;
function entity(type, kind, x, y, extra) {
  const r = type === 'dancer' ? 20 : type === 'venue' ? 60 : type === 'pickup' ? 22 : 30;
  return Object.assign({
    id: nextId++, type, kind: kind || null, x, y, r,
    w: r * 2, h: r * 2, taken: false, phase: 0,
    color: (BR.CONFIG && BR.CONFIG.PALETTE && BR.CONFIG.PALETTE[0]) || '#FFB627',
  }, extra || {});
}

/* Fresh state in 'playing'. tutorial defaults false so scripted entities
   don't interfere with unit scenarios. */
function freshRun(opts) {
  const o = Object.assign({ seed: 12345, tutorial: false }, opts || {});
  const save = BR.defaultSave();
  if (o.save) Object.assign(save, o.save);
  if (o.difficulty) save.difficulty = o.difficulty; // v2 difficulty select
  const state = BR.createGame({ seed: o.seed, tutorial: o.tutorial, difficulty: save.difficulty });
  BR.startRun(state, save, { tutorial: o.tutorial, difficulty: save.difficulty });
  return { state, save };
}

/* Isolate a unit scenario from procedural spawning: clear entities and push
   the spawn/venue cursors far ahead (spawnAhead fills to player.y+1400). */
function suppressSpawns(state) {
  state.entities.length = 0;
  state.spawnY = state.player.y + 1000000;
  state.nextVenueY = state.player.y + 1000000;
  return state;
}

/* Step the sim, draining events each tick (main's job in the real game).
   input may be an object or fn(state)->input. Stops early if until(state,
   events) returns true. Returns all events seen. */
function stepFor(state, seconds, input, until) {
  const dt = 1 / 60;
  const events = [];
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    const inp = typeof input === 'function' ? input(state) : (input || {});
    BR.stepGame(state, dt, inp);
    if (state.events && state.events.length) {
      events.push(...state.events);
      state.events.length = 0;
    }
    if (until && until(state, events)) break;
  }
  return events;
}

/* Give the head a conga line of n dancers strung along a straight trail
   behind the player, with a recorded trail consistent with the contract
   (points {x,y,d}, d cumulative). */
function giveLine(state, n) {
  const spacing = BR.CONFIG.DANCER_SPACING;
  const palette = BR.CONFIG.PALETTE || ['#FFB627'];
  state.line.length = 0;
  for (let i = 0; i < n; i++) {
    state.line.push({
      color: palette[i % palette.length], phase: i * 0.7,
      x: state.player.x, y: state.player.y - (i + 1) * spacing,
      kind: 'normal', value: 1, scale: 1, // v2 line dancer shape
    });
  }
  const trail = [];
  const back = Math.max(600, (n + 2) * spacing);
  for (let y = state.player.y - back; y <= state.player.y; y += 6) {
    trail.push({ x: state.player.x, y, d: y - (state.player.y - back) });
  }
  state.trail = trail;
  return state;
}

function fakeStorage(initial) {
  const map = new Map(Object.entries(initial || {}));
  return {
    map,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

module.exports = { BR, entity, freshRun, suppressSpawns, stepFor, giveLine, fakeStorage, missingOptional };
