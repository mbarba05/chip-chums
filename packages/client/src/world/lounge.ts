/**
 * The lounge furniture: couches (built from the layout's couch seats) and
 * wall-mounted TVs, each tuned to its own channel (see tvChannel.ts).
 */
import type { LoungeSeat, TvLayout } from '@chip-chums/shared';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PALETTE, addMesh, noOutline, toon } from '../style/toon';
import type { TvScreen } from './tvChannel';

const box = (w: number, h: number, d: number, r = 0.1) => new RoundedBoxGeometry(w, h, d, 3, r);

/** Group couch seats by couch ("couch-2-1" and "couch-2-2" are one couch). */
export function couchGroups(seats: readonly LoungeSeat[]): LoungeSeat[][] {
  const groups = new Map<string, LoungeSeat[]>();
  for (const s of seats.filter((x) => x.kind === 'couch')) {
    const key = s.id.split('-').slice(0, 2).join('-');
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups.values()];
}

export function buildCouch(seats: readonly LoungeSeat[]): THREE.Group {
  const g = new THREE.Group();
  const cx = seats.reduce((s, x) => s + x.x, 0) / seats.length;
  const cz = seats.reduce((s, x) => s + x.z, 0) / seats.length;
  g.position.set(cx, 0, cz);
  g.rotation.y = seats[0]!.rotY;
  const width = 1.25 * seats.length + 0.5;
  const fabric = toon(PALETTE.teal);
  const dark = toon('#2a8f8a');
  // Seat base and cushions (the sitter faces local +z)
  addMesh(g, box(width, 0.35, 1.0), dark, { y: 0.22 });
  for (const [i] of seats.entries()) {
    const x = (i - (seats.length - 1) / 2) * 1.2;
    addMesh(g, box(1.1, 0.16, 0.9, 0.07), fabric, { x, y: 0.46, z: 0.04 });
  }
  // Backrest and arms
  addMesh(g, box(width, 0.75, 0.28), fabric, { y: 0.72, z: -0.42 });
  for (const side of [-1, 1])
    addMesh(g, box(0.28, 0.55, 1.0), dark, { x: (side * width) / 2, y: 0.5 });
  return g;
}

export function buildTv(tv: TvLayout, { screen: picture, banner }: TvScreen): THREE.Group {
  const g = new THREE.Group();
  g.name = tv.id;
  g.position.set(tv.x, tv.y, tv.z);
  g.rotation.y = tv.rotY;
  const w = tv.width;
  const h = (w * 9) / 16;
  addMesh(g, box(w + 0.3, h + 0.3, 0.16, 0.06), toon(PALETTE.ink), { z: 0.02 });
  const screen = addMesh(g, new THREE.PlaneGeometry(w, h), picture, { z: 0.11 });
  screen.castShadow = false;
  // The channel banner, across the bottom of the screen when you flip
  banner.scale.set(w * 0.7, w * 0.7, 1);
  banner.position.set(0, -h / 2 + w * 0.7 * 0.125 + 0.15, 0.12);
  g.add(banner);
  // A little power light
  addMesh(
    g,
    new THREE.SphereGeometry(0.035, 8, 6),
    noOutline(new THREE.MeshBasicMaterial({ color: '#5fd38d' })),
    {
      x: w / 2 - 0.1,
      y: -h / 2 - 0.08,
      z: 0.11,
    },
  );
  return g;
}
