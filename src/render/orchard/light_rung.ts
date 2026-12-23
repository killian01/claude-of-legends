// The light rung of the Star Orchard's ironwork and trees. They are the
// heaviest things in the usual view (about 390,000 triangles, most of them
// smaller than a pixel once the picture is drawn small), and a page that
// draws a match a few frames a second spends them on triangles. Once the
// quality dial has stepped down to its shadowless rungs (quality_dial.ts)
// each piece is drawn on fewer triangles of the same vertices, moved by less
// than a pixel or two there. Stepping back up gives the full piece back.
//
// Nothing is downloaded but the simplifier, the first time a match reaches
// the rung, and it works a few milliseconds at a time while the match plays:
// a piece keeps its full triangles until its light ones are ready, or for
// good if they never are. Only the index differs: the attributes are shared,
// so no program relinks. Presentation only.

import * as THREE from 'three';

// How far a surface may move, and what a colour's full swing weighs beside
// it, both in meters. On the floor's canvas a meter is about 12 pixels at the
// play camera's distance. Where two paints meet the iron keeps its edges
// (`seams`): a team's cloth hangs on a gilt panel, and must not take the
// panel's colour.
export interface Slack {
  shape: number;
  paint: number;
  seams: boolean;
}
export const IRON_SLACK: Slack = { shape: 0.05, paint: 1, seams: true };
export const TREE_SLACK: Slack = { shape: 0.13, paint: 0.3, seams: false };
// A light index that saves less is not worth a second geometry.
const WORTH = 0.85;
// The most work before the page breathes (a single piece may take longer),
// and the breath: frames are drawn between two slices, never held up by all.
const SLICE_MS = 4;
const BREATH_MS = 30;

type Simplifier =
  typeof import('three/examples/jsm/libs/meshopt_simplifier.module.js')['MeshoptSimplifier'];

export interface LightPiece {
  mesh: THREE.Mesh;
  // In the mesh's own units.
  slack: Slack;
}

// The pieces of the loaded groups, before anything culls their instances.
export function lightPieces(group: THREE.Object3D, slack: Slack): LightPiece[] {
  const pieces: LightPiece[] = [];
  group.traverse((o) => {
    if (o instanceof THREE.Mesh && o.geometry.index) {
      const scale = drawnScale(o);
      pieces.push({
        mesh: o,
        slack: { ...slack, shape: slack.shape / scale, paint: slack.paint / scale },
      });
    }
  });
  return pieces;
}

// The largest a mesh's own units are drawn, in meters.
function drawnScale(mesh: THREE.Mesh): number {
  mesh.updateMatrix();
  const own = mesh.matrix.getMaxScaleOnAxis();
  if (!(mesh instanceof THREE.InstancedMesh)) return own;
  const matrix = new THREE.Matrix4();
  let most = 0;
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    most = Math.max(most, matrix.getMaxScaleOnAxis());
  }
  return own * most;
}

// The same surface on fewer of the geometry's own vertices, within `slack`
// of its units; null when that saves too little.
export function lightIndex(
  simplifier: Simplifier,
  geometry: THREE.BufferGeometry,
  slack: Slack,
): Uint32Array | null {
  const position = geometry.getAttribute('position');
  const color = geometry.getAttribute('color');
  const positions = new Float32Array(position.count * 3);
  const paint = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    for (let c = 0; c < 3; c++) {
      positions[i * 3 + c] = position.getComponent(i, c);
      if (color) paint[i * 3 + c] = color.getComponent(i, c);
    }
  }
  const full = Uint32Array.from(geometry.index!.array);
  const [index] = simplifier.simplifyWithAttributes(
    full,
    positions,
    3,
    paint,
    3,
    [slack.paint, slack.paint, slack.paint],
    null,
    0,
    slack.shape,
    slack.seams ? ['ErrorAbsolute', 'Prune'] : ['ErrorAbsolute', 'Prune', 'Permissive'],
  );
  return index.length > 0 && index.length <= full.length * WORTH ? index : null;
}

export interface LightRungHost {
  load(): Promise<Simplifier>;
  later(run: () => void): void;
  now(): number;
}

const browser: LightRungHost = {
  load: async () => {
    const { MeshoptSimplifier } = await import(
      'three/examples/jsm/libs/meshopt_simplifier.module.js'
    );
    await MeshoptSimplifier.ready;
    return MeshoptSimplifier;
  },
  later: (run) => void setTimeout(run, BREATH_MS),
  now: () => performance.now(),
};

export class OrchardLightRung {
  private readonly lightOf = new Map<THREE.Mesh, THREE.BufferGeometry>();
  private readonly fullOf = new Map<THREE.Mesh, THREE.BufferGeometry>();
  private on = false;
  private disposed = false;
  private working = false;
  private next = 0;

  constructor(
    private readonly pieces: readonly LightPiece[],
    private readonly host: LightRungHost = browser,
  ) {}

  // The dial stepped onto (true) or off (false) its shadowless rungs.
  set(on: boolean): void {
    if (this.disposed) return;
    this.on = on;
    for (const [mesh, geometry] of on ? this.lightOf : this.fullOf) mesh.geometry = geometry;
    if (on) this.start();
  }

  dispose(): void {
    this.set(false);
    this.disposed = true;
    for (const geometry of this.lightOf.values()) geometry.dispose();
    this.lightOf.clear();
    this.fullOf.clear();
  }

  private start(): void {
    if (this.working || this.next >= this.pieces.length) return;
    this.working = true;
    this.host.load().then(
      (simplifier) => this.work(simplifier),
      (err) => {
        // Asked again the next time the rung is reached.
        this.working = false;
        console.warn('the light orchard could not be made, keeping the full one:', err);
      },
    );
  }

  private work(simplifier: Simplifier): void {
    // Back on the upper rungs, the rest waits for the next step down.
    if (this.disposed || !this.on || this.next >= this.pieces.length) {
      this.working = false;
      return;
    }
    const until = this.host.now() + SLICE_MS;
    do this.make(simplifier, this.pieces[this.next++]!);
    while (this.next < this.pieces.length && this.host.now() < until);
    this.host.later(() => this.work(simplifier));
  }

  private make(simplifier: Simplifier, { mesh, slack }: LightPiece): void {
    const full = mesh.geometry;
    let index: Uint32Array | null = null;
    try {
      index = lightIndex(simplifier, full, slack);
    } catch (err) {
      // This piece stays full; the others go on.
      console.warn(`no light rung for ${mesh.name}, keeping it full:`, err);
    }
    if (!index) return;
    const light = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(full.attributes)) {
      light.setAttribute(name, attribute);
    }
    const wide = full.getAttribute('position').count > 65535;
    light.setIndex(new THREE.BufferAttribute(wide ? index : Uint16Array.from(index), 1));
    // The full piece's bounds: what is in view never depends on the rung.
    if (!full.boundingSphere) full.computeBoundingSphere();
    light.boundingSphere = full.boundingSphere!.clone();
    this.lightOf.set(mesh, light);
    this.fullOf.set(mesh, full);
    mesh.geometry = light;
  }
}
