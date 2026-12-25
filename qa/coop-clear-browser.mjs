#!/usr/bin/env node
// The screen after an online co-op clear, in Chromium at 960x540 and 1280x800. The real lobby, session
// (coop-net.js), hub-link.js and hub bar run; the hub SDK session and the match socket are local stubs
// that speak the hub's protocol (docs/COOP.md), so no server is used.
//  - the result screen opens on its title, with the button in view and covering nothing, before and after the hub settles;
//  - the settled rewards replace the "waiting for the hub" line;
//  - a Relic in the outcome shows as owned in the hub bar at once, also when the Tickets were refused;
//  - the clear, its unlock and the co-op best are saved for the account only once the hub accepts it:
//    a refused, disputed or abandoned match saves nothing, and a repeated outcome changes nothing.
//   node qa/coop-clear-browser.mjs [root] [screenshot dir]
import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import assert from 'node:assert/strict';
import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=path.resolve(process.argv[2]||path.join(path.dirname(fileURLToPath(import.meta.url)),'..'));
const shots=process.argv[3]&&path.resolve(process.argv[3]);
const TYPES={'.css':'text/css','.woff2':'font/woff2','.html':'text/html','.js':'text/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'};
const server=http.createServer((req,res)=>{
  const file=path.join(root,decodeURIComponent(new URL(req.url,'http://x').pathname));
  if(!file.startsWith(root)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const STUB=fs.readFileSync(path.join(root,'vendor/hub-sdk/dist/hub-sdk.iife.js'),'utf8')+`;
HubSDK=Object.assign({},HubSDK,{createHubSdk:function(){window.__balance=40;return {
  init:async function(){return {playerId:'p1',ranked:false,relics:[],effects:{},ticketsCapLeft:200,serverTime:0};},
  getSession:function(){return {token:'t',playerId:'p1',game:'sproto-arcade',ranked:false,expiresAt:Date.now()+1e6};},
  loadSave:async function(){return {data:null,updatedAt:0};},writeSave:async function(d){return {data:d,updatedAt:2};},
  getTicketBalance:async function(){return {balance:window.__balance,sessionCapLeft:200,dailyCapLeft:1000,serverTime:0};},
  reportEvent:async function(){throw Error('co-op must not report events');},earnTickets:async function(){throw Error('co-op must not earn Tickets');},exit:function(){}
};}});`;
const OP={LOBBY:2,START:3,GO:5,RESULT:14,OUTCOME:15};
const browser=await chromium.launch({args:['--mute-audio']});
const problems=[];
async function check(name,fn){try{await fn();console.log('PASS '+name);}catch(e){problems.push(name);console.error('FAIL '+name+': '+String(e.message).slice(0,900));}}
const deliver=(page,op,data)=>page.evaluate(([op,data])=>window.__deliver(op,data),[op,data]);
// Starts an online match on Marina through the lobby and wins it the way play does.
async function clearOnline(size,levelIndex=0){
  const page=await browser.newPage({viewport:size}),errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(()=>{try{localStorage.setItem('sproto-arcade-coach-v1','1');}catch{}});
  await page.route(/\/hub-sdk\.iife\.js(?:\?[^#]*)?$/,r=>r.fulfill({contentType:'text/javascript',body:STUB}));
  await page.route(/\/hub-config\.js(?:\?[^#]*)?$/,r=>r.fulfill({contentType:'text/javascript',body:'window.SPROTO_ARCADE_HUB={serverUrl:"",serverKey:"",hubUrl:""};'}));
  await page.goto('http://127.0.0.1:'+server.address().port+'/legacy.html');
  await page.waitForFunction(()=>!document.getElementById('start').disabled&&window.ArcadeHub.state.status==='online'&&window.ArcadeHub.state.tickets===40,null,{timeout:120000});
  await page.evaluate(()=>{
    window.__sent=[];
    ArcadeCoopNet.transport=()=>({rpc:async()=>({match_id:'m1',code:'ABCDE'}),
      join:async()=>({send:(op,d)=>{window.__sent.push([op,d]);return true;},onMessage:cb=>{window.__deliver=cb;},onClose(){},leave(){}})});
  });
  await page.selectOption('#players-select','online');
  await page.click('#coop-lobby button:has-text("Create room")');
  await page.waitForFunction(()=>window.__deliver);
  const pilot=await page.evaluate(()=>selectedSproto.id);
  await deliver(page,OP.LOBBY,{code:'ABCDE',level:1,seats:[{seat:0,name:'Player One',pilot,present:true},{seat:1,name:'Player Two',pilot,present:true}]});
  await deliver(page,OP.START,{levelIndex,pilots:[pilot,pilot],seed:7,seat:0,names:['Player One','Player Two']});
  await page.waitForFunction(()=>window.__sent.some(m=>m[0]===4),null,{timeout:60000});
  await deliver(page,OP.GO,{});
  // The first tick sets the match up; a clear before it does not reach the match.
  await page.waitForFunction(()=>mode==='play'&&players&&time>0);
  await page.evaluate(()=>clearLevel());
  assert.equal(await page.evaluate(op=>window.__sent.filter(m=>m[0]===op&&m[1].status==='clear').length,OP.RESULT),1,'the clear goes to the match');
  return {page,errors};
}
// Everything the player must read or press, against the part of the overlay that shows.
const inView=page=>page.evaluate(()=>{
  const o=document.querySelector('.overlay'),b=o.getBoundingClientRect(),start=document.getElementById('start').getBoundingClientRect();
  const out={scrolled:Math.round(o.scrollTop)};
  for(const id of ['eyebrow','title','description','coop-lobby','start']){
    const r=document.getElementById(id).getBoundingClientRect();
    out[id]=r.height>0&&r.top>=b.top-1&&r.bottom<=Math.min(b.bottom,innerHeight)+1&&(id==='start'||r.bottom<=start.top+1);
  }
  return out;
});
const frames=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const all={scrolled:0,eyebrow:true,title:true,description:true,'coop-lobby':true,start:true};
if(shots)fs.mkdirSync(shots,{recursive:true});
for(const size of [{width:960,height:540},{width:1280,height:800}]){
  const at=size.width+'x'+size.height;
  const {page,errors}=await clearOnline(size);
  const shot=name=>shots?page.screenshot({path:path.join(shots,at+'-'+name+'.png')}):null;
  await frames(page);await shot('waiting');
  await check(at+': the clear screen opens on its title, with the text and button in view',async()=>{
    assert.match(await page.textContent('#description'),/waiting for the hub/);
    assert.deepEqual(await inView(page),all);
  });
  await page.evaluate(()=>{window.__balance=60;});
  await deliver(page,OP.OUTCOME,{status:'clear',rewards:{tickets:20,relics:['breakwater_coin']}});
  await page.waitForFunction(()=>ArcadeHub.state.tickets===60);
  await frames(page);await shot('settled');
  await check(at+': the settled rewards replace the waiting line',async()=>{
    const text=await page.textContent('#description');
    assert.match(text,/Co-op time .*Rank/);assert.match(text,/\nHub rewards: \+20 Tickets/);assert.doesNotMatch(text,/waiting/);
  });
  await check(at+': the hub bar shows the new Tickets and the Coin as owned',async()=>{
    const bar=await page.textContent('#hub-status');
    assert.match(bar,/Tickets 60/);assert.match(bar,/Breakwater Coin owned/);assert.doesNotMatch(bar,/for the Breakwater Coin/);
  });
  await check(at+': after settling, the title, text and button are still in view',async()=>assert.deepEqual(await inView(page),all));
  await check(at+': Main menu leads back to the title',async()=>{
    await page.click('#start');await page.waitForFunction(()=>mode==='title');assert.deepEqual(errors,[]);
  });
  await page.close();
}
await check('a Coin granted while the Tickets were refused still shows as owned',async()=>{
  const {page}=await clearOnline({width:960,height:540});
  await deliver(page,OP.OUTCOME,{status:'clear',rewards:{tickets:0,relics:['breakwater_coin'],refused:'daily_ticket_cap'}});
  assert.match(await page.textContent('#hub-status'),/Breakwater Coin owned/);
  assert.doesNotMatch(await page.textContent('#description'),/waiting/);
  await page.close();
});
await check('an unpaid match drops the waiting line and grants nothing',async()=>{
  const {page}=await clearOnline({width:960,height:540});
  await deliver(page,OP.OUTCOME,{status:'clear',reason:'afk',rewards:{tickets:0,relics:[]}});
  assert.match(await page.textContent('#description'),/\nNo rewards for this match \(afk\)\./);
  assert.doesNotMatch(await page.textContent('#description'),/waiting/);
  assert.match(await page.textContent('#hub-status'),/Beat Fat Head Dave for the Breakwater Coin/);
  await page.close();
});
// What the signed-in account (p1) and this browser's own save hold.
const saved=page=>page.evaluate(()=>{
  const read=key=>{const s=JSON.parse(localStorage.getItem(key)??'null')||{};return {cleared:s.cleared??[],unlocked:s.unlocked??[],coopBest:Object.keys(s.coopBest??{}),best:Object.keys(s.best??{})};};
  return {account:read('sproto-arcade-story-v1@p1'),device:read('sproto-arcade-story-v1')};
});
const nothing={cleared:[],unlocked:[],coopBest:[],best:[]};
const accept={status:'clear',rewards:{tickets:20,relics:[]}};
await check('an accepted co-op clear saves the level, unlock and co-op best for the account, once',async()=>{
  const {page,errors}=await clearOnline({width:960,height:540},1);
  assert.deepEqual((await saved(page)).account,nothing,'nothing is saved before the hub answers');
  await deliver(page,OP.OUTCOME,accept);
  const after=await saved(page);
  assert.deepEqual(after.account,{cleared:[1],unlocked:['morelight'],coopBest:['1'],best:[]},'solo bests stay empty');
  assert.deepEqual(after.device,nothing);
  assert.match(await page.textContent('#description'),/New Sproto: /);
  const before=await page.evaluate(()=>[localStorage.getItem('sproto-arcade-story-v1@p1'),document.getElementById('description').textContent]);
  await page.evaluate(()=>{time=1;});
  await deliver(page,OP.OUTCOME,accept);
  assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('sproto-arcade-story-v1@p1'),document.getElementById('description').textContent]),before,'a repeated outcome changes nothing');
  assert.deepEqual(errors,[]);await page.close();
});
for(const [name,outcome] of [['desync',{status:'clear',reason:'desync'}],['god mode',{status:'clear',reason:'god'}],['AFK seat',{status:'clear',reason:'afk'}],
  ['disagreement',{status:'abort',reason:'disagree'}],['wipe',{status:'wipe'}]]){
  await check('a match the hub did not accept ('+name+') saves nothing',async()=>{
    const {page}=await clearOnline({width:960,height:540},1);
    await deliver(page,OP.OUTCOME,{...outcome,rewards:{tickets:0,relics:[]}});
    assert.deepEqual(await saved(page),{account:nothing,device:nothing});
    await page.close();
  });
}
await check('a match left before the hub answered saves nothing, then or later',async()=>{
  const {page}=await clearOnline({width:960,height:540},1);
  await page.click('#start');await page.waitForFunction(()=>mode==='title');
  await deliver(page,OP.OUTCOME,accept);
  assert.deepEqual(await saved(page),{account:nothing,device:nothing});
  await page.close();
});
await browser.close();server.close();
console.log(JSON.stringify({status:problems.length?'failed':'passed',kind:'coop-clear-browser',problems}));
if(problems.length)process.exitCode=1;
