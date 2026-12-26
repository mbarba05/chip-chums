/**
 * Character part catalog.
 *
 * A character is assembled from named parts: ears, tail, face markings and
 * accessories. Each species picks default parts; accessories are optional
 * extras. Adding a new hairstyle, hat or scar later means adding one entry
 * here, nothing else changes.
 */
import type { Species } from '@chip-chums/shared';

export type EarStyle = 'pointy' | 'long' | 'round';
export type TailStyle = 'curl' | 'puff' | 'bushy' | 'ringed' | 'stub';
export type FaceMarking = 'none' | 'mask';
/** The shape of the muzzle and nose: what makes a face read as one animal at a glance. */
export type SnoutStyle = 'button' | 'long' | 'round' | 'pointed' | 'bunny';
export type AccessoryId = 'dealerVisor' | 'heartShades' | 'bowTie';

export interface SpeciesParts {
  ears: EarStyle;
  /** Ear size (1 = normal). */
  earSize: number;
  tail: TailStyle;
  marking: FaceMarking;
  snout: SnoutStyle;
  /** Inner-ear / blush tint. */
  accent: string;
  /** Eye color (the realistic look's: cartoon eyes are all pupil). */
  iris: string;
  /** Torso proportions: wider for a bear, slimmer for a fox. */
  build: { width: number; height: number };
  /** How wide the waist is next to the chest. */
  waist: number;
  /** Head size (1 = normal). */
  head: number;
  /** Leg thickness (1 = normal). */
  legs: number;
  whiskers?: boolean;
  /** Buck teeth under the nose. */
  teeth?: boolean;
  bigFeet?: boolean;
  /** A pale patch on the chest. */
  chest?: boolean;
  /** Color of the ear tips and tail tip, if they differ from the fur. */
  earTips?: string;
  tailTip?: string;
}

/**
 * Each species is a different silhouette, not just different ears: a big
 * round bear, a slim fox with a long snout and a white-tipped brush, a small
 * bunny with buck teeth and big feet, a raccoon with a ringed tail and a
 * pointy nose, a cat with whiskers and an S-curl tail.
 */
export const SPECIES_PARTS: Readonly<Record<Species, SpeciesParts>> = {
  cat: {
    ears: 'pointy',
    earSize: 0.9,
    tail: 'curl',
    marking: 'none',
    snout: 'button',
    iris: '#8fb83a',
    accent: '#ff8fae',
    build: { width: 0.95, height: 1 },
    waist: 0.8,
    head: 1,
    legs: 0.95,
    whiskers: true,
  },
  fox: {
    ears: 'pointy',
    earSize: 1.3,
    tail: 'bushy',
    marking: 'none',
    snout: 'long',
    iris: '#d08a24',
    accent: '#ffd0b0',
    build: { width: 0.88, height: 1.04 },
    waist: 0.8,
    head: 0.95,
    legs: 0.9,
    chest: true,
    earTips: '#2a1838',
    tailTip: '#fff8ee',
  },
  bunny: {
    ears: 'long',
    earSize: 1,
    tail: 'puff',
    marking: 'none',
    snout: 'bunny',
    iris: '#8a5230',
    accent: '#ffd3e6',
    build: { width: 0.88, height: 0.95 },
    waist: 0.84,
    head: 1.04,
    legs: 0.95,
    teeth: true,
    bigFeet: true,
  },
  raccoon: {
    ears: 'round',
    earSize: 1,
    tail: 'ringed',
    marking: 'mask',
    snout: 'pointed',
    iris: '#9a7434',
    accent: '#ff9ec7',
    build: { width: 1.05, height: 0.98 },
    waist: 0.9,
    head: 1,
    legs: 1,
  },
  bear: {
    ears: 'round',
    earSize: 0.85,
    tail: 'stub',
    marking: 'none',
    snout: 'round',
    iris: '#6e4222',
    accent: '#e8a0a0',
    build: { width: 1.3, height: 1.05 },
    waist: 1.02,
    head: 1.14,
    legs: 1.35,
  },
};

/** Lighter belly/muzzle color derived from the fur color. */
export function bellyColor(fur: string): string {
  const n = Number.parseInt(fur.slice(1), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * 0.72);
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}
