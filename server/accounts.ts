import type { Progress } from '../src/net/progress';
import type { Contacts } from './friends';
// Accounts: the persistent identity a person plays under (CONTEXT.md).
// One name, owned; one password, the only secret; one email address; the
// rating and history earned under it. Replaces the token-keyed identity
// ADR 0006 retired, where a cleared localStorage made a new player and a
// free-text name belonged to nobody.
//
// Two indexes, and the difference between them is the whole design.
//
// The name index is keyed on the folded reading of the name
// (server/account_name.ts) and an entry is NEVER removed. A name an
// account releases by renaming stays pointed at that account: the name is
// also the login identifier, so recycling it would send the old owner's
// password to a stranger's login attempt.
//
// The email index CAN release, and must (ADR 0007). An address is held
// from the moment someone registers with it, which is what keeps ten
// accounts off one mailbox, and is also what would let someone hold a
// stranger's address forever. So an unconfirmed claim lapses after a week
// (server/email_claim.ts) and the address goes back into circulation. A
// confirmed one never lapses: a real person has proven they read that
// mailbox, and taking it from them would hand their password reset to
// whoever registered it next.
//
// A third index arrived with ADR 0008 and became a door with ADR 0009,
// and it behaves like neither of the others. A Discord id is verified the
// instant it exists, because it came back from Discord itself rather than
// from a form, so there is nothing to confirm and no claim to lapse. It
// is exclusive for good (one Discord account, one game account), because
// it is how that account's owner gets back in.

import { foldName, nameWordsBlocked, validateName } from './account_name';
import { deriveName } from './discord_name';
import type { DiscordIdentity } from './discord_oauth';
import { foldEmail, validateEmail } from './email_address';
import { claimHolds } from './email_claim';
import { championPrice, dayIndex, matchLaurels, STARTER_COLLECTION } from './laurels';
import { hashPassword, type PasswordHash, validatePassword, verifyPassword } from './password';
import { BASE_RATING } from './rating';
import { wholeBest } from './royale_ranking';
import { SaveRun } from './save_run';
import { loadJson, saveJsonAtomic } from './store';

export interface AccountEmail {
  // As the owner typed it; this is what mail is addressed to.
  address: string;
  // The folded reading uniqueness was judged on.
  fold: string;
  // When the claim was staked. The lapse window runs from here.
  claimedAt: number;
  // Set once the owner has followed the link sent to it.
  confirmed: boolean;
}

// The Discord identity behind this account (ADR 0009). The id is what
// uniqueness is judged on and never changes; the name is a copy of what
// Discord showed at link time, kept only so the owner recognises the link
// they made, and it goes stale the day they rename themselves there.
export interface DiscordLink {
  id: string;
  username: string;
  linkedAt: number;
}

export interface Account {
  contacts?: Contacts;
  progress?: Progress;
  id: number;
  // As the owner typed it; this is what everyone sees.
  name: string;
  // The folded reading uniqueness was judged on, stored so a reload does
  // not have to recompute the whole index from names.
  fold: string;
  // Absent on an account created through Discord (ADR 0009): such an
  // account has no password until a mailed reset lands one, and no
  // password opens it in the meantime. authenticate() holds that line.
  password?: PasswordHash;
  // Absent on an account registered before ADR 0007, and on one whose
  // unconfirmed claim lapsed. Such an account plays exactly as before; it
  // simply has no way to recover a forgotten password until it adds one.
  email?: AccountEmail;
  // The Discord account that signs this one in, when the account was
  // created through Discord (ADR 0009). Absent on a name-and-password
  // account, which plays, is rated and places on the ladder identically.
  discord?: DiscordLink;
  createdAt: number;
  seenAt: number;
  // Elo (server/rating.ts); only rated matches move it.
  rating: number;
  ratedGames: number;
  // The play currency (ADR 0018). Absent on an account that has not been
  // through the crossing yet: the boot backfill reads what its recorded
  // matches would have earned and writes the number, so absent means
  // "not yet counted" and zero means "counted, and it earned nothing".
  laurels?: number;
  // The champions this account bought, WITHOUT the starter collection:
  // the starter is a rule and not a possession, so it may change without
  // rewriting anyone's file. collectionOf() is what reads as the
  // collection (CONTEXT.md).
  recruited?: string[];
  // The day (server/laurels.ts dayIndex) the first-win bonus was last
  // paid, so the second win of a day pays the ordinary win.
  lastWinDay?: number;
  // Banked on the ladder of every human (ADR 0027, server/points.ts),
  // never spent. Absent reads as none.
  points?: number;
  // The most Respawn takedowns one seat scored, counted since landing for
  // a drop-in (ADR 0033). Absent reads as none. The owner's own number:
  // never on the public shape.
  royaleBest?: number;
}

// What an account created from a Guest takes with it (ADR 0027, ADR
// 0033): the Guest's points, its Respawn best, and its chosen name when it
// chose one, which the new account may then wear although a Guest holds
// it.
export interface GuestClaim {
  progress?: Progress;
  fold: string | null;
  points: number;
  best: number;
}

// Everything about an account that may leave the server TO ANOTHER
// PLAYER. The password hash and salt are absent by construction rather
// than by deletion, and so are the email address and the linked Discord,
// which are nobody else's business. tests/architecture.test.ts holds
// every one of those lines.
export interface PublicAccount {
  id: number;
  name: string;
  createdAt: number;
  rating: number;
  ratedGames: number;
}

// The champions an account may pick, whatever the week gives: the starter
// collection every account holds by rule, plus what it recruited. Never
// stored in this shape, so changing the starter changes every account.
export function collectionOf(a: Account): string[] {
  const out = [...STARTER_COLLECTION];
  for (const id of a.recruited ?? []) if (!out.includes(id)) out.push(id);
  return out;
}

export function publicAccount(a: Account): PublicAccount {
  return {
    id: a.id,
    name: a.name,
    createdAt: a.createdAt,
    rating: a.rating,
    ratedGames: a.ratedGames,
  };
}

// What an account may see about ITSELF, which is the public shape plus
// the address it registered with, whether that address is confirmed, and
// the Discord name it linked. Never built for anyone but the signed-in
// owner. The Discord ID is deliberately not here either: the owner has no
// use for a snowflake, and the name is what tells them which account they
// linked.
export interface SelfAccount extends PublicAccount {
  email: string | null;
  emailConfirmed: boolean;
  discord: string | null;
  // The balance and the collection, for the shop and the champion select
  // (ADR 0018). The owner's own business: what somebody else holds is not
  // on the public shape.
  laurels: number;
  collection: string[];
}

export function selfAccount(a: Account): SelfAccount {
  return {
    ...publicAccount(a),
    email: a.email?.address ?? null,
    emailConfirmed: a.email?.confirmed ?? false,
    discord: a.discord?.username ?? null,
    laurels: a.laurels ?? 0,
    collection: collectionOf(a),
  };
}

export type RegisterError =
  | 'name_invalid'
  | 'name_blocked'
  | 'name_taken'
  | 'password_invalid'
  | 'email_invalid'
  | 'email_taken';
export type RenameError = 'name_invalid' | 'name_blocked' | 'name_taken';
export type SetEmailError = 'email_invalid' | 'email_taken' | 'unknown_account';
export type LinkDiscordError = 'discord_taken' | 'unknown_account';
export type RecruitError =
  | 'unknown_account'
  | 'not_for_sale'
  | 'already_owned'
  | 'not_enough_laurels';

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

// What the on-disk file holds: the accounts, plus every name ever taken.
// Retired names have no account fields of their own; they are just a
// claim that nobody else may have this one. Email claims are NOT stored
// separately: they live on the account and are rebuilt into an index at
// boot, because unlike a name an address has exactly one holder at a time.
interface StoredState {
  accounts: Account[];
  // folded name -> the account that holds or held it.
  names: [string, number][];
}

export class AccountRegistry {
  private readonly byId = new Map<number, Account>();
  // Folded name -> account id. Never shrinks: see the header.
  private readonly nameOwner = new Map<string, number>();
  // Folded email -> account id. Shrinks when a claim lapses.
  private readonly emailOwner = new Map<string, number>();
  // Discord id -> account id. Never shrinks: the id was verified the day
  // it arrived, and it is the way back into the account it points at.
  private readonly discordOwner = new Map<string, number>();
  private nextId = 1;
  // A name held outside the registry: a Guest's chosen ladder name (ADR
  // 0027, server/guests.ts). Taken for every account but the one created
  // from that Guest.
  private heldElsewhere: (fold: string) => boolean = () => false;
  // Set when points or a Respawn best moved in memory that disk does not
  // know about: they come a minion at a time, and this file is rewritten
  // whole.
  private dirty = false;
  private readonly saves = new SaveRun('account registry');

  constructor(private readonly file: string) {
    const state = loadJson<StoredState>(file, { accounts: [], names: [] });
    for (const a of state.accounts) {
      this.byId.set(a.id, a);
      this.nextId = Math.max(this.nextId, a.id + 1);
    }
    for (const [fold, id] of state.names) this.nameOwner.set(fold, id);
    // A name index that lost entries (a hand-edited file) would let a
    // retired name be taken again, so rebuild what the accounts imply.
    for (const a of this.byId.values()) {
      if (!this.nameOwner.has(a.fold)) this.nameOwner.set(a.fold, a.id);
      if (a.email) this.emailOwner.set(a.email.fold, a.id);
      if (a.discord) this.discordOwner.set(a.discord.id, a.id);
    }
  }

  private persist(): void {
    // A broken disk must not break gameplay: identities keep working in
    // memory, and what failed to reach disk stays dirty so the next flush
    // (the timer's, the shutdown's) writes it once there is room.
    const state: StoredState = {
      accounts: [...this.byId.values()],
      names: [...this.nameOwner.entries()],
    };
    this.dirty = !this.saves.save(() => saveJsonAtomic(this.file, state));
  }

  // Whether this name is free for `forAccountId` to take. A name the
  // asking account already holds or held is theirs to take back. A name a
  // Guest holds is nobody's but that Guest's, and the account made from
  // it (`claimed`).
  private nameFree(fold: string, forAccountId?: number, claimed?: string | null): boolean {
    const owner = this.nameOwner.get(fold);
    if (owner !== undefined) return owner === forAccountId;
    return fold === claimed || !this.heldElsewhere(fold);
  }

  // Tells the registry which names the Guests hold (server/guests.ts).
  holdNamesElsewhere(check: (fold: string) => boolean): void {
    this.heldElsewhere = check;
  }

  // Whether an account holds or once held this folded name: a Guest may
  // not take it (ADR 0027), whether or not the account still wears it.
  holdsName(fold: string): boolean {
    return this.nameOwner.has(fold);
  }

  // Whether this address is free, releasing it first if the claim on it
  // has lapsed. Lazy rather than swept, so the answer is right the instant
  // the week is up rather than at the next sweep.
  private emailFree(fold: string, now: number, forAccountId?: number): boolean {
    const owner = this.emailOwner.get(fold);
    if (owner === undefined || owner === forAccountId) return true;
    const holder = this.byId.get(owner);
    if (!holder?.email || holder.email.fold !== fold) {
      // The index outlived what it pointed at.
      this.emailOwner.delete(fold);
      return true;
    }
    if (claimHolds(holder.email, now)) return false;
    this.releaseEmail(holder);
    return true;
  }

  // Drops a lapsed claim: the address goes back into circulation and the
  // account keeps its name, its rating and its whole history. Nothing is
  // ever deleted here, which is what ADR 0006 promised and ADR 0007 keeps.
  private releaseEmail(account: Account): void {
    if (!account.email) return;
    this.emailOwner.delete(account.email.fold);
    account.email = undefined;
  }

  // `claim` is the Guest this browser played as, when the request carried
  // its cookie (ADR 0027): the new account takes its points and may take
  // its chosen name. The caller retires the Guest once this succeeds.
  register(
    name: string,
    password: string,
    email: string,
    now: number,
    claim?: GuestClaim,
  ): Result<Account, RegisterError> {
    const nameErr = validateName(name);
    if (nameErr) return { ok: false, error: 'name_invalid' };
    if (nameWordsBlocked(name)) return { ok: false, error: 'name_blocked' };
    const passErr = validatePassword(password);
    if (passErr) return { ok: false, error: 'password_invalid' };
    // The address is optional at the door (ADR 0007, amended): none given
    // is an account without a claim, which setEmail() gives one later. One
    // given is checked and claimed exactly as before.
    const wantsEmail = email.trim().length > 0;
    if (wantsEmail) {
      const emailErr = validateEmail(email);
      if (emailErr) return { ok: false, error: 'email_invalid' };
    }
    const fold = foldName(name);
    if (!this.nameFree(fold, undefined, claim?.fold)) return { ok: false, error: 'name_taken' };
    const eFold = wantsEmail ? foldEmail(email) : null;
    if (eFold !== null && !this.emailFree(eFold, now)) return { ok: false, error: 'email_taken' };
    const account: Account = {
      id: this.nextId++,
      name,
      fold,
      password: hashPassword(password),
      createdAt: now,
      seenAt: now,
      rating: BASE_RATING,
      ratedGames: 0,
    };
    if (claim?.progress) account.progress = claim.progress;
    if (claim && claim.points > 0) account.points = claim.points;
    if (claim && claim.best > 0) account.royaleBest = wholeBest(claim.best);
    if (eFold !== null) {
      account.email = { address: email.trim(), fold: eFold, claimedAt: now, confirmed: false };
      this.emailOwner.set(eFold, account.id);
    }
    this.byId.set(account.id, account);
    this.nameOwner.set(fold, account.id);
    this.persist();
    return { ok: true, value: account };
  }

  // The other door in (ADR 0009): an identity a round trip through
  // Discord already proved, and nothing typed at all. The name is derived
  // from the Discord name, uniqueness included, and the account starts
  // with no password and no email: Discord is how its owner gets back in,
  // until they add an address and reset themselves a password.
  registerWithDiscord(
    identity: DiscordIdentity,
    now: number,
    claim?: GuestClaim,
  ): Result<Account, 'discord_taken'> {
    // Through findByDiscordId rather than the index directly, so an index
    // entry that outlived the account it pointed at (a hand-edited file)
    // refuses nobody. The caller signs that account in instead of landing
    // here, so this refusal is a race, not a flow.
    if (this.findByDiscordId(identity.id)) return { ok: false, error: 'discord_taken' };
    const name = deriveName(identity.username, (candidate) =>
      this.nameFree(foldName(candidate), undefined, claim?.fold),
    );
    const fold = foldName(name);
    const account: Account = {
      id: this.nextId++,
      name,
      fold,
      discord: { id: identity.id, username: identity.username, linkedAt: now },
      createdAt: now,
      seenAt: now,
      rating: BASE_RATING,
      ratedGames: 0,
    };
    if (claim?.progress) account.progress = claim.progress;
    if (claim && claim.points > 0) account.points = claim.points;
    if (claim && claim.best > 0) account.royaleBest = wholeBest(claim.best);
    this.byId.set(account.id, account);
    this.nameOwner.set(fold, account.id);
    this.discordOwner.set(identity.id, account.id);
    this.persist();
    return { ok: true, value: account };
  }

  // The name is matched on its folded reading, so a player who typed
  // "Bob" at signup still gets in typing "bob". Returns undefined for
  // both an unknown name and a wrong password, so the answer cannot be
  // used to learn which names exist.
  authenticate(name: string, password: string): Account | undefined {
    const id = this.nameOwner.get(foldName(name));
    if (id === undefined) return undefined;
    const account = this.byId.get(id);
    // A retired name points at an account whose current name is another
    // one; logging in with the old name must not work.
    if (!account || account.fold !== foldName(name)) return undefined;
    // An account created through Discord has no password, and no guess at
    // one may open it: its way in is the Discord callback (ADR 0009).
    if (!account.password) return undefined;
    if (!verifyPassword(password, account.password)) return undefined;
    return account;
  }

  rename(id: number, name: string, now: number): Result<Account, RenameError> {
    const account = this.byId.get(id);
    if (!account) return { ok: false, error: 'name_invalid' };
    const nameErr = validateName(name);
    if (nameErr) return { ok: false, error: 'name_invalid' };
    if (nameWordsBlocked(name)) return { ok: false, error: 'name_blocked' };
    const fold = foldName(name);
    if (!this.nameFree(fold, id)) return { ok: false, error: 'name_taken' };
    account.name = name;
    account.fold = fold;
    account.seenAt = now;
    // The name left behind keeps pointing here, and so stays out of
    // everyone else's reach for good.
    this.nameOwner.set(fold, id);
    this.persist();
    return { ok: true, value: account };
  }

  // Claims an address for an account: at registration through register(),
  // afterwards through here (a typo at signup, a changed mailbox, or an
  // account old enough to have none). The new claim starts unconfirmed
  // whatever the old one was, so changing an address cannot inherit the
  // trust of the address it replaced.
  setEmail(id: number, email: string, now: number): Result<Account, SetEmailError> {
    const account = this.byId.get(id);
    if (!account) return { ok: false, error: 'unknown_account' };
    const emailErr = validateEmail(email);
    if (emailErr) return { ok: false, error: 'email_invalid' };
    const fold = foldEmail(email);
    if (!this.emailFree(fold, now, id)) return { ok: false, error: 'email_taken' };
    // Setting the address you already have changes nothing, and must not:
    // restaking the claim here would un-confirm a confirmed address and
    // restart its week. Re-sending the link is a separate act.
    if (account.email?.fold === fold) return { ok: true, value: account };
    if (account.email && account.email.fold !== fold) {
      this.emailOwner.delete(account.email.fold);
    }
    account.email = { address: email.trim(), fold, claimedAt: now, confirmed: false };
    this.emailOwner.set(fold, id);
    this.persist();
    return { ok: true, value: account };
  }

  // The link was followed. `address` is what the link was issued for, and
  // it has to still be the account's address: an old link must not
  // confirm an address the account moved to afterwards.
  confirmEmail(id: number, address: string, now: number): boolean {
    const account = this.byId.get(id);
    if (!account?.email) return false;
    if (account.email.fold !== foldEmail(address)) return false;
    if (!claimHolds(account.email, now)) return false;
    account.email.confirmed = true;
    this.emailOwner.set(account.email.fold, id);
    this.persist();
    return true;
  }

  // Who to send a reset link to. CONFIRMED only, and that is the point: a
  // mistyped address at signup belongs to a stranger who never asked for
  // it, and resetting into their inbox would hand them the account.
  findByConfirmedEmail(email: string): Account | undefined {
    const id = this.emailOwner.get(foldEmail(email));
    if (id === undefined) return undefined;
    const account = this.byId.get(id);
    if (!account?.email?.confirmed) return undefined;
    return account;
  }

  // Attaches a Discord identity that has already been proved. Today its
  // one caller is the sign-in callback refreshing what Discord showed
  // (ADR 0009): relinking the same Discord to the same account updates
  // the stored name and nothing else, so a player who renamed themselves
  // on Discord sees the change catch up at their next sign-in.
  linkDiscord(
    id: number,
    identity: DiscordIdentity,
    now: number,
  ): Result<Account, LinkDiscordError> {
    const account = this.byId.get(id);
    if (!account) return { ok: false, error: 'unknown_account' };
    const holder = this.findByDiscordId(identity.id);
    if (holder && holder.id !== id) return { ok: false, error: 'discord_taken' };
    // This account swapping one Discord for another: the id it is leaving
    // goes back into circulation on the spot, or a link its owner
    // replaced would stay out of everyone's reach for nothing.
    if (account.discord && account.discord.id !== identity.id) {
      this.discordOwner.delete(account.discord.id);
    }
    const linkedAt = account.discord?.id === identity.id ? account.discord.linkedAt : now;
    account.discord = { id: identity.id, username: identity.username, linkedAt };
    this.discordOwner.set(identity.id, id);
    this.persist();
    return { ok: true, value: account };
  }

  findByDiscordId(discordId: string): Account | undefined {
    const id = this.discordOwner.get(discordId);
    if (id === undefined) return undefined;
    const account = this.byId.get(id);
    // The index outlived what it pointed at (a hand-edited file).
    if (account?.discord?.id !== discordId) return undefined;
    return account;
  }

  // A reset landed, or an owner changed their password deliberately.
  setPassword(id: number, password: string): boolean {
    const account = this.byId.get(id);
    if (!account) return false;
    if (validatePassword(password)) return false;
    account.password = hashPassword(password);
    this.persist();
    return true;
  }

  // Releases every claim whose week is up. Lazily done on lookup too, so
  // this is housekeeping rather than correctness: it keeps the index from
  // holding addresses nothing will ever ask about again.
  purgeExpiredClaims(now: number): number {
    let released = 0;
    for (const account of this.byId.values()) {
      if (account.email && !claimHolds(account.email, now)) {
        this.releaseEmail(account);
        released++;
      }
    }
    if (released > 0) this.persist();
    return released;
  }

  // Last seen, moved in memory only: this happens on every connection and
  // it is not worth a whole-file rewrite (see server/sessions.ts on the
  // same discipline). It reaches disk on the next persist for any reason.
  touch(id: number, now: number): void {
    const account = this.byId.get(id);
    if (account) account.seenAt = now;
  }

  // One rated match landed for this account; the delta is already signed.
  applyRating(id: number, delta: number): void {
    const a = this.byId.get(id);
    if (!a) return;
    a.rating += delta;
    a.ratedGames += 1;
    this.persist();
  }

  // A leaver penalty: rating drops without counting a rated game (a
  // walk-out must not speed a placement up).
  penalize(id: number, amount: number): void {
    const a = this.byId.get(id);
    if (!a) return;
    a.rating -= amount;
    this.persist();
  }

  // Points landed on this account's line of the ladder (ADR 0027). Memory
  // only, like a touch: they come a minion at a time and this file is
  // rewritten whole, so they reach disk on the flush that follows, or on
  // the next persist for any reason. Null for an id nobody holds.
  addPoints(id: number, delta: number): number | null {
    const a = this.byId.get(id);
    if (!a) return null;
    a.points = (a.points ?? 0) + delta;
    this.dirty = true;
    return a.points;
  }

  // A Respawn end's tally for this account's seat (ADR 0033): answers the
  // best held before it, and raises the best when the tally beats it.
  // Memory only, like addPoints; the flush writes it. Null for an id
  // nobody holds.
  raiseBest(id: number, tally: number): number | null {
    const a = this.byId.get(id);
    if (!a) return null;
    const before = wholeBest(a.royaleBest);
    const t = wholeBest(tally);
    if (t > before) {
      a.royaleBest = t;
      this.dirty = true;
    }
    return before;
  }

  // Writes what addPoints() and raiseBest() only moved in memory.
  byCurrentName(fold: string): Account | undefined {
    const id = this.nameOwner.get(fold);
    const account = id === undefined ? undefined : this.findById(id);
    return account?.fold === fold ? account : undefined;
  }

  contactsChanged(): void {
    this.dirty = true;
  }

  setProgress(id: number, progress: Progress): void {
    const player = this.findById(id);
    if (!player) return;
    player.progress = progress;
    this.dirty = true;
  }

  flush(): void {
    if (this.dirty) this.persist();
  }

  // The collection (CONTEXT.md), empty for an id nobody holds.
  collection(id: number): string[] {
    const a = this.byId.get(id);
    return a ? collectionOf(a) : [];
  }

  laurels(id: number): number {
    return this.byId.get(id)?.laurels ?? 0;
  }

  // One finished match, played by hand, landed for this account (ADR
  // 0018). Returns what it paid, which is what the client is told. An
  // unrated match pays the fixed part alone and leaves the day's bonus
  // standing for a real one.
  award(id: number, won: boolean, at: number, rated: boolean): number {
    const a = this.byId.get(id);
    if (!a) return 0;
    const day = dayIndex(at);
    const first = won && rated && a.lastWinDay !== day;
    const amount = matchLaurels(won, first, rated);
    a.laurels = (a.laurels ?? 0) + amount;
    if (first) a.lastWinDay = day;
    this.persist();
    return amount;
  }

  // What the crossing writes once per account: the laurels its recorded
  // matches would have earned. Absent laurels is what marks an account as
  // uncounted, so this is a no-op on one already carrying a balance and
  // can run on every boot.
  seedLaurels(id: number, laurels: number, lastWinDay: number | null): boolean {
    const a = this.byId.get(id);
    if (!a || a.laurels !== undefined) return false;
    a.laurels = laurels;
    if (lastWinDay !== null) a.lastWinDay = lastWinDay;
    this.persist();
    return true;
  }

  // Buying a champion into the collection. Every refusal names which of
  // the three it is, because a shop that just says no teaches nothing.
  recruit(id: number, championId: string): Result<number, RecruitError> {
    const a = this.byId.get(id);
    if (!a) return { ok: false, error: 'unknown_account' };
    const price = championPrice(championId);
    if (price === null) return { ok: false, error: 'not_for_sale' };
    if (collectionOf(a).includes(championId)) return { ok: false, error: 'already_owned' };
    const balance = a.laurels ?? 0;
    if (balance < price) return { ok: false, error: 'not_enough_laurels' };
    a.laurels = balance - price;
    a.recruited = [...(a.recruited ?? []), championId];
    this.persist();
    return { ok: true, value: a.laurels };
  }

  all(): Account[] {
    return [...this.byId.values()];
  }

  findById(id: number): Account | undefined {
    return this.byId.get(id);
  }

  // Whether a name is available to a would-be registrant, for the signup
  // form to answer before the password is typed.
  nameAvailable(name: string): boolean {
    return validateName(name) === null && this.nameFree(foldName(name));
  }

  get count(): number {
    return this.byId.size;
  }
}
