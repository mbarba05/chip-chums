/**
 * The bar menu: pick a drink, pay in cash. The server checks you're at the
 * counter, can pay, and aren't already holding something.
 */
import { DRINKS, DRINK_IDS, type DrinkId } from '@chip-chums/shared';
import { h } from './dom';

/** What the bartender says when you walk up, by how drunk you are. */
export function bartenderLine(name: string, stage: string): string {
  switch (stage) {
    case 'tipsy':
      return `Back again, ${name}? What'll it be?`;
    case 'drunk':
      return `Easy there, ${name}. Maybe a water?`;
    case 'wasted':
      return `${name}, buddy… I'm pouring you a water. 💧`;
    default:
      return `Hey ${name}! What can I get you?`;
  }
}

export class BarPanel {
  readonly el: HTMLElement;
  private readonly speech = h('div', { className: 'cashier-speech' });
  private readonly cashLine = h('div', { className: 'bar-cash' });
  private readonly list = h('div', { className: 'bar-menu' });
  private readonly buttons = new Map<DrinkId, HTMLButtonElement>();

  constructor(
    parent: HTMLElement,
    private readonly buy: (drink: DrinkId) => void,
    private readonly onClose: () => void,
  ) {
    for (const id of DRINK_IDS) {
      const d = DRINKS[id];
      const button = h(
        'button',
        { className: 'bar-item', onclick: () => this.buy(id) },
        h('span', { className: 'bar-emoji' }, d.emoji),
        h('span', { className: 'bar-name' }, d.name, h('small', {}, describe(id))),
        h('span', { className: 'cash' }, `$${d.price}`),
      );
      this.buttons.set(id, button);
      this.list.append(button);
    }
    this.el = h(
      'div',
      { className: 'panel cashier bar', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        h('h2', {}, '🍸 Bar'),
        h('button', { className: 'btn small', onclick: () => this.close() }, '✕'),
      ),
      this.speech,
      this.cashLine,
      this.list,
      h(
        'p',
        { className: 'cashier-note' },
        'Hold F to sip · X to put it down · paid with cash, not chips · play money only',
      ),
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(name: string, stage: string, cash: number, holding: boolean): void {
    this.el.hidden = false;
    this.speech.textContent = bartenderLine(name, stage);
    this.update(cash, holding);
  }

  /** Re-check which drinks you can afford (and whether your paws are free). */
  update(cash: number, holding: boolean): void {
    this.cashLine.innerHTML = '';
    this.cashLine.append(
      h('span', { className: 'cash' }, `💵 ${cash.toLocaleString('en-US')}`),
      holding ? h('span', { className: 'muted small' }, 'Finish your drink first') : '',
    );
    for (const [id, button] of this.buttons) button.disabled = holding || cash < DRINKS[id].price;
  }

  close(): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.onClose();
  }
}

function describe(id: DrinkId): string {
  const d = DRINKS[id];
  if (d.strength < 0) return 'Sobers you up a bit';
  const sips = d.sips === 1 ? 'one gulp' : `${d.sips} sips`;
  const kick = d.strength >= 25 ? 'strong' : d.strength >= 20 ? 'medium' : 'light';
  return `${sips} · ${kick}`;
}
