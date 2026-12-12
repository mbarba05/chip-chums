import { CASINO_FLOOR } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import {
  areaInteractions,
  findNearest,
  tableInteractions,
  type InteractionPoint,
} from './interactions';

const point = (id: string, x: number, z: number, radius = 2, level = 0): InteractionPoint => ({
  id,
  x,
  z,
  radius,
  label: id,
  kind: 'table',
  level,
});

describe('findNearest', () => {
  it('returns nothing when out of range', () => {
    expect(findNearest([point('a', 0, 0)], 5, 5)).toBeUndefined();
  });

  it('picks the closest point in range', () => {
    const points = [point('far', 0, 0, 5), point('near', 3, 0, 5)];
    expect(findNearest(points, 2.5, 0)?.id).toBe('near');
  });

  it('ignores points on other floors, even right overhead', () => {
    const points = [point('upstairs', 0, 0, 5, 1), point('here', 3, 0, 5)];
    expect(findNearest(points, 0, 0)?.id).toBe('here');
    expect(findNearest(points, 0, 0, 1)?.id).toBe('upstairs');
  });
});

describe('tableInteractions', () => {
  const points = tableInteractions(CASINO_FLOOR);

  it('creates one point per table, inside the server radius', () => {
    expect(points).toHaveLength(CASINO_FLOOR.tables.length);
    for (const t of CASINO_FLOOR.tables) {
      const p = points.find((x) => x.id === t.id)!;
      expect(p.radius).toBeLessThan(t.interactRadius);
    }
  });

  it('labels tables with their name and stakes', () => {
    const p = points.find((x) => x.id === 'blackjack-2')!;
    expect(p.label).toBe('sit at High Limit Blackjack');
    expect(p.detail).toBe('100–5,000');
    expect(points.find((x) => x.id === 'slots-1')!.label).toBe('play Penny Slots');
  });

  it('every table can be reached from walkable ground', async () => {
    const { isWalkable } = await import('@chip-chums/shared');
    for (const p of points) {
      let reachable = false;
      for (let a = 0; a < 64 && !reachable; a++) {
        const ang = (a / 64) * Math.PI * 2;
        for (let r = 0; r <= p.radius && !reachable; r += 0.1) {
          reachable = isWalkable(CASINO_FLOOR, p.x + Math.cos(ang) * r, p.z + Math.sin(ang) * r);
        }
      }
      expect(reachable, p.id).toBe(true);
    }
  });
});

describe('areaInteractions', () => {
  it('adds the cashier, inside the server’s radius', () => {
    const cashier = areaInteractions(CASINO_FLOOR).find((p) => p.kind === 'cashier')!;
    const station = CASINO_FLOOR.stations.find((s) => s.kind === 'cashier')!;
    expect(cashier.label).toBe('talk to the Cashier');
    expect(cashier.radius).toBeLessThan(station.interactRadius);
  });
});
