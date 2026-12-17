# Baraat Run — Architecture Contract (Phase 2 swarm)
All modules: plain JS, attach to global `BR` (`globalThis.BR = globalThis.BR || {}`), end with
`if (typeof module !== 'undefined' && module.exports) module.exports = BR;`
No DOM access except main.js/render.js/audio.js/particles draw. No external URLs/fonts/assets.
Build concatenates in order: config, rng, collide, save, spawn, logic, particles, audio, render, main.

## Coordinates
Logical portrait 540x960. Street x in [46,494] (playable), player x clamped [70,470].
World y = distance along street in px, increases as you run. Player screen y fixed 700.
`BR.worldToScreen(state,x,y)` -> {x, y: 700-(y-state.player.y)} (defined in logic.js).
Distance metres = player.y/50.

## State (BR.createGame({seed,tutorial}) / BR.startRun(state,save,{tutorial}))
mode: 'ready'|'playing'|'revive'|'over' ; time (s in run); seed; rng
player: {x,y,speed,mood(0..100),invuln,magnetT,djT,coins,banked,venues,nearCombo,bestCombo}
line: [{color,phase,x,y}] dancers, index0 nearest head. trail: [{x,y,d}] recorded head path, d=cumulative dist.
entities: [{id,type,x,y,r,w,h,kind,taken,phase,color}] type: 'dancer'|'obstacle'(kind puddle|barricade|cow)|'pickup'(kind garland|chai|dj)|'venue'
events: [{type,x,y,text,amount}] drained by main. types: join,shed,hit,bank,pickup,nearmiss,venue,revive,over,coach,wah,coin
tutorial: {active, done} ; coach: string|null (current banner)
spawnY: next world y to spawn to; nextVenueY; chunkIndex; reviveUsed; reviveT; overReason;
stats: {joined,shed,maxLine,nearMisses,bankedBest}
showHowTo: bool (UI)

## APIs
- config.js: BR.CONFIG {W,H,STREET_L,STREET_R,PLAYER_SCREEN_Y,SPEED0,SPEED_MAX,MOOD_DRAIN,
  VENUE_GAP:[min,max] px, DANCER_SPACING, COLORS:{marigold,chilli,cream,teal,indigo,...}, PALETTE:[dancer colors]}
- rng.js: BR.createRng(seed)->{next(),range(a,b),int(a,b),pick(arr),chance(p)} mulberry32, deterministic.
- collide.js: BR.circleHit(ax,ay,ar,bx,by,br); BR.entityHitbox(e)->{x,y,r} shrunk/forgiving (cow wider);
  BR.sampleTrail(trail, distBehind)->{x,y} position that far behind head along recorded path.
- save.js: BR.SAVE_KEY='baraat-run-save-v1'; BR.defaultSave(); BR.loadSave(storage) defensive/versioned;
  BR.persistSave(storage,save); BR.MISSIONS=[{id,text,target,metric}...>=9];
  BR.activeMissions(save)->3; BR.applyRunToSave(save,stats)->{completed:[mission...],coinsEarned}
  save shape: {v:1,best:{distance,banked,line},coins,runs,missions:{id:progress},doneMissions:[],muted,reducedMotion,tutorialDone}
- spawn.js: BR.tutorialEntities()->entities[] scripted (first dancer ~4s ahead at speed0, row of 5 S-curve,
  puddle, venue at ~35s i.e. y≈SPEED0*35, then barricade wide gap + dj pickup);
  BR.tutorialCoach(state)->string|null by player.y/time;
  BR.makeChunk(rng,chunkIndex,y0,difficulty)->{entities,height} seeded patterns, guaranteed gap;
  BR.validateChunk(entities,y0,height)->bool (exists x-path through chunk avoiding obstacle hitboxes,
  discretised grid BFS/step check); BR.spawnAhead(state) fills entities to player.y+1400, places venues
  every VENUE_GAP, prunes behind. Difficulty: sawtooth by distance bands in spawn (rest beats).
- logic.js: BR.createGame, BR.startRun, BR.stepGame(state,dt,input{steer,targetX}), BR.revive(state),
  BR.declineRevive(state), BR.worldToScreen, BR.lineMultiplier(state)->1+floor(line/5) capped,
  BR.runStats(state)->{distance,banked,coins,maxLine,nearMisses,venues,joined}
  Rules: auto-run speed ramps SPEED0->SPEED_MAX sawtooth-ish; drag targetX eased, steer keys move x;
  dancers within magnet/head radius join (event join, +mood small); trail recorded every ~6px;
  followers positioned via sampleTrail((i+1)*DANCER_SPACING); head vs obstacle: shed min(3,line) dancers
  (tutorial: shed max2, never die, mood locked>=50 in first 60s), invuln 1.5s, event hit/shed;
  line-vs-obstacle: follower touching obstacle sheds that dancer only (check every other follower, forgiving r);
  cow: obstacle kind cow, head hit = shed+push x away, followers naturally split via path;
  venue crossing: bank all line -> coins += line*multiplier, banked+=line, mood=100, line=[], fireworks
  event bank amount=line, venues++, nextVenueY set, brief speed ease; empty line at venue still +mood, small coins;
  mood drains MOOD_DRAIN/s (paused in tutorial first 60s), chai +35, garland magnet 8s, dj zone: speed+15%
  & join radius up 6s; near-miss: obstacle passes head within near band without hit -> combo++, event wah
  every combo>=2 text 'WAH! xN', coins+=combo; run end: (line empty && head hit && !tutorialGrace) or
  mood<=0 -> if !reviveUsed mode='revive', reviveT=5 else mode='over', event over.
  BR.revive: line gets 5 dancers, mood=60, invuln=2.5, mode='playing', reviveUsed=true.
  stepGame only advances in 'playing' (revive counts down reviveT, expiry -> over).
- particles.js: BR.createParticles(reducedMotion)->pool; BR.burst(pool,sx,sy,kind) kinds petal,firework,
  coin,splash,confetti,heart; BR.updateParticles(pool,dt); BR.drawParticles(ctx,pool). Cap 140 pooled.
- audio.js: BR.createAudio()->{ensure(),setMuted(m),play(name,opt),update(state,dt),muted}
  WebAudio synth only, lazy ctx on ensure (first tap), master gain, dhol loop scheduler while playing
  (layer intensity by line length), names: join,hit,bank,pickup,wah,over,revive,click,venue.
  All guarded try/catch, no-op if no AudioContext (Node tests).
- render.js: BR.render(ctx,state,save,view{w,h,t}) draws street/buildings/bunting scrolling, entities,
  cow, venue gate, dancers (colourful, bobbing, arms), dhol player hero, HUD (mood bar, line count xMult,
  coins, distance, pause/mute icons drawn), coach banner, ready screen (game visible + title + big
  TAP TO RUN), revive countdown overlay, results screen (banked/distance/best/coins/missions, RUN AGAIN
  biggest), how-to overlay if state.showHowTo. BR.uiButtons(state,view)->[{id,x,y,w,h,label}] in logical
  coords; ids: start,again,revive,skip,mute,howto,closeHowto. Palette per CONFIG.COLORS; chilli=hazard only.
- main.js (coordinator): canvas resize/DPR cap 1.5, pointer drag -> targetX, keys, buttons dispatch,
  rAF loop dt clamp 1/30, event drain -> audio/particles/floaters, pause on visibilitychange,
  save load/persist at run end + settings, restart without reload.
- tools/build.js (coordinator): concat src modules into dist/index.html from src/index.html template
  (placeholder /*__BARAAT_JS__*/), print size, fail if external http(s):// asset refs or >200KB.
