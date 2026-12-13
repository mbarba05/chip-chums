/**
 * Paths for NPC patrons: A* on a grid laid over one floor.
 *
 * NPCs used to walk in a straight line and slide around whatever they bumped
 * into. That works in open floor but not where obstacles leave a pocket (two
 * table circles meeting, a doorway behind a table): sliding stops dead there.
 * Now an NPC plans a route once per leg, walks it point to point, and only
 * re-plans when its goal changes.
 *
 * The grid marks a cell open when its center is walkable (the shared movement
 * rules: walls, obstacles, holes) and isn't on the stairs, which have their own
 * routing. A grid per floor is built once per layout and cached.
 */
import {
  extentOfLevel,
  isWalkable,
  stairsAt,
  type AreaLayout,
  type Rect,
} from '@chip-chums/shared';

/** Grid spacing in world units. Fine enough for the gaps between tables and chairs. */
export const CELL = 0.5;

interface Grid {
  area: Rect;
  cols: number;
  rows: number;
  open: Uint8Array;
}

const grids = new WeakMap<AreaLayout, Map<number, Grid>>();

function gridFor(layout: AreaLayout, level: number): Grid {
  let byLevel = grids.get(layout);
  if (!byLevel) grids.set(layout, (byLevel = new Map()));
  let grid = byLevel.get(level);
  if (grid) return grid;
  const area = extentOfLevel(layout, level);
  const cols = Math.floor((area.maxX - area.minX) / CELL) + 1;
  const rows = Math.floor((area.maxZ - area.minZ) / CELL) + 1;
  const open = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = area.minX + c * CELL;
      const z = area.minZ + r * CELL;
      open[r * cols + c] = isWalkable(layout, x, z, level) && !stairsAt(layout, x, z) ? 1 : 0;
    }
  grid = { area, cols, rows, open };
  byLevel.set(level, grid);
  return grid;
}

const cellX = (g: Grid, c: number) => g.area.minX + c * CELL;
const cellZ = (g: Grid, r: number) => g.area.minZ + r * CELL;

/** The open cell nearest a point (searching outward a little), or -1. */
function nearestOpen(g: Grid, x: number, z: number): number {
  const c0 = Math.round((x - g.area.minX) / CELL);
  const r0 = Math.round((z - g.area.minZ) / CELL);
  let best = -1;
  let bestD = Infinity;
  for (let dr = -3; dr <= 3; dr++)
    for (let dc = -3; dc <= 3; dc++) {
      const c = c0 + dc;
      const r = r0 + dr;
      if (c < 0 || r < 0 || c >= g.cols || r >= g.rows || !g.open[r * g.cols + c]) continue;
      const d = Math.hypot(cellX(g, c) - x, cellZ(g, r) - z);
      if (d < bestD) [best, bestD] = [r * g.cols + c, d];
    }
  return best;
}

/** True if a straight walk from a to b stays on open ground (checked every quarter unit). */
export function clearLine(
  layout: AreaLayout,
  level: number,
  a: { x: number; z: number },
  b: { x: number; z: number },
): boolean {
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.ceil(length / 0.25);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    if (!isWalkable(layout, x, z, level) || stairsAt(layout, x, z)) return false;
  }
  return true;
}

/** A small binary heap of cell indices, ordered by a score array. */
class Heap {
  private readonly items: number[] = [];
  constructor(private readonly score: Float64Array) {}
  get size(): number {
    return this.items.length;
  }
  push(i: number): void {
    const a = this.items;
    a.push(i);
    let k = a.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (this.score[a[p]!]! <= this.score[a[k]!]!) break;
      [a[p], a[k]] = [a[k]!, a[p]!];
      k = p;
    }
  }
  pop(): number {
    const a = this.items;
    const top = a[0]!;
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = k;
        if (l < a.length && this.score[a[l]!]! < this.score[a[m]!]!) m = l;
        if (r < a.length && this.score[a[r]!]! < this.score[a[m]!]!) m = r;
        if (m === k) break;
        [a[m], a[k]] = [a[k]!, a[m]!];
        k = m;
      }
    }
    return top;
  }
}

const NEIGHBORS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
] as const;

/**
 * A walkable route from `from` to `to` on one floor: the points to walk
 * through in order, ending exactly at `to`. Corners are cut wherever a
 * straight line is clear, so the route is a few long legs, not a staircase of
 * cells. Null if there's no way there, or nobody can stand at `to`.
 */
export function findPath(
  layout: AreaLayout,
  level: number,
  from: { x: number; z: number },
  to: { x: number; z: number },
): Array<{ x: number; z: number }> | null {
  // Nobody can stand there (on a table, in a wall): no way there.
  if (!isWalkable(layout, to.x, to.z, level) || stairsAt(layout, to.x, to.z)) return null;
  if (clearLine(layout, level, from, to)) return [to];
  const g = gridFor(layout, level);
  const start = nearestOpen(g, from.x, from.z);
  const goal = nearestOpen(g, to.x, to.z);
  if (start < 0 || goal < 0) return null;

  const n = g.cols * g.rows;
  const cost = new Float64Array(n).fill(Infinity);
  const score = new Float64Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const gc = goal % g.cols;
  const gr = Math.floor(goal / g.cols);
  const guess = (i: number) => Math.hypot((i % g.cols) - gc, Math.floor(i / g.cols) - gr);
  const heap = new Heap(score);
  cost[start] = 0;
  score[start] = guess(start);
  heap.push(start);
  while (heap.size) {
    const i = heap.pop();
    if (i === goal) break;
    if (done[i]) continue;
    done[i] = 1;
    const c = i % g.cols;
    const r = Math.floor(i / g.cols);
    for (const [dc, dr, step] of NEIGHBORS) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= g.cols || nr >= g.rows) continue;
      const j = nr * g.cols + nc;
      if (!g.open[j] || done[j]) continue;
      // No squeezing diagonally between two blocked cells.
      if (dc && dr && (!g.open[r * g.cols + nc] || !g.open[nr * g.cols + c])) continue;
      const next = cost[i]! + step;
      if (next < cost[j]!) {
        cost[j] = next;
        score[j] = next + guess(j);
        came[j] = i;
        heap.push(j);
      }
    }
  }
  if (start !== goal && came[goal] === -1) return null;

  // Cells from start to goal, then the real endpoints.
  const cells: Array<{ x: number; z: number }> = [];
  for (let i = goal; i !== -1; i = i === start ? -1 : came[i]!)
    cells.push({ x: cellX(g, i % g.cols), z: cellZ(g, Math.floor(i / g.cols)) });
  cells.reverse();
  const points = [from, ...cells, to];
  // Pull the string: from each point, jump to the furthest one in clear sight.
  const route: Array<{ x: number; z: number }> = [];
  let at = 0;
  while (at < points.length - 1) {
    let next = points.length - 1;
    while (next > at + 1 && !clearLine(layout, level, points[at]!, points[next]!)) next--;
    route.push(points[next]!);
    at = next;
  }
  return route;
}
