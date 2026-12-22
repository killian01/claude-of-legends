// What the seat reports say (server/seat_report.ts): one line per seat a
// person held online, newest last, then the shape of them all. Reads
// seats.jsonl under the data directory.
//
//   node scripts/seat_report.mjs /var/lib/docker/volumes/claude-of-legends_game_data/_data
//   node scripts/seat_report.mjs <data dir> 3        the last 3 days only
//   node scripts/seat_report.mjs <data dir> 3 CH     ...leaving one country out
//
// Read-only. No name is in the file and none is printed.

import { readFileSync } from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
if (!dir) {
  console.error('usage: node scripts/seat_report.mjs <data dir> [days] [country to leave out]');
  process.exit(2);
}
const days = process.argv[3] === undefined ? 0 : Number(process.argv[3]);
const skip = process.argv[4] ?? null;
let text = '';
try {
  text = readFileSync(path.join(dir, 'seats.jsonl'), 'utf8');
} catch {
  console.log(`no seat reports under ${dir} yet`);
  process.exit(0);
}
const cut = days > 0 ? Date.now() - days * 24 * 3600 * 1000 : 0;
const rows = [];
for (const line of text.split('\n')) {
  if (!line.trim()) continue;
  try {
    const r = JSON.parse(line);
    if (r.at >= cut && (skip === null || r.country !== skip)) rows.push(r);
  } catch {
    // a torn line is skipped
  }
}
if (rows.length === 0) {
  console.log('no seat reports in that window');
  process.exit(0);
}
const pad = (v, n) => String(v ?? '-').padEnd(n);
// The seat's first moments and its frame rate (version 2 lines on), and
// how finely the page drew (version 3 on): the step it last stood on and
// the deepest of the seat (a match may start below the top, where its last
// one left it), the lean level (1 no effect lights, 2 no antialiasing either),
// the ratio, the picture's pixels, and no shadows when they were off.
function moments(r) {
  if (r.v < 2) return '';
  const at = (label, s) => (s === null || s === undefined ? '' : ` ${label}@${s}s`);
  const fps = r.fps === null ? '' : ` fps ${r.fps} (low ${r.fpsLow})`;
  const mode = r.variant ? ` ${r.variant}` : ` ${r.queue}${r.game ? ` ${r.game}` : ''}`;
  return ` |${mode}${at('hit', r.firstHitS)}${at('hurt', r.firstHurtS)}${at('takedown', r.firstTakedownS)}${at('cache', r.firstCacheS)}${at('died', r.diedS)}${fps}${drawn(r)}`;
}
function drawn(r) {
  if (r.v < 3 || r.step === null || r.step === undefined) return '';
  const lean = r.lean > 0 ? ` lean ${r.lean}` : '';
  return ` step ${r.step} (deep ${r.stepDeep})${lean} x${r.ratio} ${r.px}${r.shadows ? '' : ' no shadows'}`;
}
console.log(
  `${pad('when (UTC)', 12)}${pad('cc', 4)}${pad('dev', 7)}${pad('who', 6)}${pad('how', 7)}${pad('held', 7)}${pad('load', 6)}${pad('1st', 6)}${pad('orders', 7)}${pad('walked', 7)}${pad('pts', 5)}${pad('cs', 4)}${pad('k/d/a', 7)}ping (max)  orders by kind | first steps`,
);
for (const r of rows) {
  const when = new Date(r.at).toISOString().slice(5, 16).replace('T', ' ');
  console.log(
    `${pad(when, 12)}${pad(r.country, 4)}${pad(r.mobile ? 'phone' : 'pc', 7)}${pad(r.guest ? 'guest' : 'acct', 6)}${pad(r.how, 7)}${pad(`${r.heldS}s`, 7)}${pad(r.loadS === null ? '-' : `${r.loadS}s`, 6)}${pad(r.firstOrderS === null ? '-' : `${r.firstOrderS}s`, 6)}${pad(r.orders, 7)}${pad(`${r.walkedM}m`, 7)}${pad(r.points, 5)}${pad(r.cs, 4)}${pad(`${r.kills}/${r.deaths}/${r.assists}`, 7)}${pad(r.pingMs === null ? '-' : `${r.pingMs} ms (${r.pingMaxMs})`, 12)}${Object.entries(
      r.kinds ?? {},
    )
      .map(([k, n]) => `${k}:${n}`)
      .join(' ')}${r.steps?.length ? ` | ${r.steps.join(' ')}` : ''}${moments(r)}`,
  );
}
const med = (xs) => {
  const s = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b);
  if (s.length === 0) return '-';
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const share = (n) => `${n}/${rows.length} (${Math.round((100 * n) / rows.length)}%)`;
console.log('');
console.log(`seats: ${rows.length}`);
console.log(
  `median held: ${med(rows.map((r) => r.heldS))} s, median load: ${med(rows.map((r) => r.loadS))} s`,
);
console.log(`gave at least one order: ${share(rows.filter((r) => r.orders > 0).length)}`);
console.log(`median first order: ${med(rows.map((r) => r.firstOrderS))} s after the seat started`);
console.log(`walked more than 20 m: ${share(rows.filter((r) => r.walkedM > 20).length)}`);
console.log(`scored a point: ${share(rows.filter((r) => r.points > 0).length)}`);
console.log(`left by closing the tab: ${share(rows.filter((r) => r.how === 'closed').length)}`);
const v2 = rows.filter((r) => r.v >= 2);
if (v2.length > 0) {
  const within = (key, s) => v2.filter((r) => r[key] !== null && r[key] <= s).length;
  console.log(
    `since the first moments are told (${v2.length} seats): a blow given within 30 s ${within('firstHitS', 30)}, taken within 30 s ${within('firstHurtS', 30)}, a cache within 60 s ${within('firstCacheS', 60)}, a takedown at all ${v2.filter((r) => r.firstTakedownS !== null).length}; median fps ${med(v2.map((r) => r.fps))}`,
  );
}
const v3 = rows.filter((r) => r.v >= 3 && r.step !== null && r.step !== undefined);
if (v3.length > 0) {
  const mpx = (px) => {
    const [w, h] = String(px).split('x').map(Number);
    return Math.round((w * h) / 1e4) / 100;
  };
  console.log(
    `since the quality step is told (${v3.length} seats): below the top at some point ${v3.filter((r) => r.stepDeep > 0).length}, still below at the end ${v3.filter((r) => r.step > 0).length}, lean ${v3.filter((r) => r.lean > 0).length}, median megapixels ${med(v3.map((r) => mpx(r.px)))}`,
  );
}
// How the game ran for the seats that played: frames, the round trip, the
// page standing still, the load. A stall is a round trip a second or more
// over the seat's own median: the page stood still, or the link dropped,
// while the usual trip says how far the seat is from the server.
const played = rows.filter((r) => r.orders > 0);
const drewAny = played.filter((r) => r.fps !== null && r.fps !== undefined);
if (drewAny.length > 0) {
  const of = (n, all) =>
    `${n}/${all.length} (${all.length ? Math.round((100 * n) / all.length) : 0}%)`;
  const quarter = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 4)];
  const ninth = (xs) => {
    const v = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b);
    return v.length ? v[Math.min(v.length - 1, Math.floor(v.length * 0.9))] : '-';
  };
  const timed = played.filter((r) => r.pingMs);
  const phones = drewAny.filter((r) => r.mobile);
  const desks = drewAny.filter((r) => !r.mobile);
  console.log('');
  console.log(`how it ran (${played.length} seats that gave an order):`);
  // Lines before version 6 counted the menus before a short seat among
  // its frames, and left out a frame that took over a second: they read
  // faster than the same play does from 6 on.
  const older = drewAny.filter((r) => r.v < 6).length;
  if (older > 0 && older < drewAny.length) {
    console.log(
      `  (${older} of these ${drewAny.length} lines are from before version 6, whose frames a second read faster than the same play does since: a rise in slow seats across the two is the count, not the game)`,
    );
  }
  console.log(
    `  frames a second: median ${med(drewAny.map((r) => r.fps))}, a quarter under ${quarter(drewAny.map((r) => r.fps))}, under 30: ${of(drewAny.filter((r) => r.fps < 30).length, drewAny)}, lowest moment under 20: ${of(drewAny.filter((r) => r.fpsLow < 20).length, drewAny)}`,
  );
  console.log(
    `  computers: median ${med(desks.map((r) => r.fps))} (lowest ${med(desks.map((r) => r.fpsLow))}), ${desks.length} seats; phones: median ${med(phones.map((r) => r.fps))} (lowest ${med(phones.map((r) => r.fpsLow))}), ${phones.length} seats`,
  );
  const top = drewAny.filter((r) => r.fps < 30 && r.stepDeep === 0);
  const floor = drewAny.filter((r) => r.fps < 30 && r.stepDeep >= 3);
  console.log(
    `  under 30 and never stepped down: ${top.length} (median held ${med(top.map((r) => r.heldS))} s); under 30 three steps down or more: ${floor.length} (median held ${med(floor.map((r) => r.heldS))} s)`,
  );
  // From version 6: whether the browser said it draws without a graphics
  // card, and the graphics the player chose in the settings.
  const said = played.filter((r) => typeof r.soft === 'boolean');
  if (said.length > 0) {
    const soft = said.filter((r) => r.soft);
    console.log(
      `  drawing without a graphics card: ${of(soft.length, said)} (median fps ${med(soft.map((r) => r.fps))}); graphics chosen in the settings: Low ${said.filter((r) => r.graphics === 'low').length}, High ${said.filter((r) => r.graphics === 'high').length}`,
    );
  }
  console.log(
    `  round trip: median ${med(timed.map((r) => r.pingMs))} ms, over 150 ms: ${of(timed.filter((r) => r.pingMs > 150).length, timed)}, over 250 ms: ${of(timed.filter((r) => r.pingMs > 250).length, timed)}`,
  );
  console.log(
    `  stalled a second or more: ${of(timed.filter((r) => r.pingMaxMs > r.pingMs + 1000).length, timed)}, three seconds or more: ${of(timed.filter((r) => r.pingMaxMs > r.pingMs + 3000).length, timed)}`,
  );
  // What a stall of a second or more was made of, for the seats whose page
  // said how long it stood still (version 5 lines on): the page's own
  // standstill, or the line under a page that drew along.
  const told = timed.filter((r) => typeof r.hitchMs === 'number');
  if (told.length > 0) {
    const pageStill = told.filter((r) => r.hitchMs >= 1000);
    const lineStall = told.filter(
      (r) => typeof r.lineMaxMs === 'number' && r.lineMaxMs > r.pingMs + 1000,
    );
    console.log(
      `  of ${told.length} seats that said: the page stood still a second or more on ${of(pageStill.length, told)}, the line stalled a second or more on ${of(lineStall.length, told)}`,
    );
  }
  const queues = new Map();
  const doors = new Map();
  for (const r of played) {
    const k = r.variant ?? r.game ?? r.queue ?? '?';
    if (!queues.has(k)) queues.set(k, []);
    queues.get(k).push(r.loadS);
    if (typeof r.doorS === 'number') {
      if (!doors.has(k)) doors.set(k, []);
      doors.get(k).push(r.doorS);
    }
  }
  if (doors.size > 0) {
    console.log(
      `  wait to the first picture, median and nine in ten under: ${[...doors].map(([k, xs]) => `${k} ${med(xs)} s / ${ninth(xs)} s (${xs.length})`).join(', ')}`,
    );
  }
  console.log(
    `  load, median and nine in ten under: ${[...queues].map(([k, xs]) => `${k} ${med(xs)} s / ${ninth(xs)} s (${xs.length})`).join(', ')}`,
  );
  // Where the seats are from the server, coarsely: the round trip follows
  // the distance, so a region is read before a country with three seats.
  const REGIONS = {
    Europe:
      'AT BE BG CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LT LU LV MT NL NO PL PT RO RS SE SI SK UA',
    'North America': 'CA US MX',
    'South and Central America': 'AR BO BR CL CO CR DO EC GT PA PE PY UY VE',
    'East Asia': 'CN HK JP KR MO TW',
    'South and South-east Asia': 'BD ID IN KH LK MM MY NP PH PK SG TH VN',
    'Western Asia and Africa': 'AE AZ DZ EG GE IL IQ IR JO KE KZ MA NG QA SA TN TR ZA',
    Oceania: 'AU NZ',
  };
  const regionOf = (cc) =>
    Object.keys(REGIONS).find((k) => REGIONS[k].split(' ').includes(cc)) ?? 'elsewhere';
  const byRegion = new Map();
  for (const r of played) {
    const k = regionOf(r.country);
    if (!byRegion.has(k)) byRegion.set(k, []);
    byRegion.get(k).push(r);
  }
  console.log('  by region: seats, median round trip, over 250 ms, median fps, median held');
  for (const [k, rs] of [...byRegion].sort((a, b) => b[1].length - a[1].length)) {
    const t = rs.filter((r) => r.pingMs);
    console.log(
      `    ${pad(k, 28)}${pad(rs.length, 5)}${pad(`${med(t.map((r) => r.pingMs))} ms`, 10)}${pad(`${t.filter((r) => r.pingMs > 250).length}/${t.length}`, 8)}${pad(med(rs.map((r) => r.fps)), 6)}${Math.round(med(rs.map((r) => r.heldS)))} s`,
    );
  }
}
// Since the browser and the system are told (version 5 on): how each
// pair draws, so a browser the game runs badly in stands out from a slow
// machine or a far connection. A stall is a round trip a second or more
// over the seat's median: the page stood still, not the network.
const v5 = rows.filter((r) => r.v >= 5 && r.orders > 0);
if (v5.length > 0) {
  const byAgent = new Map();
  for (const r of v5) {
    const k = `${r.browser} on ${r.system}`;
    if (!byAgent.has(k)) byAgent.set(k, []);
    byAgent.get(k).push(r);
  }
  console.log('');
  console.log(
    'by browser (seats that gave an order): seats, median fps, median lowest, under 30 fps, stalled, median held',
  );
  for (const [k, rs] of [...byAgent].sort((a, b) => b[1].length - a[1].length)) {
    const drew = rs.filter((r) => r.fps !== null && r.fps !== undefined);
    const slow = drew.filter((r) => r.fps < 30).length;
    const stalled = rs.filter((r) => r.pingMs && r.pingMaxMs > r.pingMs + 1000).length;
    console.log(
      `  ${pad(k, 22)}${pad(rs.length, 5)}${pad(med(drew.map((r) => r.fps)), 6)}${pad(med(drew.map((r) => r.fpsLow)), 6)}${pad(`${slow}/${drew.length}`, 8)}${pad(`${stalled}/${rs.length}`, 8)}${med(rs.map((r) => r.heldS))} s`,
    );
  }
}
const byCountry = new Map();
for (const r of rows) {
  const k = r.country ?? '??';
  if (!byCountry.has(k)) byCountry.set(k, []);
  byCountry.get(k).push(r);
}
console.log('');
console.log('by country: seats, median held, median ping, median fps');
for (const [k, rs] of [...byCountry].sort((a, b) => b[1].length - a[1].length)) {
  console.log(
    `  ${pad(k, 4)}${pad(rs.length, 4)}${pad(`${med(rs.map((r) => r.heldS))} s`, 9)}${pad(`${med(rs.map((r) => r.pingMs))} ms`, 9)}${med(rs.map((r) => r.fps))}`,
  );
}
