/**
 * Being wanted: breaking the law around town earns you stars, and stars bring police cars.
 * A quiet car theft goes unnoticed; a car alarm brings a police car to see what happened, but
 * they don't know it was you unless they find you hanging about (or saw you do it).
 * Get out of their sight for long enough and they give up. Stop, or go on foot, and an officer
 * gets out and runs at you: let them get hold of you and you're busted. The server decides all of it (see the server's police.ts).
 */
import { DRIVE_AREAS } from './cars';
import { onGrass } from './grass';
import { inSea, onPier } from './sea';

export type Crime =
  | 'theft'
  | 'carjack'
  | 'alarm'
  | 'slap'
  | 'ram'
  | 'ramPolice'
  | 'slapPolice'
  | 'shooting'
  | 'shootPolice'
  | 'tipOff'
  | 'smuggling'
  | 'bankAlarm'
  | 'heist';

/** What each crime adds: a hundred to a star. */
export const CRIME_HEAT: Record<Crime, number> = {
  theft: 100,
  carjack: 100,
  alarm: 100,
  slap: 50,
  ram: 60,
  ramPolice: 70,
  slapPolice: 100,
  shooting: 100,
  shootPolice: 150,
  tipOff: 100,
  smuggling: 200,
  bankAlarm: 200,
  heist: 400,
};
export const CRIME_NEWS: Record<Crime, string> = {
  theft: 'The police saw you take that car!',
  carjack: 'You threw someone out of their car: they called the police!',
  alarm: 'The police saw you breaking in!',
  slap: 'Someone called the police on you!',
  ram: 'Reckless driving!',
  ramPolice: 'You rammed a police car!',
  slapPolice: 'You hit a police officer!',
  shooting: 'Shots fired! Someone called the police!',
  shootPolice: 'You shot at the police!',
  tipOff: 'Somebody talked: the police are looking for you!',
  smuggling: 'The night watchman saw you: the police are after that crate!',
  bankAlarm: 'You set off the bank’s alarm!',
  heist: 'The Acorn Bank’s being robbed! Every car in town’s on its way!',
};
export const MAX_STARS = 5;
export const HEAT_PER_STAR = 100;
export const starsFor = (heat: number): number =>
  Math.min(MAX_STARS, Math.floor(heat / HEAT_PER_STAR));

/** Police cars after you, and how fast they go (m/s), by stars. */
export const POLICE_CARS = [0, 1, 2, 3, 4, 5] as const;
export const POLICE_SPEED = [0, 17, 19, 21, 23, 25] as const;

/** How far off the police can spot you (m) with a clear view down the street, and without one. */
export const POLICE_SIGHT = 45;
export const POLICE_NEAR = 16;

/** How long you must keep out of sight to lose them (ms). */
export const loseAfter = (stars: number): number => 8000 + stars * 2000;

/** An alarm's gone off: this long before a police car sets out (ms). */
export const CALL_MS = 5000;
/** It has a look round for this long once it's there (ms), then puts it down to nothing. */
export const LOOK_MS = 9000;
/** Whoever did it, still this near the car (m) and in plain view for this long (ms), is caught out. */
export const SUSPECT_REACH = 28;
export const SUSPECT_MS = 1500;

/** An officer runs this fast (m/s), by stars: quicker than a walk, but not than a good sprint. */
export const OFFICER_SPEED = [6.5, 7, 7.4, 7.8, 8.2, 8.6] as const;
/** On foot, they've to keep this near you (m) for this long (ms) to bust you. */
export const GRAB_REACH = 1.6;
export const GRAB_MS = 800;
/** In a car going slower than this (m/s), they've to be this near its body (m) to drag you out. */
export const BUST_SPEED = 3;
export const DOOR_REACH = 1.1;
export const DRAG_OUT_MS = 1100;
/** From this many stars they'll ram you into a spin, but not again for this long (ms). */
export const RAM_STARS = 2;
export const RAM_AGAIN_MS = 8000;
/**
 * From this many stars they shoot. An officer stands still to, from this near (m); each shot
 * takes this long to line up (ms), does this much, and is likelier to miss far off or if
 * you're running (about half the time, at a sprint). Out of health, you're busted.
 */
export const SHOOT_STARS = 3;
export const OFFICER_RANGE = { from: 3, to: 13 };
export const OFFICER_SHOT_MS = 950;
export const OFFICER_DAMAGE = 9;
export const officerAim = (d: number, speed: number): number =>
  Math.max(0.3, 0.85 - d * 0.02 - speed * 0.02);
/**
 * From this many stars they block the road ahead of anyone getting away by car: police cars
 * parked across it, by stars. Two leave a gap to one side; three leave only the sidewalks.
 */
export const BLOCK_STARS = 3;
export const BLOCK_CARS = [0, 0, 0, 2, 3, 3] as const;
/** What it costs you, for each star (or all you've got, if that's less). */
export const FINE_PER_STAR = 100;

/** Can you see from here to there, along the streets, the open grass and out to sea? (Not through buildings.) */
export function clearView(a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.ceil(d / 3);
  for (let i = 1; i < steps; i++) {
    const x = a.x + ((b.x - a.x) * i) / steps;
    const z = a.z + ((b.z - a.z) * i) / steps;
    if (
      !DRIVE_AREAS.some((r) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) &&
      !onGrass(x, z) &&
      !inSea(x, z) &&
      !onPier(x, z)
    )
      return false;
  }
  return true;
}
