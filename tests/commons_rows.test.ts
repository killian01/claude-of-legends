import { describe, expect, it } from 'vitest';
import type { ChatRow, LiveRow } from '../src/net/commons';
import {
  AWAY_MS,
  afterRead,
  CALM_MS,
  type CommonsState,
  EMPTY,
  mutedWords,
  placeName,
  readEvery,
  shownRows,
  TALK_MS,
} from '../src/ui/commons_rows';

const T = 1_700_000_000_000;
let id = 0;
const row = (name: string, over: Partial<ChatRow>): ChatRow => ({
  id: ++id,
  at: T + id * 1000,
  ref: `ref ${name}`,
  name,
  kind: 'won',
  ...over,
});
const state = (rows: ChatRow[], live: LiveRow[] = []): CommonsState => ({ ...EMPTY, rows, live });
const said = (s: CommonsState, now = T) =>
  shownRows(s, now).map((r) => `${r.face.name} ${r.text}${r.join ? ' [Join]' : ''}`);

describe('the rows of the Commons', () => {
  it('says each thing somebody did in one short line', () => {
    const at = (over: Partial<ChatRow>) => said(state([row('Ash', over)]))[0];
    expect(at({ place: 'team_takedowns' })).toBe('Ash won Team Takedowns');
    expect(at({ place: 'classic' })).toBe('Ash won a 5v5');
    expect(at({ place: 'classic', kind: 'played' })).toBe('Ash played a 5v5');
    expect(at({ place: 'respawn', mark: 'first' })).toBe('Ash first victory in Battle Royale');
    expect(at({ place: 'respawn', kind: 'played', mark: 'best', n: 14, champion: 'sylra' })).toBe(
      'Ash new best: 14 with Sylra',
    );
    expect(at({ place: 'points', mark: 'Briarheart' })).toBe(
      'Ash earned Briarheart, won Hold the Points',
    );
    expect(at({ kind: 'lobby' })).toBe('Ash opened a lobby');
    expect(at({ place: 'classic', kind: 'started' })).toBe('Ash started a 5v5');
    expect(at({ place: 'hunt', kind: 'started' })).toBe('Ash started The Hunt');
    expect(placeName('thornfray')).toBe('Thornfray');
  });

  it('says a match began until it says how it went', () => {
    const start = row('Ash', { place: 'classic', kind: 'started' });
    expect(said(state([start, row('Ash', { place: 'classic', kind: 'played' })]))).toEqual([
      'Ash played a 5v5',
    ]);
    expect(said(state([start, row('Ash', { place: 'hunt', kind: 'started' })]))).toEqual([
      'Ash started 2 matches',
    ]);
    // Somebody else's row in between leaves both.
    expect(
      said(state([start, row('Rain', { place: 'hunt' }), row('Ash', { place: 'classic' })])),
    ).toEqual(['Ash started a 5v5', 'Rain won The Hunt', 'Ash won a 5v5']);
  });

  it('folds a run of one person into one row, the rarest first', () => {
    const run = state([
      row('Ash', { place: 'hunt', kind: 'played' }),
      row('Ash', { place: 'hunt', mark: 'best', n: 3 }),
      row('Ash', { place: 'hunt', mark: 'best', n: 9 }),
      row('Rain', { place: 'classic' }),
      row('Ash', { place: 'respawn', kind: 'played' }),
      row('Ash', { place: 'classic', kind: 'played' }),
      row('Rain', { place: 'classic' }),
      row('Rain', { place: 'classic' }),
    ]);
    expect(said(run)).toEqual([
      'Ash new best: 9, won 2 matches in The Hunt',
      'Rain won a 5v5',
      'Ash played 2 matches',
      'Rain won 2 matches in 5v5',
    ]);
    const shown = shownRows(run, T);
    // The newest time of the run, and a key that holds while it grows.
    expect(shown[0]!.at).toBe(run.rows[2]!.at);
    const grown = state([...run.rows, row('Rain', { place: 'points' })]);
    expect(shownRows(grown, T).map((r) => r.key)).toEqual(shown.map((r) => r.key));
  });

  it('never folds what somebody wrote', () => {
    const talk = state([
      row('Ash', { place: 'classic' }),
      row('Ash', { kind: 'say', text: 'gg' }),
      row('Ash', { kind: 'say', text: 'again?' }),
      row('Ash', { place: 'classic' }),
    ]);
    const shown = shownRows(talk, T);
    expect(shown.map((r) => r.text)).toEqual(['won a 5v5', 'gg', 'again?', 'won a 5v5']);
    expect(shown.map((r) => r.bright)).toEqual([false, true, true, false]);
    // Only what somebody else wrote can be reported.
    expect(shown.map((r) => r.line !== undefined)).toEqual([false, true, true, false]);
    const mine = state([row('Me', { kind: 'say', text: 'hi', mine: true })]);
    expect(shownRows(mine, T)[0]!.line).toBeUndefined();
  });

  it('puts Join on what can be joined, while it can', () => {
    const until = T + 600_000;
    const call = row('Ash', { kind: 'call', place: 'points', until });
    const answer = row('Rain', { kind: 'answer', place: 'points', to: 'you', until: T + 60_000 });
    const s = state(
      [call, answer],
      [
        { ref: 'a', name: 'Fern', at: T, place: 'classic', duel: true },
        { ref: 'b', name: 'Moss', at: T + 1, place: 'hunt' },
        { ref: 'c', name: 'Vale', at: T + 2, place: 'respawn', playing: true },
        { ref: 'd', name: 'Reed', at: T + 3, place: 'classic' },
        { ref: 'e', name: 'Me', at: T + 4, place: 'classic', duel: true, mine: true },
      ],
    );
    expect(said(s)).toEqual([
      'Fern is looking for a 5v5 [Join]',
      'Moss is waiting in The Hunt [Join]',
      'Vale is playing Battle Royale [Join]',
      'Reed is waiting for a 5v5 [Join]',
      'Me is looking for a 5v5',
      'Ash wants to play Hold the Points [Join]',
      'Rain joins you [Join]',
    ]);
    expect(shownRows(s, T)[0]!.join).toEqual({ place: 'classic', duel: true });
    expect(shownRows(s, T)[5]!.join).toEqual({ place: 'points', call: call.id });
    expect(said(s, T + 60_000).slice(-2)).toEqual([
      'Ash wants to play Hold the Points [Join]',
      'Rain joins you',
    ]);
    expect(said(s, until).slice(-2)).toEqual([
      'Ash wants to play Hold the Points',
      'Rain joins you',
    ]);
  });

  it('says what somebody does now in place of what they did just before', () => {
    const won = row('Ash', { place: 'hunt' });
    const s = state([won], [{ ref: won.ref, name: 'Ash', at: won.at + 5, place: 'hunt' }]);
    expect(said(s)).toEqual(['Ash is waiting in The Hunt [Join]']);
  });

  it('adds what is new to what it holds, and starts over when told to', () => {
    const a = row('Ash', { kind: 'say', text: 'a' });
    const b = row('Ash', { kind: 'say', text: 'b' });
    const view = { cursor: '1', rows: [a], live: [], writing: true };
    const one = afterRead(EMPTY, { ...view, full: true });
    const two = afterRead(one, { ...view, cursor: '2', rows: [b], mutedUntil: T });
    expect(two.rows.map((r) => r.text)).toEqual(['a', 'b']);
    expect(two).toMatchObject({ cursor: '2', mutedUntil: T });
    // The same row twice stands once; an unmuted reader reads as one.
    const again = afterRead(two, { ...view, rows: [b] });
    expect(again.rows).toHaveLength(2);
    expect(again.mutedUntil).toBeUndefined();
    expect(afterRead(again, { ...view, full: true }).rows.map((r) => r.text)).toEqual(['a']);
  });

  it('says until when somebody may not write, with the day when it is not today', () => {
    const noon = new Date(2026, 11, 22, 12).getTime();
    expect(mutedWords(noon + 3_600_000, noon)).toMatch(/^You cannot write until \D*\d{1,2}.*\.$/);
    expect(mutedWords(noon + 6 * 86_400_000, noon)).toMatch(/until \p{L}+, /u);
  });

  it('reads often while people talk or the reader writes, seldom out of sight', () => {
    const quiet = state([
      row('Ash', {}),
      row('Bo', { kind: 'say', text: 'hi', at: T - 6 * 60_000 }),
    ]);
    const talk = state([row('Bo', { kind: 'say', text: 'hi', at: T - 60_000 })]);
    expect(readEvery(quiet, true, false, T)).toBe(CALM_MS);
    expect(readEvery(quiet, true, true, T)).toBe(TALK_MS);
    expect(readEvery(talk, true, false, T)).toBe(TALK_MS);
    expect(readEvery(talk, false, false, T)).toBe(AWAY_MS);
  });
});
