/**
 * Chip Downs on screen: one drawing of the race used everywhere it's shown
 * (the betting screen, the big screen over the race book, and the TVs'
 * racing channel), from the race book's latest state, so they all agree.
 *
 * Between races it's the race card (runners and odds, and the countdown to
 * the gates); during a race, six lanes with the horses running left to right
 * to the post; after it, the result.
 */
import { horses, type HorsesView } from '@chip-chums/shared';
import { FONT } from '../style/toon';

/** The latest race book state anyone in this lobby has seen, and the server's clock. */
export const raceFeed: { view: HorsesView | null; now: () => number } = {
  view: null,
  now: () => Date.now(),
};

/** Odds as shown: "×2.4". */
export const oddsText = (pays: number) => `×${pays}`;

/** Ms until the gates open for this race (negative once they have). */
export const msToGates = (view: HorsesView, now: number) => horses.gatesOpenAt(view.race) - now;

/** Ms since the gates opened. */
export const msRunning = (view: HorsesView, now: number) => now - horses.gatesOpenAt(view.race);

/** Places `ms` after the gates open: runner indexes, leader first. */
export function standings(view: HorsesView, ms: number): number[] {
  const run = view.run;
  if (!run) return view.field.map((_, i) => i);
  if (ms >= horses.RACE_OVER_MS) return run.order;
  return view.field
    .map((_, i) => i)
    .sort(
      (a, b) =>
        horses.progress(run, b, ms) - horses.progress(run, a, ms) || run.times[a]! - run.times[b]!,
    );
}

const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

/** A cartoon horse in profile, facing right, `s` units long, galloping by `phase`. */
function horse(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  coat: string,
  silks: string,
  number: number,
  phase: number,
): void {
  c.save();
  c.translate(x, y);
  const bob = Math.sin(phase * 2) * s * 0.03;
  c.translate(0, bob);
  c.lineCap = 'round';
  // Legs: two pairs swinging
  c.strokeStyle = coat;
  c.lineWidth = s * 0.07;
  for (const [hx, off] of [
    [-0.28, 0],
    [0.22, Math.PI],
  ] as const) {
    for (const k of [0, 0.6]) {
      const swing = Math.sin(phase + off + k) * 0.35;
      c.beginPath();
      c.moveTo(hx * s, 0.05 * s);
      c.lineTo(hx * s + Math.sin(swing) * s * 0.3, 0.38 * s);
      c.stroke();
    }
  }
  // Body
  c.fillStyle = coat;
  c.beginPath();
  c.ellipse(0, -0.02 * s, 0.38 * s, 0.17 * s, 0, 0, Math.PI * 2);
  c.fill();
  // Neck and head
  c.beginPath();
  c.moveTo(0.22 * s, -0.1 * s);
  c.lineTo(0.42 * s, -0.36 * s);
  c.lineTo(0.56 * s, -0.3 * s);
  c.lineTo(0.36 * s, 0.02 * s);
  c.closePath();
  c.fill();
  c.beginPath();
  c.ellipse(0.55 * s, -0.33 * s, 0.13 * s, 0.07 * s, 0.35, 0, Math.PI * 2);
  c.fill();
  // Tail
  c.strokeStyle = '#2a1838';
  c.lineWidth = s * 0.05;
  c.beginPath();
  c.moveTo(-0.36 * s, -0.08 * s);
  c.quadraticCurveTo(-0.55 * s, -0.05 * s + Math.sin(phase) * s * 0.05, -0.6 * s, 0.12 * s);
  c.stroke();
  // Jockey in silks, with the saddle cloth number
  c.fillStyle = silks;
  c.beginPath();
  c.ellipse(0.02 * s, -0.3 * s, 0.1 * s, 0.13 * s, 0.4, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.arc(0.1 * s, -0.46 * s, 0.07 * s, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#ffffff';
  c.fillRect(-0.18 * s, -0.08 * s, 0.2 * s, 0.14 * s);
  c.fillStyle = '#2a1838';
  c.font = `900 ${Math.round(s * 0.13)}px ${FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(number), -0.08 * s, -0.005 * s);
  c.restore();
}

function title(c: CanvasRenderingContext2D, w: number, text: string, sub: string): void {
  c.fillStyle = '#1a1026';
  c.fillRect(0, 0, w, w * 0.09);
  c.fillStyle = '#ffc83d';
  c.font = `900 ${Math.round(w * 0.045)}px ${FONT}`;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillText(text, w * 0.025, w * 0.046);
  c.textAlign = 'right';
  c.fillStyle = '#f3f0ff';
  c.font = `700 ${Math.round(w * 0.032)}px ${FONT}`;
  c.fillText(sub, w * 0.975, w * 0.046);
}

/** Draw the race book's screen: the card, the race, or the result. */
export function drawRace(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  view: HorsesView | null,
  now: number,
): void {
  c.fillStyle = '#2c6b40';
  c.fillRect(0, 0, w, h);
  if (!view) {
    title(c, w, '🏇 CHIP DOWNS', 'LIVE');
    c.fillStyle = '#f3f0ff';
    c.font = `800 ${Math.round(w * 0.05)}px ${FONT}`;
    c.textAlign = 'center';
    c.fillText('Racing all day, every day', w / 2, h * 0.55);
    return;
  }
  const toGates = msToGates(view, now);
  if (!view.run || toGates > 0) return drawCard(c, w, h, view, Math.max(0, toGates));
  const ms = msRunning(view, now);
  if (ms < horses.RACE_OVER_MS + 1500) return drawRunning(c, w, h, view, ms);
  return drawResult(c, w, h, view);
}

function drawCard(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  view: HorsesView,
  toGates: number,
): void {
  c.fillStyle = '#1f2a4a';
  c.fillRect(0, 0, w, h);
  title(c, w, `🏇 RACE ${view.race % 1000}`, `Gates open in ${Math.ceil(toGates / 1000)}s`);
  const top = w * 0.11;
  const row = (h - top - w * 0.02) / view.field.length;
  view.field.forEach((r, i) => {
    const y = top + i * row;
    c.fillStyle = i % 2 ? '#26345a' : '#2b3b66';
    c.fillRect(0, y, w, row);
    horse(c, w * 0.08, y + row * 0.62, row * 0.9, r.coat, r.silks, i + 1, 0);
    c.fillStyle = '#f3f0ff';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.font = `800 ${Math.round(row * 0.38)}px ${FONT}`;
    c.fillText(r.name, w * 0.17, y + row / 2);
    c.textAlign = 'right';
    c.fillStyle = '#ffc83d';
    c.font = `900 ${Math.round(row * 0.42)}px ${FONT}`;
    c.fillText(oddsText(r.pays), w * 0.96, y + row / 2);
  });
}

function drawRunning(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  view: HorsesView,
  ms: number,
): void {
  const run = view.run!;
  const leader = standings(view, ms);
  title(
    c,
    w,
    `🏇 RACE ${view.race % 1000}`,
    ms < horses.RUN_MS
      ? `${view.field[leader[0]!]!.name} leads!`
      : `${view.field[run.order[0]!]!.name} WINS!`,
  );
  const top = w * 0.1;
  const lanes = view.field.length;
  const lane = (h - top) / lanes;
  // Turf stripes, rails and the post
  for (let i = 0; i < lanes; i++) {
    c.fillStyle = i % 2 ? '#2f7646' : '#348050';
    c.fillRect(0, top + i * lane, w, lane);
  }
  // The grass scrolls past while the pack runs, so it feels like speed.
  const scroll = (ms / 1000) * w * 0.25;
  c.fillStyle = 'rgba(255,255,255,0.12)';
  for (let x = -((scroll % (w * 0.2)) + w * 0.2); x < w; x += w * 0.2)
    c.fillRect(x, top, w * 0.01, h - top);
  const startX = w * 0.08;
  const postX = w * 0.9;
  c.fillStyle = '#ffffff';
  c.fillRect(postX, top, w * 0.008, h - top);
  view.field.forEach((r, i) => {
    const p = horses.progress(run, i, ms);
    const x = startX + p * (postX - startX);
    const stride = (ms / 1000) * 14 * (p < 1 ? 1 : 0.2) + i;
    horse(c, x, top + (i + 0.62) * lane, lane * 0.95, r.coat, r.silks, i + 1, stride);
  });
  // Places as they cross
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.font = `900 ${Math.round(lane * 0.32)}px ${FONT}`;
  run.order.forEach((r, place) => {
    if (ms < run.times[r]!) return;
    c.fillStyle = place === 0 ? '#ffc83d' : '#f3f0ff';
    c.fillText(ordinal(place + 1), postX + w * 0.02, top + (r + 0.5) * lane);
  });
}

function drawResult(c: CanvasRenderingContext2D, w: number, h: number, view: HorsesView): void {
  const run = view.run!;
  c.fillStyle = '#1f2a4a';
  c.fillRect(0, 0, w, h);
  title(c, w, `🏁 RACE ${view.race % 1000} RESULT`, 'Next race soon');
  const winner = view.field[run.order[0]!]!;
  horse(c, w * 0.2, h * 0.46, h * 0.42, winner.coat, winner.silks, run.order[0]! + 1, 0.4);
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillStyle = '#ffc83d';
  c.font = `900 ${Math.round(w * 0.055)}px ${FONT}`;
  c.fillText(winner.name, w * 0.4, h * 0.3);
  c.fillStyle = '#f3f0ff';
  c.font = `800 ${Math.round(w * 0.04)}px ${FONT}`;
  c.fillText(`wins, paying ${oddsText(winner.pays)}`, w * 0.4, h * 0.42);
  c.font = `700 ${Math.round(w * 0.032)}px ${FONT}`;
  run.order.slice(1, 4).forEach((r, i) => {
    c.fillText(`${ordinal(i + 2)}  ${view.field[r]!.name}`, w * 0.4, h * (0.56 + i * 0.11));
  });
}
