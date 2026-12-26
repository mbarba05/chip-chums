import { describe, expect, it } from 'vitest';
import { carWork } from './carMods';
import { CAR_MODELS, stepCar } from './cars';
import { REPAIR_PRICE, dented, isSmoking, sideFacing } from './dents';

describe('dents', () => {
  it('land on the side that was hit', () => {
    const car = { x: 10, z: 5, rotY: 0 }; // facing +z
    expect(sideFacing(car, { x: 10, z: 9 })).toBe('front');
    expect(sideFacing(car, { x: 10.5, z: 1 })).toBe('back');
    expect(sideFacing(car, { x: 12, z: 5 })).toBe('left');
    expect(sideFacing(car, { x: 8, z: 5.5 })).toBe('right');
    expect(sideFacing({ ...car, rotY: Math.PI / 2 }, { x: 14, z: 5 })).toBe('front');
  });

  it('add up, to a wreck', () => {
    let d = dented(undefined, 'front', 0.2);
    expect(d).toEqual([1, 0, 0, 0]);
    expect(isSmoking(d)).toBe(false);
    d = dented(d, 'front', 0.9);
    expect(isSmoking(d)).toBe(true);
    expect(dented(d, 'front', 1)).toEqual([3, 0, 0, 0]);
    expect(dented(d, 'right', 0)).toEqual([3, 0, 0, 1]);
  });

  it('cost something to fix', () => {
    const car = { model: 'sedan', color: '#4b8bff' } as const;
    expect(carWork(car, { fix: true })?.price).toBe(REPAIR_PRICE);
    expect(carWork(car, {})?.price).toBe(0);
  });
});

describe('the handbrake', () => {
  const turn = (handbrake: boolean) => {
    let pose = { x: 0, z: 29.5, rotY: Math.PI / 2, speed: 15 };
    for (let i = 0; i < 20; i++)
      pose = stepCar(
        pose,
        { throttle: 1, steer: 1, boost: false, handbrake },
        CAR_MODELS.sedan,
        1 / 60,
      );
    return pose;
  };
  it('turns tighter, and slows you down even on the gas', () => {
    expect(turn(true).rotY).toBeGreaterThan(turn(false).rotY + 0.15);
    expect(turn(true).speed).toBeLessThan(turn(false).speed - 1);
    expect(turn(true).speed).toBeGreaterThan(8);
  });
});
