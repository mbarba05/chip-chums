/**
 * Chip Downs: horse races on the clock, bet on at the race book.
 *
 * Races run back to back, whether anyone bets or not, like a real track:
 * race n opens for bets at n × RACE_CYCLE_MS, the horses go at BETTING_MS
 * into it, and cross the line RUN_MS later. Because the schedule is the
 * clock, the TVs and everyone's screens agree on which race is on.
 *
 * Each race's field (six runners and their odds) comes from the race number
 * alone, so it's public before betting. Which horse wins, and the order the
 * rest come in, comes from a secret seed committed in advance and revealed as
 * the gates open; every screen draws the same race from it.
 *
 * Odds: each runner has a chance to win, and pays back about 94% of what
 * a fair price would (rounded down), so the book keeps a little in the long
 * run, like every other game here.
 */
import { createRng, type Rng } from '../core/rng';

export const RACE_CYCLE_MS = 75_000;
/** Bets are open for this long at the start of each race's slot. */
export const BETTING_MS = 45_000;
/** The gates open, and the race runs about this long (the winner's time). */
export const RUN_MS = 18_000;
/** The last horse is home by this long after the gates open. */
export const RACE_OVER_MS = RUN_MS + 3_000;
export const RUNNERS = 6;
/** What the book pays back on average, of a fair price. */
const BOOK_RETURN = 0.94;

const NAMES = [
  'Lucky Clover',
  'Hay Fever',
  'Chip Off The Block',
  'Neigh Sayer',
  'Dash Of Luck',
  'Saddle Up',
  'Mane Event',
  'Gallop Poll',
  'Biscuit Bandit',
  'High Roller',
  'Whinny Pooh',
  'Trot Of Gold',
  'Pony Express',
  'Royal Flush',
  'Oat Couture',
  'Carrot Cake',
  'Stable Genius',
  'Full House',
];
/** Silks: each runner's jockey colors. */
const SILKS = ['#e8414b', '#4b8bff', '#ffc83d', '#2fae64', '#b46bff', '#ff8a3d'];
const COATS = ['#8a5a33', '#5a3a22', '#c8955a', '#2a1c14', '#f3e9dc', '#9a9aa8', '#b5651d'];

export interface Runner {
  name: string;
  silks: string;
  coat: string;
  /** The chance to win (the field's add up to 1). */
  chance: number;
  /** A winning bet returns this many times the stake (stake included). */
  pays: number;
}

/** Which race is on at `now`, and how far into its slot we are. */
export function raceAt(now: number): { race: number; elapsed: number } {
  const race = Math.floor(now / RACE_CYCLE_MS);
  return { race, elapsed: now - race * RACE_CYCLE_MS };
}

/** When race `race`'s gates open. */
export const gatesOpenAt = (race: number) => race * RACE_CYCLE_MS + BETTING_MS;

/** The runners in race `race`, and their odds: the same for everyone, before any bet. */
export function fieldFor(race: number): Runner[] {
  const rng = createRng(`chip-downs-field-${race}`);
  const names = [...NAMES];
  const strength = Array.from({ length: RUNNERS }, () => 0.35 + rng.next());
  const total = strength.reduce((a, s) => a + s * s, 0);
  const coats = [...COATS];
  return strength.map((s, i) => {
    const name = names.splice(rng.int(names.length), 1)[0]!;
    const coat = coats.splice(rng.int(coats.length), 1)[0]!;
    const chance = (s * s) / total;
    return {
      name,
      silks: SILKS[i]!,
      coat,
      chance,
      pays: roundOdds(BOOK_RETURN / chance),
    };
  });
}

/** Odds as people read them: to the tenth when short, to the half when long; always down. */
function roundOdds(x: number): number {
  return x < 3 ? Math.floor(x * 10 + 1e-9) / 10 : Math.floor(x * 2 + 1e-9) / 2;
}

/** Pick an index by weight. */
function pick(rng: Rng, weights: readonly number[]): number {
  let roll = rng.next() * weights.reduce((a, w) => a + w, 0);
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i]!;
    if (roll < 0) return i;
  }
  return weights.length - 1;
}

export interface RaceRun {
  /** Runner indexes, first past the post first. */
  order: number[];
  /** Each runner's time to the line, in ms after the gates open. */
  times: number[];
  /** Each runner's pace through the race (relative speeds over equal stretches of time). */
  pace: number[][];
}

/**
 * How the race goes, from its seed: the winner drawn by the runners' chances,
 * then second from the rest the same way, and so on; then everyone's times
 * and how they run.
 */
export function runRace(seed: string, field: readonly Runner[]): RaceRun {
  const rng = createRng(seed);
  const left = field.map((_, i) => i);
  const order: number[] = [];
  while (left.length) {
    const i = pick(
      rng,
      left.map((r) => field[r]!.chance),
    );
    order.push(left.splice(i, 1)[0]!);
  }
  const times: number[] = new Array(field.length).fill(0);
  let t = RUN_MS;
  order.forEach((runner, place) => {
    if (place > 0) t += 150 + rng.next() * 550;
    times[runner] = Math.min(t, RACE_OVER_MS);
  });
  const pace = field.map(() => Array.from({ length: 6 }, () => 0.75 + rng.next() * 0.5));
  return { order, times, pace };
}

/**
 * How far round a runner is (0 at the gates, 1 at the line), `ms` after the
 * gates open. Each runs its own pace and reaches the line at its time.
 */
export function progress(run: RaceRun, runner: number, ms: number): number {
  const finish = run.times[runner]!;
  if (ms <= 0) return 0;
  if (ms >= finish) return 1;
  const pace = run.pace[runner]!;
  const total = pace.reduce((a, p) => a + p, 0);
  const x = (ms / finish) * pace.length;
  const whole = Math.floor(x);
  let done = 0;
  for (let i = 0; i < whole; i++) done += pace[i]!;
  done += (x - whole) * pace[whole]!;
  return done / total;
}

export interface HorseBet {
  runner: number;
  amount: number;
}

/** What a bet returns once race `run` is over (0 if its horse didn't win). */
export function settle(bet: HorseBet, field: readonly Runner[], run: RaceRun): number {
  return run.order[0] === bet.runner ? Math.floor(bet.amount * field[bet.runner]!.pays + 1e-9) : 0;
}

/** The long-run return on a bet in this field, averaged over its runners (each is near 0.94). */
export function bookReturn(field: readonly Runner[]): number {
  return field.reduce((a, r) => a + r.chance * r.pays, 0) / field.length;
}
