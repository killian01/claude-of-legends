// Dev-only sample, served by the same components as the signed-in home.
// All actions stay in this document, even if a real account is signed in.
import type { Friends } from '../net/friends';
import { missionsAt } from '../net/missions';
import { seasonAt } from '../net/season';
import { friendPanel } from '../ui/friends';
import { el } from '../ui/menu';
import { drawProgress } from '../ui/progress_panel';
import { seasonPanel } from '../ui/season';
import './progress_demo.css';

export function progressDemo(container: HTMLElement) {
  const now = Date.now();
  const data: Friends = {
    name: 'Ashgrove',
    points: 1250,
    friends: [
      { name: 'Halden', points: 1530, online: true, invite: 'DEMO' },
      { name: 'Wren', points: 810, online: false },
    ],
    incoming: ['Kestrel'],
    outgoing: [],
    recent: ['Morrow'],
  };
  const top = [
    { name: 'Kestrel', wins: 9, games: 14, rank: 1 },
    { name: 'Halden', wins: 6, games: 12, rank: 2 },
    { name: data.name, wins: 2, games: 5, rank: 3 },
  ];
  const sample: typeof fetch = async (url, options) => {
    if (url === '/api/season') return Response.json({ ...seasonAt(now), top, mine: top[2] });
    if (url === '/api/progress/frame') return Response.json({});
    if (url !== '/api/friends') throw Error('Preview only');
    const { action, name } = JSON.parse(String(options?.body));
    if (action === 'request' && name && !data.outgoing.includes(name)) {
      data.recent = data.recent.filter((n) => n !== name);
      data.outgoing.push(name);
    }
    if (action === 'accept' || action === 'remove') {
      data.incoming = data.incoming.filter((n) => n !== name);
      data.outgoing = data.outgoing.filter((n) => n !== name);
      data.friends = data.friends.filter((f) => f.name !== name);
      if (action === 'accept') data.friends.push({ name, points: 920, online: true });
    }
    if (action === 'dismiss') for (const f of data.friends) if (f.name === name) delete f.invite;
    return Response.json(data);
  };
  const main = el('main', 'pg progress-demo');
  const wrap = el('div', 'demo-wrap');
  const header = el('header', '');
  const account = el('div', '');
  account.append(el('small', '', 'Démo · Données fictives'), el('h1', '', data.name));
  const links = el('nav', '');
  for (const [text, href] of [
    ['Accueil', '/?landing-preview'],
    ['Fin de partie', '/?royale-ui-demo=recap'],
  ] as const) {
    const a = el('a', '', text);
    a.href = href;
    links.append(a);
  }
  header.append(account, links);
  const quests = el('details', 'quest-panel');
  drawProgress(
    quests,
    {
      missions: {
        ...missionsAt(undefined, now),
        games: 2,
        takedowns: 8,
        wins: 1,
        stars: 14,
        weekStars: 4,
        frames: ['bronze', 'tide'],
        equipped: 'tide',
      },
      champions: {
        ashvyn: { games: 5, wins: 3, best: { classic: 22 } },
        korrath: { games: 13, wins: 7, best: { classic: 16 } },
        dain: { games: 3, wins: 2, best: { respawn: 7 } },
      },
    },
    now,
    sample,
  );
  const grid = el('div', 'demo-pair');
  const room = el('div', 'demo-room');
  const exit = el('button', '', 'Retour aux amis');
  const notice = el('strong', '');
  const invite = friendPanel(undefined, undefined, sample);
  invite.setLobby('DEMO', true);
  room.append(notice, invite.panel, exit);
  room.hidden = true;
  const enter = (host: boolean) => {
    room.hidden = false;
    friends.panel.hidden = true;
    notice.textContent = host ? 'Salon créé · Démo' : 'Salon de Halden · Démo';
    invite.panel.hidden = !host;
    invite.panel.open = host;
  };
  const friends = friendPanel(
    () => enter(false),
    () => enter(true),
    sample,
  );
  exit.onclick = () => {
    room.hidden = true;
    friends.panel.hidden = false;
  };
  const season = seasonPanel(sample);
  quests.open = true;
  grid.append(friends.panel, room, season);
  wrap.append(header, quests, grid);
  main.append(wrap);
  container.replaceChildren(main);
}
