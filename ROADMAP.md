# Claude of Legends | Retention

Target the next voluntary match, including after a win, and a real opponent in Solo Respawn. Start where an anonymous player can play now. Maintain one shared pool. No paid power.

## Sequence

| Order | Work | Acceptance | State |
| --- | --- | --- | --- |
| 1 | Combat | Reliable inputs on desktop and phone, moves with readable consequences, a first duel and an actionable return after a loss | Implemented, PC check pending |
| 2 | Variety | Two different ways to approach the same opponent at the opening choice, reproducible in replay | Implemented, PC check pending |
| 3 | Progression | A concrete next goal for a returning guest, credit survives an interruption | Implemented, PC check pending |
| 4 | Champions | Remember a successful move before a first point, show personal goals and replay the champion actually played | Implemented, PC and touch checks pending |
| 5 | Multiplayer | Truthful presence, invitations before and during public Solo, voluntary encounters and a mutual replay | Implemented, two-person check pending |
| 6 | Onboarding | A first useful action, discoverable on both input types without a tutorial wall | Implemented, PC and touch checks pending |
| 7 | Results | Measure the weakest steps separately and revisit the implementation | Revised encounters, score, voluntary replay, first fall, closed tabs, first crests, combo follow-up, invitations and shared starts. Live comparison pending |

## Evidence

- Historical server seats, UTC 2026-11-21 through 2026-12-20, Solo Respawn drop-ins only. 44 of 196 seats neither dealt nor received champion damage, including 31 that ended within 30 seconds. Of 98 with a death, 37 ended within 10 seconds of dying. 11 of 196 reached the match end. Seats can include reconnects. Intent and player retention cannot be inferred.
- Among these 196 seats, 70 recorded a first takedown. Of these 70, 10 reached the match end, 48 connections closed and 12 went to the menu. Seven seats ended within ten seconds of the first takedown (six closed connections, one menu) and 44 lasted at least another 30 seconds. All 196 lack the new human encounter fields. The number of actual human exchanges is unknown. A connection closing gives no reason for leaving.
- Across both entry types over the same UTC period, 200 of 205 Solo Respawn seats had recorded a load. Only 4 of the 200 overlapped another loaded seat for at least 10 seconds, and 2 for 30 seconds. Both 500 ms and 2 s tolerances on the inferred start of the match gave these counts. One malformed record was skipped in the source log. This is a timing estimate. Reconnects, parallel matches and uneven simulation speed can confound it. Run the seat helper with `--overlap` and no entry filter to reproduce it.
- For the same period, 194 of 196 drop-ins joined after the ten-second drop. Of 170 with a recorded order, 103 waited at least five seconds from assignment to the first order, including 55 at eight seconds or later. Another 24 had no order. The v4 load acknowledgement could precede rendering. The first order can be a Graft choice or a refused command. These times combine loading and player response. Reproduce with `inPlayDropIns.byFirstOrder` in the [analysis guide](.claude/skills/retention-analysis/SKILL.md).
- Of those 194 seats, 128 sent no Graft order, 51 sent one and 15 sent more than one. Among seats held for at least 30 seconds, 24 of 33 on mobile and 51 of 104 on desktop never sent one. Only 4 to 63 of 194 can be placed in the first 30 seconds for an attempt. The historical records have no timestamp for a confirmed pick. The server counts the command before checking the card. Neither a deliberate choice nor the reason for skipping a choice can be recovered. Reproduce with `inPlayDropIns.graftAttempts` over the same UTC window.
- See [combat feedback](docs/design/combat-feedback.md) for controlled experiments and the distinction between rules versions. With rules 34 on the integration base, the scripted targeted return put the player within 15 m of the marked opponent in 19 of 20 cases versus zero by default.
- The human checks run on a PC or a phone. Record unprompted second starts after both wins and losses, changes of tactics and confusion. Keep live comparisons separate by mode, entry and release. Use aggregate data only. No deployment without approval.

## Implementation log

Revisit each step after tests and review. Keep deployment and player validation separate from implementation.

### 1. Combat

The [latest follow-up](#following-through-after-the-combo) keeps the player's chosen target, gives Dain a next action after two hits, and fixes a fast third spell that could show as sent before the server would take it.

The existing cast buffer, three starter kits, duel guidance, revenge and score chase are the starting point. Review found that a quick touch release could drop a spell, keep a stale direction or survive a pause. Five of six initial reproductions failed before the fix. All nine touch cases now pass under Node with mocked projection. Vesk's long Q now confirms damage from its bonus branch, including when a nearer champion is pierced. A full shield or a lethal base hit earns no bonus cue. Tested with the actual simulation and visibility filter. On hardware, check short swipes and cancellations, then ask what the gold segment did and whether the player changes range on the next shot.

Follow-up on phones found an automatic attack could prefer a protected or revealed stealth target at two metres over a legal one at four. Automatic targeting and the combo guide now skip both while the status lasts. Manual aim is unchanged. Maera's quick W in Solo Respawn now puts her healing spring at her feet. The simulation confirmed the first healing pulse with a foe six metres away. Check the same quick tap while walking and a deliberate drag on hardware.

#### A slow first order

The original placement worked well with an immediate order, but a roaming bot could already be out of sight after loading. Under rules 35 a healthy, isolated house bot can stay around 9.5 m from a single opponent visible in a long Arrival Grace, sidestepping at intervals after two seconds. It gets no hidden information and cannot attack through Grace. The approach stops when the opening ends, at eight seconds at the latest. Another threat, a closing light, a cache opening or a Seedfall errand can interrupt it. Normal returns, Crews, One life and Thornfray do not get this behavior. Combat numbers, human controls, the initial placement and the duration of protection are unchanged.

#### The first five seconds back

The original revenge button chose a nearby point. Being close did not always make the rival visible. A visible rival outside the camera now has one pink attack arrow. Aiming a spell, losing the target or entering fog disables the attack. When the rival falls during the wait, the death screen explains that the bonus remains. If the mark is still hidden after the player returns, the existing private mark can offer a single walk to its displayed location. A player who did not choose that point can instead walk to a nearby unopened cache. There is no automatic command or pursuit. The prompt yields to combat, active invitations and other controls. It lasts at most five seconds after the first observed return. Pending Graft cards stay folded during those seconds unless opened.

### 2. Opening builds

Solo Respawn now reserves a way to press a fight and a way to escape when both are eligible. The first draw, exclusions, role weights and number of random rolls are preserved. Bots leave that decision open during the drop. Taking a seat during play still respects its build and the arrival offer. A player can back off with Second Breath, or finish a weakened opponent to heal with Bloodsap. Cards now state an action and effect.

The old draw offered both plans on 46 of 200 fixed Dain seeds, the new one on 200 of 200. This is coverage, not player preference. Tests include a live takeover, late exclusions, bot decisions and replay with picks. Rules 34 supersede 33. Check on PC whether a player voluntarily changes tactics on their second attempt. Review if one plan dominates or the mobile chip goes unnoticed.

Five failing shortcut cases exposed invisible choices. Keys 1 to 3 now require visible, expanded cards. Later folds immediately. A tap can reopen the chip without waiting for another server update. Check that the player can find the chip after a fight on a short screen before changing the draw again.

#### First offer during play

The folded Solo Respawn button now says "Pick a power" and previews a pair of options in the current hand. It stays out of the way of the first fight. After a confirmed local choice of Hunter's Eye, Last Rush, Second Breath or Bloodsap, its free space gives a condition to try for up to 12 seconds. The reminder makes no claim that a bonus fired. A new offer takes priority. The low health guide explains where to heal and distinguishes the three-second Second Breath delay from the five-second speed delay.

An offer can change while a click is in flight. New clients send the cards displayed, the offer time and the number already held as one key. The server drops mismatches before replay recording. Old clients still send only an index. The HUD allows a deliberate retry after two seconds, forgets pending choices on reconnect and skips the initial inventory. A bot covering a disconnect cannot earn a personal reminder or the first accepted pick for the next connection.

On the local base the test used five standing matches with 50 bots, 24 times per match from 10 to 470 seconds after landing, and three champion choices at each checkpoint. Each branch started with the same simulated match state. All 360 new keyed choices of the first card were confirmed in the next personal snapshot. A stale key before each choice and a duplicate after it left the build and replay unchanged.

| Champion | Offers with both plans | Distinct trios | Last Rush inherited | In cooldown before takeover | Still in cooldown under rules 36 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dain | 120/120 | 21 | 0 | 0 | 0 |
| Ashvyn | 102/120 | 35 | 90 | 47 | 0 |
| Sylra | 120/120 | 19 | 12 | 6 | 0 |

All 45 first-minute cases offered both plans. In the 18 later exceptions the seat already had both escape cards. Keep the exclusion against repeats. Rules 35 passed the bot's remaining Last Rush cooldown on to the person in all 53 affected cases. Rules 36 clear the prior owner's Graft cooldowns, remembered root targets and attack chain on a fresh Solo Respawn takeover. The build remains intact. A rejoin keeps the player's cooldowns. This trial measures available choices and command handling. It cannot establish enjoyment, readability or an increase in retention.

Reproduce on Node 22 with `COL_GRAFT_ARRIVAL_BENCH=1 node_modules/.bin/vitest run tests/graft_arrival.test.ts --maxWorkers=1 --no-cache --silent=false --reporter=verbose`. Use the same code revision, map and rules for comparisons. Different revisions can lead to different bot inventories.

#### Returning to the same seat

The public match can keep running while a player returns to the menu. In the standing service test, a Guest took Dain at second 40 of seed 17 and chose the first card. Each of three menu exits gave the bot one second to play. The same unit came back every time. Before the fix its build grew from three to four, five and six Grafts without earning an offer. The disconnect control held three on all four visits.

Rules 37 give each Solo Respawn unit a single Arrival choice per match. A fresh takeover can swap that pick for one of the same three cards if all remain legal and the queue is empty. A held connection resumes the existing build. Earned or pending offers take precedence, and a short draw pays fallback loot only once. The repeated test now holds three throughout. Changing card on visit four replaces one Graft. A prior click cannot decide the new offer. The replay reproduces the final build and checksum. Separate restore tests cover the original draw, random state and card eligibility. Check whether a human understands a swap when offered the same trio.

### 3. Progression

The [first Solo crest](#keeping-a-first-takedown-before-a-result) is saved during play. Prism rewards breadth across champions. Neither changes mission totals. A first-tick handover fix also preserves personal points when a player takes over a seat.

Daybreak is a cosmetic portrait frame for finishing a public match on two different UTC days. The previous finish already stored on the guest or account is enough. There is no streak to lose. Tested losses, skipped weeks, single unlock and preservation of the equipped frame. The home summary surfaces the reward on return.

Review found disconnects could cost mission credit or award a bot's work. A reserved Solo Respawn seat now preserves eligibility, connected score, points and activity time through rejoin. The scoreboard still ranks the seat. The personal record and replay target exclude stand-in score. A player must return before the end for completion credit. Tested guest, multiple rejoins, expiry, new owner, One life and Crews. Check that the player understands the two scores after a real phone interruption.

#### The second minute

The same historical group had 81 of 196 seats reach 60 seconds, and 29 of those 81 reach 120 seconds. Of the 52 that stopped in between, 46 connections closed and six seats went to the menu. A total of 26 had a takedown by the time they left. Use the same 60-second observation window for both groups when comparing events. Reproduce with `all.secondMinute` for `royale/respawn/solo/drop-in` in the analysis helper.

| Seat length | Seats | First takedown by 60 s | First death by 60 s | First cache opened by 60 s |
| --- | ---: | ---: | ---: | ---: |
| At least 60 s and under 120 s | 52 | 22 | 23 | 7 |
| At least 120 s | 29 | 14 | 13 | 6 |

These are elapsed simulation times. The data do not say how many people wanted a cache or why they left. Three fixes address problems reproduced independently.

- A cache arrow click now takes over from an already held direction. Releasing the old key or stick no longer stops the new walk. A fresh direction still overrides it. The guide waits for a regular or golden cache in the light and explains the 1.5 seconds of stillness. Both steering tests failed before the fix. With a fixed camera and synthetic sphere in Node, each reached the cache and completed the opening under the simulation's rules.
- A rank since landing could read as overall first place under the win condition. Drop-ins now see the rank only beside its time window. Tied scores can skip places. A fourth-ranked player behind three tied leaders now sees the gap to climb, and the result gives the next higher score. Neither line guesses that third place exists. Overall standings, victory and payouts are unchanged.
- Reloading a held Solo seat could leave its pause and result panels at zero points despite the bank already paying the player. On a rejoin only the owner receives the credited points and the ladder total as of the last award on that seat. The HUD restores any missing amount before new awards, with no second pop or payment. The next live award updates the bank total. Tests cover a reload, repeated reconnects, new owners, missing fields and a bot replacement.

On hardware, steer and click a cache arrow, release the stick and try a fresh input. Check that the player understands the reward and what interrupted an opening. Ask after play which standings decided the match. On a separate scripted run bank points before a reload, then open a cache and compare the panel totals on both sides of the interruption.

### 4. Champions

The gold shield on a portrait marks a Solo crest. A champion can have one before a mastery rank. The Plan tab keeps the shield and a move to try. The public Solo selector shows progress toward Prism between one and three different champions. Friend invites keep their own instructions.

Show the selected champion's next rank and best in this mode using the existing progress request. A returning player gets a kit-specific move to try. All 13 released champions have one available at landing. Dain is marked as a starter. The result names a rank just earned, and a substituted champion is named at entry. Tested changing picks, missing records, max rank and fallback. Verify delayed progress responses and phone layout in the real picker, and whether a player wants to try the suggested move.

#### Return before a first result

The result screen had no chance to offer a replay on 60 of 70 historical seats with a takedown. A guest can now score one with Dain, leave, see a target of two on the next Dain pick and pursue it at landing. The last positive personal score for the champion actually played is saved on this browser as soon as it rises. It can go down in a later game. A game with no personal points leaves it alone. The target stays fixed during play. A direct Play again keeps the target the player clicked, including zero as a starting score. A resumed seat already holding points can aim for the next one.

The selection also shows the champion's suggested move before profile data arrives. The guide and practice score ignore points scored by a stand-in. The server still requires a finish for official records and mastery. This practice target is shared by people using the browser, never sent to the counter and optional if storage is unavailable. It cannot reach the 126 historical seats without a recorded first takedown on that attempt. Keep the opening and first-death checks separate.

#### Return before a first point

The 126 historical drop-ins without a recorded takedown had no new practice score to chase. No historical field tells us how many landed an attack and Q on the same enemy. With the guide on, the first confirmed opening combo now leaves a reminder for that champion on this browser, even after an early exit. A returning Solo pick shows `Combo landed` and a move for that kit. A local score or a mastery record takes priority. Hiding or resetting the guide also hides or clears the reminder. The global flag for a learned opening still works. No extra points, counter events or champion identifiers are sent.

On phones a spell could replace the only visible goal. Plan now returns to the champion's current advice without reloading the model. A late profile response respects the open spell. Play again uses the champion, skin, sigils, mode and crew of the seat actually played. Returning to a held seat after choosing another champion leaves the saved menu choice intact. A replacement champion never inherits the previous champion's replay score. A held seat never counts as a fresh replay draw.

An opening tip that sounded plausible failed at level three. Without E, Rhoka lost the first bleed before W could hit after three attacks. In the two-seat Wanderseed test with no Grafts, using E first and pressing W as the third swing starts hit 50 ms after that attack and 450 ms before the first bleed expired. Waiting for the third hit left 150 ms. W dealt 169.16 damage against a stationary Dain at two metres, versus 151.66 without E. The timing comes from simulation ticks. Try it on a moving opponent with real input and network delay before judging the advice.

For the PC and phone check, leave after a confirmed combo with zero points, reopen the same champion, inspect a spell and return to Plan. Switch champions, try Crews and hide the guide. Separately, reconnect to a held seat after changing the menu choice, then replay. Check which champion and goal the player expects and whether they try the suggested move unprompted.

### 5. Human encounters

The host can [share a link from champion selection](#starting-together-before-a-match). Players who started together have a [mutual replay option](#keeping-a-pair-together-for-a-second-match) at the result. Play still enters immediately. All routes use the same public Solo Respawn pool.

The home button now counts people in the selected Solo match separately from the total. The count can change during selection. In play two eligible volunteers can agree to meet at the same public landmark. A separate click walks there. No new queue, tracking marker, forced movement, immunity or extra score. Blocked owners, bot seats, grace, disconnects, deaths, phase changes and expiry are covered by server tests.

With COL_RALLY_BENCH=1, tests/rally.test.ts uses 20 seeds, two scripted Dain seats and 48 bots. Both seats order one walk, then attack on mutual sight. The initial local trial produced two-way damage in 14 drop-ins and 9 starts at landing. After the placement revision, the integration trial produced two-way damage in 13 drop-ins and 9 starts. Of those, 12 and 9 respectively met the stricter five-second reply definition. Stationary controls each scored 0 of 20. Six drop-ins and eleven starts lost a participant before meeting. The UI offers a fresh opt-in after interruption. Real take-up, walking through danger, reaching the marker with two devices and perceived fairness remain open questions.

#### Second pass after measuring overlap

The very low estimated overlap makes it unlikely that walking improvements alone will deliver regular encounters. A lone player now gets an Invite a friend shortcut while the instruction line is free between seconds 15 and 27. Copy invite remains available in the in-game menu until entries close. A friend opens the Solo picker and explicitly presses Join friend, as a guest or with an account. The server checks the inviting seat, remaining time, free seats and blocks. If a link is stale, it declines the request without creating a different match. An existing held seat keeps its priority and the player gets a notice. Leaving or reconnecting retires the link. Copying sends nothing to another person. The match stays public and a rendezvous still needs separate consent.

Both volunteers see a common public landmark, with plain caches away from announced events preferred. Public requests use no champion position to select it. A later [invitation experiment](#giving-an-invited-pair-time-to-meet) allows two invited players to use their positions once. An explicit attack button appears only when the rival is visible and targetable. A held key or thumb no longer stops an intentional walk when released.

On the integration base, the alternative attack-move order instead of a walk reduced five-second exchanges in the first 20 seeds to 3 drop-ins and 2 starts, so the button retains a normal move. Across 40 seeds, preferring less contested sites changed 11 of the 80 destinations. Deaths before a meeting fell from 14 to 13 drop-ins and from 21 to 20 starts. This small difference needs human confirmation.

The revised simulation issues attacks only when both seats get the rival action and ends at cancellation, including after sight. Run the meeting trial twice, with `COL_RALLY_FIRST_SEED=1` and `COL_RALLY_FIRST_SEED=21`. The two volunteers gave immediate consent and followed the prompt. No actual player invitations or clicks were observed in this experiment.

| Entry | Offered | Mutual prompt | Both dealt damage | Reply within five seconds | Death before meeting |
| --- | ---: | ---: | ---: | ---: | ---: |
| Joined in play | 40 | 26 | 25 | 24 | 13 |
| At landing | 40 | 20 | 20 | 19 | 20 |

Neither stationary control recorded a reply in 40 trials. Those controls measure what happens with no input. They do not model ordinary players.

The seat report now flags a successful link admission. Compare the number of these seats with a five-second human reply to the number admitted. This can be a reply involving any human opponent in the match. The report does not count links copied, identify the inviter or record the code. Historical rows with missing human fields are excluded from this calculation.

#### Meeting the person who sent the link

A three-player service test reproduced a wrong pairing. While B was looking for a public duel, C followed A's invitation and asked to meet. B and C got the marker before A had agreed. The link admitted C to the right match but did nothing to select A as the opponent.

The first available invitee and host now get their own offer. The game stays public. Each has to agree, then choose to walk. The server checks both connections and the current offer on each action. Public requests cannot claim them. A second guest can join without displacing anyone, and an existing request by the host takes precedence. Selecting Public releases both players. An untouched offer expires 60 game seconds after admission. The first request gets 30 seconds, then the meeting gets 60 seconds, each capped by the phase. Death after the offer, blocking, a lost connection or a phase change ends it. No marker tracks an unseen player.

Pasting a link at either home screen opens the same pick as a fresh tab. Only Join friend asks to enter. A reserved seat keeps its priority and the returning player gets an explanation. The menu tells the host when a copied link expired on reconnect or copying will restore hidden duel offers. A fresh copy cannot accept a duel.

The seat report now also distinguishes admission, a mutual option on the server, agreement, damage and a reply by the invited pair within five seconds. Count the highest stage once per guest connection, using the previous stage as the denominator. This cannot tell whether the option was visible. The 196 historical drop-ins have no comparable invitation observations. Keep the existing any-opponent reply measure separate. The [observer sheet](.claude/skills/playtest/solo-observer.html) counts a visible option, agreement with the intended opponent, a wrong pairing and mutual damage on the first attempt.

#### When a volunteer dies on the way

The invitation trial runs two scripted Dain drop-ins and 48 bots in the full simulation. Both arrive at 40 seconds and agree after 62 ticks. On the integration base, 15 of 40 first meetings ended in a death before both volunteers saw a target. After a death before any mutual contact, offer one fresh attempt to the same pair on their return. It is available for at most 20 game seconds from the death, within the same phase. Neither the old ticket nor a previous agreement can accept it. Any damage between the two during the meeting, even a single hit, rules out this retry. Dismissing an offer or leaving a duel never schedules another.

| Seeds | First agreements | Mutual sight | Both hit | Five-second reply | Death before meeting | Fresh agreements | Extra replies | Death on retry before meeting |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 to 20 | 20 | 15 | 15 | 15 | 5 | 5 | 1 | 1 |
| 21 to 40 | 20 | 10 | 8 | 8 | 10 | 10 | 3 | 3 |

With immediate acceptance every time, the same 40 starts went from 23 to 27 with a reply. This comparison extends the observation through a second walk for the 15 interrupted pairs. It measures the opportunity under scripted play. It cannot establish demand, additional deaths caused by the prompt or a retention gain. The earlier public meeting trial used an earlier balance revision. Keep it separate. The offline sheet records voluntary retries and a second death on the way, separately from the first encounter.

Reproduce on Node 22 with `COL_RALLY_INVITE=1 COL_RALLY_FIRST_SEED=1 node_modules/.bin/vitest run --maxWorkers=1 --dir tests --silent=false --reporter=verbose tests/rally.test.ts -t 'checks invite replies'`, then repeat with `COL_RALLY_FIRST_SEED=21`. The test checks the invited guest's reply flag against the independent two-player damage tracker.

#### Meeting at the start of Rush

The busiest UTC hour by estimated first load was 18:00 to 19:00 with 19 of 200 loads on ten days. Fifteen of those seats sent an order. This hour already overlaps 5v5 Community Night in summer. Keep one public meeting time by using Battle Royale Rush, the existing daily event at 18:00 in Paris, for the Solo invitation. The figure for 18:00 UTC does not describe this event.

On the same historical window, estimated load times fell into these Paris windows. Dates are the 30 UTC days of seat ends above. Some boundary days can be incomplete. A seat can overlap a peer that loaded in another window.

| First load in Paris | Loaded seats | Local days with a load | Days with at least two loads | Seats with estimated 10 s overlap |
| --- | ---: | ---: | ---: | ---: |
| Rush opening, 18:00 to 18:10 | 2 | 2 | 0 | 0 |
| Rest of Rush, 18:10 to 19:00 | 6 | 4 | 2 | 0 |
| Outside Rush | 192 | 30 | 29 | 4 |

Both guest and account home pages now show the local time below the Battle Royale modes. Calendar downloads the existing one-hour event with its ten-minute reminder, directions to Solo and no player link. During Rush a separate Play Solo button opens the picker on Solo, including for a player who normally chooses crews. Regular mode buttons stay available. The first ten minutes have a shared start prompt, then the remaining minutes are shown. The server supplies the schedule over the existing community request. No new queue, human count, server notification, calendar subscription or Discord message is created.

Use the repository's [analysis helper](.claude/skills/retention-analysis/SKILL.md) with `--overlap` and compare `rushParis.start` against its own baseline over equivalent windows. Track days with at least two loads, sustained overlap per loaded seat, and five-second human replies per measured seat. All 200 historical seats lack direct human measurements. The three windows differ in duration. Multiple loads can belong to one person. A load does not show whether anyone clicked the calendar or whether the event caused a return.

### 6. First actions

The opening cue follows the available target and current input. Test a click, a held and released Q, a quick tap and a directional swipe. The follow-up asks for the missing part of the combination on the same opponent. A completed combination retires the long card on this browser. A timeout, a near miss and closing it do not count as learning. Re-enabling the guide resets its memory. Tests cover both orders, a missed spell, cover, cooldowns, movement, target loss and dismissals. A real device must confirm that a novice can find the indicated button without coaching.

#### When the first opponent has moved away

The initial card could spend eight seconds explaining the rules with no action to try. The later cache step normally waits another two seconds. If the guide is active and no opponent is available, the same card now points to a first normal or golden cache in the light. The words follow the mouse setting or touch controls. Once an opening begins it asks the player to stay still. The cue gives way to the duel, the Dusk warning and an active meeting. It adds no time to the card, reveals no enemy position and never orders a move.

### 7. Results and first revision

Only 11 historical drop-ins reached match end. A replay goal at the result alone misses much of the observed play. A first run now briefly invites a player who has scored once to reach two. A direct replay keeps its personal target. Real invitations take priority. A standing duel offer yields space for score feedback and returns afterwards. Double rewards can cross the target. Personal goals use connected score, excluding bot points during a disconnection. Tests also cover a Cancel touch spanning a pairing, a double tap and a held seat in a different mode.

The existing audience counter, when enabled, distinguishes a visible Solo Respawn result (`solo_card`), a direct replay click (`solo_again`) and a drawn match on a visible page (`solo_shown`). The replay flag requires that click in the same page loop within 120 seconds. Count only the mode actually served. A reload can resume a match. No browser token is added. The server separately records elapsed time to a connected peer, first positive human damage and a reply by the same pair on a later tick within five seconds. Both sides count. The peer may still be loading. A projectile can predate the current occupant. The [analysis guide](.claude/skills/retention-analysis/SKILL.md) describes the exclusions.

The new builds affected the earlier scripted opening. Repeated on 40 fixed seeds with the same builds for both placements, the revised arrival looks five metres along the current path. It allowed the combo within 30 seconds in 37 of 40 cases after a one-second reaction delay versus 35 with original placement. With a three-second delay the figures were 31 versus 26. The two sets of 20 are reported separately in the combat notes. Keep testing slow starts, where 9 attempts still failed.

#### Arrival timing revision

Reran the Dain opening against 50-seat matches on the integration base with the server command handler, a simulated load confirmation, a separate reaction delay and a check for walking away. In the 40 trials with the first order permitted at six seconds, the guide had a target at that instant in 32 of 40 under rules 35 versus 18 of 40 under 34. The guided combo completed by 30 seconds in 37 versus 26. At ten seconds, 30 versus 22 completed it. Only 22 of 40 had a target immediately at ten seconds. These are scripted opportunities. Loading, human decisions and the live return rate remain unverified.

Closer approaches at 6.4 and 6.8 m put more pressure on a retreat. At 9.5 m, four of 40 seats took damage from any champion in the five seconds after a single walk away, compared with nine at 6.8 m and five under the original policy. No seat died in this test. Prefer a fight the player can decline. Check for unwanted pursuit and repetitive movement on hardware. See [the full comparison and commands](docs/design/combat-feedback.md).

#### First accepted choice

Solo Respawn seat reports now give `firstGraftS` from the start of a connection to its first Graft accepted by the simulation. A zero is immediate. A null means none, while an absent field is unmeasured. The seat report includes neither the Graft id nor the offer key. The historical records are all unmeasured. Compare `firstGraft.by30s / firstGraft.measured` by device and entry duration once there is coverage. Also report the entire cohort and the share that never tried. Duration can itself change after a redesign, so a change among long stays alone cannot establish an effect.

#### One optional move when there is no target

On the integration base with rules 36, Dain took a bot seat at match second 40. The trial models the first HUD update and a load confirmation after three seconds. The first deliberate order is possible seven seconds later. Of 40 fixed seeds, 22 already gave the combat guide a target at that instant. Seventeen of the remaining 18 allowed an order to a cache in the light, with no opening already started or completed. On those exact seeds compare waiting for a foe against a single move to the cache, using only the information on the client. Both scripts then follow the duel with at least 350 ms between orders. They send no further orders after the combo. Observe through second 30 from taking the seat, including deaths after a combo.

| At seat second ten | Trials | Opened a cache | Combo | Either | Hurt before hitting | First death |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Wait | 17 | 0 | 9 | 9 | 1 | 5 |
| Walk once | 17 | 4 | 14 | 16 | 1 | 2 |

The first 20 seeds gave 7 of 10 versus 9 of 10 for either outcome. The second 20 gave 2 of 7 versus 7 of 7. Only four walks led to an opening. Keep combat as the primary instruction when a target appears. No path is forced. The script assumes immediate recognition of a valid location, sending the same move as the arrow. It does not test the physical tap, actual visibility of the arrow, latency, motivation or retention. First deaths include time spent standing after an exchange. These counts do not establish that walking is safer.

Reproduce on Node 22 with `COL_QUIET_BENCH=1 COL_OPENING_FIRST_SEED=1 node_modules/.bin/vitest run tests/landing_exchange.test.ts --maxWorkers=1 --silent=false --reporter=verbose -t 'compares one instructed walk'`. Repeat with seed 21. For the human check use the offline observer sheet. Count the cue, a deliberate walk, an actual cache opening and a confirmed combo separately. The observer starts the clock at control. A passive opening while stationary is excluded.

#### A voluntary return before the result

Of the same 196 historical drop-ins, 27 went through the menu, 158 closed the connection and 11 reached match end. Twelve of the 27 menu exits had a takedown. A closed connection can mean many things, including a reload. These are counts of seats. They cannot establish how many people wanted to play again.

After an explicit in-play menu exit the Solo door can suggest the actual champion and a score to beat, or a retry without a score. The pick stays editable. The suggestion lasts on this page only. Accepting it unchanged preserves the saved champion and crew. Joining a friend and opening a saved team keep their own rules. A failed join, a dropped link or closing a result does not create this suggestion.

A separate problem on reload could send a held champion to the wrong map. A new connection now says which screen it opened. The server keeps an incompatible reservation intact, tells the player which mode to choose and ignores the entry already sent on that socket. An expired reservation between ticks no longer claims the seat. A compatible rejoin still restores the original unit. Older clients without a screen keep the legacy behavior.

After the joining cover leaves, only a visible, drawn Solo screen counts as `solo_shown`. A result received under the cover waits for exposure too. The draw carries its route (`pick`, `again`, `other` or `resume`). The [analysis guide](.claude/skills/retention-analysis/SKILL.md) measures the share of counted browsers making another selection within 30 minutes, split by whether a result was seen before it, and on the next UTC date. Exclude resumes and incomplete windows. A second selection can return to the same public match. Keep the existing direct replay and screen return measures separate. The new breakdown has only been checked on synthetic events.

In a synthetic check with three browser groups, one reloaded a held match, one selected again from the menu and one clicked Play again. Two groups showed another Solo screen the next day. Only one selected again that day. This checks that the two measures answer different questions.

The hypothesis is that a specific champion and score make a voluntary retry easier to choose. The competing explanation is that people have already decided to leave before opening the menu. Compare `afterPick30m.beforeCard / afterPick30m.eligible` across equal, fully classified windows. Also check all fresh entries and next-day picks. A shift from direct replay into menu selection alone would not demonstrate more repeat play. This is a population measure. No event identifies who saw the suggestion.

#### Returning after the page closed

The same historical window has 158 closed connections among 196 Solo drop-ins. Of the 70 seats with a takedown, 48 closed before the result. A closed socket can mean a tab switch, a lost connection or a deliberate exit. These reports cannot show who came back. A menu-only suggestion misses this route. On reload a person could be asked to choose and save another champion, then have the server put them straight back on the held one instead.

The guest and signed-in menus now use the existing private progress request to offer Resume Solo with the actual champion. Only an unexpired Solo Respawn reservation for the same owner qualifies. The server checks the match, held unit and ticket again on return. No ticket goes into a URL, saved settings, seat report or replay. An old tab cannot evict an active socket, claim a later reservation or enter a new match through this button. Leaving through the menu releases the place. While a private lobby invitation is open the button stays hidden.

The existing 60-second hold starts on disconnect. The menu conservatively subtracts the full request time. Loading the planet also takes time, so the server can still refuse a request made near expiry. The choice is manual, bypasses the picker and keeps the player's saved loadout intact. A later replay uses the actual restored champion. When the place is gone the Solo shortcut can show a goal for the saved champion from its existing positive browser score. A more recent in-page selection still takes precedence. A saved team keeps its normal account tile. A shared device can show someone else's practice score.

Keep visible returns to the held seat in `solo_shown.entry=resume` and out of voluntary start counts. This includes other ways back into a held game. It cannot attribute a return to the new button. On PC compare discoveries of the shortcut and successful returns among observed eligible reloads. Count deliberate new selections separately on a later visit. No new audience event or browser identifier was added.

#### After the first fall

Of the 98 historical seats with a first death, 19 ended within five seconds and 18 in the next five. Together these were 30 closed connections and seven menu exits. Durations were rounded separately. The actual return can fall a tick either side of the apparent boundary. None of the 196 historical drop-ins has direct return observations.

The [controlled trials](docs/design/combat-feedback.md#after-the-champion-stands-again) now follow combat and cache openings after the return. A discarded projection of a moving rival reduced hits from 10 to 7 of 40. With the original point and a voluntary walk, the driver hit the rival in 32 of 40 cases instead of 10 on the shared checkout. Two more deaths and higher damage taken make this an explicit risk. On the other route all 40 default walks opened a nearby cache. Without a visible foe the comparison driver stood still. These trials cannot estimate player demand for either action.

The Solo Respawn seat report now observes the actual first return tick. Use `firstReturn` in the analysis helper to separate waiting, incomplete follow-up, another death and being alive five seconds later. Report the share of all returns with an order and a hit or cache, plus the share falling again, split by whether a return point was accepted. An order passed to the simulation may fail, an effect can be automatic and a point can be chosen from the globe. A player must stay connected long enough to make a choice. Compare both routes over time. Do not assign a causal effect to differences between them.

On the [observer sheet](.claude/skills/playtest/solo-observer.html) separately record button appearance, voluntary use, a hit or cache within five seconds and another fall within ten seconds. Before keeping a prominent chase prompt, check that people understand the risk, can interrupt the walk and still want another match. If acceptance is high but repeated falls rise and voluntary starts drop, revisit how the prompt communicates the choice.

#### A return hidden by the opening card

Earlier movement trials called the move directly. They could not prove the control appeared. In a separate headless UI test a first fall at second two left the eight-second opening card covering all 101 sampled instants of the five-second return. A returning player who had learned the combo could see the button. A score earned under the death screen could also take the remaining time. Five regression cases failed before the fix. The card now pauses while a valid walk is offered, the score waits for room and gets its full four seconds, and combat and active duels retain priority.

Of the 98 historical seats with a death in the same 196 drop-ins, all had a load time and none recorded a first fall within eight seconds of that clock. This is a reproduced interface risk. Those timings do not explain the old departures and they cannot tell us whether any card was visible. Check it on PC with the guide still new and the guide learned.

#### Keeping a first takedown before a result

In the same 196 historical drop-ins, 60 of the 70 seats with a takedown ended before the result, including 48 closed connections and 12 menu exits. A new reward shown only on the result could have reached at most 10 of those 70 seats. A local score target helps a player using the same browser and champion. The crest adds a way to keep an achievement on the guest or account and try another champion. The reports cannot tell how many unique players would have unlocked it. The 126 seats without a takedown remain a separate problem.

Each released champion earns one crest on a banked Solo Respawn kill after a live move, attack or successful ability or sigil in that connection. A stop, Graft, self-target, dead target or refused cast does not qualify as an action. A new connection needs its own action. Points follow the existing seat-at-credit rule. An earlier projectile can still land after a handover. The award rides on the owner's existing points message and the notice waits for a free challenge line. There is no new event stream. Three different crests grant the Prism frame. An existing equipped frame stays selected. No power, completed game, star, record, win or rank is added by a crest.

Review reproduced a lost first-tick kill and assist on a rejoin. The second personal kill in the fixture brought the total to 10 instead of 20 points. Reading both counters at the handover fixes it and excludes the stand-in's intervening kill. Two personal assists now give 10 instead of five. A separate seed 17 service test uses the real planet simulation with a nearby stationary target set to one HP. Dain chooses a Graft, attacks, receives 10 points and a crest, and leaves before the result. The progress store tests cover a restart, a guest claim, duplicates and frame selection. These are controlled correctness checks. They say nothing about willingness to replay.

#### Champion damage without a takedown

The [analysis skill](.claude/skills/retention-analysis/SKILL.md) now reports `withoutTakedown.byDamage`. For 2026-11-21 through 2026-12-20 UTC, `--group royale/respawn/solo/drop-in` produced 70 seats with a takedown, 126 with a recorded null and zero missing or invalid takedown times. Durations start at the seat handover.

| Damage involving champions | Seats without a takedown | Loaded | Held 30 s | Held 60 s | First death | Closed or menu within 10 s of that death |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Dealt and received | 72 | 72 | 55 | 28 | 49 | 21 |
| Neither | 44 | 40 | 13 | 4 | 1 | 0 |
| Dealt only | 5 | 5 | 4 | 1 | 0 | 0 |
| Received only | 5 | 5 | 2 | 0 | 0 | 0 |

Both blows can be automatic or involve different opponents. Of the 21 short stays after a fall in the first row, 18 were closed connections and three were menu exits. Only one of the 126 seats reached the result. Inspect the first attempted follow-up and return after a lost exchange separately from finding a target on a quiet spawn. In the first group the observer should record whether the player knew which attack could finish the fight. Compare with the first damage-free group using the same observation time. No historical field shows what the player saw or intended.

#### Following through after the combo

Start with the 72 historical seats that dealt and received damage without a takedown. They motivate checking the next action. The data cannot tell whether those people played Dain, had a chance to finish, or understood the combo.

The original opening exercise stopped after the first two hits. It also kept an inactive guest from the start, which selected a softer mix of house bots. A new [standing match exercise](docs/design/combat-feedback.md#from-the-opening-combo-to-a-takedown) starts with 50 ordinary bots, as the server does when opening a match. Keep the older totals as within-fixture comparisons. The new runs use `f67507e5` with rules 37, Dain joining at 40 seconds and a scripted three-second load.

An exploratory 12-seed check with no card picked suggested E would help after a combo. Among 30 eligible combos in a different 40-seed check with the first card taken, E alone yielded two credited finishes against four for the held attack. The final design keeps E optional and reuses the already familiar Q. An extra damaging basic attack on the same opponent opens one more chance to use Q even if the player saved E. The player supplies every input. Changing targets, losing sight or dying breaks the sequence. Low health suppresses the follow-up prompt. Combat rules, cast costs and damage are unchanged.

Seeds 201 to 220 allowed the first combat order at seat second six. Seeds 221 to 240 used second ten. Each group produced 18 combos in 20 arrivals. In each, 17 left a visible opponent alive, still targeted by Dain. The table follows those same 17 per group, including when a prompt was unavailable or ignored. A strict finish requires the server to credit Dain and Dain alone to deal damage to that opponent on the death tick. A player's first death still counts if the opponent fell earlier. The window ends at seat second 30.

| First combat order | Script after the combo | Credited target kills | Strict finishes | Dain fell |
| --- | --- | ---: | ---: | ---: |
| 6 s | Continue attacking | 6 | 6 | 8 |
| 6 s | Repeat Q if prompted | 7 | 6 | 6 |
| 6 s | Follow E and Q when prompted | 10 | 10 | 5 |
| 10 s | Continue attacking | 3 | 3 | 10 |
| 10 s | Repeat Q if prompted | 6 | 5 | 9 |
| 10 s | Follow E and Q when prompted | 7 | 7 | 9 |

Five of the 17 strict finishes with both prompts had earlier outside damage after the combo. The driver took the first Graft card at four seconds. It reacted after 400 ms whenever the prompt stayed available and never retreated. Comparing only the 32 combos by second 25 gives five full seconds to respond. Strict finishes in that interval were 3, 6 and 8 in the same order. First deaths were 4, 3 and 2. These are paired simulated choices, with no evidence yet about what people will try, enjoy or repeat.

Review found two control issues. First, the nearest enemy could replace the held target on a thumb tap after the combo. The marker now yields to an aimed spell, and a local stop or target switch immediately removes the old preference while the server catches up. Second, rapid Q, W and E presses could show E as sent when the server could not yet accept it. After consecutive confirmations the client now uses the existing 150 ms buffer. A refused cast, an enemy cast or a bare acknowledgement spends nothing locally. A batched update lacks individual cast times, so a very fast third order can still be refused in that case.

Leaving the new Graft offer unanswered on seeds 201 to 220 gave 18 combos and 17 eligible targets. Continuing the attack, repeating just Q and following both prompts yielded 6, 7 and 10 strict finishes, with 9, 7 and 6 deaths for Dain. In the five seconds after the combo the difference was smaller, with 2, 3 and 3 strict finishes in 16 eligible cases. The four additional finishes by second 30 came on the same seeds as with the card picked. These are repeat runs of the same situations. Do not pool them as extra evidence. Check on a phone that the player sees the follow-up when the cards fold.

#### Giving an invited pair time to meet

The earlier trial lost 15 of 40 first meetings to a death before both volunteers saw a target. With so little natural overlap, check the full route from receiving an invitation to answering a hit. A link still joins the same public game. Joining, agreeing to meet, walking and attacking remain separate actions.

An arrival could consume nearly all the time left in a Dusk phase. The invite button showed the match clock even when the offer had one second left. A guest arriving at match second 96 now gets a chance to agree after the change at second 100, tested on a running planet with a host who joined at 90. When fewer than ten seconds remain in the current segment and there is room for ten in the admission window after it, hold the initial offer until the next segment. Keep the original 60-second admission deadline. Expire any visible offer or agreement at the original boundary even when the phase number stays the same. A retry stays within its own 20-second limit. Both sides see the current deadline. An acceptance of a specific public request carries its number, so it cannot silently become a new search or agree with a replacement.

An active duel folds an unanswered Graft offer into its button. The player can reopen it. A hidden or expired request leaves room for the score and the return action. After the player selects Attack, releasing a walk key cannot cancel it. A thumb tap on Attack or Q can keep that chosen rival when a bot is closer, while the rival is still visible, eligible, in range and part of the same active duel. The meeting alone never selects a target.

For an invited pair, both people must explicitly agree to “Use both positions once”. Among eligible public caches in the same preference group, pick the one that minimizes the longer straight trip. Check both the precise and transmitted coordinates inside the light. The fixed site can suggest the general area of the other participant. See [the disclosure](PRIVACY.md#what-an-online-match-notes-about-your-seat). The game uses no bystander's position, path or private cache activity for the choice. The central rule still applies if either client omits the option, and to all public requests.

With the earlier immediate orders on seeds 1 to 40, using the two positions increased first replies from 23 to 28. Eleven pairs gained a reply and six lost one. With a 13-second gap on seeds 41 to 80, first replies went from 22 to 26, seven gained and three lost. These trials ordered a walk immediately and attacked on mutual sight. They motivated a second [button comparison](docs/design/combat-feedback.md#two-people-in-the-same-solo-match) using the same seeds. Keep these repeats separate.

In the button comparison, two scripted volunteers still agree immediately. Each then needs the appropriate action to remain available for 400 ms before pressing it. The game runs on `f67507e5` with rules 37. The DOM is simulated. All 40 starts per row reached an agreement. A reply is a positive hit answered in one to 100 ticks by the invited opponent before that meeting expires. The last column also counts a reply on the one fresh attempt after an interruption.

| Guest delay | Meeting rule | Both could target | Both hit | First reply | Death before both could target | New agreements | Reply including retry |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 s | Central | 19 | 17 | 17 | 21 | 22 | 22 |
| 0 s | Both positions once | 30 | 28 | 26 | 10 | 10 | 30 |
| 13 s | Central | 28 | 25 | 23 | 10 | 7 | 24 |
| 13 s | Both positions once | 31 | 29 | 28 | 8 | 8 | 31 |

For simultaneous arrivals, 13 pairs gained a first reply and four lost one. For staggered arrivals, nine gained and four lost. The marker minimizes straight distance. Paths, intervening bots and combat timing can still make an individual route worse. The two delay groups use different seeds. They do not measure the effect of waiting 13 seconds.

Review caught a counting issue. A player can die after seeing the opponent and before the first hit. A fresh private offer in that case now counts as a retry, even though the death occurred after both could target. A renewed public offer never counts. One retry followed mutual sight in each of the first, second and fourth rows. Deaths before sight can also go without a new agreement. The script checks the new ticket on both seats and keeps a reply outside the agreement out of the invited count.

For the first human checks, use [the offline sheet](.claude/skills/playtest/solo-observer.html) separately from the player's screen. After the decision to play again or leave, ask what the first invitation button did. If a guest expects continuous tracking, revise the explanation before relying on agreement rates. With live data compare replies per admitted guest, agreements per offer recorded by the server and replies per agreement. Fewer agreements or more immediate exits could outweigh shorter walks. The report cannot identify which selection rule actually ran or whether the guest read the button. These trials say nothing about how many people will be online.

#### Starting together before a match

Only 4 of 200 historical loaded seats had an estimated ten seconds of overlap. Even a better duel offer needs people to arrive together. During play the host had to share a link while exposed to combat. A live match stops taking newcomers two minutes before its end.

The Solo Respawn picker now offers Invite a friend. Play still enters immediately. The host can copy the link, with a manual fallback, before either person takes a seat. The first eligible person who chooses Join friend within two minutes consumes it. The host then has 30 seconds to press Start together. These initial limits need a check on slower devices, especially with a first download. They are checked by the server. Network delay can shorten the time shown on screen.

The two connections wait outside the simulation and the presence count. The server checks blocks and availability again at launch. It picks the liveliest eligible public match with two open seats, or starts one with bots if capacity allows. It never holds one seat for the other. The pair are opponents. Meeting and using both positions once still require separate decisions. Cancel, disconnect or expiry ends the wait for both. The pre-match link cannot be reused in play or carried into Play again. A new tab with the same account cannot evict the host.

Review found two regressions in the handling of disconnected guests who had received a different champion. Both now recover their actual held champion when following a link. Hosting while a seat is held leaves it untouched. The Resume Solo timer now also respects the remaining match time. A five-second fixture previously advertised a minute. A Solo link pasted on the result page can open when home returns, unless an account or lobby route has priority. Both Rush shortcuts now open Solo even with a crew saved.

For each successful invitee seat, compare the stage reached with that host by link source in `all.byLinkOrigin.before` and `live`. Either can join a running match. Keep missing or unfamiliar sources in `unspecified`. No code, ticket or host identity enters the comparison. The logs cannot count attempts that end before admission. The [offline sheet](.claude/skills/playtest/solo-observer.html) counts those separately, once per pair. Its two expiry counts distinguish a late acceptance from a missed start. No observed pair or new live retention rate is claimed.

#### Keeping a pair together for a second match

The old Play again button made two independent requests. With one seat left or a delay between clicks, friends could land in different matches. A new copyable link could be claimed by a third person. The two players who started from the same picker invitation can now choose Again together on their results. The option takes the place of the other mode shortcut on these two cards only. Play solo keeps the immediate entry and personal score target. Home stays available. A guest who entered by a link during play has the regular results.

The server checks the original two seats and both connections. A replacement or reconnect breaks the pair. Both people must agree within 45 seconds. One request lights up Accept rematch on the other card. Cancel, leaving or hiding a waiting tab ends the request. Blocking or reporting cancels an outstanding offer even after a quick unblock. The result card keeps its layout on expiry to avoid a late tap opening another mode. No automatic invitation, public queue, shared power or consent to a new duel follows.

After both votes the clients dispose of their old presentations. Only the original sockets transfer. New joining screens must acknowledge readiness within ten seconds total, including the two devices loading the planet. They use the actual previous champions and loadouts. The match still needs two free places together. A drop-in can substitute a champion as usual. The socket remains paced while waiting, with menu samples excluded from the next seat. A slow phone can miss the deadline. The rule needs timing on real devices.

The replay decision counts once per player when mutual agreement closes the result. An unanswered request is excluded. The new invited seat alone has `linkOrigin=rematch`. It counts admission, even into a running match, and says nothing about the number offered. The offline sheet separates guest observations of the offer, agreement and both reaching a new game. No live effect on voluntary replay is known.

#### When the first opponent leaves

Of the 194 in-play drop-ins in the historical sample, 23 of 65 admitted during seconds (10, 170] never exchanged champion damage. This fell to 11 of 65 during (170, 330] and 10 of 64 during (330, 490]. Across these 44 seats, 32 issued a move, one issued a direct attack, 24 stayed at least ten seconds after an order and three opened a cache. Commands can overlap. Match age describes admission, not loading time. Reproduce with `inPlayDropIns.byMatchAge`. The records do not show what was visible, whether the guide was on or why anyone left.

For the first 30 seconds from a Solo landing the guide checks the same visible, targetable champion as the duel. Losing sight drops an unfinished attack prompt. A cache can take the next slot before a ready ultimate. An enemy returning can interrupt the suggestion, but not a cache already being opened. Danger still takes precedence. The first quick Attack compares distance to the edge of a body, keeps an explicit target and no longer changes the marked opponent according to the order in which a cone hits two enemies.

In the scripted level 7 arrival at 20 Hz, losing sight at +7.8 s brought the cache instruction forward from +22.05 to +10 s. Losing sight at +8.25 s now clears the stale attack instruction on that update and offers a cache at +10.25 s. This measures instruction timing. Check on a phone whether people can actually find the cache and which enemy a quick tap strikes. Compare damage-free starts within each admission window after release, and keep human encounters separate.

## Integration and verification

Release checks on 2026-12-21 used Node 22. The full two-worker run passed 6,470 of 6,472 tests across 639 files. Two source-level checks caught ordering issues where the new invitation and replay code met the network pacing changes. The server now filters waiting sockets before excluding extra probes from the seat statistics, after advancing the pacer. The client stops held snapshots immediately on finish before disposing of the replay controls. The original checks were kept. All 260 tests across 12 files passed on the final focused rerun, including both failures. TypeScript, Biome and the repository stop check completed without errors. No map was opened on this server.

The release candidate combines the seven priorities with the rendering, loading and network changes on `f67507e5`. TypeScript passed. The focused run passed 110 tests across the duel, guide, architecture and determinism suites. The observer and analysis scripts passed 52 synthetic checks. Two actual sockets completed the local resume, room, invitation and mutual rematch flow using a temporary data directory and a shortened first match. These checks do not measure human interest or frame rate.

The shared replay revision passed 955 tests in 46 selected files locally and 1,029 in 50 selected files on the integration base. These runs overlap. TypeScript passed on both bases. Biome checked 194 integrated files with two existing CSS specificity warnings. The analysis and offline observer passed 50 synthetic checks. On both bases, `node scripts/check_solo_resume.mjs --rematch` used two real sockets and a temporary server with a shortened first match. The script observed both results, two requests, no new seat after one readiness message, a new pair of seats after the second and a fresh optional duel. The earlier guard let a block followed by an unblock keep an offer. Six regression checks now cover immediate revocation. No actual player decisions or frame times were measured.

The shared start revision passed 639 tests in 40 selected files locally and 713 in 44 files on the integration base. These sets overlap. TypeScript passed on both. Biome checked 187 integrated files with two existing CSS specificity warnings. The analysis and offline observer passed 48 synthetic checks. On both bases, `node scripts/check_solo_resume.mjs --room` ran a real temporary server with two sessions, confirmed both waited, rejected a launch by the guest and checked a shared meeting after the host started. The existing `--invite` route also passed on the integration base. These socket checks have no rendered controls or human choices. No deployment.

The local invitation checks passed 348 tests across 26 files. The wider follow-up on the integration base passed 1,401 of 1,402 tests across 115 files. The isolated test copy omitted `docs/adding-a-champion.md`, the target of an existing contribution link. After restoring that file from `f67507e5`, all 41 checks across the four retested files passed, including the failing link check. The runs overlap. The PC archive includes the cumulative patch, a standalone copy of the observer sheet and setup instructions in French.

The invitation timing revision passed 522 tests in 33 selected files on the integration base. TypeScript passed on both bases. Biome checked 183 integrated files with two existing CSS order warnings. All 46 checks of the repository's offline observer and analysis scripts passed. The two-socket check `node scripts/check_solo_resume.mjs --invite` passed on both bases against a temporary loopback server with new data. The invited guest and account got the same deadlines and destination. After cancellation, the old public acceptance did not start a search. A fresh request could be accepted. This check uses the real connection handlers without loading a browser.

The Dain follow-up passed 1,873 tests across 145 selected files on the integration base. After fixing the quick tap during a local Stop or target switch and excluding overkill from the optional damage trace, the focused run passed 383 tests locally and 389 on the integration base, each across 37 files. These runs overlap. TypeScript passed on both bases. Biome checked 182 integrated files with two existing CSS order warnings. All 44 checks of the offline observer and analysis scripts passed, including separation of E and Q attempts from visible cooldowns. Leave an immediate Q reset unknown. No map was opened on the shared machine.

The crest revision passed 1,658 tests in 121 selected files on the integration base. Two additional checks then reproduced the crest notice expiring under the Graft cards on both layouts. The four seconds now pause while the line is covered. After that change and the selector reminder, 146 tests in 11 files passed locally and 254 in 20 files passed on the integration base. Counts overlap. TypeScript passed on both bases. Biome checked 179 integrated files with two existing CSS specificity warnings. The isolated guest and account socket check passed again on the integration base. The analysis and offline observer scripts passed 42 synthetic checks, including takedown coverage, quick exits after a crest, voluntary starts and substitutions. No player sessions were run for this revision.

The direct return revision passed 493 tests in 38 selected files locally. The wider integration run passed 1,634 of 1,635 tests across 119 files. Its one failure was a source check still looking for a reservation lookup inside the socket handler. The updated test checks that the 5v5 door, the private progress reply and the direct Solo claim all consult the same live 5v5 hold. Thirty tests in three local files and 543 tests in 43 integrated files then passed, including the corrected check. These counts overlap. TypeScript passed on both bases. Biome checked 173 integrated files with two existing CSS specificity warnings.

Run `node scripts/check_solo_resume.mjs` with Node 22 from the root after checking space. It passed on both bases using a temporary game server bound to loopback. Guest and account sessions both recovered the same unit, could not see each other's offer, rejected a stale tab without closing the active socket, rejected a replaced ticket and released the seat on explicit leave. The script runs the real HTTP and WebSocket handlers with isolated data. It does not render the interface or measure voluntary uptake.

The invitation revision first passed 1,531 tests in 112 selected files on the integration base. After adding same-tab entry and the optional retry, 343 tests in 23 selected files passed locally and 636 tests in 46 selected files passed on the integration base. These runs overlap. TypeScript passed on both bases. Biome checked 168 integrated files with two existing CSS specificity warnings. The analysis scripts and offline observer passed 40 synthetic checks. The two 20-seed trials above used the simulation with bots. The three-person regression used the server with a fake simulation. No map was opened in a browser here and there was no deployment.

The cumulative patch in `.dev/retention/retention-full-f67507e5.patch` covers 208 files. Applying it with whitespace checks to a clean copy of its base reproduced the tested files byte for byte. It does not include unrelated edits from the shared checkout.

The first-return revision passed 264 tests in 19 files locally. The integration base passed 1,505 tests in 111 selected files with the 160-run return trial enabled. It reproduced both series of 20 seeds. TypeScript passed on both bases. Biome checked 166 integrated files with the same two CSS warnings. The two analysis helpers passed 32 synthetic tests and the observer sheet passed four. Five preview effects used relative asset URLs that Node could not fetch in the headless test. The five GLB files are present on the integration base and their container headers and scene records were checked. Their appearance still needs a PC.

The voluntary return revision passed 319 tests in 23 selected files locally and 1,381 in 105 selected files on the integration base. TypeScript passed on both. Biome checked 157 integrated files with two existing CSS specificity warnings, reproduced on the unchanged base file. An initial run caught outdated checks for the exact text of the hello, socket and first-frame handlers. The final tests require the 5v5 screen on lobby rejoin, a rejected entry to stop before a claim and the loading cover to leave before any visible event. The simulation also verifies the previous Graft slot in the owner's next offer. No browser timing, touch usability or retention effect is established by these checks.

The quiet landing revision passed 283 tests in 18 selected files locally and 1,269 in 92 selected files on the integration base. TypeScript passed on both bases. Biome checked 148 integrated files. The analysis scripts and observer sheet passed 27 synthetic checks. This last pass focused on input, guide transitions, cache movement, the two menus, replay and the server. The preceding Rush pass also ran the full simulated match and golden replay suites. The cumulative patch applied to the integration base and reproduced the tested sources byte for byte.

The Rush revision passed 149 targeted tests locally. On the integration base 1,247 tests passed across 91 files, including both homes, time zones, calendar exports, input and simulation. Two files initially needed the base's HTML and a contribution guide added to the temporary copy. Both passed on rerun. TypeScript passed on both bases. Biome checked 148 integrated files. The two analysis helpers passed 24 synthetic checks. On real devices, check the time, the downloaded entry, a saved Crews choice and the difference between Play Solo and the usual Respawn button.

The champion revision passed 115 targeted tests locally and 1,061 tests across 75 selected files on the integration base. These include held and substituted seats, all released kits in both opening orders, the Rhoka timing check and simulated selection at a phone viewport size. TypeScript passed on both bases and Biome checked 137 integrated files. The selector test uses DOM stubs. It does not measure layout, rendering or the player's intent.

The second-minute revision passed 985 tests across 68 selected files on the integration base. These include the keyboard and stick cache walks, a rank shared by three other seats, private rejoin points, a repeated restore, deterministic matches and the Graft changes. TypeScript passed on both bases. Biome checked 133 files on the integration base. The cumulative patch applied cleanly to the selected base and reproduced the tested sources byte for byte. There has been no deployment, map browser run or human playtest on this server.

The rules 36 Graft revision passed 262 tests in 13 files locally, including the optional takeover experiment, and 842 tests in 57 selected files on the integration base. TypeScript passed on both bases. Biome checked 128 files on the integration base. The first run of the new takeover test reproduced the inherited clocks and unfinished attack chain before correction.

The rules 35 revision passed 734 tests across 51 selected files on the integration base. This includes bot behavior at the edge of the light, a delayed first command, a voluntary walk away, replay of an actual drop-in and the existing full-match checksum tests. The shared checkout passed 142 tests in seven targeted files. Both passed TypeScript. Biome checked 124 files on the integration base. The other results below describe earlier revisions and overlap with these tests.

The early score and input revision passed 960 tests in 71 selected files on the integration base, including deterministic Solo and Trios matches. TypeScript passed on both bases. The service test exercises a guest takeover, a double reward and a reconnect after the bot scored. The local target keeps two personal points on a seat showing six. A separate test checks one point, no result, a return through selection and reaching two. The offline observer form passed a Node test of a new game, a resumed game, a missing answer, undo and a changed result.

The friend link and meeting revision passed 767 tests in 53 selected files on the integration base, including two complete simulated matches. TypeScript passed on both bases and Biome checked 118 integrated files. The invitation tests use the server service, synthetic connections and mocked browser controls. The link still needs a real two-device test, including guest entry, actual clipboard permission and returning to the game after sharing on a phone.

Before the friend link revision, on 2026-12-21 the integrated copy passed 1,502 tests across 91 selected files. The first broad pass after the score revision caught a replay target delayed by the opening card. The fix keeps the promised target visible immediately and holds the new first-run goal until the card leaves. TypeScript passed on both bases. Biome checked 108 integrated files. The observer sheet was exercised with synthetic form inputs in Node. Browser layout, latency under real load and player motivation remain unverified.

The retention work began on `954e214e` and was integrated on `f67507e5`. The cumulative patch is for that older base only. Do not apply it to a checkout containing this release. The integration preserves the first-frame load acknowledgement. Rules 37 include the opening builds, the bot's response to a long Arrival Grace, a fresh start for inherited Grafts and one Arrival choice per seat. A replay recorded under a different battle royale rules version will be refused.

Headless runs use Node 22 and a single Vitest worker. Reproduce the placement and return comparisons with the commands in [combat feedback](docs/design/combat-feedback.md). Run `COL_RALLY_BENCH=1 node_modules/.bin/vitest run tests/rally.test.ts --silent=false --maxWorkers=1` for the meeting trial. The two analysis helpers passed 28 tests with synthetic data, including old seat formats, first order windows, attempted and accepted choices, second-minute observation, overlap estimation, monthly boundaries, missing events and duplicate clicks. The offline observer sheet passed three form tests under Node. Use the [analysis guide](.claude/skills/retention-analysis/SKILL.md) for the aggregate follow-up. Its replay funnel allows two minutes to click and a further two minutes for a confirmed draw, excluding incomplete windows.

## What remains

For pairs who reach the first results, watch both decisions without naming the shared replay. Record the shared outcome once on the guest's observation. Confirm on PC and phone that either player can ask, the incoming request is visible, the two offers expire in place, and solo play remains immediate. Test a slower second load, an app switch while waiting and a partner leaving independently.

For a first pair, use two independent sessions and ask both people to play together from home. Do not name a button or suggest a route. Record one outcome in the optional pair section, even if they never enter a match. Keep the guest's first duel and each player's next voluntary start separate. Then check clipboard refusal, leaving, a slow first phone download and the two deadlines. If people reach Guest ready but never start, check whether the host was still in another app and which person each expected to launch.

On PC and phone use the optional Dain section of the [offline observer](.claude/skills/playtest/solo-observer.html). Let the player choose an attack, retreat or switch after the combo. Record attempts separately from accepted casts and count how often a quick tap follows the wrong target. If players stand and die while trying to follow the advice, reduce the pursuit cue. Repeat the controlled check with two nearby targets and added latency. Test a rapid three-spell press, a rejected middle spell and a Stop before release. Check readability, sound and the target actually struck.

For crests, observe the first two notices without prompting a switch. On PC and phone, check readability during combat and with a Graft, a return cue or a duel already on screen. From the visible notice count deliberate exits within ten seconds separately from new Solo starts. Verify the chosen champion at spawn and exclude a server substitution from the switch rate. A faster exit with no increase in voluntary starts is a reason to move the reminder to selection. In a separate scripted run earn a third crest, verify the existing frame stays selected and try equipping Prism. Keep a second run with no prior frame.

For the interrupted session, try both a guest and an account. Leave a match running, reload promptly, and watch whether the person discovers Resume Solo without coaching. Confirm the same champion, points and equipment. In a separate check return on another device first and try the stale button. Then let a reservation expire or leave through the menu. Check the practice target on Solo, with a saved crew, after a fresh load and with storage denied. Distinguish reaching a drawn game from simply clicking. A short hold or a failed map load can prevent the return.

For the invitation check, use a third person who is already seeking a public meeting. Have the guest open the host's link on an existing home screen. Check the invited pair on both screens, decline it, and verify that public requests work again. In another match interrupt the first agreed walk before contact. Confirm that no one is sent walking or paired again without fresh input. Record both the initial result and any voluntary retry. If players mistake the invitation for an order, fight the wrong person or repeatedly fall on the way, reconsider the offer before a wider rollout.

The repository versions of the analysis scripts and the observer sheet are the references for this iteration. For the first human session use the same release on both devices, one fresh guide per person, and a separate observer. Record whether each person chooses to start a new match before asking about the game. A reconnect is the same match. No browser map tests or deployment have run on this shared host.

1. On a PC and a phone, start with a fresh guide, join a moving match, score, die and return. Repeat with the guide learned. Check the first touch, the first card, the two Graft choices, score, death recap and chosen return. Repeat a replay after both zero and nonzero scores. Leave for the menu before the result, retry the suggested champion, then edit the suggestion. In a separate attempt interrupt, open the other map, then return to the right seat. Verify the record, mastery, appearance and next-day home prompt.
2. With two people, copy a public Solo invitation and open it on a second device. Verify the selected match, a declined invitation, a link opened after disconnect, mobile app switching and clipboard fallback. Try accept, cancel, expiry, an interruption on the walk and a second attempt. Confirm neither player moves on accepting, a normal walk can be interrupted, and an unseen opponent stays hidden. Check compact screens and low frame rates. Run no map browser test on this server.
3. Keep the first two minutes uncoached. Use the [offline observer sheet](.claude/skills/playtest/solo-observer.html) on a separate device. Record the first intentional exchange, whether the player opens the folded button themselves, a confirmed choice, a volunteered explanation of the build, desire to retry after a death and whether a second start actually happens. On the second start look for a deliberate change of plan. Keep automatic card opening separate. Record confusion and connection failures separately. Capture no personal details.
4. Deployment requires explicit approval. After release compare equivalent UTC periods, entry type, mode and reporting coverage. Track damage-free starts per seat, endings within ten seconds of a first death by reason, and seats with a five-second human reply per seat with a peer. If few seats overlap, revisit when people can meet. If overlap is common and replies rare, examine walking time and interruptions with volunteers.
5. Compare replay clicks per visible result and confirmed draws per click with complete two-minute observation. Many clicks and few draws call for a loading and reconnection review. For next-day return, use first observed Solo draw per counted browser and another on the following UTC date. Exclude incomplete days and monthly counter resets. Report sample sizes and uncertainty. Never join these data to seat reports. The first instrumented period establishes a baseline for new fields.
6. Observe spontaneous starts through selection separately from replay clicks and reconnects. In a separate scripted check leave after one point, return, switch champions and switch to Crews and back. Verify the target changes with the pick and never appears in Crews. Check whether people confuse it with mastery or an official best. For next-day comparisons, use `d1ByFirstDay` to report the groups with and without a recorded result on the first UTC day. Compare each group to its own earlier period. A late game may cross midnight and a missing event may hide a result.
