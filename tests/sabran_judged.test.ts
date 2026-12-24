// One measure for each fault the judges found in Sabran's body (round 3), so none comes back.
// Distances are in game units: the body stands 4.65 of them, so 1 is about 39 cm.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SABRAN_VISUAL as def } from '../src/render/champions/sabran';
import { sabranPose } from './sabran_pose';

const SKIRT =
  /_(Coat|Pleat|Rags|Seam|CoatBack|PleatBack|RagsFront|RagsInside|RagsEdge|RagsFold|CoatFold|PleatFold)$/;

async function stage(lite = false) {
  const actor = await sabranPose(lite);
  const { template, rig, root, point } = actor;
  const mixer = new THREE.AnimationMixer(rig);
  const body = rig.getObjectByName('Sexton') as THREE.SkinnedMesh;
  const names = body.skeleton.bones.map((b) => b.name);
  const joints = body.geometry.getAttribute('skinIndex');
  const weights = body.geometry.getAttribute('skinWeight');
  const mains = Array.from({ length: joints.count }, (_, i) => {
    let k = 0;
    for (let j = 1; j < 4; j++) if (weights.getComponent(i, j) > weights.getComponent(i, k)) k = j;
    return names[joints.getComponent(i, k)]!;
  });
  return {
    ...actor,
    body,
    mains,
    // The clip itself at a frame of its 24 a second, without the game's blends.
    at(clip: string, frame: number) {
      mixer.stopAllAction();
      const action = mixer.clipAction(template.clips.get(clip)!);
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      mixer.setTime(frame / 24);
      root.updateMatrixWorld(true);
    },
    gap: (a: string, b: string) => point(a).distanceTo(point(b)),
    // How far the lantern leans forward of the shoe, in degrees; negative is behind.
    pitch() {
      const v = point('GraveGlass').sub(point('Rod', 0, -0.655));
      return THREE.MathUtils.radToDeg(Math.atan2(v.z, v.y));
    },
    heights(match: RegExp) {
      const v = new THREE.Vector3();
      const out: number[] = [];
      mains.forEach((name, i) => {
        if (match.test(name))
          out.push(body.getVertexPosition(i, v).applyMatrix4(body.matrixWorld).y);
      });
      return out.sort((a, b) => a - b);
    },
  };
}

describe('the lantern', () => {
  it('burns pale blue with a near white heart', () => {
    const glow = new THREE.Color().setHex(def.baseGlow!.GraveGlass!, THREE.SRGBColorSpace);
    const srgb = glow.clone().convertLinearToSRGB();
    expect(srgb.b).toBeGreaterThan(0.95);
    expect(srgb.g).toBeGreaterThan(0.75);
    expect(srgb.r).toBeGreaterThan(0.5);
    expect(srgb.b).toBeGreaterThan(srgb.r);
  });

  it('is a full body in its cage, as wide from the side as from the front', async () => {
    const { rig } = await stage();
    const glass = (rig.getObjectByName('GraveGlass') as THREE.Mesh).geometry;
    glass.computeBoundingBox();
    const size = glass
      .boundingBox!.getSize(new THREE.Vector3())
      .toArray()
      .sort((a, b) => a - b);
    expect(size[0]!).toBeGreaterThan(0.065);
    expect(size[1]! / size[0]!).toBeLessThan(1.2);
  });
});

describe('the lantern from the match camera', () => {
  it('shows its crystal to a camera high above, through the open crown', async () => {
    const actor = await stage();
    actor.at('Idle', 0);
    const glass = actor.rig.getObjectByName('GraveGlass') as THREE.Mesh;
    const box = new THREE.Box3().setFromObject(glass);
    const centre = box.getCenter(new THREE.Vector3());
    const from = new THREE.Vector3(0, 0.82, 0.57).normalize();
    const rod = ['SoundingRod', 'GraveGlass'].map((n) => actor.rig.getObjectByName(n)!);
    // Points over the upper half of the crystal, each looked at from the match's side.
    let lit = 0;
    let all = 0;
    for (let x = -0.06; x <= 0.061; x += 0.02)
      for (let drop = 0.08; drop <= 0.24; drop += 0.02) {
        const aim = new THREE.Vector3(centre.x + x, box.max.y - drop, centre.z);
        const ray = new THREE.Raycaster(
          aim.clone().addScaledVector(from, 4),
          from.clone().negate(),
        );
        all++;
        if (ray.intersectObjects(rod, true)[0]?.object.name === 'GraveGlass') lit++;
      }
    expect(lit / all).toBeGreaterThan(0.5);
  });
});

describe('the arm and the cloth', () => {
  it.each([false, true])(
    'draws one sleeve that only narrows to the cuff, lite %s',
    async (lite) => {
      const { body, mains } = await stage(lite);
      const position = body.geometry.getAttribute('position');
      const arm = mains.flatMap((name, i) =>
        /^L_(Upper|UpperTwist|Fore|ForeTwist)$/.test(name)
          ? [new THREE.Vector3().fromBufferAttribute(position, i)]
          : [],
      );
      const radius = (x: number) => {
        const slab = arm.filter((p) => Math.abs(p.x - x) < 0.016);
        const y = slab.reduce((s, p) => s + p.y, 0) / slab.length;
        const z = slab.reduce((s, p) => s + p.z, 0) / slab.length;
        const all = slab.map((p) => Math.hypot(p.y - y, p.z - z)).sort((a, b) => a - b);
        return all[all.length >> 1]!;
      };
      const along = [0.17, 0.2, 0.23, 0.26, 0.29, 0.32].map(radius);
      for (let i = 1; i < along.length; i++)
        expect(along[i]!, `station ${i}`).toBeLessThan(along[i - 1]! + 0.003);
    },
  );

  it('lays the robe down with its wearer, no higher than a hand over the legs', async () => {
    const actor = await stage();
    actor.at('Idle', 0);
    const standing = actor.heights(SKIRT).at(-1)!;
    actor.at('Death', 32);
    const fallen = actor.heights(SKIRT);
    const knees = Math.max(actor.point('L_Shin').y, actor.point('R_Shin').y);
    expect(fallen.at(-1)!).toBeLessThan(standing * 0.45);
    expect(fallen.at(-1)!).toBeLessThan(knees + 0.45);
    expect(fallen[0]!).toBeGreaterThan(-0.02);
  });

  it.each([
    ['Cast_E', 8],
    ['Knock_3', 3],
    ['Cast_R', 16],
  ])('drops the front of the robe from the knee in %s, not out past it', async (clip, frame) => {
    const actor = await stage();
    actor.at(clip, frame);
    const knee = Math.max(actor.point('L_Shin').z, actor.point('R_Shin').z);
    const v = new THREE.Vector3();
    let reach = Number.NEGATIVE_INFINITY;
    actor.mains.forEach((name, i) => {
      if (!/_RagsFront$/.test(name)) return;
      actor.body.getVertexPosition(i, v).applyMatrix4(actor.body.matrixWorld);
      reach = Math.max(reach, v.z - knee);
    });
    // The judges saw it thrown out as a flat wing: 0.35 is a hand past the knee.
    expect(reach).toBeLessThan(0.35);
  });

  it.each([
    ['Cast_E', 8],
    ['Cast_Q', 7],
    ['Knock_3', 3],
    ['Hit', 3],
  ])('lets the back of the robe hang from a bent wearer in %s', async (clip, frame) => {
    const actor = await stage();
    actor.at(clip, frame);
    for (const side of ['L_', 'R_']) {
      // The hem bone's own lean from where it was made: trousers would follow the shin.
      const bone = actor.rig.getObjectByName(`${side}PleatBack`)!;
      const q = bone.getWorldQuaternion(new THREE.Quaternion());
      const rest =
        actor.body.skeleton.boneInverses[actor.body.skeleton.bones.indexOf(bone as THREE.Bone)]!;
      const made = new THREE.Quaternion().setFromRotationMatrix(rest.clone().invert());
      const down = new THREE.Vector3(0, -1, 0).applyQuaternion(q.multiply(made.invert()));
      expect(THREE.MathUtils.radToDeg(down.angleTo(new THREE.Vector3(0, -1, 0)))).toBeLessThan(42);
    }
  });
});

describe('the hands on the staff', () => {
  it.each([
    ['Cast_Q', 7],
    ['Cast_Q', 10],
    ['Cast_R', 14],
    ['Cast_R', 19],
    ['Knock_3', 5],
    ['Cast_W', 6],
  ])('closes the left hand round the shaft in %s at frame %i', async (clip, frame) => {
    const actor = await stage();
    actor.at(clip, frame);
    const shaft = new THREE.Line3(actor.point('Rod', 0, -0.655), actor.point('GraveGlass'));
    for (let i = 0; i < 5; i++) {
      const tip = actor.point(`L_Tip${i}`);
      const near = shaft.closestPointToPoint(tip, true, new THREE.Vector3());
      expect(near.distanceTo(tip), `finger ${i}`).toBeLessThan(0.13);
    }
  });

  it('holds the staff as a lever in the third spell, the lantern out ahead', async () => {
    const actor = await stage();
    for (const frame of [6, 7, 8]) {
      actor.at('Cast_W', frame);
      expect(actor.gap('L_Hand', 'R_Hand')).toBeGreaterThan(1.03);
      expect(actor.point('L_Hand').z).toBeGreaterThan(actor.point('R_Hand').z + 0.4);
      expect(actor.point('GraveGlass').z).toBeGreaterThan(actor.point('L_Hand').z + 0.9);
    }
  });

  it('winds the basic blow up behind the shoulder and lands it with the hands apart', async () => {
    const actor = await stage();
    actor.at('Attack', 0);
    const ready = actor.point('Chest').x;
    for (const frame of [3, 4, 5]) {
      actor.at('Attack', frame);
      expect(actor.pitch()).toBeLessThan(-34);
      expect(actor.point('GraveGlass').z).toBeLessThan(actor.point('R_Hand').z - 0.5);
      // The weight goes to the back foot.
      expect(actor.point('Chest').x).toBeGreaterThan(ready + 0.2);
    }
    actor.at('Attack', 8);
    expect(actor.gap('L_Hand', 'R_Hand')).toBeGreaterThan(1.03);
    expect(actor.pitch()).toBeGreaterThan(80);
    actor.at('Attack', 10);
    expect(actor.pitch()).toBeGreaterThan(95);
  });
});

describe('the gestures', () => {
  it('strikes the second knock further out than the first, the free arm across', async () => {
    const actor = await stage();
    const landing = (clip: string) => {
      actor.at(clip, 2);
      return { shoe: actor.point('Rod', 0, -0.655), free: actor.point('L_Hand') };
    };
    const first = landing('Knock');
    const second = landing('Knock_2');
    expect(second.shoe.x).toBeLessThan(first.shoe.x - 0.35);
    expect(second.shoe.z).toBeGreaterThan(first.shoe.z + 0.3);
    expect(second.free.x).toBeLessThan(first.free.x - 0.5);
  });

  it('swings the free arm behind the hip as well as ahead of it', async () => {
    const actor = await stage();
    const reach = (frame: number) => {
      actor.at('Walk', frame);
      return actor.point('L_Hand').z - actor.point('Pelvis').z;
    };
    expect(reach(0)).toBeLessThan(-0.45);
    expect(reach(12)).toBeGreaterThan(0.45);
  });

  it('breathes, shifts its weight and looks about while it waits', async () => {
    const actor = await stage();
    const yaw: number[] = [];
    const hips: number[] = [];
    for (let frame = 0; frame <= 72; frame += 3) {
      actor.at('Idle', frame);
      const q = actor.rig.getObjectByName('Head')!.getWorldQuaternion(new THREE.Quaternion());
      const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      yaw.push(THREE.MathUtils.radToDeg(Math.atan2(ahead.x, ahead.z)));
      hips.push(actor.point('Pelvis').x);
    }
    // The judges asked for a turn of 8 to 10 degrees.
    expect(Math.max(...yaw) - Math.min(...yaw)).toBeGreaterThan(8);
    expect(Math.max(...hips) - Math.min(...hips)).toBeGreaterThan(0.02 * def.height);
  });

  it('takes the staff down from the frame the fingers part, never standing alone', async () => {
    const actor = await stage();
    let last = Number.POSITIVE_INFINITY;
    let speed = 0;
    for (let frame = 6; frame <= 18; frame += 2) {
      actor.at('Death', frame);
      const height = actor.point('GraveGlass').y;
      expect(height, `frame ${frame}`).toBeLessThan(last);
      // It gathers speed over the first half of the fall.
      if (frame > 8 && frame <= 14) expect(last - height).toBeGreaterThan(speed);
      speed = last === Number.POSITIVE_INFINITY ? 0 : last - height;
      last = height;
    }
  });
});
