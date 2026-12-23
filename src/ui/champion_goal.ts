import { masteryProgress } from '../net/mastery';
import type { Mode, Progress } from '../net/progress';

// One repeatable move per kit. Each works at landing, before an ultimate,
// an item, a particular Graft or a teammate becomes available.
const PLAYS: Readonly<Record<string, string>> = {
  ashvyn: 'Pin with a long E, dash with W, then attack for a double shot.',
  dain: 'Build four Heat, then punch through a foe with Q.',
  elowen: 'Land Q and use the speed burst to dodge their reply.',
  fenn: 'Lunge at a foe below 35% health. A takedown within 2s resets Q.',
  korrath: 'Use E on a foe near a wall to stun them, then slam with Q.',
  maera: 'Slow with E to line up Q, then fight in your spring.',
  nisk: 'Stay still and avoid hits for 1.5s, then strike from hiding.',
  ostrand: 'Finish your Sworn to heal and refresh Q.',
  rhoka: 'Use E, attack one foe, then W as your third swing starts.',
  sabran: 'Stay behind your dead. Q puts them in the fight, W points them.',
  sylra: 'Hit with Q, catch them in W, then burst E up close to root them.',
  torv: 'End your Q on the target to knock them up, then taunt with W.',
  vesk: 'Keep the enemy in the gold band at Q impact for bonus damage.',
  ysmer: 'Swap with E, then turn and fire Q while they are slow.',
};

export function nextPlay(champion: string): string | undefined {
  return PLAYS[champion];
}

export function championGoal(progress: Progress | null, id: string, mode: Mode): string {
  const c = progress?.champions?.[id];
  if (!c?.games) return '';
  const rank = masteryProgress(c.games);
  const remaining = rank.target ? rank.target - c.games : 0;
  const title = remaining
    ? `${remaining} ${remaining === 1 ? 'game' : 'games'} to ${rank.next}`
    : `${rank.title} · ${c.games} games`;
  const best = c.best?.[mode];
  return best === undefined ? title : `${title} · Best ${best}`;
}

// Keep a local practice target distinct from official, finished games.
// The selected champion can have either or both, even when the profile
// request is still in flight.
export function pickGoal(
  progress: Progress | null,
  id: string,
  mode: Mode,
  local: number | null,
  combo = false,
) {
  const rank = championGoal(progress, id, mode);
  const last = mode === 'respawn' ? local : null;
  const aim = last === null ? '' : `Aim for ${last + 1}`;
  const score = aim && !rank ? `Last ${last} · ${aim}` : [aim, rank].filter(Boolean).join(' · ');
  const goal = score || (mode === 'respawn' && combo ? 'Combo landed' : '');
  const play = goal ? nextPlay(id) : undefined;
  return { goal, play };
}

export function seatNotice(
  picked: string,
  actual: string,
  name: string,
  resumed?: 'respawn' | 'one_life',
): string {
  if (resumed) {
    const mode = resumed === 'respawn' ? 'Respawn' : 'One life';
    return `Welcome back. Your ${mode} match resumed as ${name.split(',')[0]}.`;
  }
  if (actual === picked) return 'You joined a match in progress, in place of a bot. Good luck.';
  return `Your pick was taken. You're playing ${name.split(',')[0]}. Finish to earn mastery.`;
}
