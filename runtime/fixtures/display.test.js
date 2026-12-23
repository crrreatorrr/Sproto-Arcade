// The graphics setting (display.js): what Auto starts on, and the frame-time meter that steps a
// phone from High to Low once. Node only; qa/phone-browser.mjs drives the real pages.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
const D=require(path.join(root,'display.js'));
let checks=0;const check=(name,fn)=>{try{fn();checks++;}catch(e){console.error('FAIL '+name);throw e;}};
const desktop={coarse:false,width:1920,height:1080,memory:8,cores:8};
const weak={coarse:true,width:412,height:915,memory:2,cores:4},strong={coarse:true,width:412,height:915,memory:8,cores:8};
const iphone={coarse:true,width:390,height:844,memory:undefined,cores:2},tablet={coarse:true,width:820,height:1180,memory:2,cores:4};

check('Auto starts from the device',()=>{
 assert.equal(D.effective('auto',desktop,false),'high');
 assert.equal(D.effective('auto',{...desktop,memory:2,cores:2,width:1280,height:500},false),'high','a small or weak computer keeps its look');
 assert.equal(D.effective('auto',desktop,true),'high','the meter never changes a computer');
 assert.equal(D.effective('auto',weak,false),'low');
 assert.equal(D.effective('auto',{...weak,width:915,height:412},false),'low','held sideways');
 assert.equal(D.effective('auto',strong,false),'high');assert.equal(D.effective('auto',strong,true),'low');
 assert.equal(D.effective('auto',iphone,false),'high','few cores without a memory reading is an iPhone, not a weak phone');assert.equal(D.effective('auto',iphone,true),'low');
 assert.equal(D.effective('auto',tablet,false),'high');
 assert.equal(D.effective('auto',{coarse:true},false),'high','nothing known');
});
check('a chosen quality wins over the device and the meter',()=>{
 for(const h of [desktop,weak,strong])for(const slow of [false,true]){assert.equal(D.effective('high',h,slow),'high');assert.equal(D.effective('low',h,slow),'low');}
 for(const bad of [null,undefined,'','LOW','medium',3])assert.equal(D.clean(bad),'auto');
 for(const good of D.SETTINGS)assert.equal(D.clean(good),good);
});
const run=(meter,gap,ms)=>{let fired=0,at=0;for(let t=0;t<ms;t+=gap){if(meter.push(gap)){fired++;at||=t;}}return{fired,at};};
check('a steady 60, 120 or 50 frames a second never steps down',()=>{
 for(const gap of [1000/120,1000/60,1000/50])assert.equal(run(D.createMeter(),gap,120000).fired,0,String(gap));
});
check('a phone stuck at 30 steps down once, not in the first seconds',()=>{
 const m=D.createMeter(),r=run(m,1000/30,60000);
 assert.equal(r.fired,1);assert.ok(r.at>=D.METER.settle+D.METER.needed*D.METER.window-200,'after '+r.at);assert.ok(m.done);
 assert.equal(run(m,50,60000).fired,0,'and never again');
});
check('one slow window among good ones is forgiven',()=>{
 const m=D.createMeter();
 run(m,1000/60,D.METER.settle+100);
 for(let i=0;i<8;i++){assert.equal(run(m,40,D.METER.window).fired,0);assert.equal(run(m,1000/60,D.METER.window*2).fired,0);}
});
check('hitches and long frames among good ones do not count',()=>{
 const m=D.createMeter();let fired=0;
 for(let t=0;t<4000;t++){if(m.push(t%9===0?90:16.7))fired++;}
 assert.equal(fired,0,'every ninth frame long');
 const h=D.createMeter();for(let i=0;i<400;i++){if(h.push(i%60===0?900:33))fired++;}
 assert.equal(fired,0,'a stall starts the settling again');
});
check('a pause settles again before anything is judged',()=>{
 const m=D.createMeter();let fired=0;
 for(let round=0;round<30;round++){fired+=run(m,40,D.METER.settle+D.METER.window-500).fired;m.rest();}
 assert.equal(fired,0);
});
check('slow windows on either side of a pause are not in a row',()=>{
 const m=D.createMeter();let fired=0;
 for(let round=0;round<10;round++){fired+=run(m,40,D.METER.settle+D.METER.window+200).fired;m.rest();}
 assert.equal(fired,0,'one slow window in each stretch');
 assert.equal(run(m,40,D.METER.settle+D.METER.needed*D.METER.window+200).fired,1,'two in one stretch');
 const h=D.createMeter();run(h,40,D.METER.settle+D.METER.window+200);h.push(900);
 assert.equal(run(h,40,D.METER.settle+D.METER.window+200).fired,1,'a stall inside a stretch does not start the count again');
});

// The driver on a small stand-in page: saved, applied at once, and announced only off the fight.
function page({hints=desktop,local={},session={}}={}){
 const store=o=>({getItem:k=>Object.hasOwn(o,k)?o[k]:null,setItem(k,v){o[k]=String(v);},removeItem(k){delete o[k];}});
 let frame=null,observe=null,now=0;const said=[],line={textContent:'',hidden:true,dataset:{}};
 const curtain={hidden:false},listeners={},meta={content:'width=device-width'};
 const document={currentScript:{dataset:{profile:'story'}},hidden:false,documentElement:{dataset:{},attrs:new Set(),toggleAttribute(n,on){on?this.attrs.add(n):this.attrs.delete(n);}},
  querySelector:s=>s==='.overlay'?curtain:s.startsWith('meta')?meta:null,getElementById:id=>id==='load-status'?line:null,addEventListener(t,f){(listeners[t]??=[]).push(f);}};
 const scope={document,console,Date,navigator:{deviceMemory:hints.memory,hardwareConcurrency:hints.cores},screen:{width:hints.width,height:hints.height},matchMedia:()=>({matches:hints.coarse}),
  localStorage:store(local),sessionStorage:store(session),requestAnimationFrame:f=>{frame=f;},addEventListener(t,f){(listeners[t]??=[]).push(f);},setInterval:()=>1,clearInterval(){},setTimeout:f=>f(),
  MutationObserver:class{constructor(f){observe=f;}observe(){}},ArcadeMenus:{toast:t=>said.push(t)}};
 vm.runInContext(fs.readFileSync(path.join(root,'display.js'),'utf8'),vm.createContext(scope));
 return{scope,document,curtain,said,line,local,session,display:scope.ArcadeDisplay,fight(on){curtain.hidden=on;observe();},frames(gap,ms){for(let t=0;t<ms&&frame;t+=gap){const f=frame;frame=null;now+=gap;f(now);}},get running(){return Boolean(frame);}};
}
check('the setting is saved, applied at once and heard',()=>{
 const p=page(),heard=[];assert.equal(p.display.setting,'auto');assert.equal(p.display.quality,'high');assert.equal(p.document.documentElement.dataset.graphics,'high');
 const off=p.display.onChange(d=>heard.push(d.quality));p.display.set('low');
 assert.equal(p.display.low,true);assert.equal(p.local[D.STORAGE_KEY],'low');assert.equal(p.document.documentElement.dataset.graphics,'low');assert.deepEqual(heard,['low']);
 off();p.display.set('high');assert.deepEqual(heard,['low']);assert.equal(page({local:p.local}).display.setting,'high');
 assert.equal(page({local:{[D.STORAGE_KEY]:'{"x":1}'}}).display.setting,'auto','damaged save');
});
check('a computer is never measured',()=>{const p=page();p.fight(true);assert.equal(p.running,false);});
check('a slow phone steps to Low in the fight and says so on the next menu, once per visit',()=>{
 const session={},p=page({hints:strong,session});assert.equal(p.display.quality,'high');
 p.fight(true);p.frames(40,30000);assert.equal(p.display.quality,'low');assert.equal(p.display.stepped,true);assert.equal(p.running,false,'measuring has ended');assert.deepEqual(p.said,[]);
 p.fight(false);assert.equal(p.said.length,1);p.fight(true);p.fight(false);assert.equal(p.said.length,1);
 assert.equal(page({hints:strong,session}).display.quality,'low','the other page keeps the verdict');
 p.display.set('auto');assert.equal(p.display.quality,'high','choosing Auto again measures again');p.fight(true);assert.equal(p.running,true);
});
check('loading progress is what the page counted',()=>{
 const p=page(),work=()=>{const w={};w.promise={then(ok,bad){Object.assign(w,{ok,bad});}};return w;};
 const first=work();p.display.loading(()=>({done:3,total:9}),first.promise);assert.equal(p.line.textContent,'Loading art: 3 of 9 files');assert.equal(p.line.hidden,false);
 const second=work();p.display.loading(()=>({done:0,total:4}),second.promise);assert.equal(p.line.textContent,'Loading art: 0 of 4 files');
 first.bad();assert.equal(p.line.dataset.state,'loading','an older load no longer speaks');
 second.bad();assert.match(p.line.textContent,/did not load/);assert.equal(p.line.dataset.state,'failed');
 const third=work();p.display.loading(()=>({done:1,total:4}),third.promise);third.ok();assert.equal(p.line.hidden,true);
});
console.log(JSON.stringify({status:'passed',kind:'graphics-setting',checks}));
