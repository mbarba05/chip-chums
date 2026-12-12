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
export type TailStyle = 'curl' | 'puff' | 'bushy';
export type FaceMarking = 'none' | 'mask';
export type AccessoryId = 'dealerVisor' | 'heartShades' | 'bowTie';

export interface SpeciesParts {
  ears: EarStyle;
  tail: TailStyle;
  marking: FaceMarking;
  /** Inner-ear / blush tint. */
  accent: string;
}

export const SPECIES_PARTS: Readonly<Record<Species, SpeciesParts>> = {
  cat: { ears: 'pointy', tail: 'curl', marking: 'none', accent: '#ff8fae' },
  fox: { ears: 'pointy', tail: 'bushy', marking: 'none', accent: '#ffd0b0' },
  bunny: { ears: 'long', tail: 'puff', marking: 'none', accent: '#ffd3e6' },
  raccoon: { ears: 'round', tail: 'bushy', marking: 'mask', accent: '#ff9ec7' },
  bear: { ears: 'round', tail: 'puff', marking: 'none', accent: '#e8a0a0' },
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
