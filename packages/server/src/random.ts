/**
 * Secure randomness through the Web Crypto global (`crypto`), which Node 22+
 * and browsers both have. Using it instead of `node:crypto` lets the same
 * server code run in a Web Worker for offline play.
 */
import { toHex } from '@chip-chums/shared';

export function randomBytes(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

export const randomHex = (n: number): string => toHex(randomBytes(n));

/** URL-safe base64 of `n` random bytes (account tokens). */
export function randomToken(n = 32): string {
  let s = '';
  for (const b of randomBytes(n)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const randomUUID = (): string => crypto.randomUUID();

/** Uniform integer in [0, max), without modulo bias. */
export function randomInt(max: number): number {
  if (!Number.isInteger(max) || max <= 0 || max > 2 ** 32) throw new RangeError('bad max');
  const limit = 2 ** 32 - (2 ** 32 % max);
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0]! < limit) return buf[0]! % max;
  }
}
