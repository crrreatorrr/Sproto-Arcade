/* ARC-011: a finished level's art is released. Runs the real boss-sheets.js cache and the real
 * game.js group functions (picture, loadGroup, releaseLevelArt) with a stub Image. */
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict'),acorn=require('acorn');
const root=path.resolve(__dirname,'../..');
const created=[];
class Image{
 constructor(){this.complete=false;this.naturalWidth=this.naturalHeight=0;created.push(this);}
 set src(value){this._src=value;const m=/items-presentation\.webp/.test(value)?1024:2048,h=/missile/.test(value)?512:m;this.complete=true;this.naturalWidth=m;this.naturalHeight=h;}
 get src(){return this._src;}
 decode(){return Promise.resolve();}
}
(async()=>{
 { // Boss sheets: releaseStages keeps the named stages and the art they share.
  const scope=vm.createContext({Image,console});
  for(const file of ['sprite-hitboxes.js','boss-sheets.js'])vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),scope,{filename:file});
  const art=scope.ArcadeBossSheets,ids=[1,2,3];
  // Only the square atlases, so the stub's sizes match every asset.
  for(const config of Object.values(art.manifest))for(const asset of [...config.phases,...config.projectiles])asset.ready=ids.includes(Number(Object.keys(art.manifest).find(k=>art.manifest[k]===config)));
  for(const asset of Object.values(art.missileAssets))asset.ready=false;art.pickupAsset.ready=false;
  for(const config of Object.values(art.manifest)){config.phaseAnimations=[];config.projectileAnimations={};}
  for(const id of ids)await art.preloadStage(id);
  for(const id of ids)assert.equal(art.stageReady(id),true,'stage '+id+' decoded');
  const held=art.imageCacheSize();assert.ok(held>=12,'three stages hold their sheets: '+held);
  const released=art.releaseStages([2]);
  assert.ok(released>=8,'two stages released: '+released);
  assert.equal(art.imageCacheSize(),held-released);
  assert.equal(art.stageReady(2),true,'the kept stage stays decoded');
  assert.equal(art.stageReady(1),false);assert.equal(art.stageReady(3),false);
  const before=created.length;await art.preloadStage(1);assert.ok(created.length>before,'a released stage loads again');assert.equal(art.stageReady(1),true);
  // A stage that is still loading is left alone (its load settles on a later microtask).
  const loading=art.preloadStage(3);art.releaseStages([2]);
  assert.equal(art.stageReady(3),true,'the loading stage keeps its images');assert.equal(art.stageReady(1),false,'stage 1 is released');
  await loading;
  console.log('PASS boss sheets: releaseStages keeps the named stage, frees the rest, skips one that is loading');
 }
 { // game.js: releaseLevelArt drops released levels' pictures but keeps shared, core and pilot art.
  const game=fs.readFileSync(path.join(root,'game.js'),'utf8'),ast=acorn.parse(game,{ecmaVersion:'latest'});
  const pick=(test)=>ast.body.filter(test).map(n=>game.slice(n.start,n.end)).join('\n');
  const source=pick(n=>(n.type==='FunctionDeclaration'&&['picture','loadGroup','releaseLevelArt'].includes(n.id.name))||
   (n.type==='VariableDeclaration'&&n.declarations.some(d=>d.id.name==='assetGroups')));
  let releasedStages=null;
  const tileCache=new Map([['640:l0.jpg','tile'],['640:l1.jpg','tile']]);
  const scope=vm.createContext({Image,console,tileCache,pictures:new Map(),LEVELS:[{id:1},{id:13},{id:2},{id:14}],
   ArcadeBossSheets:{releaseStages(ids){releasedStages=ids;}}});
  vm.runInContext(source+';globalThis.groups={assetGroups,readyGroups,groupImages};',scope);
  const group=(key,paths)=>vm.runInContext(`loadGroup(${JSON.stringify(key)},()=>${JSON.stringify(paths)}.map(picture))`,scope);
  await Promise.all([group('core',['art/core.png']),group('sproto:rivet',['art/rivet.png']),
   group('level:0',['art/l0.jpg','art/shared.jpg','art/core.png']),group('level:1',['art/l1.jpg','art/shared.jpg']),
   group('level:2',['art/l2.jpg']),group('level:3',['art/l3.jpg'])]);
  const {readyGroups}=scope.groups,pictures=scope.pictures,kept=pictures.get('art/l1.jpg');
  assert.equal(pictures.size,7);
  vm.runInContext('releaseLevelArt([1,2])',scope);
  assert.deepEqual([...readyGroups].sort(),['core','level:1','level:2','sproto:rivet']);
  assert.deepEqual([...pictures.keys()].sort(),['art/core.png','art/l1.jpg','art/l2.jpg','art/rivet.png','art/shared.jpg']);
  assert.equal(pictures.get('art/l1.jpg'),kept,'kept art keeps its decoded image');
  assert.deepEqual([...tileCache.keys()],['640:l1.jpg'],'scaled scenery goes with its picture');
  assert.deepEqual([...releasedStages],[13,2],'boss sheets keep the same two levels');
  await group('level:0',['art/l0.jpg','art/shared.jpg','art/core.png']);
  assert.ok(readyGroups.has('level:0')&&pictures.has('art/l0.jpg'),'a released level loads again');
  console.log('PASS game.js: releaseLevelArt frees released levels, keeps shared, core and pilot art');
  // Panels the camera scrolled to are in no group: a phone releases those of other levels, a computer keeps them.
  scope.loopPanels=i=>[['l'+i+'.jpg'],['shared.jpg'],['far'+i+'.jpg'],[i<2?'near.jpg':'far.jpg']];
  vm.runInContext("for(const f of ['far0','far1','far2','near','far'])picture('art/'+f+'.jpg');releaseLevelArt([1,2]);",scope);
  assert.ok(pictures.has('art/far0.jpg'),'a computer keeps scrolled panels');
  scope.ArcadeDisplay={phone:true};
  vm.runInContext('releaseLevelArt([1])',scope);
  assert.deepEqual([...pictures.keys()].sort(),['art/core.png','art/far1.jpg','art/l1.jpg','art/near.jpg','art/rivet.png','art/shared.jpg']);
  console.log('PASS game.js: a phone also releases the panels other levels scrolled to');
 }
 console.log(JSON.stringify({status:'passed',kind:'art-release'}));
})().catch(error=>{console.error(error);process.exitCode=1;});
