import { BAR, type DrinkStatus } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { biteCenters } from '../characters/foodHeld';
import {
  bitten,
  drinkStateAt,
  effectAmount,
  loadEffectSetting,
  sipped,
  wanderAngle,
} from './drinkLogic';

const status = (over: Partial<DrinkStatus> = {}): DrinkStatus => ({
  held: null,
  intoxication: { level: 0, at: 0 },
  asleepUntil: 0,
  ...over,
});

describe('drink logic', () => {
  it('has no effects when sober, full effects when very drunk, scaled by the setting', () => {
    expect(effectAmount(0, 'full')).toBe(0);
    expect(effectAmount(10, 'full')).toBe(0);
    expect(effectAmount(BAR.passOutAt, 'full')).toBeCloseTo(1);
    expect(effectAmount(BAR.passOutAt, 'gentle')).toBeLessThan(0.5);
    expect(effectAmount(BAR.passOutAt, 'off')).toBe(0);
    expect(effectAmount(50, 'full')).toBeGreaterThan(effectAmount(30, 'full'));
  });

  it('reads level, nap and walking speed from a status at a time', () => {
    const s = status({ intoxication: { level: 60, at: 0 }, asleepUntil: 5000 });
    expect(drinkStateAt(s, 1000)).toMatchObject({ asleep: true, speed: 0 });
    const later = drinkStateAt(s, 60_000);
    expect(later.asleep).toBe(false);
    expect(later.level).toBeCloseTo(60 - BAR.soberPerMinute);
    expect(later.speed).toBeLessThan(1);
  });

  it('wanders only when drunk', () => {
    expect(wanderAngle(0, 3, 'full')).toBe(0);
    const angles = [0.5, 1.5, 2.5, 3.5].map((t) => Math.abs(wanderAngle(90, t, 'full')));
    expect(Math.max(...angles)).toBeGreaterThan(0.1);
  });

  it('spots a sip from two statuses', () => {
    const full = status({ held: { drink: 'beer', fill: 1 } });
    expect(sipped(full, status({ held: { drink: 'beer', fill: 0.8 } }))).toBe(true);
    const lastSip = status({ held: { drink: 'beer', fill: 0.2 } });
    expect(sipped(lastSip, status())).toBe(true); // the last sip empties the glass
    expect(sipped(full, status())).toBe(false); // put down while still full
    expect(sipped(undefined, full)).toBe(false); // just bought
    expect(sipped(lastSip, status({ asleepUntil: 99 }))).toBe(false); // passed out, glass dropped
  });

  it('falls back to full effects for an unknown saved setting', () => {
    expect(loadEffectSetting({ getItem: () => 'gentle' })).toBe('gentle');
    expect(loadEffectSetting({ getItem: () => 'weird' })).toBe('full');
    expect(loadEffectSetting({ getItem: () => null })).toBe('full');
  });

  it('sees a bite when there’s less of the same food, not when it’s put down or swapped', () => {
    const food = (item: string, fill: number) => status({ food: { stall: 'tacos', item, fill } });
    expect(bitten(food('taco', 1), food('taco', 0.5))).toBe(true);
    expect(bitten(food('taco', 0.5), food('taco', 0.5))).toBe(false);
    expect(bitten(food('taco', 0.5), status())).toBe(false); // put down (the last bite has its own message)
    expect(bitten(food('taco', 0.5), food('burrito', 0.25))).toBe(false);
    expect(bitten(undefined, food('taco', 1))).toBe(false);
  });

  it('takes more bites out of food as it goes, none while it’s whole', () => {
    expect(biteCenters(1)).toHaveLength(0);
    expect(biteCenters(0.5).length).toBeGreaterThan(0);
    expect(biteCenters(0.2).length).toBeGreaterThan(biteCenters(0.5).length);
  });
});
