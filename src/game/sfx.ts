// Shared WebAudio bus. Mono takes cover game effects, with procedural
// fallbacks while loading or if decoding fails. The AudioContext resumes
// on the first user gesture.
import { type AttackSoundId, attackFamilyOf, castFamilyOf } from '../sim/content/sounds';
import { playSfxBank, preloadSfxBank } from './sfx_bank';
import { beatFallback, castFallback, type SpellBeat } from './spell_audio';
import { preloadVoiceBank } from './voice_bank';

export type SfxName =
  | SpellBeat
  | 'cast'
  | 'kill'
  | 'multikill'
  | 'death'
  | 'gold'
  | 'ping'
  | 'tower'
  | 'hit'
  | 'victory'
  | 'defeat'
  | 'deny'
  | 'levelup'
  | 'buy'
  | 'impact'
  | 'cut_hit'
  | 'crush_hit'
  | 'arrow_hit'
  | 'spell_hit'
  | 'shadow_rush'
  | 'moon_volley'
  | 'eclipse_break'
  | 'moon_rain'
  | 'hurt'
  | 'hurt_light'
  | 'hurt_heavy'
  | 'weapon_air'
  | 'cast_barb'
  | 'towershot'
  | 'warden_rise'
  | 'pyrefang_rise'
  | 'voidmaul_rise'
  | 'objective_won'
  | 'objective_lost'
  | 'warden_swing'
  | 'pyrefang_snap'
  | 'voidmaul_lift'
  | 'voidmaul_slam'
  // The battle royale's loud moments (ui/royale_moments.ts): a cache
  // flipping open, the opening's rising ticks, an opening broken, an item
  // finished, the Dusk's toll, a landing's thud, a Seedfall's rush, a
  // takedown heard from afar, a column of light appearing unseen.
  | 'chest'
  | 'tick'
  | 'crack'
  | 'completed'
  | 'toll'
  | 'land'
  | 'whoosh'
  | 'clash'
  | 'chime'
  // A Seedfall called (a bronze gong) and landing (the seed's impact).
  | 'gong'
  | 'boom'
  // Respawn's Last light beginning (takedowns count double): a horn-like
  // call rising a fifth over a low drum.
  | 'lastlight'
  // A made spell's hit, played by its effect file on its beat
  // (render/vfx): Blazing Jab's fist bursting where Dain stops.
  | 'cinder_land'
  // Cinder Guard's beats (vfx/embers.ts): the landing, the slabs broken
  // and flung, or sunk back when the guard is held out.
  | 'guard_land'
  | 'cinder_break'
  | 'guard_sink'
  // Ember Flurry's cinder breaking on the struck body (vfx/dain_flurry.ts).
  | 'flurry_blow'
  // In My Stead's lanterns, one at each end of the trade
  // (vfx/ysmer_stead.ts): torn up and shut, then opened. Unthrottled, so
  // both ends of one tick are heard.
  | 'stead_rise'
  | 'stead_open'
  // The Stillward's dome shut round its holder, and a shot broken on it
  // (render/stillward_dome.ts).
  | 'still_raise'
  | 'still_break'
  | 'jade_step'
  | 'shell_chord'
  | 'grove_impact'
  | 'firefist_hit'
  // Emberfall's comet landing and the eruption's two seconds after it.
  | 'emberfall_impact'
  // Overgrowth's giant roots tearing up, standing and sinking back.
  | 'wildroot_burst'
  // The basic-attack palette a forged creator picks from
  // (src/sim/content/sounds.ts): swing and gunshot the roster's own, the
  // rest recordings in the bank, synthesized through their family.
  | AttackSoundId;

export interface AudioBus {
  ctx: AudioContext;
  master: GainNode;
  // Sound effects route through their own gain so the settings panel can
  // trim them without touching the music (which feeds master directly).
  sfx: GainNode;
  verb: GainNode;
}

let bus: AudioBus | null = null;
let noiseBuffer: AudioBuffer | null = null;
// Ambient attacks and minions must never swallow the player's next cue.
const lastPlay = new Map<SfxName, number>();
const lastAmbient = new Map<SfxName, { at: number; gain: number }>();
function throttled(name: SfxName, gain: number): boolean {
  const min =
    MIN_INTERVAL_MS[name] ??
    (Object.hasOwn(beatFallback, name) || attackFamilyOf(name) ? MIN_ATTACK_INTERVAL_MS : 0);
  if (!min) return false;
  const now = performance.now();
  const ambient = gain < 0.85;
  if (name === 'moon_rain' && now - (lastPlay.get('arrow_hit') ?? -Infinity) < 105) return true;
  if (now - (lastPlay.get(name) ?? -Infinity) < min) return true;
  if (ambient) {
    // One from the edge of hearing never silences the one beside the player:
    // twice as loud as the last goes through.
    const last = lastAmbient.get(name);
    if (last && now - last.at < min * 1.4 && gain < last.gain * 2) return true;
    lastAmbient.set(name, { at: now, gain });
  } else lastPlay.set(name, now);
  return false;
}
let sfxVolume = 1;
// Per-call gain multiplier, set by playSfx/playCastSfx for the voices they
// schedule synchronously; distance attenuation for other units' combat.
let callGain = 1;
// Per-call stereo pan (-1 left to 1 right) and pitch factor, set by playSfx
// for the voices it schedules synchronously: a Clamor heard by bearing, a
// cache's ticks climbing.
let callPan = 0;
let callPitch = 1;

// The voice's way out: through a panner when the call is panned.
function outlet(b: AudioBus, gain: GainNode): void {
  if (callPan !== 0 && typeof b.ctx.createStereoPanner === 'function') {
    const pan = b.ctx.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, callPan));
    gain.connect(pan);
    pan.connect(b.sfx);
  } else gain.connect(b.sfx);
}

// User setting, 0..1; applies live and to a bus built later.
export function setSfxVolume(v: number): void {
  sfxVolume = v;
  if (bus) bus.sfx.gain.value = v;
}

// Lazily builds the shared context, master chain, and reverb loop; also used
// by the music layer so everything shares one output bus.
export function audioBus(): AudioBus | null {
  if (typeof AudioContext === 'undefined') return null;
  if (!bus) {
    const ctx = new AudioContext();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 22;
    comp.ratio.value = 6;
    comp.connect(ctx.destination);
    const master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(comp);
    const sfx = ctx.createGain();
    sfx.gain.value = sfxVolume;
    sfx.connect(master);
    // Small-room reverb: a lowpassed feedback delay fed by a send gain.
    const verb = ctx.createGain();
    verb.gain.value = 0.6;
    const delay = ctx.createDelay(0.5);
    delay.delayTime.value = 0.14;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.42;
    verb.connect(delay);
    delay.connect(lp);
    lp.connect(master);
    lp.connect(feedback);
    feedback.connect(delay);
    const resume = (): void => {
      ctx.resume().catch(() => undefined);
    };
    window.addEventListener('pointerdown', resume, { once: true });
    window.addEventListener('keydown', resume, { once: true });
    bus = { ctx, master, sfx, verb };
    // The recordings decode in the background from the first moment the
    // bus exists; the synthesis covers the seconds until they land.
    void preloadSfxBank(bus);
    void preloadVoiceBank(bus);
  }
  return bus;
}

// Builds the bus early (a screen that will play sounds soon, the Forge
// editor, a match starting), so the bank is decoded by the first cast.
export function preloadSfx(): void {
  audioBus();
}

function getNoise(ctx: AudioContext): AudioBuffer {
  if (!noiseBuffer) {
    const len = ctx.sampleRate;
    noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

interface ToneOpts {
  freq: number;
  dur: number;
  type?: OscillatorType;
  slideTo?: number;
  delay?: number;
  vol?: number;
  attack?: number;
  lpf?: number;
  verb?: number;
}

// One enveloped oscillator voice: optional pitch slide, lowpass, reverb send.
function tone(b: AudioBus, o: ToneOpts): void {
  const t0 = b.ctx.currentTime + (o.delay ?? 0);
  const osc = b.ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.freq * callPitch, t0);
  if (o.slideTo !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(o.slideTo * callPitch, t0 + o.dur);
  }
  const gain = b.ctx.createGain();
  const vol = (o.vol ?? 0.5) * 0.16 * callGain;
  const attack = o.attack ?? 0.005;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  let head: AudioNode = osc;
  if (o.lpf !== undefined) {
    const lp = b.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = o.lpf;
    head.connect(lp);
    head = lp;
  }
  head.connect(gain);
  outlet(b, gain);
  if (o.verb) {
    const send = b.ctx.createGain();
    send.gain.value = o.verb;
    gain.connect(send);
    send.connect(b.verb);
  }
  osc.start(t0);
  osc.stop(t0 + o.dur + 0.05);
}

interface NoiseOpts {
  dur: number;
  freq: number;
  slideTo?: number;
  type?: BiquadFilterType;
  q?: number;
  delay?: number;
  vol?: number;
  attack?: number;
  verb?: number;
}

// One enveloped filtered-noise voice: the texture layer of most sounds.
function noise(b: AudioBus, o: NoiseOpts): void {
  const t0 = b.ctx.currentTime + (o.delay ?? 0);
  const src = b.ctx.createBufferSource();
  src.buffer = getNoise(b.ctx);
  src.loop = true;
  const filter = b.ctx.createBiquadFilter();
  filter.type = o.type ?? 'bandpass';
  filter.Q.value = o.q ?? 1;
  filter.frequency.setValueAtTime(o.freq * callPitch, t0);
  if (o.slideTo !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(o.slideTo * callPitch, t0 + o.dur);
  }
  const gain = b.ctx.createGain();
  const vol = (o.vol ?? 0.5) * 0.16 * callGain;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + (o.attack ?? 0.005));
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  src.connect(filter);
  filter.connect(gain);
  outlet(b, gain);
  if (o.verb) {
    const send = b.ctx.createGain();
    send.gain.value = o.verb;
    gain.connect(send);
    send.connect(b.verb);
  }
  src.start(t0);
  src.stop(t0 + o.dur + 0.05);
}

const MIN_INTERVAL_MS: Partial<Record<SfxName, number>> = {
  cast: 90,
  hit: 120,
  gold: 60,
  deny: 160,
  impact: 70,
  cut_hit: 72,
  crush_hit: 86,
  arrow_hit: 75,
  spell_hit: 95,
  shadow_rush: 115,
  moon_volley: 130,
  eclipse_break: 220,
  moon_rain: 90,
  hurt: 134,
  hurt_light: 205,
  hurt_heavy: 150,
  weapon_air: 86,
  cast_barb: 80,
  towershot: 120,
  warden_swing: 180,
  pyrefang_snap: 180,
  voidmaul_lift: 300,
  voidmaul_slam: 280,
  objective_won: 400,
  objective_lost: 400,
  tick: 60,
  clash: 140,
  chime: 200,
  // Respawn's two seeds call and land on one tick: one sound each.
  whoosh: 300,
  gong: 400,
  boom: 300,
  firefist_hit: 120,
  emberfall_impact: 400,
  wildroot_burst: 400,
  cinder_land: 160,
  guard_land: 160,
  cinder_break: 160,
  guard_sink: 160,
  flurry_blow: 120,
  still_raise: 160,
  still_break: 80,
  jade_step: 185,
  shell_chord: 750,
  grove_impact: 125,
};
const MIN_ATTACK_INTERVAL_MS = 90;

// A cast sound by id: a school (six sonic identities instead of one
// shared whoosh, player review) or any pick from the palette
// (src/sim/content/sounds.ts). The bank plays the recording; the
// synthesis below knows the nine schools and plays a pick through its
// family. gain < 1 for other units' casts, by distance.
export function playCastSfx(school: string, gain = 1, pan = 0): void {
  const b = audioBus();
  if (!b || b.ctx.state === 'suspended' || gain <= 0.02 || sfxVolume === 0) return;
  if (throttled('cast', gain)) return;
  if (playSfxBank(b, `cast_${school}`, gain, 0.15, { pan })) return;
  callPan = pan;
  callGain = Math.min(1.5, gain);
  const j = 0.94 + Math.random() * 0.12;
  switch (castFallback.get(school) ?? castFamilyOf(school)) {
    case 'steel':
      if (school === 'piercing_round' || school === 'horizon_shot') {
        // The mechanism alone is heard if the shot is interrupted.
        const delay = school === 'horizon_shot' ? 0.18 : 0.1;
        noise(b, { dur: 0.042, freq: 3300, q: 0.81, vol: 0.34, attack: 0.001 });
        noise(b, { delay, dur: 0.067, freq: 1270, q: 0.63, vol: 0.53, attack: 0.001 });
        break;
      }
      // A metallic schwing.
      noise(b, { dur: 0.12, freq: 1400 * j, slideTo: 3800 * j, q: 2.2, vol: 0.5 });
      tone(b, { freq: 2300 * j, dur: 0.1, type: 'triangle', vol: 0.18, verb: 0.3 });
      break;
    case 'fire':
      if (school === 'emberfall') {
        // Keep the approach audible until just before the separate 1.30 s detonation.
        noise(b, { dur: 1.28, freq: 1750 * j, slideTo: 420, q: 8, attack: 1.16, vol: 1 });
        noise(b, {
          delay: 0.62,
          dur: 0.66,
          freq: 1250,
          slideTo: 280,
          q: 0.65,
          attack: 0.62,
          vol: 1.4,
        });
        break;
      }
      // A crackling roar.
      noise(b, { dur: 0.3, freq: 1500 * j, slideTo: 300, type: 'lowpass', vol: 0.65, verb: 0.3 });
      tone(b, { freq: 110 * j, slideTo: 65, dur: 0.25, type: 'sawtooth', vol: 0.3, lpf: 500 });
      break;
    case 'life':
      // A warm double chime.
      tone(b, { freq: 660 * j, dur: 0.2, type: 'sine', vol: 0.3, verb: 0.6 });
      tone(b, { freq: 990 * j, dur: 0.25, type: 'sine', delay: 0.06, vol: 0.25, verb: 0.6 });
      break;
    case 'control':
      // A heavy low slam.
      tone(b, {
        freq: 200 * j,
        slideTo: 90,
        dur: 0.3,
        type: 'square',
        vol: 0.4,
        lpf: 600,
        verb: 0.4,
      });
      noise(b, { dur: 0.12, freq: 500, slideTo: 150, type: 'lowpass', vol: 0.5 });
      break;
    case 'wind':
      // A fast breathy sweep.
      noise(b, { dur: 0.22, freq: 900 * j, slideTo: 5200 * j, q: 0.6, vol: 0.55, verb: 0.4 });
      break;
    case 'frost':
      // A glassy crystalline ring over a thin icy hiss.
      tone(b, { freq: 1760 * j, dur: 0.35, type: 'sine', vol: 0.28, verb: 0.7 });
      tone(b, { freq: 2637 * j, dur: 0.3, type: 'triangle', delay: 0.03, vol: 0.14, verb: 0.7 });
      noise(b, { dur: 0.25, freq: 6000, slideTo: 9500, type: 'highpass', vol: 0.18, verb: 0.5 });
      break;
    case 'shadow':
      // A dark hiss drawn inward: a slow-swelling breath closing down,
      // over a sub growl.
      noise(b, {
        dur: 0.32,
        freq: 2200 * j,
        slideTo: 160,
        type: 'lowpass',
        vol: 0.6,
        attack: 0.12,
        verb: 0.5,
      });
      tone(b, {
        freq: 70 * j,
        slideTo: 40,
        dur: 0.36,
        type: 'sawtooth',
        vol: 0.26,
        lpf: 300,
        verb: 0.4,
      });
      break;
    case 'thunder':
      // An instant crack, then the rumble rolling under it.
      noise(b, { dur: 0.05, freq: 3600 * j, slideTo: 900, q: 0.5, vol: 0.9, attack: 0.001 });
      noise(b, { dur: 0.5, freq: 420, slideTo: 80, type: 'lowpass', vol: 0.7, verb: 0.6 });
      tone(b, { freq: 60 * j, slideTo: 34, dur: 0.45, type: 'sine', vol: 0.6 });
      break;
    default:
      // Arcane: the airy whoosh with a shimmer above it.
      noise(b, { dur: 0.26, freq: 350 * j, slideTo: 1800 * j, q: 0.9, vol: 0.6, verb: 0.4 });
      noise(b, {
        dur: 0.18,
        freq: 3200 * j,
        slideTo: 6400,
        q: 1.4,
        vol: 0.18,
        delay: 0.05,
        verb: 0.6,
      });
      break;
  }
  callGain = 1;
  callPan = 0;
}

// How a call is placed: its stereo pan (-1 left to 1 right)
// and a pitch factor (1 the authored one).
export interface SfxPlace {
  pan?: number;
  pitch?: number;
}

// gain scales the whole sound (1 = authored volume); combat events from
// other units pass a distance-attenuated gain so nearby fights are audible
// without the whole map playing at your ear.
export function playSfx(name: SfxName, gain = 1, place: SfxPlace = {}): void {
  const b = audioBus();
  if (!b || b.ctx.state === 'suspended' || gain <= 0.02 || sfxVolume === 0) return;
  if (throttled(name, gain)) return;
  // Low-level swings and distant impacts stay dry and leave the centre
  // free for local hits. No extra send node for each minion in a wave.
  if (playSfxBank(b, name, gain, gain < 0.42 ? 0 : 0.1, place)) return;
  callGain = Math.min(1.5, gain);
  callPan = place.pan ?? 0;
  callPitch = place.pitch ?? 1;

  // A little pitch jitter keeps rapid-fire combat sounds from stuttering
  // like one looped sample.
  const j = 0.92 + Math.random() * 0.16;

  // An attack from the wider palette synthesizes as its family.
  switch (
    Object.hasOwn(beatFallback, name)
      ? beatFallback[name as SpellBeat]
      : (attackFamilyOf(name) ?? name)
  ) {
    case 'cast':
      // Pure air, no oscillator: a body whoosh, a bright breath above it,
      // and a low push underneath.
      noise(b, {
        dur: 0.28,
        freq: 320 * j,
        slideTo: 1500 * j,
        q: 0.8,
        vol: 0.75,
        verb: 0.35,
      });
      noise(b, {
        dur: 0.2,
        freq: 2400 * j,
        slideTo: 5200 * j,
        q: 1.2,
        vol: 0.22,
        delay: 0.04,
        verb: 0.5,
      });
      tone(b, { freq: 95 * j, slideTo: 55, dur: 0.16, type: 'sine', vol: 0.35 });
      break;
    case 'hurt_light':
      noise(b, { dur: 0.075, freq: 1440 * j, slideTo: 320, q: 0.62, vol: 0.42 });
      break;
    case 'hurt_heavy':
      noise(b, { dur: 0.105, freq: 2150 * j, slideTo: 380, q: 0.5, vol: 0.76 });
      tone(b, { freq: 145 * j, slideTo: 49, dur: 0.215, vol: 0.83, attack: 0.002 });
      noise(b, { delay: 0.031, dur: 0.31, freq: 474, slideTo: 121, vol: 0.49 });
      break;
    case 'hurt':
    case 'hit':
      // A soft body thud: dark noise plus a pitched-down thump.
      noise(b, { dur: 0.07, freq: 900 * j, slideTo: 250, type: 'lowpass', vol: 0.6 });
      tone(b, { freq: 170 * j, slideTo: 70, dur: 0.09, type: 'sine', vol: 0.55 });
      break;
    case 'weapon_air':
    case 'swing':
      // A quick air whip for the player's own auto-attacks.
      noise(b, { dur: 0.08, freq: 700 * j, slideTo: 2200 * j, q: 1.1, vol: 0.3 });
      break;
    case 'gunshot':
      // A rifle report: an instant wideband crack, a low powder thump, and
      // a short reverb tail that sells the caliber.
      noise(b, { dur: 0.05, freq: 3200 * j, slideTo: 1100, q: 0.4, vol: 0.85, attack: 0.001 });
      noise(b, {
        dur: 0.18,
        freq: 900 * j,
        slideTo: 180,
        type: 'lowpass',
        vol: 0.55,
        verb: 0.5,
      });
      tone(b, { freq: 150 * j, slideTo: 55, dur: 0.12, type: 'sine', vol: 0.5 });
      break;
    case 'blade':
      // A metallic slash: the whip of air with steel ringing on top.
      noise(b, { dur: 0.1, freq: 1200 * j, slideTo: 3600 * j, q: 1.8, vol: 0.4 });
      tone(b, {
        freq: 2600 * j,
        slideTo: 1800,
        dur: 0.08,
        type: 'triangle',
        vol: 0.16,
        verb: 0.25,
      });
      break;
    case 'heavy':
      // A deep whoosh, then the thud of the weight landing.
      noise(b, { dur: 0.14, freq: 300 * j, slideTo: 900 * j, type: 'lowpass', vol: 0.5 });
      tone(b, { freq: 120 * j, slideTo: 50, dur: 0.14, type: 'sine', delay: 0.06, vol: 0.5 });
      break;
    case 'cast_barb':
    case 'bow':
      // The string's twang and the arrow's hiss leaving it.
      tone(b, { freq: 440 * j, slideTo: 180, dur: 0.09, type: 'triangle', vol: 0.3 });
      noise(b, { dur: 0.16, freq: 2500 * j, slideTo: 5500 * j, q: 1.5, vol: 0.25, delay: 0.02 });
      break;
    case 'bolt':
      // A short arcane zap: a falling square tone with a bright snap.
      tone(b, { freq: 900 * j, slideTo: 300, dur: 0.1, type: 'square', vol: 0.22, lpf: 1800 });
      noise(b, { dur: 0.08, freq: 3000 * j, slideTo: 800, q: 1.2, vol: 0.3 });
      break;
    case 'shadow_rush':
    case 'moon_volley':
      noise(b, { dur: 0.22, freq: 700, slideTo: 3700, q: 1.3, vol: 0.4 });
      break;
    case 'moon_rain':
    case 'arrow_hit':
    case 'cut_hit':
    case 'eclipse_break':
    case 'crush_hit':
    case 'spell_hit':
    case 'impact':
      // The crack of YOUR damage landing on someone else.
      noise(b, { dur: 0.06, freq: 2200 * j, slideTo: 600, q: 1.4, vol: 0.5 });
      tone(b, { freq: 220 * j, slideTo: 110, dur: 0.07, type: 'sine', vol: 0.4 });
      break;
    case 'cinder_land':
    case 'guard_land':
      noise(b, { dur: 0.27, freq: 2900 * j, slideTo: 510, q: 0.72, vol: 0.31, verb: 0.24 });
      tone(b, { freq: 171, slideTo: 59, dur: 0.18, type: 'sine', vol: 0.52 });
      break;
    case 'cinder_break':
      noise(b, { dur: 0.23, freq: 4900 * j, slideTo: 620, q: 1.25, vol: 0.39, verb: 0.22 });
      tone(b, { freq: 226, slideTo: 48, dur: 0.2, type: 'sine', vol: 0.46 });
      break;
    case 'guard_sink':
      noise(b, { dur: 0.33, freq: 390 * j, slideTo: 105, type: 'lowpass', vol: 0.3 });
      break;
    case 'flurry_blow':
      // Rock breaking, and the crown of flame thrown off it.
      noise(b, { dur: 0.05, freq: 2700 * j, slideTo: 800, q: 1, vol: 0.52, attack: 0.001 });
      tone(b, { freq: 164 * j, slideTo: 58, dur: 0.17, type: 'sine', vol: 0.5 });
      noise(b, { dur: 0.6, freq: 1900 * j, slideTo: 380, type: 'lowpass', vol: 0.4, verb: 0.25 });
      break;
    case 'stead_rise':
      // The ground torn, then the iron shutting 170 ms in.
      noise(b, { dur: 0.17, freq: 420 * j, slideTo: 900, vol: 0.36, attack: 0.02 });
      noise(b, { delay: 0.17, dur: 0.05, freq: 2600, q: 1.8, vol: 0.4, attack: 0.001 });
      tone(b, { delay: 0.17, freq: 247, dur: 0.28, type: 'triangle', vol: 0.28, verb: 0.4 });
      break;
    case 'stead_open':
      // Glass thrown, and the iron going back into the ground.
      noise(b, { dur: 0.12, freq: 5200 * j, type: 'highpass', vol: 0.34, attack: 0.001 });
      tone(b, { freq: 1976 * j, dur: 0.22, type: 'triangle', vol: 0.14, verb: 0.5 });
      noise(b, { delay: 0.42, dur: 0.34, freq: 330, slideTo: 110, type: 'lowpass', vol: 0.3 });
      break;
    case 'still_raise':
      // Air drawn up and shut like a lid of glass at 200 ms.
      noise(b, { dur: 0.2, freq: 700 * j, slideTo: 2400, vol: 0.36, attack: 0.12 });
      tone(b, { delay: 0.2, freq: 523, dur: 0.36, type: 'sine', vol: 0.34, verb: 0.5 });
      tone(b, { delay: 0.2, freq: 110, slideTo: 62, dur: 0.16, type: 'sine', vol: 0.45 });
      break;
    case 'still_break':
      noise(b, { dur: 0.07, freq: 4300 * j, slideTo: 1500, q: 0.8, vol: 0.46, attack: 0.001 });
      tone(b, { freq: 523 * j, dur: 0.18, type: 'sine', vol: 0.3, verb: 0.3 });
      break;
    case 'warden_swing':
    case 'jade_step':
      tone(b, { freq: 127 * j, slideTo: 42, dur: 0.24, type: 'sine', vol: 0.6 });
      noise(b, { dur: 0.13, freq: 670, slideTo: 185, q: 0.6, vol: 0.26 });
      tone(b, {
        freq: 691 * j,
        slideTo: 619,
        dur: 0.26,
        type: 'triangle',
        delay: 0.041,
        vol: 0.13,
        verb: 0.31,
      });
      break;
    case 'pyrefang_snap':
    case 'grove_impact':
      noise(b, { dur: 0.089, freq: 1580 * j, slideTo: 530, q: 1.16, vol: 0.21 });
      tone(b, { freq: 235 * j, slideTo: 111, dur: 0.11, type: 'triangle', vol: 0.27 });
      break;
    case 'shell_chord':
      for (const [i, freq] of [392, 587.33, 783.99].entries()) {
        tone(b, { freq, dur: 0.45, delay: i * 0.087, type: 'sine', vol: 0.24, verb: 0.52 });
        tone(b, {
          freq: freq * 2.013,
          dur: 0.19,
          delay: i * 0.087,
          type: 'triangle',
          vol: 0.08,
          verb: 0.32,
        });
      }
      break;
    case 'firefist_hit':
      // A knuckle crack, a low thump under it, and fire roaring off.
      noise(b, { dur: 0.05, freq: 2400 * j, slideTo: 700, q: 1.2, vol: 0.5 });
      tone(b, { freq: 150 * j, slideTo: 55, dur: 0.22, type: 'sine', vol: 0.7 });
      noise(b, { dur: 0.5, freq: 1600 * j, slideTo: 250, type: 'lowpass', vol: 0.45, verb: 0.3 });
      break;
    case 'emberfall_impact':
      // A deep blast, the ground's thump under it, the fire roaring up and
      // a low grind as the spikes sink back.
      noise(b, { dur: 0.08, freq: 1800 * j, slideTo: 400, q: 1, vol: 0.6 });
      tone(b, { freq: 90 * j, slideTo: 35, dur: 0.6, type: 'sine', vol: 0.9 });
      noise(b, { dur: 1.3, freq: 1200 * j, slideTo: 180, type: 'lowpass', vol: 0.55, verb: 0.4 });
      noise(b, { dur: 0.6, freq: 260 * j, slideTo: 120, type: 'lowpass', vol: 0.3, delay: 1.2 });
      break;
    case 'wildroot_burst':
      // The ground heaving, wood tearing up, and a low grind as it sinks.
      tone(b, { freq: 110 * j, slideTo: 45, dur: 0.4, type: 'sine', vol: 0.8 });
      noise(b, { dur: 0.45, freq: 900 * j, slideTo: 300, q: 2, vol: 0.5, verb: 0.3 });
      noise(b, { dur: 0.6, freq: 300 * j, slideTo: 140, type: 'lowpass', vol: 0.3, delay: 1.55 });
      break;
    case 'towershot':
      // A heavy arcane bolt: unmistakably a tower.
      tone(b, { freq: 320 * j, slideTo: 90, dur: 0.16, type: 'sawtooth', vol: 0.5, lpf: 900 });
      noise(b, { dur: 0.1, freq: 1400, slideTo: 400, q: 1, vol: 0.35 });
      break;
    case 'kill':
      // Heavy impact then a two-note glory chime.
      tone(b, { freq: 130, slideTo: 44, dur: 0.35, type: 'sine', vol: 1.0 });
      noise(b, { dur: 0.12, freq: 1800, type: 'highpass', vol: 0.35 });
      tone(b, { freq: 740, dur: 0.22, type: 'triangle', delay: 0.08, vol: 0.32, verb: 0.6 });
      tone(b, { freq: 1108, dur: 0.3, type: 'triangle', delay: 0.18, vol: 0.32, verb: 0.6 });
      break;
    case 'multikill':
      // The weight under a quadrakill and a pentakill: a sub that lands
      // beneath the voice and a slow bright rise behind it. No chime, the
      // kill confirmation already rang one and two would be a jingle.
      tone(b, { freq: 110, slideTo: 34, dur: 0.9, type: 'sine', vol: 1.0 });
      noise(b, { dur: 0.7, freq: 300, slideTo: 2600, q: 1.2, vol: 0.28, verb: 0.7 });
      break;
    case 'death':
      // A long dark fall with a heavy reverb tail.
      tone(b, {
        freq: 240,
        slideTo: 58,
        dur: 0.8,
        type: 'sawtooth',
        vol: 0.4,
        lpf: 850,
        verb: 0.7,
      });
      tone(b, { freq: 120, slideTo: 48, dur: 0.8, type: 'sine', vol: 0.45, verb: 0.4 });
      break;
    case 'gold':
      // A quiet coin glint: two soft partials and a sparkle of noise.
      tone(b, { freq: 1420, dur: 0.06, type: 'triangle', vol: 0.2 });
      tone(b, { freq: 1880, dur: 0.09, type: 'triangle', delay: 0.05, vol: 0.2 });
      noise(b, { dur: 0.05, freq: 6500, type: 'highpass', vol: 0.1 });
      break;
    case 'ping':
      // A sonar blip that echoes through the reverb.
      tone(b, { freq: 920, dur: 0.28, type: 'sine', vol: 0.4, verb: 0.9 });
      tone(b, { freq: 1380, dur: 0.14, type: 'sine', vol: 0.18, verb: 0.7 });
      break;
    case 'tower':
      // Falling masonry: a sub drop, rubble noise, and a crack on top.
      tone(b, { freq: 78, slideTo: 34, dur: 0.9, type: 'sine', vol: 1.0 });
      noise(b, { dur: 0.7, freq: 380, slideTo: 110, type: 'lowpass', vol: 0.7, verb: 0.5 });
      noise(b, { dur: 0.06, freq: 2800, type: 'bandpass', q: 0.8, vol: 0.5 });
      break;
    case 'victory':
      for (const [i, f] of [523.25, 659.25, 783.99, 1046.5].entries())
        tone(b, { freq: f, dur: 0.5, type: 'triangle', delay: i * 0.16, vol: 0.4, verb: 0.6 });
      tone(b, { freq: 261.63, dur: 1.3, type: 'sine', vol: 0.3, attack: 0.2, verb: 0.5 });
      break;
    case 'defeat':
      for (const [i, f] of [440, 349.23, 293.66, 220].entries())
        tone(b, { freq: f, dur: 0.6, type: 'sine', delay: i * 0.22, vol: 0.4, verb: 0.6 });
      break;
    case 'objective_lost':
    case 'deny':
      // The classic double buzz: "you cannot do that".
      tone(b, { freq: 138, dur: 0.07, type: 'square', vol: 0.4, lpf: 520 });
      tone(b, { freq: 118, dur: 0.09, type: 'square', delay: 0.1, vol: 0.4, lpf: 520 });
      break;
    case 'objective_won':
    case 'levelup':
      // A bright ascending arpeggio with shimmer.
      for (const [i, f] of [392, 523.25, 659.25, 783.99].entries())
        tone(b, { freq: f, dur: 0.3, type: 'triangle', delay: i * 0.07, vol: 0.35, verb: 0.5 });
      noise(b, { dur: 0.4, freq: 7000, type: 'highpass', vol: 0.08, attack: 0.1, verb: 0.6 });
      break;
    case 'buy':
      // A till click plus a two-coin chime.
      noise(b, { dur: 0.04, freq: 1300, type: 'bandpass', q: 2, vol: 0.4 });
      tone(b, { freq: 990, dur: 0.08, type: 'triangle', vol: 0.28 });
      tone(b, { freq: 1480, dur: 0.11, type: 'triangle', delay: 0.06, vol: 0.28, verb: 0.3 });
      break;
    case 'chest':
      // A heavy lid thrown back: the wood's knock, the hinge's creak, and
      // a shower of gold glints climbing over it.
      tone(b, { freq: 150, slideTo: 70, dur: 0.18, type: 'sine', vol: 0.7 });
      noise(b, { dur: 0.14, freq: 700, slideTo: 260, type: 'lowpass', vol: 0.5 });
      noise(b, { dur: 0.22, freq: 1600, slideTo: 2400, q: 6, vol: 0.18, delay: 0.03 });
      for (const [i, f] of [1318.5, 1760, 2093, 2637].entries()) {
        tone(b, {
          freq: f,
          dur: 0.22,
          type: 'triangle',
          delay: 0.08 + i * 0.05,
          vol: 0.2,
          verb: 0.6,
        });
      }
      noise(b, { dur: 0.5, freq: 7000, type: 'highpass', vol: 0.1, delay: 0.08, verb: 0.6 });
      break;
    case 'tick':
      // A latch working loose: a dry wooden click with a bright edge, its
      // pitch climbing with every tick of the opening (SfxPlace.pitch).
      noise(b, { dur: 0.035, freq: 2600, q: 3, vol: 0.5, attack: 0.001 });
      tone(b, { freq: 880, dur: 0.07, type: 'triangle', vol: 0.3 });
      break;
    case 'crack':
      // The opening broken: a split of wood and a falling buzz.
      noise(b, { dur: 0.06, freq: 2000, slideTo: 500, q: 0.8, vol: 0.8, attack: 0.001 });
      tone(b, { freq: 330, slideTo: 140, dur: 0.22, type: 'sawtooth', vol: 0.3, lpf: 900 });
      break;
    case 'completed':
      // An item finished: an anvil's ring under a rising fifth.
      tone(b, { freq: 1046.5, dur: 0.5, type: 'triangle', vol: 0.32, verb: 0.7 });
      tone(b, { freq: 1568, dur: 0.6, type: 'sine', delay: 0.09, vol: 0.28, verb: 0.7 });
      tone(b, { freq: 2093, dur: 0.7, type: 'sine', delay: 0.18, vol: 0.18, verb: 0.8 });
      noise(b, { dur: 0.05, freq: 3400, q: 2, vol: 0.35, attack: 0.001 });
      break;
    case 'toll':
      // The Dusk closing: a deep bell, its inharmonic partials ringing
      // long into the hall.
      tone(b, { freq: 82, dur: 2.6, type: 'sine', vol: 0.9, attack: 0.01, verb: 0.8 });
      tone(b, { freq: 164 * 1.19, dur: 2.0, type: 'sine', vol: 0.32, verb: 0.8 });
      tone(b, { freq: 82 * 2.76, dur: 1.4, type: 'triangle', vol: 0.18, verb: 0.9 });
      noise(b, { dur: 0.08, freq: 600, type: 'lowpass', vol: 0.4 });
      break;
    case 'land':
      // Boots into the ground after the drop: a sub thud and dust.
      tone(b, { freq: 90, slideTo: 32, dur: 0.45, type: 'sine', vol: 1.0 });
      noise(b, { dur: 0.5, freq: 900, slideTo: 140, type: 'lowpass', vol: 0.6, verb: 0.4 });
      break;
    case 'voidmaul_lift':
    case 'whoosh':
      // Something big falling through the sky.
      noise(b, { dur: 0.9, freq: 300, slideTo: 2600, q: 0.7, vol: 0.55, attack: 0.5, verb: 0.5 });
      tone(b, { freq: 60, slideTo: 38, dur: 0.6, type: 'sine', delay: 0.7, vol: 0.6 });
      break;
    case 'clash':
      // Steel far off: two metal rings and a dull impact, softened by the
      // distance (the gain) and placed by bearing (the pan).
      noise(b, { dur: 0.08, freq: 2400, q: 2.5, vol: 0.5, attack: 0.001 });
      tone(b, { freq: 1900, slideTo: 1500, dur: 0.25, type: 'triangle', vol: 0.18, verb: 0.6 });
      tone(b, { freq: 2650, dur: 0.2, type: 'sine', delay: 0.11, vol: 0.12, verb: 0.6 });
      noise(b, { dur: 0.18, freq: 500, slideTo: 160, type: 'lowpass', vol: 0.4, delay: 0.1 });
      break;
    case 'warden_rise':
    case 'pyrefang_rise':
    case 'voidmaul_rise':
    case 'gong':
      // A Seedfall called: a struck bronze gong, brighter and shorter than
      // the Dusk's toll, its partials shimmering apart.
      tone(b, { freq: 196, dur: 2.2, type: 'sine', vol: 0.6, attack: 0.004, verb: 0.8 });
      tone(b, { freq: 196 * 2.41, dur: 1.6, type: 'sine', vol: 0.26, verb: 0.85 });
      tone(b, { freq: 196 * 3.93, dur: 1.1, type: 'triangle', vol: 0.12, verb: 0.9 });
      tone(b, {
        freq: 196 * 5.4,
        slideTo: 196 * 5.3,
        dur: 0.8,
        type: 'sine',
        vol: 0.08,
        verb: 0.9,
      });
      noise(b, { dur: 0.05, freq: 1400, q: 1.2, vol: 0.35, attack: 0.001 });
      break;
    case 'voidmaul_slam':
    case 'boom':
      // A seed's impact: a deep detonation, the ground's rumble after it,
      // and a crack of splinters on top.
      tone(b, { freq: 70, slideTo: 24, dur: 1.1, type: 'sine', vol: 1.0, attack: 0.002 });
      noise(b, { dur: 1.3, freq: 700, slideTo: 90, type: 'lowpass', vol: 0.8, verb: 0.6 });
      noise(b, { dur: 0.12, freq: 2600, slideTo: 900, q: 0.9, vol: 0.45, attack: 0.001 });
      break;
    case 'lastlight':
      // The Last light: a low drum, then a brass-like call rising a fifth,
      // held, so it reads over the Dusk's toll on the same moment.
      tone(b, { freq: 55, slideTo: 40, dur: 0.5, type: 'sine', vol: 0.9, attack: 0.003 });
      noise(b, { dur: 0.25, freq: 400, slideTo: 120, type: 'lowpass', vol: 0.5 });
      tone(b, {
        freq: 293.66,
        dur: 0.5,
        type: 'sawtooth',
        delay: 0.12,
        vol: 0.16,
        lpf: 1400,
        verb: 0.6,
      });
      tone(b, {
        freq: 440,
        dur: 1.2,
        type: 'sawtooth',
        delay: 0.5,
        vol: 0.2,
        lpf: 1600,
        verb: 0.7,
      });
      tone(b, { freq: 880, dur: 1.0, type: 'triangle', delay: 0.5, vol: 0.08, verb: 0.8 });
      break;
    case 'chime':
      // A column of light standing up: a high glassy bell and its octave.
      tone(b, { freq: 1567.98, dur: 0.9, type: 'sine', vol: 0.32, verb: 0.9 });
      tone(b, { freq: 2349.3, dur: 0.7, type: 'sine', delay: 0.08, vol: 0.2, verb: 0.9 });
      tone(b, { freq: 3135.96, dur: 0.5, type: 'triangle', delay: 0.16, vol: 0.1, verb: 0.9 });
      break;
    default:
      break;
  }
  callGain = 1;
  callPan = 0;
  callPitch = 1;
}
