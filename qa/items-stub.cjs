/* A stand-in for the hub's item calls (SDK 0.17 `items.v1`), for checks that must also run while an older
 * SDK is vendored. `installItemsHub` runs in a page or a vm context, after the SDK script: everything else
 * of the SDK stays real. A check steers it through `window.__items`, for example `__items.read = 'hang'`.
 * Never part of a build. The real SDK and its mock hub are used by runtime/fixtures/shared-items.test.js
 * when they are there. */
'use strict';

function installItemsHub(root, options) {
  const STARTERS = ['pet_starter', 'pet_gorilla', 'pet_condor', 'duel_staff_sproto'];
  const use = (slot, text, kind = 'look') => ({ 'sproto-arcade': { slot, kind, text } });
  const row = (id, name, type, sourceGame, howTo, uses, more) => ({ id, name, type, sourceGame, howTo, art: {}, uses, maxQty: 1,
    accountBound: true, mature: false, signedInOnly: false, status: 'live', sort: 0, ...more });
  const defs = [
    row('pet_scrapjaw', 'Scrapjaw', 'pet', 'sproto-open-world', 'Beat Scrapjaw in Sproto Open World.', use('pet', 'Follows you.'), { sort: 10 }),
    row('racer_racing_stripes', 'Racing Stripes', 'wearable', 'sproto-racer', 'Win an online race in Sproto Racer.', use('vehicle', 'Stripes on your vehicle.'), { sort: 20, signedInOnly: true }),
    row('breakwater_coin', 'Breakwater Coin', 'relic', 'sproto-arcade', 'Beat the first story boss at Tidebreak Marina.', {}, { sort: 30 }),
    row('arc_the_remote', 'The Remote', 'trophy', 'sproto-arcade', 'Finish the campaign in Sproto Arcade.', { hub: { slot: 'held', kind: 'look', text: 'Hold it in the plaza.' } }, { sort: 40 }),
    row('fighter_duelist_title', 'Duelist', 'title', 'sproto-fighter', 'Win a ranked match in Sproto Fighter.', { hub: { slot: 'title', kind: 'look', text: 'Under your name.' } }, { sort: 50 }),
    // Rows that must stay out of the list.
    row('test_adult_pet', 'Adult Pet', 'pet', 'peoples-bitcoin', 'Not for this list.', use('pet', 'Follows you.'), { mature: true }),
    row('test_adult_title', 'Adult Title', 'title', 'peoples-bitcoin', 'Not for this list.', {}, { mature: true }),
    row('test_unreleased_pet', 'Unreleased Pet', 'pet', 'nobu', 'Not out yet.', use('pet', 'Follows you.'), { status: 'unreleased' }),
    row('test_retired_pet', 'Retired Pet', 'pet', 'nobu', 'No longer given.', use('pet', 'Follows you.'), { status: 'retired' }),
    row('test_elsewhere', 'Elsewhere Shoes', 'wearable', 'nobu', 'Has no use here.', { hpos10i: { slot: 'feet', kind: 'look', text: 'Shoes.' } }),
    row('pet_mecha', 'Mecha Pet', 'pet', 'sproto-arcade', 'Comes with the Breakwater Coin.', {}),
    // Every account owns the starters. None has a use here, so none is listed.
    ...STARTERS.map((id) => row(id, 'Starter ' + id, 'pet', 'hub', 'Everyone has it.', { hub: { slot: 'pet', kind: 'look', text: 'Follows you.' } }, { sort: 300 })),
  ];
  /** init: 'hang' never answers, 'none' finds nobody signed in. read: 'ok', 'empty' (what the SDK answers once the session is gone), 'unowned' (the catalog, but no owned
   * items: the hub could not read them), 'hang' or an error code. `own` comes on top of the starters.
   * equip: 'ok', 'hang', { reason } or an error code. */
  const hub = root.__items = { player: 'p1', name: 'Kenji', guest: false, matureOk: false, features: ['items.v1'], own: [], worn: {}, relics: [],
    read: 'ok', equip: 'ok', ended: false, calls: [], defs, saves: [], ...options, ...root.__itemsOptions };
  const answer = (kind, make) => {
    if (kind === 'hang') return new Promise(() => {});
    if (kind === 'ok') return Promise.resolve().then(make);
    return Promise.reject(Object.assign(Error(kind), kind === 'offline' ? {} : { code: kind }));
  };
  const shown = () => Object.fromEntries(Object.entries(hub.worn).filter(([, id]) => id));
  root.HubSDK = Object.assign({}, root.HubSDK, {
    usableHere: (def, target, competitive) => {
      const here = def?.uses[target];
      return here && !(competitive && here.kind === 'perk') ? here : null;
    },
    createHubSdk: () => ({
      supports: (feature) => hub.features.includes(feature),
      async init() {
        if (hub.init === 'hang') await new Promise(() => {});
        return { playerId: hub.player, ranked: false, relics: [...hub.relics], effects: {}, ticketsCapLeft: 200, serverTime: 0,
          account: { name: hub.guest ? null : hub.name, guest: hub.guest, matureOk: hub.matureOk }, items: [...STARTERS, ...hub.own], worn: shown() };
      },
      getSession: () => (hub.ended || hub.init === 'none' ? null : { token: 't', playerId: hub.player, game: 'sproto-arcade', ranked: false, expiresAt: Date.now() + 1e6 }),
      sessionState: () => ({ status: hub.ended ? 'ended' : hub.init === 'none' ? 'none' : 'live' }),
      onSessionState: () => () => {},
      async loadSave() { return { data: null, updatedAt: 0 }; },
      async writeSave(data) { hub.saves.push(JSON.stringify(data)); return { data, updatedAt: 1 }; },
      async getTicketBalance() { return { balance: 40 }; },
      async reportEvent() { return {}; },
      async earnTickets() { return { balance: 60, capped: false }; },
      signIn(game) { hub.calls.push(['signIn', game]); }, // the page can sign in, as with the real SDK
      exit() {},
      getInventory() {
        hub.calls.push(['get']);
        if (hub.read === 'empty') return Promise.resolve({ catalogVersion: '', defs: new Map(), targetNames: {}, matureOk: false, items: [], worn: {}, shown: {} });
        const starters = STARTERS.map((id) => ({ id, qty: 1, acquiredAt: null, from: 'starter' }));
        const now = { items: hub.read === 'unowned' ? [] : [...starters, ...hub.own.map((id) => ({ id, qty: 1, acquiredAt: 1, from: 'event' }))], shown: shown(), matureOk: hub.matureOk };
        return answer(hub.read === 'unowned' ? 'ok' : hub.read, () => ({ catalogVersion: 'v1', defs: new Map(hub.defs.map((d) => [d.id, d])), targetNames: {}, worn: {}, ...now }));
      },
      equipItem(input) {
        hub.calls.push(['equip', { ...input }]);
        if (hub.equip.reason) return Promise.resolve({ ok: false, reason: hub.equip.reason, slots: { ...hub.worn }, seq: 1 });
        return answer(hub.equip, () => { hub.worn[input.slot] = input.itemId; return { ok: true, slots: { ...hub.worn }, seq: 1 }; });
      },
    }),
  });
}

/** The same, as a script for a page. `window.__itemsOptions`, if a page sets it first, adds to `options`. */
const itemsHubScript = (options = {}) => `;(${installItemsHub})(window,${JSON.stringify(options)});`;

module.exports = { installItemsHub, itemsHubScript };
