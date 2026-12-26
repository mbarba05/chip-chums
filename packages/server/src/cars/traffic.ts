/**
 * The town's traffic: townsfolk out for a drive. They're real cars, driven here along the
 * lanes (shared lanes.ts): they stop for people, for each other and for whatever's in the way,
 * take turns at junctions and stop at red lights, lean on the horn if you hold them up, then drive round you. Bump
 * one and it spins out; walk up to one that's stopped and you can throw the driver out.
 * They only drive near players, and come and go where nobody can see.
 */
import {
  CAR_HALF_WIDTH,
  CAR_MODELS,
  DRIVE_AREAS,
  SPIN_SECONDS,
  carHull,
  clearView,
  driveOn,
  hourAt,
  laneHeading,
  lanePoint,
  laneSpots,
  pedestrianPose,
  pedestrians,
  spinAngle,
  weatherAt,
  signalColor,
  type LaneJunction,
  type CarModelId,
  type LanePoint,
  type LaneSpot,
} from '@chip-chums/shared';
import type { Lobby } from '../lobby';
import { randomInt } from '../random';
import type { Car } from './carLot';

interface Point {
  x: number;
  z: number;
}

/** Something to stop for. */
interface InTheWay extends Point {
  id: string;
  r: number;
  /** How fast it's going, and which way (m/s). */
  vx: number;
  vz: number;
}

/** Somebody out for a drive. */
interface Driver {
  car: Car;
  path: LanePoint[];
  /** How far along the path (its points are about a meter apart), and how fast (m/s). */
  s: number;
  speed: number;
  cruise: number;
  end: LaneSpot;
  junctions: LaneJunction[];
  /** Off to one side of the lane (m, + right), and where that's heading. */
  aside: number;
  /** Going round something: what, and until how far along. */
  passing: { id: string; until: number } | null;
  /** How long it's been held up (s), and when it next honks about it. */
  waited: number;
  honkAt: number;
  hushAt: number;
  spin: { at: number; rotY: number; turn: 1 | -1 } | null;
  /** Getting over a spin until then. */
  shakenUntil: number;
}

export interface TrafficHost {
  now(): number;
  cars(): Iterable<Car>;
  officers(): Point[];
  spawn(model: CarModelId, color: string, pose: Point & { rotY: number }): Car | null;
  move(car: Car, pose: Point & { rotY: number }): void;
  remove(car: Car): void;
}

/** This many about for each player by day, and in the small hours; and never more in one town. */
const BUSY = 10;
const QUIET = 4;
const MOST = 16;
/** How much likelier they are to turn towards a player than away. */
const TOWARDS = 5;
/** One sets off at most this often (ms). */
const SPAWN_MS = 500;
/** They turn up between these far from a player (m), out of sight, or further off than cars are drawn. */
const ARRIVE = { from: 45, to: 115 };
const DRAWN = 140;
/** Further than this and out of sight, or this far at all, and they've gone. */
const GONE = { hidden: 135, seen: 185 };
/** How hard they brake and speed up (m/s²), how fast they take a bend, and how close they stop. */
const BRAKE = 5;
const GAS = 3.5;
const BEND_SPEED = 5.5;
const STOP_SHORT = 2.4;
/** Where they wait at the lights: this far back from the junction, behind the crosswalk (m). */
const STOP_LINE = 1.9;
/** Held up this long: a honk (s); this long: round it, if the other lane's clear. */
const HONK_AFTER = 2.5;
const PASS_AFTER = 6;
/** Held up this long with nobody near: gone home another way. */
const GIVE_UP = 30;
/** How far left they go to get round something (m), and how quickly (m for each one forward). */
const PASS_BY = -4.4;
const DRIFT = 0.8;
/** How often they check who's crossing the road (ms). */
const LOOK_MS = 250;
/** Slower than this and you can get the door open (m/s). */
const JACK_SPEED = 4;
const SHAKEN_MS = 2500;
const MODELS: CarModelId[] = ['sedan', 'bubble', 'sedan', 'pickup', 'bubble', 'roadster'];

const random = () => randomInt(1 << 20) / (1 << 20);
const onStreet = (p: Point) =>
  DRIVE_AREAS.some((r) => p.x > r.minX && p.x < r.maxX && p.z > r.minZ && p.z < r.maxZ);

export class Traffic {
  /** Whether there's any at all (tests of other things do without). */
  on = false;
  private readonly drivers: Driver[] = [];
  /** Who's going through each junction: one at a time, but for those in nobody's way at a green light. */
  private readonly turns = new Map<number, Map<Driver, LaneJunction>>();
  private last = 0;
  private spawnAt = 0;
  private lookAt = 0;
  private crossing: InTheWay[] = [];
  /** The players out and about. */
  private people: Point[] = [];
  private readonly was = new Map<string, Point>();

  constructor(
    private readonly lobby: Lobby,
    private readonly host: TrafficHost,
  ) {}

  get count(): number {
    return this.drivers.length;
  }

  /** Whether a car's got one of the townsfolk at the wheel. */
  drives(car: Car): boolean {
    return this.drivers.some((d) => d.car === car);
  }

  /** Going slowly enough to be got at. */
  stopped(car: Car): boolean {
    const d = this.drivers.find((o) => o.car === car);
    return !!d && !d.spin && d.speed < JACK_SPEED;
  }

  /** Its driver's out of it, one way or another: it's not ours to drive any more. */
  forget(car: Car): void {
    const i = this.drivers.findIndex((d) => d.car === car);
    if (i < 0) return;
    const [d] = this.drivers.splice(i, 1);
    this.hush(d!);
    for (const who of this.turns.values()) who.delete(d!);
  }

  /** Caught by the corner: round it goes. */
  bumped(car: Car, turn: 1 | -1): void {
    const d = this.drivers.find((o) => o.car === car);
    if (!d) return;
    const now = this.host.now();
    d.speed = 0;
    d.spin = { at: now, rotY: car.rotY, turn };
    d.shakenUntil = now + SPIN_SECONDS * 1000 + SHAKEN_MS;
    d.honkAt = d.shakenUntil - SHAKEN_MS / 2;
  }

  /** Run into, though not hard enough to spin: they stop, and say so. */
  shaken(car: Car): void {
    const d = this.drivers.find((o) => o.car === car);
    if (!d || d.spin) return;
    const now = this.host.now();
    d.speed = 0;
    d.shakenUntil = now + SHAKEN_MS;
    d.honkAt = now + 300;
  }

  tick(now: number): void {
    const dt = Math.min(0.2, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (!this.on || !dt) return;
    const people = [...this.lobby.members.values()].filter((m) => !m.isNpc && !m.homeOf);
    this.people = people;
    for (const d of [...this.drivers]) if (this.isGone(d, people)) this.remove(d);
    if (now >= this.spawnAt && people.length) {
      this.spawnAt = now + SPAWN_MS;
      this.sendOne(now, people);
    }
    if (!this.drivers.length) return;
    if (now >= this.lookAt) {
      this.lookAt = now + LOOK_MS;
      this.crossing = this.whosCrossing(now);
    }
    const things = this.everything(dt);
    const wet = weatherAt(now, this.lobby.sky).rain;
    for (const d of this.drivers) this.drive(d, things, now, dt, 1 - wet * 0.2);
  }

  // ---------------------------------------------------------------- coming and going

  private remove(d: Driver): void {
    this.forget(d.car);
    this.host.remove(d.car);
  }

  private isGone({ car, waited }: Driver, people: Point[]): boolean {
    let nearest = Infinity;
    let seen = false;
    for (const p of people) {
      const far = Math.hypot(p.x - car.x, p.z - car.z);
      nearest = Math.min(nearest, far);
      seen ||= far < GONE.seen && clearView(p, car);
    }
    if (waited > GIVE_UP && nearest > 40 && !seen) return true;
    return nearest > GONE.seen || (nearest > GONE.hidden && !seen);
  }

  /** Another car out, if somebody's part of town is short of them. */
  private sendOne(now: number, people: Point[]): void {
    if (this.drivers.length >= MOST) return;
    const hour = hourAt(now, this.lobby.sky);
    const enough = hour < 6 || hour >= 22 ? QUIET : BUSY;
    const short = people.filter(
      (p) =>
        this.drivers.filter(({ car }) => Math.hypot(car.x - p.x, car.z - p.z) < GONE.hidden)
          .length < enough,
    );
    if (!short.length) return;
    const by = short[randomInt(short.length)]!;
    const spots = laneSpots().filter((s) => {
      const at = lanePoint(s);
      const far = Math.hypot(at.x - by.x, at.z - by.z);
      for (const c of this.host.cars())
        if (Math.hypot(c.x - at.x, c.z - at.z) < (this.drives(c) ? 16 : 4)) return false;
      if (far < ARRIVE.from || far > ARRIVE.to + 40) return false;
      return people.every((p) => {
        const d = Math.hypot(p.x - at.x, p.z - at.z);
        return d > DRAWN || (d > ARRIVE.from && !clearView(p, at));
      });
    });
    if (!spots.length) return;
    const inbound = spots.filter((s) => this.towards(s));
    const pick = inbound.length ? inbound : spots;
    const from = pick[randomInt(pick.length)]!;
    const at = lanePoint(from);
    const model = MODELS[randomInt(MODELS.length)]!;
    const { colors } = CAR_MODELS[model];
    const car = this.host.spawn(model, colors[randomInt(colors.length)]!, {
      x: at.x,
      z: at.z,
      rotY: laneHeading(from),
    });
    if (!car) return;
    const d: Driver = {
      car,
      path: [],
      s: 0,
      speed: 6,
      cruise: 8.5 + random() * 3,
      end: from,
      junctions: [],
      aside: 0,
      passing: null,
      waited: 0,
      honkAt: 0,
      hushAt: 0,
      spin: null,
      shakenUntil: 0,
    };
    this.plan(d);
    this.drivers.push(d);
  }

  /** Whether going this way takes you nearer to a player: that's where the traffic's wanted. */
  private towards(to: LaneSpot): boolean {
    const [here, on] = [lanePoint(to), lanePoint({ ...to, t: to.t + to.dir * 25 })];
    let nearest = Infinity;
    let nearer = false;
    for (const p of this.people) {
      const far = Math.hypot(p.x - here.x, p.z - here.z);
      if (far >= nearest) continue;
      nearest = far;
      nearer = Math.hypot(p.x - on.x, p.z - on.z) < far;
    }
    return nearer;
  }

  /** Always know the way a good bit further on. */
  private plan(d: Driver): void {
    while (d.path.length - d.s < 70) {
      const next = driveOn(d.end, random, (to) => (this.towards(to) ? TOWARDS : 1));
      const n = d.path.length;
      d.path.push(...next.points);
      if (next.junction) {
        const { from, to } = next.junction;
        d.junctions.push({ ...next.junction, from: n + from, to: n + to });
      }
      d.end = next.end;
    }
    // (And forget what's long behind.)
    const done = Math.floor(d.s) - 20;
    if (done < 60) return;
    d.path.splice(0, done);
    d.s -= done;
    if (d.passing) d.passing.until -= done;
    for (const j of d.junctions) {
      j.from -= done;
      j.to -= done;
    }
  }

  // ---------------------------------------------------------------- looking where they're going

  /** Townsfolk on foot in the road, or about to be. */
  private whosCrossing(now: number): InTheWay[] {
    const near = (p: Point) =>
      this.drivers.some(({ car }) => Math.hypot(car.x - p.x, car.z - p.z) < 40);
    return pedestrians().flatMap((p) => {
      const at = pedestrianPose(p, now / 1000);
      if (at.activity !== 'walk' || !near(at)) return [];
      const soon = pedestrianPose(p, now / 1000 + 1.2);
      if (!onStreet(at) && !onStreet(soon)) return [];
      const v = { vx: 0, vz: 0, r: 0.6 };
      return [
        { id: p.id, x: at.x, z: at.z, ...v },
        { id: p.id, x: soon.x, z: soon.z, ...v },
      ];
    });
  }

  /** Every car and everybody on foot. */
  private everything(dt: number): InTheWay[] {
    const out: InTheWay[] = [...this.crossing];
    const here = new Set<string>();
    for (const car of this.host.cars()) {
      const was = this.was.get(car.id) ?? car;
      const v = { vx: (car.x - was.x) / dt, vz: (car.z - was.z) / dt };
      this.was.set(car.id, { x: car.x, z: car.z });
      here.add(car.id);
      for (const c of carHull(car, CAR_MODELS[car.model].length))
        out.push({ id: car.id, ...c, ...v });
    }
    for (const id of this.was.keys()) if (!here.has(id)) this.was.delete(id);
    const onFoot = (id: string, { x, z }: Point) => out.push({ id, x, z, r: 0.5, vx: 0, vz: 0 });
    for (const m of this.lobby.members.values())
      if (!m.isNpc && !m.carId && !m.homeOf && m.level === 0 && onStreet(m)) onFoot(m.id, m);
    for (const o of this.host.officers()) onFoot('officer', o);
    return out;
  }

  /** A spot along the way, `aside` of the lane (+ right). */
  private at({ path }: Driver, s: number, aside: number): Point {
    const i = Math.max(0, Math.min(path.length - 2, Math.floor(s)));
    const [a, b] = [path[i]!, path[i + 1]!];
    const k = Math.max(0, Math.min(1, s - i));
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const d = Math.hypot(dx, dz) || 1;
    return { x: a.x + dx * k - (dz / d) * aside, z: a.z + dz * k + (dx / d) * aside };
  }

  /** The first thing in the way along here: how far off, and how fast it's going our way. */
  private ahead(
    d: Driver,
    things: InTheWay[],
    reach: number,
    aside: (on: number) => number,
    start: number,
  ): { gap: number; thing: InTheWay; speed: number } | null {
    for (let on = start; on < reach; on++) {
      const p = this.at(d, d.s + on, aside(on));
      let hit: InTheWay | null = null;
      for (const t of things)
        if (Math.hypot(t.x - p.x, t.z - p.z) < t.r + CAR_HALF_WIDTH + 0.15) {
          hit = t;
          break;
        }
      if (!hit) continue;
      const q = this.at(d, d.s + on + 1, aside(on + 1));
      const speed = hit.vx * (q.x - p.x) + hit.vz * (q.z - p.z);
      return { gap: on - start, thing: hit, speed: Math.max(0, Math.min(25, speed)) };
    }
    return null;
  }

  // ---------------------------------------------------------------- driving

  private drive(d: Driver, all: InTheWay[], now: number, dt: number, pace: number): void {
    const { car } = d;
    if (d.hushAt && now >= d.hushAt) this.hush(d);
    if (d.spin) {
      const seconds = (now - d.spin.at) / 1000;
      const { rotY, turn } = d.spin;
      if (seconds >= SPIN_SECONDS) d.spin = null;
      return this.host.move(car, { x: car.x, z: car.z, rotY: rotY + spinAngle(seconds, turn) });
    }
    if (now < d.shakenUntil) {
      if (d.honkAt && now >= d.honkAt) this.honk(d, now, 900);
      return;
    }
    this.plan(d);
    const length = CAR_MODELS[car.model].length;
    /** From its middle to the middle of its front wheels, which is what'd hit something. */
    const nose = length / 2 - CAR_HALF_WIDTH;
    const things = all.filter((t) => t.id !== car.id && Math.hypot(t.x - car.x, t.z - car.z) < 62);
    const toStop = (gap: number, theirs = 0) =>
      Math.sqrt(theirs ** 2 + 2 * BRAKE * Math.max(0, gap));

    // Out of the way of a siren coming up.
    const siren = [...this.host.cars()].some(
      (c) => c.siren && Math.hypot(c.x - car.x, c.z - car.z) < 28 && this.fast(c, all),
    );
    let want = d.cruise * pace * (siren ? 0.35 : 1);
    if (d.passing && d.s > d.passing.until) d.passing = null;
    const target = d.passing ? PASS_BY : siren ? 0.5 : 0;
    const drift = (on: number) =>
      d.aside + Math.max(-DRIFT * on, Math.min(DRIFT * on, target - d.aside));

    // Bends, and taking turns at junctions.
    for (let on = 0; on < 14; on++)
      if (d.path[Math.floor(d.s) + on]?.bend) want = Math.min(want, BEND_SPEED + on * 0.5);
    while (d.junctions[0] && d.s > d.junctions[0].to + nose) {
      const { id } = d.junctions.shift()!;
      this.turns.get(id)?.delete(d);
    }
    // Whatever's in the way.
    const reach = nose + 5 + d.speed ** 2 / (2 * BRAKE) + 6;
    const { passing } = d;
    const inWay = passing ? things.filter((t) => t.id !== passing.id) : things;
    const block = this.ahead(d, inWay, reach, drift, nose);
    if (block) want = Math.min(want, toStop(block.gap - STOP_SHORT, block.speed));
    const next = d.junctions[0];
    let held = false;
    if (next) {
      const off = next.from - d.s - length / 2;
      // It's whoever's at the front of the queue that goes, and only if they can.
      const stuck = !!block && block.gap < off + length / 2 && block.speed < 1;
      const going = this.turns.get(next.id) ?? new Map<Driver, LaneJunction>();
      this.turns.set(next.id, going);
      // Where they wait for their turn, too.
      const line = next.lights ? STOP_LINE : 0.5;
      const red = this.redLight(d, next, off, now);
      if (red) {
        going.delete(d);
        want = Math.min(want, toStop(off - STOP_LINE));
        held = off < STOP_LINE + 3;
      } else if (going.has(d) && stuck && off > 0) going.delete(d);
      else if (off < 14 && !stuck && this.mayGo(next, going)) going.set(d, next);
      if (!red && off > -2 && !going.has(d)) {
        want = Math.min(want, toStop(off - line));
        held = off < line + 3;
      }
    }
    if (block && d.speed < 0.5 && !held) this.wait(d, block.thing.id, things, now, dt);
    else d.waited = 0;

    d.speed += Math.max(-BRAKE * 2 * dt, Math.min(GAS * dt, want - d.speed));
    // (The last bit of a stop.)
    if (want < 0.3 && d.speed < 0.6) d.speed = 0;
    const go = d.speed * dt;
    if (go < 0.001) return;
    const before = d.aside;
    d.aside = drift(go);
    d.s += go;
    const at = this.at(d, d.s, d.aside);
    const [back, front] = [this.at(d, Math.max(0, d.s - 1.4), 0), this.at(d, d.s + 1.4, 0)];
    const lean = Math.atan((d.aside - before) / go);
    this.host.move(car, {
      ...at,
      rotY: Math.atan2(front.x - back.x, front.z - back.z) - lean,
    });
  }

  /** Whether nobody going through the junction would be in their way. */
  private mayGo(next: LaneJunction, going: Map<Driver, LaneJunction>): boolean {
    for (const other of going.values()) {
      if (!next.lights || other.along !== next.along) return false;
      // Straight on behind one another's fine (a car slowing to turn could get clipped)...
      if (other.dir === next.dir && (other.turn || next.turn)) return false;
      // ...and so is passing, but not turning left across them.
      if (other.dir !== next.dir && (other.turn === 'left' || next.turn === 'left')) return false;
    }
    return true;
  }

  /** Whether the lights are against them: not if they're too close to stop, or over the line. */
  private redLight(d: Driver, { lights, along }: LaneJunction, off: number, now: number): boolean {
    if (!lights || off > 45) return false;
    const color = signalColor(lights, along, now);
    if (color === 'green') return false;
    const room = off - STOP_LINE;
    const needed = d.speed ** 2 / (2 * BRAKE);
    return room > (color === 'red' ? needed / 2 : needed) - 1.2;
  }

  private fast(car: Car, all: InTheWay[]): boolean {
    const t = all.find((o) => o.id === car.id);
    return !!t && Math.hypot(t.vx, t.vz) > 5;
  }

  /** Stuck behind something. Honk, then see about getting round it. */
  private wait(d: Driver, id: string, things: InTheWay[], now: number, dt: number): void {
    d.waited += dt;
    // (No use honking at a queue, or at somebody on the crossing.)
    const queue = this.drivers.some((o) => o.car.id === id && !o.spin && now >= o.shakenUntil);
    if (queue || id.startsWith('townie-')) return;
    if (d.waited > HONK_AFTER && now >= d.honkAt) this.honk(d, now, 350 + randomInt(500));
    if (d.waited < PASS_AFTER || d.passing) return;
    const from = Math.floor(d.s);
    if (d.junctions[0] && d.junctions[0].from - d.s < 26) return;
    if (d.path.slice(from, from + 28).some((p) => p.bend)) return;
    const others = things.filter((t) => t.id !== id);
    // The other lane has to be clear, further off if something's coming down it.
    if (this.ahead(d, others, 28, () => PASS_BY, -3)) return;
    const coming = others.filter((t) => Math.hypot(t.vx, t.vz) > 1);
    if (this.ahead(d, coming, 58, () => PASS_BY, 28)) return;
    d.passing = { id, until: d.s + 15 };
  }

  private honk(d: Driver, now: number, ms: number): void {
    d.honkAt = now + 4000 + randomInt(4000);
    d.hushAt = now + ms;
    d.car.honking = true;
    this.lobby.broadcast({ type: 'honk', carId: d.car.id, on: true });
  }

  private hush(d: Driver): void {
    d.hushAt = 0;
    if (!d.car.honking) return;
    d.car.honking = false;
    this.lobby.broadcast({ type: 'honk', carId: d.car.id, on: false });
  }
}
