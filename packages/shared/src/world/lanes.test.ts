import { describe, expect, it } from 'vitest';
import { HOME_CARS, PARKING_SPOTS, STREET_CARS, carHull, hitsObstacle, onRoad } from './cars';
import { driveOn, laneHeading, laneSpots, type LanePoint, type LaneSpot } from './lanes';
import { STREET_LINES } from './routes';
import { createRng } from '../core/rng';

/** A long drive from every spot in town. */
const drives = (): LanePoint[][] => {
  const random = createRng('lanes').next;
  return laneSpots().map((s) => {
    const points: LanePoint[] = [];
    let at: LaneSpot = s;
    for (let i = 0; i < 12; i++) {
      const next = driveOn(at, random);
      points.push(...next.points);
      at = next.end;
    }
    return points;
  });
};

describe('lanes', () => {
  it('join up all over town, with no jumps', () => {
    const gaps = drives().flatMap((points) =>
      points.slice(1).map((p, i) => Math.hypot(p.x - points[i]!.x, p.z - points[i]!.z)),
    );
    expect(gaps.filter((far) => far < 0.2 || far > 1.8)).toEqual([]);
  });

  it('keep cars on the road, off the lamp posts and clear of parked cars', () => {
    const parked = [
      ...[...STREET_CARS, ...HOME_CARS].map((c) => carHull(c, 5)),
      ...PARKING_SPOTS.map((p) => carHull(p, 5)),
    ].flat();
    const seen = new Set<string>();
    const bad: string[] = [];
    for (const points of drives())
      for (let i = 1; i < points.length - 1; i++) {
        const [a, p, b] = [points[i - 1]!, points[i]!, points[i + 1]!];
        const key = `${p.x.toFixed(1)},${p.z.toFixed(1)},${(b.x - a.x).toFixed(1)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const pose = { x: p.x, z: p.z, rotY: Math.atan2(b.x - a.x, b.z - a.z) };
        const hull = carHull(pose, 4.6);
        const hit = hull.some((h) =>
          parked.some((c) => Math.hypot(h.x - c.x, h.z - c.z) <= h.r + c.r),
        );
        if (hit || !onRoad(pose, 4.6) || hitsObstacle(pose, 4.6)) bad.push(JSON.stringify(pose));
      }
    expect(seen.size).toBeGreaterThan(1000);
    expect(bad).toEqual([]);
  });

  it('get to every street, on the right', () => {
    const random = createRng('town').next;
    const been = new Set<number>();
    let at = laneSpots()[0]!;
    for (let i = 0; i < 1500; i++) {
      been.add(at.line);
      at = driveOn(at, random).end;
    }
    expect(been.size).toBeGreaterThanOrEqual(STREET_LINES.length - 2);
    // East on Main Street is the side away from the casino.
    const east = laneSpots().find((s) => s.line === 0 && s.dir === 1)!;
    expect(laneHeading(east)).toBeCloseTo(Math.PI / 2);
    expect(driveOn(east, random).points[0]!.z).toBeGreaterThan(STREET_LINES[0]!.at);
  });
});
