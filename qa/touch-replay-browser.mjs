#!/usr/bin/env node
// A fight played by touch replays exactly on the server. Chromium at phone size, real multi-touch
// (CDP Input.dispatchTouchEvent): two thumbs play a story level through the on-screen controls, then
// the run the page recorded goes through dist/arcade-sim.server.js, whole (verifyClear) and in slices
// (replaySlice). Both must reach the page's own state hash on the page's own tick.
//   node qa/touch-replay-browser.mjs [root] [level]
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const root=path.resolve(process.argv[2]||path.join(path.dirname(fileURLToPath(import.meta.url)),'..')),level=Number(process.argv[3])||2;
const sim=require(path.join(root,'dist/arcade-sim.server.js'));
const TYPES={'.css':'text/css','.woff2':'font/woff2','.ttf':'font/ttf','.html':'text/html','.js':'text/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'};
const server=http.createServer((req,res)=>{
  const file=path.join(root,decodeURIComponent(new URL(req.url,'http://x').pathname));
  if(!file.startsWith(root)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const browser=await chromium.launch();
let report;
try{
  const context=await browser.newContext({viewport:{width:844,height:390},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(120000);
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(()=>{try{localStorage.setItem('sproto-arcade-coach-v1','1');}catch{}});
  await page.goto(`http://127.0.0.1:${server.address().port}/legacy.html?level=${level}`);
  await page.waitForFunction(()=>!document.getElementById('start').disabled);
  const cdp=await context.newCDPSession(page);
  const fingers=new Map();
  const touch=type=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:[...fingers].map(([id,p])=>({id,x:p.x,y:p.y}))});
  const down=(id,p)=>{fingers.set(id,p);return touch('touchStart');};
  const move=(id,p)=>{fingers.set(id,p);return touch('touchMove');};
  // The protocol lifts one finger by leaving it out of the next move; an end lifts them all.
  const up=id=>{fingers.delete(id);return touch(fingers.size?'touchMove':'touchEnd');};
  // Waits for simulation steps, not for time: a slow machine only makes the check slower.
  const steps=async n=>{const from=await page.evaluate(()=>time);await page.waitForFunction(([from,n])=>mode!=='play'||time>=from+n,[from,n]);return page.evaluate(()=>mode);};

  const start=await page.locator('#start').boundingBox();
  await down(1,{x:start.x+start.width/2,y:start.y+start.height/2});await up(1);
  await page.waitForFunction(()=>mode==='play'&&window.ArcadeTouch?.state().playing);
  const {buttons,stick,pause}=await page.evaluate(()=>window.ArcadeTouch.state().layout);
  const base={x:stick.rest.x,y:stick.rest.y},push=(dx,dy)=>({x:base.x+dx*stick.r,y:base.y+dy*stick.r});

  // The left thumb never leaves the glass; the right one works every button, then two at once.
  await down(1,base);
  let state='play';
  const beat=async(dir,ids,n=8)=>{
    if(state!=='play')return;
    await move(1,push(...dir));
    for(const [i,id] of ids.entries())await down(2+i,{x:buttons[id].x,y:buttons[id].y});
    state=await steps(n);
    for(const i of ids.keys())await up(2+i);
    if(state==='play')state=await steps(3);
  };
  for(let round=0;round<3;round++){
    await beat([.9,0],['jump']);await beat([-.9,0],['jump','c']);await beat([.9,0],['dash']);
    await beat([0,.95],['shield']);await beat([-.9,0],['v']);await beat([.1,0],['shield','jump']);
  }
  await up(1);
  if(state==='play'){await steps(2);await down(1,{x:pause.x,y:pause.y});await up(1);await page.waitForFunction(()=>mode!=='play');}
  const run=await page.evaluate(()=>{
    // The hash covers `mode`, and only the page can be paused: hash the fight as it was running.
    const ended=mode,stage=LEVELS[levelIndex].id;
    if(ended==='paused')mode='play';
    const endHash=ArcadeReplay.hashState(simState());
    mode=ended;
    return {mode,held:window.ArcadeTouch.state().held,endHash,ticks:time,
      log:replayRecorder.finish({godMode:godUsed,claimed:{kind:'clear',stage,bossId:STORY_BOSS_IDS[levelIndex],ticks:time,endHash}})};
  });
  assert.deepEqual(errors,[],'page errors');
  assert.deepEqual(run.held,[],'nothing stays held after the fight');
  assert.ok(['paused','lost'].includes(run.mode),'stopped by the pause button or a knockout, not '+run.mode);
  assert.equal(run.log.ticks,run.ticks,'one recorded frame per step');

  const masks=sim.decodeInputs(run.log.inputs,run.log.ticks).masks,bit=name=>sim.maskOf({[name]:true});
  const used=name=>masks.some(m=>m&bit(name)),both=(a,b)=>masks.some(m=>m&bit(a)&&m&bit(b));
  if(run.mode==='paused'){
    for(const name of ['left','right','down','jump','jumpHeld','dash','shield','missile','bomb'])assert.ok(used(name),name+' reached the fight by touch');
    assert.ok(both('left','missile'),'moving and the C special in one step');
  }
  assert.ok(both('right','jump'),'moving and jumping in one step');

  const whole=sim.verifyClear(run.log);
  assert.equal(whole.endHash,run.endHash,'server hash equals the page');
  assert.equal(whole.ticks,run.ticks);
  const slices={};
  for(const budget of [1,60,run.ticks+1]){
    let cursor=null,last,calls=0;
    do{last=sim.replaySlice(run.log,cursor,budget);cursor=last.cursor===undefined?null:JSON.parse(JSON.stringify(last.cursor));calls++;}while(!last.done&&calls<=run.ticks+2);
    const {done,winner,...rest}=last;
    assert.equal(done,true);
    assert.deepEqual({...rest},{...whole},budget+' ticks a slice');
    assert.equal(winner,run.mode==='lost'?'boss':null);
    slices[budget]=calls;
  }
  report={status:'passed',kind:'touch-replay',level,endedBy:run.mode,ticks:run.ticks,endHash:run.endHash,slices};
}catch(error){report={status:'failed',kind:'touch-replay',level,error:String(error&&error.stack||error)};process.exitCode=1;}
finally{await browser.close();server.close();}
console.log(JSON.stringify(report,null,1));
