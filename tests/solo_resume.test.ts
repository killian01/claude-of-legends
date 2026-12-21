import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SoloResume } from '../src/net/progress';
import { progressPanel } from '../src/ui/progress_panel';
import { soloResumeButton } from '../src/ui/solo_resume';

class Element {
  hidden = false;
  open = false;
  children: Element[] = [];
  classList = { add() {} };
  onclick?: () => void;
  setAttribute() {}
  querySelector() {
    return null;
  }
  append(...nodes: Element[]) {
    this.children.push(...nodes);
  }
  replaceChildren(...nodes: Element[]) {
    this.children = nodes;
  }
  click() {
    this.onclick?.();
  }
}

const seat = { ticket: '0jU4_gM8-d7abXZY', championId: 'dain', remainingMs: 60_000 };
const answer = (soloResume?: SoloResume) => Response.json({ champions: {}, soloResume });
const button = (view: ReturnType<typeof soloResumeButton>) =>
  view.root.children[0] as HTMLButtonElement;

describe('resuming a held Solo seat from the menu', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('document', { createElement: () => new Element() });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('uses the existing progress request after guest setup, even before a first result', async () => {
    const fetch = vi.fn(async () => answer(seat));
    vi.stubGlobal('fetch', fetch);
    const resume = vi.fn();
    const view = soloResumeButton(resume);
    let landed!: () => void;
    const ready = new Promise<void>((resolve) => {
      landed = resolve;
    });
    const panel = progressPanel(ready, view.update);
    await vi.advanceTimersByTimeAsync(500);
    expect(fetch).not.toHaveBeenCalled();
    expect(view.root.hidden).toBe(true);
    landed();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/progress', { credentials: 'same-origin' });
    expect(panel.open).toBe(false);
    expect(panel.hidden).toBe(false);
    expect(view.root.hidden).toBe(false);
    const action = button(view);
    expect(action.type).toBe('button');
    expect(action.textContent).toBe('Resume Solo · Dain');
    expect(resume).not.toHaveBeenCalled();
    action.click();
    action.click();
    expect(resume).toHaveBeenCalledExactlyOnceWith(seat);
    expect(view.root.hidden).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('charges request latency and drops late replies when the reservation expires', async () => {
    const delayed = () =>
      new Promise<Response>((resolve) => setTimeout(() => resolve(answer(seat)), 750));
    vi.stubGlobal('fetch', delayed);
    const resume = vi.fn();
    const view = soloResumeButton(resume);
    progressPanel(undefined, view.update);
    await vi.advanceTimersByTimeAsync(750);
    expect(view.root.hidden).toBe(false);
    const action = button(view);
    await vi.advanceTimersByTimeAsync(59_249);
    expect(view.root.hidden).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(view.root.hidden).toBe(true);
    action.click();
    view.update(seat, Date.now() - 60_001);
    expect(view.root.hidden).toBe(true);
    expect(resume).not.toHaveBeenCalled();
  });

  it('rechecks the deadline at click even when background timers have not run', () => {
    const resume = vi.fn();
    const view = soloResumeButton(resume);
    view.update(seat, Date.now());
    vi.setSystemTime(Date.now() + 60_000);
    button(view).click();
    expect(view.root.hidden).toBe(true);
    expect(resume).not.toHaveBeenCalled();
  });

  it('clears the action on a failed refresh without closing the existing progress panel', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(answer(seat)).mockRejectedValueOnce(new Error());
    vi.stubGlobal('fetch', fetch);
    const resume = vi.fn();
    const view = soloResumeButton(resume);
    const panel = progressPanel(undefined, view.update);
    await vi.advanceTimersByTimeAsync(0);
    const action = button(view);
    panel.open = true;
    panel.ontoggle?.(new Event('toggle') as ToggleEvent);
    await vi.advanceTimersByTimeAsync(0);
    expect(panel.open).toBe(true);
    expect(panel.hidden).toBe(false);
    expect(view.root.hidden).toBe(true);
    action.click();
    expect(resume).not.toHaveBeenCalled();
  });

  it('keeps a private invitation first and never renews the hold on dismissal', () => {
    const resume = vi.fn();
    const view = soloResumeButton(resume, true);
    view.update(seat, Date.now());
    expect(view.root.hidden).toBe(true);
    button(view).click();
    expect(resume).not.toHaveBeenCalled();
    vi.advanceTimersByTime(4_000);
    view.dismissInvite();
    expect(view.root.hidden).toBe(false);
    button(view).click();
    expect(resume).toHaveBeenCalledExactlyOnceWith({ ...seat, remainingMs: 56_000 });

    const late = soloResumeButton(resume, true);
    late.update(seat, Date.now());
    vi.setSystemTime(Date.now() + 60_001);
    late.dismissInvite();
    expect(late.root.hidden).toBe(true);
  });

  it('ignores a stale response after a newer progress read finds no reservation', async () => {
    const fetch = vi.fn().mockResolvedValue(answer());
    fetch.mockResolvedValueOnce(answer(seat));
    fetch.mockImplementationOnce(
      () => new Promise<Response>((resolve) => setTimeout(() => resolve(answer(seat)), 100)),
    );
    vi.stubGlobal('fetch', fetch);
    const view = soloResumeButton(vi.fn());
    const panel = progressPanel(undefined, view.update);
    await vi.advanceTimersByTimeAsync(0);
    expect(view.root.hidden).toBe(false);
    panel.open = true;
    panel.ontoggle?.(new Event('toggle') as ToggleEvent);
    panel.ontoggle?.(new Event('toggle') as ToggleEvent);
    await vi.advanceTimersByTimeAsync(0);
    expect(view.root.hidden).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(view.root.hidden).toBe(true);
  });

  it('ignores presses on a replaced offer and all updates after leaving the menu', () => {
    const resume = vi.fn();
    const view = soloResumeButton(resume);
    view.update(seat, Date.now());
    const old = button(view);
    view.update({ ...seat, ticket: '1234567890abcdef', championId: 'ashvyn' }, Date.now());
    const next = button(view);
    expect(next.textContent).toBe('Resume Solo · Ashvyn');
    old.click();
    expect(view.root.hidden).toBe(false);
    view.stop();
    next.click();
    view.update(seat, Date.now());
    expect(view.root.hidden).toBe(true);
    expect(resume).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    { ticket: 1234567890123456 },
    { ticket: '../invalid/token' },
    { ticket: seat.ticket.slice(1) },
    { ticket: `${seat.ticket}x` },
    { championId: 'constructor' },
    { championId: 'absent' },
    { remainingMs: -1 },
    { remainingMs: 0 },
    { remainingMs: 60_001 },
    { remainingMs: '60000' },
    { remainingMs: Number.NaN },
    { remainingMs: 0.1 },
  ])('drops a malformed or expired hint %j', (bad) => {
    const view = soloResumeButton(vi.fn());
    view.update({ ...seat, ...bad } as SoloResume, Date.now());
    expect(view.root.hidden).toBe(true);
    expect(view.root.children).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
