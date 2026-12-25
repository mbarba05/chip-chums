import {
  RACE_COUNTDOWN_MS,
  RACE_GATHER_MS,
  MAX_RACERS,
  CUP_BREAK_MS,
  CUP_ENTRY,
  CUP_GRID_MS,
  CUP_PRIZES,
  CUP_RIVALS,
  CUP_ROUNDS,
  cupPoints,
  STREET_CARS,
  THEFT_MIN_MS,
  TRACKS,
  racePrize,
  trackPoint,
  type RaceView,
  type TrackId,
} from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryAccountStore } from './accounts/memoryStore';
import type { CarLot } from './cars/carLot';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

let time: number;
let server: GameServer;
beforeEach(() => {
  time = 1_000_000;
  server = new GameServer({ now: () => time, store: new MemoryAccountStore(), npcs: false });
});

function joined(name: string): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  return c;
}

interface ServerCar {
  x: number;
  z: number;
  rotY: number;
}
/** The server's own record of a car (to put it somewhere without driving it all the way). */
function serverCar(id: string): ServerCar {
  const lots = (server as unknown as { carLots: Map<string, { cars: Map<string, ServerCar> }> })
    .carLots;
  return [...lots.values()][0]!.cars.get(id)!;
}

/** Steal street car `i` and drive it (by magic) to a track's start line (the oval's, unless told). */
function atTheTrack(c: FakeClient, i: number, track: TrackId = 'oval'): string {
  const car = STREET_CARS[i]!;
  Object.assign(c.session, { x: car.x, z: car.z - 2.4, level: 0 });
  c.send({ type: 'stealCar', carId: car.id });
  time += THEFT_MIN_MS.pick + 500;
  c.send({ type: 'theftResult', carId: car.id, ok: true });
  time += THEFT_MIN_MS.wire + 500;
  c.send({ type: 'theftResult', carId: car.id, ok: true });
  // (And lose the police: nobody races with them behind.)
  const lots = (server as unknown as { carLots: Map<string, CarLot> }).carLots;
  for (const lot of lots.values()) lot.police.clear(c.session.id);
  const start = trackPoint(TRACKS[track], -12, 4);
  Object.assign(serverCar(car.id), start);
  Object.assign(c.session, { x: start.x, z: start.z });
  return car.id;
}

const race = (c: FakeClient, track: TrackId = 'oval'): RaceView | null =>
  c
    .received('race')
    .filter((m) => m.track === track)
    .at(-1)?.race ?? null;

function advance(ms: number): void {
  time += ms;
  server.tick();
}

let seq = 0;
/** Drive along a track from `from` to `to` meters round, in short legal hops. */
function drive(
  c: FakeClient,
  from: number,
  to: number,
  lane = 0,
  track: TrackId = 'oval',
  hop = 250,
): void {
  for (let s = from; s <= to; s += 4) {
    time += hop;
    const p = trackPoint(TRACKS[track], s, lane);
    c.send({ type: 'drive', seq: ++seq, x: p.x, z: p.z, rotY: p.rotY, speed: 16 });
  }
  server.tick();
}

describe('the speedway', () => {
  it('races six players at once on Ridge Run, with rivals in the slots behind them', () => {
    const racers = Array.from({ length: MAX_RACERS }, (_, i) => joined(`Racer ${i}`));
    expect(racers).toHaveLength(6);
    racers.forEach((c, i) => {
      atTheTrack(c, i, 'ridge');
      c.send({ type: 'joinRace', track: 'ridge' });
    });
    const view = racers[0]!
      .received('race')
      .filter((m) => m.track === 'ridge')
      .at(-1)!.race!;
    // A full grid of players doesn't wait: straight to the countdown.
    expect(view.phase).toBe('countdown');
    expect(view.racers.map((r) => r.slot)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(view.rivals.map((r) => r.slot)).toEqual([6, 7]);
    // A seventh player waits for the next one.
    const late = joined('Late');
    atTheTrack(late, 6, 'ridge');
    late.send({ type: 'joinRace', track: 'ridge' });
    expect(late.last('error')?.message).toMatch(/race is on/);
  });

  it('lines racers up on the grid, holds them there through the countdown, then lets them go', () => {
    const a = joined('Ann');
    const b = joined('Bo');
    const carA = atTheTrack(a, 0);
    a.send({ type: 'joinRace', track: 'oval' });
    expect(race(b)).toMatchObject({ phase: 'gathering', racers: [{ name: 'Ann', slot: 0 }] });
    // Put on the front of the grid.
    expect(a.last('carCorrection')).toMatchObject({ carId: carA, ...TRACKS.oval.grid[0] });
    const carB = atTheTrack(b, 1);
    b.send({ type: 'joinRace', track: 'oval' });
    expect(b.last('carCorrection')).toMatchObject({ carId: carB, x: TRACKS.oval.grid[1]!.x });

    // No creeping forward before the green light.
    time += 250;
    const ahead = trackPoint(TRACKS.oval, -1, -2);
    a.send({ type: 'drive', seq: ++seq, ...ahead, speed: 5 });
    expect(a.last('carCorrection')).toMatchObject({ x: TRACKS.oval.grid[0]!.x });

    advance(RACE_GATHER_MS);
    const counting = race(a)!;
    expect(counting.phase).toBe('countdown');
    // Rivals fill the slots behind the two players.
    expect(counting.rivals.map((r) => r.slot)).toEqual([2, 3, 4, 5, 6]);
    expect(counting.clockMs).toBe(-RACE_COUNTDOWN_MS);
    advance(RACE_COUNTDOWN_MS);
    expect(race(a)!.phase).toBe('racing');
  });

  it('counts laps only when every checkpoint is passed, and times the finish', () => {
    const a = joined('Ann');
    atTheTrack(a, 0);
    const before = a.session.account.cash;
    a.send({ type: 'joinRace', track: 'oval' });
    expect(a.session.account.cash).toBe(before - TRACKS.oval.entry);
    advance(RACE_GATHER_MS);
    advance(RACE_COUNTDOWN_MS);
    const { length, laps } = TRACKS.oval;
    // A shortcut: jump straight to the finish line without going round. No lap.
    drive(a, -5, 3);
    expect(race(a)!.racers[0]).toMatchObject({ lap: 0, checkpoint: 0 });
    // Properly round, lap after lap.
    const start = time;
    for (let lap = 0; lap < laps; lap++) drive(a, lap * length + 4, (lap + 1) * length + 3);
    const me = race(a)!.racers[0]!;
    expect(me.lap).toBe(laps);
    expect(me.finishMs).toBeGreaterThan(0);
    expect(me.finishMs).toBeLessThanOrEqual(time - start + RACE_COUNTDOWN_MS + 10_000);
    // Placed among the rivals already home, and paid for it on the spot.
    const t = TRACKS.oval;
    const rivalsAhead = race(a)!.rivals.filter(
      (r) => r.finishMs !== null && r.finishMs < me.finishMs!,
    ).length;
    expect(me.place).toBe(rivalsAhead + 1);
    expect(me.prize).toBe(racePrize(t, me.place!));
    expect(a.session.account.cash).toBe(before - t.entry + me.prize!);
    // Everyone's home: the race is over, with Ann on the board.
    advance(100);
    expect(race(a)).toMatchObject({ phase: 'done' });
    expect(race(a)!.records[0]).toMatchObject({ name: 'Ann', ms: me.finishMs });
    advance(20_000);
    expect(race(a)).toBeNull();
  });

  it('drives the rivals itself, tells everyone where they are, and times them home', () => {
    const a = joined('Ann');
    atTheTrack(a, 0);
    a.send({ type: 'joinRace', track: 'oval' });
    advance(RACE_GATHER_MS);
    expect(a.received('racerMoves')).toHaveLength(0); // waiting for the green light
    advance(RACE_COUNTDOWN_MS);
    advance(3000);
    const early = a.last('racerMoves')!;
    expect(early.track).toBe('oval');
    expect(early.racers).toHaveLength(race(a)!.rivals.length);
    for (const r of early.racers) expect(r.speed).toBeGreaterThan(3);
    advance(2000);
    const later = a.last('racerMoves')!;
    later.racers.forEach((r, i) => expect(r.dist).toBeGreaterThan(early.racers[i]!.dist));
    // Ann never moves; they get home, one by one, with a time each.
    expect(race(a)!.rivals.every((r) => r.finishMs === null)).toBe(true);
    for (let i = 0; i < 1200; i++) advance(100);
    const times = a
      .received('race')
      .flatMap((m) => m.race?.rivals.map((r) => r.finishMs) ?? [])
      .filter((ms) => ms !== null);
    expect(new Set(times).size).toBe(early.racers.length);
    expect(Math.min(...times)).toBeGreaterThan(10_000);
  });

  it('spins out a rival you catch by the corner, if you’re really there', () => {
    const a = joined('Ann');
    const carId = atTheTrack(a, 0);
    a.send({ type: 'joinRace', track: 'oval' });
    advance(RACE_GATHER_MS);
    const bump = () => a.send({ type: 'carBump', target: { track: 'oval', index: 0 }, turn: -1 });
    bump(); // on the grid: no
    advance(RACE_COUNTDOWN_MS);
    advance(5000);
    bump(); // still on the grid, and they're long gone
    advance(100);
    expect(a.last('racerMoves')!.racers.find((r) => r.index === 0)?.slip).not.toBe('spin');
    advance(600);
    const them = a.last('racerMoves')!.racers.find((r) => r.index === 0)!;
    Object.assign(serverCar(carId), trackPoint(TRACKS.oval, them.dist - 3, them.off));
    bump();
    advance(100);
    expect(a.last('racerMoves')!.racers.find((r) => r.index === 0)).toMatchObject({
      slip: 'spin',
      turn: -1,
    });
  });

  it('spins out another player’s car anywhere in town, but not over and over', () => {
    const a = joined('Ann');
    const b = joined('Bo');
    atTheTrack(a, 0);
    const carB = atTheTrack(b, 1);
    const [near, far] = [
      { x: 0, z: 29, rotY: 0 },
      { x: 60, z: 29, rotY: 0 },
    ];
    Object.assign(serverCar(STREET_CARS[0]!.id), near);
    const bump = () => a.send({ type: 'carBump', target: { carId: carB }, turn: 1 });
    Object.assign(serverCar(carB), far);
    time += 1000;
    bump(); // nowhere near
    expect(b.received('spunOut')).toHaveLength(0);
    Object.assign(serverCar(carB), { ...near, x: 3 });
    time += 1000;
    bump();
    expect(b.last('spunOut')).toMatchObject({ carId: carB, turn: 1 });
    time += 1000;
    bump(); // still spinning
    expect(b.received('spunOut')).toHaveLength(1);
    time += 4000;
    bump();
    expect(b.received('spunOut')).toHaveLength(2);
    // Nobody in it: a parked car just sits there.
    b.send({ type: 'exitCar' });
    time += 5000;
    bump();
    expect(b.received('spunOut')).toHaveLength(2);
  });

  it('keeps each racer’s best time on the board: faster replaces it, slower doesn’t', () => {
    const a = joined('Ann');
    const carId = atTheTrack(a, 0);
    /** One race round the oval, after dawdling at the line for `wait` ms. */
    const once = (wait: number): number => {
      const start = trackPoint(TRACKS.oval, -12, 4);
      Object.assign(serverCar(carId), start);
      Object.assign(a.session, { x: start.x, z: start.z });
      a.send({ type: 'joinRace', track: 'oval' });
      advance(RACE_GATHER_MS);
      advance(RACE_COUNTDOWN_MS);
      time += wait;
      const { length, laps } = TRACKS.oval;
      for (let lap = 0; lap < laps; lap++) drive(a, lap * length + 4, (lap + 1) * length + 3);
      const ms = race(a)!.racers[0]!.finishMs!;
      advance(20_000); // results down, the track's free again
      return ms;
    };
    const board = () =>
      a
        .received('raceRecords')
        .filter((m) => m.track === 'oval')
        .at(-1)!.records;
    const slow = once(8000);
    expect(board()).toEqual([{ name: 'Ann', ms: slow }]);
    const fast = once(0);
    expect(fast).toBeLessThan(slow);
    expect(board()).toEqual([{ name: 'Ann', ms: fast }]);
    once(12_000); // slower than her best: no change, and still one line for Ann
    expect(board()).toEqual([{ name: 'Ann', ms: fast }]);
    // Someone arriving later sees the board before any race is on.
    const b = joined('Bo');
    expect(b.received('raceRecords').find((m) => m.track === 'oval')!.records).toEqual([
      { name: 'Ann', ms: fast },
    ]);
  });

  it('puts you out if you get out of your car, and calls off a race nobody is left in', () => {
    const a = joined('Ann');
    const b = joined('Bo');
    atTheTrack(a, 0);
    const before = a.session.account.cash;
    a.send({ type: 'joinRace', track: 'oval' });
    expect(race(b)!.racers).toHaveLength(1);
    a.send({ type: 'exitCar' });
    expect(race(b)).toBeNull();
    // Out before the countdown: the entry fee comes back.
    expect(a.session.account.cash).toBe(before);
  });

  it('turns you away without the entry fee', () => {
    const a = joined('Ann');
    atTheTrack(a, 0);
    a.session.account.cash = TRACKS.oval.entry - 1;
    a.send({ type: 'joinRace', track: 'oval' });
    expect(a.last('error')?.message).toMatch(/costs 20 cash/);
    expect(race(a)).toBeNull();
    expect(a.session.account.cash).toBe(TRACKS.oval.entry - 1);
  });

  it('pays 1st, 2nd and 3rd: triple, double and the entry back', () => {
    for (const id of ['oval', 'dirt'] as const) {
      const t = TRACKS[id];
      expect([1, 2, 3, 4].map((p) => racePrize(t, p))).toEqual([
        t.entry * 3,
        t.entry * 2,
        t.entry,
        0,
      ]);
    }
  });

  it('only lets a car join from near the start line', () => {
    const a = joined('Ann');
    atTheTrack(a, 0);
    Object.assign(serverCar(STREET_CARS[0]!.id), { x: 0, z: 26 });
    a.send({ type: 'joinRace', track: 'oval' });
    expect(a.last('error')?.message).toMatch(/start line/);
    const walker = joined('Cy');
    walker.send({ type: 'joinRace', track: 'dirt' });
    expect(walker.last('error')?.message).toMatch(/Drive a car/);
  });
});

describe('the Chip Cup', () => {
  /** Race the cup's race on this track to the finish, at a hop every `hop` ms. */
  const finish = (c: FakeClient, track: TrackId, hop: number) => {
    const { length, laps } = TRACKS[track];
    for (let lap = 0; lap < laps; lap++)
      drive(c, lap * length + 4, (lap + 1) * length + 3, 0, track, hop);
    advance(100);
  };
  const toGreen = (gather: number) => {
    advance(gather);
    advance(RACE_COUNTDOWN_MS);
  };
  const me = (c: FakeClient, track: TrackId) =>
    race(c, track)!.cup!.table.find((e) => e.id === c.session.id)!;

  it('takes you round every track, adds up the points, and pays the winner a trophy', () => {
    const a = joined('Ann');
    atTheTrack(a, 0, 'dirt'); // from any start line
    a.session.account.cash = 1000;
    a.send({ type: 'joinCup' });
    expect(a.session.account.cash).toBe(1000 - CUP_ENTRY);
    CUP_ROUNDS.forEach((track, round) => {
      expect(a.last('carCorrection')).toMatchObject(TRACKS[track].grid[0]!);
      expect(race(a, track)).toMatchObject({ phase: 'gathering', cup: { round } });
      toGreen(round ? CUP_GRID_MS : RACE_GATHER_MS);
      // The same rivals every time.
      expect(race(a, track)!.rivals.map((r) => r.index)).toEqual(CUP_RIVALS.map((_, i) => i));
      finish(a, track, 165); // flat out
      const view = race(a, track)!;
      expect(view.phase).toBe('done');
      expect(view.racers[0]).toMatchObject({ place: 1, prize: 0 });
      expect(me(a, track).points).toBe(cupPoints(1) * (round + 1));
      const rivals = view.cup!.table.filter((e) => e.rival !== null);
      expect(rivals).toHaveLength(CUP_RIVALS.length);
      for (const r of rivals)
        expect(r.points).toBe(r.places.reduce<number>((sum, p) => sum + cupPoints(p), 0));
      const last = round === CUP_ROUNDS.length - 1;
      expect(view.cup!.over).toBe(last);
      if (!last) expect(a.session.account.stats.cupsWon).toBeUndefined();
      advance(last ? 20_000 : CUP_BREAK_MS);
      expect(race(a, track)).toBeNull();
    });
    expect(a.session.account.cash).toBe(1000 - CUP_ENTRY + CUP_PRIZES[0]!);
    expect(a.session.account.stats.cupsWon).toBe(1);
    expect(a.last('cupsWon')).toMatchObject({ won: 1 });
  });

  it('gives nothing for not finishing, but you go on to the next race', () => {
    const [a, b] = [joined('Ann'), joined('Bo')];
    for (const [i, c] of [a, b].entries()) {
      atTheTrack(c, i);
      c.send({ type: 'joinCup' });
    }
    toGreen(RACE_GATHER_MS);
    finish(a, 'oval', 165);
    for (let i = 0; i < 60 && race(a)!.phase !== 'done'; i++) advance(1000);
    expect(me(a, 'oval')).toMatchObject({ points: cupPoints(1), places: [1] });
    expect(me(a, 'oval')).toEqual(race(a)!.cup!.table[0]);
    expect(me(b, 'oval')).toMatchObject({ points: 0, places: [null] });
    advance(CUP_BREAK_MS);
    expect(race(b, CUP_ROUNDS[1])!.racers.map((r) => r.name)).toEqual(['Ann', 'Bo']);
  });

  it('drops you when you leave your car, and ends when nobody is left', () => {
    const [a, b] = [joined('Ann'), joined('Bo')];
    for (const [i, c] of [a, b].entries()) {
      atTheTrack(c, i);
      c.send({ type: 'joinCup' });
    }
    toGreen(RACE_GATHER_MS);
    finish(a, 'oval', 165);
    b.send({ type: 'leaveRace' });
    advance(100);
    expect(race(a)!.phase).toBe('done');
    expect(race(a)!.cup!.table.some((e) => e.name === 'Bo')).toBe(false);
    a.send({ type: 'exitCar' }); // between races
    expect(race(b)!.cup!.table.every((e) => e.rival !== null)).toBe(true);
    advance(CUP_BREAK_MS);
    expect(race(b)).toBeNull();
    expect(race(b, CUP_ROUNDS[1])).toBeNull();
    // And the next cup can start.
    atTheTrack(b, 2);
    b.send({ type: 'joinCup' });
    expect(race(b)).toMatchObject({ cup: { round: 0 } });
  });

  it('gives the entry back if you pull out before the start', () => {
    const a = joined('Ann');
    atTheTrack(a, 0);
    const before = a.session.account.cash;
    a.send({ type: 'joinCup' });
    a.send({ type: 'leaveRace' });
    expect(a.session.account.cash).toBe(before);
    expect(race(a)).toBeNull();
  });

  it('keeps its next tracks for itself, but lets a race already there finish', () => {
    const [a, b, c] = [joined('Ann'), joined('Bo'), joined('Cy')];
    const second = CUP_ROUNDS[1]!;
    atTheTrack(b, 1, second);
    b.send({ type: 'joinRace', track: second });
    atTheTrack(a, 0);
    a.send({ type: 'joinCup' });
    atTheTrack(c, 2, CUP_ROUNDS[2]);
    c.send({ type: 'joinRace', track: CUP_ROUNDS[2]! });
    expect(c.last('error')?.message).toMatch(/Chip Cup has this track/);
    advance(RACE_COUNTDOWN_MS);
    advance(RACE_COUNTDOWN_MS);
    finish(a, 'oval', 165);
    advance(CUP_BREAK_MS);
    // Bo's still going: the table stays up.
    expect(race(a)).toMatchObject({ phase: 'done', cup: { round: 0 } });
    expect(race(a, second)!.cup).toBeUndefined();
    b.send({ type: 'leaveRace' });
    advance(100);
    advance(20_000);
    advance(100);
    expect(race(a, second)).toMatchObject({ phase: 'gathering', cup: { round: 1 } });
  });

  it('is not for walkers, the broke, or anyone late', () => {
    const [a, b] = [joined('Ann'), joined('Bo')];
    a.send({ type: 'joinCup' });
    expect(a.last('error')?.message).toMatch(/Drive a car/);
    atTheTrack(a, 0);
    a.session.account.cash = CUP_ENTRY - 1;
    a.send({ type: 'joinCup' });
    expect(a.last('error')?.message).toMatch(/costs 100 cash/);
    expect(race(a)).toBeNull();
    a.session.account.cash = CUP_ENTRY;
    a.send({ type: 'joinCup' });
    toGreen(RACE_GATHER_MS);
    atTheTrack(b, 1);
    b.send({ type: 'joinCup' });
    expect(b.last('error')?.message).toMatch(/already under way/);
  });
});

describe('time trials', () => {
  const L = TRACKS.oval.length;
  const last = <T extends 'trial' | 'trialLap' | 'trialBests'>(c: FakeClient, type: T) =>
    c.received(type).at(-1);

  it('times your laps for free, and keeps the best with its medal', () => {
    const c = joined('Ann');
    atTheTrack(c, 0);
    const { cash } = c.session.account;
    c.send({ type: 'joinTrial', track: 'oval' });
    expect(last(c, 'trial')).toMatchObject({ track: 'oval' });
    expect(c.session.account.cash).toBe(cash);
    drive(c, L - 12, 2 * L + 4, 0, 'oval', 400);
    const slow = last(c, 'trialLap')!;
    expect(slow).toMatchObject({ track: 'oval', best: true });
    expect(slow.ms / ((L / 4) * 400)).toBeCloseTo(1, 1);
    drive(c, 8, L + 4, 0, 'oval', 250);
    const quick = last(c, 'trialLap')!;
    expect(quick.best).toBe(true);
    expect(quick.ms).toBeLessThan(slow.ms);
    drive(c, 8, L + 4, 0, 'oval', 400);
    expect(last(c, 'trialLap')!.best).toBe(false);
    expect(c.session.account.stats.trials!.oval!.ms).toBe(quick.ms);
    expect(last(c, 'trialBests')!.bests.oval!.ms).toBe(quick.ms);
    // It's no race: the board's for those.
    expect(race(c)).toBeNull();
  });

  it('doesn’t hold the track: a race starting there ends it', () => {
    const [ann, bob] = [joined('Ann'), joined('Bob')];
    atTheTrack(ann, 0);
    atTheTrack(bob, 1);
    ann.send({ type: 'joinTrial', track: 'oval' });
    bob.send({ type: 'joinRace', track: 'oval' });
    expect(race(bob)).toMatchObject({ phase: 'gathering' });
    expect(last(ann, 'trial')).toMatchObject({ track: null });
    expect(last(ann, 'trial')!.why).toMatch(/race/);
    const laps = ann.received('trialLap').length;
    drive(ann, L - 12, 2 * L + 4, 0, 'oval', 400);
    expect(ann.received('trialLap')).toHaveLength(laps);
    // And there's none to be had till it's over.
    ann.send({ type: 'joinTrial', track: 'oval' });
    expect(last(ann, 'trial')).toMatchObject({ track: null });
  });

  it('ends when you stop, get out, or line up for a race yourself', () => {
    const c = joined('Ann');
    atTheTrack(c, 0);
    for (const end of ['leaveRace', 'exitCar'] as const) {
      c.send({ type: 'joinTrial', track: 'oval' });
      expect(last(c, 'trial')).toMatchObject({ track: 'oval' });
      c.send({ type: end });
      expect(last(c, 'trial')).toMatchObject({ track: null });
    }
    // Not on foot.
    c.send({ type: 'joinTrial', track: 'oval' });
    expect(last(c, 'trial')).toMatchObject({ track: null });
  });
});
