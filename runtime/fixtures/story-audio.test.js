/* Every story level has its own entry in story-audio.js LEVEL_TRACKS, so none falls back to
 * Marina's harbour track by accident. Sprotel Bitcoin (id 14) keeps Last Light Bar's backgrounds
 * (AGENTS.md, docs/SPROTEL-BITCOIN-PHASE-2.md), so it plays Last Light's track. Node only. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
const scope=vm.createContext({localStorage:{getItem:()=>null,setItem(){}},setInterval,clearInterval});
scope.window=scope;
vm.runInContext(fs.readFileSync(path.join(root,'levels.js'),'utf8')+';globalThis.__levels=LEVELS;',scope,{filename:'levels.js'});
vm.runInContext(fs.readFileSync(path.join(root,'story-audio.js'),'utf8'),scope,{filename:'story-audio.js'});
const A=scope.ArcadeAudio,ids=scope.__levels.map(l=>l.id);
assert.equal(ids.length,14);
for(const id of ids)assert.ok(Object.prototype.hasOwnProperty.call(A.levelTracks,id),'level '+id+' has its own music entry');
assert.equal(A.tracks[A.levelTracks[14]],A.tracks[A.levelTracks[2]],'Sprotel Bitcoin plays Last Light Bar\'s track (same backgrounds)');
assert.equal(A.tracks[A.levelTracks[14]],'vault');
console.log(JSON.stringify({status:'passed',kind:'story-audio',levels:ids.length}));
