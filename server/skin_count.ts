// What a match's seats still owe the takedown count of the earned skins
// (CONTEXT.md: Earned skin): a seat's takedowns are counted once, whether it
// is left, lost to a dropped connection or played to the end.

export class SkinCount {
  private readonly counted = new Map<number, number>();

  // The seat is taken mid-match: what its champion scored before is not theirs.
  seated(owner: number, total: number): void {
    this.counted.set(owner, total);
  }

  // What is not counted yet of the owner's total, counted from now on.
  take(owner: number, total: number): number {
    const done = this.counted.get(owner) ?? 0;
    this.counted.set(owner, Math.max(done, total));
    return Math.max(0, total - done);
  }

  // The field a finished seat adds to its Finish (server/progress.ts): only
  // when part of the total was counted before.
  rest(owner: number, total: number): { uncounted?: number } {
    const fresh = this.take(owner, total);
    return fresh === total ? {} : { uncounted: fresh };
  }
}
