import { describe, expect, it } from 'vitest';
import { createRng } from '../core/rng';
import { CAR_MODELS } from './cars';
import {
  bumpCars,
  dueHome,
  knockRacer,
  lineUp,
  racerPose,
  stepRacers,
  type TrackCar,
} from './racers';
import { TRACKS, TRACK_IDS, goodRace, racePace, trackPoint, type TrackId } from './speedway';

const DT = 1 / 30;
const car = CAR_MODELS.sedan;

/** Run a race with nobody but the computer's racers (and `players`, if any) in it. */
function run(id: TrackId, seed: string, players: (s: number) => TrackCar[] = () => []) {
  const track = TRACKS[id];
  const pace = racePace(track, car);
  const random = createRng(seed).next;
  const slots = track.rivals.map((_, index) => ({ index, slot: index + 1 }));
  const racers = lineUp(track, slots, random);
  const seen = { off: 0, touching: 0, steps: 0, slips: new Set<string>(), swaps: 0 };
  let order = '';
  for (let s = DT; s < 200 && racers.some((r) => r.finishMs === null); s += DT) {
    stepRacers(track, racers, players(s), pace, s, DT, random);
    for (const r of racers) {
      seen.off = Math.max(seen.off, Math.abs(r.off));
      if (r.slip) seen.slips.add(r.slip);
    }
    const now = [...racers].sort((a, b) => b.dist - a.dist).map((r) => r.index);
    if (order && now.join() !== order) seen.swaps++;
    order = now.join();
    if (s < 2) continue;
    racers.forEach((a, i) =>
      racers.slice(i + 1).forEach((b) => {
        seen.steps++;
        const [p, q] = [racerPose(track, a), racerPose(track, b)];
        if (Math.hypot(p.x - q.x, p.z - q.z) < 1.6) seen.touching++;
      }),
    );
  }
  return { track, racers, seen };
}

const SEEDS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

describe('the computer’s racers', () => {
  it('get home on every track about when a good race would, staying on the road', () => {
    for (const id of TRACK_IDS)
      for (const seed of SEEDS) {
        const { track, racers, seen } = run(id, seed);
        const first = Math.min(...racers.map((r) => r.finishMs ?? Infinity)) / 1000;
        expect(first / goodRace(track, car), `${id} ${seed}`).toBeGreaterThan(0.98);
        expect(first / goodRace(track, car), `${id} ${seed}`).toBeLessThan(1.2);
        expect(seen.off).toBeLessThanOrEqual(track.width / 2 + 0.61);
      }
  });

  it('really race: places change, mistakes happen, and different racers win', () => {
    const races = TRACK_IDS.flatMap((id) => SEEDS.map((seed) => run(id, seed)));
    expect(races.reduce((n, r) => n + r.seen.swaps, 0) / races.length).toBeGreaterThan(3);
    const slips = new Set(races.flatMap((r) => [...r.seen.slips]));
    expect(slips).toEqual(new Set(['wide', 'wobble', 'spin']));
    const winners = new Set(
      races.map(({ track, racers }) => {
        const [first] = [...racers].sort((a, b) => a.finishMs! - b.finishMs!);
        return track.rivals[first!.index]!.name;
      }),
    );
    expect(winners.size).toBeGreaterThan(TRACK_IDS.length);
  });

  it('go round each other, not through', () => {
    for (const id of TRACK_IDS) {
      const { seen } = run(id, 'traffic');
      expect(seen.touching / seen.steps, id).toBeLessThan(0.01);
    }
  });

  it('pull out round a car stopped on the road instead of driving into it', () => {
    const track = TRACKS.oval;
    const parked = { along: 20, off: 0, speed: 0 };
    const random = createRng('parked').next;
    const racers = lineUp(track, [{ index: 0, slot: 1 }], random);
    racers[0]!.nextSlip = Infinity;
    let nearest = Infinity;
    for (let s = DT; s < 12; s += DT) {
      stepRacers(track, racers, [parked], 1, s, DT, random);
      const p = racerPose(track, racers[0]!);
      const q = trackPoint(track, parked.along, parked.off);
      nearest = Math.min(nearest, Math.hypot(p.x - q.x, p.z - q.z));
    }
    expect(racers[0]!.dist).toBeGreaterThan(60);
    expect(nearest).toBeGreaterThan(1.8);
  });

  it('wait for the green light, and know when they’re due home', () => {
    const track = TRACKS.dirt;
    const random = createRng('grid').next;
    const [r] = lineUp(track, [{ index: 0, slot: 2 }], random);
    const before = { ...r! };
    stepRacers(track, [r!], [], 1, 0, DT, random);
    expect(r).toEqual(before);
    expect(dueHome(track, r!, 1, 0)).toBeGreaterThan(10_000);
    expect(dueHome(track, { ...r!, finishMs: 1234 }, 1, 0)).toBe(1234);
  });
});

describe('running into a moving car', () => {
  const at = trackPoint(TRACKS.oval, 5, 0);
  const ahead = (d: number, off = 0) => trackPoint(TRACKS.oval, 5 + d, off);
  const L = car.length;

  it('leaves you alone when you’re clear of them', () => {
    expect(bumpCars({ ...at, speed: 20 }, L, [{ ...ahead(9), speed: 10, length: L }])).toBeNull();
  });

  it('slows you to about their speed from behind, not to a stop', () => {
    const rub = bumpCars({ ...at, speed: 20 }, L, [{ ...ahead(L - 0.3), speed: 14, length: L }])!;
    expect(rub.force).toBeCloseTo(6);
    expect(rub.speed).toBeGreaterThan(12);
    expect(rub.speed).toBeLessThan(14);
  });

  it('eases you apart side by side, without costing you speed', () => {
    const rub = bumpCars({ ...at, speed: 20 }, L, [{ ...ahead(0, 1.8), speed: 20, length: L }])!;
    expect(rub).toMatchObject({ speed: 20, force: 0, spun: [] });
    // Pushed right, away from the one on the left.
    const p = trackPoint(TRACKS.oval, 5, -0.1);
    expect(Math.sign(rub.x - at.x)).toBe(Math.sign(p.x - at.x));
  });

  it('spins a car you turn into by its back corner, away from the side you hit', () => {
    for (const side of [1, -1] as const) {
      // Half a car back, on their left (or right), steering in at them.
      const us = trackPoint(TRACKS.oval, 5 - 2.4, side * 1.9);
      const them = { ...trackPoint(TRACKS.oval, 5, 0), speed: 20, length: L };
      const hit = bumpCars({ ...us, rotY: us.rotY - side * 0.35, speed: 22 }, L, [them])!;
      expect(hit.spun).toEqual([{ which: 0, turn: side }]);
      expect(hit.speed).toBeGreaterThan(18); // it costs you a little, not the race
      // The same touch without turning in: just rubbing.
      expect(bumpCars({ ...us, speed: 22 }, L, [them])?.spun ?? []).toEqual([]);
    }
  });

  it('only shoves a car you run into square from behind', () => {
    const them = { ...ahead(L - 0.3), speed: 5, length: L };
    expect(bumpCars({ ...at, speed: 25 }, L, [them])!.spun).toEqual([]);
  });
});

describe('spinning a racer out', () => {
  it('costs them ground, and can’t be done again till they’ve got going', () => {
    const track = TRACKS.oval;
    const random = createRng('knock').next;
    const drive = (knocked: boolean) => {
      const [r] = lineUp(track, [{ index: 0, slot: 1 }], random);
      r!.nextSlip = Infinity;
      r!.form = 1;
      for (let s = DT; s < 20; s += DT) {
        if (knocked && Math.abs(s - 6) < DT / 2) {
          expect(knockRacer(r!, -1, s, null)).toBe(true);
          expect(knockRacer(r!, 1, s, null)).toBe(false);
          expect(r).toMatchObject({ slip: 'spin', turn: -1 });
        }
        stepRacers(track, [r!], [], 1, s, DT, random);
      }
      return r!.dist;
    };
    expect(drive(false) - drive(true)).toBeGreaterThan(8);
  });

  it('gives them a grudge: they come after whoever did it, and nobody else', () => {
    const track = TRACKS.oval;
    /** Who gets hit, with two players driving ahead of a racer that one of them spun. */
    const hitBy = (by: string | null) => {
      const random = createRng('grudge').next;
      const [r] = lineUp(track, [{ index: 0, slot: 1 }], random);
      r!.nextSlip = Infinity;
      const hits: string[] = [];
      let along = 0;
      for (let s = DT; s < 24; s += DT) {
        if (by && Math.abs(s - 4) < DT / 2) knockRacer(r!, 1, s, by);
        // They hang about just in front of it.
        along = Math.max(along, r!.dist + 7);
        along += 15 * DT;
        if (along > r!.dist + 12) along = r!.dist + 12;
        const players = [
          { id: 'ann', along, off: 2.5, speed: 15 },
          { id: 'bo', along: along + 9, off: -2.5, speed: 15 },
        ];
        if (r!.grudge && s > 8) players[0]!.along = r!.dist + Math.max(3, 12 - (s - 8) * 2);
        hits.push(...stepRacers(track, [r!], players, 1, s, DT, random).map((h) => h.id));
      }
      return hits;
    };
    expect(hitBy('ann')).toEqual(['ann']);
    expect(hitBy(null)).toEqual([]);
  });
});
