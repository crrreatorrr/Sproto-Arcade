#!/usr/bin/env node
// Audio settings on both cabinets (Pixel Bar Settings → Audio on legacy.html and index.html), in
// headless Chromium over a local HTTP server (docs/audio/SOUND_ARCHITECTURE.md §4.4, §9.2):
//  - master, Music and Effects buttons change the engine bus gains live (master, music.user,
//    sfx.user and amb.user), mute takes the master to 0 and back, and each change is announced;
//  - the master key sproto-arcade-audio-v1 holds exactly {volume,muted}; the sliders live in
//    sproto-arcade-audio-mix-v1 {music,sfx} as raw 0..1 values;
//  - the values survive a reload, and both modes read the same settings (same tab, and live
//    across two open tabs through the storage event);
//  - a missing, corrupt or unreadable stored value falls back to the defaults without an error,
//    and the next change writes a clean value;
//  - a controller player sees a quiet 'sound starts after a key press' hint while the context is
//    locked, hidden once it runs;
//  - the rows are labelled groups, reachable by keyboard and by the gamepad's menu navigation
//    (ArcadeBarMenu.panel().items()).
// The engine maps every slider through v² (AUDIO_SPEC §9): a gain must match v*v exactly.
// Not part of qa/run-all.mjs (browser checks are separate). Listening is a human playtest.
//   NODE_PATH=<dir with playwright> node qa/audio-settings-browser.mjs [root]
import assert from 'node:assert/strict';
import {createReadStream,existsSync,statSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=path.resolve(process.argv[2]||path.join(path.dirname(fileURLToPath(import.meta.url)),'..'));
const MASTER='sproto-arcade-audio-v1',MIX='sproto-arcade-audio-mix-v1';
const types={'.css':'text/css','.html':'text/html','.js':'text/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2','.ttf':'font/ttf'};
const server=createServer((req,res)=>{
  const file=path.join(root,decodeURIComponent(new URL(req.url,'http://x').pathname));
  if(!file.startsWith(root)||!existsSync(file)||statSync(file).isDirectory()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'});createReadStream(file).pipe(res);
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+server.address().port+'/';
const PAGES={story:'legacy.html?menu=home',trials:'index.html'};
const browser=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});
const checks=[],errors=[];
async function check(name,fn){try{const detail=await fn();checks.push({name,status:'passed',detail});}catch(e){checks.push({name,status:'failed',error:String(e&&e.message||e).slice(0,600)});}}
const near=(a,b,eps=.02)=>Math.abs(a-b)<=eps;
const curve=(gain,v)=>near(gain,v*v); // the engine's slider curve: v²
async function newPage(context,mode){
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(mode+': '+e.message));
  page.on('console',m=>{if(m.type()==='error'&&!/favicon|404|Failed to load resource/.test(m.text()))errors.push(mode+' console: '+m.text());});
  await page.goto(origin+PAGES[mode]);
  await page.waitForSelector('[data-bar-view="home"]');
  return page;
}
const action=(page,key)=>page.locator('.pixel-bar [data-action="'+key+'"]');
async function openSettings(page){
  if(!await page.locator('[data-bar-view="settings"]').count())await action(page,'settings').click();
  await page.waitForSelector('[data-bar-view="settings"] #pb-level');
  // The click is the gesture that makes the engine's context.
  await page.waitForFunction(()=>window.ArcadeSound?.state==='running',null,{timeout:5000});
}
const state=page=>page.evaluate(([MASTER,MIX])=>{
  const S=window.ArcadeSound,g=name=>{const n=S.bus(name);return n?n.gain.value:null;};
  return {volume:ArcadeAudio.volume,muted:ArcadeAudio.muted,music:S.mix.music,sfx:S.mix.sfx,
    gains:{master:g('master'),music:g('music.user'),sfx:g('sfx.user'),amb:g('amb.user')},
    stored:{master:localStorage.getItem(MASTER),mix:localStorage.getItem(MIX)},
    readout:{level:document.getElementById('pb-level')?.value,music:document.getElementById('pb-music')?.value,sfx:document.getElementById('pb-sfx')?.value,mute:document.getElementById('pb-mute')?.textContent},
    announce:document.getElementById('pb-announce')?.textContent};
},[MASTER,MIX]);
const settle=page=>page.waitForTimeout(250); // parameter ramps are 30–60 ms

for(const mode of ['story','trials']){
  const context=await browser.newContext({viewport:{width:1280,height:720}});
  const page=await newPage(context,mode);
  await check(mode+': Audio tab rows are labelled groups, reachable by keyboard and the gamepad menu',async()=>{
    await openSettings(page);
    const r=await page.evaluate(()=>{
      const groups=[...document.querySelectorAll('.pixel-bar [role="group"]')].map(g=>document.getElementById(g.getAttribute('aria-labelledby'))?.textContent);
      const buttons=['quieter','louder','music-down','music-up','sfx-down','sfx-up','mute'].map(a=>document.querySelector('.pixel-bar [data-action="'+a+'"]'));
      const items=window.ArcadeBarMenu?.panel()?.items()||[];
      return {groups,labels:buttons.map(b=>b?.getAttribute('aria-label')||b?.textContent),
        padReach:buttons.every(b=>items.includes(b)),tabbable:buttons.every(b=>b&&b.tabIndex>=0&&!b.disabled),
        live:document.getElementById('pb-announce')?.getAttribute('aria-live'),
        meters:[...document.querySelectorAll('.pixel-bar meter')].map(m=>m.getAttribute('aria-label'))};
    });
    assert.deepEqual(r.groups,['Master volume','Music','Effects']);
    assert.ok(r.labels.every(Boolean),'every button has a name');
    assert.ok(r.padReach,'the gamepad menu reaches every audio button');
    assert.ok(r.tabbable,'every audio button is focusable');
    assert.equal(r.live,'polite');
    assert.equal(r.meters.length,3);
    return r;
  });
  await check(mode+': defaults, then Music / Effects / master change the engine buses live and are announced',async()=>{
    const d=await state(page);
    assert.deepEqual([d.volume,d.muted,d.music,d.sfx],[.8,false,1,1],'defaults');
    for(let i=0;i<4;i++)await action(page,'music-down').click();
    for(let i=0;i<2;i++)await action(page,'sfx-down').click();
    await action(page,'quieter').click();
    await settle(page);
    const s=await state(page);
    assert.ok(near(s.music,.8)&&near(s.sfx,.9)&&near(s.volume,.75),JSON.stringify(s));
    assert.ok(curve(s.gains.music,.8),'music.user gain '+s.gains.music);
    assert.ok(curve(s.gains.sfx,.9)&&curve(s.gains.amb,.9),'sfx.user/amb.user gain '+s.gains.sfx+'/'+s.gains.amb);
    assert.ok(curve(s.gains.master,.75),'master gain '+s.gains.master);
    assert.deepEqual([s.readout.level,s.readout.music,s.readout.sfx],['75%','80%','90%']);
    await page.waitForFunction(()=>/Master volume 75%/.test(document.getElementById('pb-announce')?.textContent||''));
    assert.deepEqual(JSON.parse(s.stored.mix),{music:.8,sfx:.9},'raw slider values stored');
    return s;
  });
  await check(mode+': mute takes the master to 0 and back; the master key stays exactly {volume,muted}',async()=>{
    await action(page,'mute').click();await settle(page);
    const m=await state(page);
    assert.equal(m.muted,true);assert.ok(near(m.gains.master,0,.005),'muted master '+m.gains.master);
    assert.equal(m.readout.mute,'Unmute audio');
    assert.deepEqual(JSON.parse(m.stored.master),{volume:.75,muted:true});
    assert.deepEqual(Object.keys(JSON.parse(m.stored.master)),['volume','muted']);
    await page.waitForFunction(()=>/Audio muted/.test(document.getElementById('pb-announce')?.textContent||''));
    await action(page,'mute').click();await settle(page);
    const u=await state(page);
    assert.equal(u.muted,false);assert.ok(curve(u.gains.master,.75),'unmuted master '+u.gains.master);
    assert.ok(curve(u.gains.music,.8),'mute leaves the Music slider alone');
    return {muted:m.gains.master,unmuted:u.gains.master};
  });
  await check(mode+': keyboard: Enter on a focused + button raises the Music level',async()=>{
    await action(page,'music-up').focus();
    await page.keyboard.press('Enter');
    await settle(page);
    const s=await state(page);
    assert.ok(near(s.music,.85),'music '+s.music);
    assert.equal(await page.evaluate(()=>document.activeElement?.dataset.action),'music-up','focus stays on the button');
    return s.music;
  });
  await check(mode+': values persist across a reload and apply to the new context',async()=>{
    await page.reload();await page.waitForSelector('[data-bar-view="home"]');
    const before=await page.evaluate(()=>({volume:ArcadeAudio.volume,muted:ArcadeAudio.muted,music:ArcadeSound.mix.music,sfx:ArcadeSound.mix.sfx}));
    assert.deepEqual(before,{volume:.75,muted:false,music:.85,sfx:.9});
    await openSettings(page);await settle(page);
    const s=await state(page);
    assert.deepEqual([s.readout.level,s.readout.music,s.readout.sfx],['75%','85%','90%']);
    assert.ok(curve(s.gains.master,.75)&&curve(s.gains.music,.85)&&curve(s.gains.sfx,.9),JSON.stringify(s.gains));
    return s.gains;
  });
  await check(mode+': the other mode reads the same settings, and a change in one tab applies live in the other',async()=>{
    const other=mode==='story'?'trials':'story';
    const second=await newPage(context,other);
    const same=await second.evaluate(()=>({volume:ArcadeAudio.volume,muted:ArcadeAudio.muted,music:ArcadeSound.mix.music,sfx:ArcadeSound.mix.sfx}));
    assert.deepEqual(same,{volume:.75,muted:false,music:.85,sfx:.9},'same settings in '+other);
    await openSettings(second);
    // Change in the first tab: the second follows through the storage event.
    await action(page,'louder').click();await action(page,'sfx-down').click();
    await second.waitForFunction(()=>Math.abs(ArcadeAudio.volume-.8)<1e-9&&Math.abs(ArcadeSound.mix.sfx-.85)<1e-9,null,{timeout:3000});
    await settle(second);
    const s=await state(second);
    assert.ok(curve(s.gains.master,.8)&&curve(s.gains.sfx,.85),'live gains in the other tab '+JSON.stringify(s.gains));
    assert.deepEqual([s.readout.level,s.readout.sfx],['80%','85%'],'its readout follows');
    await second.close();
    return {other,gains:s.gains};
  });
  await context.close();
}

// Missing, corrupt and unreadable stored values.
const CORRUPT=[
  ['missing',null,null],
  ['not JSON','{volume:.5',  'music=0.2'],
  ['wrong shapes','[0.5,true]','{"music":"0.2","sfx":null}'],
  ['out of range','{"volume":7,"muted":"yes"}','{"music":-3,"sfx":42}']
];
for(const [label,master,mix] of CORRUPT){
  await check('corrupt storage ('+label+'): defaults without an error, and the next change writes a clean value',async()=>{
    const context=await browser.newContext({viewport:{width:1280,height:720}});
    await context.addInitScript(([MASTER,MIX,master,mix])=>{
      if(sessionStorage.getItem('qa-seeded'))return;sessionStorage.setItem('qa-seeded','1');
      if(master!==null)localStorage.setItem(MASTER,master);else localStorage.removeItem(MASTER);
      if(mix!==null)localStorage.setItem(MIX,mix);else localStorage.removeItem(MIX);
    },[MASTER,MIX,master,mix]);
    const before=errors.length,out={};
    for(const mode of ['story','trials']){
      const page=await newPage(context,mode);
      const v=await page.evaluate(()=>({volume:ArcadeAudio.volume,muted:ArcadeAudio.muted,music:ArcadeSound.mix.music,sfx:ArcadeSound.mix.sfx}));
      const expected=label==='out of range'?{volume:1,muted:false,music:0,sfx:1}:{volume:.8,muted:false,music:1,sfx:1};
      assert.deepEqual(v,expected,mode+' read '+JSON.stringify(v));
      out[mode]=v;
      await page.close();
    }
    const page=await newPage(context,'trials');
    await openSettings(page);
    await action(page,'quieter').click();await action(page,'music-up').click();
    const stored=await page.evaluate(([MASTER,MIX])=>[JSON.parse(localStorage.getItem(MASTER)),JSON.parse(localStorage.getItem(MIX))],[MASTER,MIX]);
    assert.deepEqual(Object.keys(stored[0]),['volume','muted']);
    assert.equal(typeof stored[0].volume,'number');assert.equal(stored[0].muted,false);
    assert.ok(Number.isFinite(stored[1].music)&&Number.isFinite(stored[1].sfx),'clean mix '+JSON.stringify(stored[1]));
    await context.close();
    assert.equal(errors.length,before,'no page errors: '+errors.slice(before).join(' | '));
    return out;
  });
}
await check('unreadable storage (getItem and setItem throw): both pages run on the defaults',async()=>{
  const context=await browser.newContext({viewport:{width:1280,height:720}});
  await context.addInitScript(()=>{const no=()=>{throw new DOMException('denied','SecurityError');};Storage.prototype.getItem=no;Storage.prototype.setItem=no;});
  const before=errors.length,out={};
  for(const mode of ['story','trials']){
    const page=await newPage(context,mode);
    await openSettings(page);
    await action(page,'music-down').click();await action(page,'quieter').click();await settle(page);
    const s=await state(page).catch(()=>null)??await page.evaluate(()=>({volume:ArcadeAudio.volume,music:ArcadeSound.mix.music}));
    out[mode]={volume:s.volume,music:s.music};
    assert.ok(near(s.volume,.75)&&near(s.music,.95),'changes still apply for the visit: '+JSON.stringify(out[mode]));
    await page.close();
  }
  await context.close();
  // A page that cannot read storage may log its own refusals; audio code must not throw.
  const audioErrors=errors.slice(before).filter(e=>/audio|ArcadeSound|ArcadeAudio|pixel-bar|mix/i.test(e));
  assert.deepEqual(audioErrors,[]);
  return out;
});

await check('controller players: a quiet hint while audio is locked, hidden once the context runs (both pages)',async()=>{
  const out={};
  for(const mode of ['story','trials']){
    const context=await browser.newContext({viewport:{width:1280,height:720}});
    const page=await newPage(context,mode);
    const none=await page.evaluate(()=>({state:ArcadeSound.state,shown:!document.getElementById('audio-locked-hint')?.hidden&&!!document.getElementById('audio-locked-hint')}));
    assert.equal(none.shown,false,'no hint for a mouse or keyboard player');
    await page.evaluate(()=>{document.documentElement.dataset.input='gamepad';});
    await page.waitForFunction(()=>{const h=document.getElementById('audio-locked-hint');return h&&!h.hidden&&h.getClientRects().length;},null,{timeout:3000});
    const hint=await page.evaluate(()=>({text:document.getElementById('audio-locked-hint').textContent,role:document.getElementById('audio-locked-hint').getAttribute('role'),state:ArcadeSound.state}));
    await action(page,'settings').click();
    await page.waitForFunction(()=>ArcadeSound.state==='running'&&document.getElementById('audio-locked-hint').hidden,null,{timeout:3000});
    out[mode]={before:none.state,hint};
    await context.close();
  }
  return out;
});

await browser.close();server.close();
const failed=checks.filter(c=>c.status!=='passed');
const pageErrors=errors.filter(e=>!/denied|SecurityError/.test(e));
console.log(JSON.stringify({status:failed.length||pageErrors.length?'failed':'passed',kind:'audio-settings',checks,pageErrors,
  limitations:['Headless Chromium over HTTP. Gain values are read from the engine buses; nobody listened.','Gamepad reach is checked through ArcadeBarMenu.panel().items() (what gamepad.js navigates), not with a physical pad.']},null,1));
process.exitCode=failed.length||pageErrors.length?1:0;
