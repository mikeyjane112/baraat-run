/* Baraat Run — main: canvas, input, loop, event drain, save wiring.
   V2: pause/exit/menu, tap-vs-drag blast, difficulty, coin shop.
   Logic owns pause/resume/exit/blast, render owns buttons/drawing,
   audio owns beatPhase; v2 APIs feature-detected with contract fallbacks. */
globalThis.BR = globalThis.BR || {};
/* Pure + Node-testable (defined before the DOM guard): coalesce one
   frame's logic events into celebration groups so a venue bank
   (venue+bank+coin+street), a 12-dancer blast join, hit+shed,
   blast+onbeat, wah+nearmiss each make ONE sound / bounded bursts,
   not one per event. venue/street/coin are visual-only inside a bank. */
globalThis.BR.coalesceEvents = function (evs) {
  evs = evs || [];
  var has = function (t) { return evs.some(function (e) { return e.type === t; }); };
  var bankCluster = has('bank') || has('venue');
  var groups = [], byKey = {};
  evs.forEach(function (e) {
    var key = e.type;
    if (key === 'shed') key = 'hit';
    else if (key === 'nearmiss') key = 'wah';
    else if (bankCluster && (key === 'venue' || key === 'coin' || key === 'street')) key = 'bank';
    else if (key === 'onbeat' && has('blast')) key = 'blast';
    var g = byKey[key];
    if (!g) {
      g = byKey[key] = { type: key, evs: [], count: 0, amount: 0, text: '',
        coinAmount: 0, streetAmount: 0, onBeat: false, silent: false };
      groups.push(g);
    }
    g.evs.push(e); g.count++;
    if (e.type === 'coin') g.coinAmount = e.amount || 0;
    else if (e.type === 'street') g.streetAmount = e.amount || 0;
    else if ((e.amount || 0) > g.amount) g.amount = e.amount || 0;
    if (e.type === 'onbeat' || e.onBeat) g.onBeat = true;
    if (e.text && (e.type === key || !g.text)) g.text = e.text;
    if (e.kind && !g.kind) g.kind = e.kind;
    if (e.level && !g.level) g.level = e.level;
  });
  // Shield double-emits: shield+pickup -> shield speaks; shield+gate ->
  if (byKey.shield && byKey.pickup && /SHIELD/i.test(byKey.pickup.text)) byKey.pickup.silent = true;
  if (byKey.shield && byKey.gate) byKey.shield.silent = true;
  if (byKey.shield && byKey.hit) byKey.hit.silent = true;
  return groups;
};
/* Rewards semantics (pure): a run's coins/missions/best are credited
   exactly once — on game over (incl. decline-revive), or on exit-to-menu
   mid-run if anything was earned — never both, never from the menu,
   never for an untouched run. Caller owns the once-flag. */
globalThis.BR.shouldCreditRun = function (mode, alreadyCredited, stats) {
  if (alreadyCredited || !stats) return false;
  if (mode !== 'playing' && mode !== 'paused' && mode !== 'revive' && mode !== 'over') return false;
  return (stats.coins || 0) > 0 || (stats.banked || 0) > 0 || (stats.distance || 0) >= 10;
};
/* Tap blast is judged on the beat phase at pointerDOWN (when the
   player committed to the beat), not pointerup: a press on the beat
   released 60-200ms later is still on-beat, matching the immediate
   DHOL button / Space. Returns the captured phase for a tap
   (<250ms, <12px move), null for a drag/long press. Unknown phase
   stays 0.5 = safely off-beat. */
globalThis.BR.tapBeatPhase = function (captured, moved, durationMs) {
  if (!(durationMs < 250) || !(moved < 12)) return null;
  if (!isFinite(captured)) return 0.5;
  return ((captured % 1) + 1) % 1;
};
/* Results snapshot for render: prevBestDistance is the best BEFORE
   this run was credited, so NEW BEST means strictly beating it
   (a tie is not a new best). completedNames = mission texts. */
globalThis.BR.lastResultsFor = function (prevBest, stats, res) {
  var prev = (prevBest && typeof prevBest === 'object') ? prevBest
    : { distance: isFinite(prevBest) ? prevBest : 0 };
  var completed = (res && res.completed) || [];
  return {
    stats: stats, completed: completed,
    completedNames: completed.map(function (m) {
      return (m && (m.text || m.name || m.id)) || '';
    }).filter(Boolean),
    coinsEarned: (res && res.coinsEarned) || 0,
    coinsExtra: (res && res.coinsExtra) || 0, // daily bonus + trophy rewards
    prevBestDistance: prev.distance || 0,
    prevBest: { distance: prev.distance || 0, banked: prev.banked || 0,
      line: prev.line || 0 }
  };
};
/* Toast queue: only the first 3 age (render draws 3); the rest wait
   their turn instead of expiring unseen behind a trophy burst. */
globalThis.BR.ageToasts = function (toasts, dt) {
  for (var i = toasts.length - 1; i >= 0; i--) {
    if (i < 3) toasts[i].t += dt;
    if (toasts[i].t > 4.2) toasts.splice(i, 1);
  }
  return toasts;
};
/* A daily counts toward streak/best/plays on game over always, but a
   voluntary exit/restart in the first 100m with nothing banked is a
   false start, not a played daily (no 10m streak farm). */
globalThis.BR.dailyCounts = function (stats, voluntary) {
  return !!stats && (!voluntary || (stats.distance || 0) >= 100 ||
    (stats.banked || 0) > 0);
};
/* Home difficulty pill: one tap cycles Chill -> Baraat -> DHAMAKA.
   Junk/unknown settles on the default, Baraat. Persisted exactly as
   before (save.difficulty via setDifficulty). */
globalThis.BR.nextDifficulty = function (cur) {
  var order = ['chill', 'baraat', 'dhamaka'], i = order.indexOf(cur);
  return i < 0 ? 'baraat' : order[(i + 1) % order.length];
};
(function () {
  if (typeof document === 'undefined') return;
  var BR = globalThis.BR;
  var W = 540, H = 960;
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');

  var storage = null;
  try { storage = window.localStorage; } catch (e) { storage = null; }
  var save = BR.loadSave(storage);
  if (save.difficulty !== 'chill' && save.difficulty !== 'dhamaka') save.difficulty = 'baraat';
  if (!('lastRun' in save)) save.lastRun = null;
  var reduced = !!save.reducedMotion ||
    (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var audio = BR.createAudio();
  audio.setMuted(!!save.muted);
  var particles = BR.createParticles(reduced);
  var floaters = []; // {x,y,text,t,color,size}
  var shake = 0;
  var overHandled = false;   // applyRunToSave exactly once per run end
  var resumeGraceT = 0;      // 0.5s slow-mo after resume (see resumeGame)
  var pendingBlast = false;  // blast edge queued for the next stepGame
  var pendingBlastPhase = 0.5; // phase judged for that blast (press time)
  var toasts = []; // achievement/daily toasts, survive state swaps
  function toast(title, desc) { toasts.push({ title: title, desc: desc || '', t: 0 });
    if (toasts.length > 8) toasts.shift(); }
  function lastRunOf(stats) {
    return { distance: stats.distance || 0, banked: stats.banked || 0,
      coins: stats.coins || 0, maxLine: stats.maxLine || 0,
      venues: stats.venues || 0, daily: !!stats.daily,
      dateKey: stats.dateKey || null, city: stats.city || save.city,
      tier: stats.tier || null, character: stats.character || null };
  }
  function festivalNow() { try { return BR.festivalFor(BR.istDateKey(), save.festival) || null; }
    catch (e) { return null; } }

  function beatPhase() {
    if (audio && typeof audio.beatPhase === 'function') {
      try { var p = audio.beatPhase(); if (isFinite(p)) return ((p % 1) + 1) % 1; } catch (e) {}
    }
    return 0.5; // unknown phase = safely off-beat, never fake an on-beat
  }
  function beatPulse() {
    if (audio && typeof audio.beatPulse === 'function') {
      try { var p = audio.beatPulse(); if (isFinite(p)) return Math.max(0, Math.min(1, p)); } catch (e) {}
    }
    var ph = beatPhase();
    return Math.max(0, 1 - Math.min(ph, 1 - ph) / 0.25); // decay from the beat
  }

  function newState(params) {
    params = params || {};
    var tut = params.tutorial != null ? params.tutorial : !save.tutorialDone;
    var opts = { seed: params.seed != null ? params.seed
        : (Date.now() % 2147483647) >>> 0,
      tutorial: tut, difficulty: save.difficulty,
      daily: params.daily || null, city: save.city || 'mumbai',
      festival: festivalNow() };
    var s = BR.createGame(opts);
    BR.startRun(s, save, opts);
    s.difficulty = save.difficulty;
    s.showShop = false; s.shopTab = 'character'; s.shopMsg = null;
    s.shopFlash = null; s.shopShake = null; s.screen = null; s.toasts = toasts;
    if (BR.spawnAhead) BR.spawnAhead(s);
    return s;
  }
  var state = newState();
  state.mode = 'ready';
  if (save.lastRun) state.lastRun = save.lastRun;

  /* ---------- run lifecycle: start / restart / pause / resume / exit ---- */
  function startPlaying(daily) {
    audio.ensure();
    // Restart mid-run credits earned rewards once, same as exit (Play
    // from menu / Run Again from results: nothing uncredited to lose).
    if ((state.mode === 'playing' || state.mode === 'paused' || state.mode === 'revive') &&
        BR.shouldCreditRun(state.mode, overHandled, BR.runStats(state))) {
      creditRun(BR.runStats(state), true);
    }
    // guarantees the menu-selected difficulty and no stuck state, no reload.
    state = daily ? newState({ seed: BR.dailySeed(daily), tutorial: false, daily: daily })
      : newState();
    state.mode = 'playing';
    overHandled = false;
    resumeGraceT = 0;
    pendingBlast = false; pendingBlastPhase = 0.5;
    endDrag();
    audio.play('click');
  }

  function pauseGame() {
    if (state.mode !== 'playing') return false;
    var ok = (typeof BR.pauseGame === 'function') ? BR.pauseGame(state) : false;
    if (!ok && state.mode === 'playing') state.mode = 'paused'; // contract fallback
    if (state.mode === 'paused') { endDrag(); pendingBlast = false; pendingBlastPhase = 0.5; return true; }
    return false;
  }
  function resumeGame() {
    if (state.mode !== 'paused') return false;
    state.showHowTo = false;
    var ok = (typeof BR.resumeGame === 'function') ? BR.resumeGame(state) : false;
    if (!ok && state.mode === 'paused') state.mode = 'playing'; // contract fallback
    if (state.mode !== 'playing') return false;
    resumeGraceT = 0.5;
    last = performance.now();
    audio.play('click');
    return true;
  }
  function togglePause() {
    if (state.mode === 'playing') pauseGame();
    else if (state.mode === 'paused') resumeGame();
  }

  /* Exit to menu. Rewards semantics: already-earned run coins/missions/
     best are credited exactly once here if the run never reached game
     over (creditRun's once-flag); exiting from results ('over', already
     credited) or from the menu credits nothing again. lastRun is shown
     on the Stats screen either way; tutorialDone persists once bank + blast-teach window done. */
  function exitToMenu() {
    var mode = state.mode, stats = null;
    if (typeof BR.exitToMenu === 'function') {
      try { stats = BR.exitToMenu(state); } catch (e) { stats = null; }
    }
    if (!stats && typeof BR.runStats === 'function') {
      try { stats = BR.runStats(state); } catch (e) { stats = null; }
    }
    if (BR.shouldCreditRun(mode, overHandled, stats)) {
      creditRun(stats, true);
    } else {
      if (stats) {
        save.lastRun = lastRunOf(stats);
        if (stats.tutorialDone === true) save.tutorialDone = true; // bank + blast-teach window (logic runStats)
      }
      BR.persistSave(storage, save);
    }
    // Clean ready menu: fresh backdrop, lastRun re-attached. overHandled
    // stays set until startPlaying — a second exit cannot re-credit.
    state = newState();
    state.mode = 'ready';
    state.showHowTo = false;
    state.showShop = false; state.screen = null;
    state.coach = null;
    if (save.lastRun) state.lastRun = save.lastRun;
    resumeGraceT = 0;
    pendingBlast = false; pendingBlastPhase = 0.5;
    endDrag();
    audio.play('click');
  }

  function setDifficulty(name) {
    if (name !== 'chill' && name !== 'baraat' && name !== 'dhamaka') return;
    save.difficulty = name;
    state.difficulty = name;
    BR.persistSave(storage, save);
    audio.play('click');
  }

  /* ---------- sizing: fit 540x960, DPR cap 1.5 ---------- */
  var view = { w: W, h: H, t: 0, scale: 1, save: save, beatPulse: 0, beatPhase: 0.5, reducedMotion: reduced,
    pressedId: null, pressedAt: -9 };
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    canvas.style.width = Math.floor(W * scale) + 'px';
    canvas.style.height = Math.floor(H * scale) + 'px';
    canvas.width = Math.round(W * scale * dpr);
    canvas.height = Math.round(H * scale * dpr);
    view.scale = scale * dpr;
  }
  window.addEventListener('resize', resize);
  resize();

  function toLogical(ev) {
    var r = canvas.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width * W, y: (ev.clientY - r.top) / r.height * H };
  }

  /* ---------- input: relative one-thumb drag vs tap blast + keys ------- */
  var input = { steer: 0, targetX: null, blast: false, beatPhase: 0.5 };
  var drag = null; // {pointerId,startX,startY,startPlayerX,startT,moved}
  var keys = {};

  // phase: captured at pointerdown for taps; omitted (DHOL button /
  // Space) = judged right now, at press. Either way press-time.
  function queueBlast(phase) {
    if (state.mode !== 'playing') return;
    view.pressedId = 'blast'; view.pressedAt = performance.now() / 1000;
    pendingBlast = true;
    pendingBlastPhase = isFinite(phase) ? ((phase % 1) + 1) % 1 : beatPhase();
    // Pre-integration fallback feedback only: once logic owns the blast it
    if (typeof BR.dholBlast !== 'function') {
      audio.play('blast');
      BR.burst(particles, state.player.x, 700, 'blast');
    }
  }

/* ---------- coin shop (Baraat Bazaar) ------------------------------- */ function shopNow(){return performance.now()/1000;}
function shopSay(msg,kind){ state.shopMsg=msg;state.shopMsgKind=kind;state.shopMsgT=shopNow(); } function cardCentre(id){
var btns=BR.uiButtons?BR.uiButtons(state,view):[]; for(var i=0;i<btns.length;i++){
if(btns[i].id===id)return{x:btns[i].x+btns[i].w/2,y:btns[i].y}; } return{x:W/2,y:420}; }
function syncLook(){// menu hero/preview reflect the save immediately
if(typeof BR.loadout!=='function')return; try{ var lo=BR.loadout(save); state.character=lo.character;state.dholSkin=lo.dhol;
state.outfit=lo.outfit;state.shopTheme=lo.theme;state.loadout=lo; }catch(e){/* render falls back to save.shop directly */} }
function openShop(){ if(state.mode!=='ready'&&state.mode!=='over')return; state.showShop=true;
if(!state.shopTab)state.shopTab='character'; state.shopMsg=null; audio.play('click'); } function closeShop(){
state.showShop=false;state.shopMsg=null; syncLook(); audio.play('click'); } function buyShopItem(id){
var item=(typeof BR.shopItem==='function')?BR.shopItem(id):null; var res=(typeof BR.buyItem==='function')
?BR.buyItem(save,id):{ok:false,reason:'unavailable'}; var name=item?item.name:id; if(res.ok){
if(item&&item.cat!=='upgrade'&&typeof BR.equipItem==='function'){
BR.equipItem(save,id);// auto-equip fresh cosmetics/characters
} if(BR.checkAchievements){(BR.checkAchievements(save)||[]).forEach(function(a){
toast('Trophy: '+a.name,a.desc+'  +'+a.reward+' coins');});}
BR.persistSave(storage,save); syncLook(); state.shopFlash={id:id,t0:shopNow()};
var c=cardCentre((item&&item.cat==='upgrade'?'buy_':'equip_')+id); burst(c.x,c.y,'coin');burst(c.x,c.y-30,'confetti');
audio.play('coin');audio.play('gate'); if(item&&item.cat==='upgrade'){ shopSay(name+' upgraded to level '+res.level+'!','ok');
floater(c.x,c.y-56,'LEVEL '+res.level+'!','#FFB627',30); }else{ shopSay(name+' unlocked and equipped!','ok');
floater(c.x,c.y-56,'Unlocked!','#FFB627',32); } }else{ state.shopShake={id:id,t0:shopNow()};
audio.play('hit');// buzz: denied
if(res.reason==='insufficient-coins'){ var need=Math.max(1,(res.price||0)-Math.floor(save.coins||0));
shopSay('Need '+need+' more coins for '+name+'.','err'); }else if(res.reason==='max-level'){
shopSay(name+' is already at MAX level.','err'); }else if(res.reason==='already-owned'){
shopSay(name+' is already yours — tap Equip.','err'); }else{ shopSay('That item is not available right now.','err'); } } }
function equipShopItem(id){ var item=(typeof BR.shopItem==='function')?BR.shopItem(id):null;
var ok=(typeof BR.equipItem==='function')&&BR.equipItem(save,id); if(ok){ BR.persistSave(storage,save); syncLook();
state.shopFlash={id:id,t0:shopNow()}; var c=cardCentre('equip_'+id); burst(c.x,c.y-20,'petal'); audio.play('click');
shopSay((item?item.name:id)+' equipped!','ok'); }else{ state.shopShake={id:id,t0:shopNow()}; audio.play('hit');
shopSay('Buy it first, then equip it.','err'); } }function shareData(){ var stats=state.lastRun||save.lastRun||{};
return BR.shareCardData(stats,save,{dateKey:stats.dateKey||BR.istDateKey(),
daily:!!stats.daily,city:stats.city||save.city,character:stats.character}); }
function shareSaveImage(){ var data=shareData();
var cv=document.createElement('canvas'); cv.width=1080; cv.height=1350;
BR.drawShareCard(cv.getContext('2d'),1080,1350,data);
var name='baraat-run-'+data.dateKey+'.png';
function download(blob){ var a=document.createElement('a');
a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a);
a.click(); setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},400);
floater(W/2,760,'Card saved!','#7FE3D0',30); }
if(cv.toBlob){ cv.toBlob(function(blob){
if(!blob){ floater(W/2,760,'Could not make the card','#FF8FA3',28); return; }
try{ var file=new File([blob],name,{type:'image/png'});
if(navigator.canShare&&navigator.canShare({files:[file]})&&navigator.share){
navigator.share({files:[file],text:BR.shareText(data)}).catch(function(err){
// Cancelling the share sheet must not trigger a surprise download.
if(!err||err.name!=='AbortError')download(blob);});
return; } }catch(e){} download(blob); },'image/png'); }
else floater(W/2,760,'Image save not supported here','#FF8FA3',28);
audio.play('gate'); }
function shareCopyText(){ var txt=BR.shareText(shareData());
function done(){ floater(W/2,760,'Copied - paste it anywhere!','#7FE3D0',28); }
function failed(){ floater(W/2,760,'Copy failed - try SAVE IMAGE','#FF8FA3',28); }
if(navigator.share&&!navigator.clipboard){ navigator.share({text:txt}).then(done).catch(function(){}); }
else if(navigator.clipboard&&navigator.clipboard.writeText){
navigator.clipboard.writeText(txt).then(done).catch(failed); }
else failed(); audio.play('click'); }
function pressButton(id){ audio.ensure();
view.pressedId=id;view.pressedAt=shopNow();// render press feedback
if(id.indexOf('buy_')===0){if(state.showShop)buyShopItem(id.slice(4));return;}
if(id.indexOf('equip_')===0){if(state.showShop)equipShopItem(id.slice(6));return;} if(id.indexOf('city_')===0){ var cid=id.slice(5);
if(BR.equipCity&&BR.equipCity(save,cid)){ BR.persistSave(storage,save);
state.city=cid; audio.play('gate'); floater(W/2,760,'Welcome to '+
((BR.cityById(cid)||{}).name||cid)+'!','#FFB627',32); }
else{ audio.play('hit'); var cty=BR.cityById?BR.cityById(cid):null;
floater(W/2,760,'Bank '+(cty?cty.unlockBanked:0)+' dancers total to unlock','#FFF3D6',26); }
return; }
if(id.indexOf('shopTab_')===0){
if(state.showShop){state.shopTab=id.slice(8);state.shopMsg=null;audio.play('click');} return; } switch(id){
case'shop':openShop();break; case'shopBack':closeShop();break;
case'daily':case'city':case'stats':case'achievements':case'share':
state.screen=id;audio.play('click');break;
case'screenBack':state.screen=state.screen==='achievements'?'stats':null;audio.play('click');break;
case'dailyPlay':startPlaying(BR.istDateKey());break;
case'shareSave':shareSaveImage();break;
case'shareCopy':shareCopyText();break;
case'festivalCycle':{ var order=['auto','diwali','holi','monsoon','off'];
save.festival=order[(order.indexOf(save.festival||'auto')+1)%order.length];
state.festival=festivalNow(); BR.persistSave(storage,save); audio.play('click');
floater(W/2,760,'Festival: '+save.festival.toUpperCase(),'#FFB627',28); break; } case'start':startPlaying();break;
case'again':case'restart':startPlaying(state.daily?
(typeof state.daily==='string'?state.daily:BR.istDateKey()):null);break;
case'pause':pauseGame();audio.play('click');break; case'resume':resumeGame();break; case'exit':case'menu':exitToMenu();break;
case'blast':queueBlast();break; case'diffChill':setDifficulty('chill');break; case'diffBaraat':setDifficulty('baraat');break;
case'diffDhamaka':setDifficulty('dhamaka');break; case'difficulty':setDifficulty(BR.nextDifficulty(save.difficulty));break; case'revive':BR.revive(state);break;// 'revive' event drained next frame = sound once, not twice
case'skip':if(BR.declineRevive(state)){handleOver();drainEvents();}break;// decline = game over: credit rewards now, stepGame never runs again case'mute': save.muted=!save.muted;audio.setMuted(save.muted);
BR.persistSave(storage,save);audio.play('click'); break; case'howto':state.showHowTo=true;audio.play('click');break;
case'closeHowto':
// the pause overlay if paused, else the menu/results. Mode untouched.
state.showHowTo=false;audio.play('click'); break; } }  function buttonAt(p) {
    var btns = BR.uiButtons ? BR.uiButtons(state, view) : [];
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return b.id;
    }
    return null;
  }
  function hasButton(id) {
    var btns = BR.uiButtons ? BR.uiButtons(state, view) : [];
    for (var i = 0; i < btns.length; i++) if (btns[i].id === id) return true;
    return false;
  }

  canvas.addEventListener('pointerdown', function (ev) {
    ev.preventDefault();
    audio.ensure();
    var p = toLogical(ev);
    var id = buttonAt(p);
    if (state.mode === 'playing') {
      if (id === 'pause' || id === 'mute' || id === 'blast' || id === 'closeHowto') {
        pressButton(id); return;
      }
      if (drag) return; // one steering thumb at a time
      drag = {
        pointerId: ev.pointerId, startX: p.x, startY: p.y,
        startPlayerX: state.player.x, startT: performance.now(), moved: 0,
        beatPhase: beatPhase() // judged here if this resolves as a tap
      };
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}
      return;
    }
    if (id) { pressButton(id); return; }
    if (state.mode === 'paused' && !hasButton('resume')) resumeGame();
  });
  canvas.addEventListener('pointermove', function (ev) {
    if (!drag || ev.pointerId !== drag.pointerId || state.mode !== 'playing') return;
    var p = toLogical(ev);
    var dx = p.x - drag.startX, dy = p.y - drag.startY;
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    input.targetX = drag.startPlayerX + dx * 1.15; // relative one-thumb steer
  });
  function endDrag() { drag = null; input.targetX = null; }
  canvas.addEventListener('pointerup', function (ev) {
    if (!drag || ev.pointerId !== drag.pointerId) return;
    var wasDrag = drag;
    endDrag();
    var tapPhase = BR.tapBeatPhase(wasDrag.beatPhase, wasDrag.moved,
      performance.now() - wasDrag.startT);
    if (state.mode === 'playing' && tapPhase !== null) queueBlast(tapPhase);
  });
  canvas.addEventListener('pointercancel', function (ev) {
    if (drag && ev.pointerId === drag.pointerId) endDrag(); // never a blast
  });
  canvas.addEventListener('pointerleave', function (ev) {
    if (drag && ev.pointerId === drag.pointerId && !ev.buttons) endDrag();
  });

  window.addEventListener('keydown', function (ev) {
    keys[ev.key] = true;
    var k = ev.key;
    if (k === ' ' || k === 'Spacebar') {
      ev.preventDefault(); // no page scroll
      if (ev.repeat) return;
      audio.ensure();
      if (state.showShop || state.screen) { /* menu screen open */ }
      else if (state.mode === 'playing') queueBlast();
      else if (state.mode === 'ready' || state.mode === 'over') startPlaying();
      else if (state.mode === 'paused') resumeGame();
      else if (state.mode === 'revive') pressButton('revive');
    } else if (k === 'Enter') {
      if (ev.repeat) return;
      audio.ensure();
      if (state.showShop || state.screen) { /* menu screen open */ }
      else if (state.mode === 'ready' || state.mode === 'over') startPlaying();
      else if (state.mode === 'paused') resumeGame();
      else if (state.mode === 'revive') pressButton('revive');
    } else if (k === 'Escape' || k === 'p' || k === 'P') {
      if (state.showHowTo) state.showHowTo = false;
      else if (state.screen) state.screen = state.screen === 'achievements' ? 'stats' : null;
      else if (state.showShop) closeShop();
      else togglePause();
    } else if (k === 'm' || k === 'M') {
      pressButton('mute');
    } else if (k === 'h' || k === 'H') {
      if (state.mode !== 'playing' && !state.showShop) state.showHowTo = !state.showHowTo;
    }
  });
  window.addEventListener('keyup', function (ev) { keys[ev.key] = false; });

  document.addEventListener('visibilitychange', function () {
    if (audio.setHidden) audio.setHidden(document.hidden); // menu groove stops too
    if (document.hidden) pauseGame(); // auto-pause via BR.pauseGame if present
    last = performance.now();
  });
  window.addEventListener('blur', function () {
    keys = {}; endDrag(); pauseGame();
  });

  /* ---------- events -> audio / particles / floaters ------------------- */
  function floater(x, y, text, color, size, world) {
    text = String(text || '').replace(/[\u2600-\u27BF\uFE0F\uD83C-\uDBFF\uDC00-\uDFFF]/g, '')
      .replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (floaters.length > 14) floaters.shift();
    floaters.push({ x: x, y: y, text: text, t: 0, color: color || '#FFF3D6', size: size || 30, world: !!world, life: world ? 0.9 : 1.25 });
  }
  function burst(x, y, kind) { try { BR.burst(particles, x, y, kind); } catch (e) {} }
  // Events carry only {type,x,y,text,amount} (+kind/level/onBeat if logic
  // adds them); derive kind from text so audio gets its params either way.
  function kindOf(g, gate) {
    if (g.kind) return g.kind;
    var t = g.text || '';
    if (/CHAI/i.test(t)) return 'chai';
    if (/DJ/i.test(t)) return 'dj';
    if (/SHIELD/i.test(t)) return 'shield';
    if (/COINS AT VENUE/i.test(t)) return 'coins';
    if (/DANCERS/i.test(t)) return 'dancers';
    if (/MAGNET|GARLAND/i.test(t)) return gate ? 'magnet' : 'garland';
    return gate ? 'dancers' : 'garland';
  }
  var SFX_PRIORITY = { bank: 0, over: 1, blast: 2, hit: 3, revive: 4, tier: 5,
    gate: 6, shield: 7, pickup: 8, onbeat: 9, join: 10, wah: 11 };
  function drainEvents() {
    var groups = BR.coalesceEvents(state.events || []);
    state.events = [];
    groups.sort(function (a, b) {
      return (SFX_PRIORITY[a.type] != null ? SFX_PRIORITY[a.type] : 12) -
             (SFX_PRIORITY[b.type] != null ? SFX_PRIORITY[b.type] : 12);
    });
    var sfx = 0; // cap simultaneous SFX per frame; visuals still show
    function play(name, opt) { if (sfx < 4) { sfx++; audio.play(name, opt); } }
    var px = state.player ? state.player.x : W / 2;
    groups.forEach(function (g) {
      var e = g.evs[0];
      var sp = (typeof e.x === 'number' && typeof e.y === 'number')
        ? BR.worldToScreen(state, e.x, e.y) : { x: W / 2, y: 420 };
      switch (g.type) {
        case 'join': { // N joins = one pitched sound + <=3 bounded bursts
          play('join', { n: state.line.length, amount: g.count, count: g.count, line: state.line.length });
          var step = Math.max(1, Math.floor(g.evs.length / 3));
          for (var i = 0; i < g.evs.length; i += step) {
            var jp = BR.worldToScreen(state, g.evs[i].x, g.evs[i].y);
            burst(jp.x, jp.y, 'petal');
          }
          if (g.text) floater(sp.x, sp.y - 40, g.text, '#FFB627', 30, true);
          break;
        }
        case 'hit': // hit+shed coalesced; silent when a shield absorbed it
          if (!g.silent) {
            play('hit', { amount: g.amount });
            burst(sp.x, sp.y, 'splash'); burst(sp.x, sp.y, 'dust');
            if (!reduced) shake = Math.min(shake + 7, 10);
          }
          if (g.text) floater(sp.x, sp.y - 50, g.text, '#FFF3D6', 30, true);
          break;
        case 'bank': { // venue+bank+coin+street = ONE celebration/sound
          play('bank', { amount: g.amount, coins: g.coinAmount, street: g.streetAmount });
          var big = g.amount >= 15;
          burst(W / 2, 300, 'firework');
          burst(W / 2 - 130, 380, 'confetti');
          burst(W / 2 + 130, 380, 'coin');
          if (big) {
            burst(W / 2, 240, 'confettiRain'); burst(W / 2, 340, 'ring');
            if (!reduced) shake = Math.min(shake + 5, 9);
          }
          floater(W / 2, 330, g.text || ('+' + g.amount + ' banked!'), '#FFB627', big ? 38 : 30);
          if (g.streetAmount) floater(W / 2, 250, 'STREET ' + g.streetAmount, '#7FE3D0', 34);
          // First bank = tutorial core loop learned: persist immediately,
          // not only at game over (a quit here must not replay tutorial).
          if (!save.tutorialDone && state.tutorial && state.tutorial.active &&
              BR.runStats && BR.runStats(state).tutorialDone) {
            save.tutorialDone = true; BR.persistSave(storage, save);
          }
          break;
        }
        case 'street': // standalone (no bank): visual only, no 2nd celebration
          floater(W / 2, 250, g.text || ('Street ' + g.amount), '#7FE3D0', 34);
          break;
        case 'pickup':
          if (!g.silent) {
            play('pickup', { kind: kindOf(g, false), amount: g.amount });
            burst(sp.x, sp.y, kindOf(g, false) === 'chai' ? 'heart' : 'petal');
          }
          if (g.text && !g.silent) floater(sp.x, sp.y - 44, g.text, '#7FE3D0', 30, true);
          break;
        case 'shield':
          if (!g.silent) play('shield', { kind: 'shield', amount: g.amount });
          burst(px, 700, 'ring'); burst(sp.x, sp.y, 'spark');
          if (!g.silent) floater(px, 620, g.text || 'SHIELD!', '#4CC9F0', 32);
          break;
        case 'blast': // onbeat folded in: blast accent carries it
          play('blast', { amount: g.amount, onBeat: g.onBeat });
          burst(sp.x, sp.y, 'blast'); burst(sp.x, sp.y, 'ring');
          if (!reduced) shake = Math.min(shake + 3, 8);
          if (g.onBeat) {
            burst(px, 700, 'spark');
            floater(px, 610, 'ON BEAT!', '#FFB627', 36);
          } else if (g.text) floater(sp.x, sp.y - 60, g.text, '#FFB627', 30, true);
          break;
        case 'onbeat': // standalone only (blast case folds it in above)
          play('onbeat', { amount: g.amount, combo: (state.player && state.player.onBeatStreak) || 1 });
          burst(px, 700, 'spark'); burst(px, 700, 'ring');
          floater(px, 610, g.text || 'ON BEAT!', '#FFB627', 36);
          break;
        case 'gate':
          play('gate', { kind: kindOf(g, true), amount: g.amount });
          burst(sp.x, sp.y, 'confetti'); burst(sp.x, sp.y, 'spark');
          floater(sp.x, sp.y - 50, g.text || 'GATE!', '#7FE3D0', 32, true);
          break;
        case 'combo':
          if (g.text) floater(sp.x, sp.y - 56, g.text, '#FFB627', 30, true);
          break;
        case 'tier':
          play('tier', { level: g.level || g.amount || 1, amount: g.amount });
          burst(W / 2, 300, 'confettiRain'); burst(px, 700, 'ring');
          floater(W / 2, 300, g.text || 'FULL BARAAT!', '#EF476F', 40);
          break;
        case 'wah': // nearmiss+wah coalesced
          play('wah', { n: g.amount || (state.player && state.player.nearCombo) || 1, amount: g.amount });
          if (g.text) floater(sp.x, sp.y - 56, g.text, '#FFB627', 30, true);
          break;
        case 'coin': // standalone coin: visual only (bank coin folded in)
          burst(sp.x, sp.y, 'coin');
          if (g.text) floater(sp.x, sp.y - 40, g.text, '#FFB627', 24, true);
          break;
        case 'revive':
          play('revive', { amount: g.amount });
          burst(W / 2, 620, 'confetti');
          break;
        case 'over': play('over', { amount: g.amount }); break;
        default: break; // coach etc: banner is render's job
      }
    });
  }

  /* Credit a finished/abandoned run exactly once (overHandled once-flag,
     reset only by startPlaying). Shared by game over, decline-revive
     and exit-to-menu so no path loses or double-pays rewards. */
  function creditRun(stats, voluntary) {
    if (overHandled) return false;
    overHandled = true;
    var prevBest = save.best ? { distance: save.best.distance || 0,
      banked: save.best.banked || 0, line: save.best.line || 0 } : null;
    var dailyRes = null, extraCoins = 0;
    if ((stats.daily || stats.dateKey) && BR.recordDailyResult &&
        BR.dailyCounts(stats, voluntary)) {
      try { dailyRes = BR.recordDailyResult(save, stats,
        stats.dateKey || BR.istDateKey()); } catch (e) { dailyRes = null; }
      if (dailyRes && dailyRes.bonus > 0) {
        extraCoins += dailyRes.bonus;
        save.coins = (save.coins || 0) + dailyRes.bonus;
        if (save.stats) save.stats.totalCoinsEarned =
          (save.stats.totalCoinsEarned || 0) + dailyRes.bonus;
        toast('Daily mission done!', '+' + dailyRes.bonus + ' coins - streak ' +
          dailyRes.streak + (dailyRes.freezeUsed ? ' (freeze saved it)' : ''));
      } else if (dailyRes && dailyRes.streak > 1) {
        toast('Daily streak ' + dailyRes.streak + '!',
          dailyRes.isBest ? 'New daily best!' : 'Come back tomorrow');
      }
    }
    var res = BR.applyRunToSave(save, stats);
    (res.achievements || []).forEach(function (a) {
      extraCoins += a.reward || 0;
      toast('Trophy: ' + a.name, a.desc + '  +' + a.reward + ' coins'); });
    res.coinsExtra = extraCoins; // results COINS EARNED tells the truth
    state.lastResults = BR.lastResultsFor(prevBest, stats, res);
    state.lastRun = stats;
    save.lastRun = lastRunOf(stats);
    if (stats.tutorialDone === true) save.tutorialDone = true;
    BR.persistSave(storage, save);
    return true;
  }
  function handleOver() { return creditRun(BR.runStats(state)); }

  /* ---------- loop ------------------------------------------------------ */
  var last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    view.t = now / 1000;
    view.save = save;
    view.beatPulse = beatPulse();
    view.beatPhase = beatPhase();

    input.steer = (keys.ArrowLeft || keys.a || keys.A ? -1 : 0) +
                  (keys.ArrowRight || keys.d || keys.D ? 1 : 0);
    if (input.steer !== 0) input.targetX = null;
    input.blast = pendingBlast;
    // A queued blast carries its press-time phase; otherwise live phase.
    input.beatPhase = pendingBlast ? pendingBlastPhase : view.beatPhase;
    pendingBlast = false;

    var simDt = dt;
    if (state.mode === 'playing' || state.mode === 'revive') {
      if (resumeGraceT > 0) { // resume grace slow-mo, real-time countdown
        resumeGraceT = Math.max(0, resumeGraceT - dt);
        simDt = dt * 0.35;
      }
      BR.stepGame(state, simDt, input);
      input.blast = false; // edge consumed by exactly one step
      if (state.mode === 'over') handleOver();
    }
    BR.ageToasts(toasts, dt);
    drainEvents();
    audio.update(state, state.mode === 'paused' ? 0 : dt);
    // World scroll (px/s on screen): particles/world floaters inherit it
    // simDt/dt folds in resume slow-mo; stopped modes scroll 0.
    var scrollVel = (state.mode === 'playing' && state.player && dt > 0)
      ? (state.player.speed || 0) * (simDt / dt) : 0;
    BR.updateParticles(particles, dt, scrollVel);
    for (var i = floaters.length - 1; i >= 0; i--) {
      var fl = floaters[i];
      fl.t += dt; fl.y += ((fl.world ? scrollVel : 0) - 46) * dt;
      if (fl.t > fl.life) floaters.splice(i, 1);
    }
    shake = Math.max(0, shake - 34 * dt);

    ctx.setTransform(view.scale, 0, 0, view.scale, 0, 0);
    if (shake > 0.2 && !reduced) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    }
    BR.render(ctx, state, save, view);
    BR.drawParticles(ctx, particles);

    ctx.textAlign = 'center';
    for (var j = 0; j < floaters.length; j++) {
      var f = floaters[j];
      ctx.globalAlpha = Math.max(0, 1 - f.t / (f.life || 1.25));
      ctx.font = '800 ' + f.size + 'px system-ui, sans-serif';
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(29,53,87,.85)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    if (state.mode === 'paused' && !state.showHowTo && !hasButton('resume')) {
      ctx.fillStyle = 'rgba(20,38,63,.72)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#FFF3D6';
      ctx.font = '800 44px system-ui, sans-serif';
      ctx.fillText('Paused', W / 2, H / 2 - 10);
      ctx.font = '600 24px system-ui, sans-serif';
      ctx.fillText('Tap to keep dancing', W / 2, H / 2 + 36);
    }
    if (resumeGraceT > 0 && state.mode === 'playing') {
      ctx.globalAlpha = Math.min(1, resumeGraceT / 0.5);
      ctx.fillStyle = '#FFF3D6';
      ctx.font = '800 34px system-ui, sans-serif';
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(29,53,87,.85)';
      ctx.strokeText('Get ready…', W / 2, 300);
      ctx.fillText('Get ready…', W / 2, 300);
      ctx.globalAlpha = 1;
    }
  }
  requestAnimationFrame(frame);
  if (/^https?:$/.test(window.location.protocol) && 'serviceWorker' in navigator) {
    try { navigator.serviceWorker.register('sw.js').catch(function () {}); } catch (e) {}
  }
})();
if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.BR;
