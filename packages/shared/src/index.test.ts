import { describe, expect, it } from 'vitest';
import { GAME_NAME, PROTOCOL_VERSION } from './index';

describe('shared package', () => {
  it('exposes the game name', () => {
    expect(GAME_NAME).toBe('Chip Chums');
  });

  it('uses a positive integer protocol version', () => {
    expect(Number.isInteger(PROTOCOL_VERSION)).toBe(true);
    expect(PROTOCOL_VERSION).toBeGreaterThan(0);
  });
});
