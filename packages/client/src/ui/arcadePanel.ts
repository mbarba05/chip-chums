/**
 * Playing the arcade cabinet in a house: Chip Invaders, on a big screen over the view. Your best
 * score is kept on this computer. It pays nothing: it's for fun (and beating your friends).
 */
import { sound } from '../audio/sound';
import type { Input } from '../engine/input';
import { FONT } from '../style/toon';
import { FIELD, SHIP, newGame, play, type Invaders } from '../world/arcadeLogic';
import { h } from './dom';

const BEST_KEY = 'chipchums.arcadeBest';
const SHARP = 2;
const ROW_COLORS = ['#ff8ad0', '#ffd84d', '#4fd8ff', '#7dff8a'];

function loadBest(): number {
  try {
    return Math.max(0, Math.floor(Number(localStorage.getItem(BEST_KEY)))) || 0;
  } catch {
    return 0;
  }
}
function saveBest(score: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(score));
  } catch {
    // Private browsing: it lasts till you close the game.
  }
}

export class ArcadePanel {
  private readonly canvas = h('canvas', { width: FIELD.w * SHARP, height: FIELD.h * SHARP });
  private readonly el: HTMLElement;
  private readonly ctx = this.canvas.getContext('2d')!;
  private game: Invaders | null = null;
  private best = loadBest();
  private started = false;
  private record = false;
  private time = 0;

  constructor(parent: HTMLElement) {
    this.el = h(
      'div',
      { className: 'arcade', hidden: true },
      h('div', { className: 'arcade-top' }, 'CHIP INVADERS'),
      this.canvas,
      h('div', { className: 'arcade-keys' }, 'A D or arrow keys move · Space fire · Esc walk away'),
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(): void {
    this.el.hidden = false;
    this.started = false;
    this.game = newGame();
    sound.play('tv');
  }

  close(): void {
    if (!this.open) return;
    this.keepBest();
    this.el.hidden = true;
    this.game = null;
  }

  private keepBest(): void {
    if (!this.game || this.game.score <= this.best) return;
    this.best = this.game.score;
    this.record = true;
    saveBest(this.best);
  }

  frame(input: Input, dt: number): void {
    if (!this.open || !this.game) return;
    if (input.wasPressed('Escape')) return this.close();
    this.time += dt;
    const start = input.wasPressed('Space');
    if (!this.started || this.game.over) {
      if (start) {
        this.game = newGame();
        this.started = true;
        this.record = false;
        // Not a shot as well.
        this.game.reload = 0.25;
      }
    } else {
      const events = play(
        this.game,
        { move: input.moveAxes().x, fire: start || input.isDown('Space') },
        dt,
      );
      if (events.includes('over')) {
        this.keepBest();
        sound.play(this.record ? 'bigWin' : 'thud');
      } else if (events.includes('hurt')) sound.play('crash');
      else if (events.includes('wave')) sound.play('win');
      else if (events.includes('hit')) sound.play('pop');
      else if (events.includes('fire')) sound.play('click');
    }
    this.draw(this.game);
  }

  private draw(g: Invaders): void {
    const c = this.ctx;
    c.setTransform(SHARP, 0, 0, SHARP, 0, 0);
    c.fillStyle = '#0b0a24';
    c.fillRect(0, 0, FIELD.w, FIELD.h);
    c.fillStyle = 'rgba(255, 255, 255, 0.5)';
    for (let i = 0; i < 40; i++)
      c.fillRect((i * 67.3) % FIELD.w, (i * 41.9 + this.time * (4 + (i % 3) * 5)) % FIELD.h, 1, 1);

    for (const a of g.aliens) this.chip(a.x, a.y, ROW_COLORS[a.row % ROW_COLORS.length]!);
    c.fillStyle = '#ffffff';
    for (const s of g.shots) c.fillRect(s.x - 1, s.y - 4, 2, 8);
    c.fillStyle = '#ff5f6a';
    for (const b of g.bombs) {
      c.beginPath();
      c.arc(b.x, b.y, 2.6, 0, Math.PI * 2);
      c.fill();
    }
    // The ship, blinking while it's safe.
    if (!g.safe || Math.floor(this.time * 10) % 2) {
      c.fillStyle = '#ffc83d';
      c.beginPath();
      c.roundRect(g.ship - SHIP.half, SHIP.y - 2, SHIP.half * 2, 8, 3);
      c.roundRect(g.ship - 2.5, SHIP.y - 9, 5, 9, 2);
      c.fill();
    }

    this.text(`${g.score}`, 6, 12, 11, '#ffffff', 'left');
    this.text(`BEST ${Math.max(this.best, g.score)}`, FIELD.w / 2, 12, 9, '#ffd84d');
    this.text('♥'.repeat(Math.max(0, g.lives)), FIELD.w - 6, 12, 11, '#ff5fb0', 'right');
    if (this.started && !g.over) return;
    c.fillStyle = 'rgba(11, 10, 36, 0.78)';
    c.fillRect(0, 108, FIELD.w, 84);
    if (g.over) {
      this.text('GAME OVER', FIELD.w / 2, 128, 22, '#ff5fb0');
      const line = this.record ? `New best: ${g.score}!` : `You scored ${g.score}`;
      this.text(line, FIELD.w / 2, 152, 13, '#ffffff');
    } else this.text('CHIP INVADERS', FIELD.w / 2, 134, 22, '#ffd84d');
    if (Math.floor(this.time * 2) % 2 === 0)
      this.text(
        `Press Space to ${g.over ? 'play again' : 'start'}`,
        FIELD.w / 2,
        174,
        12,
        '#7dff8a',
      );
  }

  /** A casino chip with a cross little face. */
  private chip(x: number, y: number, color: string): void {
    const c = this.ctx;
    const step = Math.floor(this.time * 3) % 2;
    c.fillStyle = color;
    c.fillRect(x - 6, y + 5, 3, 3 + step);
    c.fillRect(x + 3, y + 5, 3, 4 - step);
    c.beginPath();
    c.arc(x, y, 7.5, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 1.8;
    c.setLineDash([3, 3]);
    c.beginPath();
    c.arc(x, y, 6.3, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = '#1a1026';
    c.fillRect(x - 3.5, y - 2, 2.4, 3);
    c.fillRect(x + 1.1, y - 2, 2.4, 3);
  }

  private text(
    text: string,
    x: number,
    y: number,
    size: number,
    color: string,
    align: CanvasTextAlign = 'center',
  ): void {
    const c = this.ctx;
    c.font = `900 ${size}px ${FONT}`;
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.fillStyle = color;
    c.fillText(text, x, y);
  }
}
