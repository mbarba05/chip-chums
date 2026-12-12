/**
 * Snapshot interpolation for other players.
 *
 * The server sends positions 15 times a second. Drawing them as they arrive
 * would look jerky, so each remote player is drawn slightly in the past
 * (INTERP_DELAY) and smoothly blended between the two snapshots around that
 * moment. This is the standard technique used by most online action games.
 */
export const INTERP_DELAY_MS = 120;

export interface Snapshot {
  t: number;
  x: number;
  z: number;
  rotY: number;
}

export interface Pose {
  x: number;
  z: number;
  rotY: number;
  /** Ground speed in units per second, for the walk animation. */
  speed: number;
}

/** Blend between angles the short way round. */
export function lerpAngle(a: number, b: number, t: number): number {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * t;
}

export class SnapshotBuffer {
  private readonly snaps: Snapshot[] = [];

  constructor(private readonly maxSnaps = 32) {}

  push(s: Snapshot): void {
    // Ignore out-of-order snapshots.
    const last = this.snaps[this.snaps.length - 1];
    if (last && s.t <= last.t) return;
    this.snaps.push(s);
    if (this.snaps.length > this.maxSnaps) this.snaps.shift();
  }

  /** Reset to a single known position (e.g. after a teleport or sitting down). */
  reset(s: Snapshot): void {
    this.snaps.length = 0;
    this.snaps.push(s);
  }

  /** Pose at render time `now`, drawn INTERP_DELAY_MS in the past. */
  sample(now: number, delay = INTERP_DELAY_MS): Pose | undefined {
    const t = now - delay;
    const snaps = this.snaps;
    if (snaps.length === 0) return undefined;
    const first = snaps[0]!;
    if (t <= first.t || snaps.length === 1) return { ...pick(first), speed: 0 };

    for (let i = snaps.length - 1; i > 0; i--) {
      const a = snaps[i - 1]!;
      const b = snaps[i]!;
      if (t >= a.t) {
        const span = b.t - a.t;
        const k = Math.min(1, (t - a.t) / span);
        const moving = k < 1 && t <= b.t;
        const speed = moving ? Math.hypot(b.x - a.x, b.z - a.z) / (span / 1000) : 0;
        // Drop history we no longer need.
        if (i > 1) snaps.splice(0, i - 1);
        return {
          x: a.x + (b.x - a.x) * k,
          z: a.z + (b.z - a.z) * k,
          rotY: lerpAngle(a.rotY, b.rotY, k),
          speed,
        };
      }
    }
    return { ...pick(first), speed: 0 };
  }
}

const pick = (s: Snapshot) => ({ x: s.x, z: s.z, rotY: s.rotY });
