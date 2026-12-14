/* Sproto Arcade music director (ArcadeSound.director; the factory is window.ArcadeMusicDirector).
 * Browser only and presentation only. A state machine that turns director events from the hook
 * files and the story-audio.js facade into music, stingers, ambience beds and mix processing.
 * Design: docs/audio/SOUND_ARCHITECTURE.md §6 and §7. Audio is never authoritative: nothing here
 * feeds back into gameplay, and every public entry swallows its own errors.
 *
 * Base states: silent, menu, boss_intro, boss_p1, chase, climb, phase_shift, boss_p2, siege,
 * victory, results, defeat, retry, campaign_end. Modifiers: paused, low_health, barrage, final_section.
 * Events: menu, stop, run.start {mode, levelId, phase, retry}, screen {mode, label}, banner,
 * pause {on}, lowhealth {on}, barrage {on}, boss.section {section}, phase.shift.start,
 * phase.shift.progress {remaining, total, running}, phase.two.start, boss.defeat {slug, deathHitAt},
 * record, unlock, ambience.crossfade. Plus hint('retry').
 *
 * Timing:
 * - Time comes only from engine.now() (the audio clock), and update(now) is driven by the engine (a
 *   25 ms interval plus animation frames), so a fake clock tests it all. A hidden tab suspends the
 *   context, which freezes the clock and with it every director timer.
 * - Every change is scheduled at least 50 ms ahead. Loop transitions (AUDIO_SPEC §9) land on the next
 *   bar of the playing loop at least 0.1 s ahead (the next beat if that bar is more than 2.5 s away).
 *   The grid is anchored to the voice's real start time, with the bar length taken from the loop's
 *   real decoded length (length/bars) when that is within 2% of its bpm. Boss P1 -> P2 carries the
 *   play position (modulo the P2 loop) into a 0.4 s equal-power crossfade; a loop with no tempo
 *   metadata gets a 1.5 s equal-power crossfade instead.
 * - Mix processing goes through the engine's keyed controls when it has them: lowpass(key, hz) (the
 *   lowest active wins, so low health, the phase-shift sweep and the pause duck combine) and the
 *   'stinger' / 'finalBlow' / 'pause' ducks (the deepest wins). With an older engine the director
 *   computes the same lowest-wins filter itself and ducks each track for a stinger.
 * - Every state change is reported to ArcadeSound.log(from, to, reason) when the engine has it
 *   (?audiolog=1 keeps them in window.__audioLog).
 * - A missing buffer never waits: a run theme falls back to the legacy synth sequencer after 2.5 s
 *   (story-audio.js registers it with setSynth); a phase-2 theme that is still decoding keeps the
 *   phase-1 loop playing and takes over on its next bar once it arrives; stingers, risers, the
 *   heartbeat and beds are skipped. */
(function(root){
  'use strict';
  const SLUGS={1:'marina',13:'redkev',2:'lastlight',14:'sprotel',3:'mudline',4:'ranch',5:'neon',6:'circuit',7:'moonkeep',8:'crown',9:'hatchery',10:'verse',11:'rooftop',12:'codebreak'};
  /** Shared music and stingers (ids from audio/sound_manifest.json). */
  const ROLES={menu:'mus_menu_cabinet',menuBed:'amb_menu_bar',intro:'sting_boss_intro',introImpact:'sfx_boss_intro_impact',
    riser:'sfx_phase_riser',phaseHit:'sfx_phase_hit',
    retry:'sting_retry',victory:'sting_victory',defeat:'sting_defeat',record:'sting_new_record',unlock:'sting_unlock',
    campaignEnd:'sting_campaign_end',heartbeat:'sfx_player_lowhealth_heartbeat'};
  /** Ambience beds per encounter: [P1, P2] (§6.7, ids from the sound map). */
  const BEDS={marina:['amb_ocean_dawn','amb_ocean_storm'],redkev:['amb_gallery_hall','amb_gallery_rotunda'],
    lastlight:['amb_beachbar_night','amb_prism_vault'],sprotel:['amb_bar_closing','amb_prism_vault_party'],
    mudline:['amb_trench_rain','amb_floodgate'],ranch:['amb_ranch_dusk','amb_barn_night'],
    neon:['amb_neon_street','amb_transit_tunnel'],circuit:['amb_maglev_concourse','amb_control_bunker'],
    moonkeep:['amb_castle_wind','amb_forge'],crown:['amb_throne_relay','amb_crown_sanctuary'],
    hatchery:['amb_hatchery_nursery','amb_catalog_lab'],verse:['amb_space_route','amb_dimensional_sea'],
    rooftop:['amb_rooftop_wind','amb_rooftop_wind'],codebreak:['amb_code_shaft','amb_code_cathedral']};
  /** Random ambience emitters: [id, phase (0 both), min s, max s]. Tick-synced emitters (Neon train,
   * Ranch wheel) come from the hook files instead. */
  const EMITTERS={
    marina:[['amb_os_gulls',1,6,18],['amb_os_foghorn',1,14,25],['amb_os_thunder',2,12,25]],
    redkev:[['amb_os_gallery_clock',1,8,16]],lastlight:[['amb_os_chandelier',2,6,12]],
    sprotel:[['amb_os_last_call_bell',1,12,25]],mudline:[['amb_os_pipe_burst',1,8,18]],
    ranch:[['amb_os_rooster',1,12,25],['amb_os_owl',2,10,22]],neon:[['amb_os_siren',1,12,25]],
    circuit:[['amb_os_maglev_pass',1,12,25],['amb_os_klaxon',2,10,20]],
    moonkeep:[['amb_os_dragon_roar',0,14,25],['amb_os_anvil',2,6,14]],crown:[['amb_os_reel_bells',1,8,16]],
    hatchery:[['amb_os_pod_squelch',1,6,14],['amb_os_monitor_beep',2,6,12]],
    verse:[['amb_os_radio_static',1,8,18],['amb_os_portal_swell',2,10,20]],
    rooftop:[['amb_os_helicopter',0,14,25]],codebreak:[['amb_os_drive_chatter',1,8,16]]};
  /** Theme ids and the states they belong to, per level id (§6.1, §6.6). */
  function themes(levelId,mode){
    const slug=SLUGS[levelId]||'marina';
    if(+levelId===11)return {ids:['mus_chase_rooftop','mus_chase_rooftop'],states:['chase',mode==='trials'?'boss_p2':'chase'],sameLoop:true};
    if(+levelId===12)return {ids:['mus_climb_codebreak','mus_boss_codebreak_siege'],states:['climb','siege']};
    return {ids:[`mus_boss_${slug}_p1`,`mus_boss_${slug}_p2`],states:['boss_p1','boss_p2']};
  }
  const TRACK_IDS=[...new Set([...Object.values(ROLES),...Object.keys(SLUGS).flatMap(id=>themes(+id,'trials').ids),
    ...Object.values(BEDS).flat(),...Object.values(EMITTERS).flat().map(e=>e[0])])].sort();
  const RUN_STATES=new Set(['boss_intro','boss_p1','chase','climb','phase_shift','boss_p2','siege','retry']);
  const PLAY_STATES=new Set(['boss_p1','boss_p2','chase','climb','siege']);
  /** Scheduling lead; transition lead and the longest wait for a bar (then the next beat), AUDIO_SPEC §9;
   * synth fallback wait. */
  const LEAD=.05,QLEAD=.1,MAX_BAR_WAIT=2.5,SYNTH_WAIT=2.5;
  /** Equal-power crossfades (§9): with no tempo metadata; boss P1 -> P2 on the bar; curve segments. */
  const XFADE=1.5,P2_XFADE=.4,EP_STEPS=8;
  /** Stinger duck (§9), used only when the engine has no 'stinger' duck: depth, attack, release. */
  const STING_DB=-8,STING_ATTACK=.05,STING_RELEASE=.5;
  /** Boss intro (spec §5): the outgoing music dips to this level under the sting, gone by the downbeat. */
  const INTRO_DIP_DB=-18,INTRO_OUT=.3;
  /** Final blow (§6.5, §9): the engine's finalBlow duck is 10 ms attack + 220 ms hold of near-silence;
   * the death hit and the victory stinger land after it. Default death-SFX hit point. */
  const FINAL_SILENCE=.23,DEATH_HIT=.35;
  /** Defeat tape stop length (§6.2). */
  const TAPE=.45;
  /** Low health (§9): enter below 25 %, exit above 30 %; 1.2 kHz low-pass; heartbeat loop at -8 dB. */
  const LOW_ENTER=.25,LOW_EXIT=.3,LOW_CUTOFF=1200,LOW_ATTACK=.3,LOW_RELEASE=.6,HEART_DB=-8;
  /** Other filter keys: pause (the engine's pause duck owns it when it has lowpass), phase-shift sweep. */
  const PAUSE_CUTOFF=900,SHIFT_CUTOFF=500,OPEN_HZ=20000;
  const FILTER_KEYS=['lowHealth','phaseShift'];

  function create(engine,options){
    const E=engine&&(typeof engine==='object'||typeof engine==='function')?engine:{};
    const O=options&&typeof options==='object'?options:{};
    const warned=new Set();
    function warn(e,where){const k=where+':'+(e&&e.message);if(warned.has(k))return;warned.add(k);try{root.console?.warn?.('[ArcadeSound.director] '+where,e);}catch{/* no console */}}
    // Engine access. Fixed-arity helpers (no rest arguments): has() and now() run in update().
    function now(){if(typeof E.now!=='function')return 0;try{const t=E.now();return Number.isFinite(t)?t:0;}catch(e){warn(e,'now');return 0;}}
    function info(id){if(!id||typeof E.info!=='function')return null;try{return E.info(id)||null;}catch(e){warn(e,'info');return null;}}
    function has(id){if(!id||typeof E.has!=='function')return false;try{return Boolean(E.has(id));}catch(e){warn(e,'has');return false;}}
    function play(id,opts){if(!has(id)||typeof E.play!=='function')return null;try{return E.play(id,opts)||null;}catch(e){warn(e,'play');return null;}}
    function automate(target,value,opts){if(typeof E.automate!=='function')return;try{E.automate(target,value,opts);}catch(e){warn(e,'automate');}}
    function engineDuck(kind,on,opts){if(typeof E.duck!=='function')return;try{if(opts)E.duck(kind,on,opts);else E.duck(kind,on);}catch(e){warn(e,'duck');}}
    function hasContext(){if(typeof E.context!=='function')return false;try{return Boolean(E.context());}catch(e){warn(e,'context');return false;}}
    /** Where a one-shot's peak is (manifest hitAt), 0 when it has none. */
    function peakOf(id){const h=info(id)?.hitAt;return Number.isFinite(h)&&h>=0?h:0;}
    /** Plays a director-owned hit so its peak lands on `target` (part-way in when that is too close). */
    function playOnPeak(id,target){
      if(!has(id)){decode(id);return null;}
      const h=peakOf(id),t=now(),start=Math.max(t+.02,target-h),offset=start-(target-h);
      if(offset>=durationOf(id,Infinity))return null;
      const v=play(id,offset>0?{at:start,offset,priority:100,gainJitter:false,pitchJitter:0}:{at:start,priority:100,gainJitter:false,pitchJitter:0});
      if(v)log('hit',id+'@'+target.toFixed(3));
      return v;
    }
    function engineLog(from,to,reason){if(typeof E.log!=='function')return;try{E.log(from,to,reason);}catch(e){warn(e,'log');}}
    function engineLowpass(key,hz,ramp){try{E.lowpass(key,hz,{ramp});}catch(e){warn(e,'lowpass');}}
    const keyedFilter=()=>typeof E.lowpass==='function';
    /** Whether the engine declares a duck kind (ArcadeSound.config.ducks, or a duckKinds list). */
    function engineHasDuck(kind){
      try{
        const k=E.config?.ducks??E.duckKinds??E.ducks;
        if(Array.isArray(k))return k.includes(kind);
        if(k&&typeof k==='object')return Object.prototype.hasOwnProperty.call(k,kind);
      }catch(e){warn(e,'duckKinds');}
      return false;
    }
    function resolve(event){if(typeof E.resolve!=='function')return [];try{const r=E.resolve(event);return Array.isArray(r)?r:[];}catch(e){warn(e,'resolve');return [];}}
    const decode=ids=>{const list=[].concat(ids).filter(Boolean);if(list.length)try{E.packs?.decode?.(list)?.catch?.(()=>{});}catch(e){warn(e,'decode');}};
    // Voice access: a voice from an older or partial engine may lack a method; never throw for it.
    const live=v=>Boolean(v&&!v.ended&&!v.stopping);
    function vStop(v,fade,when){if(!v||typeof v.stop!=='function')return;try{v.stop(fade,when);}catch(e){warn(e,'stop');}}
    function vDb(v,db,when,dur){if(!v||typeof v.fadeDb!=='function')return;try{v.fadeDb(db,when,dur);}catch(e){warn(e,'fadeDb');}}
    function vRate(v,rate,when,dur){if(!v||typeof v.setRate!=='function')return;try{v.setRate(rate,when,dur);}catch(e){warn(e,'setRate');}}
    let seed=0x2545f491;
    const random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;};
    const durationOf=(id,fallback)=>{const d=info(id)?.duration;return Number.isFinite(d)&&d>0?d:fallback;};
    /** A loop's real length from the index: its loop points, else its duration. */
    function loopLength(id){const i=info(id);if(!i)return 0;const s=i.loopStart||0;return i.loopEnd>s?i.loopEnd-s:i.duration>0?i.duration:0;}
    // The bar grid. A loop repeats at its real length, so the bar is that length / bars whenever it is
    // within 2% of the nominal bpm bar (a loop a few ms off its tempo would otherwise drift against the
    // grid every repeat). The real length is the playing voice's loop region when known (it follows the
    // decoded format), else the index's loop points, else its duration. No bpm: no grid.
    function gridOf(id,voice){
      const i=info(id);if(!i||!(i.bpm>0))return null;
      const per=i.beatsPerBar>0?i.beatsPerBar:4,nominal=60/i.bpm*per,bars=i.bars>0?i.bars:0;
      let bar=nominal;
      if(bars){
        const fits=len=>len>0&&Math.abs(len/bars-nominal)<nominal*.02;
        const own=voice&&voice.loopEnd>voice.loopStart?voice.loopEnd-voice.loopStart:0;
        const points=i.loopEnd>(i.loopStart||0)?i.loopEnd-(i.loopStart||0):0;
        const len=fits(own)?own:fits(points)?points:fits(i.duration)?i.duration:0;
        if(len)bar=len/bars;
      }
      return {beat:bar/per,bar};
    }

    const S={
      state:'silent',pendingMenu:true,run:null,form:1,playingLevel:null,
      mods:{paused:false,low_health:false,barrage:false,final_section:false},
      shift:null,introImpact:null,introSting:null,tracks:[],menuTrack:null,theme:null,beds:[],bedWant:null,heartbeat:null,hbWant:false,
      synth:null,synthTok:0,adapter:O.synth||null,timers:[],hints:{},flags:{record:false,unlock:false},
      victoryEnd:0,filterAt:0,chainEnd:0,stingUntil:0,bedsP2:false,emitNext:{},applied:{},lp:{},history:[],lastEvent:null
    };
    function log(kind,name){
      S.history.push({t:Math.round(now()*1000)/1000,kind,name});
      if(S.history.length>300)S.history.splice(0,S.history.length-300);
      try{if(E.debug?.enabled){E.debug.log.push({t:Math.round(now()*1000)/1000,kind,name});if(E.debug.log.length>400)E.debug.log.splice(0,E.debug.log.length-400);}}catch{/* no debug */}
    }
    function setState(next,reason){
      if(S.state===next)return;
      const from=S.state;S.state=next;log('state',next);
      engineLog(from,next,reason||S.lastEvent||'');
      applyProcessing();
    }
    const isRun=()=>RUN_STATES.has(S.state);

    // ---- Timers on the audio clock (run by update()). Tags: run, results, synth, stingOn, stingOff, filter.
    function at(t,fn,tag='run'){S.timers.push({t,fn,tag});}
    function cancel(tag){S.timers=S.timers.filter(x=>x.tag!==tag);}

    // ---- Loops. tr.base is the dB the voice started at (baked into its level); tr.db is the level the
    // director wants now; a stinger ducks on top of tr.db while one sounds.
    function startLoop(role,id,when,opts={}){
      const g=gridOf(id,null);
      const tr={role,id,startAt:when,t0:when,voice:null,waiting:true,useSynth:false,handoff:null,offset:opts.offset||0,
        fadeIn:opts.fadeIn||0,base:opts.gainDb||0,db:opts.gainDb||0,bar:g?.bar??null,beat:g?.beat??null};
      if(has(id))begin(tr,when,tr.fadeIn);
      else decode(id);
      S.tracks.push(tr);
      return tr;
    }
    function begin(tr,when,fadeIn){
      const offset=tr.offset>0?tr.offset:0;
      const v=play(tr.id,offset?{at:when,loop:true,bus:info(tr.id)?.bus||'music',fadeIn,gainDb:tr.base,offset}:{at:when,loop:true,bus:info(tr.id)?.bus||'music',fadeIn,gainDb:tr.base});
      if(!v)return false;
      // The grid is anchored where the voice really starts (the engine clamps a start in the past),
      // less the offset it starts at: t0 is always the loop's bar 0.
      tr.voice=v;tr.t0=(Number.isFinite(v.startAt)?v.startAt:when)-offset;tr.waiting=false;
      const g=gridOf(tr.id,v);if(g){tr.bar=g.bar;tr.beat=g.beat;}
      if(tr.db!==tr.base||(S.stingUntil>when&&!engineHasDuck('stinger')))levelTrack(tr,when,.05);
      log('play',tr.id);
      return true;
    }
    function levelTrack(tr,when,dur){
      if(!tr?.voice)return;
      vDb(tr.voice,tr.db-tr.base+(S.stingUntil>when&&!engineHasDuck('stinger')?STING_DB:0),when,dur);
    }
    function setTrackDb(tr,db,when,dur){if(!tr)return;tr.db=db;levelTrack(tr,when,dur);}
    function dropTrack(tr){const i=S.tracks.indexOf(tr);if(i>=0)S.tracks.splice(i,1);if(S.theme===tr)S.theme=null;if(S.menuTrack===tr)S.menuTrack=null;}
    function fadeOut(tr,when,dur){
      if(!tr)return;
      dropTrack(tr);
      vStop(tr.voice,dur,when);
      if(tr.useSynth&&!S.tracks.some(x=>x.useSynth))stopSynth(dur,when);
    }
    function fadeAll(when,dur,keep){for(const tr of [...S.tracks])if(tr!==keep)fadeOut(tr,when,dur);}
    /** The transition point after now (t) on tr's grid (the synth's when it stands in): the next bar at
     * least 0.1 s ahead, or the next beat when that bar is more than 2.5 s away (§9). null when there is
     * no grid (no tempo metadata, or the loop has not started). */
    function quantum(tr,t){
      let t0,bar,beat;
      if(tr?.useSynth&&S.synth){const g=synthGrid();if(!g)return null;t0=g.t0;bar=g.bar;beat=g.bar/4;}
      else{if(!tr||tr.waiting||!(tr.bar>0))return null;t0=tr.t0;bar=tr.bar;beat=tr.beat>0?tr.beat:tr.bar/4;}
      const from=t+QLEAD;
      let T=t0+Math.max(0,Math.ceil((from-t0)/bar-1e-6))*bar,unit='bar';
      if(T-t>MAX_BAR_WAIT){T=t0+Math.max(0,Math.ceil((from-t0)/beat-1e-6))*beat;unit='beat';}
      return {T,bar,beat,unit};
    }
    /** Where P2 starts so the music carries on: P1's play position at T (in bars when both loops have a
     * grid, else in seconds), modulo the P2 loop (§9). */
    function carryOffset(from,toId,T){
      if(!from||from.waiting||from.useSynth||!(T>from.t0))return 0;
      const fi=info(from.id),ti=info(toId),g=gridOf(toId,null);
      if(from.bar>0&&fi?.bars>0&&g&&ti?.bars>0){
        let pos=(T-from.t0)/from.bar;const r=Math.round(pos);if(Math.abs(pos-r)<1e-6)pos=r;
        pos%=fi.bars;pos%=ti.bars;
        return pos*g.bar;
      }
      const a=loopLength(from.id),b=loopLength(toId);
      if(!(b>0))return 0;
      const p=a>0?(T-from.t0)%a:T-from.t0;
      return p%b;
    }
    /** An equal-power crossfade from T over dur: the incoming voice (begun at T with a fade-in) rises on
     * a sine, the outgoing one falls on a cosine and stops at T+dur. Piecewise-linear gain segments. */
    const epDb=g=>g>1e-4?20*Math.log10(g):-80;
    function curve(v,offsetDb,T,dur,rising){
      for(let k=1;k<=EP_STEPS;k++){
        const x=k/EP_STEPS,g=rising?Math.sin(x*Math.PI/2):Math.cos(x*Math.PI/2);
        vDb(v,offsetDb+epDb(g),T+(k-1)*dur/EP_STEPS,dur/EP_STEPS);
      }
    }
    function crossfade(from,to,T,dur){
      if(to?.voice)curve(to.voice,to.db-to.base,T,dur,true);
      if(!from)return;
      dropTrack(from);
      if(from.useSynth){if(!S.tracks.some(x=>x.useSynth))stopSynth(dur,T);return;}
      curve(from.voice,from.db-from.base,T,dur,false);
      vStop(from.voice,.02,T+dur);
    }

    // ---- Legacy synth sequencer (story-audio.js), the fallback for a run theme with no buffer.
    function synthGrid(){
      try{const g=S.adapter?.grid?.();if(g&&g.bar>0&&Number.isFinite(g.t0))return g;}catch(e){warn(e,'synth grid');}
      return S.synth;
    }
    function startSynth(){
      if(!S.adapter||!S.run||typeof S.adapter.start!=='function')return false;
      try{
        automate('music.synth',1,{at:now(),ramp:0});
        const g=S.adapter.start(S.run.levelId,S.form)||{};
        S.synth={t0:Number.isFinite(g.t0)?g.t0:now(),bar:g.bar>0?g.bar:2,form:S.form};
        S.synthTok++;log('synth','start:'+S.run.levelId);
        return true;
      }catch(e){warn(e,'synth start');return false;}
    }
    function stopSynth(dur=.3,when=now()){
      if(!S.synth)return;
      S.synth=null;
      const tok=++S.synthTok;
      automate('music.synth',0,{at:when,ramp:dur});
      at(when+dur+.05,()=>{
        if(S.synthTok!==tok||S.synth)return;
        try{S.adapter?.stop?.();}catch(e){warn(e,'synth stop');}
        automate('music.synth',1,{at:now()+.25,ramp:0});
        log('synth','stop');
      },'synth');
    }

    // ---- Ambience beds and emitters.
    function bedFor(phase){const pair=BEDS[S.run?.slug];return pair?pair[phase===2?1:0]:null;}
    function switchBeds(id,fade){
      const keep=S.beds.find(b=>b.id===id);
      for(const b of [...S.beds])if(b!==keep){vStop(b.voice,fade,now());S.beds.splice(S.beds.indexOf(b),1);}
      S.bedWant=null;
      if(!id||keep)return;
      const v=play(id,{loop:true,at:now()+LEAD,fadeIn:fade});
      if(v)S.beds.push({id,voice:v});
      else{S.bedWant={id,fade};decode(id);}
    }
    function stopBeds(fade){for(const b of S.beds)vStop(b.voice,fade,now());S.beds=[];S.bedWant=null;}
    function emitters(t){
      if(!S.run||!PLAY_STATES.has(S.state)||S.mods.paused)return;
      const list=EMITTERS[S.run.slug];
      if(!list)return;
      for(let i=0;i<list.length;i++){
        const e=list[i],id=e[0],phase=e[1],min=e[2],max=e[3];
        if(phase&&phase!==S.run.phase)continue;
        if(!(id in S.emitNext)){S.emitNext[id]=t+min+random()*(max-min);continue;}
        if(t<S.emitNext[id])continue;
        S.emitNext[id]=t+min+random()*(max-min);
        if(has(id))play(id,{pan:(random()*2-1)*.5});else decode(id);
      }
    }

    // ---- Mix processing: pause, low health, phase-shift sweep, barrage, final section, defeat.
    // Low health is active only in a run that is not paused: pause takes the filter lower anyway and
    // the heartbeat (on the sfx bus, which the pause duck does not reach) stops until play resumes.
    const lowActive=()=>S.mods.low_health&&isRun()&&!S.mods.paused;
    function applyProcessing(ramp,heartbeatFade){
      const run=isRun(),pause=S.mods.paused&&run,shift=Boolean(S.shift)&&S.state==='phase_shift';
      if(S.applied.pause!==pause){
        S.applied.pause=pause;engineDuck('pause',pause);
        if(pause&&S.shift?.riser){vStop(S.shift.riser,.02);S.shift.riser=null;log('riser','pause');}
        if(pause)holdHit();
        if(!pause)S.emitNext={}; // emitters wait a fresh interval after a pause, never fire at once
      }
      applyFilter(ramp,pause,shift);
      const shelf=S.mods.barrage&&run&&!S.mods.final_section?-3:0;
      if(S.applied.shelf!==shelf){S.applied.shelf=shelf;automate('music.shelf',shelf,{at:now(),ramp:.2});}
      const level=(S.mods.barrage&&run?-2:0)+(S.mods.final_section&&run?1.5:0);
      if(S.applied.level!==level){S.applied.level=level;automate('music.level',level,{at:now(),ramp:.3});}
      // Pause attenuation is the engine's pause duck alone (music -8, ambience -10, 900 Hz): nothing here.
      const amb=S.state==='defeat'?-8:0;
      if(S.applied.amb!==amb){S.applied.amb=amb;automate('amb.level',amb,{at:now(),ramp:.3});}
      syncHeartbeat(heartbeatFade??(pause?.25:LOW_RELEASE));
    }
    /** The music low-pass is keyed (§9): lowHealth 1200 Hz, phaseShift 500 Hz (swept over 0.8 x the
     * transform), pause 900 Hz; the lowest active wins. With engine.lowpass the director sends its own
     * keys (the engine's pause duck brings 900 Hz); without it the director automates music.filter to
     * the lowest itself. A change dated in the future (S.filterAt: the P2 bar, the end of a tape stop)
     * is sent then. */
    function applyFilter(ramp,pause,shift){
      const when=Math.max(now(),S.filterAt||0);
      const low=lowActive()?LOW_CUTOFF:null,sweep=shift?SHIFT_CUTOFF:null;
      if(keyedFilter()){
        for(let i=0;i<FILTER_KEYS.length;i++){
          const key=FILTER_KEYS[i],hz=key==='lowHealth'?low:sweep;
          if(S.lp[key]===hz)continue;
          S.lp[key]=hz;
          const r=key==='phaseShift'&&hz!==null?S.shift.sweep:ramp??(hz===null?LOW_RELEASE:LOW_ATTACK);
          if(when>now()+.005)at(when,()=>{if(S.lp[key]===hz)engineLowpass(key,hz,r);},'filter');
          else engineLowpass(key,hz,r);
        }
        return;
      }
      let cutoff=OPEN_HZ,r=ramp??.3;
      if(pause){cutoff=PAUSE_CUTOFF;r=ramp??.08;}
      if(low!==null&&!shift&&cutoff>low)cutoff=low;
      if(shift){cutoff=Math.min(cutoff,sweep);r=S.shift.sweep??r;}
      if(S.applied.cutoff!==cutoff){S.applied.cutoff=cutoff;automate('music.filter',cutoff,{at:when,ramp:r});}
    }
    /** Forget what was sent so the next applyProcessing() sends the filter again (a new sweep time). */
    function refreshFilter(){S.applied.cutoff=null;S.lp={};}
    /** The heartbeat loop (director-owned, sfx bus, -8 dB) follows lowActive(); a missing buffer is decoded
     * once and picked up by update() when it arrives. */
    function syncHeartbeat(fade){
      const want=lowActive();
      if(want){
        if(!S.hbWant&&!has(ROLES.heartbeat))decode(ROLES.heartbeat);
        S.hbWant=true;
        if(live(S.heartbeat))return;
        // -8 dB in all: the manifest's own gainDb is added by the engine, so take it back out here.
        const own=Number(info(ROLES.heartbeat)?.gainDb)||0;
        S.heartbeat=play(ROLES.heartbeat,{loop:true,fadeIn:LOW_ATTACK,bus:'sfx',gainDb:HEART_DB-own});
        if(S.heartbeat)log('heartbeat','on');
      }else{
        S.hbWant=false;
        if(S.heartbeat){vStop(S.heartbeat,fade,now());S.heartbeat=null;log('heartbeat','off');}
      }
    }
    function clearMods(heartbeatFade=LOW_RELEASE){
      S.mods.low_health=false;S.mods.barrage=false;S.mods.final_section=false;
      S.hbWant=false;
      if(S.heartbeat){vStop(S.heartbeat,heartbeatFade,now());S.heartbeat=null;log('heartbeat','off');}
      endShift(false);
    }
    /** Ends the transform. At the hit (keepTail) a riser that reached its hit point rings out; an
     * interrupted transform (death, retry, menu) cuts it. */
    function endShift(keepTail){
      const sh=S.shift;
      if(!sh)return;
      cancel('hit');
      const r=sh.riser;
      if(live(r)){
        const hit=Number.isFinite(sh.origin)?sh.origin+riserHitAt():Infinity;
        if(!(keepTail&&now()>=hit-.15)){vStop(r,.08);log('riser','cut');}
      }
      if(keepTail){
        // The phase changes now: the hit lands now if it was not already on its way.
        if(!sh.hitDone)sh.hit=playOnPeak(ROLES.phaseHit,now()+LEAD);
      }else if(live(sh.hit)&&!(now()>=sh.hitTarget-.05)){vStop(sh.hit,.05);log('hit','cut');}
      S.shift=null;
    }

    // ---- Stingers: on the music bus. The current music is ducked 8 dB for each stinger's length (50 ms
    // attack, 500 ms release, §9): by the engine's keyed 'stinger' duck when it declares one, else here on
    // each live track. Chained stingers extend one duck.
    function sting(id,when){
      if(!has(id)){decode(id);return null;}
      const v=play(id,{at:when,bus:'music'});
      if(!v)return null;
      log('sting',id);
      duckForSting(when,durationOf(id,1));
      return v;
    }
    function duckForSting(when,len){
      const until=when+len,already=S.stingUntil>when;
      S.stingUntil=Math.max(S.stingUntil,until);
      cancel('stingOff');
      if(engineHasDuck('stinger')){
        // The engine holds the duck for the given length and releases it itself; a chained stinger
        // extends it. It ducks the loops only (stingers play beside them).
        at(Math.max(now(),when-STING_ATTACK),()=>{
          const hold=Math.max(0,S.stingUntil-now()-STING_ATTACK);
          if(hold>0)engineDuck('stinger',true,{hold});
        },'stingOn');
        at(S.stingUntil,()=>{S.stingUntil=0;},'stingOff');
        return;
      }
      if(!already)for(const tr of S.tracks)if(live(tr.voice))vDb(tr.voice,tr.db-tr.base+STING_DB,when,STING_ATTACK);
      at(S.stingUntil,()=>{
        S.stingUntil=0;
        for(const tr of S.tracks)if(live(tr.voice))vDb(tr.voice,tr.db-tr.base,now(),STING_RELEASE);
      },'stingOff');
    }
    function clearStingDuck(){
      cancel('stingOn');cancel('stingOff');
      if(S.stingUntil>0&&engineHasDuck('stinger'))engineDuck('stinger',false);
      S.stingUntil=0;
    }

    // ---- States.
    // The boss intro's sting and impact belong to one entrance: a death, retry or menu during it cuts them.
    function stopIntro(fade){
      if(live(S.introSting))vStop(S.introSting,fade);
      if(live(S.introImpact))vStop(S.introImpact,fade);
      S.introSting=null;S.introImpact=null;
    }
    function toMenu(){
      S.run=null;S.playingLevel=null;S.form=1;S.mods.paused=false;S.hints={};S.filterAt=0;
      cancel('run');cancel('results');
      clearMods();
      stopIntro(.1);
      if(!hasContext()){S.pendingMenu=true;setState('silent','no context');return;}
      S.pendingMenu=false;
      // Idempotent: 'menu' arrives from several hooks per return to the title; never restart the theme.
      if(S.state==='menu'&&S.menuTrack)return;
      const t=now();
      const keep=S.menuTrack;
      clearStingDuck();
      fadeAll(t,.6,keep);
      if(S.synth)stopSynth(.6,t);
      stopBeds(.6);
      if(keep)setTrackDb(keep,0,t,1);
      else S.menuTrack=startLoop('menu',ROLES.menu,t+LEAD,{fadeIn:1});
      if(ROLES.menuBed&&has(ROLES.menuBed)){const v=play(ROLES.menuBed,{loop:true,fadeIn:1,gainDb:-10});if(v)S.beds.push({id:ROLES.menuBed,voice:v});}
      setState('menu','menu');
    }
    function runStart(p){
      const levelId=Number(p.levelId)||1,mode=p.mode==='trials'?'trials':'story',phase=Number(p.phase)===2?2:1;
      const t=now();
      // Idempotent: the same start reported again (several hooks, the facade) within 0.5 s changes nothing.
      if(S.run&&S.run.levelId===levelId&&S.run.mode===mode&&S.run.entry===phase&&S.run.askedRetry===Boolean(p.retry)&&isRun()&&t-S.run.startedAt<.5)return;
      const retry=Boolean(p.retry)||Boolean(S.hints.retry);
      S.hints.retry=false;
      const th=themes(levelId,mode),slug=SLUGS[levelId]||'marina';
      S.run={mode,levelId,slug,phase,entry:phase,askedRetry:Boolean(p.retry),startedAt:t,th};
      S.playingLevel=levelId;S.pendingMenu=false;
      S.form=phase===2||(mode==='story'&&(levelId===11||levelId===12))?2:1;
      S.flags={record:false,unlock:false};S.mods.paused=false;S.emitNext={};S.bedsP2=false;S.filterAt=0;
      cancel('run');cancel('results');clearStingDuck();
      clearMods(.3);
      stopIntro(.05);
      try{E.packs?.want?.('encounter:'+slug,1);}catch(e){warn(e,'want');}
      decode([th.ids[phase-1],bedFor(phase)]);
      if(S.synth)stopSynth(.4,t);
      switchBeds(bedFor(phase),1.5);
      const start=t+LEAD;
      if(phase===1&&!retry){
        setState('boss_intro','run.start');
        const i=info(ROLES.intro),hitAt=Number.isFinite(i?.hitAt)?i.hitAt:durationOf(ROLES.intro,1.7);
        const lead=mode==='trials'?Math.min(hitAt,.8):hitAt;
        let themeAt=start;
        if(has(ROLES.intro)&&(S.introSting=play(ROLES.intro,{at:start,offset:hitAt-lead,bus:'music'}))){
          themeAt=start+lead;log('sting',ROLES.intro);
          // Spec §5: the outgoing music dips to -18 dB under the sting and is gone by the downbeat.
          const out=Math.max(start,themeAt-INTRO_OUT);
          for(const tr of [...S.tracks]){
            vDb(tr.voice,Math.min(tr.db,INTRO_DIP_DB)-tr.base,t,LEAD+.03);
            fadeOut(tr,out,Math.max(.05,themeAt-out));
          }
        }else{decode(ROLES.intro);fadeAll(t,.4);}
        // The deep impact (spec §5) peaks on the theme's downbeat.
        S.introImpact=playOnPeak(ROLES.introImpact,Math.max(themeAt,start+.03));
        S.theme=startLoop('p1',th.ids[0],themeAt);
        at(themeAt,()=>{if(S.state==='boss_intro')setState(th.states[0],'intro downbeat');});
        at(t+45,()=>decode([th.ids[1],bedFor(2)]));
      }else{
        fadeAll(t,.4);
        setState('retry',retry?'run.start retry':'run.start phase 2');
        let themeAt=start;
        if(sting(ROLES.retry,start))themeAt=start+durationOf(ROLES.retry,.6);
        S.theme=startLoop(phase===2?'p2':'p1',th.ids[phase-1],themeAt);
        at(themeAt,()=>{if(S.state==='retry')setState(th.states[phase-1],'retry theme');});
        if(phase===1)at(t+45,()=>decode([th.ids[1],bedFor(2)]));
        if(phase===2&&th.sameLoop)S.mods.final_section=true;
      }
      applyProcessing();
    }
    function shiftStart(){
      if(!S.run)return;
      const okFrom=S.state==='boss_p1'||S.state==='climb'||S.state==='boss_intro'||(S.state==='chase'&&S.run.mode==='trials'&&S.run.phase===1);
      if(!okFrom)return;
      const t=now();
      S.shift={startedAt:t,riser:null,origin:null,placed:false,sweep:4,from:S.state,hit:null,hitTarget:NaN,hitDone:false};
      setState('phase_shift','phase.shift.start');
      setTrackDb(S.theme,-6,t,.3);
      decode([S.run.th.ids[1],bedFor(2),ROLES.riser,ROLES.phaseHit]);
    }
    function riserHitAt(){
      const i=info(ROLES.riser);
      if(Number.isFinite(i?.hitAt))return i.hitAt;
      return Number.isFinite(i?.duration)&&i.duration>0?Math.max(0,i.duration-.05):4.95;
    }
    function shiftProgress(p){
      if(S.state!=='phase_shift'&&S.run&&(S.state==='boss_p1'||S.state==='climb'))shiftStart();
      if(S.state!=='phase_shift'||!S.shift)return;
      const remaining=Number(p.remaining),t=now();
      if(!Number.isFinite(remaining))return;
      if(!S.shift.placed){
        S.shift.placed=true;S.shift.sweep=Math.max(.05,.8*Math.max(0,remaining));
        refreshFilter();applyProcessing();
      }
      if(p.running===false||S.mods.paused){
        if(S.shift.riser){vStop(S.shift.riser,.02);S.shift.riser=null;log('riser','pause');}
        holdHit();
        return;
      }
      placeRiser(t,Math.max(0,remaining));
      scheduleHit(t+Math.max(0,remaining));
    }
    /** The phase hit (sfx_phase_hit) peaks where the transform clock says the phase changes, like the
     * riser's own peak. It is started shortly before (the engine's impact duck comes with the call),
     * re-timed when the clock moves by more than 60 ms, held on pause and cut by an interruption. */
    function scheduleHit(target){
      const sh=S.shift;
      if(!sh||sh.hitDone)return;
      if(Math.abs(sh.hitTarget-target)<=.06)return;
      sh.hitTarget=target;
      cancel('hit');
      at(target-peakOf(ROLES.phaseHit)-.1,()=>{
        const x=S.shift;
        if(!x||x.hitDone||S.mods.paused||S.state!=='phase_shift')return;
        x.hitDone=true;x.hit=playOnPeak(ROLES.phaseHit,x.hitTarget);
      },'hit');
    }
    function holdHit(){cancel('hit');if(S.shift&&!S.shift.hitDone)S.shift.hitTarget=NaN;}
    /** The riser's hit lands where the transform clock says the phase changes (§6.3): start it at
     * now+remaining-hitAt, part-way in if that has passed; re-sync when it drifts by more than 60 ms. */
    function placeRiser(t,remaining){
      const id=ROLES.riser;
      if(!has(id)){decode(id);return;}
      const hitAt=riserHitAt(),target=t+remaining;
      const running=live(S.shift.riser);
      if(running){
        if(Math.abs(S.shift.origin+hitAt-target)<=.06)return;
        vStop(S.shift.riser,.02);
      }
      if(remaining<=.02)return;
      const ideal=target-hitAt,start=Math.max(t+(running?.02:LEAD),ideal),offset=start-ideal;
      if(offset>=durationOf(id,Infinity))return;
      const v=play(id,{at:start,offset,fadeIn:running?.02:0,priority:100,gainJitter:false,pitchJitter:0});
      S.shift.riser=v;S.shift.origin=v?start-offset:null;
      if(v)log('riser',(running?'resync:':'start:')+start.toFixed(3)+'+'+offset.toFixed(3));
    }
    function phaseTwo(){
      if(!S.run)return;
      S.form=2;
      const st=S.state;
      const eligible=st==='phase_shift'||st==='boss_p1'||st==='climb'||st==='boss_intro'||(st==='chase'&&S.run.mode==='trials'&&S.run.phase===1);
      if(!eligible)return;
      const t=now(),th=S.run.th;
      S.run.phase=2;S.emitNext={};
      if(th.sameLoop){
        endShift(true);S.mods.final_section=true;
        setTrackDb(S.theme,0,t,.2);
        setState(th.states[1],'phase.two.start');
        return;
      }
      const cur=S.theme,q=quantum(cur,t),T=q?q.T:t+LEAD,p2=th.ids[1];
      endShift(true);
      refreshFilter();S.filterAt=T; // P1's filtered tail runs to the bar; P2 enters bright
      if(cur&&cur.useSynth&&!has(p2)){
        // The synth stands in for both themes: switch its form at its next bar.
        dropTrack(cur);
        try{S.adapter?.phase?.(2);}catch(e){warn(e,'synth phase');}
        const tr=startLoop('p2',p2,T);tr.useSynth=true;S.theme=tr;
      }else if(cur&&!cur.waiting&&!cur.useSynth&&!has(p2)){
        // P2 is still decoding: P1 comes back to full on its bar and keeps playing; update() hands
        // over on P1's next bar once P2 arrives (never a gap, never a late off-grid entry).
        setTrackDb(cur,0,T,.3);
        const tr=startLoop('p2',p2,T);tr.handoff=cur;S.theme=tr;
        log('handoff','wait:'+p2);
      }else if(cur&&!cur.waiting&&!cur.useSynth){
        // On the bar: P2 picks up P1's position, 0.4 s equal-power crossfade. No grid: 1.5 s.
        const dur=q?P2_XFADE:XFADE;
        S.theme=startLoop('p2',p2,T,{fadeIn:dur,offset:carryOffset(cur,p2,T)});
        crossfade(cur,S.theme,T,dur);
      }else{
        // From the synth (P2 now decoded) or from nothing audible.
        if(cur?.useSynth)crossfade(cur,null,T,q?q.beat:XFADE);else if(cur)dropTrack(cur);
        S.theme=startLoop('p2',p2,T,{fadeIn:cur?.useSynth&&!q?XFADE:.05});
      }
      setState(th.states[1],'phase.two.start');
      applyProcessing(.05);S.filterAt=0;
      if(!S.bedsP2)switchBeds(bedFor(2),2);
    }
    /** When the boss death SFX hits: the payload's value, else the decoded death sound's hitAt. */
    function deathHit(value){
      if(Number.isFinite(value)&&value>=0&&value<=1.5)return value;
      const slug=S.run?.slug;
      const events=slug==='codebreak'?['boss.codebreak.death','boss.codebreak.wreck']:['boss.'+slug+'.death','boss.death.explode'];
      for(const event of events)for(const id of resolve(event))if(has(id)){
        const h=info(id)?.hitAt;
        return Number.isFinite(h)&&h>=0&&h<=1.5?h:DEATH_HIT;
      }
      return DEATH_HIT;
    }
    function victory(t,deathHitAt){
      if(!S.run)return;
      cancel('run');clearStingDuck();
      // Near-silence: everything but the boss group and UI drops 30 dB for 200 ms (engine finalBlow),
      // then the death SFX (the hooks' delay 0.2 s) and the victory stinger on its hit.
      engineDuck('finalBlow',true);
      for(const tr of [...S.tracks])fadeOut(tr,t+.05,.15);
      if(S.synth)stopSynth(.15,t+.05);
      clearMods(.15);
      setState('victory','boss.defeat');
      const when=t+FINAL_SILENCE+deathHit(deathHitAt);
      S.victoryEnd=sting(ROLES.victory,when)?when+durationOf(ROLES.victory,2.5):when;
    }
    function results(){
      cancel('results');
      if(S.state==='results'||S.state==='campaign_end'||S.state==='menu')return;
      clearMods();
      fadeAll(now(),.6,S.menuTrack);
      if(S.synth)stopSynth(.6,now());
      setState('results','screen');
      stopBeds(1);
      let t=now()+LEAD;
      for(const key of ['record','unlock'])if(S.flags[key]&&sting(ROLES[key],t)){t+=durationOf(ROLES[key],1.5);S.flags[key]='played';}
      S.chainEnd=t;
      if(S.menuTrack)fadeOut(S.menuTrack,t,.3);
      S.menuTrack=startLoop('menu',ROLES.menu,t,{fadeIn:2,gainDb:-8});
    }
    function campaignEnd(){
      cancel('results');
      setState('campaign_end','Campaign clear');
      stopBeds(1);
      const t=Math.max(now()+LEAD,S.victoryEnd||0);
      const v=sting(ROLES.campaignEnd,t);
      at(v?t+durationOf(ROLES.campaignEnd,6):t,()=>{if(S.state==='campaign_end')toMenu();},'results');
    }
    function afterVictory(fn,withSting=true){
      const t=now();
      if(S.state==='victory'){at(Math.max(t,S.victoryEnd||t),fn,'results');return;}
      if(isRun()&&withSting){victory(t);at(Math.max(t,S.victoryEnd||t),fn,'results');return;}
      if(S.state==='defeat')return;
      fn();
    }
    function defeat(){
      if(!S.run||!isRun())return;
      const t=now();
      stopIntro(.05);
      cancel('run');clearStingDuck();
      for(const tr of [...S.tracks]){
        dropTrack(tr);
        vRate(tr.voice,.3,t,TAPE);vStop(tr.voice,TAPE,t);
      }
      if(S.synth)stopSynth(TAPE,t);
      S.filterAt=t+TAPE; // the dying music keeps its filter through the tape stop, then it opens
      clearMods(.3);
      setState('defeat','screen lost');
      sting(ROLES.defeat,t+TAPE);
    }
    function screen(p){
      const m=String(p.mode||'');
      if(m==='title')return toMenu();
      if(m==='paused'){S.mods.paused=true;return applyProcessing();}
      if(m==='play'){if(S.mods.paused){S.mods.paused=false;applyProcessing();}return;}
      if(m==='lost')return defeat();
      if(m==='clear')return afterVictory(results);
      if(m==='won'){
        if(String(p.label||'')==='Campaign clear')return afterVictory(campaignEnd);
        return afterVictory(results,false); // 'Connection lost', 'Match cancelled': results only
      }
    }
    function flag(key){
      if(S.state==='results'&&S.flags[key]!=='played'){
        const t=Math.max(now()+LEAD,S.chainEnd||0);
        if(sting(ROLES[key],t)){S.flags[key]='played';S.chainEnd=t+durationOf(ROLES[key],1.5);}
        return;
      }
      if(S.flags[key]!=='played')S.flags[key]=true;
    }

    function event(name,payload){
      try{
        const p=payload&&typeof payload==='object'?payload:{};
        name=typeof name==='string'?name:String(name);
        if(name!=='phase.shift.progress'&&name!=='phase.two.start'||S.lastEvent!==name)log('event',name);
        S.lastEvent=name;
        switch(name){
          case 'menu':case 'stop':return toMenu();
          case 'run.start':return runStart(p);
          case 'screen':return screen(p);
          case 'banner':return;
          case 'pause':S.mods.paused=Boolean(p.on);return applyProcessing();
          case 'lowhealth':{
            // A health fraction (0-1) applies the §9 hysteresis: enter below 25 %, leave above 30 %.
            // on:false always leaves (the hooks send it on pause, knockout and clear).
            const f=Number(p.fraction);
            const on=Number.isFinite(f)&&p.on!==false?(S.mods.low_health?f<=LOW_EXIT:f<LOW_ENTER):Boolean(p.on);
            if(on&&!isRun())return;
            if(S.mods.low_health===on)return;
            S.mods.low_health=on;
            return applyProcessing(on?LOW_ATTACK:LOW_RELEASE);
          }
          case 'barrage':S.mods.barrage=Boolean(p.on);return applyProcessing();
          case 'boss.section':{
            const section=Number(p.section)||0;
            if(S.run&&section>=1)decode([S.run.th.ids[1],bedFor(2)]);
            if(S.run&&(S.state==='boss_p2'||S.state==='siege')&&section>=(Number.isFinite(p.last)?p.last:3)&&!S.mods.final_section){
              S.mods.final_section=true;applyProcessing();
            }
            return;
          }
          case 'phase.shift.start':return shiftStart();
          case 'phase.shift.progress':return shiftProgress(p);
          case 'phase.two.start':return phaseTwo();
          case 'boss.defeat':
            if(!S.run||!isRun()||S.state==='retry')return;
            return victory(now(),Number(p.deathHitAt));
          case 'record':return flag('record');
          case 'unlock':return flag('unlock');
          case 'ambience.crossfade':if(S.run){S.bedsP2=true;switchBeds(bedFor(2),2);}return;
          default:return;
        }
      }catch(e){warn(e,'event '+(typeof name==='string'?name:'?'));}
    }
    /** Runs every 25 ms and every animation frame: due timers, loops waiting for a buffer, the
     * heartbeat and beds when their buffers arrive, and ambience emitters. Index loops only; nothing
     * is allocated unless something starts. */
    function update(t){
      try{
        t=Number.isFinite(t)?t:now();
        for(let guard=0;guard<64;guard++){
          let k=-1;
          for(let i=0;i<S.timers.length;i++){const x=S.timers[i];if(x.t<=t+1e-6&&(k<0||x.t<S.timers[k].t))k=i;}
          if(k<0)break;
          const next=S.timers[k];S.timers.splice(k,1);
          try{next.fn();}catch(e){warn(e,'timer');}
        }
        for(let i=0;i<S.tracks.length;i++){
          const tr=S.tracks[i];
          if(!tr.waiting)continue;
          if(has(tr.id)){
            if(tr.useSynth&&S.synth){
              const g=synthGrid(),bar=g?.bar||2,q=quantum(tr,t),T=q?q.T:t+LEAD;
              if(begin(tr,T,bar)){tr.useSynth=false;stopSynth(bar,T);log('synth','crossfade:'+tr.id);}
            }else if(tr.handoff){
              const from=tr.handoff;
              if(S.tracks.indexOf(from)<0||from.waiting){tr.handoff=null;begin(tr,Math.max(t+LEAD,tr.startAt),.05);continue;}
              const q=quantum(from,t),T=q?q.T:t+LEAD,dur=q?P2_XFADE:XFADE;
              tr.offset=carryOffset(from,tr.id,T);
              if(begin(tr,T,dur)){tr.handoff=null;crossfade(from,tr,T,dur);log('handoff','bar:'+tr.id);break;} // S.tracks changed
            }else begin(tr,Math.max(t+LEAD,tr.startAt),tr.fadeIn||.05);
          }else if(!tr.useSynth&&!tr.handoff&&(tr.role==='p1'||tr.role==='p2')&&S.run&&t>=tr.startAt+SYNTH_WAIT){
            if(S.synth||startSynth())tr.useSynth=true;
          }
        }
        if(S.bedWant&&S.run&&isRun()&&has(S.bedWant.id)){const w=S.bedWant;S.bedWant=null;switchBeds(w.id,w.fade);}
        if(S.hbWant&&!live(S.heartbeat)&&has(ROLES.heartbeat))syncHeartbeat(LOW_RELEASE);
        emitters(t);
      }catch(e){warn(e,'update');}
    }
    function onContextReady(){
      try{
        S.applied={};S.lp={}; // automation sent before the context existed went nowhere: send it again
        if(S.pendingMenu&&!S.run)toMenu();else applyProcessing();
      }catch(e){warn(e,'context');}
    }
    try{E.onContext?.(onContextReady);}catch(e){warn(e,'onContext');}

    return {
      event,update,
      hint(name){try{S.hints[String(name)]=true;}catch(e){warn(e,'hint');}},
      setSynth(adapter){S.adapter=adapter&&typeof adapter==='object'?adapter:null;},
      get state(){return S.state;},
      get modifiers(){return Object.keys(S.mods).filter(k=>S.mods[k]);},
      get history(){return S.history;},
      legacy:{
        get playing(){
          if(S.playingLevel==null)return null;
          try{return S.adapter?.name?.(S.playingLevel)??O.nameFor?.(S.playingLevel)??String(S.playingLevel);}catch{return String(S.playingLevel);}
        },
        get form(){return S.form;},
        get ducked(){return S.mods.paused;}
      },
      tracks:TRACK_IDS,
      __test:S
    };
  }

  root.ArcadeMusicDirector={create,SLUGS,ROLES,BEDS,EMITTERS,themes,TRACK_IDS};
  try{
    const engine=root.ArcadeSound;
    if(engine&&engine.__engine&&!engine.director)engine.director=create(engine);
  }catch(e){try{root.console?.warn?.('[ArcadeSound.director] install',e);}catch{/* no console */}}
})(typeof window!=='undefined'?window:globalThis);
