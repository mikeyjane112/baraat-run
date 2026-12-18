'use strict';
/* Phase 7 visual cohesion: palette tokens + >=44px physical tap targets.
   Logical canvas 540 wide; 390px phone scale = 390/540 = 0.722, so
   44px physical needs >= 60.9 logical px. We hold >= 62 (44.8px). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { BR } = require('./load-br');
require('../src/render.js');

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'render.js'), 'utf8');
const SCALE = 390 / 540;

test('palette: <=32 distinct hex colours, all in the token block', () => {
  const hexes = [...new Set((src.match(/#[0-9a-fA-F]{3,8}\b/g) || [])
    .map((h) => h.toLowerCase()))];
  assert.ok(hexes.length <= 32, `${hexes.length} hexes: ${hexes.join(' ')}`);
  // No hex literal outside the token definitions at the top of the file.
  const body = src.slice(src.indexOf('var beatClockG'));
  assert.equal((body.match(/#[0-9a-fA-F]{3,8}\b/g) || []).length, 0,
    'inline hex outside token block');
});

test('every button on every screen is >=44px physical at 390px wide', () => {
  const save = BR.defaultSave ? BR.defaultSave() : {};
  const states = [
    { mode: 'ready' }, { mode: 'playing' }, { mode: 'paused' },
    { mode: 'revive' }, { mode: 'over' },
    { mode: 'ready', showShop: true }, { mode: 'ready', showHowTo: true },
    { mode: 'ready', screen: 'daily' }, { mode: 'ready', screen: 'city' },
    { mode: 'ready', screen: 'stats' }, { mode: 'ready', screen: 'share' },
    { mode: 'ready', screen: 'achievements' },
  ];
  for (const st of states) {
    const btns = BR.uiButtons(st, { save });
    assert.ok(btns.length > 0, JSON.stringify(st));
    for (const b of btns) {
      assert.ok(b.w * SCALE >= 44 && b.h * SCALE >= 44,
        `${JSON.stringify(st)} ${b.id} ${b.w}x${b.h} logical = ` +
        `${(b.w * SCALE).toFixed(1)}x${(b.h * SCALE).toFixed(1)}px physical`);
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= 540 && b.y + b.h <= 960,
        `${b.id} off-canvas`);
    }
    // No two buttons overlap (hit-testing stays unambiguous).
    for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
      const a = btns[i], c = btns[j];
      const overlap = a.x < c.x + c.w && c.x < a.x + a.w &&
        a.y < c.y + c.h && c.y < a.y + a.h;
      assert.ok(!overlap, `${JSON.stringify(st)}: ${a.id} overlaps ${c.id}`);
    }
  }
});

test('clean home stays 9 tappables', () => {
  const save = BR.defaultSave ? BR.defaultSave() : {};
  assert.equal(BR.uiButtons({ mode: 'ready' }, { save }).length, 9);
});

test('hazard vs reward distinguished by shape, not colour alone', () => {
  // Hazard: dashed ring + chevron spikes + warning triangle.
  assert.match(src, /setLineDash\(\[13, 9\]\)/);
  assert.match(src, /function warnSign/);
  // Reward pickup: solid ring + star sparkles + text badge.
  assert.match(src, /star\(ctx, x \+ 34, cy - 38/);
  assert.match(src, /pickBadge/);
});
