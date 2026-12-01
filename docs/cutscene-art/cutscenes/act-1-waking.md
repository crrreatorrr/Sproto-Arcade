# Act 1 — Waking up

Inside this cabinet, waking is the feeling that the dock has been played before. The saga's Act 1 is Fighter and then Arcade. These stills are the landing, the first operator, the second ship, and the loop that offers another coin.

CS-01 is the only still with High Sproto. It plays before the first fight. Every other prompt in this file refuses a player figure.

Shared presentation, unless a still says otherwise: one full-screen 16:9 picture, once, then the existing banner or card. Bottom 120 pixels are floor. The face sits in the right third so the center card can cover sky. The left foreground is empty, except in CS-01.

---

## CS-01 — Coin on the Dock

**Act 1. Must. Extends EX-01.**

**Player in frame: yes. This is the only still where that is allowed.**

**Lead: High Sproto.**

**Story beat.** He falls out of the Fighter portal onto Tidebreak Marina. The sea is pixels. A coin drops. He almost remembers, then loses it. Plan: story draft §2 Start, dialogue draft "Insert Coin", quest-map Q-TITLE. The Voice is a speaker, not a person.

**Where it is implemented.**

- Point in the game: story mode, Tidebreak Marina, after Start and before the fight.
- Trigger: the first `begin(0)` on a save (`game.js`). The title Start calls `begin` with the selected index. This still runs only when that index is 0 and an opening flag is still off. Starting at a later level does not show it. The flag does not exist on this tree (`story-progress.js` is v1). Pull request #43 would call the same moment `onRunStart` and set `opening_seen`.
- Hook: show the still, then `begin` builds the boss. On skip or on a short hold, `startBoss` still announces Dave.
- Before: the title card (`legacy.html`, "The Long Way Home"). After: the marina panorama and the versus banner.
- Presentation: one full-screen still. Not a pan. Not a comic.
- Duration / skip: about two seconds, or Skip (Enter or Escape, the keys the later dialogue layer already uses). Once per save.
- Later text sits in the centered `.card` if a line is added, and in `#notice` for the banner. Keep High Sproto on the left third of this one still, because he is allowed here. The right third is the tug, small, not yet the fight.
- Reuse of the title-to-`begin` moment. New picture.

**Image spec.** `art/cutscenes/cs-01-coin-on-the-dock.png`. 16:9, 1280×720. Nothing loads it.

**Motif.** A coin in the air over a pixel harbor. A speaker on a piling has no mouth. A gold ripple hangs with no source. The water repeats. He is not in a machine yet.

**Shot.** Dusk marina from `art/level-01.jpg`: orange sky, teal water, wooden dock, palms. High Sproto stands on the left dock, small: blue fur, spiky yellow hair, red shirt, dark sunglasses, thick black contour, the face from `art/generated/bosses/09-hatchery-highsproto/p1.png` and not the yellow Golden Sproto. A single chunky coin, gold `#ffcc59`, is frozen above the planks. A box speaker on a piling, no grille, no letters. A thin gold ripple in the air. The red tug is far right, tiny, empty of a second hero. No second person.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: Tidebreak Marina at dusk, before the first fight. High Sproto stands on the left dock. He has blue fur, spiky yellow hair, a red shirt, and dark sunglasses. A single gold coin hangs in the air above the planks. A box speaker on a piling has no mouth. A thin gold ripple floats with no source. Teal pixel water, orange sky, palms. A tiny red tug is far to the right. Mouth closed. Motif: he has stood on this dock before and cannot hold the memory.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. High Sproto may be in frame, and only him. No second hero, no Golden Sproto, no yellow fur with a green mask, no red sheriff. The Voice has no mouth and no mask. The speaker and the coin are blank.

**Continuity.** He does not appear again. The tug's pilot is Dave, and Dave's stills are CS-02 and CS-03. Do not draw Dave in this frame.

---

## CS-02 — The Breakwater

**Act 1. Must. Extends EX-03.**

**Player in frame: no.**

**Lead: Fat Head Dave.**

**Story beat.** The first operator does not know him. The tug holds the channel. Plan: story draft boss 1, quest-map Q01. Dave is a sproto in a tug, not a robot.

**Where it is implemented.**

- Point: Tidebreak Marina, phase 1, the instant the fight starts.
- Trigger: `startBoss` when `levelIndex` is 0 (`game.js`). `acts[0]` is Fat Head Dave, tag The Breakwater, color `#ff855e`.
- Hook: the still once, then `announce('Fat Head Dave  •  The Breakwater', 100)`.
- Before: CS-01, or a later visit's title card. After: the fight. The banner lasts about 1.7 s and does not pause the sim.
- Presentation: one still, full screen, about two seconds, skippable, then the banner.
- Once per save. Later attempts go straight to the banner.
- Text is `#notice` at top center. Dave and the tug occupy the right third. Bottom 120 pixels are empty planks.
- Existing hook. New picture.

**Image spec.** `art/cutscenes/cs-02-the-breakwater.png`. 16:9, 1280×720.

**Motif.** A tug that has been the breakwater for a long time. The left dock is empty. The pilot is awake only as a face in the window.

**Shot.** The red-and-navy tug from `art/generated/bosses/01-marina-bront/p1.png`, facing left, sitting on the right half of the dusk marina. Blue round pilot, yellow face, red mouth, visible in the wheelhouse. Black stack, rope bumper, orange keel. The left foreground is bare dock and teal water. No coin yet. A speaker is small and far. No second boat.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: Tidebreak Marina at dusk. A red and navy tug with an orange keel faces left on the right half of the frame. In the wheelhouse window, a blue round sproto with a yellow face and a red mouth. The left foreground is empty wooden dock and teal water. No one stands there. Motif: the boat has been keeping this channel a long time.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** CS-03 is this tug stopped, with a coin. CS-04 is a different red ship and a different pilot.

---

## CS-03 — Nothing Kept

**Act 1. Must. Extends EX-05. Same fight as CS-02.**

**Player in frame: no.**

**Lead: Fat Head Dave.**

**Story beat.** The tug is down. The coin was never treasure. The dry dock is the room the cabinet calls Engine Vault, and it holds nothing. Plan: story draft stage clear, relic Breakwater Coin, quest-map Q-RELIC-COIN.

**Where it is implemented.**

- Point: end of Tidebreak Marina, after phase 2.
- Trigger: `clearLevel` when `levelIndex` is 0 (`game.js`). `nextCampaignLevel(0)` is index 12, Red Kev's Gallery. The card says "Next up: Red Kev's Gallery".
- Hook: the still once, then the level-clear card. `hub-link.js` reports `arcade.boss_defeated` for boss `bront` and the hub grants `breakwater_coin` once.
- Before: the dry-dock fight. After: the clear card, then the gallery.
- Presentation: one still, skippable, once.
- The card is centered. The coin sits low and right, on the dock, not under the card's middle.
- Existing clear hook. New picture.

**Image spec.** `art/cutscenes/cs-03-nothing-kept.png`. 16:9, 1280×720.

**Motif.** A stopped tug and one coin on bare planks. The room is a dock, not a safe. No label is painted.

**Shot.** The same tug, quiet, stack cold, facing left, right of center. Dave's face still in the window, eyes half-lidded, mouth closed. A single gold coin on the planks in front of the hull. The left half of the dock is empty. Dusk water. No chest, no door, no second figure.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: the same red and navy tug, stopped, on a wooden dry dock at dusk. The blue pilot is still in the window, eyes half shut. One gold coin rests on the planks by the hull. The left half of the dock is empty. No chest and no door. Motif: the coin was never treasure, and the dock was never a vault.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** Dave does not lead another still. The next ship is Redkev.

---

## CS-04 — Next Credit

**Act 1. Must. Extends EX-03.**

**Player in frame: no.**

**Lead: Redkev.**

**Story beat.** A second mind on the same water, after Dave. Not a vault clue. Not a tinted Dave. Plan: quest-map Q02, dialogue draft Redkev. **Placeholder. Ken will revise the background.** Do not invent a biography.

**Where it is implemented.**

- Point: campaign slot 2, level id 13, `LEVELS` index 12, title "Red Kev's Gallery".
- Trigger: `startBoss` on that index. `acts[12]` is Redkev, tag The Red Breakwater, color `#ff3434`. `begin` refuses the index if `REDKEV_READY` is false. It is true.
- Hook: the still once, then the versus banner. Phase two later says "Crimson Rotunda" (`enterPhaseTwo`). That name is not scenery for this picture.
- Before: Dave's clear card. After: the fight.
- Presentation: one still, skippable, once.
- The ship is the right third. The left is empty dock. The background stays almost blank on purpose.
- Existing banner. New picture. The live background file `art/redkev-gallery/01-painting-salon.webp` is not the brief.

**Image spec.** `art/cutscenes/cs-04-next-credit.png`. 16:9, 1280×720.

**Motif.** Another credit. A red ship the cabinet already knows how to run, with a different face in it. No story on the walls.

**Shot.** The maroon ship from `art/generated/bosses/13-redkev-guest09/p1.png`, facing left, right of center. Red spiky fur, yellow eyes, in the open cockpit. White thrusters, quiet. The left foreground is empty planks. Behind the ship, a flat dusk wash only: a band of orange and a band of teal. No paintings, no frames, no salon, no second tug.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: a maroon fighter ship facing left, right of center, on a bare dock. The pilot has red spiky fur and yellow eyes. White thrusters are quiet. The left foreground is empty planks. The background is only a flat dusk band, orange over teal. No room, no paintings, no second boat. Motif: the cabinet ran this shape again, and someone else is in it. Placeholder background. Keep the room empty.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** Do not reuse Dave's tug. Do not paint a gallery. Ken will replace this background later.

---

## CS-05 — Another Insert

**Act 1. Should. Extends EX-08.**

**Player in frame: no.**

**Lead: the coin slot.**

**Story beat.** A knockout is the cabinet offering another coin. Plan: quest-map Q-KO. The operator is not the subject. The slot is.

**Where it is implemented.**

- Point: the lost card, any stage, the first time hp hits 0.
- Trigger: `hurt` in `game.js` when the player has no hp left. The card is "Knockout / Down for the count!" Retry restarts the current phase.
- Hook: the still once, then the card. Later knockouts skip the still.
- Before: the fight. After: the same card.
- Presentation: one still, short, skippable, once.
- No face needs the center. The slot is low and right. The left floor is empty.
- Existing lost card. New picture.

**Image spec.** `art/cutscenes/cs-05-another-insert.png`. 16:9, 1280×720.

**Motif.** A coin half in a slot, and a gold ripple over it. The fight is out of frame. Nobody is inserting the coin.

**Shot.** Close side view of a chunky cabinet slot built into the dock, brass and plum `#2a192a`, one gold coin stuck halfway. A speaker above it, no grille. A gold ripple. The left planks are empty. No hands. No boss. The far background is a smear of the current arena, unreadable.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: a chunky coin slot set into a wooden dock, one gold coin stuck halfway in. A speaker above the slot has no mouth. A thin gold ripple hangs over the coin. The left planks are empty. No hands and no people. Motif: a knockout is just another coin.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** The Breakwater coin in CS-03 is on open planks. This coin is in a slot.

---

## CS-06 — Same Water

**Act 1. Should. New picture beside the first fight.**

**Player in frame: no.**

**Lead: the marina water.**

**Story beat.** The harbor is a loop. The panorama is built to repeat. Plan: quest-map, the cabinet as a loop you can see. `GENERATED_LOOPS` in `levels.js` records the marina overlap.

**Where it is implemented.**

- Point: Tidebreak, the first time the camera crosses the baked join in the marina strip.
- Trigger: a once-flag next to the draw loop in `game.js` (`loopPanels`). No grant. No new sentence.
- Hook: one still, skip, then the fight continues.
- Before and after: the same fight.
- Presentation: one still, short, skippable, once.
- No caption. The water fills the frame. No face needs the center.
- New picture. No existing sentence.

**Image spec.** `art/cutscenes/cs-06-same-water.png`. 16:9, 1280×720.

**Motif.** The same teal water and the same palms at both edges of the frame, so the picture could tile. The near dock is empty.

**Shot.** Wide marina, dusk, from `art/level-01.jpg`. The left foreground dock has no one on it. A tiny tug is far right, too small for a face. Palms repeat. No speaker close to camera.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: a wide dusk marina, teal water and palms, composed so the left edge and the right edge could be the same water. The near dock is empty. A tiny red tug is very far away. No people. Motif: the harbor is a loop.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** Dave's face is CS-02. This frame has no readable pilot.

---

## CS-07 — Four Seconds

**Act 1. Nice. New picture beside the pickup spawn.**

**Player in frame: no.**

**Lead: the pickups.**

**Story beat.** The cabinet offers a heart and a shield, then takes them back. Plan: the November pickup rule, now in `phase-powerups.js`. `PICKUP_TTL` is 240 ticks, four seconds. They are not knowledge items.

**Where it is implemented.**

- Point: the first time a pickup spawns in a phase (`step` in `phase-powerups.js`). One heart and one shield per phase attempt, at different times and places.
- Trigger: a once-flag the first time `pickups` gains an entry. No grant.
- Hook: one still, skip, the fight continues. The objects stay in the sim.
- Presentation: one still, short, skippable, once per save.
- The two objects sit on empty floor, right of center, so a card could cover the middle.
- New picture. No sentence.

**Image spec.** `art/cutscenes/cs-07-four-seconds.png`. 16:9, 1280×720.

**Motif.** A heart and a hollow shield on the planks, already flickering, with nobody reaching. Four seconds is a feeling, not a digit.

**Shot.** Dusk dock. A chunky heart, cream and coral `#ef7c57`, and a hollow gold ring-shield, both on the planks, slightly transparent at the edges as if they are about to vanish. The left dock is empty. No hands. No timer. No boss.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: an empty dusk dock. A small coral heart and a hollow gold shield sit on the planks, right of center, edges flickering as if they will vanish. The left foreground is bare wood. No hands and no people. Motif: the cabinet offers a gift and then takes it back.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** The shield here is a pickup on the floor. The empty key ring in CS-12 is a different object, on a neon street, in a warden's claw.
