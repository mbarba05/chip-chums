/** Drawing helpers shared by the TV shows (all drawn in code on a small canvas). */
import { FONT } from '../style/toon';

export const INK = '#2a1838';

export function circle(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill: string,
): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = INK;
  c.stroke();
}

export function bunnyHead(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fur: string,
): void {
  for (const side of [-1, 1]) {
    c.beginPath();
    c.ellipse(x + side * r * 0.45, y - r * 1.2, r * 0.25, r * 0.7, side * 0.15, 0, Math.PI * 2);
    c.fillStyle = fur;
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = INK;
    c.stroke();
  }
  circle(c, x, y, r, fur);
  for (const side of [-1, 1]) circle(c, x + side * r * 0.38, y - r * 0.1, r * 0.13, INK);
  circle(c, x, y + r * 0.25, r * 0.12, '#ff6f9a');
}

/** Split text into lines that fit a width at the current font. */
export function wrap(c: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && c.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** White outlined text, wrapped onto up to three centered lines starting at y. */
export function caption(
  c: CanvasRenderingContext2D,
  w: number,
  text: string,
  y = 26,
  size = 19,
): void {
  c.font = `900 ${size}px ${FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = 6;
  c.strokeStyle = INK;
  c.fillStyle = '#ffffff';
  wrap(c, text, w - 28)
    .slice(0, 3)
    .forEach((line, i) => {
      c.strokeText(line, w / 2, y + i * (size + 4));
      c.fillText(line, w / 2, y + i * (size + 4));
    });
}

export function label(
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size = 16,
  align: CanvasTextAlign = 'center',
): void {
  c.font = `900 ${size}px ${FONT}`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.lineWidth = 4;
  c.strokeStyle = INK;
  c.strokeText(text, x, y);
  c.fillStyle = '#ffffff';
  c.fillText(text, x, y);
}

/** Plain text that shrinks to fit a width. */
export function fitText(
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  width: number,
  size: number,
  color: string,
  align: CanvasTextAlign = 'left',
): void {
  let s = size;
  c.font = `900 ${s}px ${FONT}`;
  while (s > 10 && c.measureText(text).width > width) c.font = `900 ${--s}px ${FONT}`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillStyle = color;
  c.fillText(text, x, y);
}

/** A cheap repeatable "random" number in [0, 1) from an integer. */
export function hash(n: number): number {
  const s = Math.sin((n % 100_003) * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** 0..n-1 in an order fixed by the seed (so each episode runs its own lineup). */
export function order(n: number, seed: number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(hash(seed * 31 + i * 7) * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** An emoji drawn large (icons for stories, ads and weather). */
export function emoji(
  c: CanvasRenderingContext2D,
  icon: string,
  x: number,
  y: number,
  size: number,
): void {
  c.font = `${size}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  // Opaque fill: a translucent one would fade the emoji too.
  c.fillStyle = '#000000';
  c.fillText(icon, x, y);
}
