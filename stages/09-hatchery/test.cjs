const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'../..'),scope=vm.createContext({});
const runtime=path.resolve(process.argv[2]||path.join(root,'runtime/core/world.js'));
// Isolate the authored encounter contract; qa/density-modern.test.cjs covers the barrage.
for(const file of [path.join(root,'phase-powerups.js'),path.join(root,'runtime/contract.js'),runtime,path.join(__dirname,'stage.js')])vm.runInContext(fs.readFileSync(file,'utf8'),scope);
const A=scope.Arcade,stage=A.stages.get('09-hatchery');
const w=new A.World(stage,{seed:37});let target=null,jumped=false;
for(let t=0;t<6000&&w.state!=='clear'&&w.state!=='lost';t++){
 if(w.state==='transition'){w.step({});continue;}
 const p=w.player;
 if(w.phaseIndex===0){
  if(p.grounded&&p.y>500){target=w.platforms.filter(q=>q.y<p.y-10&&q.y>=p.y-145&&q.active!==false).sort((a,b)=>b.y-a.y)[0];jumped=false;}
  if(p.y===500&&p.grounded)w.step({right:p.x<820,shield:p.shieldWait===0});
  else if(target){const destination=Math.max(target.x+40,Math.min(target.x+target.w-40,p.x)),dx=destination-p.x;
   const input={left:dx<-5,right:dx>5,jump:p.grounded||(!jumped&&p.vy>0&&p.y>target.y-20),shield:p.shieldWait===0};
   if(input.jump&&!p.grounded)jumped=true;w.step(input);
  }else w.step({});
 }else{
  // Conveyor shells deflect autofire: crack the one in the firing lane with the standard missile (C).
  const lane=w.data.pods.some(q=>q.state==='shell'&&q.x+78>p.x&&q.x<1250&&p.y-26>=q.y&&p.y-26<=q.y+100);
  w.step({right:p.facing<0,shield:p.shieldWait===0,beam:lane&&!p.beamWait,jump:p.grounded&&w.phaseTick>=690&&w.phaseTick%300===120});
 }
}
assert.equal(w.state,'clear');assert.ok(w.player.hp>0);assert.equal(w.weapons,null);
console.log('PASS Hatchery base-kit full run',w.tick,'ticks HP',w.player.hp);
const podWorld=new A.World(stage),pod=podWorld.data.pods[0],shell=podWorld.targets.find(t=>t.id===pod.id+'-shell'),foot=podWorld.platforms.find(t=>t.id===pod.id+'-foot');
assert.equal(pod.state,'shell');assert.equal(foot.active,undefined);podWorld.damageTarget(shell,2,'fixture-shot');assert.equal(pod.state,'broken');assert.equal(foot.active,false);assert.ok(podWorld.data.openUntil>0);
const hatchWorld=new A.World(stage),hatchFoot=hatchWorld.platforms.find(t=>t.id==='pod-a-foot');hatchWorld.phaseTick=299;hatchWorld.step({});assert.equal(hatchWorld.data.pods[0].state,'hatched');assert.equal(hatchFoot.active,false);assert.ok(hatchWorld.hazards.some(h=>h.source==='09-hatchery/hatch-timer'));
const lane=new A.World(stage,{phase:1,practice:true});lane.step({});const core=lane.targets.find(t=>t.id==='crawler-hatch');assert.equal(core.open,false);const blocker=lane.targets.find(t=>t.id==='conveyor-first-shell');const oldX=blocker.x;lane.step({});assert.ok(blocker.x<oldX);lane.damageTarget(blocker,2,'fixture-shot');lane.step({});assert.equal(core.open,true);assert.equal(lane.data.pods[0].state,'broken');
const untouched=new A.World(stage,{phase:1});untouched.phaseTick=10;stage.phases[1].update(untouched);assert.equal(untouched.targets[0].hp,18);assert.equal(untouched.state,'playing');
// ARC-008: with no input, autofire glances off the conveyor shells, so Phase 2 never clears on its own.
for(const seed of [17,37,777]){const idle=new A.World(stage,{seed,phase:1,practice:true});let deflected=0;
 for(let i=0;i<3000&&idle.state==='playing';i++){idle.step({});deflected+=idle.events.filter(e=>e.type==='targetDeflect').length;}
 assert.notEqual(idle.state,'clear','idle Phase 2 must not clear (seed '+seed+')');assert.equal(idle.targets.find(t=>t.id==='crawler-hatch').hp,18,'the hatch takes no autofire damage behind a shell');assert.ok(deflected>0,'autofire hits the shell and stops');}
{const p2=new A.World(stage,{phase:1,practice:true});const shell=p2.targets.find(t=>t.id==='conveyor-first-shell');p2.shots.push({id:'auto-qa',x:shell.x-20,y:shell.y+40,w:10,h:6,vx:16,vy:0,damage:1,ttl:10,hit:new Set()});p2.updateShots();assert.equal(shell.hp,2,'autofire does no damage to a conveyor shell');
 p2.shots.push({id:'beam-qa',x:shell.x-20,y:shell.y+40,w:16,h:12,vx:28,vy:0,damage:4,piercing:true,ttl:10,hit:new Set(),type:'beam'});p2.updateShots();assert.equal(p2.data.pods[0].state,'broken','the C missile cracks it');
 const p1=new A.World(stage),tier=p1.targets.find(t=>t.id==='pod-a-shell');p1.shots.push({id:'auto-qa',x:tier.x-20,y:tier.y+40,w:10,h:6,vx:16,vy:0,damage:1,ttl:10,hit:new Set()});p1.updateShots();assert.equal(tier.hp,1,'Phase 1 footing shells still take autofire');}
console.log('PASS pod shell/break/hatch footing lifecycle, moving shell and actual lane gate; idle Phase 2 does not clear');
// ARC-011: finished pods leave the world's arrays. 12,000 ticks of a seeded random player in each
// practice phase (player and core kept alive) used to end with 64 targets and 67 platforms (phase 1)
// and 52 and 52 (phase 2); the live set now stays small.
for(const phase of [0,1]){const fuzz=new A.World(stage,{seed:4242,phase,practice:true});let r=4242,most={targets:0,platforms:0,pods:0};
 const keys=['left','right','jump','dash','beam','bomb'];
 for(let i=0;i<12000&&fuzz.state==='playing';i++){r=(r*1103515245+12345)>>>0;const input={};for(const [k,key] of keys.entries())if((r>>>(k*4))%5===0)input[key]=true;fuzz.player.hp=Math.max(fuzz.player.hp,3);for(const t of fuzz.targets)if(t.id==='incubator-core'||t.id==='crawler-hatch')t.hp=1e9;fuzz.step(input);
  most={targets:Math.max(most.targets,fuzz.targets.length),platforms:Math.max(most.platforms,fuzz.platforms.length),pods:Math.max(most.pods,fuzz.data.pods.length)};}
 assert.equal(fuzz.state,'playing','the fuzz run stays in phase '+(phase+1));assert.ok(fuzz.tick>=12000);
 assert.ok(most.targets<=12&&most.platforms<=16&&most.pods<=10,'phase '+(phase+1)+' arrays stay bounded: '+JSON.stringify(most));
 assert.ok(fuzz.targets.every(t=>!t.removed)&&fuzz.platforms.every(p=>!p.removed),'no removed entries remain');
 console.log('PASS Hatchery phase',phase+1,'arrays stay bounded over 12000 ticks',JSON.stringify(most));}
