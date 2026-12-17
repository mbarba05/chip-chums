import {
  CASINO_FLOOR,
  VALET_BAYS,
  VALET_CURBS,
  VALET_FEE,
  VALET_MAX_TIP,
  VALET_PAR_MS,
  type JobView,
} from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryAccountStore } from './accounts/memoryStore';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

let time: number;
let server: GameServer;
beforeEach(() => {
  time = 1_000_000;
  server = new GameServer({ now: () => time, store: new MemoryAccountStore(), npcs: false });
});

const board = CASINO_FLOOR.stations.find((s) => s.kind === 'jobs')!;

function joined(name: string): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  return c;
}

/** At the job board, on a valet shift, with the first guest pulled up. */
function onShift(name = 'Val'): FakeClient {
  const c = joined(name);
  Object.assign(c.session, { x: board.x, z: board.z, level: 0 });
  c.send({ type: 'startJob', job: 'valet' });
  advance(10);
  return c;
}

function advance(ms: number): void {
  time += ms;
  server.tick();
}

interface ServerCar {
  x: number;
  z: number;
  rotY: number;
  kind: string;
}
const lot = () =>
  [
    ...(
      server as unknown as { carLots: Map<string, { cars: Map<string, ServerCar> }> }
    ).carLots.values(),
  ][0]!.cars;

const job = (c: FakeClient): JobView | null => c.last('job')?.job ?? null;

/** Get in the job's car, "drive" it (by magic) to `to`, and get out. */
function deliver(c: FakeClient, to: { x: number; z: number; rotY: number }): void {
  const task = job(c)!.task!;
  const car = lot().get(task.carId)!;
  Object.assign(c.session, { x: car.x, z: car.z - 2.4 });
  c.send({ type: 'enterCar', carId: task.carId });
  expect(c.session.carId).toBe(task.carId);
  Object.assign(car, to);
  c.send({ type: 'exitCar' });
}

describe('the valet job', () => {
  it('is picked at the job board, not from anywhere', () => {
    const c = joined('Val');
    Object.assign(c.session, { x: board.x + 20, z: board.z, level: 0 });
    c.send({ type: 'startJob', job: 'valet' });
    expect(c.last('error')).toMatchObject({ code: 'too_far' });
    expect(job(c)).toBeNull();
  });

  it('brings a guest car to the curb that only the valet can drive', () => {
    const c = onShift();
    const task = job(c)!.task!;
    expect(task).toMatchObject({ kind: 'park', bay: 1, dents: 0 });
    const car = lot().get(task.carId)!;
    expect(car).toMatchObject({ kind: 'valet', x: VALET_CURBS[0]!.x, z: VALET_CURBS[0]!.z });

    const other = joined('Sneaky');
    Object.assign(other.session, { x: car.x, z: car.z - 2.4, level: 0 });
    other.send({ type: 'enterCar', carId: task.carId });
    expect(other.last('error')?.message).toMatch(/guest/);
    other.send({ type: 'stealCar', carId: task.carId });
    expect(other.last('error')?.message).toMatch(/guest/);
    expect(other.session.carId).toBeNull();
  });

  it('pays the fee and the full tip for a quick, clean park in a bay', () => {
    const c = onShift();
    const cash = c.session.account.cash;
    advance(5000);
    deliver(c, VALET_BAYS[2]!);
    const fee = VALET_FEE.park;
    expect(c.last('jobPaid')).toEqual({ type: 'jobPaid', fee, tip: VALET_MAX_TIP });
    expect(c.session.account.cash).toBe(cash + fee + VALET_MAX_TIP);
    expect(job(c)).toMatchObject({ done: 1, earned: fee + VALET_MAX_TIP, task: null });
    // The car stays parked in the lot.
    expect(lot().get(c.received('job').at(-2)!.job!.task!.carId)).toBeDefined();
    // A breather, then the next guest.
    advance(3000);
    expect(job(c)!.task).not.toBeNull();
  });

  it('doesn’t pay for a car left out on the street, and tips less for slow or dented work', () => {
    const c = onShift();
    const cash = c.session.account.cash;
    deliver(c, { x: -30, z: 25, rotY: Math.PI / 2 });
    expect(c.last('error')?.message).toMatch(/bay/);
    expect(c.session.account.cash).toBe(cash);

    // Back in, a bump on the way, and 10 s past par.
    const carId = job(c)!.task!.carId;
    const car = lot().get(carId)!;
    Object.assign(c.session, { x: car.x, z: car.z - 2.4 });
    c.send({ type: 'enterCar', carId });
    c.send({ type: 'carCrash' });
    expect(job(c)!.task!.dents).toBe(1);
    time += VALET_PAR_MS.park + 10_000;
    Object.assign(car, VALET_BAYS[0]!);
    c.send({ type: 'exitCar' });
    expect(c.last('jobPaid')).toEqual({ type: 'jobPaid', fee: VALET_FEE.park, tip: 25 - 10 - 8 });
  });

  it('sends a guest home: bring a parked car back to the curb and it drives off', () => {
    const c = onShift();
    // Three cars parked: the next guest is leaving.
    for (const bay of VALET_BAYS.slice(0, 3)) {
      deliver(c, bay);
      advance(3000);
    }
    const task = job(c)!.task!;
    expect(task.kind).toBe('fetch');
    expect(lot().get(task.carId)!.kind).toBe('valet');
    deliver(c, { ...VALET_CURBS[1]!, z: VALET_CURBS[1]!.z });
    expect(c.last('jobPaid')).toMatchObject({ fee: VALET_FEE.fetch });
    expect(lot().has(task.carId)).toBe(false);
    expect(c.last('carGone')).toEqual({ type: 'carGone', carId: task.carId });
  });

  it('hands the guests’ cars on when you quit, or leave', () => {
    const c = onShift();
    deliver(c, VALET_BAYS[0]!);
    advance(3000);
    // One parked, and maybe another guest at the curb (or the parked one is wanted back).
    expect([...lot().values()].filter((car) => car.kind === 'valet').length).toBeGreaterThan(0);
    c.send({ type: 'quitJob' });
    expect(job(c)).toBeNull();
    expect([...lot().values()].filter((car) => car.kind === 'valet')).toHaveLength(0);

    const d = onShift('Dee');
    expect(job(d)!.task).not.toBeNull();
    d.send({ type: 'leaveLobby' });
    expect([...lot().values()].filter((car) => car.kind === 'valet')).toHaveLength(0);
  });

  it('quitting while driving a guest’s car gets you out of it', () => {
    const c = onShift();
    const carId = job(c)!.task!.carId;
    const car = lot().get(carId)!;
    Object.assign(c.session, { x: car.x, z: car.z - 2.4 });
    c.send({ type: 'enterCar', carId });
    c.send({ type: 'quitJob' });
    expect(c.session.carId).toBeNull();
    expect(lot().has(carId)).toBe(false);
  });

  it('keeps four valets busy at once: nobody shares a bay or a curb spot, and everyone gets paid', () => {
    const valets = ['Ann', 'Bo', 'Cy', 'Di'].map((n) => onShift(n));
    const curbX = [-18.5, -1.5]; // room along the red curb to drop a car back
    for (let round = 0; round < 40; round++) {
      // No two cars on top of each other, and no bay promised twice.
      const cars = [...lot().values()];
      for (let i = 0; i < cars.length; i++)
        for (let j = i + 1; j < cars.length; j++)
          expect(Math.hypot(cars[i]!.x - cars[j]!.x, cars[i]!.z - cars[j]!.z)).toBeGreaterThan(2);
      const promised = valets
        .map((c) => job(c)?.task)
        .filter((t) => t?.kind === 'park')
        .map((t) => t!.bay);
      expect(new Set(promised).size).toBe(promised.length);

      const c = valets[round % valets.length]!;
      const task = job(c)?.task;
      if (task?.kind === 'park')
        deliver(
          c,
          VALET_BAYS.find((b) => b.number === task.bay)!,
        );
      else if (task?.kind === 'fetch') {
        const x = curbX.find((x) =>
          [...lot().values()].every((car) => Math.hypot(car.x - x, car.z - VALET_CURBS[0]!.z) > 5),
        );
        if (x !== undefined) deliver(c, { ...VALET_CURBS[0]!, x });
      }
      advance(3000);
    }
    // Everyone worked: several cars each, parked and fetched, and paid for every one.
    for (const c of valets) {
      expect(job(c)!.done).toBeGreaterThanOrEqual(5);
      expect(c.received('jobPaid')).toHaveLength(job(c)!.done);
    }
    expect(valets.some((c) => c.received('jobPaid').some((m) => m.fee === VALET_FEE.fetch))).toBe(
      true,
    );
  });
});
