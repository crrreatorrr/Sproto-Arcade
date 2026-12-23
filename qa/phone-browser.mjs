// Both pages on phones (phone.css, display.js): every menu and state readable, reachable and tappable
// at each size, no accidental zoom or scroll, the graphics setting, and bounded art.
//
//   node qa/phone-browser.mjs [repo] [part ...]
//
// Parts: a size (844x390 932x430 667x375 740x360 390x844), gestures, graphics, art. All of them when
// none is named; each takes under a minute, so a slow machine can run them side by side.
// PHONE_SHOTS=<folder> saves a screenshot of every screen. Chromium must already be installed.
// Headless Chromium stands in for a phone: Safari and a real touch screen are not exercised.
import assert from 'node:assert/strict';import fs from 'node:fs';import http from 'node:http';import path from 'node:path';
import {root,playwright} from './story-browser.mjs';

const SIZES=['844x390','932x430','667x375','740x360','390x844'];
const parts=process.argv.slice(3).length?process.argv.slice(3):[...SIZES,'gestures','graphics','art'];
const shots=process.env.PHONE_SHOTS||'';if(shots)fs.mkdirSync(shots,{recursive:true});
const types={'.html':'text/html','.js':'text/javascript','.json':'application/json','.png':'image/png','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2','.ttf':'font/ttf'};
// Its own free port, so parts can run at the same time.
const server=http.createServer((request,response)=>{
 const file=path.join(root,decodeURIComponent(new URL(request.url,'http://x').pathname));
 if(!file.startsWith(root)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){response.writeHead(404);response.end();return;}
 response.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream','content-length':fs.statSync(file).size,'cache-control':'max-age=600'});fs.createReadStream(file).pipe(response);
});
await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
const origin='http://127.0.0.1:'+server.address().port;
const browser=await playwright().chromium.launch({headless:true});
const ANDROID='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

async function phone(size,{coach=true,init,arg,hardware={memory:8,cores:8}}={}){
 const [width,height]=size.split('x').map(Number);
 const context=await browser.newContext({viewport:{width,height},screen:{width,height},deviceScaleFactor:2,isMobile:true,hasTouch:true,userAgent:ANDROID});
 await context.addInitScript(({coach,hardware})=>{
  if(coach)try{localStorage.setItem('sproto-arcade-coach-v1','1');}catch{}
  Object.defineProperty(navigator,'deviceMemory',{value:hardware.memory,configurable:true});
  Object.defineProperty(navigator,'hardwareConcurrency',{value:hardware.cores,configurable:true});
 },{coach,hardware});
 if(init)await context.addInitScript(init,arg);
 const page=await context.newPage(),errors=[];page.setDefaultTimeout(60000);
 page.on('pageerror',e=>errors.push(String(e)));
 return{page,errors,context,size};
}
const startReady=page=>page.waitForFunction(()=>{const s=document.getElementById('start');return s&&!s.disabled&&/^(Start|Enter)/.test(s.textContent.trim());},null,{timeout:120000});

// What is wrong with the screen that is up, as a list of sentences. Everything visible in the top
// layer must be inside the window, or inside a scroller that can bring it there.
function problemsOf({minText,skip}){
 const out=[],W=innerWidth,H=innerHeight;
 const top=document.querySelector('#crash-panel')||[...document.querySelectorAll('.menu-panel')].find(p=>!p.hidden)||document.querySelector('.overlay,#curtain');
 const layers=top.hidden?[document.querySelector('.hud'),document.querySelector('#boss'),...['cue','notice','story-line','story-card'].map(id=>document.getElementById(id))].filter(Boolean):[top];
 if(document.documentElement.scrollWidth>W)out.push('the page is '+document.documentElement.scrollWidth+' px wide in a '+W+' px window');
 const name=el=>el.tagName.toLowerCase()+(el.id?'#'+el.id:el.className&&typeof el.className==='string'?'.'+el.className.split(' ')[0]:'')+' "'+(el.textContent||'').trim().replace(/\s+/g,' ').slice(0,32)+'"';
 const seen=el=>{const s=getComputedStyle(el);return el.getClientRects().length>0&&s.visibility!=='hidden'&&Number(s.opacity)>0;};
 const scrollers=el=>{const l=[];for(let p=el.parentElement;p;p=p.parentElement)if(/auto|scroll/.test(getComputedStyle(p).overflowY)&&p.scrollHeight>p.clientHeight+1)l.push(p);return l;};
 const boxes=[];
 for(const layer of layers)for(const el of [layer,...layer.querySelectorAll('*')]){
  if(!seen(el)||el.closest('.pb-sr,option,svg,'+(skip||'.none')))continue;
  const r=el.getBoundingClientRect(),control=el.matches('button,select,input,textarea,a[href],summary');
  const own=[...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
  if(!own&&!control)continue;
  if(r.left<-1||r.right>W+1)out.push(name(el)+' reaches '+Math.round(r.left)+'..'+Math.round(r.right)+' of '+W+' px across');
  if(r.top<-1||r.bottom>H+1){
   const box=scrollers(el)[0];
   if(!box)out.push(name(el)+' is outside the window ('+Math.round(r.top)+'..'+Math.round(r.bottom)+' of '+H+') and nothing scrolls to it');
   else{const b=box.getBoundingClientRect(),y=r.top-b.top+box.scrollTop;if(y<-1||y+r.height>box.scrollHeight+1||b.top<-1||b.bottom>H+1)out.push(name(el)+' cannot be scrolled into view');}
  }
  const size=parseFloat(getComputedStyle(el).fontSize);
  if((own||el.matches('select,input'))&&size<minText&&!el.closest('.pb-sign'))out.push(name(el)+' is '+size+' px text');
  if(el.matches('select,input,textarea')&&size<16)out.push(name(el)+' would make Safari zoom ('+size+' px)');
  if(control&&(r.width<43.5||r.height<43.5))out.push(name(el)+' is a '+Math.round(r.width)+'x'+Math.round(r.height)+' px target');
  if(control&&el.tagName==='BUTTON'&&(el.scrollWidth>el.clientWidth+2||el.scrollHeight>el.clientHeight+2))out.push(name(el)+' cuts off its label');
  boxes.push({el,r});
 }
 for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
  const a=boxes[i],b=boxes[j];if(a.el.contains(b.el)||b.el.contains(a.el)||getComputedStyle(a.el).position==='sticky'||getComputedStyle(b.el).position==='sticky')continue;
  const x=Math.min(a.r.right,b.r.right)-Math.max(a.r.left,b.r.left),y=Math.min(a.r.bottom,b.r.bottom)-Math.max(a.r.top,b.r.top);
  if(x>3&&y>3)out.push(name(a.el)+' overlaps '+name(b.el));
 }
 return [...new Set(out)];
}
const found=[];let screens=0;
async function look(p,label,options={}){
 await p.page.waitForTimeout(120);
 const problems=await p.page.evaluate(problemsOf,{minText:13,...options});screens++;
 if(shots)await p.page.screenshot({path:path.join(shots,p.size+'-'+label+'.png')});
 for(const text of problems)found.push(p.size+' '+label+': '+text);
}
const action=(page,name)=>page.locator('.pixel-bar [data-action="'+name+'"]');
async function settingsTabs(p,label){
 await action(p.page,'settings').tap();await look(p,label+'settings-audio');
 for(const tab of ['Controls','Display']){await p.page.locator('[data-tab="'+tab+'"]').tap();await look(p,label+'settings-'+tab.toLowerCase());}
 await action(p.page,'back').tap();
}

async function storyScreens(size){
 const p=await phone(size,{coach:false}),{page}=p;
 await page.goto(origin+'/legacy.html?menu=home&unlockAll=1');await look(p,'story-home');
 await settingsTabs(p,'story-');
 await action(page,'controls').tap();await look(p,'story-controller-settings');await page.locator('#controls-back').tap();
 await action(page,'story').tap();await startReady(page);await look(p,'story-select');
 await page.selectOption('#players-select','local');await look(p,'story-select-local');
 // The room buttons need a hub session; a stand-in transport builds the same lobby.
 await page.evaluate(()=>{window.ArcadeCoopNet.transport=()=>({});});
 await page.selectOption('#players-select','online');await look(p,'story-select-online');
 assert.ok(await page.getByRole('button',{name:'Create room'}).isVisible());
 await page.selectOption('#players-select','solo');
 await page.locator('#start').tap();await page.waitForFunction(()=>mode==='coach');await look(p,'story-coach');
 await page.locator('#start').tap();await page.waitForFunction(()=>mode==='play');
 await page.evaluate(()=>{godMode=true;godUsed=true;});await page.waitForTimeout(700);await look(p,'story-fight',{minText:11});
 // The longest texts the fight shows: a cue, a banner and the story line over a phase 2 boss.
 await page.evaluate(()=>{const s=setCue;setCue=()=>s('SHIELD NOW · THE CROSSING FRONT CANNOT BE DASHED');const c=document.getElementById('story-card');c.hidden=true;ui.notice.hidden=false;ui.notice.textContent='PHASE TWO · IRON FANG';});
 await page.waitForTimeout(100);await look(p,'story-fight-cue',{minText:11});
 await page.getByRole('button',{name:'Pause game'}).tap();await page.waitForFunction(()=>mode==='paused');
 // The feedback button needs a hub that takes feedback.
 await page.evaluate(()=>{document.getElementById('feedback-open').hidden=false;});await look(p,'story-pause');
 await settingsTabs(p,'story-pause-');
 await action(page,'help').tap();await look(p,'story-help');
 assert.match(await page.locator('#pb-help').innerText(),/JUMP/,'the help names the on-screen buttons');await action(page,'back').tap();
 await action(page,'end').tap();await look(p,'story-leave');await page.locator('#menu-confirm-no').tap();
 await page.evaluate(()=>setOverlay('lost','Knockout','Down for the count!',boss.name+' wins this round.','Rematch boss'));await look(p,'story-knockout');
 await page.evaluate(()=>{const b=boss;b.phase=2;setOverlay('lost','Knockout','Down for the count!',b.name+' wins this round.','Rematch boss');});await look(p,'story-knockout-phase-2');
 await page.evaluate(()=>{mode='play';time=1500;clearLevel();});assert.equal(await page.evaluate(()=>mode),'clear');await look(p,'story-clear');
 await page.evaluate(()=>ArcadeDisplay.loading(()=>({done:12,total:40}),new Promise(()=>{})));await look(p,'story-clear-loading');
 await page.evaluate(()=>{ArcadeDisplay.loaded(false);ui.start.textContent='Retry loading';});await look(p,'story-clear-load-failed');
 await page.evaluate(()=>{ArcadeDisplay.loaded();levelIndex=LEVELS.findIndex(l=>l.id===12);window.ArcadeDialogue?.onRunStart?.(levelIndex);mode='play';clearLevel();});await look(p,'story-ending');
 await page.evaluate(()=>{render=()=>{throw Error('qa: a crash on purpose');};});await page.waitForSelector('#crash-panel');await look(p,'story-crash');
 assert.deepEqual(p.errors.filter(e=>!/on purpose/.test(e)),[]);await p.context.close();
}
async function storyLoadFails(size){
 const p=await phone(size),{page}=p;let broken=true;
 await page.route(/art\/generated\/bosses/,route=>broken?route.abort():route.continue());
 await page.goto(origin+'/legacy.html');await page.waitForFunction(()=>/Retry/.test(document.getElementById('start').textContent));await look(p,'story-load-failed');
 assert.match(await page.locator('#load-status').innerText(),/did not load/);
 broken=false;await page.locator('#start').tap();await startReady(page);
 assert.equal(await page.locator('#load-status').isVisible(),false,'the retry clears the message');await p.context.close();
}
async function trialsScreens(size){
 const p=await phone(size),{page}=p;
 await page.goto(origin+'/index.html');await look(p,'trials-home');await settingsTabs(p,'trials-');
 await action(page,'trials').tap();await look(p,'trials-select');
 await page.fill('#seed','0');await page.locator('#start').tap();await look(p,'trials-seed-error');await page.fill('#seed','777');
 await page.locator('#start').tap();await page.waitForFunction(()=>document.getElementById('curtain').hidden&&ArcadeApp.world?.tick>40,null,{timeout:120000});await look(p,'trials-fight');
 await page.getByRole('button',{name:'Pause game'}).tap();await page.waitForFunction(()=>ArcadeApp.paused);
 await page.evaluate(()=>{document.getElementById('feedback-open').hidden=false;});await look(p,'trials-pause');
 await action(page,'help').tap();await look(p,'trials-help');await action(page,'back').tap();
 await action(page,'end').tap();await look(p,'trials-leave');await page.locator('#menu-confirm-no').tap();await page.locator('#resume').tap();
 await page.evaluate(()=>{ArcadeApp.world.player.hp=1;ArcadeApp.world.player.inv=0;ArcadeApp.world.player.shield=0;ArcadeApp.world.hurt?.('fall');if(ArcadeApp.world.state!=='lost')ArcadeApp.world.state='lost';});
 await page.waitForFunction(()=>!document.getElementById('curtain').hidden);await look(p,'trials-knockout');
 await page.waitForTimeout(800);await page.locator('#resume').tap();await page.waitForFunction(()=>document.getElementById('curtain').hidden);
 await page.evaluate(()=>ArcadeApp.world.clear());await page.waitForFunction(()=>!document.getElementById('curtain').hidden);await look(p,'trials-clear');
 await page.route(/art\/generated\/bosses/,route=>route.abort());await page.waitForTimeout(800);await page.locator('#next').tap();
 await page.waitForFunction(()=>/could not load/.test(document.getElementById('status').textContent));await look(p,'trials-load-failed');
 assert.deepEqual(p.errors,[]);await p.context.close();
}

async function gestures(){
 const p=await phone('667x375',{hardware:{memory:8,cores:8}}),{page}=p,cdp=await p.context.newCDPSession(page);
 const zoom=()=>page.evaluate(()=>[Math.round(visualViewport.scale*100)/100,Math.round(scrollY+visualViewport.offsetTop),Math.round(scrollX+visualViewport.offsetLeft)]);
 const still=async why=>{await page.waitForTimeout(350);assert.deepEqual(await zoom(),[1,0,0],why);};
 const doubleTap=async(x,y)=>{await cdp.send('Input.synthesizeTapGesture',{x,y,tapCount:2,duration:40,gestureSourceType:'touch'});};
 const drag=(x,y,dy)=>cdp.send('Input.synthesizeScrollGesture',{x,y,yDistance:dy,gestureSourceType:'touch',speed:1200,preventFling:true});
 await page.goto(origin+'/legacy.html?unlockAll=1');await startReady(page);
 const heading=await page.locator('.pb-heading h2').boundingBox();
 await doubleTap(heading.x+5,heading.y+5);await still('double tap on menu text');
 await page.selectOption('#players-select','online');
 const before=await page.evaluate(()=>{const o=document.querySelector('.overlay');return[o.scrollHeight>o.clientHeight,o.scrollTop];});
 assert.ok(before[0],'this menu is taller than the phone');
 await drag(330,300,-160);assert.ok(await page.evaluate(()=>document.querySelector('.overlay').scrollTop)>20,'a menu still scrolls under a finger');await still('the page itself does not');
 await drag(330,60,300);await drag(330,60,300);await still('pulling past the top');
 await page.selectOption('#players-select','solo');
 // Pinch zoom is the player's on a menu; the fight starts at 100% again and has none.
 await cdp.send('Input.synthesizePinchGesture',{x:330,y:180,scaleFactor:1.6,gestureSourceType:'touch'});
 assert.ok((await zoom())[0]>1.2,'menus can be zoomed');
 await page.evaluate(()=>document.getElementById('start').click());await page.waitForFunction(()=>mode==='play');await page.waitForTimeout(600);await still('the fight starts unzoomed');
 await page.evaluate(()=>{godMode=true;});
 for(const [x,y] of [[330,180],[120,250],[600,320]])await doubleTap(x,y);await still('double tap in the fight');
 await drag(330,100,220);await drag(330,300,-220);await still('drags in the fight');
 await cdp.send('Input.synthesizePinchGesture',{x:330,y:180,scaleFactor:2,gestureSourceType:'touch'});await still('pinch in the fight');
 assert.equal(await page.evaluate(()=>mode),'play');assert.deepEqual(p.errors,[]);await p.context.close();
}

async function graphics(){
 const quality=page=>page.evaluate(()=>[ArcadeDisplay.setting,ArcadeDisplay.quality,document.documentElement.dataset.graphics]);
 const weak=await phone('740x360',{hardware:{memory:2,cores:4}});
 await weak.page.goto(origin+'/index.html');assert.deepEqual(await quality(weak.page),['auto','low','low'],'Auto on a weak phone');
 await action(weak.page,'settings').tap();await weak.page.locator('[data-tab="Display"]').tap();
 assert.match(await weak.page.locator('#pb-graphics-note').innerText(),/Low here/);
 await weak.page.locator('[data-graphics-set="high"]').tap();assert.deepEqual(await quality(weak.page),['high','high','high'],'applied at once');
 assert.equal(await weak.page.locator('[data-graphics-set="high"]').getAttribute('aria-pressed'),'true');
 await weak.page.goto(origin+'/legacy.html?menu=home');assert.deepEqual(await quality(weak.page),['high','high','high'],'saved, and shared by both pages');await weak.context.close();

 // Keyboard on a computer: Auto is High, and arrows and Enter reach the setting.
 const desk=await browser.newPage({viewport:{width:1280,height:720}});await desk.addInitScript(()=>{Object.defineProperty(navigator,'deviceMemory',{value:2});Object.defineProperty(navigator,'hardwareConcurrency',{value:2});});
 await desk.goto(origin+'/index.html');assert.deepEqual(await quality(desk),['auto','high','high'],'Auto on a computer, even a weak one');
 await action(desk,'settings').click();await desk.locator('[data-tab="Display"]').focus();await desk.keyboard.press('Enter');
 await desk.locator('[data-graphics-set="low"]').focus();await desk.keyboard.press('Enter');assert.deepEqual(await quality(desk),['low','low','low']);await desk.close();

 // A phone without element full screen (iPhone Safari): the option explains itself.
 const iphone=await phone('667x375',{init:()=>{Object.defineProperty(Document.prototype,'fullscreenEnabled',{get:()=>false});delete Element.prototype.requestFullscreen;},hardware:{memory:undefined,cores:4}});
 await iphone.page.goto(origin+'/legacy.html?menu=home');assert.equal((await quality(iphone.page))[1],'high');
 await action(iphone.page,'settings').tap();await iphone.page.locator('[data-tab="Display"]').tap();
 assert.equal(await iphone.page.locator('.pixel-bar [data-menu="fullscreen"]').count(),0);assert.match(await iphone.page.locator('.pb-detail').innerText(),/no full screen/);await iphone.context.close();

 // A phone that says it is strong but draws 25 frames a second: one step, in the fight, told afterwards.
 const slow=await phone('844x390',{init:()=>{const raf=requestAnimationFrame;window.requestAnimationFrame=f=>setTimeout(()=>raf(f),window.__slow?24:0);}});
 await slow.page.goto(origin+'/legacy.html?unlockAll=1');await startReady(slow.page);assert.deepEqual(await quality(slow.page),['auto','high','high']);
 await slow.page.locator('#start').tap();await slow.page.waitForFunction(()=>mode==='play');await slow.page.evaluate(()=>{godMode=true;window.__slow=true;});
 await slow.page.waitForFunction(()=>ArcadeDisplay.quality==='low',null,{timeout:45000});assert.equal(await slow.page.locator('#menu-toast:visible').count(),0,'nothing covers the fight');
 await slow.page.evaluate(()=>pause());await slow.page.waitForSelector('#menu-toast:visible');assert.match(await slow.page.locator('#menu-toast').innerText(),/Graphics are now Low/);
 assert.deepEqual([...weak.errors,...slow.errors,...iphone.errors],[]);await slow.context.close();
}

// Pictures kept in memory (held weakly here, so a forced collection shows what the game keeps) while
// playing on through four stages. "Decoded" is what decode() or a draw has unpacked: width*height*4.
const TRACK=()=>{
 const all=[],decoded=new WeakSet(),src=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
 Object.defineProperty(HTMLImageElement.prototype,'src',{configurable:true,get(){return src.get.call(this);},set(v){all.push(new WeakRef(this));src.set.call(this,v);}});
 const decode=HTMLImageElement.prototype.decode;HTMLImageElement.prototype.decode=function(){decoded.add(this);return decode.call(this);};
 const draw=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(i,...a){if(i instanceof HTMLImageElement)decoded.add(i);return draw.call(this,i,...a);};
 window.__art=()=>{const live=new Set(all.map(r=>r.deref()).filter(i=>i?.naturalWidth)),mb=list=>Math.round(list.reduce((n,i)=>n+i.naturalWidth*i.naturalHeight*4,0)/1e6);
  const open=[...live].filter(i=>decoded.has(i));return{kept:live.size,decodedMB:mb(open),waitingMB:mb([...live].filter(i=>!decoded.has(i)))};};
};
async function art(){
 const kept=async p=>{const cdp=await p.context.newCDPSession(p.page);await p.page.waitForTimeout(500);for(let i=0;i<2;i++)await cdp.send('HeapProfiler.collectGarbage');await cdp.detach();return p.page.evaluate(()=>__art());};
 const rows=[],p=await phone('844x390',{init:TRACK}),{page}=p;let requests=0;page.on('request',r=>{if(/\/art\//.test(r.url()))requests++;});
 await page.goto(origin+'/legacy.html?unlockAll=1');await startReady(page);await page.waitForLoadState('networkidle');rows.push({at:'story title',...await kept(p)});
 await page.locator('#start').tap();await page.waitForFunction(()=>mode==='play');
 for(let stage=1;stage<=4;stage++){
  await page.evaluate(()=>{godMode=true;godUsed=true;});await page.waitForLoadState('networkidle');await page.waitForTimeout(300);
  rows.push({at:'story stage '+stage,...await kept(p)});
  // A knockout in phase 2 retries at once, with nothing to load.
  const asked=requests;assert.equal(await page.evaluate(()=>{setOverlay('lost','','','','');retryCurrentPhase();return mode;}),'play');
  await page.waitForTimeout(150);assert.equal(requests,asked,'a retry downloads nothing');
  if(stage===4)break;
  await page.evaluate(()=>{time=1500;clearLevel();});await page.waitForFunction(()=>isReady(nextCampaignLevel(levelIndex)),null,{timeout:60000});await page.waitForTimeout(800);
  assert.equal(await page.evaluate(()=>{ui.start.click();return mode;}),'play','the next stage is ready by the time its button is pressed');
 }
 // Paging through the stage list keeps only the one it stops at.
 await page.evaluate(()=>returnToTitle());await page.evaluate(()=>{const s=document.getElementById('level-select');for(let i=0;i<6;i++){s.selectedIndex=(s.selectedIndex+1)%s.length;s.dispatchEvent(new Event('change',{bubbles:true}));}});
 await startReady(page);await page.waitForLoadState('networkidle');rows.push({at:'story after paging six stages on',...await kept(p)});
 assert.deepEqual(p.errors,[]);await p.context.close();

 const t=await phone('844x390',{init:TRACK});await t.page.goto(origin+'/index.html?menu=trials');await t.page.waitForFunction(()=>window.ArcadeApp);await t.page.waitForLoadState('networkidle');rows.push({at:'trials menu',...await kept(t)});
 for(let stage=1;stage<=4;stage++){
  await t.page.evaluate(i=>{const s=document.getElementById('stage');s.selectedIndex=i;s.dispatchEvent(new Event('change',{bubbles:true}));return ArcadeApp.start();},stage-1);
  await t.page.waitForFunction(()=>ArcadeApp.world?.state==='playing'&&ArcadeApp.world.tick>20&&document.getElementById('curtain').hidden);await t.page.waitForLoadState('networkidle');
  rows.push({at:'trials stage '+stage,...await kept(t)});
 }
 assert.deepEqual(t.errors,[]);await t.context.close();
 console.log(rows.map(r=>JSON.stringify(r)).join('\n'));
 const story=rows.filter(r=>/story stage/.test(r.at)),trials=rows.filter(r=>/trials stage/.test(r.at));
 // One stage is 75 MB of sheets, a 46 MB phase clip and its scenery; Sprotel (stage 4 in story order) has 373 MB of its own.
 for(const list of [story,trials])for(const r of list.slice(0,3))assert.ok(r.decodedMB<330,r.at+' keeps '+r.decodedMB+' MB decoded');
 assert.ok(trials[2].decodedMB<trials[0].decodedMB+90,'trials stages do not pile up');assert.ok(story[2].decodedMB<story[0].decodedMB+90,'story stages do not pile up');
}

const started=Date.now();
try{
 for(const part of parts){
  if(/^\d+x\d+$/.test(part)){await storyScreens(part);await trialsScreens(part);await storyLoadFails(part);}
  else await ({gestures,graphics,art}[part]||(()=>{throw Error('unknown part '+part);}))();
 }
 if(found.length)throw Error(found.length+' layout problems\n'+found.join('\n'));
 console.log(JSON.stringify({status:'passed',kind:'phone',parts,screens,seconds:Math.round((Date.now()-started)/1000)}));
}catch(error){
 if(found.length&&!/layout problems/.test(error.message))console.log(found.join('\n'));
 console.log(JSON.stringify({status:'failed',kind:'phone',parts,screens,error:String(error&&error.stack||error)},null,1).replace(/\\n/g,'\n'));process.exitCode=1;
}finally{await browser.close();server.close();}
