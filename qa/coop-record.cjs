/* What the hub writes down while an online co-op match runs, as docs/COOP-CHECK.md describes it: the
 * reference for the hub's own recorder, used by the mock relay (qa/coop-mock-relay.cjs). It only sees
 * what passes through a match: START's contents, INPUT, HASH, SNAPSHOT, RESULT, SEAT_DROP, and who joins and leaves. */
const MAX_TICKS=60*60*30;

/** One mask per tick (index = tick, a hole where nothing came) -> [mask, ticks, mask, ticks, ...] from tick 1. */
function runsOf(masks){
  const runs=[];
  for(let tick=1;tick<masks.length;tick++){
    const mask=masks[tick]===undefined?-1:masks[tick],end=runs.length-2;
    if(end>=0&&runs[end]===mask)runs[end+1]++;else runs.push(mask,1);
  }
  return runs;
}

function createRecord({sim,level,seed,pilots}){
  const masks=[[],[]],broken=[false,false],hashes=new Map(),drops=[],results=[null,null];
  let rejoined=false;
  return {
    /** An INPUT the match accepted. The first copy of a tick counts. Frames can come after later ones: a page
     * sends again what a short drop lost. */
    input(seat,from,frames){
      frames.forEach((mask,i)=>{const tick=from+i;if(tick>=1&&tick<=MAX_TICKS)masks[seat][tick]??=mask;});
    },
    hash(seat,tick,hash){
      if(tick<1||tick>MAX_TICKS)return;
      const row=hashes.get(tick)||[null,null];
      row[seat]??=String(hash);
      hashes.set(tick,row);
    },
    result(seat,{status,level,tick,god}){results[seat]??={status,level,tick,god};},
    /** After START a seat's connection closed, or the seat joined again (matchLeave, matchJoin). */
    broke(seat){broken[seat]=true;},
    /** A whole snapshot went to the other seat. */
    snapshot(){rejoined=true;},
    /** SEAT_DROP. The partner plays without the frames it did not get before its own connection broke, and nobody
     * sends those again: which ones they are is not known here. */
    drop(seat,tick){drops.push({seat,tick});if(broken[1-seat])rejoined=true;},
    finish(){
      const rows=[...hashes].sort((a,b)=>a[0]-b[0]).map(([tick,[a,b]])=>a===b?[tick,a]:[tick,a,b]);
      return {format:1,sim,level,seed,pilots,inputs:masks.map(runsOf),drops,hashes:rows,results,rejoined};
    }
  };
}
module.exports={createRecord,runsOf,MAX_TICKS};
