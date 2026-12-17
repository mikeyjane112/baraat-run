// Baraat Run — render.js (Art/UI)
// All canvas-drawn, no images/fonts. Logical 540x960; main.js scales the ctx.
// Bazaar Pop: marigold = reward, chilli = HAZARD ONLY, cream, teal, indigo.
(function () {
  'use strict';
  var BR = (globalThis.BR = globalThis.BR || {});

  var W = 540, H = 960, STREET_L = 46, STREET_R = 494, PLAYER_Y = 700;
  var FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",sans-serif';
  var SKIN = ['#8D5524', '#A9713F', '#C68642', '#E0AC69', '#6B4423'];
  var FALLBACK_PALETTE = ['#0E7C7B', '#FFB627', '#7C4DBD', '#EF476F', '#118AB2', '#06A77D', '#E84393', '#4361EE'];

  function colors() {
    var c = (BR.CONFIG && BR.CONFIG.COLORS) || {};
    return {
      marigold: c.marigold || '#FFB627',
      chilli: c.chilli || '#E4572E',
      cream: c.cream || '#FFF3D6',
      teal: c.teal || '#0E7C7B',
      indigo: c.indigo || '#1D3557',
      ink: c.ink || '#16233B',
      pink: c.pink || '#EF476F',
      road: c.street || c.road || '#F4E3C1',
      roadDark: c.streetEdge || c.roadDark || '#E8CF9F'
    };
  }
  function palette() {
    var p = BR.CONFIG && BR.CONFIG.PALETTE;
    return (p && p.length) ? p : FALLBACK_PALETTE;
  }
  function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function font(weight, size) { return weight + ' ' + Math.round(size) + 'px ' + FONT; }

  function measure(ctx, s, size) {
    try {
      var m = ctx.measureText(s);
      if (m && typeof m.width === 'number' && m.width > 0) return m.width;
    } catch (e) { /* stub ctx */ }
    return String(s).length * size * 0.58;
  }
  // Set font, shrinking until text fits maxW. Returns chosen size.
  function fitFont(ctx, s, maxW, weight, size) {
    var sz = size;
    ctx.font = font(weight, sz);
    while (sz > 11 && measure(ctx, s, sz) > maxW) { sz -= 2; ctx.font = font(weight, sz); }
    return sz;
  }
  function text(ctx, s, x, y, fill, weight, size, align, maxW) {
    ctx.fillStyle = fill;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    if (maxW) fitFont(ctx, s, maxW, weight, size); else ctx.font = font(weight, size);
    ctx.fillText(String(s), x, y);
  }
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function circle(ctx, x, y, r, fill) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  }
  function ellipse(ctx, x, y, rx, ry, fill, rot) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  }
  function line(ctx, x1, y1, x2, y2, stroke, w) {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    ctx.strokeStyle = stroke; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.stroke();
  }
  function shadow(ctx, x, y, rx, ry) {
    ctx.save(); ctx.globalAlpha = 0.28;
    ellipse(ctx, x, y, rx, ry, '#0B1526');
    ctx.restore();
  }
  function heart(ctx, x, y, s, fill) {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.85);
    ctx.bezierCurveTo(x - s * 1.25, y + s * 0.1, x - s * 0.72, y - s * 0.95, x, y - s * 0.32);
    ctx.bezierCurveTo(x + s * 0.72, y - s * 0.95, x + s * 1.25, y + s * 0.1, x, y + s * 0.85);
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  }
  function flower(ctx, x, y, r, petal, centre) {
    for (var i = 0; i < 5; i++) {
      var a = (i / 5) * Math.PI * 2;
      circle(ctx, x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, r * 0.58, petal);
    }
    circle(ctx, x, y, r * 0.42, centre);
  }
  function note(ctx, x, y, s, fill) { // musical note, drawn
    ellipse(ctx, x, y, s * 0.62, s * 0.46, fill, -0.35);
    line(ctx, x + s * 0.55, y - s * 0.1, x + s * 0.55, y - s * 1.7, fill, Math.max(2, s * 0.22));
    ctx.beginPath();
    ctx.moveTo(x + s * 0.55, y - s * 1.7);
    ctx.quadraticCurveTo(x + s * 1.25, y - s * 1.45, x + s * 1.05, y - s * 0.75);
    ctx.quadraticCurveTo(x + s * 0.85, y - s * 1.15, x + s * 0.55, y - s * 1.2);
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  }

  // ---------------------------------------------------------------- buttons
  // Single source of truth: uiButtons() returns these rects and render()
  // draws exactly these rects.
  function buttonRects(state, save) {
    var mode = (state && state.mode) || 'ready';
    var muted = !!(save && save.muted);
    if (state && state.showHowTo) {
      return [{ id: 'closeHowto', x: 140, y: 712, w: 260, h: 68, label: 'GOT IT!' }];
    }
    if (mode === 'ready') {
      return [
        { id: 'start', x: 80, y: 788, w: 380, h: 88, label: 'TAP TO RUN' },
        { id: 'howto', x: 80, y: 890, w: 184, h: 50, label: 'HOW TO PLAY' },
        { id: 'mute', x: 276, y: 890, w: 184, h: 50, label: muted ? 'SOUND: OFF' : 'SOUND: ON' }
      ];
    }
    if (mode === 'revive') {
      return [
        { id: 'revive', x: 105, y: 516, w: 330, h: 80, label: 'REVIVE' },
        { id: 'skip', x: 175, y: 612, w: 190, h: 52, label: 'No thanks' },
        { id: 'mute', x: 472, y: 16, w: 52, h: 52, label: 'Mute' }
      ];
    }
    if (mode === 'over') {
      return [
        { id: 'again', x: 85, y: 688, w: 370, h: 88, label: 'RUN AGAIN' },
        { id: 'howto', x: 170, y: 796, w: 200, h: 50, label: 'HOW TO PLAY' },
        { id: 'mute', x: 472, y: 16, w: 52, h: 52, label: 'Mute' }
      ];
    }
    // playing
    return [{ id: 'mute', x: 472, y: 16, w: 52, h: 52, label: 'Mute' }];
  }
  var lastMuted = false;
  BR.uiButtons = function (state, view) {
    var save = (view && view.save) || { muted: lastMuted };
    // main may not pass save via view; muted label is cosmetic, rect is what matters.
    return buttonRects(state || {}, save).map(function (b) {
      return { id: b.id, x: b.x, y: b.y, w: b.w, h: b.h, label: b.label };
    });
  };
  function findBtn(btns, id) {
    for (var i = 0; i < btns.length; i++) if (btns[i].id === id) return btns[i];
    return null;
  }
  function drawButton(ctx, C, b, style, sub, t) {
    if (!b) return;
    var primary = style === 'primary';
    // soft drop shadow (decoration under the exact rect)
    ctx.save(); ctx.globalAlpha = 0.35;
    rr(ctx, b.x, b.y + 6, b.w, b.h, Math.min(26, b.h / 2)); ctx.fillStyle = '#0B1526'; ctx.fill();
    ctx.restore();
    rr(ctx, b.x, b.y, b.w, b.h, Math.min(26, b.h / 2));
    ctx.fillStyle = primary ? C.marigold : (style === 'ghost' ? 'rgba(29,53,87,0.55)' : C.indigo);
    ctx.fill();
    ctx.lineWidth = primary ? 4 : 3;
    ctx.strokeStyle = primary ? C.cream : 'rgba(255,243,214,0.85)';
    ctx.stroke();
    if (primary) { // inner sheen, kept inside the rect
      ctx.save(); ctx.globalAlpha = 0.35;
      rr(ctx, b.x + 8, b.y + 7, b.w - 16, b.h * 0.38, 18); ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ctx.restore();
    }
    var cy = b.y + b.h / 2 + (sub ? -11 : 1);
    text(ctx, b.label, b.x + b.w / 2, cy, primary ? C.indigo : C.cream,
      900, primary ? 36 : 21, 'center', b.w - 28);
    if (sub) text(ctx, sub, b.x + b.w / 2, b.y + b.h / 2 + 24, primary ? C.indigo : C.cream, 700, 17, 'center', b.w - 28);
    void t;
  }
  function drawMuteIcon(ctx, C, b, muted) {
    if (!b) return;
    ctx.save(); ctx.globalAlpha = 0.35;
    rr(ctx, b.x, b.y + 5, b.w, b.h, 16); ctx.fillStyle = '#0B1526'; ctx.fill();
    ctx.restore();
    rr(ctx, b.x, b.y, b.w, b.h, 16); ctx.fillStyle = C.indigo; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,243,214,0.85)'; ctx.stroke();
    var cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    // speaker
    ctx.beginPath();
    ctx.moveTo(cx - 13, cy - 5); ctx.lineTo(cx - 6, cy - 5); ctx.lineTo(cx + 3, cy - 13);
    ctx.lineTo(cx + 3, cy + 13); ctx.lineTo(cx - 6, cy + 5); ctx.lineTo(cx - 13, cy + 5);
    ctx.closePath(); ctx.fillStyle = C.cream; ctx.fill();
    if (muted) {
      line(ctx, cx + 8, cy - 8, cx + 17, cy + 8, C.marigold, 4);
      line(ctx, cx + 17, cy - 8, cx + 8, cy + 8, C.marigold, 4);
    } else {
      ctx.beginPath(); ctx.arc(cx + 6, cy, 8, -0.9, 0.9);
      ctx.strokeStyle = C.marigold; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx + 6, cy, 14, -0.9, 0.9);
      ctx.strokeStyle = C.marigold; ctx.lineWidth = 3.5; ctx.stroke();
    }
  }

  // ---------------------------------------------------------------- street
  var BUILDING = ['#175E63', '#27436B', '#5B3A6E', '#8A5A1E', '#1F6F5B', '#3D348B', '#7A4A2B', '#14555A'];
  function drawStreet(ctx, C, scroll, t) {
    ctx.fillStyle = C.indigo; ctx.fillRect(0, 0, W, H);
    // road
    ctx.fillStyle = C.road; ctx.fillRect(STREET_L, 0, STREET_R - STREET_L, H);
    // subtle asphalt bands scrolling
    var band = 240, off = ((scroll % band) + band) % band;
    ctx.save(); ctx.globalAlpha = 0.45; ctx.fillStyle = C.roadDark;
    for (var y = -band + off; y < H + band; y += band) ctx.fillRect(STREET_L, y, STREET_R - STREET_L, band / 2);
    ctx.restore();
    // sidewalks
    ctx.fillStyle = C.roadDark;
    ctx.fillRect(STREET_L, 0, 20, H); ctx.fillRect(STREET_R - 20, 0, 20, H);
    ctx.save(); ctx.globalAlpha = 0.4; ctx.fillStyle = '#B99B5F';
    var tileOff = ((scroll % 48) + 48) % 48;
    for (var ty = -48 + tileOff; ty < H; ty += 48) {
      ctx.fillRect(STREET_L, ty, 20, 3); ctx.fillRect(STREET_R - 20, ty, 20, 3);
    }
    ctx.restore();
    // kerb lines
    ctx.fillStyle = C.marigold;
    ctx.fillRect(STREET_L + 20, 0, 4, H); ctx.fillRect(STREET_R - 24, 0, 4, H);
    // lane dashes
    ctx.save(); ctx.globalAlpha = 0.32; ctx.fillStyle = C.indigo;
    var dashOff = ((scroll % 76) + 76) % 76;
    [188, 352].forEach(function (lx) {
      for (var dy = -76 + dashOff; dy < H; dy += 76) { rr(ctx, lx - 4, dy, 8, 42, 4); ctx.fill(); }
    });
    ctx.restore();
    drawPetals(ctx, C, scroll);
    drawBuildings(ctx, C, scroll, t);
    drawBunting(ctx, C, scroll);
  }
  function drawPetals(ctx, C, scroll) {
    var seg = 92, i, j;
    var first = Math.floor((scroll - 300) / seg), last = Math.floor((scroll + 980) / seg);
    var cols = [C.marigold, '#E8871E', C.pink, C.teal];
    ctx.save();
    for (i = first; i <= last; i++) {
      for (j = 0; j < 4; j++) {
        var hx = hash(i * 17 + j * 131), hy = hash(i * 29 + j * 57);
        var x = 84 + hx * 372;
        var sy = PLAYER_Y - ((i * seg + hy * seg) - scroll);
        if (sy < -20 || sy > H + 20) continue;
        ctx.globalAlpha = 0.55 + hash(i + j) * 0.4;
        ellipse(ctx, x, sy, 5.5, 3.2, cols[Math.abs(i + j) % 4], hx * 3);
      }
    }
    ctx.restore();
  }
  function drawBuildings(ctx, C, scroll, t) {
    var seg = 168;
    var first = Math.floor((scroll - 320) / seg), last = Math.floor((scroll + 1000) / seg);
    for (var i = first; i <= last; i++) {
      var sy = PLAYER_Y - (i * seg - scroll); // top edge of segment on screen
      for (var side = 0; side < 2; side++) {
        var x = side === 0 ? 0 : STREET_R;
        var col = BUILDING[Math.abs(i * 3 + side * 5) % BUILDING.length];
        ctx.fillStyle = col; ctx.fillRect(x, sy, STREET_L, seg);
        // parapet
        ctx.fillStyle = 'rgba(255,243,214,0.28)'; ctx.fillRect(x, sy, STREET_L, 7);
        // lit windows
        for (var r = 0; r < 3; r++) {
          var lit = hash(i * 41 + side * 7 + r * 13) > 0.35;
          ctx.fillStyle = lit ? '#FFD98A' : 'rgba(13,27,48,0.65)';
          rr(ctx, x + 11, sy + 24 + r * 44, 24, 30, 5); ctx.fill();
          ctx.fillStyle = 'rgba(29,53,87,0.55)';
          ctx.fillRect(x + 21, sy + 24 + r * 44, 3, 30);
        }
        // striped awning poking over the kerb at the segment base
        var aw = side === 0 ? STREET_L - 4 : STREET_R - 16;
        for (var s = 0; s < 4; s++) {
          ctx.fillStyle = s % 2 ? C.cream : C.teal;
          ctx.beginPath();
          var ax = aw + s * 6;
          ctx.moveTo(ax, sy + seg - 26); ctx.lineTo(ax + 6, sy + seg - 26);
          ctx.lineTo(ax + 9, sy + seg - 8); ctx.lineTo(ax - 3, sy + seg - 8);
          ctx.closePath(); ctx.fill();
        }
        // hanging sign dot
        circle(ctx, x + 23, sy + 12, 5, hash(i + side) > 0.5 ? C.marigold : C.pink);
      }
    }
    // string lights along both kerbs
    var lo = ((scroll % 56) + 56) % 56;
    for (var ly = -56 + lo, k = 0; ly < H + 56; ly += 56, k++) {
      var tw = 0.65 + 0.35 * Math.sin(t * 3 + k * 1.7);
      ctx.save(); ctx.globalAlpha = tw;
      circle(ctx, STREET_L + 12, ly, 4.5, k % 2 ? C.marigold : C.cream);
      circle(ctx, STREET_R - 12, ly + 28, 4.5, k % 2 ? C.cream : C.marigold);
      ctx.restore();
    }
  }
  function drawBunting(ctx, C, scroll) {
    var seg = 340, cols = [C.marigold, C.teal, C.cream, C.pink, '#7C4DBD'];
    var first = Math.floor((scroll - 260) / seg), last = Math.floor((scroll + 1000) / seg);
    for (var i = first; i <= last; i++) {
      var sy = PLAYER_Y - (i * seg - scroll);
      if (sy < -90 || sy > H + 40) continue;
      ctx.beginPath();
      ctx.moveTo(STREET_L, sy);
      ctx.quadraticCurveTo(W / 2, sy + 78, STREET_R, sy);
      ctx.strokeStyle = 'rgba(29,53,87,0.55)'; ctx.lineWidth = 2.5; ctx.stroke();
      for (var j = 0; j < 13; j++) {
        var u = (j + 0.5) / 13, v = 1 - u;
        var px = v * v * STREET_L + 2 * v * u * (W / 2) + u * u * STREET_R;
        var py = v * v * sy + 2 * v * u * (sy + 78) + u * u * sy;
        ctx.beginPath();
        ctx.moveTo(px - 11, py); ctx.lineTo(px + 11, py); ctx.lineTo(px, py + 24);
        ctx.closePath();
        ctx.fillStyle = cols[Math.abs(i * 2 + j) % cols.length]; ctx.fill();
      }
    }
  }

  // ---------------------------------------------------------------- people
  function drawPersonDirect(ctx, C, x, y, s, color, seed, t, opts) {
    opts = opts || {};
    var phase = num(opts.phase, seed * 1.37);
    var bob = Math.abs(Math.sin(t * 7.5 + phase)) * 7;
    var sway = Math.sin(t * 7.5 + phase) * 0.07;
    var skin = SKIN[(opts.skinIdx != null ? opts.skinIdx
      : Math.abs(Math.floor(seed * 7))) % SKIN.length];
    var variant = (opts.variant != null ? opts.variant
      : Math.abs(Math.floor(seed * 3))) % 3;
    if (!opts.noShadow) shadow(ctx, x, y + 30 * s, 24 * s, 8 * s);
    ctx.save();
    ctx.translate(x, y - bob * s);
    ctx.rotate(sway);
    ctx.scale(s, s);
    // feet, alternating steps
    var step = Math.sin(t * 11 + phase) * 7;
    ellipse(ctx, -10, 30 + Math.max(0, step) * 0.4, 8, 4.5, C.indigo);
    ellipse(ctx, 10, 30 + Math.max(0, -step) * 0.4, 8, 4.5, C.indigo);
    // arms up, waving (behind body)
    var waveL = Math.sin(t * 9 + phase) * 7, waveR = Math.sin(t * 9 + phase + Math.PI) * 7;
    line(ctx, -14, 2, -27, -16 + waveL * 0.4, color, 10);
    line(ctx, -27, -16 + waveL * 0.4, -31, -30 + waveL, skin, 7.5);
    circle(ctx, -31, -32 + waveL, 6, skin);
    line(ctx, 14, 2, 27, -16 + waveR * 0.4, color, 10);
    line(ctx, 27, -16 + waveR * 0.4, 31, -30 + waveR, skin, 7.5);
    circle(ctx, 31, -32 + waveR, 6, skin);
    // kurta body
    ctx.beginPath();
    ctx.moveTo(-15, -6); ctx.quadraticCurveTo(0, -12, 15, -6);
    ctx.lineTo(20, 26); ctx.quadraticCurveTo(0, 32, -20, 26);
    ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(29,53,87,0.22)'; ctx.stroke();
    // hem + sash + buttons
    ctx.save(); ctx.globalAlpha = 0.9;
    ctx.fillStyle = C.cream; ctx.fillRect(-19, 21, 38, 5);
    ctx.restore();
    line(ctx, -13, -4, 14, 20, 'rgba(255,243,214,0.85)', 6);
    circle(ctx, 0, 2, 2.4, C.cream); circle(ctx, 0, 10, 2.4, C.cream);
    // head
    circle(ctx, 0, -22, 15.5, skin);
    // ears
    circle(ctx, -15, -21, 4, skin); circle(ctx, 15, -21, 4, skin);
    if (variant === 0) { // hair + bun
      ctx.beginPath(); ctx.arc(0, -25, 15, Math.PI * 1.02, Math.PI * 1.98);
      ctx.quadraticCurveTo(0, -34, -15, -25); ctx.closePath();
      ctx.fillStyle = '#241611'; ctx.fill();
      circle(ctx, 11, -36, 6.5, '#241611');
      flower(ctx, 14, -39, 4.5, C.marigold, C.cream);
    } else if (variant === 1) { // cap
      ctx.beginPath(); ctx.arc(0, -26, 15.5, Math.PI, Math.PI * 2); ctx.closePath();
      ctx.fillStyle = C.teal; ctx.fill();
      ellipse(ctx, 0, -26, 17, 4, C.teal);
      circle(ctx, 0, -41, 3.5, C.marigold);
    } else { // small turban
      ellipse(ctx, 0, -33, 16.5, 10, C.cream);
      ellipse(ctx, 0, -37, 12, 7.5, C.marigold);
      circle(ctx, 0, -40, 3.6, C.teal);
    }
    // face: joyful
    circle(ctx, -5.5, -22, 1.9, C.ink); circle(ctx, 5.5, -22, 1.9, C.ink);
    ctx.beginPath(); ctx.arc(0, -17.5, 5.5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.strokeStyle = C.ink; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.stroke();
    ctx.save(); ctx.globalAlpha = 0.55;
    circle(ctx, -10, -17, 3.4, C.pink); circle(ctx, 10, -17, 3.4, C.pink);
    ctx.restore();
    ctx.restore();
  }


  // Sprite cache: dancers/hero are pre-rendered once (2 dance frames each)
  // so a 40-dancer line costs 40 drawImages, not ~1000 paths, on low-end
  // phones. Falls back to direct drawing where canvas creation is absent
  // (Node tests) or fails.
  var spriteCache = {}, spriteCount = 0, spritesOff = false;
  function makeSprite(w, h, draw) {
    if (spritesOff || spriteCount > 90) return null;
    try {
      if (typeof document === 'undefined' || !document.createElement) return null;
      var cv = document.createElement('canvas');
      cv.width = w * 2; cv.height = h * 2;
      var g = cv.getContext('2d');
      if (!g) { spritesOff = true; return null; }
      g.scale(2, 2);
      draw(g);
      spriteCount++;
      return cv;
    } catch (e) { spritesOff = true; return null; }
  }
  function personSprite(C, color, skinIdx, variant, frame) {
    var key = 'p|' + color + '|' + skinIdx + '|' + variant + '|' + frame + '|' + C.cream + C.teal;
    if (!(key in spriteCache)) {
      spriteCache[key] = makeSprite(84, 104, function (g) {
        drawPersonDirect(g, C, 42, 56, 1, color, 1, frame ? 0.17 : 0,
          { phase: 0, skinIdx: skinIdx, variant: variant, noShadow: true });
      });
    }
    return spriteCache[key];
  }
  function drawPerson(ctx, C, x, y, s, color, seed, t, opts) {
    opts = opts || {};
    var phase = num(opts.phase, seed * 1.37);
    var skinIdx = Math.abs(Math.floor(seed * 7)) % SKIN.length;
    var variant = Math.abs(Math.floor(seed * 3)) % 3;
    var frame = Math.abs(Math.floor(t * 4.8 + phase * 0.6)) % 2;
    var spr = personSprite(C, color, skinIdx, variant, frame);
    if (spr && ctx.drawImage) {
      shadow(ctx, x, y + 30 * s, 24 * s, 8 * s);
      var bob = Math.abs(Math.sin(t * 7.5 + phase)) * 4 * s;
      ctx.drawImage(spr, x - 42 * s, y - 56 * s - bob, 84 * s, 104 * s);
    } else {
      drawPersonDirect(ctx, C, x, y, s, color, seed, t, opts);
    }
    if (opts.waiting) {
      var pulse = 1 + Math.sin(t * 5 + phase) * 0.12;
      ctx.save(); ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.ellipse(x, y + 32 * s, 30 * s * pulse, 10 * s * pulse, 0, 0, Math.PI * 2);
      ctx.strokeStyle = C.marigold; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.restore();
      // thought bubble with a note: "take me with you!"
      var bx = x + 34 * s, by = y - 62 * s + Math.sin(t * 4 + phase) * 3;
      circle(ctx, x + 20 * s, y - 44 * s, 5 * s, C.cream);
      circle(ctx, bx, by, 15 * s, C.cream);
      ctx.beginPath(); ctx.arc(bx, by, 15 * s, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(29,53,87,0.35)'; ctx.lineWidth = 2; ctx.stroke();
      note(ctx, bx - 3 * s, by + 6 * s, 8 * s, C.teal);
    }
  }

  function drawHeroDirect(ctx, C, x, y, t, mode) {
    var s = 1.32;
    var running = mode === 'playing';
    var bob = Math.abs(Math.sin(t * (running ? 10 : 6))) * (running ? 8 : 5);
    ctx.save();
    ctx.translate(x, y - bob);
    ctx.scale(s, s);
    var skin = '#A9713F';
    // feet
    var step = Math.sin(t * (running ? 13 : 8)) * 8;
    ellipse(ctx, -11, 34 + Math.max(0, step) * 0.45, 9, 5, C.indigo);
    ellipse(ctx, 11, 34 + Math.max(0, -step) * 0.45, 9, 5, C.indigo);
    // cream kurta + teal vest
    ctx.beginPath();
    ctx.moveTo(-17, -8); ctx.quadraticCurveTo(0, -15, 17, -8);
    ctx.lineTo(23, 30); ctx.quadraticCurveTo(0, 37, -23, 30);
    ctx.closePath(); ctx.fillStyle = C.cream; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(29,53,87,0.25)'; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-17, -8); ctx.lineTo(-4, -11); ctx.lineTo(-6, 31); ctx.lineTo(-23, 30);
    ctx.closePath(); ctx.fillStyle = C.teal; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(17, -8); ctx.lineTo(4, -11); ctx.lineTo(6, 31); ctx.lineTo(23, 30);
    ctx.closePath(); ctx.fillStyle = C.teal; ctx.fill();
    // head
    circle(ctx, 0, -26, 16.5, skin);
    circle(ctx, -16, -25, 4.2, skin); circle(ctx, 16, -25, 4.2, skin);
    // big marigold turban with fan + jewel
    ellipse(ctx, 0, -39, 19, 12, C.marigold);
    ellipse(ctx, 0, -45, 14, 9, '#FFC94D');
    ctx.beginPath();
    ctx.moveTo(-4, -50); ctx.quadraticCurveTo(0, -66, 9, -55); ctx.quadraticCurveTo(3, -49, -4, -50);
    ctx.closePath(); ctx.fillStyle = C.teal; ctx.fill();
    circle(ctx, 0, -42, 4.6, C.teal);
    circle(ctx, 0, -42, 2, C.cream);
    // face: big grin, moustache
    circle(ctx, -6, -26, 2.1, C.ink); circle(ctx, 6, -26, 2.1, C.ink);
    ctx.beginPath(); ctx.arc(0, -20, 7, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.strokeStyle = C.ink; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-8, -19.5); ctx.quadraticCurveTo(0, -15.5, 8, -19.5);
    ctx.quadraticCurveTo(0, -17.5, -8, -19.5); ctx.closePath();
    ctx.fillStyle = '#241611'; ctx.fill();
    ctx.save(); ctx.globalAlpha = 0.5;
    circle(ctx, -11, -20, 3.8, C.pink); circle(ctx, 11, -20, 3.8, C.pink);
    ctx.restore();
    // THE DHOL — big barrel drum slung in front
    ctx.save();
    ctx.translate(0, 16); ctx.rotate(-0.1);
    rr(ctx, -36, -17, 72, 34, 15); ctx.fillStyle = '#9A5B23'; ctx.fill();
    ctx.save();
    rr(ctx, -36, -17, 72, 34, 15); ctx.clip();
    var stripes = [C.teal, C.marigold, C.indigo, C.marigold, C.teal];
    for (var i = 0; i < 5; i++) { ctx.fillStyle = stripes[i]; ctx.fillRect(-36 + i * 14.4, -17, 7.2, 34); }
    ctx.restore();
    // rope lacing
    ctx.beginPath();
    for (var j = 0; j <= 6; j++) {
      var rx = -30 + j * 10;
      if (j === 0) ctx.moveTo(rx, -14); else ctx.lineTo(rx, (j % 2 ? 14 : -14));
    }
    ctx.strokeStyle = C.cream; ctx.lineWidth = 2.4; ctx.stroke();
    // drumheads
    ellipse(ctx, -36, 0, 9, 17, C.cream);
    ellipse(ctx, 36, 0, 9, 17, C.cream);
    ellipse(ctx, -36, 0, 5, 11, '#E7D3A1');
    ellipse(ctx, 36, 0, 5, 11, '#E7D3A1');
    ctx.restore();
    // arms + sticks, alternating hits
    var hitL = Math.max(0, Math.sin(t * (running ? 12 : 7))) * 9;
    var hitR = Math.max(0, Math.sin(t * (running ? 12 : 7) + Math.PI)) * 9;
    line(ctx, -16, -2, -33, 4 - hitL, C.teal, 10);
    line(ctx, -33, 4 - hitL, -40, 12 - hitL, skin, 7.5);
    line(ctx, -40, 12 - hitL, -33, 22 - hitL * 1.6, '#6B4423', 3.6);
    circle(ctx, -40, 12 - hitL, 5.5, skin);
    line(ctx, 16, -2, 33, 4 - hitR, C.teal, 10);
    line(ctx, 33, 4 - hitR, 40, 12 - hitR, skin, 7.5);
    line(ctx, 40, 12 - hitR, 33, 22 - hitR * 1.6, '#6B4423', 3.6);
    circle(ctx, 40, 12 - hitR, 5.5, skin);
    ctx.restore();
  }

  function heroSprite(C, frame, running) {
    var key = 'h|' + frame + '|' + (running ? 1 : 0) + '|' + C.cream + C.teal + C.marigold;
    if (!(key in spriteCache)) {
      spriteCache[key] = makeSprite(128, 150, function (g) {
        drawHeroDirect(g, C, 64, 92, frame ? 0.39 : 0.13, running ? 'playing' : 'ready');
      });
    }
    return spriteCache[key];
  }
  function drawHero(ctx, C, x, y, t, player, mode) {
    var running = mode === 'playing';
    if (player && num(player.magnetT, 0) > 0) {
      ctx.save(); ctx.globalAlpha = 0.5 + 0.25 * Math.sin(t * 6);
      ctx.beginPath(); ctx.arc(x, y - 6, 62 + Math.sin(t * 6) * 5, 0, Math.PI * 2);
      ctx.strokeStyle = C.marigold; ctx.lineWidth = 4; ctx.setLineDash([10, 9]); ctx.stroke();
      ctx.restore();
    }
    if (player && num(player.djT, 0) > 0) {
      note(ctx, x - 52, y - 58 + Math.sin(t * 7) * 5, 11, C.marigold);
      note(ctx, x + 46, y - 74 + Math.cos(t * 6.4) * 5, 9, C.cream);
      note(ctx, x + 58, y - 30 + Math.sin(t * 8.2) * 4, 8, C.teal);
    }
    shadow(ctx, x, y + 42, 34, 10);
    ctx.save();
    if (player && num(player.invuln, 0) > 0 && running && Math.floor(t * 12) % 2 === 0) ctx.globalAlpha = 0.45;
    var spr = heroSprite(C, Math.abs(Math.floor(t * 6)) % 2, running);
    if (spr && ctx.drawImage) {
      var bob = Math.abs(Math.sin(t * (running ? 10 : 6))) * 4;
      ctx.drawImage(spr, x - 64, y - 92 - bob, 128, 150);
    } else {
      drawHeroDirect(ctx, C, x, y, t, mode);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- hazards & pickups
  function hazardRing(ctx, C, x, y, rx, ry, t) {
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.strokeStyle = C.chilli; ctx.lineWidth = 4;
    ctx.setLineDash([12, 9]); ctx.lineDashOffset = -t * 26; ctx.stroke();
    ctx.restore();
  }
  function warnSign(ctx, C, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y - 15 * s); ctx.lineTo(x + 14 * s, y + 10 * s); ctx.lineTo(x - 14 * s, y + 10 * s);
    ctx.closePath(); ctx.fillStyle = C.chilli; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = C.cream; ctx.stroke();
    text(ctx, '!', x, y + 2 * s, C.cream, 900, 17 * s);
  }
  function drawPuddle(ctx, C, x, y, e, t) {
    var w = clamp(num(e.w, 118), 60, 220), h = clamp(num(e.h, 46), 30, 90);
    hazardRing(ctx, C, x, y + 4, w / 2 + 10, h / 2 + 9, t);
    ellipse(ctx, x, y, w / 2, h / 2, '#1B6FA8');
    ellipse(ctx, x, y - 2, w / 2 - 9, h / 2 - 6, '#2E93C9');
    ctx.save(); ctx.globalAlpha = 0.75;
    ellipse(ctx, x - w * 0.2, y - h * 0.16, w * 0.17, h * 0.13, '#BFE7F7', -0.25);
    ctx.restore();
    for (var i = 0; i < 2; i++) {
      var rp = ((t * 0.7 + i * 0.5 + num(e.phase, 0)) % 1);
      ctx.save(); ctx.globalAlpha = 0.55 * (1 - rp);
      ctx.beginPath(); ctx.ellipse(x + (i ? w * 0.22 : -w * 0.08), y, 8 + rp * 22, 3.5 + rp * 8, 0, 0, Math.PI * 2);
      ctx.strokeStyle = C.cream; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.restore();
    }
    warnSign(ctx, C, x + w / 2 - 2, y - h / 2 - 12, 0.85);
  }
  function drawBarricade(ctx, C, x, y, e, t) {
    var w = clamp(num(e.w, 158), 80, 260);
    shadow(ctx, x, y + 30, w / 2, 10);
    hazardRing(ctx, C, x, y + 26, w / 2 + 8, 17, t);
    // legs
    [-w / 2 + 14, w / 2 - 14].forEach(function (lx) {
      line(ctx, x + lx, y + 6, x + lx - 10, y + 30, C.indigo, 8);
      line(ctx, x + lx, y + 6, x + lx + 10, y + 30, C.indigo, 8);
    });
    // striped board
    ctx.save();
    rr(ctx, x - w / 2, y - 22, w, 34, 7); ctx.clip();
    ctx.fillStyle = C.cream; ctx.fillRect(x - w / 2, y - 22, w, 34);
    ctx.fillStyle = C.chilli;
    for (var sx = -w / 2 - 30; sx < w / 2 + 30; sx += 42) {
      ctx.beginPath();
      ctx.moveTo(x + sx, y + 12); ctx.lineTo(x + sx + 21, y - 22);
      ctx.lineTo(x + sx + 42, y - 22); ctx.lineTo(x + sx + 21, y + 12);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    rr(ctx, x - w / 2, y - 22, w, 34, 7);
    ctx.lineWidth = 3.5; ctx.strokeStyle = C.indigo; ctx.stroke();
    // blinking lamps (slow, gentle)
    [-w / 2 + 16, 0, w / 2 - 16].forEach(function (lx, i) {
      var on = Math.sin(t * 3.2 + i * 2.1) > -0.2;
      circle(ctx, x + lx, y - 30, 7, C.indigo);
      circle(ctx, x + lx, y - 30, 4.6, on ? C.marigold : '#8A6A2A');
    });
    warnSign(ctx, C, x, y - 5, 0.9);
  }
  function drawCow(ctx, C, x, y, e, t) {
    var phase = num(e.phase, 0);
    var breathe = Math.sin(t * 1.6 + phase) * 1.6;
    var tailSway = Math.sin(t * 2.4 + phase) * 10;
    hazardRing(ctx, C, x, y + 34, 92, 20, t);
    shadow(ctx, x, y + 38, 76, 13);
    ctx.save(); ctx.translate(x, y);
    // legs
    [[-46, 22], [-30, 26], [34, 26], [50, 22]].forEach(function (p) {
      rr(ctx, p[0] - 6, p[1], 12, 24, 5); ctx.fillStyle = '#EFE3C8'; ctx.fill();
      ctx.fillStyle = '#8A7A5C'; ctx.fillRect(p[0] - 6, p[1] + 18, 12, 6);
    });
    // tail
    ctx.beginPath();
    ctx.moveTo(68, -16);
    ctx.quadraticCurveTo(84 + tailSway, 6, 78 + tailSway, 30);
    ctx.strokeStyle = '#EFE3C8'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.stroke();
    ellipse(ctx, 78 + tailSway, 36, 6, 10, '#6B5B43');
    // body
    ellipse(ctx, 4, -2 + breathe * 0.3, 70, 40 + breathe, '#FFF8E8');
    ctx.beginPath(); ctx.ellipse(4, -2 + breathe * 0.3, 70, 40 + breathe, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(29,53,87,0.28)'; ctx.lineWidth = 3; ctx.stroke();
    // patches
    ellipse(ctx, 26, -16, 24, 15, '#D9B98A', 0.4);
    ellipse(ctx, -18, 10, 19, 12, '#D9B98A', -0.3);
    ellipse(ctx, 52, 12, 13, 9, '#C9A877', 0.2);
    // head (facing left, placid)
    ellipse(ctx, -66, -18, 15, 8, '#EFE3C8', -0.7); // ear
    ellipse(ctx, -40, -34, 15, 8, '#EFE3C8', 0.7);  // ear
    ctx.beginPath(); ctx.arc(-58, -30, 13, Math.PI * 0.9, Math.PI * 1.9);
    ctx.strokeStyle = '#C9A877'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.arc(-34, -36, 12, Math.PI * 1.1, Math.PI * 2.05);
    ctx.strokeStyle = '#C9A877'; ctx.lineWidth = 5; ctx.stroke();
    ellipse(ctx, -52, -14, 27, 31, '#FFF8E8');
    ctx.beginPath(); ctx.ellipse(-52, -14, 27, 31, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(29,53,87,0.28)'; ctx.lineWidth = 3; ctx.stroke();
    ellipse(ctx, -52, 6, 19, 14, '#F4B8C1'); // muzzle
    circle(ctx, -59, 5, 3.2, '#B96A78'); circle(ctx, -45, 5, 3.2, '#B96A78');
    // half-closed calm eyes + lashes
    [-64, -40].forEach(function (ex) {
      ctx.beginPath(); ctx.arc(ex, -24, 6, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.strokeStyle = C.ink; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.stroke();
    });
    circle(ctx, -52, -34, 5, C.pink); // forehead mark
    // marigold garland around the neck
    for (var i = 0; i < 8; i++) {
      var a = -0.5 + (i / 7) * 1.9;
      flower(ctx, -34 + Math.cos(a) * 17, -6 + Math.sin(a) * 26, 7,
        i % 2 ? C.marigold : C.pink, C.cream);
    }
    // bell
    circle(ctx, -22, 24, 7, C.marigold);
    circle(ctx, -22, 27, 2.6, C.indigo);
    ctx.restore();
    // sleepy "zzz"-style calm note
    ctx.save(); ctx.globalAlpha = 0.8;
    text(ctx, 'z', x - 78, y - 62 + Math.sin(t * 1.6 + phase) * 3, C.indigo, 900, 20);
    text(ctx, 'z', x - 64, y - 78 + Math.sin(t * 1.6 + phase + 1) * 3, C.indigo, 900, 26);
    ctx.restore();
  }
  function pickupBadge(ctx, C, x, y, label) {
    var w = measure(ctx, label, 15) + 24;
    rr(ctx, x - w / 2, y, w, 25, 12); ctx.fillStyle = C.indigo; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = C.marigold; ctx.stroke();
    text(ctx, label, x, y + 13, C.cream, 900, 15);
  }
  function drawPickup(ctx, C, x, y, e, t) {
    var kind = e.kind || 'garland';
    var bob = Math.sin(t * 4.5 + num(e.phase, 0)) * 6;
    var cy = y + bob;
    // reward glow ring
    ctx.save(); ctx.globalAlpha = 0.55 + 0.3 * Math.sin(t * 5 + num(e.phase, 0));
    ctx.beginPath(); ctx.ellipse(x, y + 34, 34, 11, 0, 0, Math.PI * 2);
    ctx.strokeStyle = C.marigold; ctx.lineWidth = 4; ctx.stroke();
    ctx.restore();
    shadow(ctx, x, y + 36, 26, 8);
    if (kind === 'chai') {
      // cutting-chai glass
      ctx.beginPath();
      ctx.moveTo(x - 17, cy - 16); ctx.lineTo(x + 17, cy - 16);
      ctx.lineTo(x + 12, cy + 24); ctx.lineTo(x - 12, cy + 24);
      ctx.closePath(); ctx.fillStyle = 'rgba(255,243,214,0.92)'; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(29,53,87,0.4)'; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 15, cy - 8); ctx.lineTo(x + 15, cy - 8);
      ctx.lineTo(x + 11, cy + 21); ctx.lineTo(x - 11, cy + 21);
      ctx.closePath(); ctx.fillStyle = '#C97B2D'; ctx.fill();
      ellipse(ctx, x, cy - 9, 15, 4.5, '#E8A24D');
      ellipse(ctx, x, cy + 29, 24, 6, C.teal); // saucer
      // steam curls
      [-8, 2, 11].forEach(function (dx, i) {
        ctx.beginPath();
        var sy = cy - 22 - ((t * 14 + i * 9) % 16);
        ctx.moveTo(x + dx, sy + 12);
        ctx.quadraticCurveTo(x + dx + 6, sy + 5, x + dx, sy);
        ctx.strokeStyle = 'rgba(90,107,138,0.8)'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.stroke();
      });
      heart(ctx, x, cy + 6, 6.5, C.cream);
      pickupBadge(ctx, C, x, y + 48, 'CHAI +MOOD');
    } else if (kind === 'dj') {
      // mini DJ truck with speaker stack
      ctx.save(); ctx.translate(x, cy);
      rr(ctx, -44, -34, 58, 58, 8); ctx.fillStyle = C.teal; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = C.indigo; ctx.stroke();
      // speakers
      [[-29, -18, 12], [-29, 8, 14]].forEach(function (sp) {
        circle(ctx, sp[0], sp[1], sp[2], C.indigo);
        circle(ctx, sp[0], sp[1], sp[2] * 0.55, '#3D5A80');
        circle(ctx, sp[0], sp[1], sp[2] * 0.24, C.marigold);
      });
      // equaliser bars
      for (var i = 0; i < 3; i++) {
        var bh = 8 + Math.abs(Math.sin(t * 9 + i * 1.4)) * 16;
        ctx.fillStyle = C.marigold;
        ctx.fillRect(-8 + i * 8, 18 - bh, 5.5, bh);
      }
      // cab
      ctx.beginPath();
      ctx.moveTo(14, 24); ctx.lineTo(14, -8); ctx.lineTo(30, -8);
      ctx.lineTo(44, 8); ctx.lineTo(44, 24); ctx.closePath();
      ctx.fillStyle = C.marigold; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = C.indigo; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(19, -3); ctx.lineTo(29, -3); ctx.lineTo(38, 7); ctx.lineTo(19, 7);
      ctx.closePath(); ctx.fillStyle = '#BFE7F7'; ctx.fill();
      circle(ctx, -26, 27, 10, C.indigo); circle(ctx, -26, 27, 4.5, C.cream);
      circle(ctx, 30, 27, 10, C.indigo); circle(ctx, 30, 27, 4.5, C.cream);
      ctx.restore();
      note(ctx, x - 48, cy - 44 + Math.sin(t * 7) * 4, 10, C.marigold);
      note(ctx, x + 40, cy - 52 + Math.cos(t * 6) * 4, 8, C.cream);
      pickupBadge(ctx, C, x, y + 52, 'DJ ZONE!');
    } else { // garland = magnet
      for (var g = 0; g < 10; g++) {
        var a = (g / 10) * Math.PI * 2 + Math.sin(t * 2.5) * 0.12;
        flower(ctx, x + Math.cos(a) * 24, cy + Math.sin(a) * 24, 10.5,
          g % 2 ? C.marigold : '#F6C453', g % 2 ? C.cream : '#B96A1B');
      }
      heart(ctx, x, cy - 2, 9, C.pink);
      pickupBadge(ctx, C, x, y + 48, 'MAGNET');
    }
  }
  function drawVenue(ctx, C, sy, t) {
    // carpet + threshold
    ctx.fillStyle = '#8E2A4E';
    ctx.fillRect(96, sy, 348, 110);
    ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = C.marigold;
    for (var px = 116; px < 440; px += 36) {
      for (var py = sy + 16; py < sy + 104; py += 30) {
        ctx.beginPath();
        ctx.moveTo(px, py - 7); ctx.lineTo(px + 7, py); ctx.lineTo(px, py + 7); ctx.lineTo(px - 7, py);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
    ctx.fillStyle = C.cream; ctx.fillRect(96, sy, 348, 6);
    ctx.fillStyle = C.marigold; ctx.fillRect(96, sy + 6, 348, 5);
    // pillars
    [64, 440].forEach(function (px) {
      shadow(ctx, px + 18, sy + 34, 30, 9);
      rr(ctx, px, sy - 92, 36, 126, 8); ctx.fillStyle = C.teal; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = C.indigo; ctx.stroke();
      ctx.fillStyle = C.marigold;
      ctx.fillRect(px - 4, sy - 104, 44, 16);
      ctx.fillRect(px - 4, sy + 18, 44, 16);
      for (var f = 0; f < 4; f++) {
        flower(ctx, px + 18, sy - 66 + f * 28, 8, f % 2 ? C.marigold : C.cream, C.pink);
      }
    });
    // arch beam
    rr(ctx, 52, sy - 140, 436, 44, 14); ctx.fillStyle = C.indigo; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = C.marigold; ctx.stroke();
    // garland swags on the beam
    for (var s = 0; s < 4; s++) {
      var gx = 92 + s * 104;
      for (var i = 0; i <= 6; i++) {
        var u = i / 6;
        var fx = gx + u * 88, fy = sy - 132 + Math.sin(u * Math.PI) * 22;
        flower(ctx, fx, fy, 7.5, i % 2 ? C.marigold : C.cream, C.pink);
      }
    }
    // sign
    var signW = 252;
    rr(ctx, W / 2 - signW / 2, sy - 196, signW, 62, 16);
    ctx.fillStyle = C.cream; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = C.marigold; ctx.stroke();
    text(ctx, 'WEDDING', W / 2, sy - 166, C.indigo, 900, 40, 'center', signW - 30);
    flower(ctx, W / 2 - signW / 2 + 4, sy - 196, 11, C.marigold, C.pink);
    flower(ctx, W / 2 + signW / 2 - 4, sy - 196, 11, C.marigold, C.pink);
    // hanging lanterns
    [120, 210, 330, 420].forEach(function (lx, i) {
      var sway = Math.sin(t * 2.2 + i * 1.6) * 4;
      line(ctx, lx, sy - 96, lx + sway, sy - 72, C.cream, 2.2);
      ellipse(ctx, lx + sway, sy - 60, 11, 13, i % 2 ? C.marigold : C.pink);
      ctx.save(); ctx.globalAlpha = 0.55;
      ellipse(ctx, lx + sway - 3, sy - 65, 4, 6, '#FFFFFF');
      ctx.restore();
    });
  }

  // ---------------------------------------------------------------- HUD
  function multiplier(state, lineLen) {
    try {
      if (typeof BR.lineMultiplier === 'function') {
        var m = BR.lineMultiplier(state);
        if (typeof m === 'number' && isFinite(m) && m >= 1) return Math.floor(m);
      }
    } catch (e) { /* fall through */ }
    return Math.min(5, 1 + Math.floor(lineLen / 5));
  }
  function coinIcon(ctx, C, x, y, r) {
    circle(ctx, x, y, r, C.marigold);
    ctx.beginPath(); ctx.arc(x, y, r - 2.5, 0, Math.PI * 2);
    ctx.strokeStyle = '#B96A1B'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, '₹', x, y + 1, '#8A5A1E', 900, r * 1.15);
  }
  function drawHUD(ctx, C, state, save, t, btns) {
    var player = state.player || {};
    var lineLen = (state.line && state.line.length) || 0;
    var mood = clamp(num(player.mood, 100), 0, 100);
    // top band
    ctx.save(); ctx.globalAlpha = 0.94;
    rr(ctx, 12, 12, 452, 72, 20); ctx.fillStyle = C.indigo; ctx.fill();
    ctx.restore();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,243,214,0.75)';
    rr(ctx, 12, 12, 452, 72, 20); ctx.stroke();
    // mood
    var pulse = mood < 28 ? 1 + Math.sin(t * 8) * 0.16 : 1;
    heart(ctx, 42, 40, 13 * pulse, C.pink);
    text(ctx, 'MOOD', 66, 30, C.cream, 900, 14, 'left');
    rr(ctx, 66, 42, 118, 16, 8); ctx.fillStyle = 'rgba(255,243,214,0.28)'; ctx.fill();
    if (mood > 0) {
      rr(ctx, 66, 42, Math.max(16, 118 * mood / 100), 16, 8);
      ctx.fillStyle = mood < 28 ? C.pink : C.marigold; ctx.fill();
    }
    // line count + multiplier
    drawPersonMini(ctx, C, 222, 40);
    text(ctx, String(lineLen), 248, 42, C.cream, 900, 34, 'left');
    var mult = multiplier(state, lineLen);
    var mw = 52;
    rr(ctx, 300, 26, mw, 30, 15); ctx.fillStyle = C.marigold; ctx.fill();
    text(ctx, '×' + mult, 300 + mw / 2, 42, C.indigo, 900, 21);
    text(ctx, 'LINE', 248, 68, 'rgba(255,243,214,0.75)', 800, 12, 'left');
    // coins
    coinIcon(ctx, C, 382, 40, 14);
    text(ctx, String(Math.floor(num(player.coins, 0))), 402, 42, C.cream, 900, 28, 'left', 56);
    text(ctx, 'COINS', 402, 68, 'rgba(255,243,214,0.75)', 800, 12, 'left');
    drawMuteIcon(ctx, C, findBtn(btns, 'mute'), !!(save && save.muted));
    // distance pill
    var dist = Math.floor(num(player.y, 0) / 50);
    rr(ctx, 12, 94, 128, 36, 18); ctx.fillStyle = 'rgba(29,53,87,0.88)'; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(255,243,214,0.7)'; ctx.stroke();
    text(ctx, dist + ' m', 76, 113, C.cream, 900, 21);
    // next venue pill
    var nv = num(state.nextVenueY, NaN);
    if (isFinite(nv)) {
      var remain = Math.max(0, Math.round((nv - num(player.y, 0)) / 50));
      rr(ctx, 330, 94, 194, 36, 18); ctx.fillStyle = 'rgba(29,53,87,0.88)'; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = C.marigold; ctx.stroke();
      flower(ctx, 352, 112, 8, C.marigold, C.pink);
      text(ctx, 'VENUE ' + remain + 'm', 442, 113, C.cream, 900, 19);
    }
    // near-miss combo
    var combo = Math.floor(num(player.nearCombo, 0));
    if (combo >= 2 && state.mode === 'playing') {
      rr(ctx, 196, 94, 124, 36, 18); ctx.fillStyle = C.marigold; ctx.fill();
      text(ctx, 'WAH! ×' + combo, 258, 113, C.indigo, 900, 20);
    }
    // coach banner
    if (state.coach && state.mode === 'playing') {
      var msg = String(state.coach);
      var bw = Math.min(468, measure(ctx, msg, 24) + 56);
      var by = 142 + Math.sin(t * 4) * 2.5;
      ctx.save(); ctx.globalAlpha = 0.35;
      rr(ctx, W / 2 - bw / 2, by + 5, bw, 52, 26); ctx.fillStyle = '#0B1526'; ctx.fill();
      ctx.restore();
      rr(ctx, W / 2 - bw / 2, by, bw, 52, 26); ctx.fillStyle = C.cream; ctx.fill();
      ctx.lineWidth = 3.5; ctx.strokeStyle = C.marigold; ctx.stroke();
      note(ctx, W / 2 - bw / 2 + 26, by + 32, 9, C.teal);
      text(ctx, msg, W / 2 + 12, by + 27, C.indigo, 900, 24, 'center', bw - 64);
    }
  }
  function drawPersonMini(ctx, C, x, y) {
    circle(ctx, x, y - 12, 9, '#C68642');
    ctx.beginPath(); ctx.arc(x, y - 15, 9, Math.PI, Math.PI * 2); ctx.closePath();
    ctx.fillStyle = '#241611'; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 10, y + 16); ctx.quadraticCurveTo(x, y - 4, x + 10, y + 16);
    ctx.closePath(); ctx.fillStyle = C.teal; ctx.fill();
    line(ctx, x - 8, y + 2, x - 16, y - 10, C.teal, 5.5);
    line(ctx, x + 8, y + 2, x + 16, y - 10, C.teal, 5.5);
  }

  // ---------------------------------------------------------------- screens
  function dim(ctx, alpha) {
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.fillStyle = '#101E38'; ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  function panel(ctx, C, x, y, w, h) {
    ctx.save(); ctx.globalAlpha = 0.4;
    rr(ctx, x, y + 8, w, h, 30); ctx.fillStyle = '#0B1526'; ctx.fill();
    ctx.restore();
    rr(ctx, x, y, w, h, 30); ctx.fillStyle = C.cream; ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = C.marigold; ctx.stroke();
    // marigold trim along the top
    for (var fx = x + 26; fx < x + w - 10; fx += 34) {
      flower(ctx, fx, y + 2, 9, C.marigold, C.pink);
    }
  }
  function titleText(ctx, C, s, x, y, size, fill) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = font(900, size);
    ctx.lineWidth = size / 7; ctx.strokeStyle = C.indigo; ctx.lineJoin = 'round';
    ctx.strokeText(s, x, y);
    ctx.fillStyle = fill; ctx.fillText(s, x, y);
  }
  function drawReady(ctx, C, state, save, t, btns) {
    // soft top shade so the title pops; street stays visible
    ctx.save(); ctx.globalAlpha = 0.42; ctx.fillStyle = C.indigo;
    ctx.fillRect(0, 0, W, 330);
    ctx.globalAlpha = 0.28; ctx.fillRect(0, 330, W, 70);
    ctx.restore();
    // bunting flourish over the title
    for (var i = 0; i < 9; i++) {
      var fx = 60 + i * 52, fy = 44 + Math.sin((i / 8) * Math.PI) * 26;
      flower(ctx, fx, fy, 11, i % 2 ? C.marigold : C.cream, C.pink);
    }
    titleText(ctx, C, 'BARAAT', W / 2, 128, 92, C.cream);
    titleText(ctx, C, 'RUN', W / 2, 222, 92, C.marigold);
    note(ctx, 92, 218, 15, C.marigold);
    note(ctx, 428, 128, 13, C.cream);
    // subtitle pill
    var sub = 'Lead the dhol. Grow the line. Deliver the party!';
    var sw = Math.min(492, measure(ctx, sub, 21) + 44);
    rr(ctx, W / 2 - sw / 2, 282, sw, 44, 22); ctx.fillStyle = C.indigo; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = C.marigold; ctx.stroke();
    text(ctx, sub, W / 2, 305, C.cream, 800, 21, 'center', sw - 32);
    // best score
    var best = (save && save.best) || {};
    if (num(best.distance, 0) > 0 || num(best.banked, 0) > 0) {
      var bt = 'BEST  ' + Math.floor(num(best.distance, 0)) + 'm  •  ' +
        Math.floor(num(best.banked, 0)) + ' banked';
      var bw2 = measure(ctx, bt, 19) + 48;
      rr(ctx, W / 2 - bw2 / 2, 340, bw2, 40, 20);
      ctx.fillStyle = 'rgba(29,53,87,0.85)'; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(255,243,214,0.8)'; ctx.stroke();
      text(ctx, bt, W / 2, 361, C.cream, 900, 19);
    }
    drawButton(ctx, C, findBtn(btns, 'start'), 'primary', null, t);
    drawButton(ctx, C, findBtn(btns, 'howto'), 'secondary', null, t);
    var muteBtn = findBtn(btns, 'mute');
    if (muteBtn) {
      var lbl = (save && save.muted) ? 'SOUND: OFF' : 'SOUND: ON';
      drawButton(ctx, C, { id: 'mute', x: muteBtn.x, y: muteBtn.y, w: muteBtn.w, h: muteBtn.h, label: lbl }, 'secondary', null, t);
    }
  }
  function drawRevive(ctx, C, state, save, t, btns) {
    dim(ctx, 0.55);
    panel(ctx, C, 60, 232, 420, 452);
    heart(ctx, W / 2, 302, 26, C.pink);
    text(ctx, 'THE MOOD DIPPED!', W / 2, 356, C.indigo, 900, 36, 'center', 380);
    text(ctx, 'One more song for the baraat?', W / 2, 394, '#5A6B8A', 700, 21);
    // countdown ring + number
    var remain = clamp(num(state.reviveT, 5), 0, 5);
    ctx.beginPath(); ctx.arc(W / 2, 462, 34, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(29,53,87,0.18)'; ctx.lineWidth = 9; ctx.stroke();
    ctx.beginPath();
    ctx.arc(W / 2, 462, 34, -Math.PI / 2, -Math.PI / 2 + (remain / 5) * Math.PI * 2);
    ctx.strokeStyle = C.teal; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.stroke();
    text(ctx, String(Math.max(1, Math.ceil(remain))), W / 2, 464, C.indigo, 900, 40);
    drawButton(ctx, C, findBtn(btns, 'revive'), 'primary', '+5 dancers • mood back to 60', t);
    drawButton(ctx, C, findBtn(btns, 'skip'), 'ghost', null, t);
    drawMuteIcon(ctx, C, findBtn(btns, 'mute'), !!(save && save.muted));
  }
  function statBox(ctx, C, x, y, w, label, value, accent) {
    rr(ctx, x, y, w, 92, 18); ctx.fillStyle = '#FFFFFF'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(29,53,87,0.16)'; ctx.stroke();
    text(ctx, label, x + w / 2, y + 24, '#5A6B8A', 900, 15);
    text(ctx, value, x + w / 2, y + 60, accent || C.indigo, 900, 38, 'center', w - 18);
  }
  function drawOver(ctx, C, state, save, t, btns) {
    dim(ctx, 0.45);
    var player = state.player || {};
    var stats = {};
    try { if (typeof BR.runStats === 'function') stats = BR.runStats(state) || {}; } catch (e) { stats = {}; }
    var banked = Math.floor(num(stats.banked, num(player.banked, 0)));
    var dist = Math.floor(num(stats.distance, num(player.y, 0) / 50));
    var coins = Math.floor(num(stats.coins, num(player.coins, 0)));
    var best = (save && save.best) || {};
    var bestDist = Math.floor(num(best.distance, 0));
    panel(ctx, C, 44, 84, 452, 712);
    text(ctx, banked > 0 ? 'SHABASH!' : 'BARAAT OVER', W / 2, 142, C.indigo, 900, 48, 'center', 400);
    text(ctx, banked > 0
      ? 'You delivered ' + banked + ' dancer' + (banked === 1 ? '' : 's') + ' to the wedding!'
      : 'The dhol rests… for now.', W / 2, 184, '#5A6B8A', 700, 20, 'center', 400);
    if (dist > 0 && dist >= bestDist) {
      rr(ctx, W / 2 - 78, 202, 156, 34, 17); ctx.fillStyle = C.marigold; ctx.fill();
      text(ctx, '★ NEW BEST ★', W / 2, 220, C.indigo, 900, 18);
    }
    statBox(ctx, C, 72, 250, 188, 'BANKED', String(banked), C.teal);
    statBox(ctx, C, 280, 250, 188, 'DISTANCE', dist + 'm');
    statBox(ctx, C, 72, 356, 188, 'BEST', Math.max(bestDist, dist) + 'm');
    // coins box with icon
    rr(ctx, 280, 356, 188, 92, 18); ctx.fillStyle = '#FFFFFF'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(29,53,87,0.16)'; ctx.stroke();
    text(ctx, 'COINS EARNED', 374, 380, '#5A6B8A', 900, 15);
    coinIcon(ctx, C, 330, 416, 15);
    text(ctx, String(coins), 354, 418, C.indigo, 900, 38, 'left', 104);
    // missions
    var missions = [];
    try {
      if (typeof BR.activeMissions === 'function') missions = BR.activeMissions(save) || [];
    } catch (e) { missions = []; }
    text(ctx, 'MISSIONS', 72, 482, C.indigo, 900, 19, 'left');
    if (!missions.length) {
      text(ctx, 'New missions on your next run!', W / 2, 522, '#5A6B8A', 700, 19);
    }
    var done = (save && save.doneMissions) || [];
    missions.slice(0, 3).forEach(function (m, i) {
      if (!m) return;
      var my = 500 + i * 56;
      var prog = (save && save.missions) ? num(save.missions[m.id], 0) : 0;
      var target = Math.max(1, num(m.target, 1));
      var isDone = prog >= target || done.indexOf(m.id) !== -1;
      rr(ctx, 72, my, 396, 46, 14);
      ctx.fillStyle = isDone ? 'rgba(14,124,123,0.16)' : 'rgba(29,53,87,0.07)'; ctx.fill();
      // check / dot
      circle(ctx, 98, my + 23, 13, isDone ? C.teal : 'rgba(29,53,87,0.22)');
      if (isDone) {
        ctx.beginPath();
        ctx.moveTo(91, my + 23); ctx.lineTo(96, my + 29); ctx.lineTo(106, my + 16);
        ctx.strokeStyle = C.cream; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
      }
      text(ctx, String(m.text || m.id || 'Mission'), 122, my + 24, C.indigo, 800, 18, 'left', 248);
      text(ctx, Math.min(Math.floor(prog), target) + '/' + target, 452, my + 24,
        isDone ? C.teal : '#5A6B8A', 900, 19, 'right');
    });
    drawButton(ctx, C, findBtn(btns, 'again'), 'primary', null, t);
    drawButton(ctx, C, findBtn(btns, 'howto'), 'secondary', null, t);
    drawMuteIcon(ctx, C, findBtn(btns, 'mute'), !!(save && save.muted));
  }
  function howRow(ctx, C, y, drawIcon, title, body) {
    drawIcon(104, y);
    text(ctx, title, 148, y - 13, C.indigo, 900, 21, 'left', 320);
    text(ctx, body, 148, y + 15, '#5A6B8A', 700, 17.5, 'left', 322);
  }
  function drawHowTo(ctx, C, t, btns) {
    dim(ctx, 0.62);
    panel(ctx, C, 44, 108, 452, 724);
    text(ctx, 'HOW TO PLAY', W / 2, 168, C.indigo, 900, 40);
    howRow(ctx, C, 238, function (x, y) {
      line(ctx, x - 26, y, x + 26, y, C.teal, 6);
      ctx.beginPath(); ctx.moveTo(x - 26, y); ctx.lineTo(x - 14, y - 9); ctx.lineTo(x - 14, y + 9); ctx.closePath();
      ctx.fillStyle = C.teal; ctx.fill();
      ctx.beginPath(); ctx.moveTo(x + 26, y); ctx.lineTo(x + 14, y - 9); ctx.lineTo(x + 14, y + 9); ctx.closePath();
      ctx.fillStyle = C.teal; ctx.fill();
      circle(ctx, x, y + 2, 11, '#C68642');
    }, 'Drag to steer', 'One thumb. The dhol leads, the line follows.');
    howRow(ctx, C, 326, function (x, y) {
      drawPerson(ctx, C, x, y + 6, 0.72, C.teal, 2, t, {});
    }, 'Collect dancers', 'Sweep past people — they join your conga line.');
    howRow(ctx, C, 414, function (x, y) {
      warnSign(ctx, C, x, y, 1.5);
    }, 'Avoid the chilli hazards', 'Puddles, barricades and the cow shed dancers.');
    howRow(ctx, C, 502, function (x, y) {
      flower(ctx, x - 14, y - 8, 11, C.marigold, C.pink);
      flower(ctx, x + 14, y - 8, 11, C.cream, C.pink);
      text(ctx, 'WEDDING', x, y + 20, C.indigo, 900, 15);
    }, 'Bank at the venue', 'Pour the whole line in for coins + full mood.');
    howRow(ctx, C, 590, function (x, y) {
      heart(ctx, x, y - 4, 15, C.pink);
    }, 'Keep the mood alive', 'Grab chai, garlands and DJ zones on the way.');
    text(ctx, 'Longer line = bigger multiplier… and harder turns!', W / 2, 664, C.teal, 800, 18, 'center', 400);
    drawButton(ctx, C, findBtn(btns, 'closeHowto'), 'primary', null, t);
  }

  // ---------------------------------------------------------------- main render
  BR.render = function (ctx, state, save, view) {
    if (!ctx) return;
    state = state || {};
    save = save || {};
    lastMuted = !!save.muted;
    view = view || {};
    var C = colors();
    var pal = palette();
    var player = state.player || {};
    var mode = state.mode || 'ready';
    var t = num(view.t, num(state.time, 0));
    var scroll = num(player.y, 0);
    var px = clamp(num(player.x, W / 2), 40, W - 40);
    var btns = buttonRects(state, save);

    ctx.save();
    ctx.lineJoin = 'round';
    drawStreet(ctx, C, scroll, t);

    // entities, far (top) first so nearer ones overlap
    var ents = (state.entities || []).slice(0, 120);
    var drawn = [];
    for (var i = 0; i < ents.length; i++) {
      var e = ents[i];
      if (!e || e.taken) continue;
      var sy = PLAYER_Y - (num(e.y, NaN) - scroll);
      if (!isFinite(sy) || sy < -240 || sy > H + 160) continue;
      drawn.push({ e: e, x: clamp(num(e.x, W / 2), 20, W - 20), y: sy });
    }
    drawn.sort(function (a, b) { return a.y - b.y; });
    // venue gate behind characters, everything else in depth order
    drawn.forEach(function (d) { if (d.e.type === 'venue') drawVenue(ctx, C, d.y, t); });
    drawn.forEach(function (d) {
      var e = d.e;
      if (e.type === 'venue') return;
      if (e.type === 'obstacle') {
        if (e.kind === 'cow') drawCow(ctx, C, d.x, d.y, e, t);
        else if (e.kind === 'barricade') drawBarricade(ctx, C, d.x, d.y, e, t);
        else drawPuddle(ctx, C, d.x, d.y, e, t);
      } else if (e.type === 'pickup') {
        drawPickup(ctx, C, d.x, d.y, e, t);
      } else if (e.type === 'dancer') {
        var col = e.color || pal[Math.abs(Math.floor(num(e.phase, d.x) * 3)) % pal.length];
        drawPerson(ctx, C, d.x, d.y, 1, col, num(e.phase, d.x * 0.13), t,
          { phase: num(e.phase, 0), waiting: true });
      }
    });

    // conga line: tail first, head of line last (nearest the hero)
    var lineArr = state.line || [];
    if (mode === 'ready' && lineArr.length === 0) {
      // attract-mode party trailing the hero on the ready screen
      var arc = [[-128, -118], [128, -118], [-158, -18], [158, -18], [-118, 62], [118, 62]];
      for (var k = arc.length - 1; k >= 0; k--) {
        drawPerson(ctx, C, px + arc[k][0], PLAYER_Y + arc[k][1], 0.96,
          pal[k % pal.length], k * 2.3 + 1, t, { phase: k * 0.85 });
      }
    } else {
      var cap = Math.min(lineArr.length, 70);
      for (var li = cap - 1; li >= 0; li--) {
        var d = lineArr[li] || {};
        var lx = clamp(num(d.x, px), 24, W - 24);
        var ly = PLAYER_Y - (num(d.y, scroll - (li + 1) * 44) - scroll);
        if (ly < -80 || ly > H + 90) continue;
        drawPerson(ctx, C, lx, ly, 0.98,
          d.color || pal[li % pal.length], num(d.phase, li * 1.7), t,
          { phase: num(d.phase, li * 0.8) });
      }
    }

    drawHero(ctx, C, px, PLAYER_Y, t, player, mode);

    if (mode === 'playing' || mode === 'revive') drawHUD(ctx, C, state, save, t, btns);
    if (mode === 'ready') drawReady(ctx, C, state, save, t, btns);
    else if (mode === 'revive') drawRevive(ctx, C, state, save, t, btns);
    else if (mode === 'over') drawOver(ctx, C, state, save, t, btns);

    if (state.showHowTo) drawHowTo(ctx, C, t, btns);
    ctx.restore();
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
