// The landing's live button (ADR 0025). Its Solo Respawn count describes
// the match open to a newcomer at the last poll. A player may switch crews
// at select, and the match may change while they pick. Thornfray keeps its
// own line on its tile (ADR 0035).

import { BOUT_SEATS } from '../sim/content/bouts/match';
import { JOIN_UNTIL_END_S, ROYALE_SEATS } from '../sim/royale/types';

export const PRESENCE_ROUTE = '/api/public/presence';
export const PRESENCE_POLL_MS = 20_000;

// The mirror of the server's shape (server/drop_in.ts and server/
// royale_service.ts): the client never imports from server/.
export interface RoyalePresence {
  // People across all active battle royales.
  playing: number;
  // People in the chosen Solo Respawn alone. Absent on older servers.
  soloPlaying?: number;
  // Whether Play now drops into a running match.
  joinable: boolean;
  // Seconds left in the match Play now drops into; null for none.
  endsInS: number | null;
}

// People in a Thornfray under way and in the gathering open to join; the
// house bots are never counted.
export interface ThornfrayPresence {
  playing: number;
  gathering: number;
}

export interface PresenceState {
  playing: number;
  queued: number;
  joinable: boolean;
  royale?: RoyalePresence;
  thornfray?: ThornfrayPresence;
}

function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// The destination and both lengths of the line come from one choice.
// Show an active 5v5 or queue ahead of an empty or unconfirmed Solo.
function liveButton(p: PresenceState): {
  mode: 'respawn' | 'classic';
  compact: string;
  line: string;
} | null {
  const r = p.royale;
  const soloTime = r?.joinable ? (r.endsInS ?? 0) : 0;
  const solo = soloTime > JOIN_UNTIL_END_S;
  if (solo && r?.soloPlaying) {
    const n = r.soloPlaying;
    return {
      mode: 'respawn',
      compact: `Solo Respawn · ${n} ${n === 1 ? 'human' : 'humans'} + bots`,
      line: `${n === 1 ? '1 person is' : `${n} people are`} playing Solo Respawn with bots.`,
    };
  }
  if (p.joinable && p.playing > 0) {
    return {
      mode: 'classic',
      compact: '5v5 · Join now',
      line: `${p.playing === 1 ? 'Someone is' : `${p.playing} people are`} in a 5v5 match right now. Jump in.`,
    };
  }
  if (p.queued > 0) {
    return {
      mode: 'classic',
      compact: '5v5 · Join queue',
      line: `${p.queued === 1 ? 'Someone is' : `${p.queued} people are`} waiting for a 5v5 match right now.`,
    };
  }
  if (solo) {
    const left = clock(soloTime);
    const bots = r?.soloPlaying === 0;
    return {
      mode: 'respawn',
      compact: bots ? `Solo Respawn · Bots only · ${left}` : `Solo Respawn · ${left} left`,
      line: `Solo Respawn is running${bots ? ' with bots only' : ''}, ${left} left.`,
    };
  }
  return null;
}

export function compactPresence(p: PresenceState): string | null {
  return liveButton(p)?.compact ?? null;
}

export function presenceLine(p: PresenceState): string | null {
  return liveButton(p)?.line ?? null;
}

// The Thornfray's line on its own way in: the gathering first, since the
// way in joins it, then the people in one under way; nothing when nobody
// is in either. Short enough for one line in a phone's column, upright or
// sideways.
export function thornfrayLine(p: PresenceState): string | null {
  const t = p.thornfray;
  if (!t) return null;
  if (t.gathering > 0) return `Gathering now: ${t.gathering} of ${BOUT_SEATS}. Join in.`;
  if (t.playing > 0) {
    return t.playing === 1
      ? 'Someone is playing one now.'
      : `${t.playing} people are playing one now.`;
  }
  return null;
}

const count = (n: unknown): number | null =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;

function asThornfray(raw: unknown): ThornfrayPresence | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  const playing = count(r.playing);
  const gathering = count(r.gathering);
  if (playing === null || gathering === null) return undefined;
  return { playing, gathering };
}

function asRoyale(raw: unknown): RoyalePresence | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  const playing = count(r.playing);
  if (playing === null) return undefined;
  const n = r.soloPlaying;
  const known =
    typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= playing && n < ROYALE_SEATS;
  const endsInS =
    typeof r.endsInS === 'number' && Number.isFinite(r.endsInS) && r.endsInS >= 0
      ? r.endsInS
      : null;
  return { playing, ...(known ? { soloPlaying: n } : {}), joinable: r.joinable === true, endsInS };
}

function asPresence(raw: unknown): PresenceState | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.playing !== 'number' || typeof r.queued !== 'number') return null;
  const royale = asRoyale(r.royale);
  const thornfray = asThornfray(r.thornfray);
  return {
    playing: r.playing,
    queued: r.queued,
    joinable: r.joinable === true,
    ...(royale ? { royale } : {}),
    ...(thornfray ? { thornfray } : {}),
  };
}

// The presence as it stands `elapsedMs` after it was read: the match's
// clock run down by that much.
export function presenceAfter(p: PresenceState, elapsedMs: number): PresenceState {
  const r = p.royale;
  if (!r || r.endsInS === null) return p;
  return { ...p, royale: { ...r, endsInS: Math.max(0, r.endsInS - elapsedMs / 1000) } };
}

export async function fetchPresence(
  get: typeof fetch = (input, init) => fetch(input, init),
): Promise<PresenceState | null> {
  try {
    const res = await get(PRESENCE_ROUTE, { credentials: 'same-origin' });
    return res.ok ? asPresence(await res.json()) : null;
  } catch {
    return null;
  }
}

// One line into its element's span, hidden when there is nothing to say.
function say(into: HTMLElement, line: string | null): void {
  into.hidden = line === null;
  const words = into.querySelector('span');
  if (words && line !== null && words.textContent !== line) words.textContent = line;
}

// Fills `into` with the line and keeps it current, the match's clock
// counting down between reads, and `thornfrayInto`, when given, with the
// Thornfray's line from the same read; stops by itself once the element
// has left the page.
export function mountPresence(
  into: HTMLElement,
  thornfrayInto: HTMLElement | null = null,
  format = presenceLine,
): void {
  into.hidden = true;
  if (thornfrayInto) thornfrayInto.hidden = true;
  let read: { p: PresenceState; at: number } | null = null;
  const show = (): void => {
    const state = read ? presenceAfter(read.p, Date.now() - read.at) : null;
    const line = state ? format(state) : null;
    say(into, line);
    if (into.tagName === 'BUTTON') into.dataset.mode = (state && liveButton(state)?.mode) ?? '';
    if (thornfrayInto) say(thornfrayInto, read ? thornfrayLine(read.p) : null);
  };
  const refresh = (): void => {
    void fetchPresence().then((p) => {
      if (!into.isConnected) return;
      read = p ? { p, at: Date.now() } : null;
      show();
    });
  };
  refresh();
  let polled = Date.now();
  const timer = window.setInterval(() => {
    if (!into.isConnected) {
      window.clearInterval(timer);
      return;
    }
    if (document.hidden) return;
    show();
    if (Date.now() - polled >= PRESENCE_POLL_MS) {
      polled = Date.now();
      refresh();
    }
  }, 1000);
}
