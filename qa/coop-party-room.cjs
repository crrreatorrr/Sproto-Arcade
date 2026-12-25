/* The co-op room of a party's trip, for the SDK's mock hub: hub.realtime.registerMatch(ROOM, partyRoom()).
 * A small stand-in for `sproto_arcade_coop` with a roster (hub docs/contracts/social-travel.md, "Sproto Arcade").
 * As there: only the two travellers get in, the code is empty, HELLO from both starts the run and counts only for the
 * connection that said it, a seat that is left before the start is free again, a page that comes back mid-run gets START
 * and both get DESYNC resync:"rejoin", a second connection of a player replaces the first, and a room that is over
 * refuses with `ended`.
 * Inputs and snapshots are passed on; hashes, time limits and rewards are not checked here. `rooms` lists the rooms, and
 * the test calls one off with room.cancel(reason) and sets what it pays in room.rewards. Messages are handled in hub.realtime.tick(). Not production code. */
'use strict';
const { OP } = require('./coop-mock-relay.cjs');
const ROOM = 'sproto_arcade_coop';

function partyRoom({ seed = 7 } = {}) {
  const rooms = [];
  const live = (room, but = -1) => room.seats.flatMap((s) => (s?.at && s.seat !== but ? [s.at] : []));
  const sit = (room, { userId, username }) => {
    const seat = room.seats.indexOf(null);
    return seat < 0 ? null : (room.seats[seat] = { seat, userId, name: username, pilot: '', at: null, hello: false, ready: false, result: null });
  };
  const lobby = (room, d) => d.broadcast(OP.LOBBY, { code: '', level: room.level, seats: room.seats.flatMap((s) => (s ? [{ seat: s.seat, name: s.name, pilot: s.pilot, present: Boolean(s.at) }] : [])) }, live(room));
  const start = (room, s) => ({ levelIndex: room.level - 1, pilots: room.seats.map((x) => x.pilot), seed, seat: s.seat, names: room.seats.map((x) => x.name) });
  const resync = (room, d, back) => {
    if (room.seats[1 - back.seat]?.at) room.source = 1 - back.seat;
    d.broadcast(OP.DESYNC, { tick: Math.max(0, room.last), count: 0, source: room.source, resync: 'rejoin' }, live(room));
  };
  const handler = {
    init(params) {
      const room = { level: Number(params.level) || 1, roster: JSON.parse(params.roster), phase: 'lobby', seats: [null, null], source: 0, last: 0, ended: '', rewards: { tickets: 0, relics: [] }, got: [], d: null };
      room.cancel = (reason) => { room.phase = 'done'; room.ended = reason; room.d?.broadcast(OP.CANCEL, { reason }, live(room)); };
      rooms.push(room);
      return { state: room };
    },
    joinAttempt(room, who) {
      const { userId } = who;
      if (room.phase === 'done' && !room.lateCancel) return { accept: false, reason: 'ended' };
      if (room.seats.some((s) => s?.userId === userId)) return { accept: true };
      if (!room.roster.includes(userId)) return { accept: false, reason: 'not_in_roster' };
      if (room.phase !== 'lobby' && !room.lateCancel) return { accept: false, reason: 'started' };
      return sit(room, who) ? { accept: true } : { accept: false, reason: 'full' };
    },
    join(room, joined, d) {
      room.d = d;
      for (const who of joined) {
        // The seat may have been freed between the answer and the arrival: the old connection has just ended.
        const s = room.seats.find((x) => x?.userId === who.userId) ?? sit(room, who);
        const before = s.at;
        s.at = who;
        if (room.phase === 'lobby') Object.assign(s, { hello: false, pilot: '' });
        if (before && before.sessionId !== who.sessionId) d.kick([before]);
        if (room.phase === 'loading' || room.phase === 'play') {
          s.ready = false;
          d.broadcast(OP.PEER, { seat: s.seat, present: true, graceS: 0 }, live(room, s.seat));
          d.broadcast(OP.START, start(room, s), [who]);
          if (room.phase === 'play') resync(room, d, s);
        }
      }
      lobby(room, d);
      if (room.ended) d.broadcast(OP.CANCEL, { reason: room.ended }, joined);
    },
    leave(room, left, d) {
      for (const who of left) {
        const s = room.seats.find((x) => x?.at?.sessionId === who.sessionId);
        if (!s) continue;
        s.at = null;
        if (room.phase === 'lobby') room.seats[s.seat] = null;
        else if (room.phase !== 'done') d.broadcast(OP.PEER, { seat: s.seat, present: false, graceS: 15 }, live(room));
      }
      if (room.phase === 'lobby') lobby(room, d);
    },
    loop(room, messages, d) {
      for (const { sender, opCode, data } of messages) {
        const s = room.seats.find((x) => x?.at?.sessionId === sender.sessionId);
        if (!s) continue;
        const body = JSON.parse(new TextDecoder().decode(data));
        if (opCode !== OP.PING) room.got.push({ userId: s.userId, op: opCode, body });
        if (opCode === OP.PING) d.broadcast(OP.PING, { c: body.c, s: 0 }, [sender]);
        else if (opCode === OP.HELLO && body.v !== 1) d.broadcast(OP.CANCEL, { reason: 'version_mismatch' }, [sender]);
        else if (opCode === OP.HELLO && room.phase === 'lobby') {
          Object.assign(s, { hello: true, pilot: body.pilot });
          lobby(room, d);
          if (room.seats.every((x) => x?.hello && x.at)) {
            room.phase = 'loading';
            for (const x of room.seats) d.broadcast(OP.START, start(room, x), [x.at]);
          }
        } else if (opCode === OP.READY && room.phase === 'loading') {
          s.ready = true;
          if (room.seats.every((x) => x.ready)) { room.phase = 'play'; d.broadcast(OP.GO, {}, live(room)); }
        } else if (opCode === OP.READY && room.phase === 'play' && !s.ready) {
          s.ready = true;
          d.broadcast(OP.GO, {}, [sender]);
          resync(room, d, s);
        } else if (opCode === OP.INPUT && room.phase === 'play') {
          room.last = Math.max(room.last, body.from + body.frames.length - 1);
          d.broadcast(OP.INPUT, { ...body, seat: s.seat }, live(room, s.seat));
        } else if (opCode === OP.SNAPSHOT && s.seat === room.source) d.broadcast(OP.SNAPSHOT, body, live(room, s.seat));
        else if (opCode === OP.RESULT && !s.result) {
          s.result = body;
          if (room.seats.every((x) => x.result)) {
            d.broadcast(OP.OUTCOME, { status: body.status, rewards: room.rewards }, live(room));
            room.phase = 'done';
            room.ended = 'match_over';
          }
        }
      }
    },
  };
  return { rooms, handler };
}
module.exports = { ROOM, partyRoom, OP };
