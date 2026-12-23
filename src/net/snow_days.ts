// The days it snows on the Star Orchard (CONTEXT.md: Snowfall), UTC, both
// ends included. A host reads the calendar once, when it makes a match, and
// the match keeps what it was told (SimOptions.snow, ReplayRecord.snow): the
// sim itself never reads a clock (ADR 0037).

export const SNOW_FROM = '2026-12-23';
export const SNOW_UNTIL = '2027-01-06';

export function snowsOn(now: Date): boolean {
  const day = now.toISOString().slice(0, 10);
  return day >= SNOW_FROM && day <= SNOW_UNTIL;
}
