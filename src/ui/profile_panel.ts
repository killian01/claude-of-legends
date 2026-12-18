// The career panel on the home screen: account name, headline numbers,
// per-champion lines, and recent matches, fetched from /api/me on the
// session cookie. Pure DOM, rebuilt on every open so it is always fresh;
// offline practice is client-only and deliberately absent here.

import { masteryProgress } from '../net/mastery';
import { FRAMES } from '../net/missions';
import type { Progress } from '../net/progress';
import { tierOf } from '../net/tiers';
import { CHAMPIONS } from '../sim/content/champions';
import { BALANCE_CSS, balanceTag } from './balances';
import { setPortrait } from './champion_art';
import { kdaPerMatch } from './kda_text';

const CSS = `${BALANCE_CSS}
.prof-feature {display:flex;align-items:center;gap:12px;padding:12px;margin:10px 0;background:linear-gradient(115deg,#182339,#0b1420);border:1px solid var(--frame,#8e7854);color:#e4edfc}
.prof-feature img {height:60px;width:60px;object-fit:cover;border-radius:50%;border:2px solid var(--frame,#d3bb80)}
.prof-feature b {display:block;font:bold 16px Cinzel,Georgia,serif;color:var(--frame,#fce0aa)}
.prof-feature small {display:block;font:12px/1.5 Arial,sans-serif}
.prof-panel { margin: 8px 0; font-size: 12px; color: #c9d8ae; text-align: left; }
.prof-name { font-size: 15px; font-weight: 800; color: #e8dfae; }
.prof-sub { color: #93a87c; margin: 2px 0 8px; }
.prof-embers { color: #e8cc74; font-weight: 700; margin: 2px 0 4px; }
.prof-laurels { color: #8fd0a8; font-weight: 700; margin: 0 0 8px; }
.prof-line { display: flex; justify-content: space-between; padding: 3px 0; gap: 10px; }
.prof-line span:last-child { color: #93a87c; white-space: nowrap; }
.prof-section { font-size: 11px; color: #93a87c; margin: 10px 0 3px; }
.prof-win { color: #8fd06a; font-weight: 700; }
.prof-loss { color: #d06a6a; font-weight: 700; }
.prof-watch {
  margin-left: 8px; padding: 1px 8px; border-radius: 4px; border: 1px solid #466030;
  background: #1d2a14; color: #c9d8ae; font-size: 10px; font-weight: 700; cursor: pointer;
}
.prof-watch:hover { border-color: #7ca050; }
.prof-mastery {
  color: #c9a84a; font-size: 10px; font-weight: 800; letter-spacing: 0.5px;
  border: 1px solid #6b5a2e; border-radius: 4px; padding: 0 5px; text-transform: uppercase;
}
`;

let cssInstalled = false;
function ensureCss(): void {
  if (cssInstalled) return;
  cssInstalled = true;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
}

export interface ApiProfile {
  progress?: Progress;
  name: string;
  // The account's own embers (ADR 0017); absent on another player's card,
  // where a balance is nobody else's business.
  embers?: number;
  embersPerWeek?: number;
  // The play currency and the collection it buys (ADR 0018); like the
  // embers, absent on another player's card.
  laurels?: number;
  collection?: string[];
  createdAt: number;
  rating: number;
  ratedGames: number;
  profile: {
    games: number;
    wins: number;
    kills: number;
    deaths: number;
    assists: number;
    perChampion: {
      championId: string;
      games: number;
      wins: number;
      kills: number;
      deaths: number;
      assists: number;
      cs: number;
      mastery: number;
      masteryTitle: string;
    }[];
    recent: {
      at: number;
      durationS: number;
      win: boolean;
      championId: string;
      kills: number;
      deaths: number;
      assists: number;
      cs: number;
      ratingDelta?: number;
      replayId?: number;
    }[];
  };
}

function champName(id: string): string {
  return (CHAMPIONS[id]?.name ?? id).split(',')[0] ?? id;
}

function el(tag: string, cls: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const NO_CAREER = 'Play an online match to start your career.';

// Shared by the own-career panel and the ladder's public profiles.
export function renderProfile(box: HTMLElement, data: ApiProfile): void {
  box.textContent = '';
  box.append(el('div', 'prof-name', data.name));
  const progress = data.progress;
  const favorite =
    progress && Object.entries(progress.champions).sort((a, b) => b[1].games - a[1].games)[0];
  if (favorite) {
    const [id, stats] = favorite;
    const frame = progress.missions?.equipped;
    const card = el('div', 'prof-feature');
    if (frame) card.dataset.frame = frame;
    const face = document.createElement('img');
    setPortrait(face, id, 0x6b5a2e);
    face.alt = '';
    const details = el('div', '');
    details.append(
      el('b', '', `${champName(id)} · ${masteryProgress(stats.games).title}`),
      el(
        'small',
        '',
        [
          frame ? FRAMES[frame] : '',
          `${stats.games} games`,
          `${Math.round((stats.wins / stats.games) * 100)}% wins`,
        ]
          .filter(Boolean)
          .join(' · '),
      ),
    );
    const best = Object.entries(stats.best)
      .map(([m, n]) => `${m.replace('one_life', 'one life')} ${n}`)
      .join(' · ');
    if (best) details.append(el('small', '', `Best takedowns · ${best}`));
    card.append(face, details);
    box.append(card);
  }
  const rated =
    data.ratedGames > 0
      ? `${tierOf(data.rating).name}, rating ${data.rating} over ${data.ratedGames} rated match${data.ratedGames > 1 ? 'es' : ''}.`
      : 'Unrated: a match is rated with a human on each side.';
  box.append(el('div', 'prof-sub', rated));
  // The balance lives here, on the account, because the Forge and the
  // Academy both spend it and it belongs to neither (ADR 0017).
  if (typeof data.embers === 'number') {
    const weekly = data.embersPerWeek ?? 0;
    const line = el('div', 'prof-embers');
    line.appendChild(balanceTag('embers', data.embers, 13));
    if (weekly > 0) {
      line.append(document.createTextNode(', '));
      line.appendChild(balanceTag('embers', weekly, 13));
      line.append(document.createTextNode(' more every week; unspent ones roll over.'));
    } else {
      line.append(document.createTextNode('.'));
    }
    box.append(line);
  }
  // The laurels sit beside the embers and never blend with them: one is
  // earned by playing and buys champions, the other is granted and pays a
  // provider (ADR 0018).
  if (typeof data.laurels === 'number') {
    const held = data.collection?.length ?? 0;
    const line = el('div', 'prof-laurels');
    line.appendChild(balanceTag('laurels', data.laurels, 13));
    line.append(
      document.createTextNode(
        held > 0 ? `, ${held} champion${held > 1 ? 's' : ''} in your collection.` : '.',
      ),
    );
    box.append(line);
  }
  const p = data.profile;
  if (p.games === 0) {
    box.append(el('div', 'prof-sub', 'No online matches recorded yet.'));
    return;
  }
  const winPct = Math.round((100 * p.wins) / p.games);
  box.append(
    el(
      'div',
      'prof-sub',
      `${p.games} match${p.games > 1 ? 'es' : ''}, ${winPct}% wins, ` +
        `${kdaPerMatch(p.kills, p.deaths, p.assists, p.games)} K/D/A per match`,
    ),
  );
  box.append(el('div', 'prof-section', 'Champions'));
  for (const c of p.perChampion.slice(0, 5)) {
    const line = el('div', 'prof-line');
    const left = el('span', '');
    left.append(document.createTextNode(`${champName(c.championId)} (${c.games})`));
    if (c.mastery > 0) {
      left.append(document.createTextNode(' '));
      left.append(el('span', 'prof-mastery', c.masteryTitle));
    }
    line.append(
      left,
      el(
        'span',
        '',
        `${Math.round((100 * c.wins) / c.games)}% wins, ${kdaPerMatch(c.kills, c.deaths, c.assists, c.games)}`,
      ),
    );
    box.appendChild(line);
  }
  box.append(el('div', 'prof-section', 'Recent matches'));
  for (const m of p.recent) {
    const line = el('div', 'prof-line');
    const left = el('span', '');
    left.append(
      el('span', m.win ? 'prof-win' : 'prof-loss', m.win ? 'WIN ' : 'LOSS '),
      document.createTextNode(champName(m.championId)),
    );
    if (m.ratingDelta !== undefined) {
      left.append(document.createTextNode(' '));
      left.append(
        el(
          'span',
          m.ratingDelta >= 0 ? 'prof-win' : 'prof-loss',
          `${m.ratingDelta >= 0 ? '+' : ''}${m.ratingDelta}`,
        ),
      );
    }
    if (m.replayId !== undefined) {
      const replayId = m.replayId;
      const watch = document.createElement('button');
      watch.className = 'prof-watch';
      watch.textContent = 'Watch';
      // The home screen listens and routes into the replay viewer.
      watch.addEventListener('click', () => {
        window.dispatchEvent(new CustomEvent('loc:replay', { detail: replayId }));
      });
      left.append(watch);
    }
    const mins = Math.floor(m.durationS / 60);
    const secs = String(m.durationS % 60).padStart(2, '0');
    line.append(
      left,
      el(
        'span',
        '',
        `${m.kills}/${m.deaths}/${m.assists}, ${m.cs} CS, ${mins}:${secs}, ` +
          new Date(m.at).toLocaleDateString(),
      ),
    );
    box.appendChild(line);
  }
}

export function buildProfilePanel(): HTMLElement {
  ensureCss();
  const box = el('div', 'prof-panel', 'Loading career...');
  // The session cookie is the identity and rides the request on its own;
  // it used to be a token in the query string, where it landed in the
  // proxy's access log and the browser's history (ADR 0006).
  fetch('/api/me', { credentials: 'same-origin' })
    .then((r) => (r.ok ? (r.json() as Promise<ApiProfile>) : null))
    .then((data) => {
      if (data) renderProfile(box, data);
      else box.textContent = NO_CAREER;
    })
    .catch(() => {
      box.textContent = 'Career unavailable: the game server is not reachable.';
    });
  return box;
}

// A public player card by id, used by the ladder rows.
export function buildPublicProfilePanel(accountId: number): HTMLElement {
  ensureCss();
  const box = el('div', 'prof-panel', 'Loading player...');
  fetch(`/api/account/${accountId}`)
    .then((r) => (r.ok ? (r.json() as Promise<ApiProfile>) : null))
    .then((data) => {
      if (data) renderProfile(box, data);
      else box.textContent = 'Unknown player.';
    })
    .catch(() => {
      box.textContent = 'Player unavailable: the game server is not reachable.';
    });
  return box;
}
