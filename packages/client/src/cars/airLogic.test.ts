import { describe, expect, it } from 'vitest';
import { clearAir, haze, horizonDip, lerpMove } from './airLogic';

const seen = (t: number, x: number, rotY = 0) => ({ t, x, y: x * 2, z: 0, rotY, id: 'air-1' });

describe('drawing aircraft', () => {
  it('draws one between the last two places it was seen', () => {
    const trail = [seen(0, 0), seen(100, 10), seen(200, 30)];
    expect(lerpMove(trail, 50)).toMatchObject({ x: 5, y: 10, id: 'air-1' });
    expect(lerpMove(trail, 150)).toMatchObject({ x: 20, y: 40 });
    expect(lerpMove(trail, 900)).toMatchObject({ x: 30 }); // no news: it waits there
    expect(lerpMove([seen(100, 4)], 50)).toMatchObject({ x: 4 });
  });

  it('turns it the short way round', () => {
    const at = lerpMove([seen(0, 0, 3), seen(100, 0, -3)], 50);
    expect(Math.abs(at.rotY)).toBeGreaterThan(3);
  });

  it('keeps the far-off city standing where the ground runs out', () => {
    expect(horizonDip(3, 150, 0, 140)).toBe(0); // on the ground: at eye level, as ever
    // Up high: the same way down as the last of the ground.
    expect(horizonDip(125, 560, 1, 140) / 140).toBeCloseTo(125 / 560);
    expect(horizonDip(60, 560, 1, 140)).toBeLessThan(horizonDip(125, 560, 1, 140));
  });

  it('clears the haze as you climb', () => {
    expect(clearAir(0)).toBe(0);
    expect(haze(45, 150, clearAir(0))).toEqual({ near: 45, far: 150 });
    expect(clearAir(20)).toBeGreaterThan(0);
    expect(haze(45, 150, clearAir(80)).far).toBe(560);
  });
});
