#!/usr/bin/env node
// Wraps the processed audio files into classic-script packs that load on file:// (where fetch and
// XHR of local files fail). It never re-encodes: encoding is process-audio.mjs. See
// docs/audio/SOUND_ARCHITECTURE.md §3.2.
//
//   node tools/build-audio-packs.mjs                 write audio/packs/* (and delete stale packs)
//   node tools/build-audio-packs.mjs --check         rebuild in memory; exit 1 if any committed byte differs
//   node tools/build-audio-packs.mjs --extract <dir> write the committed packs' contents back out as files
//
// Inputs: audio/sound_manifest.json (may be absent or partial) and audio/{music,ambience,sfx,ui}/<key>.ogg|.m4a
// with optional <key>.report.json (tempo and duration). Entries with status "synth", or with no
// processed file yet ("pending"), are skipped: the engine falls back to synth or silence. Processed
// files the manifest does not name are still packed, with metadata guessed from their folder and name.
//
// Each scope (boot, trials, encounter:<slug>) splits into part 0 (everything needed to start: P1
// music, ambience and SFX) and part .p2 (P2 or siege music and P2-only beds). A part over 6 MB splits
// again (.2, .3). One pack per part and format:
//   ArcadeSoundPacks.register("encounter:marina","ogg",{"<key>":"<base64>",...});
// and audio/packs/index.js (window.ArcadeSoundIndex) with sounds, triggers and scopes. Output is
// deterministic: sorted keys, LF, no timestamps.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const audioDir=path.join(root,'audio'),outDir=path.join(audioDir,'packs');
const FORMATS=['ogg','m4a'];
const MIME={ogg:'audio/ogg; codecs="opus"',m4a:'audio/mp4; codecs="mp4a.40.2"'};
const PART_LIMIT=6*1024*1024;
const DIRS=['music','ambience','sfx','ui'];
/** Level id -> slug (§5.1). The manifest may use either form in `scope`. */
export const LEVEL_SLUGS={1:'marina',13:'redkev',2:'lastlight',14:'sprotel',3:'mudline',4:'ranch',5:'neon',6:'circuit',7:'moonkeep',8:'crown',9:'hatchery',10:'verse',11:'rooftop',12:'codebreak'};
const SLUGS=new Set(Object.values(LEVEL_SLUGS));
const sha=buf=>crypto.createHash('sha256').update(buf).digest('hex');
const rel=f=>path.relative(root,f).split(path.sep).join('/');
const readJson=(file,fallback)=>{try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{return fallback;}};
const J=v=>JSON.stringify(v);

/** 'encounter:1' or 'encounter:marina' -> 'encounter:marina'; boot, trials and combat stay; others are guessed. */
export function normalizeScope(scope,id){
  const s=String(scope||'').trim();
  if(s==='boot'||s==='trials'||s==='combat')return s;
  const m=/^(?:encounter|level|boss):(.+)$/.exec(s);
  if(m){
    if(LEVEL_SLUGS[m[1]])return 'encounter:'+LEVEL_SLUGS[m[1]];
    if(SLUGS.has(m[1]))return 'encounter:'+m[1];
  }
  return guessScope(id);
}
/** Scope for a sound with no usable manifest scope. */
export function guessScope(id){
  if(/^trials_|_trials_/.test(id))return 'trials';
  for(const slug of SLUGS)if(new RegExp(`(^|_)${slug}(_|$)`).test(id))return 'encounter:'+slug;
  return 'boot';
}
const scopeFile=scope=>scope.replace(/[^a-z0-9]+/gi,'-');
const stemOf=file=>path.basename(file).replace(/\.(ogg|m4a)$/,'');
const variantBase=stem=>stem.replace(/_\d{2}$/,'');

/** Every processed stem on disk: stem -> {dir, ogg, m4a} (paths relative to the repo). */
function scanDisk(){
  const stems=new Map();
  for(const dir of DIRS){
    const full=path.join(audioDir,dir);
    if(!fs.existsSync(full))continue;
    for(const f of fs.readdirSync(full).sort()){
      const m=/^(.+)\.(ogg|m4a)$/.exec(f);
      if(!m)continue;
      const rec=stems.get(m[1])||{dir,stem:m[1]};
      rec[m[2]]=`audio/${dir}/${f}`;
      stems.set(m[1],rec);
    }
  }
  return stems;
}

function guessEntry(id,dir){
  const bus=dir==='music'?'music':dir==='ambience'?'ambience':dir==='ui'?'ui':(/^(sting_|mus_)/.test(id)?'music':'sfx');
  const group=bus==='ui'?'ui':bus!=='sfx'?'world':/^sfx_player_|^sfx_pickup_/.test(id)?'player':/^sfx_boss_|^proj_/.test(id)?'boss':/^sfx_enemy_/.test(id)?'enemy':'world';
  const loop=(bus==='music'&&/^mus_/.test(id))||(bus==='ambience'&&!/^amb_os_/.test(id));
  return {id,bus,group,loop,scope:guessScope(id),status:'unlisted',triggers:[]};
}

/** P2 part: P2 or siege music and P2-only beds (§3.2 step 3). */
function isP2(id,s){
  if(s.bus==='music'&&s.loop&&(/_p2$/.test(id)||/_siege$/.test(id)))return true;
  if(s.bus==='ambience'&&s.loop&&(s.triggers||[]).length&&(s.triggers||[]).every(t=>/\.p2$/.test(t)))return true;
  return false;
}

/** Reads the manifest and disk; returns the sounds to pack (manifest order, then unlisted files). */
export function collectSounds(){
  const manifest=readJson(path.join(audioDir,'sound_manifest.json'),null);
  const list=Array.isArray(manifest)?manifest:Array.isArray(manifest?.sounds)?manifest.sounds:[];
  const disk=scanDisk(),claimed=new Set(),sounds=new Map(),problems=[];
  const keyFor=stem=>{
    const rec=disk.get(stem);
    if(!rec)return null;
    if(!rec.ogg||!rec.m4a){problems.push(`${stem}: only ${rec.ogg?'.ogg':'.m4a'} exists (both formats are required)`);return null;}
    return stem;
  };
  for(const entry of list){
    if(!entry||typeof entry.id!=='string'||!entry.id||entry.status==='synth'||sounds.has(entry.id))continue;
    const named=[...new Set((entry.files||[]).map(f=>stemOf(String(f))))];
    for(const stem of named)claimed.add(stem);
    const keys=named.map(keyFor).filter(Boolean);
    if(!keys.length)continue; // pending: nothing processed yet, the engine falls back
    sounds.set(entry.id,{...entry,keys});
  }
  // Processed files the manifest does not name: extra variants of a listed id, or new ids.
  const extra=new Map();
  for(const [stem,rec] of disk){
    if(claimed.has(stem))continue;
    const base=variantBase(stem),id=sounds.has(stem)?stem:sounds.has(base)?base:/_\d{2}$/.test(stem)?base:stem;
    if(!extra.has(id))extra.set(id,{dir:rec.dir,stems:[]});
    extra.get(id).stems.push(stem);
  }
  for(const [id,{dir,stems}] of [...extra].sort((a,b)=>a[0]<b[0]?-1:1)){
    const keys=stems.sort().map(keyFor).filter(Boolean);
    if(!keys.length)continue;
    if(sounds.has(id)){const s=sounds.get(id);s.keys=[...new Set([...s.keys,...keys])].sort();continue;}
    const listed=list.find(e=>e&&e.id===id&&e.status!=='synth');
    sounds.set(id,{...(listed||guessEntry(id,dir)),keys});
  }
  if(problems.length)throw Error('audio files missing a format:\n  '+problems.join('\n  '));
  for(const s of sounds.values()){
    s.scope=normalizeScope(s.scope,s.id);
    const report=readJson(path.join(root,(disk.get(s.keys[0]).ogg).replace(/\.ogg$/,'.report.json')),null);
    if(report?.tempo&&Number.isFinite(report.tempo.bpm)){
      s.reportTempo={bpm:report.tempo.bpm,beatsPerBar:report.tempo.beats_per_bar||4,bars:Math.round(report.tempo.bars)};
    }
    if(Number.isFinite(report?.after?.duration))s.duration=Math.round(report.after.duration*1e4)/1e4;
    if(s.loop==null&&typeof report?.loop==='boolean')s.loop=report.loop;
    // Loops re-encoded by tools/encode-loop-m4a.mjs: both formats loop 0..loopEnd (the decoded .ogg length).
    const ml=report?.m4aLoop;
    if(s.loop&&ml&&ml.loopSamples>0&&ml.sampleRate>0&&!Number.isFinite(s.loopEnd)){
      const sec=n=>Math.round(n/ml.sampleRate*1e6)/1e6,pre=ml.prerollSamples||0;
      s.loopStart=0;s.loopEnd=sec(ml.loopSamples);s.duration=Math.round(ml.loopSamples/ml.sampleRate*1e4)/1e4;
      s.loopByFormat={m4a:{loopStart:sec(pre),loopEnd:sec(pre+ml.loopSamples)}};
    }
  }
  return {sounds,disk};
}

const DEFAULT_PRIORITY={boss:90,player:70,enemy:50,world:30,ui:10};
function indexEntry(s){
  const e={bus:s.bus||'sfx',group:s.group??null,variants:s.keys.length,loop:Boolean(s.loop),
    priority:Number.isFinite(s.priority)?s.priority:(DEFAULT_PRIORITY[s.group]??50),
    maxInstances:Number.isFinite(s.maxInstances)?s.maxInstances:(s.loop?1:4),
    gainDb:Number.isFinite(s.gainDb)?s.gainDb:0,pitchJitter:Number.isFinite(s.pitchJitter)?s.pitchJitter:(s.loop?0:.03),
    scope:s.scope};
  const tempo={bpm:s.bpm??s.reportTempo?.bpm,beatsPerBar:s.beatsPerBar??s.reportTempo?.beatsPerBar,bars:s.bars??s.reportTempo?.bars};
  if(Number.isFinite(tempo.bpm)){e.bpm=tempo.bpm;e.beatsPerBar=Number.isFinite(tempo.beatsPerBar)?tempo.beatsPerBar:4;if(Number.isFinite(tempo.bars))e.bars=tempo.bars;}
  for(const k of ['hitAt','loopStart','loopEnd'])if(Number.isFinite(s[k]))e[k]=s[k];
  if(s.loopByFormat)e.loopByFormat=s.loopByFormat;
  if(s.duck==='impact'||s.duck==='stinger')e.duck=s.duck;
  if(Number.isFinite(s.duration))e.duration=s.duration;
  e.files=s.keys;
  return e;
}

/** Builds every output in memory: Map(relative path -> string), plus the index object. */
export function build(){
  const {sounds,disk}=collectSounds();
  const b64={};
  for(const s of sounds.values())for(const key of s.keys)for(const fmt of FORMATS){
    (b64[fmt]??={})[key]=fs.readFileSync(path.join(root,disk.get(key)[fmt])).toString('base64');
  }
  // Scope -> part 0 ids and p2 ids.
  const scopes=new Map();
  for(const [id,s] of sounds){
    if(!scopes.has(s.scope))scopes.set(s.scope,{main:[],p2:[]});
    scopes.get(s.scope)[s.scope.startsWith('encounter:')&&isP2(id,s)?'p2':'main'].push(id);
  }
  const outputs=new Map(),indexScopes={};
  const size=id=>Math.max(...FORMATS.map(fmt=>sounds.get(id).keys.reduce((n,k)=>n+b64[fmt][k].length+k.length+6,0)));
  for(const scope of [...scopes.keys()].sort()){
    const {main,p2}=scopes.get(scope),parts=[];
    for(const [suffix,ids] of [['',main],['.p2',p2]]){
      if(!ids.length)continue;
      const chunks=[[]];let used=0;
      for(const id of ids.sort()){
        const n=size(id);
        if(chunks.at(-1).length&&used+n>PART_LIMIT){chunks.push([]);used=0;}
        chunks.at(-1).push(id);used+=n;
      }
      chunks.forEach((chunk,i)=>parts.push({name:scopeFile(scope)+suffix+(i?'.'+(i+1):''),ids:chunk}));
    }
    indexScopes[scope]={parts:parts.map(part=>{
      const out={name:part.name,ids:part.ids};
      for(const fmt of FORMATS){
        const map={};
        for(const key of part.ids.flatMap(id=>sounds.get(id).keys).sort())map[key]=b64[fmt][key];
        const body='/* Generated by tools/build-audio-packs.mjs from audio/sound_manifest.json. Do not edit. */\n'+
          'window.ArcadeSoundPacks&&window.ArcadeSoundPacks.register('+J(scope)+','+J(fmt)+','+J(map)+');\n';
        const file=`audio/packs/${part.name}.${fmt}.js`;
        outputs.set(file,body);
        out[fmt]={file,hash:sha(body).slice(0,12),bytes:Buffer.byteLength(body)};
      }
      return out;
    })};
  }
  const soundIds=[...sounds.keys()].sort();
  const triggers={};
  for(const s of sounds.values())for(const t of s.triggers||[])if(typeof t==='string'&&t)(triggers[t]??=[]).includes(s.id)||triggers[t].push(s.id);
  const allHashes=Object.values(indexScopes).flatMap(sc=>sc.parts.flatMap(p=>FORMATS.map(f=>p[f].hash)));
  const index={version:sha(allHashes.join('')).slice(0,12),formats:MIME,sounds:{},triggers,scopes:indexScopes};
  for(const id of soundIds)index.sounds[id]=indexEntry(sounds.get(id));
  const lines=['/* Generated by tools/build-audio-packs.mjs. Do not edit. */','window.ArcadeSoundIndex={',
    '"version":'+J(index.version)+',','"formats":'+J(index.formats)+','];
  const block=(name,obj,last)=>{
    const keys=Object.keys(obj);
    lines.push(J(name)+':{'+(keys.length?'':'}'+(last?'':',')));
    if(keys.length){keys.forEach((k,i)=>lines.push(J(k)+':'+J(obj[k])+(i<keys.length-1?',':'')));lines.push('}'+(last?'':','));}
  };
  block('sounds',index.sounds);block('triggers',index.triggers);block('scopes',index.scopes,true);
  lines.push('};','');
  outputs.set('audio/packs/index.js',lines.join('\n'));
  return {outputs,index};
}

function stale(outputs){
  const out=[];
  for(const [file,body] of outputs){const dest=path.join(root,file);if(!fs.existsSync(dest)||fs.readFileSync(dest,'utf8')!==body)out.push(file);}
  if(fs.existsSync(outDir))for(const f of fs.readdirSync(outDir).sort())if(f.endsWith('.js')&&!outputs.has('audio/packs/'+f))out.push('audio/packs/'+f+' (not generated)');
  return out;
}

function write(outputs){
  fs.mkdirSync(outDir,{recursive:true});
  for(const f of fs.readdirSync(outDir))if(f.endsWith('.js')&&!outputs.has('audio/packs/'+f))fs.unlinkSync(path.join(outDir,f));
  for(const [file,body] of outputs){const dest=path.join(root,file);if(!fs.existsSync(dest)||fs.readFileSync(dest,'utf8')!==body)fs.writeFileSync(dest,body);}
}

/** Writes the committed packs' audio back out: <dir>/<fmt>/<key>.<fmt>. */
function extract(dir){
  const scope={};scope.window=scope;
  vm.runInNewContext(fs.readFileSync(path.join(outDir,'index.js'),'utf8'),scope);
  const index=scope.ArcadeSoundIndex;let count=0;
  for(const sc of Object.values(index.scopes))for(const part of sc.parts)for(const fmt of FORMATS){
    if(!part[fmt])continue;
    const box={window:{ArcadeSoundPacks:{register(_scope,_fmt,map){
      fs.mkdirSync(path.join(dir,fmt),{recursive:true});
      for(const [key,data] of Object.entries(map)){fs.writeFileSync(path.join(dir,fmt,key+'.'+fmt),Buffer.from(data,'base64'));count++;}
    }}}};
    vm.runInNewContext(fs.readFileSync(path.join(root,part[fmt].file),'utf8'),box);
  }
  return count;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2);
  try{
    if(args.includes('--extract')){
      const dir=args[args.indexOf('--extract')+1];
      if(!dir)throw Error('--extract needs a directory');
      const count=extract(path.resolve(dir));
      console.log(J({status:'extracted',kind:'audio-packs',files:count,dir:path.resolve(dir)}));
    }else if(args.includes('--check')){
      const {outputs,index}=build(),bad=stale(outputs);
      console.log(J({status:bad.length?'failed':'passed',kind:'audio-packs',sounds:Object.keys(index.sounds).length,
        files:outputs.size,stale:bad.slice(0,20),count:bad.length,
        hint:bad.length?'run node tools/build-audio-packs.mjs':undefined}));
      if(bad.length)process.exitCode=1;
    }else{
      const {outputs,index}=build();write(outputs);
      let bytes=0;for(const b of outputs.values())bytes+=Buffer.byteLength(b);
      const parts=Object.values(index.scopes).reduce((n,s)=>n+s.parts.length,0);
      console.log(J({status:'built',kind:'audio-packs',version:index.version,sounds:Object.keys(index.sounds).length,
        scopes:Object.keys(index.scopes).length,parts,files:outputs.size,bytes}));
    }
  }catch(error){
    console.log(J({status:'failed',kind:'audio-packs',error:String(error&&error.message||error)}));
    process.exitCode=1;
  }
}
