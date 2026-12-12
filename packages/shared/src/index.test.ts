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

describe('public API', () => {
  it('exposes every game module through the package entry point', async () => {
    const api = await import('./index');
    expect(typeof api.createDeck).toBe('function');
    expect(typeof api.evaluateHand).toBe('function');
    expect(typeof api.holdem.startHand).toBe('function');
    expect(typeof api.blackjack.startRound).toBe('function');
    expect(typeof api.roulette.spinWheel).toBe('function');
    expect(typeof api.slots.playSlots).toBe('function');
  });
});
