// The aim preview's colour while a spell is held: the genre's targeting
// blue, and red while a flight (a dash) is aimed where its straight line
// crosses a ledge or a wall (src/sim/combat/dash_line.ts). The sim refuses
// such a press before anything is paid, and the HUD says why once it is
// let go (game/boot.ts's cast gate); the red says it before, while the
// aim can still be turned to open ground.

import type { AbilityKey, Vec2 } from '../sim/types';

export const AIM_OPEN_COLOR = 0x5fb8e8;
export const AIM_BLOCKED_COLOR = 0xe8553f;

export function aimColor(blocked: boolean): number {
  return blocked ? AIM_BLOCKED_COLOR : AIM_OPEN_COLOR;
}

// A skillshot's or a flight's path is a faint band over the ground; a
// refused one is drawn stronger, so the red reads on bright stone.
export function aimGuideOpacity(blocked: boolean): number {
  return blocked ? 0.45 : 0.22;
}

// The question the preview asks each frame, or none: only a flight is
// ever refused for its line, and only a world that can tell is asked.
export function blockedAimCheck(
  world: { flightRefused?(unitId: number, key: AbilityKey, aim: Vec2): boolean },
  unitId: number,
  key: AbilityKey,
  kind: string,
): ((aim: Vec2) => boolean) | undefined {
  if (kind !== 'dash' || !world.flightRefused) return undefined;
  return (aim) => world.flightRefused?.(unitId, key, aim) ?? false;
}
