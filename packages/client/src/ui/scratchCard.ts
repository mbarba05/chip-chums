/**
 * A scratch-off ticket you just bought: nine amounts hidden under silver.
 * Drag over it to scratch (or press Reveal all). Once most of it is
 * scratched the rest flakes off, the card tells you whether three amounts
 * matched, and we tell the server you've scratched it so it pays out.
 *
 * Tickets bought while one is showing wait their turn.
 */
import { SCRATCH_TICKETS, gridPrize, type ScratchTicketId } from '@chip-chums/shared';
import { h } from './dom';

const SIZE = 300;
const CELL = SIZE / 3;
/** Scratch this much of the silver and the rest comes off by itself. */
const ENOUGH = 0.55;
const BRUSH = 20;

export interface PendingTicket {
  ticketId: string;
  ticket: ScratchTicketId;
  grid: number[];
}

/** The amounts that make the win, for highlighting (empty: no win). */
export function winningCells(grid: readonly number[]): number[] {
  const prize = gridPrize(grid);
  return prize ? grid.flatMap((a, i) => (a === prize ? [i] : [])) : [];
}

export class ScratchCard {
  readonly el: HTMLElement;
  private readonly title = h('h2', {});
  private readonly result = h('div', { className: 'scratch-result' });
  private readonly base = h('canvas', { className: 'scratch-base', width: SIZE, height: SIZE });
  private readonly foil = h('canvas', { className: 'scratch-foil', width: SIZE, height: SIZE });
  private readonly revealButton: HTMLButtonElement;
  private readonly nextButton: HTMLButtonElement;
  private readonly queue: PendingTicket[] = [];
  private current: PendingTicket | null = null;
  private revealed = false;
  private scratching = false;
  private strokes = 0;

  constructor(
    parent: HTMLElement,
    /** Tell the server this ticket's been scratched. */
    private readonly claim: (ticketId: string) => void,
  ) {
    this.revealButton = h(
      'button',
      { className: 'btn small', onclick: () => this.reveal() },
      'Reveal all',
    );
    this.nextButton = h('button', { className: 'btn small', onclick: () => this.next() }, 'Done');
    this.el = h(
      'div',
      { className: 'panel scratch', hidden: true },
      h('div', { className: 'cashier-head' }, this.title),
      h('div', { className: 'scratch-board' }, this.base, this.foil),
      this.result,
      h('div', { className: 'scratch-buttons' }, this.revealButton, this.nextButton),
    );
    parent.append(this.el);
    const at = (e: PointerEvent) => {
      const r = this.foil.getBoundingClientRect();
      return {
        x: ((e.clientX - r.left) / r.width) * SIZE,
        y: ((e.clientY - r.top) / r.height) * SIZE,
      };
    };
    this.foil.addEventListener('pointerdown', (e) => {
      this.scratching = true;
      this.foil.setPointerCapture?.(e.pointerId);
      this.scratch(at(e));
    });
    this.foil.addEventListener('pointermove', (e) => {
      if (this.scratching) this.scratch(at(e));
    });
    const stop = () => {
      this.scratching = false;
    };
    this.foil.addEventListener('pointerup', stop);
    this.foil.addEventListener('pointercancel', stop);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  /** A new ticket: show it now, or after the one being scratched. */
  add(ticket: PendingTicket): void {
    if (this.current) this.queue.push(ticket);
    else this.show(ticket);
  }

  /** The server paid out a ticket. */
  paid(ticketId: string, prize: number): void {
    if (this.current?.ticketId !== ticketId) return;
    this.result.textContent = prize
      ? `🎉 Three of a kind! You won $${prize.toLocaleString('en-US')}!`
      : 'No match this time. Better luck next ticket!';
    this.result.classList.toggle('won', prize > 0);
  }

  private show(t: PendingTicket): void {
    this.current = t;
    this.revealed = false;
    this.strokes = 0;
    const ticket = SCRATCH_TICKETS[t.ticket];
    this.title.textContent = `${ticket.icon} ${ticket.name}`;
    this.result.textContent = 'Scratch the silver! Three of the same amount wins it.';
    this.result.classList.remove('won');
    this.revealButton.disabled = false;
    this.nextButton.disabled = true;
    this.el.hidden = false;
    this.el.style.setProperty('--ticket', ticket.color);
    this.drawBase(t, []);
    this.drawFoil(ticket.accent);
  }

  private drawBase(t: PendingTicket, highlight: number[]): void {
    const c = this.base.getContext('2d');
    if (!c) return;
    const ticket = SCRATCH_TICKETS[t.ticket];
    c.fillStyle = '#fffdf5';
    c.fillRect(0, 0, SIZE, SIZE);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    t.grid.forEach((amount, i) => {
      const x = (i % 3) * CELL;
      const y = Math.floor(i / 3) * CELL;
      if (highlight.includes(i)) {
        c.fillStyle = ticket.color;
        c.fillRect(x + 4, y + 4, CELL - 8, CELL - 8);
      }
      c.strokeStyle = '#e2dccb';
      c.lineWidth = 2;
      c.strokeRect(x + 4, y + 4, CELL - 8, CELL - 8);
      c.fillStyle = ticket.accent;
      c.font = '900 30px system-ui, sans-serif';
      c.fillText(`$${amount.toLocaleString('en-US')}`, x + CELL / 2, y + CELL / 2, CELL - 14);
    });
  }

  private drawFoil(accent: string): void {
    const c = this.foil.getContext('2d');
    if (!c) return;
    c.globalCompositeOperation = 'source-over';
    const g = c.createLinearGradient(0, 0, SIZE, SIZE);
    g.addColorStop(0, '#d9dce6');
    g.addColorStop(0.5, '#a9adbd');
    g.addColorStop(1, '#e8eaf0');
    c.fillStyle = g;
    c.fillRect(0, 0, SIZE, SIZE);
    c.fillStyle = accent;
    c.globalAlpha = 0.35;
    c.font = '900 26px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let i = 0; i < 9; i++)
      c.fillText('★', (i % 3) * CELL + CELL / 2, Math.floor(i / 3) * CELL + CELL / 2);
    c.globalAlpha = 1;
  }

  private scratch(p: { x: number; y: number }): void {
    if (this.revealed) return;
    const c = this.foil.getContext('2d');
    if (!c) return;
    c.globalCompositeOperation = 'destination-out';
    c.beginPath();
    c.arc(p.x, p.y, BRUSH, 0, Math.PI * 2);
    c.fill();
    // Checking the pixels is slowish: only now and then.
    if (++this.strokes % 8 === 0 && this.cleared(c) >= ENOUGH) this.reveal();
  }

  /** How much of the silver is gone (0–1), sampled. */
  private cleared(c: CanvasRenderingContext2D): number {
    const data = c.getImageData(0, 0, SIZE, SIZE).data;
    let clear = 0;
    let n = 0;
    for (let i = 3; i < data.length; i += 4 * 37) {
      n++;
      if (data[i]! < 40) clear++;
    }
    return clear / n;
  }

  private reveal(): void {
    const t = this.current;
    if (!t || this.revealed) return;
    this.revealed = true;
    this.foil.getContext('2d')?.clearRect(0, 0, SIZE, SIZE);
    this.drawBase(t, winningCells(t.grid));
    this.revealButton.disabled = true;
    this.nextButton.disabled = false;
    this.nextButton.textContent = this.queue.length ? 'Next ticket' : 'Done';
    this.result.textContent = '…';
    this.claim(t.ticketId);
  }

  private next(): void {
    this.current = null;
    const t = this.queue.shift();
    if (t) this.show(t);
    else this.el.hidden = true;
  }

  /** Left the lobby: anything unscratched is paid by the server anyway. */
  reset(): void {
    this.queue.length = 0;
    this.current = null;
    this.el.hidden = true;
  }
}
