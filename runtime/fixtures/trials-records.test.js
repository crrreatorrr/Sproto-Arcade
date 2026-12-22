// Machine Trials saved records (rework.js readRecords/records). Whatever text sits under
// arcade-v1-records — missing, corrupt JSON, or JSON that is not an object such as "null" left by
// an old build or a hand edit — reads as an object, so the records line and a clear's save never
// throw. Before the fix "null" parsed to null and r[key] threw at boot, before the loop started,
// and the crash panel's Retry reloaded into the same failure.
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const acorn=require('acorn'),walk=require('acorn-walk');
const root=path.resolve(__dirname,'../..');
const text=fs.readFileSync(path.join(root,'rework.js'),'utf8'),ast=acorn.parse(text,{ecmaVersion:'latest',sourceType:'script'}),found={};
walk.full(ast,node=>{if(node.type==='FunctionDeclaration'&&['readRecords','records'].includes(node.id.name))found[node.id.name]=text.slice(node.start,node.end);});
assert.ok(found.readRecords&&found.records,'rework.js declares readRecords and records');

let checks=0;
for(const stored of [null,'','null','42','"text"','[1,2]','true','{not json','{"01-marina:full":600}']){
 const el={value:'01-marina',textContent:'',selectedOptions:[{value:'0',dataset:{}}]};
 const ctx=vm.createContext({localStorage:{getItem:()=>stored},$:()=>el});
 vm.runInContext(found.readRecords+'\n'+found.records,ctx);
 const r=ctx.readRecords();
 assert.ok(r&&typeof r==='object'&&!Array.isArray(r),`stored ${JSON.stringify(stored)} reads as an object`);
 assert.doesNotThrow(()=>ctx.records(),`records() with stored ${JSON.stringify(stored)}`);
 assert.match(el.textContent,/^Best full run: /);
 checks++;
}
{const el={value:'01-marina',textContent:'',selectedOptions:[{value:'0',dataset:{}}]};
 const ctx=vm.createContext({localStorage:{getItem:()=>'{"01-marina:full":600}'},$:()=>el});
 vm.runInContext(found.readRecords+'\n'+found.records,ctx);ctx.records();
 assert.match(el.textContent,/Best full run: 10\.0s/,'a valid record still shows');checks++;}
{const ctx=vm.createContext({localStorage:{getItem:()=>{throw Error('blocked');}},$:()=>({})});
 vm.runInContext(found.readRecords,ctx);assert.deepEqual(JSON.parse(JSON.stringify(ctx.readRecords())),{},'blocked storage reads as no records');checks++;}
// C-05: a sector reached again through a phase 2 retry keeps its own key, so its short time is never
// shown as the sector's best. Keys already saved by older versions still mean what they meant.
{const scope=vm.createContext({});
 for(const f of ['runtime/contract.js','runtime/core/world.js'])vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),scope);
 vm.runInContext(text.match(/function recordKey\(w\)\{[^\n]+/)[0],scope);
 const A=scope.Arcade,stage={id:'s',phases:[0,1].map(()=>({mode:'flight',spawn:{x:100,y:350},enter(){}}))};
 const key=w=>{scope.w=w;return vm.runInContext('recordKey(w)',scope);};
 const dieInPhaseTwo=w=>{if(w.phaseIndex===0)w.enterPhase(1,true);w.lose('test');w.restart();return w;};
 const sector=()=>new A.World(stage,{practice:true,phase:0,sector:2});
 assert.equal(key(new A.World(stage)),'s:full');assert.equal(key(sector()),'s:practice:phase0:sector2');
 assert.equal(key(dieInPhaseTwo(new A.World(stage))),'s:checkpoint:phase1');
 const retried=dieInPhaseTwo(sector());assert.equal(retried.phaseIndex,1);assert.equal(retried.tick,0);
 assert.equal(key(retried),'s:practice:phase0:sector2:checkpoint:phase1','the retried part of a sector run is its own record');
 retried.clear();retried.restart();assert.equal(key(retried),'s:practice:phase0:sector2','playing the sector again from its start counts for the sector');
 assert.equal(key(dieInPhaseTwo(new A.World(stage,{practice:true,phase:1}))),'s:practice:phase1:sector0','practice that starts in phase 2 has no earlier part to skip');checks++;}
console.log(JSON.stringify({status:'passed',kind:'trials-records',checks}));
