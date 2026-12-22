/* Machine Trials result curtain (rework.js): stored records and the key guard on the result buttons.
   The real functions are taken from rework.js; only their environment is stood in. qa/menus-browser.mjs
   drives the same curtain in Chromium. */
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.resolve(__dirname,'../../rework.js'),'utf8');
const line=re=>{const m=source.match(re);assert.ok(m,'rework.js still defines '+re);return m[0];};

// ARC-016: a stored record that is not a finite positive tick count is no record at all.
{
 let stored=null;const scope=vm.createContext({localStorage:{getItem:()=>stored}});
 vm.runInContext(line(/function readRecords\(\)\{[^\n]+/),scope);
 const read=text=>{stored=text;return JSON.parse(JSON.stringify(vm.runInContext('readRecords()',scope)));};
 assert.deepEqual(read(JSON.stringify({'02-last-light:full':'NaN','01-marina:full':600,'a:full':null,'b:full':-5,'c:full':0,'d:full':'720','e:full':1e999})),{'01-marina:full':600});
 assert.deepEqual(read('{"x:full":"NaN"}'),{},'a "NaN" record reads as none, so the HUD shows "—", not "NaNs"');
 for(const bad of ['null','5','[1,2]','not json',null])assert.deepEqual(read(bad),{});
 // The clear path then writes a real number, not NaN.
 const r=read('{"x:full":"NaN"}');assert.equal(Math.min(r['x:full']||Infinity,900),900);
}

// ARC-009: Space or pad A (a click with detail 0) cannot press Retry, Play again or Next for 700 ms
// after a knockout or clear curtain opens; each ignored press holds them back another 350 ms.
{
 let now=1000;const curtain={hidden:false};
 const scope=vm.createContext({performance:{now:()=>now},paused:false,loading:false,world:{state:'clear'},$:id=>id==='curtain'?curtain:{}});
 vm.runInContext(line(/const RESULT_GRACE_MS=[^\n]+/),scope);
 vm.runInContext(line(/function resultGuarded\(e\)\{[^\n]+/),scope);
 const opened=()=>vm.runInContext('resultGuard=performance.now()+RESULT_GRACE_MS',scope);
 assert.match(line(/function overlay\([^\n]+/),/title!=='Paused'&&\['lost','clear'\]\.includes\(world\?\.state\)\)resultGuard=performance\.now\(\)\+RESULT_GRACE_MS/,'overlay() arms the guard for results only');
 assert.match(source,/\$\('resume'\)\.onclick=e=>\{if\(resultGuarded\(e\)\)return;/,'Retry / Play again is guarded');
 assert.match(source,/\$\('next'\)\.onclick=e=>\{if\(resultGuarded\(e\)\)return;/,'Next is guarded');
 const guarded=e=>scope.resultGuarded(e);
 opened();now+=300;
 assert.equal(guarded({detail:0}),true,'Space 300 ms after the clear is ignored');
 assert.equal(guarded({detail:1}),false,'a mouse click always works');
 now+=300;assert.equal(guarded({detail:0}),true,'600 ms: still held, and the hold now runs to 950 ms');
 now+=300;assert.equal(guarded({detail:0}),true,'900 ms: mashing kept extending it past the 700 ms grace');
 now+=400;assert.equal(guarded({detail:0}),false,'a press after the hold works');
 for(const state of ['lost','clear']){scope.world={state};opened();now+=100;assert.equal(guarded({detail:0}),true,state);now+=2000;}
 scope.world={state:'playing'};opened();now+=100;assert.equal(guarded({detail:0}),false,'Resume from the pause curtain is never held');
 scope.world={state:'lost'};scope.paused=true;opened();now+=100;assert.equal(guarded({detail:0}),false,'not while paused');
 scope.paused=false;curtain.hidden=true;opened();now+=100;assert.equal(guarded({detail:0}),false,'not once the curtain is gone');
 assert.equal(guarded(undefined),false,'a direct call (no event) is not held');
 scope.loading=true;assert.equal(guarded({detail:1}),true,'nothing on the result screen acts while the next art loads (C-04)');
}
console.log('PASS Trials records keep only finite positive ticks (ARC-016); result buttons ignore key and pad presses for 700 ms after a result (ARC-009)');
