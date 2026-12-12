/**
 * "CC TV": the casino's cartoon channel, drawn in code on a canvas and shared
 * by every TV. Three short shows take turns, each opening with a title card
 * and separated by a burst of static:
 *
 * - Critter Chef: a bunny chef tosses vegetables into a bubbling pot
 * - Space Bunnies: a rocket with ears cruises past planets
 * - Chip News: a raccoon anchor, with headlines on a ticker
 *
 * Redrawn about 12 times a second (cheap: one small canvas for all TVs).
 */
import * as THREE from 'three';
import { FONT } from '../style/toon';

export const SHOW_SECONDS = 24;
const TITLE_SECONDS = 2.5;
const STATIC_SECONDS = 0.5;
const FPS = 12;

export interface Show {
  title: string;
  color: string;
  draw(c: CanvasRenderingContext2D, w: number, h: number, t: number): void;
}

/** Which show is on at a time, and how far into it (seconds). */
export function scheduleAt(time: number, shows: number): { index: number; t: number } {
  const slot = Math.floor(time / SHOW_SECONDS);
  return { index: ((slot % shows) + shows) % shows, t: time - slot * SHOW_SECONDS };
}

const HEADLINES = [
  'BAR NOW OPEN: hold F to sip, responsibly',
  'Local cat wins three hands in a row, refuses to explain',
  'Roulette wheel still round, experts confirm',
  'Slot machine says "777", crowd says "ooh"',
  'Weather: 100% chance of chips',
];

function circle(c: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = '#2a1838';
  c.stroke();
}

function bunnyHead(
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
    c.strokeStyle = '#2a1838';
    c.stroke();
  }
  circle(c, x, y, r, fur);
  for (const side of [-1, 1]) circle(c, x + side * r * 0.38, y - r * 0.1, r * 0.13, '#2a1838');
  circle(c, x, y + r * 0.25, r * 0.12, '#ff6f9a');
}

export const SHOWS: Show[] = [
  {
    title: 'Critter Chef',
    color: '#ff9f3a',
    draw(c, w, h, t) {
      // Kitchen tiles
      for (let y = 0; y < h; y += 24)
        for (let x = 0; x < w; x += 24) {
          c.fillStyle = (x + y) % 48 === 0 ? '#fff3e0' : '#ffd9b0';
          c.fillRect(x, y, 24, 24);
        }
      c.fillStyle = '#9a5530';
      c.fillRect(0, h * 0.72, w, h * 0.28);
      // The chef, bobbing along
      const bob = Math.sin(t * 4) * 4;
      bunnyHead(c, w * 0.3, h * 0.45 + bob, 34, '#f5f0e6');
      c.fillStyle = '#ffffff';
      c.fillRect(w * 0.3 - 26, h * 0.45 + bob - 92, 52, 40);
      circle(c, w * 0.3, h * 0.45 + bob - 96, 26, '#ffffff');
      // Pot, bubbles, steam
      c.fillStyle = '#5b5b6e';
      c.beginPath();
      c.roundRect(w * 0.52, h * 0.52, 120, 60, 10);
      c.fill();
      c.stroke();
      for (let i = 0; i < 4; i++) {
        const p = (t * 0.8 + i * 0.25) % 1;
        c.globalAlpha = 1 - p;
        circle(c, w * 0.56 + i * 26, h * 0.5 - p * 60, 8 + p * 10, '#ffffff');
      }
      c.globalAlpha = 1;
      // Vegetables arcing into the pot
      const veg = ['#ff8a3d', '#e8414b', '#5fd38d'];
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.6 + i / 3) % 1;
        const x = w * 0.36 + p * (w * 0.3);
        const y = h * 0.4 - Math.sin(p * Math.PI) * 70;
        circle(c, x, y, 9, veg[i]!);
      }
      if (Math.floor(t / 3) % 3 === 1) caption(c, w, 'Mmm! A pinch of carrot!');
    },
  },
  {
    title: 'Space Bunnies',
    color: '#7b4bd1',
    draw(c, w, h, t) {
      c.fillStyle = '#140b2e';
      c.fillRect(0, 0, w, h);
      // Scrolling stars (fixed pattern, so no randomness per frame)
      c.fillStyle = '#fff8c0';
      for (let i = 0; i < 50; i++) {
        const x = (((i * 97) % w) - t * (20 + (i % 3) * 25)) % w;
        c.fillRect(x < 0 ? x + w : x, (i * 53) % h, 2, 2);
      }
      // A ringed planet drifting by
      const px = w - ((t * 18) % (w + 160)) + 80;
      circle(c, px, h * 0.3, 34, '#ff7aa8');
      c.beginPath();
      c.ellipse(px, h * 0.3, 58, 12, -0.3, 0, Math.PI * 2);
      c.strokeStyle = '#ffd84d';
      c.lineWidth = 4;
      c.stroke();
      // The rocket, with a bunny in the window
      const rx = w * 0.32 + Math.sin(t * 0.7) * 30;
      const ry = h * 0.6 + Math.sin(t * 2.1) * 10;
      c.fillStyle = '#ff9f3a';
      c.beginPath();
      c.moveTo(rx - 60 - Math.random() * 14, ry);
      c.lineTo(rx - 40, ry - 10);
      c.lineTo(rx - 40, ry + 10);
      c.fill();
      c.fillStyle = '#e8e8f0';
      c.beginPath();
      c.ellipse(rx, ry, 48, 22, 0, 0, Math.PI * 2);
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = '#2a1838';
      c.stroke();
      circle(c, rx + 14, ry - 2, 14, '#9fd8ff');
      bunnyHead(c, rx + 14, ry, 8, '#f5f0e6');
      if (Math.floor(t / 4) % 3 === 2) caption(c, w, 'To the moon! (Again!)');
    },
  },
  {
    title: 'Chip News',
    color: '#2b7fd6',
    draw(c, w, h, t) {
      c.fillStyle = '#2b7fd6';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#4b8bff';
      for (let i = 0; i < 6; i++) c.fillRect(i * 70 - ((t * 10) % 70), 0, 30, h);
      // Anchor: a raccoon in a suit
      const nod = Math.sin(t * 3) * 3;
      c.fillStyle = '#2a1838';
      c.fillRect(w * 0.38, h * 0.55, 90, 50);
      circle(c, w * 0.38 + 45, h * 0.42 + nod, 32, '#9aa0b5');
      c.fillStyle = '#2a1838';
      c.fillRect(w * 0.38 + 18, h * 0.38 + nod, 54, 14);
      for (const side of [-1, 1]) circle(c, w * 0.38 + 45 + side * 12, h * 0.4 + nod, 5, '#ffffff');
      // Desk and header
      c.fillStyle = '#ffc83d';
      c.fillRect(w * 0.2, h * 0.68, w * 0.6, 26);
      c.fillStyle = '#e8414b';
      c.fillRect(12, 12, 150, 32);
      c.fillStyle = '#ffffff';
      c.font = `900 22px ${FONT}`;
      c.textBaseline = 'middle';
      c.textAlign = 'left';
      c.fillText('CHIP NEWS', 22, 29);
      // Ticker
      c.fillStyle = '#2a1838';
      c.fillRect(0, h - 30, w, 30);
      c.fillStyle = '#ffd84d';
      c.font = `900 17px ${FONT}`;
      const text = HEADLINES.join('   ★   ');
      const width = c.measureText(text).width + 60;
      c.fillText(text, w - ((t * 70) % width), h - 15);
    },
  },
];

function caption(c: CanvasRenderingContext2D, w: number, text: string): void {
  c.font = `900 20px ${FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = 6;
  c.strokeStyle = '#2a1838';
  c.strokeText(text, w / 2, 26);
  c.fillStyle = '#ffffff';
  c.fillText(text, w / 2, 26);
}

export class TvChannel {
  readonly texture: THREE.CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private lastFrame = -1;

  constructor(
    private readonly width = 384,
    private readonly height = 216,
  ) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    this.ctx = canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
  }

  update(time: number): void {
    const frame = Math.floor(time * FPS);
    if (frame === this.lastFrame) return;
    this.lastFrame = frame;
    const { ctx: c, width: w, height: h } = this;
    const { index, t } = scheduleAt(time, SHOWS.length);
    const show = SHOWS[index]!;
    c.save();
    if (t < STATIC_SECONDS) {
      drawStatic(c, w, h);
    } else if (t < TITLE_SECONDS) {
      c.fillStyle = show.color;
      c.fillRect(0, 0, w, h);
      c.font = `900 44px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 10;
      c.strokeStyle = '#2a1838';
      const s = 1 + Math.sin(Math.min(1, (t - STATIC_SECONDS) * 2) * Math.PI) * 0.15;
      c.translate(w / 2, h / 2);
      c.scale(s, s);
      c.strokeText(show.title, 0, 0);
      c.fillStyle = '#ffffff';
      c.fillText(show.title, 0, 0);
    } else {
      show.draw(c, w, h, t);
    }
    c.restore();
    // Channel logo in the corner
    c.font = `900 16px ${FONT}`;
    c.textAlign = 'right';
    c.textBaseline = 'top';
    c.fillStyle = 'rgba(255,255,255,0.75)';
    c.fillText('CC TV', w - 10, 8);
    this.texture.needsUpdate = true;
  }
}

function drawStatic(c: CanvasRenderingContext2D, w: number, h: number): void {
  for (let y = 0; y < h; y += 6)
    for (let x = 0; x < w; x += 6) {
      const v = Math.floor(Math.random() * 255);
      c.fillStyle = `rgb(${v},${v},${v})`;
      c.fillRect(x, y, 6, 6);
    }
}
