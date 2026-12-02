/* ARC-DEC-01: hub-link.js splits a clear into recordLocalClear (progress and unlocks, every clear,
 * offline too; the SDK progress store syncs it to the account's cloud save) and reportHubClear
 * (first-boss Relic, plus Tickets for full runs). Runs the real story-progress.js, hub-link.js and
 * vendored SDK bundle; only createHubSdk is a fake that logs every call it receives. */
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const settle=()=>new Promise(r=>setTimeout(r,0));

function page({online,earn,balance=0,event}){
  const items=new Map(),calls=[];let cloud={data:null,updatedAt:0};
  const localStorage={getItem:k=>items.has(k)?items.get(k):null,setItem:(k,v)=>{items.set(k,String(v));},removeItem:k=>items.delete(k)};
  const sdk={
    async init(game){calls.push(['init',game]);return{playerId:'p1',relics:[]};},
    // Like the real SDK (0.12.0): exit() ends the session, and an earn without one answers
    // {balance:0, capped:false, ok:false, reason:'no_session'} unsent.
    getSession:()=>sdk.exited?null:{token:'t'},
    async loadSave(){calls.push(['loadSave']);return cloud;},
    async writeSave(data){calls.push(['writeSave',data]);cloud={data:JSON.parse(JSON.stringify(data)),updatedAt:1};return cloud;},
    async getTicketBalance(){calls.push(['getTicketBalance']);return{balance};},
    async earnTickets(amount,reason,key){if(sdk.exited)return{balance:0,capped:false,ok:false,reason:'no_session'};calls.push(['earnTickets',amount,reason,key]);if(earn)return earn(amount,reason,key);return{balance:amount};},
    async reportEvent(name,data,key){calls.push(['reportEvent',name,data,key]);if(event)return event(name,data,key);return{};},
    exit(){calls.push(['exit']);sdk.exited=true;},
  };
  const ctx=vm.createContext({localStorage,sessionStorage:null,location:{hostname:'localhost',protocol:'http:',port:'',search:'',hash:online?'#t=x':''},
    console,setTimeout,clearTimeout,TextEncoder,TextDecoder,URL,URLSearchParams,Date,JSON,Promise,crypto:{randomUUID:()=>'u'+calls.length}});
  ctx.window=ctx;
  if(online){
    vm.runInContext(fs.readFileSync(path.join(root,'vendor/hub-sdk/dist/hub-sdk.iife.js'),'utf8')+';window.HubSDK=HubSDK;',ctx,{filename:'hub-sdk.iife.js'});
    ctx.HubSDK=Object.assign({},ctx.HubSDK,{createHubSdk:()=>sdk});
  }
  for(const f of ['story-progress.js','hub-link.js'])vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),ctx,{filename:f});
  return {hub:ctx.ArcadeHub,P:ctx.ArcadeProgress,items,calls};
}
// Level index 1 opens a Sproto (morelight); read it from the real unlock table.
const plain=v=>JSON.parse(JSON.stringify(v));
const accountKey='sproto-arcade-story-v1@p1';
const hubCalls=c=>c[0]!=='loadSave';

(async()=>{
  // Online, phase-2 checkpoint clear: progress and unlocks saved for the account, no hub events.
  {
    const {hub,P,items,calls}=page({online:true});
    await hub.ready;await settle();
    assert.equal(hub.state.status,'online');
    const expected=Object.entries(P.UNLOCKS).filter(([,r])=>r.level===1).map(([id])=>id);
    assert.ok(expected.length,'level index 1 opens at least one Sproto');
    assert.equal(typeof hub.levelCleared,'undefined','the combined levelCleared is gone');
    const before=calls.length;
    const opened=hub.recordLocalClear(1);
    hub.reportHubClear(1,false,null,{checkpoint:true});
    await settle();await settle();
    assert.deepEqual(plain(opened),expected,'checkpoint clear returns the Sprotos it opened');
    assert.deepEqual(plain(hub.state.save.cleared),[1]);
    const stored=JSON.parse(items.get(accountKey));
    assert.deepEqual(stored.cleared,[1],'checkpoint clear is stored in the account\'s local copy');
    for(const id of expected)assert.ok(stored.unlocked.includes(id)&&hub.isUnlocked(id),'unlock '+id+' saved locally');
    assert.deepEqual(calls.slice(before),[],'a later boss checkpoint reports no event or Tickets');
    await hub.progress.flush();
    assert.deepEqual(calls.slice(before).filter(hubCalls).map(c=>c[0]),['writeSave'],'its progress still reaches the cloud save');
    assert.equal(hub.state.lastReplay,null,'checkpoint clear claims no replay');
    // A second checkpoint clear of the same level opens nothing new.
    assert.deepEqual(plain(hub.recordLocalClear(1)),[]);
  }
  // A phase-2 retry of the first boss still reports the Coin, even after a previous clear.
  {
    const {hub,calls}=page({online:true});
    await hub.ready;
    hub.recordLocalClear(0);
    const before=calls.length;
    hub.recordLocalClear(0);
    hub.reportHubClear(0,false,null,{checkpoint:true});
    await settle();
    const sent=calls.slice(before).filter(c=>c[0]==='reportEvent'||c[0]==='earnTickets');
    assert.deepEqual(sent.map(c=>c[0]),['reportEvent']);
    assert.equal(sent[0][1],'arcade.boss_defeated');
    assert.deepEqual(plain(sent[0][2]),{boss:'bront'});
  }
  // Online, full clear of level 0 without god mode: progress plus Relic report, Tickets and cloud save.
  {
    const {hub,items,P,calls}=page({online:true});
    await hub.ready;await settle();
    const before=calls.length,replay={schema:1,inputs:'x',claimed:{stage:1}};
    const opened=hub.recordLocalClear(0);hub.reportHubClear(0,false,replay);
    for(let i=0;i<5;i++)await settle();
    await hub.progress.flush();
    assert.deepEqual(plain(opened),[],'level 0 opens no Sproto');
    assert.deepEqual(JSON.parse(items.get(accountKey)).cleared,[0]);
    const sent=calls.slice(before).filter(hubCalls).map(c=>c[0]);
    assert.deepEqual(sent,['reportEvent','earnTickets','writeSave'],'full clear sends the Relic report, the Tickets and the cloud save');
    assert.equal(calls.find(c=>c[0]==='earnTickets')[1],hub.TICKETS_PER_CLEAR);
    assert.equal(calls.find(c=>c[0]==='reportEvent')[2].replay.claimed.kind,'boss');
    assert.equal(hub.state.lastReplay.claimed.kind,'clear');
    assert.deepEqual(plain(calls.find(c=>c[0]==='writeSave')[1].cleared),[0]);
  }
  // God-mode full clear of level index 1: no Tickets, cloud save only. Redkev (index 12) and Sprotel Bitcoin (index 13) earn Tickets like the rest.
  {
    const {hub,calls}=page({online:true});
    await hub.ready;await settle();
    let before=calls.length;
    hub.recordLocalClear(1);hub.reportHubClear(1,true,null);
    for(let i=0;i<5;i++)await settle();
    await hub.progress.flush();
    assert.deepEqual(calls.slice(before).filter(hubCalls).map(c=>c[0]),['writeSave'],'god clear earns no Tickets');
    before=calls.length;
    hub.recordLocalClear(12);hub.reportHubClear(12,false,{schema:1});
    for(let i=0;i<5;i++)await settle();
    await hub.progress.flush();
    assert.deepEqual(calls.slice(before).filter(hubCalls).map(c=>c[0]),['earnTickets','writeSave'],'Redkev (index 12) earns arcade_clear Tickets');
    assert.ok(hub.state.save.cleared.includes(12),'Redkev clear saved locally at index 12');
    before=calls.length;
    hub.recordLocalClear(13);hub.reportHubClear(13,false,{schema:1});
    for(let i=0;i<5;i++)await settle();
    await hub.progress.flush();
    assert.deepEqual(calls.slice(before).filter(hubCalls).map(c=>c[0]),['earnTickets','writeSave'],'Sprotel Bitcoin (index 13) earns arcade_clear Tickets');
    before=calls.length;
    hub.reportHubClear(14,false,{schema:1});
    for(let i=0;i<5;i++)await settle();
    assert.deepEqual(calls.slice(before).filter(hubCalls).map(c=>c[0]).filter(n=>n==='earnTickets'),[],'an index past the campaign earns nothing');
  }
  // The hub refuses a clear's Tickets at its session or daily cap (game.take_ticket_credit answers
  // an error, never a partial credit). The row is dropped, the balance stays what the server last
  // said, and the hub bar says why that clear paid nothing.
  for(const [code,said] of [['session_ticket_cap',/this hub visit/],['daily_ticket_cap',/today/]]){
    const {hub,calls,items}=page({online:true,balance:200,earn:()=>{throw Object.assign(Error(code),{code});}});
    await hub.ready;await settle();
    assert.equal(hub.state.tickets,200);
    hub.recordLocalClear(2);hub.reportHubClear(2,false,{schema:1});
    for(let i=0;i<5;i++)await settle();
    assert.equal(calls.filter(c=>c[0]==='earnTickets').length,1,code+': sent once');
    assert.deepEqual(JSON.parse(items.get('sproto-arcade-hub-pending-v1:p1')),[],code+': a cap refusal is final, not retried');
    assert.equal(hub.state.tickets,200,code+': the balance is not changed by a refusal');
    assert.match(hub.state.message,said,code+': the hub bar says the cap was reached');
    assert.match(hub.state.message,/no Tickets/i,code+': and that the clear paid nothing');
    assert.deepEqual(plain(hub.state.lastClear),{status:'refused',amount:20,reason:code},code+': the clear screen learns the refusal');
  }
  // A network failure keeps the row; the next flush resends it under the same key, once.
  {
    let fail=true,bal=40;
    const {hub,calls,items}=page({online:true,balance:40,earn:(amount)=>{if(fail)throw Object.assign(Error('HTTP 503'),{code:'rpc_failed',status:503});return{balance:bal+=amount,capped:false};}});
    await hub.ready;await settle();
    hub.recordLocalClear(2);hub.reportHubClear(2,false,{schema:1});
    for(let i=0;i<5;i++)await settle();
    assert.equal(JSON.parse(items.get('sproto-arcade-hub-pending-v1:p1')).length,1,'a network failure stays queued');
    assert.equal(hub.state.tickets,40);assert.equal(hub.state.message,'','no message for a retryable failure');
    assert.equal(hub.state.lastClear.status,'queued','the clear screen says the Tickets are still queued');
    fail=false;
    hub.reportHubClear(99,false,null);hub.recordLocalClear(3);hub.reportHubClear(3,false,{schema:1});
    for(let i=0;i<8;i++)await settle();
    const keys=calls.filter(c=>c[0]==='earnTickets').map(c=>c[3]);
    assert.equal(keys.length,3,'the failed row is retried and the new clear sent');
    assert.equal(keys[0],keys[1],'the retry reuses the idempotency key');
    assert.notEqual(keys[1],keys[2],'a new clear has its own key');
    assert.equal(hub.state.tickets,80,'the balance is what the server answered last');
    assert.equal(hub.state.lastClear.status,'paid','the latest clear reads as paid once the hub answered');
  }
  // The clear screen only says a clear paid once the hub answered: 'sending' until then.
  {
    let release;const gate=new Promise(r=>{release=r;});
    const {hub}=page({online:true,balance:10,earn:(amount)=>gate.then(()=>({balance:10+amount,capped:false}))});
    await hub.ready;await settle();
    assert.equal(hub.state.lastClear,null,'no clear yet');
    hub.recordLocalClear(2);hub.reportHubClear(2,false,{schema:1});
    await settle();
    assert.equal(hub.state.lastClear.status,'sending','sending while the earn is in flight');
    release();for(let i=0;i<5;i++)await settle();
    assert.deepEqual(plain(hub.state.lastClear),{status:'paid',amount:20},'paid after the hub credited it');
    hub.reportHubClear(2,true,{schema:1});
    assert.equal(hub.state.lastClear.status,'none','a god-mode clear sends no Tickets');
  }
  // The session ends while the earn is on its way (getSession still read as live a moment ago):
  // SDK 0.12.0 answers {ok:false, reason:'no_session'} without sending. That is not a credit: the
  // row stays queued for the next visit and the balance is not zeroed.
  {
    const {hub,items}=page({online:true,balance:90,earn:()=>({balance:0,capped:false,ok:false,reason:'no_session'})});
    await hub.ready;await settle();
    hub.recordLocalClear(2);hub.reportHubClear(2,false,{schema:1});
    for(let i=0;i<5;i++)await settle();
    assert.deepEqual(JSON.parse(items.get('sproto-arcade-hub-pending-v1:p1')).map(r=>r.type),['tickets'],'a no-session answer keeps the row');
    assert.equal(hub.state.tickets,90,'the shown balance is not zeroed');
    assert.equal(hub.state.lastClear.status,'queued');
  }
  // Return to hub while a level-1 clear's Coin report is still in flight: the Tickets row behind it
  // must stay queued for the next visit, not be dropped against a session that has just ended
  // (the SDK answers {balance:0} without sending, which used to read as a credit and a 0 balance).
  {
    let release;const gate=new Promise(r=>{release=r;});
    const {hub,calls,items}=page({online:true,balance:120,event:()=>gate.then(()=>({}))});
    await hub.ready;await settle();
    hub.recordLocalClear(0);hub.reportHubClear(0,false,{schema:1});
    await settle();
    assert.ok(calls.some(c=>c[0]==='reportEvent'),'the Coin report is in flight');
    hub.exit();release();
    for(let i=0;i<5;i++)await settle();
    const rows=JSON.parse(items.get('sproto-arcade-hub-pending-v1:p1'));
    assert.deepEqual(rows.map(r=>r.type),['tickets'],'the unsent Tickets row stays queued');
    assert.equal(hub.state.tickets,120,'the shown balance is not zeroed');
  }
  // Online co-op clears are paid by the hub match (OP_OUTCOME), not by an earn call from this page:
  // refreshTickets() re-reads the balance afterwards, so the hub bar is not left stale.
  {
    const {hub,calls}=page({online:true,balance:60});
    await hub.ready;await settle();
    assert.equal(hub.state.tickets,60);
    assert.equal(typeof hub.refreshTickets,'function');
    const seen=[];hub.onChange(s=>seen.push(s.tickets));
    await hub.refreshTickets();
    assert.equal(calls.filter(c=>c[0]==='getTicketBalance').length,2,'the balance is read again');
    assert.equal(seen.at(-1),60);
  }
  // Offline (file://, no SDK): both halves are safe; the local clear still records.
  {
    const {hub,items,P,calls}=page({online:false});
    await hub.ready;
    assert.equal(hub.state.status,'offline');
    const opened=hub.recordLocalClear(1);hub.reportHubClear(1,false,{schema:1});
    await settle();
    assert.deepEqual(plain(opened),['morelight'],'offline clear opens Sprotos');
    assert.deepEqual(JSON.parse(items.get(P.STORAGE_KEY)).cleared,[1],'offline clear stored in the device save');
    assert.equal(hub.progress.owner().kind,'device','without the SDK bundle progress stays on this device');
    assert.deepEqual(calls,[],'offline sends nothing');
  }
  console.log('PASS local saves on every clear, Relic on first-boss checkpoint wins, Tickets on eligible full runs, levels 13 and 14 earn Tickets');
})().catch(e=>{console.error(e);process.exitCode=1;});
