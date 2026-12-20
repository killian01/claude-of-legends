import * as THREE from 'three';
import { expect, it } from 'vitest';
import { attackWindupSeconds, RANGED_THRESHOLD } from '../src/sim/combat/auto_attack';
import { CHAMPIONS } from '../src/sim/content/champions';
import { idle, pose } from './champion_pose';

// Fenn waits for its own body. An attack has a separate clip from every spell.
for (const [id, champion] of Object.entries(CHAMPIONS)) {
  if (id === 'fenn') continue;
  it(`${id} plays five distinct gestures on measured beats`, async () => {
    const { template, visual } = await pose(id);
    const { clips, spellClips, authoredTiming: timing } = template.def;
    const gestures = new Set([clips.attack]);
    for (const key of ['Q', 'W', 'E', 'R'] as const) {
      const name = spellClips?.[key];
      expect(name).toBeTruthy();
      gestures.add(name!);
      const beat = timing?.spellRelease?.[key];
      expect(beat).toBeGreaterThan(0);
      expect(beat!).toBeLessThanOrEqual(template.clips.get(name!)!.duration + 0.001);
    }
    expect(gestures.size).toBe(5);
    expect(timing?.attackRelease).toBeGreaterThan(0);
    expect(timing!.attackRelease).toBeLessThanOrEqual(
      template.clips.get(clips.attack)!.duration + 0.001,
    );
    visual.dispose();
  });
  if (champion.base.attackRange > RANGED_THRESHOLD) continue;
  it(`${id} brings the striking surface to the edge at the attack windup`, async () => {
    const { root, visual, template, anchors } = await pose(id);
    const { attackRange, radius, attackSpeed } = champion.base;
    const time = attackWindupSeconds(attackSpeed);
    expect(template.def.strike).toBeDefined();
    visual.playAttack(time);
    for (let i = 0; i < 20; i++) visual.update(50 * time, idle);
    root.updateMatrixWorld(true);
    const point = new THREE.Vector3();
    let gap = Infinity;
    const weapon = anchors[0]?.prop;
    (weapon ?? root).traverseVisible((mesh) => {
      if (!(mesh instanceof THREE.Mesh)) return;
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        if (mesh instanceof THREE.SkinnedMesh) {
          const owner = mesh.skeleton.bones[mesh.geometry.getAttribute('skinIndex').getX(i)]!.name;
          if (!/Hand|Finger|Middle|FrontFoot/.test(owner)) continue;
        }
        root.worldToLocal(mesh.localToWorld(mesh.getVertexPosition(i, point)));
        gap = Math.min(gap, Math.hypot(point.x, point.z - attackRange - radius));
      }
    });
    expect(gap).toBeLessThan(0.05);
    visual.dispose();
  });
}
