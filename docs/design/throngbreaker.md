# Throngbreaker

A fighter's legendary for the 5v5 shop: a Stone Bulwark grown into a
weapon for the middle of a fight.

## What it is and why it is fun

Every legendary so far rewards a moment of the fight: Deathmark the finish,
Firstbolt the opening, Gale the chase, Heartbeat the rest after it. Nothing
rewarded standing in the thick of it. Throngbreaker does: its passive, Fray,
gives 8 armor and 8 magic resist for each enemy champion within 7 m, up to
three (24 of each). A fighter who wades into three foes stands as a tank; the
same fighter caught alone by one is a fighter. The choice it asks is where to
stand, and what the other team must answer is to spread out or to peel the
carrier off before turning on it.

## Numbers

- Cost 2850, builds from Stone Bulwark (1300) and Iron Blade (350).
- Stats: 40 attack damage, 300 health, 20 armor.
- Fray: 8 armor and 8 magic resist per enemy champion within 7 m, at most
  three, read four times a second and held 0.3 s, one buff of its own set in
  place so a change of count never sums with the last (`tag: 'fray'`).

Against Worldheart (3000: 650 health, 25 armor, 25 magic resist) it trades
raw defence for damage alone and catches up with three foes close.

## How it plays

- A person: it is in the shop's Legendary section with its passive written on
  its page; nothing to press.
- In the fight, its slot in the bag glows and counts the foes that feed Fray
  (`src/ui/fray_badge.ts`), only those the player can see.
- A bot: Fighters have a build of their own (`FIGHTER_BUILD`,
  src/sim/playbook/kit.ts): the Stone Bulwark first, grown at once into
  Throngbreaker, then the shell. Last in the shell's list, a match ended
  before anyone reached it. The shop lights the same steps for a player on a
  Fighter. Tanks and Supports keep `SHELL_BUILD`. The Academy's playbooks may
  name it in a build.
- Fighting one: spread out, or pull the carrier away from the crowd.

## What it costs

One pass over the units at 4 Hz per holder, no allocation when the count
holds. Nothing new on the wire: the bag's count is read from the units the
client already draws.

## Slices

1. (landed 2026-12-21) The item, its passive and the gates, behind
   `THRONGBREAKER_RELEASED = false` (items.ts): not listed, not bought, not
   built toward, not accepted in a playbook. Its painting is asked for.
2. (landed 2026-12-22) The release: the painting, the switch on, the
   Fighters' build, the count on the bag, the passive written on the shop's
   page, the News entry.

## Balance

House fighters on this build against the same fighter on the old one, same
lineup and styles, mirrored (64 matches, Dain and Ostrand): 37 to 27, kill
lines level, the item in hand near 9:30 of a match of about 22:00. In a fight
its carrier has one foe close about 40% of the time, two 13%, three 5%.

## Art

An item painting in the shop's style (docs/design/icon-art-style.md): a
heavy war axe whose head is ringed with broken shield rims, struck from
three sides. A sound of its own for Fray is not needed: it has no moment.
