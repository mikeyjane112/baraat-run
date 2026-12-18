// Baraat Run — render.js (Art/UI, v2). All canvas-drawn, no assets/fonts.
// Logical 540x960 (main scales ctx). Marigold=reward, chilli=HAZARD ONLY.
// Theme by state.street + equipped shop theme overlay. Shop screen,
// equipped character/dhol/outfit, anti-slop: drawn icons only, emoji
// stripped from all drawn text. All v2 fields read
// defensively. BR.render(ctx,state,save,view{w,h,t,beatPulse}) +
// BR.uiButtons(state,view); button rects below are the single source of
// truth for hit-testing and drawing.
(function () { 'use strict'; var BR = (globalThis.BR = globalThis.BR || {});
var W = 540, H = 960, STREET_L = 46, STREET_R = 494, PLAYER_Y = 700; var ROAD_L = 88, ROAD_R = 452;
var FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",sans-serif';
// Palette tokens (Phase 7): the ONLY hex literals in this file.
// Every colour maps to one of these 32 tokens; add a token here
// instead of inlining a new hex. Hazard=CHILLI, reward=MARIGOLD.
var INK='#0B1526',INDIGO='#1D3557',SLATE='#5A6B8A',NIGHT='#474D68';
var NIGHT_D='#272C47',CREAM='#FFF3D6',WHITE='#FFFFFF',GLOW='#FFE9A8';
var MARIGOLD='#FFB627',AMBER='#B96A1B',ORANGE='#F2762E',CHILLI='#E4572E';
var ROSE='#C9184A',PINK='#EF476F',BLUSH='#FF8FA3',PLUM='#5E2140';
var TEAL='#0E7C7B',TEAL_B='#2EC4B6',MINT='#7FE3D4',BLUE='#4361EE';
var SKY='#4CC9F0',PALE_SKY='#BFE7F7',PURPLE='#7B2CBF',BROWN='#9A5B23';
var WOOD='#6B4423',SKIN_L='#E0AC69',SKIN_M='#C68642',SKIN_D='#8D5524';
var SAND='#E9D6AC',SAND_D='#CDAE7C',MAUVE='#A07E8E',GREEN='#2E9E5B';
var hudScaleG=1; var beatClockG=0,beatPhaseG=NaN,beatCountG=0,beatPulseG=0;
var SKIN = [SKIN_D, AMBER, SKIN_M, SKIN_L, WOOD];
var FALLBACK_PALETTE = [TEAL, MARIGOLD, PURPLE, PINK, BLUE, TEAL_B, ROSE, SKY];
var STREET_NAMES = ['MG Road', 'Bazaar Lane', 'Marigold Marg', 'Neon Galli',
  'Palace Road', 'Chai Chowk', 'Silk Street', 'Festival Avenue'];
var SHOP_SIGNS = ['CHAI', 'MITHAI', 'SILK', 'PHOOL', 'SARI', 'HOTEL', 'DJ', 'CAFE', 'PAAN', 'SONA'];
var SIGN_COLS = [TEAL, PINK, PURPLE, AMBER, BLUE, ROSE]; var THEMES = [
  { name: 'Day', road: SAND, road2: SAND, patch: 'rgba(122,92,48,0.16)',
    pave: SAND_D, pave2: SKIN_M, mark: 'rgba(255,243,214,0.85)',
    bld: [TEAL, PINK, MARIGOLD, BLUE, PURPLE, ORANGE, TEAL, ROSE],
    win: PALE_SKY, lit: GLOW, litR: 0.22, glow: 0.22, tint: 'rgba(255,220,140,0.10)', shade: 'rgba(29,53,87,0.10)' },
  { name: 'Golden hour', road: SAND_D, road2: SKIN_L, patch: 'rgba(120,72,32,0.20)',
    pave: SKIN_M, pave2: SKIN_M, mark: 'rgba(255,243,214,0.8)',
    bld: [TEAL, PINK, MARIGOLD, SLATE, PURPLE, AMBER, TEAL, ROSE],
    win: GLOW, lit: GLOW, litR: 0.5, glow: 0.5, tint: 'rgba(255,150,60,0.16)', shade: 'rgba(60,30,60,0.14)' },
  { name: 'Dusk', road: MAUVE, road2: MAUVE, patch: 'rgba(52,34,58,0.22)',
    pave: SLATE, pave2: NIGHT, mark: 'rgba(255,243,214,0.75)',
    bld: [TEAL, PLUM, AMBER, INDIGO, NIGHT, BROWN, INDIGO, PLUM],
    win: SLATE, lit: GLOW, litR: 0.82, glow: 0.85, tint: 'rgba(90,50,140,0.18)', shade: 'rgba(24,18,54,0.22)' },
  { name: 'Night', road: NIGHT, road2: NIGHT, patch: 'rgba(10,14,34,0.28)',
    pave: INDIGO, pave2: NIGHT_D, mark: 'rgba(255,243,214,0.7)',
    bld: [INDIGO, PLUM, WOOD, INDIGO, NIGHT_D, WOOD, INDIGO, PLUM],
    win: INDIGO, lit: GLOW, litR: 0.96, glow: 1, tint: 'rgba(20,30,90,0.20)', shade: 'rgba(6,10,34,0.30)' }
]; function colors() { var c = (BR.CONFIG && BR.CONFIG.COLORS) || {}; return { marigold: c.marigold || MARIGOLD,
    chilli: c.chilli || CHILLI, cream: c.cream || CREAM, teal: c.teal || TEAL,
    indigo: c.indigo || INDIGO, ink: c.ink || NIGHT_D, pink: c.pink || PINK
  }; }
function palette() { var p = BR.CONFIG && BR.CONFIG.PALETTE; return (p && p.length) ? p : FALLBACK_PALETTE; }
function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
// Defensive: never assign an invalid colour (a bad entity/ghost colour
// would silently keep the previous fill and corrupt the authored look).
function col(v, fb) { return (typeof v === 'string' && v.length > 2 &&
  (v[0] === '#' || v.indexOf('rgb') === 0 || v.indexOf('hsl') === 0)) ? v : (fb || CREAM); }
function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function font(weight, size) { return weight + ' ' + Math.round(size) + 'px ' + FONT; }
function streetOf(state) { var s = Math.floor(num(state && state.street, NaN));
  if (!isFinite(s) || s < 1) s = 1 + Math.floor(num(state && state.player && state.player.venues, 0)); return Math.max(1, s); }
function diffOf(state, save) { var d = (state && state.difficulty) || (save && save.difficulty);
  return (d === 'chill' || d === 'dhamaka') ? d : 'baraat'; }
// Anti-slop: no emoji-as-UI. Strip pictographs/symbols from any drawn
// string (coach banners from spawn/logic carry them); keep ₹ • × … —.
function clean(s){return String(s==null?'':s) .replace(/[\u2600-\u27BF\uFE0F\uD83C-\uDBFF\uDC00-\uDFFF]/g,'')
.replace(/\s+/g,' ').replace(/^ | $/g,'');} function easeOut(v){v=clamp(v,0,1);return 1-Math.pow(1-v,3);}
var uiPress={id:null,at:-9},uiNow=0,scrKey='',scrAt=0,overAt=-9;
// Equipped look: save wins on menu/results (shop edits land there),
// logic stamps win mid-run. Defensive classic defaults throughout.
var CHAR_IDS={classic:1,dj:1,groom:1,queen:1,bhangra:1}; var DHOL_IDS={dholClassic:1,dholMarigold:1,dholRoyal:1,dholNeon:1};
var OUTFIT_PACKS={outfitFestival:[PINK,TEAL,MARIGOLD,BLUSH,TEAL_B,SKIN_L],
outfitRoyal:[INDIGO,BLUE,CREAM,PURPLE,AMBER,SKY]};
var THEME_IDS={themeClassic:1,themeGolden:1,themeMonsoon:1,themeNeonNight:1};
function lookOf(state,save){var eq=(save&&save.shop&&save.shop.equipped)||{};
var menu=!state||(state.mode!=='playing'&&state.mode!=='paused'&&state.mode!=='revive');
function pick(stamp,saved,valid,dflt){var a=menu?saved:stamp,b=menu?stamp:saved; return valid[a]?a:(valid[b]?b:dflt);}
return{character:pick(state&&state.character,eq.character,CHAR_IDS,'classic'),
dhol:pick(state&&state.dholSkin,eq.dhol,DHOL_IDS,'dholClassic'),
outfit:pick(state&&state.outfit,eq.outfit,{outfitClassic:1,outfitFestival:1,outfitRoyal:1},'outfitClassic'),
theme:pick(state&&state.shopTheme,eq.theme,THEME_IDS,'themeClassic')};}
function outfitColor(look,color,seed){var pack=look&&OUTFIT_PACKS[look.outfit];
return pack?pack[Math.abs(Math.floor(num(seed,0)*3))%pack.length]:col(color,TEAL);}function measure(ctx, s, size) { try { var m = ctx.measureText(s);
    if (m && typeof m.width === 'number' && m.width > 0) return m.width; } catch (e) { /* stub ctx */ }
  return String(s).length * size * 0.58; }
var fitCache = new Map();
function fitFont(ctx, s, maxW, weight, size) { var key = s + '|' + weight + '|' + maxW + '|' + size;
  var hit = fitCache.get(key); if (hit != null) { ctx.font = font(weight, hit); return hit; }
  var sz = size; ctx.font = font(weight, sz);
  while (sz > 12 && measure(ctx, s, sz) > maxW) { sz -= 2; ctx.font = font(weight, sz); }
  if (fitCache.size > 256) fitCache.clear(); fitCache.set(key, sz); return sz; }
function text(ctx, s, x, y, fill, weight, size, align, maxW) { s = clean(s); size = size * hudScaleG; ctx.fillStyle = col(fill);
  ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
  if (maxW) fitFont(ctx, s, maxW, weight, size); else ctx.font = font(weight, size); ctx.fillText(String(s), x, y); }
function rr(ctx, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); ctx.beginPath();
  if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function circle(ctx, x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = col(fill); ctx.fill(); }
}
function ellipse(ctx, x, y, rx, ry, fill, rot) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = col(fill); ctx.fill(); }
}
function line(ctx, x1, y1, x2, y2, stroke, w) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  ctx.strokeStyle = col(stroke); ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.stroke(); }
function shadow(ctx, x, y, rx, ry, a) { ctx.save(); ctx.globalAlpha = a == null ? 0.26 : a;
  ellipse(ctx, x, y, rx, ry, INK); ctx.restore(); }
function heart(ctx, x, y, s, fill) { ctx.beginPath(); ctx.moveTo(x, y + s * 0.85);
  ctx.bezierCurveTo(x - s * 1.25, y + s * 0.1, x - s * 0.72, y - s * 0.95, x, y - s * 0.32);
  ctx.bezierCurveTo(x + s * 0.72, y - s * 0.95, x + s * 1.25, y + s * 0.1, x, y + s * 0.85);
  ctx.closePath(); ctx.fillStyle = col(fill); ctx.fill(); }
function flower(ctx, x, y, r, petal, centre) { ctx.beginPath();
  for (var i = 0; i < 5; i++) { var a = (i / 5) * Math.PI * 2;
    var px = x + Math.cos(a) * r * 0.62, py = y + Math.sin(a) * r * 0.62;
    ctx.moveTo(px + r * 0.58, py); ctx.arc(px, py, r * 0.58, 0, Math.PI * 2); }
  ctx.fillStyle = col(petal); ctx.fill(); circle(ctx, x, y, r * 0.42, centre); }
function note(ctx, x, y, s, fill) { ellipse(ctx, x, y, s * 0.62, s * 0.46, fill, -0.35);
  line(ctx, x + s * 0.55, y - s * 0.1, x + s * 0.55, y - s * 1.7, fill, Math.max(2, s * 0.22)); ctx.beginPath();
  ctx.moveTo(x + s * 0.55, y - s * 1.7); ctx.quadraticCurveTo(x + s * 1.25, y - s * 1.45, x + s * 1.05, y - s * 0.75);
  ctx.quadraticCurveTo(x + s * 0.85, y - s * 1.15, x + s * 0.55, y - s * 1.2);
  ctx.closePath(); ctx.fillStyle = col(fill); ctx.fill(); }
function flame(ctx, x, y, s, t, seed) { var sway = Math.sin(t * 11 + seed * 3.1) * s * 0.22; ctx.beginPath();
  ctx.moveTo(x - s * 0.55, y); ctx.quadraticCurveTo(x - s * 0.6, y - s * 0.9, x + sway, y - s * 1.7);
  ctx.quadraticCurveTo(x + s * 0.6, y - s * 0.9, x + s * 0.55, y);
  ctx.quadraticCurveTo(x, y + s * 0.35, x - s * 0.55, y); ctx.closePath(); ctx.fillStyle = ORANGE; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - s * 0.3, y); ctx.quadraticCurveTo(x - s * 0.28, y - s * 0.55, x + sway * 0.6, y - s * 1.05);
  ctx.quadraticCurveTo(x + s * 0.3, y - s * 0.5, x + s * 0.3, y);
  ctx.quadraticCurveTo(x, y + s * 0.22, x - s * 0.3, y); ctx.closePath(); ctx.fillStyle = MARIGOLD; ctx.fill(); }
function shield(ctx, x, y, s, fill, trim) { ctx.beginPath(); ctx.moveTo(x, y - s);
  ctx.quadraticCurveTo(x + s * 0.85, y - s * 0.78, x + s * 0.82, y - s * 0.1);
  ctx.quadraticCurveTo(x + s * 0.78, y + s * 0.62, x, y + s);
  ctx.quadraticCurveTo(x - s * 0.78, y + s * 0.62, x - s * 0.82, y - s * 0.1);
  ctx.quadraticCurveTo(x - s * 0.85, y - s * 0.78, x, y - s); ctx.closePath(); ctx.fillStyle = col(fill); ctx.fill();
  if (trim) { ctx.lineWidth = Math.max(2, s * 0.16); ctx.strokeStyle = trim; ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(x - s * 0.34, y + s * 0.02); ctx.lineTo(x - s * 0.08, y + s * 0.3);
  ctx.lineTo(x + s * 0.4, y - s * 0.34); ctx.strokeStyle = trim || CREAM; ctx.lineWidth = Math.max(2.4, s * 0.2);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); }
var gradCache = {}; function grad(ctx, key, make) { if (key in gradCache) return gradCache[key]; var g = null;
  try { g = make(ctx); if (g && typeof g.addColorStop !== 'function') g = null; }
  catch (e) { g = null; }
  gradCache[key] = g; return g; }
// ---- shop layout (single source: btnRects + shopScr share these) ----
var SHOP_TABS=[['character','HEROES'],['dhol','DHOLS'],['outfit','OUTFITS'], ['theme','THEMES'],['upgrade','BOOSTS']];
function shopTabOf(state){var t=state&&state.shopTab;
for(var i=0;i<SHOP_TABS.length;i++)if(SHOP_TABS[i][0]===t)return t;return'character';}
function shopItems(cat){var all=Array.isArray(BR.SHOP_ITEMS)?BR.SHOP_ITEMS:[];
return all.filter(function(it){return it&&it.cat===cat;});}
function shopCard(i,n){var rows=Math.ceil((n+(n<6?1:0))/2);
var h=Math.min(272,Math.floor((632-(rows-1)*12)/rows));
return{x:36+(i%2)*240,y:232+Math.floor(i/2)*(h+12),w:228,h:h};}
function shopOwned(save,id){var o=save&&save.shop&&save.shop.owned; return Array.isArray(o)&&o.indexOf(id)>=0;}
function shopEquipped(save,item){var eq=save&&save.shop&&save.shop.equipped; return!!(eq&&item&&eq[item.cat]===item.id);}
function shopLevel(save,item){var u=save&&save.shop&&save.shop.upgrades;
return Math.max(0,Math.floor(num(u&&item&&u[item.upgradeKey],0)));}
function shopPrice(save,item){if(!item)return 0;if(item.cat!=='upgrade')return num(item.price,0); var lvl=shopLevel(save,item);
return(Array.isArray(item.prices)&&typeof item.prices[lvl]==='number')?item.prices[lvl]:num(item.price,0);}
function shopBtns(state,save){var out=[{id:'shopBack',x:44,y:32,w:92,h:64,label:'BACK'}];
SHOP_TABS.forEach(function(tab,i){out.push({id:'shopTab_'+tab[0], x:36+i*94,y:158,w:88,h:62,label:tab[1]});});
var tabItems=shopItems(shopTabOf(state)); tabItems.forEach(function(item,i){var c=shopCard(i,tabItems.length);
var owned=item.cat!=='upgrade'&&shopOwned(save,item.id);
out.push({id:(owned?'equip_':'buy_')+item.id,x:c.x+14,y:c.y+c.h-70,w:200,h:62,
label:owned?(shopEquipped(save,item)?'EQUIPPED':'EQUIP'):'BUY'});}); return out;}function btnRects(state, save) { var mode = (state && state.mode) || 'ready'; var muted = !!(save && save.muted);
  if (state && state.showHowTo) { return [{ id: 'closeHowto', x: 140, y: 724, w: 260, h: 64, label: 'GOT IT!' }]; }
  if (state && state.showShop) return shopBtns(state, save);
  var scr = state && state.screen; var backBtn = { id: 'screenBack', x: 44, y: 32, w: 92, h: 64, label: 'BACK' };
  if (scr === 'daily') return [backBtn, { id: 'dailyPlay', x: 70, y: 800, w: 400, h: 76, label: 'PLAY DAILY' }];
  if (scr === 'city') { var cout = [backBtn];
    cities().slice(0, 5).forEach(function (c, i) { cout.push({ id: 'city_' + c.id, x: 44,
      y: 146 + i * 132, w: 452, h: 120, label: c.name || c.id }); });
    cout.push({ id: 'festivalCycle', x: 140, y: 800, w: 260, h: 62,
      label: 'Festival: ' + String((save && save.festival) || 'auto') });
    return cout; }
  if (scr === 'stats') return [backBtn, { id: 'achievements', x: 120, y: 844, w: 300, h: 64, label: 'TROPHIES' }];
  if (scr === 'achievements') return [backBtn];
  if (scr === 'share') return [backBtn, { id: 'shareSave', x: 70, y: 610, w: 400, h: 72, label: 'SAVE IMAGE' },
    { id: 'shareCopy', x: 70, y: 696, w: 400, h: 64, label: 'COPY TEXT' }];
  if (mode === 'ready') { // clean home: PLAY, difficulty pill, one
    // secondary row, one quiet icon row. 9 tappable, all >=62 logical px.
    return [ { id: 'start', x: 70, y: 548, w: 400, h: 88, label: 'PLAY' },
      { id: 'difficulty', x: 120, y: 650, w: 300, h: 66, label: 'Difficulty' },
      { id: 'daily', x: 36, y: 730, w: 148, h: 66, label: 'Daily' },
      { id: 'shop', x: 196, y: 730, w: 148, h: 66, label: 'Shop' },
      { id: 'city', x: 356, y: 730, w: 148, h: 66, label: cityOf(state, save).name || 'Cities' },
      { id: 'howto', x: 36, y: 808, w: 105, h: 66, label: 'How to Play' },
      { id: 'mute', x: 157, y: 808, w: 105, h: 66, label: muted ? 'Sound off' : 'Sound on' },
      { id: 'share', x: 278, y: 808, w: 105, h: 66, label: 'Share' },
      { id: 'stats', x: 399, y: 808, w: 105, h: 66, label: 'Stats' }
    ]; }
  if (mode === 'paused') { return [ { id: 'resume', x: 110, y: 296, w: 320, h: 72, label: 'RESUME' },
      { id: 'restart', x: 110, y: 380, w: 320, h: 64, label: state && state.daily ? 'RESTART DAILY' : 'RESTART' },
      { id: 'howto', x: 110, y: 452, w: 320, h: 64, label: 'HOW TO PLAY' },
      { id: 'mute', x: 110, y: 524, w: 320, h: 64, label: muted ? 'SOUND: OFF' : 'SOUND: ON' },
      { id: 'exit', x: 110, y: 600, w: 320, h: 72, label: 'EXIT TO MENU' }
    ]; }
  if (mode === 'revive') { return [ { id: 'revive', x: 105, y: 516, w: 330, h: 80, label: 'REVIVE' },
      { id: 'skip', x: 175, y: 608, w: 190, h: 62, label: 'No thanks' },
      { id: 'mute', x: 464, y: 10, w: 64, h: 64, label: 'Mute' }
    ]; }
  if (mode === 'over') { return [ { id: 'again', x: 70, y: 716, w: 400, h: 80, label: state && state.daily ? 'DAILY AGAIN' : 'RUN AGAIN' },
      { id: 'menu', x: 70, y: 800, w: 118, h: 64, label: 'MENU' },
      { id: 'shop', x: 196, y: 800, w: 148, h: 64, label: 'SHOP' },
      { id: 'share', x: 352, y: 800, w: 118, h: 64, label: 'SHARE' },
      { id: 'mute', x: 464, y: 10, w: 64, h: 64, label: 'Mute' }
    ]; }
  return [ { id: 'pause', x: 464, y: 10, w: 64, h: 64, label: 'Pause' },
    { id: 'mute', x: 392, y: 10, w: 64, h: 64, label: 'Mute' }, { id: 'blast', x: 428, y: 844, w: 96, h: 96, label: 'DHOL!' }
  ]; }
var lastSave = { muted: false, difficulty: 'baraat', coins: 0, shop: null }; BR.uiButtons = function (state, view) {
  var save = (view && view.save) || lastSave; return btnRects(state || {}, save).map(function (b) {
    return { id: b.id, x: b.x, y: b.y, w: b.w, h: b.h, label: b.label }; }); }; function findBtn(btns, id) {
  for (var i = 0; i < btns.length; i++) if (btns[i].id === id) return btns[i]; return null; }
function pressScale(b,t){if(!b||uiPress.id!==b.id)return 1;
var age=t-uiPress.at;return(age>=0&&age<0.22)?1-0.055*(1-age/0.22):1;} function button(ctx,C,b,style,sub,t){if(!b)return;
var primary=style==='primary'||style==='smallPrimary';var small=style&&style.indexOf('small')===0;
var ps=pressScale(b,num(t,uiNow));ctx.save(); if(ps<1){ctx.translate(b.x+b.w/2,b.y+b.h/2);ctx.scale(ps,ps);
ctx.translate(-b.x-b.w/2,-b.y-b.h/2);} ctx.save();ctx.globalAlpha=0.35;
rr(ctx,b.x,b.y+6,b.w,b.h,Math.min(26,b.h/2));ctx.fillStyle=INK;ctx.fill();ctx.restore();
rr(ctx,b.x,b.y,b.w,b.h,Math.min(26,b.h/2));ctx.fillStyle=primary?C.marigold
:(style==='ghost'?'rgba(29,53,87,0.55)':(style==='danger'?ROSE
:(style==='smallTeal'?C.teal:(style==='smallOff'?MAUVE:C.indigo))));ctx.fill(); ctx.lineWidth=primary?4:3;
ctx.strokeStyle=primary?C.cream:'rgba(255,243,214,0.85)';ctx.stroke();if(primary||style==='danger'){
ctx.save();ctx.globalAlpha=0.32; rr(ctx,b.x+8,b.y+7,b.w-16,b.h*0.38,18);ctx.fillStyle=WHITE;ctx.fill();ctx.restore();}
var cy=b.y+b.h/2+(sub?-11:1);text(ctx,b.label,b.x+b.w/2,cy,primary?C.indigo:C.cream,
900,small?18:(primary?36:21),'center',b.w-(small?16:28)); if(sub)text(ctx,sub,b.x+b.w/2,b.y+b.h/2+24,
primary?C.indigo:C.cream,700,17,'center',b.w-28);ctx.restore();}function iconButton(ctx, C, b, drawGlyph) { if (!b) return; var ps = pressScale(b, uiNow);
  ctx.save(); if (ps < 1 && uiPress.id === b.id) { ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
    ctx.scale(0.93, 0.93); ctx.translate(-b.x - b.w / 2, -b.y - b.h / 2); }
  ctx.save(); ctx.globalAlpha = 0.35;
  rr(ctx, b.x, b.y + 5, b.w, b.h, 16); ctx.fillStyle = INK; ctx.fill(); ctx.restore();
  rr(ctx, b.x, b.y, b.w, b.h, 16); ctx.fillStyle = 'rgba(29,53,87,0.94)'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,243,214,0.85)'; ctx.stroke(); ctx.save(); ctx.globalAlpha = 0.25;
  rr(ctx, b.x + 5, b.y + 4, b.w - 10, b.h * 0.36, 12); ctx.fillStyle = WHITE; ctx.fill(); ctx.restore();
  drawGlyph(b.x + b.w / 2, b.y + b.h / 2); ctx.restore(); }
function muteIcon(ctx, C, b, muted) { iconButton(ctx, C, b, function (cx, cy) { ctx.beginPath();
    ctx.moveTo(cx - 13, cy - 5); ctx.lineTo(cx - 6, cy - 5); ctx.lineTo(cx + 3, cy - 13);
    ctx.lineTo(cx + 3, cy + 13); ctx.lineTo(cx - 6, cy + 5); ctx.lineTo(cx - 13, cy + 5);
    ctx.closePath(); ctx.fillStyle = C.cream; ctx.fill(); if (muted) { line(ctx, cx + 8, cy - 8, cx + 17, cy + 8, C.marigold, 4);
      line(ctx, cx + 17, cy - 8, cx + 8, cy + 8, C.marigold, 4); } else { ctx.beginPath(); ctx.arc(cx + 6, cy, 8, -0.9, 0.9);
      ctx.strokeStyle = C.marigold; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx + 6, cy, 14, -0.9, 0.9); ctx.strokeStyle = C.marigold; ctx.lineWidth = 3.5; ctx.stroke(); }
  }); }
function pauseIcon(ctx, C, b) { iconButton(ctx, C, b, function (cx, cy) {
    rr(ctx, cx - 11, cy - 13, 8, 26, 3); ctx.fillStyle = C.cream; ctx.fill();
    rr(ctx, cx + 3, cy - 13, 8, 26, 3); ctx.fillStyle = C.cream; ctx.fill(); }); }
function blastCdMax(p){return Math.max(0.01,num(p&&p.blastCdMax,num(BR.CONFIG&&BR.CONFIG.BLAST_CD,4)));}
function blastButton(ctx, C, b, player, beatPulse, reduced) { if (!b) return;
  var cx = b.x + b.w / 2, cy = b.y + b.h / 2, r = (b.w / 2 - 4) * pressScale(b, uiNow); var cd = Math.max(0, num(player && player.blastCd, 0));
  var cdMax = blastCdMax(player); var ready = cd <= 0;
  var frac = ready ? 1 : clamp(1 - cd / cdMax, 0, 1); shadow(ctx, cx, cy + r * 0.92, r * 0.92, 12, 0.35);
  if (ready && !reduced) { ctx.save(); ctx.globalAlpha = 0.25 + beatPulse * 0.55;
    ctx.beginPath(); ctx.arc(cx, cy, r + 4 + beatPulse * 9, 0, Math.PI * 2);
    ctx.strokeStyle = C.marigold; ctx.lineWidth = 4; ctx.stroke(); ctx.restore(); }
  circle(ctx, cx, cy, r, ready ? C.marigold : 'rgba(29,53,87,0.92)');
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.lineWidth = 4; ctx.strokeStyle = C.cream; ctx.stroke();
  if (!ready) { ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r - 3, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); ctx.closePath();
    ctx.save(); ctx.globalAlpha = 0.45; ctx.fillStyle = C.marigold; ctx.fill(); ctx.restore(); }
  ctx.save(); ctx.globalAlpha = 0.3; ellipse(ctx, cx - r * 0.3, cy - r * 0.52, r * 0.52, r * 0.24, WHITE, -0.4);
  ctx.restore(); ctx.save(); ctx.translate(cx, cy - 14); ctx.rotate(-0.12);
  rr(ctx, -24, -13, 48, 26, 11); ctx.fillStyle = BROWN; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = ready ? C.indigo : C.cream; ctx.stroke();
  ellipse(ctx, -24, 0, 6, 13, C.cream); ellipse(ctx, 24, 0, 6, 13, C.cream); ctx.beginPath();
  for (var j = 0; j <= 4; j++) { var rx = -16 + j * 8;
    if (j === 0) ctx.moveTo(rx, -10); else ctx.lineTo(rx, (j % 2 ? 10 : -10)); }
  ctx.strokeStyle = C.cream; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  text(ctx, ready ? 'DHOL!' : '…', cx, cy + 24, ready ? C.indigo : C.cream, 900, 21);
  text(ctx, 'ON BEAT', cx, cy + 38, ready ? 'rgba(29,53,87,0.75)' : 'rgba(255,243,214,0.75)', 800, 14); }
var spriteCache = {}, spriteKeys = [], spritesOff = false;
function makeSprite(w, h, draw, key) { if (spritesOff) return null; try {
    if (typeof document === 'undefined' || !document.createElement) return null;
    var cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h * 2; var g = cv.getContext('2d');
    if (!g) { spritesOff = true; return null; }
    g.scale(2, 2); g.lineJoin = 'round'; draw(g);
    if (key) { spriteKeys.push(key);
      while (spriteKeys.length > 224) delete spriteCache[spriteKeys.shift()]; }
    return cv; } catch (e) { spritesOff = true; return null; }
}
function shopArt(g, C, th, variant) { var col = th.bld[variant % th.bld.length];
  var signCol = SIGN_COLS[variant % SIGN_COLS.length];
  var awnCol = [C.teal, C.pink, PURPLE, ORANGE][variant % 4]; g.fillStyle = col; g.fillRect(0, 0, 48, 196);
  g.save(); g.globalAlpha = 0.22; g.fillStyle = INK; g.fillRect(40, 0, 8, 196); g.restore();
  g.fillStyle = 'rgba(255,243,214,0.35)'; g.fillRect(0, 0, 48, 7);
  g.fillStyle = 'rgba(11,21,38,0.35)'; g.fillRect(0, 7, 48, 4); for (var r = 0; r < 2; r++) { var wy = 58 + r * 46;
    var lit = hash(variant * 31 + r * 17) < th.litR; g.fillStyle = 'rgba(11,21,38,0.55)'; rr(g, 8, wy - 3, 30, 38, 5); g.fill();
    g.fillStyle = lit ? th.lit : th.win; rr(g, 11, wy, 24, 32, 4); g.fill(); g.fillStyle = 'rgba(29,53,87,0.5)';
    g.fillRect(21, wy, 3, 32); g.fillRect(11, wy + 14, 24, 3); if (lit) {
      g.save(); g.globalAlpha = 0.5 * th.glow + 0.15; ellipse(g, 23, wy + 16, 26, 24, GLOW); g.restore(); }
    if ((variant + r) % 2 === 0) { g.strokeStyle = 'rgba(255,243,214,0.75)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(6, wy + 38); g.lineTo(42, wy + 38); g.stroke();
      for (var bx = 9; bx <= 40; bx += 6) line(g, bx, wy + 32, bx, wy + 40, 'rgba(255,243,214,0.6)', 1.8);
      flower(g, 13, wy + 34, 4.5, C.marigold, C.pink); flower(g, 34, wy + 34, 4.5, C.pink, C.cream); }
  }
  if (variant % 3 === 2) { g.beginPath(); g.moveTo(10, 196); g.lineTo(10, 168);
    g.quadraticCurveTo(24, 150, 38, 168); g.lineTo(38, 196); g.closePath(); g.fillStyle = NIGHT_D; g.fill();
    g.lineWidth = 3; g.strokeStyle = 'rgba(255,243,214,0.6)'; g.stroke(); circle(g, 33, 182, 2.6, C.marigold);
    flower(g, 24, 158, 5, C.marigold, C.pink); } else { g.fillStyle = 'rgba(11,21,38,0.6)'; rr(g, 6, 156, 38, 40, 5); g.fill();
    g.fillStyle = th.litR > 0.6 ? GLOW : PALE_SKY; rr(g, 9, 159, 32, 34, 4); g.fill();
    var goods = [C.pink, C.teal, C.marigold, PURPLE]; for (var gi = 0; gi < 4; gi++) {
      circle(g, 15 + gi * 8, 182 - (gi % 2) * 9, 4.6, goods[(variant + gi) % 4]); }
    g.fillStyle = 'rgba(29,53,87,0.55)'; g.fillRect(9, 188, 32, 3); }
  g.save(); g.globalAlpha = 0.22; g.fillStyle = INK; g.beginPath();
  g.moveTo(30, 150); g.lineTo(84, 150); g.lineTo(90, 196); g.lineTo(36, 196); g.closePath(); g.fill(); g.restore();
  for (var s = 0; s < 6; s++) { g.fillStyle = s % 2 ? C.cream : awnCol; g.beginPath(); var ax = 26 + s * 9;
    g.moveTo(ax, 128); g.lineTo(ax + 9, 128); g.lineTo(ax + 14, 150); g.lineTo(ax - 5, 150); g.closePath(); g.fill(); }
  g.save(); g.globalAlpha = 0.25; g.fillStyle = INK; g.fillRect(21, 146, 68, 5); g.restore();
  rr(g, 4, 14, 82, 34, 9); g.fillStyle = signCol; g.fill();
  g.lineWidth = 3; g.strokeStyle = C.cream; g.stroke();
  circle(g, 13, 31, 4, C.marigold); circle(g, 77, 31, 4, C.marigold);
  line(g, 70, 48, 70, 58, 'rgba(29,53,87,0.7)', 2.4); circle(g, 70, 63, 5, th.lit); if (th.glow > 0.4) {
    g.save(); g.globalAlpha = 0.35 * th.glow; circle(g, 70, 63, 13, GLOW); g.restore(); }
}
function shopSprite(C, th, themeIdx, side, variant) { variant %= 4;
  var key = 's|' + themeIdx + '|' + side + '|' + variant;
  if (!(key in spriteCache)) { spriteCache[key] = makeSprite(96, 196, function (g) {
      if (side === 1) { g.translate(96, 0); g.scale(-1, 1); }
      shopArt(g, C, th, variant); }, key); }
  return spriteCache[key]; }
function bld(ctx, C, th, themeIdx, scroll) { var seg = 196, par = scroll;
  var first = Math.floor((par - 320) / seg), last = Math.floor((par + 1100) / seg);
  for (var i = first; i <= last; i++) { var sy = PLAYER_Y - (i * seg - par) - seg;
    if (sy > H + 10 || sy < -seg - 10) continue; for (var side = 0; side < 2; side++) {
      var variant = Math.abs(i * 3 + side * 5) % 8; var x = side === 0 ? 0 : W - 96;
      var spr = shopSprite(C, th, themeIdx, side, variant); if (spr && ctx.drawImage) {
        ctx.drawImage(spr, x, sy, 96, 196); } else { ctx.save(); ctx.translate(x, sy);
        if (side === 1) { ctx.translate(96, 0); ctx.scale(-1, 1); }
        shopArt(ctx, C, th, variant); ctx.restore(); }
      var signs = (cityG && Array.isArray(cityG.signs) && cityG.signs.length) ? cityG.signs : SHOP_SIGNS;
      var word = signs[Math.abs(i * 7 + side * 3) % signs.length];
      text(ctx, word, side === 0 ? 45 : W - 45, sy + 30, C.cream, 900, 19, 'center', 66);
      if (cityG && cityG.accent) line(ctx, (side === 0 ? 45 : W - 45) - 24, sy + 44,
        (side === 0 ? 45 : W - 45) + 24, sy + 44, accentOf(cityG, C.marigold), 3.5); }
  }
}
function tree(ctx, C, th, x, y, s, seed) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); rr(ctx, -13, 14, 26, 16, 4); ctx.fillStyle = SKIN_D; ctx.fill();
  ctx.fillStyle = C.marigold; ctx.fillRect(-13, 14, 26, 4); line(ctx, 0, 16, -2, -16, WOOD, 7);
  line(ctx, -2, -8, -16, -24, WOOD, 5); line(ctx, -2, -10, 13, -26, WOOD, 5);
  var greens = [TEAL, TEAL, INDIGO]; [[0, -38, 27], [-20, -24, 19], [20, -26, 20], [-8, -52, 18], [12, -50, 16]]
    .forEach(function (p, i) { circle(ctx, p[0], p[1], p[2], greens[(i + seed) % 3]); });
  for (var i = 0; i < 7; i++) { var a = hash(seed * 13 + i * 7) * Math.PI * 2, rad = 12 + hash(seed + i) * 20;
    flower(ctx, Math.cos(a) * rad, -38 + Math.sin(a) * rad * 0.8, 4.2, i % 2 ? C.marigold : C.pink, C.cream); }
  if (th.glow > 0.5) { for (var j = 0; j < 6; j++) { circle(ctx, -22 + j * 9, -30 + Math.sin(j * 1.7 + seed) * 12, 2.6, th.lit); }
  }
  ctx.restore(); }
function parked(ctx, C, th, x, y, side, kind) { var dir = side === 0 ? 1 : -1;
  ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1); ctx.globalAlpha = 0.92;
  if (kind === 0) { circle(ctx, -18, 22, 11, C.ink); circle(ctx, -18, 22, 5, MAUVE);
    circle(ctx, 20, 22, 11, C.ink); circle(ctx, 20, 22, 5, MAUVE); ctx.beginPath();
    ctx.moveTo(-24, 18); ctx.quadraticCurveTo(-26, 2, -10, 0); ctx.lineTo(6, 2); ctx.quadraticCurveTo(18, -16, 26, -14);
    ctx.lineTo(24, 14); ctx.quadraticCurveTo(10, 20, -6, 18); ctx.closePath(); ctx.fillStyle = NIGHT; ctx.fill();
    rr(ctx, -22, -8, 26, 9, 4.5); ctx.fillStyle = INDIGO; ctx.fill(); line(ctx, 24, -14, 30, -28, INDIGO, 4);
    ellipse(ctx, 33, -30, 6, 4, PALE_SKY, 0.5); circle(ctx, 27, -10, 4.5, th.lit); if (th.glow > 0.5) {
      ctx.save(); ctx.globalAlpha = 0.3 * th.glow; circle(ctx, 27, -10, 11, GLOW); ctx.restore(); }
  } else { rr(ctx, -34, -34, 62, 58, 8); ctx.fillStyle = SLATE; ctx.fill();
    ctx.fillStyle = C.marigold; ctx.fillRect(-34, 2, 62, 8);
    rr(ctx, -28, -28, 50, 24, 5); ctx.fillStyle = th.glow > 0.6 ? GLOW : PALE_SKY; ctx.fill();
    ctx.fillStyle = 'rgba(29,53,87,0.55)'; ctx.fillRect(-5, -28, 4, 24);
    for (var i = 0; i < 3; i++) flower(ctx, -20 + i * 18, 18, 5, C.marigold, C.pink);
    circle(ctx, -18, 27, 10, C.ink); circle(ctx, -18, 27, 4.5, MAUVE);
    circle(ctx, 16, 27, 10, C.ink); circle(ctx, 16, 27, 4.5, MAUVE); }
  ctx.restore(); }
function roadDecor(ctx, C, th, scroll, detail) { var seg = 170;
  var first = Math.floor((scroll - 300) / seg), last = Math.floor((scroll + 1050) / seg);
  for (var i = first; i <= last; i++) { var sy = PLAYER_Y - (i * seg - scroll);
    if (sy < -200 || sy > H + 200) continue; var h1 = hash(i * 3.7), h2 = hash(i * 9.1 + 4), h3 = hash(i * 5.3 + 9);
    if (h1 > 0.45) { var px = 120 + h2 * 290, pw = 60 + h3 * 90; rr(ctx, px, sy - 90, pw, 44 + h1 * 40, 16);
      ctx.fillStyle = th.patch; ctx.fill(); }
    if (detail > 0.6 && h2 > 0.55) { ctx.beginPath(); var cx = 130 + h1 * 260, cy = sy - 40; ctx.moveTo(cx, cy);
      ctx.lineTo(cx + 18, cy + 16); ctx.lineTo(cx + 8, cy + 34); ctx.lineTo(cx + 26, cy + 52);
      ctx.strokeStyle = th.patch; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.stroke(); }
    if (h3 > 0.78) { var mx = 150 + h1 * 240, my = sy - 120; circle(ctx, mx, my, 21, 'rgba(40,44,64,0.55)');
      ctx.beginPath(); ctx.arc(mx, my, 15, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,243,214,0.4)'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.beginPath(); ctx.arc(mx, my, 7, 0, Math.PI * 2); ctx.stroke(); }
    if (h1 < 0.3) { var rx = h2 > 0.5 ? 128 : 412, ry = sy - 60; ctx.save(); ctx.globalAlpha = 0.75;
      for (var p = 0; p < 8; p++) { var a = (p / 8) * Math.PI * 2;
        ellipse(ctx, rx + Math.cos(a) * 17, ry + Math.sin(a) * 17, 8, 5, p % 2 ? C.pink : C.marigold, a); }
      circle(ctx, rx, ry, 8, C.teal); circle(ctx, rx, ry, 3.5, C.cream); ctx.restore(); }
    if (((i % 7) + 7) % 7 === 3) { ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = th.mark;
      for (var zx = ROAD_L + 14; zx < ROAD_R - 30; zx += 52) { rr(ctx, zx, sy - 150, 34, 56, 5); ctx.fill(); }
      ctx.restore(); }
    var side = ((i % 2) + 2) % 2; var ex = side === 0 ? 66 : W - 66;
    if (h2 < 0.34) tree(ctx, C, th, ex, sy - 110, 0.92, Math.abs(i));
    else if (h2 > 0.8) parked(ctx, C, th, side === 0 ? 40 : W - 40, sy - 100, side, h3 > 0.5 ? 0 : 1); }
  if (detail > 0.5) { var pseg = 92, cols = [C.marigold, ORANGE, C.pink, C.cream];
    var pf = Math.floor((scroll - 300) / pseg), pl = Math.floor((scroll + 980) / pseg);
    var buckets = [[], [], [], []];
    for (var pi = pf; pi <= pl; pi++) { for (var pj = 0; pj < 4; pj++) {
        var hx = hash(pi * 17 + pj * 131), hy = hash(pi * 29 + pj * 57); var x = 100 + hx * 340;
        var py2 = PLAYER_Y - ((pi * pseg + hy * pseg) - scroll); if (py2 < -16 || py2 > H + 16) continue;
        buckets[Math.abs(pi + pj) % 4].push([x, py2, hx * 3]); } }
    ctx.save(); ctx.globalAlpha = 0.72;
    for (var bi = 0; bi < 4; bi++) { if (!buckets[bi].length) continue; ctx.beginPath();
      for (var bj = 0; bj < buckets[bi].length; bj++) { var bp = buckets[bi][bj];
        ctx.ellipse(bp[0], bp[1], 5.5, 3.2, bp[2], 0, Math.PI * 2); }
      ctx.fillStyle = cols[bi]; ctx.fill(); }
    ctx.restore(); }
}
function overhead(ctx, C, th, scroll, t, reduced) { var seg = 310;
  var first = Math.floor((scroll - 260) / seg), last = Math.floor((scroll + 1050) / seg);
  for (var i = first; i <= last; i++) { var sy = PLAYER_Y - (i * seg - scroll);
    if (sy < -110 || sy > H + 60) continue; var kind = ((i % 3) + 3) % 3; ctx.beginPath();
    ctx.moveTo(STREET_L - 6, sy); ctx.quadraticCurveTo(W / 2, sy + 84, STREET_R + 6, sy);
    ctx.strokeStyle = 'rgba(20,28,48,0.55)'; ctx.lineWidth = 2.5; ctx.stroke(); var n = kind === 0 ? 15 : 13;
    for (var j = 0; j < n; j++) { var u = (j + 0.5) / n, v = 1 - u;
      var px = v * v * (STREET_L - 6) + 2 * v * u * (W / 2) + u * u * (STREET_R + 6);
      var py = v * v * sy + 2 * v * u * (sy + 84) + u * u * sy; if (kind === 0) {
        var tw = reduced ? 0.9 : 0.7 + 0.3 * Math.sin(t * 3.4 + j * 1.9 + i);
        line(ctx, px, py, px, py + 7, 'rgba(20,28,48,0.7)', 2); ctx.save(); ctx.globalAlpha = (0.35 + 0.65 * th.glow) * tw;
        circle(ctx, px, py + 13, 11, GLOW); ctx.restore();
        circle(ctx, px, py + 13, 5, j % 3 === 0 ? C.pink : (j % 3 === 1 ? th.lit : MINT));
        circle(ctx, px - 1.6, py + 11, 1.8, WHITE); } else if (kind === 1) {
        flower(ctx, px, py + 9, 8.5, j % 2 ? C.marigold : SKIN_L, j % 2 ? C.cream : C.pink);
        if (j % 3 === 1) ellipse(ctx, px + 8, py + 16, 6, 3.4, TEAL, 0.7); } else {
        var cols = [C.marigold, accentOf(cityG, C.teal), C.cream, C.pink, PURPLE]; ctx.beginPath();
        ctx.moveTo(px - 12, py); ctx.lineTo(px + 12, py); ctx.lineTo(px, py + 26); ctx.closePath();
        ctx.fillStyle = cols[Math.abs(i * 2 + j) % cols.length]; ctx.fill(); ctx.save(); ctx.globalAlpha = 0.25;
        ctx.beginPath(); ctx.moveTo(px - 12, py); ctx.lineTo(px, py); ctx.lineTo(px, py + 26);
        ctx.closePath(); ctx.fillStyle = INK; ctx.fill(); ctx.restore(); }
    }
  }
}
function streetArt(ctx, C, th, themeIdx, scroll, t, reduced, detail) {
  var bg = grad(ctx, 'bg' + themeIdx, function (g) { var gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, th.bld[3]); gr.addColorStop(1, th.pave2); return gr; });
  ctx.fillStyle = bg || th.pave2; ctx.fillRect(0, 0, W, H); ctx.fillStyle = th.road; ctx.fillRect(ROAD_L, 0, ROAD_R - ROAD_L, H);
  var band = 230, off = ((scroll % band) + band) % band; ctx.fillStyle = th.road2;
  for (var y = -band + off; y < H + band; y += band * 2) { ctx.fillRect(ROAD_L, y, ROAD_R - ROAD_L, band); }
  [STREET_L, ROAD_R].forEach(function (px0) { ctx.fillStyle = th.pave; ctx.fillRect(px0, 0, ROAD_L - STREET_L, H);
    var tile = 46, toff = ((scroll % tile) + tile) % tile; ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = th.pave2;
    for (var ty = -tile + toff; ty < H; ty += tile) ctx.fillRect(px0, ty, ROAD_L - STREET_L, 3); ctx.restore();
    ctx.save(); ctx.globalAlpha = 0.35; ctx.fillStyle = th.pave2;
    ctx.fillRect(px0 + (ROAD_L - STREET_L) / 2 - 1.5, 0, 3, H); ctx.restore(); });
  var kerb = 38, koff = ((scroll % (kerb * 2)) + kerb * 2) % (kerb * 2);
  for (var ky = -kerb * 2 + koff, ki = 0; ky < H + kerb; ky += kerb, ki++) {
    ctx.fillStyle = ki % 2 ? C.cream : C.teal; ctx.fillRect(ROAD_L - 7, ky, 7, kerb - 2); ctx.fillRect(ROAD_R, ky, 7, kerb - 2); }
  ctx.save(); ctx.globalAlpha = 0.85; ctx.fillStyle = accentOf(cityG, C.marigold);
  ctx.fillRect(ROAD_L + 3, 0, 4, H); ctx.fillRect(ROAD_R - 7, 0, 4, H); ctx.restore();
  ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = th.mark; var dashOff = ((scroll % 84) + 84) % 84;
  [185, 270, 355].forEach(function (lx) {
    for (var dy = -84 + dashOff; dy < H; dy += 84) { rr(ctx, lx - 4, dy, 8, 44, 4); ctx.fill(); }
  }); ctx.restore(); bld(ctx, C, th, themeIdx, scroll); roadDecor(ctx, C, th, scroll, detail);
  overhead(ctx, C, th, scroll, t, reduced); var wash = grad(ctx, 'wash' + themeIdx, function (g) {
    var gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, th.tint); gr.addColorStop(0.55, 'rgba(0,0,0,0)'); gr.addColorStop(1, th.shade); return gr;
  }); if (wash) { ctx.fillStyle = wash; ctx.fillRect(0, 0, W, H); }
  if (cityG && cityG.sky) { ctx.save(); ctx.globalAlpha = 0.1;
    ctx.fillStyle = col(cityG.sky, th.pave2); ctx.fillRect(0, 0, W, H); ctx.restore(); }
}
function vignette(ctx) { var vg = grad(ctx, 'vignette', function (g) {
    var gr = g.createRadialGradient(W / 2, H * 0.46, H * 0.34, W / 2, H * 0.5, H * 0.78);
    gr.addColorStop(0, 'rgba(16,14,38,0)'); gr.addColorStop(1, 'rgba(16,14,38,0.34)'); return gr; });
  if (vg) { ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H); }
}
var KIND_DEF = { normal: 1, kid: 0.72, aunty: 1.15, vip: 1.1, uncle: 1.05 };
function kindOf(e) { var k = e && e.kind; return KIND_DEF[k] ? k : 'normal'; }
function personArt(ctx, C, x, y, s, color, seed, t, opts) { opts = opts || {}; color = col(color, TEAL);
  var kind = KIND_DEF[opts.kind] ? opts.kind : 'normal'; var phase = num(opts.phase, seed * 1.37);
  var energy = kind === 'kid' ? 1.7 : (kind === 'aunty' ? 0.8 : 1);
  var clock = num(opts.clock, beatClockG), off = phase * 0.159;
  var mult = kind === 'kid' ? 2 : (kind === 'aunty' ? 0.5 : 1);
  var fr = (clock * mult + off) % 1; if (fr < 0) fr += 1;
  var pulse = Math.pow(1 - fr, 2);
  var bob = opts.flat ? 0 : pulse * (opts.reduced ? 2.2 : (kind === 'kid' ? 9 : 7));
  var wobble = kind === 'uncle' ? 0.13 : 0.07;
  var sway = Math.cos(Math.PI * (clock + off)) * wobble * (opts.reduced ? 0.4 : 1);
  var squash = (opts.reduced || opts.flat) ? 0 : (pulse - 0.35) * 0.09 * energy;
  var skin = SKIN[(opts.skinIdx != null ? opts.skinIdx
    : Math.abs(Math.floor(seed * 7))) % SKIN.length]; var variant = (opts.variant != null ? opts.variant
    : Math.abs(Math.floor(seed * 3))) % 3; var wide = kind === 'aunty' ? 1.3 : (kind === 'uncle' ? 1.18 : 1);
  if (!opts.noShadow) shadow(ctx, x, y + 30 * s, 24 * s * wide, 8 * s); ctx.save(); ctx.translate(x, y - bob * s);
  ctx.rotate(sway); ctx.scale(s * (1 - squash * 0.7), s * (1 + squash));
  var step = Math.sin(Math.PI * 2 * (clock * mult + off)) * 7; var shoe = kind === 'vip' ? SKIN_D : C.indigo;
  ellipse(ctx, -10 * wide, 30 + Math.max(0, step) * 0.4, 8, 4.5, shoe);
  ellipse(ctx, 10 * wide, 30 + Math.max(0, -step) * 0.4, 8, 4.5, shoe); if (kind === 'kid') {
    line(ctx, -8, 16, -10, 29, skin, 7); line(ctx, 8, 16, 10, 29, skin, 7); }
  var waveL = Math.cos(Math.PI * (clock * mult + off)) * 7; var waveR = -waveL;
  var sleeve = kind === 'aunty' ? C.pink : color; line(ctx, -14 * wide, 2, -27 * wide, -16 + waveL * 0.4, sleeve, 10);
  line(ctx, -27 * wide, -16 + waveL * 0.4, -31 * wide, -30 + waveL, skin, 7.5);
  circle(ctx, -31 * wide, -32 + waveL, 6, skin); line(ctx, 14 * wide, 2, 27 * wide, -16 + waveR * 0.4, sleeve, 10);
  line(ctx, 27 * wide, -16 + waveR * 0.4, 31 * wide, -30 + waveR, skin, 7.5);
  circle(ctx, 31 * wide, -32 + waveR, 6, skin); if (kind === 'aunty') {
    circle(ctx, -29 * wide, -24 + waveL * 0.7, 4.6, C.marigold); circle(ctx, 29 * wide, -24 + waveR * 0.7, 4.6, C.marigold); }
  if (kind === 'uncle') { ctx.beginPath(); ctx.moveTo(31, -32 + waveR);
    ctx.lineTo(46, -40 + waveR); ctx.lineTo(42, -24 + waveR); ctx.closePath(); ctx.fillStyle = C.cream; ctx.fill();
    ctx.lineWidth = 1.8; ctx.strokeStyle = 'rgba(29,53,87,0.4)'; ctx.stroke(); }
  if (kind === 'aunty') { ctx.beginPath(); ctx.moveTo(-14, -8); ctx.quadraticCurveTo(0, -14, 14, -8);
    ctx.lineTo(27, 28); ctx.quadraticCurveTo(0, 35, -27, 28); ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(29,53,87,0.25)'; ctx.stroke(); ctx.beginPath();
    ctx.moveTo(-14, -8); ctx.lineTo(4, -12); ctx.lineTo(24, 26); ctx.lineTo(10, 30);
    ctx.closePath(); ctx.save(); ctx.globalAlpha = 0.85; ctx.fillStyle = C.pink; ctx.fill(); ctx.restore();
    line(ctx, -13, -6, 22, 27, C.marigold, 3.5); ctx.fillStyle = C.marigold; ctx.fillRect(-26, 24, 52, 5);
    for (var d = 0; d < 5; d++) circle(ctx, -18 + d * 9, 14 + (d % 2) * 6, 2.6, C.cream);
  } else if (kind === 'vip') { ctx.beginPath(); ctx.moveTo(-16, -8); ctx.quadraticCurveTo(0, -14, 16, -8);
    ctx.lineTo(21, 30); ctx.quadraticCurveTo(0, 36, -21, 30); ctx.closePath(); ctx.fillStyle = CREAM; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = C.marigold; ctx.stroke(); line(ctx, 0, -10, 0, 30, C.marigold, 3);
    for (var b = 0; b < 4; b++) circle(ctx, 0, -2 + b * 9, 2.6, C.marigold);
    ctx.fillStyle = color; ctx.fillRect(-20, 25, 40, 5); for (var g = 0; g < 7; g++) {
      var ga = -0.9 + (g / 6) * 1.8; flower(ctx, Math.sin(ga) * 13, -4 + Math.cos(ga) * 12, 4.6,
        g % 2 ? C.marigold : C.cream, C.pink); }
  } else if (kind === 'kid') { ctx.beginPath(); ctx.moveTo(-13, -6); ctx.quadraticCurveTo(0, -11, 13, -6);
    ctx.lineTo(15, 12); ctx.quadraticCurveTo(0, 16, -15, 12); ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(29,53,87,0.25)'; ctx.stroke(); circle(ctx, 0, 2, 5, C.cream);
    flower(ctx, 0, 2, 3.6, C.marigold, C.pink); rr(ctx, -14, 12, 28, 11, 4); ctx.fillStyle = C.indigo; ctx.fill();
    ctx.fillStyle = C.marigold; ctx.fillRect(-14, 12, 28, 3.5); } else { var belly = kind === 'uncle' ? 7 : 0;
    ctx.beginPath(); ctx.moveTo(-15, -6); ctx.quadraticCurveTo(0, -12, 15, -6);
    ctx.quadraticCurveTo(20 + belly, 12, 20, 26); ctx.quadraticCurveTo(0, 32, -20, 26);
    ctx.quadraticCurveTo(-20 - belly, 12, -15, -6); ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(29,53,87,0.22)'; ctx.stroke(); ctx.save(); ctx.globalAlpha = 0.9;
    ctx.fillStyle = C.cream; ctx.fillRect(-19, 21, 38, 5); ctx.restore();
    if (variant === 0) line(ctx, -13, -4, 14, 20, 'rgba(255,243,214,0.85)', 6); else if (variant === 1) {
      for (var s2 = 0; s2 < 3; s2++) { ctx.save(); ctx.globalAlpha = 0.35; ctx.fillStyle = C.cream;
        ctx.fillRect(-16, 0 + s2 * 8, 32, 3); ctx.restore(); }
    } else { for (var d2 = 0; d2 < 6; d2++) {
        circle(ctx, -12 + (d2 % 3) * 12, 2 + Math.floor(d2 / 3) * 12, 2.4, 'rgba(255,243,214,0.8)'); }
    }
    circle(ctx, 0, 2, 2.4, C.cream); circle(ctx, 0, 10, 2.4, C.cream); if (kind === 'uncle') {
      ctx.fillStyle = WOOD; ctx.fillRect(-21, 15, 42, 6);
      rr(ctx, -5, 15.5, 10, 5, 2); ctx.fillStyle = C.marigold; ctx.fill(); }
  }
  var hr = kind === 'kid' ? 17.5 : 15.5; circle(ctx, 0, -22, hr, skin);
  circle(ctx, -hr, -21, 4, skin); circle(ctx, hr, -21, 4, skin); if (kind === 'aunty') {
    ctx.beginPath(); ctx.arc(0, -25, 15, Math.PI * 1.02, Math.PI * 1.98);
    ctx.quadraticCurveTo(0, -34, -15, -25); ctx.closePath(); ctx.fillStyle = INK; ctx.fill();
    circle(ctx, 12, -36, 7, INK); flower(ctx, 15, -40, 5, C.marigold, C.cream);
    flower(ctx, 8, -42, 4.2, C.pink, C.cream); circle(ctx, 0, -27, 2.2, ROSE);
    circle(ctx, -15, -14, 2.6, C.marigold); circle(ctx, 15, -14, 2.6, C.marigold); } else if (kind === 'vip') {
    ellipse(ctx, 0, -34, 17, 11, color); ellipse(ctx, 0, -39, 13, 8.5, C.marigold); ctx.beginPath();
    ctx.moveTo(-3, -44); ctx.quadraticCurveTo(1, -60, 10, -50);
    ctx.quadraticCurveTo(4, -43, -3, -44); ctx.closePath(); ctx.fillStyle = C.teal; ctx.fill();
    circle(ctx, 0, -38, 4.4, C.teal); circle(ctx, 0, -38, 1.9, C.cream);
    rr(ctx, -13, -27, 11, 8, 3.5); ctx.fillStyle = C.ink; ctx.fill();
    rr(ctx, 2, -27, 11, 8, 3.5); ctx.fillStyle = C.ink; ctx.fill(); line(ctx, -2, -24, 2, -24, C.ink, 2.4);
  } else if (kind === 'uncle') { ctx.beginPath(); ctx.arc(0, -24, 15.5, Math.PI * 0.95, Math.PI * 1.35);
    ctx.quadraticCurveTo(-10, -30, -15, -18); ctx.closePath(); ctx.fillStyle = NIGHT; ctx.fill();
    ctx.beginPath(); ctx.arc(0, -24, 15.5, Math.PI * 1.65, Math.PI * 2.05);
    ctx.quadraticCurveTo(10, -30, 15, -18); ctx.closePath(); ctx.fillStyle = NIGHT; ctx.fill();
    ctx.beginPath(); ctx.arc(-6, -22, 6, 0, Math.PI * 2); ctx.strokeStyle = C.ink; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.beginPath(); ctx.arc(6, -22, 6, 0, Math.PI * 2); ctx.stroke(); line(ctx, 0, -23, 0, -23, C.ink, 2.2);
    ctx.beginPath(); ctx.moveTo(-10, -13); ctx.quadraticCurveTo(0, -8, 10, -13);
    ctx.quadraticCurveTo(0, -11, -10, -13); ctx.closePath(); ctx.fillStyle = NIGHT; ctx.fill();
  } else if (kind === 'kid' || variant === 1) { ctx.beginPath(); ctx.arc(0, -26, hr, Math.PI, Math.PI * 2); ctx.closePath();
    ctx.fillStyle = kind === 'kid' ? C.pink : C.teal; ctx.fill();
    if (kind === 'kid') ellipse(ctx, -hr - 3, -25, 9, 3.6, C.pink); else ellipse(ctx, 0, -26, 17, 4, C.teal);
    circle(ctx, 0, -26 - hr + 2, 3.5, C.marigold); } else if (variant === 0) {
    ctx.beginPath(); ctx.arc(0, -25, 15, Math.PI * 1.02, Math.PI * 1.98);
    ctx.quadraticCurveTo(0, -34, -15, -25); ctx.closePath(); ctx.fillStyle = INK; ctx.fill();
    circle(ctx, 11, -36, 6.5, INK); flower(ctx, 14, -39, 4.5, C.marigold, C.cream); } else {
    ellipse(ctx, 0, -33, 16.5, 10, C.cream); ellipse(ctx, 0, -37, 12, 7.5, C.marigold); circle(ctx, 0, -40, 3.6, C.teal); }
  if (kind !== 'vip') { circle(ctx, -5.5, -22, 1.9, C.ink); circle(ctx, 5.5, -22, 1.9, C.ink); }
  ctx.beginPath(); ctx.arc(0, kind === 'uncle' ? -12 : -17.5, 5.5, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.strokeStyle = C.ink; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.stroke();
  ctx.save(); ctx.globalAlpha = 0.55; circle(ctx, -10, -17, 3.4, C.pink); circle(ctx, 10, -17, 3.4, C.pink);
  ctx.restore(); ctx.restore(); }
function personSpr(C, color, variant, frame, kind) {
  if (kind === 'aunty' || kind === 'vip') variant = 0;
  var key = 'p|' + kind + '|' + color + '|' + variant + '|' + frame;
  if (!(key in spriteCache)) {
    spriteCache[key] = makeSprite(104, 122, function (g) {
      personArt(g, C, 52, 66, 1, color, 1, 0, { phase: 0, clock: frame + 0.25, flat: true,
        skinIdx: (variant + kind.length) % SKIN.length, variant: variant, kind: kind,
        noShadow: true }); }, key); }
  return spriteCache[key]; }
function person(ctx, C, x, y, s, color, seed, t, opts) { opts = opts || {}; color = col(color, TEAL);
  var kind = KIND_DEF[opts.kind] ? opts.kind : 'normal'; var phase = num(opts.phase, seed * 1.37);
  var variant = Math.abs(Math.floor(seed * 3)) % 3; var off = phase * 0.159;
  var frame = opts.reduced ? 0 : Math.abs(Math.floor(beatClockG + off)) % 2;
  if (kind === 'vip') { ctx.save();
    ctx.globalAlpha = opts.reduced ? 0.3 : 0.3 + 0.18 * Math.sin(t * 5 + phase);
    circle(ctx, x, y - 8 * s, 46 * s, GLOW); ctx.restore(); ctx.save(); ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.ellipse(x, y + 33 * s, 34 * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.strokeStyle = C.marigold; ctx.lineWidth = 3.5; ctx.stroke(); ctx.restore(); }
  var spr = personSpr(C, color, variant, frame, kind); if (spr && ctx.drawImage) {
    shadow(ctx, x, y + 30 * s, 24 * s, 8 * s);
    var mult = kind === 'kid' ? 2 : (kind === 'aunty' ? 0.5 : 1);
    var fr = (beatClockG * mult + off) % 1; if (fr < 0) fr += 1;
    var pulse = Math.pow(1 - fr, 2);
    var bob = pulse * (opts.reduced ? 2.2 : (kind === 'kid' ? 9 : 7)) * s;
    var sq = opts.reduced ? 0 : (pulse - 0.35) * 0.09 * (kind === 'kid' ? 1.7 : (kind === 'aunty' ? 0.8 : 1));
    ctx.drawImage(spr, x - 52 * s * (1 - sq * 0.7), y - 66 * s * (1 + sq) - bob,
      104 * s * (1 - sq * 0.7), 122 * s * (1 + sq)); } else {
    personArt(ctx, C, x, y, s, color, seed, t, opts); }
  if (opts.waiting) { var pulse = opts.reduced ? 1 : 1 + Math.sin(t * 5 + phase) * 0.12; ctx.save(); ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.ellipse(x, y + 32 * s, 30 * s * pulse, 10 * s * pulse, 0, 0, Math.PI * 2);
    ctx.strokeStyle = kind === 'vip' ? C.marigold : C.marigold; ctx.lineWidth = 3.5; ctx.stroke(); ctx.restore();
    var bx = x + 36 * s, by = y - 64 * s + (opts.reduced ? 0 : Math.sin(t * 4 + phase) * 3);
    circle(ctx, x + 21 * s, y - 46 * s, 5 * s, C.cream); circle(ctx, bx, by, 15 * s, C.cream);
    ctx.beginPath(); ctx.arc(bx, by, 15 * s, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(29,53,87,0.35)'; ctx.lineWidth = 2; ctx.stroke();
    note(ctx, bx - 3 * s, by + 6 * s, 8 * s, C.teal); var badge = opts.badge; if (badge) {
      var bw = measure(ctx, badge, 14) + 20; rr(ctx, x - bw / 2, y - 92 * s, bw, 24, 12);
      ctx.fillStyle = kind === 'vip' ? C.marigold : C.indigo; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = C.cream; ctx.stroke();
      text(ctx, badge, x, y - 92 * s + 13, kind === 'vip' ? C.indigo : C.cream, 900, 14); }
  }
}
var DHOL_LOOK={dholClassic:{body:BROWN,stripes:[TEAL,MARIGOLD,INDIGO,MARIGOLD,TEAL],rope:CREAM,face:CREAM,peg:WOOD},
dholMarigold:{body:AMBER,stripes:[PINK,SKIN_L,TEAL,SKIN_L,PINK],rope:CREAM,face:CREAM,peg:WOOD},
dholRoyal:{body:PLUM,stripes:[MARIGOLD,PURPLE,CREAM,PURPLE,MARIGOLD],rope:MARIGOLD,face:CREAM,peg:MARIGOLD},
dholNeon:{body:INDIGO,stripes:[PINK,SKY,PURPLE,SKY,PINK],rope:MINT,face:WHITE,peg:SKY}};
// One authored drum, four skins. Local 76x36, centred; sc scales it.
function drawDhol(ctx,C,skinId,x,y,sc,t,reduced){var d=DHOL_LOOK[skinId]||DHOL_LOOK.dholClassic;
ctx.save();ctx.translate(x,y);ctx.rotate(-0.09);ctx.scale(sc,sc);
if(skinId==='dholNeon'&&!reduced){ctx.save();
ctx.globalAlpha=0.35+0.2*Math.sin(t*6);ellipse(ctx,0,0,50,27,SKY);ctx.restore();}
rr(ctx,-38,-18,76,36,16);ctx.fillStyle=d.body;ctx.fill();ctx.save(); rr(ctx,-38,-18,76,36,16);ctx.clip();
for(var i=0;i<5;i++){ctx.fillStyle=d.stripes[i];ctx.fillRect(-38+i*15.2,-18,7.6,36);}
ctx.save();ctx.globalAlpha=0.3;ctx.strokeStyle=INK;ctx.lineWidth=1.8;
for(var gy=-12;gy<=12;gy+=8){ctx.beginPath();ctx.moveTo(-38,gy); ctx.quadraticCurveTo(0,gy+3,38,gy);ctx.stroke();}
ctx.restore();ctx.restore();
ctx.beginPath();for(var j=0;j<=6;j++){var rx=-31+j*10.3; if(j===0)ctx.moveTo(rx,-15);else ctx.lineTo(rx,(j%2?15:-15));}
ctx.strokeStyle=d.rope;ctx.lineWidth=2.4;ctx.stroke(); for(var peg=0;peg<7;peg++){circle(ctx,-31+peg*10.3,-15,2.2,d.peg);
circle(ctx,-31+peg*10.3,15,2.2,d.peg);} ellipse(ctx,-38,0,9.5,18,d.face);ellipse(ctx,38,0,9.5,18,d.face);
ellipse(ctx,-38,0,5.5,11.5,skinId==='dholNeon'?PALE_SKY:SAND);
ellipse(ctx,38,0,5.5,11.5,skinId==='dholNeon'?PALE_SKY:SAND); circle(ctx,-38,0,2.6,d.peg);circle(ctx,38,0,2.6,d.peg);
if(skinId==='dholMarigold'){for(var f=0;f<7;f++){ flower(ctx,-33+f*11,-19,5.5,f%2?C.marigold:C.pink,C.cream);
flower(ctx,-33+f*11,19,5.5,f%2?C.pink:C.marigold,C.cream);}}
if(skinId==='dholRoyal'){ctx.beginPath();ctx.moveTo(0,-9);ctx.lineTo(7,0);
ctx.lineTo(0,9);ctx.lineTo(-7,0);ctx.closePath();ctx.fillStyle=C.marigold;ctx.fill(); circle(ctx,0,0,2.6,ROSE);}
ctx.restore();}
var CHAR_LOOK={classic:{kurta:CREAM,vest:TEAL,sash:'rgba(239,71,111,0.85)',skin:AMBER,trim:MARIGOLD},
dj:{kurta:NIGHT_D,vest:PURPLE,sash:'rgba(76,201,240,0.8)',skin:AMBER,trim:SKY},
groom:{kurta:CREAM,vest:AMBER,sash:'rgba(201,24,74,0.85)',skin:SKIN_M,trim:MARIGOLD},
queen:{kurta:PINK,vest:TEAL,sash:'rgba(255,182,39,0.9)',skin:SKIN_M,trim:CREAM},
bhangra:{kurta:MARIGOLD,vest:ROSE,sash:'rgba(14,124,123,0.9)',skin:SKIN_D,trim:CREAM}};function hero(ctx, C, x, y, t, player, mode, beatPulse, reduced, look) { player = player || {};
  look = look || {}; var chId = CHAR_LOOK[look.character] ? look.character : 'classic';
  var ch = CHAR_LOOK[chId]; var hScale = num(look.scale, 1);
  var running = mode === 'playing'; var shieldT = num(player.shieldT, 0);
  var cd = num(player.blastCd, 0), cdMax = blastCdMax(player);
  var blastFresh = clamp(num(player.blastT, 0), 0, 1);
  if (!blastFresh && cd > cdMax - 0.38 && running) blastFresh = (cd - (cdMax - 0.38)) / 0.38;
  if (!look.noFx && num(player.magnetT, 0) > 0) { ctx.save(); ctx.globalAlpha = reduced ? 0.6 : 0.5 + 0.25 * Math.sin(t * 6);
    ctx.beginPath(); ctx.arc(x, y - 6, 64 + (reduced ? 0 : Math.sin(t * 6) * 5), 0, Math.PI * 2);
    ctx.strokeStyle = C.marigold; ctx.lineWidth = 4; ctx.setLineDash([10, 9]); ctx.stroke(); ctx.restore(); }
  if (!look.noFx && num(player.djT, 0) > 0) { note(ctx, x - 54, y - 60 + Math.sin(t * 7) * 5, 11, C.marigold);
    note(ctx, x + 48, y - 76 + Math.cos(t * 6.4) * 5, 9, C.cream); note(ctx, x + 60, y - 30 + Math.sin(t * 8.2) * 4, 8, C.teal); }
  if (!look.noFx) shadow(ctx, x, y + 44, 36, 10, 0.32); if (!look.noFx && blastFresh > 0 && !reduced) { ctx.save(); ctx.globalAlpha = blastFresh * 0.75;
    ctx.beginPath(); ctx.arc(x, y - 4, 52 + (1 - blastFresh) * 86, 0, Math.PI * 2);
    ctx.strokeStyle = C.marigold; ctx.lineWidth = 7 * blastFresh + 2; ctx.stroke();
    ctx.globalAlpha = blastFresh * 0.35; circle(ctx, x, y - 4, 66, GLOW); ctx.restore(); }
  ctx.save(); if (num(player.invuln, 0) > 0 && running) {
    ctx.globalAlpha = reduced ? 0.65 : (Math.floor(t * 12) % 2 === 0 ? 0.45 : 0.9); }
  var s = 1.34 * hScale;
  var bob = reduced ? 2.5 : (running ? 2 + beatPulse * 7 : Math.abs(Math.sin(t * 6)) * 5);
  ctx.translate(x, y - bob * hScale); ctx.scale(s, s); var skin = ch.skin;
  var step = (running ? Math.sin(Math.PI * 2 * beatClockG) : Math.sin(t * 8)) * 8;
  ellipse(ctx, -11, 35 + Math.max(0, step) * 0.45, 9, 5, C.indigo);
  ellipse(ctx, 11, 35 + Math.max(0, -step) * 0.45, 9, 5, C.indigo);
  ellipse(ctx, -11, 32 + Math.max(0, step) * 0.45, 7, 3.4, C.marigold);
  ellipse(ctx, 11, 32 + Math.max(0, -step) * 0.45, 7, 3.4, C.marigold); ctx.beginPath();
  ctx.moveTo(-17, -8); ctx.quadraticCurveTo(0, -15, 17, -8);
  ctx.lineTo(23, 31); ctx.quadraticCurveTo(0, 38, -23, 31); ctx.closePath(); ctx.fillStyle = ch.kurta; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(29,53,87,0.25)'; ctx.stroke(); ctx.beginPath();
  ctx.moveTo(-17, -8); ctx.lineTo(-4, -11); ctx.lineTo(-6, 32); ctx.lineTo(-23, 31);
  ctx.closePath(); ctx.fillStyle = ch.vest; ctx.fill(); ctx.beginPath();
  ctx.moveTo(17, -8); ctx.lineTo(4, -11); ctx.lineTo(6, 32); ctx.lineTo(23, 31);
  ctx.closePath(); ctx.fillStyle = ch.vest; ctx.fill(); for (var v = 0; v < 3; v++) {
    flower(ctx, -13, 0 + v * 11, 3.4, ch.trim, C.cream); flower(ctx, 13, 0 + v * 11, 3.4, ch.trim, C.cream); }
  line(ctx, -16, -6, 16, 24, ch.sash, 6);
  if (chId === 'queen') { ctx.beginPath(); ctx.moveTo(-18, -34);
    ctx.quadraticCurveTo(-30, 6, -20, 30); ctx.lineTo(-8, 30);
    ctx.quadraticCurveTo(-14, -8, -8, -30); ctx.closePath(); ctx.fillStyle = C.teal; ctx.fill();
    ctx.beginPath(); ctx.moveTo(18, -34); ctx.quadraticCurveTo(30, 6, 20, 30); ctx.lineTo(8, 30);
    ctx.quadraticCurveTo(14, -8, 8, -30); ctx.closePath(); ctx.fillStyle = C.teal; ctx.fill();
    circle(ctx, 15, -42, 8, INK); }
  if (chId === 'dj' || chId === 'bhangra') { circle(ctx, 0, -28, 17.5, INK); }
  circle(ctx, 0, -26, 16.5, skin);
  circle(ctx, -16, -25, 4.2, skin); circle(ctx, 16, -25, 4.2, skin); circle(ctx, -16, -19, 2.4, C.marigold);
if(chId==='dj'){ctx.beginPath();ctx.arc(0,-30,17,Math.PI,Math.PI*2);
ctx.closePath();ctx.fillStyle=C.indigo;ctx.fill();ellipse(ctx,14,-31,15,4.5,C.pink); text(ctx,'DJ',0,-40,C.cream,900,11);
ctx.beginPath();ctx.arc(0,-27,20,Math.PI*1.05,Math.PI*1.95); ctx.strokeStyle=C.ink;ctx.lineWidth=5;ctx.stroke();
rr(ctx,-25,-34,11,17,5);ctx.fillStyle=C.pink;ctx.fill(); rr(ctx,14,-34,11,17,5);ctx.fillStyle=C.pink;ctx.fill();
circle(ctx,-19.5,-25.5,3.4,C.cream);circle(ctx,19.5,-25.5,3.4,C.cream);
}else if(chId==='queen'){ctx.beginPath();ctx.arc(0,-29,16.5,Math.PI*1.02,Math.PI*1.98);
ctx.quadraticCurveTo(0,-40,-16.5,-29);ctx.closePath();ctx.fillStyle=INK;ctx.fill();
ctx.beginPath();ctx.moveTo(-19,-38);ctx.quadraticCurveTo(0,-52,19,-38);
ctx.quadraticCurveTo(0,-44,-19,-38);ctx.closePath();ctx.fillStyle=C.teal;ctx.fill();
flower(ctx,15,-46,5.5,C.marigold,C.pink);circle(ctx,0,-34,2.4,ROSE);
circle(ctx,-17,-16,3,C.marigold);circle(ctx,17,-16,3,C.marigold);
}else{var turban=chId==='groom'?ROSE:(chId==='bhangra'?PINK:C.marigold);
var turban2=chId==='groom'?PINK:(chId==='bhangra'?BLUSH:MARIGOLD);
if(chId==='bhangra'){for(var fan=-2;fan<=2;fan++){ctx.save(); ctx.translate(fan*7,-48);ctx.rotate(fan*0.34);
ellipse(ctx,0,-13,6.5,16,fan%2?C.teal:C.marigold);ctx.restore();}}
ctx.beginPath();ctx.moveTo(14,-34);ctx.quadraticCurveTo(26,-22,21,-6);
ctx.quadraticCurveTo(15,-14,13,-26);ctx.closePath();ctx.fillStyle=turban;ctx.fill();
ellipse(ctx,0,-39,19.5,12,turban);ellipse(ctx,0,-45,14.5,9,turban2);
ctx.beginPath();ctx.arc(0,-40,18,Math.PI*1.08,Math.PI*1.62);
ctx.strokeStyle='rgba(120,50,20,0.55)';ctx.lineWidth=3;ctx.stroke();
ctx.beginPath();ctx.moveTo(-4,-50);ctx.quadraticCurveTo(0,-68,10,-56); ctx.quadraticCurveTo(3,-49,-4,-50);ctx.closePath();
ctx.fillStyle=chId==='groom'?C.marigold:C.teal;ctx.fill();
circle(ctx,0,-42,4.8,chId==='groom'?C.marigold:C.teal);circle(ctx,0,-42,2.1,C.cream);}  circle(ctx, -6, -26, 2.1, C.ink); circle(ctx, 6, -26, 2.1, C.ink);
  ctx.beginPath(); ctx.arc(0, -20, 7, 0.1 * Math.PI, 0.9 * Math.PI);
  ctx.strokeStyle = C.ink; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.stroke(); ctx.beginPath();
  if (chId !== 'queen' && chId !== 'dj') { ctx.moveTo(-9, -19.5);
    ctx.quadraticCurveTo(0, -15, 9, -19.5); ctx.quadraticCurveTo(0, -17, -9, -19.5);
    ctx.closePath(); ctx.fillStyle = INK; ctx.fill(); }
  ctx.save(); ctx.globalAlpha = 0.5; circle(ctx, -11, -20, 3.8, C.pink); circle(ctx, 11, -20, 3.8, C.pink);
  ctx.restore();
  if (chId==='dj'||chId==='queen'){var djC=chId==='dj';
    for(var lnk=0;lnk<7;lnk++){var la=-0.85+lnk*0.28;
      circle(ctx,Math.sin(la)*13,(djC?-9:-10)+Math.cos(la)*7,djC?2.7:2.2,djC?C.marigold:C.cream);}
    circle(ctx,0,djC?1:-3,djC?4.2:3.6,djC?C.marigold:C.teal);}
  if (chId === 'groom') { ctx.save(); ctx.globalAlpha = 0.75;
    for (var seh = -4; seh <= 4; seh++) { line(ctx, seh * 3.6, -40, seh * 4.4, -4,
        seh % 2 ? C.cream : C.marigold, 1.9); }
    ctx.restore(); for (var sf = -2; sf <= 2; sf++) flower(ctx, sf * 8, -38, 3.6, C.marigold, C.pink); }
  line(ctx, -15, -8, 18, 22, WOOD, 6); line(ctx, -15, -8, 18, 22, C.marigold, 2.2);
  var drumPulse = 1 + beatPulse * 0.045 + blastFresh * 0.1;
  drawDhol(ctx, C, look.dhol, 0, 17, drumPulse, t, reduced);
  var beatSide = Math.floor(beatClockG) % 2 === 0 ? 1 : -1; var hit = clamp(beatPulse, 0, 1);
  var raiseL = (beatSide > 0 ? (1 - hit) : hit) * 13; var raiseR = (beatSide > 0 ? hit : (1 - hit)) * 13;
  if (!running) { raiseL = 6 + Math.sin(t * 6) * 5; raiseR = 6 + Math.cos(t * 6) * 5; }
  var blastArm = blastFresh * 26; line(ctx, -16, -2, -34 - blastArm * 0.5, 2 - raiseL - blastArm, ch.vest, 10);
  line(ctx, -34 - blastArm * 0.5, 2 - raiseL - blastArm, -42 - blastArm * 0.7, 11 - raiseL - blastArm * 1.2, skin, 7.5);
  line(ctx, -42 - blastArm * 0.7, 11 - raiseL - blastArm * 1.2, -34 - blastArm * 0.7, 22 - raiseL * 1.5 - blastArm * 1.3, WOOD, 3.6);
  circle(ctx, -42 - blastArm * 0.7, 11 - raiseL - blastArm * 1.2, 5.5, skin);
  line(ctx, 16, -2, 34 + blastArm * 0.5, 2 - raiseR - blastArm, ch.vest, 10);
  line(ctx, 34 + blastArm * 0.5, 2 - raiseR - blastArm, 42 + blastArm * 0.7, 11 - raiseR - blastArm * 1.2, skin, 7.5);
  line(ctx, 42 + blastArm * 0.7, 11 - raiseR - blastArm * 1.2, 34 + blastArm * 0.7, 22 - raiseR * 1.5 - blastArm * 1.3, WOOD, 3.6);
  circle(ctx, 42 + blastArm * 0.7, 11 - raiseR - blastArm * 1.2, 5.5, skin); ctx.restore(); if (shieldT > 0) {
    ctx.save(); ctx.globalAlpha = reduced ? 0.16 : 0.13 + 0.06 * Math.sin(t * 6);
    circle(ctx, x, y - 8, 72, MINT); ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(x, y - 8, 72, 0, Math.PI * 2);
    ctx.strokeStyle = TEAL_B; ctx.lineWidth = 4; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y - 8, 72, -Math.PI / 2, -Math.PI / 2 +
      clamp(shieldT / Math.max(1, num(player.shieldMax,
        num(BR.CONFIG && BR.CONFIG.SHIELD_T, 20))), 0, 1) * Math.PI * 2);
    ctx.strokeStyle = C.cream; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.stroke();
    shield(ctx, x + 58, y - 66, 13, C.teal, C.cream); ctx.restore(); }
}
function hazRing(ctx, C, x, y, rx, ry, t, reduced) { ctx.save(); ctx.globalAlpha = 0.92;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.strokeStyle = C.chilli; ctx.lineWidth = 4.5;
  ctx.setLineDash([13, 9]); ctx.lineDashOffset = reduced ? 0 : -t * 30; ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = C.chilli; for (var ci = 0; ci < 8; ci++) { var ca = ci * Math.PI / 4;
    var cx0 = x + Math.cos(ca) * rx, cy0 = y + Math.sin(ca) * ry;
    var tx = -Math.sin(ca) * 6, ty = Math.cos(ca) * 6;
    ctx.beginPath(); ctx.moveTo(cx0 + Math.cos(ca) * 11, cy0 + Math.sin(ca) * 11);
    ctx.lineTo(cx0 + tx, cy0 + ty); ctx.lineTo(cx0 - tx, cy0 - ty); ctx.closePath(); ctx.fill(); }
  ctx.restore(); }
function warnSign(ctx, C, x, y, s) { ctx.beginPath();
  ctx.moveTo(x, y - 15 * s); ctx.lineTo(x + 14 * s, y + 10 * s); ctx.lineTo(x - 14 * s, y + 10 * s);
  ctx.closePath(); ctx.fillStyle = C.chilli; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = C.cream; ctx.stroke(); text(ctx, '!', x, y + 2 * s, C.cream, 900, 17 * s); }
function motionPath(ctx, C, x, y, e) { var amp = num(e.amp, 0), baseX = num(e.baseX, x); if (!(amp > 24)) return;
  ctx.save(); ctx.globalAlpha = 0.75; ctx.beginPath(); ctx.moveTo(baseX - amp, y); ctx.lineTo(baseX + amp, y);
  ctx.strokeStyle = C.chilli; ctx.lineWidth = 3.5; ctx.setLineDash([8, 8]); ctx.stroke(); ctx.setLineDash([]);
  [-1, 1].forEach(function (dir) { var ax = baseX + dir * amp; ctx.beginPath();
    ctx.moveTo(ax + dir * 10, y); ctx.lineTo(ax - dir * 4, y - 7); ctx.lineTo(ax - dir * 4, y + 7);
    ctx.closePath(); ctx.fillStyle = C.chilli; ctx.fill(); }); ctx.restore(); }
function puddle(ctx, C, x, y, e, t, reduced) { var w = clamp(num(e.w, 118), 60, 220), h = clamp(num(e.h, 46), 30, 90);
  hazRing(ctx, C, x, y + 4, w / 2 + 10, h / 2 + 9, t, reduced); ellipse(ctx, x, y, w / 2, h / 2, TEAL);
  ellipse(ctx, x, y - 2, w / 2 - 9, h / 2 - 6, TEAL_B);
  ellipse(ctx, x, y - 3, w / 2 - 22, h / 2 - 11, SKY); ctx.save(); ctx.globalAlpha = 0.8;
  ellipse(ctx, x - w * 0.2, y - h * 0.16, w * 0.17, h * 0.13, PALE_SKY, -0.25);
  circle(ctx, x + w * 0.24, y + 2, 3.4, C.marigold); circle(ctx, x + w * 0.34, y - 4, 2.6, C.pink); ctx.restore();
  for (var i = 0; i < 2; i++) { var rp = reduced ? 0.4 : ((t * 0.7 + i * 0.5 + num(e.phase, 0)) % 1);
    ctx.save(); ctx.globalAlpha = 0.55 * (1 - rp);
    ctx.beginPath(); ctx.ellipse(x + (i ? w * 0.22 : -w * 0.08), y, 8 + rp * 22, 3.5 + rp * 8, 0, 0, Math.PI * 2);
    ctx.strokeStyle = C.cream; ctx.lineWidth = 2.2; ctx.stroke(); ctx.restore(); }
  warnSign(ctx, C, x + w / 2 - 2, y - h / 2 - 12, 0.85); }
function barricade(ctx, C, x, y, e, t, reduced) { var w = clamp(num(e.w, 158), 80, 270);
  hazRing(ctx, C, x, y + 26, w / 2 + 8, 17, t, reduced);
  [-w / 2 + 14, w / 2 - 14].forEach(function (lx) { line(ctx, x + lx, y + 6, x + lx - 11, y + 30, C.indigo, 8);
    line(ctx, x + lx, y + 6, x + lx + 11, y + 30, C.indigo, 8); ellipse(ctx, x + lx - 11, y + 31, 9, 4, C.indigo);
    ellipse(ctx, x + lx + 11, y + 31, 9, 4, C.indigo); }); ctx.save();
  rr(ctx, x - w / 2, y - 22, w, 34, 7); ctx.clip(); ctx.fillStyle = C.cream; ctx.fillRect(x - w / 2, y - 22, w, 34);
  ctx.fillStyle = C.chilli; for (var sx = -w / 2 - 30; sx < w / 2 + 30; sx += 42) { ctx.beginPath();
    ctx.moveTo(x + sx, y + 12); ctx.lineTo(x + sx + 21, y - 22);
    ctx.lineTo(x + sx + 42, y - 22); ctx.lineTo(x + sx + 21, y + 12); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  rr(ctx, x - w / 2, y - 22, w, 34, 7); ctx.lineWidth = 3.5; ctx.strokeStyle = C.indigo; ctx.stroke();
  [-w / 2 + 16, 0, w / 2 - 16].forEach(function (lx, i) { var on = reduced ? true : Math.sin(t * 3.2 + i * 2.1) > -0.2;
    line(ctx, x + lx, y - 22, x + lx, y - 28, C.indigo, 4); circle(ctx, x + lx, y - 33, 7.5, C.indigo);
    circle(ctx, x + lx, y - 33, 5, on ? C.marigold : BROWN); if (on) { ctx.save(); ctx.globalAlpha = 0.35;
      circle(ctx, x + lx, y - 33, 13, GLOW); ctx.restore(); }
  }); warnSign(ctx, C, x, y - 5, 0.9); }
function cow(ctx, C, x, y, e, t, reduced) { var phase = num(e.phase, 0);
  var breathe = reduced ? 0 : Math.sin(t * 1.6 + phase) * 1.6; var tailSway = reduced ? 0 : Math.sin(t * 2.4 + phase) * 10;
  var earTwitch = reduced ? 0 : Math.max(0, Math.sin(t * 0.9 + phase)) * 0.25;
  hazRing(ctx, C, x, y + 36, 94, 20, t, reduced);
  ctx.save(); ctx.translate(x, y); [[-46, 22], [-30, 26], [34, 26], [50, 22]].forEach(function (p) {
    rr(ctx, p[0] - 6, p[1], 12, 24, 5); ctx.fillStyle = CREAM; ctx.fill();
    ctx.fillStyle = MAUVE; ctx.fillRect(p[0] - 6, p[1] + 18, 12, 6); }); ctx.beginPath(); ctx.moveTo(68, -16);
  ctx.quadraticCurveTo(84 + tailSway, 6, 78 + tailSway, 30);
  ctx.strokeStyle = CREAM; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.stroke();
  ellipse(ctx, 78 + tailSway, 36, 6, 10, WOOD); ellipse(ctx, 4, -2 + breathe * 0.3, 71, 41 + breathe, CREAM);
  ctx.beginPath(); ctx.ellipse(4, -2 + breathe * 0.3, 71, 41 + breathe, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(29,53,87,0.28)'; ctx.lineWidth = 3; ctx.stroke();
  ellipse(ctx, 30, -18, 24, 15, SAND_D, 0.4); ellipse(ctx, -16, 12, 19, 12, SAND_D, -0.3);
  ellipse(ctx, 54, 12, 13, 9, SAND_D, 0.2); ctx.save();
  ctx.beginPath(); ctx.ellipse(4, -2, 71, 41, 0, 0, Math.PI * 2); ctx.clip();
  rr(ctx, -24, -46, 66, 42, 10); ctx.fillStyle = ROSE; ctx.fill();
  ctx.fillStyle = C.marigold; ctx.fillRect(-24, -10, 66, 6); for (var i = 0; i < 4; i++) { ctx.beginPath(); var dx = -12 + i * 16;
    ctx.moveTo(dx, -34); ctx.lineTo(dx + 7, -24); ctx.lineTo(dx, -14); ctx.lineTo(dx - 7, -24);
    ctx.closePath(); ctx.fillStyle = C.cream; ctx.fill(); }
  ctx.restore(); ellipse(ctx, -66, -18, 15, 8, CREAM, -0.7 - earTwitch);
  ellipse(ctx, -40, -34, 15, 8, CREAM, 0.7 + earTwitch); ctx.beginPath(); ctx.arc(-58, -30, 13, Math.PI * 0.9, Math.PI * 1.9);
  ctx.strokeStyle = SAND_D; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.stroke();
  ctx.beginPath(); ctx.arc(-34, -36, 12, Math.PI * 1.1, Math.PI * 2.05);
  ctx.strokeStyle = SAND_D; ctx.lineWidth = 5; ctx.stroke(); ellipse(ctx, -52, -14, 27, 31, CREAM);
  ctx.beginPath(); ctx.ellipse(-52, -14, 27, 31, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(29,53,87,0.28)'; ctx.lineWidth = 3; ctx.stroke(); ellipse(ctx, -52, 6, 19, 14, SAND);
  circle(ctx, -59, 5, 3.2, MAUVE); circle(ctx, -45, 5, 3.2, MAUVE); [-64, -40].forEach(function (ex) {
    ctx.beginPath(); ctx.arc(ex, -24, 6, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.strokeStyle = C.ink; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.stroke();
    line(ctx, ex - 5, -19, ex - 8, -15, C.ink, 2); line(ctx, ex + 5, -19, ex + 8, -15, C.ink, 2); });
  circle(ctx, -52, -34, 5, C.pink); for (var g = 0; g < 8; g++) { var a = -0.5 + (g / 7) * 1.9;
    flower(ctx, -34 + Math.cos(a) * 17, -6 + Math.sin(a) * 26, 7, g % 2 ? C.marigold : C.pink, C.cream); }
  circle(ctx, -22, 24, 7, C.marigold); circle(ctx, -22, 27, 2.6, C.indigo); ctx.restore(); ctx.save(); ctx.globalAlpha = 0.8;
  text(ctx, 'z', x - 80, y - 64 + (reduced ? 0 : Math.sin(t * 1.6 + phase) * 3), C.indigo, 900, 20);
  text(ctx, 'z', x - 66, y - 80 + (reduced ? 0 : Math.sin(t * 1.6 + phase + 1) * 3), C.indigo, 900, 26); ctx.restore(); }
function scooter(ctx, C, x, y, e, t, reduced) { var vx = num(e.vx, 0); if (!vx && num(e.amp, 0) > 0) {
    vx = Math.cos(t * num(e.freq, 1) + num(e.phase, 0)) >= 0 ? 1 : -1; }
  var dir = vx < 0 ? -1 : 1; motionPath(ctx, C, x, y + 40, e); hazRing(ctx, C, x, y + 34, 62, 16, t, reduced);
  if (!reduced) { ctx.save(); ctx.globalAlpha = 0.55;
    for (var i = 0; i < 3; i++) { line(ctx, x - dir * (52 + i * 8), y - 6 + i * 14,
        x - dir * (84 + i * 10), y - 6 + i * 14, C.chilli, 4); }
    ctx.restore(); }
  ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1); ctx.save(); ctx.globalAlpha = 0.28; ctx.beginPath();
  ctx.moveTo(38, -16); ctx.lineTo(96, -2); ctx.lineTo(96, 22); ctx.closePath();
  ctx.fillStyle = GLOW; ctx.fill(); ctx.restore(); circle(ctx, -30, 26, 14, C.ink); circle(ctx, -30, 26, 6.5, MAUVE);
  circle(ctx, 34, 26, 14, C.ink); circle(ctx, 34, 26, 6.5, MAUVE); ctx.beginPath();
  ctx.moveTo(-42, 22); ctx.quadraticCurveTo(-46, -2, -24, -4); ctx.lineTo(8, 0); ctx.quadraticCurveTo(28, -24, 40, -20);
  ctx.lineTo(38, 18); ctx.quadraticCurveTo(16, 26, -12, 24); ctx.closePath(); ctx.fillStyle = C.chilli; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = C.indigo; ctx.stroke();
  rr(ctx, -40, -14, 36, 11, 5.5); ctx.fillStyle = INDIGO; ctx.fill(); line(ctx, 38, -20, 46, -38, INDIGO, 5);
  line(ctx, 38, -38, 52, -38, INDIGO, 5); ellipse(ctx, 48, -46, 7, 4.5, PALE_SKY, 0.5);
  circle(ctx, 41, -14, 6, GLOW); line(ctx, -8, -12, 6, 12, C.indigo, 10); ellipse(ctx, 10, 15, 8, 4.5, C.ink);
  ctx.beginPath(); ctx.moveTo(-16, -14); ctx.quadraticCurveTo(-8, -40, 8, -44);
  ctx.lineTo(16, -16); ctx.quadraticCurveTo(0, -8, -16, -14); ctx.closePath(); ctx.fillStyle = C.teal; ctx.fill();
  line(ctx, 10, -38, 42, -36, C.teal, 9); circle(ctx, 44, -36, 5.5, AMBER); circle(ctx, 10, -54, 13, AMBER);
  ctx.beginPath(); ctx.arc(10, -56, 14.5, Math.PI * 0.95, Math.PI * 2.05);
  ctx.quadraticCurveTo(10, -44, -4.5, -56); ctx.closePath(); ctx.fillStyle = C.marigold; ctx.fill();
  ctx.fillStyle = C.indigo; ctx.fillRect(-5, -58, 30, 5);
  rr(ctx, 14, -58, 13, 8, 3.5); ctx.fillStyle = 'rgba(191,231,247,0.9)'; ctx.fill(); ctx.restore();
  warnSign(ctx, C, x, y - 84, 0.95); }
function barrel(ctx, C, x, y, e, t, reduced) { var r = clamp(num(e.r, 30), 22, 42);
  motionPath(ctx, C, x, y + r + 12, e); hazRing(ctx, C, x, y + r + 6, r + 16, 14, t, reduced);
  var rot = reduced ? 0 : x / r; ctx.save(); ctx.translate(x, y);
  circle(ctx, 0, 0, r, BROWN); ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
  ctx.rotate(rot); for (var i = 0; i < 6; i++) { ctx.save(); ctx.rotate((i / 6) * Math.PI * 2);
    ctx.fillStyle = i % 2 ? 'rgba(94,58,20,0.55)' : 'rgba(255,220,160,0.28)'; ctx.fillRect(-3, -r, 6, r * 2); ctx.restore(); }
  ctx.restore(); ctx.beginPath(); ctx.arc(0, 0, r - 3, 0, Math.PI * 2);
  ctx.strokeStyle = C.chilli; ctx.lineWidth = 7; ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,243,214,0.85)'; ctx.lineWidth = 4; ctx.stroke();
  circle(ctx, 0, 0, r * 0.3, WOOD); circle(ctx, 0, 0, r * 0.14, C.marigold); ctx.restore();
  if (!reduced) { ctx.save(); ctx.globalAlpha = 0.6;
    ctx.beginPath(); ctx.arc(x, y, r + 10, t * 4 % (Math.PI * 2), t * 4 % (Math.PI * 2) + 1.1);
    ctx.strokeStyle = C.chilli; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.stroke(); ctx.restore(); }
  warnSign(ctx, C, x + r + 6, y - r - 8, 0.85); }
function shifter(ctx, C, x, y, e, t, reduced) { var w = clamp(num(e.w, 120), 84, 190);
  motionPath(ctx, C, x, y + 42, e); hazRing(ctx, C, x, y + 36, w / 2 + 10, 15, t, reduced);
  line(ctx, x - w / 2 - 16, y + 32, x + w / 2 + 16, y + 32, 'rgba(29,53,87,0.7)', 5);
  [-w / 2 + 16, w / 2 - 16].forEach(function (lx) { circle(ctx, x + lx, y + 30, 9, C.ink);
    circle(ctx, x + lx, y + 30, 3.8, MAUVE); }); ctx.save(); rr(ctx, x - w / 2, y - 34, w, 58, 10); ctx.clip();
  ctx.fillStyle = C.indigo; ctx.fillRect(x - w / 2, y - 34, w, 58); ctx.fillStyle = C.chilli;
  for (var sx = -w / 2 - 26; sx < w / 2 + 26; sx += 38) { ctx.beginPath();
    ctx.moveTo(x + sx, y + 24); ctx.lineTo(x + sx + 19, y - 34);
    ctx.lineTo(x + sx + 38, y - 34); ctx.lineTo(x + sx + 19, y + 24); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  rr(ctx, x - w / 2, y - 34, w, 58, 10); ctx.lineWidth = 3.5; ctx.strokeStyle = C.cream; ctx.stroke();
  var vx = num(e.vx, 0); if (!vx && num(e.amp, 0) > 0) vx = Math.cos(t * num(e.freq, 1) + num(e.phase, 0));
  [-1, 1].forEach(function (dir) { var active = (dir > 0) === (vx >= 0);
    ctx.save(); ctx.globalAlpha = active ? 1 : 0.4; var ax = x + dir * (w / 2 - 24); ctx.beginPath();
    ctx.moveTo(ax + dir * 14, y - 5); ctx.lineTo(ax - dir * 6, y - 17); ctx.lineTo(ax - dir * 6, y + 7);
    ctx.closePath(); ctx.fillStyle = C.cream; ctx.fill(); ctx.restore(); }); warnSign(ctx, C, x, y - 52, 0.95); }
function djTruck(ctx, C, x, y, e, t, reduced) {
  var w = clamp(num(e.w, 150), 110, 190), h = clamp(num(e.h, 190), 140, 230);
  var side = x < W / 2 ? 1 : -1, sx = x + side * (w / 2 - 8);
  ctx.save(); ctx.globalAlpha = 0.15 + beatPulseG * 0.1;
  rr(ctx, x - w / 2 - 24, y - h / 2, w + 48, h, 38); ctx.fillStyle = PURPLE; ctx.fill();
  ctx.globalAlpha = 0.6; ctx.setLineDash([2, 11]); ctx.lineCap = 'round';
  ctx.lineWidth = 4; ctx.strokeStyle = C.teal; ctx.stroke(); ctx.restore();
  for (var i = 0; i < 3; i++) { var fr = reduced ? i / 3 : (beatClockG + i / 3) % 1;
    var a0 = side > 0 ? -1.15 : Math.PI - 1.15;
    ctx.save(); ctx.globalAlpha = (1 - fr) * 0.65; ctx.beginPath();
    ctx.arc(sx, y - 24, 26 + fr * 88, a0, a0 + 2.3);
    ctx.strokeStyle = i % 2 ? C.marigold : C.teal; ctx.lineWidth = 5 - fr * 3;
    ctx.lineCap = 'round'; ctx.stroke(); ctx.restore(); }
  rr(ctx, x - w / 2 + 12, y - h / 2 + 6, w - 24, h - 56, 14);
  ctx.fillStyle = PURPLE; ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = C.indigo; ctx.stroke();
  ctx.fillStyle = C.marigold; ctx.fillRect(x - w / 2 + 12, y - h / 2 + 6, w - 24, 10);
  text(ctx, 'DJ', x - side * (w / 2 - 34), y - 24, C.cream, 900, 30);
  note(ctx, x - side * (w / 2 - 34), y + 16, 10, C.marigold);
  [-62, -24, 14].forEach(function (dy, j) { var r = (j === 1 ? 27 : 22) *
      (reduced ? 1 : 1 + beatPulseG * 0.1);
    circle(ctx, sx - side * 20, y + dy, r, C.indigo);
    circle(ctx, sx - side * 20, y + dy, r * 0.62, C.teal);
    circle(ctx, sx - side * 20, y + dy, r * 0.3, C.marigold); });
  rr(ctx, x - w / 2 + 20, y + h / 2 - 50, w - 40, 42, 12);
  ctx.fillStyle = C.teal; ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = C.indigo; ctx.stroke();
  rr(ctx, x - w / 2 + 30, y + h / 2 - 42, w - 60, 18, 7); ctx.fillStyle = PALE_SKY; ctx.fill();
  [-1, 1].forEach(function (d) { var wx = x + d * (w / 2 - 16);
    [y + h / 2 - 12, y - h / 2 + 22].forEach(function (wy) {
      circle(ctx, wx, wy, 13, C.ink); circle(ctx, wx, wy, 5.5, C.cream); });
    circle(ctx, x + d * (w / 2 - 34), y + h / 2 - 14, 5, C.marigold); });
  if (!reduced) { note(ctx, sx + side * 34, y - 86 + Math.sin(t * 6) * 4, 9, C.teal);
    note(ctx, sx + side * 52, y - 44 + Math.cos(t * 5.4) * 4, 7, C.marigold); }
  pickBadge(ctx, C, x, y + h / 2 + 8, 'DJ ZONE'); }
function pickBadge(ctx, C, x, y, label) { var w = measure(ctx, label, 15) + 24;
  rr(ctx, x - w / 2, y, w, 25, 12); ctx.fillStyle = C.indigo; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = C.marigold; ctx.stroke(); text(ctx, label, x, y + 13, C.cream, 900, 15); }
function coin(ctx, C, x, y, r) { circle(ctx, x, y, r, C.marigold); ctx.beginPath(); ctx.arc(x, y, r - 2.5, 0, Math.PI * 2);
  ctx.strokeStyle = AMBER; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, '₹', x, y + 1, SKIN_D, 900, r * 1.15); }
function pickup(ctx, C, x, y, e, t, reduced) { var kind = e.kind || 'garland';
  var bob = reduced ? 0 : Math.sin(t * 4.5 + num(e.phase, 0)) * 6; var cy = y + bob;
  ctx.save(); ctx.globalAlpha = reduced ? 0.7 : 0.55 + 0.3 * Math.sin(t * 5 + num(e.phase, 0));
  ctx.beginPath(); ctx.ellipse(x, y + 34, 34, 11, 0, 0, Math.PI * 2);
  ctx.strokeStyle = C.marigold; ctx.lineWidth = 4; ctx.stroke(); ctx.restore();
  star(ctx, x + 34, cy - 38, 9, C.marigold); star(ctx, x - 36, cy - 26, 6, GLOW);
  if (kind === 'chai') { ctx.beginPath(); ctx.moveTo(x - 17, cy - 16); ctx.lineTo(x + 17, cy - 16);
    ctx.lineTo(x + 12, cy + 24); ctx.lineTo(x - 12, cy + 24);
    ctx.closePath(); ctx.fillStyle = 'rgba(255,243,214,0.92)'; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(29,53,87,0.4)'; ctx.stroke(); ctx.beginPath();
    ctx.moveTo(x - 15, cy - 8); ctx.lineTo(x + 15, cy - 8); ctx.lineTo(x + 11, cy + 21); ctx.lineTo(x - 11, cy + 21);
    ctx.closePath(); ctx.fillStyle = SKIN_M; ctx.fill(); ellipse(ctx, x, cy - 9, 15, 4.5, SKIN_L);
    ellipse(ctx, x, cy + 29, 24, 6, C.teal); if (!reduced) [-8, 2, 11].forEach(function (dx, i) { ctx.beginPath();
      var sy = cy - 22 - ((t * 14 + i * 9) % 16); ctx.moveTo(x + dx, sy + 12);
      ctx.quadraticCurveTo(x + dx + 6, sy + 5, x + dx, sy);
      ctx.strokeStyle = 'rgba(90,107,138,0.8)'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.stroke(); });
    heart(ctx, x, cy + 6, 6.5, C.cream); pickBadge(ctx, C, x, y + 48, 'CHAI +MOOD'); } else if (kind === 'dj') {
    ctx.save(); ctx.translate(x, cy); rr(ctx, -44, -34, 58, 58, 8); ctx.fillStyle = C.teal; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = C.indigo; ctx.stroke();
    [[-29, -18, 12], [-29, 8, 14]].forEach(function (sp) { circle(ctx, sp[0], sp[1], sp[2], C.indigo);
      circle(ctx, sp[0], sp[1], sp[2] * 0.55, NIGHT); circle(ctx, sp[0], sp[1], sp[2] * 0.24, C.marigold); });
    for (var i = 0; i < 3; i++) { var bh = reduced ? 14 : 8 + Math.abs(Math.sin(t * 9 + i * 1.4)) * 16;
      ctx.fillStyle = C.marigold; ctx.fillRect(-8 + i * 8, 18 - bh, 5.5, bh); }
    ctx.beginPath(); ctx.moveTo(14, 24); ctx.lineTo(14, -8); ctx.lineTo(30, -8);
    ctx.lineTo(44, 8); ctx.lineTo(44, 24); ctx.closePath(); ctx.fillStyle = C.marigold; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = C.indigo; ctx.stroke(); ctx.beginPath();
    ctx.moveTo(19, -3); ctx.lineTo(29, -3); ctx.lineTo(38, 7); ctx.lineTo(19, 7);
    ctx.closePath(); ctx.fillStyle = PALE_SKY; ctx.fill();
    circle(ctx, -26, 27, 10, C.indigo); circle(ctx, -26, 27, 4.5, C.cream);
    circle(ctx, 30, 27, 10, C.indigo); circle(ctx, 30, 27, 4.5, C.cream); ctx.restore();
    note(ctx, x - 48, cy - 44 + Math.sin(t * 7) * 4, 10, C.marigold);
    note(ctx, x + 40, cy - 52 + Math.cos(t * 6) * 4, 8, C.cream); pickBadge(ctx, C, x, y + 52, 'DJ ZONE!');
  } else if (kind === 'shield') { ctx.save(); ctx.globalAlpha = reduced ? 0.25 : 0.22 + 0.12 * Math.sin(t * 5);
    circle(ctx, x, cy, 40, MINT); ctx.restore(); shield(ctx, x, cy, 30, C.teal, C.cream);
    shield(ctx, x, cy, 19, TEAL_B, C.marigold); if (!reduced) for (var sp2 = 0; sp2 < 4; sp2++) {
      var sa = t * 2.4 + sp2 * Math.PI / 2; circle(ctx, x + Math.cos(sa) * 38, cy + Math.sin(sa) * 30, 3, C.marigold); }
    pickBadge(ctx, C, x, y + 48, 'SHIELD'); } else { for (var g = 0; g < 10; g++) {
      var a = (g / 10) * Math.PI * 2 + (reduced ? 0 : Math.sin(t * 2.5) * 0.12);
      flower(ctx, x + Math.cos(a) * 24, cy + Math.sin(a) * 24, 10.5,
        g % 2 ? C.marigold : SKIN_L, g % 2 ? C.cream : AMBER); }
    heart(ctx, x, cy - 2, 9, C.pink); pickBadge(ctx, C, x, y + 48, 'MAGNET'); }
}
var GATE_STYLE = { dancers: { col: TEAL, label: '+5 DANCERS' }, coins: { col: AMBER, label: '×2 COINS' },
  magnet: { col: ROSE, label: 'MAGNET' }, shield: { col: BLUE, label: 'SHIELD' }
}; function gate(ctx, C, x, y, e, t, reduced) { var st = GATE_STYLE[e.kind] || GATE_STYLE.dancers;
  var w = clamp(num(e.w, 196), 110, 260); var h = clamp(num(e.h, 150), 100, 210);
  var top = y - h / 2, left = x - w / 2; var pulse = reduced ? 0 : Math.sin(t * 5 + num(e.phase, 0)) * 0.08;
  ctx.save(); ctx.globalAlpha = 0.34 + pulse;
  rr(ctx, left, top, w, h, 18); ctx.fillStyle = st.col; ctx.fill(); ctx.restore();
  rr(ctx, left, top, w, h, 18); ctx.lineWidth = 4; ctx.strokeStyle = st.col; ctx.stroke();
  rr(ctx, left + 5, top + 5, w - 10, h - 10, 14); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,243,214,0.8)'; ctx.stroke();
  [left, left + w].forEach(function (px) { rr(ctx, px - 7, top - 14, 14, h + 20, 7); ctx.fillStyle = C.indigo; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = C.cream; ctx.stroke(); circle(ctx, px, top - 20, 9, C.marigold);
    circle(ctx, px, top - 20, 4, C.pink); }); for (var f = 0; f <= 6; f++) {
    var fx = left + 14 + (f / 6) * (w - 28); flower(ctx, fx, top + 4 + Math.sin((f / 6) * Math.PI) * 10, 7,
      f % 2 ? C.marigold : C.cream, C.pink); }
  var iy = y - 26; if (e.kind === 'coins') { coin(ctx, C, x - 20, iy + 6, 21); coin(ctx, C, x + 20, iy - 8, 21);
    text(ctx, '×2', x + 44, iy + 16, C.cream, 900, 26); } else if (e.kind === 'magnet') {
    for (var g = 0; g < 8; g++) { var a = (g / 8) * Math.PI * 2;
      flower(ctx, x + Math.cos(a) * 26, iy + Math.sin(a) * 26, 10, g % 2 ? C.marigold : SKIN_L, C.cream); }
    heart(ctx, x, iy - 2, 10, C.cream); } else if (e.kind === 'shield') { shield(ctx, x, iy, 34, C.teal, C.cream);
    shield(ctx, x, iy, 21, TEAL_B, C.marigold); } else { miniPerson(ctx, C, x - 34, iy + 8, C.teal);
    miniPerson(ctx, C, x, iy - 4, C.pink); miniPerson(ctx, C, x + 34, iy + 8, PURPLE);
    text(ctx, '+5', x + 58, iy - 22, C.cream, 900, 26); }
  var label = e.label ? String(e.label) : st.label; var lw = Math.min(w - 16, measure(ctx, label, 21) + 36);
  rr(ctx, x - lw / 2, y + 22, lw, 38, 19); ctx.fillStyle = C.cream; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = st.col; ctx.stroke(); text(ctx, label, x, y + 42, C.indigo, 900, 21, 'center', lw - 20);
  var bobC = reduced ? 0 : Math.sin(t * 6 + num(e.phase, 0)) * 4; [-26, 0, 26].forEach(function (dx) {
    ctx.beginPath(); ctx.moveTo(x + dx - 10, y + h / 2 - 17 + bobC); ctx.lineTo(x + dx, y + h / 2 - 5 + bobC);
    ctx.lineTo(x + dx + 10, y + h / 2 - 17 + bobC);
    ctx.strokeStyle = C.cream; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); }); }
function miniPerson(ctx, C, x, y, colIn) { var mcol = col(colIn, C.teal); circle(ctx, x, y - 12, 9, SKIN_M);
  ctx.beginPath(); ctx.arc(x, y - 15, 9, Math.PI, Math.PI * 2); ctx.closePath();
  ctx.fillStyle = INK; ctx.fill(); ctx.beginPath();
  ctx.moveTo(x - 10, y + 16); ctx.quadraticCurveTo(x, y - 4, x + 10, y + 16);
  ctx.closePath(); ctx.fillStyle = mcol; ctx.fill(); line(ctx, x - 8, y + 2, x - 16, y - 10, mcol, 5.5);
  line(ctx, x + 8, y + 2, x + 16, y - 10, mcol, 5.5); }
function venue(ctx, C, th, sy, t, reduced, street) { ctx.fillStyle = PLUM; ctx.fillRect(96, sy, 348, 118);
  ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = C.marigold; for (var px = 116; px < 440; px += 36) {
    for (var py = sy + 18; py < sy + 110; py += 30) { ctx.beginPath();
      ctx.moveTo(px, py - 7); ctx.lineTo(px + 7, py); ctx.lineTo(px, py + 7); ctx.lineTo(px - 7, py);
      ctx.closePath(); ctx.fill(); }
  }
  ctx.restore(); ctx.fillStyle = C.cream; ctx.fillRect(96, sy, 348, 6);
  ctx.fillStyle = C.marigold; ctx.fillRect(96, sy + 6, 348, 5); [112, 428].forEach(function (lx) {
    for (var d = 0; d < 3; d++) { var dy = sy + 26 + d * 36; ellipse(ctx, lx, dy, 11, 6, SKIN_D);
      flame(ctx, lx, dy - 2, 5.5, reduced ? 0 : t, d + lx); if (th.glow > 0.4) {
        ctx.save(); ctx.globalAlpha = 0.3 * th.glow; circle(ctx, lx, dy - 8, 16, GLOW); ctx.restore(); }
    }
  }); [64, 440].forEach(function (px2, side) {
    ctx.save(); ctx.globalAlpha = 0.9; ctx.beginPath(); var dx = side === 0 ? px2 + 36 : px2;
    ctx.moveTo(dx, sy - 96); ctx.quadraticCurveTo(dx + (side === 0 ? 30 : -30), sy - 40, dx, sy + 22);
    ctx.closePath(); ctx.fillStyle = ROSE; ctx.fill(); ctx.restore();
    rr(ctx, px2, sy - 92, 36, 128, 8); ctx.fillStyle = C.teal; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = C.indigo; ctx.stroke(); ctx.fillStyle = C.marigold;
    ctx.fillRect(px2 - 4, sy - 106, 44, 17); ctx.fillRect(px2 - 4, sy + 19, 44, 17); for (var f = 0; f < 4; f++) {
      flower(ctx, px2 + 18, sy - 66 + f * 28, 8.5, f % 2 ? C.marigold : C.cream, C.pink); }
    flower(ctx, px2 + 6, sy + 40, 9, C.marigold, C.pink); flower(ctx, px2 + 24, sy + 44, 8, C.pink, C.cream);
    flower(ctx, px2 + 16, sy + 34, 7.5, C.cream, C.marigold); });
  rr(ctx, 52, sy - 142, 436, 46, 14); ctx.fillStyle = C.indigo; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = C.marigold; ctx.stroke(); for (var bIdx = 0; bIdx < 13; bIdx++) {
    var bx = 76 + bIdx * 32; var on = reduced || Math.sin(t * 4 + bIdx * 1.4) > -0.35;
    circle(ctx, bx, sy - 142, 5, on ? th.lit : BROWN); if (on && th.glow > 0.35) {
      ctx.save(); ctx.globalAlpha = 0.35 * th.glow; circle(ctx, bx, sy - 142, 12, GLOW); ctx.restore(); }
  }
  for (var s = 0; s < 4; s++) { var gx = 92 + s * 104; for (var i = 0; i <= 6; i++) { var u = i / 6;
      flower(ctx, gx + u * 88, sy - 134 + Math.sin(u * Math.PI) * 22, 7.5, i % 2 ? C.marigold : C.cream, C.pink); }
  }
  var signW = 284;
  rr(ctx, W / 2 - signW / 2, sy - 200, signW, 64, 16); ctx.fillStyle = C.cream; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = C.marigold; ctx.stroke();
  text(ctx, 'WEDDING', W / 2, sy - 176, C.indigo, 900, 40, 'center', signW - 36);
  text(ctx, 'STREET ' + street + ' BANKED HERE', W / 2, sy - 148, SKIN_D, 800, 14, 'center', signW - 36);
  flower(ctx, W / 2 - signW / 2 + 4, sy - 200, 11, C.marigold, C.pink);
  flower(ctx, W / 2 + signW / 2 - 4, sy - 200, 11, C.marigold, C.pink);
  [120, 210, 330, 420].forEach(function (lx, i) { var sway = reduced ? 0 : Math.sin(t * 2.2 + i * 1.6) * 4;
    line(ctx, lx, sy - 96, lx + sway, sy - 72, C.cream, 2.2); if (th.glow > 0.35) {
      ctx.save(); ctx.globalAlpha = 0.32 * th.glow; circle(ctx, lx + sway, sy - 59, 22, GLOW); ctx.restore(); }
    ellipse(ctx, lx + sway, sy - 59, 11, 13, i % 2 ? C.marigold : C.pink);
    line(ctx, lx + sway, sy - 46, lx + sway, sy - 38, C.marigold, 3); }); }
function multOf(state, lineLen) { try { if (typeof BR.lineMultiplier === 'function') {
      var m = BR.lineMultiplier(state); if (typeof m === 'number' && isFinite(m) && m >= 1) return Math.floor(m); }
  } catch (e) { /* fall through */ }
  return Math.min(6, 1 + Math.floor(lineLen / 5)); }
function tierOf(state, lineLen, combo) { try { if (typeof BR.comboTier === 'function') {
      var tr = BR.comboTier(state); if (tr && typeof tr.name === 'string') {
        return { level: Math.floor(num(tr.level, 0)), name: tr.name, mult: num(tr.mult, multOf(state, lineLen)) }; }
    }
  } catch (e) { /* fall through */ }
  var score = lineLen + combo * 2; var names = ['Warm-up', 'Baraat', 'Full Baraat', 'DHAMAKA'];
  var level = score >= 32 ? 3 : (score >= 18 ? 2 : (score >= 8 ? 1 : 0));
  return { level: level, name: names[level], mult: multOf(state, lineLen) }; }
function pill(ctx, C, x, y, w, h, fill, stroke) {
  rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.lineWidth = 2.5; ctx.strokeStyle = stroke; ctx.stroke(); } }
function hud(ctx, C, state, save, t, btns, beatPulse, reduced) { var player = state.player || {};
  var lineLen = (state.line && state.line.length) || 0; var mood = clamp(num(player.mood, 100), 0, 100);
  var combo = Math.max(0, Math.floor(num(player.combo, num(player.nearCombo, 0))));
  var tier = tierOf(state, lineLen, combo); var street = streetOf(state);
  rr(ctx, 12, 10, 372, 64, 18); ctx.fillStyle = 'rgba(29,53,87,0.94)'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,243,214,0.75)'; ctx.stroke();
  var pulse = (mood < 28 && !reduced) ? 1 + Math.sin(t * 8) * 0.16 : 1;
  heart(ctx, 38, 38, 12 * pulse, C.pink);
  text(ctx, 'MOOD', 58, 23, C.cream, 900, 13, 'left');
  rr(ctx, 58, 32, 108, 15, 7.5); ctx.fillStyle = 'rgba(255,243,214,0.28)'; ctx.fill();
  if (mood > 0) { rr(ctx, 58, 32, Math.max(15, 108 * mood / 100), 15, 7.5);
    ctx.fillStyle = mood < 28 ? C.pink : (mood < 55 ? SKIN_L : C.marigold); ctx.fill();
    for (var segI = 1; segI < 4; segI++) { ctx.fillStyle = 'rgba(29,53,87,0.5)';
      ctx.fillRect(58 + segI * 27 - 1, 32, 2, 15); } }
  text(ctx, Math.ceil(mood) + '', 58, 60, 'rgba(255,243,214,0.8)', 800, 12, 'left');
  miniPerson(ctx, C, 196, 36, C.teal);
  text(ctx, String(lineLen), 216, 38, C.cream, 900, 30, 'left');
  var mult = multOf(state, lineLen);
  pill(ctx, C, 262, 22, 52, 30, mult >= 4 ? ORANGE : C.marigold, C.cream);
  text(ctx, '×' + mult, 288, 38, C.indigo, 900, 20);
  text(ctx, 'LINE', 216, 60, 'rgba(255,243,214,0.8)', 800, 13, 'left');
  coin(ctx, C, 322, 37, 13);
  text(ctx, String(Math.floor(num(player.coins, 0))), 340, 38, C.cream, 900, 24, 'left', 40);
  text(ctx, 'COINS', 322, 60, 'rgba(255,243,214,0.8)', 800, 13, 'left');
  muteIcon(ctx, C, findBtn(btns, 'mute'), !!(save && save.muted));
  pauseIcon(ctx, C, findBtn(btns, 'pause'));
  var dist = Math.floor(num(player.y, 0) / 50);
  pill(ctx, C, 12, 80, 204, 32, 'rgba(29,53,87,0.9)', C.teal);
  flower(ctx, 30, 96, 7, C.marigold, C.pink);
  text(ctx, dist + 'm • ST ' + street + ' ' +
    STREET_NAMES[(street - 1) % STREET_NAMES.length], 118, 97, C.cream, 900, 15, 'center', 168);
  var nv = num(state.nextVenueY, NaN);
  var remain = isFinite(nv) ? Math.max(0, Math.round((nv - num(player.y, 0)) / 50)) : null;
  pill(ctx, C, 224, 80, 132, 32, 'rgba(29,53,87,0.9)', C.marigold);
  text(ctx, remain == null ? 'VENUE —' : 'VENUE ' + remain + 'm', 290, 97, C.cream, 900, 16);
  var tierCols = ['rgba(29,53,87,0.92)', C.teal, ROSE, ORANGE];
  pill(ctx, C, 364, 80, 164, 32, tierCols[clamp(tier.level, 0, 3)], C.cream);
  text(ctx, tier.name.toUpperCase() + (combo >= 2 ? ' ×' + combo : ''),
    446, 97, C.cream, 900, 15, 'center', 148);
  var comboT = num(player.comboT, 0);
  if (combo >= 1 && comboT > 0) { var win = num(BR.CONFIG && BR.CONFIG.COMBO_WINDOW, 6) || 6;
    rr(ctx, 378, 106, 136, 4, 2); ctx.fillStyle = 'rgba(255,243,214,0.35)'; ctx.fill();
    rr(ctx, 378, 106, Math.max(4, 136 * clamp(comboT / win, 0, 1)), 4, 2);
    ctx.fillStyle = C.marigold; ctx.fill(); }
  var shieldOn = num(player.shieldT, 0) > 0;
  var streak = Math.floor(num(player.onBeatStreak, 0));
  var msg = state.coach ? String(state.coach) : '';
  var showCoach = !!msg && state.mode === 'playing' &&
    ((state.tutorial && state.tutorial.active) || /blast|venue|barricade/i.test(msg));
  if (shieldOn) { pill(ctx, C, 12, 120, 118, 36, 'rgba(14,124,123,0.94)', C.cream);
    shield(ctx, 34, 138, 12, TEAL_B, C.cream);
    text(ctx, 'SHIELD ' + Math.ceil(num(player.shieldT, 0)) + 's', 84, 139, C.cream, 900, 15); }
  if (streak >= 2) { pill(ctx, C, 410, 120, 118, 36, 'rgba(29,53,87,0.92)', C.marigold);
    note(ctx, 432, 146, 8, C.marigold);
    text(ctx, 'BEAT ×' + streak, 478, 139, C.cream, 900, 15); }
  if (showCoach) { var bw = Math.min(shieldOn || streak >= 2 ? 264 : 468,
      measure(ctx, msg, 20) + 56);
    var by = 118 + (reduced ? 0 : Math.sin(t * 4) * 2);
    rr(ctx, W / 2 - bw / 2, by, bw, 44, 22); ctx.fillStyle = C.cream; ctx.fill();
    ctx.lineWidth = 3.5; ctx.strokeStyle = C.marigold; ctx.stroke();
    note(ctx, W / 2 - bw / 2 + 24, by + 28, 8, C.teal);
    text(ctx, msg, W / 2 + 10, by + 23, C.indigo, 900, 20, 'center', bw - 58); } }
function dim(ctx, alpha) { ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H);
  ctx.restore(); }
function panel(ctx, C, x, y, w, h) {
  rr(ctx, x, y, w, h, 30); ctx.fillStyle = C.cream; ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = C.marigold; ctx.stroke();
  for (var fx = x + 26; fx < x + w - 10; fx += 34) { flower(ctx, fx, y + 2, 9, C.marigold, C.pink); }
}
function title(ctx, C, s, x, y, size, fill) { ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = font(900, size); ctx.lineWidth = size / 7; ctx.strokeStyle = C.indigo; ctx.lineJoin = 'round';
  ctx.strokeText(s, x, y); ctx.fillStyle = col(fill); ctx.fillText(s, x, y); }
function missionsList(save) { var missions = []; try {
    if (typeof BR.activeMissions === 'function') missions = BR.activeMissions(save) || []; } catch (e) { missions = []; }
  return missions.slice(0, 3); }
function missionRow(ctx, C, save, m, x, y, w, dark, rowH, forceDone) { if (!m) return; rowH = num(rowH, 30);
  var prog = (save && save.missions) ? num(save.missions[m.id], 0) : 0; var target = Math.max(1, num(m.target, 1));
  var done = (save && save.doneMissions) || []; var isDone = !!forceDone || prog >= target || done.indexOf(m.id) !== -1;
  rr(ctx, x, y, w, rowH, Math.min(12, rowH / 2)); ctx.fillStyle = dark
    ? (isDone ? 'rgba(14,124,123,0.55)' : 'rgba(29,53,87,0.72)')
    : (isDone ? 'rgba(14,124,123,0.16)' : 'rgba(29,53,87,0.07)'); ctx.fill();
  circle(ctx, x + 18, y + rowH / 2, Math.min(10, rowH / 2 - 2), isDone ? C.teal : (dark ? 'rgba(255,243,214,0.35)' : 'rgba(29,53,87,0.22)'));
  if (isDone) { ctx.beginPath(); ctx.moveTo(x + 13, y + rowH / 2); ctx.lineTo(x + 17, y + rowH / 2 + 5); ctx.lineTo(x + 24, y + rowH / 2 - 6);
    ctx.strokeStyle = C.cream; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
  } else { star(ctx, x + 18, y + rowH / 2, 6, C.marigold); }
  text(ctx, String(m.text || m.id || 'Mission'), x + 38, y + rowH / 2 + 1, dark ? C.cream : C.indigo, 800, 16.5, 'left', w - 96);
  text(ctx, Math.min(Math.floor(prog), target) + '/' + target, x + w - 14, y + rowH / 2 + 1,
    isDone ? (dark ? MINT : C.teal) : (dark ? 'rgba(255,243,214,0.8)' : SLATE), 900, 16, 'right'); }
function star(ctx, x, y, r, fill) { ctx.beginPath(); for (var i = 0; i < 10; i++) {
    var a = -Math.PI / 2 + (i / 10) * Math.PI * 2; var rad = i % 2 ? r * 0.45 : r;
    var px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
  ctx.closePath(); ctx.fillStyle = col(fill); ctx.fill(); }
// ---- V3 meta screens (daily/city/stats/trophies/share) ----
// BR.dailyInfo/CITIES/cityUnlocked/achievementProgress/festivalFor may
// be absent (meta/config load order, tests): every read is guarded
// with a sensible fallback so render never crashes.
var cityG = null, festG = null;
// Config always ships in the bundle; this only guards a partial load.
var FALLBACK_CITIES = [{ id: 'mumbai', name: 'Mumbai', unlockBanked: 0,
  signs: ['CHAI', 'VADA PAV', 'LOCAL', 'FILM'], sky: TEAL, accent: MARIGOLD }];
function cities() { var c = BR.CITIES; return (Array.isArray(c) && c.length) ? c : FALLBACK_CITIES; }
function cityEntry(id) { var cs = cities();
  for (var i = 0; i < cs.length; i++) if (cs[i] && cs[i].id === id) return cs[i]; return cs[0]; }
function cityOf(state, save) { return cityEntry((state && state.city) || (save && save.city) || 'mumbai'); }
function accentOf(city, fb) { var a = col(city && city.accent, fb || MARIGOLD);
  return a.toUpperCase() === CHILLI ? ORANGE : a; }
function todayKey() { try { return BR.istDateKey(new Date()); }
  catch (e) { return new Date(Date.now() + 19800000).toISOString().slice(0, 10); } }
var festCache = { k: '', v: null };
function festOf(state, save) { var f = state && state.festival;
  if (f && typeof f === 'object' && f.id) return f;
  var ov = (typeof f === 'string' && f) ? f : ((save && save.festival) || 'auto');
  if (ov === 'off') return null;
  var ck = ov + '|' + todayKey(); // festivalFor once per day/override, not per frame
  if (festCache.k === ck) return festCache.v;
  festCache = { k: ck, v: festResolve(ov) }; return festCache.v; }
function festResolve(ov) {
  try { return BR.festivalFor(todayKey(), ov) || null; } catch (e) { return null; } }
var dailyCache = { k: '', v: null };
function dailyInfoOf(save) { var d0 = (save && save.daily) || {};
  // Menu/daily screens redraw at 60fps; dailyInfo only changes on a
  // new second (countdown) or a daily-state change.
  var ck = Math.floor(Date.now() / 1000) + '|' + d0.lastDate + '|' + d0.streak +
    '|' + d0.plays + '|' + d0.missionDate + '|' + (d0.best ? d0.best.banked : '');
  if (dailyCache.k === ck) return dailyCache.v;
  var info = dailyInfoFresh(save); dailyCache = { k: ck, v: info }; return info; }
function dailyInfoFresh(save) { // meta ships in the bundle; guard only vs throws
  try { var i = BR.dailyInfo(save, new Date());
    return { dateKey: i.dateKey, streak: i.streak, freezeAvailable: i.freezeAvailable,
      best: i.best, playedToday: i.playedToday, mission: i.mission, nextInMs: i.nextInMs };
  } catch (e) { var d = (save && save.daily) || {};
    return { dateKey: todayKey(), streak: num(d.streak, 0), freezeAvailable: true,
      best: d.best || null, playedToday: d.lastDate === todayKey(),
      mission: null, nextInMs: NaN }; } }
function fmtCountdown(ms) { if (!isFinite(ms) || ms < 0) return 'tomorrow';
  var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return h > 0 ? h + 'h ' + m + 'm' : (m > 0 ? m + 'm ' + ss + 's' : ss + 's'); }
function prettyDate(key) { var p = String(key || '').split('-'); if (p.length !== 3) return String(key || '');
  var mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()];
  return dow + ' ' + (+p[2]) + ' ' + (mon[+p[1] - 1] || '') + ' ' + p[0]; }
function cityUnlockedOf(save, city) {
  try { return !!BR.cityUnlocked(save, city.id); }
  catch (e) { return num(save && save.stats && save.stats.totalBanked, 0) >= num(city.unlockBanked, 0); } }
var achCache = { k: '', v: null };
function achList(save) { var un = (save && save.achievements &&
    save.achievements.unlocked) || {};
  var ck = Math.floor(Date.now() / 500) + '|' + Object.keys(un).length;
  if (achCache.k === ck && achCache.v) return achCache.v;
  var list = achListFresh(save); achCache = { k: ck, v: list }; return list; }
function achListFresh(save) { // save.achievementProgress is the contract shape
  try { return BR.achievementProgress(save).map(function (a) {
    return { id: a.id, name: a.name, desc: a.desc, target: a.target,
      cur: a.progress, reward: a.reward, unlocked: a.unlocked }; });
  } catch (e) { return []; } }
function tick(ctx, x, y, s, fill) { ctx.beginPath(); ctx.moveTo(x - s, y);
  ctx.lineTo(x - s * 0.3, y + s * 0.7); ctx.lineTo(x + s, y - s * 0.8);
  ctx.strokeStyle = col(fill); ctx.lineWidth = Math.max(2.5, s * 0.45);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); }
function lockIcon(ctx, x, y, s, fill) { rr(ctx, x - s * 0.75, y - s * 0.1, s * 1.5, s * 1.15, s * 0.3);
  ctx.fillStyle = col(fill, SLATE); ctx.fill(); ctx.beginPath(); ctx.arc(x, y - s * 0.1, s * 0.52, Math.PI, 0);
  ctx.strokeStyle = col(fill, SLATE); ctx.lineWidth = s * 0.32; ctx.stroke(); circle(ctx, x, y + s * 0.42, s * 0.2, CREAM); }
function trophyIcon(ctx, C, x, y, s) { ctx.beginPath(); ctx.moveTo(x - s * 0.7, y - s * 0.9);
  ctx.lineTo(x + s * 0.7, y - s * 0.9); ctx.quadraticCurveTo(x + s * 0.65, y + s * 0.1, x, y + s * 0.25);
  ctx.quadraticCurveTo(x - s * 0.65, y + s * 0.1, x - s * 0.7, y - s * 0.9); ctx.closePath();
  ctx.fillStyle = C.marigold; ctx.fill(); ctx.strokeStyle = C.marigold; ctx.lineWidth = s * 0.22;
  ctx.beginPath(); ctx.arc(x - s * 0.85, y - s * 0.55, s * 0.32, Math.PI * 0.5, Math.PI * 1.6); ctx.stroke();
  ctx.beginPath(); ctx.arc(x + s * 0.85, y - s * 0.55, s * 0.32, -Math.PI * 0.6, Math.PI * 0.5); ctx.stroke();
  line(ctx, x, y + s * 0.25, x, y + s * 0.65, C.marigold, s * 0.3);
  rr(ctx, x - s * 0.55, y + s * 0.65, s * 1.1, s * 0.28, 3); ctx.fillStyle = C.marigold; ctx.fill();
  star(ctx, x, y - s * 0.45, s * 0.34, C.indigo); }
function chartIcon(ctx, C, x, y, s) { [0.5, 0.95, 0.7].forEach(function (h, i) {
    rr(ctx, x - s * 0.85 + i * s * 0.62, y + s * 0.8 - s * 1.6 * h, s * 0.44, s * 1.6 * h, 3);
    ctx.fillStyle = [C.teal, C.marigold, C.pink][i]; ctx.fill(); });
  line(ctx, x - s, y + s * 0.85, x + s, y + s * 0.85, C.cream, 3); }
function signIcon(ctx, C, x, y, s) { line(ctx, x, y - s, x, y + s, C.cream, s * 0.28);
  rr(ctx, x - s * 0.1, y - s, s * 1.15, s * 0.62, 4); ctx.fillStyle = C.marigold; ctx.fill();
  rr(ctx, x - s * 1.05, y - s * 0.25, s, s * 0.58, 4); ctx.fillStyle = C.teal; ctx.fill();
  circle(ctx, x, y + s * 0.95, s * 0.22, C.marigold); }
function diyaIcon(ctx, C, x, y, s, t, reduced) { ctx.save();
  ctx.globalAlpha = reduced ? 0.5 : 0.4 + 0.2 * Math.sin(t * 5 + x); circle(ctx, x, y - s * 0.7, s * 1.15, GLOW);
  ctx.restore(); flame(ctx, x, y - s * 0.15, s * 0.62, t, x); ctx.beginPath();
  ctx.moveTo(x - s, y); ctx.quadraticCurveTo(x, y + s * 0.95, x + s, y);
  ctx.quadraticCurveTo(x, y + s * 0.4, x - s, y); ctx.closePath(); ctx.fillStyle = SKIN_D; ctx.fill();
  ellipse(ctx, x, y, s, s * 0.28, AMBER); }
function shareIcon(ctx, C, x, y, s) { line(ctx, x - s * 0.55, y + s * 0.1, x + s * 0.5, y - s * 0.65, C.cream, 3.5);
  line(ctx, x - s * 0.55, y + s * 0.1, x + s * 0.5, y + s * 0.75, C.cream, 3.5);
  circle(ctx, x - s * 0.62, y + s * 0.1, s * 0.34, C.marigold);
  circle(ctx, x + s * 0.58, y - s * 0.72, s * 0.34, C.teal);
  circle(ctx, x + s * 0.58, y + s * 0.82, s * 0.34, C.pink); }
function progBar(ctx, C, x, y, w, h, frac, fill) { rr(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = 'rgba(29,53,87,0.14)'; ctx.fill();
  if (frac > 0) { rr(ctx, x, y, Math.max(h, Math.min(w, w * clamp(frac, 0, 1))), h, h / 2);
    ctx.fillStyle = col(fill, C.teal); ctx.fill(); } }
function screenHead(ctx, C, titleTxt, sub, btns) { dim(ctx, 0.66); panel(ctx, C, 24, 24, 492, 912);
  button(ctx, C, findBtn(btns, 'screenBack'), 'smallTeal', null, uiNow);
  text(ctx, titleTxt, W / 2 + 24, 66, C.indigo, 900, 38, 'center', 320);
  if (sub) text(ctx, sub, W / 2, 108, SLATE, 800, 17, 'center', 440); }
function card(ctx, x, y, w, h, fill, stroke) { rr(ctx, x, y, w, h, 20); ctx.fillStyle = col(fill, WHITE); ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = col(stroke, 'rgba(29,53,87,0.16)'); ctx.stroke(); }
function dailyScr(ctx, C, state, save, t, btns, reduced) { var info = dailyInfoOf(save);
  screenHead(ctx, C, 'DAILY STREET', prettyDate(info.dateKey) + '  •  one seeded street for everyone', btns);
  card(ctx, 54, 140, 432, 124); flame(ctx, 118, 228, 27, t, 3);
  text(ctx, String(info.streak), 168, 188, C.indigo, 900, 52, 'left');
  text(ctx, 'DAY STREAK', 170, 228, SLATE, 900, 16, 'left');
  shield(ctx, 348, 182, 17, info.freezeAvailable ? C.teal : MAUVE, C.cream);
  text(ctx, info.freezeAvailable ? 'Freeze ready' : 'Freeze used', 376, 184, C.indigo, 800, 17, 'left', 104);
  text(ctx, 'one missed day forgiven', 376, 208, SLATE, 700, 13.5, 'left', 104);
  if (info.playedToday) { circle(ctx, 348, 240, 13, C.teal); tick(ctx, 348, 240, 7, C.cream);
    text(ctx, 'Played today', 376, 241, C.teal, 900, 17, 'left', 104); }
  else text(ctx, 'Not played yet today', 348, 241, SLATE, 800, 16, 'left', 132);
  card(ctx, 54, 280, 432, 118, 'rgba(14,124,123,0.10)', C.teal);
  star(ctx, 92, 316, 13, C.marigold);
  text(ctx, "TODAY'S MISSION", 118, 317, C.teal, 900, 17, 'left');
  if (info.mission) { text(ctx, String(info.mission.text || info.mission.id || ''), W / 2, 352, C.indigo, 800, 21, 'center', 392);
    text(ctx, 'Target: ' + Math.floor(num(info.mission.target, 0)) +
      (num(info.mission.bonus, 0) > 0 ? '  \u2022  +' + Math.floor(info.mission.bonus) + ' bonus coins'
        : '  \u2022  bonus coins on completion'),
      W / 2, 382, SLATE, 700, 15, 'center', 392); }
  else text(ctx, 'Finish the daily run to keep the streak alive.', W / 2, 356, C.indigo, 800, 19, 'center', 392);
  card(ctx, 54, 414, 432, 110);
  text(ctx, 'DAILY BEST', 84, 444, SLATE, 900, 16, 'left');
  if (info.best) { text(ctx, Math.floor(num(info.best.banked, 0)) + ' banked', 84, 486, C.teal, 900, 34, 'left', 210);
    text(ctx, Math.floor(num(info.best.distance, 0)) + 'm  •  ' + Math.floor(num(info.best.coins, 0)) + ' coins',
      456, 486, C.indigo, 800, 19, 'right', 190); }
  else text(ctx, 'No daily run yet — set the bar!', W / 2, 482, C.indigo, 800, 20, 'center', 392);
  pill(ctx, C, 54, 544, 432, 62, C.indigo, C.marigold);
  circle(ctx, 100, 575, 17, C.cream); line(ctx, 100, 575, 100, 564, C.indigo, 3.5);
  line(ctx, 100, 575, 108, 580, C.indigo, 3.5);
  text(ctx, 'Next daily in ' + fmtCountdown(info.nextInMs), 132, 576, C.cream, 900, 22, 'left', 330);
  text(ctx, 'Replay today to beat your best — the streak counts once a day.',
    W / 2, 646, SLATE, 700, 16.5, 'center', 420);
  var kinds = ['aunty', 'kid', 'vip', 'uncle'];
  kinds.forEach(function (k, i) { person(ctx, C, 150 + i * 80, 724, 0.72 * KIND_DEF[k],
    palette()[(i * 2 + 1) % palette().length], i * 1.9 + 1, t, { phase: i * 0.8, kind: k, reduced: reduced }); });
  var pb = findBtn(btns, 'dailyPlay');
  button(ctx, C, pb && { id: pb.id, x: pb.x, y: pb.y, w: pb.w, h: pb.h,
    label: info.playedToday ? 'PLAY AGAIN TODAY' : 'PLAY DAILY' }, 'primary', null, t); }
function cityScr(ctx, C, state, save, t, btns, reduced) {
  screenHead(ctx, C, 'CITY', 'Bank dancers to unlock new streets', btns);
  var equipped = cityOf(state, save).id;
  var totalBanked = Math.floor(num(save && save.stats && save.stats.totalBanked, 0));
  cities().slice(0, 5).forEach(function (city, i) { var b = findBtn(btns, 'city_' + city.id);
    if (!b) return; var unlocked = cityUnlockedOf(save, city); var isEq = equipped === city.id;
    var accent = accentOf(city, C.marigold);
    ctx.save(); var ps = pressScale(b, uiNow);
    if (ps < 1) { ctx.translate(b.x + b.w / 2, b.y + b.h / 2); ctx.scale(ps, ps);
      ctx.translate(-b.x - b.w / 2, -b.y - b.h / 2); }
    card(ctx, b.x, b.y, b.w, b.h, isEq ? 'rgba(255,182,39,0.20)' : WHITE, isEq ? C.marigold : 'rgba(29,53,87,0.16)');
    ctx.save(); rr(ctx, b.x, b.y, b.w, b.h, 20); ctx.clip();
    ctx.fillStyle = accent; ctx.fillRect(b.x, b.y, 14, b.h);
    ctx.globalAlpha = 0.14; ctx.fillStyle = col(city.sky, accent); ctx.fillRect(b.x + 14, b.y, 150, b.h);
    ctx.restore();
    var signs = (Array.isArray(city.signs) && city.signs.length) ? city.signs : SHOP_SIGNS;
    [0, 1].forEach(function (j) { ctx.save(); ctx.translate(b.x + 96, b.y + 34 + j * 52);
      ctx.rotate(j ? 0.03 : -0.03); rr(ctx, -62, -19, 124, 38, 9);
      ctx.fillStyle = j ? C.teal : accent; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = C.cream; ctx.stroke();
      text(ctx, String(signs[j % signs.length]), 0, 1, C.cream, 900, 19, 'center', 108); ctx.restore(); });
    text(ctx, String(city.name || city.id), b.x + 186, b.y + 36, C.indigo, 900, 30, 'left', 170);
    if (isEq) { pill(ctx, C, b.x + b.w - 128, b.y + 18, 110, 36, C.teal, C.cream);
      tick(ctx, b.x + b.w - 104, b.y + 36, 8, C.cream);
      text(ctx, 'EQUIPPED', b.x + b.w - 48, b.y + 37, C.cream, 900, 16, 'center', 84); }
    else if (unlocked) { pill(ctx, C, b.x + b.w - 128, b.y + 18, 110, 36, C.marigold, C.cream);
      text(ctx, 'EQUIP', b.x + b.w - 73, b.y + 37, C.indigo, 900, 18); }
    else { lockIcon(ctx, b.x + b.w - 108, b.y + 36, 15, SLATE);
      text(ctx, 'LOCKED', b.x + b.w - 58, b.y + 37, SLATE, 900, 17, 'center', 80); }
    if (unlocked) text(ctx, isEq ? 'Your street, your signs.' : 'Tap to make it your street.',
        b.x + 186, b.y + 76, SLATE, 700, 16.5, 'left', 248);
    else { var need = Math.max(1, num(city.unlockBanked, 0));
      progBar(ctx, C, b.x + 186, b.y + 66, 248, 14, totalBanked / need, accent);
      text(ctx, totalBanked + ' / ' + need + ' banked to unlock', b.x + 186, b.y + 98, SLATE, 800, 15.5, 'left', 248); }
    ctx.restore(); });
  miniBtn(ctx, C, findBtn(btns, 'festivalCycle'),
    function (x, y) { diyaIcon(ctx, C, x, y + 4, 11, t, reduced); },
    'FESTIVAL: ' + String((save && save.festival) || 'auto').toUpperCase(), t);
  pill(ctx, C, 140, 856, 260, 44, C.indigo, C.marigold);
  star(ctx, 176, 878, 10, C.marigold);
  text(ctx, totalBanked + ' dancers banked all-time', W / 2 + 14, 879, C.cream, 900, 17, 'center', 210); }
function fmtPlaytime(sec) { sec = Math.max(0, Math.floor(num(sec, 0)));
  var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h > 0 ? h + 'h ' + m + 'm' : (m > 0 ? m + 'm' : sec + 's'); }
function statsScr(ctx, C, state, save, t, btns) {
  // Home declutter landing spot: last run + active missions live here,
  // trophies one tap deeper (back from trophies returns here).
  screenHead(ctx, C, 'STATS', 'Every baraat you have led', btns);
  var st = (save && save.stats) || {}; var best = (save && save.best) || {};
  var last = state.lastRun || (save && save.lastRun) || null;
  card(ctx, 54, 136, 432, 62, 'rgba(255,182,39,0.16)', C.marigold);
  text(ctx, 'LAST RUN', 78, 156, SLATE, 900, 14, 'left');
  if (last) text(ctx, Math.floor(num(last.distance, 0)) + 'm  \u2022  ' +
      Math.floor(num(last.banked, 0)) + ' banked  \u2022  +' +
      Math.floor(num(last.coins, 0)) + ' coins', 78, 182, C.indigo, 900, 20, 'left', 384);
  else text(ctx, 'No runs yet — hit PLAY!', 78, 182, C.indigo, 800, 19, 'left', 384);
  card(ctx, 54, 210, 432, 126);
  text(ctx, 'MISSIONS', 78, 232, C.indigo, 900, 16, 'left');
  var missions = missionsList(save);
  if (!missions.length) text(ctx, 'Fresh missions on your first run!', W / 2, 282, SLATE, 700, 18);
  missions.forEach(function (m, i) { missionRow(ctx, C, save, m, 70, 246 + i * 30, 400, false, 26); });
  var cells = [['RUNS', String(Math.floor(num(save && save.runs, 0))), C.teal],
    ['BANKED', String(Math.floor(num(st.totalBanked, 0))), C.teal],
    ['BEST LINE', String(Math.floor(num(st.bestLine, num(best.line, 0)))), C.indigo],
    ['BEST', Math.floor(num(best.distance, 0)) + 'm', C.indigo],
    ['COINS', String(Math.floor(num(save && save.coins, 0))), C.indigo],
    ['PLAYTIME', fmtPlaytime(st.playtimeSec), C.indigo]];
  cells.forEach(function (c, i) { var x = 54 + (i % 3) * 148, y = 348 + Math.floor(i / 3) * 84;
    card(ctx, x, y, 136, 72);
    text(ctx, c[0], x + 68, y + 20, SLATE, 900, 13.5, 'center', 124);
    text(ctx, c[1], x + 68, y + 48, c[2], 900, 28, 'center', 124); });
  text(ctx, 'TOP RUNS', 54, 536, C.indigo, 900, 19, 'left');
  var hist = Array.isArray(save && save.history) ? save.history.slice(0, 5) : [];
  if (!hist.length) text(ctx, 'Your best five runs will live here.', W / 2, 600, SLATE, 700, 18, 'center', 420);
  hist.forEach(function (h, i) { h = h || {}; var y = 552 + i * 58;
    card(ctx, 54, y, 432, 50, i === 0 ? 'rgba(255,182,39,0.18)' : WHITE,
      i === 0 ? C.marigold : 'rgba(29,53,87,0.16)');
    circle(ctx, 88, y + 25, 16, i === 0 ? C.marigold : C.indigo);
    text(ctx, String(i + 1), 88, y + 26, i === 0 ? C.indigo : C.cream, 900, 18);
    text(ctx, Math.floor(num(h.banked, 0)) + ' banked  \u2022  ' + Math.floor(num(h.distance, 0)) + 'm',
      118, y + 18, C.indigo, 900, 18, 'left', 240);
    var meta = [prettyDate(h.dateKey), h.city ? String(cityEntry(h.city).name || h.city) : '',
      h.tier ? String(h.tier) : '', h.daily ? 'Daily' : ''].filter(Boolean).join('  \u2022  ');
    text(ctx, meta, 118, y + 38, SLATE, 700, 13.5, 'left', 240);
    coin(ctx, C, 404, y + 25, 12);
    text(ctx, String(Math.floor(num(h.coins, 0))), 424, y + 26, C.indigo, 900, 18, 'left', 56); });
  var tb = findBtn(btns, 'achievements');
  if (tb) { button(ctx, C, { id: tb.id, x: tb.x, y: tb.y, w: tb.w, h: tb.h, label: '' },
      'secondary', null, t);
    trophyIcon(ctx, C, tb.x + tb.w / 2 - 66, tb.y + tb.h / 2, 15);
    text(ctx, 'TROPHIES', tb.x + tb.w / 2 + 14, tb.y + tb.h / 2 + 1, C.cream, 900, 19); }
}
function achScr(ctx, C, state, save, t, btns) { var list = achList(save);
  var done = list.filter(function (a) { return a.unlocked; }).length;
  screenHead(ctx, C, 'TROPHIES', list.length ? done + ' of ' + list.length + ' unlocked' : 'Achievements', btns);
  if (!list.length) { trophyIcon(ctx, C, W / 2, 380, 54);
    text(ctx, 'Trophies arrive with your first runs.', W / 2, 480, SLATE, 700, 19, 'center', 420); return; }
  var n = list.length, gap = 7, top = 136, avail = 904 - top;
  var rowH = Math.min(64, Math.floor((avail - (n - 1) * gap) / n));
  list.forEach(function (a, i) { var y = top + i * (rowH + gap);
    card(ctx, 54, y, 432, rowH, a.unlocked ? 'rgba(14,124,123,0.12)' : WHITE,
      a.unlocked ? C.teal : 'rgba(29,53,87,0.16)');
    if (a.unlocked) trophyIcon(ctx, C, 92, y + rowH / 2, Math.min(19, rowH * 0.34));
    else lockIcon(ctx, 92, y + rowH / 2 - 4, Math.min(15, rowH * 0.28), MAUVE);
    text(ctx, String(a.name), 128, y + rowH * 0.3, C.indigo, 900, 18, 'left', 252);
    if (a.desc && rowH >= 48) text(ctx, String(a.desc), 128, y + rowH * 0.58, SLATE, 700, 14, 'left', 252);
    progBar(ctx, C, 128, y + rowH - 15, 252, 9, a.target ? a.cur / a.target : 0, a.unlocked ? C.teal : C.marigold);
    text(ctx, Math.floor(a.cur) + '/' + Math.floor(a.target), 392, y + rowH * 0.3, SLATE, 900, 15, 'left', 84);
    if (a.reward > 0) { coin(ctx, C, 400, y + rowH * 0.66, 10);
      text(ctx, '+' + a.reward, 416, y + rowH * 0.67, SKIN_D, 900, 15, 'left', 62); }
    if (a.unlocked) { circle(ctx, 462, y + 16, 11, C.teal); tick(ctx, 462, y + 16, 6, C.cream); } }); }
function shareScr(ctx, C, state, save, t, btns, reduced, look) {
  screenHead(ctx, C, 'SHARE', 'Show off this baraat', btns);
  var last = state.lastRun || (save && save.lastRun) || {};
  var banked = Math.floor(num(last.banked, 0));
  var dist = Math.floor(num(last.distance, 0));
  var coins = Math.floor(num(last.coins, 0));
  card(ctx, 110, 146, 320, 424, C.indigo, C.marigold);
  for (var i = 0; i < 7; i++) flower(ctx, 150 + i * 40, 182, 10, i % 2 ? C.marigold : C.cream, C.pink);
  text(ctx, 'BARAAT RUN', W / 2, 228, C.cream, 900, 36);
  text(ctx, cityEntry(last.city || (save && save.city)).name +
    (last.daily ? '  •  Daily ' + prettyDate(last.dateKey || todayKey()) : ''),
    W / 2, 264, C.marigold, 800, 17, 'center', 280);
  hero(ctx, C, W / 2, 356, t, state.player || {}, 'ready', 0.5, reduced,
    { character: look && look.character, dhol: look && look.dhol, outfit: look && look.outfit,
      theme: look && look.theme, scale: 0.62, noFx: true });
  text(ctx, banked + ' banked', W / 2, 446, C.cream, 900, 38);
  text(ctx, dist + 'm  •  +' + coins + ' coins', W / 2, 492, 'rgba(255,243,214,0.85)', 800, 20);
  text(ctx, 'Lead the dhol. Grow the line.', W / 2, 532, C.marigold, 800, 16.5, 'center', 280);
  button(ctx, C, findBtn(btns, 'shareSave'), 'primary', null, t);
  button(ctx, C, findBtn(btns, 'shareCopy'), 'secondary', null, t);
  text(ctx, 'Save the card as an image, or copy a line to paste anywhere.',
    W / 2, 806, SLATE, 700, 16, 'center', 420); }
function metaScr(ctx, C, state, save, t, btns, reduced, look) {
  if (state.screen === 'daily') dailyScr(ctx, C, state, save, t, btns, reduced);
  else if (state.screen === 'city') cityScr(ctx, C, state, save, t, btns, reduced);
  else if (state.screen === 'stats') statsScr(ctx, C, state, save, t, btns);
  else if (state.screen === 'achievements') achScr(ctx, C, state, save, t, btns);
  else if (state.screen === 'share') shareScr(ctx, C, state, save, t, btns, reduced, look); }
function drawToasts(ctx, C, state, t, reduced) { var q = Array.isArray(state.toasts) ? state.toasts : [];
  if (!q.length) return;
  q.slice(0, 3).forEach(function (to, i) { if (!to) return; var raw = num(to.t, 0);
    var age = raw > 6 ? clamp(t - raw, 0, 6) : Math.max(0, raw);
    var inn = reduced ? 1 : easeOut(age / 0.35);
    var out = age > 3.4 ? clamp(1 - (age - 3.4) / 0.5, 0, 1) : 1;
    var x = W / 2 - 210, y = (state.mode === 'playing' ? 168 : 16) + i * 78 - (1 - inn) * 72;
    ctx.save(); ctx.globalAlpha = Math.min(inn, out);
    rr(ctx, x, y + 5, 420, 68, 18); ctx.fillStyle = 'rgba(11,21,38,0.4)'; ctx.fill();
    rr(ctx, x, y, 420, 68, 18); ctx.fillStyle = C.indigo; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = C.marigold; ctx.stroke();
    trophyIcon(ctx, C, x + 40, y + 34, 17);
    text(ctx, String(to.title || 'Achievement unlocked'), x + 74, y + 25, C.cream, 900, 19, 'left', 330);
    if (to.desc) text(ctx, String(to.desc), x + 74, y + 49, 'rgba(255,243,214,0.82)', 700, 15, 'left', 330);
    ctx.restore(); }); }
function festivalOverlay(ctx, C, fest, t, scroll, reduced) { if (!fest) return; var id = fest.id, i;
  if (id === 'diwali') { ctx.save(); ctx.globalAlpha = 0.15; ctx.fillStyle = ORANGE;
    ctx.fillRect(0, 0, W, H); ctx.restore();
    for (i = 0; i < 9; i++) { var y = 70 + i * 104 + ((scroll * 0.5) % 104); if (y > H + 30) y -= H + 60;
      diyaIcon(ctx, C, 26, y, 13, t + i, reduced);
      diyaIcon(ctx, C, W - 26, y + 52 > H ? y + 52 - H : y + 52, 13, t + i * 2, reduced); }
    if (!reduced) { ctx.save(); for (i = 0; i < 26; i++) { var sx = hash(i * 7.1) * W;
        var sy = (hash(i * 3.7) * H + t * (18 + hash(i) * 26)) % (H + 20) - 10;
        ctx.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(t * 2.4 + i));
        circle(ctx, sx, sy, 2.2, i % 3 ? GLOW : C.marigold); } ctx.restore(); } }
  else if (id === 'holi') { var cols = [C.pink, C.teal, C.marigold, PURPLE, SKY];
    for (i = 0; i < 12; i++) { var side = i % 2;
      var px = side ? W - 14 - hash(i * 3) * 30 : 14 + hash(i * 3) * 30;
      var py = (hash(i * 9.3) * H + (reduced ? 0 : t * 22)) % (H + 80) - 40;
      ctx.save(); ctx.globalAlpha = 0.3; circle(ctx, px, py, 26 + hash(i) * 22, cols[i % 5]);
      ctx.globalAlpha = 0.2; circle(ctx, px + (side ? -24 : 24), py + 18, 17, cols[(i + 2) % 5]); ctx.restore(); }
    ctx.beginPath(); ctx.moveTo(0, 6); ctx.quadraticCurveTo(W / 2, 64, W, 6);
    ctx.strokeStyle = 'rgba(20,28,48,0.5)'; ctx.lineWidth = 2.5; ctx.stroke();
    for (i = 0; i < 13; i++) { var u = (i + 0.5) / 13, v = 1 - u;
      var bx = 2 * v * u * (W / 2) + u * u * W, by = v * v * 6 + 2 * v * u * 64 + u * u * 6;
      ctx.beginPath(); ctx.moveTo(bx - 13, by); ctx.lineTo(bx + 13, by); ctx.lineTo(bx, by + 28);
      ctx.closePath(); ctx.fillStyle = cols[i % 5]; ctx.fill(); } }
  else if (id === 'monsoon') { ctx.save(); ctx.globalAlpha = reduced ? 0.2 : 0.26;
    ctx.fillStyle = TEAL; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 0.5;
    for (i = 0; i < 8; i++) { var qx = 120 + hash(i * 7.3) * 300;
      var qy = ((hash(i * 3.1) * H + scroll) % H + H) % H;
      ellipse(ctx, qx, qy, 46, 10, PALE_SKY); ellipse(ctx, qx - 12, qy - 2, 18, 4, CREAM); }
    if (!reduced) { ctx.globalAlpha = 0.45; ctx.strokeStyle = PALE_SKY; ctx.lineWidth = 2;
      ctx.lineCap = 'round'; ctx.beginPath();
      for (i = 0; i < 52; i++) { var rx = hash(i * 13.7) * W;
        var ry = ((hash(i * 5.9) * H + t * 680) % (H + 40)) - 20;
        ctx.moveTo(rx, ry); ctx.lineTo(rx - 6, ry + 19); } ctx.stroke(); }
    ctx.restore(); } }
// Home secondary row: icon over label over one quiet sub-line.
function homeBtn(ctx, C, b, style, icon, label, sub, t) { if (!b) return;
  button(ctx, C, { id: b.id, x: b.x, y: b.y, w: b.w, h: b.h, label: '' }, style, null, t);
  icon(b.x + b.w / 2, b.y + 21);
  text(ctx, label, b.x + b.w / 2, b.y + 44, style === 'smallPrimary' ? C.indigo : C.cream, 900, 17, 'center', b.w - 16);
  if (sub) text(ctx, sub, b.x + b.w / 2, b.y + 59, style === 'smallPrimary'
    ? 'rgba(29,53,87,0.72)' : 'rgba(255,243,214,0.72)', 700, 12.5, 'center', b.w - 16); }
// Home quiet icon row: ghost button, drawn icon + tiny label.
function quietBtn(ctx, C, b, icon, label, t) { if (!b) return;
  button(ctx, C, { id: b.id, x: b.x, y: b.y, w: b.w, h: b.h, label: '' }, 'ghost', null, t);
  icon(b.x + b.w / 2, b.y + 25);
  text(ctx, label, b.x + b.w / 2, b.y + 52, 'rgba(255,243,214,0.92)', 800, 13.5, 'center', b.w - 10); }
function speakerIcon(ctx, C, x, y, muted) { ctx.beginPath();
  ctx.moveTo(x - 13, y - 5); ctx.lineTo(x - 6, y - 5); ctx.lineTo(x + 3, y - 13);
  ctx.lineTo(x + 3, y + 13); ctx.lineTo(x - 6, y + 5); ctx.lineTo(x - 13, y + 5);
  ctx.closePath(); ctx.fillStyle = C.cream; ctx.fill();
  if (muted) { line(ctx, x + 8, y - 8, x + 17, y + 8, C.marigold, 4);
    line(ctx, x + 17, y - 8, x + 8, y + 8, C.marigold, 4); }
  else { ctx.beginPath(); ctx.arc(x + 6, y, 9, -0.9, 0.9);
    ctx.strokeStyle = C.marigold; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.stroke(); } }
function miniBtn(ctx, C, b, icon, label, t) { if (!b) return;
  button(ctx, C, { id: b.id, x: b.x, y: b.y, w: b.w, h: b.h, label: '' }, 'secondary', null, t);
  icon(b.x + 25, b.y + b.h / 2);
  text(ctx, label, b.x + 46, b.y + b.h / 2 + 1, C.cream, 900, 16, 'left', b.w - 54); }
function shareEntryBtn(ctx, C, b, t) { if (!b) return;
  button(ctx, C, { id: b.id, x: b.x, y: b.y, w: b.w, h: b.h, label: '' }, 'secondary', null, t);
  shareIcon(ctx, C, b.x + 30, b.y + b.h / 2, 13);
  text(ctx, 'SHARE', b.x + 52, b.y + b.h / 2 + 1, C.cream, 900, 19, 'left', b.w - 58); }
function readyScr(ctx, C, state, save, t, btns, pal, beatPulse, reduced, look) {
  // Clean home (Phase 5): chips, title, hero scene, PLAY, difficulty
  // pill, Daily/Shop/Cities, quiet icon row. Missions + last run live
  // on Stats; festival is one slim banner, only while active.
  ctx.save(); ctx.globalAlpha = 0.38; ctx.fillStyle = C.indigo; ctx.fillRect(0, 0, W, 238);
  ctx.globalAlpha = 0.16; ctx.fillRect(0, 238, W, 44); ctx.restore();
  var best = (save && save.best) || {};
  pill(ctx, C, 36, 24, 132, 38, 'rgba(29,53,87,0.62)', 'rgba(255,243,214,0.45)');
  coin(ctx, C, 58, 43, 11);
  text(ctx, String(Math.floor(num(save && save.coins, 0))), 76, 44, C.cream, 900, 17, 'left', 84);
  pill(ctx, C, 372, 24, 132, 38, 'rgba(29,53,87,0.62)', 'rgba(255,243,214,0.45)');
  star(ctx, 394, 43, 9, C.marigold);
  text(ctx, 'BEST ' + Math.floor(num(best.distance, 0)) + 'm', 410, 44, C.cream, 900, 15, 'left', 88);
  for (var i = 0; i < 5; i++) flower(ctx, 216 + i * 27, 34 + Math.sin(i / 4 * Math.PI) * 7, 7,
    i % 2 ? C.marigold : C.cream, C.pink);
  title(ctx, C, 'BARAAT', W / 2, 108, 72, C.cream);
  title(ctx, C, 'RUN', W / 2, 174, 72, C.marigold);
  text(ctx, 'Lead the dhol. Grow the line.', W / 2, 220, 'rgba(255,243,214,0.92)', 800, 18);
  if (festG) { pill(ctx, C, 110, 240, 320, 34, 'rgba(29,53,87,0.88)', C.marigold);
    if (festG.id === 'diwali') diyaIcon(ctx, C, 140, 259, 10, t, reduced);
    else if (festG.id === 'holi') [C.pink, C.teal, C.marigold].forEach(function (cc, ci) {
      circle(ctx, 130 + ci * 15, 257, 6.5, cc); });
    else { line(ctx, 134, 248, 128, 266, PALE_SKY, 3.5); line(ctx, 148, 248, 142, 266, PALE_SKY, 3.5); }
    text(ctx, String(festG.name || ''), W / 2 + 14, 258, C.cream, 900, 17, 'center', 260); }
  var kinds = ['aunty', 'kid', 'vip', 'uncle', 'normal', 'normal'];
  var arc = [[-152, -46], [152, -46], [-168, 22], [168, 22], [-104, 46], [104, 46]];
  for (var k = arc.length - 1; k >= 0; k--) person(ctx, C, W / 2 + arc[k][0], 398 + arc[k][1],
    0.82 * KIND_DEF[kinds[k]], outfitColor(look, pal[k % pal.length], k * 2.3 + 1), k * 2.3 + 1, t,
    { phase: k * 0.85, kind: kinds[k], reduced: reduced });
  var heroLook = { character: look.character, dhol: look.dhol, outfit: look.outfit,
    theme: look.theme, scale: 1.12 };
  hero(ctx, C, W / 2, 404, t, state.player || {}, 'ready', beatPulse, reduced, heroLook);
  button(ctx, C, findBtn(btns, 'start'), 'primary', null, t);
  difficultyPill(ctx, C, state, save, btns, t);
  var info = dailyInfoOf(save);
  homeBtn(ctx, C, findBtn(btns, 'daily'), 'smallPrimary',
    function (x, y) { flame(ctx, x, y + 9, 12, t, 3); }, 'DAILY',
    info.streak > 0 ? info.streak + '-day streak' : 'Start your streak', t);
  var db = findBtn(btns, 'daily');
  if (db && info.playedToday) { circle(ctx, db.x + db.w - 18, db.y + 18, 11, C.teal);
    tick(ctx, db.x + db.w - 18, db.y + 18, 6, C.cream); }
  homeBtn(ctx, C, findBtn(btns, 'shop'), 'secondary',
    function (x, y) { coin(ctx, C, x, y, 13); }, 'SHOP', 'Baraat Bazaar', t);
  homeBtn(ctx, C, findBtn(btns, 'city'), 'secondary',
    function (x, y) { signIcon(ctx, C, x, y, 14); }, 'CITIES',
    String(cityOf(state, save).name || ''), t);
  quietBtn(ctx, C, findBtn(btns, 'howto'), function (x, y) {
    ctx.beginPath(); ctx.arc(x, y, 14, 0, Math.PI * 2);
    ctx.strokeStyle = C.cream; ctx.lineWidth = 3; ctx.stroke();
    text(ctx, '?', x, y + 1, C.marigold, 900, 20); }, 'How to', t);
  quietBtn(ctx, C, findBtn(btns, 'mute'), function (x, y) {
    speakerIcon(ctx, C, x, y, !!(save && save.muted)); },
    (save && save.muted) ? 'Muted' : 'Sound', t);
  quietBtn(ctx, C, findBtn(btns, 'share'), function (x, y) { shareIcon(ctx, C, x, y, 13); }, 'Share', t);
  quietBtn(ctx, C, findBtn(btns, 'stats'), function (x, y) { chartIcon(ctx, C, x, y, 14); }, 'Stats', t);
}
function shopEntryBtn(ctx,C,b,save,t){if(!b)return;
button(ctx,C,{id:b.id,x:b.x,y:b.y,w:b.w,h:b.h,label:''},'smallPrimary',null,t);coin(ctx,C,b.x+26,b.y+b.h/2,13);
text(ctx,'SHOP',b.x+46,b.y+b.h/2+1,C.indigo,900,19,'left');
text(ctx,String(Math.floor(num(save&&save.coins,0))),b.x+b.w-12,b.y+b.h/2,'rgba(29,53,87,0.7)',900,14,'right',42);}// One tappable segmented pill: shows all three difficulties, selected
// highlighted, tap cycles Chill -> Baraat -> DHAMAKA (main dispatches
// 'difficulty'; persisted via save.difficulty as before).
function difficultyPill(ctx, C, state, save, btns, t) {
  var b = findBtn(btns, 'difficulty'); if (!b) return;
  var sel = diffOf(state, save);
  var defs = [['chill', 'CHILL'], ['baraat', 'BARAAT'], ['dhamaka', 'DHAMAKA']];
  var ps = pressScale(b, uiNow); ctx.save();
  if (ps < 1) { ctx.translate(b.x + b.w / 2, b.y + b.h / 2); ctx.scale(ps, ps);
    ctx.translate(-b.x - b.w / 2, -b.y - b.h / 2); }
  ctx.save(); ctx.globalAlpha = 0.35;
  rr(ctx, b.x, b.y + 5, b.w, b.h, b.h / 2); ctx.fillStyle = INK; ctx.fill(); ctx.restore();
  pill(ctx, C, b.x, b.y, b.w, b.h, 'rgba(29,53,87,0.88)', 'rgba(255,243,214,0.65)');
  defs.forEach(function (d, i) { var sw = b.w / 3, cx = b.x + sw * i + sw / 2, on = sel === d[0];
    if (on) pill(ctx, C, b.x + sw * i + 5, b.y + 5, sw - 10, b.h - 10, C.marigold, C.cream);
    text(ctx, d[1], cx, b.y + b.h / 2 + 1, on ? C.indigo : 'rgba(255,243,214,0.78)',
      900, 15.5, 'center', sw - 14); });
  circle(ctx, b.x + b.w - 2, b.y + 2, 12, C.teal);
  ctx.beginPath(); ctx.arc(b.x + b.w - 2, b.y + 2, 6.5, -0.4, Math.PI * 1.35);
  ctx.strokeStyle = C.cream; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(b.x + b.w + 6, b.y - 3); ctx.lineTo(b.x + b.w + 1, b.y + 3);
  ctx.lineTo(b.x + b.w - 5, b.y - 1); ctx.closePath(); ctx.fillStyle = C.cream; ctx.fill();
  ctx.restore(); }
function pausedScr(ctx, C, state, save, t, btns) { dim(ctx, 0.58); panel(ctx, C, 60, 168, 420, 540);
  text(ctx, 'PAUSED', W / 2, 226, C.indigo, 900, 46); var street = streetOf(state); var diff = diffOf(state, save);
  text(ctx, 'Street ' + street + ' • ' + STREET_NAMES[(street - 1) % STREET_NAMES.length] +
    '  •  ' + diff.toUpperCase(), W / 2, 264, SLATE, 800, 18, 'center', 380); note(ctx, 112, 232, 11, C.teal);
  note(ctx, 412, 232, 11, C.marigold); button(ctx, C, findBtn(btns, 'resume'), 'primary', null);
  button(ctx, C, findBtn(btns, 'restart'), 'secondary', null);
  button(ctx, C, findBtn(btns, 'howto'), 'secondary', null); var muteBtn = findBtn(btns, 'mute'); if (muteBtn) {
    button(ctx, C, { id: 'mute', x: muteBtn.x, y: muteBtn.y, w: muteBtn.w, h: muteBtn.h,
      label: (save && save.muted) ? 'SOUND OFF' : 'SOUND ON' }, 'secondary', null, t); }
  button(ctx, C, findBtn(btns, 'exit'), 'danger', null); }
function reviveScr(ctx, C, state, save, t, btns, reduced) { dim(ctx, 0.55); panel(ctx, C, 60, 232, 420, 452);
  heart(ctx, W / 2, 302, 26, C.pink); text(ctx, 'THE MOOD DIPPED!', W / 2, 356, C.indigo, 900, 36, 'center', 380);
  text(ctx, 'One more song for the baraat?', W / 2, 394, SLATE, 700, 21);
  if (num(state.revivesLeft, 0) > 1) text(ctx, 'Extra Encore revives ready: ' +
    (Math.floor(state.revivesLeft) - 1), W / 2, 422, C.teal, 800, 17);
  var remain = clamp(num(state.reviveT, 5), 0, 5); ctx.beginPath(); ctx.arc(W / 2, 462, 34, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(29,53,87,0.18)'; ctx.lineWidth = 9; ctx.stroke(); ctx.beginPath();
  ctx.arc(W / 2, 462, 34, -Math.PI / 2, -Math.PI / 2 + (remain / 5) * Math.PI * 2);
  ctx.strokeStyle = C.teal; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.stroke();
  text(ctx, String(Math.max(1, Math.ceil(remain))), W / 2, 464, C.indigo, 900, 40);
  button(ctx, C, findBtn(btns, 'revive'), 'primary', '+5 dancers • mood back to 60');
  button(ctx, C, findBtn(btns, 'skip'), 'ghost', null);
  muteIcon(ctx, C, findBtn(btns, 'mute'), !!(save && save.muted)); }
function stat(ctx, C, x, y, w, label, value, accent) { rr(ctx, x, y, w, 88, 18); ctx.fillStyle = WHITE; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(29,53,87,0.16)'; ctx.stroke();
  text(ctx, label, x + w / 2, y + 23, SLATE, 900, 14.5);
  text(ctx, value, x + w / 2, y + 58, accent || C.indigo, 900, 36, 'center', w - 18); }
function overScr(ctx,C,state,save,t,btns,reduced){dim(ctx,0.45);var player=state.player||{};var stats={};
try{if(typeof BR.runStats==='function')stats=BR.runStats(state)||{};}catch(e){stats={};}
var banked=Math.floor(num(stats.banked,num(player.banked,0))); var dist=Math.floor(num(stats.distance,num(player.y,0)/50));
var runCoins=Math.floor(num(stats.coins,num(player.coins,0)));
var bonus=Math.floor(num(state.lastResults&&state.lastResults.coinsEarned,0))+
Math.floor(num(state.lastResults&&state.lastResults.coinsExtra,0));
var coins=runCoins+bonus;var best=(save&&save.best)||{}; var cu=reduced?1:easeOut((t-overAt-0.12)/0.95);
var bankedShown=Math.round(banked*cu),distShown=Math.round(dist*cu), coinsShown=Math.round(coins*cu);
var bestDist=Math.floor(num(best.distance,0));panel(ctx,C,44,64,452,640);
text(ctx,banked>0?'SHABASH!':'BARAAT OVER',W/2,122,C.indigo,900,48,'center',400);text(ctx,banked>0
?'You delivered '+banked+' dancer'+(banked===1?'':'s')+' to the wedding!'
:'The dhol rests… for now.',W/2,162,SLATE,700,20,'center',400);
var prevBest=num(state.lastResults&&state.lastResults.prevBestDistance,bestDist);
if(dist>0&&dist>prevBest){pill(ctx,C,W/2-84,180,168,36,C.marigold,C.cream);
star(ctx,W/2-58,198,9,C.indigo);star(ctx,W/2+58,198,9,C.indigo); text(ctx,'NEW BEST',W/2,199,C.indigo,900,19);}
stat(ctx,C,72,230,188,'BANKED',String(bankedShown),C.teal); stat(ctx,C,280,230,188,'DISTANCE',distShown+'m');
stat(ctx,C,72,330,188,'BEST',Math.max(bestDist,dist)+'m'); rr(ctx,280,330,188,88,18);ctx.fillStyle=WHITE;ctx.fill();
ctx.lineWidth=3;ctx.strokeStyle='rgba(29,53,87,0.16)';ctx.stroke();
text(ctx,'COINS EARNED',374,350,SLATE,900,14.5);coin(ctx,C,322,382,15);
text(ctx,'+'+coinsShown,346,384,C.indigo,900,36,'left',112); text(ctx,bonus>0?'run '+runCoins+' + bonus '+bonus:'balance '+
Math.floor(num(save&&save.coins,0))+' coins',374,408,SKIN_D,800,14.5,'center',172);var st=state.stats||{};var flavour=[];
if(num(st.blasts,0)>0)flavour.push(Math.floor(st.blasts)+' blasts');
if(num(st.onBeats,0)>0)flavour.push(Math.floor(st.onBeats)+' on-beat');if(num(st.gates,num(st.choiceGates,0))>0){
flavour.push(Math.floor(num(st.gates,st.choiceGates))+' gates');} if(num(st.bestCombo,num(player.bestCombo,0))>1){
flavour.push('best combo ×'+Math.floor(num(st.bestCombo,player.bestCombo)));}
if(flavour.length){text(ctx,flavour.join('  •  '),W/2,442,C.teal,800,17,'center',400);}
var completed=(state.lastResults&&Array.isArray(state.lastResults.completed))
?state.lastResults.completed:[];var doneNames=[],doneKeys={};
completed.forEach(function(cm){var nm=typeof cm==='string'?cm:(cm&&(cm.text||cm.name||cm.id));
if(nm){doneNames.push(String(nm));doneKeys[String(nm)]=1;}
if(cm&&cm.id)doneKeys[String(cm.id)]=1;});var myOff=doneNames.length?24:0;
if(doneNames.length){pill(ctx,C,72,452,396,26,'rgba(14,124,123,0.16)',C.teal);
text(ctx,'Mission complete: '+doneNames.join('  \u2022  '),W/2,466,C.teal,900,15,'center',376);}
text(ctx,'MISSIONS',72,474+myOff,C.indigo,900,18,'left');var missions=missionsList(save);
if(!missions.length){text(ctx,'New missions on your next run!',W/2,522+myOff,SLATE,700,19);}
missions.forEach(function(m,i){missionRow(ctx,C,save,m,72,490+myOff+i*40,396,false,30,
!!(doneKeys[String(m.id)]||doneKeys[String(m.text)]));});
if(state.daily){var db=(save.daily&&save.daily.best)||null;
var dbTxt=db?('Daily best: '+Math.floor(num(db.banked,0))+' banked \u2022 '+
Math.floor(num(db.distance,0))+'m'+(banked>0&&banked>=num(db.banked,0)?
' \u2014 matched or beaten!':'')):'Daily run \u2014 first daily best set today!';
text(ctx,dbTxt,W/2,624+myOff,C.teal,900,16,'center',400);}
text(ctx,'Reached Street '+streetOf(state)+' \u2022 '+THEMES[(streetOf(state)-1)%4].name+
' \u2022 '+cityOf(state,save).name,W/2,state.daily?652+myOff:640,SLATE,800,16,'center',400);
button(ctx,C,findBtn(btns,'again'),'primary',null,t); button(ctx,C,findBtn(btns,'menu'),'secondary',null,t);
shopEntryBtn(ctx,C,findBtn(btns,'shop'),save,t); shareEntryBtn(ctx,C,findBtn(btns,'share'),t);
muteIcon(ctx,C,findBtn(btns,'mute'),!!(save&&save.muted));}function wrapText(ctx,s,x,y,maxW,size,fill,maxLines){var words=clean(s).split(' '); var lines=[],cur='';ctx.font=font(700,size);
words.forEach(function(w){var trial=cur?cur+' '+w:w;
if(measure(ctx,trial,size)>maxW&&cur){lines.push(cur);cur=w;}else cur=trial;});
if(cur)lines.push(cur);lines=lines.slice(0,maxLines||2);
lines.forEach(function(ln,i){text(ctx,ln,x,y+i*(size+3),fill,700,size,'center',maxW);});}
function itemName(id){var all=Array.isArray(BR.SHOP_ITEMS)?BR.SHOP_ITEMS:[];
for(var i=0;i<all.length;i++)if(all[i].id===id)return all[i].name;return id;}
// Hero local span is ~-77..44, drawn at 1.34*look.scale: fit + centre it
// inside a preview zone of zoneH so head and feet stay in the clip.
function heroFit(zoneH){return Math.min(0.85,Math.max(0.18,(num(zoneH,66)-8)/166));}
function shopPreview(ctx,C,item,cx,cy,t,reduced,zoneH){var zs=clamp(num(zoneH,66)/66,0.75,1.7);
if(item.cat==='character'){var hs=heroFit(zoneH);hero(ctx,C,cx,cy+22*hs,t,{},'ready',0.4,reduced,
{character:item.id,dhol:'dholClassic',scale:hs,noFx:true});}
else if(item.cat==='dhol'){drawDhol(ctx,C,item.id,cx,cy,Math.min(1.18*zs,num(zoneH,66)/58),t,reduced);}
else if(item.cat==='outfit'){var pack=OUTFIT_PACKS[item.id]||palette();
[-46,0,46].forEach(function(dx,i){miniPerson(ctx,C,cx+dx,cy-4,pack[i%pack.length]);});
pack.slice(0,6).forEach(function(col,i){circle(ctx,cx-50+i*20,cy+27,7,col);
ctx.beginPath();ctx.arc(cx-50+i*20,cy+27,7,0,Math.PI*2);
ctx.strokeStyle='rgba(29,53,87,0.35)';ctx.lineWidth=1.6;ctx.stroke();});}
else if(item.cat==='theme'){var sky=item.id==='themeNeonNight'?INDIGO
:(item.id==='themeMonsoon'?SLATE:(item.id==='themeGolden'?SKIN_L:PALE_SKY));
ctx.fillStyle=sky;ctx.fillRect(cx-104,cy-num(zoneH,66)/2,208,num(zoneH,66));
if(item.id==='themeGolden')circle(ctx,cx+58,cy-14,17,CREAM);
if(item.id==='themeNeonNight'){circle(ctx,cx+62,cy-16,11,CREAM); circle(ctx,cx+57,cy-19,9,sky);}
var bcols=item.id==='themeNeonNight'?[INDIGO,PLUM,INDIGO,NIGHT_D] :[TEAL,PINK,MARIGOLD,BLUE];
for(var b=0;b<4;b++){ctx.fillStyle=bcols[b]; ctx.fillRect(cx-104+b*52,cy-22+(b%2)*8,46,40);
ctx.fillStyle=GLOW;ctx.fillRect(cx-94+b*52,cy-12+(b%2)*8,9,11); ctx.fillRect(cx-76+b*52,cy-12+(b%2)*8,9,11);}
ctx.beginPath();ctx.moveTo(cx-34,cy+33);ctx.lineTo(cx-12,cy+12);
ctx.lineTo(cx+12,cy+12);ctx.lineTo(cx+34,cy+33);ctx.closePath();
ctx.fillStyle=item.id==='themeNeonNight'?NIGHT:SAND;ctx.fill(); line(ctx,cx,cy+16,cx,cy+30,C.cream,3);
for(var f=0;f<7;f++)flower(ctx,cx-72+f*24,cy-27+Math.sin(f/6*Math.PI)*7, 5,f%2?C.marigold:C.pink,C.cream);
if(item.id==='themeMonsoon'){ctx.save();ctx.globalAlpha=0.65; ctx.strokeStyle=PALE_SKY;ctx.lineWidth=2;ctx.beginPath();
for(var r=0;r<12;r++){var rx=cx-92+r*16; ctx.moveTo(rx,cy-24+(r%3)*9);ctx.lineTo(rx-4,cy-12+(r%3)*9);}
ctx.stroke();ctx.restore();} if(item.id==='themeNeonNight'){ctx.save();ctx.globalAlpha=0.8;
ctx.fillStyle=C.pink;ctx.fillRect(cx-104,cy+8,208,3); ctx.fillStyle=SKY;ctx.fillRect(cx-104,cy+14,208,3);ctx.restore();}}
else{var id=item.id;var us=clamp(num(zoneH,66)/88,0.7,1.3);ctx.save();
ctx.translate(cx,cy);ctx.scale(us,us);ctx.translate(-cx,-cy); if(id==='upMagnet'){for(var g=0;g<8;g++){var a=g/8*Math.PI*2;
flower(ctx,cx+Math.cos(a)*24,cy+Math.sin(a)*24,9,g%2?C.marigold:SKIN_L,C.cream);} heart(ctx,cx,cy-2,9,C.pink);}
else if(id==='upMood'){ctx.beginPath();ctx.moveTo(cx-17,cy-16);ctx.lineTo(cx+17,cy-16);
ctx.lineTo(cx+12,cy+24);ctx.lineTo(cx-12,cy+24);ctx.closePath();
ctx.fillStyle=SKIN_M;ctx.fill();ellipse(ctx,cx,cy-16,17,5,SKIN_L);
heart(ctx,cx,cy+5,7,C.cream);note(ctx,cx+30,cy-12,8,C.teal);}
else if(id==='upBlast'){ctx.save();ctx.globalAlpha=reduced?0.5:0.4+0.25*Math.sin(t*6);
ctx.beginPath();ctx.arc(cx,cy,40,0,Math.PI*2);ctx.strokeStyle=C.marigold; ctx.lineWidth=4;ctx.stroke();ctx.restore();
drawDhol(ctx,C,'dholClassic',cx,cy,0.78,t,reduced);}
else if(id==='upRevive'){heart(ctx,cx,cy,22,C.pink);star(ctx,cx+30,cy-20,10,C.marigold); note(ctx,cx-36,cy-8,9,C.teal);}
else{rr(ctx,cx-38,cy-20,76,44,8);ctx.fillStyle=C.cream;ctx.fill();
ctx.lineWidth=3;ctx.strokeStyle=C.marigold;ctx.stroke();ctx.beginPath();
ctx.moveTo(cx-38,cy-20);ctx.lineTo(cx,cy+8);ctx.lineTo(cx+38,cy-20);
ctx.strokeStyle=AMBER;ctx.stroke();coin(ctx,C,cx,cy+8,15);} ctx.restore();} }
function shopScr(ctx,C,state,save,t,btns,reduced,look){dim(ctx,0.66); panel(ctx,C,24,24,492,912);
button(ctx,C,findBtn(btns,'shopBack'),'secondary',null,t); var balance=Math.floor(num(save&&save.coins,0));
pill(ctx,C,356,38,140,52,C.indigo,C.marigold);coin(ctx,C,388,64,15); text(ctx,String(balance),412,65,C.cream,900,24,'left',76);
text(ctx,'BARAAT BAZAAR',W/2,116,C.indigo,900,42,'center',440);
text(ctx,'Spend coins. Look legendary. No real money, ever.',W/2,144,SLATE,700,17); var tab=shopTabOf(state);
SHOP_TABS.forEach(function(tb){var b=findBtn(btns,'shopTab_'+tb[0]);if(!b)return;
button(ctx,C,b,tb[0]===tab?'smallPrimary':'small',null,t);}); var items=shopItems(tab);
items.forEach(function(item,i){var c=shopCard(i,items.length);var dx=0; var shake=state.shopShake,flash=state.shopFlash;
if(!reduced&&shake&&shake.id===item.id&&t-shake.t0<0.45) dx=Math.sin((t-shake.t0)*55)*6*(1-(t-shake.t0)/0.45);
var owned=item.cat!=='upgrade'&&shopOwned(save,item.id); var equipped=owned&&shopEquipped(save,item);
var lvl=item.cat==='upgrade'?shopLevel(save,item):0; var maxed=item.cat==='upgrade'&&lvl>=num(item.maxLevel,0);
var price=shopPrice(save,item);var afford=balance>=price; ctx.save();ctx.translate(dx,0);
rr(ctx,c.x,c.y,c.w,c.h,20);ctx.fillStyle=WHITE;ctx.fill(); ctx.lineWidth=equipped?4.5:3;
ctx.strokeStyle=equipped?C.marigold:(owned?C.teal:'rgba(29,53,87,0.18)');ctx.stroke();
var zoneCols={character:CREAM,dhol:CREAM,outfit:'rgba(14,124,123,0.14)',
theme:INDIGO,upgrade:'rgba(255,182,39,0.18)'}; var zoneH=c.h-132;
ctx.save();rr(ctx,c.x+10,c.y+10,c.w-20,zoneH,14);ctx.clip();
ctx.fillStyle=zoneCols[item.cat]||CREAM;ctx.fillRect(c.x+10,c.y+10,c.w-20,zoneH);
shopPreview(ctx,C,item,c.x+c.w/2,c.y+10+zoneH/2,t,reduced,zoneH);ctx.restore(); rr(ctx,c.x+10,c.y+10,c.w-20,zoneH,14);
ctx.lineWidth=2;ctx.strokeStyle='rgba(29,53,87,0.14)';ctx.stroke();
if(item.cat==='upgrade'){var maxL=Math.max(1,Math.floor(num(item.maxLevel,1)));
var pipY=c.y+10+zoneH-11;rr(ctx,c.x+c.w/2-maxL*8.5-8,pipY-9,maxL*17+16,18,9);
ctx.fillStyle='rgba(255,255,255,0.88)';ctx.fill();
for(var pp=0;pp<maxL;pp++){var px=c.x+c.w/2+(pp-(maxL-1)/2)*17;
circle(ctx,px,pipY,6,pp<lvl?C.marigold:'rgba(29,53,87,0.18)'); if(pp<lvl)circle(ctx,px,pipY,2.6,AMBER);}}
text(ctx,item.name,c.x+c.w/2,c.y+c.h-108, C.indigo,900,18.5,'center',c.w-20);
wrapText(ctx,item.perk||item.desc||'',c.x+c.w/2, c.y+c.h-86,c.w-24,14,SLATE,2);
var ab=findBtn(btns,(owned?'equip_':'buy_')+item.id); if(ab){var label,style; if(equipped){label='EQUIPPED';style='smallTeal';}
else if(owned){label='EQUIP';style='smallTeal';} else if(maxed){label='MAX LEVEL';style='smallOff';}
else{label='    BUY '+price;style=afford?'smallPrimary':'smallOff';}
button(ctx,C,{id:ab.id,x:ab.x,y:ab.y,w:ab.w,h:ab.h,label:label},style,null,t);
if(!owned&&!maxed)coin(ctx,C,ab.x+34,ab.y+ab.h/2,11); if(equipped){circle(ctx,ab.x+30,ab.y+ab.h/2,11,C.cream);
ctx.beginPath();ctx.moveTo(ab.x+24,ab.y+ab.h/2); ctx.lineTo(ab.x+28.5,ab.y+ab.h/2+5);ctx.lineTo(ab.x+37,ab.y+ab.h/2-6);
ctx.strokeStyle=C.teal;ctx.lineWidth=3.2;ctx.lineCap='round'; ctx.lineJoin='round';ctx.stroke();}}
if(flash&&flash.id===item.id&&t-flash.t0<0.7){ctx.save(); ctx.globalAlpha=0.4*(1-(t-flash.t0)/0.7);
rr(ctx,c.x,c.y,c.w,c.h,20);ctx.fillStyle=C.marigold;ctx.fill();ctx.restore();} ctx.restore();});
if(items.length<6){var lc=shopCard(items.length,items.length); rr(ctx,lc.x,lc.y,lc.w,lc.h,20);ctx.fillStyle=C.indigo;ctx.fill();
ctx.lineWidth=3;ctx.strokeStyle=C.marigold;ctx.stroke(); text(ctx,'YOUR LOOK',lc.x+lc.w/2,lc.y+24,C.marigold,900,17);
ctx.save();rr(ctx,lc.x+10,lc.y+38,lc.w-20,lc.h-114,14);ctx.clip();
ctx.fillStyle='rgba(255,243,214,0.14)';ctx.fillRect(lc.x+10,lc.y+38,lc.w-20,lc.h-114);
var lookHs=heroFit(lc.h-114);hero(ctx,C,lc.x+lc.w/2,lc.y+38+(lc.h-114)/2+22*lookHs,t,{},'ready',0.4,reduced,
{character:look.character,dhol:look.dhol,scale:lookHs,noFx:true});ctx.restore();
text(ctx,itemName(look.character)+'  •  '+itemName(look.dhol),lc.x+lc.w/2, lc.y+lc.h-60,C.cream,800,14.5,'center',lc.w-18);
text(ctx,itemName(look.outfit)+'  •  '+itemName(look.theme),lc.x+lc.w/2,
lc.y+lc.h-38,'rgba(255,243,214,0.8)',700,13.5,'center',lc.w-18);
text(ctx,'Earn more coins by banking dancers!',lc.x+lc.w/2,lc.y+lc.h-16, C.marigold,800,13.5,'center',lc.w-18);}
var msg=state.shopMsg,fresh=msg&&(t-num(state.shopMsgT,-9)<4);
text(ctx,fresh?msg:'Coins come from venues, missions and on-beat blasts.',
W/2,884,fresh?(state.shopMsgKind==='err'?ROSE:C.teal):SLATE, 800,17,'center',452);}function howRow(ctx, C, y, drawIcon, title, body) { drawIcon(102, y);
  text(ctx, title, 150, y - 13, C.indigo, 900, 20.5, 'left', 322);
  text(ctx, body, 150, y + 15, SLATE, 700, 16.5, 'left', 324); }
function howToScr(ctx, C, t, btns, reduced) { dim(ctx, 0.62); panel(ctx, C, 44, 64, 452, 824);
  text(ctx, 'HOW TO PLAY', W / 2, 118, C.indigo, 900, 40); howRow(ctx, C, 178, function (x, y) {
    line(ctx, x - 26, y, x + 26, y, C.teal, 6);
    ctx.beginPath(); ctx.moveTo(x - 26, y); ctx.lineTo(x - 14, y - 9); ctx.lineTo(x - 14, y + 9); ctx.closePath();
    ctx.fillStyle = C.teal; ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + 26, y); ctx.lineTo(x + 14, y - 9); ctx.lineTo(x + 14, y + 9); ctx.closePath();
    ctx.fillStyle = C.teal; ctx.fill(); circle(ctx, x, y + 2, 11, SKIN_M);
  }, 'Drag to steer', 'One thumb. The dhol leads, the line follows.'); howRow(ctx, C, 256, function (x, y) {
    person(ctx, C, x - 14, y + 8, 0.62, C.teal, 2, t, { kind: 'aunty', reduced: reduced });
    person(ctx, C, x + 22, y + 10, 0.5, C.pink, 5, t, { kind: 'kid', reduced: reduced });
  }, 'Collect dancers', 'Aunties, kids, VIPs, uncles — all join the line.'); howRow(ctx, C, 334, function (x, y) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.12); rr(ctx, -26, -14, 52, 28, 12); ctx.fillStyle = BROWN; ctx.fill();
    ellipse(ctx, -26, 0, 6.5, 14, C.cream); ellipse(ctx, 26, 0, 6.5, 14, C.cream); ctx.restore();
    note(ctx, x + 24, y - 16, 9, C.marigold); }, 'Tap = dhol blast', 'Tap (or the DHOL button) ON THE BEAT to scatter hazards.');
  howRow(ctx, C, 412, function (x, y) { rr(ctx, x - 30, y - 26, 27, 52, 8);
    ctx.save(); ctx.globalAlpha = 0.4; ctx.fillStyle = C.teal; ctx.fill(); ctx.restore();
    ctx.lineWidth = 3; ctx.strokeStyle = C.teal; ctx.stroke(); rr(ctx, x + 3, y - 26, 27, 52, 8);
    ctx.save(); ctx.globalAlpha = 0.4; ctx.fillStyle = C.marigold; ctx.fill(); ctx.restore();
    ctx.lineWidth = 3; ctx.strokeStyle = AMBER; ctx.stroke(); text(ctx, '+5', x - 16, y + 1, C.indigo, 900, 17);
    coin(ctx, C, x + 16, y, 10); }, 'Choice gates', 'Steer through ONE side: dancers, coins, magnet, shield.');
  howRow(ctx, C, 490, function (x, y) { warnSign(ctx, C, x, y - 4, 1.5);
  }, 'Avoid chilli hazards', 'Puddles, barricades, the cow — and moving scooters!');
  howRow(ctx, C, 568, function (x, y) { flower(ctx, x - 14, y - 10, 11, C.marigold, C.pink);
    flower(ctx, x + 14, y - 10, 11, C.cream, C.pink); text(ctx, 'WEDDING', x, y + 18, C.indigo, 900, 15);
  }, 'Bank at the venue', 'Pour the whole line in: coins, full mood, next street.');
  howRow(ctx, C, 646, function (x, y) { rr(ctx, x - 24, y - 24, 48, 48, 13); ctx.fillStyle = C.indigo; ctx.fill();
    rr(ctx, x - 11, y - 13, 8, 26, 3); ctx.fillStyle = C.cream; ctx.fill();
    rr(ctx, x + 3, y - 13, 8, 26, 3); ctx.fillStyle = C.cream; ctx.fill();
  }, 'Pause & exit', 'Tap the pause button (or Esc/P) to pause or exit.');
  text(ctx, 'Longer line + combo = bigger tiers… DHAMAKA awaits!', W / 2, 682, C.teal, 800, 17.5, 'center', 400);
  coin(ctx, C, 118, 708, 11);
  text(ctx, 'Earn coins, spend them in the Baraat Bazaar shop.', W / 2 + 14, 709, C.indigo, 800, 16.5, 'center', 380);
  button(ctx, C, findBtn(btns, 'closeHowto'), 'primary', null);
  // CC BY 3.0 attribution for the real dhol recording (full credit +
  // license link in AUDIO-CREDITS.md). Two small footer lines.
  text(ctx, 'Dhol: "DHOL BEAT.wav" by Johnny Kalsi, The Dhol Foundation', W / 2, 812, SLATE, 700, 12.5, 'center', 420);
  text(ctx, '— CC BY 3.0 (trimmed & looped).', W / 2, 830, SLATE, 700, 12.5, 'center', 420);
  text(ctx, 'Privacy: no data collected — progress stays on this device.', W / 2, 856, SLATE, 700, 12.5, 'center', 420); }
function speedLines(ctx, C, player, t, reduced) { if (reduced) return; var speed = num(player && player.speed, 0);
  var intensity = clamp((speed - 330) / 160, 0, 1); if (intensity <= 0) return; ctx.save();
  ctx.globalAlpha = 0.16 + intensity * 0.3; ctx.strokeStyle = C.cream; ctx.lineCap = 'round';
  for (var i = 0; i < 14; i++) { var side = i % 2 === 0 ? 0 : 1;
    var x = side === 0 ? 18 + hash(i * 7) * 54 : W - 18 - hash(i * 11) * 54;
    var len = 60 + hash(i * 3) * 90 * intensity; var y = ((hash(i * 13) * H + t * (700 + speed)) % (H + 160)) - 80;
    ctx.lineWidth = 3 + hash(i) * 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + len); ctx.stroke(); }
  ctx.restore(); }
// Equipped street theme: palette wash over the street/buildings only,
// drawn under entities so hazards keep full contrast on every theme.
function shopThemeOverlay(ctx,C,themeId,scroll,t,reduced){ if(themeId==='themeGolden'){ctx.save();ctx.globalAlpha=0.22;
ctx.fillStyle=ORANGE;ctx.fillRect(0,0,W,H);ctx.globalAlpha=0.5; circle(ctx,W/2,90,130,GLOW);ctx.globalAlpha=0.35;
circle(ctx,W/2,90,62,CREAM);ctx.restore();} else if(themeId==='themeMonsoon'){ctx.save();ctx.globalAlpha=0.3;
ctx.fillStyle=TEAL;ctx.fillRect(0,0,W,H);ctx.globalAlpha=0.5; for(var i=0;i<7;i++){var px=130+hash(i*7.3)*280;
var py=((hash(i*3.1)*H+scroll)%H+H)%H; ellipse(ctx,px,py,44,10,PALE_SKY);}
if(!reduced){ctx.globalAlpha=0.4;ctx.strokeStyle=PALE_SKY;ctx.lineWidth=2; ctx.lineCap='round';ctx.beginPath();
for(var r=0;r<42;r++){var rx=hash(r*13.7)*W; var ry=((hash(r*5.9)*H+t*620)%(H+40))-20;
ctx.moveTo(rx,ry);ctx.lineTo(rx-5,ry+17);} ctx.stroke();} ctx.restore();}
else if(themeId==='themeNeonNight'){ctx.save();ctx.globalAlpha=0.34; ctx.fillStyle=INK;ctx.fillRect(0,0,W,H);
ctx.globalAlpha=0.4;ctx.fillStyle=C.pink;ctx.fillRect(0,0,10,H); ctx.fillStyle=SKY;ctx.fillRect(W-10,0,10,H);
ctx.globalAlpha=reduced?0.7:0.55+0.3*Math.sin(t*4); for(var n=0;n<10;n++){var ny=((n*137-scroll)%H+H)%H;
circle(ctx,45,ny,5,n%2?C.pink:SKY); circle(ctx,W-45,ny+60>H?ny-H+60:ny+60,5,n%2?SKY:C.pink);} ctx.restore();} }BR.render=function(ctx,state,save,view){if(!ctx)return;state=state||{};save=save||{};
lastSave={muted:!!save.muted,difficulty:diffOf(state,save),
coins:num(save.coins,0),shop:save.shop||null,city:save.city||null,
festival:save.festival||'auto',daily:save.daily||null,stats:save.stats||null};view=view||{};hudScaleG=clamp(num(view.hudScale,1),1,1.3);var C=colors();
var pal=palette();var player=state.player||{};var mode=state.mode||'ready';
var t=num(view.t,num(state.time,0));
var reduced=!!(save.reducedMotion||view.reducedMotion);
var beatPulse=num(view.beatPulse,NaN);var bp=num(view.beatPhase,NaN);
if(mode==='playing'||mode==='revive'){
if(isFinite(bp)){bp=((bp%1)+1)%1;
if(isFinite(beatPhaseG)&&bp<beatPhaseG-0.5)beatCountG++;
beatPhaseG=bp;beatClockG=beatCountG+bp;}
else{beatPhaseG=(t*2.2)%1;beatClockG=t*2.2;}}
else if(mode!=='paused'){beatClockG=t*2.2;beatPhaseG=beatClockG%1;}
if(!isFinite(beatPulse))beatPulse=Math.pow(1-beatPhaseG,2);
beatPulse=clamp(beatPulse,0,1);
if(mode==='paused')beatPulse=beatPulseG;else beatPulseG=beatPulse;var street=streetOf(state);var themeIdx=(street-1)%4;
var th=THEMES[themeIdx];var detail=(num(view.w,W)<400||num(view.h,H)<640)?0.55:1;
var worldT=mode==='paused'?num(state.time,t):t;var scroll=num(player.y,0);
if(mode==='ready'&&!reduced)scroll+=t*34;var px=clamp(num(player.x,W/2),40,W-40);
var btns=btnRects(state,save);var look=lookOf(state,save);uiNow=t;
cityG=cityOf(state,save);festG=festOf(state,save);
if(view.pressedId)uiPress={id:view.pressedId,at:num(view.pressedAt,t)};
var scr=state.showHowTo?'howto':(state.showShop?'shop':(state.screen||mode)); if(scr!==scrKey){scrKey=scr;scrAt=t;if(scr==='over')overAt=t;}
var trans=reduced?1:easeOut((t-scrAt)/0.32); ctx.save();ctx.lineJoin='round';
var cd=num(player.blastCd,0),cdMax=blastCdMax(player);
if(mode==='playing'&&!reduced&&cd>cdMax-0.22){var kick=(cd-(cdMax-0.22))/0.22;
ctx.translate(Math.sin(t*90)*2.4*kick,Math.cos(t*80)*1.8*kick);} streetArt(ctx,C,th,themeIdx,scroll,worldT,reduced,detail);
shopThemeOverlay(ctx,C,look.theme,scroll,worldT,reduced); if(mode!=='ready'&&!state.showShop){
var ents=(state.entities||[]).slice(0,140);var drawn=[];for(var i=0;i<ents.length;i++){
var e=ents[i];if(!e||e.taken)continue;var sy=PLAYER_Y-(num(e.y,NaN)-num(player.y,0));
if(!isFinite(sy)||sy<-260||sy>H+180)continue; drawn.push({e:e,x:clamp(num(e.x,W/2),16,W-16),y:sy});}
drawn.sort(function(a,b){return a.y-b.y;});drawn.forEach(function(d){
if(d.e.type==='venue')venue(ctx,C,th,d.y,worldT,reduced,street);});drawn.forEach(function(d){
if(d.e.type==='gate')gate(ctx,C,d.x,d.y,d.e,worldT,reduced);});drawn.forEach(function(d){
var e=d.e;if(e.type==='venue'||e.type==='gate')return;if(e.type==='obstacle'){
if(e.kind==='cow')cow(ctx,C,d.x,d.y,e,worldT,reduced); else if(e.kind==='barricade')barricade(ctx,C,d.x,d.y,e,worldT,reduced);
else if(e.kind==='scooter')scooter(ctx,C,d.x,d.y,e,worldT,reduced);
else if(e.kind==='barrel')barrel(ctx,C,d.x,d.y,e,worldT,reduced);
else if(e.kind==='shifter')shifter(ctx,C,d.x,d.y,e,worldT,reduced);
else if(e.kind==='djtruck')djTruck(ctx,C,d.x,d.y,e,worldT,reduced);
else puddle(ctx,C,d.x,d.y,e,worldT,reduced);}else if(e.type==='pickup'){
pickup(ctx,C,d.x,d.y,e,worldT,reduced);}else if(e.type==='dancer'){var kind=kindOf(e);
var col=outfitColor(look,e.color||pal[Math.abs(Math.floor(num(e.phase,d.x)*3))%pal.length],
num(e.phase,d.x));var badge=kind==='vip'?'VIP' :(num(e.value,1)>1?'+'+Math.floor(e.value):null);person(ctx,C,d.x,d.y,
clamp(num(e.scale,KIND_DEF[kind]),0.5,1.4),col,num(e.phase,d.x*0.13),worldT,
{phase:num(e.phase,0),waiting:true,kind:kind,badge:badge,reduced:reduced});}
});var ghosts=Array.isArray(state.ghosts)?state.ghosts:[];
for(var gi=Math.min(ghosts.length,40)-1;gi>=0;gi--){var gh=ghosts[gi]||{};
var gLife=num(gh.life,0),gMax=num(gh.maxLife,0);if(!(gLife>0))continue;
var gy=PLAYER_Y-(num(gh.y,NaN)-num(player.y,0));
if(!isFinite(gy)||gy<-90||gy>H+100)continue;var gKind=kindOf(gh);
ctx.save();ctx.globalAlpha=0.55*(gMax>0?clamp(gLife/gMax,0,1):1);
person(ctx,C,clamp(num(gh.x,px),24,W-24),gy,
clamp(num(gh.scale,KIND_DEF[gKind]),0.3,1.4),
outfitColor(look,gh.color||pal[gi%pal.length],gi*1.3),gi*1.7,worldT,
{phase:num(gh.phase,gi*0.8),kind:gKind,reduced:reduced});ctx.restore();}
var lineArr=state.line||[];var combo=Math.max(0,Math.floor(num(player.combo,num(player.nearCombo,0))));
var tier=tierOf(state,lineArr.length,combo);var hot=lineArr.length>=15||tier.level>=3;
if(hot&&!reduced&&mode==='playing'){var fcap=Math.min(lineArr.length,60);
for(var fi=fcap-1;fi>=0;fi-=3){var fd=lineArr[fi]||{};var fx=clamp(num(fd.x,px),24,W-24);
var fy=PLAYER_Y-(num(fd.y,num(player.y,0)-(fi+1)*44)-num(player.y,0));
if(fy<-40||fy>H+60)continue;ctx.save();ctx.globalAlpha=0.75; flame(ctx,fx,fy+34,tier.level>=3?13:10,worldT,fi);ctx.restore();}
flame(ctx,px-30,PLAYER_Y+46,12,worldT,2);flame(ctx,px+30,PLAYER_Y+46,12,worldT,7);}
var cap=Math.min(lineArr.length,70);for(var li=cap-1;li>=0;li--){var d=lineArr[li]||{}; var lx=clamp(num(d.x,px),24,W-24);
var ly=PLAYER_Y-(num(d.y,num(player.y,0)-(li+1)*44)-num(player.y,0));
if(ly<-90||ly>H+100)continue;var lkind=kindOf(d);
var lScale=clamp(num(d.scale,KIND_DEF[lkind]),0.5,1.4);
var joinAge=num(state.time,NaN)-num(d.joinedAt,NaN);
if(!reduced&&joinAge>=0&&joinAge<0.25)lScale*=0.3+0.7*easeOut(joinAge/0.25);
person(ctx,C,lx,ly,lScale,
outfitColor(look,d.color||pal[li%pal.length],num(d.phase,li)),num(d.phase,li*1.7),worldT,
{phase:num(d.phase,li*0.8),kind:lkind,reduced:reduced});}
hero(ctx,C,px,PLAYER_Y,worldT,player,mode==='paused'?'playing':mode,beatPulse,reduced,look);
if(mode==='playing')speedLines(ctx,C,player,t,reduced);}
festivalOverlay(ctx,C,festG,worldT,scroll,reduced);vignette(ctx);
if((mode==='playing'||mode==='paused'||mode==='revive')&&!state.showShop&&!state.screen){ hud(ctx,C,state,save,worldT,btns,beatPulse,reduced);}
if(mode==='playing'&&!state.showShop&&!state.screen){ blastButton(ctx,C,findBtn(btns,'blast'),player,beatPulse,reduced);}
ctx.save();if(trans<1&&scr!=='playing')ctx.translate(0,(1-trans)*24);
if(state.showShop&&!state.showHowTo)shopScr(ctx,C,state,save,t,btns,reduced,look);
else if(state.screen&&!state.showHowTo)metaScr(ctx,C,state,save,t,btns,reduced,look);
else if(mode==='ready')readyScr(ctx,C,state,save,t,btns,pal,beatPulse,reduced,look);
else if(mode==='paused')pausedScr(ctx,C,state,save,t,btns); else if(mode==='revive')reviveScr(ctx,C,state,save,t,btns,reduced);
else if(mode==='over')overScr(ctx,C,state,save,t,btns,reduced); if(state.showHowTo)howToScr(ctx,C,t,btns,reduced);
ctx.restore(); if(trans<1&&scr!=='playing'){ctx.save();ctx.globalAlpha=(1-trans)*0.4;
ctx.fillStyle=C.indigo;ctx.fillRect(0,0,W,H);ctx.restore();}
drawToasts(ctx,C,state,t,reduced);ctx.restore();};})();if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
