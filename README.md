# Baraat Run: Dhol Dhamaka

Top-down endless runner. You're the dhol player leading a wedding baraat —
every dancer you pass joins your conga line. Deliver the whole party to the
wedding venue before the mood dies. Longer line = bigger multiplier, harder
to thread through gaps. Hits scatter dancers, they don't kill you.

Built by Pratik's agent swarm (2026-12-17) using guidance from
[awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills)
(router → game-loop). Plain HTML5 Canvas 2D + vanilla JS. No engine, no CDN,
no external assets/fonts/audio files. Everything — street, characters, shop,
dhol — is drawn and synthesized in code.

## Play it

Open **`dist/index.html`** in any browser — phone or desktop. Single
self-contained file (~277KB), works offline and from `file://`, shareable
as-is (e.g. WhatsApp).

## Controls

- **Drag** (thumb/mouse) or **←/→ (A/D)** — steer the baraat.
- **Tap** (short, no drag), **Space**, or the **DHOL! button** — dhol blast:
  pulls nearby dancers in, clears puddles/barrels, shoves bigger hazards.
  Tap **on the beat** for ON BEAT bonus coins and faster cooldown.
- **Pause button / Esc / P** — pause menu: Resume, Restart, How to Play,
  Sound, **Exit to Menu**. Tab-hide auto-pauses. M = mute, H = how to play.

## How a run works

- Dancers join the line and follow your exact path. Types matter: kids build
  combo, aunties bank for 3, VIP groom-friends bank big and attract others,
  drunk uncles wobble your steering.
- Every ~45–60s a **venue gate** banks the line (value × line multiplier ×
  combo tier), refills mood, and starts the next street — day → golden →
  dusk → night, faster and denser each street.
- **Choice gates**: steer through one side — +5 dancers vs ×2 coins,
  magnet vs shield. **Moving hazards** from street 2: crossing scooters,
  rolling barrels, shifting barricades, plus puddles, barricades and one
  very placid cow. Pickups: garland magnet, chai (+mood), DJ bass zone,
  shield (absorbs one hit).
- **Combo tiers**: Warm-up → Baraat → Full Baraat → DHAMAKA, fed by
  near-misses, on-beat blasts and gates.
- **Difficulty** (menu): Chill / **Baraat** (default) / DHAMAKA. Tutorial
  first run stays gentle (first dancer ~3s, first bank ~35s, no death while
  learning, blast + gates taught after the first bank) — then the ramp
  bites: 460px/s top speed and mood drain 2.42/s by 90s on Baraat
  (v1 was 380 / 1.3); line caps at 30, hits shed 20% of the line. Every spawn chunk is solver-validated survivable,
  moving hazards included.
- Missions, bests, coins and shop progress save in `localStorage`
  (`baraat-run-save-v1`, defensive, v1 saves migrate).

## Shop — Baraat Bazaar (coins only, no real money, ever)

Spend run coins (typical run ~80–180, skilled 180s run ~350–500 + missions; only the 3 active missions progress):

| Item | Price | Perk / look |
|---|---:|---|
| DJ Bhai (character) | 350 | +join/magnet radius |
| The Groom | 750 | mood drains 8% slower |
| Dhol Queen | 1,250 | bigger blast radius |
| Bhangra Star | 2,000 | +8% venue coins, longer combo window |
| Dhol skins | 200–900 | marigold / royal / neon dhol |
| Outfit packs | 250–600 | dancer outfits recolour |
| Street themes | 300–1,400 | golden / monsoon / neon-night streets |
| Upgrades (leveled) | 150–3,250/level | magnet, mood, blast cooldown, extra revive, coin bonus |

Classic Dhol Player + starter cosmetics are owned from the start. First
character lands in ~3–5 runs; top items are stretch goals. Equipped
character/dhol/outfits/theme render in game and on the menu.

## Daily, cities, trophies, festivals (v3)

- **Daily Street**: one date-seeded street for everyone each IST day —
  same chunks, daily mission (+100 coins), streak with one freeze per ISO
  week, daily best, countdown to the next daily on the Daily screen.
- **Share card**: results → SHARE renders a 1080×1350 card (banked,
  distance, best line, coins, tier, character, city, daily badge) —
  save PNG, system share sheet where available, or copy a challenge line.
- **Cities**: Mumbai → Delhi (100 total banked) → Jaipur (250) → Kolkata
  (500) → Bengaluru (900). Each re-themes signs/palette and emphasises a
  signature hazard (scooters, barricades, cow, puddles, shifters).
- **Trophies + stats**: 12 achievements with coin rewards and toasts,
  lifetime stats and top-5 runs history. All local, v1/v2 saves migrate.
- **Festival seasons**: Diwali/Holi/monsoon overlays auto by date
  (approx. season windows), preview/force/off from the menu festival button.

## Sound

100% WebAudio synth, zero audio files. The dhol is modelled as two heads —
bass membrane pitch-drop (~90→55Hz) with inharmonic body modes and hand
slap, treble skin (~220Hz) with stick click — playing a keherwa 8-beat
pattern (Dha Ge Na Ti | Na Ke Dhi Na) with humanised timing/velocity, fills
every 4 cycles, manjira/claps/crowd layers as your line grows, generated
street reverb and gentle limiting. Hero arms strike in sync with the beat.
Starts on first tap; mute persists; game reads fully muted.

## Build & test

```sh
node tools/build.js          # concat src/ -> dist/index.html (fails if >280KB or external refs)
node --test 'test/*.test.js' # 154 tests incl. 10,000-chunk fairness fuzz + shop + v3 meta
```

Source: `src/config|rng|collide|save|meta|spawn|logic|particles|audio|render|main.js`
(pure logic Node-testable; `ARCHITECTURE.md` is the module contract).
540×960 logical portrait, DPR-capped, sprite-cached, pooled particles,
reduced-motion respected.

Verified headlessly: full test suite, fairness fuzz, tutorial/difficulty/
blast/gate/exit/shop sims, render smoke across modes/themes/shop tabs.
**Not** verified here (no browser in build VM): exact visuals, touch feel,
fps and dhol mix on a real phone — Pratik's playtest is the gate.

## Distribution (ready, not published)

- **PWA**: `manifest.webmanifest` + `icon.svg` + `sw.js` (cache-first,
  versioned `baraat-run-v3` — bump on release). Registered only on http(s);
  the single-file build still works offline from `file://`. Chrome's
  install prompt generally wants PNG 192/512 icons — see
  `docs/STORE-LISTING.md` for the generate-at-deploy fix (repo snapshot
  pushes are UTF-8 only, so no binary icons are committed).
- **GitHub Pages**: `.github/workflows/pages.yml` builds and deploys on
  push to `main`. One-time enable by repo owner: **Settings → Pages →
  Build and deployment → Source: GitHub Actions**. Then live at
  `https://mikeyjane112.github.io/baraat-run/`.
- **Store + growth pack**: `docs/STORE-LISTING.md` (Play listing, data
  safety, screenshot list, Capacitor checklist + costs) and
  `docs/REEL-KIT.md` (3 ready Reel scripts for @dev.prat1k). Nothing has
  been published or posted.
- **Assets + Play pack (Phase 5)**: `assets/` (logo/banner/icons +
  `brand/brand-guidelines.md` + reproducible `generate_assets.py`),
  `play-store/` (512 icon, 1024×500 feature graphic, 8 phone
  screenshots 1080×1920, 2 tablet renders), and **`final.md`** — the
  copy-paste Play Console answer sheet (every form question answered,
  `[FILL]` items marked). PNGs are generated locally (snapshot pushes
  are UTF-8 text only; drag-upload PNGs via GitHub UI if wanted in
  repo). Screenshots are authored marketing renders in game style —
  replace/verify with real phone captures before Play submission
  (mapping in `play-store/screenshots/README.md`).
- **Home screen**: minimal — title, hero, one PLAY button, difficulty
  pill, Daily/Shop/Cities row, quiet How/Sound/Share/Stats row;
  missions + last run live on the Stats screen.

## Next steps

1. Pratik playtests v3; tune feel/difficulty/dhol mix/shop prices.
2. Enable GitHub Pages (steps above) for a shareable link + PWA install.
3. Shoot Reel 1 from `docs/REEL-KIT.md`; share-card loop does the rest.
4. Capacitor wrapper for Play Store when ready — follow `final.md` end to end.
