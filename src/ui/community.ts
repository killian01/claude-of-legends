import type { Place } from '../net/commons';
import {
  AVATARS,
  BANNERS,
  type Community,
  EVENT_BANNER,
  eventSetComplete,
  type Gathering,
  HONORS,
  type Note,
  type Person,
  type PlayerCard,
  REPORTS,
  type SocialAnswer,
  type SocialRequest,
} from '../net/social';
import { commonsPanel } from './commons_panel';
import {
  activityRow,
  duelPanel,
  eventClock,
  eventCollection,
  eventStatus,
  profileStats,
  time,
} from './community_highlights';
import { el } from './menu';
import { goalStep } from './royale_goal';
import { soloMeetupView } from './solo_meetup_view';
import './community.css';

type Tab = 'Players' | 'Clan' | 'Events';
interface Options {
  guest: boolean;
  join: (code: string) => void;
  play?: (mode: Gathering['mode'], solo?: true) => void;
  create?: () => void;
  // Where the Commons stands on the page (ui/commons_panel.ts), and what
  // opens a place from it.
  commons?: { host: HTMLElement; enter: (place: Place) => void };
  landed?: Promise<unknown>;
  match?: boolean;
  royale?: boolean;
  greet?: () => void;
  ended?: () => boolean;
}
function button(label: string, run: () => void, cls = '') {
  const b = el('button', cls, label);
  b.type = 'button';
  b.onclick = run;
  return b;
}
// Both Rush shortcuts open Solo even when the account last played in a crew.
export function playGathering(mode: Gathering['mode'], play: Options['play']): void {
  if (mode === 'respawn') play?.(mode, true);
  else play?.(mode);
}
export function gatheringCalendar(e: Gathering, now = Date.now()): string {
  const stamp = (n: number) =>
    new Date(n)
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d+Z/, 'Z');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Claude of Legends//Events//EN',
    'BEGIN:VEVENT',
    `UID:${e.at}@claudeoflegends.com`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(e.at)}`,
    `DTEND:${stamp(e.at + 3600000)}`,
    `SUMMARY:${e.title}`,
    ...(e.mode === 'respawn'
      ? [
          'DESCRIPTION:Choose Battle Royale and join Solo Respawn at the start.',
          '  Bots fill open spots. Ask another player to duel.',
        ]
      : []),
    'URL:https://claudeoflegends.com/',
    'BEGIN:VALARM',
    'TRIGGER:-PT10M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${e.title}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
function remind(e: Gathering) {
  const data = gatheringCalendar(e);
  const a = el('a', '');
  a.href = URL.createObjectURL(new Blob([data], { type: 'text/calendar' }));
  a.download = `${e.mode}.ics`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function playerLink(name: string, rank?: number, cls = '') {
  const b = button(
    name,
    () =>
      b.dispatchEvent(
        new CustomEvent('col:profile', { bubbles: true, detail: { name: b.textContent, rank } }),
      ),
    `${cls} community-link`,
  );
  return b;
}
export function mountCommunity(root: HTMLElement, opts: Options) {
  const host = el('div', `community${opts.match ? ' community-match' : ''}`);
  const launch = button('Social', () => open('Players'), 'co-launch');
  const bubble = button('', () => open('Players'), 'co-toast');
  const dock = el('dialog', 'co-dock');
  const head = el('header', 'co-head');
  const body = el('div', 'co-body');
  const status = el('div', 'co-status');
  status.setAttribute('role', 'status');
  const tabs = el('nav', 'co-tabs');
  const close = button('×', () => dock.close(), 'co-close');
  close.setAttribute('aria-label', 'Close social panel');
  head.append(el('strong', '', 'Social'), close);
  dock.append(head, tabs, body, status);
  host.append(launch, bubble, dock);
  root.append(host);
  let view: Community | undefined;
  let section: Tab = 'Players';
  let card: PlayerCard | undefined;
  let thread: Person | undefined;
  let disposed = false,
    busy = false,
    polling = false,
    version = 0,
    joined = false,
    autoJoin = false;
  let lastPoll = 0,
    wasEnded = false,
    toastTimer = 0;
  let lastGreeting = false;
  let previousNotice = '';
  const timers = new AbortController();
  const live = () => !!opts.match && !opts.ended?.();
  function toast(text: string) {
    bubble.onclick = () => open('Players');
    bubble.textContent = text;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      bubble.textContent = '';
    }, 7000);
  }
  function open(tab: Tab) {
    section = tab;
    body.scrollTop = 0;
    card = undefined;
    thread = undefined;
    status.textContent = '';
    if (!dock.open) dock.showModal();
    draw();
    void request({ action: 'list' });
  }
  function showRef(ref: string) {
    if (!dock.open) {
      section = 'Events';
      card = undefined;
      thread = undefined;
      dock.showModal();
      draw();
    }
    void request({ action: 'profile', ref });
  }
  function show(p: Person) {
    showRef(p.ref);
  }
  const commons = opts.commons
    ? commonsPanel(opts.commons.host, {
        show: showRef,
        events: () => open('Events'),
        enter: opts.commons.enter,
        duel: async (ref, name) => {
          autoJoin = true;
          await request({ action: 'challenge', ref });
          return view?.invites.some((i) => i.outgoing && i.person.ref === ref)
            ? `Asked ${name}. Your lobby opens when they accept.`
            : status.textContent || `${name} is not free any more.`;
        },
        block: async (ref, name) => {
          await request({ action: 'block', ref });
          return status.textContent || `${name} is blocked.`;
        },
      })
    : undefined;
  // The button floats over the page: where it would stand on the field, it
  // gives way.
  function giveWay() {
    if (!commons || disposed) return;
    const field = commons.form.getBoundingClientRect();
    const own = launch.getBoundingClientRect();
    host.classList.toggle(
      'co-aside',
      field.height > 0 &&
        field.bottom > own.top - 8 &&
        field.top < own.bottom + 8 &&
        field.right > own.left - 8,
    );
  }
  const meetup =
    opts.commons && opts.play
      ? soloMeetupView(remind, () => playGathering('respawn', opts.play))
      : undefined;

  function act(action: string, p: Person, value?: string) {
    void request({ action, ref: p.ref, value });
  }
  const action = (title: string, key: string, p: Person, cls = '', value?: string) =>
    button(title, () => act(key, p, value), cls);
  function confirmAction(label: string, key: string, p: Person) {
    return button(
      label,
      () => {
        if (window.confirm(`${label}?`)) act(key, p);
      },
      'co-danger',
    );
  }
  function row(p: Person, ...actions: HTMLElement[]) {
    const r = el('div', 'co-row');
    const info = button(p.name, () => show(p), 'co-player');
    if (p.online) info.append(el('small', 'co-green', p.online));
    if (p.link === 'blocked') info.disabled = true;
    r.append(info, ...actions);
    return r;
  }
  function title(text: string) {
    body.append(el('h3', '', text));
  }
  function line(text: string) {
    body.append(el('p', '', text));
  }
  function newForm(placeholder: string, submit: (v: string) => void, label: string, max = 16) {
    const box = el('form', 'co-form');
    const input = el('input', '');
    input.type = 'text';
    input.placeholder = placeholder;
    input.maxLength = max;
    input.autocomplete = 'off';
    input.required = true;
    input.setAttribute('aria-label', placeholder);
    const send = el('button', 'co-gold', label);
    send.type = 'submit';
    box.onsubmit = (e) => {
      e.preventDefault();
      if (input.value.trim()) submit(input.value.trim());
    };
    box.append(input, send);
    return box;
  }
  function challenge(p: Person) {
    return button(
      opts.match ? (opts.royale ? '5v5 duel' : 'Rematch') : 'Challenge',
      () => {
        autoJoin = true;
        act('challenge', p);
      },
      'co-gold',
    );
  }
  function players(v: Community) {
    for (const i of v.invites) {
      title(i.code ? 'Lobby ready' : i.outgoing ? 'Waiting for a reply' : '5v5 invitation');
      const buttons = [action(i.outgoing ? 'Cancel' : 'Decline', 'decline', i.person)];
      if (i.code) buttons.unshift(button('Join', () => join(i.code!, i.person), 'co-gold'));
      else if (!i.outgoing)
        buttons.unshift(
          button(
            'Accept',
            () => {
              autoJoin = true;
              act('rematch', i.person);
            },
            'co-gold',
          ),
        );
      body.append(row(i.person, ...buttons));
    }
    if (!opts.match && !v.invites.length) {
      if (v.available.length) {
        title('Ready for 5v5');
        for (const p of v.available) body.append(row(p, challenge(p)));
      }
      const ready = !!v.availableUntil;
      const toggle = button(
        ready ? `Available until ${time(v.availableUntil!)} · Hide` : 'Open to a 5v5 · 5 min',
        () => void request({ action: ready ? 'away' : 'available' }),
        'co-wide',
      );
      toggle.setAttribute('aria-pressed', String(ready));
      toggle.title = 'Let other players see your name and challenge you for five minutes';
      body.append(toggle);
    }
    const incoming = v.contacts.filter((p) => p.link === 'received');
    if (incoming.length) title('Friend requests');
    for (const p of incoming)
      body.append(row(p, action('Accept', 'accept', p, 'co-gold'), action('Decline', 'remove', p)));
    if (opts.match && v.together.length) {
      title(live() ? 'In this match' : 'Play together again');
      for (const p of v.together) {
        const given = v.sentHonors[p.ref];
        const actions: HTMLElement[] = [
          given ? el('span', 'co-green', `✓ ${given}`) : action('GG', 'honor', p, '', 'GG'),
        ];
        if (p.link === 'none') actions.push(action('+ Friend', 'request', p));
        if (!live() && !v.invites.length) actions.push(challenge(p));
        body.append(row(p, ...actions));
      }
    }
    body.append(
      row(
        v.me,
        ...(v.honors ? [el('span', 'co-score', `✦ ${v.honors}`)] : []),
        button('My profile', () => show(v.me)),
      ),
    );
    body.append(
      newForm('Player name', (name) => void request({ action: 'profile', name }), 'Find'),
    );
    const friends = v.contacts.filter((p) => p.link === 'friend');
    if (friends.length) title('Friends');
    for (const p of friends.sort((a, b) => Number(!!b.online) - Number(!!a.online))) {
      const actions = [button(p.unread ? `Chat · ${p.unread}` : 'Chat', () => act('notes', p))];
      if (!live() && p.invite) actions.push(button('Join', () => opts.join(p.invite!), 'co-gold'));
      else if (!live() && p.online && !v.invites.length) actions.push(challenge(p));
      body.append(row(p, ...actions));
    }
    if (opts.create)
      body.append(
        button(
          opts.guest ? 'Create a lobby & copy invite link' : 'Create a lobby & invite friends',
          opts.create,
          'co-wide',
        ),
      );
    if (v.rival) {
      title('Your rival');
      const rival = v.rival.person;
      body.append(
        duelPanel(
          v.rival,
          () => show(rival),
          !live() && !v.invites.length ? challenge(rival) : undefined,
        ),
      );
    }
    const recent = v.recent.filter(
      (p) => p.link === 'none' && (!opts.match || !v.together.some((other) => other.ref === p.ref)),
    );
    if (recent.length) title('Recently played');
    for (const p of recent)
      body.append(row(p, ...(p.link === 'none' ? [action('Add friend', 'request', p)] : [])));
    if (!v.recent.length && !friends.length && !opts.match)
      line('Play a match to meet your teammates and rivals here.');
    for (const p of v.contacts.filter((p) => p.link === 'sent' || p.link === 'blocked')) {
      body.append(
        row(
          p,
          p.link === 'sent'
            ? action('Cancel request', 'remove', p)
            : action('Unblock', 'unblock', p),
        ),
      );
    }
  }
  function clans(v: Community) {
    if (opts.guest) {
      title('Clans');
      line('Sign in to create or join a clan.');
      return;
    }
    if (!v.clan) {
      for (const i of v.invitations) {
        title(i.name);
        body.append(
          row(
            i.from,
            action('Join', 'joinClan', i.from, 'co-gold'),
            action('Decline', 'skipClan', i.from),
          ),
        );
      }
      title('Found a clan');
      line('Invite up to 29 friends. Your clan name appears on your profile.');
      body.append(
        newForm('Clan name', (value) => void request({ action: 'createClan', value }), 'Create'),
      );
      return;
    }
    title(v.clan.name);
    for (const p of v.clan.members) {
      const actions: HTMLElement[] = [];
      if (p.ref !== v.me.ref) {
        if (!live()) actions.push(challenge(p));
        if (v.clan.leader) actions.push(confirmAction('Remove', 'kick', p));
      }
      body.append(row(p, ...actions));
    }
    if (v.clan.leader) {
      const outside = v.contacts.filter(
        (p) => p.link === 'friend' && !v.clan?.members.some((m) => m.ref === p.ref),
      );
      if (outside.length) title('Invite friends');
      for (const p of outside) body.append(row(p, action('Invite', 'inviteClan', p)));
    }
    body.append(confirmAction(v.clan.leader ? 'Disband clan' : 'Leave clan', 'leaveClan', v.me));
  }
  function events(v: Community) {
    body.append(eventCollection(v));
    title('Daily events');
    line('Finish one public match in the hour to earn its badge.');
    for (const e of v.events) {
      if (Date.now() >= e.at + 3600000) continue;
      const active = Date.now() >= e.at;
      const event = el('div', 'co-event');
      event.dataset.mode = e.mode;
      const timing = el('div', 'co-event-time');
      const countdown = el('time', '', eventClock(e.at));
      countdown.dataset.at = String(e.at);
      timing.append(
        el('b', '', active ? `LIVE · ${time(e.at)} – ${time(e.at + 3600000)}` : eventStatus(e)),
        countdown,
      );
      event.classList.toggle('is-live', active);
      event.append(
        timing,
        el('strong', '', e.title),
        el('span', '', e.earned ? `✓ ${e.badge} earned` : `✦ ${e.badge}`),
      );
      const options = el('div', 'co-buttons');
      if (active && opts.play)
        options.append(
          button(
            'Play now',
            () => {
              if (Date.now() < e.at + 3600000) playGathering(e.mode, opts.play);
              else open('Events');
            },
            'co-gold',
          ),
        );
      else if (!active) options.append(button('Calendar', () => remind(e)));
      if (e.reminder !== undefined && !active)
        options.append(
          button(
            e.reminder ? 'Cancel Discord reminder' : 'Discord · 10 min before',
            () =>
              void request({
                action: e.reminder ? 'cancelReminder' : 'remind',
                value: String(e.at),
              }),
          ),
        );
      event.append(options);
      body.append(event);
    }
    if (v.feed.length) title('Recent activity');
    for (const r of v.feed) body.append(activityRow(r, showRef));
  }
  function profile(c: PlayerCard) {
    const p = c.player;
    const cover = el('div', 'co-cover');
    cover.dataset.banner = c.banner;
    cover.append(
      el('b', '', c.avatar),
      el('strong', '', p.name),
      el(
        'small',
        '',
        [
          c.clan,
          c.rank ? `#${c.rank}` : 'Unranked',
          `Level ${goalStep(c.points).level}`,
          `${c.points} pts`,
        ]
          .filter(Boolean)
          .join(' · '),
      ),
    );
    body.append(cover);
    const actions = el('div', 'co-actions');
    if (p.link === 'self') {
      const editor = el('details', 'co-editor');
      editor.append(el('summary', '', 'Edit profile'));
      const choices = el('div', 'co-actions');
      let avatar = c.avatar,
        banner = c.banner;
      for (const a of AVATARS)
        choices.append(
          button(a, () => {
            avatar = a;
            cover.querySelector('b')!.textContent = a;
          }),
        );
      for (const b of [...BANNERS, ...(eventSetComplete(c.badges) ? [EVENT_BANNER] : [])])
        choices.append(
          button(b, () => {
            banner = b;
            cover.dataset.banner = b;
          }),
        );
      choices.append(
        button('Save', () => void request({ action: 'style', value: avatar, banner }), 'co-gold'),
      );
      editor.append(choices);
      body.append(editor);
    }
    if (c.canRequest) actions.append(action('Add friend', 'request', p));
    if (p.link === 'friend') actions.append(button('Message', () => act('notes', p)));
    if (p.link === 'received') actions.append(action('Accept request', 'accept', p));
    if (p.link === 'sent') actions.append(action('Cancel request', 'remove', p));
    if (
      !live() &&
      (p.link === 'friend' || c.met || c.duel || view?.available.some((a) => a.ref === p.ref)) &&
      !view?.invites.length
    )
      actions.append(challenge(p));
    if (c.duel) {
      title('Head to head');
      body.append(duelPanel(c.duel));
    }
    body.append(actions);
    if (c.met && !c.honored) {
      title('Give an honor');
      const honors = el('div', 'co-actions');
      for (const h of HONORS) honors.append(action(h, 'honor', p, '', h));
      body.append(honors);
    } else if (c.honored) line(`Sent · ${c.honored}`);
    body.append(profileStats(c));
    if (p.link !== 'self') {
      const more = el('details', 'co-more');
      more.append(el('summary', '', 'Player options'));
      if (p.link === 'friend') more.append(confirmAction('Remove friend', 'remove', p));
      more.append(confirmAction('Block player', 'block', p), el('p', '', 'Report and block'));
      for (const reason of REPORTS)
        more.append(
          button(reason, () => {
            if (window.confirm(`Report for ${reason} and block?`)) act('report', p, reason);
          }),
        );
      body.append(more);
    }
  }
  function messages(p: Person, notes: Note[]) {
    if (!body.querySelector('.co-notes')) {
      title(p.name);
      const log = el('div', 'co-notes');
      log.setAttribute('role', 'log');
      body.append(
        log,
        newForm('Private message', (value) => act('message', p, value), 'Send', 200),
      );
      line('Messages are kept for 7 days.');
    }
    const log = body.querySelector<HTMLElement>('.co-notes')!;
    const bottom = log.scrollHeight - log.scrollTop - log.clientHeight < 30;
    log.replaceChildren();
    for (const n of notes) {
      const note = el('p', n.mine ? 'mine' : '', n.text);
      note.append(el('small', '', time(n.at)));
      log.append(note);
    }
    if (bottom) log.scrollTop = log.scrollHeight;
  }
  function draw() {
    const pos = body.scrollTop;
    body.replaceChildren();
    tabs.replaceChildren();
    if (card || thread) tabs.append(button(`‹ Back to ${section}`, () => open(section)));
    else
      for (const t of ['Players', 'Clan', 'Events'] as const) {
        const b = button(t, () => open(t));
        b.setAttribute('aria-pressed', String(section === t));
        tabs.append(b);
      }
    if (!view) {
      line('Connecting…');
      return;
    }
    if (card) profile(card);
    else if (!thread) {
      if (section === 'Players') players(view);
      if (section === 'Clan') clans(view);
      if (section === 'Events') events(view);
    }
    body.scrollTop = card || thread ? 0 : pos;
  }
  async function send(req: SocialRequest) {
    const res = await fetch('/api/community', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(req),
      signal: timers.signal,
    });
    const result = await res.json();
    if (!res.ok || !result.view) throw Error(result.error || 'Social unavailable.');
    return result as SocialAnswer;
  }
  async function join(code: string, p: Person) {
    if (joined || live()) return;
    joined = true;
    try {
      await send({ action: 'joined', ref: p.ref });
    } catch {
      joined = false;
      status.textContent = 'Invitation expired.';
      return;
    }
    if (!disposed) opts.join(code);
  }
  function update(v: Community) {
    const inv = v.invites[0];
    const total =
      v.contacts.reduce(
        (n, p) => n + (p.unread ?? 0) + Number(p.link === 'received') + Number(!!p.invite),
        0,
      ) +
      v.invitations.length +
      Number(!!inv && !inv.outgoing);
    if (
      opts.match &&
      live() &&
      v.together.length &&
      !previousNotice &&
      !bubble.textContent &&
      lastGreeting === false
    ) {
      lastGreeting = true;
      toast('👋 Say hello');
      bubble.onclick = () => {
        opts.greet?.();
        bubble.textContent = '';
      };
    }
    launch.textContent =
      (opts.match && v.together.length ? 'GG · Play again together' : 'Social') +
      (total ? ` · ${total}` : '');
    if (opts.match) launch.hidden = live() || (!v.together.length && !total);
    const notice = inv?.code
      ? 'Lobby ready'
      : inv && !inv.outgoing
        ? `${inv.person.name} challenges you`
        : total
          ? `Social · ${total} new`
          : !opts.match && v.available.length && !commons?.inSight()
            ? `${v.available[0]!.name} is ready for 5v5`
            : '';
    if (notice && notice !== previousNotice && !dock.open && !live()) toast(notice);
    previousNotice = notice;
    if (inv?.code && autoJoin) void join(inv.code, inv.person);
    if (!inv) autoJoin = false;
    commons?.update(v);
    meetup?.tick(v.events);
  }
  async function request(req: SocialRequest, background = false) {
    if (disposed || busy || (background && polling)) return;
    if (background) polling = true;
    else {
      busy = true;
      status.textContent = '';
    }
    const ticket = ++version;
    lastPoll = Date.now();
    try {
      const answer = await send(req);
      if (disposed || ticket !== version) return;
      const before = view;
      view = answer.view;
      if (before && before.honors < view.honors && !live() && !dock.open)
        toast('✦ You received an honor');
      update(view);
      if (!dock.open) return;
      if (answer.notes) {
        const p = view.contacts.find((person) => person.ref === req.ref);
        if (!p) return;
        if (!thread) {
          thread = p;
          card = undefined;
          draw();
        }
        messages(p, answer.notes);
        if (req.action === 'message') {
          const input = body.querySelector('input');
          if (input && input.value.trim() === req.value) {
            input.value = '';
            input.focus();
          }
        }
        return;
      }
      if (background) {
        if (
          !card &&
          !thread &&
          document.activeElement?.tagName !== 'INPUT' &&
          JSON.stringify(before) !== JSON.stringify(view)
        )
          draw();
        return;
      }
      card = req.action === 'honor' && !card ? undefined : answer.profile;
      thread = undefined;
      draw();
      const confirmation: Record<string, string> = {
        remind: 'One reminder scheduled.',
        cancelReminder: 'Reminder cancelled.',
        request: 'Request sent',
        challenge: 'Invitation sent',
        inviteClan: 'Clan invitation sent',
        honor: 'Honor sent',
        report: 'Report received. Player blocked.',
        style: 'Saved',
        block: 'Player blocked',
      };
      status.textContent = confirmation[req.action] ?? '';
    } catch (e) {
      if (disposed || ticket !== version) return;
      if (!background) {
        if (!view) body.replaceChildren();
        status.textContent = e instanceof Error ? e.message : 'Social unavailable.';
      }
      if (req.action === 'challenge' || req.action === 'rematch') autoJoin = false;
    } finally {
      if (background) polling = false;
      else busy = false;
    }
  }
  function onProfile(event: Event) {
    const detail = (event as CustomEvent<{ name: string; rank?: number }>).detail;
    section = 'Players';
    card = undefined;
    thread = undefined;
    if (!dock.open) dock.showModal();
    draw();
    void request({ action: 'profile', ...detail });
  }
  function pulse() {
    if (document.hidden || disposed) return;
    meetup?.tick();
    commons?.tick(dock.open);
    giveWay();
    if (dock.open && section === 'Events' && !card) {
      for (const clock of body.querySelectorAll<HTMLElement>('.co-event time')) {
        const at = Number(clock.dataset.at);
        const now = Date.now();
        if (
          now >= at + 3600000 ||
          now >= at !== clock.closest('.co-event')?.classList.contains('is-live')
        ) {
          // A slot starting doesn't change its payload for players without reminders.
          draw();
          lastPoll = 0;
          break;
        }
        clock.textContent = eventClock(at);
      }
    }
    const ended = !!opts.ended?.();
    if (ended !== wasEnded) {
      wasEnded = ended;
      if (ended) bubble.textContent = '';
      if (!ended && opts.match) launch.hidden = true;
      lastPoll = 0;
    }
    const delay =
      view?.invites.length || thread ? 2000 : ended || dock.open ? 4500 : live() ? 20000 : 15000;
    if (Date.now() - lastPoll >= delay)
      void request(thread ? { action: 'notes', ref: thread.ref } : { action: 'list' }, true);
  }
  dock.setAttribute('aria-label', 'Social');
  dock.onclose = () => {
    card = undefined;
    thread = undefined;
  };
  dock.onclick = (e) => {
    if (e.target === dock && e.clientX < dock.getBoundingClientRect().left) dock.close();
  };
  for (const type of [
    'pointerdown',
    'keydown',
    'keyup',
    'wheel',
    'touchstart',
    'mousedown',
    'click',
  ])
    host.addEventListener(type, (e) => e.stopPropagation());
  root.addEventListener('col:profile', onProfile);
  root.addEventListener('scroll', giveWay, { passive: true, signal: timers.signal });
  window.addEventListener('resize', giveWay, { signal: timers.signal });
  if (opts.match) launch.hidden = true;
  let timer = 0;
  void Promise.resolve(opts.landed).then(() => {
    if (disposed) return;
    pulse();
    timer = window.setInterval(pulse, 1000);
  });
  return {
    meetup: meetup?.root,
    open: () => open('Players'),
    active: () => dock.open,
    welcome: (name: string) => {
      if (!live() || dock.open) return;
      lastGreeting = true;
      toast(`👋 Say hello to ${name}`);
      bubble.onclick = () => {
        opts.greet?.();
        bubble.textContent = '';
      };
      lastPoll = 0;
    },
    stop() {
      disposed = true;
      timers.abort();
      commons?.stop();
      window.clearInterval(timer);
      window.clearTimeout(toastTimer);
      root.removeEventListener('col:profile', onProfile);
      dock.close();
      host.remove();
    },
  };
}
