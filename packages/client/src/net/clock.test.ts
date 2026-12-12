import { describe, expect, it } from 'vitest';
import { ServerClock } from './clock';

describe('ServerClock', () => {
  it('assumes no offset before any sample', () => {
    const clock = new ServerClock(() => 1000);
    expect(clock.now()).toBe(1000);
  });

  it('estimates the offset from a ping round trip', () => {
    let local = 10_000;
    const clock = new ServerClock(() => local);
    // Server is 5000ms ahead; 100ms round trip, symmetric.
    clock.addSample(10_000, 15_050, 10_100);
    local = 10_100;
    expect(clock.now()).toBe(15_100);
  });

  it('trusts the sample with the shortest round trip', () => {
    const clock = new ServerClock(() => 0);
    clock.addSample(0, 5050, 100); // rtt 100 → offset 5000
    clock.addSample(0, 9000, 2000); // slow, skewed sample → offset 8000
    expect(clock.now()).toBe(5000);
  });

  it('counts down whole seconds to a server timestamp', () => {
    const clock = new ServerClock(() => 0);
    expect(clock.secondsUntil(2500)).toBe(3);
    expect(clock.secondsUntil(-10)).toBe(0);
    expect(clock.secondsUntil(null)).toBeNull();
  });
});
