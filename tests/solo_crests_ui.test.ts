import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STARTER_COLLECTION } from '../server/laurels';
import { DAY, missionsAt } from '../src/net/missions';
import type { Progress } from '../src/net/progress';
import type { ScoreRow } from '../src/sim/types';
import { drawMastery, STARTERS, showPickRanks } from '../src/ui/match_honors';
import { drawProgress } from '../src/ui/progress_panel';

class NodeStub {
  constructor(readonly tag: string) {}
  className = '';
  classList = { add() {} };
  textContent = '';
  dataset: Record<string, string> = {};
  style = {};
  attributes: Record<string, string> = {};
  children: NodeStub[] = [];
  onclick?: () => Promise<void>;
  value?: number;
  max?: number;
  setAttribute(key: string, value: string) {
    this.attributes[key] = value;
  }
  append(...items: (string | NodeStub)[]) {
    for (const item of items) {
      if (typeof item === 'string') this.textContent += item;
      else this.children.push(item);
    }
  }
  replaceChildren(...items: NodeStub[]) {
    this.children = items;
  }
  querySelector() {
    return null;
  }
  querySelectorAll(tag: string) {
    return this.children.filter((n) => n.tag === tag);
  }
  all(cls: string): NodeStub[] {
    return [...(this.className === cls ? [this] : []), ...this.children.flatMap((n) => n.all(cls))];
  }
  words(): string {
    return [this.textContent, ...this.children.map((n) => n.words())].join(' ');
  }
}

const now = Date.UTC(2026, 11, 21);
const noGames: Progress = {
  champions: {},
  soloCrests: ['korrath', 'dain', 'dain', 'unknown'],
};
const withPrism: Progress = {
  champions: { dain: { games: 3, wins: 2, best: { respawn: 5 } } },
  soloCrests: ['korrath', 'dain', 'ashvyn'],
  missions: { ...missionsAt(undefined, now), frames: ['bronze', 'prism'], equipped: 'bronze' },
  last: { champion: 'dain', mode: 'respawn', record: false, at: now - DAY, points: 10, stars: 1 },
};

async function cardsFor(data: Progress) {
  const fetch = vi.fn(async () => Response.json(data));
  vi.stubGlobal('fetch', fetch);
  const cards = new Map(
    ['dain', 'korrath', 'ashvyn', 'sylra'].map((id) => [id, new NodeStub('button')] as const),
  );
  await showPickRanks(cards as unknown as Map<string, HTMLButtonElement>);
  expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/progress', { credentials: 'same-origin' });
  return (id: string) => cards.get(id)!;
}

describe('Solo crests and the Prism portrait frame', () => {
  beforeEach(() => {
    vi.stubGlobal('document', {
      createElement: (tag: string) => new NodeStub(tag),
      querySelector: () => null,
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('puts a crest on its own hero before any result, with or without a Starter label', async () => {
    const card = await cardsFor(noGames);
    expect(card('ashvyn').all('pick-rank')[0]?.textContent).toBe('Starter');
    // Dain is bought, not given: his crest stands alone.
    expect(card('dain').all('pick-rank')).toHaveLength(0);
    expect(card('korrath').all('pick-rank')).toHaveLength(0);
    expect(card('sylra').all('solo-crest')).toHaveLength(0);
    for (const id of ['dain', 'korrath']) {
      const marks = card(id).all('solo-crest');
      expect(marks).toHaveLength(1);
      expect(marks[0]?.attributes['aria-label']).toContain('First takedown in Solo Respawn');
      expect(card(id).dataset.frame).toBeUndefined();
    }
  });

  it('calls Starter the champions a new account may really pick', () => {
    expect([...STARTERS].sort()).toEqual([...STARTER_COLLECTION].sort());
  });

  it('uses the equipped frame on crest-only heroes, without adding mastery', async () => {
    const card = await cardsFor(withPrism);
    expect(card('dain').all('pick-rank')[0]?.textContent).toBe('Adept');
    expect(card('dain').all('solo-crest')).toHaveLength(1);
    expect(card('korrath').dataset.frame).toBe('bronze');
    expect(card('korrath').all('pick-rank')).toHaveLength(0);
    expect(card('sylra').dataset.frame).toBeUndefined();
    const panel = new NodeStub('div');
    drawMastery(
      panel as unknown as HTMLElement,
      { championId: 'ashvyn' } as ScoreRow,
      'respawn',
      withPrism,
    );
    expect(panel.dataset.frame).toBe('bronze');
    expect(panel.dataset.rank).toBeUndefined();
    expect(panel.children).toHaveLength(0);
  });

  it('counts unique released champions and lists their portraits before the first finish', () => {
    const panel = new NodeStub('details');
    const request = vi.fn();
    drawProgress(panel as unknown as HTMLDetailsElement, noGames, now, request);
    const list = panel.all('quest-champ');
    expect(list).toHaveLength(2);
    expect(list[0]!.words()).toContain('Korrath');
    expect(list[1]!.words()).toContain('Dain');
    for (const row of list) {
      expect(row.all('solo-crest')).toHaveLength(1);
      expect(row.querySelectorAll('img')).toHaveLength(1);
      expect(row.words()).toContain('Finish a public match to earn Novice');
      expect(row.words()).not.toContain('wins');
    }
    const quest = panel.all('quest').find((q) => q.textContent.startsWith('Prism'))!;
    expect(quest.textContent).toContain('3 different champions in Solo Respawn');
    expect(quest.querySelectorAll('progress')[0]).toMatchObject({ value: 2, max: 3 });
    expect(panel.words()).toContain('Prism 2/3');
    expect(noGames.champions).toEqual({});
    expect(request).not.toHaveBeenCalled();
  });

  it('keeps Daybreak visible, shows each hero once and waits for an explicit equip', async () => {
    const panel = new NodeStub('details');
    const request = vi.fn(async () => Response.json({}));
    drawProgress(panel as unknown as HTMLDetailsElement, withPrism, now, request);
    expect(panel.all('mission-bonus')[0]?.textContent).toBe('Finish for Daybreak');
    expect(panel.all('quest')[0]?.textContent).toContain('Daybreak');
    expect(panel.all('quest-champ')).toHaveLength(3);
    expect(panel.words()).toContain('Dain · Adept');
    expect(panel.words()).toContain('2/3 wins');
    expect(panel.dataset.frame).toBe('bronze');
    const group = panel.all('quest-frames')[0]!;
    const prism = () => group.children.find((n) => n.dataset.frame === 'prism')!;
    expect(prism().textContent).toBe('Prism');
    expect(prism().attributes['aria-pressed']).toBe('false');
    expect(request).not.toHaveBeenCalled();
    await prism().onclick!();
    expect(request).toHaveBeenCalledExactlyOnceWith(
      '/api/progress/frame',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ frame: 'prism' }),
      }),
    );
    expect(prism().attributes['aria-pressed']).toBe('true');
    expect(panel.dataset.frame).toBe('prism');
    expect(withPrism.missions?.equipped).toBe('bronze');
  });

  it('shows an automatically equipped Prism on three heroes with no completed matches', async () => {
    const data: Progress = {
      champions: {},
      soloCrests: ['dain', 'korrath', 'ashvyn'],
      missions: { ...missionsAt(undefined, now), frames: ['prism'], equipped: 'prism' },
    };
    const card = await cardsFor(data);
    for (const id of data.soloCrests!) expect(card(id).dataset.frame).toBe('prism');
    expect(card('sylra').dataset.frame).toBeUndefined();
    const panel = new NodeStub('details');
    drawProgress(panel as unknown as HTMLDetailsElement, data, now);
    expect(panel.dataset.frame).toBe('prism');
    expect(panel.all('quest-champ')).toHaveLength(3);
    drawProgress(panel as unknown as HTMLDetailsElement, { champions: {} }, now);
    expect(panel.dataset.frame).toBeUndefined();
    expect(panel.all('solo-crest')).toHaveLength(0);
  });
});
