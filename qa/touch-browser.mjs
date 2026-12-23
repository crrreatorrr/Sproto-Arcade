#!/usr/bin/env node
// Touch controls (touch.js) in real Chromium as a phone (isMobile, hasTouch), with real multi-touch
// from the DevTools protocol: several fingers down at once, moved and lifted one by one. No
// synthetic DOM events. Both pages, on their own local server (port 0).
//   node qa/touch-browser.mjs [root] [part ...]     no part: all of them, one after another
// Parts: fight, safety, menus, trials, trials-safety, local, hybrid, shots. They are independent, so
// they can run at the same time. TOUCH_SHOTS=<folder> saves pictures (part "shots" needs it).
// Not part of qa/run-all.mjs (browser checks are separate). A real phone still needs a human.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const args=process.argv.slice(2),here=path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
const root=path.resolve(args[0]&&fs.existsSync(path.join(args[0],'legacy.html'))?args.shift():here);
const TYPES={'.css':'text/css','.woff2':'font/woff2','.html':'text/html','.js':'text/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{
  const file=path.join(root,decodeURIComponent(new URL(req.url,'http://x').pathname));
  if(!file.startsWith(root)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+server.address().port,shots=process.env.TOUCH_SHOTS;
if(shots)fs.mkdirSync(shots,{recursive:true});
const browser=await chromium.launch();

const STORY_READY=()=>{const s=document.getElementById('start');return s&&!s.disabled&&s.textContent!=='Loading…';};
const TRIALS_READY=()=>Boolean(window.ArcadeApp)&&/registered/.test(document.getElementById('status')?.textContent||'');

/** A phone with fingers: f.down(id,x,y), f.move, f.lift, f.cancel; f.on(id,'jump') presses a control. */
async function phone(url,ready,{width=844,height=390,touch=true,init=null,coach=false}={}){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:2,isMobile:touch,hasTouch:touch});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  if(!coach)await page.addInitScript(()=>{try{localStorage.setItem('sproto-arcade-coach-v1','1');}catch{}});
  // Every key event the page sees, with its sender.
  await page.addInitScript(()=>{window.__keys=[];for(const t of ['keydown','keyup'])window.addEventListener(t,e=>{if(!e.repeat)window.__keys.push((e.isTrusted?'kb ':'')+(t==='keydown'?'+':'-')+e.code);},true);});
  if(init)await page.addInitScript(init);
  await page.goto(origin+url);
  await page.waitForFunction(ready,null,{timeout:180000});
  const cdp=await context.newCDPSession(page),points=new Map();
  const list=()=>[...points].map(([id,p])=>({id,x:p.x,y:p.y,radiusX:8,radiusY:8}));
  const send=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const f={
    page,errors,cdp,
    frames:(n=4)=>page.evaluate(n=>new Promise(ok=>{let i=0;const g=()=>++i>=n?ok():requestAnimationFrame(g);requestAnimationFrame(g);}),n),
    down:async(id,x,y)=>{points.set(id,{x,y});await send('touchStart',list());},
    move:async(id,x,y)=>{points.set(id,{x,y});await send('touchMove',list());},
    // The protocol lifts one finger by leaving it out of the next move.
    lift:async id=>{points.delete(id);await send(points.size?'touchMove':'touchEnd',list());},
    cancel:async()=>{points.clear();await send('touchCancel',[]);},
    state:()=>page.evaluate(()=>window.ArcadeTouch.state()),
    held:async()=>(await f.state()).held,
    async on(id,control){const {layout}=await f.state(),b=control==='stick'?layout.stick.rest:layout.buttons[control];await f.down(id,b.x,b.y);},
    async stick(id,dx,dy){const {layout:{stick:{rest}}}=await f.state();if(!points.has(id))await f.down(id,rest.x,rest.y);await f.move(id,rest.x+dx,rest.y+dy);},
    keys:()=>page.evaluate(()=>window.__keys.splice(0)),
    /** Taps an element the way a player does, and proves that it is on screen and on top. */
    async tap(selector,id=9){
      const at=await page.evaluate(sel=>{
        const el=[...document.querySelectorAll(sel)].find(e=>e.getClientRects().length);
        if(!el)return null;
        el.scrollIntoView({block:'nearest'});
        const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,top=document.elementFromPoint(x,y);
        return {x,y,hit:Boolean(top&&(el.contains(top)||top.contains(el)&&top.tagName==='LABEL')),over:top&&(top.id||top.className||top.tagName)};
      },selector);
      assert.ok(at,selector+' is on the page');
      assert.ok(at.hit,selector+' can be tapped (over it: '+at.over+')');
      await f.down(id,at.x,at.y);await f.lift(id);await f.frames(3);
    },
    shot:async name=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png')});},
    /** Turns the phone, fingers still down. */
    turn:async(w,h)=>{await page.setViewportSize({width:w,height:h});await f.frames(4);},
    close:()=>context.close()
  };
  return f;
}
const story=(level,o)=>phone('/legacy.html?unlockAll=1&level='+level,STORY_READY,o);
const trials=(query,o)=>phone('/index.html?'+query,TRIALS_READY,o);
const inStory=f=>f.page.waitForFunction(()=>mode==='play'&&ArcadeTouch.state().playing,null,{timeout:120000});
// These checks are about input, so the pilot cannot be hurt while they run.
const safe=f=>f.page.evaluate(()=>{(typeof players!=='undefined'&&players||[player]).forEach(p=>{p.inv=1e7;});});
async function startStory(level,o){const f=await story(level,o);await f.tap('#start');await inStory(f);await safe(f);await f.frames(20);await f.keys();return f;}
async function startTrials(query,o){
  const f=await trials(query,o);
  if(!await f.page.evaluate(()=>window.ArcadeApp.world?.state==='playing'))await f.tap('#start');
  await f.page.waitForFunction(()=>ArcadeApp.world?.state==='playing'&&ArcadeTouch.state().playing,null,{timeout:120000});
  await f.page.evaluate(()=>{ArcadeApp.world.player.inv=1e7;});
  await f.frames(20);await f.keys();return f;
}
const results={};

const parts={
  // Story mode on foot: everything two thumbs do together, and what the game made of it.
  async fight(){
    const f=await startStory(2),{page}=f;
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.input),'touch');
    // Move and jump at once: the pilot goes right and up while both are held.
    let from=await page.evaluate(()=>({x:player.x,y:player.y}));
    await f.stick(1,40,0);await f.on(2,'jump');await f.frames(10);
    let now=await page.evaluate(()=>({x:player.x,y:player.y,ground:player.ground}));
    assert.ok(now.x>from.x+10&&now.y<from.y-10,'moves and jumps: '+JSON.stringify([from,now]));
    assert.deepEqual(await f.held(),['ArrowRight','Space']);
    // Lifting the jump thumb leaves the run; a second tap is the air jump.
    await f.lift(2);assert.deepEqual(await f.held(),['ArrowRight']);
    const air=await page.evaluate(()=>player.vy);
    await f.on(2,'jump');await f.lift(2);await f.frames(3);
    assert.ok(await page.evaluate(()=>player.vy)<Math.min(air,0),'the air jump');
    await f.lift(1);await f.frames(2);
    assert.deepEqual(await f.held(),[]);
    assert.deepEqual((await f.keys()),['+ArrowRight','+Space','-Space','+Space','-Space','-ArrowRight']);
    await page.waitForFunction(()=>player.ground);
    // A held jump goes higher than a tapped one.
    const height=async hold=>{
      await page.waitForFunction(()=>player.ground&&!player.dashWait);await f.frames(4);
      const floor=await page.evaluate(()=>{window.__top=player.y;const t=()=>{window.__top=Math.min(window.__top,player.y);window.__topOn&&requestAnimationFrame(t);};window.__topOn=true;t();return player.y;});
      await f.on(2,'jump');if(hold)await f.frames(24);await f.lift(2);
      await f.frames(30);await page.waitForFunction(()=>player.ground);
      return floor-await page.evaluate(()=>{window.__topOn=false;return window.__top;});
    };
    const short=await height(false),long=await height(true);
    assert.ok(short>10&&long>short*1.25,'held jump '+long+' vs tapped '+short);
    // Dash while running, one thumb each.
    await f.stick(1,-40,0);await f.frames(3);await f.on(2,'dash');await f.frames(2);
    now=await page.evaluate(()=>({wait:player.dashWait,dash:player.dash,face:player.facing}));
    assert.ok(now.wait>0||now.dash>0,'dash while moving '+JSON.stringify(now));
    await f.lift(2);await f.lift(1);
    // Crouch and shield together, then jump with the shield up.
    await page.waitForFunction(()=>player.ground&&!player.dashWait);
    await f.stick(1,0,40);await f.frames(4);
    assert.deepEqual(await f.held(),['ArrowDown']);
    await f.on(2,'shield');await f.frames(3);
    now=await page.evaluate(()=>({shield:player.shield,crouch:player.crouch??player.crouching??player.duck}));
    assert.ok(now.shield>0,'shield while crouching');
    assert.equal((await f.state()).status.shield.state,'on');
    await f.shot('story-crouch-shield');
    await f.lift(1);await f.lift(2);
    // Hold the jump with one finger and press both specials with others; also roll the thumb.
    await f.on(2,'jump');await f.on(3,'c');await f.on(4,'v');await f.frames(3);
    now=await page.evaluate(()=>({c:player.missileWait,v:player.bombWait}));
    assert.ok(now.c>0&&now.v>0,'both specials with the jump held '+JSON.stringify(now));
    assert.ok((await f.held()).includes('Space'),'the jump is still held');
    const st=(await f.state()).status;
    assert.equal(st.c.state,'wait');assert.equal(st.v.state,'wait');
    assert.equal(st.c.label,'MISSILE');assert.equal(st.v.label,'BOMB');
    await f.shot('story-specials');
    await f.lift(3);await f.lift(4);await f.lift(2);await f.frames(2);await f.keys();
    // A tap shorter than a frame: down and up in the same JavaScript turn still jumps.
    await page.waitForFunction(()=>player.ground&&!player.dashWait);
    const {layout}=await f.state();
    await Promise.all([f.cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:2,...{x:layout.buttons.jump.x,y:layout.buttons.jump.y}}]}),f.cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})]);
    await page.waitForFunction(()=>!player.ground,null,{timeout:2000});
    assert.deepEqual(await f.keys(),['+Space','-Space']);
    // The hint bar steps aside and the cue text names buttons.
    assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.weapons')).display),'none');
    assert.equal(await page.evaluate(()=>controlPrompt('shield','X','X / LT')+' '+controlPrompt('dash','Shift','B')+' '+crouchPrompt()),'SHIELD DASH STICK ↓');
    assert.deepEqual(f.errors,[]);await f.close();
    // In flight (the speedboat): eight directions and dive with the shield.
    const b=await startStory(1);
    from=await b.page.evaluate(()=>({x:player.x,y:player.y}));
    await b.stick(1,28,-28);await b.frames(12);
    assert.deepEqual(await b.held(),['ArrowRight','ArrowUp']);
    now=await b.page.evaluate(()=>({x:player.x,y:player.y}));
    assert.ok(now.x>from.x&&now.y<from.y,'flies up and right '+JSON.stringify([from,now]));
    await b.stick(1,0,40);await b.on(2,'shield');await b.frames(4);
    assert.deepEqual(await b.held(),['ArrowDown','KeyX']);
    assert.ok(await b.page.evaluate(()=>player.shield>0),'dive and shield');
    assert.deepEqual([(await b.state()).status.c.label,(await b.state()).status.v.label],['TORPEDO','MINE']);
    await b.shot('story-boat');
    assert.deepEqual(b.errors,[]);await b.close();
  },

  // Letting go: pause, resume, blur, cancel, hidden page, rotation, and fingers held across screens.
  async safety(){
    const f=await startStory(2),{page}=f;
    const clean=async why=>{const keysHeld=await page.evaluate(()=>[...keys]);assert.deepEqual([await f.held(),keysHeld],[[],[]],why);};
    // Pause with a second finger while the stick is held.
    await f.stick(1,40,0);await f.on(2,'jump');await f.frames(2);
    await f.tap('.pb-touch-pause',3);
    assert.equal(await page.evaluate(()=>mode),'paused','pause works with fingers down');
    await clean('pause lets go');
    await f.move(1,300,300);await f.frames(3);await clean('held fingers do nothing in the menu');
    await f.lift(1);await f.lift(2);
    await f.shot('story-paused');
    await f.tap('#start');
    assert.equal(await page.evaluate(()=>mode),'play','resume by tap');
    await clean('resuming holds nothing');
    // A finger that resumed the game and stays down is not a press; a new one is.
    await f.frames(4);await f.stick(1,-40,0);await f.frames(2);
    assert.deepEqual(await f.held(),['ArrowLeft']);
    // Window blur.
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await f.frames(2);
    await clean('blur lets go');
    await f.lift(1);
    if(await page.evaluate(()=>mode)==='paused')await f.tap('#start');
    // The system takes the touches away.
    await f.stick(1,40,0);await f.on(2,'shield');await f.frames(2);
    assert.deepEqual(await f.held(),['ArrowRight','KeyX']);
    await f.cancel();await f.frames(2);await clean('touchcancel lets go');
    // Turning the phone during a hold: everything is released and the game pauses.
    await page.waitForTimeout(1600);
    await f.stick(1,40,0);await f.on(2,'jump');await f.frames(2);
    await f.turn(390,844);
    await clean('rotation lets go');
    assert.equal(await page.evaluate(()=>mode),'paused','rotation pauses');
    await f.lift(1);await f.lift(2);
    await f.shot('story-portrait-paused');
    await f.tap('#start');await f.frames(4);
    assert.equal(await page.evaluate(()=>mode),'play');
    await f.stick(1,40,0);await f.on(2,'jump');await f.frames(3);
    assert.deepEqual(await f.held(),['ArrowRight','Space'],'the portrait layout plays');
    await f.shot('story-portrait');
    await f.lift(1);await f.lift(2);
    await page.waitForTimeout(1600);await f.turn(844,390);
    if(await page.evaluate(()=>mode)==='paused')await f.tap('#start');
    // A plain resize (the browser's bars) lets go but does not pause.
    await f.frames(4);await f.stick(1,40,0);await f.turn(844,360);
    await clean('resize lets go');assert.equal(await page.evaluate(()=>mode),'play');
    await f.lift(1);await f.turn(844,390);
    // Knocked out while tapping: the thumb still on Jump does not press Retry.
    await f.on(2,'jump');await f.frames(2);
    await page.evaluate(()=>{const {x,y}=ArcadeTouch.state().layout.buttons.jump;window.__spot={x,y};setOverlay('lost','Knocked out','','test','Retry');});
    await f.frames(3);await clean('a result screen lets go');
    await f.lift(2);
    await f.tap('#start');
    assert.equal(await page.evaluate(()=>mode),'lost','a tap right after the knockout is ignored');
    await page.waitForTimeout(600);await f.tap('#start');
    await page.waitForFunction(()=>mode==='play',null,{timeout:30000});
    await f.frames(4);await clean('retry starts clean');
    // Nothing scrolls, zooms or opens a menu during play.
    assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).touchAction),'none');
    assert.equal(await page.evaluate(()=>{const e=new Event('contextmenu',{cancelable:true,bubbles:true});document.querySelector('canvas').dispatchEvent(e);return e.defaultPrevented;}),true);
    assert.deepEqual(f.errors,[]);await f.close();
  },

  // Every menu by tap, in story mode and Machine Trials.
  async menus(){
    const f=await story(2,{coach:true}),{page}=f;
    await f.shot('story-title');
    // The selects are the phone's own pickers; they must be on screen and enabled.
    for(const id of ['#level-select','#players-select']){
      const el=await page.$(id);
      assert.ok(el&&await el.isEnabled(),id);
    }
    // First run: the coach card, then the fight.
    await f.tap('#start');await page.waitForFunction(()=>mode==='coach',null,{timeout:120000});
    const coach=await page.evaluate(()=>document.getElementById('description').textContent);
    assert.match(coach,/drag anywhere on the left side/);assert.match(coach,/Crouch: drag down/);assert.doesNotMatch(coach,/Shift|WASD|\(X\)/);
    await f.shot('story-coach');
    await page.waitForTimeout(500);await f.tap('#start');await inStory(f);await safe(f);
    // Pause -> the bar's Settings, How to play and Leave run, each by tap.
    await f.tap('.pb-touch-pause');
    assert.equal(await page.evaluate(()=>mode),'paused');
    const labels=await page.evaluate(()=>[...document.querySelectorAll('.pixel-bar button')].filter(b=>b.getClientRects().length).map(b=>b.textContent.trim()+' ['+(b.dataset.action||b.dataset.index||'')+']'));
    results.pauseMenu=labels;
    assert.ok(labels.length>=3,'the pause bar has buttons: '+labels);
    // The controls settings, mounted the way Settings > Controls does it.
    await page.evaluate(()=>{const box=document.createElement('div');box.id='qa-settings';box.className='pixel-bar';box.style.cssText='position:fixed;inset:0 0 auto 0;z-index:99;background:#183a3b';document.body.append(box);ArcadeTouch.mountSettings(box);});
    const size=async()=>(await f.state()).size;
    assert.equal(await page.evaluate(()=>document.querySelectorAll('#qa-settings button').length),8);
    await f.tap('#qa-settings .touch-setting:nth-child(2) button:nth-of-type(3)');assert.equal(await size(),'L');
    await f.tap('#qa-settings .touch-setting:nth-child(3) button:nth-of-type(2)');assert.equal((await f.state()).side,'right');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('sproto-arcade-touch-v1')).side),'right');
    await f.shot('settings-rows');
    await page.evaluate(()=>document.getElementById('qa-settings').remove());
    await f.tap('#start');await f.frames(6);
    // Mirrored and large: the stick is on the right.
    const l=(await f.state()).layout;assert.ok(l.stick.rest.x>500&&l.buttons.jump.x<200);
    await f.stick(1,40,0);await f.on(2,'jump');await f.frames(3);
    assert.deepEqual(await f.held(),['ArrowRight','Space']);
    await f.shot('story-mirror-large');
    await f.lift(1);await f.lift(2);
    assert.deepEqual(f.errors,[]);await f.close();
    // Leave run and its confirm; feedback and panels are checked where the page shows them.
    const g=await startStory(2);
    await g.tap('.pb-touch-pause');
    results.pauseText=await g.page.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length).map(b=>(b.id||b.dataset.action||'')+':'+b.textContent.trim().slice(0,30)));
    assert.deepEqual(g.errors,[]);await g.close();
    const t=await trials('menu=trials');
    await t.shot('trials-menu');
    results.trialsText=await t.page.evaluate(()=>[...document.querySelectorAll('button,select')].filter(b=>b.getClientRects().length).map(b=>b.id||b.dataset.action||b.textContent.trim().slice(0,30)));
    assert.deepEqual(t.errors,[]);await t.close();
  },

  // Machine Trials: the same hands, plus the pickup power, the swap and the held retry.
  async trials(){
    const f=await startTrials('stage=01-marina&phase=1'),{page}=f;
    const w=fn=>page.evaluate(fn);
    let from=await w(()=>({x:ArcadeApp.world.player.x,y:ArcadeApp.world.player.y}));
    await f.stick(1,40,0);await f.on(2,'jump');await f.frames(10);
    let now=await w(()=>({x:ArcadeApp.world.player.x,y:ArcadeApp.world.player.y}));
    assert.ok(now.x!==from.x||now.y!==from.y,'moves and jumps '+JSON.stringify([from,now]));
    assert.deepEqual(await f.held(),['ArrowRight','Space']);
    await f.lift(2);await f.on(2,'dash');await f.frames(3);
    assert.ok(await w(()=>ArcadeApp.world.player.dashWait>0),'dash while moving');
    await f.lift(2);await f.stick(1,0,40);await f.on(2,'shield');await f.frames(3);
    assert.ok(await w(()=>ArcadeApp.world.player.shield>0),'dive and shield');
    await f.lift(2);await f.lift(1);
    await page.waitForFunction(()=>!ArcadeApp.world.densityBarrage,null,{timeout:60000});
    await f.on(2,'c');await f.on(3,'v');await f.frames(3);
    now=await w(()=>({c:ArcadeApp.world.player.beamWait,v:ArcadeApp.world.player.bombWait}));
    assert.ok(now.c>0&&now.v>0,'both specials '+JSON.stringify(now));
    await f.lift(2);await f.lift(3);await f.shot('trials-specials');
    // Nothing in the slot: no power button and no swap, and their places are dead.
    let st=await f.state();
    assert.deepEqual([st.status.power.state,st.status.replace.state],['hidden','hidden']);
    await f.keys();
    // Load the slot and put another pickup under the pilot: both light up and send their keys.
    await w(()=>{const w=ArcadeApp.world;w.weapons.slot={weapon:'prism-rail',charges:3};w.pickups=[{id:'qa',weapon:'ricochet-mine',x:w.player.x,y:w.player.y-20}];});
    await f.frames(3);st=await f.state();
    results.slot=[st.status.power,st.status.replace];
    assert.match(st.status.power.label,/^PRISM/);assert.equal(st.status.replace.state,'call');
    await f.shot('trials-power');
    await f.on(2,'power');await f.lift(2);await f.frames(2);
    await f.on(2,'replace');await f.lift(2);await f.frames(3);
    const sent=await f.keys();assert.ok(sent.includes('+KeyF')&&sent.includes('+KeyE'),String(sent));
    assert.equal(await w(()=>ArcadeApp.world.weapons.slot?.weapon),'ricochet-mine','the swap took the new weapon');
    // Retry: a tap does nothing, a short hold restarts, and a held stick carries on after it.
    const tick=()=>w(()=>ArcadeApp.world.tick);
    const before=await tick();
    await f.on(2,'retry');await f.lift(2);await f.frames(6);assert.ok(await tick()>=before,'a tap does not restart');
    await f.stick(1,40,0);await f.on(2,'retry');await page.waitForTimeout(250);await f.shot('trials-retry-hold');
    await page.waitForFunction(b=>ArcadeApp.world.tick<b,before,{timeout:3000});
    await page.waitForTimeout(250);
    from=await w(()=>ArcadeApp.world.player.x);await f.frames(8);
    assert.ok(await w(()=>ArcadeApp.world.player.x)>from,'the held stick still moves after the restart');
    await f.lift(1);await f.lift(2);
    assert.deepEqual(f.errors,[]);await f.close();
  },

  async 'trials-safety'(){
    const f=await startTrials('stage=01-marina&phase=1'),{page}=f;
    await f.stick(1,40,0);await f.on(2,'jump');await f.frames(2);
    await f.tap('.pb-touch-pause',3);
    assert.equal(await page.evaluate(()=>ArcadeApp.paused),true,'pause with fingers down');
    assert.deepEqual(await f.held(),[]);
    await f.lift(1);await f.lift(2);await f.shot('trials-paused');
    await f.tap('#resume');
    assert.equal(await page.evaluate(()=>ArcadeApp.paused),false,'resume by tap');
    await f.frames(4);await f.stick(1,40,0);await f.frames(2);await f.cancel();await f.frames(2);
    assert.deepEqual(await f.held(),[],'touchcancel');
    await page.waitForTimeout(1600);
    await f.stick(1,40,0);await f.turn(390,844);
    assert.deepEqual(await f.held(),[],'rotation lets go');
    assert.equal(await page.evaluate(()=>ArcadeApp.paused),true,'rotation pauses');
    await f.lift(1);await f.tap('#resume');await f.frames(4);
    await f.stick(1,0,-40);await f.on(2,'jump');await f.frames(3);
    assert.deepEqual(await f.held(),['ArrowUp','Space']);
    await f.shot('trials-portrait');await f.lift(1);await f.lift(2);
    // Knocked out: the text names the button, and it can be tapped.
    await page.evaluate(()=>{ArcadeApp.world.player.inv=0;ArcadeApp.world.state='lost';ArcadeApp.world.failure='test';});
    await page.waitForFunction(()=>!document.getElementById('curtain').hidden);
    assert.match(await page.evaluate(()=>document.getElementById('message').textContent),/Tap Retry\./);
    await f.shot('trials-lost');
    await page.waitForTimeout(600);await f.tap('#resume');
    await page.waitForFunction(()=>ArcadeApp.world.state==='playing');
    assert.deepEqual(f.errors,[]);await f.close();
  },

  // Local 2P: the buttons play seat 1 while a keyboard plays seat 2.
  async local(){
    const f=await story(2),{page}=f;
    await page.selectOption('#players-select','local');await f.frames(3);
    const note=await page.evaluate(()=>{const n=document.getElementById('coop-note');return n.hidden?'':n.textContent;});
    assert.match(note,/P1 plays with the on-screen buttons\. P2 needs a controller/);
    await f.shot('story-local-note');
    await f.tap('#start');await inStory(f);await safe(f);await f.frames(10);
    assert.equal(await page.evaluate(()=>players?.length),2);
    const at=()=>page.evaluate(()=>players.map(p=>({x:p.x,y:p.y,shield:p.shield,c:p.missileWait})));
    let from=await at();
    await f.stick(1,40,0);await f.on(2,'jump');await f.frames(8);
    let now=await at();
    assert.ok(now[0].x>from[0].x+8&&now[0].y<from[0].y-8,'touch moves and jumps player 1 '+JSON.stringify([from,now]));
    assert.ok(Math.abs(now[1].x-from[1].x)<1&&Math.abs(now[1].y-from[1].y)<1,'and not player 2');
    // Player 2 joins in on the keyboard: the buttons stay, and both play at once.
    await page.keyboard.down('ArrowLeft');await f.frames(8);
    const both=await at();
    assert.ok(both[1].x<now[1].x-8&&both[0].x>now[0].x+8,'both move at once '+JSON.stringify([now,both]));
    const st=await f.state();assert.equal(st.active,true);assert.equal(st.playing,true);
    await page.keyboard.up('ArrowLeft');
    assert.ok((await f.held()).includes('ArrowRight'),'player 2 letting go does not stop player 1');
    await f.lift(2);await f.on(2,'shield');await f.on(3,'c');await f.frames(4);
    now=await at();assert.ok(now[0].shield>0&&now[0].c>0&&!now[1].shield,'specials are player 1\'s '+JSON.stringify(now));
    await f.shot('story-local');
    assert.deepEqual(f.errors,[]);await f.close();
  },

  // A laptop with a touch screen, and a plain desktop: keyboard play is as before.
  async hybrid(){
    const d=await phone('/legacy.html?unlockAll=1&level=2',STORY_READY,{touch:false,width:1280,height:800});
    await d.page.click('#start');await d.page.waitForFunction(()=>mode==='play',null,{timeout:120000});await d.frames(6);
    assert.deepEqual(await d.page.evaluate(()=>[ArcadeTouch.active(),Boolean(document.getElementById('touch-layer')),document.documentElement.dataset.input,getComputedStyle(document.querySelector('.weapons')).display!=='none',controlPrompt('shield','X','LT')]),[false,false,'keyboard',true,'X']);
    assert.equal(await d.page.evaluate(()=>getComputedStyle(document.querySelector('.pb-touch-pause')).display),'none');
    await d.page.evaluate(()=>ArcadeTouch.setMode('on'));await d.frames(4);
    assert.equal((await d.state()).playing,true,'On shows them for a mouse too');
    const {layout}=await d.state();
    await d.page.mouse.move(layout.buttons.shield.x,layout.buttons.shield.y);await d.page.mouse.down();await d.frames(2);
    assert.deepEqual(await d.held(),['KeyX']);await d.page.mouse.up();assert.deepEqual(await d.held(),[]);
    await d.page.evaluate(()=>ArcadeTouch.setMode('off'));await d.frames(4);
    assert.equal((await d.state()).playing,false);
    assert.deepEqual(d.errors,[]);await d.close();
    const f=await startStory(2),{page}=f;
    // A key press hides the buttons; the touch that brings them back presses nothing.
    await f.stick(1,40,0);await page.keyboard.down('ArrowRight');await f.frames(3);
    assert.equal((await f.state()).active,false);
    assert.deepEqual(await page.evaluate(()=>[...keys]),['ArrowRight'],'the keyboard keeps its key');
    assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.weapons')).display!=='none'),true,'the key hints are back');
    await f.lift(1);await page.keyboard.up('ArrowRight');
    assert.deepEqual(await page.evaluate(()=>[...keys]),[]);await f.keys();
    const {buttons}=layout.portrait?layout:(await f.state()).layout;
    await f.down(2,buttons.jump.x,buttons.jump.y);await f.lift(2);await f.frames(4);
    assert.equal((await f.state()).playing,true);assert.deepEqual(await f.keys(),[]);
    await f.on(2,'jump');await f.lift(2);assert.deepEqual(await f.keys(),['+Space','-Space']);
    // Keyboard and touch on the same code: neither release takes the other's away.
    await f.stick(1,40,0);await page.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowRight',key:'ArrowRight'})));
    await f.lift(1);assert.deepEqual(await page.evaluate(()=>[...keys]),['ArrowRight'],'touch leaves the other holder');
    await f.stick(1,40,0);await page.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight',key:'ArrowRight'})));
    assert.deepEqual(await page.evaluate(()=>[...keys]),['ArrowRight'],'and the other way round');
    await f.lift(1);assert.deepEqual(await page.evaluate(()=>[...keys]),[]);
    assert.deepEqual(f.errors,[]);await f.close();
  },

  // Pictures of both pages on every supported screen.
  async shots(){
    assert.ok(shots,'set TOUCH_SHOTS=<folder>');
    const s=await startStory(2),t=await startTrials('stage=01-marina&phase=1');
    for(const [w,h] of [[844,390],[932,430],[667,375],[740,360],[390,844]])for(const [f,name] of [[s,'story'],[t,'trials']]){
      await f.turn(w,h);
      if(name==='story'){if(await f.page.evaluate(()=>mode)==='paused')await f.tap('#start');}
      else if(await f.page.evaluate(()=>ArcadeApp.paused))await f.tap('#resume');
      await f.frames(4);await f.stick(1,30,0);await f.on(2,'jump');await f.frames(3);
      await f.shot(name+'-'+w+'x'+h);
      await f.lift(1);await f.lift(2);
    }
    await s.close();await t.close();
  }
};

let failed=false;
try{
  for(const name of args.length?args:Object.keys(parts).filter(p=>p!=='shots'||shots)){
    if(!parts[name])throw Error('unknown part '+name+'; parts: '+Object.keys(parts).join(', '));
    const from=Date.now();
    try{await parts[name]();console.log('PASS '+name+' ('+Math.round((Date.now()-from)/1000)+'s)');}
    catch(e){failed=true;console.log('FAIL '+name+'\n'+e.stack);}
  }
  if(Object.keys(results).length)console.log(JSON.stringify(results));
}finally{await browser.close();server.close();}
process.exitCode=failed?1:0;
