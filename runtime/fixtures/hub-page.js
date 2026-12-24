/* Shared by the hub fixtures: which SDK they run on, and a page of the game on the SDK's mock hub.
 *
 * The fixtures use the vendored SDK. HUB_SDK_PREVIEW=<folder> points them at another build with
 * `hub-sdk.iife.js` and `hub-mock.iife.js` in it, for example a preview of the next release. The
 * mock comes with SDK 0.17.0 (`dist/hub-mock.iife.js`, tools/vendor-hub-sdk.mjs) and is only ever
 * loaded here: no page of the game names it, so it never ships. */
'use strict';
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const root = path.resolve(__dirname, '../..');
const GAME = 'sproto-arcade';
const dir = process.env.HUB_SDK_PREVIEW ? path.resolve(process.env.HUB_SDK_PREVIEW) : path.join(root, 'vendor/hub-sdk/dist');
const SDK_FILE = path.join(dir, 'hub-sdk.iife.js'), MOCK_FILE = path.join(dir, 'hub-mock.iife.js');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const SCRIPTS = ['story-progress.js', 'hub-link.js'].map((f) => [f, read(f)]);
const FORWARD = /<script>([\s\S]*?)<\/script>/.exec(read('index.html'))[1];
const SITE = 'https://play.hub.test', FOLDER = '/sproto-arcade/';

/** The SDK and its mock, run in this process so that one hub serves many pages; null while the SDK is too old for them. */
function shared() {
  const source = fs.readFileSync(SDK_FILE, 'utf8');
  if (!source.includes('beginHubVisit')) return null;
  // Vendored without its mock: the tests would skip themselves for good, and say that the SDK is too old.
  if (!fs.existsSync(MOCK_FILE)) throw Error(`the hub SDK is here but its mock hub is not: ${MOCK_FILE} (tools/vendor-hub-sdk.mjs copies both)`);
  globalThis.HubSDK = vm.runInThisContext(`${source};HubSDK`, { filename: SDK_FILE });
  globalThis.HubSDKMock = vm.runInThisContext(`${fs.readFileSync(MOCK_FILE, 'utf8')};HubSDKMock`, { filename: MOCK_FILE });
  return { SDK: globalThis.HubSDK, Mock: globalThis.HubSDKMock };
}

/**
 * Opens the game in a tab: index.html's own forward script first, then story mode's hub scripts.
 *   hash        what the hub (or anybody) put behind the address
 *   referrer    where the link was; the hub by default when there is a hash
 *   navigation  what the browser says: navigate, reload or back_forward
 *   tab         an earlier page of the same tab, whose sessionStorage and address go on
 *   story       true opens legacy.html itself, as a reload of the story does
 */
function open(world, hub, { hash = '', search = '', referrer = hash ? 'https://hub.test/' : '', navigation = 'navigate', tab = null, device, story = false, protocol = 'https:', prepare } = {}) {
  const base = tab ? tab.mock.reload(hash) : hub.page(GAME, { hash, search, referrer, ...(device ? { device } : {}) });
  const session = base.visit.session, local = base.env.local;
  let at = { pathname: `${FOLDER}${story ? 'legacy.html' : 'index.html'}`, search: tab && story ? tab.location.search : search, hash }, from = referrer, how = navigation;
  let forwarded = false;
  if (!story) {
    vm.runInNewContext(FORWARD, {
      URLSearchParams, window: {}, sessionStorage: session, document: { referrer },
      performance: { getEntriesByType: () => [{ type: navigation }] },
      location: { hash, replace(url) { forwarded = true; const next = new URL(url, `${SITE}${FOLDER}`); at = { pathname: next.pathname, search: next.search, hash: next.hash }; } },
    }, { filename: 'index.html' });
    // The story sees index.html as the page it came from, in a fresh navigation.
    if (forwarded) { from = `${SITE}${FOLDER}index.html`; how = 'navigate'; } else at.pathname = `${FOLDER}legacy.html`;
  }
  const location = Object.assign(base.visit.location, at, { host: 'play.hub.test', hostname: 'play.hub.test', port: '', protocol, reload: () => { reloads++; } });
  let reloads = 0;
  const url = () => `${location.pathname}${location.search}${location.hash}`;
  const arrived = { name: `${SITE}${url()}`, type: how };
  const listeners = {};
  let sdk = null;
  const real = world.SDK;
  const ctx = vm.createContext({
    console: { log: console.log, warn() {}, error: console.error }, setTimeout, clearTimeout, TextEncoder, TextDecoder, URL, URLSearchParams, Date, JSON, Promise,
    localStorage: local, sessionStorage: session, location, document: { referrer: from }, crypto: globalThis.crypto,
    SPROTO_ARCADE_HUB: { serverUrl: '', serverKey: 'test-key', hubUrl: 'https://hub.test/' },
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
    HubSDK: {
      ...real,
      beginHubVisit: (game, env) => real.beginHubVisit(game, { ...base.visit, referrer: from, navigation: arrived, ...env }),
      hubVisitStarting: (game, hash2, store) => real.hubVisitStarting(game, hash2, store),
      createHubSdk: (env) => (sdk = real.createHubSdk({ ...base.env, hubUrl: env.hubUrl })),
    },
  });
  ctx.window = ctx;
  prepare?.(ctx);
  for (const [f, src] of SCRIPTS) vm.runInContext(src, ctx, { filename: f });
  return {
    mock: base, hub: ctx.ArcadeHub, P: ctx.ArcadeProgress, local, session, location, forwarded, url, left: base.left,
    get sdk() { return sdk; },
    get reloads() { return reloads; },
    fire: (type, event = {}) => (listeners[type] ?? []).forEach((fn) => fn(event)),
  };
}

module.exports = { root, GAME, SDK_FILE, MOCK_FILE, shared, open };
