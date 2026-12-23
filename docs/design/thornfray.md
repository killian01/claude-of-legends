# Thornfray, four short games for eight

Status: being rebuilt from 2026-12-22. It opened as six drawn rounds with a rule each; it is now four
games, and a match plays one of them from its start to its end. This page is the contract the
code is built to. The decision record is ADR 0035 (amended).

## The one idea

**A match is one game, picked by name on the menu, over in about five minutes.** A newcomer knows
in five seconds what to do, who is with them, and who is winning. Eight champions, house bots on
every seat no person takes.

| Game (`FrayGameId`) | Title | Line under it | Sides | Ends |
|---|---|---|---|---|
| `team_takedowns` | Team Takedowns | First team to 30 takedowns | 4 against 4 | 30 takedowns, or 5 minutes |
| `hunt` | The Hunt | One giant. Bring it down, then be it | 1 against 7 | 15 points, or 4 minutes |
| `points` | Hold the Points | Every point you hold scores | 4 against 4 | 400 points, or 5 minutes |
| `last_standing` | Last One Standing | One life. Outlive everyone | each alone | 3 rounds |

## Rules every game shares

- **Nothing to collect and nothing to choose once it starts.** Everyone lands at the same level
  (11) with the same number of pieces of their own build (8), and keeps both. No caches, no loot, no experience, no
  Grafts, no prize, no landing pick, no return pick, no Seedfalls, no pads, no creatures. What sets one
  champion over another is what it does there:
- **A takedown makes you stronger, at once** (CONTEXT.md: Stature). One step: 7 percent more damage to
  champions, 3 percent more health, given with it, a body 4 percent larger, and the blow gives back a
  fifth of the health missing, so a kill saves a life. A hand in one (a blow in the last 10 s) is half
  a step. Five steps at most. Three in a row take two or three attacks off the nineteen it takes to bring
  a champion down. By itself, with nothing to pick up, and the same in the four games.
  - **It can be lost.** A fall leaves half of it, in whole steps.
  - **Bring down someone stronger and you take their place**: as strong as they were, and a step more.
    So the strongest is the one everybody wants to bring down, and a side that is behind has a way back.
  - It lasts the round. In Last One Standing, where a fall is out, nothing is ever lost. Nothing moves
    once the round is decided.
  - **In The Hunt** a catch is a step for the giant too, and what a champion has it keeps as it takes the
    role and as it loses it. To the giant, several champions strong already, a step is worth half as
    much; past its 32 s it brings no health with it.
- **The yard** is a 40 m cap of the planet. Outside it burns. In the respawn games the edge never
  moves, and a walk between two places inside never leads outside; in Last One Standing it closes.
  The few pockets by the edge that can only be reached from outside are no ground during a round:
  nobody lands, comes back or is thrown there.
- **A fall costs 5 seconds** in the respawn games. The champion comes back by itself, on ground that
  does not burn, away from the enemies in sight: on its own side's half when there are sides.
- **Time.** Gathering at most 10 s (Start now for its opener), 6 s of countdown over the yard before
  the first round (4 s before the others), the round, 3 s with the result on the screen while the
  world plays on and nothing counts, then the next round or the end screen.
- **Leaving.** A seat left is played by its bot and stays its person's: entering the same game
  again takes it back, entering another lets it go. Nobody takes a seat once a match has started.
- **Points over rounds** (Last One Standing only): a champion scores one point for each champion it
  outlived, 7 for the first to 0 for the last. The most points after three rounds wins; a tie goes
  to the better place in the last round.
- **The points** (Hold the Points): three circles 11 m wide, 20 m from the yard's heart, A on side
  0's half, C as far on side 1's, B between the two. A side alone in one takes it in 3 s; what it has
  taken falls back at the same pace when it leaves, and waits while both sides stand in it. A point
  taken is held until the other side takes it, and gives one a second. A seat's own count is the
  points it took.
- **The Hunt**: each for itself, one hunter against the seven hunted, who cannot hurt each other and
  share what they see. It is a chase, then a fight: the hunted run, gather, turn on it, and one of
  them takes its place.
  - **A hunter gets its start.** It is named 3 s before it hunts, to everyone, at the landing and as
    the one before falls. Nobody hunts meanwhile, so nobody can strike it: the time to run. As it
    begins nothing touches it for 2 s.
  - **It is frightening.** Four times its health, twice its damage, 35 percent faster, 1.4 times as
    big, and each of its attacks takes a tenth of the health of whoever it strikes besides, so the
    champions that live by their spells are frightening too. For its first 8 s it rushes: 45 percent
    faster still, its blows 1.6 times as hard. It is hard to hold: a slow, a root, a stun, a taunt, a fumble or a throw lasts it
    35 percent of its time, nothing holds it again for 1.5 s after one ends, and it is moved half as
    far. Everyone sees it wherever it is, and it is told where the nearest of them is.
  - **A catch feeds it**: 1 point and a quarter of its health back. After 32 s it tires, and nothing
    heals it any more, so no hunter keeps the role for the round. One that has caught nobody for
    25 s burns, 1.5 percent of its health a second, until it catches someone or falls.
  - **Bringing it down pays**: 3 points to whoever does, 1 point to each other champion that struck
    it in the last 10 s; it comes back as one of the hunted. When the dark or its own burn takes it,
    the 3 are the last champion's standing that struck it.
  - **Everyone gets a turn.** The next one is a champion standing that struck it, and those that have
    been it the least go first: the one that brought it down if it is among them, else the one with
    the fewest points. So the first time you bring it down you are the giant, and a hand in it is
    enough once others have had theirs; seven of the eight are it in a round of bots. When nobody
    ever struck it, the one standing nearest. It is never given to a champion that is down.
  - **The first is a bot**, the strongest dealt.
- **Bots play every rule a person plays**, from the same public signals, and fight on sight.
- Between people: with sides, people are dealt to the two sides in turn, newcomers last, so two
  people who enter together are never four against none.
- **Level at the clock**, two sides or, in The Hunt, two champions: the round plays on until one
  leads, a minute at most; the fewer falls win past it. Two level at fifteen play on alike.
- **A side's bots** keep together, join an ally's fight they can help win and wait out one they
  cannot, so nobody comes back into a lost fight alone. Over the points they share themselves out,
  three on one at most, and leave one they hold in peace. They go with a person who is on the move
  and never wait on one who stands idle.
- **The bots of The Hunt**: the hunted scatter from the one about to hunt, whoever stood round it,
  keep 15 m away for its first 10 s, run when it comes, and gather. Four near one another then turn
  on it, or fewer beside one it has just caught or once it is under 45 percent: four of them at first,
  one more for every 20 s it hunts, six at the end, the others waiting for the next moment, never on
  one spot. The hunter goes for the one alone and to where it is told the nearest is, and leaves a
  crowd of six. More of them go at once at a giant that has grown: one more for every two steps.
- **Bots and stature**: they weigh everyone by it, go for the strongest of two enemies as near, join a
  strong ally's fight sooner and follow the strongest bot of their side; with more of it a bot takes a
  worse fight, and leaves a losing one with more health left.
- **The two sides are balanced once**, by the skills their bots are dealt, a person counted as a
  normal bot and a newcomer as a gentle one. Nobody plays better or worse for the score.
- **The ladder**: a takedown and an assist pay as in the battle royale; the end pays 40 to the first
  and 20 to the second and third, or with sides 40 to every person of the winning side.

## What the screen says

The rule of the page: **at any moment of play, twelve words at most** outside the champion's own
bar, the kill feed and the names over champions. A picture, a color or a place in the world before a
word, a plain word before a name.

1. **One panel at the top, nothing under it.** The title; a blue number, the clock, a red number; the
   goal in one short line. Blue is you or your side, red is the best rival (with its name) or the
   other side. Last One Standing shows "5 left" in place of the two numbers. It is the largest
   text on the screen, and its clock is the only clock. Level at the clock, the title is what ends it:
   "Next point wins". In The Hunt one wide red bar under the numbers is the hunter's health, with its
   name; the hunter's own is blue. Red is the giant's there: whoever is ahead has its number in gold.
2. **The start.** The title and its line, large, in the middle for 3 seconds, as the countdown ends.
3. **Labels in the world.** Whatever the game is about carries its word over it: `A`, `B`, `C`, `GIANT`.
   The arrow at the screen's edge says the same word and the distance. Blue is yours, red theirs,
   white nobody's; a point being taken shows its progress on its ring. The hunter is a giant whoever
   it is: 1.4 times as big, five meters tall at least, its bar 1.4 times as big; it swells as it
   takes the role, and the ring round it fills during its warning. The hunter's own arrow says
   `PREY`, toward the nearest of the others.
   **Who is strong is seen on the champion** and never written beside it (`src/render/planet_stature.ts`):
   a crown of thorns of golden light round its feet, a thorn for each half step, all of it longer and
   brighter with each, a light behind the body from the third step on, and a body that grows. Gold is no
   side's color. A thorn snaps out as it is earned, in a ring of sparks. On its bar the steps stand in
   gold where the level would, which is the same for all eight and is not shown, over a mark for each.
4. **Every score is told.** Your own takedown: "+1 Stronger", the word in the same gold, and a sound;
   "Stronger" alone where a takedown is no point; without the word for one already as strong as it
   gets. A hand in one is seen at the feet and not said, and so is what a fall takes. A point taken or lost ("We took A"),
   the lead changing, a new hunter, the ring closing, 30 seconds left, the last five seconds counted.
   One line at a time.
   What is earned is said as it is earned: "+3 You are the giant", large, over "Catch them: +1 each",
   "+1 for your help". The seven others read "Wren is the giant" over "Bring it down: +3" from its
   naming until it starts. The panel's small line waits meanwhile, and the line stands clear of the
   champion it names. "Run", and the edge beating red with the heart, each time the hunter comes for
   the viewer. A hunter that burns reads "Catch someone".
5. **Outside the yard:** the screen's edge red and "Get back inside". Nothing about it before.
6. **Down:** who did it and "Back in 3". Out for the round, "Out" with the place and "Leave", and the
   rest of the round live, over the shoulder of the champion that did it, then of whoever takes that
   one down, else of the healthiest standing: what its team sees and no more
   (`server/bout_watch.ts`). The next round takes everyone back by itself.
7. **The end:** "Victory", "Defeat" or "Wren wins" for 3 seconds, then one screen: the result, the
   eight champions with their takedowns and falls (by side when there are sides; in The Hunt their
   points and what they came from: catches, giants, helps), Play again, Another game, Home. Pictured: the viewer's champion,
   or the winner's where another won alone. A round of Last One Standing ends on your own place and what it paid ("3rd",
   "+5 points"), and the next one counts down over the first three and you, with their points.
8. **On the map in the corner** a letter is a point's, on its ring; a champion is a dot, the hunter a
   big one, and the hunter's nearest prey is a champion's dot, in sight or not.
9. **Over the bar** only what the player answers at once: stunned, rooted, slowed, burning, and the
   counter of a champion whose kit turns on it.

Not shown in these games: the Dusk's line, the ladder points as they come, the hints, the first
steps, the loot, the experience, the bag, a chip for a table, a round's card.

## The contract in code

- `src/sim/content/bouts/games.ts`: the games (`FrayGame`): title, line, the bout kind it plays,
  how many rounds, released or not. The menu, the pick, the gathering and the server read it.
- `src/sim/content/bouts/<kind>.ts`: a bout kind, as before (ADR 0035), with `scoreTo` (the count that
  ends it), `sides` (absent for each alone, `'halves'` for four against four, `'hunter'` for one
  against the rest) and `edge` (the burn outside, and the closings of a yard that closes). The level
  and the build everyone lands with, and the times around a round, are `match.ts`'s.
- The wire (`src/net/fray_wire.ts`): the entering message names the game (`game`); `FrayStart`
  carries the game, the round, how many, and each seat's side; `FraySnap` carries every seat's count
  (`cs`), the sides' scores (`ss`), each goal's claim (`gp`) and the result while it stands (`o`);
  `FrayResult` every seat's takedowns and falls, and in The Hunt what its points came from. `g` and `gp` name the points in one order, A, B, C;
  a point's holder is in `gp`, its `g` naming none. The clock is the mode block's (`end`), the champions
  left its `alive`. `src/net/thornfray_client.ts` reads them.
- A side is the unit's team, 0 or 1: `match_start` says the viewer's own (`team`) and that there are
  two (`teams`), and each row of `FrayStart` its seat's. Hostility, sight and the colors follow from
  it. Four against four, `pl` and the end's table rank the leading side's four first, and `won` is
  the side's.
- In The Hunt the hunter is team 1 and **a champion's team changes while the round runs**: the
  snapshot sends its identity again (`k` with `t`, its team, and `r`, its body), and the mirror
  world's `selfTeam` follows the viewer's own, so whatever colors or picks by the viewer's team
  reads it live, never once at the start. Each scores for itself: no `ss`, `o` names a seat, the
  end's sides are null, and the snapshot's `winner`, a team, says nothing. `hu` says who hunts and
  since when, who is about to and from when, and whether its health burns; `pr`, to that one alone,
  where the nearest of the others stands, looked for every half second; `ch`, to one of the hunted,
  that the hunter is after it (within 22 m and on its way, or it struck it in the last 3 s); the one
  goal in `g` stands over it, held by its champion, a `target` until it hunts and a `carrier` from
  then on.
- Stature is the kind's `stature` (`src/sim/content/bouts/stature.ts`), moved in the deaths by
  `src/sim/royale/bouts/stature.ts` and kept on the champion (`Unit.stature`). Every record of a champion
  that has any carries it (`sta`, in steps and halves), and its identity goes again as its body grows.
