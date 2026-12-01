# Implementation map

Nothing in this table is wired. Paths are where a later change would point. The hooks already run on `main` at `5953868`. A still would play once, in front of the banner or the card, and then the existing line would show. This PR does not add that player.

**CS-01** is the only pre-first-fight still and may show High Sproto. Every other row is operators, machines, and objects. No player figure. The left foreground is empty floor.

Save: `sproto-arcade-story-v1` (`story-progress.js`). Revision on this tree is `v: 1`. Open pull request #43 would store story flags on the same key at revision 2. Those flags are not readable here. A still's "once" bit would be a new flag beside `cleared` when that revision exists. Until then, the hook column names the function that already runs.

Shared functions, already in the game:

- Title: `setOverlay('title', ...)` in `game.js`. Markup in `legacy.html`.
- Start: `begin(index)` in `game.js`.
- Boss intro: `startBoss` → `announce`. Chase: `startChase`. Climb: `startCodebreak` in `codebreak.js`. Siege: `startCodebreakArena`.
- Phase two: `enterPhaseTwo` → `PHASE_TWO_NAMES` in `arena-effects.js`.
- Clear and win: `clearLevel`, `clearCoopLevel`.
- Knockout: `hurt`.
- Order: `campaignLevelIndices`, `nextCampaignLevel` in `levels.js`.

"New" means the beat has no card of its own, so the still would need a one-time flag. "Extend" means the brief is a picture for a beat that already shows a banner or a card. Do not register a second cutscene on an extend hook.

Masters live in `art/cutscenes/` under the filenames in each brief. The game will not see them. `picture()` in `game.js` loads paths it is given. Nothing passes it these files.

Pull request #43 is not in this tree. When it lands, the same beats are the run-start, the announce, the clear, the knockout, and the sheriff handoff. The stills attach to those existing functions in the table, not to a second system. CS-23 is the picture for the card that ending would title CHANNEL CHANGED.

| ID | Kind | Trigger | Hook | Asset | Beside |
| --- | --- | --- | --- | --- | --- |
| CS-01 | Extend EX-01 | First Start, index 0, opening not yet seen | `begin` before the fight | `art/cutscenes/cs-01-coin-on-the-dock.png` | Title card. Player allowed |
| CS-02 | Extend EX-03 | `startBoss`, index 0, phase 1 | `announce` Dave | `art/cutscenes/cs-02-the-breakwater.png` | `Fat Head Dave • The Breakwater` |
| CS-03 | Extend EX-05 | `clearLevel`, index 0 | clear card | `art/cutscenes/cs-03-nothing-kept.png` | Next up: Red Kev's Gallery. Coin grant in `hub-link.js` |
| CS-04 | Extend EX-03 | `startBoss`, index 12 | `announce` Redkev | `art/cutscenes/cs-04-next-credit.png` | Placeholder background |
| CS-05 | Extend EX-08 | First `hurt` that drops hp to 0 | lost card | `art/cutscenes/cs-05-another-insert.png` | Down for the count! |
| CS-06 | New picture, same fight | Camera crosses the marina loop join the first time | draw loop in `game.js` | `art/cutscenes/cs-06-same-water.png` | No new line |
| CS-07 | New picture | First pickup spawn | `phase-powerups.js` `step` | `art/cutscenes/cs-07-four-seconds.png` | No new line |
| CS-08 | Extend EX-03 | `startBoss`, index 1 | `announce` Morelight | `art/cutscenes/cs-08-last-light.png` | The Prism Keeper |
| CS-09 | Extend EX-04 | `enterPhaseTwo`, index 1 | Prism Vault banner | `art/cutscenes/cs-09-the-chandeliers.png` | Name stays on the card, not in the art |
| CS-10 | Extend EX-03 | `startBoss`, index 2 | `announce` Crapto | `art/cutscenes/cs-10-not-down.png` | The Sludge King |
| CS-11 | Extend EX-03 | `startBoss`, index 3 | `announce` Halloween 2008 | `art/cutscenes/cs-11-every-room.png` | The Lantern King |
| CS-12 | Extend EX-05 | `clearLevel`, index 4 | clear card | `art/cutscenes/cs-12-no-keys.png` | Next up: Circuit Gate |
| CS-13 | Extend EX-03 | `startBoss`, index 5 | `announce` Bongraker | `art/cutscenes/cs-13-unofficial-door.png` | The Rift Keeper. Unlock tail: The Villain |
| CS-14 | Extend EX-03 | `startBoss`, index 6 | `announce` Big Swole | `art/cutscenes/cs-14-the-walking-wall.png` | The Walking Wall |
| CS-15 | Extend EX-05 | `clearLevel`, index 7 | clear card | `art/cutscenes/cs-15-lands-out.png` | Next up: The Hatchery |
| CS-16 | Extend EX-03 | `startBoss`, index 13 | `announce` Sprotel | `art/cutscenes/cs-16-off-this-cabinet.png` | Last Call. No relic |
| CS-17 | Extend EX-05 | `clearLevel`, index 8 | clear card | `art/cutscenes/cs-17-already-smoke.png` | Next up: Verse Gate. Unlock tail: Jessica |
| CS-18 | Extend EX-05 | `clearLevel`, index 9 | clear card | `art/cutscenes/cs-18-not-for-sale.png` | Next up: Rooftop Breakaway |
| CS-19 | Extend EX-03 | `startChase` | ROOFTOP BREAKAWAY | `art/cutscenes/cs-19-further-up.png` | Unlock tail: Goldie, on the clear |
| CS-20 | Extend EX-03 | `startCodebreak` | CODEBREAK ASCENT banner | `art/cutscenes/cs-20-the-shaft.png` | Climb cue stays mechanical |
| CS-21 | Extend EX-06 | `clearLevel`, index 11, machine down | win card, first beat | `art/cutscenes/cs-21-one-button.png` | Proposed Remote lines. Not in this tree |
| CS-22 | Extend EX-06 | Same clear, second beat | win card | `art/cutscenes/cs-22-frame-of-light.png` | No door in `codebreak.js` |
| CS-23 | Extend EX-06 | Same clear, the card | `setOverlay('won', ...)` | `art/cutscenes/cs-23-channel-changed.png` | Proposed title CHANNEL CHANGED. |
| CS-24 | Extend EX-06 | Same clear, after the tear | win card | `art/cutscenes/cs-24-it-stops.png` | Voice line stays on the card |

Neighbouring copy is the line already in `game.js` or `legacy.html`, quoted in [EXISTING_CUTSCENES.md](EXISTING_CUTSCENES.md). Clue sentences from the dialogue draft are not in the build. The stills do not depend on them being visible. The card can gain them later without a new picture.

Order if someone practices a later index from the level select: the still for that index can still play once. CS-01 plays only when the started index is 0 and the opening has not been seen. Starting at Codebreak does not draw High Sproto.
