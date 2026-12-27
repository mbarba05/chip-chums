import {
  BANK,
  BANK_VAULT,
  CHEESE_LEAST,
  CRATE_CALL_MS,
  CRATE_LOAD_MS,
  CAR_DROP,
  FINE_PER_STAR,
  MISSIONS,
  PARCELS,
  SLICK,
  VAULT_BAGS,
  VAULT_BAG_MS,
  VAULT_CALL_MS,
  VAULT_CRACK_MS,
  VAULT_OPEN_MS,
  cheeseBruise,
  pedestrianPose,
  pedestrians,
  type MissionId,
} from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryAccountStore } from './accounts/memoryStore';
import type { CarLot } from './cars/carLot';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

let time: number;
let server: GameServer;
let a: FakeClient;
beforeEach(() => {
  time = 1_000_000_000;
  server = new GameServer({ now: () => time, store: new MemoryAccountStore(), npcs: false });
  a = join('Ann');
});
function join(name: string): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  toSlick(c);
  return c;
}
const lot = (): CarLot =>
  [...(server as unknown as { carLots: Map<string, CarLot> }).carLots.values()][0]!;
const put = (c: FakeClient, at: { x: number; z: number }) =>
  Object.assign(c.session, { x: at.x, z: at.z, level: 0 });
const toSlick = (c: FakeClient) => put(c, { x: SLICK.x, z: SLICK.z + 1.7 });
const start = (c: FakeClient, mission: MissionId) => c.send({ type: 'startMission', mission });
const doing = (c: FakeClient) => c.received('mission').at(-1)?.mission;
const over = (c: FakeClient) => c.received('missionOver').at(-1);
const stars = (c: FakeClient) => lot().police.stars(c.session.id);
const cash = (c: FakeClient) => c.session.account.cash;
function pass(ms: number): void {
  time += ms;
  server.tick();
}

describe('taking on a mission', () => {
  it('needs Slick, one at a time, and no shift or police', () => {
    put(a, { x: 0, z: 29 });
    start(a, 'lesson');
    expect(doing(a)).toBeUndefined();
    toSlick(a);
    lot().police.crime(a.session, 'theft');
    start(a, 'parcels');
    expect(doing(a)).toBeUndefined();
    lot().police.clear(a.session.id);
    start(a, 'parcels');
    expect(doing(a)?.id).toBe('parcels');
    start(a, 'wheels');
    expect(doing(a)?.id).toBe('parcels');
  });

  it('can be given up, for nothing', () => {
    const had = cash(a);
    start(a, 'parcels');
    a.send({ type: 'quitMission' });
    expect(doing(a)).toBeNull();
    expect(over(a)).toMatchObject({ won: false, pay: 0 });
    expect(cash(a)).toBe(had);
  });

  it('is blown if you’re busted', () => {
    start(a, 'parcels');
    const car = lot() as unknown as { arrest(s: unknown, fine: number): void };
    car.arrest(a.session, FINE_PER_STAR);
    expect(over(a)).toMatchObject({ won: false, why: 'You were busted' });
  });
});

describe('a car to order', () => {
  it('pays for the right one, stopped by Slick with no police about, and only now and then', () => {
    const had = cash(a);
    start(a, 'wheels');
    const { model, at } = doing(a)!;
    expect(doing(a)?.step).toBe('steal');
    const car = [...lot().cars.values()].find((c) => c.model === model && c.kind === 'street')!;
    expect(at).toBeDefined();
    Object.assign(car, { hotwiredBy: a.session.id, driver: a.session.id });
    a.session.carId = car.id;
    pass(100);
    expect(doing(a)?.step).toBe('deliver');
    Object.assign(car, { x: CAR_DROP.x, z: CAR_DROP.z, rotY: Math.PI / 2 });
    put(a, CAR_DROP);
    lot().police.crime(a.session, 'theft');
    pass(100);
    pass(1000);
    expect(doing(a)?.step).toBe('deliver');
    lot().police.clear(a.session.id);
    pass(100);
    expect(over(a)).toMatchObject({ mission: 'wheels', won: true, pay: MISSIONS.wheels.pay });
    expect(cash(a)).toBe(had + MISSIONS.wheels.pay);
    expect(a.session.carId).toBeNull();
    // Back where it came from, locked.
    expect(lot().cars.get(car.id)).toMatchObject({ ...car.home, hotwiredBy: null, driver: null });
    toSlick(a);
    start(a, 'wheels');
    expect(doing(a)).toBeNull();
    pass(MISSIONS.wheels.restMs);
    start(a, 'wheels');
    expect(doing(a)?.id).toBe('wheels');
  });

  it('is no good in the wrong car', () => {
    start(a, 'wheels');
    const { model } = doing(a)!;
    const car = [...lot().cars.values()].find((c) => c.model !== model && c.kind === 'street')!;
    Object.assign(car, { hotwiredBy: a.session.id, driver: a.session.id, ...CAR_DROP });
    a.session.carId = car.id;
    pass(100);
    pass(1000);
    expect(doing(a)?.step).toBe('steal');
  });
});

describe('parcels', () => {
  it('go to each doorstep in turn, and somebody talks halfway', () => {
    const had = cash(a);
    start(a, 'parcels');
    for (let i = 0; i < PARCELS; i++) {
      expect(doing(a)).toMatchObject({ step: 'drop', left: PARCELS - i });
      expect(stars(a)).toBe(i < 2 ? 0 : 1);
      put(a, doing(a)!.at!);
      pass(100);
    }
    expect(over(a)?.won).toBe(true);
    expect(cash(a)).toBe(had + MISSIONS.parcels.pay);
  });

  it('are no use late', () => {
    start(a, 'parcels');
    pass(doing(a)!.endsAt! - time + 100);
    expect(over(a)).toMatchObject({ won: false, why: 'Out of time' });
  });
});

describe('a quiet word', () => {
  it('is for the right person, and then back to Slick', () => {
    start(a, 'lesson');
    const { townie } = doing(a)!;
    const p = pedestrians().find((q) => q.id === townie!.id)!;
    const { missions } = lot();
    missions.floored(a.session, pedestrians().find((q) => q !== p)!.id);
    expect(doing(a)?.step).toBe('find');
    pass(100);
    // (Out of doors for a while yet; wait for them to be on their feet.)
    for (let i = 0; i < 400; i++) {
      const pose = pedestrianPose(p, time / 1000);
      if (pose.activity === 'walk') break;
      time += 1000;
    }
    const at = pedestrianPose(p, time / 1000);
    put(a, { x: at.x + 0.8, z: at.z });
    a.send({ type: 'slap', targetId: p.id });
    expect(doing(a)?.step).toBe('back');
    toSlick(a);
    pass(100);
    expect(over(a)).toMatchObject({ won: true, pay: MISSIONS.lesson.pay });
  });
});

describe('hot cheese', () => {
  /** In a stolen car, wherever. */
  const drive = (c: FakeClient, at: { x: number; z: number }) => {
    const car = [...lot().cars.values()].find((o) => o.kind === 'street' && !o.driver)!;
    Object.assign(car, { hotwiredBy: c.session.id, driver: c.session.id });
    c.session.carId = car.id;
    move(c, car, at);
    return car;
  };
  const move = (c: FakeClient, car: object, at: { x: number; z: number }) => {
    Object.assign(car, { x: at.x, z: at.z, rotY: Math.PI / 2 });
    put(c, at);
  };
  const load = (c: FakeClient) => {
    start(c, 'smuggle');
    const car = drive(c, doing(c)!.at!);
    pass(100);
    pass(700);
    pass(CRATE_LOAD_MS + 100);
    return car;
  };
  const crash = (c: FakeClient, hard: number) => {
    time += 1000;
    c.send({ type: 'carCrash', side: 'front', hard });
  };

  it('needs a car, stopped by the crate for a bit', () => {
    start(a, 'smuggle');
    const { at } = doing(a)!;
    put(a, at!);
    pass(5000);
    pass(5000);
    expect(doing(a)?.step).toBe('load');
    const car = drive(a, at!);
    pass(100);
    pass(700);
    expect(doing(a)?.loadAt).toBeGreaterThan(time);
    // Moving again starts it over.
    move(a, car, { x: at!.x + 1, z: at!.z });
    pass(CRATE_LOAD_MS);
    expect(doing(a)?.step).toBe('load');
    pass(700);
    pass(CRATE_LOAD_MS);
    expect(doing(a)?.step).toBe('run');
    expect(a.last('carUpdate')?.car).toMatchObject({ id: car.id, cargo: true });
  });

  it('brings two stars, and pays at the boat, which is the end of it for the police too', () => {
    const had = cash(a);
    const car = load(a);
    expect(stars(a)).toBe(0);
    pass(CRATE_CALL_MS + 100);
    expect(stars(a)).toBe(2);
    const { at } = doing(a)!;
    move(a, car, at!);
    pass(100);
    expect(over(a)).toMatchObject({ mission: 'smuggle', won: true, pay: MISSIONS.smuggle.pay });
    expect(cash(a)).toBe(had + MISSIONS.smuggle.pay);
    expect(stars(a)).toBe(0);
    expect(car.cargo).toBeUndefined();
  });

  it('is worth less for every knock, but never nothing', () => {
    const car = load(a);
    crash(a, 1);
    pass(100);
    expect(doing(a)?.worth).toBe(MISSIONS.smuggle.pay - cheeseBruise(1));
    crash(a, 0);
    pass(100);
    expect(doing(a)?.worth).toBe(MISSIONS.smuggle.pay - cheeseBruise(1) - cheeseBruise(0));
    // (Even once the car can't look any worse.)
    for (let i = 0; i < 12; i++) crash(a, 1);
    move(a, car, doing(a)!.at!);
    pass(100);
    expect(over(a)).toMatchObject({ won: true, pay: CHEESE_LEAST });
  });

  it('stays on the car if you get out, and is lost with it', () => {
    const car = load(a);
    a.session.carId = null;
    car.driver = null;
    pass(100);
    expect(doing(a)).toMatchObject({ step: 'return' });
    a.session.carId = car.id;
    car.driver = a.session.id;
    pass(100);
    expect(doing(a)?.step).toBe('run');
    a.session.carId = null;
    car.driver = null;
    lot().remove(car);
    pass(100);
    expect(over(a)).toMatchObject({ won: false, why: 'You lost the crate' });
  });

  it('comes off the car when you’re busted, give up, or miss the boat', () => {
    const car = load(a);
    pass(doing(a)!.endsAt! - time + 100);
    expect(over(a)).toMatchObject({ won: false, why: 'The boat’s sailed' });
    expect(car.cargo).toBeUndefined();
    lot().police.clear(a.session.id);
    a.session.carId = null;
    toSlick(a);
    const again = load(a);
    a.send({ type: 'quitMission' });
    expect(again.cargo).toBeUndefined();
    // (No getting out of it by giving up.)
    expect(stars(a)).toBe(2);
    lot().police.clear(a.session.id);
    a.session.carId = null;
    toSlick(a);
    const last = load(a);
    (lot() as unknown as { arrest(s: unknown, fine: number): void }).arrest(a.session, 0);
    expect(over(a)).toMatchObject({ won: false, why: 'You were busted' });
    expect(last.cargo).toBeUndefined();
  });
});

describe('the bank', () => {
  const crack = (c: FakeClient, ms = VAULT_CRACK_MS.min + 500) => {
    put(c, BANK_VAULT.spot);
    c.send({ type: 'vault', do: 'try' });
    pass(ms);
    c.send({ type: 'vault', do: 'cracked' });
  };
  const bag = (c: FakeClient) => {
    pass(VAULT_BAG_MS);
    c.send({ type: 'vault', do: 'bag' });
  };

  it('pays by the bag, once the police are off your back', () => {
    const had = cash(a);
    start(a, 'bank');
    a.send({ type: 'vault', do: 'try' });
    expect(doing(a)?.step).toBe('vault');
    crack(a);
    expect(doing(a)?.step).toBe('grab');
    // Nobody's phoned yet.
    expect(stars(a)).toBe(0);
    expect(a.last('vaultIs')?.vault).toEqual({ open: true, bags: VAULT_BAGS });
    for (let i = 0; i < 3; i++) bag(a);
    // Not two at once.
    a.send({ type: 'vault', do: 'bag' });
    expect(doing(a)?.bags).toBe(3);
    put(a, { x: BANK.doorX, z: BANK.room.minZ - 3 });
    pass(100);
    expect(doing(a)?.step).toBe('back');
    toSlick(a);
    pass(100);
    expect(doing(a)?.step).toBe('back');
    pass(VAULT_CALL_MS);
    expect(stars(a)).toBe(4);
    expect(doing(a)?.step).toBe('back');
    lot().police.clear(a.session.id);
    pass(100);
    expect(over(a)).toMatchObject({ won: true, pay: 3 * MISSIONS.bank.pay });
    expect(cash(a)).toBe(had + 3 * MISSIONS.bank.pay);
    // Not again for a good while.
    pass(VAULT_OPEN_MS);
    expect(a.last('vaultIs')?.vault).toEqual({ open: false, bags: VAULT_BAGS });
    start(a, 'bank');
    expect(doing(a)).toBeNull();
  });

  it('sets the alarm off if you slip, or are too quick to be true', () => {
    start(a, 'bank');
    crack(a, 500);
    expect(over(a)?.won).toBe(false);
    expect(stars(a)).toBe(2);
    expect(a.last('vaultIs')?.vault.open).toBe(false);
  });

  it('is no place to hide from the police', () => {
    start(a, 'bank');
    crack(a);
    bag(a);
    for (let i = 0; i < 60; i++) pass(1000);
    expect(stars(a)).toBeGreaterThanOrEqual(4);
  });

  it('is one job at a time, and the vault shuts on an empty-handed robber', () => {
    const b = join('Ben');
    start(a, 'bank');
    start(b, 'bank');
    expect(doing(b)).toBeUndefined();
    crack(a);
    pass(VAULT_OPEN_MS + 100);
    expect(over(a)).toMatchObject({ won: false });
    lot().police.clear(b.session.id);
    start(b, 'bank');
    expect(doing(b)).toBeUndefined();
  });

  it('still counts if you give up with the vault open', () => {
    start(a, 'bank');
    crack(a);
    a.send({ type: 'quitMission' });
    expect(stars(a)).toBe(4);
  });

  it('gives nobody a second go by leaving halfway', () => {
    start(a, 'bank');
    crack(a);
    a.send({ type: 'leaveLobby' });
    expect(a.session.account.stats.missions?.restUntil.bank).toBeGreaterThan(time);
  });
});
