#!/usr/bin/env node
// Asset QA for the processed audio sources (AUDIO_SPEC.md §8, docs/audio/SOUND_ARCHITECTURE.md §8).
// Manual: needs ffmpeg/ffprobe, which CI does not have, so qa/run-all.mjs does not run it.
//
//   node tools/audio-asset-qa.mjs [--only <id-substring>] [--jobs 4] [--out docs/audio/ASSET_QA.json] [--no-write]
//
// For every source file of every manifest id with status new/existing (both .ogg and .m4a), and
// every processed file no manifest entry lists, it runs
//   ~/games/audio-overhaul/scripts/process-audio.mjs --check <file> --kind <kind> [--loop]
// (loudness, true peak, clipping, near-silence, loop seam level jump, leading silence), with the
// kind and loop flag from the file's .report.json (written by process-audio) or else the manifest.
// It adds:
//   - leading silence under 5 ms for one-shot sfx/ui/stinger files (hits must land on the frame), except
//     sounds with a manifest hitAt, which the director schedules by that point (a note, not a failure);
//   - each loop's duration within 20 ms of a whole number of bars (bpm and bars from the report);
//   - the .ogg and .m4a durations of one source within 60 ms (AAC priming, §6.1 `lead`).
// A music loop whose only problem is the seam level jump, and whose report has a `processing`
// note (bar-trimmed source plus a documented seam crossfade), is a warning, not a failure: the
// seam test compares 30 ms of RMS across the loop point and the musical crossfade can exceed it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const opt=(name,def)=>{const i=args.indexOf('--'+name);return i>=0&&args[i+1]&&!args[i+1].startsWith('--')?args[i+1]:def;};
const PROCESS=process.env.PROCESS_AUDIO||path.join(os.homedir(),'games/audio-overhaul/scripts/process-audio.mjs');
const out=path.resolve(root,opt('out','docs/audio/ASSET_QA.json'));
const only=opt('only',''),jobs=Math.max(1,Number(opt('jobs',os.cpus().length>4?4:2)));
const KINDS=new Set(['music','ambience','stinger','sfx','ui']);

function have(cmd){try{execFileSync(cmd,['-version'],{stdio:'ignore'});return true;}catch{return false;}}
if(!have('ffmpeg')||!have('ffprobe')||!fs.existsSync(PROCESS)){
  console.log(JSON.stringify({status:'skipped',kind:'audio-asset-qa',reason:!fs.existsSync(PROCESS)?'process-audio.mjs not found at '+PROCESS+' (set PROCESS_AUDIO)':'ffmpeg/ffprobe not on PATH'}));
  process.exit(0);
}

const manifest=JSON.parse(fs.readFileSync(path.join(root,'audio/sound_manifest.json'),'utf8'));
const sounds=Array.isArray(manifest)?manifest:manifest.sounds;
const readJson=f=>{try{return JSON.parse(fs.readFileSync(f,'utf8'));}catch{return null;}};
const rel=f=>path.relative(root,f).split(path.sep).join('/');

/** kind/loop for a file: its process-audio report first, then the manifest entry, then the folder. */
function classify(file,entry){
  const report=readJson(path.join(root,file.replace(/\.(ogg|m4a)$/,'.report.json')));
  const id=entry?.id||path.basename(file).replace(/\.(ogg|m4a)$/,'');
  let kind=report?.kind;
  if(!KINDS.has(kind)){
    const bus=entry?.bus||file.split('/')[1];
    kind=bus==='music'?(/^mus_sting_/.test(id)||entry&&!entry.loop?'stinger':'music'):bus==='ambience'?(entry&&!entry.loop?'sfx':'ambience'):bus==='ui'?'ui':'sfx';
  }
  const loop=typeof report?.loop==='boolean'?report.loop:Boolean(entry?.loop);
  return {id,kind,loop,report};
}

const jobsList=[],seen=new Set();
for(const entry of sounds){
  if(!['new','existing'].includes(entry.status))continue;
  for(const f of entry.files||[]){
    const file=String(f).replace(/^\.?\//,'');
    if(seen.has(file))continue;seen.add(file);
    jobsList.push({file,entry,...classify(file,entry)});
  }
}
for(const dir of ['music','ambience','sfx','ui','voice']){
  const full=path.join(root,'audio',dir);if(!fs.existsSync(full))continue;
  for(const f of fs.readdirSync(full).filter(f=>/\.(ogg|m4a)$/.test(f)).sort()){
    const file=`audio/${dir}/${f}`;if(seen.has(file))continue;seen.add(file);
    jobsList.push({file,entry:null,orphan:true,...classify(file,null)});
  }
}
const todo=jobsList.filter(j=>!only||j.file.includes(only));

function run(job){
  return new Promise(resolve=>{
    if(!fs.existsSync(path.join(root,job.file)))return resolve({...job,missing:true});
    // A loop .m4a from tools/encode-loop-m4a.mjs runs past its loop end on purpose: check 0..loopSamples.
    const ml=job.loop&&job.file.endsWith('.m4a')&&job.report?.m4aLoop;let target=job.file,tmp=null;
    if(ml?.loopSamples>0){
      tmp=fs.mkdtempSync(path.join(os.tmpdir(),'asset-qa-'));target=path.join(tmp,path.basename(job.file).replace(/\.m4a$/,'.loop.wav'));
      try{execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',path.join(root,job.file),'-af',`aresample=${ml.sampleRate},atrim=start_sample=${ml.prerollSamples||0}:end_sample=${(ml.prerollSamples||0)+ml.loopSamples}`,'-c:a','pcm_s16le',target]);}
      catch(e){fs.rmSync(tmp,{recursive:true,force:true});return resolve({...job,exit:1,check:null,stderr:String(e.stderr||e).slice(-400)});}
    }
    const argv=[PROCESS,'--check',target,'--kind',job.kind,...(job.loop?['--loop']:[])];
    const child=spawn(process.execPath,argv,{cwd:root});let stdout='',stderr='';
    child.stdout.on('data',d=>stdout+=d);child.stderr.on('data',d=>stderr+=d);
    child.on('close',code=>{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});let r=null;try{r=JSON.parse(stdout);}catch{}resolve({...job,loopRegion:Boolean(tmp),exit:code,check:r,stderr:stderr.trim().slice(-400)});});
  });
}
const results=[];
for(let i=0;i<todo.length;i+=jobs){
  results.push(...await Promise.all(todo.slice(i,i+jobs).map(run)));
  process.stderr.write(`\raudio-asset-qa: ${Math.min(i+jobs,todo.length)}/${todo.length}`);
}
process.stderr.write('\n');

const probe=file=>{try{return Number(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',path.join(root,file)]).toString().trim());}catch{return null;}};
const files=[],failures=[],warnings=[];
const byFile=new Map(results.map(r=>[r.file,r]));
for(const r of results){
  const problems=[...(r.check?.problems||[])],notes=[];
  if(r.missing)problems.push('file missing');
  else if(!r.check)problems.push('process-audio --check gave no result (exit '+r.exit+'): '+r.stderr);
  const lead=r.check?.leadingSilence;
  if(!r.loop&&['sfx','ui','stinger'].includes(r.kind)&&lead!=null&&lead>0.005&&!problems.some(p=>/leading silence/.test(p)))problems.push(`leading silence ${lead}s (over 5 ms)`);
  // A sound the director schedules by its manifest hitAt (risers, stingers) lands by hitAt, not by its onset.
  if(Number.isFinite(r.entry?.hitAt)&&problems.some(p=>/leading silence/.test(p))){
    for(let i=problems.length-1;i>=0;i--)if(/leading silence/.test(problems[i]))notes.push(problems.splice(i,1)[0]+'; scheduled by hitAt '+r.entry.hitAt+' s, so the onset does not need to be on the frame');
  }
  const tempo=r.report?.tempo;
  if(r.loop&&tempo?.bpm&&r.check?.duration){
    const bar=(tempo.beats_per_bar||4)*60/tempo.bpm,bars=Math.round(tempo.bars),expect=bars*bar,off=r.check.duration-expect;
    // .m4a carries AAC priming/padding (§6.1 lead); hold it to the 60 ms lead window instead.
    const limit=r.file.endsWith('.m4a')?0.06:0.02;
    const msg=`loop length ${r.check.duration.toFixed(3)}s is ${(off*1000).toFixed(1)} ms off ${bars} bars at ${tempo.bpm} bpm (${expect.toFixed(3)}s)`;
    // music-director.js gridOf() follows duration/bars when the real bar is within 2% of the nominal one,
    // so such a loop stays on the beat: report it as a warning rather than a failure.
    if(Math.abs(off)>limit&&Math.abs(off)/bars<bar*.02)notes.push(msg+'; within the director grid tolerance (2% of a bar), which follows the real loop length');
    else if(Math.abs(off)>limit)problems.push(msg);
  }
  if(r.loopRegion)notes.push(`checked the loop region ${r.report.m4aLoop.prerollSamples||0}+${r.report.m4aLoop.loopSamples} samples (tools/encode-loop-m4a.mjs)`);
  if(r.file.endsWith('.ogg')){
    const twin=r.file.replace(/\.ogg$/,'.m4a'),t=byFile.get(twin);
    const a=r.check?.duration??probe(r.file),b=t?.check?.duration??(fs.existsSync(path.join(root,twin))?probe(twin):null);
    if(b==null)problems.push('no .m4a twin');
    else if(a!=null&&Math.abs(a-b)>0.06)problems.push(`.ogg ${a.toFixed(3)}s and .m4a ${b.toFixed(3)}s durations differ by ${(Math.abs(a-b)*1000).toFixed(0)} ms`);
  }
  // Documented seam exceptions: music loops trimmed to bars with a crossfaded seam.
  const seamOnly=problems.length>0&&problems.every(p=>/loop seam level jump/.test(p));
  const documented=r.kind==='music'&&r.loop&&seamOnly&&r.report?.processing;
  const gridNote=notes.some(n=>/director grid tolerance/.test(n));
  const status=!problems.length?(gridNote?'warning':'passed'):documented?'warning':'failed';
  if(documented)notes.push('seam-only: documented processing '+JSON.stringify(r.report.processing));
  if(r.orphan)notes.push('in no manifest entry');
  const row={file:r.file,id:r.id,kind:r.kind,loop:r.loop,status,problems,notes,
    measured:r.check&&{duration:r.check.duration,lufs:r.check.lufs,truePeak:r.check.truePeak,samplePeak:r.check.samplePeak,leadingSilence:r.check.leadingSilence,seamJumpDb:r.check.seamJumpDb}};
  files.push(row);
  if(status==='failed')failures.push(`${r.file}: ${problems.join('; ')}`);
  else if(status==='warning'||r.orphan)warnings.push(`${r.file}: ${[...problems,...notes].join('; ')}`);
}
const summary={status:failures.length?'failed':'passed',kind:'audio-asset-qa',checked:files.length,
  passed:files.filter(f=>f.status==='passed').length,warnings:files.filter(f=>f.status==='warning').length,failed:failures.length,
  tool:'process-audio.mjs --check',note:'Automated measurement only; listening review is separate.'};
const report={...summary,failures,warningList:warnings,files};
if(!args.includes('--no-write')&&!only){fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(report,null,1)+'\n');}
console.log(JSON.stringify({...summary,failures:failures.slice(0,40),warningList:warnings.slice(0,40),written:!args.includes('--no-write')&&!only?rel(out):null},null,1));
if(failures.length)process.exitCode=1;
