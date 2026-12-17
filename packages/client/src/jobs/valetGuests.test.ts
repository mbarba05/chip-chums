import { CASINO_FLOOR, STREET, isWalkable } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { INTO_CASINO } from './valetGuests';

describe('valet guests strolling into the casino', () => {
  it('has a floor check that sees the tables (or the routes below prove nothing)', () => {
    expect(isWalkable(CASINO_FLOOR, -5, 6)).toBe(false); // the poker table by the doors
    expect(isWalkable(CASINO_FLOOR, 11, -2)).toBe(false); // roulette
  });

  it.each(INTO_CASINO.map((r, i) => [i, r] as const))(
    'route %i stays on open floor, clear of tables and walls, from the doors in',
    (_i, route) => {
      const path = [{ x: 0, z: STREET.minZ + 0.4 }, ...route];
      for (let i = 0; i + 1 < path.length; i++) {
        const a = path[i]!;
        const b = path[i + 1]!;
        const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.2);
        for (let k = 0; k <= n; k++) {
          const x = a.x + ((b.x - a.x) * k) / n;
          const z = a.z + ((b.z - a.z) * k) / n;
          // A critter's width either side of the line, too.
          for (const [ox, oz] of [
            [0, 0],
            [0.4, 0],
            [-0.4, 0],
            [0, 0.4],
            [0, -0.4],
          ])
            expect(
              isWalkable(CASINO_FLOOR, x + ox!, z + oz!),
              `${x.toFixed(1)},${z.toFixed(1)}`,
            ).toBe(true);
        }
      }
      // And it ends well inside, out of sight of the doorway.
      expect(route.at(-1)!.z).toBeLessThan(STREET.minZ - 6);
    },
  );
});
