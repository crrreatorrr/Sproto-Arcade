# Sproto Arcade style guide

Measured from the repo on 1 Dec 2026, commit `5953868`. Every ChatGPT prompt in `cutscenes/` pastes the style anchor from the bottom of this file, unchanged, so a new chat still matches the game.

The look to match is the **live cabinet**, not a new illustration style. Story mode is a side-view 2D run-and-gun on a 1280×720 canvas: pixel panoramas, thick-outline boss sheets, a sproto pilot visible inside each machine. There is no shipped story illustration. Do not invent 3D, a photograph, a painterly sky, or a CRT scanline pass. The renderer sets `imageSmoothingEnabled` to false and does not draw scanlines.

## Frame

| Fact | Value | Source |
| --- | --- | --- |
| Canvas | **1280×720**, 16:9 | `legacy.html` canvas; `index.html` canvas; `const W = 1280, H = 720` in `game.js` |
| Ground | `FLOOR = 604` | `game.js` |
| Boss home | x = 1010, facing left, scale about 4.4 | `BOSS_HOME` and `startBoss` in `game.js`; `projectileFacing: 'left'` in `boss-sheets.js` |
| Camera | Orthographic side view. The world scrolls. There is no perspective camera. | `game.js` draw |
| Smoothing | Off on sprites and bosses | `ctx.imageSmoothingEnabled=false` in `game.js` |
| Tick | 60 Hz (`1000/60`) | `game.js` loop |
| Versus banner | `#notice`, gold italic, about 100 frames (1.7 s). Default `announce` is 110 frames. Phase-two names use `PHASE_TWO_BANNER` = 85. | `legacy.html`; `announce` in `game.js`; `arena-effects.js` |
| Type in the UI (never inside the picture) | Story cards: Georgia italic titles, system UI. Pixel Bar menus: Pixelify (`BarPixel`) and Press Start 2P (`BarTitle`) from `art/pixel-bar/` | `legacy.html`; `pixel-bar.css` |
| Master size for these stills | **16:9, 1280×720** | The canvas. Drop PNG masters in `art/cutscenes/`. Nothing loads them. |

**Safe area.** A later change would type lines in the existing chrome, not on the picture.

- Story cards sit in `.overlay > .card`, centered, max width 80% (`legacy.html`). Put the face and the one important prop in the right third. The middle can be sky, water, or empty floor.
- `#notice` is centered at `top: 21%`. `#cue` is centered at `top: 12%`. Keep heads out of that band.
- The HUD is a gradient from `#100b16` across the top. The weapon strip sits on the bottom. Bottom 120 pixels are floor. The left foreground is the side the pilot stands on in play. In every still except CS-01 that side is empty floor or an object.

## Palette pulled from code

Story chrome (`legacy.html`):

| Hex | Role |
| --- | --- |
| `#17121a` | Page background |
| `#2a192a` | Screen behind the canvas |
| `#fff0c9` | `--cream`, body text |
| `#ffcc59` | `--gold`, eyebrows, hearts, buttons |
| `#181218` | `--ink` |
| `#211122` | Menu panel (with alpha `f2` as `#211122f2`) |
| `#160c1b` | Overlay scrim |
| `#140c18` | Menu top bar |
| `#25192c` | Slots, locked buttons |
| `#b88a53` | Menu rule |
| `#ef7c57` | Boss health `accent-color` |
| `#fff2bc` | Cue line |
| `#c3195a` | Urgent cue glow. UI only. Do not paint it as eyes. |
| `#ffde65` | Weapon-key gold |
| `#6aebff` | Missile key |
| `#99fb92` | Bomb key |
| `#8ef8d6` | God-mode label |
| `#201125` | Notice shadow |

Pixel Bar (`pixel-bar.css`), the menu skin over `art/catalog-bar.jpg`. It is chrome, not a cutscene:

| Hex | Role |
| --- | --- |
| `#231b19` | Bar fallback behind the photo |
| `#ffedce` | Bar text |
| `#ffc778` | `--gold` on the bar |
| `#ffefbd` | Sign |
| `#19383c` | Buttons |
| `#0a0f13` | Drop shadow |

Machine Trials (`index.html`) uses a cooler set: page `#111b25`, gold `#ffce7a`, focus `#71e8ed`. Story stills follow the story cabinet, not the Trials curtain.

Boss accent colors (`acts` in `game.js`):

| Operator | Hex |
| --- | --- |
| Fat Head Dave | `#ff855e` |
| Morelight | `#83ceff` |
| Crapto | `#f0b075` |
| Halloween 2008 | `#ffbf5b` |
| Collector | `#9be1ff` |
| Bongraker | `#e6b6ff` |
| Big Swole | `#87d7ff` |
| Alpha 777 | `#eff5ae` |
| High Sproto (the copy's banner only) | `#a5c4ff` |
| Bot Sales | `#efa7ff` |
| Redkev | `#ff3434` |
| Sprotel Bitcoin | `#19d9ed` |

Pickup timing (`phase-powerups.js`): a heart and a shield each last `PICKUP_TTL` = 240 ticks (four seconds) uncollected. The shield that is caught lasts `SHIELD_TTL` = 600 ticks (ten seconds) or one hit. Draw the objects. Do not draw a timer.

## What a sproto is, in the picture

Sprotos are minds in a digital world. In this game they are the furry pilots inside the machines: huge eyes, thick black contours, flat color, a face you can read through the canopy. The sheets in `art/generated/bosses/` are the authority. `boss-sheets.js` sets `includesPilot: true`.

Do not draw antennae, panel-lines-for-skin, robot teeth, or a pilot who is a machine. A tug, a crane, a walker, a dragon of iron, and a bartender frame are equipment. The person in the seat is not.

These are machines, and they may look mechanical when a prompt names them:

- The Breakwater tug, the Prism Projector, the dredger, the lantern crane, the hover-rig, the relay walker, the siege dragon, the jackpot suit, the incubator crane, the sales carrier, the jet, the warrant rig, the red ship, and Sprotel's bartender frame.
- Dock speakers. They have no mouth.
- Hearts and shields on the floor. They are pickups, not people.

The Voice is the cabinet's alarm. It has no body and no name. If it is in frame at all, it is a sourceless gold ripple `#ffcc59`, or a speaker with no grille. It does not recolor anyone's eyes. Magenta eyes belong to Sproto Arena, not this cabinet.

No creator, no Egregore, no maker, no face in the sky, no one standing outside the screen. Unease is a coin that has been here before, a room whose name is a lie, a reel that only points out, smoke where a copy was, a frame of light with no door.

## Who may be in the picture

**CS-01 only.** It plays before the first fight: the first time `begin()` would start Tidebreak Marina (`game.js`), after Start on the title card. High Sproto may stand on the dock in that still, in the rig below. No other still may show him, the selected pilot, Golden Sproto, a sheriff skin, the player's hands, shadow, silhouette, reflection, or an over-the-shoulder view.

**Every other still.** The operator of that fight, a non-player machine, or an object. The left foreground is empty floor. The player can be any of the fourteen skins in `playable` (`game.js`), so none of those faces may stand in for the hero outside CS-01. An operator leads two stills only when they are the before and after of the same fight. That pair is Fat Head Dave (CS-02, CS-03). Nobody else repeats.

There is no "without the player" alternate of CS-01, and no "with the player" alternate of anything else.

The Hatchery boss is a copy of High Sproto. CS-17 does not draw that face. The cab is smoke.

## Character sheets

Generate these **before** the scene batches. One chat per sheet. Then attach only the sheets for whoever is in that still. Plain backdrop `#17121a`. Same pixel style. No names, no arrows, no numbers, no floor text.

Turnaround ask: three views on one 1280×720 sheet (front three-quarter, side facing left, back three-quarter) plus the machine they sit in, canopy open enough to see the face. Mouths can match the sheet. No captions.

### High Sproto — CS-01 only

Do not attach this sheet to any later chat.

Taken from the pilot in `art/generated/bosses/09-hatchery-highsproto/p1.png`, out of the crane: blue fur, spiky yellow hair, red shirt, dark sunglasses, thick black contour. He is standing on a dock, not driving. He is not Golden Sproto (`art/portraits/rivet.png`: yellow fur, green eye mask, red scarf, black coat). He is not the red sheriff.

### Fat Head Dave — CS-02 and CS-03

`art/generated/bosses/01-marina-bront/p1.png`. Red-and-navy tug, orange keel, black stack, rope bumper, a blue round pilot with a yellow face and a red mouth in the wheelhouse window. Banner color `#ff855e`. Phase 2 is the same tug on the dry dock. The arena name Engine Vault is a lie the card will say later. The picture has no letters.

### Redkev — CS-04 only

`art/generated/bosses/13-redkev-guest09/p1.png`. Red spiky fur, yellow eyes, maroon ship, white thrusters, red shots. Banner `#ff3434`. **Placeholder. Ken will revise the background.** Do not invent a life, a gallery interior, or a second costume. The live level title is "Red Kev's Gallery" (`levels.js`) and the phase-two banner says "Crimson Rotunda" (`game.js`). Those rooms are not the brief.

### Morelight — CS-08 only

`art/generated/bosses/02-last-light-vela/p1.png`. Blue fur, red mouth, dark grey walker with gold trim and four legs, cyan and magenta barrels. Banner `#83ceff`. He is a host, not a bartender. Sprotel is a different still.

### The prism chandeliers — CS-09 only

Not a person. Three hanging lamps from `PRISM_CHANDELIERS` in `arena-effects.js`, over the phase-two bar. Blank glass. No Morelight.

### Crapto — CS-10 only

`art/generated/bosses/03-mudline-crapto/p1.png`. Brown dredger pod, green glass belly, blue pilot with a red mouth, a scoop of sludge. Banner `#f0b075`.

### Halloween 2008 — CS-11 only

`art/generated/bosses/04-ranch-zephyr/p1.png`. Orange tracked crane, blue pilot, small pumpkins, a dish on the roof. Banner `#ffbf5b`. This is the lantern harvester, not the neon hover-rig.

### Collector — CS-12 only

`art/generated/bosses/05-neon-sproto102/p1.png`. Teal hover-rig, pink edge light, blue hair, yellow face, red mouth, grey claws. Banner `#9be1ff`. An empty ring is a prop, not a key that works.

### Bongraker — CS-13 only

`art/generated/bosses/06-circuit-rune/p1.png`. Purple biped walker, green joints, blue pilot, a long cannon, a purple jaw above the cannon. Banner `#e6b6ff`. One pilot. The jaw is the machine.

### Big Swole — CS-14 only

`art/generated/bosses/07-moonkeep-bigswole/p1.png`. Iron dragon, blue pilot in a saddle, wing cannons, orange breath. Banner `#87d7ff`. The dragon is a machine. The rider is a sproto.

### Alpha 777 — CS-15 only

`art/generated/bosses/08-crown-alpha777/p1.png`. Olive-gold suit, glass dome, green pilot, red scarf, a fan of cards. Banner `#eff5ae`. The live cards show pips. The still's cards are blank. No digits.

### Sprotel Bitcoin — CS-16 only

`art/generated/bosses/14-sprotel-bitcoin/p1-idle-page2.png`. Blue fur, red nose, red Santa hat, yellow shirt, inside a cyan-and-gold bartender frame with a beer mug and bottles. Banner `#19d9ed`. He is a sproto who woke earlier. The frame is a machine he is sealed in for this fight. He is not the creator, and this is not HUB Bar.

### The incubator crane — CS-17 only

`art/generated/bosses/09-hatchery-highsproto/p1.png` for the green-and-lilac crane, the claw, and the egg. The cab is full of white smoke. No blue fur, no yellow hair, no sunglasses, no face.

### Bot Sales — CS-18 only

`art/generated/bosses/10-verse-sprotosales/p1.png`. Maroon carrier, yellow pilot, pale hair, orange thrusters, red lamps. Banner `#efa7ff`. The name stays. The picture does not make him a robot.

### Goldie — CS-19 only

`art/generated/bosses/11-rooftop-sproto1668/p1.png`. Gold jet, yellow fur, blue nose, blue engine pods. No epithet in `acts` (the chase has no `acts` row). `startChase` names him Goldie.

### Bitcoin Sheriff — CS-21 only

`art/generated/bosses/12-codebreak-sproto3106/p1.png`. Red fur, yellow eyes, blue-and-red warrant rig, gold star on the cannon, treads. The portrait `art/portraits/sproto3106.png` has a yellow mark that is a letter. The still's star is blank. No letter.

### Objects with no sheet

The coin, the empty ring, the remote, the heart, the shield, the dock speaker, the frame of light, the stone staff. Draw them as chunky pixel props in the same outline. The remote is a chunky handset with one big blank button and a cracked battery door. No tape, because tape would ask for letters.

## Style anchor

Paste this paragraph, then the scene, then the negative block. Do not shorten it.

```
Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.
```
