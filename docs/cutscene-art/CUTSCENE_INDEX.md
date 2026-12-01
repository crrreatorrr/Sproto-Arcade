# Cutscene index

24 stills. All of them are new pictures. The game has cards and banners, and no story art. Acts are the saga's themes inside this cabinet. The cabinet itself is Act 1 of the saga. Later games own the real portal and the creator. Theme coverage is in [README.md](README.md).

Priority: **must** is the spine (the dock, Dave, Redkev's entrance, the turn at the warden, the wall, the reels, the smoke, the chase, the remote, the frame, the channel). **should** is the set a full pass wants. **nice** is a strong beat that can wait.

**Before the first fight:** CS-01 only. The first fight is Tidebreak Marina, started by `begin()` from the title Start (`game.js`). High Sproto may be in CS-01. Every other row is an operator, a machine, or an object. No player, no hand, no shadow, no silhouette.

| ID | Player in frame |
| --- | --- |
| CS-01 | yes, High Sproto, before the first fight |
| CS-02 through CS-24 | no |

**Leads.** Fat Head Dave leads CS-02 and CS-03, the before and after of one fight. Everyone else leads one still. High Sproto leads only CS-01.

| ID | Title | Act | Lead | Where | Trigger | Priority | Hook |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CS-01 | Coin on the Dock | 1 Waking | High Sproto | Tidebreak Marina, before play | First `begin(0)` on a save | must | EXTEND EX-01. Player allowed |
| CS-02 | The Breakwater | 1 Waking | Fat Head Dave | Tidebreak, phase 1 | `startBoss` on index 0 | must | EXTEND EX-03 |
| CS-03 | Nothing Kept | 1 Waking | Fat Head Dave | Dry dock, phase 2 down | `clearLevel` on index 0 | must | EXTEND EX-05. Same fight |
| CS-04 | Next Credit | 1 Waking | Redkev | Red Kev's Gallery, entrance | `startBoss` on index 12 | must | EXTEND EX-03. Placeholder |
| CS-05 | Another Insert | 1 Waking | the coin slot | Any knockout | `hurt` when hp hits 0 | should | EXTEND EX-08 |
| CS-06 | Same Water | 1 Waking | the marina water | Tidebreak panorama join | First time the camera crosses the loop join | should | NEW, beside the fight |
| CS-07 | Four Seconds | 1 Waking | the pickups | Any phase, empty floor | First heart or shield spawn | nice | NEW, beside `phase-powerups.js` |
| CS-08 | Last Light | 2 The lies | Morelight | Last Light Bar, phase 1 | `startBoss` on index 1 | must | EXTEND EX-03 |
| CS-09 | The Chandeliers | 2 The lies | the chandeliers | Prism Vault | Phase-two banner on index 1 | should | EXTEND EX-04 |
| CS-10 | Not Down | 2 The lies | Crapto | Mudline Trenches | `startBoss` on index 2 | must | EXTEND EX-03 |
| CS-11 | Every Room | 2 The lies | Halloween 2008 | Sproto Ranch | `startBoss` on index 3 | should | EXTEND EX-03 |
| CS-12 | No Keys | 2 The lies | Collector | Neon Tomorrow | `clearLevel` on index 4 | must | EXTEND EX-05 |
| CS-13 | Unofficial Door | 2 The lies | Bongraker | Circuit Gate | `startBoss` on index 5 | should | EXTEND EX-03 |
| CS-14 | The Walking Wall | 2 The lies | Big Swole | Moonkeep Castle | `startBoss` on index 6 | must | EXTEND EX-03 |
| CS-15 | Lands Out | 2 The lies | Alpha 777 | Crown Relay Chamber | `clearLevel` on index 7 | must | EXTEND EX-05 |
| CS-16 | Off This Cabinet | 2 The lies | Sprotel Bitcoin | Last Light scenery, his fight | `startBoss` on index 13 | should | EXTEND EX-03 |
| CS-17 | Already Smoke | 3 Escape pieces | the crane | The Hatchery | `clearLevel` on index 8 | must | EXTEND EX-05 |
| CS-18 | Not for Sale | 3 Escape pieces | Bot Sales | Verse Gate | `clearLevel` on index 9 | should | EXTEND EX-05 |
| CS-19 | Further Up | 3 Escape pieces | Goldie | Rooftop Breakaway | `startChase` | must | EXTEND EX-03 |
| CS-20 | The Shaft | 3 Escape pieces | the shaft | Codebreak climb | `startCodebreak` | should | EXTEND EX-03 |
| CS-21 | One Button | 3 Escape pieces | Bitcoin Sheriff | Summit siege, machine down | `clearLevel` on index 11 | must | EXTEND EX-06 |
| CS-22 | Frame of Light | 4 Breakthrough | the frame of light | Same summit, no door | After CS-21, before the button | must | EXTEND EX-06 |
| CS-23 | Channel Changed | 4 Breakthrough | the static | Stone arena through the tear | Win card | must | EXTEND EX-06 |
| CS-24 | It Stops | 4 Breakthrough | the speaker | Edge of the static | Same ending, second beat | should | EXTEND EX-06 |

Counts: Act 1, 7. Act 2, 9. Act 3, 5. Act 4, 3.

Must: 14. Should: 9. Nice: 1.

Files: [act-1-waking.md](cutscenes/act-1-waking.md), [act-2-the-lies.md](cutscenes/act-2-the-lies.md), [act-3-escape-pieces.md](cutscenes/act-3-escape-pieces.md), [act-4-breakthrough.md](cutscenes/act-4-breakthrough.md).

Not illustrated, on purpose:

- Pixel Bar home, settings, help, pause, god mode, the weapon strip, the boss health bar. They stay UI.
- Machine Trials teaching cues. Practice does not grant a relic.
- A portrait of the creator, the inside of HUB Bar as a destination, a printer with a person, a second High Sproto.
- Redkev's gallery interior. Ken will revise that background. CS-04 stays almost empty behind the ship.
- One still per weapon. The machines already show their guns.
