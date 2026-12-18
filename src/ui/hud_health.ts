import { activeShield, DamageTrail, shieldOverflow } from '../render/health_bar';
import type { Unit } from '../sim/unit';
import { setText } from './dom_write';

type Subject = Pick<Unit, 'id' | 'hp' | 'maxHp' | 'statuses'>;

export class HealthReadout {
  private subject: number | null = null;
  private readonly trail = new DamageTrail();

  reset(): void {
    this.subject = null;
  }

  read(unit: Subject, now: number) {
    if (this.subject !== unit.id) {
      this.subject = unit.id;
      this.trail.reset();
    }
    const { hp, maxHp } = unit;
    const health = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
    const protection = activeShield(unit, now);
    const extra = protection > 0 ? ` (+${Math.round(protection)})` : '';
    return {
      health,
      shield: maxHp > 0 ? Math.min(1 - health, protection / maxHp) : 0,
      overflow: shieldOverflow(unit, protection),
      damage: this.trail.update(unit, now),
      label: `${Math.ceil(hp)}${extra} / ${Math.round(maxHp)}`,
    };
  }
}

function layer(name: string): HTMLElement {
  const element = document.createElement('div');
  element.className = name;
  return element;
}

export class HudHealthBar {
  private readonly readout = new HealthReadout();
  private readonly damage = layer('hud-bar-damage');
  private readonly fill = layer('hud-bar-fill');
  private readonly shield = layer('hud-bar-shield');
  private readonly overflow = layer('hud-bar-overflow');
  private readonly text = layer('hud-bar-text');

  constructor(bar: HTMLElement, color: string) {
    this.fill.style.background = color;
    bar.append(this.damage, this.fill, this.shield, this.overflow, this.text);
  }

  update(unit: Subject | null, now: number): void {
    if (!unit) {
      this.readout.reset();
      return;
    }
    const view = this.readout.read(unit, now);
    this.fill.style.transform = `scaleX(${view.health})`;
    this.damage.style.transform = `scaleX(${view.damage})`;
    this.shield.style.left = `${view.health * 100}%`;
    this.shield.style.width = `${view.shield * 100}%`;
    this.overflow.style.width = `${view.overflow * 100}%`;
    setText(this.text, view.label);
  }
}
