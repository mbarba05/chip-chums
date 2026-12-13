/**
 * Shops in town where your look can change after the character creator:
 * the salon dyes fur, the clothing store sells outfits. Paid in cash.
 */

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

/** The clothing store's outfits. */
export const TAILOR_OUTFITS: Swatch[] = [
  { color: '#3cc6c0', name: 'Teal Tee', price: 40 },
  { color: '#d9344a', name: 'Red Hoodie', price: 40 },
  { color: '#4b8bff', name: 'Blue Jersey', price: 40 },
  { color: '#ffc83d', name: 'Sunny Polo', price: 40 },
  { color: '#7b4bd1', name: 'Grape Jacket', price: 40 },
  { color: '#2fae64', name: 'Green Vest', price: 40 },
  { color: '#ff8fb1', name: 'Pink Sweater', price: 120 },
  { color: '#f5f5f5', name: 'White Suit', price: 200 },
  { color: '#1d1d2b', name: 'Tuxedo', price: 300 },
  { color: '#ffb000', name: 'Gold Blazer', price: 500 },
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
