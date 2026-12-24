import * as THREE from 'three';
import { expect } from 'vitest';
import { pose } from './champion_pose';

// Follow the actual sole vertices, including the returning toes. An ankle
// pivot above ground can still leave the front half of the boot buried.
// `kneels`: the clip in which knees and hem take the floor from the boots, so
// the whole body is followed there.
export async function boots(id: string, vault?: string, kneels?: string) {
  const { rig, template } = await pose(id);
  const mixer = new THREE.AnimationMixer(rig);
  const mesh = rig.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh;
  const position = mesh.geometry.getAttribute('position');
  const point = new THREE.Vector3();
  const sole = Array.from({ length: position.count }, (_, i) => i).filter(
    (i) => position.getY(i) < 0.022,
  );
  expect(sole.length).toBeGreaterThan(10);
  const whole = Array.from({ length: position.count }, (_, i) => i);
  const loops = new Set([
    template.def.clips.idle,
    template.def.clips.run,
    template.def.armedRun,
    template.def.clips.windup,
  ]);
  for (const clip of template.clips.values()) {
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1).play();
    action.clampWhenFinished = true;
    let peak = 0;
    const times = Array.from(new Set(clip.tracks.flatMap((track) => Array.from(track.times)))).sort(
      (a, b) => a - b,
    );
    for (const time of times) {
      mixer.setTime(time);
      rig.updateMatrixWorld(true);
      let floor = Infinity;
      for (const i of clip.name === kneels ? whole : sole)
        floor = Math.min(floor, mesh.localToWorld(mesh.getVertexPosition(i, point)).y);
      expect(floor, clip.name).toBeGreaterThan(-0.001);
      peak = Math.max(peak, floor);
    }
    if (clip.name === vault) expect(peak).toBeGreaterThan(0.3);
    else expect(peak, clip.name).toBeLessThan(0.015);
    if (loops.has(clip.name)) {
      for (const track of clip.tracks) {
        const size = track.getValueSize();
        const a = track.values.slice(0, size);
        const b = track.values.slice(-size);
        if (size === 4)
          expect(
            Math.abs(new THREE.Quaternion().fromArray(a).dot(new THREE.Quaternion().fromArray(b))),
          ).toBeCloseTo(1, 4);
        else for (let j = 0; j < size; j++) expect(a[j]).toBeCloseTo(b[j]!, 4);
      }
    }
    action.stop();
  }
}
