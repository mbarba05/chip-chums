import {
  CAR_MODELS,
  SIGNAL_CROSSINGS,
  STOLEN_CAR_RETURN_MS,
  carHull,
  clearView,
  hitsObstacle,
  onRoad,
  shiftTo,
  signalColor,
} from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryAccountStore } from './accounts/memoryStore';
import type { Car, CarLot } from './cars/carLot';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

const STEP = 1000 / 15;
let time: number;
let server: GameServer;
let c: FakeClient;
const lot = (): CarLot =>
  [...(server as unknown as { carLots: Map<string, CarLot> }).carLots.values()][0]!;
const traffic = (): Car[] => [...lot().cars.values()].filter((o) => lot().traffic.drives(o));
const stars = () => c.received('wanted').at(-1)?.stars ?? 0;

beforeEach(() => {
  time = 1_000_000;
  server = new GameServer({ now: () => time, store: new MemoryAccountStore(), npcs: false });
  c = new FakeClient(server).hello('Ann');
  c.send({ type: 'joinPublic' });
  lot().traffic.on = true;
  [...server.lobbies.lobbies.values()][0]!.sky = { shift: shiftTo(time, 10), weather: 'clear' };
  // On the sidewalk outside the casino.
  stand(20, 21);
});

function stand(x: number, z: number): void {
  Object.assign(c.session, { x, z, level: 0 });
}

function run(seconds: number, stop: () => boolean = () => false, each: () => void = () => {}) {
  for (let t = 0; t < seconds; t += STEP / 1000) {
    if (stop()) return t;
    time += STEP;
    server.tick();
    each();
  }
  return seconds;
}
const far = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);

/** One of them, coming along Main Street with nothing much in front of it. */
function oneComing(): Car {
  let found: Car | undefined;
  run(120, () => {
    found = traffic().find(
      (o) =>
        Math.abs(o.z - 29.5) < 4 &&
        Math.abs(o.x) < 45 &&
        Math.abs(Math.sin(o.rotY)) > 0.99 &&
        ![...lot().cars.values()].some(
          (p) =>
            p !== o &&
            Math.abs(p.z - o.z) < 1.5 &&
            (p.x - o.x) * Math.sin(o.rotY) > 0 &&
            Math.abs(p.x - o.x) < 40,
        ),
    );
    return !!found;
  });
  expect(found).toBeDefined();
  return found!;
}
const inFront = (car: Car, by: number) => ({ x: car.x + Math.sin(car.rotY) * by, z: car.z });

// (Minutes of traffic at a time: slow going on GitHub's machines.)
describe('traffic', { timeout: 30_000 }, () => {
  it('comes by, keeping to the road and out of each other', () => {
    const passed = new Set<string>();
    let most = 0;
    const bad: string[] = [];
    let moving = 0;
    let all = 0;
    run(240, undefined, () => {
      const cars = traffic();
      most = Math.max(most, cars.length);
      for (const car of cars) {
        const { length } = CAR_MODELS[car.model];
        const where = JSON.stringify([car.x, car.z, car.rotY]);
        if (!onRoad(car, length)) bad.push(`off the road ${where}`);
        if (hitsObstacle(car, length, 0.05)) bad.push(`hit a post ${where}`);
        if (far(car, c.session) < 25) passed.add(car.id);
        const speed = far(car, before.get(car.id) ?? car) / (STEP / 1000);
        all++;
        if (speed > 1) moving++;
        expect(speed).toBeLessThan(18);
        for (const other of lot().cars.values())
          if (other !== car && far(car, other) < 7)
            for (const p of carHull(car, length))
              for (const q of carHull(other, CAR_MODELS[other.model].length))
                if (far(p, q) < p.r + q.r - 0.3) bad.push(`${where} ${JSON.stringify(other)}`);
      }
      before.clear();
      for (const car of cars) before.set(car.id, { x: car.x, z: car.z });
    });
    expect(bad).toEqual([]);
    expect(most).toBeGreaterThanOrEqual(6);
    expect(passed.size).toBeGreaterThan(3);
    expect(moving / all).toBeGreaterThan(0.5);
  });
  const before = new Map<string, { x: number; z: number }>();

  it('never turns up, or goes, in plain sight', () => {
    let known = new Map<string, Car>();
    run(120, undefined, () => {
      const now = new Map(traffic().map((o) => [o.id, { ...o }]));
      for (const [id, car] of [...now, ...known])
        if (now.has(id) !== known.has(id) && far(car, c.session) < 135)
          expect(clearView(c.session, car)).toBe(false);
      known = now;
    });
  });

  it('is quieter at night, and there is none with nobody about', () => {
    [...server.lobbies.lobbies.values()][0]!.sky.shift = shiftTo(time, 23);
    let most = 0;
    run(40, undefined, () => (most = Math.max(most, traffic().length)));
    expect(most).toBeGreaterThan(1);
    // (Up to four near you, and one or two more on their way off.)
    expect(most).toBeLessThanOrEqual(7);
    stand(1000, 1000);
    run(2);
    expect(traffic()).toHaveLength(0);
  });

  it('waits at red lights, and goes on when they change', () => {
    // By the lights at the end of Maple Lane.
    stand(-60, 21);
    const s = SIGNAL_CROSSINGS[0]!;
    const inside = new Map<string, boolean>();
    let ran = 0;
    let crossed = 0;
    let waited = 0;
    run(240, undefined, () => {
      for (const car of traffic()) {
        const { length } = CAR_MODELS[car.model];
        const nose = inFront(car, length / 2);
        const main = Math.abs(Math.sin(car.rotY)) > 0.99;
        const now = Math.abs(car.z - s.z) < 5 && Math.abs(nose.x - s.x) < 8;
        const color = signalColor(s, 'x', time);
        if (main && now && inside.get(car.id) === false) {
          crossed++;
          if (color === 'red') ran++;
        }
        if (main && !now && color === 'red' && Math.abs(nose.x - s.x) < 14) waited++;
        inside.set(car.id, now);
      }
    });
    expect(crossed).toBeGreaterThan(8);
    expect(waited).toBeGreaterThan(30);
    expect(ran).toBe(0);
  });

  it('stops for someone in the road, honks, then goes round them', () => {
    const car = oneComing();
    const at = inFront(car, 18);
    stand(at.x, at.z);
    let nearest = Infinity;
    run(5, undefined, () => (nearest = Math.min(nearest, far(car, c.session))));
    expect(nearest).toBeGreaterThan(3);
    expect(nearest).toBeLessThan(8);
    expect(c.received('honk').some((m) => m.carId === car.id)).toBe(true);
    // (If the other lane's busy it has to wait for that.)
    const way = Math.sign(Math.sin(car.rotY));
    const took = run(60, () => (car.x - at.x) * way > 8);
    expect(took).toBeLessThan(60);
    expect(nearest).toBeGreaterThan(2);
  });

  it('spins out when rammed, which gets you noticed, then drives on', () => {
    const car = oneComing();
    const mine = [...lot().cars.values()].find((o) => o.id === 'street-2')!;
    mine.hotwiredBy = c.session.id;
    stand(mine.x, mine.z - 2.4);
    c.send({ type: 'enterCar', carId: mine.id });
    Object.assign(mine, inFront(car, -5), { rotY: car.rotY });
    c.send({ type: 'carBump', target: { carId: car.id }, turn: 1 });
    expect(c.received('spunOut').at(-1)?.carId).toBe(car.id);
    // Both of them show it.
    expect(car.dents?.some((d) => d > 0)).toBe(true);
    expect(mine.dents?.[0]).toBe(1);
    const at = { x: car.x, z: car.z };
    run(2);
    c.send({ type: 'carCrash', side: 'front', hard: 0.9, into: car.id });
    expect(mine.dents?.[0]).toBe(3);
    expect(c.received('carUpdate').some((m) => m.car.id === mine.id && m.car.dents)).toBe(true);
    expect(far(car, at)).toBeLessThan(0.01);
    expect(run(20, () => far(car, at) > 10)).toBeLessThan(20);
  });

  it('can be stopped and taken off its driver, who calls the police', () => {
    const car = oneComing();
    stand(car.x, car.z + 2);
    c.send({ type: 'stealCar', carId: car.id });
    expect(car.driver).toBe(car.id); // too fast
    const at = inFront(car, 16);
    stand(at.x, at.z);
    run(5);
    stand(car.x, car.z - 2.2);
    c.send({ type: 'stealCar', carId: car.id });
    expect(car.driver).toBe(c.session.id);
    expect(c.received('carjacked')).toHaveLength(1);
    expect(stars()).toBe(1);
    expect(lot().traffic.drives(car)).toBe(false);
    // Out, and back in: it's open.
    c.send({ type: 'exitCar' });
    expect(car.driver).toBe(null);
    c.send({ type: 'enterCar', carId: car.id });
    expect(car.driver).toBe(c.session.id);
    // Left somewhere, it's gone in the end.
    c.send({ type: 'exitCar' });
    lot().police.clear(c.session.id);
    stand(car.x - 90, 21);
    time += STOLEN_CAR_RETURN_MS + 1000;
    run(1);
    expect(lot().cars.has(car.id)).toBe(false);
  });
});
