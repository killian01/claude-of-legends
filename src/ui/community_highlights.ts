import { versioned } from '../game/asset_version';
import type { Mode } from '../net/progress';
import {
  type Activity,
  type Community,
  type Duel,
  EVENTS,
  type Gathering,
  type PlayerCard,
} from '../net/social';
import { CHAMPIONS } from '../sim/content/champions';
import { el } from './menu';

const names: Record<Mode, string> = {
  classic: '5v5',
  respawn: 'Respawn',
  one_life: 'One Life',
  thornfray: 'Thornfray',
};
const champion = (key: string) => CHAMPIONS[key]?.name.split(',')[0] ?? key;
export function time(at: number) {
  return new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}
export function elapsed(at: number, now = Date.now()) {
  const min = Math.floor((now - at) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  return min < 1440 ? `${Math.floor(min / 60)}h ago` : `${Math.floor(min / 1440)}d ago`;
}
function portrait(id: string) {
  const img = el('img', 'co-portrait');
  img.alt = '';
  img.onerror = () => {
    img.hidden = true;
  };
  if (Object.hasOwn(CHAMPIONS, id)) img.src = versioned(`/portraits/${id}.webp`);
  else img.hidden = true;
  return img;
}
export function activityText(r: Activity) {
  if (r.highlight === 'Personal best')
    return `New best · ${r.takedowns} with ${champion(r.champion)}`;
  if (r.highlight === 'First victory') return `First victory · ${champion(r.champion)}`;
  if (r.highlight) return `Earned ${r.highlight}`;
  return r.won
    ? `Won in ${names[r.mode]} · ${champion(r.champion)}`
    : `+${r.points} pts in ${names[r.mode]}`;
}
export function activityRow(r: Activity, show: (ref: string) => void) {
  const item = el('button', 'co-activity');
  item.type = 'button';
  item.onclick = () => show(r.ref);
  const words = el('span', 'co-activity-words');
  words.append(el('b', '', r.name), el('span', '', activityText(r)));
  const age = el('time', '', elapsed(r.at));
  age.dateTime = new Date(r.at).toISOString();
  age.title = new Date(r.at).toLocaleString();
  item.append(portrait(r.champion), words, age);
  return item;
}

export function eventClock(at: number, now = Date.now()) {
  const started = now >= at;
  const seconds = Math.ceil((at + (started ? 3600000 : 0) - now) / 1000);
  if (seconds <= 0) return 'Ended';
  const minutes = Math.floor(seconds / 60);
  const span =
    minutes >= 60
      ? `${Math.floor(minutes / 60)}h ${minutes % 60}m`
      : `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
  return started ? `${span} left` : `In ${span}`;
}

export function eventStatus(event: Gathering, now = Date.now()) {
  if (now >= event.at + 3600000) return 'Ended';
  const today = new Date(now).toDateString() === new Date(event.at).toDateString();
  if (now >= event.at && now < event.at + 3600000) return `Live · ${eventClock(event.at, now)}`;
  return `${today ? 'Today' : 'Tomorrow'} · ${time(event.at)}`;
}

// Use the existing social heartbeat. Polling should never reset the item the visitor is reading.
export function activityStrip(host: HTMLElement, show: (ref: string) => void, events: () => void) {
  const feed = el('div', 'co-feed');
  const slot = el('div', 'co-slot');
  const jump = el('button', 'co-upcoming');
  const title = el('strong', '');
  const clock = el('span', '');
  jump.type = 'button';
  jump.onclick = events;
  jump.append(el('span', 'co-spark', '✦'), title, clock);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const controls = el('div', 'co-controls');
  const next = el('button', '', '›');
  const pause = el('button', '');
  next.type = pause.type = 'button';
  next.setAttribute('aria-label', 'Next result');
  let paused = motion.matches;
  let items: Activity[] = [];
  let index = 0,
    advanceAt = 0;
  let event: Gathering | undefined;
  const reflect = () => {
    pause.textContent = paused ? '▶' : 'Ⅱ';
    pause.setAttribute('aria-label', paused ? 'Resume activity' : 'Pause activity');
  };
  const display = () => {
    const r = items[index];
    slot.replaceChildren(...(r ? [activityRow(r, show)] : []));
    advanceAt = Date.now() + 7000;
  };
  const advance = () => {
    if (items.length > 1) {
      index = (index + 1) % items.length;
      display();
    }
  };
  next.onclick = advance;
  pause.onclick = () => {
    paused = !paused;
    reflect();
    advanceAt = Date.now() + 7000;
  };
  reflect();
  controls.append(pause, next);
  feed.append(slot, controls);
  const tick = () => {
    const now = Date.now();
    if (event) {
      const label = eventStatus(event, now);
      if (clock.textContent !== label) clock.textContent = label;
      jump.classList.toggle('is-live', now >= event.at && now < event.at + 3600000);
    }
    const age = slot.querySelector('time');
    const current = items[index];
    if (age && current && age.textContent !== elapsed(current.at, now))
      age.textContent = elapsed(current.at, now);
    if (
      now < advanceAt ||
      paused ||
      !host.isConnected ||
      document.hidden ||
      host.matches(':hover, :focus-within')
    )
      return;
    const rect = host.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) advance();
  };
  return {
    tick,
    update(v: Community) {
      if (!host.contains(feed)) host.replaceChildren(feed, jump);
      const previous = items[index];
      items = v.feed;
      const same = items.findIndex((i) => i.ref === previous?.ref && i.at === previous.at);
      index = Math.max(0, same);
      feed.hidden = !items.length;
      controls.hidden = items.length < 2;
      if (same < 0 || previous?.name !== items[index]?.name) display();
      event = v.events[0];
      jump.hidden = !event;
      if (event && title.textContent !== event.title) title.textContent = event.title;
      tick();
    },
  };
}

export function duelPanel(duel: Duel, open?: () => void, challenge?: HTMLElement) {
  const panel = el('div', 'co-duel');
  const opponent = open
    ? el('button', 'co-rival-name', duel.person.name)
    : el('b', 'co-rival-name', `You vs ${duel.person.name}`);
  if (open) {
    opponent.setAttribute('type', 'button');
    opponent.onclick = open;
  }
  const top = el('div', 'co-versus');
  top.append(opponent, el('strong', '', `${duel.wins} W  ·  ${duel.losses} L`));
  panel.append(top);
  const bottom = el('div', 'co-versus');
  const form = el('span', 'co-formline');
  for (const outcome of duel.form) {
    const tag = el('span', outcome === 'W' ? 'win' : 'loss', outcome);
    tag.title = outcome === 'W' ? 'Victory' : 'Defeat';
    form.append(tag);
  }
  form.setAttribute('aria-label', 'Recent 5v5 results, oldest first');
  bottom.append(form);
  if (challenge) bottom.append(challenge);
  if (duel.form || challenge) panel.append(bottom);
  return panel;
}
export function profileStats(c: PlayerCard) {
  const box = el('div', 'co-stats');
  if (c.games) {
    const totals = el('div', 'co-totals');
    for (const [label, value] of [
      ['Games', c.games],
      ['Wins', c.wins],
      ['Win rate', `${Math.round((100 * c.wins) / c.games)}%`],
    ] as const) {
      const stat = el('div', '');
      stat.append(el('b', '', String(value)), el('small', '', label));
      totals.append(stat);
    }
    box.append(totals);
  }
  if (c.champions.length) {
    box.append(el('h3', '', 'Most played'));
    const roster = el('div', 'co-most');
    for (const p of c.champions) {
      const tile = el('div', '');
      tile.append(
        portrait(p.id),
        el('b', '', champion(p.id)),
        el('small', '', p.games === 1 ? '1 game' : `${p.games} games`),
      );
      tile.title = `${p.wins} wins`;
      roster.append(tile);
    }
    box.append(roster);
  }
  if (c.badges.length || c.honors.length || c.milestones.length) {
    const awards = el('div', 'co-badges');
    for (const badge of c.badges) awards.append(el('span', 'co-earned', `✦ ${badge}`));
    for (const h of c.honors) awards.append(el('span', '', `${h.label} × ${h.count}`));
    for (const m of c.milestones) awards.append(el('span', '', m));
    box.append(el('h3', '', 'Distinctions'), awards);
  }
  if (c.recent.length) box.append(el('h3', '', 'Last matches'));
  for (const r of c.recent) {
    const match = el('div', 'co-result');
    const who = el('div', '');
    who.append(
      el('b', '', champion(r.champion)),
      el('small', '', `${names[r.mode]} · ${elapsed(r.at)}`),
    );
    const change = el('div', '');
    change.append(el('b', 'co-score', `+${r.points} pts`));
    if (r.takedowns != null)
      change.append(el('small', '', r.takedowns + (r.mode === 'classic' ? ' K+A' : ' score')));
    match.append(
      el('span', r.won ? 'win' : 'loss', r.won ? 'W' : 'L'),
      portrait(r.champion),
      who,
      change,
    );
    box.append(match);
  }
  return box;
}

export function eventCollection(v: Community) {
  const box = el('div', 'co-collection');
  const count = v.events.filter((e) => e.earned).length;
  const progress = el('div', 'co-pips');
  for (const event of EVENTS) {
    const earned = v.events.find((e) => e.badge === event.badge)?.earned;
    const pip = el('span', earned ? 'earned' : '', '✦');
    pip.title = event.badge;
    progress.append(pip);
  }
  box.append(
    progress,
    el('b', '', 'Starlight'),
    el(
      'small',
      '',
      count === EVENTS.length
        ? 'Profile banner unlocked'
        : `${count}/${EVENTS.length} badges · Profile banner`,
    ),
  );
  return box;
}
