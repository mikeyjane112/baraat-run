// Baraat Run — deterministic seeded RNG (mulberry32). Pure logic, no DOM.
globalThis.BR = globalThis.BR || {};
(function (BR) {
  'use strict';

  // Accept numeric seeds directly; hash string seeds (e.g. a daily date
  // string like "2026-12-17") so the same day deals the same street.
  function hashSeed(seed) {
    if (typeof seed === 'number' && isFinite(seed)) return seed >>> 0;
    var s = String(seed == null ? 1 : seed);
    var h = 2166136261 >>> 0; // FNV-1a
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  BR.createRng = function (seed) {
    var a = hashSeed(seed);
    function next() {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296; // [0, 1)
    }
    return {
      next: next,
      // Float in [min, max).
      range: function (min, max) {
        return min + next() * (max - min);
      },
      // Integer in [min, max], both ends inclusive.
      int: function (min, max) {
        min = Math.ceil(min);
        max = Math.floor(max);
        if (max < min) return min;
        return min + Math.floor(next() * (max - min + 1));
      },
      pick: function (arr) {
        if (!arr || arr.length === 0) return undefined;
        return arr[Math.floor(next() * arr.length)];
      },
      chance: function (p) {
        return next() < p;
      }
    };
  };
})(globalThis.BR);
if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
