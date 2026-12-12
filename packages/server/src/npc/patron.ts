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
  WALK_SPEED,
  isWalkable,
  stepMovement,
  type ClientMessage,
  type ServerMessage,
  type TableLayout,
  type TableView,
} from '@chip-chums/shared';
import type { Lobby } from '../lobby';
import type { Session } from '../session';
import {
  blackjackBet,
  blackjackDecision,
  pokerDecision,
  rouletteBets,
  slotsBet,
  type Random,
} from './strategy';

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
/** Chips an NPC is topped back up to when it runs low (its own supply, separate from players). */
export const NPC_BANKROLL = 2000;

type State =
  | { kind: 'idle'; until: number }
  | { kind: 'walking'; x: number; z: number; tableId: string | null; stuckSince: number | null }
  | { kind: 'seated'; tableId: string; roundsLeft: number; leaveAt: number };

/** Something the patron has decided to do once its "thinking" pause ends. */
type Plan = { at: number };

export interface PatronHost {
  /** Send a client message through the server's normal validation path. */
  receive(session: Session, message: ClientMessage): void;
  now(): number;
}

export class Patron {
  state: State;
  private plan: Plan | null = null;
  private readonly views = new Map<string, TableView>();
  private nextSpinAt = 0;
  private lastRoundKey = '';
  private seq = 0;
  private lastStep = 0;

  constructor(
    readonly session: Session,
    private readonly lobby: Lobby,
    private readonly host: PatronHost,
    private readonly random: Random,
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

  tick(now: number): void {
    const dt = Math.min(0.25, (now - this.lastStep) / 1000);
    this.lastStep = now;
    const s = this.state;
    if (s.kind === 'seated') {
      // The server may have stood us up (or never seated us).
      if (this.session.tableId !== s.tableId) return this.idle();
      return this.play(s, now);
    }
    if (s.kind === 'idle') {
      if (now >= s.until) this.decideWhereToGo();
      return;
    }
    this.walk(s, now, dt);
  }

  // ------------------------------------------------------------ moving around

  private decideWhereToGo(): void {
    if (this.session.chips < 200) this.session.chips = NPC_BANKROLL;
    const table = this.random() < 0.65 ? this.pickTable() : null;
    if (table) {
      const spot = this.approachPoint(table);
      if (spot) return this.walkTo(spot.x, spot.z, table.id);
    }
    // Wander to a random open spot.
    const { minX, maxX, minZ, maxZ } = this.lobby.layout.bounds;
    for (let i = 0; i < 20; i++) {
      const x = minX + this.random() * (maxX - minX);
      const z = minZ + this.random() * (maxZ - minZ);
      if (isWalkable(this.lobby.layout, x, z)) return this.walkTo(x, z, null);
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
    const free = table.seats.filter((x) => x === null).length;
    const npcs = table.seats.filter((x) => x?.isNpc).length;
    if (free === 0) return false;
    if (t.seats === 1) {
      // Single-seat machines: only when no real player is anywhere near them.
      return ![...this.lobby.members.values()].some(
        (m) => !m.isNpc && Math.hypot(m.x - t.x, m.z - t.z) < 8,
      );
    }
    // Never more than half the seats, so there's always room for real players.
    return npcs + 1 <= Math.floor(t.seats / 2);
  }

  private approachPoint(t: TableLayout): { x: number; z: number } | null {
    const r = t.interactRadius - 0.8;
    let best: { x: number; z: number } | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const x = t.x + Math.cos(a) * r;
      const z = t.z + Math.sin(a) * r;
      if (!isWalkable(this.lobby.layout, x, z)) continue;
      const d = Math.hypot(x - this.session.x, z - this.session.z);
      if (d < bestDist) [best, bestDist] = [{ x, z }, d];
    }
    return best;
  }

  private walkTo(x: number, z: number, tableId: string | null): void {
    this.state = { kind: 'walking', x, z, tableId, stuckSince: null };
  }

  private walk(s: Extract<State, { kind: 'walking' }>, now: number, dt: number): void {
    const { session } = this;
    const dx = s.x - session.x;
    const dz = s.z - session.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.3) {
      if (!s.tableId) return this.idle();
      // Re-check on arrival: another NPC may have taken the last allowed seat while we walked.
      const layout = this.lobby.tables.get(s.tableId)?.layout;
      if (!layout || !this.mayTakeSeat(layout)) return this.idle();
      this.send({ type: 'sit', tableId: s.tableId });
      if (session.tableId === s.tableId) {
        this.state = {
          kind: 'seated',
          tableId: s.tableId,
          roundsLeft: 3 + Math.floor(this.random() * 6),
          leaveAt: now + this.between(60_000, 180_000),
        };
        this.lastRoundKey = '';
      } else {
        this.idle(); // seat was taken first
      }
      return;
    }
    const step = Math.min(dist, NPC_WALK_SPEED * dt);
    const next = stepMovement(
      this.lobby.layout,
      session.x,
      session.z,
      (dx / dist) * step,
      (dz / dist) * step,
    );
    const moved = Math.hypot(next.x - session.x, next.z - session.z);
    if (moved < step * 0.2) {
      // Blocked (e.g. walking into a table): give up after a second and pick something else.
      s.stuckSince ??= now;
      if (now - s.stuckSince > 1000) this.idle();
      return;
    }
    s.stuckSince = null;
    this.send({ type: 'move', x: next.x, z: next.z, rotY: Math.atan2(dx, dz), seq: ++this.seq });
  }

  private idle(): void {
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
    if (view.game === 'slots') {
      this.nextSpinAt = now + this.between(NPC_TIMING.minSpinGapMs, NPC_TIMING.maxSpinGapMs);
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
      case 'slots': {
        const v = view.state;
        if (now < this.nextSpinAt || chips < v.limits.min) return null;
        return {
          game: 'slots',
          action: { type: 'spin', bet: slotsBet(v.limits, chips, this.random) },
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
        return view.state.lastResult?.commitment ?? '';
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
    }
  }

  private send(message: ClientMessage): void {
    this.host.receive(this.session, message);
  }

  private between(min: number, max: number): number {
    return min + this.random() * (max - min);
  }
}
