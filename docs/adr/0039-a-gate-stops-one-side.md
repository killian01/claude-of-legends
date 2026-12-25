# A gate stops one side

Vorrund (`docs/design/vorrund.md`) plants a fortress gate that his foes cannot cross and his friends
walk through. Every wall until now, of the map or raised by a spell, is ground: it blocks the cells
the path search, the walk and the dashes all read (`src/sim/walls.ts`), so it stops everybody. Ground
has no side, and one grid a team, on the plane and on the planet's sphere, would cost every match for
one champion.

## Decision

- **A planted gate is a unit**, of kind `'gate'`, on its bearer's team, with an `ownerId`. It has
  health, it can be attacked, area spells hurt it, it is in the snapshot and the replay like any unit.
  It never moves, never acts, and takes blows only: it cannot be slowed, marked, named or traded with.
- **It is not ground.** It blocks no cell and changes no path. After everything that moves a body in a
  tick, a foe's step that crossed the gate's line is put back on its own side, and a foe that was
  walking somewhere is slid along the door towards the end that is the shorter way round
  (`src/sim/gate_line.ts`, its shape in `gate_geo.ts`). Champions, minions, the dead and beasts of the camps obey the one rule, and
  none needs to know the gate is there.
- **A dash, a push, a pull and a carry stop at it, a blink clears it**, as with every wall. What cannot be touched in the air
  passes over.
- **A foe's shot stops on it and hurts it**: a champion's and a minion's, a spell's bolt and a ranged
  attack. A tower's and a beast's go through, the Stillward's rule. Friends' shots pass.
- **It can never close a passage.** It is refused, unpaid, where neither end has room to walk
  round, and the slide only ever turns to an end that has room.
- **It lasts until something is done to it**: broken by a foe, taken back by its bearer, or gone with
  its bearer. No timer.
- **Nobody strikes it by accident**: an idle champion, an attack-move, a wave and a summoned
  pack pass it by. It is
  struck by an order on it, an area spell, or a shot that stops on it.
- **A key may do another thing while the gate stands** (`AbilityDef.planted`): content, read by the
  one casting path, for people and bots alike.
- **A Policy sees it as a unit in team vision**, with `ownerId` and one additive v0 field, `facing`,
  the way it is set. A gate is revealed to everyone, like a tower.

## Consequences

A second bearer declares a `GateSpec` on its passive and inherits all of this. A match without one
pays a walk over the units a tick. The slide works because the door is short and straight: a longer
or a bent one would need the path search, and is another decision. A client that predicts its own
walk (ADR 0028) has to know the line as well, with the same module, before the champion is released.
