// The order a 5v5's downloads take on the way to its first frame, and how
// long the match waits on the champion models once the map is in. The Star
// Orchard's model is the one download a match cannot open without; the
// champion models are not (the renderer stands the figure in and swaps the
// rig in when it lands, renderer.ts upgradeChampionView). On a slow line the
// two used to share it: the select started every model and spell effect at
// once beside a map still coming, so the map came in last, and the card
// then waited on every model to its end, however long that took. So the
// select starts the models once the map has settled, and the card waits on
// them for CHAMPION_GRACE_MS at most. On a quick line nothing changes: the
// map is usually in before the select, and the models before the grace
// runs out. Pure but for what it is handed, so tests/model_grace.test.ts
// can drive it with a made-up clock.

// How long the loading card waits on the champion models once the map is
// in, before the match opens with the stand-in figure for any still coming.
export const CHAMPION_GRACE_MS = 10_000;
// The battle royale's card waits for the player's own champion, the one
// body always in the picture, and gives the rest of the roster this long:
// fifty champions are spread over a planet, a handful in view at the
// landing, and each one still coming stands in as the figure until its
// model lands.
export const ROYALE_GRACE_MS = 3000;

// Starts the champion models once the map's download has settled, either
// way: a map that fails is the card's to say, never a reason to hold the
// models back. Resolves once they have been started.
export async function modelsAfterMap(
  map: () => Promise<unknown>,
  startModels: () => void,
): Promise<void> {
  try {
    await map();
  } catch {
    // The loading card asks for the map again and says why it failed.
  }
  startModels();
}

export interface GraceTimer {
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

// Waits for the work, or for the grace to run out, whichever comes first.
// Resolves true when the work was done in time, false when the grace ran
// out first; a work that fails counts as done (the models fail soft).
export function withinGrace(
  work: Promise<unknown>,
  ms: number,
  timer: GraceTimer,
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const handle = timer.set(() => {
      if (settled) return;
      settled = true;
      resolve(false);
    }, ms);
    const done = (): void => {
      if (settled) return;
      settled = true;
      timer.clear(handle);
      resolve(true);
    };
    work.then(done, done);
  });
}
