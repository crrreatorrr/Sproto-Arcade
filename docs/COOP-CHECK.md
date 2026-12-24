# Checking a co-op match (`check/<sim version>.js`)

The hub can play a finished online co-op match again and see for itself that it was cleared. It needs two things:
the **record** it wrote while the match ran, and the **check file** of the simulation the two pages ran. The check
file comes with every web build. No page loads it.

The hub's side is not built yet. This page is the format it builds against, and `qa/coop-record.cjs` is a working
recorder to copy from.

## The check file

```js
const { check } = require('/srv/play/sproto-arcade/releases/<release>/check/<sim version>.js');
check(record) // -> { passed, winnerSeat, ticks, reason }
```

- `passed`: the two seats' inputs clear the level from the hub's seed, and everything else in the record agrees.
- `winnerSeat`: always `null`. Co-op has no winner.
- `ticks`: how far the match was played again, 60 a second. For a passed record this is the clear.
- `reason`: `null` when it passed, otherwise one of the texts below.
- It never throws, whatever it is given, and one answer does not depend on the ones before it.
- It is one CommonJS file without imports, about 1.2 MB, made by `tools/build-check.mjs` from
  `dist/arcade-sim.server.js` and `runtime/story/check-entry.js`. `require()` and `import()` both find `check`.
- The file is named after the simulation. A change to `check-entry.js` alone keeps the name, so take the file of the
  newest release that has it.

| `reason` | Meaning |
|---|---|
| `version` | The record names another simulation than this file |
| `player rejoined` | The record says so (`rejoined`). It is not played |
| `not finished` | A page reported something other than a clear, the inputs end before the match does, or both seats were dropped |
| `input missing` | A tick after the fourth is not there, and later ones of the same seat are |
| `fingerprint differs` | A state hash that a page sent is not the one of this match |
| `fingerprint missing` | Neither seat's state hash is there for a tick that needs one (below) |
| `other winner` | The boss won |
| `result differs` | A page reported another level, another tick or god mode |
| `bad record` | Not in the format below: a mistake in the program that wrote it |
| `error` | The check itself failed |

A match that is not confirmed proves nothing about the players: an honest pair whose games stopped matching looks the same.

## The record (format 1)

Plain JSON. Every field is required, others are ignored.

| Field | What the hub writes |
|---|---|
| `format` | `1` |
| `sim` | The `sim` of both HELLOs, 16 hex digits. Record a match only if both seats sent one and they are equal |
| `level`, `seed`, `pilots` | As sent in START: the level's number (1 to 14, `levelIndex + 1`), the seed, both pilots in seat order |
| `inputs` | One list per seat: `[mask, ticks, mask, ticks, …]` from **tick 1** on. `-1` stands for ticks of which no frame came |
| `drops` | One `{ seat, tick }` for every SEAT_DROP, as sent. The tick can be any whole number from 1 on; one after the clear changes nothing |
| `hashes` | Every OP_HASH, by tick: `[tick, hash]` when both seats sent the same one, otherwise `[tick, seat 0's, seat 1's]` with `null` for a seat that sent none |
| `results` | Each seat's RESULT, `{ status, level, tick, god }`, or `null` |
| `rejoined` | `true` when a snapshot was passed on to a seat, or a seat was dropped whose partner had lost its own connection (below) |

Rules for the recorder:

- **Keep one mask per tick and make the runs at the end.** After a short drop a page sends frames again, so earlier
  ticks can come after later ones. The first copy of a tick counts.
- The first four ticks normally stay `-1`. No page sends them; both play empty frames there. Every later tick must be
  there, except those of a dropped seat.
- **Two broken connections.** The partner of a dropped seat plays empty frames for what it did not get. When its own
  connection broke too, the hub cannot know which frames those are. So set `rejoined` when SEAT_DROP is sent and the
  other seat left or joined again at any time since START. Otherwise a dropped seat needs nothing special: its
  missing ticks stay `-1`.
- **One player left.** When the connection of the player who stayed breaks after SEAT_DROP, do not set `rejoined`: the
  page sends its frames of the last 50 seconds again when it is back, and before its result. The hub gives up a seat
  whose line is dead sooner than that: after at most 25 s without a sign of life (`socket.pong_wait_ms`) and 15 s of
  waiting. So a break alone leaves no tick missing.
- Copy each hash into the record when it arrives. The ones the match compares are deleted after the comparison, or
  600 ticks later. The first hash of a seat for a tick counts.
- **Every tick divisible by 60 needs a hash** from at least one seat: up to the clear, or up to the last tick of which
  both seats sent a frame when one was dropped. The hash of the clear itself can be missing, because the pages send it
  after their results. An honest match lacks another one only if both connections broke at once, unnoticed by the hub.
- A run is at most 108,000 ticks (30 minutes). Ignore frames and hashes outside 1 to 108,000.
- Match id, accounts and names do not belong in the record.
- Size: the scripted clears in `qa/coop-runs/` (1.5 to 3.8 minutes) make 22 to 52 KB of JSON, about 3.8 bytes a tick.
  At that rate 64 KB last for a match of about 4.7 minutes. How dense the inputs of people are has not been measured.

Example, shortened: a real one has thousands of runs and a hash every 60 ticks. Seat 1 left for good after tick 126.

```json
{
  "format": 1,
  "sim": "0a5eecd1cd944362",
  "level": 2,
  "seed": 3735928559,
  "pilots": ["rivet", "sproto763"],
  "inputs": [[-1, 4, 768, 40, 770, 87], [-1, 4, 769, 122]],
  "drops": [{ "seat": 1, "tick": 141 }],
  "hashes": [[60, "3f0c11d2a94be685"], [120, "90b7e3f1c25d6a08"], [180, "d1457c0ae2f83b96", null]],
  "results": [{ "status": "clear", "level": 2, "tick": 7204, "god": false }, null],
  "rejoined": false
}
```

Input masks are the replay masks (`runtime/story/replay.js`): bit 0 left, 1 right, 2 up, 3 down, 4 jump, 5 jump held,
6 dash, 7 shield, 8 missile, 9 bomb.

## What the page sends

`coop-net.js` adds `sim` (`ARCADE_SIM_VERSION`, `runtime/story/sim-version.js`) to HELLO and to the
`arcade.coop_quick` call. The protocol stays version 1: a hub that does not know the field ignores it, and an older
page does not send it.

## Building and testing

```bash
node tools/build-check.mjs [outDir]    # writes <outDir>/check/<sim version>.js (default dist/, not committed)
node qa/coop-check.test.cjs            # whole matches through the mock relay, then the check
node tools/coop-bot.mjs [level …]      # finds new clears for qa/coop-runs/ after a change to the simulation
```

`tools/build-web.mjs` writes the file into every web build. The two-player clears in `qa/coop-runs/` come from a
scripted player, not from people. Find new ones when a change to the simulation makes one of them fail:

```bash
node tools/coop-bot.mjs
node tools/coop-bot.mjs 4 --end-on=60       # one clear on a tick with a hash
node tools/coop-bot.mjs 2 --drop=1:3000     # seat 1 leaves for good
node tools/coop-bot.mjs 3 --drop=0:2500     # seat 0 does
```
