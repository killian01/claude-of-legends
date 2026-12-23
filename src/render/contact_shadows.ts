import * as THREE from 'three';
import type { Unit } from '../sim/unit';
import { bodyEffectScale } from './champions/manifest';
import type { GroundHeight } from './terrain';

export const SUN_OFFSET = new THREE.Vector3(84, 108, 52);

export function footprint(
  unit: Pick<Unit, 'kind' | 'radius'> & Partial<Pick<Unit, 'championId'>>,
): number {
  if (unit.kind === 'sanctum') return 0;
  if (unit.kind === 'tower') return 2.8;
  if (unit.kind === 'champion') return 2.25 * unit.radius * bodyEffectScale(unit.championId);
  // A wight casts no sun shadow (siltwights.ts): this is all that stands it
  // on the ground.
  if (unit.kind === 'wight') return 3 * unit.radius;
  return 1.75 * unit.radius;
}

function shadowGeometry(capacity: number): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
  );
  for (const name of ['foot', 'shape']) {
    const data = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    geometry.setAttribute(name, data.setUsage(THREE.DynamicDrawUsage));
  }
  geometry.instanceCount = 0;
  return geometry;
}

export class ContactShadows {
  readonly mesh = new THREE.Mesh(
    shadowGeometry(64),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        away: { value: new THREE.Vector2(-SUN_OFFSET.x, -SUN_OFFSET.z).normalize() },
      },
      vertexShader: `
        uniform vec2 away;
        attribute vec4 foot;
        attribute vec4 shape;
        varying vec2 local;
        varying vec2 shade;
        void main() {
          shade = shape.zw;
          local = position.xy;
          local.x += (1.0 + local.x) * shade.y * 0.5;
          vec2 offset = (away * local.x + vec2(away.y, -away.x) * local.y) * foot.w;
          vec3 point = foot.xyz + vec3(offset.x, dot(offset, shape.xy), offset.y);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 local;
        varying vec2 shade;
        void main() {
          float core = max(0.0, 1.0 - dot(local, local));
          vec2 tail = vec2((local.x - shade.y * 0.5) / (0.8 + shade.y * 0.5), local.y * 1.35);
          float penumbra = max(0.0, 1.0 - dot(tail, tail));
          float opacity = 0.5 * core * core + min(0.34, shade.y * 0.42) * penumbra;
          gl_FragColor = vec4(0.025, 0.045, 0.095, opacity * shade.x);
        }
      `,
    }),
  );

  constructor() {
    this.mesh.frustumCulled = false;
    this.mesh.userData.chartFixed = true;
    this.mesh.renderOrder = -1;
  }

  begin(count: number): void {
    if (count > this.mesh.geometry.getAttribute('foot').count) {
      this.mesh.geometry.dispose();
      this.mesh.geometry = shadowGeometry(count * 2);
    }
    this.mesh.geometry.instanceCount = 0;
  }

  add(
    position: THREE.Vector3,
    ground: number,
    radius: number,
    reach: number,
    terrain?: GroundHeight,
  ): void {
    const lift = Math.max(0, position.y - ground - 0.1);
    if (radius <= 0 || lift >= 3) return;
    const { x, z } = position;
    const geometry = this.mesh.geometry;
    const index = geometry.instanceCount++;
    const slopeX = terrain ? terrain(x + 0.5, z) - terrain(x - 0.5, z) : 0;
    const slopeZ = terrain ? terrain(x, z + 0.5) - terrain(x, z - 0.5) : 0;
    geometry.getAttribute('foot').setXYZW(index, x, ground + (terrain ? 0.1 : 0.045), z, radius);
    geometry.getAttribute('shape').setXYZW(index, slopeX, slopeZ, 1 - lift / 3, reach);
  }

  finish(): void {
    const geometry = this.mesh.geometry;
    this.mesh.visible = geometry.instanceCount > 0;
    if (!this.mesh.visible) return;
    geometry.getAttribute('foot').needsUpdate = true;
    geometry.getAttribute('shape').needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
