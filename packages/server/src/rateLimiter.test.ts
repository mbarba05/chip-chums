import { describe, expect, it } from 'vitest';
import { TokenBucket } from './rateLimiter';

describe('TokenBucket', () => {
  it('allows a burst, then refuses until it refills', () => {
    const bucket = new TokenBucket(3, 1, 0);
    expect([bucket.take(0), bucket.take(0), bucket.take(0), bucket.take(0)]).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(bucket.take(500)).toBe(false);
    expect(bucket.take(1000)).toBe(true);
  });

  it('never stores more than the burst size', () => {
    const bucket = new TokenBucket(2, 10, 0);
    const results = Array.from({ length: 3 }, () => bucket.take(60_000));
    expect(results).toEqual([true, true, false]);
  });
});
