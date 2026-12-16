# Sproto Arcade — Sound map (step C)

Generated from the sound-designer data (`docs/audio/prompts.json` holds every prompt; `audio/sound_manifest.json` is the machine-readable version). Event names are dot paths; implementers emit them from browser-only hooks (see `SOUND_QA.md` §3 and QA-4 §6). Scope `boot` preloads at start; `encounter:<id>` uses the stable level ids from `levels.js` (campaign order 1, 13, 2, 14, 3–12).

- **Buses:** music, ambience, sfx, ui (AUDIO_SPEC §3). Groups: player, enemy, boss, world, ui.
- **Variants:** sounds with variants > 1 ship as `<id>_01..0N` and round-robin without repeats; add the spec pitch/gain jitter on top.
- **Boss firing:** ids 1–13 key firing sounds by `(boss, phase, row)` — Story rows cycle A/B/C by move order (QA-4 §4.1), so never key by move name. Play `…_fire` when the sheet column turns 2 (or on each `releasePose` re-fire), `…_windup` at column 0 (tell start), `…_idle` loops while the boss is on screen. Sprotel plays on frame 8. Missiles/heavy row and density barrages use `…_barrage`.
- **Status:** `new` = generated with ElevenLabs `eleven_text_to_sound_v3` and processed into `audio/{ui,sfx,ambience}`. `pending` = prompt written but not generated yet: generation stopped on 2026-12-14 when the ElevenLabs workspace hit its daily generation limit (HTTP 429 `daily_generation_limit_reached`). Until a file exists, the engine must fall back to the existing synth voice (or stay silent), per AUDIO_SPEC §4. Music ids are owned by the music worker.

## UI

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `ui_move` | new | ui / ui | 1 |  | 40 / 3 | boot | `ui.menu.move`, `ui.stage.cycle`, `ui.tab` |  | 0.5 | Tiny menu cursor tick, single soft square-wave blip, very short and dry, close-mic |
| `ui_confirm` | new | ui / ui | 1 |  | 40 / 2 | boot | `ui.menu.confirm` |  | 0.5 | Arcade cabinet menu confirm, two quick rising square-wave chip blips, bright and clean, short tail, close-mic |
| `ui_back` | new | ui / ui | 1 |  | 40 / 2 | boot | `ui.menu.back`, `ui.panel.close` |  | 0.5 | Menu back cancel sound, two quick falling square-wave blips, soft and dry |
| `ui_pause` | new | ui / ui | 1 |  | 40 / 2 | boot | `ui.pause` |  | 0.6 | Game pause sound, descending three-note chip arpeggio with a soft filtered tape-stop whoosh |
| `ui_unpause` | new | ui / ui | 1 |  | 40 / 2 | boot | `ui.resume` |  | 0.6 | Game resume sound, ascending three-note chip arpeggio with a quick bright click |
| `ui_toggle` | new | ui / ui | 1 |  | 40 / 2 | boot | `ui.toggle`, `ui.mute`, `ui.fullscreen` |  | 0.5 | Chunky mechanical toggle switch click with a small electronic blip |
| `ui_adjust` | new | ui / ui | 1 |  | 40 / 2 | boot | `ui.menu.adjust`, `ui.volume.change` |  | 0.5 | Short volume knob step tick, soft pitched blip, dry |
| `ui_error` | new | ui / ui | 1 |  | 40 / 2 | boot | `ui.denied`, `ui.remap.refused`, `weapon.activate.refused` |  | 0.5 | Error buzzer, low double square-wave buzz, short and dull, denied |
| `ui_start_game` | new | ui / ui | 1 |  | 60 / 2 | boot | `ui.start`, `run.start` |  | 1.4 | Arcade coin dropping into a coin slot with a metallic clink, followed by a bright rising credit jingle |
| `ui_menu_open` | new | ui / ui | 1 |  | 40 / 2 | boot | `ui.panel.open`, `ui.menu.open` |  | 0.6 | Menu panel opening, quick soft whoosh with a rising chip blip |
| `ui_remap_listen` | new | ui / ui | 1 |  | 40 / 2 | boot | `ui.remap.listen` |  | 0.6 | Waiting for input prompt, soft pulsing double beep, gentle |
| `ui_remap_bound` | new | ui / ui | 1 |  | 40 / 2 | boot | `ui.remap.bound` |  | 0.5 | Key assigned confirmation, crisp latch click and high blip |
| `ui_toast` | new | ui / ui | 1 |  | 40 / 2 | boot | `ui.toast` |  | 0.5 | Small notification pop, soft bubbly blip |
| `ui_dialogue_line` | new | ui / ui | 1 |  | 40 / 2 | boot | `story.dialogue.line` |  | 0.5 | Soft text box appearing, gentle low electronic murmur blip, warm and muted |
| `ui_dialogue_open` | new | ui / ui | 1 |  | 40 / 2 | boot | `story.dialogue.open`, `story.dialogue.skip` |  | 0.8 | Old CRT screen flicking on, short static crackle and low hum blip |
| `ui_rank_reveal` | new | ui / ui | 1 |  | 40 / 2 | boot | `rank.reveal` |  | 0.9 | Rank stamp reveal, heavy rubber stamp thunk with a bright chime |
| `ui_tickets` | new | ui / ui | 1 |  | 40 / 2 | boot | `tickets.paid` |  | 1 | Arcade prize tickets spitting out of a machine, rapid paper feed clicks and a coin jingle |
| `ui_cue` | new | ui / ui | 1 |  | 40 / 2 | boot | `hud.cue.change` |  | 0.5 | Short HUD prompt blip, single clean mid sine-square beep |
| `ui_cue_urgent` | new | ui / ui | 1 |  | 70 / 2 | boot | `hud.cue.urgent` |  | 0.6 | Urgent HUD warning, fast double high beep, alert |
| `ui_coop_join` | new | ui / ui | 1 |  | 40 / 2 | boot | `coop.lobby.partner_joined`, `coop.lobby.ready` |  | 0.7 | Player two joined chime, two bright ascending chip notes |
| `ui_coop_go` | new | ui / ui | 1 |  | 40 / 2 | boot | `coop.lobby.go` |  | 1 | Co-op launch chime, energetic rising four-note chip flourish |
| `ui_coop_disconnect` | new | ui / ui | 1 |  | 40 / 2 | boot | `coop.partner.disconnect`, `coop.partner.lost`, `coop.partner.stall` |  | 0.8 | Connection lost sound, descending detuned chip notes with a static crackle |
| `ui_select_sproto` | new | ui / ui | 1 |  | 40 / 2 | boot | `ui.sproto.select` |  | 0.6 | Character select, punchy chip blip with a little springy pop |
| `ui_attract_tick` | new | ui / ui | 1 |  | 40 / 2 | boot | `ui.title.attract` |  | 0.5 | Very soft arcade marquee tick, faint electronic click |

## Player

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sfx_player_fire` | new (partial takes) | sfx / player | 3 |  | 80 / 6 | boot | `player.fire` | `500:250` | 0.5 | Small blaster spark shot, quick bright zap with a tiny crackle, very short |
| `sfx_player_fire_laser` | new (partial takes) | sfx / player | 3 |  | 80 / 6 | boot | `player.fire.flight`, `player.fire.codebreak` |  | 0.5 | Small green laser pew, clean sci-fi zap, very short and light |
| `sfx_player_missile_fire` | new (partial takes) | sfx / player | 2 |  | 80 / 4 | boot | `player.missile.fire` | `590:860` | 0.8 | Small homing missile launch, quick ignition pop and hissing whoosh |
| `sfx_player_redlaser_fire` | new | sfx / player | 1 |  | 80 / 4 | boot | `player.redlaser.fire`, `player.beam.fire` | `215:560` | 1 | Red arm laser cannon deploying and firing, servo click then thick buzzing laser blast |
| `sfx_player_torpedo_fire` | new | sfx / player | 1 |  | 80 / 4 | boot | `player.torpedo.fire` | `215:560 (isNaval)` | 1 | Speedboat torpedo tubes firing three torpedoes, pneumatic thunks and bubbly water whoosh |
| `sfx_player_bomb_throw` | new | sfx / player | 1 |  | 80 / 4 | boot | `player.bomb.throw` | `260:430` | 0.6 | Small bomb lobbed, quick throwing whoosh with a light metallic rattle |
| `sfx_player_beachball_launch` | new | sfx / player | 1 |  | 80 / 4 | boot | `player.heavy.fire`, `player.ball.fire` | `260:630` | 0.8 | Bouncy ball launcher, rubbery pop and springy boing whoosh |
| `sfx_player_watermine_launch` | new | sfx / player | 1 |  | 80 / 4 | boot | `player.watermine.fire` | `260:630 (isNaval)` | 0.8 | Water mine dropped off a boat, heavy plop with bubbly splash |
| `sfx_player_bomb_explode` | new (partial takes) | sfx / player | 3 |  | 80 / 4 | boot | `player.bomb.explode`, `mine.blast` | `170:72` | 1 | Small bomb explosion, punchy crunchy boom with debris crackle |
| `sfx_player_projectile_bounce` | new (partial takes) | sfx / player | 2 |  | 80 / 4 | boot | `player.projectile.bounce` |  | 0.5 | Rubber ball bouncing on a hard floor, single springy boing thud |
| `sfx_player_jump` | new (partial takes) | sfx / player | 2 |  | 80 / 4 | boot | `player.jump` | `195:400` | 0.5 | Small character jump, springy rising boing whoosh, quick and light, close-mic |
| `sfx_player_jump_air` | new | sfx / player | 1 |  | 80 / 4 | boot | `player.jump.air` |  | 0.5 | Mid-air double jump, airy puff with a bright rising chirp |
| `sfx_player_land` | new (partial takes) | sfx / player | 3 |  | 80 / 4 | boot | `player.land` |  | 0.5 | Small character landing on a hard floor, soft thud with a light scuff |
| `sfx_player_footstep` | new (partial takes) | sfx / player | 3 |  | 80 / 2 | boot | `player.footstep` |  | 0.5 | Single light footstep on a hard floor, soft rubber sole tap, very short |
| `sfx_player_crouch` | new | sfx / player | 1 |  | 80 / 4 | boot | `player.crouch` |  | 0.5 | Quick crouch, soft cloth rustle and small thump |
| `sfx_player_dash` | new (partial takes) | sfx / player | 2 |  | 80 / 4 | boot | `player.dash` | `470:155` | 0.6 | Fast dash burst, sharp airy whoosh with a quick energy zip |
| `sfx_player_dash_vehicle` | new | sfx / player | 1 |  | 80 / 4 | boot | `player.dash.vehicle` | `470:155 (moveSaucer)` | 0.7 | Vehicle boost dash, short jet thruster blast with rushing air |
| `sfx_player_dash_ready` | new | sfx / player | 1 |  | 80 / 4 | boot | `player.dash.ready` |  | 0.5 | Ability recharged ping, small bright two-tone chime |
| `sfx_player_dash_evade` | new | sfx / player | 1 |  | 85 / 4 | boot | `player.dash.evade`, `player.counter.dash` |  | 0.6 | Perfect dodge, quick phasing whoosh with a shimmering reverse swell |
| `sfx_player_shield_up` | new | sfx / player | 1 |  | 80 / 4 | boot | `player.shield.up` | `480:850` | 0.8 | Energy shield activating, bright shimmering hum swell with a crisp crackle |
| `sfx_player_shield_block` | new (partial takes) | sfx / player | 2 |  | 85 / 4 | boot | `player.shield.block`, `player.counter.shield` |  | 0.6 | Energy shield blocking a hit, sharp electric deflect zing with a bassy thump |
| `sfx_player_shield_end` | new | sfx / player | 1 |  | 80 / 4 | boot | `player.shield.end` |  | 0.5 | Energy shield fading out, short descending shimmer |
| `sfx_player_shield_ready` | new | sfx / player | 1 |  | 80 / 4 | boot | `player.shield.ready` |  | 0.5 | Shield recharged, soft glassy ping |
| `sfx_player_hit` | new (partial takes) | sfx / player | 3 |  | 88 / 4 | boot | `player.hit` | `135:47` | 0.6 | Small character taking damage, crunchy electric hit with a short pained digital squelch |
| `sfx_player_hit_god` | new | sfx / player | 1 |  | 80 / 4 | boot | `player.hit.god` |  | 0.5 | Muted dull thud with a soft invulnerable ping |
| `sfx_player_death` | new | sfx / player | 1 |  | 95 / 1 | boot | `player.death`, `coop.seat.down` |  | 1.5 | Player knocked out, crunchy impact followed by a descending glitchy power-down whine |
| `sfx_player_fall` | new | sfx / player | 1 |  | 95 / 1 | boot | `player.fall` |  | 1.2 | Falling into a pit, long descending whistle fading away |
| `sfx_player_revive` | new | sfx / player | 1 |  | 80 / 4 | boot | `coop.revive` | `520:880` | 1.2 | Teammate revived, rising sparkling energy swell with a bright chime |
| `sfx_coop_revive_progress` | new | sfx / player | 1 |  | 80 / 4 | boot | `coop.revive.progress` |  | 0.5 | Soft charging tick, gentle rising electronic blip |
| `sfx_player_speedboat_engine` | new | sfx / player | 1 | yes | 80 / 1 | encounter:1 | `player.vehicle.speedboat` |  | 6 | Small outboard speedboat engine running steadily, buzzing motor drone with water spray and hull slap, constant |
| `sfx_player_boat_splash` | new (partial takes) | sfx / player | 2 |  | 80 / 4 | encounter:1 | `player.land.naval`, `player.boat.wake` |  | 0.8 | Speedboat hull slapping down on water, big splash with spray |
| `sfx_player_ufo_engine` | new | sfx / player | 1 | yes | 80 / 1 | combat | `player.vehicle.ufo` |  | 6 | Small flying saucer hovering, warbling sci-fi hum with a soft pulsing oscillation, constant |
| `sfx_player_jet_engine` | new | sfx / player | 1 | yes | 80 / 1 | encounter:7 | `player.vehicle.jet` |  | 6 | Small jet fighter cruising, steady turbine whine and air rush, constant |
| `sfx_player_lowhealth_heartbeat` | existing (shared pack) | sfx / player | 1 | yes | 90 / 1 | boot | `hud.lowhealth` |  | 4 | Heavy slow heartbeat, two deep thumping beats repeating, tense, dry |
| `sfx_weapon_pickup_spawn` | new | sfx / player | 1 |  | 80 / 4 | boot | `weapon.pickup.spawn` |  | 0.8 | Weapon crate materializing, rising digital shimmer with a soft thump |
| `sfx_weapon_pickup_collect` | new (partial takes) | sfx / player | 2 |  | 80 / 4 | boot | `weapon.pickup.collect`, `weapon.switch` |  | 0.8 | Picking up a weapon, chunky mechanical reload clack with a bright chip chime |
| `sfx_weapon_empty` | new | sfx / player | 1 |  | 80 / 4 | boot | `weapon.empty` |  | 0.5 | Weapon out of ammo, dry hollow click click |
| `sfx_weapon_prism_rail_fire` | new (partial takes) | sfx / player | 2 |  | 80 / 4 | boot | `weapon.prism-rail.fire` |  | 1 | Railgun firing a prism beam, charged electric snap into a piercing glassy beam crack |
| `sfx_weapon_prism_rail_hit` | new (partial takes) | sfx / player | 2 |  | 80 / 4 | boot | `weapon.prism-rail.hit` |  | 0.6 | Piercing beam passing through a target, sharp crystalline zing |
| `sfx_weapon_ricochet_mine_fire` | new | sfx / player | 1 |  | 80 / 4 | boot | `weapon.ricochet-mine.fire` |  | 0.7 | Mine launcher, hollow metallic thunk with spinning whirr |
| `sfx_weapon_ricochet_mine_bounce` | new (partial takes) | sfx / player | 2 |  | 80 / 4 | boot | `weapon.ricochet-mine.bounce` |  | 0.5 | Metal mine ricocheting off a wall, sharp clank ping |
| `sfx_weapon_ricochet_mine_blast` | new (partial takes) | sfx / player | 2 |  | 80 / 4 | boot | `weapon.ricochet-mine.blast` |  | 1 | Mine detonating, punchy metallic explosion with shrapnel rattle |
| `sfx_weapon_echo_decoy_deploy` | new | sfx / player | 1 |  | 80 / 4 | boot | `weapon.echo-decoy.deploy` |  | 1 | Hologram decoy deploying, wobbling echo whoosh with a digital stutter |
| `sfx_weapon_echo_decoy_lure` | new | sfx / player | 1 |  | 80 / 4 | boot | `weapon.echo-decoy.lure` |  | 1 | Decoy drawing fire, glitchy echoing chirp with a reverse swell then pop |
| `sfx_pickup_heart_spawn` | new | sfx / player | 1 |  | 75 / 4 | boot | `pickup.heart.spawn` |  | 0.8 | Health heart appearing, soft magical sparkle pop with a warm chime |
| `sfx_pickup_shield_spawn` | new | sfx / player | 1 |  | 75 / 4 | boot | `pickup.shield.spawn` |  | 0.8 | Shield power-up appearing, glassy shimmer pop with a metallic chime |
| `sfx_pickup_heart_collect` | new (partial takes) | sfx / player | 2 |  | 85 / 4 | boot | `pickup.heart.collect` |  | 0.8 | Collecting a health heart, warm rising three-note chip arpeggio with sparkle |
| `sfx_pickup_shield_collect` | new (partial takes) | sfx / player | 2 |  | 85 / 4 | boot | `pickup.shield.collect` |  | 0.9 | Collecting a shield power-up, bright electric shimmer swell and crisp lock-on chime |
| `sfx_pickup_expire_warning` | new | sfx / player | 1 |  | 80 / 2 | boot | `pickup.heart.expire_warning`, `pickup.shield.expire_warning` |  | 0.5 | Soft blinking warning tick, quiet high blip |
| `sfx_pickup_expire` | new | sfx / player | 1 |  | 80 / 4 | boot | `pickup.heart.expire`, `pickup.shield.expire` |  | 0.6 | Power-up vanishing, quick descending fizzle poof |
| `sfx_pickup_shield_absorb` | new | sfx / player | 1 |  | 88 / 4 | boot | `pickup.shield.absorb` |  | 0.8 | Bubble shield shattering after absorbing a hit, glassy energy burst and crackle |
| `sfx_pickup_shield_timeout` | new | sfx / player | 1 |  | 80 / 4 | boot | `pickup.shield.timeout` |  | 0.7 | Bubble shield running out, wobbling descending hum that pops softly |
| `sfx_phase_refill` | new | sfx / player | 1 |  | 80 / 4 | boot | `phase.refill` |  | 1.2 | Health fully restored, rapid ascending chip arpeggio of five notes with sparkle |

## Stingers

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sting_boss_intro` | pending | music / world | 1 |  | 95 / 1 | boot | `boss.intro` |  | 3.5 | Short dramatic boss intro sting, low brass-like synth stab with timpani hit and a rising chiptune arpeggio, clear ending |
| `sting_level_start` | pending | music / world | 1 |  | 95 / 1 | boot | `level.start` |  | 2.5 | Arcade round start jingle, punchy chiptune ready-go flourish, clear ending |
| `sting_victory` | pending | music / world | 1 |  | 95 / 1 | boot | `level.clear`, `boss.victory` |  | 4 | Triumphant retro fanfare, ascending chiptune brass-like synth melody with a drum fill, clear ending |
| `sting_defeat` | pending | music / world | 1 |  | 95 / 1 | boot | `player.knockout`, `level.lost` |  | 3.5 | Sad descending chiptune melody slowing down, game over feel, clear ending |
| `sting_retry` | pending | music / world | 1 |  | 95 / 1 | boot | `retry.phase` |  | 2 | Quick determined chiptune jingle, three rising notes, ready to go again, clear ending |
| `sting_new_record` | pending | music / world | 1 |  | 95 / 1 | boot | `record.new` |  | 3 | Celebratory chiptune jingle, sparkly fast arpeggio with a bell, new high score, clear ending |
| `sting_unlock` | pending | music / world | 1 |  | 95 / 1 | boot | `unlock.sproto` |  | 3 | Magical unlock jingle, shimmering chiptune arpeggio with chimes, clear ending |
| `sting_relic` | pending | music / world | 1 |  | 95 / 1 | boot | `unlock.relic` |  | 2.5 | Item get jingle, short bright chiptune flourish, clear ending |
| `sting_campaign_end` | pending | music / world | 1 |  | 95 / 1 | boot | `campaign.won` |  | 6 | Grand final victory fanfare, full chiptune band with brass-like synth leads, drum roll and cymbal swell, big clear ending |
| `sting_opening` | pending | music / world | 1 |  | 95 / 1 | boot | `story.opening` |  | 4 | Ominous arcade cabinet power-on, deep electrical hum, coin drop clink and an eerie detuned synth chord swell, clear ending |
| `sfx_phase_riser` | existing (shared pack) | sfx / boss | 1 |  | 95 / 1 | boot | `phase.shift.start` | `STAGE_BLAST (155+23L:37+12L, muted)` | 5 | Long rising tension riser, building noise sweep with accelerating pulses and a climbing pitch, ends abruptly at its peak |
| `sfx_phase_hit` | existing (shared pack) | sfx / boss | 1 |  | 95 / 1 | boot | `phase.two.start` |  | 2 | Huge impact hit, deep boom with metallic crash and a short reverb tail |
| `sfx_boss_intro_impact` | existing (shared pack) | sfx / boss | 1 |  | 95 / 1 | boot | `boss.intro.impact` |  | 2 | Deep cinematic impact boom with a long metallic resonance |
| `sfx_barrage_warning` | pending | sfx / world | 1 |  | 95 / 1 | boot | `hud.barrage.warning`, `barrage.start` |  | 1.5 | Missile alarm klaxon, two-tone warning blare repeated twice |
| `sfx_barrage_clear` | pending | ui / ui | 1 |  | 60 / 1 | boot | `hud.barrage.end`, `barrage.end` |  | 1 | All clear chime, two descending relief tones, soft |

## Boss common

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sfx_boss_hit_open` | new (partial takes) | sfx / boss | 3 |  | 90 / 4 | combat | `boss.hit`, `target.hit` |  | 0.5 | Shot hitting an exposed robot core, punchy meaty electric impact with crunch |
| `sfx_boss_hit_armor` | new (partial takes) | sfx / boss | 3 |  | 90 / 4 | combat | `boss.hit.blocked`, `boss.hit.armor`, `shot.deflect`, `target.deflect` |  | 0.5 | Bullet deflecting off heavy armor plating, sharp metallic ping ricochet |
| `sfx_boss_hit_weak` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | combat | `boss.hit.weak` | `750:970` | 0.7 | Critical weak point hit, bright crunchy impact with a high chime ding |
| `sfx_boss_hit_heavy` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | combat | `boss.hit.missile`, `boss.hit.laser`, `boss.hit.heavy` |  | 0.9 | Heavy missile impact on a metal machine, chunky explosive thud with clang |
| `sfx_boss_exposed` | new | sfx / boss | 1 |  | 90 / 3 | combat | `hud.exposed`, `boss.exposed` |  | 1 | Armor plates sliding open with a hiss and a rising alert chime |
| `sfx_boss_quake` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | combat | `boss.quake`, `boss.sweep.boulder` | `102:42` | 1 | Heavy boulders crashing onto a stone floor, deep rumbling impact |
| `sfx_boss_drop_slam` | new | sfx / boss | 1 |  | 90 / 3 | combat | `boss.drop.slam` | `97:38` | 1.2 | Huge machine slamming onto the ground, massive deep thud with debris |
| `sfx_boss_rift_column` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | combat | `boss.rift.column` | `380:65` | 0.9 | Dimensional rift column bursting from the floor, warping zap with whoosh |
| `sfx_boss_eruption_column` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | combat | `boss.eruption.column` | `138:65` | 0.9 | Ground column erupting, rocky burst with rumble |
| `sfx_boss_mecha_rocket` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | combat | `boss.mecha.rocket` | `190:68` | 0.7 | Small side rocket launching from a mecha, quick ignition hiss and whoosh |
| `sfx_boss_shield_pulse` | new | sfx / boss | 1 |  | 90 / 3 | combat | `boss.shieldPulse` | `230:44` | 1.4 | Massive energy shockwave pulse, deep bassy whoom with electric crackle |
| `sfx_boss_ceiling_sweep` | new | sfx / boss | 1 |  | 90 / 3 | combat | `boss.ceilingSweep` | `300:62 (fallback; per-boss specials below)` | 1.6 | Wide energy wave sweeping across a room, rushing roar with a sizzling edge |
| `sfx_boss_rush_charge` | new | sfx / boss | 1 |  | 90 / 3 | combat | `boss.rush` |  | 1.2 | Heavy machine charging forward, revving engine with stomping metal thuds |
| `sfx_boss_slow_missile` | new | sfx / boss | 1 |  | 90 / 3 | combat | `boss.slowMissile.launch` |  | 1.2 | Slow heavy missile launch, deep thump and low rumbling rocket burn |
| `sfx_boss_pressure_shot` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | combat | `boss.pressure.fire` |  | 0.8 | Pressurized blast from a vent, hissing whump |
| `sfx_boss_arena_hazard_generic` | new | sfx / boss | 1 |  | 90 / 3 | combat | `boss.arenaHazard.fire` | `(380+35L):140` | 0.8 | Arena trap firing a projectile, mechanical clack and energy zap |
| `sfx_boss_final_blow` | new | sfx / boss | 1 |  | 100 / 1 | combat | `boss.finalBlow` |  | 1 | Single massive impact hit, crunchy bass slam with short reverb |
| `sfx_boss_death_pop` | new (partial takes) | sfx / boss | 3 |  | 90 / 3 | combat | `boss.death.pop` |  | 0.6 | Small chained explosion on a damaged machine, crackly pop with sparks |
| `sfx_boss_death_explosion` | new | sfx / boss | 1 |  | 100 / 1 | combat | `boss.defeat`, `boss.death.explode` | `235:900` | 3 | Giant robot exploding, huge deep explosion with metal debris and a long rumble |
| `sfx_boss_death_debris` | new | sfx / boss | 1 |  | 90 / 1 | combat | `boss.death.debris` |  | 2 | Metal debris raining down and clattering on the floor, sparks fizzing |
| `sfx_boss_death_powerdown` | new | sfx / boss | 1 |  | 90 / 1 | combat | `boss.death.powerdown` |  | 1.5 | Large machine powering down, descending electric whine and sputter |
| `sfx_impact_water` | new (partial takes) | sfx / enemy | 2 |  | 70 / 4 | combat | `projectile.impact.water` |  | 0.6 | Water projectile splashing on a hard floor, wet slap and spray |
| `sfx_impact_energy` | new (partial takes) | sfx / enemy | 2 |  | 70 / 4 | combat | `projectile.impact.energy` |  | 0.6 | Energy bolt hitting a wall, crackling zap burst |
| `sfx_impact_glass` | new (partial takes) | sfx / enemy | 2 |  | 70 / 4 | combat | `projectile.impact.glass` |  | 0.6 | Crystal shard shattering on impact, bright glass crack |
| `sfx_impact_sludge` | new (partial takes) | sfx / enemy | 2 |  | 70 / 4 | combat | `projectile.impact.sludge` |  | 0.6 | Sludge glob splatting on the ground, thick wet splat |
| `sfx_impact_metal` | new (partial takes) | sfx / enemy | 2 |  | 70 / 4 | combat | `projectile.impact.metal` |  | 0.6 | Metal scrap projectile clanging on the floor, sharp clank and rattle |
| `sfx_impact_fire` | new (partial takes) | sfx / enemy | 2 |  | 70 / 4 | combat | `projectile.impact.fire` |  | 0.6 | Fireball impact, whooshing flame burst and crackle |
| `sfx_impact_ink` | new (partial takes) | sfx / enemy | 2 |  | 70 / 4 | combat | `projectile.impact.ink` |  | 0.6 | Paint ball splattering against a wall, wet gloppy splat |
| `sfx_impact_drink` | new (partial takes) | sfx / enemy | 2 |  | 70 / 4 | combat | `projectile.impact.drink` |  | 0.6 | Glass bottle smashing, glass shatter and beer splash |
| `sfx_impact_organic` | new (partial takes) | sfx / enemy | 2 |  | 70 / 4 | combat | `projectile.impact.organic` |  | 0.6 | Egg pod bursting on impact, wet squelch and shell crunch |
| `sfx_impact_explosive` | new (partial takes) | sfx / enemy | 2 |  | 70 / 4 | combat | `projectile.impact.explosive` |  | 0.6 | Small missile hitting the ground, punchy explosion |

## Boss: Tidebreak Marina · Fat Head Dave

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sfx_boss_marina_p1_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:1 | `boss.marina.p1.A.fire` |  | 0.8 | Breakwater Tug, row A: cyan seawater teardrop (bow water cannon) — Pressurized water cannon blast, thick wet whoosh with splashy spit and a short hiss |
| `sfx_boss_marina_p1_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:1 | `boss.marina.p1.B.fire` |  | 0.8 | Breakwater Tug, row B: spiralling water spear (winch lance) — Winch cable whirr into a spiralling water jet launch, twisting hiss with a metallic ratchet click |
| `sfx_boss_marina_p1_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:1 | `boss.marina.p1.C.fire` |  | 1 | Breakwater Tug, row C: foamy wake crescent (surge pump) — Surge pump heave, low wet thump launching a foamy wave, frothy splash tail |
| `sfx_boss_marina_p1_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:1 | `boss.marina.p1.A.windup`, `boss.marina.p1.B.windup`, `boss.marina.p1.C.windup` |  | 1.2 | Breakwater Tug tell (shared by rows A/B/C) — Tugboat diesel revving up, piston clunk and building steam pressure hiss |
| `sfx_boss_marina_p1_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:1 | `boss.marina.p1.idle` |  | 8 | Breakwater Tug idle/engine loop — Tugboat diesel engine idling on water, steady chugging rhythm with hull water lapping |
| `sfx_boss_marina_p2_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:1 | `boss.marina.p2.A.fire` |  | 0.8 | Dry Dock Press, row A: twin high-pressure water lances — Twin high-pressure water jets firing together, sharp hydraulic burst with hissing spray |
| `sfx_boss_marina_p2_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:1 | `boss.marina.p2.B.fire` |  | 0.8 | Dry Dock Press, row B: steam mortar shell — Steam mortar launch, hollow metal tube thoomp with a steam whistle burst |
| `sfx_boss_marina_p2_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:1 | `boss.marina.p2.C.fire` |  | 1 | Dry Dock Press, row C: foamy water fan — Wide fan of water spray bursting from nozzles, broad splashy hiss |
| `sfx_boss_marina_p2_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:1 | `boss.marina.p2.A.windup`, `boss.marina.p2.B.windup`, `boss.marina.p2.C.windup` |  | 1.2 | Dry Dock Press tell (shared by rows A/B/C) — Hydraulic press building pressure, groaning metal, valves clanking, rising steam hiss |
| `sfx_boss_marina_p2_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:1 | `boss.marina.p2.idle` |  | 8 | Dry Dock Press idle/engine loop — Heavy hydraulic dock press idling, slow pumping thrum with steam leaks and metal creaks |
| `sfx_boss_marina_intro` | new | sfx / boss | 1 |  | 95 / 1 | encounter:1 | `boss.marina.intro` |  | 2.5 | boss arrival, layered under sting_boss_intro — Big tugboat horn blast followed by a diesel engine revving and a heavy wave crash |
| `sfx_boss_marina_transform` | new | sfx / boss | 1 |  | 95 / 1 | encounter:1 | `boss.marina.transform` |  | 4.5 | phase-change clip (5 s) — Tugboat transforming into a giant hydraulic press, grinding gears, metal plates clanking and locking, steam blasts, final deep pneumatic slam |
| `sfx_boss_marina_barrage` | new (partial takes) | sfx / boss | 2 |  | 90 / 4 | encounter:1 | `boss.marina.barrage.fire`, `boss.marina.heavy.fire` |  | 1 | density barrage / heavy row: waterjet torpedo — Waterjet torpedo launching from a tube, compressed air pop and bubbling whoosh |
| `sfx_boss_marina_sweep` | new | sfx / boss | 1 |  | 90 / 1 | encounter:1 | `boss.marina.ceilingSweep` |  | 2 | ceiling-sweep special "Breakwater Broadside" — Broadside of water cannons firing in a rolling sequence of booms, ending in a huge wave crash |
| `sfx_boss_marina_steam_vent` | new | sfx / boss | 1 |  | 90 / 3 | encounter:1 | `boss.marina.vent.open` |  | 1 | Steam vent valve bursting open, loud pressurized hiss with a metal clank |
| `sfx_boss_marina_vault_beam` | new | sfx / boss | 1 |  | 90 / 3 | encounter:1 | `boss.marina.p2.arenaHazard`, `arena.vaultBeam` | `570:130` | 1.5 | Deck cannon laser, charged electric zap into a sustained buzzing beam |

## Boss: Red Kev's Gallery · Redkev

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sfx_boss_redkev_p1_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:13 | `boss.redkev.p1.A.fire` |  | 0.8 | Red Interceptor, row A: red cannon-plasma capsule (twin forward cannons) — Twin plasma cannons firing, hot crackling energy pops with a short electric sizzle |
| `sfx_boss_redkev_p1_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:13 | `boss.redkev.p1.B.fire` |  | 0.8 | Red Interceptor, row B: long red ember-beam lance (reactor beam) — Reactor ember beam lance, searing laser zap with crackling embers |
| `sfx_boss_redkev_p1_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:13 | `boss.redkev.p1.C.fire` |  | 1 | Red Interceptor, row C: broad red spiky explosive orb (lower launcher) — Heavy energy orb launcher, deep throbbing whump with spiky electrical crackle |
| `sfx_boss_redkev_p1_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:13 | `boss.redkev.p1.A.windup`, `boss.redkev.p1.B.windup`, `boss.redkev.p1.C.windup` |  | 1.2 | Red Interceptor tell (shared by rows A/B/C) — Small spaceship reactor spooling up, rising sci-fi whine with a pulsing alarm throb |
| `sfx_boss_redkev_p1_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:13 | `boss.redkev.p1.idle` |  | 8 | Red Interceptor idle/engine loop — Small sci-fi interceptor spaceship hovering, smooth jet hum with a pulsing reactor throb |
| `sfx_boss_redkev_p2_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:13 | `boss.redkev.p2.A.fire` |  | 0.8 | Red Siege Cruiser (paint shots), row A: twin red plasma cannons / paint shot — Heavy twin plasma cannon volley with a wet paint splat, thick energy boom |
| `sfx_boss_redkev_p2_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:13 | `boss.redkev.p2.B.fire` |  | 0.8 | Red Siege Cruiser (paint shots), row B: dorsal red torpedo pods — Torpedo pod launch, pneumatic thunk and rocket ignition hiss |
| `sfx_boss_redkev_p2_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:13 | `boss.redkev.p2.C.fire` |  | 1 | Red Siege Cruiser (paint shots), row C: golden-core red energy mortar — Energy mortar lob, deep hollow thoomp with bubbling plasma gurgle |
| `sfx_boss_redkev_p2_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:13 | `boss.redkev.p2.A.windup`, `boss.redkev.p2.B.windup`, `boss.redkev.p2.C.windup` |  | 1.2 | Red Siege Cruiser (paint shots) tell (shared by rows A/B/C) — Siege cruiser cannons charging, heavy capacitor whine with a rattling paint can |
| `sfx_boss_redkev_p2_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:13 | `boss.redkev.p2.idle` |  | 8 | Red Siege Cruiser (paint shots) idle/engine loop — Large spaceship cruiser idling, deep engine rumble and slow reactor hum |
| `sfx_boss_redkev_intro` | new | sfx / boss | 1 |  | 95 / 1 | encounter:13 | `boss.redkev.intro` |  | 2.5 | boss arrival, layered under sting_boss_intro — Spaceship swooping in fast, jet roar passing overhead and braking into a hover with a red alarm pulse |
| `sfx_boss_redkev_transform` | new | sfx / boss | 1 |  | 95 / 1 | encounter:13 | `boss.redkev.transform` |  | 4.5 | phase-change clip (5 s) — Sleek spaceship reconfiguring into a heavy siege cruiser, servo whirs, metal plates sliding and locking, reactor powering up into a deep boom |
| `sfx_boss_redkev_barrage` | new (partial takes) | sfx / boss | 2 |  | 90 / 4 | encounter:13 | `boss.redkev.barrage.fire`, `boss.redkev.heavy.fire` |  | 1 | density barrage / heavy row: printmaking brush (Roller Press / Brushstroke Barrage) — Ink roller press launching paint blobs, sticky rolling squelch and wet whoosh |
| `sfx_boss_redkev_sweep` | new | sfx / boss | 1 |  | 90 / 1 | encounter:13 | `boss.redkev.ceilingSweep` |  | 2 | ceiling-sweep special "Ink Flood" — Huge wave of thick ink flooding across the floor, viscous gushing slosh and splatter |
| `sfx_boss_redkev_forge_press` | new | sfx / boss | 1 |  | 90 / 3 | encounter:13 | `boss.redkev.forgePress` |  | 1.2 | Giant mechanical stamping press slamming down, heavy iron clang with hiss |
| `sfx_boss_redkev_portal_ring` | new | sfx / boss | 1 |  | 90 / 3 | encounter:13 | `boss.redkev.portalRing` |  | 1.5 | Ring of energy portals opening, swirling warping whoosh with a resonant hum |
| `sfx_boss_redkev_brushstroke` | new | sfx / boss | 1 |  | 90 / 3 | encounter:13 | `boss.redkev.p2.arenaHazard` |  | 1 | Big paintbrush stroke swiping across canvas, wet bristly swish with splatter |

## Boss: Last Light Bar · Morelight

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sfx_boss_lastlight_p1_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:2 | `boss.lastlight.p1.A.fire` |  | 0.8 | Prism Projector, row A: cyan-white light lance — Bright laser beam firing through a crystal lens, clean high zap with a shimmering ring |
| `sfx_boss_lastlight_p1_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:2 | `boss.lastlight.p1.B.fire` |  | 0.8 | Prism Projector, row B: magenta crystal shard — Crystal shard shot, glassy ping with a sharp sparkly whoosh |
| `sfx_boss_lastlight_p1_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:2 | `boss.lastlight.p1.C.fire` |  | 1 | Prism Projector, row C: amber-cyan concentric light pulse — Concentric light pulse, wobbling sine wave whoom with chime overtones |
| `sfx_boss_lastlight_p1_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:2 | `boss.lastlight.p1.A.windup`, `boss.lastlight.p1.B.windup`, `boss.lastlight.p1.C.windup` |  | 1.2 | Prism Projector tell (shared by rows A/B/C) — Film projector reel whirring up, aperture iris clicking open, electric hum rising |
| `sfx_boss_lastlight_p1_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:2 | `boss.lastlight.p1.idle` |  | 8 | Prism Projector idle/engine loop — Old film projector running, mechanical reel flutter and lamp hum |
| `sfx_boss_lastlight_p2_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:2 | `boss.lastlight.p2.A.fire` |  | 0.8 | Mirror Gantry, row A: rainbow refraction ray — Refracted prism laser splitting, layered harmonic zaps with glassy shimmer |
| `sfx_boss_lastlight_p2_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:2 | `boss.lastlight.p2.B.fire` |  | 0.8 | Mirror Gantry, row B: mirror-glass shard — Mirror glass shard fired, crisp glass crack and slicing whoosh |
| `sfx_boss_lastlight_p2_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:2 | `boss.lastlight.p2.C.fire` |  | 1 | Mirror Gantry, row C: hexagonal rainbow light ring — Expanding ring of light, resonant crystal bowl tone with a sparkling sweep |
| `sfx_boss_lastlight_p2_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:2 | `boss.lastlight.p2.A.windup`, `boss.lastlight.p2.B.windup`, `boss.lastlight.p2.C.windup` |  | 1.2 | Mirror Gantry tell (shared by rows A/B/C) — Mirror panels rotating on a metal gantry, track rumble and glass resonance building |
| `sfx_boss_lastlight_p2_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:2 | `boss.lastlight.p2.idle` |  | 8 | Mirror Gantry idle/engine loop — Mirrored gantry machine humming, glass rattles over a steady electric drone |
| `sfx_boss_lastlight_intro` | new | sfx / boss | 1 |  | 95 / 1 | encounter:2 | `boss.lastlight.intro` |  | 2.5 | boss arrival, layered under sting_boss_intro — Spotlight switching on with a heavy clunk, projector whirring up and a crystal shimmer |
| `sfx_boss_lastlight_transform` | new | sfx / boss | 1 |  | 95 / 1 | encounter:2 | `boss.lastlight.transform` |  | 4.5 | phase-change clip (5 s) — Projector booth unfolding into a mirror gantry, glass panels clinking into place, motors whirring, crystal resonance swelling to a bright chime hit |
| `sfx_boss_lastlight_barrage` | new (partial takes) | sfx / boss | 2 |  | 90 / 4 | encounter:2 | `boss.lastlight.barrage.fire`, `boss.lastlight.heavy.fire` |  | 1 | density barrage / heavy row: prism missile — Prism missile launch, glassy whoosh with a crystalline ring |
| `sfx_boss_lastlight_sweep` | new | sfx / boss | 1 |  | 90 / 1 | encounter:2 | `boss.lastlight.ceilingSweep` |  | 2 | ceiling-sweep special "Last Call Kaleidoscope" — Sweeping kaleidoscope of laser beams, phasing synth zaps whirling across with glass sparkle |
| `sfx_boss_lastlight_reflect` | new | sfx / boss | 1 |  | 90 / 3 | encounter:2 | `boss.lastlight.reflection`, `boss.lastlight.coverReturn` |  | 0.8 | Laser beam reflecting off a mirror, glassy ricochet ping with a bright zap |
| `sfx_boss_lastlight_chandelier` | new | sfx / boss | 1 |  | 90 / 3 | encounter:2 | `boss.lastlight.p2.arenaHazard` |  | 1.2 | Crystal chandelier shards falling and shattering on the floor, tinkling glass crash |

## Boss: Sprotel Bitcoin · Last Call

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sfx_boss_sprotel_p1_beer_throw` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:14 | `boss.sprotel.p1.beerThrow.fire` |  | 0.9 | Jukebox Bartender mecha animation beerThrow (release frame 8) — Beer bottle hurled, whoosh with liquid sloshing inside and a glass clink |
| `sfx_boss_sprotel_p1_cocktail_throw` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:14 | `boss.sprotel.p1.cocktailThrow.fire` |  | 0.9 | Jukebox Bartender mecha animation cocktailThrow (release frame 8) — Cocktail glasses tossed, ice cubes rattling and liquid swish with a light glass clink |
| `sfx_boss_sprotel_p1_marlin` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:14 | `boss.sprotel.p1.marlin.fire` |  | 0.9 | Jukebox Bartender mecha animation marlin (release frame 8) — Big fish launched from a cannon, wet heavy whump with a slippery flapping whoosh |
| `sfx_boss_sprotel_p1_disk_laser` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:14 | `boss.sprotel.p1.diskLaser.fire` |  | 0.9 | Jukebox Bartender mecha animation diskLaser (release frame 8) — Vinyl record scratch into a laser beam blast, record spin-up whirr then zap |
| `sfx_boss_sprotel_p1_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:14 | `boss.sprotel.p1.beerThrow.windup`, `boss.sprotel.p1.cocktailThrow.windup`, `boss.sprotel.p1.marlin.windup`, `boss.sprotel.p1.diskLaser.windup` |  | 1.2 | Jukebox Bartender mecha tell (shared) — Bartender robot servos winding up, jukebox click and bottle rattle |
| `sfx_boss_sprotel_p1_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:14 | `boss.sprotel.p1.idle` |  | 8 | Jukebox Bartender mecha idle loop — Jukebox robot idling, low servo hum, faint vinyl crackle and clinking bottles |
| `sfx_boss_sprotel_p2_beer_stick` | new | sfx / boss | 1 |  | 90 / 3 | encounter:14 | `boss.sprotel.p2.beerStick.fire` |  | 1 | Happy Hour Arsenal (four-armed) animation beerStick (release frame 8) — Heavy club swing, deep whoosh ending in a beer keg clang thud |
| `sfx_boss_sprotel_p2_cocktail_cannon` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:14 | `boss.sprotel.p2.cocktailCannon.fire` |  | 0.9 | Happy Hour Arsenal (four-armed) animation cocktailCannon (release frame 8) — Cocktail cannon blast, pressurized pop with fizzy liquid spray |
| `sfx_boss_sprotel_p2_snacks` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:14 | `boss.sprotel.p2.snacks.fire` |  | 0.9 | Happy Hour Arsenal (four-armed) animation snacks (release frame 8) — Snack dispenser firing pretzels, nachos and popcorn, crunchy rapid popping bursts |
| `sfx_boss_sprotel_p2_marlin` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:14 | `boss.sprotel.p2.marlin.fire` |  | 0.9 | Happy Hour Arsenal (four-armed) animation marlin (release frame 8) — Giant fish fired from a harpoon launcher, mechanical harpoon thunk with a wet whoosh |
| `sfx_boss_sprotel_p2_disk_laser` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:14 | `boss.sprotel.p2.diskLaser.fire` |  | 0.9 | Happy Hour Arsenal (four-armed) animation diskLaser (release frame 8) — Turntable spinning up fast with a scratch, heavy bass laser blast |
| `sfx_boss_sprotel_p2_sound_wave` | new | sfx / boss | 1 |  | 90 / 3 | encounter:14 | `boss.sprotel.p2.soundWave.fire` |  | 1.5 | Happy Hour Arsenal (four-armed) animation soundWave (release frame 8) — Huge speaker stack firing missiles, booming bass drop with feedback whine and rocket whoosh |
| `sfx_boss_sprotel_p2_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:14 | `boss.sprotel.p2.beerStick.windup`, `boss.sprotel.p2.cocktailCannon.windup`, `boss.sprotel.p2.snacks.windup`, `boss.sprotel.p2.marlin.windup`, `boss.sprotel.p2.diskLaser.windup`, `boss.sprotel.p2.soundWave.windup` |  | 1.2 | Happy Hour Arsenal (four-armed) tell (shared) — Four-armed robot arms whirring into position, heavy servos and glass clinking |
| `sfx_boss_sprotel_p2_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:14 | `boss.sprotel.p2.idle` |  | 8 | Happy Hour Arsenal (four-armed) idle loop — Large four-armed robot idling, deep servo hum, speaker cabinet buzz and rattling ice |
| `sfx_boss_sprotel_intro` | new | sfx / boss | 1 |  | 95 / 1 | encounter:14 | `boss.sprotel.intro` |  | 2.5 | boss arrival, layered under sting_boss_intro — Jukebox needle drop and record scratch, then heavy robot footsteps and a bottle cap popping |
| `sfx_boss_sprotel_transform` | new | sfx / boss | 1 |  | 95 / 1 | encounter:14 | `boss.sprotel.transform` |  | 4.5 | no transition clip: riser without picture — Bartender robot rebuilding into a four-armed party robot, servos whirring, metal arms locking, speaker thump and a fizzing bottle pop |
| `sfx_boss_sprotel_sweep` | new | sfx / boss | 1 |  | 90 / 1 | encounter:14 | `boss.sprotel.ceilingSweep` |  | 2 | ceiling-sweep special "Last Call Overflow" — Wave of spilled beer flooding the floor, foamy gushing slosh with bottle clatter |
| `sfx_boss_sprotel_walk_step` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:14 | `boss.sprotel.p1.walk.step` |  | 0.6 | Heavy robot footstep on a wooden floor, metallic thud with glass rattle |
| `sfx_boss_sprotel_disk_lock` | new | sfx / boss | 1 |  | 90 / 3 | encounter:14 | `boss.sprotel.diskLaser.lock` |  | 1.5 | Record needle drop and turntable whirring up with targeting beeps |
| `sfx_boss_sprotel_sound_wave_windup` | new | sfx / boss | 1 |  | 90 / 3 | encounter:14 | `boss.sprotel.p2.soundWave.charge` |  | 2 | Speaker feedback squeal rising over a swelling amplifier hum |
| `sfx_boss_sprotel_beer_stick_impact` | new | sfx / boss | 1 |  | 90 / 3 | encounter:14 | `boss.sprotel.p2.beerStick.impact` |  | 0.8 | Heavy wooden club smashing the floor, splintering thud with beer splash |

## Boss: Mudline Trenches · Crapto

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sfx_boss_mudline_p1_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:3 | `boss.mudline.p1.A.fire` |  | 0.8 | Sludge Dredger, row A: olive sludge jet — Thick sludge jet spurting, gloopy wet spray with gurgle |
| `sfx_boss_mudline_p1_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:3 | `boss.mudline.p1.B.fire` |  | 0.8 | Sludge Dredger, row B: mud clod — Mud clod launched, heavy wet slap whoosh |
| `sfx_boss_mudline_p1_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:3 | `boss.mudline.p1.C.fire` |  | 1 | Sludge Dredger, row C: foamy slime splash — Foamy slime burst, bubbly squelch with a wet pop |
| `sfx_boss_mudline_p1_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:3 | `boss.mudline.p1.A.windup`, `boss.mudline.p1.B.windup`, `boss.mudline.p1.C.windup` |  | 1.2 | Sludge Dredger tell (shared by rows A/B/C) — Dredger intake sucking sludge, rising gurgling suction with a pump groan |
| `sfx_boss_mudline_p1_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:3 | `boss.mudline.p1.idle` |  | 8 | Sludge Dredger idle/engine loop — Dredging machine idling, sloshing tank, sludge bubbles and diesel chug |
| `sfx_boss_mudline_p2_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:3 | `boss.mudline.p2.A.fire` |  | 0.8 | Floodgate Pump (flying mecha), row A: backflush stream — High-pressure backflush stream, roaring water jet burst with pipe rumble |
| `sfx_boss_mudline_p2_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:3 | `boss.mudline.p2.B.fire` |  | 0.8 | Floodgate Pump (flying mecha), row B: mud slug — Dense mud slug fired from a pipe, heavy pneumatic thunk and wet splat |
| `sfx_boss_mudline_p2_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:3 | `boss.mudline.p2.C.fire` |  | 1 | Floodgate Pump (flying mecha), row C: flood crest — Rushing flood crest wave launched, short surging water roar |
| `sfx_boss_mudline_p2_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:3 | `boss.mudline.p2.A.windup`, `boss.mudline.p2.B.windup`, `boss.mudline.p2.C.windup` |  | 1.2 | Floodgate Pump (flying mecha) tell (shared by rows A/B/C) — Giant pump building pressure, groaning pipes, chains rattling, hiss rising |
| `sfx_boss_mudline_p2_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:3 | `boss.mudline.p2.idle` |  | 8 | Floodgate Pump (flying mecha) idle/engine loop — Flying pump machine hovering, thrusters humming, water churning in tanks |
| `sfx_boss_mudline_intro` | new | sfx / boss | 1 |  | 95 / 1 | encounter:3 | `boss.mudline.intro` |  | 2.5 | boss arrival, layered under sting_boss_intro — Huge sludge pump rising from a trench, deep gurgling roar with dripping mud and a diesel rev |
| `sfx_boss_mudline_transform` | new | sfx / boss | 1 |  | 95 / 1 | encounter:3 | `boss.mudline.transform` |  | 4.5 | phase-change clip (5 s) — Dredger rebuilding into a flying pump machine, pipes clanking, chains rattling, water draining, thrusters igniting with a roar |
| `sfx_boss_mudline_barrage` | new (partial takes) | sfx / boss | 2 |  | 90 / 4 | encounter:3 | `boss.mudline.barrage.fire`, `boss.mudline.heavy.fire` |  | 1 | density barrage / heavy row: sludge torpedo — Sludge torpedo launch, wet gloppy thump and bubbling rocket hiss |
| `sfx_boss_mudline_sweep` | new | sfx / boss | 1 |  | 90 / 1 | encounter:3 | `boss.mudline.ceilingSweep` |  | 2 | ceiling-sweep special "Dredge Surge" — Massive surge of sludge sweeping across, deep gurgling roar with splattering |
| `sfx_boss_mudline_pressure_jet` | new | sfx / boss | 1 |  | 90 / 3 | encounter:3 | `boss.mudline.p2.arenaHazard` |  | 1 | Floor pressure jets erupting, violent hissing water geysers |

## Boss: Sproto Ranch · Halloween 2008

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sfx_boss_ranch_p1_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:4 | `boss.ranch.p1.A.fire` |  | 0.8 | Lantern Harvester (orange salvage crane), row A: jagged bronze bolt dart — Crane bolt launcher firing a metal dart, springy twang with a clanking ratchet |
| `sfx_boss_ranch_p1_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:4 | `boss.ranch.p1.B.fire` |  | 0.8 | Lantern Harvester (orange salvage crane), row B: dark iron scrap shards — Scrap metal shards blasted, jangling clattering burst of iron pieces |
| `sfx_boss_ranch_p1_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:4 | `boss.ranch.p1.C.fire` |  | 1 | Lantern Harvester (orange salvage crane), row C: orange salvage gears — Spinning gears flung, whirring metal ring with clinking rattle |
| `sfx_boss_ranch_p1_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:4 | `boss.ranch.p1.A.windup`, `boss.ranch.p1.B.windup`, `boss.ranch.p1.C.windup` |  | 1.2 | Lantern Harvester (orange salvage crane) tell (shared by rows A/B/C) — Crane winch cranking, ratchet clicks and a creaking boom with lantern glass rattling |
| `sfx_boss_ranch_p1_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:4 | `boss.ranch.p1.idle` |  | 8 | Lantern Harvester (orange salvage crane) idle/engine loop — Old salvage crane idling, sputtering engine and creaking chains |
| `sfx_boss_ranch_p2_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:4 | `boss.ranch.p2.A.fire` |  | 0.8 | Harvest Express (pumpkin train), row A: fire-seed lance — Fiery seed shot, crackling flame whoosh with sizzle |
| `sfx_boss_ranch_p2_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:4 | `boss.ranch.p2.B.fire` |  | 0.8 | Harvest Express (pumpkin train), row B: coal ember — Coal ember flung from a firebox, fiery crackle pop and whoosh |
| `sfx_boss_ranch_p2_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:4 | `boss.ranch.p2.C.fire` |  | 1 | Harvest Express (pumpkin train), row C: pumpkin-rind crescent — Pumpkin rind slicing through the air, wet vegetable chop with whoosh |
| `sfx_boss_ranch_p2_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:4 | `boss.ranch.p2.A.windup`, `boss.ranch.p2.B.windup`, `boss.ranch.p2.C.windup` |  | 1.2 | Harvest Express (pumpkin train) tell (shared by rows A/B/C) — Steam locomotive building steam, chuffing faster with the firebox roaring |
| `sfx_boss_ranch_p2_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:4 | `boss.ranch.p2.idle` |  | 8 | Harvest Express (pumpkin train) idle/engine loop — Steam train idling, rhythmic chuffing, hissing steam and firebox crackle |
| `sfx_boss_ranch_intro` | new | sfx / boss | 1 |  | 95 / 1 | encounter:4 | `boss.ranch.intro` |  | 2.5 | boss arrival, layered under sting_boss_intro — Old crane engine sputtering to life, chains rattling and a spooky lantern creak |
| `sfx_boss_ranch_transform` | new | sfx / boss | 1 |  | 95 / 1 | encounter:4 | `boss.ranch.transform` |  | 4.5 | phase-change clip (5 s) — Salvage crane rebuilding into a steam train, metal wrenching, wheels clanking onto rails, ending in a steam whistle blast |
| `sfx_boss_ranch_barrage` | new (partial takes) | sfx / boss | 2 |  | 90 / 4 | encounter:4 | `boss.ranch.barrage.fire`, `boss.ranch.heavy.fire` |  | 1 | density barrage / heavy row: jack-o-lantern pumpkin missile — Pumpkin fired from a cannon, hollow gourd thunk with fiery whoosh |
| `sfx_boss_ranch_sweep` | new | sfx / boss | 1 |  | 90 / 1 | encounter:4 | `boss.ranch.ceilingSweep` |  | 2 | ceiling-sweep special "Pumpkin Patch Eruption" — Pumpkins bursting out of the ground, rumbling earth burst and squashy explosions |
| `sfx_boss_ranch_train_whistle` | new | sfx / boss | 1 |  | 90 / 3 | encounter:4 | `boss.ranch.p2.whistle` |  | 1.5 | Old steam train whistle blast, long and eerie |
| `sfx_boss_ranch_uncouple` | new | sfx / boss | 1 |  | 90 / 3 | encounter:4 | `boss.ranch.uncouple` |  | 0.8 | Train couplings clanking apart, heavy metal clunk and chain rattle |
| `sfx_boss_ranch_harvest_roll` | new | sfx / boss | 1 |  | 90 / 3 | encounter:4 | `boss.ranch.harvestRoll` |  | 1.2 | Rolling harvest cutter, rattling spinning blades rumbling on dirt |
| `sfx_boss_ranch_thresher` | new | sfx / boss | 1 |  | 90 / 3 | encounter:4 | `boss.ranch.p2.arenaHazard` |  | 1 | Threshing wheel thump with dripping lantern fire sizzling |

## Boss: Neon Tomorrow · Collector

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sfx_boss_neon_p1_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:5 | `boss.neon.p1.A.fire` |  | 0.8 | Collector hover-rig, row A: cyan data-packet lance — Digital data bolt firing, glitchy bitcrushed zap |
| `sfx_boss_neon_p1_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:5 | `boss.neon.p1.B.fire` |  | 0.8 | Collector hover-rig, row B: teal capacitor cell — Capacitor cell launched, electric charge snap with buzzing hum |
| `sfx_boss_neon_p1_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:5 | `boss.neon.p1.C.fire` |  | 1 | Collector hover-rig, row C: cyan glitch wave — Glitch wave burst, stuttering digital warble whoosh |
| `sfx_boss_neon_p1_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:5 | `boss.neon.p1.A.windup`, `boss.neon.p1.B.windup`, `boss.neon.p1.C.windup` |  | 1.2 | Collector hover-rig tell (shared by rows A/B/C) — Magnetic claw powering up, rising magnet whine with electric crackle |
| `sfx_boss_neon_p1_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:5 | `boss.neon.p1.idle` |  | 8 | Collector hover-rig idle/engine loop — Hovering salvage rig, smooth antigravity hum with a magnetic buzz |
| `sfx_boss_neon_p2_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:5 | `boss.neon.p2.A.fire` |  | 0.8 | Billboard Rig walker, row A: cyan data-packet lance (billboard projector) — Neon billboard projector firing, buzzing neon tube zap with a sharp electric crack |
| `sfx_boss_neon_p2_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:5 | `boss.neon.p2.B.fire` |  | 0.8 | Billboard Rig walker, row B: teal capacitor cell (heavy) — Heavy battery cell launched from a walker, thick electric thunk with sparks |
| `sfx_boss_neon_p2_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:5 | `boss.neon.p2.C.fire` |  | 1 | Billboard Rig walker, row C: cyan glitch wave (wide) — Wide glitch shockwave, distorted digital rumble sweeping out |
| `sfx_boss_neon_p2_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:5 | `boss.neon.p2.A.windup`, `boss.neon.p2.B.windup`, `boss.neon.p2.C.windup` |  | 1.2 | Billboard Rig walker tell (shared by rows A/B/C) — Giant walker legs shifting, hydraulic stomps and flickering billboard panels buzzing |
| `sfx_boss_neon_p2_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:5 | `boss.neon.p2.idle` |  | 8 | Billboard Rig walker idle/engine loop — Billboard walker idling, neon tubes buzzing and hydraulic legs hissing |
| `sfx_boss_neon_intro` | new | sfx / boss | 1 |  | 95 / 1 | encounter:5 | `boss.neon.intro` |  | 2.5 | boss arrival, layered under sting_boss_intro — Hover rig descending, antigravity whine rising and a heavy magnetic clamp clang |
| `sfx_boss_neon_transform` | new | sfx / boss | 1 |  | 95 / 1 | encounter:5 | `boss.neon.transform` |  | 4.5 | phase-change clip (5 s) — Hover rig docking into a giant billboard walker, magnetic clamps locking, hydraulic legs extending, neon signs buzzing to life |
| `sfx_boss_neon_barrage` | new (partial takes) | sfx / boss | 2 |  | 90 / 4 | encounter:5 | `boss.neon.barrage.fire`, `boss.neon.heavy.fire` |  | 1 | density barrage / heavy row: neon city capsule — Neon capsule missile launch, synthetic whoosh with electric fizz |
| `sfx_boss_neon_sweep` | new | sfx / boss | 1 |  | 90 / 1 | encounter:5 | `boss.neon.ceilingSweep` |  | 2 | ceiling-sweep special "Magnetic Salvage Storm" — Magnetic storm sweeping across, scrap metal whirling and clanging over a heavy magnet hum |
| `sfx_boss_neon_magnet_snatch` | new | sfx / boss | 1 |  | 90 / 3 | encounter:5 | `boss.neon.magnetSnatch` |  | 1 | Powerful electromagnet snatch, sudden magnetic clang and pulling whoosh |
| `sfx_boss_neon_signal_volley` | new | sfx / boss | 1 |  | 90 / 3 | encounter:5 | `boss.neon.p2.arenaHazard` |  | 0.8 | Railway signal light firing, electric relay clack and zap |

## Boss: Circuit Gate · Bongraker

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sfx_boss_circuit_p1_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:6 | `boss.circuit.p1.A.fire` |  | 0.8 | Relay Walker, row A: lime circuit lightning lance — Lightning bolt discharge, sharp electric crack with buzz |
| `sfx_boss_circuit_p1_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:6 | `boss.circuit.p1.B.fire` |  | 0.8 | Relay Walker, row B: blue-white fork spark — Forked spark arc, crackling tesla zap |
| `sfx_boss_circuit_p1_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:6 | `boss.circuit.p1.C.fire` |  | 1 | Relay Walker, row C: amber circuit crescent — Crescent energy wave, humming electrical swoosh |
| `sfx_boss_circuit_p1_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:6 | `boss.circuit.p1.A.windup`, `boss.circuit.p1.B.windup`, `boss.circuit.p1.C.windup` |  | 1.2 | Relay Walker tell (shared by rows A/B/C) — Electrical relays clicking rapidly, capacitors charging with a rising whine |
| `sfx_boss_circuit_p1_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:6 | `boss.circuit.p1.idle` |  | 8 | Relay Walker idle/engine loop — Walking robot idling, power cables humming and relays ticking |
| `sfx_boss_circuit_p2_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:6 | `boss.circuit.p2.A.fire` |  | 0.8 | Gate Spider, row A: lime pulse dart — Rapid pulse dart, quick electronic blip zap |
| `sfx_boss_circuit_p2_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:6 | `boss.circuit.p2.B.fire` |  | 0.8 | Gate Spider, row B: lime capacitor orb — Capacitor orb discharged, crackling electric ball whoomp |
| `sfx_boss_circuit_p2_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:6 | `boss.circuit.p2.C.fire` |  | 1 | Gate Spider, row C: lime tesla crescent — Tesla coil arc, loud buzzing electrical sweep |
| `sfx_boss_circuit_p2_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:6 | `boss.circuit.p2.A.windup`, `boss.circuit.p2.B.windup`, `boss.circuit.p2.C.windup` |  | 1.2 | Gate Spider tell (shared by rows A/B/C) — Spider robot legs clicking, power surging with an alarm-like electrical whine |
| `sfx_boss_circuit_p2_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:6 | `boss.circuit.p2.idle` |  | 8 | Gate Spider idle/engine loop — Four-legged spider robot idling, servo ticks, electric hum and cooling fans |
| `sfx_boss_circuit_intro` | new | sfx / boss | 1 |  | 95 / 1 | encounter:6 | `boss.circuit.intro` |  | 2.5 | boss arrival, layered under sting_boss_intro — Security gate slamming shut, relays clicking and a walking robot powering on with an electric surge |
| `sfx_boss_circuit_transform` | new | sfx / boss | 1 |  | 95 / 1 | encounter:6 | `boss.circuit.transform` |  | 4.5 | phase-change clip (5 s) — Walking robot reconfiguring into a spider robot, legs unfolding with servo whirs and clicks, ending in a power surge crackle |
| `sfx_boss_circuit_barrage` | new (partial takes) | sfx / boss | 2 |  | 90 / 4 | encounter:6 | `boss.circuit.barrage.fire`, `boss.circuit.heavy.fire` |  | 1 | density barrage / heavy row: circuit capacitor — Capacitor missile launch, electric pop with buzzing whoosh |
| `sfx_boss_circuit_sweep` | new | sfx / boss | 1 |  | 90 / 1 | encounter:6 | `boss.circuit.ceilingSweep` |  | 2 | ceiling-sweep special "Relay Overload" — Overloading electrical relays sweeping across, massive arcing crackle and power surge |
| `sfx_boss_circuit_relay_break` | new | sfx / boss | 1 |  | 90 / 3 | encounter:6 | `boss.circuit.relay.break` |  | 0.8 | Electrical relay shattering, sparking crack and fizzle |
| `sfx_boss_circuit_firewall` | new | sfx / boss | 1 |  | 90 / 3 | encounter:6 | `boss.circuit.firewall.front` |  | 1.2 | Energy firewall surging forward, roaring electric hum |
| `sfx_boss_circuit_turret` | new | sfx / boss | 1 |  | 90 / 3 | encounter:6 | `boss.circuit.p2.arenaHazard` |  | 0.8 | Ceiling turret firing, mechanical servo whir and quick laser shot |

## Boss: Moonkeep Castle · Big Swole

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sfx_boss_moonkeep_p1_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:7 | `boss.moonkeep.p1.A.fire` |  | 0.8 | Siege Dragon, row A: orange dragonfire spit (dragonBreath) — Dragon fire breath spit, roaring flame burst with sizzle |
| `sfx_boss_moonkeep_p1_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:7 | `boss.moonkeep.p1.B.fire` |  | 0.8 | Siege Dragon, row B: white-hot ember dart (dragonCannons) — Mechanical dragon cannon firing hot embers, metallic bang with fiery crackle |
| `sfx_boss_moonkeep_p1_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:7 | `boss.moonkeep.p1.C.fire` |  | 1 | Siege Dragon, row C: dark-blue siege orb (dragonWingShot) — Wing-mounted cannon launching a heavy orb, deep boom with whoosh |
| `sfx_boss_moonkeep_p1_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:7 | `boss.moonkeep.p1.A.windup`, `boss.moonkeep.p1.B.windup`, `boss.moonkeep.p1.C.windup` |  | 1.2 | Siege Dragon tell (shared by rows A/B/C) — Mechanical dragon inhaling, deep growl with a furnace roar building |
| `sfx_boss_moonkeep_p1_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:7 | `boss.moonkeep.p1.idle` |  | 8 | Siege Dragon idle/engine loop — Mechanical dragon flying, heavy wing beats, metal joints creaking and furnace rumble |
| `sfx_boss_moonkeep_p2_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:7 | `boss.moonkeep.p2.A.fire` |  | 0.8 | Rampart Dragon (ice), row A: ice-blue dragonfire lance — Frost dragon breath, icy crackling blast with a cold hiss |
| `sfx_boss_moonkeep_p2_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:7 | `boss.moonkeep.p2.B.fire` |  | 0.8 | Rampart Dragon (ice), row B: icy light bolt — Ice bolt shot, crystalline crack and frosty whoosh |
| `sfx_boss_moonkeep_p2_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:7 | `boss.moonkeep.p2.C.fire` |  | 1 | Rampart Dragon (ice), row C: ice armored energy shell — Armored ice shell fired, heavy frozen thunk with cracking ice |
| `sfx_boss_moonkeep_p2_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:7 | `boss.moonkeep.p2.A.windup`, `boss.moonkeep.p2.B.windup`, `boss.moonkeep.p2.C.windup` |  | 1.2 | Rampart Dragon (ice) tell (shared by rows A/B/C) — Frost dragon growling, cold wind swirling and ice crackling as it builds |
| `sfx_boss_moonkeep_p2_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:7 | `boss.moonkeep.p2.idle` |  | 8 | Rampart Dragon (ice) idle/engine loop — Armored frost dragon flying, heavy wing beats, chains clanking in icy wind |
| `sfx_boss_moonkeep_intro` | new | sfx / boss | 1 |  | 95 / 1 | encounter:7 | `boss.moonkeep.intro` |  | 2.5 | boss arrival, layered under sting_boss_intro — Two mechanical dragons roaring with heavy wing beats and clanking metal |
| `sfx_boss_moonkeep_transform` | new | sfx / boss | 1 |  | 95 / 1 | encounter:7 | `boss.moonkeep.transform` |  | 4.5 | phase-change clip (5 s) — Mechanical dragons armoring up, heavy plates clanking, chains rattling, a roar that turns into an icy blast |
| `sfx_boss_moonkeep_barrage` | new (partial takes) | sfx / boss | 2 |  | 90 / 4 | encounter:7 | `boss.moonkeep.barrage.fire`, `boss.moonkeep.heavy.fire` |  | 1 | density barrage / heavy row: firefang dragonhead — Dragon-head missile launch, fiery roar whoosh with a metal clank |
| `sfx_boss_moonkeep_sweep` | new | sfx / boss | 1 |  | 90 / 1 | encounter:7 | `boss.moonkeep.ceilingSweep` |  | 2 | ceiling-sweep special "Eclipse Breath" — Enormous dragon breath sweep, long roaring flame torrent |
| `sfx_boss_moonkeep_wingbeat` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:7 | `boss.moonkeep.wingbeat` |  | 1 | Huge mechanical dragon wing flap, heavy whoosh with metal creak |
| `sfx_boss_moonkeep_bite` | new | sfx / boss | 1 |  | 90 / 3 | encounter:7 | `boss.moonkeep.ironFang.bite` |  | 0.8 | Mechanical dragon jaws snapping shut, heavy metal chomp |
| `sfx_boss_moonkeep_slag` | new | sfx / boss | 1 |  | 90 / 3 | encounter:7 | `boss.moonkeep.p2.arenaHazard` |  | 1.2 | Molten slag spilling and splashing, heavy lava gloop with sizzle |

## Boss: Crown Relay Chamber · Alpha 777

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sfx_boss_crown_p1_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:8 | `boss.crown.p1.A.fire` |  | 0.8 | Jackpot Knight, row A: gold casino coin — Gold coin shot, metallic clink ping with whoosh |
| `sfx_boss_crown_p1_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:8 | `boss.crown.p1.B.fire` |  | 0.8 | Jackpot Knight, row B: playing-card dart — Playing card flicked, quick papery thwip |
| `sfx_boss_crown_p1_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:8 | `boss.crown.p1.C.fire` |  | 1 | Jackpot Knight, row C: red casino-chip capsule — Casino chip launcher, clacky plastic chip rattle and pop |
| `sfx_boss_crown_p1_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:8 | `boss.crown.p1.A.windup`, `boss.crown.p1.B.windup`, `boss.crown.p1.C.windup` |  | 1.2 | Jackpot Knight tell (shared by rows A/B/C) — Slot machine lever pulled, reels spinning up with fast ticking |
| `sfx_boss_crown_p1_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:8 | `boss.crown.p1.idle` |  | 8 | Jackpot Knight idle/engine loop — Armored slot machine knight idling, reel ticking, electric hum and armor creaks |
| `sfx_boss_crown_p2_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:8 | `boss.crown.p2.A.fire` |  | 0.8 | Crown Joust Rig, row A: golden lance — Golden lance thrust, sharp metallic shing with whoosh |
| `sfx_boss_crown_p2_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:8 | `boss.crown.p2.B.fire` |  | 0.8 | Crown Joust Rig, row B: three-coin mortar — Mortar lobbing coins, hollow thoomp with jingling coins |
| `sfx_boss_crown_p2_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:8 | `boss.crown.p2.C.fire` |  | 1 | Crown Joust Rig, row C: spinning casino-chip disc — Spinning disc launched, whirring buzz-saw spin |
| `sfx_boss_crown_p2_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:8 | `boss.crown.p2.A.windup`, `boss.crown.p2.B.windup`, `boss.crown.p2.C.windup` |  | 1.2 | Crown Joust Rig tell (shared by rows A/B/C) — Jousting rig charging on rails, metal wheels grinding and a horn blast |
| `sfx_boss_crown_p2_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:8 | `boss.crown.p2.idle` |  | 8 | Crown Joust Rig idle/engine loop — Rail sled machine idling, metal rail hum and armor plates rattling |
| `sfx_boss_crown_intro` | new | sfx / boss | 1 |  | 95 / 1 | encounter:8 | `boss.crown.intro` |  | 2.5 | boss arrival, layered under sting_boss_intro — Slot machine lever pulled, reels spinning and stopping on a jackpot bell with heavy armor clank |
| `sfx_boss_crown_transform` | new | sfx / boss | 1 |  | 95 / 1 | encounter:8 | `boss.crown.transform` |  | 4.5 | phase-change clip (5 s) — Slot machine knight transforming into a jousting rig, reels spinning, armor clanking, ending on a jackpot bell |
| `sfx_boss_crown_barrage` | new (partial takes) | sfx / boss | 2 |  | 90 / 4 | encounter:8 | `boss.crown.barrage.fire`, `boss.crown.heavy.fire` |  | 1 | density barrage / heavy row: coin roulette rocket — Roulette rocket launch, spinning ball rattle with rocket whoosh |
| `sfx_boss_crown_sweep` | new | sfx / boss | 1 |  | 90 / 1 | encounter:8 | `boss.crown.ceilingSweep` |  | 2 | ceiling-sweep special "Crownfall Jackpot" — Jackpot payout cascade, avalanche of coins pouring with bells ringing |
| `sfx_boss_crown_reel_stop` | new | sfx / boss | 1 |  | 90 / 3 | encounter:8 | `boss.crown.reel.stop` |  | 0.6 | Slot machine reel stopping, heavy clunk with a ding |
| `sfx_boss_crown_star_volley` | new | sfx / boss | 1 |  | 90 / 3 | encounter:8 | `boss.crown.p2.arenaHazard` |  | 1 | Astrolabe gears clicking and star bolts firing, chiming zaps |

## Boss: The Hatchery · High Sproto

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sfx_boss_hatchery_p1_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:9 | `boss.hatchery.p1.A.fire` |  | 0.8 | Incubator Crane, row A: amber egg capsule — Egg capsule launched, soft organic pop with a wet whoosh |
| `sfx_boss_hatchery_p1_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:9 | `boss.hatchery.p1.B.fire` |  | 0.8 | Incubator Crane, row B: lime spore jet — Spore jet spray, hissing puff of spores |
| `sfx_boss_hatchery_p1_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:9 | `boss.hatchery.p1.C.fire` |  | 1 | Incubator Crane, row C: lavender-green spore burst — Spore pod bursting, wet puffy pop with sizzle |
| `sfx_boss_hatchery_p1_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:9 | `boss.hatchery.p1.A.windup`, `boss.hatchery.p1.B.windup`, `boss.hatchery.p1.C.windup` |  | 1.2 | Incubator Crane tell (shared by rows A/B/C) — Incubator crane claw creaking, wet organic squelch and hydraulic hiss |
| `sfx_boss_hatchery_p1_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:9 | `boss.hatchery.p1.idle` |  | 8 | Incubator Crane idle/engine loop — Incubator crane idling, bubbling fluid, soft hydraulic hum and organic gurgle |
| `sfx_boss_hatchery_p2_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:9 | `boss.hatchery.p2.A.fire` |  | 0.8 | Brood Crawler, row A: amber egg pod — Egg pod lobbed, squishy thump with a shell click |
| `sfx_boss_hatchery_p2_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:9 | `boss.hatchery.p2.B.fire` |  | 0.8 | Brood Crawler, row B: lime seed dart — Seed dart spit, quick wet thwip |
| `sfx_boss_hatchery_p2_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:9 | `boss.hatchery.p2.C.fire` |  | 1 | Brood Crawler, row C: honeycomb shell burst — Honeycomb shell bursting, waxy crack and buzzing scatter |
| `sfx_boss_hatchery_p2_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:9 | `boss.hatchery.p2.A.windup`, `boss.hatchery.p2.B.windup`, `boss.hatchery.p2.C.windup` |  | 1.2 | Brood Crawler tell (shared by rows A/B/C) — Tracked crawler grinding forward, conveyor clatter and wet hissing vents |
| `sfx_boss_hatchery_p2_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:9 | `boss.hatchery.p2.idle` |  | 8 | Brood Crawler idle/engine loop — Tracked crawler idling, treads rumbling, conveyor rattle and bubbling tanks |
| `sfx_boss_hatchery_intro` | new | sfx / boss | 1 |  | 95 / 1 | encounter:9 | `boss.hatchery.intro` |  | 2.5 | boss arrival, layered under sting_boss_intro — Egg shell cracking open with a wet squelch and an incubator crane hissing to life |
| `sfx_boss_hatchery_transform` | new | sfx / boss | 1 |  | 95 / 1 | encounter:9 | `boss.hatchery.transform` |  | 4.5 | phase-change clip (5 s) — Crane rebuilding into a tracked crawler, conveyor belts starting, treads clanking, wet organic squelches |
| `sfx_boss_hatchery_barrage` | new (partial takes) | sfx / boss | 2 |  | 90 / 4 | encounter:9 | `boss.hatchery.barrage.fire`, `boss.hatchery.heavy.fire` |  | 1 | density barrage / heavy row: egg spore seedpod — Seedpod missile launch, organic pop with whoosh |
| `sfx_boss_hatchery_sweep` | new | sfx / boss | 1 |  | 90 / 1 | encounter:9 | `boss.hatchery.ceilingSweep` |  | 2 | ceiling-sweep special "Broodwake" — Brood of creatures waking, swarming skittering wave with squelches |
| `sfx_boss_hatchery_pod_crack` | new | sfx / boss | 1 |  | 90 / 3 | encounter:9 | `boss.hatchery.pod.crack` |  | 0.6 | Egg shell cracking, crisp brittle crunch |
| `sfx_boss_hatchery_pod_hatch` | new | sfx / boss | 1 |  | 90 / 3 | encounter:9 | `boss.hatchery.pod.hatch` |  | 1 | Egg hatching, wet squelch with the shell bursting open |
| `sfx_boss_hatchery_biopod` | new | sfx / boss | 1 |  | 90 / 3 | encounter:9 | `boss.hatchery.p2.arenaHazard` |  | 0.8 | Bio pods popping off, bubbly squishy pops |

## Boss: Verse Gate · Bot Sales

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sfx_boss_verse_p1_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:10 | `boss.verse.p1.A.fire` |  | 0.8 | Sales Carrier, row A: crimson plasma bolt — Plasma bolt blaster, punchy sci-fi shot with crackle |
| `sfx_boss_verse_p1_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:10 | `boss.verse.p1.B.fire` |  | 0.8 | Sales Carrier, row B: ruby sales-token disc — Token disc launched, metallic spinning whirr with a cash register ding |
| `sfx_boss_verse_p1_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:10 | `boss.verse.p1.C.fire` |  | 1 | Sales Carrier, row C: gold refraction-shard spray — Shard spray, scattered glassy sci-fi zaps |
| `sfx_boss_verse_p1_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:10 | `boss.verse.p1.A.windup`, `boss.verse.p1.B.windup`, `boss.verse.p1.C.windup` |  | 1.2 | Sales Carrier tell (shared by rows A/B/C) — Carrier drones unfolding, servo whirs and a cheerful synth chime |
| `sfx_boss_verse_p1_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:10 | `boss.verse.p1.idle` |  | 8 | Sales Carrier idle/engine loop — Space carrier ship hovering, smooth engine hum with drones buzzing |
| `sfx_boss_verse_p2_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:10 | `boss.verse.p2.A.fire` |  | 0.8 | Orbital Showroom, row A: segmented crimson ray — Segmented laser ray, pulsing stuttered beam zaps |
| `sfx_boss_verse_p2_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:10 | `boss.verse.p2.B.fire` |  | 0.8 | Orbital Showroom, row B: ruby hub shard — Ruby shard fired, crystalline crack with energy whoosh |
| `sfx_boss_verse_p2_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:10 | `boss.verse.p2.C.fire` |  | 1 | Orbital Showroom, row C: burgundy energy cartridge — Energy cartridge ejected and fired, mechanical clack then plasma boom |
| `sfx_boss_verse_p2_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:10 | `boss.verse.p2.A.windup`, `boss.verse.p2.B.windup`, `boss.verse.p2.C.windup` |  | 1.2 | Orbital Showroom tell (shared by rows A/B/C) — Orbital station charging, deep power hum rising with a jingle chime |
| `sfx_boss_verse_p2_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:10 | `boss.verse.p2.idle` |  | 8 | Orbital Showroom idle/engine loop — Huge orbital space station humming, deep reactor drone with soft chimes |
| `sfx_boss_verse_intro` | new | sfx / boss | 1 |  | 95 / 1 | encounter:10 | `boss.verse.intro` |  | 2.5 | boss arrival, layered under sting_boss_intro — Space carrier warping in with a deep whoosh, then a cheerful sales jingle chime |
| `sfx_boss_verse_transform` | new | sfx / boss | 1 |  | 95 / 1 | encounter:10 | `boss.verse.transform` |  | 4.5 | phase-change clip (5 s) — Space carrier docking into an orbital showroom, metal clamps, airlock hiss, reactor powering up to a cosmic boom |
| `sfx_boss_verse_barrage` | new (partial takes) | sfx / boss | 2 |  | 90 / 4 | encounter:10 | `boss.verse.barrage.fire`, `boss.verse.heavy.fire` |  | 1 | density barrage / heavy row: bothead hologram capsule — Hologram capsule missile launch, glitchy synthetic whoosh |
| `sfx_boss_verse_sweep` | new | sfx / boss | 1 |  | 90 / 1 | encounter:10 | `boss.verse.ceilingSweep` |  | 2 | ceiling-sweep special "Showroom Supernova" — Supernova explosion wave sweeping out, rising cosmic roar into a bright blast |
| `sfx_boss_verse_gem_charge` | new | sfx / boss | 1 |  | 90 / 3 | encounter:10 | `boss.verse.gemLaser.charge` | `320:730` | 1 | Giant gem laser charging, rising crystalline hum |
| `sfx_boss_verse_gem_fire` | new | sfx / boss | 1 |  | 90 / 3 | encounter:10 | `boss.verse.gemLaser.fire` | `890:185` | 1.5 | Giant gem laser firing, massive crystal beam blast |
| `sfx_boss_verse_drone_volley` | new | sfx / boss | 1 |  | 90 / 3 | encounter:10 | `boss.verse.droneVolley` |  | 0.8 | Small drones firing a quick volley, rapid tiny laser chirps |

## Boss: Rooftop Breakaway · Goldie (chase)

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sfx_boss_rooftop_p1_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:11 | `boss.rooftop.p1.A.fire` | `340:110` | 0.8 | Pursuit Jetpack, row A: gold-navy tracer capsule (JETPACK BOLTS) — Tracer bolt shot, quick sharp zip with sizzle |
| `sfx_boss_rooftop_p1_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:11 | `boss.rooftop.p1.B.fire` |  | 0.8 | Pursuit Jetpack, row B: blue ion streak (PLASMA COMETS) — Ion streak blast, bright electric zip whoosh |
| `sfx_boss_rooftop_p1_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:11 | `boss.rooftop.p1.C.fire` |  | 1 | Pursuit Jetpack, row C: engine flare (ARC BOMBS) — Engine flare lobbed, rocket burst whoosh with crackle |
| `sfx_boss_rooftop_p1_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:11 | `boss.rooftop.p1.A.windup`, `boss.rooftop.p1.B.windup`, `boss.rooftop.p1.C.windup` |  | 1.2 | Pursuit Jetpack tell (shared by rows A/B/C) — Jetpack throttling up, rising jet whine |
| `sfx_boss_rooftop_p1_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:11 | `boss.rooftop.p1.idle` |  | 8 | Pursuit Jetpack idle/engine loop — Jetpack hovering, steady jet thrust roar with whine |
| `sfx_boss_rooftop_p2_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:11 | `boss.rooftop.p2.A.fire` |  | 0.8 | Intercept Glider (Trials), row A: golden pulse capsule — Pulse capsule fired, punchy energy thump |
| `sfx_boss_rooftop_p2_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:11 | `boss.rooftop.p2.B.fire` |  | 0.8 | Intercept Glider (Trials), row B: gold-nacelle rocket — Mini rocket fired from a nacelle, quick ignition hiss and whoosh |
| `sfx_boss_rooftop_p2_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:11 | `boss.rooftop.p2.C.fire` |  | 1 | Intercept Glider (Trials), row C: blue ion beam — Ion beam blast, sustained electric zap |
| `sfx_boss_rooftop_p2_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:11 | `boss.rooftop.p2.A.windup`, `boss.rooftop.p2.B.windup`, `boss.rooftop.p2.C.windup` |  | 1.2 | Intercept Glider (Trials) tell (shared by rows A/B/C) — Glider wings unfolding, servo whirs and jet engine spool-up |
| `sfx_boss_rooftop_p2_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:11 | `boss.rooftop.p2.idle` |  | 8 | Intercept Glider (Trials) idle/engine loop — Jet glider flying, smooth jet engine with rushing wind |
| `sfx_boss_rooftop_intro` | new | sfx / boss | 1 |  | 95 / 1 | encounter:11 | `boss.rooftop.intro` |  | 2.5 | boss arrival, layered under sting_boss_intro — Jetpack igniting with a roaring whoosh and flying past overhead |
| `sfx_boss_rooftop_transform` | new | sfx / boss | 1 |  | 95 / 1 | encounter:11 | `boss.rooftop.transform` |  | 4.5 | phase-change clip (5 s) — Jetpack wings unfolding into a glider, metal panels sliding, jet engines roaring up |
| `sfx_boss_rooftop_barrage` | new (partial takes) | sfx / boss | 2 |  | 90 / 4 | encounter:11 | `boss.rooftop.barrage.fire`, `boss.rooftop.heavy.fire` |  | 1 | density barrage / heavy row: goldbar rocket — Gold bar rocket launch, heavy metal clank and rocket roar |

## Boss: Codebreak Ascent · Bitcoin Sheriff

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `sfx_boss_codebreak_p1_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:12 | `boss.codebreak.p1.A.fire` | `300:100 / 710:100` | 0.8 | Warrant Rig (climb), row A: brass sheriff round (rotary cannon / railguns) — Rotary cannon shot, brass gunshot crack with a ricochet ping |
| `sfx_boss_codebreak_p1_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:12 | `boss.codebreak.p1.B.fire` |  | 0.8 | Warrant Rig (climb), row B: shoulder-pod warning capsule (shoulder missiles) — Shoulder pod missile launch, pneumatic thunk and rocket hiss |
| `sfx_boss_codebreak_p1_c_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:12 | `boss.codebreak.p1.C.fire` |  | 1 | Warrant Rig (climb), row C: sheriff-badge pulse (plasma cannon / chest emitter) — Badge-shaped energy pulse, metallic ring with an electric whoom |
| `sfx_boss_codebreak_p1_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:12 | `boss.codebreak.p1.A.windup`, `boss.codebreak.p1.B.windup`, `boss.codebreak.p1.C.windup` |  | 1.2 | Warrant Rig (climb) tell (shared by rows A/B/C) — Mecha cocking its cannon, heavy revolver hammer click and spur jingle |
| `sfx_boss_codebreak_p1_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:12 | `boss.codebreak.p1.idle` |  | 8 | Warrant Rig (climb) idle/engine loop — Mecha with thrusters hovering in a shaft, thruster hum, data hiss and spur jingle |
| `sfx_boss_codebreak_p2_a_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:12 | `boss.codebreak.p2.A.fire` |  | 0.8 | Siege mecha (summit), row A: brass rotary slug — Gatling rotary cannon spin-up burst firing brass slugs |
| `sfx_boss_codebreak_p2_b_fire` | new (partial takes) | sfx / boss | 2 |  | 90 / 3 | encounter:12 | `boss.codebreak.p2.B.fire` |  | 0.8 | Siege mecha (summit), row B: sheriff-badge stun pulse — Stun pulse blast, electric buzz with a metallic ring |
| `sfx_boss_codebreak_p2_c_fire` | new | sfx / boss | 1 |  | 90 / 3 | encounter:12 | `boss.codebreak.p2.C.fire` | `940:150` | 1 | Siege mecha (summit), row C: blue-white stun lance (ion laser) — Ion laser beam, sustained high-voltage zap |
| `sfx_boss_codebreak_p2_windup` | new | sfx / boss | 1 |  | 90 / 2 | encounter:12 | `boss.codebreak.p2.A.windup`, `boss.codebreak.p2.B.windup`, `boss.codebreak.p2.C.windup` |  | 1.2 | Siege mecha (summit) tell (shared by rows A/B/C) — Siege mecha locking down, heavy hydraulic clamps and alarm beeps |
| `sfx_boss_codebreak_p2_idle` | new | sfx / boss | 1 | yes | 90 / 1 | encounter:12 | `boss.codebreak.p2.idle` |  | 8 | Siege mecha (summit) idle/engine loop — Heavy siege mecha idling, deep engine rumble, hydraulic hiss, spur jingle |
| `sfx_boss_codebreak_intro` | new | sfx / boss | 1 |  | 95 / 1 | encounter:12 | `boss.codebreak.intro` |  | 2.5 | boss arrival, layered under sting_boss_intro — Heavy robot spurs jingling, revolver hammer cocking and thrusters igniting with a deep boom |
| `sfx_boss_codebreak_transform` | new | sfx / boss | 1 |  | 95 / 1 | encounter:12 | `boss.codebreak.transform` | `310:70 (muted)` | 4.5 | phase-change clip (5 s) — Mecha reaching the summit and locking into siege mode, heavy hydraulic locks, servo whirs and a deep boom |
| `sfx_boss_codebreak_barrage` | new (partial takes) | sfx / boss | 2 |  | 90 / 4 | encounter:12 | `boss.codebreak.barrage.fire`, `boss.codebreak.heavy.fire` |  | 1 | density barrage / heavy row: badge bullet — Badge bullet missile launch, metallic ping and whoosh |
| `sfx_boss_codebreak_heat_laser` | new | sfx / boss | 1 |  | 90 / 3 | encounter:12 | `boss.codebreak.p2.heatLaser` |  | 1.2 | Heat laser beam, roaring searing hiss |
| `sfx_boss_codebreak_beam_warning` | new | sfx / boss | 1 |  | 90 / 3 | encounter:12 | `boss.codebreak.beam.warning` |  | 1 | Targeting beam warning, rising electronic whine with beeps |
| `sfx_boss_codebreak_warrant_lock` | new | sfx / boss | 1 |  | 90 / 3 | encounter:12 | `boss.codebreak.warrant.lock` |  | 0.8 | Target reticle locking on, quick electronic beeps into a lock tone |
| `sfx_boss_codebreak_scanner` | new | sfx / boss | 1 |  | 90 / 3 | encounter:12 | `boss.codebreak.scanner` |  | 1.2 | Security scanner beam sweeping, electric hum with beeping |
| `sfx_boss_codebreak_wreck` | new | sfx / boss | 1 |  | 90 / 3 | encounter:12 | `boss.codebreak.wreck` | `165:38` | 3 | Giant robot wrecked, metal collapsing, electrical sparks and crashing debris |

## Ambience

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `amb_menu_bar` | pending | ambience / world | 1 | yes | 20 / 1 | boot | `ambience.menu` |  | 28 | Quiet wooden bar after hours, muffled distant arcade cabinet hum, soft fridge buzz, occasional glass clink, warm room tone |
| `amb_ocean_dawn` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:1 | `ambience.marina.p1` |  | 28 | Open sea at dawn, gentle waves and hull slap, spray, seagulls calling, distant foghorn and a bell buoy |
| `amb_ocean_storm` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:1 | `ambience.marina.p2` |  | 28 | Night squall at sea, gusting wind, heavy rain on water, rolling swell, creaking hull and distant thunder |
| `amb_gallery_hall` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:13 | `ambience.redkev.p1` |  | 28 | Hushed art museum hall, large room reverb, distant footsteps on marble, ventilation hum, faint murmur, a clock ticking |
| `amb_gallery_rotunda` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:13 | `ambience.redkev.p2` |  | 28 | Vast domed rotunda, deep reverb, low organ-like drone, dripping and sloshing ink, slow throbbing pulse |
| `amb_beachbar_night` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:2 | `ambience.lastlight.p1` |  | 28 | Beach bar at night, surf beyond the palms, crickets, clinking glasses and ice, muffled jukebox through a wall, ceiling fan |
| `amb_prism_vault` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:2 | `ambience.lastlight.p2` |  | 28 | Crystal vault, delicate crystalline chimes, chandelier tinkle, electric projector hum, distant casino murmur |
| `amb_bar_closing` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:14 | `ambience.sprotel.p1` |  | 28 | Bar at closing time, chairs scraping, bottles clinking, glass washer running, low chatter fading, a jukebox crackle |
| `amb_prism_vault_party` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:14 | `ambience.sprotel.p2` |  | 28 | Crystal vault turned into a party room, crystalline chimes over a low speaker feedback hum and thumping muffled bass |
| `amb_trench_rain` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:3 | `ambience.mudline.p1` |  | 28 | Sewer trench in rain, steady rain, drips in pipes, sludge gurgling and bubbling, distant machinery in an echoing culvert |
| `amb_floodgate` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:3 | `ambience.mudline.p2` |  | 28 | Giant floodgate hangar, roaring waterfalls as a wide wash, pump thrum, chains clanking, hydraulic hiss |
| `amb_ranch_dusk` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:4 | `ambience.ranch.p1` |  | 28 | Farmland at dusk, wind through wheat, crickets, a creaking windmill, distant cow, idling crane engine |
| `amb_barn_night` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:4 | `ambience.ranch.p2` |  | 28 | Haunted barn at night, water wheel splashing and creaking, crackling lantern flames, owl, wind through wooden boards |
| `amb_neon_street` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:5 | `ambience.neon.p1` |  | 28 | Rainy neon city street at night, rain on asphalt, buzzing neon tubes, hover traffic whooshing by, market chatter, distant sirens |
| `amb_transit_tunnel` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:5 | `ambience.neon.p2` |  | 28 | Underground transit tunnel, rail hum, electrical crackle, distant station chimes, low rumble of trains far away |
| `amb_maglev_concourse` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:6 | `ambience.circuit.p1` |  | 28 | High-tech maglev concourse, wordless chime announcements, maglev hum passing, security scanner beeps, hushed crowd |
| `amb_control_bunker` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:6 | `ambience.circuit.p2` |  | 28 | Underground control bunker, server fans, relay clicks, fluorescent light buzz, distant alarm, electric crackle |
| `amb_castle_wind` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:7 | `ambience.moonkeep.p1` |  | 28 | Castle battlements at night, howling wind, snow hiss, flapping banners, distant bell |
| `amb_forge` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:7 | `ambience.moonkeep.p2` |  | 28 | Smoky forge, bubbling lava, bellows breathing, distant anvil strikes, fire roar and chimney draft |
| `amb_throne_relay` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:8 | `ambience.crown.p1` |  | 28 | Royal power hall, electrical conduit hum, chain clinks, distant furnace, slot machine reels ticking in the walls |
| `amb_crown_sanctuary` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:8 | `ambience.crown.p2` |  | 28 | Cathedral sanctuary, big reverb, astrolabe gears ticking, candle flicker, faint choir-like pad, glass resonance |
| `amb_hatchery_nursery` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:9 | `ambience.hatchery.p1` |  | 28 | Organic nursery, wet squelches, egg shells creaking, low heartbeat-like pulse, insect clicks, spore puffs |
| `amb_catalog_lab` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:9 | `ambience.hatchery.p2` |  | 28 | Laboratory, specimen tanks bubbling, fluid pumps, conveyor rattle, sterile hum, monitor beeps |
| `amb_space_route` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:10 | `ambience.verse.p1` |  | 28 | Deep space route, low cosmic drone, debris pinging, shimmering aurora tones, distant radio static |
| `amb_dimensional_sea` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:10 | `ambience.verse.p2` |  | 28 | Dimensional showroom in space, crystalline resonance, portal hum on both sides, faint cheerful music from nowhere in vast reverb |
| `amb_rooftop_wind` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:11 | `ambience.rooftop.p1` |  | 28 | City rooftop at night, strong wind, traffic far below, distant sirens, occasional helicopter far away |
| `amb_code_shaft` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:12 | `ambience.codebreak.p1` |  | 28 | Vertical data shaft, deep airy wind with reverb, data stream hiss, relay clicks, distant hard drive chatter |
| `amb_code_cathedral` | pending | ambience / world | 1 | yes | 20 / 1 | encounter:12 | `ambience.codebreak.p2` |  | 28 | Digital cathedral, low choir-like synth drone, electrical arcs crackling, deep hum |

## Ambience one-shots

| id | status | bus / group | var | loop | pri / max | scope | triggers | legacy key | dur s | description |
|---|---|---|---|---|---|---|---|---|---|---|
| `amb_os_gulls` | pending | ambience / world | 1 |  | 25 / 2 | encounter:1 | `ambience.marina.p1.gulls` |  | 3 | A few seagulls calling overhead, outdoors |
| `amb_os_foghorn` | pending | ambience / world | 1 |  | 25 / 2 | encounter:1 | `ambience.marina.p1.foghorn` |  | 4 | Distant ship foghorn, long low blast over water |
| `amb_os_thunder` | pending | ambience / world | 1 |  | 25 / 2 | encounter:1 | `ambience.marina.p2.thunder` |  | 4 | Distant rolling thunder over the sea |
| `amb_os_gallery_clock` | pending | ambience / world | 1 |  | 25 / 2 | encounter:13 | `ambience.redkev.p1.clock` |  | 3 | Grandfather clock chiming once in a large hall |
| `amb_os_chandelier` | pending | ambience / world | 1 |  | 25 / 2 | encounter:2 | `ambience.lastlight.p2.chandelier`, `arena.prismVault.chandelier` |  | 2.5 | Crystal chandelier swaying, delicate tinkling glass |
| `amb_os_last_call_bell` | pending | ambience / world | 1 |  | 25 / 2 | encounter:14 | `ambience.sprotel.p1.bell` |  | 2 | Bar last call bell, brass bell rung three times |
| `amb_os_pipe_burst` | pending | ambience / world | 1 |  | 25 / 2 | encounter:3 | `ambience.mudline.p1.pipe` |  | 2.5 | Distant pipe groaning and a burst of gushing water in a tunnel |
| `amb_os_rooster` | pending | ambience / world | 1 |  | 25 / 2 | encounter:4 | `ambience.ranch.p1.animal` |  | 2 | Distant farm cow moo and a rooster crow, outdoors |
| `amb_os_owl` | pending | ambience / world | 1 |  | 25 / 2 | encounter:4 | `ambience.ranch.p2.owl` |  | 2 | Owl hooting in a barn at night |
| `amb_os_train_pass` | pending | ambience / world | 1 |  | 25 / 2 | encounter:5 | `arena.nightTransit.train`, `ambience.neon.p2.train` |  | 5 | Subway train rushing past in a tunnel, roaring rails and whoosh, Doppler pass |
| `amb_os_siren` | pending | ambience / world | 1 |  | 25 / 2 | encounter:5 | `ambience.neon.p1.siren` |  | 4 | Distant futuristic police siren passing in a city |
| `amb_os_maglev_pass` | pending | ambience / world | 1 |  | 25 / 2 | encounter:6 | `ambience.circuit.p1.maglev` |  | 4 | Maglev train gliding past, smooth rising and falling electric hum whoosh |
| `amb_os_klaxon` | pending | ambience / world | 1 |  | 25 / 2 | encounter:6 | `ambience.circuit.p2.klaxon` |  | 3 | Distant alarm klaxon echoing through a bunker |
| `amb_os_dragon_roar` | pending | ambience / world | 1 |  | 25 / 2 | encounter:7 | `ambience.moonkeep.roar` |  | 3 | Distant mechanical dragon roar echoing over castle walls |
| `amb_os_anvil` | pending | ambience / world | 1 |  | 25 / 2 | encounter:7 | `ambience.moonkeep.p2.anvil` |  | 2 | Distant blacksmith anvil strikes, three clangs in a forge |
| `amb_os_reel_bells` | pending | ambience / world | 1 |  | 25 / 2 | encounter:8 | `ambience.crown.p1.reels` |  | 2.5 | Distant slot machine bells and reel ticks, small payout jingle |
| `amb_os_pod_squelch` | pending | ambience / world | 1 |  | 25 / 2 | encounter:9 | `ambience.hatchery.p1.pod` |  | 2 | Organic pod squelching and pulsing wetly |
| `amb_os_monitor_beep` | pending | ambience / world | 1 |  | 25 / 2 | encounter:9 | `ambience.hatchery.p2.monitor` |  | 2 | Lab monitor beeping and a fluid pump hiss |
| `amb_os_radio_static` | pending | ambience / world | 1 |  | 25 / 2 | encounter:10 | `ambience.verse.p1.static` |  | 3 | Distant space radio static with faint garbled transmission tones |
| `amb_os_portal_swell` | pending | ambience / world | 1 |  | 25 / 2 | encounter:10 | `ambience.verse.p2.portal` |  | 3 | Portal humming swell, warping resonant whoosh |
| `amb_os_helicopter` | pending | ambience / world | 1 |  | 25 / 2 | encounter:11 | `ambience.rooftop.helicopter` |  | 5 | Helicopter flying past overhead in the city, Doppler |
| `amb_os_drive_chatter` | pending | ambience / world | 1 |  | 25 / 2 | encounter:12 | `ambience.codebreak.p1.drives` |  | 2.5 | Hard drives chattering and relays clicking in a server room |

## Music (generated by the music worker)

| id | scope | triggers |
|---|---|---|
| `mus_menu_cabinet` | boot | `music.menu`, `music.title` |
| `mus_boss_marina_p1` | encounter:1 | `music.boss.marina.p1` |
| `mus_boss_marina_p2` | encounter:1 | `music.boss.marina.p2` |
| `mus_boss_redkev_p1` | encounter:13 | `music.boss.redkev.p1` |
| `mus_boss_redkev_p2` | encounter:13 | `music.boss.redkev.p2` |
| `mus_boss_lastlight_p1` | encounter:2 | `music.boss.lastlight.p1` |
| `mus_boss_lastlight_p2` | encounter:2 | `music.boss.lastlight.p2` |
| `mus_boss_sprotel_p1` | encounter:14 | `music.boss.sprotel.p1` |
| `mus_boss_sprotel_p2` | encounter:14 | `music.boss.sprotel.p2` |
| `mus_boss_mudline_p1` | encounter:3 | `music.boss.mudline.p1` |
| `mus_boss_mudline_p2` | encounter:3 | `music.boss.mudline.p2` |
| `mus_boss_ranch_p1` | encounter:4 | `music.boss.ranch.p1` |
| `mus_boss_ranch_p2` | encounter:4 | `music.boss.ranch.p2` |
| `mus_boss_neon_p1` | encounter:5 | `music.boss.neon.p1` |
| `mus_boss_neon_p2` | encounter:5 | `music.boss.neon.p2` |
| `mus_boss_circuit_p1` | encounter:6 | `music.boss.circuit.p1` |
| `mus_boss_circuit_p2` | encounter:6 | `music.boss.circuit.p2` |
| `mus_boss_moonkeep_p1` | encounter:7 | `music.boss.moonkeep.p1` |
| `mus_boss_moonkeep_p2` | encounter:7 | `music.boss.moonkeep.p2` |
| `mus_boss_crown_p1` | encounter:8 | `music.boss.crown.p1` |
| `mus_boss_crown_p2` | encounter:8 | `music.boss.crown.p2` |
| `mus_boss_hatchery_p1` | encounter:9 | `music.boss.hatchery.p1` |
| `mus_boss_hatchery_p2` | encounter:9 | `music.boss.hatchery.p2` |
| `mus_boss_verse_p1` | encounter:10 | `music.boss.verse.p1` |
| `mus_boss_verse_p2` | encounter:10 | `music.boss.verse.p2` |
| `mus_chase_rooftop` | encounter:11 | `music.chase.rooftop` |
| `mus_climb_codebreak` | encounter:12 | `music.codebreak.climb` |
| `mus_boss_codebreak_siege` | encounter:12 | `music.codebreak.siege` |

## Legacy synth voices → manifest ids

Every `story-audio.js` `VOICES` key (`freq:end`) and the unlisted call sites, with the id that should replace it. Keep the synth voice as the fallback.

| legacy key | replaced by |
|---|---|
| `500:250` | `sfx_player_fire` |
| `590:860` | `sfx_player_missile_fire` |
| `215:560` | `sfx_player_redlaser_fire` |
| `215:560 (isNaval)` | `sfx_player_torpedo_fire` |
| `260:430` | `sfx_player_bomb_throw` |
| `260:630` | `sfx_player_beachball_launch` |
| `260:630 (isNaval)` | `sfx_player_watermine_launch` |
| `170:72` | `sfx_player_bomb_explode` |
| `195:400` | `sfx_player_jump` |
| `470:155` | `sfx_player_dash` |
| `470:155 (moveSaucer)` | `sfx_player_dash_vehicle` |
| `480:850` | `sfx_player_shield_up` |
| `135:47` | `sfx_player_hit` |
| `520:880` | `sfx_player_revive` |
| `STAGE_BLAST (155+23L:37+12L, muted)` | `sfx_phase_riser` |
| `750:970` | `sfx_boss_hit_weak` |
| `102:42` | `sfx_boss_quake` |
| `97:38` | `sfx_boss_drop_slam` |
| `380:65` | `sfx_boss_rift_column` |
| `138:65` | `sfx_boss_eruption_column` |
| `190:68` | `sfx_boss_mecha_rocket` |
| `230:44` | `sfx_boss_shield_pulse` |
| `300:62 (fallback; per-boss specials below)` | `sfx_boss_ceiling_sweep` |
| `(380+35L):140` | `sfx_boss_arena_hazard_generic` |
| `235:900` | `sfx_boss_death_explosion` |
| `570:130` | `sfx_boss_marina_vault_beam` |
| `320:730` | `sfx_boss_verse_gem_charge` |
| `890:185` | `sfx_boss_verse_gem_fire` |
| `340:110` | `sfx_boss_rooftop_p1_a_fire` |
| `300:100 / 710:100` | `sfx_boss_codebreak_p1_a_fire` |
| `940:150` | `sfx_boss_codebreak_p2_c_fire` |
| `310:70 (muted)` | `sfx_boss_codebreak_transform` |
| `165:38` | `sfx_boss_codebreak_wreck` |

## Counts

| group | sounds | generations | est. credits |
|---|---|---|---|
| UI | 24 | 24 | 38 |
| Player | 53 | 78 | 165 |
| Stingers | 15 | 15 | 85 |
| Boss common | 31 | 54 | 114 |
| Boss: Tidebreak Marina · Fat Head Dave | 16 | 23 | 84 |
| Boss: Red Kev's Gallery · Redkev | 17 | 24 | 87 |
| Boss: Last Light Bar · Morelight | 16 | 23 | 84 |
| Boss: Sprotel Bitcoin · Last Call | 21 | 30 | 101 |
| Boss: Mudline Trenches · Crapto | 15 | 22 | 81 |
| Boss: Sproto Ranch · Halloween 2008 | 18 | 25 | 89 |
| Boss: Neon Tomorrow · Collector | 16 | 23 | 83 |
| Boss: Circuit Gate · Bongraker | 17 | 24 | 86 |
| Boss: Moonkeep Castle · Big Swole | 17 | 25 | 88 |
| Boss: Crown Relay Chamber · Alpha 777 | 16 | 23 | 83 |
| Boss: The Hatchery · High Sproto | 17 | 24 | 85 |
| Boss: Verse Gate · Bot Sales | 17 | 24 | 86 |
| Boss: Rooftop Breakaway · Goldie (chase) | 13 | 20 | 75 |
| Boss: Codebreak Ascent · Bitcoin Sheriff | 18 | 24 | 89 |
| Ambience | 28 | 28 | 1344 |
| Ambience one-shots | 22 | 22 | 126 |
| **total** | **407** | **555** | **3073** |

Plus 28 music ids owned by the music worker.
