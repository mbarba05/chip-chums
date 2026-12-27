/**
 * The furniture for players' homes. Each piece is drawn facing +z with its middle at the
 * origin, inside its footprint (see FURNITURE in shared world/homes.ts), out of small pieces a
 * Kit merges: a whole roomful is drawn as one shape per stuff.
 */
import type { FurnitureId } from '@chip-chums/shared';
import * as THREE from 'three';
import type { Kit } from '../style/kit';

const OAK = '#b07a45';
const WALNUT = '#6b4226';
const CREAM = '#f7ecd8';
const STEEL = '#c3c8d2';
const DARK = '#241c30';
const BRASS = '#d9a43b';

type V3 = [number, number, number];

/** Four legs under something `w` by `d`, `h` high. */
function legs(k: Kit, color: string, w: number, d: number, h: number, r = 0.04): void {
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      k.post('wood', color, [r * 1.25, r * 0.8, h], [(x * w) / 2, h / 2, (z * d) / 2], 10);
}

function bed(k: Kit, w: number, d: number, royal: boolean): void {
  const wood = royal ? WALNUT : OAK;
  const quilt = royal ? '#7b2d8f' : '#4f86c6';
  const back = -d / 2;
  legs(k, wood, w - 0.2, d - 0.2, 0.2, 0.06);
  k.box('wood', wood, [w - 0.04, 0.2, d - 0.08], [0, 0.28, 0], 0.04);
  k.box('cloth', CREAM, [w - 0.12, 0.26, d - 0.18], [0, 0.48, 0.02], 0.1);
  // The quilt, turned down at the top, hanging over the sides.
  k.box('cloth', quilt, [w - 0.02, 0.27, d * 0.64], [0, 0.5, d * 0.16], 0.1);
  k.box('cloth', royal ? '#f0c95a' : '#e9f1fb', [w, 0.1, 0.3], [0, 0.61, -d * 0.13], 0.05);
  const across = royal ? [-0.52, 0.52] : [0];
  for (const x of across) {
    k.box('cloth', '#ffffff', [0.86, 0.2, 0.44], [x, 0.69, back + 0.38], 0.1);
    if (royal) k.box('cloth', '#f0c95a', [0.46, 0.18, 0.3], [x, 0.76, back + 0.66], 0.08);
  }
  if (!royal) {
    k.box('wood', wood, [w, 0.8, 0.09], [0, 0.72, back + 0.05], 0.04);
    k.box('wood', wood, [w, 0.42, 0.08], [0, 0.4, d / 2 - 0.05], 0.04);
    return;
  }
  // Velvet headboard with gold buttons, and a post at each corner.
  k.box('wood', wood, [w, 1.35, 0.1], [0, 0.95, back + 0.05], 0.04);
  k.box('cloth', quilt, [w - 0.3, 0.95, 0.1], [0, 1.08, back + 0.12], 0.05);
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 2; j++)
      k.add(
        'gloss',
        new THREE.SphereGeometry(0.035, 10, 8).translate(
          -0.8 + i * 0.4,
          0.95 + j * 0.32,
          back + 0.18,
        ),
        BRASS,
      );
  for (const x of [-1, 1])
    for (const [z, h] of [
      [back + 0.08, 1.75],
      [d / 2 - 0.08, 0.85],
    ] as const) {
      k.post('wood', wood, [0.05, 0.07, h], [x * (w / 2 - 0.07), h / 2, z]);
      k.add(
        'gloss',
        new THREE.SphereGeometry(0.09, 14, 10).translate(x * (w / 2 - 0.07), h + 0.05, z),
        BRASS,
      );
    }
}

/** A couch or an armchair: `seats` cushions between two arms. */
function sofa(k: Kit, w: number, d: number, seats: number, color: string, pale: string): void {
  legs(k, WALNUT, w - 0.24, d - 0.22, 0.14, 0.045);
  k.box('cloth', color, [w - 0.06, 0.24, d - 0.1], [0, 0.26, 0], 0.08);
  k.box('cloth', color, [w - 0.12, 0.78, 0.28], [0, 0.66, -d / 2 + 0.19], 0.12);
  for (const s of [-1, 1])
    k.box('cloth', color, [0.24, 0.5, d - 0.08], [s * (w / 2 - 0.14), 0.48, 0], 0.11);
  const inner = w - 0.54;
  const each = inner / seats;
  for (let i = 0; i < seats; i++) {
    const x = -inner / 2 + each * (i + 0.5);
    k.box('cloth', color, [each - 0.02, 0.18, d - 0.42], [x, 0.44, 0.1], 0.08);
    k.box('cloth', color, [each - 0.03, 0.46, 0.2], [x, 0.76, -d / 2 + 0.38], 0.09);
  }
  for (const s of seats > 1 ? [-1, 1] : [0]) {
    const g = new THREE.BoxGeometry(0.36, 0.36, 0.12);
    g.rotateZ(0.5).rotateX(-0.25);
    k.add('cloth', g.translate(s * (inner / 2 - 0.2), 0.78, -d / 2 + 0.52), pale);
  }
}

function books(k: Kit, x0: number, x1: number, y: number, z: number, seed: number): void {
  const colors = ['#b8433a', '#2f6f8f', '#e0a63a', '#4f8a55', '#7b4bd1', '#d9d2c0', '#334063'];
  for (let x = x0, i = seed; x < x1 - 0.07; i++) {
    const thick = 0.045 + ((i * 7) % 5) * 0.012;
    const tall = 0.25 + ((i * 11) % 6) * 0.018;
    k.box(
      'goods',
      colors[(i * 3) % colors.length]!,
      [thick, tall, 0.24],
      [x + thick / 2, y + tall / 2, z],
    );
    x += thick + 0.004;
    if (i % 9 === 8) x += 0.14;
  }
}

function plant(k: Kit): void {
  k.post('gloss', '#d9764a', [0.27, 0.19, 0.4], [0, 0.2, 0], 24);
  k.post('gloss', '#e58a5e', [0.3, 0.3, 0.07], [0, 0.4, 0], 24);
  k.post('matte', '#4a3324', [0.25, 0.25, 0.02], [0, 0.43, 0], 20);
  // Broad leaves arching out and up, each a bent, tapered blade.
  for (let i = 0; i < 13; i++) {
    const g = new THREE.PlaneGeometry(0.24, 1, 4, 8).translate(0, 0.5, 0);
    const p = g.getAttribute('position');
    const long = 0.85 + ((i * 5) % 7) * 0.06;
    const lean = i < 5 ? 0.25 : 0.62;
    for (let v = 0; v < p.count; v++) {
      const t = p.getY(v);
      const wide = Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.06)) * 1.15;
      const x = p.getX(v) * wide;
      p.setXYZ(v, x, t * long * (1 - lean * 0.45 * t), t * t * lean * 0.55 + Math.abs(x) * 0.35);
    }
    g.computeVertexNormals();
    const back = g.clone().scale(1, 1, 1);
    const index = back.getIndex()!;
    for (let t = 0; t < index.count; t += 3) {
      const a = index.getX(t);
      index.setX(t, index.getX(t + 1));
      index.setX(t + 1, a);
    }
    back.computeVertexNormals();
    const turn = i * 2.4;
    for (const side of [g, back])
      k.add('gloss', side.rotateY(turn).translate(0, 0.42, 0), i % 3 ? '#3f9a4f' : '#5cb85a');
  }
}

/** Draw a piece of furniture into a kit (at `kit.at`). */
export function drawFurniture(k: Kit, item: FurnitureId): void {
  const box = k.box.bind(k);
  switch (item) {
    case 'bed':
      return bed(k, 1.6, 2.4, false);
    case 'bigbed':
      return bed(k, 2.4, 2.5, true);
    case 'couch':
      return sofa(k, 2.6, 1.1, 2, '#3f7f83', '#f2c14e');
    case 'armchair':
      return sofa(k, 1.3, 1.1, 1, '#c65d47', '#f7e3bd');
    case 'wardrobe':
      box('wood', WALNUT, [1.6, 0.12, 0.7], [0, 0.06, 0], 0.02);
      box('wood', OAK, [1.52, 2.1, 0.62], [0, 1.15, -0.02], 0.03);
      box('wood', WALNUT, [1.6, 0.1, 0.72], [0, 2.24, 0], 0.03);
      for (const s of [-1, 1]) {
        box('wood', '#bd8850', [0.7, 1.92, 0.05], [s * 0.365, 1.16, 0.3], 0.02);
        for (const [y, h] of [
          [1.62, 0.78],
          [0.7, 0.78],
        ] as const)
          box('wood', '#a06c3a', [0.5, h, 0.03], [s * 0.365, y, 0.325], 0.02);
        box('gloss', BRASS, [0.03, 0.2, 0.05], [s * 0.07, 1.18, 0.345], 0.012);
      }
      return;
    case 'chair':
      legs(k, OAK, 0.5, 0.5, 0.52, 0.035);
      box('wood', OAK, [0.6, 0.07, 0.6], [0, 0.54, 0.02], 0.03);
      box('cloth', '#d9584a', [0.52, 0.06, 0.52], [0, 0.59, 0.02], 0.03);
      for (const s of [-1, 1])
        k.bar('wood', OAK, 0.032, [s * 0.25, 0.54, -0.25], [s * 0.25, 1.22, -0.32]);
      for (const y of [0.82, 1.0, 1.18])
        box('wood', OAK, [0.52, 0.1, 0.035], [0, y, -0.28 - (y - 0.8) * 0.1], 0.015);
      return;
    case 'coffee':
      legs(k, WALNUT, 1.15, 0.55, 0.38, 0.035);
      box('wood', WALNUT, [1.4, 0.07, 0.8], [0, 0.41, 0], 0.03);
      box('wood', OAK, [1.15, 0.04, 0.56], [0, 0.16, 0], 0.015);
      box('goods', '#b8433a', [0.34, 0.04, 0.25], [-0.38, 0.465, 0.08]);
      box('goods', '#f0e4c8', [0.3, 0.035, 0.22], [-0.36, 0.5, 0.07]);
      k.post('gloss', '#ffffff', [0.06, 0.045, 0.1], [0.3, 0.5, 0.1], 18);
      k.post('matte', '#4a2a18', [0.05, 0.05, 0.004], [0.3, 0.549, 0.1], 16);
      return;
    case 'table':
      legs(k, OAK, 1.7, 0.8, 0.86, 0.055);
      box('wood', OAK, [1.84, 0.12, 0.94], [0, 0.84, 0], 0.02);
      box('wood', '#bd8850', [2, 0.07, 1.1], [0, 0.93, 0], 0.03);
      for (const x of [-0.6, 0.6]) {
        k.post('gloss', '#ffffff', [0.18, 0.12, 0.025], [x, 0.98, 0.18], 26);
        k.post('gloss', '#8fd3e8', [0.05, 0.04, 0.14], [x + 0.26, 1.035, 0.05], 16);
      }
      // A bowl of fruit.
      k.post('gloss', '#4f86c6', [0.24, 0.12, 0.12], [0, 1.03, -0.12], 26);
      for (const [x, z, c] of [
        [-0.09, -0.12, '#d9344a'],
        [0.09, -0.16, '#ffb02e'],
        [0.02, -0.02, '#6fae3d'],
        [0, -0.12, '#ff8a3d'],
      ] as const)
        k.add('goods', new THREE.SphereGeometry(0.085, 14, 10).translate(x, 1.12, z), c);
      return;
    case 'kitchen': {
      box('matte', DARK, [2.5, 0.12, 0.6], [0, 0.06, -0.05]);
      box('gloss', '#e8efe6', [2.58, 0.8, 0.7], [0, 0.52, -0.04], 0.02);
      box('gloss', '#4b4753', [2.6, 0.06, 0.8], [0, 0.95, 0], 0.02);
      box('gloss', '#dfe7ea', [2.6, 0.5, 0.04], [0, 1.22, -0.37]);
      for (const x of [-1.08, -0.65, 0.95]) {
        box('gloss', '#cfe0d2', [0.38, 0.68, 0.03], [x, 0.52, 0.32], 0.015);
        box('gloss', BRASS, [0.16, 0.025, 0.03], [x, 0.78, 0.35], 0.01);
      }
      // The oven, with its rings and knobs; the sink and its tap.
      box('gloss', '#33303c', [0.86, 0.74, 0.04], [0.2, 0.52, 0.32], 0.02);
      box('glow', '#c8682a', [0.6, 0.28, 0.01], [0.2, 0.46, 0.345]);
      box('gloss', STEEL, [0.7, 0.03, 0.05], [0.2, 0.68, 0.37], 0.012);
      for (let i = 0; i < 4; i++)
        k.add(
          'gloss',
          new THREE.CylinderGeometry(0.035, 0.035, 0.04, 14)
            .rotateX(Math.PI / 2)
            .translate(-0.07 + i * 0.18, 0.81, 0.35),
          STEEL,
        );
      for (const x of [0, 0.42])
        for (const z of [-0.18, 0.16])
          k.post('gloss', '#17151d', [0.13, 0.13, 0.015], [x, 0.985, z], 24);
      k.post('gloss', '#d9344a', [0.15, 0.14, 0.2], [0, 1.09, -0.18], 24);
      k.post('gloss', '#e8637a', [0.155, 0.155, 0.02], [0, 1.2, -0.18], 24);
      box('gloss', STEEL, [0.62, 0.02, 0.46], [-0.84, 0.985, 0], 0.01);
      box('gloss', '#7d8390', [0.52, 0.02, 0.36], [-0.84, 0.99, 0]);
      k.bar('gloss', STEEL, 0.02, [-0.84, 0.98, -0.28], [-0.84, 1.28, -0.28]);
      k.bar('gloss', STEEL, 0.02, [-0.84, 1.28, -0.28], [-0.84, 1.24, -0.05]);
      return;
    }
    case 'fridge':
      box('gloss', '#a8dcd2', [0.94, 1.92, 0.7], [0, 1.02, -0.05], 0.09);
      box('gloss', '#b9e8df', [0.92, 0.6, 0.08], [0, 1.66, 0.33], 0.05);
      box('gloss', '#b9e8df', [0.92, 1.24, 0.08], [0, 0.71, 0.33], 0.05);
      for (const [y, h] of [
        [1.58, 0.26],
        [1.02, 0.4],
      ] as const)
        box('gloss', STEEL, [0.04, h, 0.05], [-0.36, y, 0.395], 0.015);
      for (const [x, y, c] of [
        [0.1, 1.05, '#ffd84d'],
        [0.24, 0.9, '#ff7aa8'],
      ] as const)
        box('goods', c, [0.12, 0.12, 0.01], [x, y, 0.375]);
      return;
    case 'tv':
      box('wood', WALNUT, [1.9, 0.42, 0.5], [0, 0.29, 0], 0.03);
      legs(k, OAK, 1.6, 0.34, 0.1, 0.04);
      for (const s of [-1, 1]) box('wood', OAK, [0.86, 0.3, 0.03], [s * 0.46, 0.29, 0.25], 0.015);
      box('gloss', DARK, [0.5, 0.03, 0.26], [0, 0.515, 0], 0.012);
      box('gloss', DARK, [0.1, 0.14, 0.06], [0, 0.58, -0.04]);
      box('gloss', '#14121a', [1.84, 1.08, 0.08], [0, 1.16, 0], 0.03);
      return;
    case 'bookshelf':
      for (const s of [-1, 1]) box('wood', OAK, [0.06, 2.1, 0.42], [s * 0.71, 1.05, 0], 0.01);
      box('wood', WALNUT, [1.4, 2.06, 0.03], [0, 1.05, -0.19]);
      for (let i = 0; i < 6; i++)
        box('wood', OAK, [1.4, 0.05, 0.4], [0, 0.06 + i * 0.405, 0], 0.008);
      for (let i = 0; i < 5; i++) {
        const y = 0.085 + i * 0.405;
        if (i === 2) {
          books(k, -0.66, 0.1, y, 0, 4);
          k.add(
            'gloss',
            new THREE.SphereGeometry(0.13, 20, 14).translate(0.38, y + 0.18, 0),
            '#4f9ac6',
          );
          k.post('gloss', BRASS, [0.03, 0.09, 0.05], [0.38, y + 0.025, 0]);
        } else books(k, -0.66, 0.66, y, 0, i * 5 + 1);
      }
      return;
    case 'lamp':
      k.post('gloss', BRASS, [0.2, 0.23, 0.05], [0, 0.025, 0], 28);
      k.post('gloss', BRASS, [0.02, 0.02, 1.5], [0, 0.78, 0], 12);
      k.add(
        'glow',
        new THREE.CylinderGeometry(0.17, 0.28, 0.36, 28, 1, false).translate(0, 1.62, 0),
        '#ffdf9c',
      );
      return;
    case 'plant':
      return plant(k);
    case 'aquarium':
      box('wood', DARK, [1.56, 0.66, 0.6], [0, 0.33, 0], 0.03);
      for (const s of [-1, 1])
        box('wood', '#3b2f4c', [0.7, 0.5, 0.02], [s * 0.37, 0.34, 0.305], 0.01);
      box('gloss', '#17131f', [1.58, 0.07, 0.62], [0, 1.52, 0], 0.02);
      box('goods', '#e8d3a0', [1.48, 0.09, 0.52], [0, 0.71, 0]);
      box('glow', '#3aa0d8', [1.5, 0.8, 0.01], [0, 1.1, -0.26]);
      for (const [x, z, h, c] of [
        [-0.55, -0.12, 0.42, '#4fae5a'],
        [-0.42, -0.08, 0.3, '#7ac74f'],
        [0.5, -0.14, 0.5, '#3f9a6f'],
      ] as const)
        k.add('gloss', new THREE.ConeGeometry(0.07, h, 7).translate(x, 0.74 + h / 2, z), c);
      k.add(
        'goods',
        new THREE.SphereGeometry(0.15, 10, 8).scale(1.3, 0.8, 1).translate(0.12, 0.8, -0.06),
        '#8a7f96',
      );
      k.add(
        'goods',
        new THREE.TorusGeometry(0.1, 0.04, 8, 16).translate(-0.12, 0.84, 0.05),
        '#ff7f8f',
      );
      return;
    case 'arcade': {
      const side = '#3a2bb0';
      box('gloss', DARK, [0.86, 0.82, 0.8], [0, 0.41, -0.06], 0.02);
      box('gloss', DARK, [0.86, 1.2, 0.46], [0, 1.4, -0.24], 0.02);
      for (const s of [-1, 1]) {
        box('gloss', side, [0.05, 2.02, 0.56], [s * 0.445, 1.01, -0.2], 0.02);
        box('gloss', side, [0.05, 1.0, 0.94], [s * 0.445, 0.5, 0], 0.02);
        box('glow', '#ff5fb0', [0.012, 1.7, 0.04], [s * 0.472, 1.05, -0.1]);
      }
      box('glow', '#ffd84d', [0.8, 0.22, 0.03], [0, 1.86, 0.02]);
      box('gloss', '#0d0b14', [0.78, 0.66, 0.03], [0, 1.34, 0.0]);
      // The game: a row of invaders over a little ship.
      box('glow', '#123a7a', [0.68, 0.54, 0.01], [0, 1.34, 0.02]);
      for (let i = 0; i < 5; i++)
        for (let j = 0; j < 2; j++)
          box(
            'glow',
            j ? '#7dff8a' : '#ff8ad0',
            [0.07, 0.055, 0.01],
            [-0.24 + i * 0.12, 1.42 + j * 0.1, 0.03],
          );
      box('glow', '#ffffff', [0.09, 0.04, 0.01], [0.06, 1.14, 0.03]);
      const deck = new THREE.BoxGeometry(0.84, 0.05, 0.42).rotateX(0.22);
      k.add('gloss', deck.translate(0, 0.94, 0.24), '#5a48e0');
      k.post('gloss', DARK, [0.014, 0.014, 0.14], [-0.22, 1.03, 0.24]);
      k.add(
        'gloss',
        new THREE.SphereGeometry(0.045, 14, 10).translate(-0.22, 1.11, 0.24),
        '#d9344a',
      );
      for (const [x, c] of [
        [0.05, '#ffd84d'],
        [0.18, '#4fd8ff'],
        [0.31, '#7dff8a'],
      ] as const)
        k.post('gloss', c, [0.04, 0.04, 0.03], [x, 0.98, 0.24], 16);
      return;
    }
    case 'trophies':
      box('wood', WALNUT, [1.3, 0.5, 0.52], [0, 0.25, 0], 0.03);
      box('wood', WALNUT, [1.3, 0.08, 0.52], [0, 1.98, 0], 0.03);
      box('cloth', '#6b1f3a', [1.2, 1.44, 0.03], [0, 1.22, -0.22]);
      for (const s of [-1, 1]) box('gloss', BRASS, [0.05, 1.46, 0.05], [s * 0.61, 1.22, 0.22]);
      box('gloss', '#e6eef2', [1.2, 0.03, 0.42], [0, 1.2, 0]);
      for (const [x, y, big] of [
        [-0.36, 0.5, 1],
        [0.05, 0.5, 1.35],
        [0.42, 0.5, 0.9],
        [-0.22, 1.215, 1],
        [0.28, 1.215, 1.1],
      ] as const)
        cup(k, [x, y, 0], big, x === 0.42 ? '#d3d7e0' : '#f2b93b');
      box('glow', '#fff0c4', [1.1, 0.02, 0.06], [0, 1.93, 0.1]);
      return;
    case 'plush': {
      // A teddy bear as big as you are, sat down.
      const ball = (c: string, r: number, x: number, y: number, z: number) =>
        k.add('cloth', new THREE.SphereGeometry(r, 18, 14).translate(x, y, z), c);
      const [fur, pale] = ['#c78a4b', '#f3dcb4'];
      ball(fur, 0.36, 0, 0.36, -0.05);
      ball(pale, 0.26, 0, 0.36, 0.1);
      ball(fur, 0.31, 0, 0.92, -0.02);
      ball(pale, 0.14, 0, 0.85, 0.22);
      ball(DARK, 0.045, 0, 0.9, 0.345);
      for (const s of [-1, 1]) {
        ball(fur, 0.12, s * 0.24, 1.18, -0.03);
        ball(pale, 0.07, s * 0.24, 1.18, 0.05);
        ball(DARK, 0.04, s * 0.12, 0.99, 0.25);
        ball(fur, 0.14, s * 0.37, 0.5, 0.05);
        ball(fur, 0.17, s * 0.24, 0.17, 0.24);
        ball(pale, 0.1, s * 0.24, 0.17, 0.35);
        box('cloth', '#d9344a', [0.16, 0.12, 0.05], [s * 0.1, 0.65, 0.27], 0.02);
      }
      return;
    }
    case 'chipcup':
      // The big one: on a plinth, with a checkered band and a chip on the front.
      box('wood', WALNUT, [0.7, 0.5, 0.7], [0, 0.25, 0], 0.04);
      box('gloss', BRASS, [0.4, 0.13, 0.02], [0, 0.27, 0.355]);
      for (let i = 0; i < 8; i++)
        for (const row of [0, 1])
          for (const s of [-1, 1])
            box(
              'gloss',
              (i + row) % 2 ? '#f5f2ea' : DARK,
              [0.0875, 0.04, 0.01],
              [-0.306 + i * 0.0875, 0.43 + row * 0.04, s * 0.352],
            );
      cup(k, [0, 0.5, 0], 2.7, '#f2b93b');
      k.add(
        'gloss',
        new THREE.CylinderGeometry(0.13, 0.13, 0.03, 24)
          .rotateX(Math.PI / 2)
          .translate(0, 1.24, 0.45),
        '#d9344a',
      );
      k.add(
        'gloss',
        new THREE.CylinderGeometry(0.085, 0.085, 0.034, 24)
          .rotateX(Math.PI / 2)
          .translate(0, 1.24, 0.45),
        '#f5f2ea',
      );
      return;
    case 'rug':
      for (const [r, y, c] of [
        [1.4, 0.012, '#5b3a8c'],
        [1.26, 0.018, '#f2c14e'],
        [1.16, 0.024, '#8a5bc4'],
        [0.7, 0.03, '#f7e3bd'],
        [0.6, 0.036, '#5b3a8c'],
      ] as const)
        k.post('cloth', c, [r, r, 0.012], [0, y, 0], 56);
      return;
    case 'longrug':
      box('cloth', '#8f2d35', [3.4, 0.014, 2.2], [0, 0.014, 0]);
      box('cloth', '#f0d7a0', [3.1, 0.014, 1.9], [0, 0.02, 0]);
      box('cloth', '#a8404a', [2.96, 0.014, 1.76], [0, 0.026, 0]);
      for (let i = -1; i <= 1; i++)
        k.add(
          'cloth',
          new THREE.CylinderGeometry(0.4, 0.4, 0.014, 4).translate(i * 0.95, 0.032, 0),
          i ? '#f0d7a0' : '#2f5f73',
        );
      return;
  }
}

/** A trophy cup on a little stand. */
function cup(k: Kit, [x, y, z]: V3, s: number, color: string): void {
  k.box('gloss', DARK, [0.16 * s, 0.07 * s, 0.16 * s], [x, y + 0.035 * s, z]);
  k.post('gloss', color, [0.02 * s, 0.05 * s, 0.12 * s], [x, y + 0.13 * s, z], 14);
  k.post('gloss', color, [0.11 * s, 0.04 * s, 0.18 * s], [x, y + 0.27 * s, z], 22);
  for (const side of [-1, 1])
    k.add(
      'gloss',
      new THREE.TorusGeometry(0.055 * s, 0.013 * s, 8, 16).translate(
        x + side * 0.115 * s,
        y + 0.29 * s,
        z,
      ),
      color,
    );
}
