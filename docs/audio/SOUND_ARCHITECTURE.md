# Sproto Arcade: sound architecture (step B)

Status: design, ready to implement. Branch `claude/audio-immersive-sound-8c7e47`. Inputs: `~/games/audio-overhaul/AUDIO_SPEC.md` (§2–§8), `AGENTS.md`, `docs/audio/SOUND_QA.md` (cited below as QA-n §m). The sound map (`docs/audio/SOUND_MAP.md` plus `audio/sound_manifest.json`, step C) owns the sound **ids**. This document owns the **runtime**: engine, loading, event names, director and tests. The ids used here are the defaults from QA-3 §6. Where they differ from the sound map, `qa/audio-coverage.test.cjs` reports it.

---

## 1. Current state and problems (summary of SOUND_QA)

**What exists today**
- `legacy.html` (Story, `game.js`) plays through `story-audio.js` (`window.ArcadeAudio`). It has 26 synth voices keyed by `'freq:end'` and 4 sequenced 4-bar synth loops (harbour, neon, flight, vault) shared by 14 levels (QA-1 §1).
- `index.html` (Trials, `rework.js`) is almost silent. Its only sound is a 0.12 s beep, played from its own AudioContext straight to `destination` (QA-1 §0).
- The repo contains no audio files.

**Mix and engine problems**
- One compressor (−10 dB, ratio 8, 30 dB knee) is shared by music and SFX, so SFX pump the music.
- `noise()` starts at full gain, so it clicks.
- Two paths bypass the limiter: game.js's fallback oscillator and rework.js `tone()` (QA-1 §2.4).
- There is no variation, no voice limits, no priority and no panning (QA-1 §2.2–2.3).
- The AudioContext is created only in the Start click, with no `webkitAudioContext` fallback and no resume retry. A gamepad-only start can stay suspended. There is no `visibilitychange` handling (QA-1 §1 "AudioContext lifecycle").

**Music problems**
- 4 placeholder tracks cover 14 levels.
- There is no menu music, boss intro, phase riser, victory, defeat or low-health state.
- `music.phase(2)` cuts mid-bar.
- Music keeps looping under result cards.
- The 5 s transform is silent (QA-3 §3).

**Silent events and dead keys**
- About 21 boss moves are silent, plus every barrage, normal boss hits, pickups, landing and footsteps, menus and UI (QA-1 §1 "Silent story events", QA-2 §7).
- `310:70` is dead.
- Revive, phase-2 hazards and Sheriff shots fall through to the raw triangle sweep.
- The STAGE_BLAST guard mutes every `sound()` on that tick (QA-1 §2.7).

**Missing per-level identity**
- There is no ambience bus and no per-level ambience bed (QA-3 §1).

**Settings**
- There is only a master slider. Its storage `{volume,muted}` is asserted exactly by `qa/story-results-browser.mjs:88` (QA-1 §2.9).

**Delivery on file://**
- fetch/XHR fail, and `<audio>` routed into Web Audio is silent.
- base64 inside a classic `.js` file plus `decodeAudioData` works (measured, QA-1 §5).

---

## 2. Hard constraints

### 2.1 Determinism boundary: the server simulation
`tools/build-server-sim.mjs` builds `dist/arcade-sim.server.js` from these inputs:

| Role | Files |
|---|---|
| `SOURCES` (load order) | `density-attacks.js`, `phase-powerups.js`, `sprite-hitboxes.js`, `levels.js`, `arena-effects.js`, `codebreak.js`, `game.js` |
| Prelude | `runtime/story/sim-math.js`, `runtime/story/replay.js` |
| Entry | `runtime/story/server-entry.js`. It stubs `sound`, `refreshHud`, `showLevelControls`, `announce`, `setOverlay`, `clearLevel` and defines `ui` / `gameScreen` |

`ARCADE_SIM_VERSION` = sha256 of the bundle body. Any byte change inside an extracted declaration changes it. These are extracted, so **never edit them**:
- In `game.js`:
  - `update`, `updateCoop`, `updateLegacyStage`, `updateBoss`, `startMove`, `advanceBossMove`, `attackBoss`, `bossAttackRate`, `healthSection`
  - `hurt`, `movePlayer`, `moveGround`, `moveSaucer`, `updateShield`
  - `fire`, `hitBoss`, `updateBullets`, `boxBlast`, `launchMechaRocket`, `updateHazards`, `updateVaultBeam`, `updateVerseGemLaser`, `enemyShotContact`
  - `defeatBoss`, `startStageShift`, `advanceStageShift`, `enterPhaseTwo`, `refillHearts`
  - `updatePhasePowerups`, `updateCoopPowerups`, `reviveSeat`, `coopKnockout`, `dropSeat`
  - `barrageFall`, `updateLegacyDensity`
  - `startBoss`, `startChase`, `updateChase`, `updateChaseAttacks`
  - `resetRun`, `simState`, `serializeSimState`, `restoreSimState`
- All of `codebreak.js`'s simulation: `updateCodebreak`, `updateCodeAttack`, `updateCodeShots`, `fireCodeWeapon`, `startCodebreak*`, `startCodebreakArena`.
- All of `phase-powerups.js`, `density-attacks.js`, `levels.js` and `sprite-hitboxes.js`, and the simulation parts of `arena-effects.js` (QA-2 §0).

Rules:
1. **Every existing `sound(...)` call stays byte-identical.** No `sound()` call is added or removed anywhere.
2. **No new call of any kind goes into an extracted function.** All new audio is driven from browser-only files that wrap globals, diff state, or receive the browser-only callbacks `setOverlay`, `announce`, `ArcadeDialogue.*` and `ArcadeAudio.*`.
3. **`ARCADE_SIM_VERSION` must not change.** Gate: `node tools/build-server-sim.mjs --check` and `tools/check-server-bundle.mjs` are unchanged and green, and `dist/arcade-sim.server.js` and `runtime/story/sim-version.js` are untouched.
4. **Story replay goldens are unchanged:**
   - `qa/server-sim-goldens.mjs`, with and without `--collision-disabled`;
   - `qa/replay-golden-browser.mjs` (client end hash equals the server's);
   - every hook is read-only: it never writes simulation state, never calls `cosmeticRandom`, `puff`, `startMove` or another simulation function, and never changes a return value or a throw.
5. **This plan edits no line of `game.js`.** Even browser-only parts of `game.js` stay untouched: everything is reached by wrapping from `audio-hooks.js`. Two consequences:
   - the game.js `?v=` key does not change;
   - there is no review risk from simulation-adjacent edits.
6. **Trials (`runtime/core/world.js`, `runtime/weapons/*`, `stages/*`) is reproducible from its seed and its stage tests count `world.events`.** Treat it as simulation too: no audio code inside `world.step` or stage `update`. Read `world` only from outside it.

### 2.2 Audio is never authoritative
- Nothing in the game awaits, branches on, or is gated by audio. That covers `whenReady`, `begin`, lockstep `net.ready` and `world.step`.
- Pack loading never delays Start.
- Audio errors are caught inside the audio files and logged once. A wrapper always runs the original function outside its try/catch, so the original's return value and throw pass through untouched.
- Online co-op: each peer plays its own audio locally. Nothing about audio crosses the network.

### 2.3 file:// with classic scripts
- No fetch, XHR, ES modules or `<audio>`-into-graph.
- Decoded audio comes only from base64 strings inside classic `.js` files: a `<script>` tag, or a `<script>` element injected later, which also works on file://.
- The playtest must load the game over real `file://` **without** `--allow-file-access-from-files` (CI's `qa/browser-cdp.mjs` adds that flag, so CI does not prove this).

### 2.4 Existing contracts that must keep passing unchanged
- `runtime/fixtures/story-audio.test.js`: `ArcadeAudio.levelTracks` has an entry for all 14 level ids, and `tracks[levelTracks[14]]===tracks[levelTracks[2]]==='vault'`. It runs story-audio.js in a bare vm **without** the new engine.
- `qa/story-results-browser.mjs`:
  - `typeof audio==='undefined'` before the first click;
  - after Start: `audio.state==='running'`, `music.playing==='harbour'`, `form===1`, `ducked===false`, `voices.length>=12`, `tracks.length===4`;
  - `sound()` plays every voice key plus `'555:140'`;
  - after `refreshHud()` with `boss.phase=2`, `music.form===2` synchronously;
  - with a suspended Proxy context, `music.playing===null` before `resume()` and `'harbour'` after;
  - pause sets `music.ducked===true`;
  - localStorage `sproto-arcade-audio-v1` deep-equals `{volume,muted}`.
- `qa/story-hud-browser.mjs:96-97`: `feedbackPause` sets `ducked` to true and `feedbackResume` sets it back to false.
- `qa/pixel-bar-browser.mjs`: `#pb-level`, `#pb-mute`, `[data-action=quieter|louder|mute]` behave as today.
- `runtime/fixtures/crash-guard.test.js:181-191`: every local `src="X?v=<hex>"` matches sha256[0:12], and each game page has more than 10 keyed scripts.

---

## 3. Delivery and loading

### 3.1 Files

| Path | What | In git | Ships in `dist/` |
|---|---|---|---|
| `audio/sound_manifest.json` | Spec §7 manifest (step C). Source of truth for ids, bus, group, variants, scope, triggers and metadata | yes | no |
| `audio/{music,ambience,sfx,ui}/<file>.ogg` and `.m4a` | Processed files from `process-audio.mjs`. Variants are `<id>_01`, `<id>_02`, … | yes (sources) | no |
| `audio/packs/index.js` | Generated runtime index (manifest subset, trigger table, pack list with hashes) | yes | yes (page `<script>` tag) |
| `audio/packs/<scope-file>[.<part>].<fmt>.js` | Generated packs, `fmt ∈ {ogg, m4a}`. Examples: `boot.ogg.js`, `encounter-marina.ogg.js`, `encounter-marina.p2.ogg.js`, `trials.m4a.js` | yes | yes (via the index, §3.5) |

Packs are committed so that a plain checkout plays with full audio from `index.html` or `legacy.html` on file://. That is the repo's first-class run mode: PLAY.txt says "Open index.html directly". The cost is a second copy of the bytes, inflated by about 1.33×.

**Size estimate per format:**
- music: 31 loops × ~60 s;
- ambience: ~25 beds × ~45 s;
- SFX: ~300 × 0.8 s;
- stingers.

That comes to about 36 MB for ogg and about 47 MB for m4a. Packs add about 110 MB on top of about 83 MB of sources.

An alternative, if the owner objects to repo growth: keep only the packs and add `--extract <dir>` for asset QA. The tool supports both; the default is to commit both.

### 3.2 `tools/build-audio-packs.mjs` (Node, no ffmpeg)
It **wraps** already-encoded files; it does not re-encode them (encoding is `process-audio.mjs`).

```
node tools/build-audio-packs.mjs            # write audio/packs/*
node tools/build-audio-packs.mjs --check    # rebuild in memory, fail if any committed byte differs (run-all)
node tools/build-audio-packs.mjs --extract <dir>   # write pack contents back out as files (asset QA)
```

1. **Read** `audio/sound_manifest.json`. Take every entry whose `status` is not `synth`, plus its files. Every file key must exist in **both** `.ogg` and `.m4a`; otherwise the tool errors.
2. **Assign** each id to exactly one scope (one of the scopes in §3.4).
3. **Split each scope into parts.** Part 0 holds everything needed to start the encounter: P1 music, ambience and SFX. Part `.p2` holds P2 music, siege music and P2-only beds. Any part over 6 MB splits again (`.2`, `.3`).
4. **Write one pack per part and format**, deterministic (sorted keys, LF, no timestamps):
   ```js
   /* Generated by tools/build-audio-packs.mjs from audio/sound_manifest.json. Do not edit. */
   ArcadeSoundPacks.register("encounter:marina","ogg",{"amb_ocean_dawn":"T2dnUwACAAAA…","mus_boss_marina_p1":"…","sfx_boss_marina_slam_01":"…"});
   ```
5. **Write `audio/packs/index.js`:**
   ```js
   /* Generated by tools/build-audio-packs.mjs. Do not edit. */
   window.ArcadeSoundIndex={
     version:"<12 hex over all part hashes>",
     formats:{ogg:'audio/ogg; codecs="opus"',m4a:'audio/mp4; codecs="mp4a.40.2"'},
     sounds:{"mus_boss_marina_p1":{bus:"music",group:null,variants:1,loop:true,priority:100,maxInstances:1,gainDb:0,
              pitchJitter:0,scope:"encounter:marina",bpm:110,beatsPerBar:4,bars:32,files:["mus_boss_marina_p1"]}, …},
     triggers:{"player.jump":["sfx_player_jump"],"boss.*.p1.*.fire":["sfx_boss_generic_fire"], …},
     scopes:{"boot":{parts:[{name:"boot",ids:[…],ogg:{file:"audio/packs/boot.ogg.js",hash:"0a1b2c3d4e5f",bytes:1834221},m4a:{…}}]},
             "encounter:marina":{parts:[{name:"encounter-marina",…},{name:"encounter-marina.p2",…}]}, …}
   };
   ```
   - `hash` is the first 12 hex of the pack file's sha256.
   - Runtime-only manifest fields:
     - `bpm`, `beatsPerBar` (default 4), `bars` (music and ambience loops);
     - `hitAt` (seconds from the start to the downbeat or impact, for stingers and risers);
     - `duck` (`"impact"` | `"stinger"` | null);
     - optional `loopStart`/`loopEnd` overrides;
     - `loopByFormat.m4a` (`loopStart`/`loopEnd` for the padded `.m4a` of a loop, see §6.1), filled from the report's `m4aLoop` record.
6. **Before any audio exists,** commit an empty index (`sounds:{}`, `triggers:{}`, `scopes:{}`), so the pages, tests and the synth fallback all work from day one.

### 3.3 Format choice at runtime (one format only)
`ArcadeSound.packs.format` is decided once at engine boot, before any pack is requested:
1. Check `document.createElement('audio').canPlayType(formats.ogg)`. If it returns non-empty, the candidate is `ogg` (Chromium, Firefox, and newer Safari only where it decodes). Otherwise the candidate is `m4a`.
2. **Probe.** Decode a ~150-byte Opus file embedded in `sound-engine.js` with a throwaway `OfflineAudioContext(1,48000,48000)`, which needs no user gesture. If decoding rejects, use `m4a`.
3. **Late failure.** If the first real `decodeAudioData` of an `ogg` buffer rejects, switch to `m4a` for the rest of the session and re-request the wanted scopes.

Only the chosen format's packs are ever injected.

### 3.4 Scopes and when they load

| Scope | Contents | Requested | Priority |
|---|---|---|---|
| `boot` | All `ui_*`; core player SFX (shots, jump, dash, shield, hurt, pickups, land and footsteps, heartbeat loop); shared stingers (`mus_sting_boss_intro`, `_phase_riser`, `_phase_riser_short`, `_victory`, `_defeat`, `_retry`, `_unlock`, `_record`, `_campaign_end`); `mus_menu_cabinet`; generic boss fallbacks (`sfx_boss_generic_*`) | After `window.load`, in `requestIdleCallback({timeout:3000})` (with a `setTimeout(1500)` fallback). Never before load | 2 |
| `trials` | Trials-only weapons (prism rail, ricochet mine, echo decoy), counter, target hit, defeat and deflect | `index.html` only, after `boot` | 3 |
| `encounter:<slug>` | That level's P1 music, ambience P1/P2, boss weapon, projectile, move, transform, death and emitter SFX; `.p2` part = P2 or siege music | (a) Title: the selected level on `refreshTitleReadiness` / level change. (b) `begin()` through the `prefetchLevel(index)` wrapper. (c) The next campaign level through `prefetchLevel(next)`, demoted to idle (begins 10 s after P1 music starts) | current = 1, next = 4 |

- **Loader.** One injection runs at a time, from a priority queue:
  ```js
  s=document.createElement('script'); s.src=file+'?v='+hash; s.async=true; s.onerror=…; document.head.append(s)
  ```
  The pack calls `ArcadeSoundPacks.register(scope, fmt, map)`. That stores the base64 strings (compressed, cheap) and resolves `packs.onReady(scope)`. After registration the script element is removed.
  - On error: retry once after 5 s, then give up for the session. The scope's ids then fall back to synth or silence.
- **Decode on demand.** `decodeAudioData` runs (`atob` → `Uint8Array` → `ctx.decodeAudioData(buf.buffer)`, promise and callback forms) only once a context exists and an id is about to be needed:
  - when a scope becomes current: boot SFX, the current encounter's SFX, P1 music and the P1 bed;
  - P2 music and the P2 bed: once boss hp enters health section ≥1, 45 s into P1, or immediately on a phase-2 start.
  - The base64 string is kept so an evicted buffer can be decoded again.
- **Memory budget.**
  - Decoded buffers are capped at 192 MB. The cap is 96 MB when `navigator.deviceMemory<=4` or on iOS.
  - LRU eviction never evicts anything playing or in the current scope.
  - A 60 s stereo loop is about 23 MB decoded at 48 kHz.
- **Release.** The `releaseLevelArt(keep)` wrapper drops the base64 strings and decoded buffers of encounter scopes not in `keep`. `boot` and `trials` are never released.
- **Startup never waits.** No pack loads before `load` plus idle. A missing buffer at play time means fall back (§4.9) and never wait. Decoding the current scope races `whenReady` but never gates it.

### 3.5 `tools/build-web.mjs` and cache keys
- `audio/packs/index.js` is a page `<script>` tag, so build-web copies it already.
- **Problem:** the packs are injected lazily and named only inside the index. The Chromium crawl requests only the `ogg` packs it happens to reach, and never the `m4a` packs.
- **Fix** (WP5): in `staticFiles()`, evaluate the index in a vm and add every part file of every format:
  ```js
  const audioScope={};audioScope.window=audioScope;
  vm.runInNewContext(fs.readFileSync(path.join(root,'audio/packs/index.js'),'utf8'),audioScope);
  for(const scope of Object.values(audioScope.ArcadeSoundIndex.scopes))for(const part of scope.parts)
    for(const fmt of ['ogg','m4a'])if(part[fmt])files.add(part[fmt].file);
  ```
  No `TYPES` change is needed (`.js`). Raw `.ogg`/`.m4a` sources are never added: they are not in the asset regex, and the budget check (§8) fails if any reaches `dist/`.
- **Cache keys:**
  - The pages reference only `audio/packs/index.js?v=<sha12>`, maintained by `tools/refresh-script-keys.mjs`. New tags are inserted as `?v=0` and the tool rewrites them; no code change is needed (its regex already accepts `0`).
  - Each pack URL is built at runtime as `file+'?v='+part.hash`, using the hash from the index.
  - Any pack change therefore changes the index bytes, so the index `?v=` changes, so players fetch the new index and from it new pack URLs.
  - `crash-guard.test.js` does not see packs (they are not in HTML). `qa/audio-coverage.test.cjs` checks that every `part.hash` matches its file.
- **Production:** `deploy-game.sh` precompresses `*.js` with brotli. Base64 of Opus compresses back to about 76%, so the wire cost is close to the raw file size.

---

## 4. Engine

### 4.1 Files and decision
New **`sound-engine.js`** (`window.ArcadeSound`, `window.ArcadeSoundPacks`) and **`music-director.js`** (`ArcadeSound.director`), both loaded **before** `story-audio.js` on both pages. `story-audio.js` stays as the **compatibility facade and synth fallback**:
- it keeps `VOICES`, the 4 sequenced `TRACKS`, `LEVEL_TRACKS` and the `sproto-arcade-audio-v1` settings;
- when `root.ArcadeSound` exists, it routes through it;
- otherwise it keeps its current self-contained graph.

**Why a new file rather than extending story-audio.js:**
1. `story-audio.test.js` loads story-audio.js alone in a minimal vm, and that contract has to keep passing untouched.
2. The engine and director must be unit-testable in Node with a fake AudioContext and a fake clock, without the synth code.
3. The split keeps the synth fallback independent: if the engine is missing or throws, the old behaviour remains.
4. Both pages already load story-audio.js, so it is the natural, stable public surface (`ArcadeAudio`).

Load order:
- **legacy.html:** `audio/packs/index.js`, `sound-engine.js`, `music-director.js` go right before `story-audio.js`. `audio-hooks.js` goes right after `boss-presentation-hooks.js`. `ui-audio.js` goes after `gamepad.js`.
- **index.html:** the same three files go before `story-audio.js`. `trials-audio.js` goes right after `rework.js`. `ui-audio.js` goes after `gamepad.js`.

### 4.2 The `ArcadeAudio` API that must stay compatible (exact current callers)

| Caller | Call |
|---|---|
| game.js:641 `sound()` | `window.ArcadeAudio?.sfx(audio,freq,end,length,volume)` → returns **false** only when the caller should use its own oscillator (no running context) |
| game.js:853, 859 `storyRunStart` | `ArcadeAudio?.music.start(audio,levelId,phase)`; `ArcadeAudio?.music.playing` |
| game.js:880 `trackRun` (every tick) | `ArcadeAudio?.music.phase(2)` while `boss.phase===2` |
| game.js:772 `setOverlay`, 3594/3600 feedback | `ArcadeAudio?.music.duck(bool)` |
| game.js:3628 `returnToTitle` | `ArcadeAudio?.music.stop?.()` |
| game.js:3694-3703, pixel-bar.js:110,178-179 | `ArcadeAudio.volume`, `.muted`, `.setVolume(v)`, `.setMuted(b)`, `.onChange(fn)` |
| rework.js:19 | `ArcadeAudio.muted`, `.volume` |
| tests | `.voices` (≥12), `.tracks` (exactly 4 names), `.levelTracks`, `music.playing/form/ducked` getters |

**Facade semantics after the change:**
- `sfx(audio,f,e,l,v)`:
  1. `ArcadeSound.adopt(audio)`.
  2. If the context is not running, return false.
  3. If `ArcadeSound.legacy(f+':'+e,l,v)` returns true (a sample played), return true.
  4. Otherwise play the synth voice through `ArcadeSound.bus('sfx.legacy')` and return true.
- `music.start(audio,id,phase)`: `adopt(audio)`, then `director.event('run.start',{mode:'story',levelId:id,phase:phase===2||id===11&&0?2:phase,retry:hint})`.
  - `playing` returns the **legacy track name** of that level (`TRACKS[LEVEL_TRACKS[id]].name`) whenever a run's music is active, and `null` in menu or stopped states.
  - `form` is 1 or 2. Ids 11 and 12 report 2 from the start, as today.
- `music.phase(2)`: sets `form=2` **synchronously**, then `director.event('phase.two.start')`. Idempotent: it is called every tick.
- `music.duck(on)`: sets `ducked` synchronously, then `director.event('pause',{on})`.
- `music.stop()`: sets `playing=null`, then `director.event('stop')`.
- Volume and mute: unchanged storage. They set engine master gain = `muted?0:volume`.

### 4.3 AudioContext lifecycle (one context per page, shared by every audio path on it)
- `sound-engine.js` installs capture-phase listeners on `window` at load: `pointerdown`, `keydown`, `touchend`, `click`.
  - **On the first one,** `unlock()` does three things:
    1. creates `new (AudioContext||webkitAudioContext)({latencyHint:'interactive'})`;
    2. calls `resume()`;
    3. plays a 1-sample silent buffer (iOS unlock).
  - **While the state is not `running`,** every later gesture retries `resume()`.
  - **Gamepad:** a 10 Hz `navigator.getGamepads()` poll runs while the state is not `running` and the page is visible. Any button press calls `resume()`. It is harmless if the browser refuses, and the next key or click succeeds.
  - It also listens for `statechange`. On `suspended` or `interrupted` (iOS) while visible and not muted, it waits for the next gesture.
- **Bridge to game.js's `audio`** (no game.js edit):
  - `audio-hooks.js` registers `ArcadeSound.onContext(ctx=>{ if(typeof audio!=='undefined'&&!audio) audio=ctx; })`. `audio` is a top-level `let` in game.js, assignable from a later classic script.
  - The engine's capture listener runs before game.js's `#start` click handler, so `if (!audio && window.AudioContext)` (game.js:3764) sees the shared context. This also holds for gamepad.js's synthetic `$('start').click()`, because synthetic clicks also go through capture.
  - `typeof audio` stays `'undefined'` until the first gesture, so the test is satisfied.
- **`adopt(ctx)`:** if the engine has no context yet, it adopts the passed one (the fallback when game.js created it first). If the engine already has one, it ignores the passed context. In the test's Proxy case, playback stays on the engine's real context; `playing`/`form` semantics are unaffected.
- **Trials:** rework.js `tone()` uses `ArcadeSound.context()` (§5.3).
- **`visibilitychange`:**
  - hidden: master fades to 0 over 60 ms, then `ctx.suspend()`;
  - visible: `ctx.resume()` and master fades back.
  - Sample loops resume exactly, because `currentTime` freezes. The synth sequencer already re-syncs in `pump`.

### 4.4 Bus graph (spec §3)
```
voices ─► group gain ─► bus gain ─► bus duck ─► [bus filter] ─► user slider ─► master(user: volume/mute) ─► limiter ─► destination
music:    track gains (per loop/stinger, director-owned) ─► music.filter (lowpass, 20 kHz idle) ─► music.duck ─► music.user (Music slider) ─► master
          music.synth (legacy sequencer, a director-owned track gain) ─┘
ambience: bed gains + emitters (StereoPanner) ─► amb.duck ─► amb.user (= SFX slider) ─► master
sfx:      sfx.player / sfx.enemy / sfx.boss / sfx.world / sfx.legacy(gain 1.5, synth only) ─► sfx.duck ─► sfx.glue (Compressor −14 dB, ratio 3, 5 ms/120 ms) ─► sfx.user (SFX slider) ─► master
ui:       ui ─► master (never ducked)
limiter:  DynamicsCompressor threshold −6 dB, knee 0, ratio 8, attack 0.002, release 0.12
```

Starting bus gains (to tune by ear):

| Bus | Gain |
|---|---|
| music | −6 dB |
| ambience | −3 dB |
| sfx | 0 dB |
| ui | −6 dB |
| sfx.legacy | 1.5 (keeps the old synth mix) |

- There is no voice bus. "The Voice" lines (for example `mus_sting_voice_insert_coin`) are stingers on the music bus.

**Sliders:**
- Master is `sproto-arcade-audio-v1` `{volume,muted}`, **unchanged**.
- Music and SFX live in a **new key** `sproto-arcade-audio-mix-v1` = `{music:1,sfx:1}` (0–1, steps of 0.05). They are exposed as `ArcadeSound.mix` and shown in the Pixel Bar Audio tab (WP4).

### 4.5 Ducking (spec §3)
| Kind | Target | Depth | Attack / hold / release |
|---|---|---|---|
| `impact` (ids with `duck:"impact"`: boss slams, shield pulse, sweeps, quakes, death hits) | music.duck | −4 dB | 30 ms / 250 ms / 300 ms |
| `stinger` (director plays any `mus_sting_*`) | the current track's gain | −8 dB | 30 ms / stinger length / 300 ms |
| `finalBlow` | music.duck, amb.duck, and sfx.player/enemy/world (**not** sfx.boss or ui) | −30 dB | 10 ms / 200 ms / 400 ms |
| `pause` (`music.duck(true)`) | music.duck and amb.duck | −10 dB (today's 0.5→0.16), plus music.filter at 900 Hz | 80 ms |

Overlapping ducks combine as a minimum: the deepest one active wins.

### 4.6 Voices, priority and variation (spec §4)
- **Per id:** `maxInstances` (default 4).
- **Per group caps:** sfx.boss 10, sfx.player 8, sfx.enemy 8, sfx.world 6, ui 4, ambience emitters 4 (+2 beds), music 2 loops + 2 stingers.
- **Priority:** manifest `priority`, with defaults boss 90 > player 70 > enemy 50 > world 30 > ui-repeat 10. When a cap is full, the oldest voice with priority ≤ the new one is stolen with a 15 ms fade. Otherwise the new voice is dropped.
- **Coalescing:** the same id within 25 ms is not restarted; the running voice gets +1.5 dB instead. This absorbs multi-tick frames and co-op catch-up.
- **Frame budget:** at most 24 one-shots start per animation frame. If more than 8 simulation ticks run without an animation frame in between (test harnesses calling `update()` thousands of times, replays, catch-up), one-shots are suppressed until the next frame. State tracking continues. This prevents floods in `qa/story-hud-browser.mjs`-style loops.
- **Variation:**
  - `variants>1`: random choice without an immediate repeat.
  - Pitch through `playbackRate` = 1 ± `pitchJitter` (default 0.03; 0.06 for ids with group `world` footsteps or `*_impact*` / `*_hit*`).
  - Gain ±1.5 dB.
  - The engine uses its own xorshift RNG, never `Math.random` shared with game code. It does not touch the simulation either way.
- **Synth fallback voices** get the same pitch jitter applied to `from`/`to`. `noise()` gets a 3 ms attack ramp to fix the click (story-audio.js, WP1).

### 4.7 Panning (2D)
`StereoPannerNode` (an equal-power `PannerNode` on older Safari):
- `pan = clamp(((x-viewLeft)/viewWidth)*2-1, -1, 1) × 0.6`.
- Story arena x is screen x, so `viewLeft=0`, `viewWidth=W=1280`.
- Trials: `viewLeft=w.camera.x`, `viewWidth=1280`.
- Music, beds and UI are never panned. Emitters may automate pan over time.

### 4.8 Public API (frozen interface for WP2–WP5)
```js
window.ArcadeSound = {
  // context
  context(): AudioContext|null,               // existing context, or null before the first gesture
  unlock(): void,                             // gesture path (installed automatically)
  adopt(ctx): AudioContext|null,
  onContext(fn): ()=>void,                    // fn(ctx) once a context exists (immediately if it does)
  get state(): 'none'|'suspended'|'running'|'interrupted'|'closed',
  now(): number,                              // ctx.currentTime or 0
  bus(name): AudioNode|null,                  // 'master','music','music.synth','ambience','sfx','sfx.player','sfx.enemy','sfx.boss','sfx.world','sfx.legacy','ui'
  // playback
  play(id, opts?): Voice|null,                // opts {delay, at, gainDb, rate, pan, x, viewLeft, viewWidth, loop, offset, fadeIn, bus, priority}
  emit(event, opts?): Voice|null,             // event → ids via triggers (§5.5), then play(first id with a decoded buffer); null if none
  has(id): boolean,                           // decoded buffer ready
  stop(voiceOrId, {fade=0.05}?): void,
  legacy(key, length, volume): boolean,       // from ArcadeAudio.sfx; resolver → emit; false → synth
  setLegacyResolver(fn): void,                // fn(key) → {event, x?, delay?} | null   (installed by audio-hooks.js)
  duck(kind, on=true): void,                  // 'impact' | 'finalBlow' | 'pause' (stinger ducks are director-owned)
  onFrame(fn): ()=>void,                      // engine rAF tick (presentation pollers)
  panFor(x, viewLeft=0, viewWidth=1280): number,
  packs: { format, want(scope, priority), release(scope), ready(scope): boolean, onReady(scope, fn), decode(ids): Promise },
  mix: { music, sfx, setMusic(v), setSfx(v), onChange(fn) },
  director,                                   // music-director.js (§6)
  debug: { enabled, log: [] }                 // ?audioDebug=1 or localhost: ring buffer of {t, kind:'event'|'state'|'play'|'miss', name}
};
window.ArcadeSoundPacks = { register(scope, fmt, map) };
```
Every method is a no-op and never throws when there is no context, no index or no Web Audio.

### 4.9 Fallback (spec §4)
`ArcadeSound.legacy(key)` → resolver → event → triggers → ids. The first id with a **decoded** buffer plays. If there is none, it returns false, and `ArcadeAudio.sfx` plays the synth `VOICES` entry (or the triangle sweep). New events with no buffer are silent no-ops, logged once with `debug.enabled`. Music with no buffer uses the legacy synth sequencer (§6.4).

---

## 5. Event layer

### 5.1 Conventions
- **Slugs** (level id → slug):
  - 1 marina, 13 redkev, 2 lastlight, 14 sprotel, 3 mudline, 4 ranch, 5 neon, 6 circuit, 7 moonkeep, 8 crown, 9 hatchery, 10 verse, 11 rooftop, 12 codebreak.
  - Trials: `parseInt(w.stage.id)`.
- **`<phase>`** is 1 or 2.
- **`<row>`:**
  - `A|B|C` for sheet rows 1–3 (`row = 1 + variant`) on ids 1–13;
  - for Sprotel, the animation name (`beerThrow, cocktailThrow, marlin, diskLaser` in P1; `beerStick, cocktailCannon, snacks, marlin, diskLaser, soundWave` in P2);
  - `H` for heavy or missile projectiles.
- **SFX events** go through `ArcadeSound.emit(name, opts)`. **Director events** go through `ArcadeSound.director.event(name, payload)`; they are a separate namespace, never triggers.
- **Static event list:** each hook file declares its events as a JSON array between markers, so `qa/audio-coverage.test.cjs` can read them without running the game:
  ```js
  const EVENTS=/* audio-events:begin */["player.jump","player.land","boss.<slug>.p<phase>.<row>.windup", …]/* audio-events:end */;
  ```
- **Legacy key table:** `audio-hooks.js` declares it between `/* audio-legacy:begin */ … /* audio-legacy:end */` as JSON.

### 5.2 Story: `audio-hooks.js` (WP2, legacy.html only, loaded after `boss-presentation-hooks.js`)

**Wrapping pattern** (as in boss-presentation-hooks.js):
```js
const o=X; X=function(){ let pre; try{pre=snap()}catch{} const r=o.apply(this,arguments); try{observe(pre,arguments,r)}catch(e){logOnce(e)} return r; };
```
- Wrappers only read state.
- They pass through untouched when `ArcadeAudioHooks.enabled===false`. That kill switch exists for the determinism test.
- On install, the file reads the current `mode` and seeds the director. `loadInitialLevel()` has already run, so the title state was set before the wrapper existed: `mode==='title'` or `'loading'` means `director.event('menu')`.

**A. Wrapped globals and the events they produce**

| Wrapped | Kind | Emits |
|---|---|---|
| `update()` | simulation, read-only after the call | **Per-tick diff** (table B) |
| `begin(index,…)` | browser | After the call: reseed the diff snapshot; `packs.want('encounter:'+slug, 1)` |
| `retryCurrentPhase()`, `restartFullRun()` | browser | Before the call: `director.hint('retry')`. That makes the next `run.start` carry `retry:true` |
| `returnToTitle()` | browser | Reseed the snapshot (music.stop and setOverlay('title') already reach the director) |
| `setOverlay(next,label,…)` | browser (stub on server) | `director.event('screen',{mode:next,label})`: `title`, `coach`, `play`, `paused`, `lost`, `clear`, `won`. For `won`: `label==='Campaign clear'` means campaign end; `'Connection lost'` or `'Match cancelled'` means results only. `lost` also emits `story.knockout` |
| `announce(message,frames)` | browser (stub) | `hud.banner` (UI whoosh); `director.event('banner',{message,frames})` |
| `setCue(message)` | browser | On an edge into an urgent cue (same regex as game.js:1224): `hud.cue.urgent` (`SHIELD NOW` → `hud.cue.shield`); a change to non-empty text: `hud.cue.change` (quiet tick, max 1 per 0.5 s) |
| `prefetchLevel(index)` | browser | `packs.want('encounter:'+slug(index), index===levelIndex?1:4)` |
| `releaseLevelArt(keep)` | browser | `packs.release` for every encounter scope not in `keep` |
| `refreshTitleReadiness()` | browser | `packs.want('encounter:'+slug(levelSelect.value),1)` |
| `hurt()` | simulation, read-only | Compare `player.hp`, `inv`, `godHits` and `player.shield` before and after. Shield up with no change: `player.shield.block`. `godHits` changed: `player.hit.god`. The hit itself comes from legacy `135:47` |
| `hitBoss(shot,damage)` | simulation, read-only | Boss hp dropped: `boss.<slug>.hit` with `{kind: shot.shape, damage, x: shot.x}` (weak 3× stays legacy `750:970`). Codebreak P1 immune (hp unchanged, a new `impacts` entry): `boss.<slug>.hit.blocked` |
| `enemyShotContact(shot)` | simulation, read-only | Contact is true while `player.dash>0`: `player.dash.evade` (once per shot, WeakSet) |
| `ArcadeBossSheets.drawBoss` (property) | presentation | **Pose sync** (§5.4): `boss.<slug>.p<phase>.<row>.windup`, `…fire` |
| `ArcadeBossSheets.recordProjectileLaunch` (property; called by boss-presentation-hooks for every enemy shot, hazard column, vault beam, code shot or lane, and Verse laser) | presentation | `proj.<slug>.p<phase>.<row>.launch` with `{x, size}` (row from `variant`; `size>=1.15` → `H`). A per-projectile whoosh; maxInstances 3 per id |
| `ArcadeBossSheets.addProjectileHit` (property) | presentation | `proj.<slug>.p<phase>.impact.<kind>`, kind ∈ `hit|guard|water|bounce`, `{x}` |
| `ArcadeHub.recordBest` (property) | browser | Returns `improved`: `director.event('record')` (the stinger plays after the victory sting) |
| `ArcadeDialogue.onClear(info)` (property, chained) | browser | `info.opened.length`: `director.event('unlock')` |
| `ArcadeStoryCoop.restore` (property) | browser | Reseed the snapshot after a desync restore |

**Do not wrap `startMove`.** `enterPhaseTwo` runs it speculatively and then restores `boss={...saved}` (game.js:2163-2169). A move start is detected only by the post-`update()` diff, through `boss.step` or `boss.move` changing. A restored boss produces no event.

**B. Per-tick diff after `update()`**
Snapshot is a plain-value copy. Compare by value, never by identity: `boss` can be replaced.

| Change | Event |
|---|---|
| `player.grounded` false→true (not flying) | `player.land` (`vy` before landing ≥ 12 → `{heavy:true}`) |
| `player.airJump` true→false with legacy jump in the same tick | the resolver turns `195:400` into `player.jump.air` (flag set by the diff of the previous tick's `airJump`) |
| `floor(player.distance/24)` changes while grounded and walking, not flying or naval | `player.footstep` (max 1 per 8 ticks) |
| `player.crouch` false→true | `player.crouch` |
| `player.shield` >0→0 | `player.shield.end` |
| `player.shieldWait` >0→0 | `player.shield.ready` |
| `player.dashWait` >0→0 | `player.dash.ready` |
| `player.hp` drops to 1 (≤25% of MAX_HP 5) / rises above 1 / any mode≠play | `director.event('lowhealth',{on})`. Co-op: minimum over standing local seats; online: the local seat (`coopConfig.seat`) |
| `player.hp` rises (not at a phase change) | `pickup.heart.collect` |
| hp refilled at phase 2 | `phase.refill` |
| `phasePowerupsState.items.pickups` gains an id | `pickup.<life→heart|shield>.spawn` `{x}` |
| A pickup with `expiresAt - time === 60` | `pickup.<kind>.expire_warning` |
| A pickup is gone and `time >= expiresAt` | `pickup.<kind>.expire`. Gone before then: `pickup.<kind>.collect` (feedback-link.js:35-46 logic) |
| `items.shieldUntil` set, or co-op `p.shieldUntil` | `pickup.shield.up` |
| `items.absorbedAt` changes | `pickup.shield.absorb` |
| `shieldUntil` passes with no absorb | `pickup.shield.end` |
| `players[i].hp`→0 / `reviveProgress` rises / `connected` false | `coop.seat.down` / `coop.revive.progress` (max 1 per 20 ticks) / `coop.seat.drop` |
| `boss.step` or `boss.move` changes (new move) | `boss.<slug>.move.<move>.start` (set pieces: `ceilingSweep`, `shieldPulse`, `rush`, `drop`, `arenaHazard`, signatures). Pose windup and fire are separate (§5.4) |
| `boss.section` increases | `director.event('boss.section',{section})` |
| `phaseShift` 0→≥1, or Codebreak `boss.shift` 0→≥1 | `director.event('phase.shift.start')`; `boss.<slug>.transform.start` (5 s transform foley, synced to the clip's first step) |
| `phaseShift` reaches `STAGE_BLACKOUT` (82) | `phase.shift.blackout`; `director.event('ambience.crossfade')` |
| `boss.phase` 1→2 | `director.event('phase.two.start')` (the riser hit, also signalled by `music.phase(2)`) |
| `transition` 0→>0 with `boss.hp===0`, or Codebreak `boss.wreck` 0→1 | `director.event('boss.defeat',{slug})` (final blow) |
| `densityShots.length` 0→>0 / >0→0 | `boss.<slug>.barrage.start` + `director.event('barrage',{on:true})` / `boss.<slug>.barrage.end` + `{on:false}` |
| A density shot reaches `age===delay` (launch), grouped per tick | `boss.<slug>.barrage.wave` `{x}` |
| `mode` changes | Kept for gating: one-shots are emitted only while `mode==='play'` |
| Neon P2 (id 5, `boss.phase===2`) and `time%316===0` | `arena.neon.train` with pan automation from x 336→960 over 154 ticks (reversed on odd `floor(time/316)`), matching `drawTransitMotion` (arena-effects.js:430-447) |

**C. Per-frame poller** (`ArcadeSound.onFrame`)
While `phaseShift>0` or `boss.shift>0`, it reads `storyTransition.position(boss)` (top-level `const` in game.js, reachable by name):
- `remaining = pos!==null ? (299-pos)/60 : isCodebreak() ? (80-boss.shift)/60 : (96-phaseShift)/60`
- `running = mode==='play'`
- It calls `director.event('phase.shift.progress',{remaining,total:pos!==null?5:remaining0,running})`.
- **Sprotel and missing clips:** the transition clock plays the 96 simulation ticks (1.6 s), and the director uses `mus_sting_phase_riser_short`.

### 5.3 Trials: `trials-audio.js` (WP3) and two small `rework.js` edits
**rework.js edits (only these two):**
1. `tone(hz)` (line 19): `if(window.ArcadeSound?.emit(hz===580?'hud.cue.change':'ui.trials.start'))return;` before the existing body, and `audio??=window.ArcadeSound?.context()??new (…)`. The old body stays as a fallback when the engine is absent.
2. `globalThis.ArcadeApp` gets the getter `get transition(){return world?.state==='transition'?trialTransition?.position(world)??null:null;}`. `trialTransition` is private to the closure.

**Per-step hook.** rework.js calls `globalThis.ArcadeBossSheets?.projectileHitsTrial?.(world)` after each advanced `world.step` (rework.js:230). `trials-audio.js` wraps that **property**. After calling the original (whose launch queue `attackPose` reads), it does the following:
- **`w.events`,** deduped on array identity (the same array survives `lost`/`clear`, QA-2 §1.6):
  - `hit` → `player.hit`; `counter` → `trials.counter.<rule>`; `pickupShield` → `pickup.shield.absorb`; `phasePickup` → `pickup.<life→heart|shield>.collect`;
  - `targetHit` → `trials.target.hit` (`{source}`; `prism-*` → `trials.weapon.prism.hit`); `targetDefeat` → `trials.target.defeat`; `targetDeflect` → `trials.target.deflect`;
  - `phase` → `director.event('phase.shift.start')`; `loss` → `director.event('screen',{mode:'lost'})`; `clear` → `director.event('boss.defeat')`, then `screen clear`;
  - stage `reflection` / `coverReturn` → `trials.reflection`.
- **Pose sync:** `pose=ArcadeBossSheets.attackPose(w)` (pure, the same call `drawMachine` makes), then the same rules as §5.4 with `slug(parseInt(w.stage.id))` and `phase=w.phaseIndex+1`. Skipped unless `w.state==='playing'`.
- **Per-projectile launch:** its own WeakSet. A hazard with `!h.density`, `h.age>=h.windup`, `h.age<=h.windup+1` and (moving or beam) → `proj.<slug>.p<phase>.<row>.launch` (row from `ArcadeBossSheets.weaponVariant(w,h)`; `missile`/`pressure` → `H`). Density hazards born this tick are grouped as `boss.<slug>.barrage.wave`. `w.densityBarrage` null↔set → `barrage.start/end` and director `barrage`.
- **Player diffs** (`w.player`):
  - `grounded` → `player.land`;
  - `vy` set to -13 → `player.jump` / `player.jump.air` (`airJump` flip);
  - `dash` 0→11 → `player.dash`;
  - `shield` 0→45 → `player.shield.up`;
  - new shot ids: `auto-*` → `player.fire` (max 1 per 9 ticks), `beam-*` → `player.redlaser.fire` (jet: `player.jet.missile`), `ball-*` → `player.heavy.fire`, `torpedo-*` → `player.torpedo.fire`, `water-mine-*` → `player.watermine.fire`, `prism-*` → `trials.weapon.prism.fire`, `mine-*` → `trials.weapon.mine.fire`;
  - `bounces` increments → `trials.weapon.mine.bounce`;
  - new effects: `blast` → `player.bomb.explode` / `trials.weapon.mine.blast`, `decoy` → `trials.weapon.decoy.deploy`, `navalSplash` → `proj.splash`;
  - `w.pickups` gains or loses → `trials.weapon.pickup.spawn` / `.collect`; `w.weapons.snapshot()` changes → `trials.weapon.switch` (or `.empty`);
  - `w.phasePowerups.pickups` diff → `pickup.<kind>.spawn` / `.expire` / `.expire_warning`;
  - hp ≤1 → `director.event('lowhealth')`.

**Per-frame poller** (`ArcadeSound.onFrame`, reading `ArcadeApp.world` and `ArcadeApp.paused`):
- World identity changes, or `world.attempt` increments, or `world.tick` resets:
  - `director.event('run.start',{mode:'trials',levelId,phase:w.phaseIndex+1,retry:attempt>0})`;
  - `packs.want('encounter:'+slug,1)`;
  - release other encounter scopes, except the next stage's.
- `world===null` (main menu) → `director.event('menu')`.
- `paused` → `director.event('pause',{on})`.
- `w.state==='transition'` → `director.event('phase.shift.progress',{remaining: ArcadeApp.transition!==null?(299-ArcadeApp.transition)/60:(90-w.transitionTick)/60, running:!paused})`.
- A `MutationObserver` on `#curtain` (`hidden`, `data-mode` ∈ `menu|paused|lost|clear`) gives `screen` events. Initial state is read at install.

### 5.4 Boss weapon animation sync (windup and fire on the right frame)
The source of truth is the pose that is **actually drawn**:
- **Story:** every boss drawing path calls `ArcadeBossSheets.drawBoss(ctx,id,phase,pose,box)`:
  - regular bosses: game.js:2921;
  - chase: game.js:3358;
  - Codebreak: codebreak.js:519/530.

  The `pose` it receives is already resolved from `legacyPose` / `releasePose` / `barragePose`, the chase and Codebreak frame formulas, and Moonkeep's `combatWeaponVariant`. So the wrapper needs **no duplicate pose maths**.
- **Trials:** `attackPose(w)` is the same function `drawMachine` uses (boss-sheets.js:522).

**Per owner** (story: `id`; trials: the world), keep `prev={row,column,animation,frame,release,tick}`. Skip:
- the second `drawBoss` call of a frame (`ctx.globalCompositeOperation==='lighter'`, the hit-flash pass, or the same `time` as `prev.tick`);
- any frame with `phaseShift`, `boss.shift`, `!boss.hp` or `densityShots.length`. Barrage poses go to `barrage.wave` instead.

| Boss | `.windup` | `.fire` |
|---|---|---|
| Ids 1–13 (4 frames: 0 anticipation, 1 lock, 2 muzzle, 3 recoil) | `row>=1 && column===0` and not (`prev.row===row && prev.column===0`). That is the first anticipation frame | `column===2` and (`prev.column!==2` or `prev.row!==row` or (`pose.release` and `pose.release!==prev.release`)). `releasePose` returns a new `release` object per recorded launch, so multi-shot moves re-fire on each muzzle flash. Minimum 3 ticks between fires on the same row unless `release` changed |
| Sprotel (id 14, 16 frames, release at 8) | `animation ∉ {idle,walk}`, `frame<8`, and (`prev.animation!==animation` or `prev.frame>=8`) | `8<=frame<=11` and (`prev.frame<8` or `prev.animation!==animation`). Later shots in the active window (for example beer at t=24, disk laser at 8/16/24) come only through `proj.*.launch`, because `releasePose` excludes Sprotel |
| Codebreak | Column 0 occurs when `frame===1 && age<frames[0]-12` (codebreak.js:498); same rule as ids 1–13 | Same rule |
| Big Swole `ceilingSweep` | Same rule, but `releasePose` returns the fallback (excluded) | `legacyPose` column 2 at t=0 |

- Events are `boss.<slug>.p<phase>.<row>.windup` and `.fire`, with `{x: boss.x}` (story) or the machine box centre (trials).
- Timing: the event fires in the frame the pose is drawn. Story `update()` runs before `render()` in the same rAF, so per-projectile launches play up to one frame before the muzzle frame paints. That is within the 16 ms target.
- Move-level set pieces (`boss.<slug>.move.<move>.start`) come from the §5.2 B diff. Legacy move impacts keep playing through `sound()`.

### 5.5 Trigger resolution
`emit(event)`:
1. Try the exact event in `triggers`.
2. Then try wildcard patterns (`*` matches exactly one dot segment), most specific first (fewest `*`), ties in manifest order.
3. Each match lists ids. Play the first id with a decoded buffer.

This lets the sound map key, for example, `boss.marina.p1.*.windup` to `sfx_boss_marina_p1_windup` and `boss.*.p*.*.fire` to `sfx_boss_generic_fire`.

### 5.6 Legacy `'freq:end'` key → event (installed with `ArcadeSound.setLegacyResolver`)
The resolver runs in the browser with game context (`isNaval()`, `isFlying()`, `isCodebreak()`, `LEVELS[levelIndex].id`, `levelIndex`, `player`, `boss`). Existing call sites stay untouched and get samples.

| Key | Condition | Event | Default id(s) |
|---|---|---|---|
| `500:250` | flying / Codebreak / else | `player.fire` with `{vehicle}` | `sfx_player_shot_laser` / `sfx_player_shot_tracking` / `sfx_player_shot_spark` |
| `195:400` | `airJump` flipped this tick | `player.jump.air` / `player.jump` | `sfx_player_jump_air` / `sfx_player_jump` |
| `470:155` | naval / flying / ground | `player.dash` `{vehicle}` | `sfx_player_dash_boat` / `_ufo` / `sfx_player_dash` |
| `480:850` | — | `player.shield.up` | `sfx_player_shield_up` |
| `590:860` | jet (id 7) / else | `player.missile.fire` | `sfx_player_jet_missile` / `sfx_player_missile` |
| `215:560` | naval / else | `player.torpedo.fire` / `player.redlaser.fire` | `sfx_player_torpedo` / `sfx_player_redlaser` |
| `260:430` | — | `player.bomb.throw` | `sfx_player_bomb_throw` |
| `260:630` | naval / else | `player.watermine.fire` / `player.heavy.fire` | `sfx_player_watermine` / `sfx_player_beachball` |
| `750:970` | — | `boss.hit.weak` | `sfx_boss_hit_weak` |
| `135:47` | — | `player.hit` | `sfx_player_hurt` |
| `102:42` | — | `boss.<slug>.move.quake.impact` | `sfx_boss_<slug>_quake` → `sfx_boss_generic_quake` |
| `97:38` | — | `boss.<slug>.move.drop.impact` | `sfx_boss_<slug>_slam` → `sfx_boss_generic_slam` |
| `170:72` | — | `player.bomb.explode` (story-audio.js mislabels it as a boss voice) | `sfx_player_bomb_explode` |
| `380:65` / `138:65` | — | `boss.<slug>.move.rift.column` / `….eruption.column` | `sfx_boss_rift_column` / `sfx_boss_eruption_column` |
| `190:68` | — | `boss.<slug>.mecha.rocket` | `sfx_boss_mecha_rocket` |
| `340:110` | — | `boss.rooftop.shot` | `sfx_boss_rooftop_shot` |
| `570:130` | — | `arena.<slug>.vaultbeam` | `sfx_arena_vault_beam` (Redkev: `sfx_arena_redkev_brush`) |
| `320:730` / `890:185` | — | `boss.verse.gemlaser.charge` / `.fire` | `sfx_boss_verse_gem_charge` / `_fire` |
| `940:150` | — | `boss.codebreak.beam` | `sfx_boss_codebreak_beam` |
| `300:62` | — | `boss.<slug>.move.ceilingSweep.impact` | `sfx_boss_<slug>_sweep` → `sfx_boss_generic_sweep` |
| `230:44` | — | `boss.<slug>.move.shieldPulse.impact` | `sfx_boss_shield_pulse` |
| `235:900` | — | `boss.<slug>.death` with **`delay:0.2`** (after the final-blow gap, §6.5) | `sfx_boss_<slug>_death` → `sfx_boss_generic_death` |
| `165:38` | — | `boss.codebreak.death` with `delay:0.2` | `sfx_boss_codebreak_death` |
| `310:70` | dead today (muted at `shift===1`, game.js:638) | `boss.codebreak.summit` (unreachable; the director's shift riser replaces it) | — |
| `520:880` | — | `coop.revive` | `sfx_coop_revive` |
| `${380+levelIndex*35}:140` | key equals the current level's value | `arena.<slug>.hazard` | `sfx_arena_hazard_<slug>` |
| `300:100` / `710:100` | Codebreak | `boss.codebreak.shot` with `{variant}` | `sfx_boss_codebreak_shot` |
| `${155+23i}:${37+12i}` | muted by game.js:638 (STAGE_BLAST) | never reaches the engine | — |

**Note:** `500:250` sounds only on every other shot (`time%18<9`, game.js:1529). That stays: it is a simulation call site. The sample covers the cadence.

---

## 6. Music director (`music-director.js`)

### 6.1 Tracks and tempo
Every loop is a whole number of bars. Metadata comes from the manifest (`bpm`, `beatsPerBar`=4, `bars`). The target is 24–40 bars and ≤75 s.

| Track id | Use | BPM |
|---|---|---|
| `mus_menu_cabinet` | title, Pixel Bar, Trials menu, results bed | 110 |
| `mus_boss_marina_p1` / `_p2` | id 1 | 110 |
| `mus_boss_redkev_p1` / `_p2` | id 13 | 112 |
| `mus_boss_lastlight_p1` / `_p2` | id 2 | 116 |
| `mus_boss_sprotel_p1` / `_p2` | id 14 | 120 |
| `mus_boss_mudline_p1` / `_p2` | id 3 | 120 |
| `mus_boss_ranch_p1` / `_p2` | id 4 | 112 |
| `mus_boss_neon_p1` / `_p2` | id 5 | 118 |
| `mus_boss_circuit_p1` / `_p2` | id 6 | 124 |
| `mus_boss_moonkeep_p1` / `_p2` | id 7 | 124 |
| `mus_boss_crown_p1` / `_p2` | id 8 | 112 |
| `mus_boss_hatchery_p1` / `_p2` | id 9 | 116 |
| `mus_boss_verse_p1` / `_p2` | id 10 | 128 |
| `mus_chase_rooftop` | id 11 (single phase) | 170 |
| `mus_climb_codebreak` | id 12 climb | 132 |
| `mus_boss_codebreak_siege` | id 12 siege | 132 |

Stingers on the music bus (boot scope), each with `hitAt`:
- `mus_sting_boss_intro` (~1.7 s, with the downbeat marker);
- `mus_sting_phase_riser` (≈5.0 s, `hitAt` ≈4.95);
- `mus_sting_phase_riser_short` (≈1.6 s);
- `mus_sting_victory`, `mus_sting_defeat`, `mus_sting_retry`, `mus_sting_unlock`, `mus_sting_record`, `mus_sting_campaign_end`, `mus_sting_voice_insert_coin`.

Plus `sfx_heartbeat_loop` (sfx.world).

**Bar maths:**
- `bar = beatsPerBar*60/bpm`
- `nextBar(t) = t0 + ceil((t - t0)/bar - 1e-6)*bar`, where `t0` is the loop's start time.
- Loops use `AudioBufferSourceNode.loop` with:
  - `loopStart = lead`;
  - `loopEnd = lead + bars*bar`;
  - `lead = buffer.duration - bars*bar` if that is between 0 and 0.06 s (AAC priming), else 0.
- Explicit loop points win over that rule. Every music loop has them, from `tools/encode-loop-m4a.mjs`:
  - AAC smears the first and last frame of a file (the encoder sees silence past each edge), so a gapless loop of a whole `.m4a` clicks even when its `.ogg` is clean.
  - The tool re-encodes each loop's `.m4a` from its `.ogg`, wrapped in its own audio: the last 9,600 samples (0.2 s) before, the first 9,600 after.
  - It records `m4aLoop {sampleRate, loopSamples, prerollSamples, padSamples}` in the report. The pack index then gets `loopStart 0`, `loopEnd = loopSamples/sampleRate` (the decoded `.ogg` length, without Opus pre-skip) and `loopByFormat.m4a = {loopStart: 0.2, loopEnd: 0.2 + loopEnd}`.
  - The engine tags each decoded buffer with its pack format and picks the matching loop points, so offsets and wraps stay inside the loop region in both formats.
  - `tools/audio-asset-qa.mjs` checks the `.m4a` seam on that region; `node tools/encode-loop-m4a.mjs --check` checks the records. Run the tool again for every new or reprocessed loop (ambience beds included), then rebuild the packs.
- Every start, stop and crossfade is scheduled ≥50 ms ahead with `start(when)` and gain ramps. A 25 ms `setInterval` plus `onFrame` drives `director.update(now)`.

### 6.2 States
- Base states: `silent` (no context), `menu`, `boss_intro`, `boss_p1`, `chase`, `climb`, `phase_shift`, `boss_p2`, `siege`, `victory`, `results`, `defeat`, `retry` (transient), `campaign_end`.
- Modifiers: `paused`, `low_health`, `barrage`, `final_section`.

| From | Event (source) | To | Music |
|---|---|---|---|
| any | `menu` / `screen title` / `stop` / Trials `world===null` | `menu` | Run music and beds fade out over 0.6 s. `mus_menu_cabinet` fades in over 1.0 s, from bar 0 if not already playing. Plays as soon as a context exists (first gesture) |
| `menu`, `results` | `run.start` phase 1, not retry (story begin; Trials start) | `boss_intro` | Menu fades over 0.4 s. `mus_sting_boss_intro` starts at once; the versus banner `announce(name•tag,100)` lasts ≈1.7 s. P1, chase or climb theme bar 0 at `t0+hitAt`. The P1 bed fades in over 1.5 s. Trials (no banner): the same sting, 0.8 s version (`hitAt` of the short cut) |
| `boss_intro` | timer `hitAt` | `boss_p1` / `chase` (id 11) / `climb` (id 12) | The theme loops |
| any run | `run.start` phase 2 (P2 checkpoint, practice P2, Codebreak arena checkpoint) | `retry`, then `boss_p2` / `siege` | `mus_sting_retry` (~0.6 s), then P2 at bar 0 |
| `defeat` | `run.start` with retry | `retry`, then the phase state | `mus_sting_retry`, then that phase's theme at bar 0 (no intro dip) |
| `boss_p1`, `climb` | `phase.shift.start` | `phase_shift` | See §6.3 |
| `phase_shift` | riser hit (`hitAt` reached) or `phase.two.start` / `music.phase(2)` | `boss_p2` / `siege` | P1 fades out over 1 beat; P2 or siege **starts at bar 0 on the first P1 bar boundary after the hit**. `music.form` is 2 at once |
| `boss_p1`, `boss_p2`, `siege`, `chase` | `boss.defeat` | `victory` | See §6.5 |
| `victory` | `screen clear` | `results` | After the victory sting ends: `mus_sting_record` (if `record`), then `mus_sting_unlock` (if `unlock`), then `mus_menu_cabinet` at −8 dB fading in over 2 s. Beds fade out over 1 s |
| `victory` | `screen won`, label `Campaign clear` | `campaign_end` | `mus_sting_campaign_end` (long), then `menu` |
| any run | `screen lost` | `defeat` | **Tape stop:** `playbackRate` ramps 1→0.3 and gain to 0 over 0.45 s, then `mus_sting_defeat`. Beds duck −8 dB. Heartbeat stops |
| run | `pause on` / `screen paused` / feedback pause | + `paused` | `ducked=true`: −10 dB and filter at 900 Hz. Off restores both |
| run | `lowhealth on` | + `low_health` | music.filter ramps to 1200 Hz over 300 ms; `sfx_heartbeat_loop` fades in. Off: 600 ms release. Suspended while `phase_shift` uses the filter, re-applied after |
| run | `barrage on` | + `barrage` | Music −2 dB; filter high-shelf −3 dB (missiles read clearly). Off restores |
| `boss_p2`, `siege` | `boss.section` reaches the last section | + `final_section` | Music +1.5 dB; filter fully open. No new assets |

**`playing` and `form` compatibility:**
- `playing` is the legacy name for the active run's level in every run state, `victory`, `defeat` and `retry`. It is `null` in `menu` and after `stop`.
- `form` is 2 from `phase.two.start`, `run.start` phase 2, or level ids 11 and 12.

### 6.3 Phase shift (5 s transform), synced to the presentation clock
1. **On `phase.shift.start`:**
   - P1 keeps looping;
   - music.filter sweeps 20 kHz→500 Hz over 0.8×remaining, and the P1 track drops −6 dB;
   - `boss.<slug>.transform.start` foley is emitted by the hooks;
   - Codebreak uses the same logic, with `boss.shift` and the 80-tick fallback.
2. **Riser placement:** on the first `phase.shift.progress`, start the riser (or the short riser when `remaining<2.5 s`) at `when = now + remaining - hitAt`. If that time has already passed, start now with `offset = hitAt - remaining`.
3. **Re-sync every frame:**
   - predicted hit = riser start + `hitAt`, compared with `now + remaining`;
   - if they differ by more than 60 ms, restart the riser at the corrected offset with a 20 ms crossfade.
   - This covers a clip image that arrives mid-shift: the clock owner is set late and `elapsed` restarts.
4. **Pause:** `running:false` stops the riser and stores its offset. `running:true` restarts it from that offset. A hidden tab suspends the context, which needs no action.
5. **At the hit:** `phase.two.start` arrives on the same tick through the diff and `music.phase(2)`. The filter resets on P2 only: P1's filtered tail continues to the next P1 bar, then P2 bar 0 enters at full brightness while P1 fades over 1 beat. Ambience crossfades P1→P2 bed over 2 s, starting at `STAGE_BLACKOUT` (82) or, for no-clip and Codebreak, at the hit.
6. **Trials:** the same logic, with `remaining` from `ArcadeApp.transition` (clip, 300 steps) or `(90-transitionTick)/60`.

### 6.4 Synth fallback
If a scheduled loop's buffer is not decoded by its start time, the director:
1. waits up to 2.5 s;
2. then starts the legacy synth sequencer for the level (`story-audio.js` `startMusic` routed to `music.synth`, form 1 or 2), exactly as today;
3. when the real buffer is ready, crossfades over 1 bar at the next synth bar boundary (bpm from the synth `TRACKS`).

The menu, stingers and risers have no synth version: they are silent if missing.

### 6.5 Final blow → victory
On `boss.defeat` at time `t`:
- `finalBlow` duck (§4.5) from `t` to `t+0.2`;
- boss music fades out over 0.15 s starting at `t+0.05`;
- the boss death SFX at `t+0.2` (the legacy resolver's `delay:0.2`);
- `mus_sting_victory` at `t+0.2+death.hitAt` (default +0.35 s).

The game's 108-tick KO card follows at ≈1.8 s. The chase finish has no `defeatBoss`, so `screen clear` in `chase` plays the victory sting directly.

### 6.6 Trials mapping
| Trials | Director |
|---|---|
| curtain `menu`, `mainMenu()` | `menu` |
| `startNow()` (new world; entry phase 1 / 2 / sector) | `run.start` `{mode:'trials', phase}` → `boss_intro` (short) → P1, or a P2 start through `retry` |
| `phase` event; `transition` state | `phase_shift` (clock from `ArcadeApp.transition`) → P2 |
| `loss`; curtain `lost` | `defeat` |
| retry (`i.retry`, Resume on lost; `world.attempt++`) | `retry` → the phase's theme |
| `clear`; curtain `clear`; NEW BEST text | `victory` → `results` (+ `mus_sting_record` if "NEW BEST") |
| `togglePause` / blur / feedback | `paused` |

Trials-specific music:
- **11-rooftop:** P1 and P2 both use `mus_chase_rooftop`. P2 is the same loop with `final_section` processing, and the phase riser still plays.
- **12-codebreak:** P1 uses climb, P2 uses siege.

### 6.7 Per-encounter tension plan (campaign order)
| # | Encounter (id/slug, bpm) | P1 base theme | P2 intense theme | Phase shift (riser→hit; transform foley) | Set pieces to accent | Beds P1 / P2 and emitters |
|---|---|---|---|---|---|---|
| 1 | Tidebreak Marina (1 marina, 110) | Bright nautical surf/chiptune, dorian, tug-horn bass | Same motif in minor, taiko and low brass, storm pads | Wind swell + tug horn → wave crash; 5 s clip | Breakwater Broadside sweep; P2 yacht-cannon vault beam charge; shield pulse | `amb_ocean_dawn` / `amb_ocean_storm`; gulls and bell buoy (random), thunder (random 12–25 s) |
| 2 | Red Kev's Gallery (13 redkev, 112) | Heist noir: pizzicato, muted brass, harpsichord; rival quote of Marina's motif | Pipe organ, distorted bass, waltz→rock swagger | Ink swell + organ cluster → ink splash; ink-flood sweep visual | Ink Flood sweep, Roller Press / Brushstroke barrage, forgePress / portalRing | `amb_gallery_hall` / `amb_gallery_rotunda`; clock tick, display-case creak |
| 3 | Last Light Bar (2 lastlight, 116) | Lounge nu-disco: Rhodes, slap bass | Light-show remix: arps, glass bells, filter build | Projector spin-up → prism glass hit | Reflection ping on cover return; Last Call Kaleidoscope | `amb_beachbar_night` / `amb_prism_vault`; chandelier tinkles 6–12 s |
| 4 | Sprotel Bitcoin (14 sprotel, 120) | Rowdy pub-disco, honky-tonk piano, last-orders bell | Club drop: sub, sidechain pump, vinyl scratches | **No clip:** short riser (1.6 s) → record scratch + bottle smash | Sound-wave special (impact duck plus speaker feedback); disk-laser 90-frame lock warning; beer-stick melee | Last Light's beds, plus closing-time one-shots (chairs, glass washer); P2 speaker hum |
| 5 | Mudline Trenches (3 mudline, 120) | Swamp-industrial, detuned bass, pipe percussion, theremin lead | Pump-driven machine kick, chain loops, distorted brass | Pump pressure build → floodgate slam | Backflush dash front; mecha side rockets (every 22 ticks); Dredge Surge | `amb_trench_rain` / `amb_floodgate` |
| 6 | Sproto Ranch (4 ranch, 112) | Spooky bluegrass: banjo, fiddle, minor twist | Runaway harvest train: shuffle snare, organ, whistle stabs | Train whistle accelerando → coupling clank and lantern whoosh | Pumpkin Patch Eruption; uncouple dash; lantern fire rain | `amb_ranch_dusk` / `amb_barn_night`; water-wheel creak synced to wheel rotation |
| 7 | Neon Tomorrow (5 neon, 118) | Synthwave / darksynth, gated snares | Industrial cyberpunk, glitch fills, magnet whine | Magnet whine → transformer zap | Magnet snatch; Magnetic Salvage Storm | `amb_neon_street` / `amb_transit_tunnel`; **train pass every 316 ticks** (panned, §5.2 B) |
| 8 | Circuit Gate (6 circuit, 124) | Clean electro-techno, 16th bass | Lockdown techno, alarm synth | Alarm sweep → firewall slam | Firewall dash front; Relay Overload; relay arcs | `amb_maglev_concourse` / `amb_control_bunker`; lamp-flicker buzz one-shots |
| 9 | Moonkeep Castle (7 moonkeep, 124) | Epic cold orchestral flight, choir, rock drums | Molten metal: guitars, anvils, war drums | Dragon roar swell → anvil strike | Dragon breath (row A) / cannons (B) / wing shots (C); Eclipse Breath | `amb_castle_wind` / `amb_forge`; wing beats panned by `boss.x` |
| 10 | Crown Relay (8 crown, 112) | Casino-regal big band, reel-stop dings on the beat | Baroque harpsichord joust, gallop | Slot reels spin up → jackpot bell + orchestral hit | Reel stops (30/55/80 ticks), Jackpot Pulse shield, Royal Joust | `amb_throne_relay` / `amb_crown_sanctuary` |
| 11 | The Hatchery (9 hatchery, 116) | Uneasy bio-groove, phrygian, the player's motif twisted | Clinical industrial, conveyor rhythm, dread build | Heartbeat accelerating → shell crack | Pods hatching; Broodwake | `amb_hatchery_nursery` / `amb_catalog_lab` |
| 12 | Verse Gate (10 verse, 128) | Cosmic infomercial synth-pop jingle | Corrupted jingle, epic synth orchestra (last boss before the finale) | Portal suck-in → dimensional boom | Gem laser charge→fire; rift columns; Showroom Supernova | `amb_space_route` / `amb_dimensional_sea`; portal hum fixed L/R |
| 13 | Rooftop Breakaway (11 rooftop, 170) | DnB chase, urgent arps, single phase | — | — | Jetpack bolts / arc bombs / plasma comets (Goldie's shots, panned behind the player) | `amb_rooftop_wind`; jetpack whine emitter, pan −0.5 |
| 14 | Codebreak Ascent (12 codebreak, 132) | Climb: cyber-western whistle and twang, glitch drums | Siege: spaghetti-western trumpet over a digital orchestra | Summit shift: riser on the shift clock (5 s clip or 1.33 s) → bar-locked climb→siege at the same bpm | Warrant drops, scanner dash, heat / ion beams | `amb_code_shaft` / `amb_code_cathedral`; after the wreck: victory, then `campaign_end` |

Every encounter gets the same low-health, final-section, barrage, pause, defeat and retry behaviour (§6.2).

---

## 7. Ambience
- **Beds:** level-and-phase table in `music-director.js` (WP1). The ids are in the §6.7 column.
  - The ambience bus loops two beds at most at a time.
  - Fade in 1.5 s at `run.start`; crossfade 2 s on a phase change (§6.3 step 5).
  - Duck −8 dB on `defeat` and −14 dB on `paused`; fade out 1 s at `results` and `menu`.
  - `amb_menu_bar` (optional) sits under the menu at −10 dB.
- **Emitters:** one-shots on the ambience bus with a StereoPanner.
  - **Tick-synced emitters** are emitted by the hook files from simulation time. Examples: the Neon train at `time%316===0` (story P2) with pan automated along x 336↔960; the Ranch water wheel at the wheel period from `drawBarnWaterWheel`; Codebreak scanner sweeps.
  - **Random emitters** (gulls, thunder, chandeliers, lamp buzz) are scheduled by the director's ambience section with the engine RNG, every 6–25 s per the table, and only in `boss_p1`, `boss_p2`, `chase`, `climb` or `siege`.
  - Emitter caps: 4 voices; group `world` for priority.

---

## 8. Testing (spec §8 adapted)
`qa/run-all.mjs` auto-discovers `*.cjs` and `*test.js` files under `runtime/` and `stages/` only. New `qa/*` tests must be **added to its explicit list** (one-line edit, WP5). Browser checks stay separate, as the repo does today.

| Test | Kind | Owner | What it checks |
|---|---|---|---|
| `qa/audio-coverage.test.cjs` | Node, run-all | WP5 | See "Coverage test checks" below |
| `qa/audio-director.test.cjs` | Node, run-all | WP1 | See "Director test checks" below |
| `qa/audio-engine.test.cjs` | Node, run-all | WP1 | Fake AudioContext. Bus graph and limiter settings; `maxInstances`, group caps, priority steal-oldest; coalescing; frame-budget suppression; variants without an immediate repeat; pitch and gain jitter within bounds; `panFor` clamped to ±0.6; trigger specificity; `legacy()` false when no buffer, then synth; `sproto-arcade-audio-v1` stays exactly `{volume,muted}` while the mix goes to `sproto-arcade-audio-mix-v1`; no throw with no context or index |
| `tools/build-audio-packs.mjs --check` | Node, run-all | WP1 (WP5 adds it to the list) | Packs and index match the sources byte for byte |
| `tools/audio-asset-qa.mjs` | Node + ffmpeg, **manual** (CI has no ffmpeg) | WP5 | Runs `process-audio.mjs --check --kind <kind> [--loop]` on every source (loudness, peak, clipping, seam, leading silence < 5 ms for SFX). Checks each loop's duration ≈ `bars*bar` within 20 ms (a larger offset still within the director's 2%-of-a-bar grid tolerance is a warning) and that the ogg and m4a durations match. A padded loop `.m4a` is checked on its loop region. Writes `docs/audio/ASSET_QA.json` |
| `runtime/fixtures/story-audio.test.js`, `qa/story-results-browser.mjs`, `qa/story-hud-browser.mjs`, `qa/pixel-bar-browser.mjs` | existing | — | Must pass **unchanged**: this is the compatibility proof |
| `qa/server-sim-goldens.mjs` (both modes), `node tools/build-server-sim.mjs --check`, `tools/check-server-bundle.mjs`, `qa/replay-golden-browser.mjs` | existing | — | Simulation version and determinism unchanged |
| `qa/audio-story-browser.mjs` | Playwright, http | WP2 | See "Story browser test" below |
| `qa/audio-trials-browser.mjs` | Playwright, http | WP3 | One stage per mode family (01 naval, 07 jet, 14 Sprotel, 12 Codebreak). Event trace for jump, fire, phase, `phase_shift`, P2 and clear; windup/fire versus `attackPose`; world state equal with `ArcadeAudioHooks.enabled` false/true (same seed and inputs) |
| `qa/audio-file-browser.mjs` | Playwright, **real file://, no `--allow-file-access-from-files`** (do not use `qa/browser-cdp.mjs`) | WP5 | See "file:// test" below |
| `node tools/build-web.mjs` | existing | WP5 | dist/ contains every pack of both formats, no `.ogg`/`.m4a`, and the verify crawl passes |
| `qa/build-budget.mjs` | existing, extended | WP5 | New audio allowance (none existed before): each pack ≤ 6 MB, the `boot` pack ≤ 2.5 MB, one format's packs ≤ 80 MB, no raw audio in dist/. Report old (no limit) and new numbers |

**Coverage test checks:**
1. Every manifest id has both files and appears in exactly one scope.
2. Every index part exists and its hash and byte count match the file.
3. Every event in the `audio-events` marker arrays of `audio-hooks.js`, `trials-audio.js` and `ui-audio.js` resolves through §5.5 to a manifest id, or appears in an explicit ignore list inside the test. Templates are expanded with the slug, phase and row tables (88 boss weapon combos × windup/fire; Sprotel animations).
4. Every `ArcadeAudio.voices` key, plus the dynamic keys (`380+35i:140` for i = 0..13, `300:100`, `710:100`, `520:880`), maps through the `audio-legacy` table to an event that resolves.
5. Every level has P1 and P2 music (or chase, climb or siege) and its beds.
6. Every director track id named in `music-director.js` exists.

**Director test checks** (fake clock and a recording engine):
- menu → `run.start(1,p1)` → `boss_intro` → `boss_p1` starts at `hitAt`;
- `phase.shift.start` with remaining 5.0 s → riser starts at now+5−`hitAt` → re-sync after a simulated pause;
- hit → P2 at the next P1 bar (110 bpm grid);
- low health on and off (filter, heartbeat);
- `screen lost` → `defeat`; retry → P2 bar 0;
- `boss.defeat` → final-blow timeline → `victory` → `results`;
- id 12: climb → siege bar-locked at 132 bpm → `campaign_end`;
- id 11 chase;
- Trials mapping;
- the synth fallback when a buffer is missing, then a crossfade at the synth bar;
- `playing`, `form` and `ducked` compatibility values.

**Story browser test** (`qa/audio-story-browser.mjs`, http) with `?audioDebug=1`:
1. Scripted Marina run with god mode. The director log shows `menu → boss_intro → boss_p1 → phase_shift → boss_p2 → victory → results`.
2. Every `.fire` event in the log falls on a frame whose drawn pose is column 2 (or Sprotel frame 8–11). Check by also logging the pose.
3. No console errors.
4. Packs: only one format is requested; none before `load`+idle; the current and next encounters are requested; earlier ones are released.
5. **Determinism:** the same seed and scripted inputs give an identical `ArcadeReplay.hashState(simState())` with hooks enabled and with `ArcadeAudioHooks.enabled=false`.

**file:// test** (`qa/audio-file-browser.mjs`):
1. Open `legacy.html` and `index.html` from disk.
2. A real click gives `ArcadeSound.state==='running'`.
3. The boot pack registers and `decodeAudioData` succeeds; the director plays menu music.
4. Start level 1 and confirm an encounter pack is decoded.
5. No console errors.

**Human playtest** (report it separately, never as an automated pass):
- menu → Marina → both phases → victory;
- Sprotel (no-clip riser);
- Neon P2 train;
- Codebreak climb → siege → campaign end;
- one Trials stage;
- gamepad-only start;
- Safari m4a path.

---

## 9. Implementation work packages (parallel, non-overlapping files)

### 9.1 File ownership
| WP | Owns (only this WP edits) | Must not touch |
|---|---|---|
| **WP1 Engine, packs, director** | `sound-engine.js` (new), `music-director.js` (new), `story-audio.js`, `tools/build-audio-packs.mjs` (new), generated `audio/packs/**` (empty index committed first; regenerated by the lead after step E), `qa/audio-engine.test.cjs`, `qa/audio-director.test.cjs`, `runtime/fixtures/story-audio.test.js` (only if a non-breaking addition is needed) | game.js, the HTML pages, the hook files |
| **WP2 Story hooks** | `audio-hooks.js` (new), `qa/audio-story-browser.mjs` (new) | game.js, codebreak.js, boss-presentation-hooks.js, boss-sheets.js (it wraps their exports and never edits them) |
| **WP3 Trials hooks** | `trials-audio.js` (new); `rework.js` (only the two edits in §5.3); `qa/audio-trials-browser.mjs` (new) | `runtime/**`, `stages/**`, boss-sheets.js |
| **WP4 UI and menus** | `ui-audio.js` (new); `pixel-bar.js` (Music and Effects rows in the Audio tab); `pixel-bar.css` (if needed) | menus.js, gamepad.js, controls.js, story-dialogue.js, coop-net.js (document-level listeners only) |
| **WP5 Integration and delivery** | `legacy.html`, `index.html` (tags, inserted with `?v=0` then `node tools/refresh-script-keys.mjs`); `tools/build-web.mjs`; `qa/build-budget.mjs`; `qa/run-all.mjs` (add `audio-coverage.test.cjs`, `audio-engine.test.cjs`, `audio-director.test.cjs`, `build-audio-packs --check`); `qa/audio-coverage.test.cjs`; `qa/audio-file-browser.mjs`; `tools/audio-asset-qa.mjs`; README / PLAY.txt audio notes | everything else |

`tools/refresh-script-keys.mjs` needs no code change. WP5 runs it last, after every WP has merged.

### 9.2 Interfaces between WPs (frozen by this document)
- **Engine API:** §4.8. WP2, WP3 and WP4 must guard with `window.ArcadeSound?.` and run as no-ops when it is absent.
- **Director events** (`ArcadeSound.director.event(name,payload)`):
  - `menu`; `stop`;
  - `run.start {mode:'story'|'trials', levelId, phase, retry}`;
  - `screen {mode, label}`;
  - `banner {message, frames}`;
  - `pause {on}`; `lowhealth {on}`; `barrage {on}`;
  - `boss.section {section}`;
  - `phase.shift.start`; `phase.shift.progress {remaining, total, running}`; `phase.two.start`;
  - `boss.defeat {slug}`; `record`; `unlock`; `ambience.crossfade`.

  Plus `director.hint('retry')`. Getters: `state`, `legacy.{playing,form,ducked}`.
- **SFX event names:** §5.2–§5.6 plus WP4's `ui.*` set:
  - `ui.move`, `ui.confirm`, `ui.back`, `ui.adjust`, `ui.tab`, `ui.stage.cycle`, `ui.denied`;
  - `ui.volume.preview`, `ui.mute`, `ui.panel.open`, `ui.panel.close`, `ui.remap.listen`, `ui.remap.bound`, `ui.remap.refused`, `ui.toast`, `ui.fullscreen`, `ui.trials.start`;
  - `story.dialogue.line` (`#story-line` shown), `story.opening` (`#story-card`), `story.knockout`;
  - `coop.lobby.joined`, `coop.lobby.go` (DOM text changes in `#coop-lobby`).

  Every event goes in its file's `audio-events` marker array. The ids come from the sound map's triggers.
- **Legacy resolver:** `ArcadeSound.setLegacyResolver(key → {event,x?,delay?}|null)`, installed by WP2 with the table in §5.6 as JSON between `audio-legacy` markers. On index.html (no game), the engine's default resolver returns null, so the synth plays.
- **WP4 focus sounds:** `ui.move` plays on `focusin` only if a navigation key or pad input happened in the last 200 ms (`document.documentElement.dataset.input` / keydown arrows, WASD or Tab), and never within 120 ms after `#overlay`, `#curtain` or the Pixel Bar view changes (`setOverlay` focuses Start). Clicks on disabled or locked buttons give `ui.denied`. `quieter`/`louder` give `ui.volume.preview` at the new level.
- **WP4 Pixel Bar:** keep `#pb-meter`, `#pb-level`, `#pb-mute` and the actions `quieter`/`louder`/`mute` exactly as they are. Add `data-action="music-down|music-up|sfx-down|sfx-up"` with `#pb-music` and `#pb-sfx` outputs that read and write `ArcadeSound.mix`. Hide the rows when `ArcadeSound` is absent.

### 9.3 Priority order
1. **P0, foundation, can start in parallel on day 0:**
   - **WP1:** engine skeleton (context lifecycle, buses, limiter, settings and mix keys, `legacy()` and resolver plumbing, pack loader and format probe, empty index); story-audio.js facade routing synth voices and the sequencer through the new buses; `noise()` attack fix; engine test.
   - **WP5:** script tags, build-web pack copying, run-all entries, coverage-test scaffold.
   - **WP2:** gesture-to-`audio` bridge, legacy resolver table, `update()` diff, `setOverlay`/`announce` → director.
   - **WP3:** the two rework.js edits and the `projectileHitsTrial` hook.
2. **P1, music and bosses:**
   - **WP1:** director states (§6.2), riser sync (§6.3), final blow (§6.5), synth fallback (§6.4), ambience beds (§7), director test.
   - **WP2:** pose sync (§5.4), launch and impact wrappers, transition poller.
   - **WP3:** the Trials pose, launch and event mapping.
3. **P2, coverage breadth:** pickups, co-op, barrage, emitters (Neon train and others), Trials weapons; **WP4** UI sounds and sliders.
4. **P3, polish:** footsteps, `final_section`, record and unlock stingers, synth jitter, mix pass by ear; **WP5** asset QA, the file:// test, budget numbers, docs.

Integration order: WP1 and WP5 merge first, then WP2, WP3 and WP4 in any order. After step E delivers audio, the lead runs `node tools/build-audio-packs.mjs`, then `node tools/refresh-script-keys.mjs`, then `node qa/run-all.mjs .`, then the browser checks, then `node tools/build-web.mjs`.

### 9.4 Risks and open points
- **AAC priming and padding on m4a loops:** handled with wrapped `.m4a` encodes and per-format loop points (§6.1), checked by asset QA. Seams were also checked decoded by macOS `afconvert` (CoreAudio, the decoder Safari uses). Listening on Safari itself is still a human check.
- **Safari Opus support** varies by version. The decode probe (§3.3) decides, with a late switch to m4a.
- **Gamepad-only first input** may not count as user activation. The context then resumes on the next key, click or touch. This is the documented limitation.
- **Memory:** about 23 MB per decoded 60 s loop. Mitigated by decode on demand, the LRU cap and release.
- **Repo growth:** about 190 MB if both sources and packs are committed. `--extract` allows dropping the sources later if the owner prefers.
- **Event floods** from test harnesses that call `update()` in loops are bounded by the frame budget (§4.6).
- **Ids:** the ids here must match the sound map. `qa/audio-coverage.test.cjs` is the arbiter.

### Critical Files for Implementation
- story-audio.js
- game.js (read-only: `sound()` 635, `setOverlay` 768, `storyRunStart` 849, `trackRun` 863, `storyFrame` 3801, `storyTransition` 3787, start click 3757)
- boss-presentation-hooks.js and boss-sheets.js (`drawBoss` 613, `attackPose` 522, `legacyPose` 550, `releasePose` 724, `recordProjectileLaunch` 717, `projectileHitsTrial` 876)
- rework.js (`tone` line 19, `stepTrials` 226, `ArcadeApp` export)
- tools/build-web.mjs (`staticFiles()`), plus qa/story-results-browser.mjs (the compatibility contract)