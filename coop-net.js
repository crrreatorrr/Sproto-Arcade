/* Online two-seat co-op for story mode: Arcade co-op protocol v1 (docs/COOP.md), the client side of
 * the hub's `sproto_arcade_coop` Nakama match. Classic script for legacy.html; also loads in Node
 * (module.exports) so qa/coop-net.test.cjs can run two clients against qa/coop-mock-relay.cjs.
 *
 * Lockstep: both peers run the same simulation from the server-issued seed. Each tick needs both
 * seats' 10-bit input frames (runtime/story/replay.js masks). A peer's own frame for tick T is
 * sampled at T-4 (4-tick input delay) and sent in batches every 2 ticks; the server relays it to
 * the other seat, stamping the sender's seat. Every 60 ticks each peer sends its state hash; on a
 * mismatch, or when a seat comes back mid-run, the server sends OP_DESYNC naming the `source` seat:
 * that seat sends a snapshot (in parts) and the other restores it.
 * Rewards are never granted here: the server settles a match once and sends OP_OUTCOME. */
(function (root) {
  'use strict';
  const V = 1;
  const MATCH = 'sproto_arcade_coop';
  const GAME_ID = 'sproto-arcade';
  const OP = Object.freeze({ HELLO: 1, LOBBY: 2, START: 3, READY: 4, GO: 5, INPUT: 10, HASH: 11, DESYNC: 12, SNAPSHOT: 13,
    RESULT: 14, OUTCOME: 15, PEER: 16, SEAT_DROP: 17, PING: 18, CANCEL: 19 });
  const RPC = Object.freeze({ CREATE: 'arcade.coop_create', JOIN: 'arcade.coop_join', QUICK: 'arcade.coop_quick' });
  const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const INPUT_DELAY = 4, SEND_EVERY = 2, HASH_EVERY = 60;
  // Remote frames are kept this many ticks ahead of the local tick (the jitter buffer); the story
  // loop runs extra fixed steps to catch up when the buffer is fuller than this.
  const JITTER_TICKS = 6;
  // Frames stay this long after use, so a snapshot from a peer a few ticks behind can replay them.
  const HISTORY_TICKS = 240;
  // Once the partner is dropped for good they stay 50 s, see resend(). A line can die without a word: the SDK needs
  // up to 31 s to notice and then has 15 s to come back, and the hub gives the seat up after 25 s and 15 s.
  const ALONE_HISTORY_TICKS = 3000;
  const RTT_WARN_MS = 160, RTT_BLOCK_QUICK_MS = 250;
  // The hub relays at most this many frames per OP_INPUT (arcade_coop.ts MAX_FRAMES).
  const MAX_FRAMES = 32;
  // Snapshot parts, as the hub takes them (arcade_coop.ts SNAPSHOT_PART_BYTES, MAX_SNAPSHOT_PARTS):
  // the hub's socket closes on a message over 8,192 bytes, and a busy level's snapshot is 30 KB.
  const SNAPSHOT_PART_BYTES = 2048, MAX_SNAPSHOT_PARTS = 128;
  const RESYNC_TEXT = 'Resyncing with your partner…', AWAY_TEXT = 'Partner disconnected';
  // A peer stalled on its partner's frames resends its own recent frames this often: frames lost in
  // a network drop (the SDK drops sends while reconnecting, and the hub relays nothing to a seat
  // that is away) are never sent again otherwise, and both peers would wait for each other forever.
  const RESEND_MS = 500;
  // After this long stalled the page shows a waiting notice; after STALL_GIVE_UP_MS the run ends
  // with a message. The hub drops an absent seat after 15 s (SEAT_DROP), so a healthy match never
  // stalls that long.
  const WAIT_NOTICE_MS = 3000, STALL_GIVE_UP_MS = 30000;
  // The hub's reconnect grace for a seat: the SDK stops reconnecting after it (match closes).
  const RECONNECT_GIVE_UP_MS = 15000;
  // The longest pause between two tries. The seat is held for 15 s, so a longer pause could sleep through the rest of it.
  const RECONNECT_MAX_DELAY_MS = 1000;

  // The simulation this page runs (runtime/story/sim-version.js), so that the hub can pair equal ones and
  // play a match again (docs/COOP-CHECK.md). A hub that does not know the field ignores it.
  const sim = () => (root.ARCADE_SIM_VERSION ? { sim: root.ARCADE_SIM_VERSION } : {});

  const cleanCode = (text) => String(text ?? '').toUpperCase().split('').filter((c) => CODE_ALPHABET.includes(c)).join('').slice(0, 5);

  /**
   * Splits a snapshot into the `data` strings of its OP_SNAPSHOT parts, each part's JSON body at most
   * SNAPSHOT_PART_BYTES of UTF-8. Joined in order they are the same string: a cut never falls inside
   * a surrogate pair, which UTF-8 could not carry.
   */
  function splitSnapshot(tick, state) {
    const room = SNAPSHOT_PART_BYTES - JSON.stringify({ tick, part: MAX_SNAPSHOT_PARTS, parts: MAX_SNAPSHOT_PARTS, data: '' }).length;
    const out = [];
    let from = 0, used = 0;
    for (let i = 0; i < state.length;) {
      const c = state.codePointAt(i), length = c > 0xffff ? 2 : 1;
      // Bytes inside a JSON string: quotes and backslashes are escaped, and control characters and
      // lone surrogates can take six (\u001f).
      const bytes = c === 0x22 || c === 0x5c ? 2 : c < 0x20 || (c >= 0xd800 && c <= 0xdfff) ? 6 : c < 0x80 ? 1 : c < 0x800 ? 2 : c > 0xffff ? 4 : 3;
      if (used + bytes > room) { out.push(state.slice(from, i)); from = i; used = 0; }
      used += bytes;
      i += length;
    }
    out.push(state.slice(from));
    return out;
  }

  /**
   * The lockstep engine for one match, independent of the page and the network.
   * opts: {seat, send(op, payload), maskOf(frame), frameOf(mask), snapshot(), restore(state),
   *        mode(), onEvent(type, detail)}
   */
  function createLockstep(opts) {
    const { seat, send, maskOf, frameOf } = opts;
    const other = 1 - seat;
    const masks = [new Map(), new Map()];
    for (let t = 1; t <= INPUT_DELAY; t++) { masks[0].set(t, 0); masks[1].set(t, 0); }
    let nextLocal = INPUT_DELAY + 1, sentThrough = INPUT_DELAY;
    let drop = null; // {seat, tick} once the server has dropped a seat for good
    let highestRemote = INPUT_DELAY, desyncs = 0, closed = false;
    let source = 0; // the seat whose snapshot the hub relays (OP_DESYNC `source`)
    let rejoin = false; // the last OP_DESYNC was a request after a rejoin, not a failed check
    let result = null; // this seat's OP_RESULT: its run is over
    let snap = null; // {tick, parts}: the last snapshot sent
    let incoming = null; // {tick, parts, got, data}: a snapshot arriving in parts
    const frameCache = [];
    const frame = (mask) => frameCache[mask] || (frameCache[mask] = frameOf(mask));
    const emit = (type, detail) => opts.onEvent?.(type, detail);

    // Sends this seat's frames `from`..`through` in hub-sized batches. False when any batch was
    // dropped (the SDK's send returns false while the socket is down; older SDKs return nothing).
    function sendFrames(from, through) {
      for (let start = from; start <= through; start += MAX_FRAMES) {
        const out = [];
        for (let t = start; t <= Math.min(through, start + MAX_FRAMES - 1); t++) out.push(masks[seat].get(t));
        if (send(OP.INPUT, { seat, from: start, frames: out }) === false) return false;
      }
      return true;
    }
    function flush(force = false) {
      const pending = nextLocal - 1 - sentThrough;
      // Nobody waits for the frames of a seat that plays on alone. It sends full batches, so that all a break held
      // back and all of resend() fit the hub's match queue (256 messages; it drops the rest) at once.
      if (pending <= 0 || pending < (drop ? MAX_FRAMES : force ? 1 : SEND_EVERY)) return;
      // A dropped batch stays pending and goes out with the next one.
      if (sendFrames(sentThrough + 1, nextLocal - 1)) sentThrough = nextLocal - 1;
    }
    // The same tick is always sent as the same parts: the hub can hold some of them from before a drop.
    function sendSnapshot(tick) {
      if (snap?.tick !== tick) {
        const state = opts.snapshot?.();
        if (typeof state !== 'string') return;
        snap = { tick, parts: splitSnapshot(tick, state) };
      }
      const parts = snap.parts.length;
      if (parts <= MAX_SNAPSHOT_PARTS) snap.parts.forEach((data, part) => send(OP.SNAPSHOT, { tick, part, parts, data }));
    }
    // Adds one snapshot part; returns the whole state once every part is here. Parts may repeat or
    // come in any order; parts of an older snapshot than the newest one seen are ignored.
    function addPart({ tick, part, parts, data } = {}) {
      if (!Number.isInteger(tick) || !Number.isInteger(part) || !Number.isInteger(parts) || typeof data !== 'string') return null;
      if (parts < 1 || parts > MAX_SNAPSHOT_PARTS || part < 0 || part >= parts) return null;
      if (incoming && tick < incoming.tick) return null;
      if (!incoming || tick > incoming.tick || parts !== incoming.parts) incoming = { tick, parts, got: 0, data: [] };
      if (incoming.data[part] !== undefined) return null;
      incoming.data[part] = data;
      return ++incoming.got === parts ? incoming.data.join('') : null;
    }
    return {
      seat,
      /** Records this peer's input for tick `tick + INPUT_DELAY` (once per tick) and sends batches. */
      sample(tick, input) {
        if (closed) return;
        const mask = maskOf(input), before = nextLocal;
        while (nextLocal <= tick + INPUT_DELAY) {
          masks[seat].set(nextLocal, mask);
          nextLocal++;
        }
        // Batches of SEND_EVERY ticks; while waiting on the partner, send whatever is pending.
        flush(nextLocal === before);
      },
      /**
       * Called while stalled waiting for the partner's frame for `tick`: sends again every frame the
       * partner can still be missing. The partner has run at least to tick - 1 - INPUT_DELAY (its
       * frames for tick - 1 arrived here), so it needs this seat's frames from there on. A frame
       * the partner already has is the same mask again, so a resend never changes the run.
       * A seat that plays on alone never waits, so what was on its way when its connection broke can be
       * long past. The hub still needs every frame (docs/COOP-CHECK.md): all that are kept go out again.
       */
      resend(tick) {
        if (closed) return;
        const from = drop ? masks[seat].keys().next().value : Math.max(1, tick - 1 - INPUT_DELAY);
        if (from < nextLocal && sendFrames(from, nextLocal - 1)) sentThrough = Math.max(sentThrough, nextLocal - 1);
      },
      /** OP_INPUT from the server: the other seat's frames (the server stamps `seat`). */
      receive(payload) {
        const s = payload?.seat;
        if (s !== other || !Number.isInteger(payload.from) || !Array.isArray(payload.frames)) return;
        payload.frames.forEach((mask, i) => {
          if (Number.isInteger(mask) && mask >= 0 && mask < 1024) masks[s].set(payload.from + i, mask);
        });
        highestRemote = Math.max(highestRemote, payload.from + payload.frames.length - 1);
      },
      maskFor(s, tick) {
        if (masks[s].has(tick)) return masks[s].get(tick);
        // A dropped seat plays no input from the agreed drop tick on (and nothing it never sent).
        if (drop && s === drop.seat) return 0;
        return undefined;
      },
      ready(tick) { return this.maskFor(0, tick) !== undefined && this.maskFor(1, tick) !== undefined; },
      /** Both seats' frames for `tick`; `dropSeat` is set on the agreed drop tick. */
      take(tick) {
        const out = [frame(this.maskFor(0, tick)), frame(this.maskFor(1, tick))];
        if (drop && drop.tick === tick) out.dropSeat = drop.seat;
        const oldest = tick - (drop ? ALONE_HISTORY_TICKS : HISTORY_TICKS);
        for (const m of masks) for (const t of m.keys()) if (t < oldest) m.delete(t);
        return out;
      },
      /** How many ticks ahead of `tick` both seats' frames are available (for catch-up). */
      buffered(tick) { let n = 0; while (this.ready(tick + n + 1)) n++; return n; },
      afterTick(tick, hash, mode) {
        if (closed) return;
        if (tick % HASH_EVERY === 0) send(OP.HASH, { tick, hash: hash() });
        if (mode === 'lost') this.wiped(tick);
      },
      wiped(tick) { if (result?.status !== 'wipe') this.sendResult({ status: 'wipe', level: opts.level, tick, god: false }); },
      sendResult(value) {
        if (closed) return;
        result = value;
        // A lone seat's result ends the match on the hub at once, before rejoined() can send anything again.
        if (drop) this.resend(value.tick + 1);
        send(OP.RESULT, value);
      },
      /** A seat came back mid-run: whatever either seat sent around the drop may be lost, so send it again. */
      rejoined(tick) {
        this.resend(tick + 1);
        if (result && !closed) send(OP.RESULT, result);
      },
      /**
       * OP_DESYNC: the source seat (seat 0 unless the hub names one) answers with its state; the
       * server ends the match after the third failed check.
       */
      desync(payload, tick) {
        // The request after a lone seat's own rejoin: there is no partner to send a snapshot to.
        if (drop) return;
        desyncs = payload?.count ?? desyncs + 1;
        source = payload?.source === 1 ? 1 : 0;
        rejoin = payload?.resync === 'rejoin';
        incoming = null;
        // A finished run stays finished: after a rejoin the partner needs only the last frames
        // (rejoined), and a won state has nothing left to play from.
        if (result && (rejoin || result.status !== 'wipe')) return;
        emit('desync', { tick: payload?.tick, count: desyncs });
        if (seat === source) sendSnapshot(tick);
      },
      /** OP_SNAPSHOT relayed to the seat that is not the source, whole or in parts: restore it. */
      snapshot(payload) {
        if (seat === source || (result && rejoin)) return;
        const text = typeof payload?.state === 'string' ? payload.state : addPart(payload ?? undefined);
        if (text === null) return;
        opts.restore?.(text);
        snap = null;
        result = null;
        emit('restored', { tick: payload.tick });
        // The source had already lost: no more ticks run here, so report the wipe now.
        if (opts.mode?.() === 'lost') this.wiped(payload.tick);
      },
      seatDrop(payload) {
        if (!Number.isInteger(payload?.seat) || !Number.isInteger(payload?.tick)) return;
        drop = { seat: payload.seat, tick: payload.tick };
        emit('seat-drop', drop);
      },
      get desyncs() { return desyncs; },
      get finished() { return result !== null; },
      get highestRemote() { return highestRemote; },
      close() { closed = true; },
      JITTER_TICKS,
    };
  }

  /**
   * Hub transport: the hub SDK's realtime socket (HubSDK.realtimeFromSdk) on the page's hub session,
   * at the same Nakama origin as hub-link.js's SDK ('' is same-origin /ws). RPC errors the hub
   * answers in the body ({error, message}) are thrown by the SDK as HubSdkError with that code.
   * Returns null without a session (offline play). `once` is for a single room (party.js): the socket closes with it.
   */
  function hubTransport({ once = false } = {}) {
    const H = root.HubSDK, hub = root.ArcadeHub, sdk = hub?.sdk;
    if (!H?.realtimeFromSdk || !sdk) return null;
    // ArcadeHub.sdk is kept after a failed or standalone init (feedback uses it), and it can still
    // hold a cached session; only a live hub visit can open a co-op match.
    if (hub.connected && !hub.connected()) return null;
    // Reconnect for as long as the hub keeps the seat; after that the match closes (rejoin_failed)
    // and the page says the connection was lost, instead of reconnecting forever behind a frozen run.
    const rt = H.realtimeFromSdk(sdk, { serverUrl: hub.serverUrl ?? '', reconnect: { giveUpAfterMs: RECONNECT_GIVE_UP_MS, maxDelayMs: RECONNECT_MAX_DELAY_MS } });
    if (!rt) return null;
    return {
      async rpc(id, body) { await rt.connect(); return rt.rpc(id, body); },
      async join(matchId) {
        let match;
        try {
          await rt.connect();
          match = await rt.joinMatch({ matchId });
        } catch (e) {
          if (once) rt.disconnect();
          throw e;
        }
        return {
          // SDK 0.12.0: while the socket is reconnecting, queued sends go out right after the
          // re-join (send returns false only when the match is closed). A PING is not queued: a
          // stale one would read as a huge round trip.
          send: (op, payload) => match.send(op, JSON.stringify(payload), op === OP.PING ? undefined : { queue: true }),
          onMessage: (cb) => match.onMessage((msg) => { let data = null; try { data = msg.json(); } catch { data = null; } cb(Number(msg.opCode), data); }),
          onClose: (cb) => match.onClose?.(cb),
          onRejoin: (cb) => match.onRejoin?.(cb),
          leave: () => {
            const left = match.leave();
            if (once) void Promise.resolve(left).catch(() => {}).then(() => rt.disconnect());
            return left;
          },
        };
      },
    };
  }

  /**
   * One online session from lobby to outcome. `hooks` connect it to the story page:
   *  start({levelIndex, pilots, seed, seat, names, net}) -> Promise<{go()}>, the sim API (hash,
   *  snapshot, restore), and ui(text) for the lobby panel.
   */
  function createSession({ transport, hooks, now = () => Date.now(), timers = root }) {
    let match = null, lockstep = null, seat = null, start = null, started = false, saidReady = false, rtt = null, pingTimer = null, closed = false;
    const listeners = new Set();
    let stalledSince = null, lastResend = 0, resyncTick = 0;
    // waiting: whole seconds the run has been stalled on the partner (0 = not stalled, or briefly).
    // reason: why a match was cancelled or lost, as a code for the page's own words.
    const state = { phase: 'idle', code: '', level: null, seats: [], message: '', reason: '', outcome: null, peer: null, waiting: 0 };
    const update = (patch) => { Object.assign(state, patch); for (const cb of listeners) cb(state); };

    function send(op, payload) { return match ? match.send(op, payload) : false; }
    function validStart(d) {
      return Boolean(d) && (d.seat === 0 || d.seat === 1) && Number.isInteger(d.levelIndex) && d.levelIndex >= 0 && d.levelIndex < LEVEL_IDS.length &&
        Array.isArray(d.pilots) && d.pilots.length === 2 && d.pilots.every((p) => typeof p === 'string' && p) && Number.isFinite(d.seed);
    }
    /** The run cannot go on (connection lost, or a stall past STALL_GIVE_UP_MS): end it and say why. */
    function lost(message, reason = '') {
      if (closed || state.phase === 'done' || state.phase === 'cancelled' || state.phase === 'error') return;
      update({ phase: 'error', message, reason, waiting: 0 });
      hooks.lost?.(message);
      api.close();
    }
    /** Once per story frame from ready(): resends while stalled, then a notice, then gives up. */
    function stall(ok, tick) {
      if (ok) {
        stalledSince = null;
        if (state.waiting) update({ waiting: 0 });
        return;
      }
      const t = now();
      if (stalledSince === null) { stalledSince = t; lastResend = t; return; }
      if (t - lastResend >= RESEND_MS) { lastResend = t; lockstep.resend(tick); }
      const waited = t - stalledSince;
      if (waited >= STALL_GIVE_UP_MS) { lost('No input from your partner for ' + Math.round(STALL_GIVE_UP_MS / 1000) + ' s, so the match ended. No rewards.'); return; }
      const seconds = waited >= WAIT_NOTICE_MS ? Math.floor(waited / 1000) : 0;
      if (seconds !== state.waiting) update({ waiting: seconds });
    }
    function onLockstep(type, detail) {
      const patch = { lastEvent: { type, ...detail } };
      if (type === 'desync') { patch.message = RESYNC_TEXT; resyncTick = hooks.tick?.() ?? 0; }
      if (type === 'restored' && state.message === RESYNC_TEXT) patch.message = '';
      if (type === 'seat-drop') patch.message = 'Your partner left. Boss health returns to solo.';
      update(patch);
    }
    /** OP_GO, once: a second one must not restart a run in progress. */
    function go() {
      if (!api.run || state.phase !== 'ready') return;
      update({ phase: 'play' });
      api.run.go();
    }
    /**
     * OP_LOBBY after the start: the hub sends it whenever a seat comes back. The match goes on, so
     * the phase stays; what was sent around the drop can be lost, so it is sent again.
     */
    function rejoined(seats) {
      const away = state.peer?.present === false && seats.some((s) => s?.seat === 1 - seat && s.present);
      // Both seats were away: this one never got the partner's OP_PEER.
      if (away) update({ peer: { seat: 1 - seat, present: true, graceS: 0 }, message: state.message.startsWith(AWAY_TEXT) ? '' : state.message });
      if (state.phase === 'play') lockstep.rejoined(hooks.tick?.() ?? 0);
      else if (state.phase === 'ready') send(OP.READY, {});
    }
    function onMessage(op, data) {
      if (closed) return;
      switch (op) {
        case OP.LOBBY: {
          const seats = Array.isArray(data?.seats) ? data.seats : [];
          update({ ...(started ? {} : { phase: 'lobby' }), code: data?.code ?? state.code, level: data?.level ?? state.level, seats });
          if (started) rejoined(seats);
          break;
        }
        case OP.START: {
          if (started || closed) return;
          // Checked before anything loads: a malformed START would throw here or load a level
          // that does not exist.
          if (!validStart(data)) { update({ phase: 'error', message: 'The hub sent a match start this page cannot play.' }); api.close(); return; }
          started = true;
          seat = data.seat;
          start = data;
          update({ phase: 'loading' });
          const net = api;
          lockstep = createLockstep({
            seat, level: LEVEL_IDS[data.levelIndex], send,
            maskOf: hooks.maskOf, frameOf: hooks.frameOf,
            snapshot: hooks.snapshot, restore: hooks.restore, mode: hooks.mode, onEvent: onLockstep,
          });
          Promise.resolve(hooks.start({ levelIndex: data.levelIndex, pilots: data.pilots, seed: data.seed >>> 0, seat, names: data.names, net }))
            .then((run) => { api.run = run; send(OP.READY, {}); update({ phase: 'ready' }); })
            .catch(() => { update({ phase: 'error', message: 'Could not load the level.' }); api.close(); });
          break;
        }
        case OP.GO: go(); break;
        case OP.INPUT:
          lockstep?.receive(data);
          // The partner is playing, so the hub's GO was lost in a drop.
          go();
          break;
        // Before GO there is no run to copy or replace.
        case OP.DESYNC: if (state.phase === 'play') lockstep.desync(data, hooks.tick?.() ?? 0); break;
        case OP.SNAPSHOT: if (state.phase === 'play') lockstep.snapshot(data); break;
        case OP.SEAT_DROP: lockstep?.seatDrop(data); break;
        case OP.PEER: update({ peer: data, message: data?.present ? '' : AWAY_TEXT + ' · waiting ' + (data?.graceS ?? 15) + ' s' }); break;
        case OP.PING:
          if (data && Number.isFinite(data.c)) { rtt = Math.max(0, now() - data.c); update({ rtt }); }
          break;
        case OP.OUTCOME: {
          // The hub settles a match once: a repeat changes nothing.
          if (state.phase === 'done') break;
          // Settled while this seat still plays (three failed checks): no more frames will come.
          const cut = state.phase === 'play' && !lockstep.finished;
          update({ phase: 'done', outcome: data, message: '', waiting: 0 });
          hooks.outcome?.(data);
          if (cut) hooks.cancel?.({ reason: data?.reason === 'desync' ? 'the two games stopped matching' : data?.reason });
          break;
        }
        case OP.CANCEL: update({ phase: 'cancelled', reason: data?.reason ?? '', message: 'Match cancelled: ' + (data?.reason ?? 'unknown') }); hooks.cancel?.(data); break;
      }
    }
    function hello(ownLevel) {
      send(OP.HELLO, { v: V, pilot: hooks.pilot(), ...(ownLevel ? { level: hooks.level() } : {}), ...sim() });
    }
    // HELLO names the level only for a room this player chose the level of (create, quick). A
    // player joining by code takes the room's level from START: the hub cancels a HELLO whose
    // level differs from the room's (level_mismatch), and the joiner's title-card pick may differ.
    // In a party's room HELLO waits for the player (joinMatch, sayReady): it starts the run.
    async function enter(matchId, extra = {}, { ownLevel = true, sayHello = true } = {}) {
      if (closed) return;
      const joined = await transport.join(matchId);
      // Left (Leave, or another Create/Join) while the socket was joining: leave the match again
      // instead of saying HELLO from a session the page no longer holds (a ghost seat).
      if (closed) {
        try { joined?.leave(); } catch { /* already gone */ }
        return;
      }
      match = joined;
      match.onMessage(onMessage);
      // The SDK closes the match when it gives up reconnecting (rejoin_failed) or the hub ends it.
      // After OUTCOME or CANCEL that is expected; mid-match the run cannot go on.
      match.onClose?.((reason) => { if (match === joined && reason !== 'left') lost('Lost the connection to the hub, so the match ended. No rewards.', reason); });
      if (sayHello) hello(ownLevel);
      // Before the start the hub frees the seat of a lost connection, and the new one has not said HELLO.
      else match.onRejoin?.(() => { if (saidReady && !started && !closed) hello(false); });
      update({ ...(started ? {} : { phase: 'lobby' }), ...extra });
      pingTimer = timers.setInterval?.(() => send(OP.PING, { c: now() }), 2000) ?? null;
      send(OP.PING, { c: now() });
    }
    const api = {
      state,
      onChange(cb) { listeners.add(cb); return () => listeners.delete(cb); },
      async create() {
        if (hooks.level() == null) throw Object.assign(Error('Online co-op covers the boss levels: pick one in Start at.'), { code: 'bad_level' });
        const placed = await transport.rpc(RPC.CREATE, { level: hooks.level(), pilot: hooks.pilot() });
        await enter(placed.match_id ?? placed.matchId, { code: placed.code ?? '' });
      },
      async join(code) {
        const clean = cleanCode(code);
        if (clean.length !== 5) throw Object.assign(Error('A room code is 5 characters.'), { code: 'bad_code' });
        let placed;
        try { placed = await transport.rpc(RPC.JOIN, { code: clean }); } catch (e) {
          // The hub may answer not_found/full as an RPC error instead of in the body.
          const answer = [e?.code, e?.message].find((v) => v === 'not_found' || v === 'full');
          if (answer) placed = { error: answer }; else throw e;
        }
        if (placed?.error) throw Object.assign(Error(placed.error === 'full' ? 'That room is full.' : 'No room with that code.'), { code: placed.error });
        await enter(placed.match_id ?? placed.matchId, { code: clean }, { ownLevel: false });
      },
      async quick() {
        if (hooks.level() == null) throw Object.assign(Error('Online co-op covers the boss levels: pick one in Start at.'), { code: 'bad_level' });
        const placed = await transport.rpc(RPC.QUICK, { level: hooks.level(), pilot: hooks.pilot(), ...sim() });
        await enter(placed.match_id ?? placed.matchId);
      },
      /**
       * The room of a party's trip, by its match id. The player is in it and not ready yet: sayReady() says HELLO, and
       * the run starts when both have. START can come without it: the page was loaded again during the run.
       */
      async joinMatch(matchId) { await enter(matchId, {}, { ownLevel: false, sayHello: false }); },
      sayReady() {
        if (!match || closed || started || saidReady) return;
        saidReady = true;
        hello(false);
      },
      // The story loop's side of the lockstep (game.js storyFrame).
      sample(tick, input) { lockstep?.sample(tick, input); },
      ready(tick) {
        if (!lockstep) return false;
        const ok = lockstep.ready(tick);
        if (state.phase === 'play') stall(ok, tick);
        return ok;
      },
      take(tick) {
        // The seat that sent the snapshot hears nothing back: a second of play says it worked.
        if (state.message === RESYNC_TEXT && tick > resyncTick + HASH_EVERY) update({ message: '' });
        return lockstep.take(tick);
      },
      buffered(tick) { return lockstep ? lockstep.buffered(tick) : 0; },
      afterTick(tick, hash, mode) { lockstep?.afterTick(tick, hash, mode); },
      sendResult(result) { lockstep?.sendResult(result); },
      get rtt() { return rtt; },
      get seat() { return seat; },
      get lockstep() { return lockstep; },
      close() {
        if (state.message === RESYNC_TEXT) update({ message: '' });
        closed = true;
        if (pingTimer !== null) timers.clearInterval?.(pingTimer);
        pingTimer = null;
        lockstep?.close();
        const m = match;
        match = null;
        try { m?.leave(); } catch { /* already gone */ }
      },
    };
    return api;
  }

  // Stage ids by level index, for OP_RESULT.level (filled by the page from LEVELS when it loads).
  const LEVEL_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

  // The hub match credited the rewards itself. The hub bar shows them: the Relics are named in the
  // outcome (they can come without Tickets, at a cap), the Ticket balance is read again.
  function noteRewards(o) {
    root.ArcadeHub?.noteRelics?.(o?.rewards?.relics);
    if (o?.rewards?.tickets > 0) root.ArcadeHub?.refreshTickets?.();
  }

  /** What a session needs of the story page, for the lobby below and a party's room (party.js). `page`: {level, pilot, start}. */
  const storyHooks = (page) => ({
    level: page.level, pilot: page.pilot,
    maskOf: (f) => root.ArcadeReplay.maskOf(f), frameOf: (m) => root.ArcadeReplay.frameOf(m),
    start: (info) => page.start(info),
    tick: () => root.ArcadeStoryCoop?.state()?.tick ?? 0,
    snapshot: () => root.ArcadeStoryCoop?.snapshot?.(),
    restore: (s) => root.ArcadeStoryCoop?.restore?.(s),
    mode: () => root.ArcadeStoryCoop?.state()?.mode,
    outcome: (o) => { root.ArcadeStoryCoop?.showOutcome?.(describeOutcome(o)); root.ArcadeStoryCoop?.settle?.(o); noteRewards(o); },
    // An outcome without a run on this page (party.js): there is no result screen to write on.
    settled: noteRewards,
    cancel: (c) => root.ArcadeStoryCoop?.cancel?.(c?.reason),
    lost: (text) => root.ArcadeStoryCoop?.lost?.(text),
  });

  // ---- Lobby panel on the title card (browser only).
  function openLobby(panel, page) {
    if (!panel || panel.dataset.ready) return;
    const transport = root.ArcadeCoopNet.transport?.() ?? hubTransport();
    const el = (tag, attrs = {}, text = '') => { const n = root.document.createElement(tag); Object.assign(n, attrs); if (text) n.textContent = text; return n; };
    if (!transport) {
      if (panel.dataset.waiting) return;
      panel.dataset.waiting = '1';
      const hub = root.ArcadeHub, connecting = hub?.state?.status === 'connecting';
      const note = el('p', {}, connecting ? 'Connecting to the hub…' : 'Online co-op unavailable: it needs a hub session. Open Sproto Arcade from the hub to play online; Local 2P works here.');
      panel.append(note);
      // Opened while the hub sign-in is still running: build the lobby once it settles.
      if (connecting && hub.onChange) {
        let done = false, off = null;
        off = hub.onChange((s) => {
          if (done || s.status === 'connecting') return;
          done = true;
          off?.();
          delete panel.dataset.waiting;
          if (hub.connected?.()) { panel.textContent = ''; openLobby(panel, page); }
          else note.textContent = 'Online co-op unavailable: it needs a hub session. Open Sproto Arcade from the hub to play online; Local 2P works here.';
        });
        if (done) off?.();
      }
      return;
    }
    panel.dataset.ready = '1';
    const status = el('p', { role: 'status' }), seats = el('p'), code = el('input', { maxLength: 5, placeholder: 'CODE', ariaLabel: 'Room code', size: 6 });
    const buttons = [el('button', { type: 'button' }, 'Create room'), el('button', { type: 'button' }, 'Join'), el('button', { type: 'button' }, 'Quick match'), el('button', { type: 'button' }, 'Leave')];
    panel.append(el('div', {}, ''), status, seats);
    panel.firstChild.append(buttons[0], code, buttons[1], buttons[2], buttons[3]);
    let session = null;
    const hooks = storyHooks(page);
    function paint(s) {
      const badge = s.rtt == null ? '' : ' · RTT ' + Math.round(s.rtt) + ' ms' + (s.rtt > RTT_WARN_MS ? ' (laggy)' : '');
      status.textContent = (s.code ? 'Room ' + s.code + ' · ' : '') + ({ idle: 'Not connected', lobby: 'Waiting for a partner', loading: 'Loading the level…', ready: 'Ready', play: 'Playing', done: 'Match over', cancelled: '', error: '' }[s.phase] ?? s.phase) + badge + (s.message ? ' · ' + s.message : '');
      seats.textContent = s.seats.map((x) => 'P' + (x.seat + 1) + ': ' + (x.name || '…') + (x.pilot ? ' (' + x.pilot + ')' : '') + (x.present === false ? ' · away' : '')).join('   ');
    }
    function fresh() {
      session?.close();
      session = createSession({ transport, hooks });
      session.onChange((s) => {
        paint(s);
        // Quick match is refused above 250 ms; a room the player made or joined only warns.
        if (s.phase === 'lobby' && s.quick && s.rtt > RTT_BLOCK_QUICK_MS) { session.close(); status.textContent = 'Quick match needs under ' + RTT_BLOCK_QUICK_MS + ' ms to the server. Try a room code with a friend.'; }
      });
      return session;
    }
    // Room-code and level errors are the player's to fix; anything else (the hub has no co-op match
    // or RPC yet, or cannot be reached) means online co-op is not available right now.
    // Only the request of the session still open reports its error: a slow Create that fails after
    // the player pressed Join (or Leave) must not close the newer session.
    const run = (make) => {
      const s = fresh();
      return make(s).catch((e) => { if (session !== s) return; s.close(); status.textContent = unavailableMessage(e); });
    };
    buttons[0].onclick = () => run((s) => s.create());
    buttons[1].onclick = () => run((s) => s.join(code.value));
    buttons[2].onclick = () => run(async (s) => { await s.quick(); s.state.quick = true; });
    buttons[3].onclick = () => { session?.close(); session = null; paint({ phase: 'idle', code: '', seats: [], message: '' }); };
  }
  const PLAYER_ERRORS = new Set(['bad_code', 'not_found', 'full', 'bad_level']);
  // Hub answers that are temporary: show the hub's own text ("Too many rooms. Try again in a minute.").
  const RETRY_ERRORS = new Set(['rate_limited', 'busy']);
  function unavailableMessage(e) {
    if (PLAYER_ERRORS.has(e?.code)) return e.message;
    if (RETRY_ERRORS.has(e?.code) && e.message) return e.message;
    return 'Online co-op unavailable: the hub could not open a co-op match right now. Local 2P works on this device.';
  }
  // Why the hub paid a clear no Tickets (OP_OUTCOME rewards.refused, arcade_coop.ts paySeat).
  function refusedText(code) {
    if (code === 'daily_ticket_cap') return 'today\'s Ticket cap is reached';
    if (code === 'session_ticket_cap') return 'this hub visit\'s Ticket cap is reached';
    return 'the hub refused them (' + code + ')';
  }
  // The hub sends a Relic's id; its name is the same words: breakwater_coin is the Breakwater Coin.
  const relicName = (id) => String(id).split('_').map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
  function describeOutcome(o) {
    if (!o) return '';
    const r = o.rewards || {}, parts = [];
    if (r.tickets) parts.push('+' + r.tickets + ' Tickets');
    for (const relic of r.relics || []) parts.push('Relic: ' + relicName(relic));
    if (o.status === 'clear' && r.refused) {
      if (!parts.length) return 'No Tickets for this match: ' + refusedText(String(r.refused)) + '.';
      parts.push('No Tickets: ' + refusedText(String(r.refused)) + '.');
    }
    return o.status === 'clear' && parts.length ? 'Hub rewards: ' + parts.join(' · ') : 'No rewards for this match' + (o.reason ? ' (' + o.reason + ')' : '') + '.';
  }

  const ArcadeCoopNet = { V, MATCH, GAME_ID, OP, RPC, CODE_ALPHABET, INPUT_DELAY, SEND_EVERY, HASH_EVERY, JITTER_TICKS, RTT_WARN_MS, RTT_BLOCK_QUICK_MS,
    MAX_FRAMES, SNAPSHOT_PART_BYTES, MAX_SNAPSHOT_PARTS, RESEND_MS, WAIT_NOTICE_MS, STALL_GIVE_UP_MS, RECONNECT_GIVE_UP_MS, RECONNECT_MAX_DELAY_MS,
    cleanCode, splitSnapshot, createLockstep, createSession, hubTransport, storyHooks, openLobby, describeOutcome, unavailableMessage, transport: null };
  root.ArcadeCoopNet = ArcadeCoopNet;
  if (typeof module !== 'undefined' && module.exports) module.exports = ArcadeCoopNet;
})(typeof globalThis !== 'undefined' ? globalThis : this);
