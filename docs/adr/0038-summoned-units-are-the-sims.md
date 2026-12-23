# Summoned units are the sim's to lead

Sabran (`docs/design/sabran.md`) is the first champion whose fighting is done by bodies it raises:
up to 16 Siltwights of its own, that last until they are killed, in a match where a battle royale
may seat fifty champions. Until now every unit was a champion, a minion, a structure or a beast of
the map, and nothing belonged to anybody.

## Decision

- **A summoned body is a unit** of kind `'wight'` with an `ownerId`, on its owner's team. So
  everything that already works on a unit works on it: hostility, vision, area spells, towers, the
  snapshot, the replay. What differs is written where the kind is switched on, not beside it.
- **The sim leads it; nobody commands it.** No Policy action and no command of the wire names a
  summoned body to move it. Its owner leads it by what it already does: where it stands (the
  leash), where it sends a few (an aimed spell), whom it marks. A person and a bot therefore have
  the same hands, and the action space (ADR 0002) is unchanged.
- **One brain a pack, not one a body** (`src/sim/wights/`). One target search every few ticks for
  the whole pack, staggered between packs; each body walks straight at it with a wall slide and
  spreads only from its own pack. No path search.
- **Two ceilings.** A cap a summoner and a budget for the whole map (`content/wights.ts`). A rise
  past either fuses into a body that stands (a Mourner: more health, more strike, more size)
  rather than adding one, so the crowd grows in weight and the unit count does not.
- **What a body gives is its owner's.** Its damage, its takedowns and its assists are credited to
  the owner; it earns no experience and gives none, and pays its killer a little gold. Damage it
  takes and deals counts as its owner being in a fight.
- **It does not outlive its owner.** The pack crumbles when its owner falls or recalls home, and
  nothing is paid for a body that crumbles.
- **A Policy sees it as any unit in team vision**, with two additive v0 fields on the row:
  `ownerId` and `mourner`. A policy that ignores them sees small enemies with little health.
- **The wire carries the same** (`src/net/wight_wire.ts`): owner, birth tick, the Mourner flag and
  a facing, inside the team's vision only. The rise, the strike and the death are read from those
  and from the events every unit already sends; the knock needs no message.

## Consequences

A second summoner adds a `PackSpec` to its passive and inherits all of this. A summoned body that
is not led this way (a turret, a single guardian with orders of its own) is another decision: this
one is about crowds. A champion's balance now depends on how foes spend area spells, so the bots'
rules against a pack (`src/sim/playbook/pack_play.ts`) are part of the champion and change with it.
