/* Arcade fixed-step simulation. No browser or network dependencies. */
(function (A) {
  'use strict';
  const clamp=A.clamp, EPS=1e-8;
  const STANDING_HEIGHT=52,CROUCH_HEIGHT=30;
  const STANDING_SHOT_BOTTOM=20; // autoFire: a 6px shot 26px above the floor
  const box=(p,height=STANDING_HEIGHT)=>({x:p.x-16,y:p.y-height,w:32,h:height});
  const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
  // Collision geometry is separate from authored bounds used by aiming, spawning and routes.
  const hitbox=(w,kind,key,base,row,entity)=>{
    if(kind==='projectiles'&&(entity||base).density&&typeof ArcadeDensityAttacks!=='undefined')return ArcadeDensityAttacks.damageRect({...entity,...base});
    if(kind==='projectiles'&&(['dash','shield'].includes((entity||base).rule)||/^carrier-debris-/.test((entity||base).source||'')))return base;
    const shot=entity||base,index=row??(kind==='projectiles'&&typeof spriteWeaponRow==='function'?spriteWeaponRow(shot.weaponVariant,shot):undefined);
    if(kind==='projectiles'&&typeof spriteProjectileCoreRect==='function'){
      const profile=typeof spriteHitboxProfile==='function'?spriteHitboxProfile(w.stage.id,w.phaseIndex,kind,key,index):null;
      if(spriteProjectileProfileValid(profile)){
        const box={w:base.w,h:base.h},layout=profile.kind==='auto'?spriteProjectileKind(shot,box):profile.kind;
        const angle=layout==='ray'&&box.h>box.w?((shot.vy||1)<0?-Math.PI/2:Math.PI/2):0;
        const projected=spriteProjectileCoreRect(profile,{x:base.x+base.w/2,y:base.y+base.h/2},angle,[box.w,box.h],{kind:layout,shot,mirrorX:(shot.vx||1)<0});
        if(projected)return projected;
      }
    }
    const fitted=typeof spriteHitboxRect==='function'?spriteHitboxRect(base,w.stage.id,w.phaseIndex,kind,key,index):base;
    // A target authored for baseline standing shots stays reachable from its floor: the box fitted to the
    // artwork is extended down to the standing shot line when it ends above it.
    const shotLine=kind==='targets'&&Number.isFinite(base.standingFloor)?base.standingFloor-STANDING_SHOT_BOTTOM:-Infinity;
    if(fitted.y+fitted.h<shotLine)return {...fitted,h:shotLine-fitted.y};
    if(w.phase?.naval&&kind==='targets'&&key==='marina-vent'&&typeof marinaTrialMotion==='function'){
      const offset=marinaTrialMotion(w.phaseTick);
      return {...fitted,x:fitted.x+offset.x,y:fitted.y+offset.y};
    }
    return fitted;
  };
  // Relative swept AABB, including overlap at either endpoint and zero-width fronts.
  function swept(a0,a1,b0,b1) {
    if(overlap(a0,b0)||overlap(a1,b1)) return true;
    const vx=(a1.x-a0.x)-(b1.x-b0.x),vy=(a1.y-a0.y)-(b1.y-b0.y);
    let entry=-Infinity,exit=Infinity;
    for(const [axis,size,v] of [['x','w',vx],['y','h',vy]]) {
      const lo=b0[axis]-a0[axis]-a0[size],hi=b0[axis]+b0[size]-a0[axis];
      if(Math.abs(v)<EPS) { if(lo>0||hi<0)return false; }
      else { const t1=lo/v,t2=hi/v;entry=Math.max(entry,Math.min(t1,t2));exit=Math.min(exit,Math.max(t1,t2)); }
    }
    return entry<=exit&&exit>=0&&entry<=1;
  }
  function hash(text){let n=2166136261;for(const c of text){n^=c.charCodeAt(0);n=Math.imul(n,16777619);}return n>>>0;}
  class World {
    constructor(stage,options={}) {
      if(!stage||!Array.isArray(stage.phases)||![1,2].includes(stage.phases.length))throw Error('World requires one or two phases');
      this.stage=stage;this.options={seed:1,phase:0,sector:0,practice:false,...options};
      this.options.phase=clamp(this.options.phase|0,0,stage.phases.length-1);
      this.seed=this.options.seed>>>0;this.practice=!!this.options.practice;this.sector=this.options.sector;
      this.weapons=A.Weapons?new A.Weapons({seed:this.seed^hash(stage.id)^0x10ad,eligible:stage.eligibleWeapons||[],mode:stage.phases[this.options.phase].mode,emit:e=>this.consumeEffect(e)}):null;
      this.restart();
    }
    restart(){
      this.attempt=(this.attempt??(this.options.pickupAttempt??0)-1)+1;
      const deathPhase=this.state==='lost'?this.phaseIndex:null;
      // Practice that was chosen to start in phase 2 restarts at its own start, which is not a checkpoint.
      this.checkpointRetry=deathPhase===1&&!(this.options.practice&&this.options.phase===1);
      this.tick=0;this.failure='';this.practice=!!this.options.practice;this.sector=this.options.sector;
      this.attackRandom=A.rng(this.seed^hash(this.stage.id)^0xa77ac);
      if(this.weapons)this.weapons.reset();
      this.enterPhase(deathPhase??clamp(this.options.phase|0,0,this.stage.phases.length-1),false);
      if(this.weapons)this.weapons.phase(this.phase.mode);return this;
    }
    enterPhase(index,carry){
      const hp=carry?this.player.hp:5;
      this.phaseIndex=index;this.phase=this.stage.phases[index];this.phaseTick=0;this.state='playing';this.transitionTick=0;
      this.densityBarrage=null;this.densityTicks=0;
      this.phasePowerups=typeof ArcadePhasePowerups!=='undefined'&&ArcadePhasePowerups.assetsReady?ArcadePhasePowerups.create({seed:this.seed,attempt:this.attempt,phase:index}):null;
      this.platforms=[];this.targets=[];this.hazards=[];this.shots=[];this.effects=[];this.pickups=[];this.events=[];this.data={};this.input={};
      this.objective=this.phase.objective||'';this.progress=0;this.cueText='';this.cueTicks=0;this.camera={x:0,y:0};this.shotClock=0;this.serial=0;this.pressureTicks=new Map();this.missileNextTick=180;
      const spawn=(this.practice&&this.phase.practiceSpawn)||this.phase.spawn||{x:120,y:600};
      this.player={...spawn,prevX:spawn.x,prevY:spawn.y,vx:0,vy:0,hp,grounded:false,airJump:true,airDash:true,dash:0,dashX:1,dashY:0,dashWait:0,shield:0,shieldWait:0,beamWait:0,bombWait:0,facing:1,inv:0,grace:0,jumpBuffer:0};
      if(carry&&this.weapons)this.weapons.phase(this.phase.mode);
      this.phase.enter?.(this);
      if(['flight','orbit'].includes(this.phase.mode)){this.clampFlightPosition();this.player.prevX=this.player.x;this.player.prevY=this.player.y;}
      this.player.grounded=this.platforms.some(p=>Math.abs(this.player.y-p.y)<1&&this.player.x+16>p.x&&this.player.x-16<p.x+p.w);
      this.player.grace=this.player.grounded?6:0;this.updateCamera();
    }
    advancePhase(){if(this.state!=='playing')return;if(this.phaseIndex>=this.stage.phases.length-1){this.clear();return;}this.state='transition';this.transitionTick=0;this.densityBarrage=null;this.phasePowerups=null;this.hazards=[];this.shots=[];this.effects=[];this.pickups=[];this.cueText='';this.input={};this.events.push({type:'phase',phase:1});}
    lose(source='unknown'){if(this.state!=='playing')return;this.failure=source;this.state='lost';this.densityBarrage=null;this.input={};this.events.push({type:'loss',source});}
    clear(){if(this.state!=='playing')return;this.state='clear';this.densityBarrage=null;this.phasePowerups=null;this.hazards=[];this.shots=[];this.events.push({type:'clear',practice:this.practice,tick:this.tick});}
    get phaseElapsed(){return this.phaseTick+this.densityTicks;}
    get crouching(){return !!(this.densityBarrage&&this.player.crouching);}
    cue(text,ticks=120){this.cueText=text;this.cueTicks=ticks;}
    platform(spec){return this.upsert(this.platforms,{h:20,...spec});}
    target(spec){return this.upsert(this.targets,{open:true,...spec,maxHp:spec.maxHp??spec.hp});}
    collisionBounds(kind,key,base){return hitbox(this,kind,key,base);}
    upsert(array,item){const i=array.findIndex(v=>v.id===item.id);if(i<0)array.push(item);else array[i]=item;return item;}
    hazard(spec){
      const existing=this.hazards.find(h=>h.id===spec.id);if(existing)return existing;
      const h={source:spec.id,rule:'ordinary',vx:0,vy:0,windup:0,active:1,recovery:0,age:0,resolved:false,...spec};
      if(!h.density&&typeof spriteWeaponBinding==='function')Object.assign(h,spriteWeaponBinding(this.phaseIndex,
        spriteModernWeaponVariant(this.stage.id,this.phaseIndex,h.source,h.id,this.phaseTick,h.missile)));
      // Campaign pacing is phase-independent; unnumbered mechanics fixtures keep authored physics.
      if(!h.density&&Number.isInteger(this.stage.number)&&this.stage.number>=1&&this.stage.number<=14){
        const speed=Math.hypot(h.vx,h.vy),cap=['dash','shield'].includes(h.rule)?8:6;
        h.authoredSpeed=speed;h.authoredActive=h.active;h.speedCap=cap;
        if(speed>cap&&h.active>0){
          h.active=Math.ceil(h.active*speed/cap);
          const scale=h.authoredActive/h.active;h.vx*=scale;h.vy*=scale;
        }
      }
      if(['dash','shield'].includes(h.rule)&&!h.resolved)this.hazards=this.hazards.filter(v=>!v.pressure);
      this.hazards.push(h);if(h.cue)this.cue(h.cue,Math.max(h.windup,30));return h;
    }
    pressure(spec={}){
      const clear=()=>{this.hazards=this.hazards.filter(h=>!h.pressure);return null;};
      if(this.hazards.some(h=>!h.removed&&!h.resolved&&['dash','shield'].includes(h.rule)))return clear();
      if(spec.enabled===false){this.hazards=this.hazards.filter(h=>!h.pressure||h.missile);return null;}
      if(this.state!=='playing'||this.phaseIndex!==1||!spec.id)return null;
      const start=Math.max(600,Math.ceil(spec.start??660)),period=Math.max(1,Math.ceil(spec.period??180));
      const elapsed=this.phaseTick-start-Math.max(0,Math.floor(spec.offset??0));
      if(elapsed<0||elapsed%period!==0||this.pressureTicks.get(spec.id)===this.phaseTick)return null;
      this.pressureTicks.set(spec.id,this.phaseTick);
      const maxAlive=Math.max(0,Math.min(2,Math.floor(spec.maxAlive??2)));
      if(this.hazards.filter(h=>h.pressure&&!h.removed).length>=maxAlive)return null;
      const cycle=Math.floor(elapsed/period),allowed=['bolt','orb','seed','diamond','roller'];
      const styles=(spec.styles||['orb','seed']).filter(s=>allowed.includes(s));
      const sprite=styles[cycle%styles.length]||'orb';
      const sizes={bolt:[30,14],orb:[28,28],seed:[28,18],diamond:[26,26],roller:[34,26]},[w,h]=sizes[sprite];
      const p=this.player,c=this.camera,side=spec.side||'far';
      const right=side==='right'||(side==='alternate'?cycle%2===0:side==='left'?false:p.x<c.x+640);
      const x=c.x+(right?1260-w:20);
      // Defer unsafe near-edge requests instead of creating a point-blank projectile.
      if(Math.abs(x+w/2-p.x)<360)return null;
      const lane=spec.lane||'low';
      const y=clamp(p.y-(lane==='high'?140:lane==='aimed'?26:24),c.y+240,c.y+680-h);
      const speed=clamp(Number(spec.speed)||2.5,.1,3);
      const dx=p.x-(x+w/2),dy=lane==='aimed'?p.y-26-(y+h/2):0,length=Math.hypot(dx,dy)||1;
      const vx=dx/length*speed,vy=dy/length*speed;
      return this.hazard({id:spec.id+':'+this.phaseTick,source:spec.id,rule:'ordinary',pressure:true,sprite,lane,
        x,y,w,h,vx,vy,windup:Math.max(75,Math.ceil(spec.windup??75)),active:Math.min(900,Math.ceil(1500/speed)),recovery:0});
    }
    slowMissile(spec={}){
      const blocked=this.hazards.some(h=>!h.removed&&!h.resolved&&['dash','shield'].includes(h.rule));
      if(blocked){this.hazards=this.hazards.filter(h=>!h.pressure);return null;}
      if(spec.enabled===false){this.hazards=this.hazards.filter(h=>!h.missile);return null;}
      if(this.state!=='playing'||this.phaseIndex!==1||!spec.id)return null;
      if(this.phaseTick<Math.max(180,Math.ceil(spec.start??180),this.missileNextTick))return null;
      const pressure=this.hazards.filter(h=>h.pressure&&!h.removed);
      if(pressure.some(h=>h.missile))return null;
      const p=this.player,c=this.camera,w=44,h=18,right=p.x<c.x+640;
      const x=c.x+(right?1260-w:20),y=clamp(p.y-26-h/2,c.y+240,c.y+680-h);
      if(Math.abs(x+w/2-p.x)<360)return null;
      // Aim once at emission. The warning and active projectile share this committed line.
      const dx=p.x-(x+w/2),dy=p.y-26-(y+h/2),length=Math.hypot(dx,dy)||1;
      const speed=clamp(Number(spec.speed)||1.1,.5,1.2);
      if(pressure.length>=2){
        const oldest=pressure.filter(v=>!v.missile).sort((a,b)=>b.age-a.age)[0];
        if(!oldest||pressure.length>2)return null;
        this.hazards=this.hazards.filter(v=>v!==oldest);
      }
      const missile=this.hazard({id:spec.id+':'+this.phaseTick,source:spec.id,rule:'ordinary',pressure:true,missile:true,sprite:'missile',
        x,y,w,h,vx:dx/length*speed,vy:dy/length*speed,windup:Math.max(90,Math.ceil(spec.windup??90)),active:Math.ceil(1600/speed),recovery:0});
      // Only actual emissions consume cooldown; protected intervals retry immediately when safe.
      this.missileNextTick=this.phaseTick+Math.max(480,Math.ceil(spec.period??480));
      return missile;
    }
    drop(id,x,y){if(!this.weapons)return null;const p=this.weapons.opportunity(id,{x,y,guaranteed:true});if(p)this.pickups.push(p);return p;}
    redirectVolley(volley){return this.weapons?this.weapons.redirect(volley):volley;}
    step(input={}) {
      this.input={...input};
      if(input.retry){this.restart();return;}
      if(this.state==='transition'){this.tick++;if(++this.transitionTick>=90)this.enterPhase(1,true);return;}
      if(this.state!=='playing')return;
      this.events=[];this.tick++;
      const barrage=this.densityBarrage;
      if(barrage)this.densityTicks++;
      else{
        this.phaseTick++;
        if(this.cueTicks>0&&!--this.cueTicks)this.cueText='';
      }
      this.movePlayer(input);
      if(this.state!=='playing')return;
      this.player.crouching=!!(input.down&&this.player.grounded&&!this.player.dash);
      this.updatePhasePowerups();
      if(this.weapons?.tick)this.weapons.tick(this.tick);
      if(barrage){
        this.emitDensity(barrage);
        this.updateHazards(true);
        if(barrage.next===barrage.shots.length&&!this.hazards.some(h=>h.density))this.densityBarrage=null;
      }else{
        if(this.phase.naval&&typeof NAVAL_WEAPONS!=='undefined')this.navalSpecials(input);
        else {
          if(input.beam&&!this.player.beamWait){this.standardSpecial('beam');this.player.beamWait=90;}
          if(input.bomb&&!this.player.bombWait){this.standardSpecial('ball');this.player.bombWait=120;}
        }
        if(input.power&&this.weapons)this.weapons.activate({player:this.player,targets:this.targets,platforms:this.platforms,mode:this.phase.mode,blocked:false,tick:this.tick});
        if(++this.shotClock>=12){this.shotClock=0;this.autoFire();}
        this.updateShots();this.updateHazards();
      }
      this.updateEffects();this.collectPickups(input);
      if(!barrage&&this.state==='playing')this.phase.update?.(this);
      // ARC-011: removed targets and platforms used to stay in the arrays for the whole phase. Every
      // reader already skips them, so drop them in place (stages and weapons hold the arrays).
      for(const list of [this.targets,this.platforms])if(list.some(e=>e.removed)){let n=0;for(const e of list)if(!e.removed)list[n++]=e;list.length=n;}
      if(!barrage){
        this.updateCamera();
        if(this.state==='playing')this.updateDensity();
      }
      // Resolve contacts before consuming last active dash/shield/invulnerability tick.
      for(const k of ['dash','shield','inv'])if(this.player[k]>0)this.player[k]--;
      this.input={};
    }
    updateDensity(){
      if(this.stage.densityBarrage===false)return;
      if(typeof ArcadeDensityAttacks==='undefined'||!ArcadeDensityAttacks.enabled||this.phaseTick<ArcadeDensityAttacks.START||this.data.densityLastCycle!==undefined)return;
      const p=this.player,flight=['flight','orbit'].includes(this.phase.mode),vertical=(this.phase.camera||this.phase.mode)==='vertical';
      if(!flight&&!p.grounded)return;
      if(this.stage.id==='04-ranch'&&this.phaseIndex===1&&!this.data.crossed)return;
      if(this.stage.id==='11-rooftop'&&!this.data.crossing)return;
      const clearedRifts=this.stage.id==='10-verse'&&this.phaseIndex===0;
      if(clearedRifts&&this.data.crossings<3)return;
      // Finish authored telegraphs and committed attacks before taking over.
      // The cleared rifts' exit cue and static debris can safely wait for the barrage.
      if((!clearedRifts&&this.cueTicks>0)||this.hazards.some(h=>!h.removed&&!h.pressure&&!h.density&&!(clearedRifts&&h.source.startsWith('carrier-debris-'))&&
          h.age<h.windup+h.active&&!(h.resolved&&h.active>=1800&&h.rule!=='ordinary')))return;
      const b=this.phase.flightBounds;
      const volley=ArcadeDensityAttacks.plan({stage:this.stage.number,phase:this.phaseIndex,tick:this.phaseTick,
        enabled:true,blocked:false,lastCycle:-1,liveCount:0,flight,vertical,standingHeight:STANDING_HEIGHT,crouchHeight:CROUCH_HEIGHT,
        arena:{left:this.camera.x+20,top:flight?(b?.top??240)-STANDING_HEIGHT:this.camera.y+130,right:this.camera.x+1260,bottom:flight?(b?.bottom??690):this.camera.y+650,floor:p.y},
        player:{x:p.x,y:p.y-STANDING_HEIGHT/2}});
      if(!volley?.shots?.length)return;
      this.data.densityLastCycle=volley.cycle;
      this.hazards=this.hazards.filter(h=>!h.pressure);
      const viewportRight=this.camera.x+1260;
      const right=Math.min(viewportRight,Math.max(p.x,this.phase.barrageRight??viewportRight));
      this.densityBarrage={startedAt:this.tick,shots:[...volley.shots].sort((a,b)=>a.delay-b.delay),next:0,right};
      this.emitDensity(this.densityBarrage);
    }
    emitDensity(barrage){
      while(barrage.next<barrage.shots.length&&barrage.shots[barrage.next].delay<=this.tick-barrage.startedAt){
        this.hazard(barrage.shots[barrage.next++]);
      }
    }
    movePlayer(input){
      const p=this.player;p.prevX=p.x;p.prevY=p.y;
      if(p.grounded&&p.support){const support=this.platforms.find(t=>t.id===p.support&&!t.removed&&t.active!==false);if(support){p.x+=support.x-(support._lastX??support.x);p.y+=support.y-(support._lastY??support.y);}}
      const timers=this.phase.naval&&this.densityBarrage?['dashWait','shieldWait']:['dashWait','shieldWait','beamWait','bombWait'];
      for(const key of timers)if(p[key]>0)p[key]--;
      if(input.shield&&!p.shieldWait){p.shield=45;p.shieldWait=150;}
      const dx=Number(!!input.right)-Number(!!input.left),dy=Number(!!input.down)-Number(!!input.up);
      if(dx)p.facing=dx;
      const flying=['flight','orbit'].includes(this.phase.mode);
      if(input.jump)p.jumpBuffer=6;else if(p.jumpBuffer>0)p.jumpBuffer--;
      if(p.grounded)p.grace=6;else if(p.grace>0)p.grace--;
      if(!flying&&p.jumpBuffer&&!p.dash&&(p.grounded||p.grace>0||p.airJump)){
        if(!(p.grounded||p.grace>0))p.airJump=false;
        p.vy=-13;p.grounded=false;p.grace=0;p.jumpBuffer=0;
      }
      if(input.dash&&!p.dashWait&&(flying||p.grounded||p.grace>0||p.airDash)){
        p.dash=11;p.dashWait=40;p.airDash=false;
        const length=Math.hypot(dx,dy)||1;p.dashX=flying?(dx||(!dy?p.facing:0))/length:(dx||p.facing);p.dashY=flying?dy/length:0;
      }
      p.vx=p.dash?p.dashX*22:dx*(flying?6:5);
      const scrolling=this.phase.camera||this.phase.mode;
      p.x+=p.vx;
      if(this.densityBarrage&&scrolling==='horizontal'){
        p.x=clamp(p.x,this.camera.x+20,this.densityBarrage.right);
      }
      if(flying){p.vy=p.dash?p.dashY*22:dy*6;p.y+=p.vy;p.grounded=false;}
      else{
        if(!p.dash)p.vy+=.65;else p.vy=0;
        p.y+=p.vy;p.grounded=false;
        if(this.densityBarrage&&scrolling==='vertical'&&p.y<this.camera.y+STANDING_HEIGHT){
          p.y=this.camera.y+STANDING_HEIGHT;p.vy=0;
        }
        if(p.vy>=0)for(const plat of this.platforms){
          if(plat.removed||plat.active===false)continue;
          const py=plat.prevY??plat._lastY??plat.y;
          if(p.x+16>plat.x&&p.x-16<plat.x+plat.w&&p.prevY<=py+1&&p.y>=plat.y){
            p.y=plat.y;p.vy=0;p.grounded=true;p.support=plat.id;p.airJump=true;p.airDash=true;p.grace=6;
          }
        }
      }
      if(flying)this.clampFlightPosition();
      else if(!['horizontal','vertical'].includes(scrolling))p.x=clamp(p.x,20,1260);
      else if(scrolling==='horizontal')p.x=Math.max(20,p.x);else p.x=clamp(p.x,20,1260);
      if(!p.grounded)p.support=null;
      for(const plat of this.platforms){plat._lastX=plat.x;plat._lastY=plat.y;}
      if(p.y>this.camera.y+900)this.lose('fall');
    }
    clampFlightPosition(){
      const p=this.player,b={left:20,right:1260,top:240,bottom:690,...this.phase.flightBounds};
      p.x=(this.phase.camera||this.phase.mode)==='horizontal'?Math.max(b.left,p.x):clamp(p.x,b.left,b.right);
      p.y=clamp(p.y,b.top,b.bottom);
    }
    autoFire(){
      const p=this.player;let dx=p.facing,dy=0;
      if(['flight','orbit'].includes(this.phase.mode)){
        const live=this.targets.filter(t=>!t.removed&&t.hp>0),open=live.filter(t=>t.open!==false);
        const target=(open.length?open:live).sort((a,b)=>Math.hypot(a.x+a.w/2-p.x,a.y+a.h/2-p.y+26)-Math.hypot(b.x+b.w/2-p.x,b.y+b.h/2-p.y+26))[0];
        if(target){dx=target.x+target.w/2-p.x;dy=target.y+target.h/2-(p.y-26);const l=Math.hypot(dx,dy)||1;dx/=l;dy/=l;}
      }
      this.shots.push({id:'auto-'+this.tick,x:p.x+dx*22,y:p.y-26+dy*22,w:10,h:6,vx:dx*16,vy:dy*16,damage:1,ttl:150,hit:new Set()});
    }
    standardSpecial(type){
      const p=this.player;let dx=p.facing,dy=0;
      if(type==='beam'&&['flight','orbit'].includes(this.phase.mode)){
        const ts=this.targets.filter(t=>!t.removed&&t.hp>0&&t.open!==false).sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y));
        if(ts[0]){dx=ts[0].x+ts[0].w/2-p.x;dy=ts[0].y+ts[0].h/2-(p.y-26);const l=Math.hypot(dx,dy)||1;dx/=l;dy/=l;}
      }
      this.shots.push({id:type+'-'+this.tick,x:p.x+dx*24,y:p.y-26,w:16,h:12,vx:dx*(type==='beam'?28:8),vy:type==='beam'?dy*28:2,damage:type==='beam'?4:3,piercing:type==='beam',ttl:180,bounces:3,radius:65,hit:new Set(),type:type==='ball'?'mine':'beam'});
    }
    navalSpecials(input){
      const p=this.player,{light,heavy}=NAVAL_WEAPONS;
      if(input.beam&&!p.beamWait)p.beamWait=light.cooldown;
      if(input.bomb&&!p.bombWait)p.bombWait=heavy.cooldown;
      if(light.cooldown-p.beamWait===light.launch){
        for(const lane of light.lanes)this.shots.push({id:'torpedo-'+this.tick+'-'+lane,
          type:'boatTorpedo',x:p.x+light.x-9,y:p.y-26+lane-4,w:18,h:8,
          vx:light.speed*.75,vy:0,damage:2,ttl:145,born:this.tick});
      }
      if(heavy.cooldown-p.bombWait===heavy.launch){
        this.shots.push({id:'water-mine-'+this.tick,type:'waterMine',x:p.x+heavy.x-10,y:p.y-26+heavy.y-10,w:20,h:20,
          vx:heavy.vx*.75,vy:heavy.vy*.75,damage:4,ttl:145,bounces:heavy.bounces,born:this.tick});
      }
    }
    damageTarget(t,damage,source){
      if(t.hp<=0||t.open===false||t.removed)return false;
      t.hp=Math.max(0,t.hp-damage);this.events.push({type:'targetHit',target:t.id,source,damage});
      if(t.hp===0&&!t.defeated){t.defeated=true;this.events.push({type:'targetDefeat',target:t.id,source});t.onDefeat?.(this,t);}return true;
    }
    updateShots(){
      for(const s of [...this.shots]){
        if(s.removed)continue;const old={x:s.x,y:s.y,w:s.w||10,h:s.h||6};s.x+=s.vx||0;s.y+=s.vy||0;
        if(s.type==='mine'){
          s.vy+=.4;
          for(const p of this.platforms)if(!p.removed&&s.vy>=0&&old.y+(s.h||10)<=p.y&&s.y+(s.h||10)>=p.y&&s.x+(s.w||10)>p.x&&s.x<p.x+p.w){s.y=p.y-(s.h||10);s.vy=-Math.max(3,Math.abs(s.vy)*.65);s.bounces--;if(s.bounces<0)this.blast(s);break;}
        }
        if(s.type==='waterMine'){
          // Convert the Story projectile's .75 rate into per-tick displacement.
          s.vy+=NAVAL_WEAPONS.heavy.gravity*.75*.75;
          if(s.y+s.h/2>591&&s.bounces>0){
            s.y=591-s.h/2;s.vy=-Math.max(6.5*.75,Math.abs(s.vy)*.72);s.bounces--;
            this.effects.push({type:'navalSplash',x:s.x+s.w/2,y:591,ttl:16});
          }else if(s.y>640)s.removed=true;
        }
        s.hit??=new Set();
        for(const t of this.targets){if(s.removed||s.hit.has(t.id)||t.hp<=0||t.removed)continue;
          const targetBox=hitbox(this,'targets',t.id,t);
          if(swept(old,{...old,x:s.x,y:s.y},targetBox,targetBox)){
            if(s.type==='mine'){this.blast(s);break;}
            // A target marked deflect:'auto' stops baseline autofire without taking damage; specials and pickups still hit it.
            if(t.deflect==='auto'&&/^auto-/.test(String(s.id))&&t.open!==false){s.removed=true;this.events.push({type:'targetDeflect',target:t.id,source:s.id});break;}
            if(this.damageTarget(t,s.damage,s.id)){
              s.hit.add(t.id);if(!s.piercing)s.removed=true;
              if(s.type==='waterMine')this.effects.push({type:'navalSplash',x:s.x+s.w/2,y:s.y+s.h/2,ttl:16});
              else if(this.state==='playing')this.effects.push({type:'projectileImpact',kind:s.type,
                x:clamp(s.x+old.w/2,targetBox.x,targetBox.x+targetBox.w),
                y:clamp(s.y+old.h/2,targetBox.y,targetBox.y+targetBox.h),ttl:14});
            }
          }
        }
        if(--s.ttl<=0){if(s.type==='mine')this.blast(s);s.removed=true;}
      }
      this.shots=this.shots.filter(s=>!s.removed);
    }
    blast(s){if(s.removed)return;s.removed=true;const radius=s.radius||90;
      for(const t of this.targets){const b=hitbox(this,'targets',t.id,t),x=clamp(s.x,b.x,b.x+b.w),y=clamp(s.y,b.y,b.y+b.h);if(Math.hypot(x-s.x,y-s.y)<=radius)this.damageTarget(t,s.damage,s.id);}
      for(const h of this.hazards)if(h.rule==='ordinary'&&Math.hypot(h.x-s.x,h.y-s.y)<=radius)h.removed=true;
      this.effects.push({type:'blast',x:s.x,y:s.y,radius,ttl:20});
    }
    updatePhasePowerups(){
      if(!this.phasePowerups)return;
      const p=this.player,flying=['flight','orbit'].includes(this.phase.mode),b=this.phase.flightBounds;
      const bounds=flying?{x:b?.left??this.camera.x+80,y:b?.top??this.camera.y+240,w:(b?.right??this.camera.x+820)-(b?.left??this.camera.x+80),h:(b?.bottom??this.camera.y+620)-(b?.top??this.camera.y+240)}:{x:this.camera.x+80,y:Math.max(this.camera.y+240,p.y-100),w:700,h:70};
      const surfaces=flying?null:this.platforms.filter(s=>s.active!==false&&Math.abs(s.y-p.y)<=150&&s.x+s.w>this.camera.x+40&&s.x<this.camera.x+840).map(s=>({x:Math.max(this.camera.x+40,s.x),y:s.y,w:Math.min(s.x+s.w,this.camera.x+840)-Math.max(this.camera.x+40,s.x)})).filter(s=>s.w>=64);
      const events=ArcadePhasePowerups.step(this.phasePowerups,{tick:this.phaseElapsed,ready:!p.inv&&!this.hazards.some(h=>h.density&&!h.removed),player:{x:p.x-16,y:p.y-58,w:32,h:58},bounds,surfaces});
      for(const e of events)if(e.type==='collect'){
        if(e.kind==='life'&&p.hp<5)p.hp++;
        this.events.push({type:'phasePickup',kind:e.kind});
      }
    }
    hit(h){
      const p=this.player;
      // G-01: a front marked dashThrough needs a dash that moves. One pressed against the edge goes nowhere.
      const pinned=!!h.dashThrough&&p.dash>0&&p.x===p.prevX&&p.y===p.prevY;
      if(pinned)this.events.push({type:'pinnedDash',source:h.source});
      const counter=h.rule==='dash'?p.dash>0&&!pinned:h.rule==='shield'?p.shield>0:h.rule==='ordinary'?(p.dash>0||p.shield>0):false;
      if(counter){this.events.push({type:'counter',source:h.source,rule:h.rule});return;}
      // Mandatory fronts cannot be bypassed by a preceding ordinary hit's grace.
      if(p.inv&&h.rule==='ordinary')return;
      if(this.phasePowerups&&ArcadePhasePowerups.absorb(this.phasePowerups,this.phaseElapsed,{mandatory:h.rule!=='ordinary'})){p.inv=60;this.events.push({type:'pickupShield',source:h.source});return;}
      p.hp=Math.max(0,p.hp-1);p.inv=60;this.failure=h.source;this.events.push({type:'hit',source:h.source,rule:h.rule});
      if(p.hp===0)this.lose(h.source);
    }
    updateHazards(densityOnly=false){
      const p=this.player,height=this.crouching?CROUCH_HEIGHT:STANDING_HEIGHT,p0=box({...p,x:p.prevX,y:p.prevY},height),p1=box(p,height);
      for(const h of this.hazards){
        if(h.removed||densityOnly!==!!h.density)continue;
        const old={x:h.x,y:h.y,w:h.w,h:h.h};const active=h.age>=h.windup&&h.age<h.windup+h.active;
        if(active){h.x+=h.vx;h.y+=h.vy;
          if(h.missile&&(h.x+h.w<this.camera.x-160||h.x>this.camera.x+1440||h.y+h.h<this.camera.y-160||h.y>this.camera.y+880)){h.removed=true;continue;}
          const keys=[h.source,h.sprite],row=typeof spriteWeaponRow==='function'?spriteWeaponRow(h.weaponVariant,h):undefined;
          const fixedFront=['dash','shield'].includes(h.rule),before=fixedFront?old:hitbox(this,'projectiles',keys,old,row,h),after=fixedFront?h:hitbox(this,'projectiles',keys,h,row);
          if(!h.resolved&&swept(p0,p1,before,after)){h.resolved=true;this.hit(h);}
        }
        h.age++;if(h.age>=h.windup+h.active+h.recovery)h.removed=true;
      }
      this.hazards=this.hazards.filter(h=>!h.removed);
    }
    consumeEffect(e){
      if(e.type==='prism')this.shots.push({id:'prism-'+this.tick+'-'+this.serial++,x:e.x,y:e.y,w:18,h:10,vx:e.dx*32,vy:e.dy*32,damage:e.damage,piercing:true,ttl:100,hit:new Set(),type:'prism'});
      else if(e.type==='mine')this.shots.push({id:'mine-'+this.tick+'-'+this.serial++,w:16,h:16,ttl:180,hit:new Set(),...e});
      else this.effects.push({...e,ttl:e.ttl||30});
    }
    updateEffects(){this.effects=this.effects.filter(e=>--e.ttl>0);}
    collectPickups(input){if(!this.weapons)return;const b=box(this.player);this.pickups=this.pickups.filter(p=>!overlap(b,{x:p.x-18,y:p.y-36,w:36,h:36})||!this.weapons.collect(p,!!input.replace));}
    updateCamera(){const camera=this.phase.camera||this.phase.mode;
      if(camera==='horizontal')this.camera.x=Math.max(0,this.player.x-360);
      else if(camera==='vertical')this.camera.y=Math.min(this.camera.y,0,this.player.y-510);
      else this.camera={x:0,y:0};
    }
  }
  A.World=World;A.sweptContact=swept;
})(globalThis.Arcade);
