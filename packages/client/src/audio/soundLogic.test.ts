import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SOUND,
  HEARING_RANGE,
  distanceGain,
  loadSettings,
  parseSettings,
  saveSettings,
  midiHz,
  musicBar,
  nearestTv,
  tvGain,
  TV_RANGE,
} from './soundLogic';

describe('sound settings', () => {
  it('falls back to the defaults for missing or broken saves', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SOUND);
    expect(parseSettings('not json')).toEqual(DEFAULT_SOUND);
    expect(parseSettings('{"master":2,"effects":-1,"ambience":"loud","muted":"yes"}')).toEqual({
      master: 1,
      effects: 0,
      music: DEFAULT_SOUND.music,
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
    saveSettings({ master: 0.3, effects: 0.6, music: 0.2, ambience: 0, muted: true }, storage);
    expect(loadSettings(storage)).toEqual({
      master: 0.3,
      effects: 0.6,
      music: 0.2,
      ambience: 0,
      muted: true,
    });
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

describe('the lounge tune', () => {
  it('walks the bass from each root toward the next chord', () => {
    for (let bar = 0; bar < 8; bar++) {
      const { chord, bass } = musicBar(bar);
      expect(bass[0]).toBe(chord[0]);
      expect(bass).toHaveLength(4);
      const next = musicBar(bar + 1).chord[0]!;
      expect(Math.abs(bass[3]! - next)).toBe(1); // a half step away
    }
    expect(musicBar(4)).toEqual(musicBar(0));
  });

  it('turns notes into pitches', () => {
    expect(midiHz(69)).toBe(440);
    expect(midiHz(57)).toBeCloseTo(220, 6);
  });
});

describe('nearestTv', () => {
  const tvs = [
    { x: 0, z: 0 },
    { x: 5, z: 0 },
    { x: 1, z: 0, level: 1 },
  ];
  it('picks the closest TV on your floor, if it is in earshot', () => {
    expect(nearestTv(tvs, { x: 4, z: 0 })).toBe(1);
    expect(nearestTv(tvs, { x: 1, z: 0, level: 1 })).toBe(2);
    expect(nearestTv(tvs, { x: 40, z: 0 })).toBe(-1);
  });
});

describe('tvGain', () => {
  const tv = { x: 0, z: 0, level: 0 };
  it('is loud up close, gone a few steps away, and silent from another floor', () => {
    expect(tvGain(tv, { x: 1, z: 1, level: 0 })).toBe(1);
    expect(tvGain(tv, { x: 7, z: 0, level: 0 })).toBeGreaterThan(0);
    expect(tvGain(tv, { x: 7, z: 0, level: 0 })).toBeLessThan(0.5);
    expect(tvGain(tv, { x: TV_RANGE, z: 0, level: 0 })).toBe(0);
    expect(tvGain(tv, { x: 1, z: 0, level: 1 })).toBe(0);
  });
});
