#!/usr/bin/env node
/* Vehicle engine loops: player.vehicle.speedboat / .ufo / .jet start and stop with the pilot's
 * vehicle and follow its speed, in Story (audio-hooks.js) and in Machine Trials (trials-audio.js).
 * Node only: each hook file runs unchanged in a vm with a fake ArcadeSound that records emits and
 * the voices it hands back, and with the few game globals (Story) or the ArcadeApp world (Trials)
 * the hooks read. Checks, for each mode:
 *   1. the right loop starts on a naval, a jet (level 7) and a UFO flight stage, once, with a fade-in;
 *   2. a stage without flight starts none;
 *   3. full throttle raises pitch and level, idle lowers them (sent only after the fade-in);
 *   4. pause, death, the phase change / end of the run, a change of vehicle and enabled=false stop it;
 *   5. a failed start (no buffer yet) is retried once per 30 frames, not every frame;
 *   6. the hooks never write the player (the sim state they read is unchanged).
 * Usage: node qa/audio-vehicle-loops.test.cjs [repoRoot] */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const HOOKS=read('audio-hooks.js'),TRIALS=read('trials-audio.js');
const VEHICLE=/^player\.vehicle\./;

/** A fake engine: emit() returns a recording voice for vehicle events while `available`. */
function fakeSound(){
  const S={state:'running',emits:[],voices:[],available:true,frameCbs:[],
    resolve:name=>VEHICLE.test(name)?['sfx_'+name.replace(/\./g,'_')]:[],
    has:()=>true,
    emit(name,opts){
      if(!VEHICLE.test(name))return null;
      S.emits.push({name,opts:{...opts}});
      if(!S.available)return null;
      const v={name,ended:false,stopping:false,rates:[],dbs:[],stops:[],
        stop(f){this.stopping=true;this.stops.push(f);},
        setRate(r){this.rates.push(r);},
        fadeDb(db){this.dbs.push(db);}};
      S.voices.push(v);return v;
    },
    onFrame(cb){S.frameCbs.push(cb);},onContext(){},setLegacyResolver(){},simTick(){},
    director:{event(){},hint(){}},packs:{want(){},release(){}}};
  return S;
}
const live=S=>S.voices.filter(v=>!v.stopping);
const checks=[];
function check(name,fn){fn();checks.push(name);}

// ---------------- Story (audio-hooks.js) ----------------
function story(){
  const S=fakeSound();
  const LEVELS=[{id:1,naval:true},{id:7,flight:true},{id:5,flight:true},{id:3}];
  const g={LEVELS,levelIndex:0,mode:'play',phaseShift:0,transition:0,time:0,boss:null,players:null,
    player:{x:300,y:300,vx:0,vy:0,hp:3,dash:0},console:{warn(){}}};
  g.isNaval=()=>Boolean(g.LEVELS[g.levelIndex]?.naval);
  g.isFlying=()=>g.isNaval()||Boolean(g.LEVELS[g.levelIndex]?.flight);
  g.isCodebreak=()=>false;
  g.ArcadeSound=S;g.ArcadeAudio={muted:false,volume:1};g.location={search:''};
  g.window=g;g.globalThis=g;
  const ctx=vm.createContext(g);
  vm.runInContext(HOOKS,ctx,{filename:'audio-hooks.js'});
  assert.equal(S.frameCbs.length,1,'audio-hooks.js registers one frame callback');
  const frames=(n=1)=>{for(let i=0;i<n;i++){g.time++;S.frameCbs[0]();}};
  return {S,g,H:g.ArcadeAudioHooks,frames};
}

check('Story: speedboat on a naval stage, once, with a fade-in',()=>{
  const {S,H,frames}=story();
  frames(5);
  assert.deepEqual(S.emits.map(e=>e.name),['player.vehicle.speedboat']);
  assert.ok(S.emits[0].opts.fadeIn>0,'starts with a fade-in');
  assert.equal(H.engineLoop().kind,'boat');assert.ok(H.engineLoop().live);
});
check('Story: jet on level 7, UFO on other flight stages, none on foot; a change of vehicle swaps the loop',()=>{
  const {S,g,frames}=story();
  frames(2);
  g.levelIndex=1;frames(2);
  g.levelIndex=2;frames(2);
  g.levelIndex=3;frames(40);
  assert.deepEqual(S.emits.map(e=>e.name),['player.vehicle.speedboat','player.vehicle.jet','player.vehicle.ufo']);
  assert.equal(live(S).length,0,'every loop stopped: the ground stage has none');
  assert.ok(S.voices.every(v=>v.stops.length===1),'each loop stopped exactly once');
});
check('Story: throttle follows speed (pitch and level), after the fade-in',()=>{
  const {S,g,H,frames}=story();
  frames(2);
  const v=S.voices[0];
  assert.equal(v.rates.length,0,'no automation during the fade-in');
  g.player.vx=10.4;frames(60);
  assert.ok(v.rates.at(-1)>1.08,'full throttle raises pitch, got '+v.rates.at(-1));
  assert.ok(v.dbs.at(-1)>-.6,'full throttle is near full level, got '+v.dbs.at(-1));
  const sent=v.rates.length;frames(30);
  assert.ok(v.rates.length-sent<=3,'a steady throttle stops sending pitch');
  g.player.vx=0;g.player.vy=0;frames(90);
  assert.ok(v.rates.at(-1)<.97,'idle lowers pitch, got '+v.rates.at(-1));
  assert.ok(v.dbs.at(-1)<-3,'idle lowers level, got '+v.dbs.at(-1));
  g.player.dash=11;frames(40);
  assert.ok(H.engineLoop().throttle>.95,'a dash is full throttle');
});
check('Story: pause, death, a phase change and the clear transition stop it; play brings it back',()=>{
  const {S,g,frames}=story();
  const stops=()=>S.voices.filter(v=>v.stopping).length;
  frames(2);
  g.mode='paused';frames(1);assert.equal(stops(),1,'pause stops the loop');assert.equal(live(S).length,0);
  g.mode='play';frames(1);assert.equal(S.emits.length,2,'resume restarts it');
  g.player.hp=0;frames(1);assert.equal(stops(),2,'death stops it');
  g.player.hp=3;frames(1);assert.equal(S.emits.length,3);
  g.phaseShift=10;frames(1);assert.equal(stops(),3,'the phase-change cutscene stops it');
  g.phaseShift=0;frames(1);assert.equal(S.emits.length,4);
  g.transition=5;frames(1);assert.equal(stops(),4,'the clear transition stops it');
  g.transition=0;g.mode='lost';frames(5);assert.equal(S.emits.length,4,'nothing starts outside play');
});
check('Story: a failed start is retried every 30 frames, not every frame',()=>{
  const {S,frames}=story();
  S.available=false;frames(59);
  assert.equal(S.emits.length,2,'two attempts in 59 frames, got '+S.emits.length);
  S.available=true;frames(30);
  assert.equal(S.voices.length,1,'starts once the buffer is there');
  assert.equal(live(S).length,1);
});
check('Story: enabled=false stops it and starts nothing',()=>{
  const {S,H,frames}=story();
  frames(2);
  H.enabled=false;frames(40);
  assert.equal(live(S).length,0);assert.equal(S.emits.length,1);
});
check('Story: the hooks never write the player',()=>{
  const {g,frames}=story();
  g.player.vx=4;g.player.vy=-3;
  const before=JSON.stringify(g.player);
  frames(120);g.mode='paused';frames(3);g.mode='play';frames(40);
  assert.equal(JSON.stringify(g.player),before);
});

// ---------------- Machine Trials (trials-audio.js) ----------------
function trials(){
  const S=fakeSound();
  const app={paused:false,world:null};
  const g={ArcadeSound:S,ArcadeAudio:{muted:false,volume:1},ArcadeApp:app,console:{warn(){}},
    document:{readyState:'loading',getElementById:()=>null},requestAnimationFrame:()=>0,
    addEventListener(){},setTimeout(){},MutationObserver:undefined};
  g.window=g;g.globalThis=g;
  const ctx=vm.createContext(g);
  vm.runInContext(TRIALS,ctx,{filename:'trials-audio.js'});
  const api=g.ArcadeTrialsAudio;
  const world=(stage,phase)=>({stage:{id:String(stage),number:stage},phase,phaseIndex:0,state:'playing',attempt:0,tick:0,
    events:[],camera:{x:0,y:0},player:{x:200,y:300,vx:0,vy:0,hp:5,dash:0},shots:[],effects:[],pickups:[],hazards:[],targets:[]});
  const frames=(n=1)=>{for(let i=0;i<n;i++){if(app.world)app.world.tick++;api.poll();}};
  return {S,app,api,world,frames};
}

check('Trials: speedboat on a naval phase, jet on stage 7, UFO on flight/orbit, none on foot',()=>{
  const {S,app,api,world,frames}=trials();
  app.world=world(1,{naval:true,mode:'flight'});frames(3);
  assert.equal(api.engineLoop().kind,'boat');
  app.world=world(7,{mode:'flight'});frames(3);
  app.world=world(5,{mode:'orbit'});frames(3);
  app.world=world(3,{});frames(40);
  assert.deepEqual(S.emits.map(e=>e.name),['player.vehicle.speedboat','player.vehicle.jet','player.vehicle.ufo']);
  assert.ok(S.emits.every(e=>e.opts.fadeIn>0),'every start fades in');
  assert.equal(live(S).length,0);
});
check('Trials: throttle follows speed after the fade-in',()=>{
  const {S,app,world,frames}=trials();
  app.world=world(5,{mode:'flight'});frames(2);
  const v=S.voices[0];
  assert.equal(v.rates.length,0);
  app.world.player.vx=6;frames(60);
  assert.ok(v.rates.at(-1)>1.08,'full speed raises pitch, got '+v.rates.at(-1));
  app.world.player.vx=0;frames(90);
  assert.ok(v.rates.at(-1)<.97&&v.dbs.at(-1)<-3,'idle lowers pitch and level');
});
check('Trials: pause, loss, the phase change and a retry stop it; play brings it back',()=>{
  const {S,app,api,world,frames}=trials();
  const stops=()=>S.voices.filter(v=>v.stopping).length;
  app.world=world(1,{naval:true,mode:'flight'});frames(2);
  app.paused=true;frames(1);assert.equal(stops(),1,'pause stops it');
  app.paused=false;frames(1);assert.equal(S.emits.length,2,'resume restarts it');
  app.world.state='transition';frames(1);assert.equal(stops(),2,'the phase change stops it');
  app.world.state='playing';frames(1);assert.equal(S.emits.length,3);
  app.world.attempt=1;frames(1);assert.equal(stops(),3,'a retry stops the old loop');
  assert.equal(S.emits.length,4,'and the retried run starts a fresh one');
  app.world.state='lost';frames(40);assert.equal(live(S).length,0,'a loss stops it');assert.equal(S.emits.length,4);
  app.world=null;frames(3);assert.equal(api.engineLoop().kind,null,'the menu has none');
});
check('Trials: a failed start is retried every 30 frames; enabled=false stops it',()=>{
  const {S,app,api,world,frames}=trials();
  S.available=false;app.world=world(5,{mode:'flight'});frames(59);
  assert.equal(S.emits.length,2,'two attempts in 59 frames, got '+S.emits.length);
  S.available=true;frames(30);assert.equal(live(S).length,1);
  api.enabled=false;frames(5);assert.equal(live(S).length,0);
});
check('Trials: the hooks never write the world player',()=>{
  const {app,world,frames}=trials();
  app.world=world(5,{mode:'flight'});app.world.player.vx=3;app.world.player.vy=2;
  const before=JSON.stringify(app.world.player);
  frames(120);app.paused=true;frames(2);app.paused=false;frames(30);
  assert.equal(JSON.stringify(app.world.player),before);
});

console.log(JSON.stringify({status:'passed',kind:'audio-vehicle-loops',checks},null,1));
