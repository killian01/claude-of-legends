# Combat feedback

The first pass covers Ashvyn, Dain and Korrath. Vesk also has feedback when the bonus part of a long Q deals damage. A local key light acknowledges input. Only the simulation can confirm a hit, a dodge or a cooldown refund. This distinction matters on a slow connection.

## What to look for on a PC

Use a fresh profile for the first Solo fight. Check the pick and the starting ranks before using Practice for individual controls. The collection and rotation may affect which kits are available. Try a second round with two people for dodges, rescue jumps and the difference between what the two players see. Use the same camera height, graphics settings and champions for each pass. The shared server has no GPU. Run browser sessions on the PC only.

1. Tap and release an arrow key between frames. The champion should start promptly and stop on release. Turn through a diagonal. Check the same movements at the edge of the planet.
2. Tap a spell in the last 150 ms of its cooldown and move the cursor away. It should fire once at the original aim. Repeat and press Stop or open the menu. Nothing should fire. A tap more than 150 ms early should light the slot red. A stalled connection should discard the tap after 260 ms.
3. Hold Ashvyn's E. The gold section marks the distance that earns a root. Try a near hit, a long hit, a sidestep and a shot intercepted by another enemy. The defender should only get a dodge for escaping a shot that would have hit and flew its full line. Follow a pin with W and a basic attack against the same target. Look for a single combo call. A different target should only give Twinshot.
4. Build Dain's Heat and punch through an enemy champion. Check the shortened Q timer, then use Q to finish a low enemy and check the reset. In Solo or Thornfray use W just before a hit. It should absorb up to 50 at rank one for one second without moving Dain. Repeat a second too early. In Trios, Fives or 5v5 tap W with a closer enemy and an ally in range. The jump should seek the ally. With no ally in range, check for a red preview, a clear explanation on release and no local leap.
5. Put Korrath's wall behind an opponent. Compare Earthgrip beside the wall with Earthgrip on open ground. Follow the stun with Shield Slam. Compare the inner and outer circles of both Earthbreak and Emberfall. Leave Emberfall before it bursts and check for a dodge.
6. Interrupt a melee swing with a move. Its impact spark should be absent. Let the next swing finish. Check that the spark, sound and health loss agree. Repeat with a shield and a lethal hit.
7. Die shortly after a pin or wall stun from a visible enemy. Check the last six seconds of damage by type and the counterplay hint. Respawn, then die to a different source. No damage or tip from the previous life should survive.
8. Repeat on a narrow phone layout and with reduced effects. The call should stay clear of controls. Check the passive emblem on desktop and the status row on touch and in battle royale. Watch for text overlapping the existing kill announcements.
9. Keep an aimed spell held through Stop, Escape, opening chat, switching windows, death or a new bout. Release it and check mana and cooldown. A new press after returning should work.
10. Press Korrath's Q then R immediately on a delayed connection. The slam should resolve without paying for a second windup. Retry R in the last 150 ms of Q and look for the queued cast. Repeat with Dain's team W followed by Q. The rescue shield should land before a buffered punch. Also try an instant cast during a windup.

## Solo Respawn opening

The first 30 seconds start when this seat lands, including a player joining a match already in progress. With the guide enabled and a visible foe, the landing card offers a basic attack and a direct Q on that same champion. Either hit can start the six-second window. Another hit of the same kind refreshes it. Both hits must deal damage. Moving out of sight or dying breaks the sequence. A credited finishing blow can complete it. There is one celebration per seat and no change to stats or rewards.

On the PC, join a running Solo Respawn match with Dain. Wait a second, press W, miss Q and click the red opponent marker. Confirm the marker survives both spells, the reticle follows the click and the instructions change as the target moves. A Q into an impassable wall should give no ready prompt. Repeat in reverse order. Let the card time out, then land a first hit. The remaining step should briefly take the score line while the Dusk warning keeps priority. Close the card manually on a fresh seat and check that the combo guide stays away.

Repeat with two opponents close together on touch. A quick tap for the second hit should prefer the marked opponent while in range. Dragging still aims freely. Check a missed Q, another target, a target disappearing into brush, the sixth second, a death and a return. Verify that One Life, Crews, Thornfray and spectators retain their regular objective.

### From the opening combo to a takedown

Follow Dain in public Solo Respawn. Leave the first approach uncoached. If the champion keeps attacking the opponent who survived the combo, watch for a brief suggestion to press E. It helps the next swing. The suggestion needs a learned and usable ability, melee range, at least 35% health and a completed dash. The player can save E. A further basic attack that damages that opponent within 2.2 seconds can bring back the Q prompt whether or not E was used. This requires an available jab, a clear path and enough reach. The whole follow-up lasts at most 3.6 seconds from the combo.

Try a closer second enemy on a phone. An Attack or Q tap should stay on the held target during the follow-up. Drag to aim elsewhere. Switch opponents, press Stop, go into fog, enter the Dusk and try a root. Check the shield, the two ability slots, the opponent's marker and the ground. A cache or attack arrow must not steal an aimed spell. Check the two-step touch scheme separately from the thumb controls. A target that died to the combo should give no further instructions.

On a clean connection press Q, W and E in rapid succession. The server can accept two spells back to back. With two separate confirmations, an E released within 150 ms of the next available decision can wait for it. Stop, blur or death must still cancel the queued spell. A refusal, another champion's cast or an acknowledgement by itself cannot spend a local token. After a gap between snapshots the client lacks the timing of the earlier casts and starts with a full allowance. A third cast can still be refused in that case. No extra messages are sent.

Use Node 22 and a single worker to reproduce the standing Solo check.

```sh
COL_FOLLOW_BENCH=1 COL_FOLLOW_START=201 COL_FOLLOW_DELAY=6 node_modules/.bin/vitest run tests/solo_followup.test.ts --maxWorkers=1 --silent=false --reporter=verbose
COL_FOLLOW_BENCH=1 COL_FOLLOW_START=221 COL_FOLLOW_DELAY=10 node_modules/.bin/vitest run tests/solo_followup.test.ts --maxWorkers=1 --silent=false --reporter=verbose
```

For a separate comparison, repeat the first command with `COL_FOLLOW_NO_PICK=1`. The driver leaves the current offer unanswered. A seat can already have a Graft from its previous occupant. This check bypasses the display, so it cannot tell whether the player can see the advice while the cards are open.

Each seed starts with 50 ordinary bots. Dain takes a seat at match second 40. The test scripts a load at seat second three and takes the first Graft card at second four. Combat orders start at second six or ten. The driver reads the same personal snapshot and guide as the game, waits eight ticks between orders and requires 400 ms on a follow-up before pressing the button. The comparison keeps the current attack, adds only the repeat Q, or follows both E and Q when offered. No player receives a stat bonus from the guide. Opponents can intervene.

Use the first 30 seat seconds. Include every nonlethal combo with a visible target in the comparison, even if the next prompt never appears. Keep first deaths through second 30 even after the target falls. For a strict finish require credit plus damage by the visitor and no other damaging source on the target's death tick. Earlier third-party damage remains possible. For the five-second comparison include only combos by seat second 25. Check [the results](../../ROADMAP.md#following-through-after-the-combo) against the exact base before drawing conclusions. A scripted extra input has no bearing on whether a human understands it or chooses to return.

### Can a moving bot still be reached?

The earlier placement, slow-arrival and quiet-start experiments in `landing_exchange.test.ts` start with an inactive guest. That selects the softer bot mix for the whole match. They compare changes inside that fixture. The standing match above is the relevant check for entering a running public game alone.

The old landing could leave a walking bot only two metres from the edge of sight and heading away. In Solo Respawn the first four candidate points now face along its path. Every candidate still has to pass the same distance, crowding, light, terrain and sight checks. The remaining four can face any direction. The bot keeps its policy.

Run `COL_OPENING_BENCH=1 node_modules/.bin/vitest run tests/landing_exchange.test.ts --maxWorkers=1 --silent=false` under Node 22. In the initial rules 33 comparison on `f67507e5` both runs used the same opening guide and Dain pick, a 50-seat match, a drop-in after 40 seconds, seeds 1 through 20 and a minimum 350 ms between orders. The script follows the guide from snapshots and aims at the target's current position. Only the placement rule differed. For the control keep the original `src/sim/royale/drop.ts` and `src/sim/royale/grace.ts` on a separate test copy. Use `-t "reports the opportunities"` to select the comparison alone.

| First order allowed | Placement | Combo by 8 s | Combo by 30 s |
| --- | --- | ---: | ---: |
| 1 s | Original | 12/20 | 15/20 |
| 1 s | Along the path first | 15/20 | 19/20 |
| 3 s | Original | 3/20 | 11/20 |
| 3 s | Along the path first | 8/20 | 17/20 |

The new opening builds in rules 34 changed the fights. Hold the build rules fixed when comparing placements. Run seeds 1 through 20 and then set `COL_OPENING_FIRST_SEED=21` for 21 through 40. The first path attempt samples a 1.5 radian arc about the next waypoint. The selected version samples a 0.75 radian arc about the first waypoint at least 5 m away, or the end of the path if closer. The final four draws still cover all directions. Safety checks and bot policy are unchanged.

| Rules 34, delay | Placement | Combo by 8 s, all 40 | By 30 s, seeds 1 to 20 | By 30 s, seeds 21 to 40 |
| --- | --- | ---: | ---: | ---: |
| 1 s | Original | 29 | 18 | 17 |
| 1 s | Next waypoint | 34 | 17 | 18 |
| 1 s | Five metres ahead | 34 | 18 | 19 |
| 3 s | Original | 14 | 13 | 13 |
| 3 s | Next waypoint | 19 | 14 | 16 |
| 3 s | Five metres ahead | 19 | 14 | 17 |

These are scripted opportunities on a small set of seeds. The test omits rendering, loading, network delays and human decisions. A bot can still escape. See the first exchange report below for human outcomes.

## First control after a slower arrival

The original one and three second delays miss most of the historical first orders. Among the 194 Solo Respawn seats that joined after the drop from 2026-11-21 through 2026-12-20 UTC, 170 issued an order. Of those, 103 first did so at least five seconds after seat assignment. The historical load message predates the first-frame confirmation. This includes loading time, and an order may be a Graft choice. The report cannot tell when a player could see the fight.

The updated test uses the same server command handler as play. In each run a Dain pick takes a bot seat at match second 40. The load acknowledgement is scripted after up to three seconds, leaving at least one second of reaction time. The delay below is the total time from seat assignment until the first permitted order. Visibility means the guide has a valid target at that instant. An order waits for one, then follows the guide with at least 350 ms between orders. The quick combo needs a direct Q and an attack within five seconds of the permitted start. A late combo can finish up to the guide's 30 second cutoff. The quick and total counts overlap.

Run `COL_OPENING_BENCH=1 COL_OPENING_DELAY_S=1,3,6,10 node_modules/.bin/vitest run tests/landing_exchange.test.ts --maxWorkers=1 --silent=false -t "reports the opportunities"`. For the second set add `COL_OPENING_FIRST_SEED=21` and use delays `6,10`. Keep the test harness and placement the same for the control. On a separate test copy omit the call to `faceArrival` in the bot brain. Run `COL_DECLINE_BENCH=1` with the same test and `-t "reports the risk"` to check a player walking away.

We compared three distances on the same 40 seeds on `f67507e5`. The control kept the existing landing points and bot policy. The 6.4 m approach started its lateral steps in the first second. For both wider approaches the bot settled for two seconds before stepping sideways. The walk-away test sends a single 25 m move at six seconds, away from the visible foe or east with none in view. It counts damage from any enemy champion in the next five seconds. No seat died in that interval.

| Policy | Target at 6 s | Combo by 11 s | Combo by 30 s | Hit while walking away |
| --- | ---: | ---: | ---: | ---: |
| Rules 34 | 18 | 12 | 26 | 5 |
| Approach to 6.4 m | 33 | 30 | 37 | 7 |
| Approach to 6.8 m | 32 | 32 | 38 | 9 |
| Keep 9.5 m, rules 35 | 32 | 26 | 37 | 4 |

Keep the fight optional. The 9.5 m target falls inside the original landing band and outside Dain's immediate Q range. A player can close, try a ranged opener on another champion or leave. Compared with 6.8 m this cost one completed combo and six quick combos in the script. Five fewer seats took a hit while walking away. That sample is too small to establish the risk to live players. In the first 20 seeds, 18 completed a combo at the six-second delay versus 13 under rules 34. In the next 20 the counts were 19 versus 13. These seeds also informed the choice of distance.

| First order allowed | Seats | Visible, 34 to 35 | Quick combo, 34 to 35 | By 30 s, 34 to 35 |
| --- | ---: | ---: | ---: | ---: |
| 1 s | 20 | 18 to 18 | 13 to 16 | 18 to 19 |
| 3 s | 20 | 10 to 14 | 6 to 10 | 14 to 18 |
| 6 s | 40 | 18 to 32 | 12 to 26 | 26 to 37 |
| 10 s | 40 | 14 to 22 | 12 to 20 | 22 to 30 |

The bot sees only its regular observation. It can keep its distance from a single visible opponent for up to eight seconds of a long Grace. It gives way to another fight, a Seedfall errand, a cache opening or the Dusk. The player's first attack and the end of Grace restore the usual fight decision. At ten seconds, 18 of 40 attempts still had no target at the first opportunity. No new direction marker crosses fog. The test scripts the first permitted action and omits human aim, network transport and rendering.

On the PC, join a moving match with Dain and a ranged champion separately. In scripted repeats wait six and then ten seconds before choosing. Check the first visible target and the input the guide recommends. With nobody in view, note how long it takes to find another opponent and which cue helped. Try walking away and watch for damage before control. Look for an awkward shuffle or a bot repeatedly walking into terrain. The bot must stop issuing approach orders if vision breaks or it sees a third champion. Keep these repeats separate from the unprompted playtest.

## A return after the first fall

Solo Respawn already has a personal mark called a Burr. The killer carries it for 60 seconds from the takedown, including the five seconds spent waiting. Defeating the carrier doubles that takedown's score and grants one extra piece. Only the owner sees the mark. On the first fall the globe stays down, so a player could see the reward and still return on the far side of the planet.

The new first-fall button offers the normal return pick at the marked champion's current location. It becomes active half a second after the fall, with at least a quarter second left to send the pick. It requires a living carrier inside the light the player will return to. It sends one point. The target can move, and the usual terrain, light and clearance checks can move the landing. The button distinguishes a request sent from one echoed by the server. With no click the ordinary return stays in place. The second fall still uses the globe.

On the PC, try the default and chosen returns with the same champion. Check both desktop and narrow touch layouts. The pink marker should only become an attack prompt when the rival can be targeted in sight. Selecting another champion should release that prompt. Try a death in the Dusk, a rival who dies during the wait, opening the pause menu and pressing twice. A marked takedown should give the owner a single confirmation of double score. If it also resets Dain's Q, check both results are visible. Crews, One life, Thornfray and spectators should have no new return button.

Run `COL_RETURN_BENCH=1 node_modules/.bin/vitest run tests/royale_rematch.test.ts --silent=false --maxWorkers=1` under Node 22. For each of seeds 1 through 20 on base `954e214e`, a 50-seat simulation credited the nearest bot with a scripted fall two seconds after the drop. The client took the first-fall option one second later in one run and chose nothing in the other. The 49 bots kept their normal policies. Distances are straight chords to the carrier when the player returns.

| Return | Median distance | Within 15 m |
| --- | ---: | ---: |
| Default | 115.0 m | 0/20 |
| Chosen mark | 11.8 m | 19/20 |

These are early-match placements under controlled conditions. A short distance alone establishes neither sight nor a second exchange.

On the integration base `f67507e5` with rules 34, the same comparison gave a median 111.5 m and 0 of 20 within 15 m by default, against 12.0 m and 19 of 20 with the mark. The script stages a fall after the initial drop and uses straight chords. The meeting button elsewhere uses arc distance.

### After the champion stands again

The earlier placement test now follows ten seconds of play. Run `COL_RETURN_BENCH=1 node_modules/.bin/vitest run tests/royale_rematch.test.ts --silent=false --maxWorkers=1` under Node 22. For each of seeds 1 through 40, run four versions of the same fall with Dain and 49 house bots. The fall is scripted after the initial drop and credited to the nearest living bot. A choice, when made, is at 1.05 seconds after the fall. Exclude the whole set only when the choice is unavailable and report those exclusions. Keep deaths, lost targets and failed walks after that choice.

Run each return with the same automatic test driver starting one second after Dain stands. It asks for the HUD's current foe and uses Q or attack, waiting at least 0.35 seconds between commands. In one version it can also press Walk once within five seconds if it has no foe or prior command. Walk sends the ordinary move order to the displayed position. The test drives the client against the server. Separate input tests exercise the buttons. No script measures which prompts a person notices.

Both the shared checkout and the integration base `f67507e5` under rules 37 gave the counts below with no exclusions. An outcome is damage from a strike or Q against any champion, or a cache opened by Dain, counting a run only once in each window.

| Return | Walk clicks | Outcome by 5 s | Outcome by 10 s | Hit the rival by 10 s | Fell again by 10 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Default | 0 | 0/40 | 0/40 | 0/40 | 0/40 |
| Default with Walk | 40 | 40/40 | 40/40 | 0/40 | 0/40 |
| Chosen mark | 0 | 10/40 | 14/40 | 10/40 | 0/40 |
| Chosen mark with Walk | 32 | 36/40 | 39/40 | 32/40 | 2/40 |

The default walks opened the indicated cache in a median of three seconds from standing. Of 40 chosen returns, 38 were within 15 m, 17 had the rival in sight at the return and only five still had sight at second one. With Walk available, hits on the rival rose from 4 to 17 in seeds 1 to 20, and from 6 to 15 in seeds 21 to 40. Two-way damage with the rival rose from 8 to 24 runs. Mean health lost to all champions rose from 159 to 424 across all 40 runs. Only one run earned the revenge reward. Letting a person choose to walk matters. A fight carries risk and a hit does not establish a win or a preference.

An earlier experiment projected the rival's recent motion from the mark at click time. The projected point changed 22 of 40 landings. Eleven ended over 20 metres away, versus none with the original pick. Hits on the rival dropped from ten to seven. The projection was removed. The ordinary pick and its clearance rules remain.

On the PC, watch an uncoached first fall before testing specific actions. Repeat with the rival moving into fog, moving off camera while still visible, or falling while the player waits. A pink mark can offer a single walk. It should only offer an attack when targetable. Try holding a press across a new invitation, a lost target and spell aim. Steering should interrupt a walk. Leave the nearby cache unopened in a separate attempt. The game must send no movement just because the champion returned.

## Two people in the same Solo match

The invited pair must agree before the server chooses a place. A fresh click orders each walk and each attack. Public duels use a central public cache. When both people accept an invitation labelled “Use both positions once”, the server prefers the site with the shorter maximum straight trip. A plain cache away from announced events takes priority in either case. The marker stays fixed. It can suggest where the other person came from. A visible, targetable rival is still required for the attack action.

On the integration base, run the following comparison with Node 22. Use separate runs for the two choices on the same seeds. The first pair joins together at 40 seconds. In the second group the host waits 13 seconds before the guest arrives. The two groups use different seeds. Compare choices within each group.

```sh
for stagger in 0 1
do
  if [ "$stagger" = 0 ]; then starts="1 21"; else starts="41 61"; fi
  for seed in $starts
  do
    for between in 0 1
    do
      COL_RALLY_INVITE=1 COL_RALLY_FIRST_SEED="$seed" COL_RALLY_STAGGER="$stagger" COL_RALLY_BETWEEN="$between" COL_RALLY_BUTTONS=1 node_modules/.bin/vitest run --maxWorkers=1 --dir tests --silent=false --reporter=verbose tests/rally.test.ts -t 'checks invite replies'
    done
  done
done
```

Each run uses two Dain seats and 48 bots in a match that opened with 50 ordinary bots. Both seats send Stop at entry. The driver accepts the first offer after 62 guest ticks, waiting up to another nine seconds in the staggered case for an unavailable host. Both people always accept, including a fresh attempt if the server offers one. Count every start. The primary outcome is a damaging reply by the invited pair within five seconds of the other person's hit, before the first agreement expires. Count a second attempt separately, including a death after sight but before contact.

With the buttons enabled, each side sees its own server view through the actual duel row in a simulated DOM and can press Walk and Attack once each after 400 ms of continuous availability. The driver skips network latency, camera controls, overlays and voluntary disengagement. With `COL_RALLY_BUTTONS=0` it issues one immediate move and attacks on simultaneous visibility for comparison with the earlier experiment. The separate default test at seconds 90 and 96 covers admission across the first closing. [Read the evidence and limitations](../../ROADMAP.md#giving-an-invited-pair-time-to-meet).

On a PC and a phone, let one guest decide whether to meet. Record the decision before asking how the place was chosen. For the directed test, try joining near a change of light, leaving an offer of cards open, and deliberately reopening it. Try clicking Attack while holding a walk key, then releasing it. Repeat with a closer bot and an aimed spell on the phone. Check that the selected player stays the target of an ordinary tap until a switch, loss of eligibility or expiry.

## A voluntary second match

Complete Solo Respawn after a drop-in. With no saved score the first point should suggest reaching two. With zero takedowns the first result button asks for a takedown next time. Otherwise the target is one above the personal score since landing, including score bonuses and excluding stand-in points. Check the separate ladder note under the button. Pressing Play again should keep the same pick and briefly show the target on landing and after each score change. Crossing it by a double score counts. The end card also acknowledges a goal reached by the final takedown.

Leaving the replay loop clears the promise made by that button. Separately, a positive Solo score on the champion actually played sets a practice target on this browser, even without a result. Return through selection and check that switching champions changes the target and that Crews hides it. Rejoining a seat already holding points should suggest the next point. No automatic replay, extra currency or stored profile field. See [the roadmap](../../ROADMAP.md) for the separate audience counters.

For comparison, seat reports ending from 2026-11-21 UTC up to 2026-12-21 UTC, end exclusive, included 196 Solo Respawn drop-ins. Of the 98 with a first death, 19 ended within five seconds and 18 more within ten seconds of that death. Across both groups 30 connections closed and seven players chose the menu. Eleven of all 196 seats reached match end. A seat can be a guest or another visit by the same person. A closure can be a network loss.

After rollout, use the same group and comparable dates with the retention helper. Compare the share of first-death seats ending within ten seconds by ending kind. Check menu exits separately from closures and compare the share reaching match end. The report cannot identify who was offered or accepted a return. For the rematch, measure voluntary replay clicks and actual subsequent starts separately where available. Confirm what happens in a PC playtest before interpreting the numbers.

## Playtest question

Give a new player a few minutes without explaining the combo. After their first injury, note whether they have control and what they attempt within five seconds. Record a move, a block and damage separately. After the fight, ask what they would do differently next time. Record whether they can name the cause of the last hit and whether they start another match on their own. Compare first-time players in the same mode and similar latency ranges. Separate a voluntary replay from an automatic return to the queue.

## Automated coverage

Run `node_modules/.bin/vitest run --maxWorkers=1 tests/cast_window.test.ts tests/cast_overlap.test.ts tests/cast_key_interrupt.test.ts tests/solo_guard.test.ts tests/royale_bot.test.ts tests/royale_pick.test.ts tests/duel_*.test.ts tests/opening_duel.test.ts tests/landing_exchange.test.ts` under Node 22 for the focused headless checks. These cover the simulation, private snapshots, input timing, aim geometry and call selection. Visual timing and the urge to play again require a playtest.

## Reading the first exchange

Use the [retention analysis helper](../../.claude/skills/retention-analysis/SKILL.md) for completed online seats. Start with Solo Respawn drop-ins and separate comparable builds by their deployment windows. Count seats without champion damage in either direction and seats ending before 30 seconds. Also compare the first event within five seconds of an early enemy hit. A block can prevent all damage. A player can also choose to move away. Check the attempted response in a [PC session](../../.claude/skills/playtest/SKILL.md) before interpreting the numbers.

For Dain, watch for the flame while W lasts and one “W · Damage blocked” message on the first hit the shield actually absorbs. An older shield taking the whole hit, an early W expiring unused and an enemy hitting just after expiry should all leave that message absent. The Solo shield has no landing shockwave or explosion. Compare against the rescue jump in Crews.

## Bot checks for the Solo guard

The initial design spent W whenever a target was close. Too many fights timed out. The current bot uses the same visible threat and reaction roll as a sidestep. It guards if it cannot walk clear in time and has enough mana left for Q.

In the local comparison on base `954e214e`, the Respawn landing test used normal bots on both sides, 12 opponents and seeds 1 through 20, with the same sides in both runs. Reproduce with `node scripts/royale_duel.mjs --only dain --stage landing --seeds 20`. Count timeouts separately.

| Landing | Dain wins | Losses | Unresolved | Wins among resolved |
| --- | ---: | ---: | ---: | ---: |
| Before Solo W | 149 | 71 | 20 | 67.7% |
| Timed Solo W | 143 | 71 | 26 | 66.8% |

The final rate still exceeds the project's 65% target. Dain won all 16 resolved fights against Ashvyn and 18 of 19 against Vesk. Review those pairings with human players before adjusting the whole kit. Recheck the level and number of items when comparing later fights. The post-calm stage estimates equipment from a match, so the two builds can choose different amounts.
