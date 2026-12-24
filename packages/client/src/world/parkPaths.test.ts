import { FOUNTAIN, PARK_GATE, STREET } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { seeded } from '../style/kit';
import { onParkPath, parkPaths, pathEdges, wayInReach } from './parkPaths';

describe("the park's paths", () => {
  it('run from the sidewalk to the fountain, inside the gate, wider at the ends', () => {
    const half = (PARK_GATE.maxX - PARK_GATE.minX) / 2;
    for (let z = STREET.maxZ; z < FOUNTAIN.z - FOUNTAIN.r; z += 0.1) {
      expect(onParkPath(FOUNTAIN.x, z)).toBe(true);
      for (const side of [-1, 1]) expect(wayInReach(z, side)).toBeLessThan(half - 0.4);
    }
    expect(wayInReach(STREET.maxZ, 1)).toBeGreaterThan(wayInReach(STREET.maxZ + 1.9, 1) + 1);
  });

  it('lie flat, facing up', () => {
    for (const { geometry } of parkPaths()) {
      const p = geometry.attributes.position!;
      const index = geometry.index!;
      for (let i = 0; i < index.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => index.getX(i + k)) as [number, number, number];
        const up =
          (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) -
          (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a));
        expect(up).toBeGreaterThan(-1e-6);
      }
    }
  });

  it('have their edging beside them, not on them', () => {
    const spots = pathEdges(200, seeded(1));
    expect(spots.length).toBeGreaterThan(100);
    for (const s of spots) expect(onParkPath(s.x, s.z)).toBe(false);
  });
});
