// Seedwrest's Sunpith on the screen: its own body (scripts/build_sunpith.py)
// over its carrier's head or lying loose, and the edge arrow toward it while
// it is off the screen and not the viewer's own.

import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { SnapRoyale } from '../src/net/royale_wire';
import {
  CAIRN_MODEL_URL,
  CARRIED_HELD_LIFT_M,
  CARRIED_LOOSE_LIFT_M,
  CARRIED_MODELS,
  carriedModelFor,
  carriedPose,
  GILDWREATH_MODEL_URL,
  planetMaterial,
  STANDING_CROWN,
  STANDING_MODELS,
  SUNPITH_MODEL_URL,
  standingModelFor,
} from '../src/render/sunpith';
import { BOUT_KINDS } from '../src/sim/content/bouts';
import { goalTarget } from '../src/ui/bout_goal_arrow';

const publicPath = (url: string): string =>
  fileURLToPath(new URL(`../public${url}`, import.meta.url));

function gltfJson(url: string): { materials?: { name?: string }[] } {
  const buf = readFileSync(publicPath(url));
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
}

describe('the carried bodies', () => {
  it('give Seedwrest the Sunpith, Wreathfall the Gildwreath and no other kind a body', () => {
    expect(carriedModelFor('seedwrest')).toBe(SUNPITH_MODEL_URL);
    expect(carriedModelFor('wreathfall')).toBe(GILDWREATH_MODEL_URL);
    expect(Object.keys(CARRIED_MODELS).sort()).toEqual(['seedwrest', 'wreathfall']);
    expect(carriedModelFor('starglean')).toBeNull();
    expect(carriedModelFor(null)).toBeNull();
    expect(carriedModelFor('toString')).toBeNull();
  });

  it('name real bout kinds and ship light, credited files under a megabyte', () => {
    const ids = new Set(BOUT_KINDS.map((k) => k.id));
    const credits = readFileSync(fileURLToPath(new URL('../CREDITS.md', import.meta.url)), 'utf8');
    for (const [kind, url] of Object.entries(CARRIED_MODELS)) {
      expect(ids.has(kind)).toBe(true);
      expect(statSync(publicPath(url)).size).toBeLessThan(1024 * 1024);
      const file = url.split('/').at(-1)!;
      expect(credits).toContain(`\`${file}\``);
      const names = (gltfJson(url).materials ?? []).map((m) => m.name ?? '');
      // A glow the loader draws unlit, and a lit husk around it.
      expect(names.some((n) => n.startsWith('light'))).toBe(true);
      expect(names.some((n) => !n.startsWith('light'))).toBe(true);
    }
  });

  it('give Cairnhold the cairn standing at each circle, credited, light, its crown named', () => {
    expect(standingModelFor('cairnhold')).toBe(CAIRN_MODEL_URL);
    expect(standingModelFor('emberstray')).toBeNull();
    expect(standingModelFor(null)).toBeNull();
    const ids = new Set(BOUT_KINDS.map((k) => k.id));
    const credits = readFileSync(fileURLToPath(new URL('../CREDITS.md', import.meta.url)), 'utf8');
    for (const [kind, url] of Object.entries(STANDING_MODELS)) {
      expect(ids.has(kind)).toBe(true);
      expect(statSync(publicPath(url)).size).toBeLessThan(1024 * 1024);
      expect(credits).toContain(`\`${url.split('/').at(-1)!}\``);
      const names = (gltfJson(url).materials ?? []).map((m) => m.name ?? '');
      expect(names).toContain(STANDING_CROWN);
      expect(names.some((n) => !n.startsWith('light'))).toBe(true);
    }
  });

  it('turn light materials unlit and the rest lit, keeping the color', () => {
    const glow = new THREE.MeshStandardMaterial({ color: 0xffcc44, name: 'light' });
    const husk = new THREE.MeshStandardMaterial({ color: 0x553311, name: 'husk' });
    const a = planetMaterial(glow);
    const b = planetMaterial(husk);
    expect(a).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect((a as THREE.MeshBasicMaterial).color.getHex()).toBe(0xffcc44);
    expect(b).toBeInstanceOf(THREE.MeshLambertMaterial);
    expect((b as THREE.MeshLambertMaterial).color.getHex()).toBe(0x553311);
  });

  it('stand over the carrier and bob low when loose', () => {
    for (const t of [0, 400, 1300, 9000]) {
      const held = carriedPose(true, t);
      const loose = carriedPose(false, t);
      expect(Math.abs(held.lift - CARRIED_HELD_LIFT_M)).toBeLessThanOrEqual(0.12);
      expect(Math.abs(loose.lift - CARRIED_LOOSE_LIFT_M)).toBeLessThanOrEqual(0.12);
      expect(loose.lift).toBeGreaterThan(0.2);
      expect(held.spin).toBeGreaterThanOrEqual(0);
      expect(held.spin).toBeLessThan(2 * Math.PI);
    }
  });
});

const AT = { x: 3, y: 79, z: -4 };
function view(goals: unknown[], st: SnapRoyale['st'] = 'play') {
  return { st, tf: { c: 0, pl: 1, bc: 0, g: goals } } as unknown as SnapRoyale;
}
const carrier = (holder: number | null) => ['carrier', AT.x, AT.y, AT.z, 2.5, holder];

describe('the arrow to the carried goal', () => {
  it('points at the Sunpith lying loose', () => {
    expect(goalTarget(view([carrier(null)]), 7)).toEqual({ key: 'goal', kind: 'goal', at: AT });
  });

  it('points at another champion carrying it', () => {
    expect(goalTarget(view([carrier(12)]), 7)?.at).toEqual(AT);
  });

  it('stays away while the viewer carries it, outside play, and outside a bout', () => {
    expect(goalTarget(view([carrier(7)]), 7)).toBeNull();
    expect(goalTarget(view([carrier(null)], 'drop'), 7)).toBeNull();
    expect(goalTarget({ st: 'play' } as SnapRoyale, 7)).toBeNull();
    expect(goalTarget(null, 7)).toBeNull();
  });

  it('keeps away from a target', () => {
    expect(goalTarget(view([['target', AT.x, AT.y, AT.z, 9, null]]), 7)).toBeNull();
  });
});

describe('the arrow to a circle goal', () => {
  const near = { x: 1, y: 79, z: 1 };
  const far = { x: 30, y: 70, z: 30 };
  const circle = (p: { x: number; y: number; z: number }, holder: number | null) => [
    'circle',
    p.x,
    p.y,
    p.z,
    4.5,
    holder,
  ];

  it('points at the nearest circle the viewer does not hold', () => {
    const goals = [circle(far, null), circle(near, 12)];
    expect(goalTarget(view(goals), 7, { x: 0, y: 80, z: 0 })?.at).toEqual(near);
    expect(
      goalTarget(view([circle(near, 7), circle(far, 12)]), 7, { x: 0, y: 80, z: 0 })?.at,
    ).toEqual(far);
  });

  it('stays away when the viewer holds every circle, and puts a carried goal first', () => {
    expect(goalTarget(view([circle(near, 7), circle(far, 7)]), 7, near)).toBeNull();
    expect(goalTarget(view([circle(near, null), carrier(12)]), 7, near)?.at).toEqual(AT);
  });
});
