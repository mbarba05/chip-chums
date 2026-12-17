/**
 * Where the chairs at each table are. Shared so the client puts chairs and
 * seated avatars there, and the server can sit you in the chair nearest you.
 *
 * Chairs are spread out enough that the people in them don't overlap (about
 * 1.6 units apart or more).
 */
import type { TableLayout } from './layout';

/** A chair in the table's own space (before its position and rotation), and the point it faces. */
export interface LocalSeat {
  x: number;
  z: number;
  /** The point the chair faces (the table's center, or the dealer's side). */
  faceX: number;
  faceZ: number;
}

/** The chairs of a table of this game, in the table's own space. */
export function localSeats(game: TableLayout['game'], count: number): LocalSeat[] {
  const spread = (i: number) => (count > 1 ? i / (count - 1) : 0.5);
  const out: LocalSeat[] = [];
  for (let i = 0; i < count; i++) {
    switch (game) {
      case 'holdem': {
        // Around the oval, leaving a gap at the back for the dealer.
        const a = -Math.PI * 0.2 + spread(i) * Math.PI * 1.4;
        out.push({ x: Math.cos(a) * 3.0, z: Math.sin(a) * 2.0, faceX: 0, faceZ: 0 });
        break;
      }
      case 'blackjack': {
        // Around the curved side, facing the dealer's straight edge.
        const a = Math.PI * 0.1 + spread(i) * Math.PI * 0.8;
        out.push({ x: Math.cos(a) * 2.6, z: -0.6 + Math.sin(a) * 2.75, faceX: 0, faceZ: -0.6 });
        break;
      }
      case 'roulette': {
        // In a row along the betting layout.
        const x = -2.4 + spread(i) * 4.8;
        out.push({ x, z: 2.0, faceX: x, faceZ: 0 });
        break;
      }
      case 'slots':
        out.push({ x: 0, z: 1.3, faceX: 0, faceZ: 0 });
        break;
      case 'horses': {
        // In a row in front of the counter, looking up at the race on the wall.
        const x = -2.4 + spread(i) * 4.8;
        out.push({ x, z: 2.2, faceX: x * 0.6, faceZ: 0 });
        break;
      }
      case 'plinko':
      case 'wheel':
        // Sitting off to one side, so you don't block your own view of the wheel.
        out.push({ x: 1.7, z: 1.6, faceX: 0, faceZ: 0 });
        break;
      case 'craps': {
        // Four along the players' side (the stickman has the far side), one at each end.
        const spots = [
          { x: -4.0, z: 0.3 },
          { x: -2.4, z: 2.3 },
          { x: -0.8, z: 2.3 },
          { x: 0.8, z: 2.3 },
          { x: 2.4, z: 2.3 },
          { x: 4.0, z: 0.3 },
        ];
        const s = spots[i] ?? spots[spots.length - 1]!;
        out.push({ ...s, faceX: s.x * 0.5, faceZ: 0 });
        break;
      }
    }
  }
  return out;
}

/** Each chair of a table, in area coordinates. */
export function seatSpots(table: TableLayout): Array<{ x: number; z: number }> {
  const cos = Math.cos(table.rotY);
  const sin = Math.sin(table.rotY);
  // Same rotation as three.js's rotation.y: x' = x cos + z sin, z' = -x sin + z cos.
  return localSeats(table.game, table.seats).map((s) => ({
    x: table.x + s.x * cos + s.z * sin,
    z: table.z - s.x * sin + s.z * cos,
  }));
}

/**
 * The free chair nearest a spot (where you're standing when you sit down), or
 * -1 if the table is full.
 */
export function nearestFreeSeat(
  table: TableLayout,
  free: (index: number) => boolean,
  from: { x: number; z: number },
): number {
  let best = -1;
  let bestD = Infinity;
  seatSpots(table).forEach((s, i) => {
    if (!free(i)) return;
    const d = Math.hypot(s.x - from.x, s.z - from.z);
    if (d < bestD) [best, bestD] = [i, d];
  });
  return best;
}
