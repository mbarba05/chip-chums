import {
  ALARM_COOLDOWN_MS,
  CAR_MODELS,
  CASINO_FLOOR,
  STOLEN_CAR_KEEP_MS,
  STOLEN_CAR_RETURN_MS,
  STREET_CARS,
  HOME_CARS,
  THEFT_MIN_MS,
  isWalkable,
} from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryAccountStore } from './accounts/memoryStore';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

let time: number;
beforeEach(() => {
  time = 1_000_000;
});
const newServer = (store = new MemoryAccountStore()) =>
  new GameServer({ now: () => time, store, npcs: false });
const street = STREET_CARS[0]!; // a Cruiser parked on the far curb, pointing -x
const dealer = CASINO_FLOOR.stations.find((s) => s.kind === 'dealership')!;

function joined(server: GameServer, name = 'Ann'): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  return c;
}
/** Stand on the sidewalk beside the street car. */
function byCar(c: FakeClient, car: { x: number; z: number } = street): void {
  Object.assign(c.session, { x: car.x, z: car.z - 2.4, level: 0 });
}
/** Break into the street car, playing both mini-games at a believable speed. */
function steal(c: FakeClient, carId = street.id): void {
  c.send({ type: 'stealCar', carId });
  time += THEFT_MIN_MS.pick + 500;
  c.send({ type: 'theftResult', carId, ok: true });
  time += THEFT_MIN_MS.wire + 500;
  c.send({ type: 'theftResult', carId, ok: true });
}

describe('cars', () => {
  it('shows a new arrival the cars parked along the street', () => {
    const a = joined(newServer());
    expect(a.last('cars')!.cars.map((c) => c.id)).toEqual(
      [...STREET_CARS, ...HOME_CARS].map((c) => c.id),
    );
  });

  it('parks every street car on the road', async () => {
    const { onRoad } = await import('@chip-chums/shared');
    for (const c of [...STREET_CARS, ...HOME_CARS])
      expect(onRoad(c, CAR_MODELS[c.model].length), c.id).toBe(true);
  });

  it('is locked: you break in with two mini-games, then you’re driving', () => {
    const server = newServer();
    const a = joined(server);
    const b = joined(server, 'Bo');
    byCar(a);
    a.send({ type: 'enterCar', carId: street.id });
    expect(a.last('error')?.message).toMatch(/locked/);
    a.send({ type: 'stealCar', carId: street.id });
    expect(a.last('theftStage')).toMatchObject({ stage: 'pick' });
    expect(b.last('carUpdate')!.car.breakIn).toBe(true);
    time += THEFT_MIN_MS.pick + 100;
    a.send({ type: 'theftResult', carId: street.id, ok: true });
    expect(a.last('theftStage')).toMatchObject({ stage: 'wire' });
    time += THEFT_MIN_MS.wire + 100;
    a.send({ type: 'theftResult', carId: street.id, ok: true });
    expect(b.last('carUpdate')!.car).toMatchObject({
      driver: a.session.id,
      hotwiredBy: a.session.id,
      breakIn: false,
    });
    expect(a.session.carId).toBe(street.id);
  });

  it('sets the alarm off if you fail, or "win" impossibly fast, then makes you wait', () => {
    const server = newServer();
    const a = joined(server);
    const b = joined(server, 'Bo');
    byCar(a);
    a.send({ type: 'stealCar', carId: street.id });
    time += 200; // nobody picks a lock in 0.2 s
    a.send({ type: 'theftResult', carId: street.id, ok: true });
    expect(b.last('carAlarm')).toEqual({ type: 'carAlarm', carId: street.id });
    expect(a.session.carId).toBeNull();
    a.send({ type: 'stealCar', carId: street.id });
    expect(a.last('error')?.message).toMatch(/alarm/);
    time += ALARM_COOLDOWN_MS;
    a.send({ type: 'stealCar', carId: street.id });
    time += THEFT_MIN_MS.pick;
    a.send({ type: 'theftResult', carId: street.id, ok: false });
    expect(b.received('carAlarm')).toHaveLength(2);
  });

  it('only lets you break in from beside the car, one thief at a time', () => {
    const server = newServer();
    const a = joined(server);
    const b = joined(server, 'Bo');
    a.send({ type: 'stealCar', carId: street.id });
    expect(a.last('error')?.code).toBe('too_far');
    byCar(a);
    byCar(b);
    a.send({ type: 'stealCar', carId: street.id });
    b.send({ type: 'stealCar', carId: street.id });
    expect(b.last('error')?.message).toMatch(/already at it/);
  });

  it('checks driving like walking: on the road, no faster than the car can go', () => {
    const server = newServer();
    const a = joined(server);
    const b = joined(server, 'Bo');
    byCar(a);
    steal(a);
    b.clear();
    time += 500;
    a.send({ type: 'drive', seq: 1, x: street.x + 6, z: street.z, rotY: street.rotY, speed: 12 });
    server.tick();
    // (Less the police, who are on their way.)
    const moved = b.last('carMoves')!.cars.filter((c) => !c.id.startsWith('police'));
    expect(moved).toEqual([
      { id: street.id, x: street.x + 6, z: street.z, rotY: Math.round(street.rotY * 100) / 100 },
    ]);
    expect(b.last('positions')!.players[0]).toMatchObject({ id: a.session.id, x: street.x + 6 });
    time += 100;
    a.send({ type: 'drive', seq: 2, x: street.x + 60, z: street.z, rotY: street.rotY, speed: 12 });
    expect(a.last('carCorrection')).toMatchObject({ seq: 2, x: street.x + 6 });
    time += 500;
    // Up on the sidewalk is fine…
    a.send({ type: 'drive', seq: 3, x: street.x + 6, z: 19, rotY: street.rotY, speed: 12 });
    expect(a.last('carCorrection')?.seq).toBe(2);
    // …but not through a lamp post.
    time += 500;
    a.send({ type: 'drive', seq: 4, x: -28, z: 22.6, rotY: street.rotY, speed: 12 });
    expect(a.last('carCorrection')).toMatchObject({ seq: 4 });
  });

  it('keeps you in the car: no walking, drinks or haircuts from behind the wheel', () => {
    const server = newServer();
    const a = joined(server);
    byCar(a);
    steal(a);
    const before = { x: a.session.x, z: a.session.z };
    time += 300;
    a.send({ type: 'move', seq: 9, x: before.x, z: before.z - 1, rotY: 0 });
    expect({ x: a.session.x, z: a.session.z }).toEqual(before);
    a.send({ type: 'buyDrink', drink: 'beer' });
    expect(a.last('error')?.message).toMatch(/Get out of the car/);
  });

  it('lets you out onto the sidewalk, and you can get back in a car you hot-wired', () => {
    const server = newServer();
    const a = joined(server);
    byCar(a);
    steal(a);
    a.send({ type: 'exitCar' });
    expect(a.session.carId).toBeNull();
    expect(isWalkable(CASINO_FLOOR, a.session.x, a.session.z)).toBe(true);
    expect(a.last('correction')).toMatchObject({ x: a.session.x, z: a.session.z });
    a.send({ type: 'enterCar', carId: street.id });
    expect(a.session.carId).toBe(street.id);
  });

  it('blares the horn for as long as it is held, and stops it when the driver gets out', () => {
    const server = newServer();
    const a = joined(server);
    const b = joined(server, 'Bo');
    byCar(a);
    steal(a);
    a.send({ type: 'honk', on: true });
    a.send({ type: 'honk', on: true }); // still held: nothing new
    expect(b.received('honk')).toEqual([{ type: 'honk', carId: street.id, on: true }]);
    a.send({ type: 'honk', on: false });
    expect(b.last('honk')).toMatchObject({ on: false });
    time += 200;
    a.send({ type: 'honk', on: true });
    a.send({ type: 'exitCar' });
    expect(b.last('honk')).toMatchObject({ on: false });
    expect(b.received('honk')).toHaveLength(4);
  });

  it('keeps a stolen car where its thief parked it while they’re around, for a while', () => {
    const server = newServer();
    const a = joined(server);
    const b = joined(server, 'Bo');
    byCar(a);
    steal(a);
    time += 1000;
    a.send({ type: 'drive', seq: 1, x: street.x + 10, z: street.z, rotY: street.rotY, speed: 10 });
    a.send({ type: 'exitCar' });
    time += STOLEN_CAR_RETURN_MS + 1;
    server.tick();
    expect(b.last('carUpdate')!.car).toMatchObject({ hotwiredBy: a.session.id });
    expect(b.last('carUpdate')!.car.x).not.toBe(street.x);
    // Back in it, still theirs: no wiring it again.
    a.send({ type: 'enterCar', carId: street.id });
    expect(a.session.carId).toBe(street.id);
    a.send({ type: 'exitCar' });
    time += STOLEN_CAR_KEEP_MS + 1;
    server.tick();
    expect(b.last('carUpdate')!.car).toMatchObject({ x: street.x, hotwiredBy: null });
  });

  it('sends a stolen car home, locked, a while after its thief has gone', () => {
    const server = newServer();
    const a = joined(server);
    const b = joined(server, 'Bo');
    byCar(a);
    steal(a);
    time += 1000;
    a.send({ type: 'drive', seq: 1, x: street.x + 10, z: street.z, rotY: street.rotY, speed: 10 });
    a.send({ type: 'exitCar' });
    a.send({ type: 'leaveLobby' });
    time += STOLEN_CAR_RETURN_MS + 1;
    server.tick();
    expect(b.last('carUpdate')!.car).toMatchObject({ x: street.x, hotwiredBy: null });
  });

  it('sells cars at the dealership: yours alone, parked outside, kept on your account', () => {
    const store = new MemoryAccountStore();
    const server = newServer(store);
    const a = joined(server);
    const b = joined(server, 'Bo');
    const model = CAR_MODELS.roadster;
    a.send({ type: 'buyCar', model: 'roadster', color: model.colors[0]! });
    expect(a.last('error')?.code).toBe('too_far');
    Object.assign(a.session, { x: dealer.x, z: dealer.z });
    a.send({ type: 'buyCar', model: 'roadster', color: model.colors[0]! });
    expect(a.last('error')?.code).toBe('insufficient_chips');
    a.session.account.cash = model.price + 50;
    a.send({ type: 'buyCar', model: 'roadster', color: '#123456' });
    expect(a.last('error')?.message).toMatch(/color/);
    a.send({ type: 'buyCar', model: 'roadster', color: model.colors[0]! });
    expect(a.last('wallet')).toMatchObject({ cash: 50 });
    const garage = a.last('garage')!.garage;
    expect(garage.cars).toHaveLength(1);
    const car = b.last('carUpdate')!.car;
    expect(car).toMatchObject({ kind: 'owned', ownerName: 'Ann', model: 'roadster' });

    // Nobody else can drive it or steal it.
    byCar(b, car);
    b.send({ type: 'enterCar', carId: car.id });
    expect(b.last('error')?.message).toMatch(/Ann’s car/);
    b.send({ type: 'stealCar', carId: car.id });
    expect(b.last('error')?.message).toMatch(/alarm/);
    byCar(a, car);
    a.send({ type: 'enterCar', carId: car.id });
    expect(a.session.carId).toBe(car.id);

    // It leaves with you, and is saved with your account.
    a.send({ type: 'leaveLobby' });
    expect(b.last('carGone')).toEqual({ type: 'carGone', carId: car.id });
    server.saveAccounts();
    expect(store.findById(a.session.account.id!)!.garage).toEqual(garage);
    a.send({ type: 'joinPublic' });
    expect(a.last('cars')!.cars.some((c) => c.id === car.id)).toBe(true);
  });

  it('puts you behind the wheel to hot-wire it, where it won’t drive until it’s running', () => {
    const server = newServer();
    const a = joined(server);
    const b = joined(server, 'Bo');
    byCar(a);
    a.send({ type: 'stealCar', carId: street.id });
    time += THEFT_MIN_MS.pick + 500;
    a.send({ type: 'theftResult', carId: street.id, ok: true });
    expect(a.last('theftStage')).toMatchObject({ stage: 'wire' });
    expect(b.last('carUpdate')!.car).toMatchObject({ driver: a.session.id, breakIn: true });
    time += 300;
    a.send({ type: 'drive', seq: 1, x: street.x + 2, z: street.z, rotY: street.rotY, speed: 5 });
    time += THEFT_MIN_MS.wire + 500;
    a.send({ type: 'theftResult', carId: street.id, ok: true });
    // It hadn't moved while being wired.
    expect(b.last('carUpdate')!.car).toMatchObject({
      driver: a.session.id,
      breakIn: false,
      x: street.x,
    });
    time += 300;
    a.send({ type: 'drive', seq: 2, x: street.x + 2, z: street.z, rotY: street.rotY, speed: 5 });
    expect(a.last('carCorrection')?.seq).not.toBe(2);
  });

  it('throws you out when the alarm goes off mid hot-wire', () => {
    const server = newServer();
    const a = joined(server);
    byCar(a);
    a.send({ type: 'stealCar', carId: street.id });
    time += THEFT_MIN_MS.pick + 500;
    a.send({ type: 'theftResult', carId: street.id, ok: true });
    expect(a.session.carId).toBe(street.id);
    a.send({ type: 'theftResult', carId: street.id, ok: false });
    expect(a.session.carId).toBeNull();
    expect(a.last('carAlarm')).toBeDefined();
    expect(isWalkable(CASINO_FLOOR, a.session.x, a.session.z, 0)).toBe(true);
  });

  it('lets everyone hear a crash, but not a hundred of them', () => {
    const server = newServer();
    const a = joined(server);
    const b = joined(server, 'Bo');
    byCar(a);
    steal(a);
    b.clear();
    a.send({ type: 'carCrash' });
    a.send({ type: 'carCrash' });
    expect(b.received('carCrashed')).toEqual([{ type: 'carCrashed', carId: street.id }]);
  });
});
