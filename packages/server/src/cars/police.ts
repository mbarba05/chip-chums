/**
 * The police. A crime puts stars on whoever did it, and a car or more on their tail for each.
 * A car alarm only brings one to have a look: it's got to find whoever did it still about.
 * Police cars are driven here, by the same rules as anyone's: along the streets to where you
 * were last seen, then straight at you once they can see you, and into you if you're wanted
 * badly enough. Once you've stopped (or you're on foot) the officer jumps out and runs at you:
 * if they get hold of you, you're busted.
 */
import {
  BLOCK_CARS,
  BLOCK_STARS,
  BUST_SPEED,
  CALL_MS,
  CAR_MODELS,
  CRIME_HEAT,
  CRIME_NEWS,
  DOOR_REACH,
  DRAG_OUT_MS,
  FINE_PER_STAR,
  GRAB_MS,
  GRAB_REACH,
  HEAT_PER_STAR,
  OFFICER_DAMAGE,
  OFFICER_DOWN_MS,
  OFFICER_HEALTH,
  OFFICER_RANGE,
  OFFICER_SHOT_MS,
  GUN_HEIGHT,
  SHOOT_STARS,
  officerAim,
  shotReach,
  LOOK_MS,
  MAX_STARS,
  OFFICER_SPEED,
  POLICE_CARS,
  POLICE_NEAR,
  POLICE_SIGHT,
  POLICE_SPEED,
  RAM_AGAIN_MS,
  RAM_STARS,
  SLAP_DOWN_MS,
  SLAP_REACH,
  SPIN_SECONDS,
  SHOP_INTERIORS,
  JUNCTIONS,
  LANE_ROAD,
  STREET_LINES,
  hitsObstacle,
  onLine,
  SUSPECT_MS,
  SUSPECT_REACH,
  carHull,
  clearView,
  isBoatId,
  offshore,
  wading,
  isIndoors,
  loseAfter,
  routeTo,
  slapLanding,
  spinAngle,
  starsFor,
  stepCar,
  stepMovement,
  streetSpots,
  type Circle,
  type Crime,
  type OfficerSnapshot,
} from '@chip-chums/shared';
import { SERVER_CONFIG } from '../config';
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
  /** Where they were a tick ago, about how fast they're going, and which way (m/s). */
  was: Point;
  speed: number;
  going: Point;
  /** When they were last rammed. */
  rammedAt: number;
  /** When someone last rang in with which way they'd gone. */
  toldAt: number;
  /** When there can next be a roadblock for them. */
  blockAt: number;
  /** When the next police car may turn up. */
  nextCarAt: number;
  /** When being chased next counts against them. */
  worseAt: number;
  /** What the client was last told. */
  told: string;
}

/** A car alarm that's gone off, for the police to look into. */
interface Scene {
  at: Point;
  calledAt: number;
  /** When a police car got there; null till then. */
  thereAt: number | null;
  /** Who really did it (the police don't know), and how long they've been in plain view (ms). */
  culprits: Map<Session, number>;
}

/** An officer out of the car. */
interface Officer extends Point {
  rotY: number;
  doing: OfficerSnapshot['doing'];
  /** How long they've had hold of whoever it is (ms). */
  held: number;
  downUntil: number;
  health: number;
  /** When their next shot's lined up. */
  shotAt: number;
  /** Since when they've been heading back to the car. */
  backAt: number;
  /** Held up by something (s): so off to one side for a bit. */
  stuck: number;
  aside: { until: number; by: number };
  /** How many times in a row that's happened: further each time, one side then the other. */
  tries: number;
}

/** A police car and what it's up to. */
interface Patrol {
  car: Car;
  speed: number;
  /** Who it's after; null when it's giving up and driving off. */
  after: string | null;
  /** The alarm it's looking into, if that's what it's out for. */
  scene: Scene | null;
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
  /** Parked across the road: where its officer stands, facing where, and until when. */
  block: (Point & { rotY: number; until: number }) | null;
  /** Out of the car, if they are. */
  officer: Officer | null;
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
  /** Send a car spinning, unless it's only just come out of one. */
  ram(by: Car, car: Car, turn: 1 | -1): boolean;
  /** Take the money and whatever they stole, and get them out of the car. Returns the fine paid. */
  arrest(session: Session, fine: number): { fine: number; impounded: boolean };
  /** A shot's hit them. True if that was the last of their health. */
  hurt(session: Session, amount: number): boolean;
}

/** Never more of them than this in one town, however many are wanted. */
const MOST_CARS = 8;
/** They turn up this far from where you were last seen (m), and no nearer than that to anyone. */
const ARRIVE = { from: 80, to: 135 };
/** One at a time, this long apart (ms), by stars: they come at you one by one, not all at once. */
const ARRIVE_EVERY_MS = [3500, 3500, 3500, 3500, 2000, 1500] as const;
/** Nobody sees one turn up: cars are drawn from this far off (m). */
const IN_VIEW = 130;
/** And no further than this to drive (m), if there's anywhere: the next street over can be miles round. */
const SHORT_DRIVE = 170;
/** Two never turn up nearer each other than this (m). */
const APART = 24;
/** Someone going at least this fast (m/s) is headed off: this share (%) turn up in front, by stars. */
const HEAD_OFF_SPEED = 8;
const HEAD_OFF = [40, 40, 40, 45, 65, 80] as const;
/** Nothing else this near the middle of the gap they leave (m): room to line up and get through. */
const GAP_CLEAR = 9;
/**
 * Out of sight but tearing through town, people ring in with which way they went, this often
 * (ms), from this many stars. It only tells the police where to look: the time to lose them still runs.
 */
const RING_IN_MS = 12_000;
const RING_IN_STARS = 3;
/**
 * A roadblock goes up this far ahead (m), beyond where cars are drawn; clear of junctions by
 * this much. It stays this long (ms), or till they're past it, and the next is this long after.
 */
const BLOCK_AHEAD = { from: 118, to: 150 };
const BLOCK_CLEAR = 20;
const BLOCK_MS = 25_000;
const BLOCK_AGAIN_MS = 25_000;
/** Getting nowhere this long (s), whatever it tries: it's jammed in, so another takes over. */
const JAMMED = 7;
/** Further behind than this (m), a police car gives up its place to another. */
const LEFT_BEHIND = 150;
/** Being chased this long adds HEAT_PER_CHASE, up to four stars: the fifth has to be earned. */
const CHASE_MS = 40_000;
const HEAT_PER_CHASE = 50;
/** Heat short of a star is forgotten this fast (a second). */
const COOLING = 1.5;
/** How often each car plans its way again (ms). */
const PLAN_MS = 400;
/** After giving up they drive about this long, then go (ms). */
const LEAVE_MS = 10_000;
/** Alarms this near each other (m) are all one thing to look into. */
const SAME_SCENE = 40;
/** They pull up this far from the car (m)... */
const PULL_UP = 11;
/** ...or, if they can't get that near, wherever they've come to a stop within this (m). */
const NEAR_ENOUGH = 28;
/** Can't get there in this long (ms): never mind. */
const TOO_LATE_MS = 60_000;

/** Pulled up this near someone who's stopped or on foot (m), the officer gets out. */
const GET_OUT = 14;
/** They give up running after someone this far off (m), or this long out of sight (ms). */
const RUN_FOR = 26;
/** Level enough along the beach with someone out at sea (m). */
const ABREAST = 12;
const OUT_OF_SIGHT_MS = 3500;
/** Back at the car: near enough to get in (m), or this long trying (ms). */
const GET_IN = 2.3;
const BACK_MS = 9000;
/** They make sure of a clear run at you for this far (m). */
const CLEAR_RUN = 24;
/** How far ahead of you each car aims (s), so they cut you off instead of queueing up behind. */
const LEAD = [0.25, 0.9, 0.5, 1.3, 0.7];

export class Police {
  private readonly wanted = new Map<string, Wanted>();
  private readonly patrols: Patrol[] = [];
  private readonly scenes: Scene[] = [];
  private last = 0;

  constructor(
    private readonly lobby: Lobby,
    private readonly host: PoliceHost,
  ) {}

  stars(id: string): number {
    return starsFor(this.wanted.get(id)?.heat ?? 0);
  }

  /** Where the officers on foot are. */
  officers(): Point[] {
    return this.patrols.flatMap((p) => p.officer ?? []);
  }

  /** Someone drove off in a car that isn't theirs. It only matters if the police saw. */
  theft(session: Session): void {
    if (this.watched(session)) this.crime(session, 'theft');
  }

  /** Someone set off a car's alarm: unless they were seen at it, the police come for a look. */
  alarm(session: Session, at: Point): void {
    if (session.isNpc) return;
    if (this.watched(session)) return this.crime(session, 'alarm');
    let scene = this.scenes.find((s) => Math.hypot(s.at.x - at.x, s.at.z - at.z) < SAME_SCENE);
    if (!scene) {
      scene = {
        at: { x: at.x, z: at.z },
        calledAt: this.host.now(),
        thereAt: null,
        culprits: new Map(),
      };
      this.scenes.push(scene);
    }
    scene.culprits.set(session, 0);
    this.hint(session, 'Someone heard that alarm and called the police: get out of here!');
  }

  /** They know just where this one is (in the bank, say), so there's no waiting it out there. */
  know(session: Session): void {
    const w = this.wanted.get(session.id);
    if (!w) return;
    w.seenAt = this.host.now();
    w.lastSeen = { x: session.x, z: session.z };
  }

  /** Is any police car watching them right now? */
  watched(session: Session): boolean {
    return this.outside(session) && this.patrols.some((p) => this.sees(p, session));
  }

  private sees({ car, spin, officer }: Patrol, at: Point): boolean {
    if (spin || officer?.doing === 'down') return false;
    const from = officer ?? car;
    const d = Math.hypot(from.x - at.x, from.z - at.z);
    return d < POLICE_NEAR || (d < POLICE_SIGHT && clearView(from, at));
  }

  /** Word of an alarm they set off, which changes nothing about their stars. */
  private hint(session: Session, why: string): void {
    const w = this.wanted.get(session.id);
    session.send({
      type: 'wanted',
      stars: starsFor(w?.heat ?? 0),
      seen: w?.seen ?? false,
      why,
      looking: true,
    });
  }

  /** Someone broke the law, and it's known who. */
  crime(session: Session, crime: Crime, why = CRIME_NEWS[crime]): void {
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
        was: at,
        speed: 0,
        going: { x: 0, z: 0 },
        rammedAt: -Infinity,
        toldAt: now,
        blockAt: now + 8000,
        nextCarAt: 0,
        worseAt: now + CHASE_MS,
        told: '',
      };
      this.wanted.set(session.id, w);
    }
    const before = starsFor(w.heat);
    w.heat = Math.min(MAX_STARS * HEAT_PER_STAR + HEAT_PER_STAR / 2, w.heat + CRIME_HEAT[crime]);
    w.lastSeen = at;
    w.seenAt = now;
    if (starsFor(w.heat) > before) this.tell(w, why);
  }

  /** They're off the hook (new plates, a new coat of paint), or they've left. */
  clear(id: string, why?: string): void {
    for (const s of this.scenes)
      for (const c of [...s.culprits.keys()]) if (c.id === id) s.culprits.delete(c);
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

  /** Someone slapped an officer. False if they weren't near enough. */
  slapped(by: Session, id: string, reach: number): boolean {
    const o = this.patrols.find((p) => p.car.id === id)?.officer;
    if (!o || o.doing === 'down') return true;
    const { layout } = this.lobby;
    const far = Math.hypot(o.x - by.x, o.z - by.z);
    if (by.level !== 0 || far > SLAP_REACH + SERVER_CONFIG.moveTolerance) return false;
    const from = { x: o.x, z: o.z };
    const to = slapLanding(layout, by, { ...from, level: 0 }, by.rotY, reach);
    Object.assign(o, { x: to.x, z: to.z, doing: 'down', held: 0 });
    o.downUntil = this.host.now() + SLAP_DOWN_MS;
    const at = { x: to.x, z: to.z };
    this.lobby.broadcast({ type: 'slapped', by: by.id, target: id, from, to: at });
    this.crime(by, 'slapPolice');
    return true;
  }

  /** Where an officer is, if they're out of the car and on their feet. */
  officerAt(id: string): Point | null {
    const o = this.patrols.find((p) => p.car.id === id)?.officer;
    return o && o.doing !== 'down' ? { x: o.x, z: o.z } : null;
  }

  /** Someone's shot an officer: enough of that and they're down for a while. */
  shot(by: Session, id: string, damage: number): void {
    const o = this.patrols.find((p) => p.car.id === id)?.officer;
    if (!o || o.doing === 'down') return;
    o.health -= damage;
    o.held = 0;
    if (o.health > 0) return;
    const from = { x: o.x, z: o.z };
    const flat = slapLanding(this.lobby.layout, by, { ...from, level: 0 }, by.rotY, 1.5);
    const to = { x: flat.x, z: flat.z };
    Object.assign(o, { ...to, doing: 'down', health: OFFICER_HEALTH });
    o.downUntil = this.host.now() + OFFICER_DOWN_MS;
    this.lobby.broadcast({
      type: 'slapped',
      shot: true,
      downMs: OFFICER_DOWN_MS,
      by: by.id,
      target: id,
      from,
      to,
    });
  }

  /** An officer standing and shooting. False if they'd do better to run. */
  private shootAt(o: Officer, id: string, w: Wanted, now: number): boolean {
    const stars = starsFor(w.heat);
    const { session, was } = w;
    const [dx, dz] = [was.x - o.x, was.z - o.z];
    const d = Math.hypot(dx, dz);
    const { layout } = this.lobby;
    if (stars < SHOOT_STARS || !w.seen || d < OFFICER_RANGE.from || d > OFFICER_RANGE.to)
      return false;
    // Not someone who's already down: go and get them.
    if (now < session.knockedUntil) return false;
    if (shotReach(layout, o, { x: dx / d, z: dz / d }, d) < d - 1) return false;
    if (o.doing !== 'shoot') o.shotAt = now + OFFICER_SHOT_MS;
    Object.assign(o, { doing: 'shoot', held: 0, rotY: Math.atan2(dx, dz) });
    if (now < o.shotAt) return true;
    o.shotAt = now + OFFICER_SHOT_MS;
    const good = randomInt(1000) / 1000 < officerAim(d, w.speed);
    // (A miss goes by one side or the other.)
    const wide = good ? 0 : randomInt(2) ? 1.1 : -1.1;
    const round = (n: number) => Math.round(n * 100) / 100;
    this.lobby.broadcast({
      type: 'shots',
      by: id,
      gun: 'pistol',
      ends: [
        [round(was.x + (dz / d) * wide), good ? GUN_HEIGHT : 1.9, round(was.z - (dx / d) * wide)],
      ],
      hit: good ? [session.id] : [],
      aimedAt: { id: session.id, x: round(was.x), z: round(was.z) },
    });
    if (good && this.host.hurt(session, OFFICER_DAMAGE)) this.bust(w, stars);
    return true;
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
    if (!dt || (!this.wanted.size && !this.patrols.length && !this.scenes.length)) return;
    for (const w of [...this.wanted.values()]) this.watch(w, now, dt);
    for (const s of [...this.scenes]) this.investigate(s, now, dt);
    this.muster(now);
    for (const w of this.wanted.values()) this.blockRoad(w, now);
    for (const p of [...this.patrols]) this.drive(p, now, dt);
    this.showOfficers();
  }

  /** Can they be seen (or caught) at all? Not indoors, at home, upstairs or in the air. (In a boat, yes.) */
  outside(session: Session): boolean {
    const flying =
      session.carId !== null &&
      !isBoatId(session.carId) &&
      ![...this.host.cars()].some((c) => c.id === session.carId);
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

  /** Send a car to an alarm, and once it's there, see who's hanging about. */
  private investigate(s: Scene, now: number, dt: number): void {
    if (now - s.calledAt < CALL_MS) return;
    const patrol = this.patrols.find((p) => p.scene === s);
    if (!patrol) {
      if (s.thereAt !== null || now - s.calledAt > TOO_LATE_MS) return this.close(s, now);
      const idle = this.patrols.find((p) => p.after === null && !p.scene);
      if (idle) {
        idle.scene = s;
        idle.planAt = 0;
        idle.car.siren = true;
        this.host.changed(idle.car);
      } else this.arrive(s.at, { scene: s });
      return;
    }
    if (s.thereAt === null) {
      const d = Math.hypot(patrol.car.x - s.at.x, patrol.car.z - s.at.z);
      if (d < PULL_UP || (d < NEAR_ENOUGH && patrol.still > 1.5)) s.thereAt = now;
      else if (now - s.calledAt > TOO_LATE_MS) this.close(s, now);
      return;
    }
    for (const [session, ms] of s.culprits) {
      const near = Math.hypot(session.x - s.at.x, session.z - s.at.z) < SUSPECT_REACH;
      const spotted = near && this.outside(session) && this.sees(patrol, session);
      const looked = spotted ? ms + dt * 1000 : 0;
      s.culprits.set(session, looked);
      if (looked < SUSPECT_MS) continue;
      s.culprits.delete(session);
      // This car's the one that goes after them.
      if (patrol.after === null) {
        patrol.scene = null;
        patrol.after = session.id;
        patrol.planAt = 0;
      }
      this.crime(session, 'alarm', 'The police found you by that car, and worked it out!');
    }
    if (patrol.after !== null || now - s.thereAt > LOOK_MS) this.close(s, now);
  }

  /** That's that: nobody (else) to be found. */
  private close(s: Scene, now: number): void {
    this.scenes.splice(this.scenes.indexOf(s), 1);
    for (const session of s.culprits.keys())
      this.hint(session, 'The police never found out who set off that alarm');
    for (const p of this.patrols) if (p.scene === s) this.standDown(p, now);
  }

  private watch(w: Wanted, now: number, dt: number): void {
    const { session } = w;
    const at = { x: session.x, z: session.z };
    // (Averaged over a few ticks: positions come in fits and starts.)
    const going = Math.hypot(at.x - w.was.x, at.z - w.was.z) / dt;
    const ease = Math.min(1, dt * 5);
    w.speed += (going - w.speed) * ease;
    w.going.x += ((at.x - w.was.x) / dt - w.going.x) * ease;
    w.going.z += ((at.z - w.was.z) / dt - w.going.z) * ease;
    w.was = at;
    const stars = starsFor(w.heat);
    if (!stars) {
      w.heat -= COOLING * dt;
      if (w.heat <= 0) this.wanted.delete(session.id);
      return;
    }
    const out = this.outside(session);
    const after = this.patrols.filter((p) => p.after === session.id);
    w.seen = out && after.some((p) => this.sees(p, at));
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
      const talkedOf = stars >= RING_IN_STARS && now - w.toldAt > RING_IN_MS;
      if (out && session.carId && w.speed > HEAD_OFF_SPEED && talkedOf) {
        w.toldAt = now;
        w.lastSeen = at;
      }
    }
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
    p.scene = null;
    p.block = null;
    p.goneAt = now + LEAVE_MS;
    p.planAt = 0;
    p.car.siren = false;
    this.host.changed(p.car);
  }

  /** Send as many cars as the stars call for: ones already out and idle first. */
  private muster(now: number): void {
    for (const w of this.wanted.values()) {
      const need = POLICE_CARS[starsFor(w.heat)]!;
      let have = this.patrols.filter((p) => p.after === w.session.id && !p.block).length;
      for (; have < need; have++) {
        const idle = this.patrols.find((p) => p.after === null && !p.scene);
        if (idle) {
          idle.after = w.session.id;
          idle.car.siren = true;
          this.host.changed(idle.car);
          continue;
        }
        if (now < w.nextCarAt) break;
        if (!this.arrive(w.lastSeen, { after: w.session.id }, w)) break;
        w.nextCarAt = now + ARRIVE_EVERY_MS[starsFor(w.heat)]!;
      }
    }
  }

  /**
   * Across the road in front of someone getting away: only on the street they're on, and only
   * so far ahead that nobody sees it put there.
   */
  private blockRoad(w: Wanted, now: number): void {
    const stars = starsFor(w.heat);
    if (stars < BLOCK_STARS || now < w.blockAt || !w.seen || !w.session.carId) return;
    if (w.speed < HEAD_OFF_SPEED || this.patrols.some((p) => p.block)) return;
    const cars = BLOCK_CARS[stars]!;
    if (this.patrols.length + cars > MOST_CARS) return;
    w.blockAt = now + 1000; // (nowhere to put it: look again in a moment)
    const line = STREET_LINES.findIndex((l) => {
      const [t, across, along] =
        l.along === 'x' ? [w.was.x, w.was.z, w.going.x] : [w.was.z, w.was.x, w.going.z];
      return (
        Math.abs(across - l.at) < LANE_ROAD / 2 + 2 &&
        t > l.from &&
        t < l.to &&
        Math.abs(along) > w.speed * 0.8
      );
    });
    const l = STREET_LINES[line];
    if (!l) return;
    const alongX = l.along === 'x';
    const dir = Math.sign(alongX ? w.going.x : w.going.z);
    const here = alongX ? w.was.x : w.was.z;
    const meets = JUNCTIONS.filter((j) => j.lines.includes(line)).map((j) =>
      alongX ? j.at.x : j.at.z,
    );
    const people = [...this.lobby.members.values()].filter((m) => !m.isNpc);
    for (let far: number = BLOCK_AHEAD.from; far <= BLOCK_AHEAD.to; far += 4) {
      const t = here + dir * far;
      if (t < l.from + BLOCK_CLEAR || t > l.to - BLOCK_CLEAR) return;
      if (meets.some((m) => Math.abs(m - t) < BLOCK_CLEAR)) continue;
      const at = onLine(l, t);
      if (people.some((p) => Math.hypot(p.x - at.x, p.z - at.z) < BLOCK_AHEAD.from - 5)) continue;
      // Side by side across it: two leave a gap at one side or the other, if nothing's in it.
      const luck = randomInt(2) ? 1 : -1;
      const side = [luck, -luck].find((s) => {
        const gap = alongX ? { x: at.x, z: at.z + 5 * s } : { x: at.x + 5 * s, z: at.z };
        return ![...this.host.cars()].some((c) => Math.hypot(c.x - gap.x, c.z - gap.z) < GAP_CLEAR);
      });
      if (cars === 2 && !side) continue;
      const spots = cars === 3 ? [-4.7, 0, 4.7] : [-4.4 * side!, 0.4 * side!];
      const across = alongX ? 0 : Math.PI / 2;
      const spawned = spots.map((off) =>
        this.host.spawn({
          x: at.x + (alongX ? 0 : off),
          z: at.z + (alongX ? off : 0),
          rotY: across + (randomInt(100) / 100 - 0.5) * 0.3,
        }),
      );
      // Something parked in the way: somewhere else, then.
      if (spawned.some((c) => !c)) {
        for (const c of spawned) if (c) this.host.remove(c);
        continue;
      }
      for (const car of spawned) {
        const p = this.patrolOf(car!, { after: w.session.id });
        // The officer's behind the car, looking over it at whoever's coming.
        const post = { x: car!.x + (alongX ? dir * 2.4 : 0), z: car!.z + (alongX ? 0 : dir * 2.4) };
        const rotY = alongX ? (-dir * Math.PI) / 2 : dir > 0 ? Math.PI : 0;
        this.getOut(p, now, 'look');
        Object.assign(p.officer!, { ...post, rotY });
        p.block = { ...post, rotY, until: now + BLOCK_MS };
      }
      w.blockAt = now + BLOCK_AGAIN_MS;
      this.tell(w, 'They’ve blocked the road ahead!');
      return;
    }
  }

  /** Has a roadblock done all it can? Then they pack up: chasing if they're needed, or home. */
  private packUp(p: Patrol, w: Wanted, now: number): void {
    const b = p.block!;
    const off = { x: w.was.x - b.x, z: w.was.z - b.z };
    // (They face whoever's coming: behind them is past.)
    const past = off.x * Math.sin(b.rotY) + off.z * Math.cos(b.rotY) < -12;
    if (now < b.until && !past) return;
    p.block = null;
    const chasing = this.patrols.filter((o) => o.after === p.after && !o.block && o !== p).length;
    if (chasing >= POLICE_CARS[starsFor(w.heat)]!) this.standDown(p, now);
  }

  /**
   * Where a police car could turn up: on a street, not too near, and out of everybody's sight.
   * Nowhere like that just now? Then none does, till there is.
   */
  private arrival(near: Point, going?: Point, headOff = 0): (Point & { rotY: number }) | null {
    const people = [...this.lobby.members.values()].filter((m) => !m.isNpc);
    const spots = streetSpots()
      .map((s) => ({ s, d: Math.hypot(s.x - near.x, s.z - near.z) }))
      .filter(
        ({ s, d }) =>
          d >= ARRIVE.from &&
          d <= ARRIVE.to &&
          !people.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < ARRIVE.from) &&
          !this.patrols.some((p) => Math.hypot(p.car.x - s.x, p.car.z - s.z) < APART),
      );
    const hidden = spots.filter(
      ({ s }) => !people.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < IN_VIEW && clearView(p, s)),
    );
    // Someone going fast is mostly met from in front: from behind they'd never be caught.
    const speed = going ? Math.hypot(going.x, going.z) : 0;
    const ahead =
      going && speed > HEAD_OFF_SPEED && randomInt(100) < headOff
        ? hidden.filter(
            ({ s, d }) => (s.x - near.x) * going.x + (s.z - near.z) * going.z > 0.5 * d * speed,
          )
        : [];
    // (Otherwise from any of them, so they come at you from all sides.)
    let best: { s: Point; way: Point[]; long: number } | null = null;
    for (const from of [ahead, hidden]) {
      const left = [...from];
      while (left.length && (best?.long ?? Infinity) > SHORT_DRIVE) {
        const { s } = left.splice(randomInt(left.length), 1)[0]!;
        const way = routeTo(s, near);
        const long = way.reduce((sum, p, i) => {
          const q = way[i - 1] ?? p;
          return sum + Math.hypot(p.x - q.x, p.z - q.z);
        }, 0);
        if (!best || long < best.long) best = { s, way, long };
      }
    }
    if (!best) return null;
    // Facing the way it'll set off.
    const to = best.way[1] ?? near;
    return { x: best.s.x, z: best.s.z, rotY: Math.atan2(to.x - best.s.x, to.z - best.s.z) };
  }

  private arrive(near: Point, job: { after?: string; scene?: Scene }, w?: Wanted): boolean {
    if (this.patrols.length >= MOST_CARS) return false;
    const pose = this.arrival(near, w?.going, HEAD_OFF[starsFor(w?.heat ?? 0)]);
    const car = pose && this.host.spawn(pose);
    if (!car) return false;
    this.patrolOf(car, job);
    return true;
  }

  private patrolOf(car: Car, job: { after?: string; scene?: Scene }): Patrol {
    const p: Patrol = {
      car,
      speed: 0,
      after: job.after ?? null,
      scene: job.scene ?? null,
      way: [],
      planAt: 0,
      still: 0,
      at: { x: car.x, z: car.z },
      stuck: 0,
      backUntil: 0,
      backTurn: 1,
      goneAt: 0,
      block: null,
      officer: null,
      spin: null,
    };
    this.patrols.push(p);
    return p;
  }

  /** Tell everyone where the officers on foot are (and once more when there are none). */
  private anyOut = false;
  private showOfficers(): void {
    const round = (n: number) => Math.round(n * 100) / 100;
    const officers = this.patrols.flatMap(({ car, officer: o }): OfficerSnapshot[] =>
      o ? [{ id: car.id, x: round(o.x), z: round(o.z), rotY: round(o.rotY), doing: o.doing }] : [],
    );
    if (officers.length || this.anyOut) this.lobby.broadcast({ type: 'officers', officers });
    this.anyOut = officers.length > 0;
  }

  private getOut(p: Patrol, now: number, doing: Officer['doing']): void {
    const { car } = p;
    p.speed = 0;
    // Out of the driver's door.
    const side = { x: Math.cos(car.rotY) * 1.7, z: -Math.sin(car.rotY) * 1.7 };
    const at = stepMovement(this.lobby.layout, car.x, car.z, side.x, side.z);
    p.officer = {
      x: at.x,
      z: at.z,
      rotY: car.rotY,
      doing,
      held: 0,
      downUntil: 0,
      health: OFFICER_HEALTH,
      shotAt: 0,
      backAt: now,
      stuck: 0,
      aside: { until: 0, by: 0 },
      tries: 0,
    };
  }

  /** An officer on foot, for a tick: after somebody, looking round, or going back to the car. */
  private walk(p: Patrol, o: Officer, w: Wanted | undefined, now: number, dt: number): void {
    const { car } = p;
    if (now < o.downUntil) return;
    if (o.doing === 'down') o.doing = 'back';
    const chasing = o.doing === 'chase' || o.doing === 'grab' || o.doing === 'shoot';
    let to: Point = car;
    let speed: number = OFFICER_SPEED[0];
    let doing: Officer['doing'] = 'back';
    if (w) {
      const { was } = w;
      const off = Math.hypot(was.x - o.x, was.z - o.z);
      const drivingOff = w.session.carId !== null && w.speed > BUST_SPEED * 2;
      const worthIt = off < (chasing ? RUN_FOR : GET_OUT) && !(drivingOff && off > 5);
      if (worthIt && (w.seen || (chasing && now - w.seenAt < OUT_OF_SIGHT_MS))) {
        to = w.seen ? was : w.lastSeen;
        speed = OFFICER_SPEED[starsFor(w.heat)]!;
        doing = 'chase';
      }
    } else if (p.scene) {
      // Round and round the car whose alarm it was.
      const { at } = p.scene;
      const angle = Math.atan2(o.x - at.x, o.z - at.z) + 0.5;
      to = { x: at.x + Math.sin(angle) * 3.4, z: at.z + Math.cos(angle) * 3.4 };
      speed = 2.6;
      doing = 'look';
    }
    if (p.block && doing === 'back') {
      // At a roadblock: over the car at them as they come, and otherwise wait.
      if (w && this.shootAt(o, car.id, w, now)) return;
      const { x, z, rotY } = p.block;
      if (Math.hypot(x - o.x, z - o.z) < 0.6) {
        Object.assign(o, { doing: 'look', rotY, held: 0 });
        return;
      }
      to = p.block;
      doing = 'look';
    }
    if (doing === 'chase' && w && this.shootAt(o, car.id, w, now)) return;
    if (doing === 'chase' && w && this.grab(o, w, dt)) return;
    if (doing === 'back' && o.doing !== 'back') o.backAt = now;
    o.doing = doing === 'chase' && o.held > 0 ? 'grab' : doing;
    const d = Math.hypot(to.x - o.x, to.z - o.z);
    if (doing === 'back' && (d < GET_IN || now - o.backAt > BACK_MS)) {
      p.officer = null;
      p.planAt = 0;
      p.still = 0;
      if (!w) p.goneAt = Math.max(p.goneAt, now + LEAVE_MS / 2);
      return;
    }
    const go = Math.min(speed * dt, Math.max(0, doing === 'chase' ? d - 1.15 : d));
    if (go < 0.01) return;
    const facing = Math.atan2(to.x - o.x, to.z - o.z);
    const way = facing + (now < o.aside.until ? o.aside.by : 0);
    const { layout } = this.lobby;
    let at = stepMovement(layout, o.x, o.z, Math.sin(way) * go, Math.cos(way) * go);
    // Round cars, not through them.
    for (const other of this.host.cars())
      if (Math.hypot(other.x - at.x, other.z - at.z) < 6)
        for (const c of carHull(other, CAR_MODELS[other.model].length)) {
          const far = Math.hypot(at.x - c.x, at.z - c.z);
          const push = c.r + 0.4 - far;
          if (push > 0 && far > 1e-6)
            at = stepMovement(
              layout,
              at.x,
              at.z,
              ((at.x - c.x) / far) * push,
              ((at.z - c.z) / far) * push,
            );
        }
    // Not up the stairs, nor into the sea: they wait for you at the water's edge.
    if (at.level !== 0 || wading(at.x, at.z)) return;
    const nearer = d - Math.hypot(to.x - at.x, to.z - at.z);
    o.stuck = nearer < go * 0.25 && now >= o.aside.until && o.held === 0 ? o.stuck + dt : 0;
    if (d < 2) o.tries = 0;
    if (o.stuck > 0.3) {
      o.stuck = 0;
      o.tries = Math.min(6, o.tries + 1);
      o.aside = { until: now + 600 * o.tries, by: (o.tries % 2 ? 1 : -1) * 1.5 };
    }
    Object.assign(o, { x: at.x, z: at.z, rotY: way });
  }

  /** Has the officer got hold of them, long enough? Then they're busted. */
  private grab(o: Officer, w: Wanted, dt: number): boolean {
    const { session, was } = w;
    const car = [...this.host.cars()].find((c) => c.id === session.carId);
    const gap = car
      ? Math.min(
          ...carHull(car, CAR_MODELS[car.model].length).map(
            (c) => Math.hypot(c.x - o.x, c.z - o.z) - c.r,
          ),
        )
      : Math.hypot(was.x - o.x, was.z - o.z);
    const got =
      this.outside(session) && (car ? gap < DOOR_REACH && w.speed < BUST_SPEED : gap < GRAB_REACH);
    o.held = got ? o.held + dt * 1000 : 0;
    if (o.held < (car ? DRAG_OUT_MS : GRAB_MS)) return false;
    o.held = 0;
    this.bust(w, starsFor(w.heat));
    return true;
  }

  /** Close enough to a car getting away, and quick enough: send it spinning. */
  private ramThem(p: Patrol, w: Wanted, now: number): void {
    if (starsFor(w.heat) < RAM_STARS || w.speed < 6 || p.speed < 7) return;
    if (now - w.rammedAt < RAM_AGAIN_MS) return;
    const prey = [...this.host.cars()].find((c) => c.id === w.session.carId);
    if (!prey) return;
    const mine = carHull(p.car, CAR_MODELS.policecar.length);
    const theirs = carHull(prey, CAR_MODELS[prey.model].length);
    const touching = mine.some((a) =>
      theirs.some((b) => Math.hypot(a.x - b.x, a.z - b.z) < a.r + b.r + 0.7),
    );
    if (!touching) return;
    // Which side of its middle they caught.
    const left =
      (p.car.x - prey.x) * Math.cos(prey.rotY) - (p.car.z - prey.z) * Math.sin(prey.rotY);
    if (this.host.ram(p.car, prey, left > 0 ? 1 : -1)) w.rammedAt = now;
  }

  /** Where this car should head to catch them: a bit in front, if that's still on the street. */
  private cutOff(p: Patrol, w: Wanted): Point {
    const team = this.patrols.filter((o) => o.after === p.after);
    const lead = w.session.carId ? LEAD[team.indexOf(p) % LEAD.length]! : 0;
    const ahead = { x: w.was.x + w.going.x * lead, z: w.was.z + w.going.z * lead };
    const far = Math.hypot(w.was.x - p.car.x, w.was.z - p.car.z);
    return far > 7 && clearView(w.was, ahead) && clearView(p.car, ahead) ? ahead : w.was;
  }

  private drive(p: Patrol, now: number, dt: number): void {
    const { car } = p;
    if (p.officer) this.walk(p, p.officer, p.after ? this.wanted.get(p.after) : undefined, now, dt);
    // (Looked up again: they may just have been busted.)
    const w = p.after ? this.wanted.get(p.after) : undefined;
    if (p.block && w) this.packUp(p, w, now);
    /** Where it's wanted, if anywhere. */
    const goal = w?.lastSeen ?? p.scene?.at;
    if (!goal) {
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
    const behind = goal ? Math.hypot(goal.x - car.x, goal.z - car.z) : 0;
    /** Stopped at an alarm, having a look round. */
    const looking = !w && !!p.scene && p.scene.thereAt !== null;
    const arrived = behind < 10 || looking;
    if (arrived || Math.hypot(car.x - p.at.x, car.z - p.at.z) > 4) {
      p.still = 0;
      p.at = { x: car.x, z: car.z };
    } else p.still += dt;
    if (
      goal &&
      !p.block &&
      ((w && behind > LEFT_BEHIND) || p.still > JAMMED) &&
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
    // Nobody at the wheel.
    if (p.officer) {
      p.still = 0;
      return;
    }
    if (looking && p.speed < 2) return this.getOut(p, now, 'look');
    const near = w?.seen ? Math.hypot(w.was.x - car.x, w.was.z - car.z) : Infinity;
    /** On foot, or as good as stopped. */
    const catchable = !!w && (w.session.carId === null || w.speed < BUST_SPEED);
    // Whoever it's after is out at sea, straight off from here: this is as far as a car goes.
    const ashore =
      !!w && p.still > 1 && offshore(w.was.x, w.was.z) && Math.abs(w.was.z - car.z) < ABREAST;
    if (ashore) p.speed = 0;
    // (Or the car can't get any nearer: they'll run the rest.)
    const reach = p.still > 2 ? RUN_FOR - 2 : GET_OUT;
    if (catchable && near < reach && p.speed < 2.5) return this.getOut(p, now, 'chase');
    if (ashore) return;
    if (now >= p.planAt) this.plan(p, w, now);
    while (p.way.length > 1 && Math.hypot(p.way[0]!.x - car.x, p.way[0]!.z - car.z) < 5)
      p.way.shift();
    const aim = p.way[0] ?? (looking ? goal : undefined);
    if (!aim) return;
    const d = Math.hypot(aim.x - car.x, aim.z - car.z);
    const turn = (r: number) => Math.atan2(Math.sin(r), Math.cos(r));
    const others = this.inTheWay(car);
    const straight = turn(Math.atan2(aim.x - car.x, aim.z - car.z) - car.rotY);
    const off = straight + this.dodge(car, others, d, w?.seen ? w.session.carId : null);
    const top = POLICE_SPEED[w ? starsFor(w.heat) : p.scene ? 1 : 0] || 10;
    // Slow for corners, and to pull up beside whoever it's after instead of through them.
    let want = top;
    if (Math.abs(off) > 0.5) want = Math.min(want, 7);
    if (p.way.length > 1) want = Math.min(want, 7 + d * 0.9);
    else if (w?.seen && catchable)
      want = Math.min(
        want,
        w.session.carId === null && near < 11 ? 0 : Math.max(0, near - 6) * 1.6,
      );
    else if (w?.seen && starsFor(w.heat) < RAM_STARS)
      want = Math.min(want, w.speed + Math.max(0, near - 4.5) * 1.6);
    else if (w?.seen) want = Math.min(want, Math.max(w.speed + 6, near));
    else if (p.scene) want = Math.min(want, Math.max(0, d - PULL_UP + 3));
    else want = Math.min(want, d);
    if (looking) want = 0;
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
    if (w?.seen) this.ramThem(p, w, now);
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
    const goal = w?.lastSeen ?? p.scene?.at;
    if (!goal) {
      // Off round the town.
      const spots = streetSpots();
      p.way = routeTo(car, spots[randomInt(spots.length)]!).slice(1);
      p.planAt = now + LEAVE_MS;
      return;
    }
    p.planAt = now + PLAN_MS;
    if (w?.seen && clearView(car, w.was) && this.clearRun(car, w.was)) {
      p.way = [this.cutOff(p, w)];
      p.planAt = now + PLAN_MS / 4;
      return;
    }
    const d = Math.hypot(goal.x - car.x, goal.z - car.z);
    if (d > 8) p.way = routeTo(car, goal).slice(1);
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

  /**
   * Nothing solid (a lamp post, a mailbox) between here and there, for the next stretch: cutting
   * a corner over the sidewalk, there often is. Then it's better to keep to the road.
   */
  private clearRun(car: Car, to: Point): boolean {
    const d = Math.hypot(to.x - car.x, to.z - car.z);
    const rotY = Math.atan2(to.x - car.x, to.z - car.z);
    const { length } = CAR_MODELS.policecar;
    for (let far = 2; far < Math.min(d, CLEAR_RUN); far += 1.5) {
      const at = { x: car.x + Math.sin(rotY) * far, z: car.z + Math.cos(rotY) * far, rotY };
      if (hitsObstacle(at, length)) return false;
    }
    return true;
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
