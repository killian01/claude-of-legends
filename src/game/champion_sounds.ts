// An explicit creator pick comes first. The roster then draws on its
// weapons and spell themes, falling back to the school and model.

import { schoolTagOf } from '../render/ability_vfx';
import type { AbilityDef } from '../sim/combat/casting';
import type { AttackSoundId } from '../sim/content/sounds';

const weapons: Record<string, AttackSoundId> = {
  ashvyn: 'bow',
  dain: 'punch',
  elowen: 'spell',
  fenn: 'dagger',
  korrath: 'heavy',
  maera: 'staff',
  ostrand: 'blade',
  rhoka: 'claw',
  sylra: 'whip',
  torv: 'blunt',
  vesk: 'gunshot',
  ysmer: 'bolt',
};

const spells: Record<string, string> = {
  fenn_Q: 'shroud',
  fenn_W: 'twin',
  fenn_E: 'shroud',
  fenn_R: 'shroud',
  ashvyn_Q: 'draw',
  ashvyn_W: 'shroud',
  ashvyn_E: 'barb',
  ashvyn_R: 'eclipse',
};

export function castSoundOf(ability: AbilityDef, tag = ''): string {
  return ability.sound ?? spells[tag] ?? schoolTagOf(ability.spec);
}

export function attackSoundOf(
  def: { id?: string; attackSound?: AttackSoundId } | null | undefined,
  firearm: boolean,
): AttackSoundId {
  if (def?.attackSound) return def.attackSound;
  if (firearm) return 'gunshot';
  return def?.id && Object.hasOwn(weapons, def.id) ? weapons[def.id]! : 'swing';
}

// During a melee windup only the moving weapon is audible. A hit comes
// separately when damage is confirmed, so a miss can never sound like a blow.
export function windupSoundOf(def: Parameters<typeof attackSoundOf>[0], firearm: boolean) {
  const weapon = attackSoundOf(def, firearm);
  if (!def?.attackSound && !firearm) {
    if (def?.id === 'ashvyn') return { name: 'cast_barb', pitch: 1.13 } as const;
    const contact = contactSoundOf(weapon);
    if (contact === 'cut_hit' || contact === 'crush_hit') {
      const pitch =
        weapon === 'dagger' ? 1.24 : weapon === 'punch' ? 1.07 : contact === 'cut_hit' ? 1 : 0.79;
      return { name: 'weapon_air', pitch } as const;
    }
  }
  return { name: weapon, pitch: 1 };
}

export function contactSoundOf(weapon: AttackSoundId) {
  switch (weapon) {
    case 'blade':
    case 'dagger':
    case 'claw':
    case 'whip':
      return 'cut_hit';
    case 'punch':
    case 'blunt':
    case 'heavy':
      return 'crush_hit';
    case 'bow':
    case 'crossbow':
    case 'throw':
      return 'arrow_hit';
    case 'staff':
    case 'spell':
    case 'bolt':
      return 'spell_hit';
    default:
      return 'impact';
  }
}
