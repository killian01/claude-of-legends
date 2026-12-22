# Battle royale on the Wanderseed

The 5v5 opens on a minute's walk to a lane before the first fight. On 2026-10-02
the maintainer asked for a battle royale, a big one, fifty players, and settled every choice
of it in one sitting (`docs/plan-royale.md` holds them all). This records the decisions the
code rests on.

## Decision

- **Fifty champions, each for themself.** A free-for-all (ADR 0030); house bots fill every seat
  and a person takes a bot's seat (ADR 0025's drop in): the champion as the bot left it, a bot
  playing the champion the person picked when there is one.
- **The Wanderseed.** A planet of radius 80 m walked all the way round (ADR 0029), about
  1,100 m2 of ground per champion. Six regions like the faces of a die (the Sanctuary, the
  Ruins, the Cypress groves, the Lakes, the Cliffs, the Open ground), the Sanctuary opposite the
  Open ground; the eight points where three regions meet are crossroads with a launch pad and a
  beacon. Built by a Blender script from one seeded layout (`docs/planet.md`), in the Star
  Orchard's style.
- **Two variants, one planet, one Dusk.** Respawn: a death costs five seconds and nothing else,
  the champion comes back at the edge of the light, and the most takedowns when the last light
  goes out wins; a person can join until two minutes from the end, and the next match starts at
  once. One life: one life, the last champion standing wins; a person can join during the calm
  first minute and a half. Play now launches Respawn.
- **Ten minutes, the Dusk closing.** A minute and a half of calm, then the lit cap shrinks in
  five phases to a point drawn each match, a fifth of a champion's speed; outside it the Dusk
  burns from 1 to 12 percent of maximum health a second. The next cap is always drawn.
- **The drop.** Ten seconds over the globe to pick where to land; bots pick too; no pick lands
  a step from a plain cache, away from every other landing (rules 23; before, somewhere quiet).
- **Loot is the build.** No shop, no gold, no recall. A cache (about 150 drawn among 250 spots,
  golden ones in the Sanctuary and at every region's heart, opened by standing 1.5 s beside it),
  a camp and a takedown each give the next piece of the champion's house build
  (`nextKitStep`), equipped at once. Levels come from takedowns and camps, spells rank
  themselves, every champion lands at level 3 with Q, W and E. A takedown also gives 30 percent
  of maximum health.
- **Moving.** Five seconds out of combat give 40 percent more speed; about ten launch pads
  throw a champion 50 m along a fixed great circle. Bushes hide, solid things block sight.
- **Creatures.** About twenty camps back after 90 s, the Pyrefang and the Voidmaul at 3:00 at
  the Ruins' and the Cliffs' hearts, the Warden at 6:00 in the Sanctuary; the last hit takes
  their reward.
- **Bots are bots.** Each has its own name and a bot mark; the match says how many people are
  in it. Their skill is a mix (about half gentle, a third normal, a few strong), softer when
  only Guests play.
- **Points.** The same ladder and rules as ADR 0027, plus the end: One life pays 50 to the last
  standing, 25 to the top five, 15 to the top ten; Respawn pays 50 to the best score.

## Consequences

- The 5v5 on the Star Orchard is unchanged and stays a tile.
- The sim gains a mode module (`src/sim/royale/`) that the 5v5 never runs; the systems only the
  5v5 has never run on the planet.
- The bots gain a battle royale style under the same decision budget and the same vision as a
  person: a champion sees what its own sight shows.

## Amended: the Risings and the hunted (2026-10-04)

Nine measured matches left the three big creatures untouched, and fifty champions had nothing
to steer by but the nearest fight. This overrides **Creatures** above for the big ones:

- **Risings.** The Pyrefang and the Voidmaul still rise at 3:00 on their rings (1:40 in Respawn,
  from rules 22, called once the Opening Seedfall has landed), and again
  150 s after each death; the Warden rises once, at 4:30 in One life and 6:00 in Respawn, at the
  walkable point nearest the center of the light as it will stand 30 s later, never in the
  Sanctuary's pit and never a second time. Each is called 30 s ahead. On the planet a champion
  fights them alone, so their bodies rise at a share of the 5v5's (a big creature at 0.35 of its
  health, the Warden at 0.22, both at 0.7 of the strike): a level 6 champion with four pieces
  takes a big creature in about 20 s, the Warden in about half a minute.
- **What they pay.** A big creature's last hit pays three pieces (two and a Heartwood Graft
  once Grafts ship), all the health and mana, and shows the slayer to everyone for 4 s. The
  Warden's last hit carries the Wrath instead of the Boon: one champion's, not a team's, for
  60 s in One life and 120 s in Respawn, passed to whoever takes its holder down with what was
  left and at least 45 s, lost to a fall the world dealt.
- **The hunted.** The Lodestar (Respawn's leader from five takedowns, One life's from two once
  the second closing starts), an Ablaze run (three in One life, five in Respawn, the three
  longest) and the Wrath's holder are shown to everyone where they stand, every 20, 15 and 10 s,
  each show 4 s long. A takedown on the Lodestar counts double and pays a piece; snuffing out a
  run pays up to three pieces. The 30 s leader show it replaces is gone.
- **Bots answer them** from the same public signals a person reads (`src/sim/royale/bot/calls.ts`).

## Amended: an Arrival meets a fair first fight (2026-10-08)

A drop-in usually comes down in the standing Respawn match while it runs, where no escort ever
lands. The quiet spot put a drop-in 25 m from every champion, so its first fight came late and
on nobody's terms. The seat itself ignored level: a seat taken minutes in could be level 3 with
nearly every champion above it, and a playthrough's first foe was a level 6 with 2572 health
against its 1487. And a
Respawn return set 4 m inside an edge still closing came back burning; one Arrival landed 1 m
inside a closing edge with a foe 1.3 m away. This overrides the Arrival's quiet spot in Respawn;
One life's Arrival and every One life rule are unchanged.

- **The seat.** A drop-in still takes a bot playing the champion it picked first, a standing
  one before one down, never one out for good; within that, in Respawn, the seat whose level is
  nearest the field's (the lower median of every champion's, the fallen too), then the higher
  level, then the lowest unit id (`server/royale_join.ts`).
- **The level.** A Respawn drop-in comes down at least one level under the field's lower median
  (every other seat's, the fallen too), its points spent and its ultimate ranked from level 6 by
  the usual rule, never below its own level. The levels lifted offer no Graft: the Arrival's
  Bough stays the one offer (`src/sim/royale/levels.ts`).
- **The spot.** A Respawn drop-in comes down 9 to 11 m (inside a champion's 12 m sight) from a
  bot's seat that is standing, out of its Grace and off any pad, out of combat, no higher in
  level than the drop-in, and deep enough inside the light, the softest first: the skill it plays
  now (its sharpening included), then its health share, its level, the lower id. A foe with
  anyone else within 12 m is passed over, six foes are weighed, eight draws each, and a draw is
  kept deep enough inside the light, in the foe's sight both ways (no bush between them, no rock
  on the line, `src/sim/vision.ts` inMutualSight), with nobody but the foe within 12 m of it.
  With none, the quiet spot as before (`src/sim/royale/drop.ts`). The foe holds its fire only
  while the Grace lasts, so the person strikes first; the bot fights on sight after that, as
  every bot does.
- **The light it stands in.** While the Dusk closes, a Respawn return and an Arrival are set
  down in the cap it closes to, which lies inside the closing one, so a fresh champion is not
  overtaken before the phase ends; while it holds, the light now (`src/sim/royale/score.ts`
  returnCap). This holds for every seat, the bots' too.
- **Rules 5.** The planet's rules version moves from 4 to 5; a replay records the seat taken as
  before ('bot_off') and re-simulates the Arrival from the match's stream.
- **Measured** (`node scripts/royale_report.mjs --seeds 4 --variant respawn --dropin
  60,180,300,420`, against the same report on the rules before): a fair foe for 14 of the 16
  drop-ins (all of those at 1:00 and 3:00), the nearest enemy at landing 10 m against 28 m, the
  first hit 4 s after landing at the median against 10 s, a takedown within the first minute for
  9 of 16 against 5 of 16. The first life is shorter at the median, 25 s against 33 s (31.5 s
  against 35 s over seeds 1 to 12, 50 s against 42 s on average): on seeds 1 to 4 the fair foe
  ended none of them, the champions drawn to the fight from just past 12 m did.
- **In sight** (the same day, on merging the tranche). Over seeds 1 to 12, 7 of the 43 fair
  landings saw no enemy at all, the foe in a bush or behind a rock; a playthrough's drop-ins met
  nobody. The spot now asks for the foe's sight both ways: 43 of the 48 drop-ins see an enemy
  on landing (36 before, none on the quiet spot), a takedown within the first minute for 28 of
  48 (26 on the quiet spot), the first life 28 s at the median and 47 s on average (35 s and 42 s
  on the quiet spot).

## Amended: a Grace that waits for the person, and assists that pay (2026-10-08)

After the fair first fight, only a takedown's last hit learned anything: a seat could make two
dozen assists and stay at level 3 all match, while about two Respawn
takedowns in five go to a champion who dealt under a quarter of the damage (the royale report's
steals). And the server began an Arrival's three second Grace as the seat was taken, while a slow
client keeps its joining card over the match until its first frame, up to four seconds
(`src/game/first_frame.ts` FIRST_FRAME_WAIT_MS): a slow client could first show the world with the
Grace over and its foe ten meters off. This overrides the Grace's length for a Respawn Arrival
and Respawn's experience; One life and every Respawn return are unchanged.

- **The Grace waits for the person.** A Respawn Arrival's Grace lasts three seconds at least,
  then until the seat's first order of any kind (a move, an attack-move, a Stop), six seconds
  at most; its own first attack, cast or sigil still ends it at once. Nothing the client says
  is trusted: the orders are the seat's own and recorded, so a replay re-simulates the Grace,
  and the 'loaded' message stays the seat report's. A bot orders on its first decision, so a
  bot playing the seat ends its Grace at three seconds and never waits on a load. The
  champions in sight read its latest end (`ObsRoyale.graced`) as the shimmer does
  (`src/sim/royale/grace.ts`).
- **Assists pay.** In Respawn every champion with an assist on a takedown (it hit the fallen
  within the sim's ten second assist window, `src/sim/rewards.ts` assistersOf, the 5v5's assist
  gold unchanged) learns 0.15 of what the takedown would have paid it, weighed by its own level
  as the last hit is, so about seven assists learn a takedown's worth; a fallen helper too, and
  the levels an assist passes offer their Grafts. A Respawn takedown has 3.8 assists on average,
  so the last hit's scale goes from 0.75 to 0.45 of the 5v5's bounty. One life pays the last
  hit alone (`src/sim/royale/assists.ts`, `levels.ts`).
- **Rules 6.** The planet's rules version moves from 5 to 6.
- **Measured** (`node scripts/royale_report.mjs --variant respawn --dropin 60,180,300,420`
  over seeds 1 to 24, split over processes with `--dump` and `--merge`, against the same report
  on rules 5). The final level median goes from 9 to 10, the tenth percentile from 5 to 8, the
  ninetieth stays 13; the seats with at most three takedowns end at level 8 against 4. The
  drop-in's first life is 36 s at the median against 34 s (39 s against 28 s on seeds 1 to 12,
  the seeds the tranche before was measured on), with 10 of 96 first lives under 16 s against
  15. The stand-in's median life is 18.3 s against 19.9 s, the bots fight 66.5 percent of the
  seconds an enemy is in reach against 65.9, the steals are 40.5 percent against 37.6. Four
  pairings of the two numbers were measured (0.35 and 0.2, 0.3 and 0.25, 0.5 and 0.1, 0.45 and
  0.15); every one held the level median at 9 or 10 and raised the drop-in's first life, and
  the last alone kept the stand-in's median life within a tenth of before (the others: 17.0 to
  17.3 s). A bootstrap over matches puts the drop-in's change between -8 and +9 s and the
  stand-in's between -4 and +1 s at 90 percent: the report's medians move that much from one
  set of seeds to the next.
- **A slow load** (`--load 4`: the drop-in gives no order for four seconds after its Arrival,
  seeds 1 to 12). On rules 5 the report's bots never struck in the second between the Grace's
  end and the first order (the first hurt came 12 s after the Arrival at the median), so the
  waiting Grace alone moves no number there (31 s against 33 s for the first life, within the
  noise): it closes a window the bots happen not to use and a person does see. The whole of
  rules 6 at that load: the first life 34 s against 33 s, the stand-in's median life 21.2 s
  against 17.0 s, the fighting share 66.4 percent on both. A local
  playthrough on a loaded box had the joining card come down 3.45 s after the Arrival with
  2.55 s of Grace left, where rules 5 had ended it half a second before the world showed.

## Amended: the Respawn wait picks the return (2026-10-08)

The 5 s Respawn wait held nothing but a count. A return set at the edge of the light came
back within 10 m of a champion 41 percent of the time (over seeds 1 and 2 of fifty house bots,
415 of 1,014 returns and 389 of 980). This gives the wait a choice; One life is unchanged.

- **The globe in the wait.** A second after a Respawn champion falls, the camera rises to the
  drop's globe, faced to the light it comes back in (the cap the Dusk closes to while it
  closes, score.ts returnCap), the fall marked on it. A tap or a click on it picks where it
  comes back (the death wash says "Tap the globe to choose where you come back" on a phone,
  "Click the globe..." on a desktop); the last pick wins. The globe sits right of the middle and
  the wash's lines move left of it, its recap and life lines whole, clear of the Graft cards and,
  on a phone, standing on the folded Graft chip; the thumb controls stand down meanwhile. When
  the champion stands again the camera dives down to it as after the drop
  (`src/ui/royale_return.ts`, `src/render/planet_stage.ts`).
- **The rule.** The pick is the 'drop' command and action, taken while dead in Respawn's play
  (Sim.pickDrop), recorded and replayed like the drop's. The return is set down at the pick
  brought inside that light at an Arrival's depth, on walkable ground, and at least 10 m from
  every champion standing; when the pick is not such a point, the nearest of eight rings 3 m
  apart around it that holds one gives its point farthest from everyone, and with none the edge
  of the light as before. Each wait picks afresh; no pick, the return is as before
  (`src/sim/royale/return_pick.ts`). The return keeps its Grace.
- **The bots.** A dead Respawn seat is asked its decision once a wait, on its first decision
  slot after the fall (and on every slot while a Graft offer is open), through the same
  observation, which reads the pick back in its `drop` (`mode.ts` wantsDeadDecision). The house
  brain picks nothing and comes back at the edge, where a person who taps nothing comes back
  (`bot/brain.ts`): measured with the whole tranche (below), a pick beside a Seedfall landing
  within 20 s of the return, or across the light from the fall, crowded the returns into the
  fights and shortened every seat's lives; and asked on every slot until it picked, the dead
  seats cost some 15,000 observations a match for a pick the brain does not make.
- **Measured** over fifty house bots, seeds 1 to 3: 30 percent of the returns are picked (339 of
  1,069, 296 of 1,023, 331 of 1,094), none of them within 10 m of a champion (11 m at the
  median), none outside the light; the dead seats' decisions cost about 15,000 more
  observations a match, some 3 percent of the sim's time. Four stand-in seats played by the
  bots' brain among them, seeds 1 to 4, per life after a return: with no pick (the edge), 19 s
  at the median, the first hit after 5.9 s, 0.86 takedowns; picking where it fell, 12 s, 2.6 s,
  0.71; picking the far side of the light from its fall, 18.5 s, 4.0 s, 1.60. The pick is a real
  choice: back into the same fight is quick and short, a fresh side of the light pays.
- **Measured with the whole tranche** (the waiting Grace, the paid assists, the Burr, the pick;
  `node scripts/royale_report.mjs --variant respawn --dropin 60,180,300,420`, seeds 1 to 24, a
  Dain drop-in in both, against rules 5). With the house brain picking beside a Seedfall, the
  stand-in's median life fell from 17.9 s to 15.0 s and the steals rose from 37 to 45 percent;
  picking across the light from the fall, 13.7 s and 43 percent; picking nothing, 18.3 s and 41
  percent, the bots fighting 67.4 percent of the seconds an enemy is in reach (66.2 before), the
  final level median 10 (9), the drop-in's first life 31 s at the median (26). Left open: the
  drop-ins found a fair first fight 84 percent of the time (93 before), those joining at 7:00
  half the time (79 percent), and took their first takedown after 23 s at the median (18): the
  field's levels sit closer together and the Burr keeps more bots in a fight, so fewer soft bots
  out of combat stand at or under the drop-in's level (`grace.ts` fairFoes).

## Amended: the Last light, and the Death beat's killer (2026-10-08)

A Respawn ranking was mostly settled before the end: the last minutes asked nothing new of a
seat a few takedowns behind. And the Death beat, designed to follow the killer for the first
second of the wait, held on the fallen body instead: a dead champion sees nothing, so the
killer's record left the snapshot on the fall. One life is unchanged.

- **The Last light** (CONTEXT.md). From the start of the Dusk's last closing (528 s after
  landing, the last 72 s of the 600) until the light goes out, a Respawn takedown counts twice
  on the score: a plain one 2, the Lodestar 4, a settled Burr times its own factor too, for
  people and bots alike (it is scoring, not behaviour). The sim tells it once, as it begins
  (`royale_last_light`, step 'double'); the screen calls "LAST LIGHT" in the spotlight with a
  sound of its own, then "Takedowns count double until the light goes out", and a small "x2"
  stands beside the rank line while it lasts. The window is read off the match clock
  (`src/sim/royale/last_light.ts`), so nothing new enters the checkpoint or the wire. No death
  is final: the final seconds first planned for it, and the wire's `fi` block, are removed.
- **The Death beat's killer.** Through the Respawn wait the fallen seat alone is sent, in the
  mode block's `wa`, its killer's unit id, champion, skin, team, point and health, while the
  killer stands (the carrier of the Burr hung by this very fall; nothing for a fall nobody
  landed). The mirror draws the body from it (`src/net/watch_body.ts`) and hands it over to the
  killer's own record once it is back in sight, so the camera follows it until the globe rises
  (`src/game/death_beat.ts`). No observation reads it: the bots see nothing new.
- **Rules 7.** The planet's rules version moves from 6 to 7.
- **Measured** (`node scripts/royale_report.mjs --seeds 6`, both variants, against the same
  report on rules 6). Respawn: the bots fight 65.2 percent of the seconds an enemy is in reach
  against 65.4, the steals stay 42.9 percent, the stand-in's median life stays 15.7 s, the final
  level median stays 10. The winners change on five of the six seeds (the Lodestar and the marks
  follow the score). One life is identical, match for match.

## Amended: the Upstart (2026-10-11)

The fair first fight set a drop-in a few steps from a soft bot, but the fight seldom stayed
between the two. Over seeds 1 to 24 of the royale report (`node scripts/royale_report.mjs
--variant respawn --dropin 60,180,300,420`, 96 drop-ins), 97 percent of the drop-ins' first
lives were ended by a champion other than the enemy nearest at landing (the fair foe when one
was found), and that enemy fell to another champion in 46 percent of them, to the drop-in in
22. Played slower (`--dropin-skill gentle --dropin-lag 0.25`: the gentle brain's eye and aim,
each order a quarter second late, the round trip to the server, whose client then did not
foresee its own champion on the planet), 58 percent took a champion down within the first minute and
51 percent in their first life. A fight the drop-in ends sooner leaves the others less time
to come to it. This adds a rule to Respawn; One life is unchanged.

- **The Upstart** (CONTEXT.md). A Respawn champion that comes down into the running match with
  no takedown on its tally deals half again as much damage to champions until its first
  takedown, its fall, or 30 s after it came down, its Grace included. Coming down is a
  drop-in's Arrival, whose tally starts from zero, or a return from a fall. The rule reads the
  tally, not who plays the seat: a bot back from a fall before its first takedown carries it
  as a person does, and so does a person's seat played by a bot. The match's landing gives
  none, every seat standing level there. It rides on the champion's damage to champions
  (Unit.dmgScale, the planet's tuning, read once in `src/sim/combat/damage.ts`), scaled as it
  begins and set back to the very number it was as it ends; the mode keeps each one in its
  checkpoint, so a replay re-simulates it (`src/sim/royale/upstart.ts`).
- **Nothing shows it.** No screen draws it and no observation reads it, the seat's own
  included: a person and a bot read a fight as before, the Upstart's hits only land harder. The
  bots decide as before and fight on sight.
- **The spot was weighed and left** (seeds 1 to 12, the slower drop-in, against 60 percent
  taking a champion down within the minute on rules 9). Fair foes with nobody else within
  24 m before those with nobody within 12 m: 50 percent. The drop-in at the field's lower
  median instead of a level under it: 65 percent, within the noise. A shield worth 40 percent
  of the health on every Respawn Arrival and return: 60 percent, the bots fighting 61.0 percent
  of the seconds an enemy is in reach against 67.7 and the stand-in's median life 24.7 s
  against 15.2. The Upstart for 60 s instead of 30: 79 percent, the stand-in's median life
  18.8 s.
- **Rules 11.** The planet's rules version moves from 10 to 11 (10 is the Voidmaul's slam,
  merged beside it).
- **Measured** (`node scripts/royale_report.mjs --variant respawn --dropin 60,180,300,420`
  over seeds 1 to 24, against the same report on rules 9; a bootstrap over seeds gives the 90
  percent bounds). A takedown within the first minute for 87 of 96 drop-ins against 72 (+10 to
  +21 points), a takedown in the first life for 72 against 53 (+9 to +30 points), the first
  life 29 s at the median against 28; the enemy nearest at landing falls to the drop-in in 31
  percent of the first lives against 22. The stand-in's median life is 16.9 s against 16.8,
  the bots fight 66.7 percent of the seconds an enemy is in reach against 67.6, the steals are
  39.5 percent against 38.7, the final level median stays 10. A match begins some 93
  Upstarts, all but the four Arrivals returns before a first takedown, and about a quarter of
  them take a champion down. The slower drop-in (`--dropin-skill gentle
  --dropin-lag 0.25`): a takedown within the first minute for 67 of 96 against 56, in the first
  life for 59 against 49, the first life 41 s at the median against 31; the stand-in's median
  life 18.4 s against 16.8 (-1.3 to +4.0 s: two runs on rules 9 differ by -2.0 to +1.7 s), the
  bots fighting 67.3 percent against 67.9, the steals 38.1 percent against 38.0. One life
  (`--variant one_life --dropin 60`, seeds 1 to 24) is identical, match for match.
- **Measured again on rules 11**, merged over the Voidmaul's slam, against rules 10 (the same
  report, the same seeds). The drop-ins: a takedown within the first minute for 89 of 96
  against 69 (+12 to +29 points), in the first life for 76 against 51 (+15 to +37 points), the
  first life 35 s at the median against 28, the enemy nearest at landing falling to the
  drop-in in 32 percent of the first lives against 23; the stand-in's median life 17.2 s
  against 16.6 (-1.3 to +3.0 s), the bots fighting 66.4 percent against 67.8, the steals 38.9
  percent against 38.8, the final level median 10; some 88 Upstarts a match, 24 of them taking
  a champion down. Without drop-ins (`--variant both`, seeds 1 to 12): Respawn's stand-in
  median life 17.6 s against 16.1, the bots fighting 66.9 percent against 67.0, the steals 38.8
  percent against 40.4, the final level median 10; One life identical, match for match.

## Amended: a drop-in arrives already fed (2026-10-11)

A Respawn drop-in took the seat of its champion whose level stood nearest the field's, came
down one level under the field's lower median at least, and kept whatever build its bot had
walked. Over seeds 1 to 24 of the royale report (`node scripts/royale_report.mjs --variant
respawn --dropin 60,180,300,420`, 96 drop-ins), 11 landed under the field's level and 40 with
a build worth less than the field's. The maintainer: a person should arrive in a champion that
is already fed, not one that fed the others. This overrides the seat and the level of the
amendment of 2026-10-08 in Respawn; One life is unchanged.

- **The seat.** A Respawn drop-in still takes a bot playing the champion it picked first, a
  standing one before one down, never one out for good; within that, the strongest seat: the
  higher level, then the build worth more (the cost of every item in its bag,
  `src/sim/content/items.ts`), then more Grafts held, then the lowest unit id
  (`server/royale_join.ts`, `src/sim/royale/strength.ts`). One life's drop-in still takes the
  lowest unit id.
- **The level.** It comes down at the field's lower median at least (every other seat's, the
  fallen too), no longer one under it, never below its own level, its points spent; the levels
  lifted offer no Graft.
- **The build.** When its build is worth less than the field's lower median build value, it is
  given the next pieces of its own build, each as a cache pays it (`src/sim/royale/loot.ts`
  grantPiece), until it is worth as much or the build is done: the pieces the middle of the
  field holds. No loot line announces them and no Graft comes with them: the Arrival's Bough
  stays its one offer (`src/sim/royale/strength.ts` liftToField).
- **The scoreboard.** The seat's kills, deaths and assists start from zero at the Arrival, as
  its score does (`grace.ts` clearTally, as before), and the server's scoreboard row now has a
  test of its own: a seat that fell ten times shows none for the person. Nothing else on the
  wire changes.
- **Unchanged.** A bot never arrives, and the bots' rules are as before. The fair first fight
  holds: the fair foe 9 to 11 m off and no higher in level than the drop-in, the Grace that
  waits for the first order, the Upstart (the tally is zero).
- **Rules 12.** The planet's rules version moves from 11 to 12.
- **Measured** (the same report, the same seeds, against rules 11; a paired bootstrap over
  seeds gives the 90 percent bounds). At landing every drop-in stands at or above the field's
  level (85 of 96 before) and the field's build value (56 of 96 before): one level over the
  field at the median (level with it before), its build worth 6250 against the field's 4275 at
  the median (4525 against 4085 before). The seat as taken already stood there for 81 of the
  levels and 67 of the builds; the lift raised the level of 15 and the build of 29. A takedown
  within the first minute for 94 of 96 against 89 (+1 to +9 points), 3.1 takedowns in that
  minute on average against 2.5 (+0.2 to +1.1), a takedown in the first life for 81 against 76
  (-3 to +14 points), the first life 40 s at the median against 35 (-1 to +11 s) and 53 s on
  average against 43; a fair foe for 89 of 96 as before. The field: the bots fight 67.2
  percent of the seconds an enemy is in reach against 66.4, the steals are 40.1 percent
  against 38.9, the stand-in's median life is 15.8 s against 17.2 (-3.4 to +0.8 s), the final
  level median stays 10. One life (`--variant one_life --dropin 60`, seeds 1 to 24) is
  identical, match for match.

## Amended: Crews (2026-10-12)

Either variant is now played Solo, as above, or in Crews of three (sixteen crews, forty-eight
seats) or five (ten crews): a crew shares its sight, lands, comes back and arrives together,
scores every takedown its champions land, and wins or falls as one. ADR 0034 records it; Solo
is unchanged, match for match.

## Amended: Thornfray (2026-10-20)

The Wanderseed also holds Thornfray: eight champions, house bots on every seat no person takes,
in six short bouts on a Thornyard, each bout a whole battle royale `Sim` on one of the two
variants above with a kind's rules read through `RoyaleOptions.bout`, its places paying bushels.
It is the landing's fourth way to play and a tile on the home beside Respawn and One life.
ADR 0035 records it, and its amendment of 2026-12-22 makes a match one game and not six drawn
bouts; without a bout every seam reads what it read before, and both variants
are unchanged, match for match (`tests/royale_golden.test.ts`).

## Amended: the waiting Grace waits fifteen seconds (2026-10-28)

The waiting Grace's six seconds covered the joining card and two seconds more, but a person new
to the planet spends longer than that reading the screen it lands on (the steps card, the Graft
offer) before giving a first order, while its fair first foe stands 9 to 11 m off and fights
on sight the moment the Grace runs out. A Respawn Arrival's Grace now waits up to fifteen
seconds for the seat's first order, not six. Nothing else moves: three seconds at least, the
first order of any kind past them ends it, its own first attack, cast or sigil ends it at once,
and a bot playing the seat orders on its first decision, so a bot's seat still ends its Grace at
three seconds. A graced champion cannot act without ending its Grace, so the longer wait shelters
only a seat that stands still. One life and every Respawn return are unchanged. Rules 18
(`src/sim/royale/grace.ts` ARRIVAL_GRACE_MAX_S, `tests/royale_grace_wait.test.ts`).

## Amended: a return with no pick comes back beside a cache (2026-11-19)

A Respawn return with no pick that would do (and in Crews, no crewmate clear of a fight to come
down beside) comes back LANDING_CACHE_M from a plain cache standing in the light it comes back
to, at an Arrival's depth and at least RETURN_CLEAR_M from every enemy standing: of twelve fixed
headings round each such cache, the point farthest from every enemy. With none, the edge of the
light as before. No draw from the match's stream. Every seat alike: the house brain picks
nothing, so a bot's return comes down beside a cache too. A pick is unchanged, One life is
unchanged, and a Thornfray bout keeps its own return as it keeps its own landing. Rules 24 (`src/sim/royale/return_pick.ts` cacheReturn,
`tests/royale_return_pick.test.ts`).

## Amended: the Fevertide (2026-12-20)

Respawn's middle minutes had no moment of their own between the first Seedfalls and the
Last light. **The Fevertide** (CONTEXT.md, `docs/design/fevertide.md`): from 2:30 to 3:00
after the landing, called twenty seconds ahead, every spell a champion casts comes back in
half its time and gives half its mana back (`royale/fevertide.ts`), for people and bots
alike. One life and the Thornfray have none of it. It is told on the wire as
`royale_fevertide` (called, begins, ends, with its end), shown as calls, a pill beside the
rank line and a warm screen edge, and read by the bots through an additive observation
field, `ObsRoyale.fevertide` (its end, from the call on). `ROYALE_RULES_VERSION` 32.
