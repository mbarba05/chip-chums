/**
 * The prize wheel's look and motion, shared by the 3D wheel upstairs and the
 * wheel on the playing screen, so both stop on the same slice at the same
 * moment.
 *
 * Angles are clockwise from the top, where the pointer is: slice i's middle
 * starts at i × STEP, and turning the wheel by θ puts it at i × STEP + θ.
 */
import { WHEEL_SPIN_MS, wheel } from '@chip-chums/shared';
import { FONT } from '../style/toon';

const { WHEEL_SLICES } = wheel;
export const STEP = (Math.PI * 2) / WHEEL_SLICES.length;
/** Whole turns the wheel makes before it settles. */
const TURNS = 4;
/** How long it turns, a little under the server's wait so it's still before the next spin. */
export const WHEEL_TURN_MS = WHEEL_SPIN_MS - 400;

/** Slice colors by what they pay: cool for small, hot for big. */
export function sliceColor(multiplier: number): string {
  if (multiplier >= 5) return '#ffc83d';
  if (multiplier >= 3) return '#e8414b';
  if (multiplier >= 2) return '#ff7a3d';
  if (multiplier >= 1) return '#2fae64';
  if (multiplier >= 0.5) return '#4b8bff';
  if (multiplier >= 0.2) return '#7b4bd1';
  return '#3a2a58';
}

/** Ease out: fast at first, slowing smoothly to a stop. */
export const easeOut = (t: number) => 1 - (1 - t) ** 4;

/** The turn that puts slice `slice` under the pointer, going on clockwise from `from`. */
export function targetAngle(from: number, slice: number): number {
  const rest = -slice * STEP;
  const ahead = (((rest - from) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return from + TURNS * Math.PI * 2 + ahead;
}

/** Where the wheel is `elapsed` ms into a turn from `from` to `to`. */
export function angleAt(from: number, to: number, elapsed: number): number {
  const t = Math.min(1, Math.max(0, elapsed / WHEEL_TURN_MS));
  return from + (to - from) * easeOut(t);
}

/** When the pointer clicks over a peg, in ms after the start (for the sound). */
export function clickTimes(travel: number): number[] {
  const out: number[] = [];
  const pegs = Math.floor(travel / STEP);
  for (let k = 1; k <= pegs; k++) {
    // Invert the easing: (1 - t)^4 = 1 - fraction.
    const fraction = (k * STEP) / travel;
    out.push((1 - (1 - fraction) ** 0.25) * WHEEL_TURN_MS);
  }
  return out;
}

/** Draw the wheel's face (slices, labels, pegs) into a square canvas, slice 0 at the top. */
export function drawWheel(c: CanvasRenderingContext2D, size: number): void {
  const r = size / 2;
  c.clearRect(0, 0, size, size);
  c.save();
  c.translate(r, r);
  // Rim
  c.beginPath();
  c.arc(0, 0, r - 2, 0, Math.PI * 2);
  c.fillStyle = '#ffc83d';
  c.fill();
  const face = r * 0.9;
  WHEEL_SLICES.forEach((m, i) => {
    const mid = -Math.PI / 2 + i * STEP;
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, face, mid - STEP / 2, mid + STEP / 2);
    c.closePath();
    c.fillStyle = sliceColor(m);
    c.fill();
    c.lineWidth = size / 200;
    c.strokeStyle = '#fff6d8';
    c.stroke();
    // The label, reading outwards from the middle.
    c.save();
    c.rotate(mid);
    c.textAlign = 'right';
    c.textBaseline = 'middle';
    c.font = `900 ${Math.round(size * (m >= 1 ? 0.062 : 0.05))}px ${FONT}`;
    c.fillStyle = m >= 5 ? '#3a1d00' : '#ffffff';
    c.fillText(wheel.sliceLabel(m), face - size * 0.035, 0);
    c.restore();
    // A peg on the rim at each slice edge.
    const edge = mid + STEP / 2;
    c.beginPath();
    c.arc(Math.cos(edge) * r * 0.95, Math.sin(edge) * r * 0.95, size * 0.012, 0, Math.PI * 2);
    c.fillStyle = '#fff6d8';
    c.fill();
  });
  // The hub
  c.beginPath();
  c.arc(0, 0, r * 0.18, 0, Math.PI * 2);
  c.fillStyle = '#1a1026';
  c.fill();
  c.lineWidth = size / 80;
  c.strokeStyle = '#ffc83d';
  c.stroke();
  c.fillStyle = '#ffc83d';
  c.font = `900 ${Math.round(size * 0.07)}px ${FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('CC', 0, size * 0.005);
  c.restore();
}
