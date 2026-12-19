import { CHAMPIONS } from '../sim/content/champions';
import type { ScoreRow, TeamId } from '../sim/types';
import type { Unit } from '../sim/unit';
import { setPortrait } from './champion_art';

// Keep the order independent of kills and of when a body reappears.
export function allySeats(rows: readonly ScoreRow[], team: TeamId, self: number) {
  return rows
    .filter((r) => r.team === team && r.unitId !== self)
    .sort((a, b) => a.unitId - b.unitId)
    .slice(0, 4);
}

export function allyVitals(
  u: Pick<Unit, 'hp' | 'maxHp' | 'dead' | 'respawnAt'> | undefined,
  time: number,
) {
  if (!u) return { hp: 0, label: '-' };
  if (u.dead) {
    const left = Math.ceil(u.respawnAt - time);
    return { hp: 0, label: left > 0 && Number.isFinite(left) ? String(left) : '↻' };
  }
  return {
    hp: Math.min(100, Math.max(1, Math.round((100 * u.hp) / Math.max(1, u.maxHp)))),
    label: '',
  };
}

function slot(row: ScoreRow, tint: number) {
  const el = document.createElement('div');
  const img = document.createElement('img');
  const health = document.createElement('i');
  const label = document.createElement('b');
  el.setAttribute('role', 'img');
  img.alt = '';
  if (!CHAMPIONS[row.championId]) img.alt = row.name.slice(0, 2);
  else setPortrait(img, row.championId, tint);
  el.append(img, health, label);
  let last = '';
  return {
    el,
    id: row.unitId,
    champion: row.championId,
    update(u: Readonly<Unit> | undefined, time: number) {
      const { hp, label: text } = allyVitals(u, time);
      const status = text
        ? text === '-'
          ? 'Unavailable'
          : text === '↻'
            ? 'Respawning'
            : `Respawning in ${text}s`
        : `${hp}% health`;
      if (last === status) return;
      last = status;
      el.setAttribute('aria-label', `${row.name}, ${status}`);
      el.className = text ? 'down' : hp <= 25 ? 'critical' : '';
      health.style.transform = `scaleX(${hp / 100})`;
      label.textContent = text;
    },
  };
}

export class Allies {
  readonly el = document.createElement('div');
  private slots: ReturnType<typeof slot>[] = [];
  constructor(
    private readonly team: TeamId,
    private readonly self: number,
    private readonly tint: number,
  ) {
    this.el.className = 'hud-allies';
    this.el.setAttribute('role', 'group');
    this.el.setAttribute('aria-label', 'Allies');
  }
  update(rows: readonly ScoreRow[], units: ReadonlyMap<number, Readonly<Unit>>, time: number) {
    const seats = allySeats(rows, this.team, this.self);
    if (
      this.slots.length !== seats.length ||
      seats.some(
        (r, i) => this.slots[i]?.id !== r.unitId || this.slots[i]?.champion !== r.championId,
      )
    ) {
      this.slots = seats.map((r) => slot(r, this.tint));
      this.el.replaceChildren(...this.slots.map((s) => s.el));
    }
    for (const s of this.slots) s.update(units.get(s.id), time);
  }
}
