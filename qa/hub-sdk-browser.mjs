#!/usr/bin/env node
// The vendored hub SDK, unmodified, against a small stand-in for the hub's HTTP API, in real
// Chromium. hub-link-browser.mjs and feedback-browser.mjs swap createHubSdk for a stub; here every
// request goes out and is answered the way the server does it (idempotency keys, save versions).
//  1. Sign-in with a ticket, a clear paid once although its answer was lost, one save on exit.
//  2. A hub that is down for a moment keeps the ticket, and a reload signs in with it.
//  3. An IndexedDB that never answers does not hold up sign-in or a reward (SDK 0.16.1).
//  4. A note from the feedback window reaches the hub.
//  5. No hub at all: a guest plays and keeps progress in this browser, and nothing is requested.
//   node qa/hub-sdk-browser.mjs [root]
import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import assert from 'node:assert/strict';
import {root,playwright} from './story-browser.mjs';
const TYPES={'.css':'text/css','.woff2':'font/woff2','.html':'text/html','.js':'text/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml'};
const b64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
function newHub(){
  return {calls:[],paid:new Map(),balance:40,relics:[],save:null,version:0,used:new Set(),loseEarns:0,down:false,notes:[]};
}
let hub=newHub();
const token=()=>`${b64({alg:'none'})}.${b64({uid:'p1',usn:'p1',exp:Math.floor(Date.now()/1000)+7200,vrs:{scope:'game',game:'sproto-arcade',sid:'s1',ranked:'false'}})}.x`;
const save=()=>hub.save?{data:hub.save,updatedAt:hub.version,version:'v'+hub.version}:{data:null,updatedAt:0};
/** Runs a write once per idempotency key; the same key gets the stored answer again. */
const once=(key,run)=>{assert.ok(key,'a write carries its key');if(!hub.paid.has(key))hub.paid.set(key,run());return hub.paid.get(key);};
const RPC={
  'profile.get':()=>({playerId:'p1',username:'p1',relics:hub.relics,effects:{},ticketsCapLeft:200,serverTime:Date.now()}),
  'tickets.balance':()=>({balance:hub.balance,sessionCapLeft:200,dailyCapLeft:1000,serverTime:Date.now()}),
  'tickets.earn':body=>once(body.key,()=>({balance:hub.balance+=body.amount,capped:false})),
  'session.event':body=>once(body.key,()=>{hub.relics=['breakwater_coin'];return {granted:'breakwater_coin'};}),
  'save.get':save,
  'save.put':body=>{
    if(body.ifVersion!==undefined&&body.ifVersion!==(hub.save?'v'+hub.version:''))return {error:'save_conflict',message:'changed',status:409,...save()};
    hub.save=body.data;hub.version++;return save();
  },
  'feedback.can':()=>({ok:true,username:'p1'}),
  'feedback.submit':body=>{hub.notes.push(body);return {id:'ARCADE-0001'};},
  'session.close':()=>({ok:true}),
};
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://x');
  const json=(status,body)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body));};
  if(url.pathname.startsWith('/v2/')){
    let text='';for await(const part of req)text+=part;
    const body=text?JSON.parse(text):{},name=url.pathname.startsWith('/v2/rpc/')?decodeURIComponent(url.pathname.slice(8)):url.pathname;
    hub.calls.push([name,body]);
    if(hub.down)return json(503,{message:'down'});
    if(name==='/v2/account/authenticate/custom'){
      if(hub.used.has(body.id))return json(401,{message:'refused'});
      hub.used.add(body.id);return json(200,{token:token(),refresh_token:token()});
    }
    if(!RPC[name])return json(404,{message:'no such rpc '+name});
    const answer=RPC[name](body);
    // The hub paid, but the answer is cut off (a dropped socket alone would be resent by Chromium itself).
    if(name==='tickets.earn'&&hub.loseEarns>0){hub.loseEarns--;res.writeHead(200,{'content-type':'application/json','content-length':'99'});res.write('{');setTimeout(()=>req.socket.destroy(),50);return;}
    return json(200,answer);
  }
  if(url.pathname==='/hub/'){res.writeHead(200,{'content-type':'text/html'});res.end('<title>hub</title>');return;}
  const file=path.join(root,decodeURIComponent(url.pathname));
  if(!file.startsWith(root)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await playwright().chromium.launch({args:['--mute-audio']});
const count=name=>hub.calls.filter(c=>c[0]===name).length;
const until=async(what,test)=>{for(let n=0;n<200;n++){if(test())return;await new Promise(ok=>setTimeout(ok,50));}throw Error('timed out: '+what);};
async function visit(hash,init){
  const page=await(await browser.newContext({viewport:{width:1280,height:900}})).newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(()=>{try{localStorage.setItem('sproto-arcade-coach-v1','1');}catch{}});
  if(init)await page.addInitScript(init);
  await page.goto(origin+'/legacy.html'+hash);await ready(page);
  return {page,errors};
}
const ready=async page=>{await page.waitForFunction(()=>!document.getElementById('start').disabled,null,{timeout:120000});await page.waitForFunction(()=>ArcadeHub.state.status!=='connecting',null,{timeout:30000});await page.evaluate(()=>ArcadeHub.ready);};
const clear=(page,level)=>page.evaluate(level=>{godMode=false;begin(level);clearLevel();},level);
const state=page=>page.evaluate(()=>({status:ArcadeHub.state.status,tickets:ArcadeHub.state.tickets,cleared:ArcadeHub.state.save.cleared,relics:ArcadeHub.state.relics,last:ArcadeHub.state.lastClear?.status,hash:location.hash}));
try{
  { // 1. Ticket, one payment, one save on exit.
    const {page,errors}=await visit('#t=ticket-1');
    assert.deepEqual(await state(page),{status:'online',tickets:40,cleared:[],relics:[],last:undefined,hash:''});
    hub.loseEarns=1;await clear(page,0);
    await page.waitForFunction(()=>ArcadeHub.state.lastClear?.status==='queued',null,{timeout:30000});
    assert.deepEqual((await state(page)).relics,['breakwater_coin']);
    await until('the clear is saved',()=>hub.save?.cleared?.includes(0));
    await page.reload();await ready(page);
    assert.equal((await state(page)).status,'online','a reload keeps the visit');
    await until('the reward is sent again',()=>count('tickets.earn')>=2);
    await page.waitForFunction(()=>localStorage.getItem('sproto-arcade-hub-pending-v1:p1')===null,null,{timeout:10000});
    assert.equal(new Set(hub.calls.filter(c=>c[0]==='tickets.earn').map(c=>c[1].key)).size,1,'the retry uses the same key');
    assert.equal(hub.balance,60,'one clear pays 20 Tickets once');
    const before=count('save.put');
    await page.evaluate(()=>{godMode=true;begin(3);clearLevel();ArcadeHub.exit();});
    await page.waitForURL(/\/hub\/#from=sproto-arcade$/,{timeout:10000});
    await until('the visit is closed',()=>count('session.close')===1);
    await page.waitForTimeout(500);
    assert.deepEqual(hub.save.cleared,[0,3],'the last clear is in the cloud save');
    assert.equal(count('save.put')-before,1,'leaving sends one save');
    assert.equal(hub.balance,60);assert.deepEqual(errors,[]);await page.context().close();
  }
  { // 2. The hub is down while the ticket is redeemed.
    hub=newHub();hub.down=true;
    const {page,errors}=await visit('#t=ticket-2');
    assert.deepEqual([(await state(page)).status,(await state(page)).hash],['error','#t=ticket-2'],'the ticket stays in the address');
    hub.down=false;await page.reload();await ready(page);
    assert.deepEqual([(await state(page)).status,(await state(page)).hash],['online','']);
    assert.deepEqual(errors,[]);await page.context().close();
  }
  { // 3. IndexedDB neither opens nor fails.
    hub=newHub();
    const {page,errors}=await visit('#t=ticket-3',()=>{IDBFactory.prototype.open=()=>({});});
    assert.equal((await state(page)).status,'online');
    await clear(page,1);
    await page.waitForFunction(()=>ArcadeHub.state.lastClear?.status==='paid',null,{timeout:15000});
    assert.equal(hub.balance,60);assert.equal(count('tickets.earn'),1);
    assert.deepEqual(errors,[]);await page.context().close();
  }
  { // 4. Feedback.
    hub=newHub();
    const {page,errors}=await visit('#t=ticket-4');
    await page.evaluate(()=>ArcadeFeedback.ready);await page.click('#start');await page.waitForFunction(()=>mode==='play'&&time>30,null,{timeout:120000});
    await page.evaluate(()=>ArcadeFeedback.open());await page.waitForFunction(()=>ArcadeFeedback.isOpen());
    // Send is off while the window checks the sign-in.
    await page.waitForFunction(()=>document.querySelector('[data-hub-feedback]').shadowRoot.querySelector('.btn.primary')?.disabled===false,null,{timeout:5000});
    await page.keyboard.press('Digit1');await page.keyboard.press('Enter');
    await until('the note arrives',()=>hub.notes.length===1);
    await page.waitForFunction(()=>!ArcadeFeedback.isOpen()&&mode==='play',null,{timeout:5000});
    assert.equal(hub.notes[0].meta.level,'01 Tidebreak Marina');
    assert.deepEqual(errors,[]);await page.context().close();
  }
  { // 5. Guest.
    hub=newHub();
    const {page,errors}=await visit('');
    await clear(page,1);await page.reload();await ready(page);
    const guest=await state(page);assert.deepEqual([guest.status,guest.cleared],['offline',[1]]);
    assert.deepEqual(hub.calls,[],'a guest page asks the hub for nothing');
    assert.deepEqual(errors,[]);await page.context().close();
  }
  console.log(JSON.stringify({status:'passed',kind:'hub-sdk-browser',sdk:JSON.parse(fs.readFileSync(path.join(root,'vendor/hub-sdk/package.json'),'utf8')).version,cases:5}));
}finally{await browser.close();server.close();server.closeAllConnections?.();}
