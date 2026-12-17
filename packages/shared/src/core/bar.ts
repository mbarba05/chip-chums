/**
 * The bar: drinks, sipping, and how drunk you get.
 *
 * Shared by the server (which decides everything: prices, sips, how drunk
 * you are, how fast you may walk) and the client (which shows the same
 * numbers, and fades the effects out at the same rate between updates).
 *
 * Intoxication is a level from 0 to 100 that rises with each sip and wears
 * off steadily. It's stored as { level, at } and decayed on read, so nothing
 * needs to tick.
 */

export const DRINK_IDS = ['beer', 'wine', 'cocktail', 'shot', 'water'] as const;
export type DrinkId = (typeof DRINK_IDS)[number];

export interface Drink {
  id: DrinkId;
  name: string;
  emoji: string;
  /** Price in cash (not chips). */
  price: number;
  /** How many sips to finish it. */
  sips: number;
  /** Intoxication added by the whole drink (negative sobers you up). */
  strength: number;
  /** Liquid color, for the glass in your hand. */
  color: string;
  /** Glass shape. */
  glass: 'mug' | 'wine' | 'cocktail' | 'shot' | 'tumbler';
}

export const DRINKS: Record<DrinkId, Drink> = {
  beer: {
    id: 'beer',
    name: 'Beer',
    emoji: '🍺',
    price: 15,
    sips: 5,
    strength: 18,
    color: '#f2b233',
    glass: 'mug',
  },
  wine: {
    id: 'wine',
    name: 'Red Wine',
    emoji: '🍷',
    price: 25,
    sips: 4,
    strength: 22,
    color: '#8e1b3a',
    glass: 'wine',
  },
  cocktail: {
    id: 'cocktail',
    name: 'Cocktail',
    emoji: '🍹',
    price: 35,
    sips: 4,
    strength: 28,
    color: '#ff7aa8',
    glass: 'cocktail',
  },
  shot: {
    id: 'shot',
    name: 'Shot',
    emoji: '🥃',
    price: 20,
    sips: 1,
    strength: 20,
    color: '#c9741f',
    glass: 'shot',
  },
  water: {
    id: 'water',
    name: 'Water',
    emoji: '💧',
    price: 2,
    sips: 3,
    strength: -15,
    color: '#9fd8ff',
    glass: 'tumbler',
  },
};

export const BAR = {
  /** Intoxication lost per minute. A beer wears off in about 3 minutes. */
  soberPerMinute: 6,
  /** At this level your critter nods off. */
  passOutAt: 100,
  /** How long a nap lasts. */
  napMs: 8000,
  /** Level after waking from a nap. */
  afterNap: 70,
  /** Slowest walking speed when very drunk, as a fraction of normal. */
  minSpeed: 0.55,
  /** Wait between sips, so a drink can't be downed in one frame. */
  sipCooldownMs: 600,
} as const;

export interface Intoxication {
  /** Level when last changed (0–100). */
  level: number;
  /** When it was last changed, in ms. */
  at: number;
}

export const SOBER: Intoxication = { level: 0, at: 0 };

/** The level now, after wearing off since it was last changed. */
export function levelAt(state: Intoxication, now: number): number {
  const minutes = Math.max(0, now - state.at) / 60_000;
  return Math.max(0, state.level - minutes * BAR.soberPerMinute);
}

/** Intoxication after one sip of a drink. */
export function afterSip(state: Intoxication, drink: Drink, now: number): Intoxication {
  const level = levelAt(state, now) + drink.strength / drink.sips;
  return { level: Math.min(BAR.passOutAt, Math.max(0, level)), at: now };
}

export type DrunkStage = 'sober' | 'tipsy' | 'drunk' | 'wasted';

export function drunkStage(level: number): DrunkStage {
  if (level < 15) return 'sober';
  if (level < 45) return 'tipsy';
  if (level < 75) return 'drunk';
  return 'wasted';
}

/** Walking speed multiplier: full speed when sober, down to BAR.minSpeed. */
export function walkSpeedFactor(level: number): number {
  const t = Math.min(1, Math.max(0, level) / BAR.passOutAt);
  return 1 - t * (1 - BAR.minSpeed);
}

/** What other players see of you at the bar. */
export interface DrinkStatus {
  /** The drink in your hand, if any, and how full it is (0–1). */
  held: { drink: DrinkId; fill: number } | null;
  /** Food in your hand, if any (one thing in your paw at a time), and how much is left (0–1). */
  food?: { stall: string; item: string; fill: number } | null;
  /** Your intoxication, decayed client-side with levelAt from `at`. */
  intoxication: Intoxication;
  /** Napping until this server time (ms), or 0. */
  asleepUntil: number;
}
