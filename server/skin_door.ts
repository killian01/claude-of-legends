// The door every skin choice goes through (CONTEXT.md: Earned skin): the 5v5
// select, the private lobbies, the battle royale, Thornfray and a bot's
// form. A locked skin asked for falls back to the default.

import { wearableSkin } from '../src/net/earned_skins';
import type { Progress } from '../src/net/progress';
import { earnedSkinIndex } from '../src/sim/content/skins';

// The skin an owner (an account, or a Guest's negative id) may wear.
export type Wearable = (owner: number, championId: string, skin: number) => number;

// What a door with nobody to ask answers: nothing earned is worn.
export const refuseEarned: Wearable = (_owner, championId, skin) =>
  wearableSkin(null, championId, skin);

// The record is read only when the earned skin is the one asked for: a record
// seeded from the match log costs a pass over it.
export function skinDoor(progressOf: (owner: number) => Progress | null | undefined): Wearable {
  return (owner, championId, skin) =>
    skin === earnedSkinIndex(championId) ? wearableSkin(progressOf(owner), championId, skin) : skin;
}

// A pick as its owner may wear it.
export function dressed<T extends { championId: string; skin: number }>(
  wearable: Wearable | undefined,
  owner: number,
  pick: T,
): T {
  return { ...pick, skin: (wearable ?? refuseEarned)(owner, pick.championId, pick.skin) };
}
