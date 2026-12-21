import { masteryProgress } from '../net/mastery';
import { daybreak, daybreakGoal, FRAMES, type MissionState, missionsAt } from '../net/missions';
import { fetchProgress, type Progress, type SoloResume } from '../net/progress';
import { weekend } from '../net/season';
import { PRISM_GOAL, soloCrests } from '../net/solo_crests';
import { CHAMPIONS } from '../sim/content/champions';
import { setPortrait } from './champion_art';
import { soloCrest } from './match_honors';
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
  const returnGoal = daybreak(data, now);
  const reward = returnGoal.ready ? 'Finish for Daybreak' : '1 star each';
  summary.append(missionHeading(state), el('span', 'mission-bonus', reward));
  const overview = el('div', 'quest-overview');
  overview.append(missionSummary(state));
  const collection = el('details', 'quest-collection');
  collection.open = !!panel.querySelector('.quest-collection[open]');
  const crests = new Set(soloCrests(data));
  const title = el('summary', '', 'Frames & mastery');
  if (crests.size > 0 && crests.size < PRISM_GOAL)
    title.append(el('b', '', `Prism ${crests.size}/${PRISM_GOAL}`));
  collection.append(title);
  const body = el('div', 'quest-grid');
  const rewards = el('div', '');
  rewards.append(el('h3', '', 'Portrait frames'), el('b', '', `${state.stars} ★ total`));
  const next = daybreakGoal(data, now);
  if (next) rewards.append(goal(next, returnGoal.days, 2));
  if (state.frames.length) rewards.append(frames(state, panel, request));
  rewards.append(
    goal(
      `Prism · Get a takedown with ${PRISM_GOAL} different champions in Solo Respawn`,
      crests.size,
      PRISM_GOAL,
    ),
  );
  if (state.stars < 10)
    rewards.append(
      goal(state.stars ? 'Tidecaller' : 'Vanguard', state.stars, state.stars ? 10 : 1),
    );
  if (weekend(now) && !state.frames.includes('solar'))
    rewards.append(goal('Sunseeker · Play 2 modes this weekend', state.weekendModes.length, 2));
  else if (!state.frames.includes('solar'))
    rewards.append(el('small', '', 'Sat-Sun · Play 2 modes for Sunseeker.'));
  const champions = el('div', '');
  champions.append(el('h3', '', crests.size ? 'Solo crests & mastery' : 'Champion mastery'));
  if (state.equipped) panel.dataset.frame = state.equipped;
  else if (panel.dataset?.frame) delete panel.dataset.frame;
  // Crests can predate the first result. Show those portraits too without
  // synthesizing a game, an official best or a rank for their champions.
  const ranked = Object.keys(data.champions).sort(
    (a, b) => data.champions[b]!.games - data.champions[a]!.games,
  );
  const roster = [...new Set([...crests, ...ranked])];
  if (!roster.length)
    champions.append(el('small', '', 'Finish your first public match to earn Novice.'));
  for (const id of roster) {
    const def = CHAMPIONS[id];
    if (!def) continue;
    const c = data.champions[id];
    const line = el('div', 'quest-champ');
    const portrait = el('img', '');
    portrait.alt = '';
    setPortrait(portrait, id, 0x6b5a2e);
    const name = el('b', '', def.name.split(',')[0]);
    const info = el('div', '');
    if (c?.games) {
      const rank = masteryProgress(c.games);
      name.append(` · ${rank.title}`);
      info.append(
        name,
        el(
          'small',
          '',
          `${c.wins}/${c.games} wins${rank.target ? ` · ${rank.target - c.games} to ${rank.next}` : ''}`,
        ),
      );
    } else {
      info.append(name, el('small', '', 'Finish a public match to earn Novice.'));
    }
    if (crests.has(id)) name.append(soloCrest());
    line.append(portrait, info);
    champions.append(line);
  }
  body.append(rewards, champions);
  collection.append(body);
  overview.append(collection);
  panel.replaceChildren(summary, overview);
  panel.hidden = false;
}

export function progressPanel(
  ready?: Promise<unknown>,
  onResume?: (seat: SoloResume | undefined, requestedAt: number) => void,
): HTMLDetailsElement {
  const panel = el('details', 'quest-panel');
  panel.hidden = true;
  let latest = 0;
  const load = async () => {
    await ready;
    const request = ++latest;
    const requestedAt = Date.now();
    const data = await fetchProgress();
    if (request !== latest) return;
    onResume?.(data?.soloResume, requestedAt);
    if (data?.champions) drawProgress(panel, data, Date.now());
  };
  void load();
  panel.ontoggle = () => {
    if (panel.open) void load();
  };
  return panel;
}
