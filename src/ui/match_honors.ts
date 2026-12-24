import { masteryProgress } from '../net/mastery';
import { daybreakGoal, missionsAt } from '../net/missions';
import { fetchProgress, type Mode, medal, type Progress } from '../net/progress';
import { soloCrests } from '../net/solo_crests';
import type { ScoreRow } from '../sim/types';
import { setPortrait } from './champion_art';
import { nextPlay } from './champion_goal';
import { missionHeading, missionSummary } from './mission_summary';
import './match_honors.css';

// The champions a new account picks from: the server's STARTER_COLLECTION
// (server/laurels.ts), mirrored; tests/solo_crests_ui.test.ts holds them equal.
export const STARTERS: readonly string[] = ['torv', 'fenn', 'ashvyn', 'sylra'];

export function soloCrest(): HTMLElement {
  const badge = document.createElement('span');
  badge.className = 'solo-crest';
  badge.title = 'Solo crest · First takedown in Solo Respawn';
  badge.setAttribute('role', 'img');
  badge.setAttribute('aria-label', badge.title);
  return badge;
}

export async function showPickRanks(
  cards: Map<string, HTMLButtonElement>,
): Promise<Progress | null> {
  const progress = await fetchProgress();
  if (!progress?.champions) return null;
  const first = !Object.keys(progress.champions).length;
  const crests = new Set(soloCrests(progress));
  for (const [id, card] of cards) {
    const stats = progress.champions[id];
    const label = stats?.games
      ? masteryProgress(stats.games).title
      : first && STARTERS.includes(id)
        ? 'Starter'
        : '';
    const earned = crests.has(id);
    if (!label && !earned) continue;
    const honors = document.createElement('span');
    honors.className = 'pick-honors';
    if (earned) honors.append(soloCrest());
    if (label) {
      const mark = document.createElement('span');
      mark.className = 'pick-rank';
      mark.textContent = label;
      honors.append(mark);
    }
    if ((stats?.games || earned) && progress.missions?.equipped)
      card.dataset.frame = progress.missions.equipped;
    card.append(honors);
  }
  return progress;
}

export function matchHonors(
  rows: readonly ScoreRow[],
  self: ScoreRow,
  won: boolean,
  mode: Mode,
  online: boolean,
): HTMLElement {
  const root = document.createElement('div');
  root.className = 'match-honors';
  const face = document.createElement('img');
  face.alt = '';
  setPortrait(face, self.championId, 0x6b5a2e);
  const title = document.createElement('strong');
  const award = mode === 'classic' ? medal(rows, self, won) : null;
  title.textContent = [self.name.split(',')[0], award].filter(Boolean).join(' · ');
  const line = document.createElement('span');
  line.textContent =
    mode === 'classic' ? `${self.kills} / ${self.deaths} / ${self.assists}  K/D/A` : '';
  root.append(face, title, line);
  const play = mode === 'respawn' ? nextPlay(self.championId) : undefined;
  if (play) {
    const tip = document.createElement('small');
    tip.textContent = `Try next · ${play}`;
    root.append(tip);
  }
  if (online)
    void fetchProgress().then((progress) => {
      if (progress) drawMastery(root, self, mode, progress);
    });
  return root;
}

export function drawMastery(
  root: HTMLElement,
  self: ScoreRow,
  mode: Mode,
  progress: Progress,
): void {
  const c = progress?.champions?.[self.championId];
  if (progress?.missions?.equipped) root.dataset.frame = progress.missions.equipped;
  if (!c?.games) return;
  const last = progress?.last;
  const rank = masteryProgress(c.games);
  const label = document.createElement('small');
  label.textContent =
    rank.next && rank.target
      ? `${rank.title} · ${rank.target - c.games} to ${rank.next}`
      : `${rank.title} · ${c.games} games`;
  const bar = document.createElement('progress');
  bar.setAttribute('aria-label', `${self.name} mastery`);
  bar.max = rank.target ?? c.games;
  bar.value = c.games;
  root.dataset.rank = String(rank.rank);
  root.append(label, bar);
  if (
    last?.mode === mode &&
    last.champion === self.championId &&
    Math.abs(Date.now() - last.at) < 60000
  ) {
    const badges = document.createElement('b');
    badges.textContent = [
      masteryProgress(c.games - 1).rank < rank.rank ? `Reached ${rank.title}` : '',
      last.record ? `Best · ${c.best[mode]} takedowns` : '',
      last.stars ? `+${last.stars} ${last.stars === 1 ? 'star' : 'stars'}` : '',
      last.points ? `+${last.points} pts` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (badges.textContent) root.append(badges);
    const goal = daybreakGoal(progress, Date.now());
    if (goal) {
      const next = document.createElement('small');
      next.textContent = goal;
      root.append(next);
    }
    if (last.earned?.length) {
      const first = document.createElement('small');
      first.textContent = last.earned.join(' · ');
      root.append(first);
    }
    if (mode === 'classic' && progress.missions) {
      const state = missionsAt(progress.missions, last.at);
      const side = root.closest('.end-sheet')?.querySelector('.end-side');
      const missions = document.createElement('section');
      missions.className = 'end-box end-missions';
      missions.append(missionHeading(state), missionSummary(state));
      side?.prepend(missions);
    }
  }
}
