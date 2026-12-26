import {
  CASINO_FLOOR,
  CAR_MODELS,
  CALL_MS,
  FINE_PER_STAR,
  LOOK_MS,
  MOD_SHOP_SPOT,
  STREET_CARS,
  THEFT_MIN_MS,
  hitsObstacle,
  loseAfter,
  onRoad,
  platesPrice,
  routeTo,
  streetSpots,
} from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryAccountStore } from './accounts/memoryStore';
import type { Car, CarLot } from './cars/carLot';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

const STEP = 1000 / 15;
let time: number;
let server: GameServer;
beforeEach(() => {
  time = 1_000_000;
  server = new GameServer({ now: () => time, store: new MemoryAccountStore(), npcs: false });
});

function joined(name = 'Ann'): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  return c;
}
const lot = (): CarLot =>
  [...(server as unknown as { carLots: Map<string, CarLot> }).carLots.values()][0]!;
const patrols = (): Car[] => [...lot().cars.values()].filter((c) => c.kind === 'police');
const stars = (c: FakeClient) => c.received('wanted').at(-1)?.stars ?? 0;

/** Let the game run, `each` tick, until `stop` says so. Returns how long it was (s). */
function run(seconds: number, stop: () => boolean = () => false, each: () => void = () => {}) {
  for (let t = 0; t < seconds; t += STEP / 1000) {
    if (stop()) return t;
    time += STEP;
    each();
    server.tick();
  }
  return seconds;
}

function steal(c: FakeClient, i = 0): Car {
  const { id, x, z } = STREET_CARS[i]!;
  Object.assign(c.session, { x, z: z - 2.4, level: 0 });
  c.send({ type: 'stealCar', carId: id });
  time += THEFT_MIN_MS.pick + 500;
  c.send({ type: 'theftResult', carId: id, ok: true });
  time += THEFT_MIN_MS.wire + 500;
  c.send({ type: 'theftResult', carId: id, ok: true });
  return lot().cars.get(id)!;
}

/** Steal a car with the police looking on. */
function stealSeen(c: FakeClient): Car {
  const car = steal(c);
  lot().police.crime(c.session, 'theft');
  return car;
}

/** Botch a break-in, and stand there with the alarm going. */
function botch(c: FakeClient, i = 0): void {
  const { id, x, z } = STREET_CARS[i]!;
  Object.assign(c.session, { x, z: z - 2.4, level: 0 });
  c.send({ type: 'stealCar', carId: id });
  time += THEFT_MIN_MS.pick + 500;
  c.send({ type: 'theftResult', carId: id, ok: false });
}

/** Drive a car round the streets by magic, at a steady speed. */
function tour(c: FakeClient, car: Car, speed: number): () => void {
  const spots = streetSpots();
  let k = 5;
  let way: Array<{ x: number; z: number }> = [];
  return () => {
    let left = (speed * STEP) / 1000;
    while (left > 0) {
      if (!way.length) way = routeTo(car, spots[(k = (k * 31 + 17) % spots.length)]!).slice(1);
      const to = way[0]!;
      const d = Math.hypot(to.x - car.x, to.z - car.z);
      const go = Math.min(1, left / (d || 1));
      car.x += (to.x - car.x) * go;
      car.z += (to.z - car.z) * go;
      left -= d;
      if (go === 1) way.shift();
    }
    Object.assign(c.session, { x: car.x, z: car.z });
  };
}

describe('the police', () => {
  it('come for a car they saw stolen, and bust a thief who just sits there', () => {
    const c = joined();
    const car = stealSeen(c);
    const { cash } = c.session.account;
    expect(stars(c)).toBe(1);
    expect(run(25, () => c.received('busted').length > 0)).toBeLessThan(20);
    expect(c.received('busted')[0]).toMatchObject({ stars: 1, impounded: true });
    expect(c.session.account.cash).toBe(cash - Math.min(cash, FINE_PER_STAR));
    // On foot, and the car's back where it lives, locked.
    expect(c.session.carId).toBeNull();
    const back = lot().cars.get(car.id)!;
    expect(back).toMatchObject({ x: car.home.x, z: car.home.z, driver: null, hotwiredBy: null });
    // And they go away again.
    run(40);
    expect(patrols()).toHaveLength(0);
  });

  it('never fine you more than you have', () => {
    const c = joined();
    stealSeen(c);
    c.session.account.cash = 30;
    run(25, () => c.received('busted').length > 0);
    expect(c.received('busted')[0]!.fine).toBe(30);
    expect(c.session.account.cash).toBe(0);
  });

  it('keep to the roads, clear of the lamp posts, all through a chase', () => {
    const c = joined();
    const car = stealSeen(c);
    lot().police.crime(c.session, 'theft');
    lot().police.crime(c.session, 'theft');
    let most = 0;
    const go = tour(c, car, 16);
    run(45, undefined, () => {
      go();
      const cars = patrols();
      most = Math.max(most, cars.length);
      for (const p of cars) {
        expect(onRoad(p, CAR_MODELS.policecar.length)).toBe(true);
        expect(hitsObstacle(p, CAR_MODELS.policecar.length, 0.1)).toBe(false);
      }
    });
    expect(most).toBeGreaterThanOrEqual(3);
    expect(c.received('busted')).toHaveLength(0);
  }, 30_000);

  it('can’t see you indoors: keep out of sight long enough and they give up', () => {
    const c = joined();
    stealSeen(c);
    c.send({ type: 'exitCar' });
    Object.assign(c.session, { x: 0, z: 0, level: 0 }); // the casino floor
    const took = run(30, () => stars(c) === 0);
    expect(took).toBeGreaterThan(loseAfter(1) / 1000 - 1);
    expect(took).toBeLessThan(loseAfter(1) / 1000 + 6);
    expect(c.received('busted')).toHaveLength(0);
    expect(patrols().every((p) => !p.siren)).toBe(true);
  });

  it('never hear about a car stolen cleanly', () => {
    const c = joined();
    steal(c);
    run(20);
    expect(c.received('wanted')).toHaveLength(0);
    expect(patrols()).toHaveLength(0);
  });

  it('do hear about one stolen under their noses', () => {
    const c = joined();
    const d = joined('Bob');
    const { x, z } = STREET_CARS[0]!;
    Object.assign(d.session, { x, z: z - 2.4, level: 0 });
    lot().police.crime(d.session, 'theft');
    run(25, () => patrols().length > 0);
    // Parked just up the road.
    Object.assign(patrols()[0]!, { x: x + 10, z: z - 3 });
    steal(c);
    expect(stars(c)).toBe(1);
  });

  it.each([0, 1, 2, 3, 4, 5])('look into a car alarm (%i), and catch whoever hangs about', (i) => {
    const c = joined();
    botch(c, i);
    // Nobody knows who it was, yet.
    expect(stars(c)).toBe(0);
    run(CALL_MS / 1000 - 0.5);
    expect(patrols()).toHaveLength(0);
    run(40, () => stars(c) > 0);
    expect(stars(c)).toBe(1);
    expect(c.received('wanted').at(-1)!.why).toMatch(/worked it out/);
    expect(patrols()).toHaveLength(1);
    // Out of the car, for a look round.
    expect(c.received('officers').some((m) => m.officers[0]?.doing === 'look')).toBe(true);
  });

  it('find nobody if you’ve cleared off, and don’t blame whoever’s passing', () => {
    const c = joined();
    const d = joined('Bob');
    botch(c);
    Object.assign(d.session, { x: c.session.x, z: c.session.z, level: 0 });
    Object.assign(c.session, { x: 0, z: 0, level: 0 }); // the casino floor
    let came = false;
    run(70, undefined, () => (came ||= patrols().some((p) => p.siren)));
    expect(came).toBe(true);
    expect(stars(c)).toBe(0);
    expect(c.received('wanted').at(-1)!.why).toMatch(/never found out/);
    expect(d.received('wanted')).toHaveLength(0);
    // Too late to own up now.
    const { x, z } = STREET_CARS[0]!;
    Object.assign(c.session, { x, z: z - 2.4 });
    run(LOOK_MS / 1000);
    expect(stars(c)).toBe(0);
    run(30);
    expect(patrols()).toHaveLength(0);
  });

  it('come for slapping people, the second time', () => {
    const d = joined('Bob');
    lot().police.crime(d.session, 'slap');
    expect(stars(d)).toBe(0);
    lot().police.crime(d.session, 'slap');
    expect(stars(d)).toBe(1);
  });

  it('forget a stolen car once it has new plates', () => {
    const c = joined();
    const car = stealSeen(c);
    c.session.account.cash = platesPrice(car.model);
    Object.assign(car, MOD_SHOP_SPOT);
    c.send({ type: 'carPlates' });
    expect(stars(c)).toBe(0);
    expect(c.received('wanted').at(-1)!.why).toMatch(/plates/);
  });

  it('spin out if you catch one by the corner, and take it badly', () => {
    const c = joined();
    const car = stealSeen(c);
    const go = tour(c, car, 14);
    run(20, () => patrols().some((p) => Math.hypot(p.x - car.x, p.z - car.z) < 8), go);
    const cop = patrols().find((p) => Math.hypot(p.x - car.x, p.z - car.z) < 8)!;
    c.send({ type: 'carBump', target: { carId: cop.id }, turn: 1 });
    expect(c.received('spunOut').at(-1)).toMatchObject({ carId: cop.id });
    const at = { x: cop.x, z: cop.z };
    run(1);
    expect(cop).toMatchObject(at);
    time += 5000;
    c.send({ type: 'carBump', target: { carId: cop.id }, turn: 1 });
    expect(stars(c)).toBeGreaterThanOrEqual(2);
  });

  it('come first: no racing till you’ve lost them, and nobody steals their cars', () => {
    const c = joined();
    stealSeen(c);
    c.send({ type: 'joinRace', track: 'oval' });
    expect(c.received('error').at(-1)!.message).toMatch(/police/);
    run(3);
    const cop = patrols()[0]!;
    const d = joined('Bob');
    Object.assign(d.session, { x: cop.x, z: cop.z, level: 0 });
    d.send({ type: 'stealCar', carId: cop.id });
    expect(cop.theft).toBeNull();
    expect(cop.driver).toBe(cop.id);
  });

  it('go home when whoever they’re after leaves', () => {
    const c = joined();
    const d = joined('Bob');
    Object.assign(d.session, { x: CASINO_FLOOR.spawn.x, z: CASINO_FLOOR.spawn.z });
    stealSeen(c);
    run(3);
    expect(patrols().length).toBeGreaterThan(0);
    c.send({ type: 'leaveLobby' });
    run(40);
    expect(patrols()).toHaveLength(0);
  });

  /** Wanted, on foot on Main Street, with an officer out after them. */
  function onFoot(): { c: FakeClient; cop: () => { x: number; z: number } | undefined } {
    const c = joined();
    Object.assign(c.session, { x: 20, z: 30, level: 0 });
    lot().police.crime(c.session, 'theft');
    const cop = () => c.received('officers').at(-1)?.officers[0];
    run(30, () => cop() !== undefined);
    expect(cop()).toBeDefined();
    return { c, cop };
  }

  it('jump out and run at you, and have you once they’ve got hold of you', () => {
    const { c, cop } = onFoot();
    expect(c.received('busted')).toHaveLength(0);
    const near = () => Math.hypot(cop()!.x - c.session.x, cop()!.z - c.session.z);
    const before = near();
    run(0.5);
    expect(near()).toBeLessThan(before);
    expect(run(8, () => c.received('busted').length > 0)).toBeLessThan(6);
    // Then back in the car, and off.
    run(40);
    expect(c.received('officers').at(-1)!.officers).toHaveLength(0);
    expect(patrols()).toHaveLength(0);
  });

  it('catch you walking off, but not at a sprint', () => {
    const flee = (speed: number) => {
      const { c } = onFoot();
      const dir = Math.sign(c.session.x - patrols()[0]!.x) || 1;
      run(
        6,
        () => c.received('busted').length > 0,
        () => (c.session.x += (dir * speed * STEP) / 1000),
      );
      return c.received('busted').length;
    };
    expect(flee(4)).toBe(1);
    server = new GameServer({ now: () => time, store: new MemoryAccountStore(), npcs: false });
    expect(flee(9.5)).toBe(0);
  });

  it('go down if you slap them, which they don’t forget', () => {
    const { c, cop } = onFoot();
    c.send({ type: 'slap', targetId: patrols()[0]!.id });
    expect(c.received('error').at(-1)?.code).toBe('too_far');
    Object.assign(c.session, { x: cop()!.x + 1.2, z: cop()!.z });
    c.send({ type: 'slap', targetId: patrols()[0]!.id });
    expect(c.received('slapped')).toHaveLength(1);
    expect(stars(c)).toBe(2);
    run(0.2);
    expect(c.received('officers').at(-1)!.officers[0]).toMatchObject({ doing: 'down' });
  });

  it('ram you into a spin from two stars, not at one', () => {
    const rammed = (crimes: number) => {
      server = new GameServer({ now: () => time, store: new MemoryAccountStore(), npcs: false });
      const c = joined();
      const car = steal(c);
      for (let i = 0; i < crimes; i++) lot().police.crime(c.session, 'theft');
      const go = tour(c, car, 12);
      run(60, () => c.received('spunOut').length > 0, go);
      return c.received('spunOut').some((m) => m.carId === car.id);
    };
    expect(rammed(1)).toBe(false);
    expect(rammed(3)).toBe(true);
  });
});
