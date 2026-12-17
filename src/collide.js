// Baraat Run — forgiving collision helpers + recorded-path sampling.
// Pure logic, no DOM. Hitboxes are deliberately smaller than sprites:
// clipping a corner should feel like a near miss, not a punishment.
globalThis.BR = globalThis.BR || {};
(function (BR) {
  'use strict';

  BR.circleHit = function (ax, ay, ar, bx, by, br) {
    var dx = ax - bx;
    var dy = ay - by;
    var rr = ar + br;
    return dx * dx + dy * dy <= rr * rr;
  };

  // Shrunk circular hitbox for an entity. The cow is the exception:
  // she is wide, placid, and the line splitting around her is the moment,
  // so her body blocks honestly (slightly wider than her base radius).
  BR.entityHitbox = function (e) {
    if (!e) return { x: 0, y: 0, r: 0 };
    var r;
    if (e.type === 'venue') {
      // Gate spans the whole street; crossing its y banks the line.
      return { x: typeof e.x === 'number' ? e.x : 270, y: e.y, r: e.r || 240 };
    }
    if (e.type === 'obstacle') {
      if (e.kind === 'cow') {
        r = Math.max((e.r || 44) * 1.15, (e.w || 0) * 0.46);
      } else if (e.kind === 'barricade') {
        // Wide but shallow: circle approx capped so it does not
        // trigger far above/below the boards.
        r = Math.min(52, Math.max(20, (e.w || e.r * 2 || 90) * 0.38));
      } else {
        // puddle and anything else: well inside the splash art.
        r = (e.r || 34) * 0.62;
      }
    } else if (e.type === 'dancer') {
      r = (e.r || 18) * 0.85;
    } else if (e.type === 'pickup') {
      r = (e.r || 20) * 0.9;
    } else {
      r = (e.r || 20) * 0.7;
    }
    return { x: e.x, y: e.y, r: r };
  };

  // Position `distBehind` px behind the head along the recorded path.
  // Trail is oldest -> newest, entries {x, y, d} with d = cumulative
  // path distance. Followers sit on the exact path the head took, so
  // the conga line snakes instead of cutting corners.
  BR.sampleTrail = function (trail, distBehind) {
    if (!trail || trail.length === 0) return { x: 0, y: 0 };
    var head = trail[trail.length - 1];
    if (!(distBehind > 0) || trail.length === 1) return { x: head.x, y: head.y };

    // Fast path: cumulative distances present and monotonic.
    if (typeof head.d === 'number' && typeof trail[0].d === 'number') {
      var target = head.d - distBehind;
      if (target <= trail[0].d) return { x: trail[0].x, y: trail[0].y };
      var lo = 0;
      var hi = trail.length - 1;
      while (lo < hi) {
        var mid = (lo + hi) >> 1;
        if (trail[mid].d < target) lo = mid + 1;
        else hi = mid;
      }
      var b = trail[lo];
      var a = trail[Math.max(0, lo - 1)];
      var span = b.d - a.d;
      var t = span > 0 ? (target - a.d) / span : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }

    // Fallback: walk segments from the head backwards.
    var remaining = distBehind;
    for (var i = trail.length - 1; i > 0; i--) {
      var p = trail[i];
      var q = trail[i - 1];
      var dx = p.x - q.x;
      var dy = p.y - q.y;
      var seg = Math.sqrt(dx * dx + dy * dy);
      if (seg >= remaining) {
        var f = seg > 0 ? remaining / seg : 0;
        return { x: p.x - dx * f, y: p.y - dy * f };
      }
      remaining -= seg;
    }
    return { x: trail[0].x, y: trail[0].y };
  };
})(globalThis.BR);
if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
