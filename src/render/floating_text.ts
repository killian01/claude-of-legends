// Floating combat text: short-lived rising sprites (damage numbers, gold
// popups) rendered from small canvas textures. Pure presentation.

import * as THREE from 'three';
import type { GroundHeight } from './terrain';

interface Entry {
  sprite: THREE.Sprite;
  bornAt: number;
  baseY: number;
  baseX: number;
  baseZ: number;
  slot: number;
  scale: number;
}

const LIFETIME_MS = 900;
const MAX_ACTIVE = 48;
// Cap the grey, third-party numbers before they crowd out personal hits.
const BACKGROUND_LIMIT = 16;
const SIDES = [0, -1, 1] as const;

// Two rows of three around the impact. Once a number has risen clear,
// reuse its place even if it is still fading out.
function freeSlot(entries: readonly Entry[], x: number, z: number, now: number): number {
  let occupied = 0;
  let oldest = 0;
  for (let index = entries.length - 1; index >= 0; index--) {
    const entry = entries[index]!;
    if (now - entry.bornAt >= 350) break;
    if (Math.abs(entry.baseX - x) > 1.5 || Math.abs(entry.baseZ - z) > 1.5) continue;
    occupied |= 1 << entry.slot;
    oldest = entry.slot;
  }
  for (let slot = 0; slot < 2 * SIDES.length; slot++) {
    if (!(occupied & (1 << slot))) return slot;
  }
  return oldest;
}

function drawLabel(canvas: HTMLCanvasElement, text: string, color: string, fontPx: number) {
  const g = canvas.getContext('2d');
  if (!g) return false;
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.font = `bold ${fontPx}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.strokeStyle = 'rgba(0, 0, 0, 0.9)';
  g.lineWidth = 6;
  g.strokeText(text, canvas.width / 2, 24);
  g.fillStyle = color;
  g.fillText(text, canvas.width / 2, 24);
  return true;
}

export function makeTextSprite(
  text: string,
  color: string,
  scale = 1,
  widthPx = 128,
  fontPx = 30,
): THREE.Sprite | null {
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = 48;
  if (!drawLabel(canvas, text, color, fontPx)) return null;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set((widthPx / 40) * scale, 1.2 * scale, 1);
  return sprite;
}

export class FloatingText {
  private readonly scene: THREE.Scene;
  private readonly entries: Entry[] = [];
  private readonly pool: THREE.Sprite[] = [];

  constructor(
    scene: THREE.Scene,
    private readonly groundHeight?: GroundHeight,
  ) {
    this.scene = scene;
  }

  spawnAmbient(amount: number, x: number, y: number, z: number): void {
    if (this.entries.length >= BACKGROUND_LIMIT) return;
    this.spawn(`-${Math.round(amount)}`, '#ded7c8', x, y, z, 0.7);
  }

  spawn(text: string, color: string, x: number, y: number, z: number, scale = 1): void {
    if (this.entries.length >= MAX_ACTIVE) return;
    y += this.groundHeight?.(x, z) ?? 0;
    let sprite = this.pool.pop();
    if (sprite) {
      const texture = sprite.material.map!;
      if (!drawLabel(texture.image as HTMLCanvasElement, text, color, 30)) {
        this.pool.push(sprite);
        return;
      }
      texture.needsUpdate = true;
      sprite.material.opacity = 1;
      sprite.center.set(0.5, 0.5);
      sprite.scale.set(3.2 * scale, 1.2 * scale, 1);
    } else {
      const made = makeTextSprite(text, color, scale);
      if (!made) return;
      sprite = made;
    }
    const bornAt = performance.now();
    sprite.position.set(x, y, z);
    sprite.renderOrder = 7;
    this.scene.add(sprite);
    this.entries.push({
      sprite,
      bornAt,
      baseY: y,
      baseX: x,
      baseZ: z,
      slot: freeSlot(this.entries, x, z, bornAt),
      scale,
    });
  }

  dispose(): void {
    for (const { sprite } of this.entries) {
      this.scene.remove(sprite);
      this.pool.push(sprite);
    }
    for (const sprite of this.pool) {
      sprite.material.map?.dispose();
      sprite.material.dispose();
    }
    this.entries.length = 0;
    this.pool.length = 0;
  }

  // The planet's chart moved (vfx/chart_shift.ts): every number carried
  // with the spot it rose from.
  rechart(map: (x: number, z: number) => { x: number; z: number }): void {
    for (const e of this.entries) {
      const q = map(e.baseX, e.baseZ);
      e.baseX = q.x;
      e.baseZ = q.z;
    }
  }

  update(now: number, viewScale = 1): void {
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i]!;
      const age = Math.max(0, now - e.bornAt) / LIFETIME_MS;
      if (age >= 1) {
        this.scene.remove(e.sprite);
        this.pool.push(e.sprite);
        this.entries.splice(i, 1);
        continue;
      }
      // Move sideways in the camera plane so turning the globe cannot
      // turn the gap between two labels into a depth difference.
      const rise = 1 - (1 - age) * (1 - age);
      const side = SIDES[e.slot % SIDES.length]!;
      const row = Math.floor(e.slot / SIDES.length);
      const size = e.scale * viewScale;
      e.sprite.scale.set(3.2 * size, 1.2 * size, 1);
      e.sprite.center.set(0.5 - (side * (0.76 + 0.18 * rise)) / e.scale, -0.05 - row / e.scale);
      e.sprite.position.set(e.baseX, e.baseY + rise * 2.4, e.baseZ);
      e.sprite.material.opacity = 1 - Math.max(0, (age - 0.35) / 0.65) ** 2;
    }
  }
}
