import type { Gathering } from '../net/social';

// Suggest meeting in Solo at the start of the existing Battle Royale Rush.
// The server supplies the schedule, including changes to the Paris clock.
export const SOLO_START_MS = 10 * 60_000;
const EVENT_MS = 60 * 60_000;

export function soloMeetup(
  events: readonly Gathering[],
  nowMs: number,
  timeZone?: string,
): { event: Gathering; active: boolean; label: string } | null {
  let event: Gathering | undefined;
  for (const e of events) {
    if (e.mode !== 'respawn' || !Number.isFinite(e.at) || nowMs >= e.at + EVENT_MS) continue;
    if (!event || e.at < event.at) event = e;
  }
  if (!event) return null;
  if (nowMs >= event.at) {
    const left = Math.ceil((event.at + EVENT_MS - nowMs) / 60_000);
    const label = nowMs < event.at + SOLO_START_MS ? 'Join now' : `${left} min left`;
    return { event, active: true, label };
  }

  // Both the day and the clock are local to the person reading the offer.
  const day = new Intl.DateTimeFormat('en-GB', { timeZone });
  const when = day.format(nowMs) === day.format(event.at) ? 'Today' : 'Tomorrow';
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return { event, active: false, label: `${when} ${clock.format(event.at)}` };
}
