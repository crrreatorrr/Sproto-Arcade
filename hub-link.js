/* Sproto Arcade ↔ metaverse hub. Classic script; needs vendor/hub-sdk/dist/hub-sdk.iife.js and
 * story-progress.js first. Opened from the Bar cabinet the page carries a one-time `#t=` ticket:
 * the SDK redeems it (the login) and every call below talks to the hub. With SDK 0.17.0 the player
 * can also sign in from here: signIn() leaves for the hub, which sends the page back with a ticket.
 * Opened directly or from file://, init finds no session and the game plays offline with local
 * progress only.
 *
 *  - First story boss (level 1, Fat Head Dave, boss id `bront`): every clear reports
 *    `arcade.boss_defeated`, including god mode and phase-2 retries. The server grants the Breakwater Coin once.
 *  - Every full boss/level clear without god mode: 20 Tickets (`arcade_clear`).
 *  - Progress (cleared levels, unlocked Sprotos, best results) lives in the hub SDK's progress
 *    store. It belongs to whoever earned it: the hub account during a hub visit (kept in this
 *    browser under the player's own key and synced to their cloud save, so it loads on any
 *    device), or this browser for play outside the hub. Browser progress moves into an account
 *    only by the one-time import, after the player says yes (hub-import.js asks, answerImport
 *    below does it). One account's progress never shows for another.
 *  - The Remote: an account whose story reached the Remote reports `arcade.campaign_complete`, and
 *    the hub gives it the item once. Nothing here says "earned" before the hub's inventory has it.
 *  - A hub session can end mid-visit (its 6 hours, a sign-out, another game). Clears made after
 *    that are kept in the same per-account outbox and sent, under the same keys, on that account's
 *    next visit. Nothing is paid on an ended session, and the progress stays with the account. */
(function (root) {
  'use strict';
  const GAME_ID = 'sproto-arcade';
  const RELIC = 'breakwater_coin';
  const BOSS_EVENT = 'arcade.boss_defeated';
  const FIRST_BOSS = { level: 0, boss: 'bront' };
  const CLEAR_REASON = 'arcade_clear';
  const TICKETS_PER_CLEAR = 20;
  // Campaign levels that earn Tickets: indexes 0-13 (levels 1-14).
  const LEVEL_COUNT = 14;
  // The hub gives this item for the finished story (hub docs/contracts/items-rewards.md section 5).
  const GOAL = 'arcade.campaign_complete';
  const GOAL_ITEM = 'arc_the_remote';
  // A replay log larger than this is not attached (docs/SERVER-SIM.md).
  const MAX_REPLAY_BYTES = 32768;
  // Per-player outbox, so a shared browser never sends one account's queued writes as another.
  // Relics come from the hub's init during a hub visit; play outside the hub uses none. (Builds
  // before the progress store also cached them under sproto-arcade-hub-relics:<player>.)
  const PENDING_PREFIX = 'sproto-arcade-hub-pending-v1:';
  // Per player too: The Remote was reported and "You earned" is still to be said. The hub can give it when
  // this page hears no answer, and on the next visit the item looks like an old one.
  const NEWS_PREFIX = 'sproto-arcade-hub-news-v1:';
  // A boss report can hold a 32 KB replay, a Tickets row is small and can wait for many visits.
  const PENDING_MOST = { relic: 32, tickets: 500 };
  // index.html leaves here where the visit came from: this page only sees index.html itself.
  const REFERRER_KEY = 'hub:sproto-arcade:referrer';
  // Builds before the progress store showed the last signed-in player's copy outside the hub.
  // Play outside the hub is device progress now, so the key is no longer read; it is removed.
  const LAST_PLAYER_KEY = 'sproto-arcade-hub-last-player';
  // localhost, *.localhost, 127.x.x.x and [::1]: a page the local hub serves.
  const LOOPBACK_HOST = /^(localhost|[\w-]+\.localhost|127(?:\.\d{1,3}){3}|\[::1\]|::1)$/i;
  // hub-config.js sets window.SPROTO_ARCADE_HUB = { serverUrl, serverKey, hubUrl } before this
  // script (dev key locally, the production key in dist/). serverUrl '' is same-origin /v2, as on
  // play.<domain> and the hub dev proxy. An empty hubUrl is derived from this page's host.
  const config = { serverUrl: '', serverKey: '', hubUrl: '', ...(root.SPROTO_ARCADE_HUB || {}) };
  config.serverKey = serverKeyFor(config.serverKey, root.location?.hostname);
  if (!config.hubUrl) config.hubUrl = hubUrlFor(root.location);

  /**
   * The Nakama client key for this page: the configured one, else Nakama's stock key when the page
   * is served from this machine. A dist/ built without NAKAMA_SERVER_KEY ships an empty key; the
   * local hub serves that build from its public/play/sproto-arcade/ and keeps the stock key
   * (metaverse-hub server/scripts/dev-env.sh). Same rule as Sproto Fighter's src/net/serverKey.ts.
   * The key is not a secret. Any other host with no key stays offline, as before.
   */
  function serverKeyFor(configKey, hostname) {
    if (configKey) return String(configKey);
    // Joined at runtime so dist/ never holds the bare literal: tools/build-web.mjs and the hub's
    // deploy/scripts/check-dist-secrets.sh refuse a build configured with the dev key, and this
    // fallback never applies outside loopback.
    return LOOPBACK_HOST.test(String(hostname ?? '')) ? ['default', 'key'].join('') : '';
  }

  /** play.<domain> serves the games and <domain>/hub/ the plaza; anywhere else (dev) the hub is same-origin. */
  function hubUrlFor(loc) {
    const host = loc?.hostname ?? '';
    if (/^play\./.test(host)) return `${loc.protocol}//${host.slice(5)}${loc.port ? `:${loc.port}` : ''}/hub/`;
    return '/hub/';
  }

  const P = root.ArcadeProgress;
  const storage = (() => {
    try {
      return root.localStorage;
    } catch {
      return null;
    }
  })();
  const sessionStore = (() => {
    try {
      return root.sessionStorage ?? undefined;
    } catch {
      return undefined;
    }
  })();
  const H = root.HubSDK;
  // First of all: after a sign-in this puts back the address the player left, and everything below
  // (and game.js, pixel-bar.js) reads that address.
  const visit = beginVisit();
  const listeners = new Set();
  /** The hub account of this visit, set only when init gives a session. It stays set when that session ends. */
  let player = null;
  try {
    storage?.removeItem(LAST_PLAYER_KEY);
  } catch {
    /* storage refused */
  }
  const progress = H?.createProgressStore
    ? H.createProgressStore({
        key: P.STORAGE_KEY,
        model: P.MODEL,
        storage,
        import: P.IMPORT,
        onError: (e) => {
          console.warn('cloud save failed', e);
          noticeEnd(e);
        },
      })
    : deviceOnlyStore(P.STORAGE_KEY, P.MODEL, storage);
  // A portal ticket or a live session from earlier in this tab: until init says whose visit this
  // is, progress is held in memory, so it never lands in this browser's device copy by mistake.
  const visitStarting = H?.hubVisitStarting?.(GAME_ID, root.location?.hash ?? '', sessionStore) === true;
  /** A new visit from the hub, not a reload within one. Asked now: init() takes the ticket out of the address. */
  const fromHub = Boolean(H?.readTicketParam?.(root.location?.hash ?? ''));
  if (visitStarting) progress.hold();
  /** The progress that the last finished sync left in the account's cloud save, for unsaved(). */
  let inCloud = null;
  let lastSync = '';
  progress.subscribe(() => {
    // The store still says 'synced' in the moment after a change, so only the step to it counts.
    const sync = progress.sync();
    if (sync === 'synced' && lastSync !== 'synced') inCloud = progress.get();
    lastSync = sync;
    void findImport();
    emit();
  });
  root.addEventListener?.('storage', (e) => {
    if (progress.watches(e.key)) progress.refresh();
  });
  // Closing the tab or leaving for another page: the account's unsynced progress goes out as one
  // keepalive save.put (SDK 0.9.0). Device-only progress returns false and sends nothing.
  // exit() already sent it when the page leaves for the hub.
  let exitFlushed = false;
  root.addEventListener?.('pagehide', () => {
    if (!exitFlushed) progress.flushKeepalive?.();
  });
  const state = {
    // 'ended' with a player: the session of this visit is over. Without one: the player had signed
    // out before this page loaded, and it plays on this browser's own progress.
    status: 'offline', // offline | connecting | online | ended | error
    /** The signed-in account, {name, guest}, or null when there is none or the hub does not say. */
    account: null,
    /** The import question while nobody has answered it: {accountName, summary}, else null. */
    importOffer: null,
    /** The line about The Remote: '' until its report is out, then "not confirmed", then "You earned". */
    goal: '',
    relics: [],
    tickets: null,
    /** The current progress (read-only): the account's during a hub visit, this browser's otherwise. */
    get save() {
      return progress.get();
    },
    message: { cancelled: 'Sign-in cancelled.', refused: 'That sign-in link did not come from the hub, so it was not used.' }[visit.kind] ?? '',
    lastReplay: null,
    /**
     * The Tickets of the latest clear reported this page load, for the clear screen: null before
     * any; {status:'none'} when it sends none (god mode, checkpoint); else {status, amount} with
     * status 'sending' until the hub answers, then 'paid', 'queued' (not answered yet: kept for a
     * later flush or visit), 'next_visit' (over this visit's cap: kept for the next one) or
     * 'refused' (with the hub's `reason`, e.g. today's cap).
     */
    lastClear: null,
    unlockAll: /(?:^|[?&])unlockAll=1(?:&|$)/.test(root.location?.search ?? ''),
  };
  let sdk = null;
  // The last SDK created, kept even when there is no session: feedback-link.js builds the feedback
  // transport on it, and without a session that transport answers with a one-line message.
  let lastSdk = null;
  /** What init() answered in this visit: the account, and what it wears here (items.js). */
  let initAnswer = null;
  // Every flush and cloud write runs on this chain, one at a time.
  let syncing = Promise.resolve();
  /** Resolves as soon as init() has answered: true with a session. `ready` also waits for the save and the balance. */
  let tellSignedIn;
  const signedIn = new Promise((done) => (tellSignedIn = done));
  // Set by exit(): the SDK drops the session on the way out, which is not a session that ended.
  let leaving = false;
  const queue = (job) => (syncing = syncing.then(job).catch((e) => console.warn('hub sync failed', e)));

  /** How this page load began (SDK 0.17.0). Also takes the forwarded referrer out of the tab, once, whatever the SDK. */
  function beginVisit() {
    let from = null;
    try {
      from = sessionStore?.getItem(REFERRER_KEY) ?? null;
      sessionStore?.removeItem(REFERRER_KEY);
    } catch {
      /* storage refused */
    }
    // Only index.html forwards here. A page that another site opened directly says so itself.
    const opener = /^https?:\/\/([^/?#]+)/i.exec(root.document?.referrer ?? '')?.[1];
    if (opener && opener !== root.location?.host) from = null;
    try {
      return H?.beginHubVisit?.(GAME_ID, { hubUrl: config.hubUrl, ...(from === null ? {} : { referrer: from }) }) ?? { kind: 'none' };
    } catch (e) {
      console.warn('hub visit could not be read', e);
      return { kind: 'none' };
    }
  }

  /** Stand-in for when the SDK script did not load: this browser's progress only, never synced. */
  function deviceOnlyStore(key, model, kv) {
    const read = () => {
      try {
        return model.normalize(JSON.parse(kv?.getItem(key) ?? 'null'));
      } catch {
        return model.empty();
      }
    };
    let value = read();
    let saved = Boolean(kv);
    const subs = new Set();
    const notify = () => subs.forEach((fn) => fn());
    return {
      get: () => value,
      owner: () => ({ kind: 'device' }),
      sync: () => 'local',
      persistent: () => saved,
      update(advance) {
        value = model.merge(model.merge(value, read()), model.normalize(advance(value)));
        try {
          kv.setItem(key, JSON.stringify(value));
          saved = true;
        } catch {
          saved = false;
        }
        notify();
        return value;
      },
      refresh() {
        value = model.merge(value, read());
        notify();
      },
      watches: (changed) => changed === null || changed === key,
      subscribe(fn) {
        subs.add(fn);
        return () => subs.delete(fn);
      },
      hold() {},
      release() {},
      attach: async () => {},
      flush: async () => {},
      flushKeepalive: () => false,
    };
  }

  function readJson(key, fallback) {
    try {
      const value = JSON.parse(storage?.getItem(key) ?? 'null');
      return value ?? fallback;
    } catch {
      return fallback;
    }
  }
  /** False when storage refused it (blocked, full, or none at all). */
  function writeJson(key, value) {
    try {
      storage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
  function forget(key) {
    try {
      storage?.removeItem(key);
    } catch {
      /* storage refused */
    }
  }
  function emit() {
    for (const fn of listeners) {
      try {
        fn(state);
      } catch (e) {
        console.error(e);
      }
    }
  }
  function uuid() {
    return root.crypto?.randomUUID ? root.crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }
  /** The SDK's own word on the session (0.17.0), undefined before that. getSession() still answers after an end. */
  const sessionNow = () => lastSdk?.sessionState?.();
  /** A session that can earn. */
  const connected = () => state.status === 'online' && Boolean(player) && Boolean(sdk?.getSession?.()) && (sessionNow()?.status ?? 'live') === 'live';

  // SDK codes for a game session the hub will not take writes on any more.
  const ENDED_CODES = new Set(['session_closed', 'session_superseded', 'not_game_session']);
  /**
   * Marks this visit ended when the SDK says so: its session state (0.17.0), no session any more (a
   * refused refresh), or `error` is the hub refusing a closed one. A network failure is none of them.
   * The progress store stays with the account: what is played from here on is the account's, in this
   * browser and marked unsynced, until the player signs in again. Never progress.release() here.
   */
  function noticeEnd(error) {
    if (state.status !== 'online' || !player || leaving) return;
    if (!ENDED_CODES.has(error?.code) && sdk?.getSession?.() && sessionNow()?.status !== 'ended') return;
    state.status = 'ended';
    if (state.lastClear?.status === 'sending') clearStatus({ type: 'tickets', ...state.lastClear, key: state.lastClear.key }, 'queued');
    emit();
  }
  /** True once the hub session of this visit has ended. False on a page that never had one. */
  function sessionEnded() {
    noticeEnd();
    return state.status === 'ended' && Boolean(player);
  }
  /** SDK 0.17.0 says when the session ends or its reason becomes known, also between two calls. */
  function sessionChanged(now) {
    if (!player || leaving) return;
    if (now.status === 'live' && state.status === 'ended') {
      state.status = 'online';
      queue(flush);
    } else noticeEnd();
    emit();
  }
  /**
   * The words for an ended session, chosen only here: the SDK's own (0.17.0), else '' and hub-ui.js
   * uses its older line. "Saved" only while cloud saves go on and the last one arrived. 'loaded'
   * (released SDK 0.17.0) is for a page that loaded after a sign-out: signing in does not bring what
   * is played there into the account. A browser that refuses to store progress keeps none of it.
   */
  function endedText() {
    const words = H?.SESSION_ENDED_TEXT;
    const now = sessionNow();
    const saved = now?.savesContinue && !/^(offline|error)$/.test(progress.sync());
    if (!saved && !progress.persistent()) return 'Your hub session has ended. This browser does not keep progress: what you play now is lost when you leave this page.';
    return words ? words[saved ? 'saved' : now?.atLoad && words.loaded ? 'loaded' : 'device'] : '';
  }

  /**
   * Rewards wait here from the moment of the clear until the hub has answered, so a closed tab, a
   * lost answer or an ended session loses none. The SDK keeps an outbox too, but before 0.17.0 it
   * forgets Tickets that a full visit cap refused. Both send the same key, and the hub pays a key once.
   * Tabs share the stored rows, so each tab changes only its own keys there. `unstored` are this
   * page's rows that storage refused (blocked, or full). `answered` are keys that are done: such a
   * row never comes back, whatever another tab writes.
   */
  let unstored = [];
  const answered = new Set();
  /** Keys the SDK took and still holds without an answer. It keeps them in a store of its own (IndexedDB), and
   * does not say whether that one works in this browser. */
  const handed = new Set();
  const usable = (rows) => (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.key === 'string' && !answered.has(r.key));
  const storedRows = () => usable(readJson(PENDING_PREFIX + player, []));
  function pending() {
    if (!player) return [];
    const stored = storedRows(), known = new Set(stored.map((r) => r.key));
    return [...stored, ...usable(unstored).filter((r) => !known.has(r.key))];
  }
  function storeRows(rows) {
    if (rows.length) return writeJson(PENDING_PREFIX + player, rows);
    forget(PENDING_PREFIX + player);
    return true;
  }
  function keepPending(rows) {
    const stored = new Set(storedRows().map((r) => r.key));
    if (storeRows(rows)) {
      unstored = [];
      return;
    }
    // Too much for storage: what it held stays there, perhaps another tab's, and the rest lasts as long as this page.
    unstored = rows.filter((r) => !stored.has(r.key));
    storeRows(rows.filter((r) => stored.has(r.key)));
  }
  function addPending(rows) {
    if (!player || !rows.length) return;
    const all = [...pending(), ...rows];
    const drop = new Set(Object.entries(PENDING_MOST).flatMap(([type, most]) => all.filter((r) => r.type === type).slice(0, -most)));
    keepPending(all.filter((r) => !drop.has(r)));
  }
  /**
   * Whether an unpaid reward outlives this page: 'yes', stored here; 'maybe', storage refused it but the SDK
   * holds it, and sends it on the account's next visit if its own store works; 'no', it lasts as long as this page.
   */
  const kept = (key) => (!unstored.some((r) => r.key === key) ? 'yes' : handed.has(key) ? 'maybe' : 'no');
  /** Removes only the given keys, re-reading storage so rows added meanwhile survive. */
  function dropPending(keys) {
    if (!player || !keys.size) return;
    for (const key of keys) answered.add(key);
    keepPending(pending());
  }

  /**
   * What becomes of a reward the hub did not take, decided only here.
   * 'refused': a rule or today's cap, final. 'next_visit': this visit's Ticket cap; the hub keeps no
   * refusal for it, so the same key and amount can still be paid. 'waits': everything else. The
   * network failed, the answer was lost, or the session is over: it may even have been paid.
   */
  function fate(row, error) {
    const code = String(error?.code ?? '');
    if (error?.unsent) return 'waits';
    if (code === 'session_ticket_cap' && row.type === 'tickets') return 'next_visit';
    return /cap|unknown_reason|amount_over_rule|bad_|duplicate|idem/.test(code) ? 'refused' : 'waits';
  }
  /** This visit's Ticket cap is full: every further row waits for the next visit without asking again. */
  let visitCapFull = false;

  async function send(row) {
    if (row.type === 'relic') {
      // The replay log rides in the event data (docs/SERVER-SIM.md); the SDK passes data through.
      const data = row.replay ? { boss: row.boss, replay: row.replay } : { boss: row.boss };
      const result = await sdk.reportEvent(BOSS_EVENT, data, row.key);
      if (result?.granted === RELIC && !state.relics.includes(RELIC)) {
        state.relics = [...state.relics, RELIC];
        state.message = 'Breakwater Coin earned. Nothing was ever kept in it. It shows in the hub and unlocks gear in the other games.';
      }
    } else if (row.type === 'tickets') {
      const result = await sdk.earnTickets(row.amount, CLEAR_REASON, row.key);
      // SDK 0.12.0: no live session (it ended mid-flush) answers ok:false and sends nothing. That
      // is not a credit: keep the row for the next visit and leave the balance alone.
      if (result?.ok === false) throw Object.assign(Error(result.reason || 'no_session'), { code: result.reason || 'no_session', unsent: true });
      if (typeof result?.balance === 'number') state.tickets = result.balance;
      if (result?.capped) state.message = 'Ticket cap reached for today.';
      clearStatus(row, 'paid');
    }
  }
  /** Updates state.lastClear when `row` is the latest clear's Tickets row. */
  function clearStatus(row, status, reason) {
    if (row.type !== 'tickets' || state.lastClear?.key !== row.key) return;
    state.lastClear = Object.defineProperty({ status, amount: row.amount, ...(reason ? { reason } : {}) }, 'key', { value: row.key });
  }

  async function flush() {
    if (!connected()) return;
    const done = new Set();
    for (const row of pending()) {
      // The session can end mid-flush (Return to hub). Without one the SDK answers {balance: 0}
      // and sends nothing, so the rest stay queued for the next visit.
      if (!connected()) break;
      if (visitCapFull && row.type === 'tickets') {
        clearStatus(row, 'next_visit');
        continue;
      }
      const held = handed.has(row.key);
      try {
        handed.add(row.key);
        await send(row);
        done.add(row.key);
      } catch (e) {
        const code = e?.code ?? '', end = fate(row, e);
        // The SDK forgets a row that was refused, and never saw one that it did not send.
        if (end !== 'waits' || (e?.unsent && !held)) handed.delete(row.key);
        if (end === 'refused') done.add(row.key);
        if (end === 'next_visit') visitCapFull = true;
        clearStatus(row, end === 'waits' ? 'queued' : end, end === 'refused' ? String(code) : '');
        noticeEnd(e);
        // The hub refuses a whole clear at a cap (it never credits part of one): say so, since the
        // clear screen already listed the Tickets as pending "within the hub's caps".
        if (end === 'next_visit') state.message = `Ticket cap reached for this hub visit. ${kept(row.key) === 'yes' ? 'Tickets above it are kept and sent on your next visit.' : 'This browser does not keep the Tickets above it for your next visit.'}`;
        if (row.type === 'tickets' && code === 'daily_ticket_cap') state.message = 'Ticket cap reached for today: that clear earned no Tickets.';
      }
    }
    dropPending(done);
    emit();
  }

  /**
   * Builds before the progress store kept each player's copy under P.legacyPlayerKey(player),
   * including clears made outside the hub while that player was the last to sign in here. That
   * progress was earned as this player, so it moves into their account, and the old key goes.
   */
  function migrateLegacyPlayerSave(playerId) {
    const key = P.legacyPlayerKey(playerId);
    let raw = null;
    try {
      raw = storage?.getItem(key) ?? null;
    } catch {
      return;
    }
    if (raw === null) return;
    const old = P.load(storage, key);
    progress.update((save) => P.merge(save, old));
    if (progress.persistent()) {
      try {
        storage.removeItem(key);
      } catch {
        /* kept; merging it again changes nothing */
      }
    }
  }

  async function connect() {
    if (!H?.createHubSdk) {
      progress.release();
      return;
    }
    state.status = 'connecting';
    emit();
    try {
      sdk = root.HubSDK.createHubSdk({ serverUrl: config.serverUrl, serverKey: config.serverKey, hubUrl: config.hubUrl });
      lastSdk = sdk;
      const init = await sdk.init(GAME_ID);
      const session = sdk.getSession?.();
      if (!session || !init?.playerId) {
        // Standalone: anything held while init ran is this browser's progress. The same when the
        // player had signed out before this page loaded: the next person here may be someone else,
        // so the page never shows the last player's own copy.
        state.status = sessionNow()?.status === 'ended' ? 'ended' : 'offline';
        sdk = null;
        progress.release();
        emit();
        return;
      }
      player = String(init.playerId);
      visitor = init;
      state.account = init.account ? { name: init.account.name ?? null, guest: init.account.guest === true } : null;
      state.status = 'online';
      sdk.onSessionState?.(sessionChanged);
      // A page can load after its 6 hours are over: nothing is earned then, but saves go on.
      noticeEnd();
      state.relics = Array.isArray(init.relics) ? [...init.relics] : [];
      initAnswer = init;
      tellSignedIn(true);
      // The account's own copy plus its cloud save, and anything won while init ran. The device
      // copy is not touched: progress made outside the hub stays with this browser.
      const attached = progress.attach(sdk, player);
      migrateLegacyPlayerSave(player);
      await attached;
      try {
        state.tickets = (await sdk.getTicketBalance()).balance;
      } catch {
        state.tickets = null;
      }
      emit();
      const waited = pending().length > 0;
      await queue(flush);
      // A reward whose first answer was lost gets that answer again, with the balance of back then.
      if (waited) await refreshTickets();
      // Neither holds up the page: The Remote for a story finished earlier, and the import question.
      void reportRemote();
      void findImport();
    } catch (e) {
      console.warn('hub connect failed', e);
      state.status = 'error';
      sdk = null;
      // A failed sign-in plays on as this browser; an attached account keeps its progress.
      if (progress.owner().kind !== 'account') progress.release();
      emit();
    }
  }

  /** What init answered for this visit's player (its `items`, `relics` and `account`). */
  let visitor = null;
  const remote = { facts: null, granted: [], busy: false, done: false };
  /**
   * Reports the finished story once the account's own save has the Remote, and says "You earned" only
   * after the hub's inventory shows the item (SDK 0.17.0). It counts in god mode and for guests.
   * Safe to call at any time: the SDK sends one key per page load, and again only when no answer came.
   */
  async function reportRemote() {
    if (!H?.reportGoal || !H.announceEarned || remote.done || remote.busy || !connected() || progress.owner().kind !== 'account') return;
    const flags = progress.get().story?.flags ?? {};
    if (!flags.got_remote) return;
    remote.busy = true;
    try {
      // Every account has the starters, so an empty list means that init could not read what is owned: ask once
      // more. Without an answer nobody knows, and the next menu asks again.
      if (!visitor.items?.length) {
        const owned = (await sdk.getInventory?.().catch(() => null))?.items ?? [];
        if (owned.length) visitor = { ...visitor, items: owned.map(({ id }) => id) };
      }
      const known = Boolean(visitor.items?.length);
      // Owned already, and still news: what a waiting report won while init ran (SDK 0.17.0 names it),
      // and what an earlier page reported and could not confirm.
      const news = NEWS_PREFIX + player;
      const fresh = [...(visitor.newItems ?? []), ...(readJson(news, null) === GOAL_ITEM ? [GOAL_ITEM] : [])];
      if (visitor.items?.includes(GOAL_ITEM) && !fresh.includes(GOAL_ITEM)) {
        remote.done = true;
        return;
      }
      const before = { ...visitor, items: visitor.items?.filter((id) => !fresh.includes(id)) };
      // The same for the whole page load: a second try has the same key, and the hub refuses a key whose data changed.
      remote.facts ??= { parts: Object.keys(flags).filter((flag) => flag.startsWith('remote_part_')).length };
      if (known) writeJson(news, GOAL_ITEM);
      const granted = await H.reportGoal(sdk, visitor, GOAL, remote.facts);
      if (granted.length) {
        remote.granted = granted;
        writeJson(news, GOAL_ITEM);
      }
      // An empty answer proves nothing: it may be lost. Then the inventory decides, if the old one is known.
      const look = remote.granted.length ? remote.granted : known ? [GOAL_ITEM] : [];
      const show = ({ text }) => {
        remote.done = true;
        forget(news);
        state.goal = text;
        emit();
      };
      await H.announceEarned(sdk, before, show, look);
      if (!remote.done && look.length && sdk?.supports?.('items.v1')) {
        state.goal = 'The Remote: the hub has not confirmed it yet';
        emit();
      }
    } catch (e) {
      console.warn('The Remote could not be reported', e);
    } finally {
      remote.busy = false;
    }
  }

  let offer = null;
  let importLooked = false;
  /**
   * Once a visit: is there progress in this browser to add to the account? Only on top of its cloud
   * save, so this runs again whenever the store says that a save has arrived there.
   */
  async function findImport() {
    if (importLooked || !connected() || progress.sync() !== 'synced') return;
    importLooked = true;
    offer = (await progress.importOffer?.()) ?? null;
    // Something was saved meanwhile, and then the store does not look.
    if (!offer && progress.sync() !== 'synced') importLooked = false;
    state.importOffer = offer ? { accountName: offer.accountName, summary: [...offer.summary] } : null;
    if (offer) emit();
  }
  /** The player's answer: 'accept', 'decline' ("Not mine"), or 'later', which stores nothing. Returns the words to show. */
  async function answerImport(answer) {
    const asked = offer;
    offer = null;
    state.importOffer = null;
    let text = '';
    if (asked && answer === 'accept') {
      const result = await asked.accept();
      text = H.IMPORT_TEXT[result]; // 'imported', 'pending' or 'failed'
      if (result !== 'failed') void reportRemote();
    } else if (asked && answer === 'decline') {
      await asked.decline();
      text = 'Nothing was added. This device will not ask you again.';
    }
    if (text) state.message = text;
    emit();
    return text;
  }

  /** The title menu: a good moment for what an earlier try could not finish. */
  function atMenu() {
    if (!connected()) return;
    if (pending().length) queue(flush);
    void reportRemote();
    void findImport();
  }

  /**
   * True while something won on this page is nowhere else, so that leaving the page loses it, also to sign in: this
   * browser refuses to store it, and no account has it. menus.js asks then, and hub-ui.js says so. What an earlier
   * page could still store, and what story-dialogue.js notes for a page that was only opened, does not count.
   */
  function unsaved() {
    if (unstored.some((r) => kept(r.key) === 'no')) return true;
    if (progress.persistent()) return false;
    const owner = progress.owner(), account = owner.kind === 'account';
    // The SDK sends an account's last save on the way out, for as long as the hub takes it.
    if (account && (connected() || sessionNow()?.savesContinue)) return false;
    const stored = P.load(storage, account ? `${P.STORAGE_KEY}@${owner.playerId}` : P.STORAGE_KEY);
    return P.IMPORT.from(progress.get(), account && inCloud ? P.merge(stored, inCloud) : stored) !== null;
  }

  // Only a page from a web server can come back from the hub, and only SDK 0.17.0 knows the way.
  const canSignIn = () => Boolean(lastSdk?.signIn && H?.beginHubVisit && config.serverKey && /^https?:$/.test(root.location?.protocol ?? ''));

  /** Shows Relics the hub already granted this account outside this page's own reports (online co-op). */
  function noteRelics(ids) {
    if (!connected() || !Array.isArray(ids)) return;
    const added = ids.filter((id) => typeof id === 'string' && !state.relics.includes(id));
    if (!added.length) return;
    state.relics = [...new Set([...state.relics, ...added])];
    emit();
  }

  /** Re-reads the balance from the hub, after Tickets this page did not earn itself (online co-op). */
  async function refreshTickets() {
    if (!connected()) return;
    try {
      const { balance } = await sdk.getTicketBalance();
      if (typeof balance === 'number') state.tickets = balance;
    } catch (e) {
      /* keep the last balance the hub gave */
      noticeEnd(e);
    }
    emit();
  }

  /** The run's replay log with its claim set to `kind`, or null when there is none or it is too big. */
  function claimed(replay, kind) {
    if (!replay || typeof replay !== 'object') return null;
    const log = { ...replay, claimed: { ...(replay.claimed || {}), kind } };
    try {
      if (JSON.stringify(log).length > MAX_REPLAY_BYTES) return null;
    } catch {
      return null;
    }
    return log;
  }

  /** Story flags and cabinet relics (revision 2). Same progress store as clears. */
  function recordStory(patch) {
    progress.update((save) => P.recordStory(save, patch, Date.now()));
    if (patch?.flags?.got_remote) void reportRemote();
  }

  /**
   * Progress half of a clear, called by game.js for every clear (full runs and phase-2 checkpoint
   * runs alike). Records the cleared level and any Sprotos it opens for whoever owns the progress
   * now: the hub account (its cloud save follows shortly) or this browser. Sends no hub events.
   * `level` is the 0-based LEVELS index. Returns the Sproto ids this clear unlocked.
   */
  function recordLocalClear(level) {
    let opened = [];
    progress.update((save) => {
      const next = P.recordClear(save, level, Date.now());
      opened = next.opened;
      return next.save;
    });
    return opened;
  }

  /**
   * Stores a full run's result ({ticks, hits, rank}) as the level's best if it beats the saved
   * one, through the progress store like every other change. Checkpoint and god-mode clears never
   * reach here. Returns { best, improved }.
   */
  function recordBest(level, result) {
    const first = P.recordBest(progress.get(), level, result, Date.now());
    if (!first.improved) return { best: first.best, improved: false };
    let out = first;
    progress.update((save) => {
      out = P.recordBest(save, level, result, Date.now());
      return out.save;
    });
    return { best: out.best, improved: out.improved };
  }

  /** Same as recordBest for a two-seat co-op clear, stored in coopBest apart from solo records. */
  function recordCoopBest(level, result) {
    const first = P.recordCoopBest(progress.get(), level, result, Date.now());
    if (!first.improved) return { best: first.best, improved: false };
    let out = first;
    progress.update((save) => {
      out = P.recordCoopBest(save, level, result, Date.now());
      return out.save;
    });
    return { best: out.best, improved: out.improved };
  }

  /**
   * Reports every first-boss win, including phase-2 retries, while connected to the hub.
   * Only full runs can earn Tickets. Progress reaches the cloud save through the progress store. `god` is true when god mode was on
   * at any point in the level, and `replay` is the full run's input log (runtime/story/replay.js).
   */
  function reportHubClear(level, god, replay, { checkpoint = false } = {}) {
    const firstBoss = level === FIRST_BOSS.level;
    if (checkpoint && !firstBoss) return;
    state.lastReplay = claimed(replay, 'clear');
    // Only clears made during a hub visit are sent, an ended one's on the account's next visit.
    // Offline clears still count for local progress.
    if (sessionEnded() || connected()) {
      // Level indexes 0-13 (levels 1-14, Redkev and Sprotel Bitcoin included) earn the same
      // arcade_clear Tickets. Anything outside the campaign stays save-only.
      if (!Number.isInteger(level) || level < 0 || level >= LEVEL_COUNT) {
        emit();
        return;
      }
      const rows = [];
      if (firstBoss) {
        const log = claimed(replay, 'boss');
        rows.push({ type: 'relic', boss: FIRST_BOSS.boss, key: `${BOSS_EVENT}:${FIRST_BOSS.boss}:${uuid()}`, ...(log ? { replay: log } : {}) });
      }
      // earnTickets(amount, reason, key) has no data field, so the clear's log cannot ride along.
      // It stays in state.lastReplay (not on the stored row, to keep the outbox small).
      if (!checkpoint && !god) rows.push({ type: 'tickets', amount: TICKETS_PER_CLEAR, level, key: `arcade:clear:${level}:${uuid()}` });
      const tickets = rows.find((r) => r.type === 'tickets');
      const status = state.status === 'ended' ? 'queued' : 'sending';
      state.lastClear = tickets ? Object.defineProperty({ status, amount: tickets.amount }, 'key', { value: tickets.key }) : { status: 'none' };
      addPending(rows);
      queue(flush);
    }
    emit();
  }

  root.ArcadeHub = {
    GAME_ID,
    RELIC,
    TICKETS_PER_CLEAR,
    get state() {
      return state;
    },
    connected,
    sessionEnded,
    endedText,
    canSignIn,
    unsaved,
    /** Whether the latest clear's unpaid Tickets outlive this page: 'yes', 'maybe' or 'no', for the clear screen's words. */
    clearKept: () => kept(state.lastClear?.key),
    /**
     * Leaves for the hub's sign-in, also to turn a guest into an account. The hub sends the player
     * back to this address. The SDK sends the last save first, and the session stays in this tab, so
     * Back on the hub goes on with it.
     */
    signIn() {
      if (!canSignIn()) return;
      // Back on the hub can bring this page out of the browser's cache as it was: start it anew.
      root.addEventListener?.('pageshow', (e) => {
        if (e.persisted) root.location.reload();
      });
      lastSdk.signIn(GAME_ID);
    },
    answerImport,
    atMenu,
    get sdk() {
      return lastSdk;
    },
    get init() {
      return initAnswer;
    },
    /** The progress store (hub SDK createProgressStore): owner(), sync(), flush() for checks. */
    progress,
    recordLocalClear,
    recordStory,
    recordCoopBest,
    recordBest,
    reportHubClear,
    refreshTickets,
    noteRelics,
    isUnlocked: (id) => P.isUnlocked(id, state.save, state.relics, state.unlockAll),
    // levels.js declares LEVELS with const, so it is a global binding but not a window property.
    lockReason: (id) => P.lockReason(id, typeof LEVELS !== 'undefined' ? LEVELS : undefined),
    onChange(fn) {
      listeners.add(fn);
      fn(state);
      return () => listeners.delete(fn);
    },
    exit() {
      const ended = sessionEnded();
      if (!sdk || !(ended || connected())) return;
      leaving = true;
      // SDK 0.9.0: send unsynced account progress as a keepalive save.put, so it outlives the page.
      // After an end that only works while the SDK says that saves go on. Else the account's copy
      // stays here, marked unsynced.
      exitFlushed = (!ended || sessionNow()?.savesContinue === true) && progress.flushKeepalive?.() === true;
      sdk.exit('return');
    },
    hubUrl: config.hubUrl,
    /** Nakama origin of the SDK ('' = same origin), for the co-op realtime socket (coop-net.js). */
    serverUrl: config.serverUrl,
    hubUrlFor,
    serverKeyFor,
    /** True from the first line on when a hub visit may be starting here (a ticket, or a session in this tab). */
    visitStarting,
    fromHub,
    signedIn,
    ready: connect().finally(() => tellSignedIn(false)),
  };
})(window);
