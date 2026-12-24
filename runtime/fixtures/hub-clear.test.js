/* ARC-DEC-01: hub-link.js splits a clear into recordLocalClear (progress and unlocks, every clear,
 * offline too; the SDK progress store syncs it to the account's cloud save) and reportHubClear
 * (first-boss Relic, plus Tickets for full runs). Runs the real story-progress.js, hub-link.js and
 * vendored SDK bundle; only createHubSdk is a fake that logs every call it receives. */
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const settle=()=>new Promise(r=>setTimeout(r,0));

function page({online,earn,balance=0,event,items=new Map(),storageFull=false,storageMost=Infinity}){
  const calls=[];let cloud={data:null,updatedAt:0};
  const localStorage={getItem:k=>items.has(k)?items.get(k):null,setItem:(k,v)=>{if(k.includes('pending')&&((typeof storageFull==='function'?storageFull():storageFull)||v.length>storageMost))throw Error('QuotaExceededError');items.set(k,String(v));},removeItem:k=>items.delete(k)};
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
  const ctx=vm.createContext({localStorage,sessionStorage:null,location:{host:'localhost',hostname:'localhost',pathname:'/legacy.html',protocol:'http:',port:'',search:'',hash:online?'#t=x':''},
    console,setTimeout,clearTimeout,TextEncoder,TextDecoder,URL,URLSearchParams,Date,JSON,Promise,crypto:{randomUUID:()=>'u'+calls.length}});
  ctx.window=ctx;
  if(online){
    vm.runInContext(fs.readFileSync(require('./hub-page.js').SDK_FILE,'utf8')+';window.HubSDK=HubSDK;',ctx,{filename:'hub-sdk.iife.js'});
    ctx.HubSDK=Object.assign({},ctx.HubSDK,{createHubSdk:()=>sdk});
  }
  for(const f of ['story-progress.js','hub-link.js'])vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),ctx,{filename:f});
  return {hub:ctx.ArcadeHub,P:ctx.ArcadeProgress,items,calls};
}
// Level index 1 opens a Sproto (morelight); read it from the real unlock table.
const plain=v=>JSON.parse(JSON.stringify(v));
const accountKey='sproto-arcade-story-v1@p1';
const hubCalls=c=>c[0]!=='loadSave';
// The clear screen's words for the latest clear, by game.js itself.
const TICKET_LINE=/function clearTicketLine\(last\) \{[\s\S]*?\n\}/.exec(fs.readFileSync(path.join(root,'game.js'),'utf8'))[0];
const ticketLine=hub=>vm.runInNewContext('('+TICKET_LINE+')(last)',{window:{ArcadeHub:hub},last:hub.state.lastClear});

(async()=>{
  // Two tabs of one account, and storage too full for this tab's boss row with its replay. The other tab's
  // row went in, waits for the next visit there, and is not touched when this tab's rows are paid.
  {
    const pendingKey='sproto-arcade-hub-pending-v1:p1',theirs={type:'tickets',amount:20,level:7,key:'arcade:clear:7:other-tab'};
    const rows=()=>JSON.parse(items.get(pendingKey)||'[]').map(r=>r.key);
    let answer;const paid=new Promise(ok=>{answer=ok;});
    const items=new Map(),{hub,calls}=page({online:true,items,storageMost:200,earn:async amount=>{await paid;return{balance:amount};}});
    await hub.ready;await settle();
    hub.recordLocalClear(0);hub.reportHubClear(0,false,{schema:1,inputs:'x'.repeat(400)});
    await settle();assert.deepEqual(rows(),[],'storage refused this tab\'s rows, and they are on their way');
    items.set(pendingKey,JSON.stringify([theirs]));
    answer();await settle();await settle();await settle();
    assert.deepEqual(calls.filter(c=>c[0]==='earnTickets'||c[0]==='reportEvent').map(c=>c[0]),['reportEvent','earnTickets'],'both rows of this tab are paid once');
    assert.deepEqual(rows(),[theirs.key],'the other tab\'s row is still there');
    items.delete(pendingKey);
    hub.atMenu();await settle();await settle();
    assert.equal(calls.filter(c=>c[0]==='earnTickets'||c[0]==='reportEvent').length,2,'nothing paid is sent again');
  }
  // A row this page stored is paid, and a stale list from another tab brings it back: it is not sent twice.
  {
    const pendingKey='sproto-arcade-hub-pending-v1:p1',items=new Map(),{hub,calls}=page({online:true,items});
    await hub.ready;await settle();
    hub.recordLocalClear(4);hub.reportHubClear(4,false,null);
    const stale=items.get(pendingKey);assert.equal(JSON.parse(stale).length,1);
    await settle();await settle();assert.equal(items.has(pendingKey),false);
    items.set(pendingKey,stale);
    hub.atMenu();await settle();await settle();
    assert.equal(calls.filter(c=>c[0]==='earnTickets').length,1);
  }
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
  // The hub refuses a clear's Tickets at its daily cap (game.take_ticket_credit answers an error,
  // never a partial credit). The row is dropped, the balance stays what the server last said, and
  // the hub bar says why that clear paid nothing.
  {
    const code='daily_ticket_cap',said=/today/;
    const {hub,calls,items}=page({online:true,balance:200,earn:()=>{throw Object.assign(Error(code),{code});}});
    await hub.ready;await settle();
    assert.equal(hub.state.tickets,200);
    hub.recordLocalClear(2);hub.reportHubClear(2,false,{schema:1});
    for(let i=0;i<5;i++)await settle();
    assert.equal(calls.filter(c=>c[0]==='earnTickets').length,1,code+': sent once');
    assert.equal(items.has('sproto-arcade-hub-pending-v1:p1'),false,code+': today\'s cap is final, and the empty queue is removed');
    assert.equal(hub.state.tickets,200,code+': the balance is not changed by a refusal');
    assert.match(hub.state.message,said,code+': the hub bar says the cap was reached');
    assert.match(hub.state.message,/no Tickets/i,code+': and that the clear paid nothing');
    assert.deepEqual(plain(hub.state.lastClear),{status:'refused',amount:20,reason:code},code+': the clear screen learns the refusal');
  }
  // The cap of one hub visit is not final: the hub stores no refusal for it, so the same key and
  // amount can be paid on the next visit. The rows wait, nothing asks twice in a full visit, and
  // the next page load sends each key once.
  {
    const items=new Map(),paid=[];
    const full=page({online:true,balance:200,items,earn:()=>{throw Object.assign(Error('session_ticket_cap'),{code:'session_ticket_cap'});}});
    await full.hub.ready;await settle();
    full.hub.recordLocalClear(2);full.hub.reportHubClear(2,false,{schema:1});
    for(let i=0;i<5;i++)await settle();
    assert.deepEqual(plain(full.hub.state.lastClear),{status:'next_visit',amount:20},'the clear screen learns that they are kept');
    assert.match(full.hub.state.message,/this hub visit.*kept and sent on your next visit/);
    assert.doesNotMatch(full.hub.state.message,/no Tickets/i,'nothing says they are lost');
    full.hub.recordLocalClear(3);full.hub.reportHubClear(3,false,{schema:1});
    for(let i=0;i<5;i++)await settle();
    assert.equal(full.hub.state.lastClear.status,'next_visit','a further clear waits as well');
    const asked=full.calls.filter(c=>c[0]==='earnTickets');
    assert.equal(asked.length,1,'a full visit is asked once');
    const rows=JSON.parse(items.get('sproto-arcade-hub-pending-v1:p1'));
    assert.deepEqual(rows.map(r=>r.level),[2,3]);
    assert.equal(rows[0].key,asked[0][3],'the refused row keeps its key');
    const next=page({online:true,items,earn:(amount,reason,key)=>{paid.push([amount,reason,key]);return{balance:amount*paid.length,capped:false};}});
    await next.hub.ready;for(let i=0;i<5;i++)await settle();
    assert.deepEqual(paid,rows.map(r=>[20,'arcade_clear',r.key]),'the next visit sends the same keys and amounts, once each');
    assert.equal(items.has('sproto-arcade-hub-pending-v1:p1'),false,'and the empty queue is removed');
  }
  // Many full visits: a boss report can hold a 32 KB replay, so only 32 wait, but Tickets are not pushed out by them.
  {
    const items=new Map(),{hub}=page({online:true,items,earn:()=>{throw Object.assign(Error('HTTP 503'),{code:'rpc_failed'});},event:()=>{throw Object.assign(Error('HTTP 503'),{code:'rpc_failed'});}});
    await hub.ready;await settle();
    for(let i=0;i<40;i++)hub.reportHubClear(0,false,null);
    const rows=JSON.parse(items.get('sproto-arcade-hub-pending-v1:p1'));
    assert.equal(rows.filter(r=>r.type==='tickets').length,40,'no clear loses its Tickets to the limit');
    assert.equal(rows.filter(r=>r.type==='relic').length,32);
  }
  // Storage that is full or blocked: the clear is still paid while the page is open.
  {
    const {hub,calls,items}=page({online:true,storageFull:true});
    await hub.ready;await settle();
    hub.recordLocalClear(2);hub.reportHubClear(2,false,{schema:1});
    for(let i=0;i<5;i++)await settle();
    assert.equal(calls.filter(c=>c[0]==='earnTickets').length,1,'sent without storage');
    assert.equal(hub.state.lastClear.status,'paid');
    assert.equal(items.has('sproto-arcade-hub-pending-v1:p1'),false);
  }
  // Not paid yet, and the browser stored nothing. The SDK has a store of its own for what it was given to send, so the
  // clear screen says "lost" only about Tickets the SDK never got, or has given up. About the others it promises nothing.
  {
    const lines=async(options,before)=>{
      const {hub}=page({online:true,...options});
      await hub.ready;await settle();
      before?.(hub);
      hub.reportHubClear(2,false,null);
      for(let i=0;i<5;i++)await settle();
      return{hub,line:ticketLine(hub),message:hub.state.message};
    };
    const over=hub=>{hub.sdk.getSession=()=>null;assert.equal(hub.sessionEnded(),true);};
    const offline=()=>{throw Object.assign(Error('HTTP 503'),{code:'rpc_failed'});},closed=()=>{throw Object.assign(Error('closed'),{code:'session_closed'});},cap=()=>{throw Object.assign(Error('cap'),{code:'session_ticket_cap'});};
    const kept={queued:await lines({earn:offline}),ended:await lines({earn:closed}),cap:await lines({earn:cap})};
    assert.equal(kept.queued.line,'The hub has not answered yet: this clear\'s 20 Tickets stay queued and are sent again later.');
    assert.match(kept.ended.line,/20 Tickets are not paid yet\. They are kept and sent when you open Sproto Arcade from the hub again\.$/);
    assert.match(kept.cap.line,/20 Tickets are kept and sent on your next visit\.$/);
    const perhaps={queued:await lines({earn:offline,storageFull:true}),ended:await lines({earn:closed,storageFull:true})};
    assert.equal(perhaps.queued.line,'The hub has not answered yet: this clear\'s 20 Tickets are sent again later. This browser may not keep them after you leave this page.');
    assert.equal(perhaps.ended.line,'Hub session ended: this clear\'s 20 Tickets are not paid yet. Open Sproto Arcade from the hub again to have them sent. This browser may not keep them.');
    perhaps.ended.hub.canSignIn=()=>true;
    assert.match(ticketLine(perhaps.ended.hub),/not paid yet\. Sign in again to have them sent\. This browser may not keep them\.$/);
    for(const {hub} of Object.values(perhaps))assert.equal(hub.unsaved(),false,'nothing here is known to be lost');
    const lost={ended:await lines({storageFull:true},over),cap:await lines({earn:cap,storageFull:true})};
    assert.equal(lost.ended.line,'Hub session ended: this clear\'s 20 Tickets are not paid yet. This browser does not keep them: they are lost when you leave this page.');
    assert.equal(lost.cap.line,'This hub visit\'s Ticket cap is reached. This browser does not keep this clear\'s 20 Tickets for your next visit.');
    assert.equal(lost.cap.message,'Ticket cap reached for this hub visit. This browser does not keep the Tickets above it for your next visit.','and neither does the hub bar promise it');
    lost.ended.hub.canSignIn=()=>true;
    assert.match(ticketLine(lost.ended.hub),/they are lost when you leave this page, also to sign in\.$/,'signing in leaves this page');
    for(const {hub} of Object.values(lost))assert.equal(hub.unsaved(),true,'and menus.js asks before that');
    // Given to the SDK, then the session is gone before the call: the SDK sends nothing, and has nothing.
    const unsent=await lines({storageFull:true,earn:async()=>({balance:0,capped:false,ok:false,reason:'no_session'})});
    assert.equal(unsent.hub.clearKept(),'no');
    // A store that works again takes them with the next clear, and the promise is true once more.
    let full=true;const items=new Map(),{hub}=page({online:true,items,earn:offline,storageFull:()=>full});
    await hub.ready;await settle();
    hub.reportHubClear(2,false,null);
    for(let i=0;i<5;i++)await settle();
    assert.equal(hub.clearKept(),'maybe');
    full=false;hub.reportHubClear(3,false,null);
    assert.equal(hub.clearKept(),'yes');
    assert.deepEqual(JSON.parse(items.get('sproto-arcade-hub-pending-v1:p1')).map(r=>r.level),[2,3]);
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
