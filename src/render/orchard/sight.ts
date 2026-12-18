import * as THREE from 'three';

// Fade only the part of an obstacle that projects onto the followed
// champion. Use the same screen-space threshold through every layer so
// several overlapping branches cannot fill one another's holes.
export function playerSight(size: number) {
  const focus = { value: new THREE.Vector4(0, 0, 0, 0) };
  const patched = new WeakSet<THREE.Material>();
  function dress(material: THREE.Material) {
    if (patched.has(material) || material.transparent) return;
    patched.add(material);
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => `${key}|orchard-sight`;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      shader.uniforms.orchardFocus = focus;
      shader.vertexShader =
        'uniform vec4 orchardFocus; varying vec4 vSight;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `
        #include <project_vertex>
        vec3 subject=(viewMatrix*vec4(orchardFocus.xyz,1.)).xyz;
        // Project the centre and width of the window to this fragment's
        // depth. Never cut the scenery beyond the player's facing plane.
        float ratio=-mvPosition.z/max(.1,-subject.z);
        vSight=vec4(mvPosition.xy-ratio*subject.xy,mvPosition.z-subject.z,
                    ratio*orchardFocus.w);
        `,
        );
      shader.fragmentShader =
        'varying vec4 vSight;\n' +
        shader.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          `
        #include <clipping_planes_fragment>
        if (vSight.w>.0 && vSight.z>.08) {
          float d2 = dot(vSight.xy,vSight.xy)/(vSight.w*vSight.w);
          float mask = (1.-smoothstep(.26,1.,d2))*smoothstep(.08,.72,vSight.z);
          float noise = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
          if(noise < mask) discard;
        }
        `,
        );
    };
  }
  return {
    track(at: THREE.Vector3 | null) {
      if (at) focus.value.set(at.x, at.y + 1.12, size - at.z, 1.66);
      else focus.value.w = 0;
    },
    dress(root: THREE.Object3D) {
      root.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return;
        const geo = part.geometry;
        if (!geo.boundingBox) geo.computeBoundingBox();
        const box = geo.boundingBox!;
        if ((box.max.y - box.min.y) * Math.abs(part.scale.y) < 1.02) return;
        if (Array.isArray(part.material)) part.material.forEach(dress);
        else dress(part.material);
      });
    },
  };
}
