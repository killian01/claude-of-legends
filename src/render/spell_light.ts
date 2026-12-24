// A spell whose light opens at its caster's own feet (Sabran's) burns that
// body pale: a point light half a metre from a coat outshines the ground
// three metres out by thirty to one. Such a pulse is marked by its decay,
// and a spared body takes a marked light on its outline alone. Matte cloth
// skips that rim too, since every edge-on crease would catch it. The ground, the dead and everyone else are lit as by
// any pulse. Presentation only.

import * as THREE from 'three';

// A pooled pulse's decay, and a marked one's: no eye tells them apart.
export const PULSE_DECAY = 2;
export const SPARING_DECAY = 2.001;
const MARKED_ABOVE = 2.0005;
// How much of the spell's color the rim takes, whatever the cloth under it (the
// coat is dark, and a share of its own color would not be seen), and how close
// to the outline that rim stays.
const RIM_MOST = 0.16;
const RIM_POWER = 4;
const LIGHT = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
const SPARE = `${LIGHT}
		if ( pointLight.decay > ${MARKED_ABOVE} ) {
			float spellEdge = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) );
			float spellPeak = max( directLight.color.r, max( directLight.color.g, directLight.color.b ) );
			reflectedLight.directDiffuse += directLight.color / max( spellPeak, 1.0 )
				* ${RIM_MOST.toFixed(3)} * pow( spellEdge, ${RIM_POWER.toFixed(1)} );
			directLight.color = vec3( 0.0 );
		}`;

export function spareFromSpellLight(material: THREE.Material): void {
  material.userData.sparedBySpellLight = true;
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const matte = material.userData.matte;
  const guard = matte
    ? `${LIGHT}\n if ( pointLight.decay > ${MARKED_ABOVE} ) directLight.color = vec3( 0.0 );`
    : SPARE;
  material.customProgramCacheKey = () => `${key}|spell-spared${matte ? '-matte' : ''}`;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_begin>',
      THREE.ShaderChunk.lights_fragment_begin.replace(LIGHT, guard),
    );
  };
}
