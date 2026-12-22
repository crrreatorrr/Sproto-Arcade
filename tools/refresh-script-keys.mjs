#!/usr/bin/env node
// Rewrites every local <script src="file?v=..."> and <link href="file?v=..."> key in every top-level page (index.html,
// legacy.html and the review pages: boss-sheets-review.html, sprotel-review.html,
// controlled-stage-review.html, art-review.html, review-start.html) to the first 12 hex of the
// file's sha256, the rule runtime/fixtures/crash-guard.test.js enforces.
//   node tools/refresh-script-keys.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
for(const page of fs.readdirSync(root).filter(f=>f.endsWith('.html')).sort()){
  const file=path.join(root,page),html=fs.readFileSync(file,'utf8');
  const next=html.replace(/\b(src|href)="([^"?]+)\?v=([0-9a-f]+)"/g,(all,attribute,src)=>{
    const local=path.join(root,src);
    if(!fs.existsSync(local))return all;
    return `${attribute}="${src}?v=${crypto.createHash('sha256').update(fs.readFileSync(local)).digest('hex').slice(0,12)}"`;
  });
  if(next!==html){fs.writeFileSync(file,next);console.log('updated '+page);}
}
