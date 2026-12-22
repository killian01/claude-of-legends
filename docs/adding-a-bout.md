# Adding a game

A Thornfray match plays one game from its start to its end (`docs/design/thornfray.md`), and a
game's rules are a bout kind: one Sim per round, over a closed engine (ADR 0035). A kind built
from the engine's pieces is a data file, at most two small modules, one bot entry and one test
file, and moves no shared version.

Read first: the design (`docs/design/thornfray.md`: the rules every game shares, what the screen
says), ADR 0035 and its amendment, and `CONTEXT.md` (Thornfray, Bout, Yard).

## The checklist

Do the steps in this order. The registries' gate (`tests/thornfray_bouts.test.ts`) fails a kind
no game names, one the engine cannot play, and one with no bot entry, no pinned round or no test
file.

### 1. The game

One entry in `src/sim/content/bouts/games.ts` and its id in `FRAY_GAME_IDS`: a title in plain
words that says what to do, never an invented name; its goal in one line under 40 characters; the
kind it plays; how many rounds; `released: false`. A newcomer must know from those two lines what
to do. Nothing of another game's name, here or anywhere.

### 2. The kind

`src/sim/content/bouts/<id>.ts`, exporting one `BoutKind` (`types.ts`), then one line in
`index.ts`. Planet rules: out of the content fingerprint; the kind's own fingerprint is computed
from this data (`boutFingerprint`), so any change to a number moves it by itself.

- `id`, lowercase letters and underscores; `version: 1`, which counts the kind's own modules (its
  scorer, its goals) and moves when they change after release.
- `base`: `'one_life'`, a fall is out for the round, or `'respawn'`, a fall costs five seconds.
- `playS`: seconds from the landing to the clock's end. `scoreTo`: the count that ends the round
  before it, absent for none.
- `sides`: `'halves'` for four against four (`src/sim/royale/bouts/sides.ts`): two teams, each on
  its own half of the yard, its score beside the seats' counts (`bout.scores`), and `scoreTo` read
  against it. `'hunter'`, with `hunter` for its numbers, for one against the rest
  (`src/sim/royale/bouts/hunter.ts`): each scores alone. Absent for each alone and against all.
- `health`: every seat's health as a share of the planet's, absent for the planet's.
- `yard`: the chord radius (40 m) and the regions it may stand in, absent for all six. The Lakes'
  and the Groves' hearts are water and thicket, and the Sanctuary's and the Open ground's stand on
  the poles' landmarks: a kind that stands something at fixed points keeps to the Ruins and the
  Cliffs.
- `edge`: the burn outside from the first second, and `closing` for a yard that closes: its
  closings, each smaller and later than the one before, numbered from the end (the last is always
  phase 5, the dark always 6), how fast the edge may move, when the light goes out. Without
  `closing` the edge never moves.
- `count`: the scorer (step 3). `ties`: the tie-breaks after it, in order, ending on `'seat'`.
- `goals`: what the round stands on the ground (step 4). `bots`: step 5.

### 3. The count

A shared scorer of `src/sim/royale/bouts/count.ts` when one fits (`survivalScorer`, the order of
the falls; `takedownScorer`). Else `src/sim/royale/bouts/score_<id>.ts`, a `BoutScorer` whose
`onEvents(events, bout)` the mode feeds every tick's events, pure, writing only `bout.counts` and, with sides, `bout.scores`.

### 4. The goal

`src/sim/royale/bouts/goal_<id>.ts`, a `BoutGoal` stepping primitives of the closed set
(`'circle'`, `'carrier'`, `'target'`) on the bout's stream. A primitive is held by a seat
(`holder`), or with sides by a side: the goal then answers `claims`, one for each primitive in
their order (who holds it, who is taking it, how far, whether both stand in it), as Hold the
Points does (`goal_points.ts`). The observation and the wire carry both already. A goal changes a
unit only through `bout.setHunter`, as The Hunt does (`goal_hunter.ts`).

### 5. The bots

A bot plays every rule a person plays, from the same signals, and fights on sight.

- The numbers: one `BoutBots` in `src/sim/content/bots/bout_skills.ts`, which the kind names.
- The errand: when the kind needs one, an entry in `BOUT_CALLS`
  (`src/sim/royale/bot/bout_calls.ts`), read off the observation alone. The brain asks it only
  after its fight block, so it never walks a bot past a fight. A kind with sides starts from the
  side's own (`side`, `side_calls.ts`): join, wait out, heal, follow, gather, press; one with points
  to hold from `points` (`point_calls.ts`), which shares the side out over them.

### 6. The tests

- `tests/thornfray_bout_<id>.test.ts`, on the shared fixture (`tests/thornfray_fixture.ts`): the
  count counts what the rule says on a staged scene; the round ends as it says; eight house bots
  play it on seeds 1 to 3; a replay loaded from the registry matches its checksum.
- `tests/thornfray_bout_versions.test.ts` pins the first round of match seed 1: add the entry, run
  the file, and copy its numbers from the failure.

```
pnpm vitest run tests/thornfray_bout_<id>.test.ts tests/thornfray_bouts.test.ts \
  tests/thornfray_bout_versions.test.ts tests/royale_golden.test.ts \
  tests/architecture.test.ts tests/determinism.test.ts
pnpm check
pnpm lint
```

### 7. The measure

```
node scripts/thornfray_report.mjs --game <id> --seeds 12
```

A match's length, what decided its rounds, its takedowns, its margin, the place of each bot skill,
the share of the time in reach of an enemy spent fighting, and with sides the share of the time an
ally is in reach and of the falls with none; `--standin` adds a seat that gives no order, which
should end among the last. With eight house bots, on seeds 1 to 24 (Last One Standing 1 to 12):

| | Team Takedowns | The Hunt | Hold the Points | Last One Standing |
|---|---|---|---|---|
| A match | 3:00 to 4:40, median 3:57 | 2:46 to 4:23, median 4:08 | 3:47 to 4:43, median 4:15 | 3:56 to 5:29, median 5:05 |
| Decided by | its count, 24 of 24 | its count 14, its clock 10 of 24 | its count, 24 of 24 | one standing, 36 of 36 |
| First fall (median) | 8 s | 10 s | 10 s | 17 s |
| A round | 51.8 takedowns | 27.1 takedowns | 51.6 takedowns | 7 takedowns |
| The margin (median) | 6 of 30 | 2 of 15 | 83 of 400 | 1 point |
| An ally within 14 m | 90.6 percent of the time | | 71.0 percent | |
| Falls with no ally there | 12.6 percent | | 31.0 percent | |
| Fighting, an enemy in reach | 89.4 percent | 88.0 percent | 87.0 percent | 88.5 percent |
| A seat that gives no order | place 7.3 on average | place 8.0 | place 7.9 | place 5.9 |

A round of The Hunt: 5 to 7 hunters, median 6, from 3 to 6 different seats, median 5. A turn lasts
37 s in the middle, 56 s at most, and catches 3.6; 99 percent of them catch someone, 94 within 10 s,
and five or more stand within 10 m of the hunter 17 percent of the time. The winner has 12 to 15
points. No bot stands idle for 12 s while one hunts, ends a round with no blow dealt or goes into the
dark. With `--slow`, every hunter a slow person that only walks to the nearest and attacks, 84
percent of the turns catch someone.

A round of Hold the Points: 16.8 points taken, 21.7 attacks on a held one of which 7.4 fail, 0.1
seconds idle on one in peace over the eight bots, and a side all on one point 2.2 percent of the
time.

### 8. Release

`released: true` on the game puts it on the menu, with an entry in the News
(`src/ui/news_entries.ts`). A game in progress is played on a local stack with
`THORNFRAY_UNRELEASED=1` (`docs/dev-local.md`).

## Rules that do not bend

- The sim is deterministic: every random draw through `Rng`, lengths and angles through
  `src/sim/exact.ts` and `src/sim/geo.ts`.
- `src/sim/` imports nothing from `render/`, `ui/` or `net/`.
- The battle royale stays identical match for match: `tests/royale_golden.test.ts` stays green
  without being captured again. Every change to a seam is read only in a round.
- A change to the engine (a new primitive, a seam, the ledger, a shared scorer, the brain's bout
  branch) moves `BOUT_ENGINE_VERSION` (`src/sim/content/bouts/match.ts`), and every pinned round is
  captured again.
