# Two-seat co-op (story mode)

Status: implemented from `CLAUDE_HANDOFF_OPTIMIZATION.md` §2. Automated checks only: balance, readability and the
online feel need human playtests. The hub's `sproto_arcade_coop` match is live on metaverse-hub `main` (`a3d94f9e`,
`server/modules/src/games/arcade_coop.ts`, registered in `main.ts`); its RPC names, opcodes and payloads were
checked against the tables below. No live two-browser match against a running hub has been played from this repo.

## Modes

- **Solo**: unchanged. `players` is `null`, so the simulation, its state hash and every `qa/golden` replay are
  exactly as before.
- **Local 2P**: one keyboard (and up to two controllers). Choose *Players → Local 2P* and a P2 Sproto on the title card.
  - Seat 1: WASD to move, Space or W to jump, Left Shift to dash, X shield, C and V specials.
  - Seat 2: arrows, ↑ or Numpad 0 to jump, Right Shift or Numpad 1 to dash, M or Numpad 2 shield, `,` and `.`
    (or Numpad 4 and 5) specials.
  - Controllers are read directly: one pad plays seat 2, two pads play seats 1 and 2. The pad keys that
    `gamepad.js` synthesizes for solo play are ignored for seat input.
  - Clears save local progress and the co-op best (`coopBest`). They earn no Tickets: there is no solo replay
    log for the hub to verify.
- **Online 2P**: *Players → Online 2P* opens the lobby (create a room code, join one, or quick match). Needs a hub
  session; offline the panel says so.

Co-op covers the boss levels (1-10, 13, 14). The rooftop chase (11) and the Codebreak climb (12) stay solo; picking
them with Local 2P plays them solo. The handoff's tether rules and the 1.85x Codebreak phase-2 health are not
implemented (`COOP_CODEBREAK_HP_MULT` is defined for when the climb joins).

## Rules (simulation, `game.js`)

- Seats: seat 1 spawns where the solo player does; seat 2 spawns 70 px behind on the ground, or 50 px behind and
  100 px lower in the air and on water.
- Targeting: when a boss move starts, `boss.targetSlot` is the next standing seat round-robin
  (`boss.targetCounter`). Every aim inside that move reads that seat. No distance tie-breaks.
- Per seat: movement, firing, contact with shots, hazards, beams and barrage missiles, damage, the shield, dash and
  pickups. A shot hits the first standing seat it touches.
- Shield pulse waits until every standing seat's shield can answer it and hits each seat. The ceiling sweep keeps a
  `sweepHit` per seat. Barrage openings follow one standing seat, alternating by cycle.
- Downed: a seat at 0 hearts is downed (no movement, fire or contact). The run is lost only when no seat stands.
  A standing partner within 56 px for 90 ticks revives it at 2 hearts with 90 ticks of invulnerability. Entering
  phase 2 stands every downed (connected) seat up the same way.
- Boss health with two connected seats: 1.80x per phase (`Math.round(2 * hp * 1.8)` then `Math.round(hp * 1.8)`).
  `boss.baseMax` keeps the solo health, and `powerupSpan()` uses it, so the pickups appear at the solo times.
- Pickups with two seats: one heart and two shields per phase attempt. The second shield's plan is derived from the
  first two (between them in time, mirrored in place), so no extra random numbers are drawn. Each seat has its own
  pickup shield (`shieldUntil`).
- Seat drop (online, after the 15 s grace): at the agreed tick `dropSeat(slot)` marks the seat disconnected and
  `rescaleBossForSeats(boss, 1)` returns the boss to solo health, keeping its health fraction and the phase-2 shield
  floor. A downed seat never rescales anything.

## Online protocol v1

The shared contract with metaverse-hub (Nakama match `sproto_arcade_coop`, game `sproto-arcade`, 2 seats, `v: 1`,
JSON payloads). `coop-net.js` is the client; `qa/coop-mock-relay.cjs` is a test stand-in for the server.

| RPC | Request | Response |
|---|---|---|
| `arcade.coop_create` | `{level, pilot}` | `{match_id, code}` (5 of `ABCDEFGHJKMNPQRSTUVWXYZ23456789`) |
| `arcade.coop_join` | `{code}` | `{match_id}` or `{error: "not_found" \| "full"}` |
| `arcade.coop_quick` | `{level, pilot, sim}` | `{match_id}` |

| Op | Name | Direction | Payload |
|---|---|---|---|
| 1 | HELLO | client → server | `{v, pilot, level, sim}`; `sim` is the page's `ARCADE_SIM_VERSION`, which a hub may ignore |
| 2 | LOBBY | server → clients | `{code, level, seats:[{seat, name, pilot, present}]}` |
| 3 | START | server → clients | `{levelIndex, pilots:[p0, p1], seed, seat, names}` |
| 4 | READY | client → server | `{}` after the level has loaded |
| 5 | GO | server → clients | `{}`; the run starts at tick 0 |
| 10 | INPUT | client → server → peer | `{seat, from, frames:[mask…]}`; the server sets `seat` from the sender |
| 11 | HASH | client → server | `{tick, hash}` every 60 ticks |
| 12 | DESYNC | server → clients | `{tick, count, source, resync?}`; seat `source` (0 if absent) then sends SNAPSHOT. `resync: "rejoin"` marks a request after a rejoin, not a failed check |
| 13 | SNAPSHOT | source seat → server → other seat | up: parts `{tick, part, parts, data}`; down: `{tick, state}` (`serializeSimState()`, 4 to 45 KB) |
| 14 | RESULT | client → server | `{status: "clear" \| "wipe" \| "abort", level, tick, god}` |
| 15 | OUTCOME | server → clients | `{status, reason?, rewards:{tickets, relics}}` |
| 16 | PEER | server → clients | `{seat, present, graceS}` |
| 17 | SEAT_DROP | server → clients | `{seat, tick}`, tick at least 10 after the latest relayed input |
| 18 | PING | client → server → same client | `{c}` → `{c, s}` |
| 19 | CANCEL | server → clients | `{reason}` |

Client details:

- Input frames are the 10-bit replay masks (`runtime/story/replay.js`). A peer's frame for tick T is sampled at
  T − 4 (4-tick input delay) and sent within 2 ticks, or 32 at a time once the partner has been dropped (below).
  Ticks 1-4 are empty for both seats.
- A tick runs only when both seats' frames for it are present; otherwise the page waits (no pause, no rollback).
  Frames are kept 240 ticks after use so a snapshot from a peer a few ticks behind can be replayed, and 3,000 ticks once
  the partner has been dropped (below).
  `JITTER_TICKS = 6` is exported for the catch-up policy; the story loop's fixed-step accumulator runs the backlog.
- Rewards are settled only by the server, once per match. The page shows OP_OUTCOME and never calls a reward API for
  co-op (checked by `qa/coop-net.test.cjs`).
- An accepted clear (OP_OUTCOME `status: "clear"` with no `reason`) also saves the level, its unlock and the co-op
  best for the signed-in account. Any other outcome, or leaving before it arrives, saves nothing
  (`qa/coop-clear-browser.mjs`).
- RTT: PING every 2 s; the badge warns above 160 ms; a quick match above 250 ms is left.

### Drops and resyncs

- The hub's socket closes (code 1009) on a message over 8,192 bytes. A snapshot therefore goes up in parts whose JSON
  body is at most 2,048 UTF-8 bytes (`splitSnapshot`, at most 128 parts); the hub joins the `data` strings in part
  order and relays the whole state. A tick is always sent as the same parts, because the hub may still hold some of
  them from before a drop. The receiving side takes a whole snapshot or parts, in any order, repeated or with an older
  snapshot's parts mixed in, and applies it only when complete.
- The hub sends LOBBY to both seats on every rejoin. Once a match has started it does not change the client's phase:
  both seats send their recent frames again, and their RESULT if their run is over. A client still waiting for GO sends
  READY again, and a partner's INPUT counts as GO. A second GO never restarts a run.
- A seat that plays on alone waits for nobody, so frames lost with its connection can be long past when it is back. It
  sends all it has kept again, then and before its RESULT, because the check of the match needs every one
  (docs/COOP-CHECK.md). The hub's match takes in 256 messages between two of its loops (`match.input_queue_size`) and
  drops the rest. Full batches keep all that a lone seat sends at once, after 15 s offline too, under that.
- If a seat comes back mid-run the hub also sends DESYNC with `resync: "rejoin"`, and the seat that stayed is the
  source. A client whose run is over keeps it and sends no snapshot for such a request, and neither does one whose
  partner has been dropped.
- Limits: the hub drops a seat 15 s after it left (SEAT_DROP; the partner plays on alone). A client that gets no
  partner frames for 30 s ends the match with a message. Three failed hash checks end it on the hub (OUTCOME `abort`,
  `desync`), and the page says so.
- The resync notice clears when the snapshot is applied, on the source after a second of play, and when the match ends.
- A reloaded page cannot return to its match: `coop_join` answers `full` for a started room. A party's room is
  different, see below.

### The room of a party's trip

A party that travels here from the plaza gets a room of the same match for its two players (the hub's
docs/contracts/social-travel.md, "Sproto Arcade"). `party.js` finds it, and `createSession().joinMatch(matchId)` joins it
by its id. The messages are the same. What differs:

- No code: LOBBY has an empty one, and the page shows none.
- HELLO starts the run as soon as both have said it. The page sends it when the player has picked a Sproto and pressed
  Ready (`sayReady()`), without a level: the room's level comes with LOBBY and START.
- Before the start the hub frees the seat of a lost connection. A page that is back says HELLO again if the player was ready.
- The hub leads a page that is loaded again back to the room. Mid-run it answers the join with START, and the page
  goes on without a second HELLO.
- The versions that the page sends with its question are `{v: "1"}`, from the same constant as the `v` of HELLO.
- A join that is refused with `ended` is passed on as `match_ended`: the SDK then asks the hub again.
- CANCEL before the run (`lobby_timeout`, `peer_left`, `load_timeout`, `version_mismatch`) has its own words in
  `party.js`, and leads to the title.
- OUTCOME can come while a page that was loaded again still loads the level. It has no result screen then, so `party.js`
  says that the run is over and what it paid, and leads to the title.
- `startOnlineCoop` stops what the title menu was loading, in every kind of room. On a phone the title keeps only its own
  level's art, and would let go of the art of the run.

Contract deviations: none. Additions that stay backward compatible: `coop_join` may also answer `{error}` in the
body instead of an RPC error (the client accepts both), and `OP_READY` carries `{}`.

Hub rules the client follows (from `arcade_coop.ts`):

- RPC failures come back in the body as `{error, message}`; the SDK's `rpc` throws them as `HubSdkError` with that
  code. `not_found`, `full` and `bad_level` are the player's to fix; `rate_limited` and `busy` show the hub's text.
- `level` is the 1-based stage id (1-14) everywhere, and START's `levelIndex` is `level - 1`.
- OP_HELLO with a `level` other than the room's is cancelled (`level_mismatch`), and one with another `v` is
  cancelled (`version_mismatch`). A player joining by code therefore leaves `level` out and takes the room's level
  from START; create and quick match send it.
- OP_RESULT without `god: false` counts as god mode and pays no one. The page always sends the flag.
- The realtime socket uses `HubSDK.realtimeFromSdk` with the SDK's `serverUrl` (`ArcadeHub.serverUrl`, '' is
  same-origin `/ws`).

## Simulation API for tests and the hub

`dist/arcade-sim.server.js` exports `ArcadeSim.coop`: `start(level, pilots, seed)`, `step(mask0, mask1)`,
`dropSeat(slot)`, `hash()`, `snapshot()`, `restore(text)` and `state()`. The lockstep tests use it, and so does the
check file with which the hub can play a finished match again (docs/COOP-CHECK.md).

## Checks

- `qa/coop-sim.test.cjs`: 10,000-tick two-peer hash parity, snapshot restore, 1.80x health and solo pickup span,
  revive, phase-2 auto-revive, downed-only vs dropped rescaling, and a duration comparison (two unkillable seats
  at 1.80x against one seat at solo health, same inputs: 0.85-1.08x on 11 levels).
- `qa/coop-net.test.cjs`: two clients and two sim peers through the mock relay with latency: codes, lockstep,
  desync recovery, grace and seat drop, settlement (AFK, god mode), no client-side rewards. Drops of either or both
  seats, twice in a row, during a resync, before GO and at the end of a run, on quiet and busy levels: both seats must
  end with equal state hashes and the same frames at the same ticks. The mock relay follows the hub here: LOBBY on
  every rejoin, resync requests with a `source`, snapshot parts, the 8,192-byte socket limit, and the 256
  messages a match takes in between two loops.
- `runtime/fixtures/party.test.js` and `qa/party-browser.mjs`: the room of a party's trip, on the SDK's mock hub
  (`qa/coop-party-room.cjs`).
- `qa/coop-check.test.cjs`: whole matches through the mock relay on every co-op level, and the check file's answers
  (docs/COOP-CHECK.md).
- `qa/coop-browser.mjs` (browser, separate): Local 2P in Chromium. Its screenshot goes to the temporary folder, or to
  the path given as the second argument.
