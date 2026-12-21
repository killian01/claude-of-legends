import type { ServerMsg } from './protocol';
import type { StatsWindow } from './stats';

// One object per attempted match, owned by the current quick-pick loop.
// No persistent token or join to seat reports. Only the time of a direct
// replay click crosses to the following attempt.
export const REPLAY_WINDOW_MS = 120_000;
type Screen = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
export type SoloEntry = 'pick' | 'again' | 'other' | 'resume';

export class SoloSession {
  private drawn = false;
  private uncovered = false;
  private result = false;
  private shown = false;
  private offered = false;
  private closed = false;

  constructor(
    private readonly clickedAt: number | null,
    private readonly doc: Screen,
    private readonly win: StatsWindow,
    private readonly now: () => number,
    private readonly entry: SoloEntry,
  ) {
    doc.addEventListener('visibilitychange', this.observe);
  }

  private count(event: 'solo_shown' | 'solo_card' | 'solo_again', replay?: boolean) {
    try {
      if (replay === undefined) this.win.umami?.track(event);
      else this.win.umami?.track(event, { replay, entry: this.entry });
    } catch {
      // Neither a tracker failure nor a blocked tracker can hold up play.
    }
  }

  private observe = (): void => {
    if (this.closed || !this.uncovered || this.doc.visibilityState !== 'visible') return;
    if (this.result) {
      if (!this.offered) this.count('solo_card');
      this.offered = true;
    } else if (this.drawn && !this.shown) {
      this.shown = true;
      const elapsed = this.clickedAt === null ? Infinity : this.now() - this.clickedAt;
      this.count(
        'solo_shown',
        this.entry === 'again' && elapsed >= 0 && elapsed <= REPLAY_WINDOW_MS,
      );
    }
  };

  // A result can arrive while the shader warmup still covers the page.
  // Removing that cover alone never confirms a game frame.
  reveal(): void {
    this.uncovered = true;
    this.observe();
  }

  watch(drawn: Promise<void>): void {
    // The joining screen also has a timeout. Only the renderer can confirm
    // a frame. A reconnect uses the same presentation.
    void drawn.then(
      () => {
        this.drawn = true;
        this.observe();
      },
      () => {},
    );
  }

  card(): void {
    this.result = true;
    this.observe();
  }

  finish(again: boolean): number | null {
    if (this.closed) return null;
    this.observe();
    this.closed = true;
    this.doc.removeEventListener('visibilitychange', this.observe);
    if (!again || !this.offered) return null;
    const at = this.now();
    this.count('solo_again');
    return at;
  }
}

export type SeatRules = Extract<ServerMsg, { t: 'match_start' }>['royale'];

export function soloSession(
  rules: SeatRules,
  previous: number | null,
  entry: Exclude<SoloEntry, 'resume'>,
): SoloSession | null {
  if (rules?.v !== 'respawn' || rules.c || rules.tf) return null;
  return new SoloSession(
    previous,
    document,
    window as StatsWindow,
    () => performance.now(),
    rules.resumed ? 'resume' : entry,
  );
}
