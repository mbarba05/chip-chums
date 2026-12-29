/**
 * The cars in one lobby: the ones parked along the street (anyone can try to
 * steal them), and players' own cars from the dealership, parked outside while
 * their owner is here.
 *
 * The client drives its own car and sends the pose; this checks it the way
 * walking is checked (on the road, no faster than that car can go). Stealing
 * is two mini-games played on the client: the server times each one, so a
 * "win" faster than anyone could manage (or after the time ran out) sets the
 * alarm off instead.
 */
import {
  ALARM_COOLDOWN_MS,
  BOOST,
  SPIN_SAFE_SECONDS,
  SPIN_SECONDS,
  CAR_MODELS,
  CAR_REACH,
  MAX_GARAGE,
  carResale,
  MOD_SHOP_REACH,
  MOD_SHOP_SPOT,
  PARKING_SPOTS,
  STOLEN_CAR_KEEP_MS,
  STOLEN_CAR_RETURN_MS,
  STREET_CARS,
  SPEEDWAY,
  HOME_CARS,
  TRACK_IDS,
  THEFT_MAX_MS,
  THEFT_MIN_MS,
  carHull,
  carWork,
  dented,
  sideFacing,
  type CarDents,
  type CarSide,
  exitSpots,
  hitsObstacle,
  isWalkable,
  onRoad,
  modsOf,
  platesPrice,
  sameLook,
  tunedModel,
  type CarModelId,
  type CarMods,
  type ValetGuestView,
  type CarSnapshot,
  type ClientMessage,
  type ErrorCode,
  type OwnedCar,
  type TheftStage,
  type TrackId,
} from '@chip-chums/shared';
import { Missions } from '../missions';
import type { LedgerKind } from '../accounts/types';
import { SERVER_CONFIG } from '../config';
import type { Lobby } from '../lobby';
import { randomHex } from '../random';
import type { Session } from '../session';
import { JobCenter } from '../jobs/jobCenter';
import { BUMP_REACH, Raceway } from './raceway';
import { Police } from './police';
import { Traffic } from './traffic';

interface Pose {
  x: number;
  z: number;
  rotY: number;
}

export interface Car extends Pose, CarMods {
  id: string;
  model: CarModelId;
  color: string;
  kind: 'street' | 'owned' | 'valet' | 'work' | 'police' | 'traffic';
  /** A police car after somebody. */
  siren?: boolean;
  /** Where a street car lives, and goes back to after being stolen. */
  home: Pose;
  ownerAccountId: string | null;
  ownerName: string | null;
  ownerId: string | null;
  driver: string | null;
  hotwiredBy: string | null;
  theft: { sessionId: string; stage: TheftStage; startedAt: number } | null;
  /** Server time it was last driven or left (for sending stolen cars home). */
  idleSince: number;
  lastDriveAt: number;
  lastHonkAt: number;
  /** The horn's held down right now. */
  honking?: boolean;
  lastCrashAt?: number;
  /** When it last hit another car's corner, and when it was last spun out itself. */
  dents?: CarDents;
  /** There's a crate of cheese strapped to it. */
  cargo?: boolean;
  lastBumpAt?: number;
  spunAt?: number;
  /** A valet guest's car: the guest beside it, or waiting at the stand for it. */
  guest?: ValetGuestView | null;
}

export interface CarLotHost {
  now(): number;
  fail(session: Session, code: ErrorCode, message: string): void;
  /** Write a cash change to the account's ledger. */
  log(session: Session, kind: LedgerKind, cashDelta: number): void;
  /** Save a racer's finishing time, and read a track's board (see Raceway). */
  recordTime(session: Session, track: TrackId, ms: number): void;
  bests(track: TrackId, limit: number): Array<{ name: string; ms: number }>;
  /** Take health off someone. True if that was the last of it. */
  hurt(session: Session, amount: number): boolean;
  /** Busted: out of any boat they're in, and onto the sand. */
  ashore(session: Session): void;
}

type CarMessage = Extract<
  ClientMessage,
  {
    type:
      | 'enterCar'
      | 'exitCar'
      | 'drive'
      | 'honk'
      | 'carCrash'
      | 'carBump'
      | 'stealCar'
      | 'theftResult'
      | 'buyCar'
      | 'useCar'
      | 'sellCar'
      | 'carPlates'
      | 'carWork'
      | 'joinRace'
      | 'joinCup'
      | 'joinTrial'
      | 'leaveRace'
      | 'startJob'
      | 'quitJob'
      | 'startMission'
      | 'quitMission'
      | 'vault'
      | 'takeKeys'
      | 'deliverMail'
      | 'moveTake'
      | 'movePut';
  }
>;

/** Clear space to leave round someone put down near a car (the client keeps walkers this far off). */
const STANDING_ROOM = 0.4;

export class CarLot {
  readonly cars = new Map<string, Car>();
  private readonly moved = new Set<string>();
  /** Street cars someone kept, waiting for their spot to be clear to turn up in it again. */
  private away: Car[] = [];
  /** "session:car" → when that player may try that car again after an alarm. */
  private readonly cooldowns = new Map<string, number>();
  /** Races at the speedway. */
  readonly raceway: Raceway;
  /** Whoever's wanted, and the police cars after them. */
  readonly police: Police;
  /** Townsfolk out for a drive. */
  readonly traffic: Traffic;
  /** Shifts at work (valets drive guests' cars, so jobs live with the cars). */
  readonly jobs: JobCenter;
  /** Work for Slick (it's all cars and police, so it lives here too). */
  readonly missions: Missions;

  constructor(
    private readonly lobby: Lobby,
    private readonly host: CarLotHost,
  ) {
    this.raceway = new Raceway({
      now: () => host.now(),
      broadcast: (m) => lobby.broadcast(m),
      fail: (s, code, message) => host.fail(s, code, message),
      place: (session, pose) => this.place(session, pose),
      session: (id) => lobby.members.get(id),
      log: (session, kind, cashDelta) => host.log(session, kind, cashDelta),
      recordTime: (session, track, ms) => host.recordTime(session, track, ms),
      bests: (track, limit) => host.bests(track, limit),
    });
    this.police = new Police(lobby, {
      now: () => host.now(),
      cars: () => this.cars.values(),
      spawn: (pose) => this.spawnPolice(pose),
      move: (car, pose) => this.moveCar(car, pose),
      remove: (car) => this.remove(car),
      changed: (car) => this.update(car),
      arrest: (session, fine) => this.arrest(session, fine),
      hurt: (session, amount) => host.hurt(session, amount),
      ram: (by, car, turn) => {
        const t = host.now();
        if (t - (car.spunAt ?? -Infinity) < (SPIN_SECONDS + SPIN_SAFE_SECONDS) * 1000) return false;
        car.spunAt = t;
        this.dent(car, sideFacing(car, by), 0.4);
        this.dent(by, 'front', 0.2);
        lobby.broadcast({ type: 'spunOut', carId: car.id, turn });
        lobby.broadcast({ type: 'carCrashed', carId: by.id });
        return true;
      },
    });
    this.traffic = new Traffic(lobby, {
      now: () => host.now(),
      cars: () => this.cars.values(),
      officers: () => this.police.officers(),
      spawn: (model, color, pose) => this.spawnTraffic(model, color, pose),
      move: (car, pose) => this.moveCar(car, pose),
      remove: (car) => this.remove(car),
    });
    this.jobs = new JobCenter(lobby, this, host);
    this.missions = new Missions(lobby, this, host);
    const now = host.now();
    for (const c of [...STREET_CARS, ...HOME_CARS]) {
      const home = { x: c.x, z: c.z, rotY: c.rotY };
      this.cars.set(c.id, {
        ...home,
        id: c.id,
        model: c.model,
        color: c.color,
        kind: 'street',
        home,
        ownerAccountId: null,
        ownerName: null,
        ownerId: null,
        driver: null,
        hotwiredBy: null,
        theft: null,
        idleSince: now,
        lastDriveAt: now,
        lastHonkAt: 0,
      });
    }
  }

  static snapshot(car: Car): CarSnapshot {
    const round = (n: number) => Math.round(n * 100) / 100;
    return {
      id: car.id,
      model: car.model,
      color: car.color,
      x: round(car.x),
      z: round(car.z),
      rotY: round(car.rotY),
      kind: car.kind,
      ownerName: car.ownerName,
      ownerId: car.ownerId,
      driver: car.driver,
      hotwiredBy: car.hotwiredBy,
      breakIn: car.theft !== null,
      ...modsOf(car),
      ...(car.guest ? { guest: car.guest } : {}),
      ...(car.siren ? { siren: true } : {}),
      ...(car.dents ? { dents: car.dents } : {}),
      ...(car.cargo ? { cargo: true } : {}),
    };
  }

  private update(car: Car): void {
    this.lobby.broadcast({ type: 'carUpdate', car: CarLot.snapshot(car) });
  }

  /** A knock on one side of a car. */
  private dent(car: Car, side: CarSide, hard: number): void {
    if (car.cargo) this.missions.bumped(car, hard);
    const next = dented(car.dents, side, hard);
    if (car.dents && String(next) === String(car.dents)) return;
    car.dents = next;
    this.update(car);
  }

  /** Something about a car changed (who has its keys, its guest): tell everyone. */
  changed(car: Car): void {
    this.update(car);
  }

  /** A car driving itself (a valet guest's): moved like a driven one. */
  moveCar(car: Car, pose: Pose): void {
    car.x = pose.x;
    car.z = pose.z;
    car.rotY = pose.rotY;
    this.moved.add(car.id);
  }

  /** Out of whatever car they're in, if there's room to open the door (no job is done by it). */
  eject(session: Session): void {
    const car = this.drivenBy(session);
    if (car) this.unseat(session, car, true);
  }

  /** The car this player is driving, if any. */
  drivenBy(session: Session): Car | undefined {
    return session.carId ? this.cars.get(session.carId) : undefined;
  }

  // ---------------------------------------------------------------- arriving and leaving

  /** A player arrived: show them the cars, and park their own car outside. */
  join(session: Session): void {
    if (session.isNpc) return;
    const { garage } = session.account;
    const active = garage.cars.find((c) => c.id === garage.active);
    if (active) this.parkOwned(session, active);
    session.send({ type: 'cars', cars: [...this.cars.values()].map((c) => CarLot.snapshot(c)) });
    for (const track of TRACK_IDS)
      session.send({ type: 'raceRecords', track, records: this.raceway.records(track) });
    for (const { track, race } of this.raceway.views()) session.send({ type: 'race', track, race });
    session.send({ type: 'cupsWon', won: session.account.stats.cupsWon ?? 0 });
    session.send({ type: 'trialBests', bests: session.account.stats.trials ?? {} });
    if (session.account.id) session.send({ type: 'garage', garage });
    this.missions.join(session);
  }

  /** A player left: get them out of any car, and take their own car home with them. */
  leave(session: Session): void {
    this.missions.leave(session);
    this.police.clear(session.id);
    this.raceway.leave(session);
    this.jobs.leave(session);
    const driving = this.drivenBy(session);
    if (driving) {
      this.hornOff(driving);
      driving.driver = null;
      driving.idleSince = this.host.now();
      this.update(driving);
    }
    session.carId = null;
    for (const car of [...this.cars.values()]) {
      if (car.theft?.sessionId === session.id) {
        car.theft = null;
        this.update(car);
      }
      if (car.hotwiredBy === session.id) car.hotwiredBy = null;
      // Your own car goes home with you (a guest's you were driving goes back to the valet desk).
      if (car.kind === 'owned' && car.ownerId === session.id) this.remove(car);
    }
  }

  /** Take a car away (getting its driver out first: they're left standing where it was). */
  remove(car: Car): void {
    const driver = car.driver ? this.lobby.members.get(car.driver) : undefined;
    if (driver && driver.carId === car.id) {
      if (this.unseat(driver, car, true)) {
        this.raceway.leave(driver);
        driver.carId = null;
      }
    }
    this.cars.delete(car.id);
    this.moved.delete(car.id);
    this.lobby.broadcast({ type: 'carGone', carId: car.id });
  }

  /** Park one of your cars outside (replacing the one you had out). */
  private parkOwned(
    session: Session,
    owned: OwnedCar,
    spots: readonly Pose[] = PARKING_SPOTS,
  ): boolean {
    for (const car of [...this.cars.values()])
      if (car.kind === 'owned' && car.ownerId === session.id) this.remove(car);
    const model = CAR_MODELS[owned.model];
    const spot = spots.find((p) => this.clear(p, model.length));
    if (!spot) return false;
    this.putOut(session, owned, spot);
    return true;
  }

  /** One of a player's own cars, out in town on a spot. */
  private putOut(session: Session, owned: OwnedCar, spot: Pose): Car {
    const now = this.host.now();
    const car: Car = {
      ...spot,
      id: `own-${owned.id}`,
      model: owned.model,
      color: owned.color,
      ...modsOf(owned),
      kind: 'owned',
      home: spot,
      ownerAccountId: session.account.id,
      ownerName: session.name,
      ownerId: session.id,
      driver: null,
      hotwiredBy: null,
      theft: null,
      idleSince: now,
      lastDriveAt: now,
      lastHonkAt: 0,
    };
    this.cars.set(car.id, car);
    this.update(car);
    return car;
  }

  /** A valet guest's car turns up (driving itself in). Null if something's in the way. */
  spawnGuest(model: CarModelId, color: string, pose: Pose, guest: ValetGuestView): Car | null {
    if (!this.clear(pose, CAR_MODELS[model].length)) return null;
    const now = this.host.now();
    const car: Car = {
      ...pose,
      id: `valet-${randomHex(4)}`,
      model,
      color,
      kind: 'valet',
      home: pose,
      ownerAccountId: null,
      ownerName: null,
      ownerId: null,
      driver: null,
      hotwiredBy: null,
      theft: null,
      idleSince: now,
      lastDriveAt: now,
      lastHonkAt: 0,
      guest,
    };
    this.cars.set(car.id, car);
    this.update(car);
    return car;
  }

  /** A car that comes with a job (the mail truck), only for this player. Null if its spot's taken. */
  spawnWork(session: Session, model: CarModelId, pose: Pose): Car | null {
    if (!this.clear(pose, CAR_MODELS[model].length)) return null;
    const now = this.host.now();
    const car: Car = {
      ...pose,
      id: `work-${randomHex(4)}`,
      model,
      color: CAR_MODELS[model].colors[0]!,
      kind: 'work',
      home: pose,
      ownerAccountId: null,
      ownerName: session.name ?? null,
      ownerId: session.id,
      driver: null,
      hotwiredBy: null,
      theft: null,
      idleSince: now,
      lastDriveAt: now,
      lastHonkAt: 0,
    };
    this.cars.set(car.id, car);
    this.update(car);
    return car;
  }

  /** A police car, out on the street with its siren on. Null if something's in the way. */
  private spawnPolice(pose: Pose): Car | null {
    if (!this.clear(pose, CAR_MODELS.policecar.length)) return null;
    const now = this.host.now();
    const id = `police-${randomHex(4)}`;
    const car: Car = {
      ...pose,
      id,
      model: 'policecar',
      color: CAR_MODELS.policecar.colors[0]!,
      kind: 'police',
      home: pose,
      ownerAccountId: null,
      ownerName: null,
      ownerId: null,
      // Somebody's at the wheel, though nobody you'd find in the lobby.
      driver: id,
      hotwiredBy: null,
      theft: null,
      idleSince: now,
      lastDriveAt: now,
      lastHonkAt: 0,
      siren: true,
    };
    this.cars.set(id, car);
    this.update(car);
    return car;
  }

  /** One of the townsfolk's cars, out for a drive. Null if something's in the way. */
  private spawnTraffic(model: CarModelId, color: string, pose: Pose): Car | null {
    if (!this.clear(pose, CAR_MODELS[model].length)) return null;
    const now = this.host.now();
    const id = `traffic-${randomHex(4)}`;
    const car: Car = {
      ...pose,
      id,
      model,
      color,
      kind: 'traffic',
      home: pose,
      ownerAccountId: null,
      ownerName: null,
      ownerId: null,
      driver: id,
      hotwiredBy: null,
      theft: null,
      idleSince: now,
      lastDriveAt: now,
      lastHonkAt: 0,
    };
    this.cars.set(id, car);
    this.update(car);
    return car;
  }

  /** Busted: out of the car, which goes back where it came from if it was stolen, and a fine. */
  private arrest(session: Session, fine: number): { fine: number; impounded: boolean } {
    const car = this.drivenBy(session);
    const impounded = car?.kind === 'street' || car?.kind === 'traffic';
    if (car && impounded) {
      this.raceway.leave(session);
      this.hornOff(car);
      car.hotwiredBy = null;
      car.theft = null;
      this.remove(car);
      this.sendHome(car);
    } else if (car) this.unseat(session, car);
    this.host.ashore(session);
    // Anything else they'd hot-wired is locked again.
    for (const c of this.cars.values()) if (c.hotwiredBy === session.id) c.hotwiredBy = null;
    const { account } = session;
    const paid = Math.min(account.cash, fine);
    if (paid > 0) {
      account.cash -= paid;
      this.host.log(session, 'fine', -paid);
    }
    this.missions.fail(session, 'You were busted');
    return { fine: paid, impounded };
  }

  /** No other car is in the way of a car this long here. */
  clear(pose: Pose, length: number, except?: string): boolean {
    const hull = carHull(pose, length);
    for (const other of this.cars.values()) {
      if (other.id === except) continue;
      const theirs = carHull(other, CAR_MODELS[other.model].length);
      if (hull.some((p) => theirs.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < p.r + q.r)))
        return false;
    }
    return true;
  }

  /** No car is in the way of someone standing here. */
  roomToStand(at: { x: number; z: number }): boolean {
    for (const car of this.cars.values())
      for (const c of carHull(car, CAR_MODELS[car.model].length))
        if (Math.hypot(at.x - c.x, at.z - c.z) < c.r + STANDING_ROOM) return false;
    return true;
  }

  // ---------------------------------------------------------------- every tick

  tick(now: number): void {
    this.raceway.tick(now);
    this.jobs.tick(now);
    this.missions.tick(now);
    this.police.tick(now);
    this.traffic.tick(now);
    for (const car of [...this.cars.values()]) {
      // One taken off the townsfolk, and left: gone, once nobody's about to see it go.
      if (
        car.kind === 'traffic' &&
        !car.driver &&
        now - car.idleSince > STOLEN_CAR_RETURN_MS &&
        ![...this.lobby.members.values()].some(
          (m) => !m.isNpc && Math.hypot(m.x - car.x, m.z - car.z) < 60,
        )
      )
        this.remove(car);
      // A break-in that ran out of time sets the alarm off.
      if (car.theft && now - car.theft.startedAt > THEFT_MAX_MS[car.theft.stage] + 2000) {
        const thief = this.lobby.members.get(car.theft.sessionId);
        this.alarm(car, thief);
      }
      // A stolen car left alone long enough goes back to its spot and locks: soon once its
      // thief has gone, but it waits a good while for one who's still about.
      const waits =
        car.hotwiredBy && this.lobby.members.has(car.hotwiredBy)
          ? STOLEN_CAR_KEEP_MS
          : STOLEN_CAR_RETURN_MS;
      if (
        car.kind === 'street' &&
        !car.driver &&
        !car.theft &&
        (car.hotwiredBy || car.x !== car.home.x || car.z !== car.home.z) &&
        now - car.idleSince > waits &&
        this.clear(car.home, CAR_MODELS[car.model].length, car.id)
      ) {
        Object.assign(car, car.home);
        car.hotwiredBy = null;
        delete car.dents;
        this.update(car);
      }
    }
    this.away = this.away.filter((car) => !this.backHome(car));
    if (this.moved.size) {
      const round = (n: number) => Math.round(n * 100) / 100;
      const cars = [...this.moved]
        .map((id) => this.cars.get(id))
        .filter((c): c is Car => c !== undefined)
        .map((c) => ({ id: c.id, x: round(c.x), z: round(c.z), rotY: round(c.rotY) }));
      this.moved.clear();
      this.lobby.broadcast({ type: 'carMoves', cars });
    }
  }

  // ---------------------------------------------------------------- messages

  handle(session: Session, message: CarMessage): void {
    const racing =
      message.type === 'joinRace' || message.type === 'joinCup' || message.type === 'joinTrial';
    if (racing && this.police.stars(session.id))
      return this.host.fail(session, 'illegal_action', 'Lose the police first');
    switch (message.type) {
      case 'enterCar':
        return this.onEnter(session, message.carId);
      case 'exitCar':
        return this.onExit(session);
      case 'drive':
        return this.onDrive(session, message);
      case 'honk':
        return this.onHonk(session, message.on);
      case 'carCrash':
        return this.onCrash(session, message);
      case 'carBump':
        return this.onBump(session, message);
      case 'stealCar':
        return this.onSteal(session, message.carId);
      case 'theftResult':
        return this.onTheftResult(session, message.carId, message.ok);
      case 'buyCar':
        return this.onBuy(session, message.model, message.color);
      case 'useCar':
        return this.onUse(session, message.carId);
      case 'sellCar':
        return this.onSell(session, message.carId);
      case 'carPlates':
        return this.onPlates(session);
      case 'carWork':
        return this.onWork(session, message);
      case 'joinRace': {
        const car = this.drivenBy(session);
        if (!car || car.theft)
          return this.host.fail(session, 'illegal_action', 'Drive a car to the start line');
        return this.raceway.join(session, car, message.track);
      }
      case 'joinCup': {
        const car = this.drivenBy(session);
        if (!car || car.theft)
          return this.host.fail(session, 'illegal_action', 'Drive a car to a start line');
        return this.raceway.joinCup(session, car);
      }
      case 'joinTrial': {
        const car = this.drivenBy(session);
        if (!car || car.theft)
          return this.host.fail(session, 'illegal_action', 'Drive a car to the start line');
        return this.raceway.joinTrial(session, car, message.track);
      }
      case 'leaveRace':
        return this.raceway.leave(session);
      case 'startJob':
        if (this.missions.on(session))
          return this.host.fail(
            session,
            'illegal_action',
            'Finish what you’re doing for Slick first',
          );
        return this.jobs.start(session, message.job);
      case 'quitJob':
        return this.jobs.quit(session);
      case 'startMission':
        return this.missions.start(session, message.mission);
      case 'quitMission':
        return this.missions.quit(session);
      case 'vault':
        return this.missions.vault(session, message.do);
      case 'takeKeys':
        return this.jobs.takeKeys(session, message.carId);
      case 'deliverMail':
        return this.jobs.deliverMail(session, message.houseId);
      case 'moveTake':
        return this.jobs.moveTake(session);
      case 'movePut':
        return this.jobs.movePut(session);
    }
  }

  /** Close enough to a car to touch it: within reach of its body, on the ground floor. */
  private near(session: Session, car: Car): boolean {
    if (session.level !== 0) return false;
    return carHull(car, CAR_MODELS[car.model].length).some(
      (c) =>
        Math.hypot(session.x - c.x, session.z - c.z) <= CAR_REACH + SERVER_CONFIG.moveTolerance,
    );
  }

  /** Busy with something that keeps you out of a car. */
  private busy(session: Session): string | null {
    if (session.carId) return 'You’re already in a car';
    if (this.jobs.carrying(session)) return 'Your arms are full: put it down first';
    if (session.tableId || session.perchId) return 'Stand up first';
    if (session.asleep(this.host.now())) return 'You’re napping';
    return null;
  }

  private onEnter(session: Session, carId: string): void {
    const car = this.cars.get(carId);
    if (!car) return this.host.fail(session, 'illegal_action', 'That car’s gone');
    const busy = this.busy(session);
    if (busy) return this.host.fail(session, 'illegal_action', busy);
    if (!this.near(session, car)) return this.host.fail(session, 'too_far', 'Walk up to the car');
    if (car.driver) return this.host.fail(session, 'illegal_action', 'Someone’s driving it');
    const yours =
      (car.kind === 'valet' && this.jobs.claimToDrive(session, car)) ||
      (car.kind === 'owned' &&
        car.ownerAccountId !== null &&
        car.ownerAccountId === session.account.id) ||
      car.hotwiredBy === session.id ||
      (car.kind === 'work' && car.ownerId === session.id);
    if (!yours) {
      return this.host.fail(
        session,
        'illegal_action',
        car.kind === 'owned' || car.kind === 'work'
          ? `That’s ${car.ownerName ?? 'someone'}’s ${car.kind === 'work' ? 'truck' : 'car'}`
          : car.kind === 'valet'
            ? this.jobs.shiftOf(session)?.job === 'valet'
              ? car.guest?.where === 'car'
                ? 'Take the guest’s keys first'
                : 'Another valet has the keys'
              : 'A guest’s car: the valet has the keys'
            : 'It’s locked',
      );
    }
    this.seat(session, car);
  }

  private seat(session: Session, car: Car): void {
    car.driver = session.id;
    car.lastDriveAt = this.host.now();
    session.carId = car.id;
    session.x = car.x;
    session.z = car.z;
    session.rotY = car.rotY;
    this.lobby.moved.add(session.id);
    this.update(car);
  }

  private onExit(session: Session): void {
    const car = this.drivenBy(session);
    if (!car) return this.host.fail(session, 'illegal_action', 'You’re not in a car');
    const failed = this.unseat(session, car);
    if (failed) this.host.fail(session, 'illegal_action', failed);
  }

  /** Get out of the car beside it; or why you can't. Giving up a hot-wire job is fine. */
  private unseat(session: Session, car: Car, quiet = false): string | null {
    const hulls = [...this.cars.values()].flatMap((c) => carHull(c, CAR_MODELS[c.model].length));
    const spot = exitSpots(car).find(
      (p) =>
        isWalkable(this.lobby.layout, p.x, p.z, 0) &&
        !hulls.some((c) => Math.hypot(p.x - c.x, p.z - c.z) < c.r + 0.3),
    );
    if (!spot) return 'No room to open the door here';
    if (car.theft?.sessionId === session.id) car.theft = null;
    this.raceway.leave(session);
    this.hornOff(car);
    car.driver = null;
    car.idleSince = this.host.now();
    session.carId = null;
    session.x = spot.x;
    session.z = spot.z;
    session.level = 0;
    session.lastMoveAt = this.host.now();
    this.lobby.moved.add(session.id);
    session.send({ type: 'correction', seq: 0, x: spot.x, z: spot.z, level: 0 });
    this.update(car);
    if (!quiet) this.jobs.leftCar(session, car);
    return null;
  }

  private onDrive(session: Session, m: Extract<CarMessage, { type: 'drive' }>): void {
    const car = this.drivenBy(session);
    // Still hot-wiring it: it won't go anywhere yet.
    if (!car || car.theft) return;
    const model = tunedModel(car);
    const now = this.host.now();
    const elapsed = Math.max(now - car.lastDriveAt, 1000 / SERVER_CONFIG.tickRate) / 1000;
    const reach = model.maxSpeed * BOOST * 1.15 * elapsed + 1;
    const pose = { x: m.x, z: m.z, rotY: m.rotY };
    // Lined up on the grid: no creeping forward before the green light.
    const held = this.raceway.heldAt(session);
    if (
      (held && Math.hypot(m.x - held.x, m.z - held.z) > 1.5) ||
      Math.hypot(m.x - car.x, m.z - car.z) > reach ||
      !onRoad(pose, model.length) ||
      hitsObstacle(pose, model.length, 0.1)
    ) {
      return session.send({
        type: 'carCorrection',
        seq: m.seq,
        carId: car.id,
        x: car.x,
        z: car.z,
        rotY: car.rotY,
      });
    }
    Object.assign(car, pose);
    car.lastDriveAt = now;
    car.idleSince = now;
    session.x = car.x;
    session.z = car.z;
    session.rotY = car.rotY;
    this.moved.add(car.id);
    this.lobby.moved.add(session.id);
    this.raceway.moved(session, car);
  }

  /** Put this player's car on a spot (a race's grid slot), if nothing else is there. */
  private place(session: Session, pose: Pose): boolean {
    const car = this.drivenBy(session);
    if (!car || !this.clear(pose, CAR_MODELS[car.model].length, car.id)) return false;
    Object.assign(car, { x: pose.x, z: pose.z, rotY: pose.rotY });
    session.x = car.x;
    session.z = car.z;
    session.rotY = car.rotY;
    session.send({ type: 'carCorrection', seq: 0, carId: car.id, ...pose });
    this.moved.add(car.id);
    this.lobby.moved.add(session.id);
    return true;
  }

  /** A crash: everyone hears it (at most a few times a second). */
  private onCrash(session: Session, m: Extract<CarMessage, { type: 'carCrash' }>): void {
    const car = this.drivenBy(session);
    const now = this.host.now();
    if (!car || car.theft || now - (car.lastCrashAt ?? 0) < 700) return;
    car.lastCrashAt = now;
    this.jobs.crashed(session, car);
    const hard = m.hard ?? 0;
    this.dent(car, m.side ?? 'front', hard);
    const other = m.into === undefined ? undefined : this.cars.get(m.into);
    if (other && other !== car && Math.hypot(other.x - car.x, other.z - car.z) <= BUMP_REACH) {
      this.dent(other, sideFacing(other, car), hard);
      this.traffic.shaken(other);
    }
    this.lobby.broadcast({ type: 'carCrashed', carId: car.id });
  }

  /** Caught a moving car by the corner: if it was really there, it spins out. */
  private onBump(session: Session, m: Extract<CarMessage, { type: 'carBump' }>): void {
    const car = this.drivenBy(session);
    const now = this.host.now();
    if (!car || car.theft || now - (car.lastBumpAt ?? 0) < 500) return;
    // Not from the grid, and not anyone on it.
    if (this.raceway.heldAt(session)) return;
    car.lastBumpAt = now;
    if ('track' in m.target) return this.raceway.knock(car, m.target.track, m.target.index, m.turn);
    const other = this.cars.get(m.target.carId);
    if (other?.kind === 'police') {
      if (Math.hypot(other.x - car.x, other.z - car.z) > BUMP_REACH) return;
      if (now - (other.spunAt ?? -Infinity) < (SPIN_SECONDS + SPIN_SAFE_SECONDS) * 1000) return;
      other.spunAt = now;
      this.knocked(car, other);
      this.lobby.broadcast({ type: 'spunOut', carId: other.id, turn: m.turn });
      return this.police.rammed(other, session, m.turn);
    }
    if (other && this.traffic.drives(other)) {
      if (Math.hypot(other.x - car.x, other.z - car.z) > BUMP_REACH) return;
      if (now - (other.spunAt ?? -Infinity) < (SPIN_SECONDS + SPIN_SAFE_SECONDS) * 1000) return;
      other.spunAt = now;
      this.knocked(car, other);
      this.lobby.broadcast({ type: 'spunOut', carId: other.id, turn: m.turn });
      this.traffic.bumped(other, m.turn);
      return this.police.crime(session, 'ram');
    }
    const driver = other?.driver ? this.lobby.members.get(other.driver) : undefined;
    if (!other || other === car || !driver || other.theft) return;
    if (this.raceway.heldAt(driver)) return;
    if (Math.hypot(other.x - car.x, other.z - car.z) > BUMP_REACH) return;
    // Only just come out of a spin: leave them be.
    if (now - (other.spunAt ?? -Infinity) < (SPIN_SECONDS + SPIN_SAFE_SECONDS) * 1000) return;
    other.spunAt = now;
    this.knocked(car, other);
    this.lobby.broadcast({ type: 'spunOut', carId: other.id, turn: m.turn });
    // (That's racing, at the speedway.)
    if (car.x < SPEEDWAY.minX || car.z < SPEEDWAY.minZ) this.police.crime(session, 'ram');
  }

  /** One car spun another round: it shows on both. */
  private knocked(by: Car, car: Car): void {
    this.dent(car, sideFacing(car, by), 0.4);
    this.dent(by, sideFacing(by, car), 0.2);
  }

  private onHonk(session: Session, on: boolean): void {
    const car = this.drivenBy(session);
    if (!car || car.theft) return;
    if (!on) return this.hornOff(car);
    const now = this.host.now();
    // Tap away, but not faster than this.
    if (car.honking || now - car.lastHonkAt < 120) return;
    car.lastHonkAt = now;
    car.honking = true;
    this.lobby.broadcast({ type: 'honk', carId: car.id, on: true });
  }

  /** Let go of the horn (or the driver's gone). */
  private hornOff(car: Car): void {
    if (!car.honking) return;
    car.honking = false;
    this.lobby.broadcast({ type: 'honk', carId: car.id, on: false });
  }

  // ---------------------------------------------------------------- stealing

  private onSteal(session: Session, carId: string): void {
    const car = this.cars.get(carId);
    const now = this.host.now();
    if (!car) return this.host.fail(session, 'illegal_action', 'That car’s gone');
    const busy = this.busy(session);
    if (busy) return this.host.fail(session, 'illegal_action', busy);
    if (session.isNpc) return;
    if (car.kind === 'owned')
      return this.host.fail(session, 'illegal_action', 'That car has a fancy alarm. Better not!');
    if (car.kind === 'valet')
      return this.host.fail(session, 'illegal_action', 'A guest’s car: the valet has the keys');
    if (car.kind === 'work')
      return this.host.fail(session, 'illegal_action', 'Stealing a mail truck is a federal matter');
    if (!this.near(session, car)) return this.host.fail(session, 'too_far', 'Walk up to the car');
    if (car.kind === 'traffic') return this.onJack(session, car);
    if (car.driver) return this.host.fail(session, 'illegal_action', 'Someone’s driving it');
    if (car.hotwiredBy === session.id)
      return this.host.fail(session, 'illegal_action', 'It’s already running: hop in');
    if (car.theft) return this.host.fail(session, 'illegal_action', 'Someone’s already at it');
    if ((this.cooldowns.get(`${session.id}:${car.id}`) ?? 0) > now)
      return this.host.fail(session, 'illegal_action', 'Lie low a moment, the alarm just went off');
    car.theft = { sessionId: session.id, stage: 'pick', startedAt: now };
    session.send({ type: 'theftStage', carId, stage: 'pick', timeLimitMs: THEFT_MAX_MS.pick });
    this.update(car);
  }

  /** Take one of the townsfolk's cars, throwing them out if they're still in it. */
  private onJack(session: Session, car: Car): void {
    const theirs = this.traffic.drives(car);
    if (car.driver && !theirs)
      return this.host.fail(session, 'illegal_action', 'Someone’s driving it');
    if (theirs) {
      if (!this.traffic.stopped(car))
        return this.host.fail(session, 'illegal_action', 'It’s going too fast: get it to stop');
      this.traffic.forget(car);
      const at = { x: session.x, z: session.z };
      this.lobby.broadcast({ type: 'carjacked', carId: car.id, by: session.id, ...at });
    }
    car.hotwiredBy = session.id;
    this.seat(session, car);
    if (theirs) this.police.crime(session, 'carjack');
  }

  private onTheftResult(session: Session, carId: string, ok: boolean): void {
    const car = this.cars.get(carId);
    const theft = car?.theft;
    if (!car || !theft || theft.sessionId !== session.id) return;
    const now = this.host.now();
    const took = now - theft.startedAt;
    // Too quick to be real, or too late: the alarm goes off all the same.
    const fair = took >= THEFT_MIN_MS[theft.stage] && took <= THEFT_MAX_MS[theft.stage] + 2000;
    if (!ok || !fair) return this.alarm(car, session);
    if (theft.stage === 'pick') {
      theft.stage = 'wire';
      theft.startedAt = now;
      // The door's open: get in behind the wheel to hot-wire it.
      if (!this.busy(session) && session.lobbyId === this.lobby.id) this.seat(session, car);
      return session.send({
        type: 'theftStage',
        carId,
        stage: 'wire',
        timeLimitMs: THEFT_MAX_MS.wire,
      });
    }
    // Hot-wired: it's yours to drive until you leave it long enough.
    car.theft = null;
    car.hotwiredBy = session.id;
    if (car.driver === session.id || this.busy(session) || session.lobbyId !== this.lobby.id)
      this.update(car);
    else this.seat(session, car);
    // (A clean job: nobody's the wiser, unless the police were watching.)
    this.police.theft(session);
  }

  private alarm(car: Car, thief: Session | undefined): void {
    car.theft = null;
    // Caught behind the wheel: out you get (or stay put if there's nowhere to stand).
    if (thief && car.driver === thief.id) this.unseat(thief, car);
    if (thief) this.cooldowns.set(`${thief.id}:${car.id}`, this.host.now() + ALARM_COOLDOWN_MS);
    this.lobby.broadcast({ type: 'carAlarm', carId: car.id });
    this.update(car);
    if (thief) this.police.alarm(thief, car);
  }

  // ---------------------------------------------------------------- the dealership

  private atDealership(session: Session): boolean {
    const desk = this.lobby.layout.stations.find((s) => s.kind === 'dealership');
    return (
      !!desk &&
      session.level === 0 &&
      Math.hypot(session.x - desk.x, session.z - desk.z) <=
        desk.interactRadius + SERVER_CONFIG.moveTolerance
    );
  }

  private onBuy(session: Session, modelId: CarModelId, color: string): void {
    const { account } = session;
    if (!account.id) return this.host.fail(session, 'illegal_action', 'Sign in to buy a car');
    if (!this.atDealership(session))
      return this.host.fail(session, 'too_far', 'Walk up to the car dealership first');
    if (session.carId) return this.host.fail(session, 'illegal_action', 'Park your car first');
    const model = CAR_MODELS[modelId];
    const paint = model.colors.find((c) => c.toLowerCase() === color.toLowerCase());
    if (!paint) return this.host.fail(session, 'illegal_action', 'That color isn’t on offer');
    if (account.garage.cars.length >= MAX_GARAGE)
      return this.host.fail(session, 'illegal_action', `Your garage is full (${MAX_GARAGE} cars)`);
    if (account.cash < model.price)
      return this.host.fail(
        session,
        'insufficient_chips',
        `The ${model.name} costs ${model.price} cash`,
      );
    account.cash -= model.price;
    this.host.log(session, 'buyCar', -model.price);
    const owned: OwnedCar = { id: randomHex(4), model: modelId, color: paint };
    account.garage = {
      ...account.garage,
      cars: [...account.garage.cars, owned],
      active: owned.id,
    };
    account.markDirty();
    session.send({ type: 'garage', garage: account.garage });
    this.parkOwned(session, owned);
  }

  /** One of these cars (by the id on their owner's account) is out in town. */
  isOut(ownedId: string): boolean {
    return this.cars.has(`own-${ownedId}`);
  }

  /** Bring one of a player's cars out to a spot (clear, checked already), with them at the wheel. */
  takeOut(session: Session, ownedId: string, spot: Pose): void {
    const { account } = session;
    const owned = account.garage.cars.find((c) => c.id === ownedId);
    if (!owned || !this.parkOwned(session, owned, [spot])) return;
    account.garage = { ...account.garage, active: owned.id };
    account.markDirty();
    session.send({ type: 'garage', garage: account.garage });
    this.seat(session, this.cars.get(`own-${owned.id}`)!);
  }

  /** Put away the car a player's driving (or say why not): they're left on foot, it's gone. */
  stow(session: Session): string | null {
    const car = this.drivenBy(session);
    if (!car) return 'You’re not in a car';
    if (car.kind === 'street' || car.kind === 'traffic')
      return 'It’s stolen: get it new plates at Chip Customs first';
    if (car.kind !== 'owned' || car.ownerId !== session.id) return 'That’s not one of your cars';
    this.raceway.leave(session);
    this.hornOff(car);
    car.driver = null;
    session.carId = null;
    this.update(car);
    this.remove(car);
    return null;
  }

  /**
   * New plates at the mod shop: the stolen car a player's driving is theirs, and they drive it
   * out. The street gets another like it, back where it used to stand.
   */
  private onPlates(session: Session): void {
    const { account } = session;
    const no = (why: string) => this.host.fail(session, 'illegal_action', why);
    const car = this.drivenBy(session);
    if (!car || car.theft) return no('Drive a car in first');
    if (Math.hypot(car.x - MOD_SHOP_SPOT.x, car.z - MOD_SHOP_SPOT.z) > MOD_SHOP_REACH)
      return this.host.fail(session, 'too_far', 'Drive into Chip Customs first');
    if (car.kind !== 'street' && car.kind !== 'traffic')
      return no('This one doesn’t need new plates');
    if (!account.id) return no('Sign in to keep a car');
    if (account.garage.cars.length >= MAX_GARAGE)
      return no(`You can’t own more than ${MAX_GARAGE} cars: sell one first`);
    const price = platesPrice(car.model);
    if (account.cash < price)
      return this.host.fail(session, 'insufficient_chips', `New plates for it cost ${price} cash`);
    account.cash -= price;
    this.host.log(session, 'buyCar', -price);
    const owned: OwnedCar = { id: randomHex(4), model: car.model, color: car.color, stolen: true };
    account.garage = {
      ...account.garage,
      cars: [...account.garage.cars, owned],
      active: owned.id,
    };
    account.markDirty();
    this.raceway.leave(session);
    this.hornOff(car);
    car.driver = null;
    car.hotwiredBy = null;
    session.carId = null;
    const spot: Pose = { x: car.x, z: car.z, rotY: car.rotY };
    this.remove(car);
    // Something in its spot? It goes back (see tick) as soon as that's gone.
    this.sendHome(car);
    // Any other of theirs that's out goes home, as when they swap cars.
    for (const c of [...this.cars.values()])
      if (c.kind === 'owned' && c.ownerId === session.id) this.remove(c);
    session.send({ type: 'garage', garage: account.garage });
    this.seat(session, this.putOut(session, owned, spot));
    this.police.clear(session.id, 'New plates: the police have no idea it’s you');
  }

  /** Paint, rims, a glow, a faster engine: done to the car of theirs a player's driven in. */
  private onWork(session: Session, work: Extract<CarMessage, { type: 'carWork' }>): void {
    const { account } = session;
    const no = (why: string) => this.host.fail(session, 'illegal_action', why);
    const car = this.drivenBy(session);
    if (!car || car.theft) return no('Drive a car in first');
    if (Math.hypot(car.x - MOD_SHOP_SPOT.x, car.z - MOD_SHOP_SPOT.z) > MOD_SHOP_REACH)
      return this.host.fail(session, 'too_far', 'Drive into Chip Customs first');
    if (car.kind === 'street' || car.kind === 'traffic') return no('Get it new plates first');
    const owned = account.garage.cars.find((c) => car.id === `own-${c.id}`);
    if (!owned || car.kind !== 'owned') return no('They only work on your own cars');
    const done = carWork(owned, work);
    if (!done) return no('They can’t do that one');
    const { look, price } = done;
    if (work.fix && !car.dents) return no('Not a scratch on it');
    if (sameLook(owned, look) && !work.fix) return;
    if (account.cash < price)
      return this.host.fail(session, 'insufficient_chips', `That comes to ${price} cash`);
    account.cash -= price;
    if (price) this.host.log(session, 'carWork', -price);
    // As it was, less its old mods, with how it is now.
    const { id, model, stolen } = owned;
    const next: OwnedCar = { id, model, ...look, ...(stolen ? { stolen } : {}) };
    account.garage = {
      ...account.garage,
      cars: account.garage.cars.map((c) => (c === owned ? next : c)),
    };
    account.markDirty();
    delete car.rims;
    delete car.glow;
    delete car.tune;
    Object.assign(car, look);
    if (work.fix || look.color !== owned.color) delete car.dents;
    session.send({ type: 'garage', garage: account.garage });
    this.update(car);
    if (look.color !== owned.color)
      this.police.clear(session.id, 'A fresh coat of paint: the police drove right past');
  }

  /** Slick's got the car he wanted: its driver's out, and it's gone (a street one, back home). */
  handOver(car: Car): void {
    this.hornOff(car);
    car.hotwiredBy = null;
    car.theft = null;
    this.remove(car);
    this.sendHome(car);
  }

  /** A stolen car that's been taken away: a street one goes back in its spot, when there's room. */
  private sendHome(car: Car): void {
    if (car.kind === 'street' && !this.backHome(car)) this.away.push(car);
  }

  /** Put a street car that was taken away back in its spot, locked, if there's room. */
  private backHome(car: Car): boolean {
    if (!this.clear(car.home, CAR_MODELS[car.model].length)) return false;
    Object.assign(car, car.home);
    delete car.dents;
    this.cars.set(car.id, car);
    this.update(car);
    return true;
  }

  /** Sell one of your cars, wherever it is. */
  private onSell(session: Session, carId: string): void {
    const { account } = session;
    const no = (why: string) => this.host.fail(session, 'illegal_action', why);
    const owned = account.garage.cars.find((c) => c.id === carId);
    if (!owned) return no('That’s not one of your cars');
    if (session.homeOf !== session.id && !this.atDealership(session))
      return this.host.fail(session, 'too_far', 'Sell it at the dealership, or in your garage');
    if (session.carId) return no('Park your car first');
    const out = this.cars.get(`own-${carId}`);
    if (out?.driver) return no('Someone’s driving it');
    if (out) this.remove(out);
    const cars = account.garage.cars.filter((c) => c.id !== carId);
    const { active } = account.garage;
    account.garage = {
      ...account.garage,
      cars,
      active: active === carId ? (cars[0]?.id ?? null) : active,
    };
    const price = carResale(owned);
    account.cash += price;
    this.host.log(session, 'sellCar', price);
    account.markDirty();
    session.send({ type: 'garage', garage: account.garage });
  }

  /** Swap which of your cars is parked outside. */
  private onUse(session: Session, carId: string): void {
    const { account } = session;
    const owned = account.garage.cars.find((c) => c.id === carId);
    if (!owned) return this.host.fail(session, 'illegal_action', 'That’s not one of your cars');
    if (session.carId) return this.host.fail(session, 'illegal_action', 'Park your car first');
    account.garage = { ...account.garage, active: owned.id };
    account.markDirty();
    session.send({ type: 'garage', garage: account.garage });
    if (!this.parkOwned(session, owned))
      this.host.fail(session, 'illegal_action', 'No free parking spot right now');
  }
}
