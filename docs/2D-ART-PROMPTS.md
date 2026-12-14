# ChatGPT prompts for the missing 2D art

Date: 2026-12-14. Written for the gaps listed in `docs/MISSING-MODELS.md` (rows numbered as there;
item 1 is split into 1a to 1c and item 3 into 3a and 3b). Repo facts were read on `origin/main` at
`4f2121c`. ChatGPT's image generation makes every picture from the prompts below. Nothing here is
generated yet, and nothing here is approved production art.

**Policy note.** `AGENTS.md` names Higgsfield website Unlimited for new art, and allowed the built-in
image generator only for Sprotel Bitcoin (identity 14). Using ChatGPT for the other rows is the
owner's decision. Record the generator in each asset's provenance JSON. As `AGENTS.md` asks, review
pilot identity and frame quality before enabling anything, and never report a planned clip as
delivered.

## Summary

| Row | Asset | Images to request | Destination |
| --- | --- | --- | --- |
| 1a | Prism Rail pickup token and weapon effect | 6 (1 pickup page, 5 clip pages) | `art/rework/weapons/prism-rail/` |
| 1b | Ricochet Mine pickup token and weapon effect | 6 (1 pickup page, 5 clip pages) | `art/rework/weapons/ricochet-mine/` |
| 1c | Echo Decoy pickup token and decoy effect | 5 (1 reference sheet, 1 pickup page, 3 clip pages) | `art/rework/weapons/echo-decoy/` |
| 2 | Machine Trials flying player craft | 3 (master, rear layer, front layer) | `art/gameplay/trials-craft/` (proposed) |
| 3a | Verse carrier debris | 1 (2x2 page, four chunks) | `art/gameplay/verse-debris/` (proposed) |
| 3b | Hatchery pods | 1 (2x2 page, four states) | `art/gameplay/hatchery-pods/` (proposed) |
| 4 | Sprotel Bitcoin phase 2 walk | 5 (1 reference sheet, 4 pages) | `art/reference/20261117-sprotel-bitcoin/final2x2/p2/walk/`, imported to `art/generated/bosses/14-sprotel-bitcoin/p2/walk/` |
| 5 | Sprotel Bitcoin phase-transition clip | 26 (1 reference sheet, 25 pages) | `art/generated/bosses/14-sprotel-bitcoin/phase-transition.png` |
| 6 | Bitcoin Sheriff phase 2 defeat | 5 (1 reference sheet, 4 pages) | `art/generated/bosses/12-codebreak-sproto3106/p2-defeat.png` (proposed) |
| 7 | Jessica (`sproto1815`) idle breathe pose | 2 (1 reference sheet, 1 pose) | `fighters/poses/sproto1815/01.png` |
| | **Total** | **60 images, 60 prompts** | |

Every row also needs a small code change before the art shows in the game. Each section names it.
None of those changes are made here.

## 1. How to use these prompts with ChatGPT

### 1.1 What to attach

Attach the files from the repo itself. Use the PNG in the path given. If a transparent PNG shows up
in ChatGPT on a black or checkered background, flatten it onto magenta first (see 1.6) and attach
that copy. Say "Reference 1", "Reference 2" in the prompt in the same order you attached them.

**Style anchor, attached to every request** (it fixes pixel density, outline weight and shading):

- `art/generated/bosses/12-codebreak-sproto3106/p2.png`: Bitcoin Sheriff phase 2, the reference
  for chunky outlined arcade pixel art.

**Subject references, attached as each section says.** The ones used most:

| File | What it shows |
| --- | --- |
| `art/generated/pickups/items.png` | Heart and shield coin pickups, four spin frames per row, 512 px cells |
| `art/generated/bosses/14-sprotel-bitcoin/p1.png` | Sprotel Bitcoin phase 1 idle, first 2x2 page |
| `art/generated/bosses/14-sprotel-bitcoin/p1-walk-page1.png` | Sprotel phase 1 walk, frames 0 to 3 |
| `art/generated/bosses/14-sprotel-bitcoin/p2/idle/page-0.png` | Sprotel phase 2 (four-armed) idle, frames 0 to 3 |
| `art/attacks/player/higgsfield/saucer/idle.png` | Story-mode saucer with a pilot in the dome (188x102) |
| `art/generated/bosses/10-verse-sprotosales/p1.png` | Verse Gate Sales Carrier (source of the debris colours) |
| `art/generated/bosses/09-hatchery-highsproto/p1.png` | Hatchery incubator crane with amber eggs |
| `fighters/poses/sproto1815/00.png` | Jessica's guard pose, 256x256 |

### 1.2 Style lock: paste this first

Start each new chat with one message: this paragraph, a blank line, then the section's prompt. For
the follow-up pages of the same asset, stay in the same chat. Paste the style lock again if the
style starts to drift. The wording follows the repo's own generation prompts
(`art/reference/20261117-sprotel-bitcoin/final2x2/p2/*/page-*-prompt.txt` and `prompt-set.json`).

```text
STYLE LOCK - Sproto Arcade. Premium detailed arcade pixel art in a 16/32-bit style: crisp deliberate pixel clusters, rich chrome highlights, strong dark near-black (#0F0B12) outlines around every shape and every separate part, saturated colours with a clear 3-4 step light-to-shadow ramp per material, light from the upper left. Match the pixel density, outline weight and shading of the attached reference images exactly. No blur, no soft airbrushing, no painterly gradients, no glow haze, no anti-aliased soft edges, no 3D-render look, no photo texture. All empty background, including every hole between limbs and parts, is perfectly flat opaque HOT MAGENTA #FF00FF. Never use #FF00FF or any near-magenta pink inside the subject. No text, letters, numbers, labels, logos, watermark, signature, UI, grid lines, cell borders or frames, no ground, floor line, cast shadow, scenery or backdrop. No extra characters. All characters and machines are original designs; no real people, brands or logos.
```

### 1.3 Output rules

- **Canvas.** Ask for a **square 1024x1024** image every time. ChatGPT cannot make the 2048 or
  4000 px atlases directly; you assemble those from its pages (1.5).
- **Two layouts are used.**
  - **2x2 page:** exactly two columns and two rows, four equal 512x512 cells, no drawn dividers.
    Frames read top-left, top-right, bottom-left, bottom-right. This is the layout the repo already
    imports for Sprotel Bitcoin (`AGENTS.md`: "Mecha animations use 2×2 pages").
  - **Single 4x subject:** one drawing on the 1024 canvas at exactly four times its in-game pixel
    size, so a 25 % nearest-neighbour downscale gives the game file. Used for Jessica (256x256
    file) and the Trials craft (188x102 layers).
- **Margins.** At least 7 % (36 px) of flat magenta on all four sides of every cell, including the
  furthest weapon, effect or spark. Nothing may cross a cell border. Rows 3a and 3b give their own
  boxes.
- **Anchor and baseline.** Each section gives the anchor point in cell pixels. Inside one asset,
  every frame and every page uses the same scale, the same anchor and the same foot baseline. Do not
  zoom, crop tighter or change the camera between frames.
- **Facing.** Bosses face **LEFT**, toward the player (rows 4, 5, 6), as do all boss projectiles
  (`docs/BOSS-SHEETS.md`). Player art faces **RIGHT**, as Jessica's poses and the story saucer do
  (rows 2 and 7). Player weapon effects are drawn travelling RIGHT; the code turns them to the aim
  direction. Pickups and props have no facing.
- **Outline and palette.** Dark near-black outline on every shape. Use the hex colours each prompt
  lists; keep each asset to a small palette with 3 to 4 shades per material.
- **Background.** Flat opaque magenta `#FF00FF`. The repo's tools key exactly that
  (`tools/extract-boss-clip.py` `matte()`, `tools/import-sprotel-assets.py` `key_frame()`). A
  transparent PNG from ChatGPT is acceptable only if its edges come out hard, with no
  semi-transparent halo.

### 1.4 Keeping frames consistent

- Make all pages of one asset in **one chat**, in order. With each later page, attach the page
  before it and say "continue from the attached page; same scale, camera and baseline".
- Number the frames in every prompt ("frames 4, 5, 6, 7 of 16") and describe one new pose per
  frame. `AGENTS.md` forbids duplicated or interpolated frames for the Sprotel animations, and
  `tools/pack-boss-action-images.py` rejects identical cells. Treat that as the rule for every
  animated row.
- Reject and regenerate, rather than repair, a page that has the wrong number of cells, any text,
  a drawn grid, a cropped limb, a missing or changed pilot, or a different camera angle.
- Check the pilot in every boss frame: Sprotel's blue Santa pilot and the Sheriff's red pilot must
  stay clearly visible in the cockpit (`AGENTS.md`: "Keep each level's canonical checked-in Sproto
  identity exact and clearly visible").
- Compare each new page with the previous one at 100 % zoom: same body width, same feet line.

### 1.5 Post-processing

1. **Keep the raw download.** Save it unchanged as `<name>-source.png` and the exact text you sent
   as `<name>-prompt.txt`, next to each other. That is how `art/reference/20261117-sprotel-bitcoin/`
   is kept. If ChatGPT returns a square that is not 1024 px (the repo's Sprotel sources are
   1254 px), keep it: the tools split any even square into halves.
2. **Cut the cells.** For a 2x2 page with side `S`, the cells are `(0,0)`, `(S/2,0)`, `(0,S/2)` and
   `(S/2,S/2)`, each `S/2` square, in frame order.
3. **Key the magenta.** Remove only magenta connected to the cell edge, then clean the one-pixel
   pink fringe: `tools/extract-boss-clip.py` `matte(frame, i, .2)` does this. Do not delete
   magenta-like pixels inside the subject.
4. **Register.** Use one crop, one scale and one bottom baseline for all frames of an asset.
   `tools/pack-boss-action-images.py` does this for four 2x2 pages to one 4x4 boss atlas (512 px
   cells, 12 px padding), and `tools/import-sprotel-assets.py` does it for Sprotel pages.
5. **Scale with nearest-neighbour only**, except where a section says otherwise.
6. **Pack and place** the files as each section says. Add a provenance JSON with the generator
   ("ChatGPT image generation"), the date, the prompt file and the SHA-256 of each source and
   output, like the existing `*-provenance.json` files.
7. **Check.** Run `node qa/run-all.mjs .`, and for boss rows also
   `python3 tools/verify-boss-assets.py --require-complete` and
   `python3 tools/verify-boss-hitboxes.py --require-complete`. If a sheet that has collision
   numbers changes, re-pin `sprite-hitboxes.js`. Then look at the art in the game at gameplay size.

### 1.6 Two helper snippets

Flatten a transparent reference onto magenta before attaching it:

```bash
python3 -c "import sys;from PIL import Image;i=Image.open(sys.argv[1]).convert('RGBA');b=Image.new('RGBA',i.size,(255,0,255,255));b.alpha_composite(i);b.convert('RGB').save(sys.argv[2])" in.png out-magenta.png
```

Cut a 2x2 page into four frame files (keying is step 3 above):

```bash
python3 -c "import sys;from PIL import Image;i=Image.open(sys.argv[1]);h=i.width//2;[i.crop((c%2*h,c//2*h,c%2*h+h,c//2*h+h)).save(f'{sys.argv[2]}-{c}.png') for c in range(4)]" page-0-source.png frame
```

---

## 2. Prompts by row

### Row 1: Machine Trials weapon pickups and weapon effects (shared notes)

**What the game needs.** Machine Trials drops a weapon pickup (key F). Today it is a teal circle,
radius 17, with the key label and the weapon name as text (`rework.js:189`). The weapon effects
reuse generic code-drawn player shots (`runtime/core/world.js:397-398`, `projectile-effects.js`),
and Echo Decoy is the pilot sprite at 50 % opacity (`rework.js:191`). Each manifest
(`art/rework/weapons/<weapon>/manifest.js`) is `reference-only` with `clips: []`. Its
`source-record.md` asks for separable locked-camera clips idle, windup, release, recovery and
impact (decoy: assemble, hold, collapse), with frame durations and event anchors.

**What the repo does not say, so this doc proposes it:**

- **Pickup token (proposed).** A coin built like `art/generated/pickups/items.png` (same four spin
  frames, same size in a 512 cell: disc about 360 px, about 51 px margin), but with a **teal enamel
  face (`#7AE7CE`) and a gold rim**, so it keeps today's teal "weapon" colour and is not mistaken
  for the gold heart and shield coins, which Trials also draws. One 2x2 page per weapon gives
  frames 1 to 4. Pack them as one 2048x512 strip (four 512 cells, left to right):
  `art/rework/weapons/<weapon>/pickup.png`. In the game it is drawn about 34 px wide; advance a
  frame every 7 ticks, as the heart and shield coins do (`boss-sheets.js:946`).
- **Effect clips (proposed).** Four frames per clip, one 2x2 page per clip, kept at 512 px cells and
  packed as a 2048x512 strip `art/rework/weapons/<weapon>/<clip>.png`. Effects are drawn at **4x
  in-game size** (one cell = 128 in-game px), except the Ricochet Mine blast at 2x. Proposed frame
  durations in ticks (60 per second): idle 8 each (loop), windup 2 each, release 2 each (frames 3-4
  loop while in flight), recovery 4 each, impact 5 each (the mine's blast already lasts 20 ticks).
  Decoy: assemble 4 each (16), hold 6 each (loop), collapse 4 each (16), which fits its 240-tick
  life.
- **Approval gate.** Each manifest lists "critical pose and hit area signoff" as pending, and the
  source record says to approve the release pose, effect origin, travel direction and collision
  area at gameplay size before final generation. Make the pickup page and the release page first,
  get that sign-off, then make the other clips. The windup is visual only: it must not delay the
  shot (`source-record.md`).

**Code change for all three (not made here).** Draw the pickup strip in `rework.js:189` instead of
the circle. Draw the clips in the shot path (`runtime/core/world.js:397-398`,
`projectile-effects.js`) and, for the decoy, in `rework.js:191`. List the clips with paths, frame
counts, durations and anchors in each `manifest.js` `clips` array, and set `status` and
`productionApproved` only after review.

### Row 1a: Prism Rail

**For.** A piercing straight beam (2 charges, damage 8, speed 32 px per tick, life 100 ticks,
collision 18x10). Its anchor is the player muzzle, world `player.x, player.y-26`.

**Colours.** From the code's `prism` palette (`projectile-effects.js:11`): `#211434` dark,
`#7051B7` violet, `#D78AFF` lilac, `#B5FDFF` ice cyan, `#FFF4FF` white. From the reference SVG:
crystal `#8BC3D5` with a cream rim `#FFF1C8`, beam `#B6FFE5` and `#F1D6FF`.

**Attach.** Reference 1 `art/generated/bosses/12-codebreak-sproto3106/p2.png` (style), Reference 2
`art/generated/pickups/items.png` (coin build and spin), and for clip pages Reference 3 the Prism Rail
pickup page you made.

#### 1a-1 Pickup token, 1 image

```text
Reference 1 is the art-style anchor only. Reference 2 shows how our pickup coins are built and how they spin: copy its coin construction, thickness, size inside each cell and its four spin angles, but NOT its heart or shield icons.

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, no drawn dividers. The four cells are four frames of ONE spinning pickup coin, read top-left, top-right, bottom-left, bottom-right.

Subject: the PRISM RAIL weapon pickup. A thick round arcade coin: a TEAL enamel face (#7AE7CE, shades #4FBFA8 and #2C7F78) inside a raised GOLD rim (#FCC90B, #F2A704, shadow #B5570C, highlight #FEF2A7), dark outline #190109. In the centre of the face, a bold pixel icon of a faceted glass PRISM crystal (a diamond / elongated octahedron) in ice cyan #8BC3D5 and #B5FDFF with a cream rim #FFF1C8 and violet #7051B7 shading, with a short straight white-cyan beam (#B6FFE5) leaving its right tip. The icon must stay readable when the coin is shrunk to 34 px.

Frames: 1 face-on, coin fully round. 2 turned about 45 degrees, rim thickness visible on the left. 3 edge-on: a thin vertical gold sliver with the icon almost hidden. 4 turned about 45 degrees the other way, rim visible on the right. Same coin diameter (about 360 px) and same centre (the middle of each cell) in all four frames. Leave at least 51 px of flat magenta around the coin in every cell.

Flat opaque HOT MAGENTA #FF00FF background everywhere. No text, no letter F, no weapon name, no sparkles outside the coin, no shadow.
```

**Frames.** 1 face-on; 2 three-quarter turn left; 3 edge-on; 4 three-quarter turn right.
**Output.** 1024x1024 page; source `art/rework/weapons/prism-rail/pickup-source.png`; packed
`art/rework/weapons/prism-rail/pickup.png` (2048x512, four 512 cells, anchor = cell centre 256,256).
**Accept when.** Four distinct spin angles; coin the same size and centre as the coins in
`items.png`; teal face, not gold; the prism icon reads at 34 px; no text.

#### 1a-2 Effect clip: idle, 1 image

```text
Reference 1 is the art-style anchor. Reference 2 is our Prism Rail pickup coin: use the SAME prism crystal design as its icon.

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, no drawn dividers, four consecutive animation frames read top-left, top-right, bottom-left, bottom-right.

Subject: the PRISM RAIL weapon emitter in its ready (idle) state, as a free-floating effect with NO character and NO gun. A small faceted glass prism crystal (elongated diamond, ice cyan #8BC3D5 and #B5FDFF, cream rim #FFF1C8, violet shading #7051B7 and #211434) hovering with its sharp tip pointing RIGHT. Draw it at 4x game scale: the crystal is about 56 px long and 40 px tall. Place the crystal's centre at x=128, y=256 in EVERY cell (left-centre of the cell); the rest of the cell is empty because the beam will travel right in other clips.

Frames: 1 crystal level, a single white glint (#FFF4FF) on its upper-left facet. 2 crystal rotated a few degrees, glint moves to the top facet, two tiny lilac (#D78AFF) sparkle pixels orbit it. 3 crystal level again, glint on the right facet, sparkle pixels on the other side. 4 crystal rotated a few degrees the other way, glint fades, loop back to frame 1. Small, smooth changes; a seamless loop.

Flat opaque HOT MAGENTA #FF00FF background. No text, no shadow, no glow haze: any glow is a hard-edged ring of pixels.
```

**Frames.** 1 glint upper-left; 2 tilt, glint top, sparkles orbit; 3 level, glint right; 4 tilt back,
loop. **Output.** `art/rework/weapons/prism-rail/idle.png` (2048x512 strip); anchor cell (128,256) =
world `player.x, player.y-26`; 8 ticks a frame, looping. **Accept when.** Crystal matches the
pickup icon, centred at (128,256) in all four cells, loops without a jump.

#### 1a-3 Effect clip: windup, 1 image

```text
Reference 1 is the art-style anchor. Reference 2 is the Prism Rail idle page: continue from it with the SAME crystal, SAME scale (about 56x40 px), SAME position (crystal centre x=128, y=256 in every cell), tip pointing RIGHT.

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, four consecutive frames read top-left, top-right, bottom-left, bottom-right.

Subject: the PRISM RAIL charging in a fraction of a second (windup). No character, no gun.
Frame 1: crystal spins a quarter turn, its core turns lilac #D78AFF.
Frame 2: four short straight light streaks (#B5FDFF) converge on the crystal from up, down, left and right; core brighter.
Frame 3: a hard-edged hexagonal ring of white-cyan pixels (#FFF4FF, #B5FDFF) about 110 px across surrounds the crystal; rainbow edge pixels (#D78AFF, #B6FFE5) on the crystal facets.
Frame 4: fully charged: crystal core pure white #FFF4FF, ring tightened to 80 px, a bright 4-pixel point at the crystal's RIGHT tip where the beam will leave. No beam yet.

Flat opaque HOT MAGENTA #FF00FF background. No text, no shadow, no soft glow haze.
```

**Frames.** 1 spin, core lilac; 2 streaks converge; 3 hexagon ring; 4 charged, point at tip.
**Output.** `art/rework/weapons/prism-rail/windup.png`; anchor (128,256); 2 ticks a frame; plays
with the release, never before it. **Accept when.** Same crystal and position as idle; reads as
"charging" in four steps; no beam.

#### 1a-4 Effect clip: release (and travel), 1 image

```text
Reference 1 is the art-style anchor. Reference 2 is the Prism Rail windup page: continue from it with the SAME crystal, SAME scale, crystal centre at x=128, y=256 in every cell.

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, four consecutive frames read top-left, top-right, bottom-left, bottom-right.

Subject: the PRISM RAIL firing a straight piercing beam to the RIGHT. Draw at 4x game scale. The beam's solid bright core is 72 px long and 40 px thick (game size 18x10) and has a fading prismatic tail up to 280 px long behind it.
Frame 1: muzzle burst: a hard-edged white star (#FFF4FF) at the crystal's right tip, and the beam head just leaving it, core white with ice-cyan #B5FDFF edges and a lilac #D78AFF outer line.
Frame 2: the beam has left: core centred at x=360, y=256, tail stretching back toward the crystal, which dims to its idle colours; the burst shrinks to a few sparks.
Frame 3: in flight: the crystal is GONE from the cell; only the travelling beam: core centred at x=400, y=256, tail stretching left to about x=120, tail made of straight parallel pixel lines in #B6FFE5, #F1D6FF and #7051B7 that thin out toward the left.
Frame 4: in flight, same position as frame 3 with the colour bands of the tail shifted one step (shimmer), so frames 3 and 4 loop.

Keep the beam perfectly horizontal and inside the cell with at least 36 px of magenta at the right edge. Flat opaque HOT MAGENTA #FF00FF background. No text, no shadow, no glow haze.
```

**Frames.** 1 burst at tip; 2 beam leaves, crystal dims; 3 beam alone in flight; 4 shimmer, loops
with 3. **Output.** `art/rework/weapons/prism-rail/release.png`; frames 1-2 anchor (128,256) at the
muzzle; frames 3-4 are the travelling shot, anchor = core centre (400,256) = shot centre.
**Accept when.** The 72x40 core is solid and readable (collision is 18x10); tail fades to the left;
frames 3 and 4 loop; nothing crosses the cell edge.

#### 1a-5 Effect clip: recovery, 1 image

```text
Reference 1 is the art-style anchor. Reference 2 is the Prism Rail idle page: return to that exact crystal, scale and position (crystal centre x=128, y=256 in every cell), tip pointing RIGHT.

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, four consecutive frames read top-left, top-right, bottom-left, bottom-right.

Subject: the PRISM RAIL emitter cooling down after a shot. No character, no gun, no beam.
Frame 1: crystal glowing hot white-lilac (#FFF4FF, #D78AFF), three small cyan sparks (#B5FDFF) falling below it.
Frame 2: crystal fading to cyan, sparks lower and smaller, a thin hard-edged ring of pixels fading out around it.
Frame 3: crystal nearly back to its idle colours (#8BC3D5, cream rim #FFF1C8), one last spark.
Frame 4: crystal exactly as idle frame 1, ready again.

Flat opaque HOT MAGENTA #FF00FF background. No text, no shadow, no glow haze.
```

**Frames.** 1 hot, sparks; 2 fading, ring; 3 nearly cool; 4 equals idle frame 1. **Output.**
`art/rework/weapons/prism-rail/recovery.png`; anchor (128,256); 4 ticks a frame. **Accept when.**
Frame 4 matches idle frame 1 closely enough to cut back to idle without a jump.

#### 1a-6 Effect clip: impact, 1 image

```text
Reference 1 is the art-style anchor. Reference 2 is the Prism Rail release page: use the same beam colours.

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, four consecutive frames read top-left, top-right, bottom-left, bottom-right.

Subject: the PRISM RAIL beam PIERCING a target, as a hit effect centred at x=256, y=256 in every cell (the target itself is NOT drawn). Draw at 4x game scale; the burst is at most 260 px across. The beam passes straight through from left to right.
Frame 1: impact flash: a hard-edged white star (#FFF4FF) with eight sharp rays, lilac #D78AFF outline, the beam core entering from the left and exiting on the right.
Frame 2: the star splits into prism shards: six small faceted crystal fragments (#8BC3D5, #B5FDFF, cream #FFF1C8) flying outward, rainbow pixel line (#D78AFF, #B6FFE5) along the beam axis.
Frame 3: shards further out and smaller, a broken hexagonal ring of pixels, beam tail thinning.
Frame 4: only a few scattered pixel sparks and a faint short line on the beam axis.

Flat opaque HOT MAGENTA #FF00FF background. No target, no character, no text, no shadow, no glow haze.
```

**Frames.** 1 star flash; 2 prism shards; 3 shards out, ring breaks; 4 last sparks. **Output.**
`art/rework/weapons/prism-rail/impact.png`; anchor = cell centre (256,256) at the hit point; 5 ticks
a frame. **Accept when.** Reads as "passes through" (beam continues right); fits within 260 px.

### Row 1b: Ricochet Mine

**For.** A bouncing mine (2 charges): shot 16x16, 2 bounces, gravity 0.4, life 180 ticks, then a
blast of radius **90 px**, damage 6. Anchor `player.x, player.y-14`. The README calls it a bouncing
ball.

**Colours.** The reference SVG draws the mine amber `#E5BC78` with a cream rim `#F2EAD5`; the code
draws the shot with the `mint` palette (`projectile-effects.js:5`): `#101D2D`, `#14666B`,
`#24D791`, `#BAFF73`, `#F4FFF0`. Proposed: amber shell and mint lights and blast, which uses both.

**Attach.** Reference 1 style anchor; Reference 2 `art/generated/pickups/items.png`; for clip pages,
Reference 3 the Ricochet Mine pickup page.

#### 1b-1 Pickup token, 1 image

```text
Reference 1 is the art-style anchor only. Reference 2 shows how our pickup coins are built and spin: copy the coin construction, thickness, size in each cell and the four spin angles, NOT the heart or shield icons.

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, no drawn dividers, four frames of ONE spinning coin read top-left, top-right, bottom-left, bottom-right.

Subject: the RICOCHET MINE weapon pickup. A thick round coin with a TEAL enamel face (#7AE7CE, shades #4FBFA8, #2C7F78) inside a raised GOLD rim (#FCC90B, #F2A704, shadow #B5570C, highlight #FEF2A7), dark outline #190109. Centre icon: a round bouncing MINE: an amber shell (#E5BC78, shade #B98A4A, cream rim #F2EAD5) with six short stubby studs around it and a mint-green light in the middle (#24D791 with a #BAFF73 highlight), plus a short dotted arc above it showing a bounce. Bold, readable when the coin is 34 px.

Frames: 1 face-on. 2 turned about 45 degrees, rim visible on the left. 3 edge-on thin gold sliver. 4 turned about 45 degrees the other way. Coin about 360 px across, centred in every cell, at least 51 px of magenta around it.

Flat opaque HOT MAGENTA #FF00FF background. No text, no letter F, no sparkles outside the coin, no shadow.
```

**Frames.** As 1a-1. **Output.** `art/rework/weapons/ricochet-mine/pickup.png` (2048x512 strip,
anchor cell centre). **Accept when.** As 1a-1; the mine icon differs clearly from the prism icon.

#### 1b-2 Effect clip: idle, 1 image

```text
Reference 1 is the art-style anchor. Reference 2 is our Ricochet Mine pickup coin: use the SAME mine design as its icon.

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, four consecutive frames read top-left, top-right, bottom-left, bottom-right.

Subject: the RICOCHET MINE armed and ready (idle), with NO character and NO launcher. A round mine at 4x game scale: 64 px across (game size 16x16). Amber shell #E5BC78 with shade #B98A4A and cream rim #F2EAD5, six short dark studs (#101D2D, #14666B), a round mint light in the centre (#24D791, highlight #BAFF73, core #F4FFF0), dark outline. Mine centre at x=128, y=256 in EVERY cell.

Frames: 1 light dim (#14666B). 2 light half on (#24D791). 3 light full on (#BAFF73 with a #F4FFF0 centre pixel cluster) and a small hard-edged ring of mint pixels around the mine. 4 light half on, ring gone; loops to frame 1. The mine itself does not move.

Flat opaque HOT MAGENTA #FF00FF background. No text, no shadow, no glow haze.
```

**Frames.** 1 dim; 2 half; 3 full plus ring; 4 half, loop. **Output.**
`art/rework/weapons/ricochet-mine/idle.png`; anchor (128,256) = `player.x, player.y-14`; 8 ticks a
frame. **Accept when.** Mine is 64 px, centred at (128,256) in all frames; blink loops.

#### 1b-3 Effect clip: windup, 1 image

```text
Reference 1 is the art-style anchor. Reference 2 is the Ricochet Mine idle page: SAME mine, SAME 64 px size, mine centre x=128, y=256 in every cell.

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, four consecutive frames read top-left, top-right, bottom-left, bottom-right.

Subject: the RICOCHET MINE arming in a fraction of a second (windup). No character, no launcher.
Frame 1: the six studs extend into short spikes; light full mint #24D791.
Frame 2: the mine squashes slightly (wider, shorter) as if spring-loaded; light flashes white #F4FFF0.
Frame 3: mine back to round, spikes fully out, a small hard-edged mint ring around it.
Frame 4: mine tilted forward a few degrees toward the RIGHT, ready to launch, three short speed-line pixels behind it on the left.

Flat opaque HOT MAGENTA #FF00FF background. No text, no shadow, no glow haze.
```

**Frames.** 1 spikes out; 2 squash, flash; 3 round, ring; 4 tilt right. **Output.**
`art/rework/weapons/ricochet-mine/windup.png`; anchor (128,256); 2 ticks a frame; must not delay the
launch. **Accept when.** Same mine; four clear steps.

#### 1b-4 Effect clip: release (and flight), 1 image

```text
Reference 1 is the art-style anchor. Reference 2 is the Ricochet Mine windup page: SAME mine with spikes out, SAME 64 px size.

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, four consecutive frames read top-left, top-right, bottom-left, bottom-right.

Subject: the RICOCHET MINE launched and tumbling in flight to the RIGHT. Each cell shows the mine centred at x=256, y=256 (the shot centre), with a short motion trail of three mint pixel arcs (#24D791, #14666B) behind it on the left, no longer than 120 px.
Frames 1 to 4: the SAME mine rotated by 0, 90, 180 and 270 degrees clockwise (follow the studs and the light), so the four frames loop as a rolling spin. On frame 1 only, add a small hard-edged amber muzzle puff (#E5BC78, #F2EAD5) at the far left of the cell, x about 60.

Flat opaque HOT MAGENTA #FF00FF background. No text, no shadow, no ground, no glow haze.
```

**Frames.** 1 roll 0 degrees plus muzzle puff; 2 roll 90; 3 roll 180; 4 roll 270; 2-4 (or 1-4
without the puff) loop in flight. **Output.** `art/rework/weapons/ricochet-mine/release.png`; anchor
= cell centre (256,256) = shot centre. **Accept when.** Mine stays 64 px; rotation reads; the trail
does not change the core size (collision is 16x16).

#### 1b-5 Effect clip: recovery, 1 image

```text
Reference 1 is the art-style anchor. Reference 2 is the Ricochet Mine idle page (for colours and scale).

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, four consecutive frames read top-left, top-right, bottom-left, bottom-right.

Subject: the launch point cooling down after the mine has left, centred at x=128, y=256 in every cell. No mine, no character, no launcher.
Frame 1: a round hard-edged puff of launch smoke, cream #F2EAD5 and amber #E5BC78 pixel clusters about 90 px across, two mint sparks (#BAFF73).
Frame 2: the puff splits into three smaller puffs drifting up and left, sparks falling.
Frame 3: two small puffs, greyer (#B8B0A0), one spark.
Frame 4: a single tiny puff of a few pixels, almost gone.

Flat opaque HOT MAGENTA #FF00FF background. No text, no shadow, no glow haze.
```

**Frames.** 1 puff; 2 split; 3 smaller; 4 almost gone. **Output.**
`art/rework/weapons/ricochet-mine/recovery.png`; anchor (128,256); 4 ticks a frame. **Accept when.**
Hard-edged pixel smoke, not blur.

#### 1b-6 Effect clip: impact (blast), 1 image

```text
Reference 1 is the art-style anchor. Reference 2 is the Ricochet Mine idle page (for colours).

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, four consecutive frames read top-left, top-right, bottom-left, bottom-right.

Subject: the RICOCHET MINE exploding, centred at x=256, y=256 in every cell. Draw at 2x game scale: the blast radius in the game is 90 px, so the full blast ring here is 360 px across (radius 180). Keep everything inside the cell with at least 36 px of magenta at every edge.
Frame 1: a bright core flash 120 px across: white #F4FFF0 centre, lime #BAFF73, mint #24D791 edge, with amber studs (#E5BC78) flying out.
Frame 2: the blast at its largest: a round ring of hard-edged mint and lime fire clusters exactly 360 px across, dark teal #14666B inner shadow, amber shell fragments inside the ring.
Frame 3: the ring breaks into separate chunks at the same 360 px size, the centre turns to dark smoke clusters (#101D2D, #14666B).
Frame 4: a few smoke puffs and falling sparks, mostly empty.

Flat opaque HOT MAGENTA #FF00FF background. No text, no shadow, no ground, no glow haze.
```

**Frames.** 1 flash; 2 full ring 360 px; 3 ring breaks; 4 smoke. **Output.**
`art/rework/weapons/ricochet-mine/impact.png`; anchor = cell centre; drawn at 50 % so the ring is
180 px (radius 90) in the game; 5 ticks a frame (20 ticks, as `drawBlast` uses). **Accept when.**
Frame 2's ring is 360 px, matching the 90 px collision radius at 50 %.

### Row 1c: Echo Decoy

**For.** A stationary hologram that draws the next eligible aimed volley (1 charge, life 240 ticks,
anchor `player.x, player.y-26`). Today the game draws the pilot's own sprite at 50 % opacity.

**Proposed approach.** The decoy has to work for all 14 pilots (`rework.js:22`), so the art is a
generic hologram rig drawn around the pilot sprite, not a drawing of one pilot: a projector puck,
light-cone edges, scanline bars with gaps and corner brackets. The code keeps drawing the current
pilot's sprite, cyan-tinted, between the scanlines. The reference sheet below is optional; use it
only if the owner prefers one generic hologram figure instead.

**Colours.** From the reference SVG: hologram teal `#91EAD5`; proposed shades `#4FBFA8`, `#2C7F78`
and `#E1FFFB` highlight, dark `#0F2A2E`.

**Attach.** Reference 1 style anchor; Reference 2 `art/generated/pickups/items.png`; for clip pages,
Reference 3 the Echo Decoy pickup page; for the reference sheet, Reference 2
`fighters/poses/sproto1815/00.png` as an example of a Sproto body shape.

#### 1c-0 Reference sheet (optional generic hologram figure), 1 image

```text
Reference 1 is the art-style anchor. Reference 2 shows the cartoon proportions of our playable Sprotos (big head, small body); do NOT copy her colours, hair or axe.

Make ONE square 1024x1024 character reference sheet: a single generic HOLOGRAM SPROTO figure, full body, standing in a T-POSE: arms held straight out to the sides at shoulder height, palms down, legs straight and slightly apart, FRONT VIEW, facing the viewer. Big round head, small body, no face details except two simple eye slots, no hair, no clothes, no weapon. The whole figure is made of teal hologram light: solid #91EAD5 body with #4FBFA8 and #2C7F78 shading, #E1FFFB highlights, thin dark #0F2A2E outline, and evenly spaced horizontal scanline gaps every 8 px across the body. Figure about 700 px tall, centred, feet at y=900.

Plain flat opaque HOT MAGENTA #FF00FF background. No text, no labels, no ground, no shadow.
```

**Output.** Reference only: `art/rework/weapons/echo-decoy/reference-tpose-source.png`. Not loaded
by the game. **Accept when.** True T-pose, front view, no clothing or weapon, scanlines even.

#### 1c-1 Pickup token, 1 image

```text
Reference 1 is the art-style anchor only. Reference 2 shows how our pickup coins are built and spin: copy the coin construction, thickness, size in each cell and the four spin angles, NOT the heart or shield icons.

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, no drawn dividers, four frames of ONE spinning coin read top-left, top-right, bottom-left, bottom-right.

Subject: the ECHO DECOY weapon pickup. A thick round coin with a TEAL enamel face (#7AE7CE, shades #4FBFA8, #2C7F78) inside a raised GOLD rim (#FCC90B, #F2A704, shadow #B5570C, highlight #FEF2A7), dark outline #190109. Centre icon: a small standing cartoon figure silhouette (big round head, small body) made of hologram light, pale teal #91EAD5 and #E1FFFB with three horizontal scanline gaps, standing on a tiny dark projector disc (#0F2A2E), with a second identical figure offset behind it in darker teal (#2C7F78), like an echo. Bold, readable when the coin is 34 px.

Frames: 1 face-on. 2 turned about 45 degrees, rim visible on the left. 3 edge-on thin gold sliver. 4 turned about 45 degrees the other way. Coin about 360 px across, centred, at least 51 px of magenta around it.

Flat opaque HOT MAGENTA #FF00FF background. No text, no letter F, no sparkles outside the coin, no shadow.
```

**Output.** `art/rework/weapons/echo-decoy/pickup.png` (2048x512 strip). **Accept when.** As 1a-1;
the icon reads as a figure with an echo.

#### 1c-2 Decoy clip: assemble, 1 image

```text
Reference 1 is the art-style anchor. Reference 2 is our Echo Decoy pickup coin (for the hologram colours).

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, four consecutive frames read top-left, top-right, bottom-left, bottom-right.

Subject: an empty HOLOGRAM PROJECTOR RIG switching on. Do NOT draw any character inside it: the game draws the player's own sprite there. Draw at 4x game scale. Base anchor: the projector puck's top centre is at x=256, y=448 in EVERY cell. The rig's frame is 240 px wide and 360 px tall above the puck (x 136 to 376, y 88 to 448).
Parts: a flat round projector puck 120 px wide and 24 px tall (dark #0F2A2E body, teal #2C7F78 rim, #91EAD5 lights); two straight vertical light-cone edge lines rising from the puck's ends; horizontal scanline bars 4 px thick and 240 px wide, every 24 px, in #91EAD5 with #E1FFFB highlights, with EMPTY magenta gaps between the bars; four L-shaped corner brackets (#E1FFFB) at the frame's corners.
Frame 1: only the puck, its lights off, a few teal sparks.
Frame 2: puck lights on, the two edge lines rise to half height, the lowest four scanline bars appear.
Frame 3: edge lines at full height, scanline bars up to three quarters of the height.
Frame 4: full rig: all scanline bars from bottom to top, four corner brackets snapped on.

Flat opaque HOT MAGENTA #FF00FF background, including the gaps between scanlines. No figure, no text, no shadow, no glow haze.
```

**Frames.** 1 puck; 2 half rise; 3 three quarters; 4 full rig. **Output.**
`art/rework/weapons/echo-decoy/assemble.png`; anchor (256,448) = decoy feet = world `e.x, e.y+26`
(today's `sprite(pilot,e.x,e.y+26)`); 4 ticks a frame. **Accept when.** No character drawn; the
interior has gaps so the pilot shows through; the frame fits a 76 px tall pilot at 25 % scale.

#### 1c-3 Decoy clip: hold, 1 image

```text
Reference 1 is the art-style anchor. Reference 2 is the Echo Decoy assemble page: continue from its frame 4 with the SAME rig, SAME size and SAME position (puck top centre x=256, y=448 in every cell).

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, four consecutive frames read top-left, top-right, bottom-left, bottom-right.

Subject: the full HOLOGRAM PROJECTOR RIG holding steady, a seamless loop. Do NOT draw any character inside it.
Frame 1: as assemble frame 4.
Frame 2: every scanline bar shifted up by 6 px (scrolling), puck lights pulse brighter (#E1FFFB).
Frame 3: bars shifted up 12 px, one bar flickers into a broken dashed line, a small hard-edged target ring (#E1FFFB, 40 px) blinks on at chest height, x=256, y=300.
Frame 4: bars shifted up 18 px, target ring off, puck lights back to normal; the next step returns to frame 1.

Flat opaque HOT MAGENTA #FF00FF background, including the gaps between scanlines. No figure, no text, no shadow, no glow haze.
```

**Frames.** 1 base; 2 scroll plus pulse; 3 scroll, flicker, target ring; 4 scroll, loop. **Output.**
`art/rework/weapons/echo-decoy/hold.png`; anchor (256,448); 6 ticks a frame, looping until 16 ticks
before the decoy expires. **Accept when.** Loops seamlessly; rig outline identical across frames.

#### 1c-4 Decoy clip: collapse, 1 image

```text
Reference 1 is the art-style anchor. Reference 2 is the Echo Decoy hold page: SAME rig, SAME size and SAME position (puck top centre x=256, y=448 in every cell).

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, four consecutive frames read top-left, top-right, bottom-left, bottom-right.

Subject: the HOLOGRAM PROJECTOR RIG shutting down. Do NOT draw any character.
Frame 1: glitch: the scanline bars slide sideways by different amounts, corner brackets flicker, sparks.
Frame 2: the top half of the rig is gone, the remaining bars squeeze toward the puck.
Frame 3: only a thin horizontal line of light just above the puck and a burst of small teal sparks.
Frame 4: the puck alone, lights off, a few falling sparks.

Flat opaque HOT MAGENTA #FF00FF background. No figure, no text, no shadow, no glow haze.
```

**Frames.** 1 glitch; 2 half gone; 3 line plus sparks; 4 dead puck. **Output.**
`art/rework/weapons/echo-decoy/collapse.png`; anchor (256,448); 4 ticks a frame. **Accept when.**
Ends on the puck only.

### Row 2: Machine Trials flying player craft

**For.** Flight and orbit phases in Machine Trials: Mudline (Sludge Belch, Backflush) and Verse Gate
(Live Demo, Limited-Time Offer). Today it is a grey ellipse 96x34 (`#91AEB5`) with the pilot 48 px
tall on top (`rework.js:203`).

**Cheaper option first.** Story mode already flies a finished saucer built from two layers:
`art/attacks/player/higgsfield/saucer/cockpit-rear.png` and `cockpit-front.png` (188x102 each). The
pilot is drawn between them, cropped from the shoulders up, about 53x43 px, centred 100 px from the
craft's left edge with its bottom 55 px from the top (`drawSaucer`, `game.js:3186`). Reusing those
layers in Trials needs code only and no new art. The prompts below are for a **distinct Trials
craft** if the owner wants one.

**Proposed design.** A "Trials skimmer": a compact hover pod that is not a saucer, using Trials'
own colours: gunmetal hull from today's `#91AEB5`, teal trim lights `#7AE7CE` (the Trials pickup
colour), violet thruster parts `#BD90FF` matching the Trials dash trail (`rework.js:119-129`) and a
cyan glass canopy. It keeps the story saucer's 188x102 footprint and cockpit position, so the same
pilot crop code works. It faces RIGHT (Trials draws the flight pilot unflipped). For thrust, reuse
the existing `art/attacks/flight-flames/` frames; no new flame art.

**Attach.** Reference 1 style anchor; Reference 2 `art/attacks/player/higgsfield/saucer/idle.png`
(scale, cockpit placement, pixel density); for 2-B and 2-C, Reference 3 the 2-A master you made.

#### 2-A Master craft, empty cockpit, 1 image

```text
Reference 1 is the art-style anchor. Reference 2 is our story-mode flying saucer: match its pixel density, outline weight and the SIZE and POSITION of its glass cockpit relative to the hull, but make a DIFFERENT craft (not a saucer, no green dome, no green rim lights).

Make ONE square 1024x1024 image with a single craft drawn at exactly 4x game scale. The craft fills a box 752 px wide and 408 px tall (game size 188x102), centred: box from x=136 to x=888 and y=308 to y=716.

Subject: the TRIALS SKIMMER, a compact one-seat hover pod seen exactly from the side, nose pointing RIGHT. A rounded wedge hull of gunmetal armour plates (#91AEB5, shades #6F8C93, #4A6268, highlight #D6E6E8) with dark seams, two short stubby side nacelles underneath with violet thruster rings (#BD90FF, #8A5FD0, #F4E6FF) at the back (left), a row of five small teal trim lights (#7AE7CE, #2C7F78) along the hull's waist, a short twin cannon under the nose on the right, and an open-topped bubble canopy of clear cyan glass. Canopy: centred at 53 % of the box width (x about 536), its glass rim (the top edge of the hull) at 54 % of the box height (y about 528), the opening about 240 px wide and 190 px tall above that rim. The cockpit is EMPTY: inside the glass show only the dark teal back wall (#092D3A, #132831) and the top of a seat back. Glass is shown only as thin curved highlight lines (#B5FDFF, #E1FFFB) along the canopy outline, never as a filled colour over the interior.

Flat opaque HOT MAGENTA #FF00FF background. No pilot, no character, no flame, no exhaust, no text, no shadow, no ground.
```

**Output.** `art/gameplay/trials-craft/master-source.png`; after a 25 % nearest-neighbour downscale
and a crop to the 188x102 box: `art/gameplay/trials-craft/idle.png` (reference only, like the story
`idle.png`). **Accept when.** Faces right; 188x102 at 25 %; cockpit empty and in the story saucer's
position; clearly not the story saucer.

#### 2-B Rear layer, 1 image

Best done by hand from 2-A in a pixel editor (Aseprite, LibreSprite, Photoshop): keep only the dark
back wall and seat inside the canopy, and turn everything else magenta. If that is not possible, use
this edit prompt in the same chat:

```text
Reference 3 is the TRIALS SKIMMER master you just made. Make an exact copy of it at the same 1024x1024 size and the same position, then keep ONLY the parts that sit BEHIND a pilot: the dark teal back wall of the cockpit (#092D3A, #132831) and the seat back inside the canopy outline. Replace EVERYTHING else (hull, nacelles, lights, cannon, glass highlight lines) with flat opaque HOT MAGENTA #FF00FF. Do not move, resize or redraw the kept pixels. No text, no shadow.
```

**Output.** `art/gameplay/trials-craft/cockpit-rear.png`, 188x102 after the same downscale and crop
as 2-A. **Accept when.** It lines up pixel for pixel with 2-A when stacked.

#### 2-C Front layer, 1 image

Also best done by hand: from 2-A, delete the cockpit back wall and seat (make them magenta) and keep
everything else. Edit prompt if needed:

```text
Reference 3 is the TRIALS SKIMMER master you just made. Make an exact copy of it at the same 1024x1024 size and the same position, then REMOVE only the cockpit interior: replace the dark back wall and seat inside the canopy with flat opaque HOT MAGENTA #FF00FF, so the canopy opening is empty. Keep the hull, nacelles, trim lights, cannon and the thin glass highlight lines exactly as they are. Do not move, resize or redraw anything else. No text, no shadow.
```

**Output.** `art/gameplay/trials-craft/cockpit-front.png`, 188x102. **Accept when.** Stacked as
rear, pilot crop, front, it looks like 2-A with a pilot inside; the pilot shows through the opening.

**Code change (not made here).** `rework.js:203`: for flight and orbit phases that are not naval and
not Moonkeep, draw `cockpit-rear`, the pilot cropped as story mode does (`game.js:3199-3206`), then
`cockpit-front`, instead of the ellipse plus a 48 px pilot. Optionally add the flight flame
(`drawFlightFlame`) and keep the code dash trail (`rework.js:119-129`).

### Row 3a: Verse carrier debris

**For.** Verse Gate phase 1 (Live Demo), Machine Trials. Four static obstacles, 230x175 each, in the
top lane (y=90) and the bottom lane (y=435) at route x 650, 1550, 2750 and 3950
(`stages/10-verse/stage.js:12`). Their collision is the whole rectangle
(`runtime/core/world.js:11`), so the art must fill it. Today they are flat salmon rectangles
(`rework.js:171`). They are wreckage of the Sales Carrier boss.

**Colours.** Sampled from `art/generated/bosses/10-verse-sprotosales/p1.png`: crimson and maroon
hull `#851537`, `#54132E`, `#4B122C`, `#863044`; navy panels `#172A3D`, `#111F34`, `#40546C`;
gold trim `#DDD386`, `#AA8460`; outline `#1B0918`.

**Attach.** Reference 1 style anchor; Reference 2 `art/generated/bosses/10-verse-sprotosales/p1.png`.

#### 3a-1 Four debris chunks, 1 image

```text
Reference 1 is the art-style anchor. Reference 2 is our Verse Gate boss, the crimson-and-gold Sales Carrier ship: the debris must look like torn-off pieces of THAT ship, same materials and colours.

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, no drawn dividers. Each cell holds ONE different chunk of floating spaceship wreckage. These are four separate static props, not animation frames.

Size and placement, the same in every cell: each chunk fills a box exactly 460 px wide and 350 px tall, centred in the cell (box from x=26 to x=486, y=81 to y=431 inside the cell). The silhouette must reach close to all four sides of that box (at least 90 % of its width and height), because the whole box is solid in the game. Rough, jagged edges are fine inside the box.

Material: crimson and maroon hull plates (#851537, #54132E, #4B122C, highlight #863044) with exposed navy inner panels and frames (#172A3D, #111F34, #40546C), gold ornamental trim strips and rivets (#DDD386, #AA8460), dark outline #1B0918. Torn metal edges, bent girders, a few loose cables, and 2-3 small hard-edged orange-yellow spark clusters on torn edges (#FFB482, #FFE3A4). Floating in space: no ground.
Cell 1 (top-left): a big curved hull section with a gold-trimmed porthole frame, broken girders pointing UP (it hangs in the top lane).
Cell 2 (top-right): a flat armoured deck slab with a navy machinery block on top and torn struts pointing DOWN (bottom lane).
Cell 3 (bottom-left): a chunk of the ship's crimson prow with a gold ornament fin and exposed ribs, struts pointing UP.
Cell 4 (bottom-right): an engine housing fragment with a dead round thruster nozzle and cables, struts pointing DOWN.

Flat opaque HOT MAGENTA #FF00FF background. No text, no shadow, no stars, no glow haze.
```

**Output.** Cut each cell's 460x350 box (2x the 230x175 obstacle) to
`art/gameplay/verse-debris/debris-0.png` to `debris-3.png` (RGBA, cell order = hazard ids
`debris-0` to `debris-3`; 0 and 2 are high, 1 and 3 low). **Accept when.** Each chunk fills its box
on all four sides; reads as Sales Carrier wreckage; no glow fog.

**Code change (not made here).** In `rework.js:162-171`, draw the matching `debris-N.png` into the
hazard rectangle for `carrier-debris-*` sources instead of the salmon fallback. Keep the collision
rectangle and warning outline as they are.

### Row 3b: Hatchery pods

**For.** The Hatchery, both phases, Machine Trials. Pods are footholds with three states
(`stages/09-hatchery/stage.js`): **shell** (intact, 78 wide, 90 tall in phase 1, 100 in phase 2,
with a 78x18 standable top), **hatched** (opened and empty, drawn for 300 ticks) and **broken**
(cracked, a flat remnant). Today they are ellipses: shell `#ABC6BD`, hatched `#9F865C`, broken
`#6D7770`, rim `#D5EAB4`. The countdown number stays code text; do not draw it.

**Proposed.** One 2x2 page: two shell frames (a slow seam pulse) plus one hatched and one broken
frame, all on one shared 78x100 footprint, bottom-aligned, so the code can draw every state into
the same box. Phase 1's 90-tall pods use the same art scaled to 90.

**Attach.** Reference 1 style anchor; Reference 2 `art/generated/bosses/09-hatchery-highsproto/p1.png`
(the incubator crane and its amber eggs).

#### 3b-1 Pod states, 1 image

```text
Reference 1 is the art-style anchor. Reference 2 is our Hatchery boss, a green-and-purple incubator crane carrying glowing amber eggs: the pods are the brood pods of that machine, same world.

Make ONE square 1024x1024 image: EXACTLY two columns and two rows = four equal 512x512 cells, no drawn dividers.

Size and placement, the same in every cell: draw at 4x game scale inside a box 312 px wide and 400 px tall (game size 78x100), centred horizontally (x=100 to x=412) with the box bottom at y=456 in every cell. Every pod stands on the box bottom.

Subject: a large upright EGG POD, part organic shell, part machine: a smooth grey-green ceramic shell (#ABC6BD, shades #7F9E94, #4B7D74, highlight #E4F2EC) with a slightly FLAT top cap ringed by a pale lime rim (#D5EAB4) that looks safe to stand on, a dark mechanical base collar (#485861, #222734) with two small rivets, dark outline #10121E. A few thin seams on the shell glow amber from inside (#E49840, #FFB94F).
Cell 1 (top-left): SHELL, intact, full 312x400, seams dimly amber.
Cell 2 (top-right): SHELL again, identical shape and position, seams brighter amber and one hairline crack line down the front (a two-frame pulse with cell 1).
Cell 3 (bottom-left): HATCHED: the shell has split open from the top into four curled petals, empty inside, inner wall warm amber-brown (#9F865C, #6E5A3A), standing only about 190 px tall on the same base collar.
Cell 4 (bottom-right): BROKEN: a smashed flat remnant, the base collar plus low jagged grey shell shards (#6D7770, #4E5650) about 110 px tall, a couple of shards lying flat beside it, all inside the box.

Flat opaque HOT MAGENTA #FF00FF background. No numbers, no text, no creature, no ground line, no shadow, no glow haze.
```

**Output.** Cut each cell's 312x400 box and downscale 50 % (nearest) to 156x200 (2x of 78x100):
`art/gameplay/hatchery-pods/shell-0.png`, `shell-1.png`, `hatched.png`, `broken.png`. **Accept
when.** Same footprint and base line in all four; flat standable top on the shells; nothing alive
drawn inside.

**Code change (not made here).** `drawPods` in `stages/09-hatchery/stage.js`: draw the state image
into `(pod.x, pod.y, 78, tiered ? 90 : 100)`, alternating `shell-0`/`shell-1` while in shell state,
and keep the countdown text on top.

### Row 4: Sprotel Bitcoin phase 2 walk

**For.** Story mode, Sprotel Bitcoin phase 2. After an attack ends (+32 ticks) the game asks for
`walk` (`boss-sheets.js:553`); phase 2 has none, so it falls back to idle (`boss-sheets.js:625`). It
is also the return move after the beer-stick swing (up to 7 px per tick, `game.js:2080-2085`).

**Spec from the repo.** 16 distinct native frames, 10 fps, looping, on four 2x2 pages, 512 px cells,
facing left (`AGENTS.md`; phase 1's walk in `sprotel-art.js`). It must match the phase 2 body. Phase
1's art and walk are pinned at `a4d85ae`: do not touch them.

**Attach.** Reference 1 `art/generated/bosses/14-sprotel-bitcoin/p2/idle/page-0.png` (exact phase 2
design and registration); Reference 2 `art/generated/bosses/14-sprotel-bitcoin/p1-walk-page1.png`
(walk motion storyboard only); Reference 3 the style anchor. For pages 1 to 3, also attach the
previous walk page.

#### 4-0 Reference sheet: T-pose, 1 image

```text
Reference 1 is the exact approved design of our boss Sprotel Bitcoin, Phase 2. Reference 3 is the art-style anchor.

Make ONE square 1024x1024 character reference sheet of the SAME Phase 2 mecha, full body, in a T-POSE: all FOUR arms held straight out to the sides (upper pair horizontal at shoulder height, lower pair straight out just below them), legs straight, FRONT VIEW facing the viewer, symmetrical stance.
Preserve exactly: the four-armed Bahamas turquoise/gold/black/chrome jukebox bartender mech (turquoise #07A5D7 and #47CED8, yellow #FDE445 and #FAD321, black #120A0D, chrome #A19295, gold #E49840); the giant chest vinyl record; the jukebox-arch cockpit with the BLUE smiling Santa pilot clearly visible inside: huge white teeth, red round nose, yellow eyes, red-and-white Santa hat, yellow shirt, brown harness, twin joysticks; chunky feet with Bahamas-flag armour (turquoise, yellow, black triangle); gold pipes; upper-left cyan cocktail cannon arm; upper-right triple snack barrel arm; lower-left pretzel pod arm; lower-right foaming beer-mug fist; the bar tray. All arms, weapons, feet and the hat fully inside the image with at least 7 % flat magenta on every side.

Plain flat opaque HOT MAGENTA #FF00FF background. No text, no labels, no ground, no shadow.
```

**Output.** Reference only: `art/reference/20261117-sprotel-bitcoin/final2x2/p2/walk/reference-tpose-source.png`.
**Accept when.** Four arms straight out, front view, pilot identity exact.

#### 4-1 Walk page 0 (frames 0-3), 1 image

```text
Use case: production arcade boss animation PAGE. CRITICAL OUTPUT: EXACTLY TWO COLUMNS AND TWO ROWS = FOUR equal square cells on ONE square 1024x1024 image, 2x2 ONLY, NOT 4x4. Each cell one complete full-body drawing; four consecutive native animation frames read top-left, top-right, bottom-left, bottom-right. Reference 1 is the exact Sprotel Bitcoin Phase 2 design; Reference 2 is a walk-motion continuity storyboard only, never copy its body (that is Phase 1). Preserve the SAME upgraded FOUR-ARMED Bahamas turquoise/gold/black/chrome jukebox bartender mech and visible BLUE smiling Santa pilot: huge white teeth, red round nose, yellow eyes, red-white hat, yellow shirt, brown harness, twin joysticks. Same giant chest vinyl record, chunky feet with Bahamas-flag armour, gold pipes, upper-left cyan cocktail cannon, upper-right triple snack barrel, lower-left pretzel pod, lower-right foaming beer-mug fist. Full body: ALL limbs, weapons, feet, hat and tray fully inside EVERY cell. Three-quarter front camera facing LEFT, fixed camera and the same body scale as Reference 1, common foot baseline at y=90 % of the cell across all pages, body centre at x=50 %. Leave at least 7 % flat magenta on ALL 4 sides of every cell, including the extended weapons and the lifted foot. All background and holes perfectly flat opaque HOT MAGENTA #FF00FF. No text, numbers, grid lines, borders, ground, shadow, glow haze or gradient. No detached projectiles, no ghost trails, no extra characters. FOUR genuinely new sequential poses per page, no duplication. This is one page of a continuous 16-frame action across four 2x2 pages.
PAGE 0 of the WALK cycle, absolute frames 0, 1, 2, 3: a believable heavy robot step IN PLACE, no horizontal travel across cells. Frame 0: start in the ready guard stance of Reference 1, weight on the right leg. Frame 1: left foot begins to lift, left knee flexes. Frame 2: left foot clearly off the ground and swinging forward, body dips slightly onto the supporting right leg. Frame 3: left foot at its highest, shoulders counter-swing (upper-right snack barrel arm swings forward a little, upper-left cocktail cannon back), pilot leans with the weight. All four weapon arms stay attached, in a non-firing carry position; no hatches open.
```

#### 4-2 Walk page 1 (frames 4-7), 1 image

```text
Continue the same Sprotel Bitcoin Phase 2 WALK. Same rules as the previous page: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; the SAME four-armed mech and BLUE Santa pilot clearly visible in the cockpit every frame; three-quarter front camera facing LEFT; identical camera, body scale, foot baseline (y=90 % of the cell) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta on all four sides of every cell; all background and holes flat opaque HOT MAGENTA #FF00FF; no text, grid lines, borders, ground, shadow, glow haze, gradient, projectiles or extra characters; four genuinely new poses, no duplication, in-place cycle with no horizontal travel.
PAGE 1, absolute frames 4, 5, 6, 7: Frame 4: left foot swings down and forward. Frame 5: left heel touches down ahead of the body. Frame 6: left foot plants flat, both knees bent, body at its lowest, gold pipes flex, beer foam sloshes inside the mug. Frame 7: weight shifts onto the left leg, right heel starts to rise; shoulders return toward centre, pilot rocks with the motion.
```

#### 4-3 Walk page 2 (frames 8-11), 1 image

```text
Continue the same Sprotel Bitcoin Phase 2 WALK. Same rules as the previous pages: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; the SAME four-armed mech and BLUE Santa pilot clearly visible in the cockpit every frame; three-quarter front camera facing LEFT; identical camera, body scale, foot baseline (y=90 % of the cell) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta on all four sides of every cell; all background and holes flat opaque HOT MAGENTA #FF00FF; no text, grid lines, borders, ground, shadow, glow haze, gradient, projectiles or extra characters; four genuinely new poses, no duplication, in-place cycle with no horizontal travel.
PAGE 2, absolute frames 8, 9, 10, 11 (mirror of page 0 with the other leg): Frame 8: weight fully on the left leg, right foot lifts, right knee flexes. Frame 9: right foot clearly off the ground swinging forward, body dips onto the left leg. Frame 10: right foot near its highest, shoulders counter-swing the other way (upper-left cocktail cannon forward a little, snack barrel back). Frame 11: right foot at its highest, pilot leans the other way, lower-right beer-mug fist swings slightly.
```

#### 4-4 Walk page 3 (frames 12-15), 1 image

```text
Continue the same Sprotel Bitcoin Phase 2 WALK. Same rules as the previous pages: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; the SAME four-armed mech and BLUE Santa pilot clearly visible in the cockpit every frame; three-quarter front camera facing LEFT; identical camera, body scale, foot baseline (y=90 % of the cell) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta on all four sides of every cell; all background and holes flat opaque HOT MAGENTA #FF00FF; no text, grid lines, borders, ground, shadow, glow haze, gradient, projectiles or extra characters; four genuinely new poses, no duplication, in-place cycle with no horizontal travel.
PAGE 3, absolute frames 12, 13, 14, 15, closing the loop: Frame 12: right foot swings down and forward. Frame 13: right heel touches down. Frame 14: right foot plants flat, both knees bent, body low, pipes flex. Frame 15: weight settles back toward the ready guard stance so the next frame (frame 0) follows smoothly; do NOT copy frame 0 exactly.
```

**Frames.** 0 ready, weight right; 1 left lifts; 2 left swings; 3 left highest; 4 left swings down;
5 left heel down; 6 left plants, lowest; 7 weight to left; 8 right lifts; 9 right swings; 10 right
near highest; 11 right highest; 12 right swings down; 13 right heel down; 14 right plants; 15
settles toward frame 0.
**Output.** Raw pages as `art/reference/20261117-sprotel-bitcoin/final2x2/p2/walk/page-0-source.png`
to `page-3-source.png`, each with its `page-N-prompt.txt`. The importer writes the runtime pages
`art/generated/bosses/14-sprotel-bitcoin/p2/walk/page-0.png` to `page-3.png` (1024x1024, 2x2,
512 px cells) and `animation.json`.
**Accept when.** 16 distinct frames; same body scale as phase 2 idle (in a 512 runtime cell the
idle body spans about x 106 to 453, feet at y 494); feet stay on one baseline; pilot visible in all
16; loops at 10 fps without a pop.

**Code change (not made here, small).** Add `'walk'` to phase 2 in `BOSS` in
`tools/import-sprotel-assets.py` (the source folder is `WORK/'sprotel-p2-final/2x2/walk'`; it also
accepts the checked-in reference sources), run it to regenerate `sprotel-art.js`
(`ArcadeSprotelArt.phaseAnimations[1].walk`), `manifest.json`, `geometry.json` and `asset-qa.json`,
then run `python3 tools/verify-boss-assets.py --require-complete`.

### Row 5: Sprotel Bitcoin phase-transition clip

**For.** The five-second phase 1 to phase 2 transformation, in story mode and Machine Trials. All 13
other identities have one; without it the game falls back to the normal sheet
(`boss-transitions.js:97`).

**Spec from the repo.** `art/generated/bosses/14-sprotel-bitcoin/phase-transition.png`, RGBA, 100
frames in a 10x10 grid, cells 288 px tall and 400 (or 384) px wide, so 4000x2880 for 400 px cells
(`boss-transitions.js:3-20`). Each frame is shown for three presentation steps. The existing clips
have 100 distinct frames each (checked on clips 9, 12 and 13), probably from video. The first frame
must match the phase 1 idle pose and the last the phase 2 idle pose, so the origin offsets work.

**ChatGPT route (proposed).** 25 pages of 2x2 = 100 distinct frames, drawn at the same scale and
registration as the Sprotel boss pages (512 px cells, body centre x 50 %, feet at y 90 %). Then each
512 cell is scaled to 288x288 and centred in a 400x288 cell. Expect more frame-to-frame jitter than
a video-based clip; review it at game speed (20 frames a second).

**Attach.** Reference 1 `art/generated/bosses/14-sprotel-bitcoin/p1.png` (phase 1 idle: the start
pose); Reference 2 `art/generated/bosses/14-sprotel-bitcoin/p2/idle/page-0.png` (phase 2 idle: the
end pose); Reference 3 the style anchor. For pages 2 to 25, also attach the previous page.

#### 5-0 Reference sheet: mid-transformation T-pose, 1 image

```text
Reference 1 is our boss Sprotel Bitcoin, Phase 1. Reference 2 is the same boss after its upgrade, Phase 2. Reference 3 is the art-style anchor.

Make ONE square 1024x1024 character reference sheet showing the mecha HALFWAY through its transformation from Phase 1 into Phase 2, full body, in a T-POSE: arms held straight out to the sides, legs straight, FRONT VIEW facing the viewer. Show the Phase 1 parts (the big silver grasping hand, steel keg shoulders, cocktail service tray, beer-mug hand) and the Phase 2 parts half unfolded from open hatches (the cyan cocktail cannon arm, the triple snack barrel arm, the pretzel pod arm, the jukebox chest growing around the vinyl record, armoured shoulder launcher racks), with gold pipes and black/chrome hinges at every joint. Bahamas turquoise/yellow/black flag armour (#07A5D7, #47CED8, #FDE445, #120A0D), chrome #A19295, gold #E49840. The BLUE Santa pilot is clearly visible in the jukebox-arch cockpit: huge white teeth, red round nose, yellow eyes, red-and-white Santa hat, yellow shirt, brown harness, twin joysticks. Everything inside the image with at least 7 % flat magenta on every side.

Plain flat opaque HOT MAGENTA #FF00FF background. No text, no labels, no ground, no shadow.
```

**Output.** Reference only:
`art/reference/20261117-sprotel-bitcoin/phase-transition/reference-tpose-source.png` (proposed
folder). **Accept when.** Readable mix of both phases; pilot identity exact.

#### 5-1 Transition page 1 (frames 0-3), 1 image

Send this first, in a new chat, after the style lock:

```text
Use case: production arcade boss TRANSFORMATION animation PAGE. CRITICAL OUTPUT: EXACTLY TWO COLUMNS AND TWO ROWS = FOUR equal square cells on ONE square 1024x1024 image, 2x2 ONLY. Each cell one complete full-body drawing; four consecutive native animation frames read top-left, top-right, bottom-left, bottom-right. This is page 1 of 25 pages = 100 consecutive frames of ONE continuous 5-second transformation of our boss Sprotel Bitcoin from Phase 1 (Reference 1, the start pose) into Phase 2 (Reference 2, the end pose).
Rules for ALL 25 pages: the BLUE Santa pilot (huge white teeth, red round nose, yellow eyes, red-and-white Santa hat, yellow shirt, brown harness, twin joysticks) stays clearly visible in the jukebox-arch cockpit in EVERY frame. Bahamas turquoise/gold/black/chrome jukebox bartender mech (#07A5D7, #47CED8, #FDE445, #FAD321, #120A0D, #A19295, #E49840). Three-quarter front camera facing LEFT, fixed camera, same body scale as the references, common foot baseline at y=90 % of every cell, body centre x=50 %. Full body with all limbs, weapons, feet and hat inside every cell, at least 7 % flat magenta on all 4 sides. All background and holes perfectly flat opaque HOT MAGENTA #FF00FF. No text, numbers, grid lines, borders, ground, shadow, glow haze or gradient. No detached projectiles, no ghost trails, no extra characters. Every frame a genuinely new drawing, small smooth changes, no duplicates.
PAGE 1, frames 0, 1, 2, 3: Frame 0 is the Phase 1 idle pose of Reference 1 (big silver grasping hand on the left, cocktail tray, steel keg shoulders, beer mug in the right hand). Frames 1-3: the same Phase 1 mech settles its knees a little and the jukebox arch lights blink once; nothing has transformed yet.
```

#### 5-2 to 5-25 Transition pages 2 to 25, 24 images

Send each of these as the next message in the same chat, attaching the page before it. Each one
already restates the rules, so it can also start a fresh chat after the style lock (then attach
References 1 to 3 as well).

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 2 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 4, 5, 6, 7: the pilot grins and yanks both joysticks back; the jukebox arch lights chase faster; the knees bend slightly in anticipation.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 3 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 8, 9, 10, 11: the steel keg shoulders hiss: small hard-edged white pixel steam puffs from the taps; the armour seams light up gold, one seam more per frame.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 4 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 12, 13, 14, 15: the big silver grasping hand clenches into a fist and starts to retract toward its shoulder; the cocktail tray tilts upward.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 5 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 16, 17, 18, 19: the cocktail tray folds flat against the hip; the grasping-hand arm folds back against the body; the chest plates unlatch along glowing gold seams.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 6 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 20, 21, 22, 23: the chest plates slide outward; the vinyl record spins (rotate its label each frame) and begins to grow; the jukebox arch rises a little.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 7 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 24, 25, 26, 27: the torso extends a little taller; the cyan-and-gold jukebox chest frame widens around the larger vinyl record; the keg shoulders rotate toward the back.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 8 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 28, 29, 30, 31: armoured hatches open on both upper shoulders, revealing empty arm sockets with gold pipes and black/chrome hinges; the hatches open a little more each frame.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 9 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 32, 33, 34, 35: from the upper-left socket a folded cyan cocktail cannon arm begins to unfold, segment by segment.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 10 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 36, 37, 38, 39: the cyan cocktail cannon unfolds fully and locks in place, as in Reference 2; the triple snack barrel starts to rise out of the upper-right socket.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 11 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 40, 41, 42, 43: the triple snack barrel arm unfolds, its three barrels rotate into place and its hopper lights up; snacks stay inside the hopper.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 12 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 44, 45, 46, 47: the folded grasping-hand arm swings down to the lower-left and two armoured pod halves close around the hand, forming the pretzel pod.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 13 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 48, 49, 50, 51: the pretzel pod locks; on the lower right the beer-mug hand grows into the big foaming beer-mug fist of Reference 2, the foam swelling a little each frame.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 14 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 52, 53, 54, 55: the beer-mug fist locks; all four arms flex once in turn (upper-left, upper-right, lower-left, lower-right), one per frame.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 15 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 56, 57, 58, 59: armoured speaker-launcher racks rise behind both upper shoulders, hatches closed (the speakers stay hidden inside), turquoise and gold.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 16 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 60, 61, 62, 63: the launcher racks lock with a small jolt; the shoulder armour plates close over the old keg shoulders.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 17 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 64, 65, 66, 67: the leg armour re-plates: Bahamas-flag panels (turquoise, yellow, black triangle) slide down over the thighs and shins, one panel per frame.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 18 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 68, 69, 70, 71: the feet widen into the chunky Phase 2 feet with flag armour, the feet staying on the same baseline; the bar tray with drinks and popcorn slides out under the chest.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 19 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 72, 73, 74, 75: everything locks: the gold seams go dark one after another from the feet up; a ring of chase lights runs round the jukebox arch.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 20 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 76, 77, 78, 79: the pilot cheers, one fist raised then back on the joystick; the Santa hat bounces.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 21 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 80, 81, 82, 83: the whole four-armed mech flexes once: knees bend, all four arms pull in toward the body.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 22 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 84, 85, 86, 87: the mech rises out of the flex and swings all four arms out into a wide show-off pose; foam sloshes in the mug.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 23 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 88, 89, 90, 91: the arms come back in from the show-off pose toward the Phase 2 guard positions of Reference 2.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 24 of 25. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 92, 93, 94, 95: the mech settles toward the Phase 2 idle stance of Reference 2: knees ease, the cocktail cannon wrist tilts a few degrees, the beer foam settles.
```

```text
Continue the Sprotel Bitcoin Phase 1 to Phase 2 TRANSFORMATION, page 25 of 25, the last page. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; BLUE Santa pilot clearly visible in the cockpit every frame; facing LEFT, three-quarter front, identical camera, body scale, foot baseline (y=90 %) and body centre (x=50 %) as the attached previous page; at least 7 % flat magenta margin in every cell; flat opaque HOT MAGENTA #FF00FF background and holes; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
Frames 96, 97, 98, 99: the final settle. Frame 99 is the Phase 2 idle pose of Reference 2 (its top-left cell): same arms, same stance, same scale, same position.
```

**Frames.** 0-3 phase 1 idle; 4-7 pilot pulls levers; 8-11 steam, seams glow; 12-15 grasping hand
retracts; 16-19 tray folds, chest unlatches; 20-23 record grows; 24-27 chest widens; 28-31
shoulder hatches open; 32-39 cocktail cannon unfolds; 40-43 snack barrel; 44-47 pretzel pod; 48-55
beer-mug fist, arms flex; 56-63 launcher racks; 64-71 legs and feet re-plate, tray; 72-75 seams
lock; 76-79 pilot cheers; 80-87 flex and show-off; 88-99 settle into phase 2 idle.
**Output.** Keep raw pages as
`art/reference/20261117-sprotel-bitcoin/phase-transition/page-01-source.png` to `page-25-source.png`
(proposed) with their prompt files. Assemble: frame `i` = page `floor(i/4)+1`, cell `i%4`; key the
magenta; scale each 512 cell to 288x288 (non-integer: use a box filter, then snap alpha to 0 or 255);
centre it in a 400x288 cell; place cell `i` at column `i%10`, row `floor(i/10)`. Result:
`art/generated/bosses/14-sprotel-bitcoin/phase-transition.png`, 4000x2880 RGBA. The optimisation
handoff (`CLAUDE_HANDOFF_OPTIMIZATION.md`) proposes WebP copies of all transition clips; that is
optional and not done for the other 13 yet.
**Accept when.** 100 distinct frames; frame 0 overlays phase 1 idle frame 0 and frame 99 overlays
phase 2 idle frame 0 with no jump; pilot visible throughout; no cell content touches a cell edge.

**Code change (not made here).** Add `14:[400, <source scale>, [<P1 origin>], [<P2 origin>],
"<cache pin>"]` to `layouts` in `boss-transitions.js:3-18`. These numbers cannot be written in
advance. With the assembly above, the source scale should be 0.5625 (288/512) if the cells keep the
boss pages' registration, but confirm it. Measure the two origins by overlaying frame 0 and frame 99
on the phase 1 and phase 2 placements, as for the other 13 clips. The cache pin is the first 12 hex
digits of the PNG's SHA-256, like the existing entries.

### Row 6: Bitcoin Sheriff (Codebreak) phase 2 defeat

**For.** Story mode, Codebreak Ascent, end of the summit fight. At 0 HP a 115-tick wreck sequence
starts (`codebreak.js:335`, `:373`). Today the phase 2 sheet keeps drawing, fully opaque, and from
tick 25 the old mecha's yellow-and-red head (`art/codebreak/head.png`) flies off over it
(`codebreak.js:526-539`). That head belongs to the replaced design. Other bosses fade out instead
(`game.js:2903`); whether the Sheriff alone gets a defeat animation is a design call. The code-only
alternative is to fade the sheet and drop `head.png`.

**Spec (proposed; the repo has none).** 16 distinct frames in a 2048x2048 4x4 atlas with 512 px
cells, the same registration as `art/generated/bosses/12-codebreak-sproto3106/p2.png` (in each cell
the standing body spans about x 29 to 481, feet at y 500), facing left, pilot visible. At 115 ticks
that is about 7 ticks a frame.

**Look.** From `p2.png`: a red bipedal walker mecha (`#C5282D`, `#C22226`, dark `#8A1327`) with
navy-blue joints and under-armour (`#275397`, `#2D5A9A`, `#1B3E74`, steel `#546485`), a green glass
dome cockpit (`#36995D`, `#2A7350`), gold sheriff-star panels on both shoulders, a brass gatling
cannon (`#976E2D`) on the left arm pointing left, a long red crane arm over the top ending in a
steel-blue claw, a cylindrical cannon port on the right side, and yellow-gold leg armour with red
feet. The pilot: red skin and spiky red hair, pointed ears, big round yellow eyes, a wide toothy
grin, a dark sleeveless vest with a gold star badge and a yellow neckerchief, red gloves on the
joysticks.

**Attach.** Reference 1 `art/generated/bosses/12-codebreak-sproto3106/p2.png` (exact design and
registration; it is also the style anchor); for pages 1 to 3, Reference 2 the previous defeat page.

#### 6-0 Reference sheet: T-pose, 1 image

```text
Reference 1 is the exact approved design of our boss the Bitcoin Sheriff, Phase 2 (every cell shows the same mecha).

Make ONE square 1024x1024 character reference sheet of the SAME mecha, full body, in a T-POSE: the gatling-cannon arm held straight out to one side and the long crane-claw arm held straight out to the other side, both horizontal at shoulder height, legs straight, FRONT VIEW facing the viewer, symmetrical stance.
Preserve exactly: red armour (#C5282D, #C22226, shadow #8A1327) with navy-blue joints and under-armour (#275397, #2D5A9A, #1B3E74, steel #546485); green glass dome cockpit (#36995D, #2A7350) with the pilot clearly visible: red skin, spiky red hair, pointed ears, big round yellow eyes, wide toothy grin, dark sleeveless vest with a gold star badge and a yellow neckerchief, red gloves; gold sheriff-star panels on both shoulders; brass gatling cannon (#976E2D); steel-blue crane claw; yellow-gold leg armour and red feet. Everything inside the image with at least 7 % flat magenta on every side.

Plain flat opaque HOT MAGENTA #FF00FF background. No text, no labels, no ground, no shadow.
```

**Output.** Reference only:
`art/generated/bosses/12-codebreak-sproto3106/p2-defeat-source/reference-tpose-source.png`
(proposed). **Accept when.** Both arms straight out; pilot identity exact.

#### 6-1 Defeat page 0 (frames 0-3), 1 image

```text
Use case: production arcade boss DEFEAT animation PAGE. CRITICAL OUTPUT: EXACTLY TWO COLUMNS AND TWO ROWS = FOUR equal square cells on ONE square 1024x1024 image, 2x2 ONLY. Each cell one complete full-body drawing; four consecutive native animation frames read top-left, top-right, bottom-left, bottom-right. Reference 1 is the exact Bitcoin Sheriff Phase 2 design and its sprite registration: same three-quarter side camera facing LEFT (gatling cannon pointing LEFT), same body scale, same foot baseline at y=90 % of the cell, same body centre. Preserve the red walker mecha, navy joints, green glass dome, gold sheriff-star shoulder panels, brass gatling on the left arm, red crane arm with steel-blue claw, yellow-gold legs, red feet, and the pilot clearly visible in the dome in EVERY frame: red skin, spiky red hair, big round yellow eyes, toothy grin, dark vest with gold star, yellow neckerchief. Leave at least 7 % flat magenta on ALL 4 sides of every cell; every spark, shard and part stays inside the cell and within the horizontal extent of the standing mecha (from the gatling tip on the left to the rear armour on the right). All background and holes perfectly flat opaque HOT MAGENTA #FF00FF. No text, numbers, grid lines, borders, ground, shadow, glow haze or gradient. No projectiles, no extra characters. Four genuinely new sequential poses, no duplication. This is page 0 of a continuous 16-frame defeat across four 2x2 pages.
PAGE 0, frames 0, 1, 2, 3: HIT STAGGER. Frame 0: the Reference 1 idle stance at the moment of the fatal hit: a small hard-edged white-yellow impact spark on the chest. Frame 1: the whole mecha recoils backward (to the RIGHT, away from the player), the gatling barrel jerks up, the pilot's eyes go wide. Frame 2: the mecha leans further back on one leg, sparks (#FFE3A4, #FFB482) burst from the right shoulder joint, the crane claw snaps open. Frame 3: it rocks forward again, the gatling barrel droops toward the ground, a first small grey smoke puff (hard-edged pixel cluster) rises from the back.
```

#### 6-2 Defeat page 1 (frames 4-7), 1 image

```text
Continue the same Bitcoin Sheriff Phase 2 DEFEAT. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; facing LEFT; identical camera, body scale, foot baseline (y=90 %) and body centre as Reference 1 and the attached previous page; the red-skinned spiky-haired pilot clearly visible every frame; at least 7 % magenta margin, everything inside the standing mecha's horizontal extent; flat opaque HOT MAGENTA #FF00FF background; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
PAGE 1, frames 4, 5, 6, 7: SPARKING. Frame 4: crackling sparks along the arm joints, one gold sheriff-star panel pops loose. Frame 5: the star panel falls past the hip, armour plates on the chest buckle, smoke puffs grow (grey #8C8C96 and #50505A pixel clusters, hard edges). Frame 6: a spiderweb crack spreads across the green dome; the pilot ducks. Frame 7: the crane arm sags halfway down, its claw hanging limp; more cracks in the dome.
```

#### 6-3 Defeat page 2 (frames 8-11), 1 image

```text
Continue the same Bitcoin Sheriff Phase 2 DEFEAT. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; facing LEFT; identical camera, body scale, foot baseline (y=90 %) and body centre as Reference 1 and the attached previous page; the red-skinned spiky-haired pilot clearly visible every frame; at least 7 % magenta margin, everything inside the standing mecha's horizontal extent; flat opaque HOT MAGENTA #FF00FF background; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
PAGE 2, frames 8, 9, 10, 11: DOME BREAKS. Frame 8: the dome glass shatters into large green shards flying a short way outward, the pilot now exposed in his seat. Frame 9: shards falling, the pilot dazed with spiral eyes, his spiky hair singed and smoking. Frame 10: the gatling arm drops and its barrel hits the baseline; the crane arm falls across the back. Frame 11: the knees start to buckle, the whole body lower by a few pixels, last shards on the ground line.
```

#### 6-4 Defeat page 3 (frames 12-15), 1 image

```text
Continue the same Bitcoin Sheriff Phase 2 DEFEAT. Same rules: EXACTLY 2x2 = four equal square cells on one square 1024x1024 image, frames read top-left, top-right, bottom-left, bottom-right; facing LEFT; identical camera, body scale, foot baseline (y=90 %) and body centre as Reference 1 and the attached previous page; the red-skinned spiky-haired pilot clearly visible every frame; at least 7 % magenta margin, everything inside the standing mecha's horizontal extent; flat opaque HOT MAGENTA #FF00FF background; no text, grid lines, ground, shadow, glow haze, projectiles or extra characters; four genuinely new frames.
PAGE 3, frames 12, 13, 14, 15: COLLAPSE AND WRECK. Frame 12: the mecha drops to its knees on the baseline. Frame 13: the torso slumps forward, armour plates slide off. Frame 14: the body settles into a low wrecked heap on the baseline, legs folded under, gatling and crane arm lying beside it. Frame 15: the final still wreck with two small smoke wisps; the pilot sits in the broken open cockpit, dazed but grinning, still clearly visible.
```

**Frames.** 0 hit; 1 recoil back; 2 lean, shoulder sparks; 3 rock forward, smoke; 4 joint sparks,
star pops; 5 panel falls, armour buckles; 6 dome cracks; 7 crane sags; 8 dome shatters; 9 pilot
dazed; 10 gatling drops; 11 knees buckle; 12 kneels; 13 slumps; 14 heap; 15 still wreck.
**Output.** Keep the raw pages under
`art/generated/bosses/12-codebreak-sproto3106/p2-defeat-source/page-0-source.png` to
`page-3-source.png` (proposed) with prompt files. Pack page N into atlas row N, cells in reading
order: `art/generated/bosses/12-codebreak-sproto3106/p2-defeat.png` (2048x2048 RGBA) plus
`p2-defeat.json` and a provenance JSON. `tools/pack-boss-action-images.py` packs four 2x2 pages but
its row names are fixed (idle, attack-a, attack-b, attack-c) and it fits the crop to the frames' own
union. Either list the pages under those names in order and record that, or adapt the tool. Either
way, pin the scale and baseline to `p2.png` (feet at y 500 in the cell), so the defeat does not jump
in size from the last fight frame.
**Accept when.** Frame 0 overlays a `p2.png` idle cell; 16 distinct frames; nothing crosses a cell
edge; pilot visible in all 16; reads well at about 7 ticks a frame.

**Code change (not made here).** In `codebreak.js:526-539`, while `b.wreck` runs, draw defeat frame
`Math.min(15, Math.floor(b.wreck*16/115))` from the new atlas instead of the phase 2 sheet, and remove
the `head.png` fly-off. Add the atlas to the Codebreak entry in `boss-sheets.js`. Hitboxes are not
affected (defeat state). Re-run `verify-boss-assets.py`.

### Row 7: Jessica (`sproto1815`) idle breathe pose

**For.** Story mode, any ground level with Jessica. The idle alternates pose 0 and pose 1 every 23
ticks (`game.js:1383`), but `assets.js:19` maps pose 1 to `00.png`, so her idle never moves. An
unused `fighters/poses/sproto1815/01.png` shows her without the axe she holds in every other pose.

**Spec from the repo.** One 256x256 transparent PNG, anchor `[112,210]` (feet at y 210). Every
Sproto pose in the repo is about **128 px tall** in that canvas (top of the head at y 82, feet at
y 210; measured on all 14 pose pairs). Jessica's `00.png` spans x 74 to 185 with the axe. She faces
RIGHT. The other Sprotos' breathe frames differ from their guard frame by a few pixels only.

**Look.** From `00.png`: blue skin (`#5382DD`, `#4D7EDE`, shade `#3E64BC`), tall spiky yellow hair
and a yellow long-sleeved top (`#FDD738`, `#DFBC3A`, highlight `#FBE9A3`), red smile, belt and shoes
(`#AB232D`, `#9B0A29`), black leggings (`#3B3435`, `#1E223A`), dark outline (`#0E000C`), a long
wooden-shafted axe held diagonally with a red crescent blade and a steel spike at the top right.

**Attach.** Reference 1 `fighters/poses/sproto1815/00.png` (flatten onto magenta first, see 1.6);
Reference 2 `fighters/poses/sproto1815/06.png` or any of her other poses for the turnaround sheet;
Reference 3 the style anchor.

#### 7-0 Reference sheet: T-pose, 1 image

```text
Reference 1 and Reference 2 show our playable character Jessica. Reference 3 is the art-style anchor.

Make ONE square 1024x1024 character reference sheet of Jessica, full body, standing in a T-POSE: arms held straight out to the sides at shoulder height, palms down, legs straight and slightly apart, FRONT VIEW facing the viewer. Keep her cartoon proportions (big head, small body). Exact look: blue skin (#5382DD, shade #3E64BC), tall spiky yellow hair swept back (#FDD738, #DFBC3A, highlight #FBE9A3), friendly eyes, wide red smile (#AB232D), yellow long-sleeved top with a red belt, black leggings (#3B3435, #1E223A), red shoes (#9B0A29), dark outline #0E000C. Draw her axe separately, standing upright beside her on the right, not in her hands: a long wooden shaft with a red crescent blade and a steel top spike. Figure about 700 px tall, feet at y=900.

Plain flat opaque HOT MAGENTA #FF00FF background. No text, no labels, no ground, no shadow.
```

**Output.** Reference only: `fighters/poses/sproto1815/reference-tpose-source.png` is not loaded by
the game; keep it outside `fighters/` if you prefer (for example `art/reference/sproto1815/`).
**Accept when.** True T-pose, front view, colours match `00.png`.

#### 7-1 Breathe pose, 1 image

```text
Reference 1 is Jessica's guard pose (pose 0), a 256x256 sprite. Make the second frame of her two-frame idle "breathe" loop: the SAME pose, almost identical, with a small breathing change.

Make ONE square 1024x1024 image drawn at EXACTLY 4x the size of Reference 1, as if Reference 1 were scaled up 4 times with nearest-neighbour: every art pixel is a 4x4 block. Same position: her feet stand on y=840, the anchor between her feet is at x=448, the top of her hair is at y=328, and the axe spike tip is near x=740, y=330. Facing RIGHT, the same three-quarter view, the same guard stance with the axe held diagonally across her body, blade at the upper right.

Change ONLY these, by one or two art pixels (4 to 8 px at this scale): her chest and shoulders rise slightly (breathing in), both hands and the axe rise about 1 art pixel and the axe head tilts about 2 degrees, the hair spikes bob up 1 art pixel, the knees straighten very slightly. Keep the same feet, the same colours (blue skin #5382DD, yellow hair and top #FDD738, red #AB232D, black leggings #3B3435, outline #0E000C), the same outline weight and the same overall height. She MUST hold the axe.

Flat opaque HOT MAGENTA #FF00FF background. No text, no ground, no shadow, no second character.
```

**Frames.** Pose 1 only; it alternates with pose 0 every 23 ticks.
**Output.** Downscale 25 % nearest-neighbour to 256x256, key the magenta, and check the feet are at
y 210 with the anchor at x 112 and the head top at about y 82. Save as
`fighters/poses/sproto1815/01.png`, replacing the axe-less file (the audit says that is fine if the
new frame keeps the axe). Keep the 1024 source and prompt under `art/reference/sproto1815/`
(proposed).
**Accept when.** Overlaid on `00.png` the two differ only by a few pixels around the chest, hands,
axe and hair; same height; same palette; axe present; flipping between them at 23 ticks reads as
breathing, not jitter.

**Code change (not made here, 1 line).** `assets.js:19`: change pose `"1"` from
`fighters/poses/sproto1815/00.png` to `fighters/poses/sproto1815/01.png`. `qa/preload-baseline.json`
lists preloaded files and may need the new path.

## 3. What the repo does not specify

These are proposals in this doc, not repo facts. Confirm them before generating.

- Row 1: the pickup token design (teal-faced coin), and every clip's frame count, cell size, scale
  and duration. The repo names the clips only. The hit-area sign-off is still pending in all three
  manifests.
- Row 1c: generic hologram rig instead of a per-pilot drawing.
- Row 2: the whole Trials craft design, and whether it is wanted over reusing the story saucer.
- Rows 3a and 3b: file locations, the 2x and 4x drawing scales, the four debris variants and the
  two-frame shell pulse. The repo gives only the in-game sizes and states.
- Row 5: the ChatGPT route (25 pages) and the beat plan. The `layouts` origins, source scale and
  cache pin must be measured after assembly.
- Row 6: the whole defeat spec (16 frames, 4x4 atlas, file name), and whether a defeat animation is
  wanted at all.
- Rows 4 to 7: ChatGPT's own output size may not be exactly 1024; the tools accept any even square.
