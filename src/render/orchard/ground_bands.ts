import * as THREE from 'three';

// The moss and undergrowth each span most of the Orchard. Arrange their
// triangles in 4 m strips along Z, the short axis of the usual view. A
// moving camera then changes only the start and length of a single draw.
const BAND_WIDTH = 4;
export function groundBands(geometry: THREE.BufferGeometry) {
  const index = geometry.getIndex();
  if (!index || geometry.groups.length || geometry.drawRange.count !== Infinity) return null;
  const position = geometry.getAttribute('position');
  const strips = new Map<number, { box: THREE.Box3; start: number; end: number }>();
  const point = new THREE.Vector3();
  const rowOf = (i: number) => {
    const z =
      position.getZ(index.getX(i)) +
      position.getZ(index.getX(i + 1)) +
      position.getZ(index.getX(i + 2));
    return Math.floor(z / (3 * BAND_WIDTH));
  };
  for (let i = 0; i < index.count; i += 3) {
    const row = rowOf(i);
    let strip = strips.get(row);
    if (!strip) {
      strip = { box: new THREE.Box3(), start: 0, end: 0 };
      strips.set(row, strip);
    }
    // A triangle belongs to its centroid's strip but its entire outline
    // must remain visible, even if it reaches across several boundaries.
    for (let j = i; j < i + 3; j++)
      strip.box.expandByPoint(point.fromBufferAttribute(position, index.getX(j)));
    strip.end += 3;
  }
  if (strips.size < 2) return null;

  // Prefix sums reserve one contiguous range per strip. Keep the vertex
  // attributes (including leaf heights and UV seams) in their original order.
  let offset = 0;
  const bands = [...strips.keys()]
    .sort((a, b) => a - b)
    .map((row) => {
      const band = strips.get(row)!;
      const count = band.end;
      band.start = band.end = offset;
      offset += count;
      return band;
    });
  const sorted = index.clone();
  for (let i = 0; i < index.count; i += 3) {
    const band = strips.get(rowOf(i))!;
    for (let j = i; j < i + 3; j++) sorted.array[band.end++] = index.getX(j);
  }
  geometry.setIndex(sorted);
  return (view: THREE.Frustum) => {
    let first = 0;
    let last = bands.length - 1;
    while (first <= last && !view.intersectsBox(bands[first]!.box)) first++;
    if (first > last) {
      geometry.setDrawRange(0, 0);
      return;
    }
    while (last > first && !view.intersectsBox(bands[last]!.box)) last--;
    const start = bands[first]!.start;
    geometry.setDrawRange(start, bands[last]!.end - start);
  };
}
