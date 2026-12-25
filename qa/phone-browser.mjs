// Both pages on phones (phone.css, display.js): every menu and state readable, reachable and tappable
// at each size, no accidental zoom or scroll, the graphics setting, and bounded art.
//
//   node qa/phone-browser.mjs [repo] [part ...]
//
// Parts: a size (844x390 932x430 667x375 740x360 390x844 375x667), items-<size> (only the Items tab), hub-<size> (the
// hub line on the story's menus, in all its states), gestures, graphics, art, desktop. All of them when none is named;
// each takes under a minute, so a slow machine can run them side by side.
// PHONE_SHOTS=<folder> saves a screenshot of every screen. Chromium must already be installed.
// Headless Chromium stands in for a phone: Safari and a real touch screen are not exercised.
import assert from 'node:assert/strict';import fs from 'node:fs';import http from 'node:http';import path from 'node:path';
import {createRequire} from 'node:module';import {root,playwright} from './story-browser.mjs';
const {itemsHubScript}=createRequire(import.meta.url)('./items-stub.cjs');

const SIZES=['844x390','932x430','667x375','740x360','390x844','375x667'];
const HUB_SIZES=['320x568','375x667','568x320','667x375','740x360','844x340'];
const parts=process.argv.slice(3).length?process.argv.slice(3):[...SIZES,'items-568x320',...HUB_SIZES.map(size=>'hub-'+size),'gestures','graphics','art','desktop'];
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
 // A bar pinned to the bottom of its scroller covers what is still below: all of that scrolls clear of it.
 const pinned=el=>{for(let p=el;p&&p!==document.body;p=p.parentElement)if(getComputedStyle(p).position==='sticky')return true;return false;};
 const boxes=[];
 for(const layer of layers)for(const el of [layer,...layer.querySelectorAll('*')]){
  if(!seen(el)||el.closest('.pb-sr,option,svg,'+(skip||'.none'))||el.closest('details:not([open])')&&!el.closest('summary'))continue;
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
  boxes.push({el,lines:[...el.getClientRects()]});
 }
 for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
  const a=boxes[i],b=boxes[j];if(a.el.contains(b.el)||b.el.contains(a.el)||pinned(a.el)||pinned(b.el))continue;
  // Line by line: the box around wrapped text also covers what stands beside its last line.
  if(a.lines.some(p=>b.lines.some(q=>Math.min(p.right,q.right)-Math.max(p.left,q.left)>3&&Math.min(p.bottom,q.bottom)-Math.max(p.top,q.top)>3)))out.push(name(a.el)+' overlaps '+name(b.el));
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
// Send feedback needs a hub that takes it. Where N N works on a keyboard, a finger must find the button.
async function feedbackHere(p,label){
 const button=p.page.locator('#feedback-open');await p.page.evaluate(()=>window.ArcadeFeedback?.ready);
 assert.equal(await button.isVisible(),false,label+': no feedback button for a guest');
 await p.page.evaluate(()=>{document.getElementById('feedback-open').hidden=false;});assert.ok(await button.isVisible(),label+': the feedback button shows');
}
const guest=page=>page.evaluate(()=>{document.getElementById('feedback-open').hidden=true;});
const action=(page,name)=>page.locator('.pixel-bar [data-action="'+name+'"]');
async function settingsTabs(p,label){
 await action(p.page,'settings').tap();await look(p,label+'settings-audio');
 // Every − value + of a volume stands in one line.
 assert.deepEqual(await p.page.evaluate(()=>[...document.querySelectorAll('.pb-volume')].map(row=>{const y=[...row.children].slice(1).map(e=>{const r=e.getBoundingClientRect();return(r.top+r.bottom)/2;});return Math.max(...y)-Math.min(...y)<3;})),[true,true,true],label+': the volume rows');
 for(const tab of ['Controls','Display']){await p.page.locator('[data-tab="'+tab+'"]').tap();await look(p,label+'settings-'+tab.toLowerCase());}
 await action(p.page,'back').tap();
}

async function storyScreens(size){
 const p=await phone(size,{coach:false}),{page}=p;
 await page.goto(origin+'/legacy.html?menu=home&unlockAll=1');await feedbackHere(p,'story home');await look(p,'story-home');await guest(page);
 await settingsTabs(p,'story-');
 await action(page,'controls').tap();await look(p,'story-controller-settings');assert.match(await page.locator('#controls-touch').innerText(),/JUMP/,'the Controls page explains the on-screen buttons');await page.locator('#controls-back').tap();
 await action(page,'story').tap();await startReady(page);await look(p,'story-select');
 await page.selectOption('#players-select','local');await look(p,'story-select-local');
 // The room buttons need a hub session; a stand-in transport builds the same lobby.
 await page.evaluate(()=>{window.ArcadeCoopNet.transport=()=>({});});
 await page.selectOption('#players-select','online');await look(p,'story-select-online');
 assert.ok(await page.getByRole('button',{name:'Create room'}).isVisible());
 await page.selectOption('#players-select','solo');
 await page.locator('#start').tap();await page.waitForFunction(()=>mode==='coach');await look(p,'story-coach');
 await page.locator('#start').tap();await page.waitForFunction(()=>mode==='play');
 // The opening card lies over the buttons of a small phone: the fight waits behind it.
 await page.evaluate(()=>{godMode=true;godUsed=true;});await page.locator('#story-card').waitFor();const held=await page.evaluate(()=>time);
 const fight={minText:11,skip:'#god-mode'};await look(p,'story-opening',fight);await page.waitForTimeout(500);
 assert.deepEqual(await page.evaluate(()=>[time,document.getElementById('story-card').hidden]),[held,false],'the fight waits while the opening card is up');
 const card=await page.evaluate(()=>{const c=document.getElementById('story-card');return[c.scrollHeight,c.clientHeight];});assert.ok(card[0]<=card[1]+1,'the opening card shows all its lines, as nothing scrolls in a fight: '+card);
 await page.touchscreen.tap(60,300);assert.equal(await page.locator('#story-card').isVisible(),false,'the first touch on the fight puts the story card away');await page.waitForFunction(from=>time>from+25,held);await look(p,'story-fight',fight);
 // The longest texts the fight shows: a cue, a banner and the story line over a phase 2 boss.
 await page.evaluate(()=>{const s=setCue;setCue=()=>s('SHIELD NOW · THE CROSSING FRONT CANNOT BE DASHED');const c=document.getElementById('story-card');c.hidden=true;ui.notice.hidden=false;ui.notice.textContent='PHASE TWO · IRON FANG';});
 await page.waitForTimeout(100);await look(p,'story-fight-cue',fight);
 await page.getByRole('button',{name:'Pause game'}).tap();await page.waitForFunction(()=>mode==='paused');
 await feedbackHere(p,'story pause');await look(p,'story-pause');await guest(page);
 await settingsTabs(p,'story-pause-');
 await action(page,'help').tap();await look(p,'story-help');
 assert.match(await page.locator('#pb-help').innerText(),/JUMP/,'the help names the on-screen buttons');await action(page,'back').tap();
 await action(page,'end').tap();await look(p,'story-leave');await page.locator('#menu-confirm-no').tap();
 await page.evaluate(()=>setOverlay('lost','Knockout','Down for the count!',boss.name+' wins this round.','Rematch boss'));await feedbackHere(p,'story knockout');await look(p,'story-knockout');
 await page.evaluate(()=>{const b=boss;b.phase=2;setOverlay('lost','Knockout','Down for the count!',b.name+' wins this round.','Rematch boss');});await look(p,'story-knockout-phase-2');
 await page.evaluate(()=>{mode='play';time=1500;clearLevel();});assert.equal(await page.evaluate(()=>mode),'clear');assert.ok(await page.locator('#feedback-open').isVisible(),'feedback on the clear screen');await look(p,'story-clear');
 await page.evaluate(()=>ArcadeDisplay.loading(()=>({done:12,total:40}),new Promise(()=>{})));await look(p,'story-clear-loading');
 await page.evaluate(()=>{ArcadeDisplay.loaded(false);ui.start.textContent='Retry loading';});await look(p,'story-clear-load-failed');
 await page.evaluate(()=>{ArcadeDisplay.loaded();const last=campaignLevelIndices().at(-1);return new Promise(ok=>whenReady(last,()=>{begin(last);godMode=true;godUsed=true;clearLevel();ok();}));});
 assert.equal(await page.evaluate(()=>mode),'won');assert.ok(await page.locator('#feedback-open').isVisible(),'feedback on the ending');await look(p,'story-ending');
 await page.evaluate(()=>{render=()=>{throw Error('qa: a crash on purpose');};});await page.waitForSelector('#crash-panel');await look(p,'story-crash');
 assert.deepEqual(p.errors.filter(e=>!/on purpose/.test(e)),[]);await p.context.close();
}
// The Items tab (items.js) with a hub that has items: a stand-in for the hub's side, on whichever SDK is vendored.
async function itemsScreens(size){
 const own=['pet_scrapjaw','racer_racing_stripes','arc_the_remote','fighter_duelist_title'],stub=itemsHubScript({own,worn:{pet:'pet_scrapjaw',title:'fighter_duelist_title'},name:'Sproto-Enthusiast-24ch'});
 const p=await phone(size),{page}=p,sdk=fs.readFileSync(path.join(root,'vendor/hub-sdk/dist/hub-sdk.iife.js'),'utf8');
 await page.route(/hub-sdk\.iife\.js/,route=>route.fulfill({contentType:'text/javascript',body:sdk+stub}));
 // A long name with a title in the hub bar, under the result of a level.
 await page.goto(origin+'/legacy.html?level=1');await startReady(page);await page.waitForFunction(()=>/Duelist/.test(document.getElementById('hub-status').textContent));
 await page.locator('#start').tap();await page.waitForFunction(()=>mode==='play');await page.evaluate(()=>{godMode=godUsed=true;time=1500;clearLevel();});
 assert.ok(await page.getByText('Sproto-Enthusiast-24ch · Duelist').isVisible());await look(p,'story-clear-signed-in');
 await page.goto(origin+'/legacy.html?menu=home');await page.waitForFunction(()=>/Duelist/.test(document.getElementById('hub-status').textContent)&&ArcadeHub.state.tickets===40);await look(p,'story-home-signed-in');
 const tab=page.locator('[data-tab="Items"]'),list=page.locator('#pb-items');
 await action(page,'settings').tap();await tab.tap();await page.getByRole('button',{name:'Scrapjaw: take off'}).waitFor();await look(p,'story-items');
 await page.getByRole('button',{name:'Racing Stripes: put on'}).tap();await page.getByRole('button',{name:'Racing Stripes: take off'}).waitFor();await look(p,'story-items-changed');
 await page.evaluate(()=>{__items.read='offline';});await tab.tap();await list.getByText('This is your last list').waitFor();await look(p,'story-items-last-list');
 await page.evaluate(()=>{__items.ended=true;});await tab.tap();await list.getByText('Your hub session has ended').waitFor();await look(p,'story-items-ended');
 await page.addInitScript(()=>{window.__itemsOptions={read:'offline'};});await page.reload();await action(page,'settings').tap();await tab.tap();await list.getByText('Your items could not be loaded').waitFor();await look(p,'story-items-failed');
 assert.deepEqual(p.errors,[]);await p.context.close();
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
 await page.goto(origin+'/index.html');await feedbackHere(p,'trials home');await look(p,'trials-home');await guest(page);await settingsTabs(p,'trials-');
 await action(page,'trials').tap();await look(p,'trials-select');
 await page.fill('#seed','0');await page.locator('#start').tap();await look(p,'trials-seed-error');await page.fill('#seed','777');
 await page.locator('#start').tap();await page.waitForFunction(()=>document.getElementById('curtain').hidden&&ArcadeApp.world?.tick>40,null,{timeout:120000});await look(p,'trials-fight');
 await page.getByRole('button',{name:'Pause game'}).tap();await page.waitForFunction(()=>ArcadeApp.paused);
 await feedbackHere(p,'trials pause');await look(p,'trials-pause');
 await action(page,'help').tap();await look(p,'trials-help');await action(page,'back').tap();
 await action(page,'end').tap();await look(p,'trials-leave');await page.locator('#menu-confirm-no').tap();await page.locator('#resume').tap();
 await page.evaluate(()=>{ArcadeApp.world.player.hp=1;ArcadeApp.world.player.inv=0;ArcadeApp.world.player.shield=0;ArcadeApp.world.hurt?.('fall');if(ArcadeApp.world.state!=='lost')ArcadeApp.world.state='lost';});
 await page.waitForFunction(()=>!document.getElementById('curtain').hidden);assert.ok(await page.locator('#feedback-open').isVisible(),'feedback on the knockout screen');await look(p,'trials-knockout');
 await page.waitForTimeout(800);await page.locator('#resume').tap();await page.waitForFunction(()=>document.getElementById('curtain').hidden);
 await page.evaluate(()=>ArcadeApp.world.clear());await page.waitForFunction(()=>!document.getElementById('curtain').hidden);assert.ok(await page.locator('#feedback-open').isVisible(),'feedback on the clear screen');await look(p,'trials-clear');
 await page.route(/art\/generated\/bosses/,route=>route.abort());await page.waitForTimeout(800);await page.locator('#next').tap();
 await page.waitForFunction(()=>/could not load/.test(document.getElementById('status').textContent));await look(p,'trials-load-failed');
 assert.deepEqual(p.errors,[]);await p.context.close();
}

// The hub line (hub-ui.js) on the story's menus, with a stand-in for the hub's answers: whatever it says, every
// button of the menu it stands on takes a finger. Sign in and Create account must be in reach on the title menu.
const HUB_STATES={
 'signed-in':{status:'online',account:{name:'Sproto-Enthusiast-24ch',guest:false},tickets:12345,message:'Ticket cap reached for this hub visit. Tickets above it are kept and sent on your next visit.'},
 'signed-out':{status:'offline',account:null,tickets:null,message:''},
 guest:{status:'online',account:{name:'',guest:true},tickets:40,message:''},
 ended:{status:'ended',account:{name:'Sproto-Enthusiast-24ch',guest:false},tickets:40,message:''},
};
async function hubLine(size){
 const p=await phone(size),{page}=p;
 const tap=async(label,target,trial=false)=>{try{await target.tap({timeout:2500,trial});}catch(e){found.push(size+' '+label+': no finger reaches '+String(target)+(/([^\n]*) intercepts pointer events/.exec(e.message)?.[0].trim().slice(0,90)??''));if(!trial)await target.evaluate(el=>el.click());}};
 const say=state=>page.evaluate(next=>{ArcadeHub.canSignIn=()=>next.status!=='online'||next.account.guest;Object.assign(ArcadeHub.state,next);ArcadeHub.progress.refresh();},state);
 // `was`: where the menu was left. One that opens starts at its top, and one that comes back is where it was.
 const scrolled=()=>page.evaluate(()=>document.querySelector('.overlay').scrollTop);
 const atTop=async(label,was=0)=>{const y=await scrolled();if(y!==was)found.push(size+' '+label+(was?': comes back scrolled by '+y+', and was left at '+was:': opens scrolled by '+y+', with its top cut off'));};
 const tabs=async label=>{
  await tap(label+'menu',action(page,'settings'));await atTop(label+'settings');
  for(const tab of ['Audio','Controls','Display','Audio']){await tap(label+'settings',page.locator('[data-tab="'+tab+'"]'));assert.equal(await page.getAttribute('[data-tab="'+tab+'"]','aria-pressed'),'true');}
  await look(p,label+'settings');await tap(label+'settings',action(page,'back'));
 };
 /** Settings and back, from a menu scrolled no further than a finger needs to reach the button. */
 const roundTrip=async label=>{
  await page.evaluate(()=>{const o=document.querySelector('.overlay');o.scrollTop=0;const b=document.querySelector('.pixel-bar [data-action="settings"]').getBoundingClientRect();
   o.scrollTop=Math.max(0,Math.ceil((b.top+b.bottom)/2+4-o.getBoundingClientRect().bottom));});
  const was=await scrolled();
  await action(page,'settings').evaluate(b=>b.click());await atTop(label+'settings');
  await action(page,'back').evaluate(b=>b.click());await atTop(label+'back',was);
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.action),'settings',label+': the way back keeps the place');
 };
 await page.goto(origin+'/legacy.html?menu=home&unlockAll=1');await page.evaluate(()=>ArcadeHub.ready);await startReady(page);
 // First without the line, as on a page that cannot sign in.
 await page.evaluate(()=>{ArcadeHub.canSignIn=()=>false;ArcadeHub.progress.refresh();});
 assert.equal(await page.locator('#hub-bar').isVisible(),false);await roundTrip('no-hub-line-home-');
 for(const [name,state] of Object.entries(HUB_STATES)){
  await say(state);
  assert.ok((await page.innerText('#hub-status')).trim(),name+': the title menu shows the hub line');await look(p,'hub-'+name+'-home');
  assert.equal(await page.locator('#hub-signin').isVisible(),name!=='signed-in');if(name!=='signed-in')await tap('hub-'+name+'-home',page.locator('#hub-signin'),true);
  assert.equal(await page.evaluate(()=>ArcadeBarMenu.panel().primary().dataset.action),'story',name+': a controller\'s Start opens the story, not the sign-in');
  await tabs('hub-'+name+'-');
  await roundTrip('hub-'+name+'-home-');
  await tap('hub-'+name+'-home',action(page,'story'));await look(p,'hub-'+name+'-select');
  for(const button of ['next','prev'])await tap('hub-'+name+'-select',action(page,button));
  await tap('hub-'+name+'-select',action(page,'back'));
 }
 await action(page,'story').tap();await page.locator('#start').tap();await page.waitForFunction(()=>mode==='play');await page.evaluate(()=>{godMode=true;godUsed=true;pause();});
 await page.waitForFunction(()=>document.querySelector('.overlay').dataset.barView==='pause');await atTop('hub-pause');
 for(const [name,state] of Object.entries(HUB_STATES)){
  await say(state);await look(p,'hub-'+name+'-pause');await tabs('hub-'+name+'-pause-');await roundTrip('hub-'+name+'-pause-');
  await tap('hub-'+name+'-pause',action(page,'help'));await tap('hub-'+name+'-help',action(page,'back'));
 }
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
 const iphone=await phone('667x375',{init:()=>{Object.defineProperty(Document.prototype,'fullscreenEnabled',{get:()=>false});delete Element.prototype.requestFullscreen;delete CanvasRenderingContext2D.prototype.filter;},hardware:{memory:undefined,cores:4}});
 await iphone.page.goto(origin+'/legacy.html?menu=home');assert.equal((await quality(iphone.page))[1],'high');
 await action(iphone.page,'settings').tap();await iphone.page.locator('[data-tab="Display"]').tap();
 assert.equal(await iphone.page.locator('.pixel-bar [data-menu="fullscreen"]').count(),0);assert.match(await iphone.page.locator('.pb-detail').innerText(),/no full screen/);
 // Safari has no canvas filter either: missiles keep the pale keyline they have elsewhere, also after code that sets one.
 const keylines=async({page})=>{
  await page.goto(origin+'/legacy.html?unlockAll=1&level=5');await startReady(page);
  return page.evaluate(()=>{
   window.requestAnimationFrame=()=>0;godMode=true;begin(levelIndex,false,2,777);
   while(mode==='play'&&densityShots.filter(s=>s.age>s.delay).length<12){inputFrame=NO_INPUT;update();}
   const blits=[],draw=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(i,...a){if(this===ctx&&i instanceof HTMLCanvasElement&&i.width<200)blits.push(i);return draw.call(this,i,...a);};
   render();blits.length=0;render();CanvasRenderingContext2D.prototype.drawImage=draw;
   const pale=c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let k=0;k<d.length;k+=4)if(d[k+3]>200&&d[k]>225&&d[k+1]>225&&d[k+2]>225)n++;return n;};
   return{setsOne:Object.hasOwn(ctx,'filter'),pale:blits.map(pale),direct:ArcadeBossSheets.outlineStats.direct};});
 };
 const cuts=await phone('740x360'),usual=await keylines(cuts),plain=await keylines(iphone);
 assert.ok(!usual.setsOne&&plain.setsOne&&plain.direct===0&&usual.pale.length>=12&&usual.pale.length===plain.pale.length&&usual.pale.every((n,i)=>n>9&&plain.pale[i]>=n*.9),'keylines without canvas filters: '+JSON.stringify({usual,plain}));
 if(shots)await iphone.page.screenshot({path:path.join(shots,'no-canvas-filter.png')});await iphone.context.close();

 // Low draws nothing through a canvas filter, and still draws every shot, the pulse (as solid as on High) and the boss.
 // The see-through pulse is painted twice there, which stands in for the filter's deeper colours: one sheet more.
 for(const [level,until] of [[5,()=>densityShots.filter(s=>s.age>s.delay).length>=12],[1,()=>boss.move==='shieldPulse'&&boss.age>boss.tell+4]]){
  await cuts.page.goto(origin+'/legacy.html?unlockAll=1&level='+level);await startReady(cuts.page);
  const drawn=await cuts.page.evaluate(until=>{
   window.requestAnimationFrame=()=>0;godMode=true;begin(levelIndex,false,2,777);const there=eval('('+until+')');
   for(let n=0;n<4000&&mode==='play'&&!there();n++){inputFrame=NO_INPUT;boss.hp=Math.max(boss.hp,20);update();}
   if(!there())return null;const P=CanvasRenderingContext2D.prototype,fd=Object.getOwnPropertyDescriptor(P,'filter'),draw=P.drawImage,out={},seen={};
   for(const q of ['high','low']){
    ArcadeDisplay.set(q);render();let filters=0,sheets=0,baked=0;
    Object.defineProperty(P,'filter',{configurable:true,get(){return'none';},set(v){if(this===ctx&&v!=='none')filters++;}});
    P.drawImage=function(i,...a){if(this===ctx){if(i instanceof HTMLCanvasElement&&i.width<700)baked++;else if(/generated\/bosses/.test(i.src||''))sheets++;}return draw.call(this,i,...a);};
    render();P.drawImage=draw;Object.defineProperty(P,'filter',fd);out[q]={filters,sheets,baked};render();seen[q]=ctx.getImageData(0,0,1280,720).data;
   }
   let n=0;for(let i=0;i<seen.high.length;i+=4)if(Math.max(Math.abs(seen.high[i]-seen.low[i]),Math.abs(seen.high[i+1]-seen.low[i+1]),Math.abs(seen.high[i+2]-seen.low[i+2]))>70)n++;
   out.changed=n/(1280*720);return out;},until.toString());
  if(shots)for(const q of ['high','low']){await cuts.page.evaluate(q=>{ArcadeDisplay.set(q);render();},q);fs.writeFileSync(path.join(shots,`level-${level}-${q}.png`),Buffer.from(await cuts.page.evaluate(()=>ctx.canvas.toDataURL().split(',')[1]),'base64'));}
  assert.ok(drawn?.high.filters>0,'level '+level+' reaches a filtered moment: '+JSON.stringify(drawn));
  assert.ok(drawn.low.filters===0&&drawn.low.sheets===drawn.high.sheets+(level===1?1:0)&&drawn.low.baked>=drawn.high.baked&&(level!==1||drawn.changed<.01),'level '+level+' on Low: '+JSON.stringify(drawn));
 }
 await cuts.context.close();

 // A phone that says it is strong but draws 25 frames a second: one step, in the fight, told afterwards.
 const slow=await phone('844x390',{init:()=>{const raf=requestAnimationFrame;window.requestAnimationFrame=f=>setTimeout(()=>raf(f),window.__slow?24:0);}});
 await slow.page.goto(origin+'/legacy.html?unlockAll=1');await startReady(slow.page);assert.deepEqual(await quality(slow.page),['auto','high','high']);
 await slow.page.locator('#start').tap();await slow.page.waitForFunction(()=>mode==='play');await slow.page.evaluate(()=>{godMode=true;window.__slow=true;});
 await slow.page.waitForFunction(()=>ArcadeDisplay.quality==='low',null,{timeout:45000});assert.equal(await slow.page.locator('#menu-toast:visible').count(),0,'nothing covers the fight');
 await slow.page.evaluate(()=>pause());await slow.page.waitForSelector('#menu-toast:visible');assert.match(await slow.page.locator('#menu-toast').innerText(),/Graphics are now Low/);
 assert.deepEqual([...cuts.errors,...weak.errors,...slow.errors,...iphone.errors],[]);await slow.context.close();
}

// Pictures kept in memory (held weakly here, so a forced collection shows what the game keeps) while
// playing on through four stages. "Decoded" is what decode() or a draw has unpacked: width*height*4.
const TRACK=()=>{
 const all=[],decoded=new WeakSet(),src=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
 Object.defineProperty(HTMLImageElement.prototype,'src',{configurable:true,get(){return src.get.call(this);},set(v){all.push(new WeakRef(this));src.set.call(this,v);}});
 const decode=HTMLImageElement.prototype.decode;HTMLImageElement.prototype.decode=function(){decoded.add(this);return decode.call(this);};
 const draw=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(i,...a){if(i instanceof HTMLImageElement)decoded.add(i);return draw.call(this,i,...a);};
 window.__art=()=>{const live=new Set(all.map(r=>r.deref()).filter(i=>i?.naturalWidth)),mb=list=>Math.round(list.reduce((n,i)=>n+i.naturalWidth*i.naturalHeight*4,0)/1e6);
  const open=[...live].filter(i=>decoded.has(i));return{asked:all.length,kept:live.size,decodedMB:mb(open),waitingMB:mb([...live].filter(i=>!decoded.has(i)))};};
};
async function art(){
 const kept=async p=>{const cdp=await p.context.newCDPSession(p.page);await p.page.waitForTimeout(500);for(let i=0;i<2;i++)await cdp.send('HeapProfiler.collectGarbage');await cdp.detach();return p.page.evaluate(()=>__art());};
 const rows=[],p=await phone('844x390',{init:TRACK}),{page}=p,urls=[];let requests=0;page.on('request',r=>{if(/\/art\//.test(r.url())){requests++;urls.push(r.url());}});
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
 // Paging through the stage list loads and keeps only the one it stops at, scenery included.
 await page.evaluate(()=>returnToTitle());urls.length=0;
 const passed=await page.evaluate(()=>{const s=document.getElementById('level-select'),on=[];for(let i=0;i<6;i++){s.selectedIndex=(s.selectedIndex+1)%s.length;s.dispatchEvent(new Event('change',{bubbles:true}));on.push(levelIndex);}
  const panels=i=>loopPanels(i).map(([file])=>'art/'+file),own=panels(on.pop());return[...new Set(on.flatMap(panels))].filter(f=>!own.includes(f));});
 await startReady(page);await page.waitForLoadState('networkidle');rows.push({at:'story after paging six stages on',...await kept(p)});
 assert.ok(passed.length>5);assert.deepEqual([passed.filter(f=>urls.some(u=>u.endsWith('/'+f))),await page.evaluate(list=>list.filter(f=>pictures.has(f)),passed)],[[],[]],'scenery of the stages paged past is neither loaded nor kept');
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
 for(const r of [...story.slice(0,3),...trials.slice(0,3),...rows.filter(r=>/story title|story after paging/.test(r.at))])assert.ok(r.decodedMB<330,r.at+' keeps '+r.decodedMB+' MB decoded');
 assert.ok(trials[2].decodedMB<trials[0].decodedMB+90,'trials stages do not pile up');assert.ok(story[2].decodedMB<story[0].decodedMB+90,'story stages do not pile up');
}

// A computer lets go of old art too (story mode always did): with two stages behind it, a retry, the
// phase change and a phase 2 retry must still ask for no picture and start in the same click.
async function desktop(){
 const context=await browser.newContext({viewport:{width:1280,height:720}});await context.addInitScript(TRACK);await context.addInitScript(()=>{try{localStorage.setItem('sproto-arcade-coach-v1','1');}catch{}});
 const page=await context.newPage(),errors=[],asked=()=>page.evaluate(()=>__art().asked);page.setDefaultTimeout(120000);page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(origin+'/index.html?menu=trials');await page.waitForFunction(()=>window.ArcadeApp);assert.equal(await page.evaluate(()=>ArcadeDisplay.phone||ArcadeDisplay.low),false);
 for(let stage=1;stage<=3;stage++){
  await page.evaluate(i=>{const s=document.getElementById('stage');s.selectedIndex=i;s.dispatchEvent(new Event('change',{bubbles:true}));return ArcadeApp.start();},stage-1);
  await page.waitForFunction(()=>ArcadeApp.world?.state==='playing'&&ArcadeApp.world.tick>20);await page.waitForLoadState('networkidle');
  let before=await asked();
  const quick=async(why,act)=>{const now=await page.evaluate(act);assert.equal(now,true,'trials stage '+stage+': '+why+' starts in the same click');await page.waitForFunction(()=>ArcadeApp.world.state==='playing'&&ArcadeApp.world.tick>20);assert.equal(await asked(),before,'trials stage '+stage+': '+why+' asks for no picture');};
  await quick('retry',()=>{ArcadeApp.world.restart();return ArcadeApp.world.state==='playing';});
  await quick('phase change',()=>{ArcadeApp.world.advancePhase();return ArcadeApp.world.state==='transition';});
  assert.equal(await page.evaluate(()=>ArcadeApp.world.phaseIndex),1);
  await quick('phase 2 retry',()=>{ArcadeApp.world.state='lost';ArcadeApp.world.restart();return ArcadeApp.world.state==='playing';});
  await quick('start again',()=>{document.getElementById('start').click();return ArcadeApp.world.state==='playing'&&ArcadeApp.world.tick===0;});
 }
 await page.goto(origin+'/legacy.html?unlockAll=1');await startReady(page);await page.evaluate(()=>document.getElementById('start').click());
 for(let stage=1;stage<=3;stage++){
  await page.waitForFunction(()=>mode==='play'&&time>5);await page.evaluate(()=>{godMode=true;godUsed=true;});await page.waitForLoadState('networkidle');const before=await asked();
  assert.equal(await page.evaluate(()=>{setOverlay('lost','','','','');ui.start.click();begin(levelIndex);return mode;}),'play','story stage '+stage+': retry');
  assert.equal(await page.evaluate(()=>{begin(levelIndex,false,2);render();return mode==='play'&&boss.phase;}),2,'story stage '+stage+': phase 2');
  await page.waitForFunction(()=>time>30);assert.equal(await asked(),before,'story stage '+stage+': retry and phase 2 ask for no picture');
  if(stage<3){await page.evaluate(()=>{time=1500;clearLevel();});assert.equal(await page.evaluate(()=>{const next=nextCampaignLevel(levelIndex),ready=isReady(next);begin(next);return ready;}),true,'the next stage was ready during this one');}
 }
 console.log(JSON.stringify(await page.evaluate(()=>({at:'desktop story stage 3',...__art()}))));
 assert.deepEqual(errors,[]);await context.close();
}

const started=Date.now();
try{
 for(const part of parts){
  if(/^\d+x\d+$/.test(part)){await storyScreens(part);await itemsScreens(part);await trialsScreens(part);await storyLoadFails(part);}
  else if(/^items-\d+x\d+$/.test(part))await itemsScreens(part.slice(6)); // a size that is only checked for the Items tab
  else if(/^hub-\d+x\d+$/.test(part))await hubLine(part.slice(4));
  else await ({gestures,graphics,art,desktop}[part]||(()=>{throw Error('unknown part '+part);}))();
 }
 if(found.length)throw Error(found.length+' layout problems\n'+found.join('\n'));
 console.log(JSON.stringify({status:'passed',kind:'phone',parts,screens,seconds:Math.round((Date.now()-started)/1000)}));
}catch(error){
 if(found.length&&!/layout problems/.test(error.message))console.log(found.join('\n'));
 console.log(JSON.stringify({status:'failed',kind:'phone',parts,screens,error:String(error&&error.stack||error)},null,1).replace(/\\n/g,'\n'));process.exitCode=1;
}finally{await browser.close();server.close();}
