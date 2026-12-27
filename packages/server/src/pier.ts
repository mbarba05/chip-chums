/**
 * The pier (see the shared pier.ts): getting on the big wheel, and rounds at the ring toss.
 * One player throws at a time in each lobby, and everyone sees the rings fly.
 */
import {
  CASH_PER_POINT,
  GOLD,
  GOLD_SPOTS,
  RINGS,
  RING_FEE,
  RING_GAP_MS,
  RING_IDLE_MS,
  WHEEL_FARE,
  WHEEL_GATE,
  atRingStall,
  boardingSeat,
  ladderFrom,
  ringPoints,
  ringed,
  type ErrorCode,
  type RingRoundView,
} from '@chip-chums/shared';
import { SERVER_CONFIG } from './config';
import type { Lobby } from './lobby';
import { randomInt } from './random';
import type { Session } from './session';

interface Round {
  session: Session;
  gold: number;
  left: number;
  done: Set<number>;
  score: number;
  lastAt: number;
}

export interface PierHost {
  now(): number;
  fail(session: Session, code: ErrorCode, message: string): void;
  log(session: Session, cashDelta: number): void;
  /** Why they can't just now (busy, or the police are after them). */
  busy(session: Session): string | null;
}

export class Pier {
  private round: Round | null = null;
  /** Best score per player this visit. */
  private readonly bests = new WeakMap<Session, number>();

  constructor(
    private readonly lobby: Lobby,
    private readonly host: PierHost,
  ) {}

  /** Ready to pay and play, or told why not. */
  private pays(session: Session, price: number, what: string): boolean {
    const busy = this.host.busy(session);
    const { account } = session;
    if (busy) this.host.fail(session, 'illegal_action', busy);
    else if (account.cash < price)
      this.host.fail(session, 'insufficient_chips', `${what} costs ${price} cash`);
    else return true;
    return false;
  }

  private charge(session: Session, price: number): void {
    session.account.cash -= price;
    session.account.markDirty();
    this.host.log(session, -price);
  }

  // ---------------------------------------------------------------- the ladders

  /** Off the pier into the sea, or back up. */
  ladder(session: Session): void {
    const now = this.host.now();
    if (session.homeOf || session.level !== 0 || session.tableId || session.perchId) return;
    if (session.asleep(now) || now < session.knockedUntil) return;
    const way = ladderFrom(session.x, session.z, SERVER_CONFIG.moveTolerance);
    if (!way) return this.host.fail(session, 'too_far', 'Go up to a ladder');
    Object.assign(session, { ...way.to, rotY: way.rotY, lastMoveAt: now });
    this.lobby.moved.add(session.id);
    session.send({ type: 'correction', seq: 0, ...way.to, level: 0 });
  }

  // ---------------------------------------------------------------- the big wheel

  ride(session: Session): void {
    const far = Math.hypot(session.x - WHEEL_GATE.x, session.z - WHEEL_GATE.z);
    if (
      session.homeOf ||
      session.level !== 0 ||
      far > WHEEL_GATE.reach + SERVER_CONFIG.moveTolerance
    )
      return this.host.fail(session, 'too_far', 'Walk up to the big wheel');
    if (!this.pays(session, WHEEL_FARE, 'A ride')) return;
    const seatId = boardingSeat(this.host.now(), (id) => !!this.lobby.perchedOn(id));
    if (!seatId)
      return this.host.fail(session, 'illegal_action', 'That cabin’s full: wait for the next one');
    this.charge(session, WHEEL_FARE);
    session.perchId = seatId;
    this.lobby.broadcast({ type: 'perched', playerId: session.id, seatId });
  }

  // ---------------------------------------------------------------- the ring toss

  start(session: Session): void {
    if (session.isNpc) return;
    const { round } = this;
    if (round)
      return this.host.fail(
        session,
        'illegal_action',
        round.session === session
          ? 'Finish this round first'
          : 'Someone’s throwing: wait your turn',
      );
    if (!this.near(session)) return this.host.fail(session, 'too_far', 'Walk up to the ring toss');
    if (!this.pays(session, RING_FEE, 'A go')) return;
    this.charge(session, RING_FEE);
    this.round = {
      session,
      gold: GOLD_SPOTS[randomInt(GOLD_SPOTS.length)]!,
      left: RINGS,
      done: new Set(),
      score: 0,
      lastAt: this.host.now(),
    };
    this.show();
  }

  throwRing(session: Session, aim: number, power: number): void {
    const r = this.round;
    const now = this.host.now();
    // (The first can go straight away.)
    if (r?.session !== session || (r.left < RINGS && now - r.lastAt < RING_GAP_MS)) return;
    r.lastAt = now;
    r.left--;
    const hit = ringed(aim, power, r.gold, r.done);
    if (hit !== null) {
      r.done.add(hit);
      r.score += ringPoints(hit, r.gold);
    }
    this.lobby.broadcast({ type: 'ringThrown', playerId: session.id, aim, power, hit });
    this.show();
    if (!r.left) this.finish(session);
  }

  /** Out of rings, had enough, or gone: pay up. */
  finish(session: Session): void {
    const r = this.round;
    if (r?.session !== session) return;
    this.round = null;
    const { account } = session;
    const prize = r.score * CASH_PER_POINT;
    const plush = r.done.has(GOLD);
    if (prize) {
      account.cash += prize;
      this.host.log(session, prize);
    }
    if (plush) {
      account.stats.plushWon = (account.stats.plushWon ?? 0) + 1;
      session.send({ type: 'plushWon', won: account.stats.plushWon });
    }
    account.markDirty();
    const best = Math.max(this.bests.get(session) ?? 0, r.score);
    this.bests.set(session, best);
    this.lobby.broadcast({ type: 'ringRound', round: null });
    session.send({ type: 'ringResult', score: r.score, hits: r.done.size, prize, plush, best });
  }

  private near(session: Session): boolean {
    return (
      session.level === 0 &&
      !session.homeOf &&
      !session.carId &&
      atRingStall(session, SERVER_CONFIG.moveTolerance)
    );
  }

  private view(): RingRoundView | null {
    const r = this.round;
    return (
      r && {
        playerId: r.session.id,
        gold: r.gold,
        left: r.left,
        done: [...r.done],
        score: r.score,
      }
    );
  }

  private show(): void {
    this.lobby.broadcast({ type: 'ringRound', round: this.view() });
  }

  join(session: Session): void {
    session.send({ type: 'plushWon', won: session.account.stats.plushWon ?? 0 });
    if (this.round) session.send({ type: 'ringRound', round: this.view() });
  }

  tick(now: number): void {
    const r = this.round;
    if (r && (now - r.lastAt > RING_IDLE_MS || !this.near(r.session))) this.finish(r.session);
  }
}
