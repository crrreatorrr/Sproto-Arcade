# Server-side story replay (`dist/arcade-sim.server.js`)

The hub should not trust a browser that says "I cleared level N" or "I beat `bront`". Story
mode (`legacy.html`, the mode that reports to the hub) now records every run's inputs. The
hub's goja server can replay that log with `dist/arcade-sim.server.js` and get the same result
the player's browser got.

Machine Trials (`index.html`, `runtime/core/world.js`) sends nothing to the hub, so it is not
covered.

## Bundle contract (locked with the hub team)

```js
var ARCADE_SIM_VERSION = '<sha256(body)[0:16]>';   // line 1 of the file
ArcadeSim.verifyClear(log) -> { ok, error?, simVersion, kind, stage?, bossId?, godMode, ticks, endHash }
ArcadeSim.replaySlice(log, cursor, maxTicks) -> { done: false, cursor, ticks }           // call again with this cursor
                                             or { done: true, winner, …verifyClear's result }
```

- **One file, goja-safe ES5, top-level globals.** It is a plain script: load it the way
  `vendor/sproto-sim.js` is loaded, by concatenating it into the server runtime. It declares
  exactly two globals, `var ARCADE_SIM_VERSION` and `var ArcadeSim`. Everything else lives inside
  one function. The last line is a guarded `module.exports = ArcadeSim` for Node. The bundle uses
  no WASM, async code, Promise, Date, Math.random, import/require or DOM globals.
- **Version.** Line 1 is exactly `var ARCADE_SIM_VERSION = '<16 hex>';` followed by `\n`. The
  **body** is every byte after that first `\n`, to the end of the file (UTF-8). The 16 hex
  digits are the first 16 of `sha256(body)`. `ArcadeSim.ARCADE_SIM_VERSION` and every
  result's `simVersion` carry the same value. `runtime/story/sim-version.js` gives the browser
  the same value, so the browser stamps it on every log it records.
- **`verifyClear` never throws.** On bad input it returns
  `{ ok:false, error:'<text>', simVersion, godMode, ticks, endHash }`. It always includes
  `endHash`: the hash of whatever state was reached, or of the empty state (`ArcadeSim.EMPTY_HASH`)
  when nothing ran. A last-resort try/catch turns any internal error into `ok:false`.
- Fields:
  - `ok`: true only when the replay reproduces a clear that agrees with `log.claimed`.
  - `error`: why `ok` is false. Examples: `'god mode'`, `'sim version mismatch: …'`,
    `'player lost at tick N'`, `'no clear within N ticks'`, `'cleared at tick A but the log runs B ticks'`,
    `'claimed bossId disagrees with the replay'`, `'inputs truncated'`.
  - `simVersion`: the bundle's version.
  - `kind`: `'clear'` for a level clear (the `arcade_clear` Tickets report) or `'boss'` for a
    story-boss defeat (`arcade.boss_defeated`). It is taken from `log.claimed.kind` once the log
    validates.
  - `stage`: the level id, 1 to 13 (`LEVELS[i].id`; 13 is Redkev's Marina, played second).
  - `bossId`: the level's boss id (see the table below). It is present when `kind` is `'boss'`.
  - `godMode`: echoed from the log in every result.
  - `ticks`: the simulation ticks replayed (60 per second). On success this is the clear tick.
  - `endHash`: 16 hex digits.

## Replaying a few ticks at a time (`replaySlice`)

`verifyClear` replays a whole run in one call, which holds a goja match loop for one to three
seconds. `replaySlice` does the same work in steps:

```js
// In matchLoop. Keep `log`, `cursor` and `restarts` in the match state; start with cursor = null, restarts = 0.
var step = ArcadeSim.replaySlice(state.log, state.cursor, 60);
if (!step.done) { state.cursor = step.cursor; return { state: state }; }   // go on in the next match step
if (step.refused) {                                       // a server fault, not a verdict on the player
  logger.error('replay refused: ' + step.error);
  if (state.restarts++ < 1) { state.cursor = null; return { state: state }; }   // once: the same fault can come back every time
  /* give up: pay nothing, keep the log for a person or a later job */
} else if (step.ok) { /* the same checks as for verifyClear, then pay */ }
else { /* not verified: keep step.error */ }
return null;   // the replay is over and dealt with: this ends the match. To keep it, return { state: state } and stop calling
```

**Every unfinished step must return `{ state: state }`.** A bare `return;` gives Nakama `undefined`, which ends
the match like `null` does, and a real win would then never be confirmed.

- **One implementation.** `verifyClear` is the same code run without a limit, so the finished result
  has the same fields and values for every slice size: clears, defeats, runs without a clear, wrong
  claims and bad logs.
- **Pure.** The answer depends on the arguments alone. Any number of replays can take turns in one
  runtime, a step can be repeated, and a replay can continue in another runtime that has the same
  bundle loaded.
- **`cursor`** is `null` for the first step and then exactly the string the last step returned. Nothing
  else starts a replay, so a cursor lost on the way (`undefined`, `''`) is refused instead of quietly
  starting over. Treat it as opaque. It is a string because Nakama turns objects kept in match state
  into Go values between steps and loses their property order. It is ASCII and survives JSON.
- **`maxTicks`** is an integer from 1 to 108,000 (30 minutes). A step runs at most that many ticks.
- **`ticks`** is the number of ticks replayed so far, for progress (`ticks / log.ticks`).
- **`winner`** says who won the fight that was replayed: `'player'` when the boss was beaten, `'boss'`
  when the player was knocked out, `null` when neither happened within the log or nothing ran.
  **Pay on `ok`, not on `winner`.** `ok: true` always means `winner: 'player'`, but a real win with a
  false claim (another boss, wrong ticks, inputs after the clear) is `ok: false, winner: 'player'`.
- **`refused: true`** marks a call that could not be served: a bad `maxTicks`, or a cursor that is
  damaged, belongs to a different log or comes from another bundle version. Such a result also has
  `done: true, ok: false, winner: null` and an `error` that starts with `maxTicks` or `cursor`. It says
  nothing about the run. Restart from `null` a fixed number of times at most, as in the example. Like
  `verifyClear`, `replaySlice` never throws.
- **The claim is read by the last step only.** `log.claimed` does not affect the fight and nothing
  bounds its size, so the cursor does not cover it: it cannot slow a step down or get one refused, and the
  claim that counts is the one in the log passed with the last step. Every other field a replay reads
  must stay the same from step to step.
- **A cursor must never leave the server.** Its checksum notices accidents, not forgery: whoever can
  write a cursor can write the end of the fight.
- **A bundle update ends open replays.** A cursor only continues in the version that made it. Keep the
  old bundle until its replays are finished, or start them again from `null` if the log's version is
  still loaded.
- Only the one-seat logs that `legacy.html` records can be replayed. Two-seat co-op runs are not
  recorded as logs today, so neither call covers them (docs/COOP.md).

What a cursor contains: a header (sim version, checksum, seed, level, carried shield wait, pilot, ticks,
the place in the inputs), the log's `inputs`, and the simulation state as the co-op snapshot writes it
(`serializeSimState` in `game.js`).

**Numbers.** The goja of June 2025 misprints about one fraction in 10,000 by its last bit
(`String(0.7016570306969449) !== '0.7016570306969449'`), and one such number in the state gives a genuine
clear another end hash. The goja in the hub's server (Nakama 3.41.0, September 2026) prints them right: 0 of
300,000 random fractions were wrong. A cursor is safe in both, because it checks that each number reads back
and writes the others with more digits. `ArcadeSim.coop.snapshot()` does not: it is written for browsers, so do
not carry a run through it inside an affected goja.

**What is checked about the state.** Three checks look for a simulation variable that a cursor would lose:

- The build (`uncarriedState` in `tools/build-server-sim.mjs`) fails on a variable that a function
  visibly writes to, unless `simState()` or `serializeSimState()` saves it and `restoreSimState()` puts it
  back, or `NOT_CARRIED` lists it with a reason. It does not follow a write made through another name.
- `runtime/fixtures/replay-slices.test.js` compares the value of every other variable, inside modules too,
  before and after replaying all goldens and fuzz logs. That finds such writes when one of these runs makes
  them. A function that came out of a call can keep variables nobody else can read, so the test also fails on
  a new one. The simulation has one, `cosmeticRandom`, and the state carries its position.
- The same test resumes every golden in new runtimes and requires the cursors of a run that never stopped.

Other helpers on `ArcadeSim`: `chunkLog`, `joinChunks`, `encodeInputs`, `decodeInputs`,
`maskOf`, `EMPTY_HASH`, `levels` (stage, bossId, title for each level).

## Log format (schema 1)

```js
{
  schema: 1,
  simVersion: '2b9bd41212be9bca',            // ARCADE_SIM_VERSION of the client build
  seed: 24301,                               // uint32, see "Seed" below
  rules: { mode: 'story', level: 1, shieldWait: 0 },
  loadout: { pilot: 'rivet' },               // the Sproto played
  ticks: 7215,                               // simulation ticks in the log
  inputs: 'AQG4OAAB…',                       // base64, see below
  claimed: { kind: 'boss', stage: 1, bossId: 'bront', ticks: 7215, endHash: '…' },
  godMode: false                             // true if god mode was on at any point in the level
}
```

- `rules.level` is the level id (1 to 13). `rules.shieldWait` (0 to 600) is the shield
  cooldown that "Next level" carries over from the previous level. It is 0 for a level started
  from the menu or after a retry.
- `loadout.pilot` must be one of the 14 playable Sproto ids. Whether the account has unlocked
  that Sproto is not checked here (see Limitations).
- `inputs` is a base64 string of these bytes: `[format=1][seats=1][varint ticks]`, then for the
  one seat a list of `(varint mask, varint run)` pairs whose runs add up to exactly `ticks`.
  Varints are unsigned LEB128. The decoder is strict: it rejects invalid base64, a wrong format or
  seat count, a tick-count mismatch, mask bits above 9, zero-length runs, overruns and trailing
  bytes.
- Mask bits, one 10-bit mask per tick. These are exactly the fields `game.js` reads:
  `0 left, 1 right, 2 up, 3 down, 4 jump, 5 jumpHeld, 6 dash, 7 shield, 8 missile, 9 bomb`.
- `claimed` holds what the client says happened. The hub ignores it except to compare it with
  the replay, and `verifyClear` makes that comparison itself. It returns `ok:true` only when all
  of these hold:
  - the run clears on exactly the log's last tick;
  - `claimed.stage` equals the level;
  - `claimed.bossId` matches when `kind` is `'boss'`;
  - `claimed.ticks` equals the clear tick;
  - `claimed.endHash`, if present, equals the replay's hash.
- `godMode: true` never counts. The result is `ok:false, error:'god mode'`, echoes `godMode:true`
  and carries the empty-state `endHash`. Such a run is not replayed, because god mode's toggles
  are not in the log.
- God mode also survives a fall out of a chase or climb barrage (`barrageFall()` in `game.js`):
  the fall counts one god hit and the player is put back on the nearest platform. Without god
  mode the fall ends the run on the same tick as before. The bundle's `godMode` is always false,
  so this path never runs on the server and replays of non-god logs are unchanged (owner
  decision ARC-DEC-02, 2026-11-09; `runtime/fixtures/god-fall.test.js`).

## How the hub should call it

1. Load the bundle once per runtime. Reject any log whose `simVersion` is not a bundle you have
   loaded; `verifyClear` already rejects other versions. To accept old clients during a rollout,
   keep the previous bundles and pick one by `log.simVersion`. Each bundle is self-contained, and
   the names inside one do not leak into another.
2. Get the log from the report (see the next section), or reassemble it with
   `ArcadeSim.joinChunks(chunks)` → `{log}` or `{error}`.
3. Call `var r = ArcadeSim.verifyClear(log)`. Count the report only if every check passes:
   - `r.ok === true` (this already covers version, god mode, a real clear and claim agreement);
   - `r.kind` matches the report type: `'boss'` for `arcade.boss_defeated`, `'clear'` for `arcade_clear`;
   - `r.bossId` equals the event's `data.boss` (for example `'bront'`) for boss reports;
   - `r.ticks` is plausible: the golden bot clears take 6,665 to 9,379 ticks, about 2 to 2.5
     minutes (per level in `qa/golden/story-NN.json`, `expect.ticks`), and a log can be at most
     108,000 ticks (30 minutes). A floor per level, set from real
     clears, would catch impossibly fast runs;
   - if the client sent its own end hash, it equals `r.endHash`;
   - the log has not been used before. Key it on the report's idempotency key, or on `r.endHash`
     together with the player.
4. Treat `ok:false` as "not verified" and keep `r.error` for diagnostics.

Inside a match loop, use `replaySlice` instead of step 3's single call and apply the same checks to its
finished result. See "Performance" for how many ticks to give it.

## How logs reach the hub today

- **`arcade.boss_defeated`** (level 1, `bront`, sent on every win in a hub session):
  `sdk.reportEvent('arcade.boss_defeated', { boss: 'bront', replay: <log> }, key)`. The SDK
  passes `data` through as-is, so `vendor/hub-sdk` is unchanged. The live hub's `session.event`
  RPC must accept the extra `replay` key. This log has `claimed.kind = 'boss'`. Phase-2 retries
  report the boss ID alone because they have no full-run replay.
- **`arcade_clear`** (20 Tickets per full non-god clear): **not attached.** `sdk.earnTickets(amount,
  reason, key)` has no data or metadata parameter, and the SDK must not change in this task, so
  the log has nowhere to go. The client still builds it, with `claimed.kind = 'clear'`, and
  keeps it in `ArcadeHub.state.lastReplay`. To verify Tickets, the hub needs one of:
  - an optional `meta` argument on `earnTickets`;
  - a companion event such as `arcade.clear_replay` that the server accepts;
  - a server-side rule that grants clear Tickets from a verified event instead of from
    `tickets.earn`.
- Logs larger than 32,768 bytes of JSON are not attached (see Sizes).
- In the browser, `game.js` starts a recorder in `begin()`. It records the input frame before
  each `update()` in the game loop. `clearLevel()` stamps the claim with the end-state hash and
  hands the log to `ArcadeHub.reportHubClear(level, god, replay, { checkpoint })`. Every clear first
  calls `ArcadeHub.recordLocalClear(level)` for local progress. A phase-2 checkpoint clear can report
  the Breakwater Coin event on level 1. Tickets require a full run; every clear's progress syncs to
  the account's cloud save through the hub SDK progress store.

## Chunks

`ArcadeSim.chunkLog(log [, maxBytes=4096])` returns strings of the form
`ARC1:<index>/<count>:<16-hex hash of the whole JSON>:<slice>`. Each string is at most 4096
bytes and pure ASCII, because non-ASCII characters are `\u`-escaped. `joinChunks` accepts the
chunks in any order. It checks the header, the count, duplicates, missing pieces and the
whole-JSON hash, and returns `{error}` instead of throwing. The browser exposes the same
functions as `ArcadeReplay.chunkLog` / `joinChunks` (`runtime/story/replay.js`). The SDK sends
over HTTP RPC, where one body holds the whole log, so the client does not chunk today. The
helpers are for a socket transport.

## Seed

The seed drives two streams. `cosmeticRandom` moves sparks (dust and impact particles) that
cannot touch the player or the bosses. The pickup planner (`phase-powerups.js`) uses its own
salted stream from the same seed to choose when and where the heart and the shield pickup
appear in each phase, so the seed does affect play: a heart or a ten-second shield can decide
whether a run clears. Attack patterns, barrages and boss behaviour use no randomness.

In the browser `begin()` draws a fresh seed for every start and retry
(`crypto.getRandomValues`, falling back to `0x5eed + levelIndex + attempt`) and records it in
the log. The goldens use `0x5eed + levelIndex`. `verifyClear` replays with whatever `log.seed`
says; sparks and pickups are part of the hashed state. The SDK provides no session seed today.
When the hub issues one, `begin()` can take it as its `seedOverride` argument, and the hub
should then check that `log.seed` is the one it issued. Until then a client can choose its own
seed, and with it its own pickup plan; a server seed would close that, but it cannot stop a
bot-played run (see Limitations).

## Boss ids (please confirm)

| Level | Title | `bossId` used | Confidence |
|---|---|---|---|
| 1 | Tidebreak Marina | `bront` | Confirmed: the hub's Breakwater Coin rule (`relicForEvent`) |
| 2 | Last Light Bar | `vela` | Unconfirmed |
| 3 | Mudline Trenches | `crapto` | Unconfirmed |
| 4 | Sproto Ranch | `zephyr` | Unconfirmed |
| 5 | Neon Tomorrow | `sproto102` | Unconfirmed |
| 6 | Circuit Gate | `rune` | Unconfirmed |
| 7 | Moonkeep Castle | `bigswole` | Unconfirmed |
| 8 | Crown Relay Chamber | `alpha777` | Unconfirmed |
| 9 | The Hatchery | `highsproto` | Unconfirmed |
| 10 | Verse Gate | `sprotosales` | Unconfirmed |
| 11 | Rooftop Breakaway (Goldie chase) | `goldie` | Unconfirmed |
| 12 | Codebreak Ascent (Bitcoin Sheriff) | `bitcoin_sheriff` | Unconfirmed |
| 13 | Redkev's Marina (played second) | `redkev` | Unconfirmed; the hub does not accept stage 13 yet, so the client sends it no Ticket report (`hub-link.js`) |

Levels 1 to 10 and 13 use the `acts` ids in `game.js`, the same convention that gave `bront`.
Levels 11 and 12 had no id in the code before, so these two were invented. The list is `STORY_BOSS_IDS` in
`game.js`.

## Versioning

`ARCADE_SIM_VERSION` changes whenever the bundle body changes. That includes:

- any change to the simulation code the build extracts from `game.js`, `codebreak.js`,
  `levels.js` or `arena-effects.js`;
- any change to `runtime/story/sim-math.js`, `replay.js` or `server-entry.js`;
- a toolchain change that alters the output.

Rendering-only edits to those files do not change it, because they are not extracted. The
browser and the server must ship from the same commit:

- `tools/build-web.mjs` copies `runtime/story/sim-version.js` into the web build;
- the hub vendors `dist/arcade-sim.server.js` from the same commit.

Old logs are rejected with `sim version mismatch` unless the hub keeps their bundle (see
"How the hub should call it"). Within one version, log `schema` 1 is fixed. A future format
would use `schema: 2`.

## Building and checks

```bash
npm ci                                   # dev tools only: acorn, acorn-walk, typescript
node tools/build-server-sim.mjs          # writes dist/arcade-sim.server.js and runtime/story/sim-version.js
node tools/check-server-bundle.mjs       # header = sha256(body)[0:16], equals a fresh build, ES5 (acorn ecmaVersion 5),
                                         # only the two globals, no forbidden APIs, garbage -> ok:false
node qa/server-sim-goldens.mjs .         # goldens on the ES2020 source sim and on the bundle (also run by qa/run-all.mjs)
(cd tools/goja-verify && go run . ../..) # the same cases in the goja of the hub's Nakama 3.41.0, loaded as that server
                                         # does it: strict code, then its globals frozen. Update go.mod with the server
node runtime/fixtures/replay-slices.test.js  # replaySlice at length: every golden and fuzz log in slices of 1, 7, 60, 1000, random
                                         # and all ticks, taking turns, in fresh runtimes, with damaged cursors. Name groups
                                         # to run only those: qa/run-all.mjs runs all nine, one at a time (they are listed
                                         # at the top of the file). --exhaustive adds a fresh runtime for every 60 ticks
(cd tools/goja-verify && go run . -slices ../..) # what a slice costs in goja (see Performance)
node qa/replay-golden-browser.mjs .      # Chromium: legacy.html records the same log and endHash as the bundle
node tools/story-bot.mjs [level…]        # regenerate goldens (about 1 minute per level)
```

How the build works (`tools/build-server-sim.mjs`):

- It parses the game's own classic scripts and starts from what `runtime/story/server-entry.js`
  uses.
- It takes every top-level declaration needed, transitively, plus the statements that fill those
  tables. It fails on any name that reaches the browser or cannot be resolved.
- It lists the UI statements it skipped.
- TypeScript transpiles the result to ES5. For-of loops and spreads compile as index loops,
  which are much faster in goja. The build refuses for-of or spread over anything not known to be
  an array.

`dist/` is git-ignored except this one file. `tools/build-web.mjs` keeps the file when it
rebuilds `dist/`.

CI (`.github/workflows/gameplay.yml`) runs two jobs:

- **server-sim**: `npm ci`, the bundle check (this fails if the bundle changed without its
  version header, or if it differs from a fresh build) and the Node goldens.
- **server-sim-goja**: `actions/setup-go` and `tools/goja-verify`.

`web-build.yml` also runs the Chromium client-equals-server check.

If a gameplay change is intended, the golden end hashes change too. Run `node
tools/story-bot.mjs` to record new clears, then `node qa/server-sim-goldens.mjs . --write-fuzz`
to refresh `qa/golden/fuzz.json`, then `node tools/build-story-par.mjs` to rewrite the clear-screen
par times (`story-par.js`, checked by `runtime/fixtures/story-par.test.js`). When a level's old
inputs still clear under the new rules, `node tools/refresh-story-goldens.mjs [level…]` restamps
its golden without a new bot run. The bot needs about a minute of CPU per boss level on an idle
machine and far longer on a shared one; one process per level runs them side by side.

### Re-pin log

| Date | `ARCADE_SIM_VERSION` | What changed in the simulation |
|---|---|---|
| before 2026-11-11 | `e992c779ac0f8b62` | Baseline of `docs/GAMEPLAY-IMPROVEMENT-PLAN.md` |
| 2026-11-11 | `a288552328745110` | Plan items B1 to B3: pickups spread over the phase, held during barrages and (hearts) at full health; a second, shorter barrage in a boss's phase 1 (new state `densityLastEnd`); wider opening shifts in flight barrages. Goldens 1 to 10 and 13 are new bot runs; 11 and 12 are their previous inputs, which still clear, restamped. |
| 2026-11-11 | `d3360290cc771a31` | Owner sign-off items D1, D3, D7 and the Redkev half of D5: phase 1 = 2 x boss health and phase 2 = boss health; a 24-frame floor on ordinary tells; one 44 px saucer half-width; Redkev's own move order, signatures and cadence. Each is its own commit. The old rules for D1, D3 and D7 remain behind `HISTORICAL_*` constants (false in production) for the archived replay lane. Goldens 1 to 10 and 13 are new bot runs; 11 and 12 restamped again. |
| 2026-11-19 | `9249bbf1047466f3` | The version in the tree before the 2026-11-24 change, last built with the co-op simulation and `ArcadeSim.coop` (docs/COOP.md). Listed here after the fact; the versions between `d3360290cc771a31` and this one were not logged. |
| 2026-11-24 | `947909cee9b92309` | QA follow-up, one bump (owner request): full hearts on reaching phase 2 (`enterPhaseTwo`, `refillHearts`, the Codebreak arena); the phase-2 opening grace (new boss state `calm` and `hold`); the heart and shield pickups never within 150 ticks of each other (`phase-powerups.js`, new item state `lastSpawn`); the chase's 30-tick start grace; the phase-2 damage boxes of Last Light Bar and Circuit Gate reach the standing shot line (`sprite-hitboxes.js`). Goldens 2 to 10, 12 and 13 are new bot runs; 1, 11 and 14 are their previous inputs, which still clear, restamped. The old phase-2 entry and chase start remain behind `HISTORICAL_PHASE_TWO_ENTRY` and `HISTORICAL_CHASE_START` (false in production) for the archived replay lane. `qa/golden/fuzz.json` and `story-par.js` were rewritten. |
| 2026-12-01 | `6ea85e136afcf1a7` | Bitcoin Sheriff’s horizontal heat laser fills the area above crouch height for 24 ticks. The lower edge follows the scrolling platform during the climb, and jumping or dashing leaves the player exposed. Historical replay checks retain the original torso lock. |
| 2026-12-01 | `ddb33088e81008b0` | Sprotel Bitcoin adds Last Call Overflow to both campaign phases. The other thirteen clear inputs replay identically. The stage 14 bot earned a new clear in 4,796 ticks. |
| 2026-12-01 | `f3730c20c6e85775` | Crapto adds Dredge Surge to both Mudline flight rotations. The saucer can descend below the surge during the 100-tick windup. The pump pauses its automatic rockets for this move. |
| 2026-12-01 | `65d224eaeb5184e2` | Big Swole adds Eclipse Breath to both Moonkeep flight rotations. The jet can dive below the moonfire during the 100-tick windup. |
| 2026-12-08 | `a215ff3578a47c7e` | A dash taken on the ground no longer spends the air dash (ARC-003). All fourteen clear inputs replay with the same tick counts; the end hashes of stages 6, 8, 9 and 10 change. The old rule stays behind `HISTORICAL_GROUND_DASH_SPENDS_AIR` for the archived replays. |
| 2026-12-08 | `3d3636bd9d65bdff` | A co-op seat knocked out mid-dash stops where it fell instead of sliding to the arena edge (ARC-004). Solo clears and fuzz hashes are unchanged. |
| 2026-12-08 | `85de0f77142bb4d4` | Phase 2 starts with the boss at its home x instead of wherever phase 1 ended, for example mid-rush (ARC-005). Goldens 3, 5, 6, 8, 9, 10 and 13 are new bot runs; the others are their previous inputs, which still clear, restamped. The old entry stays behind `HISTORICAL_PHASE_TWO_KEEPS_X` for the archived replays. `qa/golden/fuzz.json` and `story-par.js` were rewritten. This version only existed on the `claude/p2-p3-fixes` branch; the next row supersedes it in the same pull request. |
| 2026-12-08 | `73e537e53045abaa` | Sprotel Bitcoin's sound-wave speaker missiles live 330 ticks instead of the ordinary 145, so they cross the arena and leave the screen instead of vanishing about 520 px from the speaker (ARC-006). All fourteen clear inputs replay with the same tick counts and end hashes, restamped; fuzz hashes and `story-par.js` are unchanged. The old life stays behind `HISTORICAL_SPEAKER_MISSILE_LIFE` for the archived replays. |
| 2026-12-21 | `01ccb08a687d24e2` | QA fixes: screen shake counts down during the phase change (B-05); during a barrage Goldie holds the runner just outside her reach instead of ending the run on the tick after it (B-06); the phase-2 boss only pushes on its first tick (B-10). `codebreak.js` also changed, in drawing only (A-01). All fourteen clear inputs replay with the same tick counts and end hashes, restamped; fuzz hashes and `story-par.js` are unchanged. |
| 2026-12-22 | `a42dffe065adcf50` | The rooftop chase opens on a 592 px roof instead of 430 px, so the last useful first jump moves from tick 54 to tick 84 (S-08). Later roofs keep their sizes and gaps, and the finish stays at the same distance. Golden 11 was recorded again (7,712 ticks, was 7,720); the other 13 keep their ticks and end hashes. |
| 2026-12-23 | `0a5eecd1cd944362` | No simulation change: every tick count and end hash, the fuzz hashes and `story-par.js` are the same. New: `ArcadeSim.replaySlice` (a replay in steps), on the code `verifyClear` now shares with it. Faster, with the same results: the pickup surfaces are listed only when an item is due (`game.js`, `phase-powerups.js`), a shot's hitbox profile is looked up once instead of twice (`game.js`, `codebreak.js`), a barrage missile's solid core is worked out only when its box reaches the pilot (`game.js`), and base64 is decoded through a table (`replay.js`). All fourteen goldens are restamped. |

Moonkeep (level 7) now uses user-authorized UFO flight and vertical dragon patrols.
Its production clear is earned again with the flight controller. Historical
`qa/golden-disabled` files remain unchanged: `--collision-disabled` explicitly disables sprite hitboxes,
density barrages, and phase powerups before replaying those historical rules, and sets every
`HISTORICAL_*` constant in `game.js` to true (the 1065 phase-one health, tells without a floor,
the two saucer hitbox widths, and the phase-2 entry and chase start those runs were recorded under). It
excludes level 7's old grounded clear and its two stored fuzz hashes, while
retaining exact checks for the other eleven levels. The original fixture order
and RNG stream are preserved. All 24 fuzz runs still check determinism and
source/bundle agreement; production mode requires all thirteen current clears
and all stored fuzz hashes.

## Tests

Current production goldens cover 14 levels, one legal-input bot clear each, with no god mode or damage-free requirement. The historical forced-disabled lane checks 11 original clears: the original Moonkeep7 grounded clear remains archived and is deliberately excluded after its authorized flight replacement. Redkev13 belongs to the current production lane. Each production golden is checked:

- as a `boss` report and as a `clear` report;
- with a correct claimed hash and with a wrong one;
- with a wrong claimed boss;
- for its chunk round trip.

Shared cases:

- a truncated log (no clear) and inputs after the clear;
- tampered inputs (rejected, or a different hash);
- standing still (death);
- god mode;
- another version;
- a wrong claimed stage or ticks;
- 32 malformed logs;
- 300 random garbage logs;
- corrupted chunks;
- every golden, malformed log and fuzz log again in slices, equal to `verifyClear` to the last field,
  and cursors and budgets that must be refused;
- a determinism fuzz of 24 random input logs, each replayed twice. Their hashes must match the
  Node-recorded `qa/golden/fuzz.json`, so goja is held to the same bits.

The original 12-level checkpoint recorded 86 checks passing on the source sim and bundle in Node and goja, with all 12 Chromium replays matching their logs and `endHash`. That is historical evidence. Current candidate reports and CI must separately establish all 13 production clears and the deliberate 11-clear historical forced-disabled lane.

## Historical sizes (original 12-level checkpoint)

These recorded logs come from the golden bot, which changes input up to every 6 ticks. That is much busier
than a human player.

| Level | Ticks | `inputs` (bytes) | Log JSON (bytes) | 4096-byte chunks |
|---|---|---|---|---|
| 1 to 10, 12 | 7,061 to 7,962 | 8,028 to 8,852 | 8,257 to 9,082 | 3 |
| 11 (chase) | 7,061 | 2,412 | 2,657 | 1 |

The largest is level 4 at 9,082 bytes, which splits into chunks of 3054, 3054 and 3052 bytes.

Each input change costs about 2.7 encoded bytes (a 1 to 2 byte mask and a 1 to 2 byte run,
plus a third for base64). The 32 KB cap therefore holds roughly 11,000 changes. That is about 9
minutes at the bot's pace, and 30 to 90 minutes at a human's 2 to 6 changes per second. A typical
2-minute human clear should take 1 to 3 KB. A pathological log that changes input every tick
reaches 32 KB after about 7,000 ticks. Such logs are not attached, and the hub sees a report with
no `replay`.

## Performance

Measured on 2026-12-23 on a heavily loaded Mac (load average above 90): CPU time, the lower of two runs,
before and after taken back to back. Trust the ratios, instructions and allocations. The milliseconds are too
high for an idle machine, by an unknown amount. No idle figure exists for the current simulation.

**A whole replay**, mean of the 14 goldens (6,079 to 9,379 ticks). Goja is dop251/goja of June 2025. The one in
the hub's server (September 2026) is as fast: 1,229 ms against 1,231 ms with both running side by side.

| | Before (`a42dffe065adcf50`) | After (`0a5eecd1cd944362`) | Ratio |
|---|---|---|---|
| goja, CPU time | 2,540 ms | 1,860 ms (about 0.24 ms per tick) | 0.73 |
| goja, instructions | 24.8 billion | 17.6 billion | 0.71 |
| goja, allocations | 18.9 million | 13.5 million | 0.72 |
| goja, memory allocated | 936 MB | 639 MB | 0.68 |
| Node 22, CPU time (warm) | 30.3 ms | 21.4 ms | 0.71 |

The same goldens on GitHub's Linux runners (`replayMs` in the goja job, one replay each, wall time): 2,063 ms
and 3,134 ms on average in two runs of the old version, 1,678 ms in one run of the new one (944 to 2,415 ms by
stage). Runners differ that much between runs, so take the gain from the table above.

Stages 8 to 14 and the Node row were measured on `0036f2d76f6a08fa`, which differs from the final version only
in how `replaySlice` writes and checks a cursor. On stages 1 to 7 both versions allocate the same.

**One step of `replaySlice` in goja**, on the final version, stages 1, 7, 10, 11, 12 and 14, CPU time, the lower
of two runs of every step. The Mac ran at about 0.27 ms per tick here; GitHub's runner above needed about 0.22.

| `maxTicks` | Steps for 7,500 ticks | Mean step | Worst step | All steps, compared with one whole replay |
|---|---|---|---|---|
| 15 | 500 | 7 ms | 53 ms | 2.03 times the instructions |
| 30 | 250 | 10 ms | 48 ms | 1.38 |
| 60 | 125 | 18 ms | 64 ms | 1.11 |
| 120 | 63 | 34 ms | 106 ms | 1.04 |

The worst step hardly shrinks with `maxTicks`, because much of it is reading and writing the state in the cursor.
A step of a single tick costs 1 ms while little is on screen, and 39 ms at the largest cursor seen (stage 12 with
a barrage of 126 missiles in the air, 65 KB). Cursors average about 13 KB.

The same steps in the goja of the hub's server, with the Mac less busy (load average about 30 to 40): 7 ms on
average and 40 ms at worst for 30 ticks, 9 and 36 for 60, 19 and 51 for 120, 57 and 144 for 300.

**Recommended: `maxTicks` 60, one replay per match step, in a loop of 10 Hz or slower.** A 7,500-tick replay then
takes about 13 seconds. In a 20 Hz loop, which has 50 ms, a few steps can run over at any setting; 30 ticks keeps
that rare and also takes about 13 seconds. Measure on the hub's own server before raising the number.
Budget ticks per step and put no time limit on the whole check: a slow server then takes longer to confirm a win,
and never refuses a real one.

A whole replay in one call still misses the 100 ms target in goja by far. `verifyClear` belongs off the request path:
use `replaySlice`, a queue, or the same bundle in a Node or V8 process.

What the profile showed before the change, as shares of a goja replay including callees: `combatHitbox` 34%,
`enemyShotContact` 27%, the barrage loop 21%, pickups 17%. The fixes are listed in the re-pin log above. What is left is spread
over ordinary per-tick work; the checks in `sprite-hitboxes.js` are the next candidate.

Already ruled out or measured:

- iterator helpers (removed, no change);
- strict mode (no change);
- a correctly rounded double-double sin, 75 µs a call in goja (replaced by the musl kernels);
- skipping cosmetic sparks on the server, about 20% faster (not done, because it would split the
  client and server hash).

## Determinism

- The simulation is a fixed 60 Hz step that reads only the input frame.
- Engines' libm differ, so `game.js` and `codebreak.js` call `SimMath`
  (`runtime/story/sim-math.js`) instead of `Math.sin/cos/atan2/hypot`. `SimMath` uses only
  `+ - * /` and `sqrt`, which IEEE 754 makes exact on every engine.
- `atan2` and `hypot` match V8 bit for bit. `sin` and `cos` (fdlibm reduction, musl kernels)
  differ from Chrome's last bit for about 1% of arguments. That is a 1e-14 px change no player can
  see, and it is the only change to gameplay arithmetic in this work.
- `x ** 2` (Goldie's recoil) is exact in both V8 and Go.
- Numbers hash by their IEEE bits.

## Limitations

- **Performance in goja** (see above).
- **Tickets clears carry no log** (SDK API; see "How logs reach the hub today").
- **A replay proves that the inputs legally clear the level, not that a human typed them.** A
  bot such as `tools/story-bot.mjs` makes valid logs. A server seed does not stop that: it only
  fixes the pickup plan the bot has to play. Duplicate detection and time floors limit the abuse.
- `loadout.pilot` unlocks and the carried `shieldWait` are only range-checked, and the pilot
  does not affect the simulation. The hub can check unlocks against the player's save or Relics.
- God-mode clears never verify. Today the hub grants the Breakwater Coin for god-mode wins too. If
  the hub starts requiring a verified replay, god-mode Coin claims will stop working, as the
  contract intends.
- Only Chromium was run in the browser. With `SimMath` there is no known source of divergence
  in Firefox or Safari, but those browsers were not tested.
- The goldens are bot runs, not human playtests.
- **Ranks and best times are client-authoritative.** Story mode stores a best `{ticks, hits, rank}` per level in the story save, which syncs to the hub's cloud save (`story-progress.js`). The browser writes them and nothing verifies or reads them. They must never feed rewards, unlocks or a leaderboard as they stand: a board or reward needs the time from a server-side `verifyClear` of that run's log (`ticks` in its result), and hits would need to be derived from the replay too.
