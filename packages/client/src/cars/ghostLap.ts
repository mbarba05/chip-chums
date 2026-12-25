/**
 * Your best time-trial laps, kept to race against: where the car was, ten times a second.
 * They stay in this browser (the server only keeps the times).
 */
import { CAR_MODELS, TRACK_IDS, type CarModelId, type TrackId } from '@chip-chums/shared';

export interface GhostLap {
  ms: number;
  model: CarModelId;
  /** x, z and rotY, over and over: one of each every GHOST_STEP_MS. */
  path: number[];
}

export const GHOST_STEP_MS = 100;
/** A lap longer than this isn't worth keeping (ms). */
const LONGEST_MS = 180_000;

const keyOf = (track: TrackId) => `chipChums.ghost.${track}`;

export function loadGhost(
  track: TrackId,
  storage: Pick<Storage, 'getItem'> = localStorage,
): GhostLap | null {
  try {
    const g = JSON.parse(storage.getItem(keyOf(track)) ?? 'null') as GhostLap | null;
    const fine =
      g &&
      TRACK_IDS.includes(track) &&
      Number.isFinite(g.ms) &&
      g.model in CAR_MODELS &&
      Array.isArray(g.path) &&
      g.path.length >= 6 &&
      g.path.every(Number.isFinite);
    return fine ? g : null;
  } catch {
    return null;
  }
}

export function saveGhost(
  track: TrackId,
  ghost: GhostLap,
  storage: Pick<Storage, 'setItem'> = localStorage,
): void {
  try {
    storage.setItem(keyOf(track), JSON.stringify(ghost));
  } catch {
    // No room, or not allowed: no ghost next time.
  }
}

/** Where the ghost is, this far into its lap (ms). */
export function ghostAt({ path }: GhostLap, ms: number): { x: number; z: number; rotY: number } {
  const last = path.length / 3 - 1;
  const at = Math.max(0, Math.min(last, ms / GHOST_STEP_MS));
  const i = Math.min(last - 1, Math.floor(at));
  const t = at - i;
  const [x, z, r, x2, z2, r2] = path.slice(i * 3, i * 3 + 6) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const turn = Math.atan2(Math.sin(r2 - r), Math.cos(r2 - r));
  return { x: x + (x2 - x) * t, z: z + (z2 - z) * t, rotY: r + turn * t };
}

/** Writes down a lap as it's driven. */
export class LapRecorder {
  private path: number[] = [];

  /** `ms` into the lap, the car's here. */
  add(ms: number, pose: { x: number; z: number; rotY: number }): void {
    if (ms > LONGEST_MS) return;
    // (A slow frame can cover a few steps: fill them all.)
    while ((this.path.length / 3) * GHOST_STEP_MS <= ms)
      this.path.push(...[pose.x, pose.z, pose.rotY].map((n) => Math.round(n * 100) / 100));
  }

  /** The lap's done: here it is, and a clean page for the next. */
  finish(ms: number, model: CarModelId): GhostLap | null {
    const { path } = this;
    this.path = [];
    return ms <= LONGEST_MS && path.length >= 6 ? { ms, model, path } : null;
  }
}
