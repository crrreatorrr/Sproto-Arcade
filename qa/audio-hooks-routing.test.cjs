#!/usr/bin/env node
/* Audio routing: one AudioContext per page, and every fallback or legacy sound path ends at the
 * engine's limiter, never straight at ctx.destination (docs/audio/SOUND_ARCHITECTURE.md §4.3, §4.9).
 * Node only, a fake Web Audio graph in a vm, with the real sound-engine.js, music-director.js,
 * story-audio.js and audio-hooks.js, game.js's own sound() and rework.js's tone() (both extracted
 * from their files unchanged). Checks:
 *   1. game.js sound(), with the engine and the facade loaded, never reaches its fallback oscillator
 *      to destination: the engine's context (bridged into game.js's `audio`) plays every synth voice
 *      and the unlisted triangle sweep through sfx.legacy; a *different* running context handed to
 *      sound() is dropped (nothing on it); a stopped shared context returns early.
 *   2. game.js's own `new AudioContext()` (made before the engine had one) is adopted as the one
 *      shared context by the facade.
 *   3. The synth music sequencer (the director's fallback), ArcadeAudio.beep and rework.js tone()
 *      end at the limiter; tone() never creates a context, with or without the engine.
 *   4. Static scan: no browser script outside sound-engine.js and story-audio.js connects to a
 *      destination or creates an AudioContext, except the documented game.js residual (its
 *      fallback for a page without story-audio.js; game.js is in the server bundle and is never
 *      edited).
 * Usage: node qa/audio-hooks-routing.test.cjs [repoRoot] */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const ENGINE=read('sound-engine.js'),DIRECTOR=read('music-director.js'),FACADE=read('story-audio.js'),HOOKS=read('audio-hooks.js');
const GAME=read('game.js'),REWORK=read('rework.js');
const SOUND_FN=(GAME.match(/^function sound\(freq, end, length, volume = \.04\) \{[\s\S]*?^\}$/m)||[])[0];
const TONE_FN=(REWORK.match(/^function tone\(hz=420\)\{.*\}$/m)||[])[0];
assert.ok(SOUND_FN,'game.js sound() found');
assert.ok(TONE_FN,'rework.js tone() found');

// ---- A fake Web Audio graph that records every connection.
class Param{constructor(v){this.value=v;}setValueAtTime(v){this.value=v;return this;}linearRampToValueAtTime(v){this.value=v;return this;}
  exponentialRampToValueAtTime(v){this.value=v;return this;}setTargetAtTime(v){this.value=v;return this;}cancelScheduledValues(){return this;}cancelAndHoldAtTime(){return this;}}
class Node{constructor(ctx,kind){this.ctx=ctx;this.kind=kind;this.outputs=[];ctx.nodes.push(this);}connect(n){this.outputs.push(n);return n;}disconnect(){this.outputs=[];}}
let made=0;
class Ctx{
  constructor(){made++;this.state='running';this.currentTime=0;this.sampleRate=48000;this.nodes=[];this.destination=new Node(this,'destination');this.listeners={};}
  createGain(){const n=new Node(this,'gain');n.gain=new Param(1);return n;}
  createDynamicsCompressor(){const n=new Node(this,'compressor');for(const k of ['threshold','knee','ratio','attack','release'])n[k]=new Param(0);return n;}
  createBiquadFilter(){const n=new Node(this,'biquad');n.frequency=new Param(350);n.Q=new Param(1);n.gain=new Param(0);return n;}
  createOscillator(){const n=new Node(this,'oscillator');n.frequency=new Param(440);n.start=()=>{};n.stop=()=>{};return n;}
  createStereoPanner(){const n=new Node(this,'panner');n.pan=new Param(0);return n;}
  createBuffer(channels,length,rate){return {numberOfChannels:channels,length,sampleRate:rate,duration:length/rate,getChannelData:()=>new Float32Array(length)};}
  createBufferSource(){const n=new Node(this,'source');n.playbackRate=new Param(1);n.start=()=>{};n.stop=()=>{};return n;}
  decodeAudioData(){return Promise.reject(Error('no data'));}
  resume(){this.state='running';return Promise.resolve();}
  suspend(){this.state='suspended';return Promise.resolve();}
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}
}
const SOURCES=new Set(['oscillator','source']);
/** Every source node's downstream paths, as kind chains ending where the graph ends. */
function sourcePaths(ctx){
  const out=[];
  const walk=(node,trail,seen)=>{
    if(seen.has(node))return;seen=new Set(seen).add(node);
    if(!node.outputs.length){out.push([...trail,node]);return;}
    for(const next of node.outputs)walk(next,[...trail,node],seen);
  };
  for(const n of ctx.nodes)if(SOURCES.has(n.kind))walk(n,[],new Set());
  return out;
}
/** The engine's limiter: the one compressor that feeds the destination. */
const limiterOf=ctx=>ctx.nodes.find(n=>n.kind==='compressor'&&n.outputs.includes(ctx.destination));
function assertRoutedToLimiter(ctx,label,{unlock=1}={}){
  const limiter=limiterOf(ctx);
  assert.ok(limiter,label+': the engine limiter feeds the destination');
  const into=ctx.nodes.filter(n=>n.outputs.includes(ctx.destination));
  // The engine's 1-sample silent iOS unlock buffer is the only other node allowed on the destination.
  const direct=into.filter(n=>n!==limiter);
  assert.ok(direct.length<=unlock&&direct.every(n=>n.kind==='source'),label+': only the limiter (and the silent unlock buffer) reach the destination, got '+direct.map(n=>n.kind).join(','));
  let checked=0;
  for(const p of sourcePaths(ctx)){
    const head=p[0];
    if(direct.includes(head))continue;
    // Each path that ends at the destination passes the limiter; a dangling path (not connected)
    // would be silent, which is also not a bypass.
    if(p[p.length-1]===ctx.destination){assert.ok(p.includes(limiter),label+': a '+head.kind+' reaches the destination without the limiter');checked++;}
  }
  return checked;
}

function page({engine=true}={}){
  const listeners={},intervals=[],timeouts=[];
  const store=new Map();
  const w={console:{warn(){},log(){},error(){}},Buffer,
    document:{hidden:false,readyState:'complete',addEventListener(){},createElement:()=>({canPlayType:()=>'probably',remove(){}}),head:{appendChild(){}}},
    localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v))},
    performance:{now:()=>0},atob:s=>Buffer.from(s,'base64').toString('binary'),
    setInterval:fn=>{intervals.push(fn);return intervals.length;},clearInterval(id){intervals[id-1]=null;},
    setTimeout:fn=>{timeouts.push(fn);return timeouts.length;},clearTimeout(){},
    requestAnimationFrame:()=>1,addEventListener(type,fn){(listeners[type]??=[]).push(fn);},
    navigator:{userAgent:'node'},location:{search:'',hostname:''},AudioContext:Ctx,
    // A run theme the index names but no pack delivers: the director falls back to the synth.
    ArcadeSoundIndex:{version:'000000000000',formats:{ogg:'audio/ogg',m4a:'audio/mp4'},triggers:{},scopes:{},
      sounds:{mus_boss_marina_p1:{bus:'music',group:'world',variants:1,loop:true,priority:100,maxInstances:1,gainDb:0,scope:'encounter:marina',bpm:110,beatsPerBar:4,bars:4,files:['mus_boss_marina_p1']}}}};
  w.window=w;
  const context=vm.createContext(w);
  const run=(src,file)=>vm.runInContext(src,context,{filename:file});
  // game.js's globals that sound() reads (top-level bindings, as in the page).
  run('let audio; let phaseShift=0; let boss=null; const STAGE_BLAST=54; function isCodebreak(){return false;}','game-globals.js');
  if(engine){run(ENGINE,'sound-engine.js');run(DIRECTOR,'music-director.js');}
  run(FACADE,'story-audio.js');
  if(engine)run(HOOKS,'audio-hooks.js');
  run(SOUND_FN+';globalThis.__sound=sound;','game.js#sound');
  run(TONE_FN+';globalThis.__tone=tone;','rework.js#tone');
  return {w,run,gesture(type='pointerdown'){for(const fn of listeners[type]||[])fn({type});},
    tick(){for(const fn of intervals.slice())if(fn)fn();},get audio(){return run('audio');},set audio(v){w.__next=v;run('audio=globalThis.__next;');}};
}
const checks=[];
function check(name,fn){fn();checks.push(name);}

check('one context: the first gesture makes it and the hooks bridge it into game.js `audio`',()=>{
  made=0;
  const p=page();
  assert.equal(p.audio,undefined,'no context before a gesture');
  p.gesture();p.gesture('click');
  assert.equal(made,1,'exactly one context for the page');
  assert.equal(p.audio,p.w.ArcadeSound.context(),'game.js `audio` is the engine context');
});

check('game.js sound(): every voice and the unlisted sweep go through sfx.legacy to the limiter',()=>{
  const p=page();p.gesture();
  const ctx=p.w.ArcadeSound.context(),A=p.w.ArcadeAudio;
  for(const key of [...A.voices,'555:140','380:140'])p.w.__sound(...key.split(':').map(Number),.12,.04);
  const legacy=p.w.ArcadeSound.bus('sfx.legacy');
  assert.ok(ctx.nodes.some(n=>SOURCES.has(n.kind)),'voices were made');
  const reached=assertRoutedToLimiter(ctx,'sound()');
  assert.ok(reached>=A.voices.length,'every voice reached the limiter ('+reached+')');
  const legacyFed=ctx.nodes.filter(n=>n.outputs.includes(legacy)).length;
  assert.ok(legacyFed>0,'synth voices feed the sfx.legacy bus');
});

check('game.js sound() with a different running context: dropped, nothing plays on it',()=>{
  const p=page();p.gesture();
  const other=new Ctx();p.audio=other;
  const before=other.nodes.length;
  p.w.__sound(500,250,.1,.04);p.w.__sound(555,140,.1,.04);
  assert.equal(other.nodes.length,before,'no node on the foreign context');
  assert.equal(other.destination.outputs.length,0);
  assert.ok(!other.nodes.some(n=>n.outputs.includes(other.destination)),'nothing reaches its destination');
});

check('game.js sound() with the shared context stopped: returns before any node',()=>{
  const p=page();p.gesture();
  const ctx=p.w.ArcadeSound.context(),before=ctx.nodes.length;
  ctx.state='suspended';
  p.w.__sound(500,250,.1,.04);
  assert.equal(ctx.nodes.length,before);
});

check('game.js `new AudioContext()` made before the engine had one is adopted as the shared context',()=>{
  made=0;
  const p=page();
  const own=new Ctx();p.audio=own;          // game.js:3764 when the engine has no context yet
  p.w.ArcadeAudio.music.start(own,1,1);       // storyRunStart → facade → ArcadeSound.adopt
  assert.equal(p.w.ArcadeSound.context(),own,'the engine adopted game.js\'s context');
  p.gesture();
  assert.equal(made,1,'a later gesture makes no second context');
  p.w.__sound(500,250,.1,.04);p.w.__sound(135,47,.1,.04);
  assertRoutedToLimiter(own,'adopted',{unlock:0});
});

check('synth music (the director\'s fallback when a theme has no buffer) ends at the limiter',()=>{
  const p=page();p.gesture();
  const ctx=p.w.ArcadeSound.context();
  p.w.ArcadeAudio.music.start(ctx,1,1);
  // The director waits for a buffer, then starts the sequencer: run the engine ticks past the wait.
  for(let t=0;t<=8;t+=.25){ctx.currentTime=t;p.w.ArcadeSound.__test.tick();}
  const synthBus=p.w.ArcadeSound.bus('music.synth');
  assert.ok((p.w.ArcadeSound.director.history||[]).some(h=>h.kind==='synth'&&/^start/.test(h.name)),'synth fallback started: '+JSON.stringify((p.w.ArcadeSound.director.history||[]).slice(-6)));
  const fed=ctx.nodes.filter(n=>n.outputs.includes(synthBus)).length;
  assert.ok(fed>0,'the sequencer played into music.synth');
  assertRoutedToLimiter(ctx,'synth music');
});

check('ArcadeAudio.beep and rework.js tone(): the ui bus to the limiter; tone() never makes a context',()=>{
  made=0;
  const p=page();
  p.w.__tone(420);
  assert.equal(made,0,'tone() before any gesture makes no context');
  p.gesture();
  const ctx=p.w.ArcadeSound.context();
  p.w.__tone(420);p.w.__tone(580);
  const ui=p.w.ArcadeSound.bus('ui');
  assert.ok(ctx.nodes.some(n=>n.outputs.includes(ui)),'the beep feeds the ui bus');
  assertRoutedToLimiter(ctx,'tone');
  assert.equal(made,1);
  // A page without the engine: tone() stays silent and makes no context.
  made=0;
  const bare=page({engine:false});
  bare.w.__tone(420);
  assert.equal(made,0,'no engine: tone() makes no context');
  assert.equal(bare.w.ArcadeAudio.beep(420),false,'no engine: beep() hands back');
});

check('static scan: nothing outside the audio files creates a context or connects to a destination',()=>{
  const AUDIO_FILES=new Set(['sound-engine.js','story-audio.js']);
  // game.js: the fallback for a page without story-audio.js (sound() after ArcadeAudio.sfx returns
  // false) and the context made in the Start click when the engine has none (adopted, see above).
  const ALLOWED={'game.js':[/oscillator\.connect\(gain\)\.connect\(audio\.destination\)/,/if \(!audio && window\.AudioContext\) audio=new AudioContext\(\);/]};
  // The page scripts: the repo root plus the Trials runtime and stages.
  const files=fs.readdirSync(root).filter(f=>f.endsWith('.js')&&!AUDIO_FILES.has(f));
  const walk=dir=>{for(const e of fs.readdirSync(path.join(root,dir),{withFileTypes:true})){
    const f=dir+'/'+e.name;
    if(e.isDirectory()){if(e.name!=='fixtures'&&e.name!=='node_modules')walk(f);}else if(e.name.endsWith('.js')&&!/\.test\.js$/.test(e.name))files.push(f);}};
  for(const dir of ['runtime','stages'])if(fs.existsSync(path.join(root,dir)))walk(dir);
  const offenders=[];let allowedHits=0;
  for(const f of files){
    const lines=read(f).split('\n');
    lines.forEach((line,i)=>{
      const code=line.replace(/\/\/.*$/,'');
      if(!/[\w)\]]\.destination\b|new\s*\(?\s*(window\.)?(webkit)?AudioContext|webkitAudioContext\s*\)|new Audio\(|createMediaElementSource/.test(code))return;
      if((ALLOWED[f]||[]).some(re=>re.test(code))){allowedHits++;return;}
      if(/typeof window\.AudioContext|AudioContext\|\|/.test(code)&&!/new\s/.test(code))return;
      offenders.push(f+':'+(i+1)+': '+line.trim().slice(0,120));
    });
  }
  assert.deepEqual(offenders,[],'direct audio outside the engine');
  assert.equal(allowedHits,2,'the scan still sees the two documented game.js lines');
});

console.log(JSON.stringify({status:'passed',kind:'audio-hooks-routing',checks,
  residual:'game.js sound() keeps its own oscillator to audio.destination for a page that loads game.js without story-audio.js (or with a story-audio.js that fails to load). Both game pages load the facade and the engine, where that path is unreachable (checks 2-4). game.js is in the server bundle and is not edited.'},null,1));
