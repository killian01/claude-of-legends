import { masteryProgress } from '../net/mastery';
import { missionsAt } from '../net/missions';
import { fetchProgress, type Mode, medal, type Progress } from '../net/progress';
import type { ScoreRow } from '../sim/types';
import { setPortrait } from './champion_art';
import { missionHeading, missionSummary } from './mission_summary';
import './match_honors.css';

const starters = ['torv', 'sylra', 'ashvyn'];

export async function showPickRanks(cards: Map<string, HTMLButtonElement>): Promise<void> {
  const progress = await fetchProgress();
  if (!progress?.champions) return;
  const first = !Object.keys(progress.champions).length;
  for (const [id, card] of cards) {
    const stats = progress.champions[id];
    const label = stats
      ? masteryProgress(stats.games).title
      : first && starters.includes(id)
        ? 'Starter'
        : '';
    if (!label) continue;
    const mark = document.createElement('span');
    mark.className = 'pick-rank';
    mark.textContent = label;
    if (stats && progress.missions?.equipped) card.dataset.frame = progress.missions.equipped;
    card.append(mark);
  }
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
  if (!c) return;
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
  if (progress?.missions?.equipped) root.dataset.frame = progress.missions.equipped;
  root.dataset.rank = String(rank.rank);
  root.append(label, bar);
  if (
    last?.mode === mode &&
    last.champion === self.championId &&
    Math.abs(Date.now() - last.at) < 60000
  ) {
    const badges = document.createElement('b');
    badges.textContent = [
      last.record ? `Best · ${c.best[mode]} takedowns` : '',
      last.stars ? `+${last.stars} ${last.stars === 1 ? 'star' : 'stars'}` : '',
      last.points ? `+${last.points} pts` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (badges.textContent) root.append(badges);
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
