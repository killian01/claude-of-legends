// The two sigils a house bot brings to the 5v5, by its champion: the escape
// and the heal, but for the fighters who walk through the enemy's shots to
// reach them, who bring the Stillward (docs/design/stillward.md) in place of
// the escape. The battle royale and the Thornfray deal theirs from the
// match's seed.

const WADE_IN: ReadonlySet<string> = new Set(['dain', 'ostrand']);

// A lineup with each house bot holding its own two; anyone else keeps theirs.
export function armHouseBots<
  P extends { championId: string; sigils: [string, string]; bot?: unknown },
>(picks: readonly P[]): P[] {
  return picks.map((p) => (p.bot ? { ...p, sigils: houseSigils(p.championId) } : p));
}

export function houseSigils(championId: string): [string, string] {
  return [WADE_IN.has(championId) ? 'stillward' : 'riftstep', 'mend'];
}
