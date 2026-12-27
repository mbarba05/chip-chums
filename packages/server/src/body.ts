/**
 * Everyone's body (see the shared body.ts): health going down with slaps and crashes and
 * back up by itself, with food and with shakes; fainting at nothing; and workouts at the
 * gym, which build up fitness. Health and fitness are saved on the account (in its stats).
 */
import {
  CRASH_DAMAGE,
  FAINT_MS,
  FAINT_WAKE_HEALTH,
  GYM,
  GYM_EQUIPMENT,
  GYM_SET_FEE,
  GYM_SET_MS,
  HEALTH_REGEN,
  LIFT_MIN_MS,
  SEATED_REGEN,
  SHAKE_HEALTH,
  SHAKE_PRICE,
  SWIM_XP_M,
  bodyView,
  fitnessLevel,
  freshBody,
  maxReps,
  mostHealth,
  setXp,
  type BodyStats,
  type GymStation,
  type ServerMessage,
} from '@chip-chums/shared';
import { SERVER_CONFIG } from './config';
import type { Session } from './session';

/** How near a machine's spot you must be to use it, and how far you can wander on it. */
const SPOT_REACH = 1.6;
const SPOT_LEAVE = 2.4;
/** A set reported done this much early still counts (clocks and lag). */
const SET_SLACK_MS = 1500;
/** Crashes hurt at most this often. */
const CRASH_HURT_MS = 700;
/** Health from food: this much per cash it cost, spread over its bites. */
export const FOOD_HEALTH_PER_CASH = 2;

export interface BodyHost {
  now(): number;
  fail(
    session: Session,
    code: 'too_far' | 'illegal_action' | 'insufficient_chips',
    message: string,
  ): void;
  /** Everyone in the session's lobby. */
  broadcast(session: Session, message: ServerMessage): void;
  log(session: Session, kind: 'gym', cashDelta: number): void;
  /** They've just fainted. */
  fainted(session: Session): void;
}

interface Workout {
  spot: string;
  station: GymStation;
  startedAt: number;
}

export class BodyKeeper {
  private readonly workouts = new Map<Session, Workout>();
  /** How far each has swum since it last counted for anything (m). */
  private readonly lengths = new WeakMap<Session, number>();
  private readonly lastCrashHurt = new WeakMap<Session, number>();
  /** The health last sent to each player, to only send changes. */
  private readonly sent = new WeakMap<Session, string>();

  constructor(private readonly host: BodyHost) {}

  /** The body on this account (a fresh one, the first time). */
  of(session: Session): BodyStats {
    const stats = session.account.stats;
    stats.body ??= freshBody();
    return stats.body;
  }

  strength(session: Session): number {
    return session.isNpc ? 0 : fitnessLevel(this.of(session).strengthXp);
  }

  /** Tell the player how they are (only if anything they'd see changed, unless forced). */
  send(session: Session, force = false): void {
    if (session.isNpc) return;
    const view = bodyView(this.of(session));
    const key = JSON.stringify(view);
    if (!force && this.sent.get(session) === key) return;
    this.sent.set(session, key);
    session.send({ type: 'body', body: view });
  }

  /** Knock some health off; at nothing, they faint where they stand. True if they did. */
  hurt(session: Session, amount: number): boolean {
    if (session.isNpc || session.modSturdy) return false;
    const body = this.of(session);
    body.health = Math.max(0, body.health - amount);
    session.account.dirty = true;
    const fainted = body.health <= 0;
    if (fainted) {
      body.health = FAINT_WAKE_HEALTH;
      session.knockedUntil = Math.max(session.knockedUntil, this.host.now() + FAINT_MS);
      this.stopWorkout(session);
      this.host.broadcast(session, {
        type: 'fainted',
        playerId: session.id,
        x: session.x,
        z: session.z,
      });
      this.host.fainted(session);
    }
    this.send(session);
    return fainted;
  }

  heal(session: Session, amount: number): void {
    if (session.isNpc) return;
    const body = this.of(session);
    body.health = Math.min(mostHealth(body), body.health + amount);
    session.account.dirty = true;
    this.send(session);
  }

  /** A crash at the wheel: a knock (at most a few a second). */
  crashed(session: Session): void {
    const now = this.host.now();
    if (now - (this.lastCrashHurt.get(session) ?? 0) < CRASH_HURT_MS) return;
    this.lastCrashHurt.set(session, now);
    this.hurt(session, CRASH_DAMAGE);
  }

  /** Once a second: health comes back by itself (faster sitting down). */
  tick(sessions: Iterable<Session>): void {
    for (const s of sessions) {
      if (s.isNpc) continue;
      const body = this.of(s);
      const most = mostHealth(body);
      if (body.health >= most) continue;
      const seated = !!(s.tableId || s.perchId);
      body.health = Math.min(most, body.health + HEALTH_REGEN * (seated ? SEATED_REGEN : 1));
      this.send(s);
    }
  }

  /** Swimming's exercise: every so far builds a little endurance. */
  swam(session: Session, distance: number): void {
    if (session.isNpc) return;
    const far = (this.lengths.get(session) ?? 0) + distance;
    this.lengths.set(session, far % SWIM_XP_M);
    if (far < SWIM_XP_M) return;
    const body = this.of(session);
    const could = mostHealth(body);
    body.enduranceXp += Math.floor(far / SWIM_XP_M);
    body.health += mostHealth(body) - could;
    session.account.dirty = true;
    this.send(session);
  }

  // ---------------------------------------------------------------- the gym

  /** A protein shake at the gym's counter. */
  shake(session: Session): void {
    const counter = GYM.counter;
    if (
      session.level !== 0 ||
      Math.hypot(session.x - counter.x, session.z - (counter.z - 1.2)) >
        2.2 + SERVER_CONFIG.moveTolerance
    )
      return this.host.fail(session, 'too_far', 'Walk up to the gym’s counter');
    if (session.account.cash < SHAKE_PRICE)
      return this.host.fail(session, 'insufficient_chips', `A shake costs ${SHAKE_PRICE} cash`);
    session.account.cash -= SHAKE_PRICE;
    session.account.dirty = true;
    this.host.log(session, 'gym', -SHAKE_PRICE);
    this.heal(session, SHAKE_HEALTH);
  }

  start(session: Session, spotId: string): void {
    const spot = GYM_EQUIPMENT.find((e) => e.id === spotId);
    if (!spot || session.isNpc) return;
    if (this.workouts.has(session))
      return this.host.fail(session, 'illegal_action', 'Finish this set first');
    if (session.carId || session.tableId || session.perchId)
      return this.host.fail(session, 'illegal_action', 'Not from there');
    if (
      session.level !== 0 ||
      Math.hypot(session.x - spot.spot.x, session.z - spot.spot.z) > SPOT_REACH
    )
      return this.host.fail(session, 'too_far', `Step up to the ${spot.station} first`);
    for (const [other, w] of this.workouts)
      if (w.spot === spotId && other !== session)
        return this.host.fail(session, 'illegal_action', 'Someone’s using that one');
    if (session.account.cash < GYM_SET_FEE)
      return this.host.fail(session, 'insufficient_chips', `A set costs ${GYM_SET_FEE} cash`);
    session.account.cash -= GYM_SET_FEE;
    session.account.dirty = true;
    this.host.log(session, 'gym', -GYM_SET_FEE);
    this.workouts.set(session, { spot: spotId, station: spot.station, startedAt: this.host.now() });
    this.host.broadcast(session, { type: 'gymUse', playerId: session.id, spot: spotId });
  }

  /** The set's over: count the reps (if it ran its time) and add the experience. */
  done(session: Session, reps: number): void {
    const w = this.workouts.get(session);
    if (!w) return;
    this.stopWorkout(session);
    const took = this.host.now() - w.startedAt;
    // Stopped early: no credit.
    const shortest = w.station === 'treadmill' ? GYM_SET_MS : LIFT_MIN_MS;
    if (took < shortest - SET_SLACK_MS) return;
    const counted = Math.min(Math.max(0, reps), maxReps(w.station));
    const xp = setXp(w.station, counted);
    const body = this.of(session);
    const field = w.station === 'treadmill' ? 'enduranceXp' : 'strengthXp';
    const before = fitnessLevel(body[field]);
    const could = mostHealth(body);
    body[field] += xp;
    // (Room for more health comes with the health to fill it.)
    body.health += mostHealth(body) - could;
    session.account.dirty = true;
    const leveled = fitnessLevel(body[field]) > before;
    // (First, so the news of a new level comes with the right number.)
    this.send(session, true);
    session.send({ type: 'gymResult', station: w.station, reps: counted, xp, leveled });
  }

  /** Walked off the machine: the set's off. */
  moved(session: Session): void {
    const w = this.workouts.get(session);
    if (!w) return;
    const spot = GYM_EQUIPMENT.find((e) => e.id === w.spot)!;
    if (Math.hypot(session.x - spot.spot.x, session.z - spot.spot.z) > SPOT_LEAVE)
      this.stopWorkout(session);
  }

  leave(session: Session): void {
    this.stopWorkout(session);
  }

  /** Who's on which machine now (for someone just arriving). */
  inUse(): Array<{ playerId: string; spot: string }> {
    return [...this.workouts].map(([s, w]) => ({ playerId: s.id, spot: w.spot }));
  }

  private stopWorkout(session: Session): void {
    if (!this.workouts.delete(session)) return;
    this.host.broadcast(session, { type: 'gymUse', playerId: session.id, spot: null });
  }
}
