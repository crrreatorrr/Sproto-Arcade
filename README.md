# Sproto Arcade · Machine Trials prototype

Open **index.html** directly in a desktop browser. It runs offline with classic scripts and local images; no server, installation or network connection is required. Select an encounter, pilot, seed and full run or practice entry. The original campaign remains available through **legacy.html** and the link above the game.

The fourteen encounters have detailed boss phase sheets and matching projectile sheets for both phases. Each phase keeps its canonical Sproto visibly inside the vehicle and has three distinct weapon-firing animations. Halloween2008 includes Lantern Harvester and Harvest Express. Open **boss-sheets-review.html** to inspect the complete set; **controlled-stage-review.html** provides paused visual diagnostics. The original encounter movement, attack schedules, trajectories, damage and counter rules are preserved; reviewed collision cores follow the new artwork. See **docs/BOSS-SHEETS.md** for asset and validation details.

## Hub, Relic, Tickets and saved progress (story mode)

The metaverse hub's Bar cabinet now offers **Sproto Arcade** or **Sproto Fighter**. Picking Sproto Arcade opens `/play/sproto-arcade/#t=<ticket>`. `index.html` forwards a ticket to story mode (`legacy.html`), where `hub-link.js` redeems it with the vendored SDK (`vendor/hub-sdk/dist/hub-sdk.iife.js`, `@metaverse/hub-sdk` 0.13.0, see its VENDOR.md). That redemption is the login. Opened directly or from `file://`, the game stays offline and fully playable.

- **Breakwater Coin:** every win against the first story boss (Fat Head Dave, Tidebreak Marina) during a hub session reports `arcade.boss_defeated`. Repeat wins, Phase 2 retries and god-mode wins all count. The server grants one Coin per account. In the other games it repeats Cone's Tip's award, and in NOBU it unlocks Wizard Hat II. Its hub look is Cone's Tip's gem as a placeholder.
- **Tickets:** each full level clear made without god mode earns 20 Tickets (`arcade_clear`), within the hub's session and daily caps. The hub bar under the game shows the balance.
- **Progress and unlocked Sprotos:** `story-progress.js` keeps cleared levels and unlocked Sprotos in localStorage. Progress belongs to whoever earned it, through the hub SDK's progress store (`createProgressStore`, wired in `hub-link.js`). During a hub visit it is the hub account's: kept in this browser under the player's own key and synced with their cloud save, merging as a union with the better record per level, so it loads on any device and no copy loses progress. Play outside a hub visit is this browser's own progress and never moves into an account; a new account on a used browser starts from its own cloud save. Clears made while a hub visit is still signing in go to that account. Older per-player saves from before the store move into their own account on that player's next hub visit. Ten Sprotos are open from the start. Morelight, The Villain, Jessica and Goldie open by clearing Last Light Bar, Circuit Gate, The Hatchery and Rooftop Breakaway, or by owning a Relic from another hub game. `?unlockAll=1` opens every Sproto for reviews and QA. Levels all stay selectable.
- **Web build and deploy:** `node tools/build-web.mjs [dist]` copies only the files `index.html` and `legacy.html` use, including the approved boss sheets and scrolling level scenery. It then replays both pages against the copy and fails on any missing file. It writes `dist/hub-config.js` with the server key from `NAKAMA_SERVER_KEY`, so the dev key never ships. The committed `hub-config.js` is for local play. CI (`.github/workflows/web-build.yml`) uploads the result as the `web-build` artifact for the hub's `npm run fetch:sproto-arcade` and `deploy-game.sh sproto-arcade`. Add the hub's public client key as the repository variable (or secret) `NAKAMA_SERVER_KEY`. It is the same value as HPOS10I's `HPOS_NAKAMA_SERVER_KEY` variable. Without it, the build plays offline only.

- **Server-side replay:** story mode records each run's inputs and attaches the log to the `arcade.boss_defeated` report, so the hub can replay it with the committed goja bundle `dist/arcade-sim.server.js` (`ArcadeSim.verifyClear`). The log format, the hub's checks, sizes, performance and limitations are in `docs/SERVER-SIM.md`.

Checks: `runtime/fixtures/story-progress.test.js` and the replay goldens (`qa/server-sim-goldens.mjs`) run in `node qa/run-all.mjs .`. After `npm ci`, `node tools/check-server-bundle.mjs` checks the server bundle, and `tools/goja-verify` runs the goldens in goja. `qa/hub-e2e.cjs` is the real end-to-end run against a local hub stack (steps in its header). In the browser, run `node qa/hub-link-browser.mjs` (offline, a stubbed hub session, ticket forwarding), `node qa/lazy-load-browser.mjs` (per-level loading) and `node qa/replay-browser.mjs` (determinism). The plan, its critique and the co-op design are in `docs/HUB-COOP-PLAN.md` and `docs/COOP-DESIGN.md`.

## Story mode: cues, results and sound

- **Cue line.** The line under the boss bar names each attack during its tell and says what the two mandatory mechanics need: crouch or shield for the ceiling sweep, shield for a shield pulse. During a missile barrage it says that guns are offline and what the next row asks for (crouch, jump, short hop, or the gap). A one-screen controls card is shown before the first level in a browser, and again on the pause screen.
- **Knockout screen.** It says what ended the run, the phase, section and boss health, one tip for that cause, and what Retry restarts. After a phase-2 knockout it states the checkpoint rule: the clear saves progress but earns no Tickets.
- **Results and ranks.** A clear shows time, hits taken, hearts left and a rank. S: no hits, at or under par. A: at most two hits, within 1.15 x par. B: any other full run. C: a clear after a phase-2 checkpoint retry. Par is the golden bot's clear time x 1.25 (`story-par.js`, written by `node tools/build-story-par.mjs` whenever the goldens change). The best full run per level (rank, then time) is kept in the story save and shown in the level select with the number of levels cleared. Checkpoint and god-mode clears never set a best.
- **Sound.** Both pages play recorded music, ambience and effects through `sound-engine.js` (`ArcadeSound`), with `music-director.js` choosing the music for menus, boss intros, both phases, the transform, victory, defeat and retries. `audio-hooks.js` (story), `trials-audio.js` (Machine Trials) and `ui-audio.js` (menus) only read game state, so the simulation, replays and the server bundle are unchanged. Nothing plays before the first click, key or touch. `story-audio.js` is the compatible `ArcadeAudio` facade and the synth fallback for any sound that is not generated or not decoded yet. Master volume and mute stay in `sproto-arcade-audio-v1`; the Pixel Bar Audio tab adds Music and Effects levels (`sproto-arcade-audio-mix-v1`).
- **Audio files and packs.** Sources live in `audio/{music,ambience,sfx,ui}/` as `.ogg` (Opus) and `.m4a` (AAC), listed in `audio/sound_manifest.json` (ids, buses, triggers, status; see `docs/audio/SOUND_MAP.md`). Opened from disk, a browser cannot fetch them, so `node tools/build-audio-packs.mjs` wraps them as base64 classic scripts in `audio/packs/` with an index (`audio/packs/index.js`); the engine injects one format's packs after the page loads and decodes them on demand. Rebuild the packs and run `node tools/refresh-script-keys.mjs` after changing any audio. `tools/build-web.mjs` ships every pack of both formats and never the raw sources. Design: `docs/audio/SOUND_ARCHITECTURE.md`.
- **Audio checks.** `node qa/run-all.mjs .` runs `qa/audio-coverage.test.cjs` (every generated id has both formats, every hook event and legacy key reaches a manifest id, pack hashes match), the engine and director tests and `tools/build-audio-packs.mjs --check`; `qa/build-budget.mjs` reports pack sizes (6 MB per pack, 2.5 MB boot, 80 MB per format). Manual: `node tools/audio-asset-qa.mjs` (needs ffmpeg; loudness, peaks, loop seams and lengths, written to `docs/audio/ASSET_QA.json`) and `node qa/audio-file-browser.mjs` (real `file://` in Chrome without `--allow-file-access-from-files`: a click starts audio, menu and level music decode and play, no console errors). Listening, the mix and Safari's m4a path need a human playtest.
- **Frame cost.** Projectile and missile outlines are baked once per sprite frame and blitted (`boss-sheets.js`); `qa/FILTER-BUDGET.md` has the before and after figures, measured in headless Chromium only.

Browser checks for these (Playwright's Chromium, not part of `qa/run-all.mjs`): `node qa/story-hud-browser.mjs .`, `node qa/story-results-browser.mjs .` and `node qa/filter-budget-browser.mjs .`.

Rule changes of 2026-11-11 (each needed the owner's sign-off; details and the bot figures are in section 11 of `docs/GAMEPLAY-IMPROVEMENT-PLAN.md`): a boss's phase 1 is twice its listed health and phase 2 its listed health; no ordinary tell lasts under 24 frames; the saucer has one hitbox width; Redkev has his own move order and signatures. A boss's phase 1 also has a second, shorter missile barrage, and pickups are spread over the phase.

Rule changes of 2026-11-24 (owner request; details in `docs/PHASE-POWERUPS.md` and section 12 of `docs/GAMEPLAY-IMPROVEMENT-PLAN.md`): reaching phase 2 restores full hearts, as a phase-2 retry does; the first phase-2 attack lands after the arena banner has gone; the heart and the shield pickup never appear within 2.5 s of each other; the Rooftop chase ignores a held left for its first half second; standing fire reaches the phase-2 bosses of Last Light Bar and Circuit Gate (their damage boxes now cover the lower thrusters and the legs). The title screen's "Start at" opens on the first level the save has not cleared.

## Controls

In Tidebreak Marina, steer an open-cockpit speedboat with any playable Sproto. C fires three horizontal torpedoes and V launches a bouncing water mine. Five ocean settings scroll past in Phase 1, and the storm arena marks Phase 2.

Both pages share one layout (the defaults below; players can change them in Controller settings). Keyboard, mouse, a controller and a touch screen all work at the same time; the on-screen prompts (the help line on the menus, story mode's weapon bar and Machine Trials' HUD and cues) follow whichever was used last.

| Action | Keyboard | Controller | Touch |
| --- | --- | --- | --- |
| Move; fly in all directions in flight levels | Arrow keys or WASD | Left stick or D-pad | Drag anywhere on the left side; the stick starts under the thumb |
| Jump, then air jump | Space (story mode: also ↑ / W) | A (story mode: also D-pad up) | JUMP, then JUMP again; hold it to jump higher |
| Crouch (story mode, on foot) | ↓ / S | D-pad down, or the stick held straight down | Drag straight down |
| Dash (11 simulation ticks) | Shift (Machine Trials: also the quick remap button on the menus) | B or RT | DASH |
| Shield | X | X or LT | SHIELD |
| C special: tracking missile / red laser (story), piercing beam (Trials) | C | Y | MISSILE, LASER, TORPEDO or BEAM (the button names the current one) |
| V special: tracking bomb / beach ball (story), bouncing ball (Trials) | V | RB | BOMB, BALL, MINE, CHARGE or HEAVY |
| Pickup power (Machine Trials) | F | LB | The ★ button, shown while the slot is loaded (PRISM 2, MINE 1, …) |
| Replace the held pickup while touching one (Machine Trials) | E | View | SWAP, shown while the slot is loaded and a pickup is out; it flashes when it will work |
| Retry | R: Machine Trials retries at once; story mode after a knockout | A on the game-over Retry button | Machine Trials: hold RETRY for 0.4 s (sliding off cancels). After a knockout: the Retry button |
| Pause / resume | Escape | Start (B also resumes) | Ⅱ at the top right / the Resume button |
| Send feedback (signed-in hub players; the game pauses and resumes where it was) | N twice, or Send feedback on the pause screen | Send feedback on the pause screen | Send feedback on the first menu, the pause screen and every result screen (an Online 2P match has no pause: use its result screen) |
| Menus and overlays | Arrows or W/S move; A/D or ←/→ change a selector; Enter or Space confirms; Escape closes pause; Tab still works | D-pad or left stick moves; A confirms; B closes pause; Start presses the main button | Tap; selectors open the phone's own picker |
| Return to hub (story mode in a hub session) | Click Return to hub, or Tab to it | Start, D-pad down, A | Tap Return to hub |
| Main menu · Hub · Controller settings · Full screen | The buttons at the top of every menu screen | D-pad up to them, A | Tap them |

Mechanics: six simulation ticks of ledge grace preserve the air jump. Shield-symbol pulses require shield; broken-chevron fronts require an active dash. C and V recharge and remain part of the base kit. Losing window focus pauses the game, including during a transformation.

### Full window, menus and controller settings

Both pages fill the browser window: the 16:9 game screen is scaled as large as the window allows and centred, with the page colour in any spare bars, and the page never scrolls. The HUD and every menu sit inside that screen; a menu taller than a small window scrolls inside itself. Every menu screen (story mode: title, first-run card, pause, knockout, level clear, campaign clear; Machine Trials: the setup curtain, pause, knockout and clear) has, beside its own buttons, **Main menu** (not on the main menu itself), **Hub**, **Controller settings** and **Full screen**. `menus.js` wires them up:

- Main menu goes to story mode's title screen (`returnToTitle()` in game.js) or Machine Trials' setup curtain (`ArcadeApp.mainMenu()`). From the pause screen, or a knockout screen, it asks first, because the run is lost.
- Hub uses the hub session when there is one (`ArcadeHub.exit()`, or the SDK session Machine Trials' feedback link picked up) and otherwise opens the hub page the game already knows (`hub-config.js` hubUrl, `play.<domain>` → `<domain>/hub/`, else `/hub/`). It asks first mid-run too.
- Full screen calls the browser Fullscreen API from the click itself; the label follows `document.fullscreenElement`, and it is hidden where full screen is not allowed. On a menu in full screen, Esc only leaves full screen (it does not also resume or close anything); in play it pauses, as always.
- Controller settings lists every action with two keyboard slots and two controller slots. Choose a slot and press the new key or button (Esc cancels; B cancels a key slot, Start a button slot; Backspace clears a key slot). A key already used by another action is swapped with it; Esc, N, F11, Tab and the browser's keys are reserved, Start always pauses and the D-pad and stick always move. It also sets the left-stick dead zone (5 to 50 %, default 20 %). The game has no rumble, so there is no vibration switch. Reset to defaults, and Back. Settings save in `localStorage` (`sproto-arcade-controls-v1:story` and `…:trials`) and apply at once. Machine Trials' existing quick dash remap button now saves through the same bindings.

Remapping is an input layer only (`controls.js`). The games still read their fixed key codes; during play a remapped key is turned into the code the game reads before game.js or rework.js sees it, and gamepad.js sends the codes the controller bindings say. With the default bindings nothing is translated at all. No simulation file, server bundle or replay format changed. Tests: `runtime/fixtures/controls.test.js` (model, storage and the key layer) in `node qa/run-all.mjs .`, and `node qa/menus-browser.mjs [repo] [screenshot-dir]` for the layouts, menus, remaps and full screen in Chromium.

### Phones and graphics

`phone.css` (menus, HUD and gesture rules) and `display.js` (graphics setting, loading line) make both pages work on a small touch screen, held either way. "Phone" means a coarse pointer and a short screen side under 540 px; every other window keeps the page's own rules. Menus use the whole window, scroll inside themselves and keep their main button in view; text is at least 13 px, targets at least 44 px, form fields 16 px (smaller ones make Safari zoom), and the safe area is respected. A fight cannot be zoomed, scrolled or pulled to refresh; menus can still be pinch-zoomed. Where there is no element full screen (iPhone Safari), Settings says so instead of offering it.

**Settings > Display > Graphics**: Auto, High or Low, applied at once and saved in `localStorage` as `sproto-arcade-graphics-v1` for both pages.

- Auto is High on every computer. A phone starts Low when it reports 3 GB of memory or less, or 4 GB with four cores or fewer, and otherwise High (an iPhone reports no memory). While it draws High on a touch device it measures frame times in play (not the first 3 seconds, hidden tabs or hitches) and goes to Low once if the typical frame is over 22 ms in two 4-second windows in a row; a pause starts the count again. It never goes back by itself during the visit, and says so on the next menu.
- Low changes only what `CPU throttling x4` in headless Chromium showed to be expensive, and nothing a player has to read. Scenery in phase 2 stands still (turbines, lamps, crystals, portals, server lights); Verse Gate's distant ships and the shade along the bottom edge are left out. A projectile too large for the outline cache (the shield pulse, long beams) gets its keyline from flat copies of its shape instead of a canvas filter, and Verse Gate's gem laser keeps the red of its sheet instead of a yellow tint. Every warning, hazard, projectile, pickup, shield and boss is still drawn, outlines included. The canvas keeps its size: a smaller one saved nothing.
- The simulation never depends on the setting: draw code asks `ArcadeDisplay.low`, nothing else does.

Safari ships with the canvas filter switched off, so there the baked projectile keylines are made from canvas shadows (`shadowKeyline` in boss-sheets.js) and the large ones from flat copies, as on Low.

**Art on a phone.** One level is kept decoded. The next one is downloaded during the fight and decoded on the clear screen, the title loads only the level that is chosen (not each one paged past), and one phase clip is kept instead of two. Machine Trials releases the stages played before on every device, as story mode does. A retry and phase 2 never load anything. The start button waits for the level's art; under it `#load-status` counts the files, and after a failure says so and the button becomes Retry loading. Sprotel Bitcoin alone is 77 sheets: 62 MB to download and 373 MB decoded, more than some phones will hold.

Tests: `runtime/fixtures/display.test.js` (the Auto rules) in `node qa/run-all.mjs .`; `node qa/phone-browser.mjs [root] [part ...]` walks every screen of both pages at six phone sizes and checks size, reach, gestures, the setting, what Low draws, and how much art is kept (`PHONE_SHOTS=<folder>` saves the screenshots). Not yet tried on a real phone or in Safari.

### Controller

Plug in any standard-mapping controller (Xbox, PlayStation, Switch Pro and most USB pads, by button position) and press a button; there is no setup. `gamepad.js` turns it into the same key presses the keyboard sends, so movement, timing, damage, replays and the dash/shield rules are identical.

Why this layout: the right thumb lives on A for jumping, so the two reactive counters are also on the triggers (RT dash, LT shield) and can be pressed while jumping. Shield is X on both devices, so Machine Trials' "◇ X" shield cue is right for either. B as dash suits players who roll the thumb from A. Specials recharge and are fired when ready, so they go on Y and RB; the rarer pickup actions sit on LB and View. On foot in story mode the stick ignores up (A jumps) and crouch needs a near-vertical push, so running diagonally never jumps or crouches by accident; flight is full 8-way. Instant retry (R) stays off the controller during play because one stray press would restart the run; the game-over screen's Retry button is one A press.

Following the hub's controller convention: the pad is read every frame, it may be plugged in or out at any time, and buttons already held when it appears (such as the A that chose this game in the hub) or held across a screen change are ignored until released. Stick deadzone is 0.2 by default (Controller settings changes it), radial and rescaled; menu repeat is 350 ms then 120 ms. Home is never bound.

### Touch

On a phone or tablet the on-screen controls appear by themselves: a stick on the left, the actions under the right thumb and Pause at the top right. `touch.js` is only another input source. It sends the same key events the keyboard sends, so timing, damage and replays are identical, and the browser's own pointer events (one id per finger) let any number of fingers work at once.

- The stick starts where the thumb lands, anywhere on its side of the screen, and follows a thumb that slides past its rim. Its directions are the controller's (`SprotoGamepad.stickDirections`): on foot in story mode up does nothing and crouch needs a near-vertical pull, in flight it is full 8-way.
- A thumb can slide from one button to the next. Leaving a button lets go of it, except that JUMP stays held while the thumb rolls to another action, so a full-height jump can include a special or the shield. Two fingers on one button, or a finger and a key, do not release each other.
- The buttons show what the weapon bar shows on a keyboard: a wedge while recharging, seconds for a long wait, dashed while the guns are offline, and SHIELD flashes with the SHIELD NOW cue. The weapon bar itself is hidden while they are up.
- Everything is released when a finger is cancelled, the window loses focus, the page is hidden, the window changes size, or a menu, panel or result screen opens. Fingers still down then do nothing until they lift. Turning the phone during a fight also pauses, except online, where a match cannot pause.
- The controls use the bars beside the 16:9 picture first and stay inside the safe area. In portrait the picture moves up and nothing covers it.
- Settings: Touch buttons (Auto, On, Off), Button size (Small, Medium, Large) and Stick side (Left, Right), saved in `localStorage` as `sproto-arcade-touch-v1`. Auto hides the controls when a keyboard, mouse or controller is used and brings them back on the next touch, which presses nothing itself. On keeps them on screen for a keyboard or mouse player too (a mouse can press them); the text then still names keys.
- Local 2P: the buttons play seat 1 (`ArcadeTouch.seatFrame()`, read by `readSeatFrame` in game.js) and seat 2 needs a controller or a keyboard connected to the same device. Online 2P uses the normal path; a match cannot pause, so it has no pause button.
- Not on touch, on purpose: the hidden god-mode test keys (9 9, I and Z). Binding a key in Controller settings needs a keyboard or a controller.

Tests: `runtime/fixtures/touch.test.js` (stick, fingers, release, layout on every supported screen) in `node qa/run-all.mjs .`; `node qa/touch-browser.mjs [root] [part ...]` plays both pages in Chromium with real multi-touch. Not yet tried on a real phone.

### Keyboard

The keyboard layout matches the hub and the other Sproto games: WASD and arrows both move, Space jumps, Shift dashes, Escape pauses and closes the pause screen. Menus also take arrows/WASD and Enter (added with the controller work, through the same focus code), so no screen needs Tab or the mouse. In a typed field (the seed) the arrows keep their usual meaning. Story mode's prompts now list WASD, R (retry after a knockout) and the menu keys.

Tests: `runtime/fixtures/gamepad.test.js` (mapping logic with fake pads, keyboard menu keys) and `qa/gamepad-mapping.test.cjs` (every button pushed through game.js's and rework.js's own key readers, prompts and cache hashes), both in `node qa/run-all.mjs .`; the browser smoke is `node qa/gamepad-browser.mjs` (stubbed `navigator.getGamepads`). Not yet tried with a real controller in hand.

Autofire provides baseline pressure. Prism Rail has two piercing shots, Ricochet Mine two bouncing blasts, and Echo Decoy redirects one explicitly eligible aimed volley. Fixed attacks, shield pulses and mandatory dash fronts ignore decoys. Retry and practice reset the pickup slot; phase transitions retain remaining charges.

Practice and full-run records are separate; practice records are also separated by phase and authored sector. Completing a full encounter offers the next registered encounter. Seeds make simulation and drop order reproducible, with independent attack and loot random streams.

## Current focus: boss art and gameplay preservation

Boss art covers all fourteen encounters in both phases. Each sheet preserves the checked-in level pilot inside the vehicle and provides idle plus three weapon-firing loops with phase-specific projectile art. See **docs/BOSS-SHEETS.md** for atlas registration, review and readiness requirements. The previous30+animation-per-boss goal is superseded. Attack timing, movement, damage, trajectories and counter rules remain unchanged; reviewed boss and projectile hitboxes may follow the new silhouettes.

Fast ordinary enemy shots are capped at6pixels per simulation tick; marked dash/shield fronts at8. Phase2 uses the same limits and adds slow, distinct projectiles after the isolated rule lesson. Slow pressure has a long warning, a bounded population, committed trajectories and protected counter/route intervals. Player movement and required gap geometry are preserved.

Open **review-start.html** for direct full-run and Phase2 practice links, projectile shapes and useful feedback. Current evidence is in **qa/PACING.md** and stage timing notes; prior reports in qa/RELEASE.md and docs/GATES.md are historical. Run `node qa/run-all.mjs .` in the git checkout for gameplay fixtures. Actual browser checks distinguish diagnostic arrangements and forced routing from legal-input clears.

Human reaction comfort and final balance remain unvalidated until people play the game. **qa/playtest.html** starts blank; follow **qa/PLAYTEST.md** for reaction, density and route observations. No human results are fabricated.

Developer interface: docs/INTERFACE.md and docs/GAMEPLAY-TUNING-CONTRACT.md. Completed verified work goes to local main and then the verified GitHub main without force. No shared Fighter/dependent repository pull is allowed before Fighter PR #8 finishes. This Arcade pass uses checked-in assets and proceeds without pulling.

## Very slow Phase2 missiles

Every boss's Phase2 now requests a guarded missile. It moves at1.1pixels/tick (66px/second at the fixed60Hz simulation), locks its original path and shows at least90ticks of warning. There is at most one live missile and at most two total background-pressure shots, with an eight-second minimum emission cooldown. Required dash/shield fronts and authored route/setup guards clear or defer missiles. A normal movement/jump or flight route can avoid an isolated missile without spending a dash.

The missile's first eligible introduction is after180ticks, separate from the ordinary background-pressure lesson at600ticks. Efficient clears may finish while a missile is warning; this is reported rather than forcing longer boss HP. Phase-specific projectile atlases can replace the static fallback through the shared boss presentation adapter without changing missile timing or trajectories.
