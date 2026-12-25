import { describe, expect, it } from 'vitest';
import { CAR_MODELS, stepCar } from './cars';
import { tunedModel } from './carMods';
import { BOOST, TRACKS, TRACK_IDS, locateOnTrack, trackPoint, type TrackId } from './speedway';
import { TrialClock, medalFor, trialGoals } from './trials';

const CARS = [
  CAR_MODELS.bubble,
  CAR_MODELS.sedan,
  CAR_MODELS.roadster,
  tunedModel({ model: 'roadster', tune: 3 }),
];

/** Drive two laps well (boosting all the way, a car's length ahead of the bends). */
function lap(id: TrackId, car: (typeof CARS)[number]): number {
  const track = TRACKS[id];
  const DT = 1 / 30;
  let best = Infinity;
  for (const cut of [0, 0.5]) {
    const clock = new TrialClock(track);
    let pose = { ...trackPoint(track, track.length - 10, 0), speed: 0 };
    let laps = 0;
    for (let at = 0; at < 80 && laps < 2; at += DT) {
      const here = locateOnTrack(track, pose.x, pose.z, pose.rotY);
      const ms = clock.step(here, at * 1000);
      if (ms !== null) {
        laps++;
        best = Math.min(best, ms);
      }
      const a = trackPoint(track, here.along + 9, 0);
      const b = trackPoint(track, here.along + 15, 0);
      const turn = (r: number) => Math.atan2(Math.sin(r), Math.cos(r));
      const bend = Math.max(-1, Math.min(1, turn(b.rotY - a.rotY) * 3));
      const aim = trackPoint(track, here.along + 9, bend * cut * (track.width / 2 - 1.5));
      const off = turn(Math.atan2(aim.x - pose.x, aim.z - pose.z) - pose.rotY);
      const steer = Math.max(-1, Math.min(1, off * 4));
      const flat = Math.abs(off) < 0.6;
      pose = stepCar(pose, { throttle: flat ? 1 : 0, steer, boost: flat }, car, DT);
    }
  }
  return best;
}

describe('time trials', () => {
  it.each(TRACK_IDS)(
    'sets gold on %s where a very good lap wins it, in any car, but not by much',
    (id) => {
      for (const car of CARS) {
        const [bronze, silver, gold] = trialGoals(id, car);
        const best = lap(id, car);
        const at = `${id} ${car.name} at ${car.maxSpeed * BOOST}`;
        expect(best, at).toBeLessThan(gold);
        expect(best, at).toBeGreaterThan(gold * 0.8);
        expect(silver).toBeGreaterThan(gold);
        expect(bronze).toBeGreaterThan(silver);
      }
    },
  );

  it('gives the best medal a time earns', () => {
    const goals: [number, number, number] = [9000, 8000, 7000];
    expect([9001, 9000, 8000, 7000].map((ms) => medalFor(ms, goals))).toEqual([0, 1, 2, 3]);
  });

  const track = TRACKS.oval;
  const L = track.length;
  /** Round the oval at 20 m/s, checked every `every` ms, skipping what `skip` says. */
  function round(every: number, skip: (along: number) => boolean = () => false) {
    const clock = new TrialClock(track);
    const laps: number[] = [];
    for (let at = 0; at < (2.3 * L * 1000) / 20; at += every) {
      const along = (L - 10 + (at * 20) / 1000) % L;
      const ms = clock.step({ along, off: skip(along) ? 50 : 0 }, at);
      if (ms !== null) laps.push(ms);
    }
    return laps;
  }

  it('times a lap to the moment it crossed the line, however seldom it looks', () => {
    for (const every of [16, 66, 100]) {
      const laps = round(every);
      expect(laps).toHaveLength(2);
      for (const ms of laps) expect(ms).toBeCloseTo((L / 20) * 1000, 0);
    }
  });

  it('doesn’t count a lap that missed part of the track', () => {
    expect(round(50, (along) => along > L / 3 && along < (2 * L) / 3)).toEqual([]);
  });

  it('calls a lap off if you back over the line', () => {
    const clock = new TrialClock(track);
    clock.step({ along: L - 2, off: 0 }, 0);
    clock.step({ along: 2, off: 0 }, 100);
    expect(clock.startedAt).toBeCloseTo(50);
    clock.step({ along: L - 2, off: 0 }, 200);
    expect(clock.startedAt).toBeNull();
  });
});
