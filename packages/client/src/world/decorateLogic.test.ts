import type { PlacedItem } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { floorSpot, lookedAt, type Look } from './decorateLogic';

const at = (item: PlacedItem['item'], x: number, z: number, turn = 0): PlacedItem => ({
  item,
  x,
  z,
  turn,
});
/** Looking from standing height at the middle of the room toward a point. */
const toward = (x: number, y: number, z: number): Look => {
  const from = { x: 0, y: 2, z: 0 };
  const d = Math.hypot(x, y - 2, z);
  return { from, dir: { x: x / d, y: (y - 2) / d, z: z / d } };
};
const high = (item: string) => (item === 'rug' ? 0.03 : item === 'wardrobe' ? 2.3 : 0.9);

describe('what the crosshair is on', () => {
  const room = [at('rug', 0, -2), at('couch', 0, -2), at('wardrobe', 0, -3.5), at('lamp', 3, 0)];
  it('is the nearest thing in the way', () => {
    expect(lookedAt(toward(0, 0.5, -2), room, high, 8)).toBe(1);
    // Over the back of the couch, at the wardrobe behind it.
    expect(lookedAt(toward(0, 1.8, -3.5), room, high, 8)).toBe(2);
    expect(lookedAt(toward(3, 0.5, 0), room, high, 8)).toBe(3);
  });
  it('is a rug only where its floor shows', () => {
    expect(lookedAt(toward(0, 0, -1), room, high, 8)).toBe(0);
  });
  it('is nothing when you look at the wall, away, or too far off', () => {
    expect(lookedAt(toward(-4, 1.5, 0), room, high, 8)).toBe(-1);
    expect(lookedAt(toward(0, 2, 3), room, high, 8)).toBe(-1);
    expect(lookedAt(toward(3, 0.5, 0), room, high, 2)).toBe(-1);
  });
  it('knows which way round a thing stands', () => {
    // A couch is 2.6 wide and 1.1 deep.
    expect(lookedAt(toward(1.1, 0.4, -3), [at('couch', 0, -3)], high, 8)).toBe(0);
    expect(lookedAt(toward(1.1, 0.4, -3), [at('couch', 0, -3, 1)], high, 8)).toBe(-1);
  });
});

describe('where a thing in your hands goes', () => {
  it('is the floor you’re looking at', () => {
    const p = floorSpot(toward(2, 0, -2), 1, 7);
    expect(p.x).toBeCloseTo(2);
    expect(p.z).toBeCloseTo(-2);
  });
  it('is never on top of you, nor out of reach', () => {
    expect(floorSpot(toward(0, 0, -0.2), 1.5, 7).z).toBeCloseTo(-1.5);
    expect(floorSpot(toward(0, 3, -4), 1.5, 7).z).toBeCloseTo(-7);
  });
});
