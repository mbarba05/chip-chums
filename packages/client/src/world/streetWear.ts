/**
 * What the realistic look adds to the streets and the shops on Main Street: roads that have
 * been driven on for years, and shop fronts with fire escapes, neon and light on their walls.
 */
import {
  JUNCTIONS,
  LANE_ROAD,
  ROAD,
  STOREFRONTS,
  STOREFRONT_WIDTH,
  STOREFRONT_Z,
  STREET_LINES,
  shopHeight,
  storefrontAt,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, plainStuffs, seeded } from '../style/kit';
import { plain } from '../style/realMaterials';
import { FONT, canvasTexture, noOutline } from '../style/toon';

type Ctx = CanvasRenderingContext2D;

// ------------------------------------------------------------------ the road

const CELL = 256;
const SHEET = 4;
/** Where each kind of mark is on the sheet, and how big it is on the road (m). */
const MARKS = {
  crackA: { cell: 0, w: 4, d: 4 },
  crackB: { cell: 1, w: 5, d: 5 },
  tar: { cell: 2, w: 6, d: 6 },
  patch: { cell: 3, w: 2.6, d: 3.4 },
  patchB: { cell: 4, w: 1.8, d: 5 },
  oil: { cell: 5, w: 1.6, d: 1.6 },
  drain: { cell: 6, w: 1, d: 0.5 },
  cover: { cell: 7, w: 1.05, d: 1.05 },
  oilB: { cell: 8, w: 1.1, d: 2.6 },
} as const;
type Mark = keyof typeof MARKS;

function wander(c: Ctx, random: () => number, from: [number, number], turn: number, long: number) {
  let [x, y] = from;
  let a = turn;
  c.beginPath();
  c.moveTo(x, y);
  for (let i = 0; i < long; i++) {
    a += (random() - 0.5) * 1.1;
    a += (turn - a) * 0.25;
    x += Math.cos(a) * 9;
    y += Math.sin(a) * 9;
    if (x < 14 || y < 14 || x > CELL - 14 || y > CELL - 14) break;
    c.lineTo(x, y);
    if (random() < 0.12) c.moveTo(x, y);
  }
  c.stroke();
  return [x, y] as [number, number];
}

function markSheet(): THREE.CanvasTexture {
  return canvasTexture(CELL * SHEET, CELL * SHEET, (c) => {
    const random = seeded(77);
    const cell = (n: number, draw: () => void) => {
      c.save();
      c.translate((n % SHEET) * CELL, Math.floor(n / SHEET) * CELL);
      c.beginPath();
      c.rect(0, 0, CELL, CELL);
      c.clip();
      draw();
      c.restore();
    };
    for (const n of [0, 1])
      cell(n, () => {
        c.strokeStyle = 'rgba(14, 13, 14, 0.85)';
        for (let i = 0; i < 5 + n * 3; i++) {
          c.lineWidth = 1 + random() * 1.8;
          const start: [number, number] = [
            CELL * (0.3 + random() * 0.4),
            CELL * (0.3 + random() * 0.4),
          ];
          wander(c, random, start, random() * 6.3, 16);
        }
      });
    cell(2, () => {
      // Cracks somebody's been along with a bucket of tar.
      c.strokeStyle = 'rgba(12, 12, 14, 0.9)';
      c.lineCap = c.lineJoin = 'round';
      c.lineWidth = 5;
      const end = wander(c, random, [20, 120], 0.05, 30);
      wander(c, random, [end[0] * 0.5, 126], 1.2, 12);
      wander(c, random, [end[0] * 0.75, 120], -1.1, 12);
    });
    for (const n of [3, 4])
      cell(n, () => {
        // Dug up and filled in again.
        c.fillStyle = n === 3 ? 'rgba(20, 20, 23, 0.62)' : 'rgba(118, 114, 108, 0.35)';
        c.fillRect(12, 12, CELL - 24, CELL - 24);
        for (let i = 0; i < 1500; i++) {
          c.fillStyle = `rgba(${random() < 0.5 ? '8,8,10' : '150,146,140'}, ${random() * 0.22})`;
          c.fillRect(12 + random() * (CELL - 26), 12 + random() * (CELL - 26), 2, 2);
        }
        c.strokeStyle = 'rgba(8, 8, 10, 0.9)';
        c.lineWidth = 5;
        c.strokeRect(12, 12, CELL - 24, CELL - 24);
      });
    for (const n of [5, 8])
      cell(n, () => {
        for (let i = 0; i < 26; i++) {
          const [x, y] = [
            CELL * (0.5 + (random() - 0.5) * 0.42),
            CELL * (0.5 + (random() - 0.5) * 0.5),
          ];
          const r = 12 + random() * 44;
          const g = c.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, 'rgba(8, 7, 9, 0.3)');
          g.addColorStop(1, 'rgba(8, 7, 9, 0)');
          c.fillStyle = g;
          c.fillRect(0, 0, CELL, CELL);
        }
      });
    cell(6, () => {
      c.fillStyle = '#4b4a4a';
      c.fillRect(4, 4, CELL - 8, CELL - 8);
      c.fillStyle = '#08080a';
      for (let i = 0; i < 9; i++) c.fillRect(22 + i * 24.5, 30, 13, CELL - 60);
    });
    cell(7, () => {
      c.fillStyle = '#3c3b3c';
      c.beginPath();
      c.arc(CELL / 2, CELL / 2, CELL / 2 - 6, 0, 7);
      c.fill();
      c.strokeStyle = '#191819';
      c.lineWidth = 7;
      for (const r of [48, 82, 114]) {
        c.beginPath();
        c.arc(CELL / 2, CELL / 2, r, 0, 7);
        c.stroke();
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        c.beginPath();
        c.moveTo(CELL / 2 + Math.cos(a) * 50, CELL / 2 + Math.sin(a) * 50);
        c.lineTo(CELL / 2 + Math.cos(a) * 112, CELL / 2 + Math.sin(a) * 112);
        c.stroke();
      }
    });
  });
}

function addRoadWear(g: THREE.Group): void {
  const random = seeded(4242);
  const pieces: THREE.BufferGeometry[] = [];
  const lay = (mark: Mark, x: number, z: number, turn: number, size = 1) => {
    const { cell, w, d } = MARKS[mark];
    const plane = new THREE.PlaneGeometry(w * size, d * size);
    const uv = plane.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(
        i,
        ((cell % SHEET) + uv.getX(i)) / SHEET,
        1 - (Math.floor(cell / SHEET) + 1 - uv.getY(i)) / SHEET,
      );
    pieces.push(
      plane
        .rotateX(-Math.PI / 2)
        .rotateY(turn)
        .translate(x, 0.0072, z),
    );
  };
  const usual: Mark[] = [
    'crackA',
    'crackB',
    'tar',
    'tar',
    'crackA',
    'patch',
    'patchB',
    'oil',
    'oilB',
  ];
  STREET_LINES.forEach((l, n) => {
    const half = n === 0 ? (ROAD.maxZ - ROAD.minZ) / 2 : LANE_ROAD / 2;
    const meets = JUNCTIONS.filter((j) => j.lines.includes(n)).map((j) =>
      l.along === 'x' ? j.at.x : j.at.z,
    );
    /** Along the street, and across it; turned to lie along it. */
    const put = (mark: Mark, t: number, across: number, turn = 0, size = 1) =>
      l.along === 'x'
        ? lay(mark, t, l.at + across, turn + Math.PI / 2, size)
        : lay(mark, l.at + across, t, turn, size);
    for (let t = l.from + 6; t < l.to - 6; t += 5 + random() * 6) {
      // Not over a crosswalk (nor the one outside the casino).
      if (meets.some((m) => Math.abs(m - t) < 14 && Math.abs(m - t) > 4)) continue;
      if (n === 0 && Math.abs(t) < 6) continue;
      const mark = usual[Math.floor(random() * usual.length)]!;
      const square = mark.startsWith('patch') || mark.startsWith('oil');
      const across = mark.startsWith('oil')
        ? (random() < 0.5 ? -1 : 1) * (2.6 + random() * 0.4)
        : (random() - 0.5) * 2 * (half - 3.4);
      put(mark, t, across, square ? 0 : random() * 6.3, square ? 1 : 0.8 + random() * 0.5);
    }
    for (let t = l.from + 17; t < l.to - 10; t += 34) {
      if (meets.some((m) => Math.abs(m - t) < 13)) continue;
      if (n === 0 && Math.abs(t) < 18) continue;
      for (const s of [-1, 1]) put('drain', t, s * (half - 0.45), Math.PI / 2);
      put('cover', t + 9, (random() < 0.5 ? -1 : 1) * 1.4);
    }
  });
  const marks = new THREE.Mesh(
    mergeGeometries(pieces)!,
    plain('#ffffff', 0.85, 0, {
      map: markSheet(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  marks.receiveShadow = true;
  g.add(marks);
}

// ------------------------------------------------------------------ the shops

const NEON: Array<[string, string]> = [
  ['DONUTS', '#ff6fb8'],
  ['PLAY', '#43e0d8'],
  ['HAIR', '#ff5a8a'],
  ['EAT', '#ffc53d'],
  ['BANK', '#58e08c'],
  ['GYM', '#ff5548'],
  ['MART', '#7be05a'],
  ['STYLE', '#5aa8ff'],
  ['NOODLES', '#ff9a3d'],
];
const SIGN = { w: 0.92, h: 2.9, y: 6.95 };

/** Every shop's upright neon sign, side by side on one picture. */
function neonSheet(): THREE.CanvasTexture {
  const w = 160;
  const h = 512;
  return canvasTexture(w * NEON.length, h, (c) => {
    NEON.forEach(([word, color], i) => {
      c.save();
      c.translate(i * w, 0);
      c.beginPath();
      c.rect(0, 0, w, h);
      c.clip();
      c.fillStyle = '#15101c';
      c.fillRect(0, 0, w, h);
      c.shadowColor = color;
      c.shadowBlur = 16;
      c.strokeStyle = color;
      c.lineWidth = 6;
      c.beginPath();
      c.roundRect(12, 12, w - 24, h - 24, 22);
      c.stroke();
      const step = (h - 70) / word.length;
      c.font = `900 ${Math.min(96, step * 0.98)}px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = color;
      [...word].forEach((letter, n) => c.fillText(letter, w / 2, 38 + step * (n + 0.5)));
      // The tube's hot middle.
      c.shadowBlur = 0;
      c.globalAlpha = 0.55;
      c.fillStyle = '#ffffff';
      c.font = `700 ${Math.min(86, step * 0.88)}px ${FONT}`;
      [...word].forEach((letter, n) => c.fillText(letter, w / 2, 38 + step * (n + 0.5)));
      c.restore();
    });
  });
}

/** Light thrown on a wall: warm from the lamps over the sign, and the neon's color to one side. */
function washSheet(): THREE.CanvasTexture {
  const w = 128;
  return canvasTexture(w * NEON.length, 128, (c, _w, h) => {
    c.fillStyle = '#000000';
    c.fillRect(0, 0, w * NEON.length, h);
    c.globalCompositeOperation = 'lighter';
    NEON.forEach(([, color], i) => {
      c.save();
      c.beginPath();
      c.rect(i * w, 0, w, h);
      c.clip();
      const blob = (x: number, y: number, r: number, tint: string) => {
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, tint);
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        c.fillStyle = g;
        c.fillRect(i * w, 0, w, h);
      };
      for (const x of [0.28, 0.5, 0.72]) blob((i + x) * w, h * 0.42, w * 0.34, 'rgb(120, 82, 42)');
      c.globalAlpha = 0.6;
      blob((i + 0.94) * w, h * 0.42, w * 0.5, color);
      c.restore();
    });
  });
}

/** A strip of `sheet` as wide as one shop's, on a plane. */
function strip(w: number, h: number, i: number): THREE.PlaneGeometry {
  const plane = new THREE.PlaneGeometry(w, h);
  const uv = plane.attributes.uv as THREE.BufferAttribute;
  for (let n = 0; n < uv.count; n++) uv.setX(n, (i + uv.getX(n)) / NEON.length);
  return plane;
}

/** A fire escape across two upstairs windows, with ladders up to the roof and down. */
function fireEscape(k: Kit, x: number, top: number): void {
  const iron = '#1d1f22';
  const z = STOREFRONT_Z;
  const y = 7.35;
  const [w, out] = [4, 1.15];
  const rail = (from: [number, number, number], to: [number, number, number], r = 0.025) =>
    k.bar('gloss', iron, r, from, to);
  const [a, b] = [x - w / 2, x + w / 2];
  for (let i = 0; i <= 9; i++) {
    const pz = z - 0.08 - (i / 9) * out;
    k.box('gloss', iron, [w, 0.03, 0.05], [x, y, pz]);
  }
  for (const px of [a, x, b]) {
    k.box('gloss', iron, [0.05, 0.06, out], [px, y - 0.04, z - 0.08 - out / 2]);
    rail([px, y - 0.75, z - 0.05], [px, y - 0.05, z - out], 0.03);
  }
  for (const up of [0.5, 1]) {
    rail([a, y + up, z - 0.08 - out], [b, y + up, z - 0.08 - out]);
    for (const px of [a, b]) rail([px, y + up, z - 0.05], [px, y + up, z - 0.08 - out]);
  }
  for (let i = 0; i <= 16; i++) {
    const px = a + (i / 16) * w;
    rail([px, y, z - 0.08 - out], [px, y + 1, z - 0.08 - out], 0.012);
  }
  const ladder = (lx: number, from: number, to: number, lz: number) => {
    for (const s of [-0.22, 0.22]) rail([lx + s, from, lz], [lx + s, to, lz], 0.022);
    for (let ry = from + 0.15; ry < to; ry += 0.3)
      rail([lx - 0.22, ry, lz], [lx + 0.22, ry, lz], 0.016);
  };
  ladder(a + 0.4, y, top + 0.9, z - 0.55);
  // Pulled up out of reach.
  ladder(b - 0.4, y - 1.7, y + 0.9, z - 0.2 - out);
}

/** The washes' material: brighter as it gets dark (see realLook.ts). */
export interface StreetWear {
  root: THREE.Group;
  wash: THREE.MeshBasicMaterial;
}

function addShopFronts(g: THREE.Group): THREE.MeshBasicMaterial {
  const k = new Kit();
  const signs: THREE.BufferGeometry[] = [];
  const washes: THREE.BufferGeometry[] = [];
  STOREFRONTS.forEach((_, i) => {
    const { x } = storefrontAt(i);
    const height = shopHeight(i);
    // On the pier at the shop's end (its right, seen from the street).
    const sx = x - STOREFRONT_WIDTH / 2 + 0.36;
    const z = STOREFRONT_Z - 0.32 - SIGN.w / 2;
    k.box('gloss', '#17131d', [0.2, SIGN.h + 0.1, SIGN.w + 0.1], [sx, SIGN.y, z], 0.03);
    for (const y of [SIGN.y - 1.1, SIGN.y + 1.1])
      if (y < height) k.box('metal', '#3b3d42', [0.08, 0.08, 0.4], [sx, y, STOREFRONT_Z - 0.2]);
    for (const s of [-1, 1])
      signs.push(
        strip(SIGN.w, SIGN.h, i)
          .rotateY((s * Math.PI) / 2)
          .translate(sx + s * 0.108, SIGN.y, z),
      );
    const tall = height - 4.9;
    washes.push(
      strip(STOREFRONT_WIDTH - 0.4, tall, i)
        .rotateY(Math.PI)
        .translate(x, 4.9 + tall / 2, STOREFRONT_Z - 0.17),
    );
    if (height > 10.5) fireEscape(k, x + 2.4, height);
    // Air conditioners sitting in a window or two.
    if (height === 9 || height === 10) {
      const ax = x + (i % 2 ? 1.9 : -1.9);
      k.box('gloss', '#c9c6bd', [0.8, 0.45, 0.6], [ax, height - 2, STOREFRONT_Z - 0.3], 0.03);
      for (let n = 0; n < 5; n++)
        k.box(
          'metal',
          '#8d9298',
          [0.66, 0.02, 0.02],
          [ax, height - 2.14 + n * 0.07, STOREFRONT_Z - 0.61],
        );
    }
  });
  k.build(g, plainStuffs(), true);
  const neon = noOutline(new THREE.MeshBasicMaterial({ map: neonSheet() }));
  neon.color.setScalar(1.5);
  g.add(new THREE.Mesh(mergeGeometries(signs)!, neon));
  const wash = noOutline(
    new THREE.MeshBasicMaterial({
      map: washSheet(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  wash.color.setScalar(2.2);
  g.add(new THREE.Mesh(mergeGeometries(washes)!, wash));
  return wash;
}

export function buildStreetWear(): StreetWear {
  const root = new THREE.Group();
  root.name = 'street-wear';
  addRoadWear(root);
  return { root, wash: addShopFronts(root) };
}
