/**
 * What a critter wears from the shops in town, built from simple shapes like
 * the rest of the body: the details that make a top a hoodie or a suit,
 * hats, glasses, hairstyles and facial hair.
 *
 * Head parts are placed in the head's own space (a ball of radius 0.58 at the
 * origin, eyes at y 0.1, the face toward +z), so they scale with the head.
 */
import type {
  EyewearStyle,
  FacialHair,
  Fit,
  HairStyle,
  HatStyle,
  TopStyle,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { finish } from '../style/finish';
import { PALETTE, addMesh, noOutline, toon } from '../style/toon';
import type { SnoutStyle } from './parts';

const TAU = Math.PI * 2;

/** How much wider (and deeper) a top is in each fit. */
export const FIT_SCALE: Record<Fit, number> = { slim: 0.9, regular: 1, baggy: 1.16 };

/** A color mixed toward black (amount 0–1). */
export function shade(color: string, amount: number): string {
  const n = Number.parseInt(color.slice(1), 16);
  const f = (c: number) => Math.round(c * (1 - amount));
  return `#${((f((n >> 16) & 255) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).padStart(6, '0')}`;
}

/** A color mixed toward white (amount 0–1). */
export function tint(color: string, amount: number): string {
  const n = Number.parseInt(color.slice(1), 16);
  const f = (c: number) => Math.round(c + (255 - c) * amount);
  return `#${((f((n >> 16) & 255) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).padStart(6, '0')}`;
}

/** Hair that hasn't been dyed: a deeper shade of the fur. */
export const naturalHair = (fur: string) => shade(fur, 0.35);

/** What sleeves are made of for each top: the top itself, bare fur, or a white shirt. */
export function sleevesOf(top: TopStyle): 'top' | 'fur' | 'shirt' {
  if (top === 'tank') return 'fur';
  if (top === 'vest') return 'shirt';
  return 'top';
}

const SHIRT = '#f7f4ee';

/** The torso's size, so details sit on its surface. */
export interface Torso {
  /** Centre height, and the top and bottom of the torso. */
  y: number;
  top: number;
  bottom: number;
  /** How far the front surface sticks out (z) at chest height. */
  front: number;
  /** Half the torso's width. */
  half: number;
}

/**
 * The torso's front surface, so details can lie on it: the body is a capsule, straight in the
 * middle and rounding off toward the hips and the shoulders.
 */
function torsoSurface(t: Torso) {
  const h = t.y / 1.05;
  /** How far out the body is at a height, as a share of its middle (1 there, 0 at the ends). */
  const round = (y: number) => {
    const over = Math.max(0, Math.abs((y - t.y) / h) - 0.21) / 0.44;
    return over >= 1 ? 0 : Math.sqrt(1 - over * over);
  };
  /** The front surface's z at (x, y), lifted a little so a detail sits on it, not in it. */
  const zAt = (x: number, y: number, lift: number) => {
    const k = round(y);
    const across = t.half * k;
    const f = across > 0 ? Math.sqrt(Math.max(0, 1 - (x / across) ** 2)) : 0;
    return t.front * k * f + lift;
  };
  return { round, zAt };
}

/** The details that make a top a polo, a hoodie, a suit... (the torso itself is already the top's color). */
export function addTopDetails(body: THREE.Object3D, top: TopStyle, color: string, t: Torso): void {
  const surface = torsoSurface(t);
  const flat = (c: string) => finish(noOutline(toon(c)), 'cloth');
  const main = finish(toon(color), 'cloth');
  const dark = flat(shade(color, 0.32));
  const light = flat(tint(color, 0.45));
  const shirt = flat(SHIRT);
  const gold = toon(PALETTE.gold);
  // The head hides the neckline, so a top shows itself on the chest and belly.
  const neckY = t.top - 0.12;
  const chestY = t.y + 0.14;
  const bellyY = t.y - 0.22;
  const hemY = t.bottom + 0.2;

  /**
   * A piece lying on the front of the body between two heights, its left and right edges
   * set for each height (so it can be a stripe, a V, a pocket or a tie).
   */
  const patch = (
    y0: number,
    y1: number,
    left: (y: number) => number,
    right: (y: number) => number,
    mat: THREE.Material,
    lift = 0.012,
  ) => {
    const rows = 10;
    const cols = 12;
    const positions: number[] = [];
    const index: number[] = [];
    for (let r = 0; r <= rows; r++) {
      const y = y0 + ((y1 - y0) * r) / rows;
      const l = left(y);
      const w = right(y) - l;
      for (let c = 0; c <= cols; c++) {
        const x = l + (w * c) / cols;
        positions.push(x, y, surface.zAt(x, y, lift));
      }
    }
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const i = r * (cols + 1) + c;
        index.push(i, i + 1, i + cols + 1, i + 1, i + cols + 2, i + cols + 1);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const m = addMesh(body, geo, mat);
    m.castShadow = false;
    return m;
  };
  const straight = (x0: number, x1: number) => [() => x0, () => x1] as const;
  /** A band all the way round (stripes, hems), following the body's curve. */
  const ring = (y0: number, y1: number, mat: THREE.Material, out = 1.025) => {
    const m = addMesh(
      body,
      new THREE.CylinderGeometry(
        t.half * surface.round(y1) * out,
        t.half * surface.round(y0) * out,
        y1 - y0,
        28,
        1,
        true,
      ),
      mat,
      { y: (y0 + y1) / 2 },
    );
    m.scale.z = t.front / t.half;
    m.castShadow = false;
  };
  /** A flat shape (a star, a crest) laid on the front, centered at (x, y). */
  const badge = (shape: THREE.Shape, x: number, y: number, mat: THREE.Material, lift = 0.02) => {
    const geo = new THREE.ShapeGeometry(shape, 6);
    const p = geo.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i) + x;
      const py = p.getY(i) + y;
      p.setXYZ(i, px, py, surface.zAt(px, py, lift));
    }
    geo.computeVertexNormals();
    addMesh(body, geo, mat).castShadow = false;
  };
  const circle = (r: number) => {
    const c = new THREE.Shape();
    c.absarc(0, 0, r, 0, TAU, false);
    return c;
  };
  const button = (x: number, y: number, mat: THREE.Material) =>
    addMesh(body, new THREE.SphereGeometry(0.032, 8, 6), mat, {
      x,
      y,
      z: surface.zAt(x, y, 0.01),
    });
  /** An open front: the shirt showing in a V from the neck down to `tip`. */
  const vFront = (tip: number, width: number) => {
    const w = (y: number) => (width * (y - tip)) / (neckY - tip);
    patch(tip, neckY, (y) => -w(y), w, shirt, 0.014);
    return w;
  };
  /** Lapels along both edges of a V. */
  const lapels = (tip: number, w: (y: number) => number, mat: THREE.Material) => {
    patch(
      tip + 0.02,
      neckY,
      (y) => -w(y) - 0.09,
      (y) => -w(y) + 0.005,
      mat,
      0.018,
    );
    patch(
      tip + 0.02,
      neckY,
      (y) => w(y) - 0.005,
      (y) => w(y) + 0.09,
      mat,
      0.018,
    );
  };
  const pocketSquare = () => {
    const sq = new THREE.Shape();
    sq.moveTo(-0.06, 0);
    sq.lineTo(0.06, 0);
    sq.lineTo(0.03, 0.07);
    sq.lineTo(0, 0.03);
    sq.lineTo(-0.03, 0.08);
    sq.closePath();
    badge(sq, t.half * 0.45, chestY + 0.02, shirt);
  };

  switch (top) {
    case 'tee': {
      // A big round print on the chest, with a star on it.
      badge(circle(0.17), 0, chestY - 0.06, light);
      badge(starShape(0.11, 0.05), 0, chestY - 0.06, flat(PALETTE.gold), 0.026);
      ring(hemY - 0.03, hemY + 0.03, dark);
      break;
    }
    case 'tank':
      // A sports vest: white trim round the hem and a racing band across the chest.
      ring(chestY - 0.08, chestY + 0.04, shirt);
      ring(chestY - 0.12, chestY - 0.08, dark);
      ring(hemY - 0.05, hemY + 0.04, shirt);
      break;
    case 'polo': {
      for (const side of [-1, 1]) {
        const c = addMesh(body, new THREE.BoxGeometry(0.16, 0.05, 0.12), main, {
          x: side * 0.09,
          y: neckY + 0.06,
          z: t.front - 0.1,
        });
        c.rotation.set(0.5, 0, side * -0.4);
      }
      // The buttoned placket down the front, and a crest on the chest.
      patch(chestY - 0.06, neckY, ...straight(-0.05, 0.05), light);
      for (const dy of [0, 0.1]) button(0, chestY + dy, shirt);
      const crest = new THREE.Shape();
      crest.moveTo(-0.06, 0.06);
      crest.lineTo(0.06, 0.06);
      crest.lineTo(0.06, -0.01);
      crest.quadraticCurveTo(0.05, -0.06, 0, -0.08);
      crest.quadraticCurveTo(-0.05, -0.06, -0.06, -0.01);
      crest.closePath();
      badge(crest, t.half * 0.48, chestY - 0.02, dark);
      ring(hemY - 0.06, hemY - 0.02, light);
      break;
    }
    case 'hoodie': {
      // A big hood bunched behind the neck.
      const hood = addMesh(body, new THREE.TorusGeometry(0.3, 0.14, 8, 18), main, {
        y: neckY + 0.02,
        z: -0.14,
      });
      hood.rotation.x = Math.PI / 2 - 0.5;
      // The pouch pocket across the belly, its openings at the sides.
      const pocket = (y: number) => t.half * (0.62 - (y - (bellyY - 0.14)) * 0.35);
      patch(bellyY - 0.14, bellyY + 0.14, (y) => -pocket(y), pocket, dark);
      patch(bellyY - 0.12, bellyY + 0.12, ...straight(-0.012, 0.012), main, 0.02);
      // Long drawstrings with knotted ends.
      for (const side of [-1, 1]) {
        patch(
          chestY - 0.12,
          neckY - 0.02,
          ...straight(side * 0.08 - 0.012, side * 0.08 + 0.012),
          shirt,
          0.02,
        );
        addMesh(body, new THREE.SphereGeometry(0.03, 8, 6), shirt, {
          x: side * 0.08,
          y: chestY - 0.13,
          z: surface.zAt(side * 0.08, chestY - 0.13, 0.02),
        });
      }
      ring(hemY - 0.07, hemY + 0.02, dark);
      break;
    }
    case 'sweater': {
      // A chunky knit: a band of zigzags across the chest between two stripes, and ribbed hems.
      ring(chestY + 0.07, chestY + 0.11, light);
      ring(chestY - 0.17, chestY - 0.13, light);
      const tooth = new THREE.Shape();
      tooth.moveTo(-0.065, 0);
      tooth.lineTo(0.065, 0);
      tooth.lineTo(0, 0.12);
      tooth.closePath();
      for (let i = -3; i <= 3; i++) {
        const x = i * 0.13;
        if (Math.abs(x) > t.half * 0.8) continue;
        badge(tooth, x, chestY - 0.12, light);
      }
      ring(hemY - 0.08, hemY + 0.04, dark);
      for (let k = -2; k <= 2; k++)
        patch(
          hemY - 0.07,
          hemY + 0.03,
          ...straight(k * 0.12 - 0.012, k * 0.12 + 0.012),
          main,
          0.03,
        );
      break;
    }
    case 'vest': {
      // Shirt in a deep V, buttons down to the hem, and two welt pockets.
      const tip = bellyY + 0.05;
      vFront(tip, 0.2);
      for (let k = 0; k < 4; k++) button(0, tip - 0.03 - k * 0.1, gold);
      for (const side of [-1, 1])
        patch(
          bellyY - 0.03,
          bellyY + 0.0,
          ...straight(side * 0.12 - 0.07, side * 0.12 + 0.07),
          dark,
        );
      break;
    }
    case 'jacket': {
      // Open over a white tee, zipper teeth down both edges, slanted pockets and a hem band.
      const half = 0.13;
      patch(hemY + 0.04, neckY, ...straight(-half, half), shirt, 0.014);
      const zip = flat('#c9ccd8');
      for (const side of [-1, 1])
        patch(hemY + 0.04, neckY, ...straight(side * half - 0.015, side * half + 0.015), zip, 0.02);
      for (const side of [-1, 1])
        patch(
          bellyY - 0.08,
          bellyY + 0.1,
          (y) => side * 0.24 + (y - bellyY) * side * 0.3 - 0.02,
          (y) => side * 0.24 + (y - bellyY) * side * 0.3 + 0.02,
          dark,
        );
      ring(hemY - 0.06, hemY + 0.04, dark);
      lapels(chestY + 0.18, () => half, dark);
      break;
    }
    case 'blazer': {
      const tip = t.y - 0.02;
      const w = vFront(tip, 0.24);
      lapels(tip, w, dark);
      for (const dy of [0.1, 0.22]) button(0, tip - dy, gold);
      pocketSquare();
      for (const side of [-1, 1])
        patch(
          bellyY - 0.04,
          bellyY - 0.01,
          ...straight(side * 0.22 - 0.09, side * 0.22 + 0.09),
          dark,
        );
      break;
    }
    case 'suit': {
      const tip = t.y - 0.08;
      const w = vFront(tip, 0.24);
      lapels(tip, w, dark);
      // A tie down to the belly (red on a dark suit), and a pocket square.
      const darkSuit = Number.parseInt(color.slice(1), 16) < 0x404040;
      const tie = flat(darkSuit ? '#d9344a' : shade(color, 0.55));
      const tieW = (y: number) =>
        y < tip
          ? 0.07 * Math.max(0, (y - (bellyY - 0.06)) / (tip - (bellyY - 0.06)))
          : 0.045 + (y - tip) * 0.05;
      patch(bellyY - 0.06, neckY, (y) => -tieW(y), tieW, tie, 0.022);
      button(0, bellyY - 0.12, dark);
      pocketSquare();
      break;
    }
  }
}

/** Where a hat sits: higher over tall hair. */
const HAIR_HEIGHT: Partial<Record<HairStyle, number>> = {
  afro: 0.32,
  mohawk: 0.14,
  pompadour: 0.12,
  bun: 0.1,
  spikes: 0.1,
  curls: 0.05,
};

/**
 * How far down each hat sits from where it's drawn. A straight-sided crown is wider than the
 * top of the head where it's drawn, so it'd hover with a gap all round; this brings its rim
 * down to meet the head (a sphere of radius 0.58), and a touch into it.
 */
const HAT_SINK: Partial<Record<HatStyle, number>> = {
  crown: 0.11,
  topHat: 0.08,
  fedora: 0.1,
  cowboy: 0.1,
  bucket: 0.08,
};

export const HAT_COLORS: Record<Exclude<HatStyle, 'none'>, string> = {
  cap: '#d9344a',
  beanie: '#4b8bff',
  bucket: '#ffc83d',
  headband: '#d9344a',
  beret: '#d9344a',
  party: '#ff8fb1',
  cowboy: '#8a5a3c',
  fedora: '#2b2440',
  topHat: '#2b2440',
  crown: '#d9344a',
};

/** The top half of a ball: a dome. */
const dome = (r: number, cut = Math.PI / 2) => new THREE.SphereGeometry(r, 24, 12, 0, TAU, 0, cut);

export function addHat(
  head: THREE.Object3D,
  hat: HatStyle,
  color: string | undefined,
  hair: HairStyle,
): void {
  if (hat === 'none') return;
  const c = color ?? HAT_COLORS[hat];
  const main = finish(toon(c), 'cloth');
  const band = finish(
    toon(hat === 'fedora' || hat === 'topHat' ? '#d9344a' : shade(c, 0.45)),
    'cloth',
  );
  const g = new THREE.Group();
  g.position.y = (HAIR_HEIGHT[hair] ?? 0) - (HAT_SINK[hat] ?? 0);
  head.add(g);
  switch (hat) {
    case 'cap': {
      addMesh(g, dome(0.6), main, { y: 0.24 }).scale.set(1.02, 0.72, 1.04);
      // The brim sticks out over the eyes.
      const brim = addMesh(
        g,
        new THREE.CylinderGeometry(0.38, 0.38, 0.04, 20, 1, false, -Math.PI / 2, Math.PI),
        main,
        {
          y: 0.28,
          z: 0.42,
        },
      );
      brim.scale.z = 1.25;
      brim.rotation.x = 0.1;
      addMesh(g, new THREE.SphereGeometry(0.05, 8, 6), band, { y: 0.67 });
      break;
    }
    case 'beanie': {
      addMesh(g, dome(0.61), main, { y: 0.2 }).scale.set(1, 0.85, 1);
      const rim = addMesh(g, new THREE.TorusGeometry(0.6, 0.07, 8, 24), toon(tint(c, 0.25)), {
        y: 0.26,
      });
      rim.rotation.x = Math.PI / 2;
      addMesh(g, new THREE.SphereGeometry(0.12, 10, 8), toon(tint(c, 0.5)), { y: 0.74 });
      break;
    }
    case 'bucket': {
      addMesh(g, new THREE.CylinderGeometry(0.4, 0.55, 0.36, 20), main, { y: 0.5 });
      addMesh(
        g,
        new THREE.CylinderGeometry(0.55, 0.78, 0.1, 24, 1, true),
        noOutline(toon(c, { side: THREE.DoubleSide })),
        {
          y: 0.33,
        },
      );
      addMesh(g, new THREE.CylinderGeometry(0.4, 0.4, 0.02, 20), main, { y: 0.68 });
      break;
    }
    case 'headband': {
      const b = addMesh(g, new THREE.TorusGeometry(0.585, 0.055, 8, 28), main, { y: 0.24 });
      b.rotation.x = Math.PI / 2 - 0.15;
      break;
    }
    case 'beret': {
      const b = addMesh(g, new THREE.SphereGeometry(0.56, 20, 12), main, { y: 0.48 });
      b.scale.set(1.08, 0.32, 1.08);
      b.rotation.z = 0.25;
      addMesh(g, new THREE.CylinderGeometry(0.025, 0.025, 0.1, 6), band, { x: -0.1, y: 0.68 });
      break;
    }
    case 'party': {
      const cone = addMesh(g, new THREE.ConeGeometry(0.24, 0.62, 16), main, { x: 0.08, y: 0.84 });
      cone.rotation.z = -0.15;
      addMesh(g, new THREE.SphereGeometry(0.08, 10, 8), toon('#ffe066'), { x: 0.13, y: 1.15 });
      // Polka dots.
      for (let i = 0; i < 5; i++) {
        const a = i * 1.3;
        addMesh(g, new THREE.SphereGeometry(0.035, 6, 4), noOutline(toon('#ffffff')), {
          x: 0.08 + Math.cos(a) * 0.15 * (1 - i * 0.15),
          y: 0.66 + i * 0.08,
          z: Math.sin(a) * 0.15 * (1 - i * 0.15),
        });
      }
      break;
    }
    case 'cowboy': {
      const crown = addMesh(g, new THREE.CylinderGeometry(0.3, 0.38, 0.42, 16), main, { y: 0.72 });
      crown.scale.z = 0.85;
      addMesh(g, new THREE.CylinderGeometry(0.385, 0.385, 0.08, 16), band, { y: 0.56 }).scale.z =
        0.86;
      addMesh(g, new THREE.CylinderGeometry(0.92, 0.92, 0.04, 28), main, { y: 0.5 }).scale.z = 0.8;
      // A rolled edge, so the brim reads as curling up.
      const roll = addMesh(g, new THREE.TorusGeometry(0.9, 0.035, 6, 32), main, { y: 0.53 });
      roll.rotation.x = Math.PI / 2;
      roll.scale.y = 0.8;
      break;
    }
    case 'fedora': {
      const crown = addMesh(g, new THREE.CylinderGeometry(0.32, 0.38, 0.36, 16), main, { y: 0.7 });
      crown.scale.z = 0.9;
      addMesh(g, new THREE.CylinderGeometry(0.385, 0.385, 0.08, 16), band, { y: 0.56 }).scale.z =
        0.9;
      const brim = addMesh(g, new THREE.CylinderGeometry(0.66, 0.66, 0.04, 24), main, { y: 0.5 });
      brim.rotation.x = 0.08;
      break;
    }
    case 'topHat': {
      addMesh(g, new THREE.CylinderGeometry(0.33, 0.31, 0.62, 18), main, { y: 0.86 });
      addMesh(g, new THREE.CylinderGeometry(0.315, 0.315, 0.1, 18), band, { y: 0.62 });
      addMesh(g, new THREE.CylinderGeometry(0.56, 0.56, 0.04, 24), main, { y: 0.55 });
      break;
    }
    case 'crown': {
      const gold = toon(PALETTE.gold);
      addMesh(
        g,
        new THREE.CylinderGeometry(0.4, 0.38, 0.2, 20, 1, true),
        noOutline(toon(PALETTE.gold, { side: THREE.DoubleSide })),
        {
          y: 0.62,
        },
      );
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        addMesh(g, new THREE.ConeGeometry(0.08, 0.2, 6), gold, {
          x: Math.sin(a) * 0.38,
          y: 0.8,
          z: Math.cos(a) * 0.38,
        });
        addMesh(g, new THREE.SphereGeometry(0.035, 8, 6), toon(c), {
          x: Math.sin(a) * 0.405,
          y: 0.62,
          z: Math.cos(a) * 0.405,
        });
        addMesh(g, new THREE.SphereGeometry(0.03, 6, 4), gold, {
          x: Math.sin(a) * 0.38,
          y: 0.91,
          z: Math.cos(a) * 0.38,
        });
      }
      break;
    }
  }
}

function starShape(outer = 0.17, inner = 0.075): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + Math.PI / 2;
    const r = i % 2 ? inner : outer;
    const [x, y] = [Math.cos(a) * r, Math.sin(a) * r];
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

export const EYEWEAR_COLORS: Record<Exclude<EyewearStyle, 'none'>, string> = {
  glasses: '#2b2440',
  round: '#8a5a3c',
  sunglasses: '#2b2440',
  aviators: '#2b2440',
  star: '#ff8fb1',
  monocle: '#ffb000',
};

/** Whether this eyewear hides the eyes behind dark lenses. */
export const hidesEyes = (e: EyewearStyle) =>
  e === 'sunglasses' || e === 'aviators' || e === 'star';

export function addEyewear(
  head: THREE.Object3D,
  eyewear: EyewearStyle,
  color: string | undefined,
): void {
  if (eyewear === 'none') return;
  const c = color ?? EYEWEAR_COLORS[eyewear];
  const frame = toon(c);
  const metal = toon(eyewear === 'aviators' ? PALETTE.gold : c);
  const lens = noOutline(toon(shade(c === '#2b2440' ? '#3a3a4a' : c, 0.55)));
  const Z = 0.69;
  const ring = (x: number, r: number, square: boolean, mat: THREE.Material) => {
    const t = addMesh(head, new THREE.TorusGeometry(r, 0.022, 6, square ? 4 : 20), mat, {
      x,
      y: 0.1,
      z: Z,
    });
    if (square) t.rotation.z = Math.PI / 4;
    return t;
  };
  const temples = (mat: THREE.Material) => {
    for (const side of [-1, 1]) {
      const arm = addMesh(head, new THREE.BoxGeometry(0.02, 0.02, 0.4), mat, {
        x: side * 0.43,
        y: 0.12,
        z: 0.45,
      });
      arm.rotation.y = side * -0.5;
    }
  };
  const bridge = (mat: THREE.Material) =>
    addMesh(head, new THREE.BoxGeometry(0.1, 0.02, 0.02), mat, { y: 0.14, z: Z + 0.01 });
  switch (eyewear) {
    case 'glasses':
      for (const side of [-1, 1]) ring(side * 0.21, 0.17, true, frame);
      bridge(frame);
      temples(frame);
      break;
    case 'round':
      for (const side of [-1, 1]) ring(side * 0.21, 0.14, false, frame);
      bridge(frame);
      temples(frame);
      break;
    case 'sunglasses':
      for (const side of [-1, 1]) {
        const l = addMesh(head, new THREE.CylinderGeometry(0.15, 0.15, 0.03, 20), lens, {
          x: side * 0.21,
          y: 0.1,
          z: Z,
        });
        l.rotation.x = Math.PI / 2;
        l.scale.set(1.1, 1, 0.85);
      }
      addMesh(head, new THREE.BoxGeometry(0.66, 0.04, 0.04), frame, { y: 0.21, z: Z });
      temples(frame);
      break;
    case 'aviators':
      for (const side of [-1, 1]) {
        const l = addMesh(head, new THREE.SphereGeometry(0.15, 16, 10), lens, {
          x: side * 0.21,
          y: 0.07,
          z: Z - 0.02,
        });
        l.scale.set(1.05, 1, 0.2);
        l.rotation.z = side * 0.2;
        ring(side * 0.21, 0.15, false, metal).scale.y = 0.95;
      }
      bridge(metal);
      addMesh(head, new THREE.BoxGeometry(0.16, 0.015, 0.015), metal, { y: 0.2, z: Z });
      temples(metal);
      break;
    case 'star':
      for (const side of [-1, 1])
        addMesh(
          head,
          new THREE.ExtrudeGeometry(starShape(), { depth: 0.04, bevelEnabled: false }),
          frame,
          {
            x: side * 0.21,
            y: 0.1,
            z: Z - 0.02,
          },
        );
      bridge(frame);
      break;
    case 'monocle': {
      const r = ring(0.21, 0.15, false, metal);
      r.position.z = Z + 0.01;
      const chain = addMesh(head, new THREE.CylinderGeometry(0.008, 0.008, 0.45, 4), metal, {
        x: 0.34,
        y: -0.18,
        z: Z - 0.05,
      });
      chain.rotation.z = 0.35;
      break;
    }
  }
}

/**
 * A smooth ball, gently lumpy (a unit radius, scaled to size): `lumps` how bumpy, `freq`
 * how many bumps round it, `detail` how finely it's made. Hair is made of these, soft
 * tufts and curls, not faceted rocks. Shared and cached, so a crowd of hair costs nothing
 * extra on the GPU.
 */
const blobs = new Map<string, THREE.BufferGeometry>();
function softBall(variant: number, lumps = 0.08, freq = 5, detail = 2): THREE.BufferGeometry {
  const key = `${variant}|${lumps}|${freq}|${detail}`;
  let geometry = blobs.get(key);
  if (geometry) return geometry;
  const ball = new THREE.IcosahedronGeometry(1, detail);
  ball.deleteAttribute('normal');
  ball.deleteAttribute('uv');
  // Joined up, so the normals come out smooth across the faces.
  geometry = mergeVertices(ball);
  const p = geometry.attributes.position!;
  const v = new THREE.Vector3();
  const s = variant * 1.7;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const bump =
      Math.sin(v.x * freq + s) * Math.sin(v.y * (freq + 1) + s * 2) * Math.sin(v.z * freq + s * 3) +
      0.5 * Math.sin(v.x * freq * 2.1 - s) * Math.sin(v.z * freq * 1.9 + s);
    v.multiplyScalar(1 + lumps * bump);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  blobs.set(key, geometry);
  return geometry;
}

/** Points on the top of the head, for spikes and curls. */
const onHead = (theta: number, phi: number, r = 0.58) =>
  new THREE.Vector3(
    Math.sin(theta) * Math.sin(phi) * r,
    Math.cos(theta) * r,
    Math.sin(theta) * Math.cos(phi) * r,
  );

export function addHair(head: THREE.Object3D, hair: HairStyle, color: string): void {
  if (hair === 'none') return;
  const mat = finish(toon(color), 'fur');
  const mats = [mat, finish(toon(shade(color, 0.14)), 'fur')];
  const soft = finish(noOutline(toon(color, { side: THREE.DoubleSide })), 'fur');
  let n = 0;
  /** A tuft of hair: a soft lumpy ball, in alternating shades so the tufts read apart. */
  const chunk = (p: THREE.Vector3, size: number, sx = 1, sy = 1, sz = 1) => {
    const m = addMesh(head, softBall(n % 3), mats[n % 2]!, {});
    m.position.copy(p);
    m.scale.set(sx * size, sy * size, sz * size);
    m.rotation.set(n * 1.31, n * 0.77, n * 2.03);
    n++;
    return m;
  };
  /** A cone standing out of the head at a point, pointing away from the centre. */
  const spike = (p: THREE.Vector3, r: number, len: number, sides = 8) => {
    const m = addMesh(head, new THREE.ConeGeometry(r, len, sides), mats[n++ % 2]!, {});
    const dir = p.clone().normalize();
    m.position.copy(p.clone().add(dir.clone().multiplyScalar(len * 0.35)));
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  };
  /** Hair over the top of the head, open at the face. */
  const cap = (thetaLength: number, r = 0.6) =>
    addMesh(
      head,
      new THREE.SphereGeometry(r, 24, 14, Math.PI / 2 + 0.8, TAU - 1.6, 0, thetaLength),
      soft,
    );
  /** A fringe of chunks across the forehead, from one temple to the other. */
  const fringe = (lat: number, size: number, count = 5) => {
    for (let i = 0; i < count; i++) {
      const phi = -0.85 + (1.7 * i) / (count - 1);
      chunk(onHead(lat, phi, 0.6), size, 1.1, 0.8, 0.8);
    }
  };
  switch (hair) {
    case 'tuft':
      // A cowlick: a few fat flicks of hair on top.
      for (const phi of [-0.5, 0, 0.5, 3.1]) spike(onHead(0.28, phi), 0.085, 0.3);
      break;
    case 'spikes':
      spike(onHead(0, 0), 0.12, 0.38);
      for (let i = 0; i < 8; i++) spike(onHead(0.5, (i / 8) * TAU), 0.11, 0.36);
      for (let i = 0; i < 6; i++) spike(onHead(0.95, (i / 6) * TAU + 0.5 + Math.PI / 6), 0.1, 0.3);
      break;
    case 'mohawk':
      for (let i = 0; i < 7; i++) {
        const theta = -0.95 + i * 0.32;
        const p = new THREE.Vector3(0, Math.cos(theta) * 0.58, Math.sin(theta) * 0.58);
        const m = addMesh(head, new THREE.ConeGeometry(0.07, 0.44, 8), mats[i % 2]!, {});
        m.scale.z = 2.2;
        const dir = p.clone().normalize();
        m.position.copy(p.clone().add(dir.clone().multiplyScalar(0.16)));
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      }
      break;
    case 'bun': {
      cap(0.8);
      // A big bun on top, chunks piled up, with a scrunchie round its base.
      chunk(new THREE.Vector3(0, 0.74, -0.1), 0.2);
      chunk(new THREE.Vector3(0.09, 0.8, -0.04), 0.14);
      chunk(new THREE.Vector3(-0.08, 0.82, -0.14), 0.14);
      const tie = addMesh(head, new THREE.TorusGeometry(0.15, 0.04, 6, 14), toon('#ff7aa8'), {
        y: 0.62,
        z: -0.1,
      });
      tie.rotation.x = Math.PI / 2;
      fringe(0.75, 0.09);
      break;
    }
    case 'ponytail': {
      cap(1.0);
      addMesh(head, new THREE.SphereGeometry(0.1, 10, 8), toon('#ff7aa8'), { y: 0.3, z: -0.58 });
      // The tail: chunks swinging down the back, getting smaller.
      [0.15, 0.14, 0.12, 0.1].forEach((size, i) =>
        chunk(new THREE.Vector3(0, 0.18 - i * 0.17, -0.7 - i * 0.05), size, 1, 1.2, 1),
      );
      fringe(0.8, 0.09);
      break;
    }
    case 'bob': {
      cap(1.75, 0.63);
      // A heavy fringe, and chunks falling past the cheeks.
      fringe(0.62, 0.12, 6);
      for (const side of [-1, 1])
        for (const lat of [1.25, 1.6, 1.95])
          chunk(onHead(lat, side * 1.25, 0.62), 0.13, 0.8, 1.2, 1);
      break;
    }
    case 'curls':
      // Ringlets all over: chunky little balls, leaving the face clear.
      for (const [theta, count] of [
        [0, 1],
        [0.42, 6],
        [0.85, 10],
        [1.25, 10],
      ] as const)
        for (let i = 0; i < count; i++) {
          const phi = (i / count) * TAU + theta;
          if (theta > 0.8 && Math.cos(phi) > 0.45) continue;
          chunk(onHead(theta, phi, 0.6), 0.15);
        }
      break;
    case 'pompadour': {
      cap(0.9);
      // A tall roll swept up off the forehead.
      const roll = addMesh(head, new THREE.CapsuleGeometry(0.2, 0.34, 6, 12), mat, {
        y: 0.64,
        z: 0.24,
      });
      roll.rotation.z = Math.PI / 2;
      roll.rotation.y = 0.1;
      chunk(new THREE.Vector3(0.05, 0.84, 0.3), 0.13, 1.2, 0.9, 1);
      break;
    }
    case 'afro': {
      // A big round cloud of tight curls: one soft ball, bumpy all over.
      const cloud = addMesh(head, softBall(7, 0.11, 9, 4), mat, { y: 0.4, z: -0.2 });
      cloud.scale.set(0.74, 0.7, 0.72);
      break;
    }
  }
}

/** Just under the nose, for each kind of snout. */
const UNDER_NOSE: Record<SnoutStyle, { y: number; z: number }> = {
  button: { y: -0.16, z: 0.64 },
  bunny: { y: -0.16, z: 0.64 },
  long: { y: -0.22, z: 0.84 },
  pointed: { y: -0.23, z: 0.75 },
  round: { y: -0.19, z: 0.72 },
};

export function addFacialHair(
  head: THREE.Object3D,
  facial: FacialHair,
  color: string,
  snout: SnoutStyle,
): void {
  if (facial === 'none') return;
  // Soft lumpy tufts packed together, in two shades so they read as separate tufts.
  // A full beard's many tufts blend into one soft mass: no outline between them, and
  // only a touch of shading apart.
  const blend = facial === 'beard';
  const mats = blend
    ? [noOutline(toon(color)), noOutline(toon(shade(color, 0.06)))]
    : [toon(color), toon(shade(color, 0.14))];
  for (const m of mats) finish(m, 'fur');
  const at = UNDER_NOSE[snout];
  let n = 0;
  /** One tuft: a soft lumpy ball, turned a different way each time. */
  const chunk = (x: number, y: number, z: number, size: number, sx = 1, sy = 1, sz = 1) => {
    const m = addMesh(head, softBall(n % 3, blend ? 0.04 : 0.06, 5, blend ? 3 : 2), mats[n % 2]!, {
      x,
      y,
      z,
    });
    m.scale.set(sx * size, sy * size, sz * size);
    m.rotation.set(n * 1.31, n * 0.77, n * 2.03);
    n++;
    return m;
  };
  /** A point on the face, `lat` below the eyes and `around` from the middle, just off the skin. */
  const onFace = (lat: number, around: number, r = 0.6) =>
    [
      Math.sin(around) * Math.cos(lat) * r,
      Math.sin(lat) * r,
      Math.cos(around) * Math.cos(lat) * r,
    ] as const;
  const mustache = (big = 1) => {
    for (const side of [-1, 1]) {
      chunk(side * 0.09, at.y, at.z - 0.02, 0.085 * big, 1.5, 0.8, 0.9);
      chunk(side * 0.19, at.y - 0.03, at.z - 0.08, 0.07 * big, 1.3, 0.8, 0.9);
    }
  };
  const sideburns = () => {
    for (const side of [-1, 1])
      for (const [lat, size] of [
        [0.0, 0.1],
        [-0.22, 0.11],
      ] as const)
        chunk(...onFace(lat, side * 1.25, 0.58), size, 0.8, 1.4, 1);
  };
  switch (facial) {
    case 'soulPatch':
      chunk(0, at.y - 0.2, at.z - 0.14, 0.065, 0.9, 1.3, 0.7);
      break;
    case 'mustache':
      mustache(1.15);
      break;
    case 'handlebar':
      mustache();
      // Tips waxed up into curls.
      for (const side of [-1, 1]) {
        chunk(side * 0.29, at.y + 0.02, at.z - 0.14, 0.05, 1, 1.3, 1);
        const curl = addMesh(
          head,
          new THREE.TorusGeometry(0.06, 0.026, 6, 10, Math.PI * 1.3),
          mats[0]!,
          { x: side * 0.31, y: at.y + 0.08, z: at.z - 0.15 },
        );
        curl.rotation.z = side > 0 ? -0.6 : Math.PI + 0.6;
      }
      break;
    case 'sideburns':
      sideburns();
      break;
    case 'goatee':
      mustache();
      // A pointed chin tuft, three chunks tapering down.
      chunk(0, -0.42, 0.42, 0.11, 1.2, 1, 0.9);
      chunk(0, -0.54, 0.39, 0.09, 1, 1.1, 0.9);
      chunk(0, -0.64, 0.34, 0.06, 0.9, 1.2, 0.9);
      break;
    case 'beard':
      // A full beard, not smooth but chunks packed along the jaw from ear to ear, a fuller
      // row under the chin, and a mustache on top.
      sideburns();
      for (const around of [-1.05, -0.62, -0.2, 0.2, 0.62, 1.05])
        chunk(...onFace(-0.55, around, 0.6), 0.15, 1, 1, 0.8);
      for (const around of [-0.75, -0.25, 0.25, 0.75])
        chunk(...onFace(-0.85, around, 0.58), 0.17, 1.05, 1, 0.85);
      chunk(0, -0.66, 0.34, 0.16, 1.15, 0.95, 0.9);
      mustache();
      break;
  }
}
