import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoyaleEntry } from '../src/net/royale_client';
import { SoloTransfer } from '../src/net/solo_transfer';

class FakeScreen extends EventTarget {
  hidden = false;
  hide() {
    this.hidden = true;
    this.dispatchEvent(new Event('visibilitychange'));
  }
}

class Socket extends EventTarget {
  OPEN = 1;
  readyState = 1;
  sent: unknown[] = [];
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = 3;
    this.dispatchEvent(new Event('close'));
  }
  fromServer(message: unknown) {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
  }
}

function loading() {
  const screen = new FakeScreen();
  const socket = new Socket();
  const transfer = new SoloTransfer(socket as unknown as WebSocket, 42, screen);
  return { screen, socket, transfer };
}

describe('one live socket between public Solo matches', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the transport responsive during load and yields once to the new listener', () => {
    const { screen, socket, transfer } = loading();
    socket.fromServer({ t: 'probe', n: 16 });
    expect(socket.sent).toEqual([{ t: 'probe', n: 16 }]);
    vi.advanceTimersByTime(9999);
    expect(transfer.take()).toBe(socket);
    expect(transfer.take()).toBeNull();
    screen.hide();
    socket.fromServer({ t: 'error' });
    socket.fromServer({ t: 'probe', n: 17 });
    vi.runAllTimers();
    transfer.discard();
    expect(socket.sent).toHaveLength(1);
    expect(socket.readyState).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('continues with this ticket and the actual replay pick without carrying the invitation', () => {
    const { transfer } = loading();
    const pick: RoyaleEntry = { championId: 'vesk', sigils: ['mend', 'riftstep'], skin: 2 };
    const message = transfer.ready(pick);
    pick.sigils[0] = 'sear';
    expect(message).toEqual({
      t: 'solo_continue',
      ticket: 42,
      championId: 'vesk',
      sigils: ['mend', 'riftstep'],
      skin: 2,
    });
    transfer.discard();
  });

  it.each(['hidden', 'timeout', 'error', 'dispose', 'closed'])(
    'does not open a new seat after %s',
    (reason) => {
      const { screen, socket, transfer } = loading();
      if (reason === 'hidden') screen.hide();
      if (reason === 'timeout') vi.advanceTimersByTime(10000);
      if (reason === 'error') socket.fromServer({ t: 'error', message: 'Your friend left.' });
      if (reason === 'dispose') transfer.discard();
      if (reason === 'closed') socket.close();
      screen.hidden = false;
      vi.runAllTimers();
      expect(transfer.take()).toBeNull();
      expect(socket.sent).toEqual(reason === 'closed' ? [] : [{ t: 'leave' }]);
      expect(socket.readyState).toBe(3);
      expect(vi.getTimerCount()).toBe(0);
    },
  );
});
