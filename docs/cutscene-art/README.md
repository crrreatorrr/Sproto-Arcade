# Cutscene artwork briefs — Sproto Arcade

Artwork planning only. No gameplay code, no dialogue wired into the game, no captions inside pictures. Ken generates the stills in ChatGPT from these prompts. A later change can show them. This pull request does not.

This game is Act 1 of the saga, part 2: get out of the computer. It follows Sproto Fighter and hooks toward Sproto Duel. The index still sorts stills by the four saga themes, because a cabinet can wake a mind, lie about a vault, hand over a part, and then change the channel. Later games own the real portal and the creator. Nothing here names or draws that.

## What this folder is

| File | Job |
| --- | --- |
| [STYLE_GUIDE.md](STYLE_GUIDE.md) | Measured look, palette, sheets, the style anchor |
| [EXISTING_CUTSCENES.md](EXISTING_CUTSCENES.md) | Every story surface the game already plays, with KEEP / RE-ART / EXTEND / REPLACE, and a proposed line only where shipped text fights the waking arc |
| [CUTSCENE_INDEX.md](CUTSCENE_INDEX.md) | The set, by saga act, with the lead, plus which theme each still carries |
| [IMPLEMENTATION_MAP.md](IMPLEMENTATION_MAP.md) | Hook, file, asset path, and whether it extends a surface or is new |
| [cutscenes/](cutscenes/) | One file per act. Every still has a shot, a hook, and a prompt |

`art/cutscenes/` is an empty inbox (`.gitkeep` only). Finished PNG masters go there, named as in each brief. The game's images already live under `art/` (`art/level-01.jpg`, `art/generated/bosses/`). Nothing in `game.js` reads `art/cutscenes/`. Do not hotlink a chat image into the build.

## How to generate

1. Read [STYLE_GUIDE.md](STYLE_GUIDE.md). Generate the sheets first, one chat per sheet: High Sproto (CS-01 only), Dave, Redkev, Morelight, Crapto, Halloween 2008, Collector, Bongraker, Big Swole, Alpha 777, Sprotel, the crane without a face, Bot Sales, Goldie, Bitcoin Sheriff. Generate the High Sproto sheet only for CS-01, and do not attach it to any later chat.
2. New chat per batch of one place (the marina, Last Light, the trenches, the ranch, Neon, the gate, Moonkeep, the crown, the hatchery, the verse, the roofs, the shaft, the summit). Attach only the sheets for whoever is in frame. Paste the style anchor, then **one** scene prompt. Do not paste two scenes into the same message.
3. Ask for a single 16:9 picture, 1280×720. That is the canvas in `legacy.html` and `game.js`.
4. If a sign, a reel, a badge, a ticket, or a neon tube comes back with writing, reject it and send the same prompt again with the negative block repeated. Do not paint the letters out by hand in a way that leaves a scar of text.
5. Save the PNG under `art/cutscenes/<id>-<slug>.png`. This PR does not add those PNGs and does not add an image to any screen.

The caption is not part of the picture. Today the line types in `#notice` (versus banner), `#cue` (teaching), or the centered `.card` (clear, knockout, win). Each brief keeps the face and the key prop out of the center card and out of the top-center banner. Bottom 120 pixels are floor.

## Rules that bind every prompt

- Sprotos are consciousnesses trapped in a digital world. They are not robots. Draw the furry pilots already in `art/generated/bosses/`. The tug, the crane, the walker, the dragon, and the bartender frame are equipment.
- Do not depict, name, or hint at a creator. No Egregore, no maker, no author at a desk, no face in the sky. Unease is a repeated coin, a room that was never a room, smoke with nobody in it, or a speaker with no mouth.
- The Voice is unnamed and faceless. It is a sourceless gold ripple `#ffcc59`, or a dock speaker with no grille. It has no body and no mask.
- No text, letters, numbers, captions, bubbles, logos, watermarks, or UI in the picture. The live bar panorama and the jackpot cards have marks. The stills do not copy them.
- **No player character, no hero, no protagonist figure in frame.** That line is on every prompt except CS-01. No pilot of the player's, no hand, no shadow, no silhouette, no reflection, no over-the-shoulder view, and no likeness on a badge or in a puddle. The left foreground is empty floor or an object.
- **Exception, before the first fight only: CS-01 Coin on the Dock.** The first fight is Tidebreak Marina, Fat Head Dave, the first call to `begin()` from the title Start. High Sproto may be in that still. No other still may show him. There is no "without the player" alternate. CS-01 is the picture with him. Every other picture is the picture without him.

## Story decisions

The writer drafts were read against an older tree. Where they differ from this repo, the still follows the repo, and the difference is named here.

Checked on `main` at `5953868`. Open pull request #43 (branch `cursor/story-dialogue-7cf2`, head `886d314`) adds spoken lines, a revision-2 save, and the channel-change card. That script is **not** in this tree. The stills use the hooks that exist here, and name the pull request where a later wire-up would meet it. This PR does not merge that one.

- The campaign is 14 encounters, not 12 and not 13. `campaignLevelIndices` in `levels.js` is Tidebreak Marina, Red Kev's Gallery, Last Light Bar, Sprotel Bitcoin, Mudline Trenches, Sproto Ranch, Neon Tomorrow, Circuit Gate, Moonkeep Castle, Crown Relay Chamber, The Hatchery, Verse Gate, Rooftop Breakaway, Codebreak Ascent. `REDKEV_READY` and `SPROTEL_READY` are both true. The plan's "thirteen encounters, no Sprotel on the cabinet" is stale. Sprotel is a boss after Last Light. He is not a HUB Bar stop. He gets one still (CS-16) and no vault clue.
- Redkev is his own boss, level id 13, campaign slot 2, after Dave. He is not a vault-clue operator. The live title is "Red Kev's Gallery" and phase two announces "Crimson Rotunda". **His background brief is a placeholder. Ken will revise it.** The still shows the red ship and almost no room.
- There is no illustrated cutscene. Story today is the title card, the versus banner, the phase-two name, the clear card, the knockout card, and the win card "That's all, Sproto!" See [EXISTING_CUTSCENES.md](EXISTING_CUTSCENES.md).
- The ending the plan and pull request #43 want is The Remote, then **CHANNEL CHANGED**, into Sproto Duel, with no HUB Bar scene. Main still shows the old win card. The stills are drawn for that ending. The proposed line swap is in the audit. This PR does not edit `game.js`.
- The twelve who pitch a Remote part are the original index order 0 through 10, and Bitcoin Sheriff (index 11) hands it over. Redkev (index 12) and Sprotel (index 13) do not pitch a part. That matches the plan and the unmerged script. It is not "everyone in the 14."
- The Hatchery boss is named High Sproto in `acts`. The still treats him as a copy that has already gone to smoke, with no face, because that face is the lead and the lead is only in CS-01.
- Playable Sproto Sheriff (`sproto3106`) and Bitcoin Sheriff share a red face in the art. The sheriff leads only CS-21. The star is blank, so the portrait's letter does not ship into the picture.
- The plan's channel-change image is a bald wizard in a stone arena. That wizard is Duel's lead. This set shows the stone and a staff on the ground, and nobody holding it. Duel's own opening is where that person stands.
- Spoken lines on main do not say "robot", "maker", or "Egregore". "Bot Sales" is a name and stays. "Read the machine" is the Trials instructor and stays. The conflict is the win card, which ends the run when the last boss falls.

## Theme coverage

A loop is a coin, a panorama that repeats, a continue, a pickup that expires. Waking is a pilot whose machine is down, or a coin that was never treasure. The Voice is a speaker or a gold ripple. A knowledge object is a blank coin, an empty ring, a blank reel, smoke, or a remote with one button. The local exit is a frame of light, then static, then a stone floor. The real world and the creator are not in this set.

| Id | Lead | Waking | Loop | Voice | Knowledge | Wall / exit | Printer, Hatchery, or hollow echo |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CS-01 | High Sproto | he almost remembers the dock | a coin in the air | a speaker, no mouth | | the sea is pixels | |
| CS-02 | Fat Head Dave | the first operator does not know him | the tug keeps the channel | | | | |
| CS-03 | Fat Head Dave | the tug is down | | | a coin that held nothing | the dry dock is not a vault | |
| CS-04 | Redkev | a second mind on the same water | the cabinet ran the shape again | | | | placeholder only; not a biography |
| CS-05 | the coin slot | | death is another insert | a ripple over the slot | | | |
| CS-06 | the marina water | | the same harbor, both edges | | | | |
| CS-07 | the pickups | | a heart that expires | | | | |
| CS-08 | Morelight | he is hosting, not waking clean | the same stools | | | | |
| CS-09 | the chandeliers | | a room that keeps its name | | the name was never a place | | |
| CS-10 | Crapto | | everything sinks | | it is not down | | |
| CS-11 | Halloween 2008 | the lantern has seen every room | the harvest repeats | | no room by that name | | |
| CS-12 | Collector | the warden has no keys | | | an empty ring | you leave through it | |
| CS-13 | Bongraker | | the gate stays official | | a rift is an unofficial door | | |
| CS-14 | Big Swole | | the wall's job is to hold | | | the opposite of a wall | the dragon is a machine |
| CS-15 | Alpha 777 | the reels refuse the house | | | a blank arrow, outward | | |
| CS-16 | Sprotel Bitcoin | he woke earlier and is still on a loop | last call, again | the ripple is thin in the bar | he does not hand over the truth | | the frame is a machine; he is not |
| CS-17 | the crane | the copy already knew | | | smoke, no handwriting to read | | a hollow echo, no face |
| CS-18 | Bot Sales | | every room was a pitch | | it is not a room | | |
| CS-19 | Goldie | | the chase will not let you stop | | | further up | |
| CS-20 | the shaft | | platforms that repeat | | | a climb with no door yet | |
| CS-21 | Bitcoin Sheriff | the warrant goes quiet | | | one button, blank | the way out of the cabinet | |
| CS-22 | the frame of light | he understands it was never a place | | the speaker still wants a coin | the remote on the floor | a frame, no safe | |
| CS-23 | the static | | the channel changes | the ripple stops at the tear | | stone, and a staff with nobody | |
| CS-24 | the speaker | | | the alarm cannot follow | | | |

Counts: Act 1, 7. Act 2, 9. Act 3, 5. Act 4, 3. 24 stills. 14 must, 9 should, 1 nice. All of them are new pictures. Several extend a banner or a card. None replace a picture, because the game has no story pictures.

Player in frame: **CS-01 only.**

## Leads

One lead each, except the pair the plan ties to one fight: Fat Head Dave before the tug falls (CS-02) and after it, with the coin (CS-03). High Sproto leads only CS-01. Redkev leads only CS-04, and that still is a placeholder. The Voice is never a person and is never the lead. A speaker or a ripple may sit in another still as weather.
