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
  the card; nothing to press.
- A bot: the role build of Tanks, Fighters and Supports (`SHELL_BUILD`,
  src/sim/playbook/kit.ts) grows its Stone Bulwark into it once it is sold.
  The Academy's playbooks may name it in a build from its release.
- Fighting one: spread out, or pull the carrier away from the crowd.

## What it costs

One pass over the units at 4 Hz per holder, no allocation when the count
holds. Nothing new on the wire or the screen.

## Slices

1. The item, its passive, the bots' build and the gates, behind
   `THRONGBREAKER_RELEASED = false` (items.ts): not listed, not bought, not
   built toward, not accepted in a playbook. Its painting is asked for.
2. The release: the painting wired (`ITEM_ICON_IMAGES`, the icon gate holds
   every sold item), the switch on, the 5v5 matrix read before and after
   for the fighters, the News entry with the shop card in a match.

## Art

An item painting in the shop's style (docs/design/icon-art-style.md): a
heavy war axe whose head is ringed with broken shield rims, struck from
three sides. A sound of its own for Fray is not needed: it has no moment.
