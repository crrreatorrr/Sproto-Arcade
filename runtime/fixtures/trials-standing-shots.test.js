/* C-03: a target authored across a standing shot line must be hittable by that shot. The fitted
 * collision boxes (sprite-hitboxes.js) replace the authored ones, and three of them ended above the
 * floor's shot line. Every ground phase of every encounter is checked, then the reported three are
 * played: stand still, face the machine and count damage while the target is open. */
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||path.join(__dirname,'../..')),scope=vm.createContext({console,Image:class{}});scope.window=scope;
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
// density-attacks.js is left out: the barrage pauses player fire and has its own tests.
const files=[...html.matchAll(/<script src="([^"?]+)/g)].map(m=>m[1]).filter(f=>/^(assets|levels|sprite-hitboxes|sprotel-art|phase-powerups|redkev-gallery|speedboat)\.js$|^runtime\/(contract|sprite-bounds|weapons\/weapons|core\/world)\.js$|^stages\//.test(f));
for(const f of files)vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),scope,{filename:f});
const A=scope.Arcade,stages=[...A.stages.values()];assert.equal(stages.length,14);
const crosses=(b,floor)=>floor-20>b.y&&floor-26<b.y+b.h;
const checked=new Set(),missed=new Set();
for(const stage of stages)for(const phase of stage.phases.keys()){
 if(['flight','orbit'].includes(stage.phases[phase].mode))continue; // these aim at the target
 const w=new A.World(stage,{phase,seed:777,practice:true});
 for(let tick=0;tick<1500&&w.state==='playing';tick++){
  w.player.hp=5;w.step({});
  for(const t of w.targets){
   if(t.removed)continue;
   const box=w.collisionBounds('targets',t.id,t),floors=w.platforms.filter(p=>!p.removed&&p.active!==false);
   const name=`${stage.id} P${phase+1} ${t.id.replace(/-\d+/g,'')}`;
   const moving=floors.filter(p=>p.prevY!==undefined);
   for(const p of floors){
    if(moving.includes(p)||!crosses(t,p.y))continue;
    checked.add(name+' from floor '+p.y);
    if(!crosses(box,p.y))missed.add(`${name} from floor ${p.y} (box ends at ${Math.round(box.y+box.h)})`);
   }
   // Neon's signs move up and down past the drive, so one of them has to line up at any moment.
   if(moving.some(p=>crosses(t,p.y))){checked.add(name+' from a moving sign');if(!moving.some(p=>crosses(box,p.y)))missed.add(name+' from every moving sign');}
  }
 }
}
for(const id of ['13-redkev P1 marina-vent','13-redkev P2 marina-vent','02-last-light P1 light-iris','02-last-light P2 light-iris'])assert.ok(checked.has(id+' from floor 600'),id+' was checked');
assert.deepEqual([...missed],[],'standing shots reach every target authored on their line');
for(const [id,phase,target] of [['13-redkev',0,'marina-vent'],['13-redkev',1,'marina-vent'],['02-last-light',1,'light-iris']]){
 const stage=A.stages.get(id),w=new A.World(stage,{phase,seed:777,practice:true}),t=w.targets.find(v=>v.id===target);let hits=0;
 const box=w.collisionBounds('targets',t.id,t),plain=w.collisionBounds('targets',t.id,{...t,standingFloor:undefined});
 assert.equal(box.y,plain.y,id+': only the bottom edge moves');assert.equal(box.x,plain.x);assert.equal(box.w,plain.w);assert.ok(crosses(box,600));
 for(let i=0;i<300;i++){t.open=true;t.hp=t.maxHp;w.hazards=[];w.player.hp=5;w.phaseTick=200;w.updateShots();if(i%12===0)w.autoFire();hits+=w.events.filter(e=>e.type==='targetHit'&&e.target===target).length;w.events=[];}
 assert.ok(hits>=15,`${id} P${phase+1}: ${hits} standing shots hit the open target`);
}
console.log('PASS standing shots reach every target authored on their line:',checked.size,'target and floor pairs in',stages.length,'encounters');
