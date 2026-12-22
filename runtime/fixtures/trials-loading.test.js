/* Machine Trials menus and loading: the whole of rework.js runs against a small stand-in page, real stages
 * and a boss-art loader the test settles by hand.
 * C-04 a load is not a pause; C-06 pilot poses load before the fight; B-07 the NEW RULE note stays up for
 * the whole shift; B-08 a held retry key restarts once. qa/menus-browser.mjs covers the real page. */
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||path.join(__dirname,'../..')),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const settle=()=>new Promise(setImmediate);
function page(){
 const listeners={},drawn=[],loads=[],pictures=[],elements=new Map();let now=0,frame=null,broken=/^$/;
 const ctx=new Proxy({fillText(s){drawn.push(String(s));},fillRect(x,y,w,h){if(w===26)drawn.push('BLOCK');},drawImage(i){drawn.push('PICTURE '+i.src);},createLinearGradient:()=>({addColorStop(){}}),measureText:()=>({width:9})},{get:(t,k)=>k in t?t[k]:()=>{},set:(t,k,v)=>(t[k]=v,true)});
 class El{
  constructor(id){this.id=id;this.textContent='';this.hidden=false;this.disabled=false;this.dataset={};this.options=[];this._value='';this.tagName='DIV';}
  getContext(){return ctx;}add(o){this.options.push(o);if(this.options.length===1)this._value=o.value;}replaceChildren(...o){this.options=o;this._value=o[0]?.value??'';}
  get value(){return this._value;}set value(v){this._value=String(v);}get valueAsNumber(){return Number(this._value);}
  get selectedOptions(){return this.options.filter(o=>o.value===this._value).slice(0,1);}
  addEventListener(){}setAttribute(){}removeAttribute(){}focus(){}
 }
 const $=id=>{if(!elements.has(id))elements.set(id,new El(id));return elements.get(id);};
 $('start').textContent='Start run';$('next').textContent='Next encounter →';$('seed').value='777';
 class Picture{constructor(){this.complete=false;this.naturalWidth=0;pictures.push(this);}decode(){this.asked=true;return new Promise((ok,no)=>setImmediate(()=>{if(broken.test(this.src)){this.complete=true;no(Error('network'));}else{this.show();ok();}}));}show(){this.complete=true;this.naturalWidth=this.naturalHeight=100;}}
 const ready=new Set();
 const scope=vm.createContext({console,setTimeout,URLSearchParams,Image:Picture,document:{getElementById:$,documentElement:{dataset:{}}},location:{search:''},
  localStorage:{getItem:()=>null,setItem(){}},performance:{now:()=>now},requestAnimationFrame:f=>{frame=f;},Option:class{constructor(text,value){this.text=text;this.value=String(value);this.dataset={};}},
  addEventListener:(type,f)=>(listeners[type]??=[]).push(f),
  ArcadeBossSheets:{stageReady:id=>ready.has(id),preloadStage:id=>new Promise((ok,no)=>loads.push({id,ok(){ready.add(id);ok();},no:()=>no(Error('network'))})),phaseImage:()=>({}),drawMachine:()=>true,drawProjectile:()=>true,drawPhasePowerups(){}},
  ArcadePhaseBackground:{draw(){}},ArcadePlayerProjectiles:{drawShot(){},drawBlast(){},drawSplash(){},drawImpact(){}},ArcadeSpeedboat:{assets:[],drawOcean(){},drawBoat(){},drawBossWake(){}},ArcadeMoonkeepJet:{draw(){}}});
 scope.window=scope;
 for(const f of ['assets.js','runtime/contract.js','runtime/sprite-bounds.js','runtime/weapons/weapons.js','runtime/core/world.js','stages/06-circuit/stage.js','stages/08-crown/stage.js','stages/09-hatchery/stage.js','rework.js'])vm.runInContext(read(f),scope,{filename:f});
 const p={$,scope,loads,pictures,drawn,app:scope.ArcadeApp,breakArt:re=>{broken=re;},
  frames(n=1){for(let i=0;i<n;i++){now+=17;drawn.length=0;frame(now);}},
  key(type,code,repeat=false){const e={code,repeat,target:{tagName:'BODY'},preventDefault(){}};for(const f of listeners[type]||[])f(e);},
  click(id){const el=$(id);if(!el.disabled)return el.onclick({detail:1});},pass:ms=>{now+=ms;},
  async play(stage){$('stage').value=stage;$('stage').onchange();p.click('start');await settle();loads.at(-1).ok();await settle();await settle();p.frames();assert.equal(p.app.world.state,'playing');},
  async clear(){p.app.world.clear();p.frames(2);p.pass(1000);assert.equal($('curtain').hidden,false);}};
 return p;
}
const finished=(p,why)=>{assert.equal(p.$('curtain').hidden,false,why+': the result screen stays');assert.equal(p.app.world.state,'clear');};
(async()=>{
 // C-04: Next with art that fails to load.
 {const p=page();await p.play('06-circuit');await p.clear();const old=p.app.world;
  p.click('next');p.click('resume');p.frames(3);finished(p,'Play again while Next loads');
  p.key('keydown','KeyR');p.frames(2);p.key('keyup','KeyR');finished(p,'R while Next loads');
  const asked=p.loads.length;p.click('next');p.click('start');assert.equal(p.loads.length,asked,'pressing Next or Start again asks for nothing new');
  assert.match(p.$('status').textContent,/Loading/);
  p.loads.at(-1).no();await settle();await settle();p.frames(3);finished(p,'a failed load');
  assert.match(p.$('status').textContent,/could not load/,'the failure can be read');assert.equal(p.$('stage').value,'06-circuit');assert.match(p.$('message').textContent,/machine is down/,'the result is still shown');assert.equal(p.$('next').textContent,'Next encounter →');
  p.click('resume');await settle();p.frames(3);assert.notEqual(p.app.world,old);assert.equal(p.app.world.stage.id,'06-circuit','Play again repeats the finished encounter');
  assert.equal(p.$('curtain').hidden,true);assert.ok(p.app.world.tick>0,'and it runs');
  await p.clear();p.click('next');await settle();p.loads.at(-1).ok();await settle();await settle();p.frames(3);assert.equal(p.app.world.stage.id,'08-crown','Next works once the art loads');assert.ok(p.app.world.tick>0);}
 // C-04: choosing something else drops the load; a first load that fails can be retried.
 {const p=page();await p.play('06-circuit');await p.clear();p.click('next');const late=p.loads.at(-1);
  p.$('stage').value='09-hatchery';p.$('stage').onchange();late.ok();await settle();await settle();p.frames(2);finished(p,'a dropped load');
  p.click('start');await settle();p.loads.at(-1).ok();await settle();await settle();p.frames(2);assert.equal(p.app.world.stage.id,'09-hatchery');}
 {const p=page();p.$('stage').value='08-crown';p.$('stage').onchange();p.click('start');p.click('start');assert.equal(p.loads.length,1,'Start pressed twice loads once');
  p.loads[0].no();await settle();await settle();assert.equal(p.app.world,null);assert.equal(p.$('start').disabled,false);assert.match(p.$('start').textContent,/Retry/);
  p.click('start');await settle();p.loads.at(-1).ok();await settle();await settle();p.frames(2);assert.equal(p.app.world.stage.id,'08-crown');assert.ok(p.app.world.tick>0);}
 // C-06: idle, dash, jump and crouch pictures are asked for with the boss art, and never block the start.
 {const p=page();await p.play('06-circuit');const poses=()=>p.drawn.filter(d=>/BLOCK|PICTURE fighters/.test(d));
  const pilot=vm.runInContext('ART.sprites.rivet.poses',p.scope);for(const i of [0,6,8,10])assert.ok(p.pictures.some(v=>v.src===pilot[i][0]&&v.complete),'pose '+i+' is ready when the fight starts');
  p.key('keydown','Space');p.frames(2);assert.ok(poses().includes('PICTURE '+pilot[8][0]));p.key('keydown','ShiftLeft');p.frames(2);assert.ok(poses().includes('PICTURE '+pilot[6][0]));assert.ok(!poses().includes('BLOCK'));}
 {const p=page();p.breakArt(/08-airRise/);await p.play('06-circuit');p.key('keydown','Space');p.frames(2);assert.ok(p.app.world.player.y<600);assert.ok(!p.drawn.includes('BLOCK'),'a pose that failed shows the standing pilot');}
 // B-07: the note is up for the whole first shift, and only the first.
 {const p=page();await p.play('06-circuit');const note=()=>p.drawn.some(d=>/^NEW RULE/.test(d));let shown=0;
  p.app.world.advancePhase();while(p.app.world.state==='transition'){p.frames();if(p.app.world.state==='transition'){assert.ok(note(),'frame '+shown);shown++;}}
  assert.ok(shown>=60,shown+' frames');p.app.world.restart();p.app.world.advancePhase();p.frames(3);assert.equal(note(),false,'not on later runs');}
 // B-08: the key repeats while it is held.
 {const p=page();await p.play('06-circuit');const w=p.app.world,first=w.attempt;p.key('keydown','KeyR');p.frames(20);for(let i=0;i<30;i++){p.key('keydown','KeyR',true);p.frames(2);}
  assert.equal(w.attempt,first+1,'one restart for one press');p.key('keyup','KeyR');p.key('keydown','KeyR');p.frames(2);assert.equal(w.attempt,first+2,'the next press restarts again');}
 console.log('PASS Trials loading, retry and result buttons, pilot poses, NEW RULE note and held retry key');
})().catch(error=>{console.error(error);process.exitCode=1;});
