/**
 * Pieces every table screen shares: the screen interface the game routes
 * table states to, a chip picker for betting, countdowns and a turn timer.
 */
import type { Limits, ReplayResult } from '@chip-chums/shared';
import type { ServerClock } from '../net/clock';
import { h } from './dom';

export const fmt = (n: number) => n.toLocaleString('en-US');

/** A finished round that can be checked in the "Verify" dialog. */
export interface FairnessProof {
  game: string;
  commitment: string;
  seed: string;
  replay: () => ReplayResult;
}

/** A game's on-screen UI while seated at one of its tables. */
export interface TableScreen<V> {
  readonly visible: boolean;
  show(visible: boolean): void;
  render(view: V, me: string, wallet: number): void;
  /** Called every frame to update countdowns and animations. */
  tick(): void;
}

const DENOMINATIONS = [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000];

/**
 * Chip values to offer at a table: the standard denominations inside the
 * table's limits, always including the minimum, at most 6 of them.
 */
export function chipValues(limits: Limits): number[] {
  const inside = DENOMINATIONS.filter((d) => d >= limits.min && d <= limits.max);
  const values = [...new Set([limits.min, ...inside])].sort((a, b) => a - b);
  if (values.length <= 6) return values;
  // Keep the smallest and largest, and spread the rest evenly.
  return Array.from({ length: 6 }, (_, i) => values[Math.round((i * (values.length - 1)) / 5)]!);
}

/** Chip colors by size, like real casino chips. */
export function chipColor(value: number): string {
  if (value >= 1000) return '#ffc83d';
  if (value >= 500) return '#8e5bd6';
  if (value >= 100) return '#2a1838';
  if (value >= 25) return '#2fae64';
  if (value >= 5) return '#e8404f';
  return '#f2f2f2';
}

/** A round chip element showing a value. */
export function chipEl(value: number, extra = ''): HTMLElement {
  const short = value >= 1000 ? `${value / 1000}k` : String(value);
  const light = value < 5 ? ' light' : '';
  return h(
    'span',
    { className: `chip${light} ${extra}`, style: `--chip:${chipColor(value)}` },
    short,
  );
}

/** A row of chips to pick a bet size from. */
export class ChipPicker {
  readonly el = h('div', { className: 'chip-picker' });
  private values: number[] = [];
  value = 0;

  constructor(private readonly onChange: (value: number) => void = () => {}) {}

  /** Re-offer chips for these limits, disabling ones the player can't afford. */
  update(limits: Limits, wallet: number): void {
    const values = chipValues(limits);
    if (values.join() !== this.values.join()) {
      this.values = values;
      if (!values.includes(this.value)) this.value = values[0] ?? 0;
      this.el.replaceChildren(
        ...values.map((v) => {
          const b = h('button', { className: 'chip-btn', onclick: () => this.pick(v) }, chipEl(v));
          b.dataset.value = String(v);
          return b;
        }),
      );
    }
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button')) {
      const v = Number(b.dataset.value);
      b.disabled = v > wallet;
      b.classList.toggle('picked', v === this.value);
    }
  }

  private pick(v: number): void {
    this.value = v;
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button')) {
      b.classList.toggle('picked', Number(b.dataset.value) === v);
    }
    this.onChange(v);
  }
}

/** A span that tickCountdowns() keeps updated with the seconds left until `deadline`. */
export function countdown(deadline: number, format = (s: number) => `${s}s`): HTMLElement {
  const el = h('span');
  el.dataset.deadline = String(deadline);
  formats.set(el, format);
  return el;
}
const formats = new WeakMap<HTMLElement, (s: number) => string>();

export function tickCountdowns(root: HTMLElement, clock: ServerClock): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-deadline]')) {
    const s = clock.secondsUntil(Number(el.dataset.deadline)) ?? 0;
    el.textContent = (formats.get(el) ?? ((x: number) => `${x}s`))(s);
  }
}

/** A bar that shrinks as a deadline approaches and turns red near the end. */
export class TimerBar {
  readonly el = h('div', { className: 'hd-timer', hidden: true }, h('i'));
  private deadline: number | null = null;
  private startedAt = 0;

  constructor(private readonly clock: ServerClock) {}

  set(deadline: number | null): void {
    if (deadline !== this.deadline) {
      this.deadline = deadline;
      this.startedAt = this.clock.now();
    }
    this.el.hidden = deadline === null;
    this.tick();
  }

  tick(): void {
    if (this.deadline === null) return;
    const total = this.deadline - this.startedAt;
    const left = Math.max(0, this.deadline - this.clock.now());
    const bar = this.el.firstElementChild as HTMLElement;
    bar.style.width = `${total > 0 ? (left / total) * 100 : 0}%`;
    bar.classList.toggle('hurry', left < 5000);
  }
}

/** The small "🔍 Verify" button shown once a round's seed is revealed. */
export function verifyButton(open: () => void): HTMLButtonElement {
  return h(
    'button',
    { className: 'btn small verify-btn', onclick: open, hidden: true },
    '🔍 Verify',
  );
}
