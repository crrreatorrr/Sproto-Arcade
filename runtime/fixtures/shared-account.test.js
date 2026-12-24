/* One account for the hub and this game (SDK 0.17.0): signing in from here, how a visit begins and
 * ends, rewards that wait, the one-time import and The Remote. The real pages' scripts and the real
 * SDK run against the SDK's own mock hub (runtime/fixtures/hub-page.js).
 *
 * Skips itself while the vendored SDK is older, and starts by itself once 0.17.0 is vendored. Before
 * that: HUB_SDK_PREVIEW=<folder with hub-sdk.iife.js and hub-mock.iife.js> node runtime/fixtures/shared-account.test.js
 * A name (or part of one) as an argument runs only those cases. Node only. */
'use strict';
const assert = require('node:assert/strict');
const { GAME, shared, open: openPage } = require('./hub-page.js');
const world = shared();
if (!world) {
  console.log(JSON.stringify({ status: 'skipped', kind: 'shared-account', reason: 'the vendored hub SDK is older than 0.17.0' }));
  process.exit(0);
}
const HOUR = 3_600_000, KEY = 'sproto-arcade-story-v1', PENDING = 'sproto-arcade-hub-pending-v1:';
const plain = (v) => JSON.parse(JSON.stringify(v));
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const until = async (what, test, ms = 7000) => {
  for (const end = Date.now() + ms; Date.now() < end;) { if (test()) return; await new Promise((r) => setTimeout(r, 5)); }
  assert.fail('waited in vain: ' + what);
};
const stored = (page, key) => JSON.parse(page.local.getItem(key) ?? 'null');
const story = { flags: { got_remote: true, remote_part_dave: true, remote_part_alpha: true }, relics: ['the_remote'], lastIntro: { dave: 3 } };

function newHub(options = {}) {
  let now = Date.UTC(2026, 11, 23, 12);
  const hub = world.Mock.createMockHub({ player: { id: 'kenji', name: 'kenji' }, now: () => now, ...options });
  hub.pass = (ms) => { now += ms; };
  return hub;
}
/** Every reward call the hub got, as [rpc, key, body without the key]. */
const rewards = (hub, rpc) => hub.calls(rpc).map((call) => call.body);
const keys = (hub, rpc) => rewards(hub, rpc).map((body) => body.key);
const open = (hub, options) => openPage(world, hub, options);
async function visit(hub, options = {}) {
  const page = open(hub, { hash: await hub.enter(GAME, options.player ? { player: options.player } : {}), ...options });
  await page.hub.ready;
  await settle();
  return page;
}
const clear = (page, level, god = false) => { page.hub.recordLocalClear(level); page.hub.reportHubClear(level, god, null); };
/** Play in this browser before any sign-in. */
async function playOffline(hub, levels, extra) {
  const page = open(hub, {});
  await page.hub.ready;
  for (const level of levels) page.hub.recordLocalClear(level);
  if (extra) page.hub.recordStory(extra);
  return page;
}

const cases = {
  // ------------------------------------------------------------ how a visit begins
  async 'sign in from the game and come back to the same address'() {
    const hub = newHub();
    const page = open(hub, { search: '?level=3', story: true });
    await page.hub.ready;
    assert.equal(page.hub.state.status, 'offline');
    assert.equal(page.hub.canSignIn(), true);
    page.hub.signIn();
    assert.match(page.left(), /^https:\/\/hub\.test\/#signin=sproto-arcade&state=[\w-]{43}$/, 'only the game and a random state go to the hub');
    const back = open(hub, { tab: page, hash: await hub.signIn(page.left()) });
    assert.equal(back.forwarded, true, 'index.html sends the ticket on to the story');
    assert.equal(back.location.search, '?level=3', 'the address the player left is back before anything else reads it');
    await back.hub.ready;
    assert.equal(back.hub.state.status, 'online');
    assert.deepEqual(plain(back.hub.state.account), { name: 'kenji', guest: false });
    assert.equal(back.location.hash, '', 'neither ticket nor state is left in the address');
    assert.equal(back.session.getItem('hub:sproto-arcade:signin'), null);
    const reload = open(hub, { tab: back, story: true, navigation: 'reload' });
    await reload.hub.ready;
    assert.equal(reload.hub.state.status, 'online', 'a reload goes on with the session');
  },
  async 'cancelled sign-in'() {
    const hub = newHub();
    const page = open(hub, { search: '?level=3', story: true });
    await page.hub.ready;
    page.hub.recordLocalClear(1);
    page.hub.signIn();
    const back = open(hub, { tab: page, hash: await hub.signIn(page.left(), { cancel: true }) });
    assert.equal(back.forwarded, true, 'index.html forwards #signin=cancelled too');
    await back.hub.ready;
    assert.equal(back.hub.state.status, 'offline');
    assert.equal(back.url(), '/sproto-arcade/legacy.html?level=3');
    assert.equal(back.hub.state.message, 'Sign-in cancelled.');
    assert.deepEqual(plain(back.hub.state.save.cleared), [1], 'play goes on with the progress of this browser');
  },
  async 'back from the hub out of the browser cache'() {
    const hub = newHub(), page = open(hub, { story: true });
    await page.hub.ready;
    page.fire('pageshow', { persisted: true });
    assert.equal(page.reloads, 0, 'as always, without a sign-in on the way');
    page.hub.signIn();
    page.fire('pageshow', { persisted: false });
    assert.equal(page.reloads, 0);
    page.fire('pageshow', { persisted: true });
    assert.equal(page.reloads, 1);
  },
  async 'cancelled while a session is open'() {
    const hub = newHub({ player: { id: 'guest-1', guest: true } });
    const page = await visit(hub);
    assert.deepEqual(plain(page.hub.state.account.guest), true);
    page.hub.signIn();
    const back = open(hub, { tab: page, hash: await hub.signIn(page.left(), { cancel: true }) });
    await back.hub.ready;
    assert.equal(back.hub.state.status, 'online', 'a guest who presses Back goes on with the visit');
  },
  async 'a ticket from another site is not used'() {
    const hub = newHub();
    const page = open(hub, { hash: await hub.enter(GAME), referrer: 'https://evil.test/' });
    await page.hub.ready;
    assert.equal(page.hub.state.status, 'offline');
    assert.equal(page.location.hash, '');
    assert.match(page.hub.state.message, /did not come from the hub/);
  },
  async 'where the visit came from survives the forward, once'() {
    const KEPT = 'hub:sproto-arcade:referrer', hub = newHub();
    await playOffline(hub, [1]);
    const verified = await visit(hub);
    assert.equal(verified.session.getItem(KEPT), null, 'read once and removed');
    await until('the import question', () => verified.hub.state.importOffer);
    // The browser reloaded index.html: the referrer still says hub, the ticket may be anybody's.
    const reloaded = await visit(hub, { navigation: 'reload' });
    await settle(60);
    assert.equal(reloaded.hub.state.status, 'online');
    assert.equal(reloaded.hub.state.importOffer, null, 'an unproven visit is never asked to import');
    const hidden = await visit(hub, { referrer: '' });
    await settle(60);
    assert.equal(hidden.hub.state.importOffer, null);
    // Left over from an earlier forward, then another site opens the story itself in this tab.
    const tab = open(hub, {});
    await tab.hub.ready;
    tab.session.setItem(KEPT, 'https://hub.test/');
    const evil = open(hub, { tab, story: true, hash: await hub.enter(GAME), referrer: 'https://evil.test/' });
    await evil.hub.ready;
    assert.equal(evil.hub.state.status, 'offline', 'the old referrer does not vouch for a new page');
    assert.equal(evil.session.getItem(KEPT), null);
  },
  async 'a page opened from disk stays as it is'() {
    const hub = newHub();
    const page = open(hub, { protocol: 'file:', story: true });
    await page.hub.ready;
    assert.equal(page.hub.canSignIn(), false, 'no Sign in without a web address to come back to');
    page.hub.signIn();
    assert.equal(page.left(), null);
    clear(page, 0);
    page.hub.atMenu();
    await settle();
    assert.equal(page.hub.state.status, 'offline');
    assert.equal(page.hub.state.message + page.hub.state.goal, '');
    assert.equal(page.hub.state.importOffer, null);
    assert.equal(page.hub.state.lastClear, null);
    assert.equal(hub.calls().length, 0, 'nothing is requested');
    assert.deepEqual([...Object.keys(plain(stored(page, KEY)))].sort(), ['cleared', 'unlocked', 'updatedAt', 'v']);
  },

  // ------------------------------------------------------------ how a session ends
  async 'every way a session can end'() {
    const ends = {
      expired: { end: async (hub) => hub.pass(6 * HOUR + 1000), saves: true },
      superseded: { end: async (hub) => { await hub.enter('nobu'); }, saves: true },
      closed: { end: async (hub, page) => { await page.sdk.rpc('session.close'); }, saves: true },
      signed_out: { end: async (hub) => { await hub.plaza().rpc('account.sign_out'); }, saves: false },
    };
    for (const [reason, { end, saves }] of Object.entries(ends)) {
      const hub = newHub(), page = await visit(hub);
      clear(page, 1);
      await settle();
      assert.equal(hub.player().tickets[GAME], 20, reason);
      await end(hub, page);
      clear(page, 2); // the hub's refusal of this one is how the page finds out
      await until(reason + ' is noticed', () => page.sdk.sessionState().status === 'ended');
      await settle();
      assert.equal(page.sdk.sessionState().reason, reason);
      assert.equal(page.hub.state.status, 'ended', reason);
      assert.equal(page.hub.connected(), false, reason + ': nothing is earned now, whatever getSession() says');
      assert.equal(page.hub.sessionEnded(), true);
      assert.equal(page.hub.state.lastClear.status, 'queued', reason + ': kept, not paid');
      assert.equal(page.hub.endedText(), world.SDK.SESSION_ENDED_TEXT[saves ? 'saved' : 'device'], reason);
      assert.equal(page.hub.canSignIn(), true);
      // Play on. The progress stays the account's, and never lands in the browser's own save.
      clear(page, 3);
      await settle();
      assert.equal(page.hub.progress.owner().kind, 'account', reason);
      assert.equal(stored(page, KEY), null, reason + ': the device save is untouched');
      const waiting = stored(page, PENDING + 'kenji');
      assert.deepEqual(waiting.map((row) => row.level), [2, 3]);
      if (reason === 'expired') {
        // A reload within the ended session: saves go on, nothing is sent, nothing is lost.
        const same = open(hub, { tab: page, story: true, navigation: 'reload' });
        await same.hub.ready;
        await settle();
        assert.equal(same.hub.state.status, 'ended');
        assert.equal(same.hub.progress.owner().kind, 'account');
        assert.deepEqual(stored(same, PENDING + 'kenji').map((row) => row.key), waiting.map((row) => row.key));
      }
      // Sign in again from here: all of it is there and each reward is paid once, under its first key.
      page.hub.signIn();
      const back = open(hub, { tab: page, hash: await hub.signIn(page.left()) });
      await back.hub.ready;
      await settle();
      assert.equal(back.hub.state.status, 'online', reason);
      assert.deepEqual(plain(back.hub.state.save.cleared), [1, 2, 3], reason);
      assert.deepEqual(plain(hub.player().save(GAME).data.cleared), [1, 2, 3], reason + ': and in the cloud');
      assert.equal(hub.player().tickets[GAME], 60, reason + ': 3 clears, 60 Tickets');
      assert.equal(new Set(keys(hub, 'tickets.earn')).size, 3);
      assert.equal(stored(back, PENDING + 'kenji'), null);
      assert.equal(back.hub.state.tickets, 60, 'the balance is the one of now');
    }
  },
  async 'the end is shown without any call of the game'() {
    const hub = newHub(), page = await visit(hub);
    await hub.plaza().rpc('account.sign_out');
    await page.sdk.rpc('profile.get').catch(() => {}); // what the SDK does by itself when the page is shown again
    await until('the end', () => page.hub.state.status === 'ended');
    assert.equal(page.hub.endedText(), world.SDK.SESSION_ENDED_TEXT.device);
  },
  async 'saved is said only when the save arrived'() {
    const hub = newHub(), page = await visit(hub);
    hub.pass(6 * HOUR + 1000);
    hub.fail('save.put', 'offline', 1);
    clear(page, 2);
    await until('the end', () => page.hub.state.status === 'ended');
    await until('the failed save', () => page.hub.progress.sync() === 'offline');
    assert.equal(page.hub.endedText(), world.SDK.SESSION_ENDED_TEXT.device);
    await until('the save', () => page.hub.progress.sync() === 'synced', 12000);
    assert.equal(page.hub.endedText(), world.SDK.SESSION_ENDED_TEXT.saved);
  },
  async 'a page that loads after a sign-out says so in its own words'() {
    // The released SDK has a third text and `atLoad`; an earlier preview gets them here.
    const loaded = 'loaded after a sign-out';
    const as = (atLoad) => (ctx) => {
      const make = ctx.HubSDK.createHubSdk;
      ctx.HubSDK.SESSION_ENDED_TEXT = { ...world.SDK.SESSION_ENDED_TEXT, loaded };
      ctx.HubSDK.createHubSdk = (env) => {
        const sdk = make(env), now = sdk.sessionState;
        return Object.assign(sdk, { sessionState: () => { const state = now.call(sdk); return state.status === 'ended' ? { ...state, atLoad } : state; } });
      };
    };
    const hub = newHub(), page = await visit(hub, { prepare: as(false) });
    assert.equal(page.sdk.sessionState().status, 'live');
    await hub.plaza().rpc('account.sign_out');
    await page.sdk.rpc('profile.get').catch(() => {});
    await until('the end', () => page.hub.state.status === 'ended');
    assert.equal(page.hub.endedText(), world.SDK.SESSION_ENDED_TEXT.device, 'an open page: signing in brings it all to the account');
    const again = open(hub, { tab: page, story: true, navigation: 'reload', prepare: as(true) });
    await again.hub.ready;
    assert.equal(again.hub.state.status, 'offline', 'the player has been told: from here on simply not signed in');
    const unaware = await visit(hub);
    await hub.plaza().rpc('account.sign_out');
    const next = open(hub, { tab: unaware, story: true, navigation: 'reload', prepare: as(true) });
    await next.hub.ready;
    assert.equal(next.hub.state.status, 'ended');
    assert.equal(next.hub.endedText(), loaded);
  },
  async 'a page that loads after a sign-out'() {
    const hub = newHub();
    await playOffline(hub, [4]);
    const before = await visit(hub);
    clear(before, 1);
    await settle();
    await hub.plaza().rpc('account.sign_out');
    const page = open(hub, { tab: before, story: true, navigation: 'reload' });
    await page.hub.ready;
    assert.equal(page.hub.state.status, 'ended');
    assert.equal(page.hub.endedText(), world.SDK.SESSION_ENDED_TEXT.loaded ?? world.SDK.SESSION_ENDED_TEXT.device);
    assert.equal(page.hub.sessionEnded(), false, 'this page never had a session, so it says nothing about Tickets');
    assert.deepEqual(plain(page.hub.state.save.cleared), [4], "the browser's own progress, never the last player's");
    const calls = hub.calls('tickets.earn').length;
    clear(page, 2);
    await settle();
    assert.equal(page.hub.state.lastClear, null);
    assert.equal(hub.calls('tickets.earn').length, calls);
    assert.deepEqual(stored(page, KEY).cleared, [2, 4]);
    assert.equal(stored(page, PENDING + 'kenji'), null, 'nothing is queued for a player who is not here');
  },

  // ------------------------------------------------------------ rewards that wait
  async 'the old queue is sent exactly once, with its old keys'() {
    const rows = [
      { type: 'relic', boss: 'bront', key: 'arcade.boss_defeated:bront:old-1', replay: { schema: 1, inputs: 'x' } },
      { type: 'tickets', amount: 20, level: 0, key: 'arcade:clear:0:old-2' },
      { type: 'tickets', amount: 20, level: 5, key: 'arcade:clear:5:old-3' },
    ];
    const hub = newHub(), first = open(hub, {});
    first.local.setItem(PENDING + 'kenji', JSON.stringify(rows));
    first.local.setItem(PENDING + 'mika', JSON.stringify([{ type: 'tickets', amount: 20, level: 1, key: 'arcade:clear:1:hers' }]));
    await first.hub.ready;
    clear(first, 7);
    assert.equal(hub.calls().length, 0, 'nothing goes out without a sign-in');
    const page = await visit(hub);
    assert.deepEqual(rewards(hub, 'session.event'), [{ eventId: 'arcade.boss_defeated', data: { boss: 'bront', replay: { schema: 1, inputs: 'x' } }, key: rows[0].key }]);
    assert.deepEqual(rewards(hub, 'tickets.earn'), rows.slice(1).map((r) => ({ amount: 20, reason: 'arcade_clear', key: r.key })));
    assert.equal(hub.player().tickets[GAME], 40);
    assert.deepEqual([...hub.player().relics], ['breakwater_coin']);
    assert.equal(page.local.getItem(PENDING + 'kenji'), null, 'the queue is gone');
    await visit(hub);
    open(hub, { tab: page, story: true, navigation: 'reload' });
    await settle();
    assert.equal(hub.calls('tickets.earn').length + hub.calls('session.event').length, 3, 'later visits and reloads send nothing more');
    assert.equal(JSON.parse(page.local.getItem(PENDING + 'mika')).length, 1, "another player's rows wait for that player");
    await visit(hub, { player: 'mika' });
    assert.equal(hub.player('mika').tickets[GAME], 20);
    assert.equal(hub.player().tickets[GAME], 40);
  },
  async 'an old row whose answer is lost is paid once'() {
    for (const how of ['lost_answer', 'offline', 'timeout']) {
      const hub = newHub(), first = open(hub, {});
      first.local.setItem(PENDING + 'kenji', JSON.stringify([{ type: 'tickets', amount: 20, level: 5, key: 'arcade:clear:5:old' }]));
      hub.fail('tickets.earn', how, 1);
      const page = await visit(hub);
      assert.equal(stored(page, PENDING + 'kenji').length, 1, how + ': no answer, so the row stays');
      page.hub.atMenu();
      await settle();
      assert.equal(hub.player().tickets[GAME], 20, how);
      assert.deepEqual([...new Set(keys(hub, 'tickets.earn'))], ['arcade:clear:5:old']);
      assert.equal(page.local.getItem(PENDING + 'kenji'), null);
      const next = await visit(hub);
      assert.equal(hub.player().tickets[GAME], 20, how + ': a later visit pays nothing more');
      assert.equal(next.hub.state.tickets, 20);
    }
  },
  async 'a repeated answer does not bring back an old balance'() {
    const hub = newHub(), first = await visit(hub);
    hub.fail('tickets.earn', 'lost_answer', 1);
    clear(first, 2);
    await settle();
    assert.equal(stored(first, PENDING + 'kenji').length, 1);
    hub.player().tickets[GAME] = 150; // earned on another device since then
    const page = await visit(hub);
    assert.equal(page.hub.state.tickets, 150, 'the balance of now, not the one in the kept answer');
    assert.equal(page.local.getItem(PENDING + 'kenji'), null);
  },
  async 'a clear over the cap of this visit is paid on the next one'() {
    const hub = newHub(), page = await visit(hub);
    for (let level = 0; level < 12; level++) clear(page, level);
    await settle(80);
    assert.equal(hub.player().tickets[GAME], 200, 'the cap of one visit');
    assert.equal(page.hub.state.lastClear.status, 'next_visit');
    assert.match(page.hub.state.message, /kept and sent on your next visit/);
    assert.equal(stored(page, PENDING + 'kenji').length, 2);
    await visit(hub);
    await settle();
    assert.equal(hub.player().tickets[GAME], 240);
    assert.equal(page.local.getItem(PENDING + 'kenji'), null);
  },

  // ------------------------------------------------------------ the one-time import
  async 'import after a yes'() {
    const hub = newHub();
    hub.player().save(GAME, { v: 2, cleared: [0, 7], unlocked: [], updatedAt: 5, best: { 0: { ticks: 4000, hits: 0, rank: 'S' } }, story: { lastIntro: { dave: 1 } } });
    const device = await playOffline(hub, [0, 1, 5], { flags: { vault_mission: true, woke_redkev: true }, lastIntro: { dave: 6 } });
    device.hub.recordBest(0, { ticks: 9000, hits: 4, rank: 'B' });
    device.hub.recordBest(1, { ticks: 5000, hits: 1, rank: 'A' });
    const own = device.local.getItem(KEY);
    const page = await visit(hub);
    await until('the question', () => page.hub.state.importOffer);
    assert.deepEqual(plain(page.hub.state.importOffer), { accountName: 'kenji', summary: ['2 levels', '2 Sprotos', '1 best result', 'story progress'] });
    assert.deepEqual(plain(page.hub.state.save.cleared), [0, 7], 'nothing moves before the answer');
    const events = hub.calls('session.event').length + hub.calls('tickets.earn').length;
    assert.equal(await page.hub.answerImport('accept'), world.SDK.IMPORT_TEXT.imported);
    const cloud = plain(hub.player().save(GAME).data);
    assert.deepEqual(cloud.cleared, [0, 1, 5, 7]);
    assert.deepEqual(cloud.unlocked, ['morelight', 'sproto831']);
    assert.deepEqual(cloud.best, { 0: { ticks: 4000, hits: 0, rank: 'S' }, 1: { ticks: 5000, hits: 1, rank: 'A' } });
    assert.deepEqual(cloud.story, { flags: { vault_mission: true, woke_redkev: true }, lastIntro: { dave: 1 } }, "the account's own place in the story");
    assert.equal(page.local.getItem(KEY), own, 'the device copy is never changed');
    assert.equal(hub.calls('session.event').length + hub.calls('tickets.earn').length, events, 'an import earns nothing');
    // More play in this browser later: the account has had its one import.
    const later = await playOffline(hub, [9]);
    const again = await visit(hub);
    await settle(60);
    assert.equal(again.hub.state.importOffer, null);
    assert.deepEqual(plain(again.hub.state.save.cleared), [0, 1, 5, 7]);
    assert.ok(stored(later, KEY).cleared.includes(9));
  },
  async 'a page that was only opened, or one start, is nothing to add'() {
    const hub = newHub();
    for (const flags of [{ vault_mission: true }, { vault_mission: true, opening_seen: true, continues: 1 }]) { // what story-dialogue.js notes by itself
      await playOffline(hub, [], { flags });
      const page = await visit(hub);
      await settle(60);
      assert.equal(page.hub.state.importOffer, null, JSON.stringify(flags));
    }
    // The account's one import is still there for the first thing that is worth it.
    await playOffline(hub, [1]);
    const page = await visit(hub);
    await until('the question', () => page.hub.state.importOffer);
    assert.deepEqual(plain(page.hub.state.importOffer.summary), ['1 level', '1 Sproto']);
    assert.equal(await page.hub.answerImport('accept'), world.SDK.IMPORT_TEXT.imported);
    assert.deepEqual(plain(hub.player().save(GAME).data.story.flags), { opening_seen: true, vault_mission: true, continues: 1 });
  },
  async 'the question waits until the save is in the cloud'() {
    const hub = newHub();
    await playOffline(hub, [1]);
    hub.fail('save.put', 'offline', 1);
    const page = open(hub, { hash: await hub.enter(GAME) });
    page.hub.recordStory({ flags: { opening_seen: true } }); // what the title menu does while the page signs in
    await page.hub.ready;
    await settle();
    assert.equal(page.hub.state.importOffer, null);
    await until('the question, without going to a menu again', () => page.hub.state.importOffer, 12000);
    assert.deepEqual(plain(hub.player().save(GAME).data.story.flags), { opening_seen: true });
  },
  async 'Not mine, later, and nobody to ask'() {
    const hub = newHub();
    await playOffline(hub, [1]);
    const later = await visit(hub);
    await until('the question', () => later.hub.state.importOffer);
    assert.equal(await later.hub.answerImport('later'), '');
    assert.equal(later.hub.state.importOffer, null);
    later.hub.atMenu();
    await settle(60);
    assert.equal(later.hub.state.importOffer, null, 'not twice in one visit');
    const next = await visit(hub);
    await until('the question comes back', () => next.hub.state.importOffer);
    assert.match(await next.hub.answerImport('decline'), /will not ask you again/);
    assert.deepEqual(plain(next.hub.state.save.cleared), []);
    const after = await visit(hub);
    await settle(60);
    assert.equal(after.hub.state.importOffer, null, 'Not mine is remembered here');
    const guests = newHub({ player: { id: 'g', guest: true } });
    await playOffline(guests, [1]);
    const guest = await visit(guests);
    await settle(60);
    assert.equal(guest.hub.state.importOffer, null, 'a guest is never asked');
    const empty = newHub(), nothing = await visit(empty);
    await settle(60);
    assert.equal(nothing.hub.state.importOffer, null, 'nothing to add, nothing to ask');
  },
  async 'an import the hub has not confirmed is not called done'() {
    const hub = newHub();
    await playOffline(hub, [1]);
    const page = await visit(hub);
    await until('the question', () => page.hub.state.importOffer);
    hub.fail('save.put', 'offline', 1);
    assert.equal(await page.hub.answerImport('accept'), world.SDK.IMPORT_TEXT.pending);
    const next = await visit(hub);
    await settle(60);
    assert.deepEqual(plain(next.hub.state.save.cleared), [1]);
    assert.deepEqual(plain(hub.player().save(GAME).data.cleared), [1], 'the next visit finishes it');
    assert.equal(next.hub.state.importOffer, null, 'without asking again');
  },

  // ------------------------------------------------------------ The Remote
  async 'The Remote: a new clear'() {
    const hub = newHub(), page = await visit(hub);
    assert.equal(hub.calls('session.event').length, 0);
    page.hub.recordStory(story);
    await until('the item', () => /^You earned The Remote\./.test(page.hub.state.goal));
    assert.ok(hub.player().items.includes('arc_the_remote'));
    const [event] = rewards(hub, 'session.event');
    assert.equal(event.eventId, 'arcade.campaign_complete');
    assert.deepEqual(event.data, { parts: 2, complete: true });
    // The same again, at every menu and in the next visit and after a reload: nothing more is sent.
    page.hub.recordStory(story);
    page.hub.atMenu();
    await settle(60);
    await page.hub.progress.flush();
    const reload = open(hub, { tab: page, story: true, navigation: 'reload' });
    await reload.hub.ready;
    await settle(60);
    const next = await visit(hub);
    await settle(60);
    assert.equal(hub.calls('session.event').length, 1);
    assert.equal(next.hub.state.goal + reload.hub.state.goal, '', 'an item owned before is no news');
  },
  async 'The Remote: a story finished before, also in god mode'() {
    const hub = newHub();
    hub.player().save(GAME, { v: 2, cleared: [11], unlocked: [], updatedAt: 5, story });
    const page = await visit(hub);
    await until('the item', () => page.hub.state.goal.startsWith('You earned'));
    clear(page, 11, true);
    await settle();
    assert.equal(hub.calls('session.event').length, 1);
    assert.equal('godMode' in rewards(hub, 'session.event')[0], false);
  },
  async 'The Remote: a lost answer'() {
    const hub = newHub(), page = await visit(hub);
    hub.fail('session.event', 'offline', 1);
    hub.fail('inventory.get', 'offline', 2);
    page.hub.recordStory(story);
    await until('the page says that it is open', () => /has not confirmed it yet/.test(page.hub.state.goal), 9000);
    assert.equal(hub.player().items.includes('arc_the_remote'), false);
    page.hub.recordStory({ flags: { remote_part_goldie: true } }); // the save moves on, the report does not
    page.hub.atMenu();
    await until('the next menu confirms it', () => page.hub.state.goal.startsWith('You earned'));
    const sent = rewards(hub, 'session.event').map((body) => JSON.stringify(body));
    assert.equal(new Set(sent).size, 1, 'the same key with the same data');
    assert.ok(hub.player().items.includes('arc_the_remote'));
    // The hub did the work and the answer got lost: the inventory tells.
    const hub2 = newHub(), page2 = await visit(hub2);
    hub2.fail('session.event', 'lost_answer', 1);
    page2.hub.recordStory(story);
    await until('the item', () => page2.hub.state.goal.startsWith('You earned'));
  },
  async 'The Remote: won, and the page could not say so'() {
    // The hub gave the item, but its inventory did not answer; or the player left before it was asked.
    const hub = newHub(), page = await visit(hub);
    hub.fail('inventory.get', 'offline', 2);
    page.hub.recordStory(story);
    await until('the page says that it is open', () => /has not confirmed it yet/.test(page.hub.state.goal), 9000);
    assert.ok(hub.player().items.includes('arc_the_remote'));
    hub.player('mika').save(GAME, { v: 2, cleared: [11], unlocked: [], updatedAt: 5, story });
    hub.player('mika').give('arc_the_remote');
    const hers = await visit(hub, { player: 'mika' });
    await settle(60);
    assert.equal(hers.hub.state.goal, '', 'an account that owned it before hears nothing of that');
    const next = await visit(hub);
    await until('the news', () => next.hub.state.goal.startsWith('You earned'));
    const after = await visit(hub);
    await settle(60);
    assert.equal(after.hub.state.goal, '', 'once');
    assert.equal(hub.calls('session.event').length, 1, 'and nothing is reported again');
    const hub2 = newHub(), left = await visit(hub2);
    left.sdk.getInventory = () => new Promise(() => {});
    left.hub.recordStory(story);
    await until('the item', () => hub2.player().items.includes('arc_the_remote'));
    const later = await visit(hub2);
    await until('the news', () => later.hub.state.goal.startsWith('You earned'));
  },
  async 'The Remote: won by a report that waited for this page'() {
    // The SDK sends it while init runs, so the item is in init().items at once. The released SDK
    // also names it in init().newItems; an earlier preview gets that here.
    const hub = newHub();
    hub.player().save(GAME, { v: 2, cleared: [11], unlocked: [], updatedAt: 5, story });
    hub.player().give('arc_the_remote');
    const prepare = (ctx) => {
      const make = ctx.HubSDK.createHubSdk;
      ctx.HubSDK.createHubSdk = (env) => {
        const sdk = make(env), init = sdk.init;
        return Object.assign(sdk, { init: async (game) => ({ ...(await init.call(sdk, game)), newItems: ['arc_the_remote'] }) });
      };
    };
    const page = await visit(hub, { prepare });
    await until('the news', () => page.hub.state.goal.startsWith('You earned'));
    assert.equal(hub.calls('session.event').length, 0, 'nothing is reported again');
  },
  async 'The Remote: init could not read the items'() {
    // Every account owns the starters, so an empty list means that the hub could not read it.
    const prepare = (ctx) => {
      const make = ctx.HubSDK.createHubSdk;
      ctx.HubSDK.createHubSdk = (env) => {
        const sdk = make(env), init = sdk.init;
        return Object.assign(sdk, { init: async (game) => ({ ...(await init.call(sdk, game)), items: [] }) });
      };
    };
    const hub = newHub();
    hub.player().save(GAME, { v: 2, cleared: [11], unlocked: [], updatedAt: 5, story });
    hub.player().give('arc_the_remote');
    const said = [], watch = (page) => page.hub.onChange((state) => { if (state.goal) said.push(state.goal); });
    const page = await visit(hub, { prepare });
    watch(page);
    await new Promise((r) => setTimeout(r, 4600)); // the SDK looks a second time after 4 s
    assert.deepEqual(said, [], 'an owner is told nothing');
    assert.equal(hub.calls('session.event').length, 0, 'and nothing is reported again');
    // The list cannot be read later either: nobody knows, so nothing is said, and the next menu finds out.
    hub.fail('inventory.get', 'offline', 9);
    const blind = await visit(hub, { prepare });
    watch(blind);
    await new Promise((r) => setTimeout(r, 4600));
    assert.deepEqual(said, []);
    // Not owned yet: it is won and said as always.
    const other = newHub();
    other.player().save(GAME, { v: 2, cleared: [11], unlocked: [], updatedAt: 5, story });
    const winner = await visit(other, { prepare });
    await until('the item', () => winner.hub.state.goal.startsWith('You earned'));
    assert.equal(other.calls('session.event').length, 1);
  },
  async 'The Remote: earned offline, then signed in and imported'() {
    const hub = newHub();
    const device = await playOffline(hub, [11], story);
    await settle();
    assert.equal(device.hub.state.goal, '');
    const page = await visit(hub);
    await until('the question', () => page.hub.state.importOffer);
    assert.equal(hub.calls('session.event').length, 0, 'not before the player has said yes');
    await page.hub.answerImport('accept');
    await until('the item', () => page.hub.state.goal.startsWith('You earned'));
    assert.equal(hub.calls('session.event').length, 1);
  },
  async 'The Remote: a guest, an ended session, a hub without items'() {
    const guests = newHub({ player: { id: 'g', guest: true } }), guest = await visit(guests);
    guest.hub.recordStory(story);
    await until('a guest gets it too', () => guest.hub.state.goal.startsWith('You earned'));
    const hub = newHub(), page = await visit(hub);
    await hub.plaza().rpc('account.sign_out');
    await page.sdk.rpc('profile.get').catch(() => {});
    page.hub.recordStory(story);
    await settle(60);
    assert.equal(page.hub.state.goal, '');
    const next = await visit(hub);
    await until('the next visit sends it', () => next.hub.state.goal.startsWith('You earned'));
    const old = newHub({ features: ['identity.v1', 'import.v1'] }), plainHub = await visit(old);
    plainHub.hub.recordStory(story);
    await new Promise((r) => setTimeout(r, 4600)); // the SDK looks a second time after 4 s
    assert.equal(plainHub.hub.state.goal, '', 'nothing is said on a hub that has no items');
  },
};

(async () => {
  const [only] = process.argv.slice(2), failed = [];
  for (const [name, run] of Object.entries(cases)) {
    if (only && !name.includes(only)) continue;
    try { await run(); console.log('ok ' + name); } catch (e) { failed.push(name); console.error('FAIL ' + name + ': ' + (e.stack || e)); }
  }
  console.log(JSON.stringify({ status: failed.length ? 'failed' : 'passed', kind: 'shared-account', failed }));
  process.exit(failed.length ? 1 : 0);
})();
