/* Story phase 2, on the real story simulation extracted from game.js (tools/build-server-sim.mjs,
 * the same source as dist/arcade-sim.server.js).
 * - ARC-005: phase 2 starts with the boss at home (x 1010), even when phase 1 ended mid-rush. */
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');

(async()=>{
  const {buildSimSource}=await import(path.join(root,'tools/build-server-sim.mjs'));
  const {source}=buildSimSource({dev:true});
  // Test-only hooks into the simulation's own state.
  const tail=`api._test={boss:function(){return boss;},player:function(){return player;},bullets:function(){return bullets;},
    levels:function(){return LEVELS.map(function(l,i){return {i:i,id:l.id,naval:Boolean(l.naval),single:Boolean(l.singlePhase),chase:(levelIndex=i,isChase()),code:isCodebreak()};});},
    killPhaseOne:function(){boss.hp=0;startStageShift();},home:BOSS_HOME,phaseShift:function(){return phaseShift;},
    forceMove:function(m){boss.move=null;boss.hold=0;boss.age=0;boss.nextMove=m;}};`;
  const header=/^var ARCADE_SIM_VERSION = '([0-9a-f]{16})';/.exec(fs.readFileSync(path.join(root,'dist/arcade-sim.server.js'),'utf8'));
  const load=()=>{const c=vm.createContext({structuredClone,ARCADE_SIM_VERSION:header[1]});vm.runInContext(`var ArcadeSim=(function(){'use strict';\n${source}\n${tail}\nreturn api;})();`,c);return c.ArcadeSim;};

  { // ARC-005: every two-phase ground or flight level whose phase-1 boss travels off home.
    const levels=load()._test.levels().filter(l=>!l.naval&&!l.single&&!l.chase&&!l.code);
    const checked=[];
    for(const l of levels){
      const sim=load(),D=sim._dev,T=sim._test;
      D.reset(l.i,'rivet',0,4242);
      let far=null;
      for(let t=0;t<4000&&!far;t++){
        Object.assign(T.player(),{hp:5,inv:1000});D.step(0);
        const b=T.boss();if(b.phase!==1)break;
        if((b.move==='rush'||b.move==='drop')&&b.age-b.tell>=20&&Math.abs(b.x-T.home)>60)far={x:Math.round(b.x),move:b.move};
      }
      if(!far)continue; // this boss never travels far from home in phase 1
      T.killPhaseOne();
      for(let t=0;t<200&&T.phaseShift();t++)D.step(0);
      const b=T.boss();assert.equal(b.phase,2,'level '+l.id+' reached phase 2');
      assert.equal(b.x,T.home,'level '+l.id+': phase 2 starts at home, not at the phase-1 kill x '+far.x+' ('+far.move+')');
      checked.push({level:l.id,killedAt:far});
    }
    assert.ok(checked.length>=3,'enough levels travel in phase 1 to test '+JSON.stringify(checked));
    console.log('ARC-005: phase 2 starts at home after a mid-travel kill',JSON.stringify(checked));
  }

})().catch(e=>{console.error(e);process.exitCode=1;});
