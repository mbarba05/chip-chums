/**
 * The guns, up close: Chip Range's target pistol, and Splat Park's paintball marker. Both are
 * built pointing along +z, about their real size, with the grip below the middle.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { plain } from '../style/realMaterials';

/** How high the marker's sight is above its middle: at eye height when you aim down it. */
export const SIGHT_HEIGHT = 0.092;

/** The same for the pistol: just over the top of its sights. */
export const SIGHTS = 0.0555;

/** A side view, drawn as [forward, up] points, cut out `width` thick with softened edges. */
function cutout(points: ReadonlyArray<readonly [number, number]>, width: number, soft = 0.003) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const depth = width - soft * 2;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelSize: soft,
    bevelThickness: soft,
    bevelOffset: -soft,
    bevelSegments: 2,
  });
  return geo.translate(0, 0, -depth / 2).rotateY(-Math.PI / 2);
}

/** A tube along z, from z0 to z1. */
function tube(r0: number, r1: number, z0: number, z1: number, x = 0, y = 0, sides = 18) {
  return new THREE.CylinderGeometry(r1, r0, z1 - z0, sides)
    .rotateX(Math.PI / 2)
    .translate(x, y, (z0 + z1) / 2);
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** The loop round a trigger, seen from the side. */
const guard = (r: number, y: number, z: number) =>
  new THREE.TorusGeometry(r, 0.0035, 6, 20).rotateY(Math.PI / 2).translate(0, y, z);

/** One mesh for everything of one material. */
function part(material: THREE.Material, ...geometries: THREE.BufferGeometry[]): THREE.Mesh {
  const mesh = new THREE.Mesh(
    mergeGeometries(geometries.map((g) => (g.index ? g.toNonIndexed() : g))),
    material,
  );
  mesh.castShadow = false;
  return mesh;
}

const steel = () => plain('#6d747f', 0.34, 0.5);
const black = () => plain('#2b2e35', 0.5, 0.15);

/** A target pistol: a steel slide over a black frame, walnut grips. Its slide kicks back. */
export function buildPistol(): { group: THREE.Group; slide: THREE.Object3D } {
  const group = new THREE.Group();
  const slide = new THREE.Group();
  slide.add(
    part(
      steel(),
      cutout(
        [
          [-0.1, 0.012],
          [0.125, 0.012],
          [0.125, 0.036],
          [0.117, 0.046],
          [-0.094, 0.046],
          [-0.1, 0.038],
        ],
        0.032,
      ),
    ),
    part(
      black(),
      // Grip lines at the back, the port the shells leave by, and the sights.
      ...[0, 1, 2, 3, 4, 5].map((i) => box(0.0332, 0.024, 0.003, 0, 0.029, -0.09 + i * 0.008)),
      box(0.014, 0.004, 0.045, -0.009, 0.0455, 0.018),
      box(0.009, 0.01, 0.01, 0.0095, 0.05, -0.088),
      box(0.009, 0.01, 0.01, -0.0095, 0.05, -0.088),
      box(0.004, 0.01, 0.012, 0, 0.05, 0.11),
      // Down the barrel.
      tube(0.0075, 0.0075, 0.1, 0.1262, 0, 0.03),
    ),
    // The dots you line up.
    part(
      plain('#ff7a2e', 0.5, 0, { emissive: '#ff5a10', emissiveIntensity: 0.7 }),
      box(0.0032, 0.0045, 0.001, 0, 0.0515, 0.1035),
    ),
    part(
      plain('#ffffff', 0.5),
      box(0.003, 0.003, 0.001, 0.0095, 0.051, -0.0935),
      box(0.003, 0.003, 0.001, -0.0095, 0.051, -0.0935),
    ),
  );
  group.add(
    slide,
    part(
      black(),
      // The frame: a rail under the slide, and the grip leaning back from it.
      cutout(
        [
          [0.118, 0.012],
          [-0.098, 0.012],
          [-0.108, 0.002],
          [-0.094, -0.012],
          [-0.118, -0.108],
          [-0.112, -0.116],
          [-0.066, -0.116],
          [-0.046, -0.03],
          [-0.034, -0.012],
          [0.112, -0.012],
        ],
        0.026,
      ),
      guard(0.024, -0.03, -0.014),
      box(0.006, 0.024, 0.005, 0, -0.024, -0.02).rotateX(0.1),
    ),
    part(
      plain('#6b3f22', 0.5),
      cutout(
        [
          [-0.088, -0.018],
          [-0.108, -0.1],
          [-0.072, -0.1],
          [-0.054, -0.026],
        ],
        0.034,
        0.004,
      ),
    ),
  );
  onTop(group);
  return { group, slide };
}

/**
 * A paintball marker: a black body with a long barrel, a hopper of balls leaning to one side
 * (clear of the sight), an air bottle behind, and panels in your paint's color.
 */
export function buildMarker(color = '#3cc6c0'): THREE.Group {
  const g = new THREE.Group();
  g.userData.marker = true;
  // The hopper: an egg on its side, off to the right, on a short feed neck.
  const egg = (r: number, y: number) =>
    new THREE.SphereGeometry(r, 18, 12).scale(0.72, 0.72, 1.35).translate(-0.05, y, -0.02);
  const accent = part(
    plain(color, 0.35, 0.1),
    cutout(
      [
        [-0.09, 0.002],
        [-0.075, 0.03],
        [0.085, 0.03],
        [0.105, 0.012],
        [0.07, -0.004],
        [-0.04, -0.008],
      ],
      0.052,
    ),
    tube(0.0175, 0.0175, 0.335, 0.35, 0, 0.015),
    new THREE.SphereGeometry(0.0475, 18, 6, 0, Math.PI * 2, 0, 0.9)
      .scale(0.74, 0.74, 1.37)
      .translate(-0.05, 0.1, -0.02),
  );
  accent.name = 'accent';
  g.add(
    accent,
    part(
      black(),
      // The body, sloping down at the back, with the grip and a vertical foregrip.
      cutout(
        [
          [-0.12, -0.008],
          [-0.11, 0.03],
          [-0.085, 0.043],
          [0.1, 0.043],
          [0.125, 0.03],
          [0.125, -0.006],
          [0.08, -0.022],
          [-0.09, -0.022],
        ],
        0.044,
        0.005,
      ),
      cutout(
        [
          [-0.082, -0.018],
          [-0.04, -0.018],
          [-0.058, -0.112],
          [-0.102, -0.112],
        ],
        0.03,
        0.005,
      ),
      new THREE.CylinderGeometry(0.0155, 0.0175, 0.075, 14).translate(0, -0.055, 0.085),
      guard(0.022, -0.036, -0.018),
      box(0.006, 0.026, 0.005, 0, -0.03, -0.02),
      new THREE.CylinderGeometry(0.014, 0.014, 0.05, 12).rotateZ(-0.75).translate(-0.028, 0.058, 0),
      egg(0.047, 0.1),
      // The rail, and the ring of the sight on it.
      box(0.016, 0.01, 0.1, 0, 0.047, 0.03),
      box(0.007, 0.028, 0.012, 0, 0.063, 0.045),
      new THREE.TorusGeometry(0.0165, 0.0028, 8, 24).translate(0, SIGHT_HEIGHT, 0.045),
      // Holes along the end of the barrel.
      ...[0, 1, 2, 3].flatMap((i) =>
        [-1, 1].map((side) =>
          new THREE.SphereGeometry(0.0045, 8, 6).translate(side * 0.0125, 0.018, 0.27 + i * 0.016),
        ),
      ),
      tube(0.0095, 0.0095, 0.33, 0.3505, 0, 0.015),
    ),
    part(
      steel(),
      tube(0.0185, 0.0155, 0.12, 0.2, 0, 0.015),
      tube(0.0135, 0.0135, 0.2, 0.34, 0, 0.015),
      // The air bottle, off the bottom of the grip and back under your arm.
      new THREE.CapsuleGeometry(0.03, 0.085, 6, 18)
        .rotateX(Math.PI / 2 - 0.18)
        .translate(0, -0.128, -0.165),
      tube(0.012, 0.012, -0.1, -0.055, 0, -0.116),
    ),
  );
  onTop(g);
  return g;
}

/** A pump shotgun: a long barrel over its magazine, walnut stock and pump. */
export function buildShotgun(): THREE.Group {
  const g = new THREE.Group();
  g.add(
    part(
      black(),
      cutout(
        [
          [-0.1, -0.02],
          [-0.1, 0.03],
          [-0.08, 0.042],
          [0.09, 0.042],
          [0.1, 0.03],
          [0.1, -0.02],
        ],
        0.036,
        0.004,
      ),
      guard(0.024, -0.034, -0.03),
      box(0.006, 0.026, 0.005, 0, -0.03, -0.032),
      tube(0.0135, 0.0135, 0.1, 0.4, 0, -0.006),
      box(0.005, 0.009, 0.007, 0, 0.044, 0.46),
    ),
    part(
      steel(),
      tube(0.0135, 0.0135, 0.09, 0.475, 0, 0.026),
      tube(0.017, 0.017, 0.462, 0.478, 0, 0.026),
      tube(0.016, 0.016, 0.388, 0.408, 0, -0.006),
      box(0.004, 0.018, 0.06, -0.0175, 0.02, 0.01),
    ),
    part(
      plain('#7a4424', 0.5),
      cutout(
        [
          [-0.095, -0.018],
          [-0.095, 0.028],
          [-0.15, 0.012],
          [-0.33, 0.004],
          [-0.33, -0.1],
          [-0.18, -0.045],
          [-0.135, -0.055],
        ],
        0.034,
        0.007,
      ),
      cutout(
        [
          [0.17, -0.028],
          [0.17, 0.012],
          [0.31, 0.012],
          [0.31, -0.028],
        ],
        0.046,
        0.007,
      ),
    ),
    part(
      plain('#1c1d22', 0.9),
      box(0.036, 0.108, 0.012, 0, -0.048, -0.336),
      ...[0, 1, 2, 3, 4].map((i) => box(0.0475, 0.03, 0.005, 0, -0.008, 0.195 + i * 0.022)),
    ),
  );
  return g;
}

/** A little submachine gun: a boxy body, a long magazine down through the grip, a wire stock. */
export function buildSmg(): THREE.Group {
  const g = new THREE.Group();
  g.add(
    part(
      black(),
      cutout(
        [
          [-0.13, -0.012],
          [-0.13, 0.04],
          [-0.12, 0.05],
          [0.125, 0.05],
          [0.135, 0.04],
          [0.135, -0.012],
        ],
        0.044,
        0.004,
      ),
      cutout(
        [
          [-0.045, -0.01],
          [0.005, -0.01],
          [-0.004, -0.1],
          [-0.052, -0.1],
        ],
        0.036,
        0.004,
      ),
      guard(0.022, -0.028, 0.024),
      box(0.006, 0.022, 0.005, 0, -0.024, 0.02),
      new THREE.CylinderGeometry(0.014, 0.016, 0.07, 14).translate(0, -0.045, 0.1),
      box(0.007, 0.016, 0.01, 0, 0.06, 0.115),
      box(0.022, 0.012, 0.01, 0, 0.058, -0.11),
    ),
    part(
      steel(),
      box(0.028, 0.1, 0.034, 0, -0.145, -0.03),
      tube(0.011, 0.011, 0.13, 0.2, 0, 0.022),
      tube(0.0155, 0.0155, 0.195, 0.27, 0, 0.022),
      box(0.003, 0.014, 0.06, -0.0225, 0.028, 0.02),
      ...[-1, 1].map((x) => tube(0.004, 0.004, -0.27, -0.125, x * 0.016, 0.02, 8)),
      box(0.04, 0.07, 0.008, 0, 0, -0.272),
    ),
  );
  return g;
}

/** Give a marker its owner's color. */
export function paintMarker(marker: THREE.Object3D, color: string): void {
  const m = marker.getObjectByName('accent') as THREE.Mesh | undefined;
  (m?.material as THREE.MeshStandardMaterial | undefined)?.color.set(color);
}

/** Drawn after the world, being nearest the eye. */
function onTop(g: THREE.Object3D): void {
  g.traverse((o) => (o.renderOrder = 10));
}
