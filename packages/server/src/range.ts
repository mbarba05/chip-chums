/**
 * Chip Range rounds (see the shared range.ts): who's shooting in which lane, what each shot
 * scored, and settling up. The client draws the targets and says what it hit; every hit is
 * checked against where that target was (from the round's seed) when the shot was fired.
 */
import {
  RANGE_AMMO,
  RANGE_FEE,
  RANGE_LANES,
  RANGE_ROUND_MS,
  rangePoints,
  rangePrize,
  rangeTargets,
  targetUp,
  TARGET_RADIUS,
  type RangeTarget,
  type ServerMessage,
} from '@chip-chums/shared';
import { randomInt } from './random';
import type { Session } from './session';

/** How far a shot's reported time may be from the server's clock (ms). */
const CLOCK_SLACK = 2500;
/** How close to your lane's spot you must stand. */
const LANE_REACH = 2;

interface Round {
  lane: number;
  startAt: number;
  targets: RangeTarget[];
  hit: Set<number>;
  shots: number;
  score: number;
}

export interface RangeHost {
  now(): number;
  fail(
    session: Session,
    code: 'too_far' | 'illegal_action' | 'insufficient_chips',
    message: string,
  ): void;
  /** Everyone else in the session's lobby. */
  others(session: Session, message: ServerMessage): void;
  log(session: Session, cashDelta: number): void;
}

export class RangeKeeper {
  private readonly rounds = new Map<Session, Round>();
  /** Best score per player this visit. */
  private readonly bests = new WeakMap<Session, number>();

  constructor(private readonly host: RangeHost) {}

  start(session: Session, lane: number): void {
    const spot = RANGE_LANES[lane];
    if (!spot) return;
    if (session.isNpc) return;
    if (this.rounds.has(session))
      return this.host.fail(session, 'illegal_action', 'Finish this round first');
    if (session.carId || session.tableId || session.perchId)
      return this.host.fail(session, 'illegal_action', 'Not from there');
    if (session.level !== 0 || Math.hypot(session.x - spot.x, session.z - spot.z) > LANE_REACH)
      return this.host.fail(session, 'too_far', 'Step up to the lane first');
    for (const r of this.rounds.values())
      if (r.lane === lane)
        return this.host.fail(session, 'illegal_action', 'Someone’s shooting in that lane');
    const { account } = session;
    if (account.cash < RANGE_FEE)
      return this.host.fail(session, 'insufficient_chips', `A round costs ${RANGE_FEE} cash`);
    account.cash -= RANGE_FEE;
    account.dirty = true;
    this.host.log(session, -RANGE_FEE);
    const seed = randomInt(2 ** 31);
    this.rounds.set(session, {
      lane,
      startAt: this.host.now(),
      targets: rangeTargets(seed),
      hit: new Set(),
      shots: 0,
      score: 0,
    });
    session.send({ type: 'rangeRound', lane, seed });
  }

  shot(session: Session, t: number, hit: { id: number; u: number; v: number } | null): void {
    const round = this.rounds.get(session);
    if (!round || round.shots >= RANGE_AMMO || t > RANGE_ROUND_MS) return;
    const elapsed = this.host.now() - round.startAt;
    if (Math.abs(elapsed - t) > CLOCK_SLACK) return;
    round.shots++;
    this.host.others(session, { type: 'rangeFired', playerId: session.id, lane: round.lane });
    if (!hit) return;
    const target = round.targets[hit.id];
    if (!target || round.hit.has(hit.id) || !targetUp(target, t)) return;
    if (Math.hypot(hit.u, hit.v) > TARGET_RADIUS * 1.05) return;
    round.hit.add(hit.id);
    round.score += rangePoints(target, hit.u, hit.v);
  }

  /** Settle up: pay what the round scored. */
  done(session: Session): void {
    const round = this.rounds.get(session);
    if (!round) return;
    this.rounds.delete(session);
    const prize = rangePrize(round.score);
    if (prize > 0) {
      session.account.cash += prize;
      session.account.dirty = true;
      this.host.log(session, prize);
    }
    const best = Math.max(this.bests.get(session) ?? 0, round.score);
    this.bests.set(session, best);
    session.send({
      type: 'rangeResult',
      score: round.score,
      hits: round.hit.size,
      shots: round.shots,
      prize,
      best,
    });
  }

  /** Rounds whose time ran out (with a little grace for the last shots to arrive). */
  tick(now: number): void {
    for (const [session, round] of this.rounds)
      if (now - round.startAt > RANGE_ROUND_MS + CLOCK_SLACK) this.done(session);
  }

  /** Left the lobby (or walked off the line): pay out what's been scored. */
  leave(session: Session): void {
    this.done(session);
  }

  /** In a round, but wandered off its lane. */
  awayFromLane(session: Session): boolean {
    const round = this.rounds.get(session);
    const spot = round && RANGE_LANES[round.lane];
    return !!spot && Math.hypot(session.x - spot.x, session.z - spot.z) > LANE_REACH + 1.5;
  }

  shooting(session: Session): boolean {
    return this.rounds.has(session);
  }
}
