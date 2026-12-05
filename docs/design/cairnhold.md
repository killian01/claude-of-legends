# Cairnhold

The sixth Thornfray bout kind (`CONTEXT.md`: Cairnhold, Cairn; ADR 0035; built by
`docs/adding-a-bout.md`). Three Cairns stand round the heart of the Thornyard; stand alone in one
for two seconds and it is yours, and it stays yours until someone else does the same. Every Cairn
you hold counts its seconds for you, wherever you are. The most seconds held when the clock runs
out wins.

## Why it is fun

Every other bout has one place to be: Emberstray's Glow, Mauldrum's Voidmaul, Seedwrest's Sunpith.
Cairnhold has three, and a claim outlives the champion who made it, so the bout is about where to
be next rather than where to stand. Holding one Cairn counts a second a second; holding two counts
twice as fast, so the leader is whoever spreads, and whoever spreads has every Cairn guarded by
nobody. The choice every few seconds is the bout: stay on the Cairn you hold and fight whoever
comes, or walk off it to take another while the enemy is busy elsewhere. A champion who loses a fight
still keeps what they claimed, and the one who wins it has to walk over and stand two seconds to
take it. A fall costs five seconds and the walk back, and the claims made before it keep counting.

## How it plays

- Respawn's death: a fall costs five seconds and the walk back.
- The Thornyard is the Ruins or the Cliffs, 40 m around the region's heart. One closing (phase 5)
  to 34 m from 65 to 80 s, the light held to 115 s, the outside burning 4 percent a second from
  the first second. The clock ends the bout at 100 s.
- Three Cairns, rings 9 m across, stand 21 m from the Thornyard's heart, a third of a turn apart,
  the first heading drawn at the landing on the bout's stream
  (`src/sim/royale/bouts/goal_cairnhold.ts`). At 21 m each stays lit to the clock (21 + 4.5 + the
  closing's 4.8 m slide is inside 34 m) and stands on open ground in both regions: the Cliffs have
  a ring of rock about 15 m from their heart, the Ruins a broken wall about 12 m out.
- A champion standing in a Cairn with nobody else in it for 2 s without a break claims it. A
  second champion in it stops the claim, which starts over; the holder standing on its own Cairn
  is such a second champion, so a Cairn is defended by standing on it. A fallen champion, or one
  still untargetable from its return, neither claims nor stops a claim.
- A claim lasts until another champion claims that Cairn: through a walk away, a fall and the
  return.
- Ten caches at landing, back 40 s after opened; the Clamors run. No Seedfall, Rising, camp, pad,
  mark, Burr, Last light or Upstart.
- The count, "s held" (`src/sim/royale/bouts/score_cairnhold.ts`): every tick each Cairn counts its
  holder one tick. Ties: fewer falls, the earlier tick the count was reached, the lower seat.
- Everyone sees the Cairns: the engine draws a circle goal as a ring with a tall column of light,
  pale blue unclaimed, gold when yours, red when another's, and a dot on the minimap
  (`src/render/planet_goals.ts`). While none is on the screen, an edge arrow points to the nearest
  Cairn that is not yours (`src/ui/bout_goal_arrow.ts`), as it does to Emberstray's Glow.

## How a bot plays it

The house brain with `CAIRNHOLD_BOTS` (`src/sim/content/bots/bout_skills.ts`) and the `claim`
errand (`src/sim/royale/bot/bout_calls.ts` `claimCall`), asked after the fight block like every
errand, so a bot with an enemy in reach fights it first. From 30 percent health: to the nearest
Cairn that is not its own (a lit one before one in the dark), to its heart, and held still there
until it is claimed; then on to the next. A bot holding all three walks back to the nearest and
guards it.

## Numbers (seeds 1 to 6, `scripts/thornfray_report.mjs --bout cairnhold --seeds 6 --standin`)

36 bouts, every one ended by its clock at 1:40; first fall at 9 s (median); 16.5 takedowns a
bout; the winner's count 67.5 s (median), every champion's 31.8 s; fighting 85.9 percent; the
decisions 39.5 percent fights and 25.7 percent the claim errand. A stand-in that gives no order
places 7.9 and never wins. Places by skill: strong 3.6, gentle 3.9, normal 4.3.

A first draw at 15 m from the heart put every Cairn of the Cliffs half on its ring of rock (55
percent walkable); 21 m stands them on open ground in both regions (over 95 percent, held by the
kind's test).

## Art

Each Cairn has a body of its own, modelled from nothing in Blender by `scripts/build_cairn.py`
(`public/models/effects/cairn.glb`, about 60 KB): five rough flat stones stacked a little over a
meter, four small stones about its foot (one mossed), and a crown stone of light. The game stands
it at the heart of each ring at two and a half times its authored size, about three meters, and
the crown takes the ring's color: pale blue unclaimed, gold yours, red another's
(`src/render/sunpith.ts` `STANDING_MODELS`, drawn by `src/render/planet_goals.ts`). The column of
light rises from inside the crown, so the stones stay in sight under it.

## Slices

1. (2026-12-05) The kind, its goal, its count, its errand, its tests and pinned bouts, the arrow to
   the nearest Cairn not yours (and to Emberstray's Glow), released, with News.
2. (2026-12-05) The Cairn's own body (`scripts/build_cairn.py`), drawn at each Cairn's heart, its
   crown taking the holder's color.
3. Open: the claim's progress shown on the ring. The wire carries a goal's holder only; a claimant
   and its share would be engine work (a primitive's field), for the maintainer to weigh.
