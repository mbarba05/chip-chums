import { describe, expect, it } from 'vitest';
import { DETAIL, SlowWatch, parseGraphics, pixelRatio } from './graphicsLogic';

describe('graphics settings', () => {
  it('remembers a valid choice and falls back to high', () => {
    expect(parseGraphics('low')).toBe('low');
    expect(parseGraphics('cartoon')).toBe('cartoon');
    expect(parseGraphics('real')).toBe('high'); // what older versions saved for the new look
    expect(parseGraphics('nonsense')).toBe('high');
    expect(parseGraphics(null)).toBe('high');
  });

  it('draws fewer pixels on low, whatever the screen', () => {
    for (const device of [1, 1.5, 2, 3])
      expect(pixelRatio('low', device)).toBeLessThan(pixelRatio('high', device));
    expect(pixelRatio('high', 3)).toBe(2);
    expect(pixelRatio('cartoon', 1.5)).toBe(1.5);
  });

  it('never spends more on low than on high', () => {
    for (const key of ['roomLamps', 'streetLamps', 'samples', 'shadowSize'] as const)
      expect(DETAIL.low[key]).toBeLessThan(DETAIL.high[key]);
    for (const key of ['glow', 'contactShadows', 'fur'] as const)
      expect(DETAIL.low[key]).toBe(false);
  });
});

describe('noticing the game is slow', () => {
  /** Run at `fps` for `seconds`; did it ever say "too slow"? */
  const run = (watch: SlowWatch, fps: number, seconds: number) => {
    let slow = false;
    for (let i = 0; i < fps * seconds; i++) slow = watch.add(1000 / fps) || slow;
    return slow;
  };

  it('speaks up when it stays slow, but not right away', () => {
    const watch = new SlowWatch();
    expect(run(watch, 20, 14)).toBe(false);
    expect(run(watch, 20, 3)).toBe(true);
  });

  it('is happy at 30 and up (some screens are capped there)', () => {
    expect(run(new SlowWatch(), 30, 60)).toBe(false);
    expect(run(new SlowWatch(), 60, 60)).toBe(false);
  });

  it('puts up with a slow moment', () => {
    const watch = new SlowWatch();
    run(watch, 60, 6);
    expect(run(watch, 15, 2)).toBe(false);
    expect(run(watch, 60, 30)).toBe(false);
  });

  it('starts over after the tab was hidden', () => {
    const watch = new SlowWatch();
    run(watch, 20, 14);
    expect(watch.add(60_000)).toBe(false);
    expect(run(watch, 20, 14)).toBe(false);
  });
});
