# Existing story presentation

Audit of every cutscene, intro, ending, title card, boss banner, and story interstitial in this repo. Nothing here is wired to a change. Replacement lines are proposals for Ken. The pictures, when they are made, still contain no text.

Checked on `main` at `5953868`. The writer drafts for this game (they are not files in this repo) describe a cabinet with no spoken story, no Remote, and no channel change. That description still matches **this tree**. Open pull request #43 (head `886d314`, branch `cursor/story-dialogue-7cf2`) would add a dialogue script, a revision-2 save on the same key, and the card **CHANNEL CHANGED.** That script is not in this checkout. Verdicts below are about what `main` plays. The briefs are drawn so they can sit in front of those hooks, and in front of the pull request's lines once it lands.

There is no story illustration. **EXTEND** means keep the hook and add a still in front of it. **KEEP** means leave the surface as UI. **REPLACE** is used on sentences, not on pictures, because there is no picture to throw out. **RE-ART** is not used.

Shared facts:

- Save key `sproto-arcade-story-v1` (`STORAGE_KEY` in `story-progress.js`). Shape `{ v: 1, cleared, unlocked, updatedAt }`, optional `best` and `coopBest`. `LEVEL_COUNT` is 14. Pull request #43 would raise the revision to 2 on this same key and store flags under `story`. This tree is still v1.
- Story mode is `legacy.html`, title **The Long Way Home**. Machine Trials is `index.html`. A hub ticket on `index.html` redirects to `legacy.html`.
- Overlay: `setOverlay` in `game.js` fills `#eyebrow`, `#title`, `#description`, `#start`. Result screens ignore the jump key for 700 ms (`RESULT_SCREEN_GRACE_MS`).
- Versus banner: `announce` sets `banner` frames. `#notice` shows the string. 100 frames is about 1.7 s at 60 Hz. No skip control on the banner. The fight is not paused.
- Campaign order (`campaignLevelIndices` in `levels.js`): indexes 0, 12, 1, 13, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11.

**Who is drawn today.** The selected pilot, in play, on the left. That sprite is gameplay, not a cutscene. CS-01 is the only new still allowed to show High Sproto, and only before that first fight. From CS-02 on, the new picture is an operator, a machine, or an object. The left foreground is empty floor.

No shipped story string calls a sproto a robot, and none names a creator, a maker, or the Egregore. "Bot Sales" is the operator's name in `acts`. "Read the machine" is the Trials instructor. Those stay.

## EX-01 — Title card

| | |
| --- | --- |
| Name | The Long Way Home |
| Where it plays | Story mode, before `begin()`. `legacy.html` `#eyebrow`, `#title`, `#description`. `load` path calls `setOverlay('title', ...)` in `game.js`. |
| Trigger | Page load, and a return to the title. The eyebrow is `selectedSproto.name + ' in'`. Default skin is Golden Sproto (`playable[0]`, id `rivet`). |
| Files | `legacy.html` lines 61–62. `TITLE_DESCRIPTION` and the title `setOverlay` in `game.js`. |
| Art | No picture. A plum scrim (`#211122` into `#160c1b`) over whatever canvas is underneath, which is empty until Start. Gold eyebrow, Georgia italic title. |
| Duration / skip | Until Start. Not a timed cutscene. Replayable every visit. |
| Story beat | "Fourteen encounters: towering bosses, a rooftop chase, and a climb through the code shaft." The menu tagline says "14 levels • 12 boss fights • 1 chase • 1 ascent". |
| Fit | The count matches the live order (12 boss fights plus the chase and the ascent, with Redkev and Sprotel inside the 12). The card never says the run is a way out of the computer. It does not name a creator. |
| Verdict | **EXTEND.** Brief CS-01, once, the first time Start would call `begin` on Tidebreak. The card stays. The description gets a proposal. |

**Proposed text replacement**

| Current | Replacement | Reason |
| --- | --- | --- |
| Fourteen encounters: towering bosses, a rooftop chase, and a climb through the code shaft. | Fourteen encounters: towering bosses, a rooftop chase, and a climb through the code shaft. FIND THE VAULT. | The sentence is true of the live order. It frames a boss rush and never posts the mission. The added line is the cabinet's own mission, in the same short voice. Do not change 14 to 12. |

Attract lines that can ride the same card later, still not drawn into the art: "INSERT COIN." "ONE MORE GAME." "YOU SHOULDN'T BE AWAKE." Those are the Voice. They are not in this tree.

## EX-02 — Pixel Bar

| | |
| --- | --- |
| Name | Shared menu skin |
| Where | `pixel-bar.js` mounts a `.pixel-bar` into the story overlay and the Trials curtain. Views include home, select, pause, settings, help. Art: `art/catalog-bar.jpg`, frame `art/pixel-bar/frame.png`, coasters `art/pixel-bar/story.png` and `art/pixel-bar/trials.png`. |
| Art | A photographed-style bar plate with pixel type. It is the front door of the cabinet, not a story scene. |
| Duration | Stays until the player picks Story or Trials. |
| Fit | A bar skin on the menu is not a stop at HUB Bar, and it is not Sprotel. Sprotel's fight is EX-03 on his own index. |
| Verdict | **KEEP.** No still. Do not draw this plate as the ending. |

## EX-03 — Versus banner

| | |
| --- | --- |
| Name | `NAME  •  TAG` |
| Where | Fight start. `startBoss` in `game.js` calls `announce(kit.name + '  •  ' + kit.tag, 100)`. Chase: `startChase` announces "ROOFTOP BREAKAWAY" for 95 frames. Climb: `startCodebreak` in `codebreak.js` announces "CODEBREAK ASCENT · CLIMB OR FALL" for 110 frames. Siege: `startCodebreakArena` announces "BITCOIN SHERIFF · SIEGE MODE". |
| Art | Gold italic type on `#notice`. Behind it, the panorama and the boss sheet. No story picture. |
| Duration / skip | About 1.7 s. The fight runs under it. No skip. Replayable every attempt. |
| Story beat | The operator's name and epithet. Goldie and the Sheriff have no `tag` in `acts` because they have no `acts` row. Redkev's tag is "The Red Breakwater". Sprotel's tag is "Last Call". |
| Fit | The epithets match the plan (Breakwater, Prism Keeper, Sludge King, Lantern King, Vault Warden, Rift Keeper, Walking Wall, Jackpot, Smoke Signal, Final Pitch). They do not give the vault clue. The clue is still unwritten on this tree. |
| Verdict | **EXTEND.** CS-02, CS-04, CS-08, CS-10, CS-11, CS-13, CS-14, CS-16, CS-19, CS-20 play once in front of this banner, then the banner. |

## EX-04 — Phase-two arena name

| | |
| --- | --- |
| Name | `PHASE_TWO_NAMES` |
| Where | `enterPhaseTwo` in `game.js`. Naval stages say "Storm Waters". Level id 13 says "Crimson Rotunda". Everyone else uses `PHASE_TWO_NAMES` in `arena-effects.js`: Engine Vault, Prism Vault, Floodgate Hangar, Threshing Barn, Night Transit, Control Bunker, Smoky Forge, Broken Crown Sanctuary, Catalog Lab, Beyond the Dimensional Sea. Banner length `PHASE_TWO_BANNER` (85). |
| Art | The phase-two panorama (for example the bar's second plate) plus the banner. |
| Story beat | Two of the names already say Vault. In the plan those names are the lie: the room is not the vault. |
| Fit | The words can stay. They are the cabinet mislabeling a room. The pictures must not paint the word. |
| Verdict | **EXTEND** CS-09 on the Prism Vault banner. **KEEP** the other names as banners. Engine Vault is the room behind CS-03, without letters. |

## EX-05 — Level clear

| | |
| --- | --- |
| Name | Level clear |
| Where | `clearLevel` in `game.js`, when `nextCampaignLevel` is not -1. Title is the stage name. Description is "Next up: " plus the next title, plus an optional "New Sproto:" tail and a rank line. |
| Trigger | Boss hp reaches 0, or the chase or the climb completes, and a later encounter exists. |
| Art | The same plum card. The arena is behind the scrim. |
| Duration / skip | Until Next level. Jump is ignored for 700 ms. Once per clear; a retry of the phase does not show it. |
| Story beat | The cabinet names the next stage. No clue, no relic sentence, except the hub's Breakwater Coin which is not written on this card. |
| Fit | The plan's stage-clear clues (nothing kept in it, not a venue, not down, no room, you leave through it, unofficial doors, the opposite of a wall, an arrow out, you already forgot, not a room, further up) are absent. |
| Verdict | **EXTEND.** CS-03, CS-12, CS-15, CS-17, CS-18 sit in front of this card. Proposed clue lines are in the dialogue draft. This audit does not paste them into the game. |

## EX-06 — Campaign clear

| | |
| --- | --- |
| Name | That's all, Sproto! |
| Where | `clearLevel` when `nextCampaignLevel(levelIndex) < 0`. On a full run that index is 11, Codebreak Ascent. |
| Files | `game.js` `clearLevel`. |
| Art | Plum card. Label "Campaign clear". Button "Play again". No portal, no remote, no stone arena. |
| Duration / skip | Until Play again. |
| Story beat | "The last giant is down." If `isChase()` is true the description is "You escaped across the rooftops." A normal campaign never ends on the chase, because Rooftop's next index is Codebreak. The rooftop sentence is effectively unused. |
| Fit | This contradicts the waking arc. The run is supposed to end on The Remote and a channel change into Duel, with no HUB Bar stop. The card tells the player the game is over because a boss fell. |
| Verdict | **REPLACE** the two sentences (proposal below). **EXTEND** the same hook with CS-21, CS-22, CS-23, and CS-24. |

**Proposed text replacement**

| Current | Replacement | Reason |
| --- | --- | --- |
| That's all, Sproto! | CHANNEL CHANGED. | The last boss is the lock on the way out, not the end of the world. Pull request #43 already uses this title. It is not on main. |
| The last giant is down. | The vault wasn't a room. It was the way out. | The summit has no safe. The button changes the channel. |
| You escaped across the rooftops. | The vault wasn't a room. It was the way out. | That branch does not run on a full clear. If it ever did, the roofs are not the exit. |

## EX-07 — Co-op campaign clear

| | |
| --- | --- |
| Name | That's all, Sprotos! |
| Where | `clearCoopLevel` in `game.js`, local 2P, when there is no next encounter. Online matches use a different card ("Co-op clear" plus the stage title) and return to the menu. |
| Art | Same plum card, with the co-op time and rank line. |
| Fit | Two seats do not get a different world. The channel change is the same ending. Online settlement stays a hub concern and gets no still. |
| Verdict | **REPLACE** the title (proposal). **EXTEND** only if a local 2P run reaches the summit. The stills do not add a second player. |

**Proposed text replacement**

| Current | Replacement | Reason |
| --- | --- | --- |
| That's all, Sprotos! | CHANNEL CHANGED. | Same ending as solo. Keep the co-op time line under the new description. |

## EX-08 — Knockout

| | |
| --- | --- |
| Name | Down for the count! |
| Where | `hurt` in `game.js` when hp hits 0. Description: `boss.name + ' wins this round.'` Button "Rematch boss", or "Retry chase" on the roofs. Phase 2 offers "Retry phase 2". |
| Also | `announce('KNOCKOUT!', 100)` on the phase-break punch. Chase fail and barrage fail and the shaft fail are EX-09. |
| Art | Plum card. No continue coin. No Voice. |
| Duration | Until Rematch. Retry restarts the current phase, not the campaign. |
| Story beat | Death is cheap. The plan wants the Voice to call it another insert. |
| Fit | Matches the loop. The missing piece is the Voice, not a new system. |
| Verdict | **EXTEND** CS-05, once, the first knockout on a save. Later knockouts stay the card. |

**Proposed text replacement**

| Current | Replacement | Reason |
| --- | --- | --- |
| Down for the count! | Down for the count! | Keep. It is the cabinet's voice and it does not end the mind. |
| (no Voice line) | INSERT COIN. | Add under the card, not in the picture. The Voice wants another credit. It does not name a maker. |

## EX-09 — Fail reasons

| | |
| --- | --- |
| Name | Chase failed, Barrage failed, Ascent failed |
| Where | Chase: "You fell between the rooftops" or Goldie caught you (`game.js`). Barrage: "You fell." Shaft: `codebreak.js`, "You fell into the code shaft." |
| Art | The same lost card with a specific reason. |
| Verdict | **KEEP.** The reasons are mechanical and true. CS-05 covers the continue feeling once. No second still per fail. |

## EX-10 — Pause

| | |
| --- | --- |
| Name | Intermission |
| Where | `game.js` pause: label "Intermission", title "Paused", "Take a breather." plus the coach text. Pixel Bar can restyle the same overlay. |
| Art | Card only. |
| Fit | The plan says leave this quiet. A hub session can show the bar strip. That strip is not a story scene. |
| Verdict | **KEEP.** |

## EX-11 — Cue line

| | |
| --- | --- |
| Name | `#cue` |
| Where | `setCue` / `refreshHud` in `game.js`, `refreshCodebreakHud` in `codebreak.js`, and the cue strings in `stages/01-marina/stage.js` and the other stage files under `stages/`. Examples: "EXPOSED", "SHIELD NOW", "KEEP MOVING · JUMP THE GAPS", "JUMP TO THE NEXT PLATFORM", "SUMMIT REACHED". |
| Art | Cream type, top 12%. Urgent state uses a `#c3195a` glow. |
| Verdict | **KEEP.** Teaching stays mechanical. Story barks, if they are added later, wait for an empty cue. No still on a cue. |

## EX-12 — New Sproto toast

| | |
| --- | --- |
| Name | New Sproto |
| Where | `clearLevel` appends "New Sproto:" when `recordLocalClear` returns ids. Locks live in `UNLOCKS` in `story-progress.js`: Morelight (index 1), The Villain (index 5), Jessica (index 8), Goldie (index 10), or a foreign relic. |
| Art | Extra words on the clear card. Portraits on the select grid grey out until then (`#sproto-portraits button.locked`). |
| Fit | An unlock is a face leaving the lock list. It is not a drawing of the player. |
| Verdict | **KEEP** the toast. Do not add a still of the unlocked skin. |

## EX-13 — Breakwater Coin

| | |
| --- | --- |
| Name | `breakwater_coin` |
| Where | `hub-link.js`. First boss is level index 0, boss id `bront`. Event `arcade.boss_defeated`. The hub grants the coin once, including god mode and a phase-2 retry. The story card does not mention it. |
| Art | Hub status text, when a session is live. |
| Fit | The coin is real. The knowledge ("nothing was ever kept in it") is not on the card. |
| Verdict | **KEEP** the grant. **EXTEND** with CS-03, which shows the coin as an object. A proposed flavour line can sit on the clear card. It is not applied here. |

## EX-14 — Machine Trials curtain

| | |
| --- | --- |
| Name | The long way home (Trials) |
| Where | `index.html` `#message`: "Fourteen machines, two distinct tasks each." Tag: "READ THE MACHINE. TAKE THE OPENING." |
| Art | Cool blue curtain `#09131e` over the arena. No story picture. |
| Fit | Fourteen matches `LEVELS`. The instructor talks about machines, which is the task, not a claim that sprotos are robots. |
| Verdict | **KEEP.** No campaign still plays here. Trials does not grant relics. |

## EX-15 — Trials review page

| | |
| --- | --- |
| Name | Controlled stage review |
| Where | `controlled-stage-review.html` `#message`. |
| Art | A diagnostic curtain. Not shipped as the game. |
| Story beat | "Thirteen machines, two distinct tasks each." |
| Fit | Stale. `index.html` and `levels.js` say fourteen. Sprotel is the fourteenth. |
| Verdict | **KEEP** the page as a tool. The count gets a proposal. |

**Proposed text replacement**

| Current | Replacement | Reason |
| --- | --- | --- |
| Thirteen machines, two distinct tasks each. | Fourteen machines, two distinct tasks each. | `index.html` already says fourteen. The review page was not updated when identity 14 joined the campaign. |

## EX-16 — God mode

| | |
| --- | --- |
| Name | GOD MODE |
| Where | `#god-mode` in `legacy.html`, color `#8ef8d6`. |
| Verdict | **KEEP.** A debug label. No still. |

## EX-17 — Sprotel cues

| | |
| --- | --- |
| Name | Last Call teaching |
| Where | `stages/14-sprotel-bitcoin/stage.js` and `MOVE_LABELS` in `game.js`: beer, drinks, marlin, disk laser, beer stick, cocktail cannon, snacks, sound wave. |
| Art | The bartender frame from `art/generated/bosses/14-sprotel-bitcoin/`, on Last Light's panorama (`levels.js` points id 14 at `art/level-02.jpg`). |
| Fit | He is in the campaign. The plan's "barman is not on this cabinet" is stale. He has no vault line on main, and pull request #43 also gives him none. He does not pitch a Remote part. |
| Verdict | **KEEP** the cues. **EXTEND** with CS-16, once, on his intro banner. No HUB Bar interior. |

## EX-18 — Redkev banner

| | |
| --- | --- |
| Name | Redkev, The Red Breakwater |
| Where | `acts[12]` in `game.js`. Level title "Red Kev's Gallery" (`levels.js`). Phase two announces "Crimson Rotunda" instead of Engine Vault. Art folder `art/generated/bosses/13-redkev-guest09/`. Background `art/redkev-gallery/01-painting-salon.webp`. |
| Fit | He is a separate boss after Dave, with no vault clue. His room has already changed once (marina, then a gallery). Ken will change the background again. |
| Verdict | **EXTEND** CS-04 on the intro banner. The still is a **placeholder**: the red ship, almost no room. Do not paint the salon. Do not treat "Crimson Rotunda" as canon scenery. |
