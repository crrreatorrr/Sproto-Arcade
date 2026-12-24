/* A small in-process stand-in for the hub's `sproto_arcade_coop` match (Arcade co-op protocol v1,
 * docs/COOP.md), for qa/coop-net.test.cjs only. It implements the contract the hub builds:
 * room codes, HELLO -> LOBBY -> START (server seed) -> READY -> GO, input relay with the seat
 * stamped from the sender, AFK counting, hash comparison with DESYNC and snapshot relay, PING,
 * reconnect grace with PEER and SEAT_DROP, RESULT agreement and a single OUTCOME.
 * As on the hub (arcade_coop.ts): every join and rejoin sends LOBBY to both seats, whatever the
 * match is doing; a seat back mid-run also gets START and both seats get DESYNC {source, resync};
 * only the source seat's snapshot is relayed, whole or put together from parts; a message over
 * the socket limit (deploy/nakama/config.yml, 8,192 bytes) closes the sender's socket; and a match
 * takes 256 messages between two of its loops (30 a second), the rest is lost (m.overflow).
 * transport.drop() cuts a player's socket the way a network drop does. The mock then rejoins as the
 * hub SDK does: the last 256 sends made meanwhile are queued and go out together with the join
 * reply, whatever was on its way is lost.
 * Each started match keeps the record the hub is to write (m.record, qa/coop-record.cjs), and m.sims holds the
 * simulation each seat's HELLO named.
 * Not production code: the real match runs in Nakama (metaverse-hub). Messages are delivered
 * after `latency` clock steps; the test advances the clock with relay.step(). */
const {createRecord}=require('./coop-record.cjs');
const OP={HELLO:1,LOBBY:2,START:3,READY:4,GO:5,INPUT:10,HASH:11,DESYNC:12,SNAPSHOT:13,RESULT:14,OUTCOME:15,PEER:16,SEAT_DROP:17,PING:18,CANCEL:19};
const ALPHABET='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_MESSAGE_BYTES=8192,MAX_FRAMES=32,MAX_SNAPSHOT=262144,MAX_SNAPSHOT_PARTS=128,REJOIN_STEPS=30,MAX_QUEUED=256,MATCH_QUEUE=256,LOOP_STEPS=2;
// Bytes of the SDK's envelope for one match message (a Nakama match id is a UUID, a dot and a node name).
const wireBytes=(op,payload)=>Buffer.byteLength(JSON.stringify({match_data_send:{match_id:'x'.repeat(45),op_code:String(op),data:Buffer.from(JSON.stringify(payload)).toString('base64'),reliable:true}}));
function createRelay({latency=2,graceSteps=900,seed=0x2545f491,ledger=[],maxMessageBytes=MAX_MESSAGE_BYTES,matchSeed}={}){
  let clock=0,nextId=1,rng=seed>>>0;
  const rand=()=>{rng=(rng*1664525+1013904223)>>>0;return rng;};
  const matches=new Map(),codes=new Map(),queue=[],closed=[],later=[];
  function deliver(conn,op,data){if(conn.silent)return;queue.push({at:clock+latency,conn,socket:conn.socket,op,data:JSON.parse(JSON.stringify(data))});}
  function broadcast(m,op,data){for(const s of m.seats)if(s&&s.present)deliver(s.conn,op,data);}
  function lobby(m){broadcast(m,OP.LOBBY,{code:m.code,level:m.level,seats:m.seats.flatMap((s,i)=>s?[{seat:i,name:s.name,pilot:s.pilot,present:s.present}]:[])});}
  function askResync(m){broadcast(m,OP.DESYNC,{tick:Math.max(...m.lastRelayed),count:m.desyncs,source:m.source,resync:'rejoin'});}
  function startBody(m,seat){return {levelIndex:m.level-1,pilots:m.seats.map(x=>x.pilot),seed:m.seed,seat,names:m.seats.map(x=>x.name)};}
  function newMatch(level){
    let code;do{code='';for(let i=0;i<5;i++)code+=ALPHABET[rand()%ALPHABET.length];}while(codes.has(code));
    const m={id:'m'+nextId++,code,level,seats:[null,null],started:false,go:false,ready:new Set(),hashes:new Map(),agreedThrough:0,desyncs:0,lastCheckOk:true,source:0,snap:null,covered:[0,0],sims:[null,null],record:null,
      taken:0,overflow:0,combatTicks:[0,0],activeFrames:[0,0],results:[null,null],settled:false,ended:false,lastRelayed:[0,0]};
    matches.set(m.id,m);codes.set(code,m);return m;
  }
  function seatOf(m,conn){return m.seats.findIndex(s=>s&&s.conn===conn);}
  function settle(m,reason){
    if(m.settled)return;m.settled=true;m.ended=true;
    const present=m.seats.map((s,i)=>s&&!s.dropped?i:-1).filter(i=>i>=0);
    const results=present.map(i=>m.results[i]);
    const agreed=results.length>0&&results.every(r=>r&&r.status==='clear'&&r.level===m.level&&r.god===false);
    const hashesOk=m.desyncs<3&&m.lastCheckOk;
    for(const i of present){
      const s=m.seats[i],afk=m.activeFrames[i]<0.5*m.combatTicks[i];
      const pays=!reason&&agreed&&hashesOk&&!afk;
      const rewards={tickets:pays?20:0,relics:pays&&m.level===1?['breakwater_coin']:[]};
      if(pays){
        // Same ledger rows and idempotency keys as the solo arcade path, scoped per match and account.
        ledger.push({account:s.name,type:'tickets',amount:20,reason:'arcade_clear',key:'arcade:coop:'+m.id+':'+s.name});
        if(m.level===1)ledger.push({account:s.name,type:'relic',relic:'breakwater_coin',key:'arcade:coop:'+m.id+':'+s.name+':relic'});
      }
      if(s.present)deliver(s.conn,OP.OUTCOME,{status:pays?'clear':results[0]?.status||'abort',...(pays?{}:{reason:reason||(afk?'afk':!hashesOk?'desync':!agreed?'disagree':'')}),rewards});
    }
  }
  function maybeSettle(m){if(m.seats.every((s,i)=>!s||s.dropped||m.results[i]))settle(m,null);}
  function sourceOther(m,seat){
    const other=m.seats[1-seat];
    if(!other||!other.present||other.dropped||m.source===1-seat)return;
    m.source=1-seat;m.snap=null;
  }
  // matchJoin, for a first join and a rejoin. Returns false when the hub refuses the seat.
  function enter(m,conn){
    const i=seatOf(m,conn),s=m.seats[i];
    if(!s||s.dropped||m.ended)return false;
    const back=s.hello&&!s.present;
    s.present=true;m.record?.broke(i);
    if(back){
      if(m.seats[1-i]?.present)deliver(m.seats[1-i].conn,OP.PEER,{seat:i,present:true,graceS:0});
      if(m.started)deliver(conn,OP.START,startBody(m,i));
      if(m.go){m.ready.delete(i);sourceOther(m,i);askResync(m);}
    }
    lobby(m);
    return true;
  }
  // matchLeave.
  function away(m,conn){
    const i=seatOf(m,conn);if(i<0||!m.seats[i].present)return;
    if(!m.started){m.seats[i]=null;lobby(m);return;}
    m.seats[i].present=false;m.seats[i].leftAt=clock;m.record.broke(i);
    if(!m.ended)broadcast(m,OP.PEER,{seat:i,present:false,graceS:15});
  }
  const inputsUnderway=conn=>queue.filter(q=>q.toServer&&q.conn===conn&&q.socket===conn.socket&&q.op===OP.INPUT).length;
  /* Cuts the socket. rejoinAfter: steps until the SDK is back (Infinity: never). noticed:false is a
   * drop the hub has not seen by the time of the rejoin: it replaces the old session and sends only LOBBY.
   * silentFor: the line is dead for so many steps before the SDK's heartbeat closes the socket (21 to 31 s).
   * Until then the page sends into nothing; the hub's own pings tell it after hubAfter steps (up to 25 s). */
  function cut(conn,{rejoinAfter=REJOIN_STEPS,noticed=true,code=1006,silentFor=0,hubAfter=0}={}){
    if(conn.down||conn.silent)return;
    closed.push({name:conn.name,code,at:clock,lostInputs:inputsUnderway(conn)});
    conn.silent=silentFor>0;conn.down=!conn.silent;conn.socket++;
    if(conn.match&&noticed&&!hubAfter)away(conn.match,conn);
    if(hubAfter)later.push({at:clock+hubAfter,run:()=>{if(conn.silent||conn.down)away(conn.match,conn);}});
    if(conn.silent)later.push({at:clock+silentFor,run:()=>{conn.silent=false;conn.down=true;}});
    later.push({at:clock+silentFor+rejoinAfter,run:()=>rejoin(conn)});
  }
  function rejoin(conn){
    if(conn.left)return;
    // The join reply, ahead of what matchJoin sends: the queued sends go out, and the answer to LOBBY right behind them.
    const reply={at:clock+latency,conn,socket:conn.socket,reply:true};queue.push(reply);
    if(enter(conn.match,conn))return;
    queue.splice(queue.indexOf(reply),1);
    for(const cb of conn.closers.splice(0))cb('rejoin_failed');
  }
  function reopen(conn){
    conn.down=false;
    for(const [op,payload] of conn.queued.splice(0))post(conn,op,payload);
  }
  function post(conn,op,payload){
    if(conn.silent)return true;
    if(conn.down){if(op!==OP.PING&&conn.queued.push([op,payload])>MAX_QUEUED)conn.queued.shift();return op!==OP.PING;}
    if(wireBytes(op,payload)>maxMessageBytes){cut(conn,{code:1009});return true;}
    queue.push({at:clock+latency,toServer:true,m:conn.match,conn,socket:conn.socket,op,data:JSON.parse(JSON.stringify(payload))});
    return true;
  }
  function onSnapshot(m,seat,data){
    if(!m.go||seat!==m.source||!Number.isInteger(data?.tick)||data.tick<0)return;
    let state=data.state;
    if(data.part!==undefined){
      const {tick,part,parts,data:text}=data;
      if(!Number.isInteger(part)||!Number.isInteger(parts)||typeof text!=='string'||parts<1||parts>MAX_SNAPSHOT_PARTS||part<0||part>=parts)return;
      if(!m.snap||m.snap.tick!==tick||m.snap.parts!==parts)m.snap={tick,parts,got:0,bytes:0,data:[]};
      if(m.snap.data[part]===undefined){
        if(m.snap.bytes+text.length>MAX_SNAPSHOT){m.snap=null;return;}
        m.snap.data[part]=text;m.snap.got++;m.snap.bytes+=text.length;
      }
      if(m.snap.got<parts)return;
      state=m.snap.data.join('');m.snap=null;
    }
    const other=m.seats[1-seat];
    if(state!==undefined&&other?.present){m.record.snapshot();deliver(other.conn,OP.SNAPSHOT,{tick:data.tick,state});}
  }
  function onMessage(m,conn,op,data){
    const seat=seatOf(m,conn);if(seat<0||m.ended||!m.seats[seat].present)return;
    switch(op){
      case OP.HELLO:
        if(data?.v!==1){deliver(conn,OP.CANCEL,{reason:'version_mismatch'});return;}
        // As the hub (arcade_coop.ts onHello): a HELLO may leave level out, but a different one cancels.
        if(data.level!==undefined&&data.level!==m.level){deliver(conn,OP.CANCEL,{reason:'level_mismatch'});return;}
        m.seats[seat].pilot=data.pilot;m.seats[seat].hello=true;m.sims[seat]=data.sim??null;lobby(m);
        if(!m.started&&m.seats.every(s=>s&&s.hello)){
          m.started=true;m.seed=matchSeed??rand();
          m.record=createRecord({sim:m.sims[0],level:m.level,seed:m.seed,pilots:m.seats.map(x=>x.pilot)});
          m.seats.forEach((s,i)=>deliver(s.conn,OP.START,startBody(m,i)));
        }
        break;
      case OP.READY:
        if(m.go){if(!m.ready.has(seat)){m.ready.add(seat);sourceOther(m,seat);deliver(conn,OP.GO,{});askResync(m);}break;}
        m.ready.add(seat);if(m.ready.size===2){m.go=true;broadcast(m,OP.GO,{});}
        break;
      case OP.INPUT:{
        if(!m.go||!Array.isArray(data?.frames)||!data.frames.length||data.frames.length>MAX_FRAMES)return;
        const other=m.seats[1-seat];
        // AFK count: each sim tick once, so a resent frame is not counted twice.
        data.frames.forEach((f,k)=>{if(data.from+k<m.covered[seat])return;m.covered[seat]=data.from+k+1;m.combatTicks[seat]++;if(f!==0)m.activeFrames[seat]++;});
        m.lastRelayed[seat]=Math.max(m.lastRelayed[seat],data.from+data.frames.length-1);
        m.record.input(seat,data.from,data.frames);
        // The seat comes from the sender's presence, never from the payload.
        if(other&&other.present)deliver(other.conn,OP.INPUT,{seat,from:data.from,frames:data.frames});
        break;
      }
      case OP.HASH:{
        const row=m.hashes.get(data.tick)||[null,null];row[seat]=data.hash;m.hashes.set(data.tick,row);m.record.hash(seat,data.tick,data.hash);
        const live=m.seats.filter(s=>s&&!s.dropped).length;
        if(row[0]&&row[1]){
          m.lastCheckOk=row[0]===row[1];
          if(row[0]===row[1])m.agreedThrough=Math.max(m.agreedThrough,data.tick);
          else{m.desyncs++;broadcast(m,OP.DESYNC,{tick:data.tick,count:m.desyncs,source:m.source});if(m.desyncs>=3)settle(m,'desync');}
          m.hashes.delete(data.tick);
        }else if(live<2)m.hashes.delete(data.tick);
        break;
      }
      case OP.SNAPSHOT:
        onSnapshot(m,seat,data);
        break;
      case OP.RESULT:
        if(m.results[seat])break;
        m.results[seat]=data;m.record.result(seat,data);maybeSettle(m);
        break;
      case OP.PING:deliver(conn,OP.PING,{c:data.c,s:clock});break;
    }
  }
  function transport(name){
    const conn={name,handlers:[],closers:[],queued:[],socket:0,down:false,match:null};
    return {
      conn,
      drop:opts=>cut(conn,opts),
      get inputsUnderway(){return inputsUnderway(conn);},
      async rpc(id,body){
        if(id==='arcade.coop_create'){const m=newMatch(body.level);return {match_id:m.id,code:m.code};}
        if(id==='arcade.coop_join'){const m=codes.get(body.code);if(!m)return {error:'not_found'};if(m.seats.every(Boolean))return {error:'full'};return {match_id:m.id};}
        if(id==='arcade.coop_quick'){let m=[...matches.values()].find(x=>!x.started&&x.level===body.level&&x.seats.filter(Boolean).length===1);if(!m)m=newMatch(body.level);return {match_id:m.id};}
        throw Error('unknown rpc '+id);
      },
      async join(matchId){
        const m=matches.get(matchId);const free=m.seats.findIndex(s=>!s);
        m.seats[free]={conn,name,pilot:'',present:true};conn.match=m;enter(m,conn);
        return {
          send:(op,payload)=>post(conn,op,payload),
          onMessage:cb=>conn.handlers.push(cb),
          onClose:cb=>conn.closers.push(cb),
          // After everything the page sent before it, as on a real socket.
          leave:()=>{conn.left=true;queue.push({at:clock+latency,toServer:true,leave:true,m,conn,socket:conn.socket});},
        };
      },
    };
  }
  function step(){
    clock++;
    for(const m of matches.values()){
      if(clock%LOOP_STEPS===0)m.taken=0;
      m.seats.forEach((s,i)=>{
        if(s&&!s.present&&!s.dropped&&clock-s.leftAt>=graceSteps&&m.started&&!m.ended){
          s.dropped=true;
          if(!m.go){broadcast(m,OP.CANCEL,{reason:'peer_left'});m.ended=true;return;}
          // Deterministic drop tick, at least 10 ticks after the latest input relayed from either seat.
          const tick=Math.max(...m.lastRelayed)+10;
          m.record.drop(i,tick);broadcast(m,OP.SEAT_DROP,{seat:i,tick});
          if(m.seats.some(x=>x&&!x.dropped))maybeSettle(m);
        }
      });
    }
    for(const j of later.filter(j=>j.at<=clock)){later.splice(later.indexOf(j),1);j.run();}
    const due=queue.filter(q=>q.at<=clock);
    for(const q of due)queue.splice(queue.indexOf(q),1);
    for(const q of due){
      if(q.socket!==q.conn.socket)continue; // sent on a socket that has closed since
      if(q.leave)away(q.m,q.conn);
      else if(q.reply)reopen(q.conn);
      else if(q.toServer){if(++q.m.taken>MATCH_QUEUE)q.m.overflow++;else onMessage(q.m,q.conn,q.op,q.data);}
      else for(const cb of q.conn.handlers)cb(q.op,q.data);
    }
  }
  return {transport,step,get clock(){return clock;},matches,ledger,closed,OP};
}
module.exports={createRelay,OP};
