/**
 * Missions for Slick (see the shared missions.ts): who's on what, what they've to do next, and
 * paying up. One to a player at a time. Everything's checked here each tick: being in the right
 * place, in the right car, without the police on their tail.
 */
import {
  BANK_VAULT,
  BOAT_REACH,
  BOAT_SPOTS,
  BOAT_WAITS_MS,
  CAR_DROP,
  CAR_MODEL_IDS,
  CHEESE_LEAST,
  CRATE_CALL_MS,
  CRATE_LOAD_MS,
  CRATE_REACH,
  CRATE_SPOTS,
  MISSIONS,
  PARCELS,
  PARCEL_HEAD_START,
  PARCEL_REACH,
  PARCEL_STOPS,
  PARCEL_TIP_OFF,
  SLICK,
  SLICK_REACH,
  SLICK_TALK,
  VAULT_BAGS,
  VAULT_BAG_MS,
  VAULT_CALL_MS,
  VAULT_CRACK_MS,
  VAULT_OPEN_MS,
  VAULT_REST_MS,
  atVault,
  cheeseBruise,
  inBank,
  parcelTime,
  pedestrianPose,
  pedestrians,
  type CarModelId,
  type MissionId,
  type MissionRecord,
  type MissionStep,
  type MissionView,
} from '@chip-chums/shared';
import { randomInt } from 'node:crypto';
import type { Car, CarLot, CarLotHost } from './cars/carLot';
import { SERVER_CONFIG } from './config';
import type { Lobby } from './lobby';
import type { Session } from './session';

type Point = { x: number; z: number };
type Stop = (typeof PARCEL_STOPS)[number];

interface Mission {
  id: MissionId;
  session: Session;
  step: MissionStep;
  model?: CarModelId;
  townie?: { id: string; name: string };
  stops: Stop[];
  endsAt?: number;
  bags: number;
  /** Smuggling: where the crate is, where the boat is, the car it's on, and what it's worth. */
  crate?: Point;
  boat?: Point;
  car?: Car;
  worth: number;
  /** When the police will hear about it (once they have: not there). */
  callAt?: number | undefined;
  /** When they started on the lock, or can fill the next bag. */
  since: number;
  /** Where the car was when it last moved, and when: it has to be stopped to hand it over. */
  rest: { x: number; z: number; at: number } | null;
  /** The last view sent, to only send changes. */
  told: string;
}

/** A car has to have stood still this long (ms) to be handed over. */
const PARKED_MS = 600;
/** A slow network's allowance on the client's own timers (ms). */
const EARLY_MS = 250;
/** Somebody to find should be out and about for at least this long yet (s). */
const OUT_FOR = [0, 45, 90, 150];

const near = (a: Point, b: Point, reach: number) => Math.hypot(a.x - b.x, a.z - b.z) <= reach;

export class Missions {
  private readonly going = new Map<string, Mission>();
  private open: { until: number; bags: number } | null = null;
  private vaultRestUntil = 0;

  constructor(
    private readonly lobby: Lobby,
    private readonly lot: CarLot,
    private readonly host: CarLotHost,
  ) {}

  on(session: Session): boolean {
    return this.going.has(session.id);
  }

  // ---------------------------------------------------------------- starting and stopping

  start(session: Session, id: MissionId): void {
    if (session.isNpc) return;
    const no = (why: string) => this.host.fail(session, 'illegal_action', why);
    if (session.carId) return no('Get out of the car first');
    if (!this.about(session) || !near(session, SLICK, SLICK_TALK + SERVER_CONFIG.moveTolerance))
      return this.host.fail(session, 'too_far', 'Go and see Slick, on Oak Street');
    if (this.going.has(session.id)) return no('One thing at a time: finish the last one');
    if (this.lot.jobs.shiftOf(session)) return no('Clock off your shift first');
    if (this.lot.police.stars(session.id)) return no('Not with the police after you! Lose them');
    const now = this.host.now();
    if (now < (this.record(session).restUntil[id] ?? 0)) return no('Nothing like that yet: later');
    const m: Mission = {
      id,
      session,
      step: 'back',
      stops: [],
      bags: 0,
      worth: 0,
      since: 0,
      rest: null,
      told: '',
    };
    if (id === 'wheels') {
      const about = CAR_MODEL_IDS.filter((c) => this.parked(c).length > 0);
      if (!about.length) return no('Not a car worth having in town: try again in a bit');
      m.model = about[randomInt(about.length)]!;
      m.step = 'steal';
    } else if (id === 'parcels') {
      const left = [...PARCEL_STOPS];
      while (m.stops.length < PARCELS) m.stops.push(...left.splice(randomInt(left.length), 1));
      m.endsAt = now + PARCEL_HEAD_START + parcelTime(SLICK, m.stops[0]!);
      m.step = 'drop';
    } else if (id === 'lesson') {
      const out = pedestrians().filter((p) =>
        OUT_FOR.every((s) => pedestrianPose(p, now / 1000 + s).activity !== 'inside'),
      );
      const who = out.length ? out[randomInt(out.length)] : undefined;
      if (!who) return no('Everybody’s indoors: try again in a bit');
      m.townie = { id: who.id, name: who.name };
      m.step = 'find';
    } else if (id === 'smuggle') {
      m.crate = CRATE_SPOTS[randomInt(CRATE_SPOTS.length)]!;
      m.boat = BOAT_SPOTS[randomInt(BOAT_SPOTS.length)]!;
      m.worth = MISSIONS.smuggle.pay;
      m.step = 'load';
    } else {
      if ([...this.going.values()].some((o) => o.id === 'bank'))
        return no('Somebody’s already on the bank job');
      if (this.open || now < this.vaultRestUntil)
        return no('The bank’s still jumpy after the last time: give it a few minutes');
      m.step = 'vault';
    }
    this.going.set(session.id, m);
    this.tell(m);
  }

  quit(session: Session): void {
    const m = this.going.get(session.id);
    if (m) this.call(m); // (that doesn't undo it)
    this.fail(session, 'You walked away from it');
  }

  /** Blown it. */
  fail(session: Session, why: string): void {
    const m = this.going.get(session.id);
    if (!m) return;
    this.going.delete(session.id);
    this.unload(m);
    // (Once the vault's been open, the bank job's done for a good while, win or lose.)
    if (m.id === 'bank' && (m.step === 'grab' || m.step === 'back')) this.restFrom(session, m.id);
    this.over(m, false, 0, why);
  }

  private win(m: Mission, pay: number): void {
    const { session } = m;
    const { account } = session;
    this.going.delete(session.id);
    this.unload(m);
    const record = this.record(session);
    record.won[m.id] = (record.won[m.id] ?? 0) + 1;
    this.restFrom(session, m.id);
    account.cash += pay;
    account.markDirty();
    this.host.log(session, 'mission', pay);
    this.over(m, true, pay);
  }

  private over(m: Mission, won: boolean, pay: number, why?: string): void {
    m.session.send({ type: 'mission', mission: null });
    m.session.send({ type: 'missionOver', mission: m.id, won, pay, ...(why && { why }) });
    this.sendRecord(m.session);
  }

  join(session: Session): void {
    this.sendRecord(session);
    session.send({ type: 'vaultIs', vault: this.vaultView() });
  }

  leave(session: Session): void {
    const m = this.going.get(session.id);
    if (!m) return;
    // (Leaving doesn't get anyone another go at the bank.)
    if (m.id === 'bank' && (m.step === 'grab' || m.step === 'back')) this.restFrom(session, m.id);
    this.going.delete(session.id);
    this.unload(m);
  }

  // ---------------------------------------------------------------- what's saved

  private record(session: Session): MissionRecord {
    const { stats } = session.account;
    return (stats.missions ??= { won: {}, restUntil: {} });
  }

  private restFrom(session: Session, id: MissionId): void {
    this.record(session).restUntil[id] = this.host.now() + MISSIONS[id].restMs;
    session.account.markDirty();
  }

  /** Slick's got everything for them again (the mod menu). */
  clearRests(session: Session): void {
    this.record(session).restUntil = {};
    session.account.markDirty();
    this.vaultRestUntil = 0;
    this.sendRecord(session);
  }

  private sendRecord(session: Session): void {
    const { won, restUntil } = this.record(session);
    const now = this.host.now();
    const rest: Partial<Record<MissionId, number>> = {};
    for (const [id, until] of Object.entries(restUntil) as Array<[MissionId, number]>)
      if (until > now) rest[id] = until - now;
    session.send({ type: 'missionRecord', won, rest });
  }

  // ---------------------------------------------------------------- the bank's vault

  private vaultView() {
    return { open: this.open !== null, bags: this.open?.bags ?? VAULT_BAGS };
  }

  private sendVault(): void {
    this.lobby.broadcast({ type: 'vaultIs', vault: this.vaultView() });
  }

  vault(session: Session, what: 'try' | 'cracked' | 'slipped' | 'bag'): void {
    const m = this.going.get(session.id);
    if (m?.id !== 'bank') return;
    const now = this.host.now();
    const there = session.level === 0 && !session.homeOf && atVault(session);
    if (what === 'try') {
      if (m.step !== 'vault') return;
      if (!there) return this.host.fail(session, 'too_far', 'Get up to the vault');
      m.step = 'crack';
      m.since = now;
    } else if (what === 'bag') {
      if (m.step !== 'grab' || !this.open?.bags || now < m.since + VAULT_BAG_MS - EARLY_MS) return;
      if (!there) return this.host.fail(session, 'too_far', 'Get back to the vault');
      m.since = now;
      m.bags++;
      this.open.bags--;
      if (!this.open.bags) m.step = 'back';
      this.sendVault();
    } else if (m.step === 'crack') {
      const took = now - m.since;
      const fair = took >= VAULT_CRACK_MS.min - EARLY_MS && took <= VAULT_CRACK_MS.max + 2000;
      if (what === 'slipped' || !fair || !there) return this.slipped(m);
      m.step = 'grab';
      m.since = now;
      this.open = { until: now + VAULT_OPEN_MS, bags: VAULT_BAGS };
      this.vaultRestUntil = now + VAULT_OPEN_MS + VAULT_REST_MS;
      m.callAt = now + VAULT_CALL_MS;
      this.sendVault();
    }
    this.tell(m);
  }

  /** The police hear about it, if they haven't yet. */
  private call(m: Mission): void {
    if (m.callAt === undefined) return;
    m.callAt = undefined;
    this.lot.police.crime(m.session, m.id === 'bank' ? 'heist' : 'smuggling');
  }

  /** The lock got the better of them, and the alarm's gone off. */
  private slipped(m: Mission): void {
    this.vaultRestUntil = this.host.now() + VAULT_REST_MS;
    this.lot.police.crime(m.session, 'bankAlarm');
    this.fail(m.session, 'The bank’s alarm went off');
  }

  // ---------------------------------------------------------------- the cheese

  /** The crate comes off the car it was on. */
  private unload(m: Mission): void {
    const { car } = m;
    if (!car?.cargo) return;
    delete car.cargo;
    if (this.lot.cars.has(car.id)) this.lot.changed(car);
  }

  /** The car it's on took a knock. */
  bumped(car: Car, hard: number): void {
    for (const m of this.going.values())
      if (m.car === car) m.worth = Math.max(CHEESE_LEAST, m.worth - cheeseBruise(hard));
  }

  private smuggle(m: Mission, now: number): void {
    const { session } = m;
    const car = this.lot.drivenBy(session);
    if (m.step === 'load') {
      const fit =
        car && !car.theft && ['street', 'owned', 'traffic'].includes(car.kind) && !car.cargo;
      if (!fit || !near(car, m.crate!, CRATE_REACH)) return void (m.rest = null);
      if (!m.rest || !near(car, m.rest, 0.15)) m.rest = { x: car.x, z: car.z, at: now };
      if (now - m.rest.at < PARKED_MS + CRATE_LOAD_MS) return;
      m.car = car;
      car.cargo = true;
      this.lot.changed(car);
      m.step = 'run';
      m.endsAt = now + BOAT_WAITS_MS + parcelTime(car, m.boat!);
      m.callAt = now + CRATE_CALL_MS;
      return;
    }
    if (this.lot.cars.get(m.car!.id) !== m.car) {
      this.call(m);
      return this.fail(session, 'You lost the crate');
    }
    m.step = car === m.car ? 'run' : 'return';
    // (No stopping, and no need to lose the police first.)
    if (m.step === 'run' && near(m.car!, m.boat!, BOAT_REACH)) {
      m.callAt = undefined;
      this.win(m, m.worth);
      // No crate, no case.
      this.lot.police.clear(session.id, 'The cheese has sailed: the police have nothing on you');
    }
  }

  // ---------------------------------------------------------------- along the way

  /** One of the townsfolk was knocked flat: was it the one? */
  floored(by: Session, townie: string): void {
    const m = this.going.get(by.id);
    if (m?.step !== 'find' || m.townie?.id !== townie) return;
    m.step = 'back';
    this.tell(m);
  }

  /** Down on the street, and not in anybody's home or up in the air. */
  private about(session: Session): boolean {
    return this.lot.police.outside(session);
  }

  /** Cars like that parked about town, for the taking. */
  private parked(model: CarModelId): Car[] {
    return [...this.lot.cars.values()].filter(
      (c) => c.model === model && c.kind === 'street' && !c.driver && !c.theft,
    );
  }

  tick(now: number): void {
    if (this.open && now >= this.open.until) {
      this.open = null;
      this.sendVault();
      for (const m of [...this.going.values()])
        if (m.step === 'grab') {
          if (m.bags) m.step = 'back';
          else {
            this.call(m);
            this.fail(m.session, 'The vault locked itself again');
          }
        }
    }
    for (const m of [...this.going.values()]) {
      this.advance(m, now);
      if (this.going.get(m.session.id) === m) this.tell(m);
    }
  }

  private advance(m: Mission, now: number): void {
    const { session } = m;
    const { police } = this.lot;
    if (m.id === 'bank' && inBank(session) && session.level === 0) police.know(session);
    if (m.step === 'crack' && now - m.since > VAULT_CRACK_MS.max + 2000) return this.slipped(m);
    if (m.callAt !== undefined && now >= m.callAt) this.call(m);
    if (m.step === 'grab' && m.bags && !inBank(session)) m.step = 'back';
    if (m.endsAt && now > m.endsAt) {
      this.call(m);
      return this.fail(session, m.id === 'smuggle' ? 'The boat’s sailed' : 'Out of time');
    }
    if (m.id === 'smuggle') return this.smuggle(m, now);
    const clean = !police.stars(session.id) && m.callAt === undefined;
    if (m.step === 'steal' || m.step === 'deliver') {
      const car = this.lot.drivenBy(session);
      const right =
        car?.model === m.model &&
        !car?.theft &&
        (car?.kind === 'street' || car?.kind === 'traffic');
      m.step = right ? 'deliver' : 'steal';
      if (!car || !right) return void (m.rest = null);
      if (!m.rest || !near(car, m.rest, 0.15)) m.rest = { x: car.x, z: car.z, at: now };
      if (!clean || now - m.rest.at < PARKED_MS || !near(car, CAR_DROP, CAR_DROP.reach)) return;
      this.lot.handOver(car);
      this.win(m, MISSIONS.wheels.pay);
    } else if (m.step === 'drop') {
      const [stop, next] = m.stops;
      if (!stop || !this.about(session) || !near(session, stop, PARCEL_REACH)) return;
      m.stops.shift();
      if (!next) return this.win(m, MISSIONS.parcels.pay);
      m.endsAt = m.endsAt! + parcelTime(stop, next);
      if (m.stops.length === PARCELS - PARCEL_TIP_OFF) police.crime(session, 'tipOff');
    } else if (m.step === 'back') {
      if (!clean || !this.about(session) || !near(session, SLICK, SLICK_REACH)) return;
      this.win(m, m.id === 'bank' ? MISSIONS.bank.pay * m.bags : MISSIONS[m.id].pay);
    }
  }

  private view(m: Mission): MissionView {
    const v: MissionView = { id: m.id, step: m.step };
    if (m.model) v.model = m.model;
    if (m.townie) v.townie = m.townie;
    if (m.endsAt) v.endsAt = m.endsAt;
    if (m.callAt) v.callAt = m.callAt;
    if (m.id === 'bank') v.bags = m.bags;
    if (m.id === 'smuggle') v.worth = m.worth;
    if (m.step === 'load') {
      v.at = m.crate!;
      const since = m.rest?.at ?? Infinity;
      if (this.host.now() - since >= PARKED_MS) v.loadAt = since + PARKED_MS + CRATE_LOAD_MS;
    } else if (m.step === 'run') v.at = { x: m.boat!.x, z: m.boat!.z };
    else if (m.step === 'return') v.at = { x: Math.round(m.car!.x), z: Math.round(m.car!.z) };
    else if (m.step === 'steal') {
      // The nearest one, as they go (kept to whole meters: it's only a pin).
      const { session } = m;
      const far = (c: Car) => Math.hypot(c.x - session.x, c.z - session.z);
      const [car] = this.parked(m.model!).sort((a, b) => far(a) - far(b));
      if (car) v.at = { x: Math.round(car.x), z: Math.round(car.z) };
    } else if (m.step === 'deliver') v.at = { x: CAR_DROP.x, z: CAR_DROP.z };
    else if (m.step === 'back') v.at = { x: SLICK.x, z: SLICK.z };
    else if (m.step === 'drop') {
      const stop = m.stops[0]!;
      Object.assign(v, { at: { x: stop.x, z: stop.z }, place: stop.name, left: m.stops.length });
    } else if (m.step !== 'find') v.at = { ...BANK_VAULT.spot };
    return v;
  }

  private tell(m: Mission): void {
    const mission = this.view(m);
    const key = JSON.stringify(mission);
    if (key === m.told) return;
    m.told = key;
    m.session.send({ type: 'mission', mission });
  }
}
