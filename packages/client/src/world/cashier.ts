/**
 * The cashier cage: a counter with a barred window, a glowing sign, stacks of
 * cash and chips, and an attendant behind it who greets you and reacts when
 * you trade. The attendant is scenery drawn by each client (not a server
 * NPC): it never moves, so there's nothing to keep in sync.
 */
import type { StationLayout } from '@chip-chums/shared';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildCharacter, type CharacterRig } from '../characters/character';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';
import { chipColor } from '../ui/chips';
import { chipStack } from './tables';

export interface CashierModel {
  group: THREE.Group;
  attendant: CharacterRig;
  update(time: number): void;
  /** Wave hello (used when a player walks up). */
  greet(time: number): void;
  /** Celebrate a trade. */
  thank(time: number): void;
}

const box = (w: number, h: number, d: number, r = 0.08) => new RoundedBoxGeometry(w, h, d, 3, r);

export function buildCashier(station: StationLayout): CashierModel {
  const g = new THREE.Group();
  g.name = station.id;
  g.position.set(station.x, 0, station.z);
  g.rotation.y = station.rotY;

  const wood = toon(PALETTE.wood);
  const dark = toon(PALETTE.woodDark);
  const gold = toon(PALETTE.gold);
  // Back wall of the cage, then the counter in front.
  addMesh(g, box(5.6, 3.6, 0.3), toon(PALETTE.velvet), { y: 1.8, z: -1.4 });
  addMesh(g, box(5.4, 1.15, 1.0), dark, { y: 0.58, z: 0.15 });
  addMesh(g, box(5.6, 0.14, 1.2), wood, { y: 1.2, z: 0.15 });
  // Gold bars across the window, with a gap in the middle to trade through.
  for (const x of [-2.4, -1.8, -1.2, 1.2, 1.8, 2.4]) {
    addMesh(g, new THREE.CylinderGeometry(0.04, 0.04, 1.5, 8), gold, { x, y: 2.02, z: 0.6 });
  }
  addMesh(g, box(5.6, 0.12, 0.12), gold, { y: 2.8, z: 0.6 });
  // Money on the counter and shelves.
  const cash = toon('#5fd38d');
  for (const [x, z] of [
    [-1.9, 0.0],
    [-1.6, 0.3],
    [2.0, 0.1],
  ] as const) {
    addMesh(g, box(0.42, 0.12, 0.24, 0.02), cash, { x, y: 1.33, z });
  }
  // Stacks of 5s, 10s and 1,000s, in the same colors as everywhere else.
  chipStack(g, 1.4, 1.27, 0.25, 5, chipColor(5));
  chipStack(g, 1.7, 1.27, -0.05, 3, chipColor(10));
  chipStack(g, -2.3, 1.27, 0.3, 4, chipColor(1000));

  // The sign above the window.
  const sign = canvasTexture(512, 160, (c, w, h) => {
    c.beginPath();
    c.roundRect(8, 8, w - 16, h - 16, 50);
    c.fillStyle = '#2fae64';
    c.fill();
    c.lineWidth = 12;
    c.strokeStyle = PALETTE.ink;
    c.stroke();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 64px ${FONT}`;
    c.lineWidth = 9;
    c.strokeText('💵 CASHIER 🪙', w / 2, h / 2 + 4);
    c.fillStyle = '#fff';
    c.fillText('💵 CASHIER 🪙', w / 2, h / 2 + 4);
  });
  const signMesh = addMesh(
    g,
    new THREE.PlaneGeometry(3.2, 1.0),
    noOutline(new THREE.MeshBasicMaterial({ map: sign, transparent: true })),
    { y: 3.25, z: -1.2 },
  );
  signMesh.castShadow = false;

  // The attendant: a raccoon in a green dealer's vest with a visor and bow tie.
  const attendant = buildCharacter({
    species: 'raccoon',
    fur: '#9aa0b5',
    outfit: '#2fae64',
    accessories: ['dealerVisor', 'bowTie'],
  });
  attendant.root.position.set(0, 0, -0.55);
  g.add(attendant.root);

  return {
    group: g,
    attendant,
    update: (time) => attendant.animate(time, 0),
    greet: (time) => attendant.playEmote('wave', time),
    thank: (time) => attendant.playEmote('cheer', time),
  };
}
