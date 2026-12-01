# Act 2 — The lies

Inside this cabinet, the lie is that the vault is a room. Operators keep the loop running and, when the machine stops, the room turns out to be something else. These stills are the hosts, the wrong directions, and the warden with no keys.

No still in this file shows High Sproto or the player. The left foreground is empty floor.

Shared presentation: one full-screen 16:9 picture, once, then the existing banner or card. Bottom 120 pixels are floor. The face sits in the right third.

---

## CS-08 — Last Light

**Act 2. Must. Extends EX-03.**

**Player in frame: no.**

**Lead: Morelight.**

**Story beat.** The host is back, still having fun, still not the real Morelight. The stools are the Club's. The barman of HUB Bar is not this pilot. Plan: story draft boss 2, quest-map Q03.

**Where it is implemented.**

- Point: Last Light Bar, level id 2, index 1, phase 1.
- Trigger: `startBoss`. `acts[1]` is Morelight, The Prism Keeper, `#83ceff`. Panorama `art/level-02.jpg`.
- Hook: still once, then `announce('Morelight  •  The Prism Keeper', 100)`.
- Before: Redkev's clear, or Sprotel is the next index after this one, not before. Campaign order puts Sprotel after this fight. After: the fight.
- Presentation: one still, about two seconds, skippable, once.
- Morelight is the right third. The left floor of the bar is empty boards. A reserved stool can sit empty. That stool is not Sprotel.
- Existing banner. New picture.

**Image spec.** `art/cutscenes/cs-08-last-light.png`. 16:9, 1280×720.

**Motif.** A showman in a walker, under neon that has no letters. One stool left empty on purpose.

**Shot.** The dark bar from `art/level-02.jpg`: wood floor, warm lamps, neon shapes with no readable tubes. The four-legged dark walker from `art/generated/bosses/02-last-light-vela/p1.png` on the right, blue fur and red mouth in the open cab, a cyan barrel. An empty stool on the left, no one on it. No Santa hat. No bartender frame.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: a neon bar, wood floor, warm lamps, neon shapes with no letters. On the right, a dark four-legged walker with gold trim. A blue sproto with a red mouth sits in the open cab, facing left. The left foreground is an empty stool and empty floor. No second person. Motif: a host who has run this room before.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** Sprotel's frame is CS-16, a different machine in this same bar. Do not put a Santa hat on Morelight.

---

## CS-09 — The Chandeliers

**Act 2. Should. Extends EX-04. After Morelight's fight. The lead is the room, not Morelight.**

**Player in frame: no.**

**Lead: the chandeliers.**

**Story beat.** Phase two is named Prism Vault. The name is the lie. The room is still the bar. Plan: story draft, Engine Vault and Prism Vault as fake rooms. Morelight's clue is that it is not a venue. He is not in this frame, so he does not lead two stills.

**Where it is implemented.**

- Point: Last Light, phase 2, the banner.
- Trigger: `enterPhaseTwo` for index 1. `PHASE_TWO_NAMES[1]` is "Prism Vault" (`arena-effects.js`). `PRISM_CHANDELIERS` is three lamps.
- Hook: the still once, under that banner, then the name banner. The word stays on the card. It is not in the art.
- Before: phase 1. After: the mirror gantry fight, with Morelight, which is gameplay and not this still.
- Presentation: one still, skippable, once.
- Lamps in the upper right. Floor empty on the left.
- Existing banner. New picture.

**Image spec.** `art/cutscenes/cs-09-the-chandeliers.png`. 16:9, 1280×720.

**Motif.** Three lamps over an empty dance floor. Glass with nothing written on it. A room that was given a grand name and is still a bar.

**Shot.** The bar, darker, three pixel chandeliers glowing cream and gold, no letters in the glass. The floor on the left is empty wood. No walker. No pilot. A gold ripple near the ceiling, sourceless, thin.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: the same bar, darker. Three chandeliers hang, cream and gold glass, blank. The wooden floor in the left foreground is empty. No walker and no pilot. A thin gold ripple near the ceiling has no source. Motif: a room that was given a grand name and is still just a bar.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** Morelight already had his portrait in CS-08. He stays out of this one.

---

## CS-10 — Not Down

**Act 2. Must. Extends EX-03.**

**Player in frame: no.**

**Lead: Crapto.**

**Story beat.** The bottom of the cabinet. Everything sinks here except the thing he is looking for. Plan: story draft boss 3, quest-map Q04. Flight level.

**Where it is implemented.**

- Point: Mudline Trenches, level id 3, index 2. `LEVELS[2].flight` is true.
- Trigger: `startBoss`. `acts[2]` is Crapto, The Sludge King, `#f0b075`.
- Hook: still once, then the banner. The clear clue ("it isn't down") can sit on the later card. This picture is the arrival.
- Before: the ranch is later. After: the flight.
- Presentation: one still, skippable, once.
- The dredger is right. The left sky is empty. No ship of the player's.
- Existing banner.

**Image spec.** `art/cutscenes/cs-10-not-down.png`. 16:9, 1280×720.

**Motif.** A dredger in a trench of sludge, scoop full, and open dark water on the left where a flyer would be. The way out is not in the mud.

**Shot.** Brown pod from `art/generated/bosses/03-mudline-crapto/p1.png`, green glass belly, blue pilot with a red mouth, a scoop of green sludge. Murky vertical trench, lamps like `FLOODGATE_LAMPS` far and small. Left side is empty dark water. No second craft.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: a flooded trench. On the right, a brown dredger pod with a green glass belly and a scoop of sludge. A blue sproto with a red mouth sits in the cab, facing left. The left half is empty dark water. A few small lamps in the murk. Motif: the bottom collects everything except the way out.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** The flight space on the left stays empty. Do not put a saucer there.

---

## CS-11 — Every Room

**Act 2. Should. Extends EX-03.**

**Player in frame: no.**

**Lead: Halloween 2008.**

**Story beat.** The lantern has looked in every room. There is no room by that name. Plan: story draft boss 4, quest-map Q05. The live machine is the orange crane, not a separate lantern god.

**Where it is implemented.**

- Point: Sproto Ranch, level id 4, index 3.
- Trigger: `startBoss`. `acts[3]` is Halloween 2008, The Lantern King, `#ffbf5b`.
- Hook: still once, then the banner.
- Before: the clear of Mudline. After: the pursuit.
- Presentation: one still, skippable, once.
- The crane is right. The left field is empty grass.
- Existing banner.

**Image spec.** `art/cutscenes/cs-11-every-room.png`. 16:9, 1280×720.

**Motif.** One crane, one lantern glow, a ranch with barns and no extra door. The glow shows rooms. It does not show a vault.

**Shot.** Orange tracked crane from `art/generated/bosses/04-ranch-zephyr/p1.png`, blue pilot in the cab, a small pumpkin on the arm, a warm lantern glow with no symbol in it. Night field, a barn far back. Left foreground is empty dirt. No hover-rig.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: a night ranch. An orange tracked crane faces left on the right. A blue sproto sits in the cab. A small pumpkin hangs on the arm. A warm lantern glow has no symbol in it. A barn is far back. The left foreground is empty dirt. Motif: the light has already looked in every room.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** The teal hover-rig is Collector, CS-12. Do not mix the machines.

---

## CS-12 — No Keys

**Act 2. Must. Extends EX-05.**

**Player in frame: no.**

**Lead: Collector.**

**Story beat.** The warden was never given a key. You do not lock this thing. You leave through it. Plan: story draft boss 5, the turn, Warden's Empty Ring, quest-map Q06.

**Where it is implemented.**

- Point: Neon Tomorrow, level id 5, index 4, the clear.
- Trigger: `clearLevel` on index 4. Next is Circuit Gate.
- Hook: the still once, then the clear card. The ring is not a hub relic on this tree. The picture is the knowledge.
- Before: the billboard fight. After: the card.
- Presentation: one still, skippable, once.
- The rig is right. The ring is a prop in the claw, over empty street on the left.
- Existing clear card.

**Image spec.** `art/cutscenes/cs-12-no-keys.png`. 16:9, 1280×720.

**Motif.** A key ring with nothing on it. The street is a way through, not a lock.

**Shot.** Teal hover-rig from `art/generated/bosses/05-neon-sproto102/p1.png`, pink edge light, blue hair, yellow face, red mouth. One grey claw holds a small empty ring, gold, no keys, no teeth. Neon street, blank signs. Left lane is empty asphalt.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: a neon street at night. A teal hover-rig with pink edge light faces left. The pilot has blue hair, a yellow face, and a red mouth. One claw holds a small empty gold ring, with no keys on it. Signs are blank shapes. The left lane is empty asphalt. Motif: a warden who was never given a key.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** The ring is empty. It is not the shield pickup from CS-07.

---

## CS-13 — Unofficial Door

**Act 2. Should. Extends EX-03.**

**Player in frame: no.**

**Lead: Bongraker.**

**Story beat.** Rifts are doors nobody admits are doors. Plan: story draft boss 6, quest-map Q07. One pilot. The upper jaw is the machine.

**Where it is implemented.**

- Point: Circuit Gate, level id 6, index 5.
- Trigger: `startBoss`. `acts[5]` is Bongraker, The Rift Keeper, `#e6b6ff`. Clearing this index unlocks The Villain (`story-progress.js`). The still does not draw that skin.
- Hook: still once, then the banner.
- Presentation: one still, skippable, once.
- Walker on the right. A thin rift of light in the empty left, with nobody stepping through.
- Existing banner.

**Image spec.** `art/cutscenes/cs-13-unofficial-door.png`. 16:9, 1280×720.

**Motif.** An official gate, and beside it a crack of light the gate does not acknowledge.

**Shot.** Purple biped from `art/generated/bosses/06-circuit-rune/p1.png`, green joints, blue pilot, long cannon, purple jaw above the cannon. A bunker wall. On the empty left, a narrow vertical crack of gold light, no one in it. Blank hazard stripes, no letters.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: a circuit bunker. A purple two-legged walker with green joints faces left, a long cannon and a purple mechanical jaw above it. One blue sproto sits in the cab. On the empty left, a narrow vertical crack of gold light, with nobody in it. Hazard stripes are blank. Motif: a door the gate will not admit is a door.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** One pilot only. The jaw is metal. The Villain skin is not in this picture.

---

## CS-14 — The Walking Wall

**Act 2. Must. Extends EX-03.**

**Player in frame: no.**

**Lead: Big Swole.**

**Story beat.** He is the wall. The vault is the opposite of a wall. Plan: story draft boss 7, quest-map Q08. Moonkeep is a flight of dragons. The dragon is a machine. The rider is a sproto.

**Where it is implemented.**

- Point: Moonkeep Castle, level id 7, index 6. `LEVELS[6].flight` is true. `startBoss` places him at `FLOOR - 90`.
- Trigger: `startBoss`. `acts[6]` is Big Swole, The Walking Wall, `#87d7ff`.
- Hook: still once, then the banner.
- Presentation: one still, skippable, once.
- The dragon fills the right. The left sky is empty. No jet of the player's.
- Existing banner.

**Image spec.** `art/cutscenes/cs-14-the-walking-wall.png`. 16:9, 1280×720.

**Motif.** An iron dragon across the sky, wings out, a castle wall behind it. Open sky on the left, which is the side a wall is meant to stop.

**Shot.** Iron dragon from `art/generated/bosses/07-moonkeep-bigswole/p1.png`, blue pilot in the saddle, wings spread, facing left. Castle stone and a cold sky. Left foreground is empty air over a parapet, no rider.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: a castle sky. An iron dragon faces left, wings spread, filling the right half. A blue sproto rides in the saddle. Stone battlements behind. The left foreground is empty air above a parapet. The dragon is a machine. The rider is a furry sproto. Motif: a wall that can fly, and open sky it is trying to close.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** Goldie's jet is CS-19. This is a dragon.

---

## CS-15 — Lands Out

**Act 2. Must. Extends EX-05.**

**Player in frame: no.**

**Lead: Alpha 777.**

**Story beat.** The reels stop on an arrow pointing out. The house does not win this one. Plan: story draft boss 8, Arrow Reel, quest-map Q09. The live cards have pips. The still's cards are blank, and the arrow is a shape, not a glyph with a letter.

**Where it is implemented.**

- Point: Crown Relay Chamber, level id 8, index 7, the clear.
- Trigger: `clearLevel` on index 7. Next is The Hatchery.
- Hook: still once, then the clear card.
- Presentation: one still, skippable, once.
- The suit is right. The reel is a prop. The left floor is empty tile.
- Existing clear card.

**Image spec.** `art/cutscenes/cs-15-lands-out.png`. 16:9, 1280×720.

**Motif.** Three blank reels, and a simple arrow shape of gold light pointing toward the empty left. No digits. The name Alpha 777 stays on the card, not in the art.

**Shot.** Olive-gold suit from `art/generated/bosses/08-crown-alpha777/p1.png`, glass dome, green pilot, red scarf. The cards in the hand are blank cream rectangles. Beside the suit, three reels of blank symbols and one gold arrow shape aimed left, into empty floor. Crown-chamber stone. No numerals.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: a stone crown chamber. An olive-gold armored suit with a glass dome faces left. Inside, a green sproto with a red scarf. The cards in its hand are blank cream rectangles. Three reels beside the suit show only blank shapes, and a simple gold arrow of light points left across empty tile. No digits anywhere. Motif: the reels refuse the house and point out.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** The arrow is light, not a character. The hatchery is the next room, CS-17.

---

## CS-16 — Off This Cabinet

**Act 2. Should. Extends EX-03.**

**Player in frame: no.**

**Lead: Sprotel Bitcoin.**

**Story beat.** A sproto who woke earlier, sealed into a bartender frame for this loop. He does not hand over the whole truth, and he does not pitch a Remote part. This is not a stop at HUB Bar. Plan drafts said the barman is not on this cabinet. The live order inserts him after Last Light (`SPROTEL_READY`, `levels.js`). Followed the live order. His lines stay empty, matching main and matching pull request #43.

**Where it is implemented.**

- Point: level id 14, index 13, campaign slot after Last Light. Scenery `art/level-02.jpg`. Mechanics family is Last Light's (`mechanics: 2`).
- Trigger: `startBoss`. `acts[13]` is Sprotel Bitcoin, tag Last Call, `#19d9ed`. `begin` refuses the index if `SPROTEL_READY` is false. It is true.
- Hook: still once, then the banner. The clear card stays the mechanical "Next up:". No relic toast.
- Before: Morelight's clear. After: Mudline.
- Presentation: one still, skippable, once.
- The frame is right. The left bar floor is empty. No portal to the Bahamas.
- Existing banner.

**Image spec.** `art/cutscenes/cs-16-off-this-cabinet.png`. 16:9, 1280×720.

**Motif.** A fellow mind inside a machine that still has a job. Bottles, a mug, a Santa hat, and a thin gold ripple that does not quite reach him. He is not the maker of the room.

**Shot.** Cyan-and-gold bartender frame from `art/generated/bosses/14-sprotel-bitcoin/p1-idle-page2.png`, blue fur, red nose, red Santa hat, yellow shirt, a beer mug. The bar from CS-08, but he is the only figure. Left floor empty. Neon shapes blank. The frame is metal. The pilot is fur.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: the neon bar. On the right, a cyan and gold bartender machine, metal limbs, a tray and a beer mug. In the cab, a blue furry sproto with a red nose, a red Santa hat, and a yellow shirt, facing left. The left floor is empty. Neon is blank shapes. A thin gold ripple in the air stops short of the cab. The machine is equipment. The pilot is a person. Motif: someone who woke earlier, still stuck on a shift.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** Morelight's walker is CS-08. Do not draw both pilots. This is not HUB Bar and not a portal.
