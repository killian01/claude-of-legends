// The Star Orchard's model starts downloading from the landing and the
// home, a few seconds after they show, so the first 5v5 waits less for it
// at the match's door. The queue and the select alone are often shorter
// than the download: the queue starts by itself after a short count, and a
// quick pick locks in within seconds. The wait before it starts lets a
// page that is only glanced at go without it, and a browser that asks to
// save data, or a line the browser calls 2G, is never handed it unasked:
// there the download starts with the play path, as before. Pure but for
// the clock it is handed, so tests/map_warmup.test.ts can drive it.

// How long the landing or the home has shown before the model is asked for.
export const WARMUP_DELAY_MS = 2500;

// What the browser says about the line (the Network Information API, not
// on every browser: absent reads as nothing known).
export interface LineHints {
  saveData: boolean;
  effectiveType: string | null;
}

interface NetworkInformationLike {
  saveData?: unknown;
  effectiveType?: unknown;
}

export function readLineHints(nav: object | undefined): LineHints {
  const conn = ((nav as { connection?: unknown } | undefined)?.connection ??
    null) as NetworkInformationLike | null;
  if (conn === null || typeof conn !== 'object') return { saveData: false, effectiveType: null };
  return {
    saveData: conn.saveData === true,
    effectiveType: typeof conn.effectiveType === 'string' ? conn.effectiveType : null,
  };
}

const SLOW_TYPES = new Set(['slow-2g', '2g']);

// Whether the model may be fetched before anyone asked to play.
export function warmsUp(hints: LineHints): boolean {
  if (hints.saveData) return false;
  return hints.effectiveType === null || !SLOW_TYPES.has(hints.effectiveType);
}

export interface WarmupDeps {
  setTimer: (fn: () => void, ms: number) => unknown;
  start: () => void;
}

// One warm-up per page however many screens ask: the first ask on a line
// that allows it sets the timer, every later ask is a no-op. Returns
// whether this ask set it.
export function makeWarmup(deps: WarmupDeps): (hints: LineHints) => boolean {
  let asked = false;
  return (hints) => {
    if (asked || !warmsUp(hints)) return false;
    asked = true;
    deps.setTimer(deps.start, WARMUP_DELAY_MS);
    return true;
  };
}
