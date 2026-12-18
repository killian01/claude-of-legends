import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Bake the colors of the rigid parts into one mesh per moving joint.
export function paintedParts() {
  const parts: THREE.BufferGeometry[] = [];

  function add(
    shape: THREE.BufferGeometry,
    tint: THREE.Color | number,
    x: number,
    y: number,
    z: number,
  ): void {
    const color = typeof tint === 'number' ? new THREE.Color(tint) : tint;
    const geo = shape.index ? shape.toNonIndexed() : shape;
    if (geo !== shape) shape.dispose();
    geo.deleteAttribute('uv');
    geo.computeVertexNormals();
    geo.translate(x, y, z);
    const count = geo.getAttribute('position').count;
    const colors = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    for (let i = 0; i < count; i++) colors.setXYZ(i, color.r, color.g, color.b);
    geo.setAttribute('color', colors);
    parts.push(geo);
  }

  function merge(): THREE.BufferGeometry {
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    if (!geometry) throw new Error('incompatible painted geometry');
    return geometry;
  }

  return { add, merge };
}
