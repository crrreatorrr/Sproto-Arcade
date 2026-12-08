/* Story dash state, on the real story simulation extracted from game.js (tools/build-server-sim.mjs,
 * the same source as dist/arcade-sim.server.js).
 * - ARC-003: a dash taken on the ground does not spend the air dash. Ground dash, wait until the
 *   dash is ready again (the HUD's DASH READY), jump, dash: the air dash fires.
 * - ARC-004: a co-op seat knocked out mid-dash stays where it fell instead of sliding at dash
 *   speed to the edge of the arena. */
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const LEFT=1,RIGHT=2,JUMP=16,JUMP_HELD=32,DASH=64;

(async()=>{
  const {buildSimSource}=await import(path.join(root,'tools/build-server-sim.mjs'));
  const {source}=buildSimSource({dev:true});
  // Test-only hooks into the simulation's own state.
  const tail=`api._test={seat:function(i){return players?players[i]:player;},
    hurt:function(i,contact){withSeat(players[i],function(){hurt(contact);});},
    clearShots:function(){bullets=[];hazards=[];}};`;
  const header=/^var ARCADE_SIM_VERSION = '([0-9a-f]{16})';/.exec(fs.readFileSync(path.join(root,'dist/arcade-sim.server.js'),'utf8'));
  const load=()=>{const c=vm.createContext({structuredClone,ARCADE_SIM_VERSION:header[1]});vm.runInContext(`var ArcadeSim=(function(){'use strict';\n${source}\n${tail}\nreturn api;})();`,c);return c.ArcadeSim;};

  { // ARC-003
    const run=(groundDashFirst)=>{
      const sim=load(),D=sim._dev,p=()=>sim._test.seat(0);
      D.reset(1,'rivet',0,24314); // a ground level (index 1)
      for(let t=0;t<30;t++)D.step(0);
      assert.equal(p().grounded,true,'standing before the test');
      if(groundDashFirst){
        D.step(LEFT|DASH);assert.ok(p().dash>0,'the ground dash fires');
        for(let t=0;t<40&&(p().dash||p().dashWait);t++)D.step(0);
        assert.equal(p().dashWait,0,'dash is ready again (DASH READY)');
        assert.equal(p().grounded,true,'still on the ground: nothing to land from');
      }
      D.step(JUMP|JUMP_HELD);for(let t=0;t<6;t++)D.step(JUMP_HELD);
      assert.equal(p().grounded,false,'airborne');
      D.step(JUMP_HELD|RIGHT|DASH);
      return {dash:p().dash,airDash:p().airDash};
    };
    const control=run(false),after=run(true);
    assert.ok(control.dash>0,'control: jump then dash fires the air dash');
    assert.ok(after.dash>0,'ground dash, DASH READY, jump, dash: the air dash still fires '+JSON.stringify(after));
    assert.equal(after.airDash,false,'and that air dash is now spent');
    console.log('ARC-003: air dash available after a ground dash',JSON.stringify({control,after}));
  }

  { // ARC-004
    const sim=load(),T=sim._test;
    assert.equal(sim.coop.start(2,['rivet','sproto763'],99),true);
    for(let t=0;t<120;t++)sim.coop.step(0,0);
    T.clearShots();
    const a=T.seat(0),b=T.seat(1);
    Object.assign(a,{inv:100000});
    Object.assign(b,{x:290,hp:1,inv:0,shield:0,shieldUntil:0});
    sim.coop.step(0,RIGHT|DASH);
    assert.ok(b.dash>0,'seat 1 is dashing');
    T.hurt(1,true);
    assert.equal(b.hp,0,'seat 1 is knocked out mid-dash');
    const downX=b.x;
    for(let t=0;t<60;t++){T.clearShots();sim.coop.step(0,0);}
    assert.equal(sim.coop.state().mode,'play');
    assert.ok(Math.abs(b.x-downX)<=1,'the downed seat stays where it fell: x '+downX+' -> '+b.x+', dash '+b.dash);
    assert.equal(b.dash,0,'the downed seat is not left mid-dash');
    console.log('ARC-004: downed seat stays at x',downX);
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
