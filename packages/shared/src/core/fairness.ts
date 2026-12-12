/**
 * Provably fair dealing via commit–reveal.
 *
 * 1. Before a hand, the server picks a secret random seed and publishes
 *    commitment = SHA-256(seed). Players now know the deck is locked in,
 *    but can't learn anything about it.
 * 2. The deck is shuffled deterministically from the seed.
 * 3. After the hand, the server reveals the seed. Anyone can hash it to check
 *    it matches the commitment, then rebuild the deck and confirm every card
 *    that was dealt.
 *
 * The server can't change the deck mid-hand without the hash mismatching,
 * and players can't predict cards because SHA-256 can't be reversed.
 *
 * Hashing uses the Web Crypto API, available in browsers and Node 20+.
 */
import { createDeck, type Card } from './cards';
import { createRng, shuffle } from './rng';

/** Lowercase hex SHA-256 digest of a UTF-8 string. */
export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The value published before the hand. */
export function createCommitment(seed: string): Promise<string> {
  return sha256Hex(seed);
}

/** True if `seed` is the secret behind `commitment`. */
export async function verifyCommitment(seed: string, commitment: string): Promise<boolean> {
  return (await sha256Hex(seed)) === commitment.toLowerCase();
}

/** The full shuffled deck for a seed. Cards are dealt from index 0 upwards. */
export function deckFromSeed(seed: string): Card[] {
  return shuffle(createDeck(), createRng(seed));
}
