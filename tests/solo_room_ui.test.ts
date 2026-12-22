import { getEventListeners } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SoloRoom } from '../src/net/royale_wire';
import { FRAY_GAMES } from '../src/sim/content/bouts/games';
import {
  joiningLine,
  type RoyalePickOptions,
  showRoyaleJoining,
  showRoyalePick,
} from '../src/ui/royale_pick';

vi.mock('../src/render/champions', () => ({ preloadChampionAssets: vi.fn() }));
vi.mock('../src/ui/home_backdrop', () => ({ startBackdrop: vi.fn() }));
vi.mock('../src/ui/match_honors', () => ({ showPickRanks: async () => null }));
vi.mock('../src/ui/pick_preview', () => ({
  pickPreview: () => ({
    panel: Object.assign(document.createElement('div'), { hidden: true }),
    intro() {},
    dispose() {},
    show() {},
  }),
}));

class NodeStub extends EventTarget {
  constructor(readonly tag = 'div') {
    super();
  }
  className = '';
  textContent = '';
  value = '';
  hidden = false;
  disabled = false;
  readOnly = false;
  children: NodeStub[] = [];
  parent?: NodeStub;
  dataset: Record<string, string> = {};
  classList = { add: (name: string) => (this.className += ` ${name}`), toggle() {} };
  style = { setProperty() {}, removeProperty() {} };
  focus = vi.fn();
  select = vi.fn();
  setAttribute() {}
  querySelector() {
    return null;
  }
  append(...nodes: NodeStub[]) {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }
  appendChild(node: NodeStub) {
    this.append(node);
  }
  replaceChildren(...nodes: NodeStub[]) {
    this.children = [];
    this.append(...nodes);
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((n) => n !== this);
  }
  click(detail = 0) {
    // Dispatch even on a disabled or detached node to exercise stale event guards.
    this.dispatchEvent(Object.assign(new Event('click'), { detail }));
  }
  all(): NodeStub[] {
    return [this, ...this.children.flatMap((node) => node.all())];
  }
}

const key = 'abcdEFGHijkl0123';
const url = `https://game.test/#solo=${key}`;
const host = { t: 'solo_room', state: 'host', key, remainingMs: 120_000 } as const;
const ready = { t: 'solo_room', state: 'ready', ticket: 17, remainingMs: 30_000 } as const;
const guest = { t: 'solo_room', state: 'guest', remainingMs: 30_000 } as const;
const writeText = vi.fn(async (_url: string) => {});
const pick = { championId: 'dain', skin: 0, sigils: ['riftstep', 'mend'] } as const;
let root: NodeStub;
let page: EventTarget & { hidden: boolean };
const container = () => root as unknown as HTMLElement;
const find = (label: string) => root.all().find((node) => node.textContent === label);
const text = () =>
  root
    .all()
    .map((node) => node.textContent)
    .join(' ');
const visibility = (hidden: boolean) => {
  page.hidden = hidden;
  page.dispatchEvent(new Event('visibilitychange'));
};
beforeEach(() => {
  vi.useFakeTimers();
  root = new NodeStub();
  page = Object.assign(new EventTarget(), {
    hidden: false,
    head: new NodeStub(),
    querySelector: () => null,
    createElement: (tag: string) => new NodeStub(tag),
    createElementNS: () => new NodeStub(),
  });
  vi.stubGlobal('document', page);
  vi.stubGlobal('HTMLElement', NodeStub);
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), {
      innerWidth: 320,
      innerHeight: 640,
      location: { origin: 'https://game.test' },
    }),
  );
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  writeText.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function picker(options: Partial<RoyalePickOptions> = {}) {
  const onPlay = vi.fn();
  const controller = showRoyalePick(container(), {
    variant: 'respawn',
    initial: { ...pick, sigils: [...pick.sigils] },
    onPlay,
    onBack: vi.fn(),
    ...options,
  });
  return { onPlay, controller };
}

describe('a friend link before a Solo match', () => {
  it('uses the selected champion and both sigils, only in Solo', () => {
    const { onPlay, controller } = picker();
    const invite = find('Invite a friend')!;
    const play = find('Play')!;
    expect(invite.hidden).toBe(false);
    for (const size of ['Trios', 'Fives']) {
      find(size)!.click();
      expect(invite.hidden).toBe(true);
      invite.click();
      expect(play.disabled).toBe(false);
    }
    find('Solo')!.click();
    expect(invite.hidden).toBe(false);
    const sigil = root.all().find((n) => n.className === 'menu-sigils')!.children[0]!;
    sigil.click();
    expect(play.disabled).toBe(true);
    expect(invite.disabled).toBe(true);
    invite.click();
    expect(onPlay).not.toHaveBeenCalled();
    sigil.click();
    root
      .all()
      .find((n) => n.dataset.champion === 'ashvyn')!
      .click();
    invite.click();
    invite.click();
    play.click();
    expect(onPlay).toHaveBeenCalledExactlyOnceWith(
      { championId: 'ashvyn', skin: 0, sigils: ['mend', 'riftstep'] },
      true,
    );
    controller.remove();
    invite.click();
    expect(onPlay).toHaveBeenCalledOnce();
  });

  it('leaves unfocused Enter as a normal Play with no invite flag', () => {
    const { onPlay, controller } = picker();
    window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Enter' }));
    expect(onPlay).toHaveBeenCalledExactlyOnceWith(pick);
    controller.remove();
  });

  it.each([{ invited: true }, { fray: FRAY_GAMES[0] }, { variant: 'one_life' as const }])(
    'does not offer to host with %o',
    (options) => {
      const { onPlay, controller } = picker(options);
      expect(find('Invite a friend')).toBeUndefined();
      find('invited' in options ? 'Join friend' : 'Play')!.click();
      expect(onPlay).toHaveBeenCalledExactlyOnceWith(pick);
      controller.remove();
    },
  );
});

function joining() {
  const cancel = vi.fn();
  const start = vi.fn();
  const view = showRoyaleJoining(container(), 'respawn', cancel);
  return { cancel, start, view, room: (msg: SoloRoom) => view.room(msg, start) };
}

describe('waiting for one friend before entering public Solo Respawn', () => {
  it('requires an explicit copy, then a single explicit launch, and restores normal joining', async () => {
    const { view, room, start } = joining();
    const cancel = find('Cancel');
    expect(find(joiningLine(1))).toBeDefined();
    room(host);
    expect(find(joiningLine(1))).toBeUndefined();
    expect(text()).toContain('opponents');
    expect(text()).toContain('Bots');
    expect(text()).toContain('2:00');
    expect(writeText).not.toHaveBeenCalled();
    const copy = find('Copy invite')!;
    copy.click();
    copy.click();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(url);
    await Promise.resolve();
    expect(copy.textContent).toBe('Link copied!');
    vi.advanceTimersByTime(6000);
    expect(text()).toContain('1:54');
    room(ready);
    expect(text()).toContain('0:30');
    expect(find('Cancel')).toBe(cancel);
    copy.click();
    expect(writeText).toHaveBeenCalledOnce();
    expect(start).not.toHaveBeenCalled();
    const launch = find('Start together')!;
    launch.click();
    launch.click();
    room(ready);
    expect(find('Starting…')).toBe(launch);
    expect(launch.disabled).toBe(true);
    expect(find('Start together')).toBeUndefined();
    expect(start).toHaveBeenCalledExactlyOnceWith(17);
    expect(find('Cancel')).toBe(cancel);
    view.starting();
    view.overMatch();
    room(host);
    expect(find(joiningLine(1))).toBeDefined();
    expect(find('Copy invite')).toBeUndefined();
    expect(find('Cancel')).toBe(cancel);
    view.remove();
    expect(root.children).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(getEventListeners(page, 'visibilitychange')).toHaveLength(0);
  });

  it('keeps the guest waiting, allows cancellation and ignores stale updates', () => {
    const { view, room, start, cancel } = joining();
    room(guest);
    room(ready);
    expect(text()).toContain('Waiting for your friend');
    expect(root.all().filter((node) => node.tag === 'button')).toEqual([find('Cancel')]);
    const leave = find('Cancel')!;
    leave.click();
    leave.click();
    room(host);
    view.remove();
    expect(cancel).toHaveBeenCalledOnce();
    expect(start).not.toHaveBeenCalled();
    expect(root.children).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(getEventListeners(page, 'visibilitychange')).toHaveLength(0);
  });

  it('selects a manual copy on clipboard denial, and clears it when the friend arrives', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'));
    const { room, view } = joining();
    room(host);
    find('Copy invite')!.click();
    await Promise.resolve();
    const input = root.all().find((n) => n.tag === 'input')!;
    expect(input.readOnly).toBe(true);
    expect(input.value).toBe(url);
    expect(input.select).toHaveBeenCalledOnce();
    input.click();
    expect(input.select).toHaveBeenCalledTimes(2);
    room(ready);
    expect(input.value).toBe('');
    expect(root.all().includes(input)).toBe(false);
    view.remove();
  });

  it('ignores a late clipboard failure after an offer changes', async () => {
    let reject!: () => void;
    writeText.mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = fail;
        }),
    );
    const { room, view } = joining();
    room(host);
    find('Copy invite')!.click();
    room(ready);
    reject();
    await Promise.resolve();
    expect(root.all().some((n) => n.tag === 'input')).toBe(false);
    expect(find('Start together')).toBeDefined();
    view.remove();
  });

  it('requires a new tap after a ticket change, a hidden tab or a double tap', () => {
    const { room, start, view } = joining();
    room(ready);
    const old = find('Start together')!;
    old.dispatchEvent(new Event('pointerdown'));
    room({ ...ready, ticket: 19 });
    const current = find('Start together')!;
    old.click(1);
    current.click(1);
    current.dispatchEvent(new Event('pointerdown'));
    visibility(true);
    current.click();
    visibility(false);
    current.click(1);
    current.dispatchEvent(new Event('pointerdown'));
    current.click(2);
    expect(start).not.toHaveBeenCalled();
    current.dispatchEvent(new Event('pointerdown'));
    current.click(1);
    expect(start).toHaveBeenCalledExactlyOnceWith(19);
    view.remove();
  });

  it('rechecks the live deadline on click even when timers were suspended', () => {
    const { room, start, view } = joining();
    room(ready);
    const launch = find('Start together')!;
    vi.setSystemTime(Date.now() + 30_000);
    launch.click();
    expect(start).not.toHaveBeenCalled();
    expect(find('Invite expired')).toBeDefined();
    expect(find('Cancel')).toBeDefined();
    view.remove();
  });

  it('requires another key press after leaving the tab with Space held', () => {
    const { room, start, view } = joining();
    room(ready);
    const button = find('Start together')!;
    const press = () => button.dispatchEvent(Object.assign(new Event('keydown'), { key: ' ' }));
    press();
    visibility(true);
    visibility(false);
    button.click();
    expect(start).not.toHaveBeenCalled();
    press();
    button.click();
    expect(start).toHaveBeenCalledExactlyOnceWith(17);
    view.remove();
  });

  it('expires the host link on tab return even when no timers fired', () => {
    const { room, view } = joining();
    room(host);
    const copy = find('Copy invite')!;
    visibility(true);
    vi.setSystemTime(Date.now() + 120_500);
    visibility(false);
    copy.click();
    expect(writeText).not.toHaveBeenCalled();
    expect(find('Invite expired')).toBeDefined();
    expect(find('Cancel')).toBeDefined();
    expect(vi.getTimerCount()).toBe(0);
    view.remove();
  });

  it('does not renew the same ticket or display a negative clock', () => {
    const { room, start, view } = joining();
    room(ready);
    vi.advanceTimersByTime(29_999);
    room(ready);
    expect(text()).toContain('0:01');
    vi.advanceTimersByTime(1);
    expect(find('Invite expired')).toBeDefined();
    expect(find('Start together')).toBeUndefined();
    expect(start).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(getEventListeners(page, 'visibilitychange')).toHaveLength(0);
    view.remove();
  });

  it('drops a ready action on match_start or removal before the next click', () => {
    for (const method of ['starting', 'remove'] as const) {
      const { view, room, start } = joining();
      room(ready);
      const button = find('Start together')!;
      view[method]();
      button.click();
      room(ready);
      expect(start).not.toHaveBeenCalled();
      expect(find('Start together')).toBeUndefined();
      expect(vi.getTimerCount()).toBe(0);
      expect(getEventListeners(page, 'visibilitychange')).toHaveLength(0);
      view.remove();
    }
  });

  it.each([
    { ...host, key: 'bad' },
    { ...host, remainingMs: 120_001 },
    { ...ready, ticket: 0 },
    { ...ready, remainingMs: 0 },
    { ...ready, remainingMs: 30_001 },
    { ...guest, remainingMs: NaN },
  ])('keeps Cancel alone for invalid data %o', (msg) => {
    const { room, view } = joining();
    room(msg);
    expect(find('Invite expired')).toBeDefined();
    expect(root.all().filter((node) => node.tag === 'button')).toEqual([find('Cancel')]);
    expect(vi.getTimerCount()).toBe(0);
    view.remove();
  });
});
