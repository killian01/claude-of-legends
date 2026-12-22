import { describe, expect, it } from 'vitest';
import { CommonsPace, type Writer } from '../server/commons_pace';

const T = 1_700_000_000_000;
const account: Writer = { id: 7, guest: false, newcomer: false, place: 'a' };
const guest: Writer = { id: -3, guest: true, newcomer: false, place: 'a' };
const fresh: Writer = { id: -4, guest: true, newcomer: true, place: 'a' };

// Writes as fast as it is allowed for a while; how many went through.
function flood(pace: CommonsPace, who: () => Writer, ms: number, from = T): number {
  let n = 0;
  for (let t = from; t < from + ms; t += 250) {
    const w = who();
    if (pace.waitMs(w, t) > 0) continue;
    pace.note(w, null, t);
    n++;
  }
  return n;
}

describe('the pace of the Commons', () => {
  it('takes one message each 4 s, 8 a minute, 40 an hour', () => {
    const pace = new CommonsPace();
    pace.note(account, 'hi', T);
    expect(pace.waitMs(account, T + 1000)).toBe(3000);
    expect(pace.waitMs(account, T + 4000)).toBe(0);
    expect(flood(new CommonsPace(), () => account, 60_000)).toBe(8);
    expect(flood(new CommonsPace(), () => account, 3_600_000)).toBe(40);
  });

  it('takes half of it from a Guest who never finished a match', () => {
    const pace = new CommonsPace();
    pace.note(fresh, 'hi', T);
    expect(pace.waitMs(fresh, T + 4000)).toBe(4000);
    expect(flood(new CommonsPace(), () => fresh, 60_000)).toBe(4);
    expect(flood(new CommonsPace(), () => fresh, 3_600_000)).toBe(20);
  });

  it('bounds the Guests of one connection together, new ones above all', () => {
    let id = -100;
    const another = (newcomer: boolean) => () => ({ ...fresh, newcomer, id: id-- });
    expect(flood(new CommonsPace(), another(true), 60_000)).toBe(8);
    expect(flood(new CommonsPace(), another(true), 3_600_000)).toBe(40);
    expect(flood(new CommonsPace(), another(false), 60_000)).toBe(16);
    expect(flood(new CommonsPace(), another(false), 3_600_000)).toBe(80);
    // An account of the same place is not held by them, nor another place.
    const pace = new CommonsPace();
    flood(pace, another(true), 60_000);
    expect(pace.waitMs(fresh, T + 59_000)).toBeGreaterThan(0);
    expect(pace.waitMs(account, T + 59_000)).toBe(0);
    expect(pace.waitMs({ ...fresh, place: 'b' }, T + 59_000)).toBe(0);
  });

  it('gives a new account its whole pace and no more to a run of new accounts', () => {
    const made = { ...account, newcomer: true };
    expect(flood(new CommonsPace(), () => made, 60_000)).toBe(8);
    expect(flood(new CommonsPace(), () => made, 3_600_000)).toBe(40);
    let id = 100;
    expect(flood(new CommonsPace(), () => ({ ...made, id: id++ }), 60_000)).toBe(8);
    expect(flood(new CommonsPace(), () => ({ ...made, id: id++ }), 3_600_000)).toBe(40);
  });

  it('hears the same words twice from one writer, or from one connection of Guests', () => {
    const pace = new CommonsPace();
    pace.note(guest, 'Come and see my page', T);
    expect(pace.repeats(guest, 'come and see my page!', T + 9000)).toBe(true);
    expect(pace.repeats(fresh, 'come and see my page', T + 9000)).toBe(true);
    expect(pace.repeats(account, 'come and see my page', T + 9000)).toBe(false);
    expect(pace.repeats({ ...fresh, place: 'b' }, 'come and see my page', T + 9000)).toBe(false);
    // Two people of one house may both say a short thing.
    pace.note(guest, 'anyone?', T + 9000);
    expect(pace.repeats(guest, 'Anyone', T + 20_000)).toBe(true);
    expect(pace.repeats(fresh, 'anyone', T + 20_000)).toBe(false);
    // Something else was said since: it is not twice in a row.
    expect(pace.repeats(guest, 'come and see my page', T + 20_000)).toBe(false);
    expect(pace.repeats(guest, 'anyone', T + 9000 + 3_600_000)).toBe(false);
  });

  it('keeps the newcomers of a muted Guest waiting, and nobody else there', () => {
    const pace = new CommonsPace();
    pace.quieten('a', T + 5000);
    expect(pace.waitMs(fresh, T)).toBe(5000);
    expect(pace.waitMs(guest, T)).toBe(0);
    expect(pace.waitMs(account, T)).toBe(0);
  });

  it('follows a Guest into its account and forgets what no limit needs', () => {
    const pace = new CommonsPace();
    pace.note(guest, 'hi', T);
    pace.claim(guest.id, 7);
    expect(pace.waitMs(account, T + 1000)).toBe(3000);
    expect(pace.repeats(account, 'hi', T + 5000)).toBe(true);
    pace.quieten('a', T + 1000);
    pace.prune(T + 3_600_000);
    expect(pace.tracked).toBe(0);
  });
});
