import type { Mode } from '../src/net/progress';
import { EVENTS, type Gathering } from '../src/net/social';

const HOUR = 3600000;
const paris = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Paris',
  hour: '2-digit',
  hourCycle: 'h23',
});

// Scan UTC hours so the next slot stays at the same Paris hour across clock changes.
let cache: { hour: number; slots: Gathering[] } | undefined;
export function gatherings(now: number): Gathering[] {
  const hour = Math.floor(now / HOUR) * HOUR;
  if (cache?.hour !== hour) {
    const slots: Gathering[] = [];
    for (let at = hour; at <= hour + 25 * HOUR && slots.length < EVENTS.length; at += HOUR) {
      const h = Number(paris.format(at));
      const event = EVENTS.find((e) => e.hour === h);
      if (event)
        slots.push({ title: event.title, mode: event.mode, badge: event.badge, at, earned: false });
    }
    cache = { hour, slots };
  }
  return cache.slots;
}
export function eventBadge(now: number, mode: Mode): string | undefined {
  return gatherings(now).find((e) => e.at <= now && e.mode === mode)?.badge;
}
