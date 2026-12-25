// Every file a match waits for before it is shown (readiness.ts): each
// champion's model and its model props, and the authored spell effects
// under /models/effects/ that the vfx modules load beside them. The
// landing and the home warm these into the browser's cache one at a time
// (src/game/model_warmup.ts); tests/model_warmup.test.ts holds this list
// to the manifest and to the files the vfx modules name.

import { CHAMPION_VISUALS } from './manifest';

export const EFFECT_FILES: readonly string[] = [
  'sylra_attack_seed.glb',
  'sylra_thorn_bolt.glb',
  'sylra_verdant_shell.glb',
  'sylra_bramble.glb',
  'sylra_overgrowth.glb',
  'elowen_attack_wisp.glb',
  'elowen_mist_lance.glb',
  'elowen_step.glb',
  'elowen_veil.glb',
  'elowen_whiteout.glb',
  'dain_blazing_jab.glb',
  'dain_emberfall.glb',
  'dain_cinder_guard.glb',
  'dain_ember_flurry.glb',
  'sabran.glb',
  'ysmer_stead.glb',
];

export function championWarmFiles(): string[] {
  const urls = new Set<string>();
  for (const def of Object.values(CHAMPION_VISUALS)) {
    urls.add(def.url);
    for (const prop of def.props ?? []) urls.add(prop.url);
  }
  for (const file of EFFECT_FILES) urls.add(`/models/effects/${file}`);
  return [...urls];
}
