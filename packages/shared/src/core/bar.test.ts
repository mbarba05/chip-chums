import { describe, expect, it } from 'vitest';
import { BAR, DRINKS, SOBER, afterSip, drunkStage, levelAt, walkSpeedFactor } from './bar';

const MIN = 60_000;

describe('bar', () => {
  it('adds a drink’s strength spread over its sips', () => {
    let s = SOBER;
    for (let i = 0; i < DRINKS.beer.sips; i++) s = afterSip(s, DRINKS.beer, 0);
    expect(s.level).toBeCloseTo(DRINKS.beer.strength);
  });

  it('wears off steadily and never goes below zero', () => {
    const s = { level: 30, at: 0 };
    expect(levelAt(s, 1 * MIN)).toBeCloseTo(30 - BAR.soberPerMinute);
    expect(levelAt(s, 60 * MIN)).toBe(0);
    expect(levelAt(s, -5)).toBe(30); // clocks a little behind don't add drunkenness
  });

  it('decays before adding a new sip, and caps at the pass-out level', () => {
    const s = afterSip({ level: 50, at: 0 }, DRINKS.shot, 5 * MIN);
    expect(s.level).toBeCloseTo(50 - 5 * BAR.soberPerMinute + DRINKS.shot.strength);
    expect(afterSip({ level: 99, at: 0 }, DRINKS.shot, 0).level).toBe(BAR.passOutAt);
  });

  it('water sobers you up a little', () => {
    expect(afterSip({ level: 40, at: 0 }, DRINKS.water, 0).level).toBeLessThan(40);
    expect(afterSip(SOBER, DRINKS.water, 0).level).toBe(0);
  });

  it('names the stages and slows walking as you get drunker', () => {
    expect([0, 20, 50, 90].map(drunkStage)).toEqual(['sober', 'tipsy', 'drunk', 'wasted']);
    expect(walkSpeedFactor(0)).toBe(1);
    expect(walkSpeedFactor(BAR.passOutAt)).toBeCloseTo(BAR.minSpeed);
    expect(walkSpeedFactor(50)).toBeLessThan(1);
  });

  it('prices every drink in whole cash and finishes in at least one sip', () => {
    for (const d of Object.values(DRINKS)) {
      expect(Number.isInteger(d.price) && d.price > 0).toBe(true);
      expect(d.sips).toBeGreaterThanOrEqual(1);
    }
  });
});
