/* Echo Decoy's only effect is Weapons.redirect on an eligible aimed volley (w.redirectVolley). A stage
   that offers it must send one, or the pickup takes the slot and a charge for nothing (ARC-007; the
   rule stages/04-ranch/timing.md and 08-crown/timing.md already state). The slot and its charges carry
   across phases, so the check is per stage; the per-phase counts are printed. */
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),stagesDir=path.join(root,'stages');
const ids=fs.readdirSync(stagesDir).filter(d=>fs.existsSync(path.join(stagesDir,d,'stage.js'))).sort();
const offers=id=>{const m=/eligibleWeapons:\[([^\]]*)\]/.exec(fs.readFileSync(path.join(stagesDir,id,'stage.js'),'utf8'));return m?m[1].includes("'echo-decoy'"):false;};
const decoy=ids.filter(offers);
// Static: every stage that offers the decoy routes something through redirectVolley.
for(const id of decoy)assert.match(fs.readFileSync(path.join(stagesDir,id,'stage.js'),'utf8'),/redirectVolley\(/,id+' offers Echo Decoy but never calls w.redirectVolley');
for(const id of ['07-moonkeep','09-hatchery','12-codebreak','14-sprotel-bitcoin'])assert.ok(!decoy.includes(id),id+' has no eligible aimed volley, so it must not offer Echo Decoy');
// Runtime: each decoy stage actually sends an eligible volley in scripted play (6000 ticks per phase, HP held).
const scope=vm.createContext({});
for(const f of ['density-attacks.js','phase-powerups.js','runtime/contract.js','runtime/core/world.js','runtime/weapons/weapons.js'])vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),scope,{filename:f});
const report={};
for(const id of decoy){
 vm.runInContext(fs.readFileSync(path.join(stagesDir,id,'stage.js'),'utf8'),scope,{filename:id});
 const S=[...scope.Arcade.stages.values()].find(s=>s.id===id);assert.ok(S,id+' registers');
 // Scripted drivers: a seeded random walk, steady right with a dash at each marked front, and steady
 // right with no dash (a player held at a Verse Gate rift; Verse sends its aimed drone volleys only then).
 const drivers=[()=>{let r=9;const rand=()=>((r=(r*1103515245+12345)>>>0)/4294967296);return()=>({right:rand()<.6,left:rand()<.2,up:rand()<.3,down:rand()<.2,jump:rand()<.05,dash:rand()<.03});},
  ()=>w=>({right:true,dash:w.hazards.some(h=>h.rule==='dash'&&!h.resolved&&h.age>=(h.windup||0)&&h.x-w.player.x<190&&h.x>=w.player.x)}),
  ()=>()=>({right:true})];
 report[id]=S.phases.map((_,phase)=>{let eligible=0;
  for(const make of drivers){const drive=make(),w=new scope.Arcade.World(S,{seed:5,phase,practice:phase>0});const real=w.redirectVolley.bind(w);
   w.redirectVolley=v=>{if(v&&v.eligibleAim===true&&(!v.rule||v.rule==='ordinary'))eligible++;return real(v);};
   for(let t=0;t<6000&&['playing','transition'].includes(w.state)&&w.phaseIndex===phase;t++){w.player.hp=5;w.step(drive(w));}}
  return eligible;
 });
 assert.ok(report[id].some(n=>n>0),id+' offers Echo Decoy but sent no eligible aimed volley in either phase');
}
console.log('PASS Echo Decoy is offered only where the stage sends an eligible aimed volley; per-phase counts:',JSON.stringify(report));
