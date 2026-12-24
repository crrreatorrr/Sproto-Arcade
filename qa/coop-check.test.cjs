/* check/<sim version>.js (tools/build-check.mjs), with which the hub plays an online co-op match again.
 *   node qa/coop-check.test.cjs [repo]
 * Two real clients (coop-net.js) play whole matches through the mock relay (qa/coop-mock-relay.cjs), which writes
 * the record the hub is to write (qa/coop-record.cjs, docs/COOP-CHECK.md). Their inputs are the scripted runs in
 * qa/coop-runs/ (tools/coop-bot.mjs), one clear of every co-op level.
 * - Honest matches pass: every co-op level, a partner who leaves for good (either seat, before and
 *   after the end), the one who stayed losing the connection for a while, a clear on a tick that has a fingerprint.
 * - Anything else is refused with its reason: other inputs, a missing tick, another level, seed or version, ...
 * - The file answers every input and never throws, and no page loads it. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const {createRelay}=require(path.join(root,'qa/coop-mock-relay.cjs'));
const {createRecord,runsOf}=require(path.join(root,'qa/coop-record.cjs'));
const bundle=fs.readFileSync(path.join(root,'dist/arcade-sim.server.js'),'utf8');
const peer=()=>{const c=vm.createContext({structuredClone});vm.runInContext(bundle,c);return c.ArcadeSim;};
// The page's own version, as legacy.html loads it before coop-net.js.
vm.runInThisContext(fs.readFileSync(path.join(root,'runtime/story/sim-version.js'),'utf8'));
const VERSION=globalThis.ARCADE_SIM_VERSION;
const Net=require(path.join(root,'coop-net.js'));
const report={kind:'coop-check',checks:[],matches:[]};const pass=n=>report.checks.push(n);
const clone=v=>JSON.parse(JSON.stringify(v));

const RUNS=path.join(root,'qa/coop-runs');
const loadRun=name=>{
  const run=JSON.parse(fs.readFileSync(path.join(RUNS,name+'.json'),'utf8'));
  run.masks=run.inputs.map(runs=>{const masks=[0];for(let i=0;i<runs.length;i+=2)for(let n=0;n<runs[i+1];n++)masks.push(runs[i]);return masks;});
  return run;
};
const pad=n=>String(n).padStart(2,'0');

/** One page: the real session with the story loop of game.js (storyFrame, online branch) around the simulation. */
function client(relay,name,run){
  const sim=peer(),transport=relay.transport(name),self={sim,transport,seat:null,tick:0,mode:'idle',outcome:null};
  let masks=null;
  const hooks={
    level:()=>run.level,pilot:()=>run.pilots[name==='alice'?0:1],maskOf:f=>f.mask,frameOf:mask=>({mask}),
    start:({pilots,seed,seat})=>{self.seat=seat;masks=run.masks[seat];return Promise.resolve({go(){assert.equal(sim.coop.start(run.level,pilots,seed),true);self.mode='play';}});},
    tick:()=>self.tick,snapshot:()=>sim.coop.snapshot(),restore:s=>{sim.coop.restore(s);({tick:self.tick,mode:self.mode}=sim.coop.state());},mode:()=>self.mode,
    outcome:o=>{self.outcome=o;},lost:t=>{self.lost=t;self.mode='won';},cancel:c=>{self.cancelled=c;self.mode='won';}
  };
  const session=self.session=Net.createSession({transport,hooks,now:()=>relay.clock*17,timers:{setInterval:()=>null,clearInterval:()=>{}}});
  // A frame sampled now is played INPUT_DELAY ticks later. As in game.js: once before the step and once after it.
  const sample=()=>session.sample(self.tick+1,{mask:masks[self.tick+1+Net.INPUT_DELAY]??0});
  self.frame=()=>{
    if(self.mode!=='play')return;
    sample();
    if(!session.ready(self.tick+1))return;
    const frames=session.take(self.tick+1);
    if(frames.dropSeat!==undefined)sim.coop.dropSeat(frames.dropSeat);
    self.mode=sim.coop.step(frames[0].mask,frames[1].mask);self.tick=sim.coop.state().tick;
    if(self.mode!=='play'&&self.mode!=='lost'){
      // clearCoopLevel(): the page shows 'won' on every level, then reports the clear.
      self.mode='won';
      const state=JSON.parse(sim.coop.snapshot());state.$o.find(([key])=>key==='mode')[1]='won';sim.coop.restore(JSON.stringify(state));
      session.sendResult({status:'clear',level:run.level,tick:self.tick,god:false});
    }
    sample();
    session.afterTick(self.tick,()=>sim.coop.hash(),self.mode);
  };
  // endOnlineCoop(): the player leaves for the menu.
  self.leave=()=>{if(self.mode==='play')session.sendResult({status:'abort',level:run.level,tick:self.tick,god:false});session.close();self.mode='left';};
  return self;
}
/** Plays `run` to its end; `event(match)` is called every step and may cut or close a client. */
async function play(run,event=()=>{},{latency=3}={}){
  const relay=createRelay({latency,matchSeed:run.seed}),a=client(relay,'alice',run),b=client(relay,'bob',run);
  await a.session.create();await b.session.join(a.session.state.code);
  const m=[...relay.matches.values()][0],match={relay,a,b,m};
  for(let i=0;i<60000&&!m.ended;i++){relay.step();a.frame();b.frame();event(match);await null;}
  assert.ok(m.ended,'the match ends');
  for(let i=0;i<10;i++)relay.step();
  // As the database hands it to the worker.
  match.record=clone(m.record.finish());
  return match;
}

/** The partner goes away for good once the hub has its frame for run.drop.last (with latency 1): seat 1 with Leave, which
 * goes out after the last frame, seat 0 by losing its connection with the last frame on its way. */
function leaves(run,seat,{a,b}){
  const who=seat?b:a;
  if(who.mode!=='play'||who.tick<run.drop.last-(seat?4:3))return false;
  if(seat)who.leave();else who.transport.drop({rejoinAfter:Infinity});
  return true;
}

(async()=>{
  const {buildCheck,writeCheck}=await import(pathToFileURL(path.join(root,'tools/build-check.mjs')));
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'arcade-check-'));
  fs.mkdirSync(path.join(out,'check'));fs.writeFileSync(path.join(out,'check/0123456789abcdef.js'),'old');
  const file=path.join(out,writeCheck(out));
  const {check}=require(file);
  const refused=(record,reason,name)=>{const r=check(record);assert.deepEqual({passed:r.passed,winnerSeat:r.winnerSeat,reason:r.reason},{passed:false,winnerSeat:null,reason},name+': '+JSON.stringify(r));return r;};
  const passes=(record,ticks,name)=>assert.deepEqual(check(record),{passed:true,winnerSeat:null,ticks,reason:null},name);

  // The file.
  {
    assert.deepEqual(fs.readdirSync(path.join(out,'check')),[VERSION+'.js'],'one file, named after the version the page says in HELLO');
    assert.equal(typeof (await import(pathToFileURL(file))).check,'function','import() finds check() as well as require()');
    assert.ok(fs.readFileSync(file,'utf8').includes(bundle),'the simulation in it is dist/arcade-sim.server.js, byte for byte');
    assert.equal(buildCheck().version,VERSION);
    const pages=fs.readdirSync(root).filter(f=>/\.(html|js)$/.test(f));
    for(const f of pages)assert.ok(!/check-entry|["'`/]check\//.test(fs.readFileSync(path.join(root,f),'utf8')),f+' does not load the check file');
    report.bytes=fs.statSync(file).size;
    pass('one file per version, for require() and import(); no page names it');
  }

  // The recorder: frames come late, twice and with holes; a hash comes from one seat, from both or differently.
  {
    const r=createRecord({sim:VERSION,level:1,seed:1,pilots:['rivet','rivet']});
    r.input(0,5,[1,1]);r.input(0,10,[3]);r.input(0,6,[9,2]);r.input(0,0,[7]);
    r.hash(1,120,'b');r.hash(0,60,'a');r.hash(1,60,'a');r.hash(0,180,'c');r.hash(1,180,'d');r.hash(1,180,'c');
    const {inputs,hashes}=r.finish();
    assert.deepEqual(inputs,[[-1,4,1,2,2,1,-1,2,3,1],[]],'the first copy of a tick counts, and a hole stays a hole');
    assert.deepEqual(hashes,[[60,'a'],[120,null,'b'],[180,'c','d']]);
    pass('the recorder');
  }

  // Every co-op level, over the relay, from the first HELLO to the settled clear.
  const levels=Array.from(peer().levels,l=>l.stage).filter(level=>peer().coop.start(level,['rivet','rivet'],1));
  assert.deepEqual(levels,[1,2,3,4,5,6,7,8,9,10,13,14]);
  const records=new Map();
  for(const level of levels){
    const run=loadRun('level-'+pad(level)),{a,b,m,record}=await play(run);
    assert.equal(a.mode+' '+b.mode,'won won','level '+level+' is cleared (after a change to the simulation: node tools/coop-bot.mjs '+level+')');
    assert.equal(a.tick,run.ticks);assert.equal(a.outcome.status,'clear');
    assert.deepEqual(m.sims,[VERSION,VERSION],'both pages say their simulation');
    assert.deepEqual(record.results,[0,1].map(()=>({status:'clear',level,tick:run.ticks,god:false})));
    const t0=performance.now();passes(record,run.ticks,'level '+level);
    report.matches.push({level,ticks:run.ticks,hearts:a.sim.coop.state().seats.map(s=>s.hp),recordBytes:JSON.stringify(record).length,checkMs:Math.round(performance.now()-t0)});
    records.set(level,record);
  }
  pass('two-player clears of all '+levels.length+' co-op levels');

  // The clear falls on a tick with a fingerprint, which both pages send after they show 'won'.
  {
    const [level,record]=[...records].find(([,r])=>r.results[0].tick%Net.HASH_EVERY===0&&r.level!==14)??[];
    assert.ok(record,'one of the runs clears on a multiple of 60 (node tools/coop-bot.mjs 4 --end-on=60)');
    assert.equal(record.hashes.at(-1)[0],record.results[0].tick);
    refused({...record,hashes:[...record.hashes.slice(0,-1),[record.hashes.at(-1)[0],'0123456789abcdef']]},'fingerprint differs','the last fingerprint counts');
    // The hub settles on the results, which the pages send before this last fingerprint.
    passes({...record,hashes:record.hashes.slice(0,-1)},record.results[0].tick,'without the fingerprint of the clear itself');
    pass('a clear on a tick with a fingerprint (level '+level+')');
  }

  // The partner goes away for good: seat 1 with Leave (the page reports an abort), seat 0 by losing its connection.
  for(const [name,seat] of [['level-02-drop-1',1],['level-03-drop-0',0]]){
    const run=loadRun(name);
    let gone=false;
    const {a,b,record}=await play(run,match=>{gone||=leaves(run,seat,match);},{latency:1});
    const stays=seat?a:b;
    assert.deepEqual(record.drops,[{seat,tick:run.drop.tick}],name+': the seat is dropped on the tick the run was found with');
    assert.equal(stays.mode,'won');assert.equal(stays.tick,run.ticks);assert.equal(stays.outcome.status,'clear');
    assert.equal(stays.sim.coop.state().seats[seat].connected,false,name+': the one who stayed finished alone');
    assert.equal(record.results[seat]?.status,seat?'abort':undefined);
    passes(record,run.ticks,name);
    report.matches.push({level:run.level,ticks:run.ticks,dropped:record.drops[0],recordBytes:JSON.stringify(record).length});
    refused({...record,drops:[]},'not finished',name+' without the drop');
    refused({...record,drops:[{seat,tick:run.drop.tick+60}]},'fingerprint differs',name+' with the drop a second later');
    refused({...record,drops:[{seat:1-seat,tick:run.drop.tick}]},'not finished',name+' with the other seat dropped');
    // Fingerprints: needed while both seats sent frames. Later ones can be lost with a lone player's connection.
    const upTo=tick=>({...record,hashes:record.hashes.filter(([t])=>t<=tick)});
    passes(upTo(run.drop.last),run.ticks,name+' without the fingerprints after the drop');
    refused(upTo(run.drop.last-60),'fingerprint missing',name+' without the last one before it');
  }
  pass('a partner who leaves, or loses the connection for good: either seat');

  // The one who stayed loses the connection too, always with frames on their way. Nobody waits for those any more, so the
  // page has to send them again, and the hub's match has to have room for all it sends at once (256 messages).
  for(const [what,name,seat,from,line] of [
    ['half a second','level-02-drop-1',1,4001,()=>({rejoinAfter:30})],
    ['14 of the 15 s the hub waits','level-03-drop-0',0,4001,()=>({rejoinAfter:840})],
    ['a second, with the clear inside','level-02-drop-1',1,7920,()=>({rejoinAfter:60})],
    ['14 s, back on the step of the clear','level-02-drop-1',1,7100,left=>({rejoinAfter:left-1})],
    // The longest there is: the SDK notices after 31 s, the hub after 25 s, and it waits 15 s more.
    ['39 s, a dead line that nobody closed','level-02-drop-1',1,4001,()=>({silentFor:1860,hubAfter:1500,rejoinAfter:500})],
  ]){
    const run=loadRun(name),notices=new Set();
    let gone=false,away=false;
    const {relay,a,b,m,record}=await play(run,match=>{
      const stays=seat?match.a:match.b;
      gone||=leaves(run,seat,match);
      if(away||stays.tick<from||!stays.transport.inputsUnderway)return;
      away=true;stays.transport.drop(line(run.ticks-stays.tick));stays.session.onChange(s=>notices.add(s.message));
    },{latency:1});
    const stays=seat?a:b;
    assert.ok(away&&relay.closed.at(-1).lostInputs>0,what+': frames were on their way when the line broke');assert.equal(stays.mode,'won',what);assert.equal(stays.tick,run.ticks);assert.equal(m.settled,true);
    assert.equal(m.overflow,0,what+': the match took in every message');
    assert.ok(![...notices].some(text=>/Resyncing/.test(text)),what+': no word of a resync with a partner who is gone');
    assert.deepEqual([record.rejoined,record.drops],[false,[{seat,tick:run.drop.tick}]],what);
    passes(record,run.ticks,what);
  }
  pass('the player who stayed loses the connection for a while');

  // The connection is lost with the clear on its way: the seat is dropped at a tick after the end.
  {
    const run=loadRun('level-01');let gone=false;
    const {a,record}=await play(run,({b})=>{if(!gone&&b.tick>=run.ticks-1){gone=true;b.transport.drop({rejoinAfter:Infinity});}});
    assert.equal(a.outcome.status,'clear');assert.equal(record.results[1],null);assert.ok(record.drops[0].tick>run.ticks);
    passes(record,run.ticks,'dropped after the end');
    // The hub counts from the highest tick a page named, which can be any whole number.
    for(const tick of [108001,1000000010,1e300])passes({...record,drops:[{seat:1,tick}]},run.ticks,'dropped at tick '+tick);
    for(const tick of [0,-5,20000.5,'20000'])refused({...record,drops:[{seat:1,tick}]},'bad record','dropped at tick '+tick);
    pass('a partner lost at the very end');
  }

  // Two players who hold fire and walk to and fro lose; their record is cheap and still has every rule in it. The wipe is
  // reported as a clear here, so that the check plays it: 'other winner' then means that every fingerprint fits.
  const idle={level:2,seed:7,pilots:['rivet','sproto763'],masks:[0,1].map(()=>Array.from({length:9000},(_,t)=>t<5?0:t%80<40?769:770))};
  const asClear=record=>({...record,results:record.results.map(r=>r&&{...r,status:'clear'})});
  {
    const {a,record}=await play(idle);
    assert.equal(a.mode,'lost');
    refused(record,'not finished','a wipe');
    assert.equal(refused(asClear(record),'other winner','a wipe reported as a clear').ticks,a.tick);
    pass('a lost match');
  }
  // Both connections break and only seat 0 comes back. It plays without seat 1's frames that were on their way to it,
  // and the hub cannot tell which: the record says so instead of looking like another match.
  {
    let cut=false;
    const {a,record}=await play(idle,({a,b})=>{
      if(cut||a.tick<330)return; // no fingerprint is on its way
      cut=true;a.transport.drop({rejoinAfter:120});b.transport.drop({rejoinAfter:Infinity});
    });
    assert.deepEqual(record.drops.map(d=>d.seat),[1]);assert.equal(a.mode,'lost','it played on alone');
    refused(record,'player rejoined','both away, one back');
    refused({...asClear(record),rejoined:false},'fingerprint differs','the reason for the rule');
    pass('both connections break and one player comes back: not confirmed');
  }
  // A short drop with a snapshot.
  {
    let cut=false;
    const {record}=await play(idle,({b})=>{if(!cut&&b.tick>=300){cut=true;b.transport.drop({rejoinAfter:120});}});
    assert.equal(record.rejoined,true);
    refused(record,'player rejoined','a seat that came back with a snapshot');
    pass('a player who came back with a snapshot is not confirmed');
  }

  // One thing changed in a record that passes.
  const good=records.get(1),ticks=good.results[0].tick,masks=good.inputs.map(runs=>{const out=[-1];for(let i=0;i<runs.length;i+=2)for(let n=0;n<runs[i+1];n++)out.push(runs[i]);return out;});
  const changed=(change)=>{const record=clone(good);change(record);return record;};
  const withMasks=(change)=>{const copy=masks.map(m=>m.slice());change(copy);return {...clone(good),inputs:copy.map(runsOf)};};
  assert.deepEqual(withMasks(()=>{}).inputs,good.inputs);
  const middle=ticks>>1;
  for(const seat of [0,1]){
    // Left and right swapped, or left pressed: one frame of one seat.
    refused(withMasks(m=>{const now=m[seat][middle];m[seat][middle]=now&3?now^3:now|1;}),'fingerprint differs','one other input, seat '+seat);
    assert.equal(refused(withMasks(m=>{delete m[seat][middle];}),'input missing','a missing tick, seat '+seat).ticks,middle-1);
    // No page sends the first four; from the fifth on the partner waits for every one.
    assert.equal(refused(withMasks(m=>{delete m[seat][5];delete m[seat][6];}),'input missing','the first frames missing, seat '+seat).ticks,4);
    refused(withMasks(m=>{m[seat].splice(middle,1);}),'fingerprint differs','a tick left out, seat '+seat);
    assert.equal(refused(withMasks(m=>{m[seat].length=middle;}),'not finished','inputs that stop, seat '+seat).ticks,middle-1);
    refused(changed(r=>{r.results[seat]=null;}),'not finished','no result, seat '+seat);
    refused(changed(r=>{r.results[seat].status='wipe';}),'not finished','a wipe, seat '+seat);
    refused(changed(r=>{r.results[seat].tick--;}),'result differs','another tick, seat '+seat);
    refused(changed(r=>{r.results[seat].level=2;}),'result differs','another level in a result, seat '+seat);
    refused(changed(r=>{r.results[seat].god=true;}),'result differs','god mode, seat '+seat);
  }
  refused(changed(r=>{r.sim='0123456789abcdef';}),'version','another version');
  refused(changed(r=>{delete r.sim;}),'version','no version');
  refused(changed(r=>{r.level=2;}),'result differs','another level');
  refused(changed(r=>{r.level=2;for(const x of r.results)x.level=2;}),'fingerprint differs','another level everywhere');
  refused(changed(r=>{r.seed++;}),'fingerprint differs','another seed');
  refused(changed(r=>{r.pilots.reverse();}),'fingerprint differs','the pilots the other way round');
  refused(changed(r=>{r.rejoined=true;}),'player rejoined','rejoined');
  refused(changed(r=>{r.hashes[9][1]='0123456789abcdef';}),'fingerprint differs','another fingerprint');
  refused(changed(r=>{r.hashes[9].push('0123456789abcdef');}),'fingerprint differs','two different fingerprints');
  refused(changed(r=>{r.hashes.push([601,r.hashes[9][1]]);}),'fingerprint differs','a fingerprint of another tick');
  assert.equal(refused(changed(r=>{r.hashes=[];}),'fingerprint missing','no fingerprints').ticks,60);
  assert.equal(refused(changed(r=>{r.hashes.splice(9,1);}),'fingerprint missing','one fingerprint missing').ticks,600);
  refused(changed(r=>{r.hashes[9]=[600,null,null];}),'fingerprint missing','a fingerprint from neither seat');
  refused(changed(r=>{r.hashes.length=3;}),'fingerprint missing','only the first fingerprints');
  refused(changed(r=>{r.hashes.push([ticks+60,r.hashes[0][1]]);}),'fingerprint differs','a fingerprint after the end');
  passes(changed(r=>{r.hashes[9].push(null);r.match='m1';}),ticks,'a fingerprint from one seat only, and a field the check does not know');
  passes(changed(r=>{r.inputs[0].push(0,200);}),ticks,'frames after the end');
  pass('one other input, a missing tick, another level, seed, version, pilot, fingerprint or result');

  // Anything at all gets an answer.
  {
    const junk=[undefined,null,true,0,-1,1.5,NaN,1e9,'','x','__proto__',[],[[]],[null],[1],[1,2,3],{},{length:2},[[0,1e9],[0,1e9]],[[1,1.5],[1,1]],[['1',1],[1,1]],()=>1,Symbol('x'),10n];
    const answer=(record,name)=>{const r=check(record);assert.equal(r.passed,false,name);assert.equal(r.winnerSeat,null);assert.ok(Number.isInteger(r.ticks));assert.ok(['version','bad record','player rejoined','not finished','input missing','fingerprint differs','fingerprint missing','other winner','result differs','error'].includes(r.reason),name+': '+r.reason);return r;};
    for(const value of junk)answer(value,'junk');
    for(const field of Object.keys(good))for(const value of junk){
      const same=field==='drops'&&Array.isArray(value)&&!value.length;// as it was
      if(!same&&!(field==='rejoined'&&value===false))answer({...good,[field]:value},field+' = '+String(typeof value));
    }
    for(const field of ['inputs','drops','hashes','results','pilots'])for(const value of junk){const r=clone(good);r[field][0]=value;answer(r,field+'[0]');}
    answer(new Proxy({},{get(){throw Error('no');}}),'a record that throws');
    refused(changed(r=>{r.inputs[0]=[0,108001];}),'bad record','more than 30 minutes');
    refused(changed(r=>{r.level=11;for(const x of r.results)x.level=11;}),'bad record','a level without co-op');
    refused(changed(r=>{r.drops=[{seat:0,tick:9e4},{seat:0,tick:9e4+1}];}),'bad record','a seat dropped twice');
    assert.equal(refused(changed(r=>{r.drops=[{seat:0,tick:70},{seat:1,tick:71}];}),'not finished','both seats dropped').ticks,0,'nobody is left to end the match');
    pass('every input gets an answer');
  }

  // One answer does not depend on the ones before it, and the record is left as it was.
  {
    const before=JSON.stringify(good);
    passes(good,ticks,'after all of the above');passes(records.get(9),records.get(9).results[0].tick,'another level');passes(good,ticks,'again');
    assert.equal(JSON.stringify(good),before);
    pass('the same answer every time');
  }
  // The format document's example is in the format: only its made-up fingerprint is wrong.
  {
    const example=JSON.parse(/```json\n([\s\S]*?)```/.exec(fs.readFileSync(path.join(root,'docs/COOP-CHECK.md'),'utf8'))[1]);
    assert.deepEqual(Object.keys(example),Object.keys(good),'the document lists every field');
    refused({...example,sim:VERSION},'fingerprint differs','the example record');
    pass('the example in docs/COOP-CHECK.md');
  }
  console.log(JSON.stringify({status:'passed',...report},null,1));
  fs.rmSync(out,{recursive:true,force:true});
})().catch(e=>{console.error(e);process.exitCode=1;});
