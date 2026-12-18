import { RANKED_GOAL, type Season } from '../net/season';
import { el } from './menu';

export function seasonPanel(request: typeof fetch = fetch): HTMLDetailsElement {
  const panel = el('details', 'quest-panel');
  const summary = el('summary', '');
  summary.append(el('strong', '', 'Ranked season'), el('span', '', '5v5'));
  const box = el('div', 'season-board');
  panel.append(summary, box);
  panel.ontoggle = async () => {
    if (!panel.open) return;
    box.textContent = 'Loading…';
    try {
      const res = await request('/api/season');
      if (!res.ok) throw new Error();
      const data: Season = await res.json();
      const end = new Date(data.ends).toISOString().slice(0, 10);
      box.replaceChildren(
        el('h3', '', data.title),
        el('span', '', `Resets ${end} UTC · Rated wins, then fewer games`),
      );
      const wins = data.mine?.wins ?? 0;
      box.append(
        el(
          'b',
          '',
          (data.mine ? `#${data.mine.rank} · ` : '') +
            wins +
            ' wins · ' +
            (wins >= RANKED_GOAL
              ? 'Crown earned'
              : `${RANKED_GOAL - wins} more for the Crown frame`),
        ),
      );
      for (const row of data.top) {
        const line = el('div', '');
        line.append(
          el('span', '', `#${row.rank}  ${row.name}`),
          el('span', '', `${row.wins} / ${row.games} wins`),
        );
        box.append(line);
      }
      if (!data.top.length) box.append('No rated matches yet this season.');
    } catch {
      box.textContent = 'Standings unavailable. Reopen to retry.';
    }
  };
  return panel;
}
