/* Online co-op client (coop-net.js) against the mock relay (qa/coop-mock-relay.cjs), with two
 * simulation peers from the committed server bundle.
 *   node qa/coop-net.test.cjs [repo]
 * Checks the protocol v1 flow end to end: room code create/join, server seed, READY/GO, lockstep
 * with 4-tick input delay under relay latency, hash agreement, desync recovery by snapshot, the
 * reconnect grace and SEAT_DROP rescale, server-only settlement (AFK and agreement rules), and
 * that the client never grants a reward itself. */
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const Net=require(path.join(root,'coop-net.js'));
const {createRelay}=require(path.join(root,'qa/coop-mock-relay.cjs'));
const bundle=fs.readFileSync(path.join(root,'dist/arcade-sim.server.js'),'utf8');
const peer=()=>{const c=vm.createContext({structuredClone});vm.runInContext(bundle,c);return c.ArcadeSim;};
const golden=JSON.parse(fs.readFileSync(path.join(root,'qa/golden/story-01.json'),'utf8'));
const report={kind:'coop-net',checks:[]};const pass=n=>report.checks.push(n);
const noTimers={setInterval:()=>null,clearInterval:()=>{}};
const frameOfMask=mask=>({mask});

function client(relay,name,inputs,level=1,{transport=relay.transport(name),now=()=>relay.clock}={}){
  const sim=peer();
  let tick=0,mode='idle',clearTick=null;
  const self={sim,name,outcome:null,events:[],get tick(){return tick;},get mode(){return mode;}};
  const hooks={
    level:()=>level,pilot:()=>'rivet',maskOf:f=>f.mask,frameOf:frameOfMask,
    start:({levelIndex,pilots,seed,seat})=>{self.seat=seat;self.seed=seed;assert.equal(levelIndex,level-1);return Promise.resolve({go(){assert.equal(sim.coop.start(level,pilots,seed),true);mode='play';tick=0;}});},
    tick:()=>tick,snapshot:()=>sim.coop.snapshot(),restore:s=>{sim.coop.restore(s);tick=sim.coop.state().tick;},
    outcome:o=>{self.outcome=o;},
  };
  hooks.lost=t=>{self.lost=t;};
  const session=Net.createSession({transport,hooks,now,timers:noTimers});
  session.onChange(s=>{if(s.lastEvent)self.events.push(s.lastEvent.type);});
  self.session=session;
  // One fixed step of the story loop (game.js storyFrame, online branch).
  self.frame=()=>{
    if(mode!=='play')return;
    session.sample(tick+1,{mask:inputs(tick+1,self)});
    if(!session.ready(tick+1))return;
    const frames=session.take(tick+1);
    if(frames.dropSeat!==undefined)sim.coop.dropSeat(frames.dropSeat);
    mode=sim.coop.step(frames[0].mask,frames[1].mask);tick=sim.coop.state().tick;
    session.afterTick(tick,()=>sim.coop.hash(),mode);
  };
  return self;
}
const masks=peer().decodeInputs(golden.log.inputs,golden.log.ticks).masks;
const DOWN=peer().maskOf({down:true});
const goldenInput=(t,c)=>masks[(t+(c.seat?17:0))%masks.length];
async function run(relay,clients,steps,{every}={}){
  for(let i=0;i<steps;i++){relay.step();for(const c of clients)c.frame();if(every)every(i);await null;}
}
async function setup(opts={},inputs=goldenInput){
  const relay=createRelay({latency:3,...opts});
  const a=client(relay,'alice',inputs),b=client(relay,'bob',inputs);
  await a.session.create();
  const code=a.session.state.code;assert.match(code,/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/);
  await b.session.join(code);
  await run(relay,[a,b],20);
  assert.equal(a.mode,'play');assert.equal(b.mode,'play');assert.equal(a.seed,b.seed,'both seats start from the server seed');
  return {relay,a,b,code};
}

(async()=>{
  // Codes and the join errors.
  {
    const relay=createRelay();const c=client(relay,'carol',()=>0);
    await assert.rejects(c.session.join('ab'),/5 characters/);
    await assert.rejects(c.session.join('ZZZZZ'),/No room/);
    assert.equal(Net.cleanCode(' ab-c1d2e9 '),'ABCD2','codes keep only the 31-character alphabet (no 1 or I/L/O/0)');
    pass('room code validation and not_found');
    // Before the hub has the co-op match: every RPC fails, and the lobby says co-op is unavailable.
    const missing={rpc:async()=>{throw Object.assign(Error('RPC function not found'),{code:'rpc_not_found'});},join:async()=>{throw Error('no match');}};
    const dead=Net.createSession({transport:missing,hooks:{level:()=>1,pilot:()=>'rivet'},timers:noTimers});
    const failure=await dead.create().catch(e=>e);
    assert.match(Net.unavailableMessage(failure),/^Online co-op unavailable/,'a hub without the co-op match degrades to a clear message');
    assert.equal(Net.unavailableMessage(Object.assign(Error('No room with that code.'),{code:'not_found'})),'No room with that code.');
    const asError={rpc:async()=>{throw Object.assign(Error('not_found'),{code:'not_found'});},join:async()=>{throw Error('unused');}};
    await assert.rejects(Net.createSession({transport:asError,hooks:{level:()=>1,pilot:()=>'rivet'},timers:noTimers}).join('ABCDE'),/No room/,'not_found as an RPC error reads as a missing room');
    pass('online co-op unavailable until the hub match exists');
    assert.equal(Net.unavailableMessage(Object.assign(Error('Too many rooms. Try again in a minute.'),{code:'rate_limited'})),'Too many rooms. Try again in a minute.','a hub rate limit shows the hub text');
    pass('rate_limited shows the hub message');
  }
  // Leave while Create or Join is still connecting: the socket that arrives afterwards is left at
  // once. Before, it said HELLO and pinged from a session the page had dropped (a ghost seat that
  // could start a match, load a level and settle Tickets for a player who had left).
  {
    const relay=createRelay();
    for(const how of ['create','join']){
      if(how==='join'){const host=client(relay,'olga',()=>0);await host.session.create();var roomCode=host.session.state.code;}
      const base=relay.transport('pat-'+how),sent=[],left=[];let release,joinCalls=0;
      const gate=new Promise(r=>{release=r;});
      const transport={rpc:base.rpc,async join(id){joinCalls++;await gate;const m=await base.join(id);return {...m,send:(op,p)=>{sent.push(op);m.send(op,p);},leave:()=>{left.push(id);m.leave();}};}};
      let started=0,pings=0;
      const timers={setInterval:()=>{pings++;return 1;},clearInterval:()=>{}};
      const s=Net.createSession({transport,timers,now:()=>relay.clock,hooks:{level:()=>1,pilot:()=>'rivet',start:()=>{started++;return new Promise(()=>{});}}});
      const pending=how==='create'?s.create():s.join(roomCode);
      for(let i=0;i<50&&!joinCalls;i++)await null;
      assert.equal(joinCalls,1,how+': the socket join is in flight');
      s.close();
      release();
      await pending.catch(()=>{});
      await run(relay,[],10);
      assert.deepEqual(sent,[],how+': a session left before its socket joined sends nothing (no HELLO, no PING)');
      assert.equal(pings,0,how+': no ping timer starts');
      assert.equal(left.length,1,how+': the late socket leaves the match');
      assert.equal(started,0,how+': no level loads');
      assert.notEqual(s.state.phase,'lobby',how+': the session does not reopen the lobby');
    }
    pass('leaving during Create/Join leaves no ghost seat');
  }
  // Joining by code takes the room's level: HELLO leaves level out, so a joiner whose title card
  // is on another level is not cancelled with level_mismatch (the hub's onHello rule).
  {
    const relay=createRelay();const host=client(relay,'hana',()=>0,1);
    await host.session.create();
    const hellos=[];let startedAt=null,cancelled=null;
    const base=relay.transport('ivan');
    const transport={rpc:base.rpc,async join(id){const m=await base.join(id);return {...m,send:(op,p)=>{if(op===Net.OP.HELLO)hellos.push(p);m.send(op,p);}};}};
    const joiner=Net.createSession({transport,timers:noTimers,now:()=>relay.clock,hooks:{level:()=>3,pilot:()=>'rivet',maskOf:f=>f.mask,frameOf:frameOfMask,
      start:({levelIndex})=>{startedAt=levelIndex;return new Promise(()=>{});},cancel:c=>{cancelled=c;}}});
    await joiner.join(host.session.state.code);
    await run(relay,[host],10);
    assert.deepEqual(hellos,[{v:1,pilot:'rivet'}],'a code join says hello without a level');
    assert.equal(cancelled,null,'no level_mismatch');assert.equal(startedAt,0,'the joiner loads the room level (level 1)');
    const room=relay.transport('kim');const {match_id}=await room.rpc('arcade.coop_create',{level:1,pilot:'rivet'});
    // A HELLO naming another level is cancelled, as on the hub.
    const raw=await relay.transport('lee').join(match_id);let got=null;raw.onMessage((op,d)=>{if(op===Net.OP.CANCEL)got=d;});raw.send(Net.OP.HELLO,{v:1,pilot:'rivet',level:3});
    for(let i=0;i<10;i++){relay.step();await null;}
    assert.deepEqual(got,{reason:'level_mismatch'},'the mock relay cancels a mismatched HELLO like the hub');
    pass('code join takes the room level; a mismatched HELLO is cancelled');
  }
  // Lockstep through the relay with latency: same hashes, no desync, input delay honoured.
  const {relay,a,b}=await setup();
  await run(relay,[a,b],3000);
  assert.ok(a.tick>1500,'peers advance under 3-step latency each way (6 steps peer to peer, more than the 4-tick delay): '+a.tick);
  assert.ok(Math.abs(a.tick-b.tick)<=Net.INPUT_DELAY+relay.clock,'peers stay within the input delay of each other');
  const m=[...relay.matches.values()][0];
  assert.equal(m.desyncs,0,'no desync in a clean run');assert.ok(m.agreedThrough>=1440,'server agreed hashes through tick '+m.agreedThrough);
  pass('lockstep under relay latency: hashes agreed through tick '+m.agreedThrough);
  report.lockstepTicks=Math.min(a.tick,b.tick);

  // A third peer that joins a full room gets `full`.
  {const c=client(relay,'dave',()=>0);await assert.rejects(c.session.join(m.code),/full/);pass('a third player gets full');}

  // Desync recovery: bob's state is corrupted; the next hash check desyncs, seat 0 snapshots.
  {
    const snap=JSON.parse(b.sim.coop.snapshot());const row=snap.$o.find(([k])=>k==='camera');row[1]+=7;b.sim.coop.restore(JSON.stringify(snap));
    const before=m.desyncs;
    await run(relay,[a,b],600);
    assert.equal(m.desyncs,before+1,'exactly one desync is reported');
    assert.ok(b.events.includes('restored'),'seat 1 restored seat 0 snapshot');
    const agreed=m.agreedThrough;await run(relay,[a,b],300);
    assert.ok(m.agreedThrough>agreed,'hashes agree again after the snapshot');
    pass('desync -> snapshot -> lockstep again');
  }

  // Reconnect grace, then SEAT_DROP: alice continues alone with solo boss health.
  {
    const max=a.sim.coop.state().bossMax;
    b.session.close();
    await run(relay,[a],200);
    assert.equal(a.session.state.peer?.present,false,'alice sees her partner away');
    const stalled=a.tick;await run(relay,[a],100);assert.ok(a.tick-stalled<=Net.INPUT_DELAY+4,'the run waits during the grace');
    await run(relay,[a],relay.clock<0?0:1200);
    assert.ok(a.events.includes('seat-drop'));
    const s=a.sim.coop.state();
    assert.equal(s.seats[1].connected,false);
    assert.ok(s.bossMax<max,'boss health rescaled to one seat: '+max+' -> '+s.bossMax);
    assert.ok(a.tick>stalled+200,'alice plays on after the drop');
    pass('grace then SEAT_DROP at an agreed tick, solo health from then on');
  }

  // A short network drop: while bob's socket is down every send is dropped (the SDK's send returns
  // false while reconnecting) and nothing reaches him, then it comes back. Frames lost that way
  // were never sent again, so both peers waited forever for each other. A stalled peer now
  // resends its recent frames, and the run goes on.
  {
    const relay=createRelay({latency:3});
    let down=false,dropped=0;
    const flaky=base=>({rpc:base.rpc,async join(id){const m=await base.join(id);return {...m,
      send:(op,p)=>{if(down){dropped++;return false;}m.send(op,p);return true;},
      onMessage:cb=>m.onMessage((op,d)=>{if(!down)cb(op,d);})};}});
    const ms=()=>relay.clock*17;
    const a=client(relay,'alice',goldenInput,1,{now:ms}),b=client(relay,'bob',goldenInput,1,{transport:flaky(relay.transport('bob')),now:ms});
    await a.session.create();await b.session.join(a.session.state.code);
    await run(relay,[a,b],300);
    assert.ok(a.tick>150&&b.tick>150,'both play before the drop '+a.tick+' '+b.tick+' '+a.mode+b.mode);
    down=true;await run(relay,[a,b],120);down=false;
    assert.ok(dropped>0,'frames were dropped during the outage');
    const stuck=Math.min(a.tick,b.tick);
    await run(relay,[a,b],600);
    assert.ok(Math.min(a.tick,b.tick)>stuck+250,'lockstep recovers after the drop: '+stuck+' -> '+Math.min(a.tick,b.tick));
    assert.equal([...relay.matches.values()][0].desyncs,0,'resent frames are the same frames: no desync');
    assert.equal(a.session.state.waiting,0,'no waiting notice once frames flow again');
    pass('a short network drop recovers: stalled peers resend their frames');
  }
  // A longer stall says so on screen, then ends the run with a message instead of freezing.
  {
    const relay=createRelay({latency:3,graceSteps:1e9});
    let down=false;
    const mute=base=>({rpc:base.rpc,async join(id){const m=await base.join(id);return {...m,send:(op,p)=>{if(down)return false;m.send(op,p);return true;},onMessage:cb=>m.onMessage((op,d)=>{if(!down)cb(op,d);})};}});
    const ms=()=>relay.clock*17;
    const a=client(relay,'alice',goldenInput,1,{now:ms}),b=client(relay,'bob',goldenInput,1,{transport:mute(relay.transport('bob')),now:ms});
    await a.session.create();await b.session.join(a.session.state.code);
    await run(relay,[a,b],200);
    down=true;
    await run(relay,[a],300);
    assert.ok(a.session.state.waiting>=3,'after a few seconds the stalled peer shows how long it has waited: '+a.session.state.waiting);
    await run(relay,[a],Math.ceil(Net.STALL_GIVE_UP_MS/17));
    assert.equal(a.session.state.phase,'error','the stalled run ends');
    assert.match(a.lost||'',/partner/i,'with a message the page shows');
    pass('a long stall shows a waiting notice, then ends with a message');
  }
  // The SDK gives up reconnecting (match closes with rejoin_failed): the page is told, not frozen.
  {
    const relay=createRelay();let closeCb=null;
    const base=relay.transport('una');
    const transport={rpc:base.rpc,async join(id){const m=await base.join(id);return {...m,onClose:cb=>{closeCb=cb;}};}};
    const u=client(relay,'una',()=>0,1,{transport});
    await u.session.create();
    assert.equal(typeof closeCb,'function','the session listens for the match closing');
    closeCb('rejoin_failed');
    assert.equal(u.session.state.phase,'error');
    assert.match(u.lost||'',/connection/i,'a lost connection is reported to the page');
    pass('a match closed by a failed reconnect reports a lost connection');
  }
  // Settlement: both clear -> rewards from the server only; an AFK seat earns nothing.
  {
    const ledger=[];
    const {relay:r2,a:p,b:q}=await setup({ledger},(t,c)=>c.name==='bob'?0:(goldenInput(t,c)||DOWN));
    await run(r2,[p,q],1200);
    for(const c of [p,q])c.session.sendResult({status:'clear',level:1,tick:c.tick,god:false});
    await run(r2,[p,q],10);
    assert.equal(p.outcome.status,'clear');assert.deepEqual(p.outcome.rewards,{tickets:20,relics:['breakwater_coin']});
    assert.equal(q.outcome.status!=='clear'||q.outcome.rewards.tickets===0,true);assert.equal(q.outcome.reason,'afk','an idle seat fails the AFK check');
    assert.deepEqual(ledger.map(row=>[row.account,row.type]),[['alice','tickets'],['alice','relic']],'only the server ledger grants, once per account');
    pass('server settles once: active seat paid, AFK seat not');
  }
  // God mode or disagreement pays nobody.
  {
    const ledger=[];const {relay:r3,a:p,b:q}=await setup({ledger});
    await run(r3,[p,q],300);
    p.session.sendResult({status:'clear',level:1,tick:p.tick,god:true});q.session.sendResult({status:'clear',level:1,tick:q.tick,god:false});
    await run(r3,[p,q],10);
    assert.equal(ledger.length,0);assert.equal(p.outcome.rewards.tickets,0);
    pass('god mode in either seat pays no one');
  }
  // The hub says why a clear paid no Tickets in rewards.refused (arcade_coop.ts paySeat).
  {
    assert.equal(Net.describeOutcome({status:'clear',rewards:{tickets:20,relics:[]}}),'Hub rewards: +20 Tickets');
    assert.equal(Net.describeOutcome({status:'clear',rewards:{tickets:0,relics:[],refused:'daily_ticket_cap'}}),"No Tickets for this match: today's Ticket cap is reached.");
    assert.equal(Net.describeOutcome({status:'clear',rewards:{tickets:0,relics:[],refused:'session_ticket_cap'}}),"No Tickets for this match: this hub visit's Ticket cap is reached.");
    assert.equal(Net.describeOutcome({status:'clear',rewards:{tickets:0,relics:['breakwater_coin'],refused:'session_closed'}}),'Hub rewards: Relic: breakwater_coin · No Tickets: the hub refused them (session_closed).');
    assert.equal(Net.describeOutcome({status:'clear',reason:'afk',rewards:{tickets:0,relics:[]}}),'No rewards for this match (afk).');
    pass('a co-op outcome says why it paid no Tickets');
  }
  // The page never grants co-op rewards itself.
  {
    const game=fs.readFileSync(path.join(root,'game.js'),'utf8'),start=game.indexOf('function clearCoopLevel()'),body=game.slice(start,game.indexOf('\n}\n',start));
    assert.ok(body.length>100);
    assert.ok(!/reportHubClear|earnTickets|reportEvent/.test(body),'clearCoopLevel never reports a reward');
    assert.ok(!/earnTickets|reportEvent|reportHubClear/.test(fs.readFileSync(path.join(root,'coop-net.js'),'utf8')),'coop-net.js has no reward call');
    pass('client never self-grants co-op rewards');
    const net=fs.readFileSync(path.join(root,'coop-net.js'),'utf8');
    assert.match(net,/outcome: \(o\) => \{[^\n]*ArcadeHub\?\.refreshTickets\?\.\(\)/,'a paid OP_OUTCOME re-reads the hub Ticket balance');
    pass('a paid co-op outcome refreshes the shown balance');
  }
  // Leave pressed while the join is still in flight: the late match is left, not adopted.
  {
    let release,left=0,sent=[],handlers=0,intervals=0;
    const late={send:(op,d)=>sent.push(op),onMessage:()=>{handlers++;},leave:()=>{left++;}};
    const transport={rpc:async()=>({match_id:'m1',code:'ABCDE'}),join:()=>new Promise(r=>{release=()=>r(late);})};
    const hooks={level:()=>0,pilot:()=>'sproto',maskOf:frameOfMask,frameOf:frameOfMask,start:async()=>({go(){}})};
    const s=Net.createSession({transport,hooks,timers:{setInterval:()=>{intervals++;return 1;},clearInterval:()=>{}}});
    let painted=0;s.onChange(()=>painted++);
    const pending=s.create();
    await new Promise(r=>setImmediate(r));
    s.close();release();await pending;
    assert.equal(left,1,'the late match is left');
    assert.deepEqual(sent,[],'no HELLO or PING from a closed session');
    assert.equal(handlers,0,'no message handler on the late match');
    assert.equal(intervals,0,'no ping timer');
    assert.equal(painted,0,'the lobby is not repainted by the closed session');
    assert.equal(s.state.phase,'idle');
    pass('a session closed during its join leaves the late match');
  }
  // OP_START is checked before a level loads: a malformed one (no seat, a level outside the
  // campaign, missing pilots or seed) ends the session with a message instead of throwing in the
  // message handler or loading a level that does not exist.
  for(const bad of [null,{},{seat:2,levelIndex:0,pilots:['a','b'],seed:1},{seat:0,levelIndex:99,pilots:['a','b'],seed:1},{seat:0,levelIndex:0,pilots:['a'],seed:1},{seat:1,levelIndex:0,pilots:['a','b'],seed:'x'}]){
    let handler=null,started=0;
    const transport={rpc:async()=>({match_id:'m1',code:'ABCDE'}),join:async()=>({send:()=>true,onMessage:cb=>{handler=cb;},leave:()=>{}})};
    const s=Net.createSession({transport,timers:noTimers,hooks:{level:()=>1,pilot:()=>'rivet',maskOf:f=>f.mask,frameOf:frameOfMask,start:()=>{started++;return Promise.resolve({go(){}});}}});
    await s.create();
    assert.doesNotThrow(()=>handler(Net.OP.START,bad),'a bad START does not throw: '+JSON.stringify(bad));
    assert.equal(started,0,'no level loads for '+JSON.stringify(bad));
    assert.equal(s.state.phase,'error');
    const good={seat:1,levelIndex:0,pilots:['a','b'],seed:5};
    handler(Net.OP.START,good);assert.equal(started,0,'a closed session ignores a later START');
  }
  pass('a malformed OP_START is refused before any level loads');
  // The lobby panel (fake DOM): offline it shows the message and no buttons; while the hub is
  // still connecting it waits, then builds the buttons once the session is live; an error from an
  // earlier request never closes the session the player started after it.
  {
    const mk=(tag)=>{let text='';const n={tag,children:[],dataset:{},get textContent(){return text;},set textContent(v){text=v;n.children=[];},append(...c){n.children.push(...c);},get firstChild(){return n.children[0];}};return n;};
    const all=(n)=>[n,...n.children.flatMap(all)];
    const hubState={status:'offline'};const subs=new Set();
    const hub={get state(){return hubState;},connected:()=>hubState.status==='online',sdk:{getSession:()=>({token:'stale'})},onChange(fn){subs.add(fn);fn(hubState);return ()=>subs.delete(fn);}};
    const saved={document:globalThis.document,ArcadeHub:globalThis.ArcadeHub,HubSDK:globalThis.HubSDK};
    globalThis.document={createElement:mk};globalThis.ArcadeHub=hub;
    globalThis.HubSDK={realtimeFromSdk:()=>({connect:async()=>{},rpc:async()=>{throw Object.assign(Error('down'),{code:'rpc_failed'});},joinMatch:async()=>{throw Error('down');}})};
    try{
      const page={level:()=>1,pilot:()=>'rivet',start:()=>new Promise(()=>{})};
      const offline=mk('div');Net.openLobby(offline,page);
      assert.equal(all(offline).filter(n=>n.tag==='button').length,0,'offline (a stale cached session, no live hub visit): no buttons');
      assert.match(all(offline).map(n=>n.textContent).join(' '),/unavailable/);
      hubState.status='connecting';
      const later=mk('div');Net.openLobby(later,page);
      assert.equal(all(later).filter(n=>n.tag==='button').length,0,'no buttons while the hub is still connecting');
      hubState.status='online';for(const fn of [...subs])fn(hubState);
      const buttons=all(later).filter(n=>n.tag==='button');
      assert.equal(buttons.length,4,'the buttons appear once the hub session is live');
      // Stale request: Create fails after the player already pressed Join; the Join session stays.
      let rejectCreate;const joins=[];
      Net.transport=()=>({rpc:(id)=>id==='arcade.coop_create'?new Promise((_,rej)=>{rejectCreate=rej;}):new Promise(()=>{joins.push(id);}),join:async()=>({send:()=>true,onMessage(){},leave(){}})});
      const panel=mk('div');Net.openLobby(panel,page);
      const [create,join]=all(panel).filter(n=>n.tag==='button');
      const codeInput=all(panel).find(n=>n.tag==='input');codeInput.value='ABCDE';
      create.onclick();join.onclick();
      await null;
      const status=all(panel).find(n=>n.role==='status');
      const before=status.textContent;
      rejectCreate(Object.assign(Error('late'),{code:'rpc_failed'}));
      for(let i=0;i<5;i++)await null;
      assert.equal(status.textContent,before,'a stale request\'s error does not replace the current status');
      assert.deepEqual(joins,['arcade.coop_join'],'the Join request is still the live one');
    }finally{Net.transport=null;Object.assign(globalThis,saved);}
    pass('lobby: no buttons offline, waits for the hub, stale errors ignored');
  }
  console.log(JSON.stringify({status:'passed',...report},null,1));
})().catch(e=>{console.error(e);process.exitCode=1;});
