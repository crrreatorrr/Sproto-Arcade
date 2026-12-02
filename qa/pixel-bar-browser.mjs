// Run against either a source server or a built dist/ served from any URL.
// node qa/pixel-bar-browser.mjs [http://localhost:8000/] [screenshot-directory]
// With no URL it serves this checkout on 127.0.0.1:QA_PORT (0 = any free port). Playwright loads
// through require, like the other browser checks, so NODE_PATH finds a shared install.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createReadStream,existsSync,statSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const {chromium} = createRequire(import.meta.url)('playwright');
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
let server = null;
if (!process.argv[2]) {
  const types = {'.css':'text/css','.html':'text/html','.js':'text/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2','.ttf':'font/ttf'};
  server = createServer((req,res)=>{
    let file = path.join(repo,decodeURIComponent(new URL(req.url,'http://x').pathname));
    if (file.startsWith(repo) && existsSync(file) && statSync(file).isDirectory()) file = path.join(file,'index.html');
    if (!file.startsWith(repo) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'}); createReadStream(file).pipe(res);
  });
  await new Promise(ok=>server.listen(Number(process.env.QA_PORT)||0,'127.0.0.1',ok));
}
const origin = new URL(process.argv[2] || 'http://127.0.0.1:'+server.address().port+'/');
const output = process.argv[3];
if (output) await fs.mkdir(output,{recursive:true});
const browser = await chromium.launch();
const page = await browser.newPage({viewport:{width:1280,height:720}});
const errors=[];
const captureErrors=p=>p.on('pageerror',e=>errors.push(e.message));
captureErrors(page);
const action=(p,key)=>p.locator('.pixel-bar [data-action="'+key+'"]');
const shot=async(p,name)=>{if(output){await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:path.join(output,name+'.png')});}};
const view=(p,name)=>p.waitForSelector('[data-bar-view="'+name+'"]');
try {
  await page.goto(origin.href);
  await view(page,'home'); await shot(page,'Main menu');
  await action(page,'settings').click();
  await action(page,'quieter').click(); await action(page,'mute').click();
  const prefs=await page.evaluate(()=>[ArcadeAudio.volume,ArcadeAudio.muted]);
  assert.equal(prefs[1],true);
  await page.reload(); await action(page,'settings').click();
  assert.deepEqual(await page.evaluate(()=>[ArcadeAudio.volume,ArcadeAudio.muted]),prefs);
  await page.locator('[data-tab="Controls"]').click();await action(page,'controls').click();
  await page.locator('#controls-back').click();
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.action),'controls');
  await page.keyboard.press('Escape'); await view(page,'home');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.action),'settings');
  await action(page,'trials').click(); await view(page,'select');
  for(let i=0;i<14;i++)await action(page,'next').click();
  assert.equal(await page.locator('#stage').evaluate(s=>s.selectedIndex),0);
  await action(page,'prev').click(); assert.equal(await page.locator('#stage').evaluate(s=>s.selectedIndex),13);
  await page.locator('.pb-chips button').first().click(); assert.equal(await page.locator('#stage').evaluate(s=>s.selectedIndex),11);
  await page.selectOption('#stage',{index:0}); await page.selectOption('#entry','1');
  await page.selectOption('#pilot',{index:1}); await shot(page,'Machine Trials selector');
  for (const value of ['', '0','-7','2.5','4294967296']) {
    await page.fill('#seed',value); await page.locator('#start').focus(); await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'seed');
    assert.match(await page.locator('#pb-seed-error').innerText(),/1 to 4294967295/);
    assert.equal(await page.evaluate(()=>ArcadeApp.world),null);
  }
  await page.fill('#seed','12345'); assert.equal(await page.locator('#pb-seed-error').innerText(),'');
  await page.click('#start');await page.waitForFunction(()=>ArcadeApp.world?.tick>3);
  assert.deepEqual(await page.evaluate(()=>[ArcadeApp.world.seed,ArcadeApp.world.practice,ArcadeApp.world.phaseIndex]),[12345,true,1]);
  await page.keyboard.press('Escape');await view(page,'pause');
  const tick=await page.evaluate(()=>ArcadeApp.world.tick);
  await action(page,'settings').click();await shot(page,'Settings');
  await page.locator('[data-tab="Display"]').click();await action(page,'fullscreen').click();
  await page.waitForFunction(()=>document.fullscreenElement);
  await action(page,'fullscreen').click();await page.waitForFunction(()=>!document.fullscreenElement);
  await page.keyboard.press('Escape');await view(page,'pause');
  await action(page,'help').click();await action(page,'controls').click();await page.keyboard.press('Escape');
  await view(page,'help');await page.keyboard.press('Escape');await view(page,'pause');
  await action(page,'end').click();await page.click('#menu-confirm-no');
  assert.equal(await page.evaluate(()=>ArcadeApp.world.tick),tick);
  await page.click('#resume');await page.waitForFunction(t=>ArcadeApp.world.tick>t,tick);
  await page.keyboard.press('Escape');await action(page,'end').click();await page.click('#menu-confirm-yes');await view(page,'home');
  await action(page,'story').click();await view(page,'select');
  await page.waitForFunction(()=>!document.getElementById('start').disabled);
  const locks=await page.locator('#pb-fighter option:disabled').count();assert.ok(locks>0);
  await page.selectOption('#players-select','online');assert.ok(await page.locator('#coop-lobby').isVisible());
  await page.selectOption('#players-select','local');assert.ok(await page.locator('#p2-sproto').isVisible());
  await page.selectOption('#p2-sproto',{index:0});await page.selectOption('#players-select','solo');
  assert.equal(await page.locator('#p2-sproto').isVisible(),false);
  await page.selectOption('#level-select',{index:2});await page.selectOption('#pb-fighter',{index:1});
  await shot(page,'Story selector');await page.click('#start');await page.waitForFunction(()=>mode==='coach');
  await page.click('#start');await page.waitForFunction(()=>mode==='play' && time>5);
  await page.keyboard.press('Escape');await view(page,'pause');await shot(page,'Pause');
  const frozen=await page.evaluate(()=>time);await action(page,'settings').click();
  await action(page,'louder').click();await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>time),frozen);
  await page.click('#start');await page.waitForFunction(t=>time>t,frozen);
  await page.evaluate(()=>ArcadeHub.recordLocalClear(0));await page.reload();
  await page.waitForFunction(()=>document.getElementById('cleared-count').textContent.startsWith('1 of'));
  await page.goto(new URL('index.html?stage=01-marina&phase=1',origin).href);
  assert.equal(await page.locator('#entry').inputValue(),'1');
  await page.evaluate(()=>localStorage.setItem('arcade-v1-records',JSON.stringify({'01-marina:full':600})));
  await page.reload();assert.match(await page.locator('#records').innerText(),/10.0s/);
  const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  captureErrors(mobile);await mobile.goto(origin.href);await action(mobile,'trials').tap();await view(mobile,'select');
  assert.equal(await mobile.evaluate(()=>document.querySelector('.pixel-bar').scrollWidth<=innerWidth),true);
  await mobile.locator('#start').tap();await mobile.waitForFunction(()=>ArcadeApp.world?.tick>2);
  await mobile.getByRole('button',{name:'Pause game'}).tap();await view(mobile,'pause');
  await action(mobile,'settings').tap();await action(mobile,'back').tap();await mobile.locator('#resume').tap();
  await mobile.waitForFunction(()=>!ArcadeApp.paused);
  await mobile.close();assert.deepEqual(errors,[]);
  console.log('PASS Pixel Bar: mode navigation, 14 encounters, native party and pilot setup, progress, validation, audio, nested input/display menus, pause freeze, resume, confirmed leave, campaign coach, and mobile touch.');
} finally { await browser.close(); server?.close(); }
