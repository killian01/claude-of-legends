// Shared by the runtime and the offline light bake. Positions are in
// glTF world space here, before the final reflection into game space.
import * as THREE from 'three';

export function replacedCamp(name: string) {
  return name.startsWith('CAMP_|_cercle_de_combat_camp_');
}

// Each sample follows a directed edge of the forest floor. Align the
// Blender shelf and its baked contact shadow with that same edge.
export function bankTransform(matrix: THREE.Matrix4, site: readonly number[]) {
  const [x, y, angle, width] = site as readonly [number, number, number, number];
  matrix.makeRotationY(angle);
  matrix.scale(new THREE.Vector3(width / 2.44, 0.93 + 0.13 * Math.cos(x * 3 + y), 1));
  return matrix.setPosition(x, 0, -y);
}

// The terrace foundations share an object number with their parapet.
// Keep those courses in place when replacing the railings and bridge supports.
const runs = new Set([13, 49, 51, 52, 65, 66, 67, 68, 70, 73, 74, 75, 211, 216, 250, 251]);
export function replacedRailing(material: string): boolean {
  const match = /^WEB \| web_floor_(\d+) /.exec(material);
  if (!match) return false;
  const id = Number(match[1]);
  // River posts share their stone cores with the channel. The new
  // sleeves enclose them, replacing only the gold bands and conical caps.
  if (id === 9) return /\| (Fortress|Gold)$/.test(material);
  if (id === 71) return /\| (tissu bleu nuit des bannieres|Gold|GoldLight)$/.test(material);
  if ((id >= 5 && id <= 8) || id === 47) return /\| (FortressFace|Fortress|Gold)$/.test(material);
  if (id === 76 || id === 77) return !material.includes('Limestone');
  if (id === 58) return /\| (Gold|Obsidian|Amber)$/.test(material);
  if (id === 254 || id === 257) return /\| (FortressFace|Gold)$/.test(material);
  if (id === 209 || id === 214)
    return /\| (FortressFace|Gold|coeur saphir du sanctum)$/.test(material);
  return runs.has(id);
}

export function replacedCedar(name: string) {
  return /web_floor_59 .*\| (Fir(Light)? nuances du bosquet|ecorce striee des cypres)$/.test(name);
}

type Offset = (team: number) => { x: number; z: number };

// Move whole groups before batching so even the separate glass, stairs and
// fountain trim move with their support. Tower positions belong to the sim.
export function moveCourts(scene: THREE.Object3D, offset: Offset, dialOffset: Offset) {
  for (const node of [...scene.children]) {
    // Keep the original tilted moon and star on the terrace. Only their
    // support and the central shrine have new Blender models.
    if (/^(SANCTUM_ASTRAL_|09_\|_SANCTUM_\|_fleche_centrale_)/.test(node.name)) {
      node.removeFromParent();
      continue;
    }
    if (
      !/^(09_\|_SANCTUM_|APPARITION_|CROISSANT_|ETOILE_\|_sceau_sommital_du_sanctuaire_|LOD_\|_SANCTUAIRE_)/.test(
        node.name,
      )
    )
      continue;
    const suffix = /_([12])$/.exec(node.name);
    if (!suffix) throw new Error(`Unpaired court component ${node.name}`);
    const dial = node.name.startsWith('09_|_SANCTUM_|_croissant_');
    // Keep only the obsidian dial for the Nexus. The new Blender deck
    // includes the foundations and all of the surrounding pavement.
    if (dial)
      for (const child of [...node.children]) {
        if (child instanceof THREE.Mesh && !child.material.name.includes('Obsidian'))
          child.removeFromParent();
      }
    const delta = (dial ? dialOffset : offset)(Number(suffix[1]) - 1);
    node.position.x += delta.x;
    node.position.z -= delta.z;
  }
  scene.updateMatrixWorld(true);
}
