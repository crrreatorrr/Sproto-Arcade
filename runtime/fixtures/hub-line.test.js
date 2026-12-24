/* What story mode's hub line (hub-ui.js) says about where progress is kept. The real story-progress.js,
 * hub-link.js, hub-ui.js and SDK bundle run on a page whose storage refuses, fills up or works; only the
 * hub's answers are stand-ins. Runs on the vendored SDK and on any later one. Node only. */
'use strict';
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path'), assert = require('node:assert/strict');
const { root, SDK_FILE } = require('./hub-page.js');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const settle = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };

/** A page element, as far as hub-ui.js needs one. */
const element = () => ({
  hidden: true, text: '',
  addEventListener() {},
  replaceChildren(...parts) { this.text = parts.map((part) => (typeof part === 'string' ? part : part.textContent)).join(''); },
});

/** `storage`: 'works', 'refuses' (reads, never writes) or 'none' (a browser without any). */
async function page(storage, { visit = false, init, story = true, sdk: extra = {} } = {}) {
  const kept = new Map(), elements = {}, disk = { refuses: storage === 'refuses' };
  const localStorage = {
    getItem: (key) => kept.get(key) ?? null,
    setItem(key, value) { if (disk.refuses) throw Error('QuotaExceededError'); kept.set(key, String(value)); },
    removeItem: (key) => kept.delete(key),
  };
  let live = true;
  const sdk = {
    async init() { if (init) return init(); return { playerId: visit ? 'p1' : null, relics: [] }; },
    getSession: () => (visit && live ? { token: 't' } : null),
    async loadSave() { return { data: null, updatedAt: 0 }; },
    async writeSave(data) { return { data, updatedAt: 1 }; },
    async getTicketBalance() { return { balance: 40 }; },
    signIn() {}, exit() {}, ...extra,
  };
  const ctx = vm.createContext({
    console: { log: console.log, warn() {}, error: console.error }, setTimeout, clearTimeout, TextEncoder, TextDecoder, URL, URLSearchParams, crypto: globalThis.crypto,
    localStorage: storage === 'none' ? null : localStorage, sessionStorage: null, location: { host: 'play.hub.test', hostname: 'play.hub.test', pathname: '/legacy.html', protocol: 'https:', port: '', search: '', hash: '' },
    document: { getElementById: (id) => (elements[id] ??= element()), createElement: () => ({ textContent: '' }) },
  });
  ctx.window = ctx;
  vm.runInContext(fs.readFileSync(SDK_FILE, 'utf8') + ';window.HubSDK=HubSDK;', ctx, { filename: 'hub-sdk.iife.js' });
  ctx.HubSDK = { ...ctx.HubSDK, createHubSdk: () => sdk };
  for (const file of ['story-progress.js', 'hub-link.js']) vm.runInContext(read(file), ctx, { filename: file });
  const hub = ctx.ArcadeHub;
  hub.canSignIn = () => true; // the vendored SDK may not know the way yet
  vm.runInContext(read('hub-ui.js'), ctx, { filename: 'hub-ui.js' });
  await hub.ready;
  await settle();
  if (story) hub.recordStory({ flags: { vault_mission: true } }); // what the title screen does (story-dialogue.js)
  return { hub, disk, line: () => elements['hub-status'].text, end: () => { live = false; hub.sessionEnded(); } };
}
const SAVED = /saved on this device|kept in this browser|kept on this device/, REFUSED = /this browser does not keep progress/i;

(async () => {
  { // Storage works: the line it always was.
    const { line } = await page('works');
    assert.equal(line(), 'Not signed in · progress is saved on this device');
  }
  for (const storage of ['refuses', 'none']) { // Storage refuses: never "saved", and what does keep progress.
    const { hub, line } = await page(storage);
    assert.doesNotMatch(line(), SAVED, storage);
    assert.equal(line(), 'Not signed in · this browser does not keep progress · sign in first, and your account keeps it');
    assert.equal(hub.unsaved(), false, 'a page that was only opened has nothing to lose');
    // Signing in leaves this page. What is won on it is nowhere else, so the line must not promise it to the account.
    hub.recordLocalClear(1);
    assert.equal(hub.unsaved(), true, storage);
    assert.equal(line(), 'Not signed in · this browser does not keep progress · what you won here is lost when you leave, also to sign in');
  }
  { // The first refusal can come late (a full disk), and end again: the line follows by itself.
    const { hub, disk, line } = await page('works');
    hub.recordLocalClear(4);
    disk.refuses = true;
    hub.recordStory({ flags: { opening_seen: true } });
    assert.match(line(), REFUSED);
    assert.equal(hub.unsaved(), false, 'the clear itself was still stored');
    hub.recordLocalClear(1);
    assert.match(line(), /what you won here is lost/, 'a clear that was not stored');
    assert.equal(hub.unsaved(), true);
    disk.refuses = false;
    hub.recordLocalClear(2);
    assert.equal(line(), 'Not signed in · progress is saved on this device');
    assert.equal(hub.unsaved(), false);
  }
  for (const [storage, text] of [['works', 'Hub: offline (sign-in failed). Progress is saved on this device.'], ['refuses', 'Hub: offline (sign-in failed). This browser does not keep progress.']]) {
    const { line } = await page(storage, { init: () => Promise.reject(Error('no network')) });
    assert.equal(line(), text, storage);
  }
  { // Signed in, the account keeps it. After the end nothing does.
    const { hub, line, end } = await page('refuses', { visit: true });
    assert.match(line(), /^Hub signed in · progress saves to your account/);
    hub.recordLocalClear(2);
    assert.equal(hub.unsaved(), false, 'on its way to the account');
    await hub.progress.flush();
    end();
    assert.equal(hub.unsaved(), false, 'and still has it after the end');
    hub.recordLocalClear(3);
    assert.equal(hub.unsaved(), true, 'but not what is won from then on');
    assert.equal(hub.state.status, 'ended');
    assert.doesNotMatch(line(), SAVED);
    assert.match(line(), REFUSED);
    const fine = await page('works', { visit: true });
    fine.end();
    assert.match(fine.line(), SAVED, 'and with storage the older words stay');
  }
  { // The session is over, but the hub still takes saves (SDK 0.17.0): the account has them.
    const { hub, line, end } = await page('refuses', { visit: true, sdk: { sessionState: () => ({ status: 'ended', savesContinue: true }) } });
    end();
    hub.recordLocalClear(3);
    assert.doesNotMatch(line(), REFUSED);
    assert.equal(hub.unsaved(), false);
  }
  console.log(JSON.stringify({ status: 'passed', kind: 'hub-line' }));
})().catch((e) => { console.error(e); process.exit(1); });
