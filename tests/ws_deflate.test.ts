// The game's socket deflates its stream (server/ws_deflate.ts): a real
// WebSocket server with the options main.ts hands it, a client like a
// browser that offers the extension, a battle royale's snapshots tick after
// tick, and what the wire carried. Then the line at a connection's close,
// and main.ts wiring both.

import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { STREAM_DEFLATE, STREAM_LINE_MIN_BYTES, streamLine } from '../server/ws_deflate';
import { fakeSnap } from './royale_contract_fixture';
import { near, spot } from './royale_fake';

// Two hundred ticks (ten seconds) of one person's snapshots in a crowded
// fight: fifty champions, a dozen of them in sight, moving and hurt, and
// the caches.
function snapshots(ticks = 200): string[] {
  const { sim, self, snap } = fakeSnap();
  for (let i = 4; i < 50; i++) sim.addChampion(i, 'fenn', spot(i, 50));
  const champions = [...sim.units.values()].filter((u) => u.id !== self.id);
  sim.royale.stage = 'play';
  for (let i = 0; i < 12; i++) champions[i]!.pos = near(self.pos as never, 1.7 + i * 0.7);
  for (let c = 0; c < 150; c++) sim.addCache(spot(c, 150));
  const out: string[] = [];
  for (let t = 0; t < ticks; t++) {
    sim.tickCount = t + 1;
    sim.time = sim.tickCount / 20;
    for (const u of champions.slice(0, 12)) {
      u.pos = near(u.pos as never, 0.2);
      u.hp -= 1;
    }
    out.push(JSON.stringify(snap()));
  }
  return out;
}

interface Run {
  received: string[];
  wireBytes: number;
  extensions: string;
}

let server: WebSocketServer | null = null;
afterEach(async () => {
  await new Promise<void>((done) => (server ? server.close(() => done()) : done()));
  server = null;
});

// Serves `texts` to one client and reads back what it got and what the
// server's socket wrote.
async function serve(texts: string[], clientDeflate: boolean): Promise<Run> {
  const wss = new WebSocketServer({
    port: 0,
    host: '127.0.0.1',
    perMessageDeflate: STREAM_DEFLATE,
  });
  server = wss;
  await new Promise<void>((done) => wss.once('listening', () => done()));
  const { port } = wss.address() as AddressInfo;
  const written = new Promise<{ wireBytes: number; extensions: string }>((done) => {
    wss.once('connection', (ws, req) => {
      for (const t of texts) ws.send(t);
      ws.send('end', () => {
        // The last frame is flushed once its callback runs.
        done({ wireBytes: req.socket.bytesWritten, extensions: ws.extensions });
      });
    });
  });
  const client = new WebSocket(`ws://127.0.0.1:${port}/`, { perMessageDeflate: clientDeflate });
  const received: string[] = [];
  await new Promise<void>((done, fail) => {
    client.on('message', (data) => {
      const s = String(data);
      if (s === 'end') done();
      else received.push(s);
    });
    client.on('error', fail);
  });
  client.close();
  return { received, ...(await written) };
}

describe("the game's socket", () => {
  it('carries a match deflated to a client that offers it, every snapshot intact', async () => {
    const texts = snapshots();
    const text = texts.reduce((n, t) => n + t.length, 0);
    const run = await serve(texts, true);
    expect(run.received).toEqual(texts);
    expect(run.extensions).toContain('permessage-deflate');
    // Recorded 2026-12-07: 951 kB of text, 433 kB deflated a message at a
    // time, 30 kB on the wire (the fixture lists the caches every tick).
    // Each snapshot deflated alone only halves; the carried window is what
    // this holds.
    const alone = texts.reduce((n, t) => n + deflateRawSync(t, { level: 1 }).length, 0);
    console.log(
      `stream: ${text} B of text, ${alone} B deflated alone, ${run.wireBytes} B on the wire`,
    );
    expect(run.wireBytes).toBeLessThan(text / 6);
    expect(run.wireBytes).toBeLessThan(alone / 2);
  });

  it('carries a match raw, as before, to a client that does not offer it', async () => {
    const texts = snapshots(40);
    const text = texts.reduce((n, t) => n + t.length, 0);
    const run = await serve(texts, false);
    expect(run.received).toEqual(texts);
    expect(run.extensions).toBe('');
    expect(run.wireBytes).toBeGreaterThan(text);
  });
});

describe('the line at a connection close', () => {
  it('says whether the stream went deflated, in kB', () => {
    expect(streamLine(7, 2_000_000, 150_000, 'permessage-deflate')).toBe(
      '[ws] client 7 stream deflated: 1953 kB of text as 146 kB on the wire',
    );
    expect(streamLine(8, 100_000, 101_000, '')).toBe(
      '[ws] client 8 stream not deflated: 98 kB of text as 99 kB on the wire',
    );
  });

  it('is left out for a connection that carried no match', () => {
    expect(streamLine(9, STREAM_LINE_MIN_BYTES - 1, 10, 'permessage-deflate')).toBeNull();
  });
});

describe('main.ts', () => {
  const mainTs = readFileSync(fileURLToPath(new URL('../server/main.ts', import.meta.url)), 'utf8');

  it('hands the options to its WebSocket server', () => {
    expect(mainTs).toMatch(/new WebSocketServer\(\{[\s\S]*?perMessageDeflate: STREAM_DEFLATE,/);
  });

  it('counts the text it sends and logs the line at the close', () => {
    expect(mainTs).toMatch(/c\.textBytes \+= text\.length;\s*c\.ws\.send\(text\)/);
    expect(mainTs).toMatch(
      /ws\.on\('close', \(\) => \{[\s\S]*?streamLine\(id, client\.textBytes, req\.socket\.bytesWritten, ws\.extensions\)/,
    );
  });
});
