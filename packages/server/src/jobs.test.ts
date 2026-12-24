import {
  CASINO_FLOOR,
  MAIL_FEE,
  MAIL_MAX_BONUS,
  MAIL_ROUND,
  HOUSES,
  LANE_ROAD,
  MAIL_TRUCK_SPOT,
  SHIFT_REST_MS,
  SHIFT_WORK,
  SIDE_STREETS,
  mailboxFor,
  ROAD,
  VALET_PICKUP,
  VALET_BAYS,
  VALET_CURBS,
  VALET_FEE,
  VALET_MAX_TIP,
  VALET_PAR_MS,
  bayAt,
  MOVE_ITEM_FEE,
  MOVE_MAX_BONUS,
  MOVE_MAX_ITEMS,
  MOVE_MIN_ITEMS,
  MOVE_TRUCK_NEAR,
  MOVING_TRUCK_SPOT,
  moveSpot,
  truckDoors,
  type MoveView,
  type JobView,
  type ValetTask,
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

/** At the job board, on a valet shift. */
function onShift(name = 'Val'): FakeClient {
  const c = joined(name);
  Object.assign(c.session, { x: board.x, z: board.z, level: 0 });
  c.send({ type: 'startJob', job: 'valet' });
  return c;
}

/** Let time pass, a tenth of a second a tick (guests' cars drive themselves). */
function run(ms: number): void {
  for (let t = 0; t < ms; t += 100) {
    time += 100;
    server.tick();
  }
}

interface ServerCar {
  id: string;
  x: number;
  z: number;
  rotY: number;
  kind: string;
  model?: string;
  ownerId?: string | null;
  driver?: string | null;
  guest?: { where: string } | null;
}
const lot = () =>
  [
    ...(
      server as unknown as { carLots: Map<string, { cars: Map<string, ServerCar> }> }
    ).carLots.values(),
  ][0]!.cars;
const guestCars = () => [...lot().values()].filter((car) => car.kind === 'valet');

/** In the road beside a house: `fromCurb` meters out from the curb on its side. */
function inLane(houseId: string, fromCurb: number): { x: number; z: number } {
  const house = HOUSES.find((h) => h.id === houseId)!;
  const street = SIDE_STREETS.find((s) => s.id === house.street)!;
  const box = mailboxFor(houseId)!;
  const across = street.along === 'z' ? 'x' : 'z';
  const side = Math.sign(house[across] - street.at);
  const at = street.at + side * (LANE_ROAD / 2 - fromCurb);
  return street.along === 'z' ? { x: at, z: box.z } : { x: box.x, z: at };
}

const job = (c: FakeClient): JobView | null => c.last('job')?.job ?? null;
const desk = (c: FakeClient): ValetTask[] => c.last('valetDesk')?.tasks ?? [];

/** Wait (up to two minutes) for a task on the desk nobody's doing yet. */
function nextTask(c: FakeClient, kind: ValetTask['kind']): ValetTask {
  for (let t = 0; t < 120_000; t += 500) {
    const task = desk(c).find((d) => d.kind === kind && d.valetId === null);
    if (task) return task;
    run(500);
  }
  throw new Error(`no ${kind} task turned up`);
}

/** Walk up to a car beside the door on the casino's side. */
function walkTo(c: FakeClient, car: ServerCar): void {
  Object.assign(c.session, { x: car.x, z: car.z - 2.4, level: 0 });
}

/** Take a waiting guest's keys. */
function takeKeys(c: FakeClient, task: ValetTask): void {
  walkTo(c, lot().get(task.carId)!);
  c.send({ type: 'takeKeys', carId: task.carId });
}

/** Get in a car, drive it (by magic) to `to`, and get out. */
function deliver(c: FakeClient, carId: string, to: { x: number; z: number; rotY: number }): void {
  const car = lot().get(carId)!;
  walkTo(c, car);
  c.send({ type: 'enterCar', carId });
  expect(c.session.carId).toBe(carId);
  Object.assign(car, to);
  c.send({ type: 'exitCar' });
}

/** A free bay (nothing parked in or near it). */
const freeBay = () =>
  VALET_BAYS.find((b) => guestCars().every((car) => Math.hypot(car.x - b.x, car.z - b.z) > 2.5))!;

/** A space in the valet pick-up nothing's waiting in. */
const pickupSpot = () =>
  [VALET_PICKUP.maxX - 2.6, VALET_PICKUP.minX + 2.6]
    .map((x) => ({ x, z: ROAD.maxZ - 1.6, rotY: Math.PI / 2 }))
    .find((p) => guestCars().every((car) => Math.hypot(car.x - p.x, car.z - p.z) > 4));

/** Take the next arrival's keys and park it. */
function parkNext(c: FakeClient): string {
  const task = nextTask(c, 'park');
  takeKeys(c, task);
  deliver(c, task.carId, freeBay());
  return task.carId;
}

describe('the valet job', () => {
  it('is picked at the job board, not from anywhere', () => {
    const c = joined('Val');
    Object.assign(c.session, { x: board.x + 20, z: board.z, level: 0 });
    c.send({ type: 'startJob', job: 'valet' });
    expect(c.last('error')).toMatchObject({ code: 'too_far' });
    expect(job(c)).toBeNull();
  });

  it('puts a valet in uniform for everyone to see, and back in their own clothes after', () => {
    const friend = joined('Pal');
    const val = onShift('Val');
    expect(val.session.job).toBe('valet');
    expect(friend.last('onShift')).toEqual({
      type: 'onShift',
      playerId: val.session.id,
      job: 'valet',
    });
    // Whoever turns up later sees the uniform too.
    const late = joined('Late');
    const seen = late.last('lobbyJoined')!.players.find((p) => p.id === val.session.id);
    expect(seen?.job).toBe('valet');
    // Their saved look is untouched: the uniform is only worn.
    expect(val.session.avatar?.top).not.toBe('vest');

    val.send({ type: 'quitJob' });
    expect(friend.last('onShift')).toMatchObject({ playerId: val.session.id, job: null });
    expect(val.session.job).toBeNull();

    // Leaving mid-shift takes the uniform off too.
    Object.assign(val.session, { x: board.x, z: board.z, level: 0 });
    val.send({ type: 'startJob', job: 'valet' });
    val.send({ type: 'leaveLobby' });
    expect(friend.last('onShift')).toMatchObject({ playerId: val.session.id, job: null });
  });

  it('a guest drives in round the drive to the doors, and hands their keys to a valet', () => {
    const c = onShift();
    run(3000);
    expect(guestCars()).toHaveLength(0); // not the very second you clock on
    run(1500);
    // On its way in: the guest at the wheel, heading west in the casino-side lane (the
    // right-hand side, toward the valet lot).
    const coming = guestCars()[0]!;
    expect(coming.guest).toMatchObject({ where: 'driving' });
    expect(coming.x).toBeGreaterThan(VALET_CURBS[0]!.x);
    expect(Math.sin(coming.rotY)).toBeCloseTo(-1, 1);
    const task = nextTask(c, 'park');
    const car = lot().get(task.carId)!;
    // Stopped at the far spot along the doors, the guest beside it, keys in hand.
    expect(car).toMatchObject({ x: VALET_CURBS[1]!.x, z: VALET_CURBS[1]!.z });
    expect(car.guest).toMatchObject({ where: 'car' });
    expect(c.last('carUpdate')?.car.guest?.where).toBe('car');

    // Nobody can drive off in it, a valet included, until a valet takes the keys.
    const other = joined('Sneaky');
    walkTo(other, car);
    other.send({ type: 'takeKeys', carId: task.carId });
    expect(other.last('error')?.message).toMatch(/valet/);
    other.send({ type: 'enterCar', carId: task.carId });
    other.send({ type: 'stealCar', carId: task.carId });
    expect(other.session.carId).toBeNull();
    walkTo(c, car);
    c.send({ type: 'enterCar', carId: task.carId });
    expect(c.last('error')?.message).toMatch(/keys/);
    expect(c.session.carId).toBeNull();

    takeKeys(c, task);
    expect(car.guest).toBeNull();
    expect(desk(c)[0]).toMatchObject({
      carId: task.carId,
      valetId: c.session.id,
      valetName: 'Val',
    });
    c.send({ type: 'enterCar', carId: task.carId });
    expect(c.session.carId).toBe(task.carId);
  });

  it('pays the fee and the full tip for a quick, clean park in a bay', () => {
    const c = onShift();
    const cash = c.session.account.cash;
    const carId = parkNext(c);
    const fee = VALET_FEE.park;
    expect(c.last('jobPaid')).toEqual({ type: 'jobPaid', fee, tip: VALET_MAX_TIP });
    expect(c.session.account.cash).toBe(cash + fee + VALET_MAX_TIP);
    expect(job(c)).toMatchObject({ done: 1, earned: fee + VALET_MAX_TIP });
    // The car stays parked in the lot, off the desk.
    expect(bayAt(lot().get(carId)!)).toBeDefined();
    expect(desk(c).find((t) => t.carId === carId)).toBeUndefined();
  });

  it('doesn’t pay for a car left out on the street, and tips less for slow or dented work', () => {
    const c = onShift();
    const task = nextTask(c, 'park');
    takeKeys(c, task);
    const cash = c.session.account.cash;
    deliver(c, task.carId, { x: -30, z: 25, rotY: Math.PI / 2 });
    expect(c.last('error')?.message).toMatch(/bay/);
    expect(c.session.account.cash).toBe(cash);

    // Back in, a bump on the way, and 10 s past par.
    const car = lot().get(task.carId)!;
    walkTo(c, car);
    c.send({ type: 'enterCar', carId: task.carId });
    c.send({ type: 'carCrash' });
    expect(desk(c).find((t) => t.carId === task.carId)!.dents).toBe(1);
    time += VALET_PAR_MS.park + 10_000;
    Object.assign(car, VALET_BAYS[0]!);
    c.send({ type: 'exitCar' });
    // 10 s late (and the guest waited a moment before the keys were taken), one dent.
    const paid = c.last('jobPaid')!;
    expect(paid.fee).toBe(VALET_FEE.park);
    expect(paid.tip).toBeLessThanOrEqual(VALET_MAX_TIP - 10 - 8);
    expect(paid.tip).toBeGreaterThanOrEqual(VALET_MAX_TIP - 11 - 8);
  });

  it('a guest comes out for their car: any valet fetches it to the doors, and they drive off', () => {
    const c = onShift();
    const d = onShift('Dee');
    const carId = parkNext(c);
    const task = nextTask(d, 'fetch');
    expect(task).toMatchObject({ carId, bay: bayAt(lot().get(carId)!)!.number });
    expect(lot().get(carId)!.guest).toMatchObject({ where: 'stand' });
    // Dee gets in first: it's her job now, and nobody else's.
    walkTo(d, lot().get(carId)!);
    d.send({ type: 'enterCar', carId });
    expect(desk(c).find((t) => t.carId === carId)).toMatchObject({ valetName: 'Dee' });
    d.send({ type: 'exitCar' });
    walkTo(c, lot().get(carId)!);
    c.send({ type: 'enterCar', carId });
    expect(c.last('error')?.message).toMatch(/Another valet/);

    deliver(d, carId, pickupSpot()!);
    expect(d.last('jobPaid')).toMatchObject({ fee: VALET_FEE.fetch });
    // The guest's in, at the wheel, and away down Main Street.
    expect(lot().get(carId)!.guest).toMatchObject({ where: 'driving' });
    run(20_000);
    expect(lot().has(carId)).toBe(false);
    expect(c.received('carGone').some((m) => m.carId === carId)).toBe(true);
  });

  it('takes a fetched car in the valet pick-up only, not at the doors', () => {
    const c = onShift();
    const carId = parkNext(c);
    nextTask(c, 'fetch');
    walkTo(c, lot().get(carId)!);
    // At the doors, where guests pull in: not here.
    deliver(c, carId, { x: -6, z: 21, rotY: -Math.PI / 2 });
    expect(c.last('error')?.message).toMatch(/valet pick-up/);
    expect(c.received('jobPaid').some((m) => m.fee === VALET_FEE.fetch)).toBe(false);
    // In the pick-up: paid, and the guest drives off east, with the traffic.
    const spot = pickupSpot()!;
    deliver(c, carId, spot);
    expect(c.last('jobPaid')).toMatchObject({ fee: VALET_FEE.fetch });
    expect(lot().get(carId)!.guest).toMatchObject({ where: 'driving' });
    run(1000);
    expect(lot().get(carId)!.x).toBeGreaterThan(spot.x);
  });

  it('hands a half-done car back to the desk when its valet quits, for another to finish', () => {
    const c = onShift();
    const d = onShift('Dee');
    const task = nextTask(c, 'park');
    takeKeys(c, task);
    walkTo(c, lot().get(task.carId)!);
    c.send({ type: 'enterCar', carId: task.carId });
    c.send({ type: 'quitJob' });
    // Out of the car, off shift; the car waits (keys in it) for someone else.
    expect(c.session.carId).toBeNull();
    expect(job(c)).toBeNull();
    expect(desk(d).find((t) => t.carId === task.carId)).toMatchObject({ valetId: null });
    deliver(d, task.carId, freeBay());
    expect(d.last('jobPaid')).toMatchObject({ fee: VALET_FEE.park });
  });

  it('when every valet’s gone a while, the guests take their cars home', () => {
    joined('Stays'); // someone else keeps the lobby open
    const c = onShift();
    parkNext(c);
    nextTask(c, 'park');
    expect(guestCars().length).toBeGreaterThanOrEqual(2);
    c.send({ type: 'leaveLobby' });
    run(30_000);
    expect(guestCars().length).toBeGreaterThan(0);
    run(40_000);
    expect(guestCars()).toHaveLength(0);
  });

  it('guests come at their own pace, not one the moment the last is done', () => {
    const c = onShift();
    const arrivals: number[] = [];
    for (let i = 0; i < 4; i++) {
      parkNext(c);
      arrivals.push(time);
    }
    const gaps = arrivals.slice(1).map((t, i) => t - arrivals[i]!);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(5_000);
    expect(new Set(gaps).size).toBeGreaterThan(1);
  });

  it('ends a valet’s shift after so many cars, with a break before the next', () => {
    const c = onShift();
    for (let n = 0; n < SHIFT_WORK.valet; n++) {
      expect(c.received('shiftEnded')).toHaveLength(0);
      parkNext(c);
    }
    expect(c.last('shiftEnded')).toMatchObject({ job: 'valet', done: SHIFT_WORK.valet });
    expect(c.session.job).toBeNull();
    expect(c.session.carId).toBeNull();
    Object.assign(c.session, { x: board.x, z: board.z, level: 0 });
    c.send({ type: 'startJob', job: 'valet' });
    expect(c.last('error')?.message).toMatch(/just finished a shift/);
    time += SHIFT_REST_MS;
    c.send({ type: 'startJob', job: 'valet' });
    expect(c.session.job).toBe('valet');
  });

  it('keeps four valets busy at once: nobody shares a car or a bay, and everyone gets paid', () => {
    const valets = ['Ann', 'Bo', 'Cy', 'Di'].map((n) => onShift(n));
    for (let round = 0; round < 400; round++) {
      // No two cars parked in one bay, and no car on two valets' hands.
      const parked = guestCars()
        .map((car) => bayAt(car)?.number)
        .filter((b) => b !== undefined);
      expect(new Set(parked).size).toBe(parked.length);
      const claimed = desk(valets[0]!)
        .filter((t) => t.valetId)
        .map((t) => t.carId);
      expect(new Set(claimed).size).toBe(claimed.length);

      const c = valets[round % valets.length]!;
      // Done a whole shift: clocked off, so no more cars for them.
      if (!c.session.job) {
        run(1000);
        continue;
      }
      const free = desk(c).find((t) => t.valetId === null);
      if (free?.kind === 'park' && lot().get(free.carId)?.guest) {
        takeKeys(c, free);
        deliver(c, free.carId, freeBay());
      } else if (free?.kind === 'fetch') {
        const spot = pickupSpot();
        if (spot) deliver(c, free.carId, spot);
      }
      run(1000);
    }
    // Everyone worked: cars parked and fetched, paid for every one, and no more than a shift.
    for (const c of valets) {
      const paid = c.received('jobPaid').length;
      expect(paid).toBeGreaterThanOrEqual(3);
      expect(paid).toBeLessThanOrEqual(SHIFT_WORK.valet);
      expect(job(c)?.done ?? c.last('shiftEnded')!.done).toBe(paid);
    }
    expect(valets.some((c) => c.received('jobPaid').some((m) => m.fee === VALET_FEE.fetch))).toBe(
      true,
    );
  });
});

describe('the mail carrier job', () => {
  const postBoard = CASINO_FLOOR.stations.find((s) => s.id === 'post-board')!;
  function carrier(name = 'Pat'): FakeClient {
    const c = joined(name);
    Object.assign(c.session, { x: postBoard.x, z: postBoard.z, level: 0 });
    c.send({ type: 'startJob', job: 'mail' });
    return c;
  }
  const myJob = (c: FakeClient): JobView => c.received('job').at(-1)!.job!;
  const post = (c: FakeClient, houseId: string) => {
    const box = mailboxFor(houseId)!;
    Object.assign(c.session, { x: box.x + 1.5, z: box.z, level: 0 });
    c.send({ type: 'deliverMail', houseId });
  };

  it('hands a carrier in uniform a round of letters for houses round town', () => {
    const c = carrier();
    expect(c.session.job).toBe('mail');
    const round = myJob(c).mail!;
    expect(round.left).toHaveLength(MAIL_ROUND);
    expect(round.total).toBe(MAIL_ROUND);
    expect(round.parMs).toBeGreaterThan(15_000);
    for (const id of round.left) expect(mailboxFor(id)).toBeDefined();
  });

  it('posts a letter only at its own mailbox, and only on your round', () => {
    const c = carrier();
    const [first] = myJob(c).mail!.left;
    const cash = c.session.account.cash;
    // From the job board: too far.
    c.send({ type: 'deliverMail', houseId: first! });
    expect(c.last('error')?.code).toBe('too_far');
    // A house that isn't on the round.
    const other = ['house-1', 'house-2', 'house-3', 'house-4', 'house-5'].find(
      (id) => !myJob(c).mail!.left.includes(id),
    )!;
    post(c, other);
    expect(c.last('error')?.message).toMatch(/no letter/);
    expect(c.session.account.cash).toBe(cash);
    // Someone not on the job can't post anything.
    const v = onShift('Val');
    post(v, first!);
    expect(v.last('error')?.message).toMatch(/mail carrier/);
    // At the right box: paid, and it's off the list.
    post(c, first!);
    expect(c.session.account.cash).toBe(cash + MAIL_FEE);
    expect(myJob(c).mail!.left).not.toContain(first);
    expect(myJob(c)).toMatchObject({ done: 1, earned: MAIL_FEE });
    // Not twice.
    post(c, first!);
    expect(c.session.account.cash).toBe(cash + MAIL_FEE);
  });

  it('pays the round bonus for a quick round, then starts the next one from there', () => {
    const c = carrier();
    const cash = c.session.account.cash;
    const round = [...myJob(c).mail!.left];
    for (const id of round) post(c, id);
    expect(c.session.account.cash).toBe(cash + MAIL_FEE * MAIL_ROUND + MAIL_MAX_BONUS);
    expect(c.received('jobPaid').at(-1)).toMatchObject({ tip: MAIL_MAX_BONUS, roundDone: true });
    const next = myJob(c).mail!;
    expect(next.left).toHaveLength(MAIL_ROUND);
    expect(next.left).not.toContain(round.at(-1));
  });

  it('pays less bonus for a slow round, and none at all for a very slow one', () => {
    const c = carrier();
    const { left, parMs } = myJob(c).mail!;
    const cash = c.session.account.cash;
    for (const id of left.slice(0, -1)) post(c, id);
    time += parMs + 10_000;
    post(c, left.at(-1)!);
    expect(c.session.account.cash).toBe(cash + MAIL_FEE * MAIL_ROUND + MAIL_MAX_BONUS - 5);
    const slow = myJob(c).mail!;
    for (const id of slow.left.slice(0, -1)) post(c, id);
    time += slow.parMs + 600_000;
    const before = c.session.account.cash;
    post(c, slow.left.at(-1)!);
    expect(c.session.account.cash).toBe(before + MAIL_FEE);
  });

  it('brings a mail truck to the post office that only the carrier can drive, and posts from its window', () => {
    // Not at the casino's board (that's for valets): at the post office's.
    const c = joined('Pat');
    Object.assign(c.session, { x: board.x, z: board.z, level: 0 });
    c.send({ type: 'startJob', job: 'mail' });
    expect(c.last('error')?.message).toMatch(/post office/);
    expect(c.session.job).toBeNull();
    Object.assign(c.session, { x: postBoard.x, z: postBoard.z, level: 0 });
    c.send({ type: 'startJob', job: 'mail' });
    expect(c.session.job).toBe('mail');
    const trucks = () => [...lot().values()].filter((car) => car.kind === 'work');
    expect(trucks()).toHaveLength(1);
    const truck = trucks()[0]!;
    expect(truck).toMatchObject({ model: 'mailtruck', ownerId: c.session.id, ...MAIL_TRUCK_SPOT });
    // Someone else can't take it (or steal it).
    const thief = joined('Tom');
    Object.assign(thief.session, { x: truck.x + 2, z: truck.z, level: 0 });
    thief.send({ type: 'enterCar', carId: truck.id });
    expect(thief.last('error')?.message).toMatch(/Pat’s truck/);
    thief.send({ type: 'stealCar', carId: truck.id });
    expect(thief.last('error')).toBeDefined();
    expect(truck.driver).toBeNull();
    // The carrier gets in and drives up beside a mailbox: posted from the window.
    Object.assign(c.session, { x: truck.x + 2, z: truck.z, level: 0 });
    c.send({ type: 'enterCar', carId: truck.id });
    expect(c.session.carId).toBe(truck.id);
    const [first, second] = myJob(c).mail!.left;
    const cash = c.session.account.cash;
    const box = mailboxFor(first!)!;
    void box;
    // From the middle of the street, or the far lane: no.
    for (const fromCurb of [LANE_ROAD / 2, LANE_ROAD - 1.5]) {
      Object.assign(truck, inLane(first!, fromCurb));
      c.send({ type: 'deliverMail', houseId: first! });
      expect(c.last('error')?.message).toMatch(/Pull up to the curb/);
    }
    // Pulled up to the curb beside it: tossed from the window.
    Object.assign(truck, inLane(first!, 1.6));
    c.send({ type: 'deliverMail', houseId: first! });
    expect(c.session.account.cash).toBe(cash + MAIL_FEE);
    // In any other car, you have to get out.
    c.session.carId = 'street-1';
    c.send({ type: 'deliverMail', houseId: second! });
    expect(c.last('error')?.message).toMatch(/Get out/);
    c.session.carId = truck.id;
    // Off shift: the truck goes back (with you out of it).
    c.send({ type: 'quitJob' });
    expect(trucks()).toHaveLength(0);
    expect(c.session.carId).toBeNull();
  });

  it('ends the shift after two rounds, once the truck’s back at the post office; then a break', () => {
    const c = carrier();
    for (let n = 0; n < SHIFT_WORK.mail; n++) post(c, myJob(c).mail!.left[0]!);
    expect(c.received('jobPaid').at(-1)).toMatchObject({ shiftDone: true });
    // Bag empty: still on shift, heading back.
    expect(myJob(c)).toMatchObject({
      returning: true,
      done: SHIFT_WORK.mail,
      goal: SHIFT_WORK.mail,
    });
    expect(myJob(c).mail!.left).toEqual([]);
    const truck = [...lot().values()].find((car) => car.model === 'mailtruck')!;
    Object.assign(truck, { x: 60, z: 110 });
    run(500);
    expect(c.received('shiftEnded')).toHaveLength(0);
    // The truck back by the post office: shift over.
    Object.assign(truck, { x: MAIL_TRUCK_SPOT.x, z: MAIL_TRUCK_SPOT.z + 3 });
    run(200);
    expect(c.last('shiftEnded')).toMatchObject({ job: 'mail', done: SHIFT_WORK.mail });
    expect(c.received('job').at(-1)!.job).toBeNull();
    expect(c.session.job).toBeNull();
    expect([...lot().values()].some((car) => car.model === 'mailtruck')).toBe(false);
    // A break before the next one.
    Object.assign(c.session, { x: postBoard.x, z: postBoard.z, level: 0 });
    c.send({ type: 'startJob', job: 'mail' });
    expect(c.last('error')?.message).toMatch(/Come back in 5 minutes/);
    time += SHIFT_REST_MS;
    c.send({ type: 'startJob', job: 'mail' });
    expect(c.session.job).toBe('mail');
  });

  it('ends the round when you quit or switch jobs', () => {
    const c = carrier();
    c.send({ type: 'quitJob' });
    expect(c.received('job').at(-1)!.job).toBeNull();
    expect(c.session.job).toBeNull();
    Object.assign(c.session, { x: board.x, z: board.z, level: 0 });
    c.send({ type: 'startJob', job: 'valet' });
    expect(myJob(c).mail).toBeUndefined();
  });
});

describe('the moving job', () => {
  const postBoard = CASINO_FLOOR.stations.find((s) => s.id === 'post-board')!;
  function mover(name = 'Mo'): FakeClient {
    const c = joined(name);
    Object.assign(c.session, { x: postBoard.x, z: postBoard.z, level: 0 });
    c.send({ type: 'startJob', job: 'moving' });
    return c;
  }
  const move = (c: FakeClient): MoveView => job(c)!.moving!;
  const truck = (c: FakeClient) => lot().get(job(c)!.truckId!)!;
  const house = (id: string) => HOUSES.find((h) => h.id === id)!;
  /** Park the truck at the curb by a house. */
  const park = (c: FakeClient, houseId: string) => Object.assign(truck(c), inLane(houseId, 1.5));
  /** Walk somewhere (it takes a moment: the server limits how fast messages come). */
  const stand = (c: FakeClient, p: { x: number; z: number }) => {
    time += 400;
    Object.assign(c.session, { x: p.x, z: p.z, level: 0 });
  };
  /** Carry everything from the pile into the truck. */
  function load(c: FakeClient): void {
    park(c, move(c).from);
    for (let guard = 0; move(c).pile.length; guard++) {
      if (guard > 10) throw new Error(`stuck loading: ${c.last('error')?.message}`);
      stand(c, moveSpot(house(move(c).from)));
      c.send({ type: 'moveTake' });
      stand(c, truckDoors(truck(c)));
      c.send({ type: 'movePut' });
    }
  }
  /** Drive over and carry it all in. */
  function unload(c: FakeClient): void {
    const to = move(c).to;
    park(c, to);
    for (let guard = 0; job(c)?.moving?.to === to && move(c).truck.length; guard++) {
      if (guard > 10) throw new Error(`stuck unloading: ${c.last('error')?.message}`);
      stand(c, truckDoors(truck(c)));
      c.send({ type: 'moveTake' });
      stand(c, moveSpot(house(to)));
      c.send({ type: 'movePut' });
    }
  }

  it('gives you the box truck out front and a family to move', () => {
    const c = mover();
    const j = job(c)!;
    expect(j.job).toBe('moving');
    expect(truck(c)).toMatchObject({ model: 'movingtruck', ownerId: c.session.id });
    expect(Math.hypot(truck(c).x - MOVING_TRUCK_SPOT.x, truck(c).z - MOVING_TRUCK_SPOT.z)).toBe(0);
    expect(move(c).pile.length).toBeGreaterThanOrEqual(MOVE_MIN_ITEMS);
    expect(move(c).pile.length).toBeLessThanOrEqual(MOVE_MAX_ITEMS);
    expect(move(c).from).not.toBe(move(c).to);
  });

  it('moves a family: loaded at the old house, carried into the new one, then paid', () => {
    const c = mover();
    const items = move(c).pile.length;
    // The truck's nowhere near (some houses are close to the post office): nothing to load into.
    Object.assign(truck(c), { x: truck(c).x + 500 });
    stand(c, moveSpot(house(move(c).from)));
    c.send({ type: 'moveTake' });
    expect(c.last('error')?.message).toMatch(/Park the truck/);
    expect(move(c).carrying).toBeNull();
    load(c);
    expect(move(c).truck).toHaveLength(items);
    const first = move(c);
    // Unloading anywhere but the new house doesn't work (unless it's next door).
    const a = house(first.from).door;
    const b = house(first.to).door;
    if (Math.hypot(a.x - b.x, a.z - b.z) > 2 * MOVE_TRUCK_NEAR) {
      stand(c, truckDoors(truck(c)));
      c.send({ type: 'moveTake' });
      expect(c.last('error')?.message).toMatch(/new house/);
      expect(move(c).carrying).toBeNull();
    }
    unload(c);
    expect(c.last('jobPaid')).toMatchObject({ fee: MOVE_ITEM_FEE * items, tip: MOVE_MAX_BONUS });
    expect(job(c)!.done).toBe(1);
    // And the next family.
    expect(move(c).from).not.toBe(first.to);
    expect(move(c).delivered).toHaveLength(0);
  });

  it('keeps you out of the truck with your arms full, and breaks things when you crash', () => {
    const c = mover();
    park(c, move(c).from);
    stand(c, moveSpot(house(move(c).from)));
    c.send({ type: 'moveTake' });
    expect(move(c).carrying).not.toBeNull();
    expect(c.last('carrying')).toMatchObject({ playerId: c.session.id });
    stand(c, truckDoors(truck(c)));
    c.send({ type: 'enterCar', carId: truck(c).id });
    expect(c.last('error')?.message).toMatch(/arms are full/);
    c.send({ type: 'movePut' });
    expect(move(c).truck).toHaveLength(1);
    // With something in the back, a crash breaks it.
    c.send({ type: 'enterCar', carId: truck(c).id });
    expect(c.session.carId).toBe(truck(c).id);
    c.send({ type: 'carCrash' });
    expect(move(c).breaks).toBe(1);
  });

  it('ends the shift after three moves, once the truck is back at the post office', () => {
    const c = mover();
    for (let i = 0; i < SHIFT_WORK.moving; i++) {
      load(c);
      unload(c);
    }
    expect(job(c)!.returning).toBe(true);
    expect(job(c)!.moving).toBeUndefined();
    Object.assign(truck(c), { x: MOVING_TRUCK_SPOT.x, z: MOVING_TRUCK_SPOT.z });
    run(200);
    expect(job(c)).toBeNull();
    expect(c.last('shiftEnded')).toMatchObject({ job: 'moving', done: SHIFT_WORK.moving });
  });
});
