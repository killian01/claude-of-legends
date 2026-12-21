import type { Gathering } from '../net/social';
import { el } from './menu';
import { soloMeetup } from './solo_meetup';

// Share the event list, heartbeat and local calendar export with Social.
// Two distinct buttons keep an old calendar tap from starting a match.
export function soloMeetupView(save: (e: Gathering) => void, play: () => void) {
  const root = el('div', 'map-meetup');
  root.hidden = true;
  const title = el('strong', '');
  const detail = el('small', '');
  const words = el('div', '');
  words.append(title, detail);
  const calendar = el('button', '', 'Calendar');
  calendar.title = 'Download Battle Royale Rush (.ics) with a 10-minute reminder';
  calendar.setAttribute('aria-label', calendar.title);
  const enter = el('button', '', 'Play Solo');
  calendar.type = enter.type = 'button';
  root.append(words, calendar, enter);

  let list: readonly Gathering[] = [];
  let minute = -1;
  let shown: ReturnType<typeof soloMeetup> = null;

  function tick(events?: readonly Gathering[]): void {
    const now = Date.now();
    const m = Math.floor(now / 60000);
    if (!events && minute === m) return;
    if (events) list = events;
    minute = m;
    const slot = soloMeetup(list, now);
    if (
      slot?.event.at === shown?.event.at &&
      slot?.label === shown?.label &&
      slot?.active === shown?.active
    )
      return;
    shown = slot;
    root.hidden = !slot;
    if (!slot) return;
    title.textContent = `Daily Rush · ${slot.label}`;
    detail.textContent = slot.active
      ? 'Ask for a duel in Solo Respawn. Bots fill open spots.'
      : 'Meet in Solo Respawn at the start. Bots fill open spots.';
    calendar.hidden = slot.active;
    enter.hidden = !slot.active;
  }
  function act(playNow: boolean) {
    const current = soloMeetup(list, Date.now());
    if (
      !shown ||
      current?.event.at !== shown.event.at ||
      playNow !== shown.active ||
      playNow !== current.active
    ) {
      tick(list);
      return;
    }
    if (playNow) play();
    else save(current.event);
  }
  calendar.onclick = () => act(false);
  enter.onclick = () => act(true);
  return { root, tick };
}
