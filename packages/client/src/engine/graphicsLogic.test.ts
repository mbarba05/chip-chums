import { describe, expect, it } from 'vitest';
import { DETAIL, parseGraphics, pixelRatio } from './graphicsLogic';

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
  });
});
