import * as T from 'three';
import { expect, it } from 'vitest';
import { pose } from './champion_pose';

// Match camera cropped around a single champion. A depth buffer counts a leg
// only where it is visible. Bounds alone miss a skirt that fills in the stride.
const width = 580,
  height = 510;
const camera = new T.PerspectiveCamera(50, 1, 0.1, 500);
camera.setViewOffset(3370, 3370, (3370 - width) / 2, (3370 - height) / 2 - 52, width, height);
camera.position.set(0, 40, 24);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();

function outline(root: T.Object3D) {
  const z = new Float64Array(width * height).fill(Infinity);
  const pixels = new Uint8Array(z.length);
  function triangle(a: T.Vector3, b: T.Vector3, c: T.Vector3, color: number) {
    if ((b.x - a.x) * (c.y - a.y) < (b.y - a.y) * (c.x - a.x)) return;
    if (a.y > b.y) [a, b] = [b, a];
    if (b.y > c.y) [b, c] = [c, b];
    if (a.y > b.y) [a, b] = [b, a];
    for (let y = Math.ceil(a.y); y < c.y; y++) {
      const p = y < b.y ? a : b,
        q = y < b.y ? b : c;
      const t = (y - a.y) / (c.y - a.y),
        u = (y - p.y) / (q.y - p.y);
      const x0 = a.x + t * (c.x - a.x),
        x1 = p.x + u * (q.x - p.x);
      const z0 = a.z + t * (c.z - a.z),
        z1 = p.z + u * (q.z - p.z);
      for (let x = Math.ceil(Math.min(x0, x1)); x < Math.max(x0, x1); x++) {
        const i = y * width + x;
        const depth = z0 + ((x - x0) * (z1 - z0)) / (x1 - x0);
        if (depth < z[i]!) {
          z[i] = depth;
          pixels[i] = color;
        }
      }
    }
  }
  root.parent!.updateMatrixWorld(true);
  root.traverseVisible((mesh) => {
    if (!(mesh instanceof T.Mesh)) return;
    const ix = mesh.geometry.getIndex()!;
    const vertices = Array.from(
      { length: mesh.geometry.getAttribute('position').count },
      (_, i) => {
        const v = mesh.localToWorld(mesh.getVertexPosition(i, new T.Vector3())).project(camera);
        return v.set(((v.x + 1) * width) / 2 - 0.5, ((1 - v.y) * height) / 2 - 0.5, v.z);
      },
    );
    const color = mesh.name.includes('Leg') ? 2 : 1;
    for (let i = 0; i < ix.count; i += 3)
      triangle(vertices[ix.getX(i)]!, vertices[ix.getX(i + 1)]!, vertices[ix.getX(i + 2)]!, color);
  });
  let area = 0,
    left = width,
    right = 0,
    legs = 0;
  for (let i = 0; i < pixels.length; i++) {
    if (!pixels[i]) continue;
    area++;
    if (pixels[i] === 2) legs++;
    left = Math.min(left, i % width);
    right = Math.max(right, i % width);
  }
  return [area, right - left + 1, legs] as const;
}

// Plain masks of the 6e74d71c exports. Each row turns by eighths from zero.
// Four idle quarters then four travel quarters, at 24 fps.
// Area and width are from plain game captures including the staff and halo.
// The depth pass above supplies the third column, exposed leg pixels.
const shipped: Record<string, number[][][]> = {
  sylra: [
    [
      [26304, 178, 32],
      [23011, 146, 706],
      [18513, 127, 888],
      [20138, 153, 1704],
      [22950, 179, 2256],
      [20180, 145, 1479],
      [19546, 127, 537],
      [24437, 154, 275],
    ],
    [
      [26944, 196, 62],
      [23933, 163, 747],
      [19065, 143, 1169],
      [20008, 162, 2706],
      [22806, 198, 2900],
      [19978, 163, 1896],
      [20763, 143, 797],
      [25849, 164, 379],
    ],
    [
      [26511, 190, 55],
      [23339, 153, 674],
      [18712, 134, 1126],
      [20187, 156, 2367],
      [22929, 192, 2698],
      [20483, 152, 1755],
      [20077, 134, 745],
      [25051, 157, 355],
    ],
    [
      [25524, 173, 49],
      [22406, 136, 681],
      [18501, 118, 867],
      [20344, 147, 1157],
      [23002, 173, 1760],
      [20705, 136, 1260],
      [19004, 118, 396],
      [23622, 148, 212],
    ],
    [
      [26523, 181, 2014],
      [23658, 189, 3761],
      [22704, 198, 4276],
      [23932, 200, 3767],
      [23875, 181, 3982],
      [21981, 191, 4947],
      [24591, 198, 4208],
      [27481, 200, 2656],
    ],
    [
      [26528, 175, 1275],
      [22768, 138, 1623],
      [19832, 136, 2778],
      [20521, 175, 2668],
      [21335, 177, 2505],
      [18883, 137, 2534],
      [20849, 137, 1875],
      [26328, 176, 1620],
    ],
    [
      [28603, 180, 2172],
      [27393, 184, 2866],
      [23459, 199, 4566],
      [22071, 191, 5178],
      [22350, 182, 3817],
      [21336, 183, 3651],
      [23787, 200, 3812],
      [26791, 192, 2852],
    ],
    [
      [27471, 174, 1255],
      [25107, 147, 1549],
      [20213, 137, 2210],
      [19943, 180, 2642],
      [20551, 177, 2313],
      [19038, 147, 2433],
      [20524, 138, 2413],
      [25817, 181, 1349],
    ],
  ],
  elowen: [
    [
      [19352, 224, 660],
      [16754, 186, 756],
      [11763, 83, 1932],
      [17134, 160, 3868],
      [18385, 224, 3940],
      [17011, 185, 3878],
      [12896, 84, 1686],
      [15965, 161, 749],
    ],
    [
      [18692, 215, 234],
      [16554, 177, 667],
      [13052, 94, 2045],
      [16265, 155, 3484],
      [17887, 216, 3736],
      [16116, 177, 3909],
      [12262, 92, 1681],
      [16581, 156, 631],
    ],
    [
      [19378, 207, 671],
      [17029, 172, 248],
      [13183, 85, 1271],
      [17340, 150, 3426],
      [19402, 209, 3847],
      [16935, 172, 3259],
      [11800, 85, 1708],
      [16044, 151, 762],
    ],
    [
      [21712, 205, 1],
      [19502, 193, 141],
      [16225, 130, 2068],
      [17204, 179, 3854],
      [18580, 207, 4080],
      [16427, 195, 4271],
      [14883, 128, 1557],
      [19318, 181, 181],
    ],
    [
      [25852, 226, 3353],
      [24195, 232, 3156],
      [17447, 226, 2572],
      [12063, 219, 1331],
      [12168, 224, 535],
      [12921, 231, 1238],
      [17113, 227, 2427],
      [23950, 220, 3372],
    ],
    [
      [27906, 209, 2983],
      [25003, 228, 2409],
      [18428, 218, 1531],
      [14203, 226, 966],
      [13517, 208, 414],
      [14707, 226, 741],
      [19638, 219, 1870],
      [25133, 228, 3070],
    ],
    [
      [26513, 205, 3511],
      [23674, 217, 3059],
      [18229, 215, 2028],
      [14751, 225, 1091],
      [13082, 206, 416],
      [13644, 216, 1119],
      [18028, 217, 2487],
      [24860, 227, 3454],
    ],
    [
      [24738, 222, 4956],
      [23598, 218, 4679],
      [16744, 224, 3266],
      [12485, 223, 1422],
      [12025, 219, 533],
      [12513, 216, 1979],
      [17337, 225, 3453],
      [23627, 223, 4517],
    ],
  ],
};

for (const id of ['sylra', 'elowen']) {
  it(`${id} keeps its outline and legs at rest and through the stride`, async () => {
    const scene = new T.Group();
    scene.scale.z = -1;
    const { rig, root, template, visual } = await pose(id, scene);
    const mixer = new T.AnimationMixer(rig);
    // Four samples of each loop, matched by phase independently of playback speed.
    for (let row = 0; row < 8; row++) {
      const idle = row < 4,
        f = row % 4;
      const step = id === 'sylra' ? (idle ? 24 : 5) : idle ? 72 : 12;
      mixer.stopAllAction();
      const clip = template.clips.get(idle ? template.def.clips.idle : template.def.clips.run)!;
      mixer.clipAction(clip).play();
      mixer.setTime((f * step) / 24);
      for (let j = 0; j < 8; j++) {
        root.rotation.y = (j * Math.PI) / 4;
        const [area, span, legs] = outline(root);
        const old = shipped[id]![row]![j]!;
        const label = `${clip.name} quarter ${f} at ${45 * j} degrees`;
        expect.soft(Math.abs(area / old[0]! - 1), label).toBeLessThanOrEqual(0.05);
        expect.soft(Math.abs(span / old[1]! - 1), label).toBeLessThanOrEqual(0.05);
        expect.soft(legs, label).toBeGreaterThanOrEqual(old[2]! * 0.95);
      }
    }
    visual.dispose();
  }, 30000);
}
