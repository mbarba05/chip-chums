/**
 * Food at home: snacks out of your fridge (free), and dishes you cook at your kitchen. A dish
 * costs its ingredients, and comes out as well as you time it: take it off the heat too late
 * and it's burnt. It's all held and eaten like any other food (see food.ts), so `price` is what
 * a serving is worth to your health.
 */
import type { FoodItem } from './food';

export const FRIDGE = {
  id: 'fridge',
  name: 'Fridge',
  menu: [
    { id: 'water', name: 'Cold Water', price: 2, icon: '💧', sober: 15, drink: true },
    { id: 'juice', name: 'Orange Juice', price: 3, icon: '🧃', sober: 10, drink: true },
    { id: 'milk', name: 'Glass of Milk', price: 3, icon: '🥛', sober: 12, drink: true },
    { id: 'apple', name: 'Apple', price: 3, icon: '🍎', sober: 8 },
    { id: 'cheese', name: 'Cheese', price: 4, icon: '🧀', sober: 10 },
    { id: 'pizza', name: 'Cold Pizza', price: 5, icon: '🍕', sober: 14 },
  ] as FoodItem[],
};

export interface Dish extends FoodItem {
  /** What the ingredients cost. */
  cost: number;
  /** How long it's on the heat, start to burnt through (seconds). */
  seconds: number;
}
export const DISHES: readonly Dish[] = [
  { id: 'eggs', name: 'Fried Eggs', cost: 4, price: 10, icon: '🍳', sober: 14, seconds: 5 },
  { id: 'pancakes', name: 'Pancakes', cost: 6, price: 14, icon: '🥞', sober: 18, seconds: 4 },
  { id: 'soup', name: 'Veggie Soup', cost: 8, price: 18, icon: '🍲', sober: 26, seconds: 7 },
  { id: 'spaghetti', name: 'Spaghetti', cost: 10, price: 22, icon: '🍝', sober: 30, seconds: 6 },
  { id: 'steak', name: 'Steak Dinner', cost: 18, price: 32, icon: '🥩', sober: 36, seconds: 3.5 },
];

/** How a dish came out: perfectly, fine, or burnt. */
export const COOKED = ['best', 'good', 'burnt'] as const;
export type Cooked = (typeof COOKED)[number];

/** When it's ready, and when it's just right, as a share of its time on the heat. */
export const READY = { from: 0.58, to: 0.88 };
export const JUST_RIGHT = { from: 0.7, to: 0.79 };
/** How it'd be, taken off this far through (null: still raw). */
export function cookedAt(share: number): Cooked | null {
  if (share < READY.from) return null;
  if (share > READY.to) return 'burnt';
  return share >= JUST_RIGHT.from && share <= JUST_RIGHT.to ? 'best' : 'good';
}

/** What you're handed: a serving's id, by dish and how it came out. */
export const servingId = (dish: string, how: Cooked): string =>
  how === 'good' ? dish : `${dish}-${how}`;

export const KITCHEN = {
  id: 'kitchen',
  name: 'Kitchen',
  menu: DISHES.flatMap(({ id, name, price, icon, sober }): FoodItem[] => [
    { id, name, price, icon, sober },
    {
      id: servingId(id, 'best'),
      name: `Perfect ${name}`,
      price: price * 2,
      icon,
      sober: sober + 10,
    },
    { id: servingId(id, 'burnt'), name: `Burnt ${name}`, price: 2, icon, sober: 5 },
  ]),
};
