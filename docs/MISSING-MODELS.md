# Missing models

Date: 2026-12-10. Checked on `main` at `4f2121c` (`docs: art tasks from the gameplay QA pass (#54)`).

In this 2D game a "model" means sprite art: a player character, a boss (each phase), an enemy, an
NPC, a projectile meant to be art, a pickup, a stage prop or a vehicle, and their animation frames.
Backdrops are not models; their seams are covered in `docs/ART-TASKS.md`.

**How this was searched.** Every image path in `assets.js` was resolved by running the file in a
Node VM; all 651 exist. Every `art/` or `fighters/` path written in any JS, HTML, JSON, Markdown or
Python file was checked against the disk. Both pages were then loaded in headless Chromium from a
local loopback server: `legacy.html?assetAudit=1&unlockAll=1` with
`window.__arcadeAssets.loadEverything()` (every level, boss sheet, scrolling panel and Sprotel), and
`index.html` starting both entries of every Machine Trials encounter with each pilot, as
`tools/build-web.mjs` does. That run made 1,356 requests with no failures and no page errors.
`python3 tools/verify-boss-assets.py --require-complete` (128 of 128 files, 76 Sprotel pages) and
`python3 tools/verify-boss-hitboxes.py --require-complete` (56 of 56 pairs) both pass. So no file
is missing. The rest of the audit read the draw code of both modes (`game.js`, `codebreak.js`,
`boss-sheets.js`, `boss-transitions.js`, `rework.js`, `stages/*/stage.js`) for canvas shapes,
fallbacks, reused frames and animation states with no frames of their own. The repo's docs, handoff
files and review pages were checked claim by claim. Two Machine Trials screens were captured
headless to confirm items 2 and 3.

Two modes are in scope. Story mode (`legacy.html`, `game.js`) is the one the hub opens. Machine
Trials (`index.html`, `rework.js`, `stages/`) is the offline default page and is labelled a prototype
(`docs/GAMEPLAY-IMPROVEMENT-PLAN.md:14`).

## Summary

| # | Item | Kind | Status | Where it appears |
| --- | --- | --- | --- | --- |
| 1 | Machine Trials weapon pickups and their weapon effects (Prism Rail, Ricochet Mine, Echo Decoy) | pickup | placeholder | Machine Trials, every encounter that drops a weapon |
| 2 | Machine Trials flying player craft | vehicle | placeholder | Machine Trials: Mudline Trenches (both phases), Verse Gate (both phases) |
| 3 | Machine Trials stage props: Verse carrier debris and Hatchery pods | prop | placeholder | Machine Trials: Verse Gate phase 1, The Hatchery (both phases) |
| 4 | Sprotel Bitcoin phase 2 walk | boss | partial | Story mode, Sprotel Bitcoin phase 2 |
| 5 | Sprotel Bitcoin phase-transition clip | boss | partial | Story mode and Machine Trials, Sprotel Bitcoin phase 1 to 2 |
| 6 | Bitcoin Sheriff (Codebreak) phase 2 defeat | boss | partial | Story mode, Codebreak Ascent, end of the summit fight |
| 7 | Jessica (`sproto1815`) idle breathe pose | player | partial | Story mode, any ground level with Jessica selected |

File missing: 0. Placeholder: 3. Partial: 4.

ChatGPT image prompts for every item below are in `docs/2D-ART-PROMPTS.md`.

## 1. Machine Trials weapon pickups and weapon effects

**Expected path or key.** One manifest per weapon, loaded by `index.html:26`:
`art/rework/weapons/prism-rail/manifest.js`, `art/rework/weapons/ricochet-mine/manifest.js` and
`art/rework/weapons/echo-decoy/manifest.js`. Each has `"status": "reference-only"`,
`"productionApproved": false`, `"sourceKind": "procedural-svg"` and `"clips": []`, and lists
`"Higgsfield generation"` and "atlas frames and durations" as pending (prism-rail `manifest.js:4-6`,
`:30-33`; ricochet-mine `:4-6`, `:31-34`; echo-decoy `:4-6`, `:28-31`). The source record asks for
separate idle, windup, release, recovery and impact clips, or assemble, hold and collapse for the
decoy (`art/rework/weapons/prism-rail/source-record.md`). No frame size or count is given. The
manifests cover the weapon effect only; nothing in the repo specifies art for the pickup token
itself.

**Drawn today.** The pickup is a teal circle of radius 17 with the F key label and the weapon name
in text (`rework.js:189`). Echo Decoy is the player's own pilot sprite at 50 % opacity
(`rework.js:191`). Prism Rail and Ricochet Mine shots use the shared code-drawn player projectiles
(`runtime/core/world.js:397-398`, `projectile-effects.js:96`, `:98`). Pickups come from
`World.drop` (`runtime/core/world.js:156`) with the weapon list in `runtime/weapons/weapons.js:6-8`.

**How to see it.** `index.html?stage=12-codebreak`, Start run, and climb: the first cache drops at
the top of the shaft (`stages/12-codebreak/stage.js`, `codebreak-first-recovery`). The Hatchery drops
one when the first pod shell breaks (`index.html?stage=09-hatchery`).

**Evidence.** `rework.js:189`, `rework.js:191`, `index.html:26`, the three manifests above.

## 2. Machine Trials flying player craft

**Expected path or key.** None is assigned in Trials. Story mode flies the same levels' saucer with
`art/attacks/player/higgsfield/saucer/cockpit-rear.png`, `cockpit-front.png`, `ball-spin/01-16.png`
and the `saucer-shield` frames (`game.js:3906-3910`, `drawSaucer` at `game.js:3186`). Trials already
uses real vehicle art for the speedboat (Marina) and the Moonkeep jet (`rework.js:199`,
`rework.js:107`).

**Drawn today.** For any phase with `mode:'flight'` or `mode:'orbit'` that is not naval and not
Moonkeep, Trials draws a grey ellipse 96 by 34 px with the pilot sprite 48 px tall on top
(`rework.js:203`). Those phases are Mudline's Sludge Belch and Backflush
(`stages/03-mudline/stage.js:40`, `:78`) and Verse Gate's Live Demo and Limited-Time Offer
(`stages/10-verse/stage.js:10`, `:36`). The dash trail for these craft is code-drawn streaks
(`rework.js:119-129`).

**How to see it.** `index.html?stage=03-mudline` or `index.html?stage=10-verse`, then Start run.
Add `&phase=1` for the phase-2 practice entry.

**Evidence.** `rework.js:202-204`; headless capture of both stages shows the grey ellipse under the
pilot.

## 3. Machine Trials stage props: Verse carrier debris and Hatchery pods

**Expected path or key.** None. No manifest or doc names art for these objects.

**Drawn today.**
- Verse carrier debris: four 230 by 175 obstacles (`stages/10-verse/stage.js:12`). `rework.js:165`
  keeps them out of the boss projectile atlas, they are too large for the `bolt` style
  (`rework.js:162`), so they reach the generic fallback and are drawn as flat salmon rectangles
  (`rework.js:171`).
- Hatchery pods: footholds with shell, hatched and broken states (`stages/09-hatchery/stage.js:4`,
  `:10`), drawn as filled ellipses with a crack line and a countdown number
  (`stages/09-hatchery/stage.js:11`).

**How to see it.** `index.html?stage=10-verse`, Start run (debris appears at once, top and bottom
lanes). `index.html?stage=09-hatchery`, Start run (pods appear on the steps).

**Evidence.** The lines above; the headless Verse capture shows the salmon rectangles.

## 4. Sprotel Bitcoin phase 2 walk

**Expected path or key.** A `walk` entry in phase 2 of `ArcadeSprotelArt.phaseAnimations`
(`sprotel-art.js:2`). Phase 1 has one: 16 frames at 10 fps on four 1024 by 1024 pages of 2 by 2
cells, each cell 512 by 512 (`art/generated/bosses/14-sprotel-bitcoin/p1-walk-page1.png` to
`page4.png`). The paged-animation rule is in `AGENTS.md` ("2×2 pages", "sixteen distinct native
frames per animation"). Phase 1 lists walk among its six animations
(`docs/SPROTEL-BITCOIN-PHASE-1.md:11`); phase 2 has seven actions and no walk
(`docs/SPROTEL-BITCOIN-PHASE-2.md:11`).

**Drawn today.** After a Sprotel attack has finished plus 32 ticks, `legacyPose` asks for the
`walk` animation (`boss-sheets.js:553`). In phase 2 there is none, so `drawSprotelAnimation` falls
back to `idle` (`boss-sheets.js:625`). In phase 2 the boss moves only after the beer-stick swing:
it steps back towards home at up to 7 px per tick (`game.js:2080-2085`), and once the 32-tick
recovery is over it slides there in its idle frames.

**How to see it.** `legacy.html?level=14`, reach phase 2 (double-tap 9 for god mode, then I for
the damage boost), and watch the return after a Beer Stick swing.

**Evidence.** `boss-sheets.js:553`, `boss-sheets.js:625`, `game.js:2080-2087`. Command:
`node -e 'const vm=require("vm"),fs=require("fs");const c={};c.globalThis=c;vm.createContext(c);vm.runInContext(fs.readFileSync("sprotel-art.js","utf8"),c);console.log(c.ArcadeSprotelArt.phaseAnimations.map(p=>Object.keys(p)))'`
prints phase 1 with `walk` and phase 2 without it.

## 5. Sprotel Bitcoin phase-transition clip

**Expected path or key.** `art/generated/bosses/14-sprotel-bitcoin/phase-transition.png`, plus an
entry `14:[cell width, source scale, P1 origin, P2 origin, cache pin]` in the `layouts` table of
`boss-transitions.js:3-18`. The path is built from the boss folder (`boss-transitions.js:21-24`).
Spec from the existing 13 clips: 100 frames in a 10 by 10 grid, cells 288 px tall and 384 or 400 px
wide (`boss-transitions.js:19`), five seconds long (`boss-transitions.js:1`, `:20`). Example:
`art/generated/bosses/12-codebreak-sproto3106/phase-transition.png` is 4000 by 2880. Identities 1
to 13 all have one; 14 does not.

**Drawn today.** `ArcadeBossTransitions.draw` returns false when the encounter has no clip
(`boss-transitions.js:97`). Story mode then draws the normal boss sheet through the phase shift
(`game.js:2906`) while the backdrop blends (the fallback that `game.js:3953-3955` describes). Machine
Trials does the same through `drawTrial` (`boss-transitions.js:119-134`).

**How to see it.** `legacy.html?level=14` and finish phase 1 (god mode as in item 4), or
`index.html?stage=14-sprotel-bitcoin`, Start run, and finish phase 1.

**Evidence.** `ls art/generated/bosses/*/phase-transition.png` lists 13 files with no Sprotel entry;
`boss-transitions.js:3-18`.

## 6. Bitcoin Sheriff (Codebreak) phase 2 defeat

**Expected path or key.** No spec in the repo. The boss sheets hold idle plus three weapon rows only
(`docs/BOSS-SHEETS.md:30`, "sixteen nonempty padded cells"), so
`art/generated/bosses/12-codebreak-sproto3106/p2.png` has no defeat frames. The pre-sheet art has a
four-frame wreck (`art/codebreak/wreck-0.png` to `wreck-3.png`) and a detached head
(`art/codebreak/head.png`, 88 by 140, last changed in `a25acb1` on 2026-11-03).

**Drawn today.** When the summit boss reaches 0 HP a 115-tick wreck sequence starts
(`codebreak.js:373`, `codebreak.js:335`). The current sheet keeps drawing, fully opaque, and the old
wreck frames are used only if the sheet fails (`codebreak.js:528-530`). From tick 25 the old
yellow-and-red robot head (`head.png`) flies off over it (`codebreak.js:531-539`). That head belongs
to the replaced mecha design; the current sheet shows the Sheriff in a green dome on a red walker.
Other bosses fade out instead (`game.js:2903`, story `renderBoss`).

**How to see it.** `legacy.html?level=12`, climb to the summit, defeat the Sheriff (god mode and
damage boost as in item 4) and watch the last two seconds.

**Evidence.** `codebreak.js:526-539`; compare `art/codebreak/head.png` with
`art/generated/bosses/12-codebreak-sproto3106/p2-presentation.webp`.

## 7. Jessica (sproto1815) idle breathe pose

**Expected path or key.** `ART.sprites.sproto1815.poses[1]`, the breathe half of the idle loop.
Spec from `assets.js:19`: 256 by 256 PNG, anchor `[112,210]`, like every other playable Sproto's
`01.png`.

**Drawn today.** Pose 1 points at `fighters/poses/sproto1815/00.png`, the same file as pose 0
(`assets.js:19`). Story mode alternates poses 0 and 1 every 23 ticks while standing
(`game.js:1383`), so Jessica's idle never moves. The other 13 playable Sprotos have distinct pose 0
and pose 1 files. A `fighters/poses/sproto1815/01.png` exists but is not used; it shows her without
the axe she holds in every other pose.

**How to see it.** `legacy.html?level=2`, pick Jessica (unlocked by clearing The Hatchery, or add
`&unlockAll=1`), start and stand still.

**Evidence.** `assets.js:19`, `game.js:1383`. Command:
`md5 fighters/poses/sproto1815/00.png fighters/poses/sproto1815/01.png` (different files, but the
manifest uses `00.png` twice).

## Checked and fine

- **Boss sheets, identities 1 to 13, both phases.** All 26 boss and 26 projectile atlases are
  `ready:true` (`boss-sheets.js:46-99`) and verified complete by the two `--require-complete`
  tools. Every phase has idle and three firing rows. Rooftop Breakaway (11) uses only its phase-1
  sheet in story mode because the chase is single-phase; Trials uses both.
- **Neon Tomorrow phase-1 projectiles** are byte-identical to the phase-2 sheet (same MD5 for
  `05-neon-sproto102/p1-projectiles.png` and `p2-projectiles.png`, one version pin in
  `boss-sprite-presentations.js:24`). This is a recorded, approved same-boss reuse
  (`docs/BOSS-SHEETS.md:5`, `docs/BOSS-VALIDATION.md:9`), so it is not listed as a stand-in. It does
  sit uneasily with `AGENTS.md`, which asks for attack-specific projectiles per phase.
- **Sprotel Bitcoin.** 13 animations, 9 projectile families, 125 page files, all present;
  `ArcadeSprotelArt.complete` is true and `missing` is empty (`sprotel-art.js:2`). Only items 4 and 5
  are absent.
- **Density missiles** for identities 1 to 13 (`art/generated/missiles/01` to `13`,
  `boss-sheets.js:938-939`). Sprotel has `densityBarrage:false` in both modes (`levels.js`,
  `stages/14-sprotel-bitcoin/stage.js:92`).
- **Phase heart and shield pickups**: `art/generated/pickups/items.png` and its WebP copy
  (`boss-sheets.js:940-943`). `docs/PHASE-POWERUPS.md:17` says pickups wait for accepted art; that
  gate is now open (`phase-powerups.js:4`).
- **Story player vehicles**: speedboat (`speedboat.js`), saucer (`game.js:3186`) and the Moonkeep jet
  (`moonkeep-jet.js`, deliberately code-painted pixel art, see its line 1). The saucer's red arm and
  ball launcher are code-drawn pixel parts (`game.js:3216-3270`); no doc asks for art for them.
- **Playable Sprotos**: all 14 have poses 0, 1, 6, 8, 9 and 10 and a walk loop, which is everything
  `groundPose` uses (`game.js:1372-1384`). Morelight's walk is four steps from three drawings
  (`assets.js:7`); the other 13 have eight. Eight more frames, `fighters/poses/morelight/walk/00.png`
  to `07.png`, sit unused in that folder. Only Golden Sproto has firing frames (`cast`); the others
  stand idle while firing, by design. Trials draws pilots with poses 0, 6, 8 and 10 only
  (`rework.js:204`); the walk art exists but Trials does not use it, which is code, not art.
- **Fallback-only sprites**: the fighter-sprite boss poses in `assets.js` (for example Redkev's single
  repeated frame, `assets.js:30`, and Vela's four-frame walk) are drawn only when a boss sheet fails
  (`game.js:2881-2925`). Start waits for the sheets, so play never reaches them. The same applies to
  the Trials machine drawings behind `drawMachine` (Rooftop's yellow-face Goldie in
  `stages/11-rooftop/stage.js:33-38`, the Codebreak rig in `stages/12-codebreak/stage.js:8-18` and
  `:43-55`), the Mudline mecha (`game.js:2732`) and the Goldie hover sheet (`game.js:3295`).
- **Effects and rule cues** (not models): player shots and impacts (`projectile-effects.js`, code
  pixel art shared by both modes), shields and dash trails in Trials (`rework.js:119-129`, `:209`),
  ceiling sweeps (`game.js:664-676`, all with art), hazard warnings, aim lines, the beer-stick
  warning box, target outlines and labels. `boss-sheets.js:592-593` keeps Trials' reels, cover,
  relays and pressure pipes as deliberate drawings; Verse's four orbit modules are drawn on purpose
  as "solid hardware" (`stages/10-verse/stage.js:65-66`).
- **Stale doc claims that are no longer true**: Codebreak's "placeholder art" and procedural
  articulation (`stages/12-codebreak/stage.js:1`, `docs/HIGGSFIELD-HANDOFF.md:24`, `qa/RELEASE.md:25`,
  `docs/ANIMATION-PRODUCTION.md:15-17`) are replaced by sheet 12 in both modes. The unanchored
  Sheriff sprite and Rooftop's yellow-face placeholder (`qa/SLICE.md:26`) are now fallback only.
  `docs/GATES.md:33` and `art-review.html` ("placeholder drawings") predate the sheets. The missile
  "mapped placeholder" in `docs/STATUS.md` is now `status:'integrated'`
  (`art/gameplay/projectiles/projectile-assets.js:3`). The unused fallback `bront` frames in
  `CLAUDE_HANDOFF_OPTIMIZATION.md:37` are no longer loaded (`CLAUDE_HANDOFF_STATUS.md:22`).
- **Superseded plans, not gaps**: the 30-plus clips per boss, 0 of 12 terminal clips and the 388
  planned requests (`docs/ASSET-COVERAGE.json`, `art/rework/bosses/*/manifest.js`,
  `art/rework/review/REVIEW.md:5`, `qa/animation-inventory.mjs`). `AGENTS.md` and `docs/STATUS.md`
  record that requirement as superseded. No boss has hit or death frames; the accepted spec is idle
  plus three firing loops.

## Not checked

- Items 4, 5 and 6 were read from code, not watched in a running story level. Items 2 and 3 were
  seen in headless captures. Nothing here was play-tested by a person.
- Frame quality, pilot identity and art direction of existing sheets were not reviewed.
- Cutscene stills: the 24 files under `art/cutscenes/` named in `docs/cutscene-art/` do not exist,
  but they are illustration briefs, not sprite models, and nothing in the game loads them
  (`docs/cutscene-art/IMPLEMENTATION_MAP.md:3`, `:21`).
- Hub-side art, such as the Breakwater Coin's placeholder gem (`README.md:11`), belongs to the hub
  repo.
- Online co-op rendering was not run. `tools/build-web.mjs` was not run, because this repo's
  `node_modules` has no Playwright. The headless audit above used the same page sequence with
  Playwright from a sibling checkout.
