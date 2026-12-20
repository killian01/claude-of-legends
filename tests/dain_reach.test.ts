import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { BodyRung, soleSkinnedMesh } from '../src/render/champions/body_rung';
import { strikePoint } from '../src/render/champions/heavy_melee';
import { attackWindupSeconds } from '../src/sim/combat/auto_attack';
import { DAIN } from '../src/sim/content/champions/dain';
import { FAVOR_MAX_STACKS } from '../src/sim/content/rings';
import { INVENTORY_SLOTS } from '../src/sim/sim';
import { recalcChampion } from '../src/sim/stats';
import { createChampion } from '../src/sim/unit';
import { idle, pose } from './champion_pose';

const geared = createChampion(1, 0, { x: 0, z: 0 }, DAIN);
geared.items = Array(INVENTORY_SLOTS).fill('skyshear');
geared.favors = { ...geared.favors, tempo: FAVOR_MAX_STACKS };
recalcChampion(geared);

for (const speed of [DAIN.base.attackSpeed, geared.stats.attackSpeed]) {
  for (const moving of [false, true]) {
    it(`Dain reaches and flashes on the fist at ${speed} attacks per second, moving ${moving}`, async () => {
      const scene = new T.Group();
      scene.scale.z = -1;
      const { visual, rig, root, template } = await pose('dain', scene);
      root.position.set(6, 1, 7);
      root.rotation.y = 0.83;
      const state = { ...idle, moving, speed: DAIN.base.moveSpeed };
      const point = (name: string) =>
        root.worldToLocal(rig.getObjectByName(name)!.getWorldPosition(new T.Vector3()));
      function body() {
        const hip = point('Hip'),
          shoulders = point('L_Upperarm').sub(point('R_Upperarm'));
        return {
          hip,
          lean: point('Spine02').z - hip.z,
          yaw: Math.atan2(-shoulders.z, shoulders.x),
        };
      }
      const start = body();
      visual.update(216, state);
      const windup = attackWindupSeconds(speed);
      const mesh = soleSkinnedMesh(rig)!;
      const lite = await new GLTFLoader().loadAsync(template.def.lite!);
      const rung = new BodyRung();
      rung.pair(mesh.geometry, soleSkinnedMesh(lite.scene)!.geometry);
      for (const charged of [false, true]) {
        if (charged) {
          visual.playCast('E');
          visual.update(100, state);
        }
        visual.playAttack(windup);
        for (let i = 0; i < 20; i++) visual.update(50 * windup, state);
        scene.updateMatrixWorld(true);
        const beat = body();
        expect(beat.hip.z - start.hip.z).toBeGreaterThan(0.55);
        expect(beat.lean - start.lean).toBeGreaterThan(0.13);
        expect(beat.yaw - start.yaw).toBeLessThan(-0.9);
        const flash = strikePoint('dain', root, visual)!;
        root.worldToLocal(scene.localToWorld(flash));
        const edge = DAIN.base.attackRange + DAIN.base.radius;
        for (const light of [false, true]) {
          rung.lite = light;
          rung.apply(rig);
          let gap = Infinity,
            contact = Infinity;
          const v = new T.Vector3();
          const owners = mesh.geometry.getAttribute('skinIndex');
          for (let i = 0; i < owners.count; i++) {
            if (!mesh.skeleton.bones[owners.getX(i)]!.name.startsWith('L_Hand')) continue;
            root.worldToLocal(mesh.localToWorld(mesh.getVertexPosition(i, v)));
            gap = Math.min(gap, Math.hypot(v.x, v.z - edge));
            contact = Math.min(contact, flash.distanceTo(v));
          }
          expect(gap).toBeLessThan(0.05);
          expect(contact).toBeLessThan(0.05);
        }
        visual.update(850, state);
      }
      visual.dispose();
    });
  }
}
