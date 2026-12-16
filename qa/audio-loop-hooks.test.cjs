#!/usr/bin/env node
/* Held loops the hook layers drive, in Story (audio-hooks.js) and Machine Trials (trials-audio.js):
 * the vehicle engine loops (player.vehicle.speedboat / .ufo / .jet) and the boss idle loops
 * (boss.<slug>.p<phase>.idle). Node only: each hook file runs unchanged in a vm with a fake
 * ArcadeSound that records emits and the voices it hands back, and with the few game globals
 * (Story) or the ArcadeApp world (Trials) the hooks read. Checks, for each mode:
 *   Vehicle engine loops
 *   1. the right loop starts on a naval, a jet (level 7) and a UFO flight stage, once, with a fade-in;
 *   2. a stage without flight starts none;
 *   3. full throttle raises pitch and level, idle lowers them (sent only after the fade-in);
 *   4. pause, death, the phase change / end of the run, a change of vehicle and enabled=false stop it;
 *   5. a failed start (no buffer yet) is retried once per 30 frames, not every frame;
 *   Boss idle loops
 *   6. the current encounter's phase loop starts once, faded in and below its sound-map level;
 *   7. the phase change stops it and phase 2 starts its own; a new encounter swaps it;
 *   8. boss death, the clear, off screen, pause, loss, retry and enabled=false stop it;
 *   9. it runs alongside the vehicle loop;
 *   10. the hooks never write the player or the boss (the sim state they read is unchanged).
 * Usage: node qa/audio-loop-hooks.test.cjs [repoRoot] */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const HOOKS=read('audio-hooks.js'),TRIALS=read('trials-audio.js');
const VEHICLE=/^player\.vehicle\./,IDLE=/^boss\.[a-z]+\.p[12]\.idle$/,LOOP=n=>VEHICLE.test(n)||IDLE.test(n);

/** A fake engine: emit() returns a recording voice for vehicle events while `available`. */
function fakeSound(){
  const S={state:'running',emits:[],voices:[],available:true,frameCbs:[],
    resolve:name=>LOOP(name)?['sfx_'+name.replace(/\./g,'_')]:[],
    has:()=>true,
    emit(name,opts){
      if(!LOOP(name))return null;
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
const live=(S,re=VEHICLE)=>S.voices.filter(v=>!v.stopping&&re.test(v.name));
const named=(S,re)=>S.emits.filter(e=>re.test(e.name)).map(e=>e.name);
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
  assert.deepEqual(named(S,VEHICLE),['player.vehicle.speedboat']);
  assert.ok(S.emits[0].opts.fadeIn>0,'starts with a fade-in');
  assert.equal(H.engineLoop().kind,'boat');assert.ok(H.engineLoop().live);
});
check('Story: jet on level 7, UFO on other flight stages, none on foot; a change of vehicle swaps the loop',()=>{
  const {S,g,frames}=story();
  frames(2);
  g.levelIndex=1;frames(2);
  g.levelIndex=2;frames(2);
  g.levelIndex=3;frames(40);
  assert.deepEqual(named(S,VEHICLE),['player.vehicle.speedboat','player.vehicle.jet','player.vehicle.ufo']);
  assert.equal(live(S).length,0,'every loop stopped: the ground stage has none');
  assert.ok(S.voices.filter(v=>VEHICLE.test(v.name)).every(v=>v.stops.length===1),'each loop stopped exactly once');
});
check('Story: throttle follows speed (pitch and level), after the fade-in',()=>{
  const {S,g,H,frames}=story();
  frames(2);
  const v=S.voices.find(v=>VEHICLE.test(v.name));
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
  const stops=()=>S.voices.filter(v=>v.stopping&&VEHICLE.test(v.name)).length;
  frames(2);
  g.mode='paused';frames(1);assert.equal(stops(),1,'pause stops the loop');assert.equal(live(S).length,0);
  g.mode='play';frames(1);assert.equal(named(S,VEHICLE).length,2,'resume restarts it');
  g.player.hp=0;frames(1);assert.equal(stops(),2,'death stops it');
  g.player.hp=3;frames(1);assert.equal(named(S,VEHICLE).length,3);
  g.phaseShift=10;frames(1);assert.equal(stops(),3,'the phase-change cutscene stops it');
  g.phaseShift=0;frames(1);assert.equal(named(S,VEHICLE).length,4);
  g.transition=5;frames(1);assert.equal(stops(),4,'the clear transition stops it');
  g.transition=0;g.mode='lost';frames(5);assert.equal(named(S,VEHICLE).length,4,'nothing starts outside play');
});
check('Story: a failed start is retried every 30 frames, not every frame',()=>{
  const {S,frames}=story();
  S.available=false;frames(59);
  assert.equal(named(S,VEHICLE).length,2,'two attempts in 59 frames, got '+named(S,VEHICLE).length);
  S.available=true;frames(30);
  assert.equal(S.voices.filter(v=>VEHICLE.test(v.name)).length,1,'starts once the buffer is there');
  assert.equal(live(S).length,1);
});
check('Story: enabled=false stops it and starts nothing',()=>{
  const {S,H,frames}=story();
  frames(2);
  H.enabled=false;frames(40);
  assert.equal(live(S).length,0);assert.equal(named(S,VEHICLE).length,1);
});
check('Story: the hooks never write the player',()=>{
  const {g,frames}=story();
  g.player.vx=4;g.player.vy=-3;
  const before=JSON.stringify(g.player);
  frames(120);g.mode='paused';frames(3);g.mode='play';frames(40);
  assert.equal(JSON.stringify(g.player),before);
});

// Story boss idle loops.
const withBoss=t=>{t.g.boss={x:900,y:300,hp:100,phase:1,wreck:0,shift:0};return t;};
check('Story: boss idle for the current encounter and phase, once, faded in and under its sound-map level',()=>{
  const {S,H,frames}=withBoss(story());
  frames(5);
  assert.deepEqual(named(S,IDLE),['boss.marina.p1.idle']);
  const e=S.emits.find(e=>IDLE.test(e.name));
  assert.ok(e.opts.fadeIn>0,'fades in');assert.ok(e.opts.gainDb<0,'sits below its sound-map level, got '+e.opts.gainDb);
  assert.ok(Number.isFinite(e.opts.x),'panned on the boss');
  assert.equal(JSON.stringify(H.bossIdle()),JSON.stringify({key:'boss.marina.p1.idle',live:true}));
});
check('Story: the phase change stops the phase-1 idle and phase 2 starts its own; a new encounter swaps it',()=>{
  const {S,g,frames}=withBoss(story());
  frames(2);
  g.phaseShift=20;frames(3);assert.equal(live(S,IDLE).length,0,'off during the phase-change cutscene');
  g.phaseShift=0;g.boss.phase=2;frames(2);
  assert.deepEqual(named(S,IDLE),['boss.marina.p1.idle','boss.marina.p2.idle']);
  g.levelIndex=2;g.boss.phase=1;frames(2);
  assert.deepEqual(named(S,IDLE),['boss.marina.p1.idle','boss.marina.p2.idle','boss.neon.p1.idle']);
  assert.equal(live(S,IDLE).length,1,'one idle at a time');
});
check('Story: boss death, the clear, a wreck, off screen, pause, loss and enabled=false stop it',()=>{
  const {S,g,H,frames}=withBoss(story());
  const starts=()=>named(S,IDLE).length;
  frames(2);
  g.boss.hp=0;frames(1);assert.equal(live(S,IDLE).length,0,'boss death');
  g.boss.hp=100;frames(1);assert.equal(starts(),2);
  g.transition=4;frames(1);assert.equal(live(S,IDLE).length,0,'the clear transition');
  g.transition=0;frames(1);g.boss.wreck=3;frames(1);assert.equal(live(S,IDLE).length,0,'a Codebreak wreck');
  g.boss.wreck=0;frames(1);g.boss.x=2400;frames(1);assert.equal(live(S,IDLE).length,0,'off screen');
  g.boss.x=900;frames(1);g.mode='paused';frames(1);assert.equal(live(S,IDLE).length,0,'pause');
  g.mode='play';frames(1);assert.equal(live(S,IDLE).length,1,'resume');
  g.mode='lost';frames(1);assert.equal(live(S,IDLE).length,0,'loss');
  g.mode='play';frames(1);H.enabled=false;frames(40);assert.equal(live(S,IDLE).length,0,'kill switch');
  assert.ok(S.voices.filter(v=>IDLE.test(v.name)).every(v=>v.stops.length===1),'each idle stopped once');
});
check('Story: a retry (reseed) stops the idle, and the retried run starts a fresh one',()=>{
  const {S,H,frames}=withBoss(story());
  frames(2);
  H.reseed();assert.equal(live(S,IDLE).length,0,'reseed stops it');
  frames(1);assert.equal(live(S,IDLE).length,1,'the retried run starts it again');
});
check('Story: the boss idle and the vehicle loop run together; a failed idle start is retried every 30 frames',()=>{
  const {S,frames}=withBoss(story());
  frames(3);
  assert.equal(live(S,VEHICLE).length,1);assert.equal(live(S,IDLE).length,1);
  const t=withBoss(story());t.S.available=false;t.frames(59);
  assert.equal(named(t.S,IDLE).length,2,'two idle attempts in 59 frames');
});
check('Story: the hooks never write the boss',()=>{
  const {g,frames}=withBoss(story());
  const before=JSON.stringify(g.boss);
  frames(60);g.boss.phase=2;const p2=JSON.stringify(g.boss);frames(60);g.mode='paused';frames(3);
  assert.equal(JSON.stringify(g.boss),p2);assert.notEqual(before,p2);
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
  assert.deepEqual(named(S,VEHICLE),['player.vehicle.speedboat','player.vehicle.jet','player.vehicle.ufo']);
  assert.ok(S.emits.filter(e=>VEHICLE.test(e.name)).every(e=>e.opts.fadeIn>0),'every start fades in');
  assert.equal(live(S).length,0);
});
check('Trials: throttle follows speed after the fade-in',()=>{
  const {S,app,world,frames}=trials();
  app.world=world(5,{mode:'flight'});frames(2);
  const v=S.voices.find(v=>VEHICLE.test(v.name));
  assert.equal(v.rates.length,0);
  app.world.player.vx=6;frames(60);
  assert.ok(v.rates.at(-1)>1.08,'full speed raises pitch, got '+v.rates.at(-1));
  app.world.player.vx=0;frames(90);
  assert.ok(v.rates.at(-1)<.97&&v.dbs.at(-1)<-3,'idle lowers pitch and level');
});
check('Trials: pause, loss, the phase change and a retry stop it; play brings it back',()=>{
  const {S,app,api,world,frames}=trials();
  const stops=()=>S.voices.filter(v=>v.stopping&&VEHICLE.test(v.name)).length;
  app.world=world(1,{naval:true,mode:'flight'});frames(2);
  app.paused=true;frames(1);assert.equal(stops(),1,'pause stops it');
  app.paused=false;frames(1);assert.equal(named(S,VEHICLE).length,2,'resume restarts it');
  app.world.state='transition';frames(1);assert.equal(stops(),2,'the phase change stops it');
  app.world.state='playing';frames(1);assert.equal(named(S,VEHICLE).length,3);
  app.world.attempt=1;frames(1);assert.equal(stops(),3,'a retry stops the old loop');
  assert.equal(named(S,VEHICLE).length,4,'and the retried run starts a fresh one');
  app.world.state='lost';frames(40);assert.equal(live(S).length,0,'a loss stops it');assert.equal(named(S,VEHICLE).length,4);
  app.world=null;frames(3);assert.equal(api.engineLoop().kind,null,'the menu has none');
});
check('Trials: a failed start is retried every 30 frames; enabled=false stops it',()=>{
  const {S,app,api,world,frames}=trials();
  S.available=false;app.world=world(5,{mode:'flight'});frames(59);
  assert.equal(named(S,VEHICLE).length,2,'two attempts in 59 frames, got '+named(S,VEHICLE).length);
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

// Trials boss idle loops.
const machine=(world,stage,phase)=>{const w=world(stage,phase);w.targets=[{id:'machine',x:850,w:100,y:200,h:200,hp:40}];return w;};
check('Trials: boss idle for the stage and phase, faded in and under its sound-map level',()=>{
  const {S,app,api,world,frames}=trials();
  app.world=machine(world,3,{});frames(3);
  assert.deepEqual(named(S,IDLE),['boss.mudline.p1.idle']);
  const e=S.emits.find(e=>IDLE.test(e.name));
  assert.ok(e.opts.fadeIn>0&&e.opts.gainDb<0,'faded in and lowered');
  assert.equal(JSON.stringify(api.bossIdle()),JSON.stringify({key:'boss.mudline.p1.idle',live:true}));
});
check('Trials: the phase change stops it and phase 2 starts its own',()=>{
  const {S,app,world,frames}=trials();
  app.world=machine(world,3,{});frames(2);
  app.world.state='transition';frames(2);assert.equal(live(S,IDLE).length,0,'off during the transition');
  app.world.phaseIndex=1;app.world.state='playing';frames(2);
  assert.deepEqual(named(S,IDLE),['boss.mudline.p1.idle','boss.mudline.p2.idle']);
});
check('Trials: machine down, clear, off screen, pause, loss, retry, menu and enabled=false stop it',()=>{
  const {S,app,api,world,frames}=trials();
  app.world=machine(world,12,{});frames(2);
  assert.equal(live(S,IDLE).length,1);
  app.world.targets[0].hp=0;frames(1);assert.equal(live(S,IDLE).length,0,'machine down');
  app.world.targets[0].hp=40;frames(1);app.world.camera.x=4000;frames(1);assert.equal(live(S,IDLE).length,0,'off screen');
  app.world.camera.x=0;frames(1);app.paused=true;frames(1);assert.equal(live(S,IDLE).length,0,'pause');
  app.paused=false;frames(1);app.world.attempt=1;frames(1);
  assert.equal(S.voices.filter(v=>IDLE.test(v.name)&&v.stopping).length,4,'a retry stops the old idle (after machine down, off screen and pause)');
  assert.equal(live(S,IDLE).length,1,'and the retried run starts a fresh one');
  app.world.state='clear';frames(1);assert.equal(live(S,IDLE).length,0,'clear');
  app.world.state='playing';frames(1);app.world.state='lost';frames(1);assert.equal(live(S,IDLE).length,0,'loss');
  app.world.state='playing';frames(1);app.world=null;frames(1);assert.equal(live(S,IDLE).length,0,'menu');
  app.world=machine(world,12,{});frames(1);api.enabled=false;frames(3);assert.equal(live(S,IDLE).length,0,'kill switch');
});
check('Trials: the hooks never write the machine',()=>{
  const {app,world,frames}=trials();
  app.world=machine(world,3,{});
  const before=JSON.stringify(app.world.targets);
  frames(90);app.paused=true;frames(2);app.paused=false;frames(10);
  assert.equal(JSON.stringify(app.world.targets),before);
});

console.log(JSON.stringify({status:'passed',kind:'audio-loop-hooks',checks},null,1));
