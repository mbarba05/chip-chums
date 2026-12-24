import { CASINO_FLOOR, FOUNTAIN, PARK, PARK_TREES, isWalkable } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { HEART_TREE } from './carving';
import { HEART_POINT, heartbeat } from './loveTree';

describe('the tree with the heart in it', () => {
  it('stands behind the fountain, on the grass, and you can walk up to it', () => {
    expect(PARK_TREES).toContain(HEART_TREE);
    expect(HEART_TREE.x).toBe(FOUNTAIN.x);
    expect(HEART_TREE.z).toBeGreaterThan(FOUNTAIN.z + FOUNTAIN.r + 5);
    expect(isWalkable(CASINO_FLOOR, HEART_POINT.x, HEART_POINT.z)).toBe(true);
  });

  it('is one of a parkful, none of them out over the sidewalk', () => {
    for (const t of PARK_TREES) {
      expect(t.x - 2.3).toBeGreaterThan(PARK.minX);
      expect(t.x + 2.3).toBeLessThan(PARK.maxX);
      expect(t.z - 2.3).toBeGreaterThan(PARK.minZ);
      expect(t.z + 2.3).toBeLessThan(PARK.maxZ);
    }
  });

  it('beats like a heart', () => {
    expect(heartbeat(0.225)).toBeGreaterThan(0.95);
    expect(heartbeat(1.2)).toBeLessThan(0.05);
  });
});
