/**
 * What Chip Customs can do to a car of yours: paint, rims, a glow underneath, and a faster
 * engine. The client tries things on with this; the server prices and checks them with it.
 */
import { CAR_MODELS, type CarModel, type CarModelId } from './cars';
import { REPAIR_PRICE } from './dents';

/** The paint they keep in, dearest last. */
export const PAINTS = [
  { color: '#e8414b', name: 'Cherry', price: 250 },
  { color: '#ff8a3d', name: 'Tangerine', price: 250 },
  { color: '#ffc83d', name: 'Taxi', price: 250 },
  { color: '#2fae64', name: 'Clover', price: 250 },
  { color: '#3cc6c0', name: 'Lagoon', price: 250 },
  { color: '#4b8bff', name: 'Blueberry', price: 250 },
  { color: '#7b4bd1', name: 'Grape', price: 250 },
  { color: '#ff5fa2', name: 'Bubblegum', price: 250 },
  { color: '#f3f0ff', name: 'Pearl', price: 400 },
  { color: '#8f96a8', name: 'Silver', price: 400 },
  { color: '#16141f', name: 'Midnight', price: 400 },
  { color: '#d4a02a', name: 'Jackpot Gold', price: 1500 },
] as const;

/** Rims. Plain ones come with the car. */
export const RIMS = {
  chrome: { name: 'Mirror chrome', price: 300, color: '#eef1f7' },
  black: { name: 'Blackout', price: 300, color: '#1b1a22' },
  red: { name: 'Hot red', price: 400, color: '#e02f3c' },
  blue: { name: 'Ice blue', price: 400, color: '#4fc3ff' },
  gold: { name: 'Solid gold', price: 1200, color: '#f0b53a' },
} as const;
export type RimId = keyof typeof RIMS;
export const RIM_IDS = Object.keys(RIMS) as [RimId, ...RimId[]];

/** Neon underneath. */
export const GLOWS = {
  pink: { name: 'Pink', price: 600, color: '#ff4fa3' },
  blue: { name: 'Blue', price: 600, color: '#3fa9ff' },
  green: { name: 'Green', price: 600, color: '#4dff88' },
  purple: { name: 'Purple', price: 600, color: '#a566ff' },
  gold: { name: 'Gold', price: 600, color: '#ffc23d' },
  rainbow: { name: 'Rainbow', price: 2000, color: '#ff4fa3' },
} as const;
export type GlowId = keyof typeof GLOWS;
export const GLOW_IDS = Object.keys(GLOWS) as [GlowId, ...GlowId[]];

/** Engine tunes, each on top of the last: the price of a step is a share of the car's own. */
export const TUNES = [
  { name: 'Stage 1', share: 0.3, speed: 1.05, accel: 1.12 },
  { name: 'Stage 2', share: 0.5, speed: 1.1, accel: 1.25 },
  { name: 'Stage 3', share: 0.8, speed: 1.16, accel: 1.4 },
] as const;
export type TuneLevel = 0 | 1 | 2 | 3;

/** What's been done to a car (nothing, for one as it came). */
export interface CarMods {
  rims?: RimId;
  glow?: GlowId;
  tune?: 1 | 2 | 3;
}
/** How a car looks and goes. */
export interface CarLook extends CarMods {
  color: string;
}
/** What to have done: only what's in it changes. Null takes something off. */
export interface CarWork {
  color?: string | undefined;
  rims?: RimId | null | undefined;
  glow?: GlowId | null | undefined;
  tune?: 1 | 2 | 3 | undefined;
  /** Beat the dents out. (They go with new paint, too.) */
  fix?: true | undefined;
}

/** Just the mods, out of anything that has them. */
export const modsOf = ({ rims, glow, tune }: CarMods): CarMods => ({
  ...(rims ? { rims } : {}),
  ...(glow ? { glow } : {}),
  ...(tune ? { tune } : {}),
});

/** A car's model as this one drives: quicker, if its engine's been tuned. */
export function tunedModel(car: { model: CarModelId } & CarMods): CarModel {
  const model = CAR_MODELS[car.model];
  const tune = car.tune && TUNES[car.tune - 1];
  if (!tune) return model;
  return { ...model, maxSpeed: model.maxSpeed * tune.speed, accel: model.accel * tune.accel };
}

export const tunePrice = (model: CarModelId, level: 1 | 2 | 3): number =>
  Math.round((CAR_MODELS[model].price * TUNES[level - 1]!.share) / 10) * 10;

const paintOf = (color: string) =>
  PAINTS.find((p) => p.color.toLowerCase() === color.toLowerCase());

/**
 * What some work on a car costs, and how it'll be after; or null if they can't do it (a paint
 * they don't have, an engine tuned back down). What's already so is free; taking things off is too.
 */
export function carWork(
  car: { model: CarModelId } & CarLook,
  work: CarWork,
): { look: CarLook; price: number } | null {
  const look: CarLook = { color: car.color, ...modsOf(car) };
  let price = work.fix ? REPAIR_PRICE : 0;
  if (work.color !== undefined && work.color.toLowerCase() !== car.color.toLowerCase()) {
    const paint = paintOf(work.color);
    if (!paint) return null;
    look.color = paint.color;
    price += paint.price;
  }
  if (work.rims === null) delete look.rims;
  else if (work.rims && work.rims !== car.rims) {
    look.rims = work.rims;
    price += RIMS[work.rims].price;
  }
  if (work.glow === null) delete look.glow;
  else if (work.glow && work.glow !== car.glow) {
    look.glow = work.glow;
    price += GLOWS[work.glow].price;
  }
  if (work.tune !== undefined) {
    const now = car.tune ?? 0;
    if (work.tune < now) return null;
    for (const level of [1, 2, 3] as const)
      if (level > now && level <= work.tune) price += tunePrice(car.model, level);
    look.tune = work.tune;
  }
  return { look, price };
}

/** The same paint, rims, glow and engine. */
export const sameLook = (a: CarLook, b: CarLook): boolean =>
  a.color.toLowerCase() === b.color.toLowerCase() &&
  a.rims === b.rims &&
  a.glow === b.glow &&
  a.tune === b.tune;
