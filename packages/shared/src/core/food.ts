/**
 * The food court: six stalls in a wing off the casino floor, each with a
 * short menu, paid in cash. Food is a treat and a remedy: every bite takes
 * the edge off a few too many drinks.
 *
 * What you buy is handed to you: you hold it (like a drink) and eat it a bite
 * at a time, F for a bite or held down to keep eating till it's gone.
 */

import { FRIDGE, KITCHEN } from './homeFood';
import { MART_STALL } from './mart';

export interface FoodItem {
  id: string;
  name: string;
  price: number;
  icon: string;
  /** How much a whole serving sobers you up (intoxication points). */
  sober: number;
  /** Drunk rather than eaten (a soda, a coffee): sips, not bites. */
  drink?: true;
}

/**
 * How many bites (or sips) a serving takes: a cookie's three, a whole pie eight. Enough
 * that eating something lasts a moment, not a couple of clicks.
 */
export function bitesOf(item: FoodItem): number {
  return Math.max(3, Math.min(8, Math.round(item.sober / 7) + 2));
}

/** The time between bites, while you chew. */
export const BITE_COOLDOWN_MS = 650;

export interface FoodStall {
  id: string;
  name: string;
  /** The stall's colors: its counter and awning. */
  color: string;
  awning: string;
  /** The cook behind the counter. */
  cook: { species: 'cat' | 'bunny' | 'raccoon' | 'bear' | 'fox'; fur: string; outfit: string };
  greeting: string;
  menu: FoodItem[];
}

export const FOOD_STALLS: FoodStall[] = [
  {
    id: 'pizza',
    name: 'PAW PIZZA',
    color: '#d9344a',
    awning: '#2fae64',
    cook: { species: 'bear', fur: '#a0703a', outfit: '#f5f5f5' },
    greeting: 'Fresh outta the oven!',
    menu: [
      { id: 'slice', name: 'Pizza Slice', price: 12, icon: '🍕', sober: 15 },
      { id: 'pie', name: 'Whole Pie', price: 40, icon: '🫓', sober: 45 },
    ],
  },
  {
    id: 'burger',
    name: 'BURGER BARN',
    color: '#e8742a',
    awning: '#ffc83d',
    cook: { species: 'raccoon', fur: '#9aa0b5', outfit: '#d9344a' },
    greeting: 'Order up! What’ll it be?',
    menu: [
      { id: 'burger', name: 'Cheeseburger', price: 18, icon: '🍔', sober: 25 },
      { id: 'fries', name: 'Fries', price: 8, icon: '🍟', sober: 10 },
      { id: 'hotdog', name: 'Hot Dog', price: 10, icon: '🌭', sober: 12 },
    ],
  },
  {
    id: 'noodles',
    name: 'NOODLE NOOK',
    color: '#9a5530',
    awning: '#ffd84d',
    cook: { species: 'cat', fur: '#f5f0e6', outfit: '#1d1d2b' },
    greeting: 'Slurp responsibly!',
    menu: [
      { id: 'ramen', name: 'Ramen', price: 16, icon: '🍜', sober: 25 },
      { id: 'dumplings', name: 'Dumplings', price: 12, icon: '🥟', sober: 15 },
      { id: 'sushi', name: 'Sushi', price: 22, icon: '🍣', sober: 20 },
    ],
  },
  {
    id: 'tacos',
    name: 'TACO TOWN',
    color: '#2fae64',
    awning: '#ff5fb0',
    cook: { species: 'fox', fur: '#ff9f3a', outfit: '#ffc83d' },
    greeting: '¡Hola! Tacos for the table?',
    menu: [
      { id: 'taco', name: 'Taco', price: 9, icon: '🌮', sober: 12 },
      { id: 'burrito', name: 'Burrito', price: 15, icon: '🌯', sober: 25 },
    ],
  },
  {
    id: 'scoops',
    name: 'SCOOPS',
    color: '#ff8fb1',
    awning: '#6fd3ff',
    cook: { species: 'bunny', fur: '#ff7aa8', outfit: '#6fd3ff' },
    greeting: 'Sprinkles are free!',
    menu: [
      { id: 'cone', name: 'Ice Cream', price: 7, icon: '🍦', sober: 5 },
      { id: 'sundae', name: 'Sundae', price: 14, icon: '🍨', sober: 8 },
      { id: 'cake', name: 'Cake Slice', price: 11, icon: '🍰', sober: 8 },
    ],
  },
  {
    id: 'coffee',
    name: 'BEAN THERE',
    color: '#6b3f22',
    awning: '#f5f0e6',
    cook: { species: 'bear', fur: '#5b5b6e', outfit: '#2fae64' },
    greeting: 'Need a pick-me-up?',
    menu: [
      { id: 'coffee', name: 'Coffee', price: 6, icon: '☕', sober: 30, drink: true },
      { id: 'donut', name: 'Donut', price: 5, icon: '🍩', sober: 8 },
      { id: 'cookie', name: 'Cookie', price: 4, icon: '🍪', sober: 5 },
    ],
  },
];

/** The ice cream stall out on the pier: sold like the food court's (its place is in pier.ts). */
export const PIER_STALL: FoodStall = {
  id: 'pier',
  name: 'PIER SCOOPS',
  color: '#ff8fb1',
  awning: '#fff1d6',
  cook: { species: 'cat', fur: '#f5f0e6', outfit: '#8fe3c8' },
  greeting: 'Quick, before it melts! Which one?',
  menu: [
    { id: 'pop', name: 'Rainbow Pop', price: 5, icon: '🌈', sober: 4 },
    { id: 'strawberry', name: 'Strawberry Cone', price: 7, icon: '🍓', sober: 5 },
    { id: 'mint', name: 'Mint Cone', price: 7, icon: '🌿', sober: 5 },
    { id: 'choc', name: 'Choc-Vanilla Double', price: 11, icon: '🍫', sober: 9 },
    { id: 'pileup', name: 'Triple Pile-Up', price: 16, icon: '🍦', sober: 16 },
  ],
};

/** Anything you can be handed, wherever it's from: a stall, the mart, or your own kitchen. */
export const findFood = (stall: string, item: string) => {
  const from: Array<Pick<FoodStall, 'id' | 'name' | 'menu'>> = [
    ...FOOD_STALLS,
    PIER_STALL,
    MART_STALL,
    FRIDGE,
    KITCHEN,
  ];
  const s = from.find((x) => x.id === stall);
  return s ? { stall: s, item: s.menu.find((i) => i.id === item) } : undefined;
};
