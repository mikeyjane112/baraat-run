/* Baraat Run — main: canvas, input, loop, event drain, save wiring.
   V2: pause/exit/menu, tap-vs-drag blast, difficulty, coin shop.
   Logic owns pause/resume/exit/blast, render owns buttons/drawing,
   audio owns beatPhase; v2 APIs feature-detected with contract fallbacks. */
globalThis.BR = globalThis.BR || {};
/* Pure + Node-testable (defined before the DOM guard): coalesce one
   frame's logic events into celebration groups so a venue bank
   (venue+bank+coin+street), a 12-dancer blast join, hit+shed,
   blast+onbeat, wah+nearmiss each make ONE sound / bounded bursts,
   not one per event. venue/street/coin are visual-only inside a bank. */
globalThis.BR.coalesceEvents = function (evs) {
  evs = Array.isArray(evs) ? evs.filter(function (e) { return e && e.type; }) : [];
  var has = function (t) { return evs.some(function (e) { return e.type === t; }); };
  var bankCluster = has('bank') || has('venue');
  var groups = [], byKey = {};
  evs.forEach(function (e) {
    var key = e.type;
    if (key === 'shed') key = 'hit';
    else if (key === 'nearmiss') key = 'wah';
    else if (bankCluster && (key === 'venue' || key === 'coin' || key === 'street')) key = 'bank';
    else if (key === 'onbeat' && has('blast')) key = 'blast';
    var g = byKey[key];
    if (!g) {
      g = byKey[key] = { type: key, evs: [], count: 0, amount: 0, text: '',
        coinAmount: 0, streetAmount: 0, onBeat: false, silent: false };
      groups.push(g);
    }
    g.evs.push(e); g.count++;
    if (e.type === 'coin') g.coinAmount = e.amount || 0;
    else if (e.type === 'street') g.streetAmount = e.amount || 0;
    else if ((e.amount || 0) > g.amount) g.amount = e.amount || 0;
    if (e.type === 'onbeat' || e.onBeat) g.onBeat = true;
    if (e.text && (e.type === key || !g.text)) g.text = e.text;
    if (e.kind && !g.kind) g.kind = e.kind;
    if (e.level && !g.level) g.level = e.level;
  });
  // Shield double-emits: shield+pickup -> shield speaks; shield+gate ->
  if (byKey.shield && byKey.pickup && /SHIELD/i.test(byKey.pickup.text)) byKey.pickup.silent = true;
  if (byKey.shield && byKey.gate) byKey.shield.silent = true;
  if (byKey.shield && byKey.hit) byKey.hit.silent = true;
  return groups;
};
/* Rewards semantics (pure): a run's coins/missions/best are credited
   exactly once — on game over (incl. decline-revive), or on exit-to-menu
   mid-run if anything was earned — never both, never from the menu,
   never for an untouched run. Caller owns the once-flag. */
globalThis.BR.shouldCreditRun = function (mode, alreadyCredited, stats) {
  if (alreadyCredited || !stats) return false;
  if (mode !== 'playing' && mode !== 'paused' && mode !== 'revive' && mode !== 'over') return false;
  return (stats.coins || 0) > 0 || (stats.banked || 0) > 0 || (stats.distance || 0) >= 10;
};
/* Tap blast is judged on the beat phase at pointerDOWN (when the
   player committed to the beat), not pointerup: a press on the beat
   released 60-200ms later is still on-beat, matching the immediate
   DHOL button / Space. Returns the captured phase for a tap
   (<250ms, <14 logical px move), null for a drag/long press. 14px
   (was 12) forgives thumb jitter/tremor on small screens, where
   12 logical px can be under 8 CSS px; a real steer drag travels
   far more, and 14px of steer at 1.15 gain is negligible. Unknown
   phase stays 0.5 = safely off-beat. */
globalThis.BR.tapBeatPhase = function (captured, moved, durationMs) {
  if (!(durationMs < 250) || !(moved < 14)) return null;
  if (!isFinite(captured)) return 0.5;
  return ((captured % 1) + 1) % 1;
};
/* Results snapshot for render: prevBestDistance is the best BEFORE
   this run was credited, so NEW BEST means strictly beating it
   (a tie is not a new best). completedNames = mission texts. */
globalThis.BR.lastResultsFor = function (prevBest, stats, res) {
  var prev = (prevBest && typeof prevBest === 'object') ? prevBest
    : { distance: isFinite(prevBest) ? prevBest : 0 };
  var completed = (res && res.completed) || [];
  return {
    stats: stats, completed: completed,
    completedNames: completed.map(function (m) {
      return (m && (m.text || m.name || m.id)) || '';
    }).filter(Boolean),
    coinsEarned: (res && res.coinsEarned) || 0,
    coinsExtra: (res && res.coinsExtra) || 0, // daily bonus + trophy rewards
    prevBestDistance: prev.distance || 0,
    prevBest: { distance: prev.distance || 0, banked: prev.banked || 0,
      line: prev.line || 0 }
  };
};
/* Toast queue: only the first 3 age (render draws 3); the rest wait
   their turn instead of expiring unseen behind a trophy burst. */
globalThis.BR.ageToasts = function (toasts, dt) {
  if (!Array.isArray(toasts)) return [];
  for (var i = toasts.length - 1; i >= 0; i--) {
    if (i < 3) toasts[i].t += dt;
    if (toasts[i].t > 4.2) toasts.splice(i, 1);
  }
  return toasts;
};
/* A daily counts toward streak/best/plays on game over always, but a
   voluntary exit/restart in the first 100m with nothing banked is a
   false start, not a played daily (no 10m streak farm). */
globalThis.BR.dailyCounts = function (stats, voluntary) {
  return !!stats && (!voluntary || (stats.distance || 0) >= 100 ||
    (stats.banked || 0) > 0);
};
/* Home difficulty pill: one tap cycles Chill -> Baraat -> DHAMAKA.
   Junk/unknown settles on the default, Baraat. Persisted exactly as
   before (save.difficulty via setDifficulty). */
globalThis.BR.nextDifficulty = function (cur) {
  var order = ['chill', 'baraat', 'dhamaka'], i = order.indexOf(cur);
  return i < 0 ? 'baraat' : order[(i + 1) % order.length];
};
/* Plain-words difficulty meaning, announced/floated on every change:
   the home pill names the levels but never says what changes. */
globalThis.BR.difficultyBlurb = function (name) {
  if (name === 'chill') return 'CHILL — slower street, gentler hits';
  if (name === 'dhamaka') return 'DHAMAKA — faster street, harder hits';
  return 'BARAAT — the regular street';
};
/* ---------- accessibility settings (Phase 7, main-owned) ----------
   Defaults: haptics ON (short pulses, Android Chrome; iOS Safari has
   no navigator.vibrate so it is a silent no-op there, and the toggle
   + reduced-motion both switch it off), large HUD text OFF.
   save.haptics / save.largeHud are new keys: save.js sanitize does
   not know them yet, so persistSave drops them from stored JSON
   (they survive on the live object). Until save.js canonicalizes
   them, main mirrors them to a sidecar localStorage key so the
   choices really persist across reloads; a boolean already on the
   save (post-save.js-patch) wins over the sidecar. reducedMotion
   is canonical in save.js already, but it cannot express "user
   explicitly chose OFF while the OS asks for reduced", so the
   explicit choice rides in the sidecar and wins over save+OS. */
globalThis.BR.A11Y_DEFAULTS = { haptics: true, largeHud: false };
globalThis.BR.resolveA11ySettings = function (save, sidecar, osReduced) {
  save = save || {}; sidecar = sidecar || {};
  var pick = function (a, b, dflt) {
    return typeof a === 'boolean' ? a : (typeof b === 'boolean' ? b : dflt);
  };
  var choice = typeof sidecar.reducedMotion === 'boolean'
    ? sidecar.reducedMotion : null;
  return {
    haptics: pick(save.haptics, sidecar.haptics, true),
    largeHud: pick(save.largeHud, sidecar.largeHud, false),
    reducedChoice: choice,
    reducedMotion: choice !== null ? choice
      : !!(save.reducedMotion || osReduced)
  };
};
/* Haptic pattern for one coalesced event group, or null = stay
   silent. Pure: caller feature-detects navigator.vibrate.
   Gates: setting off, reduced motion (sensory load is motion too),
   silent groups (shield absorbed the hit), and menu modes — never
   vibrate in ready/paused idle. 'over' is allowed so the final
   hit/bank of a run still lands. Patterns are short and distinct:
   join = one soft tick scaled by dancers joined, bank = rising
   double/triple, hit = long rough double, blast = one thump,
   on-beat = crisp double so muted players can feel the beat hit. */
globalThis.BR.hapticPattern = function (type, opts) {
  opts = opts || {};
  if (opts.enabled === false || opts.reducedMotion || opts.silent) return null;
  if (opts.mode === 'ready' || opts.mode === 'paused') return null;
  var n = Math.max(1, Math.floor(opts.count || 1));
  switch (type) {
    case 'join': return [10 + Math.min(10, n * 2)];
    case 'bank': return (opts.amount || 0) >= 15
      ? [20, 45, 35, 45, 20] : [18, 40, 28];
    case 'hit': return [40, 35, 55];
    case 'blast': return opts.onBeat ? [16, 35, 24] : [20];
    case 'onbeat': return [16, 35, 24];
    default: return null;
  }
};
/* Settings strip rects (main-drawn interim until render owns a
   settings row): bottom thumb zone on home + pause, clear of every
   render button (home quiet row ends y=874, pause EXIT ends y=672),
   hidden under shop/screen/how-to overlays. Ids are the contract
   render should reuse: 'haptics' | 'reducedMotion' | 'largeHud'. */
globalThis.BR.a11ySettingsRects = function (state) {
  state = state || {};
  if (state.mode !== 'ready' && state.mode !== 'paused') return [];
  if (state.showShop || state.screen || state.showHowTo) return [];
  var ids = ['haptics', 'reducedMotion', 'largeHud'], out = [];
  for (var i = 0; i < ids.length; i++) {
    out.push({ id: ids[i], x: 24 + i * 166, y: 884, w: 158, h: 56 });
  }
  return out;
};
/* Visual beat cue for muted / reduced-motion play (render's blast
   ring pulse is disabled under reduced motion, leaving no beat
   signal when muted too). Ring contracts onto the DHOL button and
   brightens as the beat arrives; unknown phase (0.5) stays faint —
   never fake a beat. Pure. */
globalThis.BR.beatIndicator = function (phase) {
  var ph = isFinite(phase) ? ((phase % 1) + 1) % 1 : 0.5;
  var d = Math.min(ph, 1 - ph); // 0 on the beat, 0.5 furthest away
  var close = 1 - d / 0.5;
  return { alpha: 0.15 + 0.65 * close * close,
    ringScale: 1.38 - 0.38 * close, near: d < 0.12 };
};
(function () {
  if (typeof document === 'undefined') return;
  var BR = globalThis.BR;
  var W = 540, H = 960;
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');

  var storage = null;
  try { storage = window.localStorage; } catch (e) { storage = null; }
  var save = BR.loadSave(storage);
  if (save.difficulty !== 'chill' && save.difficulty !== 'dhamaka') save.difficulty = 'baraat';
  if (!('lastRun' in save)) save.lastRun = null;
  /* A11y settings: sidecar mirror until save.js canonicalizes
     haptics/largeHud (see resolveA11ySettings). */
  var A11Y_KEY = 'baraat-run-a11y-v1';
  var sidecar = {};
  try { sidecar = JSON.parse(storage.getItem(A11Y_KEY) || '{}') || {}; }
  catch (e) { sidecar = {}; }
  var motionQuery = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var a11y = BR.resolveA11ySettings(save, sidecar,
    !!(motionQuery && motionQuery.matches));
  save.haptics = a11y.haptics;
  save.largeHud = a11y.largeHud;
  var reduced = a11y.reducedMotion;
  function persistA11y() {
    BR.persistSave(storage, save); // canonical fields (muted/reduced/…)
    try {
      storage.setItem(A11Y_KEY, JSON.stringify({ haptics: !!save.haptics,
        largeHud: !!save.largeHud, reducedMotion: a11y.reducedChoice }));
    } catch (e) { /* storage full/blocked: in-session choice still holds */ }
  }
  /* Screen-reader status line (index.html aria-live). Announce only
     real changes — mode, coach line, settings, difficulty. */
  var statusEl = document.getElementById('a11y-status');
  function announce(msg) { if (statusEl && msg) statusEl.textContent = msg; }

  var audio = BR.createAudio();
  audio.setMuted(!!save.muted);
  var particles = BR.createParticles(reduced);
  var floaters = []; // {x,y,text,t,color,size}
  var shake = 0;
  var hitStopT = 0; // phase7: brief sim freeze from event.feel
  var frameNo = 0;
  var overHandled = false;   // applyRunToSave exactly once per run end
  var resumeGraceT = 0;      // 0.5s slow-mo after resume (see resumeGame)
  var pendingBlast = false;  // blast edge queued for the next stepGame
  var pendingBlastPhase = 0.5; // phase judged for that blast (press time)
  var toasts = []; // achievement/daily toasts, survive state swaps
  function toast(title, desc) { toasts.push({ title: title, desc: desc || '', t: 0 });
    if (toasts.length > 8) toasts.shift(); }
  function lastRunOf(stats) {
    return { distance: stats.distance || 0, banked: stats.banked || 0,
      coins: stats.coins || 0, maxLine: stats.maxLine || 0,
      venues: stats.venues || 0, daily: !!stats.daily,
      dateKey: stats.dateKey || null, city: stats.city || save.city,
      tier: stats.tier || null, character: stats.character || null };
  }
  function festivalNow() { try { return BR.festivalFor(BR.istDateKey(), save.festival) || null; }
    catch (e) { return null; } }

  function beatPhase() {
    if (audio && typeof audio.beatPhase === 'function') {
      try { var p = audio.beatPhase(); if (isFinite(p)) return ((p % 1) + 1) % 1; } catch (e) {}
    }
    return 0.5; // unknown phase = safely off-beat, never fake an on-beat
  }
  function beatPulse() {
    if (audio && typeof audio.beatPulse === 'function') {
      try { var p = audio.beatPulse(); if (isFinite(p)) return Math.max(0, Math.min(1, p)); } catch (e) {}
    }
    var ph = beatPhase();
    return Math.max(0, 1 - Math.min(ph, 1 - ph) / 0.25); // decay from the beat
  }

  function newState(params) {
    params = params || {};
    var tut = params.tutorial != null ? params.tutorial : !save.tutorialDone;
    var opts = { seed: params.seed != null ? params.seed
        : (Date.now() % 2147483647) >>> 0,
      tutorial: tut, difficulty: save.difficulty,
      daily: params.daily || null, city: save.city || 'mumbai',
      festival: festivalNow() };
    var s = BR.createGame(opts);
    BR.startRun(s, save, opts);
    s.difficulty = save.difficulty;
    s.showShop = false; s.shopTab = 'character'; s.shopMsg = null;
    s.shopFlash = null; s.shopShake = null; s.screen = null; s.toasts = toasts;
    if (BR.spawnAhead) BR.spawnAhead(s);
    return s;
  }
  var state = newState();
  state.mode = 'ready';
  if (save.lastRun) state.lastRun = save.lastRun;

  /* ---------- run lifecycle: start / restart / pause / resume / exit ---- */
  function startPlaying(daily) {
    audio.ensure();
    // Restart mid-run credits earned rewards once, same as exit (Play
    // from menu / Run Again from results: nothing uncredited to lose).
    if ((state.mode === 'playing' || state.mode === 'paused' || state.mode === 'revive') &&
        BR.shouldCreditRun(state.mode, overHandled, BR.runStats(state))) {
      creditRun(BR.runStats(state), true);
    }
    // guarantees the menu-selected difficulty and no stuck state, no reload.
    state = daily ? newState({ seed: BR.dailySeed(daily), tutorial: false, daily: daily })
      : newState();
    state.mode = 'playing';
    overHandled = false;
    resumeGraceT = 0;
    pendingBlast = false; pendingBlastPhase = 0.5;
    endDrag();
    audio.play('click');
  }

  function pauseGame() {
    if (state.mode !== 'playing') return false;
    var ok = (typeof BR.pauseGame === 'function') ? BR.pauseGame(state) : false;
    if (!ok && state.mode === 'playing') state.mode = 'paused'; // contract fallback
    if (state.mode === 'paused') { endDrag(); pendingBlast = false; pendingBlastPhase = 0.5; return true; }
    return false;
  }
  function resumeGame() {
    if (state.mode !== 'paused') return false;
    state.showHowTo = false;
    var ok = (typeof BR.resumeGame === 'function') ? BR.resumeGame(state) : false;
    if (!ok && state.mode === 'paused') state.mode = 'playing'; // contract fallback
    if (state.mode !== 'playing') return false;
    resumeGraceT = 0.5;
    last = performance.now();
    audio.play('click');
    return true;
  }
  function togglePause() {
    if (state.mode === 'playing') pauseGame();
    else if (state.mode === 'paused') resumeGame();
  }

  /* Exit to menu. Rewards semantics: already-earned run coins/missions/
     best are credited exactly once here if the run never reached game
     over (creditRun's once-flag); exiting from results ('over', already
     credited) or from the menu credits nothing again. lastRun is shown
     on the Stats screen either way; tutorialDone persists once bank + blast-teach window done. */
  function exitToMenu() {
    var mode = state.mode, stats = null;
    if (typeof BR.exitToMenu === 'function') {
      try { stats = BR.exitToMenu(state); } catch (e) { stats = null; }
    }
    if (!stats && typeof BR.runStats === 'function') {
      try { stats = BR.runStats(state); } catch (e) { stats = null; }
    }
    if (BR.shouldCreditRun(mode, overHandled, stats)) {
      creditRun(stats, true);
    } else {
      if (stats) {
        save.lastRun = lastRunOf(stats);
        if (stats.tutorialDone === true) save.tutorialDone = true; // bank + blast-teach window (logic runStats)
      }
      BR.persistSave(storage, save);
    }
    // Clean ready menu: fresh backdrop, lastRun re-attached. overHandled
    // stays set until startPlaying — a second exit cannot re-credit.
    state = newState();
    state.mode = 'ready';
    state.showHowTo = false;
    state.showShop = false; state.screen = null;
    state.coach = null;
    if (save.lastRun) state.lastRun = save.lastRun;
    resumeGraceT = 0;
    pendingBlast = false; pendingBlastPhase = 0.5;
    endDrag();
    audio.play('click');
  }

  function setDifficulty(name) {
    if (name !== 'chill' && name !== 'baraat' && name !== 'dhamaka') return;
    save.difficulty = name;
    state.difficulty = name;
    BR.persistSave(storage, save);
    audio.play('click');
    // The pill cycles, so overshoot is easy: say what was picked and
    // what it changes, every time.
    floater(W / 2, 820, BR.difficultyBlurb(name), '#FFB627', 26);
    announce('Difficulty: ' + BR.difficultyBlurb(name));
  }

  /* ---------- sizing: fit 540x960, DPR cap 1.5 ---------- */
  var view = { w: W, h: H, t: 0, scale: 1, save: save, beatPulse: 0, beatPhase: 0.5, reducedMotion: reduced,
    pressedId: null, pressedAt: -9,
    /* A11y contract for render: hudScale multiplies HUD/coach font
       sizes (1.25 = large text), largeHud/haptics mirror settings. */
    hudScale: save.largeHud ? 1.25 : 1, largeHud: !!save.largeHud,
    haptics: !!save.haptics };
  function syncA11yView() {
    view.reducedMotion = reduced;
    view.largeHud = !!save.largeHud;
    view.hudScale = save.largeHud ? 1.25 : 1;
    view.haptics = !!save.haptics;
    if (particles) particles.reduced = reduced; // live, no reload
    if (reduced) shake = 0;
  }
  /* Haptics: feature-detected, guarded, throttled per type so a
     dancer stream cannot turn into a constant buzz. */
  var lastBuzzAt = {};
  function vibrate(pattern) {
    try {
      if (typeof navigator !== 'undefined' &&
          typeof navigator.vibrate === 'function' && !document.hidden) {
        navigator.vibrate(pattern);
      }
    } catch (e) { /* unsupported/blocked: haptics are best-effort */ }
  }
  function buzz(type, g) {
    var pattern = BR.hapticPattern(type, { enabled: !!save.haptics,
      reducedMotion: reduced, mode: state.mode, silent: !!(g && g.silent),
      count: g && g.count, amount: g && g.amount, onBeat: !!(g && g.onBeat) });
    if (!pattern) return;
    var now = performance.now();
    var gap = type === 'join' ? 120 : 70;
    if (now - (lastBuzzAt[type] || -1e9) < gap) return;
    lastBuzzAt[type] = now;
    vibrate(pattern);
  }
  function toggleSetting(id) {
    if (id === 'haptics') {
      save.haptics = !save.haptics;
      persistA11y(); syncA11yView();
      var msg = save.haptics
        ? (reduced ? 'Buzz on, but Less motion keeps it quiet'
                   : 'Buzz on — feel joins, banks and hits')
        : 'Buzz off';
      floater(W / 2, 820, msg, '#FFB627', 26); announce(msg);
      // Explicit user action (not menu idle): one confirm tick so
      // turning buzz on proves it works. Reduced motion still wins.
      if (save.haptics && !reduced) vibrate(12);
    } else if (id === 'reducedMotion') {
      a11y.reducedChoice = !reduced;
      reduced = a11y.reducedChoice;
      save.reducedMotion = reduced;
      persistA11y(); syncA11yView();
      var rmsg = reduced ? 'Less motion on — calmer street, no buzz'
                         : 'Less motion off';
      floater(W / 2, 820, rmsg, '#FFB627', 26); announce(rmsg);
    } else if (id === 'largeHud') {
      save.largeHud = !save.largeHud;
      persistA11y(); syncA11yView();
      var lmsg = save.largeHud ? 'Big text on' : 'Big text off';
      floater(W / 2, 820, lmsg, '#FFB627', 26); announce(lmsg);
    }
    audio.play('click');
  }
  if (motionQuery && motionQuery.addEventListener) {
    motionQuery.addEventListener('change', function (ev) {
      if (a11y.reducedChoice !== null) return; // explicit choice wins
      reduced = !!(save.reducedMotion || ev.matches);
      syncA11yView();
    });
  }
  /* Cached canvas rect: pointermove must never read layout
     (getBoundingClientRect per move can force reflow mid-drag).
     Refreshed on resize and on pointerdown (fresh for tap/button
     hit-tests); the body is fixed/no-scroll so it cannot drift
     during a drag. */
  var canvasRect = null;
  var dprCap = 1.5, frameEma = 16, qualityStep = 0; // phase7 adaptive quality
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    var scale = Math.max(0.01, Math.min(window.innerWidth / W, window.innerHeight / H));
    canvas.style.width = Math.floor(W * scale) + 'px';
    canvas.style.height = Math.floor(H * scale) + 'px';
    canvas.width = Math.round(W * scale * dpr);
    canvas.height = Math.round(H * scale * dpr);
    view.scale = scale * dpr;
    canvasRect = canvas.getBoundingClientRect();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () {
    resize(); setTimeout(resize, 60); // dims may settle after the event
  });
  resize();

  function toLogical(ev) {
    var r = canvasRect || canvas.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width * W, y: (ev.clientY - r.top) / r.height * H };
  }

  /* ---------- input: relative one-thumb drag vs tap blast + keys ------- */
  var input = { steer: 0, targetX: null, blast: false, beatPhase: 0.5 };
  var drag = null; // {pointerId,startX,startY,startPlayerX,startT,moved}
  var keys = {};

  // phase: captured at pointerdown for taps; omitted (DHOL button /
  // Space) = judged right now, at press. Either way press-time.
  function queueBlast(phase) {
    if (state.mode !== 'playing') return;
    view.pressedId = 'blast'; view.pressedAt = performance.now() / 1000;
    pendingBlast = true;
    pendingBlastPhase = isFinite(phase) ? ((phase % 1) + 1) % 1 : beatPhase();
    // Pre-integration fallback feedback only: once logic owns the blast it
    if (typeof BR.dholBlast !== 'function') {
      audio.play('blast');
      BR.burst(particles, state.player.x, 700, 'blast');
    }
  }

/* ---------- coin shop (Baraat Bazaar) ------------------------------- */ function shopNow(){return performance.now()/1000;}
function shopSay(msg,kind){ state.shopMsg=msg;state.shopMsgKind=kind;state.shopMsgT=shopNow(); } function cardCentre(id){
var btns=BR.uiButtons?BR.uiButtons(state,view):[]; for(var i=0;i<btns.length;i++){
if(btns[i].id===id)return{x:btns[i].x+btns[i].w/2,y:btns[i].y}; } return{x:W/2,y:420}; }
function syncLook(){// menu hero/preview reflect the save immediately
if(typeof BR.loadout!=='function')return; try{ var lo=BR.loadout(save); state.character=lo.character;state.dholSkin=lo.dhol;
state.outfit=lo.outfit;state.shopTheme=lo.theme;state.loadout=lo; }catch(e){/* render falls back to save.shop directly */} }
function openShop(){ if(state.mode!=='ready'&&state.mode!=='over')return; state.showShop=true;
if(!state.shopTab)state.shopTab='character'; state.shopMsg=null; audio.play('click'); } function closeShop(){
state.showShop=false;state.shopMsg=null; syncLook(); audio.play('click'); } function buyShopItem(id){
var item=(typeof BR.shopItem==='function')?BR.shopItem(id):null; var res=(typeof BR.buyItem==='function')
?BR.buyItem(save,id):{ok:false,reason:'unavailable'}; var name=item?item.name:id; if(res.ok){
if(item&&item.cat!=='upgrade'&&typeof BR.equipItem==='function'){
BR.equipItem(save,id);// auto-equip fresh cosmetics/characters
} if(BR.checkAchievements){(BR.checkAchievements(save)||[]).forEach(function(a){
toast('Trophy: '+a.name,a.desc+'  +'+a.reward+' coins');});}
BR.persistSave(storage,save); syncLook(); state.shopFlash={id:id,t0:shopNow()};
var c=cardCentre((item&&item.cat==='upgrade'?'buy_':'equip_')+id); burst(c.x,c.y,'coin');burst(c.x,c.y-30,'confetti');
audio.play('coin');audio.play('gate'); if(item&&item.cat==='upgrade'){ shopSay(name+' upgraded to level '+res.level+'!','ok');
floater(c.x,c.y-56,'LEVEL '+res.level+'!','#FFB627',30); }else{ shopSay(name+' unlocked and equipped!','ok');
floater(c.x,c.y-56,'Unlocked!','#FFB627',32); } }else{ state.shopShake={id:id,t0:shopNow()};
audio.play('hit');// buzz: denied
if(res.reason==='insufficient-coins'){ var need=Math.max(1,(res.price||0)-Math.floor(save.coins||0));
shopSay('Need '+need+' more coins for '+name+'.','err'); }else if(res.reason==='max-level'){
shopSay(name+' is already at MAX level.','err'); }else if(res.reason==='already-owned'){
shopSay(name+' is already yours — tap Equip.','err'); }else{ shopSay('That item is not available right now.','err'); } } }
function equipShopItem(id){ var item=(typeof BR.shopItem==='function')?BR.shopItem(id):null;
var ok=(typeof BR.equipItem==='function')&&BR.equipItem(save,id); if(ok){ BR.persistSave(storage,save); syncLook();
state.shopFlash={id:id,t0:shopNow()}; var c=cardCentre('equip_'+id); burst(c.x,c.y-20,'petal'); audio.play('click');
shopSay((item?item.name:id)+' equipped!','ok'); }else{ state.shopShake={id:id,t0:shopNow()}; audio.play('hit');
shopSay('Buy it first, then equip it.','err'); } }function shareData(){ var stats=state.lastRun||save.lastRun||{};
return BR.shareCardData(stats,save,{dateKey:stats.dateKey||BR.istDateKey(),
daily:!!stats.daily,city:stats.city||save.city,character:stats.character}); }
function shareSaveImage(){ var data=shareData();
var cv=document.createElement('canvas'); cv.width=1080; cv.height=1350;
BR.drawShareCard(cv.getContext('2d'),1080,1350,data);
var name='baraat-run-'+data.dateKey+'.png';
function download(blob){ var a=document.createElement('a');
a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a);
a.click(); setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},400);
floater(W/2,760,'Card saved!','#7FE3D4',30); }
if(cv.toBlob){ cv.toBlob(function(blob){
if(!blob){ floater(W/2,760,'Could not make the card','#FF8FA3',28); return; }
try{ var file=new File([blob],name,{type:'image/png'});
if(navigator.canShare&&navigator.canShare({files:[file]})&&navigator.share){
navigator.share({files:[file],text:BR.shareText(data)}).catch(function(err){
// Cancelling the share sheet must not trigger a surprise download.
if(!err||err.name!=='AbortError')download(blob);});
return; } }catch(e){} download(blob); },'image/png'); }
else floater(W/2,760,'Image save not supported here','#FF8FA3',28);
audio.play('gate'); }
function shareCopyText(){ var txt=BR.shareText(shareData());
function done(){ floater(W/2,760,'Copied - paste it anywhere!','#7FE3D4',28); }
function failed(){ floater(W/2,760,'Copy failed - try SAVE IMAGE','#FF8FA3',28); }
if(navigator.share&&!navigator.clipboard){ navigator.share({text:txt}).then(done).catch(function(){}); }
else if(navigator.clipboard&&navigator.clipboard.writeText){
navigator.clipboard.writeText(txt).then(done).catch(failed); }
else failed(); audio.play('click'); }
function pressButton(id){ audio.ensure();
view.pressedId=id;view.pressedAt=shopNow();// render press feedback
if(id.indexOf('buy_')===0){if(state.showShop)buyShopItem(id.slice(4));return;}
if(id.indexOf('equip_')===0){if(state.showShop)equipShopItem(id.slice(6));return;} if(id.indexOf('city_')===0){ var cid=id.slice(5);
if(BR.equipCity&&BR.equipCity(save,cid)){ BR.persistSave(storage,save);
state.city=cid; audio.play('gate'); floater(W/2,760,'Welcome to '+
((BR.cityById(cid)||{}).name||cid)+'!','#FFB627',32); }
else{ audio.play('hit'); var cty=BR.cityById?BR.cityById(cid):null;
floater(W/2,760,'Bank '+(cty?cty.unlockBanked:0)+' dancers total to unlock','#FFF3D6',26); }
return; }
if(id.indexOf('shopTab_')===0){
if(state.showShop){state.shopTab=id.slice(8);state.shopMsg=null;audio.play('click');} return; } switch(id){
case'shop':openShop();break; case'shopBack':closeShop();break;
case'daily':case'city':case'stats':case'achievements':case'share':
state.screen=id;audio.play('click');break;
case'screenBack':state.screen=state.screen==='achievements'?'stats':null;audio.play('click');break;
case'dailyPlay':startPlaying(BR.istDateKey());break;
case'shareSave':shareSaveImage();break;
case'shareCopy':shareCopyText();break;
case'festivalCycle':{ var order=['auto','diwali','holi','monsoon','off'];
save.festival=order[(order.indexOf(save.festival||'auto')+1)%order.length];
state.festival=festivalNow(); BR.persistSave(storage,save); audio.play('click');
floater(W/2,760,'Festival: '+save.festival.toUpperCase(),'#FFB627',28); break; } case'start':startPlaying();break;
case'again':case'restart':startPlaying(state.daily?
(typeof state.daily==='string'?state.daily:BR.istDateKey()):null);break;
case'pause':pauseGame();audio.play('click');break; case'resume':resumeGame();break; case'exit':case'menu':exitToMenu();break;
case'blast':queueBlast();break; case'diffChill':setDifficulty('chill');break; case'diffBaraat':setDifficulty('baraat');break;
case'diffDhamaka':setDifficulty('dhamaka');break; case'difficulty':setDifficulty(BR.nextDifficulty(save.difficulty));break; case'revive':BR.revive(state);break;// 'revive' event drained next frame = sound once, not twice
case'skip':if(BR.declineRevive(state)){handleOver();drainEvents();}break;// decline = game over: credit rewards now, stepGame never runs again case'mute': save.muted=!save.muted;audio.setMuted(save.muted);
BR.persistSave(storage,save);audio.play('click');
floater(W/2,820,save.muted?'Sound off — watch the DHOL ring for the beat':'Sound on','#FFB627',26);
announce(save.muted?'Sound off':'Sound on'); break;
case'haptics':case'reducedMotion':case'largeHud':toggleSetting(id);break;
case'howto':state.showHowTo=true;audio.play('click');break;
case'closeHowto':
// the pause overlay if paused, else the menu/results. Mode untouched.
state.showHowTo=false;audio.play('click'); break; } }  function buttonAt(p) {
    var btns = BR.uiButtons ? BR.uiButtons(state, view) : [];
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return b.id;
    }
    return null;
  }
  function hasButton(id) {
    var btns = BR.uiButtons ? BR.uiButtons(state, view) : [];
    for (var i = 0; i < btns.length; i++) if (btns[i].id === id) return true;
    return false;
  }

  canvas.addEventListener('pointerdown', function (ev) {
    ev.preventDefault();
    audio.ensure();
    canvasRect = canvas.getBoundingClientRect(); // fresh for hit-tests
    var p = toLogical(ev);
    var strip = BR.a11ySettingsRects(state);
    for (var si = 0; si < strip.length; si++) {
      var sb = strip[si];
      if (p.x >= sb.x && p.x <= sb.x + sb.w && p.y >= sb.y && p.y <= sb.y + sb.h) {
        pressButton(sb.id); return;
      }
    }
    var id = buttonAt(p);
    if (state.mode === 'playing') {
      if (id === 'pause' || id === 'mute' || id === 'blast' || id === 'closeHowto') {
        pressButton(id); return;
      }
      if (drag) return; // one steering thumb at a time
      drag = {
        pointerId: ev.pointerId, startX: p.x, startY: p.y,
        startPlayerX: state.player.x, startT: performance.now(), moved: 0,
        beatPhase: beatPhase() // judged here if this resolves as a tap
      };
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}
      return;
    }
    if (id) { pressButton(id); return; }
    if (state.mode === 'paused' && !hasButton('resume')) resumeGame();
  });
  /* Passive: steering never preventDefaults (touch-action:none in
     CSS already owns the gesture), so the browser need not wait on
     this handler before scrolling/compositing. Coalesced events
     give the freshest sample the hardware reported, not just the
     one aligned to this frame — lower perceived steer latency. */
  canvas.addEventListener('pointermove', function (ev) {
    if (!drag || ev.pointerId !== drag.pointerId || state.mode !== 'playing') return;
    var samples = (typeof ev.getCoalescedEvents === 'function')
      ? ev.getCoalescedEvents() : null;
    if (!samples || !samples.length) samples = [ev];
    for (var i = 0; i < samples.length; i++) {
      var p = toLogical(samples[i]);
      var dx = p.x - drag.startX, dy = p.y - drag.startY;
      drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
      if (i === samples.length - 1) {
        input.targetX = drag.startPlayerX + dx * 1.15; // relative one-thumb steer
      }
    }
  }, { passive: true });
  function endDrag() { drag = null; input.targetX = null; }
  canvas.addEventListener('pointerup', function (ev) {
    if (!drag || ev.pointerId !== drag.pointerId) return;
    var wasDrag = drag;
    // Final lift position counts toward tap-vs-drag: a quick flick
    // with no delivered pointermove is still a drag, not a blast.
    var p = toLogical(ev);
    wasDrag.moved = Math.max(wasDrag.moved,
      Math.hypot(p.x - wasDrag.startX, p.y - wasDrag.startY));
    endDrag();
    var tapPhase = BR.tapBeatPhase(wasDrag.beatPhase, wasDrag.moved,
      performance.now() - wasDrag.startT);
    if (state.mode === 'playing' && tapPhase !== null) queueBlast(tapPhase);
  });
  /* No long-press callout / context menu / pinch-zoom hijack on the
     play surface (menus keep browser zoom: viewport no longer bans
     it, touch-action:none is scoped to the canvas). */
  canvas.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
  canvas.addEventListener('gesturestart', function (ev) { ev.preventDefault(); });
  canvas.addEventListener('pointercancel', function (ev) {
    if (drag && ev.pointerId === drag.pointerId) endDrag(); // never a blast
  });
  canvas.addEventListener('pointerleave', function (ev) {
    if (drag && ev.pointerId === drag.pointerId && !ev.buttons) endDrag();
  });

  window.addEventListener('keydown', function (ev) {
    keys[ev.key] = true;
    var k = ev.key;
    if (k === ' ' || k === 'Spacebar') {
      ev.preventDefault(); // no page scroll
      if (ev.repeat) return;
      audio.ensure();
      if (state.showShop || state.screen) { /* menu screen open */ }
      else if (state.mode === 'playing') queueBlast();
      else if (state.mode === 'ready' || state.mode === 'over') startPlaying();
      else if (state.mode === 'paused') resumeGame();
      else if (state.mode === 'revive') pressButton('revive');
    } else if (k === 'Enter') {
      if (ev.repeat) return;
      audio.ensure();
      if (state.showShop || state.screen) { /* menu screen open */ }
      else if (state.mode === 'ready' || state.mode === 'over') startPlaying();
      else if (state.mode === 'paused') resumeGame();
      else if (state.mode === 'revive') pressButton('revive');
    } else if (k === 'Escape' || k === 'p' || k === 'P') {
      if (state.showHowTo) state.showHowTo = false;
      else if (state.screen) state.screen = state.screen === 'achievements' ? 'stats' : null;
      else if (state.showShop) closeShop();
      else togglePause();
    } else if (k === 'm' || k === 'M') {
      pressButton('mute');
    } else if (k === 'v' || k === 'V') {
      if (!ev.repeat) pressButton('haptics');
    } else if (k === 'r' || k === 'R') {
      if (!ev.repeat) pressButton('reducedMotion');
    } else if (k === 't' || k === 'T') {
      if (!ev.repeat) pressButton('largeHud');
    } else if (k === 'h' || k === 'H') {
      if (state.mode !== 'playing' && !state.showShop) state.showHowTo = !state.showHowTo;
    } else if (k.indexOf('Arrow') === 0) {
      ev.preventDefault(); // steer keys never scroll the page
    }
  });
  window.addEventListener('keyup', function (ev) { keys[ev.key] = false; });

  document.addEventListener('visibilitychange', function () {
    if (audio.setHidden) audio.setHidden(document.hidden); // menu groove stops too
    if (document.hidden) pauseGame(); // auto-pause via BR.pauseGame if present
    last = performance.now();
  });
  window.addEventListener('blur', function () {
    keys = {}; endDrag(); pauseGame();
  });

  /* ---------- events -> audio / particles / floaters ------------------- */
  function floater(x, y, text, color, size, world) {
    text = String(text || '').replace(/[\u2600-\u27BF\uFE0F\uD83C-\uDBFF\uDC00-\uDFFF]/g, '')
      .replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (floaters.length > 14) floaters.shift();
    floaters.push({ x: x, y: y, text: text, t: 0, color: color || '#FFF3D6', size: size || 30, world: !!world, life: world ? 0.9 : 1.25 });
  }
  function burst(x, y, kind) { try { BR.burst(particles, x, y, kind); } catch (e) {} }
  // Events carry only {type,x,y,text,amount} (+kind/level/onBeat if logic
  // adds them); derive kind from text so audio gets its params either way.
  function kindOf(g, gate) {
    if (g.kind) return g.kind;
    var t = g.text || '';
    if (/CHAI/i.test(t)) return 'chai';
    if (/DJ/i.test(t)) return 'dj';
    if (/SHIELD/i.test(t)) return 'shield';
    if (/COINS AT VENUE/i.test(t)) return 'coins';
    if (/DANCERS/i.test(t)) return 'dancers';
    if (/MAGNET|GARLAND/i.test(t)) return gate ? 'magnet' : 'garland';
    return gate ? 'dancers' : 'garland';
  }
  var SFX_PRIORITY = { bank: 0, over: 1, blast: 2, hit: 3, revive: 4, tier: 5,
    gate: 6, shield: 7, pickup: 8, onbeat: 9, join: 10, wah: 11 };
  function drainEvents() {
    var groups = BR.coalesceEvents(state.events || []);
    state.events = [];
    groups.sort(function (a, b) {
      return (SFX_PRIORITY[a.type] != null ? SFX_PRIORITY[a.type] : 12) -
             (SFX_PRIORITY[b.type] != null ? SFX_PRIORITY[b.type] : 12);
    });
    var sfx = 0; // cap simultaneous SFX per frame; visuals still show
    if (!reduced) groups.forEach(function (g) { var f = g.evs[0] && g.evs[0].feel;
      if (f && f.hitStopMs) hitStopT = Math.max(hitStopT, Math.min(120, f.hitStopMs) / 1000); });
    function play(name, opt) { if (sfx < 4) { sfx++; audio.play(name, opt); } }
    var px = state.player ? state.player.x : W / 2;
    groups.forEach(function (g) {
      var e = g.evs[0];
      var sp = (typeof e.x === 'number' && typeof e.y === 'number')
        ? BR.worldToScreen(state, e.x, e.y) : { x: W / 2, y: 420 };
      switch (g.type) {
        case 'join': { // N joins = one pitched sound + <=3 bounded bursts
          buzz('join', g);
          play('join', { n: state.line.length, amount: g.count, count: g.count, line: state.line.length });
          var step = Math.max(1, Math.floor(g.evs.length / 3));
          for (var i = 0; i < g.evs.length; i += step) {
            var jp = BR.worldToScreen(state, g.evs[i].x, g.evs[i].y);
            burst(jp.x, jp.y, 'petal');
          }
          if (g.text) floater(sp.x, sp.y - 40, g.text, '#FFB627', 30, true);
          break;
        }
        case 'hit': // hit+shed coalesced; silent when a shield absorbed it
          buzz('hit', g); // silent group = shield absorbed it, no buzz
          if (!g.silent) {
            play('hit', { amount: g.amount });
            burst(sp.x, sp.y, 'splash'); burst(sp.x, sp.y, 'dust');
            if (!reduced) shake = Math.max(shake, ((e.feel && e.feel.trauma) || 0.75) * 10);
          }
          if (g.text) floater(sp.x, sp.y - 50, g.text, '#FFF3D6', 30, true);
          break;
        case 'bank': { // venue+bank+coin+street = ONE celebration/sound
          buzz('bank', g);
          play('bank', { amount: g.amount, coins: g.coinAmount, street: g.streetAmount });
          var big = g.amount >= 15;
          burst(W / 2, 300, 'firework');
          burst(W / 2 - 130, 380, 'confetti');
          burst(W / 2 + 130, 380, 'coin');
          if (big) {
            burst(W / 2, 240, 'confettiRain'); burst(W / 2, 340, 'ring');
            if (!reduced) shake = Math.max(shake, ((e.feel && e.feel.trauma) || 0.62) * 10);
          }
          floater(W / 2, 330, g.text || ('+' + g.amount + ' banked!'), '#FFB627', big ? 38 : 30);
          if (g.streetAmount) floater(W / 2, 250, 'STREET ' + g.streetAmount, '#7FE3D4', 34);
          // First bank = tutorial core loop learned: persist immediately,
          // not only at game over (a quit here must not replay tutorial).
          if (!save.tutorialDone && state.tutorial && state.tutorial.active &&
              BR.runStats && BR.runStats(state).tutorialDone) {
            save.tutorialDone = true; BR.persistSave(storage, save);
          }
          break;
        }
        case 'street': // standalone (no bank): visual only, no 2nd celebration
          floater(W / 2, 250, g.text || ('Street ' + g.amount), '#7FE3D4', 34);
          break;
        case 'pickup':
          if (!g.silent) {
            play('pickup', { kind: kindOf(g, false), amount: g.amount });
            burst(sp.x, sp.y, kindOf(g, false) === 'chai' ? 'heart' : 'petal');
          }
          if (g.text && !g.silent) floater(sp.x, sp.y - 44, g.text, '#7FE3D4', 30, true);
          break;
        case 'shield':
          if (!g.silent) play('shield', { kind: 'shield', amount: g.amount });
          burst(px, 700, 'ring'); burst(sp.x, sp.y, 'spark');
          if (!g.silent) floater(px, 620, g.text || 'SHIELD!', '#4CC9F0', 32);
          break;
        case 'blast': // onbeat folded in: blast accent carries it
          buzz('blast', g); // on-beat blast = crisper double-pulse
          play('blast', { amount: g.amount, onBeat: g.onBeat });
          burst(sp.x, sp.y, 'blast'); burst(sp.x, sp.y, 'ring');
          if (!reduced) shake = Math.max(shake, ((g.evs[0].feel && g.evs[0].feel.trauma) || 0.38) * 10);
          if (g.onBeat) {
            burst(px, 700, 'spark');
            floater(px, 610, 'ON BEAT!', '#FFB627', 36);
          } else if (g.text) floater(sp.x, sp.y - 60, g.text, '#FFB627', 30, true);
          break;
        case 'onbeat': // standalone only (blast case folds it in above)
          buzz('onbeat', g);
          play('onbeat', { amount: g.amount, combo: (state.player && state.player.onBeatStreak) || 1 });
          burst(px, 700, 'spark'); burst(px, 700, 'ring');
          floater(px, 610, g.text || 'ON BEAT!', '#FFB627', 36);
          break;
        case 'gate':
          play('gate', { kind: kindOf(g, true), amount: g.amount });
          burst(sp.x, sp.y, 'confetti'); burst(sp.x, sp.y, 'spark');
          floater(sp.x, sp.y - 50, g.text || 'GATE!', '#7FE3D4', 32, true);
          break;
        case 'combo':
          if (g.text) floater(sp.x, sp.y - 56, g.text, '#FFB627', 30, true);
          break;
        case 'tier':
          play('tier', { level: g.level || g.amount || 1, amount: g.amount });
          burst(W / 2, 300, 'confettiRain'); burst(px, 700, 'ring');
          floater(W / 2, 300, g.text || 'FULL BARAAT!', '#EF476F', 40);
          break;
        case 'wah': // nearmiss+wah coalesced
          play('wah', { n: g.amount || (state.player && state.player.nearCombo) || 1, amount: g.amount });
          if (g.text) floater(sp.x, sp.y - 56, g.text, '#FFB627', 30, true);
          break;
        case 'coin': // standalone coin: visual only (bank coin folded in)
          burst(sp.x, sp.y, 'coin');
          if (g.text) floater(sp.x, sp.y - 40, g.text, '#FFB627', 24, true);
          break;
        case 'revive':
          play('revive', { amount: g.amount });
          burst(W / 2, 620, 'confetti');
          break;
        case 'over': play('over', { amount: g.amount }); break;
        default: break; // coach etc: banner is render's job
      }
    });
  }

  /* Credit a finished/abandoned run exactly once (overHandled once-flag,
     reset only by startPlaying). Shared by game over, decline-revive
     and exit-to-menu so no path loses or double-pays rewards. */
  function creditRun(stats, voluntary) {
    if (overHandled) return false;
    overHandled = true;
    var prevBest = save.best ? { distance: save.best.distance || 0,
      banked: save.best.banked || 0, line: save.best.line || 0 } : null;
    var dailyRes = null, extraCoins = 0;
    if ((stats.daily || stats.dateKey) && BR.recordDailyResult &&
        BR.dailyCounts(stats, voluntary)) {
      try { dailyRes = BR.recordDailyResult(save, stats,
        stats.dateKey || BR.istDateKey()); } catch (e) { dailyRes = null; }
      if (dailyRes && dailyRes.bonus > 0) {
        extraCoins += dailyRes.bonus;
        save.coins = (save.coins || 0) + dailyRes.bonus;
        if (save.stats) save.stats.totalCoinsEarned =
          (save.stats.totalCoinsEarned || 0) + dailyRes.bonus;
        toast('Daily mission done!', '+' + dailyRes.bonus + ' coins - streak ' +
          dailyRes.streak + (dailyRes.freezeUsed ? ' (freeze saved it)' : ''));
      } else if (dailyRes && dailyRes.streak > 1) {
        toast('Daily streak ' + dailyRes.streak + '!',
          dailyRes.isBest ? 'New daily best!' : 'Come back tomorrow');
      }
    }
    var res = BR.applyRunToSave(save, stats);
    (res.achievements || []).forEach(function (a) {
      extraCoins += a.reward || 0;
      toast('Trophy: ' + a.name, a.desc + '  +' + a.reward + ' coins'); });
    res.coinsExtra = extraCoins; // results COINS EARNED tells the truth
    state.lastResults = BR.lastResultsFor(prevBest, stats, res);
    state.lastRun = stats;
    save.lastRun = lastRunOf(stats);
    if (stats.tutorialDone === true) save.tutorialDone = true;
    BR.persistSave(storage, save);
    return true;
  }
  function handleOver() { return creditRun(BR.runStats(state)); }

  /* Settings strip (interim, main-drawn): Buzz / Less motion / Big
     text in the bottom thumb zone on home + pause. Sound already
     has render buttons on both screens. Replace with a render-owned
     row reusing ids 'haptics'/'reducedMotion'/'largeHud', then
     delete this + a11ySettingsRects hit-testing. */
  function rrMain(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function drawA11yStrip() {
    var rects = BR.a11ySettingsRects(state);
    if (!rects.length) return;
    var labels = { haptics: ['Buzz', !!save.haptics],
      reducedMotion: ['Less motion', reduced],
      largeHud: ['Big text', !!save.largeHud] };
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    rects.forEach(function (b) {
      var on = labels[b.id][1];
      rrMain(b.x, b.y, b.w, b.h, 18);
      ctx.fillStyle = on ? '#FFB627' : 'rgba(29,53,87,0.94)'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,243,214,0.85)'; ctx.stroke();
      ctx.font = '800 ' + Math.round(16 * view.hudScale) + 'px system-ui, sans-serif';
      ctx.fillStyle = on ? '#1D3557' : '#FFF3D6';
      ctx.fillText(labels[b.id][0] + (on ? ' ON' : ' OFF'),
        b.x + b.w / 2, b.y + b.h / 2 + 1);
    });
    ctx.textBaseline = 'alphabetic';
  }
  /* Muted / reduced-motion beat cue: contracting ring on the DHOL
     button. Render's own ring pulse vanishes under reduced motion;
     this one is alpha+radius only and shows exactly when the beat
     is otherwise hard to read (muted, or reduced). */
  function drawBeatIndicator() {
    if (state.mode !== 'playing' || (!save.muted && !reduced)) return;
    var btns = BR.uiButtons ? BR.uiButtons(state, view) : [];
    var b = null;
    for (var i = 0; i < btns.length; i++) if (btns[i].id === 'blast') b = btns[i];
    if (!b) return;
    var ind = BR.beatIndicator(view.beatPhase);
    ctx.save();
    ctx.globalAlpha = ind.alpha;
    ctx.beginPath();
    ctx.arc(b.x + b.w / 2, b.y + b.h / 2, (b.w / 2 + 8) * ind.ringScale,
      0, Math.PI * 2);
    ctx.lineWidth = ind.near ? 6 : 4;
    ctx.strokeStyle = '#FFB627'; ctx.stroke();
    ctx.restore();
  }

  /* ---------- loop ------------------------------------------------------ */
  var last = performance.now();
  var lastAnnouncedMode = null, lastAnnouncedCoach = null;
  function frame(now) {
    requestAnimationFrame(frame);
    frameNo++;
    // Idle screens render at 30fps: halves canvas ops/sec in menu/shop
    // (the most expensive frames) with no input/sim impact.
    if (state.mode !== 'playing' && state.mode !== 'revive' && !(frameNo & 1)) return;
    var rawMs = now - last;
    var dt = Math.min(rawMs / 1000, 1 / 30);
    last = now;
    if (state.mode === 'playing' && rawMs > 0 && rawMs < 250) {
      frameEma = frameEma * 0.95 + rawMs * 0.05;
      if (frameEma > 21 && qualityStep < 2) { // sustained slow: shed fill-rate + particles
        qualityStep++; dprCap = qualityStep === 1 ? 1.25 : 1.0; resize();
        if (BR.setParticleBudget) BR.setParticleBudget(particles, qualityStep === 1 ? 0.7 : 0.45);
        frameEma = 16;
      }
    }
    view.t = now / 1000;
    view.save = save;
    view.beatPulse = beatPulse();
    view.beatPhase = beatPhase();
    syncA11yView();
    if (state.mode !== lastAnnouncedMode) {
      lastAnnouncedMode = state.mode;
      announce({ ready: 'Baraat Run menu. Press Play to start.',
        playing: 'Run started. Drag to steer, tap on the beat to blast.',
        paused: 'Paused.', revive: 'Mood dipped. Revive or finish?',
        over: 'Run over. Results shown.' }[state.mode] || '');
    }
    if (state.coach && state.coach !== lastAnnouncedCoach) {
      lastAnnouncedCoach = state.coach;
      if (state.mode === 'playing') announce(state.coach);
    }

    input.steer = (keys.ArrowLeft || keys.a || keys.A ? -1 : 0) +
                  (keys.ArrowRight || keys.d || keys.D ? 1 : 0);
    if (input.steer !== 0) input.targetX = null;
    input.blast = pendingBlast;
    // A queued blast carries its press-time phase; otherwise live phase.
    input.beatPhase = pendingBlast ? pendingBlastPhase : view.beatPhase;
    pendingBlast = false;

    var simDt = dt;
    if (hitStopT > 0 && state.mode === 'playing') { hitStopT = Math.max(0, hitStopT - dt); simDt = dt * 0.08; }
    if (state.mode === 'playing' || state.mode === 'revive') {
      if (resumeGraceT > 0) { // resume grace slow-mo, real-time countdown
        resumeGraceT = Math.max(0, resumeGraceT - dt);
        simDt = dt * 0.35;
      }
      BR.stepGame(state, simDt, input);
      input.blast = false; // edge consumed by exactly one step
      if (state.mode === 'over') handleOver();
    }
    BR.ageToasts(toasts, dt);
    drainEvents();
    audio.update(state, state.mode === 'paused' ? 0 : dt);
    // World scroll (px/s on screen): particles/world floaters inherit it
    // simDt/dt folds in resume slow-mo; stopped modes scroll 0.
    var scrollVel = (state.mode === 'playing' && state.player && dt > 0)
      ? (state.player.speed || 0) * (simDt / dt) : 0;
    BR.updateParticles(particles, dt, scrollVel);
    for (var i = floaters.length - 1; i >= 0; i--) {
      var fl = floaters[i];
      fl.t += dt; fl.y += ((fl.world ? scrollVel : 0) - 46) * dt;
      if (fl.t > fl.life) floaters.splice(i, 1);
    }
    shake = Math.max(0, shake - 34 * dt);

    ctx.setTransform(view.scale, 0, 0, view.scale, 0, 0);
    if (shake > 0.2 && !reduced) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    }
    BR.render(ctx, state, save, view);
    BR.drawParticles(ctx, particles);

    ctx.textAlign = 'center';
    for (var j = 0; j < floaters.length; j++) {
      var f = floaters[j];
      ctx.globalAlpha = Math.max(0, 1 - f.t / (f.life || 1.25));
      ctx.font = '800 ' + Math.round(f.size * view.hudScale) + 'px system-ui, sans-serif';
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(29,53,87,.85)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    drawBeatIndicator();
    drawA11yStrip();

    if (state.mode === 'paused' && !state.showHowTo && !hasButton('resume')) {
      ctx.fillStyle = 'rgba(20,38,63,.72)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#FFF3D6';
      ctx.font = '800 44px system-ui, sans-serif';
      ctx.fillText('Paused', W / 2, H / 2 - 10);
      ctx.font = '600 24px system-ui, sans-serif';
      ctx.fillText('Tap to keep dancing', W / 2, H / 2 + 36);
    }
    if (resumeGraceT > 0 && state.mode === 'playing') {
      ctx.globalAlpha = Math.min(1, resumeGraceT / 0.5);
      ctx.fillStyle = '#FFF3D6';
      ctx.font = '800 34px system-ui, sans-serif';
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(29,53,87,.85)';
      ctx.strokeText('Get ready…', W / 2, 300);
      ctx.fillText('Get ready…', W / 2, 300);
      ctx.globalAlpha = 1;
    }
  }
  requestAnimationFrame(frame);
  if (/^https?:$/.test(window.location.protocol) && 'serviceWorker' in navigator) {
    try { navigator.serviceWorker.register('sw.js').catch(function () {}); } catch (e) {}
  }
})();
if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
