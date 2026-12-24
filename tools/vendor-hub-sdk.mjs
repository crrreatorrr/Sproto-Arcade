#!/usr/bin/env node
// Vendor @metaverse/hub-sdk into Sproto Arcade.
//   node tools/vendor-hub-sdk.mjs <path-to-metaverse-hub> [--branch <name>] [--allow-unmerged]
// Runs the hub's own scripts/vendor-sdk.mjs (ESM dist, the IIFE at dist/hub-sdk.iife.js,
// package.json, README.md, SOURCE.pin.json and the VENDOR.md header), then checks the IIFE
// against SOURCE.pin.json, rewrites the notes below the VENDOR.md header and refreshes the ?v=
// script keys. Story mode is classic scripts that also run from file://, so the pages load only
// the IIFE (global HubSDK); the ESM files are reference copies and never ship in the web build.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..');
const args = process.argv.slice(2);
const hub = resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--branch') ?? '../metaverse-hub');
const script = join(hub, 'scripts/vendor-sdk.mjs');
if (!existsSync(script)) {
  console.error(`usage: node tools/vendor-hub-sdk.mjs <path-to-metaverse-hub> [--branch <name>] (no scripts/vendor-sdk.mjs in ${hub})`);
  process.exit(2);
}
const branchAt = args.indexOf('--branch');
const branch = branchAt >= 0 ? args[branchAt + 1] : execFileSync('git', ['-C', hub, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' }).trim();
// --with-mock (0.17.0): also dist/hub-mock.iife.js, which the tests need. An older hub ignores it.
// No page loads the mock, so tools/build-web.mjs never ships it. --allow-unmerged is the hub's own: a trial
// from a commit that is not on its main.
const trial = args.filter((a) => a === '--allow-unmerged');
execFileSync(process.execPath, [script, repo, '--branch', branch, '--with-mock', ...trial], { cwd: hub, stdio: 'inherit' });

const outDir = join(repo, 'vendor/hub-sdk');
const pin = JSON.parse(readFileSync(join(outDir, 'SOURCE.pin.json'), 'utf8'));
const bytes = readFileSync(join(outDir, 'dist/hub-sdk.iife.js'));
const hash = createHash('sha256').update(bytes).digest('hex');
if (hash !== pin.iifeSha256) {
  console.error(`iife sha256 ${hash} != SOURCE.pin.json ${pin.iifeSha256}`);
  process.exit(1);
}
if (pin.global !== 'HubSDK' || !bytes.toString('utf8').includes('var HubSDK')) {
  console.error('IIFE does not set global HubSDK');
  process.exit(1);
}

const vendorMd = join(outDir, 'VENDOR.md');
const header = /^# [^\n]*\n\n(?:- [^\n]*\n)+/.exec(readFileSync(vendorMd, 'utf8'))[0];
const notes = `Story mode (\`legacy.html\`) is classic scripts and also runs from \`file://\`, so the pages load one
IIFE, \`dist/hub-sdk.iife.js\`, that sets \`window.HubSDK\`. The bytes are the hub build from
\`scripts/build-sdk-iife.mjs\`, and the sha256 must match \`SOURCE.pin.json\`. The ESM files beside it
are the hub's dist, kept for reference; no page loads them and \`tools/build-web.mjs\` does not ship
them. The same goes for \`dist/hub-mock.iife.js\`, the SDK's mock hub for the tests, and
\`dist/hub-touch.iife.js\`. \`hub-link.js\` calls \`HubSDK.createHubSdk\`, \`coop-net.js\` calls \`HubSDK.realtimeFromSdk\`,
and \`feedback-link.js\` calls \`HubSDK.installFeedback\`. \`legacy.html\` and \`index.html\` pin the
IIFE with \`?v=\` set to the first 12 hex digits of its sha256 (\`node tools/refresh-script-keys.mjs\`).

Re-vendor with \`node tools/vendor-hub-sdk.mjs <path-to-metaverse-hub>\`, which runs the hub's
\`scripts/vendor-sdk.mjs\` and then refreshes the keys. The SDK is copied from its release commit; add
\`--branch main\` when that checkout is on no branch.
${branch === 'main' ? '' : `\nThis copy comes from the hub branch \`${branch}\`, which is not merged to hub main yet. Re-vendor
from hub main after the hub PR merges.\n`}
The SDK drops Relic ids it does not know, so an old bundle hides newer Relics.
`;
writeFileSync(vendorMd, `${header}\n${notes}`);
execFileSync(process.execPath, [join(repo, 'tools/refresh-script-keys.mjs')], { stdio: 'inherit' });
console.log(`vendored hub-sdk ${pin.version} (iife sha256 ${hash}) from ${branch}`);
