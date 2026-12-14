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
const BAR110=61.0974/28,BAR132=58.18/32,BAR110_P2=48.0065/22;
// Equal-power crossfade checks: a voice's fades from `at` over `dur` rise (sine) or fall (cosine).
function equalPower(v,at,dur,rising,base=0){
  const seg=v.fades.filter(f=>f.at>=at-1e-9&&f.at<at+dur-1e-9&&Number.isFinite(f.db));
  assert.ok(seg.length>=4,`${v.id}: curve segments (${seg.length})`);
  near(seg.at(-1).at+seg.at(-1).dur,at+dur,`${v.id}: curve ends after ${dur} s`,1e-6);
  const mid=seg.find(f=>Math.abs(f.at+f.dur-(at+dur/2))<1e-6);
  assert.ok(mid,`${v.id}: a segment ends half way`);near(mid.db-base,-3.0103,`${v.id}: -3 dB half way (equal power)`,.01);
  const last=seg.at(-1).db-base;assert.ok(rising?Math.abs(last)<1e-6:last<=-60,`${v.id}: ends ${rising?'at full':'silent'}`);
}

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
  sfx_phase_hit:{bus:'sfx',group:'boss',hitAt:.14,duration:2.47},sfx_boss_intro_impact:{bus:'sfx',group:'boss',hitAt:.18,duration:2.64},
  sting_retry:{bus:'music',duration:.6},sting_victory:{bus:'music',duration:3},sting_defeat:{bus:'music',duration:2},
  sting_new_record:{bus:'music',duration:1.5},sting_unlock:{bus:'music',duration:1.2},sting_campaign_end:{bus:'music',duration:6},
  sfx_player_lowhealth_heartbeat:{bus:'sfx',group:'player',loop:true,duration:1},
  amb_ocean_dawn:{bus:'ambience',loop:true,duration:40},amb_ocean_storm:{bus:'ambience',loop:true,duration:40},
  amb_os_gulls:{bus:'ambience',duration:2}
};

function fakeEngine({context=true,decoded=Object.keys(INFOS),infos=INFOS,triggers={}}={}){
  const e={t:0,ctx:context?{}:null,decoded:new Set(decoded),plays:[],autos:[],ducks:[],decodes:[],wants:[],ctxFns:[],triggers,
    debug:{enabled:false,log:[]},
    now(){return e.t;},context(){return e.ctx;},has(id){return e.decoded.has(id);},info(id){return infos[id]||null;},
    resolve(event){return [...(e.triggers[event]||[])];},
    play(id,opts={}){
      // Like the engine: a start in the past is clamped to now, and voice.startAt reports it.
      const at=Number.isFinite(opts.at)?opts.at:e.t;
      const v={id,opts,at,startAt:Math.max(e.t,at),level:1,stops:[],fades:[],rates:[],stopping:false,ended:false,
        stop(fade,at){v.stopping=true;v.stops.push({fade,at:at??e.t});},
        fadeTo(value,at,dur){v.fades.push({value,at,dur});},
        fadeDb(db,at,dur){v.fades.push({db,at,dur});},
        setRate(rate,at,dur){v.rates.push({rate,at,dur});}};
      if(e.loopRegion&&e.loopRegion[id])Object.assign(v,e.loopRegion[id]);
      e.plays.push(v);return v;
    },
    automate(target,value,opts={}){e.autos.push({target,value,at:opts.at,ramp:opts.ramp});},
    duck(kind,on,opts){e.ducks.push(opts?[kind,on,opts]:[kind,on]);},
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
  // Spec §5: the menu dips to -18 dB under the sting and is gone by the theme's downbeat.
  assert.ok(menu.fades.some(f=>f.db===-18&&Math.abs(f.at-10)<1e-9&&f.dur<=.1),'menu dips to -18 dB at once');
  assert.ok(menu.stops.length&&Math.abs(menu.stops[0].at+menu.stops[0].fade-11.75)<1e-9,'menu silent by the downbeat');
  const intro=e.last('sting_boss_intro');near(intro.at,10.05,'intro sting starts at once');assert.equal(intro.opts.bus,'music');
  const p1=e.last('mus_boss_marina_p1');near(p1.at,10.05+1.7,'P1 bar 0 at the sting downbeat');
  assert.ok(p1.opts.loop);
  assert.ok(e.wants.some(([s,p])=>s==='encounter:marina'&&p===1),'encounter pack wanted');
  const bed=e.last('amb_ocean_dawn');assert.ok(bed&&bed.opts.loop);near(bed.opts.fadeIn,1.5,'P1 bed fades in');
  step(11.7);assert.equal(d.state,'boss_intro');
  step(11.76);assert.equal(d.state,'boss_p1');
  assert.equal(d.legacy.playing,'harbour');assert.equal(d.legacy.form,1);assert.equal(d.legacy.ducked,false);
});

check('a death, retry or menu during the boss intro cuts the intro sting and impact',()=>{
  for(const end of ['defeat','retry','menu']){
    const {e,d}=make();
    e.t=1;d.event('menu');
    e.t=10;d.event('run.start',{mode:'story',levelId:1,phase:1});
    const intro=e.last('sting_boss_intro'),impact=e.last('sfx_boss_intro_impact');
    assert.ok(intro&&impact,'intro sting and impact start');
    e.t=10.5;
    if(end==='defeat')d.event('screen',{mode:'lost'});
    if(end==='retry')d.event('run.start',{mode:'story',levelId:1,phase:1,retry:true});
    if(end==='menu')d.event('menu');
    assert.ok(intro.stops.length,end+' stops the intro sting');
    assert.ok(impact.stops.length,end+' stops the intro impact');
  }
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
  const bars=Math.ceil((26.6-11.75)/BAR110),T=11.75+bars*BAR110,p2=e.last('mus_boss_marina_p2');
  near(p2.at,T,'P2 starts on the next P1 bar at least 0.1 s ahead');
  near(p2.opts.offset,(bars%28%22)*BAR110_P2,'P2 carries P1’s position (bars, modulo the P2 loop)');
  // 0.4 s equal-power crossfade from the bar; P1 (at -6 dB from the shift) falls, P2 rises.
  equalPower(p2,T,.4,true);equalPower(p1,T,.4,false,-6);
  assert.ok(p1.stops.some(s=>Math.abs(s.at-(T+.4))<1e-6),'P1 stops when the crossfade ends');
  assert.equal(fixed.stops.length,0,'the riser that reached its hit rings out');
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
  near(e.last('sting_victory').at,40.58,'victory after the 230 ms final-blow window + death hitAt');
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
  const siege=e.last('mus_boss_codebreak_siege'),cb=Math.ceil((31.4-6.75)/BAR132);
  near(siege.at,6.75+cb*BAR132,'siege on the climb bar');near(siege.opts.offset,(cb%32)*BAR132,'siege carries the climb position');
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
  assert.equal(d.state,'victory');near(e.last('sting_victory').at,50.58,'victory sting');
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

// ---- Grid, hand-over, cleanup, low health, final blow, stingers, Trials, robustness.
const beatOf=bar=>bar/4;
function marinaAt(h,levelId=1,mode='story'){h.e.t=10;h.d.event('run.start',{mode,levelId,phase:1});h.step(11.8);return h;}

check('bar grid: anchored on the voice’s real start and the playing loop’s real length',()=>{
  // The engine starts the P1 voice 13 ms late (a clamped start) and reports a loop region of its own
  // (the m4a loop points: 0.2 s pre-roll). The P2 entry must land on that grid, not the nominal one.
  const h=make();
  h.e.loopRegion={mus_boss_marina_p1:{loopStart:.2,loopEnd:.2+61.0974}};
  const realPlay=h.e.play;h.e.play=(id,opts)=>{const v=realPlay(id,opts);if(id==='mus_boss_marina_p1')v.startAt+=.013;return v;};
  marinaAt(h);
  const p1=h.e.last('mus_boss_marina_p1');near(p1.startAt,11.763,'late start reported');
  h.e.t=30;h.d.event('phase.shift.start');h.d.event('phase.shift.progress',{remaining:5,running:true});
  h.e.t=35;h.d.event('phase.two.start');
  const T=11.763+Math.ceil((35.1-11.763)/BAR110)*BAR110;
  near(h.e.last('mus_boss_marina_p2').at,T,'P2 on the grid of the voice that actually plays',1e-6);
  // A loop region that is not within 2% of the tempo is ignored (the index duration wins).
  const g=make();g.e.loopRegion={mus_boss_marina_p1:{loopStart:0,loopEnd:40}};marinaAt(g);
  g.e.t=30;g.d.event('phase.two.start');
  near(g.e.last('mus_boss_marina_p2').at,11.75+Math.ceil((30.1-11.75)/BAR110)*BAR110,'implausible loop region ignored',1e-6);
  // Re-entering phase two on a retry starts a fresh grid at the new bar 0.
  g.e.t=40;g.d.event('screen',{mode:'lost'});g.e.t=42;g.d.event('run.start',{mode:'story',levelId:1,phase:2,retry:true});
  near(g.e.last('mus_boss_marina_p2').at,42.65,'P2 bar 0 after the retry sting');
});

check('no tempo metadata: phase 2 is an even 1.5 s crossfade (the only off-grid change)',()=>{
  const infos={...INFOS,mus_boss_neon_p1:{bus:'music',loop:true,duration:60},mus_boss_neon_p2:{bus:'music',loop:true,duration:60}};
  const e=fakeEngine({infos,decoded:[...Object.keys(INFOS),'mus_boss_neon_p1','mus_boss_neon_p2']}),d=M.create(e,{synth:fakeSynth()});
  e.t=1;d.event('run.start',{mode:'story',levelId:5,phase:1});e.t=3;d.update(3);
  const p1=e.last('mus_boss_neon_p1');
  e.t=20;d.event('phase.two.start');
  const p2=e.last('mus_boss_neon_p2');
  near(p2.at,20.05,'P2 starts at once');
  equalPower(p2,20.05,1.5,true);equalPower(p1,20.05,1.5,false);
  assert.ok(p1.stops.some(s=>Math.abs(s.at-21.55)<1e-9),'P1 stops when the 1.5 s crossfade ends');
});

check('P2 still decoding: P1 keeps playing, no synth, and P2 takes over on P1’s next bar',()=>{
  const h=make({decoded:Object.keys(INFOS).filter(id=>id!=='mus_boss_marina_p2')});
  marinaAt(h);
  const p1=h.e.last('mus_boss_marina_p1');
  h.e.t=20;h.d.event('phase.shift.start');h.d.event('phase.shift.progress',{remaining:5,running:true});
  h.e.t=25;h.d.event('phase.two.start');
  assert.equal(h.d.state,'boss_p2');assert.equal(h.d.legacy.form,2);
  assert.equal(h.e.count('mus_boss_marina_p2'),0,'nothing to start yet');
  assert.equal(p1.stops.length,0,'P1 keeps playing');
  const T1=11.75+Math.ceil((25.1-11.75)/BAR110)*BAR110;
  assert.ok(p1.fades.some(f=>f.db===0&&Math.abs(f.at-T1)<1e-6),'P1 comes back to full on its bar');
  assert.ok(h.e.decodes.includes('mus_boss_marina_p2'),'P2 decode asked for');
  h.step(26);h.step(29);assert.equal(h.synth.starts.length,0,'no synth while P1 plays');
  h.e.decoded.add('mus_boss_marina_p2');h.step(31.02);
  const k=Math.ceil((31.12-11.75)/BAR110),p2=h.e.last('mus_boss_marina_p2'),T=11.75+k*BAR110;
  near(p2.at,T,'P2 on P1’s next bar',1e-6);near(p2.opts.offset,(k%28%22)*BAR110_P2,'carrying P1’s position');
  equalPower(p2,T,.4,true);equalPower(p1,T,.4,false);
  const n=h.e.plays.length;h.step(31.5);h.step(40);assert.equal(h.e.count('mus_boss_marina_p2'),1,'started once');
  assert.ok(h.e.plays.length>=n);
});

check('interrupted transform: retry or death mid-shift cuts the riser and restores the filter',()=>{
  // Trials: R during the transform is a retry run.start.
  const h=marinaAt(make(),3,'trials');
  h.e.t=20;h.d.event('phase.shift.start');h.d.event('phase.shift.progress',{remaining:4,running:true});
  const riser=h.e.last('sfx_phase_riser');assert.ok(riser);
  assert.equal(h.e.lastAuto('music.filter').value,500);
  h.e.t=21;h.d.event('run.start',{mode:'trials',levelId:3,phase:1,retry:true});
  assert.equal(h.d.state,'retry');assert.equal(h.d.__test.shift,null,'shift state cleared');
  assert.ok(riser.stops.some(s=>s.fade<=.1),'riser cut');
  const f=h.e.lastAuto('music.filter');assert.equal(f.value,20000,'filter opens');near(f.at,21,'at once');
  h.step(21.7);assert.equal(h.d.state,'boss_p1');
  const n=h.e.count('sfx_phase_riser');h.e.t=22;h.d.update(22);assert.equal(h.e.count('sfx_phase_riser'),n,'no riser comes back');
  // Story: death during the transform.
  const s=marinaAt(make());
  s.e.t=20;s.d.event('lowhealth',{on:true});s.d.event('phase.shift.start');s.d.event('phase.shift.progress',{remaining:5,running:true});
  const r=s.e.last('sfx_phase_riser'),hb=s.e.last('sfx_player_lowhealth_heartbeat');
  s.e.t=22;s.d.event('screen',{mode:'lost'});
  assert.equal(s.d.state,'defeat');assert.ok(r.stops.length,'riser cut on death');assert.ok(hb.stops.length,'heartbeat stops');
  const g=s.e.lastAuto('music.filter');assert.equal(g.value,20000);near(g.at,22.45,'filter held through the tape stop');
  assert.deepEqual([...s.d.modifiers],[]);
  // Menu during the transform.
  const m=marinaAt(make());m.e.t=20;m.d.event('phase.shift.start');m.d.event('phase.shift.progress',{remaining:5,running:true});
  const mr=m.e.last('sfx_phase_riser');m.e.t=21;m.d.event('menu');
  assert.equal(m.d.state,'menu');assert.ok(mr.stops.length);assert.equal(m.e.lastAuto('music.filter').value,20000);
  // A riser that has not reached its hit is cut when phase two comes early.
  const q=marinaAt(make());q.e.t=20;q.d.event('phase.shift.start');q.d.event('phase.shift.progress',{remaining:5,running:true});
  const qr=q.e.last('sfx_phase_riser');q.e.t=22;q.d.event('phase.two.start');assert.ok(qr.stops.length,'early phase two cuts the riser');
});

check('low health: 1.2 kHz low-pass plus heartbeat; pause holds it; cleared on victory, defeat, retry and menu',()=>{
  const h=marinaAt(make());
  h.e.t=15;h.d.event('lowhealth',{on:true});
  let f=h.e.lastAuto('music.filter');assert.equal(f.value,1200);near(f.ramp,.3,'smooth in');
  let hb=h.e.last('sfx_player_lowhealth_heartbeat');assert.ok(hb.opts.loop);near(hb.opts.fadeIn,.3,'heartbeat fades in');
  assert.equal(hb.opts.bus,'sfx','heartbeat on the sfx bus');
  // Pause: the pause filter wins and the heartbeat (sfx bus, not under the pause duck) stops.
  h.e.t=16;h.d.event('pause',{on:true});
  assert.equal(h.e.lastAuto('music.filter').value,900);assert.ok(hb.stops.length,'heartbeat stops on pause');
  h.e.t=17;h.d.event('pause',{on:false});
  assert.equal(h.e.lastAuto('music.filter').value,1200,'low-pass back after the pause');
  const hb2=h.e.last('sfx_player_lowhealth_heartbeat');assert.notEqual(hb2,hb,'heartbeat resumes');
  // Trials pause curtain.
  h.d.event('screen',{mode:'paused'});assert.ok(hb2.stops.length);h.d.event('screen',{mode:'play'});
  hb=h.e.last('sfx_player_lowhealth_heartbeat');assert.equal(hb.stops.length,0);
  // Victory clears it quickly (inside the final-blow silence).
  h.e.t=30;h.d.event('boss.defeat',{slug:'marina'});
  assert.ok(hb.stops.some(s=>s.fade<=.15),'heartbeat gone within the final blow');
  assert.deepEqual([...h.d.modifiers],[]);
  h.d.event('lowhealth',{on:true});assert.deepEqual([...h.d.modifiers],[],'no low health outside a run');
  // Retry clears; menu clears.
  const r=marinaAt(make());r.e.t=15;r.d.event('lowhealth',{on:true});const rh=r.e.last('sfx_player_lowhealth_heartbeat');
  r.e.t=16;r.d.hint('retry');r.d.event('run.start',{mode:'story',levelId:1,phase:1});
  assert.ok(rh.stops.length);assert.deepEqual([...r.d.modifiers],[]);
  r.e.t=20;r.d.event('lowhealth',{on:true});const rh2=r.e.last('sfx_player_lowhealth_heartbeat');
  r.d.event('menu');assert.ok(rh2.stops.length);assert.equal(r.e.lastAuto('music.filter').value,20000);
  // A heartbeat that is not decoded yet starts when it arrives, and only while low health is active.
  const m=make({decoded:Object.keys(INFOS).filter(id=>id!=='sfx_player_lowhealth_heartbeat')});marinaAt(m);
  m.e.t=15;m.d.event('lowhealth',{on:true});assert.equal(m.e.count('sfx_player_lowhealth_heartbeat'),0);
  assert.ok(m.e.decodes.includes('sfx_player_lowhealth_heartbeat'));
  m.e.decoded.add('sfx_player_lowhealth_heartbeat');m.step(15.1);assert.equal(m.e.count('sfx_player_lowhealth_heartbeat'),1);
  m.step(15.2);assert.equal(m.e.count('sfx_player_lowhealth_heartbeat'),1,'not restarted');
});

check('final blow: 230 ms near-silence, death hit and victory stinger land on the death sound’s hitAt',()=>{
  const infos={...INFOS,sfx_boss_marina_death:{bus:'sfx',group:'boss',hitAt:.12,duration:1.5}};
  const e=fakeEngine({infos,decoded:[...Object.keys(INFOS),'sfx_boss_marina_death'],triggers:{'boss.marina.death':['sfx_boss_marina_death']}});
  const d=M.create(e,{synth:fakeSynth()});
  e.t=10;d.event('run.start',{mode:'story',levelId:1,phase:1});e.t=11.8;d.update(11.8);
  const p1=e.last('mus_boss_marina_p1');
  e.t=40;d.event('boss.defeat',{slug:'marina'});
  assert.deepEqual([...e.ducks.at(-1)],['finalBlow',true],'engine finalBlow duck');
  assert.ok(p1.stops.some(s=>Math.abs(s.at+s.fade-40.2)<1e-9),'music gone by t+0.2');
  const v=e.last('sting_victory');near(v.at,40.35,'victory on t+0.23+death hitAt');assert.equal(v.opts.bus,'music');
  // The payload wins over the asset; nonsense falls back to 0.35.
  const h=marinaAt(make());h.e.t=40;h.d.event('boss.defeat',{slug:'marina',deathHitAt:.25});near(h.e.last('sting_victory').at,40.48,'payload hitAt');
  const b=marinaAt(make());b.e.t=40;b.d.event('boss.defeat',{slug:'marina',deathHitAt:99});near(b.e.last('sting_victory').at,40.58,'out of range: default');
  // A second defeat edge (wreck after transition) changes nothing.
  const n=h.e.plays.length;h.d.event('boss.defeat',{slug:'marina'});assert.equal(h.e.plays.length,n);
});

check('stingers (engine without a stinger duck): music bus, -8 dB on the current track for their length',()=>{
  const h=marinaAt(make());
  h.e.t=20;h.d.event('boss.defeat',{slug:'marina'});
  h.e.t=21;h.d.event('screen',{mode:'clear'});h.step(23.6);
  assert.equal(h.d.state,'results');
  const menu=h.e.last('mus_menu_cabinet');near(menu.at,23.65,'menu bed after the victory sting');
  // A record that arrives late plays at once and ducks the results bed (started at -8 dB) by 8 dB more.
  h.e.t=25;h.d.event('record');
  const rec=h.e.last('sting_new_record');near(rec.at,25.05,'record now');assert.equal(rec.opts.bus,'music');
  assert.ok(menu.fades.some(f=>f.db===-8&&Math.abs(f.at-25.05)<1e-9&&Math.abs(f.dur-.05)<1e-9),'ducked 8 dB under the sting, 50 ms attack');
  h.e.t=25.2;h.d.event('unlock');
  const un=h.e.last('sting_unlock');near(un.at,26.55,'unlock queued after the record');
  h.step(26.5);assert.ok(!menu.fades.some(f=>f.db===0),'still ducked between chained stingers');
  h.step(27.8);assert.ok(menu.fades.some(f=>f.db===0&&Math.abs(f.dur-.5)<1e-9),'restored after the last stinger, 500 ms release');
  // Every stinger is on the music bus.
  for(const id of ['sting_victory','sting_new_record','sting_unlock'])assert.equal(h.e.last(id).opts.bus,'music',id);
  const r=marinaAt(make());r.e.t=20;r.d.event('screen',{mode:'lost'});assert.equal(r.e.last('sting_defeat').opts.bus,'music');
  r.e.t=22;r.d.event('run.start',{mode:'story',levelId:1,phase:1,retry:true});assert.equal(r.e.last('sting_retry').opts.bus,'music');
  // The intro with no menu playing (straight from results to a new run): nothing to dip, theme on the downbeat.
  const c=make();c.e.t=5;c.d.event('run.start',{mode:'story',levelId:3,phase:1});near(c.e.last('mus_boss_mudline_p1').at,6.75,'downbeat');
});

check('Trials mapping: every curtain and world change maps to its director state',()=>{
  const {e,d,step}=make();
  const states=()=>d.history.filter(x=>x.kind==='state').map(x=>x.name);
  e.t=1;d.event('menu');assert.equal(d.state,'menu');
  e.t=2;d.event('run.start',{mode:'trials',levelId:1,phase:1,retry:false});assert.equal(d.state,'boss_intro');
  d.event('screen',{mode:'play'});step(2.9);assert.equal(d.state,'boss_p1');
  // Pause curtain + poller pause: one paused modifier, pause duck on run music only.
  e.t=5;d.event('screen',{mode:'paused'});d.event('pause',{on:true});
  assert.deepEqual([...d.modifiers],['paused']);assert.deepEqual([...e.ducks.at(-1)],['pause',true]);
  e.t=6;d.event('pause',{on:false});d.event('screen',{mode:'play'});assert.deepEqual([...d.modifiers],[]);
  // R mid-run: retry → the phase theme, no intro.
  const intros=e.count('sting_boss_intro');
  e.t=10;d.event('run.start',{mode:'trials',levelId:1,phase:1,retry:true});assert.equal(d.state,'retry');
  step(10.7);assert.equal(d.state,'boss_p1');assert.equal(e.count('sting_boss_intro'),intros);
  // Phase event → shift (clock from ArcadeApp.transition) → P2.
  e.t=20;d.event('barrage',{on:true});d.event('barrage',{on:false});
  d.event('phase.shift.start',{levelId:1,slug:'marina'});
  for(let k=0;k<=30;k++){e.t=20+k/6;d.event('phase.shift.progress',{remaining:Math.max(0,(299-k*10)/60),total:5,running:true});d.update(e.t);}
  e.t=25;d.event('phase.two.start',{levelId:1,phase:2});assert.equal(d.state,'boss_p2');
  // Loss → defeat; retry on the lost curtain → P2 via retry.
  e.t=30;d.event('lowhealth',{on:true});d.event('screen',{mode:'lost',label:'Try the next opening'});assert.equal(d.state,'defeat');
  e.t=31;d.event('run.start',{mode:'trials',levelId:1,phase:2,retry:true});assert.equal(d.state,'retry');step(31.7);assert.equal(d.state,'boss_p2');
  // Clear: boss.defeat (with the death SFX at delay 0.2 from the hook), NEW BEST, then the curtain.
  e.t=40;d.event('boss.defeat',{slug:'marina',levelId:1});assert.equal(d.state,'victory');
  d.event('record');d.event('screen',{mode:'clear',label:'Encounter cleared'});
  step(43.6);assert.equal(d.state,'results');assert.ok(e.last('sting_new_record'));
  e.t=50;d.event('menu');assert.equal(d.state,'menu');assert.equal(d.legacy.playing,null);
  assert.deepEqual([...states()],['menu','boss_intro','boss_p1','retry','boss_p1','phase_shift','boss_p2','defeat','retry','boss_p2','victory','results','menu']);
});

check('pause and hidden tab: emitters hold, timers follow the audio clock only',()=>{
  const h=marinaAt(make());
  h.e.t=12;h.d.event('pause',{on:true});
  for(let t=12;t<80;t+=.5)h.step(t);
  assert.equal(h.e.count('amb_os_gulls'),0,'no ambience one-shots while paused');
  h.e.t=80;h.d.event('pause',{on:false});
  for(let t=80;t<120;t+=.5)h.step(t);
  assert.ok(h.e.count('amb_os_gulls')>0,'emitters resume after the pause');
  // A hidden tab suspends the context: the clock freezes and no timer fires however often update runs.
  const f=make();f.e.t=10;f.d.event('run.start',{mode:'story',levelId:1,phase:1});
  f.e.t=11;for(let k=0;k<500;k++)f.d.update(11);
  assert.equal(f.d.state,'boss_intro','frozen clock: intro still waiting for its downbeat');
  f.step(11.8);assert.equal(f.d.state,'boss_p1');
});

check('update(): steady state starts nothing and allocates no work; the loop has no spread or array helpers',()=>{
  const h=marinaAt(make());
  const S=h.d.__test,n=h.e.plays.length,hist=S.history.length,timers=S.timers.length;
  h.e.decoded.delete('amb_os_gulls');
  for(let k=0;k<5000;k++)h.d.update(12+k*1e-5);
  assert.equal(h.e.plays.length,n);assert.equal(S.history.length,hist);assert.equal(S.timers.length,timers);
  const src=source.slice(source.indexOf('function update(t){'),source.indexOf('function onContextReady('));
  assert.ok(src.length>200,'update() found');
  for(const bad of ['[...','.filter(','.map(','.slice(','for(const ','Object.'])assert.ok(!src.includes(bad),'update() avoids '+bad);
});

check('robustness: bad input, throwing engines and partial voices never reach gameplay',()=>{
  const {e,d}=make();
  assert.doesNotThrow(()=>{
    d.event();d.event(undefined,undefined);d.event(Symbol('x'));d.event({toString(){throw Error('x');}});
    d.event('run.start','str');d.event('run.start',{levelId:'abc',phase:NaN,mode:7});
    d.event('phase.shift.progress',{remaining:-5});d.event('phase.shift.progress',{remaining:Infinity,running:'no'});
    d.event('lowhealth',null);d.event('screen',{mode:{}});d.event('boss.section',{section:'x',last:'y'});
    d.event('boss.defeat',{deathHitAt:'soon'});
    d.update('x');d.update(Infinity);d.update();d.hint(Symbol('r'));d.hint({toString(){throw Error('x');}});d.setSynth(5);
    void d.legacy.playing;void d.modifiers;
  });
  assert.equal(typeof d.state,'string');
  // An engine whose every method throws.
  const boom=()=>{throw Error('boom');};
  const bad={now:boom,info:boom,has:boom,play:boom,automate:boom,duck:boom,context:boom,resolve:boom,onContext:boom,packs:{decode:boom,want:boom}};
  assert.doesNotThrow(()=>{
    const x=M.create(bad,null);
    for(const [n,p] of [['menu'],['run.start',{levelId:1,phase:1}],['lowhealth',{on:true}],['phase.shift.start'],['phase.shift.progress',{remaining:2}],['phase.two.start'],['boss.defeat'],['screen',{mode:'clear'}],['record'],['screen',{mode:'lost'}]])x.event(n,p);
    x.update(5);
  });
  // An engine whose voices have no methods, and whose now() is NaN.
  const odd={...fakeEngine(),now:()=>NaN,play:()=>({})};
  assert.doesNotThrow(()=>{
    const x=M.create(odd,{synth:{}});
    x.event('menu');x.event('run.start',{levelId:1,phase:1});x.update(0);x.event('lowhealth',{on:true});x.event('pause',{on:true});
    x.event('phase.shift.start');x.event('phase.shift.progress',{remaining:3});x.event('phase.two.start');x.event('boss.defeat');
    x.event('screen',{mode:'clear'});x.update(10);x.event('menu');
  });
  assert.doesNotThrow(()=>M.create(null,null).event('menu'));
  assert.doesNotThrow(()=>M.create(42,'x').update(1));
});

// ---- AUDIO_SPEC §9 shared values.
check('§9 quantise: next bar at least 0.1 s ahead; the next beat when that bar is more than 2.5 s away',()=>{
  const h=marinaAt(make());
  // 60 ms before a P1 bar: too close, so the bar after.
  const b=11.75+8*BAR110;h.e.t=b-.06;h.d.event('phase.two.start');
  near(h.e.last('mus_boss_marina_p2').at,b+BAR110,'skips a bar closer than 0.1 s',1e-6);
  // 4 s bars (60 bpm): a bar 3.9 s away is too far, so the next beat.
  const infos={...INFOS,mus_boss_circuit_p1:{bus:'music',loop:true,bpm:60,beatsPerBar:4,bars:15,duration:60},
    mus_boss_circuit_p2:{bus:'music',loop:true,bpm:60,beatsPerBar:4,bars:15,duration:60}};
  const e=fakeEngine({infos,decoded:[...Object.keys(INFOS),'mus_boss_circuit_p1','mus_boss_circuit_p2']}),d=M.create(e,{synth:fakeSynth()});
  e.t=1;d.event('run.start',{mode:'story',levelId:6,phase:1});e.t=3;d.update(3);
  const t0=e.last('mus_boss_circuit_p1').startAt;
  e.t=t0+4.05;d.event('phase.two.start');
  const p2=e.last('mus_boss_circuit_p2');near(p2.at,t0+5,'next beat, not the bar 3.95 s away',1e-6);
  near(p2.opts.offset,5,'carries P1’s position at that beat (5 s into the 60 s loop)',1e-6);
});

check('§9 keyed engine: lowpass(key) for low health and the sweep, the engine stinger duck, no music.filter writes',()=>{
  const e=fakeEngine();e.lowpasses=[];e.lowpass=(key,hz,opts)=>{e.lowpasses.push({key,hz,ramp:opts?.ramp,t:e.t});};
  e.duckKinds=['impact','voice','stinger','finalBlow','pause'];
  const d=M.create(e,{synth:fakeSynth()}),step=t=>{e.t=t;d.update(t);};
  const lp=key=>[...e.lowpasses].reverse().find(x=>x.key===key);
  e.t=10;d.event('run.start',{mode:'story',levelId:1,phase:1});step(11.8);
  e.t=15;d.event('lowhealth',{on:true});
  assert.deepEqual({...lp('lowHealth'),t:0},{key:'lowHealth',hz:1200,ramp:.3,t:0},'low health asks the engine for 1.2 kHz');
  e.t=16;d.event('pause',{on:true});assert.equal(lp('lowHealth').hz,null,'released while paused (the pause duck brings 900 Hz)');
  assert.deepEqual([...e.ducks.at(-1)],['pause',true]);
  assert.ok(!e.autos.some(a=>a.target==='amb.level'&&a.value!==0),'pause attenuation is the engine duck alone (no extra ambience dB)');
  e.t=17;d.event('pause',{on:false});assert.equal(lp('lowHealth').hz,1200);
  e.t=20;d.event('phase.shift.start');d.event('phase.shift.progress',{remaining:5,running:true});
  const sw=lp('phaseShift');assert.equal(sw.hz,500);near(sw.ramp,4,'sweep over 0.8 x remaining');
  assert.equal(lp('lowHealth').hz,1200,'low health stays keyed through the shift (lowest wins in the engine)');
  e.t=25;d.event('phase.two.start');
  const T=11.75+Math.ceil((25.1-11.75)/BAR110)*BAR110;
  assert.equal(lp('phaseShift').hz,500,'the sweep holds until the P2 bar');
  step(T+.01);assert.equal(lp('phaseShift').hz,null,'released on the P2 bar');near(lp('phaseShift').t,T+.01,'when the bar is reached');
  assert.ok(!e.autos.some(a=>a.target==='music.filter'),'no direct music.filter automation with a keyed engine');
  // Death holds the release through the tape stop.
  e.t=30;d.event('screen',{mode:'lost'});assert.equal(lp('lowHealth').hz,1200);step(30.46);assert.equal(lp('lowHealth').hz,null);
  // Stingers use the engine's keyed duck, held for their length; no per-track ducking.
  assert.deepEqual(e.ducks.filter(([k])=>k==='stinger').at(-1).slice(0,2),['stinger',true],'the defeat stinger ducked');
  const mark=e.ducks.length;
  e.t=31;d.event('run.start',{mode:'story',levelId:1,phase:1,retry:true});
  assert.deepEqual(e.ducks.slice(mark).map(x=>x.join(':')),['stinger:false'],'a new run releases it; the retry duck waits for its time');
  step(31.02);const on=e.ducks.at(-1);
  assert.deepEqual(on.slice(0,2),['stinger',true],'stinger duck on 50 ms before the stinger (at 31.05)');
  near(31.02+.05+on[2].hold,31.65,'held for exactly the stinger (the engine releases it)');
  const n=e.ducks.length;step(32);assert.equal(e.ducks.length,n,'no extra duck calls');
  assert.ok(!e.plays.some(v=>v.fades.some(f=>f.db===-8)),'no per-track stinger duck');
});

check('§9 low health: hysteresis on a health fraction (enter < 25 %, leave > 30 %); heartbeat at -8 dB in all',()=>{
  const infos={...INFOS,sfx_player_lowhealth_heartbeat:{...INFOS.sfx_player_lowhealth_heartbeat,gainDb:-4}};
  const e=fakeEngine({infos}),d=M.create(e,{synth:fakeSynth()});
  e.t=10;d.event('run.start',{mode:'story',levelId:1,phase:1});e.t=11.8;d.update(11.8);
  const low=()=>d.modifiers.includes('low_health');
  d.event('lowhealth',{fraction:.4});assert.ok(!low());
  d.event('lowhealth',{fraction:.25});assert.ok(!low(),'25 % is not below 25 %');
  d.event('lowhealth',{fraction:.2});assert.ok(low(),'enters below 25 %');
  near(e.last('sfx_player_lowhealth_heartbeat').opts.gainDb,-4,'manifest -4 + -4 = -8 dB');
  d.event('lowhealth',{fraction:.28});assert.ok(low(),'stays on up to 30 %');
  d.event('lowhealth',{fraction:.3});assert.ok(low());
  d.event('lowhealth',{fraction:.31});assert.ok(!low(),'leaves above 30 %');
  d.event('lowhealth',{fraction:.27});assert.ok(!low(),'and needs < 25 % to come back');
  d.event('lowhealth',{fraction:.1});assert.ok(low());
  d.event('lowhealth',{on:false,fraction:.1});assert.ok(!low(),'on:false always leaves');
  const m=make();marinaAt(m);m.e.t=15;m.d.event('lowhealth',{on:true});near(m.e.last('sfx_player_lowhealth_heartbeat').opts.gainDb,-8,'no manifest gain: -8 dB');
  const i8={...INFOS,sfx_player_lowhealth_heartbeat:{...INFOS.sfx_player_lowhealth_heartbeat,gainDb:-8}};
  const e8=fakeEngine({infos:i8}),d8=M.create(e8,{synth:fakeSynth()});e8.t=10;d8.event('run.start',{mode:'story',levelId:1,phase:1});e8.t=11.8;d8.update(11.8);
  d8.event('lowhealth',{on:true});near(e8.last('sfx_player_lowhealth_heartbeat').opts.gainDb,0,'manifest -8 dB (shipped pack): played at 0 dB relative, never -16');
});

check('§9 debug: every state change goes to ArcadeSound.log(from, to, reason)',()=>{
  const e=fakeEngine();e.logs=[];e.log=(from,to,reason)=>e.logs.push([from,to,reason]);
  const d=M.create(e,{synth:fakeSynth()});
  e.t=1;d.event('menu');e.t=2;d.event('run.start',{mode:'story',levelId:1,phase:1});e.t=4;d.update(4);
  e.t=5;d.event('phase.shift.start');e.t=10;d.event('phase.two.start');e.t=20;d.event('boss.defeat');
  const states=d.history.filter(h=>h.kind==='state').map(h=>h.name);
  assert.equal(e.logs.length,states.length,'one log per transition');
  assert.deepEqual(e.logs.map(l=>l[1]),[...states]);
  assert.deepEqual(e.logs.slice(1).map(l=>[l[0],l[1],l[2]]),[['menu','boss_intro','run.start'],['boss_intro','boss_p1','intro downbeat'],['boss_p1','phase_shift','phase.shift.start'],['phase_shift','boss_p2','phase.two.start'],['boss_p2','victory','boss.defeat']]);
  assert.doesNotThrow(()=>{const x=M.create({...fakeEngine(),log(){throw Error('x');}});x.event('menu');});
});

check('ticking: irregular frames and a long gap (no suspend) catch up in order without bursts',()=>{
  const h=make();
  h.e.t=10;h.d.event('run.start',{mode:'story',levelId:1,phase:1});
  // Jittery frames: 1 ms to 120 ms apart.
  let t=10;for(const dt of [.001,.12,.004,.033,.016,.09,.0005])h.step(t+=dt);
  assert.equal(h.d.state,'boss_intro');
  // A 5-minute gap in one update (rAF stopped, clock kept running).
  h.step(310);assert.equal(h.d.state,'boss_p1','the intro timer fired late, once');
  assert.ok(h.e.count('amb_os_gulls')<=1,'at most one emitter shot for the whole gap');
  assert.equal(h.synth.starts.length,0,'no synth: the theme was there');
  h.e.t=320;h.d.event('boss.defeat');h.d.event('record');h.d.event('screen',{mode:'clear'});
  h.step(900);assert.equal(h.d.state,'results','victory → results after a gap');
  const rec=h.e.last('sting_new_record'),menu=h.e.last('mus_menu_cabinet');
  assert.ok(rec&&rec.at>=900,'record plays now, not in the past');assert.ok(menu.at>=rec.at,'menu after it');
});

check('director-owned hits: the intro impact peaks on the downbeat; the phase hit peaks on the transform clock',()=>{
  // Intro: Story (1.7 s sting), Trials (0.8 s cut), and no sting at all.
  const h=make();h.e.t=10;h.d.event('run.start',{mode:'story',levelId:1,phase:1});
  const imp=h.e.last('sfx_boss_intro_impact');near(imp.at+.18,11.75,'impact peak on the theme downbeat');assert.ok(!imp.opts.offset);
  const tr=make();tr.e.t=4;tr.d.event('run.start',{mode:'trials',levelId:3,phase:1});near(tr.e.last('sfx_boss_intro_impact').at+.18,4.85,'Trials downbeat');
  const ns=make({decoded:Object.keys(INFOS).filter(id=>id!=='sting_boss_intro')});ns.e.t=1;ns.d.event('run.start',{mode:'story',levelId:1,phase:1});
  const ni=ns.e.last('sfx_boss_intro_impact');near(ni.at,1.02,'no sting: at once');near(ni.at-ni.opts.offset+.18,1.08,'peak just after the theme starts');
  const r=make();r.e.t=1;r.d.event('run.start',{mode:'story',levelId:1,phase:2});assert.equal(r.e.count('sfx_boss_intro_impact'),0,'no impact on a retry entry');
  // Phase hit on the clock, re-timed, held on pause.
  h.step(11.8);h.e.t=20;h.d.event('phase.shift.start');h.d.event('phase.shift.progress',{remaining:5,running:true});
  h.step(24.7);assert.equal(h.e.count('sfx_phase_hit'),0,'not started early (its impact duck comes with the call)');
  h.e.t=21;h.d.event('phase.shift.progress',{remaining:4.5,running:true}); // the clock moved by 0.5 s
  h.e.t=22;h.d.event('phase.shift.progress',{remaining:3.5,running:false});
  h.step(25.4);assert.equal(h.e.count('sfx_phase_hit'),0,'held while paused');
  h.e.t=24;h.d.event('phase.shift.progress',{remaining:3.5,running:true});
  h.step(27.25);assert.equal(h.e.count('sfx_phase_hit'),0);
  h.step(27.27);const hit=h.e.last('sfx_phase_hit');assert.ok(hit,'hit scheduled');near(hit.at+.14,27.5,'peaks when the phase changes');
  h.e.t=27.5;h.d.event('phase.two.start');assert.equal(hit.stops.length,0,'rings out');assert.equal(h.e.count('sfx_phase_hit'),1,'once');
  // Early phase change: the hit lands at once. Interrupted: it never plays, or is cut before its peak.
  const q=marinaAt(make());q.e.t=20;q.d.event('phase.shift.start');q.d.event('phase.shift.progress',{remaining:5,running:true});
  q.e.t=22;q.d.event('phase.two.start');const qh=q.e.last('sfx_phase_hit');near(qh.at-qh.opts.offset+.14,22.05,'early phase two: peak now');
  const x=marinaAt(make());x.e.t=20;x.d.event('phase.shift.start');x.d.event('phase.shift.progress',{remaining:1,running:true});
  x.step(20.8);const xh=x.e.last('sfx_phase_hit');assert.ok(xh&&xh.at>20.8,'on its way');
  x.e.t=20.82;x.d.event('screen',{mode:'lost'});assert.ok(xh.stops.length,'death before the peak cuts it');
  const y=marinaAt(make());y.e.t=20;y.d.event('phase.shift.start');y.d.event('phase.shift.progress',{remaining:4,running:true});
  y.e.t=21;y.d.event('run.start',{mode:'story',levelId:1,phase:1,retry:true});y.step(30);assert.equal(y.e.count('sfx_phase_hit'),0,'retry: never plays');
});

console.log(JSON.stringify({status:'passed',kind:'audio-director',cases:cases.length,checks:cases}));
