// Read only the shape and the material tags from the compressed web export.
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export async function terrain(source) {
  const glb = readFileSync(`${source}/map-light.glb`);
  const end = 20 + glb.readUInt32LE(12);
  const json = JSON.parse(glb.toString('utf8', 20, end));
  json.materials = json.materials.map(({ name }) => ({ name }));
  json.images = json.textures = [];
  const head = Buffer.from(JSON.stringify(json));
  const pad = (4 - (head.length % 4)) % 4;
  const bytes = Buffer.concat([
    glb.subarray(0, 20),
    head,
    Buffer.alloc(pad, 32),
    glb.subarray(end),
  ]);
  bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(head.length + pad, 12);
  return decode(bytes);
}

export async function decode(bytes) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    '',
  );
  scene.updateMatrixWorld(true);
  return scene;
}

// Weld through UV seams before keeping the single-sided edges of the deck.
export function pavingEdges(part) {
  if (!/web_floor_0[2-8] .*Limestone longitudinal$/.test(part.material.name)) return [];
  return boundaryEdges(part);
}

export function boundaryEdges(part) {
  const edges = new Map();
  const pos = part.geometry.getAttribute('position');
  const indices = part.geometry.index;
  for (let i = 0; i < indices.count; i += 3) {
    const tri = [0, 1, 2].map((j) => {
      const v = new Vector3()
        .fromBufferAttribute(pos, indices.getX(i + j))
        .applyMatrix4(part.matrixWorld);
      return [v.x, -v.z];
    });
    for (let j = 0; j < 3; j++) {
      const a = tri[j],
        b = tri[(j + 1) % 3];
      const key = [a.join(','), b.join(',')].sort().join('/');
      if (!edges.delete(key)) edges.set(key, [a, b]);
    }
  }
  return edges.values();
}
