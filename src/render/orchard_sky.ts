// A field of distant stars seen between the bridges. A single tiled plane
// below the islands gives parallax on a pan and stays behind the fog.
import * as THREE from 'three';
import { Rng } from '../sim/rng';

export function orchardSky(size: number): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 1024;
  const g = tile.getContext('2d');
  if (!g) throw new Error('Orchard sky needs a 2D context');
  const rng = new Rng(712);
  g.fillStyle = '#0c2036';
  g.fillRect(0, 0, tile.width, tile.height);
  // Clouds wrap over the tile boundaries so the sky has no seams.
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 145; i++) {
    const x = rng.next() * tile.width;
    const y = rng.next() * tile.height;
    const r = 30 + rng.next() * 180;
    const color = i % 3 === 0 ? '#3f287721' : '#1265721a';
    for (const cx of [x, x < r ? x + tile.width : x - tile.width]) {
      for (const cy of [y, y < r ? y + tile.height : y - tile.height]) {
        if (cx + r < 0 || cy + r < 0 || cx - r > tile.width || cy - r > tile.height) continue;
        const glow = g.createRadialGradient(cx, cy, 0, cx, cy, r);
        glow.addColorStop(0, color);
        glow.addColorStop(1, '#00000000');
        g.fillStyle = glow;
        g.fillRect(cx - r, cy - r, 2 * r, 2 * r);
      }
    }
  }
  for (let i = 0; i < 1050; i++) {
    const x = rng.next() * tile.width;
    const y = rng.next() * tile.height;
    const r = 0.45 + rng.next() ** 5;
    g.fillStyle = i % 6 === 0 ? '#ffda91' : '#9ad9ff';
    g.globalAlpha = r * 0.57;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    if (r > 1.36) {
      g.globalAlpha = 0.36;
      g.fillRect(x - 0.5, y - 4, 1, 8);
      g.fillRect(x - 4, y - 0.5, 8, 1);
    }
  }
  const map = new THREE.CanvasTexture(tile);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const span = size + 500;
  map.repeat.set(span / 64, span / 64);
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(span, span),
    new THREE.MeshBasicMaterial({ map, fog: false, toneMapped: false, depthWrite: false }),
  );
  sky.renderOrder = -1;
  sky.rotation.x = -Math.PI / 2;
  sky.position.set(size / 2, -22, size / 2);
  return sky;
}
