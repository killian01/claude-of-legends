# The weather of a match is told by its host

The Snowfall (`docs/design/snowfall.md`) is the first event of the 5v5 that runs on some days of the
year and not on others, and it changes the rules: drifts, snowballs, what the bots do. The sim may
not read a clock (it plays the same on every host, and a replay plays it again weeks later), and a
switch in the content data, as the battle royale's events have, would move the content fingerprint
twice: every stored replay would be refused on the day the snow starts and again on the day it ends.

## Decision

- **The sim is told.** `SimOptions.snow` lays the drifts; without it nothing of the event exists,
  not in the world, not in the bots' observation, not on the wire.
- **The host reads the calendar once**, as it makes the match (`src/net/snow_days.ts`, UTC days):
  the server for an online 5v5, the browser for a practice match. A match under way at midnight
  keeps the weather it began with.
- **The record keeps it.** `ReplayRecord.snow` is additive: a record without it is built without
  drifts and plays as it always did, so the first snow and the last refuse no replay.
- **Matches that are compared do not have weather**: the Arena, sparring and the headless
  environment never ask for it.
- **The observation's `snow` block is additive v0** (ADR 0002): a policy that ignores it keeps its
  behavior.

## Consequences

The event's numbers (`src/sim/content/snowfall.ts`) are in the content fingerprint, like every other
table: changing one refuses the replays kept from before, as a champion's damage does. The days are
not in it.
Another season adds its own option and its own dates the same way.
