/**
 * For smuggling cheese (see the shared missions.ts): the crate, on its own or strapped to a
 * car, and the boat that's waiting for it, with Slick's cousin aboard.
 */
import { CAR_DESIGNS, type CarModelId } from '@chip-chums/shared';
import * as THREE from 'three';
import { buildCharacter, type CharacterRig } from '../characters/character';
import { finish } from '../style/finish';
import { PALETTE, addMesh, noOutline, toon } from '../style/toon';

export const CRATE = { long: 1.3, wide: 1.1, high: 0.8 };

/** A slatted crate with a wedge of cheese poking out of the top, standing on y 0. */
export function buildCrate(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'cheese-crate';
  const { long, wide, high } = CRATE;
  const board = toon('#c08a4e');
  const post = toon('#8a5a2e');
  addMesh(g, new THREE.BoxGeometry(wide - 0.1, high - 0.08, long - 0.1), toon('#5e3b1f'), {
    y: high / 2,
  });
  for (const y of [0.13, 0.4, 0.67]) {
    for (const s of [-1, 1]) {
      addMesh(g, new THREE.BoxGeometry(0.06, 0.2, long), board, { x: (s * wide) / 2, y });
      addMesh(g, new THREE.BoxGeometry(wide, 0.2, 0.06), board, { y, z: (s * long) / 2 });
    }
  }
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      addMesh(g, new THREE.BoxGeometry(0.12, high, 0.12), post, {
        x: (sx * wide) / 2,
        y: high / 2,
        z: (sz * long) / 2,
      });
  // The cheese: a wedge, with holes.
  const wedge = addMesh(
    g,
    new THREE.CylinderGeometry(0.62, 0.62, 0.34, 10, 1, false, 0, 1.1),
    toon('#ffcf3f'),
    { x: -0.22, y: high + 0.13, z: -0.25 },
  );
  const cut = toon('#ffe07a');
  // (Its two cut sides, as the cylinder's open there.)
  for (const a of [0, 1.1]) {
    const side = addMesh(wedge, new THREE.BoxGeometry(0.02, 0.34, 0.62), cut, {
      x: Math.sin(a) * 0.31,
      z: Math.cos(a) * 0.31,
    });
    side.rotation.y = a;
    for (const [r, y] of [
      [0.2, 0.05],
      [0.42, -0.06],
    ] as const)
      addMesh(wedge, new THREE.SphereGeometry(0.055, 8, 6), noOutline(toon('#d99a1c')), {
        x: Math.sin(a) * r,
        y,
        z: Math.cos(a) * r,
      });
  }
  return g;
}

/** Where on a car the crate rides: the roof, a pickup's bed, or an open car's trunk. */
export function crateSpot(model: CarModelId): { y: number; z: number } {
  const { length, height } = CAR_DESIGNS[model];
  if (model === 'pickup') return { y: 1.17, z: -length * 0.27 };
  if (model === 'roadster') return { y: 0.97, z: -length * 0.34 };
  return { y: height + 0.02, z: -length * 0.04 };
}

/** The crate as it's strapped to a car, to be put where the car is. */
export function buildCargo(model: CarModelId): THREE.Group {
  const g = new THREE.Group();
  const crate = buildCrate();
  const { y, z } = crateSpot(model);
  crate.position.set(0, y, z);
  g.add(crate);
  const strap = toon(PALETTE.red);
  for (const dz of [-0.35, 0.35]) {
    addMesh(crate, new THREE.BoxGeometry(CRATE.wide + 0.12, 0.03, 0.08), strap, {
      y: CRATE.high + 0.01,
      z: dz,
    });
    for (const s of [-1, 1])
      addMesh(crate, new THREE.BoxGeometry(0.03, CRATE.high, 0.08), strap, {
        x: s * (CRATE.wide / 2 + 0.05),
        y: CRATE.high / 2,
        z: dz,
      });
  }
  return g;
}

/** The sea's this far down (m), and the boat's this far out from where you stop. */
const SEA = -0.75;
const OUT = 13;
/** How long it can be seen leaving (s). */
const SAILING = 9;

/** A speedboat off the beach, with someone at the wheel, pointing up the coast. */
export class CheeseBoat {
  readonly root = new THREE.Group();
  readonly captain: CharacterRig;
  private readonly crate = buildCrate();
  private at = { x: 0, z: 0 };
  /** When it set off (s), once it has. */
  private left: number | null = null;

  constructor() {
    const g = this.root;
    g.name = 'cheese-boat';
    g.visible = false;
    const white = finish(toon('#f4f1fa'), 'gloss');
    const stripe = toon(PALETTE.red);
    const deck = toon('#c79a63');
    // The hull: seen from above, a square stern and a pointed bow (+z).
    const outline = (w: number) => {
      const s = new THREE.Shape();
      s.moveTo(-w, -3);
      s.lineTo(w, -3);
      s.lineTo(w, 0.9);
      s.quadraticCurveTo(w * 0.85, 2.8, 0, 3.9);
      s.quadraticCurveTo(-w * 0.85, 2.8, -w, 0.9);
      s.closePath();
      return s;
    };
    const slab = (w: number, y: number, h: number, m: THREE.Material) => {
      const geometry = new THREE.ExtrudeGeometry(outline(w), { depth: h, bevelEnabled: false });
      // (Drawn flat, looking down: its y is the boat's z.)
      geometry.applyMatrix4(
        new THREE.Matrix4().makeBasis(
          new THREE.Vector3(-1, 0, 0),
          new THREE.Vector3(0, 0, 1),
          new THREE.Vector3(0, 1, 0),
        ),
      );
      addMesh(g, geometry, m, { y });
    };
    slab(1.2, -0.35, 0.6, white);
    slab(1.32, 0.25, 0.16, stripe);
    slab(1.38, 0.41, 0.2, white);
    slab(1.16, 0.56, 0.08, deck);
    addMesh(g, new THREE.BoxGeometry(1.9, 0.62, 0.5), white, { y: 0.92, z: 1 });
    const screen = addMesh(
      g,
      new THREE.BoxGeometry(1.9, 0.6, 0.05),
      noOutline(toon('#9fe3ff', { transparent: true, opacity: 0.55 })),
      { y: 1.5, z: 1.15 },
    );
    screen.rotation.x = -0.4;
    // The motor, and a lamp on a pole so it can be found in the dark.
    addMesh(g, new THREE.BoxGeometry(0.6, 0.9, 0.55), toon('#2a2438'), { y: 0.75, z: -3.2 });
    addMesh(g, new THREE.CylinderGeometry(0.03, 0.03, 1.9, 6), white, { x: -1, y: 1.5, z: -2.6 });
    addMesh(
      g,
      new THREE.SphereGeometry(0.13, 10, 8),
      noOutline(new THREE.MeshBasicMaterial({ color: '#7dff9a' })),
      { x: -1, y: 2.5, z: -2.6 },
    );
    this.captain = buildCharacter({
      species: 'raccoon',
      fur: '#a58a6f',
      outfit: '#2b5f8a',
      hat: 'beanie',
      hatColor: '#e8414b',
    });
    this.captain.root.position.set(0, 0.64, 0.1);
    this.captain.root.rotation.y = Math.PI / 2; // (looking out for you, on the beach)
    this.crate.position.set(0, 0.64, -1.6);
    g.add(this.captain.root, this.crate);
  }

  /** Waiting off this bit of beach. */
  wait(at: { x: number; z: number }): void {
    this.at = at;
    this.left = null;
    this.crate.visible = false;
    this.captain.root.rotation.y = Math.PI / 2;
    this.root.visible = true;
  }

  /** Off it goes, with the crate or without. */
  sail(time: number, loaded: boolean): void {
    if (!this.root.visible || this.left !== null) return;
    this.left = time;
    this.crate.visible = loaded;
    this.captain.root.rotation.y = 0;
  }

  hide(): void {
    this.root.visible = false;
  }

  update(time: number): void {
    if (!this.root.visible) return;
    const t = this.left === null ? 0 : Math.max(0, time - this.left - 1.2);
    if (t > SAILING) return this.hide();
    // Up the coast, and round out to sea, its nose up.
    const go = t * t * 1.3;
    const turn = Math.min(1, t / 4);
    const { root } = this;
    root.position.set(
      this.at.x - OUT - go * turn * 0.8,
      SEA + Math.sin(time * 1.7) * 0.07,
      this.at.z + go * (1 - turn * 0.4),
    );
    root.rotation.set(-Math.min(0.16, t * 0.1), -turn * 0.95, Math.sin(time * 1.2) * 0.04);
    this.captain.animate(time, 0);
  }
}
