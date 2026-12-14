/* Sproto Arcade sound engine (window.ArcadeSound, window.ArcadeSoundPacks). Browser only and
 * presentation only: nothing in the game waits on, branches on or is gated by audio, and every
 * method here is a no-op that never throws when there is no AudioContext, no index or no Web Audio.
 * Design: docs/audio/SOUND_ARCHITECTURE.md §3–§4.
 *
 * - One AudioContext per page, made on the first gesture (capture listeners, so it exists before
 *   game.js's Start handler runs) and shared by every audio path through onContext()/adopt().
 * - Bus graph with a master limiter; music, ambience, sfx and ui buses; ducks; voice caps,
 *   priority stealing, coalescing, a per-frame budget; variants, pitch and gain jitter; panning.
 * - Audio arrives as base64 inside classic-script packs (audio/packs/*.js, built by
 *   tools/build-audio-packs.mjs) injected with <script> after load + idle, so it works on file://.
 *   Buffers are decoded on demand and kept under a memory cap.
 * - Master volume and mute stay owned by story-audio.js (sproto-arcade-audio-v1 {volume,muted});
 *   this file only reads that key. The Music and SFX sliders live in sproto-arcade-audio-mix-v1. */
(function(root){
  'use strict';
  if(root.ArcadeSound&&root.ArcadeSound.__engine)return;
  const MASTER_KEY='sproto-arcade-audio-v1',MIX_KEY='sproto-arcade-audio-mix-v1';
  const BUS_DB={music:-6,ambience:-3,sfx:0,ui:-6};
  const SFX_GROUPS=['player','enemy','boss','world','legacy'];
  const GROUP_CAPS={boss:10,player:8,enemy:8,world:6,ui:4,emitter:4,bed:2,music:2,sting:2};
  const DEFAULT_PRIORITY={boss:90,player:70,enemy:50,world:30,ui:10};
  const DUCKS={
    impact:{targets:['music.duck'],db:-4,attack:.03,hold:.25,release:.3},
    finalBlow:{targets:['music.duck','amb.duck','sfx.player.duck','sfx.enemy.duck','sfx.world.duck','sfx.legacy.duck'],db:-30,attack:.01,hold:.2,release:.4},
    pause:{targets:['music.duck','amb.duck'],db:-10,attack:.08,hold:Infinity,release:.08}
  };
  const FRAME_BUDGET=24,TICKS_WITHOUT_FRAME=8,COALESCE=.025;
  // A 20 ms silent Opus file (178 bytes): the decode probe for the ogg format (§3.3).
  const PROBE_OGG='T2dnUwACAAAAAAAAAAA0rMATAAAAAFze/zYBE09wdXNIZWFkAQE4AYC7AAAAAABPZ2dTAAAAAAAAAAAAADSswBMBAAAAZZOp7QE9T3B1c1RhZ3MMAAAATGF2ZjYyLjMuMTAwAQAAAB0AAABlbmNvZGVyPUxhdmM2Mi4xMS4xMDAgbGlib3B1c09nZ1MABPgEAAAAAAAANKzAEwIAAADDaRSWAgcGCAvmOyOrYAgIrLMOxg==';
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const dbToGain=db=>Math.pow(10,db/20);
  const doc=root.document||null;
  const wallMs=()=>{try{return root.performance?.now?.()??Date.now();}catch{return Date.now();}};

  // ---- Diagnostics: errors are caught here and logged once; ?audioDebug=1 or localhost keeps a trace.
  const warned=new Set();
  function logOnce(error,where){
    const key=where+':'+String(error&&error.message||error);
    if(warned.has(key))return;
    warned.add(key);
    try{root.console?.warn?.('[ArcadeSound] '+where,error);}catch{/* no console */}
  }
  const debug={enabled:false,log:[]};
  try{
    const loc=root.location||{};
    debug.enabled=/[?&]audioDebug=1\b/.test(loc.search||'')||/^(localhost|127\.0\.0\.1|\[::1\])$/.test(loc.hostname||'');
  }catch{/* no location */}
  const missed=new Set();
  function trace(kind,name){
    if(!debug.enabled)return;
    debug.log.push({t:Math.round(now()*1000)/1000,kind,name});
    if(debug.log.length>400)debug.log.splice(0,debug.log.length-400);
  }
  function miss(name){
    if(!missed.has(name)){missed.add(name);trace('miss',name);}
    return null;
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
      if(!info||typeof info!=='object')continue;
      const files=Array.isArray(info.files)&&info.files.length?info.files.map(String):[id];
      soundInfo.set(id,{...info,id,files});
    }
    for(const [scope,def] of Object.entries(index.scopes)){
      (def?.parts||[]).forEach((part,i)=>{
        part.scope=scope;part.order=i;part.keys=[];
        for(const id of part.ids||[])for(const key of soundInfo.get(id)?.files||[]){part.keys.push(key);partOfKey.set(key,part);}
      });
    }
    let order=0;
    for(const [pattern,ids] of Object.entries(index.triggers)){
      const list=(Array.isArray(ids)?ids:[ids]).map(String);
      if(!pattern.includes('*')){triggerExact.set(pattern,list);continue;}
      const re=new RegExp('^'+pattern.split('.').map(seg=>seg==='*'?'[^.]+':seg.replace(/[.+?^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'[^.]*')).join('\\.')+'$');
      triggerWild.push({re,stars:(pattern.match(/\*/g)||[]).length,order:order++,ids:list});
    }
    triggerWild.sort((a,b)=>a.stars-b.stars||a.order-b.order);
  }
  loadIndex(root.ArcadeSoundIndex);
  /** event -> candidate ids: the exact trigger first, then wildcards (fewest '*' first, then manifest order). */
  function resolve(event){
    const name=String(event||'');
    if(resolveCache.has(name))return resolveCache.get(name);
    const ids=[...(triggerExact.get(name)||[])];
    for(const w of triggerWild)if(w.re.test(name))for(const id of w.ids)if(!ids.includes(id))ids.push(id);
    if(soundInfo.has(name)&&!ids.includes(name))ids.push(name); // an id is its own trigger
    resolveCache.set(name,ids);
    return ids;
  }

  // ---- Settings: master (read-only here), Music and SFX sliders.
  const readJson=key=>{try{return JSON.parse(root.localStorage?.getItem(key)??'null');}catch{return null;}};
  let masterLevel=.8;
  {const saved=readJson(MASTER_KEY);
    if(saved&&typeof saved==='object'){masterLevel=saved.muted===true?0:Number.isFinite(saved.volume)?clamp(saved.volume,0,1):.8;}}
  const mixSettings={music:1,sfx:1};
  {const saved=readJson(MIX_KEY);
    if(saved&&typeof saved==='object')for(const k of ['music','sfx'])if(Number.isFinite(saved[k]))mixSettings[k]=clamp(saved[k],0,1);}
  const mixListeners=new Set();

  // ---- Context and graph.
  let ctx=null,N={},hiddenSuspended=false,interval=0;
  const contextListeners=new Set();
  function now(){try{return ctx?ctx.currentTime:0;}catch{return 0;}}
  function param(p,value,at,dur,exp){
    if(!p||!ctx)return;
    const t=Math.max(at??0,ctx.currentTime);
    try{
      if(typeof p.cancelAndHoldAtTime==='function')p.cancelAndHoldAtTime(t);
      else{p.cancelScheduledValues(t);p.setValueAtTime(p.value,t);}
      if(!(dur>0))p.setValueAtTime(value,t);
      else if(exp)p.exponentialRampToValueAtTime(Math.max(value,1e-4),t+dur);
      else p.linearRampToValueAtTime(value,t+dur);
    }catch(e){try{p.value=value;}catch{/* read-only */}logOnce(e,'param');}
  }
  function gainNode(value,to){const g=ctx.createGain();g.gain.value=value;if(to)g.connect(to);return g;}
  function buildGraph(){
    N={};
    N.master=gainNode(doc?.hidden?0:masterLevel);
    const limiter=ctx.createDynamicsCompressor();
    limiter.threshold.value=-6;limiter.knee.value=0;limiter.ratio.value=8;limiter.attack.value=.002;limiter.release.value=.12;
    N.limiter=limiter;N.master.connect(limiter);limiter.connect(ctx.destination);
    // music: tracks -> music (bus) -> filter -> shelf -> level (director) -> duck -> user -> master
    N['music.user']=gainNode(mixSettings.music,N.master);
    N['music.duck']=gainNode(1,N['music.user']);
    N['music.level']=gainNode(1,N['music.duck']);
    N['music.shelf']=ctx.createBiquadFilter();N['music.shelf'].type='highshelf';N['music.shelf'].frequency.value=2500;N['music.shelf'].gain.value=0;
    N['music.shelf'].connect(N['music.level']);
    N['music.filter']=ctx.createBiquadFilter();N['music.filter'].type='lowpass';N['music.filter'].frequency.value=20000;N['music.filter'].Q.value=.707;
    N['music.filter'].connect(N['music.shelf']);
    N.music=gainNode(dbToGain(BUS_DB.music),N['music.filter']);
    N['music.synth']=gainNode(1,N.music);
    // ambience: beds and emitters -> ambience -> level -> duck -> user (SFX slider) -> master
    N['amb.user']=gainNode(mixSettings.sfx,N.master);
    N['amb.duck']=gainNode(1,N['amb.user']);
    N['amb.level']=gainNode(1,N['amb.duck']);
    N.ambience=gainNode(dbToGain(BUS_DB.ambience),N['amb.level']);
    // sfx: group -> group duck -> sfx -> duck -> glue -> user -> master
    N['sfx.user']=gainNode(mixSettings.sfx,N.master);
    const glue=ctx.createDynamicsCompressor();
    glue.threshold.value=-14;glue.knee.value=6;glue.ratio.value=3;glue.attack.value=.005;glue.release.value=.12;
    N['sfx.glue']=glue;glue.connect(N['sfx.user']);
    N['sfx.duck']=gainNode(1,glue);
    N.sfx=gainNode(dbToGain(BUS_DB.sfx),N['sfx.duck']);
    for(const g of SFX_GROUPS){N['sfx.'+g+'.duck']=gainNode(1,N.sfx);N['sfx.'+g]=gainNode(g==='legacy'?1.5:1,N['sfx.'+g+'.duck']);}
    N.ui=gainNode(dbToGain(BUS_DB.ui),N.master);
    duckApplied={};
  }
  function createContext(){
    const AC=root.AudioContext||root.webkitAudioContext;
    if(typeof AC!=='function')return null;
    try{return new AC({latencyHint:'interactive'});}catch{try{return new AC();}catch(e){logOnce(e,'context');return null;}}
  }
  function install(c){
    ctx=c;
    try{buildGraph();}catch(e){logOnce(e,'graph');}
    try{c.addEventListener?.('statechange',()=>trace('state',c.state));}catch{/* old Safari */}
    if(!interval&&typeof root.setInterval==='function')interval=root.setInterval(tick,25);
    for(const fn of [...contextListeners]){try{fn(c);}catch(e){logOnce(e,'onContext');}}
    flushPendingDecodes();
    trace('state','context:'+c.state);
  }
  function unlock(){
    try{
      if(!ctx){
        const c=createContext();
        if(!c)return;
        install(c);
        try{const b=c.createBuffer(1,1,22050),s=c.createBufferSource();s.buffer=b;s.connect(c.destination);s.start(0);}catch{/* iOS unlock only */}
      }
      if(ctx.state!=='running'&&ctx.state!=='closed'&&!hiddenSuspended){const p=ctx.resume?.();p?.catch?.(()=>{});}
    }catch(e){logOnce(e,'unlock');}
  }
  function adopt(c){
    try{
      if(!ctx&&c&&typeof c.createGain==='function')install(c);
    }catch(e){logOnce(e,'adopt');}
    return ctx;
  }
  function onContext(fn){
    if(typeof fn!=='function')return()=>{};
    contextListeners.add(fn);
    if(ctx){try{fn(ctx);}catch(e){logOnce(e,'onContext');}}
    return()=>contextListeners.delete(fn);
  }
  function getState(){
    if(!ctx)return 'none';
    try{return hiddenSuspended?'suspended':ctx.state||'running';}catch{return 'none';}
  }
  function setMasterLevel(v){
    masterLevel=clamp(Number(v)||0,0,1);
    if(ctx&&N.master&&!doc?.hidden)param(N.master.gain,masterLevel,ctx.currentTime,.03);
  }
  function bus(name){return ctx&&N[name]||null;}

  // ---- Gesture, gamepad and visibility.
  const gesture=()=>{if(!ctx||ctx.state!=='running')unlock();};
  try{for(const type of ['pointerdown','keydown','touchend','click'])root.addEventListener?.(type,gesture,{capture:true,passive:true});}catch{/* no window */}
  function pollGamepads(){
    try{
      if((ctx&&ctx.state==='running')||doc?.hidden)return;
      const pads=root.navigator?.getGamepads?.()||[];
      for(const pad of pads)if(pad&&pad.buttons&&[...pad.buttons].some(b=>b&&(b.pressed||b.value>.5))){unlock();return;}
    }catch{/* gamepads refused */}
  }
  if(typeof root.setInterval==='function'&&root.navigator?.getGamepads)root.setInterval(pollGamepads,100);
  try{doc?.addEventListener?.('visibilitychange',()=>{
    if(!ctx||!N.master)return;
    try{
      if(doc.hidden){
        param(N.master.gain,0,ctx.currentTime,.06);
        root.setTimeout?.(()=>{if(doc.hidden&&ctx.state==='running'){hiddenSuspended=true;ctx.suspend?.()?.catch?.(()=>{});}},70);
      }else{
        if(hiddenSuspended){hiddenSuspended=false;ctx.resume?.()?.catch?.(()=>{});}
        param(N.master.gain,masterLevel,ctx.currentTime,.06);
      }
    }catch(e){logOnce(e,'visibility');}
  });}catch{/* no document */}

  // ---- Frames: the per-frame budget, ducks and presentation pollers.
  const frameFns=new Set();
  let frameStarts=0,simTicks=0,budgetReset=wallMs();
  function resetBudget(){frameStarts=0;simTicks=0;budgetReset=wallMs();}
  function budgetOk(){
    if(wallMs()-budgetReset>50)resetBudget();
    return frameStarts<FRAME_BUDGET&&simTicks<=TICKS_WITHOUT_FRAME;
  }
  function tick(){
    if(!ctx)return;
    try{processDucks();sweep();}catch(e){logOnce(e,'tick');}
    try{api.director?.update?.(now());}catch(e){logOnce(e,'director');}
  }
  function frame(){
    resetBudget();
    tick();
    for(const fn of [...frameFns]){try{fn(now());}catch(e){logOnce(e,'onFrame');}}
    requestFrame();
  }
  function requestFrame(){try{root.requestAnimationFrame?.(frame);}catch{/* no rAF */}}
  requestFrame();
  function onFrame(fn){if(typeof fn!=='function')return()=>{};frameFns.add(fn);return()=>frameFns.delete(fn);}

  // ---- Ducks: the deepest active duck on a target wins.
  const duckActive={};let duckApplied={};
  function duck(kind,on=true){
    try{
      const def=DUCKS[kind];
      if(!def)return;
      if(!on)delete duckActive[kind];
      else duckActive[kind]={until:def.hold===Infinity?Infinity:now()+def.attack+def.hold};
      applyDucks();
      trace('duck',kind+':'+(on?'on':'off'));
    }catch(e){logOnce(e,'duck');}
  }
  function applyDucks(){
    if(!ctx||!N.master)return;
    const t=now(),targets=new Set(Object.values(DUCKS).flatMap(d=>d.targets));
    for(const target of targets){
      let db=0,kind=null;
      for(const [k,state] of Object.entries(duckActive))if(state&&DUCKS[k].targets.includes(target)&&DUCKS[k].db<db){db=DUCKS[k].db;kind=k;}
      const prev=duckApplied[target]||{db:0,kind:null};
      if(prev.db===db)continue;
      const dur=db<prev.db?DUCKS[kind].attack:DUCKS[prev.kind]?.release??.3;
      param(N[target]?.gain,dbToGain(db),t,dur);
      duckApplied[target]={db,kind};
    }
  }
  function processDucks(){
    const t=now();let changed=false;
    for(const [k,state] of Object.entries(duckActive))if(state&&t>=state.until){delete duckActive[k];changed=true;}
    if(changed)applyDucks();
  }

  // ---- Director-owned processing (additive to §4.8): filter, shelf, levels, synth gain.
  function automate(target,value,opts={}){
    try{
      if(!ctx)return;
      const node=N[target];
      if(!node)return;
      const at=opts.at??ctx.currentTime,ramp=opts.ramp??.05;
      if(target==='music.filter')param(node.frequency,clamp(value,30,20000),at,ramp,true);
      else if(target==='music.shelf')param(node.gain,value,at,ramp);
      else if(target==='music.level'||target==='amb.level')param(node.gain,dbToGain(value),at,ramp);
      else param(node.gain,value,at,ramp);
    }catch(e){logOnce(e,'automate');}
  }

  // ---- Buffers and packs.
  const b64=new Map(),buffers=new Map(),decoding=new Map(),pendingKeys=new Set();
  let decodedBytes=0,oggOk=false;
  const capBytes=(()=>{
    try{
      const nav=root.navigator||{};
      const ios=/iP(hone|ad|od)/.test(nav.userAgent||'')||(nav.platform==='MacIntel'&&nav.maxTouchPoints>1);
      return (nav.deviceMemory&&nav.deviceMemory<=4)||ios?96*1048576:192*1048576;
    }catch{return 192*1048576;}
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
  function hasKey(key){return buffers.has(key);}
  function has(id){const info=soundInfo.get(id);return Boolean(info&&info.files.some(hasKey));}
  function hasData(id){const info=soundInfo.get(id);return Boolean(info&&info.files.some(k=>b64.has(k)||buffers.has(k)));}
  function decodeKey(key){
    if(buffers.has(key)){buffers.get(key).used=wallMs();return Promise.resolve(true);}
    if(decoding.has(key))return decoding.get(key);
    if(!ctx||!b64.has(key)){pendingKeys.add(key);return Promise.resolve(false);}
    const fmt=packs.format;
    let job;
    try{job=decodeWith(ctx,toArrayBuffer(b64.get(key)));}catch(e){job=Promise.reject(e);}
    const p=job.then(buffer=>{
      decoding.delete(key);
      if(fmt==='ogg')oggOk=true;
      if(!b64.has(key))return false; // released while decoding
      const bytes=(buffer.length||0)*(buffer.numberOfChannels||1)*4;
      buffers.set(key,{buffer,bytes,used:wallMs(),fmt});decodedBytes+=bytes;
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
    for(const id of [].concat(ids||[]))for(const key of soundInfo.get(String(id))?.files||[])keys.push(key);
    return Promise.all(keys.map(decodeKey)).then(r=>r.every(Boolean),()=>false);
  }
  function flushPendingDecodes(){
    if(!ctx)return;
    for(const key of [...pendingKeys])if(b64.has(key)){pendingKeys.delete(key);decodeKey(key);}
  }
  function currentScopes(){
    const set=new Set(['boot','trials']);
    for(const [scope,p] of wanted)if(p<=3)set.add(scope);
    return set;
  }
  function playingKeys(){return new Set(voices.filter(v=>!v.ended).map(v=>v.key));}
  function evict(){
    if(decodedBytes<=capBytes)return;
    const keep=currentScopes(),busy=playingKeys();
    const candidates=[...buffers].filter(([key])=>!busy.has(key)&&!keep.has(soundInfo.get(keyId.get(key))?.scope)).sort((a,b)=>a[1].used-b[1].used);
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
    return m&&LEVEL_SLUGS[+m[1]]?'encounter:'+LEVEL_SLUGS[+m[1]]:s;
  }
  const wanted=new Map(),parts=new Map(),readyFns=new Map();
  let queue=[],loading=null,loaderOpen=false,probing=false,lastCurrentWant=-Infinity,pumpTimer=0;
  const partKey=part=>part.scope+'#'+part.order;
  function partState(part){return parts.get(partKey(part))||'idle';}
  function scopeParts(scope){return index.scopes[scope]?.parts||[];}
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
    try{
      scope=canonicalScope(scope);
      if(!index.scopes[scope])return false;
      const p=Number.isFinite(priority)?priority:4,prev=wanted.get(scope);
      wanted.set(scope,prev===undefined?p:Math.min(prev,p));
      if(p<=1)lastCurrentWant=wallMs();
      enqueue(scope,wanted.get(scope));
      if(wanted.get(scope)<=3)autoDecode(scope);
      pump();
      return true;
    }catch(e){logOnce(e,'want');return false;}
  }
  function release(scope){
    try{
      scope=canonicalScope(scope);
      if(scope==='boot'||scope==='trials'||!index.scopes[scope])return;
      wanted.delete(scope);
      queue=queue.filter(q=>q.part.scope!==scope);
      const busy=playingKeys();
      for(const part of scopeParts(scope)){
        if(partState(part)!=='loading')parts.delete(partKey(part));
        for(const key of part.keys){
          b64.delete(key);pendingKeys.delete(key);
          const rec=buffers.get(key);
          if(rec&&!busy.has(key)){buffers.delete(key);decodedBytes-=rec.bytes;}
        }
      }
      trace('release',scope);
    }catch(e){logOnce(e,'release');}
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
    try{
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
    }catch(e){logOnce(e,'register');}
  }
  function switchFormat(fmt){
    if(packs.format===fmt)return;
    packs.format=fmt;trace('state','format:'+fmt);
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
          // The format switched mid-load (late ogg decode failure): fetch this part again.
          if(st==='loading'){parts.delete(partKey(next.part));if(wanted.has(next.part.scope))enqueue(next.part.scope,wanted.get(next.part.scope));}
        }else if(st==='loading'){
          if(ok)parts.set(partKey(next.part),'failed');
          else if(!next.retried){next.retried=true;next.notBefore=wallMs()+5000;queue.push(next);parts.set(partKey(next.part),'queued');}
          else{parts.set(partKey(next.part),'failed');trace('miss','pack:'+(next.part.name||next.part.scope));}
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
      const oc=new Off(1,48000,48000),finish=ok=>{if(!probing)return;probing=false;if(!ok)packs.format='m4a';trace('state','probe:'+packs.format);pump();};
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
  const packs={format:null,want,release,ready,onReady,decode:decodeIds,scope:canonicalScope,
    get loading(){return loading?.item.part.name||null;}};
  chooseFormat();
  scheduleLoader();

  // ---- Voices.
  const voices=[],lastStart=new Map(),lastVariant=new Map();
  let resolver=null;
  function capKey(info,busName){
    if(busName==='music')return info.loop?'music':'sting';
    if(busName==='ambience')return info.loop?'bed':'emitter';
    if(busName==='ui')return 'ui';
    const g=info.group;
    return g==='boss'||g==='player'||g==='enemy'?g:'world';
  }
  function destination(info,opts){
    const want=String(opts.bus||info.bus||'sfx');
    if(N[want]&&want!=='sfx'&&want!=='master')return {node:N[want],bus:want.split('.')[0]};
    if(want==='sfx'||want.startsWith('sfx')){const g=SFX_GROUPS.includes(info.group)?info.group:'world';return {node:N['sfx.'+g],bus:'sfx'};}
    return {node:N.sfx,bus:'sfx'};
  }
  function pickVariant(id,info){
    const ready=info.files.filter(hasKey);
    if(!ready.length)return null;
    if(ready.length===1)return ready[0];
    const last=lastVariant.get(id),choices=ready.filter(k=>k!==last);
    return choices[Math.floor(random()*choices.length)]||ready[0];
  }
  function jitterFor(id,info){
    if(Number.isFinite(info.pitchJitter))return info.pitchJitter;
    return /footstep|_impact|_hit/.test(id)?.06:.03;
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
  function sweep(){
    const t=now();
    for(let i=voices.length-1;i>=0;i--){const v=voices[i];if(v.ended||t>v.endsAt+.1){v.ended=true;voices.splice(i,1);}}
  }
  function makeVoice(id,key,info,buffer,opts,route,cap,priority,fmt){
    const t=ctx.currentTime,loop=Boolean(opts.loop??info.loop),oneShot=!loop;
    const src=ctx.createBufferSource();src.buffer=buffer;
    let rate=Number.isFinite(opts.rate)?opts.rate:1;
    const jitter=oneShot&&route.bus!=='music'?(Number.isFinite(opts.pitchJitter)?opts.pitchJitter:jitterFor(id,info)):0;
    if(jitter)rate*=1+(random()*2-1)*jitter;
    src.playbackRate.value=rate;
    let offset=Math.max(0,Number(opts.offset)||0),lp=null;
    if(loop){
      lp=loopPoints(info,buffer,fmt);src.loop=true;src.loopStart=lp.start;src.loopEnd=lp.end;
      const body=lp.end-lp.start;
      offset=lp.start+(body>0?offset%body:0);
    }
    if(offset>=(buffer.duration||Infinity))return null;
    let db=(Number(info.gainDb)||0)+(Number(opts.gainDb)||0);
    if(oneShot&&route.bus!=='music'&&opts.gainJitter!==false)db+=(random()*2-1)*1.5;
    const level=dbToGain(db),g=ctx.createGain();
    const when=Math.max(t,Number.isFinite(opts.at)?opts.at:t+(Math.max(0,Number(opts.delay)||0)));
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
    const voice={id,key,bus:route.bus,cap,priority,loop,source:src,gain:g,panner:pan,level,rate,
      startAt:when,offset,duration:buffer.duration||0,loopStart:lp?.start??0,loopEnd:lp?.end??0,
      endsAt:loop?Infinity:when+Math.max(0,(buffer.duration||0)-offset)/Math.max(rate,.01),
      ended:false,stopping:false,stopAt:Infinity,bumped:0,
      live(){return !this.ended&&!this.stopping;},
      stop(fade=.05,at){
        if(this.ended)return;
        const s=Math.max(ctx.currentTime,Number.isFinite(at)?at:ctx.currentTime),f=Math.max(.005,Number(fade)||0);
        if(this.stopping&&s+f>=this.stopAt)return; // an earlier stop is already scheduled
        this.stopping=true;this.stopAt=s+f;
        param(g.gain,0,s,f);
        try{src.stop(Math.max(s+f+.01,this.startAt));}catch{/* already stopped */}
        this.endsAt=Math.min(this.endsAt,s+f+.01);
      },
      fadeTo(value,at,dur){param(g.gain,value,at??ctx.currentTime,dur??.05);},
      fadeDb(db,at,dur){param(g.gain,this.level*dbToGain(db),at??ctx.currentTime,dur??.05);},
      setRate(value,at,dur){param(src.playbackRate,value,at??ctx.currentTime,dur??0);},
      bump(){if(this.bumped>=2)return;this.bumped++;param(g.gain,this.level*dbToGain(1.5*this.bumped),ctx.currentTime,.01);}
    };
    src.onended=()=>{voice.ended=true;const i=voices.indexOf(voice);if(i>=0)voices.splice(i,1);};
    try{src.start(when,offset);}catch(e){logOnce(e,'start');return null;}
    voices.push(voice);
    return voice;
  }
  function play(id,opts){
    try{
      opts=opts&&typeof opts==='object'?opts:{};
      id=String(id||'');
      if(!ctx||!N.master)return miss('play:'+id);
      const info=soundInfo.get(id);
      if(!info)return miss('unknown:'+id);
      const loop=Boolean(opts.loop??info.loop);
      if(!loop&&ctx.state!=='running')return null;
      if(!loop&&!opts.noBudget){
        if(!budgetOk()){trace('miss','budget:'+id);return null;}
      }
      const key=pickVariant(id,info);
      if(!key){if(hasData(id))decodeIds([id]);return miss('buffer:'+id);}
      const t=ctx.currentTime,route=destination(info,opts),cap=capKey(info,route.bus);
      sweep();
      if(!loop&&!Number.isFinite(opts.at)&&!(opts.delay>0)){
        const last=lastStart.get(id);
        if(last&&last.voice.live()&&t-last.at<COALESCE){last.voice.bump();return last.voice;}
      }
      const priority=Number.isFinite(opts.priority)?opts.priority:Number.isFinite(info.priority)?info.priority:DEFAULT_PRIORITY[info.group]??50;
      const same=voices.filter(v=>v.id===id&&v.live()).sort((a,b)=>a.startAt-b.startAt);
      const maxInstances=Number.isFinite(info.maxInstances)&&info.maxInstances>0?info.maxInstances:4;
      while(same.length>=maxInstances)same.shift().stop(.015);
      const group=voices.filter(v=>v.cap===cap&&v.live()).sort((a,b)=>a.startAt-b.startAt);
      const limit=GROUP_CAPS[cap]??8;
      if(group.length>=limit){
        const victim=group.find(v=>v.priority<=priority);
        if(!victim){trace('miss','cap:'+id);return null;}
        victim.stop(.015);
      }
      const voice=makeVoice(id,key,info,buffers.get(key).buffer,opts,route,cap,priority,buffers.get(key).fmt);
      if(!voice)return null;
      buffers.get(key).used=wallMs();
      lastVariant.set(id,key);
      if(!loop){if(!opts.noBudget)frameStarts++;lastStart.set(id,{at:t,voice});}
      if(info.duck==='impact')duck('impact');
      trace('play',id);
      return voice;
    }catch(e){logOnce(e,'play');return null;}
  }
  function emit(event,opts){
    try{
      const ids=resolve(event);
      if(!ids.length)return miss('event:'+event);
      for(const id of ids)if(has(id)){trace('event',event);return play(id,opts);}
      const loadable=ids.find(hasData);
      if(loadable)decodeIds([loadable]);
      return miss('event:'+event);
    }catch(e){logOnce(e,'emit');return null;}
  }
  function stop(target,opts){
    try{
      const fade=opts&&Number.isFinite(opts.fade)?opts.fade:.05;
      if(target&&typeof target==='object'&&typeof target.stop==='function'){target.stop(fade);return;}
      for(const v of voices.filter(v=>v.id===String(target)))v.stop(fade);
    }catch(e){logOnce(e,'stop');}
  }
  function legacy(key,length,volume){
    try{
      if(!ctx||ctx.state!=='running')return false;
      if(!budgetOk())return true; // a flood (test loops, catch-up): swallow it, synth included
      frameStarts++;
      if(typeof resolver!=='function')return false;
      const r=resolver(String(key),length,volume);
      if(!r||!r.event)return false;
      return Boolean(emit(r.event,{x:r.x,delay:r.delay,gainDb:r.gainDb,noBudget:true}));
    }catch(e){logOnce(e,'legacy');return false;}
  }
  function panFor(x,viewLeft=0,viewWidth=1280){
    const w=Number(viewWidth)||1280,p=((Number(x)-(Number(viewLeft)||0))/w)*2-1;
    return Number.isFinite(p)?clamp(p,-1,1)*.6:0;
  }

  const mix={
    get music(){return mixSettings.music;},
    get sfx(){return mixSettings.sfx;},
    setMusic(v){setMix('music',v);},
    setSfx(v){setMix('sfx',v);},
    onChange(fn){if(typeof fn!=='function')return()=>{};mixListeners.add(fn);try{fn({...mixSettings});}catch(e){logOnce(e,'mix');}return()=>mixListeners.delete(fn);}
  };
  function setMix(k,v){
    try{
      mixSettings[k]=clamp(Math.round(Number(v)*20)/20||0,0,1);
      try{root.localStorage?.setItem(MIX_KEY,JSON.stringify(mixSettings));}catch{/* storage refused */}
      if(ctx&&N.master){
        if(k==='music')param(N['music.user'].gain,mixSettings.music,ctx.currentTime,.03);
        else{param(N['sfx.user'].gain,mixSettings.sfx,ctx.currentTime,.03);param(N['amb.user'].gain,mixSettings.sfx,ctx.currentTime,.03);}
      }
      for(const fn of [...mixListeners]){try{fn({...mixSettings});}catch(e){logOnce(e,'mix');}}
    }catch(e){logOnce(e,'mix');}
  }

  const api={
    __engine:true,
    context(){return ctx;},
    unlock,adopt,onContext,
    get state(){return getState();},
    now,bus,play,emit,has,stop,legacy,
    setLegacyResolver(fn){resolver=typeof fn==='function'?fn:null;},
    duck,onFrame,panFor,packs,mix,
    director:null,
    debug,
    // Additive to §4.8 (used by story-audio.js and music-director.js):
    info(id){return soundInfo.get(String(id))||null;},
    resolve(event){return [...resolve(event)];},
    automate,
    masterLevel:setMasterLevel,
    simTick(){simTicks++;},
    random,
    get index(){return index;}
  };
  root.ArcadeSound=api;
  root.ArcadeSoundPacks={register};
  // Node tests only: internals behind an obviously private name.
  api.__test={voices,buffers,b64,wanted,parts,get queue(){return queue;},get decodedBytes(){return decodedBytes;},capBytes,
    tick,frame,openLoader,duckActive,get duckApplied(){return duckApplied;},seed(n){seed=(n>>>0)||1;},nodes:()=>N};
})(typeof window!=='undefined'?window:globalThis);
