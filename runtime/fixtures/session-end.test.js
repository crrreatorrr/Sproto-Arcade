/* A hub session that ends mid-visit (hub-link.js on the vendored SDK). Runs the real scripts and
 * the real live SDK; only the Nakama client is a fake server, so a refused token refresh and a
 * closed game session end the visit the way they do in the browser. Node only. */
'use strict';
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const SDK_SOURCE = fs.readFileSync(require('./hub-page.js').SDK_FILE, 'utf8');
const SCRIPTS = ['story-progress.js', 'hub-link.js'].map((f) => [f, fs.readFileSync(path.join(root, f), 'utf8')]);
const plain = (v) => JSON.parse(JSON.stringify(v));
const settle = async (n = 20) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const HOUR = 3_600_000;

function memoryStorage() {
  const items = new Map();
  return { items, getItem: (k) => (items.has(k) ? items.get(k) : null), setItem: (k, v) => { items.set(k, String(v)); }, removeItem: (k) => { items.delete(k); } };
}

/** The hub: game sessions, a ledger keyed by (player, idempotency key) and per-player cloud saves. */
function server() {
  const s = { now: Date.now(), ledger: new Map(), saves: new Map(), closed: new Set(), refuseRefresh: false, sessions: 0 };
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  s.token = (player, sid) => `h.${b64({ uid: player, sub: player, exp: Math.floor((s.now + 2 * HOUR) / 1000), vrs: { sid } })}.s`;
  const who = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
  const Error401 = (ctx) => Object.assign(new ctx.HubSDK.HubSdkError('rpc_failed', 'Auth token invalid', 401), {});
  s.client = (ctx, player) => ({
    async authenticateCustom() {
      const sid = `sid-${++s.sessions}`;
      return { token: s.token(player, sid), refreshToken: `refresh-${sid}`, userId: player };
    },
    async sessionRefresh() {
      if (s.refuseRefresh) throw new ctx.HubSDK.HubSdkError('auth_failed', 'Refresh token expired', 401);
      throw new ctx.HubSDK.HubSdkError('rpc_failed', 'unreachable', 503);
    },
    async rpc(id, body, opts) {
      const t = who(opts.token);
      if (t.exp * 1000 <= s.now) throw Error401(ctx);
      const open = !s.closed.has(t.vrs.sid);
      const refuse = () => { throw new ctx.HubSDK.HubSdkError('session_closed', 'session_closed'); };
      if (id === 'profile.get') return { playerId: t.uid, relics: [], serverTime: s.now };
      if (id === 'save.get') return s.saves.get(t.uid) ?? { data: null, updatedAt: 0 };
      if (id === 'save.put') { const row = { data: plain(body.data), updatedAt: s.now, version: String(s.now) }; s.saves.set(t.uid, row); return row; }
      if (id === 'tickets.balance') { if (!open) refuse(); return { balance: 0 }; }
      if (id === 'tickets.earn' || id === 'session.event') {
        // Like game.earn_tickets: a key already paid replays its answer before the session check.
        const key = `${t.uid}|${body.key}`;
        if (s.ledger.has(key)) return s.ledger.get(key).response;
        if (!open) refuse();
        const response = id === 'tickets.earn' ? { balance: body.amount } : { granted: 'breakwater_coin' };
        s.ledger.set(key, { player: t.uid, id, sid: t.vrs.sid, response });
        return response;
      }
      throw new Error('unexpected rpc ' + id);
    },
  });
  s.paid = (player) => [...s.ledger.values()].filter((r) => r.player === player).map((r) => r.id).sort();
  return s;
}

/** One page load from the hub as `player`, on a browser's storage. */
function page(hub, player, { storage = memoryStorage(), sessionStorage = memoryStorage() } = {}) {
  const listeners = {}, exits = [];
  const ctx = vm.createContext({
    console: { log: console.log, warn() {}, error: console.error }, setTimeout, clearTimeout, TextEncoder, TextDecoder, URL, URLSearchParams, Date, JSON, Promise,
    atob, btoa, localStorage: storage, sessionStorage,
    location: { host: 'localhost', hostname: 'localhost', pathname: '/legacy.html', protocol: 'http:', port: '', search: '', hash: '#t=ticket' },
    crypto: { randomUUID: () => Math.random().toString(36).slice(2) },
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
  });
  ctx.window = ctx;
  vm.runInContext(`${SDK_SOURCE};window.HubSDK=HubSDK;`, ctx, { filename: 'hub-sdk.iife.js' });
  const real = ctx.HubSDK;
  let sdk = null;
  ctx.HubSDK = Object.assign({}, real, {
    createHubSdk: (env) => (sdk = real.createHubSdk({
      ...env, client: hub.client(ctx, player), local: storage, session: sessionStorage, now: () => hub.now,
      readHash: () => ctx.location.hash, writeHash: (h) => { ctx.location.hash = h; }, assign: (url) => exits.push(url),
      releasePointer() {}, clearBeforeUnload() {},
    })),
  });
  ctx.HubSDK.HubSdkError = real.HubSdkError;
  for (const [f, src] of SCRIPTS) vm.runInContext(src, ctx, { filename: f });
  return { hub: ctx.ArcadeHub, storage, sessionStorage, exits, get sdk() { return sdk; } };
}

const clear = (p, level) => { p.hub.recordLocalClear(level); p.hub.reportHubClear(level, false, null); };
const queued = (storage, player) => JSON.parse(storage.getItem('sproto-arcade-hub-pending-v1:' + player) ?? '[]').map((r) => r.type);

const cases = {
  // The 2 h token lapsed and its refresh is refused: the SDK ends the session on the next call.
  async 'refused refresh'() {
    const s = server(), a = page(s, 'p1');
    await a.hub.ready; await settle();
    assert.equal(a.hub.state.status, 'online');
    s.now += 3 * HOUR; s.refuseRefresh = true;
    clear(a, 0); await settle();
    assert.equal(a.hub.sdk.getSession(), null, 'the SDK reports the session gone');
    assert.equal(a.hub.state.status, 'ended', 'the page knows the session ended');
    assert.equal(a.hub.sessionEnded(), true);
    clear(a, 2); await settle();
    assert.deepEqual(queued(a.storage, 'p1'), ['relic', 'tickets', 'tickets'], 'clears after the end are kept for p1');
    assert.equal(a.hub.state.lastClear.status, 'queued', 'the clear screen says kept, not paid');
    assert.deepEqual(s.paid('p1'), [], 'nothing is faked as paid');
    a.hub.exit();
    assert.equal(a.exits.length, 1, 'Return to hub still works');

    // Another account in the same browser gets none of it.
    s.refuseRefresh = false;
    const b = page(s, 'p2', { storage: a.storage });
    await b.hub.ready; await settle();
    assert.deepEqual(s.paid('p2'), [], "p2 is never sent p1's clears");
    assert.deepEqual(queued(a.storage, 'p1'), ['relic', 'tickets', 'tickets']);

    // p1 comes back from the hub: everything is sent once.
    const again = page(s, 'p1', { storage: a.storage });
    await again.hub.ready; await settle();
    assert.deepEqual(s.paid('p1'), ['session.event', 'tickets.earn', 'tickets.earn']);
    assert.deepEqual(queued(a.storage, 'p1'), []);
    assert.deepEqual(plain(s.saves.get('p1').data.cleared), [0, 2], 'the cleared levels reach the cloud save too');
    const fourth = page(s, 'p1', { storage: a.storage });
    await fourth.hub.ready; await settle();
    assert.equal(s.paid('p1').length, 3, 'a further visit pays nothing twice');
  },
  // The server closed the game session (a newer portal, or its lease ran out) while the token is
  // still good: the SDK keeps reporting a session, but the hub refuses with session_closed.
  async 'closed game session'() {
    const s = server(), a = page(s, 'p1');
    await a.hub.ready; await settle();
    s.closed.add('sid-1');
    clear(a, 2); await settle();
    assert.equal(a.hub.state.status, 'ended');
    clear(a, 3); await settle();
    assert.deepEqual(queued(a.storage, 'p1'), ['tickets', 'tickets']);
    assert.deepEqual(s.paid('p1'), []);
    a.hub.exit();
    assert.equal(a.exits.length, 1);
    const again = page(s, 'p1', { storage: a.storage });
    await again.hub.ready; await settle();
    assert.deepEqual(s.paid('p1'), ['tickets.earn', 'tickets.earn']);
  },
  // Only the progress save reaches the server first: its refusal is enough to notice.
  async 'noticed by the progress save'() {
    const s = server(), a = page(s, 'p1');
    await a.hub.ready; await settle();
    s.now += 3 * HOUR; s.refuseRefresh = true;
    a.hub.recordLocalClear(1);
    await a.hub.progress.flush(); await settle();
    assert.equal(a.hub.state.status, 'ended');
  },
  // A network failure is not an ended session.
  async 'refresh unreachable'() {
    const s = server(), a = page(s, 'p1');
    await a.hub.ready; await settle();
    s.now += 3 * HOUR;
    clear(a, 2); await settle();
    assert.equal(a.hub.state.status, 'online');
    assert.deepEqual(queued(a.storage, 'p1'), ['tickets']);
  },
};

(async () => {
  const failed = [];
  for (const [name, run] of Object.entries(cases)) {
    try { await run(); console.log('ok ' + name); } catch (e) { failed.push(name); console.error('FAIL ' + name + ': ' + e.message); }
  }
  if (failed.length) process.exitCode = 1;
  else console.log('PASS an ended session is shown, its clears are kept for that account and paid once');
  process.exit(process.exitCode || 0);
})();
