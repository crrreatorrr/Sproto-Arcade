#!/usr/bin/env node
// Signing in from the game, the import question, an ended session and The Remote, in real Chromium
// with the real pages and the real hub SDK. The SDK's HTTP calls go to its own mock hub here.
//  1. Offline: the bar offers Sign in. During a run it asks first. The hub sends the player back
//     through index.html, and nothing of the ticket stays in the address.
//  2. The import question: only on the title menu, deaf for its first half second, "Ask me later" has the
//     focus, an account name is shown as text, and the answer is said.
//  3. It never opens over a run, and closes unanswered when one starts.
//  4. A signed-out session: the words of the SDK, the clear is kept, Sign in brings it all back.
//  5. The Remote is called earned only after the hub shows it.
//  6. A browser that refuses localStorage: Sign in asks first once something is won, on every screen that has it.
//     Tickets the SDK still holds are not called lost, and they are paid after signing in.
//  7. From file:// there is no Sign in, and no Items tab that asks for it.
//  8. Not in the pages: the mock.
// Skips itself while the vendored SDK is older than 0.17.0. Before that:
//   HUB_SDK_PREVIEW=<folder with hub-sdk.iife.js and hub-mock.iife.js> [SHOTS=<folder>] node qa/shared-account-browser.mjs
import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {root,playwright} from './story-browser.mjs';
const {shared,SDK_FILE,GAME}=createRequire(import.meta.url)('../runtime/fixtures/hub-page.js');
const world=shared();
if(!world){console.log(JSON.stringify({status:'skipped',kind:'shared-account-browser',reason:'the vendored hub SDK is older than 0.17.0'}));process.exit(0);}
const TYPES={'.css':'text/css','.woff2':'font/woff2','.html':'text/html','.js':'text/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml'};
const NAME='<b>kenji</b>';
let hub;
const requested=new Set();
const newHub=()=>{hub=world.Mock.createMockHub({player:{id:'kenji',name:NAME}});};
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://x'),json=(status,body)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body));};
  requested.add(url.pathname);
  if(url.pathname.startsWith('/v2/')){
    let text='';for await(const part of req)text+=part;
    const body=text?JSON.parse(text):{};
    try{
      if(url.pathname==='/v2/account/authenticate/custom'){const auth=await hub.client.authenticateCustom(body.id,url.searchParams.get('create')==='true',body.vars);return json(200,{token:auth.token,refresh_token:auth.refreshToken});}
      if(url.pathname==='/v2/account/session/refresh'){const auth=await hub.client.sessionRefresh(body.token);return json(200,{token:auth.token,refresh_token:auth.refreshToken});}
      return json(200,await hub.client.rpc(decodeURIComponent(url.pathname.slice('/v2/rpc/'.length)),body,{token:(req.headers.authorization??'').replace('Bearer ','')}));
    }catch(e){return e.status?json(e.status,{error:e.code,message:e.message}):json(200,{error:e.code??'rpc_failed',message:e.message,...e.details});}
  }
  // The key is not checked here. The address is what a visit from the hub is recognised by.
  if(url.pathname==='/hub-config.js'){res.writeHead(200,{'content-type':'text/javascript'});res.end('window.SPROTO_ARCADE_HUB={serverUrl:"",serverKey:"test-key",hubUrl:'+JSON.stringify(plaza+'/hub/')+'};');return;}
  const file=path.join(root,decodeURIComponent(url.pathname));
  if(!file.startsWith(root)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream','cache-control':'no-store'});
  fs.createReadStream(url.pathname.endsWith('/hub-sdk.iife.js')?SDK_FILE:file).pipe(res);
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+server.address().port;
// The plaza is a site of its own, as it is live: one link back to the game, set by the test.
const plazaServer=http.createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html','referrer-policy':'strict-origin-when-cross-origin'});res.end('<title>hub</title><a id="back" href="/">back</a>');});
await new Promise(ok=>plazaServer.listen(0,'127.0.0.1',ok));
const plaza='http://127.0.0.1:'+plazaServer.address().port;
const browser=await playwright().chromium.launch({args:['--mute-audio']});
const shot=async(page,name)=>{if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,name+'.png')});};
const until=async(what,test)=>{for(let n=0;n<200;n++){if(await test())return;await new Promise(ok=>setTimeout(ok,50));}throw Error('timed out: '+what);};
const loaded=async page=>{await page.waitForFunction(()=>window.ArcadeHub&&!document.getElementById('start').disabled,null,{timeout:120000});await page.evaluate(()=>ArcadeHub.ready);};
const bar=page=>page.textContent('#hub-status');
const asked=page=>page.evaluate(()=>{const el=document.getElementById('hub-import');return Boolean(el&&!el.hidden);});
async function tab(size={width:1280,height:800},device){
  const context=device??await browser.newContext({viewport:size}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(()=>{try{localStorage.setItem('sproto-arcade-coach-v1','1');}catch{}});
  // A controller, as in menus-browser.mjs: __pad(['UP']) holds, __pad([]) releases, __pad(null) unplugs.
  await page.addInitScript(()=>{const N={A:0,UP:12,DOWN:13,LEFT:14,RIGHT:15};let pad=null;
    window.__pad=down=>{if(down===null){pad=null;return;}const buttons=Array.from({length:17},()=>({pressed:false,value:0}));for(const n of down)buttons[N[n]]={pressed:true,value:1};
      pad={index:0,id:'QA pad (STANDARD GAMEPAD)',mapping:'standard',connected:true,timestamp:performance.now(),buttons,axes:[0,0,0,0]};};
    navigator.getGamepads=()=>[pad,null,null,null];});
  return {page,errors,context};
}
/** From the hub page, the way a player goes: a click on a link, so the browser sends the referrer. */
async function fromHub(page,fragment){
  if(!page.url().startsWith(plaza))await page.goto(plaza+'/hub/');
  await page.evaluate(href=>{document.getElementById('back').setAttribute('href',href);},origin+'/index.html'+fragment);
  await page.click('#back');
  await page.waitForURL(/\/legacy\.html/);
  await loaded(page);
}
const results=[];
try{
  { // 1 and 2.
    newHub();
    const {page,errors,context}=await tab();
    await page.goto(origin+'/legacy.html');await loaded(page);
    assert.match(await bar(page),/^Not signed in · progress is saved on this device$/);
    assert.equal(await page.textContent('#hub-signin'),'Sign in');
    assert.equal(await page.isVisible('#hub-signin'),true,'on the title menu');
    // Without a pointer: the D-pad reaches it, and A presses it.
    const pad=async name=>{for(const down of [[name],[]]){await page.evaluate(d=>window.__pad(d),down);await page.waitForTimeout(80);}};
    await page.evaluate(()=>{window.__pressed=0;document.getElementById('hub-signin').addEventListener('click',e=>{window.__pressed++;e.stopPropagation();},{once:true});});
    for(let n=0;n<12&&await page.evaluate(()=>document.activeElement.id)!=='hub-signin';n++)await pad(n%4===3?'RIGHT':'UP');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'hub-signin','the D-pad gets there');
    await pad('A');
    assert.equal(await page.evaluate(()=>window.__pressed),1);
    await page.evaluate(()=>window.__pad(null));
    assert.equal(await page.isVisible('#hub-return'),false);
    await shot(page,'1-offline');
    // Only looked at so far: the title screen has noted that by itself, and it is nothing to add to an account.
    assert.equal(await page.evaluate(()=>Boolean(ArcadeHub.state.save.story)),true);
    assert.equal(await page.evaluate(()=>ArcadeProgress.IMPORT.from(ArcadeHub.state.save,ArcadeProgress.empty())),null);
    await page.evaluate(()=>{godMode=false;begin(1,false,1);clearLevel();});
    await page.reload();await loaded(page);
    await page.click('#start');await page.waitForFunction(()=>mode==='play',null,{timeout:120000});
    await page.evaluate(()=>{document.getElementById('hub-signin').click();}); // out of sight during play, and still safe
    await page.waitForFunction(()=>[...document.querySelectorAll('.menu-panel')].some(p=>!p.hidden));
    assert.equal(await page.evaluate(()=>mode),'paused','the run waits meanwhile');
    assert.match(await page.evaluate(()=>[...document.querySelectorAll('.menu-panel')].find(p=>!p.hidden).textContent),/Go to the hub to sign in\? This run ends and its progress is lost\./);
    assert.equal(new URL(page.url()).pathname,'/legacy.html','a run is never left without a yes');
    await shot(page,'2-signin-during-run');
    await page.keyboard.press('Escape');
    await page.goto(origin+'/legacy.html?quality=low');await loaded(page);
    await page.click('#hub-signin');
    await page.waitForURL(/\/hub\/#signin=sproto-arcade&state=/);
    const fragment=await hub.signIn(page.url());
    await fromHub(page,fragment);
    assert.equal(new URL(page.url()).search,'?quality=low','back at the address the player left');
    assert.equal(new URL(page.url()).hash,'');
    assert.equal(await page.evaluate(()=>JSON.stringify([...Array(sessionStorage.length).keys()].map(i=>sessionStorage.key(i)).filter(k=>/referrer|signin/.test(k)))),'[]');
    await page.waitForFunction(()=>ArcadeHub.state.status==='online');
    assert.match(await bar(page),/^Hub signed in as <b>kenji<\/b> · progress saves to your account · Tickets 0/,'the name is text');
    await page.waitForFunction(()=>{const el=document.getElementById('hub-import');return el&&!el.hidden;},null,{timeout:15000});
    // Within the first half second nothing answers it.
    await page.evaluate(()=>{for(const id of ['hub-import-yes','hub-import-no','hub-import-later'])document.getElementById(id).click();for(const key of ['Enter','Escape',' '])document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,code:key,bubbles:true,cancelable:true}));});
    assert.equal(await asked(page),true);
    assert.equal(await page.textContent('#hub-import-text'),world.SDK.IMPORT_TEXT.question({accountName:NAME,summary:['1 level','1 Sproto','story progress']}));
    assert.equal(await page.evaluate(()=>document.activeElement.id),'hub-import-later');
    assert.equal(await page.evaluate(()=>document.querySelectorAll('#hub-import-text b,#hub-status b b').length),0);
    await shot(page,'3-import');
    await page.waitForTimeout(600);
    await page.click('#hub-import-yes');
    await page.waitForFunction(text=>document.getElementById('hub-import-text').textContent===text,world.SDK.IMPORT_TEXT.imported);
    await shot(page,'4-import-done');
    assert.deepEqual(hub.player().save(GAME).data.cleared,[1]);
    await page.waitForTimeout(600);await page.click('#hub-import-later');
    assert.equal(await asked(page),false);
    await page.reload();await loaded(page);await page.waitForTimeout(1500);
    assert.equal(await asked(page),false,'asked once');
    assert.deepEqual(errors,[]);results.push('sign-in and import');await context.close();
  }
  { // 3.
    newHub();
    const {page,errors,context}=await tab();
    await page.goto(origin+'/legacy.html');await loaded(page);
    await page.evaluate(()=>{godMode=false;begin(1,false,1);clearLevel();});
    await fromHub(page,await hub.enter(GAME));
    await page.waitForFunction(()=>ArcadeHub.state.importOffer,null,{timeout:15000});
    await page.waitForFunction(()=>{const el=document.getElementById('hub-import');return el&&!el.hidden;});
    await page.evaluate(()=>begin(0));
    await page.waitForFunction(()=>mode==='play',null,{timeout:120000});
    assert.equal(await asked(page),false,'a run closes the question');
    assert.equal(await page.evaluate(()=>Boolean(ArcadeHub.state.importOffer)),true,'and it stays unanswered');
    await page.waitForTimeout(1200);
    assert.equal(await asked(page),false,'nothing opens during play');
    await page.evaluate(()=>returnToTitle());
    await page.waitForFunction(()=>!document.getElementById('hub-import').hidden,null,{timeout:15000});
    results.push('never during play');
    assert.deepEqual(errors,[]);await context.close();
  }
  { // 4.
    newHub();
    const {page,errors,context}=await tab({width:960,height:540});
    await fromHub(page,await hub.enter(GAME));
    await page.waitForFunction(()=>ArcadeHub.state.status==='online');
    await page.evaluate(()=>{godMode=false;begin(2,false,1);clearLevel();});
    await until('the first clear is paid',()=>hub.player().tickets[GAME]===20);
    await hub.plaza().rpc('account.sign_out');
    await page.evaluate(()=>{begin(3,false,1);clearLevel();});
    await page.waitForFunction(()=>ArcadeHub.state.status==='ended',null,{timeout:15000});
    await until('the words',async()=>(await bar(page)).startsWith(world.SDK.SESSION_ENDED_TEXT.device));
    assert.match(await page.textContent('#description'),/20 Tickets are not paid yet\. They are kept and sent when you sign in again\./);
    assert.equal(await page.textContent('#hub-signin'),'Sign in');
    await shot(page,'5-ended');
    await page.click('#hub-signin');
    await until('the way out',async()=>{if(/#signin=/.test(page.url()))return true;const yes=page.locator('.menu-panel:not([hidden]) button').first();if(await yes.count())await yes.click().catch(()=>{});return false;});
    await fromHub(page,await hub.signIn(page.url()));
    await until('both clears are paid once',()=>hub.player().tickets[GAME]===40);
    assert.deepEqual(await page.evaluate(()=>[...ArcadeHub.state.save.cleared]),[2,3]);
    assert.deepEqual(errors,[]);results.push('signed out and back');await context.close();
  }
  { // 5.
    newHub();
    const {page,errors,context}=await tab();
    await fromHub(page,await hub.enter(GAME));
    await page.waitForFunction(()=>ArcadeHub.state.status==='online');
    assert.doesNotMatch(await bar(page),/The Remote/);
    await page.evaluate(()=>ArcadeHub.recordStory({flags:{got_remote:true}}));
    await page.waitForFunction(()=>/You earned The Remote\./.test(document.getElementById('hub-status').textContent),null,{timeout:15000});
    assert.ok(hub.player().items.includes('arc_the_remote'));
    await shot(page,'6-remote');
    assert.deepEqual(errors,[]);results.push('The Remote');await context.close();
  }
  // 6. Only localStorage refuses, as a full one does: the way to the hub and back needs sessionStorage.
  const refuse=()=>{const set=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(this===window.localStorage)throw new DOMException('full','QuotaExceededError');return set.call(this,key,value);};};
  const panel=page=>page.evaluate(()=>{const p=[...document.querySelectorAll('.menu-panel')].find(el=>!el.hidden);return p?{title:p.querySelector('h2').textContent,text:p.querySelector('p').textContent,buttons:[...p.querySelectorAll('button')].map(b=>b.textContent),at:document.activeElement.textContent}:null;});
  const LOSES='This browser could not store something you won on this page. It is lost when you go.';
  for(const at of ['title menu','stage selection','clear screen','a run']){
    newHub();
    const {page,errors,context}=await tab();
    await page.addInitScript(refuse);
    await page.goto(origin+'/legacy.html?menu=home');await loaded(page);
    assert.match(await bar(page),/^Not signed in · this browser does not keep progress · sign in first, and your account keeps it$/);
    await page.evaluate(()=>{godMode=false;begin(3,false,1);clearLevel();});
    if(at==='title menu'||at==='stage selection')await page.evaluate(()=>returnToTitle());
    if(at==='stage selection')await page.click('.pixel-bar [data-action="story"]');
    if(at==='a run'){await page.evaluate(()=>begin(4));await page.waitForFunction(()=>mode==='play',null,{timeout:120000});}
    assert.match(await bar(page),/ · what you won here is lost when you leave, also to sign in$/,at);
    const press=()=>at==='a run'?page.evaluate(()=>document.getElementById('hub-signin').click()):page.click('#hub-signin');
    await press();
    await page.waitForTimeout(500);
    assert.equal(new URL(page.url()).pathname,'/legacy.html',at+': not left without a yes');
    assert.deepEqual(await panel(page),at==='a run'?{title:'Leave this run?',text:'Go to the hub to sign in? This run ends and its progress is lost. '+LOSES,buttons:['Leave run','Stay'],at:'Stay'}
      :{title:'Go to the hub to sign in?',text:LOSES,buttons:['Go to the hub','Stay'],at:'Stay'},at);
    await shot(page,'8-asks-'+at.replace(/ /g,'-'));
    await page.click('#menu-confirm-no');
    assert.equal(await panel(page),null);
    assert.deepEqual(await page.evaluate(()=>[...ArcadeHub.state.save.cleared]),[3],at+': still there');
    await press();await page.click('#menu-confirm-yes');
    await page.waitForURL(/\/hub\/#signin=sproto-arcade&state=/);
    assert.deepEqual(errors,[]);await context.close();
  }
  { // Nothing won, nothing asked.
    newHub();
    const {page,context}=await tab();
    await page.addInitScript(refuse);
    await page.goto(origin+'/legacy.html?menu=home');await loaded(page);
    await page.click('#hub-signin');
    await page.waitForURL(/\/hub\/#signin=sproto-arcade&state=/);
    results.push('storage refused: asks before leaving');await context.close();
  }
  { // The session ends. The first clear after it still goes to the SDK, the second one never does.
    newHub();
    const {page,errors,context}=await tab();
    await page.addInitScript(refuse);
    await fromHub(page,await hub.enter(GAME));
    await page.waitForFunction(()=>ArcadeHub.state.status==='online');
    await hub.plaza().rpc('account.sign_out');
    await page.evaluate(()=>{godMode=false;begin(2,false,1);clearLevel();});
    await page.waitForFunction(()=>ArcadeHub.sessionEnded(),null,{timeout:15000});
    await until('the words',async()=>/not paid yet/.test(await page.textContent('#description')));
    assert.match(await page.textContent('#description'),/20 Tickets are not paid yet\. Sign in again to have them sent\. This browser may not keep them\./);
    await page.evaluate(()=>{begin(3,false,1);clearLevel();});
    assert.match(await page.textContent('#description'),/20 Tickets are not paid yet\. This browser does not keep them: they are lost when you leave this page, also to sign in\./);
    await page.click('#hub-signin');
    assert.equal((await panel(page))?.text,LOSES);
    await page.click('#menu-confirm-yes');await page.waitForURL(/#signin=/);
    await fromHub(page,await hub.signIn(page.url()));
    await until('what the SDK held is paid',()=>hub.player().tickets[GAME]>0);
    await page.waitForTimeout(1500);
    assert.equal(hub.player().tickets[GAME],20,'and only that');
    assert.deepEqual(errors,[]);results.push('storage refused: the words are true');await context.close();
  }
  { // 7. This page has the SDK that is tested here, too.
    const {page,errors,context}=await tab();
    await page.route(/hub-sdk\.iife\.js/,route=>route.fulfill({contentType:'text/javascript',body:fs.readFileSync(SDK_FILE,'utf8')}));
    await page.goto(pathToFileURL(path.join(root,'legacy.html')).href+'?menu=home');await loaded(page);
    assert.equal(await page.evaluate(()=>typeof HubSDK.beginHubVisit+' '+ArcadeHub.canSignIn()),'function false');
    await page.click('.pixel-bar [data-action="settings"]');
    assert.deepEqual(await page.locator('[data-tab]').allTextContents(),['Audio','Controls','Display']);
    assert.deepEqual(errors,[]);results.push('from disk');await context.close();
  }
  { // Guest and phone size, for the look of the bar.
    hub=world.Mock.createMockHub({player:{id:'g',guest:true}});
    const {page,errors,context}=await tab({width:812,height:375});
    await fromHub(page,await hub.enter(GAME));
    await page.waitForFunction(()=>ArcadeHub.state.status==='online');
    assert.match(await bar(page),/^Hub guest · create an account to keep your progress on every device/);
    assert.equal(await page.textContent('#hub-signin'),'Create account');
    await shot(page,'7-guest-small');
    assert.deepEqual(errors,[]);results.push('guest');await context.close();
  }
  { // index.html on its way to the story leaves the one-time ticket alone, however long the story page takes.
    newHub();
    const {page,context}=await tab();
    const usesHub=async()=>{await page.goto(origin+'/index.html');return page.evaluate(async()=>Boolean(await ArcadeFeedback.sdk()));};
    assert.equal(await usesHub(),true);
    await page.addInitScript(()=>{window.SPROTO_ARCADE_FORWARDING=true;});
    assert.equal(await usesHub(),false);
    results.push('one page uses the ticket');await context.close();
  }
  assert.equal([...requested].some(name=>/mock/.test(name)),false,'no page asks for the mock');
  console.log(JSON.stringify({status:'passed',kind:'shared-account-browser',results}));
}finally{await browser.close();server.close();plazaServer.close();}
