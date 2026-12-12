/**
 * Transfer codes: move an account to another device (a phone, a new browser,
 * the desktop app) without passwords.
 *
 * A signed-in player asks for a code like CHIP-7KQ2XM and types it into the
 * other device. The code works once, for 10 minutes. Only its hash is kept,
 * and failed guesses are capped server-wide, so codes can't be brute-forced:
 * 6 characters from a 31-letter alphabet is ~887 million codes, and at most
 * MAX_FAILURES guesses a minute get checked.
 *
 * Codes live in memory: a server restart forgets them, and the player just
 * asks for a new one.
 */
import { sha256HexSync } from '@chip-chums/shared';
import { randomInt } from '../random';

/** No 0/O, 1/I/L: easy to read aloud and type. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const LENGTH = 6;
export const TRANSFER_TTL_MS = 10 * 60_000;
/** Failed redeems allowed per minute, across the whole server. */
export const MAX_FAILURES = 20;

interface Pending {
  accountId: string;
  expiresAt: number;
}

/** "chip-7kq2xm", "7KQ 2XM" and "CHIP7KQ2XM" all mean CHIP-7KQ2XM. */
export function normalizeCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = raw.startsWith('CHIP') ? raw.slice(4) : raw;
  if (body.length !== LENGTH || [...body].some((c) => !ALPHABET.includes(c))) return null;
  return `CHIP-${body}`;
}

export class TransferCodes {
  /** Code hash → account. One live code per account. */
  private readonly pending = new Map<string, Pending>();
  private failures: number[] = [];

  /** Make a new code for an account, replacing any earlier one. */
  issue(accountId: string, now: number): { code: string; expiresAt: number } {
    this.sweep(now);
    for (const [hash, p] of this.pending) if (p.accountId === accountId) this.pending.delete(hash);
    let code: string;
    do {
      code =
        'CHIP-' +
        Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    } while (this.pending.has(sha256HexSync(code)));
    const expiresAt = now + TRANSFER_TTL_MS;
    this.pending.set(sha256HexSync(code), { accountId, expiresAt });
    return { code, expiresAt };
  }

  /**
   * Use a code. Returns the account id, or an error message. A code works
   * only once.
   */
  redeem(input: string, now: number): { accountId: string } | { error: string } {
    this.failures = this.failures.filter((t) => now - t < 60_000);
    if (this.failures.length >= MAX_FAILURES) {
      return { error: 'Too many wrong codes. Wait a minute and try again.' };
    }
    const code = normalizeCode(input);
    const hash = code && sha256HexSync(code);
    const found = hash ? this.pending.get(hash) : undefined;
    if (!hash || !found || found.expiresAt <= now) {
      this.failures.push(now);
      if (hash && found) this.pending.delete(hash);
      return {
        error: 'That transfer code is wrong or has expired. Get a new one on your other device.',
      };
    }
    this.pending.delete(hash);
    return { accountId: found.accountId };
  }

  private sweep(now: number): void {
    for (const [hash, p] of this.pending) if (p.expiresAt <= now) this.pending.delete(hash);
  }
}
