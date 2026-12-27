import { ICE_CREAM } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { SCOOPS, buildHeldCone, piecesLeft } from './coneHeld';

describe('ice cream in your paw', () => {
  it('goes from the top down, all of it by the last bite', () => {
    expect(piecesLeft(1, 3)).toEqual([1, 1, 1]);
    expect(piecesLeft(0.5, 3)).toEqual([1, 0.5, 0]);
    expect(piecesLeft(0, 3)).toEqual([0, 0, 0]);
  });

  it('has scoops for every cone on the menu, and a pop for the rest', () => {
    const cones = ICE_CREAM.menu.filter((i) => SCOOPS[i.id]).map((i) => i.id);
    expect(cones.sort()).toEqual(Object.keys(SCOOPS).sort());
    for (const { id } of ICE_CREAM.menu) {
      const held = buildHeldCone(`pier:${id}`, id);
      held.setFill(0.1);
      expect(held.group.children.filter((c) => c.visible).length).toBeLessThan(3);
    }
  });
});
