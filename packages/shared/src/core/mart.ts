/**
 * The Corner Mart: a convenience store on Main Street. Snacks and drinks
 * (paid in cash, and like the food court they sober you up a little), a
 * rack of hats and sunglasses, and scratch-off tickets at the register
 * (see lottery.ts).
 */
import type { FoodItem, FoodStall } from './food';

export const MART_SNACKS: FoodItem[] = [
  { id: 'chips', name: 'Bag of Chips', price: 3, icon: '🥔', sober: 6 },
  { id: 'candy', name: 'Candy Bar', price: 2, icon: '🍫', sober: 4 },
  { id: 'gummies', name: 'Gummy Bears', price: 3, icon: '🧸', sober: 4 },
  { id: 'nachos', name: 'Nachos', price: 6, icon: '🧀', sober: 12 },
  { id: 'hotdog', name: 'Roller Hot Dog', price: 4, icon: '🌭', sober: 12 },
  { id: 'soda', name: 'Fizzy Soda', price: 3, icon: '🥤', sober: 5, drink: true },
  { id: 'slushie', name: 'Slushie', price: 4, icon: '🧊', sober: 6, drink: true },
  { id: 'energy', name: 'Energy Drink', price: 5, icon: '⚡', sober: 20, drink: true },
  { id: 'water', name: 'Bottled Water', price: 2, icon: '💧', sober: 15, drink: true },
];

/** The mart's snack counter, sold like a food stall (but it isn't in the food court). */
export const MART_STALL: FoodStall = {
  id: 'mart',
  name: 'CORNER MART',
  color: '#2fae64',
  awning: '#ffd84d',
  cook: { species: 'raccoon', fur: '#9aa0b5', outfit: '#2fae64' },
  greeting: 'Hey there! Snacks, shades, scratchers: what’ll it be?',
  menu: MART_SNACKS,
};

/** The hats and glasses on the mart's rack (the clothing store has the rest). */
export const MART_WEAR = {
  hat: ['none', 'cap', 'beanie', 'bucket', 'headband'],
  eyewear: ['none', 'sunglasses', 'star'],
} as const;
