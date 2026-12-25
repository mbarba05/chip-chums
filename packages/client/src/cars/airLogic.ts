/** The sums behind drawing aircraft: where one was a moment ago, and how the haze thins up high. */

/** Where something was at `t`, between the two places it was seen either side. (Drops the past.) */
export function lerpMove<T extends { t: number; x: number; y: number; z: number }>(
  trail: T[],
  t: number,
): T {
  while (trail.length > 2 && trail[1]!.t <= t) trail.shift();
  const [a, b] = trail as [T, T | undefined];
  if (!b || t <= a.t) return a;
  const k = Math.min(1, (t - a.t) / (b.t - a.t));
  const out = { ...a } as T & Record<string, unknown>;
  for (const key of Object.keys(a)) {
    const from = a[key as keyof T];
    const to = b[key as keyof T];
    if (typeof from !== 'number' || typeof to !== 'number') continue;
    let by = to - from;
    // Round the short way.
    if (key === 'rotY') by = Math.atan2(Math.sin(by), Math.cos(by));
    (out as Record<string, unknown>)[key] = from + by * k;
  }
  return out;
}

/** How far up in the clear air you are: 0 down among the houses, 1 well over the roofs. */
export function clearAir(height: number): number {
  const k = Math.min(1, Math.max(0, (height - 5) / 45));
  return k * k * (3 - 2 * k);
}

/**
 * How far below eye level to stand the far-off city (`radius` away), so that its feet are
 * where the ground disappears into the haze rather than hanging in the air above it.
 */
export const horizonDip = (eye: number, hazeFar: number, clear: number, radius: number) =>
  (Math.max(0, eye) / hazeFar) * radius * clear;

/** How far off the haze starts and ends, that far up. */
export const haze = (near: number, far: number, clear: number) => ({
  near: near + (170 - near) * clear,
  far: far + (560 - far) * clear,
});
