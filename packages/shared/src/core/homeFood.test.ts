import { describe, expect, it } from 'vitest';
import { bitesOf, findFood } from './food';
import {
  COOKED,
  DISHES,
  FRIDGE,
  JUST_RIGHT,
  KITCHEN,
  READY,
  cookedAt,
  servingId,
} from './homeFood';

describe('food at home', () => {
  it('is raw, then ready, just right for a moment, and then burnt', () => {
    expect([0, 0.5, 0.6, 0.75, 0.85, 0.95].map(cookedAt)).toEqual([
      null,
      null,
      'good',
      'best',
      'good',
      'burnt',
    ]);
    expect(JUST_RIGHT.from).toBeGreaterThan(READY.from);
    expect(JUST_RIGHT.to).toBeLessThan(READY.to);
    // Long enough to hit.
    for (const d of DISHES)
      expect((JUST_RIGHT.to - JUST_RIGHT.from) * d.seconds, d.id).toBeGreaterThan(0.25);
  });

  it('everything can be found, held and eaten, and cooking it well is worth it', () => {
    for (const i of FRIDGE.menu) expect(findFood(FRIDGE.id, i.id)?.item).toBe(i);
    expect(new Set(KITCHEN.menu.map((i) => i.id)).size).toBe(DISHES.length * COOKED.length);
    for (const d of DISHES) {
      const [best, good, burnt] = COOKED.map(
        (how) => findFood(KITCHEN.id, servingId(d.id, how))!.item!,
      );
      expect(best!.price).toBeGreaterThan(good!.price);
      expect(good!.price).toBeGreaterThan(burnt!.price);
      expect(bitesOf(burnt!)).toBeGreaterThan(0);
    }
  });
});
