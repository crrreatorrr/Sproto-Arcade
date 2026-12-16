/* Machine Trials audio hooks (index.html only, loaded right after rework.js). Presentation only.
   After each advanced World.step, rework.js calls ArcadeBossSheets.projectileHitsTrial(world); this
   file wraps that property, calls the original first, then reads the world and turns what changed
   into ArcadeSound events (SFX) and ArcadeSound.director events (music). A per-frame poller covers
   run start, retry, pause, the phase-change clock and the curtain screens.
   Rules (docs/audio/SOUND_ARCHITECTURE.md §2.1 rule 6, §5.3, §5.4, §6.6):
   - never write world state, never draw from any RNG, never call a simulation method;
   - the original's return value and throw pass through untouched; audio errors are caught and logged once;
   - every engine call is guarded (window.ArcadeSound may be absent), so the page plays as before without it.
   Kill switch for determinism checks: ArcadeTrialsAudio.enabled=false (or ArcadeAudioHooks.enabled=false). */
(function(root){
'use strict';
// Event names this file can emit through ArcadeSound.emit. Trials-only moments use the sound
// map's trigger names (audio/sound_manifest.json). Moments Story also has use Story's names
// (audio-hooks.js); where the sound map names one differently, the Story name is tried first
// and the sound-map name second (the first that plays wins), so both are declared here.
// Templates use the §5.1 tables (<anim> = Sprotel animation).
// hud.cue.change and ui.trials.start are emitted by rework.js tone().
// Fallback chains this file tries at run time (first playable wins), declared for qa/audio-coverage.test.cjs.
const ALIASES=/* audio-aliases:begin */{"pickup.shield.end":["pickup.shield.timeout"],"proj.<slug>.p<phase>.<row>.launch":["boss.slowMissile.launch","boss.<slug>.heavy.fire","boss.pressure.fire"],"proj.sprotel.p<phase>.<anim>.launch":["boss.sprotel.p<phase>.<anim>.fire"],"boss.<slug>.heavy.fire":["boss.slowMissile.launch"],"boss.<slug>.barrage.start":["barrage.start"],"boss.<slug>.barrage.end":["barrage.end"],"boss.<slug>.barrage.wave":["boss.<slug>.barrage.fire","barrage.start"],"boss.<slug>.barrage.fire":["barrage.start"],"boss.<slug>.transform.start":["boss.<slug>.transform"],"boss.<slug>.death":["boss.death.explode"],"ui.trials.start":["ui.start"]}/* audio-aliases:end */;
const EVENTS=/* audio-events:begin */["player.jump","player.jump.air","player.land","player.land.naval","player.dash","player.dash.vehicle","player.dash.ready","player.shield.up","player.shield.ready","player.hit","player.death","player.fall","player.knockout","player.fire","player.fire.flight","player.fire.codebreak","player.redlaser.fire","player.beam.fire","player.missile.fire","player.heavy.fire","player.ball.fire","player.torpedo.fire","player.watermine.fire","player.bomb.explode","player.projectile.bounce","player.counter.dash","player.counter.shield","player.dash.evade","player.shield.block","target.hit","boss.hit","boss.death.pop","target.deflect","shot.deflect","boss.lastlight.reflection","boss.lastlight.coverReturn","weapon.prism-rail.fire","weapon.prism-rail.hit","weapon.ricochet-mine.fire","weapon.ricochet-mine.bounce","weapon.ricochet-mine.blast","weapon.echo-decoy.deploy","weapon.echo-decoy.lure","weapon.pickup.spawn","weapon.pickup.collect","weapon.switch","weapon.empty","pickup.heart.spawn","pickup.shield.spawn","pickup.heart.collect","pickup.shield.collect","pickup.heart.expire","pickup.shield.expire","pickup.heart.expire_warning","pickup.shield.expire_warning","pickup.shield.absorb","pickup.shield.end","pickup.shield.timeout","barrage.start","barrage.end","boss.slowMissile.launch","boss.pressure.fire","boss.death.explode","boss.<slug>.p<phase>.<row>.windup","boss.<slug>.p<phase>.<row>.fire","proj.<slug>.p<phase>.<row>.launch","boss.<slug>.heavy.fire","boss.<slug>.barrage.start","boss.<slug>.barrage.end","boss.<slug>.barrage.wave","boss.<slug>.barrage.fire","boss.<slug>.transform.start","boss.<slug>.transform","boss.<slug>.death","hud.cue.change","ui.trials.start","projectile.impact.water","proj.sprotel.p<phase>.<anim>.launch","player.vehicle.speedboat","player.vehicle.ufo","player.vehicle.jet","boss.<slug>.p<phase>.idle"]/* audio-events:end */;
// Director events (a separate namespace, never triggers; §9.2).
const DIRECTOR_EVENTS=['menu','run.start','screen','pause','lowhealth','barrage','phase.shift.start','phase.shift.progress','phase.two.start','boss.defeat','record'];
const SLUGS={1:'marina',2:'lastlight',3:'mudline',4:'ranch',5:'neon',6:'circuit',7:'moonkeep',8:'crown',9:'hatchery',10:'verse',11:'rooftop',12:'codebreak',13:'redkev',14:'sprotel'};
const ROWS=['A','B','C'];
const TRACE_MAX=600;
const api={enabled:true,EVENTS,DIRECTOR_EVENTS,SLUGS,trace:[],traced:0,errors:0,levelId,slug,installed:false};
const logged=new Set();
function logOnce(error){api.errors++;const key=String(error&&error.message||error);if(logged.has(key))return;logged.add(key);try{console.warn('[trials-audio]',error);}catch{}}
function off(){return api.enabled===false||root.ArcadeAudioHooks?.enabled===false;}
function levelId(w){return Number.parseInt(w?.stage?.id,10)||0;}
function slug(w){return SLUGS[levelId(w)]||'unknown';}
function note(kind,name,tick,payload){api.traced++;const t=api.trace;t.push(payload===undefined?{tick,kind,name}:{tick,kind,name,payload});if(t.length>TRACE_MAX)t.splice(0,t.length-TRACE_MAX);}
// There is something to hear only with a running engine context and an unmuted master; otherwise
// the hooks still trace and still drive the director (music state), but skip the SFX lookups.
function quiet(){
 const S=root.ArcadeSound;
 if(!S||typeof S.emit!=='function'||S.state!=='running')return true;
 const a=root.ArcadeAudio;
 return Boolean(a&&(a.muted||!(a.volume>0)));
}
// SFX: try each name in order; stop at the first that plays (emit returns a voice).
function sfx(names,opts,tick){
 const list=Array.isArray(names)?names:null;
 note('sfx',list?list[0]:names,tick);
 if(quiet())return null;
 const S=root.ArcadeSound;
 if(!list){try{return S.emit(names,opts)||null;}catch(e){logOnce(e);return null;}}
 for(const name of list){let voice=null;try{voice=S.emit(name,opts);}catch(e){logOnce(e);}if(voice)return voice;}
 return null;
}
function director(name,payload,tick){
 if(name!=='phase.shift.progress')note('director',name==='screen'&&payload?.mode?'screen:'+payload.mode:name,tick,payload);
 try{root.ArcadeSound?.director?.event?.(name,payload);}catch(e){logOnce(e);}
}
function packs(){return root.ArcadeSound?.packs||null;}
const sheets=()=>root.ArcadeBossSheets;
const at=(w,x,extra)=>({x,viewLeft:w.camera?.x||0,viewWidth:1280,...extra});
function bossX(w){try{const box=sheets()?.machineBox?.(w);if(box&&Number.isFinite(box.x))return box.x+(box.w||0)/2;}catch{}const t=w.targets?.[0];return t?t.x+(t.w||0)/2:(w.camera?.x||0)+1000;}
const isFlying=ph=>Boolean(ph)&&(ph.mode==='flight'||ph.mode==='orbit');
function vehicle(w){const ph=w.phase;return ph?.naval?'boat':w.stage?.number===7?'jet':isFlying(ph)?'ufo':levelId(w)===12?'codebreak':'foot';}

// ---------- Long sounds this file started ----------
// The transform foley follows the phase-change clip: a pause stops it, a resume restarts it at the
// clip's position, and a retry, the main menu or the end of the run stops it for good.
const held={transform:null,meta:null};
function stopHeld(fade=.08,keepMeta=false){
 const v=held.transform;held.transform=null;if(!keepMeta)held.meta=null;
 if(v&&typeof v.stop==='function')try{v.stop(fade);}catch(e){logOnce(e);}
}

// ---------- Per-step snapshot (one per world; records are reused, so a quiet step allocates nothing) ----------
const snapshots=new WeakMap();
function copyPlayer(r,p){r.grounded=!!p.grounded;r.vy=+p.vy||0;r.airJump=!!p.airJump;r.dash=p.dash|0;r.shield=p.shield|0;r.shieldWait=p.shieldWait|0;r.dashWait=p.dashWait|0;r.hp=p.hp|0;return r;}
function resetPp(s,w){
 const pp=w.phasePowerups||null;
 s.pp=pp;s.ppItems.clear();s.ppNow=w.phaseElapsed;s.ppShield=!!(pp&&pp.shieldUntil>w.phaseElapsed);s.ppAbsorbed=pp?.absorbedAt??null;
 if(pp)for(const k of pp.pickups||[])s.ppItems.set(k.id,{kind:k.kind,expiresAt:k.expiresAt,x:k.x+(k.w||0)/2,seen:0});
}
function seedPhase(s,w){
 const p=w.player||{};
 s.phaseIndex=w.phaseIndex;copyPlayer(s.p,p);
 s.shots.clear();for(const shot of w.shots||[])if(!shot.removed)s.shots.set(shot.id,{type:shot.type,bounces:shot.bounces,id:String(shot.id),seen:0});
 s.effects=new WeakSet(w.effects||[]);
 s.pickups.clear();for(const k of w.pickups||[])s.pickups.set(k.id,0);
 const slot=w.weapons?.slot;s.hasSlot=!!slot;s.weapon=slot?slot.weapon:null;
 s.decoyUntil=w.weapons?.decoy?w.weapons.decoy.until:null;
 resetPp(s,w);
 s.barrage=!!w.densityBarrage;s.density=new WeakSet();s.launched=new WeakSet();
 for(const h of w.hazards||[]){if(h.density)s.density.add(h);else if(h.age>=(h.windup||0))s.launched.add(h);}
 s.pose.set=false;s.lastFire[1]=s.lastFire[2]=s.lastFire[3]=-99;s.lastLand=-99;s.lastAuto=-99;
}
function seed(w){
 const s={world:w,attempt:w.attempt,tick:w.tick,state:w.state,events:w.events,eventCount:w.events?.length|0,low:false,stamp:0,
  p:{},shots:new Map(),pickups:new Map(),ppItems:new Map(),pose:{set:false,row:0,column:0,animation:null,frame:0,release:null},lastFire:{1:-99,2:-99,3:-99}};
 seedPhase(s,w);return s;
}

let pickupShieldEvent=false;
function observe(w){
 if(!w||typeof w!=='object'||!w.stage||!w.player)return;
 let s=snapshots.get(w);
 if(!s||s.attempt!==w.attempt||w.tick<s.tick){snapshots.set(w,seed(w));return;}
 if(w.tick===s.tick&&w.events===s.events&&(w.events?.length|0)===s.eventCount)return;
 const tick=w.tick,n=levelId(w),name=slug(w),before=s.p;
 pickupShieldEvent=false;
 // 1. World events, deduped on array identity (the same array survives transition/lost/clear);
 // entries appended to an array already seen (advancePhase/lose/clear outside a step) are new.
 const list=w.events||[],from=list===s.events?s.eventCount:0;
 s.events=list;s.eventCount=list.length;
 for(let i=from;i<list.length;i++)handleEvent(w,s,list[i],name,n,tick);
 // 2. Phase entry (transition finished, P2 starts with a new player and empty arrays).
 if(w.phaseIndex!==s.phaseIndex&&w.state==='playing'){
  director('phase.two.start',{levelId:n,phase:w.phaseIndex+1},tick);
  seedPhase(s,w);s.tick=tick;s.state=w.state;return;
 }
 const wasPlaying=s.state==='playing';
 s.state=w.state;s.tick=tick;
 if(w.state!=='playing'){
  if(s.low){s.low=false;director('lowhealth',{on:false},tick);}
  if(s.barrage){s.barrage=false;director('barrage',{on:false},tick);}
  return;
 }
 if(!wasPlaying){seedPhase(s,w);return;}
 const stamp=++s.stamp;
 const p=w.player,ph=w.phase,flying=isFlying(ph),naval=!!ph?.naval;
 // 3. Player.
 if(!flying){
  if(p.vy<=-11&&p.vy<before.vy-4&&!p.dash){
   const air=before.airJump&&!p.airJump;
   sfx(air?'player.jump.air':'player.jump',at(w,p.x,{vehicle:vehicle(w)}),tick);
  }
  if(p.grounded&&!before.grounded&&before.vy>1.2&&tick-s.lastLand>=8){
   s.lastLand=tick;sfx(naval?['player.land.naval','player.land']:'player.land',at(w,p.x,{heavy:before.vy>=12,vehicle:vehicle(w)}),tick);
  }
 }
 if(p.dash>before.dash)sfx(naval||flying?['player.dash.vehicle','player.dash']:'player.dash',at(w,p.x,{vehicle:vehicle(w)}),tick);
 if(p.shield>before.shield)sfx('player.shield.up',at(w,p.x),tick);
 if(before.shieldWait>0&&!p.shieldWait)sfx('player.shield.ready',at(w,p.x),tick);
 if(before.dashWait>0&&!p.dashWait)sfx('player.dash.ready',at(w,p.x),tick);
 // 4. Player shots, mine bounces, blasts, decoys and splashes.
 let torpedo=false,mineGone=false;
 for(const shot of w.shots||[]){
  if(shot.removed)continue;
  const old=s.shots.get(shot.id);
  if(!old){
   const id=String(shot.id);
   s.shots.set(shot.id,{type:shot.type,bounces:shot.bounces,id,seen:stamp});
   if(/^auto-/.test(id)){if(tick-s.lastAuto>=9){s.lastAuto=tick;sfx(flying&&!naval?['player.fire.flight','player.fire']:n===12?['player.fire.codebreak','player.fire']:'player.fire',at(w,p.x,{vehicle:vehicle(w)}),tick);}}
   else if(/^beam-/.test(id))sfx(vehicle(w)==='jet'?'player.missile.fire':['player.redlaser.fire','player.beam.fire'],at(w,p.x,{vehicle:vehicle(w)}),tick);
   else if(/^ball-/.test(id))sfx(['player.heavy.fire','player.ball.fire'],at(w,p.x,{vehicle:vehicle(w)}),tick);
   else if(/^torpedo-/.test(id)){if(!torpedo){torpedo=true;sfx('player.torpedo.fire',at(w,p.x,{vehicle:vehicle(w)}),tick);}}
   else if(/^water-mine-/.test(id))sfx('player.watermine.fire',at(w,p.x,{vehicle:vehicle(w)}),tick);
   else if(/^prism-/.test(id))sfx('weapon.prism-rail.fire',at(w,p.x),tick);
   else if(/^mine-/.test(id))sfx('weapon.ricochet-mine.fire',at(w,p.x),tick);
   continue;
  }
  if(shot.type==='mine'&&Number.isFinite(old.bounces)&&shot.bounces<old.bounces)
   sfx(/^mine-/.test(old.id)?'weapon.ricochet-mine.bounce':'player.projectile.bounce',at(w,p.x),tick);
  old.type=shot.type;old.bounces=shot.bounces;old.seen=stamp;
 }
 for(const [id,old] of s.shots)if(old.seen!==stamp){s.shots.delete(id);if(old.type==='mine'&&/^mine-/.test(old.id))mineGone=true;}
 for(const e of w.effects||[]){
  if(s.effects.has(e))continue;s.effects.add(e);
  if(e.type==='blast')sfx(mineGone?'weapon.ricochet-mine.blast':'player.bomb.explode',at(w,e.x,{radius:e.radius}),tick);
  else if(e.type==='decoy')sfx('weapon.echo-decoy.deploy',at(w,e.x),tick);
  else if(e.type==='navalSplash')sfx('projectile.impact.water',at(w,e.x),tick);
 }
 // 5. Weapon pickups, slot changes and the decoy lure (the slot read directly: no snapshot copy).
 for(const k of w.pickups||[]){if(!s.pickups.has(k.id))sfx('weapon.pickup.spawn',at(w,k.x,{weapon:k.weapon}),tick);s.pickups.set(k.id,stamp);}
 let collected=false;for(const [id,seen] of s.pickups)if(seen!==stamp){s.pickups.delete(id);collected=true;}
 const slot=w.weapons?.slot,weapon=slot?slot.weapon:null;
 const switched=s.hasSlot&&!!slot&&s.weapon!==weapon;
 if(collected)sfx(switched?'weapon.switch':'weapon.pickup.collect',at(w,p.x,{weapon:weapon??undefined}),tick);
 else if(switched)sfx('weapon.switch',at(w,p.x,{weapon}),tick);
 if(s.hasSlot&&!slot)sfx('weapon.empty',at(w,p.x),tick);
 s.hasSlot=!!slot;s.weapon=weapon;
 const decoy=w.weapons?.decoy,decoyUntil=decoy?decoy.until:null;
 if(s.decoyUntil!==null&&!decoy&&tick<s.decoyUntil)sfx('weapon.echo-decoy.lure',at(w,p.x),tick);
 s.decoyUntil=decoyUntil;
 // 6. Phase heart/shield pickups (collect comes from the phasePickup event).
 const pp=w.phasePowerups||null;
 if(pp!==s.pp)resetPp(s,w);
 else if(pp){
  const now=w.phaseElapsed;
  for(const k of pp.pickups||[]){
   const old=s.ppItems.get(k.id),kind=k.kind==='life'?'heart':'shield';
   if(!old){s.ppItems.set(k.id,{kind:k.kind,expiresAt:k.expiresAt,x:k.x+(k.w||0)/2,seen:stamp});sfx('pickup.'+kind+'.spawn',at(w,k.x+(k.w||0)/2),tick);continue;}
   if(old.expiresAt-s.ppNow>60&&k.expiresAt-now<=60)sfx('pickup.'+kind+'.expire_warning',at(w,old.x),tick);
   old.expiresAt=k.expiresAt;old.x=k.x+(k.w||0)/2;old.seen=stamp;
  }
  for(const [id,k] of s.ppItems)if(k.seen!==stamp){s.ppItems.delete(id);if(now>=k.expiresAt)sfx('pickup.'+(k.kind==='life'?'heart':'shield')+'.expire',at(w,k.x),tick);}
  s.ppNow=now;
  const shield=pp.shieldUntil>now,absorbed=pp.absorbedAt??null;
  if(absorbed!==s.ppAbsorbed&&absorbed!==null&&!pickupShieldEvent)sfx('pickup.shield.absorb',at(w,p.x),tick);
  else if(s.ppShield&&!shield&&absorbed===s.ppAbsorbed)sfx(['pickup.shield.end','pickup.shield.timeout'],at(w,p.x),tick);
  s.ppShield=shield;s.ppAbsorbed=absorbed;
 }
 // 7. Density barrage: start/end and grouped waves.
 const barrage=!!w.densityBarrage;
 if(barrage!==s.barrage){
  s.barrage=barrage;
  sfx(barrage?['boss.'+name+'.barrage.start','barrage.start']:['boss.'+name+'.barrage.end','barrage.end'],at(w,bossX(w)),tick);
  director('barrage',{on:barrage},tick);
 }
 let wave=null;
 for(const h of w.hazards||[])if(h.density&&!s.density.has(h)){s.density.add(h);if(!h.removed)wave??=h;}
 if(wave)sfx(['boss.'+name+'.barrage.wave','boss.'+name+'.barrage.fire'],at(w,wave.x+(wave.w||0)/2),tick);
 // 8. Per-projectile launch (the same window projectileHitsTrial records), own WeakSet.
 const B=sheets();
 for(const h of w.hazards||[]){
  if(h.density||h.removed||s.launched.has(h)||/^carrier-debris-/.test(h.source||''))continue;
  const windup=h.windup||0;if(h.age<windup||h.age>windup+1)continue;
  const moving=Boolean(h.vx||h.vy);let beam=false;
  if(!moving){try{beam=Math.max(h.w,h.h)>=184&&B?.projectileKind?.(w.stage.id,h,h)==='ray';}catch(e){logOnce(e);}}
  if(!moving&&!beam)continue;
  s.launched.add(h);
  let row='H';
  if(!h.missile&&!h.pressure){
   const action=w.data?.action;
   if(n===14&&action&&action!=='idle'&&action!=='walk')row=action;
   else{let v=0;try{v=B?.weaponVariant?B.weaponVariant(w,h):0;}catch(e){logOnce(e);}row=ROWS[((v%3)+3)%3]||'A';}
  }
  const names=['proj.'+name+'.p'+(w.phaseIndex+1)+'.'+row+'.launch'];
  if(h.missile)names.push('boss.slowMissile.launch','boss.'+name+'.heavy.fire');
  else if(h.pressure)names.push('boss.pressure.fire');
  sfx(names,at(w,h.x+(h.w||0)/2,{size:h.missile?1.12:1,source:h.source}),tick);
 }
 // 9. Boss weapon animation sync on the pose drawMachine draws (§5.4).
 if(!barrage)poseSync(w,s,n,name,tick);
 // 10. Low health (hp 1 of 5).
 const low=p.hp>0&&p.hp<=1;
 if(low!==s.low){s.low=low;director('lowhealth',{on:low},tick);}
 copyPlayer(s.p,p);
}
function handleEvent(w,s,e,name,n,tick){
 const p=w.player||{},type=e&&e.type;
 if(type==='hit')sfx('player.hit',at(w,p.x,{source:e.source,rule:e.rule}),tick);
 else if(type==='counter'){
  const rule=e.rule==='dash'||e.rule==='shield'?e.rule:'ordinary';
  sfx(rule==='ordinary'?((p.dash>0||s.p.dash>0)?'player.dash.evade':'player.shield.block'):'player.counter.'+rule,at(w,p.x,{source:e.source}),tick);
 }
 else if(type==='pickupShield'){pickupShieldEvent=true;sfx('pickup.shield.absorb',at(w,p.x),tick);}
 else if(type==='phasePickup')sfx('pickup.'+(e.kind==='life'?'heart':'shield')+'.collect',at(w,p.x),tick);
 else if(type==='targetHit'||type==='targetDefeat'||type==='targetDeflect'){
  const t=(w.targets||[]).find(v=>v.id===e.target),x=t?t.x+(t.w||0)/2:bossX(w),prism=/^prism-/.test(String(e.source||''));
  if(type==='targetHit')sfx(prism?'weapon.prism-rail.hit':['target.hit','boss.hit'],at(w,x,{source:e.source,damage:e.damage,target:e.target}),tick);
  else if(type==='targetDefeat')sfx('boss.death.pop',at(w,x,{target:e.target}),tick);
  else sfx(['target.deflect','shot.deflect'],at(w,x,{target:e.target}),tick);
 }
 else if(type==='reflection'||type==='coverReturn')sfx('boss.lastlight.'+type,at(w,Number.isFinite(e.x)?e.x:bossX(w)),tick);
 else if(type==='phase'){
  director('phase.shift.start',{levelId:n,slug:name},tick);
  stopHeld(.05);
  const names=['boss.'+name+'.transform.start','boss.'+name+'.transform'],x=bossX(w);
  held.meta={names,x,world:w};
  held.transform=sfx(names,at(w,x),tick);
 }
 else if(type==='loss'){
  stopHeld(.12);
  sfx(e.source==='fall'?['player.fall','player.death']:['player.death','player.knockout'],at(w,p.x),tick);
  screen('lost','Try the next opening',tick);
 }
 else if(type==='clear'){
  stopHeld(.12);
  director('boss.defeat',{slug:name,levelId:n},tick);
  sfx(['boss.'+name+'.death','boss.death.explode'],at(w,bossX(w),{delay:.23}),tick); // just after the 230 ms final-blow window (music-director.js)
 }
}
function poseSync(w,s,n,name,tick){
 const B=sheets();if(!B?.attackPose)return;
 let pose;try{pose=B.attackPose(w);}catch(e){logOnce(e);return;}
 if(!pose)return;
 // The previous pose, read before its reused record is overwritten.
 const prev=s.pose,had=prev.set,pRow=prev.row,pColumn=prev.column,pAnim=prev.animation,pFrame=prev.frame,pRelease=prev.release,phase=w.phaseIndex+1;
 prev.set=true;prev.row=pose.row;prev.column=pose.column;prev.animation=pose.animation;prev.frame=pose.frame;prev.release=pose.release;
 if(n===14){
  const a=pose.animation,f=pose.frame;
  if(!a||a==='idle'||a==='walk'||!Number.isFinite(f))return;
  if(f<8&&(!had||pAnim!==a||pFrame>=8))sfx('boss.sprotel.p'+phase+'.'+a+'.windup',at(w,bossX(w)),tick);
  if(f>=8&&f<=11&&(!had||pAnim!==a||pFrame<8))sfx('boss.sprotel.p'+phase+'.'+a+'.fire',at(w,bossX(w)),tick);
  return;
 }
 const row=pose.row,col=pose.column;
 if(!(row>=1&&row<=3))return;
 const label=ROWS[row-1];
 if(col===0&&!(had&&pRow===row&&pColumn===0))sfx('boss.'+name+'.p'+phase+'.'+label+'.windup',at(w,bossX(w)),tick);
 if(col===2){
  const released=!!(pose.release&&pose.release!==pRelease);
  const edge=!had||pColumn!==2||pRow!==row||released;
  if(edge&&(released||tick-(s.lastFire[row]??-99)>=3)){s.lastFire[row]=tick;sfx('boss.'+name+'.p'+phase+'.'+label+'.fire',at(w,bossX(w)),tick);}
 }
}

// ---------- Vehicle engine loop (§5.3): one loop while the pilot's vehicle flies ----------
// speedboat on naval phases, jet on stage 7, UFO on the other flight/orbit phases. Runs while the
// world is 'playing', not paused and the pilot is alive; follows the pilot's speed (|v| / 6 px per
// step, a dash is full throttle) with pitch and level; stops on pause, loss, clear, the phase
// change, the menu and a change of vehicle. A failed start is retried every VEHICLE_RETRY frames.
const VEHICLE_EVENTS={boat:'player.vehicle.speedboat',ufo:'player.vehicle.ufo',jet:'player.vehicle.jet'};
const VEHICLE_SPEED=6,VEHICLE_RETRY=30,VEHICLE_FADE_IN=.3,VEHICLE_FADE_OUT=.25;
const engineLoop={kind:null,voice:null,retryAt:0,throttle:0,sentRate:0,sentDb:0,startFrame:0,frame:0};
function vehicleWanted(w,paused){
 if(off()||paused||!w||w.state!=='playing'||!w.player||!(w.player.hp>0))return null;
 const v=vehicle(w);
 return VEHICLE_EVENTS[v]?v:null;
}
function stopEngineLoop(fade=VEHICLE_FADE_OUT){
 const v=engineLoop.voice;engineLoop.voice=null;engineLoop.kind=null;engineLoop.retryAt=0;
 if(v&&typeof v.stop==='function')try{v.stop(fade);}catch(e){logOnce(e);}
}
function vehicleThrottle(p){
 if(p.dash>0)return 1;
 const v=Math.hypot(+p.vx||0,+p.vy||0)/VEHICLE_SPEED;
 return v>1?1:v;
}
function syncEngineLoop(w,paused){
 const f=++engineLoop.frame,kind=vehicleWanted(w,paused);
 if(kind!==engineLoop.kind){stopEngineLoop();engineLoop.kind=kind;engineLoop.throttle=0;}
 if(!kind)return;
 const v=engineLoop.voice;
 if(!v||v.ended||v.stopping){
  engineLoop.voice=null;
  if(f<engineLoop.retryAt)return;
  engineLoop.retryAt=f+VEHICLE_RETRY;
  engineLoop.voice=sfx(VEHICLE_EVENTS[kind],at(w,w.player.x,{fadeIn:VEHICLE_FADE_IN}),w.tick);
  engineLoop.sentRate=1;engineLoop.sentDb=0;engineLoop.startFrame=f;
  return;
 }
 engineLoop.throttle+=(vehicleThrottle(w.player)-engineLoop.throttle)*.15;
 if(f-engineLoop.startFrame<Math.ceil(VEHICLE_FADE_IN*60))return;
 const t=engineLoop.throttle,rate=.94+.16*t,db=-4+4*t;
 if(Math.abs(rate-engineLoop.sentRate)>=.01&&typeof v.setRate==='function'){engineLoop.sentRate=rate;try{v.setRate(rate,undefined,.12);}catch(e){logOnce(e);}}
 if(Math.abs(db-engineLoop.sentDb)>=.25&&typeof v.fadeDb==='function'){engineLoop.sentDb=db;try{v.fadeDb(db,undefined,.12);}catch(e){logOnce(e);}}
}
// ---------- Boss idle loop (§5.3): boss.<slug>.p<phase>.idle while the machine is alive and on screen ----------
// One loop for the stage and phase, BOSS_IDLE_DB under its sound-map level (under the music). Runs
// while the world is 'playing', not paused, a target is standing and the machine is within the view
// (plus a margin). The phase change ('transition') stops it and phase 2 starts its own; pause, loss,
// clear, a retry, the menu and the kill switch stop it. A failed start is retried every VEHICLE_RETRY frames.
const BOSS_IDLE_DB=-4,BOSS_IDLE_FADE_IN=.6,BOSS_IDLE_FADE_OUT=.4,BOSS_ON_SCREEN=160;
const bossIdle={key:null,voice:null,retryAt:0};
function bossIdleWanted(w,paused){
 if(off()||paused||!w||w.state!=='playing'||!SLUGS[levelId(w)])return null;
 const targets=w.targets;
 if(Array.isArray(targets)&&targets.length&&!targets.some(t=>t&&!t.removed&&t.hp>0))return null;
 const x=bossX(w),left=w.camera?.x||0;
 if(!Number.isFinite(x)||x<left-BOSS_ON_SCREEN||x>left+1280+BOSS_ON_SCREEN)return null;
 return 'boss.'+slug(w)+'.p'+((w.phaseIndex|0)+1)+'.idle';
}
function stopBossIdle(fade=BOSS_IDLE_FADE_OUT){
 const v=bossIdle.voice;bossIdle.voice=null;bossIdle.key=null;bossIdle.retryAt=0;
 if(v&&typeof v.stop==='function')try{v.stop(fade);}catch(e){logOnce(e);}
}
function syncBossIdle(w,paused){
 const key=bossIdleWanted(w,paused);
 if(key!==bossIdle.key){stopBossIdle();bossIdle.key=key;}
 if(!key)return;
 const v=bossIdle.voice;
 if(v&&!v.ended&&!v.stopping)return;
 bossIdle.voice=null;
 const f=engineLoop.frame;
 if(f<bossIdle.retryAt)return;
 bossIdle.retryAt=f+VEHICLE_RETRY;
 bossIdle.voice=sfx(key,at(w,bossX(w),{fadeIn:BOSS_IDLE_FADE_IN,gainDb:BOSS_IDLE_DB}),w.tick);
}
api.bossIdle=()=>({key:bossIdle.key,live:Boolean(bossIdle.voice&&!bossIdle.voice.ended&&!bossIdle.voice.stopping)});
api.engineLoop=()=>({kind:engineLoop.kind,live:Boolean(engineLoop.voice&&!engineLoop.voice.ended&&!engineLoop.voice.stopping),throttle:engineLoop.throttle,rate:engineLoop.sentRate,db:engineLoop.sentDb});

// ---------- Screens, run start and the per-frame poller ----------
let lastScreen=null;
function screen(mode,label,tick){
 if(mode===lastScreen)return;lastScreen=mode;
 if(mode==='menu'){stopHeld(.12);director('menu',undefined,tick);}else director('screen',{mode,label},tick);
}
const frame={world:undefined,attempt:null,paused:false,transitionNoted:null,shiftTotal:0,shiftRemaining:0};
function nextLevelId(w){
 try{const sel=document.getElementById('stage');const opts=sel?[...sel.options].map(o=>o.value):[];const i=opts.indexOf(w.stage.id);return i>=0&&opts[i+1]?Number.parseInt(opts[i+1],10)||0:0;}catch{return 0;}
}
function runStart(w,retry){
 const n=levelId(w),next=nextLevelId(w);
 lastScreen='run';
 stopHeld(.08);stopEngineLoop(.05);stopBossIdle(.05);
 director('run.start',{mode:'trials',levelId:n,phase:(w.phaseIndex|0)+1,retry:!!retry},w.tick);
 const P=packs();if(!P)return;
 try{
  P.want?.('trials',3);
  if(n)P.want?.('encounter:'+n,1);
  if(next)P.want?.('encounter:'+next,4);
  for(let id=1;id<=14;id++)if(id!==n&&id!==next)P.release?.('encounter:'+id);
 }catch(e){logOnce(e);}
}
// A new world (Start, Play again, Next) is a fresh run; the same world with a higher attempt is a retry.
function syncWorld(){
 const app=root.ArcadeApp;if(!app)return null;
 const w=app.world??null;
 if(w!==frame.world){
  frame.world=w;frame.attempt=w?w.attempt:null;frame.transitionNoted=null;
  if(w)runStart(w,false);else screen('menu');
 }else if(w&&w.attempt!==frame.attempt){frame.attempt=w.attempt;frame.transitionNoted=null;runStart(w,true);}
 return w;
}
// Pause: the director applies the engine's pause duck (music and ambience); this file stops the
// transform foley it started and, on resume mid-transform, restarts it at the clip's position.
function pauseChanged(w,paused){
 director('pause',{on:paused},w.tick);
 if(paused){stopHeld(.08,true);return;}
 const m=held.meta;
 if(!m||m.world!==w||w.state!=='transition'||!(frame.shiftRemaining>.3))return;
 const offset=frame.shiftTotal-frame.shiftRemaining;
 if(offset>0)held.transform=sfx(m.names,at(w,m.x,{offset}),w.tick);
}
function poll(){
 if(off()){if(engineLoop.voice||engineLoop.kind)stopEngineLoop(.05);if(bossIdle.voice||bossIdle.key)stopBossIdle(.05);return;}
 const app=root.ArcadeApp;if(!app)return;
 const w=syncWorld();
 // Steps that ran without the projectileHitsTrial hook (it is absent or was replaced) are caught up here.
 if(w)observe(w);
 const paused=!!app.paused;
 if(w&&w.state==='transition'){
  const pos=app.transition;
  const clip=pos!==null&&pos!==undefined&&Number.isFinite(pos);
  const remaining=Math.max(0,clip?(299-pos)/60:(90-(w.transitionTick|0))/60);
  frame.shiftTotal=clip?5:1.5;frame.shiftRemaining=remaining;
  if(frame.transitionNoted===null){frame.transitionNoted=w.tick;note('director','phase.shift.progress',w.tick);}
  director('phase.shift.progress',{remaining,total:frame.shiftTotal,running:!paused},w.tick);
 }else{frame.transitionNoted=null;if(held.meta&&w?.state!=='transition'&&!paused)held.meta=null;}
 if(paused!==frame.paused){frame.paused=paused;if(w)pauseChanged(w,paused);}
 syncEngineLoop(w,paused);
 syncBossIdle(w,paused);
}
function readCurtain(){
 const curtain=document.getElementById('curtain');if(!curtain)return;
 // The curtain hides in the same task that starts or retries a run, so announce the run first.
 syncWorld();
 const mode=curtain.hidden?'play':(curtain.dataset.mode||'menu');
 if(mode===lastScreen)return;
 const label=document.getElementById('result')?.textContent||'';
 if(mode==='clear'&&/NEW BEST/.test(document.getElementById('message')?.textContent||''))director('record',undefined,root.ArcadeApp?.world?.tick);
 screen(mode,label,root.ArcadeApp?.world?.tick);
}

// ---------- Install ----------
function install(){
 const B=sheets();
 if(B&&typeof B.projectileHitsTrial==='function'&&!B.projectileHitsTrial.__trialsAudio){
  const original=B.projectileHitsTrial;
  const wrapped=function(w){
   const result=original.apply(this,arguments);
   if(!off()){try{observe(w);}catch(e){logOnce(e);}}
   return result;
  };
  wrapped.__trialsAudio=true;wrapped.original=original;
  B.projectileHitsTrial=wrapped;
 }
 try{
  const curtain=document.getElementById('curtain');
  if(curtain&&typeof MutationObserver==='function')new MutationObserver(()=>{if(off())return;try{readCurtain();}catch(e){logOnce(e);}}).observe(curtain,{attributes:true,attributeFilter:['hidden','data-mode']});
  readCurtain();
 }catch(e){logOnce(e);}
 const tickFrame=()=>{try{poll();}catch(e){logOnce(e);}if(typeof requestAnimationFrame==='function')requestAnimationFrame(tickFrame);};
 if(typeof requestAnimationFrame==='function')requestAnimationFrame(tickFrame);
 // The Trials-only weapon pack loads after window load and idle, never before (§3.4).
 const wantTrials=()=>{try{packs()?.want?.('trials',3);}catch(e){logOnce(e);}};
 const idle=()=>typeof requestIdleCallback==='function'?requestIdleCallback(wantTrials,{timeout:3000}):setTimeout(wantTrials,1500);
 if(document.readyState==='complete')idle();else root.addEventListener?.('load',idle,{once:true});
 api.installed=true;
}
api.observe=w=>{try{observe(w);}catch(e){logOnce(e);}};
api.poll=()=>{try{poll();}catch(e){logOnce(e);}};
root.ArcadeTrialsAudio=api;
try{install();}catch(e){logOnce(e);}
})(typeof window!=='undefined'?window:globalThis);
