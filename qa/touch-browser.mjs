#!/usr/bin/env node
// Touch controls (touch.js) in real Chromium as a phone (isMobile, hasTouch), with real multi-touch
// from the DevTools protocol: several fingers down at once, moved and lifted one by one. No
// synthetic DOM events. Both pages, on their own local server (port 0).
//   node qa/touch-browser.mjs [root] [part ...]     no part: all of them, one after another
// Parts: fight, flight, safety, rotate, menus, trials, retry, trials-safety, local, online, desktop,
// hybrid, notch, shots. They are independent, so they can run at the same time.
// TOUCH_SHOTS=<folder> saves pictures (part "shots" needs it).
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
  // Chromium may answer before the page has run its handlers, so give it a frame to do that.
  const send=async(type,touchPoints)=>{await cdp.send('Input.dispatchTouchEvent',{type,touchPoints});await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>setTimeout(ok))));};
  const f={
    page,errors,cdp,
    frames:(n=4)=>page.evaluate(n=>new Promise(ok=>{let i=0;const g=()=>++i>=n?ok():requestAnimationFrame(g);requestAnimationFrame(g);}),n),
    down:async(id,x,y)=>{points.set(id,{x,y});await send('touchStart',list());},
    move:async(id,x,y)=>{points.set(id,{x,y});await send('touchMove',list());},
    // A touchEnd names the finger that lifts; the others stay down.
    lift:async id=>{const p=points.get(id);points.delete(id);await send('touchEnd',[{id,x:p.x,y:p.y}]);},
    cancel:async()=>{points.clear();await send('touchCancel',[]);},
    state:()=>page.evaluate(()=>window.ArcadeTouch.state()),
    held:async()=>(await f.state()).held,
    async on(id,control,at){const b=at||(await f.state()).layout.buttons[control];await f.down(id,b.x,b.y);},
    async stick(id,dx,dy){const {layout:{stick:{rest}}}=await f.state();if(!points.has(id))await f.down(id,rest.x,rest.y);await f.move(id,rest.x+dx,rest.y+dy);},
    keys:()=>page.evaluate(()=>window.__keys.splice(0)),
    /** Down and up at once, usually within one frame. */
    async flick(control,id=2){const b=(await f.state()).layout.buttons[control];await Promise.all([f.down(id,b.x,b.y),f.lift(id)]);},
    /** Starts a record of the least and most of the pilot's numbers. saw() waits until it shows
     *  something, so a slow machine only makes a check slower. */
    watch:()=>page.evaluate(()=>{
      const pilot=()=>window.ArcadeApp?ArcadeApp.world.player:player,fresh=!window.__seen;window.__seen=null;
      const add=()=>{const p=pilot(),s=window.__seen||(window.__seen={});for(const k of ['x','y','dashWait','shield','missileWait','bombWait','beamWait'])if(k in p)s[k]=s[k]?[Math.min(s[k][0],p[k]),Math.max(s[k][1],p[k])]:[p[k],p[k]];};
      add();if(fresh){const loop=()=>{add();requestAnimationFrame(loop);};loop();}
    }),
    saw:async(test,what,arg={})=>{
      try{await page.waitForFunction(([src,arg])=>(0,eval)('('+src+')')({...arg,s:window.__seen}),[String(test),arg],{timeout:30000});}
      catch{assert.fail(what+': '+JSON.stringify(await page.evaluate(()=>window.__seen)));}
    },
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
const LONG={timeout:120000};
// These checks are about input, so the pilot cannot be hurt while they run.
const safe=f=>f.page.evaluate(()=>{if(window.ArcadeApp)ArcadeApp.world.player.inv=1e7;else(players||[player]).forEach(p=>{p.inv=1e7;});});
const inStory=async f=>{await f.page.waitForFunction(()=>mode==='play'&&ArcadeTouch.state().playing,null,LONG);await safe(f);await f.frames(20);await f.keys();return f;};
async function startStory(level,o){const f=await story(level,o);await f.tap('#start');return inStory(f);}
async function startTrials(query,o){
  const f=await trials(query,o);
  await f.page.evaluate(()=>{if(ArcadeApp.world?.state!=='playing')document.getElementById('start').click();});
  await f.page.waitForFunction(()=>ArcadeApp.world?.state==='playing'&&ArcadeTouch.state().playing,null,LONG);
  await safe(f);await f.frames(20);await f.keys();return f;
}
const results={};
const eq=assert.deepEqual;

const parts={
  // Story mode on foot: everything two thumbs do together, and what the game made of it.
  async fight(){
    const f=await startStory(2),{page}=f;
    eq(await page.evaluate(()=>document.documentElement.dataset.input),'touch');
    // Move and jump at once: the pilot goes right and up while both are held.
    await f.watch();
    const from=await page.evaluate(()=>({x:player.x,y:player.y}));
    await f.stick(1,40,0);await f.on(2,'jump');
    eq(await f.held(),['ArrowRight','Space']);
    await f.saw(({s,from})=>s.x[1]>from.x+10&&s.y[0]<from.y-10,'moves and jumps',{from});
    // Lifting the jump thumb leaves the run.
    await f.lift(2);eq(await f.held(),['ArrowRight']);
    await f.lift(1);eq(await f.held(),[]);
    eq(await f.keys(),['+ArrowRight','+Space','-Space','-ArrowRight']);
    // A held jump goes higher than a tapped one, and a second tap in the air is the air jump.
    const land=()=>page.waitForFunction(()=>player.grounded&&!player.dashWait&&!player.crouch,null,LONG);
    const top=async press=>{await land();await f.watch();const y=await page.evaluate(()=>player.y);await press();await page.waitForFunction(()=>!player.grounded||window.__seen.y[0]<player.y-5,null,LONG);await land();return y-await page.evaluate(()=>window.__seen.y[0]);};
    const tapped=await top(()=>f.flick('jump')),held=await top(async()=>{await f.on(2,'jump');await page.waitForFunction(()=>!player.grounded&&player.vy>=0,null,LONG);await f.lift(2);});
    const twice=await top(async()=>{await f.on(2,'jump');await page.waitForFunction(()=>!player.grounded&&player.vy>=0,null,LONG);await f.lift(2);await f.on(2,'jump');await page.waitForFunction(()=>player.vy<0,null,LONG);await page.waitForFunction(()=>player.vy>=0,null,LONG);await f.lift(2);});
    results.jumps={tapped,held,twice};
    assert.ok(tapped>10&&held>tapped*1.2&&twice>held*1.2,'jump heights '+JSON.stringify(results.jumps));
    // Dash while running, one thumb each.
    await land();await f.watch();await f.stick(1,-40,0);await f.on(2,'dash');
    await f.saw(({s})=>s.dashWait[1]>0,'dash while moving');eq(await f.held(),['ArrowLeft','ShiftLeft']);
    await f.lift(2);await f.lift(1);
    // Crouch and shield together.
    await land();await f.watch();await f.stick(1,0,40);
    await page.waitForFunction(()=>player.crouch,null,LONG);
    await f.on(2,'shield');
    await f.saw(({s})=>s.shield[1]>0,'shield while crouching');eq(await f.held(),['ArrowDown','KeyX']);
    assert.ok(await page.evaluate(()=>player.crouch),'still crouched');
    await f.shot('story-crouch-shield');
    await f.lift(1);await f.lift(2);
    // Hold the jump with one finger and press both specials with others.
    await page.waitForFunction(()=>!densityShots.length&&!phaseShift,null,LONG);
    await f.watch();await f.on(2,'jump');await f.on(3,'c');await f.on(4,'v');
    await f.saw(({s})=>s.missileWait[1]>0&&s.bombWait[1]>0,'both specials with the jump held');
    assert.ok((await f.held()).includes('Space'),'the jump is still held');
    const st=(await f.state()).status;eq([st.c.label,st.v.label],['MISSILE','BOMB']);
    await f.shot('story-specials');
    // Rolling the jump thumb onto Dash keeps the jump and dashes.
    await f.lift(3);await f.lift(4);await f.lift(2);await land();
    const b=(await f.state()).layout.buttons;
    await f.on(2,'jump');await f.move(2,b.dash.x,b.dash.y);
    eq(await f.held(),['ShiftLeft','Space']);await f.lift(2);eq(await f.held(),[]);
    // A tap shorter than a frame: down and up before the next frame still jumps.
    await land();await f.keys();await f.watch();await f.flick('jump');
    await page.waitForFunction(()=>!player.grounded,null,LONG);
    eq(await f.keys(),['+Space','-Space']);
    // The hint bar steps aside and the cue text names buttons.
    eq(await page.evaluate(()=>getComputedStyle(document.querySelector('.weapons')).display),'none');
    eq(await page.evaluate(()=>controlPrompt('shield','X','X / LT')+' '+controlPrompt('dash','Shift','B')+' '+crouchPrompt()),'SHIELD DASH STICK ↓');
    eq(f.errors,[]);await f.close();
  },

  // In flight (the speedboat): eight directions, dive with the shield. Then what the buttons say in
  // the jet, the rooftop chase (no specials there) and the code climb.
  async flight(){
    const f=await startStory(1),{page}=f;
    await f.watch();const from=await page.evaluate(()=>({x:player.x,y:player.y}));
    await f.stick(1,28,-28);eq(await f.held(),['ArrowRight','ArrowUp']);
    await f.saw(({s,from})=>s.x[1]>from.x&&s.y[0]<from.y,'flies up and right',{from});
    await f.watch();await f.stick(1,0,40);await f.on(2,'shield');
    eq(await f.held(),['ArrowDown','KeyX']);
    await f.saw(({s})=>s.shield[1]>0,'dive and shield');
    const label=async()=>{const s=(await f.state()).status;return [s.c.label,s.v.label];};
    eq(await label(),['TORPEDO','MINE']);
    await f.shot('story-boat');eq(f.errors,[]);await f.close();
    const says=s=>[s.c,s.v].map(b=>b.state==='hidden'?'hidden':b.label);
    // The chase scrolls by itself and a pilot nobody steers soon falls, so it is read as it starts.
    const r=await story(11);
    await r.page.evaluate(()=>{const t=()=>{const s=ArcadeTouch.state();if(s.playing&&s.status.c)window.__chase=s.status;else requestAnimationFrame(t);};t();});
    await r.tap('#start');await r.page.waitForFunction(()=>window.__chase,null,LONG);
    eq(says(await r.page.evaluate(()=>window.__chase)),['hidden','hidden'],'no specials in the chase');
    await r.shot('story-chase');eq(r.errors,[]);await r.close();
    for(const [level,c,v] of [[7,'MISSILE','CHARGE'],[12,'MISSILE','BOMB']]){
      const g=await startStory(level);eq(says((await g.state()).status),[c,v],'level '+level);
      await g.watch();await g.stick(1,-40,0);await g.on(2,'jump');eq(await g.held(),['ArrowLeft','Space']);
      await g.saw(({s})=>s.y[0]<s.y[1]||s.x[0]<s.x[1],'level '+level+' moves');
      await g.shot('story-level-'+level);eq(g.errors,[]);await g.close();
    }
  },

  // Letting go: pause, resume, blur, cancel, hidden page and fingers held across screens.
  async safety(){
    const f=await startStory(2),{page}=f;
    const clean=async why=>eq([await f.held(),await page.evaluate(()=>[...keys])],[[],[]],why);
    const resume=async()=>{if(await page.evaluate(()=>mode)==='paused')await f.tap('#start');await page.waitForFunction(()=>mode==='play'&&ArcadeTouch.state().playing,null,LONG);};
    // Pause with a third finger while the stick and the jump are held.
    await f.stick(1,40,0);await f.on(2,'jump');
    await f.tap('.pb-touch-pause',3);
    eq(await page.evaluate(()=>mode),'paused','pause works with fingers down');
    await clean('pause lets go');
    await f.move(1,300,300);await f.frames(3);await clean('held fingers do nothing in the menu');
    await f.shot('story-paused');
    // Resume with a third finger while the first two are still down: they stay dead until they lift.
    await page.waitForTimeout(600);await f.tap('#start',4);await resume();await f.move(1,340,300);await f.frames(3);
    await clean('resuming holds nothing');
    await f.lift(1);await f.lift(2);
    await f.stick(1,-40,0);eq(await f.held(),['ArrowLeft'],'a new touch works');
    // Window blur.
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await f.frames(2);
    await clean('blur lets go');await f.lift(1);await resume();
    // The system takes the touches away.
    await f.stick(1,40,0);await f.on(2,'shield');eq(await f.held(),['ArrowRight','KeyX']);
    await f.cancel();await clean('touchcancel lets go');
    // The page is hidden: let go and pause.
    await f.stick(1,40,0);
    await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;});
    await f.frames(2);await clean('a hidden page lets go');eq(await page.evaluate(()=>mode),'paused');
    await f.lift(1);await resume();
    // A plain resize (the browser's bars) lets go but does not pause.
    await f.stick(1,40,0);await f.turn(844,360);await clean('resize lets go');eq(await page.evaluate(()=>mode),'play');
    await f.lift(1);await f.turn(844,390);
    // Knocked out while tapping: the thumb still on Jump does not press Retry.
    await f.on(2,'jump');
    await page.evaluate(()=>{setOverlay('lost','Knocked out','','test','Retry');});
    await page.waitForFunction(()=>!ArcadeTouch.state().playing,null,LONG);await clean('a result screen lets go');await f.lift(2);
    await page.waitForTimeout(700);await f.tap('#start');
    await page.waitForFunction(()=>mode==='play',null,LONG);
    await f.frames(4);await clean('retry starts clean');
    // Nothing scrolls, zooms or opens a menu during play.
    eq(await page.evaluate(()=>getComputedStyle(document.documentElement).touchAction),'none');
    assert.ok(await page.evaluate(()=>{const e=new Event('contextmenu',{cancelable:true,bubbles:true});document.querySelector('canvas').dispatchEvent(e);return e.defaultPrevented;}));
    eq(f.errors,[]);await f.close();
  },

  // Turning the phone with fingers down, both ways round, on both pages: nothing stays held, the
  // fight pauses, the same fingers stay dead, and the other layout plays.
  async rotate(){
    for(const [open,paused,resume] of [[()=>startStory(2),()=>mode==='paused','#start'],[()=>startTrials('stage=01-marina&phase=1'),()=>ArcadeApp.paused,'#resume']]){
      const f=await open(),{page}=f,name=resume==='#start'?'story':'trials';
      for(const [w,h] of [[390,844],[844,390]]){
        await page.waitForTimeout(1700); // a turn right after a start is the page's own (full screen) and does not pause
        await f.stick(1,28,28);await f.on(2,'jump');await f.on(3,'dash');assert.ok((await f.held()).length>=2);
        await f.keys();await f.turn(w,h);
        await page.waitForFunction(paused,null,LONG);
        eq(await f.held(),[],name+' rotation lets go');
        const sent=await f.keys();for(const code of ['ArrowRight','Space','ShiftLeft'])assert.ok(sent.includes('-'+code),name+' released '+code+': '+sent);
        if(name==='story')eq(await page.evaluate(()=>[...keys]),[]);
        await f.move(1,w/2,h/2);await f.frames(3);eq(await f.held(),[],'the old fingers stay dead');
        await f.shot(name+'-'+(h>w?'portrait':'landscape')+'-paused');
        await f.lift(1);await f.lift(2);await f.lift(3);
        await f.tap(resume);await page.waitForFunction(()=>ArcadeTouch.state().playing,null,LONG);
        await f.stick(1,40,0);await f.on(2,'jump');eq(await f.held(),['ArrowRight','Space'],name+' plays after the turn');
        await f.shot(name+'-'+(h>w?'portrait':'landscape'));
        await f.lift(1);await f.lift(2);
      }
      eq(f.errors,[]);await f.close();
    }
  },

  // Every menu by tap in story mode: coach card, pause, settings, help, controls, leave run.
  async menus(){
    const f=await story(2,{coach:true}),{page}=f;
    await f.shot('story-title');
    const view=()=>page.evaluate(()=>document.querySelector('.overlay').dataset.barView||'');
    const bar=async()=>page.evaluate(()=>[...document.querySelectorAll('.overlay button,.menu-panel button')].filter(b=>b.getClientRects().length).map(b=>b.id||b.dataset.action||b.dataset.menu||b.dataset.section||b.textContent.trim()));
    results.title=await bar();
    // First run: the coach card, then the fight.
    await f.tap('#start');await page.waitForFunction(()=>mode==='coach',null,LONG);
    const coach=await page.evaluate(()=>document.getElementById('description').textContent);
    assert.match(coach,/drag anywhere on the left side/);assert.match(coach,/Crouch: drag down/);assert.doesNotMatch(coach,/Shift|WASD|\(X\)/);
    await f.shot('story-coach');
    await f.tap('#start');await inStory(f);
    // The first run's story card has a Skip button over the picture.
    const card=await page.evaluate(()=>{const b=document.querySelector('#story-card button');return Boolean(b&&b.getClientRects().length);});
    results.storyCard=card;
    if(card){await f.shot('story-card');await f.tap('#story-card button');}
    await f.tap('.pb-touch-pause');eq(await page.evaluate(()=>mode),'paused');
    results.pause=await bar();
    for(const label of ['Settings','How to play']){
      const sel='.pixel-bar button:has-text("'+label+'")',n=await page.locator(sel).count();
      if(!n)continue;
      const id=await page.locator(sel).first().evaluate(b=>{b.dataset.qa=b.textContent.trim();return b.dataset.qa;});
      await f.tap('[data-qa="'+id+'"]');results[label]=[await view(),await bar()];await f.shot('story-'+label.toLowerCase().replaceAll(' ','-'));
      if(label==='Settings'){
        const tab=page.locator('.pb-tabs button:has-text("Controls")').first();await tab.evaluate(b=>{b.dataset.qa='tab';});await f.tap('[data-qa=tab]');
        eq(await page.evaluate(()=>document.querySelectorAll('.touch-setting button').length),8,'the touch settings are under Controls');
        await f.tap('.touch-setting:nth-child(2) button:nth-of-type(3)');eq((await f.state()).size,'L');
        await f.tap('.touch-setting:nth-child(3) button:nth-of-type(2)');eq((await f.state()).side,'right');
        eq(await page.evaluate(()=>document.querySelector('.touch-setting:nth-child(3) button:nth-of-type(2)').getAttribute('aria-pressed')),'true');
        await f.shot('story-settings-controls');
      }
      if(label==='How to play')assert.match(await page.evaluate(()=>document.getElementById('pb-help').textContent),/Drag anywhere on the right side/);
      const back=page.locator('.pixel-bar button:has-text("Back"):visible').first();await back.evaluate(b=>{b.dataset.qa='back';});await f.tap('[data-qa=back]');
    }
    // Controller settings opens and closes; End run asks first, and both answers can be tapped.
    const press=async text=>{const el=page.locator('button:visible',{hasText:text}).first();await el.waitFor(LONG);await el.evaluate(b=>{document.querySelectorAll('[data-qa]').forEach(e=>delete e.dataset.qa);b.dataset.qa='press';});await f.tap('[data-qa=press]');};
    await press(/^Controls$/);await page.waitForFunction(()=>ArcadeMenus.activePanel(),null,LONG);await f.shot('story-controller-settings');
    await press(/^Back$/);await page.waitForFunction(()=>!ArcadeMenus.activePanel(),null,LONG);
    await press(/^End run/);results.endRun=await bar();await f.shot('story-end-run');
    await f.tap('#menu-confirm-no');eq(await page.evaluate(()=>mode),'paused','the run is kept');
    await f.tap('#start');await page.waitForFunction(()=>ArcadeTouch.state().playing,null,LONG);
    // Mirrored and large, and kept: the stick is on the right.
    const l=(await f.state()).layout;assert.ok(l.stick.rest.x>500&&l.buttons.jump.x<200);
    eq(await page.evaluate(()=>JSON.parse(localStorage.getItem('sproto-arcade-touch-v1'))),{mode:'auto',size:'L',side:'right'});
    await f.stick(1,40,0);await f.on(2,'jump');eq(await f.held(),['ArrowRight','Space']);
    await f.shot('story-mirror-large');await f.lift(1);await f.lift(2);
    await f.tap('.pb-touch-pause');await press(/^End run/);await f.tap('#menu-confirm-yes');
    await page.waitForFunction(()=>mode==='title',null,LONG);
    eq(f.errors,[]);await f.close();
  },

  // Machine Trials: the same hands, plus the pickup power, the swap and the held retry.
  async trials(){
    const f=await startTrials('stage=01-marina&phase=1'),{page}=f;
    const w=(fn,arg)=>page.evaluate(fn,arg);
    await f.watch();const from=await w(()=>({x:ArcadeApp.world.player.x,y:ArcadeApp.world.player.y}));
    await f.stick(1,40,0);await f.on(2,'jump');eq(await f.held(),['ArrowRight','Space']);
    await f.saw(({s,from})=>s.x[1]>from.x+5,'moves with the jump held',{from});
    await f.lift(2);await f.watch();await f.on(2,'dash');
    await f.saw(({s})=>s.dashWait[1]>0,'dash while moving');
    await f.lift(2);await f.watch();await f.stick(1,0,40);await f.on(2,'shield');
    await f.saw(({s})=>s.shield[1]>0,'dive and shield');
    await f.lift(2);await f.lift(1);
    const free=()=>page.waitForFunction(()=>ArcadeApp.world.state==='playing'&&!ArcadeApp.world.densityBarrage,null,LONG);
    await free();await f.watch();await f.on(2,'c');await f.on(3,'v');
    await f.saw(({s})=>s.beamWait[1]>0&&s.bombWait[1]>0,'both specials');
    await f.shot('trials-specials');await f.lift(2);await f.lift(3);
    // Nothing in the slot: no power button and no swap.
    let st=(await f.state()).status;eq([st.power.state,st.replace.state],['hidden','hidden']);
    // Load the slot and put another pickup on the pilot: both light up and do their work.
    await free();await f.keys();
    await w(()=>{const w=ArcadeApp.world;w.weapons.slot={weapon:'prism-rail',charges:2};window.__other=w.weapons.eligible.find(k=>k!=='prism-rail');let n=0;window.__drop=()=>{const p=w.player;w.pickups=[{id:'qa'+n++,weapon:window.__other,charges:1,x:p.x,y:p.y-20}];};window.__drop();});
    await page.waitForFunction(()=>ArcadeTouch.state().status.replace?.state==='call',null,LONG);
    st=(await f.state()).status;eq(st.power.label,'PRISM 2');
    await f.shot('trials-power');
    await f.on(2,'power');await page.waitForFunction(()=>ArcadeApp.world.weapons.slot?.charges===1,null,LONG);await f.lift(2);
    await w(()=>window.__drop());await f.on(2,'replace');
    await page.waitForFunction(()=>ArcadeApp.world.weapons.slot?.weapon===window.__other,null,LONG);await f.lift(2);
    const sent=await f.keys();assert.ok(sent.includes('+KeyF')&&sent.includes('+KeyE'),String(sent));
    eq(f.errors,[]);await f.close();
  },

  // Instant retry: a tap and a finger that slides off do nothing; a hold restarts once.
  async retry(){
    const f=await startTrials('stage=01-marina&phase=1'),{page}=f;
    const tick=()=>page.evaluate(()=>ArcadeApp.world.tick),kept=async why=>{assert.ok(await tick()>=before,why);eq((await f.keys()).filter(k=>/KeyR/.test(k)),[],why);};
    await page.waitForFunction(()=>ArcadeApp.world.tick>60,null,LONG);
    let before=await tick();const spot=(await f.state()).layout.buttons.retry;
    await f.flick('retry');await page.waitForTimeout(600);await kept('a tap does not restart');
    // Down and off in one go, so a slow machine cannot turn the slide into a hold.
    const far={x:spot.x-spot.r-60,y:spot.y+30};
    await Promise.all([f.on(2,'retry',spot),f.move(2,far.x,far.y)]);await page.waitForTimeout(700);await kept('sliding off cancels the hold');
    await f.move(2,spot.x,spot.y);await page.waitForTimeout(700);await kept('and sliding back does not start it again');
    await f.lift(2);
    await f.stick(1,40,0);before=await tick();await f.on(2,'retry');await f.shot('trials-retry-hold');
    await page.waitForFunction(b=>ArcadeApp.world.tick<b,before,LONG);
    eq((await f.keys()).filter(k=>/KeyR/.test(k)),['+KeyR','-KeyR'],'once');
    // The stick was held through the restart and still moves the pilot.
    await safe(f);await f.watch();const x=await page.evaluate(()=>ArcadeApp.world.player.x);
    await f.saw(({s,x})=>s.x[1]>x+5,'the held stick carries on',{x});
    await f.lift(1);await f.lift(2);
    eq(f.errors,[]);await f.close();
  },

  async 'trials-safety'(){
    const f=await startTrials('stage=01-marina&phase=1'),{page}=f;
    await f.stick(1,40,0);await f.on(2,'jump');
    await f.tap('.pb-touch-pause',3);
    eq(await page.evaluate(()=>ArcadeApp.paused),true,'pause with fingers down');eq(await f.held(),[]);
    await f.lift(1);await f.lift(2);await f.shot('trials-paused');
    await f.tap('#resume');await page.waitForFunction(()=>!ArcadeApp.paused&&ArcadeTouch.state().playing,null,LONG);
    await f.stick(1,40,0);await f.cancel();eq(await f.held(),[],'touchcancel');
    await f.stick(1,40,0);await page.evaluate(()=>window.dispatchEvent(new Event('blur')));eq(await f.held(),[],'blur');await f.lift(1);
    eq(await page.evaluate(()=>ArcadeApp.paused),true);await f.tap('#resume');await page.waitForFunction(()=>ArcadeTouch.state().playing,null,LONG);
    // Knocked out: the text names the button, and it can be tapped.
    await page.evaluate(()=>{ArcadeApp.world.state='lost';ArcadeApp.world.failure='test';});
    await page.waitForFunction(()=>!document.getElementById('curtain').hidden,null,LONG);
    assert.match(await page.evaluate(()=>document.getElementById('message').textContent),/Tap Retry\./);
    await f.shot('trials-lost');
    await page.waitForTimeout(700);await f.tap('#resume');
    await page.waitForFunction(()=>ArcadeApp.world.state==='playing',null,LONG);
    eq(f.errors,[]);await f.close();
    const t=await trials('menu=trials');await t.shot('trials-menu');
    results.trialsMenu=await t.page.evaluate(()=>[...document.querySelectorAll('button,select,summary')].filter(b=>b.getClientRects().length).map(b=>b.id||b.dataset.action||b.dataset.menu||b.textContent.trim().slice(0,24)));
    eq(t.errors,[]);await t.close();
  },

  // Local 2P: the buttons play seat 1 while a keyboard plays seat 2.
  async local(){
    const f=await story(2),{page}=f;
    await page.evaluate(()=>{const s=document.getElementById('players-select');s.value='local';s.dispatchEvent(new Event('change',{bubbles:true}));});
    const note=await page.evaluate(()=>{const n=document.getElementById('coop-note');return n.hidden?'':n.textContent;});
    assert.match(note,/P1 plays with the on-screen buttons\. P2 needs a controller/);
    await f.shot('story-local-note');
    await page.evaluate(()=>document.getElementById('start').click());await inStory(f);
    eq(await page.evaluate(()=>players?.length),2);
    const at=()=>page.evaluate(()=>players.map(p=>({x:p.x,y:p.y})));
    // Per seat, the farthest the pilots went and what they used.
    await page.evaluate(()=>{const reset=()=>players.map(p=>({right:p.x,left:p.x,top:p.y,shield:0,c:0}));window.__seats=reset();window.__reset=()=>{window.__seats=reset();};const t=()=>{players?.forEach((p,i)=>{const s=window.__seats[i];s.right=Math.max(s.right,p.x);s.left=Math.min(s.left,p.x);s.top=Math.min(s.top,p.y);s.shield=Math.max(s.shield,p.shield);s.c=Math.max(s.c,p.missileWait);});requestAnimationFrame(t);};t();});
    const from=await at(),seats=(fn,arg)=>page.waitForFunction(fn,arg,LONG);
    await f.stick(1,40,0);await f.on(2,'jump');
    await seats(from=>window.__seats[0].right>from[0].x+8&&window.__seats[0].top<from[0].y-8,from);
    let now=await at();assert.ok(Math.abs(now[1].x-from[1].x)<1&&Math.abs(now[1].y-from[1].y)<1,'player 2 stays '+JSON.stringify([from,now]));
    // Player 2 joins in on the keyboard: the buttons stay, and both play at once.
    await f.lift(1);await f.stick(1,-40,0);now=await at();await page.evaluate(()=>window.__reset());
    await page.keyboard.down('ArrowRight');
    await seats(now=>window.__seats[1].right>now[1].x+8,now);
    const st=await f.state();eq([st.active,st.playing,st.prompts],[true,true,true]);
    await page.keyboard.up('ArrowRight');
    assert.ok((await f.held()).includes('ArrowLeft'),'player 2 letting go does not stop player 1');
    await page.waitForFunction(()=>!densityShots.length&&!phaseShift,null,LONG);
    await page.evaluate(()=>window.__reset());await f.lift(2);await f.on(2,'shield');await f.on(3,'c');
    await seats(()=>window.__seats[0].shield>0&&window.__seats[0].c>0);
    eq(await page.evaluate(()=>[window.__seats[1].shield,window.__seats[1].c]),[0,0],'specials are player 1\'s');
    await f.shot('story-local');
    eq(f.errors,[]);await f.close();
    // Player 2 starts the run on a controller: player 1's buttons come up by themselves, and the
    // first touch already plays.
    const g=await story(2,{init:()=>{window.__pad=[];navigator.getGamepads=()=>[{index:0,id:'QA pad',mapping:'standard',connected:true,axes:[0,0,0,0],buttons:Array.from({length:17},(_,i)=>({pressed:window.__pad.includes(i),value:Number(window.__pad.includes(i))}))},null,null,null];}});
    await g.page.evaluate(()=>{const s=document.getElementById('players-select');s.value='local';s.dispatchEvent(new Event('change',{bubbles:true}));});
    await g.frames(4);await g.page.evaluate(()=>{window.__pad=[9];});
    await g.page.waitForFunction(()=>mode==='play',null,LONG);await g.page.evaluate(()=>{window.__pad=[];});
    await g.page.waitForFunction(()=>ArcadeTouch.state().playing,null,LONG);
    eq(await g.page.evaluate(()=>[document.documentElement.dataset.input,players.length,document.getElementById('touch-layer').getClientRects().length]),['gamepad',2,1]);
    await safe(g);const x=await g.page.evaluate(()=>players.map(p=>p.x));
    await g.stick(1,40,0);await g.page.waitForFunction(x=>players[0].x>x+8,x[0],LONG);
    eq(g.errors,[]);await g.close();
  },

  // Online 2P with a stand-in for coop-net.js's session: seat 2 here, the partner always ready.
  async online(){
    const f=await story(2),{page}=f;
    await page.evaluate(()=>{
      const mine=[],none={left:false,right:false,up:false,down:false,jump:false,jumpHeld:false,dash:false,shield:false,missile:false,bomb:false};
      window.__mine=mine;const frames=new Map();
      const net={state:{waiting:0},ready:()=>true,sendResult(){},close(){},afterTick(){},
        sample(tick,frame){const f=frames.get(tick)||{...none};for(const k in frame)f[k]=f[k]||frame[k];frames.set(tick,f);},
        take(tick){const f=frames.get(tick)||none;frames.delete(tick);mine.push(f);return [none,f];}};
      return ArcadeStoryCoop.startOnlineCoop({levelIndex:Number(document.getElementById('level-select').value),pilots:[selectedSproto.id,selectedSproto.id],seed:7,seat:1,net}).then(run=>run.go());
    });
    await inStory(f);
    eq(await page.evaluate(()=>[coopConfig.kind,players.length]),['online',2]);
    // No pause in a lockstep match: the button is away and leaves no gap in the HUD.
    eq(await page.evaluate(()=>getComputedStyle(document.querySelector('.pb-touch-pause')).display),'none','no pause button online');
    eq(await page.evaluate(()=>[ArcadeTouch.hudInset(),document.documentElement.style.getPropertyValue('--touch-hud-inset')]),[0,'0px']);
    const got=key=>page.waitForFunction(key=>window.__mine.some(f=>f[key]),key,LONG);
    await page.evaluate(()=>{window.__mine.length=0;});
    const from=await page.evaluate(()=>players.map(p=>p.x));
    await f.stick(1,40,0);await f.on(2,'jump');await got('right');await got('jump');await got('jumpHeld');await f.lift(2);
    for(const [control,key] of [['dash','dash'],['shield','shield'],['c','missile'],['v','bomb']]){await f.flick(control,2);await got(key);}
    await page.waitForFunction(x=>players[1].x>x+8,from[1],LONG);
    assert.ok(Math.abs(await page.evaluate(()=>players[0].x)-from[0])<1,'the partner does not move');
    await f.lift(1);await f.stick(1,0,40);await got('down');
    // The buttons show this seat's own cooldowns.
    await page.waitForFunction(()=>players[1].shieldWait>0&&ArcadeTouch.state().status.shield.state!=='ready',null,LONG);
    // A turned phone lets go; the match goes on.
    await page.waitForTimeout(1700);await f.turn(390,844);eq(await f.held(),[]);eq(await page.evaluate(()=>mode),'play','online never pauses');
    await f.lift(1);await f.shot('story-online-portrait');
    eq(f.errors,[]);await f.close();
  },

  // A plain desktop, the setting On with a keyboard and a mouse, and Off.
  async desktop(){
    const f=await phone('/legacy.html?unlockAll=1&level=2',STORY_READY,{touch:false,width:1280,height:800}),{page}=f;
    await page.click('#start');await page.waitForFunction(()=>mode==='play',null,LONG);await safe(f);await f.frames(6);
    const shown=()=>page.evaluate(()=>[ArcadeTouch.active(),Boolean(document.getElementById('touch-layer')?.getClientRects().length),getComputedStyle(document.querySelector('.pb-touch-pause')).display!=='none',getComputedStyle(document.querySelector('.weapons')).display!=='none',controlPrompt('shield','X','LT')]);
    eq(await shown(),[false,false,false,true,'X'],'Auto on a desktop is the game as it was');
    // On: the buttons are there for a mouse; the text still names keys, since keys were used last.
    await page.evaluate(()=>ArcadeTouch.setMode('on'));await page.waitForFunction(()=>ArcadeTouch.state().playing,null,LONG);
    eq(await shown(),[true,true,true,false,'X']);
    await page.keyboard.press('ArrowLeft');await f.frames(3);eq(await shown(),[true,true,true,false,'X'],'a key press does not hide them');
    const {layout}=await f.state(),{shield}=layout.buttons,held=()=>page.evaluate(()=>[...keys]);
    await page.mouse.move(shield.x,shield.y);await page.mouse.down();eq(await f.held(),['KeyX']);await page.mouse.up();eq(await f.held(),[]);
    // The mouse on the stick and a key for the same direction: neither lets go for the other.
    const {rest}=layout.stick;
    await page.mouse.move(rest.x,rest.y);await page.mouse.down();await page.mouse.move(rest.x+40,rest.y);eq(await held(),['ArrowRight']);
    await page.keyboard.down('ArrowRight');await page.keyboard.up('ArrowRight');eq(await held(),['ArrowRight'],'the mouse still holds it');
    await page.keyboard.down('ArrowRight');await page.mouse.up();eq(await held(),['ArrowRight'],'the key still holds it');
    await page.keyboard.up('ArrowRight');eq(await held(),[]);
    await f.shot('desktop-on');
    // Pause with the mouse: once, not paused and resumed by one click.
    await page.mouse.click(layout.pause.x,layout.pause.y,{delay:120});await f.frames(4);eq(await page.evaluate(()=>mode),'paused');
    // A key already down as play begins: the mouse on the stick does not let go of it either.
    await page.keyboard.down('ArrowRight');
    await page.click('#start');await page.waitForFunction(()=>ArcadeTouch.state().playing,null,LONG);
    await page.mouse.move(rest.x,rest.y);await page.mouse.down();await page.mouse.move(rest.x+40,rest.y);await page.mouse.up();
    eq(await held(),['ArrowRight'],'the key from the menu still holds it');
    await page.keyboard.up('ArrowRight');eq(await held(),[]);
    await page.evaluate(()=>ArcadeTouch.setMode('off'));await page.waitForFunction(()=>!ArcadeTouch.state().playing,null,LONG);
    eq(await shown(),[false,false,false,true,'X']);
    eq(f.errors,[]);await f.close();
  },

  // A touch laptop in Auto: a key or a mouse press hides the buttons, the next touch brings them back.
  async hybrid(){
    const f=await startStory(2),{page}=f,held=()=>page.evaluate(()=>[...keys]);
    const playing=on=>page.waitForFunction(on=>ArcadeTouch.state().playing===on,on,LONG);
    const {buttons,pause}=(await f.state()).layout;
    await f.stick(1,40,0);await page.keyboard.down('ArrowRight');await playing(false);
    eq(await held(),['ArrowRight'],'the keyboard keeps its key');
    assert.ok(await page.evaluate(()=>getComputedStyle(document.querySelector('.weapons')).display!=='none'),'the key hints are back');
    await f.lift(1);await page.keyboard.up('ArrowRight');eq(await held(),[]);await f.keys();
    const back=async()=>{await f.down(2,buttons.jump.x,buttons.jump.y);await f.lift(2);await playing(true);eq(await f.keys(),[],'the touch that brings them back presses nothing');};
    await back();
    // A mouse press where a button is drawn hides the buttons and presses nothing.
    await page.mouse.move(buttons.dash.x,buttons.dash.y);await f.frames(2);eq((await f.state()).playing,true,'moving the mouse changes nothing');
    await page.mouse.down();await page.mouse.up();await playing(false);eq(await f.keys(),[]);
    await back();
    // Pause by mouse while the buttons show: the press works although it also hides the button.
    await page.mouse.click(pause.x,pause.y,{delay:120});await f.frames(4);eq(await page.evaluate(()=>mode),'paused');
    await page.click('#start');await page.waitForFunction(()=>mode==='play',null,LONG);
    eq((await f.state()).active,false,'the mouse was used last');await f.keys();await back();
    await f.on(2,'jump');await f.lift(2);eq(await f.keys(),['+Space','-Space']);
    // Another device on the same code (a controller sends the same events): both ways round.
    const other=type=>page.evaluate(type=>window.dispatchEvent(new KeyboardEvent(type,{code:'ArrowRight',key:'ArrowRight'})),type);
    await f.stick(1,40,0);await other('keydown');await f.lift(1);eq(await held(),['ArrowRight'],'touch leaves the other holder');
    await f.stick(1,40,0);await other('keyup');eq(await held(),['ArrowRight'],'and the other way round');
    await f.lift(1);eq(await held(),[]);
    eq(f.errors,[]);await f.close();
  },

  // A notch: every control stays inside the safe area, and so does Pause with the controls off. The
  // first insets arrive with no resize; then the notch changes sides, as in half a turn.
  async notch(){
    const f=await startStory(2),{page}=f;
    for(const [w,h,insets] of [[844,390,{top:0,right:47,bottom:21,left:47}],[390,844,{top:47,right:0,bottom:34,left:0}]]){
      await page.evaluate(()=>ArcadeTouch.setMode('auto'));
      await f.cdp.send('Emulation.setSafeAreaInsetsOverride',{insets});await f.turn(w,h);
      if(await page.evaluate(()=>mode)==='paused'){await page.waitForTimeout(600);await f.tap('#start');}
      await page.waitForFunction(()=>mode==='play'&&ArcadeTouch.state().playing,null,LONG);
      const outside=sel=>page.evaluate(([sel,i])=>[...document.querySelectorAll(sel)].filter(e=>e.getClientRects().length).map(e=>[e.className+' '+(e.dataset.control||''),e.getBoundingClientRect()]).filter(([,r])=>r.left<i.left||r.top<i.top||r.right>innerWidth-i.right||r.bottom>innerHeight-i.bottom).map(([n,r])=>[n,r.left,r.top,r.right,r.bottom]),[sel,insets]);
      eq(await outside('.touch-button,.touch-stick,.pb-touch-pause'),[],'inside the safe area '+w);
      if(w>h){
        const stick=async()=>(await f.state()).layout.stick.rest.x,both=await stick();
        await f.cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,right:94,bottom:21,left:0}});
        await page.evaluate(()=>window.dispatchEvent(new Event('orientationchange')));await f.frames(4);
        eq(await stick(),both-47,'the layout follows the notch');
        await f.cdp.send('Emulation.setSafeAreaInsetsOverride',{insets});
        await page.evaluate(()=>window.dispatchEvent(new Event('orientationchange')));await f.frames(4);
      }
      await page.evaluate(()=>ArcadeTouch.setMode('off'));await page.waitForFunction(()=>!ArcadeTouch.state().playing,null,LONG);
      const at=await page.evaluate(()=>{const r=document.querySelector('.pb-touch-pause').getBoundingClientRect();return [r.right,r.top];});
      eq(at,[w-Math.max(8,insets.right),Math.max(8,insets.top)],'Pause alone, with the controls off');
      await f.shot('story-off-'+w);
      await f.tap('.pb-touch-pause');eq(await page.evaluate(()=>mode),'paused','and it works');
      // A panel over the menus keeps clear of the notch too.
      await page.evaluate(()=>ArcadeMenus.openControls());
      eq(await outside('.menu-panel h2'),[],'the Controls page inside the safe area '+w);
      await page.evaluate(()=>ArcadeMenus.closePanel());
    }
    eq(f.errors,[]);await f.close();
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
