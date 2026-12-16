# Sproto Arcade: sound architecture

Status: describes the code as built on branch `claude/audio-immersive-sound-8c7e47` (integration commit `7a02d7d` plus the AUDIO_SPEC §9 alignment pass that followed). It started as the step B plan; sections that described plans which were not built have been rewritten or removed. Inputs: `~/games/audio-overhaul/AUDIO_SPEC.md` (§2–§9), `~/games/audio-overhaul/ARCHITECTURE_REVIEW.md` (Sproto-Arcade section), `AGENTS.md`, `docs/audio/SOUND_QA.md` (cited as QA-n §m). The sound map (`docs/audio/SOUND_MAP.md`, `audio/sound_manifest.json`) owns the sound **ids**; this document owns the **runtime**. Where the two disagree, `qa/audio-coverage.test.cjs` reports it. Departures from AUDIO_SPEC §9 are in §10; spec items not built yet are in §11.

---

## 1. Before and after (summary of SOUND_QA)

| Before (SOUND_QA) | Now |
|---|---|
| Story played 26 synth voices and 4 shared synth loops for 14 levels; Trials had one 0.12 s beep on its own AudioContext, straight to `destination` | One engine (`sound-engine.js`) per page, one AudioContext, every path through the mixer and master limiter. 28 recorded music loops (menu, 13 boss P1/P2 pairs, rooftop chase, Codebreak climb and siege), 21 UI sounds and a 4-sound shared pack. The synth voices remain as the fallback |
| One compressor (−10 dB, ratio 8, 30 dB knee) shared by music and SFX | Separate buses; master limiter at the §9 values; a light glue compressor on the sfx bus only (§4.4) |
| `noise()` clicked | 3 ms attack ramp in `story-audio.js` |
| game.js fallback oscillator and rework.js `tone()` bypassed the limiter | `tone()` goes through the engine or the facade's ui bus; game.js's fallback is unreachable on both pages (§10, item 3) |
| No variation, voice limits, priority or panning | Variants, pitch and gain jitter, per-id/group/global caps with priority stealing, 2D panning (§4.6–§4.7) |
| Context made only in the Start click; no resume retry; gamepad start could stay silent; no `visibilitychange` | Capture-phase gesture unlock, resume on every gesture, focus, pageshow and statechange, a gamepad button poll and an on-screen hint, a hidden-tab fade and suspend (§4.3) |
| No menu music, boss intro, phase riser, victory, defeat or low-health state; `music.phase(2)` cut mid-bar | Music director with those states, bar-quantised changes and a P1→P2 crossfade that keeps the play position (§6) |
| About 21 boss moves, barrages, pickups, landing, footsteps, menus and UI were silent | Hooks emit events for all of them (§5). Most of their sounds are still `pending` (§11) |
| No ambience bus | Ambience bus and director bed/emitter tables exist; no ambience file is generated yet (§7, §11) |
| Only a master slider | Master, Music and Effects sliders, mute, cross-tab sync (§4.10) |
| file:// blocks fetch/XHR | Base64 audio inside classic-script packs, injected with `<script>` (§3) |

---

## 2. Hard constraints (still in force)

### 2.1 Determinism boundary: the server simulation
`tools/build-server-sim.mjs` builds `dist/arcade-sim.server.js` from these inputs:

| Role | Files |
|---|---|
| `SOURCES` (load order) | `density-attacks.js`, `phase-powerups.js`, `sprite-hitboxes.js`, `levels.js`, `arena-effects.js`, `codebreak.js`, `game.js` |
| Prelude | `runtime/story/sim-math.js`, `runtime/story/replay.js` |
| Entry | `runtime/story/server-entry.js`. It stubs `sound`, `refreshHud`, `showLevelControls`, `announce`, `setOverlay`, `clearLevel` and defines `ui` / `gameScreen` |

`ARCADE_SIM_VERSION` is the sha256 of the bundle body. The audio work edits none of the `SOURCES` files; `game.js` is unchanged.

Rules the audio code follows:
1. Every existing `sound(...)` call stays byte-identical. No `sound()` call was added or removed.
2. No new call goes into an extracted function. All new audio is driven from browser-only files that wrap globals, diff state after the call, or receive the browser-only callbacks (`setOverlay`, `announce`, `ArcadeDialogue.*`, `ArcadeAudio.*`).
3. `ARCADE_SIM_VERSION` does not change: `node tools/build-server-sim.mjs --check` and `tools/check-server-bundle.mjs` stay green; `dist/arcade-sim.server.js` and `runtime/story/sim-version.js` are untouched.
4. Story replay goldens are unchanged (`qa/server-sim-goldens.mjs` with and without `--collision-disabled`; `qa/replay-golden-browser.mjs`). Every hook only reads: it never writes simulation state, never calls `cosmeticRandom`, `puff`, `startMove` or another simulation function, and never changes a return value or a throw.
5. `game.js` is not edited, so its `?v=` key does not change.
6. Trials (`runtime/core/world.js`, `runtime/weapons/*`, `stages/*`) is reproducible from its seed and its stage tests count `world.events`. No audio code runs inside `world.step` or a stage `update`; `world` is read only from outside.

### 2.2 Audio is never authoritative
- Nothing in the game awaits, branches on, or is gated by audio (`whenReady`, `begin`, lockstep `net.ready`, `world.step`). Pack loading never delays Start.
- Audio errors are caught inside the audio files. Every wrapper calls the original outside its try/catch, so the original's return value and throw pass through untouched.
- Online co-op: each peer plays its own audio. Nothing about audio crosses the network.
- Gameplay never reads the audio clock; the director follows game events, never the reverse.

### 2.3 file:// with classic scripts
- No fetch, XHR, ES modules, dynamic import or `<audio>` in the audio runtime files (checked by `qa/audio-engine.test.cjs`).
- Decoded audio comes only from base64 strings inside classic `.js` files, injected with a `<script>` element.
- `qa/audio-file-browser.mjs` opens the pages over real `file://` without `--allow-file-access-from-files`.

### 2.4 Existing contracts that must keep passing unchanged
- `runtime/fixtures/story-audio.test.js`: `ArcadeAudio.levelTracks` has all 14 level ids, and `tracks[levelTracks[14]]===tracks[levelTracks[2]]==='vault'`. It runs `story-audio.js` alone in a bare vm, without the engine.
- `qa/story-results-browser.mjs`: `typeof audio==='undefined'` before the first click; after Start `audio.state==='running'`, `music.playing==='harbour'`, `form===1`, `ducked===false`, `voices.length>=12`, `tracks.length===4`; `sound()` plays every voice key plus `'555:140'`; after `refreshHud()` with `boss.phase=2`, `music.form===2` synchronously; with a suspended Proxy context, `music.playing===null` before `resume()` and `'harbour'` after; pause sets `music.ducked===true`; `sproto-arcade-audio-v1` deep-equals `{volume,muted}`.
- `qa/story-hud-browser.mjs`: `feedbackPause` sets `ducked` true and `feedbackResume` sets it false.
- `qa/pixel-bar-browser.mjs`: `#pb-level`, `#pb-mute`, `[data-action=quieter|louder|mute]` behave as before.
- `runtime/fixtures/crash-guard.test.js`: every local `src="X?v=<hex>"` matches sha256[0:12].

---

## 3. Delivery and loading

### 3.1 Files

| Path | What | Ships in `dist/` |
|---|---|---|
| `audio/sound_manifest.json` | Spec §7 manifest: 435 entries (ids, bus, group, files, variants, loop, priority, maxInstances, gainDb, pitchJitter, scope, triggers, status; optional hitAt, duck, legacyKey, directorTriggers, source, pending) | no |
| `audio/{music,sfx,ui}/<key>.ogg`, `.m4a`, `.report.json` | Processed sources (`process-audio.mjs`) and their reports (tempo, duration, loudness, `m4aLoop`). `audio/ambience/` is empty | no |
| `audio/packs/index.js` | Generated `window.ArcadeSoundIndex` | yes (page `<script>`) |
| `audio/packs/<scope-file>[.p2][.<n>].<ogg\|m4a>.js` | Generated packs, e.g. `boot.ogg.js`, `encounter-marina.m4a.js`, `encounter-marina.p2.ogg.js` | yes (listed from the index) |

Packs are committed, so a plain checkout plays from `index.html` or `legacy.html` on file://.

**Current sizes:** 435 sounds are packed (28 music, the UI set, the shared pack, the stingers, the generated player, boss-common and per-boss SFX, and the ambience beds and one-shots). One format's packs total 44.95 MB (ogg) or 62.65 MB (m4a); the boot packs are 1.67 MB (ogg) and 2.19 MB (m4a), `combat` 1.42 MB (ogg) and 2.27 MB (m4a), and the largest pack is `encounter-marina` at 2.75 MB (m4a). Boot holds only what the menu needs: put any sound that plays in a fight in `combat` or an `encounter:<slug>` scope. Run `node qa/build-budget.mjs .` for exact current numbers.

### 3.2 `tools/build-audio-packs.mjs` (Node, no ffmpeg)
It wraps already-encoded files; it never re-encodes.

```
node tools/build-audio-packs.mjs                  # write audio/packs/* and delete stale packs
node tools/build-audio-packs.mjs --check          # rebuild in memory; exit 1 if any committed byte differs (run-all)
node tools/build-audio-packs.mjs --extract <dir>  # write the committed packs' audio back out as files
```

1. Reads the manifest and scans `audio/{music,ambience,sfx,ui}`. Entries with status `synth`, or with no processed file on disk, are skipped (the engine falls back). A file that exists in only one format is an error. Processed files the manifest does not name are still packed (extra variants join their id; new ids get metadata guessed from folder and name).
2. Normalises each scope: `encounter:<id>`, `encounter:<slug>`, `level:`/`boss:` prefixes all become `encounter:<slug>`; `boot`, `trials` and `combat` stay; anything else is guessed from the id.
3. Splits each encounter scope into part 0 (everything else) and `.p2` (music loops ending `_p2` or `_siege`, and ambience loops whose triggers all end in `.p2`). A part over 6 MB splits again (`.2`, `.3`).
4. Writes one pack per part and format, deterministic (sorted keys, LF, no timestamps):
   ```js
   /* Generated by tools/build-audio-packs.mjs from audio/sound_manifest.json. Do not edit. */
   window.ArcadeSoundPacks&&window.ArcadeSoundPacks.register("encounter:marina","ogg",{"<key>":"<base64>",...});
   ```
5. Writes `audio/packs/index.js` (`window.ArcadeSoundIndex`): `version` (12 hex of sha256 over all part hashes), `formats` (mime strings), `sounds`, `triggers` (trigger → ids, manifest order), `scopes` (`parts[{name, ids, ogg:{file,hash,bytes}, m4a:{…}}]`; `hash` = sha256[0:12] of the pack file).
   Each `sounds` entry carries: `bus`, `group`, `variants`, `loop`, `priority` (default by group: boss 90, player 70, enemy 50, world 30, ui 10), `maxInstances` (default 1 for loops, 4 otherwise), `gainDb`, `pitchJitter` (default 0 for loops, 0.03 otherwise), `scope`, tempo (`bpm`, `beatsPerBar`, `bars`, from the manifest or else the file's report), `hitAt`, `loopStart`/`loopEnd`, `loopByFormat`, `duck` (only `"impact"` or `"stinger"` are copied), `duration`, `files`.
   For a loop whose report has `m4aLoop` (§6.1): `loopStart 0`, `loopEnd = loopSamples/sampleRate`, `duration` from the same, `loopByFormat.m4a = {loopStart: preroll/sampleRate, loopEnd: (preroll+loopSamples)/sampleRate}`.

### 3.3 Format choice at runtime (one format only)
`ArcadeSound.packs.format` is decided once at engine load, before any pack is requested:
1. `document.createElement('audio').canPlayType(formats.ogg)` non-empty → candidate `ogg`, else `m4a`.
2. **Probe** (ogg only): decode a 178-byte, 20 ms Opus file embedded in `sound-engine.js` with `new OfflineAudioContext(1,48000,48000)` (no gesture needed). Rejection → `m4a`. The loader waits for the probe, at most 2 s.
3. **Late failure:** if a real ogg decode fails before any ogg decode has succeeded, the engine switches to `m4a` for the session, drops the ogg base64 and re-requests every wanted scope.

Only the chosen format's packs are injected.

### 3.4 Scopes and when they load

| Scope | Contents today | Requested by | Priority |
|---|---|---|---|
| `boot` | What the menu needs: UI sounds, `mus_menu_cabinet`, its bed `amb_menu_bar` and the power-on sting `sting_opening` | The engine itself, after `load` plus `requestIdleCallback({timeout:3000})` (`setTimeout(1500)` without it) | 2 |
| `combat` | Every player SFX (`sfx_player_*`, weapons, pickups, the shared low-health heartbeat), the shared boss and impact SFX (the "Boss common" section of `SOUND_MAP.md`: boss hits, death, columns, `sfx_impact_*`), plus the UFO flight engine loop `sfx_player_ufo_engine` (flight in any non-naval stage but 7), every sting but `sting_opening` (boss intro, level start, victory, defeat, retry, new record, unlock, relic, campaign end), the barrage warning and all-clear cues, and the shared pack's riser, phase hit and boss-intro impact. Story wants the selected level's encounter from the title screen and Trials at stage load, so these are loaded before any fight | The engine, whenever any `encounter:<slug>` is wanted, at that encounter's priority (so 1 for the current one, 4 for a prefetch). Kept out of `boot` to hold the boot budget (§3.5) | same as the encounter |
| `trials` | Nothing generated, so no pack exists | `trials-audio.js` after load + idle, and at each Trials run start (a no-op today) | 3 |
| `encounter:<slug>` | Part 0: the P1 theme (or chase, or climb); part `.p2`: the P2 or siege theme. Beds and boss SFX join when generated | Story: `begin()`, the director's `run.start`, `prefetchLevel(levelIndex)`, `refreshTitleReadiness()` in title or won mode. Trials: each run start | 1 (part `.p2`: +0.5) |
| next encounter | As above | Story: `prefetchLevel(next)`. Trials: the next stage in the `#stage` list | 4 |

**Loader** (`pump()`):
- One injection at a time, lowest priority number first. Priority ≥ 4 waits until 10 s after the last priority ≤ 1 request.
- `s=document.createElement('script'); s.async=true; s.src=file+'?v='+part.hash; head.appendChild(s)`. The pack calls `ArcadeSoundPacks.register(scope, fmt, map)`, which stores the base64 strings and marks every part whose keys are all present as loaded; part 0 resolves `onReady(scope)`. The element is removed after load.
- `onerror`: retry once after 5 s, then the part is `failed` for the session. A script that loads but registers nothing (wrong format) is `failed` too.

**Decode on demand** (`atob` → bytes → `decodeAudioData`, promise and callback forms):
- Part 0 of every scope wanted at priority ≤ 3 is decoded once it is registered and a context exists.
- Other parts decode only through `packs.decode(ids)`: the director asks for the entry theme and bed at `run.start`, the P2 theme and bed 45 s into P1, at `boss.section ≥ 1` and at `phase.shift.start`.
- `play()`/`emit()` of an id with data but no buffer starts its decode and returns null (that call is silent).
- Base64 strings are kept after decoding, so an evicted buffer can be decoded again.

**Memory:** decoded PCM is capped at 128 MB, or 96 MB when `navigator.deviceMemory <= 4` or on iOS (iPhone/iPad/iPod UA, or a touch Mac). LRU eviction never removes a buffer a live voice plays, nor one in `boot`, `trials` or a scope wanted at priority ≤ 3 (`combat` is, once an encounter has been current). The base64 strings come on top.

**Release:** `packs.release(scope)` drops the scope's base64 and its idle buffers (a playing buffer goes later, by LRU). `boot`, `trials` and `combat` are never released. Callers: Story `releaseLevelArt(keep)` (every encounter not in `keep`) and `returnToTitle()` (every encounter but the selected level); Trials at each run start (every encounter but the current and next).

**Startup never waits:** no pack loads before `load` plus idle, and a missing buffer means fall back (§4.9), never wait.

### 3.5 `tools/build-web.mjs`, budget and cache keys
- `audio/packs/index.js` is a page `<script>`, so build-web copies it. Packs are injected lazily, so `staticFiles()` adds every part of both formats from `audioPackParts(root)` (exported by `qa/build-budget.mjs`) and throws if the index names a pack the checkout lacks.
- Raw `.ogg`/`.m4a` sources never ship: build-web throws if the crawl requests one, and `qa/build-budget.mjs` fails on any raw audio in `dist/`.
- Budget (`qa/build-budget.mjs`, new; there was no audio allowance before): each pack ≤ 6 MB, the boot packs ≤ 2.5 MB per format, one format's packs ≤ 80 MB. Without a `dist/` it checks the committed packs.
- Cache keys: the pages reference `audio/packs/index.js?v=<sha12>`, maintained by `node tools/refresh-script-keys.mjs`. Each pack URL is `file+'?v='+part.hash` from the index, so any pack change changes the index bytes and therefore its `?v=`. `qa/audio-coverage.test.cjs` checks every `part.hash` and byte count against its file.

---

## 4. Engine

### 4.1 Files and load order

| File | Global | Role |
|---|---|---|
| `audio/packs/index.js` | `ArcadeSoundIndex` | Generated index (§3.2) |
| `sound-engine.js` | `ArcadeSound`, `ArcadeSoundPacks` | Context, mixer, voices, packs, settings sliders |
| `music-director.js` | `ArcadeMusicDirector` (factory), installs `ArcadeSound.director` | Music state machine (§6) |
| `story-audio.js` | `ArcadeAudio` | Compatibility facade, master volume/mute, synth voices and synth sequencer (fallback) |
| `audio-hooks.js` | `ArcadeAudioHooks` | Story hooks (legacy.html only) |
| `trials-audio.js` | `ArcadeTrialsAudio` | Trials hooks (index.html only) |
| `ui-audio.js` | `ArcadeUiAudio` | Menu and UI sounds, controller hint (both pages) |

Load order:
- **legacy.html:** `story-par.js` → `audio/packs/index.js` → `sound-engine.js` → `music-director.js` → `story-audio.js` → `phase-powerups.js` … `game.js` → `story-dialogue.js` → `boss-presentation-hooks.js` → `audio-hooks.js` → `feedback-link.js` … `pixel-bar.js` → `gamepad.js` → `ui-audio.js` (last).
- **index.html:** `moonkeep-jet.js` → `audio/packs/index.js` → `sound-engine.js` → `music-director.js` → `story-audio.js` → `rework.js` → `trials-audio.js` → `hub-config.js` … `pixel-bar.js` → `gamepad.js` → `ui-audio.js` (last).

`story-audio.js` stays separate from the engine because `story-audio.test.js` loads it alone in a vm, the engine and director must be testable in Node with a fake context, and the synth fallback must survive a missing or failing engine.

### 4.2 The `ArcadeAudio` facade (story-audio.js)

| Caller | Call |
|---|---|
| game.js:641 `sound()` | `ArcadeAudio?.sfx(audio,freq,end,length,volume)`; false means game.js plays its own oscillator |
| game.js:853, 859 | `ArcadeAudio?.music.start(audio,levelId,phase)`; `ArcadeAudio?.music.playing` |
| game.js:880 (every tick while `boss.phase===2`) | `ArcadeAudio?.music.phase(2)` |
| game.js:772 `setOverlay`; 3594/3600 feedback pause | `ArcadeAudio?.music.duck(bool)` |
| game.js:3628 `returnToTitle` | `ArcadeAudio?.music.stop?.()` |
| game.js:3694-3703, pixel-bar.js | `volume`, `muted`, `setVolume(v)`, `setMuted(b)`, `onChange(fn)` |
| rework.js:19 `tone()` | `muted`, `volume`, `beep(hz)` |
| tests | `voices` (26 keys), `tracks` (4 names), `levelTracks`, `music.playing/form/ducked` |

Semantics with the engine loaded:
- `sfx(audio,f,e,l,v)`: `ArcadeSound.adopt(audio)` and attach to the engine's context and buses. If the context is not running, return true (drop) when `audio` is a different context than the engine's, else false (game.js then returns early because its context is not running either). Else if `ArcadeSound.legacy(f+':'+e,l,v)` returns true, done. Else play the synth voice (`VOICES`, or the original triangle sweep for unlisted keys) on `sfx.legacy` with ±3% pitch jitter from a private RNG, and return true.
- `music.start(audio,id,phase)`: `director.event('run.start',{mode:'story',levelId:id,phase})`. A pending `retry` hint (§5.2) turns it into a retry.
- `music.phase(2)`: `director.event('phase.two.start')`; the director sets `form=2` synchronously. Idempotent.
- `music.duck(on)`: sets `ducked` synchronously, then `director.event('pause',{on})`.
- `music.stop()`: `director.event('stop')` and stops the synth sequencer.
- `music.playing` / `form`: from `director.legacy` (the legacy track name of the running level, `null` in menu; `form` 1 or 2, ids 11 and 12 start at 2). `ducked` is the facade's own flag.
- `beep(hz,length=.12,volume=.05)`: a sine on the engine's `ui` bus; false when there is no engine or no context yet.
- Volume and mute: stored in `sproto-arcade-audio-v1` exactly `{volume,muted}`. `pushMaster` sends the engine both `setMuted(muted)` and `masterLevel(volume)` (raw volume; mute is not folded into level 0), so an unmute here also clears the engine's own stored mute. An engine without `setMuted` gets `masterLevel(muted?0:volume)`.

Without the engine (bare vm, or the engine failed) the facade runs as before on its own graph. If the engine exists but its graph failed to build, the facade also builds its own graph on the shared context (§10, item 4).

### 4.3 AudioContext lifecycle (one context per page)
- **Gesture listeners:** `pointerdown`, `keydown`, `touchend`, `click` on `window`, capture phase, passive, never removed. A gesture calls `unlock()` whenever there is no context, its state is not `running`, or master is faded for a hidden tab.
- **`unlock()`:** creates `new (AudioContext||webkitAudioContext)({latencyHint:'interactive'})` (then without options; failures are caught and the page runs silent or synth-only), builds the graph, plays a 1-sample silent buffer through master (iOS), and calls `resume()`.
- **Other resume paths:** `statechange` to any state but `running`/`closed` while visible tries `resume()` at most once a second; `focus` and `pageshow` resume (or undo the hidden fade).
- **Gamepad:** a 100 ms `navigator.getGamepads()` poll runs while there is no running context (or master is hidden-faded) and the page is visible; any pressed button (or value > 0.5) calls `unlock()`. The poll stops once the context runs and restarts when it stops running. `ui-audio.js` shows the controller hint (§4.10).
- **Bridge to game.js's `audio`:** `audio-hooks.js` registers `ArcadeSound.onContext(ctx=>{if(ctx&&!audio)audio=ctx;})`. The engine's capture listener runs before game.js's Start handler, so `if (!audio && window.AudioContext)` (game.js:3764) finds the shared context. Synthetic `$('start').click()` from gamepad.js also passes through capture. `typeof audio` stays `'undefined'` until the first gesture.
- **`adopt(ctx)`:** if the engine has no context yet it adopts the given one (the case where game.js made it first); otherwise it ignores it.
- **Trials:** `rework.js` no longer has a context; `tone()` uses the engine or `ArcadeAudio.beep`.
- **Tab hidden:** master fades to 0 over 50 ms; 60 ms later, if still hidden and running, the context is suspended (`state` reports `suspended`). A 25 ms tick interval runs while hidden. **Visible:** resume, master fades back over 150 ms, the interval stops. Only master is touched, so a pause duck stays as the game set it.
- `navigator.audioSession` is never touched, so the iOS silent switch is respected.

### 4.4 Bus graph and mixer table
```
voice ─► gain ─► [StereoPanner] ─► group/bus node
music:    loops + music.synth ─► music.loops ─┐
          stingers (one-shots, bus music) ────┴► music (−6 dB) ─► music.filter (lowpass, director) ─► music.lowpass (keyed)
          ─► music.shelf (high-shelf 2.5 kHz) ─► music.level (director dB) ─► music.duck ─► music.user (Music slider) ─► master
ambience: beds + emitters ─► ambience (−3 dB) ─► amb.level ─► amb.duck ─► amb.user (Effects slider) ─► master
sfx:      sfx.<group> ─► sfx.<group>.duck ─► sfx (0 dB) ─► sfx.duck ─► sfx.glue ─► sfx.user (Effects slider) ─► master
          groups: player, enemy, boss, world, legacy (gain 1.5, synth voices only)
ui:       ui (−6 dB) ─► master                    (never ducked)
master (user volume, v²) ─► limiter ─► destination
```
Nothing else connects to `ctx.destination` (checked by `qa/audio-engine.test.cjs` graph walk and `qa/audio-hooks-routing.test.cjs`).

All tunable numbers are in one frozen table, `MIX` (exposed as `ArcadeSound.config`):

| Key | Value |
|---|---|
| `busDb` | music −6, ambience −3, sfx 0, ui −6 (starting values, not tuned by ear) |
| `legacyGain` | 1.5 (sfx.legacy keeps the old synth mix) |
| `limiter` | threshold −6 dB, knee 0, ratio 8, attack 3 ms, release 250 ms |
| `glue` (sfx bus) | threshold −14 dB, knee 6, ratio 3, attack 5 ms, release 120 ms |
| `musicFilterHz` / `musicShelfHz` | 20000 (filters open) / 2500 |
| `ducks` | §4.5 |
| `duckLookahead`, `lowpassRamp` | 0.05 s, 0.08 s |
| `maxInstances` | 4 per id (unless the index says otherwise) |
| `groupCaps` | boss 10, player 8, enemy 8, world 6, ui 4, emitter 4, bed 2, music 2 (loops), sting 2 (music one-shots) |
| `globalCap` | 32 desktop, 24 mobile |
| `priority` | boss 90, player 70, enemy 50, world 30, ui 10 |
| `stealFade` | 15 ms |
| `minGapMs`, `coalesceBumpDb`, `coalesceMaxBumps` | 25 ms, +1.5 dB, 2 |
| `frameBudget`, `ticksWithoutFrame`, `budgetWindowMs` | 24 starts, 8 ticks, 50 ms |
| `jitter` | pitch ±0.03, ±0.06 for ids matching `footstep\|_impact\|_hit`; gain ±1.5 dB |
| `panMax`, `viewWidth` | 0.6, 1280 |
| `decodedBudgetMB`, `lowMemoryGB` | 128 normal, 96 low; low when `deviceMemory <= 4` or iOS |
| `sliderCurve` | 2 (gain = v²) |
| `tickMs`, `gamepadPollMs` | 25, 100 |
| `hiddenFade`, `hiddenSuspendMs`, `showFade`, `autoResumeMs` | 0.05 s, 60 ms, 0.15 s, 1000 ms |
| `resolveCacheMax`, `audioLogMax` | 2048, 2000 |

There is no voice bus: the game has no voice lines.

### 4.5 Ducks and the keyed low-pass
Ducks are keyed: on each target node the deepest active duck wins; they never multiply or overwrite. A timed duck's release is scheduled at the exact end of its hold.

| Kind | Targets (dB) | Attack / hold / release | Raised by |
|---|---|---|---|
| `impact` | music.duck −4 | 30 ms / 250 ms / 300 ms | `play()` of an id with manifest `duck:"impact"` (today: riser, phase hit, intro impact), at the moment `play()` is called |
| `voice` | music.duck −6 | 30 ms / sound length / 300 ms | `duck:"voice"` ids (none) |
| `stinger` | music.loops −8 | 50 ms / held for the stinger / 500 ms | the director (§6.2); stingers play beside the loops |
| `finalBlow` | music.duck −30, amb.duck −30, sfx.player/enemy/world/legacy −12 (sfx.boss and ui spared) | 10 ms / 220 ms / 300 ms | the director on `boss.defeat` |
| `pause` | music.duck −8, amb.duck −10, plus low-pass key `pause` at 900 Hz | 80 ms / held / 80 ms | the director while paused in a run |
| `sound` | music.duck at the object's `db` (default −4) | 30 ms / `holdMs` (default 250) / 300 ms | `duck:{db,holdMs}` ids (none; see §10 item 11) |

`duck(kind, on, {hold|holdMs, db})`; any falsy `on` releases.

**Keyed music low-pass** (`lowpass(key, hz|null, {ramp})`, node `music.lowpass`): the lowest active frequency wins, `null` clears the key, ramps are exponential (default 80 ms). Keys in use: `pause` (900 Hz), `lowHealth` (1200 Hz), `phaseShift` (500 Hz). The director's own `music.filter` stays available beside it (used only with an engine that has no `lowpass`).

### 4.6 Voices, priority and variation
- **`admit()`** picks victims first and stops them (15 ms fade) only after the new voice has started; if the new voice is refused, the chosen victims keep playing. Three caps in order:
  1. per id: `maxInstances` (default 4); the victim is that id's oldest instance;
  2. per group (`groupCaps`, key from bus and group: music loops `music`, music one-shots `sting`, ambience loops `bed`, ambience one-shots `emitter`, `ui`, else the sfx group with unknown groups as `world`): the lowest-priority voice with priority ≤ the new one, then the oldest;
  3. global (`globalCap`): the same rule, but loops are never stolen.
  When a cap is full and nothing may be stolen, the new voice is refused.
- **Priority:** `opts.priority`, else the index `priority`, else `MIX.priority[group]`, else 50.
- **Repeat gap (`minGapMs`):** a one-shot of the same id started within `minGapMs` (index value, else 25 ms) of the last one, while that one still plays and neither is scheduled (`at`/`delay`), is not restarted: the running voice gets +1.5 dB (at most twice) and is returned.
- **Per-frame budget:** at most 24 one-shot starts per animation frame; when more than 8 simulation ticks pass without a frame (`ArcadeSound.simTick()`, called by `audio-hooks.js` after every `update()`), one-shots are refused until the next frame. The window also resets after 50 ms of wall time. Loops and `noBudget` plays are exempt. `legacy()` counts toward it, and when over budget returns true, so the synth is swallowed too.
- **Variants:** a random decoded variant other than the last one played (the last repeats only when it is the only decoded one).
- **Jitter:** one-shots off the music bus get `playbackRate` × (1 ± jitter) (manifest `pitchJitter` first, else ±0.06 for impact/footstep/hit ids, else ±0.03) and ±1.5 dB gain (`gainJitter:false` disables it; the director uses that for its hits). The RNG is the engine's own xorshift32, never `Math.random`.
- **Loop points** (`loopPoints`): `info.loopByFormat[fmt]` for the format the buffer was decoded from, else `loopStart`/`loopEnd`, else `bars` × bar with an AAC lead of up to 60 ms, else the whole buffer. A loop offset wraps inside the loop region.
- **Voices are not pooled:** each play makes a source, a gain and maybe a panner, disconnected when the source ends (§10.2).
- **Synth voices** (story-audio.js) get ±3% pitch jitter; `noise()` has a 3 ms attack.

### 4.7 Panning (2D)
`StereoPannerNode` (an equal-power `PannerNode` on old Safari) when the call passes `pan` or `x`. Music, UI and ambience beds are never panned.
- `panFor(x, viewLeft=0, viewWidth=1280) = clamp(((x-viewLeft)/viewWidth)*2-1, -1, 1) × 0.6`.
- Story passes screen x (`viewLeft` 0). Trials passes `viewLeft = world.camera.x`, `viewWidth 1280`. Director ambience emitters use a random pan within ±0.5.
- No pan automation over time (§11).

### 4.8 Public API
```js
window.ArcadeSound = {
  __engine: true,
  context(),                 // the AudioContext or null
  unlock(),                  // gesture path (installed automatically)
  adopt(ctx),                // adopt a context if none yet; returns the engine's
  onContext(fn),             // fn(ctx) now or when made; returns unsubscribe
  state,                     // 'none' | ctx.state | 'suspended' while hidden-suspended
  now(),                     // ctx.currentTime or 0
  bus(name),                 // node or null: master, limiter, music, music.loops, music.synth, music.filter,
                             // music.lowpass, music.shelf, music.level, music.duck, music.user, ambience,
                             // amb.level, amb.duck, amb.user, sfx, sfx.<group>, sfx.<group>.duck, sfx.duck,
                             // sfx.glue, sfx.user, ui
  play(id, opts),            // Voice|null. opts: at, delay, offset, loop, gainDb, rate, pitchJitter,
                             // gainJitter, pan, x, viewLeft, viewWidth, fadeIn, bus, priority, noBudget
  emit(event, opts),         // trigger resolution (§5.5), then play(first decoded id); null if none
  has(id),                   // a decoded buffer exists
  stop(voiceOrId, {fade=.05}),
  legacy(key, length, volume),   // from ArcadeAudio.sfx: resolver -> emit; false -> synth
  setLegacyResolver(fn),     // fn(key) -> {event, x?, delay?, gainDb?} | null (audio-hooks.js)
  duck(kind, on=true, opts), // §4.5
  lowpass(key, hz|null, {ramp}),
  automate(target, value, {at, ramp}),   // director processing: music.filter (Hz), music.shelf (dB),
                                         // music.level / amb.level (dB), music.synth (gain)
  onFrame(fn),               // per animation frame; returns unsubscribe
  panFor(x, viewLeft, viewWidth),
  packs: { format, want(scope, priority=4), release(scope), ready(scope), onReady(scope, fn),
           decode(ids) /* Promise<boolean> */, scope(name) /* canonical scope */, loading /* part name|null */ },
  mix: { music, sfx, setMusic(v), setSfx(v), onChange(fn) },
  masterLevel(v), setMuted(b), muted,    // master level (raw 0..1, gain v²) and mute
  info(id),                  // index entry or null
  resolve(event),            // frozen cached id list (do not mutate)
  log(from, to, reason),     // ?audiolog=1 (§4.9)
  simTick(),                 // one simulation tick (per-frame budget)
  random(),                  // the engine RNG
  config,                    // MIX
  index,                     // the loaded index
  director,                  // ArcadeSound.director (§6)
  debug: { enabled, log, errors },
  __test                     // Node tests only
};
window.ArcadeSoundPacks = { register(scope, fmt, map) };
```
Voice handle: `stop(fade=.05, at)`, `fadeTo(gain, at, dur)`, `fadeDb(db, at, dur)` (relative to the start level), `setRate(rate, at, dur)`, `live()`, plus `startAt`, `endsAt`, `loopStart`, `loopEnd`, `ended`, `stopping`.

Every public method is wrapped (`guard`): it never throws, and returns a typed fallback (`null`, `false`, a no-op unsubscribe, a resolved `false` promise) with no context, no index, no Web Audio or bad arguments. `ArcadeSound.director` exposes `event`, `update`, `hint`, `setSynth`, `state`, `modifiers`, `history`, `legacy {playing, form, ducked}`, `tracks`.

### 4.9 Fallback, errors and debugging
- **Fallback:** `ArcadeSound.legacy(key)` → resolver → event → triggers → ids; the first id with a decoded buffer plays. With none it returns false and `ArcadeAudio.sfx` plays the synth voice on `sfx.legacy`. New events with no buffer are silent. A run theme with no buffer falls back to the synth sequencer (§6.5). On index.html there is no resolver, so legacy keys never reach samples there.
- **Errors:** caught inside the audio files. Without debug they are counted (`debug.errors`) and silent; with debug each distinct error is logged once with `console.warn`. The hook files keep their own once-only logs (`ArcadeAudioHooks.errors`, `ArcadeTrialsAudio.errors`).
- **`?audioDebug=1`** (or localhost): `ArcadeSound.debug.log` ring buffer (400) of `{t, kind, name}` (`event`, `play`, `miss`, `state`, `duck`, `decode`, `pack`, `evict`, `release`, `error`); misses logged once per id. `ArcadeAudioHooks.log` records hook events with pose data.
- **`?audiolog=1`** (spec §9): `window.__audioLog` keeps up to 2000 `{t, from, to, reason}` entries (`t` on the audio clock). The engine logs context state changes, visibility, ducks and low-pass changes; the director logs every state change through `ArcadeSound.log`.

### 4.10 Settings and the Pixel Bar

| Setting | Storage key | Shape | Owner |
|---|---|---|---|
| Master volume, mute | `sproto-arcade-audio-v1` | exactly `{volume, muted}`, default `{.8, false}` | story-audio.js (the engine only reads it at boot) |
| Music, Effects | `sproto-arcade-audio-mix-v1` | `{music, sfx}`, raw 0..1 in steps of 0.05, default 1 | sound-engine.js (`ArcadeSound.mix`) |

- Gains are v² of the stored slider value. Effects drives both `sfx.user` and `amb.user`.
- Mute is separate from the level: muting sends master to 0 and keeps the stored volume.
- Corrupt, missing or unreadable values fall back to the defaults; nothing is written until the player changes a setting.
- **Cross-tab:** story-audio.js listens to `storage`. A change to `sproto-arcade-audio-v1` from another tab (Story or Trials) applies live; a `clear()` in another tab (`event.key===null`) resets the master settings here but does not touch the mix. Only an event for `sproto-arcade-audio-mix-v1` is passed to `ArcadeSound.mix`.
- **Pixel Bar → Settings → Audio:** Master volume row (−, meter `#pb-meter`, `#pb-level`, +), Music and Effects rows (`data-action="music-down|music-up|sfx-down|sfx-up"`, `#pb-music`, `#pb-sfx`; drawn only when `ArcadeSound.mix` exists), Mute (`#pb-mute`). Each row is a `role="group"` labelled by its title; buttons carry full labels (e.g. "Music volume down"). A polite live region `#pb-announce` reads the new value after each press. Readouts follow `ArcadeAudio.onChange` and `mix.onChange`, so the legacy `#audio-controls` row and other tabs update them.
- **Controller hint** (`ui-audio.js`): `#audio-locked-hint`, "Sound starts after one key press, click or tap.", shown while the engine's state is not `running`, sound is not muted, the page is visible and a controller is in use (`data-input="gamepad"` or a connected pad). Checked every second for the whole session (a running context can drop back to `suspended` or `interrupted`), on `gamepadconnected` and 120 ms after each key, pointer or touch input.

---

## 5. Event layer

### 5.1 Conventions
- **Slugs:** 1 marina, 13 redkev, 2 lastlight, 14 sprotel, 3 mudline, 4 ranch, 5 neon, 6 circuit, 7 moonkeep, 8 crown, 9 hatchery, 10 verse, 11 rooftop, 12 codebreak. Trials: `parseInt(w.stage.id)`.
- **`<phase>`** 1 or 2. **`<row>`** `A|B|C` (sheet rows 1–3) on ids 1–13, `H` for heavy or missile projectiles; Sprotel uses the animation name (`beerThrow`, `cocktailThrow`, `marlin`, `diskLaser`; P2 adds `beerStick`, `cocktailCannon`, `snacks`, `soundWave`).
- **SFX events** go through `ArcadeSound.emit(name, opts)`. **Director events** go through `ArcadeSound.director.event(name, payload)`, a separate namespace.
- **Static lists** read by `qa/audio-coverage.test.cjs` without running the game: each hook file declares JSON between `/* audio-events:begin */ … /* audio-events:end */` and its fallback names between `audio-aliases` markers; `audio-hooks.js` also declares the legacy table between `audio-legacy` markers.
- **Quiet:** with no running context, or with `ArcadeAudio` muted or at volume 0, the hook files skip SFX lookups (`quiet()`). Director events still flow, so the music state is right when sound returns. `audio-hooks.js` skips the per-tick diff entirely until a context exists.

### 5.2 Story: `audio-hooks.js` (legacy.html only)
Wrapping pattern: `const o=X; X=function(){ let pre; try{pre=snap()}catch{} const r=o.apply(this,arguments); try{observe(pre,arguments,r)}catch(e){fail(e)} return r; }`. `ArcadeAudioHooks.enabled=false` passes every wrapper straight through (determinism checks). On install, a `mode` of `title` or `loading` sends `director.event('menu')`.

**A. Wrapped globals and properties**

| Wrapped | Emits |
|---|---|
| `update()` | After the call: `ArcadeSound.simTick()` and the per-tick diff (table B). Skipped until a context exists |
| `begin(index, carryShield, checkpointPhase)` | Reseed (also stops this file's long sounds), `packs.want('encounter:'+slug,1)`, `boss.<slug>.intro` unless `checkpointPhase===2` |
| `retryCurrentPhase()`, `restartFullRun()` | Before the call: `director.hint('retry')` (not for `retryCurrentPhase` in online co-op) |
| `returnToTitle()` | In title mode after the call: reseed; release every encounter pack but the selected level's |
| `setOverlay(next,label,…)` | `director.event('screen',{mode:next,label})`; low health off when `next!=='play'`; on `lost` from play or paused: `player.death`, plus `player.fall` when the label or description matches `/fell\|^(Ascent\|Barrage) failed$/` |
| `announce(message,frames)` | `director.event('banner',{message,frames})` (no SFX) |
| `setCue(message)` | In play: an edge into the urgent cue class → `hud.cue.shield` (`SHIELD NOW…`) or `hud.cue.urgent`; a changed non-empty text → `hud.cue.change` (at most once per 0.5 s) |
| `prefetchLevel(index)` | `packs.want(slug, index===levelIndex?1:4)` |
| `releaseLevelArt(keep)` | `packs.release` for every encounter not in `keep` |
| `refreshTitleReadiness()` | In title or won mode: `packs.want(selected slug, 1)` |
| `hurt()` | `player.hit.god` (godHits changed) or `player.shield.block` (shield up, no hp or inv change; once per 12 ticks). The hit itself is legacy `135:47` |
| `hitBoss(shot,damage)` | hp dropped: `boss.<slug>.hit[.heavy\|.missile\|.laser]` by shot shape (beachBall/waterMine heavy, missile/boatTorpedo missile, redLaser laser); plain weak 3× hits stay on legacy `750:970`. hp unchanged and > 0: `boss.<slug>.hit.blocked` |
| `enemyShotContact(shot)` | Contact while `player.dash>0`: `player.dash.evade` (once per shot) |
| `fireCodeWeapon('bomb')` | `player.bomb.throw` |
| `ArcadeBossSheets.drawBoss` | Pose sync (§5.4) |
| `ArcadeBossSheets.recordProjectileLaunch` | `proj.<slug>.p<phase>.<row>.launch` with `{x, size}` (`size>=1.15` → `H`; Sprotel `<anim>` from the boss move). Alias mode: heavy shots try only heavy-fire aliases, mounted shots the row aliases, others only their own name |
| `ArcadeBossSheets.addProjectileHit` | `proj.<slug>.p<phase>.impact.<kind>` (`hit\|guard\|water\|bounce`), alias `projectile.impact.<material>` |
| `ArcadeHub.recordBest`, `recordCoopBest` | `improved` → `director.event('record')` |
| `ArcadeDialogue.onClear(info)` | `info.opened.length` → `director.event('unlock')` |
| `ArcadeStoryCoop.restore` | Reseed |

`startMove` is not wrapped: `enterPhaseTwo` runs it speculatively and restores `boss`. Move starts come from the diff.

**B. Per-tick diff after `update()`** (two reused snapshot buffers; compared by value; SFX only when the previous tick's `mode==='play'`)

| Change | Event |
|---|---|
| `grounded` false→true, not flying | `player.land` (`{heavy:true}` when `vy>=12`) |
| `floor(distance/24)` changes while grounded and walking, not flying | `player.footstep` (once per 8 ticks per seat) |
| `crouch` false→true | `player.crouch` |
| `shield` >0→0 / `shieldWait` >0→0 / `dashWait` >0→0 (hp>0) | `player.shield.end` / `player.shield.ready` / `player.dash.ready` |
| Co-op seat hp→0 / `reviveProgress` rises / `connected` false | `coop.seat.down` / `coop.revive.progress` (once per 20 ticks) / `coop.seat.drop` |
| Phase 1→2 with hp risen | `phase.refill` |
| Phase pickup appears / `expiresAt-tick===60` / disappears | `pickup.<heart\|shield>.spawn` / `.expire_warning` / `.expire` (at or past expiry) or `.collect` |
| Pickup shield `absorbedAt` changes / `shieldUntil` passes with no absorb (solo and per co-op seat) | `pickup.shield.absorb` / `pickup.shield.end` |
| `boss.step` or `boss.move` changes (not during a shift) | `boss.<slug>.move.rush.start`, `boss.sprotel.move.sprotelDiskLaser.start` / `…sprotelSoundWave.start`, or `boss.<slug>.move.<signature>.start` for `SIGNATURE_PATTERNS` moves |
| `boss.section` increases | `director.event('boss.section',{section})` |
| Boss becomes exposed (not during a barrage) | `boss.<slug>.exposed` |
| `phaseShift` 0→>0, or Codebreak `boss.shift` 0→>0 | `director.event('phase.shift.start')`; `boss.<slug>.transform.start` (held, §5.2 C) |
| `phaseShift` crosses `STAGE_BLACKOUT` (82) | `director.event('ambience.crossfade')` |
| `boss.phase` 1→2 | `director.event('phase.two.start')` (Codebreak also `ambience.crossfade`) |
| `transition` 0→>0 with `boss.hp===0`, or Codebreak `boss.wreck` 0→>0 | `director.event('boss.defeat',{slug})` |
| `densityShots.length` 0→>0 / >0→0 | `director.event('barrage',{on})`; `boss.<slug>.barrage.start` / `.end` |
| A density shot reaches `age===delay+1` | `boss.<slug>.barrage.wave` (one per tick) |
| New Codebreak climb `impacts` entry in phase 1 | `boss.<slug>.hit.blocked` |
| Neon (id 5) P2, not chase, `time%316===0` | `arena.neon.train` with `{x:336→960}` (reversed on odd passes); held |
| Local seat hp ≤ 1 (of `MAX_HP` 5) in play, or not | `director.event('lowhealth',{on})` on each edge. Co-op: lowest standing local seat; online: own seat |

**C. Per-frame poller** (`ArcadeSound.onFrame`)
- **Pause and leave cleanup** (`watchMode`): play → paused stops the held transform foley and Neon train (keeping the transform's identity); paused → play restarts the transform foley at the clip's position when more than 0.3 s remains; any other mode stops both. `begin`, `returnToTitle`, a co-op restore and any reseed also stop them and send low health and barrage off.
- **Vehicle engine loop** (`syncEngineLoop`): while `mode==='play'`, the local pilot is alive, `isFlying()` and neither `phaseShift` nor `transition` runs, one loop plays: `player.vehicle.speedboat` (naval), `player.vehicle.jet` (level 7) or `player.vehicle.ufo` (other flight stages), started with a 0.3 s fade-in. After the fade-in it follows a smoothed throttle (`|(vx,vy)|/10.4`, a dash is 1): playback rate `0.94+0.16t` and level `-4+4t` dB, sent only when they move. A change of vehicle swaps the loop; pause, death, the cutscenes, leaving play, any reseed and `enabled=false` stop it (0.25 s fade). A failed start (no buffer yet, muted or suspended) is retried every 30 frames. `ArcadeAudioHooks.engineLoop()` reports its state. Tested by `qa/audio-loop-hooks.test.cjs`.
- **Boss idle loop** (`syncBossIdle`): `boss.<slug>.p<phase>.idle` for the current encounter and phase while `mode==='play'`, `boss.hp>0`, the boss's `x` is within the 1280 px view plus 160 px, and no `phaseShift`, `transition`, Codebreak `wreck` or summit `shift` runs. It starts with a 0.6 s fade-in at `gainDb -4` on top of the sound map's own −12 dB, so it sits under the music, panned on the boss. A new phase or encounter swaps it after the cutscene; boss death, off screen, the clear, leaving play (pause, loss, title), any reseed (retry, new run) and `enabled=false` stop it (0.4 s fade). A failed start is retried every 30 frames. It can be stolen under the boss group cap like any boss voice and then starts again. `ArcadeAudioHooks.bossIdle()` reports it. Tested by `qa/audio-loop-hooks.test.cjs`.
- **Shift clock:** while `phaseShift>0` or Codebreak `boss.shift>0`, `remaining = pos!==null ? (299-pos)/60 : codebreak ? (80-boss.shift)/60 : (STAGE_SHIFT_END(96)-phaseShift)/60`, with `pos = storyTransition.position(boss)`. It waits one frame at the shift's first tick so the presentation clock can take it. Sends `director.event('phase.shift.progress',{remaining, total: pos!==null?5:first remaining, running: mode==='play'})`.

### 5.3 Trials: `trials-audio.js` and `rework.js`
**rework.js** (the only edits): `tone(hz)` first tries `ArcadeSound.emit(hz===580?'hud.cue.change':'ui.trials.start')`; if nothing plays and sound is not muted, `ArcadeAudio.beep(hz)` (ui bus; silent with no engine context). rework.js no longer has its own AudioContext. `ArcadeApp` exposes `get transition()` (the transition clip position or null).

**Per-step hook:** `trials-audio.js` wraps `ArcadeBossSheets.projectileHitsTrial` (called by rework.js after each advanced `world.step`), calls the original first, then `observe(world)`. The per-frame poll also calls `observe`, so steps without the hook are caught up. Kill switch: `ArcadeTrialsAudio.enabled=false` or `ArcadeAudioHooks.enabled=false`. Snapshots are per world, reseeded on a new attempt or a tick reset.

1. **`w.events`** (deduped on array identity): `hit` → `player.hit`; `counter` → `player.counter.dash|shield` or `player.dash.evade` / `player.shield.block`; `pickupShield` → `pickup.shield.absorb`; `phasePickup` → `pickup.<kind>.collect`; `targetHit` → `weapon.prism-rail.hit` or `target.hit`/`boss.hit`; `targetDefeat` → `boss.death.pop`; `targetDeflect` → `target.deflect`/`shot.deflect`; `reflection`/`coverReturn` → `boss.lastlight.<type>`; `phase` → `director phase.shift.start` and the held `boss.<slug>.transform[.start]`; `loss` → `player.fall`/`player.death` and `screen lost`; `clear` → `director boss.defeat`, then `boss.<slug>.death`/`boss.death.explode` with `delay 0.23`.
2. **Phase entry:** `phaseIndex` changes while `state==='playing'` → `director.event('phase.two.start')`.
3. **Outside `playing`:** low health and barrage go off.
4. **Player:** jump (`vy<=-11` and a drop of more than 4, not dashing) → `player.jump` / `player.jump.air`; landing (`vy>1.2`, once per 8 ticks) → `player.land` (`player.land.naval` first on naval stages); dash rise → `player.dash` (`player.dash.vehicle` first when naval or flying); shield rise → `player.shield.up`; `shieldWait`/`dashWait` end → `.ready`.
5. **Shots:** new `auto-*` (once per 9 ticks) → `player.fire` (`.flight` / `.codebreak` first); `beam-*` → `player.missile.fire` (jet) or `player.redlaser.fire`/`player.beam.fire`; `ball-*` → `player.heavy.fire`; `torpedo-*` (once per step) → `player.torpedo.fire`; `water-mine-*` → `player.watermine.fire`; `prism-*` → `weapon.prism-rail.fire`; `mine-*` → `weapon.ricochet-mine.fire`; mine bounce → `weapon.ricochet-mine.bounce` or `player.projectile.bounce`. Effects: `blast` → `weapon.ricochet-mine.blast` or `player.bomb.explode`; `decoy` → `weapon.echo-decoy.deploy`; `navalSplash` → `projectile.impact.water`.
6. **Weapons:** pickup spawn/collect, `weapon.switch`, `weapon.empty`, `weapon.echo-decoy.lure`.
7. **Phase pickups:** spawn, `expire_warning` (crossing 60 ticks left), `expire`, shield absorb or end.
8. **Barrage:** `w.densityBarrage` on/off → `boss.<slug>.barrage.start|end` and `director barrage`; the first new density hazard per step → `boss.<slug>.barrage.wave`.
9. **Projectile launch:** a non-density hazard at `windup ≤ age ≤ windup+1` that moves (or is a ray beam ≥ 184 px) → `proj.<slug>.p<phase>.<row>.launch` (row from `ArcadeBossSheets.weaponVariant`, `H` for missile or pressure, the Sprotel action name on stage 14), then `boss.slowMissile.launch` / `boss.pressure.fire` fallbacks.
10. **Pose sync** on `ArcadeBossSheets.attackPose(w)` (§5.4), skipped during a barrage.
11. **Low health:** `hp` 1 (of 5) → `director lowhealth {on}` edges.

**Per-frame poll** (its own `requestAnimationFrame` loop, reading `ArcadeApp`):
- A new world → `run.start {mode:'trials', levelId, phase: phaseIndex+1, retry:false}`; the same world with a higher `attempt` → the same with `retry:true`. Each run start also wants `trials` (3), the current encounter (1) and the next stage (4), and releases every other encounter.
- `world===null` → `director.event('menu')`.
- `ArcadeApp.paused` changes → `director pause {on}`; pause stops the held transform foley, resume restarts it at the clip's position when more than 0.3 s remains.
- `state==='transition'` → `phase.shift.progress {remaining: clip ? (299-pos)/60 : (90-transitionTick)/60, total: 5 or 1.5, running: !paused}`.
- **Vehicle engine loop:** while `state==='playing'`, not paused and `player.hp>0`, the same loops as Story (§5.2 C) by `vehicle(w)`: `boat` (naval phase), `jet` (stage 7), `ufo` (flight or orbit phase). Throttle `|(vx,vy)|/6` (a dash is 1), the same pitch and level curve. A change of vehicle, pause, loss, clear, the phase change, a retry, the menu and the kill switch stop it. `ArcadeTrialsAudio.engineLoop()` reports its state.
- **Boss idle loop:** `boss.<slug>.p<phaseIndex+1>.idle` while `state==='playing'`, not paused, a target stands (`hp>0`, not removed) and the machine is within the camera's 1280 px view plus 160 px; the same fade-in and `gainDb -4` as Story. The phase change (`transition`) stops it and phase 2 starts its own; machine down, off screen, pause, loss, clear, a retry, the menu and the kill switch stop it. `ArcadeTrialsAudio.bossIdle()` reports it.
- A `MutationObserver` on `#curtain` (`hidden`, `data-mode`) sends `screen` (`menu` → `director menu`; `paused`, `lost`, `clear`, `play`), and `record` when the clear curtain's message contains `NEW BEST`.

### 5.4 Boss weapon animation sync
The source of truth is the pose actually drawn: Story wraps `ArcadeBossSheets.drawBoss(ctx,id,phase,pose,box)` (regular bosses, chase, Codebreak), whose `pose` is already resolved; Trials reads `attackPose(w)`, the same pure function `drawMachine` uses. One reused record per owner keeps the previous `{row, column, animation, frame, release, tick}`.

Skipped: the `lighter` composite pass, a second call in the same tick, `mode!=='play'`, a phase shift, `boss.shift`, `boss.wreck`, `boss.hp<=0`, or any density shot (barrage poses go to `barrage.wave`).

| Boss | `.windup` | `.fire` |
|---|---|---|
| Ids 1–13 and Codebreak (4 frames: anticipation, lock, muzzle, recoil) | `1<=row<=3`, `column===0`, and not (previous row equal and previous column 0) | `column===2`, entered (previous column ≠ 2 or row changed) or a new `pose.release` object; at most once per 3 ticks per row unless the release changed |
| Sprotel (id 14, 16 frames) | animation not idle/walk, `frame<8`, and (first pose, animation changed, or previous frame ≥ 8) | `8<=frame<=11` and (first pose, previous frame < 8, or animation changed). Later shots in the window come from `proj.*.launch` |
| Sprotel walk | frames 0 and 8 of `walk` → `boss.sprotel.p1.walk.step` | — |

Events: `boss.<slug>.p<phase>.<row>.windup|fire` with `{x}` (boss x in Story, the machine box centre in Trials).

### 5.5 Trigger resolution and aliases
`emit(event)` uses the engine's `resolve(event)`: the exact trigger first, then wildcard patterns (`*` = one dot segment) with the fewest `*` first, then manifest order, then the event itself when it is an id. It plays the first id with a decoded buffer. With none, it starts decoding the first id that has data and returns null.

The hook files keep a fallback chain per event (`ALIASES`): the sound map's trigger names for the same moment. `audio-hooks.js` picks the first name with a decoded sound, else the first with any trigger, else the first. `trials-audio.js` and `ui-audio.js` try names in order until one plays.

### 5.6 Legacy `'freq:end'` keys (`audio-hooks.js` `LEGACY`, installed with `setLegacyResolver`)
The first rule whose `when` holds wins. Names in `prefer` are tried before `event`, `fallback` after it, each only if it has a playable sound (§5.5 pick). `x` is the player's for `player.*`/`coop.*` events, else the boss's.

| Key | When | Event (prefer → event → fallback) |
|---|---|---|
| `500:250` | codebreak / flying / else | `player.fire.codebreak`→`player.fire` / `player.fire.flight`→`player.fire` / `player.fire` (with `vehicle`) |
| `195:400` | this tick spent the air jump / else | `player.jump.air`→`player.jump` / `player.jump` |
| `470:155` | flying / else | `player.dash.vehicle`→`player.dash` / `player.dash` |
| `480:850` | — | `player.shield.up` |
| `590:860` | jet (id 7) / else | `player.jet.missile`→`player.missile.fire` / `player.missile.fire` |
| `215:560` | naval / else | `player.torpedo.fire` / `player.redlaser.fire` |
| `260:430` | — | `player.bomb.throw` |
| `260:630` | naval / else | `player.watermine.fire` / `player.heavy.fire` |
| `750:970` | — | `boss.hit.weak` |
| `135:47` | — | `player.hit` |
| `102:42` / `97:38` | — | `boss.<slug>.move.quake.impact`→`boss.quake` / `boss.<slug>.move.drop.impact`→`boss.drop.slam` |
| `170:72` | — | `player.bomb.explode` |
| `380:65` / `138:65` | — | `boss.<slug>.move.rift.column`→`boss.rift.column` / `boss.<slug>.move.eruption.column`→`boss.eruption.column` |
| `190:68` | — | `boss.<slug>.mecha.rocket`→`boss.mecha.rocket` |
| `340:110` | — | `boss.rooftop.shot`→`boss.rooftop.p1.A.fire` |
| `570:130` | — | `arena.<slug>.vaultbeam`, `boss.<slug>.p2.arenaHazard`→`arena.vaultBeam` |
| `320:730` / `890:185` | — | `boss.verse.gemlaser.charge|fire`→`boss.verse.gemLaser.charge|fire` |
| `940:150` | — | `boss.codebreak.beam`, `boss.codebreak.p<phase>.C.fire`→`boss.codebreak.p2.C.fire` |
| `300:62` | — | `boss.<slug>.move.ceilingSweep.impact`, `boss.<slug>.ceilingSweep`→`boss.ceilingSweep` |
| `230:44` | — | `boss.<slug>.move.shieldPulse.impact`→`boss.shieldPulse` |
| `235:900` | — | `boss.<slug>.death`→`boss.death.explode`, **delay 0.23 s** (after the final-blow window, §6.6) |
| `165:38` | — | `boss.codebreak.death`→`boss.codebreak.wreck`, **delay 0.23 s** |
| `310:70` | dead (muted at `shift===1`, game.js:638) | `boss.codebreak.summit`→`boss.codebreak.transform` (never reached) |
| `520:880` | — | `coop.revive` |
| `${380+levelIndex*35}:140` | the key matches the current level | `arena.<slug>.hazard`, `boss.<slug>.p2.arenaHazard`→`boss.arenaHazard.fire` |
| `300:100`, `710:100` | codebreak | `boss.codebreak.shot`, `boss.codebreak.p<phase>.A.fire`→`boss.codebreak.p1.A.fire` |

The delay applies only when a sample plays; the synth fallback plays at once. `500:250` sounds on every other shot (`time%18<9`, game.js:1529); that is a simulation call site and stays.

### 5.7 UI: `ui-audio.js` (both pages)
- Events: `ui.move`, `ui.confirm`, `ui.back`, `ui.adjust`, `ui.tab`, `ui.stage.cycle`, `ui.denied`, `ui.volume.preview` (with `{bus}` for Music/Effects), `ui.mute`, `ui.panel.open|close`, `ui.remap.listen|bound|refused`, `ui.toast`, `ui.fullscreen`, `story.dialogue.line`, `story.opening`, `story.knockout` (lost card with a `Voice: "` line), `coop.lobby.joined`, `coop.lobby.go`. Aliases to the sound map's `ui.menu.*`, `ui.volume.change`, `coop.lobby.partner_joined`.
- One sound per input: events raised by one input are queued and only the highest-priority one plays at the end of the task.
- `ui.move` on `focusin` only within 200 ms of a navigation key (arrows, WASD, Tab) or while a pad is active, and never within 120 ms of a menu view change. Presses on disabled or `aria-disabled` controls give `ui.denied`. Trials Start/Next answer only a refused seed or a start that waits for art (rework.js `tone()` plays `ui.trials.start` when the run starts).
- Sends `director.event('menu')` whenever the title/menu view is entered.

---

## 6. Music director (`music-director.js`)

### 6.1 Tracks, tempo and loops
Tempo comes from each file's process-audio report and is written into the index (§3.2).

| Track | Use | BPM | Bars (P1 / P2) |
|---|---|---|---|
| `mus_menu_cabinet` | title, menus, results bed (−8 dB) | 110 | 30 |
| `mus_boss_marina_p1/_p2` | id 1 | 110 | 28 / 22 |
| `mus_boss_redkev_p1/_p2` | id 13 | 112 | 28 / 31 |
| `mus_boss_lastlight_p1/_p2` | id 2 | 116 | 31 / 32 |
| `mus_boss_sprotel_p1/_p2` | id 14 | 120 | 32 / 31 |
| `mus_boss_mudline_p1/_p2` | id 3 | 120 | 31 / 31 |
| `mus_boss_ranch_p1/_p2` | id 4 | 112 | 31 / 32 |
| `mus_boss_neon_p1/_p2` | id 5 | 118 | 31 / 31 |
| `mus_boss_circuit_p1/_p2` | id 6 | 124 | 31 / 22 |
| `mus_boss_moonkeep_p1/_p2` | id 7 | 124 | 30 / 31 |
| `mus_boss_crown_p1/_p2` | id 8 | 112 | 32 / 32 |
| `mus_boss_hatchery_p1/_p2` | id 9 | 116 | 31 / 31 |
| `mus_boss_verse_p1/_p2` | id 10 | 128 | 31 / 31 |
| `mus_chase_rooftop` | id 11 (Story: single phase; Trials: both phases, P2 with `final_section`) | 170 | 47 |
| `mus_climb_codebreak` / `mus_boss_codebreak_siege` | id 12 climb / siege | 132 | 31 / 32 |

Director roles (`ROLES`; ids from the manifest): `sting_boss_intro`, `sting_retry`, `sting_victory`, `sting_defeat`, `sting_new_record`, `sting_unlock`, `sting_campaign_end` (all `pending`), `amb_menu_bar` (pending), and the shared pack below.

**Shared generic pack** (AUDIO_SPEC §9), copied from `~/games/audio-overhaul/shared-pack` as this game's ids, `status: existing`, credits 0 (logged under phase 0). All four are in scope `combat` (they only play in a fight; moved out of boot for the boot budget):

| Arcade id | Shared id | Group | Manifest | Used by |
|---|---|---|---|---|
| `sfx_player_lowhealth_heartbeat` | `sfx_heartbeat_loop` | player, loop | `gainDb −8`, priority 90, maxInstances 1; 6.04 s loop | low health (§6.7) |
| `sfx_phase_riser` | `sfx_boss_riser` | boss | `hitAt 3.98`, `duck:"impact"`, priority 95; 4.01 s, 0.26 s lead-in | phase shift (§6.4) |
| `sfx_phase_hit` | `sfx_boss_phase_hit` | boss | `hitAt 0.14`, `duck:"impact"`, priority 95; 2.47 s | phase shift (§6.4) |
| `sfx_boss_intro_impact` | `sfx_boss_intro_impact` | boss | `hitAt 0.18`, `duck:"impact"`, priority 95; 2.64 s | boss intro (§6.2) |

All four are director-owned: `triggers: []`, with `directorTriggers` (`hud.lowhealth`, `phase.shift.start`, `phase.two.start`, `boss.intro.impact`) and `owner: music-director.js`, so no hook event plays them directly. The director plays the three one-shots with `playOnPeak(id, target)`: start at `target − hitAt` (at least 20 ms ahead; part-way in when that has passed), priority 100, no jitter.

**Bar grid:** `bar = beatsPerBar × 60 / bpm`, replaced by the loop's real length / bars when that is within 2% of it. The real length is the playing voice's loop region (which follows the decoded format), else the index loop points, else the duration. The grid is anchored where the voice really started, less its start offset (`t0` is always bar 0).

**Loop points and AAC:** every loop has explicit points from `tools/encode-loop-m4a.mjs`.
- AAC smears the first and last frame of a file (the encoder sees silence past each edge), so a whole-file `.m4a` loop clicks even when its `.ogg` is clean.
- The tool re-encodes each loop's `.m4a` from its `.ogg`, wrapped in its own audio: the last 9,600 samples (0.2 s at 48 kHz) before, the first 9,600 after. It records `m4aLoop {sampleRate, loopSamples, prerollSamples, padSamples}` in the report.
- The index then gets `loopStart 0`, `loopEnd = loopSamples/sampleRate` (the decoded `.ogg` length) and `loopByFormat.m4a = {loopStart: 0.2, loopEnd: 0.2 + loopEnd}`. The engine tags each buffer with its pack format and picks the matching points.
- `tools/audio-asset-qa.mjs` checks the `.m4a` seam on that region; `node tools/encode-loop-m4a.mjs --check` checks the records. Run the tool for every new or reprocessed loop (ambience beds and the heartbeat included), then rebuild the packs.

**Clock:** all timing is on `ArcadeSound.now()`. The engine calls `director.update(now)` once per animation frame (and every 25 ms while the tab is hidden); `update` runs due timers, starts loops whose buffers arrived, the heartbeat and beds, and ambience emitters. Every change is scheduled at least 50 ms ahead.

### 6.2 States
- Base states: `silent` (no context yet), `menu`, `boss_intro`, `boss_p1`, `chase`, `climb`, `phase_shift`, `boss_p2`, `siege`, `victory`, `results`, `defeat`, `retry`, `campaign_end`.
- Modifiers: `paused`, `low_health`, `barrage`, `final_section`.
- Director events: `menu`, `stop`, `run.start {mode, levelId, phase, retry}`, `screen {mode, label}`, `banner` (ignored), `pause {on}`, `lowhealth {on}` or `{fraction}`, `barrage {on}`, `boss.section {section, last?}`, `phase.shift.start`, `phase.shift.progress {remaining, total, running}`, `phase.two.start`, `boss.defeat {slug, deathHitAt?}`, `record`, `unlock`, `ambience.crossfade`; plus `hint('retry')`.

| From | Event | To | Music |
|---|---|---|---|
| any | `menu`, `stop`, `screen title`, Trials `world===null` | `menu` (`silent` until a context exists, then `menu`) | Clears run state and modifiers; cuts a running intro sting and intro impact (`stopIntro`, 0.1 s). Other tracks fade out over 0.6 s, the synth and beds stop over 0.6 s. `mus_menu_cabinet` fades in over 1 s at bar 0, or, if already playing (results), returns to 0 dB over 1 s. `amb_menu_bar` at −10 dB if decoded. Repeated `menu` events change nothing |
| any | `run.start` phase 1, not retry | `boss_intro` | Wants the encounter scope, decodes the theme and P1 bed, starts the P1 bed (1.5 s fade-in). With `sting_boss_intro` decoded: the sting plays (tracked as `S.introSting`) (Trials: only its last 0.8 s before `hitAt`), other music dips to −18 dB and is gone 0.3 s before the downbeat, the theme starts at `start + hitAt`. Without it (today): other music fades over 0.4 s and the theme starts 50 ms after the event. `sfx_boss_intro_impact` peaks on the theme's downbeat. The P2 theme and bed decode 45 s later |
| `boss_intro` | the downbeat | `boss_p1` / `chase` (id 11) / `climb` (id 12) | The theme loops |
| any | `run.start` phase 2, or with `retry` (or a pending `retry` hint) | `retry`, then the phase's state | Any `run.start` first cuts a running intro sting and impact (0.05 s). Other music fades over 0.4 s; `sting_retry` (pending today), then that phase's theme from **bar 0** (no carried position). A Trials rooftop P2 entry also sets `final_section`. A duplicate `run.start` within 0.5 s is ignored |
| `boss_p1`, `climb`, `boss_intro`, Trials `chase` P1 | `phase.shift.start` (or the first `phase.shift.progress`) | `phase_shift` | §6.4 |
| `phase_shift`, `boss_p1`, `climb`, `boss_intro`, Trials `chase` P1 | `phase.two.start` | `boss_p2` / `siege` | §6.3. `form` becomes 2 at once. The P2 bed crossfades over 2 s unless `ambience.crossfade` already did it |
| run | `boss.defeat` | `victory` | §6.6 |
| `victory` (after its stinger) or a run | `screen clear`, `screen won` (other labels) | `results` | Tracks fade over 0.6 s, beds over 1 s. `sting_new_record` (if `record`) then `sting_unlock` (if `unlock`) chained; then `mus_menu_cabinet` at −8 dB, 2 s fade-in. A `screen clear` straight from a run (rooftop chase) plays the victory sequence first |
| `victory` | `screen won` label `Campaign clear` | `campaign_end` | `sting_campaign_end` after the victory stinger, then `menu` (at once while the stinger is missing) |
| run | `screen lost` | `defeat` | The intro sting and impact are cut (0.05 s). Tape stop: every track's `playbackRate` ramps to 0.3 and it fades out over 0.45 s; the filter is held until then. `sting_defeat` at +0.45 s. Ambience −8 dB (`amb.level`). Low health, heartbeat and shift cleared |
| run | `pause on`, `screen paused` | + `paused` | Engine `pause` duck (§4.5); riser stopped, phase hit held, heartbeat stopped, emitters wait a fresh interval after resume |
| run | `lowhealth` | + `low_health` | §6.7 |
| run | `barrage on` | + `barrage` | `music.level` −2 dB; `music.shelf` −3 dB (off during `final_section`) |
| `boss_p2`, `siege` | `boss.section` ≥ `last` (default 3) | + `final_section` | `music.level` +1.5 dB |

`record` and `unlock` arriving in `results` play their stingers at once (after any chained stinger); before that they are flagged.

**Compatibility values:** `legacy.playing` is the synth track name of the run's level (`null` in menu and after `stop`); `legacy.form` is 2 from `phase.two.start`, a phase-2 `run.start`, or Story ids 11 and 12; `legacy.ducked` is the paused modifier (the facade reports its own synchronous flag).

### 6.3 Transition timing (AUDIO_SPEC §9)
- **Quantise** (`quantum`): the next bar of the playing loop at least 0.1 s ahead; if that bar is more than 2.5 s away, the next beat. On the synth, its own grid. No grid → change at now + 50 ms.
- **Boss P1 → P2** (`phaseTwo`): at `T` = the next P1 bar, P2 starts with the play position carried over (`carryOffset`: P1's position in bars at `T`, modulo P1's bars, modulo P2's bars, times P2's bar; in seconds modulo the loop lengths when a grid is missing) and a 0.4 s equal-power crossfade (sine in, cosine out, 8 linear segments each; P1 stops at `T + 0.4`). The `phaseShift` low-pass key is cleared at `T`, so P1's filtered tail runs to the bar and P2 enters bright.
- **No tempo metadata:** a 1.5 s equal-power crossfade at now + 50 ms.
- **P2 still decoding:** P1 returns to 0 dB at `T` and keeps looping; when P2 arrives, it takes over on P1's next bar with the carried position and the 0.4 s crossfade.
- **Retry or phase-2 entry:** no handover; the theme starts at bar 0 after the retry sting (§6.2).
- **Rooftop (same loop):** no crossfade; the loop returns to 0 dB and `final_section` is set.

### 6.4 Phase shift (the transform), on the presentation clock
1. **`phase.shift.start`:** state `phase_shift`; the theme drops −6 dB over 0.3 s; the P2 theme, P2 bed, riser and phase hit start decoding. The hooks emit the transform foley.
2. **First `phase.shift.progress`:** the `phaseShift` low-pass key (500 Hz) sweeps down over 0.8 × `remaining`.
3. **Riser** (`placeRiser`): starts at `now + remaining − hitAt` (3.98 s); if that has passed, at once with `offset = hitAt − remaining` (a short transform such as Sprotel's 1.6 s plays only the riser's tail). Each progress event re-checks; a drift above 60 ms restarts it at the corrected offset with a 20 ms fade-in.
4. **Phase hit** (`scheduleHit`): a timer at `target − 0.14 − 0.1` plays `sfx_phase_hit` so its peak lands at `now + remaining`; re-timed when the target moves by more than 60 ms.
5. **Pause** (`running:false` or paused): the riser stops and the hit is held; on resume both are placed again from the clock. A hidden tab freezes the clock, which needs nothing.
6. **`phase.two.start`:** the shift ends. A riser within 0.15 s of its hit rings out, else it is cut (80 ms). If the phase hit was not yet on its way it plays now. P2 enters as in §6.3. P2 is triggered by the presentation's `phase.two.start`, not by the riser.
7. **Interrupted** (defeat, retry, menu): the riser is cut (80 ms) and a phase hit that has not landed is cut (50 ms); the filter key clears.
8. Codebreak uses the same logic on `boss.shift` (80-tick fallback). Trials uses `ArcadeApp.transition` (300-step clip) or `(90 − transitionTick)/60`.

### 6.5 Synth fallback
If a run theme (P1 or P2 role) has no buffer 2.5 s after its start time, the director starts the legacy synth sequencer (`story-audio.js`, registered with `setSynth`, routed to `music.synth`) for the level, form 1 or 2. When the buffer arrives, the sample starts at the synth's next bar with a linear fade-in over one synth bar while the synth fades out linearly over the same bar. A phase change on the synth switches its form at its next bar (P2 not decoded), or fades the synth over one beat into the decoded P2. The menu theme, stingers, riser, hits, heartbeat and beds have no synth version: they are skipped when missing.

### 6.6 Final blow → victory
On `boss.defeat` at time `t`:
- engine `finalBlow` duck: 10 ms attack, 220 ms hold, 300 ms release (§4.5);
- every music track fades out over 0.15 s from `t + 0.05`; modifiers clear;
- the boss death SFX starts at `t + 0.23` (the legacy resolver's and Trials' `delay 0.23`), just after the near-silence;
- `sting_victory` starts at `t + 0.23 + deathHit`, where `deathHit` is the payload's `deathHitAt`, else the `hitAt` of the decoded death sound (`boss.<slug>.death`/`boss.death.explode`; Codebreak `boss.codebreak.death`/`wreck`), else 0.35 s;
- `results` waits until the victory stinger ends.

### 6.7 Low health, pause, barrage and final section
- **Low health:** `lowhealth {fraction}` applies the §9 hysteresis (enter below 25 %, leave above 30 %); `lowhealth {on}` sets it directly, and `on:false` always clears. It is active only in a run that is not paused. Active: low-pass key `lowHealth` 1200 Hz (300 ms ramp in, 600 ms out) and the heartbeat loop (director-owned, sfx bus, fade-in 300 ms, −8 dB net: the manifest's −8 is taken back out of the play call). Inactive: the key clears and the heartbeat stops (600 ms, 250 ms on pause). With other keys active the lowest frequency wins (the 500 Hz shift sweep, the 900 Hz pause). Cleared on victory, defeat, retry and menu.
- **Pause:** the engine `pause` duck; nothing else on the music bus.
- **Barrage** and **final section:** §6.2 table.
- **Ambience emitters** run only in `boss_p1`, `boss_p2`, `chase`, `climb` and `siege`, not paused (§7).

### 6.8 Trials mapping

| Trials | Director |
|---|---|
| curtain `menu`, `world===null` | `menu` |
| new world (Start, Play again, Next) | `run.start {mode:'trials', phase: phaseIndex+1, retry:false}` → `boss_intro` (short sting cut) → P1, or a P2 entry via `retry` |
| same world, `attempt` up | `run.start {…, retry:true}` → `retry` → the phase's theme at bar 0 |
| `phase` event; `transition` state | `phase_shift` (clock from `ArcadeApp.transition`) |
| `phaseIndex` changes, state `playing` | `phase.two.start` |
| `loss`; curtain `lost` | `defeat` |
| `clear`; curtain `clear` (+ `record` if NEW BEST) | `victory` → `results` |
| `ArcadeApp.paused` | `pause {on}` |

Stage 11 (rooftop): P1 state `chase`, P2 state `boss_p2` on the same loop with `final_section`; the riser still plays. Stage 12: climb then siege.

### 6.9 Per-encounter design brief
The music loops were generated from this brief. Beds and emitters are the ids in `music-director.js` `BEDS` / `EMITTERS` (all `pending`).

| # | Encounter (id, bpm) | P1 theme | P2 theme | Beds P1 / P2 | Random emitters (phase, every s) |
|---|---|---|---|---|---|
| 1 | Tidebreak Marina (1, 110) | Bright nautical surf/chiptune | Same motif in minor, taiko, storm pads | `amb_ocean_dawn` / `amb_ocean_storm` | gulls (1, 6–18), foghorn (1, 14–25), thunder (2, 12–25) |
| 2 | Red Kev's Gallery (13, 112) | Heist noir | Pipe organ, distorted bass | `amb_gallery_hall` / `amb_gallery_rotunda` | gallery clock (1, 8–16) |
| 3 | Last Light Bar (2, 116) | Lounge nu-disco | Light-show remix | `amb_beachbar_night` / `amb_prism_vault` | chandelier (2, 6–12) |
| 4 | Sprotel Bitcoin (14, 120) | Rowdy pub-disco | Club drop | `amb_bar_closing` / `amb_prism_vault_party` | last-call bell (1, 12–25) |
| 5 | Mudline Trenches (3, 120) | Swamp-industrial | Pump-driven machine | `amb_trench_rain` / `amb_floodgate` | pipe burst (1, 8–18) |
| 6 | Sproto Ranch (4, 112) | Spooky bluegrass | Runaway harvest train | `amb_ranch_dusk` / `amb_barn_night` | rooster (1, 12–25), owl (2, 10–22) |
| 7 | Neon Tomorrow (5, 118) | Synthwave | Industrial cyberpunk | `amb_neon_street` / `amb_transit_tunnel` | siren (1, 12–25); train pass from the hooks (P2) |
| 8 | Circuit Gate (6, 124) | Clean electro-techno | Lockdown techno | `amb_maglev_concourse` / `amb_control_bunker` | maglev pass (1, 12–25), klaxon (2, 10–20) |
| 9 | Moonkeep Castle (7, 124) | Cold orchestral flight | Molten metal | `amb_castle_wind` / `amb_forge` | dragon roar (both, 14–25), anvil (2, 6–14) |
| 10 | Crown Relay (8, 112) | Casino-regal big band | Baroque harpsichord joust | `amb_throne_relay` / `amb_crown_sanctuary` | reel bells (1, 8–16) |
| 11 | The Hatchery (9, 116) | Uneasy bio-groove | Clinical industrial | `amb_hatchery_nursery` / `amb_catalog_lab` | pod squelch (1, 6–14), monitor beep (2, 6–12) |
| 12 | Verse Gate (10, 128) | Cosmic infomercial synth-pop | Corrupted jingle, synth orchestra | `amb_space_route` / `amb_dimensional_sea` | radio static (1, 8–18), portal swell (2, 10–20) |
| 13 | Rooftop Breakaway (11, 170) | DnB chase | — | `amb_rooftop_wind` | helicopter (both, 14–25) |
| 14 | Codebreak Ascent (12, 132) | Climb: cyber-western | Siege: western trumpet, digital orchestra | `amb_code_shaft` / `amb_code_cathedral` | drive chatter (1, 8–16) |

---

## 7. Ambience
- **Beds:** two per encounter (P1, P2), looped on the ambience bus (group cap 2). Fade in over 1.5 s at `run.start`; crossfade to the P2 bed over 2 s at `STAGE_BLACKOUT` (`ambience.crossfade`) or at `phase.two.start`; −8 dB on `defeat`; −10 dB while paused (engine pause duck); fade out over 1 s at `results`/`campaign_end` and 0.6 s at `menu`. `amb_menu_bar` at −10 dB under the menu. A bed whose buffer is missing is decoded and started when it arrives.
- **Random emitters:** the director's `EMITTERS` table (§6.9), scheduled with its own RNG, ambience bus, random pan ±0.5, group cap 4.
- **Tick-synced emitters:** only the Neon P2 train (§5.2 B) is emitted.
- No ambience file exists yet, so the ambience bus is silent today (there is no synth ambience).

---

## 8. Testing

`qa/run-all.mjs` auto-discovers `*.cjs` and `*test.js` under `runtime/` and `stages/`; `qa/*` tests are in its explicit list. Browser checks are separate scripts, as elsewhere in the repo.

| Test | Kind | In run-all | What it checks |
|---|---|---|---|
| `qa/audio-coverage.test.cjs` | Node | yes | Every new/existing manifest id has both formats, a valid scope and an index entry; every index part exists with matching hash and bytes; every event in the `audio-events` arrays of `audio-hooks.js`, `trials-audio.js`, `ui-audio.js` (templates expanded, aliases followed) resolves to a manifest id or is in `IGNORE_EVENTS` (`player.knockout`, `story.knockout`, `boss.codebreak.summit`); every `ArcadeAudio.voices` key and dynamic key maps through the legacy table; every level has its music and beds in the manifest; every director track id exists. Pending ids and orphan files are warnings |
| `qa/audio-engine.test.cjs` | Node, fake Web Audio in a vm | yes | 37 cases. No-op safety with no context, index or Web Audio; one context and the bus graph/limiter; storage keys; pack loading (none before load + idle, one injection, `?v=hash`, decode on demand); ogg→m4a switch; loop points and `loopByFormat`; caps, stealing (global cap, loops never stolen, victims stopped only on success); coalescing, `minGapMs`, frame budget; variants and jitter; panning; trigger specificity; `legacy()`; ducks (deepest wins, exact release, stinger and manifest ducks); keyed low-pass; the frozen `MIX` table; context lifecycle (gesture, focus, pageshow, statechange, interrupted); hidden tab; errors; LRU eviction; file:// safety; hot paths allocate nothing; graph walk to the limiter; rAF ticking and the gamepad poll; `?audiolog=1`; v² sliders and mute; a stored mute undone through the facade; the facade routed through the engine and director |
| `qa/audio-director.test.cjs` | Node, fake clock and recording engine | yes | 33 cases. Track ids; menu and context; intro to P1 at `hitAt`; riser placement, pause, re-sync and short transforms; low health (filter, heartbeat, §9 hysteresis); pause and barrage; defeat tape stop; intro sting and impact cut on death, retry and menu; retry and P2 at bar 0; final blow timing on the death sound's `hitAt`; results stingers; Codebreak climb→siege; rooftop chase; Trials mapping; synth fallback; compatibility values; bar grid from real loop length; §9 quantise; 1.5 s crossfade without tempo; P2 still decoding; interrupted transform; stingers without an engine stinger duck; keyed engine controls; audiolog; irregular ticks; director-owned hits; robustness |
| `qa/audio-hooks-routing.test.cjs` | Node, fake graph with the real engine, director, facade, hooks, game.js `sound()` and rework.js `tone()` | yes | One context bridged into game.js; every synth voice and the unlisted sweep reach the limiter through `sfx.legacy`; a foreign running context is dropped; a stopped context returns early; game.js's own context is adopted; synth music, `beep` and `tone()` end at the limiter and `tone()` never makes a context; static scan: nothing outside the audio files creates a context or connects to a destination, except the documented game.js residual |
| `tools/build-audio-packs.mjs --check` | Node | yes | Packs and index match the sources byte for byte |
| `qa/build-budget.mjs` | Node | yes | Audio pack limits (§3.5) on the committed packs, and on `dist/` when built |
| `runtime/fixtures/story-audio.test.js` | Node (existing) | yes (auto) | The facade alone, unchanged contract |
| `qa/server-sim-goldens.mjs` (both modes), `build-server-sim.mjs --check`, `check-server-bundle.mjs` | existing | goldens yes | Simulation version and determinism unchanged |
| `qa/audio-story-browser.mjs` | Chrome, http, `?audioDebug=1` | no | Hooks installed; menu before Start; run.start and boss_p1; pause duck on and off; game.js adopted the context; windup before fire, fire on column 2; projectile launches; autofire through the legacy table; shift, progress and phase two; defeat and clear; director states `boss_p1 → phase_shift → boss_p2 → victory`; no hook errors; same `ArcadeReplay.hashState` after 900 ticks with hooks on and off; leaving for the title; no console errors |
| `qa/audio-trials-browser.mjs` | Chromium, http | no | Stages 01 (naval), 07 (jet), 14 (Sprotel), 12 (Codebreak): run, fire, jump, windup/fire on `attackPose`, shift and transform, phase two, defeat and clear; retry as `run.start retry:true`; pause duck; main menu; same world with hooks on and off; no console errors (falls back to a stub engine if the engine is absent) |
| `qa/audio-settings-browser.mjs` | Chromium, http (`NODE_PATH` with Playwright) | no | Master, Music and Effects buttons change the bus gains live on both pages, exactly on the v² curve; mute; announcements; storage shapes; reload and cross-tab sync; corrupt and unreadable storage; the controller hint; labelled groups reachable by keyboard and gamepad menu navigation |
| `qa/audio-file-browser.mjs` | Chrome over real file://, no `--allow-file-access-from-files` | no | The page really is restricted; a real click gives `running` and menu music decodes and plays; Start decodes and plays encounter music; one format only, no raw audio, nothing before load; no console errors |
| `qa/story-results-browser.mjs`, `qa/story-hud-browser.mjs`, `qa/pixel-bar-browser.mjs`, `qa/replay-golden-browser.mjs` | existing browser checks | no | The §2.4 contracts, unchanged |
| `tools/audio-asset-qa.mjs` | Node + ffmpeg, manual | no | `process-audio.mjs --check` on every new/existing file and orphan (loudness, peaks, clipping, seam, leading silence < 5 ms for one-shots unless the manifest has `hitAt`); loop length within 20 ms of whole bars (warning when within the director's 2% grid tolerance); ogg/m4a durations within 60 ms; `.m4a` loops checked on their loop region. Writes `docs/audio/ASSET_QA.json`. Last run: 108 files, 106 passed, 2 warnings (crown P1/P2 27.8 ms short of 32 bars, within tolerance), 0 failed; `sfx_player_fire_laser_01` is listed as in no manifest entry because its entry is still `pending` |
| `node tools/encode-loop-m4a.mjs --check` | Node + ffmpeg, manual | no | Every loop's `.m4a` has a matching `m4aLoop` record |

**Human playtest** (report separately, never as an automated pass): menu → Marina → both phases → victory; Sprotel (no-clip riser); Neon P2 train; Codebreak climb → siege → campaign end; one Trials stage; gamepad-only start; Safari m4a path; iOS interruption and silent switch; a listening pass on the bus levels.

---

## 9. Work packages (history)

The plan split the work into five packages with non-overlapping files. All were built on this branch and integrated in commit `7a02d7d`; the §9 alignment pass (keyed ducks and low-pass, §9 limiter and duck timings, transition timing and P1→P2 carry, low-health hysteresis, v² sliders, audiolog, rAF ticking, gamepad poll stop, 128 MB cap, the shared pack, the routing and settings tests, Pixel Bar accessibility, the controller hint) followed on the same branch.

| WP | Files | Built |
|---|---|---|
| WP1 Engine, packs, director | `sound-engine.js`, `music-director.js`, `story-audio.js`, `tools/build-audio-packs.mjs`, `tools/encode-loop-m4a.mjs`, `audio/packs/**`, `qa/audio-engine.test.cjs`, `qa/audio-director.test.cjs` | yes |
| WP2 Story hooks | `audio-hooks.js`, `qa/audio-story-browser.mjs` | yes |
| WP3 Trials hooks | `trials-audio.js`, the `rework.js` edits (§5.3), `qa/audio-trials-browser.mjs` | yes |
| WP4 UI and menus | `ui-audio.js`, `pixel-bar.js`, `pixel-bar.css`, `qa/audio-settings-browser.mjs` | yes |
| WP5 Integration and delivery | `legacy.html`, `index.html` tags, `tools/build-web.mjs`, `qa/build-budget.mjs`, `qa/run-all.mjs`, `qa/audio-coverage.test.cjs`, `qa/audio-hooks-routing.test.cjs`, `qa/audio-file-browser.mjs`, `tools/audio-asset-qa.mjs`, README audio notes | yes |

After any audio change: `node tools/encode-loop-m4a.mjs <loop ids>` (loops), `node tools/build-audio-packs.mjs`, `node tools/refresh-script-keys.mjs`, `node qa/run-all.mjs .`, the browser checks, `node tools/build-web.mjs`.

---

## 10. Deviations from AUDIO_SPEC §9

### 10.1 Deviations

| # | §9 item | What Arcade does | Why |
|---|---|---|---|
| 1 | Final-blow near-silence: non-player sfx −12 dB | Spares `sfx.boss` and `ui`; `sfx.player`, `sfx.enemy`, `sfx.world` and `sfx.legacy` drop −12 dB. Music and ambience −30 dB, 10/220/300 ms as specified | The final blow and the boss death sounds are in the boss group; ducking it would bury them |
| 2 | Global voice cap 32 (desktop) | 32 desktop, 24 on mobile (iPhone/iPad/iPod/Android/Mobi UA or a touch Mac). Loops (music, beds, heartbeat) are never stolen by the global cap; group caps still apply to them | The director owns loop voices; stealing one would end that loop for good |
| 3 | Nothing connects to `ctx.destination`; no module outside the audio files creates an AudioContext | `game.js` still has both: `new AudioContext()` on the Start click (game.js:3764) and its fallback oscillator to `audio.destination` (game.js:648). On both shipped pages they are unreachable: the engine's capture-phase gesture creates the context first and the hooks/facade adopt it (one context per page), and the facade handles every `sound()` call (proved by `qa/audio-hooks-routing.test.cjs`) | `game.js` is in the deterministic server bundle and is never edited; the residual only runs on a page that loads game.js without story-audio.js |
| 4 | Master limiter −6 dB, knee 0, ratio 8, 3 ms, 250 ms | If the engine's graph fails to build, the facade builds its own small graph on the same context with a limiter at −10 dB, ratio 8, 3 ms / 150 ms (default knee) | Rare fallback that keeps sound working |
| 5 | A loop's real decoded length is the bar grid's source of truth | The real loop length / bars is used only when within 2% of the bpm bar; otherwise the nominal bpm bar. The real length is the loop region (from the `.ogg` sample count recorded by `encode-loop-m4a.mjs`, per format), not `buffer.duration` | Guards against a bad length in an index entry; every current loop is within tolerance (the largest offset is crown's 27.8 ms over 32 bars) |
| 6 | Equal-power crossfades | Sine/cosine curves built from 8 linear gain segments | Uses the voice's ramp API; close to the curve |
| 7 | Boss P1 → P2: carry the play offset, 0.4 s crossfade | Only on a live handover. A retry or a phase-2 checkpoint entry starts P2 at bar 0 after the retry sting (no handover, nothing to carry) | There is no P1 playing to carry from |
| 8 | Transitions use equal-power crossfades | The synth-to-sample handover (legacy fallback, §6.5) is a linear fade over one synth bar at the synth's next bar; synth → decoded P2 fades the synth linearly over one beat | Legacy fallback path only |
| 9 | Boss p1 → p2 on the next bar (spec §5: riser into a hit, then crossfade) | P2 is triggered by the presentation's `phase.two.start` (Story: `boss.phase` 1→2 seen after `update()`, also `music.phase(2)`; Trials: `phaseIndex` changes once the state is `playing`), not by the riser's hit. The riser and phase hit are placed on the transform clock so they peak where the phase changes; P2 then enters on P1's next bar | The game's phase change is the source of truth; music follows game time |
| 10 | Low health: enter below 25 %, exit above 30 % | The director implements the hysteresis for `{fraction}`, but both hook files send `{on}` edges at one heart of five (hp ≤ 1, 20 %); two hearts is 40 % | Hearts are whole numbers; the hysteresis only matters if max hearts change |
| 11 | Manifest field names (`music:{bpm,beatsPerBar,bars,loopSeconds}`, `duck`, `spatial`, `fallback`, camelCase) | No `music` object: tempo comes from each file's report (`tempo.bpm`, `beats_per_bar`, `bars`) and is written flat into the index (`bpm`, `beatsPerBar`, `bars`, `loopStart`, `loopEnd`, `duration`). `spatial` and `fallback` are not used (2D pan from `x`; legacy fallback through `legacyKey` and the `audio-legacy` table). The engine accepts `duck: "impact" \| "voice" \| {db,holdMs}` and `minGapMs`, but `build-audio-packs.mjs` copies only `duck:"impact"`/`"stinger"` and no `minGapMs` (no entry sets them today). snake_case remains in `source` records, the top-level `flow_id`, report `tempo.beats_per_bar` and `pending.settings` | The manifest predates §9; see §11 |

### 10.2 Notes (checked; not deviations)
- **Stinger duck:** the §9 numbers (−8 dB, 50 ms, held, 500 ms) are the engine's `stinger` duck, triggered by the director for each stinger it plays (on `music.loops`; chained stingers extend it), not automatically per sound, so it is never doubled. All stingers are `pending`, so it does not fire today.
- **rework.js `tone()`** (Trials `ui.trials.start` / `hud.cue.change` fallback) plays `ArcadeAudio.beep` on the `ui` bus (never ducked), not `sfx.legacy`; it ends at the limiter and is silent before a context exists.
- **Decoded memory:** 128 MB, 96 MB when `deviceMemory <= 4` or iOS (§9 sets no value; the review suggested 128). The base64 strings of loaded packs are held in memory as well (file:// delivery needs them to re-decode).
- **No gain/panner node pooling** (a review pattern, not a §9 rule): the director keeps voice handles, so a reused node could be changed through a stale handle.
- **Riser lead-in:** `sfx_phase_riser` has 0.26 s of quiet lead-in (spec §6 wants < 5 ms for SFX). It is scheduled by its manifest `hitAt` 3.98, so asset QA records a note instead of a failure.
- **m4a loops** use `loopByFormat` with a 0.2 s pre-roll (§6.1): an implementation detail, not a deviation.
- Values that match §9: limiter; keyed deepest-wins ducks; pause (music −8 dB + 900 Hz, ambience −10 dB); low-pass 1.2 kHz and heartbeat −8 dB; 15 ms steal fade; `minGapMs` 25 ms; hidden tab 50 ms fade, suspend, 150 ms fade-in; v² sliders with separate mute; iOS silent switch respected; gesture listeners (`pointerdown`, `keydown`, `touchend`, `click`, never removed, resume whenever not `running`); gamepad poll plus hint; `admit()` victims first; quantise rules; `?audiolog=1`. HRTF does not apply (2D game).

---

## 11. Spec items not built yet

1. **Sounds pending generation:** 382 of 435 manifest entries are `pending` (318 sfx: 255 boss, 52 player, 10 enemy, 1 world; 50 ambience: 28 bed loops, 22 one-shots; 10 music stingers; 4 UI). 53 are generated: 28 music and 21 UI (`new`), 4 shared-pack sounds (`existing`). `sfx_player_fire_laser` is `pending` but 1 of its 3 variants is on disk and packed. Effect: Story gameplay sounds are the synth voices (legacy keys) or silent (new events); Trials gameplay is silent apart from music, UI, `tone()` and the laser variant.
2. **Ambience:** no bed or emitter file exists, so the ambience bus is silent (no synth ambience).
3. **Stingers:** all 10 are pending, so there is no boss-intro sting or −18 dB dip (the theme starts at once with the intro impact), no victory, defeat, retry, new-record, unlock or campaign-end stinger, and the stinger duck never fires. `sting_level_start` (`level.start`) and `sting_relic` (`unlock.relic`) have triggers no code emits; `sting_opening` would play through `story.opening` (ui-audio.js) as a plain sound, without the stinger duck.
4. **Short riser:** the planned short riser for no-clip transforms was not built; a short transform plays the tail of the 4 s riser.
5. **Voice bus:** none; the game has no voice lines. The `voice` duck kind exists unused.
6. **Tick-synced emitters:** only the Neon train is emitted (its sound is pending), and its pan sweep is not built (the engine has no pan automation; the train pans at its start x). The Ranch water wheel and Codebreak scanner emitters are not emitted.
7. **Final blow with synth:** boss death samples are pending, so the synth death cue (`235:900`, `165:38`) plays at once (the 0.23 s delay applies to samples only), inside the final-blow window where `sfx.legacy` is ducked −12 dB.
8. **Duck timing of scheduled sounds:** a manifest `duck:"impact"` starts when `play()` is called, not at the sound's scheduled start, so the riser's −4 dB duck happens when the riser is scheduled and the phase hit's about 0.24 s before its peak.
9. **Manifest → index:** `duck` objects, `duck:"voice"` and `minGapMs` are dropped by `build-audio-packs.mjs` (§10.1 item 11). No manifest `music` object, `spatial` or `fallback` fields.
10. **Generation records (spec §7):** the 28 music entries have no `source` record in the manifest.
11. **Trials-only sounds** (prism rail, ricochet mine, echo decoy, targets, counters): none generated, so there is no `trials` pack.
12. **Events not emitted** for lack of a sound-map trigger: `hud.banner`, `phase.shift.blackout`, `pickup.shield.up`, the tell starts of `ceilingSweep`, `shieldPulse`, `drop` and `arenaHazard`.
13. **Human checks not done:** listening and the mix pass (bus gains are starting values), the Safari m4a path (seams were checked with ffmpeg and macOS `afconvert` only), iOS interruption and silent switch, a gamepad-only start on real hardware, and the §8 human playtest list. The automated browser scripts are not playtests.
