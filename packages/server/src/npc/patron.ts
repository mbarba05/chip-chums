/**
 * One NPC casino patron.
 *
 * A patron is a client without a socket: it receives the same filtered
 * messages a player would (through Transport.deliver) and acts by sending
 * ordinary client messages through GameServer.receive(), so it is held to
 * exactly the same rules as everyone else: movement speed checks, seating
 * distance, table rules, even rate limits.
 */
import {
  CASINO_BACK,
  DRINKS,
  ROOF_LEVEL,
  SEAT_REACH,
  WALK_SPEED,
  isWalkable,
  levelOf,
  stairsAt,
  type LoungeSeat,
  type WatchSpot,
  stepMovement,
  type ClientMessage,
  type ServerMessage,
  type TableLayout,
  type TableView,
  WHEEL_SPIN_MS,
} from '@chip-chums/shared';
import type { Lobby } from '../lobby';
import type { Session } from '../session';
import {
  CHAT_LINES,
  NPC_CASH,
  NPC_DRINK_LIMIT,
  NPC_DRINKS,
  NPC_MAX_DRINKS,
  newRoute,
  nextWaypoint,
  npcMayTakeSeat,
  pickActivity,
  seatApproach,
  type Route,
} from './activities';
import {
  blackjackBet,
  blackjackDecision,
  pokerDecision,
  rouletteBets,
  slotsBet,
  crapsBets,
  type Random,
} from './strategy';
import { CRAPS_TIMING } from '../tables/crapsTable';

export const NPC_TIMING = {
  /** NPCs think for 1–3 s before acting, like a person would, and never run down a turn timer. */
  minThinkMs: 1000,
  maxThinkMs: 3000,
  /** How long they idle between walks. */
  minIdleMs: 2000,
  maxIdleMs: 7000,
  /** Gap between slot spins. */
  minSpinGapMs: 2500,
  maxSpinGapMs: 5000,
};

/** NPCs stroll a bit slower than players walk. */
export const NPC_WALK_SPEED = WALK_SPEED * 0.6;
/** Room patrons leave each other (m, middle to middle) when picking somewhere to stand. */
export const ELBOW_ROOM = 1.3;
/** Closer than this to someone, a patron walking by steers round them. */
const STEER_ROOM = 1.7;
/** Closer than this, two standing about shuffle apart. */
const TOO_CLOSE = 1;
/** Chips an NPC is topped back up to when it runs low (its own supply, separate from players). */
export const NPC_BANKROLL = 2000;

/** Where a walk is headed, and what to do on arrival. */
type Goal =
  | { type: 'table'; tableId: string }
  | { type: 'seat'; seat: LoungeSeat }
  | { type: 'watch'; spot: WatchSpot }
  | { type: 'mingle'; friend: Session }
  | { type: 'wander' };

type State =
  | { kind: 'idle'; until: number }
  | {
      kind: 'walking';
      /** Where the walk ends, and on which floor (the stairs come first if it's another). */
      x: number;
      z: number;
      level: number;
      goal: Goal;
      stuckSince: number | null;
      /** Since when someone's been standing where it's going (see walk). */
      crowdedSince: number | null;
      /** Where it was a moment ago, to notice it's getting nowhere, and until when it squeezes past people. */
      mark: { x: number; z: number; at: number } | null;
      squeezeUntil: number;
      /** The path being walked, planned on the first step. */
      route: Route;
    }
  | { kind: 'seated'; tableId: string; roundsLeft: number; leaveAt: number }
  /** On a bar stool (drinking) or a couch (watching TV). */
  | { kind: 'lounging'; seat: LoungeSeat; until: number; drinksLeft: number; nextAt: number }
  /** Standing around: watching a TV, or chatting with another patron. */
  | { kind: 'hanging'; until: number; nextAt: number; friend: Session | null };

/** Shared by a lobby's patrons: who else is around, and spots someone is already walking to. */
export interface Crowd {
  patrons: Patron[];
  claims: Set<string>;
  /** Tables where a player nudged a patron off a seat: kept free for them (table id → until). */
  held?: Map<string, number>;
}

/** Something the patron has decided to do once its "thinking" pause ends. */
type Plan = { at: number };

/** What a patron says when a player nudges them off a seat. */
export const NUDGE_LINES = [
  'Fine, fine…',
  'Oh! All yours.',
  'Okay, okay, I’m going!',
  'Hmph. Fine.',
  'Sure thing, pal.',
];

export interface PatronHost {
  /** Send a client message through the server's normal validation path. */
  receive(session: Session, message: ClientMessage): void;
  now(): number;
}

/** What a patron says, getting up after being slapped. */
const SLAPPED_LINES = [
  'Ow! What was that for?!',
  'Hey!! Rude!',
  'I felt that in my whiskers.',
  'Okay... ow.',
  'You’ll pay for that! (Not really.)',
  'Did anyone get the number of that paw?',
];

export class Patron {
  state: State;
  private plan: Plan | null = null;
  private readonly views = new Map<string, TableView>();
  private nextSpinAt = 0;
  private lastRoundKey = '';
  private seq = 0;
  private lastStep = 0;
  /** Which side it's going round each person nearby: no changing its mind halfway. */
  private readonly passing = new Map<string, 1 | -1>();
  /** Slapped flat (see slap.ts): lying there, then up and off somewhere new. */
  private knocked = false;
  /** A seat or spot this patron is walking to (so two don't pick the same one). */
  private claim: string | null = null;

  constructor(
    readonly session: Session,
    private readonly lobby: Lobby,
    private readonly host: PatronHost,
    private readonly random: Random,
    private readonly crowd: Crowd = { patrons: [], claims: new Set() },
  ) {
    this.state = { kind: 'idle', until: host.now() + this.between(500, 2000) };
    this.lastStep = host.now();
  }

  /** Errors the server sent back, kept for debugging and tests. */
  readonly errors: Array<{ code: string; message: string }> = [];

  /** Messages the server sends this patron. */
  deliver(message: ServerMessage): void {
    if (message.type === 'tableState') this.views.set(message.tableId, message);
    else if (message.type === 'error') {
      this.errors.push({ code: message.code, message: message.message });
      if (this.errors.length > 20) this.errors.shift();
    }
  }

  get seatedAt(): string | null {
    return this.session.tableId;
  }

  /** Stand up now (e.g. to free a seat for a real player). */
  standUp(): void {
    if (!this.session.tableId) return;
    this.send({ type: 'stand' });
    this.idle();
  }

  /** A player asked for this seat: grumble, get up and wander off somewhere else. */
  makeWay(): void {
    if (!this.session.tableId) return;
    this.send({ type: 'chat', text: NUDGE_LINES[Math.floor(this.random() * NUDGE_LINES.length)]! });
    this.send({ type: 'stand' });
    this.idle();
    this.decideWhereToGo();
  }

  tick(now: number): void {
    const dt = Math.min(0.25, (now - this.lastStep) / 1000);
    this.lastStep = now;
    if (now < this.session.knockedUntil) {
      if (!this.knocked) {
        this.knocked = true;
        this.idle();
      }
      return;
    }
    if (this.knocked) {
      // Back on its feet: grumble, dust off, and carry on from where it landed.
      this.knocked = false;
      this.send({
        type: 'chat',
        text: SLAPPED_LINES[Math.floor(this.random() * SLAPPED_LINES.length)]!,
      });
    }
    const s = this.state;
    if (s.kind === 'seated') {
      // The server may have stood us up (or never seated us).
      if (this.session.tableId !== s.tableId) return this.idle();
      return this.play(s, now);
    }
    if (s.kind === 'idle') {
      if (now >= s.until) this.decideWhereToGo();
      else this.shuffle(dt);
      return;
    }
    if (s.kind === 'lounging') return this.lounge(s, now);
    if (s.kind === 'hanging') {
      this.shuffle(dt);
      return this.hang(s, now);
    }
    this.walk(s, now, dt);
  }

  /**
   * Start out already busy, as if it had been here a while: pick something to
   * do and be there already (seated at a table, on a couch, watching TV...)
   * instead of walking in. Used when a lobby opens up.
   */
  settle(): void {
    this.decideWhereToGo();
    const s = this.state;
    if (s.kind !== 'walking') return;
    const { session } = this;
    session.x = s.x;
    session.z = s.z;
    session.level = s.level;
    this.arrive(s.goal, this.host.now());
    // Wanderers: stand around a little before strolling on.
    if (this.state.kind === 'idle') this.state.until = this.host.now() + this.between(0, 6000);
  }

  /** Free any spot this patron claimed (it's leaving, or changed its mind). */
  releaseClaim(): void {
    if (this.claim) this.crowd.claims.delete(this.claim);
    this.claim = null;
  }

  /** Standing still, not busy: a patron others can walk over and chat with. */
  get approachable(): boolean {
    const k = this.state.kind;
    return (k === 'idle' || k === 'hanging') && !this.session.tableId && !this.session.perchId;
  }

  // ------------------------------------------------------------ moving around

  private decideWhereToGo(): void {
    if (this.session.chips < 200) this.session.chips = NPC_BANKROLL;
    switch (pickActivity(this.random)) {
      case 'table': {
        const table = this.pickTable();
        const spot = table && this.approachPoint(table);
        if (table && spot)
          return this.walkTo(spot, { type: 'table', tableId: table.id }, levelOf(table));
        break;
      }
      case 'bar':
        if (this.goSit('stool')) return;
        break;
      case 'couch':
        if (this.goSit('couch')) return;
        break;
      case 'watch': {
        const free = this.lobby.layout.watchSpots.filter((w) => !this.crowd.claims.has(spotKey(w)));
        const spot = free[Math.floor(this.random() * free.length)];
        if (spot) {
          this.claimSpot(spotKey(spot));
          return this.walkTo(spot, { type: 'watch', spot }, levelOf(spot));
        }
        break;
      }
      case 'mingle': {
        const friends = this.crowd.patrons.filter(
          (p) => p !== this && p.approachable && p.session.lobbyId === this.lobby.id,
        );
        const friend = friends[Math.floor(this.random() * friends.length)]?.session;
        const spot = friend && this.besideOf(friend);
        if (friend && spot) return this.walkTo(spot, { type: 'mingle', friend }, friend.level);
        break;
      }
      case 'wander':
        break;
    }
    // Wander to a random open spot, on any floor.
    const { bounds, floors } = this.lobby.layout;
    const level = floors.length ? floors[Math.floor(this.random() * floors.length)]!.level : 0;
    for (let i = 0; i < 40; i++) {
      const x = bounds.minX + this.random() * (bounds.maxX - bounds.minX);
      const z = bounds.minZ + this.random() * (bounds.maxZ - bounds.minZ);
      if (
        isWalkable(this.lobby.layout, x, z, level) &&
        !this.byStairs(x, z) &&
        this.roomAt(x, z, level)
      )
        return this.walkTo({ x, z }, { type: 'wander' }, level);
    }
    this.idle();
  }

  /** A table with a seat this patron may take (see NpcDirector.mayTakeSeat). */
  private pickTable(): TableLayout | null {
    const options = this.lobby.layout.tables.filter((t) => this.mayTakeSeat(t));
    return options.length ? options[Math.floor(this.random() * options.length)]! : null;
  }

  mayTakeSeat(t: TableLayout): boolean {
    const table = this.lobby.tables.get(t.id);
    if (!table || this.session.chips < t.stakes.minBet) return false;
    // The patrons keep to the casino: not out to the window at the track.
    if (t.z < CASINO_BACK) return false;
    if ((this.crowd.held?.get(t.id) ?? 0) > this.host.now()) return false;
    const free = table.seats.filter((x) => x === null).length;
    const npcs = table.seats.filter((x) => x?.isNpc).length;
    if (free === 0) return false;
    if (t.seats === 1) {
      // Single-seat machines: only when no real player is anywhere near them.
      return ![...this.lobby.members.values()].some(
        (m) => !m.isNpc && m.level === levelOf(t) && Math.hypot(m.x - t.x, m.z - t.z) < 8,
      );
    }
    // Never more than half the seats, so there's always room for real players.
    return npcs + 1 <= Math.floor(t.seats / 2);
  }

  private approachPoint(t: TableLayout): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bestDist = Infinity;
    // Round the table, a little further out if its chairs are in the way there.
    for (const inside of [0.8, 0.45, 0.15]) {
      const r = t.interactRadius - inside;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const x = t.x + Math.cos(a) * r;
        const z = t.z + Math.sin(a) * r;
        if (!isWalkable(this.lobby.layout, x, z, levelOf(t))) continue;
        // Somewhere free, if there is anywhere.
        const d =
          Math.hypot(x - this.session.x, z - this.session.z) +
          (this.roomAt(x, z, levelOf(t)) ? 0 : 100);
        if (d < bestDist) [best, bestDist] = [{ x, z }, d];
      }
      if (best) return best;
    }
    return best;
  }

  private walkTo(at: { x: number; z: number }, goal: Goal, level: number): void {
    this.state = {
      kind: 'walking',
      x: at.x,
      z: at.z,
      level,
      goal,
      stuckSince: null,
      crowdedSince: null,
      mark: null,
      squeezeUntil: 0,
      route: newRoute(),
    };
  }

  /** Head for a free stool or couch seat. False if there isn't one. */
  private goSit(kind: LoungeSeat['kind']): boolean {
    const npcSeats = this.npcSeats();
    const taken = (id: string) => !!this.lobby.perchedOn(id) || this.crowd.claims.has(`seat:${id}`);
    const options = this.lobby.layout.seats.filter(
      (s) => s.kind === kind && npcMayTakeSeat(this.lobby.layout, s, npcSeats, taken),
    );
    const seat = options[Math.floor(this.random() * options.length)];
    const spot = seat && seatApproach(this.lobby.layout, seat, this.session);
    if (!seat || !spot) return false;
    this.claimSpot(`seat:${seat.id}`);
    this.walkTo(spot, { type: 'seat', seat }, levelOf(seat));
    return true;
  }

  /** Seats NPCs sit on, or are walking to (other than our own claim). */
  private npcSeats(): Set<string> {
    const seats = new Set(
      [...this.lobby.members.values()].filter((m) => m.isNpc && m.perchId).map((m) => m.perchId!),
    );
    for (const key of this.crowd.claims)
      if (key.startsWith('seat:') && key !== this.claim) seats.add(key.slice(5));
    return seats;
  }

  private claimSpot(key: string): void {
    this.releaseClaim();
    this.claim = key;
    this.crowd.claims.add(key);
  }

  /** An open spot a conversation's distance from someone. */
  private besideOf(friend: Session): { x: number; z: number } | null {
    if (friend.level === ROOF_LEVEL) return null; // there's no way up
    const base = Math.atan2(this.session.x - friend.x, this.session.z - friend.z);
    for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.5, -2.5, Math.PI]) {
      const a = base + turn;
      const x = friend.x + Math.sin(a) * 1.4;
      const z = friend.z + Math.cos(a) * 1.4;
      if (isWalkable(this.lobby.layout, x, z, friend.level) && this.roomAt(x, z, friend.level))
        return { x, z };
    }
    return null;
  }

  /** On the stairs, or in the way of people getting on and off them? */
  private byStairs(x: number, z: number): boolean {
    const room = 1.8;
    return this.lobby.layout.stairs.some(
      (s) => x > s.minX - room && x < s.maxX + room && z > s.minZ - room && z < s.maxZ + room,
    );
  }

  /** Everyone else on their feet on a floor (players too: patrons keep off their toes). */
  private others(level: number): Session[] {
    return [...this.lobby.members.values()].filter(
      (m) => m !== this.session && m.level === level && !m.tableId && !m.perchId && !m.carId,
    );
  }

  /** Is there room to stand here: nobody there, and nobody on their way there? */
  private roomAt(x: number, z: number, level: number): boolean {
    const free = (o: { x: number; z: number }) => Math.hypot(o.x - x, o.z - z) >= ELBOW_ROOM;
    return (
      this.others(level).every(free) &&
      this.crowd.patrons.every(
        (p) => p === this || p.state.kind !== 'walking' || p.state.level !== level || free(p.state),
      )
    );
  }

  /** Standing right up against someone? Shuffle a step apart, still facing the same way. */
  private shuffle(dt: number): void {
    const { session } = this;
    let px = 0;
    let pz = 0;
    for (const o of this.others(session.level)) {
      const dx = session.x - o.x;
      const dz = session.z - o.z;
      const d = Math.hypot(dx, dz);
      if (d >= TOO_CLOSE) continue;
      // On the very same spot: each its own way.
      const a = d > 0.02 ? Math.atan2(dx, dz) : session.id < o.id ? 0 : Math.PI;
      px += Math.sin(a) * (TOO_CLOSE - d);
      pz += Math.cos(a) * (TOO_CLOSE - d);
    }
    const push = Math.hypot(px, pz);
    if (push < 0.03) return;
    const step = Math.min(push, NPC_WALK_SPEED * 0.5 * dt) / push;
    const layout = this.lobby.layout;
    const next = stepMovement(layout, session.x, session.z, px * step, pz * step, session.level);
    if (stairsAt(layout, next.x, next.z)) return;
    this.send({ type: 'move', x: next.x, z: next.z, rotY: session.rotY, seq: ++this.seq });
  }

  /**
   * Which way to step (a unit vector) to get along (ux, uz) without walking through anyone:
   * leaning away from people close by, and to the right of anyone coming the other way.
   */
  private steer(ux: number, uz: number): { x: number; z: number } {
    const { session } = this;
    let x = ux;
    let z = uz;
    for (const o of this.others(session.level)) {
      const dx = o.x - session.x;
      const dz = o.z - session.z;
      const d = Math.hypot(dx, dz);
      if (d >= STEER_ROOM) this.passing.delete(o.id);
      if (d >= STEER_ROOM || d < 1e-3) continue;
      const near = (STEER_ROOM - d) / (STEER_ROOM - 0.7);
      const ahead = (dx * ux + dz * uz) / d;
      if (ahead < -0.2) continue; // behind: walking away from them already
      // Straight at them: round by the right, unless they're already more to that side.
      const toRight = -dx * uz + dz * ux;
      const side = this.passing.get(o.id) ?? (toRight > 0.25 ? -1 : 1);
      this.passing.set(o.id, side);
      x += near * (-dx / d + -uz * side * 1.3 * Math.max(0, ahead));
      z += near * (-dz / d + ux * side * 1.3 * Math.max(0, ahead));
    }
    // Round people, never back the way it came (it would only bounce to and fro).
    const forward = x * ux + z * uz;
    if (forward < 0.35) {
      x += ux * (0.35 - forward);
      z += uz * (0.35 - forward);
    }
    const length = Math.hypot(x, z);
    return { x: x / length, z: z / length };
  }

  /** Right behind another patron walking the same way? Then let them get ahead. */
  private behindSomeone(ux: number, uz: number): boolean {
    const { session } = this;
    return this.crowd.patrons.some(({ session: o, state }) => {
      if (o === session || state.kind !== 'walking' || o.level !== session.level) return false;
      if (o.lobbyId !== session.lobbyId) return false;
      const dx = o.x - session.x;
      const dz = o.z - session.z;
      const d = Math.hypot(dx, dz);
      if (d >= TOO_CLOSE || d < 1e-3) return false;
      const sameWay = Math.sin(o.rotY) * ux + Math.cos(o.rotY) * uz;
      return sameWay > 0.6 && (dx * ux + dz * uz) / d > 0.6;
    });
  }

  /** Whether a walk's goal can be done from here (the server checks how far a seat is). */
  private inReach(goal: Goal): boolean {
    const near = (at: { x: number; z: number }, reach: number) =>
      Math.hypot(at.x - this.session.x, at.z - this.session.z) < reach - 0.05;
    if (goal.type === 'seat') return near(goal.seat, SEAT_REACH);
    if (goal.type !== 'table') return true;
    const table = this.lobby.tables.get(goal.tableId)?.layout;
    return !!table && near(table, table.interactRadius);
  }

  /** Turn to face a direction without moving (a zero-length move). */
  private face(rotY: number): void {
    this.send({ type: 'move', x: this.session.x, z: this.session.z, rotY, seq: ++this.seq });
  }

  private arrive(goal: Goal, now: number): void {
    const { session } = this;
    switch (goal.type) {
      case 'table': {
        // Re-check on arrival: another NPC may have taken the last allowed seat while we walked.
        const layout = this.lobby.tables.get(goal.tableId)?.layout;
        if (!layout || !this.mayTakeSeat(layout)) return this.idle();
        this.send({ type: 'sit', tableId: goal.tableId });
        if (session.tableId !== goal.tableId) return this.idle(); // seat was taken first
        this.state = {
          kind: 'seated',
          tableId: goal.tableId,
          roundsLeft: 3 + Math.floor(this.random() * 6),
          leaveAt: now + this.between(60_000, 180_000),
        };
        this.lastRoundKey = '';
        return;
      }
      case 'seat': {
        // Re-check on arrival: a real player may have sat down meanwhile.
        const ok = npcMayTakeSeat(
          this.lobby.layout,
          goal.seat,
          this.npcSeats(),
          (id) => !!this.lobby.perchedOn(id),
        );
        this.releaseClaim();
        if (!ok) return this.idle();
        this.send({ type: 'perch', seatId: goal.seat.id });
        if (session.perchId !== goal.seat.id) return this.idle();
        const atBar = goal.seat.kind === 'stool';
        this.state = {
          kind: 'lounging',
          seat: goal.seat,
          until: now + (atBar ? this.between(40_000, 100_000) : this.between(30_000, 90_000)),
          drinksLeft: atBar ? 1 + (this.random() < 0.4 ? 1 : 0) : 0,
          nextAt: now + this.between(1500, 4000),
        };
        return;
      }
      case 'watch':
        this.releaseClaim();
        this.face(goal.spot.rotY);
        this.state = {
          kind: 'hanging',
          until: now + this.between(20_000, 60_000),
          nextAt: now + this.between(6000, 15_000),
          friend: null,
        };
        return;
      case 'mingle': {
        const f = goal.friend;
        if (f.lobbyId !== this.lobby.id) return this.idle();
        this.face(Math.atan2(f.x - session.x, f.z - session.z));
        if (this.random() < 0.4) this.send({ type: 'emote', emote: 'wave' });
        this.state = {
          kind: 'hanging',
          until: now + this.between(15_000, 40_000),
          nextAt: now + this.between(3000, 8000),
          friend: f,
        };
        return;
      }
      case 'wander':
        return this.idle();
    }
  }

  /** On a stool: order a drink or two and sip them. On a couch: watch TV, laugh now and then. */
  private lounge(s: Extract<State, { kind: 'lounging' }>, now: number): void {
    const { session } = this;
    if (session.perchId !== s.seat.id) return this.idle(); // stood up somehow
    if (now >= s.until && !session.drink) {
      this.send({ type: 'stand' });
      return this.idle();
    }
    if (now < s.nextAt) return;
    if (session.drink) {
      this.send({ type: 'sip' });
      s.nextAt = now + this.between(4000, 9000);
    } else if (s.drinksLeft > 0 && now < s.until && session.drunkLevel(now) < NPC_DRINK_LIMIT) {
      const drink = NPC_DRINKS[Math.floor(this.random() * NPC_DRINKS.length)]!;
      if (session.account.cash < DRINKS[drink].price) session.account.cash = NPC_CASH;
      this.send({ type: 'buyDrink', drink });
      s.drinksLeft = Math.min(s.drinksLeft - 1, NPC_MAX_DRINKS);
      s.nextAt = now + this.between(2500, 5000);
    } else {
      if (s.seat.kind === 'couch' && this.random() < 0.4)
        this.send({ type: 'emote', emote: 'laugh' });
      s.nextAt = now + this.between(15_000, 30_000);
    }
  }

  /** Standing at a TV, or chatting with a friend. */
  private hang(s: Extract<State, { kind: 'hanging' }>, now: number): void {
    if (now >= s.until || (s.friend && s.friend.lobbyId !== this.lobby.id)) return this.idle();
    if (now < s.nextAt) return;
    if (s.friend) {
      const r = this.random();
      if (r < 0.35) {
        this.send({
          type: 'chat',
          text: CHAT_LINES[Math.floor(this.random() * CHAT_LINES.length)]!,
        });
      } else if (r < 0.6) {
        this.send({ type: 'emote', emote: this.random() < 0.5 ? 'laugh' : 'heart' });
      }
      s.nextAt = now + this.between(10_000, 20_000);
    } else {
      if (this.random() < 0.5)
        this.send({ type: 'emote', emote: this.random() < 0.7 ? 'laugh' : 'cheer' });
      s.nextAt = now + this.between(12_000, 25_000);
    }
  }

  private walk(s: Extract<State, { kind: 'walking' }>, now: number, dt: number): void {
    const { session } = this;
    const layout = this.lobby.layout;
    const waypoint = nextWaypoint(layout, session, s, s.route);
    if (!waypoint) return this.idle(); // no stairs to that floor
    const dx = waypoint.x - session.x;
    const dz = waypoint.z - session.z;
    const dist = Math.hypot(dx, dz);
    const final = waypoint === s;
    if (dist < (final ? 0.3 : 0.05)) {
      if (final) return this.arrive(s.goal, now);
    }
    // Someone's standing where it was going: near enough, if it can sit down from here. Not
    // yet? Edge closer, but don't jostle them for long.
    if (
      final &&
      dist < ELBOW_ROOM &&
      this.others(session.level).some((o) => Math.hypot(o.x - s.x, o.z - s.z) < TOO_CLOSE)
    ) {
      if (this.inReach(s.goal)) return this.arrive(s.goal, now);
      s.crowdedSince ??= now;
      if (now - s.crowdedSince > 4000) return this.idle();
    }
    // Getting nowhere round people? Squeeze straight past them.
    if (!s.mark || Math.hypot(session.x - s.mark.x, session.z - s.mark.z) > 0.6)
      s.mark = { x: session.x, z: session.z, at: now };
    else if (now - s.mark.at > 900) {
      s.squeezeUntil = now + 1500;
      s.mark = null;
    }
    const squeezing = now < s.squeezeUntil;
    const step = Math.min(dist, NPC_WALK_SPEED * dt);
    if (step < 1e-6 || (!squeezing && this.behindSomeone(dx / dist, dz / dist))) return;
    const go = (sx: number, sz: number) =>
      stepMovement(layout, session.x, session.z, sx, sz, session.level);
    const onStairs = !!stairsAt(layout, session.x, session.z);
    const way =
      onStairs || squeezing ? { x: dx / dist, z: dz / dist } : this.steer(dx / dist, dz / dist);
    let next = go(way.x * step, way.z * step);
    // Not going up or down? Then don't wander onto the stairs: sidestep around their end.
    const blocking = stairsAt(layout, next.x, next.z)?.stairs;
    if (final && blocking && !stairsAt(layout, session.x, session.z)) {
      // Step sideways away from the flight's center line, or along it, never onto it.
      const across = blocking.axis === 'x' ? 'z' : 'x';
      const center =
        across === 'z' ? (blocking.minZ + blocking.maxZ) / 2 : (blocking.minX + blocking.maxX) / 2;
      const away = session[across] >= center ? step : -step;
      const along = (blocking.axis === 'x' ? dx : dz) >= 0 ? step : -step;
      const moves: Array<[number, number]> =
        across === 'z'
          ? [
              [0, away],
              [along, 0],
            ]
          : [
              [away, 0],
              [0, along],
            ];
      const around = moves.map(([ax, az]) => go(ax, az));
      next = around.find(
        (p) => !stairsAt(layout, p.x, p.z) && Math.hypot(p.x - session.x, p.z - session.z) > 0,
      ) ?? { x: session.x, z: session.z, level: session.level };
    }
    const moved = Math.hypot(next.x - session.x, next.z - session.z);
    if (moved < step * 0.2) {
      // Blocked (e.g. walking into a table): give up after a second and pick something else.
      s.stuckSince ??= now;
      if (now - s.stuckSince > 1000) this.idle();
      return;
    }
    s.stuckSince = null;
    this.send({
      type: 'move',
      x: next.x,
      z: next.z,
      rotY: Math.atan2(way.x, way.z),
      seq: ++this.seq,
    });
  }

  private idle(): void {
    this.releaseClaim();
    this.plan = null;
    this.state = {
      kind: 'idle',
      until: this.host.now() + this.between(NPC_TIMING.minIdleMs, NPC_TIMING.maxIdleMs),
    };
  }

  // ------------------------------------------------------------ playing

  private play(s: Extract<State, { kind: 'seated' }>, now: number): void {
    const view = this.views.get(s.tableId);
    if (!view) return;

    // Count finished rounds, so the patron moves on after a few.
    const roundKey = this.roundKey(view);
    if (roundKey && roundKey !== this.lastRoundKey) {
      if (this.lastRoundKey) s.roundsLeft--;
      this.lastRoundKey = roundKey;
      this.celebrate(view);
    }
    if ((s.roundsLeft <= 0 || now >= s.leaveAt) && this.safeToLeave(view)) {
      return this.standUp();
    }

    const action = this.decide(view, now);
    if (!action) {
      this.plan = null;
      return;
    }
    // Think for a moment before acting, then act on the latest state.
    this.plan ??= { at: now + this.between(NPC_TIMING.minThinkMs, NPC_TIMING.maxThinkMs) };
    if (now < this.plan.at) return;
    this.plan = null;
    this.send({ type: 'tableAction', tableId: s.tableId, action });
    if (view.game === 'slots' || view.game === 'wheel' || view.game === 'plinko') {
      // A wheel turns for a while: watch it stop before paying again.
      const turning = view.game === 'wheel' ? WHEEL_SPIN_MS : 0;
      this.nextSpinAt =
        now + turning + this.between(NPC_TIMING.minSpinGapMs, NPC_TIMING.maxSpinGapMs);
    }
  }

  /** The action this patron wants to take right now, if any. */
  private decide(
    view: TableView,
    now: number,
  ): Extract<ClientMessage, { type: 'tableAction' }>['action'] | null {
    const me = this.session.id;
    const chips = this.session.chips;
    switch (view.game) {
      case 'holdem': {
        const v = view.state;
        if (v.phase !== 'playing' || !v.legal) return null;
        return { game: 'holdem', action: pokerDecision(v, me, this.random) };
      }
      case 'blackjack': {
        const v = view.state;
        if (v.phase === 'betting' && v.bets[me] === undefined && chips >= v.limits.min) {
          return {
            game: 'blackjack',
            action: { type: 'bet', amount: blackjackBet(v.limits, chips, this.random) },
          };
        }
        if (v.phase === 'playing' && v.legal) {
          return { game: 'blackjack', action: { type: blackjackDecision(v, me) } };
        }
        return null;
      }
      case 'roulette': {
        const v = view.state;
        if (v.phase !== 'betting' || v.bets[me] || chips < v.limits.min) return null;
        return {
          game: 'roulette',
          action: { type: 'bets', bets: rouletteBets(v.limits, chips, this.random) },
        };
      }
      case 'craps': {
        const v = view.state;
        const bets = crapsBets(v, me, chips, this.random);
        if (bets) return { game: 'craps', action: { type: 'bets', bets } };
        // An NPC shooter leaves people most of the betting time before throwing.
        const opened = v.rollAt === null ? null : v.rollAt - CRAPS_TIMING.bettingMs;
        if (
          v.shooterId === me &&
          v.phase === 'betting' &&
          opened !== null &&
          now >= opened + 14_000
        )
          return { game: 'craps', action: { type: 'roll' } };
        return null;
      }
      case 'slots': {
        const v = view.state;
        if (now < this.nextSpinAt || chips < v.limits.min) return null;
        return {
          game: 'slots',
          action: { type: 'spin', bet: slotsBet(v.limits, chips, this.random) },
        };
      }
      case 'horses': {
        const v = view.state;
        if (v.phase !== 'betting' || v.bets[me] || chips < v.limits.min) return null;
        // Mostly the favourites, now and then a long shot.
        const odds = v.field.map((r) => (this.random() < 0.2 ? 1 : r.chance));
        let roll = this.random() * odds.reduce((a, x) => a + x, 0);
        const runner = Math.max(
          0,
          odds.findIndex((x) => (roll -= x) < 0),
        );
        return {
          game: 'horses',
          action: { type: 'bet', runner, amount: slotsBet(v.limits, chips, this.random) },
        };
      }
      case 'wheel': {
        const v = view.state;
        if (now < this.nextSpinAt || chips < v.limits.min) return null;
        return {
          game: 'wheel',
          action: { type: 'spin', bet: slotsBet(v.limits, chips, this.random) },
        };
      }
      case 'plinko': {
        const v = view.state;
        if (now < this.nextSpinAt || chips < v.limits.min) return null;
        return {
          game: 'plinko',
          action: { type: 'drop', bet: slotsBet(v.limits, chips, this.random) },
        };
      }
    }
  }

  /** Changes once per finished round (a hand, a deal, a spin). */
  private roundKey(view: TableView): string {
    switch (view.game) {
      case 'holdem':
        return view.state.phase === 'result' ? `h${view.state.handNumber}` : '';
      case 'blackjack':
        return view.state.phase === 'result' ? `b${view.state.fairness.commitment}` : '';
      case 'roulette':
        return view.state.lastResult ? `r${view.state.lastResult.commitment}` : '';
      case 'slots':
      case 'wheel':
        return view.state.lastResult?.commitment ?? '';
      case 'plinko':
        return view.state.drops.at(-1)?.commitment ?? '';
      case 'horses':
        return view.state.returned ? `h${view.state.race}` : '';
      case 'craps':
        return view.state.lastRoll ? `c${view.state.lastRoll.commitment}` : '';
    }
  }

  /** Don't walk out in the middle of a poker hand we're still in. */
  private safeToLeave(view: TableView): boolean {
    if (view.game !== 'holdem' || view.state.phase !== 'playing') return true;
    const me = view.state.players.find((p) => p.id === this.session.id);
    return !me || me.folded;
  }

  /** Sometimes cheer after winning a hand. */
  private celebrate(view: TableView): void {
    if (view.game !== 'holdem' || view.state.phase !== 'result') return;
    if ((view.state.result?.payouts[this.session.id] ?? 0) > 0 && this.random() < 0.4) {
      this.send({ type: 'emote', emote: this.random() < 0.5 ? 'cheer' : 'laugh' });
      if (this.random() < 0.5) this.send({ type: 'jump' });
    }
  }

  private send(message: ClientMessage): void {
    this.host.receive(this.session, message);
  }

  private between(min: number, max: number): number {
    return min + this.random() * (max - min);
  }
}

/** Claim key for a standing spot in front of a TV. */
const spotKey = (w: WatchSpot) => `watch:${w.x},${w.z}`;
