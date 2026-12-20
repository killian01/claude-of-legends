import type { SkinnedMesh } from 'three';
import { expect, it } from 'vitest';
import { pose } from './champion_pose';

// Each painted triangle moves under one rigid transform. A blend at
// a cuff or collar would invalidate the rigid section check in Blender.
for (const [id, parts] of [
  [
    'maera',
    { Mantle: ['Torso'], BodyPaint: ['Body1', 'FinL', 'FinR', 'Wing4L', 'Wing4R', 'Pearl'] },
  ],
  [
    'rhoka',
    {
      Mantle: ['Neck'],
      BodyPaint: ['Tail5', 'FrontFootL', 'FrontFootR', 'BackFootL', 'BackFootR'],
    },
  ],
  ['ostrand', { Mantle: ['Cape'], BodyPaint: ['handslotr', 'handslotl', 'footr', 'footl'] }],
  [
    'nisk',
    { Mantle: ['CuffR', 'CuffL'], BodyPaint: ['ArmR_end', 'ArmL_end', 'LegR_end', 'LegL_end'] },
  ],
] as const) {
  it(`${id} keeps each painted piece on its own joint on both distances`, async () => {
    const { template, rig } = await pose(id);
    expect(template.def.lite).toBeUndefined();
    if (id === 'rhoka') expect(rig.getObjectByName('Talon')?.parent?.name).toBe('FrontFootR');
    for (const clip of template.clips.values()) {
      expect(clip.tracks.some((t) => t.name.endsWith('.scale'))).toBe(false);
    }
    for (const [name, owners] of Object.entries(parts)) {
      const { geometry, skeleton } = rig.getObjectByName(name) as SkinnedMesh;
      const joints = geometry.getAttribute('skinIndex');
      const weights = geometry.getAttribute('skinWeight');
      const index = geometry.index!;
      const used = new Set<string>();
      let split = 0;
      for (let f = 0; f < index.count; f += 3) {
        const owner = joints.getX(index.getX(f));
        used.add(skeleton.bones[owner]!.name);
        for (let i = 0; i < 3; i++) {
          const v = index.getX(f + i);
          if (
            joints.getX(v) !== owner ||
            weights.getX(v) !== 1 ||
            weights.getY(v) + weights.getZ(v) + weights.getW(v) !== 0
          )
            split++;
        }
      }
      expect(split).toBe(0);
      for (const joint of owners) expect(used.has(joint), joint).toBe(true);
    }
  });
}
