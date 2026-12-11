# Wreathfall

The seventh Thornfray bout kind (`CONTEXT.md`: Wreathfall, Gildwreath; ADR 0035; built by
`docs/adding-a-bout.md`). Take down the most champions. The leader wears the Gildwreath, a wreath
of gilded light everyone can see, and taking its wearer down counts three takedowns, not one.

## Why it is fun

Every bout so far counts something on the ground: caches, a Glow, the Voidmaul, a Sunpith,
Cairns. Wreathfall counts only the fights, and then puts a light on whoever is winning them. The
leader is the one everybody wants: an arrow at every other champion's screen edge points to them,
and one takedown on them is worth three on anyone else. So the leader has a choice every few
seconds, press on for more or step back into the crowd's blind side and keep the lead, and a
champion two behind is one good fight from the top. The wreath moves the moment the count does,
so the hunt keeps changing direction and the bout never settles into one champion running away
with it.

## How it plays

- Respawn's death: a fall costs five seconds and the walk back.
- The Thornyard may stand in any of the six regions, 40 m around the region's heart. Two closings:
  to 32 m from 40 to 55 s (phase 4) and to 24 m from 75 to 88 s (phase 5), the light held to
  115 s, the outside burning 4 percent a second from the first second, then 5 and 7. The fights
  are drawn closer as the clock runs. The clock ends the bout at 100 s.
- The count, "felled" (`src/sim/royale/bouts/score_wreathfall.ts`): a champion of the bout taken
  down counts one for the champion credited with it, and three when it wore the Gildwreath. A
  fall to the Dusk, or to nothing of the bout, counts for nobody. Ties: the earlier tick the
  count was reached, fewer falls, the lower seat.
- The Gildwreath (`src/sim/royale/bouts/goal_wreathfall.ts`), a `'carrier'` goal: worn by the
  standing champion with the most takedowns, one or more. On a tie it stays on its wearer; else it
  goes to the lower seat. While its wearer is down it is worn by the next standing leader, or by
  nobody. A champion back from a fall does not take it up until its grace ends and it can be
  struck; a wearer a kit makes untargetable for a moment keeps it. Before the first takedown it
  stands nowhere.
- Ten caches at landing, back 40 s after opened; the Clamors run. No Seedfall, Rising, camp, pad,
  mark, Burr, Last light or Upstart.
- Everyone sees the wearer: the engine draws a carrier goal as a ring at the wearer's feet and a
  column over them, and while the wearer is off the screen a gold edge arrow points to them
  (`src/ui/bout_goal_arrow.ts`), as it does to Seedwrest's Sunpith.

## How a bot plays it

The house brain with `WREATHFALL_BOTS` (`src/sim/content/bots/bout_skills.ts`) and the `crown`
errand (`src/sim/royale/bot/bout_calls.ts` `crownCall`), asked after the fight block like every
errand, so a bot with an enemy in reach fights it first whether it wears the wreath or not. From
35 percent health: an enemy wearing the Gildwreath within the Thornyard is struck when in sight
and walked to when not (every champion sees it, as a person does); a wearer in its grace is not
struck, and one out in the dark is not followed into the burning while there is light. With nobody to chase (none
wears it, or the bot does), Lastwick's hunt: a cache a step away, then a sweep of the lit
Thornyard toward what the bot has not seen.

## Numbers (six matches of house bots, seeds 1 to 6, with a stand-in that gives no order)

36 bouts, every one ended by its clock at 1:40; first fall at 9 s (median); 20.1 takedowns and
1.2 falls to the Dusk a bout; the winner's count 8 (median), every champion's 3; an enemy in
reach 85.9 percent of the time; the house brain's choices 42.6 percent fights and 14.3 percent
the crown chase. The stand-in places 7.4 and never wins. Places by skill: strong 4.0, normal 4.2,
gentle 4.0.

## Art

The Gildwreath has a body of its own: twenty gilded fronds round a band of light, five beads of
light standing on the band like a crown's points, floating flat over its wearer's head and
turning slowly, so from the game's camera the leader wears a gold ring. Modelled from nothing in
Blender by `scripts/build_gildwreath.py` (one command rebuilds
`public/models/effects/gildwreath.glb`, 56 KB), named in `CARRIED_MODELS`
(`src/render/sunpith.ts`), drawn by `src/render/planet_goals.ts` in place of the carrier mark's
column, the way the Sunpith is. Until it loads, the column stands in.

## Slices

1. The bout: data, goal, count, the crown errand, tests, pinned bouts, News. Released.
2. The Gildwreath's body in Blender, over its wearer's head. Landed.
