// Four folded leaves point at the exact destination. Keep the crease,
// bright tips and central lozenge in one draw, even on repeated orders.
import * as THREE from 'three';

// The same folded leaf as the order marker, pointing out of the ring.
// With the mesh laid flat, local -Y points along the champion's +Z.
export function facingRingGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const outline = new THREE.Color(0x092223);
  const edge = new THREE.Color(0x39875b);
  const rim = new THREE.Color(0x9dfa91);
  const vertex = (x: number, y: number, color: THREE.Color) => {
    positions.push(x, y, 0);
    colors.push(color.r, color.g, color.b);
  };
  const gap = 0.39;
  for (let i = 0; i <= 40; i++) {
    const angle = -Math.PI / 2 + gap + (i / 40) * (2 * Math.PI - 2 * gap);
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    vertex(x * 0.81, y * 0.81, outline);
    vertex(x * 0.87, y * 0.87, edge);
    vertex(x * 1.02, y * 1.02, rim);
    vertex(x * 1.1, y * 1.1, outline);
    if (i)
      for (let k = 0; k < 3; k++) {
        const j = i * 4 + k;
        indices.push(j - 4, j - 3, j, j, j - 3, j + 1);
      }
  }
  const tip = positions.length / 3;
  vertex(0, -1.68, new THREE.Color(0xeeffcb));
  vertex(0.47, -0.81, rim);
  vertex(0, -1.02, edge);
  vertex(-0.47, -0.81, rim);
  indices.push(tip, tip + 1, tip + 2, tip, tip + 2, tip + 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}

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
