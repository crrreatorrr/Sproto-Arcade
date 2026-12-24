/* Sproto Arcade ↔ metaverse hub. Classic script; needs vendor/hub-sdk/dist/hub-sdk.iife.js and
 * story-progress.js first. Opened from the Bar cabinet the page carries a one-time `#t=` ticket:
 * the SDK redeems it (the login) and every call below talks to the hub. Opened directly or from
 * file://, init finds no session and the game plays offline with local progress only.
 *
 *  - First story boss (level 1, Fat Head Dave, boss id `bront`): every clear reports
 *    `arcade.boss_defeated`, including god mode and phase-2 retries. The server grants the Breakwater Coin once.
 *  - Every full boss/level clear without god mode: 20 Tickets (`arcade_clear`).
 *  - Progress (cleared levels, unlocked Sprotos, best results) lives in the hub SDK's progress
 *    store. It belongs to whoever earned it: the hub account during a hub visit (kept in this
 *    browser under the player's own key and synced to their cloud save, so it loads on any
 *    device), or this browser for play outside the hub. Browser progress never moves into an
 *    account, and one account's progress never shows for another.
 *  - A hub session can end mid-visit (refused token refresh, or the server closed the game
 *    session). Clears made after that are kept in the same per-account outbox and sent, under the
 *    same keys, on that account's next visit. Nothing is paid on an ended session. */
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
  // A replay log larger than this is not attached (docs/SERVER-SIM.md).
  const MAX_REPLAY_BYTES = 32768;
  // Per-player outbox, so a shared browser never sends one account's queued writes as another.
  // Relics come from the hub's init during a hub visit; play outside the hub uses none. (Builds
  // before the progress store also cached them under sproto-arcade-hub-relics:<player>.)
  const PENDING_PREFIX = 'sproto-arcade-hub-pending-v1:';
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
  const listeners = new Set();
  /** The hub account of this visit, set only while init gives a live session. */
  let player = null;
  try {
    storage?.removeItem(LAST_PLAYER_KEY);
  } catch {
    /* storage refused */
  }
  const H = root.HubSDK;
  const progress = H?.createProgressStore
    ? H.createProgressStore({
        key: P.STORAGE_KEY,
        model: P.MODEL,
        storage,
        onError: (e) => {
          console.warn('cloud save failed', e);
          noticeEnd(e);
        },
      })
    : deviceOnlyStore(P.STORAGE_KEY, P.MODEL, storage);
  // A portal ticket or a live session from earlier in this tab: until init says whose visit this
  // is, progress is held in memory, so it never lands in this browser's device copy by mistake.
  if (H?.hubVisitStarting?.(GAME_ID, root.location?.hash ?? '', sessionStore)) progress.hold();
  progress.subscribe(() => emit());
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
    status: 'offline', // offline | connecting | online | ended | error
    relics: [],
    tickets: null,
    /** The current progress (read-only): the account's during a hub visit, this browser's otherwise. */
    get save() {
      return progress.get();
    },
    message: '',
    lastReplay: null,
    /**
     * The Tickets of the latest clear reported this page load, for the clear screen: null before
     * any; {status:'none'} when it sends none (god mode, checkpoint); else {status, amount} with
     * status 'sending' until the hub answers, then 'paid', 'queued' (not answered yet: kept for a
     * later flush or visit) or 'refused' (with the hub's `reason`, e.g. a cap).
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
  // Set by exit(): the SDK drops the session on the way out, which is not a session that ended.
  let leaving = false;
  const queue = (job) => (syncing = syncing.then(job).catch((e) => console.warn('hub sync failed', e)));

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
  function writeJson(key, value) {
    try {
      storage?.setItem(key, JSON.stringify(value));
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
  const connected = () => state.status === 'online' && Boolean(player) && Boolean(sdk?.getSession?.());

  // SDK codes for a game session the hub will not take writes on any more.
  const ENDED_CODES = new Set(['session_closed', 'not_game_session']);
  /**
   * Marks this visit ended when the SDK says so: it reports no session any more (a refused
   * refresh), or `error` is the hub refusing a closed one. A network failure is neither.
   */
  function noticeEnd(error) {
    if (state.status !== 'online' || !player || leaving) return;
    if (!ENDED_CODES.has(error?.code) && sdk?.getSession?.()) return;
    state.status = 'ended';
    if (state.lastClear?.status === 'sending') clearStatus({ type: 'tickets', ...state.lastClear, key: state.lastClear.key }, 'queued');
    emit();
  }
  /** True once the hub session of this visit has ended. */
  function sessionEnded() {
    noticeEnd();
    return state.status === 'ended';
  }

  /** Writes that must reach the server survive reloads until acked (the SDK's own outbox covers a live session). */
  function pending() {
    if (!player) return [];
    const rows = readJson(PENDING_PREFIX + player, []);
    return Array.isArray(rows) ? rows.filter((r) => r && typeof r.key === 'string') : [];
  }
  function addPending(rows) {
    if (player && rows.length) writeJson(PENDING_PREFIX + player, [...pending(), ...rows].slice(-32));
  }
  /** Removes only the given keys, re-reading storage so rows added meanwhile survive. */
  function dropPending(keys) {
    if (!player || !keys.size) return;
    writeJson(PENDING_PREFIX + player, pending().filter((r) => !keys.has(r.key)));
  }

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
      try {
        await send(row);
        done.add(row.key);
      } catch (e) {
        const code = e?.code ?? '';
        // Caps and rule refusals are final; anything else (network, timeout, too_soon, no
        // session) stays queued.
        const final = !e?.unsent && /cap|unknown_reason|amount_over_rule|bad_|duplicate|idem/.test(String(code));
        if (final) done.add(row.key);
        clearStatus(row, final ? 'refused' : 'queued', final ? String(code) : '');
        noticeEnd(e);
        // The hub refuses a whole clear at a cap (it never credits part of one): say so, since the
        // clear screen already listed the Tickets as pending "within the hub's caps".
        if (row.type === 'tickets' && code === 'session_ticket_cap') state.message = 'Ticket cap reached for this hub visit: that clear earned no Tickets.';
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
        // Standalone: anything held while init ran is this browser's progress.
        state.status = 'offline';
        sdk = null;
        progress.release();
        emit();
        return;
      }
      player = String(init.playerId);
      state.status = 'online';
      state.relics = Array.isArray(init.relics) ? [...init.relics] : [];
      initAnswer = init;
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
      await queue(flush);
    } catch (e) {
      console.warn('hub connect failed', e);
      state.status = 'error';
      sdk = null;
      // A failed sign-in plays on as this browser; an attached account keeps its progress.
      if (progress.owner().kind !== 'account') progress.release();
      emit();
    }
  }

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
      // An ended session cannot save: the account's copy stays here, marked unsynced.
      exitFlushed = !ended && progress.flushKeepalive?.() === true;
      sdk.exit('return');
    },
    hubUrl: config.hubUrl,
    /** Nakama origin of the SDK ('' = same origin), for the co-op realtime socket (coop-net.js). */
    serverUrl: config.serverUrl,
    hubUrlFor,
    serverKeyFor,
    ready: connect(),
  };
})(window);
