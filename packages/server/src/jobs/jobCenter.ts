/**
 * Shifts at work in one lobby. Pick a job at the job board; the server hands
 * out the work, checks it was done, and pays cash for it.
 *
 * Valet (the first job) is one desk shared by every valet on shift:
 *
 * - Every so often (sooner with more valets) a guest drives in off Main
 *   Street, round the valet drive to the front doors, and waits by their car.
 *   A valet takes their keys (the guest heads inside), and parks it in a bay
 *   in the valet lot: that pays the fee and a tip.
 * - Every so often a guest comes out and waits at the valet stand. The first
 *   valet to get in their parked car is fetching it; bring it round to the
 *   doors and the guest drives off: fee and tip again.
 *
 * A mail carrier works alone: a round of letters for houses round town (see
 * mail.ts), each posted by walking up to its mailbox. Each letter pays a fee,
 * and the round's last a bonus for speed; the next round starts there.
 *
 * Tips shrink the longer the guest waits, and with every dent (a crash at
 * speed). Where the car ends up is all this checks: driving there is already
 * checked like any other driving. A valet who quits or leaves hands their car
 * back to the desk (the keys stay in it) for someone else to finish.
 */
import {
  CAR_MODELS,
  CAR_MODEL_IDS,
  CAR_REACH,
  JOBS,
  JOB_IDS,
  JOB_BOARDS,
  MAILBOX_REACH,
  MAIL_FEE,
  VALET_BAYS,
  VALET_CURBS,
  VALET_FEE,
  VALET_GUEST_CARS,
  VALET_GUEST_SPEED,
  alongRoute,
  arrivalRoute,
  atValetPickup,
  bayAt,
  departureRoute,
  MAIL_TRUCK_SPOT,
  MOVE_ITEM_FEE,
  MOVE_REACH,
  MOVE_TRUCK_NEAR,
  MOVING_TRUCK_SPOT,
  HOUSES,
  moveBonus,
  movePar,
  moveSpot,
  pickMove,
  truckDoors,
  type MoveItem,
  SHIFT_REST_MS,
  SHIFT_WORK,
  canTossMail,
  mailBonus,
  mailPar,
  mailboxFor,
  pickRound,
  valetGap,
  valetTip,
  type Avatar,
  type ErrorCode,
  type JobId,
  type JobView,
  type ValetBay,
  type ValetTask,
  type ValetTaskKind,
} from '@chip-chums/shared';
import type { LedgerKind } from '../accounts/types';
import type { Car, CarLot } from '../cars/carLot';
import { SERVER_CONFIG } from '../config';
import type { Lobby } from '../lobby';
import { randomLook } from '../npc/looks';
import { randomInt } from '../random';
import type { Session } from '../session';

export interface JobHost {
  now(): number;
  fail(session: Session, code: ErrorCode, message: string): void;
  log(session: Session, kind: LedgerKind, cashDelta: number): void;
}

interface Shift {
  job: JobId;
  earned: number;
  done: number;
  /** A mail carrier's round: the houses left, how many it had, when it started, and par. */
  round?: { left: string[]; total: number; since: number; parMs: number };
  /** The mail truck that came with it. */
  truckId?: string | undefined;
  /** The bag's empty: bring the truck back to the post office to end the shift. */
  returning?: boolean;
  /** A mover's move: whose, from and to where, where each thing is, and how it's going. */
  move?: {
    family: string;
    from: string;
    to: string;
    pile: MoveItem[];
    truck: MoveItem[];
    delivered: MoveItem[];
    carrying: MoveItem | null;
    /** Where what you're carrying came from: the pile (so it goes in the truck) or the truck. */
    carriedFrom: 'pile' | 'truck' | null;
    breaks: number;
    since: number;
    parMs: number;
  };
}

/** Where each job's truck goes home to, at the end of a shift. */
const TRUCK_HOMES: Partial<Record<JobId, { x: number; z: number; rotY: number }>> = {
  mail: MAIL_TRUCK_SPOT,
  moving: MOVING_TRUCK_SPOT,
};

/** Back at the post office: the truck this close to its spot ends the shift. */
const TRUCK_HOME_REACH = 9;

interface Pose {
  x: number;
  z: number;
  rotY: number;
}

/** A guest's car, from driving in to driving away. */
interface Guest {
  carId: string;
  look: Avatar;
  phase: 'arriving' | 'waiting' | 'parking' | 'parked' | 'called' | 'fetching' | 'departing';
  /** When the guest started waiting (for the tip). */
  since: number;
  /** The valet with the keys. */
  valet: string | null;
  dents: number;
  /** Driving itself in or away: the route, and how far along it. */
  route: Pose[] | null;
  travelled: number;
}

/** With no valet on shift this long, the guests' cars go home. */
const EMPTY_DESK_MS = 60_000;
/** The lot's nearly full: ask for a car back sooner. */
const FULL_LOT_CALL_MS = 4000;

const random = () => randomInt(1_000_000) / 1_000_000;

export class JobCenter {
  private readonly shifts = new Map<string, Shift>();
  private readonly guests = new Map<string, Guest>();
  /** When each player can work each job again (by account, so rejoining doesn't skip it). */
  private readonly restUntil = new Map<string, number>();
  private lastTick = 0;
  private nextArrivalAt = 0;
  private nextCallAt = 0;
  private emptySince: number | null = null;

  constructor(
    private readonly lobby: Lobby,
    private readonly lot: CarLot,
    private readonly host: JobHost,
  ) {}

  /** Clocked on? */
  shiftOf(session: Session): Readonly<Shift> | undefined {
    return this.shifts.get(session.id);
  }

  private valets(): Session[] {
    const out: Session[] = [];
    for (const [id, shift] of this.shifts) {
      const s = this.lobby.members.get(id);
      if (s && shift.job === 'valet') out.push(s);
    }
    return out;
  }

  // ---------------------------------------------------------------- clocking on and off

  /** Every job's open to this player again (the mod menu). */
  clearRests(session: Session): void {
    for (const job of JOB_IDS) this.restUntil.delete(restKey(session, job));
  }

  start(session: Session, job: JobId): void {
    if (session.isNpc) return;
    if (session.carId) return this.host.fail(session, 'illegal_action', 'Park the car first');
    if (!this.atBoard(session, job))
      return this.host.fail(session, 'too_far', `Sign on at ${JOB_BOARDS[job].where}`);
    const current = this.shifts.get(session.id);
    if (current?.job === job)
      return this.host.fail(
        session,
        'illegal_action',
        `You’re already working as a ${JOBS[job].name}`,
      );
    const now = this.host.now();
    const rested = this.restUntil.get(restKey(session, job)) ?? 0;
    if (now < rested) {
      const mins = Math.ceil((rested - now) / 60_000);
      return this.host.fail(
        session,
        'illegal_action',
        `You just finished a shift. Come back in ${mins} minute${mins === 1 ? '' : 's'}`,
      );
    }
    if (current) this.release(session);
    if (job === 'valet' && this.valets().length === 0) {
      // The first valet on: a guest turns up soon, but not this very second.
      this.nextArrivalAt = now + 4000;
      this.nextCallAt = now + valetGap('fetch', 1, random());
    }
    const shift: Shift = { job, earned: 0, done: 0 };
    this.shifts.set(session.id, shift);
    if (job === 'mail') {
      this.newRound(shift, session, now);
      // The truck waits by the post office (if something's parked in its bay, you walk it).
      shift.truckId = this.lot.spawnWork(session, 'mailtruck', MAIL_TRUCK_SPOT)?.id;
    }
    if (job === 'moving') {
      // The box truck waits at the curb out front (no truck, no job: something's parked there).
      const truck = this.lot.spawnWork(session, 'movingtruck', MOVING_TRUCK_SPOT);
      if (!truck) {
        this.shifts.delete(session.id);
        return this.host.fail(
          session,
          'illegal_action',
          'The movers’ spot out front is blocked: try again in a moment',
        );
      }
      shift.truckId = truck.id;
      this.newMove(shift, MOVING_TRUCK_SPOT, now);
    }
    this.dress(session, job);
    this.sendJob(session);
    this.sendDesk();
  }

  quit(session: Session): void {
    if (!this.shifts.has(session.id))
      return this.host.fail(session, 'illegal_action', 'You’re not working');
    this.lot.eject(session);
    this.release(session);
    session.send({ type: 'job', job: null });
  }

  /**
   * The shift's done: out of the car, out of uniform, and a break before the next one. What it
   * came to goes to the player.
   */
  private endShift(session: Session, shift: Shift): void {
    const now = this.host.now();
    this.restUntil.set(restKey(session, shift.job), now + SHIFT_REST_MS);
    this.lot.eject(session);
    this.release(session);
    session.send({ type: 'job', job: null });
    session.send({
      type: 'shiftEnded',
      job: shift.job,
      earned: shift.earned,
      done: shift.done,
      restMs: SHIFT_REST_MS,
    });
  }

  /** Left the lobby: the shift ends, and any car they had goes back to the desk. */
  leave(session: Session): void {
    if (this.shifts.has(session.id)) this.release(session);
  }

  /** Off shift: hand back the keys to whatever they were doing (the keys stay in the car). */
  private release(session: Session): void {
    if (this.shifts.get(session.id)?.move?.carrying)
      this.lobby.broadcast({ type: 'carrying', playerId: session.id, item: null });
    const truck = this.shifts.get(session.id)?.truckId;
    const car = truck ? this.lot.cars.get(truck) : undefined;
    if (car) this.lot.remove(car);
    this.shifts.delete(session.id);
    this.dress(session, null);
    for (const g of this.guests.values()) {
      if (g.valet !== session.id) continue;
      g.valet = null;
      if (g.phase === 'fetching') g.phase = 'called';
      const car = this.lot.cars.get(g.carId);
      if (car) {
        car.ownerId = null;
        this.lot.changed(car);
      }
    }
    this.sendDesk();
  }

  /** Into the uniform (or back out of it): everyone in the lobby sees the change. */
  private dress(session: Session, job: JobId | null): void {
    if (session.job === job) return;
    session.job = job;
    this.lobby.broadcast({ type: 'onShift', playerId: session.id, job });
  }

  /** At the job's own board (valets outside the casino, mail carriers at the post office). */
  private atBoard(session: Session, job: JobId): boolean {
    return this.lobby.layout.stations.some(
      (board) =>
        board.id === JOB_BOARDS[job].station &&
        session.level === 0 &&
        Math.hypot(session.x - board.x, session.z - board.z) <=
          board.interactRadius + SERVER_CONFIG.moveTolerance,
    );
  }

  // ---------------------------------------------------------------- guests coming and going

  tick(now: number): void {
    const dt = this.lastTick ? (now - this.lastTick) / 1000 : 0;
    this.lastTick = now;
    this.drive(dt, now);
    // Mail carriers and movers on their way back: the shift ends at the post office.
    for (const [id, shift] of this.shifts) {
      const spot = TRUCK_HOMES[shift.job];
      if (!shift.returning || !spot) continue;
      const s = this.lobby.members.get(id);
      if (!s) continue;
      const truck = shift.truckId ? this.lot.cars.get(shift.truckId) : undefined;
      const home = (p: { x: number; z: number }) =>
        Math.hypot(p.x - spot.x, p.z - spot.z) <= TRUCK_HOME_REACH;
      // The truck parked back by the post office, or (truck gone) you on foot at the board.
      if (truck ? home(truck) : !s.carId && this.atBoard(s, shift.job)) this.endShift(s, shift);
    }
    const valets = this.valets().length;
    if (valets === 0) {
      // Nobody minding the desk: after a while, the guests take their cars home.
      this.emptySince ??= now;
      if (this.guests.size && now - this.emptySince > EMPTY_DESK_MS) this.clear();
      return;
    }
    this.emptySince = null;
    if (now >= this.nextArrivalAt) {
      this.nextArrivalAt = now + valetGap('park', valets, random());
      this.arrive(now, valets);
    }
    if (now >= this.nextCallAt) {
      this.nextCallAt = now + valetGap('fetch', valets, random());
      this.call(now, valets);
    }
  }

  /** Cars driving themselves in or away. */
  private drive(dt: number, now: number): void {
    for (const g of [...this.guests.values()]) {
      if (!g.route) continue;
      const car = this.lot.cars.get(g.carId);
      if (!car) {
        this.guests.delete(g.carId);
        continue;
      }
      g.travelled += VALET_GUEST_SPEED * dt;
      const at = alongRoute(g.route, g.travelled);
      this.lot.moveCar(car, at);
      if (!at.done) continue;
      g.route = null;
      if (g.phase === 'arriving') {
        // Pulled up at the doors: out they get, keys in hand.
        g.phase = 'waiting';
        g.since = now;
        car.guest = { look: g.look, where: 'car' };
        this.lot.changed(car);
        this.sendDesk();
      } else {
        this.guests.delete(g.carId);
        this.lot.remove(car);
      }
    }
  }

  /** A guest drives in, if there's room at the doors and in the lot. */
  private arrive(now: number, valets: number): void {
    const list = [...this.guests.values()];
    const coming = list.filter((g) => g.phase === 'arriving' || g.phase === 'waiting').length;
    const toPark = list.filter((g) => ['arriving', 'waiting', 'parking'].includes(g.phase)).length;
    if (list.some((g) => g.phase === 'arriving')) return; // one at a time up the drive
    if (coming >= valets + 1 || this.freeBays().length <= toPark) return;
    const guest = VALET_GUEST_CARS[randomInt(VALET_GUEST_CARS.length)]!;
    const length = CAR_MODELS[guest.model].length;
    // The far spot if the way there is clear (the route passes the near one), else the near one.
    const [near, far] = VALET_CURBS as [Pose, Pose];
    const curb = this.lot.clear(near, length) ? (this.lot.clear(far, length) ? far : near) : null;
    if (!curb) return;
    const route = arrivalRoute(curb);
    // At the wheel as they drive in, for everyone to see.
    const look = randomLook(random);
    const car = this.lot.spawnGuest(guest.model, guest.color, route[0]!, {
      look,
      where: 'driving',
    });
    if (!car) return;
    this.guests.set(car.id, {
      carId: car.id,
      look,
      phase: 'arriving',
      since: now,
      valet: null,
      dents: 0,
      route,
      travelled: 0,
    });
  }

  /** A guest comes out for their car. */
  private call(now: number, valets: number): void {
    const parked = [...this.guests.values()].filter((g) => g.phase === 'parked');
    const asked = [...this.guests.values()].filter(
      (g) => g.phase === 'called' || g.phase === 'fetching',
    ).length;
    if (parked.length === 0 || asked >= valets) return;
    const g = parked[randomInt(parked.length)]!;
    const car = this.lot.cars.get(g.carId);
    if (!car) return;
    g.phase = 'called';
    g.since = now;
    car.guest = { look: g.look, where: 'stand' };
    this.lot.changed(car);
    if (this.freeBays().length === 0)
      this.nextCallAt = Math.min(this.nextCallAt, now + FULL_LOT_CALL_MS);
    this.sendDesk();
  }

  /** Bays with nothing parked in them. */
  private freeBays(): ValetBay[] {
    // Sized for the longest car a guest drives (work trucks never come to the valet).
    const longest = Math.max(...CAR_MODEL_IDS.map((id) => CAR_MODELS[id].length));
    return VALET_BAYS.filter((b) => this.lot.clear(b, longest));
  }

  /** Everyone's gone: the guests' cars go too. */
  private clear(): void {
    for (const g of this.guests.values()) {
      const car = this.lot.cars.get(g.carId);
      if (car) this.lot.remove(car);
    }
    this.guests.clear();
  }

  // ---------------------------------------------------------------- the valets' work

  /** At a guest's car by the doors: take their keys (they head inside). */
  takeKeys(session: Session, carId: string): void {
    const g = this.guests.get(carId);
    const car = this.lot.cars.get(carId);
    if (!this.shifts.has(session.id) || this.shifts.get(session.id)!.job !== 'valet')
      return this.host.fail(session, 'illegal_action', 'Only a valet can take the keys');
    if (!g || !car || g.phase !== 'waiting')
      return this.host.fail(session, 'illegal_action', 'Someone’s already got those keys');
    if (session.level !== 0 || Math.hypot(session.x - car.x, session.z - car.z) > CAR_REACH + 2)
      return this.host.fail(session, 'too_far', 'Walk up to the guest');
    g.phase = 'parking';
    g.valet = session.id;
    car.ownerId = session.id;
    car.guest = null;
    this.lot.changed(car);
    this.sendDesk();
  }

  /**
   * May this player get behind the wheel of a guest's car? The valet with its keys may; so
   * may any valet if the keys are free (a guest wants it back, or a valet left it half-parked),
   * and then the job's theirs.
   */
  claimToDrive(session: Session, car: Car): boolean {
    const g = this.guests.get(car.id);
    if (!g) return false;
    if (g.valet === session.id) return true;
    if (g.valet !== null || this.shifts.get(session.id)?.job !== 'valet') return false;
    if (g.phase !== 'parking' && g.phase !== 'called') return false;
    g.valet = session.id;
    if (g.phase === 'called') g.phase = 'fetching';
    car.ownerId = session.id;
    this.lot.changed(car);
    this.sendDesk();
    return true;
  }

  /** Got out of a car: if it's one you're parking or fetching and it's where it should be, it's done. */
  leftCar(session: Session, car: Car): void {
    const g = this.guests.get(car.id);
    if (!g || g.valet !== session.id) return;
    if (g.phase === 'parking') {
      if (!bayAt(car))
        return this.host.fail(
          session,
          'illegal_action',
          'Park it straight in a bay in the valet lot',
        );
      this.pay(session, 'park', g);
      g.phase = 'parked';
    } else if (g.phase === 'fetching') {
      if (!atValetPickup(car))
        return this.host.fail(
          session,
          'illegal_action',
          'Leave it in the valet pick-up across Main Street, facing east',
        );
      this.pay(session, 'fetch', g);
      // The guest gets in and drives off.
      g.phase = 'departing';
      g.route = departureRoute(car);
      g.travelled = 0;
      car.guest = { look: g.look, where: 'driving' };
    } else return;
    g.valet = null;
    g.dents = 0;
    car.ownerId = null;
    this.lot.changed(car);
    this.sendDesk();
  }

  /** A crash in a guest's car: a dent they'll notice. In the moving truck, with things in the back: something breaks. */
  crashed(session: Session, car: Car): void {
    const shift = this.shifts.get(session.id);
    if (shift?.move && car.id === shift.truckId && shift.move.truck.length) {
      shift.move.breaks++;
      this.sendJob(session);
      return;
    }
    const g = this.guests.get(car.id);
    if (!g || g.valet !== session.id) return;
    g.dents++;
    this.sendDesk();
  }

  private pay(session: Session, kind: ValetTaskKind, g: Guest): void {
    const fee = VALET_FEE[kind];
    const tip = valetTip(kind, this.host.now() - g.since, g.dents);
    const shift = this.shifts.get(session.id);
    const last = !!shift && shift.done + 1 >= SHIFT_WORK[shift.job];
    this.payOut(session, shift, fee, tip, undefined, last);
    if (shift && last) this.endShift(session, shift);
    else this.sendJob(session);
  }

  /** Cash for a piece of work: into your pocket, the ledger and the shift's tally. */
  private payOut(
    session: Session,
    shift: Shift | undefined,
    fee: number,
    tip: number,
    roundDone?: boolean,
    shiftDone?: boolean,
  ): void {
    session.account.cash += fee + tip;
    this.host.log(session, 'job', fee + tip);
    if (shift) {
      shift.earned += fee + tip;
      shift.done++;
    }
    session.send({
      type: 'jobPaid',
      fee,
      tip,
      ...(roundDone ? { roundDone } : {}),
      ...(shiftDone ? { shiftDone } : {}),
    });
  }

  // ---------------------------------------------------------------- the mail

  /** A fresh round of letters, its par timed from where you are. */
  private newRound(shift: Shift, from: { x: number; z: number }, now: number, not?: string): void {
    const left = pickRound(randomInt, undefined, not);
    const stops = left.map((id) => mailboxFor(id)!);
    shift.round = { left, total: left.length, since: now, parMs: mailPar(from, stops) };
  }

  /** At a mailbox on your round: post its letter. The round's last one pays the bonus too. */
  deliverMail(session: Session, houseId: string): void {
    const shift = this.shifts.get(session.id);
    const round = shift?.job === 'mail' ? shift.round : undefined;
    if (!shift || !round)
      return this.host.fail(session, 'illegal_action', 'Only a mail carrier can post letters');
    const box = mailboxFor(houseId);
    if (!box || !round.left.includes(houseId))
      return this.host.fail(session, 'illegal_action', 'You’ve no letter for that house');
    // On foot at the mailbox, or at the wheel of your truck pulled up beside it.
    const truck = session.carId ? this.lot.cars.get(session.carId) : undefined;
    if (session.carId && (!truck || truck.id !== shift.truckId))
      return this.host.fail(session, 'illegal_action', 'Get out of the car first');
    const close = truck
      ? canTossMail(houseId, truck)
      : Math.hypot(session.x - box.x, session.z - box.z) <=
        MAILBOX_REACH + SERVER_CONFIG.moveTolerance;
    if (session.level !== 0 || !close)
      return this.host.fail(
        session,
        'too_far',
        truck ? 'Pull up to the curb by the house' : 'Walk up to the mailbox',
      );
    round.left = round.left.filter((id) => id !== houseId);
    const now = this.host.now();
    const done = round.left.length === 0;
    const bonus = done ? mailBonus(now - round.since, round.parMs) : 0;
    const last = shift.done + 1 >= SHIFT_WORK.mail;
    this.payOut(session, shift, MAIL_FEE, bonus, done, last);
    if (last) {
      // Bag empty: drive the truck back to the post office (on foot, just go back there).
      shift.returning = true;
      round.left = [];
    } else if (done) this.newRound(shift, box, now, houseId);
    this.sendJob(session);
  }

  // ---------------------------------------------------------------- moving

  /** A new family to move, its par timed from where the truck is. */
  private newMove(shift: Shift, from: { x: number; z: number }, now: number, not?: string): void {
    const m = pickMove(randomInt, not);
    const a = HOUSES.find((h) => h.id === m.from)!;
    const b = HOUSES.find((h) => h.id === m.to)!;
    shift.move = {
      family: m.family,
      from: m.from,
      to: m.to,
      pile: m.items,
      truck: [],
      delivered: [],
      carrying: null,
      carriedFrom: null,
      breaks: 0,
      since: now,
      parMs: movePar(from, a, b, m.items.length),
    };
  }

  /** Carrying something for a move (arms full: no getting in a car). */
  carrying(session: Session): boolean {
    return !!this.shifts.get(session.id)?.move?.carrying;
  }

  /** The mover's truck, parked (nobody at the wheel) within reach of a house. */
  private truckBy(shift: Shift, houseId: string): Car | undefined {
    const truck = shift.truckId ? this.lot.cars.get(shift.truckId) : undefined;
    const house = HOUSES.find((h) => h.id === houseId);
    if (!truck || !house || truck.driver) return undefined;
    return Math.hypot(truck.x - house.door.x, truck.z - house.door.z) <= MOVE_TRUCK_NEAR
      ? truck
      : undefined;
  }

  private near(session: Session, p: { x: number; z: number }): boolean {
    return (
      session.level === 0 &&
      !session.carId &&
      Math.hypot(session.x - p.x, session.z - p.z) <= MOVE_REACH + SERVER_CONFIG.moveTolerance
    );
  }

  /** Pick up the next thing: from the pile at the old house, or from the truck at the new one. */
  moveTake(session: Session): void {
    const shift = this.shifts.get(session.id);
    const m = shift?.move;
    if (!shift || !m) return this.host.fail(session, 'illegal_action', 'Only a mover can do that');
    if (m.carrying) return this.host.fail(session, 'illegal_action', 'Your arms are full');
    const from = HOUSES.find((h) => h.id === m.from)!;
    let item: MoveItem | undefined;
    if (m.pile.length && this.near(session, moveSpot(from))) {
      if (!this.truckBy(shift, m.from))
        return this.host.fail(session, 'illegal_action', 'Park the truck by the house first');
      item = m.pile.shift();
      m.carriedFrom = 'pile';
    } else if (!m.pile.length && m.truck.length) {
      const truck = this.truckBy(shift, m.to);
      if (!truck)
        return this.host.fail(
          session,
          'illegal_action',
          'Unload at their new house: park the truck there',
        );
      if (!this.near(session, truckDoors(truck)))
        return this.host.fail(session, 'too_far', 'Go round to the truck’s back doors');
      item = m.truck.shift();
      m.carriedFrom = 'truck';
    } else return this.host.fail(session, 'too_far', 'Nothing to pick up here');
    m.carrying = item ?? null;
    this.lobby.broadcast({ type: 'carrying', playerId: session.id, item: m.carrying });
    this.sendJob(session);
  }

  /** Put down what you're carrying: in the truck (loading), or at the new front door. */
  movePut(session: Session): void {
    const shift = this.shifts.get(session.id);
    const m = shift?.move;
    if (!shift || !m?.carrying)
      return this.host.fail(session, 'illegal_action', 'You’re not carrying anything');
    if (m.carriedFrom === 'pile') {
      // Loading: into the back of the truck, parked by the old house.
      const truck = this.truckBy(shift, m.from);
      if (!truck || !this.near(session, truckDoors(truck)))
        return this.host.fail(session, 'too_far', 'Take it to the truck’s back doors');
      m.truck.push(m.carrying);
    } else {
      // Unloading: in at the new front door.
      if (!this.near(session, moveSpot(HOUSES.find((h) => h.id === m.to)!)))
        return this.host.fail(session, 'too_far', 'Carry it to their new front door');
      m.delivered.push(m.carrying);
    }
    m.carriedFrom = null;
    m.carrying = null;
    this.lobby.broadcast({ type: 'carrying', playerId: session.id, item: null });
    if (!m.pile.length && !m.truck.length) return this.finishMove(session, shift);
    this.sendJob(session);
  }

  /** Everything's in the new house: paid, and on to the next family (or back to the depot). */
  private finishMove(session: Session, shift: Shift): void {
    const m = shift.move!;
    const now = this.host.now();
    const fee = MOVE_ITEM_FEE * m.delivered.length;
    const bonus = moveBonus(now - m.since, m.parMs, m.breaks);
    const last = shift.done + 1 >= SHIFT_WORK.moving;
    this.payOut(session, shift, fee, bonus, true, last);
    if (last) {
      shift.returning = true;
      delete shift.move;
    } else {
      const to = HOUSES.find((h) => h.id === m.to)!;
      this.newMove(shift, to, now, m.to);
    }
    this.sendJob(session);
  }

  // ---------------------------------------------------------------- telling the valets

  private sendJob(session: Session): void {
    const shift = this.shifts.get(session.id);
    const round = shift?.round;
    const job: JobView | null = shift
      ? {
          job: shift.job,
          earned: shift.earned,
          done: shift.done,
          goal: SHIFT_WORK[shift.job],
          ...(shift.returning && { returning: true }),
          ...(shift.truckId && { truckId: shift.truckId }),
          ...(shift.move && {
            moving: {
              family: shift.move.family,
              from: shift.move.from,
              to: shift.move.to,
              pile: [...shift.move.pile],
              truck: [...shift.move.truck],
              delivered: [...shift.move.delivered],
              carrying: shift.move.carrying,
              carriedFrom: shift.move.carriedFrom,
              breaks: shift.move.breaks,
              parMs: shift.move.parMs,
              elapsedMs: this.host.now() - shift.move.since,
            },
          }),
          ...(round && {
            mail: {
              left: [...round.left],
              total: round.total,
              parMs: round.parMs,
              elapsedMs: this.host.now() - round.since,
            },
          }),
        }
      : null;
    session.send({ type: 'job', job });
  }

  /** The cars that need a valet, oldest first. */
  desk(): ValetTask[] {
    const now = this.host.now();
    const free = this.freeBays();
    const tasks: ValetTask[] = [];
    for (const g of [...this.guests.values()].sort((a, b) => a.since - b.since)) {
      const kind: ValetTaskKind | null =
        g.phase === 'waiting' || g.phase === 'parking'
          ? 'park'
          : g.phase === 'called' || g.phase === 'fetching'
            ? 'fetch'
            : null;
      const car = this.lot.cars.get(g.carId);
      if (!kind || !car) continue;
      tasks.push({
        kind,
        carId: g.carId,
        model: car.model,
        color: car.color,
        bay: kind === 'fetch' ? (bayAt(car)?.number ?? 0) : (free[0]?.number ?? 0),
        waitedMs: now - g.since,
        dents: g.dents,
        valetId: g.valet,
        valetName: g.valet ? (this.lobby.members.get(g.valet)?.name ?? null) : null,
      });
    }
    return tasks;
  }

  private sendDesk(): void {
    const tasks = this.desk();
    for (const v of this.valets()) v.send({ type: 'valetDesk', tasks });
  }
}

/** Rests are per player (their account, if they have one) and per job. */
function restKey(session: Session, job: JobId): string {
  return `${session.account.id ?? session.id}:${job}`;
}
