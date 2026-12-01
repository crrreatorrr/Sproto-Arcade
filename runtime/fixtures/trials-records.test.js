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
console.log(JSON.stringify({status:'passed',kind:'trials-records',checks}));
