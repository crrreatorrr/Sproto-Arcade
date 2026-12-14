#!/usr/bin/env node
// Build budget gate for the web build in dist/ (tools/build-web.mjs).
//   node qa/build-budget.mjs [repo] [distDir]
// Fails when dist/ ships archived reference art (art/reference/), or a canonical boss phase PNG
// next to the -presentation.webp the game actually draws. tools/build-web.mjs runs this on every
// build; qa/run-all.mjs runs it too and reports a skip when no web build is present.
//
// Audio (docs/audio/SOUND_ARCHITECTURE.md §3.5, §8). Before the audio overhaul there was no audio
// allowance at all (the game shipped no audio files). Now:
//   - raw audio sources (audio/**/*.ogg, .m4a, …) never ship: only the base64 packs do;
//   - each pack file (audio/packs/<part>.<fmt>.js) is at most 6 MB;
//   - the boot scope's packs are at most 2.5 MB per format;
//   - one format's packs total at most 80 MB (a player only ever loads one format).
// The pack limits are also checked on the checkout's committed packs when no web build exists,
// so qa/run-all.mjs reports the pack byte totals and catches an oversized pack before a build.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

export const ARCHIVED=/^art\/reference\//;
export const RAW_AUDIO=/\.(ogg|oga|opus|m4a|mp3|wav|aac|flac|aiff?|caf|webm)$/i;
export const AUDIO_LIMITS={packBytes:6e6,bootBytes:2.5e6,formatBytes:80e6};
const PACK=/^audio\/packs\/(.+)\.(ogg|m4a)\.js$/;

function walk(dir,base=dir){
  if(!fs.existsSync(dir))return[];
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
    const full=path.join(dir,e.name);
    return e.isDirectory()?walk(full,base):[path.relative(base,full).split(path.sep).join('/')];
  });
}

/** Reads audio/packs/index.js and lists every pack file of every format it names.
 *  Accepts both index shapes: §3.2 `scopes{<scope>:{parts:[{name,ogg:{file,hash,bytes},m4a}]}}`
 *  and the flat `packs{<name>:{scope?,sounds,ogg:{src,hash,bytes},m4a}}`. */
export function audioPackParts(root){
  const file=path.join(root,'audio/packs/index.js');
  if(!fs.existsSync(file))return[];
  const scope={};scope.window=scope;
  vm.runInNewContext(fs.readFileSync(file,'utf8'),scope,{filename:'audio/packs/index.js'});
  const index=scope.ArcadeSoundIndex||{};
  const formats=Array.isArray(index.formats)?index.formats:Object.keys(index.formats||{ogg:1,m4a:1});
  const parts=[];
  const add=(scopeName,name,fmt,entry)=>{if(entry)parts.push({scope:scopeName,name,format:fmt,file:String(entry.file||entry.src||'').replace(/^\.?\//,''),hash:entry.hash,bytes:entry.bytes});};
  for(const [scopeName,s] of Object.entries(index.scopes||{}))for(const part of s.parts||[])for(const fmt of formats)add(scopeName,part.name,fmt,part[fmt]);
  for(const [name,p] of Object.entries(index.packs||{}))for(const fmt of formats)add(p.scope||name,name,fmt,p[fmt]);
  return parts;
}

/** Byte totals and limit violations for the pack files found in `dir` (a checkout or dist/). */
export function audioPackReport(dir,root=dir){
  const parts=audioPackParts(root),scopeOf=new Map(parts.map(p=>[p.file,p.scope]));
  const packs=walk(path.join(dir,'audio/packs')).map(f=>'audio/packs/'+f).filter(f=>PACK.test(f));
  const totals={},boot={},problems=[];let largest=null;
  for(const file of packs){
    const [,name,fmt]=file.match(PACK),bytes=fs.statSync(path.join(dir,file)).size;
    totals[fmt]=(totals[fmt]||0)+bytes;
    if(!largest||bytes>largest.bytes)largest={file,bytes};
    if(bytes>AUDIO_LIMITS.packBytes)problems.push(`audio pack over ${AUDIO_LIMITS.packBytes/1e6} MB: ${file} (${(bytes/1e6).toFixed(2)} MB)`);
    if(scopeOf.get(file)==='boot'||/^boot(\.|$)/.test(name))boot[fmt]=(boot[fmt]||0)+bytes;
  }
  for(const [fmt,bytes] of Object.entries(boot))if(bytes>AUDIO_LIMITS.bootBytes)problems.push(`boot audio packs over ${AUDIO_LIMITS.bootBytes/1e6} MB (${fmt}): ${(bytes/1e6).toFixed(2)} MB`);
  for(const [fmt,bytes] of Object.entries(totals))if(bytes>AUDIO_LIMITS.formatBytes)problems.push(`${fmt} audio packs over ${AUDIO_LIMITS.formatBytes/1e6} MB in total: ${(bytes/1e6).toFixed(2)} MB`);
  const mb=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,+(v/1e6).toFixed(2)]));
  return {files:packs.length,megabytes:mb(totals),bootMegabytes:mb(boot),largest:largest&&{file:largest.file,megabytes:+(largest.bytes/1e6).toFixed(2)},
    limits:{previous:'none (no audio shipped)',packMegabytes:AUDIO_LIMITS.packBytes/1e6,bootMegabytes:AUDIO_LIMITS.bootBytes/1e6,perFormatMegabytes:AUDIO_LIMITS.formatBytes/1e6},problems};
}

/** Returns the list of budget violations for a built directory (empty when it passes). */
export function budgetViolations(dist,root){
  const files=walk(dist),set=new Set(files),problems=[];
  for(const file of files){
    if(ARCHIVED.test(file))problems.push('archived reference art in dist/: '+file);
    const webp=file.replace(/\.png$/,'-presentation.webp');
    if(webp!==file&&set.has(webp))problems.push('duplicate canonical PNG next to its presentation WebP: '+file);
    if(RAW_AUDIO.test(file))problems.push('raw audio source in dist/ (only audio/packs/*.js ships): '+file);
  }
  problems.push(...audioPackReport(dist,root||dist).problems);
  return problems;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const root=path.resolve(process.argv[2]||path.join(path.dirname(fileURLToPath(import.meta.url)),'..'));
  const dist=path.resolve(process.argv[3]||path.join(root,'dist'));
  const source=audioPackReport(root);
  if(!fs.existsSync(path.join(dist,'build-manifest.json'))){
    const problems=source.problems;
    console.log(JSON.stringify({status:problems.length?'failed':'skipped',kind:'build-budget',reason:'no web build in '+path.relative(root,dist)+' (run node tools/build-web.mjs first); checked the committed audio packs only',audioPacks:source,problems},null,1));
    if(problems.length)process.exitCode=1;
  }else{
    const problems=budgetViolations(dist,root);
    console.log(JSON.stringify({status:problems.length?'failed':'passed',kind:'build-budget',dist:path.relative(root,dist)||'.',audioPacks:{checkout:source,dist:audioPackReport(dist,root)},problems:problems.slice(0,50),count:problems.length},null,1));
    if(problems.length)process.exitCode=1;
  }
}
