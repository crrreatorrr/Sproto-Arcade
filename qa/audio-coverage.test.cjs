#!/usr/bin/env node
/* Audio coverage (AUDIO_SPEC.md §8, docs/audio/SOUND_ARCHITECTURE.md §8). Node only, no browser.
 *   node qa/audio-coverage.test.cjs [repo]
 * Fails when:
 *   1. a manifest id with status new/existing lacks a file in either format (.ogg and .m4a), has a
 *      bad or missing scope, or is missing from audio/packs/index.js;
 *   2. a pack named in audio/packs/index.js is missing, or its hash (sha256[0:12]) or byte count
 *      differs from the file;
 *   3. an event declared between the audio-events markers of audio-hooks.js, trials-audio.js or
 *      ui-audio.js resolves (§5.5: exact, then `*` per dot segment) to no manifest id, directly or
 *      through the file's optional audio-aliases block ({"event":"fallback"|["…"]}), and is not
 *      in IGNORE_EVENTS below. Templates (<slug>, <phase>, <row>, <kind>) are expanded;
 *   4. an ArcadeAudio.voices key, or a dynamic key, has no entry in audio-hooks.js's audio-legacy
 *      table, or its entry names an event that resolves to no manifest id;
 *   5. a level lacks its music (P1/P2, chase, climb, siege) or its ambience beds in the manifest;
 *   6. music-director.js names a track or bed id the manifest lacks.
 * Ids that exist in the manifest but are still `pending` (not generated yet) are warnings only:
 * the engine falls back to synth or silence for them. Orphan source files are warnings too.
 */
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const failures=[],warnings=[];
const fail=m=>failures.push(m),warn=m=>warnings.push(m);
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const exists=f=>fs.existsSync(path.join(root,f));

// ---- Tables (§5.1, §6.1, §6.7) ----
const SLUGS={1:'marina',13:'redkev',2:'lastlight',14:'sprotel',3:'mudline',4:'ranch',5:'neon',6:'circuit',7:'moonkeep',8:'crown',9:'hatchery',10:'verse',11:'rooftop',12:'codebreak'};
const LEVEL_IDS=Object.keys(SLUGS).map(Number);
const SPROTEL_ROWS={1:['beerThrow','cocktailThrow','marlin','diskLaser'],2:['beerStick','cocktailCannon','snacks','marlin','diskLaser','soundWave']};
const IMPACT_KINDS=['hit','guard','water','bounce'];
const LEVEL_MUSIC={11:['mus_chase_rooftop'],12:['mus_climb_codebreak','mus_boss_codebreak_siege']};
for(const id of LEVEL_IDS)if(!LEVEL_MUSIC[id])LEVEL_MUSIC[id]=['mus_boss_'+SLUGS[id]+'_p1','mus_boss_'+SLUGS[id]+'_p2'];
const SHARED_MUSIC=['mus_menu_cabinet'];
// Director events (§9.2) are a separate namespace: they never resolve through triggers.
const DIRECTOR_EVENTS=new Set(['menu','stop','run.start','screen','banner','pause','lowhealth','barrage','boss.section','phase.shift.start','phase.shift.progress','phase.two.start','boss.defeat','record','unlock','ambience.crossfade']);
// Events that are deliberately silent (no manifest id by design). Keep each with a reason.
const IGNORE_EVENTS=new Map([
  ['player.knockout','the knockout moment is scored by the director (sting_defeat on the lost screen); a second SFX would double it'],
  ['story.knockout','the knockout card is scored by the director (sting_defeat on the lost screen)'],
  ['boss.codebreak.summit','310:70 is dead in game.js (muted at shift===1); the director\'s shift riser replaces it (§5.6)'],
]);
// Legacy keys that never reach the engine (§5.6).
const IGNORE_LEGACY=new Map([
  ['310:70','dead today: muted at shift===1 (game.js:638); the shift riser replaces it'],
]);

// ---- Manifest ----
const manifestFile='audio/sound_manifest.json';
let manifest;
try{manifest=JSON.parse(read(manifestFile));}catch(e){fail(manifestFile+' is missing or not JSON: '+e.message);manifest={sounds:[]};}
const sounds=Array.isArray(manifest)?manifest:(manifest.sounds||[]);
const byId=new Map();
const STATUSES=new Set(['new','existing','pending','synth']);
const READY=new Set(['new','existing']);
const validScope=s=>typeof s==='string'&&(/^(boot|trials|combat)$/.test(s)||/^encounter:(\d+|[a-z]+)$/.test(s));
for(const e of sounds){
  if(!e||typeof e.id!=='string'||!/^[a-z0-9_]+$/.test(e.id)){fail('manifest entry without a snake_case id: '+JSON.stringify(e).slice(0,120));continue;}
  if(byId.has(e.id))fail('duplicate manifest id '+e.id);
  byId.set(e.id,e);
  if(!STATUSES.has(e.status))fail(`${e.id}: unknown status ${JSON.stringify(e.status)}`);
  if(!validScope(e.scope))fail(`${e.id}: needs exactly one scope (boot, trials, combat or encounter:<level>), has ${JSON.stringify(e.scope)}`);
  if(!['music','ambience','sfx','ui'].includes(e.bus))fail(`${e.id}: unknown bus ${JSON.stringify(e.bus)}`);
  if(!READY.has(e.status))continue;
  const files=(e.files||[]).map(f=>String(f).replace(/^\.?\//,''));
  const oggs=files.filter(f=>f.endsWith('.ogg')),m4as=files.filter(f=>f.endsWith('.m4a'));
  if(!oggs.length)fail(`${e.id} (${e.status}): no .ogg file listed`);
  for(const f of oggs)if(!files.includes(f.replace(/\.ogg$/,'.m4a')))fail(`${e.id}: ${f} has no .m4a twin in the manifest`);
  for(const f of m4as)if(!files.includes(f.replace(/\.m4a$/,'.ogg')))fail(`${e.id}: ${f} has no .ogg twin in the manifest`);
  for(const f of files)if(!exists(f))fail(`${e.id} (${e.status}): file missing on disk: ${f}`);
  if(Number.isInteger(e.variants)&&oggs.length&&e.variants!==oggs.length)fail(`${e.id}: variants is ${e.variants} but ${oggs.length} .ogg files are listed`);
}
const pendingIds=[...byId.values()].filter(e=>e.status==='pending').map(e=>e.id);
if(pendingIds.length)warn(`${pendingIds.length} manifest ids are pending (not generated yet; synth or silent fallback): `+pendingIds.slice(0,25).join(', ')+(pendingIds.length>25?', …':''));
// Orphan processed sources (on disk, in no manifest entry).
const listed=new Set(sounds.flatMap(e=>(e.files||[]).map(f=>String(f).replace(/^\.?\//,''))));
for(const dir of ['music','ambience','sfx','ui','voice']){
  if(!exists('audio/'+dir))continue;
  const orphans=fs.readdirSync(path.join(root,'audio',dir)).filter(f=>/\.(ogg|m4a)$/.test(f)).map(f=>`audio/${dir}/${f}`).filter(f=>!listed.has(f));
  if(orphans.length)warn(`${orphans.length} source files in audio/${dir}/ are in no manifest entry (never packed): `+orphans.slice(0,10).join(', '));
}

// ---- Trigger resolution (§5.5) ----
const triggerIds=new Map(); // pattern -> ids (manifest order)
for(const e of sounds)for(const t of e.triggers||[]){if(!triggerIds.has(t))triggerIds.set(t,[]);triggerIds.get(t).push(e.id);}
const segRe=new Map();
function segMatch(pattern,value){
  if(pattern===value)return true;
  if(!pattern.includes('*'))return false;
  let re=segRe.get(pattern);
  if(!re){re=new RegExp('^'+pattern.split('*').map(s=>s.replace(/[.+?^${}()|[\]\\]/g,'\\$&')).join('[^.]*')+'$');segRe.set(pattern,re);}
  return re.test(value);
}
/** Manifest ids an event reaches: the exact trigger, then wildcard patterns (most specific first). */
function resolve(event){
  const ids=[],segs=event.split('.');
  if(triggerIds.has(event))ids.push(...triggerIds.get(event));
  const wild=[...triggerIds.keys()].filter(p=>p.includes('*')&&p.split('.').length===segs.length&&p.split('.').every((s,i)=>segMatch(s,segs[i])));
  wild.sort((a,b)=>a.split('*').length-b.split('*').length);
  for(const p of wild)ids.push(...triggerIds.get(p));
  return [...new Set(ids)];
}
/** 'ok' (a generated id), 'pending' (only ungenerated ids) or 'missing'. */
function coverage(event){
  const ids=resolve(event);
  if(!ids.length)return {state:'missing',ids};
  return {state:ids.some(id=>READY.has(byId.get(id)?.status)||byId.get(id)?.status==='synth')?'ok':'pending',ids};
}

// ---- Template expansion ----
function expand(template){
  let list=[{event:String(template).replace(/\$\{(\w+)\}|\{(\w+)\}/g,(_,a,b)=>'<'+(a||b)+'>'),slug:null,phase:null}];
  const step=(name,values)=>{
    const next=[];
    for(const item of list){
      if(!item.event.includes('<'+name+'>')){next.push(item);continue;}
      for(const v of values(item))next.push({...item,event:item.event.split('<'+name+'>').join(v.value),...v.bind});
    }
    list=next;
  };
  step('slug',()=>LEVEL_IDS.map(id=>({value:SLUGS[id],bind:{slug:SLUGS[id]}})));
  step('level',()=>LEVEL_IDS.map(id=>({value:String(id),bind:{slug:SLUGS[id]}})));
  step('phase',()=>[1,2].map(p=>({value:String(p),bind:{phase:p}})));
  step('row',item=>{
    const heavy=/^proj\./.test(item.event)?['H']:[];
    if(item.slug==='sprotel'){const rows=item.phase?SPROTEL_ROWS[item.phase]:[...new Set([...SPROTEL_ROWS[1],...SPROTEL_ROWS[2]])];return [...rows,...heavy].map(r=>({value:r}));}
    return ['A','B','C',...heavy].map(r=>({value:r}));
  });
  step('kind',()=>IMPACT_KINDS.map(k=>({value:k})));
  return list.map(i=>i.event);
}
/** Check one declared event or template. `aliases` (from the file's audio-aliases block) are the
 *  names the hook falls back to when the first resolves to nothing; the event is covered when any
 *  of them is. Placeholders are expanded jointly, so an alias keeps the event's slug and phase. */
const RANK={missing:0,pending:1,ok:2};
function checkEvent(source,template,aliases=[]){
  if(DIRECTOR_EVENTS.has(template))return;
  if(IGNORE_EVENTS.has(template))return;
  const concrete=expand([template,...aliases].join(' | ')),missing=[],pending=[];
  for(const combined of concrete){
    const [event,...alts]=combined.split(' | ');
    if(IGNORE_EVENTS.has(event))continue;
    let best='missing';
    for(const name of [event,...alts]){
      // An unknown placeholder (<move>, <rule>, …) matches any single segment.
      const state=/<\w+>/.test(name)?freeCoverage(name):coverage(name).state;
      if(RANK[state]>RANK[best])best=state;
    }
    if(best==='missing')missing.push(event);else if(best==='pending')pending.push(event);
  }
  const via=aliases.length?' (or '+aliases.join(', ')+')':'';
  if(missing.length)fail(`${source}: ${template}${via} → no manifest trigger for ${missing.length}/${concrete.length}: `+missing.slice(0,6).join(', ')+(missing.length>6?', …':''));
  if(pending.length)warn(`${source}: ${template}${via} → only pending ids for ${pending.length}/${concrete.length}: `+pending.slice(0,4).join(', ')+(pending.length>4?', …':''));
}
function freeCoverage(event){
  const segs=event.split('.');
  const ids=[];
  for(const [p,list] of triggerIds){const ps=p.split('.');if(ps.length===segs.length&&ps.every((s,i)=>/^<\w+>$/.test(segs[i])||segMatch(s,segs[i])||segMatch(segs[i].replace(/<\w+>/g,'*'),s)))ids.push(...list);}
  if(!ids.length)return 'missing';
  return ids.some(id=>READY.has(byId.get(id)?.status)||byId.get(id)?.status==='synth')?'ok':'pending';
}

// ---- 3. audio-events marker arrays ----
function markerJson(file,name){
  const text=read(file),re=new RegExp('/\\*\\s*'+name+':begin\\s*\\*/([\\s\\S]*?)/\\*\\s*'+name+':end\\s*\\*/','g');
  const blocks=[...text.matchAll(re)].map(m=>m[1].trim());
  if(!blocks.length)return null;
  return blocks.map((b,i)=>{try{return JSON.parse(b);}catch(e){fail(`${file}: ${name} block ${i+1} is not JSON (${e.message})`);return null;}});
}
const HOOK_FILES=['audio-hooks.js','trials-audio.js','ui-audio.js'];
let declared=0;
for(const file of HOOK_FILES){
  if(!exists(file)){fail(file+' is missing (its audio-events markers are part of the coverage contract)');continue;}
  const blocks=markerJson(file,'audio-events');
  if(!blocks){fail(file+': no /* audio-events:begin */ … /* audio-events:end */ JSON array');continue;}
  // Optional /* audio-aliases:begin */ {"event":"fallback event" | ["…"]} /* audio-aliases:end */.
  const aliases=Object.assign({},...(markerJson(file,'audio-aliases')||[]).filter(b=>b&&typeof b==='object'&&!Array.isArray(b)));
  const aliasOf=name=>[].concat(aliases[name]??[]).filter(a=>typeof a==='string');
  for(const block of blocks){
    if(!Array.isArray(block)){if(block!==null)fail(file+': audio-events must be a JSON array of event names');continue;}
    for(const event of block){
      if(typeof event!=='string'||!event){fail(file+': non-string event '+JSON.stringify(event));continue;}
      declared++;checkEvent(file,event,aliasOf(event));
    }
  }
}

// ---- 4. legacy 'freq:end' keys ----
function voiceKeys(){
  try{
    const scope=vm.createContext({localStorage:{getItem:()=>null,setItem(){}},setInterval,clearInterval,setTimeout,clearTimeout,console});
    scope.window=scope;
    vm.runInContext(read('story-audio.js'),scope,{filename:'story-audio.js'});
    if(Array.isArray(scope.ArcadeAudio?.voices))return scope.ArcadeAudio.voices;
  }catch(e){warn('story-audio.js did not run in a bare vm ('+e.message+'); reading VOICES keys from the source text');}
  const body=read('story-audio.js').match(/const VOICES=\{([\s\S]*?)\n\s*\};/);
  return body?[...body[1].matchAll(/'(\d+:\d+)'\s*:/g)].map(m=>m[1]):[];
}
const legacyKeys=[...new Set([...voiceKeys(),...LEVEL_IDS.map((_,i)=>`${380+35*i}:140`),'300:100','710:100','520:880'])];
let legacyTable=null;
if(exists('audio-hooks.js')){
  const blocks=markerJson('audio-hooks.js','audio-legacy');
  if(!blocks)fail('audio-hooks.js: no /* audio-legacy:begin */ … /* audio-legacy:end */ JSON table');
  else legacyTable=Object.assign({},...blocks.filter(b=>b&&typeof b==='object'));
}
/** Every event name a legacy table entry can produce (string, array, {event}, {events}, nested branches). */
function legacyEvents(value,out=[]){
  if(typeof value==='string')out.push(value);
  else if(Array.isArray(value))value.forEach(v=>legacyEvents(v,out));
  else if(value&&typeof value==='object'){
    // {event} / {events} name the event; other string fields (conditions, ids, notes) are not events.
    if('event' in value||'events' in value){legacyEvents(value.event,out);legacyEvents(value.events,out);}
    for(const v of Object.values(value))if(v&&typeof v==='object')legacyEvents(v,out);
  }
  return out;
}
let legacyChecked=0;
if(legacyTable){
  const keys=Object.keys(legacyTable);
  const lookup=key=>{
    if(Object.prototype.hasOwnProperty.call(legacyTable,key))return legacyTable[key];
    // A template key such as "${380+levelIndex*35}:140" or "<hazard>:140" covers the dynamic hazard keys.
    const [f,e]=key.split(':');
    if(e==='140'&&+f>=380&&(+f-380)%35===0)return legacyTable[keys.find(k=>/:140$/.test(k)&&/[^\d:]/.test(k))];
    return undefined;
  };
  for(const key of legacyKeys){
    if(IGNORE_LEGACY.has(key))continue;
    const entry=lookup(key);
    if(entry===undefined){fail(`audio-legacy table has no entry for voice key ${key}`);continue;}
    const events=legacyEvents(entry).filter(e=>/^[a-z][\w-]*(\.[\w<>{}$*-]+)+$/.test(e));
    if(!events.length){fail(`audio-legacy ${key}: entry names no event (${JSON.stringify(entry).slice(0,80)})`);continue;}
    legacyChecked++;
    for(const event of events)checkEvent('audio-legacy '+key,event);
  }
}

// ---- 5. level music and beds ----
function need(id,what){
  const e=byId.get(id);
  if(!e)fail(`${what}: ${id} is not in the manifest`);
  else if(!READY.has(e.status))warn(`${what}: ${id} is ${e.status}`);
}
for(const id of SHARED_MUSIC)need(id,'menu music');
for(const level of LEVEL_IDS){
  for(const id of LEVEL_MUSIC[level])need(id,`level ${level} (${SLUGS[level]}) music`);
  const scopes=new Set(['encounter:'+level,'encounter:'+SLUGS[level]]);
  const beds=sounds.filter(e=>e.bus==='ambience'&&e.loop&&scopes.has(e.scope));
  const wanted=level===11?1:2;
  if(beds.length<wanted)fail(`level ${level} (${SLUGS[level]}) has ${beds.length} ambience beds in the manifest, needs ${wanted} (P1/P2)`);
  for(const bed of beds)if(!READY.has(bed.status))warn(`level ${level} (${SLUGS[level]}) bed ${bed.id} is ${bed.status}`);
}

// ---- 6. ids named in music-director.js ----
let directorIds=0;
if(!exists('music-director.js'))fail('music-director.js is missing');
else{
  const text=read('music-director.js').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,'');
  const ids=new Set([...text.matchAll(/['"`]((?:mus|amb|sfx)_[a-z0-9_]*[a-z0-9])['"`]/g)].map(m=>m[1]));
  directorIds=ids.size;
  for(const id of ids)need(id,'music-director.js');
}

// ---- 1b/2. pack index ----
let packFiles=0;
const indexFile='audio/packs/index.js';
if(!exists(indexFile))fail(indexFile+' is missing (node tools/build-audio-packs.mjs writes it)');
else{
  const scope={};scope.window=scope;
  try{vm.runInNewContext(read(indexFile),scope,{filename:indexFile});}catch(e){fail(indexFile+' does not run: '+e.message);}
  const index=scope.ArcadeSoundIndex;
  if(!index||typeof index!=='object')fail(indexFile+' does not define window.ArcadeSoundIndex');
  else{
    const formats=Array.isArray(index.formats)?index.formats:Object.keys(index.formats||{ogg:1,m4a:1});
    for(const f of ['ogg','m4a'])if(!formats.includes(f))fail(`${indexFile}: format ${f} is not listed`);
    const parts=[];
    for(const [scopeName,s] of Object.entries(index.scopes||{}))for(const part of s.parts||[])parts.push({name:part.name||scopeName,ids:part.ids||part.sounds||[],entry:part});
    for(const [name,p] of Object.entries(index.packs||{}))parts.push({name,ids:p.sounds||p.ids||[],entry:p});
    const packOf=new Map();
    for(const part of parts){
      for(const id of part.ids){if(packOf.has(id)&&packOf.get(id)!==part.name)fail(`${id} is in two packs: ${packOf.get(id)} and ${part.name}`);packOf.set(id,part.name);}
      for(const fmt of ['ogg','m4a']){
        const entry=part.entry[fmt];
        if(!entry){fail(`${indexFile}: pack ${part.name} has no ${fmt} file`);continue;}
        const file=String(entry.file||entry.src||'').replace(/^\.?\//,'');
        if(!file||!exists(file)){fail(`${indexFile}: pack ${part.name} (${fmt}) file missing: ${file}`);continue;}
        packFiles++;
        const buf=fs.readFileSync(path.join(root,file)),hash=crypto.createHash('sha256').update(buf).digest('hex').slice(0,12);
        if(entry.hash!==hash)fail(`${file}: index hash ${entry.hash} but the file hashes to ${hash} (node tools/build-audio-packs.mjs)`);
        if(entry.bytes!=null&&entry.bytes!==buf.length)fail(`${file}: index says ${entry.bytes} bytes, file has ${buf.length}`);
      }
    }
    const indexed=new Set([...packOf.keys(),...Object.keys(index.sounds||{})]);
    for(const e of byId.values())if(READY.has(e.status)&&!indexed.has(e.id))fail(`${e.id} (${e.status}) is in no pack of ${indexFile} (node tools/build-audio-packs.mjs)`);
    for(const id of indexed)if(!byId.has(id))warn(`${indexFile} packs ${id}, which is not in the manifest`);
  }
}

const result={status:failures.length?'failed':'passed',kind:'audio-coverage',manifestIds:byId.size,
  ready:[...byId.values()].filter(e=>READY.has(e.status)).length,pending:pendingIds.length,
  declaredEvents:declared,legacyKeys:legacyChecked,directorIds,packFiles,
  failures:failures.slice(0,80),failureCount:failures.length,warnings:warnings.slice(0,60),warningCount:warnings.length};
console.log(JSON.stringify(result,null,1));
if(failures.length)process.exitCode=1;
