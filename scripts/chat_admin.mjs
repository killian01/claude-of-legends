// The maintainer's hand on the site's chat (CONTEXT.md: Commons), on the
// store itself: there is no route for any of this on the web. Safe while the
// server runs; every open page follows at its next read.
//
//   node scripts/chat_admin.mjs <data dir>               the last 40 messages
//   node scripts/chat_admin.mjs <data dir> list 200      more of them
//   node scripts/chat_admin.mjs <data dir> reports       reported, hidden, muted
//   node scripts/chat_admin.mjs <data dir> hide <id>     hides a message
//   node scripts/chat_admin.mjs <data dir> show <id>     puts it back
//   node scripts/chat_admin.mjs <data dir> mute <id|@writer> [hours, 24]
//   node scripts/chat_admin.mjs <data dir> unmute <id|@writer>
//
// A writer is an internal number: above zero an account, below a Guest.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const [dir, verb = 'list', what, more] = process.argv.slice(2);
const stop = (text) => {
  console.error(text);
  process.exit(2);
};
if (!dir || !['list', 'reports', 'hide', 'show', 'mute', 'unmute'].includes(verb))
  stop('usage: node scripts/chat_admin.mjs <data dir> [list|reports|hide|show|mute|unmute] ...');
const file = path.join(dir, 'community.sqlite3');
if (!existsSync(file)) stop(`no ${file}: is the data directory right?`);
const db = new DatabaseSync(file);
db.exec('PRAGMA busy_timeout=5000');
if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='commons'").get())
  stop('this store has no chat yet: start the server on it once');

// The names as the server last wrote them, for reading only.
const names = new Map();
for (const [store, key] of [
  ['accounts.json', 'accounts'],
  ['guests.json', 'guests'],
]) {
  try {
    const parsed = JSON.parse(readFileSync(path.join(dir, store), 'utf8'));
    for (const p of Array.isArray(parsed) ? parsed : (parsed[key] ?? [])) names.set(p.id, p.name);
  } catch {
    // No such store yet.
  }
}
const who = (id) => `${names.get(id) ?? 'unknown'} @${id}`;
const when = (at) => new Date(at).toISOString().slice(0, 16).replace('T', ' ');
const now = Date.now();
const print = (l) => {
  const reports = db.prepare('SELECT count(*) n FROM commons_reports WHERE line=?').get(l.id).n;
  const marks = [
    reports > 0 ? `${reports} report${reports === 1 ? '' : 's'}` : '',
    l.hidden === null ? '' : `hidden ${when(l.hidden)}`,
  ].filter(Boolean);
  const text = l.kind === 'call' ? `wants to play ${l.place}` : l.text;
  console.log(
    `${String(l.id).padStart(6)}  ${when(l.at)}  ${who(l.owner)}: ${text}${
      marks.length > 0 ? `  [${marks.join(', ')}]` : ''
    }`,
  );
};
const WRITTEN = "SELECT * FROM commons WHERE kind IN ('say','call')";

// A message by its id, or its writer as @number.
function message() {
  const line = /^\d+$/.test(what ?? '')
    ? db.prepare(`${WRITTEN} AND id=?`).get(Number(what))
    : undefined;
  if (!line) stop(`no message ${what ?? '(give its id)'}`);
  return line;
}
function writer() {
  return /^@-?\d+$/.test(what ?? '') ? Number(what.slice(1)) : message().owner;
}
// Every page starts over from a whole list (server/commons.ts restate).
function changed(write) {
  db.exec('BEGIN IMMEDIATE');
  write();
  db.exec('UPDATE commons_state SET rev=rev+1');
  db.exec('COMMIT');
}

if (verb === 'list') {
  const count = Math.max(1, Math.trunc(Number(what ?? 40)) || 40);
  const lines = db.prepare(`${WRITTEN} ORDER BY id DESC LIMIT ?`).all(count).reverse();
  if (lines.length === 0) console.log('nobody wrote yet');
  for (const l of lines) print(l);
} else if (verb === 'reports') {
  const lines = db
    .prepare(
      `${WRITTEN} AND (hidden IS NOT NULL OR id IN (SELECT line FROM commons_reports)) ORDER BY id`,
    )
    .all();
  if (lines.length === 0) console.log('nothing reported or hidden');
  for (const l of lines) {
    print(l);
    for (const r of db.prepare('SELECT * FROM commons_reports WHERE line=? ORDER BY at').all(l.id))
      console.log(`          reported ${when(r.at)} by ${who(r.owner)}`);
  }
  for (const m of db.prepare('SELECT * FROM commons_mutes WHERE until>? ORDER BY until').all(now))
    console.log(`muted until ${when(m.until)}  ${who(m.owner)}  (${m.why})`);
} else if (verb === 'hide' || verb === 'show') {
  const line = message();
  changed(() => {
    db.prepare('UPDATE commons SET hidden=? WHERE id=?').run(verb === 'hide' ? now : null, line.id);
    // Put back, it takes new reports to hide it again.
    if (verb === 'show') db.prepare('DELETE FROM commons_reports WHERE line=?').run(line.id);
  });
  print({ ...line, hidden: verb === 'hide' ? now : null });
} else if (verb === 'mute') {
  const id = writer();
  const hours = Number(more ?? 24);
  if (!(hours > 0)) stop('for how many hours?');
  const until = Math.round(now + hours * 3_600_000);
  changed(() =>
    db
      .prepare(
        `INSERT INTO commons_mutes VALUES(?,?,?,'the maintainer')
         ON CONFLICT(owner) DO UPDATE SET until=excluded.until,at=excluded.at,why=excluded.why`,
      )
      .run(id, until, now),
  );
  console.log(`${who(id)} cannot write until ${when(until)}`);
} else {
  const id = writer();
  changed(() => db.prepare('DELETE FROM commons_mutes WHERE owner=?').run(id));
  console.log(`${who(id)} can write`);
}
db.close();
