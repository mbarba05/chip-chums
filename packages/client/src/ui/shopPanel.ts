/**
 * The salon and the clothing store: pick a fur dye or an outfit, pay in cash.
 * Your critter wears the one you point at while you browse, so you can see it
 * before you buy; the server checks you're in the shop and can pay.
 */
import { SHOP_CATALOG, type Avatar, type LookPart, type Swatch } from '@chip-chums/shared';
import { h } from './dom';

const SHOPS: Record<LookPart, { title: string; greeting: string; verb: string }> = {
  fur: { title: '✂️ Critter Cuts', greeting: 'Fancy a new color? Sit back, relax!', verb: 'Dye' },
  outfit: {
    title: '👕 Threads',
    greeting: 'Welcome in! Everything’s fresh off the rack.',
    verb: 'Buy',
  },
};

export class ShopPanel {
  readonly el: HTMLElement;
  private readonly title = h('h2', {});
  private readonly speech = h('div', { className: 'cashier-speech' });
  private readonly cashLine = h('div', { className: 'bar-cash' });
  private readonly list = h('div', { className: 'shop-grid' });
  private part: LookPart = 'fur';
  private look: Avatar | null = null;
  private cash = 0;

  constructor(
    parent: HTMLElement,
    private readonly buy: (part: LookPart, swatch: Swatch) => void,
    /** Show a look on your critter (while browsing), or put your own back (null). */
    private readonly preview: (look: Avatar | null) => void,
    private readonly onClose: () => void,
  ) {
    this.el = h(
      'div',
      { className: 'panel cashier shop', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        this.title,
        h('button', { className: 'btn small', onclick: () => this.close() }, '✕'),
      ),
      this.speech,
      this.cashLine,
      this.list,
      h(
        'p',
        { className: 'cashier-note' },
        'Point at one to try it on · paid with cash · play money only',
      ),
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  get which(): LookPart {
    return this.part;
  }

  show(part: LookPart, look: Avatar, cash: number): void {
    this.part = part;
    this.el.hidden = false;
    this.title.textContent = SHOPS[part].title;
    this.speech.textContent = SHOPS[part].greeting;
    this.update(look, cash);
  }

  /** Your look or wallet changed (you bought something): redraw. */
  update(look: Avatar, cash: number): void {
    this.look = look;
    this.cash = cash;
    if (!this.open) return;
    this.cashLine.replaceChildren(
      h('span', { className: 'cash' }, `💵 ${cash.toLocaleString('en-US')}`),
    );
    this.list.replaceChildren(
      ...SHOP_CATALOG[this.part].swatches.map((s) => {
        const wearing = look[this.part].toLowerCase() === s.color.toLowerCase();
        const button = h(
          'button',
          {
            className: `shop-item${wearing ? ' wearing' : ''}`,
            disabled: wearing || cash < s.price,
            title: `${SHOPS[this.part].verb} ${s.name}`,
            onclick: () => this.buy(this.part, s),
            onmouseenter: () => this.preview({ ...look, [this.part]: s.color }),
            onmouseleave: () => this.preview(null),
          },
          h('span', { className: 'shop-swatch', style: `background:${s.color}` }),
          h('span', { className: 'shop-name' }, s.name),
          h('span', { className: 'cash' }, wearing ? 'wearing' : `$${s.price}`),
        );
        return button;
      }),
    );
  }

  close(): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.preview(null);
    this.onClose();
  }
}
