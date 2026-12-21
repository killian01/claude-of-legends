// Rebuild the six faceted, vertex-painted models from the CC0 motion libraries.
// Run with node scripts/build_roster.mjs from the repository root.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { maeraMotion } from './maera_motion.mjs';
import { niskMotion } from './nisk_motion.mjs';
import { ostrandMotion } from './ostrand_motion.mjs';
import { rhokaMotion } from './rhoka_motion.mjs';
import { torvMotion } from './torv_motion.mjs';

const folder = 'public/models/champions/';
const rigs = {
  fenn: ['rogue_hooded', 2.15, 'Idle'],
  ostrand: ['knight', 2.6, 'Idle'],
  nisk: ['goblin', 1.55, 'Idle'],
  torv: ['demonalt', 3.3, 'Idle'],
  maera: ['glubevolved', 1.85, 'Flying_Idle'],
  rhoka: ['velociraptor', 1.6, 'Velociraptor_Idle'],
};
const vector = (p) => new T.Vector3(...p);
async function load(id) {
  const [file, height, idle] = rigs[id];
  const { scene, animations } = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .register(() => ({
      name: 'motionOnly',
      loadMaterial: async () => new T.MeshStandardMaterial(),
    }))
    .parseAsync(Uint8Array.from(readFileSync(`${folder + file}.glb`)).buffer, '');
  scene.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(scene, true);
  const scale = ['fenn', 'ostrand'].includes(id) ? 1 : height / (bounds.max.y - bounds.min.y);
  const origin = new T.Vector3(0, bounds.min.y, 0);
  const bones = [],
    discard = [];
  scene.traverse((n) => {
    if (n.isBone) bones.push(n);
    if (n.isMesh) discard.push(n);
  });
  for (const m of discard) m.removeFromParent();
  if (['fenn', 'ostrand'].includes(id)) {
    // Retarget the biped to adult proportions, including animated local offsets.
    const factor = (name) =>
      ({ hips: 2.13, lowerleg: 2.15, foot: 2.25, lowerarm: 1.12, wrist: 1.12 })[
        name.replace(/(arm|leg|foot|wrist)[rl]$/, '$1')
      ] ?? 1;
    for (const bone of bones) bone.position.y *= factor(bone.name);
    for (const animation of animations)
      for (const track of animation.tracks)
        if (track.name.endsWith('.position')) {
          track.values = track.values.slice();
          const k = factor(track.name.split('.')[0]);
          for (let i = 1; i < track.values.length; i += 3) track.values[i] *= k;
        }
  }
  const clip = animations.find((a) => a.name === idle);
  if (id === 'nisk')
    clip.tracks = clip.tracks.filter(
      (t) => !/^(Root|CharacterArmature|EnemyArmature|Armature|RootNode)\.quaternion$/.test(t.name),
    );
  const mixer = new T.AnimationMixer(scene);
  mixer.clipAction(clip).play();
  mixer.update(0);
  scene.updateMatrixWorld(true);
  const point = (name) =>
    scene
      .getObjectByName(name)
      .getWorldPosition(new T.Vector3())
      .sub(origin)
      .multiplyScalar(scale)
      .toArray();
  return { scene, bones, animations, scale, origin, point };
}

// Pieces are authored in the idle frame, with Y up and +Z forward.
// Bake the joint bindings once. A single draw covers the painted body,
// with an optional second draw for the cloth tinted by the player's team.
function workshop({ point, bones, scene, scale, origin }) {
  const pieces = new Map();
  let joint,
    part = 'BodyPaint';
  function bind(name) {
    joint = bones.findIndex((n) => n.name === name);
    if (joint < 0) throw new Error(`Missing joint ${name}`);
  }
  function cloth(active) {
    part = active ? 'Mantle' : 'BodyPaint';
  }
  function add(geometry, color) {
    const mesh = pieces.get(part) ?? {
      positions: [],
      normals: [],
      colors: [],
      joints: [],
      weights: [],
      indices: [],
    };
    pieces.set(part, mesh);
    const { position, normal } = geometry.attributes;
    const offset = mesh.positions.length / 3;
    const rgb = new T.Color(color);
    for (let i = 0; i < position.count; i++) {
      const p = new T.Vector3().fromBufferAttribute(position, i).divideScalar(scale).add(origin);
      mesh.positions.push(...p.toArray());
      mesh.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      const shade = 0.91 + 0.09 * normal.getY(i);
      mesh.colors.push(...rgb.toArray().map((c) => Math.round(c * shade * 65535)));
      mesh.joints.push(joint, 0, 0, 0);
      mesh.weights.push(255, 0, 0, 0);
    }
    for (const index of geometry.index?.array ??
      Array.from({ length: position.count }, (_, i) => i))
      mesh.indices.push(offset + index);
  }
  function ell(color, p, d, r = [0, 0, 0], detail = 1) {
    const g = new T.IcosahedronGeometry(1, detail);
    g.scale(...d)
      .applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...r)))
      .translate(...p);
    add(g, color);
  }
  function rod(color, a, b, start, end = start, depth = 1, sides = 10) {
    const da = vector(a),
      db = vector(b),
      axis = db.clone().sub(da);
    const g = new T.CylinderGeometry(end, start, axis.length(), sides);
    const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize());
    g.scale(1, 1, depth)
      .applyQuaternion(q)
      .translate(...da.lerp(db, 0.5).toArray());
    add(g, color);
  }
  function line(color, points, r, sides = 7) {
    for (let i = 1; i < points.length; i++)
      rod(color, points[i - 1], points[i], r[i - 1], r[i], 1, sides);
  }
  function ring(color, p, r, t, rot = [Math.PI / 2, 0, 0], z = 1) {
    const g = new T.TorusGeometry(r, t, 5, 20);
    g.scale(1, z, 1)
      .applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rot)))
      .translate(...p);
    add(g, color);
  }
  function finish() {
    const skeleton = new T.Skeleton(bones);
    for (const [name, data] of pieces) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(data.positions, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(data.normals, 3));
      g.setAttribute('color', new T.Uint16BufferAttribute(data.colors, 3, true));
      g.setAttribute('skinIndex', new T.Uint16BufferAttribute(data.joints, 4));
      g.setAttribute('skinWeight', new T.Uint8BufferAttribute(data.weights, 4, true));
      g.setIndex(data.indices);
      const mesh = new T.SkinnedMesh(
        mergeVertices(g, 1e-5),
        new T.MeshStandardMaterial({ vertexColors: true }),
      );
      mesh.name = name;
      scene.add(mesh);
      mesh.bind(skeleton);
    }
  }
  return { point, bind, cloth, ell, rod, line, ring, finish };
}
const sides = [-1, 1];
const black = 0x100f1c,
  bronze = 0xbd8140,
  gold = 0xffd778,
  steel = 0x607186,
  ice = 0xcbfafa;
const mix = (a, b, t) => vector(a).lerp(vector(b), t).toArray();
function biped(id, { point, bind, cloth, ell, rod, line }) {
  const knight = id === 'ostrand';
  const deep = knight ? 0x341224 : 0x0d2923;
  const fabric = knight ? 0x9c2034 : 0x205141;
  const hem = knight ? 0xd4a263 : 0x579776;
  const glow = knight ? gold : 0x89ffce;
  const metal = knight ? 0x495063 : 0x38474d;
  const leather = 0x4f312c;
  for (const s of sides) {
    const side = s < 0 ? 'r' : 'l';
    const thigh = point(`upperleg${side}`),
      knee = point(`lowerleg${side}`),
      ankle = point(`foot${side}`);
    bind(`upperleg${side}`);
    rod(black, thigh, knee, 0.136, 0.09);
    rod(metal, thigh, mix(thigh, knee, 0.54), 0.14, 0.11);
    rod(bronze, mix(thigh, knee, 0.49), mix(thigh, knee, 0.54), 0.118, 0.115);
    bind(`lowerleg${side}`);
    rod(leather, knee, ankle, 0.1, 0.071);
    rod(metal, knee, mix(knee, ankle, 0.8), 0.112, 0.083);
    ell(knight ? steel : deep, [knee[0], knee[1], knee[2] + 0.057], [0.115, 0.144, 0.084]);
    rod(bronze, mix(knee, ankle, 0.66), mix(knee, ankle, 0.74), 0.1, 0.095);
    bind(`foot${side}`);
    ell(black, [ankle[0], 0.086, 0.034], [0.111, 0.09, 0.19]);
    ell(metal, [ankle[0], 0.091, 0.139], [0.111, 0.075, 0.112]);
    const arm = point(`upperarm${side}`),
      elbow = point(`lowerarm${side}`),
      wrist = point(`wrist${side}`),
      palm = point(`handslot${side}`);
    bind(`upperarm${side}`);
    rod(deep, arm, elbow, 0.114, 0.081);
    const broad = knight ? 0.2 : 0.142;
    ell(metal, arm, [broad, 0.157, 0.166]);
    for (let i = 0; i < 3; i++) {
      const p = mix(arm, elbow, 0.18 * i);
      ell(
        i === 1 ? bronze : metal,
        p,
        [broad + 0.01 - i * 0.008, 0.091, 0.18 - i * 0.009],
        [0, 0, s * 0.26],
      );
    }
    if (knight)
      for (let i = 0; i < 3; i++)
        ell(
          gold,
          [s * (0.225 + i * 0.062), 1.554, 0.174 - i * 0.015],
          [0.016, 0.016, 0.018],
          [],
          0,
        );
    bind(`lowerarm${side}`);
    ell(metal, elbow, [0.095, 0.103, 0.095]);
    rod(leather, elbow, wrist, 0.091, 0.066);
    rod(metal, mix(elbow, wrist, 0.14), mix(elbow, wrist, 0.86), 0.114, 0.08);
    for (const t of [0.18, 0.76])
      rod(bronze, mix(elbow, wrist, t), mix(elbow, wrist, t + 0.08), 0.116 - 0.04 * t);
    bind(`wrist${side}`);
    rod(black, wrist, palm, 0.07, 0.073);
    bind(`handslot${side}`);
    ell(metal, palm, [0.084, 0.092, 0.093]);
    for (let i = -1; i < 2; i++)
      ell(black, [palm[0] - s * 0.027, palm[1] + i * 0.038, palm[2] + 0.059], [0.06, 0.02, 0.045]);
  }
  bind('spine');
  rod(black, [0, 0.86, 0], [0, 1.35, 0], 0.196, 0.221, 0.75);
  rod(deep, [0, 0.71, 0], [0, 1.06, 0], 0.302, 0.194, 0.77);
  for (let i = 0; i < 3; i++)
    rod(
      i === 1 ? leather : bronze,
      [0, 0.95 + i * 0.04, 0],
      [0, 0.99 + i * 0.04, 0],
      0.226,
      0.218,
      0.88,
    );
  ell(gold, [0, 1.014, 0.197], [0.066, 0.064, 0.033], [], 0);
  ell(glow, [0, 1.014, 0.22], [0.038, 0.047, 0.02], [], 0);
  for (const s of sides) {
    ell(metal, [s * 0.218, 0.861, 0], [0.107, 0.194, 0.2], [0, 0, s * 0.24]);
    rod(fabric, [s * 0.061, 0.59, 0.22], [s * 0.054, 0.977, 0.174], 0.045, 0.078, 0.28, 5);
  }
  bind('chest');
  rod(metal, [0, 1.084, 0], [0, 1.54, 0], 0.192, 0.312, 0.736);
  ell(black, [0, 1.62, 0], [0.14, 0.2, 0.137]);
  for (const s of sides) {
    ell(knight ? steel : deep, [s * 0.133, 1.419, 0.099], [0.16, 0.155, 0.135], [0, 0, s * 0.29]);
    for (let i = 0; i < 3; i++) {
      const y = 1.16 + i * 0.063;
      line(
        bronze,
        [
          [0, y, 0.204],
          [s * 0.132, y + 0.036, 0.19],
          [s * 0.219, y + 0.073, 0.119],
        ],
        [0.015, 0.021, 0.012],
      );
    }
  }
  rod(leather, [-0.212, 1.115, 0.153], [0.227, 1.56, 0.183], 0.049, 0.053, 0.5);
  for (let i = 0; i < 4; i++)
    ell(gold, [-0.142 + i * 0.087, 1.18 + i * 0.088, 0.221], [0.014, 0.014, 0.017], [], 0);
  if (knight) bind('Cape');
  cloth(true);
  for (let i = -3; i <= 3; i++) {
    const p = [i * 0.112, 0.33 + Math.abs(i) * 0.07, -0.364 + 0.014 * i * i];
    rod(0xe4e1f4, p, [i * 0.069, 1.57, -0.141], 0.083, 0.095, 0.34, 7);
    rod(0x9b94bc, [p[0] - 0.025, p[1] - 0.166, p[2]], p, 0, 0.082, 0.39, 6);
  }
  cloth(false);
  if (knight) bind('chest');
  for (let i = 0; i < 3; i++)
    ell(
      i === 1 ? hem : fabric,
      [0, 1.53 + i * 0.055, 0],
      [0.36 - i * 0.031, 0.094, 0.244],
      [0, 0, (i - 1) * 0.178],
    );
  ell(bronze, [0.162, 1.548, 0.244], [0.078, 0.075, 0.039], [], 1);
  ell(glow, [0.162, 1.548, 0.27], [0.04, 0.046, 0.026], [], 0);
  bind('head');
  if (knight) {
    // Dark sallet, ribbed face guard and a swept scarlet horsehair crest.
    ell(steel, [0, 1.861, 0], [0.212, 0.247, 0.211], [], 2);
    ell(black, [0, 1.834, 0.129], [0.195, 0.078, 0.095]);
    for (const s of sides) {
      ell(gold, [s * 0.083, 1.837, 0.214], [0.057, 0.011, 0.009], [0, 0, s * 0.2]);
      rod(metal, [s * 0.056, 1.637, 0.113], [s * 0.092, 1.818, 0.133], 0.075, 0.102, 0.976, 6);
      for (let i = 0; i < 3; i++)
        rod(
          black,
          [s * (0.046 + 0.036 * i), 1.706, 0.206 - 0.009 * i],
          [s * (0.046 + 0.036 * i), 1.785, 0.226 - 0.009 * i],
          0.009,
        );
      rod(bronze, [0, 1.853, 0.229], [s * 0.179, 1.902, 0.156], 0.025, 0.014);
    }
    rod(bronze, [0, 1.681, 0.215], [0, 1.968, 0.214], 0.012, 0.03);
    for (let i = -1; i <= 1; i++)
      line(
        fabric,
        [
          [i * 0.041, 2.025, 0.112],
          [i * 0.047, 2.186, -0.017],
          [i * 0.066, 2.11, -0.21],
          [i * 0.072, 1.813, -0.33],
        ],
        [0.048, 0.077, 0.054, 0],
      );
  } else {
    // Layered hood with a peaked hem, inset sockets and a shadowed jaw.
    ell(fabric, [0, 1.866, -0.042], [0.267, 0.32, 0.255], [], 2);
    rod(deep, [0, 1.565, -0.051], [0, 1.879, -0.057], 0.293, 0.25, 0.83);
    ell(black, [0, 1.845, 0.135], [0.219, 0.224, 0.117], [], 2);
    ell(0xb9775c, [0, 1.852, 0.188], [0.17, 0.094, 0.082]);
    ell(deep, [0, 1.734, 0.176], [0.189, 0.109, 0.113]);
    rod(hem, [-0.146, 1.78, 0.233], [0.092, 1.726, 0.279], 0.009);
    for (const s of sides) {
      ell(black, [s * 0.083, 1.861, 0.254], [0.078, 0.052, 0.044], [0, 0, s * 0.33]);
      ell(glow, [s * 0.079, 1.859, 0.294], [0.048, 0.017, 0.012], [0, 0, s * 0.32]);
      const edge = [
        [s * 0.236, 1.619, 0.117],
        [s * 0.214, 1.906, 0.178],
        [s * 0.143, 2.023, 0.211],
        [0, 2.098, 0.214],
      ];
      line(fabric, edge, [0.075, 0.065, 0.092, 0.084]);
      line(
        hem,
        edge.map(([x, y, z]) => [x, y - 0.024, z + 0.067]),
        [0.022, 0.013, 0.017, 0.023],
      );
    }
    ell(glow, [0, 2.04, 0.29], [0.026, 0.043, 0.015], [], 0);
  }
}

function scout({ point, bind, cloth, ell, rod, line, ring }) {
  const fern = 0x638439,
    bark = 0x533321,
    leaf = 0xa7ba49,
    moss = 0x324629;
  bind('Body');
  rod(bark, [0, 0.36, 0], [0, 0.851, 0], 0.176, 0.229, 0.79);
  ell(moss, [0, 0.79, 0], [0.295, 0.184, 0.236]);
  rod(bronze, [0, 0.468, 0], [0, 0.527, 0], 0.209, 0.208);
  ring(bark, [0, 0.871, 0], 0.244, 0.045);
  for (let i = 0; i < 14; i++) {
    const a = (i * Math.PI) / 7;
    ell(
      i % 2 ? fern : moss,
      [0.202 * Math.sin(a), 0.413, 0.192 * Math.cos(a)],
      [0.065, 0.128, 0.037],
      [0, a, 0.12],
      0,
    );
    ell(
      i % 3 ? moss : leaf,
      [0.27 * Math.sin(a), 0.821, 0.235 * Math.cos(a)],
      [0.068, 0.17, 0.047],
      [0.5, a, 0.36],
      0,
    );
  }
  for (const s of sides) {
    const suffix = s < 0 ? 'R' : 'L';
    bind(`Leg${suffix}`);
    rod(fern, [s * 0.14, 0.38, 0.04], [s * 0.14, 0.069, 0.042], 0.102, 0.067);
    rod(bark, [s * 0.14, 0.134, 0.05], [s * 0.14, 0.26, 0.061], 0.087, 0.097);
    bind(`Leg${suffix}_end`);
    ell(fern, [s * 0.14, 0.061, 0.099], [0.092, 0.069, 0.131]);
    for (let i = -1; i < 2; i++)
      rod(
        gold,
        [s * 0.14 + i * 0.047, 0.064, 0.174],
        [s * 0.14 + i * 0.061, 0.023, 0.264 - 0.027 * Math.abs(i)],
        0.031,
        0,
      );
    bind(`Arm${suffix}`);
    const a = point(`Arm${suffix}`),
      b = point(`Arm${suffix}_end`);
    const cuff = point(`Cuff${suffix}`);
    rod(fern, a, cuff, 0.09, 0.079);
    ell(moss, a, [0.149, 0.124, 0.133]);
    bind(`Cuff${suffix}`);
    rod(fern, cuff, b, 0.079, 0.062);
    cloth(true);
    rod(0xece7cc, mix(a, b, 0.41), mix(a, b, 0.82), 0.105, 0.077);
    cloth(false);
    for (const t of [0.43, 0.7]) rod(bronze, mix(a, b, t), mix(a, b, t + 0.052), 0.14 - 0.067 * t);
    bind(`Arm${suffix}_end`);
    ell(fern, b, [0.092, 0.098, 0.104]);
    for (let i = -1; i < 2; i++)
      ell(leaf, [b[0] + i * 0.044, b[1] - 0.052, b[2] + 0.024], [0.031, 0.066, 0.059], [], 0);
  }
  bind('Head');
  ell(fern, [0, 1.173, 0.095], [0.302, 0.269, 0.23], [], 2);
  ell(0x87a14b, [0, 1.025, 0.18], [0.193, 0.136, 0.172]);
  ell(black, [0, 1.006, 0.343], [0.092, 0.022, 0.013]);
  ell(fern, [0, 1.125, 0.303], [0.066, 0.076, 0.082]);
  for (const s of sides) {
    rod(fern, [s * 0.209, 1.14, 0.085], [s * 0.543, 1.374, 0.033], 0.132, 0, 0.49);
    rod(moss, [s * 0.224, 1.135, 0.139], [s * 0.475, 1.316, 0.105], 0.08, 0, 0.42);
    ring(bronze, [s * 0.36, 1.156, 0.116], 0.046, 0.012, [0, 0, 0]);
    ell(black, [s * 0.128, 1.188, 0.286], [0.113, 0.087, 0.032], [0, 0, s * 0.28]);
    ell(0xffbf22, [s * 0.117, 1.174, 0.314], [0.068, 0.047, 0.021], [0, 0, s * 0.34]);
    ell(black, [s * 0.113, 1.175, 0.329], [0.014, 0.042, 0.011]);
    rod(moss, [s * 0.025, 1.219, 0.341], [s * 0.265, 1.287, 0.208], 0.038, 0.081);
    rod(gold, [s * 0.119, 0.982, 0.312], [s * 0.105, 1.062, 0.35], 0.023, 0);
    for (let i = 0; i < 5; i++) {
      const x = s * (0.036 + i * 0.057);
      line(
        i % 2 ? fern : moss,
        [
          [x, 1.319, 0.153],
          [x * 1.14, 1.494 - 0.033 * i, -0.023],
          [x * 1.29, 1.565 - 0.071 * i, -0.274],
        ],
        [0.082, 0.071, 0],
      );
    }
  }
}
function gargoyle({ point, bind, cloth, ell, rod, line, ring }) {
  const crag = 0x51535c,
    basalt = 0x333540,
    slate = 0x7d7e82,
    ember = 0xff7629;
  bind('Hips');
  ell(basalt, [0, 0.947, -0.284], [0.62, 0.456, 0.471]);
  bind('Torso');
  ell(crag, [0, 1.57, -0.243], [0.759, 0.713, 0.528]);
  for (let i = 0; i < 3; i++)
    ell(slate, [0, 1.176 + i * 0.167, 0.165], [0.36 + i * 0.04, 0.142, 0.144], [], 0);
  for (const s of sides) {
    // Each side ends on the thumb. Both wings and chest plates ride the torso.
    bind('Torso');
    ell(crag, [s * 0.341, 1.762, 0.106], [0.435, 0.291, 0.281], [0, 0, s * 0.2]);
    line(
      ember,
      [
        [0, 1.54, 0.339],
        [s * 0.144, 1.701, 0.363],
        [s * 0.278, 1.626, 0.366],
        [s * 0.453, 1.77, 0.377],
      ],
      [0.015, 0.034, 0.013, 0],
    );
    // Buttresses, wing spars and scalloped copper membranes.
    const peak = [s * 1.371, 2.77, -0.633];
    line(
      basalt,
      [[s * 0.34, 1.75, -0.53], [s * 0.837, 2.439, -0.657], peak, [s * 1.9, 1.88, -0.789]],
      [0.164, 0.102, 0.069, 0.004],
    );
    for (let i = 0; i < 6; i++) {
      const end = [s * (0.712 + i * 0.226), 1.526 + 0.114 * i - 0.19 * (i % 2), -0.825];
      rod(i % 2 ? 0x713924 : 0x99512a, end, peak, 0.015, 0.176, 0.39, 6);
      rod(bronze, end, peak, 0.012, 0.024);
    }
    const suffix = s < 0 ? 'R' : 'L';
    const thigh = point(`UpperLeg${suffix}`),
      knee = point(`LowerLeg${suffix}`),
      ankle = point(`Foot${suffix}`);
    bind(`UpperLeg${suffix}`);
    rod(crag, thigh, knee, 0.332, 0.244);
    ell(basalt, thigh, [0.327, 0.308, 0.342]);
    bind(`LowerLeg${suffix}`);
    // End the greave inside the boot collar. The old cap protruded
    // below the sole whenever the knee bent.
    rod(basalt, knee, mix(knee, ankle, 0.79), 0.239, 0.115);
    ell(slate, knee, [0.264, 0.255, 0.289]);
    bind(`Foot${suffix}`);
    ell(crag, [ankle[0], 0.142, -0.18], [0.32, 0.194, 0.383]);
    for (let i = -1; i < 2; i++)
      ell(slate, [ankle[0] + i * 0.154, 0.096, 0.082], [0.132, 0.134, 0.217], [], 0);
    const shoulder = point(`UpperArm${suffix}`),
      elbow = point(`LowerArm${suffix}`),
      hand = point(`Middle1${suffix}`);
    bind(`UpperArm${suffix}`);
    rod(basalt, shoulder, elbow, 0.363, 0.222);
    ell(slate, mix(shoulder, elbow, 0.238), [0.435, 0.365, 0.429]);
    for (let i = 0; i < 3; i++) {
      const a = mix(shoulder, elbow, 0.175 + 0.183 * i);
      rod(crag, a, [a[0] + s * 0.498, a[1] + 0.392, a[2] - 0.033], 0.239, 0, 1, 6);
    }
    bind(`LowerArm${suffix}`);
    rod(crag, elbow, hand, 0.357, 0.283, 1, 7);
    cloth(true);
    rod(0xe8e5e0, mix(elbow, hand, 0.22), mix(elbow, hand, 0.77), 0.353, 0.318, 1, 7);
    cloth(false);
    for (const t of [0.16, 0.78])
      rod(bronze, mix(elbow, hand, t), mix(elbow, hand, t + 0.072), 0.378 - t * 0.08);
    ell(crag, hand, [0.337, 0.315, 0.348]);
    for (const finger of ['Index', 'Middle', 'Pinky', 'Thumb']) {
      const base = `${finger}1${suffix}`;
      bind(base);
      const p = point(`${finger}2${suffix}`);
      rod(slate, hand, p, 0.119, 0.113, 1, 6);
      ell(basalt, p, [0.125, 0.146, 0.119]);
    }
  }
  bind('Head');
  ell(crag, [0, 2.247, 0.297], [0.403, 0.401, 0.349]);
  ell(slate, [0, 2.067, 0.471], [0.336, 0.229, 0.262]);
  ell(black, [0, 2.077, 0.709], [0.217, 0.031, 0.044]);
  for (const s of sides) {
    line(
      basalt,
      [
        [s * 0.27, 2.413, 0.26],
        [s * 0.526, 2.564, 0.241],
        [s * 0.61, 2.546, 0.421],
        [s * 0.497, 2.35, 0.592],
      ],
      [0.183, 0.147, 0.106, 0],
    );
    ell(black, [s * 0.155, 2.328, 0.591], [0.186, 0.097, 0.083], [0, 0, s * 0.34]);
    ell(ember, [s * 0.143, 2.319, 0.664], [0.106, 0.037, 0.021], [0, 0, s * 0.34]);
    rod(slate, [0, 2.369, 0.652], [s * 0.34, 2.497, 0.526], 0.072, 0.106);
    rod(gold, [s * 0.196, 1.997, 0.667], [s * 0.185, 2.169, 0.737], 0.049, 0);
  }
  ring(bronze, [0, 2.918, 0.194], 0.493, 0.051);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    rod(
      ember,
      [0.46 * Math.cos(a), 2.884, 0.194 + 0.46 * Math.sin(a)],
      [0.633 * Math.cos(a), 3.077, 0.194 + 0.633 * Math.sin(a)],
      0.064,
      0,
    );
  }
}

function tide({ point, bind, cloth, ell, rod, line, ring }) {
  const deep = 0x134674,
    water = 0x07949e,
    spray = 0x41e0e0;
  // Rising curl of water, split into a core, an outer ribbon and foam.
  bind('Body1');
  const wave = [
    [0.187, -0.341, -0.21],
    [-0.194, -0.181, -0.11],
    [-0.234, 0.01, 0.063],
    [0, 0.304, 0],
    [0, 0.518, -0.051],
  ];
  line(water, wave, [0.009, 0.124, 0.152, 0.106, 0.143]);
  for (let i = 0; i < 3; i++) {
    const path = [];
    for (let j = 0; j <= 12; j++) {
      const a = j * 0.415 + i * 2.094;
      const p = mix(
        wave[Math.min(3, Math.floor(j / 3))],
        wave[Math.min(4, Math.floor(j / 3) + 1)],
        j === 12 ? 1 : (j % 3) / 3,
      );
      path.push([p[0] + 0.168 * Math.cos(a), p[1], p[2] + 0.168 * Math.sin(a)]);
    }
    line(
      i === 0 ? deep : spray,
      path,
      path.map((_, j) => 0.032 + 0.023 * Math.sin(j / 3)),
    );
    for (const p of path.slice(1, 8)) ell(ice, p, [0.04, 0.057, 0.044], [], 0);
  }
  bind('Torso');
  cloth(true);
  ell(0xbde9ef, [0, 0.591, -0.019], [0.192, 0.254, 0.156]);
  cloth(false);
  ell(water, [0, 0.697, 0.028], [0.251, 0.146, 0.159]);
  for (const s of sides) {
    line(
      spray,
      [
        [0, 0.437, 0.116],
        [s * 0.17, 0.661, 0.167],
        [s * 0.213, 0.79, 0.06],
      ],
      [0.018, 0.044, 0.009],
    );
    bind(s < 0 ? 'FinR' : 'FinL');
    line(
      water,
      [
        [s * 0.21, 0.727, 0.012],
        [s * 0.312, 0.528, 0.084],
        [s * 0.428, 0.431, 0.237],
      ],
      [0.073, 0.056, 0.037],
    );
    ell(spray, [s * 0.444, 0.416, 0.276], [0.044, 0.051, 0.081], [0.22, s * 0.27, 0]);
    const suffix = s < 0 ? 'R' : 'L';
    for (let i = 1; i <= 4; i++) {
      const bone = `Wing${i}${suffix}`;
      bind(bone);
      const p = point(bone);
      const next = i === 4 ? [s * 1.14, 1.176, -0.742] : point(`Wing${i + 1}${suffix}`);
      rod(water, p, next, 0.071, i === 4 ? 0.004 : 0.059);
      const peak = [p[0] + s * (0.22 + 0.034 * i), p[1] + 0.292 + 0.032 * i, p[2] - 0.139];
      rod(i % 2 ? spray : water, p, peak, 0.112, 0, 0.49, 6);
      rod(ice, p, peak, 0.023, 0);
      ell(ice, p, [0.087, 0.072, 0.077], [], 0);
      rod(deep, p, [p[0] + s * 0.257, p[1] - 0.181, p[2] - 0.088], 0.062, 0);
    }
    bind('Torso');
  }
  bind('Neck');
  rod(spray, [0, 0.702, 0.006], [0, 0.907, 0.042], 0.094, 0.076);
  bind('Pearl');
  ell(ice, [0, 0.686, 0.181], [0.052, 0.085, 0.042], [], 0);
  bind('Head');
  ell(spray, [0, 1.016, 0.031], [0.222, 0.262, 0.209], [], 2);
  ell(water, [0, 1.106, -0.074], [0.25, 0.236, 0.237]);
  for (const s of sides) {
    ell(deep, [s * 0.097, 1.024, 0.211], [0.069, 0.036, 0.023], [0, 0, s * 0.318]);
    ell(ice, [s * 0.094, 1.023, 0.23], [0.044, 0.019, 0.013], [0, 0, s * 0.318]);
    rod(deep, [s * 0.036, 1.073, 0.234], [s * 0.181, 1.115, 0.159], 0.016, 0.003);
    rod(water, [s * 0.184, 1.014, 0.042], [s * 0.39, 1.252, -0.019], 0.078, 0, 0.57, 6);
    for (let i = 0; i < 4; i++) {
      const x = s * (0.038 + i * 0.065);
      line(
        i % 2 ? deep : water,
        [
          [x, 1.174, 0.062],
          [x * 1.22, 1.246 - 0.063 * i, -0.133],
          [x * 1.56, 1.036 - 0.079 * i, -0.386],
          [x * 1.77, 1.083 - 0.081 * i, -0.525],
        ],
        [0.068, 0.102, 0.049, 0],
      );
      rod(
        i % 2 ? spray : ice,
        [x, 1.157, 0.179 - i * 0.035],
        [x * 1.48, 1.585 - 0.113 * i, -0.031],
        0.059,
        0,
        0.7,
        5,
      );
    }
  }
  ring(bronze, [0, 1.171, 0.004], 0.228, 0.015);
  ell(0xff8375, [0, 1.156, 0.234], [0.044, 0.079, 0.024], [], 0);
  ell(deep, [0, 0.925, 0.232], [0.043, 0.009, 0.012]);
}
function raptor({ point, bind, cloth, ell, rod, line }) {
  const russet = 0x9e3b2b,
    red = 0xcd4726,
    bristle = 0x431d25,
    hide = 0x692531,
    tooth = 0xeed6aa;
  bind('Hips');
  ell(hide, [0, 0.803, 0.058], [0.348, 0.321, 0.421]);
  bind('Torso');
  ell(russet, [0, 0.848, 0.41], [0.301, 0.308, 0.426], [0.22, 0, 0]);
  bind('Shoulders');
  ell(hide, [0, 0.924, 0.627], [0.282, 0.282, 0.294]);
  bind('Neck');
  rod(russet, [0, 0.932, 0.678], [0, 1.272, 1.026], 0.203, 0.134);
  cloth(true);
  rod(0xffead3, [0, 1.005, 0.754], [0, 1.076, 0.828], 0.217, 0.206);
  cloth(false);
  for (let i = 0; i < 8; i++) {
    const h = 0.934 + i * 0.061;
    const z = 0.575 + i * 0.063;
    rod(i % 2 ? red : bristle, [0, h, z], [0, h + 0.197, z - 0.263], 0.106, 0, 0.84, 6);
  }
  for (let i = 1; i <= 5; i++) {
    bind(`Tail${i}`);
    const a = point(`Tail${i}`),
      b = i < 5 ? point(`Tail${i + 1}`) : [0.13, 1.49, -2.131];
    const r = 0.258 - 0.042 * i;
    rod(hide, a, b, r, i === 5 ? 0 : r - 0.032);
    ell(russet, a, [r, r, r]);
    for (let j = 0; j < 4; j++) {
      const p = mix(a, b, j * 0.22);
      rod(j % 2 ? bristle : red, p, [p[0], p[1] + r * 1.5, p[2] - 0.235], r * 0.54, 0, 1, 6);
    }
  }
  for (const s of sides) {
    const suffix = s < 0 ? 'R' : 'L';
    for (const front of [true, false]) {
      const limb = front ? 'Front' : 'Back';
      const upper = `${limb}UpLeg${suffix}`,
        lower = `${limb}LowLeg${suffix}`,
        paw = `${limb}Foot${suffix}`;
      const a = point(upper),
        b = point(lower),
        c = point(paw);
      bind(upper);
      ell(russet, a, front ? [0.108, 0.133, 0.125] : [0.182, 0.224, 0.251]);
      rod(hide, a, b, front ? 0.093 : 0.153, front ? 0.061 : 0.086);
      bind(lower);
      ell(bristle, b, front ? [0.065, 0.071, 0.074] : [0.112, 0.132, 0.113]);
      // Taper the hind shin inside the heel so the planted sole stays lowest.
      rod(russet, b, c, front ? 0.056 : 0.092, front ? 0.039 : 0.035);
      bind(paw);
      ell(hide, [c[0], c[1] + 0.019, c[2] + 0.067], [0.084, 0.062, 0.141]);
      for (let i = -1; i < 2; i++) {
        const x = c[0] + i * 0.064;
        line(
          tooth,
          [
            [x, c[1] + 0.018, c[2] + 0.098],
            [x, c[1] + 0.053, c[2] + 0.182],
            [x, front ? c[1] - 0.097 : 0.012, c[2] + 0.275 - 0.021 * Math.abs(i)],
          ],
          [0.032, 0.023, 0],
        );
      }
    }
    bind('Torso');
    for (let i = 0; i < 7; i++) {
      const z = 0.135 + i * 0.09;
      rod(
        i % 2 ? bristle : red,
        [s * 0.157, 1.006, z],
        [s * 0.238, 1.142 + i * 0.011, z - 0.372],
        0.097,
        0,
        0.73,
        6,
      );
    }
  }
  bind('Head');
  ell(hide, [0, 1.311, 1.079], [0.163, 0.169, 0.236]);
  ell(russet, [0, 1.323, 1.287], [0.137, 0.084, 0.309], [], 2);
  ell(black, [0, 1.253, 1.307], [0.12, 0.054, 0.261]);
  ell(hide, [0, 1.216, 1.283], [0.107, 0.046, 0.276], [-0.073, 0, 0]);
  for (const s of sides) {
    ell(black, [s * 0.132, 1.346, 1.182], [0.036, 0.068, 0.126], [0.25, 0, 0]);
    ell(0xff9538, [s * 0.161, 1.353, 1.211], [0.018, 0.031, 0.067], [0.28, 0, 0]);
    ell(black, [s * 0.175, 1.355, 1.231], [0.009, 0.031, 0.009]);
    rod(red, [s * 0.142, 1.378, 1.326], [s * 0.193, 1.47, 0.989], 0.017, 0.053);
    for (let i = 0; i < 4; i++) {
      const x = s * (0.124 - 0.008 * i);
      rod(
        tooth,
        [x, 1.288, 1.305 + i * 0.056],
        [x, 1.236 - i * 0.004, 1.325 + i * 0.056],
        0.018,
        0,
      );
      rod(
        i % 2 ? red : bristle,
        [s * 0.081, 1.385, 1.154 - 0.041 * i],
        [s * (0.095 + i * 0.057), 1.619 - 0.048 * i, 0.691],
        0.071,
        0,
      );
    }
  }
}

// Keep the lowest part of the new silhouette above ground during a fall.
// Sample once at build time so the match pays for one translation track.
function groundFall({ scene, animations }) {
  const fall = animations.find((a) => a.name.endsWith('Death') || a.name === 'Death_A');
  const pivot = new T.Group();
  pivot.name = 'FallHeight';
  pivot.add(...scene.children.filter((n) => !n.isMesh));
  scene.add(pivot);
  const minY = () => {
    scene.updateMatrixWorld(true);
    return new T.Box3().setFromObject(scene, true).min.y;
  };
  const floor = minY();
  const mixer = new T.AnimationMixer(scene);
  const action = mixer.clipAction(fall);
  action.setLoop(T.LoopOnce);
  action.clampWhenFinished = true;
  action.play();
  const times = [],
    positions = [];
  for (let i = 0; i <= 40; i++) {
    const t = (fall.duration * i) / 40;
    mixer.setTime(t);
    times.push(t);
    positions.push(0, Math.max(0, floor - minY()), 0);
  }
  mixer.stopAllAction();
  scene.updateMatrixWorld(true);
  fall.tracks.push(new T.VectorKeyframeTrack('FallHeight.position', times, positions));
}
// GLTFExporter uses the browser FileReader even for a binary, texture-free file.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
for (const id of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(rigs)) {
  if (!Object.hasOwn(rigs, id)) throw new Error(`Unknown vertex-painted champion ${id}`);
  const rig = await load(id);
  if (id === 'ostrand') {
    const chest = rig.scene.getObjectByName('chest');
    const cape = new T.Bone();
    cape.name = 'Cape';
    chest.add(cape);
    cape.position.copy(chest.worldToLocal(new T.Vector3(0, 1.57, -0.141).add(rig.origin)));
    rig.bones.push(cape);
    rig.scene.updateMatrixWorld(true);
  }
  // A single straight link puts the sleeve through the jaw at the lip.
  // Hinge the reed arms at the existing top edge of the painted cuff.
  if (id === 'nisk')
    for (const s of ['R', 'L']) {
      // Keep the sole independent of the shin arc during blends.
      rig.scene.getObjectByName('Root').attach(rig.scene.getObjectByName(`Leg${s}_end`));
      const hand = rig.scene.getObjectByName(`Arm${s}_end`);
      const cuff = new T.Bone();
      cuff.name = `Cuff${s}`;
      cuff.position.copy(hand.position).multiplyScalar(0.41);
      hand.parent.add(cuff);
      hand.position.sub(cuff.position);
      cuff.add(hand);
      rig.bones.push(cuff);
      rig.scene.updateMatrixWorld(true);
    }
  if (id === 'maera') {
    // The palms hang in front of the wings and the pearl rides the chest.
    const chest = rig.scene.getObjectByName('Torso');
    for (const [name, point] of [
      ['FinR', [-0.21, 0.727, 0.012]],
      ['FinL', [0.21, 0.727, 0.012]],
      ['Pearl', [0, 0.686, 0.223]],
    ]) {
      const bone = new T.Bone();
      bone.name = name;
      chest.add(bone);
      bone.position.copy(chest.worldToLocal(vector(point).divideScalar(rig.scale).add(rig.origin)));
      rig.bones.push(bone);
    }
    rig.scene.updateMatrixWorld(true);
  }
  if (id === 'rhoka') {
    // The central claw ends 0.275 beyond the palm and 0.097 below it.
    const paw = rig.scene.getObjectByName('FrontFootR');
    const tip = new T.Bone();
    tip.name = 'Talon';
    paw.add(tip);
    const offset = new T.Vector3(0, -0.097, 0.275).divideScalar(rig.scale);
    tip.position.copy(paw.worldToLocal(paw.getWorldPosition(new T.Vector3()).add(offset)));
    rig.bones.push(tip);
    rig.scene.updateMatrixWorld(true);
  }
  const tools = workshop(rig);
  if (id === 'nisk') scout(tools);
  else if (id === 'maera') tide(tools);
  else if (id === 'torv') gargoyle(tools);
  else if (id === 'rhoka') raptor(tools);
  else biped(id, tools);
  tools.finish();
  const motion = {
    maera: maeraMotion,
    nisk: niskMotion,
    ostrand: ostrandMotion,
    rhoka: rhokaMotion,
    torv: torvMotion,
  }[id];
  if (!motion) groundFall(rig);
  const clips = motion
    ? motion(rig)
    : rig.animations.filter((a) =>
        /^(Idle|Idle_Combat|Running_A|Run|Walk|Flying_Idle|Fast_Flying|Velociraptor_.*|Punch|Attack|Death|Death_A|Hit_A|HitReact|HitRecieve|Spellcast_Shoot|Spellcasting|Block|Dualwield_Melee_Attack_Chop|1H_Melee_Attack_Chop|1H_Melee_Attack_Slice_Diagonal|2H_Ranged_Shoot)$/.test(
          a.name,
        ),
      );
  const output = await new GLTFExporter()
    .register(() => ({
      writeMesh(mesh, def) {
        def.name = mesh.name;
      },
    }))
    .parseAsync(rig.scene, { binary: true, animations: clips, trs: true });
  const path = `${folder + id}.glb`;
  writeFileSync(path, new Uint8Array(output));
  if (id !== 'fenn')
    execFileSync('python3', [fileURLToPath(new URL('./pack_body.py', import.meta.url)), path], {
      stdio: 'inherit',
    });
  console.log(id, readFileSync(path).byteLength);
}
