import { getEventListeners } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { soloAgain } from '../src/ui/solo_again';

class Button extends EventTarget {
  disabled = false;
  style = {};
  setAttribute() {}
}

const offer = { ticket: 3, remainingMs: 45_000 };
let page: EventTarget & { hidden: boolean };
function visibility(hidden: boolean) {
  page.hidden = hidden;
  page.dispatchEvent(new Event('visibilitychange'));
}

function setup(data = offer) {
  const send = vi.fn();
  const control = soloAgain(data, send);
  const { button } = control;
  const down = () => button.dispatchEvent(new Event('pointerdown'));
  // Send stale and duplicate events even to a disabled button.
  const click = (detail = 0) => button.dispatchEvent(Object.assign(new Event('click'), { detail }));
  const tap = (detail = 1) => {
    down();
    click(detail);
  };
  const space = (repeat = false) =>
    button.dispatchEvent(
      Object.assign(new Event('keydown', { cancelable: true }), { key: ' ', repeat }),
    );
  return { ...control, send, down, click, tap, space };
}

beforeEach(() => {
  vi.useFakeTimers();
  page = Object.assign(new EventTarget(), { hidden: false, createElement: () => new Button() });
  vi.stubGlobal('document', page);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('mutual replay on a Solo result', () => {
  it('only a local click grants consent, regardless of earlier server messages', () => {
    const c = setup();
    expect(c.button.type).toBe('button');
    expect(c.button.textContent).toBe('Again together');
    c.update('waiting');
    expect(c.accepted()).toBe(false);
    c.update('asked');
    expect(c.button.textContent).toBe('Accept rematch');
    expect(c.send).not.toHaveBeenCalled();
    c.click();
    expect(c.accepted()).toBe(true);
    expect(c.send).toHaveBeenCalledExactlyOnceWith(true);
    c.update('waiting');
    c.update('asked');
    expect(c.accepted()).toBe(true);
    expect(c.button.textContent).toContain('Cancel');
    c.dispose();
    expect(c.accepted()).toBe(false);
    expect(c.send).toHaveBeenCalledOnce();
  });

  it('accepts a single click from each side and never navigates on its own', () => {
    const a = setup();
    const b = setup();
    a.tap();
    a.update('waiting');
    b.update('asked');
    expect(a.accepted()).toBe(true);
    expect(b.accepted()).toBe(false);
    b.space();
    b.click();
    for (const c of [a, b]) {
      expect(c.send).toHaveBeenCalledExactlyOnceWith(true);
      expect(c.accepted()).toBe(true);
      expect(c.button.disabled).toBe(false);
      c.dispose();
    }
  });

  it('ignores a double click but permits a deliberate cancel before acknowledgement', () => {
    const c = setup();
    c.tap();
    c.tap(2);
    expect(c.send).toHaveBeenCalledExactlyOnceWith(true);
    expect(c.button.textContent).toContain('Cancel');
    c.tap();
    expect(c.send.mock.calls).toEqual([[true], [false]]);
    expect(c.accepted()).toBe(false);
    c.update('asked');
    c.update('waiting');
    c.click();
    expect(c.button.textContent).toBe('Cancelled');
    expect(c.button.disabled).toBe(true);
    expect(c.send).toHaveBeenCalledTimes(2);
  });

  it('rejects a press across a new proposal, an interrupted pointer or a held key', () => {
    const c = setup();
    c.down();
    c.update('asked');
    c.click(1);
    c.down();
    c.button.dispatchEvent(new Event('pointercancel'));
    c.click(1);
    c.space();
    expect(c.space(true)).toBe(false);
    visibility(true);
    visibility(false);
    c.click();
    expect(c.send).not.toHaveBeenCalled();
    c.tap();
    expect(c.send).toHaveBeenCalledExactlyOnceWith(true);
    c.dispose();
  });

  it('cancels once on backgrounding and cannot revive on a late reply', () => {
    const c = setup();
    visibility(true);
    c.click();
    visibility(false);
    expect(c.send).not.toHaveBeenCalled();
    c.click();
    page.hidden = true;
    expect(c.accepted()).toBe(false);
    visibility(true);
    visibility(false);
    c.update('waiting');
    c.click();
    expect(c.accepted()).toBe(false);
    expect(c.send.mock.calls).toEqual([[true], [false]]);
    expect(vi.getTimerCount()).toBe(0);
    expect(getEventListeners(page, 'visibilitychange')).toHaveLength(0);
  });

  it('ends the offer at its original deadline even after an incoming request', () => {
    const c = setup();
    vi.advanceTimersByTime(44_999);
    c.update('asked');
    c.down();
    vi.advanceTimersByTime(1);
    c.click(1);
    c.update('asked');
    expect(c.accepted()).toBe(false);
    expect(c.send).not.toHaveBeenCalled();
    expect(c.button.disabled).toBe(true);
    expect(c.button.textContent).toBe('Expired');
  });

  it('rechecks the deadline at click and at launch even with suspended timers', () => {
    const a = setup();
    const b = setup();
    a.click();
    vi.setSystemTime(Date.now() + 45_000);
    b.click();
    expect(b.send).not.toHaveBeenCalled();
    expect(a.accepted()).toBe(false);
    expect(a.button.disabled).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('closes on disconnect or disposal without sending a cancellation during handoff', () => {
    for (const reason of ['disconnect', 'dispose']) {
      const c = setup();
      c.click();
      if (reason === 'disconnect') c.update('closed');
      else c.dispose();
      c.update('asked');
      visibility(true);
      visibility(false);
      c.tap();
      c.dispose();
      expect(c.accepted()).toBe(false);
      expect(c.button.disabled).toBe(true);
      expect(c.send).toHaveBeenCalledExactlyOnceWith(true);
      expect(vi.getTimerCount()).toBe(0);
      expect(getEventListeners(page, 'visibilitychange')).toHaveLength(0);
      expect(getEventListeners(c.button, 'click')).toHaveLength(0);
    }
  });

  it.each([
    { ...offer, ticket: 0 },
    { ...offer, ticket: 1.5 },
    { ...offer, remainingMs: 0 },
    { ...offer, remainingMs: Number.NaN },
    { ...offer, remainingMs: 45_001 },
  ])('refuses invalid offers without registering listeners %o', (invalid) => {
    const c = setup(invalid);
    c.click();
    expect(c.accepted()).toBe(false);
    expect(c.send).not.toHaveBeenCalled();
    expect(c.button.disabled).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(getEventListeners(page, 'visibilitychange')).toHaveLength(0);
  });
});
