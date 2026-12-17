import { plinko } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { BOARD, chipAt, pegTimes, pocketColor, waypoints } from './plinkoLogic';

describe('a plinko chip’s fall', () => {
  const path = [1, 0, 1, 1, 0, 0, 1, 1, 1, 0, 1, 1];
  const rights = path.reduce((a, b) => a + b, 0);

  it('rests on a peg of each row, and ends over its pocket', () => {
    const points = waypoints(path);
    expect(points).toHaveLength(plinko.PLINKO_ROWS + 2);
    points.slice(1, -1).forEach((p, r) => {
      // On row r, which has pegs at −(r+2)/2 … (r+2)/2, a whole step apart.
      expect(Math.abs(p.u)).toBeLessThanOrEqual((r + 2) / 2);
      expect((p.u + (r + 2) / 2) % 1).toBeCloseTo(0, 9);
    });
    expect(points.at(-1)!.u).toBe(rights - plinko.PLINKO_ROWS / 2);
  });

  it('starts at the slot, ends in the pocket, and stays on the board', () => {
    expect(chipAt(path, 0)).toEqual({ u: 0, v: BOARD.top + 0.3 });
    expect(chipAt(path, 1).u).toBe(rights - plinko.PLINKO_ROWS / 2);
    for (let t = 0; t <= 1; t += 0.01) {
      const p = chipAt(path, t);
      expect(Math.abs(p.u)).toBeLessThan(BOARD.width / 2);
      expect(p.v).toBeGreaterThan(BOARD.top - 0.5);
      expect(p.v).toBeLessThan(BOARD.bottom);
    }
  });

  it('clicks on every peg in turn, during the fall', () => {
    const times = pegTimes(path, 2000);
    expect(times).toHaveLength(plinko.PLINKO_ROWS);
    for (let i = 1; i < times.length; i++) expect(times[i]).toBeGreaterThan(times[i - 1]!);
    expect(times.at(-1)).toBeLessThan(2000);
  });

  it('colors the big pockets hot and the small ones cool', () => {
    expect(pocketColor(50)).not.toBe(pocketColor(0.2));
    expect(pocketColor(0.6)).toBe(pocketColor(0.5));
  });
});
