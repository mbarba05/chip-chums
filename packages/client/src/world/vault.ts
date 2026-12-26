/**
 * The Acorn Bank's vault: a steel strongroom against the back wall with a round door, which
 * swings open on shelves of money when somebody cracks it. A bag's worth goes from the shelves
 * with each one taken, and a red lamp over it flashes while it's open.
 */
import { BANK_VAULT, VAULT_BAGS, type VaultView } from '@chip-chums/shared';
import * as THREE from 'three';
import { finish } from '../style/finish';
import { markDynamic } from '../style/merge';
import { addMesh, noOutline, toon } from '../style/toon';

export interface VaultModel {
  set(view: VaultView): void;
  update(time: number): void;
}

const HOLE = 1.02;
const WIDE = 2.7;
const HIGH = 2.95;
const DEEP = 1.55;
const MIDDLE = 1.42;
const OPEN = 1.95;
/** Swinging open takes about this long (s). */
const SWING = 1.1;

export function buildVault(parent: THREE.Object3D): VaultModel {
  const g = new THREE.Group();
  g.name = 'vault';
  g.position.set(BANK_VAULT.x, 0, BANK_VAULT.front);
  g.rotation.y = Math.PI; // its front faces the street: +z here is out into the room
  parent.add(g);
  // (Painted, not polished: bare metal only mirrors the dim room, and looks brown.)
  const steel = toon('#a3acb8');
  const dark = toon('#56606c');
  const brass = finish(toon('#d9a33a'), 'metal');

  // The front, with a round hole in it, and the strongroom behind.
  const face = new THREE.Shape();
  face.moveTo(-WIDE / 2, 0);
  face.lineTo(WIDE / 2, 0);
  face.lineTo(WIDE / 2, HIGH);
  face.lineTo(-WIDE / 2, HIGH);
  face.closePath();
  face.holes.push(new THREE.Path().absarc(0, MIDDLE, HOLE, 0, Math.PI * 2, true));
  addMesh(
    g,
    new THREE.ExtrudeGeometry(face, { depth: 0.16, bevelEnabled: false, curveSegments: 36 }),
    steel,
    { z: -0.16 },
  );
  const inside = toon('#5d646d', { emissive: '#3a3120', emissiveIntensity: 0.9 });
  for (const s of [-1, 1])
    addMesh(g, new THREE.BoxGeometry(0.1, HIGH, DEEP), steel, {
      x: s * (WIDE / 2 - 0.05),
      y: HIGH / 2,
      z: -DEEP / 2 - 0.16,
    });
  addMesh(g, new THREE.BoxGeometry(WIDE, 0.1, DEEP + 0.16), steel, {
    y: HIGH - 0.05,
    z: -(DEEP + 0.16) / 2,
  });
  addMesh(g, new THREE.BoxGeometry(WIDE - 0.2, HIGH - 0.1, 0.06), inside, {
    y: HIGH / 2,
    z: -DEEP + 0.05,
  });
  // A ring round the hole, and rivets round the front.
  addMesh(g, new THREE.TorusGeometry(HOLE + 0.05, 0.07, 10, 44), dark, { y: MIDDLE });
  const rivet = new THREE.SphereGeometry(0.045, 8, 6);
  for (const s of [-1, 1])
    for (let i = 0; i < 8; i++)
      addMesh(g, rivet, dark, { x: s * (WIDE / 2 - 0.12), y: 0.2 + i * 0.365 });

  // The money: bundles and a few gold bars, a bag's worth to each part of the shelves.
  const cash = toon('#6fae72', { emissive: '#234a28', emissiveIntensity: 0.8 });
  const band = toon('#f3ead2', { emissive: '#6b6450', emissiveIntensity: 0.6 });
  const gold = finish(toon('#ffcf4a', { emissive: '#8a5a10', emissiveIntensity: 0.8 }), 'metal');
  const shelf = toon('#39404a', { emissive: '#171310', emissiveIntensity: 1 });
  for (const y of [0.62, 1.2, 1.78])
    addMesh(g, new THREE.BoxGeometry(WIDE - 0.24, 0.05, 0.7), shelf, { y, z: -1.05 });
  const piles = Array.from({ length: VAULT_BAGS }, (_, bag) => {
    const pile = new THREE.Group();
    // Three on the middle shelf, two on the top one.
    const low = bag < 3;
    pile.position.set(low ? (bag - 1) * 0.68 : (bag - 3.5) * 0.78, low ? 1.225 : 1.805, -0.95);
    for (let i = 0; i < 6; i++) {
      const at = { x: ((i % 3) - 1) * 0.19, y: 0.06 + Math.floor(i / 3) * 0.115, z: 0 };
      if (bag % 2 && i > 2) {
        addMesh(pile, new THREE.BoxGeometry(0.15, 0.09, 0.32), gold, at);
        continue;
      }
      addMesh(pile, new THREE.BoxGeometry(0.17, 0.105, 0.36), cash, at);
      addMesh(pile, new THREE.BoxGeometry(0.175, 0.11, 0.08), band, at);
    }
    g.add(pile);
    return pile;
  });

  // The door, on its hinge, with a wheel, a dial and bolts.
  const door = new THREE.Group();
  door.position.set(-HOLE - 0.1, MIDDLE, 0.04);
  g.add(door);
  const leaf = new THREE.Group();
  leaf.position.x = HOLE + 0.1;
  door.add(leaf);
  const disc = (r: number, d: number, m: THREE.Material, z: number) =>
    (addMesh(leaf, new THREE.CylinderGeometry(r, r, d, 44), m, { z }).rotation.x = Math.PI / 2);
  disc(HOLE + 0.1, 0.16, steel, 0.12);
  disc(HOLE - 0.05, 0.2, dark, -0.04);
  disc(0.72, 0.05, dark, 0.22);
  disc(0.16, 0.14, brass, 0.3);
  addMesh(leaf, new THREE.TorusGeometry(0.42, 0.035, 8, 32), brass, { z: 0.36 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spoke = addMesh(leaf, new THREE.CylinderGeometry(0.025, 0.025, 0.44, 8), brass, {
      x: Math.sin(a) * 0.21,
      y: Math.cos(a) * 0.21,
      z: 0.35,
    });
    spoke.rotation.z = -a;
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    addMesh(leaf, rivet, brass, { x: Math.sin(a) * 0.92, y: Math.cos(a) * 0.92, z: 0.2 });
  }
  for (const s of [-1, 1])
    addMesh(g, new THREE.CylinderGeometry(0.08, 0.08, 0.42, 12), dark, {
      x: -HOLE - 0.14,
      y: MIDDLE + s * 0.55,
      z: 0.1,
    });

  // The alarm's lamp: it only glows (another real light would cost every frame).
  const lamp = noOutline(new THREE.MeshBasicMaterial({ color: '#5a1414' }));
  lamp.userData.live = true;
  addMesh(g, new THREE.SphereGeometry(0.14, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), lamp, {
    y: HIGH,
    z: -0.2,
  });
  markDynamic(g);

  let open = false;
  let swung = 0;
  let last = 0;
  return {
    set(view) {
      open = view.open;
      piles.forEach((p, i) => (p.visible = !view.open || i < view.bags));
    },
    update(time) {
      const dt = Math.min(0.1, Math.max(0, time - last));
      last = time;
      swung = THREE.MathUtils.clamp(swung + ((open ? 1 : -1) * dt) / SWING, 0, 1);
      door.rotation.y = -OPEN * swung * swung * (3 - 2 * swung);
      const lit = open && Math.sin(time * 9) > 0;
      lamp.color.set(lit ? '#ff3b30' : '#5a1414');
    },
  };
}
