// Run from the repository root with Node 22. Uses the real HTTP and game
// socket handlers on an ephemeral loopback port and an empty data directory.
// No rendering, production credentials, public host or existing game data.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { build } from 'esbuild';
import WebSocket from 'ws';

const start = 'server.listen(PORT, () => {';
const rematch = process.argv.includes('--rematch');
// The isolated process advances just the first pair's end deadline.
// The real simulation sends its last snapshot, results and match_end.
const cutoff = rematch
  ? `
process.on('message', (message) => {
  if (message !== 'end-fixture') return;
  for (const {match} of royale.matches.values()) {
    if (match.players.size === 2) match.sim.royale.endsAt = match.sim.time;
  }
});
`
  : '';
const source = await readFile('server/main.ts', 'utf8');
assert.equal(source.split(start).length, 2);
const bundle = await build({
  stdin: {
    contents: source.replace(
      start,
      cutoff +
        "server.once('error', () => process.send(null)); server.listen(0, '127.0.0.1', () => { process.send(server.address().port);",
    ),
    loader: 'ts',
    sourcefile: 'main.ts',
    resolveDir: resolve('server'),
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  write: false,
});
const dir = await mkdtemp(join(tmpdir(), 'col-solo-test-'));
const main = join(dir, 'server.cjs');
await writeFile(main, bundle.outputFiles[0].contents);
const child = spawn(process.execPath, [main], {
  env: { DATA_DIR: dir, PORT: '0' },
  stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
});
const room = rematch || process.argv.includes('--room');
const invite = room || process.argv.includes('--invite');
const signal = AbortSignal.timeout(rematch ? 60000 : invite ? 45000 : 20000);
const stopped = once(child, 'exit');
const sockets = new Set();
try {
  const started = once(child, 'message', { signal });
  const [port] = await Promise.race([started, stopped.then(() => [null])]);
  assert.ok(Number.isInteger(port) && port > 0, 'Loopback fixture failed to start');
  const host = `127.0.0.1:${port}`;
  const response = await fetch(`http://${host}/api/public/landing`, {
    method: 'POST',
    signal,
  });
  assert.equal(response.status, 200);
  const guest = response.headers
    .getSetCookie()
    .find((s) => s.startsWith('loc_guest='))
    ?.split(';')[0];
  assert.ok(guest);
  await response.json();
  const registration = await fetch(`http://${host}/api/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'SoloTest', password: crypto.randomUUID() }),
    signal,
  });
  assert.equal(registration.status, 200);
  const account = registration.headers
    .getSetCookie()
    .find((s) => s.startsWith('loc_session='))
    ?.split(';')[0];
  assert.ok(account);
  await registration.json();

  for (const cookie of [guest, account]) {
    async function hint(owner = cookie) {
      const res = await fetch(`http://${host}/api/progress`, {
        headers: owner ? { cookie: owner } : {},
        signal,
      });
      assert.equal(res.headers.get('cache-control'), 'no-store');
      return (await res.json()).soloResume;
    }
    async function waitForSeat() {
      for (let i = 0; i < 30; i++) {
        const offer = await hint();
        if (offer) return offer;
        await delay(50);
      }
      assert.fail('No held seat after losing the socket');
    }
    function connect(ticket, inviteKey) {
      const socket = new WebSocket(
        `ws://${host}/ws`,
        ticket ? ['col-solo-resume'] : inviteKey ? ['col-solo-invite'] : [],
        {
          headers: { cookie },
        },
      );
      sockets.add(socket);
      const closed = once(socket, 'close', { signal });
      const result = new Promise((ok, fail) => {
        socket.on('error', fail);
        socket.on('message', (data) => {
          const msg = JSON.parse(data.toString());
          if (msg.t === 'error') fail(new Error(msg.message));
          if (msg.t === 'match_start') ok(msg);
        });
        socket.on('open', () => {
          socket.send(JSON.stringify({ t: 'hello', screen: 'royale', resumeSolo: ticket }));
          if (!ticket)
            socket.send(
              JSON.stringify({
                t: 'royale',
                v: 'respawn',
                inviteKey,
                championId: 'dain',
                sigils: ['riftstep', 'mend'],
                skin: 0,
              }),
            );
        });
      });
      return { socket, closed, start: Promise.race([result, closed.then(([code]) => ({ code }))]) };
    }

    assert.equal(await hint(), undefined);
    const first = connect();
    const entry = await first.start;
    assert.equal(entry.t, 'match_start');
    assert.equal(await hint(), undefined);
    first.socket.close();
    await first.closed;
    const offer = await waitForSeat();
    assert.ok(offer.remainingMs > 0 && offer.remainingMs <= 60000);
    assert.match(offer.ticket, /^[a-zA-Z0-9_-]{16}$/);
    assert.notEqual(offer.ticket, entry.soloKey);
    if (room) await refuseSecondTab(host, cookie, 'col-solo-host');
    assert.equal(await hint(''), undefined);
    assert.equal(await hint(cookie === guest ? account : guest), undefined);
    const wrong = connect('wrongTicket00000');
    assert.equal((await wrong.start).code, 4410);
    assert.equal((await hint()).ticket, offer.ticket);
    const back = connect(offer.ticket);
    const resumed = await back.start;
    assert.equal(resumed.royale?.resumed, true);
    assert.equal(resumed.selfUnitId, entry.selfUnitId);
    assert.equal(await hint(), undefined);

    // The stale tab must leave this live socket alone even before hello.
    assert.equal((await connect(offer.ticket).start).code, 4410);
    await delay(150);
    assert.equal(back.socket.readyState, WebSocket.OPEN);
    back.socket.close();
    await back.closed;
    const replacement = await waitForSeat();
    assert.notEqual(replacement.ticket, offer.ticket);
    assert.equal((await connect(offer.ticket).start).code, 4410);
    assert.equal((await hint()).ticket, replacement.ticket);
    const last = connect(replacement.ticket);
    assert.equal((await last.start).royale?.resumed, true);
    let active = last;
    if (room) {
      last.socket.close();
      await last.closed;
      await waitForSeat();
      active = connect(undefined, entry.soloKey);
      const restored = await active.start;
      assert.equal(restored.royale?.resumed, true);
      assert.equal(restored.selfUnitId, entry.selfUnitId);
      assert.equal(restored.joinedByLink, undefined);
    }
    active.socket.send(JSON.stringify({ t: 'leave' }));
    active.socket.close();
    await active.closed;
    await delay(100);
    assert.equal(await hint(), undefined);
  }
  console.log(
    'Guest and account Solo resumes passed. Verified private hints, exact seats, stale tabs, replacements and explicit leave.',
  );
  if (invite) await inviteDuel(host, account, guest);
} finally {
  for (const socket of sockets) socket.terminate();
  child.kill();
  await stopped;
  await rm(dir, { recursive: true, force: true });
}

async function refuseSecondTab(host, cookie, protocol = 'col-solo-invite') {
  const other = new WebSocket(`ws://${host}/ws`, [protocol], { headers: { cookie } });
  sockets.add(other);
  const [code] = await once(other, 'close', { signal });
  assert.equal(code, 4411);
}

// Two distinct sessions on the same local game server. Drive the real
// message parser and compare only the fields each person receives.
async function inviteDuel(host, account, guest) {
  const peers = [];
  async function until(read) {
    for (;;) {
      for (const peer of peers) {
        if (peer.failure) throw peer.failure;
        assert.ok(peer.socket.readyState < WebSocket.CLOSING, 'Player disconnected');
      }
      const observed = read();
      if (observed) return observed;
      await delay(15, undefined, { signal });
    }
  }
  async function joinSeat(cookie, inviteKey) {
    const socket = new WebSocket(
      `ws://${host}/ws`,
      inviteKey ? ['col-solo-invite'] : room ? ['col-solo-host'] : [],
      {
        headers: { cookie },
      },
    );
    sockets.add(socket);
    const send = (msg) => socket.send(JSON.stringify(msg));
    const peer = { socket, send };
    peers.push(peer);
    socket.on('error', (err) => {
      peer.failure = err;
    });
    socket.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.t === 'error') peer.failure = new Error(msg.message);
      if (msg.t === 'solo_room') peer.room = msg;
      if (msg.t === 'royale_result') peer.result = msg;
      if (msg.t === 'match_end') peer.ended = true;
      if (msg.t === 'solo_again') peer.again = msg;
      if (msg.t === 'match_start') peer.start = msg;
      if (msg.t === 'snap' && msg.royale) peer.view = msg.royale;
    });
    await once(socket, 'open', { signal });
    send({ t: 'hello', screen: 'royale' });
    const pick = { championId: 'dain', sigils: ['riftstep', 'mend'], skin: 0 };
    send(
      room && !inviteKey
        ? { t: 'solo_host', ...pick }
        : { t: 'royale', v: 'respawn', ...pick, inviteKey },
    );
    await until(() => (room ? peer.room : peer.start));
    return peer;
  }
  const a = await joinSeat(account);
  const key = room ? a.room.key : a.start.soloKey;
  assert.match(key, /^[a-zA-Z0-9_-]{16}$/);
  if (room) {
    assert.equal(a.room.state, 'host');
    await refuseSecondTab(host, account);
  }
  const b = await joinSeat(guest, key);
  if (room) {
    await until(() => a.room.state === 'ready');
    assert.equal(b.room.state, 'guest');
    assert.equal(b.room.ticket, undefined);
    assert.equal(b.room.key, undefined);
    assert.ok(a.room.ticket > 0);
    b.send({ t: 'solo_start', ticket: a.room.ticket });
    const pong = once(b.socket, 'pong', { signal });
    b.socket.ping();
    await pong;
    assert.ok(peers.every((p) => !p.start && !p.view));
    a.send({ t: 'solo_start', ticket: a.room.ticket });
    await until(() => peers.every((p) => p.start));
    assert.ok(peers.every((p) => p.start.soloKey && p.start.soloKey !== key));
    assert.equal(a.start.joinedByLink, undefined);
    console.log(
      'Solo room passed. Same-account tabs refused, both waited for the host, fresh match links issued.',
    );
  }
  for (const p of peers) {
    p.send({ t: 'loaded' });
    p.send({ t: 'stop' });
  }
  assert.equal(b.start.joinedByLink, true);
  assert.notEqual(a.start.selfUnitId, b.start.selfUnitId);
  const link = await until(() => peers.every((p) => p.view?.rally === 'open') && a.view.rallyLink);
  assert.equal(b.view.rallyLink, link);
  assert.ok(a.view.rallyUntil > 0);
  assert.equal(b.view.rallyUntil, a.view.rallyUntil);
  b.send({ t: 'rally', seek: true, link, between: true });
  await until(() => a.view.rally === 'asked' && b.view.rally === 'waiting');
  assert.equal(a.view.rallyUntil, b.view.rallyUntil);
  assert.equal(a.view.rallyAsk, undefined);
  a.send({ t: 'rally', seek: true, link, between: true });
  await until(() => peers.every((p) => p.view.rally?.at));
  assert.deepEqual(a.view.rally.at, b.view.rally.at);
  assert.equal(a.view.rally.until, b.view.rally.until);
  a.send({ t: 'rally', seek: false, link });
  await until(() => peers.every((p) => p.view.rally === 'open' && p.view.rallyLink === undefined));
  b.send({ t: 'rally', seek: true });
  const reply = await until(() => a.view.rally === 'asked' && a.view.rallyAsk);
  b.send({ t: 'rally', seek: false });
  await until(() => a.view.rally === 'open' && b.view.rally === 'open');
  a.send({ t: 'rally', seek: true, reply });
  // Wait for a round trip on the same connection before inspecting a
  // fresh view. An earlier open snapshot may still be in transit.
  const ack = once(a.socket, 'pong', { signal });
  a.socket.ping();
  await ack;
  const last = a.view;
  await until(() => a.view !== last);
  assert.equal(a.view.rally, 'open');
  assert.equal(a.view.rallyAsk, undefined);
  b.send({ t: 'rally', seek: true });
  const fresh = await until(() => a.view.rally === 'asked' && a.view.rallyAsk);
  assert.notEqual(fresh, reply);
  a.send({ t: 'rally', seek: true, reply: fresh });
  await until(() => peers.every((p) => p.view.rally?.at));
  assert.deepEqual(a.view.rally.at, b.view.rally.at);
  assert.equal(a.view.rallyLink, undefined);
  console.log(
    'Solo invite passed. Both sockets received the same deadline and point. Only the fresh public reply started a new meeting.',
  );
  if (!rematch) return;
  child.send('end-fixture');
  await until(() => peers.every((p) => p.ended));
  for (const p of peers) {
    assert.ok(p.result.rematch.ticket > 0);
    assert.ok(p.result.rematch.remainingMs > 0 && p.result.rematch.remainingMs <= 45000);
    p.oldKey = p.start.soloKey;
    p.start = p.view = undefined;
  }
  const agree = (p) => p.send({ t: 'solo_again', ticket: p.result.rematch.ticket, accept: true });
  const ready = (p) =>
    p.send({
      t: 'solo_continue',
      ticket: p.result.rematch.ticket,
      championId: 'dain',
      sigils: ['riftstep', 'mend'],
      skin: 0,
    });
  agree(b);
  await until(() => b.again?.state === 'waiting' && a.again?.state === 'asked');
  agree(a);
  await until(() => peers.every((p) => p.again?.state === 'launch'));
  ready(a);
  const acknowledged = once(a.socket, 'pong', { signal });
  a.socket.ping();
  await acknowledged;
  assert.ok(peers.every((p) => !p.start && !p.view));
  ready(b);
  await until(() => peers.every((p) => p.start));
  for (const p of peers) {
    assert.notEqual(p.start.soloKey, p.oldKey);
    assert.equal(p.start.royale.v, 'respawn');
    assert.equal(p.start.royale.resumed, undefined);
    p.send({ t: 'loaded' });
    p.send({ t: 'stop' });
  }
  assert.equal(a.start.joinedByLink, undefined);
  assert.equal(b.start.joinedByLink, true);
  assert.notEqual(a.start.selfUnitId, b.start.selfUnitId);
  await until(() => peers.every((p) => p.view?.rally === 'open' && p.view.rallyLink));
  assert.equal(a.view.rallyLink, b.view.rallyLink);
  console.log(
    'Solo rematch passed. Shortened first match, two votes, two ready screens, two new seats and a fresh optional duel.',
  );
}
