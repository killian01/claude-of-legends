// The team kill score, top center: the number both teams are actually
// playing for. It only existed inside the Tab panel, so reading it meant
// covering the screen with the scoreboard in the middle of a fight.

import type { WireScoreRow } from '../net/protocol';
import type { ScoreRow, TeamId } from '../sim/types';
import { FIRST_WAVE_AT } from '../sim/waves';
import { setText } from './dom_write';
import { HumanArrival, humanCount } from './human_arrival';
import { teamLook } from './team_look';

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

// A new score arrives on each handover, including a return from a lost
// connection. An older score without explicit marks says nothing.
class TeamPresence {
  private readonly arrival = new HumanArrival();
  private last?: readonly WireScoreRow[];
  private allies = 0;
  private rivals = 0;
  private count = '';

  constructor(
    private readonly selfId: number,
    private readonly team: TeamId,
  ) {}

  update(rows: readonly WireScoreRow[], time: number, covered: boolean, el: HTMLElement): void {
    if (this.last !== rows) {
      this.last = rows;
      this.allies = this.rivals = 0;
      let champion = '';
      for (const row of rows) {
        if (row.h !== 1 || row.unitId === this.selfId) continue;
        champion = row.name;
        if (row.team === this.team) this.allies++;
        else this.rivals++;
      }
      this.count = humanCount(this.allies, this.rivals);
      // Only a single human can be identified without guessing. Use the
      // champion already visible on Tab, never a location or an account.
      if (this.allies + this.rivals === 1 && champion) this.count += ` · ${champion}`;
    }
    if (!rows.length) {
      setText(el, '');
      el.classList.remove('joined');
      return;
    }
    const notice = this.arrival.notice(this.allies, this.rivals, time, covered);
    setText(el, covered ? '' : (notice ?? this.count));
    el.classList.toggle('joined', !!notice);
  }
}

export class TeamScore {
  readonly el: HTMLElement;
  private readonly numbers: readonly [HTMLElement, HTMLElement];
  private readonly clock: HTMLElement;
  private readonly wave: HTMLElement;
  private readonly presence?: TeamPresence;
  private readonly people: HTMLElement;
  // Last written pair, so a 20 Hz update does not touch the DOM every frame.
  private shown: [number, number] = [-1, -1];
  private shownClock = '';
  private shownWave = 0;

  constructor(colors: readonly string[], viewerTeam: TeamId, playerId?: number) {
    const mk = (cls: string, text: string): HTMLElement => {
      const e = document.createElement('div');
      e.className = cls;
      e.textContent = text;
      return e;
    };
    this.el = mk('hud-teamscore', '');
    const zero = mk('hud-teamscore-n', '0');
    const one = mk('hud-teamscore-n', '0');
    // Keep team totals in map order. Only the colors and the glow follow the viewer.
    const pair = [zero, one] as const;
    for (const team of [0, 1] as const) {
      const slot = teamLook(team, viewerTeam);
      pair[team].style.color = colors[slot] ?? (slot === 0 ? '#9dbcf5' : '#f5a3a3');
    }
    (viewerTeam === 0 ? zero : one).classList.add('mine');
    // The match clock rides the same box: elapsed time belongs at the top
    // of the screen, next to the number the teams are fighting over.
    this.clock = mk('hud-teamscore-clock', '0:00');
    this.wave = mk('hud-teamscore-wave', '');
    const detail = mk('hud-teamscore-detail', '');
    this.people = mk('hud-teamscore-people', '');
    if (playerId !== undefined) this.presence = new TeamPresence(playerId, viewerTeam);
    this.people.setAttribute('role', 'status');
    this.people.setAttribute('aria-atomic', 'true');
    detail.append(this.wave, this.people);
    this.el.append(zero, mk('hud-teamscore-label', 'KILLS'), one, this.clock, detail);
    this.numbers = pair;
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

  update(rows: readonly ScoreRow[], time: number, covered: boolean): void {
    this.presence?.update(rows, time, covered, this.people);
    const [a = 0, b = 0] = teamKills(rows);
    if (a === this.shown[0] && b === this.shown[1]) return;
    this.shown = [a, b];
    this.numbers[0].textContent = String(a);
    this.numbers[1].textContent = String(b);
  }
}
