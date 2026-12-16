/* Story-mode audio hooks (legacy.html only; docs/audio/SOUND_ARCHITECTURE.md §5.2, §5.4, §5.6).
 * Browser only and deliberately outside the replay simulation SOURCES (tools/build-server-sim.mjs).
 * Loaded after boss-presentation-hooks.js. Like that file it wraps game.js / codebreak.js globals
 * and ArcadeBossSheets properties: every wrapper calls the original with the same this/arguments,
 * outside any try/catch, and returns its value (or lets its throw pass) unchanged. The hooks only
 * read state: no simulation write, no cosmeticRandom/puff/startMove call, no sound() call.
 * Everything audio goes through window.ArcadeSound (sound-engine.js) and is a no-op without it.
 * ArcadeAudioHooks.enabled=false passes every wrapper straight through (determinism checks).
 */
(function(root){
  'use strict';
  // SFX event names this file emits directly (templates: <slug>, <phase>, <row>, <kind>; <anim>,
  // <signature> and <material> are filled at run time). Legacy sound() keys are in LEGACY below.
  // Deliberately not emitted (no sound-map trigger yet): hud.banner, phase.shift.blackout,
  // pickup.shield.up (same tick as pickup.shield.collect), the tell starts of ceilingSweep,
  // shieldPulse, drop and arenaHazard (their strikes sound through LEGACY, their tells through
  // hud.cue.urgent), and story.knockout (ui-audio.js owns it).
  const EVENTS=/* audio-events:begin */["player.land","player.footstep","player.crouch","player.shield.end","player.shield.ready","player.dash.ready","player.shield.block","player.hit.god","player.dash.evade","player.bomb.throw","player.death","player.fall","pickup.heart.spawn","pickup.shield.spawn","pickup.heart.expire_warning","pickup.shield.expire_warning","pickup.heart.expire","pickup.shield.expire","pickup.heart.collect","pickup.shield.collect","pickup.shield.absorb","pickup.shield.end","phase.refill","coop.seat.down","coop.revive.progress","coop.seat.drop","boss.<slug>.intro","boss.<slug>.p<phase>.<row>.windup","boss.<slug>.p<phase>.<row>.fire","boss.sprotel.p1.walk.step","proj.marina.p<phase>.<row>.launch","proj.redkev.p<phase>.<row>.launch","proj.lastlight.p<phase>.<row>.launch","proj.mudline.p<phase>.<row>.launch","proj.ranch.p<phase>.<row>.launch","proj.neon.p<phase>.<row>.launch","proj.circuit.p<phase>.<row>.launch","proj.moonkeep.p<phase>.<row>.launch","proj.crown.p<phase>.<row>.launch","proj.hatchery.p<phase>.<row>.launch","proj.verse.p<phase>.<row>.launch","proj.rooftop.p<phase>.<row>.launch","proj.codebreak.p<phase>.<row>.launch","proj.sprotel.p<phase>.<anim>.launch","proj.<slug>.p<phase>.impact.<kind>","boss.<slug>.hit","boss.<slug>.hit.heavy","boss.<slug>.hit.missile","boss.<slug>.hit.laser","boss.<slug>.hit.blocked","boss.<slug>.exposed","boss.<slug>.move.rush.start","boss.<slug>.move.<signature>.start","boss.sprotel.move.sprotelDiskLaser.start","boss.sprotel.move.sprotelSoundWave.start","boss.<slug>.transform.start","boss.<slug>.barrage.start","boss.<slug>.barrage.end","boss.marina.barrage.wave","boss.redkev.barrage.wave","boss.lastlight.barrage.wave","boss.mudline.barrage.wave","boss.ranch.barrage.wave","boss.neon.barrage.wave","boss.circuit.barrage.wave","boss.moonkeep.barrage.wave","boss.crown.barrage.wave","boss.hatchery.barrage.wave","boss.verse.barrage.wave","boss.rooftop.barrage.wave","boss.codebreak.barrage.wave","arena.neon.train","hud.cue.urgent","hud.cue.shield","hud.cue.change","player.vehicle.speedboat","player.vehicle.ufo","player.vehicle.jet","boss.<slug>.p<phase>.idle"]/* audio-events:end */;
  // Sound-map names (audio/sound_manifest.json triggers) tried when the name before them has no
  // playable sound. Placeholders fill from the same values as the event's own.
  const ALIASES=/* audio-aliases:begin */{"player.death":["player.knockout"],"pickup.shield.end":["pickup.shield.timeout"],"coop.seat.drop":["coop.partner.disconnect"],"boss.<slug>.intro":["boss.intro"],"proj.marina.p<phase>.<row>.launch":["boss.marina.p<phase>.<row>.fire","boss.marina.heavy.fire"],"proj.redkev.p<phase>.<row>.launch":["boss.redkev.p<phase>.<row>.fire","boss.redkev.heavy.fire"],"proj.lastlight.p<phase>.<row>.launch":["boss.lastlight.p<phase>.<row>.fire","boss.lastlight.heavy.fire"],"proj.mudline.p<phase>.<row>.launch":["boss.mudline.p<phase>.<row>.fire","boss.mudline.heavy.fire"],"proj.ranch.p<phase>.<row>.launch":["boss.ranch.p<phase>.<row>.fire","boss.ranch.heavy.fire"],"proj.neon.p<phase>.<row>.launch":["boss.neon.p<phase>.<row>.fire","boss.neon.heavy.fire"],"proj.circuit.p<phase>.<row>.launch":["boss.circuit.p<phase>.<row>.fire","boss.circuit.heavy.fire"],"proj.moonkeep.p<phase>.<row>.launch":["boss.moonkeep.p<phase>.<row>.fire","boss.moonkeep.heavy.fire"],"proj.crown.p<phase>.<row>.launch":["boss.crown.p<phase>.<row>.fire","boss.crown.heavy.fire"],"proj.hatchery.p<phase>.<row>.launch":["boss.hatchery.p<phase>.<row>.fire","boss.hatchery.heavy.fire"],"proj.verse.p<phase>.<row>.launch":["boss.verse.p<phase>.<row>.fire","boss.verse.heavy.fire"],"proj.rooftop.p<phase>.<row>.launch":["boss.rooftop.p<phase>.<row>.fire","boss.rooftop.heavy.fire"],"proj.codebreak.p<phase>.<row>.launch":["boss.codebreak.p<phase>.<row>.fire","boss.codebreak.heavy.fire"],"proj.sprotel.p<phase>.<anim>.launch":["boss.sprotel.p<phase>.<anim>.fire"],"proj.<slug>.p<phase>.impact.<kind>":["projectile.impact.<material>"],"boss.<slug>.hit":["boss.hit"],"boss.<slug>.hit.heavy":["boss.hit.heavy","boss.hit"],"boss.<slug>.hit.missile":["boss.hit.missile","boss.hit"],"boss.<slug>.hit.laser":["boss.hit.laser","boss.hit"],"boss.<slug>.hit.blocked":["boss.hit.blocked","boss.hit.armor"],"boss.<slug>.exposed":["boss.exposed"],"boss.<slug>.move.rush.start":["boss.rush"],"boss.<slug>.move.<signature>.start":["boss.<slug>.<signature>"],"boss.sprotel.move.sprotelDiskLaser.start":["boss.sprotel.diskLaser.lock"],"boss.sprotel.move.sprotelSoundWave.start":["boss.sprotel.p2.soundWave.charge"],"boss.<slug>.transform.start":["boss.<slug>.transform"],"boss.<slug>.barrage.start":["barrage.start"],"boss.<slug>.barrage.end":["barrage.end"],"boss.marina.barrage.wave":["boss.marina.barrage.fire"],"boss.redkev.barrage.wave":["boss.redkev.barrage.fire"],"boss.lastlight.barrage.wave":["boss.lastlight.barrage.fire"],"boss.mudline.barrage.wave":["boss.mudline.barrage.fire"],"boss.ranch.barrage.wave":["boss.ranch.barrage.fire"],"boss.neon.barrage.wave":["boss.neon.barrage.fire"],"boss.circuit.barrage.wave":["boss.circuit.barrage.fire"],"boss.moonkeep.barrage.wave":["boss.moonkeep.barrage.fire"],"boss.crown.barrage.wave":["boss.crown.barrage.fire"],"boss.hatchery.barrage.wave":["boss.hatchery.barrage.fire"],"boss.verse.barrage.wave":["boss.verse.barrage.fire"],"boss.rooftop.barrage.wave":["boss.rooftop.barrage.fire"],"boss.codebreak.barrage.wave":["boss.codebreak.barrage.fire"],"arena.neon.train":["arena.nightTransit.train","ambience.neon.p2.train"],"hud.cue.shield":["hud.cue.urgent"]}/* audio-aliases:end */;
  // game.js / codebreak.js sound('freq:end') keys → events (§5.6), for ArcadeSound.legacy(). The
  // first rule whose `when` holds wins. `event` is a sound-map trigger; `prefer` names ('|'-separated)
  // are tried before it and `fallback` names after it, each only when it has a playable sound.
  // `when`: flying (boat, UFO or jet), naval, codebreak, jet, airJump (this tick's jump spent the air
  // jump) or level:<levelIndex>. The hazard key is 380+35*levelIndex; it only matches its own level.
  const LEGACY=/* audio-legacy:begin */{"500:250":[{"when":"codebreak","event":"player.fire.codebreak","fallback":"player.fire","vehicle":"codebreak"},{"when":"flying","event":"player.fire.flight","fallback":"player.fire","vehicle":"flight"},{"event":"player.fire","vehicle":"ground"}],"195:400":[{"when":"airJump","event":"player.jump.air","fallback":"player.jump"},{"event":"player.jump"}],"470:155":[{"when":"flying","event":"player.dash.vehicle","fallback":"player.dash","vehicle":"flight"},{"event":"player.dash","vehicle":"ground"}],"480:850":[{"event":"player.shield.up"}],"590:860":[{"when":"jet","event":"player.missile.fire","prefer":"player.jet.missile"},{"event":"player.missile.fire"}],"215:560":[{"when":"naval","event":"player.torpedo.fire"},{"event":"player.redlaser.fire"}],"260:430":[{"event":"player.bomb.throw"}],"260:630":[{"when":"naval","event":"player.watermine.fire"},{"event":"player.heavy.fire"}],"750:970":[{"event":"boss.hit.weak"}],"135:47":[{"event":"player.hit"}],"102:42":[{"event":"boss.quake","prefer":"boss.<slug>.move.quake.impact"}],"97:38":[{"event":"boss.drop.slam","prefer":"boss.<slug>.move.drop.impact"}],"170:72":[{"event":"player.bomb.explode"}],"380:65":[{"event":"boss.rift.column","prefer":"boss.<slug>.move.rift.column"}],"138:65":[{"event":"boss.eruption.column","prefer":"boss.<slug>.move.eruption.column"}],"190:68":[{"event":"boss.mecha.rocket","prefer":"boss.<slug>.mecha.rocket"}],"340:110":[{"event":"boss.rooftop.p1.A.fire","prefer":"boss.rooftop.shot"}],"570:130":[{"event":"arena.vaultBeam","prefer":"arena.<slug>.vaultbeam|boss.<slug>.p2.arenaHazard"}],"320:730":[{"event":"boss.verse.gemLaser.charge","prefer":"boss.verse.gemlaser.charge"}],"890:185":[{"event":"boss.verse.gemLaser.fire","prefer":"boss.verse.gemlaser.fire"}],"940:150":[{"event":"boss.codebreak.p2.C.fire","prefer":"boss.codebreak.beam|boss.codebreak.p<phase>.C.fire"}],"300:62":[{"event":"boss.ceilingSweep","prefer":"boss.<slug>.move.ceilingSweep.impact|boss.<slug>.ceilingSweep"}],"230:44":[{"event":"boss.shieldPulse","prefer":"boss.<slug>.move.shieldPulse.impact"}],"235:900":[{"event":"boss.death.explode","prefer":"boss.<slug>.death","delay":0.23}],"165:38":[{"event":"boss.codebreak.wreck","prefer":"boss.codebreak.death","delay":0.23}],"310:70":[{"event":"boss.codebreak.summit","fallback":"boss.codebreak.transform","note":"dead today: muted at shift===1 (game.js:638)"}],"520:880":[{"event":"coop.revive"}],"${380+levelIndex*35}:140":[{"when":"hazardLevel","event":"boss.arenaHazard.fire","prefer":"arena.<slug>.hazard|boss.<slug>.p2.arenaHazard"}],"300:100":[{"when":"codebreak","event":"boss.codebreak.p1.A.fire","prefer":"boss.codebreak.shot|boss.codebreak.p<phase>.A.fire"}],"710:100":[{"when":"codebreak","event":"boss.codebreak.p1.A.fire","prefer":"boss.codebreak.shot|boss.codebreak.p<phase>.A.fire"}]}/* audio-legacy:end */;

  const SLUGS={1:'marina',13:'redkev',2:'lastlight',14:'sprotel',3:'mudline',4:'ranch',5:'neon',6:'circuit',
    7:'moonkeep',8:'crown',9:'hatchery',10:'verse',11:'rooftop',12:'codebreak'};
  // Projectile impact material per encounter, for the sound map's projectile.impact.<material>.
  const MATERIAL={marina:'water',redkev:'ink',lastlight:'glass',sprotel:'drink',mudline:'sludge',ranch:'fire',
    neon:'metal',circuit:'energy',moonkeep:'fire',crown:'metal',hatchery:'organic',verse:'energy',rooftop:'energy',codebreak:'energy'};
  const SPROTEL_ACTIONS={sprotelBeer:'beerThrow',sprotelDrinks:'cocktailThrow',sprotelMarlin:'marlin',sprotelDiskLaser:'diskLaser',
    sprotelBeerStick:'beerStick',sprotelCocktailCannon:'cocktailCannon',sprotelSnacks:'snacks',sprotelSoundWave:'soundWave'};
  const ROWS=['A','B','C'];
  const HIT_CLASS={beachBall:'heavy',waterMine:'heavy',missile:'missile',boatTorpedo:'missile',redLaser:'laser'};
  const FALL=/fell|^(Ascent|Barrage) failed$/;

  const search=String(root.location?.search||'');
  const H=root.ArcadeAudioHooks={
    enabled:true,
    debug:/[?&]audioDebug=1(&|$)/.test(search),
    log:[],
    EVENTS,ALIASES,LEGACY,SLUGS,
    slugForLevel:id=>SLUGS[id]||null,
    slugForIndex:index=>SLUGS[typeof LEVELS!=='undefined'?LEVELS[index]?.id:null]||null,
    resolveLegacy:key=>resolveLegacy(key),
    reseed:()=>reseed(),
    errors:[]
  };
  const sound=()=>root.ArcadeSound||null;
  const fn=(o,k)=>o&&typeof o[k]==='function';
  // There is something to hear only with an engine context that runs and an unmuted master.
  // Without one the per-tick diff is skipped (no context yet) and SFX are not emitted (stopped or
  // muted context); director events still flow, so the music state is right when sound returns.
  function active(){const S=sound();return Boolean(S)&&S.state!=='none';}
  function quiet(){
    const S=sound();
    if(!S||S.state!=='running')return true;
    const a=root.ArcadeAudio;
    return Boolean(a&&(a.muted||!(a.volume>0)));
  }

  // ---- logging and failures (never thrown, logged once each) ----
  const failed=new Set();
  function fail(error,where){
    const message=(where?where+': ':'')+String(error&&error.message||error);
    if(failed.has(message))return;
    failed.add(message);H.errors.push(message);
    try{console.warn('[audio-hooks] '+message);}catch{}
  }
  let frameNo=0;
  const logging=()=>H.debug||Boolean(sound()?.debug?.enabled);
  const LOG_KEYS=['x','delay','key','pose','on','section','remaining','total','running','mode','label','message','slug','heavy','kind','damage','size','open','scope','priority','offset'];
  function record(kind,name,extra,cands){
    if(!logging())return;
    const entry={t:typeof time==='number'?time:null,frame:frameNo,kind,name};
    if(extra)for(const k of LOG_KEYS)if(extra[k]!==undefined)entry[k]=extra[k];
    if(cands)entry.cands=cands;
    H.log.push(entry);
    if(H.log.length>4000)H.log.splice(0,H.log.length-3000);
  }

  // ---- trigger lookup (§5.5) for picking between a name and its sound-map aliases ----
  // The engine's resolver (the same rules as emit), cached per event until the sound index changes.
  let idIndex=null;
  const idCache=new Map();
  function idsFor(event){
    const S=sound();
    if(!fn(S,'resolve'))return null;
    let index=null;
    try{index=S.index;}catch{}
    if(index!==idIndex){idIndex=index;idCache.clear();}
    let ids=idCache.get(event);
    if(ids===undefined){
      try{ids=S.resolve(event);}catch{ids=null;}
      if(!Array.isArray(ids))return null;
      idCache.set(event,ids);
    }
    return ids;
  }
  /** The first name with a decoded sound; else the first with any trigger; else the first. */
  function pick(names){
    if(names.length===1)return names[0];
    const S=sound(),has=fn(S,'has');
    let known=null;
    for(const name of names){
      const ids=idsFor(name);
      if(ids===null)return names[0];
      if(!ids.length)continue;
      if(has)for(const id of ids){try{if(S.has(id))return name;}catch{}}
      known??=name;
    }
    return known??names[0];
  }
  function fill(template,vars){
    return template.replace(/<(\w+)>/g,(whole,name)=>vars&&vars[name]!=null?String(vars[name]):whole);
  }
  const HEAVY_FIRE=/\.heavy\.fire$/;
  // Which aliases a projectile launch may use: 'first' only its own name, 'heavy' only the heavy
  // fire aliases, 'light' everything but them (§5.2 recordProjectileLaunch).
  const NAME_MODES={first:(name,i)=>i===0,heavy:(name,i)=>i===0||HEAVY_FIRE.test(name),light:(name,i)=>i===0||!HEAVY_FIRE.test(name)};
  // Candidate names per template, placeholder values and mode, built once: emitting the same event
  // again does no string work. Keyed through nested maps, so a lookup builds no key string either.
  const NAME_KEYS=['slug','phase','row','anim','kind','material','signature'];
  const nameCache=new Map();
  function namesFor(template,vars,mode){
    let node=nameCache.get(template);
    if(!node)nameCache.set(template,node=new Map());
    for(const key of NAME_KEYS){
      const value=vars?vars[key]:undefined;
      let next=node.get(value);
      if(!next)node.set(value,next=new Map());
      node=next;
    }
    let names=node.get(mode);
    if(!names){
      const slugged=vars&&vars.slug?template.replace(/<slug>/g,vars.slug):template;
      const aliases=ALIASES[template]||ALIASES[slugged]||[];
      names=[template,...[].concat(aliases)].map(name=>fill(name,vars)).filter(name=>!/<\w+>/.test(name));
      if(mode&&NAME_MODES[mode])names=names.filter(NAME_MODES[mode]);
      node.set(mode,names);
    }
    return names;
  }
  /** Emits one SFX event (the first playable of the event and its aliases). Returns the voice. */
  function emit(template,vars,opts,mode){
    if(!H.enabled)return null;
    const debug=logging();
    if(!debug&&quiet())return null;
    const names=namesFor(template,vars,mode);
    if(!names.length)return null;
    const name=pick(names);
    if(debug){record('sfx',name,opts,names.length>1?names:undefined);if(quiet())return null;}
    const S=sound();
    if(!fn(S,'emit'))return null;
    try{
      let voice=S.emit(name,opts)||null;
      // Without a resolver to pick from, fall back by trying the aliases in order.
      if(!voice&&idsFor(name)===null)for(const other of names){if(other===name)continue;voice=S.emit(other,opts)||null;if(voice)break;}
      return voice;
    }catch(e){fail(e,'emit '+name);return null;}
  }
  function director(name,payload,unlogged){
    if(!H.enabled)return;
    if(!unlogged)record('director',name,payload);
    const d=sound()?.director;
    if(!fn(d,'event'))return;
    try{d.event(name,payload);}catch(e){fail(e,'director '+name);}
  }
  function hint(name){
    if(!H.enabled)return;
    record('hint',name);
    const d=sound()?.director;
    if(!fn(d,'hint'))return;
    try{d.hint(name);}catch(e){fail(e,'director.hint');}
  }
  function packs(action,scope,priority){
    if(!H.enabled||!scope)return;
    const p=sound()?.packs;
    if(!fn(p,action))return;
    try{action==='want'?p.want(scope,priority):p.release(scope);}catch(e){fail(e,'packs.'+action);}
  }

  // ---- long sounds this file started: stopped on pause, retry and leaving the level ----
  // The 5 s transform foley follows the transform clip, so a resume restarts it at the clip's
  // position; the Neon train pass is a 2.6 s emitter that simply stops.
  const held={transform:null,transformVars:null,transformX:undefined,train:null};
  function stopVoice(voice,fade){
    if(!voice)return;
    try{if(typeof voice.stop==='function')voice.stop(fade);}catch(e){fail(e,'stop');}
  }
  function stopHeld(fade=.08,keepTransform=false){
    stopVoice(held.transform,fade);stopVoice(held.train,fade);
    held.transform=null;held.train=null;
    if(!keepTransform){held.transformVars=null;held.transformX=undefined;}
  }
  function resumeHeld(){
    if(!held.transformVars||!shiftClock||!(shiftClock.remaining>.3))return;
    const offset=shiftClock.total-shiftClock.remaining;
    if(offset>0)held.transform=emit('boss.<slug>.transform.start',held.transformVars,{x:held.transformX,offset});
  }

  // ---- vehicle engine loop (§5.2): one loop for the local pilot's vehicle while it flies ----
  // speedboat on naval stages, jet on Moonkeep (level 7), UFO on every other flight stage. It runs
  // while mode is 'play', the pilot is alive and no phase change or clear transition is playing, follows the pilot's speed (pitch and level, the
  // same 0..1 throttle the HUD-less saucer movement gives: |v| / 10.4 px per tick, a dash is 1), and
  // stops on pause, death, the end of the run and a change of vehicle. A failed start (no buffer yet,
  // muted or suspended context) is retried every VEHICLE_RETRY frames, not every frame.
  const VEHICLE_EVENTS={boat:'player.vehicle.speedboat',ufo:'player.vehicle.ufo',jet:'player.vehicle.jet'};
  const VEHICLE_SPEED=10.4,VEHICLE_RETRY=30,VEHICLE_FADE_IN=.3,VEHICLE_FADE_OUT=.25;
  const engineLoop={kind:null,voice:null,retryAt:0,throttle:0,sentRate:0,sentDb:0,startFrame:0};
  function vehicleWanted(){
    if(!H.enabled||!playing()||!player||!(player.hp>0)||!flying())return null;
    // The phase-change cutscene and the level-clear transition play without the pilot's engine.
    if((typeof phaseShift==='number'&&phaseShift>0)||(typeof transition==='number'&&transition>0))return null;
    return naval()?'boat':levelId()===7?'jet':'ufo';
  }
  function stopEngineLoop(fade=VEHICLE_FADE_OUT){
    stopVoice(engineLoop.voice,fade);
    engineLoop.voice=null;engineLoop.kind=null;engineLoop.retryAt=0;
  }
  /** Throttle 0..1 from the pilot's velocity this tick (a dash counts as full throttle). */
  function vehicleThrottle(p){
    if(p.dash>0)return 1;
    const v=Math.hypot(num(p.vx)||0,num(p.vy)||0)/VEHICLE_SPEED;
    return v>1?1:v;
  }
  function syncEngineLoop(){
    const kind=vehicleWanted();
    if(kind!==engineLoop.kind){stopEngineLoop();engineLoop.kind=kind;engineLoop.throttle=0;}
    if(!kind)return;
    const v=engineLoop.voice;
    if(!v||v.ended||v.stopping){
      engineLoop.voice=null;
      if(frameNo<engineLoop.retryAt)return;
      engineLoop.retryAt=frameNo+VEHICLE_RETRY;
      engineLoop.voice=emit(VEHICLE_EVENTS[kind],null,{x:num(player.x),fadeIn:VEHICLE_FADE_IN});
      engineLoop.sentRate=1;engineLoop.sentDb=0;engineLoop.startFrame=frameNo;
      if(engineLoop.voice)record('vehicle',VEHICLE_EVENTS[kind],{on:true});
      return;
    }
    // Smooth the throttle (one-pole, ~0.2 s) and send pitch/level only when they move, after the fade-in.
    engineLoop.throttle+=(vehicleThrottle(player)-engineLoop.throttle)*.15;
    if(frameNo-engineLoop.startFrame<Math.ceil(VEHICLE_FADE_IN*60))return;
    const t=engineLoop.throttle,rate=.94+.16*t,db=-4+4*t;
    if(Math.abs(rate-engineLoop.sentRate)>=.01&&fn(v,'setRate')){engineLoop.sentRate=rate;try{v.setRate(rate,undefined,.12);}catch(e){fail(e,'vehicle rate');}}
    if(Math.abs(db-engineLoop.sentDb)>=.25&&fn(v,'fadeDb')){engineLoop.sentDb=db;try{v.fadeDb(db,undefined,.12);}catch(e){fail(e,'vehicle level');}}
  }
  // ---- boss idle loop (§5.2): boss.<slug>.p<phase>.idle while the boss is alive and on screen ----
  // One loop for the current encounter and phase, BOSS_IDLE_DB under its sound-map level so it sits
  // under the music. Off during the phase-change cutscene, the clear transition and a Codebreak wreck
  // or summit shift; the new phase's loop starts when phase 2 plays. A phase change swaps it; death
  // (hp 0), leaving play (pause, loss, title), any reseed (retry, new run) and enabled=false stop it.
  // A failed start is retried every VEHICLE_RETRY frames, like the engine loop.
  const BOSS_IDLE_DB=-4,BOSS_IDLE_FADE_IN=.6,BOSS_IDLE_FADE_OUT=.4,BOSS_ON_SCREEN=160;
  const bossIdle={key:null,slug:null,phase:0,voice:null,retryAt:0};
  function bossIdleWanted(){
    if(!H.enabled||!playing()||!boss||!(boss.hp>0))return null;
    if((typeof phaseShift==='number'&&phaseShift>0)||(typeof transition==='number'&&transition>0))return null;
    if(boss.wreck>0||(codebreak()&&boss.shift>0))return null;
    const x=num(boss.x),width=typeof W==='number'?W:1280;
    if(x===undefined||x<-BOSS_ON_SCREEN||x>width+BOSS_ON_SCREEN)return null;
    return slugNow();
  }
  function stopBossIdle(fade=BOSS_IDLE_FADE_OUT){
    stopVoice(bossIdle.voice,fade);
    bossIdle.voice=null;bossIdle.key=null;bossIdle.slug=null;bossIdle.phase=0;bossIdle.retryAt=0;
  }
  function syncBossIdle(){
    const slug=bossIdleWanted(),phase=slug?bossPhase():0;
    if(slug!==bossIdle.slug||phase!==bossIdle.phase){
      stopBossIdle();
      if(!slug)return;
      bossIdle.slug=slug;bossIdle.phase=phase;bossIdle.key='boss.'+slug+'.p'+phase+'.idle';
    }
    const v=bossIdle.voice;
    if(v&&!v.ended&&!v.stopping)return;
    bossIdle.voice=null;
    if(frameNo<bossIdle.retryAt)return;
    bossIdle.retryAt=frameNo+VEHICLE_RETRY;
    bossIdle.voice=emit('boss.<slug>.p<phase>.idle',{slug,phase},{x:bossX(),fadeIn:BOSS_IDLE_FADE_IN,gainDb:BOSS_IDLE_DB});
  }
  H.bossIdle=()=>({key:bossIdle.key,live:Boolean(bossIdle.voice&&!bossIdle.voice.ended&&!bossIdle.voice.stopping)});
  H.engineLoop=()=>({kind:engineLoop.kind,live:Boolean(engineLoop.voice&&!engineLoop.voice.ended&&!engineLoop.voice.stopping),throttle:engineLoop.throttle,rate:engineLoop.sentRate,db:engineLoop.sentDb});

  // ---- game context (globals from game.js / codebreak.js / levels.js, read only) ----
  const levelId=()=>typeof LEVELS!=='undefined'&&typeof levelIndex==='number'?LEVELS[levelIndex]?.id:null;
  const slugNow=()=>SLUGS[levelId()]||null;
  const flying=()=>typeof isFlying==='function'&&isFlying();
  const naval=()=>typeof isNaval==='function'&&isNaval();
  const codebreak=()=>typeof isCodebreak==='function'&&isCodebreak();
  const bossPhase=()=>boss&&boss.phase===2?2:1;
  const playing=()=>mode==='play';
  const num=v=>typeof v==='number'&&Number.isFinite(v)?v:undefined;
  const bossX=()=>num(boss?.x);
  const exposedNow=b=>{
    if(!b||!b.move||typeof moves==='undefined')return false;
    const m=moves[b.move];
    return Boolean(m&&b.hp&&b.age>b.tell+m.active);
  };

  // ---- per-tick snapshot and diff (§5.2 B) ----
  // Two snapshot buffers alternate (each tick fills the one the previous tick did not), and their
  // records are reused, so a tick with nothing to report allocates nothing.
  function makeSnap(){
    return {mode:null,time:0,levelIndex:0,run:null,seats:[],seatPool:[],boss:null,
      bossRec:{phase:1,step:0,move:null,hp:0,section:0,shift:0,wreck:0,x:0,exposed:false},
      phaseShift:0,transition:0,density:0,pp:null,
      ppRec:{items:null,tick:0,shieldUntil:0,absorbedAt:null,pickups:new Map()}};
  }
  const snapBuffers=[makeSnap(),makeSnap()];
  let snapNext=0,last=null,lowOn=false;
  const seatSnaps=new WeakMap(),seatClock=new WeakMap(),seenImpacts=new WeakSet();
  function snap(){
    if(!player)return null;
    const s=snapBuffers[snapNext];snapNext^=1;
    const n=players?players.length:1;
    s.seats.length=0;
    for(let i=0;i<n;i++){
      const p=players?players[i]:player;
      if(!p)continue;
      const r=s.seatPool[i]||(s.seatPool[i]={});
      r.ref=p;r.hp=p.hp;r.grounded=p.grounded;r.vy=p.vy;r.airJump=p.airJump;r.crouch=p.crouch;r.shield=p.shield||0;
      r.shieldWait=p.shieldWait||0;r.dashWait=p.dashWait||0;r.dash=p.dash||0;r.distance=p.distance||0;r.walking=p.walking;
      r.x=p.x;r.y=p.y;r.shieldUntil=p.shieldUntil;r.absorbedAt=p.absorbedAt;r.revive=p.reviveProgress||0;r.connected=p.connected!==false;
      seatSnaps.set(p,r);
      s.seats.push(r);
    }
    s.mode=mode;s.time=time;s.levelIndex=levelIndex;s.run=players||player;
    if(boss){
      const b=s.bossRec;
      b.phase=boss.phase;b.step=boss.step;b.move=boss.move;b.hp=boss.hp;b.section=boss.section;b.shift=boss.shift||0;
      b.wreck=boss.wreck||0;b.x=boss.x;b.exposed=exposedNow(boss);
      s.boss=b;
    }else s.boss=null;
    s.phaseShift=phaseShift||0;s.transition=transition||0;s.density=densityShots?.length||0;
    const pp=phasePowerupsState,items=pp?.items;
    if(items){
      const r=s.ppRec;
      r.items=items;r.tick=pp.tick;r.shieldUntil=items.shieldUntil||0;r.absorbedAt=items.absorbedAt??null;
      // Live pickup objects: a removed one keeps its last kind, expiry and position.
      r.pickups.clear();
      for(const q of items.pickups||[])r.pickups.set(q.id,q);
      s.pp=r;
    }else s.pp=null;
    return s;
  }
  function reseed(){
    try{
      if(last?.density)director('barrage',{on:false});
      if(lowOn){lowOn=false;director('lowhealth',{on:false});}
      stopHeld(.05);stopEngineLoop(.05);stopBossIdle(.05);
      last=snap();posePrev.clear();shiftClock=null;
      if(typeof impacts!=='undefined'&&impacts)for(const i of impacts)seenImpacts.add(i);
    }catch(e){fail(e,'reseed');last=null;}
  }
  const PICKUP_KIND=k=>k==='life'?'heart':'shield';
  const pickupX=q=>num(q.x+(q.w||0)/2);
  function rate(ref,key,ticks){
    let clock=seatClock.get(ref);
    if(!clock)seatClock.set(ref,clock={});
    if(clock[key]!=null&&time-clock[key]<ticks&&time>=clock[key])return false;
    clock[key]=time;return true;
  }
  function lowHealthSeat(){
    if(!players)return player?.hp;
    if(coopConfig?.kind==='online'){const own=players[coopConfig.seat];return own?.hp;}
    let low=Infinity;
    for(const p of players)if(p&&p.hp>0&&p.connected!==false&&p.hp<low)low=p.hp;
    return low===Infinity?0:low;
  }
  function seatOf(seats,ref){
    for(const s of seats)if(s.ref===ref)return s;
    return null;
  }
  function diff(pre,post){
    const slug=SLUGS[LEVELS[post.levelIndex]?.id];
    const sfx=pre.mode==='play';
    const phase=post.boss?.phase===2?2:1;
    const fly=flying();
    // Seats.
    for(const s of post.seats){
      const q=seatOf(pre.seats,s.ref);
      if(!q||!sfx)continue;
      const x=num(s.x);
      if(!q.grounded&&s.grounded&&!fly)emit('player.land',null,{x,heavy:(q.vy||0)>=12});
      if(s.grounded&&s.walking&&!fly&&Math.floor(s.distance/24)!==Math.floor(q.distance/24)&&rate(s.ref,'step',8))emit('player.footstep',null,{x});
      if(!q.crouch&&s.crouch)emit('player.crouch',null,{x});
      if(q.shield>0&&!s.shield)emit('player.shield.end',null,{x});
      if(q.shieldWait>0&&!s.shieldWait)emit('player.shield.ready',null,{x});
      if(q.dashWait>0&&!s.dashWait&&s.hp>0)emit('player.dash.ready',null,{x});
      if(players){
        if(q.hp>0&&s.hp<=0)emit('coop.seat.down',null,{x});
        if(s.revive>q.revive&&rate(s.ref,'revive',20))emit('coop.revive.progress',null,{x});
        if(q.connected&&!s.connected)emit('coop.seat.drop',null,{x});
        // Co-op pickup shield per seat (tick from the shared phase clock).
        if(post.pp&&pre.pp&&post.pp.items===pre.pp.items){
          if(s.absorbedAt!=null&&s.absorbedAt!==q.absorbedAt)emit('pickup.shield.absorb',null,{x});
          else if((q.shieldUntil||0)>pre.pp.tick&&(s.shieldUntil||0)<=post.pp.tick&&s.absorbedAt===q.absorbedAt)emit('pickup.shield.end',null,{x});
        }
      }
      if(pre.boss&&post.boss&&pre.boss.phase===1&&post.boss.phase===2&&s.hp>q.hp)emit('phase.refill',null,{x});
    }
    // Pickups (solo items; co-op shares the item list).
    const a=pre.pp,b=post.pp;
    if(sfx&&a&&b&&a.items===b.items){
      for(const [id,q] of b.pickups){
        if(!a.pickups.has(id))emit('pickup.'+PICKUP_KIND(q.kind)+'.spawn',null,{x:pickupX(q)});
        else if(q.expiresAt-b.tick===60)emit('pickup.'+PICKUP_KIND(q.kind)+'.expire_warning',null,{x:pickupX(q)});
      }
      for(const [id,q] of a.pickups)if(!b.pickups.has(id))
        emit('pickup.'+PICKUP_KIND(q.kind)+(b.tick>=q.expiresAt?'.expire':'.collect'),null,{x:pickupX(q)});
      if(!players){
        if(b.absorbedAt!=null&&b.absorbedAt!==a.absorbedAt)emit('pickup.shield.absorb',null,{x:num(player?.x)});
        else if(a.shieldUntil>a.tick&&b.shieldUntil<=b.tick&&b.absorbedAt===a.absorbedAt)emit('pickup.shield.end',null,{x:num(player?.x)});
      }
    }
    // Boss.
    const pb=pre.boss,nb=post.boss;
    if(pb&&nb&&slug){
      const x=num(nb.x);
      if(sfx&&nb.move&&(nb.step!==pb.step||nb.move!==pb.move)&&!post.phaseShift&&!nb.shift)moveStart(slug,nb.move,phase,x);
      if(nb.phase===pb.phase&&(nb.section||0)>(pb.section||0))director('boss.section',{section:nb.section});
      if(sfx&&nb.exposed&&!pb.exposed&&!post.density)emit('boss.<slug>.exposed',{slug,phase},{x});
      const shiftStart=(!pre.phaseShift&&post.phaseShift>0)||(!pb.shift&&nb.shift>0);
      if(shiftStart){
        director('phase.shift.start',{slug});
        stopVoice(held.transform,.05);
        held.transformVars={slug,phase};held.transformX=x;
        held.transform=emit('boss.<slug>.transform.start',held.transformVars,{x});
      }
      const blackout=typeof STAGE_BLACKOUT==='number'?STAGE_BLACKOUT:82;
      if(pre.phaseShift<blackout&&post.phaseShift>=blackout)director('ambience.crossfade',{slug});
      if(pb.phase===1&&nb.phase===2){
        director('phase.two.start',{slug});
        if(codebreak())director('ambience.crossfade',{slug});
      }
      if((!pre.transition&&post.transition>0&&nb.hp===0)||(!pb.wreck&&nb.wreck>0))director('boss.defeat',{slug});
    }
    // Barrage (§4.3): start/end edges, and each wave as it launches.
    if(slug){
      const x=num(post.boss?.x);
      if(!pre.density&&post.density){director('barrage',{on:true});if(sfx)emit('boss.<slug>.barrage.start',{slug},{x});}
      else if(pre.density&&!post.density){director('barrage',{on:false});if(sfx&&post.mode==='play')emit('boss.<slug>.barrage.end',{slug},{x});}
      if(sfx&&post.density){
        for(const wave of densityShots)if(wave&&wave.age===wave.delay+1){
          emit('boss.<slug>.barrage.wave',{slug},{x:num(wave.x+(wave.w||0)/2)});
          break;
        }
      }
    }
    // Codebreak climb: player shots are absorbed without damage (codebreak.js updateCodePlayerShots).
    if(typeof impacts!=='undefined'&&impacts){
      let fresh=0,fx;
      for(const i of impacts)if(!seenImpacts.has(i)){seenImpacts.add(i);fresh++;fx??=i.x;}
      if(sfx&&fresh&&codebreak()&&post.boss&&post.boss.phase===1&&!post.boss.shift)emit('boss.<slug>.hit.blocked',{slug},{x:num(fx)});
    }
    // Neon Tomorrow phase 2: the transit train crosses every 316 ticks (arena-effects.js drawTransitMotion).
    if(sfx&&LEVELS[post.levelIndex]?.id===5&&post.boss?.phase===2&&post.time%316===0&&!(typeof isChase==='function'&&isChase())){
      const reverse=Math.floor(post.time/316)%2===1,from=reverse?960:336,to=reverse?336:960;
      const S=sound(),opts={x:from,xTo:to,duration:154/60};
      if(fn(S,'panFor'))try{opts.panTo=S.panFor(to);}catch{}
      stopVoice(held.train,.05);
      held.train=emit('arena.neon.train',null,opts);
    }
    // Low health (§6.2): one heart left on the local seat(s), only while playing.
    const hp=lowHealthSeat(),low=post.mode==='play'&&hp>0&&hp<=1;
    if(low!==lowOn){lowOn=low;director('lowhealth',{on:low});}
  }
  const SET_PIECES=new Set(['rush','sprotelDiskLaser','sprotelSoundWave']);
  function moveStart(slug,move,phase,x){
    const signature=typeof SIGNATURE_PATTERNS!=='undefined'&&Object.prototype.hasOwnProperty.call(SIGNATURE_PATTERNS,move);
    if(move==='rush')emit('boss.<slug>.move.rush.start',{slug},{x});
    else if(slug==='sprotel'&&SET_PIECES.has(move))emit('boss.sprotel.move.'+move+'.start',{slug,phase},{x});
    else if(signature)emit('boss.<slug>.move.<signature>.start',{slug,signature:move},{x});
  }

  // ---- §5.4 boss weapon animation sync, from the pose actually drawn ----
  // One reused record per boss id holds the previous frame's pose.
  const posePrev=new Map();
  function observePose(ctx,id,phaseIndex,pose){
    if(!pose||!boss||ctx?.globalCompositeOperation==='lighter')return;
    const debug=logging();
    if(!debug&&quiet()){if(posePrev.size)posePrev.clear();return;}
    const key=typeof id==='number'?id:Number.parseInt(id,10),slug=SLUGS[key];
    if(!slug)return;
    let st=posePrev.get(key);
    if(st&&st.tick===time)return;
    if(!st)posePrev.set(key,st={tick:null,row:0,column:-1,animation:null,frame:-1,release:null,fireTick:null,fireRow:null,fresh:true});
    const fresh=st.fresh,pRow=st.row,pColumn=st.column,pAnim=st.animation,pFrame=st.frame,pRelease=st.release;
    const row=pose.row|0,column=pose.column|0,anim=pose.animation||null,frame=pose.frame|0,release=pose.release||null;
    st.fresh=false;st.tick=time;st.row=row;st.column=column;st.animation=anim;st.frame=frame;st.release=release;
    const busy=mode!=='play'||phaseShift||boss.shift||boss.wreck||(typeof boss.hp==='number'&&boss.hp<=0)||densityShots?.length;
    if(busy)return;
    const phase=(phaseIndex|0)+1;
    if(key===14){
      if(!anim||anim==='idle')return;
      if(anim==='walk'){
        if((frame===0||frame===8)&&(pAnim!=='walk'||pFrame!==frame))
          emit('boss.sprotel.p1.walk.step',{slug,phase},{x:bossX(),pose:debug?{animation:anim,frame}:undefined});
        return;
      }
      if(frame<8&&(fresh||pAnim!==anim||pFrame>=8))
        emit('boss.<slug>.p<phase>.<row>.windup',{slug,phase,row:anim},{x:bossX(),pose:debug?{animation:anim,frame}:undefined});
      if(frame>=8&&frame<=11&&(fresh||pFrame<8||pAnim!==anim))
        emit('boss.<slug>.p<phase>.<row>.fire',{slug,phase,row:anim},{x:bossX(),pose:debug?{animation:anim,frame}:undefined});
      return;
    }
    if(row<1||row>3)return;
    if(column===0&&!(!fresh&&pRow===row&&pColumn===0))
      emit('boss.<slug>.p<phase>.<row>.windup',{slug,phase,row:ROWS[row-1]},{x:bossX(),pose:debug?{row,column,release:Boolean(release)}:undefined});
    if(column===2){
      const newRelease=Boolean(release&&release!==pRelease);
      const entered=fresh||pColumn!==2||pRow!==row;
      const tooSoon=st.fireRow===row&&st.fireTick!=null&&time-st.fireTick<3&&time>=st.fireTick;
      if((entered||newRelease)&&(newRelease||!tooSoon)){
        st.fireTick=time;st.fireRow=row;
        emit('boss.<slug>.p<phase>.<row>.fire',{slug,phase,row:ROWS[row-1]},{x:bossX(),pose:debug?{row,column,release:Boolean(release)}:undefined});
      }
    }
  }

  // ---- §5.2 C: phase-shift progress on the presentation clock, and pause/resume ----
  let shiftClock=null,lastMode=null;
  function pollShift(){
    if(!player||!boss){shiftClock=null;return;}
    const cb=codebreak(),shifting=(phaseShift>0)||(cb&&boss.shift>0);
    if(!shifting){shiftClock=null;held.transformVars=null;held.transform=null;return;}
    const clock=typeof storyTransition!=='undefined'?storyTransition:null;
    const pos=fn(clock,'position')?clock.position(boss):null;
    // The shift's first tick runs before the presentation clock takes it (game.js storyFrame steps
    // the clock before update()). Wait one frame: the clock then owns it (and holds the tick), or
    // the transition has no art and the tick count has moved on.
    if(pos==null&&!shiftClock&&(cb?boss.shift===1:phaseShift===1)&&fn(clock,'position'))return;
    const end=typeof STAGE_SHIFT_END==='number'?STAGE_SHIFT_END:96;
    const remaining=Math.max(0,pos!=null?(299-pos)/60:cb?(80-boss.shift)/60:(end-phaseShift)/60);
    const first=!shiftClock;
    if(first)shiftClock={remaining0:remaining,total:0,remaining:0};
    shiftClock.total=pos!=null?5:shiftClock.remaining0;shiftClock.remaining=remaining;
    director('phase.shift.progress',{remaining,total:shiftClock.total,running:mode==='play'},!first);
  }
  // Story pauses through setOverlay('paused') and through feedbackPause() (mode only); both reach
  // the director's pause duck through ArcadeAudio.music.duck. Here: what this file started.
  function watchMode(){
    const now=typeof mode==='string'?mode:null;
    if(now===lastMode)return;
    const was=lastMode;lastMode=now;
    if(was==='play'&&now==='paused')stopHeld(.08,true);
    else if(was==='paused'&&now==='play')resumeHeld();
    else if(now!=='play'&&now!=='paused')stopHeld(.12);
  }
  function onFrame(){
    if(!H.enabled){if(engineLoop.voice||engineLoop.kind)stopEngineLoop(.05);if(bossIdle.voice||bossIdle.key)stopBossIdle(.05);return;}
    frameNo++;
    try{watchMode();}catch(e){fail(e,'pause watch');}
    pollShift();
    try{syncEngineLoop();}catch(e){fail(e,'vehicle loop');}
    try{syncBossIdle();}catch(e){fail(e,'boss idle');}
  }

  // ---- legacy sound() keys (§5.6) ----
  function airJumpNow(){
    const p=player,q=p&&seatSnaps.get(p);
    return Boolean(p&&q&&q.airJump===true&&p.airJump===false);
  }
  function hazardLevel(key){
    const colon=key.indexOf(':'),f=Number(key.slice(0,colon)),e=Number(key.slice(colon+1));
    return e===140&&f>=380&&(f-380)%35===0&&(f-380)/35===levelIndex;
  }
  function when(rule,key){
    switch(rule.when){
      case undefined:return true;
      case 'flying':return flying();
      case 'naval':return naval();
      case 'codebreak':return codebreak();
      case 'jet':return levelId()===7;
      case 'airJump':return airJumpNow();
      case 'hazardLevel':return hazardLevel(key);
      default:{const m=/^level:(\d+)$/.exec(rule.when);return Boolean(m)&&Number(m[1])===levelIndex;}
    }
  }
  const split=s=>typeof s==='string'&&s?s.split('|'):[];
  function legacyRules(key){
    if(Object.prototype.hasOwnProperty.call(LEGACY,key))return LEGACY[key];
    return hazardLevel(key)?LEGACY['${380+levelIndex*35}:140']:null;
  }
  // A rule's candidate names per encounter and phase, built once.
  const ruleNames=new WeakMap();
  function legacyNames(rule,slug,phase){
    let bySlug=ruleNames.get(rule);
    if(!bySlug)ruleNames.set(rule,bySlug=new Map());
    let byPhase=bySlug.get(slug);
    if(!byPhase)bySlug.set(slug,byPhase=new Map());
    let names=byPhase.get(phase);
    if(!names){
      const vars={slug,phase};
      names=[...split(rule.prefer),rule.event,...split(rule.fallback)].map(n=>fill(n,vars)).filter(n=>!/<\w+>/.test(n));
      byPhase.set(phase,names);
    }
    return names;
  }
  function resolveLegacy(key){
    if(!H.enabled)return null;
    try{
      key=String(key);
      const rules=legacyRules(key);
      if(!rules)return null;
      for(const rule of rules){
        if(!when(rule,key))continue;
        const event=pick(legacyNames(rule,slugNow(),bossPhase()));
        const out={event};
        const x=/^(player|coop)\./.test(rule.event)?num(player?.x):bossX();
        if(x!==undefined)out.x=x;
        if(rule.delay)out.delay=rule.delay;
        if(rule.vehicle)out.vehicle=rule.vehicle==='flight'?(naval()?'boat':levelId()===7?'jet':'ufo'):rule.vehicle;
        if(logging())record('legacy',event,{key,x:out.x,delay:out.delay});
        return out;
      }
      return null;
    }catch(e){fail(e,'legacy '+key);return null;}
  }

  // ---- wrappers ----
  // Each wrapper calls the original with the same this/arguments outside any try/catch and returns
  // its value (a throw passes through untouched); only the audio work around it is caught.
  // `get` reads the global binding and `set` assigns it (game.js declares them with `function`, so
  // a later classic script can reassign them, as boss-presentation-hooks.js does).
  function wrapGlobal(name,get,set,make){
    try{
      const original=get();
      if(typeof original!=='function')return;
      set(make(original));
    }catch(e){fail(e,'wrap '+name);}
  }
  function wrapProperty(object,name,make){
    try{
      if(!object||typeof object[name]!=='function')return;
      object[name]=make(object[name]);
    }catch(e){fail(e,'wrap .'+name);}
  }

  // update(): the per-tick diff, after the call (§5.2 B). Skipped until there is a context.
  wrapGlobal('update',()=>typeof update==='function'?update:null,w=>{update=w;},original=>function(){
    if(!H.enabled||!active()){last=null;return original.apply(this,arguments);}
    let pre=null;
    try{pre=last&&last.run===(players||player)?last:null;if(!pre){reseed();pre=last;}}catch(e){fail(e,'update pre');}
    const result=original.apply(this,arguments);
    try{
      // Counts sim ticks for the engine's per-frame start budget: a catch-up burst (many ticks without
      // a frame, e.g. after a hidden tab) starts no sounds instead of a pile-up.
      sound()?.simTick?.();
      // A reseed inside the call (a restart, a co-op restore) starts the diff over next tick.
      if(last!==pre)last=null;
      else{
        const post=snap();
        if(pre&&post&&post.run===pre.run)diff(pre,post);
        last=post;
      }
    }catch(e){fail(e,'update diff');last=null;}
    return result;
  });
  // begin(): a new run (also every retry). Reseed (which stops this file's long sounds), ask for the
  // encounter's pack, and the boss's entrance.
  wrapGlobal('begin',()=>typeof begin==='function'?begin:null,w=>{begin=w;},original=>function(index,carryShield,checkpointPhase){
    const result=original.apply(this,arguments);
    try{
      if(!H.enabled)return result;
      reseed();
      const slug=slugNow();
      packs('want','encounter:'+slug,1);
      if(slug&&checkpointPhase!==2&&player)emit('boss.<slug>.intro',{slug},{x:bossX()});
    }catch(e){fail(e,'begin');}
    return result;
  });
  const retryHint=name=>original=>function(){
    try{if(H.enabled&&(name!=='retryCurrentPhase'||coopConfig?.kind!=='online'))hint('retry');}catch(e){fail(e,name);}
    return original.apply(this,arguments);
  };
  wrapGlobal('retryCurrentPhase',()=>typeof retryCurrentPhase==='function'?retryCurrentPhase:null,w=>{retryCurrentPhase=w;},retryHint('retryCurrentPhase'));
  wrapGlobal('restartFullRun',()=>typeof restartFullRun==='function'?restartFullRun:null,w=>{restartFullRun=w;},retryHint('restartFullRun'));
  // returnToTitle(): the run is gone. Stop what it started and release every encounter pack but the
  // one the title screen now shows (refreshTitleReadiness, called inside, already wants it).
  wrapGlobal('returnToTitle',()=>typeof returnToTitle==='function'?returnToTitle:null,w=>{returnToTitle=w;},original=>function(){
    const result=original.apply(this,arguments);
    try{
      if(!H.enabled||mode!=='title')return result;
      reseed();
      const keep=H.slugForIndex(Number(levelSelect.value));
      if(typeof LEVELS!=='undefined')for(let i=0;i<LEVELS.length;i++){const slug=H.slugForIndex(i);if(slug&&slug!==keep)packs('release','encounter:'+slug);}
    }catch(e){fail(e,'returnToTitle');}
    return result;
  });
  wrapGlobal('setOverlay',()=>typeof setOverlay==='function'?setOverlay:null,w=>{setOverlay=w;},original=>function(next,label,title,description){
    const before=mode;
    const result=original.apply(this,arguments);
    try{
      if(!H.enabled)return result;
      director('screen',{mode:next,label});
      if(next!=='play'&&lowOn){lowOn=false;director('lowhealth',{on:false});}
      if(next==='lost'&&(before==='play'||before==='paused')){
        const x=num(player?.x);
        emit('player.death',null,{x});
        if(FALL.test(String(label||''))||FALL.test(String(description||'')))emit('player.fall',null,{x});
      }
    }catch(e){fail(e,'setOverlay');}
    return result;
  });
  wrapGlobal('announce',()=>typeof announce==='function'?announce:null,w=>{announce=w;},original=>function(message,frames){
    const result=original.apply(this,arguments);
    try{if(H.enabled)director('banner',{message:String(message),frames:frames===undefined?110:frames});}catch(e){fail(e,'announce');}
    return result;
  });
  // setCue(): refreshHud calls it every tick. Track the cue from the message itself (no DOM text
  // read); only an edge into an urgent cue or a changed text does any audio work.
  let cueText='',cueUrgent=false,cueAt=-Infinity;
  wrapGlobal('setCue',()=>typeof setCue==='function'?setCue:null,w=>{setCue=w;},original=>function(message){
    const result=original.apply(this,arguments);
    try{
      if(!H.enabled)return result;
      const text=typeof message==='string'?message:'',was=cueUrgent,prev=cueText;
      cueUrgent=Boolean(ui?.cue?.classList?.contains('urgent'));cueText=text;
      if(!playing())return result;
      if(cueUrgent&&!was)emit(/^SHIELD NOW/.test(text)?'hud.cue.shield':'hud.cue.urgent');
      else if(text&&text!==prev){
        const stamp=root.performance?.now?.()??Date.now();
        if(stamp-cueAt>=500){cueAt=stamp;emit('hud.cue.change');}
      }
    }catch(e){fail(e,'setCue');}
    return result;
  });
  wrapGlobal('prefetchLevel',()=>typeof prefetchLevel==='function'?prefetchLevel:null,w=>{prefetchLevel=w;},original=>function(index){
    const result=original.apply(this,arguments);
    try{packs('want','encounter:'+H.slugForIndex(index),index===levelIndex?1:4);}catch(e){fail(e,'prefetchLevel');}
    return result;
  });
  wrapGlobal('releaseLevelArt',()=>typeof releaseLevelArt==='function'?releaseLevelArt:null,w=>{releaseLevelArt=w;},original=>function(keep){
    const result=original.apply(this,arguments);
    try{
      const kept=new Set((Array.isArray(keep)?keep:[]).map(i=>H.slugForIndex(i)));
      if(typeof LEVELS!=='undefined')for(let i=0;i<LEVELS.length;i++){const slug=H.slugForIndex(i);if(slug&&!kept.has(slug))packs('release','encounter:'+slug);}
    }catch(e){fail(e,'releaseLevelArt');}
    return result;
  });
  wrapGlobal('refreshTitleReadiness',()=>typeof refreshTitleReadiness==='function'?refreshTitleReadiness:null,w=>{refreshTitleReadiness=w;},original=>function(){
    const result=original.apply(this,arguments);
    try{if(mode==='title'||mode==='won')packs('want','encounter:'+H.slugForIndex(Number(levelSelect.value)),1);}catch(e){fail(e,'refreshTitleReadiness');}
    return result;
  });
  // hurt(): a shield that took the hit, or god mode absorbing it. The hit itself is legacy 135:47.
  // The before-values are locals, so a call allocates nothing.
  wrapGlobal('hurt',()=>typeof hurt==='function'?hurt:null,w=>{hurt=w;},original=>function(){
    let armed=false,who=null,hp0=0,inv0=0,god0=0,shield0=0;
    try{if(H.enabled&&player&&mode==='play'){armed=true;who=player;hp0=player.hp;inv0=player.inv;god0=godHits;shield0=player.shield;}}catch{}
    const result=original.apply(this,arguments);
    try{
      if(armed&&player===who){
        if(godHits!==god0)emit('player.hit.god',null,{x:num(player.x)});
        else if(shield0>0&&player.hp===hp0&&player.inv===inv0&&rate(player,'block',12))emit('player.shield.block',null,{x:num(player.x)});
      }
    }catch(e){fail(e,'hurt');}
    return result;
  });
  // hitBoss(): damage dealt (open) or held by the phase-2 shield floor (blocked). Weak hits (3x)
  // keep their legacy 750:970 cue.
  wrapGlobal('hitBoss',()=>typeof hitBoss==='function'?hitBoss:null,w=>{hitBoss=w;},original=>function(shot,damage){
    let armed=false,hp0=0,open0=false;
    try{if(H.enabled&&boss&&mode==='play'){armed=true;hp0=boss.hp;open0=exposedNow(boss);}}catch{}
    const result=original.apply(this,arguments);
    try{
      if(armed&&boss&&typeof boss.hp==='number'){
        const slug=slugNow(),x=num(shot?.x)??bossX(),cls=HIT_CLASS[shot?.shape];
        if(boss.hp<hp0){
          if(damage!==3||cls)emit(cls?'boss.<slug>.hit.'+cls:'boss.<slug>.hit',{slug},{x,kind:shot?.shape,damage,open:open0});
        }else if(hp0>0&&boss.hp===hp0)emit('boss.<slug>.hit.blocked',{slug},{x,kind:shot?.shape});
      }
    }catch(e){fail(e,'hitBoss');}
    return result;
  });
  // enemyShotContact(): a shot that overlaps a dashing pilot passes through (dash evade).
  const evaded=new WeakSet();
  wrapGlobal('enemyShotContact',()=>typeof enemyShotContact==='function'?enemyShotContact:null,w=>{enemyShotContact=w;},original=>function(shot){
    const result=original.apply(this,arguments);
    try{
      if(H.enabled&&result&&player?.dash>0&&shot&&typeof shot==='object'&&!evaded.has(shot)&&playing()){
        evaded.add(shot);emit('player.dash.evade',null,{x:num(player.x)});
      }
    }catch(e){fail(e,'enemyShotContact');}
    return result;
  });
  // fireCodeWeapon('bomb'): the Codebreak bomb throw has no sound() call.
  wrapGlobal('fireCodeWeapon',()=>typeof fireCodeWeapon==='function'?fireCodeWeapon:null,w=>{fireCodeWeapon=w;},original=>function(shape){
    const result=original.apply(this,arguments);
    try{if(H.enabled&&shape==='bomb'&&playing())emit('player.bomb.throw',null,{x:num(player?.x)});}catch(e){fail(e,'fireCodeWeapon');}
    return result;
  });

  // ArcadeBossSheets properties (boss-presentation-hooks.js calls them through the object).
  const sheets=root.ArcadeBossSheets;
  wrapProperty(sheets,'drawBoss',original=>function(ctx,id,phase,pose){
    const result=original.apply(this,arguments);
    try{if(H.enabled)observePose(ctx,id,phase,pose);}catch(e){fail(e,'drawBoss');}
    return result;
  });
  wrapProperty(sheets,'recordProjectileLaunch',original=>function(owner,tick,spec){
    const result=original.apply(this,arguments);
    try{
      if(H.enabled&&spec&&playing()){
        const id=Number.parseInt(spec.id,10),slug=SLUGS[id],phase=spec.phase===1?2:1;
        if(slug){
          const heavy=(spec.size||0)>=1.15,opts={x:num(spec.x),size:spec.size};
          if(id===14){
            const anim=SPROTEL_ACTIONS[boss?.move];
            if(anim)emit('proj.<slug>.p<phase>.<anim>.launch',{slug,phase,anim},opts,spec.mounted?undefined:'first');
          }else{
            const row=heavy?'H':ROWS[((spec.variant|0)%3+3)%3];
            emit('proj.<slug>.p<phase>.<row>.launch',{slug,phase,row},opts,heavy?'heavy':spec.mounted?'light':'first');
          }
        }
      }
    }catch(e){fail(e,'recordProjectileLaunch');}
    return result;
  });
  wrapProperty(sheets,'addProjectileHit',original=>function(owner,tick,spec){
    const result=original.apply(this,arguments);
    try{
      if(H.enabled&&spec&&playing()){
        const slug=SLUGS[Number.parseInt(spec.id,10)],kind=['hit','guard','water','bounce'].includes(spec.kind)?spec.kind:'hit';
        if(slug)emit('proj.<slug>.p<phase>.impact.<kind>',{slug,phase:spec.phase===1?2:1,kind,material:kind==='water'?'water':MATERIAL[slug]},{x:num(spec.x)});
      }
    }catch(e){fail(e,'addProjectileHit');}
    return result;
  });
  // Results: a new best, and newly unlocked Sprotos (director stingers after the victory sting).
  const hub=root.ArcadeHub;
  for(const name of ['recordBest','recordCoopBest'])wrapProperty(hub,name,original=>function(){
    const result=original.apply(this,arguments);
    try{if(H.enabled&&result&&result.improved)director('record',{});}catch(e){fail(e,name);}
    return result;
  });
  wrapProperty(root.ArcadeDialogue,'onClear',original=>function(info){
    const result=original.apply(this,arguments);
    try{if(H.enabled&&info&&Array.isArray(info.opened)&&info.opened.length)director('unlock',{count:info.opened.length});}catch(e){fail(e,'onClear');}
    return result;
  });
  wrapProperty(root.ArcadeStoryCoop,'restore',original=>function(){
    const result=original.apply(this,arguments);
    try{if(H.enabled)reseed();}catch(e){fail(e,'coop restore');}
    return result;
  });

  // ---- engine wiring: gesture bridge, legacy resolver, frame poller, initial director state ----
  const S=sound();
  if(S){
    // §4.3: the engine's capture-phase gesture creates the context before game.js's Start handler
    // runs, so `if (!audio && window.AudioContext)` (game.js) finds and reuses it: one context for
    // the page. game.js declares `audio` without a value, so test the value; a page without
    // game.js's binding throws a ReferenceError here, which is caught and ignored.
    if(fn(S,'onContext'))try{S.onContext(ctx=>{try{if(ctx&&!audio)audio=ctx;}catch{}});}catch(e){fail(e,'onContext');}
    if(fn(S,'setLegacyResolver'))try{S.setLegacyResolver(key=>resolveLegacy(key));}catch(e){fail(e,'setLegacyResolver');}
    if(fn(S,'onFrame'))try{S.onFrame(()=>{try{onFrame();}catch(e){fail(e,'onFrame');}});}catch(e){fail(e,'onFrame');}
  }
  // loadInitialLevel() set the title state before this file ran (or will, still 'loading').
  try{if(typeof mode!=='undefined'&&(mode==='title'||mode==='loading'))director('menu',{});}catch(e){fail(e,'menu');}
  H.installed=true;
})(typeof window!=='undefined'?window:globalThis);
