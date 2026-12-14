/* Sproto Arcade sound engine (window.ArcadeSound, window.ArcadeSoundPacks). Browser only and
 * presentation only: nothing in the game waits on, branches on or is gated by audio, and every
 * public method here is a no-op that never throws when there is no AudioContext, no index or no
 * Web Audio (bad arguments included). Design: docs/audio/SOUND_ARCHITECTURE.md §3–§4.
 *
 * - One AudioContext per page, made on the first gesture (capture listeners, so it exists before
 *   game.js's Start handler runs) and shared by every audio path through onContext()/adopt().
 *   'suspended' and iOS 'interrupted' resume on the next gesture, gamepad press, focus, pageshow or
 *   (rate-limited) statechange; a hidden tab fades master out and suspends, and restores on return.
 * - Bus graph with a master limiter; music, ambience, sfx (player/enemy/boss/world/legacy) and ui
 *   buses; ducks; per-id, per-group and per-bus voice caps with priority stealing (lowest priority,
 *   then oldest); coalescing; a per-frame budget; variants, pitch and gain jitter; panning.
 *   Every tunable number is in MIX below.
 * - Audio arrives as base64 inside classic-script packs (audio/packs/*.js, built by
 *   tools/build-audio-packs.mjs) injected with <script> after load + idle, so it works on file://
 *   (no fetch, no XHR, no modules). Buffers are decoded on demand and kept under a memory budget.
 * - Master volume and mute stay owned by story-audio.js (sproto-arcade-audio-v1 {volume,muted});
 *   this file only reads that key. The Music and SFX sliders live in sproto-arcade-audio-mix-v1.
 * - The play() path and the frame/tick loop do not allocate beyond the voice itself and its nodes
 *   (qa/audio-engine.test.cjs counts array/iterator helpers to keep it that way). */
(function(root){
  'use strict';
  if(root.ArcadeSound&&root.ArcadeSound.__engine)return;
  const MASTER_KEY='sproto-arcade-audio-v1',MIX_KEY='sproto-arcade-audio-mix-v1';
  const MB=1048576;

  // ---- Mixer and engine numbers (AUDIO_SPEC §3, §4 and the shared values of §9; SOUND_ARCHITECTURE
  // §4.4–§4.6). The one table to tune. Deviations from §9 are noted inline ("dev:").
  const MIX=deepFreeze({
    busDb:{music:-6,ambience:-3,sfx:0,ui:-6},
    legacyGain:1.5,                                     // sfx.legacy keeps the old synth mix
    limiter:{threshold:-6,knee:0,ratio:8,attack:.003,release:.25},   // master, spec §9
    glue:{threshold:-14,knee:6,ratio:3,attack:.005,release:.12},     // sfx bus glue
    musicFilterHz:20000,musicShelfHz:2500,
    // Ducks: per-target dB depth (null: the depth passed to duck()), attack / hold / release in
    // seconds. Overlapping ducks never multiply or overwrite: on each target the deepest one wins.
    ducks:{
      impact:{targets:{'music.duck':-4},attack:.03,hold:.25,release:.3},
      voice:{targets:{'music.duck':-6},attack:.03,hold:Infinity,release:.3},       // under voice lines (no voice bus today)
      stinger:{targets:{'music.loops':-8},attack:.05,hold:Infinity,release:.5},    // hold: the stinger's length, passed by the caller
      // dev: Arcade's final blow and boss death sounds are on sfx.boss, so the boss group is the
      // one spared (the role §9 gives the player group); player sfx drop with the rest.
      finalBlow:{targets:{'music.duck':-30,'amb.duck':-30,'sfx.player.duck':-12,'sfx.enemy.duck':-12,'sfx.world.duck':-12,'sfx.legacy.duck':-12},attack:.01,hold:.22,release:.3},
      pause:{targets:{'music.duck':-8,'amb.duck':-10},attack:.08,hold:Infinity,release:.08,lowpassHz:900},
      sound:{targets:{'music.duck':null},attack:.03,hold:.25,release:.3}          // manifest duck:{db,holdMs}
    },
    duckLookahead:.05,                                  // releases are scheduled at their exact end time
    lowpassRamp:.08,                                    // keyed music low-pass (lowest active wins)
    maxInstances:4,                                     // per id, unless the manifest says otherwise
    groupCaps:{boss:10,player:8,enemy:8,world:6,ui:4,emitter:4,bed:2,music:2,sting:2},
    globalCap:{desktop:32,mobile:24},                   // all voices; loops (music, beds) are never stolen by it
    priority:{boss:90,player:70,enemy:50,world:30,ui:10},   // ui-repeat lowest
    stealFade:.015,
    minGapMs:25,coalesceBumpDb:1.5,coalesceMaxBumps:2,  // repeat gap per sound (manifest minGapMs)
    frameBudget:24,ticksWithoutFrame:8,budgetWindowMs:50,
    jitter:{pitch:.03,pitchImpact:.06,gainDb:1.5},      // ±; impacts/footsteps/hits get pitchImpact
    panMax:.6,viewWidth:1280,
    decodedBudgetMB:{normal:128,lowMemory:96},lowMemoryGB:4,   // navigator.deviceMemory <= 4 or iOS: low
    sliderCurve:2,                                      // slider v (0..1, stored raw) -> gain v²
    tickMs:25,gamepadPollMs:100,hiddenFade:.05,hiddenSuspendMs:60,showFade:.15,autoResumeMs:1000,
    resolveCacheMax:2048,audioLogMax:2000
  });
  const IMPACT_ID=/footstep|_impact|_hit/;
  const SFX_GROUPS=['player','enemy','boss','world','legacy'];
  const DUCK_KINDS=Object.keys(MIX.ducks);
  const DUCK_TARGETS=[];
  for(const k of DUCK_KINDS)for(const t of Object.keys(MIX.ducks[k].targets))if(!DUCK_TARGETS.includes(t))DUCK_TARGETS.push(t);
  const sliderGain=v=>Math.pow(clamp(Number(v)||0,0,1),MIX.sliderCurve);
  // A 20 ms silent Opus file (178 bytes): the decode probe for the ogg format (§3.3).
  const PROBE_OGG='T2dnUwACAAAAAAAAAAA0rMATAAAAAFze/zYBE09wdXNIZWFkAQE4AYC7AAAAAABPZ2dTAAAAAAAAAAAAADSswBMBAAAAZZOp7QE9T3B1c1RhZ3MMAAAATGF2ZjYyLjMuMTAwAQAAAB0AAABlbmNvZGVyPUxhdmM2Mi4xMS4xMDAgbGlib3B1c09nZ1MABPgEAAAAAAAANKzAEwIAAADDaRSWAgcGCAvmOyOrYAgIrLMOxg==';
  const NO_OPTS=Object.freeze({});
  const noop=()=>{};
  function deepFreeze(o){for(const v of Object.values(o))if(v&&typeof v==='object'&&!Object.isFrozen(v))deepFreeze(v);return Object.freeze(o);}
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const dbToGain=db=>Math.pow(10,db/20);
  const own=(o,k)=>o!=null&&Object.prototype.hasOwnProperty.call(o,k);
  const doc=root.document||null;
  const wallMs=()=>{try{return root.performance?.now?.()??Date.now();}catch{return Date.now();}};
  const isHidden=()=>{try{return Boolean(doc&&doc.hidden);}catch{return false;}};

  // ---- Diagnostics: errors are caught here; with ?audioDebug=1 or on localhost each distinct one is
  // logged once to the console and a trace ring buffer is kept. Without debug they stay silent.
  const debug={enabled:false,log:[],errors:0};
  try{
    const loc=root.location||{};
    debug.enabled=/[?&]audioDebug=1\b/.test(loc.search||'')||/^(localhost|127\.0\.0\.1|\[::1\])$/.test(loc.hostname||'');
  }catch{/* no location */}
  const warned=new Set();
  function logOnce(error,where){
    try{
      debug.errors++;
      if(!debug.enabled)return;
      const key=where+':'+String(error&&error.message||error);
      if(warned.has(key))return;
      warned.add(key);
      trace('error',where);
      root.console?.warn?.('[ArcadeSound] '+where,error);
    }catch{/* nothing left to report with */}
  }
  /** trace(kind, name[, suffix]): the name is only built when debug is on (no garbage otherwise). */
  function trace(kind,name,suffix){
    if(!debug.enabled)return;
    debug.log.push({t:Math.round(now()*1000)/1000,kind,name:suffix===undefined?name:name+suffix});
    if(debug.log.length>400)debug.log.splice(0,debug.log.length-400);
  }
  // ?audiolog=1 (spec §9): window.__audioLog keeps {t, from, to, reason} transitions (audio clock
  // seconds). log() is public so the director can add its own; the engine logs context states,
  // visibility, ducks and the keyed low-pass.
  let audioLog=null;
  try{
    if(/[?&]audiolog=1\b/i.test(root.location?.search||'')){audioLog=Array.isArray(root.__audioLog)?root.__audioLog:[];root.__audioLog=audioLog;}
  }catch{/* no location */}
  function log(from,to,reason){
    if(!audioLog)return;
    try{
      audioLog.push({t:Math.round(now()*1000)/1000,from:String(from??''),to:String(to??''),reason:String(reason??'')});
      if(audioLog.length>MIX.audioLogMax)audioLog.splice(0,audioLog.length-MIX.audioLogMax);
    }catch{/* unprintable argument */}
  }
  const missed=new Set();
  function miss(kind,name){
    if(debug.enabled){const key=kind+':'+name;if(!missed.has(key)){missed.add(key);trace('miss',key);}}
    return null;
  }
  /** Wraps a public entry point: whatever happens inside, the caller gets `fallback`, never a throw. */
  function guard(where,fn,fallback){
    return function(){try{return fn.apply(this,arguments);}catch(e){logOnce(e,where);return typeof fallback==='function'?fallback():fallback;}};
  }

  // ---- The engine's own RNG (xorshift32): never Math.random, never the game's.
  let seed=0x6d2b79f5;
  function random(){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;}

  // ---- Index (audio/packs/index.js, loaded before this file).
  let index,soundInfo,partOfKey,triggerExact,triggerWild,resolveCache;
  function loadIndex(raw){
    const src=raw&&typeof raw==='object'?raw:{};
    index={version:String(src.version||''),formats:src.formats&&!Array.isArray(src.formats)?src.formats:{ogg:'audio/ogg; codecs="opus"',m4a:'audio/mp4; codecs="mp4a.40.2"'},
      sounds:src.sounds&&typeof src.sounds==='object'?src.sounds:{},triggers:src.triggers&&typeof src.triggers==='object'?src.triggers:{},
      scopes:src.scopes&&typeof src.scopes==='object'?src.scopes:{}};
    soundInfo=new Map();partOfKey=new Map();triggerExact=new Map();triggerWild=[];resolveCache=new Map();
    for(const [id,info] of Object.entries(index.sounds)){
      try{
        if(!info||typeof info!=='object')continue;
        const files=Array.isArray(info.files)&&info.files.length?info.files.map(String):[id];
        soundInfo.set(id,{...info,id,files});
      }catch(e){logOnce(e,'index sound '+id);}
    }
    for(const [scope,def] of Object.entries(index.scopes)){
      const list=Array.isArray(def?.parts)?def.parts:[];
      list.forEach((part,i)=>{
        if(!part||typeof part!=='object')return;
        part.scope=scope;part.order=i;part.keys=[];
        for(const id of Array.isArray(part.ids)?part.ids:[])for(const key of soundInfo.get(id)?.files||[]){part.keys.push(key);partOfKey.set(key,part);}
      });
    }
    let order=0;
    for(const [pattern,ids] of Object.entries(index.triggers)){
      try{
        const list=(Array.isArray(ids)?ids:[ids]).map(String);
        if(!pattern.includes('*')){triggerExact.set(pattern,list);continue;}
        const re=new RegExp('^'+pattern.split('.').map(seg=>seg==='*'?'[^.]+':seg.replace(/[.+?^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'[^.]*')).join('\\.')+'$');
        triggerWild.push({re,stars:(pattern.match(/\*/g)||[]).length,order:order++,ids:list});
      }catch(e){logOnce(e,'index trigger '+pattern);}
    }
    triggerWild.sort((a,b)=>a.stars-b.stars||a.order-b.order);
  }
  loadIndex(root.ArcadeSoundIndex);
  /** event -> candidate ids (a frozen, cached array): the exact trigger first, then wildcards (fewest
   * '*' first, then manifest order), then the event itself when it is an id. */
  function resolve(event){
    const name=String(event??'');
    const hit=resolveCache.get(name);
    if(hit)return hit;
    const ids=(triggerExact.get(name)||[]).slice();
    for(const w of triggerWild)if(w.re.test(name))for(const id of w.ids)if(!ids.includes(id))ids.push(id);
    if(soundInfo.has(name)&&!ids.includes(name))ids.push(name); // an id is its own trigger
    if(resolveCache.size>=MIX.resolveCacheMax)resolveCache.clear();
    Object.freeze(ids);
    resolveCache.set(name,ids);
    return ids;
  }

  // ---- Settings: master (read-only here), Music and SFX sliders. Sliders are stored raw (0..1)
  // and become gain through MIX.sliderCurve (v²). Mute is separate from the master level.
  const readJson=key=>{try{return JSON.parse(root.localStorage?.getItem(key)??'null');}catch{return null;}};
  let masterLevel=.8,masterMuted=false;
  {const saved=readJson(MASTER_KEY);
    if(saved&&typeof saved==='object'){masterMuted=saved.muted===true;masterLevel=Number.isFinite(saved.volume)?clamp(saved.volume,0,1):.8;}}
  const mixSettings={music:1,sfx:1};
  {const saved=readJson(MIX_KEY);
    if(saved&&typeof saved==='object')for(const k of ['music','sfx'])if(Number.isFinite(saved[k]))mixSettings[k]=clamp(saved[k],0,1);}
  const mixListeners=new Set();
  const masterGain=()=>masterMuted?0:sliderGain(masterLevel);

  // ---- Context and graph.
  let ctx=null,N=Object.create(null),lastState='none';
  // hiddenFaded: master is faded out for a hidden tab; hiddenSuspended: the engine suspended the context for it.
  let hiddenFaded=false,hiddenSuspended=false,lastAutoResume=-Infinity;
  const contextListeners=new Set();
  function now(){try{return ctx?ctx.currentTime:0;}catch{return 0;}}
  function param(p,value,at,dur,exp){
    if(!p||!ctx)return;
    const t=Math.max(Number(at)||0,ctx.currentTime);
    try{
      if(typeof p.cancelAndHoldAtTime==='function')p.cancelAndHoldAtTime(t);
      else{p.cancelScheduledValues(t);p.setValueAtTime(p.value,t);}
      if(!(dur>0))p.setValueAtTime(value,t);
      else if(exp)p.exponentialRampToValueAtTime(Math.max(value,1e-4),t+dur);
      else p.linearRampToValueAtTime(value,t+dur);
    }catch(e){try{p.value=value;}catch{/* read-only */}logOnce(e,'param');}
  }
  function gainNode(value,to){const g=ctx.createGain();g.gain.value=value;if(to)g.connect(to);return g;}
  function lowpassNode(to){const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=MIX.musicFilterHz;f.Q.value=.707;if(to)f.connect(to);return f;}
  function compressor(def,to){
    const c=ctx.createDynamicsCompressor();
    c.threshold.value=def.threshold;c.knee.value=def.knee;c.ratio.value=def.ratio;c.attack.value=def.attack;c.release.value=def.release;
    if(to)c.connect(to);
    return c;
  }
  /** Every bus ends at master -> limiter -> destination; nothing else touches the destination. */
  function buildGraph(){
    N=Object.create(null);
    hiddenFaded=isHidden();
    N.limiter=compressor(MIX.limiter,ctx.destination);
    N.master=gainNode(hiddenFaded?0:masterGain(),N.limiter);
    // music: loops -> music.loops (stinger duck) -> music <- stingers; music -> filter (director) ->
    // lowpass (keyed) -> shelf -> level (director) -> duck -> user (Music slider) -> master
    N['music.user']=gainNode(sliderGain(mixSettings.music),N.master);
    N['music.duck']=gainNode(1,N['music.user']);
    N['music.level']=gainNode(1,N['music.duck']);
    N['music.shelf']=ctx.createBiquadFilter();N['music.shelf'].type='highshelf';N['music.shelf'].frequency.value=MIX.musicShelfHz;N['music.shelf'].gain.value=0;
    N['music.shelf'].connect(N['music.level']);
    N['music.lowpass']=lowpassNode(N['music.shelf']);
    N['music.filter']=lowpassNode(N['music.lowpass']);
    N.music=gainNode(dbToGain(MIX.busDb.music),N['music.filter']);
    N['music.loops']=gainNode(1,N.music);
    N['music.synth']=gainNode(1,N['music.loops']);       // the legacy sequencer is a loop too
    // ambience: beds and emitters -> ambience -> level -> duck -> user (SFX slider) -> master
    N['amb.user']=gainNode(sliderGain(mixSettings.sfx),N.master);
    N['amb.duck']=gainNode(1,N['amb.user']);
    N['amb.level']=gainNode(1,N['amb.duck']);
    N.ambience=gainNode(dbToGain(MIX.busDb.ambience),N['amb.level']);
    // sfx: group -> group duck -> sfx -> duck -> glue -> user (SFX slider) -> master
    N['sfx.user']=gainNode(sliderGain(mixSettings.sfx),N.master);
    N['sfx.glue']=compressor(MIX.glue,N['sfx.user']);
    N['sfx.duck']=gainNode(1,N['sfx.glue']);
    N.sfx=gainNode(dbToGain(MIX.busDb.sfx),N['sfx.duck']);
    for(const g of SFX_GROUPS){N['sfx.'+g+'.duck']=gainNode(1,N.sfx);N['sfx.'+g]=gainNode(g==='legacy'?MIX.legacyGain:1,N['sfx.'+g+'.duck']);}
    // ui: straight to master, never ducked
    N.ui=gainNode(dbToGain(MIX.busDb.ui),N.master);
    for(const t of DUCK_TARGETS)duckApplied[t]={db:0,kind:null};
    lowpassApplied=MIX.musicFilterHz;
    applyDucks(); // a duck or low-pass asked for before the context existed (e.g. pause) takes effect now
    applyLowpass(0);
  }
  function createContext(){
    const AC=root.AudioContext||root.webkitAudioContext;
    if(typeof AC!=='function')return null;
    try{return new AC({latencyHint:'interactive'});}catch{try{return new AC();}catch(e){logOnce(e,'context');return null;}}
  }
  function install(c){
    ctx=c;
    try{buildGraph();}catch(e){logOnce(e,'graph');}
    try{c.addEventListener?.('statechange',onStateChange);}catch{/* old Safari */}
    if(typeof root.requestAnimationFrame!=='function')startTickInterval(); // no rAF at all: tick on a timer
    for(const fn of [...contextListeners]){try{fn(c);}catch(e){logOnce(e,'onContext');}}
    flushPendingDecodes();
    trace('state','context:',c.state);
    noteState('install');
  }
  function noteState(reason){
    const st=getState();
    if(st!==lastState){log(lastState,st,reason);lastState=st;}
    if(ctx&&ctx.state==='running'&&!hiddenFaded)stopPadPoll();else startPadPoll();
  }
  function tryResume(){
    if(!ctx||hiddenSuspended)return;
    const st=ctx.state;
    if(st==='running'||st==='closed')return;
    try{const p=ctx.resume?.();p?.then?.(()=>noteState('resume'),noop);}catch(e){logOnce(e,'resume');}
  }
  function unlock(){
    if(!ctx){
      const c=createContext();
      if(!c)return;
      install(c);
      // iOS unlock: one silent sample, through the mixer like everything else.
      try{const b=c.createBuffer(1,1,22050),s=c.createBufferSource();s.buffer=b;s.connect(N.master||c.destination);s.start(0);}catch{/* iOS unlock only */}
    }
    if(hiddenFaded&&!isHidden())showPage();
    tryResume();
    noteState('gesture');
  }
  function adopt(c){
    if(!ctx&&c&&typeof c.createGain==='function')install(c);
    return ctx;
  }
  function onContext(fn){
    if(typeof fn!=='function')return noop;
    contextListeners.add(fn);
    if(ctx){try{fn(ctx);}catch(e){logOnce(e,'onContext');}}
    return()=>{contextListeners.delete(fn);};
  }
  function getState(){
    if(!ctx)return 'none';
    try{return hiddenSuspended?'suspended':ctx.state||'running';}catch{return 'none';}
  }
  function applyMaster(dur){if(ctx&&N.master&&!hiddenFaded)param(N.master.gain,masterGain(),ctx.currentTime,dur);}
  /** Master slider value (0..1, raw); the gain is v². story-audio.js passes 0 while muted. */
  function setMasterLevel(v){masterLevel=clamp(Number(v)||0,0,1);applyMaster(.03);}
  function setMuted(on){masterMuted=Boolean(on);applyMaster(.03);}
  function bus(name){return ctx&&typeof name==='string'&&N[name]||null;}

  // ---- Gesture, gamepad, visibility and interruptions (spec §9).
  // Gesture listeners (never removed) retry resume() whenever the state is not 'running' (iOS
  // reports 'interrupted'). While visible, a statechange away from running also tries (at most once
  // a second), and so do focus and pageshow: harmless when refused, and the next gesture wins.
  // navigator.audioSession is never touched, so the iOS silent switch is respected.
  function gesture(){
    try{if(!ctx||ctx.state!=='running'||hiddenFaded)unlock();}catch(e){logOnce(e,'gesture');}
  }
  try{for(const type of ['pointerdown','keydown','touchend','click'])root.addEventListener?.(type,gesture,{capture:true,passive:true});}catch{/* no window */}
  function onStateChange(){
    try{
      const st=ctx.state;
      trace('state',st);
      noteState('statechange');
      if(st!=='running'&&st!=='closed'&&!hiddenSuspended&&!isHidden()){
        const t=wallMs();
        if(t-lastAutoResume>=MIX.autoResumeMs){lastAutoResume=t;tryResume();}
      }
    }catch(e){logOnce(e,'statechange');}
  }
  function onFocus(){
    try{if(!ctx||isHidden())return;if(hiddenFaded)showPage();else tryResume();}catch(e){logOnce(e,'focus');}
  }
  try{root.addEventListener?.('focus',onFocus);root.addEventListener?.('pageshow',onFocus);}catch{/* no window */}
  // Gamepad-only players: a 10 Hz button poll unlocks; it runs only while the context is not running.
  let padTimer=0;
  function startPadPoll(){
    try{if(!padTimer&&typeof root.setInterval==='function'&&root.navigator?.getGamepads)padTimer=root.setInterval(pollGamepads,MIX.gamepadPollMs)||0;}catch{/* no navigator */}
  }
  function stopPadPoll(){if(padTimer){try{root.clearInterval?.(padTimer);}catch{/* gone */}padTimer=0;}}
  function pollGamepads(){
    try{
      if(ctx&&ctx.state==='running'&&!hiddenFaded){stopPadPoll();return;}
      if(isHidden())return;
      const pads=root.navigator?.getGamepads?.();
      if(!pads)return;
      for(let i=0;i<pads.length;i++){
        const buttons=pads[i]&&pads[i].buttons;
        if(!buttons)continue;
        for(let j=0;j<buttons.length;j++){const b=buttons[j];if(b&&(b.pressed||b.value>.5)){unlock();return;}}
      }
    }catch{/* gamepads refused */}
  }
  startPadPoll();
  // Ticks come from requestAnimationFrame; rAF stops in a hidden tab, so a 25 ms interval runs only
  // while hidden (and always when there is no rAF).
  let tickTimer=0;
  function startTickInterval(){try{if(!tickTimer&&typeof root.setInterval==='function')tickTimer=root.setInterval(tick,MIX.tickMs)||0;}catch{/* no timers */}}
  function stopTickInterval(){if(tickTimer&&typeof root.requestAnimationFrame==='function'){try{root.clearInterval?.(tickTimer);}catch{/* gone */}tickTimer=0;}}
  // Hidden: master fades to 0 over 50 ms, then the context is suspended (currentTime freezes, so
  // loops resume exactly). Visible: resume and fade master in over 150 ms. Only master is touched, so
  // a pause duck (music.duck / amb.duck / low-pass) set by the game is neither cleared nor fought.
  function hidePage(){
    hiddenFaded=true;
    param(N.master.gain,0,ctx.currentTime,MIX.hiddenFade);
    startTickInterval();
    log('visible','hidden','visibilitychange');
    root.setTimeout?.(()=>{
      try{if(isHidden()&&hiddenFaded&&ctx.state==='running'){hiddenSuspended=true;ctx.suspend?.()?.catch?.(noop);noteState('hidden');}}catch(e){logOnce(e,'suspend');}
    },MIX.hiddenSuspendMs);
  }
  function showPage(){
    hiddenSuspended=false;
    tryResume();
    stopTickInterval();
    if(hiddenFaded){hiddenFaded=false;param(N.master.gain,masterGain(),ctx.currentTime,MIX.showFade);log('hidden','visible','visibilitychange');}
    noteState('visible');
  }
  try{doc?.addEventListener?.('visibilitychange',()=>{
    try{
      if(!ctx||!N.master)return;
      if(isHidden())hidePage();else showPage();
    }catch(e){logOnce(e,'visibility');}
  });}catch{/* no document */}

  // ---- Frames: the per-frame budget, ducks and presentation pollers.
  const frameFns=new Set();
  let frameList=[]; // snapshot of frameFns, rebuilt on (un)subscribe so a frame never copies it
  let frameStarts=0,simTicks=0,budgetReset=wallMs();
  function resetBudget(){frameStarts=0;simTicks=0;budgetReset=wallMs();}
  function budgetOk(){
    if(wallMs()-budgetReset>MIX.budgetWindowMs)resetBudget();
    return frameStarts<MIX.frameBudget&&simTicks<=MIX.ticksWithoutFrame;
  }
  function tick(){
    if(!ctx)return;
    try{processDucks();sweep();}catch(e){logOnce(e,'tick');}
    try{api.director?.update?.(now());}catch(e){logOnce(e,'director');}
  }
  function frame(){
    resetBudget();
    tick();
    const list=frameList,t=now();
    for(let i=0;i<list.length;i++){try{list[i](t);}catch(e){logOnce(e,'onFrame');}}
    requestFrame();
  }
  function requestFrame(){try{root.requestAnimationFrame?.(frame);}catch{/* no rAF */}}
  requestFrame();
  function onFrame(fn){
    if(typeof fn!=='function')return noop;
    frameFns.add(fn);frameList=[...frameFns];
    return()=>{if(frameFns.delete(fn))frameList=[...frameFns];};
  }

  // ---- Ducks (keyed): on each target the deepest active duck wins; they never multiply or
  // overwrite each other. A timed duck's release is scheduled at its exact end (the tick looks ahead
  // by MIX.duckLookahead), so it does not depend on tick jitter.
  const duckState={};
  for(const k of DUCK_KINDS)duckState[k]={on:false,until:0,releaseAt:0,db:0};
  const duckApplied={};
  for(const t of DUCK_TARGETS)duckApplied[t]={db:0,kind:null};
  const duckDb=(k,target)=>{const d=MIX.ducks[k].targets[target];return d===null?duckState[k].db:d;};
  /** duck(kind, on=true, opts?): opts.hold (s) or opts.holdMs overrides the hold (a stinger's length);
   * opts.db sets the depth of the 'sound' duck. Any falsy `on` releases. */
  function duck(kind,on=true,opts){
    if(typeof kind!=='string'||!own(MIX.ducks,kind))return;
    const def=MIX.ducks[kind],st=duckState[kind],o=opts&&typeof opts==='object'?opts:NO_OPTS;
    if(!on){st.on=false;st.releaseAt=0;}
    else{
      const hold=Number.isFinite(o.hold)&&o.hold>=0?o.hold:Number.isFinite(o.holdMs)&&o.holdMs>=0?o.holdMs/1000:def.hold;
      const until=hold===Infinity?Infinity:now()+def.attack+hold;
      if(kind==='sound'){const d=Number.isFinite(o.db)?Math.min(0,o.db):-4;st.db=st.on?Math.min(st.db,d):d;}
      st.until=st.on?Math.max(st.until,until):until;
      st.on=true;
    }
    if(def.lowpassHz)lowpass(kind,on?def.lowpassHz:null,{ramp:def.attack});
    applyDucks();
    trace('duck',kind,on?':on':':off');
    if(audioLog)log('duck:'+kind,on?'on':'off','duck');
  }
  function applyDucks(){
    if(!ctx||!N.master)return;
    const t=now();
    for(let i=0;i<DUCK_TARGETS.length;i++){
      const target=DUCK_TARGETS[i];
      let db=0,kind=null;
      for(let j=0;j<DUCK_KINDS.length;j++){
        const k=DUCK_KINDS[j];
        if(!duckState[k].on||!own(MIX.ducks[k].targets,target))continue;
        const d=duckDb(k,target);
        if(d<db){db=d;kind=k;}
      }
      const prev=duckApplied[target];
      if(prev.db===db)continue;
      if(db<prev.db)param(N[target]?.gain,dbToGain(db),t,MIX.ducks[kind].attack);
      else{
        const from=prev.kind?MIX.ducks[prev.kind]:null,ended=prev.kind?duckState[prev.kind]:null;
        const at=ended&&!ended.on&&ended.releaseAt>t?ended.releaseAt:t;
        param(N[target]?.gain,dbToGain(db),at,from?from.release:.3);
      }
      prev.db=db;prev.kind=kind;
    }
  }
  function processDucks(){
    const horizon=now()+MIX.duckLookahead;let changed=false;
    for(let j=0;j<DUCK_KINDS.length;j++){
      const k=DUCK_KINDS[j],st=duckState[k];
      if(st.on&&st.until<=horizon){
        st.on=false;st.releaseAt=st.until;changed=true;
        if(MIX.ducks[k].lowpassHz)lowpass(k,null);
        if(audioLog)log('duck:'+k,'off','hold end');
      }
    }
    if(changed)applyDucks();
  }

  // ---- Keyed music low-pass (spec §9): lowpass(key, hz|null, {ramp}); the LOWEST active frequency
  // wins and null clears the key. Its own filter (music.lowpass), so the director's
  // automate('music.filter') keeps working beside it. The pause duck uses key 'pause' (900 Hz).
  const lowpassKeys=new Map();
  let lowpassApplied=MIX.musicFilterHz,lowpassMin=MIX.musicFilterHz;
  const lowpassMinOf=hz=>{if(hz<lowpassMin)lowpassMin=hz;};
  function lowpass(key,hz,opts){
    if(key===undefined||key===null)return;
    const k=String(key),v=Number(hz);
    if(hz===null||hz===undefined||!(v>0))lowpassKeys.delete(k);
    else lowpassKeys.set(k,clamp(v,30,MIX.musicFilterHz));
    const o=opts&&typeof opts==='object'?opts:NO_OPTS;
    applyLowpass(Number.isFinite(o.ramp)&&o.ramp>=0?o.ramp:MIX.lowpassRamp);
  }
  function applyLowpass(ramp){
    lowpassMin=MIX.musicFilterHz;
    lowpassKeys.forEach(lowpassMinOf);
    if(!ctx||!N['music.lowpass']||lowpassMin===lowpassApplied)return;
    if(audioLog)log('lowpass:'+Math.round(lowpassApplied),'lowpass:'+Math.round(lowpassMin),'lowpass');
    lowpassApplied=lowpassMin;
    param(N['music.lowpass'].frequency,lowpassMin,ctx.currentTime,ramp,true);
  }

  // ---- Director-owned processing (additive to §4.8): filter, shelf, levels, synth gain.
  function automate(target,value,opts){
    if(!ctx||typeof target!=='string')return;
    const node=N[target];
    if(!node)return;
    const o=opts&&typeof opts==='object'?opts:NO_OPTS,v=Number(value);
    if(!Number.isFinite(v))return;
    const at=Number.isFinite(o.at)?o.at:ctx.currentTime,ramp=Number.isFinite(o.ramp)?o.ramp:.05;
    if(target==='music.filter')param(node.frequency,clamp(v,30,20000),at,ramp,true);
    else if(target==='music.shelf')param(node.gain,v,at,ramp);
    else if(target==='music.level'||target==='amb.level')param(node.gain,dbToGain(v),at,ramp);
    else if(node.gain)param(node.gain,v,at,ramp);
  }

  // ---- Buffers and packs. Records: {buffer, bytes, used (LRU wall ms), fmt, refs (playing voices)}.
  const b64=new Map(),buffers=new Map(),decoding=new Map(),pendingKeys=new Set();
  let decodedBytes=0,oggOk=false;
  /** Decoded-PCM budget: low-memory devices (navigator.deviceMemory <= MIX.lowMemoryGB) and iOS get
   * the smaller one. Boot plus one current encounter (both phases) is ~80 MB of 48 kHz stereo float. */
  let capBytes=(()=>{
    try{
      const nav=root.navigator||{};
      const ios=/iP(hone|ad|od)/.test(nav.userAgent||'')||(nav.platform==='MacIntel'&&nav.maxTouchPoints>1);
      const low=ios||(Number(nav.deviceMemory)>0&&Number(nav.deviceMemory)<=MIX.lowMemoryGB);
      return (low?MIX.decodedBudgetMB.lowMemory:MIX.decodedBudgetMB.normal)*MB;
    }catch{return MIX.decodedBudgetMB.normal*MB;}
  })();
  function toArrayBuffer(data){
    if(typeof root.atob==='function'){
      const bin=root.atob(data),bytes=new Uint8Array(bin.length);
      for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
      return bytes.buffer;
    }
    if(typeof Buffer==='function'){const b=Buffer.from(data,'base64');return b.buffer.slice(b.byteOffset,b.byteOffset+b.length);}
    throw Error('no base64 decoder');
  }
  function decodeWith(c,arrayBuffer){
    return new Promise((resolve,reject)=>{
      let done=false;
      const ok=b=>{if(!done){done=true;resolve(b);}},bad=e=>{if(!done){done=true;reject(e||Error('decode failed'));}};
      try{const p=c.decodeAudioData(arrayBuffer,ok,bad);if(p&&typeof p.then==='function')p.then(ok,bad);}catch(e){bad(e);}
    });
  }
  const keyId=new Map();
  for(const [id,info] of soundInfo)for(const key of info.files)keyId.set(key,id);
  function has(id){
    const info=soundInfo.get(String(id));
    if(!info)return false;
    const files=info.files;
    for(let i=0;i<files.length;i++)if(buffers.has(files[i]))return true;
    return false;
  }
  function hasData(id){const info=soundInfo.get(id);return Boolean(info&&info.files.some(k=>b64.has(k)||buffers.has(k)));}
  function decodeKey(key){
    const rec=buffers.get(key);
    if(rec){rec.used=wallMs();return Promise.resolve(true);}
    if(decoding.has(key))return decoding.get(key);
    if(!ctx||!b64.has(key)){pendingKeys.add(key);return Promise.resolve(false);}
    const fmt=packs.format;
    let job;
    try{job=decodeWith(ctx,toArrayBuffer(b64.get(key)));}catch(e){job=Promise.reject(e);}
    const p=job.then(buffer=>{
      decoding.delete(key);
      if(fmt==='ogg')oggOk=true;
      if(!b64.has(key)||!buffer)return false; // released while decoding
      const bytes=(buffer.length||0)*(buffer.numberOfChannels||1)*4;
      buffers.set(key,{buffer,bytes,used:wallMs(),fmt,refs:0});decodedBytes+=bytes;
      trace('decode',key);evict();
      return true;
    },error=>{
      decoding.delete(key);
      if(fmt==='ogg'&&!oggOk){if(packs.format==='ogg')switchFormat('m4a');pendingKeys.add(key);return false;}
      logOnce(error,'decode '+key);return false;
    });
    decoding.set(key,p);
    return p;
  }
  function decodeIds(ids){
    const keys=[];
    for(const id of [].concat(ids??[]))for(const key of soundInfo.get(String(id))?.files||[])keys.push(key);
    return Promise.all(keys.map(decodeKey)).then(r=>r.every(Boolean),()=>false);
  }
  function flushPendingDecodes(){
    if(!ctx)return;
    for(const key of [...pendingKeys])if(b64.has(key)){pendingKeys.delete(key);decodeKey(key);}
  }
  /** Scopes whose buffers are never evicted: boot, trials, and every scope wanted at priority <= 3. */
  function currentScopes(){
    const set=new Set(['boot','trials']);
    for(const [scope,p] of wanted)if(p<=3)set.add(scope);
    return set;
  }
  /** LRU eviction down to the budget. Never a buffer a live voice plays, never a current scope's. */
  function evict(){
    if(decodedBytes<=capBytes)return;
    const keep=currentScopes();
    const candidates=[...buffers].filter(([key,rec])=>!(rec.refs>0)&&!keep.has(soundInfo.get(keyId.get(key))?.scope)).sort((a,b)=>a[1].used-b[1].used);
    for(const [key,rec] of candidates){
      if(decodedBytes<=capBytes)break;
      buffers.delete(key);decodedBytes-=rec.bytes;trace('evict',key);
    }
  }

  // Level id -> slug (§5.1). Scopes are canonical as 'encounter:<slug>' (as in audio/packs/index.js);
  // 'encounter:<numeric level id>' is accepted everywhere and mapped to it.
  const LEVEL_SLUGS={1:'marina',13:'redkev',2:'lastlight',14:'sprotel',3:'mudline',4:'ranch',5:'neon',6:'circuit',7:'moonkeep',8:'crown',9:'hatchery',10:'verse',11:'rooftop',12:'codebreak'};
  function canonicalScope(scope){
    const s=String(scope??'').trim(),m=/^encounter:(\d+)$/.exec(s);
    return m&&own(LEVEL_SLUGS,m[1])?'encounter:'+LEVEL_SLUGS[m[1]]:s;
  }
  const wanted=new Map(),parts=new Map(),readyFns=new Map();
  let queue=[],loading=null,loaderOpen=false,probing=false,lastCurrentWant=-Infinity,pumpTimer=0;
  const partKey=part=>part.scope+'#'+part.order;
  function partState(part){return parts.get(partKey(part))||'idle';}
  function knownScope(scope){return own(index.scopes,scope)&&Array.isArray(index.scopes[scope]?.parts);}
  function scopeParts(scope){return knownScope(scope)?index.scopes[scope].parts:[];}
  function enqueue(scope,priority){
    for(const part of scopeParts(scope)){
      const st=partState(part);
      if(st==='loaded'||st==='failed'||st==='loading')continue;
      const p=priority+(part.order?.5:0),old=queue.find(q=>q.part===part);
      if(old){old.priority=Math.min(old.priority,p);continue;}
      queue.push({part,priority:p,retried:false,notBefore:0});
      parts.set(partKey(part),'queued');
    }
  }
  function want(scope,priority=4){
    scope=canonicalScope(scope);
    if(!knownScope(scope))return false;
    const p=Number.isFinite(priority)?priority:4,prev=wanted.get(scope);
    wanted.set(scope,prev===undefined?p:Math.min(prev,p));
    if(p<=1)lastCurrentWant=wallMs();
    enqueue(scope,wanted.get(scope));
    if(wanted.get(scope)<=3)autoDecode(scope);
    // Shared boss and impact SFX ride along with whichever encounter is wanted (AUDIO_SPEC §4 boss preload).
    if(scope.startsWith('encounter:')&&knownScope('combat'))want('combat',p);
    pump();
    return true;
  }
  function release(scope){
    scope=canonicalScope(scope);
    if(scope==='boot'||scope==='trials'||scope==='combat'||!knownScope(scope))return;
    wanted.delete(scope);
    queue=queue.filter(q=>q.part.scope!==scope);
    for(const part of scopeParts(scope)){
      if(partState(part)!=='loading')parts.delete(partKey(part));
      for(const key of part.keys){
        b64.delete(key);pendingKeys.delete(key);
        const rec=buffers.get(key);
        if(rec&&!(rec.refs>0)){buffers.delete(key);decodedBytes-=rec.bytes;} // a playing buffer goes later, by LRU
      }
    }
    trace('release',scope);
  }
  function ready(scope){scope=canonicalScope(scope);const first=scopeParts(scope)[0];return Boolean(first&&partState(first)==='loaded');}
  function onReady(scope,fn){
    if(typeof fn!=='function')return;
    scope=canonicalScope(scope);
    if(ready(scope)){try{fn(scope);}catch(e){logOnce(e,'onReady');}return;}
    if(!readyFns.has(scope))readyFns.set(scope,[]);
    readyFns.get(scope).push(fn);
  }
  /** Decodes what a current scope needs now: part 0 (P1 music, beds and SFX). P2 parts wait for decode(). */
  function autoDecode(scope){
    const first=scopeParts(scope)[0];
    if(!first)return;
    for(const key of first.keys){if(b64.has(key)&&ctx)decodeKey(key);else pendingKeys.add(key);}
  }
  function register(scope,fmt,map){
    scope=canonicalScope(scope);
    if(fmt!==packs.format||!map||typeof map!=='object')return;
    for(const [key,data] of Object.entries(map))if(typeof data==='string')b64.set(key,data);
    for(const part of scopeParts(scope)){
      if(partState(part)==='loaded'||!part.keys.length||!part.keys.every(k=>b64.has(k)))continue;
      parts.set(partKey(part),'loaded');trace('pack',part.name||scope);
      if(part.order===0){
        const fns=readyFns.get(scope)||[];readyFns.delete(scope);
        for(const fn of fns){try{fn(scope);}catch(e){logOnce(e,'onReady');}}
      }
    }
    flushPendingDecodes();
  }
  function switchFormat(fmt){
    if(packs.format===fmt)return;
    packs.format=fmt;trace('state','format:',fmt);
    for(const key of b64.keys())pendingKeys.add(key);
    b64.clear();
    for(const [k,st] of parts)if(st==='loaded'||st==='queued'||st==='failed')parts.delete(k);
    queue=[];
    for(const [scope,p] of wanted)enqueue(scope,p);
    pump();
  }
  function pump(){
    try{
      if(!loaderOpen||probing||loading||!doc?.createElement)return;
      const t=wallMs();
      queue=queue.filter(q=>wanted.has(q.part.scope)&&partState(q.part)==='queued');
      let next=null,wait=Infinity;
      for(const q of queue){
        const notBefore=Math.max(q.notBefore,q.priority>=4?lastCurrentWant+10000:0);
        if(notBefore>t){wait=Math.min(wait,notBefore-t);continue;}
        if(!next||q.priority<next.priority)next=q;
      }
      if(!next){
        if(wait<Infinity&&!pumpTimer)pumpTimer=root.setTimeout?.(()=>{pumpTimer=0;pump();},Math.ceil(wait)+20)||0;
        return;
      }
      queue.splice(queue.indexOf(next),1);
      const file=next.part[packs.format];
      if(!file?.file){parts.set(partKey(next.part),'failed');pump();return;}
      parts.set(partKey(next.part),'loading');
      const el=doc.createElement('script');
      loading={item:next,el};
      const fmt=packs.format;
      const done=ok=>{
        if(loading?.el!==el)return;
        loading=null;
        try{el.remove?.();}catch{/* detached */}
        const st=partState(next.part);
        if(fmt!==packs.format){
          // The format switched mid-load (late ogg decode failure): request this part again.
          if(st==='loading'){parts.delete(partKey(next.part));if(wanted.has(next.part.scope))enqueue(next.part.scope,wanted.get(next.part.scope));}
        }else if(st==='loading'){
          if(ok)parts.set(partKey(next.part),'failed');
          else if(!next.retried){next.retried=true;next.notBefore=wallMs()+5000;queue.push(next);parts.set(partKey(next.part),'queued');}
          else{parts.set(partKey(next.part),'failed');trace('miss','pack:',next.part.name||next.part.scope);}
        }
        pump();
      };
      el.onload=()=>done(true);el.onerror=()=>done(false);
      el.async=true;
      el.src=file.file+'?v='+(file.hash||index.version||'0');
      (doc.head||doc.documentElement||doc.body).appendChild(el);
    }catch(e){logOnce(e,'pump');loading=null;}
  }
  function chooseFormat(){
    let fmt='m4a';
    try{
      const a=doc?.createElement?.('audio');
      if(a&&typeof a.canPlayType==='function'&&a.canPlayType(index.formats.ogg||'audio/ogg; codecs="opus"'))fmt='ogg';
    }catch{/* no media elements */}
    packs.format=fmt;
    if(fmt!=='ogg')return;
    const Off=root.OfflineAudioContext||root.webkitOfflineAudioContext;
    if(typeof Off!=='function')return;
    try{
      probing=true;
      const oc=new Off(1,48000,48000),finish=ok=>{if(!probing)return;probing=false;if(!ok)packs.format='m4a';trace('state','probe:',packs.format);pump();};
      decodeWith(oc,toArrayBuffer(PROBE_OGG)).then(()=>finish(true),()=>finish(false));
      root.setTimeout?.(()=>{if(probing){probing=false;pump();}},2000);
    }catch{probing=false;}
  }
  function openLoader(){
    if(loaderOpen)return;
    loaderOpen=true;
    want('boot',2);
    pump();
  }
  function scheduleLoader(){
    const idle=()=>{
      try{
        if(typeof root.requestIdleCallback==='function')root.requestIdleCallback(openLoader,{timeout:3000});
        else root.setTimeout?.(openLoader,1500);
      }catch{openLoader();}
    };
    if(doc?.readyState==='complete')idle();
    else try{root.addEventListener?.('load',idle,{once:true});}catch{/* no window */}
  }
  const packs={format:null,
    want:guard('want',want,false),release:guard('release',release),ready:guard('ready',ready,false),onReady:guard('onReady',onReady),
    decode:guard('decode',decodeIds,()=>Promise.resolve(false)),scope:guard('scope',canonicalScope,''),
    get loading(){return loading?.item.part.name||null;}};
  try{chooseFormat();scheduleLoader();}catch(e){logOnce(e,'loader');}

  // ---- Voices. A voice is source -> gain -> [panner] -> group bus. Source nodes are one-shot by
  // Web Audio's design and the voice handle is held by callers (director), so neither is pooled;
  // nodes are disconnected as soon as the source ends so the graph lets go of them at once.
  const voices=[],lastStart=new Map(),lastVariant=new Map();
  let resolver=null;
  const route={node:null,bus:'sfx'}; // scratch: destination() writes it, play() reads it at once
  class Voice{
    live(){return !this.ended&&!this.stopping;}
    stop(fade=.05,at){
      try{
        if(this.ended)return;
        const t=ctx.currentTime,s=Math.max(t,Number.isFinite(at)?at:t),f=Math.max(.005,Number(fade)||0);
        if(this.stopping&&s+f>=this.stopAt)return; // an earlier stop is already scheduled
        this.stopping=true;this.stopAt=s+f;
        param(this.gain.gain,0,s,f);
        try{this.source.stop(Math.max(s+f+.01,this.startAt));}catch{/* already stopped */}
        this.endsAt=Math.min(this.endsAt,s+f+.01);
      }catch(e){logOnce(e,'voice.stop');}
    }
    fadeTo(value,at,dur){try{if(!this.ended)param(this.gain.gain,Number(value)||0,at??ctx.currentTime,dur??.05);}catch(e){logOnce(e,'voice.fadeTo');}}
    fadeDb(db,at,dur){try{if(!this.ended)param(this.gain.gain,this.level*dbToGain(Number(db)||0),at??ctx.currentTime,dur??.05);}catch(e){logOnce(e,'voice.fadeDb');}}
    setRate(value,at,dur){
      try{
        const v=Number(value);
        if(this.ended||!(v>0))return;
        param(this.source.playbackRate,v,at??ctx.currentTime,dur??0);
        if(!this.loop&&v<this.rate&&this.endsAt!==Infinity&&!this.stopping){
          // A slower one-shot lasts longer: keep it counted (caps, refs) until it really ends.
          const left=Math.max(0,this.endsAt-ctx.currentTime);
          this.endsAt=ctx.currentTime+left*this.rate/v;
        }
        this.rate=v;
      }catch(e){logOnce(e,'voice.setRate');}
    }
    bump(){
      try{
        if(this.bumped>=MIX.coalesceMaxBumps)return;
        this.bumped++;
        param(this.gain.gain,this.level*dbToGain(MIX.coalesceBumpDb*this.bumped),ctx.currentTime,.01);
      }catch(e){logOnce(e,'voice.bump');}
    }
    /** Bookkeeping when the voice is over (sweep or onended): once only. */
    end(){
      if(this.ended)return;
      this.ended=true;
      if(this.rec&&this.rec.refs>0)this.rec.refs--;
      const i=voices.indexOf(this);if(i>=0)voices.splice(i,1);
      if(lastStart.get(this.id)===this)lastStart.delete(this.id);
    }
    /** The source has finished: release its nodes from the graph. */
    release(){
      this.end();
      try{this.source.onended=null;this.source.disconnect();}catch{/* gone */}
      try{this.gain.disconnect();}catch{/* gone */}
      try{this.panner?.disconnect();}catch{/* gone */}
    }
  }
  function capKey(info,busName){
    if(busName==='music')return info.loop?'music':'sting';
    if(busName==='ambience')return info.loop?'bed':'emitter';
    if(busName==='ui')return 'ui';
    const g=info.group;
    return g==='boss'||g==='player'||g==='enemy'?g:'world';
  }
  function destination(info,opts){
    const want=typeof opts.bus==='string'&&opts.bus?opts.bus:typeof info.bus==='string'&&info.bus?info.bus:'sfx';
    if(want!=='sfx'&&want!=='master'&&N[want]){const dot=want.indexOf('.');route.node=N[want];route.bus=dot<0?want:want.slice(0,dot);return;}
    if(want==='sfx'||want.startsWith('sfx')){route.node=N['sfx.'+(SFX_GROUPS.includes(info.group)?info.group:'world')];route.bus='sfx';return;}
    route.node=N.sfx;route.bus='sfx';
  }
  /** A decoded variant, never the one played last when another is decoded (random among the rest). */
  function pickVariant(id,info){
    const files=info.files,last=lastVariant.get(id);
    let ready=0,fresh=0,only=null;
    for(let i=0;i<files.length;i++){const k=files[i];if(buffers.has(k)){ready++;if(k!==last){fresh++;only=k;}}}
    if(!ready)return null;
    if(!fresh)return last;
    if(fresh===1)return only;
    let n=Math.floor(random()*fresh);
    for(let i=0;i<files.length;i++){const k=files[i];if(k!==last&&buffers.has(k)&&n--===0)return k;}
    return only;
  }
  function jitterFor(id,info){
    if(Number.isFinite(info.pitchJitter))return info.pitchJitter;
    return IMPACT_ID.test(id)?MIX.jitter.pitchImpact:MIX.jitter.pitch;
  }
  // fmt is the pack format the buffer was decoded from: a looped .m4a carries pre-roll and tail padding
  // (tools/encode-loop-m4a.mjs), so its loop points come from info.loopByFormat.m4a.
  function loopPoints(info,buffer,fmt){
    const dur=buffer.duration||0,lp=(fmt&&info.loopByFormat?.[fmt])||info;
    if(Number.isFinite(lp.loopStart)&&Number.isFinite(lp.loopEnd)&&lp.loopEnd>lp.loopStart&&lp.loopStart<dur)return {start:lp.loopStart,end:Math.min(lp.loopEnd,dur)};
    if(Number.isFinite(info.bpm)&&info.bpm>0&&Number.isFinite(info.bars)&&info.bars>0){
      const body=info.bars*(info.beatsPerBar||4)*60/info.bpm,lead=dur-body;
      if(lead>=-.01){const start=lead>=0&&lead<=.06?lead:0;return {start,end:Math.min(start+body,dur)};}
    }
    return {start:0,end:dur};
  }
  /** Drops voices past their end (onended can lag or never fire on a suspended context). */
  function sweep(){
    const t=now();
    for(let i=voices.length-1;i>=0;i--){const v=voices[i];if(v.ended||t>v.endsAt+.1)v.end();}
  }
  /** Lower priority first, then older: the voice to steal. */
  const betterVictim=(v,best)=>!best||v.priority<best.priority||(v.priority===best.priority&&v.startAt<best.startAt);
  function makeVoice(id,key,info,rec,opts,cap,priority,t){
    const buffer=rec.buffer,loop=Boolean(opts.loop??info.loop),oneShot=!loop,duration=buffer.duration||0;
    let offset=Math.max(0,Number(opts.offset)||0),lp=null;
    if(loop){
      lp=loopPoints(info,buffer,rec.fmt);
      const body=lp.end-lp.start;
      offset=lp.start+(body>0?offset%body:0);
    }
    if(offset>=(duration||Infinity))return null;
    const jittered=oneShot&&route.bus!=='music';
    let rate=Number.isFinite(opts.rate)&&opts.rate>0?opts.rate:1;
    const jitter=jittered?(Number.isFinite(opts.pitchJitter)?opts.pitchJitter:jitterFor(id,info)):0;
    if(jitter)rate*=1+(random()*2-1)*jitter;
    let db=(Number(info.gainDb)||0)+(Number(opts.gainDb)||0);
    if(jittered&&opts.gainJitter!==false)db+=(random()*2-1)*MIX.jitter.gainDb;
    const level=dbToGain(db);
    const when=Math.max(t,Number.isFinite(opts.at)?opts.at:t+(Math.max(0,Number(opts.delay)||0)));
    const src=ctx.createBufferSource();src.buffer=buffer;
    src.playbackRate.value=rate;
    if(loop){src.loop=true;src.loopStart=lp.start;src.loopEnd=lp.end;}
    const g=ctx.createGain();
    if(opts.fadeIn>0){g.gain.setValueAtTime(0,when);g.gain.linearRampToValueAtTime(level,when+opts.fadeIn);}
    else g.gain.value=level;
    src.connect(g);
    let pan=null;
    const panned=route.bus!=='music'&&route.bus!=='ui'&&!(route.bus==='ambience'&&loop);
    const panValue=!panned?null:Number.isFinite(opts.pan)?clamp(opts.pan,-1,1):Number.isFinite(opts.x)?panFor(opts.x,opts.viewLeft,opts.viewWidth):null;
    if(panValue!==null){
      try{
        if(typeof ctx.createStereoPanner==='function'){pan=ctx.createStereoPanner();pan.pan.value=panValue;}
        else{pan=ctx.createPanner();pan.panningModel='equalpower';pan.setPosition?.(panValue,0,1-Math.abs(panValue));}
      }catch{pan=null;}
    }
    if(pan){g.connect(pan);pan.connect(route.node);}else g.connect(route.node);
    const v=new Voice();
    v.id=id;v.key=key;v.bus=route.bus;v.cap=cap;v.priority=priority;v.loop=loop;
    v.source=src;v.gain=g;v.panner=pan;v.level=level;v.rate=rate;v.rec=rec;
    v.startAt=when;v.calledAt=t;v.offset=offset;v.duration=duration;v.loopStart=lp?lp.start:0;v.loopEnd=lp?lp.end:0;
    v.endsAt=loop?Infinity:when+Math.max(0,duration-offset)/Math.max(rate,.01);
    v.ended=false;v.stopping=false;v.stopAt=Infinity;v.bumped=0;
    src.onended=()=>v.release();
    try{src.start(when,offset);}catch(e){logOnce(e,'start');try{g.disconnect();pan?.disconnect();}catch{/* gone */}return null;}
    rec.refs++;
    voices.push(v);
    return v;
  }
  function play(id,opts){
    if(!opts||typeof opts!=='object')opts=NO_OPTS;
    id=String(id||'');
    if(!ctx||!N.master)return miss('play',id);
    const info=soundInfo.get(id);
    if(!info)return miss('unknown',id);
    const loop=Boolean(opts.loop??info.loop);
    if(!loop&&ctx.state!=='running')return null;
    if(!loop&&!opts.noBudget&&!budgetOk()){trace('miss','budget:',id);return null;}
    const key=pickVariant(id,info);
    if(!key){if(hasData(id))decodeIds([id]);return miss('buffer',id);}
    const t=ctx.currentTime;
    destination(info,opts);
    if(loop&&route.node===N.music)route.node=N['music.loops'];
    const cap=capKey(info,route.bus);
    sweep();
    if(!loop&&!Number.isFinite(opts.at)&&!(opts.delay>0)){
      const last=lastStart.get(id);
      const gap=(Number.isFinite(info.minGapMs)&&info.minGapMs>=0?info.minGapMs:MIX.minGapMs)/1000;
      if(last&&last.live()&&t-last.calledAt<gap){last.bump();return last;}
    }
    const priority=Number.isFinite(opts.priority)?opts.priority:Number.isFinite(info.priority)?info.priority:MIX.priority[info.group]??50;
    const maxInstances=Number.isFinite(info.maxInstances)&&info.maxInstances>0?info.maxInstances:MIX.maxInstances;
    if(!admit(id,cap,priority,maxInstances)){trace('miss','cap:',id);return null;}
    const rec=buffers.get(key);
    const voice=makeVoice(id,key,info,rec,opts,cap,priority,t);
    if(!voice)return null;                             // refused: the chosen victims keep playing
    for(let i=0;i<victims.length;i++)victims[i].stop(MIX.stealFade);
    victims.length=0;
    rec.used=wallMs();
    lastVariant.set(id,key);
    if(!loop){if(!opts.noBudget)frameStarts++;lastStart.set(id,voice);}
    const d=info.duck;
    if(d==='impact')duck('impact');
    else if(d==='voice')duck('voice',true,{hold:voice.endsAt===Infinity?Infinity:voice.endsAt-t});
    else if(d&&typeof d==='object')duck('sound',true,d);
    trace('play',id);
    return voice;
  }
  // admit() picks the victims a new voice needs (scratch array `victims`) without stopping them;
  // play() stops them only once the new voice has really started (spec §9).
  //  1. per id: maxInstances (default 4), the oldest instance;
  //  2. per group (MIX.groupCaps): the lowest priority not above the new one, then the oldest;
  //  3. global (MIX.globalCap): the same, but never a loop (music, beds), which the director owns.
  // When a cap is full and nothing may be stolen, the new voice is refused.
  const victims=[];
  const globalCap=(()=>{
    try{
      const nav=root.navigator||{},ua=String(nav.userAgent||'');
      const mobile=/iP(hone|ad|od)|Android|Mobi/.test(ua)||(nav.platform==='MacIntel'&&nav.maxTouchPoints>1);
      return mobile?MIX.globalCap.mobile:MIX.globalCap.desktop;
    }catch{return MIX.globalCap.desktop;}
  })();
  function admit(id,cap,priority,maxInstances){
    victims.length=0;
    if(!makeRoom(0,id,priority,maxInstances)||!makeRoom(1,cap,priority,MIX.groupCaps[cap]??8)||!makeRoom(2,null,priority,globalCap)){victims.length=0;return false;}
    return true;
  }
  function makeRoom(scope,key,priority,limit){
    for(let tries=0;tries<8;tries++){
      let n=0,best=null;
      for(let i=0;i<voices.length;i++){
        const v=voices[i];
        if(!v.live()||victims.includes(v))continue;
        if(scope===0){if(v.id!==key)continue;n++;if(!best||v.startAt<best.startAt)best=v;continue;}
        if(scope===1&&v.cap!==key)continue;
        n++;
        if(v.priority<=priority&&!(scope===2&&v.loop)&&betterVictim(v,best))best=v;
      }
      if(n<limit)return true;
      if(!best)return false;
      victims.push(best);
    }
    return false;
  }
  function emit(event,opts){
    const ids=resolve(event);
    if(!ids.length)return miss('event',String(event));
    for(let i=0;i<ids.length;i++)if(has(ids[i])){trace('event',String(event));return play(ids[i],opts);}
    const loadable=ids.find(hasData);
    if(loadable)decodeIds([loadable]);
    return miss('event',String(event));
  }
  function stop(target,opts){
    const fade=opts&&Number.isFinite(opts.fade)?opts.fade:.05;
    if(target&&typeof target==='object'&&typeof target.stop==='function'){target.stop(fade);return;}
    const id=String(target);
    for(let i=voices.length-1;i>=0;i--)if(voices[i].id===id)voices[i].stop(fade);
  }
  // Scratch options for legacy(): play() reads options synchronously and never keeps them.
  const legacyOpts={x:undefined,delay:undefined,gainDb:undefined,noBudget:true};
  function legacy(key,length,volume){
    if(!ctx||ctx.state!=='running')return false;
    if(!budgetOk())return true; // a flood (test loops, catch-up): swallow it, synth included
    frameStarts++;
    if(typeof resolver!=='function')return false;
    let r=null;
    try{r=resolver(String(key),length,volume);}catch(e){logOnce(e,'legacy resolver');return false;}
    if(!r||typeof r!=='object'||!r.event)return false;
    legacyOpts.x=r.x;legacyOpts.delay=r.delay;legacyOpts.gainDb=r.gainDb;
    const v=emit(r.event,legacyOpts);
    legacyOpts.x=legacyOpts.delay=legacyOpts.gainDb=undefined;
    return Boolean(v);
  }
  function panFor(x,viewLeft=0,viewWidth=MIX.viewWidth){
    const w=Number(viewWidth)||MIX.viewWidth,p=((Number(x)-(Number(viewLeft)||0))/w)*2-1;
    return Number.isFinite(p)?clamp(p,-1,1)*MIX.panMax:0;
  }

  function setMix(k,v){
    mixSettings[k]=clamp(Math.round(Number(v)*20)/20||0,0,1);
    try{root.localStorage?.setItem(MIX_KEY,JSON.stringify(mixSettings));}catch{/* storage refused */}
    if(ctx&&N.master){
      if(k==='music')param(N['music.user'].gain,sliderGain(mixSettings.music),ctx.currentTime,.03);
      else{const g=sliderGain(mixSettings.sfx);param(N['sfx.user'].gain,g,ctx.currentTime,.03);param(N['amb.user'].gain,g,ctx.currentTime,.03);}
    }
    for(const fn of [...mixListeners]){try{fn({...mixSettings});}catch(e){logOnce(e,'mix');}}
  }
  const mix={
    get music(){return mixSettings.music;},
    get sfx(){return mixSettings.sfx;},
    setMusic:guard('mix',v=>setMix('music',v)),
    setSfx:guard('mix',v=>setMix('sfx',v)),
    onChange:guard('mix.onChange',fn=>{
      if(typeof fn!=='function')return noop;
      mixListeners.add(fn);
      try{fn({...mixSettings});}catch(e){logOnce(e,'mix');}
      return()=>{mixListeners.delete(fn);};
    },()=>noop)
  };

  const api={
    __engine:true,
    context(){return ctx;},
    unlock:guard('unlock',unlock),
    adopt:guard('adopt',adopt,()=>ctx),
    onContext:guard('onContext',onContext,()=>noop),
    get state(){return getState();},
    now,
    bus:guard('bus',bus,null),
    play:guard('play',play,null),
    emit:guard('emit',emit,null),
    has:guard('has',has,false),
    stop:guard('stop',stop),
    legacy:guard('legacy',legacy,false),
    setLegacyResolver(fn){resolver=typeof fn==='function'?fn:null;},
    duck:guard('duck',duck),
    onFrame:guard('onFrame',onFrame,()=>noop),
    panFor:guard('panFor',panFor,0),
    packs,mix,
    director:null,
    debug,
    // Additive to §4.8 (used by story-audio.js, music-director.js and audio-hooks.js):
    info:guard('info',id=>soundInfo.get(String(id))||null,null),
    resolve:guard('resolve',resolve,()=>Object.freeze([])),   // frozen, cached: do not mutate
    automate:guard('automate',automate),
    masterLevel:guard('masterLevel',setMasterLevel),
    setMuted:guard('setMuted',setMuted),
    get muted(){return masterMuted;},
    lowpass:guard('lowpass',lowpass),
    log:guard('log',log),
    simTick(){simTicks++;},
    random,
    config:MIX,
    get index(){return index;}
  };
  root.ArcadeSound=api;
  root.ArcadeSoundPacks={register:guard('register',register)};
  // Node tests only: internals behind an obviously private name.
  api.__test={voices,buffers,b64,wanted,parts,get queue(){return queue;},get decodedBytes(){return decodedBytes;},
    get capBytes(){return capBytes;},setCap(bytes){capBytes=Math.max(0,Number(bytes)||0);evict();},evict,
    tick,frame,openLoader,duckState,duckApplied,seed(n){seed=(n>>>0)||1;},nodes:()=>N,
    get hidden(){return {faded:hiddenFaded,suspended:hiddenSuspended};},globalCap,lowpassKeys,
    get timers(){return {pad:padTimer,tick:tickTimer};}};
})(typeof window!=='undefined'?window:globalThis);
