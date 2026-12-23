import { afterEach, describe, expect, it, vi } from 'vitest';
import { MIN_TAP_PX } from '../src/game/ui_scale';
import type { RoyaleView } from '../src/net/royale_wire';
import { pauseBoxes } from '../src/ui/pause_layout';
import { fillPauseMenu, INVITE_GAP_PX, PAUSE_FULLSCREEN } from '../src/ui/pause_menu';

class Element extends EventTarget {
  children: Element[] = [];
  classList = { add: vi.fn(), toggle: vi.fn() };
  textContent = '';
  value = '';
  hidden = false;
  readOnly = false;
  setAttribute = vi.fn();
  focus = vi.fn();
  select = vi.fn();

  append(...items: Element[]): void {
    this.children.push(...items);
  }
  appendChild(item: Element): void {
    this.append(item);
  }
  click(): void {
    this.dispatchEvent(new Event('click'));
  }
}

const key = '0123456789ABCDEF';
const link = `https://example.test/#solo=${key}`;
const solo: RoyaleView = {
  v: 'respawn',
  st: 'play',
  de: 10,
  end: 610,
  alive: 50,
  people: 1,
  dusk: { p: 0, c: [0, 80, 0], r: 160, pe: 100, sh: 0, b: 0.01 },
  caches: [],
  inviteKey: key,
};

function menu(
  online = true,
  playing = true,
  offers?: { offersHidden: boolean; restoreOffers(): void },
) {
  const writeText = vi.fn(async (_url: string) => {});
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  vi.stubGlobal('window', { location: { origin: 'https://example.test' } });
  vi.stubGlobal('document', { head: new Element(), createElement: () => new Element() });
  const overlay = new Element();
  let view: RoyaleView | null = solo;
  const update = fillPauseMenu(overlay as unknown as HTMLElement, {
    online,
    inviteView: playing ? () => view : undefined,
    duelOffers: () => offers,
    settings: document.createElement('div'),
    ladder: document.createElement('div'),
    feedback: document.createElement('div'),
    wait: document.createElement('div'),
    touch: false,
    onResume: vi.fn(),
    onLeave: vi.fn(),
    onFullscreen: vi.fn(),
  });
  const actions = overlay.children[0]!.children[1]!;
  expect(actions.children).toHaveLength(3);
  const row = actions.children[1]!;
  const copy = row.children[1]!;
  const manual = row.children[2]!;
  update?.(true);
  return {
    writeText,
    row,
    copy,
    manual,
    update,
    snapshot: (next: RoyaleView | null) => {
      view = next;
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('Solo invitation in the pause menu', () => {
  it('keeps only fullscreen in the middle row offline and for a spectator', () => {
    for (const { row, update } of [menu(false), menu(true, false)]) {
      expect(update).toBeUndefined();
      expect(row.textContent).toBe(PAUSE_FULLSCREEN);
    }
  });

  it('hides the action without an eligible snapshot, even on a last-moment disconnect', () => {
    const { copy, manual, row, update, snapshot, writeText } = menu();
    for (const next of [
      null,
      { ...solo, inviteKey: undefined },
      { ...solo, inviteKey: 'bad' },
      { ...solo, v: 'one_life' as const },
      { ...solo, cw: { n: 12, s: 2 } },
      { ...solo, tf: { cs: [1], pl: 1 } },
      { ...solo, st: 'over' as const },
    ]) {
      snapshot(next);
      copy.click();
      expect(copy.hidden).toBe(true);
      expect(manual.hidden).toBe(true);
      expect(row.children[0]!.textContent).toBe(PAUSE_FULLSCREEN);
      snapshot(solo);
      update!(true);
      expect(copy.hidden).toBe(false);
    }
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies the current key only on demand and confirms only once the write succeeds', async () => {
    const { copy, update, snapshot, writeText } = menu();
    expect(writeText).not.toHaveBeenCalled();
    snapshot({ ...solo, inviteKey: 'abcdef01234567_-' });
    copy.click();
    expect(writeText).toHaveBeenCalledWith('https://example.test/#solo=abcdef01234567_-');
    expect(copy.textContent).toBe('Copy invite');
    await Promise.resolve();
    update!(true);
    expect(copy.textContent).toBe('Link copied!');
    update!(false);
    update!(true);
    expect(copy.textContent).toBe('Copy invite');
  });

  it('explains how to restore hidden offers before copying, even for manual copy', async () => {
    const offers = { offersHidden: true, restoreOffers: vi.fn() };
    const { copy, writeText, manual } = menu(true, true, offers);
    expect(copy.textContent).toBe('Copy + show duels');
    expect(offers.restoreOffers).not.toHaveBeenCalled();
    writeText.mockRejectedValueOnce(new Error('permission denied'));
    copy.click();
    await Promise.resolve();
    expect(offers.restoreOffers).toHaveBeenCalledOnce();
    expect(manual.hidden).toBe(false);
  });

  it('flags an expired copy when reconnect replaces the key', async () => {
    const { copy, update, snapshot, writeText } = menu();
    copy.click();
    await Promise.resolve();
    update!(false);
    snapshot({ ...solo, inviteKey: 'abcdef01234567_-' });
    update!(true);
    expect(copy.textContent).toBe('Copy new invite');
    expect(writeText).toHaveBeenCalledOnce();
    copy.click();
    expect(writeText).toHaveBeenLastCalledWith('https://example.test/#solo=abcdef01234567_-');
  });

  it.each(['missing', 'denied'])(
    'selects a manual copy field if clipboard access is %s',
    async (reason) => {
      const { copy, manual, update, snapshot, writeText } = menu();
      if (reason === 'missing') vi.stubGlobal('navigator', {});
      else writeText.mockRejectedValueOnce(new Error('permission denied'));
      copy.click();
      await Promise.resolve();
      const field = manual.children[0]!;
      expect(copy.hidden).toBe(true);
      expect(manual.hidden).toBe(false);
      expect(field.readOnly).toBe(true);
      expect(field.value).toBe(link);
      expect(field.focus).toHaveBeenCalled();
      expect(field.select).toHaveBeenCalledOnce();
      field.click();
      expect(field.select).toHaveBeenCalledTimes(2);
      snapshot(null);
      update!(true);
      expect(field.value).toBe('');
      expect(manual.hidden).toBe(true);
    },
  );

  it('ignores a delayed error after reopening the menu with the same key', async () => {
    const { copy, manual, update, writeText } = menu();
    writeText.mockRejectedValueOnce(new Error('permission denied'));
    copy.click();
    update!(false);
    update!(true);
    await Promise.resolve();
    expect(copy.hidden).toBe(false);
    expect(manual.hidden).toBe(true);
    expect(manual.children[0]!.focus).not.toHaveBeenCalled();
  });

  it('keeps both touch targets in the fullscreen row at phone sizes', () => {
    for (const [w, h] of [
      [844, 390],
      [844, 320],
      [667, 375],
      [568, 320],
      [390, 844],
    ] as const) {
      const box = pauseBoxes(w, h, true).fullscreen;
      const half = (box.right - box.left - INVITE_GAP_PX) / 2;
      expect(half).toBeGreaterThanOrEqual(68);
      expect(half).toBeGreaterThanOrEqual(MIN_TAP_PX);
      expect(box.bottom - box.top).toBeGreaterThanOrEqual(MIN_TAP_PX);
    }
  });
});
