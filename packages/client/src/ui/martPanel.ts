/**
 * The Corner Mart's register: the snack counter and the rack of caps and
 * shades open their own panels, and the scratch-off tickets are sold right
 * here (each one pops up to be scratched; see scratchCard.ts).
 */
import {
  SCRATCH_TICKETS,
  SCRATCH_TICKET_IDS,
  ticketAmounts,
  type ScratchTicketId,
} from '@chip-chums/shared';
import { h } from './dom';

export interface MartActions {
  snacks(): void;
  wear(): void;
  ticket(id: ScratchTicketId): void;
}

export class MartPanel {
  readonly el: HTMLElement;
  private readonly cashLine = h('div', { className: 'bar-cash' });
  private readonly prices = new Map<HTMLButtonElement, number>();

  constructor(
    parent: HTMLElement,
    private readonly actions: MartActions,
  ) {
    const tickets = h('div', { className: 'bar-menu' });
    for (const id of SCRATCH_TICKET_IDS) {
      const t = SCRATCH_TICKETS[id];
      const top = Math.max(...ticketAmounts(t.price));
      const button = h(
        'button',
        { className: 'bar-item', onclick: () => this.actions.ticket(id) },
        h('span', { className: 'bar-emoji' }, t.icon),
        h(
          'span',
          { className: 'bar-name' },
          t.name,
          h('small', {}, `Match 3 to win · top prize $${top.toLocaleString('en-US')}`),
        ),
        h('span', { className: 'cash' }, `$${t.price}`),
      );
      this.prices.set(button, t.price);
      tickets.append(button);
    }
    this.el = h(
      'div',
      { className: 'panel cashier bar mart', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        h('h2', {}, '🏪 Corner Mart'),
        h('button', { className: 'btn small', onclick: () => this.close() }, '✕'),
      ),
      h(
        'div',
        { className: 'cashier-speech' },
        'Hey there! Snacks, shades, scratchers: what’ll it be?',
      ),
      this.cashLine,
      h(
        'div',
        { className: 'mart-aisles' },
        h(
          'button',
          { className: 'btn', onclick: () => this.actions.snacks() },
          '🍫 Snacks & drinks',
        ),
        h('button', { className: 'btn', onclick: () => this.actions.wear() }, '🧢 Caps & shades'),
      ),
      h('h3', { className: 'mart-heading' }, '🎟️ Scratch-off tickets'),
      tickets,
      h(
        'p',
        { className: 'cashier-note' },
        'Paid with cash · play money only · scratch to see if you won',
      ),
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(cash: number): void {
    this.el.hidden = false;
    this.update(cash);
  }

  update(cash: number): void {
    this.cashLine.replaceChildren(
      h('span', { className: 'cash' }, `💵 ${cash.toLocaleString('en-US')}`),
    );
    for (const [button, price] of this.prices) button.disabled = cash < price;
  }

  close(): void {
    this.el.hidden = true;
  }
}
