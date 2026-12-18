'use strict';
/* Phase 7 accessibility + onboarding (main.js / index.html only):
   haptics patterns+gates, settings defaults/resolution/strip
   reachability, visual beat cue, tap threshold, input-latency
   wiring, canvas aria/focus/viewport. Render/save-owned pieces are
   asserted as contracts (ids, view fields), not implemented here. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { BR } = require('./load-br');
require('../src/render.js'); // BR.uiButtons for overlap checks
require('../src/main.js'); // DOM-guarded; pure a11y helpers

const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
const indexSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8');

test('a11y haptics: distinct short patterns for join/bank/hit/blast/on-beat', () => {
  const on = { enabled: true, mode: 'playing' };
  assert.deepEqual(BR.hapticPattern('join', { ...on, count: 1 }), [12]);
  assert.deepEqual(BR.hapticPattern('join', { ...on, count: 99 }), [20],
    'join scales but caps');
  assert.deepEqual(BR.hapticPattern('bank', { ...on, amount: 5 }), [18, 40, 28]);
  assert.deepEqual(BR.hapticPattern('bank', { ...on, amount: 15 }),
    [20, 45, 35, 45, 20], 'big bank celebrates harder');
  assert.deepEqual(BR.hapticPattern('hit', on), [40, 35, 55]);
  assert.deepEqual(BR.hapticPattern('blast', on), [20]);
  assert.deepEqual(BR.hapticPattern('blast', { ...on, onBeat: true }),
    [16, 35, 24], 'on-beat blast feels different from off-beat');
  assert.deepEqual(BR.hapticPattern('onbeat', on), [16, 35, 24]);
  for (const t of ['join', 'bank', 'hit', 'blast', 'onbeat']) {
    const p = BR.hapticPattern(t, { ...on, count: 3, amount: 20, onBeat: true });
    assert.ok(p.reduce((a, b) => a + b, 0) <= 200, `${t} stays short`);
  }
  assert.equal(BR.hapticPattern('coin', on), null, 'no buzz spam for coins');
  assert.equal(BR.hapticPattern('coach', on), null);
});

test('a11y haptics: gates — off, reduced motion, silent, menu idle', () => {
  assert.equal(BR.hapticPattern('hit', { enabled: false, mode: 'playing' }), null);
  assert.equal(BR.hapticPattern('hit',
    { enabled: true, reducedMotion: true, mode: 'playing' }), null,
    'reduced motion suppresses buzz');
  assert.equal(BR.hapticPattern('hit',
    { enabled: true, mode: 'playing', silent: true }), null,
    'shield-absorbed hit stays silent');
  for (const mode of ['ready', 'paused']) {
    assert.equal(BR.hapticPattern('bank', { enabled: true, mode }), null,
      `never vibrate in ${mode} idle`);
  }
  assert.ok(BR.hapticPattern('hit', { enabled: true, mode: 'over' }),
    'final hit of a run still lands');
  // Wiring: guarded feature-detect + throttle + drain call sites.
  assert.match(mainSrc, /typeof navigator\.vibrate === 'function'/);
  assert.match(mainSrc, /catch \(e\) \{ \/\* unsupported\/blocked/);
  for (const t of ['join', 'bank', 'hit', 'blast', 'onbeat']) {
    assert.ok(mainSrc.includes(`buzz('${t}', g)`), `drain buzzes ${t}`);
  }
});

test('a11y settings: defaults and resolution precedence', () => {
  assert.deepEqual(BR.A11Y_DEFAULTS, { haptics: true, largeHud: false });
  // Fresh player: buzz on, big text off, OS reduced-motion respected.
  assert.deepEqual(BR.resolveA11ySettings({}, {}, false),
    { haptics: true, largeHud: false, reducedChoice: null, reducedMotion: false });
  assert.equal(BR.resolveA11ySettings({}, {}, true).reducedMotion, true,
    'OS prefers-reduced-motion honoured by default');
  assert.equal(BR.resolveA11ySettings({ reducedMotion: true }, {}, false)
    .reducedMotion, true, 'saved reducedMotion honoured');
  // Explicit in-game choice beats OS + save (user autonomy).
  assert.equal(BR.resolveA11ySettings({ reducedMotion: true },
    { reducedMotion: false }, true).reducedMotion, false);
  // Sidecar restores haptics/largeHud until save.js canonicalizes them;
  // a boolean on the save itself (post-patch) wins over the sidecar.
  const restored = BR.resolveA11ySettings({}, { haptics: false, largeHud: true }, false);
  assert.equal(restored.haptics, false);
  assert.equal(restored.largeHud, true);
  assert.equal(BR.resolveA11ySettings({ haptics: true }, { haptics: false }, false)
    .haptics, true);
  // Junk never throws and never enables big text by accident.
  assert.deepEqual(BR.resolveA11ySettings(null, 'junk', undefined),
    { haptics: true, largeHud: false, reducedChoice: null, reducedMotion: false });
  assert.match(mainSrc, /baraat-run-a11y-v1/, 'sidecar mirror present');
  assert.match(mainSrc, /view\.hudScale = save\.largeHud \? 1\.25 : 1/,
    'render contract: view.hudScale');
});

test('a11y settings strip: reachable on home+pause, clear of render buttons', () => {
  const save = BR.defaultSave();
  for (const mode of ['ready', 'paused']) {
    const strip = BR.a11ySettingsRects({ mode });
    assert.deepEqual(strip.map((b) => b.id),
      ['haptics', 'reducedMotion', 'largeHud']);
    const btns = BR.uiButtons({ mode }, { save });
    for (const b of strip) {
      assert.ok(b.h >= 52 && b.w >= 100, `${b.id} thumb target ${b.w}x${b.h}`);
      assert.ok(b.y >= 700, `${b.id} in bottom thumb zone (y=${b.y})`);
      assert.ok(b.x >= 0 && b.x + b.w <= 540 && b.y + b.h <= 960, 'on canvas');
      for (const r of btns) {
        assert.ok(!(b.x < r.x + r.w && r.x < b.x + b.w &&
          b.y < r.y + r.h && r.y < b.y + b.h),
          `${mode}: ${b.id} overlaps render button ${r.id}`);
      }
    }
  }
  // Hidden during play and under overlays; dispatch + keys wired.
  assert.deepEqual(BR.a11ySettingsRects({ mode: 'playing' }), []);
  assert.deepEqual(BR.a11ySettingsRects({ mode: 'ready', showShop: true }), []);
  assert.deepEqual(BR.a11ySettingsRects({ mode: 'ready', showHowTo: true }), []);
  assert.deepEqual(BR.a11ySettingsRects({ mode: 'paused', screen: 'stats' }), []);
  assert.match(mainSrc,
    /case'haptics':case'reducedMotion':case'largeHud':toggleSetting\(id\)/);
  for (const key of ["pressButton('haptics')", "pressButton('reducedMotion')",
                     "pressButton('largeHud')", "pressButton('mute')"]) {
    assert.ok(mainSrc.includes(key), `keyboard/dispatch: ${key}`);
  }
});

test('a11y muted beat cue: ring peaks on the beat, unknown phase stays faint', () => {
  const onBeat = BR.beatIndicator(0);
  const far = BR.beatIndicator(0.5);
  assert.ok(onBeat.alpha > 0.75 && onBeat.near, 'bright + near on the beat');
  assert.ok(far.alpha <= 0.16 && !far.near, 'unknown/far phase never fakes a beat');
  assert.ok(onBeat.ringScale < far.ringScale, 'ring contracts onto the button');
  assert.equal(BR.beatIndicator(NaN).alpha, far.alpha);
  assert.ok(Math.abs(BR.beatIndicator(0.95).alpha - BR.beatIndicator(0.05).alpha) < 1e-9,
    'symmetric around the beat');
  assert.match(mainSrc, /state\.mode !== 'playing' \|\| \(!save\.muted && !reduced\)/,
    'cue shows exactly when muted or reduced-motion');
});

test('a11y input latency: passive coalesced move, cached rect, tap threshold', () => {
  assert.match(mainSrc, /getCoalescedEvents/, 'freshest hardware sample');
  assert.match(mainSrc, /\}, \{ passive: true \}\);/, 'pointermove is passive');
  assert.match(mainSrc, /var canvasRect = null;/, 'rect cached, no per-move layout');
  const moveBody = mainSrc.slice(mainSrc.indexOf("addEventListener('pointermove'"),
    mainSrc.indexOf('function endDrag'));
  assert.ok(!moveBody.includes('getBoundingClientRect'),
    'no layout read inside pointermove');
  assert.match(mainSrc, /canvas\.addEventListener\('contextmenu'/);
  assert.match(mainSrc, /canvas\.addEventListener\('gesturestart'/);
  // Tap-vs-drag: 14 logical px forgives thumb jitter, drags still drag.
  assert.equal(BR.tapBeatPhase(0, 13.9, 200), 0);
  assert.equal(BR.tapBeatPhase(0, 14, 200), null);
  assert.equal(BR.tapBeatPhase(0, 3, 250), null, 'long press is not a tap');
  assert.match(mainSrc, /wasDrag\.moved = Math\.max\(wasDrag\.moved,/,
    'lift position counts toward tap-vs-drag');
});

test('a11y onboarding: difficulty blurbs say what changes', () => {
  assert.match(BR.difficultyBlurb('chill'), /CHILL.*slower/);
  assert.match(BR.difficultyBlurb('baraat'), /BARAAT/);
  assert.match(BR.difficultyBlurb('dhamaka'), /DHAMAKA.*faster/);
  assert.match(BR.difficultyBlurb('junk'), /BARAAT/, 'junk settles on default');
  assert.match(mainSrc, /floater\(W \/ 2, 820, BR\.difficultyBlurb\(name\)/,
    'every difficulty change explains itself');
});

test('a11y index.html: focus, aria, live region, zoom allowed', () => {
  assert.match(indexSrc, /<canvas[^>]*tabindex="0"/, 'canvas keyboard-focusable');
  assert.match(indexSrc, /aria-describedby="game-help"/);
  assert.match(indexSrc, /id="game-help" class="sr-only"/);
  assert.match(indexSrc, /id="a11y-status" class="sr-only" aria-live="polite"/);
  assert.match(indexSrc, /canvas:focus-visible\{outline:4px solid #FFB627/,
    'visible focus ring');
  const viewport = indexSrc.match(/<meta name="viewport" content="([^"]*)">/)[1];
  assert.ok(!/user-scalable=no|maximum-scale/.test(viewport),
    'pinch zoom not banned (touch-action:none guards play instead)');
  assert.match(indexSrc, /touch-action:none/);
  assert.match(indexSrc, /-webkit-touch-callout:none/);
  assert.match(indexSrc, /\/\*__BARAAT_JS__\*\//, 'build placeholder preserved');
  assert.match(mainSrc, /announce\(state\.coach\)/, 'coach lines announced');
});
