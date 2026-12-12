/**
 * Estimates the server's clock so countdowns (turn timers, "next hand in 3s")
 * match what the server enforces, even if the player's PC clock is wrong.
 *
 * Classic NTP-style estimate: send a ping at local time t0, the server replies
 * with its time S, the pong arrives at t1. Assuming the trip is symmetric, the
 * server clock read S at local time (t0 + t1) / 2. The sample with the
 * shortest round trip is the most trustworthy, so that one wins.
 */
export class ServerClock {
  private samples: Array<{ rtt: number; offset: number }> = [];
  private offset = 0;

  constructor(
    private readonly localNow: () => number = Date.now,
    private readonly maxSamples = 8,
  ) {}

  addSample(sentAt: number, serverTime: number, receivedAt: number): void {
    const rtt = Math.max(0, receivedAt - sentAt);
    this.samples.push({ rtt, offset: serverTime - (sentAt + rtt / 2) });
    if (this.samples.length > this.maxSamples) this.samples.shift();
    this.offset = this.samples.reduce((best, s) => (s.rtt < best.rtt ? s : best)).offset;
  }

  /** Current server time in ms. */
  now(): number {
    return this.localNow() + this.offset;
  }

  /** Whole seconds left until a server timestamp (never negative). */
  secondsUntil(serverTime: number | null | undefined): number | null {
    if (serverTime === null || serverTime === undefined) return null;
    return Math.max(0, Math.ceil((serverTime - this.now()) / 1000));
  }
}
