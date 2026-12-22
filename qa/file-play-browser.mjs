#!/usr/bin/env node
// Every fight, both phases, on pages opened from disk the way a player opens them (README.md, PLAY.txt).
//   node qa/file-play-browser.mjs [root] [--only=story|trials]
// Chromium runs WITHOUT --allow-file-access-from-files, so the pages may draw their art but not read its
// pixels back, and a drawing path that needs them throws here and nowhere else.
//   Story (legacy.html): each run in qa/golden/ is fed to the page's own update() and must still end in
//     the recorded clear with the recorded end hash; Codebreak's run includes its phase-2 server room.
//   Machine Trials (index.html): each stage and phase runs TICKS ticks with idle inputs and full health.
// Story is drawn every DRAW_EVERY ticks: a boss release cue lasts 6, so none goes undrawn. Machine Trials
// runs through the page's own frame loop, drawn every tick.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const args=process.argv.slice(2),only=args.find(a=>a.startsWith('--only='))?.slice(7);
const root=path.resolve(args.find(a=>!a.startsWith('--'))||path.join(path.dirname(fileURLToPath(import.meta.url)),'..'));
const sim=require(path.join(root,'dist/arcade-sim.server.js'));
const DRAW_EVERY=4,CHUNK=300,TICKS=1500;
const browser=await chromium.launch({args:['--mute-audio']});
const results=[];

// Frames wait in a queue; __frame() runs one, 1/60 s later. Until the fight starts they run by themselves.
function steppedClock(){
  let queue=[],now=0,id=0,manual=false;
  window.requestAnimationFrame=f=>{queue.push(f);return ++id;};
  const run=()=>{now+=1000/60;const due=queue;queue=[];for(const f of due)f(now);};
  setInterval(()=>{if(!manual)run();},16);
  window.__frame=()=>{manual=true;run();};
}
async function open(file,query,setup){
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(()=>{try{localStorage.setItem('sproto-arcade-coach-v1','1');}catch{}}); // first-run card already seen
  if(setup)await page.addInitScript(setup);
  await page.goto(pathToFileURL(path.join(root,file)).href+query);
  await page.waitForFunction(()=>{const s=document.getElementById('start');return s&&!s.disabled&&!/Loading/.test(s.textContent);},null,{timeout:120000});
  // Proof that this page really has a player's restrictions.
  const restricted=await page.evaluate(()=>new Promise(done=>{const img=new Image();img.onerror=()=>done(false);img.onload=()=>{const c=document.createElement('canvas'),x=c.getContext('2d');x.drawImage(img,0,0);try{x.getImageData(0,0,1,1);done(false);}catch{done(true);}};img.src='favicon.ico';}));
  return {page,errors,restricted};
}
async function check(name,file,query,play,setup){
  const problems=[];let opened;
  try{
    opened=await open(file,query,setup);
    if(!opened.restricted)problems.push('the browser lets this page read its art: not a real file:// check');
    problems.push(...await play(opened.page));
    if(await opened.page.evaluate(()=>!!document.getElementById('crash-panel')))problems.push('the crash panel is up');
  }catch(e){problems.push(String(e?.message||e).split('\n').slice(0,2).join(' '));}
  if(opened?.errors.length)problems.push('page errors: '+[...new Set(opened.errors)].join('; '));
  await opened?.page.close();
  results.push({name,status:problems.length?'failed':'passed',problems});
  console.error((problems.length?'FAILED ':'PASSED ')+name+(problems.length?' '+problems[0].slice(0,160):''));
}

try{
  if(only!=='trials')for(const file of fs.readdirSync(path.join(root,'qa/golden')).filter(f=>/^story-\d+\.json$/.test(f)).sort()){
    const gold=JSON.parse(fs.readFileSync(path.join(root,'qa/golden',file),'utf8'));
    await check('story '+gold.level+' '+gold.bossId,'legacy.html','?level='+gold.level,async page=>{
      await page.click('#start');
      await page.waitForFunction(()=>mode==='play',null,{timeout:60000});
      const masks=sim.decodeInputs(gold.log.inputs,gold.log.ticks).masks;
      await page.evaluate(([level,seed])=>{
        window.__clear=null;
        window.ArcadeHub.recordLocalClear=()=>[];
        window.ArcadeHub.reportHubClear=(index,god,replay)=>{window.__clear=replay;};
        godMode=false;
        begin(LEVELS.findIndex(l=>l.id===level),false,1,seed);
        // The page's own loop would add ticks between the chunks below; it only paints from here on.
        window.__update=update;update=()=>{};
      },[gold.level,gold.log.seed]);
      let phases=[];
      for(let at=0;at<masks.length;at+=CHUNK)phases=phases.concat(await page.evaluate(([masks,every])=>{
        const seen=new Set();
        for(const mask of masks){
          if(mode!=='play')break;
          const frame=ArcadeReplay.frameOf(mask);
          inputFrame=frame;replayRecorder?.push(frame);window.__update();pressed.clear();
          seen.add(boss?.phase??1);
          if(time%every===0)render();
        }
        return [...seen];
      },[masks.slice(at,at+CHUNK),DRAW_EVERY]));
      const end=await page.evaluate(()=>({mode,time,hash:window.__clear?.claimed?.endHash??null}));
      const problems=[];
      if(!/^(clear|won)$/.test(end.mode))problems.push(`ended as ${end.mode} at tick ${end.time} of ${masks.length}`);
      if(end.hash!==gold.expect.endHash)problems.push(`end hash ${end.hash}, recorded ${gold.expect.endHash}`);
      if(gold.level!==11&&!phases.includes(2))problems.push('phase 2 was not reached');
      return problems;
    });
  }
  if(only!=='story'){
    const {page}=await open('index.html','?menu=trials');
    const stages=await page.evaluate(()=>[...Arcade.stages.values()].map(s=>({id:s.id,phases:s.phases.length})));
    await page.close();
    for(const stage of stages)for(let phase=0;phase<stage.phases;phase++)await check(`trials ${stage.id} phase ${phase+1}`,'index.html','?menu=trials&stage='+stage.id+(phase?'&phase=1':''),async page=>{
      await page.click('#start');
      await page.waitForFunction(()=>ArcadeApp.world?.state==='playing'&&!ArcadeApp.paused,null,{timeout:60000});
      // The page's own frame loop does the stepping and drawing, one simulation tick per frame, on a clock
      // this test advances: a slow machine changes nothing, and the pre-draw hooks (boss releases) all run.
      let ran=0;
      while(ran<TICKS){
        const step=await page.evaluate(n=>{
          const from=ArcadeApp.world.tick;
          for(let i=0;i<n&&ArcadeApp.world.state==='playing'&&!document.getElementById('crash-panel');i++){ArcadeApp.world.player.hp=5;window.__frame();}
          return {ticks:ArcadeApp.world.tick-from,state:ArcadeApp.world.state};
        },CHUNK);
        ran+=step.ticks;
        if(step.state!=='playing'||!step.ticks)break; // an idle fall or an idle clear ends the run early
      }
      return ran?[]:['the fight never ran'];
    },steppedClock);
  }
}finally{await browser.close();}
const failed=results.filter(r=>r.status==='failed').length;
console.log(JSON.stringify({kind:'file-play-browser',status:failed||!results.length?'failed':'passed',checks:results.length,failed,results,limitations:['Chromium only.','Machine Trials runs are idle with health refilled: a drawing check, not a playtest.']},null,1));
if(failed||!results.length)process.exitCode=1;
