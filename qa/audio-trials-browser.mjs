#!/usr/bin/env node
// Machine Trials audio hooks (trials-audio.js) in real Chromium over a local HTTP server, with
// ?audioDebug=1. One stage per mode family (01 naval, 07 jet, 14 Sprotel, 12 Codebreak):
// run.start, autofire, jump (ground stages), the vehicle engine loop (speedboat on 01, jet on 07,
// none on foot, gone after the clear), the boss idle loop (p1, then p2, none after the clear),
// boss windup/fire on the drawn pose (attackPose),
// phase.shift.start + transform, phase.two.start after the transition, boss.defeat and the clear
// screen. Then determinism: the same seed and scripted inputs give the same world state with the
// hooks enabled and with ArcadeTrialsAudio.enabled=false. No console errors.
// If index.html does not load trials-audio.js yet, the check injects it after rework.js has run.
// If the sound engine (sound-engine.js) is absent, the hooks are checked against a recording stub
// ArcadeSound instead (reported as engine:'stub'); with the engine, its debug log is checked too.
// Not part of qa/run-all.mjs (browser checks are separate). Listening is a human playtest.
//   node qa/audio-trials-browser.mjs [root]
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {openBrowser,wait,waitForStart} from './browser-cdp.mjs';
const root=path.resolve(process.argv[2]||path.join(path.dirname(fileURLToPath(import.meta.url)),'..'));
const TYPES={'.css':'text/css','.html':'text/html','.js':'text/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.ico':'image/x-icon'};
const server=http.createServer((req,res)=>{
 const file=path.join(root,decodeURIComponent(new URL(req.url,'http://x').pathname));
 if(!file.startsWith(root)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return;}
 res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+server.address().port;
const b=await openBrowser(origin+'/index.html?audioDebug=1'),checks=[];
async function check(name,fn){try{const detail=await fn();if(detail===false)throw Error('Expected assertion was false');checks.push({name,status:'passed',detail});}catch(e){checks.push({name,status:'failed',error:e.message});}}
const until=async(expr,timeout=15000)=>{for(const end=Date.now()+timeout;Date.now()<end;await wait(50))if(await b.evaluate(expr))return true;return false;};
const inject=src=>b.evaluate(`new Promise((ok,no)=>{const s=document.createElement('script');s.src=${JSON.stringify(src)}+'?qa='+Date.now();s.onload=()=>ok(true);s.onerror=()=>no(Error('could not load '+${JSON.stringify(src)}));document.head.append(s);})`);
async function start(id,entry='0'){await b.evaluate(`(()=>{globalThis.__qaPrevWorld=globalThis.ArcadeApp?.world;document.getElementById('stage').value=${JSON.stringify(id)};document.getElementById('stage').dispatchEvent(new Event('change'));document.getElementById('entry').value=${JSON.stringify(entry)};document.getElementById('entry').dispatchEvent(new Event('change'));document.getElementById('start').click();})()`);await waitForStart(b);}
const key=(code,k,type)=>b.send('Input.dispatchKeyEvent',{type,code,key:k});
const tap=async(code,k)=>{await key(code,k,'keyDown');await wait(40);await key(code,k,'keyUp');};
// A recording stand-in with the frozen §4.8 surface. emit returns null, so every alias is tried.
const STUB=`(()=>{const rec={emits:[],director:[],wants:[],releases:[]};window.__qaAudio=rec;window.ArcadeSound={__stub:true,state:'running',
 context(){return null},unlock(){},adopt(){return null},onContext(){return()=>{}},now(){return 0},bus(){return null},
 play(){return null},emit(name,opts){rec.emits.push({name,tick:ArcadeApp.world?.tick??null});return null},has(){return false},stop(){},
 legacy(){return false},setLegacyResolver(){},duck(){},onFrame(){return()=>{}},panFor(){return 0},
 packs:{format:'ogg',want(s,p){rec.wants.push([s,p])},release(s){rec.releases.push(s)},ready(){return false},onReady(){},decode(){return Promise.resolve()}},
 mix:{music:1,sfx:1,setMusic(){},setSfx(){},onChange(){}},
 director:{state:'menu',event(name,payload){rec.director.push({name,payload})},hint(){},legacy:{playing:null,form:1,ducked:false}},
 debug:{enabled:true,log:[]}};})()`;
const STAGES=[
 {id:'01-marina',family:'naval',slug:'marina',jump:false},
 {id:'07-moonkeep',family:'jet',slug:'moonkeep',jump:false},
 {id:'14-sprotel-bitcoin',family:'sprotel',slug:'sprotel',jump:true},
 {id:'12-codebreak',family:'codebreak',slug:'codebreak',jump:true}
];
let engine='none';
try{
 if(!await until('!!globalThis.ArcadeApp',30000))throw Error('ArcadeApp never appeared');
 // Engine: use the page's, else load sound-engine.js (+ music-director.js) from disk, else the stub.
 if(await b.evaluate('!!window.ArcadeSound'))engine='page';
 else if(fs.existsSync(path.join(root,'sound-engine.js'))){
  await inject('sound-engine.js');
  if(fs.existsSync(path.join(root,'music-director.js')))await inject('music-director.js');
  engine=await b.evaluate('!!window.ArcadeSound')?'injected':'none';
 }
 if(engine==='none'){await b.evaluate(STUB);engine='stub';}
 const hooksOnPage=await b.evaluate('!!window.ArcadeTrialsAudio');
 if(!hooksOnPage)await inject('trials-audio.js');
 // A trusted key press is the user gesture that unlocks the AudioContext.
 await tap('ShiftRight','Shift');
 // Test-side pose recorder, outermost: attackPose per advanced step, read-only.
 await b.evaluate(`(()=>{const B=ArcadeBossSheets,o=B.projectileHitsTrial;window.__qaPose=new Map();B.projectileHitsTrial=function(w){const r=o.apply(this,arguments);try{if(w.state==='playing')__qaPose.set(w.tick,B.attackPose(w));}catch{}return r;};})()`);
 await check('hooks installed; menu reached the director at boot',async()=>{
  const r=await b.evaluate(`({installed:ArcadeTrialsAudio.installed,wrapped:!!ArcadeBossSheets.projectileHitsTrial.original||!!ArcadeBossSheets.projectileHitsTrial,events:ArcadeTrialsAudio.EVENTS.length,menu:ArcadeTrialsAudio.trace.some(e=>e.kind==='director'&&e.name==='menu'),hooksOnPage:${hooksOnPage},engine:${JSON.stringify(engine)}})`);
  if(!r.installed||!r.events)throw Error(JSON.stringify(r));return r;
 });
 for(const stage of STAGES){
  await check(`${stage.id} (${stage.family}): run, fire, ${stage.jump?'jump, ':''}windup/fire on the drawn pose, phase change, P2, clear`,async()=>{
   await b.evaluate('ArcadeTrialsAudio.trace.length=0;__qaPose.clear()');
   await start(stage.id);
   // Keep the run alive for the observation window (test-only hp; audio never writes the world).
   await b.evaluate('ArcadeApp.world.player.hp=60');
   if(stage.jump){await wait(400);await tap('Space',' ');await wait(500);}
   const slug=stage.slug;
   const fired=await until(`ArcadeTrialsAudio.trace.some(e=>/^boss\\.${slug}\\.p1\\.[^.]+\\.fire$/.test(e.name))&&ArcadeTrialsAudio.trace.some(e=>/^boss\\.${slug}\\.p1\\.[^.]+\\.windup$/.test(e.name))`,14000);
   const p1=await b.evaluate(`(()=>{const t=ArcadeTrialsAudio.trace,pose=__qaPose;
    const bad=[];for(const e of t){const m=/^boss\\.[a-z]+\\.p1\\.([^.]+)\\.(windup|fire)$/.exec(e.name);if(!m)continue;const p=pose.get(e.tick);if(!p){bad.push({e,p:null});continue;}
     const ok=${JSON.stringify(slug)}==='sprotel'?(m[2]==='fire'?p.frame>=8&&p.frame<=11&&p.animation===m[1]:p.frame<8&&p.animation===m[1]):(m[2]==='fire'?p.column===2:p.column===0)&&'ABC'[p.row-1]===m[1];
     if(!ok)bad.push({e,p});}
    return {run:t.some(e=>e.kind==='director'&&e.name==='run.start'),play:t.some(e=>e.name==='screen:play'),fire:t.some(e=>e.name.startsWith('player.fire')),jump:t.some(e=>e.name==='player.jump'||e.name==='player.jump.air'),
     windups:t.filter(e=>/\\.windup$/.test(e.name)).length,fires:t.filter(e=>/^boss\\..*\\.fire$/.test(e.name)).length,launches:t.filter(e=>/^proj\\./.test(e.name)).length,bad:bad.slice(0,4)};})()`);
   // Vehicle engine loop: boat on naval, jet on stage 7, none on foot; traced even with the stub engine.
   const wantLoop={naval:'boat',jet:'jet'}[stage.family]||null,loopEvent={boat:'player.vehicle.speedboat',jet:'player.vehicle.jet'}[wantLoop];
   if(wantLoop)await until(`ArcadeTrialsAudio.engineLoop().kind===${JSON.stringify(wantLoop)}&&ArcadeTrialsAudio.trace.some(e=>e.name===${JSON.stringify(loopEvent)})`,5000);
   const loop=await b.evaluate(`({...ArcadeTrialsAudio.engineLoop(),traced:ArcadeTrialsAudio.trace.filter(e=>/^player\\.vehicle\\./.test(e.name)).map(e=>e.name).filter((n,i,a)=>a.indexOf(n)===i),running:ArcadeSound.state==='running'&&!ArcadeSound.__stub})`);
   const loopOk=loop.kind===wantLoop&&(wantLoop?loop.traced.length===1&&loop.traced[0]===loopEvent:!loop.traced.length);
   const idle1=await until(`ArcadeTrialsAudio.bossIdle().key==='boss.${slug}.p1.idle'&&ArcadeTrialsAudio.trace.some(e=>e.name==='boss.${slug}.p1.idle')`,5000);
   await b.evaluate('ArcadeApp.world.advancePhase()');
   const shifted=await until(`ArcadeTrialsAudio.trace.some(e=>e.name==='phase.shift.start')&&ArcadeTrialsAudio.trace.some(e=>e.name==='boss.${slug}.transform.start')`,3000);
   const progress=await until(`ArcadeTrialsAudio.trace.some(e=>e.name==='phase.shift.progress')`,3000);
   const p2=await until(`ArcadeTrialsAudio.trace.some(e=>e.name==='phase.two.start')&&ArcadeApp.world.phaseIndex===1&&ArcadeApp.world.state==='playing'`,15000);
   const idle2=await until(`ArcadeTrialsAudio.bossIdle().key==='boss.${slug}.p2.idle'&&ArcadeTrialsAudio.trace.some(e=>e.name==='boss.${slug}.p2.idle')`,5000);
   await b.evaluate('ArcadeApp.world.player.hp=60;ArcadeApp.world.clear()');
   const cleared=await until(`ArcadeTrialsAudio.trace.some(e=>e.name==='boss.defeat')&&ArcadeTrialsAudio.trace.some(e=>e.name==='screen:clear')&&ArcadeTrialsAudio.trace.some(e=>e.name==='boss.${slug}.death')`,3000);
   const loopAfterClear=await b.evaluate('ArcadeTrialsAudio.engineLoop().kind'),idleAfterClear=await b.evaluate('ArcadeTrialsAudio.bossIdle().key');
   const r={...p1,fired,shifted,progress,p2,cleared,loop,loopOk,loopAfterClear,idle1,idle2,idleAfterClear,errors:await b.evaluate('ArcadeTrialsAudio.errors')};
   if(!r.run||!r.play||!r.fire||(stage.jump&&!r.jump)||!fired||r.bad.length||!shifted||!progress||!p2||!cleared||!loopOk||loopAfterClear!==null||!idle1||!idle2||idleAfterClear!==null||r.errors)throw Error(JSON.stringify(r));
   return r;
  });
 }
 await check('retry after a loss is a run.start with retry:true; pause ducks through the engine and resume releases it',async()=>{
  await start('14-sprotel-bitcoin');
  await until('ArcadeApp.world.tick>30',5000);
  await b.evaluate(`ArcadeTrialsAudio.trace.length=0;${engine==='stub'?'__qaAudio.director.length=0;':''}ArcadeApp.world.lose('qa')`);
  const lost=await until(`ArcadeTrialsAudio.trace.some(e=>e.name==='screen:lost')&&ArcadeTrialsAudio.trace.some(e=>e.name==='player.death')`,3000);
  await wait(800); // rework.js ignores detail-0 clicks on a result curtain for 700 ms
  await b.evaluate("document.getElementById('resume').click()");
  const retried=await until(`ArcadeTrialsAudio.trace.some(e=>e.name==='run.start')&&ArcadeTrialsAudio.trace.some(e=>e.name==='screen:play')`,3000);
  const retryFlag=await b.evaluate(`ArcadeTrialsAudio.trace.filter(e=>e.name==='run.start').map(e=>e.payload?.retry)`);
  await tap('Escape','Escape');
  const paused=await until(`ArcadeTrialsAudio.trace.some(e=>e.name==='pause')&&ArcadeTrialsAudio.trace.some(e=>e.name==='screen:paused')`,3000);
  // With the real engine: the director applies the engine's pause duck, and resume releases it.
  const duck=()=>b.evaluate(`({paused:!!ArcadeApp.paused,music:ArcadeSound.bus?.('music.duck')?.gain.value??null,ducked:ArcadeSound.director?.legacy?.ducked??null})`);
  let duckOn=null,duckOff=null;
  if(engine!=='stub'){await until(`ArcadeSound.bus('music.duck')?.gain.value<.5`,2000);await wait(300);duckOn=await duck();}
  await tap('Escape','Escape');
  if(engine!=='stub'){await until(`ArcadeSound.bus('music.duck')?.gain.value>.95`,2000);await wait(300);duckOff=await duck();}
  const r={lost,retried,retryFlag,paused,duckOn,duckOff};
  if(!lost||!retried||!paused||!retryFlag.includes(true))throw Error(JSON.stringify(r));
  if(engine!=='stub'&&(!duckOn.paused||!duckOn.ducked||!(duckOn.music<.5)||duckOff.paused||duckOff.ducked||!(duckOff.music>.95)))throw Error('pause duck: '+JSON.stringify(r));
  return r;
 });
 await check('main menu reaches the director as menu',async()=>{
  await b.evaluate('ArcadeTrialsAudio.trace.length=0;ArcadeApp.mainMenu()');
  if(!await until(`ArcadeTrialsAudio.trace.some(e=>e.name==='menu')`,3000))throw Error(JSON.stringify(await b.evaluate('ArcadeTrialsAudio.trace')));
  return true;
 });
 if(engine!=='stub')await check('engine debug log records Trials events',async()=>{
  const r=await b.evaluate(`(()=>{const d=ArcadeSound.debug||{};const log=Array.isArray(d.log)?d.log:[];return {enabled:!!d.enabled,size:log.length,trials:log.filter(e=>/^(player|boss|proj|trials|pickup|weapon)\\./.test(String(e?.name||'').replace(/^event:/,''))).length,kinds:[...new Set(log.map(e=>e?.kind))]};})()`);
  if(!r.enabled||!r.trials)throw Error(JSON.stringify(r));return r;
 });
 else await check('stub engine received emits, director events and pack wants',async()=>{
  const r=await b.evaluate(`({emits:__qaAudio.emits.length,distinct:[...new Set(__qaAudio.emits.map(e=>e.name))].length,director:[...new Set(__qaAudio.director.map(e=>e.name))],wants:[...new Set(__qaAudio.wants.map(w=>w[0]))]})`);
  if(!r.emits||!r.director.includes('run.start')||!r.wants.some(w=>/^encounter:/.test(w)))throw Error(JSON.stringify(r));return r;
 });
 await check('determinism: same seed and inputs give the same world with hooks enabled and disabled',async()=>{
  const r=await b.evaluate(`(()=>{
   const digest=w=>JSON.stringify({tick:w.tick,state:w.state,phase:w.phaseIndex,phaseTick:w.phaseTick,failure:w.failure,progress:w.progress,player:w.player,
    hazards:w.hazards.map(h=>[h.id,h.x,h.y,h.age,h.resolved,h.removed]),shots:w.shots.map(s=>[s.id,s.x,s.y,s.vx,s.vy,s.bounces,s.ttl]),targets:w.targets.map(t=>[t.id,t.hp,t.x,t.y,t.open]),
    effects:w.effects,pickups:w.pickups,data:w.data,barrage:w.densityBarrage,powerups:w.phasePowerups,slot:w.weapons?.snapshot(),decoy:w.weapons?.decoy,events:w.events},
    (k,v)=>v instanceof Set||v instanceof Map?[...v]:typeof v==='function'?undefined:v);
   const out={};
   for(const id of ['01-marina','07-moonkeep','14-sprotel-bitcoin','12-codebreak']){
    const run=enabled=>{ArcadeTrialsAudio.enabled=enabled;const before=ArcadeTrialsAudio.traced;
     const w=new Arcade.World(Arcade.stages.get(id),{seed:4242,pickupAttempt:0});const hashes=[];
     for(let i=0;i<2400;i++){
      if(i===900&&w.state==='playing')w.advancePhase();
      const input={right:i%240<120,left:i%240>=160,up:i%90<20,down:i%130>110,jump:i%50===0,dash:i%70===0,shield:i%130===5,beam:i%100===3,bomb:i%150===7,power:i%200===9};
      const t=w.tick;w.step(input);if(w.tick!==t)ArcadeBossSheets.projectileHitsTrial(w);
      if(i%200===199)hashes.push(digest(w));
     }
     ArcadeTrialsAudio.enabled=true;return {hashes,final:digest(w),traced:ArcadeTrialsAudio.traced-before,state:w.state,tick:w.tick};
    };
    const on=run(true),offRun=run(false);
    out[id]={same:on.final===offRun.final&&on.hashes.every((h,i)=>h===offRun.hashes[i]),tracedOn:on.traced,tracedOff:offRun.traced,state:on.state,tick:on.tick};
   }
   return out;})()`);
  for(const [id,v]of Object.entries(r))if(!v.same||!v.tracedOn||v.tracedOff)throw Error(JSON.stringify(r));
  return r;
 });
 const errors=b.events.filter(e=>e.method==='Runtime.exceptionThrown'||(e.method==='Log.entryAdded'&&e.params.entry.level==='error')).map(e=>e.params.exceptionDetails?.exception?.description||(e.params.entry?.text+(e.params.entry?.url?' '+e.params.entry.url:''))||e.method);
 const hookErrors=await b.evaluate('ArcadeTrialsAudio.errors');
 const failed=checks.filter(c=>c.status!=='passed').length;
 const git=args=>{try{return execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();}catch{return null;}};
 console.log(JSON.stringify({build:git(['rev-parse','HEAD']),status:failed||errors.length||hookErrors?'failed':'passed',kind:'audio-trials-hooks',engine,checks,errors,hookErrors,
  limitations:['Phase change and clear are invoked through World.advancePhase()/clear(); player hp is raised during observation windows so the run survives.',
   engine==='stub'?'sound-engine.js was absent: the hooks were checked against a recording stub ArcadeSound, not the real engine or director.':'Event names are checked in the hook trace and the engine debug log; audibility needs a human playtest.',
   'Chromium headless over HTTP; file:// delivery is covered by qa/audio-file-browser.mjs.']},null,1));
 process.exitCode=failed||errors.length||hookErrors?1:0;
}finally{await b.close();server.close();}
