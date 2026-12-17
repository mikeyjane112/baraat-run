// Baraat Run — forgiving collision helpers + recorded-path sampling.
// Pure logic, no DOM. Hitboxes are deliberately smaller than sprites:
// clipping a corner should feel like a near miss, not a punishment.
// V2 kinds: scooter / barrel / shifter (moving), djtruck (bass zone),
// gate (choice pair), shield pickup, typed dancers (kid..vip scales).
globalThis.BR = globalThis.BR || {};
(function (BR) {
  'use strict';

  BR.circleHit = function (ax, ay, ar, bx, by, br) {
    var dx = ax - bx;
    var dy = ay - by;
    var rr = ar + br;
    return dx * dx + dy * dy <= rr * rr;
  };

  // Swept check for moving hazards / fast heads: does the segment
  // (x1,y1)->(x2,y2) pass within r of (cx,cy)? Forgiving by design —
  // logic passes an already-shrunk r, so a graze still reads as a miss.
  BR.segmentCircleHit = function (x1, y1, x2, y2, cx, cy, r) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    var len2 = dx * dx + dy * dy;
    var t = len2 > 0 ? ((cx - x1) * dx + (cy - y1) * dy) / len2 : 0;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    var px = x1 + dx * t - cx;
    var py = y1 + dy * t - cy;
    return px * px + py * py <= r * r;
  };

  // Shrunk circular hitbox for an entity. The cow is the exception:
  // she is wide, placid, and the line splitting around her is the moment,
  // so her body blocks honestly (slightly wider than her base radius).
  // Moving hazards are shrunk a little extra: they are already harder
  // to read, so the fairness budget goes to the player.
  BR.entityHitbox = function (e) {
    if (!e) return { x: 0, y: 0, r: 0 };
    var r;
    if (e.type === 'venue') {
      // Gate spans the whole street; crossing its y banks the line.
      return { x: typeof e.x === 'number' ? e.x : 270, y: e.y, r: e.r || 240 };
    }
    if (e.type === 'gate') {
      // Choice-gate side: a wide, shallow panel. Logic resolves gates
      // by crossing y + nearest side; this box is for render/validators.
      r = Math.max((e.w || 200) * 0.5, (e.h || 44) * 0.5);
      return { x: e.x, y: e.y, r: r };
    }
    if (e.type === 'obstacle') {
      if (e.kind === 'cow') {
        r = Math.max((e.r || 44) * 1.15, (e.w || 0) * 0.46);
      } else if (e.kind === 'barricade' || e.kind === 'shifter') {
        // Wide but shallow: circle approx capped so it does not
        // trigger far above/below the boards. Shifter slides sideways
        // (logic moves x), same forgiving box as a static barricade.
        r = Math.min(52, Math.max(20, (e.w || (e.r || 45) * 2 || 90) * 0.38));
      } else if (e.kind === 'scooter') {
        // Crossing hazard: compact body, extra shrink for motion.
        r = Math.min(40, Math.max(16, (e.r || 30) * 0.72));
      } else if (e.kind === 'barrel') {
        // Rolling barrel: round, a bit smaller than the art.
        r = Math.min(38, Math.max(15, (e.r || 28) * 0.75));
      } else if (e.kind === 'djtruck') {
        // Bass zone, not a solid in logic (it shoves steering instead).
        // Box describes the zone footprint for spawn validators/render.
        r = Math.max((e.r || 64) * 0.85, (e.w || 150) * 0.4);
      } else {
        // puddle and anything else: well inside the splash art.
        r = (e.r || 34) * 0.62;
      }
    } else if (e.type === 'dancer') {
      // Typed dancers: kid small, aunty/vip bigger (scale from spawn
      // or config); join radius in logic does the real work.
      var scale = typeof e.scale === 'number' && e.scale > 0 ? e.scale : 1;
      r = (e.r || 18) * 0.85 * scale;
    } else if (e.type === 'pickup') {
      // garland / chai / dj / shield: generous, pickups should feel kind.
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
