/* Trials wording and menu colours that contradicted the game: C-07 the seed note, C-08 a bar that fills with
 * damage was called integrity, C-10 pale text on the pale hover colour and a seed field too narrow for a seed. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||path.join(__dirname,'../..')),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const failures=[],check=(name,f)=>{try{f();}catch(e){failures.push(name+': '+e.message.split('\n')[0]);}};
check('C-07',()=>{
 assert.doesNotMatch(read('rework.js'),/SAME SEED, SAME FIGHT/);
 assert.match(read('rework.js'),/THE SEED DEALS THE WEAPON DROPS, HEARTS AND SHIELDS\. THE ATTACKS STAY THE SAME\./);
 assert.match(read('index.html'),/the attacks do not change with it/);
});
check('C-08',()=>{for(const dir of fs.readdirSync(path.join(root,'stages')))assert.doesNotMatch(read(`stages/${dir}/stage.js`),/hudLabel[^,;]*INTEGRITY/,dir);});
check('C-10',()=>{
 const css=read('pixel-bar.css'),rule=css.match(/\.pixel-bar button\[aria-pressed=true\]:is\(:hover,:focus-visible\):not\(:disabled\),\.pixel-bar :is\(\[data-slot=launch\],\[data-slot=resume\]\) button:is\(:hover,:focus-visible\):not\(:disabled\)\{color:(#\w{6});background:(#\w{6})\}/);
 assert.ok(rule,'the yellow buttons set their own hover and focus colours');
 const light=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(c=>c<=.03928?c/12.92:((c+.055)/1.055)**2.4).reduce((s,c,i)=>s+c*[.2126,.7152,.0722][i],0);
 const [a,b]=[light(rule[1]),light(rule[2])].sort((x,y)=>y-x);assert.ok((a+.05)/(b+.05)>=4.5,'readable contrast');
 assert.match(css,/\.pb-fields input\[type=number\]\{width:9\.5em\}/,'a ten-digit seed fits');
});
assert.deepEqual(failures,[]);
console.log('PASS Trials seed note, damage labels, yellow button hover and seed field');
