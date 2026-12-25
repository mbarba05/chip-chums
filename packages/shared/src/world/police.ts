/**
 * Being wanted: breaking the law around town earns you stars, and stars bring police cars.
 * Get out of their sight for long enough and they give up; let one pull up beside you while
 * you're stopped and you're busted. The server decides all of it (see the server's police.ts).
 */
import { DRIVE_AREAS } from './cars';

export type Crime = 'theft' | 'alarm' | 'slap' | 'ram' | 'ramPolice';

/** What each crime adds: a hundred to a star. */
export const CRIME_HEAT: Record<Crime, number> = {
  theft: 100,
  alarm: 100,
  slap: 50,
  ram: 60,
  ramPolice: 70,
};
export const CRIME_NEWS: Record<Crime, string> = {
  theft: 'Someone reported that car stolen!',
  alarm: 'That alarm woke up the police!',
  slap: 'Someone called the police on you!',
  ram: 'Reckless driving!',
  ramPolice: 'You rammed a police car!',
};
export const MAX_STARS = 5;
export const HEAT_PER_STAR = 100;
export const starsFor = (heat: number): number =>
  Math.min(MAX_STARS, Math.floor(heat / HEAT_PER_STAR));

/** Police cars after you, and how fast they go (m/s), by stars. */
export const POLICE_CARS = [0, 1, 2, 3, 4, 5] as const;
export const POLICE_SPEED = [0, 17, 19, 21, 23, 25] as const;

/** How far off the police can spot you (m) with a clear view down the street, and without one. */
export const POLICE_SIGHT = 55;
export const POLICE_NEAR = 16;

/** How long you must keep out of sight to lose them (ms). */
export const loseAfter = (stars: number): number => 12_000 + stars * 3000;

/** A police car this close (m), and you going slower than this (m/s): this long and you're busted. */
export const BUST_REACH = 7;
export const BUST_SPEED = 3;
export const BUST_MS = 2200;
/** What it costs you, for each star (or all you've got, if that's less). */
export const FINE_PER_STAR = 100;

/** Can you see from here to there along the streets? (Buildings and gardens are in the way.) */
export function clearView(a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.ceil(d / 3);
  for (let i = 1; i < steps; i++) {
    const x = a.x + ((b.x - a.x) * i) / steps;
    const z = a.z + ((b.z - a.z) * i) / steps;
    if (!DRIVE_AREAS.some((r) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ))
      return false;
  }
  return true;
}
