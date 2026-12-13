import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SOUND,
  HEARING_RANGE,
  distanceGain,
  loadSettings,
  parseSettings,
  saveSettings,
} from './soundLogic';

describe('sound settings', () => {
  it('falls back to the defaults for missing or broken saves', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SOUND);
    expect(parseSettings('not json')).toEqual(DEFAULT_SOUND);
    expect(parseSettings('{"master":2,"effects":-1,"ambience":"loud","muted":"yes"}')).toEqual({
      master: 1,
      effects: 0,
      ambience: DEFAULT_SOUND.ambience,
      muted: false,
    });
  });

  it('saves and loads', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    saveSettings({ master: 0.3, effects: 0.6, ambience: 0, muted: true }, storage);
    expect(loadSettings(storage)).toEqual({ master: 0.3, effects: 0.6, ambience: 0, muted: true });
  });

  it('plays nearby sounds loud, far ones faint, and other floors muffled', () => {
    const ear = { x: 0, z: 0, level: 0 };
    expect(distanceGain(undefined, ear)).toBe(1);
    expect(distanceGain({ x: 2, z: 0 }, ear)).toBe(1);
    const mid = distanceGain({ x: 12, z: 0 }, ear);
    expect(mid).toBeGreaterThan(0.1);
    expect(mid).toBeLessThan(0.7);
    expect(distanceGain({ x: HEARING_RANGE + 1, z: 0 }, ear)).toBe(0);
    expect(distanceGain({ x: 2, z: 0, level: 1 }, ear)).toBe(0.25);
  });
});
