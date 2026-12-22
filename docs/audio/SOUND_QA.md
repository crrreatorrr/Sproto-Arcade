# Sproto Arcade — Sound QA audit (step A)

Audit date 2026-12-14, branch `claude/audio-immersive-sound-8c7e47`. Four parallel audits, merged below:
1. Existing audio code, delivery and budget constraints
2. Player, combat, pickup, UI and HUD events
3. Levels, arenas, story and music
4. Bosses, phases, weapon animations and hook points

## Summary

- **Two pages, two engines.**
  - `legacy.html` (Story, `game.js`) uses `story-audio.js` (`window.ArcadeAudio`): 26 synth voices keyed by `'freq:end'`, plus four 4-bar sequenced synth loops (harbour, neon, flight, vault) shared across 14 levels.
  - `index.html` (Machine Trials, `rework.js` + `runtime/core/world.js`) has one 0.12 s beep and its own AudioContext.
  - There are no audio files at all.
- **Missing:**
  - title/menu music, an ambience bus, and per-level identity;
  - boss intro stings, phase-change risers (the 5 s transform is silent), victory/defeat stingers and a low-health modifier;
  - sound for about 21 boss moves, all barrages, pickups, normal boss hits and menus;
  - pitch/gain variation, voice limits, panning and `visibilitychange` handling.
- **Weak:**
  - The compressor (−10 dB, ratio 8) is shared with music.
  - Noise bursts click.
  - A gamepad-only start may leave the context suspended.
  - The synth music is placeholder material, so keep it as the fallback.
- **Determinism boundary.**
  - `tools/build-server-sim.mjs` bundles `game.js`, `codebreak.js`, `arena-effects.js`, `levels.js`, `density-attacks.js`, `phase-powerups.js` and others into `dist/arcade-sim.server.js`. Its hash is `ARCADE_SIM_VERSION`.
  - Every existing `sound(...)` call must stay byte-identical, and no new audio call may go into an extracted function.
  - Add audio by wrapping globals from a browser-only script (like `boss-presentation-hooks.js`), by state diffs after `update()`, and through `setOverlay`, `announce` and `ArcadeDialogue`.
  - In Trials, read `world.events` after each `world.step`.
- **file:// delivery.**
  - fetch/XHR fail, and `<audio>` routed into Web Audio is silent.
  - Base64 inside a classic `.js` file, decoded with `decodeAudioData`, works (measured in headless Chromium).
  - The CI Chrome helper adds `--allow-file-access-from-files`, so the playtest must use a real file:// load without that flag.
- **Build and budgets.**
  - `?v=` cache keys come from `tools/refresh-script-keys.mjs` and are enforced by `runtime/fixtures/crash-guard.test.js`.
  - `tools/build-web.mjs` copies page `<script>` tags and the files the pages request, but not raw audio files.
  - There is no byte budget anywhere (`qa/build-budget.mjs` only checks for archived art).
  - The hub's copy is the `web-build` CI artifact (`dist/`), not a raw copy.
- **Boss scope.** 88 (boss, phase, weapon animation) combos:
  - Bosses 1–13: 2 phases × rows A/B/C, 4 frames at 10 fps (anticipation, lock, muzzle, recoil). The spawn happens on column 2.
  - Sprotel: 4 P1 + 6 P2 attacks, 16 frames each, released on frame 8.
  - Plus 113 projectile themes, 13 barrage themes and 12 ceiling-sweep specials.


---

## QA-1: Existing audio code, quality, and delivery/budget constraints (Sproto-Arcade)

Repo audited read-only at `Sproto-Arcade/.claude/worktrees/audio-immersive-sound-8c7e47` (HEAD 4f2121c). Paths below are relative to that root unless absolute.

## 0. Two pages, two audio worlds

| Page | Mode | Game loop | Audio today |
|---|---|---|---|
| `legacy.html` | Story mode (14 levels, the hub cabinet's main game, holds the hub link; `index.html` redirects `#t=` tickets here) | `game.js` + `codebreak.js` | `story-audio.js` (`window.ArcadeAudio`): 26 synth SFX voices, 4 sequenced synth tracks |
| `index.html` | "Machine Trials" (`rework.js` + `runtime/core/world.js` + `stages/*/stage.js`) | `rework.js` | **Almost silent.** `story-audio.js` is loaded only for the volume/mute prefs. The only sound is `rework.js:19` `tone(hz)`, a 0.12 s sine beep from its **own** AudioContext wired straight to `destination` (bypasses buses and limiter). It plays on Start (`rework.js:31`, 420 Hz) and on each new cue text (`rework.js:213`, 580 Hz). No music. |

Trials has a ready event hook it never consumes: `world.events` (reset each tick at `runtime/core/world.js:163`). Types: `phase`, `loss`, `clear` (:76-78), `targetHit`, `targetDefeat` (:318-319), `targetDeflect` (:342), `phasePickup` (:369), `counter` (:374), `pickupShield` (:377), `hit` (:378), plus `spawn`/`expire`/`collect` from `phase-powerups.js:45-53` and one in `stages/02-last-light/stage.js:25`. There is no event for player fire, jump, dash, or hazard spawn (hazard spawn sets `cue()` at world.js:101).

## 1. `story-audio.js` (183 lines): API and internals

Header comment: browser only and presentation only. The sim calls `sound(freq,end,length,volume)` and never reads anything back. No audio files; everything is oscillators and filtered noise.

### Graph (built in `attach(ctx)`, :26-41)
```
voice nodes -> sfxBus (gain 1.5) ─┐
music notes -> musicBus (0.5; ducked .16) ─┴-> master (gain = muted?0:volume) -> DynamicsCompressor(thr -10 dB, ratio 8, attack 3 ms, release 150 ms, knee default 30 dB) -> destination
```
- `attach(audio)` adopts **game.js's** AudioContext (created in the Start click). It is idempotent per context. A 1 s mono white-noise buffer comes from a fixed xorshift seed (:35-39) and is never shared with the sim RNG.
- `tone(bus,{type,from,to,length,volume,at,attack,cutoff})` (:42): one oscillator, optional lowpass, linear attack and exponential decay to .0005.
- `noise(bus,{length,volume,from,to,type,q,at})` (:52): looped noise buffer, biquad sweep. Gain **starts at full volume with no attack ramp**. The start offset is `(start*7919)%1`, the only per-play variation anywhere.
- Helpers: `zap`, `thud`, `launch` (:62-64).

### Public API: `window.ArcadeAudio` (:174-182)
| Member | Meaning |
|---|---|
| `sfx(audio,freq,end,length,volume)` | Body of game.js `sound()`. Returns false when the context is not running, and the caller then uses its own oscillator. Looks up `VOICES[freq+':'+end]`. Unlisted pairs play a triangle sweep on the sfx bus (:97-104). |
| `voices` | `Object.keys(VOICES)` (26 keys). The browser test needs `>=12`. |
| `tracks` | `['harbour','neon','flight','vault']`. The browser test needs exactly 4. |
| `levelTracks` | Copy of `LEVEL_TRACKS`. |
| `music.start(audio,levelId,phase)` | Attaches, picks the track, resets the step, un-ducks, and starts a `setInterval(pump,40)` lookahead of 0.18 s. Levels 11 and 12 always use form 2. |
| `music.phase(2)` | Switches to the phase-2 form and jumps the step to the next bar start. This **cuts the current bar short**: it does not wait for the bar to end. |
| `music.duck(on)` | musicBus to 0.16 or 0.5, with a time constant of .08. |
| `music.stop()` | Clears the interval and drops the track. Notes already scheduled ring out. |
| getters `music.playing` / `form` / `ducked` | Asserted by `qa/story-results-browser.mjs`. |
| `volume`, `muted`, `setVolume(v)` (rounded to 0.05), `setMuted(b)`, `onChange(fn)` | Persisted in `localStorage['sproto-arcade-audio-v1']` = `{volume,muted}`, default `{.8,false}`. **There is only one master slider**: no music, SFX or voice sliders. |

Listeners and UI: `game.js:3694-3703` (legacy `#audio-controls` −/+/Mute, steps of ±0.1) and `pixel-bar.js:100-113,178-179` (Settings > Audio tab: "Master volume" ±0.05 and Mute, on both pages).

### VOICES map: key -> call site -> event
| Key `freq:end` | Call site (len, vol) | Gameplay event | Synth recipe |
|---|---|---|---|
| `500:250` | game.js:1529 (.047,.019) | Player primary shot (spark or green laser). It sounds only when `time%18<9`, so about half the shots are silent | square 640->300 |
| `195:400` | game.js:1576 (.12, .04 default) | Jump | sine up-chirp |
| `470:155` | game.js:1585 and game.js:1626 (.13,.04) | Dash on foot, and saucer dash in `moveSaucer` | band-passed noise + sine |
| `480:850` | game.js:1505 (.16,.042) | Shield up | 3-sine shimmer |
| `590:860` | game.js:1535 (.075,.025) | Missile fire | launch() |
| `215:560` | game.js:1542 (.16,.045) | Flight/naval delayed heavy shot: red-arm laser, or naval torpedo lanes | zap |
| `260:430` | game.js:1549 (.10,.035) | Bomb lob (on foot) | sine |
| `260:630` | game.js:1555 (.12,.05) | Flight beach ball / naval water mine launch | 2 sines |
| `750:970` | game.js:2312 (.08,.035) | Weak-spot hit on the boss (the only hit-confirm sound) | 2-note square ding |
| `135:47` | game.js:1432 (.21,.11) | Player loses a heart (`hurt`) | square drop + noise |
| `102:42` | game.js:1855 (.22,.10) | Boss `quake`/`sweep` boulders | thud |
| `97:38` | game.js:1875 (.23,.11) | Boss `drop` landing | thud |
| `170:72` | game.js:2217 (.15,.05) | Player bomb explosion (`boxBlast`) | thud |
| `380:65` / `138:65` | game.js:2001 (.21,.07) | Ground lanes for `rift` / `eruption` | zap+noise / thud |
| `190:68` | game.js:1734 (.19,.04) | Mecha rocket launch (`launchMechaRocket`, `airMechaMissiles`) | launch() |
| `340:110` | game.js:2374 (.16,.05) | Goldie's chase shots (Rooftop, id 11) | zap |
| `570:130` | game.js:1945 (.24,.08) | Vault laser beam (arena hazard, Marina mechanics: ids 1 and 13) | zap + noise |
| `320:730` / `890:185` | game.js:2944 / 2946 (.27,.04 / .26,.09) | Verse Gate gem laser charge / fire | sines / zap |
| `940:150` | codebreak.js:115 (.26,.085) | Bitcoin Sheriff beam (Codebreak, id 12) | zap |
| `300:62` | game.js:1826 (.36,.1) | `ceilingSweep` start | saw + noise |
| `230:44` | game.js:1846 (.46,.14) | `shieldPulse`, a mandatory shield check | saw + noise + sub |
| `235:900` | game.js:2209 (.4,.095) | `defeatBoss` | riser |
| `310:70` | codebreak.js:363 (.45,.085) | Codebreak "summit reached" shift. **Dead**: `b.shift=1` is set just before the call, and `sound()` returns early when `isCodebreak()&&boss.shift===1` (game.js:638) | — |
| `165:38` | codebreak.js:376 (.65,.12) | Sheriff wrecked (Codebreak defeat) | sine + noise ×2 |

Call sites with **no VOICES entry** (they play the bare triangle fallback):
- game.js:412 `520:880`: co-op revive.
- game.js:1952 `(380+levelIndex*35):140`: phase-2 arena hazard volleys. The pitch depends on the level.
- codebreak.js:126 `300:100` / `710:100`: Sheriff shots (sprite 2 or other).
- game.js:2140 `(155+23i):(37+12i)`: STAGE_BLAST. Deliberately silenced: the whole `sound()` returns while `phaseShift===STAGE_BLAST`, which also mutes any other sound on that tick.

Other listed files have **no `sound()` callers**: moonkeep-jet.js, speedboat.js, menus.js, arena-effects.js, boss-transitions.js, boss-presentation-hooks.js, density-attacks.js, phase-powerups.js, runtime/**, stages/**, story-dialogue.js.

Silent story events (no call site), by move in `updateBoss` (game.js ~1800-2035): `slabs, rush, crossfire, rain, ricochet, fan, gearPincer, lanternShower, slabGates, crescentArc, bankShot, skimmer, splitArc, comet, ripple, minefall, floorSaw, hammer, starCross, needleFall, eyeShot`. Also silent: all density barrages, the new signature attacks (Redkev `forgePress`/`portalRing`, Sprotel P2 beer stick, cocktail cannon, snacks, marlin, disk laser, sound-wave missiles), attack wind-ups (`b.tell`), ordinary non-weak boss hits, pickup spawn/collect/expire, shield absorb, dash counters, phase transitions, knockout/lost, clear, victory, new best, menus and UI.

### Music (:106-172)
- A 16-step sequencer with bass (triangle, lowpass 900), lead (square), a pad triad per bar (3 saws), and drums (sine kick, noise snare and hats). Patterns are strings.
- Tracks: `harbour` (D dorian, 108 bpm), `neon` (E minor, 118), `flight` (C mixolydian, 124), `vault` (B phrygian, 112). Each has 4 bars, so the loop is about 9 s.
- Phase-2 form: +3 semitones, ×1.1 tempo, the lead shifted 8 steps with an octave answer, extra hats.
- `LEVEL_TRACKS` (:123): harbour = 1 Marina, 13 Redkev, 4 Ranch; vault = 2 Last Light, 14 Sprotel, 8 Crown, 9 Hatchery; flight = 3 Mudline, 7 Moonkeep, 11 Rooftop; neon = 5 Neon, 6 Circuit, 10 Verse, 12 Codebreak. `runtime/fixtures/story-audio.test.js` asserts that every level id has an entry and that `tracks[levelTracks[14]]===tracks[levelTracks[2]]==='vault'`.
- Triggers in game.js:
  - `storyRunStart()` (:849-860, called from `begin` :834) calls `music.start`. If the context is still `suspended`, it starts the music after `resume()` settles.
  - `trackRun()` (:880, every HUD tick) calls `music.phase(2)` when `boss.phase===2`.
  - `setOverlay` (:772) calls `duck(next!=='play')`. Lost, clear, won and paused all **duck but never stop**, so music keeps looping under result screens.
  - `feedbackPause`/`feedbackResume` (:3594/:3600) duck.
  - `returnToTitle` (:3628) stops.
  - There is **no title/menu music**.

### AudioContext lifecycle
- Created **only** in the `#start` click handler: `game.js:3764-3765` `if(!audio&&window.AudioContext)audio=new AudioContext(); audio?.resume()`. There is no `webkitAudioContext` fallback, unlike rework.js.
- Browser test: "no audio context before the first click" (`qa/story-results-browser.mjs:16`).
- There is no later resume retry on keydown or pointerdown. `gamepad.js:282` starts with a synthetic `$('start').click()`. Gamepad input is likely not a user activation, so a gamepad-only session can stay `suspended` and silent. iOS `interrupted` state is not handled.
- **No `visibilitychange` audio handling.** The only listener is `runtime/crash-guard.js:192`. Window `blur` (game.js:3686) pauses the game, which ducks the music to 0.16, but the context keeps running. A hidden tab throttles `setInterval(pump,40)` to about 1 s, so music stutters until `pump` resyncs (:150).

## 2. Weaknesses
1. **Placeholder synthesis.** All SFX are 1-3 oscillators. Every boss shares the same `thud`/`zap`/`launch` timbres, so there is no boss identity. Per the plan doc (docs/GAMEPLAY-IMPROVEMENT-PLAN.md:403), "Nobody has listened to it critically".
2. **No variation.** Pitch and gain are fixed every time. Only the noise offset varies. There is no round-robin and no panning: everything is mono-centre.
3. **No voice management.** There are no per-sound or per-bus caps and no priority. Stacked boulders, beams and hits, plus lockstep catch-up ticks (coop-net.js:22) and multi-step frames, all pile into the compressor.
4. **Clipping and mix risk.**
   - The chain is master (≤1) × sfxBus 1.5 × per-voice multipliers up to 1.3.
   - The compressor has a 30 dB soft knee and ratio 8, which is not a brickwall limiter. The spec asks for −6 dB threshold and fast attack.
   - Music shares that compressor, so SFX pump the music.
   - `noise()` starts at full gain with no attack, which clicks.
   - Two paths bypass the limiter: game.js's fallback oscillator (:642-650, used if `ArcadeAudio` is missing) and rework.js `tone()` (its own context, straight to destination).
5. **Thin music.**
   - Only 4 tracks cover 14 levels; harbour, for example, plays on Marina, Redkev and Ranch.
   - There is no boss-intro, victory, defeat or stinger state, and no title music.
   - Music keeps looping on result screens.
   - The phase-2 switch cuts mid-bar.
   - There is no low-health modifier. A 1-heart vignette exists at game.js:1011 and is a good hook.
   - Ducking is pause-only.
6. **No per-level ambience** of any kind.
7. **Broken or dead keys:**
   - `310:70` is never heard.
   - 5 call-site families fall through to the raw triangle: revive, phase-2 hazards, Sheriff shots, and stage blast (muted).
   - The STAGE_BLAST guard mutes every `sound()` on that tick.
8. **Trials page is effectively silent**, as described in §0.
9. **Settings:** there is only a master slider. The spec wants master, music and SFX sliders, which means extending `pixel-bar.js`'s Audio tab and the legacy `#audio-controls`. The tests read `#pb-level` and `#pb-mute`, and expect `localStorage` to hold exactly `{volume,muted}` (story-results-browser.mjs:84). Adding keys breaks that `deepEqual`.

## 3. Hooks for the overhaul without touching the simulation
- **Keep every `sound(freq,end,...)` call site byte-identical** and route by key inside `ArcadeAudio.sfx`. Then `dist/arcade-sim.server.js` and `ARCADE_SIM_VERSION` do not change.
- Browser-only observation precedent: `boss-presentation-hooks.js` wraps the globals `fire`, `hitBoss`, `updateBoss` and `updateCodeAttack` after game.js loads. It is outside the sim SOURCES. New audio hooks can wrap `startMove`/`updateBoss` for wind-ups and silent moves, `hurt`, `defeatBoss`, and the pickup functions the same way. They must not mutate state, because `qa/replay-golden-browser.mjs` checks that client end hashes equal the server's.
- Existing browser-only callbacks:
  - `window.ArcadeDialogue?.onRunStart`, `onMode`, `onKnockout`, `onClear`, `onAnnounce`, `onQuiet`, `onTitle`, `onWonContinue` (game.js:519, 658, 790-791, 835, 1151, 1246-1278, 3782, 4066). Wrapping or chaining these gives boss intro (announce), victory, defeat and title states.
  - `setOverlay` modes: `play/paused/lost/clear/won/title`.
- Trials: consume `world.events` each tick in rework.js.

## 4. Delivery constraints

### Script loading and cache keys
- Both pages use classic synchronous `<script src="file?v=<12 hex>">` tags. `story-audio.js` loads before `game.js` (legacy) and before `rework.js` (index). There is no bundler and no `defer`/`async`.
- `?v=` is the first 12 hex digits of the file's sha256. `node tools/refresh-script-keys.mjs` rewrites every existing `src="X?v=<hex>"` on every top-level `*.html`. It only rewrites tags that already have a `?v=<hex>`, so a new tag needs a placeholder such as `?v=0`.
- The key is **enforced** by `runtime/fixtures/crash-guard.test.js:181-191`, which runs in `qa/run-all.mjs`. It requires a matching key for every local keyed script on every page, at least 10 keyed scripts on each page, and that crash-guard loads before game.js and rework.js.
- `qa/static-checks.mjs`:
  - There must be no network (`http`/`//`) scripts, and every script `src` must exist.
  - `levels.js` must contain 14 levels.
  - Every `<a href>` must point to a shipped page (`PAGES` in build-web).
  - There is no lint or allowed-globals rule for browser files.
- Each new synchronous multi-MB script delays Start. `qa/cold-start-browser.mjs` and `qa/lazy-load-browser.mjs` only report bytes and ms; they have no threshold. There is **no precedent for dynamic `<script>` injection**.

### `tools/build-web.mjs` -> `dist/` (the hub's artifact)
- It copies three things:
  1. Every `<script src>` on index.html and legacy.html.
  2. Literal asset paths matching `png|jpe?g|webp|svg` that exist. **Audio extensions are not in that regex** and not in its MIME `TYPES` map.
  3. Every same-origin request seen while Chromium runs both pages over HTTP: legacy `?assetAudit=1` with `__arcadeAssets.loadEverything()`, plus Trials starting every stage in both entries.
- It also copies `EXTRA` (favicon, pixel-bar.css, art/pixel-bar/*).
- It then serves `dist/` and replays the run, failing on any missing request or page error, and runs `budgetViolations`.
- Audio shipped as `<script>`-tag `.js` files is copied automatically. Raw audio files would need a regex/TYPES change or must be requested during the exercise.
- **CI never runs the game over file://.** build-web serves over HTTP, and `qa/browser-cdp.mjs:17` launches Chrome with `--allow-file-access-from-files`. So a fetch-based loader could pass QA and still fail for real file:// players. *(2026-12-21: fixed. The helper no longer adds the flag, and the `from-disk` job in `.github/workflows` runs `qa/file-play-browser.mjs` and `qa/audio-file-browser.mjs`.)*

### Budget
- `qa/build-budget.mjs` has **no size limit**. It only rejects `art/reference/**` and a canonical PNG that sits next to its `-presentation.webp`.
- A grep of qa/ and docs/ found no byte, KB or MB budget for scripts or audio.
- For context, the last local hub copy's manifest is 1301 files and 273.4 MB, and story mode preloads about 38 MB before Start (docs/HUB-COOP-PLAN.md:14).
- The only stated risk is "download size" in docs/GAMEPLAY-IMPROVEMENT-PLAN.md:266 (C3).
- Production `deploy-game.sh` precompresses `*.js` with gzip -9 and brotli -q 11 (`metaverse-hub/deploy/scripts/lib.sh:53-67`). Base64 of mp3/ogg in a `.js` therefore recovers most of the 33% inflation on the wire. It does not reduce parse or memory cost.

### Server simulation (`tools/build-server-sim.mjs`)
- `SOURCES = density-attacks.js, phase-powerups.js, sprite-hitboxes.js, levels.js, arena-effects.js, codebreak.js, game.js`, with the prelude `runtime/story/sim-math.js` and `replay.js`, and the entry `runtime/story/server-entry.js`.
- It extracts top-level declarations reachable from the entry and transpiles them to ES5. The entry stubs `function sound(){}` (server-entry.js:8), plus `refreshHud`, `announce`, `setOverlay`, `clearLevel`, and others.
- The **bundle body contains every `sound(...)` call verbatim** (for example dist/arcade-sim.server.js:5974-8232).
- `ARCADE_SIM_VERSION` = sha256(body)[0:16]. Any edit to an extracted function, including changing `sound()` arguments or adding or removing a call, changes the version. That has three consequences:
  - You must run `node tools/build-server-sim.mjs` and commit both `dist/arcade-sim.server.js` and `runtime/story/sim-version.js`. CI runs `tools/check-server-bundle.mjs` in gameplay.yml.
  - The hub must vendor the new bundle from the same commit.
  - Old client logs are rejected with `sim version mismatch` (docs/SERVER-SIM.md:189-206).
- Extracted code may not reference browser names: `window`, `AudioContext`, `globalThis`, `setTimeout`, `Promise`, and the rest of the list at build-server-sim.mjs:37-39 and check-server-bundle.mjs:46. Calling a new helper such as `sfx('id')` from sim code would therefore fail the build unless it is stubbed in server-entry.js, and that changes the version.
- **Goldens** (`qa/server-sim-goldens.mjs` with `server-sim-cases.js`; also `--collision-disabled`) re-stamp the current version (cases.js:27) and compare end-state hashes. They break only if audio code mutates sim state or RNG. Version churn alone does not break them.
- `story-audio.js` and any new audio files sit **outside** SOURCES, so they are free to change.

### metaverse-hub copy
- `~/games/metaverse-hub/apps/hub/public/play/sproto-arcade/` is gitignored (`.gitignore:17`). It is filled by `node scripts/fetch-game-web.mjs sproto-arcade`, which downloads the **`web-build` GitHub Actions artifact**. That artifact is `dist/` from `.github/workflows/web-build.yml` running `tools/build-web.mjs`.
- Production publishes that same tree with `deploy/scripts/deploy-game.sh` to `play.<domain>/sproto-arcade/` (Caddy, brotli/gzip precompressed). So the hub copy is **built from dist/, not copied raw**.
- The local copy is stale: it has 27 entries and lacks `story-audio.js`.
- The CSP (`deploy/Caddyfile:214`) only sets frame-ancestors, base-uri and object-src, so it does not restrict media or scripts.

## 5. file:// confirmation (measured)
I ran an experiment in headless Chromium (Playwright 1.x from Sproto-Fighter's node_modules, no flags) with a page and a WAV opened via `file://`:

| Method | file:// | http:// |
|---|---|---|
| `fetch('tone.wav')` | **ERR "Failed to fetch"** | ok |
| XHR arraybuffer | **ERR onerror** | ok |
| base64 in a classic `<script>`, then `atob` and `decodeAudioData` | **ok** (1.00 s buffer) | ok |
| `new Audio('tone.wav')` | plays (canplaythrough) | plays |
| `createMediaElementSource(<audio>)` into an analyser | **peak 0.000** (CORS-zeroed: silent through Web Audio) | peak 0.366 |

Conclusions:
- Decoded buffers that go through Web Audio buses, the limiter, ducking or panning must be embedded as base64 (or similar) inside classic `.js` files.
- `<audio>` elements work on file:// but only via `element.volume`. They cannot join the bus graph.
- WebKit and Firefox were not installed, so they were not tested.

**The repo embeds no binary as base64 today.** `runtime/story/replay.js` uses base64 only for replay input logs, and there are no `data:` URIs. The largest classic data script is `sprite-hitboxes.js` at 868 KB, then `sprotel-art.js` at 235 KB. The game has no `fetch`/XHR at all. Images load on file:// through `new Image(); img.src = relativePath` (for example `boss-sheets.js:143-144`), which works because image elements, like media elements, are allowed on file://.

---

## QA-2: Player / combat / pickups / UI / HUD sound events (Sproto Arcade)

Worktree: `/Users/kenhiraoka/games/Sproto-Arcade/.claude/worktrees/audio-immersive-sound-8c7e47` (read-only audit).
Boss attack cues are out of scope (other agent) except where they double as player feedback.

## 0. Two pages, two engines

| Page | Mode | Main script | Sim | Audio today |
|---|---|---|---|---|
| `legacy.html` | **Story** (campaign, 14 levels; solo, local 2P, online 2P co-op) | `game.js` (+ `codebreak.js`, `arena-effects.js`, `levels.js`, `density-attacks.js`, `phase-powerups.js`, `sprite-hitboxes.js`) | Top-level classic-script globals. Extracted into `dist/arcade-sim.server.js` (hub replay verifier) | `sound(freq,end,len,vol)` game.js:635 -> `ArcadeAudio.sfx` story-audio.js:93 (synth voices keyed by `"freq:end"`, story-audio.js:64-90) + synth music sequencer (story-audio.js:105-167) |
| `index.html` | **Machine Trials** (practice / full run / phase-2 practice / sectors, seeded) | `rework.js` (adapter) + `runtime/core/world.js` (`Arcade.World`) + `runtime/weapons/weapons.js` + `stages/*/stage.js` | `World.step()`; NOT in the server bundle | Only `tone(hz)` rework.js:19 (own AudioContext, 120 ms sine): run start rework.js:31 `tone()` (420 Hz) and cue-text change rework.js:213 `tone(580)`. Nothing else. `story-audio.js` is loaded but only used for volume/mute prefs. |

`legacy.html` = Story; "legacy" in other names (`updateLegacyStage`, `renderLegacyScene`, `drawLegacyDensity`) means the story engine, not a separate mode. Co-op is story-only (not chase, not Codebreak: game.js:351).

### Server-sim bundling (determinism boundary)

`tools/build-server-sim.mjs:30` SOURCES = `density-attacks.js, phase-powerups.js, sprite-hitboxes.js, levels.js, arena-effects.js, codebreak.js, game.js`; prelude `runtime/story/sim-math.js, replay.js`; entry `runtime/story/server-entry.js`. It extracts every top-level declaration transitively needed by `resetRun/update/simState`. Comments are stripped (line 273) but **any code change inside an extracted function changes `ARCADE_SIM_VERSION`** (docs/SERVER-SIM.md "Versioning"), which makes the hub reject logs from the other version until it re-vendors the bundle.

server-entry.js supplies its own no-op versions, so these game.js functions are **browser-only (not extracted) and safe to edit**: `sound` (server-entry.js:8), `refreshHud` (:9), `showLevelControls` (:10), `announce` (:11, only sets banner), `setOverlay` (:12, only sets mode), `clearLevel` (:17, which also replaces `clearCoopLevel`). Also never extracted: `render`/`renderLegacyScene`/`drawFeedback`, `trackRun`, `storyFrame`/`loop`, `begin`, `pause`, `retryCurrentPhase`, `returnToTitle`, DOM handlers.

Extracted (editing them changes the sim version): `hurt`, `movePlayer`, `updateShield`, `moveGround`, `moveSaucer`, `fire`, `hitBoss`, `updateBullets`, `boxBlast`, `defeatBoss`, `startStageShift`, `advanceStageShift`, `enterPhaseTwo`, `updatePhasePowerups`, `updateCoopPowerups`, `reviveSeat`, `coopKnockout`, `dropSeat`, `barrageFall`, `updateLegacyDensity`, `updateChase`, `updateCodebreak`, `fireCodeWeapon`, `startBoss`, `startChase`, `startCodebreak*`, and all of `phase-powerups.js`.
`runtime/core/world.js`, `runtime/weapons/weapons.js`, `rework.js`, `stages/*` are not bundled, but Trials is seed-reproducible ("SAME SEED, SAME FIGHT", rework.js:243) and stage tests count `world.events` (e.g. stages/13-redkev/test.cjs:21-22), so treat World as sim too.

## 1. How presentation can observe events without touching determinism

Ranked by preference.

1. **`sound()` is already the story event bus, browser-only.** Every existing cue goes through game.js:635. Map `freq:end` to an event id there or in `ArcadeAudio.sfx` (story-audio.js:93); the `VOICES` table (story-audio.js:64-90) already is that map. Caveats: line 638 drops the stage-blast cue (game.js:2140) and the Codebreak shift cue (codebreak.js:363, fires when `boss.shift===1`). Some keys are level-dependent (2140 `155+levelIndex*23`, 1952 `380+levelIndex*35`), and story-audio.js labels `170:72` (boxBlast = **player bomb explosion**) as a boss attack.
2. **Wrap global functions from a later script (the existing pattern).** `boss-presentation-hooks.js` (legacy.html, after game.js) reassigns the global bindings of `fire`, `hitBoss`, `updateBoss`, `updateCodeAttack`, `updateVerseGemLaser`, `enemyShotContact`, `hurt`, `updateBullets`, `updateChaseAttacks`, `updateCodeShots`, `updateLegacyDensity`, `updateVaultBeam`, `updateHazards`, `puff`, `render` (lines 20-187). Each wrapper calls the original with the same arguments and only reads state. The header says "deliberately outside the replay simulation SOURCES". Its `hurt` wrapper (114-128) already tells a real hit from a shield/guard block by comparing `hp`/`inv`/`godHits` before and after. An `audio-hooks.js` loaded after it can wrap `hurt`, `hitBoss`, `defeatBoss`, `startStageShift`, `enterPhaseTwo`, `reviveSeat`, `boxBlast`, `updateShield`, `moveGround`, `moveSaucer`, `fireCodeWeapon`, `barrageFall`, `dropSeat` and leave the bundle untouched. Rules for these wrappers:
   - Never write sim state or call `cosmeticRandom`/`puff`.
   - `enterPhaseTwo` runs `startMove()` speculatively and then restores `boss` (game.js:2163-2169), so don't emit from a `startMove` wrapper.
   - In co-op, `withSeat` (352) swaps `player` and `inputFrame` during calls, so read `player.slot`.
3. **Per-tick state diff after `update()`.** `storyFrame` (game.js:3801) is browser-only and calls `update()` once per fixed 60 Hz step at 3818 (online co-op) and 3827 (solo and local). A hook right after it sees every tick: diff `player`/`players` (hp, shield, shieldWait, dash, dashWait, missileWait, bombWait, grounded, vy, crouch, inv, shot), `boss` (hp, phase, flash, shift, wreck), `phaseShift`, `transition`, `densityShots.length`, `phasePowerupsState.items` (pickups, plans, shieldUntil, absorbedAt), `impacts` (new entries), `mode`.
   - `refreshHud()` (1227, browser-only, called at the end of most sim ticks: 2646, 2606, 2420, 2551, codebreak.js:383) already does this in `trackRun()` (863-884), which diffs hp and absorbedAt every tick.
   - Two caveats for `refreshHud`:
     - It runs **before** `updatePhasePowerups()` in `update()` (2555-2560), so pickup changes show up a tick late.
     - It is skipped when a run ends mid-tick (for example `updateChase` returns at 2410).

   So prefer the storyFrame hook, and take terminal events from `setOverlay`.
4. **`setOverlay(next,…)` game.js:768 is the single choke point for screens and modes:** loading, title, coach, play, paused, lost, clear, won. It already ducks music (771) and notifies `ArcadeDialogue.onMode` (791) and `onKnockout` (792). **`announce()` game.js:653** marks banners and calls `ArcadeDialogue.onAnnounce`.
5. **feedback-link.js already diffs state at 4 Hz on both pages** (story watcher 103-122, trials 163-180; `pickupWatcher` 35-46 tells a pickup collect from an expiry). That is a precedent, but it runs at 4 Hz, which is too coarse for SFX.
6. **Trials: `world.events` per step.** `rework.js stepTrials` (226-231) calls `world.step(input)` and then, if the tick advanced, `ArcadeBossSheets.projectileHitsTrial(world)` (230). That function reads `w.events` (boss-sheets.js:876-885), which is the precedent.
   - `world.events` is replaced by a **new array** each playing tick (world.js:163).
   - It is **not** cleared during `transition` (161) or after `lost`/`clear` (162 returns early), so the same `phase`/`loss`/`clear` event stays visible for many steps. Dedupe on array identity.
   - Existing event types:
     - `hit` (378), `counter` (374, dash/shield/ordinary dodge), `pickupShield` (377), `phasePickup` (369)
     - `targetHit` (318), `targetDefeat` (319), `targetDeflect` (342)
     - `phase` (76), `loss` (77), `clear` (78)
     - stage-pushed `reflection`/`coverReturn` (stages/02-last-light/stage.js:25)
   - Everything else in the Trials tables below needs a state diff in the adapter: player fields, `w.shots` ids, `w.effects`, `w.pickups`, `w.weapons.slot`, `w.phasePowerups`, `w.densityBarrage`, `w.attempt`, `w.state`.

## 2. Main loop structure

| | Story (game.js) | Trials (rework.js) |
|---|---|---|
| rAF loop | `loop` 3792 -> `ArcadeCrash.runFrame(storyFrame)` | `loop` 224 -> `ArcadeCrash.runFrame(trialsFrame)` |
| Fixed step | `storyFrame` 3801: accumulator at 1000/60 ms; online co-op lockstep waits on `net.ready` (3814); `storyTransition.step` gates (3816/3825); `replayRecorder.push(inputFrame)` 3826; `update()` 3818/3827 | `trialsFrame` 232: accumulator at 1000/60; `input()` 93; retry key handled in the adapter; `stepTrials` 226 -> `world.step` 229 |
| Update | `update` 2555 -> `updateCoop` 2562 or `updateLegacyDensity` 2479 (barrage) or `updateLegacyStage` 2608 (-> `updateCodebreak` codebreak.js:330 / `updateChase` 2394 / `advanceStageShift` 2136 / `movePlayer`, `updateBoss`, `updateBullets`, `updateHazards`) then `updatePhasePowerups` 1293 | `World.step` world.js:158 (movePlayer 233, specials 182-185, autoFire 186, updateShots 321, updateHazards 381, updatePhasePowerups 361, collectPickups 402, `phase.update`, updateDensity 202, called 196) |
| Render | `render` 3482 = `renderLegacyScene` 3501 + `drawLegacyDensity` + `drawLegacyPhasePowerups` 1397 + `drawFeedback` 935 + `drawCoopWaiting`; once per rAF frame after the steps (3836) | `render` 155, once per frame (end of `trialsFrame` 232); HUD drawn on canvas |

## 3. Lifecycle triggers

| Lifecycle | Story | Trials |
|---|---|---|
| Boot / title | `loadInitialLevel` 4043 sets `mode='title'` (4053) and calls `ArcadeDialogue.onTitle`. **AudioContext is created only on the first Start click** (3763-3764) | `MACHINE TRIALS` canvas (render 155); AudioContext created on the first `tone()` |
| Level start | `ui.start` click 3757 -> `whenReady` 3979 -> `begin(index)` 808 -> `resetRun` 1022 -> `startBoss` 1100 (announce boss "name • tag" 1121) / `startChase` 2355 (2361) / `startCodebreak` codebreak.js:64 (72); `storyRunStart` 849 starts music | `start()` 42 -> `startNow()` 31 (`new Arcade.World`, `tone()`) |
| Phase 1 -> 2 | `hitBoss` 2318 -> `startStageShift` 2125 (phaseShift=1) -> `advanceStageShift` 2136 (blast cue 2140 muted; blackout) -> `enterPhaseTwo` 2151 (refill hearts 2159, announce phase name 2170). Codebreak: climb end `b.shift=1` codebreak.js:360-363 -> `startCodebreakArena` 272 (announce 286). Music: `trackRun` 882 calls `music.phase(2)` | `World.advancePhase` 76 (event `phase`, state `transition` 90 ticks) -> `enterPhase(1,true)` 161; adapter shows "NEW RULE…" 220 |
| Player hit | `hurt` 1414 (sound 135:47 at 1432) | `World.hit` 372 (event `hit`) |
| Player death | `hurt` 1436 -> `setOverlay('lost','Knockout')`; co-op `coopKnockout` 398 / `dropSeat` 391; chase fail 2413-2416; barrage fall 2437; Codebreak fall codebreak.js:358 | `World.lose` 77 (event `loss`; also fall at 278) -> adapter overlay "Try the next opening" in `trialsFrame` 232 |
| Retry | R key 3640 / Start on `lost` 3772 -> `retryCurrentPhase` 3608 -> `begin(levelIndex,false,checkpoint)`: phase 2 restarts at the checkpoint via `enterPhaseTwo`; "full run" button `restartFullRun` 3604 | `$('resume')` on lost 76 or retry key (`i.retry` in `trialsFrame` 232) -> `world.restart()` 51 (re-enters the death phase; `attempt++`) |
| Boss defeat | `defeatBoss` 2203 (sound 235:900, announce KNOCKOUT!) -> 108-tick `transition` -> `clearLevel` 2623/2581. Codebreak: `b.wreck=1` codebreak.js:372-376 (165:38) -> `clearLevel` at 335. Chase: finish -> `clearLevel` 2418 | `World.clear` 78 (event `clear`) -> overlay "Encounter cleared" + record (232) |
| Victory screen | `clearLevel` 1128 -> `setOverlay('clear')` 1146 or `('won')` campaign 1144; co-op `clearCoopLevel` 504-517; `ArcadeDialogue.onClear` 1151 | `overlay('Encounter cleared',…,'Play again')`; Next button 74 |
| Defeat screen | `setOverlay('lost',…)` 768 (failReport, Retry / "Retry phase 2" + restart-full) | `overlay('Try the next opening',…,'Retry')` |
| Pause | Esc 3680 / blur 3691 / pixel-bar touch button pixel-bar.js:17 -> `pause` 3580 -> `setOverlay('paused')` (music duck 771); resume via Start 3774 or 3584; feedback window `feedbackPause` 3591 | Esc -> `togglePause` 86; blur auto-pause 92; overlay 'Paused' |
| Main menu | `returnToTitle` 3619 (music.stop 3628, `setOverlay('title')`) via menus.js `leave` 303 | `mainMenu` 245 |

Screens / menus:
- Story overlay modes: `loading`, `title`, `coach` (first-run how-to, 3780), `play`, `paused`, `lost`, `clear`, `won`.
- Pixel bar (pixel-bar.js, both pages): views `home` / `select` / `pause` / `settings` (Audio, Controls, Display tabs) / `help`.
- menus.js panels: `controls-panel` (rebinding), `menu-confirm` ("Leave this run?"), `menu-toast`.
- Story dialogue: `story-card` (opening + Skip), `story-line`, `attract` slides.
- Co-op lobby (coop-net.js `openLobby` 349) and the hub feedback window (SDK).
- Trials curtain modes: `menu`, `paused`, `lost`, `clear`.

## 4. Event tables: Story (legacy.html)

Sim = inside an extracted function (editing it changes `ARCADE_SIM_VERSION`; observe with a wrapper or diff instead). Render = browser-only or presentation.

### Player movement and defence

| Event | file:line | Existing sound(args) | Hook point |
|---|---|---|---|
| player.jump | game.js:1570-1577 (`moveGround`) | `sound(195,400,.12)` 1576 (default vol .04) | Sim; observable via sound() key `195:400` |
| player.jump.air (double jump) | game.js:1572 (`!fromGround` -> airJump=false) | same 195:400 (not distinguished) | Sim; diff `airJump` true->false, or wrap moveGround |
| player.land | game.js:1607-1613 (`p.grounded=true`, puff 1613) | **none** | Sim; diff `grounded` false->true |
| player.footstep | game.js:1595-1596 (`walking`, `distance`); walk frame from `walk()` 628 | **none** | Sim fields; derive in render from `p.distance` per stride |
| player.crouch | game.js:1567 | **none** | Sim; diff `crouch` |
| player.dash (ground/air) | game.js:1578-1586 | `sound(470,155,.13)` 1585 | Sim; sound key `470:155` |
| player.dash (saucer/boat/jet) | game.js:1621-1627 (`moveSaucer`) | `sound(470,155,.13)` 1626 | Sim; same key |
| player.dash.ready | `dashWait` -> 0; HUD `ui.dash` 'ready' class 1245/1254 | **none** | Render (refreshHud) |
| player.dash.evade (shot passed through dash) | game.js:2286 / 2275 / 2386 (`contact && !p.dash`); codebreak.js:263 | **none** | Sim; wrap `enemyShotContact` (as boss-presentation-hooks.js:108) and check `player.dash` |
| player.shield.up | game.js:1502-1506 (`updateShield`) | `sound(480,850,.16,.042)` 1505 | Sim; key `480:850` |
| player.shield.end | `player.shield` hits 0 (decrement 1500) | **none** | Diff |
| player.shield.ready | `shieldWait` -> 0 (1501); HUD `shield-status` 1238-1239 | **none** | Diff / refreshHud |
| player.shield.block (pulse/sweep/shot absorbed by shield) | `hurt` 1415 early return while `player.shield`; pulse 1840-1845, sweep 1825-1838 | **none** (pulse/sweep cues are boss sounds) | Wrap `hurt` and check `player.shield>0` (boss-presentation-hooks.js:114-127 already marks 'guard') |
| player.hit | game.js:1414-1433 (`player.hp--`, shake 12) | `sound(135,47,.21,.11)` 1432 | Sim; key `135:47`, or diff hp |
| player.hit.god (god mode absorbs) | game.js:1428-1431 | none | Wrap `hurt`, check `godHits` |
| player.death / knockout | game.js:1436 (`setOverlay('lost','Knockout')`); also 2413-2416 chase, 2437 barrage fall, codebreak.js:358 | only the hit sound | Render: `setOverlay('lost')` |
| player.fall (out of arena) | game.js:2412 chase, 2436 barrage, codebreak.js:356 | none | Render: `setOverlay('lost')` label 'Chase failed'/'Barrage failed'/'Ascent failed' |
| coop.seat.down | game.js:1435 (`!player.hp && players`) | hit sound only | Diff `players[i].hp`->0 |
| coop.revive.progress | game.js:402-408 (`reviveProgress`) | none | Diff |
| coop.revive | game.js:410-413 `reviveSeat` | `sound(520,880,.12,.04)` 412 (no VOICES entry, falls back to a plain sweep) | Sim; key `520:880` |
| coop.seat.drop (disconnect) | game.js:391 `dropSeat` | none | Wrap / diff `connected` |

### Player weapons (story)

| Event | file:line | Existing sound(args) | Hook point |
|---|---|---|---|
| player.fire (auto spark / green laser; Codebreak tracking laser) | game.js:1524-1530 (every 9 ticks, `p.shot===1`) | `sound(500,250,.047,.019)` 1529, only when `time%18<9` (every other shot) | Sim; key `500:250` |
| player.missile.fire (ground; flight press; Codebreak) | game.js:1531-1536 | `sound(590,860,.075,.025)` 1535 (also on the flight/naval press) | Sim; key `590:860` |
| player.redlaser.fire (saucer red arm) / player.torpedo.fire (boat) | game.js:1537-1543 (deploy frame `RED_ARM_DEPLOY`=5 / `NAVAL_WEAPONS.light.launch`) | `sound(215,560,.16,.045)` 1542 | Sim; key `215:560`, branch by `isNaval()` |
| player.bomb.throw (ground) | game.js:1544-1551 | `sound(260,430,.10,.035)` 1549 | Sim; key `260:430` |
| player.bomb.throw (Codebreak) | game.js:1547 `fireCodeWeapon('bomb')` | **none** (gap) | Wrap `fireCodeWeapon` (codebreak.js:299) |
| player.heavy.fire (beach ball / water mine) | game.js:1552-1556 (`BALL_LAUNCH_FRAME` / naval heavy launch) | `sound(260,630,.12,.05)` 1555 | Sim; key `260:630` |
| player.bomb.explode | game.js:2213-2218 `boxBlast` | `sound(170,72,.15,.05)` 2217 (mislabelled as a boss voice in story-audio.js:78) | Sim; key `170:72` |
| player.projectile.bounce (ball/mine) | game.js:2249-2255 (puff, waterMine impact) | none | Wrap `puff` (boss-presentation-hooks.js:170 already spots the jet heavy bounce) |
| boss.hit (normal damage) | game.js:2318-2331 `hitBoss` (boss.flash=4, impacts.push) | **none** | Wrap `hitBoss` (as boss-presentation-hooks.js:39), or diff `boss.hp`/new `impacts` |
| boss.hit.weak (3x weak spot) | game.js:2310-2312 | `sound(750,970,.08,.035)` 2312 | Sim; key `750:970` (drawFeedback 938-945 also shows the "3" pop) |
| boss.hit.missile/laser/heavy (damage 2/4) | game.js:2310 damage table | none | Wrap `hitBoss(shot,damage)`, branch by `shot.shape` |
| boss.hit.blocked (Codebreak phase-1 immune) | codebreak.js:320-323 | none | Diff new `impacts` |
| weapon.switch | n/a: story has fixed weapons (auto / missile / bomb) | none | — |

### Pickups (story; phase-powerups.js is sim)

| Event | file:line | Existing | Hook point |
|---|---|---|---|
| pickup.heart.spawn / pickup.shield.spawn | phase-powerups.js:40-45 (event `spawn` returned) inside `updatePhasePowerups` game.js:1305 (events discarded except life collect 1307) | none | Sim; diff `phasePowerupsState.items.pickups` (new id) after `update()` |
| pickup.*.expire_warning (blinking, last 60 ticks) | phase-powerups.js:59 `visible` | none | Render (`expiresAt - tick <= 60`) |
| pickup.heart.expire / pickup.shield.expire | phase-powerups.js:49 (event `expire`) | none | Diff: pickup gone and `tick>=expiresAt` (logic as in feedback-link.js:35-46) |
| pickup.heart.collect | phase-powerups.js:50-53 + hp++ game.js:1307; co-op 1361-1367 | none | Diff: plan.done before expiry, or hp up |
| pickup.shield.collect / up | phase-powerups.js:52 (`shieldUntil=tick+600`); co-op per-seat `p.shieldUntil` 1366 | none | Diff `items.shieldUntil` / `p.shieldUntil` |
| pickup.shield.absorb (break on hit) | game.js:1423 (`ArcadePhasePowerups.absorb`, `inv=71`); co-op 1419-1421 | none | Diff `items.absorbedAt` (`trackRun` 872-876 already detects this) |
| pickup.shield.expire (10 s elapsed) | phase-powerups.js:20 (`shieldUntil<=tick`) | none | Diff |
| phase.refill (hearts restored on phase 2) | game.js:2175-2178 `refillHearts` | none | Diff hp at the phase change |

### HUD, cues and run state (story)

| Event | file:line | Existing | Hook point |
|---|---|---|---|
| hud.lowhealth (enter/leave hp==1) | game.js:1011-1017 vignette (`drawFeedback`) | none | Render |
| hud.hit.flash | game.js:1007-1010 (`inv>=69`) | none | Render |
| hud.cue.change (attack label / EXPOSED) | `setCue` 1221 (called from `refreshHud` 1227-1279) | none | Render (browser-only) |
| hud.cue.urgent ("SHIELD NOW", sweep, specials) | game.js:1224 (`classList.toggle('urgent')`), 1266-1267 shield-now timing | none | Render |
| hud.exposed (weak spot open) | game.js:1272 cue text | none | Render / diff |
| hud.barrage.warning (slow missile barrage starts) | sim start game.js:2510 (`densityShots=plan.shots`); render sweep 974-991 | none | Render: drawFeedback already detects the start (974) |
| hud.barrage.end | `densityShots.length` -> 0 (2546) | none | Diff |
| hud.banner (boss name / phase / KNOCKOUT) | `announce` 653 (1121, 2170, 2210, 2361, codebreak.js:72/286) | none (dialogue hook only) | Render (browser-only) |
| level.start | `begin` 808 / `storyRunStart` 849 | music start 853 | Render |
| phase.shift.start (stage blackout) | `startStageShift` 2125; blast tick 2140 | `sound(155+lvl*23,37+lvl*12,.52,.13)` muted on purpose by 638 | Sim; diff `phaseShift` 0->1 |
| phase.two.start | `enterPhaseTwo` 2151 / `startCodebreakArena` codebreak.js:272 | none (Codebreak shift 310:70 muted) | announce / wrap |
| boss.defeat (player-side victory sting) | `defeatBoss` 2203 | `sound(235,900,.4,.095)` 2209; Codebreak wreck `sound(165,38,.65,.12)` codebreak.js:376 | Sim keys `235:900`, `165:38` |
| level.clear / campaign.won | `clearLevel` 1128 -> setOverlay 1144/1146; co-op 504-517 | none (music ducks 771) | Render: setOverlay('clear'/'won') |
| record.new (solo best) | game.js:896-899 (`saved?.improved` from `ArcadeHub.recordBest` hub-link.js:399) | none | Render; wrap `ArcadeHub.recordBest` or check the description |
| record.new (co-op best) | game.js:511-512 | none | Render |
| rank.reveal (S/A/B/C) | game.js:895 / story-progress.js:156 `rankFor` | none | Render |
| unlock.sproto | game.js:1148 / 518 (`opened.length`); `ArcadeDialogue.onClear({opened})` 1151 | none | Render |
| tickets.paid | `clearTicketLine` 907 via `refreshClearTicketLine` 912 (hub answer) | none | Render |
| retry.phase | `retryCurrentPhase` 3608 (R 3640, Start 3772); full restart 3604 | none | Render |
| ui.pause / ui.resume | `pause` 3580; Start 3774; blur 3691 | music duck only (771) | Render |
| god.toggle (debug) | game.js:3645-3651 | none | Render (optional) |

## 5. Event tables: Trials (index.html / world.js)

All sim rows are in `runtime/core/world.js` (not bundled, but seed-reproducible). Hook point: `stepTrials` rework.js:226-231. Read `world.events` there, deduped on array identity, plus state diffs.

| Event | file:line | Existing sound | world.events? / hook |
|---|---|---|---|
| player.jump | world.js:244-247 | none | diff `vy=-13`/`grounded`; double jump when `airJump` flips |
| player.land | world.js:268-270 | none | diff `grounded` |
| player.dash | world.js:248-251 | none | diff `dash` 0->11 |
| player.shield.up | world.js:238 | none | diff `shield` 0->45 |
| player.counter (dash/shield dodge of a mandatory front) | world.js:374 | none | event `counter` (rule dash/shield/ordinary) |
| player.hit | world.js:378 | none | event `hit` |
| pickup.shield.absorb | world.js:377 | none | event `pickupShield` |
| player.death | world.js:77 (also fall 278) | none | event `loss`; `state==='lost'` |
| player.fire (auto, every 12 ticks) | world.js:186, 285-293 | none | new shot id `auto-<tick>` |
| player.beam.fire / player.ball.fire (C / V) | world.js:182-183, 294-301 | none | `beamWait`=90 / `bombWait`=120 reset; shot `beam-`/`ball-` |
| player.torpedo/watermine.fire (naval) | world.js:302-315 (launch frame) | none | new `torpedo-`/`water-mine-` shots |
| shot.impact on target | world.js:343-349 (effects `projectileImpact`/`navalSplash`) | none | event `targetHit` (+ new effect) |
| shot.deflect (autofire deflected) | world.js:342 | none | event `targetDeflect` |
| mine.blast | world.js:356-360 (effect `blast`) | none | new effect `blast` |
| target.defeat | world.js:319 | none | event `targetDefeat` |
| weapon.pickup.spawn (prism-rail / ricochet-mine / echo-decoy) | world.js:156 `drop` -> weapons.js:59 `opportunity` | none | diff `w.pickups` |
| weapon.pickup.collect / weapon.switch (E = replace) | world.js:402 -> weapons.js:72-80 `collect(pickup,replace)` | none | diff `w.weapons.slot` (weapon/charges) |
| weapon.prism-rail.fire | weapons.js:84-86 -> world.js:397 | none | new shot `prism-`; charges-- |
| weapon.prism-rail.hit | world.js:343 (`s.type==='prism'`, piercing) | none | event `targetHit` with `source` `prism-…` |
| weapon.ricochet-mine.fire | weapons.js:87-90 -> world.js:398 | none | new shot `mine-` |
| weapon.ricochet-mine.bounce / blast | world.js:324-327 (bounce) / 356 blast | none | diff `bounces` / new `blast` effect |
| weapon.echo-decoy.deploy | weapons.js:91-93 -> world.js:399 (effect `decoy`) | none | new effect `decoy` |
| weapon.echo-decoy.lure (volley redirected) | weapons.js:101-112 `redirect` (called via `world.redirectVolley` 157 from stages) | none | diff `weapons.decoy` -> null before `until` |
| weapon.activate.refused (no slot / blocked) | weapons.js:82-95 returns false | none | compare input.power with charges |
| weapon.empty | weapons.js:96-97 (slot null) | none | diff |
| pickup.heart/shield.spawn / expire | phase-powerups.js:40-49 via world.js:366 (events discarded except collect) | none | diff `w.phasePowerups.pickups` |
| pickup.heart/shield.collect | world.js:367-370 | none | event `phasePickup` (kind life/shield) |
| hud.cue.change | world.js:81 `cue` (also hazard cue 101); rework.js:213 | `tone(580)` rework.js:213 | render (`w.cueText`) |
| hud.barrage.start/end | world.js:223-226 / 178 (`densityBarrage`) | none | diff `w.densityBarrage` |
| phase.change | world.js:76 / 161 | none | event `phase`; `state` transition |
| level.clear | world.js:78 | none | event `clear`; overlay in 232 |
| record.new | rework.js:232 (`beat` -> " NEW BEST.") | none | render (adapter) |
| retry.phase | rework.js:232 (`i.retry`) / 76 (`resume` on lost) -> world.js:51 | none | adapter |
| run.start | rework.js:31 `startNow` | `tone()` 420 Hz | adapter |
| ui.pause / resume | rework.js:86 `togglePause`; blur 92 | none | adapter |

## 6. UI / menu events (both pages, all presentation)

| Event | file:line | Existing | Notes |
|---|---|---|---|
| ui.menu.move (focus change) | gamepad.js:358 `moveFocus` (pad / arrows / WASD); menu key layer 386-405; mouse hover is native | none | A document `focusin` listener on buttons, selects and inputs catches every device |
| ui.menu.confirm | gamepad.js:370-380 (`pressPrimary`, `confirm` -> `.click()`); native clicks | none | A document-level `click` on `button` catches all |
| ui.menu.back | gamepad.js:463 (`page.back`); pixel-bar.js:151 `back`; menus.js:329 Esc in panel | none | |
| ui.menu.adjust (select / number step) | gamepad.js:347 `adjust` | none | |
| ui.stage.cycle (prev/next level) | pixel-bar.js:160 `pick`, 172-173 | none | |
| ui.sproto.select | game.js:113-119 portrait click (locked: 114 returns) | none | add ui.denied for a locked pick |
| ui.tab | pixel-bar.js:175 | none | |
| ui.volume.change / ui.mute | pixel-bar.js:176-177; game.js:3697-3699 (pause audio controls); story-audio.js:179-180 | none | preview blip at the new volume |
| ui.panel.open/close (controls, confirm) | menus.js:104 `openPanel` / 112 `closePanel` | none | |
| ui.remap.listen / bound / refused / cancel | controls.js:430 `beginCapture`, 309 `finishCapture`, 330 refusal; rework.js:79-81 quick dash | none | |
| ui.fullscreen | menus.js:293 | none | |
| ui.toast | menus.js:273 | none | |
| ui.coach (first-run how-to) | game.js:3780 | none | |
| ui.title.attract slide | story-dialogue.js:519-537 (every 3.5 s) | none | optional soft tick |
| story.dialogue.line (bark / intro / phase line) | story-dialogue.js:394 `showLine` (from onAnnounce 435, onQuiet 458) | none | No typewriter exists: lines appear whole and hide after 4.2 s |
| story.dialogue.open / skip | story-dialogue.js:408 `showOpening`; Skip 419; any key dismisses 556-561 | none | |
| story.knockout.extra / clear text | story-dialogue.js:476 `onClear`, 496 `onKnockout` | none | |
| coop.lobby.partner_joined / ready / go | coop-net.js:231 LOBBY, 250 READY, 254-256 GO (`api.run.go()` -> `begin`) | none | |
| coop.partner.disconnect / stall / lost / cancel / outcome | coop-net.js:262 PEER, 214-226 stall, 207 lost, 266 CANCEL, 265 OUTCOME | none | Local presentation only; lockstep never waits on audio |
| feedback.open/close | feedback-link.js (SDK window) | none | Keep silent or soft |

## 7. Gaps and risks

- Trials has almost no sound: one start beep and a cue beep. It needs the full player, weapon and UI set.
- Silent today:
  - story: landing, footsteps, normal boss hits, shield blocks, every pickup event, low health, death sting, clear/win/record/unlock stingers, menus, pause, Codebreak bomb throw
  - Trials: every rework weapon (prism-rail, ricochet-mine, echo-decoy)
- Do not add `sound()` calls inside extracted story functions: that changes `ARCADE_SIM_VERSION` and the hub would need a new bundle. Use a wrapper file in the style of boss-presentation-hooks.js, a post-`update()` diff in `storyFrame`, or `setOverlay`/`announce`/`sound()` (all browser-only).
- There are two AudioContexts: game.js `audio` (3764) and rework.js `audio` (19). Story only creates its context on the Start click, so title-menu sounds need a gesture-unlocked context.
- Online co-op runs the sim on both peers. Audio must stay local and must never gate `net.ready`/`update`.

---

## QA-3 · Sproto Arcade: levels, arenas, story and the music plan

Repo: `/Users/kenhiraoka/games/Sproto-Arcade/.claude/worktrees/audio-immersive-sound-8c7e47` (read-only audit, 2026-12-14).
Two front ends share one `story-audio.js`:
- **Story mode** (`legacy.html` + `game.js`, title "The Long Way Home"): has the synth SFX and the 4-track synth music.
- **Machine Trials** (`index.html` + `rework.js` + `stages/*/stage.js`): **no music at all**. Its only sound is a 580 Hz 0.12 s sine blip each time the cue text changes (`rework.js:19` `tone()`, called at `rework.js:213`). It reads `ArcadeAudio.muted/volume` but creates its own AudioContext and goes straight to `audio.destination` (bypasses the bus/limiter).

## 0. Campaign order and ids

`levels.js`: `LEVELS[]` index = save index; `id` = stable identity. `campaignLevelIndices()` (levels.js) with `REDKEV_READY=true`, `SPROTEL_READY=true` gives index order **0, 12, 1, 13, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11**. Redkev (`mechanics:1`) and Sprotel (`mechanics:2`) borrow Marina's / Last Light's mechanics via `mechanicsIndex()`.

| # | idx | id | stage folder | Title (levels.js) | Boss (game.js `acts`, ~l.130) · tag | Type | Par (story-par.js, s) |
|---|---|---|---|---|---|---|---|
| 1 | 0 | 1 | 01-marina | Tidebreak Marina | Fat Head Dave · The Breakwater | naval (player speedboat) | 127 |
| 2 | 12 | 13 | 13-redkev | Red Kev's Gallery | Redkev · The Red Breakwater | ground (Marina mechanics) | 143 |
| 3 | 1 | 2 | 02-last-light | Last Light Bar | Morelight · The Prism Keeper | ground | 139 |
| 4 | 13 | 14 | 14-sprotel-bitcoin | Sprotel Bitcoin | Sprotel Bitcoin · Last Call | ground (Last Light bg) | 100 |
| 5 | 2 | 3 | 03-mudline | Mudline Trenches | Crapto · The Sludge King | flight (player UFO) | 169 |
| 6 | 3 | 4 | 04-ranch | Sproto Ranch | Halloween 2008 · The Lantern King | ground | 161 |
| 7 | 4 | 5 | 05-neon | Neon Tomorrow | Collector · The Vault Warden | ground | 153 |
| 8 | 5 | 6 | 06-circuit | Circuit Gate | Bongraker · The Rift Keeper | ground | 159 |
| 9 | 6 | 7 | 07-moonkeep | Moonkeep Castle | Big Swole · The Walking Wall | flight (player jet) | 188 |
| 10 | 7 | 8 | 08-crown | Crown Relay Chamber | Alpha 777 · The Jackpot | ground | 172 |
| 11 | 8 | 9 | 09-hatchery | The Hatchery | High Sproto ("The Smoke Signal" in dialogue) · The Smoke Signal | ground | 172 |
| 12 | 9 | 10 | 10-verse | Verse Gate | Bot Sales · The Final Pitch | ground (Trials P1 is flight) | 192 |
| 13 | 10 | 11 | 11-rooftop | Rooftop Breakaway | Goldie (chase, single phase) | chase | 161 |
| 14 | 11 | 12 | 12-codebreak | Codebreak Ascent | Bitcoin Sheriff (climb, then siege) | climb + siege | 185 |

Par = golden bot clear x1.25, so a real clear is ~2–3.5 min per level: music loops need to sit comfortably at 60–120 s with variation, or have P1/P2 sections.

Phase-2 arena names: `PHASE_TWO_NAMES` (arena-effects.js:3) indexed by `mechanicsIndex`: Engine Vault, Prism Vault, Floodgate Hangar, Threshing Barn, Night Transit, Control Bunker, Smoky Forge, Broken Crown Sanctuary, Catalog Lab, Beyond the Dimensional Sea. Overrides in `enterPhaseTwo()` (game.js ~l.2170): naval Marina announces **"Storm Waters"**, Redkev **"Crimson Rotunda"**. Sprotel inherits "Prism Vault".

Phase-2 arena hazards (`PHASE_TWO_HAZARDS`, arena-effects.js:528): Marina = yacht cannon/laser; Last Light = vault crystals and chandeliers; Mudline = floodgate pressure jets; Ranch = threshing wheels + lantern fire; Neon = transit signal volley; Circuit = bunker ceiling turrets; Moonkeep = forge slag spill; Crown = astrolabe star volley; Hatchery = bio-pod volley; Verse = dimensional rift crossfire. All of them currently play one unlisted synth sweep `sound(380+levelIndex*35,140,...)` (game.js:1952), i.e. the only per-level-flavoured SFX is a pitch offset.

Animated arena motion (arena-effects.js `drawPhaseTwoAtmosphere`, l.468) = natural emitter list for ambience one-shots/loops: Marina engine room turbines + water tanks; Prism Vault wall crystals + chandeliers; Floodgate side waterfalls + water + lamps; Threshing Barn rotating water wheel + lantern flames; Night Transit train crossing every 316 ticks + flickering cyan/pink signals; Control Bunker flickering amber/cyan lamps; Smoky Forge lava streams, candles, chimneys; Crown ring cores + candles; Hatchery tanks + pods; Verse portals + rotating gem. Phase change uses a silent cross-fade (`phase-background-fade.js`, `ArcadePhaseBackground.draw`).

---

## 1. Per-encounter sheets

Each sheet: setting, boss + vehicle, mechanics, arena effects, the game's own words, then the sonic brief (ambience bed + music theme, P1 and P2). Vehicle names come from `stages/*/timing.md`, `docs/BOSS-SHEETS.md`, generation prompts and `docs/SPROTEL-BITCOIN-PHASE-*.md`.

### 1 · Tidebreak Marina (idx 0, id 1)
| Field | Detail |
|---|---|
| Setting P1 | Open sea, 5 scrolling ocean panoramas (`speedboat.js`: sunrise, shoals, islands, fog, wrecks). Calm blue water, pink sunrise, sunset wrecks. |
| Setting P2 | "Storm Waters" (`art/ocean/storm.webp`, moonlit dark sea). (Ground fallback arena: Engine Vault / `marina-remake/engine-room.jpg`, brass turbines, blue tanks, red lamps.) |
| Boss / vehicle | Fat Head Dave. P1 Breakwater Tug (bow piston, wheelhouse); P2 Dry Dock Press; story P2 fires the "yacht cannon" vault beam. Dialogue: "Big head, bigger boat." |
| Mechanics | Player drives an open-cockpit speedboat: C = 3 torpedoes, V = bouncing water mine. Bow-piston wake (jump/steer), pressure-lock dash front, steam vent weak point. |
| Game's words | breakwater, dock, wake, pressure vent, steam vent, release valve, "Stay off my dock", "This sea used to move", Engine Vault. |
| Ambience P1 | **Open water at dawn**: speedboat outboard drone, hull slap and spray, gulls, distant foghorn and bell buoy; fog panel thins to muffled foghorn. |
| Ambience P2 | **Night squall at sea**: wind gusts, rain on water, rolling swell, creaking hull, thunder far off. |
| Music P1 | Bright nautical action: driving surf-rock / chiptune hybrid, dorian, ~108–112 bpm, tug-horn bass hits. |
| Music P2 | Storm version: same motif in minor, taiko/low brass, faster hats, rising wind pads. |

### 2 · Red Kev's Gallery (idx 12, id 13) — Redkev
| Field | Detail |
|---|---|
| Setting P1 | Art museum, five scrolling bays (`redkev-gallery.js`): painting salon, fossil hall, sculpture court, antiquities, mineral cabinet. Red damask walls, gilt frames, polished floor. |
| Setting P2 | "Crimson Rotunda": fixed claret rotunda with a giant grinning red portrait; an **ink-flood** sweep (`RedkevGallery.drawInkFlood`, game.js:3106) on transition. |
| Boss / vehicle | Redkev in a red spaceship / "cruiser", red projectiles (paint shots, ink charge). Specials named "Roller Press" (P1) and "Brushstroke Barrage" (P2) (`specialName`). |
| Mechanics | Marina's ground rules (valve gate, vent, pressure dash front), own move order, signatures `forgePress` and `portalRing`, cadence 1.01. |
| Game's words | "Same water. Different watch.", "I'm not his encore", "Look at the color before you name me", "SECOND CREDIT", "Their room. My fight." |
| Ambience P1 | **Hushed gallery**: large-room reverb, footsteps on marble, HVAC hum, faint docent murmur, a clock ticking, creak of a display case. |
| Ambience P2 | **Rotunda**: deep dome reverb, low organ-like drone, dripping/sloshing ink, slow heartbeat-like thrum. |
| Music P1 | Mischievous heist/noir: pizzicato + muted brass + harpsichord over a mid-tempo groove; a red-tinted twist on Marina's theme (rival). |
| Music P2 | Same motif dramatic: pipe organ + distorted bass, 3/4 waltz-to-rock swagger, ink-splash percussion. |

### 3 · Last Light Bar (idx 1, id 2) — Morelight
| Field | Detail |
|---|---|
| Setting P1 | "HPOS101" tropical night bar: palms, string lights outside, then dark wooden bar interior with a glowing jukebox (`art/hpos10i-remake/doorway-*.webp`). |
| Setting P2 | "Prism Vault": purple/gold casino vault, giant round vault door, crystal chandeliers, purple crystal walls (`art/phase-two/prism-vault.webp`). |
| Boss / vehicle | Morelight (blue Sproto, yellow eyes, red bowtie). P1 Prism Projector booth (iris shot), P2 Mirror Gantry (House of Mirrors). |
| Mechanics | Lane-locked projector beam you reflect back with cover; P2 mirror reflection; vault crystals + chandelier shards fall. |
| Game's words | ALL-CAPS host voice: "WELCOME TO THE LAST LIGHT. DRINKS ARE ON NOBODY.", "SIT. STAY. TIP THE MACHINE.", "NICE NAME FOR A LIGHT SHOW", host, venue, light show. |
| Ambience P1 | **Beach bar after hours**: surf beyond the palms, crickets, clinking glasses, ice, jukebox crackle bleeding through the wall, ceiling fan. |
| Ambience P2 | **Vault of light**: crystalline chimes, chandelier tinkle, electric hum of projector, distant casino murmur. |
| Music P1 | Lounge / nu-disco: Rhodes, slap bass, four-on-floor at ~112–118 bpm; showman swagger. |
| Music P2 | Light-show remix: arpeggiated synth, glassy bells, filter-swept build, laser zaps on the off-beats. |

### 4 · Sprotel Bitcoin (idx 13, id 14)
| Field | Detail |
|---|---|
| Setting | Reuses Last Light Bar's backgrounds both phases (doorway bar loop P1, Prism Vault P2). No transformation clip (`boss-transitions.js` layouts stop at 13). |
| Boss / vehicle | Sprotel Bitcoin, "Last Call". P1 bartender walker mecha (walk, beer toss, cocktail launch, blue marlin, chest vinyl-disk laser). P2 four-armed bartender mecha, blue Santa pilot, beer stick, cocktail cannon, snack dispensers, oversized speaker launchers. |
| Mechanics | Beer arcs, drinks round, marlin low/high, disk laser lock (90-frame warning); P2 beer-stick melee, cocktail cannon, snack volley (pretzels, nachos, popcorn), sound-wave special with three speaker missiles. `densityBarrage:false`. |
| Game's words | cues "BEER STICK", "DRINKS ROUND", "SNACK VOLLEY · PRETZELS, NACHOS AND POPCORN", "SOUND WAVE SPECIAL · THREE SPEAKERS TOGETHER", "Last Call". No story-dialogue entry (index 13 absent from `ENCOUNTERS`). |
| Ambience | Same bar bed as Last Light but **closing time**: chairs scraping, bottle clinks, glass washer, last-call bell. P2 adds speaker feedback hum. |
| Music P1 | Rowdy pub-disco / bar-band: honky-tonk piano + funk bass, ~120 bpm, "last orders" bell motif. |
| Music P2 | Club/EDM drop: heavy sub, sidechain pump, vinyl scratches (disk laser), speaker-stack wobble bass. |

### 5 · Mudline Trenches (idx 2, id 3) — Crapto
| Field | Detail |
|---|---|
| Setting P1 | Night trenches/drainage canals in rain: drainage tunnel, scrapyard under the city, excavation pit (`art/mudline-remake/`). |
| Setting P2 | "Floodgate Hangar": giant floodgate with three waterfalls, lamps, wet stone floor. |
| Boss / vehicle | Crapto "The Sludge King". P1 Sludge Dredger (glass belly, intake), P2 Floodgate Pump (hanging chains); in story P2 is a flying mecha (`hasMecha`, missile rack "airMechaMissiles"). |
| Mechanics | Flight level: player flies a UFO (green laser) in all directions; sludge belch, backflush dash front ("SHIFT THROUGH"), pressure jets from the floor. |
| Game's words | "Welcome to the bottom.", "Mind the sludge. It's mine.", sludge belch, backflush, glass pump vent, intake. |
| Ambience P1 | **Sewer trench in rain**: steady rain, drips in pipes, sludge gurgle and bubbles, distant machinery, echoing culvert. |
| Ambience P2 | **Floodgate**: roaring waterfalls (constant wide wash), pump thrum, chains clanking, hydraulic hiss. |
| Music P1 | Grimy swamp-industrial: detuned bass, metal-pipe percussion, mixolydian groove ~120 bpm, UFO-ish theremin lead. |
| Music P2 | Heavier pump-driven version: pounding 4/4 machine kick, chain-rattle loops, distorted brass. |

### 6 · Sproto Ranch (idx 3, id 4) — Halloween 2008
| Field | Detail |
|---|---|
| Setting P1 | Golden-hour farm: farmhouse yard, paddock, fields, orchard/windmill catalogue art (`art/ranch-remake/`). |
| Setting P2 | "Threshing Barn": night barn interior, rotating water wheel, hay bales, three hanging lanterns that drip fire. |
| Boss / vehicle | Halloween 2008 "The Lantern King". P1 orange salvage crane (transferred from Neon) with lantern cab ("Lantern Harvester"); P2 Harvest Express pumpkin train. |
| Mechanics | Jump rolling cutters ("Lantern swings; cutter rattles"); P2 dash across a train coupling ("Uncouple"); threshing gears + lantern fire rain. |
| Game's words | "Harvest moon's up. Bad night to be lost.", "I light every room on this ranch.", "Stay in the light. That's how they keep you.", harvest, lantern. |
| Ambience P1 | **Dusk farmland**: wind in wheat, crickets, distant cow/rooster, windmill creak, crane engine idle. |
| Ambience P2 | **Haunted barn at night**: water-wheel splash and creak, crackling lantern flames, owl, wind through boards, train chuff and rail clatter. |
| Music P1 | Spooky country / Halloween bluegrass: banjo + fiddle with minor-key twist, ~110 bpm. |
| Music P2 | Runaway harvest train: train-rhythm snare shuffle, organ, faster banjo, whistle stabs. |

### 7 · Neon Tomorrow (idx 4, id 5) — Collector
| Field | Detail |
|---|---|
| Setting P1 | Cyberpunk city scroll: neon backstreet, midnight market alley, skyrail, skybridge, antenna rooftop at dawn, satellite observatory (`LEVEL_EXTENSIONS[4]`). |
| Setting P2 | "Night Transit": magenta neon tunnel/station; animated train crosses every 316 ticks; cyan/pink signal lights. |
| Boss / vehicle | Collector "The Vault Warden". P1 new teal/cyan hover-rig (magnetic claw, winch); P2 billboard walker (crane anchored to tower, moving billboards). |
| Mechanics | Auto-scrolling street with magnetic-claw lane locks ("Claw locks"), salvage route; P2 billboard footing shuffle, transit signal volley. |
| Game's words | "Warden on duty.", "Everything that shines ends up in my claw.", "Key's not on me. Never was.", salvage, magnet snatch. |
| Ambience P1 | **Neon street**: rain on asphalt, buzzing neon tubes, hover traffic whooshes, crowd/market chatter, distant sirens. |
| Ambience P2 | **Transit tunnel**: rail hum, periodic train rush (sync to 316-tick crossing), PA chime, electrical crackle. |
| Music P1 | Synthwave/darksynth, minor, ~118 bpm, arpeggiated bass, gated snares. |
| Music P2 | Harder cyberpunk: industrial kick, glitch fills, magnet-whine risers. |

### 8 · Circuit Gate (idx 5, id 6) — Bongraker
| Field | Detail |
|---|---|
| Setting P1 | High-tech transit/security: security hall, checkpoint lockdown, ion plaza, maglev concourse, daylight maglev terminal, data vault, storm arcade. |
| Setting P2 | "Control Bunker": underground teal/amber control room, flickering amber and cyan lamps. |
| Boss / vehicle | Bongraker "The Rift Keeper". P1 Relay Walker (purple-green walker, cables, relays, business-suit pilot); P2 Gate Spider (four-legged spider). |
| Mechanics | Break two relays then core; cable-charge low discharge; P2 dash the firewall ("DASH THE FIREWALL. NODE TRANSFER FOLLOWS"); ceiling turrets. |
| Game's words | "Two faces, both telling you to turn around.", "Gate's closed.", rifts, "Official doors reset.", relay, firewall, node transfer. |
| Ambience P1 | **Maglev concourse**: PA announcements (wordless chimes), maglev hum pass-bys, security scanner beeps, crowd hush. |
| Ambience P2 | **Bunker**: server fans, relay clicks, fluorescent flicker buzz, alarm klaxon far off, cable electricity crackle. |
| Music P1 | Clean electro / techno, ~120–124 bpm, pulsing 16th bass, data-blip leads. |
| Music P2 | Lockdown techno: alarm-like synth, distorted kicks, firewall "whoosh" risers. |

### 9 · Moonkeep Castle (idx 6, id 7) — Big Swole
| Field | Detail |
|---|---|
| Setting P1 | Moonlit castle: battlements, snow-swept battlements, frost bastion, great hall, stained-glass hall, armory (blue night palette). |
| Setting P2 | "Smoky Forge": lava streams, candles, chimneys, moon in a gothic window. |
| Boss / vehicle | Big Swole "The Walking Wall": two flapping mechanical dragons patrolling vertically (Iron Fang flight P1, Rampart/sky-current P2) with cockpits. |
| Mechanics | Player flies a jet (`moonkeep-jet.js`) in both phases; dragon breath, wing guns, body cannon; P2 full-height "SKY CURRENT" dash; dense missile walls 12% faster. |
| Game's words | "Nobody gets past the wall.", "I AM the wall.", "Hit me. I'll wait.", Iron Fang, jaw locks, rampart, sky current. |
| Ambience P1 | **Castle walls at night**: howling wind, snow hiss, banners flapping, distant bell, dragon wing beats (two sources panned with patrol). |
| Ambience P2 | **Forge**: lava bubbling/glooping, bellows, anvil far off, fire roar, chimney draft. |
| Music P1 | Epic fantasy flight: orchestral strings + choir pads with rock drums, ~124 bpm, heroic but cold. |
| Music P2 | Molten metal: heavy guitars/low brass, anvil percussion, war drums. |

### 10 · Crown Relay Chamber (idx 7, id 8) — Alpha 777
| Field | Detail |
|---|---|
| Setting P1 | Royal power halls: royal library, lunar chapel, throne power gallery, power-conduit gallery, chain forge, furnace relay vault (purple/gold). |
| Setting P2 | "Broken Crown Sanctuary": stained-glass throne room, astrolabes, star cores, candles. |
| Boss / vehicle | Alpha 777 "The Jackpot". P1 Jackpot Knight (three slot reels in cockpit); P2 Crown Joust Rig (rail sled, lance). |
| Mechanics | Reels stop at 30/55/80 ticks; full-height shield pulse ("Jackpot Pulse"), P2 alternating dash lance / shield pulse ("Royal Joust"); astrolabe star volley. |
| Game's words | "Feeling lucky?", "House always wins.", "Pull the lever, find out.", reel, arrow reel, jackpot, house. |
| Ambience P1 | **Throne relay**: electrical conduit hum, chain clinks, distant furnace, slot-machine reel ticks and bells in the walls. |
| Ambience P2 | **Sanctuary**: cathedral reverb, astrolabe gear ticking, candle flicker, faint choir pad, glass resonance. |
| Music P1 | Casino-regal: brass fanfares over swing/big-band shuffle, ~112 bpm; reel-stop "ding" accents on beat. |
| Music P2 | Joust: baroque harpsichord + orchestral hits, galloping rhythm. |

### 11 · The Hatchery (idx 8, id 9) — High Sproto / The Smoke Signal
| Field | Detail |
|---|---|
| Setting P1 | Bio-hatchery: amber nursery, spore grove, molting hall, pearl chamber, root reservoir, glowing pods. |
| Setting P2 | "Catalog Lab": acid-green specimen tanks, bubbling liquid, pods. |
| Boss / vehicle | The player's own double ("The Smoke Signal"). P1 pressure cab with crane claw placing shell pods; P2 tracked crawler on a conveyor of shell pods. |
| Mechanics | Standable pods that crack/hatch on timers; P2 conveyor shells deflect autofire, need a special; bio-pod bubble volley. |
| Game's words | "You're late.", "Which one of us woke up first?", "Get out of my eggs.", "They file us. That's not the same as starting us.", hatch, brood, spores. |
| Ambience P1 | **Organic nursery**: wet squelches, egg-shell creaks, heartbeat-like low pulse, insect clicks, spore puffs. |
| Ambience P2 | **Lab**: tank bubbling, fluid pumps, conveyor rattle, sterile hum, monitor beeps. |
| Music P1 | Uneasy bio-ambient groove: phrygian, plucked/bubbly synths, irregular percussion; uncanny mirror motif (player's own theme twisted). |
| Music P2 | Clinical industrial: conveyor-belt rhythm, sterile bell arps, building dread. |

### 12 · Verse Gate (idx 9, id 10) — Bot Sales
| Field | Detail |
|---|---|
| Setting P1 | Space route: aurora gate, starbridge, observatory, red-sun asteroid causeway, gravity archive, cosmic crystal cavern. |
| Setting P2 | "Beyond the Dimensional Sea": cosmic crystal arena, portals either side, rotating central gem. |
| Boss / vehicle | Bot Sales "The Final Pitch". Sales Carrier with drones ("Live Demo"), then a fixed orbital showroom ("Limited-Time Offer"). |
| Mechanics | Rift fronts you dash through, debris lanes, unfolding demo drones, returning rifts, gem beam. |
| Game's words | "Have I got a deal for you.", "Limited time only. You.", "Sign here, here, and here.", demo, showroom, offer, rift. |
| Ambience P1 | **Deep space route**: low cosmic drone, debris pings, aurora shimmer, distant radio static. |
| Ambience P2 | **Dimensional showroom**: crystalline resonance, portal hum both sides, faint muzak-from-nowhere under a vast reverb. |
| Music P1 | Cosmic synth with infomercial cheer: bright major-key synth-pop sales jingle over space pads. |
| Music P2 | Corrupted jingle: same hook detuned, epic synth orchestra, final-boss weight (last boss fight before chase + climb). |

### 13 · Rooftop Breakaway (idx 10, id 11) — Goldie
| Field | Detail |
|---|---|
| Setting | Night city rooftops, 15 scrolling panels (`art/rooftop-chase/`), purple sky, skyline lights. Single phase. |
| Boss / vehicle | Goldie: Pursuit Jetpack (wings unfold in Trials P2). |
| Mechanics | Chase: jump gaps, mandatory dash gap ("⋙ Shift • dash only"), Goldie fires from behind, falling ends the run ("STAY ON THE ROOF"). Ignores held-left for the first 0.5 s. |
| Game's words | "Catch me if you can.", "Keep up, keep up!", "Up's the only way.", "Don't plant. The roof isn't the exit.", pursuit, extraction. |
| Ambience | **Rooftop wind**: strong wind, city traffic far below, sirens, helicopter pass, jetpack whine behind the player, gravel/tin-roof footsteps. |
| Music | Breakbeat/drum-and-bass chase, ~170 bpm (or 140 half-time), urgent arps. Currently plays the "flight" track in phase-2 form from the start. |

### 14 · Codebreak Ascent (idx 11, id 12) — Bitcoin Sheriff
| Field | Detail |
|---|---|
| Setting | Climb: narrow green "code shaft" (`art/codebreak/shaft.webp`), 18 ledges in 3 sectors. Summit: green circuitry cathedral arena (`art/codebreak/arena.webp`). |
| Boss / vehicle | Bitcoin Sheriff rig (hat, arm, cabin, gold trim) tracking the climb; summit "BITCOIN SHERIFF · SIEGE MODE". |
| Mechanics | Warrant-drop reticles, air-dash footholds, scanner dash ("» » DASH THROUGH SCANNER"); falling = "You fell into the code shaft."; final fight hands over The Remote and ends the campaign ("CHANNEL CHANGED."). |
| Game's words | "End of the line, stranger.", "I've got a warrant with your name on it. Spelled wrong.", "Nobody leaves this cabinet.", "Last lock. That's me.", warrant, void, Remote. |
| Ambience climb | **Data shaft**: deep vertical wind/reverb, data-stream hiss, relay clicks, distant hard-drive chatter, scanner sweeps. |
| Ambience siege | **Code cathedral**: low digital choir drone, electrical arcs, spur jingle on Sheriff moves. |
| Music climb | Ascending cyber-western: whistled/twanged lead over glitch drums, key rises per sector. |
| Music siege | Showdown: spaghetti-western trumpet over full digital orchestra, finale weight; then an ending sting for the Remote + "CHANNEL CHANGED". Currently plays "neon" in phase-2 form for both climb and siege (no intensity change at siege). |

---

## 2. Story mode presentation (story-dialogue.js, story-progress.js, story-par.js)

There are **no illustrated cutscenes and no typewriter effect**. Story is text on existing surfaces (also confirmed by `docs/cutscene-art/EXISTING_CUTSCENES.md`; `art/cutscenes/` is empty).

| Surface | Code | Trigger / length | Music cue that would fit |
|---|---|---|---|
| Title card + attract slides | `setOverlay('title',…)` game.js:3632; `onTitle()` story-dialogue.js (slides every 3.5 s: "FIND THE VAULT", "CABS ONLINE: 12", "OPERATORS ON DUTY", "DO NOT TILT THE MACHINE" + Voice lines "INSERT COIN.", "ONE MORE GAME.", "YOU SHOULDN'T BE AWAKE.") | Until Start | **menu** theme (none exists; nothing plays before the first click) |
| Opening card (first run only) | `onRunStart` → `showOpening(openingLines())`, `#story-card`, auto-hide 9 s, Skip button | First `begin()`; flag `opening_seen` | Ominous "Voice" sting (gold ripple "INSERT COIN." / "STAY IN THE MACHINE."), music ducked |
| Versus banner | `startBoss()` game.js:1121 `announce(name+'  •  '+tag,100)` (~1.7 s); chase `announce('ROOFTOP BREAKAWAY',95)` game.js:2361; climb `announce('CODEBREAK ASCENT · CLIMB OR FALL',110)` codebreak.js:72 | Fight start | **boss_intro** sting; story intro line rides `#story-line` (`onAnnounce`, 4.2 s) |
| Story line / barks | `showLine()` 4.2 s on `#story-line`; `onQuiet` mid-fight bark once per phase after tick 400 | During play | Voice/duck target (−6 dB) |
| Phase-2 name banner | `enterPhaseTwo()` game.js:~2170, `PHASE_TWO_BANNER=85` ticks | After stage shift | **boss_p2** downbeat |
| Stage shift / transformation | `startStageShift()` game.js:2125; `advanceStageShift` STAGE_BLAST 54, blackout 82, end 96; browser holds the sim while the 5 s (300-step) boss-transition clip plays (`boss-transitions.js`, ids 1–13; Sprotel has none). The old blast sound is deliberately muted (`sound()` returns at STAGE_BLAST, game.js:638). | P1 boss HP 0 | **riser → hit** (spec "phase change"); ~5 s of silence today |
| Siege banner | `announce('BITCOIN SHERIFF · SIEGE MODE',…)` codebreak.js:286; `barks2` | Summit | intensity step (none today) |
| Boss defeat | `defeatBoss()` game.js:2201: `sound(235,900,…)`, `announce('KNOCKOUT!',100)`, `transition=108` ticks (1.8 s) then `clearLevel()` | Final blow | near-silence → death SFX → **victory** sting |
| Level clear card | `clearLevel()` → `setOverlay('clear',…)` + results/rank + `onClear` lines (woke lines, relic toasts "REEL GET", "SIGNAL GET", unlock tails "NEW SPROTO: …") | After defeat | **victory** sting; rank S/A/B/C and "new record" sting candidates; unlock/relic jingle |
| Knockout card | `setOverlay('lost',…)` game.js:399/1436/2416/2437, codebreak.js:358; `onKnockout` adds Voice line ("GAME OVER IS JUST A CONTINUE.", "THE LONG WAY HAS A BOTTOM.", "STAY ON THE ROOF.") + Cabinet Slug relic after 3 continues | Player HP 0 / fall / caught | **defeat** sting |
| Campaign clear | `setOverlay('won','Campaign clear','CHANNEL CHANGED.',…)`; Sheriff's Remote handover lines, "CHANNEL CHANGED.", "→ Sproto Duel" | Codebreak cleared | ending theme / big finale sting |
| Pause | `setOverlay('paused','Intermission','Paused',…)` game.js:3583; volume/mute controls | Esc | duck (already) |

Note for whoever wires voice/music to phase names: `story-dialogue.js` matches `message === enc.phaseName`. Dave's phaseName is "Engine Vault" but naval Marina announces "Storm Waters"; Redkev's phaseName is "Engine Vault" but he announces "Crimson Rotunda". Both phase lines therefore never show (pre-existing text bug, not audio). Redkev's dialogue `stage` is "REDKEV'S MARINA" though the level is now the gallery.

`story-progress.js`: saves cleared/unlocked/best (`sproto-arcade-story-v1`, `LEVEL_COUNT=14`); unlocks: Morelight (clear idx1), The Villain (idx5), Jessica (idx8), Goldie (idx10), plus relic routes. Natural "unlock" jingle points. `story-par.js`: par ticks per level id (used for rank S/A); no audio role except "new record/rank" stingers.

---

## 3. Existing synth music (story-audio.js)

All Web Audio oscillators + one seeded noise buffer; no files. Bus layout: master (gain = volume or 0 when muted) → DynamicsCompressor (−10 dB, ratio 8) → destination; `sfxBus` gain 1.5; `musicBus` gain 0.5, ducked to 0.16 (`story-audio.js:29-34`, `:107`). Settings key `sproto-arcade-audio-v1`.

Sequencer (`story-audio.js:106-172`): 16-step, one bar per chord; voices = triangle bass (lp 900 Hz), square lead (+2 oct, lp 1.7k / 2.6k in P2), sawtooth triad pad on step 0, sine kick, noise snare, noise hat.

| Track | Root (MIDI) | Scale | BPM | Chords (degrees) | Used by level id (`LEVEL_TRACKS`, l.123) |
|---|---|---|---|---|---|
| harbour | 38 (D) | dorian | 108 | 0,3,5,4 | 1 Marina, 13 Redkev, 4 Ranch |
| neon | 40 (E) | minor | 118 | 0,5,3,6 | 5 Neon, 6 Circuit, 10 Verse, 12 Codebreak* |
| flight | 36 (C) | mixolydian | 124 | 0,4,3,4 | 3 Mudline, 7 Moonkeep, 11 Rooftop* |
| vault | 35 (B) | phrygian | 112 | 0,1,0,5 | 2 Last Light, 14 Sprotel, 8 Crown, 9 Hatchery |

\* ids 11 and 12 start in the phase-two form (`startMusic`, l.158).

Phase-two form (`scheduleStep`, l.130-146): +3 semitones, tempo x1.1, shorter lead notes, lead pattern offset 8 steps, octave answer on the off-beat, extra hats.

State switching (all in game.js):
- `storyRunStart()` game.js:853 → `ArcadeAudio.music.start(audio, levelId, phase)` at every `begin()` (new level, retry, phase-2 checkpoint retry starts in P2 form). Handles a suspended context by starting after `resume()` (l.859).
- `trackRun()` game.js:880 calls `music.phase(2)` every tick once `boss.phase===2`; switch happens on the next bar (`musicPhase`, l.164).
- `setOverlay()` game.js:772 → `music.duck(next!=='play')`: pause, knockout, level clear and campaign clear only **duck** the same loop (0.5 → 0.16); it keeps playing behind result cards.
- `feedbackPause/Resume` game.js:3594/3600 duck/unduck.
- `returnToTitle()` game.js:3628 → `music.stop()`. Title/menu is silent.
- AudioContext is created on the Start click (game.js:3764).

Missing vs. spec §5: no menu music, no boss-intro sting, no phase-change riser (the 5 s transform is silent), no victory / defeat / unlock / new-record stingers, no low-health modifier (MAX_HP=5), no per-level identity (4 tracks for 14 levels: Ranch shares Marina's harbour track, Crown/Hatchery share the bar's vault track), no ambience bus at all, no music in Machine Trials, siege has no intensity step. The tracks are short procedural placeholders (4-bar loops), so they look like fallback material rather than "real content" under spec rule 1; keep them as the synth fallback.

---

## 4. Menus, title, Trials, home

- **Story (legacy.html)**: `.overlay` card; badge "✦ Sproto Arcade", tagline "14 levels • 12 boss fights • 1 chase • 1 ascent", title "The Long Way Home", description "Fourteen encounters: towering bosses, a rooftop chase, and a climb through the code shaft." Sproto picker (14 portraits, locked ones disabled), level select "NN · Title". Menu-top buttons from `menus.js`: Main menu, Hub, Controller settings, Full screen; a confirm panel for leaving a run. No UI sounds.
- **Pixel Bar** (`pixel-bar.js`, both pages): shared "Arcade cabinet" front door drawn over `art/catalog-bar.jpg` (warm wooden bar, bottles) with frame and coasters; views home, select ("Campaign directory"/"Encounter directory"), pause, settings (tabs Audio / Controls / Display; Audio = master volume ±0.05 and mute, l.100-113, 178-179), help. Good place for a **menu theme + ui_* clicks**; it is also a "bar" so a muffled bar-room bed fits (but docs say it is not Sprotel's bar).
- **Machine Trials (index.html, rework.js)**: curtain "SPROTO ARCADE / PROTOTYPE · Machine Trials", tag "READ THE MACHINE. TAKE THE OPENING.", "The long way home", "Fourteen machines, two distinct tasks each."; setup fields Encounter, Entry (Full run / Practice P2), Pilot, Seed. Audio: just the cue blip. The same 14 stages run here (stages/*/stage.js) with their own phase transitions (`w.state==='transition'`, rework.js:145).
- **Hub link**: `hub-ui.js`, `hub-link.js` hub bar "Return to hub". Tickets line on clear.
- **Dev-only pages (no audio needed)**: art-review.html, boss-sheets-review.html, controlled-stage-review.html, review-start.html, sprotel-review.html, qa/playtest.html.

## 5. Vibe words the game uses (for prompts)

Cabinet / machine: INSERT COIN, ONE MORE GAME, STAY IN THE MACHINE, YOU SHOULDN'T BE AWAKE, GAME OVER IS JUST A CONTINUE, DO NOT TILT THE MACHINE, CABS ONLINE, OPERATORS ON DUTY, FIND THE VAULT, CHANNEL CHANGED, The Long Way Home, Machine Trials, "Read the machine. Take the opening." The Voice is an unnamed, faceless gold ripple (#ffcc59) / "a dock speaker with no grille" (cutscene style guide): a good brief for a processed, sourceless announcer voice. Sprotos are "minds in the loop, not robots"; never name a maker. Boss tags: The Breakwater, The Red Breakwater, The Prism Keeper, Last Call, The Sludge King, The Lantern King, The Vault Warden, The Rift Keeper, The Walking Wall, The Jackpot, The Smoke Signal, The Final Pitch.

## 6. Suggested asset ids (spec naming)

Music (base + intense per boss family, per spec §5): `mus_menu_cabinet`, `mus_boss_marina_p1/p2`, `mus_boss_redkev_p1/p2`, `mus_boss_lastlight_p1/p2`, `mus_boss_sprotel_p1/p2`, `mus_boss_mudline_p1/p2`, `mus_boss_ranch_p1/p2`, `mus_boss_neon_p1/p2`, `mus_boss_circuit_p1/p2`, `mus_boss_moonkeep_p1/p2`, `mus_boss_crown_p1/p2`, `mus_boss_hatchery_p1/p2`, `mus_boss_verse_p1/p2`, `mus_chase_rooftop`, `mus_climb_codebreak`, `mus_boss_codebreak_siege`, stingers `mus_sting_boss_intro`, `mus_sting_phase_riser`, `mus_sting_victory`, `mus_sting_defeat`, `mus_sting_unlock`, `mus_sting_record`, `mus_sting_campaign_end`, `mus_sting_voice_insert_coin`. Budget-saving options: Redkev could be a re-orchestration of Marina; Sprotel P1 could share the Last Light bed.
Ambience: `amb_ocean_dawn`, `amb_ocean_storm`, `amb_gallery_hall`, `amb_gallery_rotunda`, `amb_beachbar_night`, `amb_prism_vault`, `amb_trench_rain`, `amb_floodgate`, `amb_ranch_dusk`, `amb_barn_night`, `amb_neon_street`, `amb_transit_tunnel`, `amb_maglev_concourse`, `amb_control_bunker`, `amb_castle_wind`, `amb_forge`, `amb_throne_relay`, `amb_crown_sanctuary`, `amb_hatchery_nursery`, `amb_catalog_lab`, `amb_space_route`, `amb_dimensional_sea`, `amb_rooftop_wind`, `amb_code_shaft`, `amb_code_cathedral`, `amb_menu_bar`.

---

## QA-4: Boss sound audit (phases, weapon animations, hook points)

This audit is read-only. No repo files were edited.

- **Repo:** `/Users/kenhiraoka/games/Sproto-Arcade/.claude/worktrees/audio-immersive-sound-8c7e47`, at `4f2121c`.
- **Spec:** `/Users/kenhiraoka/games/audio-overhaul/AUDIO_SPEC.md`.
- **Line numbers** are from this worktree. `R` is the repo root above.

## 0. Headline numbers

- **Firing-animation combos (boss, phase, weapon animation): 88.**
  - Ids 1–13: 13 bosses × 2 phases × 3 weapon rows (A, B, C) = 78. Each row is a 4-frame sheet row on 4×4 atlases at 10 fps, and column 2 is the muzzle/release frame.
  - Id 14 (Sprotel Bitcoin): 4 attack animations in P1 (`beerThrow`, `cocktailThrow`, `marlin`, `diskLaser`) and 6 in P2 (`beerStick`, `cocktailCannon`, `snacks`, `marlin`, `diskLaser`, `soundWave`) = 10. Each is 16 native frames, and frame 8 is the release frame.
- **Projectile-motif combos: 113.**
  - Ids 1–13: 4 projectile rows (A, B, C, heavy) × 2 phases × 13 = 104.
  - Sprotel: 9 projectile families.
- **Other sound-bearing events, separate from the firing animations:**

| Event | Count |
|---|---|
| Idle loops | 13 × 2 + Sprotel P1 idle/walk and P2 idle |
| Phase-transition clips (`phase-transition.png`, 100 frames) | 13 (ids 1–13). **Id 14 has none.** |
| Density missile themes | 13. **Sprotel has none** (`densityBarrage:false`). |
| Ceiling-sweep specials | 12 named |
| Story move names in `moves` | about 38, plus signature, flight and Moonkeep patterns |
| Trials authored attack sources | about 35 |
| Codebreak `CODE_SHOTS` attacks | 9 |
| Rooftop chase attacks | 3 |

## 1. Architecture you must respect

There are two game modes and they use different engines.

### Story campaign (`legacy.html`)

- **Simulation code:** `game.js`, `codebreak.js`, `arena-effects.js`, `levels.js`, `density-attacks.js`, `phase-powerups.js` and `sprite-hitboxes.js`. These are deterministic.
- **Server bundle:** `tools/build-server-sim.mjs` concatenates `SOURCES=['density-attacks.js','phase-powerups.js','sprite-hitboxes.js','levels.js','arena-effects.js','codebreak.js','game.js']` into the server sim. It extracts top-level statements by AST and drops browser-tainted ones.
- **Server stubs:** `runtime/story/server-entry.js` (around line 8) supplies no-op stubs for `sound()`, `refreshHud`, `showLevelControls`, `announce`, `setOverlay` and `clearLevel`.
- **Rule:** never call a new audio API from inside a sim function. Doing so changes the server bundle, needs a new stub, and risks golden-replay drift.
- **Two safe routes:**
  - **(i)** Keep the existing `sound(freq,end,len,vol)` call sites. They are stubbed on the server. Change only the browser-side voice table in `story-audio.js`, which is keyed by `freq:end`.
  - **(ii)** Wrap globals from a browser-only presentation script loaded after `game.js`. `boss-presentation-hooks.js` already does this.

### Machine Trials (`index.html`)

- Runs `rework.js` with `runtime/core/world.js` (Arcade.World) and `stages/NN-*/stage.js`.
- This is not part of the server sim, so all of it is effectively presentation-safe. Still, keep audio out of `world.step` and stage `update` so replay and fixture determinism is kept.
- The event bus `w.events` is the natural hook.
- Current audio is only `tone(580)` when a new cue appears (`rework.js:19`, `rework.js:213`).

### Existing audio engine (`story-audio.js`)

- `window.ArcadeAudio.sfx(audio,freq,end,length,volume)` (around lines 60–150) holds the voice table `VOICES[freq+':'+end]`.
- Boss voices in that table:

| Key | Use |
|---|---|
| `102:42` | quake |
| `97:38` | drop slam |
| `170:72` | |
| `380:65` | rift |
| `138:65` | eruption |
| `190:68` | mecha rockets |
| `340:110` | |
| `570:130` | vault beam |
| `940:150` | |
| `890:185` | |
| `320:730` | |
| `300:62` | ceiling sweep |
| `230:44` | shield pulse |
| `235:900` | defeat |
| `310:70` | |
| `165:38` | |

- **Music:** a 16-step synth sequencer with 4 tracks (harbour, neon, flight, vault).
  - Level-to-track mapping: `LEVEL_TRACKS={1:0,13:0,2:3,14:3,3:2,4:0,5:1,6:1,7:2,8:3,9:3,10:1,11:2,12:1}`.
  - The phase-2 form is +3 semitones and 1.1× tempo. `music.phase(2)` switches it at the next bar.
- **Music call sites:**
  - `game.js:853` (start);
  - `game.js:880` (`trackRun` sets phase 2 whenever `boss.phase===2`);
  - `game.js:772`, `3594` and `3600` (duck);
  - `game.js:3628` (stop).
- There is no riser and no "intense" transition stinger yet.

## 2. `boss-presentation-hooks.js` API (188 lines, browser-only)

`R/boss-presentation-hooks.js` is an IIFE loaded after `game.js` in `legacy.html`. It is **not** in the sim SOURCES.

- **Inputs:**
  - `art = globalThis.ArcadeBossSheets` (line 7);
  - `jet = globalThis.ArcadeMoonkeepJet` (line 8).
- **Wrapping pattern:**
  - `const originalX = X; X = function(...args){ ... originalX.apply(this,args) ... }` reassigns the global function binding.
  - It preserves `this`, arguments, return values and throws.
  - Sim code calls the global name, so the wrapper sees every call. Because the wrapper is not bundled, the server is unaffected.
- **Helpers:**
  - `binding(kind)` (line 10): `{phase, variant, bornTick}` for the current boss, using `art.legacyVariant`.
  - `release(shot,meta,extra)` (line 13) calls `art.recordProjectileLaunch(boss,time,{id,phase,variant,x,y,vx,vy,mounted,size,dragonMount,...})`. **This is the existing "projectile spawned" signal.**
  - `bossMount(shot)` (line 17) tells whether a shot is mounted on the boss's weapon.

**Wrapped globals:**

| Line | Wrapped global | What it does now | Audio use |
|---|---|---|---|
| 20 | `fire(x,y,vx,vy,shape,own,...)` | Binds every enemy shot via `art.bindShot`, calls `release()`. Records Moonkeep jet player missiles and heavies. | **(c) spawn moment** for all enemy shots, with phase, variant (weapon row) and shape. |
| 48 | `updateBoss()` | Diffs `hazards` and `vaultBeam` before and after; binds new ground columns and the vault beam. | Spawn of columns and vault beam. Diff `boss.move`/`boss.age` here for **(a) attack start** and the tell. |
| 66 | `updateCodeAttack()` | Binds and records code shots and beam lanes at `attack.frames[0]`. | Codebreak spawn. |
| 83 | `updateVerseGemLaser()` | Records the release at `t===VERSE_GEM_FIRE` (46). | Verse gem laser fire. |
| 92 | `observeImpact(resolve,fn,receiver,args)` | Generic diff of contacts, emitting `art.addProjectileHit(...,{kind:'hit'/'guard'})`. | Impact or guard sounds. |
| 97, 101 | `projectileContact(shot)`, `beamContact(attack)` | Contact resolvers. | |
| 108 | `enemyShotContact` | Impact recording. | Projectile-on-player impact. |
| 114 | `hurt` | Distinguishes shield-absorbed shots (`shieldedShots` WeakSet). | Guard or hurt. |
| 129–163 | `updateBullets`, `updateChaseAttacks`, `updateCodeShots`, `updateLegacyDensity`, `updateVaultBeam`, `updateHazards` | Impact observation. | |
| 170 | `puff` | Bounce and water-splash impacts. | |
| 182 | `render` | Draws projectile hits after the base render. | Per-frame presentation tick, the place to poll boss state for audio. |
| (hitBoss wrapper) | `hitBoss` | Moonkeep jet hit effects only. | **(d) boss hit**. |

Recommended for audio: add a sibling script (for example `boss-audio-hooks.js`, loaded after `boss-presentation-hooks.js`) that wraps these the same way:

- `startMove` → attack start / tell.
- `advanceBossMove` → frame clock.
- `fire` → release.
- `hitBoss` → hit.
- `startStageShift` and `advanceStageShift` → riser and blackout.
- `enterPhaseTwo` → intense theme.
- `defeatBoss` → death.

The sheet-pose functions (`legacyPose`, `releasePose`, `attackPose`) give the current animation column. Audio can follow the same column, so firing sounds land on the same frame as the muzzle flash.

## 3. Hook-point table

`SIM` means the code is in the server bundle and deterministic; do not insert new calls there. `PRES` means presentation, which is safe to wrap or hook.

### Story (`game.js`, `codebreak.js`)

| Hook | Location | Class | Notes |
|---|---|---|---|
| (a) Attack start | `startMove()` `game.js:1654` | SIM | Sets `b.move`, `b.age=0` and `b.tell`. Sprotel branch at 1657–1666. Wrap in PRES. |
| (a) Tell window | `advanceBossMove(b)` `game.js:2074` | SIM | `t=b.age-b.tell`. The tell runs while `t<0`; `attackBoss(t)` runs while `0≤t<active`. Next move at `tell+active+max(9,rest-(phase-1)*13-section*2)`. |
| Move clock rate | `bossAttackRate(b)` near `game.js:2034`; `updateBoss()` 2036, loop 2066–2068 | SIM | `0.9×cadence×(1+section×.08)`. **Several move ticks can run in one frame**, so dedupe audio per frame. |
| (b) Current frame index | `renderBoss()` `game.js:2847` | PRES (renderer) | `defaultPose=sheets.legacyPose(poseMove,b.age,b.tell,active,time,variant)` at 2912, plus `releasePose` and `barragePose` at 2913–2914. Returns `{row,column}`: row 0 idle, rows 1–3 weapons A–C; column 0 anticipation, 1 lock, 2 muzzle, 3 recoil. Sprotel returns `{animation,frame}`, frames 0–15. |
| (b) Pose math | `legacyPose` `boss-sheets.js:550`, `sprotelPose` 544, `releasePose` 724, `barragePose` 514 | PRES | Pure functions. Audio can call them with the same arguments. |
| (c) Spawn, all shots | `fire()` `game.js:1492` | SIM | Wrapped at `boss-presentation-hooks.js:20`. |
| (c) Per-move spawn frames | `attackBoss(t)` `game.js:1737–2008` | SIM | Frames listed in section 4. |
| (c) Mecha rockets | `launchMechaRocket` `game.js:1725` | SIM | |
| (c) Ground columns | `hazards.push` near `game.js:2000` | SIM | Detected by the `updateBoss` wrapper. |
| (c) Vault beam | `vaultBeam=` near `game.js:1944` | SIM | Detected by the `updateBoss` wrapper. |
| (c) Sprotel shot point | `sprotelShotPoint` `game.js:2012` | SIM | Release frame `8+min(3,floor((t+1)/active*4))`. |
| (d) Boss hit | `hitBoss(shot,damage)` `game.js:2318` | SIM | Sets `flash=4` (2327). The weak-point sound `sound(750,970)` is near 2312. Phase-end trigger at 2333. |
| (d) Hurt flash render | `renderBoss` `game.js:2919–2928` | PRES | Additive "lighter" `paintBoss(.38)` while `b.flash`. |
| (e) Phase change start | `startStageShift()` `game.js:2125` | SIM | Called from `hitBoss` when P1 hp reaches 0. |
| (e) Phase change progress | `advanceStageShift()` `game.js:2136` | SIM | `phaseShift` runs 1→96. `STAGE_BLAST`=54 (`sound()` suppressed globally then), `STAGE_BLACKOUT`=82, `STAGE_SHIFT_END`=96. |
| (e) Cinematic clock | `storyTransition=ArcadeBossTransitions.createClock()` `game.js:3787`, stepped in `storyFrame` 3801–3839 | PRES | Stretches the 96 sim ticks over the 300-step (5 s) clip. **Time risers to this clock, not to sim ticks.** |
| (e) Phase change end | `enterPhaseTwo()` `game.js:2151` | SIM | Full hearts. `calm=PHASE_TWO_BANNER+1` (86 ticks). Announces the P2 arena name at 2170: Storm Waters (naval), Crimson Rotunda (Redkev), else `PHASE_TWO_NAMES` (`arena-effects.js:3`). Music switches on the next `trackRun` (`game.js:880`). |
| (f) Death | `defeatBoss()` `game.js:2203` | SIM | `transition=108`, `sound(235,900,.4,.095)`, "KNOCKOUT!". Death pose `frames.death` and fade `(transition-12)/25` (`renderBoss` 2886/2903). `clearLevel` when `transition` reaches 0 (near `game.js:2623`). |
| Barrage start and end | `updateLegacyDensity()` `game.js:2479`; plan near 2503 | SIM | Wrapped at hooks:151. HUD edge is `barrageCueLine()` `game.js:1215`: active when `densityShots.length` goes above 0, "BARRAGE OVER" for 45 frames. |
| Codebreak attack | `updateCodeAttack()` `codebreak.js:101` | SIM | Beam sound at `attack.frames[0]`, shot sounds near line 126. Wrapped at hooks:66. |
| Codebreak phase | `b.shift` 1→80 (`codebreak.js:333`), then `startCodebreakArena` | SIM | Sound near line 363. |
| Codebreak death | `b.wreck` 1→115, then `clearLevel` | SIM | Sound near line 376. |
| Codebreak pose | `drawCodebreak()` `codebreak.js:490–501` | PRES | `frame`: 1 lock (age 20 to `frames[0]`), 2 fire (`frames[0]` to `attackEnd`), 3 recoil (18 ticks). |
| Chase (Goldie) | `updateChaseAttacks()` `game.js:2364` | SIM | Sound near 2374. Chase pose at `game.js:3347–3356` (PRES). |
| HUD cue text | `refreshHud()` `game.js:1227`, cue logic 1260–1277 | Browser (stubbed) | "SHIELD NOW", "<SWEEP NAME> · CROUCH", "EXPOSED", "GUNS OFFLINE". Useful as tell edges. `setCue` (1221) marks urgent cues. |

### Trials (`rework.js`, `runtime/core/world.js`, `stages/*`)

| Hook | Location | Class | Notes |
|---|---|---|---|
| (a) Attack start / tell | `world.hazard(spec)` `world.js:86` | PRES | Hazard is born with `windup`, `active`, `recovery` and `cue`. Cue onset is `rework.js:213`, which already plays `tone(580)`. |
| (b) Frame index | `ArcadeBossSheets.attackPose(w)` `boss-sheets.js:522`, used in `drawMachine` (around line 594) | PRES | Returns `{row,column}`, or `{animation,frame}` for Sprotel. |
| (c) Spawn moment | `projectileHitsTrial(w)` `boss-sheets.js:876`, called from `rework.js:230` after each `world.step` | PRES | Records launches when `h.age` is in `[windup, windup+1]`. **Best Trials release hook.** |
| (d) Boss hit | `w.events` `targetHit` / `targetDefeat` (`world.js:318–319`), `targetDeflect`, `counter` | PRES | No boss hurt flash in Trials. |
| (e) Phase change start | `w.events` `phase` (`advancePhase` `world.js:76`); transition 90 sim ticks (`transitionTick`, `world.step` 161) | PRES | `ArcadeBossTransitions.setTrial` and `drawTrial`. Banner at `rework.js:215`. |
| (e) Phase change end | `enterPhase(1,true)` after `transitionTick` | PRES | |
| (f) Death | `w.events` `clear` (`world.js:78`) | PRES | Also `loss`. |
| Barrage | `world.updateDensity` `world.js:202`, `emitDensity` 228 | PRES | |
| Sprotel actions | `w.data.action`, `actionAge`, `actionTell`, `actionActive`, `actionRest` (stage 14) | PRES | Drives `sprotelPose`. |
| Stepping | `stepTrials` `rework.js:226–231`; `render` 140+ | PRES | |

## 4. Shared contracts

### 4.1 Sheet contract, ids 1–13 (`boss-sheets.js`)

- **Layout:** `p1.png` and `p2.png` per phase, 4×4 grid, `framesPerSecond:10`.
- **Rows:**

| Row | Content |
|---|---|
| 0 | IDLE (hover, walk or float loop). Column = `floor(tick/6)%4`, so 4 frames at 10 fps. |
| 1 | Weapon A |
| 2 | Weapon B |
| 3 | Weapon C |

- **Columns of each weapon row:**

| Column | Pose | Sound role |
|---|---|---|
| 0 | Anticipation | Tell or charge start |
| 1 | Lock | Charge hold |
| 2 | Muzzle | **Release.** Shown for 12 ticks after release. |
| 3 | Recoil | Mechanical recovery |

- **Story timing** (`legacyPose`): column 0 for the first half of the tell, column 1 for the second half, column 2 for the first `min(12,active)` active ticks, then column 3. After `tell+active+10` the boss returns to idle.
- **Story re-fire:** `releasePose` (724) forces column 2 for 6 ticks after every recorded launch (`launchDuration` 11, up to 24 queued). Multi-shot moves therefore flash column 2 at every shot, and each shot should get its own firing sound. Excluded: Sprotel, and Big Swole's `ceilingSweep`.
- **Story weapon row:** `mod3(max(0,step-1))` (`spriteLegacyWeaponVariant`). It cycles A, B, C by move order, **not by move type**. In Story the same move can play on different rows, so the sound for a row should be keyed by `(boss, phase, row)` rather than by move name.
- **Trials weapon row:** `spriteModernWeaponVariant` = mod3 of `spriteWeaponCycle(stage,phase,source,eventId,bornTick)` (`sprite-hitboxes.js:4966–4987`). Per-stage `attackSources` mapping is at `boss-sheets.js:14–29`, through `attackRow` at 482.
  - Missiles are always row C (variant 2).
  - Moonkeep `dragonBreath` is row A.
  - Sprotel: cocktail is row B; marlin and sound wave are row C.
- **Projectile sheets** (`pN-projectiles.png`, 4×4): row 0 A, row 1 B, row 2 C, row 3 heavy (missiles, pressure, mecha rockets). The animation column is `floor(age/5)%4`, a 4-frame in-flight loop at 12 fps.

### 4.2 Sprotel (id 14) contract (`sprotel-art.js`, `boss-sheets.js:544`)

- 16 frames per animation on four 2×2 pages, 10 fps.
- `sprotelPose(animation,age,tell,active,rest)`:
  - frames 0–7 span the tell;
  - frames 8–11 span the active window, and **frame 8 is the release frame**;
  - frames 12–15 span the rest.
- **P1 shot frames:** `8+min(3,floor((t+1)/active*4))` (`sprotelShotPoint` `game.js:2012`).
- **Idle and walk:** P1 falls back to walk (`floor(tick/4)%16`) after `tell+active+32`. P2 has no walk.
- **Projectiles:** 16-frame loops, `floor(age/4)%16`.

### 4.3 Density missile barrage (`density-attacks.js`, SIM and shared)

- **Start:** `START=420` phase-clock ticks. Campaign rank order is `[1,13,2,3,4,5,6,7,8,9,10,11,12]`.
- **Tier:** `floor(rank/3)`, +1 in P2 from rank 3.
- **Speed:** `5.2+tier*.62+phase*.38+(rank%3)*.12` (×1.12 for Moonkeep flight).
- **Spacing:** `74-tier*4`.
- **Ground barrage:** rows of 5 or more missiles, "middle" (crouch), "floor" (jump) or high variants.
- **Flight barrage:** walls with one gap. Vertical climb uses 17 lanes.
- **Waves:** 5 to 9 per barrage. Barrages last about 9–11 s (`docs/GAMEPLAY-IMPROVEMENT-PLAN.md` section 4.1).
- **Story repeat:** P1 gets a second, shorter cycle (half the waves) from health section 2 or later, at least 900 ticks after the first (`DENSITY_SECOND_GAP`).
- **Pose:** `weaponVariant=wave%3`, so during a barrage the boss pose (`barragePose` `boss-sheets.js:514`) cycles A, B, C. It holds column 2 for 12 ticks after each wave's newest missile, then column 3.
- **Player and HUD:** guns are offline (`movePlayer(false)`); the HUD shows "MISSILE BARRAGE · GUNS OFFLINE · <hint>".
- **Missile art:** `art/generated/missiles/NN/missile.png`, a 4-frame row, per `art/generated/missiles/generation-provenance.json` `sheets`. The id 13 barrage is the Redkev gallery printmaking brush (`art/redkev-gallery/printmaking-special.webp`), drawn with ink-stroke trails.

### 4.4 Shared phase-2 additions (all bosses 1–13)

- **Slow missile:** `world.slowMissile` `world.js:131`, Trials P2 only. Windup 90, period 480, at most one live. Sprite row is heavy.
- **Pressure shots:** `world.pressure` `world.js:103`, P2 from tick 660, windup 75–90.
- **Story phase-2 moves:**
  - `arenaHazard` (tell 30, active 67): `PHASE_TWO_HAZARDS` `arena-effects.js:528`, with `sound(380+level*35,140)` per shot. Marina uses the vault beam with `sound(570,130)`; Verse uses the gem laser (charge 22, fire 46, end 64).
  - `shieldPulse` (tell 84, or 204 when flying; active 32): `sound(230,44)` at t=0, shake 20. The HUD says "SHIELD NOW" when less than 26 frames remain.
  - `eruption` (or `rift` for archetype 3): ground columns with 30-frame warnings, `sound(138,65)` or `sound(380,65)` per column.
- **Ceiling sweep** (every boss, both phases; tell 78, active 40, or a saucer tell of 100): `sound(300,62)` at t=0. Named specials in `sweepNames` `game.js:677`.
- **Mecha side rockets** (flying P2 except Moonkeep): every 22 ticks, `sound(190,68)`.

### 4.5 Story move timings (`moves`, `game.js:154–199`; tell/active/rest in move ticks) and spawn frames (t = age−tell)

| Move | Tell/Active/Rest | Release frames (t) | Existing `sound()` |
|---|---|---|---|
| quake | 28/38/31 | 0 (+24 hard) | 102:42 |
| sweep | 31/44/27 | 0, 24 | 102:42 |
| slabs | 34/57/26 | prism 0 (+39 hard), boulder 19 (+44 hard) | |
| rush | 37/29/33 | charge, no shot | |
| drop | 34/45/32 | slam at 31 | 97:38 |
| crossfire | 34/61/31 | every 12 | |
| rain | 38/52/29 | pumpkins i×8, 27 (+46 hard) | |
| ricochet | 26/49/28 | 0, 15, 29 (+42 hard) | |
| fan | 28/56/29 | 0 (+27, 47 hard) | |
| gearPincer | 28/52/28 | 0, 16, 32, 47 | |
| lanternShower | 29/64/25 | every 12, pumpkin 34 | |
| slabGates | 32/66/28 | every 15 | |
| crescentArc | 31/62/28 | 0, 19, 36, 47 | |
| bankShot | 30/49/31 | 0, 27 | |
| skimmer | 28/52/29 | 0, 26 | |
| splitArc | 32/55/27 | 0, 24 | |
| comet | 28/50/26 | 0, 27 | |
| ripple | 30/54/27 | 0, 29 | |
| minefall | 32/58/29 | 0, 26 | |
| floorSaw | 27/51/28 | 0, 30 | |
| hammer | 34/53/26 | 0, 30 | |
| starCross | 29/54/28 | 0, 26 | |
| needleFall | 30/58/27 | 0, 20, 40 | |
| eyeShot | 36/55/26 | 0, 31 | |
| eruption | 37/48/28 | columns i×9; prism 28 | 138:65 |
| rift | 42/36/26 | columns i×6; prism 28 | 380:65 |
| arenaHazard | 30/67/29 | 0 (per hazard) | 570:130 or 380+35L:140 |
| shieldPulse | 84/32/28 | 0 | 230:44 |
| ceilingSweep | 78/40/30 | 0 | 300:62 |
| airMechaMissiles | 43/67/35 | every 16 | |
| Signature and flight patterns | 32 / last+23 / 27 | per pattern frame | |
| Moonkeep dragon moves | 45 / last+24 / 31 | see id 7 | |

Real time is `ceil(ticks / rate)` frames, with rate `0.9×cadence×(1+0.08×section)`.

## 5. Per-boss tables

The legend applies to every table below.

- **Columns:** "Rows A/B/C" is the weapon animation rows on the phase sheet. "Proj" gives the projectile row themes from `art/generated/bosses/NN-*/pN-projectiles-*-provenance.json`.
- **Story moves** are listed as base, section, signature, then the ceiling sweep.
- **Fixed for every boss 1–13:**
  - weapon rows are 4 frames at 10 fps, and the release frame is column 2;
  - idle is row 0, 4 frames, column `floor(tick/6)%4`;
  - Story hurt flash: `flash=4` additive overlay (`game.js:2327`, 2919–2928);
  - Story transition: 96 sim ticks stretched over a 300-step clip (`phase-transition.png`, 100 frames in a 10×10 grid, 3 steps per frame), then an 86-tick calm banner;
  - Trials transition: 90 ticks;
  - Story defeat: 108-tick `transition`, `frames.death` pose and fade, `sound(235,900)`, "KNOCKOUT!";
  - Trials defeat: `clear` event.

### Id 1: Tidebreak Marina (Fat Head Dave). Story "The Breakwater", 263 HP, cadence 1.0. Naval.

| | P1 | P2 |
|---|---|---|
| Vehicle | Breakwater Tug (naval yacht) | Dry Dock Press (Engine Vault arena, "Storm Waters" banner) |
| Rows A/B/C | A wake/breakwater slam; B pressure-lock front; C dock spray / slow missile (`attackSources`) | same mapping |
| Proj A/B/C/heavy | cyan seawater teardrop (bow water cannon) / spiralling water spear (winch lance) / foamy wake crescent (surge pump) / seawater torpedo capsule | twin high-pressure water lances / steam mortar shell / foamy water fan / cyan water torpedo |
| Trials attacks (cycle 420) | Cue 60 (pose col0 60, col1 90, col2 120, col3 150). Wake `marina.breakwater-slam.wake` spawns at 120 (windup 0, vx −9). Vent open 180–389. | Pressure front (dash) spawn 30, windup 90, release 120 (pose 30/75/120/165). Valve; vent open 210 ticks. Wake reprise at 270 after tick 600 (pose 255/263/270/300). `marina-dock-spray` pressure; slow missile. |
| Story moves | quake, bankShot, rush, slabs, drop, comet, floorSaw, ripple, hammer, anchorRun, ceilingSweep ("Breakwater Broadside") | arenaHazard (Engine Vault laser, vault beam `sound(570,130)`), eruption, gearPincer, skimmer, minefall, starCross, needleFall, eyeShot, bellSweep, ceilingSweep, shieldPulse |
| Density barrage | "Fat Head Dave waterjet torpedo", tier 0, 5 waves, 5.20 px/tick | tier 0, 5 waves, 5.58 px/tick |
| Armor/open | Trials vent open 180–389 | Valve, vent 210 ticks; Story EXPOSED after tell+active |

### Id 13: Redkev's Marina (Redkev, Sproto Fighter pilot). Story "Red Breakwater", 263 HP, cadence 1.01. Campaign slot 2.

| | P1 | P2 |
|---|---|---|
| Vehicle | Red Interceptor (twin forward red cannons, lower red energy launcher, side golden-eye reactor ember beam) | Red Siege Cruiser (twin red plasma cannons, dorsal red torpedo pods, lower golden-core red energy mortar); "Crimson Rotunda" banner |
| Rows A/B/C | Reuses id 1 `attackSources` mapping (wake / pressure front / spray+missile) | same |
| Proj A/B/C/heavy | red cannon-plasma capsule / long red ember-beam lance / broad red spiky explosive orb / heavy crimson rocket (`generation-provenance.json` `projectile_motifs`). **All red.** | Same red motifs. The P2 visual overrides to `art/redkev-gallery/paint-shots.webp` (four paint animations). |
| Trials attacks | Marina ground phases (stage 13 reuses stage 01 timing) | same as id 1 P2 |
| Story moves | rush, slabs, quake, drop, bankShot, hammer, ripple, comet, floorSaw, forgePress (signature), ceilingSweep ("Ink Flood", `RedkevGallery.drawInkFlood`) | arenaHazard ("BRUSHSTROKE · WATCH THE MARKED LANE"), eruption, skimmer, gearPincer, eyeShot, minefall, needleFall, starCross, portalRing (signature), ceilingSweep, shieldPulse |
| Density barrage | Gallery printmaking brush; `specialName` "Roller Press" in the HUD; tier 0, 5.32 px/tick | "Brushstroke Barrage", 5.70 px/tick |
| Note | Own move order (`REDKEV_KIT`, AGENTS.md note of 2026-11-11) | |

### Id 2: Last Light Bar (Morelight). Story "Prism Keeper", 277 HP, cadence 1.02.

| | P1 | P2 |
|---|---|---|
| Vehicle | Prism Projector | Mirror Gantry ("Prism Vault") |
| Rows A/B/C | `attackSources` id 2 (projector beam / reflection / motes) | same |
| Proj | cyan-white light lance (crystal-ray aperture) / magenta crystal shard / amber-cyan concentric light pulse / prismatic energy torpedo | rainbow refraction ray / mirror-glass shard / hexagonal rainbow light ring / rainbow diamond capsule |
| Trials (cycle 420) | Lens lock 60; beam at 120 (active 2); pose 60/90/120/150; optional cover return | Same plus reflection; low projector reprise at 340 after 600 (windup 75); slow missile; prism motes |
| Story moves | crossfire, splitArc, fan, ricochet, sweep, ripple, starCross, comet, eyeShot, cabinetRush, ceilingSweep ("Last Call Kaleidoscope") | eruption, slabGates, arenaHazard, bankShot, hammer, needleFall, minefall, floorSaw, casinoBounce, ceilingSweep, shieldPulse |
| Density | "Morelight prism missile", tier 0, 5.44 | tier 0, 5.82 |

### Id 14: Sprotel Bitcoin (blue Santa pilot in a bartender mecha). Story "Last Call", 290 HP. After Last Light Bar; uses its backgrounds.

| | P1 "Last Call" (Jukebox Bartender) | P2 "Unlimited Happy Hour" (Happy Hour Arsenal, 4-armed) |
|---|---|---|
| Animations (16 frames, 2×2 pages, 10 fps) | idle, walk, **beerThrow**, **cocktailThrow**, **marlin**, **diskLaser** | idle, **beerStick**, **cocktailCannon**, **snacks**, **marlin**, **diskLaser**, **soundWave** (no walk) |
| Release frame | 8 (shots 8–11 across active) | 8 |
| Story moves (tell/active/rest) and spawns (t) | sprotelBeer 60/40/55 at 0, 24; sprotelDrinks 65/38/55 at 0, 18; sprotelMarlin 80/32/65 at 0, 24; sprotelDiskLaser 90/40/65 at 0, 8, 16, 24 | sprotelBeerStick 90/32/75, melee window 23–30; sprotelCocktailCannon 75/44/65 at 0, 16, 32; sprotelSnacks 75/44/65 at 0, 12, 24 (pretzel, nacho, popcorn); sprotelMarlin; sprotelDiskLaser; sprotelSoundWave 100/40/80 at 0, three simultaneous speaker missiles (96×56, life 330) |
| Trials (PERIOD 180) | Warning at local 60; release at 100 (frame 8); active 25; `REST_AT` 125. Beer, drinks and marlin at 100 and 124; disk laser at 100, 108, 116, 124. | Warning at local 40 (10 for diskLaser and beerStick, 0 for soundWave); active 32. Cocktail cannon and snacks at 100, 112, 124; beer-stick hazard at 124; sound wave at 100. |
| Projectiles (16-frame loops) | beer, cocktail, blueMarlin, heavyMarlin, diskLaser (vinyl-record laser) | speakerMissile, pretzel, nacho, popcorn, plus the P1 families |
| Density barrage | **none** (`densityBarrage:false`) | none |
| Ceiling sweep | "Last Call Overflow" | same |
| Transition | **No `phase-transition.png` clip.** Needs its own riser design with no visual cut. | |
| Muzzles | `projectile-attachments.json` pins release-frame weapon points | same |

### Id 3: Mudline Trenches (Crapto). Story "Sludge King", 286 HP, cadence 1.06. Flight.

| | P1 | P2 |
|---|---|---|
| Vehicle | Sludge Dredger | Floodgate Pump ("Floodgate Hangar") |
| Proj | olive sludge jet / mud clod / foamy slime splash / sludge globule | backflush stream / mud slug / flood crest / sludge torpedo |
| Trials (cycle 360) | Nozzle lock 70; belch 145; pose 70/108/145/175; vent open 155–300 | Shutters (latch/intake); backflush dash front (windup 90); belch reprise after 600; silt pressure |
| Story moves (`FLIGHT_POOLS`) | airLanes, airBarrage, airDive, airFork, airLift, airSpiral, ceilingSweep ("Dredge Surge") | airMechaMissiles (43/67/35, every 16), airPincer, airCrossfire, airRain, airRockets, airWings, airMines, ceilingSweep, arenaHazard, shieldPulse (tell 204 flying), mecha side rockets every 22 (`sound(190,68)`) |
| Density | "Crapto sludge torpedo"; flight walls with gap; tier 1, 5.82 | tier 2, 6.82 |

### Id 4: Sproto Ranch (Halloween 2008). Story "Lantern King", 301 HP, cadence 1.09.

| | P1 | P2 |
|---|---|---|
| Vehicle | Lantern Harvester, the **orange salvage crane transferred from Neon P1** | Harvest Express ("Threshing Barn") |
| Proj | Transferred salvage ammo: jagged bronze bolt dart / dark iron scrap shards / orange salvage gears / iron-bracketed pumpkin wrecking orb (archived prompt, `art/reference/archive/20261106-ranch-neon-p1/original-05-neon/`) | fire-seed lance / coal ember / pumpkin-rind crescent / jack-o-lantern shell |
| Trials | Roller at `phaseTick%240===90`, windup 75 | Dash coupling front; roller return every 270 after 600; engine pressure |
| Story moves | rain, bankShot, ricochet, sweep, drop, minefall, ripple, floorSaw, starCross, solarVolley, ceilingSweep ("Pumpkin Patch Eruption") | eruption, lanternShower, arenaHazard, slabs, needleFall, comet, eyeShot, hammer, hourglassDrop, ceilingSweep, shieldPulse |
| Density | "Halloween2008 jack-o-lantern pumpkin missile", tier 1, 5.94 | tier 2, 6.94 |

### Id 5: Neon Tomorrow (Collector). Story "Vault Warden", 311 HP, cadence 1.12.

| | P1 | P2 |
|---|---|---|
| Vehicle | Salvage Strider, the **new Collector hover-rig** | Billboard Rig ("Night Transit"), unchanged |
| Proj | Cyan data ammunition (reuses P2 motifs) | cyan data-packet lance / teal capacitor cell / cyan glitch wave / dark-teal battery capsule |
| Trials | Magnet snatch at `%330===180`, windup 75 | Moving signs; drive open `t%300` 80–260; snatch return at `%420===210` after 600; street pressure |
| Story moves | slabs, skimmer, rush, crossfire, fan, hammer, comet, eyeShot, floorSaw, diamondStep, ceilingSweep ("Magnetic Salvage Storm") | eruption, slabGates, arenaHazard, ricochet, starCross, ripple, needleFall, minefall, crystalFlank, ceilingSweep, shieldPulse |
| Density | "Collector neon city capsule", tier 1, 6.06 | tier 2, 7.06 |

### Id 6: Circuit Gate (Bongraker). Story "Rift Keeper", 320 HP, cadence 1.16.

| | P1 | P2 |
|---|---|---|
| Vehicle | Relay Walker | Gate Spider ("Control Bunker") |
| Proj | lime circuit lightning lance / blue-white fork spark / amber circuit crescent / indigo relay capsule | lime pulse dart / lime capacitor orb / lime tesla crescent / purple capacitor torpedo |
| Trials | Relay arc at `%480===60`, windup 60 | Firewall dash front at 30 (windup 90); live relay; arc at 330 after 600; capacitor pressure |
| Story moves | fan, splitArc, rain, sweep, ricochet, eyeShot, starCross, ripple, needleFall, prismRicochet, ceilingSweep ("Relay Overload") | eruption, crescentArc, arenaHazard, crossfire, comet, minefall, floorSaw, hammer, tridentArc, ceilingSweep, shieldPulse |
| Density | "Bongraker circuit capacitor", tier 2, 6.44 | tier 3, 7.44 |

### Id 7: Moonkeep Castle (Big Swole). Story "Walking Wall", 333 HP, cadence 1.19. The player flies a UFO (`moonkeep-jet.js`); dragons move vertically.

| | P1 | P2 |
|---|---|---|
| Vehicle | Siege Dragon | Rampart Dragon ("Smoky Forge") |
| Rows | A dragonBreath, B dragonCannons, C dragonWingShot (`MOONKEEP_ATTACKS` `game.js:145`) | same rows |
| Proj | orange dragonfire spit / white-hot ember dart / dark-blue siege orb / dragon-scale furnace capsule | ice-blue dragonfire lance / icy light bolt / ice armored energy shell / ice siege capsule |
| Story moves (tell 45, active last+24, rest 31) | breath (row A, t=0/16/32 low, orb), cannons (row B, t=0/22, shard), wing (row C, t=0 high and 25 low, comet), ceilingSweep ("Eclipse Breath", saucer tell 100; `releasePose` excluded for Big Swole's sweep) | cannons, wing, breath (pearl), ceilingSweep, arenaHazard, shieldPulse. No mecha side rockets. |
| Trials (cycle 240) | Iron-fang bite at 60 (windup 60, active 18); breath at 120 and 177 with `dragonTell` 27 ticks before (row 1, col 0 if tell>12 else col 1); joint open 138–235 | Air-front dash at `%360===120`; breath after the crossing at 28 and 82 of 252; bite every 300 from 660 |
| Density | "Big Swole firefang dragonhead", flight walls ×1.12, tier 2, 6.56 | tier 3, 7.56 |
| Hit FX | Moonkeep jet hit effects in the `hitBoss` wrapper | |

### Id 8: Crown Relay Chamber (Alpha 777). Story "Jackpot", 344 HP, cadence 1.23.

| | P1 | P2 |
|---|---|---|
| Vehicle | Jackpot Knight (shield pulses) | Crown Joust Rig ("Broken Crown Sanctuary"), alternating dash (`royal-joust`) and shield |
| Proj | gold casino coin / playing-card dart / red casino-chip capsule / gold jackpot token | golden lance / three-coin mortar / spinning casino-chip disc / crown mortar shell |
| Trials | Cycle 420; cue 30; pulse at 90 (windup 60, release 150); pose 30/90/150/180 | Cycle 600; lance or pulse front, same windows |
| Story moves | rain, skimmer, slabs, quake, ricochet, starCross, eyeShot, hammer, ripple, casinoBounce, ceilingSweep ("Crownfall Jackpot") | eruption, gearPincer, arenaHazard, fan, floorSaw, needleFall, comet, minefall, solarVolley, ceilingSweep, shieldPulse |
| Density | "Alpha777 coin roulette rocket", tier 2, 6.68 | tier 3, 7.68 |

### Id 9: The Hatchery (High Sproto). Story "Smoke Signal", 355 HP, cadence 1.27.

| | P1 | P2 |
|---|---|---|
| Vehicle | Incubator Crane | Brood Crawler ("Catalog Lab") |
| Proj | amber egg capsule / lime spore jet / lavender-green spore burst / brood pod | amber egg pod / lime seed dart / honeycomb shell burst / honeycomb brood capsule |
| Trials | Pods hatch at 300 (`hatch-timer` hazard, windup 75) | Brood tick at `%300===60` from 660 (windup 75); spore pressure |
| Story moves | crossfire, bankShot, sweep, fan, rush, ripple, needleFall, comet, floorSaw, frostRotor, ceilingSweep ("Broodwake") | eruption, lanternShower, arenaHazard, skimmer, eyeShot, hammer, minefall, starCross, meteorFall, ceilingSweep, shieldPulse |
| Density | "High Sproto egg spore seedpod", tier 3, 7.06 | tier 4, 8.06 |

### Id 10: Verse Gate (Bot Sales). Story "Final Pitch", 365 HP, cadence 1.30. Archetype 3.

| | P1 | P2 |
|---|---|---|
| Vehicle | Sales Carrier | Orbital Showroom ("Beyond the Dimensional Sea") |
| Proj | crimson plasma bolt / ruby sales-token disc / gold refraction-shard spray / armored thruster capsule | segmented crimson ray / ruby hub shard / burgundy energy cartridge / spiked energy core |
| Trials | Rift fronts (dash); drone volley at `%300===120` after 600 (windup 75) | Side volley at `%360===60`; returning rift at `%600===60` (windup 90) |
| Story moves | fan, splitArc, crossfire, ricochet, drop, eyeShot, comet, starCross, hammer, prismRicochet, ceilingSweep ("Showroom Supernova") | rift (columns i×6, `sound(380,65)`), crescentArc, arenaHazard (gem laser: charge 22, fire 46, end 64; wrapped at hooks:83), slabGates, needleFall, ripple, floorSaw, minefall, hourglassDrop, ceilingSweep, shieldPulse |
| Density | "Bot Sales bothead hologram capsule", tier 3, 7.18 | tier 4, 8.18 |

### Id 11: Rooftop Breakaway (Goldie). Story chase, single phase.

| | P1 (Story chase; Trials P1) | P2 (Trials only) |
|---|---|---|
| Vehicle | Pursuit Jetpack | Intercept Glider |
| Proj | gold-navy tracer capsule / blue ion streak / engine flare / mini rocket | golden pulse capsule / gold-nacelle rocket / blue ion beam / interceptor capsule |
| Story chase | `CHASE_ATTACKS` `game.js:19`, cycle 172: JETPACK BOLTS (prism) at 45, 56; ARC BOMBS (pumpkin) at 45, 64; PLASMA COMETS (comet) at 45, 60. Sound near `game.js:2374`. Pose at 3347–3356: col 0 at first−24, col 1 at first−10, col 2 for 7 ticks per shot, col 3 until last+16. Bolt charge glow at 3335. | n/a in Story |
| Trials | Aimed burst every 360-tick cycle (windup 75); dash crossing | Cutoff aimed shot after 600; returning burst at `%540`; final crossing |
| Density | "Goldie goldbar rocket", tier 3, 7.30 | n/a |
| Death | Chase finish (`CHASE_FINISH`); no boss KO in Story | Trials `clear` |

### Id 12: Codebreak Ascent (Bitcoin Sheriff). Story climb, then arena.

| | P1 climb | P2 arena ("Summit Lockdown") |
|---|---|---|
| Vehicle | Warrant Rig mecha (thrusters) | Siege mecha |
| Proj | brass sheriff round / shoulder-pod warning capsule / sheriff-badge pulse / shoulder rocket | brass rotary slug / sheriff-badge stun pulse / blue-white stun lance / lockdown capsule |
| Story attacks (`CODE_SHOTS` `codebreak.js:6–23`; pose `codebreak.js:490–501`) | Shoulder missiles 42, 57; dorsal railguns 52; rotary cannon 39, 46, 53, 60, 67; plasma cannon 52; chest emitter 58. Climb order [0,2,5,1,3,6], adding 7 and 8 in sections 2 and 3. Cycle 230 minus a health factor. | Vertical ion laser 69; horizontal heat laser 69; twin ion sweep 69; twin heat sweep 69. Beam warning 48, duration 24, sweep 94. Arena indices 0–6, cycle 151 minus a health factor. |
| Trials | Warrant drop at `%180===150` (windup 75); upper crossing dash | Scanner at `(t-90)%360===0` (windup 75) |
| Transition | `b.shift` 1→80 (sound near `codebreak.js:363`), then `startCodebreakArena`; clock `80-boss.shift` | |
| Death | | `b.wreck` 1→115 (sound near `codebreak.js:376`), then `clearLevel` |
| Density | "Bitcoin Sheriff badge bullet", tier 4, 7.68 | 8.06 |

## 6. Recommendations for the audio implementation

1. **Story.** Add one browser-only presentation script that wraps the following, preserving `this` and arguments as `boss-presentation-hooks.js` does:
   - `startMove`, which fires a tell whoosh or charge keyed by `(id, phase, row)`;
   - `fire`, the release sound, keyed by `(id, phase, variant, shape)` and deduplicated per frame because several move ticks can run in one frame;
   - `hitBoss`, the hit sound, with an armor or weak-spot variant;
   - `startStageShift`, the riser, timed to `storyTransition.position()` over the 5 s clip;
   - `enterPhaseTwo`, the intense theme stinger plus `music.phase(2)`;
   - `defeatBoss`, the death sequence over 108 ticks;
   - `updateLegacyDensity`, barrage start and end.

   Do not add calls inside `game.js` sim functions. If a `sound()` voice is changed, change it only through `story-audio.js` `VOICES`.
2. **Frame sync.** Drive firing sounds from the same functions the renderer uses. Call `ArcadeBossSheets.legacyPose`, `releasePose` or `attackPose` per rendered frame and trigger when `column` changes to 2 (ids 1–13) or `frame` reaches 8 (Sprotel). This keeps sound locked to the muzzle frame even when the clock rate is above 1.
3. **Trials.** Hook after `stepTrials` (`rework.js:226–231`):
   - read `w.events` for `phase`, `clear`, `loss`, `targetHit`, `counter` and `hit`;
   - read the launch queue `projectileHitsTrial` fills for releases;
   - use hazard birth with `windup>0` for tells.
4. **Gaps to cover:**
   - Sprotel has no transition clip, so a riser is needed without picture.
   - There is no Trials boss hurt flash, so the hit sound is the only feedback.
   - Story weapon rows cycle by move order, not move type, so key sounds by row, not by move name.
   - `sound()` is muted globally at `phaseShift===STAGE_BLAST` and codebreak `shift===1`. A new riser must not depend on `sound()` at those ticks.
5. **Manifests.** `art/rework/bosses/*/manifest.js` files are planning-only, with 0 clips produced. Do not count them as delivered animation or target them for audio.
