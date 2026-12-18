'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { BR } = require('./load-br');

/* Count ALIVE particles. The pool may be preallocated slots with active
   flags (cap 140) rather than a grow/shrink array, so raw length is the
   capacity, not the live count. */
function poolCount(pool) {
  if (pool && Number.isFinite(pool.alive)) return pool.alive;
  let items = null;
  if (Array.isArray(pool)) items = pool;
  else {
    for (const k of ['particles', 'items', 'pool', 'list']) {
      if (pool && Array.isArray(pool[k])) { items = pool[k]; break; }
    }
  }
  if (!items) return null;
  if (items.length && items[0] && typeof items[0] === 'object' && 'active' in items[0]) {
    return items.filter((p) => p.active).length;
  }
  return items.length;
}

function stubCtx() {
  const target = { canvas: { width: 540, height: 960 } };
  return new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop];
      return () => {};
    },
    set(obj, prop, value) { obj[prop] = value; return true; },
  });
}

test('particles: Node-safe create/burst/update/draw for every kind', () => {
  const pool = BR.createParticles(false);
  assert.ok(pool, 'pool created');
  // v2 kinds blast/ring/dust/confettiRain/spark join the v1 set.
  for (const kind of ['petal', 'firework', 'coin', 'splash', 'confetti', 'heart',
                      'blast', 'ring', 'dust', 'confettiRain', 'spark']) {
    assert.doesNotThrow(() => BR.burst(pool, 270, 480, kind), `burst ${kind}`);
  }
  assert.doesNotThrow(() => BR.updateParticles(pool, 1 / 60));
  assert.doesNotThrow(() => BR.drawParticles(stubCtx(), pool));
  // particles age out
  for (let i = 0; i < 60 * 5; i++) BR.updateParticles(pool, 1 / 60);
  const left = poolCount(pool);
  if (left !== null) assert.equal(left, 0, 'all particles expired after 5s');
});

test('particles: pool capped (v2 cap 220, was 140) under burst spam; reduced emits less', () => {
  const pool = BR.createParticles(false);
  for (let i = 0; i < 200; i++) BR.burst(pool, 270, 480, 'firework');
  const count = poolCount(pool);
  assert.ok(count !== null, 'pool exposes countable particles');
  // v2 intentionally raised the cap 140 -> 220 (blast+confettiRain headroom);
  // assert against the exported cap when present, never above 220.
  const cap = BR.PARTICLE_CAP || 220;
  assert.ok(cap <= 220, `particle cap ${cap} <= 220`);
  assert.ok(count <= cap, `cap ${cap} respected (${count} alive after 200 bursts)`);

  const full = BR.createParticles(false);
  const reduced = BR.createParticles(true);
  BR.burst(full, 270, 480, 'confetti');
  BR.burst(reduced, 270, 480, 'confetti');
  assert.ok(poolCount(reduced) <= poolCount(full),
    `reduced motion ${poolCount(reduced)} <= full ${poolCount(full)}`);
});

test('audio: Node no-op safety — create/ensure/play/update/mute never throw', () => {
  const audio = BR.createAudio();
  assert.ok(audio, 'audio object created without AudioContext');
  assert.doesNotThrow(() => audio.ensure());
  // v2 sounds blast/gate/shield/tier join the v1 set.
  for (const name of ['join', 'hit', 'bank', 'pickup', 'wah', 'over', 'revive', 'click', 'venue',
                      'blast', 'gate', 'shield', 'tier']) {
    assert.doesNotThrow(() => audio.play(name), `play ${name}`);
    assert.doesNotThrow(() => audio.play(name, { combo: 3, line: 12 }), `play ${name} with opts`);
  }
  const fakeState = {
    mode: 'playing', time: 10, line: [{}, {}, {}],
    player: { x: 270, y: 1000, speed: 300, mood: 80, coins: 5 },
  };
  assert.doesNotThrow(() => audio.update(fakeState, 1 / 60));
  assert.doesNotThrow(() => audio.update({ mode: 'ready', line: [], player: {} }, 1 / 60));
  assert.doesNotThrow(() => audio.setMuted(true));
  assert.equal(audio.muted, true, 'muted reflects setMuted(true)');
  assert.doesNotThrow(() => audio.play('join'), 'play while muted');
  assert.doesNotThrow(() => audio.setMuted(false));
  assert.equal(audio.muted, false);
});

test('bundle: dist/index.html offline + <450KB gate (real dhol embedded; coordinator owns build)', (t) => {
  const dist = path.join(__dirname, '..', 'dist', 'index.html');
  if (!fs.existsSync(dist)) return t.skip('dist/index.html not built yet');
  const html = fs.readFileSync(dist, 'utf8');
  const kb = Buffer.byteLength(html) / 1024;
  t.diagnostic(`dist/index.html ${kb.toFixed(1)}KB`);
  assert.ok(kb < 450, `bundle ${kb.toFixed(1)}KB < 450KB (Phase 6 gate; was 280KB pre-dhol-sample)`);
  assert.ok(!/(src|href)\s*=\s*["']https?:\/\//i.test(html), 'no external asset refs');
  assert.ok(!/@import\s+url\(https?:/i.test(html), 'no external CSS imports');
});
