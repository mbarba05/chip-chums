import { describe, expect, it } from 'vitest';
import { GLOWS, PAINTS, RIMS, TUNES, carWork, tunePrice, tunedModel } from './carMods';
import { CAR_MODELS, CAR_MODEL_IDS, onRoad, stepCar } from './cars';
import { MOD_SHOP_SPOT, ROAD } from './layout';

const car = { model: 'sedan', color: '#4b8bff' } as const;

describe('work at the mod shop', () => {
  it('adds up everything asked for, and leaves the rest of the car alone', () => {
    const done = carWork(car, { color: PAINTS[0].color, rims: 'gold', glow: 'blue', tune: 2 })!;
    expect(done.look).toEqual({ color: PAINTS[0].color, rims: 'gold', glow: 'blue', tune: 2 });
    expect(done.price).toBe(
      PAINTS[0].price +
        RIMS.gold.price +
        GLOWS.blue.price +
        tunePrice('sedan', 1) +
        tunePrice('sedan', 2),
    );
    expect(carWork({ ...car, ...done.look }, { rims: 'black' })!.look).toEqual({
      ...done.look,
      rims: 'black',
    });
  });

  it('charges nothing for what it already has, or for taking things off', () => {
    const now = { ...car, rims: 'gold', glow: 'pink', tune: 1 } as const;
    expect(carWork(now, { color: '#4B8BFF', rims: 'gold', glow: 'pink', tune: 1 })!.price).toBe(0);
    const bare = carWork(now, { rims: null, glow: null })!;
    expect(bare).toEqual({ look: { color: car.color, tune: 1 }, price: 0 });
  });

  it('won’t mix a paint they don’t have, or tune an engine back down', () => {
    expect(carWork(car, { color: '#123456' })).toBeNull();
    expect(carWork({ ...car, tune: 3 }, { tune: 1 })).toBeNull();
  });

  it('makes each stage of engine quicker than the last, and dearer', () => {
    for (const model of CAR_MODEL_IDS) {
      let last = CAR_MODELS[model];
      TUNES.forEach((_, i) => {
        const tune = (i + 1) as 1 | 2 | 3;
        const next = tunedModel({ model, tune });
        expect(next.maxSpeed).toBeGreaterThan(last.maxSpeed);
        expect(next.accel).toBeGreaterThan(last.accel);
        if (i) expect(tunePrice(model, tune)).toBeGreaterThan(tunePrice(model, i as 1 | 2));
        last = next;
      });
    }
    expect(tunedModel(car)).toBe(CAR_MODELS.sedan);
  });

  it('a tuned car gets further down Main Street', () => {
    const run = (tune?: 3) => {
      const model = tunedModel({ model: 'sedan', ...(tune ? { tune } : {}) });
      let pose = { x: -20, z: (ROAD.minZ + ROAD.maxZ) / 2, rotY: Math.PI / 2, speed: 0 };
      for (let i = 0; i < 60; i++)
        pose = stepCar(pose, { throttle: 1, steer: 0, boost: false }, model, 1 / 30);
      return pose.x;
    };
    expect(run(3)).toBeGreaterThan(run() + 4);
  });

  it('every car fits in the bay to have it done', () => {
    for (const id of CAR_MODEL_IDS)
      expect(onRoad({ ...MOD_SHOP_SPOT, rotY: Math.PI }, CAR_MODELS[id].length)).toBe(true);
  });
});
