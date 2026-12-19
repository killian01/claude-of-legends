# The Fevertide

A Respawn event: once a match, the Wanderseed's sap runs hot for thirty seconds, and every
spell a champion casts comes back in half its time and gives half its mana back. It is the
half minute every match is loudest: the fights that were trading one spell each turn into
storms of them.

## Why it is fun

- Respawn is a match of fights, and a fight is made of spells. For half a minute the game
  gives everyone twice as many: a combo that needed a cooldown now comes round again before
  the target has walked away, a mage casts four bolts where it cast two.
- It is called twenty seconds ahead, so the match leans into it: a champion low on health
  hides and comes back for it, a champion with a takedown streak walks toward the busiest
  fight before it begins.
- No death is final in Respawn, so a storm of spells costs a few seconds of waiting and
  gives the most takedowns of the match. It runs while the Dusk's first closing draws the
  light in and the Seedfall that lands at 3:10 has just been called (2:40), so the storm
  meets the race to that seed.
- It changes nothing a player must learn: the same keys, faster.

## How it plays

- 2:10 after the landing: called. Every champion is told, with the half minute's end.
- 2:30 to 3:00: it runs. A cast sets its cooldown as always, then the cooldown left is
  halved on the same tick, and half the spell's mana cost is given back (never past the
  champion's mana). A spell's charges keep their own clock. Grafts that touch a cooldown
  (Overgrowth) apply first; the Fevertide halves what remains.
- 3:00: it ends. A spell cast at 2:59 keeps its halved cooldown.
- For a person: nothing new to press. On a phone, the same buttons, more often.
- For a bot: the house bots cast whenever a spell is ready and an enemy is in reach, so
  they cast more by the same rule (eight bots on seeds 1 to 6: 150 casts in the half minute
  without it, 202 with it). Their answer to the call comes with slice 2: while it runs, a
  bot with no enemy in sight walks toward the nearest champion it knows of rather than a
  cache, so the storm finds a fight; bots fight on sight as always.
- How a foe deals with it: the same as any fight, faster; it favours whoever stands in a
  fight when it begins, so the call is the moment to choose where to be.

## Numbers

`src/sim/content/royale_events.ts`: `FEVERTIDE_AT_S` 150, `FEVERTIDE_CALL_S` 20,
`FEVERTIDE_LASTS_S` 30, `FEVERTIDE_COOLDOWN_SCALE` 0.5, `FEVERTIDE_MANA_BACK` 0.5.
Without the mana given back the halved cooldowns ran the mana dry (eight bots under 60 mana
eighty times as often) and gave only 30 percent more casts.

## What it costs

Nothing on the map: no unit, no projectile of its own. One check per cast event while it
runs. On the wire one event per step (three a match). The look is a tint and a banner, no
new geometry, so a phone sharing the map with fifty champions pays only for the extra
spells, which are the point.

## Its look and sound

- The banner: "The Fevertide in 0:20", then "Fevertide: spells come back twice as fast",
  in the event colour of the Last light's line.
- On the planet: while it runs, the light warms toward sap amber and each champion's cast
  flash (the shared one) is drawn amber; a ring of sap light pulses outward from the
  champion when it begins. Placeholders from the shared vocabulary until the artists' pass.
- For the artists (vfx): a sap surge on the planet's surface when it begins; (sound): a
  rising sap boil for the call and a deep pulse when it begins and ends.

## What could go wrong

- Too strong for the burst champions: a champion whose kit is one long cooldown gains more
  than one of short ones. Measured before release over 24 Respawn seeds, per
  champion, in the window.
- No fun to face: a stun lock. Crowd control cooldowns halve too; if a chain of stuns holds
  a champion through the window, the release slice gives stuns their full cooldown.
- Too quiet: a match whose fights are far apart in the window. The call is there so champions
  walk toward each other; the release measures the casts in the window.

## Choices weighed

- Once a match against a cycle: once, so it is an event and not a stat. A second one at the
  Last light was the other way; the Last light already counts takedowns double there.
- Cooldowns against damage: damage would only shorten fights; more spells make them louder
  and longer to read, and feed the spell weavers who carry the matches.
- Respawn only: One life's fights decide the match, and a window that doubles spells would
  decide it by the clock.

## Slices

1. The rule (2026-12-19): the clock, the cooldown and the mana, its events, behind
   `FEVERTIDE_RELEASED` (false), with its test. No player meets it.
2. The release: the wire (`server/royale_snapshot.ts`, `src/net/royale_client.ts`), the
   banner and the rank line, the planet's tint and pulse, the bots' answer to the call, the
   balance read (24 Respawn seeds), `ROYALE_RULES_VERSION` moved with the goldens,
   `FEVERTIDE_RELEASED` true, the News with a picture taken in a match while it runs.
