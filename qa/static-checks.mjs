#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const root=path.resolve(process.argv[2]||path.join(path.dirname(fileURLToPath(import.meta.url)),'..'));
const context=vm.createContext({console});
vm.runInContext(fs.readFileSync(path.join(root,'levels.js'),'utf8')+';globalThis.QA_LEVELS=LEVELS;',context);
assert.equal(context.QA_LEVELS.length,14);
assert.equal(new Set(context.QA_LEVELS.map(s=>s.id)).size,14);
let scriptCount=0;
for(const entry of ['index.html','legacy.html']){
 const text=fs.readFileSync(path.join(root,entry),'utf8');
 for(const [,src] of text.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)){
  assert(!/^(https?:)?\/\//.test(src),`${entry} has network script ${src}`);
  assert(fs.existsSync(path.join(root,src.split('?')[0])),`${entry} missing ${src}`);scriptCount++;
 }
 for(const [,href] of text.matchAll(/<link rel="stylesheet" href="([^"]+)"/g))assert(fs.existsSync(path.join(root,href.split('?')[0])),`${entry} missing ${href}`);
}
// A page link must name a page tools/build-web.mjs ships in dist/, or it 404s on the web (ARC-014).
const shipped=JSON.parse(fs.readFileSync(path.join(root,'tools/build-web.mjs'),'utf8').match(/const PAGES=(\[[^\]]*\])/)[1].replace(/'/g,'"'));
let linkCount=0;
for(const entry of shipped){
 for(const [,href] of fs.readFileSync(path.join(root,entry),'utf8').matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)){
  if(/^([a-z]+:|\/\/|#|\/)/i.test(href))continue; // other sites, the hub's absolute paths and in-page anchors
  assert(shipped.includes(href.split(/[?#]/)[0]),`${entry} links ${href}, which the web build does not ship (tools/build-web.mjs PAGES)`);linkCount++;
 }
}
vm.runInContext(fs.readFileSync(path.join(root,'assets.js'),'utf8')+';globalThis.QA_ART=ART;',context);
let assetCount=0;
const missing=[];
function visit(value){
 if(Array.isArray(value)&&typeof value[0]==='string'&&/\.(png|webp|jpg)(\?|$)/.test(value[0])){
  assetCount++;if(!fs.existsSync(path.join(root,value[0].split('?')[0])))missing.push(value[0]);
 }else if(value&&typeof value==='object')for(const child of Object.values(value))visit(child);
}
visit(context.QA_ART);
assert.deepEqual(missing,[],'Missing fighter frames');
console.log(JSON.stringify({status:'passed',stages:context.QA_LEVELS.length,localScriptReferences:scriptCount,shippedPageLinks:linkCount,fighterFrameReferences:assetCount,kind:'static-reference-check'},null,2));
