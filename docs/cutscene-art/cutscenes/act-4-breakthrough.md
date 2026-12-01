# Act 4 — Breakthrough

Inside this cabinet, the breakthrough is small. There is no door and no safe. A frame of light takes the neon, a button changes the channel, and the Voice cannot follow. The creator is not in these frames. Duel's lead is not in them either. The stone arena is empty.

No still in this file shows the player. The left foreground is empty floor, or the remote as an object with nobody holding it.

Shared presentation: one full-screen 16:9 picture. CS-21 through CS-24 are one ending, in order, each skippable, each once. Then the win card.

---

## CS-22 — Frame of Light

**Act 4. Must. Extends EX-06.**

**Player in frame: no.**

**Lead: the frame of light.**

**Story beat.** The summit has no door. The vault was a way out. The remote is on the floor, button starting to glow, with no hand on it. Plan: story draft ending "Exit Isn't a Place", quest-map Q-END. `codebreak.js` has no vault object and no portal.

**Where it is implemented.**

- Point: the same `clearLevel` on index 11, second beat, after CS-21.
- Trigger: the win branch in `clearLevel` (`game.js`). There is no second function. A later change would show this still before `setOverlay('won', ...)`.
- Hook: the still, then CS-23. The card's current title is "That's all, Sproto!". The proposed title is in the audit.
- Before: the sheriff and the remote in his reach. After: the tear.
- Presentation: one still, full screen, skippable, once. Not a pan.
- The frame is right of center, where the screen should end. The remote is low, on empty floor, left of the frame and still right of the empty left third. No person.
- Existing win hook. New picture.

**Image spec.** `art/cutscenes/cs-22-frame-of-light.png`. 16:9, 1280×720.

**Motif.** A rectangle of gold-white light standing on the summit like the edge of a screen, neon from the whole arcade pouring into it. The remote lies in front of it. A speaker at the edge still has a ripple, and the ripple does not enter the light.

**Shot.** Dim summit, the shaft fallen away. A standing frame of light, no door, no safe, no hinges. Streaks of bar neon, ranch orange, and marina teal pour into the frame as color, not as signs. The chunky remote from CS-21 lies on the floor, button glowing `#ffcc59`, nobody touching it. A small speaker at the frame's edge, no grille. Left foreground is bare floor.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: a dim summit. A tall rectangle of gold-white light stands where a wall should end, with no door and no hinges. Streaks of teal, orange, and neon color pour into it, with no signs. A chunky handset lies on the floor in front of the frame, one round button glowing gold, and nobody is touching it. A small speaker at the edge has no mouth. A thin gold ripple stops before the light. The left floor is empty. No people. Motif: the exit was never a room.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** The sheriff stayed in CS-21. The remote is the same handset, now abandoned.

---

## CS-23 — Channel Changed

**Act 4. Must. Extends EX-06.**

**Player in frame: no.**

**Lead: the static.**

**Story beat.** The button is pressed by no visible hand. The cabinet tears into static, then a stone arena. Plan: story draft ending, "a stone arena and a bald wizard with a staff", then CHANNEL CHANGED, into Sproto Duel, with no HUB Bar stop. The wizard is Duel's lead and is not drawn. Followed the player rule. A staff lies on the stone. The words CHANNEL CHANGED stay on the card.

**Where it is implemented.**

- Point: the win card after Codebreak.
- Trigger: `setOverlay('won', 'Campaign clear', 'That’s all, Sproto!', ...)` in `clearLevel`. Local co-op uses "That's all, Sprotos!" in `clearCoopLevel`. Both are proposed as "CHANNEL CHANGED." in the audit. Online co-op returns to the menu and does not play this still.
- Hook: the still once, then the card. Play again does not remove the remote in the plan. The picture does not show a menu.
- Before: CS-22. After: the card, and CS-24 can sit as the last beat before the card if both are used. Order is CS-22, CS-23, CS-24, then the card.
- Presentation: one still. It may be read as two beats in one frame: static on the left half, stone on the right half. Not a comic with panels and gutters. Not a caption.
- Once. A later visit to the title can say the channel is still open, in type, not in a new picture.
- The card is centered, so the tear runs off-center. No face.
- Existing win hook. New picture.

**Image spec.** `art/cutscenes/cs-23-channel-changed.png`. 16:9, 1280×720.

**Motif.** Static eating the neon, and on the far side a round of stone with a wooden staff lying on it. Nobody holds the staff. No wizard, no bald head, no robe.

**Shot.** The frame of light from CS-22 torn into chunky static, cream and plum pixels, no letters in the noise. Through the tear, a moonlit stone arena floor, empty. A simple wooden staff lies on the stone, unheld. The near floor on the left, this side of the tear, is empty summit. The remote is a small glow at the tear's edge, still nobody's hand.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: a tear of chunky static, cream and plum pixels with no letters, opening onto a moonlit stone arena. The stone floor is empty. A plain wooden staff lies on the stone, and nobody is holding it. On the near side of the tear, the summit floor is empty, and a small handset glows at the edge with no hand on it. No people, no bald figure, no robe, no wizard. Motif: the cabinet changed channel, and the next room has not been entered by anyone we can see.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask. No wizard, no bald head, no staff in a hand.

**Continuity.** Duel's opening is where that arena's lead stands. This still stops at the stone and the staff.

---

## CS-24 — It Stops

**Act 4. Should. Extends EX-06.**

**Player in frame: no.**

**Lead: the speaker.**

**Story beat.** The Voice wants another coin and cannot cross. Plan: the Voice cannot get a clean grip past the channel change, and it never gets a name here. The speaker is the lead. The static is the wall it cannot pass.

**Where it is implemented.**

- Point: the same ending, last beat before the card.
- Trigger: same `clearLevel` win branch. A Voice line would be type on the card ("INSERT COIN." "STAY IN THE GAME."). It is not in `game.js` today. The proposal is in the audit. The picture does not need the line.
- Hook: still once, then the card.
- Presentation: one still, skippable, once.
- The speaker is right of center, at the edge of the static. The ripple piles up against the tear and does not go through. Left floor empty.
- Existing win hook. New picture.

**Image spec.** `art/cutscenes/cs-24-it-stops.png`. 16:9, 1280×720.

**Motif.** A dock speaker with no mouth, a gold ripple pressed flat against a wall of static, and silence on the stone side.

**Shot.** Close enough to read the speaker: a box, plum and cream, no grille pattern that looks like a face, no letters. The gold ripple `#ffcc59` stacks against chunky static and stops. Beyond the static, a thin slice of empty stone. The left foreground is bare summit. No person. No hand on the remote. The remote is out of frame, already used.

### Prompt

Chunky pixel-art story still for Sproto Arcade, matching the live 1280×720 cabinet. Orthographic side view, 16:9 at 1280×720, hard pixels, thick black outlines, flat cel color, no anti-alias blur, no 3D, no photograph, no painterly wash, no CRT scanlines. Sprotos are furry cartoon minds with huge eyes, seated in themed machines and facing left. The machine is equipment. The pilot is a consciousness, not a robot, not an android, not a metal person. Colors to hold: page #17121a, screen plum #2a192a, cream #fff0c9, gold #ffcc59, coral #ef7c57, tug red and navy. The Voice, if present, is a sourceless gold ripple #ffcc59 or a speaker with no mouth and no grille. Neon, reels, badges, tickets, and signs are blank shapes. The floor sits low in the frame.

Scene: a box speaker, plum and cream, with no mouth and no grille, standing at the edge of a wall of chunky static. A gold ripple stacks against the static and does not pass through. Beyond the static, a thin slice of empty stone floor. The left foreground is bare summit. No people. Motif: the alarm reaches the tear and stops.

NEGATIVE: no text, no letters, no numbers, no captions, no subtitles, no speech bubbles, no logos, no watermark, no signature, no UI, no HUD, no health bar, no coin counter. Do not depict sprotos as robots, androids, cyborgs, or metal people. No creator, no maker, no author, no face in the sky, no figure watching from outside the world. No player character, no hero, no protagonist figure in frame. No hands of the player, no shadow, no silhouette, no reflection, and no over-the-shoulder view. The left foreground is empty floor or an object. The Voice has no mouth and no mask.

**Continuity.** This is the last still. Nothing after it draws a creator, a bar in Nassau, or the wizard.
