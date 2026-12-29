/**
 * The boats at the pier, for one lobby: who's in which, hiring and buying them, and where
 * they've got to (see the shared boats.ts).
 *
 * A skipper counts as "in a car" to the rest of the server (session.carId), as pilots do, so
 * they can't use anything ashore from out there. The police can still see them, though.
 */
import {
  BOATS,
  BOAT_BOOST,
  BOARD_REACH,
  BOAT_RETURN_MS,
  CASINO_FLOOR,
  MOORINGS,
  boatExits,
  boatFits,
  fromBoat,
  isWalkable,
  washedUp,
  type BoatId,
  type BoatMove,
  type BoatPlace,
  type BoatView,
  type ClientMessage,
  type ErrorCode,
} from '@chip-chums/shared';
import type { CarLot } from './cars/carLot';
import { SERVER_CONFIG } from './config';
import type { Lobby } from './lobby';
import type { Session } from './session';

interface Boat extends BoatView {
  home: BoatPlace;
  lastSailAt: number;
  /** When it was last sailed, or left. */
  idleSince: number;
}

export interface BoatsHost {
  now(): number;
  fail(session: Session, code: ErrorCode, message: string): void;
  log(session: Session, cashDelta: number): void;
  cars: CarLot;
}

type BoatMessage = Extract<ClientMessage, { type: 'boardBoat' | 'buyBoat' | 'sail' | 'leaveBoat' }>;

const round = (n: number) => Math.round(n * 100) / 100;

export class Boats {
  private readonly boats = new Map<string, Boat>();
  private readonly moved = new Set<string>();

  constructor(
    private readonly lobby: Lobby,
    private readonly host: BoatsHost,
  ) {
    for (const { id, model, x, z, rotY } of MOORINGS)
      this.boats.set(id, {
        id,
        model,
        x,
        z,
        rotY,
        speed: 0,
        skipper: null,
        hirer: null,
        home: { x, z, rotY },
        lastSailAt: 0,
        idleSince: 0,
      });
  }

  private static move(b: Boat): BoatMove {
    return { id: b.id, x: round(b.x), z: round(b.z), rotY: round(b.rotY), speed: round(b.speed) };
  }

  private static view(b: Boat): BoatView {
    return { ...Boats.move(b), model: b.model, skipper: b.skipper, hirer: b.hirer };
  }

  private update(b: Boat): void {
    this.lobby.broadcast({ type: 'boatUpdate', boat: Boats.view(b) });
  }

  private sailedBy(session: Session): Boat | undefined {
    const b = session.carId ? this.boats.get(session.carId) : undefined;
    return b?.skipper === session.id ? b : undefined;
  }

  join(session: Session): void {
    if (session.isNpc) return;
    session.send({ type: 'boats', boats: [...this.boats.values()].map(Boats.view) });
  }

  leave(session: Session): void {
    for (const b of this.boats.values()) {
      if (b.skipper !== session.id && b.hirer !== session.id) continue;
      if (b.skipper === session.id) session.carId = null;
      this.release(b);
    }
  }

  /** Nobody's any more: towed back to its mooring at the next chance. */
  private release(b: Boat): void {
    b.skipper = b.hirer = null;
    b.speed = 0;
    b.idleSince = -Infinity;
    this.update(b);
  }

  tick(now: number): void {
    for (const b of this.boats.values()) {
      const away = b.hirer || b.x !== b.home.x || b.z !== b.home.z;
      if (b.skipper || !away || now - b.idleSince <= BOAT_RETURN_MS) continue;
      // (Once there's nobody else's boat in its place.)
      const taken = [...this.boats.values()].some(
        (o) => o !== b && Math.hypot(o.x - b.home.x, o.z - b.home.z) < 5,
      );
      if (taken) continue;
      Object.assign(b, b.home, { speed: 0, hirer: null });
      this.moved.delete(b.id);
      this.update(b);
    }
    if (!this.moved.size) return;
    const boats = [...this.moved].map((id) => Boats.move(this.boats.get(id)!));
    this.moved.clear();
    this.lobby.broadcast({ type: 'boatMoves', boats });
  }

  handle(session: Session, m: BoatMessage): void {
    switch (m.type) {
      case 'boardBoat':
        return this.onBoard(session, m.id);
      case 'buyBoat':
        return this.onBuy(session, m.model);
      case 'sail':
        return this.onSail(session, m);
      case 'leaveBoat':
        return this.onLeave(session);
    }
  }

  private owns = (session: Session, model: BoatId) =>
    session.account.garage.boats?.includes(model) ?? false;

  private near = (session: Session, b: Boat): boolean =>
    session.level === 0 &&
    !session.homeOf &&
    fromBoat(session, b, BOATS[b.model]) <= BOARD_REACH + SERVER_CONFIG.moveTolerance;

  /** Climb in: free if you own one like it (or you've already hired it), or for its fee. */
  private onBoard(session: Session, id: string): void {
    const no = (why: string) => this.host.fail(session, 'illegal_action', why);
    const b = this.boats.get(id);
    const now = this.host.now();
    if (session.isNpc) return;
    if (!b) return no('It’s not there');
    if (session.carId) return no('You’re already in something');
    if (this.host.cars.jobs.carrying(session)) return no('Your arms are full: put it down first');
    if (session.tableId || session.perchId) return no('Stand up first');
    if (session.asleep(now)) return no('You’re napping');
    if (now < session.knockedUntil) return no('Get up first');
    if (!this.near(session, b)) return this.host.fail(session, 'too_far', 'Get up close to it');
    if (b.skipper) return no('Someone’s in it');
    if (b.hirer && b.hirer !== session.id) return no('Someone’s hired that one');
    const { account } = session;
    const model = BOATS[b.model];
    if (b.hirer !== session.id && !this.owns(session, b.model)) {
      if (account.cash < model.rent)
        return this.host.fail(session, 'insufficient_chips', `Hiring it costs ${model.rent} cash`);
      account.cash -= model.rent;
      this.host.log(session, -model.rent);
      account.markDirty();
    }
    // One at a time: whatever else they'd hired goes back.
    for (const o of this.boats.values()) if (o !== b && o.hirer === session.id) this.release(o);
    b.hirer = b.skipper = session.id;
    b.lastSailAt = b.idleSince = now;
    session.carId = b.id;
    this.carry(session, b);
    this.update(b);
  }

  /** The skipper goes where it goes. */
  private carry(session: Session, at: { x: number; z: number; rotY?: number }): void {
    session.x = at.x;
    session.z = at.z;
    if (at.rotY !== undefined) session.rotY = at.rotY;
    session.level = 0;
    this.lobby.moved.add(session.id);
  }

  /** Buy a kind of boat, beside one: any like it are yours to take out for nothing. */
  private onBuy(session: Session, id: BoatId): void {
    const no = (why: string) => this.host.fail(session, 'illegal_action', why);
    const { account } = session;
    const model = BOATS[id];
    if (!account.id) return no('Sign in to buy a boat');
    if (this.owns(session, id)) return no(`You’ve already got a ${model.name}`);
    if (session.carId) return no('Get out first');
    if (![...this.boats.values()].some((b) => this.near(session, b)))
      return this.host.fail(session, 'too_far', 'Walk up to one at the pier');
    if (account.cash < model.price)
      return this.host.fail(
        session,
        'insufficient_chips',
        `The ${model.name} costs ${model.price} cash`,
      );
    account.cash -= model.price;
    this.host.log(session, -model.price);
    account.garage = { ...account.garage, boats: [...(account.garage.boats ?? []), id] };
    account.markDirty();
    session.send({ type: 'garage', garage: account.garage });
  }

  private onSail(session: Session, m: Extract<BoatMessage, { type: 'sail' }>): void {
    const b = this.sailedBy(session);
    if (!b) return;
    const model = BOATS[b.model];
    const now = this.host.now();
    const elapsed = Math.max(now - b.lastSailAt, 1000 / SERVER_CONFIG.tickRate) / 1000;
    const reach = model.maxSpeed * BOAT_BOOST * 1.15 * elapsed + 1;
    b.lastSailAt = now;
    if (Math.hypot(m.x - b.x, m.z - b.z) > reach || !boatFits(m, model, 0.1))
      return session.send({ type: 'boatCorrection', at: Boats.move(b) });
    const { x, z, rotY, speed } = m;
    Object.assign(b, { x, z, rotY, speed });
    b.idleSince = now;
    this.carry(session, b);
    this.moved.add(b.id);
  }

  private onLeave(session: Session): void {
    const b = this.sailedBy(session);
    if (!b) return;
    const spot = boatExits(b, BOATS[b.model]).find(
      (p) =>
        isWalkable(CASINO_FLOOR, p.x, p.z, 0) &&
        [...this.boats.values()].every((o) => o === b || fromBoat(p, o, BOATS[o.model]) > 0.3),
    );
    if (!spot)
      return this.host.fail(
        session,
        'illegal_action',
        'Too far out to swim: head in past the buoys, or up to the pier',
      );
    this.putAshore(session, b, spot);
  }

  private putAshore(session: Session, b: Boat, spot: { x: number; z: number }): void {
    b.skipper = null;
    b.speed = 0;
    b.idleSince = this.host.now();
    session.carId = null;
    session.lastMoveAt = this.host.now();
    this.carry(session, spot);
    session.send({ type: 'correction', seq: 0, x: spot.x, z: spot.z, level: 0 });
    this.update(b);
  }

  /** Busted out on the water: they're put down on the sand, and the boat's towed back. */
  seize(session: Session): void {
    const b = this.sailedBy(session);
    if (!b) return;
    const spots = washedUp(b.z);
    this.putAshore(
      session,
      b,
      spots.find((p) => isWalkable(CASINO_FLOOR, p.x, p.z, 0)) ?? spots[0]!,
    );
    this.release(b);
  }
}
