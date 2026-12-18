// Baraat Run — tuning constants. Pure data, no DOM.
// V2: harder baraat curve after a gentle opening, dhol blast, choice
// gates, dancer types, combo tiers, streets, difficulty profiles.
// All v1 keys are kept (values retuned where v2 asks for more bite).
globalThis.BR = globalThis.BR || {};
(function (BR) {
  'use strict';

  BR.CONFIG = {
    // Logical portrait stage (see ARCHITECTURE.md coordinates).
    W: 540,
    H: 960,
    STREET_L: 46,
    STREET_R: 494,
    PLAYER_SCREEN_Y: 700,
    PLAYER_X_MIN: 70,
    PLAYER_X_MAX: 470,
    PLAYER_START_X: 270,

    // Auto-run speed (px/s). V1 was 250 -> 380 over ~2000m, which read
    // as "too simplistic": by 60s you were only doing ~270. V2 keeps
    // SPEED0 (tutorial timings are scripted around it), holds a gentle
    // opening, then ramps to a much higher ceiling by ~2 minutes.
    // Curve shape lives in logic.js BR.difficultyAt; constants here:
    //   t<=SPEED_GENTLE_T : SPEED0 + span*GENTLE_FRAC*(t/GENTLE_T)^2
    //   then ease to SPEED_MAX at SPEED_RAMP_T.
    SPEED0: 250,
    SPEED_MAX: 515, // v1: 380, v2: 460 — Phase 7 bot sims: competent
    // steering was near-immortal at 460 (0-1 hits/400s); 515 + the
    // mood clock below put a good Baraat run at ~2 minutes.
    SPEED_RAMP_PX: 45000, // v1: 100000 (kept for compat; curve is time-based)
    SPEED_GENTLE_T: 30, // first ~30s stay gentle (tutorial: 60s grace)
    SPEED_RAMP_T: 100, // full speed by ~100s of curve time (was 120)
    SPEED_GENTLE_FRAC: 0.12, // only 12% of the span during the gentle part
    STREET_SPEED_STEP: 8, // +px/s per street after the first...
    STREET_SPEED_CAP: 40, // full-rate cap (reached street 6)...
    STREET_SPEED_STEP_LATE: 3, // ...then +3/street forever (no flatten)

    // Mood (0..100) drains per second; venues refill it, chai tops it up.
    // V2 base 1.65 (v1: 1.3), scaled by difficulty profile, street and
    // curve-time factor in logic (gentle early, ~1.95/s late on baraat).
    // A 35-45s venue leg at speed costs ~55-75 mood before join bonuses,
    // so banking/chai/blast coins matter, but a clean leg never starves.
    // Phase 7: mood is THE clock and it never bound — a steering bot
    // ran 400s+ because a venue leg cost ~70 of the 100 refill.
    // 3.35 base + steeper street steps (soft early curve mults):
    // street 1-2 legs are safe,
    // street 3+ a leg costs ~100-135, so chai/joins/blast-gathering
    // (player agency) decide whether you reach the next venue.
    MOOD_DRAIN: 3.35, // was 2.05 (anti-snowball), 1.65 before that
    MOOD_GENTLE_MULT: 0.5, // curve t < 30 (opening stays forgiving)
    MOOD_MID_MULT: 0.78, // curve t < 60
    MOOD_LATE_MULT: 1.12, // curve t < 90
    MOOD_MAX_MULT: 1.25, // curve t >= 90
    STREET_MOOD_STEP: 0.11, // +11% drain per street...
    STREET_MOOD_CAP: 0.66, // full-rate cap (reached street 7)...
    STREET_MOOD_STEP_LATE: 0.035, // ...then +3.5%/street forever
    JOIN_MOOD: 1,
    CHAI_MOOD: 35,
    HIT_MOOD: 10, // head hits sting mood too (no-dodge tax; was 8)

    // Venue gate spacing in world px. At v2 speeds a leg is ~30-45s.
    VENUE_GAP: [12500, 16250], // Phase 7: was [11250,15000]; longer
    // legs make the mood clock + banking rhythm bite (tutorial's
    // scripted first venue at SPEED0*35 is unaffected)
    FIRST_VENUE_FRAC: 0.78, // first leg of a normal run is shorter:
    // first bank lands ~38s in (the hook), full legs after that

    // Conga line. LINE_CAP is a hard effective cap: joins past it
    // convert to OVERFLOW_COINS instead of growing the line, so a
    // no-dodge centre run cannot snowball to line 55-79 / thousands
    // of coins. MULT_CAP 3 (was 6): line length already pays via
    // valueSum, a x6 multiplier on top double-counted it.
    DANCER_SPACING: 34,
    TRAIL_STEP: 6, // record head path every ~6px
    LINE_CAP: 30,
    OVERFLOW_COINS: 2, // per dancer who would join past LINE_CAP
    MULT_CAP: 3, // lineMultiplier cap: 1 + floor(line/5), max x3
    // Bank payout soft cap: first BANK_VALUE_SOFT of valueSum pays
    // full, excess pays BANK_VALUE_EXCESS fraction (before mults).
    // Line-10 bank math is unchanged; a capped 30-line no longer
    // pays ~400+ coins per venue.
    BANK_VALUE_SOFT: 10,
    BANK_VALUE_EXCESS: 0.1,
    // Total pre-shop bank multiplier cap: lineMult x tierMult x gate
    // coinMult is capped here, so gate x2 + DHAMAKA tier (x3 x1.6 x2
    // = x9.6) cannot overwhelm the soft value cap. x7.5 keeps the
    // line-10/Baraat-tier/gate bank (x3 x1.25 x2) exactly as before;
    // only the DHAMAKA+gate excess is trimmed. Shop coinMult (earned)
    // applies on top of the capped product.
    BANK_MULT_CAP: 7.5,
    // Ghost dancers (shed scatter / bank pour-in, drawn by render):
    // logic-owned state.ghosts, hard-capped so a 30-line bank is the
    // worst case and the pool can never grow unbounded.
    GHOST_CAP: 30,
    GHOST_T: 0.9, // seconds a ghost lives (render fades by life/maxLife)

    // Dancer types (v2). value = banked-coin weight at a venue (people
    // banked still counts heads). kid: small, feeds combo on join.
    // aunty: worth 3. vip: worth 5 and widens join radius while in line.
    // uncle: worth 2 but wobbles your steering briefly on join.
    DANCER_VALUES: { normal: 1, kid: 1, aunty: 3, vip: 5, uncle: 2 },
    // SINGLE SOURCE for dancer value+scale: spawn stamps e.value /
    // e.scale from these tables and logic copies them onto the line.
    // e.scale / line scale is the FINAL render scale (render must
    // not multiply by its own kind scale again).
    DANCER_SCALES: { normal: 1, kid: 0.72, aunty: 1.15, vip: 1.1, uncle: 1.05 },
    // Join mood is small and logic applies diminishing returns as
    // the line grows past 15 (see joinMoodGain in logic.js), so
    // mood is a real clock instead of pinned at 100.
    DANCER_JOIN_MOOD: { normal: 1, kid: 1, aunty: 2, vip: 3, uncle: 1.5 },
    VIP_JOIN_BONUS_R: 36, // extra join radius while a VIP is in the line
    WOBBLE_T: 2.5, // uncle steering wobble duration (s)
    WOBBLE_PUSH: 150, // px/s sinusoidal steering push while wobbling

    // Forgiving radii (px). Head hitbox is much smaller than the sprite.
    HEAD_R: 16,
    FOLLOWER_R: 11,
    JOIN_R: 46, // dancer joins within this of the head
    DJ_JOIN_R: 72, // join radius while DJ zone is active
    MAGNET_R: 138, // join radius while garland magnet is active
    PICKUP_R: 44,
    NEAR_BAND: 80, // Phase 7: was 50. Threading a late puddle-pair
    // gap dead-centre puts you ~122px from a puddle centre; the
    // shrunk hitbox (r*0.62) + HEAD_R is only ~43px, so clearance
    // reads ~79px and at band 50 that clean thread earned NO
    // near-miss (felt unrewarded/invisible) even though the visual
    // gap to the splash art is ~30px. 80 makes gap-threading read;
    // cruising the far side of the street still earns nothing.

    // Steering feel: drag is eased toward targetX, keys steer directly.
    // Phase 7 audit: 640px/s drag crossed the 400px street in 0.63s
    // vs >=420px obstacle-row spacing — dodging was free. 560 still
    // crosses in ~0.75s (responsive, no ice rink) but a late read at
    // top speed now costs something. STEER_EASE stays snappy: the
    // head reaches ~90% of desired velocity in ~0.16s.
    STEER_SPEED: 420, // px/s at full key steer (was 450)
    DRAG_MAX_SPEED: 560, // px/s cap while chasing a drag target (was 640)
    DRAG_GAIN: 10, // 1/s proportional gain toward targetX (was 11)
    STEER_EASE: 14, // 1/s velocity easing (no snapping, no ice rink)
    DRAG_DEADZONE: 3, // px: ignore sub-3px drag jitter (was hard-coded 2)
    STEER_DEADZONE: 0.08, // analog steer below this is rest (was 0.01)
    STEER_CURVE: 1.25, // analog shaping: sign*|s|^curve, fine low-end
    // control, full speed still at full tilt; digital keys unaffected

    // Dhol blast (v2 verb): tap / Space / blast button. Shockwave pulls
    // dancers in radius into the line and clears soft hazards; hard
    // hazards are pushed + stunned (non-colliding) briefly. Tapping on
    // the beat cuts the cooldown and pays bonus coins + combo.
    BLAST_CD: 4, // seconds between blasts
    BLAST_R: 205, // shockwave radius around the head
    BLAST_MAX_JOINS: 6, // was 12: blast gathered a whole leg at once // cap dancers pulled in by one blast
    BLAST_ONBEAT_CD_MULT: 0.6, // on-beat tap: cooldown cut by 40%
    ONBEAT_WINDOW: 0.18, // beatPhase <0.18 or >0.82 counts on-beat (~+-65ms at 162bpm matra)
    ONBEAT_COINS: 1, // base bonus, +1 per streak step (capped): was 5/+2,
    ONBEAT_STREAK_COIN_CAP: 0, // flat +1: perfect on-beat spam paid ~900/run
    NEAR_COIN_CAP: 4, // near-miss coin award = min(combo, this)
    STUN_T: 2.5, // hard hazards stunned/pushed by a blast (s)
    STUN_PUSH: 40, // px a stunned hazard is shoved sideways

    // Choice gates (v2): steer through one side, only that side applies.
    GATE_DANCERS: 5, // 'dancers' side: +5 join instantly
    GATE_COIN_MULT: 2, // 'coins' side: x2 coins at the NEXT bank

    // Shield pickup / gate side: absorbs one head hit, then gone.
    SHIELD_T: 20, // seconds a held shield lasts if unused

    // Combo + tiers (v2). Combo increments on near-miss / on-beat blast
    // / gate / kid join, decays after COMBO_WINDOW without a refresh.
    // Tier score = line length + combo*COMBO_TIER_WEIGHT.
    COMBO_WINDOW: 5, // v1: 6 — decay a touch faster
    COMBO_TIER_WEIGHT: 2,
    TIERS: [
      { level: 0, name: 'Warm-up', mult: 1, minScore: 0 },
      { level: 1, name: 'Baraat', mult: 1.25, minScore: 8 },
      { level: 2, name: 'Full Baraat', mult: 1.4, minScore: 16 },
      { level: 3, name: 'DHAMAKA', mult: 1.6, minScore: 26 }
    ],

    // Difficulty profiles (v2). Multipliers on speed / mood drain /
    // spawn density / dancers shed per head hit. 'baraat' is the new
    // harder default curve; chill is the v1-ish comfort setting.
    DIFFICULTIES: {
      // Phase 7: profiles spread wider around the new mood clock —
      // Chill's mood 0.64 keeps legs comfortably refillable, Dhamaka
      // mood 1.32 + density 1.35 bites from street 2.
      chill:   { name: 'chill',   label: 'Chill',   speed: 0.85, mood: 0.64, density: 0.8,  shed: 0.8 },
      baraat:  { name: 'baraat',  label: 'Baraat',  speed: 1,    mood: 1,    density: 1.05, shed: 1 },
      dhamaka: { name: 'dhamaka', label: 'Dhamaka', speed: 1.18, mood: 1.32, density: 1.35, shed: 1.25 }
    },
    DEFAULT_DIFFICULTY: 'baraat',
    STREET_DENSITY_STEP: 0.07, // spawn density +7% per street (cap below)
    STREET_DENSITY_CAP: 0.35,
    DENSITY_GENTLE_MULT: 0.7, // curve t < 30: thinner street

    // Silent easing: after a head hit the street breathes for a few
    // seconds (state.easeT; spawn reads it / difficultyAt().density).
    EASE_T: 6,
    EASE_T_HARD: 9, // after 3+ head hits in a run, ease longer
    EASE_SPEED_MULT: 0.92,
    EASE_DENSITY_MULT: 0.65,

    // Shed tuning: head hit sheds max(base, ceil(SHED_FRAC x line))
    // (base +1 at high speed, all scaled by difficulty profile), so
    // a hoarded line is fragile: line 30 sheds 6, line 20 sheds 4.
    SHED_BASE: 3,
    SHED_FRAC: 0.2, // proportional shed (was a nominal 12%)
    SHED_GRACE: 2, // tutorial grace cap (gentle while learning)
    SHED_HIGH_SPEED: 400, // px/s at/above which hits shed one extra
    SHED_MAX: 8, // dhamaka line-30: ceil(6 x 1.25) = 8

    // Moving hazards (v2) defaults when spawn omits fields. Logic moves
    // x = baseX + sin(time*freq + phase) * amp; scooters cross with vx.
    BARREL_AMP: 70,
    BARREL_FREQ: 1.6,
    SHIFTER_AMP: 90,
    SHIFTER_FREQ: 1.1,
    SCOOTER_VX: 170,
    // DJ truck bass zone: pushes steering sideways while you are in it.
    // The truck itself is a zone, not a solid (no shed for touching it).
    DJTRUCK_ZONE_R: 150, // lateral reach of the bass push
    DJTRUCK_ZONE_H: 190, // longitudinal reach (world px either side)
    DJTRUCK_PUSH: 280, // px/s steering push away from the truck

    // Timers (seconds).
    INVULN_T: 1.25, // v1: 1.5 — less free passage after a hit
    MAGNET_T: 8,
    DJ_T: 6,
    DJ_SPEED_MULT: 1.15,
    REVIVE_T: 5,
    TUTORIAL_GRACE_T: 60, // cannot die / mood floored for the first minute
    TUTORIAL_CURVE_OFFSET: 30, // tutorial runs the hard curve 30s late,
    // so the speed/mood ramp starts smoothly as grace ends at 60s.

    // ---------- feedback feel tiers (Phase 7) ----------
    // logic stamps every event with `feel` from this table (see
    // BR.feelFor in logic.js): main/render read trauma (0..1, shake
    // amplitude ~ trauma^2, decay ~1.6/s) and hitStopMs (freeze/slow
    // the sim that long, real-time) instead of hard-coding their own
    // numbers per event type. Tiers stay proportional: routine joins
    // never freeze the game, only hit/bank/blast/over do, all under
    // the ~150ms input-blocking ceiling. Haptics are NOT here: main
    // owns BR.hapticPattern (join/bank/hit/blast/onbeat) — one source.
    // `popMs` is the suggested scale-pop / floater emphasis window.
    FEEL: {
      join:     { tier: 'small',  trauma: 0.12, hitStopMs: 0,   popMs: 180 },
      nearmiss: { tier: 'small',  trauma: 0.16, hitStopMs: 0,   popMs: 220 },
      wah:      { tier: 'small',  trauma: 0.18, hitStopMs: 0,   popMs: 260 },
      pickup:   { tier: 'small',  trauma: 0.14, hitStopMs: 0,   popMs: 220 },
      coin:     { tier: 'small',  trauma: 0.08, hitStopMs: 0,   popMs: 160 },
      combo:    { tier: 'small',  trauma: 0.06, hitStopMs: 0,   popMs: 160 },
      gate:     { tier: 'medium', trauma: 0.32, hitStopMs: 35,  popMs: 300 },
      blast:    { tier: 'medium', trauma: 0.38, hitStopMs: 45,  popMs: 320 },
      onbeat:   { tier: 'medium', trauma: 0.30, hitStopMs: 30,  popMs: 300 },
      shield:   { tier: 'medium', trauma: 0.35, hitStopMs: 40,  popMs: 320 },
      shed:     { tier: 'medium', trauma: 0.42, hitStopMs: 50,  popMs: 320 },
      tier:     { tier: 'medium', trauma: 0.45, hitStopMs: 0,   popMs: 420 },
      revive:   { tier: 'medium', trauma: 0.45, hitStopMs: 0,   popMs: 450 },
      bank:     { tier: 'large',  trauma: 0.50, hitStopMs: 60,  popMs: 500 },
      venue:    { tier: 'large',  trauma: 0.40, hitStopMs: 0,   popMs: 450 },
      street:   { tier: 'small',  trauma: 0.10, hitStopMs: 0,   popMs: 300 },
      hit:      { tier: 'large',  trauma: 0.75, hitStopMs: 90,  popMs: 380 },
      over:     { tier: 'large',  trauma: 0.90, hitStopMs: 120, popMs: 600 }
      // bank with amount>=15 escalates in BR.feelFor (trauma 0.62,
      // hitStopMs 75) — mirrors main's big-bank celebration + haptics.
    },

    // Bazaar Pop palette. Chilli is hazard-only, marigold is reward.
    COLORS: {
      marigold: '#FFB627',
      chilli: '#E4572E',
      cream: '#FFF3D6',
      teal: '#0E7C7B',
      indigo: '#1D3557',
      pink: '#EF476F',
      green: '#0E7C7B',
      purple: '#7B2CBF',
      sky: '#4CC9F0',
      rose: '#FF8FA3',
      royal: '#4361EE',
      ink: '#272C47',
      street: '#FFE9A8',
      streetEdge: '#E9D6AC'
    },
    // Dancer outfit colours (never chilli — that reads as danger).
    PALETTE: ['#FFB627', '#0E7C7B', '#EF476F', '#7B2CBF', '#4CC9F0', '#0E7C7B', '#FF8FA3', '#4361EE']
  };

  // ---------- shop catalogue (coins only, NO real money / ads) ----------
  // Economy basis (logic.js banking: soft-capped valueSum x lineMult
  // (cap x3) x tierMult, LINE_CAP 30 with +2 overflow coins, small
  // near-miss / on-beat coins; anti-snowball pass re-simmed bots):
  //   typical skilled 180s run ~100-400 coins, not thousands.
  // Prices are set against the ~100-coin typical run, no grind wall:
  //   first upgrade 150        ~1-2 runs   (early hook)
  //   first character (DJ) 350 ~3-5 runs   (contract target)
  //   mid cosmetics/chars 600-1,250        ~6-13 runs
  //   top character 2,000      ~20 runs    (stretch goal)
  //   maxing one upgrade line  ~3,400-5,500 total, spread over levels
  //     so every level is individually reachable in a few runs.
  // Item shape: {id, cat, name, desc, price, perk, perkStats, maxLevel?,
  // prices?}. `perk` is the human-readable line for shop cards;
  // `perkStats` is what save.js BR.loadout aggregates (additive bonuses
  // joinRBonus/magnetRBonus/blastRBonus/revives, multipliers moodMult/
  // blastCdMult/coinMult/comboWindowMult; upgrade stats are PER LEVEL).
  // Cosmetics have empty perkStats: they are looks, not power.
  // Starter items (price 0) are owned+equipped by default in save.js.
  BR.SHOP_ITEMS = [
    // --- characters (starter + 4, each with a small perk) ---
    { id: 'classic', cat: 'character', name: 'Classic Dhol Player', price: 0,
      desc: 'The original baraat leader. Dhol, kurta, full josh.',
      perk: 'Starter — no perk, pure skill.', perkStats: {} },
    { id: 'dj', cat: 'character', name: 'DJ Bhai', price: 350,
      desc: 'Headphones on, bass up. The street cannot resist the drop.',
      perk: '+12 join radius, +18 magnet radius.',
      perkStats: { joinRBonus: 12, magnetRBonus: 18 } },
    { id: 'groom', cat: 'character', name: 'The Groom', price: 750,
      desc: 'Sehra, sherwani, and a wedding that simply cannot wait.',
      perk: 'Mood drains 8% slower.',
      perkStats: { moodMult: 0.92 } },
    { id: 'queen', cat: 'character', name: 'Dhol Queen', price: 1250,
      desc: 'Her dhol blast echoes three streets over. Bow down.',
      perk: '+30 dhol blast radius.',
      perkStats: { blastRBonus: 30 } },
    { id: 'bhangra', cat: 'character', name: 'Bhangra Star', price: 2000,
      desc: 'Shoulders bouncing, crowd roaring, coins raining.',
      perk: '+8% coins, combo window 25% longer.',
      perkStats: { coinMult: 1.08, comboWindowMult: 1.25 } },

    // --- dhol skins (starter + 3) ---
    { id: 'dholClassic', cat: 'dhol', name: 'Classic Dhol', price: 0,
      desc: 'Wood, rope and marigold paint. The trusty original.',
      perk: 'Starter skin.', perkStats: {} },
    { id: 'dholMarigold', cat: 'dhol', name: 'Marigold Dhol', price: 200,
      desc: 'Wrapped in fresh marigold garlands, venue-ready.',
      perk: 'Cosmetic only.', perkStats: {} },
    { id: 'dholRoyal', cat: 'dhol', name: 'Royal Velvet Dhol', price: 450,
      desc: 'Deep velvet, gold trim, groom-party approved.',
      perk: 'Cosmetic only.', perkStats: {} },
    { id: 'dholNeon', cat: 'dhol', name: 'Neon Dhol', price: 900,
      desc: 'Glow rings that pulse with every beat of the night street.',
      perk: 'Cosmetic only.', perkStats: {} },

    // --- dancer outfit packs (starter + 2) ---
    { id: 'outfitClassic', cat: 'outfit', name: 'Classic Baraat Outfits', price: 0,
      desc: 'The full rainbow of kurta colours your line already rocks.',
      perk: 'Starter pack.', perkStats: {} },
    { id: 'outfitFestival', cat: 'outfit', name: 'Festival Outfit Pack', price: 250,
      desc: 'Brighter pinks, teals and golds for the whole conga line.',
      perk: 'Cosmetic only.', perkStats: {} },
    { id: 'outfitRoyal', cat: 'outfit', name: 'Royal Baraat Pack', price: 600,
      desc: 'Indigo, royal blue and cream — a palace procession look.',
      perk: 'Cosmetic only.', perkStats: {} },

    // --- street themes (starter + 3; render maps id -> palette) ---
    { id: 'themeClassic', cat: 'theme', name: 'Bazaar Day', price: 0,
      desc: 'Sunny bazaar street, marigold bunting, cream walls.',
      perk: 'Starter theme.', perkStats: {} },
    { id: 'themeGolden', cat: 'theme', name: 'Golden Hour', price: 300,
      desc: 'Warm sunset glow over the whole procession route.',
      perk: 'Cosmetic only.', perkStats: {} },
    { id: 'themeMonsoon', cat: 'theme', name: 'Monsoon Evening', price: 750,
      desc: 'Teal-grey skies and glistening wet streets. Mind the puddles.',
      perk: 'Cosmetic only.', perkStats: {} },
    { id: 'themeNeonNight', cat: 'theme', name: 'Neon Night', price: 1400,
      desc: 'Indigo night street lit by pink and sky neon signs.',
      perk: 'Cosmetic only.', perkStats: {} },

    // --- leveled upgrades (price rises per level; prices[] is the
    //     per-level table, price === prices[0] for shop cards) ---
    { id: 'upMagnet', cat: 'upgrade', upgradeKey: 'magnet',
      name: 'Garland Magnet+', price: 150, maxLevel: 5,
      prices: [150, 270, 490, 880, 1580],
      desc: 'A bigger welcome: dancers join from further away.',
      perk: 'Per level: +4 join radius, +16 magnet radius.',
      perkStats: { joinRBonus: 4, magnetRBonus: 16 } },
    { id: 'upMood', cat: 'upgrade', upgradeKey: 'mood',
      name: 'Chai Stamina', price: 150, maxLevel: 5,
      prices: [150, 270, 490, 880, 1580],
      desc: 'Kulhad chai before the run. The mood lasts longer.',
      perk: 'Per level: mood drains 4% slower.',
      perkStats: { moodMult: 0.96 } },
    { id: 'upBlast', cat: 'upgrade', upgradeKey: 'blast',
      name: 'Turbo Dhol', price: 200, maxLevel: 5,
      prices: [200, 360, 650, 1170, 2100],
      desc: 'Tighter skin, faster hands, quicker blasts.',
      perk: 'Per level: blast cooldown 8% shorter.',
      perkStats: { blastCdMult: 0.92 } },
    { id: 'upRevive', cat: 'upgrade', upgradeKey: 'revive',
      name: 'Encore!', price: 600, maxLevel: 2,
      prices: [600, 1500],
      desc: 'The baraat refuses to stop. Extra revive each run.',
      perk: 'Per level: +1 revive per run (max 3 total).',
      perkStats: { revives: 1 } },
    { id: 'upCoin', cat: 'upgrade', upgradeKey: 'coin',
      name: 'Shagun Envelope', price: 250, maxLevel: 5,
      prices: [250, 475, 900, 1710, 3250],
      desc: 'Generous relatives at every venue. More coins banked.',
      perk: 'Per level: +5% coins at venues.',
      perkStats: { coinMult: 1.05 } }
  ];

  // ---------- cities (v3) ----------
  // Unlock by save.stats.totalBanked (lifetime dancers banked). A
  // typical run banks ~15-25, so Delhi lands in ~5-8 runs, Jaipur in
  // ~12-18, Kolkata ~25-35 and Bengaluru is the long stretch.
  // `emphasis` is an obstacle kind spawn.js weights more heavily
  // (weights only — chunk fairness/gating unchanged). sky/accent/
  // building (+palette mirror) are render theming hooks; signs are
  // shop-board words render can cycle on buildings.
  BR.CITIES = [
    { id: 'mumbai', name: 'Mumbai', unlockBanked: 0, emphasis: 'scooter',
      signs: ['CHAI', 'VADA PAV', 'LOCAL', 'BANDRA', 'JUHU'],
      sky: '#4CC9F0', accent: '#FFB627', building: '#E0AC69',
      palette: { sky: '#4CC9F0', accent: '#FFB627', building: '#E0AC69', building2: '#F2762E', street: '#FFE9A8' } },
    { id: 'delhi', name: 'Delhi', unlockBanked: 100, emphasis: 'barricade',
      signs: ['CHAAT', 'METRO', 'PARANTHE', 'DILLI', 'CONNAUGHT'],
      sky: '#E0AC69', accent: '#E4572E', building: '#C68642',
      palette: { sky: '#E0AC69', accent: '#E4572E', building: '#C68642', building2: '#8D5524', street: '#E9D6AC' } },
    { id: 'jaipur', name: 'Jaipur', unlockBanked: 250, emphasis: 'cow',
      signs: ['LASSI', 'HAWA MAHAL', 'JOHARI', 'PINK CITY', 'KACHORI'],
      sky: '#FF8FA3', accent: '#EF476F', building: '#FF8FA3',
      palette: { sky: '#FF8FA3', accent: '#EF476F', building: '#FF8FA3', building2: '#A07E8E', street: '#FFF3D6' } },
    { id: 'kolkata', name: 'Kolkata', unlockBanked: 500, emphasis: 'puddle',
      signs: ['ROSOGOLLA', 'TRAM', 'HOWRAH', 'MISHTI', 'PARK ST'],
      sky: '#7FE3D4', accent: '#0E7C7B', building: '#E0AC69',
      palette: { sky: '#7FE3D4', accent: '#0E7C7B', building: '#E0AC69', building2: '#9A5B23', street: '#E9D6AC' } },
    { id: 'bengaluru', name: 'Bengaluru', unlockBanked: 900, emphasis: 'shifter',
      signs: ['FILTER COFFEE', 'IDLI', 'MG ROAD', 'METRO', 'DOSA'],
      sky: '#CDAE7C', accent: '#474D68', building: '#CDAE7C',
      palette: { sky: '#CDAE7C', accent: '#474D68', building: '#CDAE7C', building2: '#2E9E5B', street: '#FFF3D6' } }
  ];

  // ---------- achievements (v3) ----------
  // metric keys are resolved by save.js achievementMetric() from
  // save.stats / save.best / save.shop.owned / save.daily.
  // Rewards are modest vs a ~100-coin run: early ones are a nudge,
  // the stretch ones (streak 7, 500 banked) pay like a good run.
  BR.ACHIEVEMENTS = [
    { id: 'first-bank', name: 'Pehli Delivery', desc: 'Bank your first dancer at a venue', metric: 'totalBanked', target: 1, reward: 25 },
    { id: 'bank-25-run', name: 'Full Baraat Delivery', desc: 'Bank 25 dancers in one run', metric: 'bestBanked', target: 25, reward: 100 },
    { id: 'line-30', name: 'Tees Ka Tadka', desc: 'Grow a line of 30 dancers', metric: 'bestLine', target: 30, reward: 150 },
    { id: 'dhamaka-tier', name: 'DHAMAKA!', desc: 'Reach the DHAMAKA combo tier', metric: 'bestTier', target: 3, reward: 150 },
    { id: 'onbeat-10', name: 'Beat Pe Beat', desc: 'Hit 10 on-beat dhol blasts in total', metric: 'onBeats', target: 10, reward: 75 },
    { id: 'cow-whisperer', name: 'Cow Whisperer', desc: 'Near-miss 10 cows in total', metric: 'cowNearMisses', target: 10, reward: 75 },
    { id: 'daily-first', name: 'Aaj Ka Baraat', desc: 'Play your first Daily Baraat', metric: 'dailyPlays', target: 1, reward: 50 },
    { id: 'streak-3', name: 'Teen Din Josh', desc: 'Reach a 3-day daily streak', metric: 'dailyStreak', target: 3, reward: 100 },
    { id: 'streak-7', name: 'Hafta Bhar Baraat', desc: 'Reach a 7-day daily streak', metric: 'dailyStreak', target: 7, reward: 250 },
    { id: 'collector-5', name: 'Shop Collector', desc: 'Own 5 shop items', metric: 'shopOwned', target: 5, reward: 50 },
    { id: 'venues-5-run', name: 'Venue Hopper', desc: 'Deliver to 5 venues in one run', metric: 'bestVenues', target: 5, reward: 125 },
    { id: 'banked-500', name: 'Paanch Sau Paar', desc: 'Bank 500 dancers in total', metric: 'totalBanked', target: 500, reward: 200 }
  ];

  // Starter (price 0) item per equippable category; save.js defaults
  // owned/equipped from these and falls back to them on bad data.
  BR.SHOP_STARTERS = {
    character: 'classic', dhol: 'dholClassic',
    outfit: 'outfitClassic', theme: 'themeClassic'
  };
})(globalThis.BR);
if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
