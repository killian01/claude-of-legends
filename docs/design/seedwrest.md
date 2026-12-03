# Seedwrest

The fifth Thornfray bout kind (`CONTEXT.md`: Seedwrest, Sunpith; ADR 0035; built by
`docs/adding-a-bout.md`). One thing to carry: eight champions land around the Sunpith, a glowing
pith lying at the heart of the Thornyard, and the most seconds carrying it when the clock runs
out wins.

## Why it is fun

Every other bout shares its count: Starglean's caches are many, Emberstray's Glow counts everyone
inside it, Mauldrum's Voidmaul counts every blow. Seedwrest has one Sunpith and one carrier, so
at every moment the bout has a single target, and everyone can see it. The carrier's choice is
where to stand: deep in the light, against a wall, beside a bush, and whether to answer the first
champion who comes or to walk away from it. Everyone else's choice is whether to go for the
carrier now or to let two others fight for it first and take it from the winner. Felling the
carrier pays five seconds on the spot, so the champion who wins the fight is paid even when
another walks off with the Sunpith.

## How it plays

- Respawn's death: a fall costs five seconds and the walk back, so nobody is out of the race.
- The Thornyard is the Ruins or the Cliffs, 40 m around the region's heart. One closing (phase 5)
  to 32 m from 60 to 75 s, the light held to 115 s, the outside burning 4 percent a second from
  the first second. The clock ends the bout at 100 s.
- The Sunpith lies at the Thornyard's heart at the landing (14 m off it if a pole's landmark
  stands there). A champion standing within 2.5 m of it while it lies loose takes it up, the
  nearest first; a champion still untargetable from its return cannot, so a carrier can always
  be struck. Its carrier carries it at its feet: nothing else changes, no slower walk, no
  lost spell.
- When its carrier falls, it lies where the carrier stood. Left alone for 10 s, it goes back to
  the heart.
- Ten caches at landing, back 40 s after opened; the Clamors run. No Seedfall, Rising, camp, pad,
  mark, Burr, Last light or Upstart.
- The count, "s carried" (`src/sim/royale/bouts/score_seedwrest.ts`): the carrier counts every
  second it holds the Sunpith; the champion that takes the carrier down counts 5 more. Ties:
  fewer falls, the earlier tick the count was reached, the lower seat.
- Everyone sees the Sunpith: the engine draws a carrier goal as a ring at its feet with a short
  column of light, pale blue lying loose, gold when you carry it, red when another does, and a
  dot on the minimap (`src/render/planet_goals.ts`).

## How a bot plays it

The house brain with `SEEDWREST_BOTS` (`src/sim/content/bots/bout_skills.ts`) and the `wrest`
errand (`src/sim/royale/bot/bout_calls.ts` `wrestCall`), asked after the fight block like every
errand, so a bot with an enemy in reach fights it first. From 30 percent health: a Sunpith lying
loose in the light is walked onto (one lying out in the dark is left to go home); an enemy carrier in sight is struck, one out of sight is walked to; a bot
carrying it holds still 6 m deep in the light, and walks back toward the light's heart from
nearer its edge.

## Numbers (seeds 1 to 6, `scripts/thornfray_report.mjs --bout seedwrest --seeds 6 --standin`)

36 bouts, every one ended by its clock at 1:40; first fall at 9 s (median); 18.9 takedowns a
bout; the winner's count 49.3 s (median; 49.5 before bots left a Sunpith in the dark alone), every champion's 5.5 s; fighting 85.5 percent; a stand-in
that gives no order places 6.2 and never wins. The gentle skill places better (3.7) than
the strong (5.1): a carrier that does not go looking for the next fight keeps the Sunpith longer,
which is the bout's own lesson.

A first try with the plain held-time count (no reward for felling the carrier) left most champions
at nothing and placed the stand-in at 5.1, ahead of the strong skill: the falls tie-break ranked
a champion that never fought above every one that fought and missed. The five seconds for the
takedown fixed both.

## Art

The Sunpith has a body of its own, modelled from nothing in Blender by
`scripts/build_sunpith.py` (`public/models/effects/sunpith.glb`, under 30 KB): a sun-gold core
drawn unlit, held in five curled husk fronds of bark, three short shoots of light at its crown
and a root knot under it. `src/render/sunpith.ts` names it as Seedwrest's carried body
(`CARRIED_MODELS`, by bout kind); `src/render/planet_goals.ts` draws it in place of the carrier
mark's column, at twice its authored size: lying loose it bobs a hand off the ground, carried
it floats over the carrier's head where the carrier is drawn, turning slowly either way. The
ring at its foot keeps the holder's color.

While it is off the screen and not the viewer's own, a gold edge arrow points the way to it
with its distance (`src/ui/bout_goal_arrow.ts`, ranked after a Seedfall and the own Burr's
carrier).

## Slices

1. (2026-12-03) The kind, its goal, its count, its errand, its tests and pinned bouts, released
   with News.
2. (2026-12-04) The Sunpith's model (Blender, `scripts/build_sunpith.py`), drawn in place of the
   column for a carrier goal of this kind; an edge arrow toward it when it is off the screen.
