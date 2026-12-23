import * as THREE from 'three';
import type { Unit } from '../sim/unit';
import { campBarWidth } from './camp_shapes';
import { plateScale } from './champion_plate';
import { DamageTrail, objectiveColor } from './health_bar';

const TRACK = 88;
const WIDTH = TRACK + 8;
const HEIGHT = 18;

export function objectiveFace(hp: number, maxHp: number, trailEdge: number, epic = false) {
  const fill = maxHp > 0 && hp > 0 ? Math.max(1, Math.round(TRACK * Math.min(1, hp / maxHp))) : 0;
  return {
    fill,
    trail: Math.max(0, Math.round(TRACK * Math.min(1, trailEdge)) - fill),
    critical: epic && hp > 0 && hp <= maxHp * 0.25,
    segments: epic ? 4 : Math.max(1, Math.min(12, Math.round(maxHp / 300))),
    label: hp > 0 && hp < maxHp ? String(Math.ceil(hp)) : '',
  };
}

export function waveColor(allied: boolean, hp: number, armor: number, attack: number): number {
  if (allied) return 0x5f96e8;
  return attack > 0 && hp <= attack * (100 / (100 + Math.max(0, armor))) ? 0xffd94a : 0xe0574a;
}

export interface UnitBar {
  resize?(height: number): void;
  update(
    unit: Readonly<Unit>,
    visible: boolean,
    now: number,
    allied: boolean,
    attack: number,
  ): void;
}

// Keep the numerous small bars free of per-unit textures. Both sprites
// face the camera with the same center, even while the holder turns.
function smallBar(holder: THREE.Group, unit: Readonly<Unit>, barY: number): UnitBar {
  const camp = unit.kind === 'camp';
  // One of the dead: a thin short line, so a whole pack leaves its summoner
  // readable.
  const wight = unit.kind === 'wight';
  const width = camp ? campBarWidth(unit) : wight ? 0.7 : Math.min(2.2, 1.2 + unit.maxHp / 900);
  const back = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x08111f, depthWrite: false }));
  const fill = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false }));
  if (camp) fill.material.color.set(objectiveColor(unit, false));
  back.position.y = fill.position.y = barY;
  back.scale.set(width + (wight ? 0.08 : 0.14), wight ? 0.13 : 0.34, 1);
  fill.scale.set(width, wight ? 0.08 : 0.24, 1);
  fill.renderOrder = 1;
  holder.add(back, fill);
  return {
    update(current, visible, _now, allied, attack) {
      back.visible = fill.visible = visible && (camp || current.hp < current.maxHp - 1);
      if (!fill.visible) return;
      fill.scale.x = Math.max(0.07, width * Math.min(1, current.hp / current.maxHp));
      fill.center.x = width / (2 * fill.scale.x);
      if (!camp)
        fill.material.color.set(waveColor(allied, current.hp, current.stats.armor, attack));
    },
  };
}

// One texture holds the frame, divisions, damage and count. A change to
// the count repaints the existing canvas without replacing its material.
export function buildUnitBar(
  holder: THREE.Group,
  unit: Readonly<Unit>,
  barY: number,
  height: number,
): UnitBar {
  if (unit.kind === 'minion' || unit.kind === 'camp' || unit.kind === 'wight') {
    return smallBar(holder, unit, barY);
  }
  const epic = unit.kind === 'warden' || unit.kind === 'creature';
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * 2;
  canvas.height = HEIGHT * 2;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Objective bar needs a 2D context');
  context.scale(2, 2);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = THREE.LinearFilter;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  sprite.position.y = barY;
  sprite.renderOrder = 2;
  holder.add(sprite);
  const resize = (viewHeight: number) => {
    const scale = plateScale(viewHeight) / (unit.kind === 'post' ? 32 : epic ? 21 : 24);
    sprite.scale.set(WIDTH * scale, HEIGHT * scale, 1);
  };
  resize(height);
  const damage = new DamageTrail();
  let last: ReturnType<typeof objectiveFace> | undefined;
  let lastColor = '';
  return {
    resize,
    update(current, visible, now, allied) {
      sprite.visible = visible;
      if (!visible) {
        damage.reset();
        return;
      }
      const face = objectiveFace(current.hp, current.maxHp, damage.update(current, now), epic);
      const color = objectiveColor(current, allied);
      if (
        last &&
        color === lastColor &&
        face.critical === last.critical &&
        face.label === last.label &&
        face.fill === last.fill &&
        face.trail === last.trail &&
        face.segments === last.segments
      )
        return;
      last = face;
      lastColor = color;
      drawObjective(context, face, color);
      map.needsUpdate = true;
    },
  };
}

function drawObjective(
  context: CanvasRenderingContext2D,
  face: ReturnType<typeof objectiveFace>,
  color: string,
): void {
  context.clearRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = '#070e18';
  context.fillRect(0, 1, WIDTH, HEIGHT - 2);
  context.fillRect(1, 0, WIDTH - 2, HEIGHT);
  // A solid frame and corner brackets mark the last quarter even with
  // flashes disabled. Keep the aspect colour and exact HP unobstructed.
  context.strokeStyle = face.critical ? '#ffdb83' : '#bfa375';
  context.lineWidth = face.critical ? 2 : 1;
  context.strokeRect(1.5, 1.5, WIDTH - 3, HEIGHT - 3);
  context.fillStyle = '#202b38';
  context.fillRect(4, 3, TRACK, 12);
  context.fillStyle = color;
  context.fillRect(4, 3, face.fill, 12);
  context.fillStyle = '#ffa946';
  context.fillRect(4 + face.fill, 3, face.trail, 12);
  const shine = context.createLinearGradient(0, 3, 0, 15);
  shine.addColorStop(0, '#ffffff63');
  shine.addColorStop(0.3, '#ffffff00');
  shine.addColorStop(1, '#000b2466');
  context.fillStyle = shine;
  context.fillRect(4, 3, face.fill + face.trail, 12);
  context.fillStyle = '#051225b0';
  for (let index = 1; index < face.segments; index++) {
    context.fillRect(4 + Math.round((TRACK * index) / face.segments), 3, 1, 5);
  }
  if (face.critical) {
    context.fillStyle = '#ffdb83';
    for (const x of [0, WIDTH - 3]) context.fillRect(x, 5, 3, 8);
  }
  if (!face.label) return;
  context.font = 'bold 12px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineJoin = 'round';
  context.lineWidth = 3;
  context.strokeStyle = '#07111c';
  context.strokeText(face.label, WIDTH / 2, HEIGHT / 2);
  context.fillStyle = '#fffae9';
  context.fillText(face.label, WIDTH / 2, HEIGHT / 2);
}
