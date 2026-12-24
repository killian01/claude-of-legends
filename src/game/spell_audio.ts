// Only roster spells resolve through this table. The other casts have
// explicit palette picks in content, which also win for custom champions.
import type { CastFamily } from '../sim/content/sounds';

const calls: Record<string, [string, CastFamily]> = {
  ashvyn_Q: ['draw', 'wind'],
  ashvyn_E: ['barb', 'wind'],
  ashvyn_R: ['eclipse', 'shadow'],
  fenn_W: ['twin', 'steel'],
  fenn_E: ['shroud', 'wind'],
  ashvyn_W: ['hunters_step', 'wind'],
  fenn_Q: ['lunge', 'steel'],
  fenn_R: ['shadow_flurry', 'shadow'],
  dain_W: ['cinder_guard', 'fire'],
  dain_E: ['ember_flurry', 'fire'],
  sylra_Q: ['thorn_bolt', 'life'],
  sylra_W: ['brambles', 'life'],
  sylra_E: ['verdant_shell', 'life'],
  maera_Q: ['tide_surge', 'wind'],
  maera_W: ['spring', 'life'],
  maera_E: ['undertow', 'control'],
  maera_R: ['great_wave', 'wind'],
  elowen_Q: ['mist_lance', 'frost'],
  elowen_W: ['mist_veil', 'frost'],
  elowen_E: ['drifting_step', 'wind'],
  elowen_R: ['whiteout', 'frost'],
  korrath_Q: ['shield_slam', 'steel'],
  korrath_W: ['iron_wall', 'steel'],
  korrath_E: ['earthgrip', 'steel'],
  korrath_R: ['earthbreak', 'control'],
  torv_Q: ['horn_charge', 'control'],
  torv_W: ['challenge', 'control'],
  torv_E: ['tremor', 'control'],
  torv_R: ['faultline', 'control'],
  rhoka_Q: ['pounce', 'shadow'],
  rhoka_W: ['savage_sweep', 'wind'],
  rhoka_E: ['primal_howl', 'control'],
  rhoka_R: ['frenzy', 'shadow'],
  vesk_Q: ['piercing_round', 'steel'],
  vesk_W: ['caltrops', 'steel'],
  vesk_E: ['backstep', 'wind'],
  vesk_R: ['horizon_shot', 'steel'],
  ostrand_Q: ['lance_drive', 'steel'],
  ostrand_W: ['standard', 'life'],
  ostrand_E: ['gauntlet', 'steel'],
  ostrand_R: ['oathfield', 'life'],
  sabran_Q: ['wake_village', 'control'],
  sabran_W: ['marked_earth', 'shadow'],
  sabran_E: ['hollow_step', 'shadow'],
  sabran_R: ['open_barrow', 'control'],
  ysmer_Q: ['wick_shot', 'fire'],
  ysmer_W: ['hung_lantern', 'arcane'],
  ysmer_E: ['changeling', 'arcane'],
  ysmer_R: ['exchange', 'arcane'],
};

export function rosterCast(tag: string) {
  return calls[tag]?.[0];
}

// Until an Ogg decodes, use the matching WebAudio material.
export const castFallback = new Map(Object.values(calls).map(([id, family]) => [id, family]));

export const beatFallback = {
  shield_wave: 'heavy',
  stone_leap: 'shadow_rush',
  horn_run: 'shadow_rush',
  challenge_call: 'heavy',
  stomp_wave: 'heavy',
  claw_arc: 'moon_volley',
  rifle_crack: 'gunshot',
  horizon_blast: 'gunshot',
  wave_crest: 'shadow_rush',
  earthbreak_land: 'heavy',
  horn_land: 'heavy',
  grave_crack: 'heavy',
  grave_knock: 'heavy',
  sourpod_burst: 'spell_hit',
  barb_tail: 'weapon_air',
  fang_tail: 'weapon_air',
  thorn_tail: 'weapon_air',
  surge_tail: 'weapon_air',
  undertow_tail: 'weapon_air',
  wave_break: 'shadow_rush',
  ice_tail: 'weapon_air',
  grip_tail: 'weapon_air',
  fault_crack: 'heavy',
  round_tail: 'weapon_air',
  horizon_tail: 'weapon_air',
  pepper_tail: 'weapon_air',
  lance_tail: 'weapon_air',
  gauntlet_tail: 'weapon_air',
  wick_tail: 'weapon_air',
  spark_tail: 'weapon_air',
  mark_tail: 'weapon_air',
  barrow_open: 'heavy',
} as const;
export type SpellBeat = keyof typeof beatFallback;

// A visible trail can dissolve at maximum range. It never confirms damage.
const tails: Partial<Record<string, SpellBeat>> = {
  ashvyn_E: 'barb_tail',
  fenn_W: 'fang_tail',
  sylra_Q: 'thorn_tail',
  maera_Q: 'surge_tail',
  maera_E: 'undertow_tail',
  maera_R: 'wave_break',
  elowen_Q: 'ice_tail',
  korrath_E: 'grip_tail',
  torv_R: 'fault_crack',
  vesk_Q: 'round_tail',
  vesk_R: 'horizon_tail',
  nisk_Q: 'pepper_tail',
  ostrand_Q: 'lance_tail',
  ostrand_E: 'gauntlet_tail',
  ysmer_Q: 'wick_tail',
  ysmer_E: 'spark_tail',
  sabran_W: 'mark_tail',
};

export function trailEnd(tag: string | null) {
  return tag && Object.hasOwn(tails, tag) ? tails[tag] : undefined;
}
