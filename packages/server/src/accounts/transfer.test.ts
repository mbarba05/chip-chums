import { describe, expect, it } from 'vitest';
import { MAX_FAILURES, TRANSFER_TTL_MS, TransferCodes, normalizeCode } from './transfer';

describe('transfer codes', () => {
  it('issues readable codes that work exactly once', () => {
    const codes = new TransferCodes();
    const { code, expiresAt } = codes.issue('acct-1', 1000);
    expect(code).toMatch(/^CHIP-[2-9A-HJKMNP-Z]{6}$/);
    expect(expiresAt).toBe(1000 + TRANSFER_TTL_MS);
    expect(codes.redeem(code, 2000)).toEqual({ accountId: 'acct-1' });
    expect(codes.redeem(code, 2000)).toHaveProperty('error');
  });

  it('accepts sloppy typing', () => {
    expect(normalizeCode(' chip-7kq2xm ')).toBe('CHIP-7KQ2XM');
    expect(normalizeCode('7KQ 2XM')).toBe('CHIP-7KQ2XM');
    expect(normalizeCode('CHIP-7KQ2X')).toBeNull();
    expect(normalizeCode('CHIP-OOOOOO')).toBeNull(); // O isn't in the alphabet
  });

  it('expires after 10 minutes', () => {
    const codes = new TransferCodes();
    const { code } = codes.issue('a', 0);
    expect(codes.redeem(code, TRANSFER_TTL_MS)).toHaveProperty('error');
  });

  it('keeps one live code per account', () => {
    const codes = new TransferCodes();
    const first = codes.issue('a', 0).code;
    const second = codes.issue('a', 1).code;
    expect(codes.redeem(first, 2)).toHaveProperty('error');
    expect(codes.redeem(second, 2)).toEqual({ accountId: 'a' });
  });

  it('stops checking after too many wrong guesses in a minute', () => {
    const codes = new TransferCodes();
    const { code } = codes.issue('a', 0);
    for (let i = 0; i < MAX_FAILURES; i++) codes.redeem('CHIP-222222', 10);
    expect(codes.redeem(code, 20)).toEqual({ error: expect.stringContaining('Too many') });
    expect(codes.redeem(code, 61_000)).toEqual({ accountId: 'a' });
  });
});
