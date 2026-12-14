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
  const EVENTS=/* audio-events:begin */["player.land","player.footstep","player.crouch","player.shield.end","player.shield.ready","player.dash.ready","player.shield.block","player.hit.god","player.dash.evade","player.bomb.throw","player.death","player.fall","pickup.heart.spawn","pickup.shield.spawn","pickup.heart.expire_warning","pickup.shield.expire_warning","pickup.heart.expire","pickup.shield.expire","pickup.heart.collect","pickup.shield.collect","pickup.shield.absorb","pickup.shield.end","phase.refill","coop.seat.down","coop.revive.progress","coop.seat.drop","boss.<slug>.intro","boss.<slug>.p<phase>.<row>.windup","boss.<slug>.p<phase>.<row>.fire","boss.sprotel.p1.walk.step","proj.marina.p<phase>.<row>.launch","proj.redkev.p<phase>.<row>.launch","proj.lastlight.p<phase>.<row>.launch","proj.mudline.p<phase>.<row>.launch","proj.ranch.p<phase>.<row>.launch","proj.neon.p<phase>.<row>.launch","proj.circuit.p<phase>.<row>.launch","proj.moonkeep.p<phase>.<row>.launch","proj.crown.p<phase>.<row>.launch","proj.hatchery.p<phase>.<row>.launch","proj.verse.p<phase>.<row>.launch","proj.rooftop.p<phase>.<row>.launch","proj.codebreak.p<phase>.<row>.launch","proj.sprotel.p<phase>.<anim>.launch","proj.<slug>.p<phase>.impact.<kind>","boss.<slug>.hit","boss.<slug>.hit.heavy","boss.<slug>.hit.missile","boss.<slug>.hit.laser","boss.<slug>.hit.blocked","boss.<slug>.exposed","boss.<slug>.move.rush.start","boss.<slug>.move.<signature>.start","boss.sprotel.move.sprotelDiskLaser.start","boss.sprotel.move.sprotelSoundWave.start","boss.<slug>.transform.start","boss.<slug>.barrage.start","boss.<slug>.barrage.end","boss.marina.barrage.wave","boss.redkev.barrage.wave","boss.lastlight.barrage.wave","boss.mudline.barrage.wave","boss.ranch.barrage.wave","boss.neon.barrage.wave","boss.circuit.barrage.wave","boss.moonkeep.barrage.wave","boss.crown.barrage.wave","boss.hatchery.barrage.wave","boss.verse.barrage.wave","boss.rooftop.barrage.wave","boss.codebreak.barrage.wave","arena.neon.train","hud.cue.urgent","hud.cue.shield","hud.cue.change"]/* audio-events:end */;
  // Sound-map names (audio/sound_manifest.json triggers) tried when the name before them has no
  // playable sound. Placeholders fill from the same values as the event's own.
  const ALIASES=/* audio-aliases:begin */{"player.death":["player.knockout"],"pickup.shield.end":["pickup.shield.timeout"],"coop.seat.drop":["coop.partner.disconnect"],"boss.<slug>.intro":["boss.intro"],"proj.marina.p<phase>.<row>.launch":["boss.marina.p<phase>.<row>.fire","boss.marina.heavy.fire"],"proj.redkev.p<phase>.<row>.launch":["boss.redkev.p<phase>.<row>.fire","boss.redkev.heavy.fire"],"proj.lastlight.p<phase>.<row>.launch":["boss.lastlight.p<phase>.<row>.fire","boss.lastlight.heavy.fire"],"proj.mudline.p<phase>.<row>.launch":["boss.mudline.p<phase>.<row>.fire","boss.mudline.heavy.fire"],"proj.ranch.p<phase>.<row>.launch":["boss.ranch.p<phase>.<row>.fire","boss.ranch.heavy.fire"],"proj.neon.p<phase>.<row>.launch":["boss.neon.p<phase>.<row>.fire","boss.neon.heavy.fire"],"proj.circuit.p<phase>.<row>.launch":["boss.circuit.p<phase>.<row>.fire","boss.circuit.heavy.fire"],"proj.moonkeep.p<phase>.<row>.launch":["boss.moonkeep.p<phase>.<row>.fire","boss.moonkeep.heavy.fire"],"proj.crown.p<phase>.<row>.launch":["boss.crown.p<phase>.<row>.fire","boss.crown.heavy.fire"],"proj.hatchery.p<phase>.<row>.launch":["boss.hatchery.p<phase>.<row>.fire","boss.hatchery.heavy.fire"],"proj.verse.p<phase>.<row>.launch":["boss.verse.p<phase>.<row>.fire","boss.verse.heavy.fire"],"proj.rooftop.p<phase>.<row>.launch":["boss.rooftop.p<phase>.<row>.fire","boss.rooftop.heavy.fire"],"proj.codebreak.p<phase>.<row>.launch":["boss.codebreak.p<phase>.<row>.fire","boss.codebreak.heavy.fire"],"proj.sprotel.p<phase>.<anim>.launch":["boss.sprotel.p<phase>.<anim>.fire"],"proj.<slug>.p<phase>.impact.<kind>":["projectile.impact.<material>"],"boss.<slug>.hit":["boss.hit"],"boss.<slug>.hit.heavy":["boss.hit.heavy","boss.hit"],"boss.<slug>.hit.missile":["boss.hit.missile","boss.hit"],"boss.<slug>.hit.laser":["boss.hit.laser","boss.hit"],"boss.<slug>.hit.blocked":["boss.hit.blocked","boss.hit.armor"],"boss.<slug>.exposed":["boss.exposed"],"boss.<slug>.move.rush.start":["boss.rush"],"boss.<slug>.move.<signature>.start":["boss.<slug>.<signature>"],"boss.sprotel.move.sprotelDiskLaser.start":["boss.sprotel.diskLaser.lock"],"boss.sprotel.move.sprotelSoundWave.start":["boss.sprotel.p2.soundWave.charge"],"boss.<slug>.transform.start":["boss.<slug>.transform"],"boss.<slug>.barrage.start":["barrage.start"],"boss.<slug>.barrage.end":["barrage.end"],"boss.marina.barrage.wave":["boss.marina.barrage.fire"],"boss.redkev.barrage.wave":["boss.redkev.barrage.fire"],"boss.lastlight.barrage.wave":["boss.lastlight.barrage.fire"],"boss.mudline.barrage.wave":["boss.mudline.barrage.fire"],"boss.ranch.barrage.wave":["boss.ranch.barrage.fire"],"boss.neon.barrage.wave":["boss.neon.barrage.fire"],"boss.circuit.barrage.wave":["boss.circuit.barrage.fire"],"boss.moonkeep.barrage.wave":["boss.moonkeep.barrage.fire"],"boss.crown.barrage.wave":["boss.crown.barrage.fire"],"boss.hatchery.barrage.wave":["boss.hatchery.barrage.fire"],"boss.verse.barrage.wave":["boss.verse.barrage.fire"],"boss.rooftop.barrage.wave":["boss.rooftop.barrage.fire"],"boss.codebreak.barrage.wave":["boss.codebreak.barrage.fire"],"arena.neon.train":["arena.nightTransit.train","ambience.neon.p2.train"],"hud.cue.shield":["hud.cue.urgent"]}/* audio-aliases:end */;
  // game.js / codebreak.js sound('freq:end') keys → events (§5.6), for ArcadeSound.legacy(). The
  // first rule whose `when` holds wins. `event` is a sound-map trigger; `prefer` names ('|'-separated)
  // are tried before it and `fallback` names after it, each only when it has a playable sound.
  // `when`: flying (boat, UFO or jet), naval, codebreak, jet, airJump (this tick's jump spent the air
  // jump) or level:<levelIndex>. The hazard key is 380+35*levelIndex; it only matches its own level.
  const LEGACY=/* audio-legacy:begin */{"500:250":[{"when":"codebreak","event":"player.fire.codebreak","fallback":"player.fire","vehicle":"codebreak"},{"when":"flying","event":"player.fire.flight","fallback":"player.fire","vehicle":"flight"},{"event":"player.fire","vehicle":"ground"}],"195:400":[{"when":"airJump","event":"player.jump.air","fallback":"player.jump"},{"event":"player.jump"}],"470:155":[{"when":"flying","event":"player.dash.vehicle","fallback":"player.dash","vehicle":"flight"},{"event":"player.dash","vehicle":"ground"}],"480:850":[{"event":"player.shield.up"}],"590:860":[{"when":"jet","event":"player.missile.fire","prefer":"player.jet.missile"},{"event":"player.missile.fire"}],"215:560":[{"when":"naval","event":"player.torpedo.fire"},{"event":"player.redlaser.fire"}],"260:430":[{"event":"player.bomb.throw"}],"260:630":[{"when":"naval","event":"player.watermine.fire"},{"event":"player.heavy.fire"}],"750:970":[{"event":"boss.hit.weak"}],"135:47":[{"event":"player.hit"}],"102:42":[{"event":"boss.quake","prefer":"boss.<slug>.move.quake.impact"}],"97:38":[{"event":"boss.drop.slam","prefer":"boss.<slug>.move.drop.impact"}],"170:72":[{"event":"player.bomb.explode"}],"380:65":[{"event":"boss.rift.column","prefer":"boss.<slug>.move.rift.column"}],"138:65":[{"event":"boss.eruption.column","prefer":"boss.<slug>.move.eruption.column"}],"190:68":[{"event":"boss.mecha.rocket","prefer":"boss.<slug>.mecha.rocket"}],"340:110":[{"event":"boss.rooftop.p1.A.fire","prefer":"boss.rooftop.shot"}],"570:130":[{"event":"arena.vaultBeam","prefer":"arena.<slug>.vaultbeam|boss.<slug>.p2.arenaHazard"}],"320:730":[{"event":"boss.verse.gemLaser.charge","prefer":"boss.verse.gemlaser.charge"}],"890:185":[{"event":"boss.verse.gemLaser.fire","prefer":"boss.verse.gemlaser.fire"}],"940:150":[{"event":"boss.codebreak.p2.C.fire","prefer":"boss.codebreak.beam|boss.codebreak.p<phase>.C.fire"}],"300:62":[{"event":"boss.ceilingSweep","prefer":"boss.<slug>.move.ceilingSweep.impact|boss.<slug>.ceilingSweep"}],"230:44":[{"event":"boss.shieldPulse","prefer":"boss.<slug>.move.shieldPulse.impact"}],"235:900":[{"event":"boss.death.explode","prefer":"boss.<slug>.death","delay":0.2}],"165:38":[{"event":"boss.codebreak.wreck","prefer":"boss.codebreak.death","delay":0.2}],"310:70":[{"event":"boss.codebreak.summit","fallback":"boss.codebreak.transform","note":"dead today: muted at shift===1 (game.js:638)"}],"520:880":[{"event":"coop.revive"}],"${380+levelIndex*35}:140":[{"when":"hazardLevel","event":"boss.arenaHazard.fire","prefer":"arena.<slug>.hazard|boss.<slug>.p2.arenaHazard"}],"300:100":[{"when":"codebreak","event":"boss.codebreak.p1.A.fire","prefer":"boss.codebreak.shot|boss.codebreak.p<phase>.A.fire"}],"710:100":[{"when":"codebreak","event":"boss.codebreak.p1.A.fire","prefer":"boss.codebreak.shot|boss.codebreak.p<phase>.A.fire"}]}/* audio-legacy:end */;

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

  // ---- logging and failures (never thrown, logged once each) ----
  const failed=new Set();
  function fail(error,where){
    const message=(where?where+': ':'')+String(error&&error.message||error);
    if(failed.has(message))return;
    failed.add(message);H.errors.push(message);
    try{console.warn('[audio-hooks] '+message);}catch{}
  }
  let frameNo=0;
  function record(kind,name,extra){
    if(!H.debug&&!sound()?.debug?.enabled)return;
    const entry={t:typeof time==='number'?time:null,frame:frameNo,kind,name};
    if(extra)for(const k of ['x','delay','key','pose','cands','on','section','remaining','total','running','mode','label','message','slug','heavy','kind','damage','size','open','scope','priority'])
      if(extra[k]!==undefined)entry[k]=extra[k];
    H.log.push(entry);
    if(H.log.length>4000)H.log.splice(0,H.log.length-3000);
  }

  // ---- trigger lookup (§5.5) for picking between a name and its sound-map aliases ----
  let triggerSource=null,exact=null,wild=null;
  const idCache=new Map();
  function triggerTable(){
    const index=root.ArcadeSoundIndex;
    if(!index||typeof index!=='object')return false;
    if(index===triggerSource)return true;
    triggerSource=index;exact=new Map();wild=[];idCache.clear();
    const add=(event,id)=>{
      if(typeof event!=='string'||typeof id!=='string')return;
      if(event.includes('*'))wild.push([event.split('.'),id]);
      else{if(!exact.has(event))exact.set(event,[]);exact.get(event).push(id);}
    };
    if(index.triggers&&typeof index.triggers==='object')for(const [event,ids] of Object.entries(index.triggers))for(const id of [].concat(ids))add(event,id);
    if(index.sounds&&typeof index.sounds==='object')for(const [id,s] of Object.entries(index.sounds))for(const event of [].concat(s?.triggers||[]))add(event,id);
    wild.sort((a,b)=>a[0].filter(s=>s==='*').length-b[0].filter(s=>s==='*').length);
    return true;
  }
  function idsFor(event){
    // The engine's own resolver (same wildcard rules as emit) when it offers one.
    const S=sound();
    if(fn(S,'resolve'))try{const ids=S.resolve(event);if(Array.isArray(ids))return ids;}catch{}
    if(!triggerTable())return null;
    if(idCache.has(event))return idCache.get(event);
    const segs=event.split('.'),ids=[...(exact.get(event)||[])];
    for(const [pattern,id] of wild)if(pattern.length===segs.length&&pattern.every((s,i)=>s==='*'||s===segs[i]))ids.push(id);
    idCache.set(event,ids);
    return ids;
  }
  /** The first name with a decoded sound; else the first with any trigger; else the first. */
  function pick(names){
    if(names.length===1)return names[0];
    const S=sound();let known=null;
    for(const name of names){
      const ids=idsFor(name);
      if(ids===null)return names[0];
      if(!ids.length)continue;
      if(fn(S,'has')&&ids.some(id=>{try{return S.has(id);}catch{return false;}}))return name;
      known??=name;
    }
    return known??names[0];
  }
  function fill(template,vars){
    return template.replace(/<(\w+)>/g,(whole,name)=>vars&&vars[name]!=null?String(vars[name]):whole);
  }
  function namesFor(template,vars){
    const slugged=vars&&vars.slug?template.replace(/<slug>/g,vars.slug):template;
    const aliases=ALIASES[template]||ALIASES[slugged]||[];
    return [template,...[].concat(aliases)].map(name=>fill(name,vars)).filter(name=>!/<\w+>/.test(name));
  }
  /** Emits one SFX event (the first playable of the event and its aliases). */
  function emit(template,vars,opts,filter){
    if(!H.enabled)return null;
    let names=namesFor(template,vars);
    if(filter)names=names.filter((name,i)=>i===0||filter(name));
    if(!names.length)return null;
    const name=pick(names);
    record('sfx',name,{...opts,cands:names.length>1?names:undefined});
    const S=sound();
    if(!fn(S,'emit'))return null;
    try{
      let voice=S.emit(name,opts||{})||null;
      // Without a trigger table to pick from, fall back by trying the aliases in order.
      if(!voice&&idsFor(name)===null)for(const other of names){if(other===name)continue;voice=S.emit(other,opts||{})||null;if(voice)break;}
      return voice;
    }catch(e){fail(e,'emit '+name);return null;}
  }
  function director(name,payload,quiet){
    if(!H.enabled)return;
    if(!quiet)record('director',name,payload);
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
  let last=null,lowOn=false;
  const seatSnaps=new WeakMap(),seatClock=new WeakMap(),seenImpacts=new WeakSet();
  function seatList(){return players?players:player?[player]:[];}
  function snap(){
    if(!player)return null;
    const seats=seatList().map(p=>{
      const s={ref:p,hp:p.hp,grounded:p.grounded,vy:p.vy,airJump:p.airJump,crouch:p.crouch,shield:p.shield||0,
        shieldWait:p.shieldWait||0,dashWait:p.dashWait||0,dash:p.dash||0,distance:p.distance||0,walking:p.walking,
        x:p.x,y:p.y,shieldUntil:p.shieldUntil,absorbedAt:p.absorbedAt,revive:p.reviveProgress||0,connected:p.connected!==false};
      seatSnaps.set(p,s);
      return s;
    });
    const pp=phasePowerupsState,items=pp?.items;
    const pickups=new Map();
    if(items)for(const q of items.pickups||[])pickups.set(q.id,{kind:q.kind,expiresAt:q.expiresAt,x:q.x+(q.w||0)/2});
    return {mode,time,levelIndex,run:players||player,seats,
      boss:boss?{phase:boss.phase,step:boss.step,move:boss.move,hp:boss.hp,section:boss.section,shift:boss.shift||0,
        wreck:boss.wreck||0,x:boss.x,exposed:exposedNow(boss)}:null,
      phaseShift:phaseShift||0,transition:transition||0,density:densityShots?.length||0,
      pp:items?{items,tick:pp.tick,shieldUntil:items.shieldUntil||0,absorbedAt:items.absorbedAt??null,pickups}:null};
  }
  function reseed(){
    try{
      if(last?.density)director('barrage',{on:false});
      if(lowOn){lowOn=false;director('lowhealth',{on:false});}
      last=snap();posePrev.clear();shiftClock=null;
      if(impacts)for(const i of impacts)seenImpacts.add(i);
    }catch(e){fail(e,'reseed');last=null;}
  }
  const PICKUP_KIND=k=>k==='life'?'heart':'shield';
  function rate(ref,key,ticks){
    let clock=seatClock.get(ref);
    if(!clock)seatClock.set(ref,clock={});
    if(clock[key]!=null&&time-clock[key]<ticks&&time>=clock[key])return false;
    clock[key]=time;return true;
  }
  function lowHealthSeat(){
    if(!players)return player?.hp;
    if(coopConfig?.kind==='online'){const own=players[coopConfig.seat];return own?.hp;}
    const standing=players.filter(p=>p.hp>0&&p.connected!==false);
    return standing.length?Math.min(...standing.map(p=>p.hp)):0;
  }
  function diff(pre,post){
    const slug=SLUGS[LEVELS[post.levelIndex]?.id];
    const sfx=pre.mode==='play';
    const phase=post.boss?.phase===2?2:1;
    const chase=typeof isChase==='function'&&isChase(),fly=flying();
    // Seats.
    const preSeats=new Map(pre.seats.map(s=>[s.ref,s]));
    for(const s of post.seats){
      const q=preSeats.get(s.ref);
      if(!q)continue;
      const x=num(s.x);
      if(sfx){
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
    }
    // Pickups (solo items; co-op shares the item list).
    const a=pre.pp,b=post.pp;
    if(sfx&&a&&b&&a.items===b.items){
      for(const [id,q] of b.pickups){
        const kind=PICKUP_KIND(q.kind);
        if(!a.pickups.has(id))emit('pickup.'+kind+'.spawn',null,{x:num(q.x)});
        else if(q.expiresAt-b.tick===60)emit('pickup.'+kind+'.expire_warning',null,{x:num(q.x)});
      }
      for(const [id,q] of a.pickups)if(!b.pickups.has(id)){
        const kind=PICKUP_KIND(q.kind);
        emit('pickup.'+kind+(b.tick>=q.expiresAt?'.expire':'.collect'),null,{x:num(q.x)});
      }
      if(!players){
        if(b.absorbedAt!=null&&b.absorbedAt!==a.absorbedAt)emit('pickup.shield.absorb',null,{x:num(player?.x)});
        else if(a.shieldUntil>a.tick&&b.shieldUntil<=b.tick&&b.absorbedAt===a.absorbedAt)emit('pickup.shield.end',null,{x:num(player?.x)});
      }
    }
    // Boss.
    const pb=pre.boss,nb=post.boss;
    if(pb&&nb&&slug){
      const x=num(nb.x),vars={slug,phase};
      if(sfx&&nb.move&&(nb.step!==pb.step||nb.move!==pb.move)&&!post.phaseShift&&!nb.shift)moveStart(slug,nb.move,phase,x);
      if(nb.phase===pb.phase&&(nb.section||0)>(pb.section||0))director('boss.section',{section:nb.section});
      if(sfx&&nb.exposed&&!pb.exposed&&!post.density)emit('boss.<slug>.exposed',vars,{x});
      const shiftStart=(!pre.phaseShift&&post.phaseShift>0)||(!pb.shift&&nb.shift>0);
      if(shiftStart){
        director('phase.shift.start',{slug});
        emit('boss.<slug>.transform.start',vars,{x});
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
        const wave=densityShots.find(s=>s&&s.age===s.delay+1);
        if(wave)emit('boss.<slug>.barrage.wave',{slug},{x:num(wave.x+(wave.w||0)/2)});
      }
    }
    // Codebreak climb: player shots are absorbed without damage (codebreak.js updateCodePlayerShots).
    if(impacts){
      let fresh=0,fx;
      for(const i of impacts)if(!seenImpacts.has(i)){seenImpacts.add(i);fresh++;fx??=i.x;}
      if(sfx&&fresh&&codebreak()&&post.boss&&post.boss.phase===1&&!post.boss.shift)emit('boss.<slug>.hit.blocked',{slug},{x:num(fx)});
    }
    // Neon Tomorrow phase 2: the transit train crosses every 316 ticks (arena-effects.js drawTransitMotion).
    if(sfx&&LEVELS[post.levelIndex]?.id===5&&post.boss?.phase===2&&post.time%316===0&&!chase){
      const reverse=Math.floor(post.time/316)%2===1,from=reverse?960:336,to=reverse?336:960;
      const S=sound(),opts={x:from,xTo:to,duration:154/60};
      if(fn(S,'panFor'))try{opts.panTo=S.panFor(to);}catch{}
      emit('arena.neon.train',null,opts);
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
  const posePrev=new Map();
  function observePose(ctx,id,phaseIndex,pose){
    if(!pose||ctx?.globalCompositeOperation==='lighter'||!boss)return;
    const key=Number.parseInt(id,10),slug=SLUGS[key];
    if(!slug)return;
    const prev=posePrev.get(key);
    if(prev&&prev.tick===time)return;
    const state={tick:time,row:pose.row|0,column:pose.column|0,animation:pose.animation||null,frame:pose.frame|0,
      release:pose.release||null,fireTick:prev?.fireTick,fireRow:prev?.fireRow};
    posePrev.set(key,state);
    const busy=mode!=='play'||phaseShift||boss.shift||boss.wreck||(typeof boss.hp==='number'&&boss.hp<=0)||densityShots?.length;
    if(busy)return;
    const phase=(phaseIndex|0)+1,x=bossX(),vars={slug,phase};
    if(key===14){
      const anim=state.animation;
      if(!anim)return;
      const log={animation:anim,frame:state.frame};
      if(anim==='walk'){
        if((state.frame===0||state.frame===8)&&(prev?.animation!=='walk'||prev.frame!==state.frame))emit('boss.sprotel.p1.walk.step',vars,{x,pose:log});
        return;
      }
      if(anim==='idle')return;
      vars.row=anim;
      if(state.frame<8&&(!prev||prev.animation!==anim||prev.frame>=8))emit('boss.<slug>.p<phase>.<row>.windup',vars,{x,pose:log});
      if(state.frame>=8&&state.frame<=11&&(!prev||prev.frame<8||prev.animation!==anim))emit('boss.<slug>.p<phase>.<row>.fire',vars,{x,pose:log});
      return;
    }
    const row=state.row,column=state.column;
    if(row<1||row>3)return;
    vars.row=ROWS[row-1];
    const log={row,column,release:Boolean(state.release)};
    if(column===0&&!(prev&&prev.row===row&&prev.column===0))emit('boss.<slug>.p<phase>.<row>.windup',vars,{x,pose:log});
    if(column===2){
      const newRelease=Boolean(state.release&&state.release!==prev?.release);
      const entered=!prev||prev.column!==2||prev.row!==row;
      const tooSoon=state.fireRow===row&&state.fireTick!=null&&time-state.fireTick<3&&time>=state.fireTick;
      if((entered||newRelease)&&(newRelease||!tooSoon)){
        state.fireTick=time;state.fireRow=row;
        emit('boss.<slug>.p<phase>.<row>.fire',vars,{x,pose:log});
      }
    }
  }

  // ---- §5.2 C: phase-shift progress on the presentation clock ----
  let shiftClock=null;
  function pollShift(){
    if(!H.enabled)return;
    frameNo++;
    if(!player||!boss){shiftClock=null;return;}
    const cb=codebreak(),shifting=(phaseShift>0)||(cb&&boss.shift>0);
    if(!shifting){shiftClock=null;return;}
    const clock=typeof storyTransition!=='undefined'?storyTransition:null;
    const pos=fn(clock,'position')?clock.position(boss):null;
    // The shift's first tick runs before the presentation clock takes it (game.js storyFrame steps
    // the clock before update()). Wait one frame: the clock then owns it (and holds the tick), or
    // the transition has no art and the tick count has moved on.
    if(pos==null&&!shiftClock&&(cb?boss.shift===1:phaseShift===1)&&fn(clock,'position'))return;
    const end=typeof STAGE_SHIFT_END==='number'?STAGE_SHIFT_END:96;
    const remaining=Math.max(0,pos!=null?(299-pos)/60:cb?(80-boss.shift)/60:(end-phaseShift)/60);
    const first=!shiftClock;
    if(first)shiftClock={remaining0:remaining};
    const payload={remaining,total:pos!=null?5:shiftClock.remaining0,running:mode==='play'};
    director('phase.shift.progress',payload,!first);
  }

  // ---- legacy sound() keys (§5.6) ----
  function airJumpNow(){
    const p=player,q=p&&seatSnaps.get(p);
    return Boolean(p&&q&&q.airJump===true&&p.airJump===false);
  }
  function hazardLevel(key){
    const [f,e]=key.split(':').map(Number);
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
  function resolveLegacy(key){
    if(!H.enabled)return null;
    try{
      const rules=legacyRules(String(key));
      if(!rules)return null;
      for(const rule of rules){
        if(!when(rule,String(key)))continue;
        const vars={slug:slugNow(),phase:bossPhase()};
        const names=[...split(rule.prefer),rule.event,...split(rule.fallback)].map(n=>fill(n,vars)).filter(n=>!/<\w+>/.test(n));
        const event=pick(names);
        const toPlayer=/^(player|coop)\./.test(rule.event);
        const out={event};
        const x=toPlayer?num(player?.x):bossX();
        if(x!==undefined)out.x=x;
        if(rule.delay)out.delay=rule.delay;
        if(rule.vehicle)out.vehicle=rule.vehicle==='flight'?(naval()?'boat':levelId()===7?'jet':'ufo'):rule.vehicle;
        record('legacy',event,{key:String(key),x:out.x,delay:out.delay});
        return out;
      }
      return null;
    }catch(e){fail(e,'legacy '+key);return null;}
  }

  // ---- wrappers ----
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

  // update(): the per-tick diff, after the call (§5.2 B).
  wrapGlobal('update',()=>typeof update==='function'?update:null,w=>{update=w;},original=>function(){
    if(!H.enabled){last=null;return original.apply(this,arguments);}
    let pre=null;
    try{pre=last&&last.run===(players||player)?last:null;if(!pre){reseed();pre=last;}}catch(e){fail(e,'update pre');}
    const result=original.apply(this,arguments);
    try{
      const post=snap();
      if(pre&&post&&post.run===pre.run)diff(pre,post);
      last=post;
    }catch(e){fail(e,'update diff');}
    return result;
  });
  // begin(): a new run. Reseed, ask for the encounter's pack, and the boss's entrance.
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
  wrapGlobal('returnToTitle',()=>typeof returnToTitle==='function'?returnToTitle:null,w=>{returnToTitle=w;},original=>function(){
    const result=original.apply(this,arguments);
    try{if(H.enabled)reseed();}catch(e){fail(e,'returnToTitle');}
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
  let cueAt=-Infinity;
  wrapGlobal('setCue',()=>typeof setCue==='function'?setCue:null,w=>{setCue=w;},original=>function(message){
    let wasUrgent=false,text='';
    try{wasUrgent=Boolean(ui?.cue?.classList?.contains('urgent'));text=ui?.cue?.textContent||'';}catch{}
    const result=original.apply(this,arguments);
    try{
      if(!H.enabled||!playing())return result;
      const urgent=Boolean(ui?.cue?.classList?.contains('urgent')),now=ui?.cue?.textContent||'';
      const stamp=root.performance?.now?.()??Date.now();
      if(urgent&&!wasUrgent)emit(/^SHIELD NOW/.test(now)?'hud.cue.shield':'hud.cue.urgent');
      else if(now&&now!==text&&stamp-cueAt>=500){cueAt=stamp;emit('hud.cue.change');}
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
  wrapGlobal('hurt',()=>typeof hurt==='function'?hurt:null,w=>{hurt=w;},original=>function(){
    let pre=null;
    try{if(H.enabled&&player)pre={p:player,hp:player.hp,inv:player.inv,god:godHits,shield:player.shield,mode};}catch{}
    const result=original.apply(this,arguments);
    try{
      if(pre&&pre.mode==='play'&&player===pre.p){
        const x=num(player.x);
        if(godHits!==pre.god)emit('player.hit.god',null,{x});
        else if(pre.shield>0&&player.hp===pre.hp&&player.inv===pre.inv&&rate(player,'block',12))emit('player.shield.block',null,{x});
      }
    }catch(e){fail(e,'hurt');}
    return result;
  });
  // hitBoss(): damage dealt (open) or held by the phase-2 shield floor (blocked). Weak hits (3x)
  // keep their legacy 750:970 cue.
  wrapGlobal('hitBoss',()=>typeof hitBoss==='function'?hitBoss:null,w=>{hitBoss=w;},original=>function(shot,damage){
    let pre=null;
    try{if(H.enabled&&boss)pre={hp:boss.hp,open:exposedNow(boss),mode};}catch{}
    const result=original.apply(this,arguments);
    try{
      if(pre&&pre.mode==='play'&&boss&&typeof boss.hp==='number'){
        const slug=slugNow(),x=num(shot?.x)??bossX(),cls=HIT_CLASS[shot?.shape];
        if(boss.hp<pre.hp){
          if(damage!==3||cls)emit(cls?'boss.<slug>.hit.'+cls:'boss.<slug>.hit',{slug},{x,kind:shot?.shape,damage,open:pre.open});
        }else if(pre.hp>0&&boss.hp===pre.hp)emit('boss.<slug>.hit.blocked',{slug},{x,kind:shot?.shape});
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
  // Fallback presentation poller when the engine has no onFrame.
  let onFrameInstalled=false;
  wrapGlobal('render',()=>typeof render==='function'?render:null,w=>{render=w;},original=>function(){
    const result=original.apply(this,arguments);
    if(!onFrameInstalled)try{pollShift();}catch(e){fail(e,'render poll');}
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
          const heavy=(spec.size||0)>=1.15,x=num(spec.x),opts={x,size:spec.size};
          if(id===14){
            const anim=SPROTEL_ACTIONS[boss?.move];
            if(anim)emit('proj.<slug>.p<phase>.<anim>.launch',{slug,phase,anim},opts,()=>Boolean(spec.mounted));
          }else{
            const row=heavy?'H':ROWS[((spec.variant|0)%3+3)%3];
            emit('proj.<slug>.p<phase>.<row>.launch',{slug,phase,row},opts,
              name=>heavy?/\.heavy\.fire$/.test(name):Boolean(spec.mounted)&&!/\.heavy\.fire$/.test(name));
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
    // runs, so `if (!audio && window.AudioContext)` (game.js) finds and reuses it.
    // game.js declares `audio` without a value, so test the value; a page without game.js's
    // binding throws a ReferenceError here, which is caught and ignored.
    if(fn(S,'onContext'))try{S.onContext(ctx=>{try{if(ctx&&!audio)audio=ctx;}catch{}});}catch(e){fail(e,'onContext');}
    if(fn(S,'setLegacyResolver'))try{S.setLegacyResolver(key=>resolveLegacy(key));}catch(e){fail(e,'setLegacyResolver');}
    if(fn(S,'onFrame'))try{S.onFrame(()=>{try{pollShift();}catch(e){fail(e,'onFrame');}});onFrameInstalled=true;}catch(e){fail(e,'onFrame');}
  }
  // loadInitialLevel() set the title state before this file ran (or will, still 'loading').
  try{if(typeof mode!=='undefined'&&(mode==='title'||mode==='loading'))director('menu',{});}catch(e){fail(e,'menu');}
  H.installed=true;
})(typeof window!=='undefined'?window:globalThis);
