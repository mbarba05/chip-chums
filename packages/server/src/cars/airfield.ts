/**
 * The aircraft at Chip Field, for one lobby: who's in which, hiring and buying them, where
 * they've got to, and getting everybody back down (parachutes included).
 *
 * The pilot's client flies, and this checks it: no further than it could have gone, not inside
 * a building. A pilot counts as "in a car" to the rest of the server (session.carId), so
 * nothing on the ground below can be used from up there.
 */
import {
  AIRCRAFT,
  AIRCRAFT_REACH,
  AIRCRAFT_RETURN_MS,
  AIRCRAFT_STANDS,
  AIR_BOOST,
  CASINO_FLOOR,
  CEILING,
  CHUTE_DRIFT,
  CHUTE_OPENS,
  CHUTE_SINK,
  ROOF_LEVEL,
  SKY,
  floorUnder,
  heightAt,
  hitsBlock,
  landingSpot,
  roofEdge,
  roofSpot,
  terrainHeight,
  type AirMove,
  type AircraftId,
  type AircraftView,
  type ChutePose,
  type ClientMessage,
  type ErrorCode,
} from '@chip-chums/shared';
import { SERVER_CONFIG } from '../config';
import type { Lobby } from '../lobby';
import type { Session } from '../session';
import type { CarLot } from './carLot';

interface Craft extends AircraftView {
  home: { x: number; z: number };
  lastFlyAt: number;
  /** When it was last flown, or left. */
  idleSince: number;
}

interface Chute extends ChutePose {
  lastAt: number;
}

export interface AirfieldHost {
  now(): number;
  fail(session: Session, code: ErrorCode, message: string): void;
  log(session: Session, cashDelta: number): void;
  cars: CarLot;
}

type AirMessage = Extract<
  ClientMessage,
  {
    type:
      | 'boardAircraft'
      | 'buyAircraft'
      | 'fly'
      | 'leaveAircraft'
      | 'crashAircraft'
      | 'chute'
      | 'chuteDown'
      | 'jumpOff';
  }
>;

/** What a pilot under a parachute is "in", as far as the rest of the server's concerned. */
const CHUTE = 'chute';
/** You can climb out of an aircraft that's put down this near to somewhere to stand (m). */
const STEP_OUT = 14;
const round = (n: number) => Math.round(n * 100) / 100;

export class Airfield {
  private readonly crafts = new Map<string, Craft>();
  private readonly chutes = new Map<string, Chute>();
  private readonly moved = new Set<string>();

  constructor(
    private readonly lobby: Lobby,
    private readonly host: AirfieldHost,
  ) {
    for (const { id, model, x, z } of AIRCRAFT_STANDS)
      this.crafts.set(id, {
        id,
        model,
        x,
        y: 0,
        z,
        rotY: 0,
        pitch: 0,
        roll: 0,
        speed: 0,
        pilot: null,
        hirer: null,
        home: { x, z },
        lastFlyAt: 0,
        idleSince: 0,
      });
  }

  private static move(c: Craft): AirMove {
    return {
      id: c.id,
      x: round(c.x),
      y: round(c.y),
      z: round(c.z),
      rotY: round(c.rotY),
      pitch: round(c.pitch),
      roll: round(c.roll),
      speed: round(c.speed),
    };
  }

  private static view(c: Craft): AircraftView {
    return { ...Airfield.move(c), model: c.model, pilot: c.pilot, hirer: c.hirer };
  }

  private update(c: Craft): void {
    this.lobby.broadcast({ type: 'aircraftUpdate', aircraft: Airfield.view(c) });
  }

  private flownBy(session: Session): Craft | undefined {
    const c = session.carId ? this.crafts.get(session.carId) : undefined;
    return c?.pilot === session.id ? c : undefined;
  }

  join(session: Session): void {
    if (session.isNpc) return;
    session.send({ type: 'aircraft', aircraft: [...this.crafts.values()].map(Airfield.view) });
    for (const [playerId, { x, y, z }] of this.chutes)
      session.send({ type: 'chuteOpen', playerId, at: { x, y, z }, crash: null });
  }

  leave(session: Session): void {
    if (this.chutes.delete(session.id))
      this.lobby.broadcast({ type: 'chuteGone', playerId: session.id });
    for (const c of this.crafts.values())
      if (c.pilot === session.id || c.hirer === session.id) this.sendHome(c);
  }

  /** Back on its stand, for whoever wants it next. */
  private sendHome(c: Craft): void {
    Object.assign(c, { ...c.home, y: 0, rotY: 0, pitch: 0, roll: 0, speed: 0 });
    c.pilot = c.hirer = null;
    this.moved.delete(c.id);
    this.update(c);
  }

  tick(now: number): void {
    for (const c of this.crafts.values()) {
      const away = c.hirer || c.x !== c.home.x || c.z !== c.home.z;
      if (!c.pilot && away && now - c.idleSince > AIRCRAFT_RETURN_MS) this.sendHome(c);
    }
    if (!this.moved.size && !this.chutes.size) return;
    const aircraft = [...this.moved].map((id) => Airfield.move(this.crafts.get(id)!));
    this.moved.clear();
    const chutes = [...this.chutes].map(([id, c]) => ({
      id,
      x: round(c.x),
      y: round(c.y),
      z: round(c.z),
    }));
    this.lobby.broadcast({ type: 'airMoves', aircraft, chutes });
  }

  handle(session: Session, m: AirMessage): void {
    switch (m.type) {
      case 'boardAircraft':
        return this.onBoard(session, m.id);
      case 'buyAircraft':
        return this.onBuy(session, m.model);
      case 'fly':
        return this.onFly(session, m);
      case 'leaveAircraft':
        return this.onLeave(session);
      case 'crashAircraft': {
        const c = this.flownBy(session);
        if (c) this.bail(session, c, true);
        return;
      }
      case 'chute':
        return this.onChute(session, m);
      case 'chuteDown':
        return this.onChuteDown(session);
      case 'jumpOff':
        return this.onJumpOff(session);
    }
  }

  private owns = (session: Session, model: AircraftId) =>
    session.account.garage.aircraft?.includes(model) ?? false;

  private near(session: Session, c: Craft): boolean {
    const { x, z, level } = session;
    return (
      (level === 0 || level === ROOF_LEVEL) &&
      Math.abs(heightAt(CASINO_FLOOR, x, z, level) - c.y) < 3 &&
      Math.hypot(session.x - c.x, session.z - c.z) <= AIRCRAFT_REACH + SERVER_CONFIG.moveTolerance
    );
  }

  /** Climb in: free if you own one like it (or you've already hired it), or for its fee. */
  private onBoard(session: Session, id: string): void {
    const no = (why: string) => this.host.fail(session, 'illegal_action', why);
    const c = this.crafts.get(id);
    if (!c) return no('It’s not there');
    if (session.carId) return no('You’re already in something');
    if (this.host.cars.jobs.carrying(session)) return no('Your arms are full: put it down first');
    if (session.tableId || session.perchId) return no('Stand up first');
    if (session.asleep(this.host.now())) return no('You’re napping');
    if (!this.near(session, c)) return this.host.fail(session, 'too_far', 'Walk up to it');
    if (c.pilot) return no('Someone’s flying it');
    if (c.hirer && c.hirer !== session.id) return no('Someone’s hired that one');
    const model = AIRCRAFT[c.model];
    if (c.hirer !== session.id && !this.owns(session, c.model)) {
      if (session.account.cash < model.rent)
        return this.host.fail(session, 'insufficient_chips', `Hiring it costs ${model.rent} cash`);
      session.account.cash -= model.rent;
      this.host.log(session, -model.rent);
      session.account.markDirty();
    }
    const now = this.host.now();
    c.hirer = c.pilot = session.id;
    c.lastFlyAt = c.idleSince = now;
    session.carId = c.id;
    this.carry(session, c);
    this.update(c);
  }

  /** The pilot goes where it goes. */
  private carry(
    session: Session,
    at: { x: number; z: number; rotY?: number; level?: number },
  ): void {
    session.x = at.x;
    session.z = at.z;
    if (at.rotY !== undefined) session.rotY = at.rotY;
    session.level = at.level ?? 0;
    this.lobby.moved.add(session.id);
  }

  /** Buy a kind of aircraft, at the airfield beside one: any like it are yours to fly free. */
  private onBuy(session: Session, id: AircraftId): void {
    const no = (why: string) => this.host.fail(session, 'illegal_action', why);
    const { account } = session;
    const model = AIRCRAFT[id];
    if (!account.id) return no('Sign in to buy an aircraft');
    if (this.owns(session, id)) return no(`You’ve already got a ${model.name}`);
    if (session.carId) return no('Get out first');
    if (![...this.crafts.values()].some((c) => this.near(session, c)))
      return this.host.fail(session, 'too_far', 'Walk up to one at the airfield');
    if (account.cash < model.price)
      return this.host.fail(
        session,
        'insufficient_chips',
        `The ${model.name} costs ${model.price} cash`,
      );
    account.cash -= model.price;
    this.host.log(session, -model.price);
    account.garage = { ...account.garage, aircraft: [...(account.garage.aircraft ?? []), id] };
    account.markDirty();
    session.send({ type: 'garage', garage: account.garage });
  }

  private onFly(session: Session, m: Extract<AirMessage, { type: 'fly' }>): void {
    const c = this.flownBy(session);
    if (!c) return;
    const model = AIRCRAFT[c.model];
    const now = this.host.now();
    const elapsed = Math.max(now - c.lastFlyAt, 1000 / SERVER_CONFIG.tickRate) / 1000;
    const far = Math.hypot(m.x - c.x, m.z - c.z);
    const ok =
      far <= model.maxSpeed * AIR_BOOST * 1.15 * elapsed + 1 &&
      Math.abs(m.y - c.y) <= Math.max(model.climb, 12) * 1.3 * elapsed + 2.5 &&
      m.x >= SKY.minX - 1 &&
      m.x <= SKY.maxX + 1 &&
      m.z >= SKY.minZ - 1 &&
      m.z <= SKY.maxZ + 1 &&
      m.y <= CEILING + 1 &&
      m.y >= floorUnder(m.x, m.z, m.y) - 1 &&
      !hitsBlock(m.x, m.z, m.y + 0.5, 0.8);
    c.lastFlyAt = now;
    if (!ok) return session.send({ type: 'airCorrection', id: c.id, at: Airfield.move(c) });
    const { x, y, z, rotY, pitch, roll, speed } = m;
    Object.assign(c, { x, y, z, rotY, pitch, roll, speed });
    c.idleSince = now;
    this.carry(session, c);
    this.moved.add(c.id);
  }

  private onLeave(session: Session): void {
    const c = this.flownBy(session);
    if (!c) return;
    const above = c.y - floorUnder(c.x, c.z, c.y);
    if (above > 1.5) return this.bail(session, c, false);
    // Down on a roof: out onto it. (There's no standing on a pointed one.)
    const high = c.y - terrainHeight(c.x, c.z) > 2;
    const roof = high ? this.roofSpot(c, 2.3) : null;
    if (high && !roof) return this.bail(session, c, false);
    const spot = roof ?? this.spot(c.x, c.z);
    if ('far' in spot && spot.far > STEP_OUT)
      return this.host.fail(session, 'illegal_action', 'Set it down nearer a street to get out');
    c.pilot = null;
    c.speed = c.pitch = c.roll = 0;
    c.idleSince = this.host.now();
    this.stand(session, spot);
    this.update(c);
  }

  /** Room to stand near a point: clear of buildings, cars and the aircraft. */
  private spot(x: number, z: number) {
    return landingSpot(
      x,
      z,
      (p) =>
        this.host.cars.roomToStand(p) &&
        [...this.crafts.values()].every((c) => c.y > 3 || Math.hypot(p.x - c.x, p.z - c.z) > 2.4),
    );
  }

  /** Room to stand on the roof under a point, if it's on one. */
  private roofSpot({ x, y, z }: ChutePose, clear = 0) {
    const p = roofSpot(x, z, y, clear, (at) =>
      [...this.crafts.values()].every(
        (c) => Math.abs(c.y - y) > 3 || Math.hypot(at.x - c.x, at.z - c.z) > 2.1,
      ),
    );
    return p && { ...p, level: ROOF_LEVEL };
  }

  /** Off the edge of a roof, under a parachute. */
  private onJumpOff(session: Session): void {
    const no = (why: string) => this.host.fail(session, 'illegal_action', why);
    const now = this.host.now();
    if (session.level !== ROOF_LEVEL || session.carId) return no('You’re not on a roof');
    if (session.asleep(now) || now < session.knockedUntil) return no('Get up first');
    const at = roofEdge(session.x, session.z, session.rotY);
    if (!at) return no('Go nearer the edge');
    this.open(session, at, null);
  }

  /** On their own two feet again. */
  private stand(session: Session, at: { x: number; z: number; level?: number }): void {
    const { x, z, level = 0 } = at;
    session.carId = null;
    session.lastMoveAt = this.host.now();
    this.carry(session, { x, z, level });
    session.send({ type: 'correction', seq: 0, x, z, level });
  }

  /** Out into the air under a parachute; what they were in goes back to its stand. */
  private bail(session: Session, c: Craft, crashed: boolean): void {
    const crash = crashed ? { x: round(c.x), y: round(c.y), z: round(c.z) } : null;
    const least = floorUnder(c.x, c.z, c.y) + CHUTE_OPENS;
    const at = { x: c.x, y: Math.max(c.y, least), z: c.z };
    this.sendHome(c);
    this.open(session, at, crash);
  }

  private open(session: Session, at: ChutePose, crash: ChutePose | null): void {
    session.carId = CHUTE;
    this.chutes.set(session.id, { ...at, lastAt: this.host.now() });
    this.carry(session, at);
    this.lobby.broadcast({ type: 'chuteOpen', playerId: session.id, at, crash });
  }

  private onChute(session: Session, m: ChutePose): void {
    const c = this.chutes.get(session.id);
    if (!c) return;
    const now = this.host.now();
    const elapsed = Math.max(now - c.lastAt, 1000 / SERVER_CONFIG.tickRate) / 1000;
    if (Math.hypot(m.x - c.x, m.z - c.z) > CHUTE_DRIFT * 1.3 * elapsed + 1) return;
    // (No hanging about up there, and no going back up.)
    c.x = m.x;
    c.z = m.z;
    c.y = Math.min(c.y, Math.max(m.y, c.y - CHUTE_SINK * 2 * elapsed - 1));
    c.lastAt = now;
    this.carry(session, c);
  }

  private onChuteDown(session: Session): void {
    const c = this.chutes.get(session.id);
    if (!c) return;
    this.chutes.delete(session.id);
    // On a roof, if that's what was under them.
    this.stand(session, this.roofSpot(c) ?? this.spot(c.x, c.z));
    this.lobby.broadcast({ type: 'chuteGone', playerId: session.id });
  }
}
