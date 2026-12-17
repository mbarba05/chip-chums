/**
 * Shifts at work in one lobby. Pick a job at the job board; the server hands
 * out the work, checks it was done, and pays cash for it.
 *
 * Valet (the first job): a guest's car pulls up at the curb by the valet
 * stand, and only you can drive it. Park it in a bay in the valet lot and
 * you're paid the fee and a tip. Once you've a car or two parked, a guest
 * may want theirs back: bring it round to the curb. Tips shrink the longer
 * the guest waits, and with every dent (a crash at speed) in their car.
 *
 * Where the car ends up is all the server checks: driving there is already
 * checked like any other driving (on the road, no faster than the car goes).
 */
import {
  CAR_MODELS,
  JOBS,
  VALET_BAYS,
  VALET_CURBS,
  VALET_FEE,
  VALET_GUEST_CARS,
  atValetCurb,
  bayAt,
  valetTip,
  type ErrorCode,
  type JobId,
  type JobView,
  type ValetBay,
  type ValetTaskKind,
} from '@chip-chums/shared';
import type { LedgerKind } from '../accounts/types';
import type { Car, CarLot } from '../cars/carLot';
import { SERVER_CONFIG } from '../config';
import type { Lobby } from '../lobby';
import { randomInt } from '../random';
import type { Session } from '../session';

export interface JobHost {
  now(): number;
  fail(session: Session, code: ErrorCode, message: string): void;
  log(session: Session, kind: LedgerKind, cashDelta: number): void;
}

interface Task {
  kind: ValetTaskKind;
  carId: string;
  /** The bay to park in (a suggestion: any free bay will do), or the bay it's fetched from. */
  bay: number;
  startedAt: number;
  dents: number;
}

interface Shift {
  job: JobId;
  earned: number;
  done: number;
  task: Task | null;
  /** When the next guest turns up (no task till then). */
  nextAt: number;
}

/** A breather between cars (ms). */
const BETWEEN_CARS_MS = 2500;
/** Try again this soon when the curb or the lot is full (ms). */
const RETRY_MS = 2000;
/** With this many of your cars parked, the next guest always wants theirs back. */
const LOT_FULL_FOR_YOU = 3;
/** The chance a guest is leaving (wants a car back) when you've one parked. */
const FETCH_CHANCE = 0.4;

export class JobCenter {
  private readonly shifts = new Map<string, Shift>();

  constructor(
    private readonly lobby: Lobby,
    private readonly lot: CarLot,
    private readonly host: JobHost,
  ) {}

  /** Clocked on (for tests and the NPCs, who never work). */
  shiftOf(session: Session): Readonly<Shift> | undefined {
    return this.shifts.get(session.id);
  }

  // ---------------------------------------------------------------- clocking on and off

  start(session: Session, job: JobId): void {
    if (session.isNpc) return;
    if (session.carId) return this.host.fail(session, 'illegal_action', 'Park the car first');
    if (!this.atBoard(session))
      return this.host.fail(session, 'too_far', 'Walk up to the job board first');
    const current = this.shifts.get(session.id);
    if (current?.job === job)
      return this.host.fail(
        session,
        'illegal_action',
        `You’re already working as a ${JOBS[job].name}`,
      );
    if (current) this.end(session);
    this.shifts.set(session.id, { job, earned: 0, done: 0, task: null, nextAt: this.host.now() });
    this.send(session);
  }

  quit(session: Session): void {
    if (!this.shifts.has(session.id))
      return this.host.fail(session, 'illegal_action', 'You’re not working');
    this.end(session);
    session.send({ type: 'job', job: null });
  }

  /** Left the lobby: the shift ends (the car lot takes their guests' cars away). */
  leave(session: Session): void {
    this.shifts.delete(session.id);
  }

  /** End a shift: the guests' cars you were looking after are handed to someone else. */
  private end(session: Session): void {
    this.shifts.delete(session.id);
    for (const car of [...this.lot.cars.values()])
      if (car.kind === 'valet' && car.ownerId === session.id) this.lot.remove(car);
  }

  private atBoard(session: Session): boolean {
    const board = this.lobby.layout.stations.find((s) => s.kind === 'jobs');
    return (
      !!board &&
      session.level === 0 &&
      Math.hypot(session.x - board.x, session.z - board.z) <=
        board.interactRadius + SERVER_CONFIG.moveTolerance
    );
  }

  // ---------------------------------------------------------------- the work

  tick(now: number): void {
    for (const [id, shift] of this.shifts) {
      if (shift.task || now < shift.nextAt) continue;
      const session = this.lobby.members.get(id);
      if (!session) {
        this.shifts.delete(id);
        continue;
      }
      shift.task = this.nextTask(session, now);
      if (shift.task) this.send(session);
      else shift.nextAt = now + RETRY_MS;
    }
  }

  /** A guest arriving (a car at the curb to park), or leaving (a parked car to bring round). */
  private nextTask(worker: Session, now: number): Task | null {
    const parked = this.parkedBy(worker);
    const free = this.freeBays();
    const fetch =
      parked.length > 0 &&
      (parked.length >= LOT_FULL_FOR_YOU ||
        free.length === 0 ||
        randomInt(100) < FETCH_CHANCE * 100);
    if (fetch) {
      const { car, bay } = parked[randomInt(parked.length)]!;
      return { kind: 'fetch', carId: car.id, bay: bay.number, startedAt: now, dents: 0 };
    }
    if (free.length === 0) return null;
    const guest = VALET_GUEST_CARS[randomInt(VALET_GUEST_CARS.length)]!;
    for (const curb of VALET_CURBS) {
      const car = this.lot.spawnGuest(worker, guest.model, guest.color, curb);
      if (car)
        return { kind: 'park', carId: car.id, bay: free[0]!.number, startedAt: now, dents: 0 };
    }
    return null;
  }

  /** This valet's cars sitting in bays (not the one they're working on). */
  private parkedBy(worker: Session): Array<{ car: Car; bay: ValetBay }> {
    const busy = this.shifts.get(worker.id)?.task?.carId;
    const out: Array<{ car: Car; bay: ValetBay }> = [];
    for (const car of this.lot.cars.values()) {
      if (car.kind !== 'valet' || car.ownerId !== worker.id || car.driver || car.id === busy)
        continue;
      const bay = bayAt(car);
      if (bay) out.push({ car, bay });
    }
    return out;
  }

  /** Bays with nothing parked in them that no valet is on the way to. */
  private freeBays(): ValetBay[] {
    const promised = new Set<number>();
    for (const s of this.shifts.values()) if (s.task?.kind === 'park') promised.add(s.task.bay);
    const longest = Math.max(...Object.values(CAR_MODELS).map((m) => m.length));
    return VALET_BAYS.filter((b) => !promised.has(b.number) && this.lot.clear(b, longest));
  }

  /** Got out of a car: if it's the job's car and it's where it should be, that's a car done. */
  leftCar(session: Session, car: Car): void {
    const shift = this.shifts.get(session.id);
    const task = shift?.task;
    if (!shift || !task || task.carId !== car.id) return;
    if (task.kind === 'park') {
      const bay = bayAt(car);
      if (!bay)
        return this.host.fail(
          session,
          'illegal_action',
          'Park it straight in a bay in the valet lot',
        );
      return this.pay(session, shift, task);
    }
    if (!atValetCurb(car))
      return this.host.fail(session, 'illegal_action', 'Bring it to the curb by the valet stand');
    this.pay(session, shift, task);
    // The guest gets in and drives off.
    this.lot.remove(car);
  }

  /** A crash in the job's car: a dent the guest will notice. */
  crashed(session: Session, car: Car): void {
    const task = this.shifts.get(session.id)?.task;
    if (!task || task.carId !== car.id) return;
    task.dents++;
    this.send(session);
  }

  private pay(session: Session, shift: Shift, task: Task): void {
    const now = this.host.now();
    const fee = VALET_FEE[task.kind];
    const tip = valetTip(task.kind, now - task.startedAt, task.dents);
    session.account.cash += fee + tip;
    this.host.log(session, 'job', fee + tip);
    shift.earned += fee + tip;
    shift.done++;
    shift.task = null;
    shift.nextAt = now + BETWEEN_CARS_MS;
    session.send({ type: 'jobPaid', fee, tip });
    this.send(session);
  }

  // ---------------------------------------------------------------- telling the worker

  view(session: Session): JobView | null {
    const shift = this.shifts.get(session.id);
    if (!shift) return null;
    const task = shift.task;
    const car = task && this.lot.cars.get(task.carId);
    return {
      job: shift.job,
      earned: shift.earned,
      done: shift.done,
      task:
        task && car
          ? {
              kind: task.kind,
              carId: task.carId,
              model: car.model,
              color: car.color,
              bay: task.bay,
              waitedMs: this.host.now() - task.startedAt,
              dents: task.dents,
            }
          : null,
    };
  }

  private send(session: Session): void {
    session.send({ type: 'job', job: this.view(session) });
  }
}
