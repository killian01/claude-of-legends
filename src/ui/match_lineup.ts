import type { Lineup, LineupSeat } from '../game/match_lineup';
import { CHAMPIONS } from '../sim/content/champions';
import { setPortrait } from './champion_art';
import './match_lineup.css';

const lanes = { top: 'Top', mid: 'Mid', bot: 'Bot', jungle: 'Forest' };
const tips = {
  top: 'Let your minions reach the tower first. Step out when the last one falls.',
  mid: 'Watch both river entrances when you push beyond the middle of your lane.',
  bot: 'Stay within reach of your lane partner before starting a fight.',
  jungle: 'Check the nearest lane before leaving the forest. A pushed enemy is easier to catch.',
};
function text(tag: string, value: string) {
  const e = document.createElement(tag);
  e.textContent = value;
  return e;
}
function portrait(seat: LineupSeat, ally: boolean) {
  const card = document.createElement('li');
  const c = CHAMPIONS[seat.championId];
  const image = document.createElement('img');
  image.alt = '';
  setPortrait(image, seat.championId, ally ? 0x4a7dd6 : 0xd65c5c);
  card.append(
    image,
    text('strong', seat.name ?? c?.name.split(',')[0] ?? seat.championId),
    text('span', seat.lane ? lanes[seat.lane] : (c?.role ?? 'Forge')),
  );
  if (seat.self) {
    card.classList.add('self');
    card.append(text('b', 'You'));
  }
  return card;
}
export function showLineup(card: HTMLElement, lineup: Lineup) {
  if (!lineup.allies.length) return;
  const wrap = document.createElement('section');
  wrap.className = 'match-lineup';
  for (const [seats, ally] of [
    [lineup.allies, true],
    [lineup.rivals, false],
  ] as const) {
    if (!seats.length) continue;
    const list = document.createElement('ul');
    list.className = ally ? 'allies' : 'rivals';
    const title = ally ? (lineup.rivals.length ? 'Your team' : 'Practice range') : 'Opponents';
    list.setAttribute('aria-label', title);
    list.append(...seats.map((s) => portrait(s, ally)));
    wrap.append(text('h3', title), list);
  }
  const me = lineup.allies.find((s) => s.self);
  wrap.append(
    text(
      'p',
      me?.lane ? tips[me.lane] : 'Try each ability on the practice targets to learn its range.',
    ),
  );
  card.classList.add('match-loading');
  card.querySelector('.match-lineup')?.remove();
  card.querySelector('.menu-title')?.after(wrap);
}
