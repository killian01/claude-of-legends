// Four folded leaves point at the exact destination. Keep the crease,
// bright tips and central lozenge in one draw, even on repeated orders.
import * as THREE from 'three';

export function moveMarkerGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const tip = new THREE.Color(0xe4ffdb);
  const leaf = new THREE.Color(0x75eea1);
  const crease = new THREE.Color(0x159879);
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const start = positions.length / 3;
    const vertex = (x: number, y: number, color: THREE.Color) => {
      positions.push(x * c - y * s, x * s + y * c, 0);
      colors.push(color.r, color.g, color.b);
    };
    vertex(0, 0.41, tip);
    vertex(0.42, 1.02, leaf);
    vertex(0, 0.8, crease);
    vertex(-0.42, 1.02, leaf);
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    vertex(0, 0.19, tip);
  }
  indices.push(4, 9, 14, 4, 14, 19);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}
