// A Thornfray's layer of the HUD (docs/design/thornfray.md, What the screen
// says): it reads the round off the mirror world once a tick, asks
// ui/fray_screen.ts what the screen says, and draws that and nothing else:
// the panel, the start's call, the one line, the fall, the result, the
// labels over the goals (ui/fray_marks.ts), the feed and the end screen. It
// takes the battle royale's layer's place (ui/hud.ts); a new round, or a
// rejoin, starts it over (setStart).

import { announceVoice } from '../game/announcer';
import type { PostMatchAction } from '../game/flow';
import { requestGameFullscreen } from '../game/fullscreen';
import { duckMusic, setHeartbeat, setMusicIntensity } from '../game/music';
import { playSfx } from '../game/sfx';
import type { FrayResult, FraySide, FrayStart } from '../net/fray_wire';
import { markedHunter } from '../net/hunter_side';
import type { SnapRoyale } from '../net/royale_wire';
import { type BoutLine, boutLineOf } from '../net/thornfray_client';
import { royaleProjector, sendRoyaleCue } from '../render/royale_cues';
import { boutKindOf } from '../sim/content/bouts';
import { FRAY_GAMES, type FrayGame, frayGameOf } from '../sim/content/bouts/games';
import type { IWorld } from '../world_api';
import { setPortrait } from './champion_art';
import { setClassName, setData, setHidden, setText } from './dom_write';
import { frayEnd } from './fray_end_view';
import { type FeedName, FrayFeed } from './fray_feed';
import { frayGoals } from './fray_goals';
import { FrayMarks } from './fray_marks';
import { lineIsHigh } from './fray_place';
import {
  type FrayMoment,
  type FrayScreen,
  frayNumbers,
  frayScreen,
  lineHeld,
  secondsLeft,
} from './fray_screen';
import { HuntCount } from './fray_tally';
import { downLine, FrayLines, FrayWatch } from './fray_told';
import type { EdgeRect } from './royale_edges';
import type { RoyaleKill } from './royale_hud';
import { heartbeat } from './royale_moments';
import { outsideLight } from './royale_text';
import type { SeatLine } from './seat_lines';
import './fray_hud.css';

export interface FrayHudHost {
  root: HTMLElement;
  world: IWorld;
  selfId: number;
  onExit: (action: PostMatchAction) => void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string) => {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
};

// The count that ends a game's round, as its kind declares it.
const scoreToOf = (game: FrayGame): number | null => boutKindOf(game.kind)?.scoreTo ?? null;

// A lead in Hold the Points, whose numbers climb every second.
const POINTS_LEAD = 10;

class Panel {
  readonly root = el('div', 'fray-panel');
  private readonly title = el('div', 'fray-title');
  private readonly left = el('div', 'fray-left');
  private readonly mine = el('div', 'fray-n mine');
  private readonly clock = el('div', 'fray-clock');
  private readonly theirs = el('div', 'fray-n theirs');
  private readonly mineBar = el('i', '');
  private readonly theirsBar = el('i', '');
  // The Hunt: the giant's health, in the two bars' place.
  private readonly boss = el('div', 'fray-boss');
  private readonly bossBar = el('i', '');
  private readonly bossName = el('b', '');
  private readonly you = el('b', '');
  private readonly goal = el('span', '');
  private readonly rival = el('b', '');

  constructor() {
    const score = el('div', 'fray-score');
    score.append(this.left, this.mine, this.clock, this.theirs);
    const bars = el('div', 'fray-bars');
    bars.append(this.mineBar, this.theirsBar);
    const foot = el('div', 'fray-foot');
    foot.append(this.you, this.goal, this.rival);
    this.boss.append(this.bossBar, this.bossName);
    this.root.append(this.title, score, bars, this.boss, foot);
    this.root.hidden = true;
  }

  draw(p: FrayScreen['panel']): void {
    setHidden(this.root, p === null);
    if (!p) return;
    const n = p.numbers;
    this.root.classList.toggle('hurry', p.hurry);
    this.root.classList.toggle('count', n === null);
    this.root.classList.toggle('quiet', p.quiet);
    this.root.classList.toggle('hunt', p.boss !== null);
    setHidden(this.boss, p.boss === null);
    if (p.boss) {
      setData(this.boss, 'tone', p.boss.tone);
      setText(this.bossName, p.boss.name ?? '');
    }
    setText(this.title, p.title);
    setText(this.clock, p.clock);
    setText(this.goal, p.goal);
    setHidden(this.left, p.left === null);
    setText(this.left, p.left ?? '');
    setHidden(this.mine, n === null);
    setHidden(this.theirs, n === null);
    setText(this.mine, n?.mine ?? '');
    setText(this.theirs, n?.theirs ?? '');
    setText(this.you, n?.you ?? '');
    setText(this.rival, n?.rival ?? '');
    for (const [bar, f] of [
      [this.mineBar, n?.mineShare],
      [this.theirsBar, n?.theirsShare],
      [this.bossBar, p.boss?.share],
    ] as const) {
      const value = (f ?? 0).toFixed(3);
      if (bar.style.getPropertyValue('--f') !== value) bar.style.setProperty('--f', value);
    }
  }
}

export class FrayHud {
  private readonly layer = el('div', 'fray-layer');
  private readonly panel = new Panel();
  private readonly call = el('div', 'fray-call');
  private readonly callTitle = el('h2', '');
  private readonly callLine = el('p', '');
  private readonly callCount = el('div', 'fray-count');
  private readonly callTable = el('ol', 'fray-standings');
  private tableOf: FrayStart | null = null;
  private readonly line = el('div', 'fray-line');
  private readonly lineText = el('b', '');
  private readonly lineSub = el('small', '');
  private lineHigh = false;
  private readonly burn = el('div', 'fray-burn');
  private readonly chase = el('div', 'fray-chase');
  private readonly shade = el('div', 'fray-shade');
  private readonly down = el('div', 'fray-down');
  // The eight's portraits, asked for as the round starts: one asked for at
  // the fall came in after the card, and left it blank.
  private readonly faces = new Map<string, HTMLImageElement>();
  private downFace: HTMLImageElement | null = null;
  private readonly downWho = el('small', '');
  private readonly downText = el('b', '');
  private readonly downLeave = el('button', '');
  private readonly over = el('div', 'fray-over');
  private readonly overText = el('b', '');
  private readonly overNote = el('small', '');
  private readonly feed = new FrayFeed();
  private readonly marks: FrayMarks;
  private endEl: HTMLElement | null = null;

  private start: FrayStart;
  private game: FrayGame;
  private scoreTo: number | null;
  private watch = new FrayWatch();
  private count = new HuntCount();
  private readonly lines = new FrayLines();
  private killer: { name: string; championId: string | null } | null = null;
  // The joining card still covers the match: its first picture is to come.
  private cover: Element | null;
  private seenAt = 0;
  // What was last heard, so a sound plays once as its moment comes.
  private heardCount = '';
  private heardCall = false;
  private heardOver = false;

  constructor(
    private readonly host: FrayHudHost,
    start: FrayStart,
  ) {
    this.start = start;
    this.game = frayGameOf(start.g) ?? FRAY_GAMES[0]!;
    this.scoreTo = scoreToOf(this.game);
    this.warmFaces();
    this.call.append(this.callTitle, this.callLine, this.callTable, this.callCount);
    this.down.append(this.downWho, this.downText, this.downLeave);
    this.downLeave.type = 'button';
    this.downLeave.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.downLeave.addEventListener('click', (e) => {
      e.stopPropagation();
      host.onExit('menu');
    });
    this.over.append(this.overText, this.overNote);
    this.line.append(this.lineText, this.lineSub);
    for (const e of [
      this.call,
      this.line,
      this.burn,
      this.chase,
      this.shade,
      this.down,
      this.over,
    ]) {
      e.hidden = true;
      e.setAttribute('role', 'status');
    }
    this.layer.append(
      this.burn,
      this.chase,
      this.shade,
      this.feed.el,
      this.panel.root,
      this.line,
      this.down,
      this.call,
      this.over,
    );
    host.root.appendChild(this.layer);
    this.marks = new FrayMarks(host.root, host.selfId);
    this.cover = document.querySelector('.tf-gather-over');
    this.seenAt = host.world.time;
  }

  // A picture was drawn: the labels go where it put their goals.
  drawn(): void {
    this.marks.place();
  }

  // The next round, or the same one again after a lost connection.
  setStart(start: FrayStart): void {
    this.start = start;
    this.game = frayGameOf(start.g) ?? this.game;
    this.scoreTo = scoreToOf(this.game);
    this.warmFaces();
    this.watch = new FrayWatch();
    this.lines.clear();
    this.killer = null;
    this.seenAt = this.host.world.time;
    this.heardCount = '';
    this.heardCall = this.heardOver = false;
  }

  private face(championId: string): HTMLImageElement {
    let img = this.faces.get(championId);
    if (!img) {
      img = el('img', '');
      img.alt = '';
      setPortrait(img, championId, 0xd65c5c);
      this.faces.set(championId, img);
    }
    return img;
  }

  private warmFaces(): void {
    for (const row of this.start.t) this.face(row[2]);
  }

  private state(): SnapRoyale | null {
    return this.host.world.royaleView?.() ?? null;
  }

  private sided(): boolean {
    return this.start.t.some((row) => row[4] !== null);
  }

  // The viewer's side: its unit's team, which The Hunt changes as it goes.
  side(): FraySide | null {
    if (!this.sided()) return null;
    const team = this.host.world.units.get(this.host.selfId)?.team;
    return team === 0 || team === 1 ? team : (this.start.t[this.start.s]?.[4] ?? null);
  }

  // Once per world tick.
  update(): void {
    const { world, selfId, root } = this.host;
    const r = this.state();
    setHidden(this.layer, r === null || this.endEl !== null);
    if (!r) return;
    const time = world.time;
    if (this.cover) {
      this.seenAt = time;
      if (!this.cover.isConnected) this.cover = null;
    }
    const own = world.units.get(selfId);
    const snap = boutLineOf(r);
    const side = this.side();
    const goals = frayGoals(this.start.g, snap, selfId, side, time);
    const playing = r.st === 'play' && !snap?.o;
    const giant = this.giant(goals);
    const chased = playing && !!own && !own.dead && snap?.chased === true;
    if (own && !own.dead) this.killer = null;
    if (playing) this.tell(r, snap, side, goals, chased);
    const base = {
      game: this.game,
      start: this.start,
      snap,
      goals,
      scoreTo: this.scoreTo,
      endsAt: r.end,
      time,
      stage: r.st,
      landsAt: r.de,
      alive: r.alive,
      side,
      seenAt: this.seenAt,
      dead: own?.dead === true,
      backAt: own?.respawnAt ?? 0,
      killer: this.killer,
      outside: !!own && !own.dead && playing && outsideLight(own.pos, r.dusk) === true,
      burning: playing && snap?.hunter?.weak === true && snap.hunter.seat === this.start.s,
      giant,
      chased,
      told: null,
    };
    const held = lineHeld(frayScreen(base));
    this.draw(frayScreen({ ...base, told: this.lines.at(time, held) }));
    root.classList.toggle('counting', r.st === 'drop');
    setMusicIntensity(r.st === 'drop' ? 1 : secondsLeft(base) <= 30 ? 3 : 2);
    setHeartbeat(!!own && playing && (chased || heartbeat(own.hp, own.maxHp, own.dead)));
  }

  // The Hunt's giant, whole while it is only named.
  private giant(goals: ReturnType<typeof frayGoals>): FrayMoment['giant'] {
    const g = goals.find((x) => x.kind === 'giant');
    if (!g || g.unitId === null) return null;
    const u = this.host.world.units.get(g.unitId);
    const share = u && g.coming === null && u.maxHp > 0 ? u.hp / u.maxHp : 1;
    return { unitId: g.unitId, name: this.nameOf(g.unitId), share: u?.dead ? 0 : share };
  }

  private tell(
    r: SnapRoyale,
    snap: BoutLine | null,
    side: FraySide | null,
    goals: ReturnType<typeof frayGoals>,
    chased: boolean,
  ): void {
    const { world, selfId } = this.host;
    const n = frayNumbers({ game: this.game, start: this.start, snap, side });
    const giant = goals.find((g) => g.kind === 'giant') ?? null;
    const unitId = giant?.unitId ?? null;
    const fresh = this.watch.step({
      time: world.time,
      left: secondsLeft({ endsAt: r.end, time: world.time }),
      own: n && this.takedownsCount() ? (snap?.cs[this.start.s] ?? 0) : null,
      mine: n?.mine ?? null,
      theirs: n?.theirs ?? null,
      rival: n?.rival ?? null,
      leadBy: this.start.g === 'points' ? POINTS_LEAD : 1,
      closing: r.dusk.p >= 1 && r.dusk.sh === 1,
      goals,
      hunter:
        unitId === null
          ? null
          : {
              unitId,
              name: this.nameOf(unitId),
              coming: giant?.coming !== null ? (snap?.hunter?.at ?? null) : null,
            },
      chased,
      selfId,
    });
    this.lines.say(fresh, world.time);
    const loud = [...fresh].sort((a, b) => b.rank - a.rank).find((l) => l.sfx !== null);
    if (loud?.sfx) playSfx(loud.sfx, loud.gain);
  }

  // Whether a takedown is a point of the viewer's own.
  private takedownsCount(): boolean {
    return this.game.rounds === 1 && this.start.g !== 'points';
  }

  private draw(s: FrayScreen): void {
    this.panel.draw(s.panel);
    this.marks.show(this.endEl ? [] : s.goals);
    setHidden(this.burn, !s.outside);
    setHidden(this.chase, !s.chased);
    // Out for the round, the champion's person watches the rest of it.
    setHidden(this.shade, s.down === null || s.down.place !== null);

    const c = s.call;
    setHidden(this.call, c === null);
    if (c) {
      const said = c.title !== null;
      this.call.classList.toggle('said', said);
      this.call.classList.toggle('tabled', c.table !== null);
      setText(this.callTitle, c.title ?? '');
      setText(this.callLine, c.line ?? '');
      setText(this.callCount, c.count ?? '');
      for (const e of [this.callTitle, this.callLine]) setHidden(e, !said);
      setHidden(this.callCount, c.count === null);
      setHidden(this.callTable, c.table === null);
      if (c.table && this.tableOf !== this.start) {
        this.tableOf = this.start;
        this.callTable.replaceChildren(
          ...c.table.map((row) => {
            const li = el('li', row.self ? 'self' : '');
            li.value = row.place;
            const [place, name, points] = [el('i', ''), el('b', ''), el('span', '')];
            place.textContent = String(row.place);
            name.textContent = row.name;
            points.textContent = String(row.points);
            li.append(place, name, points);
            return li;
          }),
        );
      }
      if (said && !this.heardCall) {
        this.heardCall = true;
        playSfx('gong', 0.7);
      }
    }

    setHidden(this.line, s.line === null);
    if (s.line) {
      const { text, sub, tone, big, about } = s.line;
      if (this.lineText.textContent !== text) {
        this.lineHigh = false;
        // The pop plays again for each new line.
        this.line.className = '';
        this.lineText.textContent = text;
        void this.line.offsetWidth;
      }
      setText(this.lineSub, sub ?? '');
      setHidden(this.lineSub, sub === null);
      const cls = `fray-line pop ${tone}${big ? ' big' : ''}`;
      if (about !== null) {
        setClassName(this.line, this.lineHigh ? `${cls} high` : cls);
        this.lineHigh = this.clearOf(about);
      }
      setClassName(this.line, this.lineHigh ? `${cls} high` : cls);
    }
    const count = c?.count ?? (s.line && /^\d$/.test(s.line.text) ? s.line.text : '');
    if (count !== this.heardCount) {
      this.heardCount = count;
      if (count !== '' && Number(count) <= 5) playSfx('tick', 0.8);
    }

    setHidden(this.down, s.down === null);
    if (s.down) {
      const { who, championId, text, place, leave } = s.down;
      const face = championId === null ? null : this.face(championId);
      if (face !== this.downFace) {
        this.downFace?.remove();
        if (face) this.down.prepend(face);
        this.downFace = face;
      }
      setHidden(this.downWho, who === null && place === null);
      setText(this.downWho, who ?? '');
      setText(this.downText, place ? `${text} · ${place}` : text);
      setHidden(this.downLeave, leave === null);
      setText(this.downLeave, leave ?? '');
    }

    setHidden(this.over, s.over === null);
    if (s.over) {
      setClassName(this.over, `fray-over ${s.over.tone}`);
      setText(this.overText, s.over.text);
      setText(this.overNote, s.over.note ?? '');
      setHidden(this.overNote, s.over.note === null);
      if (!this.heardOver) {
        this.heardOver = true;
        const won = s.over.tone === 'mine';
        duckMusic(2600);
        // A round of several is no victory yet: the end screen says it.
        if (this.start.n > 1) playSfx(won ? 'objective_won' : 'gong');
        else this.sayEnd(won);
      }
    }
  }

  private sayEnd(won: boolean): void {
    playSfx(won ? 'victory' : 'defeat');
    announceVoice(won ? 'victory' : 'defeat', true);
  }

  // Where the line stands: not over the champion it names, as the last
  // picture showed it.
  private clearOf(unitId: number): boolean {
    const eye = royaleProjector();
    const head = eye?.unit?.(unitId, true);
    const feet = eye?.unit?.(unitId, false);
    if (!eye || !head || !feet || head.behind || feet.behind) return this.lineHigh;
    const k = Number(this.host.root.style.zoom) || 1;
    const box = (high: boolean): EdgeRect => {
      this.line.classList.toggle('high', high);
      const { offsetTop: top, offsetWidth: w, offsetHeight: h } = this.line;
      const mid = eye.view().width / 2;
      return {
        left: mid - (w * k) / 2,
        right: mid + (w * k) / 2,
        top: top * k,
        bottom: (top + h) * k,
      };
    };
    const half = Math.max(36, 0.35 * (feet.y - head.y));
    const body = {
      left: feet.x - half,
      right: feet.x + half,
      top: head.y - 40,
      bottom: feet.y + 12,
    };
    return lineIsHigh(this.lineHigh, box(false), box(true), body);
  }

  private nameOf(unitId: number): string {
    const row = this.start.t.find((t) => t[0] === unitId);
    return row?.[1] ?? this.host.world.seat?.(unitId)?.name ?? 'A rival';
  }

  private feedName(unitId: number, name: string | undefined): FeedName {
    const { world, selfId } = this.host;
    if (unitId === selfId) return { text: 'You', tone: 'mine' };
    const text = name ?? this.nameOf(unitId);
    const side = this.side();
    if (side === null) return { text, tone: '' };
    const team =
      world.units.get(unitId)?.team ?? this.start.t.find((t) => t[0] === unitId)?.[4] ?? null;
    return { text, tone: team === side ? 'mine' : 'theirs' };
  }

  // A death of the snapshot: its line of the feed, and for the viewer's own
  // who did it. Whether it was a champion's.
  kill(k: RoyaleKill): boolean {
    const { world, selfId } = this.host;
    const seat = (id: number) => this.start.t.find((t) => t[0] === id);
    if (k.n === undefined && !seat(k.unitId)) return false;
    const burned = k.killerId === 0 || k.killerId === k.unitId;
    this.count.fell(k.unitId, k.killerId);
    this.feed.fall(
      burned ? null : this.feedName(k.killerId, k.kn),
      this.feedName(k.unitId, k.n),
      k.killerId === selfId || k.unitId === selfId,
    );
    if (k.unitId === selfId) {
      const championId = world.units.get(k.killerId)?.championId ?? seat(k.killerId)?.[2] ?? null;
      this.killer = burned ? null : { name: k.kn ?? this.nameOf(k.killerId), championId };
    } else if (k.killerId === selfId) {
      sendRoyaleCue({ kind: 'takedown', heal: 0 });
      // Where a takedown is no point, the line says what it did.
      if (!this.takedownsCount()) {
        this.lines.say([downLine(k.n ?? this.nameOf(k.unitId))], world.time);
      }
    }
    return true;
  }

  // Every world tick, once its deaths are in.
  ticked(): void {
    const tf = this.state()?.tf;
    const mark = this.start.g === 'hunt' ? markedHunter(tf) : null;
    this.count.hunts(mark?.hunting ? mark.unitId : null);
  }

  seatLine(line: SeatLine): void {
    this.feed.seat(line);
  }

  resultShown(): boolean {
    return this.endEl !== null;
  }

  showResult(result: FrayResult): void {
    if (this.start.n > 1 && !this.endEl) this.sayEnd(result.won);
    this.endEl?.remove();
    const units = this.start.t.map((row) => row[0]);
    const takedowns = [...result.table].sort((a, b) => a[0] - b[0]).map((row) => row[6]);
    const page = {
      skinOf: (seat: number) => this.host.world.units.get(units[seat] ?? -1)?.skin ?? 0,
      tally: result.g === 'hunt' ? this.count.result(units, takedowns) : null,
    };
    this.endEl = frayEnd(result, page, (action) => {
      if (action !== 'menu') requestGameFullscreen();
      this.host.onExit(action);
    });
    this.host.root.appendChild(this.endEl);
    this.host.root.classList.add('overlay-open');
    this.layer.hidden = true;
    this.marks.show([]);
    setHeartbeat(false);
  }

  dispose(): void {
    this.marks.dispose();
    this.layer.remove();
    this.endEl?.remove();
    this.host.root.classList.remove('counting');
    setHeartbeat(false);
    setMusicIntensity(1);
  }
}
