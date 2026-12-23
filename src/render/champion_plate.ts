// One camera-facing sprite for a champion. The level, ticks, shield and
// resource bars share the same pixel grid at every camera angle.
import * as THREE from 'three';
import { STATURE } from '../sim/content/bouts/stature';
import type { Unit } from '../sim/unit';
import { activeShield, DamageTrail, shieldOverflow } from './health_bar';

const WIDTH = 144;
const HEIGHT = 36;
const BAR = 76;
const LEFT = 43;
const PIXELS_PER_METER = 24;
// At phone height, grow the lettering without letting it cover a wave.
export function plateScale(height: number): number {
  return THREE.MathUtils.clamp(740 / height, 0.9, 1.45);
}

export function plateHalfWidth(height: number): number {
  return ((BAR + 22) / 2 / PIXELS_PER_METER) * plateScale(height);
}
const COLORS = {
  self: ['#b0f2ff', '#328ee1', '#ffe49a'],
  ally: ['#87d9ff', '#357bcc', '#b6dcff'],
  enemy: ['#ff8870', '#cd3938', '#ffc3b1'],
} as const;
type Side = keyof typeof COLORS;

export function plateFills(unit: Pick<Unit, 'hp' | 'maxHp' | 'mana' | 'maxMana'>, shield: number) {
  const pixels = (value: number, max: number) =>
    max > 0 ? Math.round(BAR * Math.min(1, Math.max(0, value / max))) : 0;
  const hp = Math.max(unit.hp > 0 ? 1 : 0, pixels(unit.hp, unit.maxHp));
  return {
    hp,
    shield: Math.max(0, pixels(unit.hp + shield, unit.maxHp) - hp),
    mana: pixels(unit.mana, unit.maxMana),
  };
}

// A tank's bar still needs distinct marks. Keep the thousand-point
// divisions when a hundred points would be less than two pixels apart, and
// a mark every two thousand on a giant's (The Hunt).
export function plateTicks(maxHp: number): { x: number; major: boolean }[] {
  const step = maxHp >= 10_000 ? 2000 : maxHp > BAR * 50 ? 500 : 100;
  const ticks = [];
  for (let hp = step; hp < maxHp; hp += step) {
    const x = Math.round((BAR * hp) / maxHp);
    if (x < BAR) ticks.push({ x, major: hp % 1000 === 0 });
  }
  return ticks;
}

// In a Thornfray, where every level is the same and none is worth its place,
// what a champion's takedowns made of it (CONTEXT.md: Stature): a part of the
// bar's width for each step, over the health, as full as the step is.
export function plateSteps(stature: number): { x: number; width: number; filled: number }[] {
  if (stature <= 0) return [];
  const width = (BAR - (STATURE.most - 1)) / STATURE.most;
  return Array.from({ length: STATURE.most }, (_, i) => ({
    x: i * (width + 1),
    width,
    filled: width * Math.min(1, Math.max(0, stature - i)),
  }));
}
const GOLD = ['#ffe08a', '#ffae1c'] as const;

// Coordinates in the camera plane, divided by depth. No canvas reads,
// even with a rotated phone or a zoomed camera.
export interface PlateBox {
  x: number;
  bottom: number;
  width: number;
  height: number;
  fixed: boolean;
  lift: number;
  // Still over another plate once lifted as far as it may go: drawn faint,
  // so the pile never hides the followed champion's own bar.
  crowded?: boolean;
  // Placed right after the followed champion's and never drawn faint (the
  // hunter of The Hunt).
  first?: boolean;
  // Room kept over it for a label of its own.
  over?: number;
}

const tallOf = (b: PlateBox): number => b.height + (b.over ?? 0);
const rankOf = (b: PlateBox): number => (b.fixed ? 2 : b.first ? 1 : 0);

// Stack from the bottom up, with the followed champion anchored. Limit
// the shift in a crowd so a bar stays close to the champion it belongs to.
export function separatePlates(boxes: PlateBox[]): void {
  boxes.sort((a, b) => rankOf(b) - rankOf(a) || a.bottom - b.bottom);
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i]!;
    box.lift = 0;
    box.crowded = false;
    if (box.fixed) continue;
    for (let j = 0; j < i; j++) {
      const other = boxes[j]!;
      if (Math.abs(box.x - other.x) >= (box.width + other.width) / 2) continue;
      const bottom = other.bottom + other.lift;
      const top = bottom + tallOf(other);
      if (box.bottom + tallOf(box) + box.lift <= bottom) continue;
      const lift = top - box.bottom;
      // Over the hunter's label a bar may go further from its champion.
      const reach = 1.65 * box.height + (other.over ?? 0) + (box.over ?? 0);
      if (lift > box.lift && lift <= reach) box.lift = lift;
    }
    box.crowded = !box.first && boxes.some((other, j) => j < i && overlaps(box, other));
  }
}

// A quarter of a plate's height of overlap is still read through.
function overlaps(a: PlateBox, b: PlateBox): boolean {
  if (Math.abs(a.x - b.x) >= (a.width + b.width) / 2) return false;
  const aBottom = a.bottom + a.lift;
  const bBottom = b.bottom + b.lift;
  const overlap = Math.min(aBottom + tallOf(a), bBottom + tallOf(b)) - Math.max(aBottom, bBottom);
  return overlap > 0.25 * Math.min(a.height, b.height);
}

// How strongly a plate is drawn: whole, or faint under the pile.
export const CROWDED_PLATE_OPACITY = 0.38;

const ANCHOR = 0.28;

export class ChampionPlate {
  readonly sprite: THREE.Sprite;
  readonly damage = new DamageTrail();
  private readonly g: CanvasRenderingContext2D;
  private key = '';
  private inkWidth = WIDTH;
  readonly box: PlateBox = { x: 0, bottom: 0, width: 0, height: 0, fixed: false, lift: 0 };

  constructor(barY: number, height: number) {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH * 2;
    canvas.height = HEIGHT * 2;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('Champion plate needs a 2D context');
    this.g = g;
    g.scale(2, 2);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    this.sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
    );
    this.sprite.position.y = barY;
    this.sprite.center.set(0.5, ANCHOR);
    this.resize(height);
  }

  resize(height: number): void {
    const scale = plateScale(height) / PIXELS_PER_METER;
    this.sprite.scale.set(WIDTH * scale, HEIGHT * scale, 1);
  }

  project(point: THREE.Vector3, scale: number, fixed: boolean, first = false, over = 0): PlateBox {
    const box = this.box;
    const depth = -point.z;
    box.x = point.x / depth;
    box.height = (this.sprite.scale.y * scale) / depth;
    box.width = box.height * (this.inkWidth / HEIGHT);
    box.bottom = point.y / depth - ANCHOR * box.height;
    box.fixed = fixed;
    box.first = first;
    box.over = over;
    return box;
  }

  // How far up the plate was moved off another, in the body's meters.
  get liftM(): number {
    return this.box.height > 0 ? (this.box.lift / this.box.height) * this.sprite.scale.y : 0;
  }

  // The sprite center shifts in screen space, even around the planet's
  // curve. Move the status icons with the bar without moving the body.
  place(): void {
    const lift = this.box.lift / this.box.height;
    this.sprite.center.y = ANCHOR - lift;
    this.sprite.material.opacity = this.box.crowded ? CROWDED_PLATE_OPACITY : 1;
    for (const mark of this.sprite.parent?.children ?? []) {
      if (mark instanceof THREE.Sprite && mark !== this.sprite) {
        mark.center.y = 0.5 - (lift * this.sprite.scale.y) / mark.scale.y;
      }
    }
  }

  // `stature`: its steps in a Thornfray, null elsewhere, where its level
  // stands beside the bar.
  update(
    u: Readonly<Unit>,
    name: string,
    side: Side,
    now: number,
    stature: number | null = null,
  ): void {
    const shield = activeShield(u, now);
    const fill = plateFills(u, shield);
    const overflow = Math.ceil(BAR * shieldOverflow(u, shield));
    const trail = Math.max(0, Math.round(BAR * this.damage.update(u, now)) - fill.hp - fill.shield);
    // Regeneration below a pixel costs no texture upload.
    const key = [
      side,
      stature ?? `l${u.level}`,
      u.maxHp,
      fill.hp,
      fill.shield,
      fill.mana,
      overflow,
      trail,
      name,
    ].join('|');
    if (key === this.key) return;
    this.key = key;
    this.sprite.renderOrder = side === 'self' ? 6 : 5;
    const g = this.g;
    const [light, dark, accent] = COLORS[side];
    g.clearRect(0, 0, WIDTH, HEIGHT);
    g.font = 'bold 12px system-ui, sans-serif';
    this.inkWidth = THREE.MathUtils.clamp(g.measureText(name).width + 6, BAR + 22, WIDTH);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 3;
    g.strokeStyle = '#070e18';
    g.strokeText(name, WIDTH / 2, 9, WIDTH - 6);
    g.fillStyle = side === 'self' ? accent : '#fff';
    g.fillText(name, WIDTH / 2, 9, WIDTH - 6);

    const boxed = stature === null || stature >= 1;
    g.fillStyle = '#080f1c';
    g.fillRect(boxed ? 23 : LEFT - 2, 18, boxed ? 98 : BAR + 4, 16);
    if (boxed) g.fillRect(24, 16, 18, 20);
    g.fillStyle = '#2c3742';
    g.fillRect(LEFT, 20, BAR, 12);
    const health = g.createLinearGradient(0, 20, 0, 28);
    health.addColorStop(0, light);
    health.addColorStop(1, dark);
    g.fillStyle = health;
    g.fillRect(LEFT, 20, fill.hp, 8);
    g.fillStyle = '#e1efff';
    g.fillRect(LEFT + fill.hp, 20, fill.shield, 8);
    if (trail) {
      g.fillStyle = '#f1a253';
      g.fillRect(LEFT + fill.hp + fill.shield, 20, trail, 8);
    }
    for (const { x, major } of plateTicks(u.maxHp)) {
      g.fillStyle = major ? '#071320' : 'rgba(0,12,24,0.65)';
      g.fillRect(LEFT + x, 20, major ? 1.5 : 1, major ? 8 : 4);
    }
    if (overflow) {
      g.fillStyle = '#c7f5ff';
      g.fillRect(LEFT + BAR - overflow, 19, overflow, 2);
    }
    g.fillStyle = '#080f1c';
    g.fillRect(LEFT, 28, BAR, 1);
    g.fillStyle = '#55bcff';
    g.fillRect(LEFT, 29, fill.mana, 3);

    if (stature === null) {
      g.strokeStyle = accent;
      g.lineWidth = 1;
      g.strokeRect(25.5, 17.5, 15, 17);
      g.fillStyle = '#fff6db';
      g.fillText(String(u.level), 33, 26, 14);
    } else this.steps(stature);
    this.sprite.material.map!.needsUpdate = true;
  }

  // How many steps, in gold where the level would stand, and a mark for each
  // over the health.
  private steps(stature: number): void {
    const g = this.g;
    const parts = plateSteps(stature);
    if (parts.length === 0) return;
    g.fillStyle = '#080f1c';
    g.fillRect(LEFT - 2, 14.5, BAR + 4, 5.5);
    const gold = g.createLinearGradient(0, 15, 0, 36);
    gold.addColorStop(0, GOLD[0]);
    gold.addColorStop(1, GOLD[1]);
    for (const { x, width, filled } of parts) {
      g.fillStyle = '#4a3a1c';
      g.fillRect(LEFT + x, 15.5, width, 3.5);
      g.fillStyle = GOLD[0];
      g.fillRect(LEFT + x, 15.5, filled, 3.5);
    }
    if (stature < 1) return;
    g.fillStyle = gold;
    g.fillRect(25, 16, 16.5, 19);
    g.fillStyle = '#2b1a02';
    g.font = 'bold 16px system-ui, sans-serif';
    g.fillText(String(Math.floor(stature)), 33.3, 26.5, 15);
  }
}
