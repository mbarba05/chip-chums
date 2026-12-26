import { weatherAt, type Weather } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { daylight } from './daylight';

const at = (hour: number, weather: Weather = 'clear') =>
  daylight(hour, weatherAt(0, { shift: 0, weather }));
const bright = (d: ReturnType<typeof at>) => d.sunPower + d.skyPower;

describe('daylight', () => {
  it('is brightest by day, but never pitch dark', () => {
    expect(bright(at(12))).toBeGreaterThan(bright(at(23)) * 1.7);
    for (let h = 0; h < 24; h += 0.5)
      for (const w of ['clear', 'storm', 'fog'] as const)
        expect(bright(at(h, w))).toBeGreaterThan(0.6);
  });

  it('has the lamps on at night and in storms, not at noon', () => {
    expect(at(23).lamps).toBe(1);
    expect(at(3).lamps).toBe(1);
    expect(at(12).lamps).toBe(0);
    expect(at(12, 'storm').lamps).toBeGreaterThan(0.5);
  });

  it('changes smoothly all round the clock', () => {
    for (let h = 0; h < 24; h += 0.02) {
      const a = at(h);
      const b = at((h + 0.02) % 24);
      for (const k of ['sunPower', 'skyPower', 'lamps', 'night', 'sunset'] as const)
        expect(Math.abs(a[k] - b[k]), `${k} at ${h.toFixed(2)}`).toBeLessThan(0.12);
      for (const k of ['haze', 'zenith', 'horizon'] as const)
        expect(Math.abs(a[k].r - b[k].r) + Math.abs(a[k].b - b[k].b)).toBeLessThan(0.05);
      // Shadows may only swing round while nothing's casting any.
      if (a.toward.angleTo(b.toward) > 0.1)
        expect(Math.min(a.sunPower, b.sunPower)).toBeLessThan(0.1);
      expect(a.toward.y).toBeGreaterThan(0.2);
    }
  });

  it('grays over, and closes in, in bad weather', () => {
    expect(at(12, 'storm').sunPower).toBeLessThan(at(12).sunPower / 3);
    expect(at(12, 'fog').clear).toBeLessThan(0.5);
    expect(at(12).clear).toBe(1);
  });

  it('only hides the sky in real fog, which shows up at night too', () => {
    expect(at(12, 'fog').mist).toBe(1);
    for (const w of ['clear', 'cloudy', 'rain', 'storm'] as const) expect(at(12, w).mist).toBe(0);
    expect(at(23, 'fog').haze.g).toBeGreaterThan(at(23).haze.g * 2);
  });
});
