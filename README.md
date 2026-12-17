# Baraat Run: Dhol Dhamaka 🥁

Top-down endless runner. You're the dhol player leading a wedding baraat —
every dancer you pass joins your conga line. Deliver the whole party to the
wedding venue before the mood dies. Longer line = bigger multiplier, harder
to thread through gaps. Hits scatter dancers, they don't kill you.

Built by Pratik's agent swarm (Phase 2, 2026-12-17) using guidance from
[awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills)
(router → game-loop). Plain HTML5 Canvas 2D + vanilla JS. No engine, no CDN,
no external assets/fonts/audio files.

## Play it

Open **`dist/index.html`** in any browser — phone or desktop. It's a single
self-contained file (~138KB), works offline and from `file://`, so it can be
shared as-is (e.g. WhatsApp) and played immediately.

## Controls

- **Phone:** one-thumb drag left/right to steer. That's the whole game.
- **Desktop:** mouse drag, or ←/→ (A/D). Space/Enter = start / run again,
  M = mute, H = how to play.
- Tap **TAP TO RUN** to start, **RUN AGAIN** after a run. One free revive
  per run (5-second countdown).

## How a run works

- Dancers join the line behind you and follow your exact path.
- Every ~45–60s a **venue gate** appears: the line pours in, fireworks,
  coins bank (line × multiplier), mood refills, next street begins.
- **Mood** drains slowly; banking and chai pickups refill it. Run ends when
  you hit something with an empty line, or mood runs out.
- Hazards (chilli-red): puddles, barricades, and one very placid cow.
  Pickups: marigold garland (magnet), chai (+mood), DJ truck (bass zone).
  Thread a gap close for **WAH!** near-miss combos.
- First run is a scripted, gentle tutorial: first dancer in ~3s, first
  venue bank ~35s, you cannot die in the first minute.
- 3 missions at a time, best distance/banked/line and coins are saved in
  `localStorage` (`baraat-run-save-v1`, defensive load).

## Build & test

```sh
node tools/build.js          # concat src/ -> dist/index.html (fails if >200KB or external refs)
node --test 'test/*.test.js' # 51 tests incl. 10,000-chunk spawn fairness fuzz
```

Note: on Node 24, `node --test test/` errors (positional args are globs) —
use the quoted glob above or bare `node --test`.

Source layout: `src/config|rng|collide|save|spawn|logic|particles|audio|render|main.js`
(pure logic modules are Node-testable; see `ARCHITECTURE.md` for the contract).
Sound is 100% WebAudio synth — dhol loop gains layers as your line grows,
starts on first tap, mute persists. Reduced-motion is respected.

## What's in v1 / known limits

In: full core loop, tutorial street, seeded chunks with solver-validated
survivable gaps, sawtooth difficulty, venue banking, mood/revive, missions,
save, synth audio, particles, pause-on-tab-hide, DPR-capped responsive
540×960 portrait.

Not yet: city select / dancer collection album (spec'd, cut for gameplay
quality first), daily seeded street + share card, festival palettes,
monetization slots (designed, none in prototype).

Verified here: 51/51 tests, 10,000/10,000 fairness fuzz, 150s simulated run
(3 venues banked), bundle self-contained. **Not** verified here (no browser
in the build VM): visual feel, touch-drag feel, fps and audio mix on a real
phone — that's Pratik's playtest.

## Next steps

1. Pratik playtests `dist/index.html` on his phone; tune speed/density/feel.
2. Host it → add PWA manifest/service worker for installable offline play.
3. Capacitor wrapper for Play Store (needs Android Studio, own keystore,
   $25 Play developer fee).
4. Then meta: cities, collection, daily street, share card.
