/* Sound engine (sound-engine.js) against a fake Web Audio context in a vm: bus graph and limiter,
 * voice caps, priority stealing, coalescing, the per-frame budget, variants, jitter, panning,
 * trigger specificity, legacy() fallback, ducks, loop points, pack loading on file:// (script
 * injection, one format), storage keys, and no throws with no context or index. Also the
 * story-audio.js facade routed through the engine and the director. docs/audio/SOUND_ARCHITECTURE.md §3, §4, §8.
 * Usage: node qa/audio-engine.test.cjs [repoRoot] */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const ENGINE=read('sound-engine.js'),DIRECTOR=read('music-director.js'),FACADE=read('story-audio.js');
const db=g=>20*Math.log10(g);
const near=(a,b,msg,eps=1e-6)=>assert.ok(Math.abs(a-b)<=eps,`${msg}: ${a} vs ${b}`);

// ---- Fake Web Audio.
class Param{
  constructor(v){this.value=v;this.events=[];}
  setValueAtTime(v,t){this.events.push(['set',v,t]);this.value=v;return this;}
  linearRampToValueAtTime(v,t){this.events.push(['lin',v,t]);this.value=v;return this;}
  exponentialRampToValueAtTime(v,t){this.events.push(['exp',v,t]);this.value=v;return this;}
  setTargetAtTime(v,t,c){this.events.push(['target',v,t,c]);this.value=v;return this;}
  cancelScheduledValues(t){this.events.push(['cancel',t]);return this;}
  cancelAndHoldAtTime(t){this.events.push(['hold',t]);return this;}
}
class FakeNode{constructor(ctx,kind){this.ctx=ctx;this.kind=kind;this.outputs=[];ctx.nodes.push(this);}connect(n){this.outputs.push(n);return n;}disconnect(){}}
class FakeContext{
  constructor(){this.state='running';this.currentTime=0;this.sampleRate=48000;this.nodes=[];this.sources=[];this.destination=new FakeNode(this,'destination');this.decodes=0;}
  createGain(){const n=new FakeNode(this,'gain');n.gain=new Param(1);return n;}
  createDynamicsCompressor(){const n=new FakeNode(this,'compressor');for(const [k,v] of Object.entries({threshold:-24,knee:30,ratio:12,attack:.003,release:.25}))n[k]=new Param(v);return n;}
  createBiquadFilter(){const n=new FakeNode(this,'biquad');n.type='lowpass';n.frequency=new Param(350);n.Q=new Param(1);n.gain=new Param(0);return n;}
  createOscillator(){const n=new FakeNode(this,'oscillator');n.type='sine';n.frequency=new Param(440);n.start=()=>{};n.stop=()=>{};return n;}
  createStereoPanner(){const n=new FakeNode(this,'panner');n.pan=new Param(0);return n;}
  createBuffer(channels,length,rate){return {numberOfChannels:channels,length,sampleRate:rate,duration:length/rate,getChannelData:()=>new Float32Array(length)};}
  createBufferSource(){
    const n=new FakeNode(this,'source');n.playbackRate=new Param(1);n.loop=false;n.loopStart=0;n.loopEnd=0;n.starts=[];n.stops=[];
    n.start=(when=0,offset=0)=>{n.starts.push([when,offset]);};n.stop=t=>{n.stops.push(t);};
    this.sources.push(n);return n;
  }
  decodeAudioData(buffer,ok,bad){
    this.decodes++;
    let spec;
    try{spec=JSON.parse(Buffer.from(buffer).toString('utf8'));}catch{spec={fail:true};}
    if(spec.fail){const e=new Error('cannot decode');bad?.(e);return Promise.reject(e).catch(()=>{});}
    const b={duration:spec.duration||1,length:Math.round((spec.duration||1)*48000),numberOfChannels:spec.channels||2,sampleRate:48000};
    ok?.(b);return Promise.resolve(b);
  }
  resume(){this.state='running';return Promise.resolve();}
  suspend(){this.state='suspended';return Promise.resolve();}
  addEventListener(){}
}
const blob=spec=>Buffer.from(JSON.stringify(spec)).toString('base64');

/** A vm "page": window with fake timers, rAF, storage, document and Web Audio. */
function page({index,audio=true,canOgg='probably',storage={}}={}){
  const store=new Map(Object.entries(storage)),listeners={},docListeners={},appended=[],frames=[];
  let wall=1000;
  const document={hidden:false,readyState:'loading',
    createElement(tag){if(tag==='audio')return {canPlayType:()=>canOgg};const el={tag,removed:false,remove(){el.removed=true;}};return el;},
    head:{appendChild(el){appended.push(el);}},addEventListener(type,fn){(docListeners[type]??=[]).push(fn);}};
  const w={console,document,Buffer,
    atob:s=>Buffer.from(s,'base64').toString('binary'),
    localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v))},
    performance:{now:()=>wall},
    setInterval:()=>1,clearInterval(){},setTimeout:()=>1,clearTimeout(){},
    requestAnimationFrame:fn=>{frames.push(fn);return frames.length;},
    addEventListener(type,fn){(listeners[type]??=[]).push(fn);},
    navigator:{userAgent:'node',deviceMemory:8},location:{search:'?audioDebug=1',hostname:''}};
  if(audio){w.AudioContext=FakeContext;}
  if(index)w.ArcadeSoundIndex=index;
  w.window=w;
  const context=vm.createContext(w);
  const run=(src,file)=>vm.runInContext(src,context,{filename:file});
  run(ENGINE,'sound-engine.js');
  const S=w.ArcadeSound;
  return {w,S,store,appended,frames,run,
    gesture(type='pointerdown'){for(const fn of listeners[type]||[])fn({type});},
    ctx(){return S.context();},
    at(t){S.context().currentTime=t;},
    wall(ms){wall+=ms;},
    frame(){const fns=frames.splice(0);for(const fn of fns)fn(wall);},
    flush:()=>new Promise(r=>setImmediate(r))};
}
/** An index with a few test sounds, all in boot unless noted. */
function testIndex(){
  const sounds={
    sfx_boss_slam:{bus:'sfx',group:'boss',variants:1,loop:false,priority:90,maxInstances:2,gainDb:0,pitchJitter:.03,scope:'boot',duck:'impact',files:['sfx_boss_slam']},
    sfx_player_fire:{bus:'sfx',group:'player',variants:3,loop:false,priority:70,maxInstances:4,gainDb:-2,pitchJitter:.03,scope:'boot',files:['sfx_player_fire_01','sfx_player_fire_02','sfx_player_fire_03']},
    sfx_world_tick:{bus:'sfx',group:'world',variants:1,loop:false,priority:30,maxInstances:20,gainDb:0,scope:'boot',files:['sfx_world_tick']},
    sfx_world_footstep:{bus:'sfx',group:'world',variants:1,loop:false,priority:30,maxInstances:20,gainDb:0,scope:'boot',files:['sfx_world_footstep']},
    sfx_boss_generic_fire:{bus:'sfx',group:'boss',variants:1,loop:false,priority:90,maxInstances:4,gainDb:0,scope:'boot',files:['sfx_boss_generic_fire']},
    sfx_boss_marina_windup:{bus:'sfx',group:'boss',variants:1,loop:false,priority:90,maxInstances:4,gainDb:0,scope:'boot',files:['sfx_boss_marina_windup']},
    ui_move:{bus:'ui',group:'ui',variants:1,loop:false,priority:40,maxInstances:3,gainDb:0,pitchJitter:.02,scope:'boot',files:['ui_move']},
    mus_menu_cabinet:{bus:'music',group:'world',variants:1,loop:true,priority:100,maxInstances:1,gainDb:0,pitchJitter:0,scope:'boot',bpm:110,beatsPerBar:4,bars:4,files:['mus_menu_cabinet']},
    mus_boss_marina_p1:{bus:'music',group:'world',variants:1,loop:true,priority:100,maxInstances:1,gainDb:0,pitchJitter:0,scope:'encounter:marina',bpm:110,beatsPerBar:4,bars:4,files:['mus_boss_marina_p1']},
    mus_boss_marina_p2:{bus:'music',group:'world',variants:1,loop:true,priority:100,maxInstances:1,gainDb:0,pitchJitter:0,scope:'encounter:marina',bpm:110,beatsPerBar:4,bars:4,files:['mus_boss_marina_p2']}
  };
  const triggers={'player.fire':['sfx_player_fire'],'boss.marina.p1.A.windup':['sfx_boss_marina_windup'],'boss.*.p*.*.fire':['sfx_boss_generic_fire'],
    'boss.marina.*.*.fire':['sfx_boss_slam'],'boss.*.move.drop.impact':['sfx_boss_slam'],'ui.move':['ui_move'],'world.tick':['sfx_world_tick']};
  const part=(scope,name,ids)=>({name,ids,ogg:{file:`audio/packs/${name}.ogg.js`,hash:'aaaaaaaaaaaa',bytes:10},m4a:{file:`audio/packs/${name}.m4a.js`,hash:'bbbbbbbbbbbb',bytes:10}});
  const bootIds=Object.keys(sounds).filter(id=>sounds[id].scope==='boot');
  return {version:'0123456789ab',formats:{ogg:'audio/ogg; codecs="opus"',m4a:'audio/mp4; codecs="mp4a.40.2"'},sounds,triggers,
    scopes:{boot:{parts:[part('boot','boot',bootIds)]},
      'encounter:marina':{parts:[part('encounter:marina','encounter-marina',['mus_boss_marina_p1']),part('encounter:marina','encounter-marina.p2',['mus_boss_marina_p2'])]}}};
}
const bar110=4*60/110;
function packData(index,ids,spec=id=>({duration:/^mus_/.test(id)?4*bar110+.02:.4})){
  const map={};
  for(const id of ids)for(const key of index.sounds[id].files)map[key]=blob(spec(id));
  return map;
}
/** A page with the boot pack loaded and decoded. */
async function ready(opts={}){
  const index=testIndex(),p=page({index,...opts});
  p.gesture();
  p.S.__test.openLoader();
  const el=p.appended.at(-1);
  p.w.ArcadeSoundPacks.register('boot','ogg',packData(index,index.scopes.boot.parts[0].ids));
  el.onload();
  await p.flush();await p.flush();
  return {...p,index};
}

const cases=[];
async function check(name,fn){await fn();cases.push(name);}

(async()=>{
  await check('no context, no index, no Web Audio: every call is a safe no-op',async()=>{
    const p=page({audio:false});
    const S=p.S;
    assert.equal(S.state,'none');assert.equal(S.context(),null);
    p.gesture();assert.equal(S.state,'none','no AudioContext constructor: still none');
    assert.equal(S.play('anything'),null);assert.equal(S.emit('player.fire'),null);
    assert.equal(S.legacy('500:250',.1,.04),false);assert.equal(S.has('x'),false);assert.equal(S.bus('music'),null);
    assert.equal(S.now(),0);
    assert.doesNotThrow(()=>{S.stop('x');S.duck('impact');S.duck('bogus');S.packs.release('boot');S.packs.onReady('boot',()=>{});S.automate('music.filter',500);S.setLegacyResolver(null);S.adopt(null);S.unlock();S.onFrame(()=>{})();});
    assert.equal(S.packs.want('boot',2),false,'no index: nothing to want');
    assert.equal(S.packs.ready('boot'),false);
    assert.equal(await S.packs.decode(['x']),true,'decode of nothing resolves');
    assert.equal(S.panFor(NaN),0);
  });

  await check('first gesture creates one context; bus graph and limiter settings',async()=>{
    const p=page({index:testIndex()});
    let seen=0;p.S.onContext(()=>seen++);
    p.gesture('keydown');p.gesture('click');
    const ctx=p.ctx();
    assert.ok(ctx instanceof Object&&ctx.createGain,'context created');assert.equal(seen,1,'onContext once');
    assert.equal(p.S.state,'running');
    let late=0;p.S.onContext(()=>late++);assert.equal(late,1,'late subscribers are called at once');
    assert.equal(p.S.adopt({createGain(){}}),ctx,'adopt keeps the engine context');
    const N=p.S.__test.nodes(),lim=N.limiter;
    assert.deepEqual([lim.threshold.value,lim.knee.value,lim.ratio.value,lim.attack.value,lim.release.value],[-6,0,8,.002,.12]);
    assert.ok(N.master.outputs.includes(lim)&&lim.outputs.includes(ctx.destination),'master → limiter → destination');
    near(db(p.S.bus('music').gain.value),-6,'music bus -6 dB',1e-9);
    near(db(p.S.bus('ambience').gain.value),-3,'ambience bus -3 dB',1e-9);
    near(db(p.S.bus('ui').gain.value),-6,'ui bus -6 dB',1e-9);
    assert.equal(p.S.bus('sfx.legacy').gain.value,1.5,'legacy synth keeps its 1.5 gain');
    assert.equal(N['music.filter'].type,'lowpass');assert.equal(N['music.filter'].frequency.value,20000);
    const glue=N['sfx.glue'];assert.deepEqual([glue.threshold.value,glue.ratio.value,glue.attack.value,glue.release.value],[-14,3,.005,.12]);
    for(const name of ['master','music','music.synth','ambience','sfx','sfx.player','sfx.enemy','sfx.boss','sfx.world','sfx.legacy','ui'])assert.ok(p.S.bus(name),name);
    assert.ok(p.S.bus('ui').outputs.includes(N.master),'ui goes straight to master (never ducked)');
    assert.equal(N.master.gain.value,.8,'default master level');
  });

  await check('storage: master key stays exactly {volume,muted}; sliders use the mix key',async()=>{
    const p=page({index:testIndex(),storage:{'sproto-arcade-audio-v1':JSON.stringify({volume:.5,muted:false})}});
    p.gesture();
    assert.equal(p.S.__test.nodes().master.gain.value,.5,'engine reads the master level');
    p.S.mix.setMusic(.337);p.S.mix.setSfx(2);
    assert.deepEqual(JSON.parse(p.store.get('sproto-arcade-audio-mix-v1')),{music:.35,sfx:1});
    assert.deepEqual(JSON.parse(p.store.get('sproto-arcade-audio-v1')),{volume:.5,muted:false},'master key untouched');
    let heard=null;p.S.mix.onChange(v=>{heard=v;});p.S.mix.setSfx(.4);assert.deepEqual({...heard},{music:.35,sfx:.4});
    assert.equal(p.S.__test.nodes()['music.user'].gain.value,.35);assert.equal(p.S.__test.nodes()['amb.user'].gain.value,.4,'ambience follows the SFX slider');
    p.run(DIRECTOR,'music-director.js');p.run(FACADE,'story-audio.js');
    const A=p.w.ArcadeAudio;
    A.setVolume(.6);A.setMuted(true);
    assert.deepEqual(JSON.parse(p.store.get('sproto-arcade-audio-v1')),{volume:.6,muted:true},'facade writes only {volume,muted}');
    assert.equal(p.S.__test.nodes().master.gain.value,0,'mute reaches the engine master');
    A.setMuted(false);near(p.S.__test.nodes().master.gain.value,.6,'unmute restores the level');
    const q=page({index:testIndex(),storage:{'sproto-arcade-audio-mix-v1':JSON.stringify({music:.2,sfx:.7})}});
    assert.equal(q.S.mix.music,.2);assert.equal(q.S.mix.sfx,.7);
  });

  await check('packs: none before load+idle, one injection at a time, ?v=hash, register, decode on demand',async()=>{
    const index=testIndex(),p=page({index});
    p.gesture();
    assert.equal(p.S.packs.format,'ogg');
    p.S.packs.want('encounter:marina',1);
    assert.equal(p.appended.length,0,'nothing loads before load + idle');
    p.S.__test.openLoader();
    assert.equal(p.appended.length,1,'one script at a time');
    assert.equal(p.appended[0].src,'audio/packs/encounter-marina.ogg.js?v=aaaaaaaaaaaa','current encounter first (priority 1), with its hash');
    p.w.ArcadeSoundPacks.register('encounter:marina','m4a',packData(index,['mus_boss_marina_p1']));
    assert.equal(p.S.packs.ready('encounter:marina'),false,'the other format is ignored');
    let readyCalls=0;p.S.packs.onReady('encounter:marina',()=>readyCalls++);
    p.w.ArcadeSoundPacks.register('encounter:marina','ogg',packData(index,['mus_boss_marina_p1']));
    assert.equal(p.S.packs.ready('encounter:marina'),true);assert.equal(readyCalls,1);
    p.appended[0].onload();
    assert.ok(p.appended[0].removed,'script element removed after registering');
    assert.equal(p.appended.length,2);
    assert.match(p.appended[1].src,/encounter-marina\.p2\.ogg\.js/,'then the P2 part');
    await p.flush();
    assert.equal(p.S.has('mus_boss_marina_p1'),true,'part 0 decoded at once (current scope)');
    p.w.ArcadeSoundPacks.register('encounter:marina','ogg',packData(index,['mus_boss_marina_p2']));p.appended[1].onload();
    await p.flush();
    assert.equal(p.S.has('mus_boss_marina_p2'),false,'P2 waits for decode()');
    assert.equal(await p.S.packs.decode(['mus_boss_marina_p2']),true);assert.equal(p.S.has('mus_boss_marina_p2'),true);
    assert.match(p.appended[2].src,/boot\.ogg\.js/,'boot (priority 2) after the current encounter');
    p.appended[2].onerror();
    assert.equal(p.appended.length,3,'a failed pack waits 5 s before its one retry');
    p.wall(5100);p.S.packs.want('boot',2);
    assert.equal(p.appended.length,4);assert.match(p.appended[3].src,/boot\.ogg\.js/);
    p.appended[3].onerror();p.wall(6000);p.S.packs.want('boot',2);
    assert.equal(p.appended.length,4,'gives up after the retry');
    assert.equal(p.S.packs.ready('encounter:1'),true,'encounter:<level id> is the same scope as encounter:<slug>');
    let numeric=0;p.S.packs.onReady('encounter:1',()=>numeric++);assert.equal(numeric,1);
    assert.equal(p.S.packs.scope('encounter:7'),'encounter:moonkeep');assert.equal(p.S.packs.scope('encounter:marina'),'encounter:marina');
    assert.equal(p.S.packs.scope('boot'),'boot');assert.equal(p.S.packs.scope('encounter:99'),'encounter:99');
    p.S.packs.release('encounter:1');
    assert.equal(p.S.has('mus_boss_marina_p1'),false,'release (numeric form) drops buffers');assert.equal(p.S.packs.ready('encounter:marina'),false);
    assert.equal(p.S.packs.want('encounter:1',4),true,'want accepts the numeric form');
    assert.ok(p.S.__test.wanted.has('encounter:marina')&&!p.S.__test.wanted.has('encounter:1'),'stored under the canonical slug form');
    p.S.packs.release('encounter:marina');
    const m=page({index,canOgg:''});assert.equal(m.S.packs.format,'m4a','no Opus support: m4a');
    m.gesture();m.S.__test.openLoader();assert.match(m.appended[0].src,/boot\.m4a\.js/,'only the chosen format is injected');
  });

  await check('a failing first ogg decode switches to m4a and re-requests',async()=>{
    const index=testIndex(),p=page({index});
    p.gesture();p.S.__test.openLoader();
    p.w.ArcadeSoundPacks.register('boot','ogg',packData(index,index.scopes.boot.parts[0].ids,()=>({fail:true})));
    p.appended[0].onload();
    await p.flush();await p.flush();
    assert.equal(p.S.packs.format,'m4a');
    assert.match(p.appended.at(-1).src,/boot\.m4a\.js/);
    p.w.ArcadeSoundPacks.register('boot','m4a',packData(index,index.scopes.boot.parts[0].ids));p.appended.at(-1).onload();
    await p.flush();await p.flush();
    assert.equal(p.S.has('ui_move'),true,'decoded from m4a');
  });

  await check('loops: explicit loop points, and loopByFormat for the padded .m4a of tools/encode-loop-m4a.mjs',async()=>{
    const body=4*bar110,pre=.2;
    const withLoop=()=>{const index=testIndex();Object.assign(index.sounds.mus_menu_cabinet,{loopStart:0,loopEnd:body,loopByFormat:{m4a:{loopStart:pre,loopEnd:pre+body}}});return index;};
    for(const fmt of ['ogg','m4a']){
      const index=withLoop(),p=page({index,canOgg:fmt==='ogg'?'probably':''});
      assert.equal(p.S.packs.format,fmt);
      p.gesture();p.S.__test.openLoader();
      p.w.ArcadeSoundPacks.register('boot',fmt,packData(index,index.scopes.boot.parts[0].ids,id=>({duration:/^mus_/.test(id)?(fmt==='m4a'?body+2*pre:body):.4})));
      p.appended.at(-1).onload();await p.flush();await p.flush();
      p.at(10);const v=p.S.play('mus_menu_cabinet');
      const start=fmt==='m4a'?pre:0;
      near(v.source.loopStart,start,fmt+' loopStart');near(v.source.loopEnd,start+body,fmt+' loopEnd');
      near(v.source.starts[0][1],start,fmt+' starts at the loop start, past the .m4a pre-roll');
      const w=p.S.play('mus_menu_cabinet',{offset:body+1});near(w.source.starts[0][1],start+1,fmt+' offset wraps inside the loop region');
    }
  });

  await check('voices: maxInstances, group caps, priority steal-oldest, drop when outranked',async()=>{
    const p=await ready();const S=p.S;
    const a=S.play('sfx_boss_slam'),b=(p.at(.1),S.play('sfx_boss_slam'));p.at(.2);const c=S.play('sfx_boss_slam');
    assert.ok(a&&b&&c);assert.ok(a.stopping,'third slam steals the oldest of maxInstances 2');assert.ok(!b.stopping);
    p.frame();
    const ticks=[];for(let i=0;i<6;i++){p.at(1+i*.03);ticks.push(S.play('sfx_world_tick'));}
    assert.ok(ticks.every(Boolean));
    p.at(1.2);p.frame();const step=S.play('sfx_world_footstep');
    assert.ok(step,'equal priority steals the oldest in the world group (cap 6)');assert.ok(ticks[0].stopping);
    p.frame();p.at(1.25);
    const low=S.play('sfx_world_tick',{priority:10});
    assert.equal(low,null,'a lower-priority voice is dropped when the group is full of higher ones');
    const voices=S.__test.voices.filter(v=>v.cap==='world'&&v.live());assert.equal(voices.length,6);
  });

  await check('coalescing within 25 ms; per-frame budget of 24; floods suppressed until the next frame',async()=>{
    const p=await ready();const S=p.S;
    p.at(5);const v=S.play('ui_move'),again=S.play('ui_move');
    assert.equal(again,v,'same id within 25 ms is not restarted');
    assert.equal(v.bumped,1,'the running voice gets +1.5 dB');
    p.at(5.03);assert.notEqual(S.play('ui_move'),v,'after 25 ms a new voice starts');
    p.frame();
    let started=0;for(let i=0;i<40;i++){p.at(6+i*.03);if(S.play('sfx_world_tick'))started++;}
    assert.equal(started,24,'24 one-shots per animation frame');
    assert.equal(S.legacy('500:250',.1,.04),true,'over budget, legacy calls are swallowed (no synth flood)');
    p.frame();p.at(8);assert.ok(S.play('sfx_world_tick'),'the next frame resets the budget');
    for(let i=0;i<9;i++)S.simTick();
    p.at(8.1);assert.equal(S.play('ui_move'),null,'more than 8 ticks without a frame suppresses one-shots');
    p.frame();p.at(8.2);assert.ok(S.play('ui_move'));
    p.wall(60);for(let i=0;i<9;i++)S.simTick();p.wall(60);p.at(8.3);
    assert.ok(S.play('sfx_world_tick'),'with no frames at all, 50 ms of wall clock also resets the budget');
  });

  await check('variants without an immediate repeat; pitch and gain jitter within bounds',async()=>{
    const p=await ready();const S=p.S;
    let prev=null;
    for(let i=0;i<300;i++){
      if(i%20===0)p.frame();
      p.at(10+i*.05);
      const v=S.play('sfx_player_fire');
      assert.ok(v);assert.notEqual(v.key,prev,'no immediate repeat');prev=v.key;
      assert.ok(v.rate>=.97-1e-9&&v.rate<=1.03+1e-9,'pitch ±3%: '+v.rate);
      const g=db(v.level);assert.ok(g>=-2-1.5-1e-9&&g<=-2+1.5+1e-9,'gain ±1.5 dB around gainDb: '+g);
      v.stop(0);
    }
    const loop=S.play('mus_menu_cabinet');assert.equal(loop.rate,1,'music is never jittered');assert.equal(loop.level,1);
    const step=S.__test;assert.ok(step);
  });

  await check('panning: panFor clamps to ±0.6; music, ui and beds are never panned',async()=>{
    const p=await ready();const S=p.S;
    near(S.panFor(640),0,'centre');near(S.panFor(0),-.6,'left');near(S.panFor(1280),.6,'right');
    near(S.panFor(99999),.6,'clamped');near(S.panFor(-500),-.6,'clamped');near(S.panFor(1000,1000,1280),-.6,'trials camera offset');
    p.at(20);const v=S.play('sfx_boss_slam',{x:1280});
    assert.ok(v.panner);near(v.panner.pan.value,.6,'x → pan');
    const u=S.play('ui_move',{x:0});assert.equal(u.panner,null,'ui not panned');
    const m=S.play('mus_menu_cabinet',{pan:1});assert.equal(m.panner,null,'music not panned');
  });

  await check('triggers: exact first, then fewest wildcards, then manifest order; emit needs a decoded buffer',async()=>{
    const p=await ready();const S=p.S;
    assert.deepEqual([...S.resolve('boss.marina.p1.A.windup')],['sfx_boss_marina_windup']);
    assert.deepEqual([...S.resolve('boss.marina.p1.A.fire')],['sfx_boss_slam','sfx_boss_generic_fire'],'2 stars beat 3');
    assert.deepEqual([...S.resolve('boss.ranch.p2.B.fire')],['sfx_boss_generic_fire'],'p* matches inside a segment');
    assert.deepEqual([...S.resolve('boss.ranch.move.drop.impact')],['sfx_boss_slam']);
    assert.deepEqual([...S.resolve('boss.ranch.move.drop')],[],'* is exactly one segment');
    p.at(30);assert.equal(S.emit('boss.marina.p1.A.fire').id,'sfx_boss_slam');
    assert.equal(S.emit('boss.marina.p1.A.nothing'),null);
    assert.equal(S.emit('mus.unknown'),null);
    assert.ok(S.debug.log.some(e=>e.kind==='miss'),'misses are logged in debug mode');
  });

  await check('legacy(): no resolver or no buffer → false (synth plays); decoded → true; delay passes through',async()=>{
    const p=await ready();const S=p.S;
    p.frame();
    assert.equal(S.legacy('500:250',.1,.04),false,'no resolver installed');
    S.setLegacyResolver(key=>key==='500:250'?{event:'player.fire',x:100}:key==='97:38'?{event:'boss.marina.move.drop.impact',delay:.2}:key==='1:1'?{event:'nothing.here'}:null);
    p.at(40);assert.equal(S.legacy('500:250',.1,.04),true);
    assert.equal(S.legacy('1:1',.1,.04),false,'an event with no buffer → synth');
    assert.equal(S.legacy('2:2',.1,.04),false,'resolver null → synth');
    p.at(41);assert.equal(S.legacy('97:38',.2,.05),true);
    const v=S.__test.voices.at(-1);near(v.startAt,41.2,'delay 0.2 s');
    S.setLegacyResolver(()=>{throw Error('expected test error (ignore)');});assert.equal(S.legacy('500:250',.1,.04),false,'a throwing resolver never escapes');
    p.ctx().state='suspended';assert.equal(S.legacy('500:250',.1,.04),false,'not running → false');
  });

  await check('ducks: impact on music only, deepest wins, release after hold; finalBlow spares boss and ui',async()=>{
    const p=await ready();const S=p.S,N=S.__test.nodes();
    p.at(50);S.duck('impact');
    near(N['music.duck'].gain.value,Math.pow(10,-4/20),'impact -4 dB');
    assert.equal(N['amb.duck'].gain.value,1);
    S.duck('finalBlow');
    near(N['music.duck'].gain.value,Math.pow(10,-30/20),'deepest wins');
    near(N['sfx.player.duck'].gain.value,Math.pow(10,-30/20),'player ducked');
    assert.equal(N['sfx.boss.duck'].gain.value,1,'boss never ducked by the final blow');
    assert.equal(N.ui.gain.value,Math.pow(10,-6/20),'ui untouched');
    p.at(50.22);S.__test.tick();
    near(N['music.duck'].gain.value,Math.pow(10,-4/20),'final blow released, impact still held');
    p.at(50.3);S.__test.tick();
    assert.equal(N['music.duck'].gain.value,1,'all released');
    S.duck('pause',true);near(N['amb.duck'].gain.value,Math.pow(10,-10/20),'pause -10 dB on ambience');
    p.at(80);S.__test.tick();near(N['music.duck'].gain.value,Math.pow(10,-10/20),'pause holds');
    S.duck('pause',false);assert.equal(N['music.duck'].gain.value,1);
    p.frame();p.at(81);S.play('sfx_boss_slam');near(N['music.duck'].gain.value,Math.pow(10,-4/20),'duck:"impact" ids duck automatically');
  });

  await check('loops: bar-exact loop points with AAC priming lead; loop offsets wrap; stop fades',async()=>{
    const p=await ready();const S=p.S;
    p.at(60);const v=S.play('mus_menu_cabinet',{at:60.1,fadeIn:1});
    assert.ok(v.source.loop);near(v.source.loopStart,.02,'lead = duration - bars*bar');near(v.source.loopEnd,.02+4*bar110,'loopEnd');
    assert.deepEqual(v.source.starts[0].map(x=>Math.round(x*1e6)/1e6),[60.1,.02],'starts at the lead (bar 0)');
    v.stop(.3,61);assert.ok(v.source.stops[0]>=61.3);
    v.stop(.05,61.5);assert.equal(v.source.stops.length,1,'a later stop does not replace an earlier one');
    v.stop(.05,60.5);assert.equal(v.source.stops.length,2,'an earlier stop does');
    const w=S.play('mus_menu_cabinet',{offset:4*bar110+1});near(w.source.starts[0][1],.02+1,'offset wraps around the loop body');
    S.automate('music.filter',500,{ramp:2});assert.equal(S.__test.nodes()['music.filter'].frequency.value,500);
    S.automate('music.level',-2);near(db(S.__test.nodes()['music.level'].gain.value),-2,'music.level in dB');
  });

  await check('facade: ArcadeAudio routes through the engine and the director; synth on sfx.legacy',async()=>{
    const p=await ready();
    p.run(DIRECTOR,'music-director.js');p.run(FACADE,'story-audio.js');
    const A=p.w.ArcadeAudio,S=p.S,ctx=p.ctx();
    assert.ok(A.voices.length>=12);assert.equal(A.tracks.length,4);
    assert.equal(A.music.playing,null);
    const before=ctx.sources.length,legacyBus=S.bus('sfx.legacy');
    assert.equal(A.sfx(ctx,500,250,.1,.04),true,'no resolver: synth voice');
    assert.ok(ctx.nodes.some(n=>n.outputs.includes(legacyBus)),'synth plays on sfx.legacy');
    assert.equal(ctx.sources.length,before,'no sample source for the synth path');
    S.setLegacyResolver(k=>k==='500:250'?{event:'player.fire'}:null);
    p.frame();p.at(70);
    assert.equal(A.sfx(ctx,500,250,.1,.04),true);assert.ok(ctx.sources.length>before,'sample played');
    assert.equal(A.sfx(ctx,555,140,.1,.03),true,'unlisted pair: the triangle sweep');
    assert.equal(A.music.start(ctx,1,1),true);
    assert.equal(A.music.playing,'harbour');assert.equal(A.music.form,1);assert.equal(A.music.ducked,false);
    assert.equal(S.director.state,'boss_intro');
    A.music.phase(2);assert.equal(A.music.form,2,'form 2 synchronously');
    A.music.duck(true);assert.equal(A.music.ducked,true);A.music.duck(false);assert.equal(A.music.ducked,false);
    A.music.stop();assert.equal(A.music.playing,null);assert.equal(S.director.state,'menu');
    A.music.start(ctx,14,2);assert.equal(A.music.playing,'vault');assert.equal(A.music.form,2);
    A.music.start(ctx,12,1);assert.equal(A.music.form,2,'Codebreak reports form 2');
    // A suspended context: sfx() returns false so game.js keeps its own path.
    ctx.state='suspended';assert.equal(A.sfx(ctx,500,250,.1,.04),false);
  });

  await check('director drives the synth sequencer when a theme has no buffer',async()=>{
    const p=await ready();
    p.run(DIRECTOR,'music-director.js');p.run(FACADE,'story-audio.js');
    const A=p.w.ArcadeAudio,S=p.S,ctx=p.ctx();
    p.at(100);A.music.start(ctx,1,1);
    const n=ctx.sources.length;
    p.at(103);S.__test.tick();p.at(104.5);S.__test.tick();
    assert.ok(S.director.history.some(h=>h.kind==='synth'&&/^start/.test(h.name)),'synth fallback started');
    const synthBus=S.bus('music.synth');
    assert.ok(ctx.nodes.some(n=>n.outputs.includes(synthBus)),'the sequencer plays into music.synth');
    assert.ok(ctx.sources.length>=n,'no crash');
  });

  console.log(JSON.stringify({status:'passed',kind:'audio-engine',cases:cases.length,checks:cases}));
})().catch(error=>{console.log(JSON.stringify({status:'failed',kind:'audio-engine',passed:cases,error:String(error&&error.stack||error)}));process.exitCode=1;});
