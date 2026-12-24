/**
 * What the realistic look adds to the houses and shop fronts: window frames with rooms behind
 * the glass, panelled doors, porches, gutters, corner boards and fences.
 *
 * Every house is the same kit (one for a garage on the left, one on the right), so they're
 * drawn as instances, each in its own colors.
 */
import {
  GARAGE_WIDTH,
  HOUSES,
  HOUSE_DEPTH,
  HOUSE_WIDTH,
  HOUSE_YARD,
  SHOP_INTERIORS,
  STOREFRONTS,
  STOREFRONT_Z,
  storefrontAt,
  type House,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glowing, plain, surface } from '../style/realMaterials';
import { buildPanes, type Pane } from '../style/rooms';
import { FONT, PALETTE, canvasTexture, noOutline } from '../style/toon';

/** The parts of a kit, by what they're made of. */
type Part = 'trim' | 'accent' | 'door' | 'shingle' | 'gable' | 'stone' | 'metal' | 'dark' | 'lit';
type Kit = Partial<Record<Part, THREE.BufferGeometry[]>>;

/** A box `w` (x) by `h` (y) by `d` (z), its middle at x, y, z. */
const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z);

const put = (kit: Kit, part: Part, ...pieces: THREE.BufferGeometry[]) =>
  (kit[part] ??= []).push(...pieces);

/**
 * The frame round a window (casing, sill, head and glazing bars), facing +z with the middle of
 * the glass at the origin.
 */
function windowFrame(w: number, h: number, bars: { across: number; up: number }) {
  const t = 0.13;
  const out = [
    box(w + t * 2, t, 0.1, 0, h / 2 + t / 2, 0.04),
    box(t, h, 0.1, -w / 2 - t / 2, 0, 0.04),
    box(t, h, 0.1, w / 2 + t / 2, 0, 0.04),
    // The sill sticks out; so does the ledge over the top.
    box(w + 0.44, 0.09, 0.24, 0, -h / 2 - 0.045, 0.09),
    box(w + 0.4, 0.08, 0.18, 0, h / 2 + t + 0.04, 0.07),
  ];
  for (let i = 1; i < bars.across; i++)
    out.push(box(0.045, h, 0.04, (i / bars.across - 0.5) * w, 0, 0.02));
  for (let i = 1; i < bars.up; i++)
    out.push(box(w, 0.045, 0.045, 0, (i / bars.up - 0.5) * h, 0.02));
  return out;
}

// ------------------------------------------------------------------ houses

const WALL = 4.6; // up to the eaves
const RIDGE = 2.8; // from there to the top
const OVERHANG = 0.6;
const FRONT = HOUSE_DEPTH / 2 + 0.02;
const SIDE = HOUSE_WIDTH / 2;
const WINDOW_Y = 2.6;

/** Every window of a house whose garage is at the `g` (+1 or -1) end, in its own frame. */
function houseWindows(g: 1 | -1) {
  const at = (x: number, z: number, turn: number, width: number, height: number) => ({
    matrix: new THREE.Matrix4().makeRotationY(turn).setPosition(x, WINDOW_Y, z),
    width,
    height,
  });
  return [
    at(FRONT + 0.03, -g * 2.8, Math.PI / 2, 1.8, 1.4),
    ...[-1.9, 1.9].flatMap((x) => [
      at(x, SIDE + 0.02, 0, 1.2, 1.4),
      at(x, -SIDE - 0.02, Math.PI, 1.2, 1.4),
    ]),
    ...[-2.4, 2.4].map((z) => at(-FRONT, z, -Math.PI / 2, 1.5, 1.4)),
  ];
}

/** Everything added to a house, facing +x as town.ts builds it. */
function houseKit(g: 1 | -1): Kit {
  const kit: Kit = {};
  for (const { matrix, width, height } of houseWindows(g))
    put(
      kit,
      'trim',
      ...windowFrame(width, height, { across: 2, up: 2 }).map((p) => p.applyMatrix4(matrix)),
    );
  // Slats on the front window's shutters.
  for (const s of [-1, 1])
    for (let i = 0; i < 9; i++)
      put(
        kit,
        'accent',
        new THREE.BoxGeometry(0.03, 0.11, 0.33)
          .rotateZ(0.5)
          .translate(FRONT + 0.095, WINDOW_Y - 0.6 + i * 0.15, -g * 2.8 + s * 1.2),
      );

  // Boards up the corners, and a stone footing.
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      put(
        kit,
        'trim',
        box(0.2, WALL, 0.2, x * (HOUSE_DEPTH / 2 - 0.06), WALL / 2, z * (SIDE - 0.06)),
      );
  for (const z of [-1, 1]) put(kit, 'stone', box(HOUSE_DEPTH + 0.08, 0.36, 0.1, 0, 0.18, z * SIDE));
  put(kit, 'stone', box(0.1, 0.36, HOUSE_WIDTH + 0.1, -HOUSE_DEPTH / 2, 0.18, 0));
  put(kit, 'stone', box(0.1, 0.36, SIDE - 0.8, FRONT, 0.18, -g * (SIDE / 2 + 0.4)));

  // The gable ends: clapboard, a vent, and boards along the roof's edges.
  const rake = Math.hypot(HOUSE_DEPTH / 2 + OVERHANG, RIDGE);
  const pitch = Math.atan2(RIDGE, HOUSE_DEPTH / 2 + OVERHANG);
  for (const end of [-1, 1]) {
    const z = end * (SIDE + 0.4);
    const triangle = new THREE.Shape();
    triangle.moveTo(-HOUSE_DEPTH / 2 - 0.3, 0);
    triangle.lineTo(HOUSE_DEPTH / 2 + 0.3, 0);
    triangle.lineTo(0, RIDGE - 0.18);
    const face = new THREE.ShapeGeometry(triangle);
    if (end < 0) face.rotateY(Math.PI);
    put(kit, 'gable', face.translate(0, WALL, z + end * 0.012));
    put(kit, 'trim', box(HOUSE_DEPTH + OVERHANG * 2, 0.16, 0.08, 0, WALL + 0.06, z + end * 0.03));
    for (const s of [-1, 1])
      put(
        kit,
        'trim',
        new THREE.BoxGeometry(rake, 0.24, 0.1)
          .rotateZ(-s * pitch)
          .translate(
            (s * (HOUSE_DEPTH / 2 + OVERHANG)) / 2,
            WALL + RIDGE / 2 - 0.06,
            z + end * 0.04,
          ),
      );
    put(kit, 'dark', box(0.62, 0.8, 0.03, 0, WALL + 1.1, z + end * 0.02));
    for (let i = 0; i < 6; i++)
      put(kit, 'trim', box(0.62, 0.05, 0.05, 0, WALL + 0.78 + i * 0.13, z + end * 0.04));
    for (const x of [-0.35, 0.35])
      put(kit, 'trim', box(0.09, 0.95, 0.06, x, WALL + 1.1, z + end * 0.04));
    for (const y of [0.66, 1.54])
      put(kit, 'trim', box(0.79, 0.09, 0.06, 0, WALL + y, z + end * 0.04));
  }

  // Gutters along the eaves, and pipes down from them.
  for (const x of [-1, 1]) {
    const eave = x * (HOUSE_DEPTH / 2 + OVERHANG + 0.05);
    put(kit, 'metal', box(0.16, 0.14, HOUSE_WIDTH + 0.9, eave, WALL - 0.02, 0));
    for (const z of [-1, 1]) {
      const wall = x * (HOUSE_DEPTH / 2 + 0.1);
      const corner = z * (SIDE - 0.3);
      put(
        kit,
        'metal',
        new THREE.CylinderGeometry(0.05, 0.05, WALL - 0.75, 8).translate(
          wall,
          (WALL - 0.75) / 2 + 0.12,
          corner,
        ),
        new THREE.CylinderGeometry(0.05, 0.05, Math.hypot(eave - wall, 0.5), 8)
          .rotateZ(Math.atan2(-(eave - wall), 0.5))
          .translate((wall + eave) / 2, WALL - 0.36, corner),
        new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8)
          .rotateZ(Math.PI / 2 - 0.3)
          .translate(wall + x * 0.12, 0.1, corner),
      );
    }
  }

  // The door: panels, two panes at the top, a casing, a mat.
  put(kit, 'door', box(0.05, 2.6, 1.5, FRONT + 0.015, 1.3, 0));
  for (const z of [-0.36, 0.36]) {
    put(
      kit,
      'door',
      box(0.04, 0.72, 0.52, FRONT + 0.04, 0.62, z),
      box(0.04, 0.66, 0.52, FRONT + 0.04, 1.45, z),
    );
    put(kit, 'lit', box(0.02, 0.42, 0.5, FRONT + 0.04, 2.16, z));
  }
  for (const z of [-0.83, 0.83]) put(kit, 'trim', box(0.12, 2.6, 0.16, FRONT + 0.03, 1.3, z));
  put(kit, 'trim', box(0.14, 0.09, 1.95, FRONT + 0.04, 2.64, 0));
  put(kit, 'dark', box(0.6, 0.02, 1.1, FRONT + 0.55, 0.21, 0));

  // The porch: a little roof on two posts over the step.
  const reach = 1.35;
  for (const z of [-0.98, 0.98]) {
    put(
      kit,
      'trim',
      box(0.13, 3.05, 0.13, FRONT + reach - 0.25, 1.7, z),
      box(0.22, 0.16, 0.22, FRONT + reach - 0.25, 0.28, z),
      box(0.22, 0.12, 0.22, FRONT + reach - 0.25, 3.14, z),
      box(reach, 0.14, 0.12, FRONT + reach / 2, 3.27, z),
    );
  }
  put(kit, 'trim', box(0.12, 0.2, 2.3, FRONT + reach - 0.02, 3.27, 0));
  put(
    kit,
    'shingle',
    new THREE.BoxGeometry(reach + 0.28, 0.09, 2.6)
      .rotateZ(-0.3)
      .translate(FRONT + reach / 2 + 0.08, 3.6, 0),
  );
  put(kit, 'stone', box(0.4, 0.1, 2.0, FRONT + 1.35, 0.05, 0));

  // The fence: rails, and pickets between (and points on top of) the ones already there.
  const fence = FRONT + HOUSE_YARD - 0.2;
  const gap = (z: number) => Math.abs(z) < 1 || Math.abs(z - g * 2.6) < GARAGE_WIDTH / 2 + 0.2;
  const first = -SIDE - 1;
  const spots = Array.from({ length: 32 }, (_, i) => first + i * 0.35).filter(
    (z) => z <= SIDE + 1.01,
  );
  for (const [i, z] of spots.entries()) {
    if (gap(z)) continue;
    if (i % 2) put(kit, 'trim', box(0.06, 0.8, 0.1, fence, 0.4, z));
    put(
      kit,
      'trim',
      new THREE.ConeGeometry(0.075, 0.12, 4).rotateY(Math.PI / 4).translate(fence, 0.86, z),
    );
    if (spots[i + 1] !== undefined && !gap(spots[i + 1]!))
      for (const y of [0.25, 0.62]) put(kit, 'trim', box(0.05, 0.08, 0.36, fence, y, z + 0.175));
  }
  return kit;
}

/** Which end of a house its garage is at, in the house's own frame (as town.ts works it out). */
const garageEnd = (house: House, turn: number): 1 | -1 =>
  (house.garage.door.x - house.x) * Math.sin(turn) +
    (house.garage.door.z - house.z) * Math.cos(turn) >
  0
    ? 1
    : -1;

/** A part's color on this house (its walls and roof are softened just as realLook does). */
function colorOf(part: Part, house: House, i: number): THREE.Color {
  switch (part) {
    case 'accent':
      return new THREE.Color(house.roof);
    case 'shingle':
      return new THREE.Color(house.roof).lerp(new THREE.Color('#77757c'), 0.45);
    case 'gable':
      return new THREE.Color(house.color).lerp(new THREE.Color('#b9b2a8'), 0.35);
    case 'door':
      return new THREE.Color(DOORS[i % DOORS.length]);
    default:
      return new THREE.Color(1, 1, 1);
  }
}

const DOORS = ['#7a2e24', '#27506b', '#35563a', '#5a3420', '#8a6a24', '#4a3560'];

function addHouses(g: THREE.Group, panes: Pane[]): void {
  const white = new THREE.Color(1, 1, 1);
  const materials: Record<Part, THREE.Material> = {
    trim: plain('#d9d2c6', 0.65),
    accent: plain('#ffffff', 0.7),
    door: plain('#ffffff', 0.45),
    shingle: surface('roof', { tile: 3, local: true, tint: white.clone().multiplyScalar(2.6) }),
    gable: surface('siding', { tile: 1.5, local: true, tint: white.clone().multiplyScalar(1.9) }),
    stone: plain('#8d857c', 0.9),
    metal: plain('#c9c6c0', 0.45, 0.4),
    dark: plain('#2a2420', 0.9),
    lit: glowing('#ffc27a', 1.05),
  };
  for (const end of [1, -1] as const) {
    const houses = HOUSES.map((house, i) => {
      const turn = house.rotY - Math.PI / 2;
      return { house, i, turn, end: garageEnd(house, turn) };
    }).filter((h) => h.end === end);
    if (!houses.length) continue;
    const places = houses.map(({ house, turn }) =>
      new THREE.Matrix4().makeRotationY(turn).setPosition(house.x, 0, house.z),
    );
    for (const at of places)
      for (const w of houseWindows(end))
        panes.push({ ...w, matrix: at.clone().multiply(w.matrix), kind: 'home' });
    for (const [part, pieces] of Object.entries(houseKit(end)) as Array<
      [Part, THREE.BufferGeometry[]]
    >) {
      const geometry = mergeGeometries(pieces.map((p) => (p.index ? p.toNonIndexed() : p)))!;
      for (const p of pieces) p.dispose();
      const all = new THREE.InstancedMesh(geometry, materials[part], houses.length);
      houses.forEach(({ house, i }, n) => {
        all.setMatrixAt(n, places[n]!);
        all.setColorAt(n, colorOf(part, house, i));
      });
      all.castShadow = part === 'trim' || part === 'shingle';
      all.receiveShadow = part !== 'lit';
      g.add(all);
    }
  }
}

// ------------------------------------------------------------------ shops

/** The frames on the shops you can walk into: gone while you're in one, like the wall they're on. */
export const OPEN_FRONTS = 'open-fronts';

const SHUT_GLASS = { x: -1.8, y: 2.4, width: 5.4, height: 3.2 };
/** As shopInterior.ts builds it. */
const OPEN_GLASS = { x: -1.525, y: 2.1, width: 6.45, height: 2.6 };
const DOOR = { width: 1.8, height: 3.2 };

function comingSoon(): THREE.Material {
  const map = canvasTexture(512, 144, (c, w, h) => {
    c.fillStyle = '#f2ead8';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = PALETTE.red;
    c.lineWidth = 8;
    c.strokeRect(12, 12, w - 24, h - 24);
    c.fillStyle = PALETTE.red;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 62px ${FONT}`;
    c.fillText('COMING SOON', w / 2, h / 2 + 4, w - 64);
  });
  return plain('#ffffff', 0.9, 0, { map });
}

function addShopFronts(g: THREE.Group, panes: Pane[]): void {
  /** Round the shops that are shut, and those you can walk into (whose fronts come and go). */
  const shut: Kit = {};
  const walkIn: Kit = {};
  const banners: THREE.BufferGeometry[] = [];
  // Facing the street: +z out of the wall, x the other way along it.
  const place = (x: number, y: number) =>
    new THREE.Matrix4().makeRotationY(Math.PI).setPosition(x, y, STOREFRONT_Z - 0.03);
  STOREFRONTS.forEach((shop, i) => {
    const { x, doorX } = storefrontAt(i);
    const open = SHOP_INTERIORS.some((s) => 'station' in shop && s.kind === shop.station);
    const kit = open ? walkIn : shut;
    const size = open ? OPEN_GLASS : SHUT_GLASS;
    const glass = place(x + size.x, size.y);
    const { width: w, height: h } = size;
    put(
      kit,
      'dark',
      ...windowFrame(w, h, { across: open ? 1 : 3, up: 1 }).map((p) => p.applyMatrix4(glass)),
    );
    // Panels under the window.
    for (let k = 0; k < 3; k++) {
      const px = ((k - 1) * w) / 3;
      put(kit, 'stone', box(w / 3 - 0.14, 0.42, 0.06, px, -h / 2 - 0.42, 0.03).applyMatrix4(glass));
      put(kit, 'dark', box(w / 3 - 0.34, 0.26, 0.04, px, -h / 2 - 0.42, 0.06).applyMatrix4(glass));
    }
    // The door's frame, and the door if it's shut.
    const door = place(doorX, DOOR.height / 2);
    const { width: dw, height: dh } = DOOR;
    put(
      kit,
      'dark',
      box(0.13, dh + 0.13, 0.14, -dw / 2 - 0.065, 0.065, 0.05).applyMatrix4(door),
      box(0.13, dh + 0.13, 0.14, dw / 2 + 0.065, 0.065, 0.05).applyMatrix4(door),
      box(dw + 0.4, 0.13, 0.18, 0, dh / 2 + 0.065, 0.06).applyMatrix4(door),
    );
    if (!open) {
      panes.push({ matrix: glass, width: w, height: h, kind: 'shop' });
      panes.push({ matrix: door, width: dw, height: dh, kind: 'shop' });
      put(
        kit,
        'dark',
        box(0.16, dh, 0.06, -dw / 2 + 0.08, 0, 0.02).applyMatrix4(door),
        box(0.16, dh, 0.06, dw / 2 - 0.08, 0, 0.02).applyMatrix4(door),
        box(dw, 0.5, 0.06, 0, -dh / 2 + 0.25, 0.02).applyMatrix4(door),
        box(dw, 0.16, 0.06, 0, dh / 2 - 0.08, 0.02).applyMatrix4(door),
      );
      put(kit, 'metal', box(dw - 0.36, 0.06, 0.06, 0, -0.35, 0.09).applyMatrix4(door));
      banners.push(
        new THREE.PlaneGeometry(2.9, 0.82)
          .rotateZ(0.05)
          .translate(0, 0.75, 0.08)
          .applyMatrix4(glass),
      );
    }
    // Lamps on curved arms over the sign, where there's wall to hang them on.
    if (7 + ((i * 37) % 5) >= 8)
      for (const lx of [-2.3, 0, 2.3]) {
        const lamp = new THREE.Matrix4()
          .makeRotationY(Math.PI)
          .setPosition(x + lx, 6.92, STOREFRONT_Z);
        put(
          shut,
          'metal',
          new THREE.TorusGeometry(0.26, 0.022, 6, 14, Math.PI)
            .rotateY(-Math.PI / 2)
            .translate(0, 0, 0.26)
            .applyMatrix4(lamp),
          new THREE.CylinderGeometry(0.05, 0.17, 0.2, 14, 1, true)
            .translate(0, -0.06, 0.52)
            .applyMatrix4(lamp),
        );
        put(
          shut,
          'lit',
          new THREE.SphereGeometry(0.075, 10, 8).translate(0, -0.12, 0.52).applyMatrix4(lamp),
        );
      }
  });
  const materials: Partial<Record<Part, THREE.Material>> = {
    dark: plain('#2b2523', 0.45, 0.2),
    stone: plain('#6b6058', 0.85),
    metal: plain('#b8822f', 0.4, 0.85, { side: THREE.DoubleSide }),
    lit: glowing('#ffcf8a', 2.6),
  };
  const fronts = new THREE.Group();
  fronts.name = OPEN_FRONTS;
  g.add(fronts);
  const add = (to: THREE.Group, pieces: THREE.BufferGeometry[], material: THREE.Material) => {
    const mesh = new THREE.Mesh(
      mergeGeometries(pieces.map((p) => (p.index ? p.toNonIndexed() : p)))!,
      material,
    );
    mesh.receiveShadow = true;
    to.add(mesh);
  };
  for (const [to, kit] of [
    [g, shut],
    [fronts, walkIn],
  ] as const)
    for (const [part, pieces] of Object.entries(kit) as Array<[Part, THREE.BufferGeometry[]]>)
      add(to, pieces, materials[part]!);
  if (banners.length) add(g, banners, noOutline(comingSoon()));
}

export function buildFacades(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'facades';
  const panes: Pane[] = [];
  addHouses(g, panes);
  addShopFronts(g, panes);
  g.add(buildPanes(panes));
  return g;
}
