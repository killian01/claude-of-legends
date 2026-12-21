import { afterEach, describe, expect, it, vi } from 'vitest';
import { fillWithBots } from '../server/bot_fill';
import { Match, type MatchPick } from '../server/match';
import { starOrchard } from '../server/star_orchard';
import { playSfx } from '../src/game/sfx';
import { ClientWorld } from '../src/net/client_world';
import { NEW_BOT_PLAYBOOK } from '../src/sim/content/playbooks/new_bot';
import { renderScoreboardTeam } from '../src/ui/scoreboard_table';
import { TeamScore } from '../src/ui/team_score';

vi.mock('../src/game/sfx', () => ({ playSfx: vi.fn() }));

const pick: MatchPick = {
  clientId: 1,
  name: 'Wanderer 1234',
  team: 0,
  championId: 'sylra',
  sigils: ['riftstep', 'mend'],
};
class Label {
  textContent = '';
  className = '';
  style: { color?: string } = {};
  active = false;
  title = '';
  setAttribute() {}
  append() {}
  appendChild() {}
  prepend() {}
  classList = {
    add() {},
    remove() {},
    toggle: (cls: string, value: boolean) => {
      if (cls === 'joined') this.active = value;
    },
  };
}

function mount(match: Match, id: number, watching = false) {
  const seat = match.players.get(id)!;
  const nodes: Label[] = [];
  vi.stubGlobal('document', {
    createTextNode: () => new Label(),
    createElement: () => {
      const el = new Label();
      nodes.push(el);
      return el;
    },
  });
  const hud = new TeamScore([], seat.team, watching ? undefined : seat.unitId);
  const world = new ClientWorld(() => undefined, starOrchard().map);
  const el = nodes.find((n) => n.className === 'hud-teamscore-people')!;
  function paint(time: number, covered = false, legacy = false) {
    const msg = match.buildScore();
    if (msg.t !== 'score') throw new Error('Expected score');
    if (legacy) for (const row of msg.rows) delete row.h;
    world.applyServer(JSON.parse(JSON.stringify(msg)));
    hud.update(world.scoreboard(), time, covered);
    return el.textContent;
  }
  const marked = () => {
    nodes.length = 0;
    for (const team of [0, 1])
      renderScoreboardTeam(document.createElement('div'), world.scoreboard(), team, seat.unitId);
    return nodes.filter((n) => n.className === 'hud-human').length;
  };
  const colors = nodes.filter((n) => n.className === 'hud-teamscore-n').map((n) => n.style.color);
  return { paint, el, marked, colors };
}

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('5v5 score and live arrivals', () => {
  it('updates both screens at 0-0, including guests with identical names', () => {
    const match = new Match(3, fillWithBots([pick]));
    const a = mount(match, 1);
    expect(a.paint(0)).toBe('');
    expect(match.takeBotSeat(2, pick.name)?.team).toBe(1);
    const b = mount(match, 2);
    expect(a.colors).toEqual(['#9dbcf5', '#f5a3a3']);
    expect(b.colors).toEqual(['#f5a3a3', '#9dbcf5']);
    expect(a.paint(15)).toBe('Human rival joined!');
    expect(b.paint(15)).toBe('1 human rival here');
    expect(a.el.active).toBe(true);
    expect(playSfx).toHaveBeenCalledTimes(2);
    expect(a.paint(21)).toMatch(/^1 human rival · .+/);
    expect(b.paint(21)).toBe('1 human rival · Sylra');
    expect(a.el.active).toBe(false);
    expect(match.takeBotSeat(3, 'House Fenn')?.team).toBe(0);
    expect(a.paint(22)).toBe('Human ally joined!');
    expect(a.paint(30)).toBe('Humans · 1 ally / 1 rival');
    expect(b.paint(30)).toBe('2 human rivals here');
    const lost = match.handleDisconnect(2)!;
    expect(a.paint(31)).toMatch(/^1 human ally · .+/);
    match.restorePlayer(4, lost);
    expect(a.paint(32)).toBe('Human rival joined!');
    expect(playSfx).toHaveBeenCalledTimes(2);
    match.handleDisconnect(3);
    match.handleDisconnect(4);
    expect(a.paint(33)).toBe('');
    expect(a.el.active).toBe(false);
  });

  it('marks only the other hands in the scoreboard and removes the tag on takeover', () => {
    const match = new Match(3, fillWithBots([pick]));
    const a = mount(match, 1);
    a.paint(0);
    expect(a.marked()).toBe(0);
    match.takeBotSeat(2, pick.name);
    match.takeBotSeat(3, 'House Fenn');
    a.paint(4);
    expect(a.marked()).toBe(2);
    match.handleDisconnect(3);
    a.paint(8);
    expect(a.marked()).toBe(1);
    a.paint(9, false, true);
    expect(a.marked()).toBe(0);
  });

  it('waits behind the shop and suppresses a peer who already left', () => {
    const match = new Match(3, fillWithBots([pick]));
    const a = mount(match, 1);
    a.paint(0);
    match.takeBotSeat(2, 'Visitor');
    expect(a.paint(1, true)).toBe('');
    const gone = match.handleDisconnect(2)!;
    expect(a.paint(3)).toBe('');
    expect(playSfx).not.toHaveBeenCalled();
    match.restorePlayer(3, gone);
    expect(a.paint(4, true)).toBe('');
    expect(a.paint(20)).toBe('Human rival joined!');
    expect(playSfx).toHaveBeenCalledExactlyOnceWith('chime', 0.85, { pitch: 0.8 });
  });

  it('keeps coaches, house bots, pool bots and old score packets out of the count', () => {
    const coach = { ...pick, clientId: 2, team: 1, playbook: NEW_BOT_PLAYBOOK };
    const pool = { ...coach, clientId: 3, ownerId: 3 };
    const match = new Match(3, fillWithBots([pick, coach, pool]));
    const a = mount(match, 1);
    expect(a.paint(12)).toBe('');
    match.takeBotSeat(4, 'Guest');
    expect(a.paint(13, false, true)).toBe('');
    expect(mount(match, 1, true).paint(13)).toBe('');
    expect(playSfx).not.toHaveBeenCalled();
  });
});
