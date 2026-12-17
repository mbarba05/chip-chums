/**
 * A random look for someone the server makes up: a patron, or a valet's guest.
 * Dressed from the shops in town, everyone a little different (some plain).
 */
import {
  ACCESSORY_COLORS,
  EYEWEAR,
  FACIAL_HAIR,
  FITS,
  HAIR_COLORS,
  HAIRSTYLES,
  HATS,
  SPECIES,
  TOPS,
  type Avatar,
} from '@chip-chums/shared';

export const FURS = ['#ff9f3a', '#f5f0e6', '#9aa0b5', '#a0703a', '#ff7aa8', '#5b5b6e', '#d9a066'];
export const OUTFITS = [
  '#3cc6c0',
  '#d9344a',
  '#4b8bff',
  '#ffc83d',
  '#7b4bd1',
  '#2fae64',
  '#ff8a3d',
];

export function randomLook(random: () => number): Avatar {
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)]!;
  const some = <T>(xs: readonly T[], chance: number) => (random() < chance ? pick(xs) : undefined);
  const avatar: Avatar = {
    species: pick(SPECIES),
    fur: pick(FURS),
    outfit: pick(OUTFITS),
    top: pick(TOPS),
    fit: pick(FITS),
    hat: some(HATS, 0.4),
    hatColor: pick(ACCESSORY_COLORS).color,
    eyewear: some(EYEWEAR, 0.3),
    hair: some(HAIRSTYLES, 0.5),
    hairColor: some(HAIR_COLORS, 0.6)?.color,
    facial: some(FACIAL_HAIR, 0.25),
  };
  for (const k of Object.keys(avatar) as (keyof Avatar)[])
    if (avatar[k] === undefined) delete avatar[k];
  return avatar;
}
