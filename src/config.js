// Baraat Run — tuning constants. Pure data, no DOM.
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

    // Auto-run speed (px/s). Ramps SPEED0 -> SPEED_MAX over the run,
    // with gentle sawtooth rest beats and a brief ease after each venue.
    SPEED0: 250,
    SPEED_MAX: 380,
    SPEED_RAMP_PX: 100000, // ~2000m to reach full speed

    // Mood (0..100) drains per second; venues refill it, chai tops it up.
    // At 1.3/s a 45-60s venue leg costs ~60-78 mood before join bonuses,
    // so banking (or a chai) matters but a clean leg never starves you.
    MOOD_DRAIN: 1.3,
    JOIN_MOOD: 2,
    CHAI_MOOD: 35,
    HIT_MOOD: 5,

    // Venue gate spacing in world px: 45-60s of travel at SPEED0.
    VENUE_GAP: [11250, 15000],

    // Conga line.
    DANCER_SPACING: 34,
    TRAIL_STEP: 6, // record head path every ~6px
    MULT_CAP: 6, // lineMultiplier cap: 1 + floor(line/5), max x6

    // Forgiving radii (px). Head hitbox is much smaller than the sprite.
    HEAD_R: 16,
    FOLLOWER_R: 11,
    JOIN_R: 46, // dancer joins within this of the head
    DJ_JOIN_R: 72, // join radius while DJ zone is active
    MAGNET_R: 138, // join radius while garland magnet is active
    PICKUP_R: 44,
    NEAR_BAND: 58, // extra clearance beyond a hit that still counts "WAH!"

    // Steering feel: drag is eased toward targetX, keys steer directly.
    STEER_SPEED: 450, // px/s at full key steer
    DRAG_MAX_SPEED: 640, // px/s cap while chasing a drag target
    DRAG_GAIN: 11, // 1/s proportional gain toward targetX
    STEER_EASE: 14, // 1/s velocity easing (no snapping, no ice rink)

    // Timers (seconds).
    INVULN_T: 1.5,
    MAGNET_T: 8,
    DJ_T: 6,
    DJ_SPEED_MULT: 1.15,
    REVIVE_T: 5,
    COMBO_WINDOW: 6,
    TUTORIAL_GRACE_T: 60, // cannot die / mood floored for the first minute

    // Bazaar Pop palette. Chilli is hazard-only, marigold is reward.
    COLORS: {
      marigold: '#FFB627',
      chilli: '#E4572E',
      cream: '#FFF3D6',
      teal: '#0E7C7B',
      indigo: '#1D3557',
      pink: '#EF476F',
      green: '#2A9D8F',
      purple: '#7B2CBF',
      sky: '#4CC9F0',
      rose: '#FF8FA3',
      royal: '#4361EE',
      ink: '#22223B',
      street: '#F4E3C1',
      streetEdge: '#E8CF9F'
    },
    // Dancer outfit colours (never chilli — that reads as danger).
    PALETTE: ['#FFB627', '#0E7C7B', '#EF476F', '#7B2CBF', '#4CC9F0', '#2A9D8F', '#FF8FA3', '#4361EE']
  };
})(globalThis.BR);
if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
