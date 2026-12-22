// Dependency-free local Chrome CDP helper, Node 22+. Chrome uses private scratch.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
export const wait=ms=>new Promise(r=>setTimeout(r,ms));
// Machine Trials Start loads the encounter's boss art first, so the new world appears later than the
// click. Callers set globalThis.__qaPrevWorld=ArcadeApp.world before clicking Start (or Next).
export async function waitForStart(b,timeout=60000){
 for(const end=Date.now()+timeout;Date.now()<end;await wait(50))if(await b.evaluate('!!globalThis.ArcadeApp?.world&&ArcadeApp.world!==globalThis.__qaPrevWorld&&!ArcadeApp.paused'))return;
 throw Error('the encounter did not start within '+timeout+' ms');
}
// A page opened from disk runs as it does in a player's browser: without --allow-file-access-from-files.
// allowFileAccess:true adds the flag, for a harness that must read local files itself; it hides file://
// failures, so never use it to check the game.
export async function openBrowser(url,{initScripts=[],allowFileAccess=false}={}){
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'arcade-qa-cdp-'));
 const chrome=process.env.CHROME_BIN||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
 // Chrome still writes to its profile while it shuts down: remove it only after the process is gone.
 // On Linux its helper processes can outlive it for a while, so keep trying for up to 12 s. A folder
 // left in the temp directory says nothing about the game, so it is a warning, never a failed check.
 const removeProfile=()=>{try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:15,retryDelay:100});}catch(e){console.warn('could not remove the Chrome profile '+profile+': '+e.code);}};
 const stop=async()=>{if(child.exitCode===null&&child.signalCode===null){const gone=new Promise(r=>child.once('exit',r));child.kill('SIGTERM');if(!await Promise.race([gone.then(()=>true),wait(5000)])){child.kill('SIGKILL');await gone;}}removeProfile();};
 const child=spawn(chrome,['--headless=new','--no-first-run','--no-default-browser-check','--disable-gpu',...(allowFileAccess?['--allow-file-access-from-files']:[]),'--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
 let socket,seq=0;const pending=new Map(),events=[];
 try{
  const file=path.join(profile,'DevToolsActivePort');
  // Chrome creates the file before it writes the port, so wait for the port itself.
  const readPort=()=>fs.existsSync(file)?fs.readFileSync(file,'utf8').split('\n')[0].trim():'';
  for(let i=0;i<100&&!readPort();i++)await wait(100);
  const port=readPort();
  if(!port)throw Error('Chrome did not open a debugging port');
  const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket=new WebSocket(tabs.find(x=>x.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  socket.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}}else events.push(m);});
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
  const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  await send('Runtime.enable');await send('Log.enable');await send('Page.enable');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1150,deviceScaleFactor:1,mobile:false});for(const source of initScripts)await send('Page.addScriptToEvaluateOnNewDocument',{source});await send('Page.navigate',{url});
  return {send,evaluate,events,async close(){socket.close();await stop();}};
 }catch(e){socket?.close();await stop();throw e;}
}
