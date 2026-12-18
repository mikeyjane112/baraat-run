# Baraat Run — Architecture Contract (Phase 2 swarm)
All modules: plain JS, attach to global `BR` (`globalThis.BR = globalThis.BR || {}`), end with
`if (typeof module !== 'undefined' && module.exports) module.exports = BR;`
No DOM access except main.js/render.js/audio.js/particles draw. No external URLs/fonts/assets.
Build concatenates in order: config, rng, collide, save, spawn, logic, particles, dholloop, audio, render, main.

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
- audio.js: BR.createAudio()->{ensure(),setMuted(m),play(name,opt),update(state,dt),muted,beatPhase(),beatPulse(),sampleState()}
  Real dhol sample loop (dholloop.js) + synth fallback/layers, lazy ctx on ensure (first tap), master gain, scheduler while playing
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

## V3 CONTRACT (Phase 4 — GET USERS; all agents code to this)
New module src/meta.js (build order after save, before spawn): pure, no DOM creation.
- BR.istDateKey(date)->'YYYY-MM-DD' in Asia/Kolkata (UTC+5:30 fixed offset, no tz db).
- BR.dailySeed(dateKey)->uint32 deterministic hash; BR.dailyMission(dateKey)->{id,text,metric,target}
  deterministic from date. BR.dailyInfo(save,nowDate)->{dateKey,seed,streak,freezeAvailable,
  best:{dateKey,banked,coins,distance}|null,playedToday,mission,nextInMs}.
- BR.recordDailyResult(save,result,dateKey)->{streak,freezeUsed,isBest,missionDone,bonus}
  result={banked,coins,distance}; streak: consecutive IST days, 1 freeze per ISO week auto-applied
  on a single missed day; same-day replay updates best only, no streak/bonus double-count.
  Daily mission bonus coins credited once/day by caller via return.bonus (meta does not mint twice).
- BR.festivalFor(dateKey,override)->{id:'diwali'|'holi'|'monsoon',name,tagline}|null; override
  'auto'|'off'|festival id. Season windows data-driven (approx festival dates 2026-28 + monsoon
  Jun15-Sep15); honest "season" labelling.
- BR.shareCardData(stats,save,opts{dateKey,daily})->{banked,coins,distance,maxLine,tier,character,
  city,dateKey,daily,headline}; BR.shareText(data)->string; BR.drawShareCard(ctx,W,H,data)
  draws 1080x1350 card in game style with plain canvas calls only (testable with stub ctx),
  no emoji, no external assets. Main owns canvas creation/download/WebShare/clipboard.
Config: BR.CITIES=[{id,name,unlockBanked,signs[],sky,accent,emphasis}] Mumbai(0),Delhi,Jaipur,
Kolkata,Bengaluru — unlock by save.stats.totalBanked; emphasis = obstacle kind spawn weights.
BR.ACHIEVEMENTS=[{id,name,desc,metric,target,reward}] >=10.
Save additions (defensive defaults, v1/v2 migrate): save.stats={totalBanked,totalCoinsEarned,
totalCoinsSpent,playtimeSec,bestLine,cowNearMisses,onBeats,blasts}; save.history=[top5
{dateKey,distance,banked,coins,maxLine,tier,city,daily}]; save.city='mumbai';
save.achievements={unlocked:{id:dateKey}}; save.daily={lastDate,streak,freezeWeek,best,missionDate,plays};
save.festival='auto'. APIs: BR.cityById(id), BR.cityUnlocked(save,id), BR.equipCity(save,id)->bool,
BR.checkAchievements(save)->[newly unlocked...] (credits reward coins once, uses stats/shop/daily),
BR.achievementProgress(save). applyRunToSave extended: updates stats/history/best, returns
{completed,coinsEarned,achievements:[...]} — exactly-once semantics preserved by caller.
Logic: startRun opts {seed,daily,city,festival} stored on state; runStats adds tier name, city,
daily, cowNearMisses, onBeats, blasts, playtime. City emphasis passed via state to spawn weights.
Spawn: seeded chunks already deterministic given seed; daily uses seed=dailySeed + tutorial off.
Render: state.screen null|'daily'|'city'|'stats'|'achievements'|'share' (showShop/showHowTo keep
working); buttons daily,city,stats,achievements,share,shareSave,shareCopy,screenBack,city_<id>,
festivalCycle; menu shows Daily (streak), City name, festival banner when active; results shows
Share + daily-best comparison when state.daily; achievement toast queue state.toasts drawn eased.
City palette/signs theme the street; festival overlay particles/palette accents, reduced-motion safe.
Main: wires screens/buttons, daily start (seed+dateKey, no tutorial), recordDailyResult+bonus once
at run end, share PNG download + navigator.share files if available + clipboard fallback,
festival cycle persist, achievement toasts from applyRun result, SW registration only http(s).
Distribution files (not in dist bundle): manifest.webmanifest, icon.svg, sw.js (cache-first,
versioned), .github/workflows/pages.yml (build, copy pwa files into dist, deploy Pages),
docs/STORE-LISTING.md, docs/REEL-KIT.md. Bundle gate: <450KB (Phase 6, real dhol embedded; was <280KB in v3), 0 external refs in dist.

## V3 FINAL (Phase 4 complete)
Dist 276.6KB single offline file (gate 280KB; slim tokenizer operator-spacing
+ regex/division guard), 0 external refs. Tests 154/154 incl. 10k fairness
fuzz, daily determinism/streak/freeze, share card, city/achievements,
save migration, festival windows, distribution validity, pass-3 regressions.
Daily mission bonus 100 once/day; cities unlock 0/100/250/500/900 total
banked; 12 achievements; PWA manifest/icon.svg/sw.js (cache baraat-run-v3,
bump per release) + Pages workflow + store/reel docs — files only, nothing
published. Anti-slop pass 3 logged in SWARM-STATUS.md.

## Phase 6 — real dhol sample (2026-12-18)
Groove bed = embedded excerpt of "DHOL BEAT.wav" (Johnny Kalsi / The
Dhol Foundation, CC BY 3.0; AUDIO-CREDITS.md + How to Play footer).
src/dholloop.js (generated by tools/make-dholloop.js) base64-embeds the
4-bar wrap loop time-stretched to 162 BPM native (loopDur 5.9259s,
16 matra, wrapHead 0.10865s trimmed after decode, dhaOffset 0.138s =
beatPhase 0) + dha/tilli/dagga one-shots. audio.js decodes once on
ensure() (synth groove until ready; decode failure = synth forever),
quantises loop start to the scheduler grid (resume restarts at the
recorded offset and rebases the grid to the next dha), tracks tempo
via playbackRate=bpm/162 clamped 0.89-1.08 (menu 148, play 154-174),
switches synth core strokes off while the sample plays (layers stay,
-3dB), and layers one-shots on bank/venue (dha), blast (dagga),
join/wah (tilli). ONBEAT_WINDOW 0.18 (~+-65ms at 162bpm matra).
Dist ~362KB single offline file (gate 450KB), sw cache baraat-run-v4.

## Phase 7 — polish (2026-12-18)

Feel: config/logic balance (SPEED_MAX 515, MOOD_DRAIN 3.35, steering
dead-zones + analog curve, NEAR_BAND 80, event.feel trauma/hit-stop
consumed by main, cameraLookahead helper). Visual: 32 palette tokens
across all src (was 146 distinct hexes), tap targets >=62 logical px,
hazard chevrons vs reward stars, hudScale big-text. Perf: particles
batched/culled/tiered, render flower/scatter batching + fitFont cache +
roundRect, idle 30fps, adaptive DPR/particle budget; ops/frame menu
4648->3478, play30 4972->3911, shop 7919->6185 (profiler:
tools/profile-ops.js). QA: state/save fuzz, 14 bugs fixed, daily
targets retuned to post-balance bot medians. A11y: haptics, settings
strip (Buzz/Less motion/Big text, save.haptics/largeHud), input
latency (cached rect, coalesced pointermove), aria/live region.
Dist ~374KB, 215 tests, fairness fuzz 10,000/10,000.
