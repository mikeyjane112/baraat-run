// Baraat Run — audio.js
// WebAudio synth only, zero audio files. Lazy AudioContext on ensure()
// (call it from the first tap). Complete no-op where AudioContext is
// unavailable (Node tests) and every entry point is try/catch guarded.
// Mix: music + sfx buses -> master gain -> compressor -> destination.
// The dhol loop is scheduled with lookahead from update(state, dt) and
// gains layers as the dancer line grows (adaptive vertical layers).
globalThis.BR = globalThis.BR || {};
(function (BR) {
  'use strict';

  // C major pentatonic ladder for manjira / coin arpeggios (semitones).
  var SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  function note(base, step) {
    var s = SCALE[Math.max(0, Math.min(SCALE.length - 1, step | 0))];
    return base * Math.pow(2, s / 12);
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function jitter(amt) { return 1 + (Math.random() * 2 - 1) * amt; }

  BR.createAudio = function () {
    var ctx = null, master = null, musicBus = null, sfxBus = null, noiseBuf = null;
    var nextStepTime = 0, step = 0, wasPlaying = false;
    var joinStreak = 0, lastJoinAt = -10;

    var api = {
      muted: false,
      ensure: ensure, setMuted: setMuted, play: play, update: update
    };

    function ensure() {
      try {
        if (!ctx) {
          var AC = globalThis.AudioContext || globalThis.webkitAudioContext;
          if (!AC) return false;
          ctx = new AC();
          master = ctx.createGain();
          master.gain.value = api.muted ? 0 : 0.9;
          var tail = master;
          if (typeof ctx.createDynamicsCompressor === 'function') {
            var comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -14;
            comp.knee.value = 24;
            comp.ratio.value = 8;
            comp.attack.value = 0.003;
            comp.release.value = 0.24;
            master.connect(comp);
            tail = comp;
          }
          tail.connect(ctx.destination);
          musicBus = ctx.createGain(); musicBus.gain.value = 0.8; musicBus.connect(master);
          sfxBus = ctx.createGain(); sfxBus.gain.value = 1.0; sfxBus.connect(master);
          // One shared white-noise buffer for ticks, crowd, pops, splashes.
          var len = Math.floor(ctx.sampleRate * 1.2);
          noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
          var data = noiseBuf.getChannelData(0);
          for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        }
        if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
        return true;
      } catch (e) { return false; }
    }

    function setMuted(m) {
      try {
        api.muted = !!m;
        if (ctx && master) {
          var t = ctx.currentTime;
          master.gain.cancelScheduledValues(t);
          master.gain.setTargetAtTime(api.muted ? 0 : 0.9, t, 0.03);
        }
      } catch (e) { /* no-op */ }
    }

    // ---- synth primitives (all assume ctx exists; callers guard) ----
    function tone(bus, type, f0, f1, at, dur, vol, attack) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(Math.max(20, f0), at);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + dur);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + (attack || 0.005));
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(g); g.connect(bus);
      o.start(at); o.stop(at + dur + 0.05);
    }

    function noise(bus, at, dur, vol, filterType, f0, f1, q) {
      var src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      var flt = ctx.createBiquadFilter();
      flt.type = filterType || 'bandpass';
      flt.frequency.setValueAtTime(f0 || 1200, at);
      if (f1 && f1 !== f0) flt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), at + dur);
      flt.Q.value = q || 0.9;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + Math.min(0.03, dur * 0.3));
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      src.connect(flt); flt.connect(g); g.connect(bus);
      src.start(at, Math.random() * 0.8); src.stop(at + dur + 0.05);
    }

    // Dhol: deep sine-drop kick + a skin slap of lowpassed noise.
    function dhol(at, vol, deep) {
      tone(musicBus, 'sine', deep ? 165 : 140, 52, at, 0.24, vol * jitter(0.08));
      noise(musicBus, at, 0.06, vol * 0.35, 'lowpass', 900, 300, 0.7);
    }
    // Tabla-ish tick: short pitched ping + click.
    function tabla(at, vol, hi) {
      tone(musicBus, 'sine', (hi ? 880 : 660) * jitter(0.02), hi ? 620 : 470, at, 0.09, vol);
      noise(musicBus, at, 0.03, vol * 0.5, 'highpass', 3500, null, 0.7);
    }
    // Manjira: bright metallic partials, fast decay.
    function manjira(bus, at, freq, vol) {
      tone(bus, 'square', freq, freq * 0.995, at, 0.22, vol * 0.35);
      tone(bus, 'sine', freq * 2.76, freq * 2.7, at, 0.16, vol * 0.5);
      tone(bus, 'sine', freq * 4.1, freq * 4.0, at, 0.09, vol * 0.25);
    }
    function clap(at, vol) {
      for (var i = 0; i < 3; i++) noise(musicBus, at + i * 0.012, 0.07, vol, 'bandpass', 1600, 1100, 1.6);
    }
    function duckMusic(at, depth, dur) {
      try {
        musicBus.gain.cancelScheduledValues(at);
        musicBus.gain.setTargetAtTime(0.8 * depth, at, 0.02);
        musicBus.gain.setTargetAtTime(0.8, at + dur, 0.18);
      } catch (e) { /* no-op */ }
    }

    // ---- one-shot sounds ----
    function play(name, opt) {
      try {
        if (!ctx || api.muted) return;
        if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
        var o = (opt && typeof opt === 'object') ? opt : { amount: opt };
        var now = ctx.currentTime;
        var amount = +o.amount || 0;
        var combo = +o.combo || 0;

        switch (name) {
          case 'click':
            tone(sfxBus, 'sine', 620, 440, now, 0.07, 0.16);
            noise(sfxBus, now, 0.025, 0.05, 'highpass', 2500, null, 0.7);
            break;

          case 'join': {
            // Manjira ladder: rises with combo / line, and with rapid joins.
            if (now - lastJoinAt > 1.4) joinStreak = 0;
            lastJoinAt = now;
            var rung = Math.max(combo, Math.floor((+o.line || 0) / 2), joinStreak);
            joinStreak = Math.min(joinStreak + 1, SCALE.length - 1);
            manjira(sfxBus, now, note(1568, rung), 0.16);
            tone(sfxBus, 'sine', note(523, rung) * 0.5, note(523, rung), now, 0.14, 0.12);
            break;
          }

          case 'pickup': case 'coin': {
            if (o.kind === 'chai') {
              tone(sfxBus, 'triangle', 392, 392, now, 0.16, 0.2);
              tone(sfxBus, 'triangle', 587, 587, now + 0.09, 0.24, 0.2);
              noise(sfxBus, now, 0.3, 0.03, 'bandpass', 900, 1600, 2); // steam hiss
            } else if (o.kind === 'dj') {
              tone(sfxBus, 'sawtooth', 98, 196, now, 0.4, 0.16);
              tone(sfxBus, 'sine', 49, 98, now, 0.4, 0.22);
              manjira(sfxBus, now + 0.12, 2093, 0.12);
            } else { // garland / generic: two-note chime
              manjira(sfxBus, now, 1760, 0.13);
              manjira(sfxBus, now + 0.08, 2637, 0.13);
            }
            break;
          }

          case 'hit': case 'shed': {
            // Soft thud + dancers scattering — never a harsh buzzer.
            duckMusic(now, 0.45, 0.25);
            tone(sfxBus, 'sine', 150, 54, now, 0.28, 0.42);
            noise(sfxBus, now, 0.22, 0.14, 'lowpass', 1400, 240, 0.8);
            var shed = clamp(amount || 2, 1, 4);
            for (var i = 0; i < shed; i++) {
              tone(sfxBus, 'triangle', note(784, 5 - i) * jitter(0.03), note(784, 3 - i),
                   now + 0.05 + i * 0.07, 0.16, 0.07);
            }
            break;
          }

          case 'wah': case 'nearmiss': {
            // Rising cheer blip, brighter with combo.
            var c = clamp(combo || amount || 2, 1, 10);
            var f = 520 + c * 45;
            tone(sfxBus, 'triangle', f, f * 1.6, now, 0.22, 0.18);
            tone(sfxBus, 'sine', f * 2, f * 3.1, now + 0.02, 0.18, 0.06);
            noise(sfxBus, now, 0.24, 0.05 + c * 0.006, 'bandpass', 800, 1900, 1.4);
            break;
          }

          case 'bank': case 'venue': {
            // Crowd "ho!" swell + coin arpeggio + firework pops.
            duckMusic(now, 0.35, 0.7);
            var big = name === 'venue' || amount >= 15;
            noise(sfxBus, now, 0.85, 0.34, 'bandpass', 520, 1050, 1.1);
            noise(sfxBus, now + 0.05, 0.7, 0.2, 'bandpass', 780, 1400, 1.6);
            for (var v = 0; v < 5; v++) { // detuned voice-ish "ho" blips
              var vf = (300 + Math.random() * 220);
              tone(sfxBus, 'sawtooth', vf * 0.8, vf * 1.25, now + v * 0.045, 0.34, 0.028, 0.07);
            }
            var coins = clamp(4 + Math.floor(amount / 4), 4, 9);
            for (var k = 0; k < coins; k++) {
              manjira(sfxBus, now + 0.08 + k * 0.07, note(1568, k + 2), 0.15);
            }
            var pops = big ? 4 : 2;
            for (var pIdx = 0; pIdx < pops; pIdx++) {
              var pt = now + 0.25 + pIdx * 0.22 + Math.random() * 0.08;
              tone(sfxBus, 'sine', 120, 42, pt, 0.3, 0.3);
              noise(sfxBus, pt, 0.4, 0.16, 'highpass', 2200, 900, 0.7);
            }
            joinStreak = 0;
            break;
          }

          case 'revive': {
            for (var r = 0; r < 5; r++) {
              tone(sfxBus, 'triangle', note(523, r * 2), note(523, r * 2), now + r * 0.08, 0.3, 0.16);
            }
            manjira(sfxBus, now + 0.4, 2637, 0.16);
            noise(sfxBus, now, 0.6, 0.12, 'bandpass', 600, 1300, 1.2);
            break;
          }

          case 'over': {
            // Gentle descending pratfall — funny, not punishing.
            duckMusic(now, 0.2, 1.2);
            var seq = [392, 330, 262, 196];
            for (var s = 0; s < seq.length; s++) {
              tone(sfxBus, 'triangle', seq[s], seq[s] * (s === 3 ? 0.82 : 0.97),
                   now + s * 0.19, s === 3 ? 0.55 : 0.24, 0.18, 0.01);
            }
            tone(sfxBus, 'sine', 130, 48, now + 0.78, 0.35, 0.3); // soft landing thud
            noise(sfxBus, now + 0.78, 0.25, 0.08, 'lowpass', 900, 200, 0.8);
            joinStreak = 0;
            break;
          }

          default: break; // unknown names are silently ignored
        }
      } catch (e) { /* audio must never break the game */ }
    }

    // ---- dhol loop scheduler ----
    // 16-step bar. Layers unlock with line length:
    //   always: dhol groove · >=1: tabla ticks · >=10: manjira + slaps
    //   >=20: tumbi pluck riff + crowd claps. Tempo eases up with intensity.
    var DHOL = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0];
    var TABLA = [0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1];
    var RIFF = [0, -1, 2, -1, 4, -1, 2, -1, 0, -1, 2, -1, 7, -1, 4, 2];

    function lineLength(state) {
      try {
        if (state && state.line && typeof state.line.length === 'number') return state.line.length;
        var p = state && state.player;
        if (p) {
          if (typeof p.lineLength === 'number') return p.lineLength;
          if (p.line && typeof p.line.length === 'number') return p.line.length;
        }
      } catch (e) { /* fall through */ }
      return 0;
    }

    function scheduleStep(s, at, line) {
      var vol = 0.5 + clamp(line / 30, 0, 1) * 0.22;
      if (DHOL[s]) dhol(at, vol * (s % 8 === 0 ? 1 : 0.78), s % 8 === 0);
      if (line >= 1 && TABLA[s]) tabla(at, 0.13, s % 4 === 2);
      if (line >= 10) {
        if (s % 2 === 0) manjira(musicBus, at, s % 4 === 0 ? 2093 : 2637, 0.045);
        if (s === 7 || s === 15) dhol(at, vol * 0.5, false); // extra slap fill
      }
      if (line >= 20) {
        if (s === 4 || s === 12) clap(at, 0.1);
        if (RIFF[s] >= 0) {
          tone(musicBus, 'triangle', note(659, RIFF[s]), note(659, RIFF[s]) * 0.99, at, 0.16, 0.09);
        }
      }
    }

    function update(state, dt) {
      try {
        if (!ctx || api.muted) { wasPlaying = false; return; }
        var playing = !!(state && state.mode === 'playing');
        if (!playing) { wasPlaying = false; return; }
        var now = ctx.currentTime;
        if (!wasPlaying || nextStepTime < now - 0.25) {
          nextStepTime = now + 0.06;
          step = 0;
          wasPlaying = true;
        }
        var line = lineLength(state);
        var bpm = 126 + clamp(line / 30, 0, 1) * 14;
        var stepDur = 60 / bpm / 4; // 16th notes
        var guard = 0;
        while (nextStepTime < now + 0.14 && guard++ < 32) {
          scheduleStep(step % 16, nextStepTime, line);
          nextStepTime += stepDur;
          step++;
        }
      } catch (e) { /* no-op */ }
    }

    return api;
  };
})(globalThis.BR);

if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
