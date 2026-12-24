#!/usr/bin/env node
// The hub's shared items in the real story page (items.js), in Chromium. The hub's side is a stand-in
// (qa/items-stub.cjs) after the vendored SDK; with ARCADE_HUB_SDK that SDK is loaded instead.
//   replays  every golden run with both looks worn and drawn gives the golden's inputs, ticks and end hash
//   order    the pet is painted before the boss and everything else; one seat only wears the looks in co-op
//   start    a sign-in, an inventory and a picture that never answer hold up no level
//   trials   Machine Trials load and draw nothing of it
//   panel    the Items tab in every state, by mouse and keyboard, on a computer and on small phones
//   reach    the whole Items tab by arrow keys and by controller, to its end and back, also with nothing to press
//   cost     what the looks add to a frame, and which pictures they keep
// No art is approved yet, so the looks are drawn with plain test pictures made here in the page.
//   node qa/items-browser.mjs [root] [part ...]      SHOTS=<folder> saves pictures
import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';
import {root,port,serve,playwright} from './story-browser.mjs';
const require=createRequire(import.meta.url);
const {itemsHubScript}=require('./items-stub.cjs'),sim=require(path.join(root,'dist/arcade-sim.server.js'));
const ALL=['replays','order','start','trials','panel','reach','cost'],parts=process.argv.slice(3).length?process.argv.slice(3):ALL;
const shots=process.env.SHOTS||'';if(shots)fs.mkdirSync(shots,{recursive:true});
const only=process.env.ITEMS_LEVELS?.split(',').map(Number); // fewer levels while working on it
const sdkFile=process.env.ARCADE_HUB_SDK||path.join(root,'vendor/hub-sdk/dist/hub-sdk.iife.js');
const WORN={pet:'pet_scrapjaw',vehicle:'racer_racing_stripes'},OWN=Object.values(WORN),VEHICLES=[1,3,7]; // boat, saucer, jet
const server=await serve(),origin='http://127.0.0.1:'+port,browser=await playwright().chromium.launch();

async function open(where,options={},context={viewport:{width:1280,height:800}}){
 const page=await(await browser.newContext(context)).newPage(),errors=[];page.setDefaultTimeout(Number(process.env.QA_WAIT)||120000);page.on('pageerror',e=>errors.push(String(e)));
 await page.addInitScript(()=>{try{localStorage.setItem('sproto-arcade-coach-v1','1');}catch{}});
 await page.route(/\/vendor\/hub-sdk\/dist\/hub-sdk\.iife\.js/,r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(sdkFile,'utf8')+itemsHubScript(options)}));
 await page.goto(origin+where);
 return{page,errors,close:async()=>{assert.deepEqual(errors,[]);await page.context().close();}};
}
const ready=page=>page.waitForFunction(()=>{const s=document.getElementById('start');return s&&!s.disabled&&/^(Start|Enter)/.test(s.textContent.trim());});
const shot=async(page,name)=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png')});};

/** Test pictures for both looks: a square pet, and stripes cut to the shape of each hull. */
const wearTestArt=page=>page.evaluate(async()=>{
 const sheet=(w,h,paint)=>{const c=document.createElement('canvas');c.width=w;c.height=h;paint(c.getContext('2d'));return c.toDataURL();};
 const load=async src=>{const i=new Image();i.src=src;await i.decode();return i;};
 const band=(w,h,hull,step)=>sheet(w,h,g=>{if(hull)g.drawImage(hull,0,0);if(hull)g.globalCompositeOperation='source-in';g.fillStyle='#ff2fd0';g.beginPath();for(let x=-h;x<w+h;x+=step){g.moveTo(x,h);g.lineTo(x+step/3,h);g.lineTo(x+step/3+h/2,0);g.lineTo(x+h/2,0);}g.fill();});
 const boat=await load('art/ocean/speedboat.png'),front=attackArt('player/higgsfield/saucer/cockpit-front');if(front.decode)await front.decode().catch(()=>{});
 ArcadeItems.LOOKS.pet_scrapjaw.art={pet:sheet(4*56,52,g=>{for(let i=0;i<4;i++){g.fillStyle='#0b1a2a';g.fillRect(i*56+6,8,44,40);g.fillStyle='#22ddff';g.fillRect(i*56+9,11,38,30);g.fillStyle='#fff';g.fillRect(i*56+36,16,6,6);g.fillStyle='#22ddff';g.fillRect(i*56+12+i*3,46,8,6);g.fillRect(i*56+36-i*3,46,8,6);}})};
 ArcadeItems.LOOKS.racer_racing_stripes.art={boat:band(boat.naturalWidth,boat.naturalHeight,boat,42),saucer:band(front.width,front.height,front,36),jet:band(98,44,null,24)};
 // Notes each picture of the looks as it is drawn, with its place in the frame.
 window.__drawn={pet:0,stripes:0,frame:[]};
 const sources=Object.values(ArcadeItems.LOOKS).flatMap(l=>Object.values(l.art)),draw=CanvasRenderingContext2D.prototype.drawImage;
 CanvasRenderingContext2D.prototype.drawImage=function(image,...a){
  if(this===ctx){const at=sources.indexOf(image.src);if(at===0){__drawn.pet++;__drawn.at=a.slice(4,6);}else if(at>0)__drawn.stripes++;__drawn.frame.push(at===0?'pet':at>0?'stripes':image.src?image.src.replace(location.origin+'/',''):'canvas');}
  return draw.call(this,image,...a);};
 // And where the frame turns to the boss, a shot or a player.
 const mark=(on,name,what)=>{const own=on[name];on[name]=function(...a){__drawn.frame.push(what);return own.apply(this,a);};};
 for(const name of ['drawGroundPlayer','drawSaucer','drawMoonkeepJet','drawGoldieJetpack'])mark(window,name,'PLAYER');
 mark(ArcadeSpeedboat,'drawBoat','PLAYER');mark(window,'renderBoss','BOSS');mark(ArcadeBossSheets,'drawBoss','BOSS');mark(ArcadeBossSheets,'drawProjectile','SHOT');mark(window,'drawStoryPlayerShot','SHOT');
});
/** Both looks drawn at least once in this scene. A player who blinks after the start is not drawn, and has no stripes. */
const lookOn=(page,which)=>page.waitForFunction(kinds=>{player.inv=0;render();return kinds.every(k=>__drawn[k]>0);},which);

const goldens=fs.readdirSync(path.join(root,'qa/golden')).filter(f=>/^story-\d+\.json$/.test(f)).sort().map(f=>JSON.parse(fs.readFileSync(path.join(root,'qa/golden',f),'utf8'))).filter(g=>!only||only.includes(g.level));
const masksOf=gold=>sim.decodeInputs(gold.log.inputs,gold.log.ticks).masks;
async function replays(){
 const every=Number(process.env.ITEMS_EVERY)||4,rows=[];
 for(const gold of goldens){
  const p=await open('/legacy.html?level='+gold.level,{own:OWN,worn:WORN}),{page}=p;await ready(page);
  await page.click('#start');await page.waitForFunction(()=>mode==='play');await page.evaluate(()=>{window.requestAnimationFrame=()=>0;});await wearTestArt(page);
  const vehicle=VEHICLES.includes(gold.level);await lookOn(page,vehicle?['pet','stripes']:['pet']);
  const run=await page.evaluate(([level,masks,seed,every])=>{
   let captured=null;ArcadeHub.recordLocalClear=()=>[];ArcadeHub.reportHubClear=(index,god,replay)=>{captured=replay;};
   const play=looks=>{
    captured=null;godMode=false;__drawn.pet=__drawn.stripes=0;let frames=0;const states=[];
    begin(LEVELS.findIndex(l=>l.id===level),false,1,seed);
    for(const mask of masks){
     if(mode!=='play')break;
     const frame=ArcadeReplay.frameOf(mask);inputFrame=frame;replayRecorder?.push(frame);update();pressed.clear();
     if(looks&&time%every===0){__drawn.frame.length=0;render();frames++;}
     if(time%20===0)states.push(serializeSimState());
    }
    return{mode,captured,frames,states,pet:__drawn.pet,stripes:__drawn.stripes};
   };
   // The whole state, with what the end hash leaves out: first with nothing drawn at all, then with the looks.
   const bare=play(false),{states,...run}=play(true);
   return{...run,compared:states.length,differs:states.findIndex((s,i)=>s!==bare.states[i]),sameLength:states.length===bare.states.length};
  },[gold.level,masksOf(gold),gold.log.seed,every]);
  assert.deepEqual([run.differs,run.sameLength,run.compared>100],[-1,true,true],'level '+gold.level+' plays the same with looks');
  const log=run.captured;assert.ok(log,'level '+gold.level+' was not cleared: '+run.mode);
  assert.deepEqual([log.inputs===gold.log.inputs,log.ticks,log.claimed.endHash,log.simVersion],[true,gold.expect.ticks,gold.expect.endHash,sim.ARCADE_SIM_VERSION],'level '+gold.level);
  assert.ok(sim.verifyClear({...log,claimed:{...log.claimed,kind:'boss'}}).ok);
  assert.equal(run.pet,run.frames,'level '+gold.level+': the pet is in every frame');
  assert.ok(vehicle?run.stripes>run.frames*.7:run.stripes===0,'level '+gold.level+': stripes '+run.stripes+' in '+run.frames+' frames');
  rows.push({level:gold.level,ticks:log.ticks,endHash:log.claimed.endHash,statesCompared:run.compared,frames:run.frames,stripes:run.stripes});await p.close();
 }
 return rows;
}

async function order(){
 const rows=[];
 for(const level of [1,2,3,7,11,12].filter(l=>!only||only.includes(l))){
  const p=await open('/legacy.html?unlockAll=1&level='+level,{own:OWN,worn:WORN}),{page}=p;await ready(page);await page.click('#start');await page.waitForFunction(()=>mode==='play');
  await page.evaluate(()=>{window.requestAnimationFrame=()=>0;});await wearTestArt(page);await lookOn(page,VEHICLES.includes(level)?['pet','stripes']:['pet']);
  const gold=goldens.find(g=>g.level===level),masks=masksOf(gold).slice(0,900);
  for(const phase of level===11?[1]:[1,2]){
   // Phase 1 as it was recorded, so that nobody falls off a roof; phase 2 standing still and firing.
   const seen=await page.evaluate(([phase,masks,seed])=>{
    godMode=phase===2;begin(levelIndex,false,phase,seed);let n=0;
    while(mode==='play'&&n<(phase===1?masks.length:420)){n++;inputFrame=phase===1?ArcadeReplay.frameOf(masks[n-1]):{...NO_INPUT,missile:n%90===0,bomb:n%130===0};update();pressed.clear();}
    player.inv=0;__drawn.frame.length=0;render();const f=__drawn.frame;
    return{mode,pet:f.indexOf('pet'),pets:f.filter(x=>x==='pet').length,stripes:f.indexOf('stripes'),last:f.length,boss:f.indexOf('BOSS'),player:f.indexOf('PLAYER'),shot:f.indexOf('SHOT'),front:f.findIndex(x=>/cockpit-front|speedboat/.test(x))};
   },[phase,masks,gold.log.seed]);
   const name='level '+level+' phase '+phase+' '+JSON.stringify(seen);
   assert.equal(seen.mode,'play',name);assert.equal(seen.pets,1,name);assert.ok(seen.player>seen.pet,'the pet is under the player: '+name);assert.ok(level===11||seen.boss>seen.pet,'under the boss: '+name);assert.ok(seen.shot<0||seen.shot>seen.pet,'and under every shot: '+name);
   if([1,3].includes(level))assert.ok(seen.stripes>seen.front&&seen.front>=0,'stripes lie on the hull: '+name);
   assert.equal(seen.stripes>=0,VEHICLES.includes(level),'stripes on vehicles only: '+name);
   await shot(page,'look-level-'+level+'-phase-'+phase);rows.push(name);
  }
  await p.close();
 }
 // Two seats: only this device's own player wears them, first or second.
 const p=await open('/legacy.html?unlockAll=1&level=1',{own:OWN,worn:WORN}),{page}=p;await ready(page);await page.click('#start');await page.waitForFunction(()=>mode==='play');
 await page.evaluate(()=>{window.requestAnimationFrame=()=>0;});await wearTestArt(page);await lookOn(page,['pet','stripes']);
 const solo=await page.evaluate(()=>{__drawn.stripes=0;player.inv=0;render();return __drawn.stripes;});
 const seats=await page.evaluate(()=>[{kind:'local'},{kind:'online',seat:0},{kind:'online',seat:1}].map(more=>{
  coopConfig={pilots:['rivet','sproto3106'],net:{state:{}},...more};begin(levelIndex,false,1,7);players[0].x=700;players[1].x=300;for(const p of players)p.inv=0;
  __drawn.pet=__drawn.stripes=0;render();const own=players[more.seat??0];return{seats:players.length,pets:__drawn.pet,stripes:__drawn.stripes,behindOwn:Math.abs(__drawn.at[0]+28-(own.x-150))<2};}));
 for(const seat of seats)assert.deepEqual(seat,{seats:2,pets:1,stripes:solo,behindOwn:true},JSON.stringify({solo,seats}));
 await shot(page,'look-coop-seat-2');await p.close();
 return rows;
}

async function start(){
 const rows=[];
 for(const [name,options,art] of [['nothing worn',{}],['no sign-in answer',{init:'hang',own:OWN,worn:WORN}],['no inventory answer',{own:OWN,worn:{...WORN,title:'fighter_duelist_title'},read:'hang'}],['no picture',{own:OWN,worn:WORN},true],['a failed answer',{own:OWN,worn:{...WORN,title:'fighter_duelist_title'},read:'offline'}]]){
  const p=await open('/legacy.html?unlockAll=1&level=3',options),{page}=p,asked=[];await page.route(/\/art\/items\/never\.png/,()=>{});page.on('request',r=>{if(/art\/items/.test(r.url()))asked.push(r.url());});
  if(art)await page.evaluate(()=>{for(const look of Object.values(ArcadeItems.LOOKS))look.art={pet:'art/items/never.png',boat:'art/items/never.png',saucer:'art/items/never.png',jet:'art/items/never.png'};});
  await ready(page);assert.deepEqual(asked,[],name+': no level waits for a look, so none is asked for before it is drawn');
  const now=await page.evaluate(()=>{document.getElementById('start').click();return mode;});assert.equal(now,'play',name+': the level starts in the same click');
  await page.waitForFunction(()=>time>60);
  if(art){assert.equal(asked.length,1);await page.evaluate(()=>{time=1500;clearLevel();});await page.waitForFunction(()=>isReady(nextCampaignLevel(levelIndex)));assert.equal(await page.evaluate(()=>{document.getElementById('start').dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));return mode;}),'play',name+': and so does the next one');}
  rows.push(name);await p.close();
 }
 return rows;
}

async function trials(){
 const rows=[];
 for(const stage of ['01-marina','07-moonkeep','02-last-light']){
  const p=await open('/index.html',{own:OWN,worn:WORN}),{page}=p;await page.waitForFunction(()=>window.ArcadeApp);
  const asked=[];page.on('request',r=>asked.push(r.url()));
  await page.evaluate(()=>{window.__boats=[];window.__jets=[];const boat=ArcadeSpeedboat.drawBoat,jet=ArcadeMoonkeepJet.draw;ArcadeSpeedboat.drawBoat=(...a)=>{__boats.push(a.length);return boat(...a);};ArcadeMoonkeepJet.draw=(...a)=>{__jets.push(a[4]?.stripes??null);return jet(...a);};});
  await page.locator('.pixel-bar [data-action="back"], .pixel-bar [data-action="settings"]').first().click();if(!await page.locator('[data-tab]').count())await page.locator('.pixel-bar [data-action="settings"]').click();
  assert.deepEqual(await page.locator('[data-tab]').allInnerTexts(),['Audio','Controls','Display'],'no Items tab');await shot(page,'trials-settings');
  await page.evaluate(id=>{const s=document.getElementById('stage');s.value=id;s.dispatchEvent(new Event('change',{bubbles:true}));return ArcadeApp.start();},stage);
  await page.waitForFunction(id=>ArcadeApp.world?.stage.id===id&&ArcadeApp.world.state==='playing'&&ArcadeApp.world.tick>60,stage);
  const seen=await page.evaluate(()=>({items:typeof window.ArcadeItems,calls:window.__items.calls.length,boats:[...new Set(__boats)],jets:[...new Set(__jets)]}));
  assert.deepEqual([seen.items,seen.calls,asked.filter(u=>/items\.js|art\/items\//.test(u))],['undefined',0,[]]);assert.ok(seen.boats.every(n=>n===6)&&seen.jets.every(s=>s===null),JSON.stringify(seen));
  if(stage==='01-marina')assert.ok(seen.boats.length,'the boat stage was drawn');if(stage==='07-moonkeep')assert.ok(seen.jets.length,'the jet stage was drawn');
  await shot(page,'trials-stage-'+stage);rows.push({stage,...seen});await p.close();
 }
 return rows;
}

const STATES={
 'signed-out':{init:'none'},connecting:{init:'hang'},loading:{own:OWN,read:'hang'},failed:{own:OWN,read:'offline'},none:{},
 list:{own:[...OWN,'arc_the_remote','fighter_duelist_title'],worn:{pet:'pet_scrapjaw',title:'fighter_duelist_title'},name:'Sproto-Enthusiast-24ch'},
};
const PHONES={'568x320':[568,320],'375x667':[375,667]};
async function panel(){
 const rows=[];
 for(const [size,box] of [['desktop',null],...Object.entries(PHONES)])for(const [state,options] of Object.entries(STATES)){
  const p=await open('/legacy.html?menu=home',options,box?{viewport:{width:box[0],height:box[1]},deviceScaleFactor:2,isMobile:true,hasTouch:true}:undefined),{page}=p;
  await page.waitForFunction(()=>window.ArcadeItems?.available());if(state==='signed-out')await page.waitForFunction(()=>ArcadeHub.state.status==='offline');else if(state!=='connecting')await page.waitForFunction(()=>ArcadeHub.state.status==='online'&&ArcadeHub.state.tickets===40);
  await shot(page,size+'-home-'+state);await page.locator('.pixel-bar [data-action="settings"]').click();await page.locator('[data-tab="Items"]').click();
  const text=()=>page.locator('#pb-items').innerText();
  if(state==='signed-out')assert.match(await text(),/^Sign in to see your items\.(\s+Sign in)?$/);
  if(state==='connecting'||state==='loading')assert.match(await text(),/^Loading your items…$/);
  if(state==='failed')assert.match(await text(),/^Could not load your items\. They are safe\.\s+Try again$/);
  if(state==='none'||state==='list')await page.waitForFunction(()=>document.querySelectorAll('.pb-item').length>=4);
  await shot(page,size+'-items-'+state);
  if(state==='failed'){await page.evaluate(()=>{__items.read='ok';});await page.locator('#pb-items button').click();await page.waitForFunction(()=>document.querySelectorAll('.pb-item').length===4);
   await page.evaluate(()=>{__items.read='offline';ArcadeItems.load();});await page.locator('#pb-items').getByText('This is your last list').waitFor();await shot(page,size+'-items-last-list');}
  if(state==='list'){
   assert.match(await page.locator('#hub-status').innerText(),/signed in as Sproto-Enthusiast-24ch · Duelist/);
   const wear=page.getByRole('button',{name:'Racing Stripes: put on'});await wear.click();await page.getByRole('button',{name:'Racing Stripes: take off'}).waitFor();assert.match(await text(),/^Racing Stripes is on\./);
   assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Racing Stripes: take off','the place is kept');
   await page.evaluate(()=>document.querySelector('.overlay').scrollTo(0,1e4));await shot(page,size+'-items-list-end');
   await page.evaluate(()=>{__items.ended=true;});await page.locator('[data-tab="Items"]').click();await page.locator('#pb-items').getByText('Your hub session has ended').waitFor();assert.equal(await page.locator('#pb-items .pb-item button').count(),0);await shot(page,size+'-items-ended');
  }
  rows.push(size+' '+state);await p.close();
 }
 // Offline, by keyboard alone, and from the pause screen of a run.
 const p=await open('/legacy.html?menu=home',{own:OWN}),{page}=p;await page.waitForFunction(()=>ArcadeHub.state.status==='online');
 await page.locator('.pixel-bar [data-action="settings"]').focus();await page.keyboard.press('Enter');await page.locator('[data-tab="Items"]').focus();await page.keyboard.press('Enter');
 await page.getByRole('button',{name:'Scrapjaw: put on'}).waitFor();await page.keyboard.press('Tab');await page.keyboard.press('Enter');await page.getByRole('button',{name:'Scrapjaw: take off'}).waitFor();
 await page.keyboard.press('Escape');assert.equal(await page.locator('.pb-coaster').count(),2,'Escape leads back');
 assert.deepEqual(await page.evaluate(()=>Object.entries(localStorage).filter(([k,v])=>/scrapjaw|stripes/i.test(k+v))),[],'nothing of it on the device');
 await page.locator('.pixel-bar [data-action="story"]').click();await ready(page);await page.click('#start');await page.waitForFunction(()=>mode==='play'&&time>30);await page.keyboard.press('Escape');await page.waitForFunction(()=>mode==='paused');
 const before=await page.evaluate(()=>[time,serializeSimState()]);await page.locator('.pixel-bar [data-action="settings"]').click();await page.locator('[data-tab="Items"]').click();
 await page.getByRole('button',{name:'Scrapjaw: take off'}).click();await page.getByRole('button',{name:'Scrapjaw: put on'}).waitFor();await shot(page,'desktop-items-from-pause');
 assert.deepEqual(await page.evaluate(()=>[time,serializeSimState()]),before,'a paused run is not touched');await p.close();
 return rows;
}

/** Everything on the tab comes into view without a pointer: rows without a button too, and the words below the list. */
async function reach(){
 const rows=[];
 for(const [size,box] of Object.entries({'568x320':[568,320],'375x667':[375,667],'1000x420':[1000,420]}))for(const [owns,own] of [['nothing to wear',[]],['some',[...OWN,'arc_the_remote','fighter_duelist_title']]])for(const by of ['keys','pad']){
  const at=size+', '+owns+', by '+by,small=box[0]<900,p=await open('/legacy.html?menu=home',{own},{viewport:{width:box[0],height:box[1]},...(small?{isMobile:true,hasTouch:true}:{})}),{page}=p;
  // A controller as in menus-browser.mjs: __pad('DOWN') holds a direction, __pad() lets go.
  await page.evaluate(()=>{const N={UP:12,DOWN:13};let held=null;window.__pad=name=>{held={name};};navigator.getGamepads=()=>[held&&{index:0,id:'QA pad (STANDARD GAMEPAD)',mapping:'standard',connected:true,timestamp:performance.now(),axes:[0,0,0,0],buttons:Array.from({length:17},(_,i)=>({pressed:N[held.name]===i,value:N[held.name]===i?1:0}))},null,null,null];});
  const press=async way=>{if(by==='keys')await page.keyboard.press(way==='UP'?'ArrowUp':'ArrowDown');else for(const name of [way,'']){await page.evaluate(n=>window.__pad(n),name);await page.waitForTimeout(60);}};
  await page.waitForFunction(()=>ArcadeHub.state.status==='online');await page.locator('.pixel-bar [data-action="settings"]').click();await page.locator('[data-tab="Items"]').click();
  await page.waitForFunction(()=>document.querySelectorAll('.pb-item').length>=4);
  if(!own.length)assert.equal(await page.locator('#pb-items button').count(),0,at+': nothing to press');
  await page.locator('[data-tab="Items"]').focus();
  // What is wholly in the window now, and where the focus is.
  const look=()=>page.evaluate(()=>{const inside=[...document.querySelectorAll('.pb-item,.pb-items-body > p')].flatMap((el,i)=>{const r=el.getBoundingClientRect();return r.top>=-1&&r.bottom<=innerHeight+1?[i]:[];});const a=document.activeElement;return{inside,tab:a.dataset.tab||'',item:a.dataset.item||'',action:a.dataset.action||''};});
  const total=await page.evaluate(()=>document.querySelectorAll('.pb-item,.pb-items-body > p').length);
  const walk=async(way,done)=>{const seen=new Set();for(let n=0;n<30;n++){const now=await look();for(const i of now.inside)seen.add(i);if(done(now))return{seen,now};await press(way);}return{seen,now:await look()};};
  const down=await walk('DOWN',now=>now.item==='looks');
  assert.equal(down.now.item,'looks',at+': down to the last line');assert.equal(down.seen.size,total,at+': all of it was in view on the way');
  // An answer of the hub that repaints the list leaves the place alone, on a row without a button too.
  await press('UP');const place=(await look()).item;assert.ok(place&&place!=='looks',at);
  await page.evaluate(()=>ArcadeItems.load());await page.waitForTimeout(80);assert.equal((await look()).item,place,at+': the place is kept');assert.ok(await page.evaluate(()=>document.activeElement.matches(':focus-visible')&&getComputedStyle(document.activeElement).outlineStyle!=='none'),at+': and can be seen');
  await shot(page,'reach-'+size+'-'+(own.length?'some':'none'));
  const up=await walk('UP',now=>Boolean(now.tab));assert.ok(up.now.tab,at+': and back up to the tabs');
  const [top,bottom]=await page.evaluate(()=>{const r=document.activeElement.getBoundingClientRect();return[r.top,innerHeight-r.bottom];});assert.ok(top>=-1&&bottom>=-1,at+': the tabs are in view again, '+top+' '+bottom);
  rows.push(at);await p.close();
 }
 return rows;
}

async function cost(){
 const rows=[];
 for(const level of [1,2,3,7]){
  const p=await open('/legacy.html?unlockAll=1&level='+level,{own:OWN,worn:WORN},{viewport:{width:844,height:390},deviceScaleFactor:2,isMobile:true,hasTouch:true}),{page}=p;await ready(page);await page.evaluate(()=>document.getElementById('start').click());await page.waitForFunction(()=>mode==='play'&&time>30);
  await page.evaluate(()=>{window.requestAnimationFrame=()=>0;player.inv=0;});
  const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  const measure=()=>page.evaluate(()=>{const g=ctx,times=[];for(let round=0;round<5;round++){const t=performance.now();for(let i=0;i<60;i++)render();g.getImageData(0,0,1,1);times.push((performance.now()-t)/60);}return Math.round(times.sort((a,b)=>a-b)[2]*100)/100;});
  await measure();const without=await measure();await wearTestArt(page);await lookOn(page,level===2?['pet']:['pet','stripes']);await measure();const withLooks=await measure();
  const kept=await page.evaluate(()=>Object.values(ArcadeItems.LOOKS).flatMap(l=>Object.values(l.art)).length);
  rows.push({level,msPerFrameWithout:without,msPerFrameWith:withLooks,testPictures:kept});await p.close();
 }
 return rows;
}

const results={},failures={},started=Date.now();
for(const part of parts){
 try{results[part]=await({replays,order,start,trials,panel,reach,cost}[part]||(()=>{throw Error('unknown part '+part);}))();console.error('PASSED '+part);}
 catch(error){failures[part]=String(error&&error.stack||error).split('\n').slice(0,16);console.error('FAILED '+part);process.exitCode=1;}
}
console.log(JSON.stringify({status:process.exitCode?'failed':'passed',kind:'items-browser',seconds:Math.round((Date.now()-started)/1000),failures,results,limitations:['Chromium only; no real phone.','The hub is a stand-in; its real SDK and mock are used by runtime/fixtures/shared-items.test.js.','Frame times are from a slowed-down computer, not a phone.']},null,1));
await browser.close();server.close();
