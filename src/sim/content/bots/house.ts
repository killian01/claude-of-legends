// The house styles (CONTEXT.md: House style; docs/design/bots.md, the
// bar's variety): the brains a house bot may play. One brain on every seat
// made every sparring the same match with other champions; now each lane
// seat the fill hands out draws one of four from the match seed, on every
// host (the server backfill, the Arena, sparring and the series, offline
// practice, the environment), so two matches on different seeds are not
// played the same way; the forest's seat plays the Jungler, the fifth
// style, by post rather than by draw (ADR 0023). The styles are drawn on
// the fill's stream right after the team's champions, so the lineup a
// seed gives stays the fill's. The Gentle player, the sixth, is posted
// too and never drawn: on the enemy lane seats a newcomer meets
// (gentleSeats), after the draw, so the lineup and the stream stay put.
// The Sexton, the seventh, goes with its champion: posted on a Sabran lane
// seat over the draw, which is made all the same.

import { fillSeats, type HeldSeat, seatLane, TEAM_SIZE } from '../../fill';
import type { LanePreference } from '../../playbook/types';
import type { Rng } from '../../rng';
import { BRAWLER } from './brawler';
import { GENTLE } from './gentle';
import { JUNGLER } from './jungler';
import { type BotDef, LANER } from './laner';
import { OBJECTIVE } from './objective';
import { SEXTON } from './sexton';
import { SIEGER } from './sieger';

// The four a lane seat draws among.
export const LANE_STYLES: readonly BotDef[] = [LANER, BRAWLER, SIEGER, OBJECTIVE];

export const HOUSE_STYLES: readonly BotDef[] = [...LANE_STYLES, JUNGLER, GENTLE, SEXTON];

export const HOUSE_STYLE_IDS: readonly string[] = HOUSE_STYLES.map((b) => b.id);

// One lane style, uniform over the four.
export function drawHouseStyle(rng: Rng): string {
  return LANE_STYLES[rng.int(LANE_STYLES.length)]!.id;
}

// The style a lane seat plays: the one that goes with its champion when
// there is one, else the draw, always made so the stream stays put.
export function laneStyleFor(championId: string, rng: Rng): string {
  const drawn = drawHouseStyle(rng);
  return HOUSE_STYLES.find((s) => s.champion === championId)?.id ?? drawn;
}

// A house bot's seat name with its style said, "House sieger", so the
// scoreboard and the replay tell the styles apart. Named by no one still:
// the name is the style's.
export function houseName(botId: string): string {
  const def = HOUSE_STYLES.find((b) => b.id === botId) ?? LANER;
  return `House ${def.name.toLowerCase()}`;
}

export interface HouseSeat {
  championId: string;
  bot: string;
  // The lane of the fill seat it was drawn for (CONTEXT.md: Lane
  // preference; ADR 0026): what every host seats it with, `[lane]` as the
  // pick's lanes, so the team plays the shape the fill composed.
  lane: LanePreference;
}

// The seats house bots take on one team: the fill's champions around what
// the team holds, then a style per seat, in that order on the one stream:
// the Jungler on the forest's seat, a draw on every lane seat. The lane
// comes from the seat and draws nothing.
export function houseSeats(held: readonly HeldSeat[], rng: Rng, size = TEAM_SIZE): HouseSeat[] {
  return fillSeats(held, rng, size).map((seat) => ({
    championId: seat.championId,
    bot: seat.kind === 'jungle' ? JUNGLER.id : laneStyleFor(seat.championId, rng),
    lane: seatLane(seat.kind),
  }));
}

// A team's house seats with the Gentle player on every lane seat and the
// Jungler kept on the forest's: what a host seats against a newcomer (the
// offline practice match, a public match whose people are all Guests).
// Applied after houseSeats, so the champions, the lanes and the seed's
// stream stay the fill's.
export function gentleSeats(seats: readonly HouseSeat[]): HouseSeat[] {
  return seats.map((seat) => (seat.bot === JUNGLER.id ? seat : { ...seat, bot: GENTLE.id }));
}
