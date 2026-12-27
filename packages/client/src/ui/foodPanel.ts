/**
 * A food stall's menu: pick something, pay in cash, eat it on the spot. The
 * server checks you're at the counter and can pay.
 */
import { FOOD_STALLS, MART_STALL, PIER_STALL, type FoodStall } from '@chip-chums/shared';
import { h } from './dom';

export class FoodPanel {
  readonly el: HTMLElement;
  private readonly title = h('h2', {});
  private readonly speech = h('div', { className: 'cashier-speech' });
  private readonly cashLine = h('div', { className: 'bar-cash' });
  private readonly list = h('div', { className: 'bar-menu' });
  private stall: FoodStall | null = null;
  private readonly prices = new Map<HTMLButtonElement, number>();

  constructor(
    parent: HTMLElement,
    private readonly buy: (stall: string, item: string) => void,
    private readonly onClose: () => void,
  ) {
    this.el = h(
      'div',
      { className: 'panel cashier bar food', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        this.title,
        h('button', { className: 'btn small', onclick: () => this.close() }, '✕'),
      ),
      this.speech,
      this.cashLine,
      this.list,
      h('p', { className: 'cashier-note' }, 'Paid with cash, not chips · food sobers you up a bit'),
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  /** The stall whose menu is showing. */
  get which(): string | null {
    return this.open ? (this.stall?.id ?? null) : null;
  }

  /** The station you order from at that stall (the mart's is its counter). */
  get station(): string | null {
    const id = this.which;
    return id === null ? null : id === MART_STALL.id ? 'mart' : `food-${id}`;
  }

  show(stallId: string, cash: number): void {
    const stall = [...FOOD_STALLS, PIER_STALL, MART_STALL].find((s) => s.id === stallId);
    if (!stall) return;
    this.stall = stall;
    this.el.hidden = false;
    this.title.textContent = stall.name;
    this.speech.textContent = stall.greeting;
    this.list.replaceChildren();
    this.prices.clear();
    for (const item of stall.menu) {
      const button = h(
        'button',
        { className: 'bar-item', onclick: () => this.buy(stall.id, item.id) },
        h('span', { className: 'bar-emoji' }, item.icon),
        h('span', { className: 'bar-name' }, item.name, h('small', {}, sobering(item.sober))),
        h('span', { className: 'cash' }, `$${item.price}`),
      );
      this.prices.set(button, item.price);
      this.list.append(button);
    }
    this.update(cash);
  }

  /** Re-check what you can afford. */
  update(cash: number): void {
    this.cashLine.replaceChildren(
      h('span', { className: 'cash' }, `💵 ${cash.toLocaleString('en-US')}`),
    );
    for (const [button, price] of this.prices) button.disabled = cash < price;
  }

  close(): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.onClose();
  }
}

/** A word on how filling something is. */
export function sobering(sober: number): string {
  if (sober >= 40) return 'A feast · sobers you right up';
  if (sober >= 20) return 'Filling · sobers you up';
  if (sober >= 10) return 'A snack · takes the edge off';
  return 'A treat';
}
