import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSettings, updateSettings } from '../src/game/settings';
import { lastSoloScore, SoloScore } from '../src/game/solo_score';
import type { SnapRoyale } from '../src/net/royale_wire';
import { CHAMPIONS } from '../src/sim/content/champions';
import { nextPlay, pickGoal } from '../src/ui/champion_goal';
import { showPickRanks } from '../src/ui/match_honors';
import { championComboStep, OPENING_LEARNED } from '../src/ui/opening_duel';
import { showRoyalePick } from '../src/ui/royale_pick';
import { ScoreChase } from '../src/ui/royale_win_line';

vi.mock('../src/render/champions', () => ({ preloadChampionAssets: vi.fn() }));
vi.mock('../src/ui/home_backdrop', () => ({ startBackdrop: vi.fn() }));
vi.mock('../src/ui/ability_icons', () => ({ abilityIconUrl: () => '' }));
vi.mock('../src/ui/match_honors', () => ({ showPickRanks: vi.fn() }));

const snap = (score: number) => ({ v: 'respawn', st: 'play', score }) as const;
const data = new Map<string, string>();
const setItem = vi.fn((key: string, value: string) => {
  data.set(key, value);
});
beforeEach(() => {
  data.clear();
  setItem.mockClear();
  vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem });
});
afterEach(() => vi.unstubAllGlobals());

describe('a personal practice target, even before a first result', () => {
  it('only uses a combo reminder in Respawn while neither a score nor mastery is available', () => {
    expect(pickGoal(null, 'dain', 'respawn', null, true)).toEqual({
      goal: 'Combo landed',
      play: nextPlay('dain'),
    });
    expect(pickGoal(null, 'dain', 'respawn', 2, true).goal).toBe('Last 2 · Aim for 3');
    const profile = { champions: { dain: { games: 2, wins: 0, best: { respawn: 0 } } } };
    expect(pickGoal(profile, 'dain', 'respawn', null, true).goal).toBe('1 game to Adept · Best 0');
    for (const mode of ['one_life', 'thornfray', 'classic'] as const)
      expect(pickGoal(null, 'dain', mode, null, true)).toEqual({ goal: '', play: undefined });
  });

  it('updates both picker surfaces across champion, crew and guide changes and late profile data', async () => {
    class NodeStub extends EventTarget {
      className = '';
      textContent = '';
      dataset: Record<string, string> = {};
      classList = { add() {}, toggle() {}, remove() {} };
      style = { setProperty() {}, removeProperty() {} };
      parentElement?: NodeStub;
      children: NodeStub[] = [];
      attributes: Record<string, string> = {};
      onclick?: () => void;
      setAttribute(name: string, value: string) {
        this.attributes[name] = value;
      }
      append(...items: NodeStub[]) {
        for (const item of items) {
          if (!(item instanceof NodeStub)) continue;
          item.parentElement = this;
          this.children.push(item);
        }
      }
      appendChild() {}
      replaceChildren() {
        for (const child of this.children) child.parentElement = undefined;
        this.children = [];
      }
      querySelector() {
        return null;
      }
      querySelectorAll(selector: string) {
        return selector === 'button' && this.className === 'pick-spells' ? this.children : [];
      }
      remove() {}
      focus() {}
      scrollIntoView() {}
      click() {
        this.onclick?.();
        this.dispatchEvent(new Event('click'));
      }
    }
    const nodes: NodeStub[] = [];
    vi.stubGlobal('document', {
      head: new NodeStub(),
      getElementById: () => null,
      querySelector: () => null,
      createElementNS: () => new NodeStub(),
      createElement: () => {
        const el = new NodeStub();
        nodes.push(el);
        return el;
      },
    });
    // Keep the mobile picker's real preview text without loading a 3D stage.
    vi.stubGlobal(
      'window',
      Object.assign(new EventTarget(), { innerWidth: 390, innerHeight: 844, setTimeout: () => 0 }),
    );
    const original = getSettings();
    const learned = [OPENING_LEARNED, championComboStep('dain')];
    updateSettings({ stepsOff: false, royaleStepsDone: learned });
    vi.mocked(showPickRanks).mockResolvedValueOnce({
      champions: { dain: { games: 2, wins: 0, best: { respawn: 0 } } },
      soloCrests: ['korrath'],
    });
    const picker = showRoyalePick(document.createElement('div'), {
      variant: 'respawn',
      initial: { championId: 'dain', sigils: ['riftstep', 'mend'], skin: 0 },
      onPlay: vi.fn(),
      onBack: vi.fn(),
    });
    const text = (cls: string) => nodes.find((n) => n.className === cls)!.textContent;
    const choose = (key: string, value: string) =>
      nodes.find((n) => n.dataset[key] === value)!.click();
    try {
      expect(text('personal')).toContain('Combo landed');
      const heading = text('br-pick-label');
      expect(heading).not.toContain('Prism');
      expect(text('br-pick-blurb')).toBe(nextPlay('dain'));
      choose('champion', 'ashvyn');
      expect(text('personal')).toBe('');
      expect(text('pick-line')).toBe(CHAMPIONS.ashvyn!.blurb);
      choose('champion', 'dain');
      for (const size of ['3', '5']) {
        choose('crew', size);
        expect(text('personal')).toBe('');
        expect(text('pick-title')).not.toContain('Combo landed');
        expect(text('pick-line')).toBe(CHAMPIONS.dain!.blurb);
        choose('crew', '1');
        expect(text('pick-title')).toContain('Combo landed');
        expect(text('pick-line')).toBe(nextPlay('dain'));
      }
      updateSettings({ stepsOff: true });
      expect(text('personal')).toBe('');
      updateSettings({ stepsOff: false, royaleStepsDone: [] });
      expect(text('pick-line')).toBe(CHAMPIONS.dain!.blurb);
      updateSettings({ royaleStepsDone: learned });
      expect(text('pick-title')).toContain('Combo landed');
      const buttons = nodes.find((n) => n.className === 'pick-spells')!.children;
      expect(buttons).toHaveLength(5);
      const spell = buttons[1]!;
      const plan = buttons[4]!;
      spell.click();
      expect(text('pick-title')).toBe(CHAMPIONS.dain!.abilities.W.name);
      await Promise.resolve();
      expect(text('personal')).toBe(' · 1 game to Adept · Best 0');
      expect(text('br-pick-label')).toBe('Prism · 1/3 champions');
      expect(text('pick-title')).toBe(CHAMPIONS.dain!.abilities.W.name);
      expect(spell.attributes['aria-pressed']).toBe('true');
      expect(plan.attributes['aria-pressed']).toBe('false');
      plan.click();
      expect(spell.attributes['aria-pressed']).toBe('false');
      expect(plan.attributes['aria-pressed']).toBe('true');
      expect(text('pick-title')).toContain('1 game to Adept · Best 0');
      expect(text('pick-line')).toBe(nextPlay('dain'));
      spell.click();
      expect(text('pick-title')).toBe(CHAMPIONS.dain!.abilities.W.name);
      choose('champion', 'ashvyn');
      expect(text('pick-line')).toBe(CHAMPIONS.ashvyn!.blurb);
      expect(plan.attributes['aria-pressed']).toBe('true');
      const preview = nodes.find((n) => n.className === 'pick-preview')!;
      expect(preview.dataset.soloCrest).toBe('false');
      choose('champion', 'korrath');
      expect(preview.dataset.soloCrest).toBe('true');
      expect(text('pick-title')).toContain('Solo crest');
      expect(text('pick-line')).toBe(nextPlay('korrath'));
      expect(text('personal')).toBe(' · Solo crest');
      choose('crew', '3');
      expect(text('pick-title')).not.toContain('Solo crest');
      expect(text('br-pick-label')).toBe(heading);
      expect(text('personal')).toBe('');
      choose('crew', '1');
      expect(text('pick-title')).toContain('Solo crest');
      expect(text('br-pick-label')).toBe('Prism · 1/3 champions');
      choose('champion', 'dain');
      expect(preview.dataset.soloCrest).toBe('false');
      expect(text('personal')).toBe(' · 1 game to Adept · Best 0');
    } finally {
      picker.remove();
      updateSettings(original);
    }
  });

  it('carries one point across closing a match into pick, next landing and success', () => {
    const first = new SoloScore('dain', null, snap(0));
    expect(first.previous).toBeNull();
    first.observe(snap(1));
    expect(first.previous).toBeNull();
    // The match was closed before a result. There is no official progress.
    const last = lastSoloScore('dain');
    expect(pickGoal(null, 'dain', 'respawn', last)).toEqual({
      goal: 'Last 1 · Aim for 2',
      play: nextPlay('dain'),
    });
    expect(lastSoloScore('vesk')).toBeNull();
    expect(pickGoal(null, 'vesk', 'respawn', null).goal).toBe('');
    const next = new SoloScore('dain', null, snap(0));
    const chase = new ScoreChase(next.previous);
    expect(chase.line(snap(0), 75)).toBe('Beat last score · 0/2');
    next.observe(snap(2));
    expect(next.previous).toBe(1);
    expect(chase.line(snap(2), 99)).toBe('Last score beaten');
    expect(lastSoloScore('dain')).toBe(2);
  });

  it('keeps mastery, official best and the local target distinct when progress arrives', () => {
    const roster = { champions: { vesk: { games: 2, wins: 1, best: { respawn: 8 } } } };
    expect(pickGoal(roster, 'vesk', 'respawn', 2).goal).toBe(
      'Aim for 3 · 1 game to Adept · Best 8',
    );
    for (const mode of ['one_life', 'thornfray'] as const) {
      expect(pickGoal(null, 'vesk', mode, 2)).toEqual({ goal: '', play: undefined });
    }
  });

  it('saves once per increase, ignores bot credit and accepts a lower score next game', () => {
    const trial = new SoloScore('vesk', null);
    trial.observe({ ...snap(5), creditedScore: 0 });
    trial.observe(undefined);
    trial.observe({ ...snap(0), st: 'drop' });
    expect(setItem).not.toHaveBeenCalled();
    for (let i = 0; i < 250; i++) trial.observe({ ...snap(7), creditedScore: 2 });
    trial.observe({ ...snap(8), creditedScore: 2 });
    trial.observe(snap(1));
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(lastSoloScore('vesk')).toBe(2);
    trial.save(4); // Last points came in the result after the last snapshot.
    expect(lastSoloScore('vesk')).toBe(4);
    const replay = new SoloScore('vesk', 0);
    expect(replay.previous).toBe(0);
    replay.save(0);
    expect(lastSoloScore('vesk')).toBe(4);
    replay.observe(snap(1));
    expect(lastSoloScore('vesk')).toBe(1);
    expect([...data]).toEqual([['col.solo.vesk', '1']]);
  });

  it('resumes a held seat with a next point, including on a stale or absent local score', () => {
    const held = { ...snap(6), creditedScore: 2 };
    const game = new SoloScore('dain', null, held);
    game.observe(held);
    const chase = new ScoreChase(game.previous);
    expect(chase.line(held, 100)).toBe('Reach 3 · 2/3');
    expect(chase.line({ ...snap(7), creditedScore: 3 }, 140)).toBe('Score goal reached');
  });

  it('rejects other modes, unknown champions and junk', () => {
    const game = new SoloScore('dain', null);
    for (const changed of [{ v: 'one_life' }, { cw: {} }, { tf: {} }, { st: 'drop' }])
      game.observe({ ...snap(2), ...changed } as SnapRoyale);
    for (const value of [-1, 0, NaN, 1.5, 1001, Infinity]) {
      game.save(value);
      data.set('col.solo.dain', String(value));
      expect(lastSoloScore('dain')).toBeNull();
    }
    new SoloScore('__proto__', null).observe(snap(1));
    expect(setItem).not.toHaveBeenCalled();
  });

  it('supports an immediate return on this page even when storage is denied', () => {
    vi.stubGlobal('localStorage', undefined);
    const game = new SoloScore('maera', null);
    expect(game.previous).toBeNull();
    game.observe(snap(1));
    expect(new SoloScore('maera', null).previous).toBe(1);
  });
});
