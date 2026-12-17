/**
 * The roulette table screen: a clickable betting board, a chip picker, the
 * countdown to the spin, and the last results.
 *
 * Chips you click go into a pending set first ("Place bets" sends them), so a
 * misclick costs nothing. When a spin result arrives, the screen waits for the
 * 3D wheel to finish turning before revealing it.
 */
import { replayRoulette, type RouletteView, type roulette } from '@chip-chums/shared';

type RouletteBet = roulette.RouletteBet;
import type { ServerClock } from '../net/clock';
import { h } from './dom';
import { burstSize, coinBurst } from './effects';
import {
  BOARD,
  ROULETTE_SPIN_MS,
  addChip,
  resultBanner,
  spotKey,
  spotName,
  totalOf,
  winningSpots,
} from './rouletteLogic';
import {
  ChipPicker,
  chipEl,
  countdown,
  fmt,
  tickCountdowns,
  verifyButton,
  type FairnessProof,
  type TableScreen,
} from './tableKit';

const MAX_BETS = 20;
const HISTORY = 12;

export class RoulettePanel implements TableScreen<RouletteView> {
  readonly el: HTMLElement;
  private readonly title = h('div', { className: 'hd-street' });
  private readonly history = h('div', { className: 'rl-history' });
  private readonly banner = h('div', { className: 'hd-banner' });
  private readonly seats = h('div', { className: 'hd-seats' });
  private readonly board = h('div', { className: 'rl-board' });
  private readonly cells = new Map<string, HTMLElement>();
  private readonly picker = new ChipPicker();
  private readonly controls = h('div', { className: 'rl-controls' });
  private readonly help = h('div', { className: 'hd-help' });
  private readonly verify = verifyButton(() => {
    const p = this.proof();
    if (p) this.onVerify(p);
  });
  private view: RouletteView | null = null;
  private me = '';
  private wallet = 0;
  private pending: RouletteBet[] = [];
  private results: number[] = [];
  private seenResult: string | null = null;
  /** performance.now() when the current spin's result may be shown. */
  private revealAt = 0;
  private revealed = true;

  constructor(
    parent: HTMLElement,
    private readonly send: (bets: RouletteBet[]) => void,
    private readonly clock: ServerClock,
    private readonly onVerify: (proof: FairnessProof) => void,
    private readonly toast: (message: string) => void,
  ) {
    for (const cell of BOARD) {
      const el = h(
        'button',
        {
          className: `rl-cell ${cell.color}`,
          title: spotName(cell.spot),
          style: `grid-area: ${cell.area}`,
          onclick: () => this.place(cell.spot),
        },
        h('span', {}, cell.label),
      );
      this.cells.set(spotKey(cell.spot), el);
      this.board.append(el);
    }
    this.el = h(
      'div',
      { className: 'table-screen', hidden: true },
      h('div', { className: 'hd-table' }, this.title, this.history, this.banner),
      this.seats,
      h(
        'div',
        { className: 'hd-me' },
        this.board,
        this.controls,
        h('div', { className: 'hd-foot' }, this.help, this.verify),
      ),
    );
    parent.append(this.el);
  }

  get visible(): boolean {
    return !this.el.hidden;
  }

  show(visible: boolean): void {
    this.el.hidden = !visible;
    if (!visible) {
      this.view = null;
      this.pending = [];
      this.seenResult = null;
      this.results = [];
    }
  }

  render(view: RouletteView, me: string, wallet: number): void {
    const first = this.view === null;
    this.view = view;
    this.me = me;
    this.wallet = wallet;
    this.title.textContent = `Roulette · Bets ${fmt(view.limits.min)}–${fmt(view.limits.max)}`;
    this.help.textContent =
      'Click the board to place chips · a yellow dot: someone else has a bet there · single zero · drag to look round · Esc to stand up';

    const r = view.lastResult;
    if (r && r.commitment !== this.seenResult) {
      this.seenResult = r.commitment;
      // A spin we watched happen animates; one that finished before we sat down doesn't.
      this.revealed = first;
      this.revealAt = first ? 0 : performance.now() + ROULETTE_SPIN_MS;
      if (first) this.pushHistory(r.number);
    }
    if (view.phase === 'result') this.pending = [];

    this.renderSeats(view);
    this.picker.update(view.limits, wallet);
    this.renderBoard();
    this.renderControls();
    this.renderBanner();
    this.tick();
  }

  tick(): void {
    if (!this.view) return;
    if (!this.revealed && performance.now() >= this.revealAt) {
      this.revealed = true;
      if (this.view.lastResult) this.pushHistory(this.view.lastResult.number);
      this.renderBoard();
      this.renderBanner();
      this.renderSeats(this.view);
      const { win, profit, staked } = resultBanner(this.view, this.me);
      if (win) coinBurst(this.banner, burstSize(profit, staked));
    }
    tickCountdowns(this.el, this.clock);
  }

  /** True while the wheel is still turning for a result we already know. */
  get spinning(): boolean {
    return !this.revealed;
  }

  private pushHistory(n: number): void {
    this.results = [n, ...this.results].slice(0, HISTORY);
    this.history.replaceChildren(
      ...this.results.map((x, i) => {
        const color =
          x === 0 ? 'green' : this.cells.get(`n${x}`)?.classList.contains('red') ? 'red' : 'black';
        return h('span', { className: `rl-dot ${color}${i === 0 ? ' latest' : ''}` }, String(x));
      }),
    );
  }

  private place(spot: Parameters<typeof addChip>[2]): void {
    const view = this.view;
    if (!view || view.phase !== 'betting') return;
    const amount = this.picker.value;
    if (totalOf(this.pending) + amount > this.wallet) {
      this.toast('Not enough chips for that');
      return;
    }
    const next = addChip(
      this.pending,
      view.bets[this.me] ?? [],
      spot,
      amount,
      view.limits,
      MAX_BETS,
    );
    if (typeof next === 'string') {
      this.toast(next);
      return;
    }
    this.pending = next;
    this.renderBoard();
    this.renderControls();
  }

  private renderBoard(): void {
    const view = this.view;
    if (!view) return;
    const placed = new Map<string, number>();
    for (const b of view.bets[this.me] ?? [])
      placed.set(spotKey(b), (placed.get(spotKey(b)) ?? 0) + b.amount);
    const pending = new Map(this.pending.map((b) => [spotKey(b), b.amount]));
    const others = new Set(
      Object.entries(view.bets)
        .filter(([id]) => id !== this.me)
        .flatMap(([, bets]) => bets.map(spotKey)),
    );
    const showResult = this.revealed && view.phase === 'result' && view.lastResult;
    const winners = showResult ? winningSpots(view.lastResult!.number) : new Set<string>();
    for (const [key, el] of this.cells) {
      const mine = placed.get(key);
      const next = pending.get(key);
      el.classList.toggle('won', winners.has(key));
      el.classList.toggle('hit', !!showResult && key === `n${view.lastResult!.number}`);
      el.classList.toggle('others', others.has(key));
      el.title = others.has(key) ? 'Another player has a bet here' : '';
      el.querySelector('.rl-chips')?.remove();
      if (mine || next) {
        el.append(
          h(
            'span',
            { className: 'rl-chips' },
            mine ? chipEl(mine) : null,
            next ? chipEl(next, 'pending') : null,
          ),
        );
      }
    }
    this.board.classList.toggle('closed', view.phase !== 'betting');
  }

  private renderControls(): void {
    const view = this.view;
    if (!view) return;
    const pendingTotal = totalOf(this.pending);
    const placedTotal = totalOf(view.bets[this.me] ?? []);
    const betting = view.phase === 'betting';
    this.controls.replaceChildren(
      this.picker.el,
      h(
        'div',
        { className: 'rl-totals' },
        placedTotal ? `On the table: ${fmt(placedTotal)}` : '',
        pendingTotal ? h('b', {}, ` New: ${fmt(pendingTotal)}`) : '',
      ),
      h(
        'button',
        {
          className: 'btn act fold',
          disabled: !this.pending.length,
          onclick: () => {
            this.pending = [];
            this.renderBoard();
            this.renderControls();
          },
        },
        'Clear',
      ),
      h(
        'button',
        {
          className: 'btn act call',
          disabled: !betting || !this.pending.length || pendingTotal > this.wallet,
          onclick: () => {
            this.send(this.pending);
            this.pending = [];
            this.renderControls();
          },
        },
        'Place bets',
      ),
    );
  }

  private renderBanner(): void {
    const view = this.view;
    if (!view) return;
    this.banner.classList.remove('win');
    if (!this.revealed) {
      this.banner.textContent = 'No more bets · the ball is rolling…';
      return;
    }
    if (view.phase === 'result') {
      const { text, win } = resultBanner(view, this.me);
      this.banner.textContent = text;
      this.banner.classList.toggle('win', win);
    } else if (view.spinAt !== null) {
      this.banner.replaceChildren('Place your bets · ball drops in ', countdown(view.spinAt));
    } else {
      this.banner.textContent = 'Place your bets: the wheel spins 15s after the first bet';
    }
    this.verify.hidden = !this.proof();
  }

  private renderSeats(view: RouletteView): void {
    this.seats.replaceChildren(
      ...view.seats.flatMap((seat) => {
        if (!seat) return [];
        const staked = totalOf(view.bets[seat.id] ?? []);
        const returned =
          view.phase === 'result' && this.revealed
            ? (view.lastResult?.returned[seat.id] ?? 0)
            : null;
        return [
          h(
            'div',
            { className: `hd-seat${seat.id === this.me ? ' me' : ''}` },
            h('div', { className: 'hd-name' }, seat.name ?? '…'),
            h('div', { className: 'hd-stack' }, `🪙 ${fmt(seat.chips)}`),
            h(
              'div',
              { className: 'hd-status' },
              returned !== null && staked
                ? returned > 0
                  ? `Won ${fmt(returned)}`
                  : `Lost ${fmt(staked)}`
                : staked
                  ? `Betting ${fmt(staked)}`
                  : '',
            ),
          ),
        ];
      }),
    );
  }

  private proof(): FairnessProof | null {
    const r = this.view?.lastResult;
    if (!r || !this.revealed) return null;
    return {
      game: 'roulette',
      commitment: r.commitment,
      seed: r.seed,
      replay: () => replayRoulette({ seed: r.seed, number: r.number }),
    };
  }
}
