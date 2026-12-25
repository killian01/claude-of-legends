# Vorrund, the Gatewrest

A new champion (`CONTEXT.md`: Vorrund, Gate). A gatekeeper who carries half a fortress gate and plants
it where he chooses: his friends walk through, his foes and their shots do not.

Status: design agreed on 2026-12-26. Built behind the release switch (`released: false` in
`src/sim/content/champions/vorrund.ts`); the slices below say what stands. The numbers in play are in
that file, in `src/sim/content/gate.ts` and, on the Wanderseed, in `src/sim/content/royale_tuning.ts`.

## Who

**Vorrund, the Gatewrest** (Tank, top). The gatekeeper of a hill fort that was betrayed from
inside: the bar was lifted while Vorrund stood watch. When the walls fell, Vorrund tore the gate off its
hinges and walked away with it. Nobody opens it now but Vorrund. It is not a shield: it is a door, and a
door decides who passes.

## The look

A broad, heavy figure in a gatekeeper's quilted coat and rusted plate, a ring of huge keys at the belt, grey
braided hair, a tired and stubborn face. On the back or held in front with both hands: half of a fortress
gate, taller than Vorrund, black oak banded with iron, hinges torn and still holding chunks of wall. Light
leaks round its edges, warm as a hall behind it. Colours: black oak, rust, hearth gold. The walk is slow and
planted, the door swaying on the back.

## Why it is fun

It is the only thing in the game that stops one side. A door changes a fight without a hit: shooters
have to walk, a hurt friend has somewhere to run, a lane has an inside and an outside. And Vorrund
himself is two fighters, one behind his door and one without it, so when to plant is the whole game.

## How he plays, key by key

- **Passive, Barred.** Gate in hand, champions hurt him 12% less from the front; go round him. Gate
  planted, his hands are free and he attacks 25% faster.
- **Q, Slam Shut** (6 s). In hand, the door is swung flat: a wide cone of 3.8 m after 0.35 s, damage, a
  step back and a slow of 30%. Planted, two fists: 2.8 m, sooner, harder with attack damage, 35% slow.
- **W, Plant the Gate.** The door goes into the ground up to 5 m ahead, 4 m wide, and stands until it
  is broken or taken back. 300 health at level 1, 1100 at 18. Pressed again beside it (3.5 m), it is
  back in hand and ready in 4 s; called from afar, or broken, in 12 s (both shorter as W ranks up). Refused where no end has a
  way round. A friend walking through is 20% faster for 1.5 s.
- **E, Battering Walk** (14 s). Heavy steps behind the door, 7 m: the first champion met is carried
  along, and stunned 0.9 s if a wall ends it. A dash gets free. Planted, he charges to his gate from up
  to 12 m, through whoever is on the way. His own gate lets him by and not the foe he carries.
- **R, Open House** (110 s). After 0.4 s the gate opens, in hand or planted, and for 1.5 s draws every
  foe within 7 m on the side it faces. Then it slams: damage and a 1 s stun within 3.2 m. A foe escapes
  by a dash, by the back, or by breaking the planted gate. A stun closes it in his hands.

What a foe does about the gate: walk round (it is 4 m), break it together, or fight him while he has
none. What passes over it: towers' shots, beasts' shots, anything that is no shot, a blink.

## What it puts on the map

One gate a Vorrund, seen by everyone, gone when he falls. It never closes a base, a lane or a passage.
The rule and its reasons are ADR 0039.

## On a phone

Q, E and R drag like every aimed spell. W drags to place it; planted, a tap on W takes it back.

## How a bot plays it, and faces it

Shared by both bot engines (`src/sim/playbook/gate_play.ts`).

- **Playing it:** plants 2 m ahead, toward a shooter, when hurt, when a friend beside is hurt, or when
  two shoot. Takes it back once nobody is near it, fight or no fight, calls it back once left behind. E at a foe a few
  steps off, or home to the gate when nearly down, never onto ground an enemy tower holds. R on two, or on one it can finish.
- **Facing it:** holds a bolt that would die on it, and a shooter whose target stands behind it walks
  round instead of shooting the wood. The rest is the line's own doing.

## What it costs

One unit and one short pass over the units a tick, only while a gate stands. To draw: one model and one
break, cheap with fifty champions on a map.

## What could go wrong

- **It seals a fight.** Its health, one gate, two ends. The last light, where the ground is small, is
  where it would show first: a lower health there is the lever.
- **He never finishes.** He is slow, and many of his duels end with the other one running. That is a
  tank's lot, but the carry and the slow have to catch someone. Balance in the 5v5 (slice 5) settles it.
- **He crowds Korrath.** Korrath's wall is stone, 6 s, and stops everyone; this one has a side and stays.

Measured (`scripts/royale_duel.mjs --only vorrund --with vorrund`, seeds 1 to 6, at 1.05 health and
1.35 damage on the planet): 51% of the landing duels that ended (27 of 84 did not), 46% after
the calm (36 of 84 did not). In the 5v5 (`scripts/champion_matrix.mjs --row vorrund`, one seed, both
sides) 15 of 28. Few games, and lopsided by pairing: slice 5 reads them again with more seeds.

## Slices

Each finished end to end, hidden behind the content switch until the last.

1. **Done.** The gate and the four keys in the sim, on the plane and the sphere, and the bots, playing
   it and facing it. The portrait.
2. The wire: the gate's line in the snapshot and in the client's prediction of its own walk, the W
   button that says plant or take back, the pointer on a gate, its bar, its sound's events.
3. The body, made from the portrait, its walk, and the gate as a model: in his hands, planted, broken.
4. A gesture and a shape for each key, the ultimate first; the sounds.
5. Balance in the 5v5 and the battle royale, his skins, his icons.
6. Released: the pick lists, the presentation pictures, News.
