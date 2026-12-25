/* Friends and party trips (party.js): the way into the party's co-op room, and the card for a trip to another game.
 * The real SDK and the real co-op client (coop-net.js) run against the SDK's mock hub, whose room for this game is
 * qa/coop-party-room.cjs. What the page shows is checked in qa/party-browser.mjs.
 * A name (or part of one) in PARTY_CASE runs only those cases. Node only. */
'use strict';
const assert = require('node:assert/strict');
const { GAME, shared } = require('./hub-page.js');
const world = shared();
if (!world?.SDK.runPartyArrival) {
  console.log(JSON.stringify({ status: 'skipped', kind: 'party', reason: 'the vendored hub SDK is older than 0.17.0' }));
  process.exit(0);
}
const H = world.SDK, { mockArrival, createMockHub, seedSocial } = world.Mock;
const Net = require('../../coop-net.js');
const { createArrival, createTrips, words } = require('../../party.js');
const { ROOM, partyRoom, OP } = require('../../qa/coop-party-room.cjs');
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const until = async (what, test, ms = 9000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(5)) if (test()) return;
  assert.fail('waited in vain: ' + what);
};
const open = [];

/** One page of a traveller: what party.js is given in legacy.html, with a view that only writes down. */
async function openPage(hub, page, userId, { fromHub = true, store = new Map(), wrap = (t) => t, loaded = async () => {} } = {}) {
  const sdk = H.createHubSdk(page.env);
  await sdk.init(GAME);
  const social = H.socialFromSdk(sdk);
  const seen = [], ran = [];
  const view = {
    wait: (text) => seen.push(['wait', text]), lobby: (now) => seen.push(['lobby', now]), loading: (text) => seen.push(['loading', text]),
    notice: (text, reload) => seen.push(['notice', text, reload]), close: () => seen.push(['close']),
  };
  const hooks = {
    level: () => 9, pilot: () => me.pilot, maskOf: (f) => f, frameOf: (m) => m, tick: () => 0, snapshot: () => 'state', restore: () => {}, mode: () => 'play',
    settled: (o) => ran.push(['settled', o.rewards.tickets]),
    start: async (info) => { ran.push(['start', info.levelIndex, info.pilots.join()]); me.net = info.net; return { go: () => ran.push(['go']) }; },
    outcome: (o) => ran.push(['outcome', o.status]), cancel: (c) => ran.push(['cancel', c.reason]), lost: (text) => ran.push(['lost', text]),
  };
  const sockets = [];
  const transport = () => {
    const rt = hub.realtime.connect({ userId, username: hub.player(userId).name });
    sockets.push(rt);
    return wrap({
      async join(matchId) {
        await rt.connect();
        const match = await rt.joinMatch({ matchId });
        return {
          send: (op, body) => match.send(op, JSON.stringify(body), op === OP.PING ? undefined : { queue: true }),
          onMessage: (cb) => match.onMessage((m) => cb(Number(m.opCode), m.json())), onClose: (cb) => match.onClose(cb), onRejoin: (cb) => match.onRejoin(cb),
          leave: () => { me.left++; return match.leave(); },
        };
      },
    });
  };
  const me = { pilot: 'rivet', left: 0, sdk, social, seen, ran, store, sockets, net: null, last: () => seen.at(-1) };
  me.arrival = createArrival({ H, net: Net, social, me: userId, view, page: {
    transport, hooks, loaded, fromHub, leaveRun: () => ran.push(['leaveRun']),
    store: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
  } });
  open.push(() => { social.stop(); me.net?.close(); sockets.forEach((s) => s.disconnect()); });
  return me;
}
async function trip({ state, options } = {}) {
  // The mock opens the room through the handler, so it is registered as soon as there is a hub.
  const made = await mockArrival({ game: GAME, size: 2, ...(state ? { state } : {}) });
  const room = partyRoom();
  made.hub.realtime.registerMatch(ROOM, room.handler);
  const timer = setInterval(() => made.hub.realtime.tick(), 4);
  open.push(() => clearInterval(timer));
  const page = (n, more) => openPage(made.hub, n === 1 ? made.page : made.others[0], `player-${n}`, { ...options, ...more });
  return { ...made, rooms: room.rooms, open: page, said: (op) => room.rooms.flatMap((r) => r.got.filter((m) => m.op === op)) };
}
const seat = async (hub, who) => (await hub.plaza(who).rpc('party.get')).party?.travel?.seats.find((s) => s.userId === who)?.state;
const lobbyOf = (page) => page.seen.filter(([what]) => what === 'lobby').at(-1)?.[1];
const inLobby = (page) => until('the lobby', () => page.last()?.[0] === 'lobby');

const cases = {
  async 'two travellers: HELLO waits for Ready, and goes without a level'() {
    const t = await trip();
    const one = await t.open(1), two = await t.open(2);
    assert.equal(await one.arrival.run(), 'joined');
    await inLobby(one);
    assert.deepEqual(one.seen[0], ['wait', 'Joining your party…']);
    assert.deepEqual(t.hub.calls('party.arrival')[0].body.versions, { v: '1' }, 'the version is the one of HELLO, as a string');
    assert.equal(String(Net.V), '1');
    assert.deepEqual(lobbyOf(one), { said: false, level: 1, partner: 'Player 2', here: false, left: false, ready: false });
    assert.equal(await two.arrival.run(), 'joined');
    await until('both are seen', () => lobbyOf(one).here && lobbyOf(two)?.here);
    await sleep(40);
    assert.equal(t.said(OP.HELLO).length, 0, 'being there does not start a run');
    assert.equal(lobbyOf(one).left, false);
    one.pilot = 'sproto3106';
    one.arrival.ready();
    one.arrival.ready();
    await until('the partner sees it', () => lobbyOf(two).ready);
    assert.equal(lobbyOf(one).said, true);
    assert.equal(t.rooms[0].phase, 'lobby');
    two.arrival.ready();
    await until('both play', () => one.ran.some(([w]) => w === 'go') && two.ran.some(([w]) => w === 'go'));
    assert.deepEqual(t.said(OP.HELLO).map((m) => m.body), [{ v: 1, pilot: 'sproto3106' }, { v: 1, pilot: 'rivet' }], 'once each, with no level');
    assert.deepEqual(one.ran.find(([w]) => w === 'start'), ['start', 0, 'sproto3106,rivet'], 'the level comes with START');
    for (const page of [one, two]) assert.deepEqual(page.last(), ['close']);
    assert.equal(await seat(t.hub, 'player-1'), 'joined');
  },
  async 'a page loaded again during the run goes on without Ready'() {
    const t = await trip();
    const one = await t.open(1), two = await t.open(2);
    await Promise.all([one.arrival.run(), two.arrival.run()]);
    await inLobby(one); await inLobby(two);
    one.arrival.ready(); two.arrival.ready();
    await until('play', () => t.rooms[0].phase === 'play' && two.ran.some(([w]) => w === 'go'));
    // The old connection is still there: the reload is faster than the hub notices.
    const again = await openPage(t.hub, t.others[0].reload(), 'player-2', { fromHub: false, store: two.store });
    assert.equal(await again.arrival.run(), 'joined');
    await until('plays again', () => again.ran.some(([w]) => w === 'go'));
    assert.equal(t.said(OP.HELLO).length, 2, 'no third HELLO');
    assert.deepEqual(again.last(), ['close']);
    assert.equal(t.rooms.length, 1);
    // The page that was replaced hears why, in words.
    await until('the old page stops', () => two.ran.some(([w]) => w === 'lost'));
    assert.deepEqual(two.ran.find(([w]) => w === 'lost'), ['lost', words('kicked').text]);
  },
  async 'a connection lost in the lobby says HELLO again, but only after Ready'() {
    const t = await trip();
    const one = await t.open(1), two = await t.open(2);
    await one.arrival.run(); await inLobby(one);
    t.hub.realtime.drop('player-1');
    await until('back in the room', () => t.rooms[0].seats.some((s) => s?.userId === 'player-1' && s.at) && one.sockets[0].state === 'open');
    await sleep(60);
    assert.equal(t.said(OP.HELLO).length, 0);
    one.arrival.ready();
    await until('said', () => t.said(OP.HELLO).length === 1);
    t.hub.realtime.drop('player-1');
    await until('said again', () => t.said(OP.HELLO).length === 2);
    await two.arrival.run(); await inLobby(two);
    two.arrival.ready();
    await until('the run starts', () => one.ran.some(([w]) => w === 'go'));
  },
  async 'a page loaded again after Ready, before its old connection is gone: nothing starts until it is ready itself'() {
    const t = await trip();
    const one = await t.open(1), two = await t.open(2);
    await one.arrival.run(); await inLobby(one);
    await two.arrival.run(); await inLobby(two);
    one.arrival.ready();
    await until('said', () => t.said(OP.HELLO).length === 1);
    const again = await t.open(1);
    await again.arrival.run(); await inLobby(again);
    await until('the old connection is replaced', () => one.last()[0] === 'notice');
    assert.deepEqual(one.last(), ['notice', words('kicked').text, false]);
    two.arrival.ready();
    await until('the partner has said it', () => t.said(OP.HELLO).length === 2);
    await sleep(80);
    assert.equal(t.rooms[0].phase, 'lobby');
    assert.equal(lobbyOf(again).said, false);
    again.pilot = 'sproto3106';
    again.arrival.ready();
    await until('the run starts', () => two.ran.some(([w]) => w === 'go'));
    assert.equal(t.rooms[0].seats.find((s) => s.userId === 'player-1').pilot, 'sproto3106');
  },
  async 'Play alone while the hub still answers: a later room is not joined, and the seat is given back'() {
    const t = await trip();
    const one = await t.open(1);
    const running = one.arrival.run();
    one.arrival.playAlone();
    assert.equal(await running, 'none');
    assert.deepEqual(one.seen.filter(([w]) => w !== 'close'), []);
    await until('declined', () => t.hub.calls('party.stay').length === 1);
    assert.equal(one.sockets.length, 0);
    assert.equal(await seat(t.hub, 'player-1'), 'declined');
  },
  async 'Play alone just as the room answers: the page leaves it again'() {
    const t = await trip();
    let release, joining = false;
    const gate = new Promise((done) => { release = done; });
    const one = await t.open(1, { wrap: (tr) => ({ async join(id) { const m = await tr.join(id); joining = true; await gate; return m; } }) });
    const running = one.arrival.run();
    await until('in the room', () => joining);
    one.arrival.playAlone();
    release();
    assert.equal(await running, 'none');
    assert.equal(one.left, 1);
    await until('the seat in the room is free', () => t.rooms[0].seats.every((s) => !s));
    assert.equal(t.hub.calls('party.arrived').length, 0, 'nothing is reported about a choice');
    assert.equal(await seat(t.hub, 'player-1'), 'declined');
    assert.deepEqual(one.last(), ['close']);
  },
  async 'Play alone in the lobby, and the next load does not go back'() {
    const t = await trip();
    const one = await t.open(1), two = await t.open(2);
    await one.arrival.run(); await inLobby(one);
    await two.arrival.run();
    await until('both are seen', () => lobbyOf(two)?.here);
    one.arrival.playAlone();
    await until('the partner is told', () => lobbyOf(two).left && !lobbyOf(two).here);
    assert.deepEqual(one.last(), ['close']);
    assert.equal(one.left, 1);
    const again = await openPage(t.hub, t.page.reload(), 'player-1', { fromHub: false, store: one.store });
    assert.equal(await again.arrival.run(), 'none');
    assert.deepEqual(again.seen, [['close']]);
    // From the plaza again is a new wish.
    const back = await openPage(t.hub, t.page.reload(), 'player-1', { fromHub: true, store: one.store });
    assert.equal(await back.arrival.run(), 'joined');
  },
  async 'the room is called off: own words, then the title'() {
    for (const [reason, reload] of [['lobby_timeout', false], ['peer_left', false], ['version_mismatch', true], ['server_shutdown', false], ['something_new', false]]) {
      const t = await trip();
      const one = await t.open(1);
      await one.arrival.run(); await inLobby(one);
      t.rooms[0].cancel(reason);
      await until(reason, () => one.last()[0] === 'notice');
      assert.deepEqual(one.last(), ['notice', words(reason).text, reload]);
      assert.doesNotMatch(one.last()[1], /_/);
      assert.equal(one.left, 1, 'the page leaves the room');
      assert.ok(one.ran.some(([w]) => w === 'leaveRun'));
      assert.equal(one.ran.some(([w]) => w === 'cancel'), false, 'said once, not on a result screen too');
      assert.equal(one.store.size, reload ? 0 : 1);
    }
  },
  async 'a room that ended before the page came: asked again as match_ended, then the hub decides'() {
    const t = await trip();
    // The first connection reaches the room after it was over; the hub then opens the second.
    let first = true;
    const one = await t.open(1, { wrap: (tr) => ({ async join(id) { if (first) { first = false; t.rooms[0].cancel('empty'); t.rooms[0].d = null; } return tr.join(id); } }) });
    const { hub } = t;
    const running = one.arrival.run();
    await until('asked twice', () => hub.calls('party.arrival').length >= 2);
    assert.equal(hub.calls('party.arrived').some((c) => c.body.ok === false), false, 'the seat is not given up');
    one.arrival.playAlone();
    await running;
  },
  async 'refused by the room: reported with its own code and told in words'() {
    for (const code of ['started', 'full', 'not_in_roster', 'dropped']) {
      const t = await trip();
      const one = await t.open(1, { wrap: () => ({ join: async () => { throw new H.HubSdkError(`match_rejected:${code}`, 'no'); } }) });
      assert.equal(await one.arrival.run(), 'failed');
      assert.match(String(t.hub.calls('party.arrived').at(-1).body.code), new RegExp(`${code}$`));
      assert.deepEqual(one.last(), ['notice', words(code).text, false]);
    }
  },
  async 'none, solo and a hub without parties: the title without a word'() {
    for (const state of ['none', 'solo', 'off', 'guest']) {
      let hub, page, id = 'player-1';
      if (state === 'solo') ({ hub, page } = await trip({ state }));
      else {
        hub = createMockHub(state === 'off' ? { features: [] } : {});
        id = 'kenji';
        Object.assign(hub.player(id), { name: 'kenji', ...(state === 'guest' ? { guest: true } : {}) });
        page = hub.page(GAME, { hash: await hub.enter(GAME, { player: id }) });
      }
      const one = await openPage(hub, page, id);
      const began = Date.now();
      assert.equal(await one.arrival.run(), state === 'solo' ? 'solo' : 'none', state);
      assert.ok(Date.now() - began < 500, state);
      assert.deepEqual(one.seen, [['close']], state);
    }
  },
  async 'a question that fails for a player without a party is no news'() {
    const hub = createMockHub();
    Object.assign(hub.player('kenji'), { name: 'kenji', matureOk: true });
    seedSocial(hub, { party: { leader: 'kenji', members: ['kenji'] } });
    const one = await openPage(hub, hub.page(GAME, { hash: await hub.enter(GAME, { player: 'kenji' }) }), 'kenji');
    one.social.start();
    await until('the party is known', () => one.social.party.current);
    hub.fail('party.arrival', { error: 'forbidden', status: 403 }, 9);
    assert.equal(await one.arrival.run(), 'failed');
    assert.deepEqual(one.seen, [['close']]);
  },
  async 'the trip is over before the page asks: its reason in words'() {
    const t = await trip({ state: 'ended' });
    const one = await t.open(1);
    assert.equal(await one.arrival.run(), 'failed');
    assert.equal(one.last()[0], 'notice');
    assert.doesNotMatch(one.last()[1], /_/);
  },
  async 'the hub is still opening the room: the line stays, then the lobby'() {
    const t = await trip({ state: 'wait' });
    const one = await t.open(1);
    const running = one.arrival.run();
    await until('the line', () => one.seen.length);
    assert.deepEqual(one.last(), ['wait', 'Joining your party…']);
    t.hub.advance(11_000);
    assert.equal(await running, 'joined');
  },
  async 'left on the loading screen: the level that comes late starts nothing'() {
    const t = await trip();
    let release;
    const one = await t.open(1, { loaded: () => new Promise((done) => { release = done; }) }), two = await t.open(2);
    await Promise.all([one.arrival.run(), two.arrival.run()]);
    await inLobby(one); await inLobby(two);
    one.arrival.ready(); two.arrival.ready();
    await until('loading', () => one.last()[0] === 'loading' && release);
    one.arrival.playAlone();
    release();
    await sleep(40);
    assert.equal(one.ran.some(([w]) => w === 'start'), false);
    assert.deepEqual(one.last(), ['close']);
  },
  async 'Play alone while a lost connection waits for its next try: the room is not joined again'() {
    const t = await trip();
    const one = await t.open(1), two = await t.open(2);
    await Promise.all([one.arrival.run(), two.arrival.run()]);
    await inLobby(one); await inLobby(two);
    one.arrival.ready(); two.arrival.ready();
    await until('play', () => t.rooms[0].phase === 'play' && two.ran.some(([w]) => w === 'go'));
    // The first try of the page that was loaded again fails. At a second one START would come together with the answer.
    let tries = 0;
    const wrap = (tr) => ({ async join(id) {
      if (++tries === 1) throw new H.HubSdkError('rt_connect_failed', 'no line');
      const m = await tr.join(id), early = [];
      let tell = (...message) => early.push(message);
      m.onMessage((...message) => tell(...message));
      await until('START', () => early.some(([op]) => op === OP.START));
      return { ...m, onMessage(cb) { tell = cb; early.forEach((message) => cb(...message)); } };
    } });
    const again = await openPage(t.hub, t.others[0].reload(), 'player-2', { fromHub: false, store: two.store, wrap });
    const running = again.arrival.run();
    await until('the first try', () => tries === 1);
    assert.deepEqual(again.last(), ['wait', 'Joining your party…']);
    again.arrival.playAlone();
    assert.equal(await running, 'none');
    await sleep(60);
    assert.equal(tries, 1);
    assert.equal(again.sockets.length, 1);
    assert.equal(again.ran.some(([w]) => w === 'start'), false);
    assert.deepEqual(again.last(), ['close']);
  },
  async 'the run is settled while a page that was loaded again still loads the level: told, with an end'() {
    for (const [status, tickets, said] of [['clear', 20, 'Your party\'s run is over. Hub rewards: +20 Tickets'], ['wipe', 0, 'Your party\'s run is over. No rewards for this run.']]) for (const phase of ['loading', 'ready']) {
      const t = await trip();
      const one = await t.open(1), two = await t.open(2);
      await Promise.all([one.arrival.run(), two.arrival.run()]);
      await inLobby(one); await inLobby(two);
      one.arrival.ready(); two.arrival.ready();
      await until('play', () => one.ran.some(([w]) => w === 'go') && two.ran.some(([w]) => w === 'go'));
      t.rooms[0].rewards = { tickets, relics: [] };
      // The second player has reported the end; the hub waits for the first one.
      two.net.sendResult({ status, level: 1, tick: 9, god: false });
      await until('reported', () => t.said(OP.RESULT).length === 1);
      let release;
      const gate = new Promise((done) => { release = done; });
      // GO and the partner's inputs start the run on this page. Late here, so that it still waits.
      const wrap = (tr) => ({ async join(id) { const m = await tr.join(id); return { ...m, onMessage: (cb) => m.onMessage((op, body) => { if (op !== OP.GO && op !== OP.INPUT) cb(op, body); }) }; } });
      const again = await openPage(t.hub, t.others[0].reload(), 'player-2', { fromHub: false, store: two.store, wrap, loaded: () => gate });
      assert.equal(await again.arrival.run(), 'joined');
      await until('loading', () => again.last()[0] === 'loading');
      if (phase === 'ready') { release(); await until('waiting', () => /^Waiting/.test(again.last()[1])); }
      one.net.sendResult({ status, level: 1, tick: 9, god: false });
      await until('told', () => again.last()[0] === 'notice', 1500);
      release();
      await sleep(40);
      assert.deepEqual(again.last(), ['notice', said, false], 'and the level that comes late changes nothing');
      assert.equal(again.left, 1);
      assert.equal(again.store.size, 1, 'the next load does not go back');
      assert.equal(again.ran.some(([w]) => w === 'start'), phase === 'ready');
      assert.equal(again.ran.some(([w]) => w === 'outcome'), false, 'there is no result screen to write on');
      assert.deepEqual(again.ran.filter(([w]) => w === 'settled'), [['settled', tickets]], 'the hub bar shows what was paid');
    }
  },
  async 'a run that is over, or was left, is not gone back to; a lost one is'() {
    for (const how of ['outcome', 'left', 'lost']) {
      const t = await trip();
      const one = await t.open(1), two = await t.open(2);
      await Promise.all([one.arrival.run(), two.arrival.run()]);
      await inLobby(one); await inLobby(two);
      one.arrival.ready(); two.arrival.ready();
      await until('play', () => one.ran.some(([w]) => w === 'go') && two.ran.some(([w]) => w === 'go'));
      assert.equal(one.store.size, 0);
      if (how === 'outcome') {
        one.net.sendResult({ status: 'clear', level: 1, tick: 9, god: false }); two.net.sendResult({ status: 'clear', level: 1, tick: 9, god: false });
        await until('settled', () => one.ran.some(([w]) => w === 'outcome'));
      } else if (how === 'left') one.net.close();
      else { one.sockets[0].disconnect(); await until('lost', () => one.ran.some(([w]) => w === 'lost') || one.net.state.phase !== 'play', 500).catch(() => {}); }
      assert.equal(one.store.size, how === 'lost' ? 0 : 1, how);
    }
  },

  // ------------------------------------------------------------ the card
  async 'the card: another game, waits for a menu, Stay here gives the seat back'() {
    const hub = createMockHub();
    for (const id of ['ann', 'ben']) Object.assign(hub.player(id), { name: id, matureOk: true });
    seedSocial(hub, { party: { leader: 'ann', members: ['ann', 'ben'] } });
    const page = hub.page(GAME, { hash: await hub.enter(GAME, { player: 'ben' }) });
    const sdk = H.createHubSdk(page.env);
    await sdk.init(GAME);
    const social = H.socialFromSdk(sdk);
    open.push(() => social.stop());
    let free = false, running = true, risky = false, shown = '', left = 0, failed = 0;
    const cards = [];
    const trips = createTrips({ social, me: 'ben', leave: () => left++, failed: () => failed++,
      menu: { free: () => free, running: () => running, risky: () => risky },
      view: { shown: () => shown, show: (id, text, hot) => { shown = id; cards.push([text, hot]); }, close: () => { shown = ''; } } });
    await hub.plaza('ann').rpc('party.travel', { game: 'sproto-racer' });
    social.start();
    await until('the trip is known', () => trips.waiting());
    assert.deepEqual(cards, [], 'nothing over a level');
    running = false; free = true; risky = true;
    trips.menuChanged();
    assert.deepEqual(cards, [['Your party is going to Sproto Racer. This run ends if you go.', true]]);
    // Not now: quiet on this menu, back on the next one, and gone when the level goes on.
    trips.later(); trips.look();
    assert.equal(cards.length, 1);
    risky = false;
    trips.menuChanged();
    assert.deepEqual(cards.at(-1), ['Your party is going to Sproto Racer.', false]);
    running = true; free = false;
    trips.menuChanged();
    assert.equal(shown, '');
    running = false; free = true;
    trips.menuChanged();
    hub.fail('party.stay', 'offline');
    trips.stay();
    assert.equal(shown, '');
    await until('told, and the card is back', () => failed === 1 && shown);
    trips.stay();
    await until('the hub knows', () => hub.calls('party.stay').at(-1)?.body.travelId);
    await sleep(30);
    assert.equal(failed, 1);
    assert.equal(trips.waiting(), false);
    trips.menuChanged();
    assert.equal(shown, '');
    assert.equal(left, 0);
    trips.go();
    assert.equal(left, 1);
  },
  async 'no card for the trip this page came with'() {
    const t = await trip();
    const one = await t.open(1);
    const cards = [];
    const trips = createTrips({ social: one.social, me: 'player-1', leave() {}, failed() {}, menu: { free: () => true, running: () => false, risky: () => false }, view: { shown: () => '', show: (...a) => cards.push(a), close() {} } });
    one.social.start();
    await one.arrival.run();
    await until('the party is known', () => one.social.party.current?.travel);
    trips.look();
    assert.deepEqual(cards, []);
    assert.equal(trips.waiting(), false);
  },
};

(async () => {
  const only = process.env.PARTY_CASE ?? '';
  const names = Object.keys(cases).filter((name) => name.includes(only));
  for (const name of names) {
    try { await cases[name](); } catch (e) { e.message = `${name}: ${e.message}`; throw e; } finally { for (const end of open.splice(0)) try { end(); } catch { /* gone already */ } }
  }
  console.log(JSON.stringify({ status: 'passed', kind: 'party', cases: names }, null, 1));
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
