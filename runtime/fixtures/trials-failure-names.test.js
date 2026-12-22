/* C-09: the knockout screen names what hit the pilot in words. Every hazard source is collected from the
 * stage scripts (literal ids) and from played fights (built ids), and each must have a name of its own. */
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||path.join(__dirname,'../..')),read=f=>fs.readFileSync(path.join(root,f),'utf8'),scope=vm.createContext({console,Image:class{}});scope.window=scope;
const html=read('index.html');
for(const [,f] of html.matchAll(/<script src="([^"?]+)/g))if(/^(assets|levels|sprite-hitboxes|sprotel-art|density-attacks|phase-powerups|redkev-gallery|speedboat)\.js$|^runtime\/(contract|sprite-bounds|weapons\/weapons|core\/world)\.js$|^stages\//.test(f))vm.runInContext(read(f),scope,{filename:f});
const rework=read('rework.js'),from=rework.indexOf('const FAILURE_NAMES='),to=rework.indexOf('// Each frame runs inside the crash guard');
assert.ok(from>0&&to>from,'rework.js names failures');
vm.runInContext(rework.slice(from,to)+';globalThis.names=FAILURE_NAMES;globalThis.kinds=FAILURE_KINDS;globalThis.failureName=failureName;',scope);
const {names,kinds,failureName}=scope,A=scope.Arcade,sources=new Set(['fall']);
// Literal ids, including attacks a fuzz run may not reach. Mirror and booth events are not hazards.
for(const dir of fs.readdirSync(path.join(root,'stages'))){
 const text=read(`stages/${dir}/stage.js`),id=text.match(/\bID='([^']+)'/)?.[1];
 for(const [,own,name] of text.matchAll(/source:(ID\+)?'([^']+)'/g))if(!/-$/.test(name)&&!/^sprotel\.snacks$/.test(name))sources.add((own?id:'')+name);
 // Rooftop, Ranch, Neon and Mudline hand the source to a helper.
 for(const [call] of text.matchAll(/(?<!function )\b(?:aimedBurst|roller|magneticSnatch)\(w,[^;]*;/g))for(const [,name] of call.matchAll(/'([^']+)'/g))sources.add(name);
 for(const [,name] of text.matchAll(/(?:slowMissile|pressure)\?\.\(\{id:'([^']+)'/g))sources.add(name);
}
// Built ids: a seeded random pilot who cannot die, in both phases of every encounter.
for(const stage of A.stages.values())for(const phase of stage.phases.keys()){
 const w=new A.World(stage,{phase,seed:7,practice:true}),hazard=w.hazard;w.hazard=function(spec){const h=hazard.call(this,spec);sources.add(h.source);return h;};
 let r=7,input={};
 for(let i=0;i<4000;i++){
  if(i%13===0){r=(r*1103515245+12345)>>>0;input={};for(const [k,key] of ['left','right','up','down','jump','dash','shield'].entries())if((r>>>(k*3+2))%(key==='right'?2:5)===0)input[key]=true;}
  w.player.hp=5;for(const t of w.targets)t.hp=Math.max(t.hp,2);w.step(input);
  if(w.state==='lost'){w.state='playing';w.player.y=300;w.player.vy=0;}else if(w.state!=='playing')break;
 }
}
assert.ok(sources.size>=70,'collected '+sources.size+' sources');
const known=id=>Object.hasOwn(names,id)||kinds.some(([re])=>re.test(id));
assert.deepEqual([...sources].filter(id=>!known(id)).sort(),[],'every hazard source has a name');
assert.deepEqual(Object.keys(names).filter(id=>!sources.has(id)),[],'and no name is left over from a removed attack');
for(const id of sources){const name=failureName(id);assert.ok(/^[A-Za-z][A-Za-z' ]+$/.test(name)&&name!==id,`${id} reads as words: ${name}`);}
// Fallback for an id added later without a name.
assert.equal(failureName('07-somewhere/laser-gate.2'),'laser gate');
for(const none of ['',undefined,null,'42'])assert.equal(failureName(none),'an unknown hazard');
assert.equal(failureName('constructor'),'constructor');
assert.match(rework,/Cause: \$\{failureName\(world\.failure\)\}/,'the knockout screen uses the name');
assert.match(rework,/'Last hit: '\+failureName\(world\.failure\)/,'so does the status line');
console.log('PASS',sources.size,'hazard sources have readable names, with a fallback');
