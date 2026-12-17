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

## V2 CONTRACT (Phase 3 — all agents code to this)
Modes: 'ready'|'playing'|'paused'|'revive'|'over'. Logic APIs added:
BR.pauseGame(state)->bool (playing->paused), BR.resumeGame(state)->bool,
BR.exitToMenu(state)->stats|null (any mode->ready, sets state.lastRun=runStats, clears coach/showHowTo, no extra banking),
BR.dholBlast(state,beatPhase)->bool, BR.comboTier(state)->{level,name,mult},
BR.difficultyProfile(name)->profile. stepGame input: {steer,targetX,blast,beatPhase}
(beatPhase 0..1, 0=on beat; on-beat if phase<0.12 or >0.88; blast also via input.blast edge).
State additions: difficulty ('chill'|'baraat'|'dhamaka', default 'baraat'), street (1+venues),
lastRun, player:{shieldT,blastCd,blastCdMax,combo,comboT,onBeatStreak}, stats:{blasts,onBeats,gates,ch
oiceGates,nearMisses...}. Line dancer: {color,phase,x,y,kind,value,scale}.
Entities v2: dancer kind normal|kid|aunty|vip|uncle; obstacle kind puddle|barricade|cow|scooter|barrel|shifter
(moving: baseX,amp,freq,phase,vx; logic updates x=baseX+sin(time*freq+phase)*amp, scooter vx crossing);
pickup kind garland|chai|dj|shield; type 'gate' kind dancers|coins|magnet|shield with pairId,side(-1|1),w,h
(steer through one side applies only that side, pair consumed); venue as before.
Events v2: blast,onbeat,gate,shield,street,combo,tier + v1 events.
Combo: player.combo increments near-miss/on-beat/gate, comboT window decays; tiers by line+combo:
Warm-up / Baraat / Full Baraat / DHAMAKA with coin mult. Street=venues+1, theme=(street-1)%4
(day,golden,dusk,night) for render; event street on bank. Difficulty profiles scale
speed/moodDrain/density/shed: chill 0.85/0.8/0.8, baraat 1/1/1 (new harder curve), dhamaka 1.15/1.25/1.25.
Audio instance adds beatPhase()->0..1 (0=on beat), beatPulse()->0..1 decay for arm sync,
play('blast'|'gate'|'shield'|'tier'). Particles add kinds blast,ring,dust,confettiRain,spark.
Render buttons ids v2: start,again,menu,exit,pause,resume,restart,revive,skip,mute,howto,closeHowto,
diffChill,diffBaraat,diffDhamaka,blast (on-screen blast button bottom-right, thumb-safe).
Paused overlay + ready menu (Play/HowTo/Sound/difficulty/best/coins/missions/lastRun) + results Menu button.
Main: tap (short, minimal move) or Space or blast button = blast edge with audio.beatPhase();
drag still steers (distinguish tap vs drag by movement/time); Esc/P pause toggle; visibilitychange
auto-pause via BR.pauseGame; exit/restart/resume dispatch; difficulty persisted in save.difficulty.
Save v1 compat: loadSave defaults difficulty='baraat', lastRun=null if absent; never break old saves.
Bundle gate v2: <250KB. No external URLs/assets/fonts. Reduced-motion respected everywhere.

## SHOP CONTRACT (Phase 3 add-on, Pratik request)
Coins only, no real money/ads. Catalogue in config: BR.SHOP_ITEMS=[{id,cat:'character'|'dhol'|'outfit'|'theme'|'upgrade',name,desc,price,perk,maxLevel?}]
Characters >=5: classic(starter,owned), dj, groom, queen, bhangra — distinct render outfit/accessory + small perk.
Cosmetics: dhol skins, dancer outfit pack, street themes. Upgrades leveled price rises:
magnet, mood, blast, revive, coin (ids upMagnet,upMood,upBlast,upRevive,upCoin).
Save: save.shop={owned:[ids],equipped:{character,dhol,outfit,theme},upgrades:{magnet:0,mood:0,blast:0,revive:0,coin:0}}
v1/v2 saves default owned=[classic + starter cosmetics], equipped classic etc. Defensive sanitize.
APIs (save.js): BR.buyItem(save,id)->{ok,reason,price,level} deducts coins, grants/levels, rejects broke/maxed/owned-cosmetic;
BR.equipItem(save,id)->bool (owned cosmetic/character only); BR.shopItem(id); BR.upgradePrice(save,id)->next price|null;
BR.loadout(save)->{character,dhol,outfit,theme,upgrades,perks:{magnetR,moodMult,blastCdMult,revives,coinMult,joinR}}.
Logic: startRun reads save.shop via BR.loadout if present, applies perks/upgrades (magnet radius, mood drain,
blast cooldown, extra revives count, coin bonus) without breaking fairness/difficulty (small % only).
Render/main: shop screen from menu+results, button ids shop, shopBack, buy:<id> encoded as id 'buy_<itemId>',
equip_<itemId>; grid cards icon/preview+name+price+state, coin balance visible, back button. Equipped
character/dhol/outfit/theme visibly render in game. Results shows coins earned + Shop button.
Economy: first character ~3-5 runs of coins, top items stretch; prices documented in README.

## V2 FINAL (Phase 3 complete, supersedes v1 numbers above)
Dist 240.6KB single offline file (build tokenizer strips comments/whitespace,
strings/regex preserved, vm syntax-checked), gate 250KB. Tests 110/110 incl.
10,000-chunk fairness fuzz. Line cap 30, shed 20%, blast joins 6, bank mult
cap 7.5, particles cap 220, shop 21 items, ghosts cap 30, HUD <=162px.
Anti-slop passes 1+2 logged in SWARM-STATUS.md with weakest-5 + fixes.
