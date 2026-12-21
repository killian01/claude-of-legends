---
name: retention-analysis
description: Diagnose Claude of Legends abandonment, first fights, end-card replay, next-day retention and human matchmaking scarcity from available aggregate evidence. Use for rétention, abandons, D1, relances or empty queues. Distinguish seats, accounts and browsers.
---

# Claude of Legends retention analysis

Write the question as one denominator, one outcome, one time window and one unit of observation. Check the version and dates of the available data. Use project data only within the given access scope. Keep results aggregate. Do not extract raw records, secrets, names or identifiers into the repo or a response, or attempt to re-identify anonymous seats. Read `PRIVACY.md` before proposing new instrumentation.

## Pick the source

| Question | Existing evidence and limits |
| --- | --- |
| Did the first exchange happen? | Online `seats.jsonl` records ended human seats, including guests. Check `server/seat_report.ts` and `noteMoments` in `server/match.ts`. Champion damage includes bots. Practice is separate. |
| Did someone choose another game? | Check `src/net/stats.ts`, `src/main.ts` and the end-card handlers. `played` is capped per page. `match_start` is per match. `again` is a click. `finished` and `left` describe match exits. Validate which endings offered a replay before choosing the denominator. |
| Did they return? | `scripts/retention_report.ts` uses account creation and finished records. Its later-day column includes any later UTC day. The curve is anchored to signup. A first-play browser cohort answers a different question. Check actual event coverage and opt-outs. |
| Why are queues empty? | Look for concurrent compatible human arrivals, time spent waiting and bot fills by queue. If only ended seats are available, report the limitation. An exchange with another champion cannot establish human PvP. |

## Inspect the combat funnel

Use Node 22+ and the directory containing this file for `<skill-dir>`. The helper streams a supplied file and prints only counts. The repo's separate `scripts/seat_report.mjs` prints individual rows, so avoid it for aggregate-only work.

```sh
node <skill-dir>/scripts/first_fight.mjs <seats.jsonl> [from-day] [until-day] [--group NAME] [--version N] [--overlap]
node --test <skill-dir>/scripts/first_fight.check.mjs
```

- Dates are UTC seat **end** dates in YYYY-MM-DD, start inclusive and end exclusive. Check `outside`, `malformed` (including missing or impossible moments), `unsupported` (versions before 2 or unknown queues) and `filtered`. A recorded null means the event was unobserved.
- Start without flags. Pick an exact name from `groups` for a detailed report, e.g. `--group royale/respawn/solo/drop-in` or `--group public/non-drop-in`. A reconnect may count as non-drop-in. Thornfray can span multiple bouts. `heldS` starts with this seat, while `matchS` includes earlier play. Never claim these are unique people or first-ever games.
- `all` covers the selection. Check `versions` and use e.g. `--version 4` for comparisons. In v6 the FPS measurement changes. Keep missing FPS and ping visible. Absent keys in count breakdowns mean zero.
- For reach, include seats without combat. `bothOrder` orders the first damage given and taken over the **entire seat**, possibly across lives. `diedBeforeDealing` includes deaths without champion contact. `sameTickOrRoundedTie` compares damage dealt with first death only. Orders may be refused. A basic attack can land without a cast.

For the seats with no recorded champion damage in either direction, use `neither` as denominator and `noChampionDamage` for load confirmation, orders, cast attempts, short stays and ending reasons. These counts can overlap. A player can miss, shield, explore, fight a camp or be interrupted. A load confirmation and an order in the same seat do not establish which came first.

### How soon did a Solo Respawn drop-in issue an order?

Use `inPlayDropIns.seats` for selected Solo Respawn drop-ins where `matchS − heldS` exceeds 10 seconds in reported tenths. `by10s` excludes arrivals through the drop boundary and `invalidClock` excludes missing or unusable match clocks. These three counts sum to the selected Solo Respawn drop-ins.

Read `byFirstOrder` in seconds from **seat assignment**, including loading. The windows are `[0,3)`, `[3,5)`, `[5,8)`, `[8,15)` and `>=15`. `absent` requires a null time and zero orders. `invalid` covers missing, impossible or inconsistent times. Within each window divide `neither` (no champion damage either way during the whole seat) and `hitBy30s` (first damage dealt by seat second 30 inclusive) by its `seats`. Check `endedBefore30s` for unequal follow-up. Damage can precede the order.

Each window splits seats into `drawConfirmed` (both `loadS` and a valid `doorS`), `loadOnly` (confirmation alone, possibly before rendering on older clients) and `unconfirmed` (no `loadS`). The browser's `doorS` includes waiting before assignment. Keep it separate from server time. A late or absent order cannot establish inaction after the first frame.

### Does early contact vary with match age at entry?

Use `inPlayDropIns.byMatchAge` for the same seats. Subtract the reported tenths of `heldS` from those of `matchS` to estimate match age at assignment. The normal admission period splits into three equal intervals in seconds, `(10,170]`, `(170,330]` and `(330,490]`. New seats close 120 s before match second 610. Rounding can put an admission at 490. Keep `>490` separate.

Each group's `seats` split into first champion damage dealt or received by seat second 30 inclusive (`contactBy30s`), still present through 30 without such damage (`held30sWithoutContact`) and an earlier end without contact (`endedBefore30sWithoutContact`). Include all three when comparing groups. A short stay limits observation.

`neither` counts seats without champion damage in either direction **throughout the connection**. Within that subset, `neitherActions` counts overlapping signals once per seat. Divide `move` and `attack` separately by `kindsMeasured` (complete, consistent counts). Each uses the exact verb, excluding `attack_move`. Of seats `withOrder`, `timedOrder` have a valid first order time for any verb. Use that base for `held10sAfterOrder` (at least ten more seconds in reported tenths). Divide `cache` by `cacheMeasured` (valid time or null). Orders may be refused and caches can open automatically. These signals cannot establish target visibility, inactivity or a causal effect of joining later.

### Did the seat send a Graft order and get a card?

Use `inPlayDropIns.graftAttempts.all` for the same cohort. Compare `mobile`, `desktop` and `unknown` within each duration (`<30s` or `>=30s`, e.g. `mobile/<30s`). Device comes from the browser's mobile flag. It cannot establish the input used or whether the cards were visible.

- Divide `one + twoPlus` by `measured` for seats with a Graft order at any time. `zero` includes seats without orders. Report `missing` (absent or null `kinds`) and `invalid` (bad counts or a sum different from `orders`) separately.
- `by30sMin` and `by30sMax` bound the number of measured seats with an attempt by seat second 30 inclusive. It is certain if a seat with an attempt ended by then, its orders were exclusively Grafts starting by then, or the server applied a Graft by then. Include uncertain attempts in the upper bound unless the first order or the only attempt came later. An earlier attempt may have failed.
- For actual picks use each group's separate `firstGraft.measured` denominator. `accepted` counts seats where the server applied a Graft under human control during this connection. `by30s` counts those by seat second 30 inclusive. A null `firstGraftS` means no acceptance. Zero is a valid time. Report `firstGraft.missing` (field absent on older reports) and `firstGraft.invalid` separately. A recorded time requires a consistent attempt count above zero and a valid first order at or before acceptance. A sole order must match the acceptance time. Both must fall within the seat.
- The server counts `kinds.graft` before validation. A seat can inherit a bot's Grafts and pending offers. Even a confirmed first pick cannot identify the card, establish which offer was shown or measure build variety.

### Did the seat end before a response?

Use `all.response5s` for a descriptive check. State the 30 s and 5 s cutoffs as analysis choices. Report counts over `eligible`, including exits during follow-up.

1. Require first champion damage received by seat second 30, strictly after load confirmation. The first damage dealt, first death and seat end must each come later or be unobserved. `excluded` counts only the first failed condition in that order. Equal tenths can conceal different simulation ticks.
2. Read `first` for the earliest event in the next 5 s, including the upper bound. `dealt` means damage to any champion, `died` a first death, and `menu`, `closed`, `idle`, `ended` or `unknown` a seat end. Keep `tie` ambiguous. `none` means still present without either combat event through 5 s. Check that the outcomes sum to eligible and that eligible plus exclusions sum to seats.
3. Keep end reasons separate. `all.endings` covers the whole seat. A socket can close on connection loss, and One life can log Play again as `menu` after elimination (`server/royale_service.ts`). Neither `onlyReceived` nor a short seat proves abandonment.
4. Damage may be automatic, already in flight, or directed at another opponent. To check the chance and intent to respond, use the playtest skill on a PC. Observe the first actionable moment, attempted input, target, confirmed damage and voluntary exit separately.

Early departures have less time to fight. For a fixed-time comparison, count earlier exits and measure subsequent outcomes among seats still present at a shared observation point. Avoid attributing longer stays to a hit based on whole-seat comparisons.

## From one minute to two

For the selected group use `all.secondMinute`. Divide `held120s.seats` by `held60s` for the share of ended seats that reached 120 seconds among those reaching 60. Both thresholds use time since seat assignment, including loading. The rest lasted from 60 up to 120 seconds exclusive. Check `endedBefore120s.endings` to separate match endings from menu exits, disconnects and timeouts.

Compare `takedownBy60s` (a champion kill, excluding assists), `deathBy60s` and `cacheBy60s` (battle royale) through second 60 inclusive in both groups. These counts can overlap. Use each group's `seats` minus its `missing.takedown` or `missing.cache` for that event's denominator. Missing includes unusable times. Null means the event was unobserved. Invalid death times already exclude a row as `malformed`. Reconnects can create new seats. The comparison cannot identify people, establish continued activity or explain why a seat ended.

## After the first fall

For `royale/respawn/solo/drop-in`, read `respawnAfterFall` over seats with a recorded first death. The three disjoint groups end up to five seconds later, over five through ten seconds later, or after ten seconds. Keep `ended` separate from `menu`, `closed` and `idle`. A closed connection may be a network loss. The rounded difference between `heldS` and `diedS` cannot establish a respawn or an action. Compare the same variant, entry type and observation window across builds.

Use `all.firstReturn` for direct Solo Respawn observations. Report coverage as `measured` first deaths with a valid window over `falls` first deaths. All Solo `seats` split into `measured`, `noFall` (recorded null with no death), `missing` (older reports) and `invalid` (bad window or flags, inconsistent death or contradictory order counts). Reconnects start new observations.

- Compare `picked` and `unpicked` separately. A pick means the simulation accepted a return point during the first wait, including a globe pick. Neither button exposure nor the final landing location is known. Picking requires staying long enough to act, which can bias the comparison.
- Divide each group's `returned.seats` by its `falls`. The rest ended while `waiting`. From the actual respawn, `short` ended before five seconds, `fell` died again through second five inclusive and `full` stayed alive through that boundary. Check `waitingEndings` and `shortEndings` by reason. These windows come from the server.
- For `returned` and each window, divide signals by that bucket's `seats`. Count through five seconds or the earlier death or seat end. Compare all returns first. The `full` subset selects survivors. `order` counts a valid move, attack-move, attack, cast or sigil passed to the simulation while alive, including immediately on return. Success and manual intent are unknown. `hit` counts positive damage to any champion, including bots, and `rival` restricts it to the carrier of this fall's mark. `cache` means a cache opened. `hitOrCache` counts either once, and `orderAndHitOrCache` also requires an order in that window. Damage or a cache can be automatic. The flags cannot establish event order or causality.

## Before a first takedown

Use `withoutTakedown.byDamage` for seats reporting an explicit null first takedown. A missing or invalid time belongs in `unmeasured`. The two observed groups and the unmeasured count must sum to the cohort size. Distinguish no champion damage, damage dealt only, received only and both. In each group report how many loaded, sent any order, stayed 30 or 60 seconds, fell and ended within ten seconds of a first fall. Keep menu, closed, idle and match end separate. A short stay leaves less time to score. A first hit and a first hurt can involve different opponents and automatic attacks. Do not infer a duel, intent, use of a combo or who deserves an assist from these groups.

## After a first takedown

Compare `firstTakedown.endings` with `firstTakedown.observed` in the same Solo Respawn cohort. Separate a match ending from a menu exit, a closed connection and an idle timeout. `within10sOfEnd` covers the last ten seconds inclusive. `held30sAfter` counts seats held for at least another 30 seconds. A seat can end before the player sees a result or saves the score. None of these counts reveals whether someone noticed a target, came back or played again. Keep the local practice score out of analytics.

## Could two people meet in Solo Respawn?

For historical reports, add `--overlap` to estimate how many seats shared time after both clients confirmed loading. Start without `--group` to include encounters between drop-ins and other seats. All filters apply to both seats. Seats ending outside the date window or still in play are unavailable. Only this option keeps intervals in memory for sorting. It prints counts only.

- Use `overlap.eligible` as denominator. It includes short stays. It equals the selected Solo Respawn seats with load confirmation (`overlap.loaded`) minus those with missing or unusable match clocks (`overlap.invalidClock`). A zero denominator means unknown.
- Compare `within500ms` and `within2000ms`. Estimated match starts (`at − 1000 × matchS`, in milliseconds) must be within 0.5 or 2 seconds of each other, inclusive. For each tolerance, report `atLeast10s` and `atLeast30s` over the same denominator. Each counts both seats, each at most once, when a single other seat shares at least that duration on the match clock. Compare intervals from `matchS − heldS + loadS` to `matchS`.
- Report both tolerances as a sensitivity check. Concurrent matches can start together. Server stalls and rounded clocks can separate seats in the same match. Reconnects produce new seats. A load acknowledgement can precede the first frame in older builds. Shared time cannot establish that two players were active, saw one another or fought.

Group the same eligible seats by estimated first load confirmation (`at − 1000 × (heldS − loadS)`). Date filters still use seat end, so boundary days can be incomplete.

- `overlap.byHourUTC` gives `seats` and distinct UTC `days` for each observed hour, plus `withOrder` and `daysWithOrder` restricted to seats with any order during the seat.
- `overlap.rushParis` uses Battle Royale Rush in `Europe/Paris`, including daylight saving. Compare `start` [18:00, 18:10), `later` [18:10, 19:00) and `rest`. Each counts `seats`, local `days` with a load and `daysWith2` with at least two. Divide `shared10s` by `seats` for estimated overlap at 500 ms tolerance and `exchange` by `measured` for actual human replies, keeping `missing` and `invalid` separate. Peers can load in another window and exchanges can occur later. Windows differ in length. These counts cannot establish a click, an effect of the schedule or a guaranteed opponent.

Use `humanOpponents.measured` as the base for Solo Respawn reports with direct observations. Check `missing` (including old builds) and `invalid` separately. Report `withPeer` as simultaneous connection, including loading, `contact` as positive damage between two connected seats and `exchange` as a reply by the same pair on a later tick within five seconds of a hit. It can follow any hit during the seat. A projectile can predate the current occupant. These counts are by seat and include both sides. They do not measure unique pairs, intent, or rendezvous acceptance. For the first takedown, compare time held after it by end reason. A socket closing or the match ending gives no direct evidence of boredom.

## Did an invited player fight the host?

Use `all.byLinkOrigin` to separate `before` (invitation in champion selection), `live` (link shared during play) and `rematch` (invitee seated again with the host after a result). Any of the three can lead to a drop-in. Keep `unspecified` separate for missing or unrecognized origins. Apply the same coverage checks and cumulative stages to each source. Their counts should sum to `all.linkDuel` at each stage.

Each successful rematch admission starts a new observation on the invitee's next seat. Measure `rematch.exchange / rematch.admitted` for replies during that new game. An invitation, a click or an agreement without a seat contributes nothing. The report cannot measure the rematch acceptance rate, invitations abandoned before seating or the effect on total recruitment.

`all.linkDuel.seats` counts Solo Respawn seats marked `joinedByLink=true` on the invitee's report only. The block is absent without such seats. Report coverage as `admitted / seats`. Exclude `missing` (older reports without a stage) and `unknown` (unrecognized values) from the funnel. Links copied and people who received them are unobserved.

The server keeps the highest stage for the invited pair on this connection. One fresh agreement after a death on the way can advance the same observation. Public retries after a declined or expired invitation do not extend it. The counts are cumulative. Divide each by the preceding stage, treating a zero denominator as unknown.

1. `admitted` received a seat through an invitation or rematch with a known stage.
2. `offered` had a mutual duel option available on the server. It may never have appeared on screen.
3. `paired` reached mutual agreement with the host.
4. `contact` recorded positive damage in either direction between them during an agreed meeting.
5. `exchange` recorded a reply by the same pair 1 to 100 ticks later (up to five seconds inclusive) within the same meeting.

For the invitation change, compare `exchange / admitted` as well as `exchange / paired`. Moving the meeting point can help consenting players reach each other and still reduce agreements if they dislike the offer. Compare `offered / admitted` and `paired / offered` to locate the difference. Keep versions and time windows separate. The report does not say which point selection rule ran, whether the guest read the button, or whether the reply came on a retry. The [observer sheet](../playtest/solo-observer.html) checks understanding of the one-time use of positions. Keep its observations separate from seat counts and from [button simulations](../../../docs/design/combat-feedback.md#two-people-in-the-same-solo-match).

For comparison, divide `humanOpponents.exchangeAfterLink` by `humanOpponents.joinedByLink` for a reply with **any** human opponent. These historical counters require valid human encounter clocks and can include seats missing a duel stage. They cannot establish a meeting with the host.

## Quantify voluntary returns

For a pair who started together, count the replay decision when agreement closes the result. A pending request does not emit a replay. Both confirmed players use the same direct replay route as Play solo. Do not infer the number of offers, individual responses or accepted pairs from those audience counts. For a human session record those separately on the guest's observation. Only a new seat report with `linkOrigin=rematch` confirms admission of the original guest, even if their match already had other people.

With a permitted event source, group by its own stable observation unit. For a replay funnel report eligible end cards, clicks and a later actual start within a stated window, in order. Deduplicate multiple clicks. Separate another bout, reconnect and automatic queue entry if observable. If only aggregate counts are available, label ratios as proxies. Never join separate streams by time or device to guess an identity.

In Solo Respawn the new events are `solo_card` on a visible result, `solo_again` on direct replay and `solo_shown` when the renderer has drawn the game on a visible page. The latter carries `replay=true` only within 120 seconds of the direct click in this page loop. Attribute the replay to the click, including over midnight. Filter out the final incomplete window. Compare replay clicks per card, then replay draws per click. Aggregate ratios alone are estimates.

Run `node <skill-dir>/scripts/solo_returns.mjs YYYY-MM-DD YYYY-MM-DD` on an authorized stream of anonymous groups. Each stdin line is a JSON array covering one counted browser in one UTC month, sorted by timestamp within the dates. Use complete UTC dates, end exclusive, no later than today UTC. Respect the opt-out. Group at the source. Keep no identifier and no raw export. Send only `[epochMs,"solo_card"]`, `[epochMs,"solo_again"]` and `[epochMs,"solo_shown",replayBoolean,entry]`. Run `node --test <skill-dir>/scripts/solo_returns.check.mjs` for synthetic examples.

`entries` counts draws by route. `pick` follows selection, including a friend link. `again` follows the replay button even after a slow load. Only this route can carry `replay=true`. `other` comes from another mode and `resume` reopens a held seat. Keep older three-field draws as `unknown`. Groups with any such draw (`legacyGroups`) contribute to the replay funnel and screen D1 but are excluded from both selection measures.

For this report, a click must follow the card within 120 seconds. A qualified replay draw must follow the click within another 120 seconds. The common base of eligible cards excludes the last four minutes before the cutoff or monthly reset. A new card or draw closes the preceding opportunity. Divide clicks by eligible cards, drawsAfterClick by clicks and d1Returned by d1Eligible. Treat a zero denominator as unknown. Report rejected groups, unpaired events and the lookback. Missing events, concurrent tabs, long reads and event delivery delays limit attribution. Screen D1 starts with the first observed draw per group, which may come from a returning player.

### Returns after selection

Anchor once per fully classified browser-month on its first observed `pick` draw (`firstPicks`). A new selection can lead into the same public match. Keep these separate from screen D1, which counts any draw on the next UTC date, including a replay across midnight or a reload into the same seat.

- Use `afterPick30m.eligible` only when the full 30 minutes end strictly before the cutoff and month boundary. Count each group once for any strictly later draw through minute 30 inclusive except a resume (`anyEntry`), and once for another selection (`secondPick`). The first such selection falls in `beforeCard` or `afterCard` according to whether a result was recorded after the anchor and before that selection in the supplied order. A missing card cannot prove abandonment.
- Divide `d1Pick.returned` by `d1Pick.eligible` for another `pick` on the next UTC date. Both D1 measures require that full date in the same observed month. Show denominators and dates. A calendar return can follow immediately after midnight. Daybreak rewards any later day across public modes and cannot measure D1.

Use `d1ByFirstDay` to report returns separately for visitors with and without a recorded Solo result between the first observed draw and UTC midnight that day. Divide `returned` by `eligible` in each group. A missing result can mean a missing event or a game crossing midnight. It gives no evidence of a particular score or reason for leaving. The two groups select for different amounts of play. Compare each with its own earlier period. Avoid causal claims across a rollout or traffic change without a comparable control.

Finish with one supported bottleneck, one competing explanation, an intervention and a falsifiable follow-up. If evidence is insufficient, name the specific missing observation and test the analysis on synthetic rows.
