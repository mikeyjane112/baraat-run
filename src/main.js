/* Baraat Run — main: canvas, input, loop, event drain, save wiring (coordinator) */
(function () {
  if (typeof document === 'undefined') return;
  var BR = globalThis.BR;
  var W = 540, H = 960;
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');

  var storage = null;
  try { storage = window.localStorage; } catch (e) { storage = null; }
  var save = BR.loadSave(storage);
  var reduced = !!save.reducedMotion ||
    (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var audio = BR.createAudio();
  audio.setMuted(!!save.muted);
  var particles = BR.createParticles(reduced);
  var floaters = []; // {x,y,text,t,color}
  var shake = 0, paused = false, overHandled = false;

  function newState() {
    var s = BR.createGame({ seed: (Date.now() % 2147483647) >>> 0, tutorial: !save.tutorialDone });
    BR.startRun(s, save, { tutorial: !save.tutorialDone });
    if (BR.spawnAhead) BR.spawnAhead(s);
    return s;
  }
  var state = newState();
  state.mode = 'ready';

  function startPlaying() {
    audio.ensure();
    if (state.mode === 'ready') { state.mode = 'playing'; }
    else { state = newState(); state.mode = 'playing'; }
    overHandled = false; paused = false;
    audio.play('click');
  }

  /* ---------- sizing: fit 540x960, DPR cap 1.5 ---------- */
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    canvas.style.width = Math.floor(W * scale) + 'px';
    canvas.style.height = Math.floor(H * scale) + 'px';
    canvas.width = Math.round(W * scale * dpr);
    canvas.height = Math.round(H * scale * dpr);
    view.scale = scale * dpr;
  }
  var view = { w: W, h: H, t: 0, scale: 1 };
  window.addEventListener('resize', resize);
  resize();

  function toLogical(ev) {
    var r = canvas.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width * W, y: (ev.clientY - r.top) / r.height * H };
  }

  /* ---------- input: relative one-thumb drag + keys + buttons ---------- */
  var input = { steer: 0, targetX: null };
  var drag = null; // {startPointerX, startPlayerX, moved}
  var keys = {};

  function pressButton(id) {
    audio.ensure();
    if (id === 'start' || id === 'again') startPlaying();
    else if (id === 'revive') { BR.revive(state); audio.play('revive'); }
    else if (id === 'skip') { BR.declineRevive(state); }
    else if (id === 'mute') {
      save.muted = !save.muted; audio.setMuted(save.muted);
      BR.persistSave(storage, save); audio.play('click');
    } else if (id === 'howto') { state.showHowTo = true; audio.play('click'); }
    else if (id === 'closeHowto') { state.showHowTo = false; audio.play('click'); }
  }
  function buttonAt(p) {
    var btns = BR.uiButtons ? BR.uiButtons(state, view) : [];
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return b.id;
    }
    return null;
  }

  canvas.addEventListener('pointerdown', function (ev) {
    ev.preventDefault();
    audio.ensure();
    var p = toLogical(ev);
    if (paused) { paused = false; last = performance.now(); return; }
    var id = buttonAt(p);
    if (id && (state.mode !== 'playing' || id === 'mute' || id === 'closeHowto')) { pressButton(id); return; }
    if (state.mode === 'playing') {
      drag = { startPointerX: p.x, startPlayerX: state.player.x, moved: 0 };
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}
    }
  });
  canvas.addEventListener('pointermove', function (ev) {
    if (!drag || state.mode !== 'playing') return;
    var p = toLogical(ev);
    var dx = p.x - drag.startPointerX;
    drag.moved = Math.max(drag.moved, Math.abs(dx));
    input.targetX = drag.startPlayerX + dx * 1.15;
  });
  function endDrag() { drag = null; input.targetX = null; }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  window.addEventListener('keydown', function (ev) {
    keys[ev.key] = true;
    if (ev.key === ' ' || ev.key === 'Enter') {
      ev.preventDefault();
      if (state.mode === 'ready' || state.mode === 'over') startPlaying();
      else if (state.mode === 'revive') pressButton('revive');
    }
    if (ev.key === 'm' || ev.key === 'M') pressButton('mute');
    if (ev.key === 'h' || ev.key === 'H') state.showHowTo = !state.showHowTo;
    if (ev.key === 'Escape') state.showHowTo = false;
  });
  window.addEventListener('keyup', function (ev) { keys[ev.key] = false; });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state.mode === 'playing') paused = true;
    last = performance.now();
  });

  /* ---------- events -> audio / particles / floaters ---------- */
  function floater(x, y, text, color) {
    if (floaters.length > 14) floaters.shift();
    floaters.push({ x: x, y: y, text: text, t: 0, color: color || '#FFF3D6' });
  }
  function drainEvents() {
    var evs = state.events || [];
    for (var i = 0; i < evs.length; i++) {
      var e = evs[i];
      var sp = (typeof e.x === 'number') ? BR.worldToScreen(state, e.x, e.y) : { x: W / 2, y: 420 };
      switch (e.type) {
        case 'join':
          audio.play('join', { n: state.line.length });
          BR.burst(particles, sp.x, sp.y, 'petal');
          if (e.text) floater(sp.x, sp.y - 40, e.text, '#FFB627');
          break;
        case 'hit': case 'shed':
          audio.play('hit');
          BR.burst(particles, sp.x, sp.y, 'splash');
          if (!reduced) shake = Math.min(shake + 7, 10);
          if (e.text) floater(sp.x, sp.y - 50, e.text, '#FFF3D6');
          break;
        case 'bank': case 'venue':
          audio.play('bank');
          BR.burst(particles, W / 2, 300, 'firework');
          BR.burst(particles, W / 2 - 130, 380, 'confetti');
          BR.burst(particles, W / 2 + 130, 380, 'coin');
          floater(W / 2, 330, e.text || ('+' + (e.amount || 0) + ' banked!'), '#FFB627');
          break;
        case 'pickup':
          audio.play('pickup');
          BR.burst(particles, sp.x, sp.y, e.kind === 'chai' ? 'heart' : 'petal');
          if (e.text) floater(sp.x, sp.y - 44, e.text, '#7FE3D0');
          break;
        case 'wah': case 'nearmiss':
          audio.play('wah', { n: state.player.nearCombo || 1 });
          if (e.text) floater(sp.x, sp.y - 56, e.text, '#FFB627');
          break;
        case 'revive': audio.play('revive'); BR.burst(particles, W / 2, 620, 'confetti'); break;
        case 'over': audio.play('over'); break;
        case 'coach': break;
        default: break;
      }
    }
    state.events = [];
  }

  function handleOver() {
    if (overHandled) return;
    overHandled = true;
    var stats = BR.runStats(state);
    var res = BR.applyRunToSave(save, stats);
    state.lastResults = { stats: stats, completed: res.completed || [], coinsEarned: res.coinsEarned || 0 };
    if (stats.distance > 120) save.tutorialDone = true;
    BR.persistSave(storage, save);
  }

  /* ---------- loop ---------- */
  var last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    view.t = now / 1000;

    input.steer = (keys.ArrowLeft || keys.a ? -1 : 0) + (keys.ArrowRight || keys.d ? 1 : 0);
    if (input.steer !== 0) input.targetX = null;

    if (!paused && (state.mode === 'playing' || state.mode === 'revive')) {
      BR.stepGame(state, dt, input);
      drainEvents();
      if (state.mode === 'over') handleOver();
    }
    audio.update(state, paused ? 0 : dt);
    BR.updateParticles(particles, dt);
    for (var i = floaters.length - 1; i >= 0; i--) {
      floaters[i].t += dt; floaters[i].y -= 46 * dt;
      if (floaters[i].t > 1.25) floaters.splice(i, 1);
    }
    shake = Math.max(0, shake - 34 * dt);

    ctx.setTransform(view.scale, 0, 0, view.scale, 0, 0);
    if (shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    }
    BR.render(ctx, state, save, view);
    BR.drawParticles(ctx, particles);

    ctx.textAlign = 'center';
    for (var j = 0; j < floaters.length; j++) {
      var f = floaters[j];
      ctx.globalAlpha = Math.max(0, 1 - f.t / 1.25);
      ctx.font = '800 30px system-ui, sans-serif';
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(29,53,87,.85)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    if (paused) {
      ctx.fillStyle = 'rgba(20,38,63,.72)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#FFF3D6';
      ctx.font = '800 44px system-ui, sans-serif';
      ctx.fillText('Paused', W / 2, H / 2 - 10);
      ctx.font = '600 24px system-ui, sans-serif';
      ctx.fillText('Tap to keep dancing', W / 2, H / 2 + 36);
    }
  }
  requestAnimationFrame(frame);
})();
if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
