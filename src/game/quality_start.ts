// What a match's picture starts on, settled before its context is made.
// The ladder (quality_ladder.ts) finds a slow page out by drawing it, from
// the top, and what only a new context can leave out waits for a later
// match (quality_memory.ts): a player on a slow computer or phone had no
// way to say so themselves. The settings give one: Low starts on the
// floor, leanest, from the first frame, as ?quality=low does; High holds
// the device's best whatever the frames; Auto leaves it to the ladder.
// The address's ?quality= stands over the setting. Pure, so
// tests/quality_start.test.ts pins the rules.
//
// Whether the browser draws its 3D without a graphics card
// (page_start.ts) changes nothing here yet: it is told to the seat report
// beside the frames, to see what such a page draws before a rule is made
// of it.

import type { LadderPin } from './map_quality';

export type GraphicsSetting = 'auto' | 'low' | 'high';

export const GRAPHICS_CHOICES: readonly { value: GraphicsSetting; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'low', label: 'Low' },
  { value: 'high', label: 'High' },
];

// A choice kept in storage: one of the three, Auto for anything else.
export function clampGraphics(v: unknown): GraphicsSetting {
  return v === 'low' || v === 'high' ? v : 'auto';
}

export interface StartFacts {
  // The address's ?quality=, if any (map_quality.ts ladderOverride).
  asked: LadderPin | null;
  // The player's choice in the settings.
  setting: GraphicsSetting;
  // The browser draws its 3D without a graphics card: told, not acted on.
  software: boolean;
}

// What the dial is made with (render/quality_dial.ts): the rung held, or
// null for the ladder.
export function startPin(f: Pick<StartFacts, 'asked' | 'setting'>): LadderPin | null {
  if (f.asked !== null) return f.asked;
  if (f.setting === 'low') return 'low';
  if (f.setting === 'high') return 'full';
  return null;
}

// Whether the ground's light model is the one to fetch whatever the device
// (map_quality.ts): a player who chose Low draws it into a picture too
// small to show the finer textures, and holds a seventh of them. The
// address's ?quality= says nothing of the ground; ?map= does.
export function startsLight(setting: GraphicsSetting): boolean {
  return setting === 'low';
}
