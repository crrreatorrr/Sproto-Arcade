# Hatchery / Packet F campaign prototype

Two task types: tiered pod-footing duel → moving floor firing lanes. Existing pressure cab, crane claw and gauge-shaped shell direction persist as placeholder geometry. Root uses48px operator anchor inside the cab, following the moving crawler in Phase2. No final art or signoff is claimed.

Phase1: permanent recovery tiers ensure breaking all pod footing cannot softlock the encounter. Three shell pods provide actual standable top surfaces atY530; shell targets2HP. First pods hatch in order at ticks300,360,420. A shell break disables its footing and opens the incubator for150 ticks; hatch removes its target/footing and opens for100 ticks. Hatching creates a named25-tick warning and90-tick crawling hazard. Every600ticks a new three-pod group arrives in the same order. Seam countdown is printed in the pod. Incubator14HP lies at the upper tier's shot height.

Phase2: floorY600, crawler hatch oscillates horizontally950±130; shell pods move left1.2px/tick and new pods arrive every240ticks. A living shell between player's muzzle and hatch closes the hatch's shooting lane. Breaking the actual shell opens it on the next update; hatching also removes it. Conveyor shells deflect baseline autofire (target `deflect:'auto'`), so only a special (C missile, V bomb) or a pickup cracks one; Phase1 footing shells still take autofire. This prevents baseline shots from bypassing the intended lane objective: with no input, Phase2 loses instead of clearing (it used to clear at tick313, ARC-008). Hatch22HP (18 until 2026-12-22, see below). Returning Phase1-style brood shot begins at tick660 with45-tick windup and180 active ticks, then repeats300ticks.

Verification: `node stages/09-hatchery/test.cjs <runtime/core/world.js>`. Actual runtime seed37 full start-to-clear1425ticks HP5 with no drops; the Phase2 controller fires the C missile when a shell is in the lane. An idle Phase2 check (seeds17/37/777, 3000ticks) asserts no clear and no hatch damage. Separate fixtures verify shell state, shell break, disabled footing, ordered hatch timing, moving shell position and closed→open firing-lane state. No timer-only clear exists; target HP defeat drives each transition/clear. This is a scripted runtime test, not human comprehension or balance evidence.

Animation poses after signoff: crane claw pod settle; seam countdown; shell break; hatch release; tracked cab lowering; conveyor drive; passing hatch open/close; shutdown. Final VFX must match the existing physical footing and target geometry.


## Gameplay pacing — current direction (2026-11-04)

Animation production is stopped. Earlier production-clip references are archived planning, not current deliverables or a gameplay approval blocker.

Near-player hatch hazard warning25→75ticks; shell footing still disappears at its original300tick hatch deadline. The visible hatch box now waits75ticks before moving at the unchanged3px/tick. Conveyor brood-shot warning45→75ticks; speed remains6px/tick, including Phase2. Shell, hatch, break and moving-footing geometry are unchanged.

Phase2 pressure: roller/seed,2.2px/tick,90tick warning,150tick cadence, max2, no earlier than660. Pressure clears near a shell within60ticks of hatching, on pod footing and above the low floor band, preserving shell landing choices and the shot lane lesson.

Verified seed37 base-kit clear1516ticks,HP5 (1425 since ARC-008), plus independent shell/break/hatch footing lifecycle, moving shell and actual firing-lane gate checks. Extended3000tick floor sample emitted6pressure shots, both styles reached active travel, peak2live/2active, first660. Health/targets were retained only in that technical density sample.

Run the stage clear fixture and `node stages/12-codebreak/pacing.cjs` after integrating the shared runtime pacing helper. Automated controllers cover technical base-kit routes; human feel/difficulty playtesting remains outstanding.

## Pickups (ARC-007, 2026-12-08)

Prism Rail and Ricochet Mine are eligible. Echo Decoy is excluded: no attack here is an eligible aimed volley (none calls `w.redirectVolley`), so a decoy would take the slot and a charge for nothing. `runtime/fixtures/decoy-eligibility.test.js` enforces this.

## Firing side (C-02, 2026-12-21)

The Phase 2 hatch faces the lane. It is closed while the pilot is level with or past its left edge (`player.x >= hatch.x`), and the objective line says to get back in front. Shells arrive just behind the hatch and move left, so from behind the crawler none was ever between the muzzle and the hatch: standing at the right wall and facing left cleared the phase at tick 300 with no special and no dodge. The lane, shells, HP and timings are unchanged.

## Finished pods (ARC-011, 2026-12-08)

Once a pod hatches or breaks, its shell target and footing platform leave the world's arrays (they were already inactive), and its flat remnant is drawn for 300 more ticks instead of for the rest of the phase. Over 12,000 fuzz ticks the live set stays at 4 targets / 7 platforms in Phase 1 and 3 / 3 in Phase 2 (previously 64 / 67 and 52 / 52). The seed 37 clear is unchanged (1425 ticks, HP 5).

## Hatch health (C-02, 2026-12-22)

The Phase 2 hatch has 22HP instead of 18. The lane stays open for under 240 ticks after one cracked shell, which is at most 19 autofire hits, so one missile and then standing still used to clear the phase in 3.7 s unhurt. It now takes a second cracked shell. The base-kit clear goes from 1425 to 1475 ticks, HP5. Firing the missile again at every recharge still clears in 3.5 s (2.9 s before): that player does crack each shell.
