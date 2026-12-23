/* Shared offline browser adapter. All gameplay modules run at fixed 60 Hz. */
(function(){
'use strict';
const $=id=>document.getElementById(id),canvas=$('arena'),ctx=canvas.getContext('2d'),held=new Set(),press=new Set();
const images=new Map(),stages=[...Arcade.stages.values()].filter(s=>typeof s.enabled==='function'?s.enabled():s.enabled!==false).sort((a,b)=>(a.order??a.number)-(b.order??b.number));
const jetLaunches=new WeakMap();
const transitions=globalThis.ArcadeBossTransitions,trialTransition=transitions?.createClock();
let incomingWorld=null;
let world=null,paused=false,last=0,acc=0,visibleState='',pilot='rivet',soundTick=-1,pickupAttempt=0;
// Key prompts follow the last device used (gamepad.js sets data-input); the controller layout is README "Controls".
// Bindings come from controls.js (controller settings); with the defaults these are the labels below.
const PAD_LABEL={dash:'B',C:'Y',V:'RB',F:'LB'};const touchPrompts=()=>Boolean(globalThis.ArcadeTouch?.prompts());const padPrompts=()=>!touchPrompts()&&document.documentElement.dataset.input==='gamepad';const controls=()=>globalThis.ArcadeControls;
const PROMPT_ACTION={dash:'dash',C:'beam',V:'bomb',F:'power',X:'shield'};const keyLabel=k=>{const c=controls(),a=PROMPT_ACTION[k];if(padPrompts())return (c&&a?c.padPrompt(a,PAD_LABEL[k]||k):PAD_LABEL[k])||k;return c&&a?c.prompt(a,k):k;};
const dashKeyCode=()=>controls()?.keysFor('dash')[0]||'ShiftLeft';
const nativeFillText=ctx.fillText.bind(ctx);ctx.fillText=(value,...args)=>nativeFillText(String(value).replace(/\bSHIFT\b/gi,padPrompts()||touchPrompts()?keyLabel('dash'):(controls()?.prompt('dash','Shift')??'Shift')),...args);
const trialPhaseNoted=new Map();let seedNoted=false;let seedLine='';const trialCurtain=$('message')?.textContent||'';
function trialFlavor(id){if(id==='13-redkev')return 'REDKEV. SAME WATER. DIFFERENT OPENING.';if(id==='12-codebreak')return "LEARN THE WARRANT'S PATTERN. PAPER COMES LATER.";return '';}
function paintTrialNote(){const extra=trialFlavor($('stage')?.value||'');if($('message'))$('message').textContent=trialCurtain+(extra?' '+extra:'');const note=$('trial-note');if(!note)return;const text=[extra,seedLine].filter(Boolean).join('  ');note.hidden=!text;note.textContent=text;}
function tone(hz=420){try{if(window.ArcadeSound?.emit(hz===580?'hud.cue.change':'ui.trials.start'))return;}catch{}const prefs=window.ArcadeAudio;if(prefs?.muted || prefs?.volume===0)return;try{prefs?.beep?.(hz);}catch{}}
function image(path){askedBy.set(path,artStage);if(!images.has(path)){const i=new Image();i.src=path;images.set(path,i);}return images.get(path);}
function img(path){if(!path)return null;const i=image(path);return i.complete&&i.naturalWidth?i:null;}
const pilots=[['rivet','Golden Sproto'],['sproto3106','Sproto Sheriff'],['sproto3152','Pissing Sproto'],['morelight','Morelight'],['sproto763','rog'],['sproto831','The Villain'],['sproto943','Artchick'],['sproto1477','Stalker'],['sproto1668','Goldie'],['sproto1815','Jessica'],['sproto2101','The Jay'],['sproto2177','Spronic'],['sproto2569','Clownie'],['sproto2884','Sprite']];
for(const [order,s] of stages.entries())$('stage').add(new Option(String(order+1).padStart(2,'0')+' · '+s.title,s.id));
for(const [id,name] of pilots)$('pilot').add(new Option(name,id));
// Stored text that parses to null, a number or an array (old or hand-edited data) reads as no records, not a crash at boot.
// Only finite positive tick counts are records: "NaN", null or text would show as "NaNs" and poison the next Math.min.
function readRecords(){try{const r=JSON.parse(localStorage.getItem('arcade-v1-records')||'{}');if(!r||typeof r!=='object'||Array.isArray(r))return {};const out={};for(const [k,v] of Object.entries(r))if(typeof v==='number'&&Number.isFinite(v)&&v>0)out[k]=v;return out;}catch{return {};}}
// A phase 2 retry starts with the clock at 0, so its time never shares a key with the run or sector it came from.
function recordKey(w){const start=w.practice?`practice:phase${w.options.phase}:sector${w.options.sector}`:'';return w.stage.id+':'+(w.checkpointRetry?(start&&start+':')+'checkpoint:phase1':start||'full');}
function records(){const r=readRecords(),id=$('stage').value,o=$('entry').selectedOptions[0],phase=Number(o?.dataset.phase??o?.value)||0,sector=Number(o?.dataset.sector)||0;const f=r[id+':full'],p=r[id+`:practice:phase${phase}:sector${sector}`];$('records').textContent=`Best full run: ${f?(f/60).toFixed(1)+'s':'—'} · Best selected practice: ${p?(p/60).toFixed(1)+'s':'—'}`;}
function refreshEntries(){const s=Arcade.stages.get($('stage').value);$('entry').replaceChildren(new Option('Full run · Phase 1','0'),...(s?.phases.length>1?[new Option('Practice · Phase 2','1')]:[]));for(const sec of s?.practiceSectors||[]){const o=new Option('Practice · '+sec.label,'sector-'+sec.id);o.dataset.phase=sec.phase??0;o.dataset.sector=sec.id;$('entry').add(o);}records();}
function startNow(){trialTransition?.reset();incomingWorld=null;const s=Arcade.stages.get($('stage').value);if(!s)return;releaseOldArt(s.id);pilot=$('pilot').value;world=new Arcade.World(s,{pickupAttempt:pickupAttempt++,seed:Number($('seed').value)||777,phase:Number($('entry').selectedOptions[0]?.dataset.phase??$('entry').value)||0,sector:Number($('entry').selectedOptions[0]?.dataset.sector)||0,practice:$('entry').value!=='0'});paused=false;held.clear();press.clear();acc=0;visibleState='';soundTick=-1;render.lastCue='';$('curtain').hidden=true;$('next').hidden=true;records();tone();}
// Sheets and pictures of the stages played before are let go, as in story mode; a retry and phase 2
// keep theirs. A picture belongs to the last stage that asked for it.
const askedBy=new Map();let artStage='';
function releaseOldArt(id){
 if(id===artStage)return;
 for(const [path,stage] of askedBy)if(stage!==artStage){askedBy.delete(path);images.delete(path);}
 artStage=id;
 globalThis.ArcadeBossSheets?.releaseStages?.([id]);
}
// Loading is not a pause: a finished run stays on its result screen while the next one's art loads.
let startRequest=0,loading=false,nextFrom=null;const startLabel=$('start').textContent;
function loadEnded(){loading=false;$('start').disabled=false;$('start').textContent=startLabel;$('next').textContent='Next encounter →';}
// Drops a load still in progress; its result is ignored when it arrives.
function cancelLoad(){startRequest++;nextFrom=null;loadEnded();globalThis.ArcadeDisplay?.loaded();}
function clearSeedError(){
 const field=$('seed'),error=$('pb-seed-error');
 field.removeAttribute('aria-invalid');
 if(error)error.textContent='';
}
$('seed').oninput=()=>{
 clearSeedError();
 if($('start').disabled)cancelLoad();
};
function start(){
 const field=$('seed'),seed=field.valueAsNumber;
 if(!Number.isInteger(seed)||seed<1||seed>0xffffffff){
  field.setAttribute('aria-invalid','true');
  const error=$('pb-seed-error');
  if(error)error.textContent='Enter a whole-number seed from 1 to 4294967295.';
  field.focus();return;
 }
 clearSeedError();
 const id=$('stage').value,selectedPilot=$('pilot').value,art=globalThis.ArcadeBossSheets,ticket=++startRequest;
 const stage=Arcade.stages.get(id);
 if(!stage)return;
 const adapterReady=typeof art?.stageReady==='function'&&typeof art?.preloadStage==='function';
 if(!adapterReady&&typeof SPRITE_HITBOXES!=='undefined'&&SPRITE_HITBOXES.enabled){loadEnded();$('start').textContent='Reload game';$('start').onclick=()=>location.reload();$('status').textContent='Boss art could not load. Reload the game before starting.';return;}
 const hullAssets=stage.phases?.some(phase=>phase.naval)?ArcadeSpeedboat.assets:[];
 const vehicleAssets=hullAssets.length||stage.number===7?[...hullAssets,...[0,1].map(i=>ART.sprites[selectedPilot].poses[i][0])]:[];
 const sceneAssets=stage.number===13?[...vehicleAssets,...RedkevGallery.assets]:vehicleAssets;
 // The poses play switches between, so the first jump or dash has its picture. These never block a start.
 const pilotPoses=typeof ART==='undefined'||vehicleAssets.length?[]:[0,6,8,10].map(i=>ART.sprites[selectedPilot]?.poses[i]?.[0]).filter(Boolean);
 if((!adapterReady||art.stageReady(id))&&[...sceneAssets,...pilotPoses].every(path=>img(path))&&transitions?.settled(id)!==false){nextFrom=null;loadEnded();return startNow();}
 // A run in progress (ArcadeApp.start) still stops until the new one starts.
 if(['playing','transition'].includes(world?.state))paused=true;
 loading=true;$('start').disabled=true;$('start').textContent='Loading…';$('status').textContent='Loading boss art…';
 const work=Promise.all([adapterReady?art.preloadStage(id):null,transitions?.preload(id),...sceneAssets.map(path=>image(path).decode().catch(error=>{images.delete(path);throw error;})),...pilotPoses.map(path=>image(path).decode().catch(()=>images.delete(path)))]);
 globalThis.ArcadeDisplay?.loading(()=>{
  const sheets=art?.stageProgress?.(id)??{done:0,total:0},pictures=[...sceneAssets,...pilotPoses];
  return{done:sheets.done+pictures.filter(path=>img(path)).length+Number(transitions?.settled(id)!==false),total:sheets.total+pictures.length+1};
 },work);
 return work.then(()=>{
  if(ticket!==startRequest)return;
  loadEnded();
  if($('stage').value===id){if((vehicleAssets.length||pilotPoses.length)&&$('pilot').value!==selectedPilot)return start();nextFrom=null;return startNow();}
  $('status').textContent='Choose Start to load the selected encounter.';
 },()=>{if(ticket!==startRequest)return;if(vehicleAssets.length&&$('pilot').value!==selectedPilot)return start();loadEnded();
  // After Next, the finished encounter is selected again: Play again repeats it and Next tries the load again.
  if(nextFrom){$('stage').value=nextFrom;nextFrom=null;refreshEntries();$('status').textContent='The next encounter\'s art could not load. Press Next to try again, or Play again to repeat this one.';return;}
  $('start').textContent='Retry art loading';$('status').textContent='Boss art could not load. Retry to start the encounter.';});
}
// A knockout or clear curtain focuses nothing, and the menu key layer (gamepad.js) turns Space or pad A
// into a press of its main button. Jump may still be going down from play, so for this long after such
// a curtain opens, key and controller presses of Retry, Play again and Next are ignored (the same guard
// as story mode's result screens in game.js). Mouse clicks and the retry key are unaffected.
const RESULT_GRACE_MS=700,RESULT_REPEAT_MS=350;let resultGuard=0;
// While art loads, the result buttons do nothing: the finished run cannot be reopened under the one that is coming.
function resultGuarded(e){if(loading)return true;if(!e||e.detail!==0||paused||!['lost','clear'].includes(world?.state)||$('curtain').hidden||performance.now()>=resultGuard)return false;resultGuard=Math.max(resultGuard,performance.now()+RESULT_REPEAT_MS);return true;}
$('next').onclick=e=>{if(resultGuarded(e))return;const n=stages.findIndex(s=>s.id===world.stage.id)+1;if(stages[n]){nextFrom=world.stage.id;$('stage').value=stages[n].id;refreshEntries();start();if(loading)$('next').textContent='Loading…';else nextFrom=null;}};
function overlay(title,message,button){$('curtain').dataset.mode=title==='Paused'?'paused':world?.state==='lost'?'lost':world?.state==='clear'?'clear':'menu';$('next').hidden=!(world?.state==='clear'&&!world.practice&&stages.findIndex(s=>s.id===world.stage.id)<stages.length-1);$('result').textContent=title;$('message').textContent=message;$('resume').textContent=button;if(title!=='Paused'&&['lost','clear'].includes(world?.state))resultGuard=performance.now()+RESULT_GRACE_MS;$('curtain').hidden=false;}
$('entry').onchange=records;$('start').onclick=start;$('stage').onchange=()=>{cancelLoad();refreshEntries();paintTrialNote();};$('resume').onclick=e=>{if(resultGuarded(e))return;endCapture();if(paused){paused=false;held.clear();press.clear();$('curtain').hidden=true;}else if(world?.state==='lost'){world.restart();visibleState='';soundTick=-1;render.lastCue='';$('curtain').hidden=true;held.clear();press.clear();acc=0;}else start();};
// Quick dash remap: press-to-bind through controls.js, so it is saved and shown in controller settings. A key another action uses is refused.
let quickDash=null;const dashButtonLabel=()=>(quickDash&&quickDash.code===dashKeyCode()?quickDash.key:controls()?controls().keyLabel(dashKeyCode()):'Shift')+' · Dash (remap)';
$('dash-key').onclick=()=>{const c=controls();if(!c)return;$('dash-key').textContent='Press a key for dash…';c.beginCapture({action:'dash',slot:0,device:'key',strict:true,
 refused:()=>{$('dash-key').textContent='Reserved key · choose another';},
 done:(r)=>{if(r.code){quickDash={code:r.code,key:r.key};if(r.code==='ShiftLeft')c.bindKey('dash',1,'ShiftRight');else c.clearKey('dash',1);}$('dash-key').textContent=dashButtonLabel();}});};
controls()?.onChange(()=>{if(!controls().capturing)$('dash-key').textContent=dashButtonLabel();});$('dash-key').textContent=dashButtonLabel();
const actions={jump:['Space'],shield:['KeyX'],power:['KeyF'],replace:['KeyE'],retry:['KeyR'],beam:['KeyC'],bomb:['KeyV']};
// A key capture started from the pause menu (quick dash remap) must not outlive the menu, or it swallows every key in play.
function endCapture(){const c=controls();if(c?.capturing)c.cancelCapture();}
function togglePause(){
 if(!['playing','transition'].includes(world?.state))return;
 paused=!paused;held.clear();press.clear();if(!paused)endCapture();
 if(paused)overlay('Paused','Take a breath. The simulation is stopped.','Resume');else $('curtain').hidden=true;
}
window.addEventListener('keydown',e=>{if(/INPUT|SELECT/.test(e.target.tagName))return;if(e.code==='KeyR'&&(e.metaKey||e.ctrlKey))return;if(e.code==='KeyR'&&loading){e.preventDefault();return;}if(e.code==='Escape'&&!e.repeat&&['playing','transition'].includes(world?.state)){togglePause();e.preventDefault();return;}if(!held.has(e.code)&&!e.repeat)press.add(e.code);held.add(e.code);if(['Space',...Object.keys(actions).flatMap(k=>actions[k]),'ArrowLeft','ArrowRight','ArrowUp','ArrowDown','ShiftLeft','ShiftRight'].includes(e.code))e.preventDefault();});
window.addEventListener('keyup',e=>held.delete(e.code));window.addEventListener('blur',()=>{held.clear();press.clear();if(['playing','transition'].includes(world?.state)&&!paused){paused=true;overlay('Paused','The game paused when this window lost focus.','Resume');}});
function input(){const i={left:held.has('ArrowLeft')||held.has('KeyA'),right:held.has('ArrowRight')||held.has('KeyD'),up:held.has('ArrowUp')||held.has('KeyW'),down:held.has('ArrowDown')||held.has('KeyS'),dash:press.has('ShiftLeft')||press.has('ShiftRight')};for(const [a,codes]of Object.entries(actions))i[a]=codes.some(c=>press.has(c));press.clear();return i;}
// On a phone the 1280 px picture is about 650 px wide: 22 px is the smallest that still reads there.
// Upright it is 390 px wide: larger text, and only what the touch buttons do not show already.
const PHONE=Boolean(globalThis.ArcadeDisplay?.phone);let upright=false;
function text(s,x,y,size=18,color='#fff1d0',align='left',room){size=Math.max(size,!PHONE?0:upright?34:22);ctx.font=`700 ${size}px system-ui`;ctx.textAlign=align;ctx.fillStyle=color;if(PHONE&&room)ctx.fillText(String(s),x,y,room);else ctx.fillText(String(s),x,y);}
function sprite(id,x,y,height=76,pose=0,facing=1){const a=ART.sprites[id];let p=a?.poses?.[pose]||a?.poses?.[0],i=img(p?.[0]);
 // A pose still loading shows the standing one; the block is only for a pilot with no picture at all.
 if(!i&&pose&&a?.poses?.[0]){p=a.poses[0];i=img(p[0]);}
 if(i){const b=Arcade.spriteBounds?.[p[0]]||[0,0,i.naturalWidth,i.naturalHeight],w=height*b[2]/b[3];ctx.save();ctx.translate(x,y);ctx.imageSmoothingEnabled=false;ctx.scale(facing<0?-1:1,1);ctx.drawImage(i,b[0],b[1],b[2],b[3],-w/2,-height,w,height);ctx.restore();}else{ctx.fillStyle='#ffdb8a';ctx.fillRect(x-13,y-height,26,height);}}
function trialJetWeapon(w,p,releases,type,age,mount){
 if(age>=22)return;
 const launchTick=w.tick-age,id=type+'-'+launchTick;
 const shot=w.shots.find(s=>s.id===id);
 const heavy=type==='ball';
 if(shot)releases[type]={id,dx:shot.vx/(heavy?8:28),dy:heavy ? .25 : shot.vy/28};
 const release=releases[type];
 const {dx,dy}=release?.id===id?release:{dx:p.facing,dy:heavy ? .25 : 0};
 // Match World.standardSpecial's spawn center and retain the bearing after impact.
 return {launch:0,mount,port:[dx*24+8,6],aim:[dx,dy]};
}
function drawTrialsJet(w,p){
 const active=w.state==='playing',firing=active&&!w.densityBarrage;
 const missileAge=firing&&p.beamWait?90-p.beamWait:Infinity;
 const heavyAge=firing&&p.bombWait?120-p.bombWait:Infinity;
 let releases=jetLaunches.get(p);
 if(!releases){releases={};jetLaunches.set(p,releases);}
 globalThis.ArcadeMoonkeepJet.draw(ctx,img,p,w.tick,{
  id:pilot,y:p.y-26,climbSpeed:6,active,visible:!p.inv||w.tick%8<5,missileAge,heavyAge,
  missile:trialJetWeapon(w,p,releases,'beam',missileAge,[5,24]),
  heavy:trialJetWeapon(w,p,releases,'ball',heavyAge,[-22,-5])
 });
}
function drawTrialDash(p,vehicle){
 if(!vehicle){ctx.strokeStyle='#eed9ff';ctx.lineWidth=4;ctx.strokeRect(p.x-22,p.y-57,44,62);return;}
 ctx.save();ctx.translate(Math.round(p.x),Math.round(p.y-26));ctx.rotate(Math.atan2(p.dashY,p.dashX));
 for(const [length,y] of [[19,-8],[27,0],[13,8]]){
  const x=-102-length;
  ctx.fillStyle='#261a39';ctx.fillRect(x-2,y-3,length+4,7);
  ctx.fillStyle='#bd90ff';ctx.fillRect(x,y-2,length,4);
  ctx.fillStyle='#f4e6ff';ctx.fillRect(x+length-7,y-1,7,2);
 }
 ctx.restore();
}
function chevrons(x,y,h){ctx.strokeStyle='#f4efe1';ctx.lineWidth=4;for(let yy=y+12;yy<y+h;yy+=32){ctx.beginPath();ctx.moveTo(x-8,yy-8);ctx.lineTo(x+3,yy);ctx.lineTo(x-8,yy+8);ctx.stroke();}}
// Painted once per stage colour and copied: filling this gradient was 3/4 of a slowed-down frame.
let backdrop=null,backdropColor='';
function drawBackdropColor(color){
 if(backdropColor!==color){
  backdrop??=Object.assign(document.createElement('canvas'),{width:1280,height:720});
  const pen=backdrop.getContext('2d'),gradient=pen.createLinearGradient(0,0,0,720);
  gradient.addColorStop(0,'#172d3e');gradient.addColorStop(1,color);
  pen.fillStyle=gradient;pen.fillRect(0,0,1280,720);backdropColor=color;
 }
 ctx.drawImage(backdrop,0,0);
}
function drawTrialsBackdrop(phaseTwo){
 if(world.stage.number===13){RedkevGallery.draw(ctx,img,world.phaseElapsed*6.86,phaseTwo);return;}
 drawBackdropColor(world.stage.color||'#293e47');
 const scenery=img(phaseTwo?(world.stage.phaseTwoScenery||world.stage.scenery):world.stage.scenery);
 if(scenery){const scale=1280/scenery.naturalWidth,height=scenery.naturalHeight*scale,foot=phaseTwo?(world.stage.phaseTwoSceneryFoot??world.stage.sceneryFoot??.801):(world.stage.sceneryFoot??.801);ctx.drawImage(scenery,0,600-height*foot,1280,height);}
 if(world.stage.phases[Number(phaseTwo)].naval)ArcadeSpeedboat.drawOcean(ctx,img,world.phaseElapsed*40,phaseTwo);
}
function render(){upright=PHONE&&innerHeight>innerWidth;if(!world){ctx.fillStyle='#122431';ctx.fillRect(0,0,1280,720);text('MACHINE TRIALS',640,350,48,'#ffcf7b','center');return;}const w=world,p=w.player,ph=w.phase,jet=w.stage.number===7;
const cinema=w.state==='transition'?trialTransition?.position(w)??null:null;
if(cinema!==null)incomingWorld??=new Arcade.World(w.stage,{phase:1,seed:w.seed,practice:w.practice});
else incomingWorld=null;
transitions?.setTrial(w,cinema,incomingWorld);
const blend=w.state==='transition'&&ph.naval?(cinema===null?w.transitionTick/89:globalThis.ArcadeBossTransitions.progress(cinema)):null;
ArcadePhaseBackground.draw(ctx,w.phaseIndex===1,blend,drawTrialsBackdrop);
ctx.save();ctx.translate(-w.camera.x,-w.camera.y);ctx.textAlign='left';
if(!ph.naval)for(const pl of w.platforms){if(pl.removed||pl.active===false||(w.stage.number===13&&pl.id==='marina-dock'))continue;ctx.fillStyle='#263c49';ctx.fillRect(pl.x,pl.y,pl.w,pl.h||20);ctx.fillStyle='#81b5ba';ctx.fillRect(pl.x,pl.y,pl.w,4);}
if(ph.naval){
 const box=ArcadeBossSheets.machineBox(w);
 ArcadeSpeedboat.drawBossWake(ctx,img,w,w.tick,box.x+box.w*.65,box.y+box.h-ArcadeBossSheets.marinaWaterlineDepth(w.phaseIndex,box.w));
}
ph.draw?.(ctx,w);
const machineSheet=!!globalThis.ArcadeBossSheets?.phaseImage(w.stage.id,w.phaseIndex);
const redkevArtBox=w.stage.number===13?globalThis.ArcadeBossSheets?.machineBox(w):null,redkevArtBounds=w.stage.number===13?globalThis.ArcadeBossSheets?.entry(13)?.phases[w.phaseIndex]?.bounds:null;
for(const t of w.targets){if(t.removed||t.hp<=0)continue;const bounds=w.collisionBounds?.('targets',t.id,t)||t;ctx.strokeStyle=t.open===false?'#9ca5ad':'#ffdc8a';ctx.lineWidth=3;ctx.strokeRect(bounds.x,bounds.y,bounds.w,bounds.h);if(t.maxHp){ctx.fillStyle='#ffdc8a';const healthY=redkevArtBox&&redkevArtBounds&&t.id==='marina-vent'?redkevArtBox.y+redkevArtBox.h-Math.round(redkevArtBounds[3]*Math.min(redkevArtBox.w/redkevArtBounds[2],redkevArtBox.h/redkevArtBounds[3]))-12:bounds.y-8;ctx.fillRect(bounds.x,healthY,bounds.w*Math.max(0,t.hp/t.maxHp),4);}if(!ph.drawsTargetLabels)text(t.label||t.id,t.x+t.w/2,t.y-16,14,t.open===false?'#a4b0b6':'#ffdd87','center');}
for(const h of w.hazards){
 if(h.removed||(w.densityBarrage&&!h.density))continue;
 const warning=h.age<(h.windup||0),recovery=h.age>=(h.windup||0)+(h.active||1);
 if(recovery)continue;
 const moving=Math.hypot(h.vx||0,h.vy||0)>0,bounds=w.collisionBounds?.('projectiles',[h.source,h.sprite],h)||h;
 const style=h.sprite||(h.rule==='ordinary'&&moving&&h.w<=128&&h.h<=128?'bolt':null);
 ctx.save();ctx.globalAlpha=warning ? (h.missile ? 0.65 : 0.35) : 0.95;
 let themed=false;
 if(!h.sprotelMelee&&!/^carrier-debris-/.test(h.source||'')){ctx.save();ctx.translate(h.x+h.w/2,h.y+h.h/2);ctx.scale((h.vx||1)<0?-1:1,1);themed=globalThis.ArcadeBossSheets?.drawProjectile(ctx,w.stage.id,h,{x:-h.w/2,y:-h.h/2,w:h.w,h:h.h},w);ctx.restore();}
 if(themed||h.sprotelMelee){/* The collision rectangle and warning overlay below remain authoritative. */}
 else if(style&&h.rule==='ordinary'){
  const asset=Arcade.projectileAssets?.[style],picture=img(asset?.path||'art/gameplay/projectiles/'+style+'.svg');
  if(picture){if(asset?.pixelArt)ctx.imageSmoothingEnabled=false;ctx.translate(h.x+h.w/2,h.y+h.h/2);ctx.scale((h.vx||1)<0?-1:1,1);if(asset?.crop)ctx.drawImage(picture,...asset.crop,-h.w/2,-h.h/2,h.w,h.h);else ctx.drawImage(picture,-h.w/2,-h.h/2,h.w,h.h);}
  else{ctx.fillStyle=h.pressure?'#a3e8d6':'#ffb482';ctx.fillRect(h.x,h.y,h.w,h.h);}
 }else{ctx.fillStyle=h.rule==='dash'?'#d488fe':h.rule==='shield'?'#79e4e2':'#ff977a';ctx.fillRect(h.x,h.y,h.w,h.h);}
 ctx.restore();ctx.strokeStyle=warning?'#f6ddb5':h.pressure?'#b9f3df':'#fff0d5';ctx.lineWidth=warning?2:1;ctx.setLineDash(warning?[7,7]:[]);ctx.strokeRect(bounds.x,bounds.y,bounds.w,bounds.h);ctx.setLineDash([]);
 if(warning&&moving&&h.rule==='ordinary'){
  const n=Math.hypot(h.vx,h.vy)||1,dx=h.vx/n,dy=h.vy/n,cx=bounds.x+bounds.w/2,cy=bounds.y+bounds.h/2;
  ctx.strokeStyle='#fff3c6';ctx.lineWidth=2;ctx.setLineDash([5,7]);ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(cx+dx*100,cy+dy*100);ctx.stroke();ctx.setLineDash([]);ctx.beginPath();ctx.moveTo(cx+dx*88-dy*7,cy+dy*88+dx*7);ctx.lineTo(cx+dx*100,cy+dy*100);ctx.lineTo(cx+dx*88+dy*7,cy+dy*88-dx*7);ctx.stroke();
 }
 if(warning&&h.missile)text('SLOW MISSILE',h.x+h.w/2,h.y-10,12,'#fff2bc','center');
 if(h.rule==='dash')chevrons(h.x+h.w/2,h.y,h.h);if(h.rule==='shield')text(touchPrompts()?'◇':'◇ X',h.x+h.w/2,h.y+30,24,'#e1fffb','center');
}
if(jet)drawTrialsJet(w,p);
for(const s of w.densityBarrage?[]:w.shots){if(s.removed)continue;
 const jetSpecial=jet&&(s.type==='beam'||s.type==='mine'&&s.id.startsWith('ball-'));
 const age=Math.max(0,w.tick-(s.born??(jetSpecial?Number(s.id.split('-')[1]):0)));
 const kind=jetSpecial?(s.type==='beam'?'jetMissile':'jetHeavy'):s.type??(ph.mode==='flight'&&!ph.naval?'greenLaser':'spark');
 const useBoatAtlas=kind==='boatTorpedo'||kind==='waterMine';
 ArcadePlayerProjectiles.drawShot(ctx,kind,s.x+(s.w||12)/2,s.y+(s.h||6)/2,s.vx||0,s.vy||0,age,
   useBoatAtlas?()=>ArcadeSpeedboat.drawShot(ctx,img,kind,age):null);
}
for(const pick of w.pickups){if(pick.removed)continue;ctx.fillStyle='#7ae7ce';ctx.beginPath();ctx.arc(pick.x,pick.y,17,0,Math.PI*2);ctx.fill();text(keyLabel('F'),pick.x,pick.y+6,16,'#183e44','center');text(pick.weapon,pick.x,pick.y-24,14,'#b6fff2','center');}
for(const e of w.effects){
 if(e.type==='decoy'){ctx.globalAlpha=.5;sprite(pilot,e.x,e.y+26);ctx.globalAlpha=1;}
 else if(e.type==='blast')ArcadePlayerProjectiles.drawBlast(ctx,e.x,e.y,e.radius||90,20-e.ttl,20,false,jet?'jetHeavy':null);
 else if(e.type==='navalSplash')ArcadePlayerProjectiles.drawSplash(ctx,e.x,e.y,16-e.ttl,16);
 else if(e.type==='projectileImpact')ArcadePlayerProjectiles.drawImpact(ctx,jet&&e.kind==='beam'?'jetMissile':e.kind,e.x,e.y,14-e.ttl,14);
}
if(!ph.drawsPilot&&!machineSheet){const pp=(typeof ph.pilot==='function'?ph.pilot(w):ph.pilot)||{x:w.camera.x+1120,y:w.camera.y+235};sprite(w.stage.operatorSprite||'rivet',pp.x,pp.y,pp.height||pp.scale||ph.pilotHeight||82);text(w.stage.operator,pp.x,pp.y-90,14,'#f6e2bb','center');}
if(ph.naval){
 const {light,heavy}=NAVAL_WEAPONS;
 if(!p.inv||w.tick%8<5)ArcadeSpeedboat.drawBoat(ctx,img,{...p,id:pilot,y:p.y-26},w.tick,
   p.beamWait&&!w.densityBarrage?light.cooldown-p.beamWait:Infinity,
   p.bombWait&&!w.densityBarrage?heavy.cooldown-p.bombWait:Infinity);
}else if(!jet){
 if(ph.mode==='flight'||ph.mode==='orbit'){ctx.fillStyle='#91aeb5';ctx.beginPath();ctx.ellipse(p.x,p.y-15,48,17,0,0,Math.PI*2);ctx.fill();sprite(pilot,p.x,p.y-20,48);}
 else sprite(pilot,p.x,p.y,76,p.dash?6:w.crouching?10:!p.grounded?8:0,p.facing);
}
const pickupShieldDiameter=w.stage.number===7||ph.naval?220:140;
globalThis.ArcadeBossSheets?.drawPhasePowerups(ctx,w.phasePowerups,w.phaseElapsed,{x:p.x-pickupShieldDiameter/2,y:p.y-28-pickupShieldDiameter/2,w:pickupShieldDiameter,h:pickupShieldDiameter});
if(p.dash&&!jet)drawTrialDash(p,ph.naval||ph.mode==='flight'||ph.mode==='orbit');
if(p.shield){ctx.strokeStyle='#83f9df';ctx.lineWidth=4;ctx.beginPath();ctx.arc(p.x,p.y-28,47,0,Math.PI*2);ctx.stroke();}
if(w.state!=='transition')globalThis.ArcadeBossSheets?.drawProjectileHits?.(ctx,w,w.tick);
ctx.restore();
ctx.fillStyle='#09131ee8';ctx.fillRect(0,0,1280,115);const hudRight=1255-(globalThis.ArcadeTouch?.hudInset()||0);text(w.stage.title,24,upright?40:32,23);if(!upright)text(`${w.checkpointRetry?'PHASE CHECKPOINT':w.practice?'PRACTICE':'FULL RUN'} · ${ph.name} · ${ph.machine||''}`,24,57,14,'#9fbdc8');text(w.stage.number===13&&w.densityBarrage?RedkevGallery.specialName(w.phaseIndex).toUpperCase()+' · GUNS OFFLINE':w.objective||ph.objective,24,85,18,'#ffe3a4','left',upright?1232:hudRight-350);text('♥'.repeat(Math.max(0,p.hp)),hudRight,upright?40:32,23,'#ffce7a','right');if(!upright)text(p.dashWait?'DASH '+(p.dashWait/60).toFixed(1)+'s':'DASH READY  »',hudRight,57,16,p.dashWait?'#aebcc6':'#d1b5ff','right');const slot=w.weapons?.snapshot();if(!upright)text(slot?`${slot.weapon} · ${slot.charges} charges · ${keyLabel('F')}`:'PICKUP SLOT EMPTY',hudRight,83,14,'#a1ead5','right');ctx.fillStyle='#49616a';ctx.fillRect(24,100,1232,4);ctx.fillStyle='#ffd98a';ctx.fillRect(24,100,1232*Arcade.clamp(w.progress||0,0,1),4);
if(w.cueText&&!w.densityBarrage){ctx.fillStyle='#101b2be8';if(upright)ctx.fillRect(0,125,1280,52);else ctx.fillRect(180,125,920,45);text(w.cueText,640,upright?163:155,18,'#fff3d5','center',upright?1250:900);if(soundTick!==w.tick&&w.cueText!==render.lastCue){tone(580);soundTick=w.tick;}render.lastCue=w.cueText;}
ctx.fillStyle='#0b1824db';ctx.fillRect(0,680,1280,40);text(`${ph.hudLabel||'PROGRESS'} · ${Math.round((w.progress||0)*100)}%`,24,706,14,'#d2e1df');text(touchPrompts()?'':`${keyLabel('X')} SHIELD ${p.shieldWait?(p.shieldWait/60).toFixed(1)+'s':'READY'}   ${keyLabel('C')}${jet?' MISSILE':''} ${p.beamWait?(p.beamWait/60).toFixed(1)+'s':'READY'}   ${keyLabel('V')}${jet?' HEAVY':''} ${p.bombWait?(p.bombWait/60).toFixed(1)+'s':'READY'}`,1255,706,14,'#a4d9db','right');
if(w.state==='transition'){
 const next=w.stage.phases[1];
 ctx.fillStyle='#09131ee8';if(upright)ctx.fillRect(0,125,1280,92);else ctx.fillRect(280,127,720,63);
 text(next.machine,640,upright?162:151,20,'#ffdf95','center',upright?1250:700);
 text(next.objective,640,upright?204:176,16,'#d8ebea','center',upright?1250:700);
 // Once per encounter, for the whole of that first shift.
 if(!trialPhaseNoted.has(w.stage.id))trialPhaseNoted.set(w.stage.id,{world:w,attempt:w.attempt});
 const noted=trialPhaseNoted.get(w.stage.id);
 if(noted.world===w&&noted.attempt===w.attempt){text('NEW RULE. NOT JUST MORE HEALTH.',640,upright?256:214,13,'#ffce7a','center');}
}
}
// What hit the pilot, in words. Keys are hazard sources (stages/*/stage.js); runtime/fixtures/trials-failure-names.test.js checks that none is missing.
const FAILURE_NAMES={fall:'a fall',
 'marina.breakwater-slam.wake':'the low wake','marina.pressure-lock.front':'the pressure front','marina-dock-spray':'dock spray',
 'light.iris-shot.beam':'the iris beam','light.house-of-mirrors.beam':'the mirror beam','light.iris-shot.reprise':'the low projector shot','light-prism-motes':'prism motes',
 'sludge-belch':'the sludge belch','pump-sludge-belch':'the sludge belch','backflush-front':'the backflush front','mudline-silt':'drifting silt',
 'ranch.harvest-roll':'the harvest roller','ranch.harvest-roll.return':'the returning harvest roller','ranch.uncouple.dash':'the coupling front','ranch.engine-pressure':'engine sparks',
 'neon.magnet-snatch':'the magnetic claw','neon.magnet-snatch.return':'the returning magnetic claw','neon.street-pressure':'street debris',
 'circuit.relay-arc.discharge':'the low cable discharge','circuit.firewall-transfer.front':'the firewall','circuit-capacitors':'loose capacitors',
 '07-moonkeep/iron-fang':'the Iron Fang bite','07-moonkeep/dragon-breath':'dragon breath','moonkeep-air-front':'the sky current','moonkeep-rampart':'rampart shots',
 'crown.jackpot-pulse.shield':'the jackpot pulse','crown.royal-joust.front':'the royal joust lance','crown-reel-spill':'spilled reels',
 '09-hatchery/hatch-timer':'a hatched pod','09-hatchery/brood-conveyor':'the brood shot','hatchery-spores':'hatchery spores',
 'demo-drone-volley':'the demo drone volley','showroom-side-volley':'the demo drone side volley','showroom-demo-rift':'the returning demo rift','verse-exhibits':'loose exhibits',
 'goldie.afterburner.dash-crossing':'the afterburner front','goldie.afterburner.aimed-shot':"Goldie's burst from behind",'goldie.afterburner.returning-burst':"Goldie's returning burst",
 'goldie.cutoff.aimed-shot':"Goldie's intercept burst",'goldie.cutoff.final-crossing':'the final crossing front','goldie.extraction-pressure':'rooftop debris',
 '12-codebreak/warrant-drop':'a warrant drop','12-codebreak/upper-crossing':'the upper crossing front','12-codebreak/summit-scanner':'the summit scanner','codebreak-warrants':'flying warrants',
 'sprotel.beer':'a thrown beer','sprotel.cocktail':'a thrown cocktail','sprotel.marlin':'the blue marlin','sprotel.disk-laser':'the disk laser','sprotel.beer-stick':'the beer stick',
 'sprotel.cocktail-cannon':'the cocktail cannon','sprotel.snacks.pretzel':'a flying pretzel','sprotel.snacks.nacho':'a flying nacho','sprotel.snacks.popcorn':'flying popcorn','sprotel.sound-wave':'the speaker missiles'};
const FAILURE_KINDS=[[/^boss-density-\d+$/,'the missile barrage'],[/slow-missile$/,'a slow missile'],[/^demo-rift-\d+$/,'the demo rift'],[/^carrier-debris-/,'carrier debris']];
// An id nobody named still reads as words: "07-somewhere/laser-gate.2" becomes "laser gate".
function failureName(source){
 const id=String(source||''),named=Object.hasOwn(FAILURE_NAMES,id)?FAILURE_NAMES[id]:FAILURE_KINDS.find(([re])=>re.test(id))?.[1];
 return named||id.replace(/^\d+-[^/]*\//,'').replace(/[^a-z]+/gi,' ').trim().toLowerCase()||'an unknown hazard';
}
// Each frame runs inside the crash guard (runtime/crash-guard.js) and the next frame is always scheduled: a throw ends the frame (no more fixed steps on a half-applied state) and drops the step backlog; a streak of failing frames halts behind a "Something broke" panel.
function loop(now){try{if(globalThis.ArcadeCrash)ArcadeCrash.runFrame(trialsFrame,now,()=>{acc=0;});else trialsFrame(now);}finally{requestAnimationFrame(loop);}}
// One rendered frame. Returns false when a run is active but no fixed step fell due (proves nothing).
function stepTrials(inputFrame){
 if(trialTransition?.step(world,world.stage.id,world.state==='transition'?90-world.transitionTick:0)===false)return;
 const tick=world.tick;
 world.step(inputFrame);
 if(world.tick!==tick)globalThis.ArcadeBossSheets?.projectileHitsTrial?.(world);
}
// A result screen keeps the line it opened with, so a load's progress or failure can be read there.
function trialsFrame(now){const dt=Math.min(250,now-last||0);last=now;acc+=dt;let steps=0;const running=!!(world&&!paused),shown=world?.state;if(running){while(acc>=1000/60){const i=input();if(i.retry){trialTransition?.reset();incomingWorld=null;world.restart();visibleState='';soundTick=-1;render.lastCue='';$('curtain').hidden=true;held.clear();}else stepTrials(i);acc-=1000/60;steps++;}const settled=shown===world.state&&shown===visibleState&&['lost','clear'].includes(shown);if(world.state!==visibleState){visibleState=world.state;if(world.state==='lost')overlay('Try the next opening',`Cause: ${failureName(world.failure)}. ${touchPrompts()?'Tap Retry.':`Press ${controls()?.prompt('retry','R')??'R'} or retry.`} Phase ${world.phaseIndex+1} restarts with the standard kit.`,'Retry');if(world.state==='clear'){const key=recordKey(world),r=readRecords();const prev=r[key];r[key]=Math.min(prev||Infinity,world.tick);const beat=Number.isFinite(prev)&&r[key]<prev;try{localStorage.setItem('arcade-v1-records',JSON.stringify(r));}catch{}records();overlay('Encounter cleared',`${world.stage.operator}'s machine is down. ${world.checkpointRetry?'Phase checkpoint result':world.practice?'Practice result':'Full-run result'} · ${(world.tick/60).toFixed(1)} seconds.${beat?' NEW BEST. YOU\'VE RUN THIS INPUT BEFORE.':''}`,'Play again');}}if(!settled)$('status').textContent=`${world.state.toUpperCase()} · Seed ${world.seed??$('seed').value} · Tick ${world.tick} · ${world.failure?'Last hit: '+failureName(world.failure):'Read the cue, then commit.'}`;}else{acc=0;press.clear();}render();return !running||steps>0;}
function applyEntryQuery(query){
 const id=query.get('stage');
 if(stages.some(s=>s.id===id))$('stage').value=id;
 refreshEntries();
 if(query.get('phase')==='1'&&Arcade.stages.get($('stage').value)?.phases.length>1)$('entry').value='1';
}
$('status').textContent=`${stages.length} encounters registered · Offline classic scripts`;applyEntryQuery(new URLSearchParams(location.search));paintTrialNote();records();
$('seed').addEventListener('change',()=>{if(seedNoted)return;seedNoted=true;seedLine='THE SEED DEALS THE WEAPON DROPS, HEARTS AND SHIELDS. THE ATTACKS STAY THE SAME.';const status=$('status');if(status)status.textContent=seedLine;paintTrialNote();});
requestAnimationFrame(loop);globalThis.ArcadeCrash?.markStarted();
// Public read-only-in-spirit diagnostics for reproducible QA; no forced completion UI.
// Main menu (menus.js): leave the run and show the first curtain with the setup again.
const menuCurtain={result:$('result').textContent,message:$('message').textContent,button:$('resume').textContent};
function mainMenu(){cancelLoad();world=null;paused=false;held.clear();press.clear();acc=0;visibleState='';soundTick=-1;render.lastCue='';$('next').hidden=true;
 $('result').textContent=menuCurtain.result;$('message').textContent=menuCurtain.message;$('resume').textContent=menuCurtain.button;$('curtain').dataset.mode='menu';$('curtain').hidden=false;$('status').textContent=`${stages.length} encounters registered · Offline classic scripts`;seedLine='';paintTrialNote();records();render();}
globalThis.ArcadeApp={get world(){return world;},get transition(){return world?.state==='transition'?trialTransition?.position(world)??null:null;},start,render,mainMenu,togglePause,get paused(){return paused;},get dashKey(){return dashKeyCode();},get remapping(){return Boolean(controls()?.capturing);},
 // In-game feedback window (feedback-link.js): stop the simulation without the Paused curtain. feedbackPause returns whether the run was already paused; feedbackResume(before) restarts it only if this pause stopped it.
 feedbackPause(){const before=paused;paused=true;held.clear();press.clear();return before;},
 feedbackResume(before){held.clear();press.clear();if(before===false)paused=false;}};
})();
