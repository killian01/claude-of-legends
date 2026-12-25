// Original mono effects rendered by scripts/build_game_sfx.py. The WebAudio
// voices in sfx.ts cover undecoded or missing files.
import { versioned } from './asset_version';
import type { AudioBus, SfxPlace } from './sfx';

const files = (id: string, n: number): readonly string[] =>
  Array.from({ length: n }, (_, i) => `${id}_${i + 1}.ogg`);

export const SFX_BANK: Readonly<Record<string, readonly string[]>> = {
  // Global cues and objective calls.
  warden_rise: files('warden_rise', 1),
  pyrefang_rise: files('pyrefang_rise', 1),
  voidmaul_rise: files('voidmaul_rise', 1),
  objective_won: files('objective_won', 1),
  objective_lost: files('objective_lost', 1),
  warden_swing: files('warden_swing', 2),
  pyrefang_snap: files('pyrefang_snap', 2),
  voidmaul_lift: files('voidmaul_lift', 2),
  voidmaul_slam: files('voidmaul_slam', 2),
  kill: files('kill', 2),
  multikill: files('multikill', 1),
  death: files('death', 1),
  gold: files('gold', 2),
  ping: files('ping', 1),
  tower: files('tower', 1),
  victory: files('victory', 1),
  defeat: files('defeat', 1),
  deny: files('deny', 1),
  levelup: files('levelup', 1),
  buy: files('buy', 2),
  chest: files('chest', 1),
  tick: files('tick', 2),
  crack: files('crack', 1),
  completed: files('completed', 1),
  toll: files('toll', 1),
  land: files('land', 2),
  whoosh: files('whoosh', 1),
  clash: files('clash', 2),
  chime: files('chime', 1),
  gong: files('gong', 1),
  boom: files('boom', 1),
  lastlight: files('lastlight', 1),
  // Weapon and spell voices.
  hurt: files('hurt', 2),
  hurt_light: files('hurt_light', 2),
  hurt_heavy: files('hurt_heavy', 2),
  weapon_air: files('weapon_air', 2),
  // Roster casts, releases and ends of projectile trails.
  cast_hunters_step: files('cast_hunters_step', 2),
  cast_lunge: files('cast_lunge', 2),
  cast_shadow_flurry: files('cast_shadow_flurry', 2),
  cast_cinder_guard: files('cast_cinder_guard', 2),
  cast_ember_flurry: files('cast_ember_flurry', 2),
  cast_thorn_bolt: files('cast_thorn_bolt', 2),
  cast_brambles: files('cast_brambles', 2),
  cast_verdant_shell: files('cast_verdant_shell', 2),
  cast_tide_surge: files('cast_tide_surge', 2),
  cast_spring: files('cast_spring', 2),
  cast_undertow: files('cast_undertow', 2),
  cast_great_wave: files('cast_great_wave', 2),
  cast_mist_lance: files('cast_mist_lance', 2),
  cast_mist_veil: files('cast_mist_veil', 2),
  cast_drifting_step: files('cast_drifting_step', 2),
  cast_whiteout: files('cast_whiteout', 2),
  cast_shield_slam: files('cast_shield_slam', 2),
  cast_iron_wall: files('cast_iron_wall', 2),
  cast_earthgrip: files('cast_earthgrip', 2),
  cast_earthbreak: files('cast_earthbreak', 2),
  cast_horn_charge: files('cast_horn_charge', 2),
  cast_challenge: files('cast_challenge', 2),
  cast_tremor: files('cast_tremor', 2),
  cast_faultline: files('cast_faultline', 2),
  cast_pounce: files('cast_pounce', 2),
  cast_savage_sweep: files('cast_savage_sweep', 2),
  cast_primal_howl: files('cast_primal_howl', 2),
  cast_frenzy: files('cast_frenzy', 2),
  cast_piercing_round: files('cast_piercing_round', 2),
  cast_caltrops: files('cast_caltrops', 2),
  cast_backstep: files('cast_backstep', 2),
  cast_horizon_shot: files('cast_horizon_shot', 2),
  cast_lance_drive: files('cast_lance_drive', 2),
  cast_standard: files('cast_standard', 2),
  cast_gauntlet: files('cast_gauntlet', 2),
  cast_oathfield: files('cast_oathfield', 2),
  cast_wick_shot: files('cast_wick_shot', 2),
  cast_hung_lantern: files('cast_hung_lantern', 2),
  cast_changeling: files('cast_changeling', 2),
  cast_exchange: files('cast_exchange', 2),
  shield_wave: files('shield_wave', 2),
  stone_leap: files('stone_leap', 2),
  horn_run: files('horn_run', 2),
  challenge_call: files('challenge_call', 2),
  stomp_wave: files('stomp_wave', 2),
  claw_arc: files('claw_arc', 2),
  rifle_crack: files('rifle_crack', 2),
  horizon_blast: files('horizon_blast', 2),
  wave_crest: files('wave_crest', 2),
  earthbreak_land: files('earthbreak_land', 2),
  horn_land: files('horn_land', 2),
  sourpod_burst: files('sourpod_burst', 2),
  barb_tail: files('barb_tail', 1),
  fang_tail: files('fang_tail', 1),
  thorn_tail: files('thorn_tail', 1),
  surge_tail: files('surge_tail', 1),
  undertow_tail: files('undertow_tail', 1),
  wave_break: files('wave_break', 2),
  ice_tail: files('ice_tail', 1),
  grip_tail: files('grip_tail', 1),
  fault_crack: files('fault_crack', 2),
  round_tail: files('round_tail', 1),
  horizon_tail: files('horizon_tail', 1),
  pepper_tail: files('pepper_tail', 1),
  lance_tail: files('lance_tail', 1),
  gauntlet_tail: files('gauntlet_tail', 1),
  wick_tail: files('wick_tail', 1),
  spark_tail: files('spark_tail', 1),
  cast_draw: files('cast_draw', 2),
  cast_barb: files('cast_barb', 2),
  cast_shroud: files('cast_shroud', 2),
  cast_eclipse: files('cast_eclipse', 2),
  eclipse_break: files('eclipse_break', 2),
  cut_hit: files('cut_hit', 3),
  crush_hit: files('crush_hit', 3),
  arrow_hit: files('arrow_hit', 3),
  spell_hit: files('spell_hit', 3),
  shadow_rush: files('shadow_rush', 3),
  moon_volley: files('moon_volley', 3),
  moon_rain: files('moon_rain', 3),
  cast_twin: files('cast_twin', 3),
  swing: files('swing', 4),
  blade: files('blade', 4),
  heavy: files('heavy', 3),
  bow: files('bow', 2),
  bolt: files('bolt', 3),
  gunshot: files('gunshot', 4),
  dagger: files('dagger', 3),
  claw: files('claw', 2),
  chain: files('chain', 2),
  blunt: files('blunt', 3),
  staff: files('staff', 2),
  punch: files('punch', 3),
  bite: files('bite', 2),
  whip: files('whip', 2),
  crossbow: files('crossbow', 2),
  throw: files('throw', 2),
  spell: files('spell', 3),
  laser: files('laser', 3),
  pistol: files('pistol', 3),
  cannon: files('cannon', 2),
  cast_arcane: files('cast_arcane', 3),
  cast_steel: files('cast_steel', 3),
  cast_fire: files('cast_fire', 3),
  cast_life: files('cast_life', 3),
  cast_control: files('cast_control', 3),
  cast_wind: files('cast_wind', 3),
  cast_frost: files('cast_frost', 3),
  cast_shadow: files('cast_shadow', 3),
  cast_thunder: files('cast_thunder', 3),
  cast_fireball: files('cast_fireball', 3),
  cast_explosion: files('cast_explosion', 2),
  cast_ember: files('cast_ember', 2),
  cast_firefist: files('cast_firefist', 3),
  cast_emberfall: files('cast_emberfall', 3),
  cast_wildroot: files('cast_wildroot', 2),
  cast_coldsnap: files('cast_coldsnap', 2),
  cast_shatter: files('cast_shatter', 2),
  cast_spark: files('cast_spark', 3),
  cast_storm: files('cast_storm', 2),
  cast_gust: files('cast_gust', 2),
  cast_sand: files('cast_sand', 2),
  cast_earth: files('cast_earth', 2),
  cast_rockfall: files('cast_rockfall', 2),
  cast_water: files('cast_water', 3),
  cast_tide: files('cast_tide', 2),
  cast_venom: files('cast_venom', 3),
  cast_missile: files('cast_missile', 3),
  cast_beam: files('cast_beam', 3),
  cast_pulse: files('cast_pulse', 2),
  cast_blink: files('cast_blink', 3),
  cast_ward: files('cast_ward', 2),
  cast_rune: files('cast_rune', 3),
  cast_gravity: files('cast_gravity', 2),
  cast_soar: files('cast_soar', 2),
  cast_powerup: files('cast_powerup', 3),
  cast_drain: files('cast_drain', 2),
  cast_bloom: files('cast_bloom', 3),
  cast_holy: files('cast_holy', 2),
  cast_chime: files('cast_chime', 3),
  cast_blessing: files('cast_blessing', 2),
  cast_growth: files('cast_growth', 2),
  cast_incantation: files('cast_incantation', 2),
  cast_curse: files('cast_curse', 2),
  cast_void: files('cast_void', 2),
  cast_wraith: files('cast_wraith', 2),
  cast_lich: files('cast_lich', 2),
  cast_clash: files('cast_clash', 3),
  cast_chains: files('cast_chains', 3),
  cast_crush: files('cast_crush', 3),
  cast_stomp: files('cast_stomp', 2),
  cast_roar: files('cast_roar', 2),
  cast_growl: files('cast_growl', 3),
  cast_bite: files('cast_bite', 2),
  cast_dash: files('cast_dash', 3),
  cast_gunfire: files('cast_gunfire', 3),
  cast_cannon: files('cast_cannon', 2),
  cast_laser: files('cast_laser', 3),
  cast_shock: files('cast_shock', 2),
  cast: files('cast', 1),
  hit: files('hit', 4),
  impact: files('impact', 3),
  towershot: files('towershot', 2),
  // Sabran: the casts, the ground splitting on Q's release, the knock.
  cast_wake_village: files('cast_wake_village', 2),
  grave_crack: files('grave_crack', 2),
  grave_knock: files('grave_knock', 2),
  cast_marked_earth: files('cast_marked_earth', 2),
  mark_tail: files('mark_tail', 1),
  cast_hollow_step: files('cast_hollow_step', 2),
  cast_open_barrow: files('cast_open_barrow', 2),
  barrow_open: files('barrow_open', 2),
  // A made spell's hit, played by its effect file on the beat it lands.
  firefist_hit: files('firefist_hit', 2),
  emberfall_impact: files('emberfall_impact', 2),
  wildroot_burst: files('wildroot_burst', 2),
  // The Pyrefang's bite landing, then Cinder Guard's own three beats.
  cinder_land: files('cinder_land', 2),
  guard_land: files('guard_land', 2),
  cinder_break: files('cinder_break', 2),
  guard_sink: files('guard_sink', 2),
  // Ember Flurry's blow, In My Stead's two lanterns, the Stillward's dome.
  flurry_blow: files('flurry_blow', 2),
  stead_rise: files('stead_rise', 2),
  stead_open: files('stead_open', 2),
  still_raise: files('still_raise', 2),
  still_break: files('still_break', 2),
  grove_impact: files('grove_impact', 3),
  jade_step: files('jade_step', 2),
  shell_chord: files('shell_chord', 2),
};

export function sfxBankUrl(file: string): string {
  return versioned(`/sfx/${file}`);
}

const decoded = new Map<string, AudioBuffer[]>();
let loading: Promise<void> | null = null;

// Keep loading off the critical path of the map and champion models.
// One playable take per voice before extra variations. A slow or broken
// file only occupies one worker and never holds back the other voices.
export const SFX_WORKERS = 4;
export function preloadSfxBank(b: AudioBus): Promise<void> {
  if (loading) return loading;
  const entries = Object.entries(SFX_BANK);
  const queue = entries.flatMap(([id, files]) => files.map((file, take) => ({ id, file, take })));
  queue.sort((a, b) => a.take - b.take);
  let next = 0;
  async function load() {
    while (next < queue.length) {
      const { id, file } = queue[next++]!;
      try {
        const res = await fetch(sfxBankUrl(file), { priority: 'low' });
        if (!res.ok) continue;
        const buffer = await b.ctx.decodeAudioData(await res.arrayBuffer());
        const buffers = decoded.get(id);
        if (buffers) buffers.push(buffer);
        else decoded.set(id, [buffer]);
      } catch {
        // Leave the procedural fallback in place.
      }
    }
  }
  loading = Promise.all(Array.from({ length: SFX_WORKERS }, load)).then(() => undefined);
  return loading;
}

export function sfxBankReady(id: string): boolean {
  return decoded.has(id);
}

const previous = new Map<string, number>();
const FIXED_TIMING = new Set([
  'cast_shadow_flurry',
  'cast_great_wave',
  'cast_shield_slam',
  'cast_earthbreak',
  'cast_horn_charge',
  'cast_challenge',
  'cast_tremor',
  'cast_savage_sweep',
  'cast_piercing_round',
  'cast_horizon_shot',
  'cast_eclipse',
  'cast_emberfall',
  'cast_wildroot',
  'cast_draw',
  'emberfall_impact',
  'guard_land',
  'cinder_break',
  'guard_sink',
  'flurry_blow',
  'stead_rise',
  'stead_open',
  'still_raise',
  'wildroot_burst',
  'grave_crack',
  'cast_open_barrow',
  'barrow_open',
]);

// Test seam.
export function resetSfxBank(): void {
  decoded.clear();
  previous.clear();
  loading = null;
}

// Plays one variant of `id` at `gain` (1 = authored level) with a touch
// of pitch jitter, through the shared bus and its reverb send. False when
// the bank has no decoded recording for it.
export function playSfxBank(
  b: AudioBus,
  id: string,
  gain: number,
  verb = 0.12,
  place: SfxPlace = {},
): boolean {
  const buffers = decoded.get(id);
  if (!buffers?.length) return false;
  const last = previous.get(id);
  const skip = last !== undefined && buffers.length > 1;
  let index = Math.floor(Math.random() * (buffers.length - (skip ? 1 : 0)));
  if (skip && index >= last) index++;
  previous.set(id, index);
  const buffer = buffers[index];
  if (!buffer) return false;
  const src = b.ctx.createBufferSource();
  src.buffer = buffer;
  // Keep the scripted releases in time and single-take signals in tune.
  const rate = SFX_BANK[id]?.length === 1 || FIXED_TIMING.has(id) ? 1 : 0.96 + Math.random() * 0.08;
  src.playbackRate.value = (place.pitch ?? 1) * rate;
  const out = b.ctx.createGain();
  out.gain.value = Math.min(1.5, gain);
  src.connect(out);
  if (place.pan && typeof b.ctx.createStereoPanner === 'function') {
    const pan = b.ctx.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, place.pan));
    out.connect(pan);
    pan.connect(b.sfx);
  } else out.connect(b.sfx);
  if (verb > 0) {
    const send = b.ctx.createGain();
    send.gain.value = verb;
    out.connect(send);
    send.connect(b.verb);
  }
  src.start();
  return true;
}
