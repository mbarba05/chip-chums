/**
 * Token bucket rate limiter.
 *
 * The bucket holds up to `burst` tokens and refills at `perSecond`. Each
 * message costs one token. Short bursts (opening a menu, placing several
 * bets) are fine, but a sustained flood runs the bucket dry.
 */
export class TokenBucket {
  private tokens: number;
  private last: number;

  constructor(
    private readonly burst: number,
    private readonly perSecond: number,
    now: number,
  ) {
    this.tokens = burst;
    this.last = now;
  }

  /** Spend one token if available. */
  take(now: number): boolean {
    const elapsed = Math.max(0, now - this.last) / 1000;
    this.tokens = Math.min(this.burst, this.tokens + elapsed * this.perSecond);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}
