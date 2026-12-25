import { describe, expect, it } from 'vitest';
import { DETAIL, Sharpness, SlowWatch, parseGraphics, pixelRatio } from './graphicsLogic';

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

describe('trading sharpness for speed', () => {
  /** Run for `seconds`, at however many frames a second it manages at each sharpness. */
  const run = (s: Sharpness, seconds: number, fps: (scale: number) => number) => {
    const seen = [s.scale];
    for (let t = 0; t < seconds * 1000;) {
      const ms = 1000 / fps(s.scale);
      t += ms;
      if (s.add(ms)) seen.push(s.scale);
    }
    return seen;
  };

  it('leaves a smooth game alone', () => {
    expect(run(new Sharpness(), 120, () => 60)).toEqual([1]);
  });

  it('draws fewer pixels while that helps, and no fewer than it needs to', () => {
    expect(run(new Sharpness(), 60, (k) => 20 / k ** 2)).toEqual([1, 0.8, 0.65]);
    expect(run(new Sharpness(), 60, (k) => 30 / k ** 2)).toEqual([1, 0.8]);
  });

  it('puts the sharpness back if it was no help, and tries again only much later', () => {
    const s = new Sharpness();
    expect(run(s, 120, () => 20)).toEqual([1, 0.8, 1]);
    expect(run(s, 120, () => 20)).toEqual([1, 0.8, 1]);
  });

  it('does not count time away, and starts over when asked', () => {
    const s = new Sharpness();
    for (let i = 0; i < 20; i++) expect(s.add(60_000)).toBe(false);
    run(s, 60, (k) => 20 / k ** 2);
    s.reset();
    expect(s.scale).toBe(1);
  });
});
