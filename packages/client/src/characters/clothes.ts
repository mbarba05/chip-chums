/**
 * What a critter wears below the waist: trousers that go with the top, and shoes to match.
 * Shapes hang from their joints (hip, knee, ankle), as the rest of the body's do.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TopStyle } from '@chip-chums/shared';
import { finish, type Finish } from '../style/finish';
import { addMesh, noOutline, toon } from '../style/toon';
import { shade, tint } from './wardrobe';

export type TrouserCut = 'jeans' | 'slacks' | 'joggers' | 'cargo';
export type ShoeKind = 'sneaker' | 'oxford' | 'boot';
export interface Bottoms {
  cut: TrouserCut;
  color: string;
  shoe: ShoeKind;
  shoeColor: string;
}

const DENIM = ['#2f4a75', '#24365c', '#4d6c98', '#26282f'];
const KHAKI = ['#7d6f52', '#4e5440', '#3b3d43'];
const SWEATS = ['#3a3d46', '#24262d', '#6d717c'];

/** The same critter always picks the same ones, whatever color their top is. */
export function bottomsFor(top: TopStyle, color: string, who: string): Bottoms {
  let h = 7;
  for (let i = 0; i < who.length; i++) h = (Math.imul(h, 31) + who.charCodeAt(i)) >>> 0;
  const pick = (from: readonly string[]) => from[(h >>> 4) % from.length]!;
  const white = '#ece9e2';
  switch (top) {
    case 'suit':
      return { cut: 'slacks', color: shade(color, 0.08), shoe: 'oxford', shoeColor: '#17130f' };
    case 'blazer':
    case 'vest':
      return {
        cut: 'slacks',
        color: pick(['#2d2f38', '#8a7a5e', '#3f4654']),
        shoe: 'oxford',
        shoeColor: '#4a2a18',
      };
    case 'jacket':
      return {
        cut: 'jeans',
        color: '#26282f',
        shoe: 'boot',
        shoeColor: pick(['#3a2417', '#1b1918']),
      };
    case 'hoodie':
    case 'tank':
      return { cut: 'joggers', color: pick(SWEATS), shoe: 'sneaker', shoeColor: white };
    default:
      return h % 3
        ? {
            cut: 'jeans',
            color: pick(DENIM),
            shoe: 'sneaker',
            shoeColor: h % 2 ? white : shade(color, 0.3),
          }
        : { cut: 'cargo', color: pick(KHAKI), shoe: 'sneaker', shoeColor: white };
  }
}

const CLOTH: Readonly<Record<TrouserCut, Finish>> = {
  jeans: 'denim',
  slacks: 'suiting',
  joggers: 'cloth',
  cargo: 'canvas',
};

export const trouserCloth = (b: Bottoms) => CLOTH[b.cut];

/** A tube of cloth down from the origin: how wide it is at each share of its length. */
function leg(length: number, wide: (k: number) => number): THREE.BufferGeometry {
  const rows = 18;
  const points: THREE.Vector2[] = [];
  for (let i = 0; i <= rows; i++) {
    const k = i / rows;
    points.push(new THREE.Vector2(wide(k), -length * k));
  }
  // From the bottom up, so that it faces outward.
  return new THREE.LatheGeometry(points.reverse(), 18);
}

const bump = (k: number, at: number, r: number) => Math.exp(-(((k - at) / r) ** 2));

/** Trousers' two halves of a leg. */
export function addTrouserLeg(
  hip: THREE.Object3D,
  knee: THREE.Object3D,
  { cut, color }: Bottoms,
  { thigh, shin, wide, side }: { thigh: number; shin: number; wide: number; side: number },
): void {
  const cloth = finish(toon(color), CLOTH[cut]);
  const loose = { jeans: 1, slacks: 1, joggers: 1.08, cargo: 1.12 }[cut];
  const upper = mergeGeometries([
    leg(thigh, (k) => (0.158 - 0.03 * k) * loose),
    new THREE.SphereGeometry(0.128 * loose, 18, 12).translate(0, -thigh, 0),
  ]);
  addMesh(hip, upper, cloth).scale.set(wide, 1, wide);
  // They bunch up where they meet the shoe; joggers are gathered in at a cuff.
  const long = shin - 0.03;
  const lower = leg(long, (k) => {
    const straight = 0.128 - 0.012 * k;
    if (cut === 'joggers')
      return (0.13 + 0.012 * bump(k, 0.72, 0.2) - 0.03 * bump(k, 1, 0.12)) * loose;
    const folds = cut === 'slacks' ? 0.003 : 0.008;
    return (
      (straight + folds * (bump(k, 0.97, 0.05) + bump(k, 0.83, 0.05) + 0.6 * bump(k, 0.7, 0.05))) *
      loose
    );
  });
  addMesh(knee, lower, cloth).scale.set(wide, 1, wide);
  const trim = finish(noOutline(toon(shade(color, 0.3))), CLOTH[cut]);
  const at = (r: number, y: number) => ({ x: side * r * wide, y });
  if (cut === 'cargo') {
    // Big pockets with flaps, on the outside of each thigh.
    addMesh(hip, new THREE.BoxGeometry(0.05, 0.17, 0.17), cloth, at(0.162, -thigh * 0.62));
    addMesh(hip, new THREE.BoxGeometry(0.06, 0.05, 0.18), trim, at(0.163, -thigh * 0.62 + 0.075));
  } else if (cut === 'joggers') {
    const stripe = finish(noOutline(toon(tint(color, 0.75))), 'cloth');
    addMesh(
      hip,
      new THREE.BoxGeometry(0.02, thigh * 0.9, 0.035),
      stripe,
      at(0.151, -thigh * 0.5),
    ).rotation.z = side * -0.09;
    addMesh(knee, new THREE.BoxGeometry(0.02, shin * 0.7, 0.035), stripe, at(0.139, -shin * 0.38));
  } else if (cut === 'jeans') {
    // Turned-up hems.
    addMesh(
      knee,
      new THREE.CylinderGeometry(0.129, 0.131, 0.045, 18),
      finish(noOutline(toon(tint(color, 0.35))), 'denim'),
      {
        y: -long + 0.015,
      },
    ).scale.set(wide, 1, wide);
  }
}

const FOOT = { toe: 0.29, heel: 0.155, half: 0.125 };
/** A foot's outline from above: how far out each side is, going from the heel (0) to the toe (1). */
const outline = (k: number) =>
  Math.sqrt(Math.max(0, 1 - Math.abs(2 * k - 1) ** 3.4)) * (0.82 + 0.26 * smooth(k, 0.2, 0.68));
const smooth = THREE.MathUtils.smoothstep;

/** Something the shape of a foot, `tall(k, a)` high at each place along and across it. */
function footShape(
  y: number,
  tall: (along: number, across: number) => number,
  grow = 1,
): THREE.BufferGeometry {
  const rows = 16;
  const cols = 12;
  const at: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= rows; r++) {
    // Closer together at the heel and the toe, where it's curved.
    const k = (1 - Math.cos((r / rows) * Math.PI)) / 2;
    const half = FOOT.half * grow * outline(k);
    for (let c = 0; c <= cols; c++) {
      const a = Math.PI * (c / cols);
      at.push(-Math.cos(a) * half, y + tall(k, a), lerp(-FOOT.heel * grow, FOOT.toe * grow, k));
    }
  }
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = r * (cols + 1) + c;
      index.push(i, i + cols + 1, i + 1, i + 1, i + cols + 1, i + cols + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
const { lerp } = THREE.MathUtils;

/** How high the top of a shoe is, along the middle: up at the ankle, down over the toes. */
const instep = (k: number) =>
  lerp(0.17, 0.085, smooth(k, 0.32, 0.72)) *
  Math.sqrt(Math.max(0, 1 - up((k - 0.72) / 0.28) ** 2.4));
const up = (x: number) => Math.max(0, x);

/** A shoe on an ankle `high` above the ground. */
export function addShoe(
  ankle: THREE.Object3D,
  { shoe, shoeColor }: Bottoms,
  { accent, high, size }: { accent: string; high: number; size: number },
): void {
  const upper = finish(toon(shoeColor), shoe === 'sneaker' ? 'canvas' : 'leather');
  const sole = toon(shoe === 'sneaker' ? '#f4f1ea' : '#1d1815');
  const thick = shoe === 'sneaker' ? 0.05 : 0.035;
  const ground = -high;
  const place = (geometry: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = addMesh(ankle, geometry.scale(size, 1, size), m);
    mesh.castShadow = false;
    return mesh;
  };
  // The sole: its side is a wall up from the ground, and its top's covered by the shoe.
  place(
    footShape(ground, (_, a) => thick * Math.min(1, Math.sin(a) * 9), 1.05),
    sole,
  );
  place(
    footShape(ground + thick * 0.8, (k, a) => instep(k) * Math.sin(a) ** 0.62),
    upper,
  );
  const collar = shoe === 'boot' ? 0.16 : shoe === 'sneaker' ? 0.075 : 0.05;
  place(
    new THREE.CylinderGeometry(0.104, 0.11, collar, 18).translate(
      0,
      ground + 0.17 + collar / 2 - 0.02,
      -0.03,
    ),
    upper,
  );
  const lift = (k: number) => ground + thick * 0.8 + instep(k);
  const z = (k: number) => lerp(-FOOT.heel, FOOT.toe, k);
  if (shoe !== 'oxford') {
    // Laces across the instep.
    const lace = noOutline(toon(shoe === 'boot' ? '#b99a5b' : '#ffffff'));
    for (const k of [0.5, 0.57, 0.64])
      place(
        new THREE.BoxGeometry(0.1, 0.014, 0.016).rotateX(0.45).translate(0, lift(k) + 0.004, z(k)),
        lace,
      );
  }
  if (shoe === 'sneaker') {
    // A rubber toe, and a flash down each side.
    place(
      footShape(
        ground + thick * 0.8,
        (k, a) => (k < 0.86 ? 0 : (instep(k) + 0.006) * Math.sin(a) ** 0.62),
        1.012,
      ),
      sole,
    );
    for (const side of [-1, 1])
      place(
        new THREE.BoxGeometry(0.014, 0.026, 0.13)
          .rotateX(0.45)
          .rotateY(side * 0.1)
          .translate(side * 0.121, ground + thick + 0.048, 0.03),
        noOutline(toon(accent)),
      );
  } else if (shoe === 'oxford') {
    // The seam across a toe cap.
    place(
      new THREE.TorusGeometry(0.1, 0.005, 5, 14, Math.PI)
        .scale(1.02, 0.86, 1)
        .translate(0, ground + thick, z(0.76)),
      sole,
    );
  }
}

/** The same hand closed: knuckles down, the thumb across the front. */
export function fistShape(side: number): THREE.BufferGeometry {
  return mergeGeometries([
    new THREE.SphereGeometry(0.118, 13, 8).scale(0.98, 0.95, 0.86).translate(0, -0.045, 0.005),
    ...[-0.064, 0, 0.064].map((x) =>
      new THREE.CapsuleGeometry(0.041, 0.075, 3, 8).translate(x, -0.095, 0.062),
    ),
    new THREE.CapsuleGeometry(0.036, 0.09, 3, 8)
      .rotateZ(Math.PI / 2 - side * 0.25)
      .translate(-side * 0.045, -0.06, 0.115),
  ]);
}

/** A hand: a palm, three fingers a little curled, and a thumb. Hangs down from the wrist. */
export function pawShape(side: number): THREE.BufferGeometry {
  const finger = (x: number, long: number, r: number) =>
    mergeGeometries([
      new THREE.CapsuleGeometry(r, long * 0.45, 3, 8).rotateX(-0.25).translate(x, -0.125, 0.012),
      new THREE.CapsuleGeometry(r * 0.94, long * 0.4, 3, 8)
        .rotateX(-1.0)
        .translate(x, -0.125 - long * 0.42, 0.055),
    ]);
  return mergeGeometries([
    new THREE.SphereGeometry(0.118, 13, 8).scale(0.98, 1, 0.74).translate(0, -0.035, 0),
    finger(-0.068, 0.095, 0.039),
    finger(0, 0.11, 0.041),
    finger(0.068, 0.095, 0.039),
    new THREE.CapsuleGeometry(0.038, 0.06, 3, 8)
      .rotateZ(-side * 0.75)
      .rotateX(-0.45)
      .translate(-side * 0.112, -0.055, 0.045),
  ]);
}
