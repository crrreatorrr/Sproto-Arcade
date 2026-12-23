/* ArcadeSim.replaySlice: the hub's replay of a finished run, a few ticks at a time (docs/SERVER-SIM.md),
 * against ArcadeSim.verifyClear on the committed server bundle.
 *   node runtime/fixtures/replay-slices.test.js [group ...] [--exhaustive]
 * - Every golden and every fuzz log, sliced by 1, 7, 60, 1000, all and random numbers of ticks, ends in
 *   verifyClear's result to the last field, with the cursor taken through JSON between slices.
 * - So do losses, logs that end early or late, false claims, god mode and malformed logs.
 * - Slices are pure: repeated, interleaved with other runs, and resumed in a runtime that has never
 *   seen the run. The log may lose its property order between slices, as it does in Nakama.
 * - So do slices in an engine that misprints numbers. The goja of June 2025 does: String(0.7016570306969449)
 *   reads back one bit off there, as does one fraction in about 10,000, and a cursor is text.
 * - A cursor that is damaged, from another log or from another version is refused, never thrown on.
 * - A huge or deeply nested claim changes only the verdict: no slice before the last reads it.
 * - The build refuses a simulation variable that a function visibly writes to and the cursor does not carry.
 *   For writes it cannot see, every other variable must hold the same value before and after replays.
 * - The state holds nothing that JSON would lose or that two places share.
 * Without a group everything runs, in worker threads. qa/run-all.mjs reads the next line and starts each
 * group on its own, so that each has the runner's whole time limit; a line of progress follows every step.
 * run-all groups: single-a single-b single-c single-d sizes fuzz verdicts state rest
 * --exhaustive also resumes every 60-tick slice of every golden in a new runtime. */
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const root=path.resolve(__dirname,'../..');
const bundle=new vm.Script(fs.readFileSync(path.join(root,'dist/arcade-sim.server.js'),'utf8'),{filename:'arcade-sim.server.js'});
function runtime(){const scope=vm.createContext({});bundle.runInContext(scope);return scope.ArcadeSim;}
const A=runtime(),ALL=108000;
const levels=Array.from({length:14},(_,i)=>i+1);
const golden=n=>{const g=JSON.parse(fs.readFileSync(path.join(root,'qa/golden',`story-${String(n).padStart(2,'0')}.json`),'utf8'));g.log.simVersion=A.ARCADE_SIM_VERSION;return g;};
const clone=v=>JSON.parse(JSON.stringify(v));
const random=seed=>()=>{seed=(seed+0x6d2b79f5)>>>0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};
const withMasks=(log,masks)=>({...clone(log),ticks:masks.length,inputs:A.encodeInputs(masks),claimed:{...log.claimed,ticks:masks.length}});
// Nakama turns match state into Go values between ticks: a log comes back with its keys in any order.
const reversed=v=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).reverse().map(([k,x])=>[k,reversed(x)])):v;

/** Replays `log` in slices. size(call) is the budget, sim(call) the runtime. -> {result, calls, bytes}. */
function sliced(log,size,sim=()=>A){
  let cursor=null,ticks=0,bytes=0;
  for(let call=0;;call++){
    const budget=size(call),r=sim(call).replaySlice(log,cursor,budget);
    if(r.done){assert.ok(!('cursor' in r));return {result:r,calls:call+1,bytes};}
    ticks+=budget;
    assert.deepEqual(Object.keys(r),['done','cursor','ticks']);
    assert.equal(r.done,false);
    assert.equal(r.ticks,ticks,'a slice that is not the last runs its whole budget');
    assert.ok(call<=ALL,'the replay ends');
    cursor=JSON.parse(JSON.stringify(r)).cursor;
    bytes=Math.max(bytes,cursor.length);
  }
}
function winnerOf(r){return /^player lost/.test(r.error||'')?'boss':r.ok||/^cleared at tick|^claimed /.test(r.error||'')?'player':null;}
/** The finished slice result is verifyClear's, field for field and in the same order, plus done and winner. */
function sameVerdict(log,size,sim,label){
  const whole=A.verifyClear(log),run=sliced(log,size,sim),{done,winner,...rest}=run.result;
  assert.equal(JSON.stringify(rest),JSON.stringify(whole),label);
  assert.equal(done,true);
  assert.equal(winner,winnerOf(whole),label+': winner of '+JSON.stringify(whole));
  return {...run,whole};
}
/** Progress: one line per finished step, printed at once, so a run that is stopped shows where it was. */
const note=text=>parentPort.postMessage({note:text});
const every=n=>()=>n;
const anySize=seed=>{const rng=random(seed);return ()=>rng()<.2?1+Math.floor(rng()*4):1+Math.floor(rng()*900);};

const parts={
  /** Goldens of `stages` in slices of `sizes`. */
  goldens({stages,sizes}){
    let calls=0,bytes=0;
    for(const n of stages){
      const g=golden(n);
      for(const name of sizes){
        const size={own:every(g.log.ticks),all:every(ALL),random:anySize(n)}[name]||every(name);
        const run=sameVerdict(g.log,size,undefined,`golden ${n} in slices of ${name}`);
        assert.equal(run.whole.ok,true);
        assert.equal(run.whole.endHash,g.expect.endHash);
        assert.equal(run.whole.ticks,g.expect.ticks);
        if(name===1)assert.equal(run.calls,g.log.ticks,'one call per tick, the clear on the last');
        calls+=run.calls;bytes=Math.max(bytes,run.bytes);
        note(`golden ${n} in slices of ${name}: ${run.calls}`);
      }
    }
    return `goldens ${stages.join(', ')} in slices of ${sizes.join(', ')}: ${calls} slices, largest cursor ${bytes} bytes`;
  },
  /** The fuzz logs of qa/server-sim-cases.js, held to the stored hashes, in every slice size. */
  fuzz({logs,share}){
    const stored=JSON.parse(fs.readFileSync(path.join(root,'qa/golden/fuzz.json'),'utf8')).hashes;
    assert.equal(logs.length,stored.length);
    let calls=0;
    logs.forEach((log,i)=>{
      if(i%4!==share)return;
      for(const [name,size] of [['1',every(1)],['7',every(7)],['60',every(60)],['1000',every(1000)],['all',every(ALL)],['random',anySize(100+i)]]){
        const run=sameVerdict(log,size,undefined,`fuzz log ${i} in slices of ${name}`);
        assert.equal(run.whole.endHash+':'+run.whole.ticks,stored[i],'fuzz log '+i);
        calls+=run.calls;
      }
      note(`fuzz log ${i} in six slice sizes`);
    });
    return `fuzz logs ${share}, ${share+4}, ... of ${logs.length}: ${calls} slices`;
  },
  /** Losses, early and late ends, false claims, god mode, malformed logs. */
  verdicts({stages,malformed}){
    let count=0;
    const sizes=[every(1),every(60),every(ALL),anySize(7)];
    const check=(log,winner,error,label,which=sizes)=>{
      for(const size of which){
        const {result}=sameVerdict(log,size,undefined,label);
        assert.equal(result.winner,winner,label);
        if(error instanceof RegExp)assert.match(result.error,error,label);else assert.equal(result.error,error,label);
        assert.ok(!('refused' in result),label);
        count++;
      }
    };
    for(const n of stages){
      const {log}=golden(n),masks=A.decodeInputs(log.inputs,log.ticks).masks,big=[every(60),anySize(n)];
      check(withMasks(log,masks.concat(Array(30).fill(0))),'player',/^cleared at tick \d+ but the log runs/,'inputs after the clear',big);
      check(withMasks(log,masks.slice(0,-1)),null,/^no clear within/,'one tick short of the clear',big);
      check(withMasks(log,masks.slice(0,600)),null,/^no clear within 600 ticks/,'a log that stops early');
      check(withMasks(log,Array(4000).fill(0)),'boss',/^player lost at tick/,'standing still');
      const lostAt=A.verifyClear(withMasks(log,Array(4000).fill(0))).ticks;
      check(withMasks(log,Array(lostAt).fill(0)),'boss',/^player lost at tick/,'a log that ends on the knockout');
      const claim=edit=>{const l=clone(log);edit(l.claimed);return l;};
      check(claim(c=>{c.stage++;}),'player','claimed stage disagrees with the replay','wrong stage',big);
      check(claim(c=>{c.bossId='nobody';}),'player','claimed bossId disagrees with the replay','wrong boss',big);
      check(claim(c=>{c.ticks--;}),'player','claimed ticks disagree with the replay','wrong ticks',big);
      check(claim(c=>{c.endHash='0000000000000000';}),'player','claimed endHash disagrees with the replay','wrong hash',big);
      check(claim(c=>{c.kind='clear';delete c.bossId;delete c.endHash;}),'player',undefined,'a clear report',big);
      check({...clone(log),godMode:true},null,'god mode','god mode');
      note(`verdicts of golden ${n}`);
    }
    const {log}=golden(1),quads=log.inputs.length;
    const broken=[null,undefined,0,'log',[],{},()=>{},{schema:1},
      {...log,schema:2},{...log,simVersion:'ffffffffffffffff'},{...log,seed:-1},{...log,seed:1.5},{...log,ticks:0},{...log,ticks:'many'},{...log,ticks:1e9},
      {...log,rules:null},{...log,rules:{...log.rules,level:99}},{...log,rules:{...log.rules,shieldWait:601}},{...log,loadout:{pilot:'nobody'}},
      {...log,claimed:null},{...log,claimed:{...log.claimed,kind:'score'}},{...log,godMode:undefined},
      {...log,inputs:7},{...log,inputs:''},{...log,inputs:log.inputs.slice(0,quads/2-quads/2%4)},{...log,inputs:log.inputs.slice(0,-4)},{...log,inputs:log.inputs.slice(1)},
      {...log,inputs:'!'+log.inputs.slice(1)},{...log,inputs:log.inputs.slice(0,-1)+'!'},{...log,inputs:log.inputs+'AAAA'},{...log,ticks:log.ticks+1},
      {...log,inputs:A.encodeInputs([1024]),ticks:1},{...log,inputs:'A'.repeat(32772)}];
    if(malformed)for(const bad of broken)check(bad,null,/./,'malformed log '+count);
    return `goldens ${stages.join(', ')}: ${count} losses, early and late ends and false claims${malformed?', and malformed logs':''}`;
  },
  /** Repeated, interleaved and resumed elsewhere: nothing but the arguments decides a slice. */
  purity(){
    const logs=[12,9,1].map(n=>golden(n).log),wants=logs.map(log=>JSON.stringify(A.verifyClear(log)));
    // Three runs take turns in one runtime, with a co-op run, whole replays and bad calls between their slices.
    const rng=random(5),runs=logs.map(log=>({log,cursor:null,result:null}));
    let turns=0;
    while(runs.some(r=>!r.result)){
      const run=runs[Math.floor(rng()*runs.length)];
      if(run.result)continue;
      const size=1+Math.floor(rng()*400),first=A.replaySlice(run.log,run.cursor,size);
      if(turns%5===0){A.coop.start(2,['rivet','sproto763'],turns);for(let t=0;t<50;t++)A.coop.step(rng()*1024|0,rng()*1024|0);}
      if(turns%7===0)A.verifyClear(withMasks(logs[1],Array(200).fill(1)));
      if(turns%3===0)A.replaySlice(logs[turns%logs.length],'junk',5);
      // The same call again gives the same answer to the byte, here and in a runtime that knows nothing.
      const again=(turns%4===0?runtime():A).replaySlice(reversed(run.log),run.cursor,size);
      assert.equal(JSON.stringify(again),JSON.stringify(first),'slice '+turns+' repeated');
      if(first.done)run.result=first;else run.cursor=first.cursor;
      turns++;
      if(turns%25===0)note(`interleaved slice ${turns}`);
    }
    runs.forEach((run,i)=>{const {done,winner,...rest}=run.result;assert.equal(JSON.stringify(rest),wants[i],'interleaved run '+i);assert.equal(winner,'player');});
    return `three interleaved runs: ${turns} slices, each repeated`;
  },
  /** Every slice in a runtime created for it. A resumed run's cursor is also that of a run that never stopped. */
  fresh({stages,size}){
    let calls=0;
    for(const n of stages){
      const {log}=golden(n),run=sameVerdict(log,every(size),()=>runtime(),`golden ${n}, a new runtime per ${size}-tick slice`);
      assert.equal(run.whole.ok,true);calls+=run.calls;
      let cursor=null,ticks=0;
      for(let r;size>=1000&&!(r=runtime().replaySlice(log,cursor,size)).done;){
        cursor=r.cursor;ticks+=size;
        assert.equal(cursor,A.replaySlice(log,null,ticks).cursor,`golden ${n}: the state after ${ticks} ticks`);
      }
      note(`golden ${n}, a new runtime per ${size}-tick slice`);
    }
    return `goldens ${stages.join(', ')}: ${calls} slices of ${size} ticks, each in a new runtime`;
  },
  /** An engine that prints one fraction in forty as its neighbour, wherever it prints numbers. */
  misprint({stages}){
    const scope=vm.createContext({}),print=vm.runInContext('String',scope),{JSON:own}=vm.runInContext('({JSON})',scope),json=own.stringify,view=new DataView(new ArrayBuffer(8));
    let wrong=0;
    const off=v=>{
      if(typeof v!=='number'||v%1===0||!Number.isFinite(v))return v;
      view.setFloat64(0,v);
      if((view.getUint32(4)^view.getUint32(0))%40)return v;
      wrong++;return v*(1+2**-52);
    };
    scope.String=Object.assign(v=>print(off(v)),{fromCharCode:print.fromCharCode});
    own.stringify=v=>json(v,(_,item)=>off(item));
    bundle.runInContext(scope);
    let calls=0;
    for(const n of stages){
      const {log}=golden(n);
      assert.equal(scope.ArcadeSim.verifyClear(log).ok,true,'a whole replay prints no numbers');
      calls+=sameVerdict(log,every(60),()=>scope.ArcadeSim,`golden ${n} where numbers are misprinted`).calls;
      // In an engine that prints them well, the state in a cursor is the co-op snapshot, letter for letter.
      for(let cursor=null,r;!(r=A.replaySlice(log,cursor,331)).done;){cursor=r.cursor;assert.equal(cursor.slice(cursor.indexOf('{')),A.coop.snapshot());}
      note(`golden ${n} where numbers are misprinted`);
    }
    assert.ok(wrong>1000,'the engine did misprint: '+wrong);
    return `goldens ${stages.join(', ')} with ${wrong} misprinted numbers: ${calls} slices`;
  },
  /** Calls that get no answer: a bad budget, or a cursor that does not continue this log. */
  refusals(){
    let count=0;
    const {log}=golden(5),other=golden(6).log;
    const refused=(l,cursor,ticks,error,label)=>{
      let r;
      assert.doesNotThrow(()=>{r=A.replaySlice(l,cursor,ticks);},label);
      assert.equal(r.done,true,label+' '+JSON.stringify(r).slice(0,200));
      assert.equal(r.refused,true,label);assert.equal(r.ok,false,label);assert.equal(r.winner,null,label);
      assert.match(r.error,error,label);
      assert.equal(r.simVersion,A.ARCADE_SIM_VERSION);assert.equal(r.ticks,0);assert.equal(r.endHash,A.EMPTY_HASH);assert.equal(r.godMode,false);
      count++;
    };
    const {cursor}=A.replaySlice(log,null,1500),{cursor:foreign}=A.replaySlice(other,null,1500);
    for(const bad of [0,-1,1.5,NaN,Infinity,-Infinity,ALL+1,'60',null,undefined,{},[60],true])refused(log,null,bad,/^maxTicks must be/,'maxTicks '+String(bad));
    refused(log,cursor,0,/^maxTicks must be/,'a bad budget with a good cursor');
    // Only null starts a replay: a cursor lost on the way must not quietly start over.
    for(const bad of [undefined,'',0,false,7,{},[],[cursor],{cursor},'null','ARS1',cursor.slice(0,40),cursor.slice(0,-1),cursor.slice(1),cursor+' ',cursor+cursor,cursor.toUpperCase()])refused(log,bad,60,/^cursor /,'cursor '+String(bad).slice(0,40));
    // One changed character anywhere.
    const rng=random(11);
    for(let i=0;i<400;i++){
      const at=i<120?i:Math.floor(rng()*cursor.length),ch=cursor[at],to=/[0-8]/.test(ch)?String(+ch+1):ch==='a'?'b':'a';
      refused(log,cursor.slice(0,at)+to+cursor.slice(at+1),60,/^cursor /,'cursor changed at '+at);
    }
    refused(log,cursor.replace(A.ARCADE_SIM_VERSION,'0123456789abcdef'),60,/^cursor is from sim version 0123456789abcdef, server /,'another version');
    // Another log, however close.
    refused(log,foreign,60,/^cursor belongs to a different log/,'another run\'s cursor');
    const masks=A.decodeInputs(log.inputs,log.ticks).masks,late=masks.slice();late[masks.length-5]^=1;
    const near={seed:{...log,seed:log.seed+1},shieldWait:{...log,rules:{...log.rules,shieldWait:1}},pilot:{...log,loadout:{pilot:'sproto763'}},level:{...log,rules:{...log.rules,level:6}},
      inputs:withMasks(log,late),length:withMasks(log,masks.slice(0,-1))};
    for(const [what,l] of Object.entries(near))refused(l,cursor,60,/^cursor belongs to a different log/,'a log that differs in '+what);
    // The log was good when the replay began, so a bad one now is the caller's mistake, not a verdict.
    for(const l of [null,undefined,{},{...log,ticks:0},{...log,inputs:null},{...log,godMode:true},{...log,simVersion:'ffffffffffffffff'}])refused(l,cursor,60,/^cursor belongs to a different log/,'an unusable log');
    const hostile={get schema(){throw Error('no');}};
    refused(hostile,cursor,60,/^cursor /,'a log that throws');
    assert.equal(A.replaySlice(hostile,null,60).error,A.verifyClear(hostile).error);
    // And the good cursor still works after all that.
    assert.equal(A.replaySlice(log,cursor,ALL).ok,true);
    return `${count} refused calls`;
  },
  /** The claim is the one part of a log whose size nothing limits. It decides the verdict and costs a slice nothing. */
  claims(){
    const {log}=golden(5),nested=depth=>{let v=[];for(let i=0;i<depth;i++)v=[v];return v;};
    const huge={'a long text':'x'.repeat(200000),'deep arrays':nested(20000),'a wide list':Array(100000).fill(7)};
    let count=0;
    for(const [what,value] of Object.entries(huge))for(const field of ['stage','bossId','ticks','endHash','kind','note']){
      const {result}=sameVerdict({...log,claimed:{...log.claimed,[field]:value}},every(2000),undefined,`${what} as claimed.${field}`);
      assert.ok(!result.refused);assert.equal(result.ok,field==='note');count++;
      if(field==='note')note(`claims with ${what}`);
    }
    // No slice but the last looks at the claim, except at its kind, which every log needs.
    let reads=0;
    const watched={...log,claimed:Object.defineProperties({kind:log.claimed.kind},Object.fromEntries(['stage','bossId','ticks','endHash'].map(k=>[k,{enumerable:true,get(){reads++;return log.claimed[k];}}])))};
    let cursor=null,r,early=0;
    while(!(r=A.replaySlice(watched,cursor,500)).done){cursor=r.cursor;early+=reads;reads=0;}
    assert.equal(early,0,'slices read the claim before the end');
    assert.ok(r.ok&&reads>=4);
    // So the claim that counts is the one in the log given with the last slice.
    const late={...log,claimed:{...log.claimed,stage:6}},{done,winner,...rest}=A.replaySlice(late,cursor,ALL);
    assert.equal(JSON.stringify(rest),JSON.stringify(A.verifyClear(late)));assert.equal(winner,'player');
    return `${count} huge or deeply nested claims`;
  },
  /** No replay leaves a trace: every variable that the cursor does not carry, inside modules too, keeps its value. */
  async variables({logs}){
    const {buildSimSource,withVariables}=await import(path.join(root,'tools/build-server-sim.mjs')),{source}=buildSimSource();
    /** The whole value as text: objects by content, functions by identity plus whatever hangs on them. */
    const ids=new Map(),picture=value=>{
      const seen=new Map();
      return (function show(v){
        if(typeof v==='string')return JSON.stringify(v);
        if(v===null||(typeof v!=='object'&&typeof v!=='function'))return Object.is(v,-0)?'-0':String(v);
        if(seen.has(v))return '#'+seen.get(v);
        seen.set(v,seen.size);
        let text='';
        if(typeof v==='function'){if(!ids.has(v))ids.set(v,ids.size);text='f'+ids.get(v);}
        const kind=Object.prototype.toString.call(v).slice(8,-1);
        if(kind==='Set'||kind==='Map')v.forEach((x,k)=>{text+='<'+show(k)+show(x)+'>';});
        if(kind==='DataView')for(let i=0;i<v.byteLength;i++)text+=v.getUint8(i)+' ';
        return kind+text+'{'+Reflect.ownKeys(v).map(k=>{const p=Object.getOwnPropertyDescriptor(v,k);return String(k)+':'+('value' in p?show(p.value):'accessor');}).join()+'}';
      })(value);
    };
    const holdsFunction=(v,seen=new Set())=>typeof v==='function'||(v!==null&&typeof v==='object'&&!seen.has(v)&&!!seen.add(v)&&
      (Object.values(v).some(x=>holdsFunction(x,seen))||(/Set|Map/.test(Object.prototype.toString.call(v))&&[...v].some(x=>holdsFunction(x,seen)))));
    /** -> {count, changed, hiding}: variables compared, those a replay changed, and functions that came out of a call. */
    const trace=(text,runs)=>{
      const probe=withVariables(text),scope=vm.createContext({ARCADE_SIM_VERSION:A.ARCADE_SIM_VERSION});
      vm.runInContext(`var ArcadeSim=(function(){'use strict';\n${probe.source}\nreturn api;})();`,scope);
      const sim=scope.ArcadeSim,kept=()=>Object.entries(sim._variables()).filter(([name])=>!probe.exempt.has(name));
      const before=new Map(kept().map(([name,v])=>[name,picture(v)]));
      for(const log of runs)sliced(log,every(777),()=>sim);
      return {count:before.size,changed:kept().filter(([name,v])=>picture(v)!==before.get(name)).map(([name])=>name),
        hiding:kept().filter(([name,v])=>probe.made.includes(name)&&holdsFunction(v)).map(([name])=>name)};
    };
    const {count,changed,hiding}=trace(source,[...levels.map(n=>golden(n).log),...logs]);
    assert.ok(count>300,'the check sees the simulation\'s variables: '+count);
    assert.deepEqual(changed,[],'a replay changes variables that the cursor does not carry');
    // api is written out in server-entry.js; the call in it only lists the levels. (cosmeticRandom hides its
    // position too, but the cursor carries that.)
    assert.deepEqual(hiding,['api'],'a function that came out of a call can hide state: carry it, or list it here with the reason');
    // Writes that uncarriedState cannot see.
    const at='function update(){',log=golden(14).log;
    for(const [what,declaration,use,found] of [
      ['a row under another name','const TABLE=[{n:0}];','const row=TABLE[0];row.n++;','changed'],
      ['a loop over rows','const TABLE=[{n:0}];','for(const row of TABLE)row.n++;','changed'],
      ['forEach','const TABLE=[{n:0}];','TABLE.forEach(row=>{row.n++;});','changed'],
      ['a table given to a function','const TABLE={n:0};function bump(t){t.n++;}','bump(TABLE);','changed'],
      ['a row inside a module','const Module=(()=>{const TABLE=[{n:0}];return{tick(){const row=TABLE[0];row.n++;}};})();','Module.tick();','changed'],
      ['a closure from a named function','function counter(){let n=0;return()=>++n;}const TABLE=counter();','TABLE();','hiding']
    ]){assert.ok(trace(source.replace(at,declaration+'\n'+at+use),[log])[found].some(name=>name.endsWith('TABLE')),'the check notices '+what);note('variables: notices '+what);}
    return `${count} variables unchanged by ${levels.length+logs.length} replays`;
  },
  /** What the cursor has to carry: every variable of the simulation, and nothing JSON would lose. */
  async state({stages}){
    const {loadSourceSim,buildSimSource,uncarriedState}=await import(path.join(root,'tools/build-server-sim.mjs'));
    const {source}=buildSimSource();
    assert.deepEqual(uncarriedState(source),[],'every variable the simulation visibly changes is in the cursor or listed with a reason');
    const inject=(declaration,use)=>{
      const at='function update(){';
      assert.equal(source.split(at).length,2,'the test still finds update()');
      return uncarriedState(source.replace(at,declaration+'\n'+at+use));
    };
    for(const [what,declaration,use,name] of [
      ['a counter','let forgotten=0;','forgotten++;','forgotten'],
      ['an assignment','let forgotten;','forgotten=time;','forgotten'],
      ['a destructured assignment','let forgotten;','({time:forgotten}=simState());','forgotten'],
      ['a filled table','const forgotten={};','forgotten.last=time;','forgotten'],
      ['a filled list','const forgotten=[];','forgotten.push(time);','forgotten'],
      ['a set','const forgotten=new Set();','forgotten.add(time);','forgotten'],
      ['Object.assign','const forgotten={};','Object.assign(forgotten,{time});','forgotten'],
      ['a variable inside a module','const Module=(()=>{let forgotten=0;return{tick(){forgotten++;}};})();','Module.tick();','Module.forgotten']
    ])assert.ok(inject(declaration,use).some(e=>e.includes(name)),'the build notices '+what+': '+JSON.stringify(inject(declaration,use)));
    assert.deepEqual(inject('let unchanged=3;','if(unchanged>4)return;'),[],'a constant is not state');

    // The state itself: plain data, and no object reachable twice unless it is a constant table's row.
    const sim=loadSourceSim({dev:true}),D=sim._dev;
    let states=0;
    for(const n of stages){
      const {log}=golden(n),{masks}=sim.decodeInputs(log.inputs,log.ticks);
      D.reset(sim.levels.findIndex(l=>l.stage===n),log.loadout.pilot,log.rules.shieldWait,log.seed);
      for(let t=0;t<masks.length;t++){
        D.step(masks[t]);
        if(t%11)continue;
        states++;
        const seen=new Set();
        (function walk(v,at){
          assert.notEqual(typeof v,'function',at+' is a function');
          if(v===null||typeof v!=='object')return;
          if(/^state\.codeShots\.\d+\.attack$/.test(at))return; // a row of CODE_SHOTS, never written to
          assert.ok(!seen.has(v),at+' is shared with another part of the state');seen.add(v);
          const kind=Object.prototype.toString.call(v);
          if(kind==='[object Set]'){v.forEach(x=>walk(x,at+'{}'));return;}
          assert.ok(kind==='[object Object]'||kind==='[object Array]',at+' is '+kind);
          if(kind==='[object Array]')assert.equal(Object.keys(v).length,v.length,at+' has holes');
          for(const k of Object.keys(v))walk(v[k],at+'.'+k);
        })(D.state(),'state');
      }
      note(`state of golden ${n}`);
    }
    // Values plain JSON changes, put into a live state, come back with the same bits.
    const odd=[-0,NaN,Infinity,-Infinity,undefined,5e-324,0.1+0.2,-1.7976931348623157e308,'"\\\u2028é😀',null,true,[],{},new Set([3,-0,'a']),[undefined,[-0]],{a:undefined,b:{$n:'NaN',$u:1,$s:[],$o:[]}}];
    const live=D.state(),want=hashWith(odd);
    function hashWith(values){live.player.odd=values;return sim.coop.hash();}
    sim.coop.restore(sim.coop.snapshot());
    assert.equal(sim.coop.hash(),want,'odd values survive a snapshot');
    return `state of goldens ${stages.join(', ')}: ${states} states hold only plain, unshared data`;
  }
};

const SIZES=[1,7,60,1000,'all','own','random'],SINGLE={'single-a':[10,1,5],'single-b':[9,2,6,11],'single-c':[8,7,3,14],'single-d':[12,4,13]};
/** What each group runs: [part, options], one worker each; `logs` stands for the fuzz logs. A single tick a slice is most of the work: every
 * tick then reads and writes the whole state. */
const groups={
  ...Object.fromEntries(Object.entries(SINGLE).map(([name,stages])=>[name,stages.map(n=>['goldens',{stages:[n],sizes:[1]}])])),
  sizes:Object.values(SINGLE).map(stages=>['goldens',{stages,sizes:SIZES.filter(size=>size!==1)}]),
  fuzz:[...[0,1,2,3].map(share=>['fuzz',{logs:true,share}]),['variables',{logs:true}]],
  verdicts:[1,7,11,12].map(n=>['verdicts',{stages:[n],malformed:n===1}]),
  state:[['state',{stages:[1,5,7,9,11,12]}],['state',{stages:[2,3,4,6,8,10,13,14]}]],
  rest:[['purity'],['refusals'],['claims'],['misprint',{stages:[1,3,7,12]}],...Object.values(SINGLE).map(stages=>['fresh',{stages,size:1000}])]
};
let fuzz;
/** The logs alone: the cases make them on the way, and here nothing is replayed for it (the cases cut a cursor
 * into pieces, which JSON does not show). Were the logs to differ from the real ones, the fuzz part would miss
 * the stored hashes. */
function fuzzLogs(){
  if(fuzz)return fuzz;
  const none={ok:false,simVersion:A.ARCADE_SIM_VERSION,godMode:false,ticks:0,endHash:A.EMPTY_HASH,error:'not replayed'};
  fuzz=require(path.join(root,'qa/server-sim-cases.js'))({...A,verifyClear:()=>({...none}),replaySlice:()=>Object.defineProperty({...none,done:true,winner:null},'cursor',{value:''})},levels.map(golden),null,()=>0).fuzzLogs;
  assert.equal(fuzz.length,24);return fuzz;
}

if(!isMainThread){
  Promise.resolve(parts[workerData.part](workerData.options||{})).then(text=>parentPort.postMessage({done:text}));
}else{
  const started=performance.now(),seconds=()=>((performance.now()-started)/1000).toFixed(1).padStart(6)+' s  ';
  const asked=process.argv.slice(2).filter(a=>!a.startsWith('--')),exhaustive=process.argv.includes('--exhaustive');
  // Nothing may drop out: run-all starts every group, every part belongs to one, and between them the
  // golden groups play all fourteen goldens in every slice size.
  const listed=/^ \* run-all groups: (.+)$/m.exec(fs.readFileSync(__filename,'utf8'))[1].split(' ');
  assert.deepEqual(listed,Object.keys(groups),'the groups in the header, which qa/run-all.mjs starts');
  for(const name of asked)assert.ok(groups[name],'no group '+name+'; there are '+listed.join(', '));
  assert.deepEqual(Object.values(SINGLE).flat().sort((a,b)=>a-b),levels,'every golden is in one of the single groups');
  assert.deepEqual([...new Set(Object.values(groups).flat().map(([part])=>part))].sort(),Object.keys(parts).sort(),'every part belongs to a group');
  const jobs=(asked.length?asked:listed).flatMap(name=>groups[name]).map(([part,options])=>[part,options?.logs?{...options,logs:fuzzLogs()}:options]);
  if(exhaustive)jobs.push(...[[1,2,3,4],[5,6,7],[8,9,10],[11,12,13,14]].map(stages=>['fresh',{stages,size:60}]));
  console.log(seconds()+'start: '+(asked.join(', ')||'all groups')+', '+jobs.length+' parts');
  const run=([part,options])=>new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:{part,options}});
    let text='';
    worker.on('message',m=>{if(m.done)text=m.done;console.log(seconds()+(m.done?'PASS '+m.done:'  '+m.note));});
    worker.on('error',e=>{e.message=part+': '+e.message;reject(e);});
    worker.on('exit',code=>code||!text?reject(Error(part+' stopped with code '+code)):resolve());
  });
  // As many workers at a time as there are processors.
  const next=async()=>{while(jobs.length)await run(jobs.shift());};
  Promise.all(Array.from({length:Math.max(2,require('node:os').availableParallelism())},next))
    .then(()=>console.log(seconds()+'replay slices passed'),e=>{console.error(e);process.exit(1);});
}
