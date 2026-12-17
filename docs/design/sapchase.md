# Sapchase

The eighth Thornfray bout kind (`CONTEXT.md`: Sapchase, Sapwell; ADR 0035; built by
`docs/adding-a-bout.md`). One Sapwell, a pool of bright sap, wells up inside the Thornyard. Stand
in it alone for a second and a half and you drink it: it counts one for you, runs dry, and the
next one wells up at once somewhere else. The most Sapwells drunk when the clock runs out wins.

## Why it is fun

Every bout that stands a goal on the planet keeps it there: Emberstray's Glow drifts slowly,
Cairnhold's Cairns stay put, Seedwrest's Sunpith stays with whoever holds it. Sapchase never lets
the crowd settle. The well is gone the moment someone drinks it, and the next is sixteen to thirty
meters away, so every drink starts a race and every race ends in a scramble: whoever arrives first
has to stand alone in it for a second and a half while the others arrive. A champion who wins the
fight at the well drinks; a champion who loses it is already nearer the next one than the winner.
The bout is a run of short heats, about one every twelve seconds, and the reading that wins is
where the next well will be and who will get there with health left, not who stands longest.

## How it plays

- Respawn's death: a fall costs five seconds and the walk back.
- The Thornyard is the Ruins or the Cliffs, 40 m around the region's heart, as Cairnhold's and
  Emberstray's (the Lakes' and the Groves' hearts are water and thicket). One closing (phase 5) to
  34 m from 65 to 80 s, the light held to 115 s, the outside burning 4 percent a second from the
  first second. The clock ends the bout at 100 s.
- One Sapwell at a time, a ring 8 m across (`src/sim/royale/bouts/goal_sapchase.ts`). Its route,
  32 stops, is drawn at the landing on the bout's stream: every stop within 20 m of the
  Thornyard's heart and off the poles' landmarks, each 16 to 30 m from the one before (nearly always: a stop whose draws all miss takes the nearest
  miss). Within 20
  m every stop stays lit to the clock (20 + 4 + the closing's 4.8 m slide is inside 34 m).
- A champion standing in the well with nobody else in it for 1.5 s without a break drinks it. A
  second champion in it stops the drink, which starts over. A fallen champion, or one still
  untargetable from its return, neither drinks nor stops a drink, so a drinker can always be
  struck.
- A drunk well runs dry at once and the next stop of the route wells up in the same tick. A route
  walked to its end starts over from its first stop (never reached in 100 s: about eight wells are
  drunk a bout).
- Ten caches at landing, back 40 s after opened; the Clamors run. No Seedfall, Rising, camp, pad,
  mark, Burr, Last light or Upstart.
- The count, "drunk" (`src/sim/royale/bouts/score_sapchase.ts`): one a well. Ties: the earlier tick
  the count was reached, fewer falls, the lower seat. A well drunk first keeps a tie, so drinking
  early is worth something even when the others catch up.
- Everyone sees the well: the engine draws a circle goal as a ring with a tall column of light and a
  dot on the minimap (`src/render/planet_goals.ts`), and while it is off the screen an edge arrow
  points to it (`src/ui/bout_goal_arrow.ts`, the nearest circle the viewer does not hold).

## How a bot plays it

The house brain with `SAPCHASE_BOTS` (`src/sim/content/bots/bout_skills.ts`) and the `claim`
errand Cairnhold's bots already run (`src/sim/royale/bot/bout_calls.ts` `claimCall`): from 30
percent health, to the well anywhere in the Thornyard, to its heart, held still there until it is
drunk; then on to the next the moment it wells up. Asked after the fight block like every errand,
so a bot with an enemy in reach fights it first: the well is where the fights are.

How a bot fights it: like any champion it strikes whoever stands in reach, and a rival standing in
the well is in reach of every bot walking into it.

## Numbers (seeds 1 to 6, `scripts/thornfray_report.mjs --bout sapchase --seeds 6 --standin`)

36 bouts, every one ended by its clock at 1:40; first fall at 9 s (median); 17.3 takedowns a bout;
about eight wells drunk a bout; the winner's count 3 (median), every champion's 1; fighting 85.2
percent with an enemy in reach; the decisions 40.1 percent fights and 22.0 percent the claim
errand. A stand-in that gives no order places 6.6 and never wins. Places by skill: gentle 3.7,
strong 4.1, normal 4.7.

## Art

The Sapwell is drawn by the engine's circle goal: the ring and its column of light, as
Emberstray's Glow is. It is to get a body of its own (a pool of amber sap welling up out of
cracked roots, standing at the ring's heart through `STANDING_MODELS` in `src/render/sunpith.ts`,
as the Cairn does) and a sound when a well is drunk.

## Slices

1. (2026-12-16) The kind, its goal, its count, its bots on the claim errand, its tests and pinned
   bouts; registered, out of the pool (`released: false`).
2. (2026-12-17) Released (`released: true`, in the pool), with its News and an in-game picture.
   The Sapwell's own body and its drink sound are asked of the artists (the studio's bodies and
   sound nights); until they land, the well is the engine's ring and column of light.
