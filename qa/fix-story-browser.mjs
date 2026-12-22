#!/usr/bin/env node
// Story page fixes of 2026-12-21 in Chromium, with real key events and mouse clicks:
//  results (a level picked on a result screen, Online 2P there, the ending's button), Local 2P with
//  default and custom controls, a level picked while loading, the first level's music, the unlock text,
//  the opening card, the hit flash in a barrage and the hearts after a chase hit.
//   QA_PORT=5405 node qa/fix-story-browser.mjs [root] [screenshot dir]
import assert from 'node:assert/strict';import path from 'node:path';
import {serve,playwright,openStory,port} from './story-browser.mjs';
const shots=process.argv[3]&&path.resolve(process.argv[3]);
const server=await serve(),browser=await playwright().chromium.launch({args:['--mute-audio']});
const problems=[];
async function check(name,fn){
  const contexts=browser.contexts().length;
  try{await fn();console.log('PASS '+name);}catch(e){problems.push(name);console.error('FAIL '+name+': '+String(e.message).slice(0,900));}
  for(const c of browser.contexts().slice(contexts))await c.close();
}
const shot=(page,name)=>shots?page.screenshot({path:path.join(shots,name+'.png')}):null;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const xs=page=>page.evaluate(()=>players.map(p=>p.x));
const hold=async(page,key,ms=400)=>{await page.keyboard.down(key);await wait(ms);await page.keyboard.up(key);};

for(const [label,custom] of [['default',null],['shield on Q',['shield',0,'KeyQ']],['jump on M (a player 2 key)',['jump',0,'KeyM']]])
await check('Local 2P, '+label+': each seat moves and shields on its own keys',async()=>{
  const {page,errors}=await openStory(browser,2,{start:false});
  if(custom)assert.ok(await page.evaluate(a=>ArcadeControls.bindKey(...a).ok,custom));
  await page.selectOption('#players-select','local');
  await page.click('#start');await page.waitForFunction(()=>mode==='play'&&players);
  await page.evaluate(()=>{godMode=true;}); // hits must not end the run while the keys are read
  const a=await xs(page);await hold(page,'KeyD');const b=await xs(page);
  assert.ok(b[0]>a[0]+20,'D moves player 1: '+a+' -> '+b);assert.ok(Math.abs(b[1]-a[1])<5,'D leaves player 2');
  await hold(page,'ArrowLeft');const c=await xs(page);
  assert.ok(c[1]<b[1]-20,'Left moves player 2: '+b+' -> '+c);assert.ok(Math.abs(c[0]-b[0])<5,'Left leaves player 1');
  await page.keyboard.press('KeyX',{delay:60});await wait(80);
  assert.deepEqual(await page.evaluate(()=>players.map(p=>p.shieldWait>0)),[true,false],'X is player 1\'s shield');
  await page.keyboard.press('KeyM',{delay:60});await wait(80);
  assert.deepEqual(await page.evaluate(()=>players.map(p=>p.shieldWait>0)),[true,true],'M is player 2\'s shield');
  assert.equal(await page.textContent('[data-bind="shield"]'),'X');
  await page.keyboard.press('Escape');await page.waitForFunction(()=>mode==='paused');
  assert.deepEqual(errors,[]);
});

await check('custom controls still apply on the chase with Local 2P chosen, and to the solo prompts',async()=>{
  const {page}=await openStory(browser,2,{start:false});
  await page.evaluate(()=>ArcadeControls.bindKey('shield',0,'KeyQ'));
  await page.selectOption('#players-select','local');
  await page.selectOption('#level-select','10');
  await page.waitForFunction(()=>!document.getElementById('start').disabled);
  await page.click('#start');await page.waitForFunction(()=>mode==='play');
  assert.equal(await page.textContent('[data-bind="shield"]'),'Q');
  await page.keyboard.press('KeyQ',{delay:60});await wait(50);
  assert.ok(await page.evaluate(()=>players===null&&player.shieldWait>0));
});

await check('any level can be picked after any ending, and nothing breaks',async()=>{
  const {page,errors}=await openStory(browser,2);
  const bad=await page.evaluate(async()=>{
    for(let i=0;i<LEVELS.length;i++)await loadFor(i);
    const out=[],select=document.getElementById('level-select');
    for(const online of [false,true])for(let from=0;from<LEVELS.length;from++)for(let to=0;to<LEVELS.length;to++)for(const attack of [0,5]){
      begin(from,false,LEVELS[from].codebreak?2:1);boss.attackIndex=attack;boss.hp=1;
      if(online)coopConfig={kind:'online'};
      setOverlay('won',online?'Connection lost':'Campaign clear','t','d',online?'Main menu':'Play again');
      select.value=String(to);select.dispatchEvent(new Event('change'));
      try{if(player)render();drawBackground();}catch(e){out.push([from,to,attack,online,String(e)]);}
      if(player||boss||!hud.hidden)out.push([from,to,'the finished run is still on screen']);
      if(!['Loading…',online?'Main menu':'Play again'].includes(ui.start.textContent))out.push([from,to,online,ui.start.textContent]);
      coopConfig=null;
    }
    // A knockout or a level clear offers no level choice.
    for(const next of ['lost','clear']){begin(1,false,1);setOverlay(next,'a','b','c','d');if(!select.parentElement.hidden)out.push([next,'level choice shown']);}
    return {count:out.length,first:out.slice(0,4)};
  });
  assert.deepEqual(bad,{count:0,first:[]});
  // After a lost connection the button still leads to the title, whatever level is picked.
  await page.evaluate(()=>{begin(2,false,1);coopConfig={kind:'online'};setOverlay('won','Connection lost','t','d','Main menu');});
  await page.selectOption('#level-select','10');await page.waitForFunction(()=>!ui.start.disabled);
  assert.equal(await page.textContent('#start'),'Main menu');
  await page.evaluate(()=>{coopConfig=null;});
  // The real route: end the ascent, pick the chase with the page's own picker, play it.
  await page.evaluate(()=>{begin(11,false,2);boss.attackIndex=4;clearLevel();});
  await wait(900);await page.selectOption('#level-select','10');await wait(400);
  assert.equal(await page.evaluate(()=>/Something broke/.test(document.body.innerText)),false);
  await page.click('#start');await page.waitForFunction(()=>mode==='play'&&levelIndex===10);
  assert.deepEqual(errors,[]);
});

for(const [width,height] of [[1280,720],[1440,900],[1024,768]])
await check(`the ending at ${width}x${height}: Play again is in view, text and portraits are all reachable`,async()=>{
  const {page}=await openStory(browser,2);
  await page.setViewportSize({width,height});
  await page.evaluate(()=>{begin(11,false,2);clearLevel();});await wait(300);
  const look=()=>page.evaluate(()=>{
    const r=document.getElementById('start').getBoundingClientRect(),o=document.querySelector('.overlay').getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    const last=[...document.querySelectorAll('#sproto-portraits button')].at(-1).getBoundingClientRect(),t=document.getElementById('title').getBoundingClientRect(),e=document.getElementById('eyebrow').getBoundingClientRect();
    return {hit:hit?.id,inside:r.top>=o.top&&r.bottom<=Math.min(o.bottom,innerHeight),lastClear:last.height>0&&last.bottom<=r.top,titleTop:Math.min(t.top,e.top)-o.top,portraits:document.querySelectorAll('#sproto-portraits button').length};
  });
  await page.evaluate(()=>{document.querySelector('.overlay').scrollTop=0;});
  const top=await look();await shot(page,`ending-${width}`);
  assert.equal(top.hit,'start');assert.ok(top.inside);assert.ok(top.titleTop>=0,'the title is not cut off: '+top.titleTop);assert.equal(top.portraits,14);
  await page.evaluate(()=>{const o=document.querySelector('.overlay');o.scrollTop=o.scrollHeight;});
  const end=await look();await shot(page,`ending-${width}-end`);
  assert.equal(end.hit,'start');assert.ok(end.inside&&end.lastClear,'the last portrait clears the button at the end: '+JSON.stringify(end));
});

await check('Online 2P chosen on a knockout or a clear: no solo run starts, by button or by R',async()=>{
  for(const next of ['lost','clear']){
    const {page}=await openStory(browser,2);
    await page.evaluate(n=>{if(n==='lost'){player.hp=1;player.inv=0;hurt(true);}else clearLevel();},next);
    assert.equal(await page.evaluate(()=>mode),next);
    const report=await page.textContent('#description');
    await page.selectOption('#players-select','online');await wait(900);
    await page.click('#start');await page.click('#start');await wait(300);
    assert.equal(await page.evaluate(()=>mode),next);
    const text=await page.textContent('#description');
    assert.ok(text.startsWith(report),'the report stays');assert.equal(text.split('create or join a room').length,2,'said once');
    if(next==='lost'){await page.keyboard.press('KeyR');await wait(300);assert.equal(await page.evaluate(()=>mode),next);}
    await page.selectOption('#players-select','solo');await page.click('#start');
    await page.waitForFunction(()=>mode==='play',null,{timeout:60000});
    await page.close();
  }
});

await check('a level picked while the first one loads is kept, and starts',async()=>{
  const page=await browser.newPage({viewport:{width:1320,height:900}});
  await page.addInitScript(()=>localStorage.setItem('sproto-arcade-coach-v1','1'));
  await page.route(/\.(png|webp)(\?|$)/,async route=>{await wait(1200);await route.continue();});
  await page.goto(`http://127.0.0.1:${port}/legacy.html`);
  await page.waitForFunction(()=>document.getElementById('level-select').options.length===14);
  assert.equal(await page.evaluate(()=>mode),'loading');
  await page.evaluate(()=>{const s=document.getElementById('level-select');s.value='5';s.dispatchEvent(new Event('change',{bubbles:true}));});
  await page.waitForFunction(()=>mode==='title'&&!document.getElementById('start').disabled,null,{timeout:120000});
  assert.deepEqual(await page.evaluate(()=>[document.getElementById('level-select').value,levelIndex,ui.title.textContent===LEVELS[5].title,ui.start.textContent]),['5',5,true,'Start level']);
  await page.click('#start');await page.waitForFunction(()=>mode==='play',null,{timeout:60000});
  assert.equal(await page.evaluate(()=>levelIndex),5);
});

await check('the title fetches its own level\'s music before the next level\'s',async()=>{
  const page=await browser.newPage(),seen=[];
  page.on('request',r=>{const m=/(encounter-[a-z0-9-]+)[.\w]*\.js/.exec(r.url());if(m&&!seen.includes(m[1]))seen.push(m[1]);});
  await page.goto(`http://127.0.0.1:${port}/legacy.html`);
  await page.waitForFunction(()=>/Start level/.test(document.getElementById('start').textContent),null,{timeout:120000});
  for(let i=0;i<60&&seen.length<2;i++)await wait(250);
  assert.deepEqual(seen.slice(0,2),['encounter-marina','encounter-redkev'],seen.join());
});

await check('the pilot list says how to open each locked Sproto',async()=>{
  const {page}=await openStory(browser,2,{start:false});
  const locked=await page.evaluate(()=>[...document.querySelectorAll('#pb-fighter option:disabled')].map(o=>[o.textContent,o.title]));
  assert.equal(locked.length,4);
  for(const [text,rule] of locked)assert.ok(/ · locked · Clear \S/.test(text)&&rule.startsWith(text.split(' · ').at(-1)),text+' | '+rule);
  await shot(page,'pilot');
});

for(const [level,width,height] of [[2,1320,900],[3,1320,900],[2,1024,768],[2,812,375],...[1,3,7].flatMap(level=>[[level,1320,900],[level,1024,768],[level,960,540],[level,800,450]])])
await check(`the opening card leaves the fighter in view, level ${level} at ${width}x${height}`,async()=>{
  const {page}=await openStory(browser,level,{start:false});
  await page.setViewportSize({width,height});await page.click('#start');
  await page.waitForSelector('#story-card:not([hidden])',{timeout:5000});
  const r=await page.evaluate(()=>{
    const c=document.getElementById('story-card').getBoundingClientRect(),g=ctx.canvas.getBoundingClientRect(),line=document.getElementById('story-line').getBoundingClientRect(),k=g.height/H;
    const flying=isFlying();return {flying,sides:[c.left,c.right],fighter:[g.left+(player.x-115)*k,g.left+(player.x+115)*k],within:c.right<=g.right&&c.bottom<=g.bottom,card:[c.top,c.bottom],inside:c.top>=g.top,head:g.top+(flying?player.y-60:player.y-playerHeight())*k,feet:g.top+(flying?player.y+60:player.y)*k,line:[line.top,line.bottom]};
  });
  await shot(page,`card-${level}-${width}`);
  assert.ok(r.inside&&r.within);
  // Above, below or, for the boat, saucer and jet (230 px across), beside the fighter.
  assert.ok(r.card[1]<=r.head||r.card[0]>=r.feet||(r.flying&&(r.sides[0]>=r.fighter[1]||r.sides[1]<=r.fighter[0])),'fighter: '+JSON.stringify(r));
  // On a phone held sideways there is no room for both; the fighter comes first.
  if(height>400)assert.ok(!(r.line[1]>r.line[0])||r.line[1]<=r.card[0]||r.line[0]>=r.card[1],'intro line: '+JSON.stringify(r));
});

await check('the opening card closes before a fighter flown by a key held since the menu reaches it',async()=>{
  const {page}=await openStory(browser,1,{start:false});
  // The keydown happens before the card exists, so only the held key moves the boat.
  await page.evaluate(()=>{
    const card=document.getElementById('story-card'),out=window.cardRun={shown:0,from:null,to:null,deepest:-1e9};
    const watch=()=>{
      if(!card.hidden&&mode==='play'){const g=ctx.canvas.getBoundingClientRect(),k=g.width/W;out.shown++;out.from??=player.x;out.deepest=Math.max(out.deepest,g.left+(player.x+115)*k-card.getBoundingClientRect().left);}
      else if(out.shown){out.to=player.x;return;}
      requestAnimationFrame(watch);
    };watch();
  });
  await page.keyboard.down('ArrowRight');await page.click('#start');
  await page.waitForFunction(()=>cardRun.to!==null,null,{timeout:6000});
  const r=await page.evaluate(()=>cardRun);
  await page.keyboard.up('ArrowRight');
  assert.ok(r.shown>1&&r.to>r.from,JSON.stringify(r));assert.ok(r.deepest<60,'px of the boat under the card: '+r.deepest);
});

await check('the hit flash is short and never stuck on in a barrage; the hearts show the last chase hit',async()=>{
  const {page}=await openStory(browser,2);
  const r=await page.evaluate(async()=>{
    let glows=0;const own=Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype,'globalAlpha');
    Object.defineProperty(ctx,'globalAlpha',{configurable:true,get(){return own.get.call(this);},set(v){if(v===.38)glows++;own.set.call(this,v);}});
    const glow=()=>{glows=0;render();return glows>0;};
    const step=()=>{player.hp=5;player.inv=5;update();return glow();};
    begin(1,false,1,1);for(let i=0;i<60;i++)update();bullets=[];hitBoss({dead:false,shape:'spark',x:boss.x,y:boss.y-100},0);
    const calm=[glow()];for(let i=0;i<5;i++){bullets=[];calm.push(step());}
    // The last shot lands on the tick before the barrage starts.
    begin(1,false,1,1);for(let i=0;i<6000&&!densityShots.length;i++){boss.hp=boss.max;boss.flash=4;step();}
    const during=[glow()];while(densityShots.length&&during.length<60)during.push(step());
    delete ctx.globalAlpha;
    await loadFor(10);begin(10,false,1,3);player.hp=1;player.inv=0;updateChaseAttacks=()=>hurt(true);refreshHud();update();
    const out={calm,during,mode,hearts:ui.hearts?.textContent??document.getElementById('hearts').textContent};mode='paused';return out;
  });
  assert.deepEqual(r.calm,[true,true,true,true,false,false]);
  assert.equal(r.during.length,60);assert.ok(!r.during.includes(true),'no flash in the barrage');
  assert.equal(r.mode,'lost');assert.doesNotMatch(r.hearts,/♥/,'hearts: '+r.hearts);
});

await browser.close();server.close();
console.log(JSON.stringify({status:problems.length?'failed':'passed',kind:'fix-story-browser',problems}));
if(problems.length)process.exitCode=1;
