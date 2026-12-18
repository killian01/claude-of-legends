import { daily, type MissionState, WEEKLY_GOAL } from '../net/missions';
import './mission_summary.css';

function item(tag: string, cls: string, text = '') {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}

export function missionHeading(state: MissionState) {
  const goals = daily(state);
  const completed = goals.filter((g) => g.value >= g.target).length;
  const heading = item('strong', 'mission-title', 'Daily missions');
  heading.append(item('span', '', `${completed}/${goals.length}`));
  return heading;
}

// The same objectives and weekly reward on the home and the score sheet.
export function missionSummary(state: MissionState) {
  const list = item('div', 'mission-list');
  for (const goal of daily(state)) {
    const done = goal.value >= goal.target;
    const row = item('div', done ? 'mission-row complete' : 'mission-row');
    const status = item('span', 'mission-mark', done ? '✓' : '');
    if (done) {
      status.setAttribute('role', 'img');
      status.setAttribute('aria-label', 'Completed');
    }
    const label = item('span', 'mission-label', goal.label);
    row.append(status, label);
    if (!done) {
      row.append(item('b', 'mission-count', `${goal.value}/${goal.target}`));
      if (goal.target > 1) {
        const bar = document.createElement('progress');
        bar.max = goal.target;
        bar.value = goal.value;
        bar.setAttribute('aria-label', goal.label);
        row.append(bar);
      }
    }
    list.append(row);
  }
  const weekly = item('div', 'mission-week');
  const reached = state.weekStars >= WEEKLY_GOAL;
  const owned = state.frames.includes('aurora');
  const left = WEEKLY_GOAL - state.weekStars;
  const label = reached
    ? 'Weekly goal complete'
    : owned
      ? 'This week'
      : `${left} ${left === 1 ? 'star' : 'stars'} to the Aurora frame this week`;
  const stars = item('span', 'weekly-stars');
  stars.setAttribute('role', 'img');
  stars.setAttribute('aria-label', `${state.weekStars} weekly stars, goal ${WEEKLY_GOAL}`);
  for (let i = 0; i < WEEKLY_GOAL; i++)
    stars.append(item('i', i < state.weekStars ? 'earned' : '', '★'));
  weekly.append(stars, item('span', '', label));
  list.append(weekly);
  return list;
}
