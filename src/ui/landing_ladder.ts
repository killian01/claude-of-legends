// The landing ranks both guests and accounts by points earned in public matches.
// Both the podium and the board use the same response as the own panel (ADR 0027).

import type { LandingAbove, LandingLadder, LandingLadderMe, LandingPage } from '../net/landing';
import { playerLink } from './community';
import { el } from './menu';
import { goalStep } from './royale_goal';
import './landing_ladder.css';

export const LADDER_HEADING = 'The ladder';
export const JOIN_CALL = 'Take your place';

export function pointsText(points: number): string {
  return points === 1 ? '1 point' : `${points.toLocaleString('en-US')} points`;
}

// A row's number. The lead over the rows says they are points, so each row
// says the number alone: "points" twenty times down a list is the word,
// not the ranking, that the eye reads.
export function rowPoints(points: number): string {
  return points.toLocaleString('en-US');
}

// What stands behind the rows. A fresh server says so plainly rather than
// counting to zero. The hero above has already said that one match puts a
// name here, with no account (ui/landing_modes.ts HERO_RANKED_LINE): the
// ladder says it no second time, and neither does it tell Guests from
// accounts, which a visitor reading names has no use for.
export function ladderLead(ladder: Pick<LandingLadder, 'total'>): string {
  if (ladder.total === 0) return 'Nobody is on it yet. The first name here could be yours.';
  const who = ladder.total === 1 ? '1 player' : `${ladder.total} players`;
  return `${who}, ranked by the points their matches earned.`;
}

export const CLIMB_CALL = 'Play to climb';
export function joinCall(me: LandingLadderMe | null): string {
  return me === null || me.rank === null ? JOIN_CALL : CLIMB_CALL;
}

// Keep the podium in rank order in the DOM. CSS raises the winner in the middle.
function podium(page: LandingPage): HTMLElement {
  const panel = el('ol', 'ladder-podium');
  panel.setAttribute('aria-label', 'Top three');
  const { rows, me } = page.ladder;
  for (const row of rows.slice(0, 3)) {
    const item = el('li', row.rank === me?.rank ? 'me' : '');
    item.dataset.rank = String(row.rank);
    const medal = el('span', 'ladder-medal', String(row.rank));
    medal.setAttribute('aria-hidden', 'true');
    item.append(
      medal,
      playerLink(row.name, row.rank, 'pg-ladder-name'),
      el('span', 'ladder-score', pointsText(row.points)),
    );
    panel.append(item);
  }
  return panel;
}

export function rankGoal(me: LandingLadderMe | null, above: LandingAbove | null = null): string {
  if (me?.rank == null) return 'Earn points in public matches.';
  const rank = me.rank;
  if (rank === 1) return 'You lead the ladder';
  return above && above.rank === rank - 1
    ? `${pointsText(above.gap)} to #${above.rank}`
    : pointsText(me.points);
}

function standings(page: LandingPage) {
  const board = el('div', 'ladder-board');
  const { rows, me, total } = page.ladder;
  const tools = el('div', 'ladder-tools');
  const count = el('span', 'ladder-count');
  count.setAttribute('role', 'status');
  const search = el('input', 'ladder-search');
  search.type = 'search';
  search.placeholder = 'Name or #rank';
  search.setAttribute('aria-label', 'Find a player by name or rank');
  search.autocomplete = 'off';
  tools.append(count, search);
  const headers = el('div', 'ladder-columns');
  for (const title of ['Rank', 'Player', 'Level', 'Points']) headers.append(el('span', '', title));
  const list = el('ol', 'ladder-list');
  list.tabIndex = 0;
  list.setAttribute('aria-label', 'Player rankings by points');
  const entries = rows.map((row) => {
    const item = el('li', row.rank === me?.rank ? 'me' : '');
    item.value = row.rank;
    const name = playerLink(row.name, row.rank, 'pg-ladder-name');
    const level = goalStep(row.points).level;
    item.append(
      el('span', 'pg-ladder-rank', `#${row.rank}`),
      name,
      el('span', 'ladder-level', String(level)),
      el('span', 'pg-ladder-points', rowPoints(row.points)),
    );
    list.append(item);
    return { item, name };
  });
  const empty = el('p', 'ladder-empty', 'No matching players');
  const filter = () => {
    const query = search.value.trim().toLowerCase();
    let matches = 0;
    for (const { item, name } of entries) {
      item.hidden = query.startsWith('#')
        ? query !== `#${item.value}`
        : !name.textContent?.toLowerCase().includes(query);
      if (!item.hidden) matches++;
    }
    empty.hidden = matches > 0;
    list.hidden = matches === 0;
    count.textContent = query
      ? `${matches} ${matches === 1 ? 'result' : 'results'}`
      : rows.length < total
        ? `Top ${rows.length} of ${rowPoints(total)}`
        : `${rowPoints(total)} ${total === 1 ? 'player' : 'players'}`;
    list.scrollTop = 0;
  };
  search.addEventListener('input', filter);
  filter();
  board.append(tools, headers, list, empty);
  const own = entries.find(({ item }) => item.value === me?.rank);
  function locate(): void {
    if (!own) return;
    search.value = '';
    filter();
    list.focus({ preventScroll: true });
    own.item.scrollIntoView({ block: 'center', behavior: 'instant' });
  }
  return { board, locate: own ? locate : null };
}

export function renderLandingLadder(
  host: HTMLElement,
  page: LandingPage,
  onJoin: () => void,
): void {
  const { rows, me } = page.ladder;
  const feature = el('div', 'ladder-feature');
  const head = el('div', 'pg-ladder-head');
  head.append(el('h2', '', LADDER_HEADING));
  feature.append(head);
  if (rows.length) feature.append(podium(page));
  else feature.append(el('p', 'ladder-empty', ladderLead(page.ladder)));
  const join = el('div', 'pg-ladder-join');
  const btn = el('button', 'menu-btn primary', joinCall(me));
  btn.type = 'button';
  btn.addEventListener('click', onJoin);
  const table = rows.length ? standings(page) : null;
  if (table) {
    const goal = el('div', 'ladder-goal');
    if (me?.rank != null) {
      const label = `Your rank · #${me.rank}`;
      if (table.locate) {
        const locate = el('button', 'ladder-locate', label);
        locate.type = 'button';
        locate.title = 'Show my position';
        locate.addEventListener('click', table.locate);
        goal.append(locate);
      } else goal.append(el('b', '', label));
    }
    goal.append(el('span', '', rankGoal(me, page.own?.above)));
    join.append(goal);
  }
  join.append(btn);
  feature.append(join);
  host.replaceChildren(feature);
  if (table) host.append(table.board);
}

export function markOwnRow(host: HTMLElement, name: string): void {
  for (const own of host.querySelectorAll<HTMLElement>('li.me .pg-ladder-name'))
    own.textContent = name;
  const search = host
    .querySelector('.ladder-list li.me')
    ?.closest('.ladder-board')
    ?.querySelector<HTMLInputElement>('.ladder-search');
  if (search?.value) search.dispatchEvent(new Event('input'));
}

// Fills the host from the landing's one answer (src/net/landing.ts), which
// the landing asks once and hands to the own panel too, or removes it: a
// section that could not be read is not shown half-drawn.
export function mountLandingLadder(
  host: HTMLElement,
  page: Promise<LandingPage | null>,
  onJoin: () => void,
): void {
  host.hidden = true;
  void page.then((answer) => {
    if (!answer || !host.isConnected) {
      host.remove();
      return;
    }
    // Always open at the top, even when the reader has a lower rank.
    renderLandingLadder(host, answer, onJoin);
    host.hidden = false;
  });
}
