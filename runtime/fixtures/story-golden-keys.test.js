/* The recorded Story clears (qa/golden/story-NN.json) must be runs a keyboard could send: a jump is
 * only held after it was pressed. tools/story-bot.mjs writes them; Codebreak's once held a jump it
 * never pressed on every dash, so the same run sent as real keys fell.
 *   node runtime/fixtures/story-golden-keys.test.js */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..'),sim=require(path.join(root,'dist/arcade-sim.server.js'));
const JUMP=16,HELD=32,directory=path.join(root,'qa/golden');
const files=fs.readdirSync(directory).filter(f=>/^story-\d\d\.json$/.test(f)).sort();
assert.ok(files.length>=14,'every level has a recorded clear');
for(const file of files){
  const {log}=JSON.parse(fs.readFileSync(path.join(directory,file),'utf8'));
  let pressed=false;const bad=[];
  sim.decodeInputs(log.inputs,log.ticks).masks.forEach((mask,tick)=>{
    pressed=(mask&HELD)!==0&&(pressed||(mask&JUMP)!==0);
    if((mask&HELD)&&!pressed)bad.push(tick);
  });
  assert.deepEqual(bad.slice(0,5),[],file+' holds a jump that was never pressed');
}
console.log(JSON.stringify({status:'passed',kind:'story-golden-keys',files:files.length}));
