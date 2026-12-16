// Star Orchard lighting. Applied once to each loaded terrain and structure
// before the renderer adds fog to its materials.
import * as THREE from 'three';

// All three highlights use view-space normals. Add them in linear light,
// before the renderer applies tone mapping and the fog of war.
const glazes = {
  gold: `
    vec3 shine = reflect(-normalize(vViewPosition), normal);
    float band = pow(max(0.0, 1.0 - abs(shine.x * 0.82 + shine.y * 0.3 - 0.2)), 5.0);
    outgoingLight += diffuseColor.rgb * (0.085 + 0.29 * band) + vec3(0.05, 0.029, 0.008) * band;
  `,
  blue: `
    vec3 view = normalize(vViewPosition);
    float rim = pow(1.0 - clamp(dot(view, normal), 0.0, 1.0), 2.0);
    float sky = max(0.0, dot(reflect(-view, normal), normalize(vec3(0.5, 0.65, -0.6))));
    outgoingLight += vec3(0.012, 0.04, 0.095) * (0.11 + 0.90 * rim + 0.90 * pow(sky, 5.0));
  `,
  sapphire: `
    vec3 view = normalize(vViewPosition);
    float facing = min(abs(dot(view, normal)), 1.0);
    float light = max(0.0, dot(normal, normalize(vec3(-0.4, 0.65, 0.7))));
    outgoingLight += vec3(0.002, 0.105, 0.65) * (0.15 + light * light)
                   + vec3(0.14, 0.61, 1.0) * pow(1.0 - facing, 2.0)
                   + vec3(0.82, 1.15, 1.55) * pow(light, 24.0);
  `,
};

function glaze(material: THREE.MeshStandardMaterial, kind: keyof typeof glazes) {
  const prior = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    prior.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{${glazes[kind]}}\n#include <opaque_fragment>`,
    );
  };
  material.customProgramCacheKey = () => `${key}|orchard-${kind}`;
  material.needsUpdate = true;
}

export function refineOrchard(scene: THREE.Object3D): void {
  scene.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return;
    const m = mesh.material;
    if (!(m instanceof THREE.MeshStandardMaterial) || !m.name.startsWith('WEB |')) return;
    if (m.name.includes('Facade peinte bleu et or')) {
      mesh.castShadow = true;
      glaze(m, 'blue');
    } else if (m.name.includes('Obsidian') || m.name.endsWith('Fortress')) {
      glaze(m, 'blue');
    } else if (/\| Gold(Light)?$/.test(m.name)) {
      glaze(m, 'gold');
    } else if (m.name.includes('coeur saphir')) {
      glaze(m, 'sapphire');
    } else if (m.name.includes('Limestone')) {
      m.color.multiply(new THREE.Color(1.025, 1.07, 1.12));
      m.bumpScale = 0.85;
    } else if (/nuances du bosquet|nervures du sous-bois|terre mousse|schiste/.test(m.name)) {
      m.color.multiplyScalar(1.28);
    }
  });
}

// Give the trim around a crystal a local reflection. The tower's emissive
// colour is filled in by structure() and stays live in the uniform. This
// doesn't add lights to the scene or affect units passing the tower.
export function crystalBounce(group: THREE.Object3D) {
  const sources: { at: THREE.Vector3; tint: THREE.Color }[] = [];
  group.updateMatrixWorld(true);
  group.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const m = part.material;
    if (!(m instanceof THREE.MeshStandardMaterial)) return;
    const tower = m.name.includes('cristal ambre');
    if (!tower && !m.name.includes('coeur saphir')) return;
    const bounds = new THREE.Box3().setFromObject(part);
    // The tiny stones on the stair rails share the name, in long batches.
    if (bounds.getSize(new THREE.Vector3()).length() > 5) return;
    sources.push({
      at: bounds.getCenter(new THREE.Vector3()),
      tint: tower ? m.emissive : new THREE.Color(0.01, 0.42, 1),
    });
  });
  if (!sources.length) return;
  const bounds = new THREE.Box3();
  group.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const m = part.material;
    if (
      !(m instanceof THREE.MeshStandardMaterial) ||
      !/Gold|Obsidian|Facade peinte|gradins concentriques/.test(m.name)
    )
      return;
    bounds.setFromObject(part);
    const nearby = sources.find((s) => bounds.distanceToPoint(s.at) < 3.8);
    if (!nearby) return;
    const local = part.worldToLocal(nearby.at.clone());
    const before = m.onBeforeCompile;
    const key = m.customProgramCacheKey();
    m.customProgramCacheKey = () => `${key}|crystal`;
    m.onBeforeCompile = (shader, renderer) => {
      before.call(m, shader, renderer);
      shader.uniforms.crystal = { value: local };
      shader.uniforms.crystalTint = { value: nearby.tint };
      shader.vertexShader =
        'uniform vec3 crystal; varying vec3 vToCrystal;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n vToCrystal = mat3(modelMatrix) * (crystal-position);',
        );
      shader.fragmentShader =
        'uniform vec3 crystalTint; varying vec3 vToCrystal;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `outgoingLight += crystalTint * (0.78 * exp2(-0.88 * dot(vToCrystal, vToCrystal))
          + 0.075 * exp2(-0.15 * dot(vToCrystal, vToCrystal)));
        #include <opaque_fragment>`,
        );
    };
  });
}

// Small accents are deliberately dimmer than team crystals and spell cues.
// The light remains part of each surface, so it follows fog and destruction.
export function finishDetails(root: THREE.Object3D) {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const m = part.material;
    if (!(m instanceof THREE.MeshStandardMaterial) || !m.name.startsWith('WEB |')) return;
    const name = m.name;
    if (name.endsWith('Bronze')) {
      m.metalness = 0.23;
      m.roughness = 0.59;
      m.color.setRGB(1.48, 1.28, 1.1);
      m.emissive.setRGB(0.034, 0.018, 0.005);
    } else if (name.endsWith('Amber')) {
      m.emissive.setRGB(0.68, 0.27, 0.044);
    } else if (name.endsWith('GoldLight')) {
      m.emissive.setRGB(0.075, 0.039, 0.009);
      m.roughness = 0.36;
    } else if (name.includes('tissu bleu nuit')) {
      m.roughness = 0.96;
      m.color.setRGB(1.15, 1.56, 1.63);
      m.emissive.setRGB(0.005, 0.019, 0.064);
    } else if (name.includes('fruits de cristal')) {
      m.emissive.setRGB(0.025, 0.28, 0.54);
      m.roughness = 0.23;
    } else if (name.includes('sceaux peints')) {
      m.emissive.setRGB(0.04, 0.019, 0.003);
    } else if (name.includes('ecorce')) {
      m.color.setRGB(1.57, 1.41, 1.38);
      m.emissive.setRGB(0.012, 0.008, 0.006);
    } else if (/corolles|tiges vegetales|nervures du sous-bois/.test(name)) {
      m.color.multiplyScalar(0.92);
      m.emissive.setRGB(0.003, 0.025, 0.018);
    } else if (name.includes('eclats calcaires')) {
      m.color.setRGB(1.25, 1.19, 1.1);
    }
  });
}
