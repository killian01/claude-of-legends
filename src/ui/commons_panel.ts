// The Commons on the page (CONTEXT.md): the chat of the landing and the
// home, always open. One list, the newest at the bottom, what people write
// bright and what they do quieter, a Join on what can be joined, the event
// of the day over it and the field under it. What the rows say is
// ui/commons_rows.ts's; who may write is the server's.

import { versioned } from '../game/asset_version';
import {
  COMMONS_ROUTE,
  type CommonsRequest,
  type CommonsView,
  type Face,
  MESSAGE_MAX,
  type Place,
} from '../net/commons';
import type { Community, Gathering } from '../net/social';
import { openFrayGames } from '../sim/content/bouts/games';
import { CHAMPIONS } from '../sim/content/champions';
import { facePlace } from './champion_face';
import {
  afterRead,
  type CommonsState,
  EMPTY,
  type Join,
  mutedWords,
  placeName,
  type ShownRow,
  shownRows,
} from './commons_rows';
import { elapsed, eventClock, eventStatus } from './community_highlights';
import { FRAY_ART } from './fray_tiles';
import orchard from './landing_preview/orchard.webp';
import wanderseed from './landing_preview/wanderseed.webp';
import { el } from './menu';
import './commons.css';

// How often it reads while it can be seen, and while it cannot.
export const READ_MS = 4000;
export const AWAY_MS = 15_000;
// A list this close to its end follows what is said.
const AT_END_PX = 40;

export interface CommonsOptions {
  // Opens somebody's profile, and the events of the day.
  show(ref: string): void;
  events(): void;
  // Opens a place, as the menu's own button does.
  enter(place: Place): void;
  // Asks somebody for a 5v5, or blocks them; answers what came of it.
  duel(ref: string, name: string): Promise<string>;
  block(ref: string, name: string): Promise<string>;
}

// The server's own words for what it would not take.
class Refusal extends Error {
  constructor(
    message: string,
    readonly until?: number,
  ) {
    super(message);
  }
}

function button(label: string, cls: string, run: () => void): HTMLButtonElement {
  const b = el('button', cls, label);
  b.type = 'button';
  b.onclick = run;
  return b;
}

function facePicture(face: Face): HTMLElement {
  const round = el('span', 'cm-face', face.champion ? '' : (face.avatar ?? '♜'));
  if (!face.champion || !Object.hasOwn(CHAMPIONS, face.champion)) return round;
  const img = el('img', '');
  img.alt = '';
  img.decoding = 'async';
  img.loading = 'lazy';
  img.onerror = () => img.remove();
  const { width, left, top } = facePlace(face.champion);
  img.style.cssText = `width:${width}%;left:${left}%;top:${top}%`;
  img.src = versioned(`/portraits/${face.champion}.webp`);
  round.append(img);
  return round;
}

export function commonsPanel(host: HTMLElement, opts: CommonsOptions) {
  host.classList.add('cm');
  let state: CommonsState = EMPTY;
  let event: Gathering | undefined;
  let lastRead = -Infinity;
  let reading = false;
  let stopped = false;
  let failed = false;
  // A write answers with the whole list: a read it overtook is dropped.
  let writes = 0;
  let writing = false;
  let openRow: string | null = null;
  const stop = new AbortController();

  const title = el('h2', '', 'Chat');
  const eventName = el('strong', '');
  const eventLeft = el('span', '');
  const eventButton = button('', 'cm-event', opts.events);
  eventButton.append(el('i', '', '✦'), eventName, eventLeft);
  eventButton.hidden = true;
  const head = el('header', 'cm-head');
  head.append(title, eventButton);

  const list = el('div', 'cm-list');
  list.setAttribute('role', 'log');
  list.setAttribute('aria-label', 'Chat');
  list.tabIndex = 0;
  const empty = el('p', 'cm-empty', 'Loading');
  list.append(empty);
  const fresh = button('New messages', 'cm-new', () => toEnd());
  fresh.hidden = true;
  const said = el('p', 'cm-said');
  said.setAttribute('role', 'status');
  const box = el('div', 'cm-box');
  box.append(list, fresh, said);

  const form = el('form', 'cm-form');
  const field = el('input', 'cm-field');
  field.type = 'text';
  field.maxLength = MESSAGE_MAX;
  field.autocomplete = 'off';
  field.enterKeyHint = 'send';
  field.setAttribute('aria-label', 'Message');
  const send = el('button', 'cm-send', 'Send');
  send.type = 'submit';
  const together = button('Play together', 'cm-together', () => pick(!!games.hidden));
  together.setAttribute('aria-expanded', 'false');
  form.append(field, send, together);

  // Which game to call for: a picture and a name each, over the list.
  const games = el('div', 'cm-games');
  games.hidden = true;
  const inside = el('div', 'cm-in');
  box.append(games);
  inside.append(head, box, form);
  host.replaceChildren(inside);

  function pick(on: boolean): void {
    if (on && !games.firstChild) {
      const arts: [Place, string][] = [
        ['classic', orchard],
        ['respawn', wanderseed],
        ...openFrayGames().map((g): [Place, string] => [g.id, FRAY_ART[g.id]]),
      ];
      for (const [place, art] of arts) {
        const tile = button('', 'cm-game', () => {
          pick(false);
          void write({ do: 'call', place });
        });
        const img = el('img', '');
        img.src = art;
        img.alt = '';
        tile.append(img, el('b', '', placeName(place)));
        games.append(tile);
      }
    }
    games.hidden = !on;
    together.setAttribute('aria-expanded', String(on));
    if (on) games.querySelector('button')?.focus({ preventScroll: true });
  }
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') pick(false);
  });
  games.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    pick(false);
    together.focus({ preventScroll: true });
  });

  window.addEventListener(
    'pointerdown',
    (e) => {
      const on = e.target as Node;
      if (!games.hidden && !games.contains(on) && !together.contains(on)) pick(false);
    },
    { signal: stop.signal },
  );

  let sayTimer = 0;
  function tell(text: string): void {
    said.textContent = text;
    window.clearTimeout(sayTimer);
    if (text) sayTimer = window.setTimeout(() => tell(''), 7000);
  }

  const atEnd = (): boolean => list.scrollHeight - list.scrollTop - list.clientHeight < AT_END_PX;
  // Whether the list follows what is said, until the reader goes up in it.
  let following = true;
  function toEnd(): void {
    following = true;
    list.scrollTop = list.scrollHeight;
    fresh.hidden = true;
  }
  list.addEventListener('scroll', () => {
    following = atEnd();
    if (following) fresh.hidden = true;
  });
  // A keyboard or a turned phone makes the list shorter: its end stays there.
  const resized = new ResizeObserver(() => {
    if (following) toEnd();
  });
  resized.observe(list);

  // --- the rows ---

  const nodes = new Map<string, { sig: string; node: HTMLElement; age: HTMLElement }>();

  function join(row: ShownRow, to: Join): void {
    if (to.duel) {
      tell(`Asking ${row.face.name}.`);
      void opts.duel(row.face.ref, row.face.name).then(tell);
      return;
    }
    // The caller reads who comes; the page may be gone before the answer.
    if (to.call !== undefined) void post({ do: 'answer', id: to.call }).catch(() => {});
    opts.enter(to.place);
  }

  function rowNode(row: ShownRow): { node: HTMLElement; age: HTMLElement } {
    const node = el('div', `cm-row ${row.bright ? 'cm-wrote' : 'cm-did'}`);
    if (row.face.mine) node.classList.add('cm-mine');
    const words = el('p', 'cm-words');
    const name = button(row.face.name, 'cm-name', () => opts.show(row.face.ref));
    const text = el('span', 'cm-text', row.text);
    text.dir = 'auto';
    words.append(name, ' ', text);
    const acts = el('span', 'cm-acts');
    if (row.join) {
      const to = row.join;
      const go = button('Join', 'cm-join', () => join(row, to));
      go.setAttribute('aria-label', `Join ${row.face.name}, ${placeName(to.place)}`);
      acts.append(go);
    }
    const age = el('time', '', elapsed(row.at));
    age.dateTime = new Date(row.at).toISOString();
    age.title = new Date(row.at).toLocaleString();
    words.append(' ', age);
    node.append(facePicture(row.face), words, acts);
    if (row.line !== undefined) {
      const { line } = row;
      const more = button('', 'cm-more', () => {
        openRow = openRow === row.key ? null : row.key;
        draw();
      });
      more.setAttribute('aria-label', `Report or block ${row.face.name}`);
      more.setAttribute('aria-expanded', String(openRow === row.key));
      node.append(more);
      if (openRow === row.key) {
        const block = button('Block', '', () => {
          if (block.textContent === 'Block') {
            block.textContent = `Block ${row.face.name}?`;
            return;
          }
          openRow = null;
          void opts.block(row.face.ref, row.face.name).then((what) => {
            tell(what);
            void read(true);
          });
        });
        const report = button('Report', '', () => {
          openRow = null;
          void write({ do: 'report', id: line }, 'Reported. You will not see it again.');
        });
        report.className = block.className = 'cm-act';
        acts.replaceChildren(report, block);
        node.classList.add('cm-open');
      }
    }
    return { node, age };
  }

  function draw(): void {
    const now = Date.now();
    const rows = shownRows(state, now);
    const end = following || nodes.size === 0;
    // Where the reader is: the first row in sight stays where it stands.
    const top = list.scrollTop;
    let held: { key: string; from: number } | null = null;
    if (!end)
      for (const [key, { node }] of nodes)
        if (node.offsetTop + node.offsetHeight > top && !held)
          held = { key, from: node.offsetTop - top };
    let written = false;
    const known = nodes.size > 0;
    const kept = new Set<string>();
    let before: Element | null = null;
    for (const row of rows) {
      kept.add(row.key);
      const sig = JSON.stringify([row.face, row.text, row.join, row.bright, openRow === row.key]);
      let drawn = nodes.get(row.key);
      if (!drawn || drawn.sig !== sig) {
        const made = rowNode(row);
        if (!drawn && known) {
          made.node.classList.add('cm-in-now');
          if (row.bright && !row.face.mine) written = true;
        }
        drawn?.node.remove();
        drawn = { sig, ...made };
      }
      // Set again to keep the map in the list's own order.
      nodes.delete(row.key);
      nodes.set(row.key, drawn);
      const next: Element | null = before ? before.nextElementSibling : list.firstElementChild;
      if (next !== drawn.node) list.insertBefore(drawn.node, next);
      before = drawn.node;
      const age = elapsed(row.at, now);
      if (drawn.age.textContent !== age) drawn.age.textContent = age;
    }
    for (const [key, { node }] of nodes)
      if (!kept.has(key)) {
        node.remove();
        nodes.delete(key);
      }
    if (rows.length > 0) empty.remove();
    else {
      empty.textContent = failed
        ? 'The chat does not answer. It tries again by itself.'
        : state.cursor === null
          ? 'Loading'
          : state.writing
            ? 'Nobody wrote yet. Say hello.'
            : 'Nothing yet.';
      list.append(empty);
    }
    if (end) toEnd();
    else {
      const anchor = held && nodes.get(held.key);
      if (held && anchor) list.scrollTop = anchor.node.offsetTop - held.from;
      if (written) fresh.hidden = false;
    }

    title.textContent = state.writing ? 'Chat' : 'Right now';
    form.hidden = !state.writing;
    const muted = state.mutedUntil !== undefined && state.mutedUntil > now;
    for (const control of [field, send, together]) control.disabled = muted;
    const hint = muted
      ? mutedWords(state.mutedUntil!, now)
      : 'Say hello, or find someone to play with';
    if (field.placeholder !== hint) field.placeholder = hint;
  }

  // --- the server ---

  async function post(req: CommonsRequest): Promise<CommonsView> {
    const res = await fetch(COMMONS_ROUTE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      keepalive: true,
      body: JSON.stringify(req),
    });
    const body = await res.json();
    if (!res.ok) {
      const { error, until } = body as { error?: string; until?: number };
      throw new Refusal(error || 'That did not go. Try again.', until);
    }
    return body as CommonsView;
  }

  async function write(req: CommonsRequest, done = ''): Promise<boolean> {
    writes++;
    writing = true;
    tell('');
    try {
      const view = await post(req);
      if (stopped) return true;
      lastRead = Date.now();
      state = afterRead(state, view);
      draw();
      if (req.do !== 'report') toEnd();
      tell(done);
      return true;
    } catch (e) {
      if (stopped) return false;
      const { message, until } =
        e instanceof Refusal ? e : new Refusal('That did not go. Try again.');
      if (until) state = { ...state, mutedUntil: until };
      draw();
      tell(until ? mutedWords(until, Date.now()) : message);
      return false;
    } finally {
      writing = false;
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = field.value;
    if (!text.trim() || send.disabled) return;
    pick(false);
    send.disabled = true;
    void write({ do: 'say', text }).then((ok) => {
      if (stopped) return;
      send.disabled = field.disabled;
      if (ok && field.value === text) field.value = '';
      if (!field.disabled) field.focus({ preventScroll: true });
    });
  });

  async function read(now = false): Promise<void> {
    if (stopped || writing || (reading && !now)) return;
    reading = true;
    lastRead = Date.now();
    const before = writes;
    try {
      const since = state.cursor === null ? '' : `?since=${encodeURIComponent(state.cursor)}`;
      const res = await fetch(COMMONS_ROUTE + since, {
        credentials: 'same-origin',
        signal: stop.signal,
      });
      if (!res.ok) throw new Error();
      const view = res.status === 204 ? null : ((await res.json()) as CommonsView);
      if (stopped || before !== writes) return;
      failed = false;
      if (view) state = afterRead(state, view);
      draw();
    } catch {
      if (stopped || before !== writes) return;
      failed = true;
      draw();
    } finally {
      reading = false;
    }
  }

  function inSight(): boolean {
    const rect = host.getBoundingClientRect();
    return rect.height > 0 && rect.top < window.innerHeight && rect.bottom > 0;
  }

  // A phone's keyboard covers the foot of the page: the field comes over it.
  function overKeyboard(): void {
    if (document.activeElement !== field) return;
    const seen = window.visualViewport;
    const foot = seen ? seen.offsetTop + seen.height : window.innerHeight;
    const over = form.getBoundingClientRect().bottom + 8 - foot;
    if (over > 0) host.closest('.pg')?.scrollBy(0, over);
  }
  field.addEventListener('focus', () => window.setTimeout(overKeyboard, 60));
  window.visualViewport?.addEventListener('resize', overKeyboard, { signal: stop.signal });

  draw();
  return {
    // The field and its buttons, for what floats over the page to give way.
    form,
    inSight,
    // Once a second while the tab is seen. covered: something stands over it.
    tick(covered: boolean): void {
      if (event) {
        const now = Date.now();
        const words = now < event.at ? eventClock(event.at, now) : eventStatus(event, now);
        if (eventLeft.textContent !== words) eventLeft.textContent = words;
        eventButton.classList.toggle('is-live', now >= event.at && now < event.at + 3_600_000);
      }
      if (Date.now() - lastRead >= (!covered && inSight() ? READ_MS : AWAY_MS)) void read();
    },
    update(view: Community): void {
      event = view.events[0];
      eventButton.hidden = !event;
      if (event && eventName.textContent !== event.title) eventName.textContent = event.title;
      this.tick(false);
    },
    stop(): void {
      stopped = true;
      stop.abort();
      resized.disconnect();
      window.clearTimeout(sayTimer);
    },
  };
}
