/* Sproto Arcade music director (ArcadeSound.director; the factory is window.ArcadeMusicDirector).
 * Browser only and presentation only. A state machine that turns director events from the hook
 * files and the story-audio.js facade into music, stingers, ambience beds and mix processing.
 * Design: docs/audio/SOUND_ARCHITECTURE.md §6 and §7.
 *
 * Base states: silent, menu, boss_intro, boss_p1, chase, climb, phase_shift, boss_p2, siege,
 * victory, results, defeat, retry, campaign_end. Modifiers: paused, low_health, barrage, final_section.
 * Events: menu, stop, run.start {mode, levelId, phase, retry}, screen {mode, label}, banner,
 * pause {on}, lowhealth {on}, barrage {on}, boss.section {section}, phase.shift.start,
 * phase.shift.progress {remaining, total, running}, phase.two.start, boss.defeat {slug}, record,
 * unlock, ambience.crossfade. Plus hint('retry').
 *
 * Every change is scheduled on the audio clock at least 50 ms ahead; loop changes are quantised to
 * bars from the index's bpm/beatsPerBar/bars. Time comes only from engine.now(), and update(now) is
 * driven by the engine (a 25 ms interval plus animation frames), so a fake clock tests it all.
 * A missing buffer never waits: a run theme falls back to the legacy synth sequencer after 2.5 s
 * (story-audio.js registers it with setSynth), and stingers, risers and beds are skipped. */
(function(root){
  'use strict';
  const SLUGS={1:'marina',13:'redkev',2:'lastlight',14:'sprotel',3:'mudline',4:'ranch',5:'neon',6:'circuit',7:'moonkeep',8:'crown',9:'hatchery',10:'verse',11:'rooftop',12:'codebreak'};
  /** Shared music and stingers (ids from audio/sound_manifest.json). */
  const ROLES={menu:'mus_menu_cabinet',menuBed:'amb_menu_bar',intro:'sting_boss_intro',riser:'sfx_phase_riser',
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
  const LEAD=.05,SYNTH_WAIT=2.5;

  function create(engine,options={}){
    const E=engine||{};
    const call=(name,...args)=>{try{return typeof E[name]==='function'?E[name](...args):undefined;}catch(e){warn(e,name);return undefined;}};
    const warned=new Set();
    function warn(e,where){const k=where+':'+(e&&e.message);if(warned.has(k))return;warned.add(k);try{root.console?.warn?.('[ArcadeSound.director] '+where,e);}catch{/* no console */}}
    let seed=0x2545f491;
    const random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;};
    const now=()=>{const t=call('now');return Number.isFinite(t)?t:0;};
    const info=id=>call('info',id)||null;
    const has=id=>Boolean(id&&call('has',id));
    const decode=ids=>{const list=[].concat(ids).filter(Boolean);if(list.length)try{E.packs?.decode?.(list)?.catch?.(()=>{});}catch(e){warn(e,'decode');}};
    const play=(id,opts)=>has(id)?call('play',id,opts)||null:null;
    const automate=(target,value,opts)=>call('automate',target,value,opts);
    const durationOf=(id,fallback)=>{const d=info(id)?.duration;return Number.isFinite(d)&&d>0?d:fallback;};
    // A loop repeats at its real length, so the bar grid follows duration/bars when both are known
    // (a loop a few ms off its nominal tempo would otherwise drift against the grid every repeat).
    const gridOf=id=>{
      const i=info(id);if(!i||!(i.bpm>0))return null;
      const per=i.beatsPerBar||4,nominal=60/i.bpm*per;
      const bar=i.duration>0&&i.bars>0&&Math.abs(i.duration/i.bars-nominal)<nominal*.02?i.duration/i.bars:nominal;
      return {beat:bar/per,bar};
    };

    const S={
      state:'silent',pendingMenu:true,run:null,form:1,playingLevel:null,
      mods:{paused:false,low_health:false,barrage:false,final_section:false},
      shift:null,tracks:[],menuTrack:null,theme:null,beds:[],bedWant:null,heartbeat:null,
      synth:null,synthTok:0,adapter:options.synth||null,timers:[],hints:{},flags:{record:false,unlock:false},
      victoryEnd:0,filterAt:0,chainEnd:0,bedsP2:false,emitNext:{},applied:{},history:[],lastEvent:null
    };
    function log(kind,name){
      S.history.push({t:Math.round(now()*1000)/1000,kind,name});
      if(S.history.length>300)S.history.splice(0,S.history.length-300);
      try{if(E.debug?.enabled){E.debug.log.push({t:Math.round(now()*1000)/1000,kind,name});if(E.debug.log.length>400)E.debug.log.splice(0,E.debug.log.length-400);}}catch{/* no debug */}
    }
    function setState(next){if(S.state===next)return;S.state=next;log('state',next);applyProcessing();}
    const isRun=()=>RUN_STATES.has(S.state);

    // ---- Timers on the audio clock (run by update()).
    function at(t,fn,tag='run'){S.timers.push({t,fn,tag});}
    function cancel(tag){S.timers=S.timers.filter(x=>x.tag!==tag);}

    // ---- Loops.
    function startLoop(role,id,when,opts={}){
      const g=gridOf(id);
      const tr={role,id,startAt:when,t0:when,voice:null,waiting:true,useSynth:false,fadeIn:opts.fadeIn||0,gainDb:opts.gainDb||0,
        bar:g?.bar??null,beat:g?.beat??null};
      if(has(id))begin(tr,when,tr.fadeIn);
      else decode(id);
      S.tracks.push(tr);
      return tr;
    }
    function begin(tr,when,fadeIn){
      const v=play(tr.id,{at:when,loop:true,bus:info(tr.id)?.bus||'music',fadeIn,gainDb:tr.gainDb});
      if(!v)return false;
      tr.voice=v;tr.t0=when;tr.waiting=false;
      log('play',tr.id);
      return true;
    }
    function dropTrack(tr){const i=S.tracks.indexOf(tr);if(i>=0)S.tracks.splice(i,1);if(S.theme===tr)S.theme=null;if(S.menuTrack===tr)S.menuTrack=null;}
    function fadeOut(tr,when,dur){
      if(!tr)return;
      dropTrack(tr);
      if(tr.voice)try{tr.voice.stop(dur,when);}catch(e){warn(e,'stop');}
      if(tr.useSynth&&!S.tracks.some(x=>x.useSynth))stopSynth(dur,when);
    }
    function fadeAll(when,dur,keep){for(const tr of [...S.tracks])if(tr!==keep)fadeOut(tr,when,dur);}
    function nextBar(tr,t){
      if(tr?.useSynth&&S.synth)return synthNextBar(t);
      if(!tr||tr.waiting||!(tr.bar>0))return t;
      return tr.t0+Math.max(0,Math.ceil((t-tr.t0)/tr.bar-1e-6))*tr.bar;
    }

    // ---- Legacy synth sequencer (story-audio.js), the fallback for a run theme with no buffer.
    function synthGrid(){
      try{const g=S.adapter?.grid?.();if(g&&g.bar>0&&Number.isFinite(g.t0))return g;}catch(e){warn(e,'synth grid');}
      return S.synth;
    }
    function synthNextBar(t){const g=synthGrid();if(!g)return t;return g.t0+Math.max(0,Math.ceil((t-g.t0)/g.bar-1e-6))*g.bar;}
    function startSynth(){
      if(!S.adapter||!S.run)return false;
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
      const live=S.beds.find(b=>b.id===id);
      for(const b of [...S.beds])if(b!==live){b.voice?.stop(fade,now());S.beds.splice(S.beds.indexOf(b),1);}
      S.bedWant=null;
      if(!id||live)return;
      const v=play(id,{loop:true,at:now()+LEAD,fadeIn:fade});
      if(v)S.beds.push({id,voice:v});
      else{S.bedWant={id,fade};decode(id);}
    }
    function stopBeds(fade){for(const b of S.beds)b.voice?.stop(fade,now());S.beds=[];S.bedWant=null;}
    function emitters(t){
      if(!S.run||!PLAY_STATES.has(S.state))return;
      for(const [id,phase,min,max] of EMITTERS[S.run.slug]||[]){
        if(phase&&phase!==S.run.phase)continue;
        if(!(id in S.emitNext)){S.emitNext[id]=t+min+random()*(max-min);continue;}
        if(t<S.emitNext[id])continue;
        S.emitNext[id]=t+min+random()*(max-min);
        if(has(id))play(id,{pan:(random()*2-1)*.5});else decode(id);
      }
    }

    // ---- Mix processing: pause, low health, phase-shift sweep, barrage, final section, defeat.
    function applyProcessing(ramp){
      const run=isRun(),pause=S.mods.paused&&run,shift=Boolean(S.shift)&&S.state==='phase_shift';
      if(S.applied.pause!==pause){S.applied.pause=pause;call('duck','pause',pause);}
      let cutoff=20000,r=ramp??.3;
      if(pause){cutoff=900;r=ramp??.08;}
      if(S.mods.low_health&&run&&!shift&&cutoff>1200)cutoff=1200;
      if(shift){cutoff=Math.min(cutoff,500);r=S.shift.sweep??r;}
      if(S.applied.cutoff!==cutoff){S.applied.cutoff=cutoff;automate('music.filter',cutoff,{at:Math.max(now(),S.filterAt||0),ramp:r});}
      const shelf=S.mods.barrage&&run&&!S.mods.final_section?-3:0;
      if(S.applied.shelf!==shelf){S.applied.shelf=shelf;automate('music.shelf',shelf,{at:now(),ramp:.2});}
      const level=(S.mods.barrage&&run?-2:0)+(S.mods.final_section&&run?1.5:0);
      if(S.applied.level!==level){S.applied.level=level;automate('music.level',level,{at:now(),ramp:.3});}
      const amb=(S.state==='defeat'?-8:0)+(pause?-4:0);
      if(S.applied.amb!==amb){S.applied.amb=amb;automate('amb.level',amb,{at:now(),ramp:.3});}
    }
    function heartbeat(on){
      if(on){
        if(S.heartbeat&&!S.heartbeat.ended)return;
        S.heartbeat=play(ROLES.heartbeat,{loop:true,fadeIn:.3});
        if(!S.heartbeat)decode(ROLES.heartbeat);
      }else if(S.heartbeat){S.heartbeat.stop(.6,now());S.heartbeat=null;}
    }
    function clearMods(){
      S.mods.low_health=false;S.mods.barrage=false;S.mods.final_section=false;
      heartbeat(false);
      endShift();
    }
    function endShift(){
      if(!S.shift)return;
      if(S.shift.riser)try{S.shift.riser.stop(.05);}catch{/* ended */}
      S.shift=null;
    }

    // ---- Stingers.
    function sting(id,when,{duck=true}={}){
      if(!has(id)){decode(id);return null;}
      const v=play(id,{at:when});
      if(!v)return null;
      log('sting',id);
      const len=durationOf(id,1);
      if(duck)for(const tr of S.tracks)if(tr.voice&&!tr.voice.stopping){tr.voice.fadeDb?.(-8,when,.03);tr.voice.fadeDb?.(0,when+len,.3);}
      return v;
    }

    // ---- States.
    function toMenu(){
      S.run=null;S.playingLevel=null;S.form=1;S.mods.paused=false;
      cancel('run');cancel('results');
      clearMods();
      if(!call('context')){S.pendingMenu=true;setState('silent');return;}
      S.pendingMenu=false;
      // Idempotent: 'menu' arrives from several hooks per return to the title; never restart the theme.
      if(S.state==='menu'&&S.menuTrack)return;
      const t=now();
      const keep=S.menuTrack;
      fadeAll(t,.6,keep);
      if(S.synth)stopSynth(.6,t);
      stopBeds(.6);
      if(keep){if(keep.voice&&keep.gainDb)keep.voice.fadeDb?.(-keep.gainDb,t,1);keep.gainDb=0;}
      else if(!keep)S.menuTrack=startLoop('menu',ROLES.menu,t+LEAD,{fadeIn:1});
      if(ROLES.menuBed&&has(ROLES.menuBed)){const v=play(ROLES.menuBed,{loop:true,fadeIn:1,gainDb:-10});if(v)S.beds.push({id:ROLES.menuBed,voice:v});}
      setState('menu');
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
      S.flags={record:false,unlock:false};S.mods.paused=false;S.emitNext={};S.bedsP2=false;
      cancel('run');cancel('results');
      clearMods();
      try{E.packs?.want?.('encounter:'+slug,1);}catch(e){warn(e,'want');}
      decode([th.ids[phase-1],bedFor(phase)]);
      fadeAll(t,.4);
      if(S.synth)stopSynth(.4,t);
      switchBeds(bedFor(phase),1.5);
      const start=t+LEAD;
      if(phase===1&&!retry){
        setState('boss_intro');
        const i=info(ROLES.intro),hitAt=Number.isFinite(i?.hitAt)?i.hitAt:durationOf(ROLES.intro,1.7);
        const lead=mode==='trials'?Math.min(hitAt,.8):hitAt;
        let themeAt=start;
        if(has(ROLES.intro)&&play(ROLES.intro,{at:start,offset:hitAt-lead})){themeAt=start+lead;log('sting',ROLES.intro);}
        else decode(ROLES.intro);
        S.theme=startLoop('p1',th.ids[0],themeAt);
        at(themeAt,()=>{if(S.state==='boss_intro')setState(th.states[0]);});
        at(t+45,()=>decode([th.ids[1],bedFor(2)]));
      }else{
        setState('retry');
        let themeAt=start;
        if(sting(ROLES.retry,start,{duck:false}))themeAt=start+durationOf(ROLES.retry,.6);
        S.theme=startLoop(phase===2?'p2':'p1',th.ids[phase-1],themeAt);
        at(themeAt,()=>{if(S.state==='retry')setState(th.states[phase-1]);});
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
      S.shift={startedAt:t,riser:null,origin:null,placed:false,sweep:4,from:S.state};
      setState('phase_shift');
      if(S.theme?.voice)S.theme.voice.fadeDb?.(-6,t,.3);
      decode([S.run.th.ids[1],bedFor(2),ROLES.riser]);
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
        S.shift.placed=true;S.shift.sweep=Math.max(.05,.8*remaining);
        S.applied.cutoff=null;applyProcessing();
      }
      if(p.running===false){
        if(S.shift.riser){S.shift.riser.stop(.02);S.shift.riser=null;log('riser','pause');}
        return;
      }
      placeRiser(t,remaining);
    }
    function placeRiser(t,remaining){
      const id=ROLES.riser;
      if(!has(id)){decode(id);return;}
      const hitAt=riserHitAt(),target=t+remaining;
      const live=S.shift.riser&&!S.shift.riser.ended&&!S.shift.riser.stopping;
      if(live){
        if(Math.abs(S.shift.origin+hitAt-target)<=.06)return;
        S.shift.riser.stop(.02);
      }
      if(remaining<=.02)return;
      const ideal=target-hitAt,start=Math.max(t+(live?.02:LEAD),ideal),offset=start-ideal;
      if(offset>=durationOf(id,Infinity))return;
      const v=play(id,{at:start,offset,fadeIn:live?.02:0,priority:100,gainJitter:false,pitchJitter:0});
      S.shift.riser=v;S.shift.origin=v?start-offset:null;
      if(v)log('riser',(live?'resync:':'start:')+start.toFixed(3)+'+'+offset.toFixed(3));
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
        endShift();S.mods.final_section=true;
        if(S.theme?.voice)S.theme.voice.fadeDb?.(0,t,.2);
        setState(th.states[1]);
        return;
      }
      const cur=S.theme,T=nextBar(cur,t+LEAD),beat=cur?.beat??(S.synth?S.synth.bar/4:.5);
      endShift();
      S.applied.cutoff=null;S.filterAt=T; // P1's filtered tail runs to the bar; P2 bar 0 enters bright
      if(cur){
        if(cur.useSynth&&!has(th.ids[1])){
          // The synth stands in for both themes: switch its form at its next bar.
          dropTrack(cur);
          try{S.adapter?.phase?.(2);}catch(e){warn(e,'synth phase');}
          const tr=startLoop('p2',th.ids[1],T);tr.useSynth=true;S.theme=tr;
        }else{
          fadeOut(cur,T,beat);
          S.theme=startLoop('p2',th.ids[1],T);
        }
      }else S.theme=startLoop('p2',th.ids[1],T);
      setState(th.states[1]);
      applyProcessing(.05);S.filterAt=0;
      if(!S.bedsP2)switchBeds(bedFor(2),2);
    }
    function victory(t,deathHitAt){
      if(!S.run)return;
      call('duck','finalBlow',true);
      for(const tr of [...S.tracks])fadeOut(tr,t+.05,.15);
      if(S.synth)stopSynth(.15,t+.05);
      clearMods();
      setState('victory');
      const when=t+.2+(Number.isFinite(deathHitAt)?deathHitAt:.35);
      S.victoryEnd=sting(ROLES.victory,when,{duck:false})?when+durationOf(ROLES.victory,2.5):when;
    }
    function results(){
      cancel('results');
      if(S.state==='results'||S.state==='campaign_end'||S.state==='menu')return;
      clearMods();
      fadeAll(now(),.6,S.menuTrack);
      if(S.synth)stopSynth(.6,now());
      setState('results');
      stopBeds(1);
      let t=now()+LEAD;
      for(const key of ['record','unlock'])if(S.flags[key]&&sting(ROLES[key],t,{duck:false})){t+=durationOf(ROLES[key],1.5);S.flags[key]='played';}
      S.chainEnd=t;
      if(S.menuTrack)fadeOut(S.menuTrack,t,.3);
      S.menuTrack=startLoop('menu',ROLES.menu,t,{fadeIn:2,gainDb:-8});
    }
    function campaignEnd(){
      cancel('results');
      setState('campaign_end');
      stopBeds(1);
      const t=Math.max(now()+LEAD,S.victoryEnd||0);
      const v=sting(ROLES.campaignEnd,t,{duck:false});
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
      if(!S.run||!(isRun()||S.state==='boss_intro'))return;
      const t=now();
      for(const tr of [...S.tracks]){
        dropTrack(tr);
        if(tr.voice){tr.voice.setRate?.(.3,t,.45);tr.voice.stop(.45,t);}
      }
      if(S.synth)stopSynth(.45,t);
      clearMods();
      setState('defeat');
      sting(ROLES.defeat,t+.45,{duck:false});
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
      const p=payload&&typeof payload==='object'?payload:{};
      try{
        if(name!=='phase.shift.progress'&&name!=='phase.two.start'||S.lastEvent!==name)log('event',name);
        S.lastEvent=name;
        switch(name){
          case 'menu':case 'stop':return toMenu();
          case 'run.start':return runStart(p);
          case 'screen':return screen(p);
          case 'banner':return;
          case 'pause':S.mods.paused=Boolean(p.on);return applyProcessing();
          case 'lowhealth':
            if(p.on&&!isRun())return;
            if(S.mods.low_health===Boolean(p.on))return;
            S.mods.low_health=Boolean(p.on);heartbeat(S.mods.low_health);
            return applyProcessing(S.mods.low_health?.3:.6);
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
      }catch(e){warn(e,'event '+name);}
    }
    function update(t){
      try{
        t=Number.isFinite(t)?t:now();
        for(let guard=0;guard<64;guard++){
          let next=null;
          for(const x of S.timers)if(x.t<=t+1e-6&&(!next||x.t<next.t))next=x;
          if(!next)break;
          S.timers.splice(S.timers.indexOf(next),1);
          try{next.fn();}catch(e){warn(e,'timer');}
        }
        for(const tr of [...S.tracks]){
          if(!tr.waiting)continue;
          if(has(tr.id)){
            if(tr.useSynth&&S.synth){
              const T=synthNextBar(t+LEAD),bar=synthGrid()?.bar||2;
              if(begin(tr,T,bar)){tr.useSynth=false;stopSynth(bar,T);log('synth','crossfade:'+tr.id);}
            }else begin(tr,Math.max(t+LEAD,tr.startAt),tr.fadeIn||.05);
          }else if(!tr.useSynth&&(tr.role==='p1'||tr.role==='p2')&&S.run&&t>=tr.startAt+SYNTH_WAIT){
            if(S.synth||startSynth())tr.useSynth=true;
          }
        }
        if(S.bedWant&&S.run&&isRun()&&has(S.bedWant.id)){const w=S.bedWant;S.bedWant=null;switchBeds(w.id,w.fade);}
        if(S.mods.low_health&&!S.heartbeat&&has(ROLES.heartbeat))heartbeat(true);
        emitters(t);
      }catch(e){warn(e,'update');}
    }
    function onContextReady(){if(S.pendingMenu&&!S.run)toMenu();}
    try{E.onContext?.(onContextReady);}catch(e){warn(e,'onContext');}

    return {
      event,update,
      hint(name){S.hints[String(name)]=true;},
      setSynth(adapter){S.adapter=adapter&&typeof adapter==='object'?adapter:null;},
      get state(){return S.state;},
      get modifiers(){return Object.keys(S.mods).filter(k=>S.mods[k]);},
      get history(){return S.history;},
      legacy:{
        get playing(){
          if(S.playingLevel==null)return null;
          try{return S.adapter?.name?.(S.playingLevel)??options.nameFor?.(S.playingLevel)??String(S.playingLevel);}catch{return String(S.playingLevel);}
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
