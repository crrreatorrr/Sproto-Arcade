/* Music director (music-director.js) with a fake clock and a recording engine: state transitions,
 * bar-quantised changes, the phase-shift riser synced to the transform clock, final blow, defeat and
 * retry, Codebreak and the chase, Trials mapping, the synth fallback, and the ArcadeAudio
 * compatibility values. docs/audio/SOUND_ARCHITECTURE.md §6 and §8. Node only.
 * Usage: node qa/audio-director.test.cjs [repoRoot] */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const source=fs.readFileSync(path.join(root,'music-director.js'),'utf8');
const near=(a,b,msg,eps=1e-3)=>assert.ok(Math.abs(a-b)<=eps,`${msg}: ${a} vs ${b}`);
// The bar grid follows each loop's real length (duration/bars), which is within 2% of its nominal tempo.
const BAR110=61.0974/28,BAR132=58.18/32;

const INFOS={
  mus_menu_cabinet:{bus:'music',loop:true,bpm:110,beatsPerBar:4,bars:32,duration:69.8},
  mus_boss_marina_p1:{bus:'music',loop:true,bpm:110,beatsPerBar:4,bars:28,duration:61.0974},
  mus_boss_marina_p2:{bus:'music',loop:true,bpm:110,beatsPerBar:4,bars:22,duration:48.0065},
  mus_boss_mudline_p1:{bus:'music',loop:true,bpm:120,beatsPerBar:4,bars:30,duration:60},
  mus_boss_mudline_p2:{bus:'music',loop:true,bpm:120,beatsPerBar:4,bars:30,duration:60},
  mus_climb_codebreak:{bus:'music',loop:true,bpm:132,beatsPerBar:4,bars:32,duration:58.18},
  mus_boss_codebreak_siege:{bus:'music',loop:true,bpm:132,beatsPerBar:4,bars:32,duration:58.18},
  mus_chase_rooftop:{bus:'music',loop:true,bpm:170,beatsPerBar:4,bars:47,duration:66.35},
  sting_boss_intro:{bus:'music',hitAt:1.7,duration:2.0},
  sfx_phase_riser:{bus:'sfx',group:'boss',hitAt:4.95,duration:5.2},
  sting_retry:{bus:'music',duration:.6},sting_victory:{bus:'music',duration:3},sting_defeat:{bus:'music',duration:2},
  sting_new_record:{bus:'music',duration:1.5},sting_unlock:{bus:'music',duration:1.2},sting_campaign_end:{bus:'music',duration:6},
  sfx_player_lowhealth_heartbeat:{bus:'sfx',group:'player',loop:true,duration:1},
  amb_ocean_dawn:{bus:'ambience',loop:true,duration:40},amb_ocean_storm:{bus:'ambience',loop:true,duration:40},
  amb_os_gulls:{bus:'ambience',duration:2}
};

function fakeEngine({context=true,decoded=Object.keys(INFOS)}={}){
  const e={t:0,ctx:context?{}:null,decoded:new Set(decoded),plays:[],autos:[],ducks:[],decodes:[],wants:[],ctxFns:[],
    debug:{enabled:false,log:[]},
    now(){return e.t;},context(){return e.ctx;},has(id){return e.decoded.has(id);},info(id){return INFOS[id]||null;},
    play(id,opts={}){
      const v={id,opts,at:Number.isFinite(opts.at)?opts.at:e.t,level:1,stops:[],fades:[],rates:[],stopping:false,ended:false,
        stop(fade,at){v.stopping=true;v.stops.push({fade,at:at??e.t});},
        fadeTo(value,at,dur){v.fades.push({value,at,dur});},
        fadeDb(db,at,dur){v.fades.push({db,at,dur});},
        setRate(rate,at,dur){v.rates.push({rate,at,dur});}};
      e.plays.push(v);return v;
    },
    automate(target,value,opts={}){e.autos.push({target,value,at:opts.at,ramp:opts.ramp});},
    duck(kind,on){e.ducks.push([kind,on]);},
    onContext(fn){e.ctxFns.push(fn);if(e.ctx)fn(e.ctx);return()=>{};},
    packs:{decode(ids){e.decodes.push(...ids);return Promise.resolve(true);},want(scope,p){e.wants.push([scope,p]);return true;}},
    giveContext(){e.ctx={};for(const fn of e.ctxFns)fn(e.ctx);},
    last(id){return [...e.plays].reverse().find(v=>v.id===id);},
    count(id){return e.plays.filter(v=>v.id===id).length;},
    lastAuto(target){return [...e.autos].reverse().find(a=>a.target===target);}
  };
  return e;
}
function fakeSynth(){
  const s={starts:[],stops:0,phases:[],t0:0,bar:2,
    start(levelId,form){s.starts.push([levelId,form]);return {t0:s.t0,bar:s.bar};},
    phase(p){s.phases.push(p);return {t0:s.t0,bar:s.bar};},
    stop(){s.stops++;},grid(){return {t0:s.t0,bar:s.bar};},
    name(id){return {1:'harbour',3:'flight',11:'flight',12:'neon'}[id]||'vault';}};
  return s;
}
function load(){
  const scope={console};scope.window=scope;
  vm.runInNewContext(source,scope,{filename:'music-director.js'});
  return scope.ArcadeMusicDirector;
}
const M=load();
function make(opts){const e=fakeEngine(opts),synth=fakeSynth(),d=M.create(e,{synth});return {e,d,synth,step(t){e.t=t;d.update(t);}};}

const cases=[];
function check(name,fn){fn();cases.push(name);}

check('track ids named by the director are the sound-map ids',()=>{
  for(const id of ['mus_menu_cabinet','sting_boss_intro','sfx_phase_riser','sting_victory','mus_boss_marina_p1','mus_boss_codebreak_siege','mus_climb_codebreak','mus_chase_rooftop','amb_ocean_dawn','sfx_player_lowhealth_heartbeat'])
    assert.ok(M.TRACK_IDS.includes(id),id);
  assert.deepEqual([...M.themes(1).ids],['mus_boss_marina_p1','mus_boss_marina_p2']);
  assert.deepEqual([...M.themes(12).states],['climb','siege']);
});

check('menu waits for a context, then plays the cabinet theme',()=>{
  const {e,d}=make({context:false});
  d.event('menu');
  assert.equal(d.state,'silent');
  assert.equal(e.count('mus_menu_cabinet'),0);
  e.t=3;e.giveContext();
  assert.equal(d.state,'menu');
  const v=e.last('mus_menu_cabinet');
  assert.ok(v&&v.opts.loop,'menu loop plays');
  near(v.opts.fadeIn,1,'menu fades in over 1 s');
  assert.equal(d.legacy.playing,null);
  e.t=3.2;d.event('menu');d.event('screen',{mode:'title'});d.event('stop');d.event('menu');
  assert.equal(e.count('mus_menu_cabinet'),1,'repeated menu events never restart the theme');
  assert.equal(v.stops.length,0);
});

check('menu → run.start → boss_intro → boss_p1 at the intro hitAt',()=>{
  const {e,d,step}=make();
  e.t=1;d.event('menu');
  const menu=e.last('mus_menu_cabinet');
  e.t=10;d.event('run.start',{mode:'story',levelId:1,phase:1});
  assert.equal(d.state,'boss_intro');
  assert.ok(menu.stops.length&&Math.abs(menu.stops[0].fade-.4)<1e-9,'menu fades over 0.4 s');
  const intro=e.last('sting_boss_intro');near(intro.at,10.05,'intro sting starts at once');
  const p1=e.last('mus_boss_marina_p1');near(p1.at,10.05+1.7,'P1 bar 0 at the sting downbeat');
  assert.ok(p1.opts.loop);
  assert.ok(e.wants.some(([s,p])=>s==='encounter:marina'&&p===1),'encounter pack wanted');
  const bed=e.last('amb_ocean_dawn');assert.ok(bed&&bed.opts.loop);near(bed.opts.fadeIn,1.5,'P1 bed fades in');
  step(11.7);assert.equal(d.state,'boss_intro');
  step(11.76);assert.equal(d.state,'boss_p1');
  assert.equal(d.legacy.playing,'harbour');assert.equal(d.legacy.form,1);assert.equal(d.legacy.ducked,false);
});

function marinaP1(){
  const h=make();h.e.t=10;h.d.event('run.start',{mode:'story',levelId:1,phase:1});h.step(11.8);
  assert.equal(h.d.state,'boss_p1');return h;
}

check('phase shift: riser placed on the transform clock, paused, resumed and re-synced',()=>{
  const {e,d,step}=marinaP1();
  e.t=20;d.event('phase.shift.start');
  assert.equal(d.state,'phase_shift');
  assert.equal(e.lastAuto('music.filter').value,500,'filter sweeps down');
  const p1=e.last('mus_boss_marina_p1');assert.ok(p1.fades.some(f=>f.db===-6),'P1 drops 6 dB');
  d.event('phase.shift.progress',{remaining:5,total:5,running:true});
  let riser=e.last('sfx_phase_riser');
  near(riser.at,20.05,'riser starts at now+remaining-hitAt');near(riser.opts.offset,0,'from its start');
  near(e.lastAuto('music.filter').ramp,4,'sweep over 0.8 x remaining');
  e.t=20.5;d.event('phase.shift.progress',{remaining:4.5,running:true});
  assert.equal(e.count('sfx_phase_riser'),1,'in sync: no restart');
  e.t=21;d.event('phase.shift.progress',{remaining:4,running:false});
  assert.ok(riser.stops.length,'pause stops the riser');
  e.t=23;d.event('phase.shift.progress',{remaining:4,running:false});
  assert.equal(e.count('sfx_phase_riser'),1,'still paused');
  d.event('phase.shift.progress',{remaining:4,running:true});
  riser=e.last('sfx_phase_riser');
  near(riser.at,23.05,'resumes now');near(riser.opts.offset,1,'from the stored offset');
  near(riser.at-riser.opts.offset+4.95,27,'hit still lands on the clock');
  e.t=24;d.event('phase.shift.progress',{remaining:2.5,running:true});
  const fixed=e.last('sfx_phase_riser');
  assert.notEqual(fixed,riser,'a 0.5 s drift restarts the riser');
  assert.ok(riser.stops.some(s=>Math.abs(s.fade-.02)<1e-9),'20 ms crossfade out');
  near(fixed.at-fixed.opts.offset+4.95,26.5,'re-synced hit');
  // The hit: P2 bar 0 on the next P1 bar boundary (P1's real bar, ~110 bpm, from P1 bar 0 at 11.75).
  e.t=26.5;d.event('phase.two.start');
  assert.equal(d.state,'boss_p2');assert.equal(d.legacy.form,2);
  const p2=e.last('mus_boss_marina_p2'),T=11.75+Math.ceil((26.55-11.75)/BAR110)*BAR110;
  near(p2.at,T,'P2 starts on the P1 bar');
  assert.ok(p1.stops.some(s=>Math.abs(s.at-T)<1e-6&&Math.abs(s.fade-BAR110/4)<1e-6),'P1 fades over one beat at the bar');
  const filter=e.lastAuto('music.filter');assert.equal(filter.value,20000);near(filter.at,T,'filter opens with P2 bar 0');
  assert.ok(e.last('amb_ocean_storm'),'P2 bed crossfades in');
  const before=e.plays.length;d.event('phase.two.start');d.event('phase.two.start');
  assert.equal(e.plays.length,before,'phase.two.start is idempotent (called every tick)');
});

check('a short transform (Sprotel, no clip) starts the riser part-way through',()=>{
  const {e,d}=marinaP1();
  e.t=30;d.event('phase.shift.start');d.event('phase.shift.progress',{remaining:1.6,running:true});
  const r=e.last('sfx_phase_riser');near(r.at,30.05,'starts now');near(r.opts.offset,4.95-1.6+.05,'offset hitAt-remaining');
});

check('low health: filter and heartbeat on and off; suspended during the shift',()=>{
  const {e,d}=marinaP1();
  e.t=15;d.event('lowhealth',{on:true});
  assert.deepEqual([...d.modifiers],['low_health']);
  let f=e.lastAuto('music.filter');assert.equal(f.value,1200);near(f.ramp,.3,'300 ms attack');
  const hb=e.last('sfx_player_lowhealth_heartbeat');assert.ok(hb&&hb.opts.loop,'heartbeat loop');
  e.t=16;d.event('lowhealth',{on:false});
  f=e.lastAuto('music.filter');assert.equal(f.value,20000);near(f.ramp,.6,'600 ms release');
  assert.ok(hb.stops.length,'heartbeat stops');
  d.event('lowhealth',{on:true});e.t=17;d.event('phase.shift.start');d.event('phase.shift.progress',{remaining:5,running:true});
  assert.equal(e.lastAuto('music.filter').value,500,'the sweep owns the filter');
  e.t=22;d.event('phase.two.start');
  assert.equal(e.lastAuto('music.filter').value,1200,'low health re-applied on P2');
});

check('pause and barrage modifiers; pause only ducks run music',()=>{
  const {e,d}=marinaP1();
  e.t=15;d.event('pause',{on:true});
  assert.deepEqual([...e.ducks.at(-1)],['pause',true]);assert.equal(e.lastAuto('music.filter').value,900);
  assert.equal(d.legacy.ducked,true);
  d.event('pause',{on:false});assert.deepEqual([...e.ducks.at(-1)],['pause',false]);assert.equal(e.lastAuto('music.filter').value,20000);
  d.event('barrage',{on:true});assert.equal(e.lastAuto('music.level').value,-2);assert.equal(e.lastAuto('music.shelf').value,-3);
  d.event('barrage',{on:false});assert.equal(e.lastAuto('music.level').value,0);assert.equal(e.lastAuto('music.shelf').value,0);
  const m=make();m.e.t=1;m.d.event('menu');m.d.event('pause',{on:true});
  assert.ok(!m.e.ducks.some(([k,on])=>k==='pause'&&on),'the title screen never ducks the menu theme');
});

check('screen lost → defeat (tape stop); retry → P2 at bar 0',()=>{
  const {e,d,step}=marinaP1();
  e.t=20;d.event('phase.two.start');
  const p2=e.last('mus_boss_marina_p2');
  e.t=30;d.event('screen',{mode:'lost'});
  assert.equal(d.state,'defeat');
  assert.ok(p2.rates.some(r=>r.rate===.3&&Math.abs(r.dur-.45)<1e-9),'playbackRate ramps to 0.3');
  assert.ok(p2.stops.some(s=>Math.abs(s.fade-.45)<1e-9),'and fades out over 0.45 s');
  near(e.last('sting_defeat').at,30.45,'defeat sting after the tape stop');
  assert.equal(e.lastAuto('amb.level').value,-8,'beds duck');
  assert.equal(d.legacy.playing,'harbour','playing keeps the level in defeat');
  e.t=35;d.hint('retry');d.event('run.start',{mode:'story',levelId:1,phase:2});
  assert.equal(d.state,'retry');
  near(e.last('sting_retry').at,35.05,'retry sting');
  const again=e.last('mus_boss_marina_p2');assert.notEqual(again,p2);
  near(again.at,35.65,'P2 bar 0 after the retry sting');assert.ok(!again.opts.offset,'from bar 0');
  assert.equal(e.count('sting_boss_intro'),1,'no intro on a retry');
  step(35.7);assert.equal(d.state,'boss_p2');assert.equal(d.legacy.form,2);
});

check('final blow → victory → results (record stinger, then the menu bed)',()=>{
  const {e,d,step}=marinaP1();
  e.t=20;d.event('phase.two.start');
  const p2=e.last('mus_boss_marina_p2');
  e.t=40;d.event('lowhealth',{on:true});
  d.event('boss.defeat',{slug:'marina'});
  assert.equal(d.state,'victory');
  assert.deepEqual([...e.ducks.at(-1)],['finalBlow',true]);
  assert.ok(p2.stops.some(s=>Math.abs(s.at-40.05)<1e-9&&Math.abs(s.fade-.15)<1e-9),'boss music fades over 0.15 s from t+0.05');
  near(e.last('sting_victory').at,40.55,'victory at t+0.2+death hitAt');
  assert.deepEqual([...d.modifiers],[],'modifiers cleared');
  d.event('record');
  e.t=41;d.event('screen',{mode:'clear'});
  assert.equal(d.state,'victory','results wait for the victory sting');
  step(43.6);
  assert.equal(d.state,'results');
  const rec=e.last('sting_new_record');assert.ok(rec,'record stinger');near(rec.at,43.65,'record after victory');
  const menu=e.last('mus_menu_cabinet');near(menu.at,43.65+1.5,'menu after the chain');assert.equal(menu.opts.gainDb,-8);near(menu.opts.fadeIn,2,'2 s fade');
  const menus=e.count('mus_menu_cabinet');
  e.t=50;d.event('screen',{mode:'title'});
  assert.equal(d.state,'menu');assert.equal(d.legacy.playing,null);
  assert.ok(menu.fades.some(f=>f.db===8),'results bed comes up to full level');
  assert.equal(e.count('mus_menu_cabinet'),menus,'no restart');
});

check('Codebreak: climb → siege bar-locked at 132 bpm → campaign end → menu',()=>{
  const {e,d,step}=make();
  e.t=5;d.event('run.start',{mode:'story',levelId:12,phase:1});
  assert.equal(d.legacy.form,2,'id 12 reports form 2 from the start');
  step(6.8);assert.equal(d.state,'climb');
  const climb=e.last('mus_climb_codebreak');near(climb.at,6.75,'climb at the intro downbeat');
  e.t=30;d.event('phase.shift.start');assert.equal(d.state,'phase_shift');
  d.event('phase.shift.progress',{remaining:80/60,running:true});
  e.t=31.3;d.event('phase.two.start');
  assert.equal(d.state,'siege');
  const siege=e.last('mus_boss_codebreak_siege');
  near(siege.at,6.75+Math.ceil((31.35-6.75)/BAR132)*BAR132,'siege on the climb bar');
  e.t=60;d.event('boss.defeat',{slug:'codebreak'});assert.equal(d.state,'victory');
  d.event('screen',{mode:'won',label:'Campaign clear'});
  step(63.6);assert.equal(d.state,'campaign_end');
  near(e.last('sting_campaign_end').at,63.65,'campaign end once the victory sting ends');
  step(69.6);assert.equal(d.state,'campaign_end');step(69.7);assert.equal(d.state,'menu');
});

check('Rooftop chase (id 11): single phase, victory straight from screen clear',()=>{
  const {e,d,step}=make();
  e.t=2;d.event('run.start',{mode:'story',levelId:11,phase:1});
  step(3.8);assert.equal(d.state,'chase');assert.equal(d.legacy.form,2);
  const before=e.plays.length;d.event('phase.two.start');d.event('phase.shift.start');
  assert.equal(d.state,'chase');assert.equal(e.plays.length,before);
  e.t=50;d.event('screen',{mode:'clear'});
  assert.equal(d.state,'victory');near(e.last('sting_victory').at,50.55,'victory sting');
  step(53.6);assert.equal(d.state,'results');
});

check('Trials mapping: short intro, phase shift, same-loop P2 on stage 11, P2 entry via retry, lost',()=>{
  const {e,d,step}=make();
  e.t=1;d.event('menu');
  e.t=4;d.event('run.start',{mode:'trials',levelId:3,phase:1,retry:false});
  const intro=e.last('sting_boss_intro');near(intro.opts.offset,.9,'0.8 s cut of the intro');
  near(e.last('mus_boss_mudline_p1').at,4.85,'theme 0.8 s after the cut starts');
  step(4.9);assert.equal(d.state,'boss_p1');
  e.t=20;d.event('phase.shift.start');d.event('phase.shift.progress',{remaining:299/60,running:true});
  e.t=25;d.event('phase.two.start');assert.equal(d.state,'boss_p2');
  e.t=30;d.event('screen',{mode:'lost'});assert.equal(d.state,'defeat');
  e.t=32;d.event('run.start',{mode:'trials',levelId:3,phase:2,retry:true});
  assert.equal(d.state,'retry');assert.ok(e.last('sting_retry'));
  const t=make();t.e.t=1;t.d.event('run.start',{mode:'trials',levelId:11,phase:1});t.step(2);
  assert.equal(t.d.state,'chase');assert.equal(t.d.legacy.form,1,'trials chase starts in form 1');
  const loop=t.e.last('mus_chase_rooftop');
  t.e.t=10;t.d.event('phase.shift.start');t.d.event('phase.shift.progress',{remaining:1.5,running:true});
  assert.ok(t.e.last('sfx_phase_riser'),'the riser still plays');
  t.e.t=11.5;t.d.event('phase.two.start');
  assert.equal(t.d.state,'boss_p2');assert.equal(t.e.count('mus_chase_rooftop'),1,'same loop continues');
  assert.equal(loop.stops.length,0);assert.ok(t.d.modifiers.includes('final_section'));
  assert.equal(t.e.lastAuto('music.level').value,1.5,'final-section lift');
  t.e.t=12;t.d.event('menu');assert.equal(t.d.state,'menu');
});

check('synth fallback: waits 2.5 s, then the sequencer; crossfades at a synth bar when the buffer arrives',()=>{
  const {e,d,synth,step}=make({decoded:Object.keys(INFOS).filter(id=>id!=='mus_boss_marina_p1')});
  e.t=10;d.event('run.start',{mode:'story',levelId:1,phase:1});
  const themeAt=11.75;
  assert.equal(e.count('mus_boss_marina_p1'),0);
  assert.ok(e.decodes.includes('mus_boss_marina_p1'),'decode requested');
  step(themeAt+1);assert.equal(synth.starts.length,0,'still waiting');
  step(themeAt+2.6);assert.deepEqual(synth.starts,[[1,1]],'synth starts after 2.5 s');
  assert.equal(d.legacy.playing,'harbour');
  synth.t0=14.3;synth.bar=2.2;
  e.decoded.add('mus_boss_marina_p1');step(15);
  const p1=e.last('mus_boss_marina_p1'),T=14.3+Math.ceil((15.05-14.3)/2.2)*2.2;
  near(p1.at,T,'real loop starts on the synth bar');near(p1.opts.fadeIn,2.2,'over one bar');
  const fade=e.autos.find(a=>a.target==='music.synth'&&a.value===0);near(fade.at,T,'synth fades from the bar');
  step(T+2.3);assert.equal(synth.stops,1,'sequencer stopped after the crossfade');
  // Stingers and risers have no synth version: they are skipped, never waited for.
  const m=make({decoded:['mus_boss_marina_p1','mus_boss_marina_p2']});m.e.t=1;m.d.event('run.start',{mode:'story',levelId:1,phase:1});
  near(m.e.last('mus_boss_marina_p1').at,1.05,'no intro buffer: the theme starts at once');
  m.step(2);m.e.t=5;m.d.event('phase.shift.start');m.d.event('phase.shift.progress',{remaining:5,running:true});
  assert.equal(m.e.count('sfx_phase_riser'),0);assert.equal(m.d.state,'phase_shift');
});

check('compatibility: playing/form/ducked; stop returns to the menu; duplicate run.start ignored',()=>{
  const {e,d}=make();
  e.t=1;d.event('run.start',{mode:'story',levelId:1,phase:1});
  const n=e.plays.length;d.event('run.start',{mode:'story',levelId:1,phase:1});
  assert.equal(e.plays.length,n,'a duplicate start in the same tick changes nothing');
  e.t=1.2;d.event('run.start',{mode:'story',levelId:1,phase:1});
  assert.equal(e.plays.length,n,'nor 200 ms later');
  const r=make();r.e.t=1;r.d.event('run.start',{mode:'trials',levelId:3,phase:2,retry:true});
  const m=r.e.plays.length;r.e.t=1.1;r.d.event('run.start',{mode:'trials',levelId:3,phase:2,retry:true});
  assert.equal(r.e.plays.length,m,'a repeated retry start is ignored too');
  assert.equal(d.legacy.playing,'harbour');assert.equal(d.legacy.form,1);
  d.event('phase.two.start');assert.equal(d.legacy.form,2,'form 2 synchronously');
  d.event('pause',{on:true});assert.equal(d.legacy.ducked,true);
  d.event('stop');assert.equal(d.legacy.playing,null);assert.equal(d.state,'menu');
  assert.equal(d.legacy.ducked,false);
  e.t=3;d.event('run.start',{mode:'story',levelId:2,phase:2});
  assert.equal(d.legacy.playing,'vault');assert.equal(d.legacy.form,2);
  assert.doesNotThrow(()=>{d.event('nonsense',null);d.event('screen');d.event('phase.shift.progress',{remaining:'x'});d.update(NaN);});
});

check('a director over an engine with no methods never throws',()=>{
  const d=M.create({});
  assert.doesNotThrow(()=>{d.event('menu');d.event('run.start',{levelId:5,phase:1});d.event('phase.shift.start');d.event('phase.shift.progress',{remaining:3});d.event('phase.two.start');d.event('boss.defeat');d.event('screen',{mode:'clear'});d.update(100);});
});

console.log(JSON.stringify({status:'passed',kind:'audio-director',cases:cases.length,checks:cases}));
