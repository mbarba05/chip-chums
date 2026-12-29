import { describe, expect, it } from 'vitest';
import { Wake } from './wake';

describe('a boat’s wake', () => {
  it('is laid as it goes, and fades away', () => {
    const wake = new Wake();
    for (let i = 0; i < 20; i++) wake.trail('boat-1', 0, i, 0, 2, 12);
    wake.update(0.1);
    expect(wake.count).toBe(38);
    wake.update(5);
    expect(wake.count).toBe(0);
  });

  it('isn’t left by a boat that’s only drifting', () => {
    const wake = new Wake();
    for (let i = 0; i < 20; i++) wake.trail('boat-1', 0, i, 0, 2, 0.5);
    wake.update(0.1);
    expect(wake.count).toBe(0);
  });
});
