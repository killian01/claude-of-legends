# The Snowfall

A seasonal event of the 5v5: for two weeks at the turn of the year it snows on the Star Orchard,
snowdrifts lie along the lanes, and champions throw snowballs.

## What it is and why it is fun

The map everyone knows turns white overnight. It is the first thing a player sees of the match, and
the second is a snowdrift on their own lane with four balls piled on it. Walk over it and a snowball
is in your hand; attack an enemy champion and it flies, from further than any attack reaches, bursts
on them and slows them. Nothing to buy, no key, no menu.

It changes the lane in one small way: a champion who fights up close opens with something thrown,
and one who fights from afar has a slow to walk away behind. The drifts between the two waves are
the ones both sides want, so there is a reason to step forward before the first fight.

## Rules

- **Twelve drifts**, four a lane: two where the waves meet (9 m either side of the lane's middle)
  and one before each side's outer tower (26 m), 3.4 m off the middle line, one team's the mirror
  of the other's.
- A champion within 1.7 m of a full drift with an empty hand takes the snowball; two on it at once,
  the nearest does. The drift lies full again after 35 s.
- **A snowball** is held 45 s, then melts. It is lost on a fall. One at a time.
- It is thrown by itself at the enemy champion its holder attacks, once within 9 m and in the
  team's sight: 20 magic damage and 6 a level, and 30 percent slower for 1.5 s. It follows its
  target. A stunned champion does not throw, and a hidden one keeps it.
- Everyone sees which drifts are full, and who holds a ball: it circles its holder. A drift that
  empties in the fog so tells that somebody passed there: read it.
- It is neither a spell nor an attack: no passive, item or graft that answers one answers it.

The numbers are in `src/sim/content/snowfall.ts`, the rule in `src/sim/snowfall.ts`.

## When

From 2026-12-23 to 2027-01-06, UTC (`src/net/snow_days.ts`): every online 5v5 and the practice
match. Not the Range, the Arena, sparring or the environment, whose matches stay comparable from one
week to the next. The host reads the calendar as it makes the match, so one under way keeps its
weather and its replay snows again (ADR 0037).

Next winter: change the two dates.

## How it plays

- **A person** walks and attacks. The first snowball of a match says what throws it, in one line;
  the chip in the bar keeps saying it. A phone needs nothing more.
- **A bot** steps up to 7 m aside for a full drift when it is above 70 percent of its health, no
  enemy champion, camp, creature or structure is within 8 m, neither it nor the drift is in an enemy
  tower's reach, and no coach's order stands (`src/sim/playbook/snow.ts`). It is a reflex of the engine, so an account's own bot has it too.
  Its throw is the same as a person's: whoever it attacks.
- **Against one:** a ball circling a champion says the next exchange opens with a slow. Step out of
  its 9 m, or make them spend it on a bad moment.

## Balance

Eight seeds of twelve minutes, house fighters on both sides, the same lineups with and without the
snow: 28 takedowns a match without, 30 with, 192 minion kills without, 181 with, some 59 snowballs
thrown. The snowball never decides a fight on its own: at level 1 it
hurts less than a basic attack.

## The picture

- The map's own materials whiten where they face the sky, thin on the paved lanes so the ground
  still reads (`src/render/snow_cover.ts`). No mesh and no file are added.
- Flakes around the camera, one draw, moved by the graphics card; fewer once the quality dial has
  given up the shadows (`src/render/snowfall.ts`).
- The mounds, their balls and the balls in hand: three instanced draws.
- The throw and its burst: `src/render/vfx/snowball.ts`.

## What it borrows until the artists make its own

The burst plays the shared spell hit. It would like a soft packed-snow thud, a crunch when a drift
is taken, and a throwing gesture.
