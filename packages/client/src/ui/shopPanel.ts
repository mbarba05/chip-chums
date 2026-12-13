/**
 * The salon and the clothing store. Each shop has a few shelves (tabs):
 * hairstyles, facial hair, hair color and fur dye at Critter Cuts; tops,
 * fits, clothes colors, hats, glasses and their colors at Threads.
 *
 * Clicking things puts them in a basket and on your critter, so you can try
 * a whole look on before you pay for it all at once. The server checks
 * you're in the shop and can pay.
 */
import {
  ACCESSORY_COLORS,
  EYEWEAR_ITEMS,
  FACIAL_ITEMS,
  FIT_ITEMS,
  HAIR_COLORS,
  HAIR_ITEMS,
  HAT_ITEMS,
  MART_WEAR,
  SALON_DYES,
  TAILOR_OUTFITS,
  TOP_ITEMS,
  WARDROBE_DEFAULTS,
  priceLook,
  type Avatar,
  type LookChanges,
  type LookField,
  type ShopKind,
} from '@chip-chums/shared';
import { h } from './dom';

/** One thing on a shelf: a style (with an icon) or a color. */
interface ShelfItem {
  value: string;
  name: string;
  price: number;
  icon?: string;
  color?: string;
}

interface Shelf {
  label: string;
  field: LookField;
  items: ShelfItem[];
}

const styles = (items: { id: string; name: string; price: number; icon: string }[]): ShelfItem[] =>
  items.map((i) => ({ value: i.id, name: i.name, price: i.price, icon: i.icon }));
const colors = (items: { color: string; name: string; price: number }[]): ShelfItem[] =>
  items.map((i) => ({ value: i.color, name: i.name, price: i.price, color: i.color }));

export const SHELVES: Record<ShopKind, Shelf[]> = {
  salon: [
    { label: 'Hair', field: 'hair', items: styles(HAIR_ITEMS) },
    { label: 'Facial hair', field: 'facial', items: styles(FACIAL_ITEMS) },
    { label: 'Hair color', field: 'hairColor', items: colors(HAIR_COLORS) },
    { label: 'Fur dye', field: 'fur', items: colors(SALON_DYES) },
  ],
  tailor: [
    { label: 'Tops', field: 'top', items: styles(TOP_ITEMS) },
    { label: 'Fit', field: 'fit', items: styles(FIT_ITEMS) },
    { label: 'Color', field: 'outfit', items: colors(TAILOR_OUTFITS) },
    { label: 'Hats', field: 'hat', items: styles(HAT_ITEMS) },
    { label: 'Hat color', field: 'hatColor', items: colors(ACCESSORY_COLORS) },
    { label: 'Glasses', field: 'eyewear', items: styles(EYEWEAR_ITEMS) },
    { label: 'Frame color', field: 'eyewearColor', items: colors(ACCESSORY_COLORS) },
  ],
  // The Corner Mart's little rack.
  mart: [
    {
      label: 'Hats',
      field: 'hat',
      items: styles(HAT_ITEMS.filter((i) => (MART_WEAR.hat as readonly string[]).includes(i.id))),
    },
    {
      label: 'Shades',
      field: 'eyewear',
      items: styles(
        EYEWEAR_ITEMS.filter((i) => (MART_WEAR.eyewear as readonly string[]).includes(i.id)),
      ),
    },
  ],
};

const SHOPS: Record<ShopKind, { title: string; greeting: string }> = {
  salon: { title: '✂️ Critter Cuts', greeting: 'Take a seat! What are we doing today?' },
  tailor: { title: '👕 Threads', greeting: 'Welcome in! Try anything on, the mirror’s free.' },
  mart: { title: '🧢 Corner Mart', greeting: 'Caps and shades, right by the door!' },
};

/** What you're wearing in one part of your look (unset fields are the plain default). */
export function wearing(look: Avatar, field: LookField): string | undefined {
  return (
    (look as Partial<Record<LookField, string>>)[field] ??
    (WARDROBE_DEFAULTS as Partial<Record<LookField, string>>)[field]
  );
}

const same = (a: string | undefined, b: string) => a?.toLowerCase() === b.toLowerCase();

export class ShopPanel {
  readonly el: HTMLElement;
  private readonly title = h('h2', {});
  private readonly speech = h('div', { className: 'cashier-speech' });
  private readonly cashLine = h('div', { className: 'bar-cash' });
  private readonly tabs = h('div', { className: 'shop-tabs' });
  private readonly list = h('div', { className: 'shop-grid' });
  private readonly total = h('span', { className: 'shop-total' });
  private readonly buyButton: HTMLButtonElement;
  private readonly clearButton: HTMLButtonElement;
  private shop: ShopKind = 'salon';
  private shelf = 0;
  private basket: LookChanges = {};
  private look: Avatar | null = null;
  private cash = 0;

  constructor(
    parent: HTMLElement,
    private readonly buy: (changes: LookChanges) => void,
    /** Show a look on your critter (while trying things on), or put your own back (null). */
    private readonly preview: (look: Avatar | null) => void,
    private readonly onClose: () => void,
  ) {
    this.buyButton = h(
      'button',
      { className: 'btn primary', onclick: () => this.checkout() },
      'Buy',
    );
    this.clearButton = h(
      'button',
      { className: 'btn secondary small', onclick: () => this.setBasket({}) },
      'Clear',
    );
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
      this.tabs,
      this.list,
      h('div', { className: 'shop-checkout' }, this.total, this.clearButton, this.buyButton),
      h(
        'p',
        { className: 'cashier-note' },
        'Click to try things on · paid with cash · play money only',
      ),
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  get which(): ShopKind {
    return this.shop;
  }

  show(shop: ShopKind, look: Avatar, cash: number): void {
    this.shop = shop;
    this.shelf = 0;
    this.basket = {};
    this.el.hidden = false;
    this.title.textContent = SHOPS[shop].title;
    this.speech.textContent = SHOPS[shop].greeting;
    this.update(look, cash);
  }

  /** Your look or wallet changed (you bought something): redraw. */
  update(look: Avatar, cash: number): void {
    // Anything in the basket you now have on is bought: drop it.
    for (const [field, value] of Object.entries(this.basket))
      if (value !== undefined && same(wearing(look, field as LookField), value))
        delete this.basket[field as LookField];
    this.look = look;
    this.cash = cash;
    this.render();
  }

  private setBasket(basket: LookChanges): void {
    this.basket = basket;
    this.render();
  }

  private render(): void {
    const look = this.look;
    if (!this.open || !look) return;
    this.cashLine.replaceChildren(
      h('span', { className: 'cash' }, `💵 ${this.cash.toLocaleString('en-US')}`),
    );
    const shelves = SHELVES[this.shop];
    this.tabs.replaceChildren(
      ...shelves.map((s, i) =>
        h(
          'button',
          {
            className: `shop-tab${i === this.shelf ? ' picked' : ''}${this.basket[s.field] ? ' changed' : ''}`,
            onclick: () => {
              this.shelf = i;
              this.render();
            },
          },
          s.label,
        ),
      ),
    );
    const shelf = shelves[this.shelf]!;
    const on = wearing(look, shelf.field);
    const chosen = this.basket[shelf.field];
    this.list.replaceChildren(
      ...shelf.items.map((item) => {
        const owned = same(on, item.value);
        const picked = chosen !== undefined && same(chosen, item.value);
        return h(
          'button',
          {
            className: `shop-item${owned ? ' wearing' : ''}${picked ? ' picked' : ''}`,
            title: item.name,
            onclick: () => {
              const next = { ...this.basket };
              if (owned || picked) delete next[shelf.field];
              else next[shelf.field] = item.value;
              this.setBasket(next);
            },
          },
          item.color
            ? h('span', { className: 'shop-swatch', style: `background:${item.color}` })
            : h('span', { className: 'shop-icon' }, item.icon ?? ''),
          h('span', { className: 'shop-name' }, item.name),
          h(
            'span',
            { className: 'cash' },
            owned ? 'wearing' : item.price ? `$${item.price}` : 'free',
          ),
        );
      }),
    );
    // The total, and your critter in everything in the basket.
    const empty = !Object.keys(this.basket).length;
    const priced = empty ? null : priceLook(look, this.basket, this.shop);
    const price = priced && 'price' in priced ? priced.price : 0;
    this.total.textContent = empty
      ? 'Your basket is empty'
      : `Total: $${price.toLocaleString('en-US')}`;
    this.buyButton.disabled = empty || price > this.cash;
    this.buyButton.textContent = price > this.cash ? 'Not enough cash' : 'Buy';
    this.clearButton.disabled = empty;
    this.preview(empty ? null : ({ ...look, ...this.basket } as Avatar));
  }

  private checkout(): void {
    if (Object.keys(this.basket).length) this.buy({ ...this.basket });
  }

  close(): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.basket = {};
    this.preview(null);
    this.onClose();
  }
}
