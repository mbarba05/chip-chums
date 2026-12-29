/** The boats themselves: nose along +z, y = 0 at the waterline. */
import { BOATS, type BoatId } from '@chip-chums/shared';
import * as THREE from 'three';
import { finish } from '../style/finish';
import { addMesh, noOutline, toon } from '../style/toon';

export interface BoatParts {
  root: THREE.Group;
  /** Where the skipper sits, and where their paws go from there. */
  seat: THREE.Vector3;
  wheel: THREE.Vector3;
}

const DARK = '#2a2438';

/** A slab the shape of a boat from above: a square stern, and a pointed bow. */
export function hullSlab(
  g: THREE.Object3D,
  wide: number,
  long: number,
  y: number,
  high: number,
  material: THREE.Material,
): THREE.Mesh {
  const w = wide / 2;
  const at = (k: number) => (k - 0.5) * long;
  const s = new THREE.Shape();
  s.moveTo(-w, at(0));
  s.lineTo(w, at(0));
  s.lineTo(w, at(0.565));
  s.quadraticCurveTo(w * 0.85, at(0.84), 0, at(1));
  s.quadraticCurveTo(-w * 0.85, at(0.84), -w, at(0.565));
  s.closePath();
  const shape = new THREE.ExtrudeGeometry(s, { depth: high, bevelEnabled: false });
  // (Drawn flat, looking down: its y is the boat's z.)
  shape.applyMatrix4(
    new THREE.Matrix4().makeBasis(
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 1, 0),
    ),
  );
  return addMesh(g, shape, material, { y });
}

const glass = () => noOutline(toon('#9fe3ff', { transparent: true, opacity: 0.55 }));

function buildSkiff(root: THREE.Group): Omit<BoatParts, 'root'> {
  const { length: L, width: W, color } = BOATS.skiff;
  const wood = toon('#c79a63');
  hullSlab(root, W * 0.86, L * 0.94, -0.35, 0.55, finish(toon('#fff6e0'), 'paint'));
  hullSlab(root, W, L, 0.2, 0.2, finish(toon(color), 'paint'));
  hullSlab(root, W * 0.84, L * 0.9, 0.38, 0.04, toon('#8a5f3a'));
  // Benches, and an oar just in case.
  for (const z of [-1.15, 0.5])
    addMesh(root, new THREE.BoxGeometry(W * 0.86, 0.1, 0.42), wood, { y: 0.55, z });
  const oar = new THREE.Group();
  oar.position.set(-0.55, 0.63, 0);
  addMesh(oar, new THREE.CylinderGeometry(0.035, 0.035, 2.2, 6), wood).rotation.x = Math.PI / 2;
  addMesh(oar, new THREE.BoxGeometry(0.22, 0.05, 0.5), wood, { z: 1.25 });
  root.add(oar);
  // A little motor, its tiller coming forward to the bench.
  addMesh(root, new THREE.BoxGeometry(0.4, 0.5, 0.36), toon('#e8414b'), {
    y: 0.8,
    z: -L / 2 - 0.12,
  });
  addMesh(root, new THREE.BoxGeometry(0.14, 0.9, 0.16), toon(DARK), { y: 0.1, z: -L / 2 - 0.12 });
  addMesh(root, new THREE.CylinderGeometry(0.035, 0.035, 0.6, 6), toon(DARK), {
    x: 0.1,
    y: 0.85,
    z: -L / 2 + 0.3,
  }).rotation.x = Math.PI / 2;
  return { seat: new THREE.Vector3(0, 0.6, -1.15), wheel: new THREE.Vector3(0, 0.75, 0.45) };
}

function buildJetski(root: THREE.Group): Omit<BoatParts, 'root'> {
  const { length: L, width: W, color } = BOATS.jetski;
  const paint = finish(toon(color), 'gloss');
  const white = finish(toon('#fff6e0'), 'gloss');
  hullSlab(root, W * 0.8, L * 0.94, -0.3, 0.4, white);
  hullSlab(root, W, L, 0.1, 0.18, paint);
  // The saddle, the cowling in front of it, and the handlebars.
  addMesh(root, new THREE.BoxGeometry(0.46, 0.42, 1.35), toon(DARK), { y: 0.48, z: -0.55 });
  const cowl = addMesh(root, new THREE.BoxGeometry(0.62, 0.5, 1), paint, { y: 0.5, z: 0.5 });
  cowl.rotation.x = 0.35;
  addMesh(root, new THREE.BoxGeometry(0.64, 0.12, 0.7), toon('#ff7aa8'), {
    y: 0.72,
    z: 0.55,
  }).rotation.x = 0.35;
  addMesh(root, new THREE.CylinderGeometry(0.05, 0.05, 0.55, 6), toon(DARK), {
    y: 0.95,
    z: 0.15,
  }).rotation.x = -0.4;
  addMesh(root, new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6), toon(DARK), {
    y: 1.18,
    z: 0.05,
  }).rotation.z = Math.PI / 2;
  return { seat: new THREE.Vector3(0, 0.68, -0.5), wheel: new THREE.Vector3(0, 0.55, 0.52) };
}

function buildSpeedboat(root: THREE.Group): Omit<BoatParts, 'root'> {
  const { length: L, width: W, color } = BOATS.speedboat;
  const white = finish(toon('#f4f1fa'), 'gloss');
  const paint = finish(toon(color), 'gloss');
  hullSlab(root, W * 0.86, L * 0.95, -0.4, 0.6, white);
  hullSlab(root, W * 0.96, L * 0.99, 0.2, 0.18, white);
  hullSlab(root, W, L, 0.38, 0.22, paint);
  // The well they sit in, then the foredeck.
  addMesh(root, new THREE.BoxGeometry(W * 0.8, 0.04, L * 0.5), toon('#c79a63'), {
    y: 0.61,
    z: -L * 0.2,
  });
  hullSlab(root, 0.4, L * 0.42, 0.6, 0.05, white).position.z = L * 0.25;
  addMesh(root, new THREE.BoxGeometry(W * 0.84, 0.42, 0.4), white, { y: 0.8, z: 0.55 });
  addMesh(root, new THREE.BoxGeometry(W * 0.8, 0.5, 0.05), glass(), {
    y: 1.2,
    z: 0.62,
  }).rotation.x = -0.45;
  // Seats: two up front, a bench across the back.
  const seat = toon('#fff6e0');
  for (const x of [-0.5, 0.5]) {
    addMesh(root, new THREE.BoxGeometry(0.72, 0.22, 0.6), seat, { x, y: 0.74, z: -0.55 });
    addMesh(root, new THREE.BoxGeometry(0.72, 0.6, 0.14), seat, { x, y: 1, z: -0.92 });
  }
  addMesh(root, new THREE.BoxGeometry(W * 0.78, 0.24, 0.55), seat, { y: 0.74, z: -2 });
  const wheel = addMesh(root, new THREE.TorusGeometry(0.2, 0.035, 8, 18), toon(DARK), {
    x: 0.5,
    y: 1.2,
    z: 0.12,
  });
  wheel.rotation.x = -0.5;
  // Two big motors.
  for (const x of [-0.45, 0.45]) {
    addMesh(root, new THREE.BoxGeometry(0.5, 0.7, 0.5), toon(DARK), {
      x,
      y: 0.8,
      z: -L / 2 - 0.2,
    });
    addMesh(root, new THREE.BoxGeometry(0.52, 0.12, 0.52), paint, { x, y: 1, z: -L / 2 - 0.2 });
  }
  return { seat: new THREE.Vector3(0.5, 0.78, -0.72), wheel: new THREE.Vector3(0, 0.45, 0.72) };
}

export function buildBoat(id: BoatId): BoatParts {
  const root = new THREE.Group();
  root.name = `boat-${id}`;
  root.rotation.order = 'YXZ';
  const build = { skiff: buildSkiff, jetski: buildJetski, speedboat: buildSpeedboat }[id];
  return { root, ...build(root) };
}
