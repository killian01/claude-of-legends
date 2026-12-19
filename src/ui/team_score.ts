// The team kill score, top center: the number both teams are actually
// playing for. It only existed inside the Tab panel, so reading it meant
// covering the screen with the scoreboard in the middle of a fight.

import type { ScoreRow, TeamId } from '../sim/types';
import { FIRST_WAVE_AT } from '../sim/waves';

// Count on the match clock, so a held opening shop also holds the wave.
export function firstWaveIn(time: number): number {
  return Math.max(0, Math.ceil(FIRST_WAVE_AT - Math.max(0, time)));
}

// Total champion takedowns per team, indexed by team id: the 5v5's two
// at least, and every team a row names (ADR 0030).
export function teamKills(rows: readonly ScoreRow[]): readonly number[] {
  const totals = [0, 0];
  for (const r of rows) {
    while (totals.length <= r.team) totals.push(0);
    totals[r.team] = (totals[r.team] ?? 0) + r.kills;
  }
  return totals;
}

export class TeamScore {
  readonly el: HTMLElement;
  private readonly numbers: readonly [HTMLElement, HTMLElement];
  private readonly clock: HTMLElement;
  private readonly wave: HTMLElement;
  // Last written pair, so a 20 Hz update does not touch the DOM every frame.
  private shown: [number, number] = [-1, -1];
  private shownClock = '';
  private shownWave = 0;

  constructor(colors: readonly string[], viewerTeam: TeamId) {
    const mk = (cls: string, text: string): HTMLElement => {
      const e = document.createElement('div');
      e.className = cls;
      e.textContent = text;
      return e;
    };
    this.el = mk('hud-teamscore', '');
    const zero = mk('hud-teamscore-n', '0');
    zero.style.color = colors[0] ?? '#9dbcf5';
    const one = mk('hud-teamscore-n', '0');
    one.style.color = colors[1] ?? '#f5a3a3';
    // Team 1 always reads left, the way the Tab panel lists it and the way
    // the minimap is drawn. Swapping the sides per viewer would make this the
    // only element in the HUD that means something different on each screen;
    // which side is yours is said by the glow instead.
    (viewerTeam === 0 ? zero : one).classList.add('mine');
    // The match clock rides the same box: elapsed time belongs at the top
    // of the screen, next to the number the teams are fighting over.
    this.clock = mk('hud-teamscore-clock', '0:00');
    this.wave = mk('hud-teamscore-wave', '');
    this.el.append(zero, mk('hud-teamscore-label', 'KILLS'), one, this.clock, this.wave);
    this.numbers = [zero, one];
  }

  setClock(text: string, waveIn: number): void {
    if (waveIn !== this.shownWave) {
      this.shownWave = waveIn;
      this.wave.textContent = waveIn ? `Minions in ${waveIn}s` : '';
    }
    if (text === this.shownClock) return;
    this.shownClock = text;
    this.clock.textContent = text;
  }

  update(rows: readonly ScoreRow[]): void {
    const [a = 0, b = 0] = teamKills(rows);
    if (a === this.shown[0] && b === this.shown[1]) return;
    this.shown = [a, b];
    this.numbers[0].textContent = String(a);
    this.numbers[1].textContent = String(b);
  }
}
