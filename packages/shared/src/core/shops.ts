/**
 * Shops in town where your look can change after the character creator:
 * the salon dyes fur and does hair, the clothing store sells clothes and
 * colors (see wardrobe.ts for everything else they stock). Paid in cash.
 */
import { MART_WEAR } from './mart';
import { LOOK_FIELDS, WARDROBE_DEFAULTS, type LookField, type ShopKind } from './wardrobe';

/** Fur colors the creator offers: changing back to one of these is cheap. */
export const STARTER_FURS = ['#ff9f3a', '#f5f0e6', '#9aa0b5', '#a0703a', '#ff7aa8', '#5b5b6e'];
export const STARTER_OUTFITS = ['#3cc6c0', '#d9344a', '#4b8bff', '#ffc83d', '#7b4bd1', '#2fae64'];

export interface Swatch {
  color: string;
  name: string;
  price: number;
}

/** The salon's dyes: the starter shades, then fancier ones for more. */
export const SALON_DYES: Swatch[] = [
  { color: '#ff9f3a', name: 'Ginger', price: 60 },
  { color: '#f5f0e6', name: 'Snow', price: 60 },
  { color: '#9aa0b5', name: 'Silver', price: 60 },
  { color: '#a0703a', name: 'Cocoa', price: 60 },
  { color: '#ff7aa8', name: 'Bubblegum', price: 60 },
  { color: '#5b5b6e', name: 'Charcoal', price: 60 },
  { color: '#6fd3ff', name: 'Sky', price: 150 },
  { color: '#b58cff', name: 'Lavender', price: 150 },
  { color: '#7be08a', name: 'Mint', price: 150 },
  { color: '#ffe066', name: 'Lemon', price: 150 },
  { color: '#e04a4a', name: 'Cherry', price: 250 },
  { color: '#2b2440', name: 'Midnight', price: 250 },
];

/** The clothing store's colors for your clothes (the style is separate: see TOP_ITEMS). */
export const TAILOR_OUTFITS: Swatch[] = [
  { color: '#3cc6c0', name: 'Teal', price: 40 },
  { color: '#d9344a', name: 'Red', price: 40 },
  { color: '#4b8bff', name: 'Blue', price: 40 },
  { color: '#ffc83d', name: 'Sunny', price: 40 },
  { color: '#7b4bd1', name: 'Grape', price: 40 },
  { color: '#2fae64', name: 'Green', price: 40 },
  { color: '#ff8fb1', name: 'Pink', price: 120 },
  { color: '#f5f5f5', name: 'White', price: 200 },
  { color: '#1d1d2b', name: 'Tuxedo Black', price: 300 },
  { color: '#ffb000', name: 'Gold', price: 500 },
];

export type LookPart = 'fur' | 'outfit';

/** What a shop sells, by the part of your look it changes. */
export const SHOP_CATALOG: Record<LookPart, { station: 'salon' | 'tailor'; swatches: Swatch[] }> = {
  fur: { station: 'salon', swatches: SALON_DYES },
  outfit: { station: 'tailor', swatches: TAILOR_OUTFITS },
};

/** The swatch for a color, or undefined if that shop doesn't sell it. */
export function findSwatch(part: LookPart, color: string): Swatch | undefined {
  return SHOP_CATALOG[part].swatches.find((s) => s.color.toLowerCase() === color.toLowerCase());
}

/** Which shop changes a part of a look. */
export function shopFor(field: LookField): ShopKind {
  if (field === 'fur') return 'salon';
  if (field === 'outfit') return 'tailor';
  return LOOK_FIELDS[field].shop;
}

export type LookChanges = Partial<Record<LookField, string>>;

/**
 * What a basket of changes costs at one shop, given what you're wearing.
 * Changes to what you already have are ignored; anything the shop doesn't
 * sell (or another shop's business) is refused.
 */
export function priceLook(
  current: Partial<Record<LookField, string | undefined>>,
  changes: LookChanges,
  shop: ShopKind,
): { price: number; changed: LookField[] } | { error: string } {
  let price = 0;
  const changed: LookField[] = [];
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) continue;
    const field = key as LookField;
    if (field !== 'fur' && field !== 'outfit' && !(field in LOOK_FIELDS))
      return { error: 'They don’t sell that here' };
    if (shop === 'mart') {
      // The mart's rack: a few hats and shades.
      const rack = (MART_WEAR as Record<string, readonly string[]>)[field];
      if (!rack) return { error: 'They don’t do that here' };
      if (!rack.includes(value)) return { error: 'They don’t sell that here' };
    } else if (shopFor(field) !== shop) return { error: 'They don’t do that here' };
    const now = current[field] ?? (WARDROBE_DEFAULTS as Record<string, string | undefined>)[field];
    if (now?.toLowerCase() === value.toLowerCase()) continue;
    let cost: number | undefined;
    if (field === 'fur' || field === 'outfit') cost = findSwatch(field, value)?.price;
    else {
      const { items, key: by } = LOOK_FIELDS[field];
      const found = (items as readonly Record<string, unknown>[]).find(
        (i) => String(i[by]).toLowerCase() === value.toLowerCase(),
      );
      cost = found ? (found.price as number) : undefined;
    }
    if (cost === undefined) return { error: 'They don’t sell that here' };
    price += cost;
    changed.push(field);
  }
  if (!changed.length) return { error: 'That’s what you’ve got on already' };
  return { price, changed };
}
