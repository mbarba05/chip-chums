/**
 * Time trials at Chip Speedway: you on your own against the clock, for as many laps as you
 * like. There's no grid and no countdown: a lap starts and ends as you cross the line. The
 * server times you (what counts for medals); the client runs the same clock to show, and
 * to record your lap for its ghost.
 */
import { BOOST, CHECKPOINT_REACH, type RaceTrack, type TrackId } from './speedway';

/** Bronze, silver and gold, worst first; 0 is none of them. */
export type Medal = 0 | 1 | 2 | 3;
export const MEDALS = ['', '🥉', '🥈', '🥇'] as const;

/** Your best on a track: the time, and the best medal (it may be from another car). */
export interface TrialBest {
  ms: number;
  medal: Medal;
}
export type TrialBests = Partial<Record<TrackId, TrialBest>>;

/**
 * About the best lap there is (seconds) in a car whose boosted top speed is v: base + run / v.
 * Measured by driving every track in every kind of car: the corners take a fast car nearly as
 * long as a slow one.
 */
const BEST_LAP: Record<TrackId, { base: number; run: number }> = {
  oval: { base: 2.83, run: 73.8 },
  dirt: { base: 1, run: 172 },
  ridge: { base: 1.85, run: 431.6 },
  pretzel: { base: 3.44, run: 70 },
};
/** Bronze, silver and gold: this many times the best lap. */
const MEDAL_PACE = [1.4, 1.22, 1.1] as const;

/** The times to beat (ms) for bronze, silver and gold, in this car. */
export function trialGoals(track: TrackId, car: { maxSpeed: number }): [number, number, number] {
  const { base, run } = BEST_LAP[track];
  const best = base + run / (car.maxSpeed * BOOST);
  // To a tenth of a second, as they're shown.
  const goal = (pace: number) => Math.round(best * pace * 10) * 100;
  return [goal(MEDAL_PACE[0]), goal(MEDAL_PACE[1]), goal(MEDAL_PACE[2])];
}

export function medalFor(ms: number, goals: readonly [number, number, number]): Medal {
  return ms <= goals[2] ? 3 : ms <= goals[1] ? 2 : ms <= goals[0] ? 1 : 0;
}

/** This near the line (m along the track), either side, a car can be crossing it. */
const LINE_REACH = 30;

/** Times laps from where a car is, every so often. */
export class TrialClock {
  /** When this lap started, or null before the first time over the line. */
  startedAt: number | null = null;
  private checkpoint = 0;
  private last: { along: number; at: number } | null = null;

  constructor(private readonly track: RaceTrack) {}

  /** The car's here now. Returns the lap's time (ms) if that finished one. */
  step(here: { along: number; off: number }, at: number): number | null {
    const { track, last } = this;
    const L = track.length;
    this.last = { along: here.along, at };
    const next = track.checkpoints[this.checkpoint];
    if (
      next !== undefined &&
      here.off <= track.width / 2 + 3 &&
      Math.abs(here.along - next) <= CHECKPOINT_REACH
    )
      this.checkpoint++;
    if (!last) return null;
    if (last.along < LINE_REACH && here.along > L - LINE_REACH) {
      // Back over the line the wrong way: that lap's off.
      this.startedAt = null;
      return null;
    }
    if (last.along <= L - LINE_REACH || here.along >= LINE_REACH) return null;
    // Over the line, somewhere between then and now.
    const before = L - last.along;
    const crossed = last.at + ((at - last.at) * before) / (before + here.along || 1);
    // (Missed a checkpoint: it doesn't count, but the next one's begun.)
    const whole = this.checkpoint >= track.checkpoints.length;
    const ms = whole && this.startedAt !== null ? crossed - this.startedAt : null;
    this.startedAt = crossed;
    this.checkpoint = 0;
    return ms;
  }
}
