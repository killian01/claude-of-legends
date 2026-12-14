// The game's socket answers no WebSocket ping (server/main.ts): a peer that
// pings without reading cannot pile pongs up in the server's memory, and the
// game's own traffic flows as before. The round trip is the game's probe, a
// message of its own, so nothing on our side ever waits for a pong.

import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';

let server: WebSocketServer | null = null;
afterEach(async () => {
  await new Promise<void>((done) => (server ? server.close(() => done()) : done()));
  server = null;
});

// A client pings `pings` times, then says hello; the server answers the
// hello. Returns the pongs the client got and the reply.
async function pingThenHello(
  autoPong: boolean | undefined,
  pings: number,
): Promise<{ pongs: number; reply: string; open: boolean }> {
  const wss = new WebSocketServer({
    port: 0,
    host: '127.0.0.1',
    ...(autoPong === undefined ? {} : { autoPong }),
  });
  server = wss;
  await new Promise<void>((done) => wss.once('listening', () => done()));
  wss.on('connection', (ws) => {
    ws.on('message', (data) => {
      if (String(data) === 'hello') ws.send('welcome');
    });
  });
  const { port } = wss.address() as AddressInfo;
  const client = new WebSocket(`ws://127.0.0.1:${port}/`);
  let pongs = 0;
  client.on('pong', () => {
    pongs++;
  });
  await new Promise<void>((done, fail) => {
    client.once('open', () => done());
    client.once('error', fail);
  });
  for (let i = 0; i < pings; i++) client.ping(Buffer.alloc(125, i));
  client.send('hello');
  const reply = await new Promise<string>((done) => {
    client.once('message', (data) => done(String(data)));
  });
  // A round trip after the reply: any pong would have landed before it.
  client.send('hello');
  await new Promise<void>((done) => client.once('message', () => done()));
  const open = client.readyState === client.OPEN;
  client.close();
  return { pongs, reply, open };
}

describe("the game's socket and WebSocket pings", () => {
  it('answers no ping, and the game still talks over the same socket', async () => {
    const run = await pingThenHello(false, 200);
    expect(run.pongs).toBe(0);
    expect(run.reply).toBe('welcome');
    expect(run.open).toBe(true);
  });

  it('would answer every ping by default, which is what the option turns off', async () => {
    const run = await pingThenHello(undefined, 200);
    expect(run.pongs).toBe(200);
  });

  it('is what main.ts hands its WebSocket server', () => {
    const mainTs = readFileSync(
      fileURLToPath(new URL('../server/main.ts', import.meta.url)),
      'utf8',
    );
    expect(mainTs).toMatch(/new WebSocketServer\(\{[\s\S]*?autoPong: false,[\s\S]*?verifyClient/);
  });
});
