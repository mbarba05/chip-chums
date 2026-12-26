/**
 * Dents: what crashes do to a car. Only for show (it drives the same), and kept by the server
 * so everyone sees the same wreck: how bad each end and side of it is, up to three. New paint
 * or the hammer at Chip Customs gets them out.
 */
export const CAR_SIDES = ['front', 'back', 'left', 'right'] as const;
export type CarSide = (typeof CAR_SIDES)[number];
/** Front, back, left, right: 0 (fine) to 3 (a wreck). */
export type CarDents = [number, number, number, number];
export const WORST_DENT = 3;
/** What it costs to have them all beaten out. */
export const REPAIR_PRICE = 75;

/** Which part of a car faces a point. */
export function sideFacing(
  car: { x: number; z: number; rotY: number },
  from: { x: number; z: number },
): CarSide {
  const [dx, dz] = [from.x - car.x, from.z - car.z];
  const [fx, fz] = [Math.sin(car.rotY), Math.cos(car.rotY)];
  const ahead = dx * fx + dz * fz;
  // (Left of the way it's facing is (fz, -fx).)
  const left = dx * fz - dz * fx;
  // It's about twice as long as it's wide.
  if (Math.abs(ahead) > Math.abs(left) * 1.6) return ahead > 0 ? 'front' : 'back';
  return left > 0 ? 'left' : 'right';
}

/** Another knock there: `hard` 0 to 1. */
export function dented(dents: CarDents | undefined, side: CarSide, hard: number): CarDents {
  const next: CarDents = [...(dents ?? [0, 0, 0, 0])];
  const i = CAR_SIDES.indexOf(side);
  next[i] = Math.min(WORST_DENT, next[i]! + (hard > 0.65 ? 2 : 1));
  return next;
}

/** So badly bashed in at the front that it's smoking. */
export const isSmoking = (dents: CarDents | undefined): boolean =>
  !!dents && dents[0] >= WORST_DENT;
