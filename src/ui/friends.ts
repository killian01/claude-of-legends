import type { FriendAction, Friends } from '../net/friends';
import './friends.css';

function button(text: string, click: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.onclick = click;
  return b;
}

export function friendPanel(
  join?: (code: string) => void,
  create?: () => void,
  request: typeof fetch = fetch,
) {
  const panel = document.createElement('details');
  panel.className = 'friends';
  const heading = document.createElement('summary');
  const body = document.createElement('div');
  const form = document.createElement('form');
  const input = document.createElement('input');
  input.placeholder = 'Account name';
  input.setAttribute('aria-label', 'Account name');
  input.maxLength = 32;
  input.required = true;
  const add = button('Add friend', () => {});
  add.type = 'submit';
  form.append(input, add);
  const note = document.createElement('div');
  note.setAttribute('role', 'status');
  const list = document.createElement('div');
  const launch = create ? button('Create lobby', create) : null;
  if (launch) form.append(launch);
  body.append(form, note, list);
  panel.append(heading, body);
  const lobby = !join;
  let code = '';
  let serial = 0;
  let busy = false;
  async function update(action: FriendAction | 'list' = 'list', name = '') {
    if (busy) return;
    busy = action !== 'list';
    const seq = ++serial;
    try {
      const response = await request('/api/friends', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action,
          name,
          code: action === 'invite' ? code : undefined,
          active: !document.hidden,
        }),
      });
      if (!response.ok) throw new Error();
      const data: Friends = await response.json();
      if (seq !== serial) return;
      if (action !== 'list') {
        note.textContent =
          action === 'invite'
            ? 'Invitation sent · 2 min'
            : action === 'request'
              ? 'Request sent'
              : 'Updated';
        if (action === 'request') input.value = '';
      }
      draw(data);
    } catch {
      if (seq === serial)
        note.textContent =
          action === 'list'
            ? 'Friends unavailable.'
            : 'Could not complete the request. Check the name or try again later.';
    } finally {
      if (seq === serial) busy = false;
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    if (input.value.trim()) void update('request', input.value.trim());
  };
  function draw(data: Friends) {
    const { friends, incoming, outgoing, recent } = data;
    const pending = incoming.length + friends.filter((f) => f.invite).length;
    heading.textContent =
      (lobby ? 'Invite friends' : 'Friends') +
      (friends.some((f) => f.online) ? ` · ${friends.filter((f) => f.online).length} online` : '') +
      (pending ? ` · ${pending} new` : '');
    const active = document.activeElement;
    if (active && list.contains(active) && !busy) return;
    list.replaceChildren();
    function row(name: string, ...buttons: HTMLButtonElement[]) {
      const line = document.createElement('div');
      const text = document.createElement('span');
      text.textContent = name;
      line.append(text, ...buttons);
      list.append(line);
    }
    const act = (label: string, action: FriendAction, name: string) =>
      button(label, () => void update(action, name));
    for (const name of incoming)
      row(name, act('Accept', 'accept', name), act('Decline', 'remove', name));
    for (const f of friends)
      if (f.invite && join) {
        const invite = f.invite;
        row(
          `${f.name} · Lobby`,
          button('Join', () => join(invite)),
          act('Dismiss', 'dismiss', f.name),
        );
      }
    const board = [...friends, { name: data.name, points: data.points, online: true }].sort(
      (a, b) => b.points - a.points,
    );
    for (const [i, f] of board.entries()) {
      if (f.name === data.name && lobby) continue;
      const title = `#${i + 1}  ${f.name} · ${f.points} pts`;
      if (f.name === data.name) row(`${title} · You`);
      else if (lobby) row(f.name + (f.online ? ' · Online' : ''), act('Invite', 'invite', f.name));
      else
        row(
          title + (f.online ? ' · Online' : ''),
          button('Remove', () => {
            if (window.confirm(`Remove ${f.name} from friends?`)) void update('remove', f.name);
          }),
        );
    }
    for (const name of outgoing) row(`${name} · Pending`, act('Cancel', 'remove', name));
    if (recent.length) {
      const label = document.createElement('strong');
      label.textContent = 'Recently played';
      list.append(label);
      for (const name of recent) row(name, act('Add friend', 'request', name));
    }
  }
  heading.textContent = lobby ? 'Invite friends' : 'Friends';
  panel.ontoggle = () => {
    if (panel.open) void update();
  };
  if (!lobby) void update();
  const interval = window.setInterval(() => {
    if (!panel.isConnected) {
      window.clearInterval(interval);
      return;
    }
    if (!document.hidden && !panel.hidden) void update();
  }, 20000);
  return {
    panel,
    stop: () => window.clearInterval(interval),
    setLobby: (id: string, host: boolean) => {
      code = id;
      panel.hidden = !host;
    },
  };
}
