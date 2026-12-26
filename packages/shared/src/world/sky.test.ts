import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  NATURAL_SKY,
  SPELL_MS,
  WEATHERS,
  clockText,
  hourAt,
  lastFlash,
  shiftTo,
  sunAt,
  weatherAt,
} from './sky';

const T = 1_790_000_000_000;

describe('the time of day', () => {
  it('goes round once a day', () => {
    expect(hourAt(T + DAY_MS)).toBeCloseTo(hourAt(T));
    expect((hourAt(T + DAY_MS / 24) - hourAt(T) + 24) % 24).toBeCloseTo(1);
  });

  it('can be wound on to any hour, always forwards', () => {
    for (const hour of [0, 5.5, 12, 18, 23.9]) {
      const shift = shiftTo(T, hour);
      expect(shift).toBeGreaterThanOrEqual(0);
      expect(shift).toBeLessThan(DAY_MS);
      expect(hourAt(T, { ...NATURAL_SKY, shift })).toBeCloseTo(hour);
    }
  });

  it('reads like a clock', () => {
    expect([0, 0.1, 9.99, 12, 19.75, 23.99].map(clockText)).toEqual([
      '12:00 AM',
      '12:05 AM',
      '9:55 AM',
      '12:00 PM',
      '7:45 PM',
      '11:55 PM',
    ]);
  });

  it('has the sun up by day, the moon by night, and never a jump', () => {
    for (let h = 0; h < 24; h += 0.25) {
      const day = h > 6 && h < 20;
      if (h !== 6 && h !== 20) {
        expect(sunAt(h).y > 0).toBe(day);
        expect(sunAt(h, true).y > 0).toBe(!day);
      }
      for (const moon of [false, true]) {
        const a = sunAt(h, moon);
        const b = sunAt((h + 0.05) % 24, moon);
        expect(Math.hypot(a.x, a.y, a.z)).toBeCloseTo(1);
        expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.05);
      }
    }
    // Up in the east, down in the west.
    expect(sunAt(7).x).toBeGreaterThan(0.5);
    expect(sunAt(19).x).toBeLessThan(-0.5);
  });
});

describe('the weather', () => {
  const spells = Array.from({ length: 400 }, (_, i) => T + i * SPELL_MS);

  it('has some of everything, but is mostly dry', () => {
    const seen = spells.map((t) => weatherAt(t).weather);
    for (const w of WEATHERS) expect(seen).toContain(w);
    const wet = seen.filter((w) => w === 'rain' || w === 'storm').length;
    expect(wet / seen.length).toBeGreaterThan(0.15);
    expect(wet / seen.length).toBeLessThan(0.45);
  });

  it('turns slowly, never all at once', () => {
    for (let t = T; t < T + SPELL_MS * 30; t += 1000) {
      const a = weatherAt(t);
      const b = weatherAt(t + 1000);
      for (const k of ['clouds', 'rain', 'fog', 'wet'] as const) {
        expect(Math.abs(a[k] - b[k])).toBeLessThan(0.05);
        expect(a[k]).toBeGreaterThanOrEqual(0);
        expect(a[k]).toBeLessThanOrEqual(1);
      }
    }
  });

  it('only has lightning in storms, now and then', () => {
    const flashes = (weather: 'storm' | 'rain') => {
      const at = new Set<number>();
      for (let t = T; t < T + 120_000; t += 200) {
        const f = lastFlash(t, { shift: 0, weather });
        if (f) at.add(f.at);
        if (f) expect(f.at).toBeLessThanOrEqual(t);
      }
      return at.size;
    };
    expect(flashes('rain')).toBe(0);
    expect(flashes('storm')).toBeGreaterThan(4);
    expect(flashes('storm')).toBeLessThan(17);
  });
});
