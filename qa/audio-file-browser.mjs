#!/usr/bin/env node
// Real file:// audio playtest (docs/audio/SOUND_ARCHITECTURE.md §2.3, §8 "file:// test").
//   node qa/audio-file-browser.mjs [repo]
// Opens legacy.html and index.html straight from disk in Chrome launched WITHOUT
// --allow-file-access-from-files (qa/browser-cdp.mjs allowFileAccess:false), as a player's
// browser runs them, with ?audioDebug=1. For each page:
//   1. proves the page really is restricted (an XHR of a sibling file, PLAY.txt, fails; the
//      console error that blocked XHR logs is not counted);
//   2. sends a real mouse click (CDP input, a user gesture) on empty page space and checks
//      ArcadeSound.state==='running' and that the director plays menu music (a decoded mus_ buffer);
//   3. clicks Start (a real click again), waits for the level, and checks that an encounter
//      music buffer decodes and plays (debug log 'play' of a mus_ id other than the menu);
//   4. checks the packs requested: one format only, no raw .ogg/.m4a, nothing before page load;
//   5. fails on any console error or uncaught exception.
// Browser checks are separate from qa/run-all.mjs. Nobody listens here: a human playtest is still
// needed for the mix, the music changes and Safari's m4a path.
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {openBrowser,wait} from './browser-cdp.mjs';

const root=path.resolve(process.argv.slice(2).find(a=>!a.startsWith('--'))||path.join(path.dirname(fileURLToPath(import.meta.url)),'..'));
const build=(()=>{try{return execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();}catch{return null;}})();
const MENU=/^mus_menu/;

async function until(b,expression,timeout,step=100){
  for(const end=Date.now()+timeout;Date.now()<end;await wait(step)){const v=await b.evaluate(expression).catch(()=>null);if(v)return v;}
  return null;
}
async function click(b,x,y){
  for(const type of ['mouseMoved','mousePressed','mouseReleased'])
    await b.send('Input.dispatchMouseEvent',{type,x,y,button:type==='mouseMoved'?'none':'left',clickCount:type==='mouseMoved'?0:1});
}
async function clickElement(b,id){
  const r=await b.evaluate(`(()=>{const e=document.getElementById(${JSON.stringify(id)});if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height,disabled:!!e.disabled};})()`);
  if(!r||!r.w||!r.h)throw Error('#'+id+' is not visible');
  if(r.disabled)throw Error('#'+id+' is disabled');
  await click(b,r.x,r.y);return r;
}
const plays=`(globalThis.ArcadeSound?.debug?.log||[]).filter(e=>e&&e.kind==='play').map(e=>String(e.name))`;

async function run(page,{query,startReady,started,setup,openSetup,allowFileAccess=false}){
  const url=pathToFileURL(path.join(root,page)).href+query;
  const init=[`try{localStorage.setItem('sproto-arcade-coach-v1','1');}catch{}`];
  const b=await openBrowser('about:blank',{initScripts:init,allowFileAccess});
  const requests=[],steps={};let loadAt=null;
  try{
    await b.send('Network.enable');
    await b.send('Page.navigate',{url});
    const t0=Date.now();
    if(!await until(b,`document.readyState==='complete'`,60000))throw Error(page+' did not finish loading');
    loadAt=Date.now();
    steps.restricted=await b.evaluate(`new Promise(r=>{try{const x=new XMLHttpRequest();x.open('GET','PLAY.txt');x.onload=()=>r(false);x.onerror=()=>r(true);x.send();}catch(e){r(true);}})`);
    steps.engine=await until(b,`!!globalThis.ArcadeSound&&!!globalThis.ArcadeSoundIndex`,20000);
    steps.stateBeforeGesture=await b.evaluate(`globalThis.ArcadeSound?.state??null`);
    steps.debug=await b.evaluate(`!!globalThis.ArcadeSound?.debug?.enabled`);
    if(!await until(b,startReady,120000))throw Error(page+': Start never became ready');
    // 2. A real gesture on empty page space (top-left margin), not on a control.
    await click(b,4,4);
    steps.runningAfterGesture=await until(b,`globalThis.ArcadeSound?.state==='running'`,5000);
    steps.menuMusic=await until(b,`${plays}.find(n=>/^mus_menu/.test(n))||null`,30000);
    // 3. Start a level with a real click on Start (Machine Trials opens on the Pixel Bar home
    //    menu, so a real click on its Machine Trials entry comes first).
    if(openSetup){
      const entry=await b.evaluate(`(()=>{const e=[...document.querySelectorAll('button')].find(b=>b.getBoundingClientRect().width>0&&/^\\s*${openSetup}/.test(b.textContent));if(!e)return null;const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      if(entry){await click(b,entry.x,entry.y);await until(b,`document.getElementById('start').getBoundingClientRect().width>0`,10000);}
    }
    if(setup)await b.evaluate(setup);
    await clickElement(b,'start');
    steps.levelStarted=await until(b,started,120000);
    steps.encounterMusic=await until(b,`${plays}.find(n=>/^mus_/.test(n)&&!/^mus_menu/.test(n)&&!/^mus_sting/.test(n))||null`,45000);
    await wait(1500);
    steps.stateAfter=await b.evaluate(`globalThis.ArcadeSound?.state??null`);
    steps.director=await b.evaluate(`(()=>{const d=globalThis.ArcadeSound?.director;return d?{state:d.state??null,legacy:d.legacy?{playing:d.legacy.playing??null,form:d.legacy.form??null,ducked:d.legacy.ducked??null}:null}:null;})()`);
    steps.packs=await b.evaluate(`(()=>{const p=globalThis.ArcadeSound?.packs;return p?{format:p.format??null}:null;})()`);
    steps.plays=[...new Set(await b.evaluate(plays))].slice(0,40);
    steps.directorLog=await b.evaluate(`(globalThis.ArcadeSound?.debug?.log||[]).filter(e=>e&&(e.kind==='state'||e.kind==='event'&&/^(director|run|menu|screen)/.test(e.name))).map(e=>e.t+' '+e.kind+' '+e.name).slice(-30)`);
    steps.misses=await b.evaluate(`[...new Set((globalThis.ArcadeSound?.debug?.log||[]).filter(e=>e&&e.kind==='miss').map(e=>String(e.name)))].slice(0,40)`);
    for(const e of b.events)if(e.method==='Network.requestWillBeSent'){
      const u=e.params.request.url;if(!/^file:/.test(u))continue;
      const p=decodeURIComponent(new URL(u).pathname);
      if(/\/audio\//.test(p))requests.push({file:p.slice(p.indexOf('/audio/')+1)});
    }
    const exceptions=b.events.filter(e=>e.method==='Runtime.exceptionThrown').map(e=>e.params.exceptionDetails.exception?.description||e.params.exceptionDetails.text);
    const probeNoise=t=>/PLAY\.txt/.test(t);
    const errors=[...b.events.filter(e=>e.method==='Log.entryAdded'&&e.params.entry.level==='error').map(e=>e.params.entry.text+(e.params.entry.url?' ('+e.params.entry.url+')':'')),
      ...b.events.filter(e=>e.method==='Runtime.consoleAPICalled'&&e.params.type==='error').map(e=>e.params.args.map(a=>a.value??a.description).join(' '))].filter(t=>!probeNoise(t));
    const packFiles=requests.map(r=>r.file).filter(f=>/^audio\/packs\/.+\.(ogg|m4a)\.js$/.test(f));
    const formats=[...new Set(packFiles.map(f=>f.match(/\.(ogg|m4a)\.js$/)[1]))];
    const raw=requests.map(r=>r.file).filter(f=>/\.(ogg|m4a|mp3|wav)$/.test(f));
    const early=await b.evaluate(`(()=>{const n=performance.getEntriesByType('navigation')[0];if(!n)return [];return performance.getEntriesByType('resource').filter(e=>/\\/audio\\/packs\\/.+\\.(ogg|m4a)\\.js/.test(e.name)&&e.startTime<n.loadEventEnd).map(e=>e.name.slice(e.name.indexOf('/audio/')+1).split('?')[0]);})()`);
    const checks={
      restricted:steps.restricted===true||allowFileAccess,
      engineLoaded:!!steps.engine,
      noContextBeforeGesture:steps.stateBeforeGesture==='none'||steps.stateBeforeGesture==null,
      runningAfterGesture:!!steps.runningAfterGesture,
      menuMusicPlayed:!!steps.menuMusic,
      levelStarted:!!steps.levelStarted,
      encounterMusicPlayed:!!steps.encounterMusic,
      stillRunning:steps.stateAfter==='running',
      oneFormat:formats.length===1,
      noRawAudio:!raw.length,
      noPackBeforeLoad:!early.length,
      noConsoleErrors:!errors.length&&!exceptions.length,
    };
    return {page,url:url.replace(pathToFileURL(root).href,'<repo>'),status:Object.values(checks).every(Boolean)?'passed':'failed',checks,
      steps,packsRequested:[...new Set(packFiles)],formats,rawAudioRequested:raw,requestedBeforeLoad:early,exceptions,errors:errors.slice(0,20),msToLoad:loadAt-t0};
  }finally{await b.close();}
}

const pages=[
  {page:'legacy.html',query:'?level=1&audioDebug=1',startReady:`!!document.getElementById('start')&&!document.getElementById('start').disabled`,started:`typeof mode!=='undefined'&&mode==='play'`},
  {page:'index.html',query:'?audioDebug=1',startReady:`!!globalThis.ArcadeApp&&!!document.getElementById('start')&&!document.getElementById('start').disabled`,setup:`globalThis.__qaPrevWorld=ArcadeApp.world`,openSetup:'Machine Trials',started:`!!ArcadeApp.world&&ArcadeApp.world!==globalThis.__qaPrevWorld&&ArcadeApp.world.state==='playing'`},
];
// --with-file-access is a diagnostic only: it relaunches with the flag CI uses, to tell a file://
// restriction failure from any other one. It never counts as the real file:// pass.
const diagnostic=process.argv.includes('--with-file-access');
const rows=[];
for(const p of pages){
  try{rows.push(await run(p.page,{...p,allowFileAccess:diagnostic}));}
  catch(e){rows.push({page:p.page,status:'failed',error:String(e&&e.stack||e)});}
}
const status=rows.every(r=>r.status==='passed')?'passed':'failed';
console.log(JSON.stringify({build,kind:diagnostic?'audio-file-browser (diagnostic, WITH --allow-file-access-from-files; not a file:// pass)':'audio-file-browser',status,chrome:diagnostic?'headless, --allow-file-access-from-files':'headless, no --allow-file-access-from-files',rows,
  limitations:['Automated: checks that audio starts, decodes and plays on file://; nobody listened.','Headless Chrome takes the Ogg Opus path; Safari (m4a) and a gamepad-only start need a human playtest.']},null,1));
if(status!=='passed')process.exitCode=1;
