#!/usr/bin/env node
// Re-encodes the .m4a twin of every looping sound so its loop seam is clean.
//
// AAC codes audio in overlapping 1024-sample frames. At either end of a file the encoder sees silence
// past the edge, so the first and last frames are smeared and a gapless loop of the whole file clicks
// (the .ogg does not). The fix is the usual one for looped AAC: wrap the loop in its own audio (its last
// PAD samples before, its first PAD samples after), so both loop points sit inside the stream, and loop
// on explicit points.
//
// For each loop this tool:
//   - decodes the processed .ogg (the reference: its decoded length is the loop length N),
//   - prepends its last PAD samples and appends its first PAD samples, encodes AAC at the
//     process-audio bitrate for the kind,
//   - records report.m4aLoop = {sampleRate, loopSamples:N, prerollSamples:PAD, padSamples:PAD}.
// tools/build-audio-packs.mjs turns that into loopStart/loopEnd 0..N for the .ogg and
// loopByFormat.m4a PAD..PAD+N for the .m4a (sound-engine.js picks by the buffer's format), and
// tools/audio-asset-qa.mjs checks the .m4a seam on that region.
//
//   node tools/encode-loop-m4a.mjs [--pad 9600] [--check] [ids...]   (no ids: every loop report)
// --check only verifies that each loop's .m4a has a matching record. Needs ffmpeg.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const flag=k=>{const i=args.indexOf(k);if(i<0)return null;const v=args[i+1];args.splice(i,2);return v;};
const PAD=Number(flag('--pad')??9600);
const checkOnly=args.includes('--check');
const ids=args.filter(a=>!a.startsWith('--'));
const AAC={music:'128k',ambience:'96k',stinger:'128k',sfx:'96k',ui:'96k'};
const SR=48000;

const ff=a=>execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...a],{maxBuffer:1<<30});
const samples=file=>ff(['-i',file,'-f','s16le','-ac','1','-ar',String(SR),'-']).length/2;

function loopReports(){
  const out=[];
  for(const dir of ['music','ambience','sfx','ui']){
    const d=path.join(root,'audio',dir);if(!fs.existsSync(d))continue;
    for(const f of fs.readdirSync(d).filter(f=>f.endsWith('.report.json')).sort()){
      const file=path.join(d,f),report=JSON.parse(fs.readFileSync(file,'utf8'));
      const id=f.replace(/\.report\.json$/,'');
      if(report.loop!==true||(ids.length&&!ids.includes(id)))continue;
      out.push({id,dir:d,file,report});
    }
  }
  return out;
}

const list=loopReports();
if(ids.length&&list.length!==ids.length){
  const found=new Set(list.map(l=>l.id));
  console.error('not a looping sound with a report: '+ids.filter(i=>!found.has(i)).join(', '));process.exit(1);
}
const problems=[];
for(const {id,dir,file,report} of list){
  const ogg=path.join(dir,id+'.ogg'),m4a=path.join(dir,id+'.m4a');
  if(!fs.existsSync(ogg)||!fs.existsSync(m4a)){problems.push(`${id}: needs both .ogg and .m4a`);continue;}
  const N=samples(ogg);
  if(checkOnly){
    const r=report.m4aLoop;
    if(!r||r.loopSamples!==N||r.sampleRate!==SR)problems.push(`${id}: m4aLoop record ${r?`says ${r.loopSamples} samples, the .ogg decodes to ${N}`:'missing'}`);
    else if(samples(m4a)<N+(r.prerollSamples||0))problems.push(`${id}: .m4a decodes shorter than pre-roll plus loop`);
    continue;
  }
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'loop-m4a-'));
  try{
    const pad=Math.min(PAD,N),wav=path.join(tmp,'pad.wav'),out=path.join(tmp,'out.m4a');
    ff(['-i',ogg,'-filter_complex',`[0:a]aresample=${SR},asplit=3[a][b][c];[b]atrim=end_sample=${pad}[h];[c]atrim=start_sample=${N-pad},asetpts=PTS-STARTPTS[t];[t][a][h]concat=n=3:v=0:a=1`,'-c:a','pcm_s16le',wav]);
    ff(['-i',wav,'-c:a','aac','-b:a',AAC[report.kind]||'128k','-movflags','+faststart',out]);
    if(samples(out)<N+pad)throw Error(`${id}: encoded .m4a is shorter than pre-roll plus loop`);
    fs.copyFileSync(out,m4a);
  }finally{fs.rmSync(tmp,{recursive:true,force:true});}
  const pad=Math.min(PAD,N);
  report.m4aLoop={sampleRate:SR,loopSamples:N,prerollSamples:pad,padSamples:pad,
    note:'.m4a encoded from the .ogg wrapped in its own last/first padSamples, so the AAC seam is clean; the .m4a loops prerollSamples..prerollSamples+loopSamples, the .ogg 0..loopSamples'};
  const m=(report.files||[]).find(f=>f.file?.endsWith('.m4a'));if(m)m.bytes=fs.statSync(m4a).size;
  fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
  console.log(`${id}: ${N} samples, padded ${report.m4aLoop.padSamples}, ${fs.statSync(m4a).size} bytes`);
}
if(problems.length){console.error(problems.join('\n'));process.exit(1);}
if(checkOnly)console.log(`encode-loop-m4a --check: ${list.length} loops ok`);
