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

/** The details that make a top a polo, a hoodie, a suit... (the torso itself is already the top's color). */
export function addTopDetails(body: THREE.Object3D, top: TopStyle, color: string, t: Torso): void {
  const main = toon(color);
  const dark = toon(shade(color, 0.3));
  const light = toon(tint(color, 0.35));
  const shirt = toon(SHIRT);
  const neckY = t.top - 0.12;
  const chestY = (t.top + t.y) / 2;
  const z = t.front;
  /** A V of shirt down the front (jackets, blazers, suits, vests). */
  const vFront = (depth: number) => {
    const v = addMesh(body, new THREE.ConeGeometry(0.17, depth, 3), shirt, {
      y: neckY - depth / 2 + 0.04,
      z: z - 0.02,
    });
    v.rotation.set(0, Math.PI / 3, Math.PI);
    v.scale.set(1, 1, 0.28);
  };
  const button = (y: number, mat: THREE.Material) =>
    addMesh(body, new THREE.SphereGeometry(0.03, 8, 6), mat, { y, z: z + 0.005 });
  const lapels = (mat: THREE.Material) => {
    for (const side of [-1, 1]) {
      const l = addMesh(body, new THREE.BoxGeometry(0.09, 0.34, 0.04), mat, {
        x: side * 0.12,
        y: neckY - 0.14,
        z: z - 0.01,
      });
      l.rotation.set(-0.15, side * 0.35, side * 0.35);
    }
  };
  switch (top) {
    case 'tee':
    case 'tank':
      break;
    case 'polo': {
      for (const side of [-1, 1]) {
        const c = addMesh(body, new THREE.BoxGeometry(0.16, 0.05, 0.12), light, {
          x: side * 0.09,
          y: neckY + 0.06,
          z: z - 0.1,
        });
        c.rotation.set(0.5, 0, side * -0.4);
      }
      for (const dy of [0, 0.09]) button(neckY - 0.06 - dy, toon(SHIRT));
      break;
    }
    case 'hoodie': {
      // The hood bunched behind the neck, a front pocket and drawstrings.
      const hood = addMesh(body, new THREE.TorusGeometry(0.26, 0.11, 8, 16), main, {
        y: neckY + 0.02,
        z: -0.12,
      });
      hood.rotation.x = Math.PI / 2 - 0.5;
      addMesh(body, new THREE.BoxGeometry(t.half * 1.1, 0.2, 0.06), dark, {
        y: t.bottom + 0.34,
        z: z - 0.06,
      });
      for (const side of [-1, 1])
        addMesh(body, new THREE.CylinderGeometry(0.012, 0.012, 0.22, 5), toon(SHIRT), {
          x: side * 0.07,
          y: neckY - 0.12,
          z: z + 0.01,
        });
      break;
    }
    case 'sweater': {
      const collar = addMesh(body, new THREE.TorusGeometry(0.2, 0.05, 6, 16), light, {
        y: neckY + 0.05,
      });
      collar.rotation.x = Math.PI / 2;
      const hem = addMesh(
        body,
        new THREE.CylinderGeometry(t.half * 0.92, t.half * 0.9, 0.08, 18, 1, true),
        light,
        {
          y: t.bottom + 0.2,
        },
      );
      hem.scale.z = z / t.half;
      // A stripe across the chest.
      const stripe = addMesh(
        body,
        new THREE.CylinderGeometry(t.half * 1.02, t.half * 1.02, 0.07, 18, 1, true),
        light,
        {
          y: chestY,
        },
      );
      stripe.scale.z = (z / t.half) * 1.02;
      break;
    }
    case 'vest':
      vFront(0.36);
      for (const dy of [0.2, 0.32, 0.44]) button(neckY - dy, toon(PALETTE.gold));
      break;
    case 'jacket': {
      vFront(0.3);
      lapels(dark);
      // The zip, left open below the collar.
      addMesh(body, new THREE.BoxGeometry(0.02, 0.4, 0.02), toon('#c9ccd8'), {
        y: chestY - 0.22,
        z: z + 0.005,
      });
      break;
    }
    case 'blazer':
      vFront(0.34);
      lapels(dark);
      for (const dy of [0.42, 0.54]) button(neckY - dy, toon(PALETTE.gold));
      break;
    case 'suit': {
      vFront(0.4);
      lapels(dark);
      // A tie in a deeper shade (or red, on a dark suit).
      const darkSuit = Number.parseInt(color.slice(1), 16) < 0x404040;
      const tie = toon(darkSuit ? '#d9344a' : shade(color, 0.5));
      addMesh(body, new THREE.BoxGeometry(0.07, 0.05, 0.03), tie, { y: neckY + 0.0, z: z + 0.01 });
      const blade = addMesh(body, new THREE.ConeGeometry(0.06, 0.3, 4), tie, {
        y: neckY - 0.18,
        z: z + 0.01,
      });
      blade.rotation.z = Math.PI;
      blade.scale.z = 0.3;
      button(neckY - 0.5, dark);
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
  const main = toon(c);
  const band = toon(hat === 'fedora' || hat === 'topHat' ? '#d9344a' : shade(c, 0.45));
  const g = new THREE.Group();
  g.position.y = HAIR_HEIGHT[hair] ?? 0;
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

function starShape(): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + Math.PI / 2;
    const r = i % 2 ? 0.075 : 0.17;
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

/** Points on the top of the head, for spikes and curls. */
const onHead = (theta: number, phi: number, r = 0.58) =>
  new THREE.Vector3(
    Math.sin(theta) * Math.sin(phi) * r,
    Math.cos(theta) * r,
    Math.sin(theta) * Math.cos(phi) * r,
  );

export function addHair(head: THREE.Object3D, hair: HairStyle, color: string): void {
  if (hair === 'none') return;
  const mat = toon(color);
  const soft = noOutline(toon(color, { side: THREE.DoubleSide }));
  /** A cone standing out of the head at a point, pointing away from the centre. */
  const spike = (p: THREE.Vector3, r: number, len: number) => {
    const m = addMesh(head, new THREE.ConeGeometry(r, len, 8), mat, {});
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
  switch (hair) {
    case 'tuft':
      for (const [dx, tilt] of [
        [-0.07, 0.35],
        [0, 0],
        [0.07, -0.35],
      ] as const) {
        const t = addMesh(head, new THREE.ConeGeometry(0.06, 0.22, 8), mat, {
          x: dx,
          y: 0.66,
          z: 0.15,
        });
        t.rotation.set(0.3, 0, tilt);
      }
      break;
    case 'spikes':
      for (let i = 0; i < 9; i++) {
        const theta = i === 0 ? 0 : 0.55;
        const phi = ((i - 1) / 8) * TAU;
        spike(onHead(theta, phi), 0.1, 0.32);
      }
      break;
    case 'mohawk':
      for (let i = 0; i < 6; i++) {
        const theta = -0.9 + i * 0.36;
        const p = new THREE.Vector3(0, Math.cos(theta) * 0.58, Math.sin(theta) * 0.58);
        const m = addMesh(head, new THREE.ConeGeometry(0.06, 0.34, 4), mat, {});
        m.scale.z = 2.2;
        const dir = p.clone().normalize();
        m.position.copy(p.clone().add(dir.clone().multiplyScalar(0.12)));
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      }
      break;
    case 'bun':
      cap(0.75);
      addMesh(head, new THREE.SphereGeometry(0.2, 14, 10), mat, { y: 0.66, z: -0.12 });
      break;
    case 'ponytail': {
      cap(1.0);
      addMesh(head, new THREE.SphereGeometry(0.1, 10, 8), toon('#ff7aa8'), { y: 0.3, z: -0.58 });
      const tail = addMesh(head, new THREE.CapsuleGeometry(0.11, 0.4, 4, 10), mat, {
        y: 0.05,
        z: -0.72,
      });
      tail.rotation.x = 0.35;
      break;
    }
    case 'bob': {
      cap(1.75, 0.63);
      // Bangs across the forehead.
      addMesh(head, new THREE.SphereGeometry(0.3, 16, 10), mat, { y: 0.4, z: 0.36 }).scale.set(
        1.3,
        0.45,
        0.6,
      );
      break;
    }
    case 'curls':
      for (let i = 0; i < 16; i++) {
        const theta = i < 1 ? 0 : i < 7 ? 0.45 : 0.9;
        const n = i < 1 ? 1 : i < 7 ? 6 : 9;
        const phi = ((i % n) / n) * TAU + theta;
        // Leave the face clear.
        if (theta > 0.8 && Math.cos(phi) > 0.6) continue;
        addMesh(head, new THREE.SphereGeometry(0.14, 10, 8), mat, {}).position.copy(
          onHead(theta, phi, 0.6),
        );
      }
      break;
    case 'pompadour': {
      cap(0.9);
      const roll = addMesh(head, new THREE.CapsuleGeometry(0.17, 0.32, 6, 12), mat, {
        y: 0.6,
        z: 0.22,
      });
      roll.rotation.z = Math.PI / 2;
      roll.rotation.y = 0.1;
      break;
    }
    case 'afro':
      addMesh(head, new THREE.SphereGeometry(0.74, 22, 16), mat, { y: 0.4, z: -0.22 });
      break;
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
  const mat = toon(color);
  const at = UNDER_NOSE[snout];
  const mustache = () => {
    for (const side of [-1, 1]) {
      const m = addMesh(head, new THREE.CapsuleGeometry(0.045, 0.12, 4, 8), mat, {
        x: side * 0.08,
        y: at.y,
        z: at.z,
      });
      m.rotation.z = side * 1.25;
    }
  };
  const sideburns = () => {
    for (const side of [-1, 1]) {
      const s = addMesh(head, new THREE.CapsuleGeometry(0.07, 0.22, 4, 8), mat, {
        x: side * 0.52,
        y: -0.05,
        z: 0.14,
      });
      s.rotation.z = side * 0.15;
    }
  };
  switch (facial) {
    case 'soulPatch':
      addMesh(head, new THREE.SphereGeometry(0.05, 8, 6), mat, {
        y: at.y - 0.2,
        z: at.z - 0.14,
      }).scale.set(0.8, 1.3, 0.6);
      break;
    case 'mustache':
      mustache();
      break;
    case 'handlebar':
      mustache();
      for (const side of [-1, 1]) {
        const curl = addMesh(
          head,
          new THREE.TorusGeometry(0.05, 0.022, 6, 10, Math.PI * 1.3),
          mat,
          {
            x: side * 0.2,
            y: at.y + 0.03,
            z: at.z - 0.03,
          },
        );
        curl.rotation.z = side > 0 ? -0.6 : Math.PI + 0.6;
      }
      break;
    case 'sideburns':
      sideburns();
      break;
    case 'goatee': {
      const g = addMesh(head, new THREE.ConeGeometry(0.1, 0.24, 10), mat, { y: -0.5, z: 0.36 });
      g.rotation.x = Math.PI - 0.5;
      mustache();
      break;
    }
    case 'beard':
      sideburns();
      mustache();
      addMesh(
        head,
        new THREE.SphereGeometry(0.62, 22, 12, Math.PI / 2 - 1.5, 3.0, 1.75, 1.05),
        noOutline(toon(color, { side: THREE.DoubleSide })),
      );
      addMesh(head, new THREE.SphereGeometry(0.28, 14, 10), mat, { y: -0.45, z: 0.3 }).scale.set(
        1.2,
        0.8,
        0.9,
      );
      break;
  }
}
