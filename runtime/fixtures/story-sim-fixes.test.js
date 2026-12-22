/* Story simulation fixes of 2026-12-21, on the real simulation extracted from game.js
 * (tools/build-server-sim.mjs):
 *  - the screen shake runs out during the phase change;
 *  - the bigger phase-2 boss never hits a player on the tick it appears (nobody can move before it);
 *  - Goldie holds the runner off during a chase barrage instead of catching them the tick after it.
 *  - (2026-12-22) the rooftop chase leaves time for a first jump.
 * State edits only set the situation up; every tick is the real update(). */
const path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.env.STORY_ROOT||path.join(__dirname,'../..'));
const LEFT=1;

(async()=>{
  const {loadSourceSim}=await import(path.join(root,'tools/build-server-sim.mjs'));
  const sim=loadSourceSim({dev:true}),dev=sim._dev,problems=[];
  const check=(name,fn)=>{try{fn();console.log('PASS '+name);}catch(e){problems.push(name);console.error('FAIL '+name+': '+e.message);}};
  const bosses=sim.levels.map((l,i)=>i).filter(i=>sim.levels[i].stage!==11&&sim.levels[i].stage!==12);
  const title=level=>sim.levels[level].title;
  // Ends phase 1 with the player's own auto-fire and returns after the phase change.
  const endPhaseOne=(level,each)=>{
    dev.state().boss.hp=1;
    for(let n=0;n<900;n++){
      const s=dev.state();
      if(s.boss.phase===2&&!s.phaseShift)return s;
      s.player.hp=5;each?.(s);dev.step(0);
    }
    throw Error(title(level)+': phase 2 was not reached');
  };

  check('screen shake ends during the phase change',()=>{
    for(const level of bosses){
      dev.reset(level,'rivet',0,1);
      for(let n=0;n<60;n++)dev.step(0);
      let started=false;
      endPhaseOne(level,s=>{
        if(s.phaseShift&&!started){started=true;const snap=dev.snapshot();snap.s.shake=12;dev.restore(snap);assert.equal(dev.state().shake,12);return;}
        if(s.phaseShift>14)assert.equal(s.shake,0,title(level)+' at shift tick '+s.phaseShift);
      });
      assert.ok(started);
    }
  });

  check('no spot is hit by the boss on the tick phase 2 opens',()=>{
    for(const level of bosses)for(let x=700;x<=1000;x+=5){
      dev.reset(level,'rivet',0,7);
      for(let n=0;n<130;n++){const s=dev.state();s.player.hp=5;s.player.inv=0;dev.step(0);}
      let s=dev.state();s.player.x=x;
      endPhaseOne(level);
      s=dev.state();s.player.inv=0;s.player.hp=5;
      for(let n=1;n<=5;n++){dev.step(0);assert.equal(dev.state().player.hp,5,title(level)+' x '+x+' tick '+n);}
    }
  });
  check('walking into the phase-2 boss still costs a heart',()=>{
    dev.reset(0,'rivet',0,7);
    for(let n=0;n<60;n++)dev.step(0);
    dev.state().player.x=860;
    endPhaseOne(0);
    const s=dev.state();s.player.inv=0;s.player.y=560;
    for(let n=0;n<60;n++)dev.step(2);
    assert.equal(dev.state().player.hp,4);
  });

  check('a chase barrage ends without an instant catch',()=>{
    const level=sim.levels.findIndex(l=>l.stage===11);
    dev.reset(level,'rivet',0,3);
    // Keep the runner on a wide roof so the barrage starts, then hold left into Goldie.
    const roof=s=>{s.player.y=552;s.player.vy=0;s.player.grounded=true;s.player.airJump=true;s.player.inv=5;s.player.hp=5;};
    for(let n=0;n<6000&&!dev.state().densityShots.length;n++){const s=dev.state();s.player.x=Math.max(s.player.x,430);roof(s);dev.step(0);}
    assert.ok(dev.state().densityShots.length,'the barrage started');
    let barrage=0;
    while(dev.state().densityShots.length&&barrage<2000){roof(dev.state());dev.step(LEFT);barrage++;assert.equal(dev.state().mode,'play');}
    assert.ok(dev.state().player.x<200,'the runner is beside Goldie: '+dev.state().player.x);
    for(let n=1;n<=45;n++){roof(dev.state());dev.step(0);assert.equal(dev.state().mode,'play','caught '+n+' ticks after the barrage');}
    for(let n=0;n<10&&dev.state().mode==='play';n++){roof(dev.state());dev.step(LEFT);}
    assert.equal(dev.state().mode,'lost','running into Goldie still ends the chase');
  });
  check('a first jump 1.3 seconds into the rooftop chase still lands',()=>{
    const level=sim.levels.findIndex(l=>l.stage===11),JUMP=16,HOLD=32;
    // The tick the runner is back on a roof after leaving the first one, or 0 when the run is lost.
    const landing=at=>{
      dev.reset(level,'rivet',0,1);let left=false;
      for(let n=0;n<240;n++){
        dev.step(n===at?JUMP|HOLD:n>at&&n<at+20?HOLD:0);const s=dev.state();
        if(s.mode!=='play')return 0;
        if(!s.player.grounded)left=true;else if(left)return n;
      }
      throw Error('the runner never left the first roof');
    };
    for(let at=54;at<=80;at++)assert.ok(landing(at),'a jump at tick '+at+' lands on the next roof'); // the last chance was tick 54
    assert.equal(landing(100),0,'a runner who never reacts still falls');
  });
  if(problems.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
