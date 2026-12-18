// Baraat Run — meta layer: Daily Baraat (IST), festival seasons, share card.
// Pure logic, no DOM creation: main owns canvas/download/WebShare/clipboard.
// Daily state lives in save.daily {lastDate,streak,freezeWeek,best,
// missionDate,plays}; every entry point heals a missing/partial daily in
// place, so pre-v3 saves need no migration here. Meta never mints coins:
// recordDailyResult returns `bonus` and the caller credits save.coins once.
globalThis.BR = globalThis.BR || {};
(function (BR) {
  'use strict';
  var DAY = 86400000, IST = 5.5 * 3600000; // Asia/Kolkata = UTC+5:30, no DST
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  // Strict whole numbers, capped: wrong types ('42', true) and huge
  // values sanitize to 0 / 1e9 instead of coercing into progress.
  function num(v) {
    return typeof v === 'number' && isFinite(v) && v > 0
      ? Math.min(1e9, Math.floor(v)) : 0;
  }
  function str(v, fallback) {
    return typeof v === 'string' && v ? v : fallback;
  }
  function hash(str) { // FNV-1a + avalanche -> uint32, stable across runs
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15;
    return h >>> 0;
  }
  // 'YYYY-MM-DD' -> days since epoch, or null if malformed/impossible.
  function keyDays(key) {
    var m = typeof key === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
    if (!m) return null;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]), d = new Date(t);
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? t / DAY : null;
  }
  function validKey(k) { return keyDays(k) !== null ? k : null; }
  function isoWeek(key) { // 'YYYY-Www' (freeze budget is per ISO week)
    var days = keyDays(key); if (days === null) return null;
    var thu = days - (((days + 3) % 7) + 7) % 7 + 3; // Thursday of this week
    var year = new Date(thu * DAY).getUTCFullYear();
    return year + '-W' + pad(Math.floor((thu - Date.UTC(year, 0, 1) / DAY) / 7) + 1);
  }

  BR.istDateKey = function (date) { // IST calendar date; missing/invalid -> now
    var t = date instanceof Date ? date.getTime() : (typeof date === 'number' ? date : NaN);
    var d = new Date((isFinite(t) ? t : Date.now()) + IST);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  };
  BR.dailySeed = function (dateKey) {
    return hash('baraat-daily:' + (validKey(dateKey) || BR.istDateKey())) || 0x9e3779b9;
  };

  // One mission per day, deterministic. Metrics are runStats keys; targets
  // are one-good-run sized (line cap 30, venue leg ~250m). Retuned
  // Phase 7 vs a human-ish bot (50 runs, replan 0.35s + noise, blast
  // ~1/10s): median at 90s was banked 52, distance 574m, maxLine 30,
  // onBeats 7, venues 2, coins 145; at 120s banked 76, distance 843m,
  // onBeats 9, venues 3, coins 219. Old distance/coins/onBeats targets
  // needed a 2-2.5min run even on the easy roll. Easy now lands in a
  // solid ~90s run, hard in a strong ~2min run.
  var MISSIONS = [ // [metric, text template, easy target, hard target]
    ['banked', 'Bank % dancers at venues', 35, 65], ['distance', 'Run %m in one baraat', 600, 950],
    ['maxLine', 'Grow a line of % dancers', 16, 24], ['onBeats', 'Land % on-beat dhol blasts', 4, 7],
    ['venues', 'Deliver your line to % venues', 2, 3], ['coins', 'Collect % coins', 130, 240]
  ];
  BR.DAILY_MISSION_BONUS = 100;
  BR.dailyMission = function (dateKey) {
    var key = validKey(dateKey) || BR.istDateKey(), h = hash('baraat-mission:' + key);
    var m = MISSIONS[h % 6], target = m[2 + (h >>> 8) % 2];
    return { id: m[0] + '-' + target, text: m[1].replace('%', target), metric: m[0], target: target, bonus: BR.DAILY_MISSION_BONUS };
  };

  BR.defaultDaily = function () {
    return { lastDate: null, streak: 0, freezeWeek: null, best: null, missionDate: null, plays: 0 };
  };
  // Heal save.daily in place (unknown fields preserved); a non-object save
  // gets a detached default so callers never throw.
  function ensureDaily(save) {
    if (!save || typeof save !== 'object') save = {};
    if (!save.daily || typeof save.daily !== 'object') save.daily = BR.defaultDaily();
    var d = save.daily, b = d.best;
    d.lastDate = validKey(d.lastDate); d.missionDate = validKey(d.missionDate);
    d.streak = num(d.streak); d.plays = num(d.plays);
    d.freezeWeek = typeof d.freezeWeek === 'string' && /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/.test(d.freezeWeek) ? d.freezeWeek : null;
    // Keep the best numbers even if only the date stamp is corrupt:
    // dropping the whole best lost a legit daily record on heal.
    d.best = b && typeof b === 'object'
      ? { dateKey: validKey(b.dateKey), banked: num(b.banked), coins: num(b.coins), distance: num(b.distance) } : null;
    return d;
  }
  function copyBest(b) { return b ? { dateKey: b.dateKey, banked: b.banked, coins: b.coins, distance: b.distance } : null; }

  // Snapshot for the daily screen. `streak` is the live streak: still shown
  // the day after a miss if this week's freeze can cover it, else 0.
  BR.dailyInfo = function (save, nowDate) {
    var now = nowDate instanceof Date && isFinite(nowDate.getTime()) ? nowDate : new Date();
    var key = BR.istDateKey(now), d = ensureDaily(save);
    var gap = d.lastDate ? keyDays(key) - keyDays(d.lastDate) : null;
    var freezeAvailable = d.freezeWeek !== isoWeek(key);
    return {
      dateKey: key, seed: BR.dailySeed(key), freezeAvailable: freezeAvailable,
      streak: gap !== null && (gap <= 1 || (gap === 2 && freezeAvailable)) ? d.streak : 0,
      best: copyBest(d.best), playedToday: d.lastDate === key,
      mission: BR.dailyMission(key), missionDone: d.missionDate === key,
      lastDate: d.lastDate, plays: d.plays,
      nextInMs: DAY - (((now.getTime() + IST) % DAY) + DAY) % DAY // to IST midnight
    };
  };

  // Fold one finished daily run into save.daily. Streak: +1 on consecutive
  // IST days; a single missed day is auto-covered by 1 freeze per ISO week
  // (week of the return day; freeze preserves, missed day does not count);
  // longer gaps reset to 1. Same-day replays touch best/plays only — no
  // streak or bonus double-count. Best is all-time daily best (banked,
  // then coins, then distance). Mission bonus is RETURNED, not credited:
  // caller adds return.bonus to save.coins exactly once; save.coins is
  // never touched here.
  BR.recordDailyResult = function (save, result, dateKey) {
    var key = validKey(dateKey) || BR.istDateKey(), r = result || {};
    // No real save = nowhere to stamp missionDate, so never return a
    // bonus: a detached daily would re-mint it on every call.
    if (!save || typeof save !== 'object') {
      var m0 = BR.dailyMission(key);
      return { streak: 0, freezeUsed: false, isBest: false, bonus: 0,
        missionDone: false, mission: m0, dateKey: key, best: null };
    }
    var d = ensureDaily(save);
    var run = { banked: num(r.banked), coins: num(r.coins), distance: num(r.distance) }, b = d.best;
    d.plays += 1;
    var isBest = !b || run.banked > b.banked || (run.banked === b.banked &&
      (run.coins > b.coins || (run.coins === b.coins && run.distance > b.distance)));
    if (isBest) d.best = { dateKey: key, banked: run.banked, coins: run.coins, distance: run.distance };
    var gap = d.lastDate ? keyDays(key) - keyDays(d.lastDate) : null, freezeUsed = false;
    if (gap === null || gap > 2) d.streak = 1;
    else if (gap === 1) d.streak += 1;
    else if (gap === 2) { // one missed day
      if (d.freezeWeek !== isoWeek(key)) { d.freezeWeek = isoWeek(key); freezeUsed = true; d.streak += 1; }
      else d.streak = 1;
    } // gap <= 0: same-day replay (or clock skew) — streak unchanged
    if (gap === null || gap > 0) d.lastDate = key;
    var mission = BR.dailyMission(key), bonus = 0;
    // missionDate is the once-per-date-ever guard, so clock skew
    // (gap < 0: lastDate in the future) must not make today's mission
    // impossible to earn; each dateKey can still pay only once.
    if (d.missionDate !== key && num(r[mission.metric]) >= mission.target) {
      bonus = mission.bonus; d.missionDate = key; // once per day, ever
    }
    return { streak: d.streak, freezeUsed: freezeUsed, isBest: isBest, bonus: bonus,
      missionDone: d.missionDate === key, mission: mission, dateKey: key, best: copyBest(d.best) };
  };

  // ---------- festival seasons ----------
  // Honest "season" windows: +/-4 days around the festival (the day varies
  // by city/observance), monsoon Jun 15 - Sep 15 every year.
  var FESTIVALS = {
    diwali: ['Diwali Season', 'Diyas lit, mithaas ready — the street glows.'],
    holi: ['Holi Season', 'Gulal in the air — every dancer, every colour.'],
    monsoon: ['Monsoon Season', 'First rain on hot streets — mind puddles.']
  };
  var FESTIVAL_DATES = { diwali: ['2026-11-08', '2027-10-29', '2028-10-17'],
    holi: ['2026-03-04', '2027-03-22', '2028-03-11'] }; // approx. day, 2026-28
  function festival(id) { return { id: id, name: FESTIVALS[id][0], tagline: FESTIVALS[id][1] }; }
  // override: 'auto' (default) | 'off' | festival id (forced, any date).
  // Diwali/Holi beat monsoon if windows ever overlap.
  BR.festivalFor = function (dateKey, override) {
    if (override === 'off') return null;
    if (override && FESTIVALS[override]) return festival(override);
    var days = keyDays(dateKey); if (days === null) return null;
    for (var id in FESTIVAL_DATES) for (var j = 0; j < 3; j++) {
      if (Math.abs(days - keyDays(FESTIVAL_DATES[id][j])) <= 4) return festival(id);
    }
    var md = dateKey.slice(5); // 'MM-DD', lexicographic compare works
    return md >= '06-15' && md <= '09-15' ? festival('monsoon') : null;
  };

  // ---------- share card ----------
  function nameOf(list, id, fallback) {
    if (Array.isArray(list)) for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id && list[i].name) return list[i].name;
    }
    return typeof id === 'string' && id
      ? id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, function (c) { return c.toUpperCase(); })
      : fallback;
  }
  // Normalise runStats + save into card data. opts: {dateKey, daily,
  // character (id), city (id), tier, headline} — all optional overrides.
  BR.shareCardData = function (stats, save, opts) {
    stats = stats && typeof stats === 'object' ? stats : {};
    save = save && typeof save === 'object' ? save : {};
    opts = opts && typeof opts === 'object' ? opts : {};
    var charId = str(opts.character, null) || str(stats.character, null) ||
      str(save.shop && save.shop.equipped && save.shop.equipped.character, null) ||
      'classic';
    var cityId = str(opts.city, null) || str(stats.city, null) ||
      str(save.city, null) || 'mumbai';
    var banked = num(stats.banked), maxLine = num(stats.maxLine);
    var tier = str(opts.tier, null) || str(stats.tier, null);
    if (!tier) { // derive from line size via config tier thresholds
      var tiers = (BR.CONFIG && BR.CONFIG.TIERS) || []; tier = 'Warm-up';
      for (var i = 0; i < tiers.length; i++) if (maxLine >= tiers[i].minScore) tier = tiers[i].name;
    }
    return {
      banked: banked, coins: num(stats.coins), distance: num(stats.distance), maxLine: maxLine,
      tier: tier, characterId: charId, cityId: cityId,
      character: nameOf(BR.SHOP_ITEMS, charId, 'Classic Dhol Player'),
      city: nameOf(BR.CITIES, cityId, 'Mumbai'),
      dateKey: validKey(opts.dateKey) || BR.istDateKey(),
      daily: opts.daily === true || stats.daily === true,
      headline: str(opts.headline, null) || (banked >= 80 ? 'The whole mohalla showed up!'
        : banked >= 50 ? 'Full baraat energy!' : banked >= 30 ? 'The street was dancing!'
        : banked >= 15 ? 'A proper little procession.' : 'Every baraat starts somewhere.')
    };
  };
  function commas(n) { return String(num(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  BR.shareText = function (data) {
    var d = data && typeof data === 'object' ? data : BR.shareCardData(null, null, null);
    var dateKey = validKey(d.dateKey);
    return 'I banked ' + commas(d.banked) + ' dancers in Baraat Run' +
      (d.daily ? ' (Daily Baraat' + (dateKey ? ', ' + dateKey : '') + ')' : '') + '!\n' +
      commas(d.distance) + 'm run · best line ' + commas(d.maxLine) + ' · ' + commas(d.coins) +
      ' coins · ' + str(d.tier, 'Warm-up') + ' tier\nLeading the baraat as ' +
      str(d.character, 'Classic Dhol Player') + ' in ' + str(d.city, 'Mumbai') +
      '.\nCan you beat my baraat?';
  };
  var MONTHS = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
  function prettyDate(key) {
    return validKey(key) ? (+key.slice(8)) + ' ' + MONTHS[+key.slice(5, 7) - 1] + ' ' + key.slice(0, 4) : '';
  }

  // Draw the 1080x1350 (4:5) share card, scaled/centred into W x H.
  // Plain canvas calls only, deterministic decoration, no emoji/assets.
  // Returns false only if ctx is unusable.
  BR.drawShareCard = function (ctx, W, H, data) {
    // Every canvas method used below must exist, else return false
    // instead of throwing halfway through the card.
    var methods = ['save', 'restore', 'beginPath', 'closePath', 'moveTo',
      'lineTo', 'quadraticCurveTo', 'arc', 'fill', 'stroke', 'fillRect',
      'fillText'];
    if (!ctx || methods.some(function (m) {
      return typeof ctx[m] !== 'function';
    })) return false;
    var raw = data && typeof data === 'object' ? data : {};
    var d = {
      banked: num(raw.banked), coins: num(raw.coins),
      distance: num(raw.distance), maxLine: num(raw.maxLine),
      tier: str(raw.tier, 'Warm-up'),
      character: str(raw.character, 'Classic Dhol Player'),
      city: str(raw.city, 'Mumbai'),
      dateKey: validKey(raw.dateKey) || BR.istDateKey(),
      daily: raw.daily === true,
      headline: str(raw.headline, 'Every baraat starts somewhere.')
    };
    W = num(W) || 1080; H = num(H) || 1350;
    var C = (BR.CONFIG && BR.CONFIG.COLORS) || {}, pal = (BR.CONFIG && BR.CONFIG.PALETTE) || ['#FFB627', '#0E7C7B', '#EF476F'];
    var indigo = C.indigo || '#1D3557', cream = C.cream || '#FFF3D6', marigold = C.marigold || '#FFB627',
      teal = C.teal || '#0E7C7B', pink = C.pink || '#EF476F', green = C.green || '#0E7C7B', ink = C.ink || '#272C47';
    var s = Math.min(W / 1080, H / 1350), ox = (W - 1080 * s) / 2, oy = (H - 1350 * s) / 2;
    function X(x) { return ox + x * s; } function Y(y) { return oy + y * s; }
    function font(w, px) { ctx.font = w + ' ' + Math.round(px * s) + 'px system-ui, Arial, sans-serif'; }
    function circle(x, y, r, fill) { ctx.beginPath(); ctx.arc(X(x), Y(y), r * s, 0, 6.2832); ctx.fillStyle = fill; ctx.fill(); }
    function rr(x, y, w, h, r) { // rounded-rect path, design coords
      ctx.beginPath(); ctx.moveTo(X(x + r), Y(y)); ctx.lineTo(X(x + w - r), Y(y));
      ctx.quadraticCurveTo(X(x + w), Y(y), X(x + w), Y(y + r)); ctx.lineTo(X(x + w), Y(y + h - r));
      ctx.quadraticCurveTo(X(x + w), Y(y + h), X(x + w - r), Y(y + h)); ctx.lineTo(X(x + r), Y(y + h));
      ctx.quadraticCurveTo(X(x), Y(y + h), X(x), Y(y + h - r)); ctx.lineTo(X(x), Y(y + r));
      ctx.quadraticCurveTo(X(x), Y(y), X(x + r), Y(y)); ctx.closePath();
    }
    function text(str, x, y, fill, maxW) {
      ctx.fillStyle = fill;
      if (maxW) ctx.fillText(str, X(x), Y(y), maxW * s); else ctx.fillText(str, X(x), Y(y));
    }
    function garland(x0, x1, y, sag, flip) { // flowers along a quadratic sag
      var cols = [marigold, pink, cream, teal];
      for (var i = 0; i <= 15; i++) {
        var t = i / 15, u = 1 - t, px = u * u * x0 + 2 * u * t * (x0 + x1) / 2 + t * t * x1, py = y + flip * 2 * u * t * sag;
        circle(px, py, i % 2 ? 13 : 16, cols[i % 4]); circle(px, py, 5, i % 2 ? cream : pink);
        if (i < 15) circle(px + (x1 - x0) / 30, py + flip * 12, 7, green); // leaf
      }
    }
    ctx.save();
    ctx.fillStyle = indigo; ctx.fillRect(0, 0, W, H);
    var seed = hash('card:' + d.dateKey + ':' + d.banked); // confetti dust, seeded LCG
    ctx.globalAlpha = 0.16;
    for (var i = 0; i < 90; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; var cx = seed % 1080;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      circle(cx, seed % 1350, 4 + (seed >>> 8) % 6, pal[i % pal.length]);
    }
    ctx.globalAlpha = 1;
    rr(36, 36, 1008, 1278, 44); ctx.strokeStyle = cream; ctx.lineWidth = 4 * s; ctx.stroke();
    rr(54, 54, 972, 1242, 34); ctx.strokeStyle = marigold; ctx.lineWidth = 2 * s; ctx.stroke();
    garland(70, 540, 78, 120, 1); garland(540, 1010, 78, 120, 1);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    font('800', 96); text('BARAAT RUN', 540, 232, cream);
    ctx.fillStyle = marigold; ctx.fillRect(X(390), Y(292), 300 * s, 8 * s);
    var badge = (d.daily ? 'DAILY BARAAT · ' : '') + prettyDate(d.dateKey); // date pill
    font('700', 34);
    var bw = typeof ctx.measureText === 'function'
      ? Math.min(820, ctx.measureText(badge).width / s + 72) : 460;
    rr(540 - bw / 2, 326, bw, 62, 31); ctx.fillStyle = d.daily ? marigold : teal; ctx.fill();
    text(badge, 540, 358, d.daily ? ink : cream);
    font('600', 42); text(d.headline || '', 540, 448, cream, 900);
    font('700', 36); text('D A N C E R S   B A N K E D', 540, 522, marigold);
    font('800', 290); text(commas(d.banked), 540, 668, marigold, 920);
    for (var k = 0; k < 9; k++) { // conga line of dancers
      var dx = 190 + k * 87.5, dy = 848 + (k % 2 ? -14 : 10), col = pal[k % pal.length];
      ctx.strokeStyle = col; ctx.lineWidth = 11 * s; ctx.lineCap = 'round'; ctx.beginPath();
      ctx.moveTo(X(dx - 30), Y(dy - 34)); ctx.lineTo(X(dx), Y(dy - 8)); ctx.lineTo(X(dx + 30), Y(dy - 40)); ctx.stroke();
      rr(dx - 24, dy - 12, 48, 62, 18); ctx.fillStyle = col; ctx.fill(); // kurta
      circle(dx, dy - 38, 19, cream); circle(dx, dy - 52, 10, marigold); // head, turban knot
    }
    rr(120, 932, 840, 236, 28); ctx.fillStyle = cream; ctx.fill(); // stats card
    var rows = [['Distance', commas(d.distance) + 'm'], ['Best line', commas(d.maxLine) + ' dancers'],
      ['Coins', commas(d.coins)], ['Tier', String(d.tier || 'Warm-up')]];
    for (var r = 0; r < 4; r++) {
      var ry = 968 + r * 54;
      font('600', 36); ctx.textAlign = 'left'; text(rows[r][0], 176, ry, indigo);
      font('800', 38); ctx.textAlign = 'right'; text(rows[r][1], 904, ry, ink, 460);
      if (r < 3) { ctx.globalAlpha = 0.55; ctx.fillStyle = marigold; ctx.fillRect(X(176), Y(ry + 27), 728 * s, 2 * s); ctx.globalAlpha = 1; }
    }
    ctx.textAlign = 'center';
    font('600', 38); text((d.character || '') + '  ·  ' + (d.city || ''), 540, 1204, cream, 900);
    font('800', 54); text('Can you beat my baraat?', 540, 1262, marigold, 920);
    garland(70, 540, 1324, 56, -1); garland(540, 1010, 1324, 56, -1);
    ctx.restore();
    return true;
  };
})(globalThis.BR);
if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
