import { describe, expect, it } from 'vitest';
import { wrapText } from './bubble';

const measure = (s: string) => s.length * 10; // 10px per character

describe('wrapText', () => {
  it('keeps short text on one line', () => {
    expect(wrapText(measure, 'nice hand!', 200)).toEqual(['nice hand!']);
  });

  it('wraps at word boundaries', () => {
    expect(wrapText(measure, 'all in on the river again', 120)).toEqual([
      'all in on',
      'the river',
      'again',
    ]);
  });

  it('caps the number of lines with an ellipsis', () => {
    const lines = wrapText(measure, 'one two three four five six seven eight', 100, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1]!.endsWith('…')).toBe(true);
  });

  it('keeps a single very long word instead of looping forever', () => {
    expect(wrapText(measure, 'supercalifragilistic', 50)).toEqual(['supercalifragilistic']);
  });
});
