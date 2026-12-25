#!/usr/bin/env node
// Friends and party trips (party.js) in real Chromium: the real pages, SDK and co-op client on the SDK's mock hub,
// whose room is qa/coop-party-room.cjs. runtime/fixtures/party.test.js has the rules behind it.
//  1. While the hub is asked, the title menu takes no key, click or controller button. Without a trip it opens
//     without a word, with the focus where it was. A slow answer shows a line and Play alone.
//  2. The lobby at 568x320, 320x568 and 1280x720, by touch, keys and controller: pick a Sproto, Ready, Play alone.
//     Everything on it is inside the screen, and a press meant for the menu does not answer it. 4 and 5 go through the
//     same sizes and inputs.
//  3. Two pages arrive and play; one is loaded again during the run and goes on. The menu of the run leads to the title.
//     On a phone the title menu, which keeps only its own level's art, leaves the art of the run alone.
//  4. A partner who never comes: words, OK, the normal title.
//  5. The card for a trip to another game: never over a level, on the pause menu and the title, Stay here, Go saves.
//  6. The same card on Machine Trials.
//  7. Without a hub visit nothing is asked, held or shown.
//   [SHOTS=<folder>] node qa/party-browser.mjs [repo] [part of a name, or a pattern]
import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {root,playwright} from './story-browser.mjs';
const require=createRequire(import.meta.url);
const {shared,GAME}=require('../runtime/fixtures/hub-page.js');
const {ROOM,partyRoom,OP}=require('./coop-party-room.cjs');
const world=shared();
if(!world?.SDK.runPartyArrival){console.log(JSON.stringify({status:'skipped',kind:'party-browser',reason:'the vendored hub SDK is older than 0.17.0'}));process.exit(0);}
const {createMockHub,mockArrival,seedSocial}=world.Mock;
const TYPES={'.css':'text/css','.woff2':'font/woff2','.html':'text/html','.js':'text/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml'};
const SIZES=[[568,320],[320,568],[1280,720]];
let hub=null,slow=null,asked=[];
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://x'),json=(status,body)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body));};
  if(url.pathname.startsWith('/v2/')){
    asked.push(url.pathname);
    let text='';for await(const part of req)text+=part;
    const body=text?JSON.parse(text):{},rpc=decodeURIComponent(url.pathname.slice('/v2/rpc/'.length));
    if(slow&&rpc==='party.arrival')await slow;
    try{
      if(url.pathname==='/v2/account/authenticate/custom'){const auth=await hub.client.authenticateCustom(body.id,url.searchParams.get('create')==='true',body.vars);return json(200,{token:auth.token,refresh_token:auth.refreshToken});}
      if(url.pathname==='/v2/account/session/refresh'){const auth=await hub.client.sessionRefresh(body.token);return json(200,{token:auth.token,refresh_token:auth.refreshToken});}
      const answer=await hub.client.rpc(rpc,body,{token:(req.headers.authorization??'').replace('Bearer ','')});
      // The hub names the time to the next heartbeat (45 s). A second here, so that nobody waits for a trip.
      return json(200,rpc==='social.beat'?{...answer,nextMs:1000}:answer);
    }catch(e){return e.status?json(e.status,{error:e.code,message:e.message}):json(200,{error:e.code??'rpc_failed',message:e.message,...e.details});}
  }
  if(url.pathname==='/hub-config.js'){res.writeHead(200,{'content-type':'text/javascript'});res.end('window.SPROTO_ARCADE_HUB={serverUrl:"",serverKey:"test-key",hubUrl:'+JSON.stringify(plaza+'/hub/')+'};');return;}
  const file=path.join(root,decodeURIComponent(url.pathname));
  if(!file.startsWith(root)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream','cache-control':'no-store'});
  fs.createReadStream(file).pipe(res);
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+server.address().port;
const plazaServer=http.createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html','referrer-policy':'strict-origin-when-cross-origin'});res.end('<title>hub</title><a id="back" href="/">back</a>');});
await new Promise(ok=>plazaServer.listen(0,'127.0.0.1',ok));
const plaza='http://127.0.0.1:'+plazaServer.address().port;
const browser=await playwright().chromium.launch({args:['--mute-audio']});
const until=async(what,test,ms=30000)=>{for(const end=Date.now()+ms;Date.now()<end;){if(await test())return;await new Promise(ok=>setTimeout(ok,40));}throw Error('timed out: '+what);};
const shot=async(page,name)=>{if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,name+'.png')});};
const errors=[],timers=[];

/** The page's co-op transport, over a socket of the mock hub that lives here. */
function bridge(){
  const sockets=new Map();let next=1;
  window.__room=(id,what,...rest)=>sockets.get(id)?.[what]?.(...rest);
  addEventListener('DOMContentLoaded',()=>{if(window.ArcadeCoopNet)ArcadeCoopNet.transport=()=>({
    async rpc(){throw Error('not in a party room');},
    async join(matchId){
      const id=performance.timeOrigin+':'+next++,on={};sockets.set(id,on);
      const error=await window.__join(id,ArcadeHub.init.playerId,matchId);
      if(error)throw new HubSDK.HubSdkError(error,error);
      return {send:(op,body)=>{void window.__send(id,op,body);return true;},onMessage:cb=>{on.message=cb;void window.__send(id,0);},onClose:cb=>{on.close=cb;},onRejoin:cb=>{on.rejoin=cb;},leave:()=>window.__leave(id)};
    },
  });});
}
async function tab([width,height]=[1280,720],{touch=false,device}={}){
  const context=device??await browser.newContext({viewport:{width,height},...(touch?{hasTouch:true,isMobile:true}:{})}),page=await context.newPage();
  page.on('pageerror',e=>errors.push(String(e)));
  const open=new Map();
  const tell=(id,...what)=>{if(!page.isClosed())page.evaluate(a=>window.__room?.(...a),[id,...what]).catch(()=>{});};
  await page.exposeFunction('__join',async(id,userId,matchId)=>{
    const rt=hub.realtime.connect({userId,username:hub.player(userId).name});
    try{await rt.connect();const match=await rt.joinMatch({matchId});open.set(id,{rt,match});match.onClose(r=>tell(id,'close',r));match.onRejoin(()=>tell(id,'rejoin'));return '';}catch(e){rt.disconnect();return e.code??'failed';}
  });
  await page.exposeFunction('__send',(id,op,body)=>{const m=open.get(id)?.match;if(op===0)m?.onMessage(x=>tell(id,'message',Number(x.opCode),x.json()));else m?.send(op,JSON.stringify(body),{queue:true});});
  await page.exposeFunction('__leave',async id=>{const o=open.get(id);open.delete(id);await o?.match.leave();o?.rt.disconnect();});
  await page.addInitScript(bridge);
  await page.addInitScript(()=>{try{localStorage.setItem('sproto-arcade-coach-v1','1');}catch{}
    const N={A:0,B:1,START:9,UP:12,DOWN:13,LEFT:14,RIGHT:15};let pad=null;
    window.__pad=down=>{const buttons=Array.from({length:17},()=>({pressed:false,value:0}));for(const n of down)buttons[N[n]]={pressed:true,value:1};
      pad={index:0,id:'QA pad (STANDARD GAMEPAD)',mapping:'standard',connected:true,timestamp:performance.now(),buttons,axes:[0,0,0,0]};};
    navigator.getGamepads=()=>[pad,null,null,null];});
  return page;
}
const pad=async(page,name)=>{for(const down of [[name],[]]){await page.evaluate(d=>window.__pad(d),down);await page.waitForTimeout(90);}};
/** The press that makes a controller known to the page does nothing else (gamepad.js). */
const plugIn=async page=>{await page.evaluate(()=>window.__pad([]));await page.waitForTimeout(90);};
/** A click on the hub's page, so the browser sends the referrer. */
async function fromHub(page,fragment,target='/index.html'){
  if(!page.url().startsWith(plaza))await page.goto(plaza+'/hub/');
  await page.evaluate(href=>document.getElementById('back').setAttribute('href',href),origin+target+fragment);
  await page.click('#back');
  await page.waitForURL(/\/legacy\.html/);
}
const loaded=page=>page.waitForFunction(()=>window.ArcadeHub&&!document.getElementById('start').disabled,null,{timeout:120000});
const text=(page,sel)=>page.evaluate(s=>{const el=document.querySelector(s);return el&&!el.closest('[hidden]')?el.textContent:null;},sel);
const focused=page=>page.evaluate(()=>document.activeElement.id);
const held=page=>page.evaluate(()=>document.querySelector('.overlay,#curtain').inert);
const mode=page=>page.evaluate(()=>window.eval('mode'));
/** The title menu of the pixel bar: `home`, then `select` once Story Campaign is chosen. */
const STORY='.pixel-bar [data-action="story"]',bar=page=>page.evaluate(()=>document.querySelector('.overlay').dataset.barView);
const middle=(page,sel)=>page.evaluate(s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];},sel);
const start=async page=>{await page.evaluate(()=>document.getElementById('start').click());await page.waitForFunction(()=>mode==='play',null,{timeout:120000});};
/** Two travellers of a party, just sent here: the hub, its rooms and the two addresses. */
async function travel(state){
  const made=await mockArrival({game:GAME,size:2,...(state?{state}:{})}),room=partyRoom();
  hub=made.hub;asked=[];hub.realtime.registerMatch(ROOM,room.handler);
  const timer=setInterval(()=>made.hub.realtime.tick(),8);timers.push(timer);
  const at=p=>p.address().slice(p.address().indexOf('#'));
  return {rooms:room.rooms,one:at(made.page),two:at(made.others[0]),said:()=>room.rooms.flatMap(r=>r.got.filter(m=>m.op===OP.HELLO))};
}
/** A player in a party, alone in this game: the leader can go on to another one. */
async function member(){
  hub=createMockHub();asked=[];
  for(const id of ['ann','ben'])Object.assign(hub.player(id),{name:id,matureOk:true});
  seedSocial(hub,{party:{leader:'ann',members:['ann','ben']}});
  return hub.enter(GAME,{player:'ben'});
}
/** Every control of the open panel: inside the screen, big enough for a finger, readable. */
const measured=page=>page.evaluate(()=>{
  const panel=[...document.querySelectorAll('.menu-panel')].find(p=>!p.hidden),card=panel.firstElementChild;
  return {width:innerWidth,height:innerHeight,scrolls:card.scrollHeight>card.clientHeight+1&&!/auto|scroll/.test(getComputedStyle(card).overflowY+getComputedStyle(panel).overflowY),
    controls:[...panel.querySelectorAll('button,select')].filter(b=>b.getClientRects().length).map(b=>{const r=b.getBoundingClientRect();return {id:b.id,left:r.left,top:r.top,right:r.right,bottom:r.bottom,h:r.height};}),
    text:parseFloat(getComputedStyle(panel.querySelector('[role=status]')).fontSize)};
});
async function fits(page,ids,touch){
  const m=await measured(page);
  assert.deepEqual(m.controls.map(c=>c.id),ids);
  assert.equal(m.scrolls,false,'nothing is cut off');
  for(const c of m.controls){
    assert.ok(c.left>=0&&c.top>=0&&c.right<=m.width+.5&&c.bottom<=m.height+.5,`${c.id} is on the screen at ${m.width}x${m.height}: ${JSON.stringify(c)}`);
    if(touch)assert.ok(c.h>=43.5,`${c.id} is ${c.h}px high`);
  }
  // A desktop window of this size keeps the page's own small text, as every panel does (phone.css).
  if(touch)assert.ok(m.text>=13,`text of ${m.text}px`);
}
const LOBBY=['party-pilot','party-ready','party-alone'];
const cases={
  async 'title held until the hub answers'(){
    let release;slow=new Promise(ok=>{release=ok;});
    hub=createMockHub({player:{id:'kenji',name:'kenji'}});asked=[];
    const page=await tab();
    // The line comes after 1.5 s. Here when the test says so: a slow machine needs that long to press everything below.
    await page.addInitScript(()=>{const later=window.setTimeout.bind(window),waits=[];window.__line=()=>waits.splice(0).forEach(fn=>fn());
      window.setTimeout=(fn,ms,...rest)=>{if(ms!==1500)return later(fn,ms,...rest);waits.push(fn);return later(()=>{},ms);};});
    await fromHub(page,await hub.enter(GAME));await loaded(page);
    await until('the hub is asked',()=>asked.some(p=>p.endsWith('party.arrival')));
    assert.equal(await held(page),true);
    // Every way to choose something on it.
    await page.keyboard.press('Enter');await page.keyboard.press('Space');await pad(page,'A');await pad(page,'START');
    await page.mouse.click(...await middle(page,STORY));
    assert.equal(await bar(page),'home');
    assert.equal(await mode(page),'title');
    // A long wait is said, with a way out of it.
    assert.equal(await text(page,'#party-panel-text'),null);
    await page.evaluate(()=>window.__line());
    await page.waitForSelector('#party-panel:not([hidden])');
    assert.equal(await text(page,'#party-panel-text'),'Connecting to the hub…');
    assert.equal(await focused(page),'party-alone');
    await fits(page,['party-alone'],false);
    await shot(page,'1-slow');
    await page.waitForTimeout(550);
    await page.keyboard.press('Enter');
    await until('open again',async()=>!await held(page));
    assert.equal(await text(page,'#party-panel h2'),null);
    release();slow=null;
    await page.waitForTimeout(400);
    assert.equal(await text(page,'#party-panel h2'),null,'the late answer changes nothing');
    // An answer in time: nothing is ever shown.
    const quick=await tab();
    await quick.addInitScript(()=>{window.__shown=0;addEventListener('DOMContentLoaded',()=>new MutationObserver(()=>{if([...document.querySelectorAll('.menu-panel')].some(p=>!p.hidden))window.__shown++;}).observe(document.body,{subtree:true,childList:true,attributes:true}));});
    await fromHub(quick,await hub.enter(GAME));await loaded(quick);
    await until('open',async()=>!await held(quick));
    assert.equal(await quick.evaluate(()=>window.__shown),0);
    await quick.focus(STORY);
    await quick.keyboard.press('Enter');
    await until('the menu takes keys',async()=>await bar(quick)==='select');
    await start(quick);
    await page.context().close();await quick.context().close();
  },
  async 'lobby by touch, keys and controller'(){
    for(const size of SIZES)for(const way of ['touch','keys','pad']){
      const t=await travel(),page=await tab(size,{touch:way==='touch'}),name=`${size.join('x')} ${way}`;
      await fromHub(page,t.one);await loaded(page);
      await page.waitForSelector('#party-ready:visible');
      assert.match(await text(page,'#party-panel-text'),/^Waiting for Player 2\. Pick your Sproto and press Ready\.$/);
      assert.match(await text(page,'#party-level'),/^Level 1: ./);
      assert.doesNotMatch(await text(page,'#party-panel .menu-card,#party-panel>*'),/Room|\d+ ?s\b/,'no code and no time');
      await fits(page,LOBBY,way==='touch');
      assert.equal(await focused(page),'party-ready');
      await shot(page,`2-lobby-${size.join('x')}-${way}`);
      // A press that was meant for the title menu comes too early.
      if(way==='pad'){await page.waitForTimeout(600);await plugIn(page);}
      if(way==='touch'){
        await page.waitForTimeout(600);
        await page.selectOption('#party-pilot',{index:1});
        await page.tap('#party-ready');
      }else if(way==='keys'){
        await page.waitForTimeout(600);
        await page.keyboard.press('ArrowUp');assert.equal(await focused(page),'party-pilot',name);
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowDown');assert.equal(await focused(page),'party-ready',name+': Down from the list goes to Ready');
        await page.keyboard.press('Enter');
      }else{
        await pad(page,'UP');assert.equal(await focused(page),'party-pilot',name);
        await pad(page,'RIGHT');
        await pad(page,'DOWN');assert.equal(await focused(page),'party-ready',name+': Down from the list goes to Ready');
        await pad(page,'A');
      }
      await until(name+': HELLO',()=>t.said().length===1);
      const second=await page.evaluate(()=>document.querySelectorAll('#sproto-portraits [data-fighter]:not(:disabled)')[1].dataset.fighter);
      assert.deepEqual(t.said()[0].body,{v:1,pilot:second,...(t.said()[0].body.sim?{sim:t.said()[0].body.sim}:{})},name);
      assert.equal(await page.evaluate(()=>window.eval('selectedSproto').id),second);
      assert.equal(await text(page,'#party-panel-text'),'Waiting for Player 2…');
      assert.equal(await page.isDisabled('#party-pilot'),true);
      await fits(page,LOBBY,way==='touch');
      // Escape and B do not leave: they go to the button that does.
      if(way==='touch')await page.tap('#party-alone');
      else if(way==='keys'){await page.keyboard.press('Escape');assert.equal(await focused(page),'party-alone');await page.keyboard.press('Enter');}
      else{await pad(page,'B');assert.equal(await focused(page),'party-alone');await pad(page,'A');}
      await until(name+': the title',async()=>!await held(page));
      assert.equal(await text(page,'#party-panel h2'),null);
      await until(name+': the seat is free',()=>t.rooms[0].seats.every(s=>!s));
      assert.equal(await mode(page),'title');
      await page.context().close();
    }
  },
  async 'a press meant for the menu does not answer the lobby'(){
    const t=await travel(),page=await tab();
    await fromHub(page,t.one);
    await page.waitForSelector('#party-ready:visible',{timeout:120000});
    await page.evaluate(()=>document.getElementById('party-ready').click());
    await page.waitForTimeout(100);
    assert.equal(t.said().length,0);
    await page.waitForTimeout(700);
    await page.evaluate(()=>document.getElementById('party-ready').click());
    await until('HELLO',()=>t.said().length===1);
    await page.context().close();
  },
  async 'two pages play, one is loaded again'(){
    const t=await travel(),one=await tab(),two=await tab();
    await Promise.all([fromHub(one,t.one),fromHub(two,t.two)]);
    for(const page of [one,two]){await loaded(page);await page.waitForSelector('#party-ready:visible');}
    await until('both are here',async()=>/is here/.test(await text(one,'#party-panel-text')));
    await one.waitForTimeout(600);
    await one.click('#party-ready');
    await until('the partner sees it',async()=>/^Player 1 is ready\./.test(await text(two,'#party-panel-text')));
    await two.click('#party-ready');
    const tick=page=>page.evaluate(()=>ArcadeStoryCoop.state()?.tick??0);
    for(const page of [one,two])await page.waitForFunction(()=>mode==='play'&&ArcadeStoryCoop.state().tick>30,null,{timeout:120000});
    assert.equal(await one.evaluate(()=>[...document.querySelectorAll('.menu-panel')].some(p=>!p.hidden)),false);
    assert.equal(await held(one),false);
    await shot(one,'3-play');
    const before=await tick(one);
    await two.reload();
    await two.waitForFunction(n=>window.eval('mode')==='play'&&ArcadeStoryCoop.state().tick>n+30,before,{timeout:120000});
    await until('both go on',async()=>await tick(one)>before+30);
    assert.equal(t.said().length,2,'the reloaded page says no HELLO');
    assert.equal(t.rooms.length,1);
    assert.equal(await two.evaluate(()=>[...document.querySelectorAll('.menu-panel')].some(p=>!p.hidden)),false);
    // Left on purpose: the title, and the next load does not lead back into the run.
    await two.evaluate(()=>{ArcadeStoryCoop.endOnlineCoop();returnToTitle();});
    assert.equal(await mode(two),'title');
    await two.reload();await loaded(two);
    await until('the title',async()=>!await held(two));
    assert.equal(await mode(two),'title');
    await one.context().close();await two.context().close();
  },
  async 'on a phone the title does not take the art of the run'(){
    const t=await travel(),phone=[740,360],one=await tab(phone,{touch:true}),two=await tab(phone,{touch:true});
    // An account that is further on (indices, from 0): the title goes to its next level as soon as the first one is in.
    hub.player('player-2').save(GAME,{cleared:[0,1,2,3,12]});
    await two.addInitScript(()=>{window.__drops=[];addEventListener('DOMContentLoaded',()=>{const sheets=window.ArcadeBossSheets;if(!sheets)return;const drop=sheets.releaseStages;
      sheets.releaseStages=ids=>{window.__drops.push({ids:[...ids],mode:window.eval('mode'),online:window.eval('coopConfig')?.kind==='online'});return drop(ids);};});});
    await Promise.all([fromHub(one,t.one),fromHub(two,t.two)]);
    for(const page of [one,two]){await loaded(page);await page.waitForSelector('#party-ready:visible');await page.waitForTimeout(600);await page.tap('#party-ready');}
    const playing=page=>page.waitForFunction(()=>window.eval('typeof mode!=="undefined"&&mode')==='play'&&ArcadeStoryCoop.state()?.tick>5,null,{timeout:120000});
    await playing(one);await playing(two);
    assert.ok((await two.evaluate(()=>window.__drops)).some(d=>d.mode==='title'&&!d.ids.includes(1)),'the title has gone to another level');
    for(const how of ['first load','loaded again']){
      if(how==='loaded again'){await two.reload();await playing(two);}
      assert.equal(await two.evaluate(()=>window.eval('levelIndex')),0,'the run is on level 1');
      await two.waitForTimeout(700);
      const drops=(await two.evaluate(()=>window.__drops)).filter(d=>d.online);
      assert.ok(drops.length,how+': the start of the run lets go of other levels');
      for(const d of drops)assert.ok(d.ids.includes(1),`${how}: the art of the run stays: ${JSON.stringify(drops)}`);
      assert.equal(await two.evaluate(()=>window.eval('isReady(0)')),true,how);
    }
    // The run is called off while its level loads, or while it waits for the partner: the title is as before.
    await two.evaluate(()=>{ArcadeStoryCoop.endOnlineCoop();returnToTitle();});
    await loaded(two);
    await two.evaluate(()=>{const s=document.getElementById('level-select');s.value='4';s.dispatchEvent(new Event('change'));
      window.__late=ArcadeStoryCoop.startOnlineCoop({levelIndex:0,pilots:[selectedSproto.id,selectedSproto.id],seed:7,seat:0,net:{}});
      window.__drops=[];s.value='5';s.dispatchEvent(new Event('change'));});
    await two.evaluate(()=>window.__late);await two.waitForTimeout(500);
    assert.deepEqual(await two.evaluate(()=>window.__drops),[],'nothing is let go before the run begins');
    assert.equal(await two.isDisabled('#start'),false,'the button of a result screen can be pressed');
    await two.evaluate(()=>ArcadeStoryCoop.endOnlineCoop());
    await two.waitForFunction(()=>!document.getElementById('start').disabled&&document.getElementById('start').textContent==='Start level',null,{timeout:60000});
    assert.equal(await two.evaluate(()=>window.eval('isReady(5)')),true,'the level on the title is loaded');
    await one.context().close();await two.context().close();
  },
  async 'a partner who never comes'(){
    for(const size of SIZES)for(const way of ['touch','keys','pad']){
      const touch=way==='touch',t=await travel(),page=await tab(size,{touch}),name=`${size.join('x')} ${way}`;
      // Something won in this browser before: the question about it comes after the arrival.
      const wins=size[0]===1280&&way==='keys',question=()=>page.evaluate(()=>{const el=document.getElementById('hub-import');return Boolean(el&&!el.hidden);});
      if(wins){await page.goto(origin+'/legacy.html');await loaded(page);await page.evaluate(()=>{godMode=false;begin(1,false,1);clearLevel();});}
      await fromHub(page,t.one);await loaded(page);
      await page.waitForSelector('#party-ready:visible');
      if(wins){await page.evaluate(()=>ArcadeHub.ready);await page.waitForTimeout(1200);assert.equal(await question(),false,'not over the lobby');}
      t.rooms[0].cancel('lobby_timeout');
      await page.waitForSelector('#party-ok:visible');
      assert.equal(await text(page,'#party-panel-text'),'Not everyone was ready in time, so the run did not start.');
      assert.equal(await focused(page),'party-ok',name);
      await fits(page,['party-ok'],touch);
      await shot(page,`4-timeout-${size.join('x')}-${way}`);
      await page.waitForTimeout(600);
      if(touch)await page.tap('#party-ok');
      else if(way==='keys')await page.keyboard.press(wins?'Escape':'Enter');
      else{await plugIn(page);await pad(page,size[0]===568?'B':'A');}
      if(wins){await until('the question',question);await page.waitForTimeout(600);await page.keyboard.press('Escape');await until('answered',async()=>!await question());}
      await until(name+': the title',async()=>!await held(page));
      assert.equal(await text(page,'#party-panel-text'),null,name);
      if(touch)await page.tap(STORY);else await page.click(STORY);
      await until(name+': the menu takes input',async()=>await bar(page)==='select');
      if(touch||wins){
        await start(page);
        assert.equal(await page.evaluate(()=>window.eval('coopConfig')),null,'a normal run alone');
      }
      await page.context().close();
    }
  },
  async 'the card for another game'(){
    for(const size of SIZES)for(const way of ['touch','keys','pad']){
      const touch=way==='touch',page=await tab(size,{touch}),name=`${size.join('x')} ${way}`;
      await fromHub(page,await member());await loaded(page);
      await until('the title',async()=>!await held(page));
      await start(page);
      await hub.plaza('ann').rpc('party.travel',{game:'sproto-racer'});
      const beats=hub.calls('social.beat').length;
      await until('the page has heard of it',()=>hub.calls('social.beat').length>beats+1);
      await page.waitForTimeout(600);
      assert.equal(await mode(page),'play');
      assert.equal(await text(page,'#party-trip-text'),null,'not over a level');
      await page.keyboard.press('Escape');
      await page.waitForFunction(()=>mode==='paused');
      await page.waitForSelector('#party-go:visible');
      assert.equal(await text(page,'#party-trip-text'),'Your party is going to Sproto Racer. This run ends if you go.');
      assert.equal(await focused(page),'party-stay','the answer that ends nothing');
      await fits(page,['party-go','party-stay'],touch);
      await shot(page,`5-card-${size.join('x')}-${way}`);
      await page.waitForTimeout(600);
      if(size[0]===1280&&way==='pad'){
        // Not now, by controller: quiet until the next menu. Then Go: the way of the Hub option, which saves first.
        await plugIn(page);
        await pad(page,'B');
        await until('closed',async()=>await text(page,'#party-trip-text')===null);
        await page.waitForTimeout(900);
        assert.equal(await text(page,'#party-trip-text'),null);
        await start(page);
        await page.waitForTimeout(200);
        await page.keyboard.press('Escape');await page.waitForSelector('#party-go:visible');
        const saves=hub.calls('save.put').length;
        await page.evaluate(()=>ArcadeHub.recordLocalClear(0));
        await page.waitForTimeout(600);
        await pad(page,'UP');if(await focused(page)!=='party-go')await pad(page,'LEFT');
        assert.equal(await focused(page),'party-go');
        await pad(page,'A');
        await page.waitForURL(/\/hub\//);
        assert.ok(hub.calls('save.put').length>saves,'the save went first');
      }else{
        // From Go and back: both answers can be reached. Then Stay here.
        if(way==='pad')await plugIn(page);
        const press=n=>way==='keys'?page.keyboard.press({LEFT:'ArrowLeft',RIGHT:'ArrowRight',A:'Enter'}[n]):pad(page,n);
        if(touch)await page.tap('#party-stay');
        else{
          await press('LEFT');assert.equal(await focused(page),'party-go',name);
          await press('RIGHT');assert.equal(await focused(page),'party-stay',name);
          await press('A');
        }
        await until(name+': the seat is given back',()=>hub.calls('party.stay').length===1);
        await page.waitForTimeout(700);
        assert.equal(await text(page,'#party-trip-text'),null);
        assert.equal(await mode(page),'paused','the run is still there');
      }
      await page.context().close();
    }
  },
  async 'the card on Machine Trials'(){
    const page=await tab();
    await fromHub(page,await member());await loaded(page);
    await until('the title',async()=>!await held(page));
    await page.goto(origin+'/index.html');
    await page.waitForFunction(()=>window.ArcadeMenus&&!document.getElementById('start').disabled,null,{timeout:120000});
    await hub.plaza('ann').rpc('party.travel',{game:'nobu'});
    await page.waitForSelector('#party-go:visible',{timeout:60000});
    assert.equal(await text(page,'#party-trip-text'),'Your party is going to NOBU: Saviour Dog.');
    assert.equal(await focused(page),'party-go');
    await shot(page,'6-trials');
    await page.waitForTimeout(600);
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/hub\//);
    await page.context().close();
  },
  async 'no hub visit'(){
    asked=[];
    for(const address of ['/legacy.html','/index.html']){
      const page=await tab();
      // Watched from the first moment: a menu that is held only briefly counts too.
      await page.addInitScript(()=>{window.__held=0;new MutationObserver(seen=>{window.__held+=seen.length;}).observe(document,{subtree:true,attributes:true,attributeFilter:['inert']});});
      await page.goto(origin+address,{waitUntil:'domcontentloaded'});
      assert.equal(await held(page),false);
      assert.equal(await page.evaluate(()=>ArcadeMenus.activePanel()),null);
      await page.waitForTimeout(1800);
      assert.equal(await page.evaluate(()=>Boolean(document.querySelector('#party-panel,#party-trip'))),false);
      assert.equal(await page.evaluate(()=>window.__held),0,'never held');
      await page.context().close();
    }
    assert.deepEqual(asked,[],'no request to a hub');
    for(const page of ['index.html','legacy.html'])assert.doesNotMatch(fs.readFileSync(path.join(root,page),'utf8'),/hub-mock/);
  },
};
const only=process.argv[3]??'',done=[],failed=[];
try{
  for(const [name,run] of Object.entries(cases)){
    if(!new RegExp(only).test(name))continue;
    try{await run();done.push(name);}catch(e){
      failed.push(name+': '+e.stack);
      for(const [n,context] of browser.contexts().entries())for(const page of context.pages()){await shot(page,'failed-'+name.replace(/\W+/g,'-')+'-'+n);}
    }
    slow=null;for(const t of timers.splice(0))clearInterval(t);
    for(const context of browser.contexts())await context.close();
  }
}finally{await browser.close();server.close();plazaServer.close();}
if(errors.length)failed.push('page errors: '+errors.join('\n'));
console.log(JSON.stringify({status:failed.length?'failed':'passed',kind:'party-browser',cases:done,failed},null,1));
process.exit(failed.length?1:0);
