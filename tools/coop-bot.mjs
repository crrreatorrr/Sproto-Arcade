#!/usr/bin/env node
// Scripted two-player co-op runs that clear their level, for qa/coop-check.test.cjs (qa/coop-runs/).
// Like tools/story-bot.mjs it looks ahead in the real simulation: every six ticks it tries a set of
// short actions for one seat and then for the other, and keeps the pair that loses the least health.
// It is not a human playtest.
//   node tools/coop-bot.mjs [level ...]         write qa/coop-runs/level-<NN>.json (default: all co-op levels)
//   node tools/coop-bot.mjs 2 --drop=1:3000     seat 1's last frame is for tick 3000 and it never comes
//                                               back: write qa/coop-runs/level-02-drop-1.json
//   ... --end-on=60                             the run ends on a tick divisible by 60
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadSourceSim,root} from './build-server-sim.mjs';

const L=1,R=2,U=4,D=8,JUMP=16,HOLD=32,DASH=64,SHIELD=128,FIRE=256|512;
const SEG=6,LOOK=36,FIRST=5; // the first ticks are always empty (coop-net.js INPUT_DELAY)
const PILOTS=['rivet','sproto763'],FLIGHT=new Set([1,3,7,13]),LEVELS=[1,2,3,4,5,6,7,8,9,10,13,14];
const args=process.argv.slice(2),option=name=>args.find(a=>a.startsWith('--'+name+'='))?.split('=')[1];
const dropped=option('drop')?.split(':').map(Number),lastTick=Number(option('end-on')||1);
const coop=loadSourceSim().coop;

const act=(held,tap=0)=>({held,tap});
const ACTIONS={
  flight:[...[0,L,R,U,D,U|L,U|R,D|L,D|R].map(d=>act(d,FIRE)),act(U,DASH|FIRE),act(D,DASH|FIRE),act(L,DASH|FIRE),act(0,SHIELD|FIRE)],
  ground:[act(0,FIRE),act(L,FIRE),act(R,FIRE),act(HOLD,JUMP|FIRE),act(L|HOLD,JUMP|FIRE),act(R|HOLD,JUMP|FIRE),act(D,FIRE),act(L,DASH|FIRE),act(R,DASH|FIRE),act(0,SHIELD|FIRE)]
};
const FOLLOW={flight:[0,3,4,12],ground:[0,1,2,3,6,9]};
const at=(a,i)=>i%SEG?a.held:a.held|a.tap;

// Higher is better: health first, then damage to the boss, then a good distance from it.
function score(){
  const s=coop.state();
  if(s.mode==='lost')return -1e12;
  if(s.mode!=='play')return 1e12-s.tick;
  let v=0;
  s.seats.forEach((p,i)=>{if(p.connected)v+=Math.min(p.hp,5)*1e6+(p.hp>0?0:-3e6)-Math.abs(p.x-(i?330:430))*.2;});
  return v+((s.phase===2?3000:0)+s.bossMax-s.bossHp)*40;
}

export function playRun({level,seed,drop=null,every=4}){
  if(!coop.start(level,PILOTS,seed))throw Error('level '+level+' has no co-op');
  const masks=[[],[]],options=ACTIONS[FLIGHT.has(level)?'flight':'ground'],follow=FOLLOW[FLIGHT.has(level)?'flight':'ground'].map(i=>options[i]);
  let tick=0,mode='play';
  // A dropped seat plays nothing after its last frame, and leaves the fight at the hub's drop tick.
  const frame=(seat,mask)=>tick<FIRST||(drop&&seat===drop.seat&&tick>drop.last)?0:mask;
  const step=(a,b)=>{
    tick++;
    if(drop&&tick===drop.tick)coop.dropSeat(drop.seat);
    const f=[frame(0,a),frame(1,b)];
    mode=coop.step(f[0],f[1]);
    return f;
  };
  const back=(base,from)=>{coop.restore(base);tick=from;mode='play';};
  const ahead=(base,from,pair,tail)=>{
    back(base,from);
    for(let i=0;i<SEG&&mode==='play';i++)step(at(pair[0],i),at(pair[1],i));
    for(let i=0;i<LOOK&&mode==='play';i++)step(at(tail[0],i),at(tail[1],i));
    return score();
  };
  let pair=[options[0],options[0]];
  for(let turn=0;mode==='play'&&masks[0].length<60*60*12;turn++){
    const base=coop.snapshot(),from=tick,safe=Math.floor(score()/1e6-.5);
    // Looks for something better every so many times, and whenever going on like this would cost a heart.
    const goOn=turn%every>0&&follow.some(f=>ahead(base,from,pair,[f,f])/1e6>safe);
    // Seat by seat: the second one knows what the first one chose.
    if(!goOn)for(const seat of [0,1]){
      if(drop&&seat===drop.seat&&from>=drop.last)continue;
      const other=pair[1-seat],both=(mine,theirs)=>seat?[theirs,mine]:[mine,theirs];
      let best=null;
      for(const a of options){
        let value=-Infinity;
        for(const f of follow)value=Math.max(value,ahead(base,from,both(a,other),both(f,other)));
        if(!best||value>best.value)best={a,value};
      }
      pair=both(best.a,other);
    }
    back(base,from);
    for(let i=0;i<SEG&&mode==='play';i++){const f=step(at(pair[0],i),at(pair[1],i));masks[0].push(f[0]);masks[1].push(f[1]);}
    if(tick%1800<SEG){const s=coop.state();process.stderr.write(`  level ${level} seed ${seed}: tick ${tick} hp ${s.seats.map(p=>p.hp)} boss ${s.phase}:${s.bossHp}\n`);}
  }
  return {masks,...coop.state()};
}

/** The same run with small changes near its end, until it clears on a tick divisible by `n`. */
function endOn(run,{level,seed},n){
  const from=run.clearedAt-600,held=[0,L,R,D,HOLD];
  coop.start(level,PILOTS,seed);
  for(let t=1;t<=from;t++)coop.step(run.masks[0][t-1],run.masks[1][t-1]);
  const base=coop.snapshot();
  let random=1;const next=k=>{random=(Math.imul(random,1664525)+1013904223)>>>0;return Math.floor(random/4294967296*k);};
  for(let tries=0;tries<20000;tries++){
    const masks=run.masks.map(m=>m.slice()),start=from+next(500),mine=masks[next(2)];
    mine.fill(held[next(held.length)],start,start+5+next(60));
    coop.restore(base);
    let t=from,mode='play';
    while(mode==='play'&&t<mine.length){mode=coop.step(masks[0][t],masks[1][t]);t++;}
    if(mode!=='play'&&mode!=='lost'&&t%n===0)return {...run,masks:masks.map(m=>m.slice(0,t)),clearedAt:t};
  }
  return run;
}

/** [mask, ticks, mask, ticks, ...] from tick 1 on, as in a match record (docs/COOP-CHECK.md). */
export function runs(masks){
  const out=[];
  masks.forEach((mask,i)=>{if(i&&mask===masks[i-1])out[out.length-1]++;else out.push(mask,1);});
  return out;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const wanted=args.filter(a=>/^\d+$/.test(a)).map(Number);
  fs.mkdirSync(path.join(root,'qa/coop-runs'),{recursive:true});
  for(const level of wanted.length?wanted:LEVELS){
    // The hub drops a seat 10 ticks after the last frame it has; the partner is 5 ticks ahead of the lost one.
    const drop=dropped?{seat:dropped[0],last:dropped[1],tick:dropped[1]+15}:null;
    let run=null,seed=0;
    for(let attempt=0;attempt<60;attempt++){
      seed=0xc000+level*64+attempt;
      const t0=Date.now();
      run=playRun({level,seed,drop,every:attempt<2?4:attempt<8?2:1}); // a hard level gets a closer look
      console.log(`level ${level} seed ${seed}: ${run.mode} at tick ${run.tick}, hearts ${run.seats.map(p=>p.hp)}, ${((Date.now()-t0)/1000).toFixed(0)} s`);
      if(run.clearedAt>=0)break;
    }
    if(run.clearedAt>=0&&lastTick>1)run=endOn(run,{level,seed},lastTick);
    if(run.clearedAt<0||run.clearedAt%lastTick){console.error('level '+level+': no such run found');process.exitCode=1;continue;}
    const file=path.join(root,'qa/coop-runs',`level-${String(level).padStart(2,'0')}${drop?'-drop-'+drop.seat:''}.json`);
    fs.writeFileSync(file,JSON.stringify({level,seed,pilots:PILOTS,ticks:run.clearedAt,...(drop?{drop}:{}),inputs:run.masks.map(runs)})+'\n');
  }
}
