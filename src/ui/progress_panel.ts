import { masteryProgress } from '../net/mastery';
import { FRAMES, type MissionState, missionsAt } from '../net/missions';
import { fetchProgress, type Progress } from '../net/progress';
import { weekend } from '../net/season';
import { CHAMPIONS } from '../sim/content/champions';
import { setPortrait } from './champion_art';
import { el } from './menu';
import { missionHeading, missionSummary } from './mission_summary';
import './progress_panel.css';

function goal(label: string, value: number, target: number) {
  const row = el('div', 'quest');
  const bar = el('progress', '');
  bar.max = target;
  bar.value = Math.min(value, target);
  bar.setAttribute('aria-label', label);
  row.append(label, el('b', '', value >= target ? 'Done' : `${value}/${target}`), bar);
  return row;
}
function frames(state: MissionState, panel: HTMLElement, request: typeof fetch) {
  const group = el('div', 'quest-frames');
  const draw = () => {
    group.replaceChildren();
    for (const frame of state.frames) {
      const button = el('button', '', FRAMES[frame]);
      button.type = 'button';
      button.dataset.frame = frame;
      button.setAttribute('aria-pressed', String(frame === state.equipped));
      button.onclick = async () => {
        for (const b of group.querySelectorAll('button')) b.disabled = true;
        try {
          const res = await request('/api/progress/frame', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ frame }),
          });
          if (!res.ok) throw new Error();
          state.equipped = frame;
          panel.dataset.frame = frame;
          draw();
        } catch {
          draw();
          group.append('Could not equip frame. Try again.');
        }
      };
      group.append(button);
    }
  };
  draw();
  return group;
}

export function drawProgress(
  panel: HTMLDetailsElement,
  data: Progress,
  now: number,
  request: typeof fetch = fetch,
) {
  const state = missionsAt(data.missions, now);
  panel.classList.add('mission-panel');
  const summary = el('summary', '');
  summary.title = 'Public matches · Resets at 00:00 UTC';
  summary.append(missionHeading(state), el('span', 'mission-bonus', '1 ★ each'));
  const overview = el('div', 'quest-overview');
  overview.append(missionSummary(state));
  const collection = el('details', 'quest-collection');
  collection.open = !!panel.querySelector('.quest-collection[open]');
  collection.append(el('summary', '', 'Frames & mastery'));
  const body = el('div', 'quest-grid');
  const rewards = el('div', '');
  rewards.append(el('h3', '', 'Portrait frames'), el('b', '', `${state.stars} ★ total`));
  if (state.stars < 10)
    rewards.append(
      goal(state.stars ? 'Tidecaller' : 'Vanguard', state.stars, state.stars ? 10 : 1),
    );
  if (weekend(now) && !state.frames.includes('solar'))
    rewards.append(goal('Sunseeker · Play 2 modes this weekend', state.weekendModes.length, 2));
  else if (!state.frames.includes('solar'))
    rewards.append(el('small', '', 'Sat-Sun · Play 2 modes for Sunseeker.'));
  rewards.append(frames(state, panel, request));
  const champions = el('div', '');
  champions.append(el('h3', '', 'Champion mastery'));
  if (state.equipped) panel.dataset.frame = state.equipped;
  const roster = Object.entries(data.champions).sort((a, b) => b[1].games - a[1].games);
  if (!roster.length)
    champions.append(el('small', '', 'Finish your first public match to earn Novice.'));
  for (const [id, c] of roster) {
    const def = CHAMPIONS[id];
    if (!def) continue;
    const rank = masteryProgress(c.games);
    const line = el('div', 'quest-champ');
    const portrait = el('img', '');
    portrait.alt = '';
    setPortrait(portrait, id, 0x6b5a2e);
    const name = def.name.split(',')[0];
    const info = el('div', '');
    info.append(
      el('b', '', `${name} · ${rank.title}`),
      el(
        'small',
        '',
        `${c.wins}/${c.games} wins${rank.target ? ` · ${rank.target - c.games} to ${rank.next}` : ''}`,
      ),
    );
    line.append(portrait, info);
    champions.append(line);
  }
  body.append(rewards, champions);
  collection.append(body);
  overview.append(collection);
  panel.replaceChildren(summary, overview);
  panel.hidden = false;
}

export function progressPanel(ready?: Promise<unknown>): HTMLDetailsElement {
  const panel = el('details', 'quest-panel');
  panel.hidden = true;
  const load = async () => {
    await ready;
    const data = await fetchProgress();
    if (data?.champions) drawProgress(panel, data, Date.now());
  };
  void load();
  panel.ontoggle = () => {
    if (panel.open) void load();
  };
  return panel;
}
