/**
 * The Chip Cup: one race on each of the speedway's tracks, straight after each other, against
 * the same rivals. Points for each finish; the most points at the end takes it.
 */
import { TRACKS, TRACK_IDS, type RaceTrack, type Rival, type TrackId } from './speedway';

/** The races, in order. */
export const CUP_ROUNDS: readonly TrackId[] = TRACK_IDS;
/** Cash to enter (back if you pull out before the first countdown). */
export const CUP_ENTRY = 100;
/** Cash for 1st, 2nd and 3rd overall. */
export const CUP_PRIZES: readonly number[] = [500, 250, 100];
/** Points for 1st, 2nd… (nothing for not finishing). */
export const CUP_POINTS: readonly number[] = [10, 8, 6, 5, 4, 3, 2, 1];
/** Between races: a look at the results, then everyone's put on the next grid for a moment (ms). */
export const CUP_BREAK_MS = 12_000;
export const CUP_GRID_MS = 4_000;

/** The racers who go round all of it. */
export const CUP_RIVALS: Rival[] = [
  { name: 'Champ Cheddar', model: 'roadster', color: '#ffc83d', speed: 20.5, lane: 4 },
  { name: 'Duchess Drift', model: 'sedan', color: '#b04bd1', speed: 20.2, lane: -4 },
  { name: 'Lucky Lou', model: 'roadster', color: '#2fae64', speed: 19.8, lane: 0 },
  { name: 'Big Biscuit', model: 'pickup', color: '#e8752e', speed: 19.4, lane: 2 },
  { name: 'Dizzy Dot', model: 'bubble', color: '#4bc4ff', speed: 19, lane: -2 },
];

const CUP_TRACKS = Object.fromEntries(
  TRACK_IDS.map((id) => [id, { ...TRACKS[id], rivals: CUP_RIVALS }]),
) as Record<TrackId, RaceTrack>;

/** A track, with whoever races on it: its own rivals, or the cup's. */
export const raceTrack = (id: TrackId, cup: boolean): RaceTrack => (cup ? CUP_TRACKS : TRACKS)[id];

export const cupPoints = (place: number | null): number =>
  place === null ? 0 : (CUP_POINTS[place - 1] ?? 0);

/** Someone's cup so far. */
export interface CupScore {
  points: number;
  /** Where they came in each race so far (null: didn't finish). */
  places: Array<number | null>;
}

/** Who's ahead (negative: `a`): most points; then whoever did better in the latest race. */
export function cupOrder(a: CupScore, b: CupScore): number {
  if (a.points !== b.points) return b.points - a.points;
  for (let i = Math.max(a.places.length, b.places.length) - 1; i >= 0; i--) {
    const d = (a.places[i] ?? 99) - (b.places[i] ?? 99);
    if (d) return d;
  }
  return 0;
}
