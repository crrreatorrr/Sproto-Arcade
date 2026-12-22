/* No phase listed here may be won by a player who stands still or only taps dash. Whole encounters
 * run with their real barrages and pickups; the probe never touches HP, targets or phase state. */
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||path.join(__dirname,'../..')),scope=vm.createContext({console,Image:class{}});scope.window=scope;
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const files=[...html.matchAll(/<script src="([^"?]+)/g)].map(m=>m[1]).filter(f=>/^(assets|levels|sprite-hitboxes|sprotel-art|density-attacks|phase-powerups|redkev-gallery|speedboat)\.js$|^runtime\/(contract|sprite-bounds|weapons\/weapons|core\/world)\.js$|^stages\//.test(f));
for(const f of files)vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),scope,{filename:f});
vm.runInContext('ArcadePhasePowerups.assetsReady=true',scope);
const A=scope.Arcade;let runs=0;
function play(id,phase,seed,input){
 const w=new A.World(A.stages.get(id),{seed,phase,practice:true,pickupAttempt:0});runs++;
 for(let t=0;t<6000&&w.state==='playing';t++)w.step(input(t,w));
 return w.state;
}
// Walk to x, turn to face, then never touch a key again.
const standAt=(x,face)=>{let stage=0;return (t,w)=>{const p=w.player;
 if(stage===0){if(Math.abs(p.x-x)>=8)return p.x<x?{right:true}:{left:true};stage=1;}
 if(stage===1){stage=2;if(p.facing!==face)return face>0?{right:true}:{left:true};}
 return {};};};
function passive(id,phase){
 const name=id+' P'+(phase+1);
 for(const seed of [1,2,3,9,17,777])assert.equal(play(id,phase,seed,()=>({})),'lost',name+': standing still, seed '+seed);
 for(let x=60;x<=1220;x+=80)for(const face of [1,-1])assert.equal(play(id,phase,9,standAt(x,face)),'lost',name+': standing at '+x+' facing '+face);
 for(const period of [8,14,20,26,32,40,44,50,60])for(let offset=0;offset<period;offset+=7)
  assert.equal(play(id,phase,1,t=>({dash:t%period===offset})),'lost',`${name}: dash every ${period} ticks from ${offset}`);
}
const checks={
 // G-01: dash taps alone won Marina phase 2, unhurt. They pin the boat to the arena's edge, where a
 // dash went nowhere and still counted as passing the front.
 marina(){
  passive('01-marina',1);
  const front=x=>{const w=new A.World(A.stages.get('01-marina'),{seed:1,phase:1,practice:true}),p=w.player;p.x=x;
   for(let t=0;t<400&&w.state==='playing';t++){const h=w.hazards.find(v=>v.rule==='dash'&&v.age>=v.windup&&!v.resolved);
    w.step(h&&h.x-p.x<85&&h.x>p.x&&!p.dashWait?{dash:true,right:true}:{});
    const e=w.events.find(v=>v.source==='marina.pressure-lock.front'&&(v.type==='counter'||v.type==='hit'));if(e)return {type:e.type,cue:w.cueText};}
   throw Error('the front never arrived');};
  for(const x of [100,265,500,650])assert.equal(front(x).type,'counter','a timed dash from '+x+' passes the front');
  const edge=front(790);assert.equal(edge.type,'hit','a dash against the edge does not');assert.match(edge.cue,/NO ROOM TO DASH/,'and the cue says why');
 },
 // C-02: one missile opened Hatchery phase 2 for long enough to win it standing still.
 hatchery(){
  passive('09-hatchery',1);
  for(let at=0;at<600;at+=10)assert.equal(play('09-hatchery',1,9,t=>({beam:t===at})),'lost','Hatchery P2: one missile at tick '+at);
 },
 // C-03: standing shots reach Red Kev's vent, so standing still won his phase 1 for one hit.
 redkev(){passive('13-redkev',0);},
};
// A single check can be named: node trials-passive-play.test.js <root> redkev
const wanted=process.argv[3]?[process.argv[3]]:Object.keys(checks);
for(const name of wanted)checks[name]();
console.log('PASS standing still and dash taps win none of the listed phases:',wanted.join(', '),runs,'runs');
