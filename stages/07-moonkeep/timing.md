# Moonkeep / Packet F — Jet flight

Level 7 is a jet encounter in both phases with four-direction flight controls. Big Swole's two dragons flap their wings while their cockpits and moving targets follow the patrol. In Machine Trials, Phase 1 has a 72 px patrol amplitude over about 299 ticks. Phase 2 has an 85 px amplitude over about 262 ticks. The player's bounds are X80–820 and Y240–620.

In Phase 1, Iron Fang locks the player's position at cycle tick60, winds up60, bites18, and recovers30. The dragon fires a low breath at tick120 and a high breath at tick177. Each shot locks the pilot’s horizontal position 27 ticks before release and launches from the moving mouth. The neck joint is open at ticks138–234 of each240-tick cycle, with12HP. Changing altitude evades the locked bite. The first actual joint hit emits the introductory reward.

In Phase 2, a full-height, marked sky current replaces the grounded rampart crossing. It first appears at tick120, warns for90ticks, then travels left at6px/tick for210ticks. Until countered it repeats every360ticks. The player must dash through it; shields and ordinary flight cannot unlock the10HP neck joint. A successful dash counter grants the crossing reward, opens the moving joint, and starts a 252-tick breath cycle. The high breath releases at tick28 and the low breath at tick82, each with an altitude cue. Iron Fang returns at tick660 and repeats every300ticks. The slow missile requires a completed counter plus60ticks of settling. Ordinary seed/orb pressure requires180ticks, starts no earlier than660, warns90ticks, moves2.3px/tick, has150tick cadence and a maximum of2live shots.

In Story, both dragon forms climb or dive during their attack windups. Breath, wing guns, and body cannon volleys launch from their firing-frame mounts. Breath finishes with a low strike, and the body cannon aims high before firing low at the same locked horizontal position. Retreat from the cannon when flying close to the dragon. The player uses the jet’s free-flight controller in both phases. The missile streak follows the Story shot lane. The bouncing heavy charge flashes at contact and expands into a violet shockwave.

The dense missile walls move 12% faster, start each wave six ticks sooner, and place missiles in more of the lanes outside the moving opening.

`node stages/07-moonkeep/altitude.cjs` checks close high and low hits, escape routes, and the barrage tuning in both modes. `node stages/07-moonkeep/test.cjs` checks flight controls, moving targets, breath origins and travel directions, the dash gate, and a full base-kit clear. Seed37 clears both phases in975ticks with4HP. `node stages/12-codebreak/pacing.cjs` checks the five-stage pressure population and cleanup. Moonkeep emits both seed and orb styles, peaks at two live and two active pressure shots, and first emits at tick660.

## Pickups (ARC-007, 2026-12-08)

Prism Rail is eligible. Echo Decoy is excluded: no attack here is an eligible aimed volley (none calls `w.redirectVolley`), so a decoy would take the slot and a charge for nothing. `runtime/fixtures/decoy-eligibility.test.js` enforces this.
