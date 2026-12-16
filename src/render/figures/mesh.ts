import * as THREE from 'three';

// Blender exports millimetres, a swatch and a vertex group in each eight-byte
// record. One index stream for all the colours. Keep bodies synchronous so
// the warm-up and a unit entering sight build the same shader on frame one.
function bytes(encoded: string) {
  return new DataView(Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)).buffer);
}

export function readFigure(data: string[], palette: string[], team: number) {
  const vertices = bytes(data[0]!);
  const triangles = bytes(data[1]!);
  const paint = palette.map((c) => {
    if (c === 'cloth') return new THREE.Color(team);
    if (c === 'lining') return new THREE.Color(team).multiplyScalar(0.35);
    if (c === 'silk') return new THREE.Color(team).lerp(new THREE.Color(0xffffff), 0.34);
    return new THREE.Color(Number.parseInt(c, 16));
  });
  const count = triangles.byteLength / 2;
  const xyz = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  const joints = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const v = triangles.getUint16(i * 2, true) * 8;
    for (let k = 0; k < 3; k++) xyz[3 * i + k] = vertices.getInt16(v + 2 * k, true) / 1000;
    paint[vertices.getUint8(v + 6)]!.toArray(color, 3 * i);
    joints[i] = vertices.getUint8(v + 7);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geo.computeVertexNormals();
  return { geo, joints };
}
