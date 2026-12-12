import { describe, expect, it } from 'vitest';
import { cardToString } from './cards';
import { createCommitment, deckFromSeed, sha256Hex, verifyCommitment } from './fairness';

describe('sha256Hex', () => {
  it('matches the standard test vectors', async () => {
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(await sha256Hex('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });
});

describe('commit-reveal', () => {
  const seed = 'f3a9c1e07b2d4c58a1e6d0b9c7f24e13';

  it('verifies the revealed seed against its commitment', async () => {
    const commitment = await createCommitment(seed);
    expect(commitment).toMatch(/^[0-9a-f]{64}$/);
    expect(await verifyCommitment(seed, commitment)).toBe(true);
    expect(await verifyCommitment(seed, commitment.toUpperCase())).toBe(true);
  });

  it('rejects a seed that was swapped after committing', async () => {
    const commitment = await createCommitment(seed);
    expect(await verifyCommitment(seed + '0', commitment)).toBe(false);
  });
});

describe('deckFromSeed', () => {
  it('deals a full, valid deck', () => {
    const deck = deckFromSeed('any seed');
    expect(new Set(deck.map(cardToString)).size).toBe(52);
  });

  it('lets anyone rebuild the exact deal from the revealed seed', () => {
    const dealt = deckFromSeed('hand-1001').slice(0, 9).map(cardToString);
    const rebuilt = deckFromSeed('hand-1001').slice(0, 9).map(cardToString);
    expect(rebuilt).toEqual(dealt);
  });

  it('gives different decks for different seeds', () => {
    expect(deckFromSeed('hand-1').map(cardToString)).not.toEqual(
      deckFromSeed('hand-2').map(cardToString),
    );
  });
});
