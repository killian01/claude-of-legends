import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildMinionMesh } from '../src/render/minion_shapes';
import type { Unit } from '../src/sim/unit';

describe('lane figures', () => {
  for (const [kind, radius, attackRange] of [
    ['melee', 0.4, 1.5],
    ['caster', 0.4, 6],
    ['siege', 0.6, 4],
    ['vanguard', 0.8, 1.5],
  ] as const) {
    it(`keeps the ${kind} under its bar and batches it in one draw`, () => {
      const unit = { radius, stats: { attackRange } } as Unit;
      const figure = buildMinionMesh(unit, 0x4a7dd6);
      const body = figure.body as THREE.Mesh;
      const other = buildMinionMesh(unit, 0x4a7dd6).body as THREE.Mesh;
      expect(figure.holder.children).toEqual([body]);
      expect(body.geometry).toBe(other.geometry);
      expect(body.geometry).not.toBe((buildMinionMesh(unit, 0xdd3a3b).body as THREE.Mesh).geometry);
      expect(body.material).not.toBe(other.material);
      expect(body.userData.sharedGeo).toBe(true);
      expect(body.geometry.getAttribute('color').count).toBe(
        body.geometry.getAttribute('position').count,
      );
      expect(new THREE.Box3().setFromObject(body).max.y).toBeLessThan(figure.barY);
    });
  }
});
