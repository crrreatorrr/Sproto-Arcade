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
class FakeNode{constructor(ctx,kind){this.ctx=ctx;this.kind=kind;this.outputs=[];this.disconnected=false;ctx.nodes.push(this);}connect(n){this.outputs.push(n);return n;}disconnect(){this.disconnected=true;this.outputs=[];}}
class FakeContext{
  constructor(){this.state='running';this.currentTime=0;this.sampleRate=48000;this.nodes=[];this.sources=[];this.destination=new FakeNode(this,'destination');this.decodes=0;
    this.listeners={};this.resumes=0;this.suspends=0;this.refuseResume=false;FakeContext.made++;}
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
  resume(){this.resumes++;if(this.refuseResume||this.state==='closed')return Promise.reject(Error('not allowed'));this.setState('running');return Promise.resolve();}
  suspend(){this.suspends++;this.setState('suspended');return Promise.resolve();}
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}
  /** The browser changes the state (iOS interruption, autoplay policy, …): statechange fires. */
  setState(state){if(this.state===state)return;this.state=state;for(const fn of this.listeners.statechange||[])fn({type:'statechange'});}
}
FakeContext.made=0;
const blob=spec=>Buffer.from(JSON.stringify(spec)).toString('base64');

/** A vm "page": window with fake timers, rAF, storage, document and Web Audio. */
function page({index,audio=true,canOgg='probably',storage={},debug=true,search='',navigator={userAgent:'node',deviceMemory:8},consoleImpl=console}={}){
  const store=new Map(Object.entries(storage)),listeners={},docListeners={},appended=[],frames=[],timers=[],intervals=new Map();let intervalId=0;
  let wall=1000;
  const document={hidden:false,readyState:'loading',
    createElement(tag){if(tag==='audio')return {canPlayType:()=>canOgg};const el={tag,removed:false,remove(){el.removed=true;}};return el;},
    head:{appendChild(el){appended.push(el);}},addEventListener(type,fn){(docListeners[type]??=[]).push(fn);}};
  const w={console:consoleImpl,document,Buffer,
    atob:s=>Buffer.from(s,'base64').toString('binary'),
    localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v))},
    performance:{now:()=>wall},
    setInterval:(fn,ms)=>{intervals.set(++intervalId,{fn,ms});return intervalId;},clearInterval:id=>{intervals.delete(id);},setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length;},clearTimeout(){},
    requestAnimationFrame:fn=>{frames.push(fn);return frames.length;},
    addEventListener(type,fn){(listeners[type]??=[]).push(fn);},
    navigator,location:{search:(debug?'?audioDebug=1':'?x=0')+search,hostname:''}};
  if(audio){w.AudioContext=FakeContext;}
  if(index)w.ArcadeSoundIndex=index;
  w.window=w;
  const context=vm.createContext(w);
  const run=(src,file)=>vm.runInContext(src,context,{filename:file});
  run(ENGINE,'sound-engine.js');
  const S=w.ArcadeSound;
  return {w,S,store,appended,frames,run,timers,intervals,
    gesture(type='pointerdown'){for(const fn of listeners[type]||[])fn({type});},
    fire(type){for(const fn of listeners[type]||[])fn({type});},
    setHidden(hidden){document.hidden=hidden;for(const fn of docListeners.visibilitychange||[])fn({type:'visibilitychange'});},
    runTimers(){const due=timers.splice(0);for(const t of due)t.fn();},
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
    mus_boss_marina_p2:{bus:'music',group:'world',variants:1,loop:true,priority:100,maxInstances:1,gainDb:0,pitchJitter:0,scope:'encounter:marina',bpm:110,beatsPerBar:4,bars:4,files:['mus_boss_marina_p2']},
    amb_test_bed:{bus:'ambience',group:'world',variants:1,loop:true,priority:20,maxInstances:2,gainDb:0,pitchJitter:0,scope:'boot',files:['amb_test_bed']},
    sfx_enemy_shot:{bus:'sfx',group:'enemy',variants:1,loop:false,priority:50,maxInstances:20,gainDb:0,scope:'boot',files:['sfx_enemy_shot']},
    sfx_boss_barrage:{bus:'sfx',group:'boss',variants:1,loop:false,priority:90,maxInstances:20,gainDb:0,scope:'boot',files:['sfx_boss_barrage']},
    sfx_player_dash:{bus:'sfx',group:'player',variants:1,loop:false,priority:70,maxInstances:20,gainDb:0,scope:'boot',files:['sfx_player_dash']},
    sfx_boss_impact:{bus:'sfx',group:'boss',variants:4,loop:false,priority:90,maxInstances:20,gainDb:-3,scope:'boot',files:['sfx_boss_impact_01','sfx_boss_impact_02','sfx_boss_impact_03','sfx_boss_impact_04']},
    mus_boss_ranch_p1:{bus:'music',group:'world',variants:1,loop:true,priority:100,maxInstances:1,gainDb:0,pitchJitter:0,scope:'encounter:ranch',bpm:110,beatsPerBar:4,bars:4,files:['mus_boss_ranch_p1']},
    sfx_boss_ranch_lasso:{bus:'sfx',group:'boss',variants:1,loop:false,priority:90,maxInstances:4,gainDb:0,scope:'encounter:ranch',files:['sfx_boss_ranch_lasso']}
  };
  const triggers={'player.fire':['sfx_player_fire'],'boss.marina.p1.A.windup':['sfx_boss_marina_windup'],'boss.*.p*.*.fire':['sfx_boss_generic_fire'],
    'boss.marina.*.*.fire':['sfx_boss_slam'],'boss.*.move.drop.impact':['sfx_boss_slam'],'ui.move':['ui_move'],'world.tick':['sfx_world_tick']};
  const part=(scope,name,ids)=>({name,ids,ogg:{file:`audio/packs/${name}.ogg.js`,hash:'aaaaaaaaaaaa',bytes:10},m4a:{file:`audio/packs/${name}.m4a.js`,hash:'bbbbbbbbbbbb',bytes:10}});
  const bootIds=Object.keys(sounds).filter(id=>sounds[id].scope==='boot');
  return {version:'0123456789ab',formats:{ogg:'audio/ogg; codecs="opus"',m4a:'audio/mp4; codecs="mp4a.40.2"'},sounds,triggers,
    scopes:{boot:{parts:[part('boot','boot',bootIds)]},
      'encounter:marina':{parts:[part('encounter:marina','encounter-marina',['mus_boss_marina_p1']),part('encounter:marina','encounter-marina.p2',['mus_boss_marina_p2'])]},
      'encounter:ranch':{parts:[part('encounter:ranch','encounter-ranch',['mus_boss_ranch_p1','sfx_boss_ranch_lasso'])]}}};
}
const bar110=4*60/110;
function packData(index,ids,spec=id=>({duration:/^mus_/.test(id)?4*bar110+.02:.4})){
  const map={};
  for(const id of ids)for(const key of index.sounds[id].files)map[key]=blob(spec(id));
  return map;
}
/** A page with the boot pack loaded and decoded. */
async function ready({spec,...opts}={}){
  const index=testIndex(),p=page({index,...opts});
  p.gesture();
  p.S.__test.openLoader();
  const el=p.appended.at(-1);
  p.w.ArcadeSoundPacks.register('boot','ogg',packData(index,index.scopes.boot.parts[0].ids,spec));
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
    assert.deepEqual([lim.threshold.value,lim.knee.value,lim.ratio.value,lim.attack.value,lim.release.value],[-6,0,8,.003,.25],'spec §9 limiter');
    assert.ok(N.master.outputs.includes(lim)&&lim.outputs.includes(ctx.destination),'master → limiter → destination');
    near(db(p.S.bus('music').gain.value),-6,'music bus -6 dB',1e-9);
    near(db(p.S.bus('ambience').gain.value),-3,'ambience bus -3 dB',1e-9);
    near(db(p.S.bus('ui').gain.value),-6,'ui bus -6 dB',1e-9);
    assert.equal(p.S.bus('sfx.legacy').gain.value,1.5,'legacy synth keeps its 1.5 gain');
    assert.equal(N['music.filter'].type,'lowpass');assert.equal(N['music.filter'].frequency.value,20000);
    const glue=N['sfx.glue'];assert.deepEqual([glue.threshold.value,glue.ratio.value,glue.attack.value,glue.release.value],[-14,3,.005,.12]);
    for(const name of ['master','music','music.synth','ambience','sfx','sfx.player','sfx.enemy','sfx.boss','sfx.world','sfx.legacy','ui'])assert.ok(p.S.bus(name),name);
    assert.ok(p.S.bus('ui').outputs.includes(N.master),'ui goes straight to master (never ducked)');
    near(N.master.gain.value,.64,'default master slider .8 → gain .8² (v² curve)');
  });

  await check('storage: master key stays exactly {volume,muted}; sliders use the mix key',async()=>{
    const p=page({index:testIndex(),storage:{'sproto-arcade-audio-v1':JSON.stringify({volume:.5,muted:false})}});
    p.gesture();
    near(p.S.__test.nodes().master.gain.value,.25,'engine reads the master level (slider .5 → gain .25)');
    p.S.mix.setMusic(.337);p.S.mix.setSfx(2);
    assert.deepEqual(JSON.parse(p.store.get('sproto-arcade-audio-mix-v1')),{music:.35,sfx:1});
    assert.deepEqual(JSON.parse(p.store.get('sproto-arcade-audio-v1')),{volume:.5,muted:false},'master key untouched');
    let heard=null;p.S.mix.onChange(v=>{heard=v;});p.S.mix.setSfx(.4);assert.deepEqual({...heard},{music:.35,sfx:.4});
    near(p.S.__test.nodes()['music.user'].gain.value,.35*.35,'stored raw, gain v²');near(p.S.__test.nodes()['amb.user'].gain.value,.16,'ambience follows the SFX slider');near(p.S.__test.nodes()['sfx.user'].gain.value,.16);
    p.run(DIRECTOR,'music-director.js');p.run(FACADE,'story-audio.js');
    const A=p.w.ArcadeAudio;
    A.setVolume(.6);A.setMuted(true);
    assert.deepEqual(JSON.parse(p.store.get('sproto-arcade-audio-v1')),{volume:.6,muted:true},'facade writes only {volume,muted}');
    assert.equal(p.S.__test.nodes().master.gain.value,0,'mute reaches the engine master');
    A.setMuted(false);near(p.S.__test.nodes().master.gain.value,.36,'unmute restores the level (.6²)');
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

  await check('packs: the shared combat scope rides along with any encounter and is never released',async()=>{
    const index=testIndex();
    index.sounds.sfx_boss_hit_open={bus:'sfx',group:'boss',variants:1,loop:false,priority:90,maxInstances:3,gainDb:0,scope:'combat',files:['sfx_boss_hit_open']};
    index.scopes.combat={parts:[{name:'combat',ids:['sfx_boss_hit_open'],ogg:{file:'audio/packs/combat.ogg.js',hash:'cccccccccccc',bytes:10},m4a:{file:'audio/packs/combat.m4a.js',hash:'dddddddddddd',bytes:10}}]};
    const p=page({index});
    p.gesture();p.S.__test.openLoader();
    assert.equal(p.S.__test.wanted.has('combat'),false,'boot alone does not want combat');
    p.S.packs.want('encounter:1',4);
    assert.equal(p.S.__test.wanted.get('combat'),4,'a prefetched encounter prefetches combat at its priority');
    p.S.packs.want('encounter:ranch',1);
    assert.equal(p.S.__test.wanted.get('combat'),1,'the current encounter raises combat to priority 1');
    p.w.ArcadeSoundPacks.register('combat','ogg',packData(index,['sfx_boss_hit_open']));
    await p.flush();
    assert.equal(p.S.has('sfx_boss_hit_open'),true,'combat part decoded at once (current scope)');
    p.S.packs.release('encounter:ranch');p.S.packs.release('encounter:marina');p.S.packs.release('combat');
    assert.equal(p.S.__test.wanted.has('combat'),true,'releasing encounters (or combat itself) keeps combat');
    assert.equal(p.S.has('sfx_boss_hit_open'),true,'combat buffers stay');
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
    near(N['sfx.player.duck'].gain.value,Math.pow(10,-12/20),'other sfx -12 dB');near(N['amb.duck'].gain.value,Math.pow(10,-30/20),'ambience -30 dB');
    assert.equal(N['sfx.boss.duck'].gain.value,1,'boss never ducked by the final blow');
    assert.equal(N.ui.gain.value,Math.pow(10,-6/20),'ui untouched');
    p.at(50.2);S.__test.tick();
    near(N['music.duck'].gain.value,Math.pow(10,-4/20),'final blow released, impact still held');
    p.at(50.3);S.__test.tick();
    assert.equal(N['music.duck'].gain.value,1,'all released');
    S.duck('pause',true);near(N['amb.duck'].gain.value,Math.pow(10,-10/20),'pause -10 dB on ambience');near(N['music.duck'].gain.value,Math.pow(10,-8/20),'pause -8 dB on music');assert.equal(N['music.lowpass'].frequency.value,900,'pause 900 Hz low-pass');
    p.at(80);S.__test.tick();near(N['music.duck'].gain.value,Math.pow(10,-8/20),'pause holds');
    S.duck('pause',false);assert.equal(N['music.duck'].gain.value,1);assert.equal(N['music.lowpass'].frequency.value,20000,'low-pass cleared');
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

  await check('facade: a mute saved in storage can be undone through ArcadeAudio (engine mute follows)',async()=>{
    const p=page({index:testIndex(),storage:{'sproto-arcade-audio-v1':JSON.stringify({volume:.5,muted:true})}});
    p.gesture();
    p.run(DIRECTOR,'music-director.js');p.run(FACADE,'story-audio.js');
    const A=p.w.ArcadeAudio,N=()=>p.S.__test.nodes().master.gain.value;
    assert.equal(A.muted,true);assert.equal(p.S.muted,true);assert.equal(N(),0,'starts silent');
    A.setMuted(false);
    assert.equal(p.S.muted,false,'engine unmuted with the facade');near(N(),.25,'master = v² of the stored .5');
    A.setVolume(.9);near(N(),.81,'volume applies after the unmute');
    A.setMuted(true);assert.equal(N(),0,'mute again');
    assert.deepEqual(JSON.parse(p.store.get('sproto-arcade-audio-v1')),{volume:.9,muted:true},'master key keeps its shape');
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

  // ---- Architecture pass: mixer table, ducks, stealing, variation, lifecycle, robustness, memory, allocations.
  await check('mixer table: one frozen config with the spec numbers, and the graph is built from it',async()=>{
    const p=await ready();const C=p.S.config,N=p.S.__test.nodes();
    assert.ok(Object.isFrozen(C)&&Object.isFrozen(C.ducks.impact)&&Object.isFrozen(C.limiter),'config is frozen');
    assert.deepEqual({...C.limiter},{threshold:-6,knee:0,ratio:8,attack:.003,release:.25},'spec §9 limiter');
    const lim=N.limiter;for(const k of ['threshold','knee','ratio','attack','release'])assert.equal(lim[k].value,C.limiter[k],'limiter '+k);
    assert.deepEqual({...C.ducks.impact.targets,attack:C.ducks.impact.attack,hold:C.ducks.impact.hold,release:C.ducks.impact.release},{'music.duck':-4,attack:.03,hold:.25,release:.3},'impact duck');
    assert.deepEqual({...C.ducks.voice.targets},{'music.duck':-6},'-6 dB under voice lines');
    assert.equal(C.maxInstances,4,'default maxInstances');
    const P=C.priority;assert.ok(P.boss>P.player&&P.player>P.enemy&&P.enemy>P.world&&P.world>P.ui,'boss > player > enemy > world > ui-repeat');
    assert.deepEqual({...C.jitter},{pitch:.03,pitchImpact:.06,gainDb:1.5},'±3% / ±6% pitch, ±1.5 dB gain');
    assert.deepEqual({...C.globalCap},{desktop:32,mobile:24});assert.equal(C.groupCaps.boss,10);assert.equal(C.stealFade,.015);assert.equal(C.minGapMs,25);
    assert.deepEqual({...C.ducks.stinger.targets,attack:C.ducks.stinger.attack,release:C.ducks.stinger.release},{'music.loops':-8,attack:.05,release:.5},'stinger duck');
    assert.deepEqual({...C.ducks.finalBlow.targets,attack:C.ducks.finalBlow.attack,hold:C.ducks.finalBlow.hold,release:C.ducks.finalBlow.release},
      {'music.duck':-30,'amb.duck':-30,'sfx.player.duck':-12,'sfx.enemy.duck':-12,'sfx.world.duck':-12,'sfx.legacy.duck':-12,attack:.01,hold:.22,release:.3},'final blow');
    assert.deepEqual({...C.ducks.pause.targets,hz:C.ducks.pause.lowpassHz},{'music.duck':-8,'amb.duck':-10,hz:900},'pause');
    assert.equal(C.decodedBudgetMB.normal,128);assert.equal(C.sliderCurve,2);assert.equal(C.hiddenFade,.05);assert.equal(C.showFade,.15);
    for(const g of ['player','enemy','boss','world','legacy'])assert.ok(p.S.bus('sfx.'+g),'sfx group '+g);
    assert.equal(p.S.bus('voice'),null,'no voice bus in this game');
  });

  await check('duck timings: 30 ms attack, release scheduled at the exact end of the hold, 300 ms long; retrigger extends',async()=>{
    const p=await ready();const S=p.S,g=S.__test.nodes()['music.duck'].gain,impact=Math.pow(10,-4/20);
    p.at(50);g.events.length=0;S.duck('impact');
    const attack=g.events.find(e=>e[0]==='lin');near(attack[1],impact,'attack target');near(attack[2],50.03,'attack ends after 30 ms');
    p.at(50.1);S.__test.tick();assert.ok(!g.events.some(e=>e[0]==='lin'&&e[1]===1),'still held at 100 ms');
    p.at(50.2);S.duck('impact');                       // retrigger: hold now ends at 50.2+.03+.25
    p.at(50.26);S.__test.tick();assert.ok(!g.events.some(e=>e[0]==='lin'&&e[1]===1),'retrigger extended the hold');
    p.at(50.45);S.__test.tick();                        // within the lookahead of 50.48
    const rel=g.events.findLast(e=>e[0]==='lin');assert.equal(rel[1],1,'released to unity');
    near(rel[2],50.48+.3,'release runs 300 ms from the exact hold end',1e-9);
    near(g.events.findLast(e=>e[0]==='hold')[1],50.48,'held until the hold end, not the tick time',1e-9);
    // Pause (held) and impact overlap: the deepest wins and the shallower takes over on release.
    p.at(60);S.duck('pause',true);S.duck('impact');near(g.value,Math.pow(10,-8/20),'pause is deeper');
    p.at(60.4);S.__test.tick();near(g.value,Math.pow(10,-8/20),'impact ended under the pause: no change');
    S.duck('pause',false);const off=g.events.findLast(e=>e[0]==='lin');near(off[2],60.4+.08,'pause releases over 80 ms');assert.equal(g.value,1);
    S.duck('voice',true);near(g.value,Math.pow(10,-6/20),'voice duck -6 dB');S.duck('voice',0);assert.equal(g.value,1,'any falsy on releases');
    // A duck asked for before the context exists is applied when it is created.
    const q=page({index:testIndex()});q.S.duck('pause',true);q.gesture();
    near(q.S.__test.nodes()['music.duck'].gain.value,Math.pow(10,-8/20),'early pause duck applied on context creation');assert.equal(q.S.__test.nodes()['music.lowpass'].frequency.value,900,'and its low-pass');
  });

  await check('stealing: global cap 32 makes priority work across groups (lowest priority, then oldest); loops are never stolen; victims stop only once the new voice starts',async()=>{
    const p=await ready({spec:id=>({duration:/^mus_|^amb_/.test(id)?4*bar110+.02:5})});const S=p.S;
    assert.equal(S.__test.globalCap,32,'desktop');
    let t=10;const at=()=>{p.frame();p.at(t+=.03);};
    const bed=S.play('amb_test_bed');assert.ok(bed&&bed.loop);
    const world=[],enemy=[],player=[],boss=[];
    for(let i=0;i<6;i++){at();world.push(S.play('sfx_world_tick'));}
    for(let i=0;i<8;i++){at();enemy.push(S.play('sfx_enemy_shot'));}
    for(let i=0;i<8;i++){at();player.push(S.play('sfx_player_dash'));}
    for(let i=0;i<9;i++){at();boss.push(S.play('sfx_boss_barrage'));}
    const live=()=>S.__test.voices.filter(v=>v.live());
    assert.ok([...world,...enemy,...player,...boss].every(Boolean));assert.equal(live().length,32,'global cap reached (bed included)');
    at();const u=S.play('ui_move');assert.ok(u,'ui (40) gets in');
    assert.ok(bed.live(),'the bed (priority 20, a loop) is never stolen by the global cap');
    assert.ok(world[0].stopping&&!world[1].stopping,'the oldest of the lowest priority (world) is stolen');
    assert.equal(live().length,32,'stays at the cap');
    at();assert.ok(S.play('sfx_boss_barrage'));assert.ok(world[1].stopping,'boss over world');
    for(let i=2;i<6;i++){at();assert.ok(S.play('ui_move',{priority:60}));if(i<4)assert.ok(world[i].stopping,'world '+i);}
    assert.ok(world.slice(0,4).every(v=>v.stopping));
    at();assert.equal(S.play('sfx_world_tick',{priority:10}),null,'a voice outranked by everything is refused');
    assert.ok(enemy.every(v=>v.live())&&player.every(v=>v.live())&&boss.every(v=>v.live()),'higher groups untouched while lower ones remain');
    // Group cap first: enemy group (8) full, a new enemy shot replaces the oldest enemy.
    at();const e9=S.play('sfx_enemy_shot');assert.ok(e9&&enemy[0].stopping,'group cap: oldest enemy');
    // maxInstances: the oldest instance of the same id makes room, with the 15 ms steal fade.
    at();const s1=S.play('sfx_boss_slam');at();const s2=S.play('sfx_boss_slam');at();S.play('sfx_boss_slam');
    assert.ok(s1.stopping&&!s2.stopping,'maxInstances 2: oldest same-id instance stopped');
    near(s1.stopAt-s1.gain.gain.events.findLast(e=>e[0]==='hold')[1],.015,'15 ms steal fade');
    // admit() first, stop later: a refused start (offset past the end) leaves the victim playing.
    const s3=S.__test.voices.find(v=>v.id==='sfx_boss_slam'&&v.live()&&v!==s2)||s2;
    at();assert.equal(S.play('sfx_boss_slam',{offset:99}),null,'start refused');
    assert.ok(s2.live()&&s3.live(),'no victim was stopped for a voice that never started');
  });

  await check('variants: random round-robin with no immediate repeat, all decoded variants used; one decoded variant repeats',async()=>{
    const p=await ready();const S=p.S;S.__test.seed(12345);
    const seen=new Map();let prev=null;
    for(let i=0;i<1200;i++){
      if(i%20===0)p.frame();
      p.at(100+i*.03);const v=S.play('sfx_boss_impact');
      assert.ok(v);assert.notEqual(v.key,prev,'no immediate repeat at play '+i);prev=v.key;
      seen.set(v.key,(seen.get(v.key)||0)+1);v.stop(0);
    }
    assert.equal(seen.size,4,'all four variants play');
    for(const n of seen.values())assert.ok(n>200,'roughly even: '+[...seen.values()]);
    const q=await ready();q.S.__test.buffers.delete('sfx_boss_impact_02');q.S.__test.buffers.delete('sfx_boss_impact_03');q.S.__test.buffers.delete('sfx_boss_impact_04');
    q.frame();q.at(1);const a=q.S.play('sfx_boss_impact');q.at(1.1);const b=q.S.play('sfx_boss_impact');
    assert.equal(a.key,'sfx_boss_impact_01');assert.equal(b.key,'sfx_boss_impact_01','only one decoded: it may repeat');
  });

  await check('jitter bounds: ±3% default, ±6% for impact/footstep ids, manifest value wins, ±1.5 dB gain; music never',async()=>{
    const p=await ready();const S=p.S;S.__test.seed(777);
    const stat=id=>{let lo=Infinity,hi=-Infinity,glo=Infinity,ghi=-Infinity;const base=S.info(id).gainDb||0;
      for(let i=0;i<600;i++){if(i%20===0)p.frame();p.at(200+i*.03);const v=S.play(id);lo=Math.min(lo,v.rate);hi=Math.max(hi,v.rate);const d=db(v.level)-base;glo=Math.min(glo,d);ghi=Math.max(ghi,d);v.stop(0);}
      return {lo,hi,glo,ghi};};
    const tick=stat('sfx_world_tick');assert.ok(tick.lo>=.97-1e-9&&tick.hi<=1.03+1e-9,'default ±3%');assert.ok(tick.hi-tick.lo>.05,'and it does vary');
    const step=stat('sfx_world_footstep');assert.ok(step.lo>=.94-1e-9&&step.hi<=1.06+1e-9,'footstep ±6%');assert.ok(step.hi>1.045&&step.lo<.955,'footstep uses the wider range');
    const imp=stat('sfx_boss_impact');assert.ok(imp.hi>1.045&&imp.hi<=1.06+1e-9,'*_impact* ids use ±6%');
    const slam=stat('sfx_boss_slam');assert.ok(slam.lo>=.97-1e-9&&slam.hi<=1.03+1e-9,'manifest pitchJitter .03 wins');
    for(const s of [tick,step,imp,slam]){assert.ok(s.glo>=-1.5-1e-9&&s.ghi<=1.5+1e-9,'gain ±1.5 dB');}
    assert.ok(tick.ghi-tick.glo>2.4,'gain jitter spans the range');
    const fixed=S.play('sfx_world_tick',{gainJitter:false,pitchJitter:0,gainDb:-3});near(db(fixed.level),-3,'jitter can be switched off per call');assert.equal(fixed.rate,1);
    const m=S.play('mus_menu_cabinet');assert.equal(m.rate,1);assert.equal(m.level,1);
  });

  await check('context lifecycle: one AudioContext; suspended and iOS interrupted resume on gesture, focus, pageshow and statechange',async()=>{
    const before=FakeContext.made;
    const p=page({index:testIndex()});
    assert.equal(FakeContext.made,before,'no context before a gesture');
    for(const type of ['pointerdown','keydown','touchend','click'])p.gesture(type);
    assert.equal(FakeContext.made,before+1,'exactly one context for many gestures');
    const ctx=p.ctx();
    ctx.setState('interrupted');                       // iOS: phone call or Siri
    assert.equal(ctx.state,'running','statechange to interrupted retries resume at once');
    ctx.refuseResume=true;ctx.setState('suspended');
    assert.equal(p.S.state,'suspended');
    const r=ctx.resumes;ctx.setState('interrupted');ctx.setState('suspended');
    assert.equal(ctx.resumes,r,'statechange retries are limited to one a second (no resume storm)');
    ctx.refuseResume=false;p.gesture('keydown');assert.equal(ctx.state,'running','the next gesture resumes');
    ctx.refuseResume=true;ctx.setState('suspended');p.wall(1500);ctx.refuseResume=false;
    p.fire('focus');assert.equal(ctx.state,'running','focus resumes');
    ctx.refuseResume=true;ctx.setState('suspended');ctx.refuseResume=false;p.fire('pageshow');assert.equal(ctx.state,'running','pageshow (bfcache) resumes');
    ctx.state='closed';const n=ctx.resumes;p.gesture();p.fire('focus');assert.equal(ctx.resumes,n,'a closed context is left alone');
    assert.equal(FakeContext.made,before+1,'still one context');
  });

  await check('tab hidden: master fades and the context suspends; visible restores; the pause duck is untouched',async()=>{
    const p=await ready();const S=p.S,N=S.__test.nodes(),ctx=p.ctx();
    p.at(5);S.duck('pause',true);const paused=N['music.duck'].gain.value;
    p.setHidden(true);
    assert.equal(N.master.gain.value,0,'master fades to 0');
    near(N.master.gain.events.findLast(e=>e[0]==='lin')[2],5.05,'over 50 ms');
    assert.ok(S.__test.timers.tick,'the 25 ms tick interval runs only while hidden');
    p.runTimers();assert.equal(ctx.state,'suspended','then the context is suspended');assert.equal(S.state,'suspended');
    ctx.setState('running');ctx.setState('suspended');   // statechange while hidden never fights the suspend
    assert.equal(ctx.resumes,0,'no resume while hidden');
    assert.equal(S.play('sfx_world_tick'),null,'no one-shots while hidden');
    S.masterLevel(.5);assert.equal(N.master.gain.value,0,'a volume change while hidden waits');
    p.setHidden(false);
    assert.equal(ctx.state,'running');near(N.master.gain.value,.25,'master restored to the current level (.5²)');
    near(N.master.gain.events.findLast(e=>e[0]==='lin')[2],5.15,'fade in over 150 ms');
    assert.equal(S.__test.timers.tick,0,'back to rAF ticks');
    assert.equal(N['music.duck'].gain.value,paused,'pause duck still active: visibility and pause do not fight');
    assert.ok(S.__test.duckState.pause.on);
    S.duck('pause',false);assert.equal(N['music.duck'].gain.value,1);
    // Hidden then visible before the suspend timer: no suspend at all.
    p.setHidden(true);p.setHidden(false);p.runTimers();assert.equal(ctx.state,'running','quick return: never suspended');
    // A missed visibilitychange (some bfcache restores): the next gesture repairs it.
    p.setHidden(true);p.runTimers();p.w.document.hidden=false;
    assert.equal(S.state,'suspended');p.gesture();assert.equal(S.state,'running');near(N.master.gain.value,.25,'gesture restores master');
    // Muted stays muted across hide/show.
    S.masterLevel(0);p.setHidden(true);p.runTimers();p.setHidden(false);assert.equal(N.master.gain.value,0,'muted stays muted');
  });

  await check('no public method throws on bad input, with or without a context; fallbacks keep their types',async()=>{
    const evil={toString(){throw Error('expected test error (ignore)');},valueOf(){throw Error('expected test error (ignore)');}};
    const proxy=new Proxy({},{get(){throw Error('expected test error (ignore)');}});
    const bad=[undefined,null,NaN,Infinity,-Infinity,-1,0,1e309,'',' ','__proto__','constructor','toString','hasOwnProperty',{},[],[1,2],Symbol('x'),evil,proxy,()=>{throw Error('expected test error (ignore)');},'x'.repeat(5000),true];
    const silent={warn(){},log(){},error(){}};
    for(const setup of ['none','context','loaded']){
      const p=setup==='loaded'?await ready({consoleImpl:silent}):page({index:testIndex(),consoleImpl:silent});
      if(setup==='context')p.gesture();
      const S=p.S;
      const calls={
        unlock:a=>S.unlock(a),adopt:a=>S.adopt(a),onContext:a=>S.onContext(a),now:()=>S.now(),bus:a=>S.bus(a),
        play:(a,b)=>S.play(a,b),emit:(a,b)=>S.emit(a,b),has:a=>S.has(a),stop:(a,b)=>S.stop(a,b),legacy:(a,b,c)=>S.legacy(a,b,c),
        setLegacyResolver:a=>S.setLegacyResolver(a),duck:(a,b,c)=>S.duck(a,b,c),onFrame:a=>S.onFrame(a),panFor:(a,b,c)=>S.panFor(a,b,c),
        want:(a,b)=>S.packs.want(a,b),release:a=>S.packs.release(a),ready:a=>S.packs.ready(a),onReady:(a,b)=>S.packs.onReady(a,b),
        decode:a=>S.packs.decode(a),scope:a=>S.packs.scope(a),setMusic:a=>S.mix.setMusic(a),setSfx:a=>S.mix.setSfx(a),onChange:a=>S.mix.onChange(a),
        info:a=>S.info(a),resolve:a=>S.resolve(a),automate:(a,b,c)=>S.automate(a,b,c),masterLevel:a=>S.masterLevel(a),
        register:(a,b,c)=>p.w.ArcadeSoundPacks.register(a,b,c),lowpass:(a,b,c)=>S.lowpass(a,b,c),log:(a,b,c)=>S.log(a,b,c),setMuted:a=>S.setMuted(a),muted:()=>S.muted,state:()=>S.state,context:()=>S.context(),simTick:()=>S.simTick(),random:()=>S.random()
      };
      const pending=[];
      for(const [name,fn] of Object.entries(calls))for(const a of bad)for(const b of [undefined,a,{fade:a,x:a,delay:a,at:a,bus:a,loop:a,offset:a,rate:a,gainDb:a,priority:a}]){
        let r;
        assert.doesNotThrow(()=>{r=fn(a,b,a);},`${setup}: ${name}(${typeof a==='symbol'?'Symbol':typeof a})`);
        if(name==='play'||name==='emit')assert.ok(r===null||typeof r==='object',name+' returns a voice or null');
        if(name==='has'||name==='legacy'||name==='ready')assert.equal(typeof r,'boolean',name+' returns a boolean');
        if(name==='panFor')assert.ok(Number.isFinite(r),'panFor is a finite number');
        if(name==='bus')assert.ok(r===null||typeof r.connect==='function','bus returns a node or null: '+String(typeof a==='string'?a:typeof a));
        if(name==='decode'){assert.equal(typeof r?.then,'function','decode returns a promise');pending.push(r);}
        if(name==='onContext'||name==='onFrame'||name==='onChange')assert.equal(typeof r,'function','unsubscribe function');
      }
      for(const r of await Promise.allSettled(pending))assert.equal(r.status,'fulfilled','decode never rejects');
      assert.equal(S.bus('__proto__'),null);assert.equal(S.bus('constructor'),null);
      assert.equal(S.packs.want('__proto__'),false);assert.equal(S.packs.want('constructor'),false);
      if(setup==='loaded'){
        p.frame();p.at(300);const v=S.play('sfx_world_tick');assert.ok(v);
        for(const a of bad)assert.doesNotThrow(()=>{v.fadeTo(a,a,a);v.fadeDb(a,a,a);v.setRate(a,a,a);v.bump();v.live();v.stop(a,a);},'voice methods');
        assert.ok(S.play('sfx_world_tick'),'still plays after the barrage');
      }
      S.setLegacyResolver(null);
    }
  });

  await check('errors: silent without debug (counted), logged once per kind with debug',async()=>{
    const warns=[],spy={warn:(...a)=>warns.push(a),log(){},error(){}};
    const p=await ready({debug:false,consoleImpl:spy});const S=p.S;
    S.setLegacyResolver(()=>{throw Error('boom');});p.frame();
    for(let i=0;i<5;i++)assert.equal(S.legacy('500:250',.1,.04),false);
    assert.equal(warns.length,0,'no console output without debug');assert.ok(S.debug.errors>=5,'errors are counted');
    const q=await ready({consoleImpl:spy});q.S.setLegacyResolver(()=>{throw Error('boom');});q.frame();
    for(let i=0;i<5;i++)q.S.legacy('500:250',.1,.04);
    assert.equal(warns.length,1,'debug: logged once');
  });

  await check('decode failure (m4a) and unknown ids are silent misses: has false, play/emit null, legacy false',async()=>{
    const index=testIndex(),p=page({index,canOgg:''});p.gesture();p.S.__test.openLoader();
    const silent=p.w.console;p.w.console={warn(){}};
    p.w.ArcadeSoundPacks.register('boot','m4a',packData(index,index.scopes.boot.parts[0].ids,id=>id==='ui_move'?{fail:true}:{duration:.4}));
    p.appended.at(-1).onload();await p.flush();await p.flush();
    p.w.console=silent;
    assert.equal(p.S.packs.format,'m4a','an m4a failure does not switch format');
    assert.equal(p.S.has('ui_move'),false);assert.equal(p.S.play('ui_move'),null);assert.equal(p.S.emit('ui.move'),null);
    assert.equal(p.S.has('sfx_world_tick'),true,'other buffers decoded');
    assert.equal(p.S.play('no_such_id'),null);assert.equal(p.S.emit('no.such.event'),null);
    p.S.setLegacyResolver(()=>({event:'ui.move'}));p.frame();assert.equal(p.S.legacy('1:2',.1,.1),false,'no buffer: caller plays its synth');
  });

  await check('memory: LRU eviction under the budget never touches a playing buffer or a current scope; budget adapts to the device',async()=>{
    const p=await ready();const S=p.S,T=S.__test,index=testIndex();
    S.packs.want('encounter:marina',1);S.packs.want('encounter:ranch',4);
    p.w.ArcadeSoundPacks.register('encounter:marina','ogg',packData(index,['mus_boss_marina_p1']));
    p.w.ArcadeSoundPacks.register('encounter:ranch','ogg',packData(index,['mus_boss_ranch_p1','sfx_boss_ranch_lasso']));
    await p.flush();
    assert.equal(await S.packs.decode(['mus_boss_ranch_p1','sfx_boss_ranch_lasso','mus_boss_marina_p1']),true);
    p.frame();p.at(400);const lasso=S.play('sfx_boss_ranch_lasso');assert.ok(lasso);
    assert.equal(lasso.rec.refs,1,'the buffer counts its playing voice');
    const bytes=T.decodedBytes;T.setCap(1);            // far over budget
    assert.equal(S.has('mus_boss_ranch_p1'),false,'a prefetched (priority 4) scope is evicted');
    assert.equal(S.has('sfx_boss_ranch_lasso'),true,'never a buffer a live voice plays');
    assert.equal(S.has('mus_boss_marina_p1'),true,'never the current scope (priority <= 3)');
    assert.equal(S.has('ui_move'),true,'never boot');
    assert.ok(T.decodedBytes<bytes);
    lasso.source.onended();                            // the source finished
    assert.equal(lasso.rec.refs,0);assert.ok(lasso.gain.disconnected&&lasso.source.disconnected,'ended voices leave the graph');
    assert.ok(!T.voices.includes(lasso));T.evict();
    assert.equal(S.has('sfx_boss_ranch_lasso'),false,'evicted once it stopped playing');
    // LRU order: the least recently used goes first, and only as much as needed.
    const q=await ready();const Q=q.S.__test;q.S.packs.want('encounter:ranch',4);
    q.w.ArcadeSoundPacks.register('encounter:ranch','ogg',packData(index,['mus_boss_ranch_p1','sfx_boss_ranch_lasso']));
    await q.S.packs.decode(['mus_boss_ranch_p1','sfx_boss_ranch_lasso']);
    q.wall(100);q.frame();q.at(1);q.S.play('mus_boss_ranch_p1').stop(0);q.ctx().sources.at(-1).onended?.();
    const lassoBytes=Q.buffers.get('sfx_boss_ranch_lasso').bytes;Q.setCap(Q.decodedBytes-1);
    assert.equal(q.S.has('sfx_boss_ranch_lasso'),false,'least recently used evicted');assert.equal(q.S.has('mus_boss_ranch_p1'),true,'recently played kept');
    assert.ok(lassoBytes>0);
    // Budget by device.
    const cap=nav=>page({index:testIndex(),navigator:nav}).S.__test.capBytes/1048576;
    assert.equal(cap({userAgent:'node',deviceMemory:8}),S.config.decodedBudgetMB.normal);
    assert.equal(cap({userAgent:'node',deviceMemory:2}),S.config.decodedBudgetMB.lowMemory,'low deviceMemory');
    assert.equal(cap({userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)'}),S.config.decodedBudgetMB.lowMemory,'iOS');
    assert.equal(cap({userAgent:'node'}),S.config.decodedBudgetMB.normal,'unknown memory: normal');
  });

  await check('file:// safety: no fetch, XHR, dynamic import, ES modules or <audio> in the audio runtime files',async()=>{
    for(const f of ['sound-engine.js','music-director.js','story-audio.js','audio-hooks.js','trials-audio.js','ui-audio.js']){
      if(!fs.existsSync(path.join(root,f)))continue;
      const src=read(f).replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,'');
      assert.ok(!/\bfetch\s*\(|XMLHttpRequest|\bimport\s*\(|^\s*(import|export)\s|new\s+Audio\s*\(|createMediaElementSource/m.test(src),f+' uses a network or module path');
    }
  });

  await check('hot paths allocate no arrays, iterators or entry lists (play, emit, legacy, stop, duck, tick, frame)',async()=>{
    const p=await ready({debug:false});const S=p.S;
    p.run(`(()=>{const c=globalThis.__alloc={on:false,by:{}};
      const wrap=(o,k,label)=>{const f=o[k];Object.defineProperty(o,k,{configurable:true,writable:true,value:function(){if(c.on)c.by[label]=(c.by[label]||0)+1;return f.apply(this,arguments);}});};
      for(const k of ['filter','map','sort','slice','concat','flatMap','flat','forEach','reduce','entries','keys','values'])wrap(Array.prototype,k,'Array#'+k);
      wrap(Array.prototype,Symbol.iterator,'Array@@iterator');wrap(Set.prototype,Symbol.iterator,'Set@@iterator');wrap(Map.prototype,Symbol.iterator,'Map@@iterator');
      for(const k of ['entries','values','keys','assign','fromEntries'])wrap(Object,k,'Object.'+k);wrap(Array,'from','Array.from');wrap(JSON,'stringify','JSON.stringify');})()`,'alloc-probe.js');
    S.setLegacyResolver(k=>k==='500:250'?{event:'player.fire',x:300}:null);
    S.onFrame(()=>{});
    const loop=(t0)=>{for(let i=0;i<40;i++){
      p.frame();p.at(t0+i*.05);
      S.play('sfx_world_tick');S.play('sfx_player_fire',{x:200});S.play('sfx_boss_slam',{x:900});S.emit('ui.move');S.emit('player.fire',{x:640});
      S.legacy('500:250',.1,.04);S.legacy('1:1',.1,.04);S.has('ui_move');S.panFor(100);S.bus('sfx.boss');S.now();
      S.duck('impact');S.stop('sfx_world_tick');S.__test.tick();S.emit('no.such.event');S.play('no_such_id');
    }};
    loop(500);                                         // warm-up (first resolve of each event is cached)
    p.w.__alloc.on=true;loop(520);p.w.__alloc.on=false;
    assert.deepEqual({...p.w.__alloc.by},{},'steady-state hot paths: no array/iterator helpers');
    assert.ok(S.__test.voices.length<=40,'voices are swept: '+S.__test.voices.length);
  });

  await check('graph walk: every bus and every sound (samples, synth sfx, synth music, unlock) ends at the limiter; only the limiter feeds the destination',async()=>{
    const p=await ready();
    p.run(DIRECTOR,'music-director.js');p.run(FACADE,'story-audio.js');
    const A=p.w.ArcadeAudio,S=p.S,ctx=p.ctx(),N=S.__test.nodes();
    // Exercise every path that makes nodes: samples on each bus, the synth sfx, the synth music.
    p.frame();p.at(1);S.play('sfx_boss_slam',{x:10});S.play('ui_move');S.play('mus_menu_cabinet');S.play('amb_test_bed');S.play('sfx_player_fire',{x:900});
    A.sfx(ctx,500,250,.1,.04);A.sfx(ctx,555,140,.1,.03);
    A.music.start(ctx,1,1);p.at(103);S.__test.tick();p.at(104.5);S.__test.tick();
    const reaches=(node,seen=new Set())=>{if(node===N.limiter)return true;if(seen.has(node))return false;seen.add(node);return node.outputs.some(n=>reaches(n,seen));};
    const feeders=ctx.nodes.filter(n=>n.outputs.includes(ctx.destination));
    assert.deepEqual(feeders,[N.limiter],'nothing but the limiter connects to the destination');
    assert.deepEqual(N.limiter.outputs,[ctx.destination]);
    for(const name of ['master','music','music.synth','music.loops','music.filter','music.lowpass','ambience','sfx','sfx.player','sfx.enemy','sfx.boss','sfx.world','sfx.legacy','ui'])
      assert.ok(reaches(S.bus(name)),name+' ends at the limiter');
    const connected=ctx.nodes.filter(n=>n!==ctx.destination&&n!==N.limiter&&n.outputs.length);
    assert.ok(connected.length>40,'nodes were made: '+connected.length);
    for(const n of connected)assert.ok(reaches(n),'a '+n.kind+' node bypasses the limiter');
    const synthNodes=ctx.nodes.filter(n=>n.kind==='oscillator');assert.ok(synthNodes.length,'the synth made oscillators');
    assert.ok(S.director.history.some(h=>h.kind==='synth'),'the synth music ran');
  });

  await check('keyed low-pass: the lowest active frequency wins, null clears a key, automate(music.filter) still works beside it',async()=>{
    const p=await ready();const S=p.S,f=S.__test.nodes()['music.lowpass'].frequency,df=S.__test.nodes()['music.filter'].frequency;
    S.lowpass('lowHealth',1200);assert.equal(f.value,1200);
    S.duck('pause',true);assert.equal(f.value,900,'pause (900) is lower');
    S.lowpass('lowHealth',null);assert.equal(f.value,900,'clearing another key keeps the pause');
    S.lowpass('lowHealth',1200);S.duck('pause',false);assert.equal(f.value,1200,'pause off: low health remains');
    S.lowpass('lowHealth',null,{ramp:.5});assert.equal(f.value,20000,'all clear: open');
    const last=f.events.findLast(e=>e[0]==='exp');near(last[2]-f.events.findLast(e=>e[0]==='hold')[1],.5,'ramp option');
    S.automate('music.filter',500,{ramp:.1});assert.equal(df.value,500,'director filter separate');assert.equal(f.value,20000);
    assert.doesNotThrow(()=>{S.lowpass();S.lowpass(null,5);S.lowpass('x',-5);S.lowpass('x',NaN);S.lowpass('x','abc');});
    assert.equal(f.value,20000,'bad values clear rather than set');
  });

  await check('stinger and manifest ducks: stinger -8 dB on loops only, held for its length, 50 ms / 500 ms; duck:"voice" and {db,holdMs}',async()=>{
    const p=await ready();const S=p.S,N=S.__test.nodes(),g=N['music.loops'].gain;
    p.at(10);const loop=S.play('mus_menu_cabinet');assert.ok(loop.gain.outputs.includes(N['music.loops']),'music loops go through music.loops');
    S.duck('stinger',true,{hold:2});near(g.value,Math.pow(10,-8/20),'-8 dB');near(g.events.findLast(e=>e[0]==='lin')[2],10.05,'50 ms attack');
    assert.equal(N['music.duck'].gain.value,1,'the stinger itself (music bus) is not ducked');
    p.at(11.9);S.__test.tick();assert.ok(g.value<1,'held for the stinger');
    p.at(12.02);S.__test.tick();assert.equal(g.value,1);near(g.events.findLast(e=>e[0]==='lin')[2],10.05+2+.5,'500 ms release from the exact end');
    S.duck('stinger',true,{holdMs:300});p.at(12.4);S.__test.tick();assert.equal(g.value,1,'holdMs works too');
    const index=testIndex();
    index.sounds.sfx_world_tick.duck='voice';index.sounds.sfx_player_dash.duck={db:-9,holdMs:100};
    const q=page({index});q.gesture();q.S.__test.openLoader();q.w.ArcadeSoundPacks.register('boot','ogg',packData(index,index.scopes.boot.parts[0].ids));q.appended.at(-1).onload();await q.flush();await q.flush();
    const md=q.S.__test.nodes()['music.duck'].gain;
    q.frame();q.at(1);q.S.play('sfx_world_tick',{gainJitter:false,pitchJitter:0});near(md.value,Math.pow(10,-6/20),'duck:"voice" -6 dB');
    q.at(1.5);q.S.__test.tick();assert.equal(md.value,1,'released after the sound (0.4 s)');
    q.S.play('sfx_player_dash');near(md.value,Math.pow(10,-9/20),'duck:{db:-9}');
    q.at(1.62);q.S.__test.tick();assert.equal(md.value,1,'held holdMs');
  });

  await check('minGapMs: per-sound repeat gap from the manifest (default 25 ms)',async()=>{
    const index=testIndex();index.sounds.sfx_enemy_shot.minGapMs=100;index.sounds.sfx_player_dash.minGapMs=0;
    const q=page({index});q.gesture();q.S.__test.openLoader();q.w.ArcadeSoundPacks.register('boot','ogg',packData(index,index.scopes.boot.parts[0].ids));q.appended.at(-1).onload();await q.flush();await q.flush();
    const S=q.S;q.frame();
    q.at(1);const a=S.play('sfx_enemy_shot');q.at(1.06);assert.equal(S.play('sfx_enemy_shot'),a,'within 100 ms: bumped');
    q.at(1.11);assert.notEqual(S.play('sfx_enemy_shot'),a,'after 100 ms: a new voice');
    q.at(2);const d=S.play('sfx_player_dash');assert.notEqual(S.play('sfx_player_dash'),d,'minGapMs 0: every call starts');
    q.at(3);const t1=S.play('sfx_world_tick');q.at(3.02);assert.equal(S.play('sfx_world_tick'),t1,'default 25 ms');
  });

  await check('ticks and polls: director ticks once per frame (rAF); gamepad poll stops once running and restarts when suspended',async()=>{
    let pressed=false;
    const nav={userAgent:'node',deviceMemory:8,getGamepads:()=>[{buttons:[{pressed}]}]};
    const p=page({index:testIndex(),navigator:nav});
    const pads=()=>[...p.intervals.values()].filter(x=>x.ms===100);
    assert.equal(pads().length,1,'pad poll runs before the first gesture');
    pressed=true;pads()[0].fn();assert.equal(p.S.state,'running','a pad button unlocks');pressed=false;
    assert.equal(pads().length,0,'pad poll stopped once running');
    assert.equal([...p.intervals.values()].filter(x=>x.ms===25).length,0,'no tick interval while visible');
    let updates=0;p.S.director={update(){updates++;}};
    p.frame();p.frame();assert.equal(updates,2,'one director tick per animation frame');
    p.ctx().refuseResume=true;p.ctx().setState('suspended');assert.equal(pads().length,1,'suspended again: pad poll restarts');
    p.ctx().refuseResume=false;pressed=true;pads()[0].fn();assert.equal(p.ctx().state,'running');assert.equal(pads().length,0);
    p.setHidden(true);assert.equal([...p.intervals.values()].filter(x=>x.ms===25).length,1,'hidden: interval ticks');
    p.setHidden(false);assert.equal([...p.intervals.values()].filter(x=>x.ms===25).length,0,'visible: interval cleared');
    p.S.director=null;
  });

  await check('?audiolog=1: window.__audioLog gets {t,from,to,reason}; ArcadeSound.log() adds; off by default',async()=>{
    const p=page({index:testIndex(),search:'&audiolog=1'});
    assert.ok(Array.isArray(p.w.__audioLog));
    p.gesture();p.S.duck('pause',true);p.S.log('menu','boss_intro','run.start');
    const L=p.w.__audioLog;
    for(const e of L)assert.deepEqual(Object.keys(e),['t','from','to','reason']);
    assert.ok(L.some(e=>e.from==='none'&&e.to==='running'),'context state');
    assert.ok(L.some(e=>e.from==='duck:pause'&&e.to==='on'),'duck');
    assert.ok(L.some(e=>/^lowpass:/.test(e.to)),'low-pass');
    assert.ok(L.some(e=>e.from==='menu'&&e.to==='boss_intro'&&e.reason==='run.start'),'director entries');
    p.setHidden(true);assert.ok(L.some(e=>e.to==='hidden'),'visibility');
    const q=page({index:testIndex()});assert.equal(q.w.__audioLog,undefined,'off by default');assert.doesNotThrow(()=>q.S.log('a','b','c'));
  });

  await check('mute is separate from the master slider; sliders store raw values and apply v²',async()=>{
    const p=page({index:testIndex(),storage:{'sproto-arcade-audio-v1':JSON.stringify({volume:.7,muted:true})}});p.gesture();
    const N=p.S.__test.nodes();
    assert.equal(N.master.gain.value,0,'stored muted');assert.equal(p.S.muted,true);
    p.S.setMuted(false);near(N.master.gain.value,.49,'unmuted: the stored level .7² comes back');
    p.S.masterLevel(.3);near(N.master.gain.value,.09);p.S.setMuted(true);assert.equal(N.master.gain.value,0);p.S.masterLevel(.9);assert.equal(N.master.gain.value,0,'level changes while muted stay silent');
    p.S.setMuted(false);near(N.master.gain.value,.81);
    p.S.mix.setSfx(.5);assert.equal(p.S.mix.sfx,.5,'raw value reported');assert.equal(JSON.parse(p.store.get('sproto-arcade-audio-mix-v1')).sfx,.5,'raw value stored');near(N['sfx.user'].gain.value,.25);
  });

  console.log(JSON.stringify({status:'passed',kind:'audio-engine',cases:cases.length,checks:cases}));
})().catch(error=>{console.log(JSON.stringify({status:'failed',kind:'audio-engine',passed:cases,error:String(error&&error.stack||error)}));process.exitCode=1;});
