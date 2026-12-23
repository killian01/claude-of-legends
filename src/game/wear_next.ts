// "Play it now": the skin the next match is asked to be played in, once.
// Set from the moment a skin is earned (src/ui/skin_reward.ts), taken by
// whichever pick comes next (champion select, or a mode that replays its
// own pick).

export interface Wear {
  championId: string;
  skin: number;
}

let next: Wear | null = null;

export function wearNext(championId: string, skin: number): void {
  next = { championId, skin };
}

// Taken by champion select, which opens on the champion wearing it.
export function takeWear(): Wear | null {
  const wear = next;
  next = null;
  return wear;
}

// A replayed pick with the earned skin on, when the ask is for its champion.
export function wornNext<T extends Wear>(pick: T): T {
  const wear = next;
  if (!wear || wear.championId !== pick.championId) return pick;
  next = null;
  return { ...pick, skin: wear.skin };
}
