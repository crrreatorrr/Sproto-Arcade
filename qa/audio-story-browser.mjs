#!/usr/bin/env node
// Story-mode audio hooks (audio-hooks.js) in real headless Chrome over a local HTTP server, with
// legacy.html?level=1&audioDebug=1 (docs/audio/SOUND_ARCHITECTURE.md §8):
//  - a real mouse click on Start (the user gesture that unlocks the audio context),
//  - run.start reaches the director, the hooks are installed and record no errors,
//  - boss windup/fire follow the drawn pose (fire only on column 2), player autofire resolves
//    through the legacy table when the context is running,
//  - the vehicle engine loop (speedboat/UFO/jet) plays while the pilot flies, stops on pause, resumes,
//  - the boss idle loop plays boss.marina.p1.idle, then p2 after the phase change, and none after the clear,
//  - with god mode: phase.shift.start, phase.shift.progress and phase.two.start, then boss.defeat;
//    the director's state history passes through boss_p1 → phase_shift → boss_p2 → victory,
//  - pause (the Story pause menu and the feedback pause) applies the engine's pause duck to music
//    and ambience, and resume releases it; leaving for the title stops the run music and releases
//    every encounter pack but the selected one,
//  - determinism: the same seed and no input give the same ArcadeReplay.hashState(simState())
//    after 900 ticks with ArcadeAudioHooks.enabled true and false,
//  - no console errors or page exceptions.
// Skips (exit 0, status 'skipped') when Chrome is missing or sound-engine.js does not exist yet.
// Not part of qa/run-all.mjs (browser checks are separate). Listening is a human playtest.
//   node qa/audio-story-browser.mjs [root]
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import {openBrowser,wait} from './browser-cdp.mjs';
const root=path.resolve(process.argv[2]||path.join(path.dirname(fileURLToPath(import.meta.url)),'..'));
const chrome=process.env.CHROME_BIN||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const skip=reason=>{console.log(JSON.stringify({status:'skipped',reason},null,2));process.exit(0);};
if(!fs.existsSync(chrome))skip('Chrome not found at '+chrome+' (set CHROME_BIN)');
if(!fs.existsSync(path.join(root,'sound-engine.js')))skip('sound-engine.js does not exist yet (WP1)');
if(!fs.existsSync(path.join(root,'audio-hooks.js')))skip('audio-hooks.js does not exist');

const TYPES={'.css':'text/css','.html':'text/html','.js':'text/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.ico':'image/x-icon','.ogg':'audio/ogg','.m4a':'audio/mp4'};
const server=http.createServer((req,res)=>{
 const file=path.join(root,decodeURIComponent(new URL(req.url,'http://x').pathname));
 if(!file.startsWith(root)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return;}
 res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream','cache-control':'no-store'});fs.createReadStream(file).pipe(res);
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+server.address().port;
const INIT=`try{localStorage.setItem('sproto-arcade-coach-v1','1');}catch{}`;
const b=await openBrowser(origin+'/legacy.html?level=1&audioDebug=1',{initScripts:[INIT]});
const checks=[];
async function check(name,fn){try{const detail=await fn();if(detail===false)throw Error('Expected assertion was false');checks.push({name,status:'passed',detail});}catch(e){checks.push({name,status:'failed',error:e.message});}}
const until=async(expr,timeout=15000)=>{for(const end=Date.now()+timeout;Date.now()<end;await wait(50))if(await b.evaluate(expr))return true;return false;};
const log=filter=>b.evaluate(`(window.ArcadeAudioHooks?.log||[]).filter(e=>${filter})`);
const states=()=>b.evaluate(`(ArcadeSound.director?.history||[]).filter(h=>h.kind==='state').map(h=>h.name)`);
let context='none';
try{
 if(!await until(`!!document.getElementById('start')&&!document.getElementById('start').disabled`,120000))throw Error('Start never enabled');
 await check('hooks and engine installed',async()=>{
  const r=await b.evaluate(`({hooks:!!window.ArcadeAudioHooks?.installed,engine:!!window.ArcadeSound?.__engine,director:!!window.ArcadeSound?.director,mode})`);
  if(!r.hooks||!r.engine||!r.director)throw Error(JSON.stringify(r));
  return r;
 });
 await check('menu reaches the director before Start',async()=>{
  const menu=await log(`e.kind==='director'&&e.name==='menu'`);
  if(!menu.length)throw Error('no menu event');
  return menu.length;
 });
 // A real click: the engine's capture-phase gesture listener creates the context.
 const rect=await b.evaluate(`(()=>{const r=document.getElementById('start').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
 for(const type of ['mousePressed','mouseReleased'])await b.send('Input.dispatchMouseEvent',{type,x:rect.x,y:rect.y,button:'left',clickCount:1});
 if(!await until(`mode==='play'`,60000))throw Error('the level never started');
 await until(`ArcadeSound.state==='running'`,3000);
 context=await b.evaluate(`ArcadeSound.state`);
 await check('run.start and boss_p1 on the director',async()=>{
  await until(`(ArcadeSound.director.history||[]).some(h=>h.kind==='state'&&/boss_(intro|p1)/.test(h.name))`,5000);
  const s=await states();
  if(!s.some(n=>/boss_(intro|p1)/.test(n)))throw Error('states: '+s.join(' → '));
  return s.join(' → ');
 });
 const duckState=()=>b.evaluate(`({mode,ducked:ArcadeAudio.music.ducked,director:ArcadeSound.director.legacy?.ducked??null,
  music:ArcadeSound.bus('music.duck')?.gain.value??null,amb:ArcadeSound.bus('amb.duck')?.gain.value??null})`);
 await check('pause menu: engine pause duck on music and ambience; resume releases it',async()=>{
  await b.evaluate(`pause()`);
  if(!await until(`mode==='paused'`,3000))throw Error('no pause');
  await until(`ArcadeSound.bus('music.duck')?.gain.value<.5`,2000);await wait(300);
  const paused=await duckState();
  await b.evaluate(`pause()`);
  if(!await until(`mode==='play'`,3000))throw Error('no resume');
  await until(`ArcadeSound.bus('music.duck')?.gain.value>.95`,2000);await wait(300);
  const resumed=await duckState();
  // Feedback pause: mode only (no overlay), through ArcadeAudio.music.duck.
  const fb=await b.evaluate(`(()=>{const before=feedbackPause();return before;})()`);
  await wait(300);const feedback=await duckState();
  await b.evaluate(`feedbackResume(${JSON.stringify('play')})`);
  await until(`ArcadeSound.bus('music.duck')?.gain.value>.95`,2000);await wait(300);
  const back=await duckState();
  const r={paused,resumed,feedback,back,fb};
  if(!paused.ducked||!paused.director||!(paused.music<.5)||!(paused.amb<.5))throw Error('pause did not duck: '+JSON.stringify(r));
  if(resumed.ducked||resumed.director||!(resumed.music>.95)||!(resumed.amb>.95))throw Error('resume did not release: '+JSON.stringify(r));
  if(!feedback.ducked||!(feedback.music<.5)||back.ducked||!(back.music>.95))throw Error('feedback pause: '+JSON.stringify(r));
  return r;
 });
 await check('game.js adopted the engine context',async()=>{
  const same=await b.evaluate(`typeof audio!=='undefined'&&audio===ArcadeSound.context()`);
  if(!same&&context!=='none')throw Error('game.js made its own AudioContext');
  return {context,same};
 });
 // Phase 1 weapon cycle (Marina's first windup+fire lands within a few seconds).
 await until(`ArcadeAudioHooks.log.some(e=>/^boss\\.marina\\.p1\\.[ABC]\\.fire$/.test(e.name))`,20000);
 await check('boss windup precedes fire, fire on column 2',async()=>{
  // A mounted projectile launch may resolve to the fire alias (audio-hooks NAME_MODES 'light'); those
  // entries carry cands starting with proj.*.launch and follow the projectile, not the drawn pose.
  const poses=await log(`e.kind==='sfx'&&/^boss\\.marina\\.p1\\.[ABC]\\.(windup|fire)$/.test(e.name)&&!(e.cands&&/^proj\\./.test(e.cands[0]))`);
  const windups=poses.filter(e=>e.name.endsWith('.windup')),fires=poses.filter(e=>e.name.endsWith('.fire'));
  if(!windups.length||!fires.length)throw Error(JSON.stringify(poses.slice(0,6)));
  const bad=fires.filter(e=>e.pose?.column!==2);
  if(bad.length)throw Error('fire off column 2: '+JSON.stringify(bad[0]));
  const firstFire=fires[0],windup=windups.find(e=>e.name.replace('.windup','')===firstFire.name.replace('.fire','')&&e.t<=firstFire.t);
  if(!windup)throw Error('no windup before '+firstFire.name);
  return {windups:windups.length,fires:fires.length,lead:firstFire.t-windup.t};
 });
 await check('projectile launch follows the boss',async()=>{
  await until(`ArcadeAudioHooks.log.some(e=>e.kind==='sfx'&&e.size!==undefined)`,10000);
  const launches=await log(`e.kind==='sfx'&&/^(proj\\.marina\\.|boss\\.marina\\.(heavy|p[12]\\.[ABC])\\.fire$)/.test(e.name)&&e.size!==undefined`);
  if(!launches.length)throw Error('no launch');
  return launches.length;
 });
 await check('player autofire resolves through the legacy table',async()=>{
  if(context!=='running')return 'skipped: audio context '+context+' (the engine only calls the resolver while running)';
  const shots=await log(`e.kind==='legacy'&&e.key==='500:250'`);
  if(!shots.length)throw Error('no 500:250 resolution');
  return {count:shots.length,event:shots[0].name};
 });
 await check('vehicle engine loop plays while flying, stops on pause and comes back',async()=>{
  const want=await b.evaluate(`isFlying()?(isNaval()?'boat':LEVELS[levelIndex].id===7?'jet':'ufo'):null`);
  if(context!=='running')return 'skipped: audio context '+context;
  if(!want){const r=await b.evaluate(`ArcadeAudioHooks.engineLoop()`);if(r.kind||r.live)throw Error('a loop on foot: '+JSON.stringify(r));return 'on foot: none';}
  if(!await until(`ArcadeAudioHooks.engineLoop().live`,15000))throw Error('no live loop: '+JSON.stringify(await b.evaluate(`ArcadeAudioHooks.engineLoop()`)));
  const playing=await b.evaluate(`ArcadeAudioHooks.engineLoop()`);
  if(playing.kind!==want)throw Error('kind '+playing.kind+', want '+want);
  const voices=await b.evaluate(`ArcadeSound.__test.voices.filter(v=>v.loop&&/^sfx_player_(speedboat|ufo|jet)_engine$/.test(v.id)&&v.live()).map(v=>v.id)`);
  if(voices.length!==1)throw Error('engine voices: '+JSON.stringify(voices));
  await b.evaluate(`pause()`);
  if(!await until(`mode==='paused'&&!ArcadeAudioHooks.engineLoop().live`,3000))throw Error('pause did not stop it');
  await b.evaluate(`pause()`);
  if(!await until(`mode==='play'&&ArcadeAudioHooks.engineLoop().live`,5000))throw Error('resume did not restart it');
  return {kind:playing.kind,voice:voices[0]};
 });
 // Boss idle sampler (test side, read only): every live idle key the hooks report, frame by frame.
 await b.evaluate(`(()=>{const seen=window.__qaIdle=[];const tick=()=>{try{const r=ArcadeAudioHooks.bossIdle();if(r.live&&seen.at(-1)!==r.key)seen.push(r.key);}catch{}requestAnimationFrame(tick);};tick();})()`);
 if(context==='running')await until(`ArcadeAudioHooks.bossIdle().live`,15000);
 // Phase shift: god mode with the damage boost ends phase 1 quickly.
 await b.evaluate(`godMode=true;godDamageBoost=true;`);
 await until(`ArcadeAudioHooks.log.some(e=>e.name==='phase.two.start')`,45000);
 await check('phase.shift.start, progress and phase.two.start',async()=>{
  const d=await log(`e.kind==='director'&&/^phase\\./.test(e.name)`);
  const names=d.map(e=>e.name);
  for(const n of ['phase.shift.start','phase.shift.progress','phase.two.start'])if(!names.includes(n))throw Error('missing '+n+' in '+names.join(','));
  const progress=d.find(e=>e.name==='phase.shift.progress');
  if(!(progress.total>0&&progress.remaining>0))throw Error('progress '+JSON.stringify(progress));
  if(names.indexOf('phase.shift.start')>names.indexOf('phase.two.start'))throw Error('order '+names.join(','));
  return {remaining:progress.remaining,total:progress.total};
 });
 // Phase 2: lift the shield floors (test only) so the boost finishes the boss.
 await b.evaluate(`if(boss?.pulses){boss.pulses.add(2);boss.pulses.add(3);}`);
 await until(`ArcadeAudioHooks.log.some(e=>e.name==='boss.defeat')`,45000);
 await until(`mode==='clear'||mode==='won'`,15000);
 await check('boss.defeat and the clear screen',async()=>{
  const d=await log(`e.kind==='director'&&(e.name==='boss.defeat'||e.name==='screen')`);
  if(!d.some(e=>e.name==='boss.defeat'))throw Error('no boss.defeat');
  if(!d.some(e=>e.name==='screen'&&(e.mode==='clear'||e.mode==='won')))throw Error('no clear screen: '+JSON.stringify(d.slice(-3)));
  return d.map(e=>e.name==='screen'?'screen:'+e.mode:e.name).join(',');
 });
 await check('boss idle: phase 1 then phase 2 loop of the encounter, none after the clear',async()=>{
  if(context!=='running')return 'skipped: audio context '+context;
  const seen=await b.evaluate(`window.__qaIdle`);
  const after=await b.evaluate(`ArcadeAudioHooks.bossIdle()`);
  const want=['boss.marina.p1.idle','boss.marina.p2.idle'];
  if(JSON.stringify(seen)!==JSON.stringify(want))throw Error('idle keys: '+JSON.stringify(seen));
  if(after.live)throw Error('still live after the clear: '+JSON.stringify(after));
  const voices=await b.evaluate(`ArcadeSound.__test.voices.filter(v=>/^sfx_boss_[a-z]+_p[12]_idle$/.test(v.id)&&v.live()).length`);
  if(voices)throw Error(voices+' idle voices live after the clear');
  return seen.join(' → ');
 });
 await check('director states boss_p1 → phase_shift → boss_p2 → victory',async()=>{
  await until(`ArcadeSound.director.state!=='boss_p2'`,4000);
  const s=await states(),want=['boss_p1','phase_shift','boss_p2','victory'];
  let at=-1;
  for(const n of want){const i=s.indexOf(n,at+1);if(i<0)throw Error('missing '+n+' after index '+at+': '+s.join(' → '));at=i;}
  return s.join(' → ');
 });
 await check('no hook errors',async()=>{
  const e=await b.evaluate(`ArcadeAudioHooks.errors`);
  if(e.length)throw Error(e.join(' | '));
  return true;
 });
 // Determinism: hooks are observers only. Each run is synchronous, so the frame loop cannot interleave.
 await check('same seed, same state hash with hooks on and off',async()=>{
  const run=on=>b.evaluate(`(()=>{godMode=false;godDamageBoost=false;ArcadeAudioHooks.enabled=${on};begin(0,false,1,424242);
   for(let i=0;i<900&&mode==='play';i++)update();
   const h=ArcadeReplay.hashState(simState());ArcadeAudioHooks.enabled=true;return {hash:h,time,mode};})()`);
  const on=await run(true),off=await run(false),again=await run(true);
  if(on.hash!==off.hash||on.hash!==again.hash)throw Error(JSON.stringify({on,off,again}));
  return {hash:on.hash,ticks:on.time};
 });
 await b.evaluate(`returnToTitle()`);
 await check('leaving for the title: menu music, only the selected encounter pack stays wanted',async()=>{
  await wait(300);
  const r=await b.evaluate(`({mode,state:ArcadeSound.director.state,playing:ArcadeAudio.music.playing,selected:ArcadeAudioHooks.slugForIndex(Number(levelSelect.value)),
   wanted:[...(ArcadeSound.__test?.wanted?.keys?.()||[])].filter(k=>/^encounter:/.test(k))})`);
  if(r.mode!=='title'||r.playing!==null)throw Error(JSON.stringify(r));
  if(r.wanted.some(k=>k!=='encounter:'+r.selected))throw Error('still wanted: '+JSON.stringify(r));
  return r;
 });
 await check('no console errors',async()=>{
  await wait(300);
  const errors=b.events.filter(m=>(m.method==='Runtime.exceptionThrown')||(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')||(m.method==='Log.entryAdded'&&m.params.entry.level==='error'&&!/favicon|404/.test(m.params.entry.text+m.params.entry.url)))
   .map(m=>m.params.exceptionDetails?.exception?.description||m.params.exceptionDetails?.text||m.params.args?.map(a=>a.value??a.description).join(' ')||m.params.entry?.text);
  if(errors.length)throw Error(errors.slice(0,5).join(' | '));
  return true;
 });
}catch(e){checks.push({name:'harness',status:'failed',error:e.message});}
finally{await b.close();server.close();}
const failed=checks.filter(c=>c.status==='failed');
console.log(JSON.stringify({status:failed.length?'failed':'passed',context,checks},null,2));
process.exit(failed.length?1:0);
