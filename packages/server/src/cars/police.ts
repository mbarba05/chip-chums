/**
 * The police. A crime puts stars on whoever did it, and a car or more on their tail for each.
 * Police cars are driven here, by the same rules as anyone's: along the streets to where you
 * were last seen, then straight at you once they can see you. They ease off beside you, and
 * if you're stopped there long enough, you're busted.
 */
import {
  BUST_MS,
  BUST_REACH,
  BUST_SPEED,
  CAR_MODELS,
  CRIME_HEAT,
  CRIME_NEWS,
  FINE_PER_STAR,
  HEAT_PER_STAR,
  MAX_STARS,
  POLICE_CARS,
  POLICE_NEAR,
  POLICE_SIGHT,
  POLICE_SPEED,
  SPIN_SECONDS,
  SHOP_INTERIORS,
  carHull,
  clearView,
  isIndoors,
  loseAfter,
  routeTo,
  spinAngle,
  starsFor,
  stepCar,
  streetSpots,
  type Circle,
  type Crime,
} from '@chip-chums/shared';
import type { Lobby } from '../lobby';
import { randomInt } from '../random';
import type { Session } from '../session';
import type { Car } from './carLot';

interface Point {
  x: number;
  z: number;
}

/** Someone the police are after. */
interface Wanted {
  session: Session;
  heat: number;
  /** Where they were last seen, and when. */
  lastSeen: Point;
  seenAt: number;
  seen: boolean;
  /** How long a police car's had them stopped (ms). */
  held: number;
  /** Where they were a tick ago, and about how fast they're going. */
  was: Point;
  speed: number;
  /** When being chased next counts against them. */
  worseAt: number;
  /** What the client was last told. */
  told: string;
}

/** A police car and what it's up to. */
interface Patrol {
  car: Car;
  speed: number;
  /** Who it's after; null when it's giving up and driving off. */
  after: string | null;
  way: Point[];
  planAt: number;
  /** How long since it got anywhere (s), and where that was. */
  still: number;
  at: Point;
  /** How long it's been held up (s), and until when it's backing out of that. */
  stuck: number;
  backUntil: number;
  backTurn: number;
  goneAt: number;
  /** Going round, after being caught by the corner: since when, facing where, which way. */
  spin: { at: number; rotY: number; turn: 1 | -1 } | null;
}

/** A car nearby: which, and its body. */
interface Near {
  id: string;
  hull: Circle[];
}
/** How far in front they watch for things to steer round (m). */
const LOOK_AHEAD = 14;

export interface PoliceHost {
  now(): number;
  cars(): Iterable<Car>;
  /** Put a police car on the street here, if there's room. */
  spawn(pose: Point & { rotY: number }): Car | null;
  move(car: Car, pose: Point & { rotY: number }): void;
  remove(car: Car): void;
  changed(car: Car): void;
  /** Take the money and whatever they stole, and get them out of the car. Returns the fine paid. */
  arrest(session: Session, fine: number): { fine: number; impounded: boolean };
}

/** Never more of them than this in one town, however many are wanted. */
const MOST_CARS = 8;
/** They turn up this far from where you were last seen (m). */
const ARRIVE = { from: 45, to: 85 };
/** Two never turn up nearer each other than this (m). */
const APART = 24;
/** Getting nowhere this long (s), whatever it tries: it's jammed in, so another takes over. */
const JAMMED = 7;
/** Further behind than this (m), a police car gives up its place to another. */
const LEFT_BEHIND = 120;
/** Being chased this long adds HEAT_PER_CHASE, up to four stars: the fifth has to be earned. */
const CHASE_MS = 40_000;
const HEAT_PER_CHASE = 50;
/** Heat short of a star is forgotten this fast (a second). */
const COOLING = 1.5;
/** How often each car plans its way again (ms). */
const PLAN_MS = 400;
/** After giving up they drive about this long, then go (ms). */
const LEAVE_MS = 10_000;

export class Police {
  private readonly wanted = new Map<string, Wanted>();
  private readonly patrols: Patrol[] = [];
  private last = 0;

  constructor(
    private readonly lobby: Lobby,
    private readonly host: PoliceHost,
  ) {}

  stars(id: string): number {
    return starsFor(this.wanted.get(id)?.heat ?? 0);
  }

  /** Someone broke the law. */
  crime(session: Session, crime: Crime): void {
    if (session.isNpc) return;
    const now = this.host.now();
    const at = { x: session.x, z: session.z };
    let w = this.wanted.get(session.id);
    if (!w) {
      w = {
        session,
        heat: 0,
        lastSeen: at,
        seenAt: now,
        seen: false,
        held: 0,
        was: at,
        speed: 0,
        worseAt: now + CHASE_MS,
        told: '',
      };
      this.wanted.set(session.id, w);
    }
    const before = starsFor(w.heat);
    w.heat = Math.min(MAX_STARS * HEAT_PER_STAR + HEAT_PER_STAR / 2, w.heat + CRIME_HEAT[crime]);
    w.lastSeen = at;
    w.seenAt = now;
    if (starsFor(w.heat) > before) this.tell(w, CRIME_NEWS[crime]);
  }

  /** They're off the hook (new plates, a new coat of paint), or they've left. */
  clear(id: string, why?: string): void {
    const w = this.wanted.get(id);
    if (!w) return;
    this.wanted.delete(id);
    const now = this.host.now();
    for (const p of this.patrols) if (p.after === id) this.standDown(p, now);
    if (starsFor(w.heat))
      w.session.send({ type: 'wanted', stars: 0, seen: false, ...(why && { why }) });
  }

  /** A police car was caught by the corner. */
  rammed(car: Car, by: Session, turn: 1 | -1): void {
    const p = this.patrols.find((o) => o.car === car);
    if (!p) return;
    p.speed = 0;
    p.spin = { at: this.host.now(), rotY: car.rotY, turn };
    this.crime(by, 'ramPolice');
  }

  private tell(w: Wanted, why?: string): void {
    const stars = starsFor(w.heat);
    const key = `${stars}:${w.seen}`;
    if (key === w.told && !why) return;
    w.told = key;
    w.session.send({ type: 'wanted', stars, seen: w.seen, ...(why && { why }) });
  }

  tick(now: number): void {
    const dt = Math.min(0.2, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (!dt || (!this.wanted.size && !this.patrols.length)) return;
    for (const w of [...this.wanted.values()]) this.watch(w, now, dt);
    this.muster();
    for (const p of [...this.patrols]) this.drive(p, now, dt);
  }

  /** Can they be seen (or caught) at all? Not indoors, at home, upstairs or in the air. */
  private outside({ session }: Wanted): boolean {
    const flying =
      session.carId !== null && ![...this.host.cars()].some((c) => c.id === session.carId);
    return (
      !flying &&
      !session.homeOf &&
      session.level === 0 &&
      !isIndoors(this.lobby.layout, session.x, session.z) &&
      !SHOP_INTERIORS.some(
        ({ room: r }) =>
          session.x > r.minX && session.x < r.maxX && session.z > r.minZ && session.z < r.maxZ,
      )
    );
  }

  private watch(w: Wanted, now: number, dt: number): void {
    const { session } = w;
    const at = { x: session.x, z: session.z };
    // (Averaged over a few ticks: positions come in fits and starts.)
    const going = Math.hypot(at.x - w.was.x, at.z - w.was.z) / dt;
    w.speed += (going - w.speed) * Math.min(1, dt * 5);
    w.was = at;
    const stars = starsFor(w.heat);
    if (!stars) {
      w.heat -= COOLING * dt;
      if (w.heat <= 0) this.wanted.delete(session.id);
      return;
    }
    const out = this.outside(w);
    const after = this.patrols.filter((p) => p.after === session.id);
    const far = (p: Patrol) => Math.hypot(p.car.x - at.x, p.car.z - at.z);
    w.seen =
      out &&
      after.some((p) => far(p) < POLICE_NEAR || (far(p) < POLICE_SIGHT && clearView(p.car, at)));
    if (w.seen) {
      w.lastSeen = at;
      w.seenAt = now;
      if (now >= w.worseAt) {
        w.worseAt = now + CHASE_MS;
        if (stars < MAX_STARS - 1) {
          w.heat += HEAT_PER_CHASE;
          if (starsFor(w.heat) > stars) this.tell(w, 'They’ve called for backup!');
        }
      }
    } else {
      w.worseAt = Math.max(w.worseAt, now + CHASE_MS / 2);
      if (now - w.seenAt > loseAfter(stars)) return this.clear(session.id, 'You lost the police');
    }
    const caught = out && w.speed < BUST_SPEED && after.some((p) => far(p) < BUST_REACH);
    w.held = caught ? w.held + dt * 1000 : Math.max(0, w.held - dt * 2000);
    if (w.held >= BUST_MS) return this.bust(w, stars);
    this.tell(w);
  }

  private bust(w: Wanted, stars: number): void {
    const { session } = w;
    this.wanted.delete(session.id);
    const { fine, impounded } = this.host.arrest(session, stars * FINE_PER_STAR);
    session.send({ type: 'busted', stars, fine, impounded });
    const now = this.host.now();
    for (const p of this.patrols) if (p.after === session.id) this.standDown(p, now);
  }

  private standDown(p: Patrol, now: number): void {
    p.after = null;
    p.goneAt = now + LEAVE_MS;
    p.planAt = 0;
    p.car.siren = false;
    this.host.changed(p.car);
  }

  /** Send as many cars as the stars call for: ones already out and idle first. */
  private muster(): void {
    for (const w of this.wanted.values()) {
      const need = POLICE_CARS[starsFor(w.heat)]!;
      let have = this.patrols.filter((p) => p.after === w.session.id).length;
      for (; have < need; have++) {
        const idle = this.patrols.find((p) => p.after === null);
        if (idle) {
          idle.after = w.session.id;
          idle.car.siren = true;
          this.host.changed(idle.car);
        } else if (!this.arrive(w)) break;
      }
    }
  }

  /** Where a police car could turn up: on a street, not too near, out of everybody's sight if it can. */
  private arrival(near: Point): (Point & { rotY: number }) | null {
    const people = [...this.lobby.members.values()].filter((m) => !m.isNpc);
    const spots = streetSpots()
      .map((s) => ({ s, d: Math.hypot(s.x - near.x, s.z - near.z) }))
      .filter(
        ({ s, d }) =>
          d >= ARRIVE.from &&
          d <= ARRIVE.to &&
          !this.patrols.some((p) => Math.hypot(p.car.x - s.x, p.car.z - s.z) < APART),
      );
    const hidden = spots.filter(
      ({ s }) => !people.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < 90 && clearView(p, s)),
    );
    // (From any of them, so they come at you from all sides.)
    const from = hidden.length ? hidden : spots;
    const best = from[randomInt(Math.max(1, from.length))];
    if (!best) return null;
    // Facing the way it'll set off.
    const to = routeTo(best.s, near)[1] ?? near;
    return { ...best.s, rotY: Math.atan2(to.x - best.s.x, to.z - best.s.z) };
  }

  private arrive(w: Wanted): boolean {
    if (this.patrols.length >= MOST_CARS) return false;
    const pose = this.arrival(w.lastSeen);
    const car = pose && this.host.spawn(pose);
    if (!car) return false;
    this.patrols.push({
      car,
      speed: 0,
      after: w.session.id,
      way: [],
      planAt: 0,
      still: 0,
      at: { x: car.x, z: car.z },
      stuck: 0,
      backUntil: 0,
      backTurn: 1,
      goneAt: 0,
      spin: null,
    });
    return true;
  }

  private drive(p: Patrol, now: number, dt: number): void {
    const { car } = p;
    const w = p.after ? this.wanted.get(p.after) : undefined;
    if (!w) {
      const watched = [...this.lobby.members.values()].some(
        (m) => !m.isNpc && Math.hypot(m.x - car.x, m.z - car.z) < 60,
      );
      if (now > p.goneAt + LEAVE_MS || (now > p.goneAt && !watched)) {
        this.patrols.splice(this.patrols.indexOf(p), 1);
        this.host.remove(car);
        return;
      }
    }
    // Left far behind, with nobody looking: another one takes over nearer by (see muster).
    const behind = w ? Math.hypot(w.lastSeen.x - car.x, w.lastSeen.z - car.z) : 0;
    const arrived = behind < 10;
    if (arrived || Math.hypot(car.x - p.at.x, car.z - p.at.z) > 4) {
      p.still = 0;
      p.at = { x: car.x, z: car.z };
    } else p.still += dt;
    if (
      w &&
      (behind > LEFT_BEHIND || p.still > JAMMED) &&
      ![...this.lobby.members.values()].some(
        (m) => !m.isNpc && Math.hypot(m.x - car.x, m.z - car.z) < 25,
      )
    ) {
      this.patrols.splice(this.patrols.indexOf(p), 1);
      this.host.remove(car);
      return;
    }
    // Spun out: nothing to be done till it comes round.
    if (p.spin) {
      const { at, rotY, turn } = p.spin;
      const seconds = (now - at) / 1000;
      if (seconds >= SPIN_SECONDS) p.spin = null;
      this.host.move(car, { x: car.x, z: car.z, rotY: rotY + spinAngle(seconds, turn) });
      return;
    }
    if (now >= p.planAt) this.plan(p, w, now);
    while (p.way.length > 1 && Math.hypot(p.way[0]!.x - car.x, p.way[0]!.z - car.z) < 5)
      p.way.shift();
    const aim = p.way[0];
    if (!aim) return;
    const d = Math.hypot(aim.x - car.x, aim.z - car.z);
    const turn = (r: number) => Math.atan2(Math.sin(r), Math.cos(r));
    const others = this.inTheWay(car);
    const straight = turn(Math.atan2(aim.x - car.x, aim.z - car.z) - car.rotY);
    const off = straight + this.dodge(car, others, d, w?.seen ? w.session.carId : null);
    const top = w ? POLICE_SPEED[starsFor(w.heat)]! : 10;
    // Slow for corners, and to pull up beside whoever it's after instead of through them.
    let want = top;
    if (Math.abs(off) > 0.5) want = Math.min(want, 7);
    if (p.way.length > 1) want = Math.min(want, 7 + d * 0.9);
    else if (w?.seen) want = Math.min(want, w.speed + Math.max(0, d - 4.5) * 1.6);
    else want = Math.min(want, d);
    const backing = now < p.backUntil;
    const step = stepCar(
      { x: car.x, z: car.z, rotY: car.rotY, speed: p.speed },
      backing
        ? { throttle: -1, steer: p.backTurn, boost: false }
        : {
            throttle: Math.max(-1, Math.min(1, (want - p.speed) / 2)),
            steer: Math.max(-1, Math.min(1, off * 2.5)),
            boost: false,
          },
      { ...CAR_MODELS.policecar, maxSpeed: top },
      dt,
      others.map((o) => o.hull),
    );
    // Not backwards, unless it means to.
    p.speed = backing ? step.speed : Math.max(0, step.speed);
    this.host.move(car, step);
    // Meant to be going and isn't: back up and try another way round.
    p.stuck = !backing && want > 3 && p.speed < 1.5 ? p.stuck + dt : 0;
    if (p.stuck > 0.9) {
      p.stuck = 0;
      p.speed = 0;
      p.backUntil = now + 1100;
      p.backTurn = off > 0 ? -1 : 1;
    }
  }

  private plan(p: Patrol, w: Wanted | undefined, now: number): void {
    const { car } = p;
    if (!w) {
      // Off round the town.
      const spots = streetSpots();
      p.way = routeTo(car, spots[randomInt(spots.length)]!).slice(1);
      p.planAt = now + LEAVE_MS;
      return;
    }
    p.planAt = now + PLAN_MS;
    if (w.seen && clearView(car, w.was)) {
      p.way = [w.was];
      return;
    }
    const d = Math.hypot(w.lastSeen.x - car.x, w.lastSeen.z - car.z);
    if (d > 8) p.way = routeTo(car, w.lastSeen).slice(1);
    else if (p.way.length <= 1) {
      // Been there, nobody about: try the streets round here.
      const spots = streetSpots().filter((s) => {
        const far = Math.hypot(s.x - car.x, s.z - car.z);
        return far > 20 && far < 60;
      });
      if (spots.length) p.way = routeTo(car, spots[randomInt(spots.length)]!).slice(1);
      p.planAt = now + 4000;
    }
  }

  /** How far to steer (radians) round whatever's parked in front. */
  private dodge(car: Car, others: Near[], to: number, prey: string | null): number {
    const fx = Math.sin(car.rotY);
    const fz = Math.cos(car.rotY);
    let nearest = Math.min(LOOK_AHEAD, to);
    let steer = 0;
    for (const { id, hull } of others) {
      if (id === prey) continue;
      for (const c of hull) {
        const dx = c.x - car.x;
        const dz = c.z - car.z;
        const ahead = dx * fx + dz * fz;
        // (+: to its left.)
        const left = dx * fz - dz * fx;
        if (ahead < 0 || ahead > nearest || Math.abs(left) > 2.6) continue;
        nearest = ahead;
        steer = (left > 0 ? -1 : 1) * 0.65;
      }
    }
    return steer;
  }

  /** The bodies of the cars round about, to steer clear of. */
  private inTheWay(car: Car): Near[] {
    const out: Near[] = [];
    for (const o of this.host.cars())
      if (o !== car && Math.hypot(o.x - car.x, o.z - car.z) < LOOK_AHEAD + 3)
        out.push({ id: o.id, hull: carHull(o, CAR_MODELS[o.model].length) });
    return out;
  }
}
