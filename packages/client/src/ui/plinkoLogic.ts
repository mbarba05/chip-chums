/**
 * The plinko board's look and a chip's fall, shared by the 3D board on the
 * Games Floor and the playing screen, so both show a chip landing in the same
 * pocket at the same moment.
 *
 * Board units: one peg gap. u runs across (0 in the middle, + to the right
 * as you face the board) and v down (row r of pegs at v = r). Row r has r + 3
 * pegs, at u = −(r + 2)/2 … (r + 2)/2, so a chip that has bounced right R
 * times in its first r rows lands on the peg at u = R − r/2. After the last
 * row it falls into pocket R, at u = R − ROWS/2.
 */
import { plinko } from '@chip-chums/shared';
import { FONT } from '../style/toon';

const { PLINKO_ROWS: ROWS, PLINKO_POCKETS: POCKETS } = plinko;

/** The board's extent in units: across, and from the drop slot to the pockets' bottom. */
export const BOARD = {
  width: ROWS + 3,
  top: -2,
  bottom: ROWS + 1.6,
  get height() {
    return this.bottom - this.top;
  },
};
/** Where the pockets' tops are, in v. */
const POCKET_TOP = ROWS - 0.2;

/** How long a chip falls on the screens: a touch under the server's figure. */
export const FALL_MS = plinko.PLINKO_DROP_MS - 200;

/** Pocket colors by what they pay: cool for small, hot for big (as on the prize wheel). */
export function pocketColor(multiplier: number): string {
  if (multiplier >= 25) return '#ffc83d';
  if (multiplier >= 10) return '#e8414b';
  if (multiplier >= 3) return '#ff7a3d';
  if (multiplier >= 1.5) return '#2fae64';
  if (multiplier >= 1) return '#3cc6c0';
  if (multiplier >= 0.5) return '#4b8bff';
  return '#7b4bd1';
}

interface Point {
  u: number;
  v: number;
}

/** Where the chip rests on each peg it hits, and where it ends (in the pocket). */
export function waypoints(path: readonly number[]): Point[] {
  const points: Point[] = [{ u: 0, v: BOARD.top + 0.3 }];
  let rights = 0;
  path.forEach((b, r) => {
    points.push({ u: rights - r / 2, v: r - 0.32 });
    rights += b;
  });
  points.push({ u: rights - path.length / 2, v: POCKET_TOP + 0.9 });
  return points;
}

/** The fraction of the fall at which the chip reaches each waypoint: quicker as it goes. */
function stepTimes(count: number): number[] {
  // The first drop takes as long as two bounces; after that each bounce is a little quicker.
  const lengths = [2, ...Array.from({ length: count - 1 }, (_, i) => 1 - i * 0.025)];
  const total = lengths.reduce((a, b) => a + b, 0);
  let at = 0;
  return [0, ...lengths.map((l) => (at += l / total))];
}

/** Where a chip with this path is, a fraction `t` (0–1) of the way through its fall. */
export function chipAt(path: readonly number[], t: number): Point {
  const points = waypoints(path);
  const times = stepTimes(points.length - 1);
  const f = Math.min(1, Math.max(0, t));
  let i = times.findIndex((x, k) => k > 0 && f <= x) - 1;
  if (i < 0) i = points.length - 2;
  const a = points[i]!;
  const b = points[i + 1]!;
  const g = (f - times[i]!) / (times[i + 1]! - times[i]! || 1);
  if (i === 0) return { u: 0, v: a.v + (b.v - a.v) * g * g }; // falling straight in
  // A hop off the peg and down onto the next: across smoothly, up a little then down.
  const across = g * g * (3 - 2 * g);
  return {
    u: a.u + (b.u - a.u) * across,
    v: a.v + (b.v - a.v) * g * g - 0.45 * Math.sin(Math.PI * g),
  };
}

/** When (ms into the fall) the chip clicks on each peg: for the sound. */
export function pegTimes(path: readonly number[], fallMs = FALL_MS): number[] {
  const times = stepTimes(waypoints(path).length - 1);
  return times.slice(1, -1).map((t) => Math.round(t * fallMs));
}

/**
 * Draw the board's face: a deep blue panel, the pegs, and the pockets with what they pay.
 * `w` × `h` pixels, the board's units spread over them.
 */
export function drawBoard(c: CanvasRenderingContext2D, w: number, h: number): void {
  const s = w / BOARD.width;
  const x = (u: number) => w / 2 + u * s;
  const y = (v: number) => ((v - BOARD.top) / BOARD.height) * h;
  const grad = c.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#2a1d5c');
  grad.addColorStop(1, '#16123a');
  c.fillStyle = grad;
  c.fillRect(0, 0, w, h);
  // The slot the chip drops in through.
  c.fillStyle = '#ffc83d';
  c.fillRect(x(-0.6), 0, s * 1.2, y(BOARD.top + 0.6));
  // The pegs.
  for (let r = 0; r < ROWS; r++)
    for (let j = 0; j < r + 3; j++) {
      const px = x(-(r + 2) / 2 + j);
      const py = y(r);
      c.beginPath();
      c.arc(px, py, s * 0.13, 0, Math.PI * 2);
      c.fillStyle = '#f3efe6';
      c.fill();
      c.beginPath();
      c.arc(px - s * 0.04, py - s * 0.04, s * 0.05, 0, Math.PI * 2);
      c.fillStyle = '#ffffff';
      c.fill();
    }
  // The pockets: a colored box each, with what it pays.
  const pw = s * 0.92;
  POCKETS.forEach((m, k) => {
    const cx = x(k - ROWS / 2);
    const top = y(POCKET_TOP);
    c.beginPath();
    c.roundRect(cx - pw / 2, top, pw, y(BOARD.bottom - 0.1) - top, s * 0.18);
    c.fillStyle = pocketColor(m);
    c.fill();
    c.save();
    c.translate(cx, (top + y(BOARD.bottom)) / 2);
    c.rotate(-Math.PI / 2);
    c.font = `900 ${Math.round(s * 0.5)}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = m >= 25 ? '#3a2400' : '#ffffff';
    c.fillText(plinko.pocketLabel(m), 0, 2);
    c.restore();
  });
}

/** Board units to the canvas (or plane) fraction: 0–1 across, 0–1 down. */
export function toFraction(p: Point): { fx: number; fy: number } {
  return { fx: 0.5 + p.u / BOARD.width, fy: (p.v - BOARD.top) / BOARD.height };
}
