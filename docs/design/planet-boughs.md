# The planet's Boughs

Three new Bough Grafts (CONTEXT.md: Graft) that bend the Wanderseed's own rules instead of
a champion's numbers: one for the launch pads, one for the Dusk, one for the Risings. A Bough
is what every champion picks during the drop (and again on later offers), so these change a
match from its first seconds.

## Why it is fun

The six Boughs before these all speak about a fight: a shield, a heal, a burst of speed. The
planet around the fight (the pads that throw a champion across a face, the Dusk that closes
in, the big creatures that rise at 1:40) played the same for everyone. Each new card turns one
of those into a plan:

- **Quakestep** (shell): landing from a launch pad strikes every enemy champion within
  3.5 m for 8% of the lander's maximum health as magic damage and throws them up for 0.6 s.
  A pad becomes an engage: ride it onto a fight, or onto someone opening a cache at its foot.
- **Dusksap** (magic): the Dusk burns its holder at half strength. The edge of the light is
  where the holder fights, cuts across, and finishes what the others flee.
- **Giantfell** (damage): +25% damage to the big creatures (the Pyrefang, the Voidmaul) and
  the Warden. The holder is the one who races for the last hit.

## How it plays

- For a person: three cards at the drop as before; one of the nine Boughs may now be a planet
  card. A Quakestep landing shows an amber shockwave and dust the size of its reach, shakes
  the camera by distance at half a Seedfall's strength and sounds a lighter boom, to whoever
  sees the lander (the server's fog holds the event, `royale_pad_slam`).
- For a bot: the same draw and the same pick (`royale/bot/graft_pick.ts`, the role card
  first); every effect is the sim's, so a bot that rides a pad with Quakestep strikes like a
  person. A bot holding Giantfell answers a Rising from farther (`royale/bot/calls.ts`).
- When a card is drawn: Quakestep only in a match that stands launch pads, Giantfell only in
  one where a big creature or the Warden rises (a Thornfray bout may stand without either);
  Dusksap always (every match has a Dusk).

## Numbers

`content/grafts.ts`: `QUAKESTEP_REACH_M` 3.5, `QUAKESTEP_SHARE` 0.08, `QUAKESTEP_AIRBORNE_S`
0.6, `DUSKSAP_BURN` 0.5, `GIANTFELL_BONUS` 0.25. The planet's rules moved to
`ROYALE_RULES_VERSION` 28.

## Slices

1. The three cards, their rules, the Quakestep landing's look and sound, tests, news
   (2026-12-06).
2. The house bot plays to its Bough (2026-12-06 and 2026-12-10). A Giantfell holder answers
   a Rising and goes for the steal from 1.5 times as far (`GIANTFELL_CALL_FACTOR`). A
   Quakestep holder with no fight of its own rides a launch pad within 16 m, both ends in the
   light, whose landing falls within the slam's reach of a lone enemy it sees and would fight
   (`QUAKE_PAD_M`, `QUAKE_LAND_M`, `QUAKE_LONE_M`); a champion sees about 12 m and a pad
   throws 50, so mostly it rides toward its call's point instead (a Seedfall, a Clamor, a
   Rising, the Burr, the hunted), the landing within 12 m of it and the ride at most 2 s
   slower than the walk (`QUAKE_CALL_LAND_M`, `QUAKE_DETOUR_S`; `royale/bot/boughs.ts`). A
   Dusksap holder takes a fight on an enemy up to 6 m past the light's edge and stays that
   far out while one is in its chase (`DUSKSAP_DARK_M`, `fight.ts pickTarget`,
   `boughs.ts holdsEdge`), where any other bot lets it go. Every constant lives in `content/bots/royale_skills.ts`.

The project is closed with slice 2. No Graft card shows a painting yet, the nine Boughs
included: their paintings are a family thread of their own.
