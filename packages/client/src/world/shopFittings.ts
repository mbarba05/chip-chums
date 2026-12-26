/**
 * What the realistic look puts inside the shops on Main Street in place of the cartoon's plain
 * blocks: walls, ceilings and lamps to suit each one, furniture, stock on the shelves, and
 * mirrors that show the room.
 *
 * It all stays where the cartoon furniture is, or flat against a wall, so you can walk where
 * you always could. Pieces are merged by what they're made of, each in its own color.
 */
import {
  GYM_EQUIPMENT,
  SHOP_DEPTH,
  STOREFRONT_WIDTH,
  STOREFRONT_Z,
  type ShopInterior,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, plainStuffs, seeded, type Stuff } from '../style/kit';
import { plain, surface } from '../style/realMaterials';
import { FONT, canvasTexture, noOutline } from '../style/toon';
import { SHOP_CEILING } from './shopInterior';

const LABELS = 4; // across and down the sheet of labels

/** Made-up brands for everything on the shelves. */
function labels(): THREE.Texture {
  const names = [
    ['CRUNCHY', 'PAWS'],
    ['OAT', 'HOPS'],
    ['FIZZ', 'POP'],
    ['NUTTY', 'BITES'],
    ['MOON', 'MILK'],
    ['BERRY', 'BLAST'],
    ['TIDY', 'TAIL'],
    ['CHEESY', 'CHUMS'],
    ['HONEY', 'JAR'],
    ['SEA', 'CRISPS'],
    ['ACORN', 'FLOUR'],
    ['HOT', 'WHISKERS'],
    ['MINT', 'LEAF'],
    ['COCOA', 'DEN'],
    ['LEMON', 'ZING'],
    ['PLAIN', 'SOUP'],
  ];
  const colors = [
    ['#b8322c', '#ffe3a8'],
    ['#d8a640', '#5a2f14'],
    ['#1f6fb0', '#ffffff'],
    ['#7a4a24', '#ffd98a'],
    ['#e9e4d6', '#2c4f7c'],
    ['#8b2a62', '#ffd9ea'],
    ['#2c8a7c', '#f4fff8'],
    ['#e07a24', '#fff4c8'],
    ['#e8b83a', '#6a3a10'],
    ['#2f5a94', '#cfeaff'],
    ['#cdb994', '#4a3a20'],
    ['#8a1c1c', '#ffcf4a'],
    ['#3d7d44', '#e8ffd8'],
    ['#4a2a1c', '#f0c890'],
    ['#f0d44a', '#2e6a34'],
    ['#c43c3c', '#ffffff'],
  ];
  return canvasTexture(1024, 1024, (c, w) => {
    const s = w / LABELS;
    names.forEach((name, i) => {
      const x = (i % LABELS) * s;
      const y = Math.floor(i / LABELS) * s;
      const [back, ink] = colors[i] as [string, string];
      const shade = c.createLinearGradient(x, y, x, y + s);
      shade.addColorStop(0, back);
      shade.addColorStop(1, `color-mix(in srgb, ${back} 70%, black)`);
      c.fillStyle = back;
      c.fillRect(x, y, s, s);
      try {
        c.fillStyle = shade;
        c.fillRect(x, y, s, s);
      } catch {
        /* an older browser: the plain color will do */
      }
      c.fillStyle = ink;
      c.globalAlpha = 0.9;
      c.beginPath();
      if (i % 3 === 0) c.arc(x + s / 2, y + s * 0.7, s * 0.19, 0, 7);
      else if (i % 3 === 1) c.roundRect(x + s * 0.2, y + s * 0.58, s * 0.6, s * 0.26, 18);
      else c.ellipse(x + s / 2, y + s * 0.7, s * 0.34, s * 0.13, -0.3, 0, 7);
      c.fill();
      c.globalAlpha = 1;
      c.textAlign = 'center';
      c.font = `900 ${s * 0.17}px ${FONT}`;
      name.forEach((word, k) => c.fillText(word, x + s / 2, y + s * (0.24 + k * 0.18), s * 0.86));
      c.fillRect(x + s * 0.08, y + s * 0.93, s * 0.84, s * 0.02);
    });
  });
}

/** Turn a shape's texture coordinates to one of the labels. */
function labelled(g: THREE.BufferGeometry, label: number): THREE.BufferGeometry {
  const uv = g.getAttribute('uv');
  const col = label % LABELS;
  const row = LABELS - 1 - Math.floor(label / LABELS);
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (col + uv.getX(i)) / LABELS, (row + uv.getY(i)) / LABELS);
  return g;
}

/** A shelf's worth of things for sale, along z from `z0` to `z1`, facing `face` (+1 or -1 in x). */
function stock(
  k: Kit,
  random: () => number,
  { x, y, z0, z1, face, tall }: Record<'x' | 'y' | 'z0' | 'z1' | 'face' | 'tall', number>,
): void {
  for (let z = z0; z < z1 - 0.1;) {
    const label = Math.floor(random() * LABELS * LABELS);
    const can = random() < 0.35;
    const w = can ? 0.13 : 0.16 + random() * 0.12;
    const h = tall * (can ? 0.5 : 0.62 + random() * 0.32);
    // A few of the same thing side by side, now and then one short.
    for (let n = 2 + Math.floor(random() * 2); n > 0 && z + w < z1; n--, z += w + 0.012) {
      if (random() < 0.07) continue;
      const at = [x - face * random() * 0.03, y + h / 2, z + w / 2] as const;
      const g = can
        ? new THREE.CylinderGeometry(w / 2, w / 2, h, 14)
        : new THREE.BoxGeometry(w, h, 0.13);
      g.rotateY(face * (Math.PI / 2) + (random() - 0.5) * 0.12).translate(...at);
      k.add('goods', labelled(g, label), '#ffffff');
    }
    z += 0.03;
  }
}

/** A bottle: a body, shoulders, a neck and a cap. */
function bottle(k: Kit, color: string, cap: string, h: number, x: number, y: number, z: number) {
  const r = h * 0.19;
  const profile = [
    [0.001, 0],
    [r, 0.01],
    [r, h * 0.62],
    [r * 0.45, h * 0.78],
    [r * 0.4, h * 0.9],
    [0.001, h * 0.9],
  ].map(([px, py]) => new THREE.Vector2(px, py));
  k.add('gloss', new THREE.LatheGeometry(profile, 12).translate(x, y, z), color);
  k.post('gloss', cap, [r * 0.5, r * 0.5, h * 0.12], [x, y + h * 0.95, z], 10);
}

/** A T-shirt on a hanger, its middle at the origin, seen face on along z. */
function shirtShape(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.2, -0.38);
  s.lineTo(0.2, -0.38);
  s.lineTo(0.19, 0.12);
  s.lineTo(0.29, 0.02);
  s.lineTo(0.36, 0.12);
  s.quadraticCurveTo(0.26, 0.3, 0.1, 0.34);
  s.quadraticCurveTo(0, 0.25, -0.1, 0.34);
  s.quadraticCurveTo(-0.26, 0.3, -0.36, 0.12);
  s.lineTo(-0.29, 0.02);
  s.lineTo(-0.19, 0.12);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, {
    depth: 0.05,
    bevelSize: 0.02,
    bevelThickness: 0.025,
    bevelSegments: 2,
    curveSegments: 6,
  }).translate(0, 0, -0.025);
}

/** A material lit a little by itself: no light in the room points up, or along the walls. */
function lifted(m: THREE.MeshStandardMaterial, amount: number): THREE.MeshStandardMaterial {
  m.emissive.copy(m.color);
  m.emissiveMap = m.map;
  m.emissiveIntensity = amount;
  return m;
}

interface Room {
  shop: ShopInterior;
  k: Kit;
  g: THREE.Group;
  random: () => number;
  /** The walls' inside faces, and the front of the building. */
  left: number;
  right: number;
  front: number;
  back: number;
}

const LONG = SHOP_DEPTH - 0.6;

/** Cover the side and back walls between two heights. */
function wallCovering(
  { g, left, right, front, back }: Room,
  material: THREE.Material,
  low: number,
  high: number,
  off = 0.012,
): void {
  const h = high - low;
  const y = (low + high) / 2;
  const add = (w: number, x: number, z: number, turn: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    m.position.set(x, y, z);
    m.rotation.y = turn;
    m.receiveShadow = true;
    g.add(m);
  };
  const midZ = (front + 0.3 + back) / 2;
  add(LONG, left + off, midZ, Math.PI / 2);
  add(LONG, right - off, midZ, -Math.PI / 2);
  add(right - left, (left + right) / 2, back - off, Math.PI);
}

/** Skirting, a rail and a cornice round the side and back walls. */
function mouldings(
  { k, left, right, front, back }: Room,
  stuff: Stuff,
  color: string,
  heights: Array<[y: number, h: number, deep: number]>,
): void {
  const midZ = (front + 0.3 + back) / 2;
  for (const [y, h, deep] of heights) {
    k.box(stuff, color, [deep, h, LONG], [left + deep / 2, y, midZ]);
    k.box(stuff, color, [deep, h, LONG], [right - deep / 2, y, midZ]);
    k.box(stuff, color, [right - left, h, deep], [(left + right) / 2, y, back - deep / 2]);
  }
}

function ceiling(
  { g, left, right, front, back }: Room,
  draw: (c: CanvasRenderingContext2D, s: number) => void,
  tile: number,
): void {
  const w = right - left;
  const d = back - front - 0.3;
  const map = canvasTexture(256, 256, (c, s) => draw(c, s), [w / tile, d / tile]);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    lifted(plain('#ffffff', 0.85, 0, { map }), 0.42),
  );
  m.rotation.x = Math.PI / 2;
  m.position.set((left + right) / 2, SHOP_CEILING - 0.02, (front + 0.3 + back) / 2);
  g.add(m);
}

/** White boards in a metal grid. */
const dropCeiling = (c: CanvasRenderingContext2D, s: number) => {
  c.fillStyle = '#d9d6cf';
  c.fillRect(0, 0, s, s);
  const random = seeded(9);
  c.fillStyle = '#b9b5ac';
  for (let i = 0; i < 500; i++) c.fillRect(random() * s, random() * s, 2, 2);
  c.strokeStyle = '#f2efe8';
  c.lineWidth = 12;
  c.strokeRect(0, 0, s, s);
};

/** Pressed tin squares. */
const tinCeiling =
  (base: string, light: string, dark: string) => (c: CanvasRenderingContext2D, s: number) => {
    c.fillStyle = base;
    c.fillRect(0, 0, s, s);
    for (const [inset, color] of [
      [4, dark],
      [10, light],
      [40, dark],
      [46, light],
    ] as const) {
      c.strokeStyle = color;
      c.lineWidth = 5;
      c.strokeRect(inset, inset, s - inset * 2, s - inset * 2);
    }
    c.strokeStyle = light;
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.ellipse(s / 2, s / 2, 58, 20, (i * Math.PI) / 4, 0, 7);
      c.stroke();
    }
  };

/** Wallpaper: pale flourishes in staggered rows. */
function damaskPrint(across: number): THREE.Texture {
  return canvasTexture(
    256,
    256,
    (c, s) => {
      c.fillStyle = '#d2cad8';
      c.fillRect(0, 0, s, s);
      c.fillStyle = '#f0eaf2';
      for (const [x, y] of [
        [64, 64],
        [192, 192],
      ] as const)
        for (const side of [-1, 1]) {
          c.beginPath();
          c.moveTo(x, y - 56);
          c.bezierCurveTo(x + side * 48, y - 24, x + side * 40, y + 20, x, y + 44);
          c.bezierCurveTo(x + side * 16, y + 12, x + side * 18, y - 14, x, y - 56);
          c.fill();
          c.beginPath();
          c.ellipse(x + side * 34, y + 38, 18, 7, side * -0.7, 0, 7);
          c.fill();
        }
    },
    [across, 2],
  );
}

/** Lamps hanging in a row down the room. */
function pendants({ k, shop, front }: Room, metal: string, shade: string): void {
  for (const dx of [-2.6, 2.6])
    for (const dz of [2.6, 6.4, 10.2]) {
      const [x, z] = [shop.x + dx, front + dz];
      const y = SHOP_CEILING - 0.95;
      k.bar('metal', metal, 0.012, [x, y + 0.2, z], [x, SHOP_CEILING, z]);
      k.post('metal', metal, [0.09, 0.09, 0.04], [x, SHOP_CEILING - 0.03, z]);
      k.post('gloss', shade, [0.07, 0.3, 0.24], [x, y + 0.1, z], 24);
      k.add('glow', new THREE.SphereGeometry(0.11, 14, 10).translate(x, y - 0.02, z), '#ffd9a0');
    }
}

/** Long flat light panels, set in the ceiling. */
function lightPanels({ k, shop, front }: Room): void {
  for (const dx of [-2.7, 0, 2.7])
    for (const dz of [2.8, 6.6, 10.4]) {
      const at: [number, number, number] = [shop.x + dx, SHOP_CEILING - 0.05, front + dz];
      k.box('metal', '#e8e6e0', [0.68, 0.06, 1.9], at);
      k.box('glow', '#fff0d8', [0.58, 0.02, 1.8], [at[0], at[1] - 0.035, at[2]]);
    }
}

/** A framed picture (its own canvas) on a wall. */
function picture(
  { g, k }: Room,
  [w, h]: [number, number],
  [x, y, z]: [number, number, number],
  turn: number,
  frame: string,
  draw: (c: CanvasRenderingContext2D, w: number, h: number) => void,
): void {
  const map = canvasTexture(256, Math.round((256 * h) / w), draw);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    lifted(plain('#ffffff', 0.35, 0, { map }), 0.18),
  );
  m.rotation.y = turn;
  const out = new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn));
  m.position.set(x, y, z).addScaledVector(out, 0.045);
  g.add(m);
  const across = Math.abs(out.x) > 0.5;
  k.box('wood', frame, across ? [0.06, h + 0.12, w + 0.12] : [w + 0.12, h + 0.12, 0.06], [
    x + out.x * 0.012,
    y,
    z + out.z * 0.012,
  ]);
}

/** The counter's front, and what stands on top. */
function counter({ k, shop }: Room, panel: string, stuff: Stuff, top: string): void {
  const { x, z } = shop.counter;
  // Its panels, customers' side; a kick board; a thicker top.
  for (let i = 0; i < 4; i++) {
    const px = x - 1.7 + 0.425 + i * 0.85;
    k.box(stuff, panel, [0.74, 0.74, 0.04], [px, 0.58, z - 0.465], 0.015);
    k.box(stuff, panel, [0.54, 0.54, 0.03], [px, 0.58, z - 0.49], 0.012);
  }
  k.box('matte', '#241f1d', [3.42, 0.12, 0.92], [x, 0.06, z]);
  k.box(stuff, top, [3.7, 0.09, 1.12], [x, 1.12, z], 0.035);
  // The till: a drawer, keys, and a screen each side.
  const tx = x + 1;
  k.box('gloss', '#23232a', [0.56, 0.16, 0.5], [tx, 1.245, z], 0.03);
  k.box('metal', '#a9abb0', [0.48, 0.02, 0.02], [tx, 1.24, z - 0.255]);
  k.bar('metal', '#77797f', 0.03, [tx, 1.3, z + 0.05], [tx, 1.52, z + 0.05]);
  k.add(
    'gloss',
    new RoundedBoxGeometry(0.46, 0.34, 0.05, 2, 0.02).rotateX(0.25).translate(tx, 1.6, z + 0.05),
    '#23232a',
  );
  k.add(
    'glow',
    new THREE.PlaneGeometry(0.4, 0.28)
      .rotateY(Math.PI)
      .rotateX(0.25)
      .translate(tx, 1.607, z + 0.022),
    '#5c9a86',
  );
  // A card reader and a little bell.
  k.box('gloss', '#34343c', [0.13, 0.05, 0.2], [tx - 0.5, 1.19, z - 0.25], 0.02);
  k.box('glow', '#7fb0c8', [0.09, 0.005, 0.06], [tx - 0.5, 1.217, z - 0.2]);
  k.add(
    'metal',
    new THREE.SphereGeometry(0.07, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(
      tx - 0.85,
      1.18,
      z - 0.25,
    ),
    '#d9a84a',
  );
  k.post('metal', '#d9a84a', [0.015, 0.015, 0.03], [tx - 0.85, 1.26, z - 0.25], 8);
}

/** Mirrors on one wall: panes `[along, y, width, height]`, all in one plane. */
function mirrors(
  { g }: Room,
  [x, z]: [number, number],
  turn: number,
  panes: Array<[along: number, y: number, w: number, h: number]>,
): void {
  const pane = () =>
    mergeGeometries(
      panes.map(([along, y, w, h]) => new THREE.PlaneGeometry(w, h).translate(along, y, 0)),
    )!;
  const place = (o: THREE.Object3D) => {
    o.position.set(x, 0, z);
    o.rotation.y = turn;
    g.add(o);
    return o;
  };
  // Seen from outside, or on Low, it's only shiny.
  place(new THREE.Mesh(pane(), plain('#aebcc4', 0.06, 1))).name = MIRROR_GLASS;
  const mirror = new Reflector(pane(), {
    color: '#b9bfc0',
    textureWidth: 1024,
    textureHeight: 768,
    multisample: 4,
  });
  noOutline(mirror.material as THREE.Material);
  // It draws the whole room again, so every other frame will do.
  const reflect = mirror.onBeforeRender;
  let frame = 0;
  mirror.onBeforeRender = function (...args) {
    if (frame++ % 2 === 0) reflect.apply(this, args);
  };
  mirror.visible = false;
  place(mirror).name = MIRROR;
}

const MIRROR = 'mirror';
const MIRROR_GLASS = 'mirror-glass';

/** Work the mirrors in the shop you're in (each draws the room again), if any. */
export function showMirrors(fittings: readonly THREE.Object3D[], inside: string | null): void {
  for (const f of fittings) {
    const on = f.name === `fittings-${inside}`;
    for (const o of f.children) {
      if (o.name === MIRROR) o.visible = on;
      if (o.name === MIRROR_GLASS) o.visible = !on;
    }
  }
}

function salon(r: Room): void {
  const { k, left, right, front, back } = r;
  // White tiles to the rail, soft green above.
  const tiles = canvasTexture(
    256,
    256,
    (c, s) => {
      c.fillStyle = '#c3c8c4';
      c.fillRect(0, 0, s, s);
      const random = seeded(4);
      for (let row = 0; row < 4; row++)
        for (let i = -1; i < 2; i++) {
          const v = 236 + Math.floor(random() * 14);
          c.fillStyle = `rgb(${v},${v + 2},${v})`;
          c.fillRect(i * 128 + (row % 2) * 64 + 3, row * 64 + 3, 122, 58);
        }
    },
    [LONG / 0.5, 1.3 / 0.5],
  );
  wallCovering(r, lifted(plain('#ffffff', 0.18, 0, { map: tiles }), 0.16), 0, 1.3);
  wallCovering(
    r,
    lifted(
      surface('stucco', {
        tile: 2.4,
        bump: 0.3,
        blotches: 0.05,
        bare: true,
        tint: new THREE.Color('#7fb5a6'),
      }),
      0.16,
    ),
    1.3,
    SHOP_CEILING,
  );
  mouldings(r, 'gloss', '#f1efe8', [
    [0.09, 0.18, 0.04],
    [1.32, 0.09, 0.05],
    [SHOP_CEILING - 0.09, 0.18, 0.1],
  ]);
  ceiling(r, tinCeiling('#d8dcd6', '#f4f6f2', '#a9b0aa'), 1.2);
  pendants(r, '#c79a4a', '#2c6f66');
  counter(r, '#e9ece8', 'gloss', '#d8d2c6');

  for (const dz of [2.6, 4.9]) {
    const z = front + dz;
    const x = left + 1.1;
    // The chair: a chrome foot and piston, padded seat, back, arms, headrest and footrest.
    k.post('metal', '#d5d8de', [0.36, 0.42, 0.06], [x, 0.05, z], 28);
    k.post('metal', '#d5d8de', [0.09, 0.16, 0.12], [x, 0.13, z], 20);
    k.post('metal', '#d5d8de', [0.065, 0.065, 0.42], [x, 0.34, z], 16);
    const red = '#8e1d26';
    k.box('leather', red, [0.72, 0.2, 0.7], [x - 0.02, 0.64, z], 0.08);
    k.add(
      'leather',
      new RoundedBoxGeometry(0.17, 0.78, 0.68, 3, 0.07).rotateZ(-0.12).translate(x + 0.4, 1.08, z),
      red,
    );
    k.add(
      'leather',
      new RoundedBoxGeometry(0.14, 0.2, 0.36, 3, 0.06).rotateZ(-0.12).translate(x + 0.46, 1.58, z),
      red,
    );
    k.bar('metal', '#d5d8de', 0.02, [x + 0.43, 1.35, z], [x + 0.46, 1.55, z]);
    for (const s of [-1, 1]) {
      k.box('leather', red, [0.52, 0.08, 0.11], [x, 0.97, z + s * 0.4], 0.035);
      k.bar(
        'metal',
        '#d5d8de',
        0.022,
        [x - 0.18, 0.64, z + s * 0.38],
        [x - 0.18, 0.95, z + s * 0.4],
      );
      k.bar('metal', '#d5d8de', 0.022, [x + 0.2, 0.64, z + s * 0.38], [x + 0.2, 0.95, z + s * 0.4]);
      k.bar('metal', '#d5d8de', 0.02, [x - 0.3, 0.56, z + s * 0.2], [x - 0.52, 0.26, z + s * 0.2]);
    }
    k.box('metal', '#d5d8de', [0.2, 0.035, 0.5], [x - 0.55, 0.25, z], 0.015);
    // The mirror's frame, its bulbs, and the shelf under it with the stylist's things.
    const f = '#c79a4a';
    for (const s of [-1, 1]) {
      k.box('metal', f, [0.07, 1.74, 0.09], [left + 0.05, 2.15, z + s * 0.64]);
      k.box('metal', f, [0.07, 0.09, 1.37], [left + 0.05, 2.15 + s * 0.83, z]);
      for (const dy of [-0.6, -0.2, 0.2, 0.6])
        k.add(
          'glow',
          new THREE.SphereGeometry(0.045, 12, 8).translate(left + 0.12, 2.15 + dy, z + s * 0.64),
          '#ffe2b0',
        );
    }
    k.box('wood', '#8a5a3c', [0.28, 0.05, 1.5], [left + 0.14, 1.12, z], 0.015);
    ['#d98aa6', '#5b87b8', '#e2c277'].forEach((c, i) =>
      bottle(k, c, '#f4f2ec', 0.2 + i * 0.03, left + 0.14, 1.145, z - 0.6 + i * 0.13),
    );
    // Combs in a jar, and folded towels.
    k.post('gloss', '#7fb8c4', [0.05, 0.045, 0.15], [left + 0.16, 1.22, z + 0.1], 16);
    for (const s of [-1, 0, 1])
      k.box(
        'gloss',
        '#26262c',
        [0.012, 0.2, 0.03],
        [left + 0.16 + s * 0.018, 1.32, z + 0.1 + s * 0.015],
      );
    for (let i = 0; i < 3; i++)
      k.box(
        'cloth',
        i % 2 ? '#e9e4da' : '#8fc4b8',
        [0.22, 0.055, 0.32],
        [left + 0.14, 1.175 + i * 0.056, z + 0.5],
        0.025,
      );
  }
  mirrors(r, [left + 0.06, front + 3.75], Math.PI / 2, [
    [1.15, 2.15, 1.2, 1.58],
    [-1.15, 2.15, 1.2, 1.58],
  ]);

  // The waiting bench's cushions, and a rail of prints over it.
  const bz = back - 2.6;
  const bx = right - 0.45;
  for (const s of [-1, 0, 1]) {
    k.box('leather', '#2f6f68', [0.62, 0.13, 0.68], [bx, 0.6, bz + s * 0.71], 0.05);
    k.box('leather', '#2f6f68', [0.12, 0.5, 0.68], [bx + 0.27, 0.93, bz + s * 0.71], 0.05);
  }
  const styles = ['THE BOB', 'THE QUIFF', 'THE MOHAWK', 'THE CURLS'];
  styles.forEach((name, i) =>
    picture(
      r,
      [0.8, 1.05],
      [right, 2.35, front + 2.2 + i * 1.5],
      -Math.PI / 2,
      '#5a3a26',
      (c, w, h) => {
        c.fillStyle = ['#e8d9c0', '#c9dcd6', '#ead0d2', '#d6d3e4'][i]!;
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#5a463c';
        c.beginPath();
        c.arc(w / 2, h * 0.52, w * 0.24, 0, 7);
        c.fill();
        c.fillStyle = ['#a8323e', '#2c2430', '#2f7d5a', '#8a4a22'][i]!;
        c.beginPath();
        if (i === 0) c.roundRect(w * 0.22, h * 0.27, w * 0.56, h * 0.34, [80, 80, 14, 14]);
        if (i === 1) c.ellipse(w * 0.55, h * 0.32, w * 0.3, h * 0.09, -0.35, 0, 7);
        if (i === 2)
          for (let spike = 0; spike < 5; spike++) {
            const x = w * (0.36 + spike * 0.06);
            c.moveTo(x, h * 0.38);
            c.lineTo(x + w * 0.02, h * 0.14);
            c.lineTo(x + w * 0.06, h * 0.38);
          }
        if (i === 3)
          for (let curl = 0; curl < 9; curl++) {
            const a = Math.PI * (1 + curl / 8);
            const [x, y] = [w * (0.5 + Math.cos(a) * 0.25), h * (0.48 + Math.sin(a) * 0.18)];
            c.moveTo(x, y);
            c.arc(x, y, w * 0.1, 0, 7);
          }
        c.fill();
        if (i === 0) {
          c.fillStyle = '#5a463c';
          c.fillRect(w * 0.31, h * 0.42, w * 0.38, h * 0.26);
        }
        c.fillStyle = '#3a2c26';
        c.textAlign = 'center';
        c.font = `900 34px ${FONT}`;
        c.fillText(name, w / 2, h * 0.92);
      },
    ),
  );
  // Shampoos and dyes on two shelves at the back.
  for (const y of [1.75, 2.35]) {
    k.box('wood', '#8a5a3c', [3.2, 0.06, 0.19], [right - 2, y, back - 0.097], 0.012);
    for (let i = 0; i < 17; i++) {
      const c = ['#c4587c', '#4a72a8', '#d9b45a', '#4a9466', '#7d5aa8', '#c4683a', '#e6e0d4'][
        (i >> 1) % 7
      ]!;
      bottle(
        k,
        c,
        i % 4 < 2 ? '#f4f2ec' : '#2a2a30',
        0.24 + ((i >> 1) % 3) * 0.05,
        right - 3.45 + i * 0.18,
        y + 0.03,
        back - 0.1,
      );
    }
  }
}

function tailor(r: Room): void {
  const { k, left, right, front, back, shop, random } = r;
  wallCovering(
    r,
    lifted(
      surface('damask', {
        print: damaskPrint(LONG / 1.6),
        tile: 1.6,
        blotches: 0.05,
        tint: new THREE.Color('#8f7fa6').multiplyScalar(1.5),
      }),
      0.14,
    ),
    1.25,
    SHOP_CEILING,
  );
  wallCovering(
    r,
    lifted(
      surface('wood', {
        tile: 1.5,
        blotches: 0.1,
        rough: 0.7,
        tint: new THREE.Color('#7a4a2c').multiplyScalar(3),
      }),
      0.1,
    ),
    0,
    1.25,
  );
  mouldings(r, 'wood', '#6b3f26', [
    [0.12, 0.24, 0.05],
    [1.27, 0.09, 0.07],
    [SHOP_CEILING - 0.12, 0.24, 0.12],
  ]);
  // Panels in the wood.
  for (let z = front + 1.1; z < back - 0.8; z += 1.25)
    for (const [x, s] of [
      [left, 1],
      [right, -1],
    ] as const) {
      k.box('wood', '#8a5638', [0.03, 0.78, 1], [x + s * 0.02, 0.72, z], 0.012);
      k.box('wood', '#9a6444', [0.03, 0.62, 0.84], [x + s * 0.035, 0.72, z], 0.012);
    }
  ceiling(r, tinCeiling('#b8a488', '#d9c8aa', '#857154'), 1.2);
  pendants(r, '#b8822f', '#3a2350');
  counter(r, '#7a4a2e', 'wood', '#5a3220');

  // Shirts on hangers, round each rail.
  const colors = [
    '#8e2f3a',
    '#3d5f94',
    '#c9a04a',
    '#3f7a58',
    '#5d4386',
    '#c98a9c',
    '#e6e2d8',
    '#24242e',
    '#3f8f88',
    '#a8683a',
  ];
  const shirt = shirtShape();
  [shop.x - 3.4, shop.x - 0.6].forEach((rx, n) => {
    const z = front + 2.8;
    // The rail they hang from.
    k.post('metal', '#c9ccd2', [0.035, 0.035, 1.5], [rx, 0.78, z]);
    k.post('metal', '#c9ccd2', [0.36, 0.4, 0.05], [rx, 0.06, z], 28);
    k.add(
      'metal',
      new THREE.TorusGeometry(0.68, 0.02, 8, 48).rotateX(Math.PI / 2).translate(rx, 1.5, z),
      '#c9ccd2',
    );
    for (const a of [0, Math.PI / 2]) {
      const [dx, dz] = [Math.cos(a) * 0.68, Math.sin(a) * 0.68];
      k.bar('metal', '#c9ccd2', 0.014, [rx - dx, 1.5, z - dz], [rx + dx, 1.5, z + dz]);
    }
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + random() * 0.08;
      const place = new THREE.Matrix4()
        .makeRotationY(-a + (random() - 0.5) * 0.2)
        .setPosition(rx + Math.cos(a) * 0.68, 1.06, z + Math.sin(a) * 0.68);
      k.add('cloth', shirt.clone().applyMatrix4(place), colors[(i * 3 + n * 4) % colors.length]!);
      const hook = new THREE.TorusGeometry(0.035, 0.007, 6, 12, Math.PI * 1.3).translate(
        0,
        0.45,
        0,
      );
      k.add('metal', hook.applyMatrix4(place), '#c9ccd2');
    }
  });
  shirt.dispose();
  // Folded sweaters on the shelves at the back.
  for (const y of [1.4, 2.2]) {
    k.box('wood', '#6b3f26', [3.3, 0.07, 0.42], [shop.counter.x, y, back - 0.22], 0.012);
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 3 + ((i + (y > 2 ? 1 : 0)) % 2); j++)
        k.box(
          'cloth',
          colors[(i * 2 + j + (y > 2 ? 5 : 0)) % colors.length]!,
          [0.44, 0.1, 0.34],
          [
            shop.counter.x - 1.35 + i * 0.54 + (random() - 0.5) * 0.03,
            y + 0.085 + j * 0.1,
            back - 0.23,
          ],
          0.045,
        );
  }
  // Shoes on ledges along the right wall.
  for (const y of [1.55, 2.05, 2.55]) {
    k.box('wood', '#6b3f26', [0.27, 0.05, 4.4], [right - 0.145, y, front + 4.2], 0.012);
    for (let i = 0; i < 7; i++) {
      const c = ['#3a241a', '#22222a', '#7a4426', '#8e2f3a', '#e0dcd0'][
        (i + Math.round(y * 2)) % 5
      ]!;
      for (const s of [-0.075, 0.075]) {
        const z = front + 2.3 + i * 0.63 + s;
        k.add(
          'gloss',
          new THREE.SphereGeometry(0.06, 14, 10)
            .scale(1.9, 0.75, 1)
            .translate(right - 0.15, y + 0.075, z),
          c,
        );
        k.add(
          'gloss',
          new THREE.CylinderGeometry(0.045, 0.058, 0.1, 14).translate(right - 0.08, y + 0.12, z),
          c,
        );
        k.box('matte', '#1c1816', [0.24, 0.02, 0.1], [right - 0.15, y + 0.035, z], 0.008);
      }
    }
  }
  // The long mirror, in a gilt frame, and a tape measure and cloth on the counter.
  const mz = back - 1.5;
  for (const s of [-1, 1]) {
    k.box('metal', '#c79a4a', [0.09, 2.64, 0.1], [left + 0.05, 1.55, mz + s * 0.52], 0.03);
    k.box('metal', '#c79a4a', [0.09, 0.1, 1.14], [left + 0.05, 1.55 + s * 1.27, mz], 0.03);
  }
  mirrors(r, [left + 0.085, mz], Math.PI / 2, [[0, 1.55, 0.96, 2.46]]);
  ['#5d4386', '#8e2f3a', '#3d5f94'].forEach((c, i) =>
    k.add(
      'cloth',
      new THREE.CylinderGeometry(0.075, 0.075, 0.8, 16)
        .rotateX(Math.PI / 2)
        .translate(shop.counter.x - 1.45 + i * 0.16, 1.24, shop.counter.z),
      c,
    ),
  );
  for (const [i, z] of [front + 1.8, front + 4, front + 6.2].entries())
    picture(r, [0.75, 1], [left, 2.5, z + 1.2], Math.PI / 2, '#b08a48', (c, w, h) => {
      c.fillStyle = '#efe6d2';
      c.fillRect(0, 0, w, h);
      c.fillStyle = ['#2c2c3a', '#6d2f3a', '#33524a'][i]!;
      // A jacket, as in an old pattern book.
      c.beginPath();
      c.moveTo(w * 0.36, h * 0.2);
      c.lineTo(w * 0.64, h * 0.2);
      c.lineTo(w * 0.86, h * 0.34);
      c.lineTo(w * 0.8, h * 0.74);
      c.lineTo(w * 0.7, h * 0.73);
      c.lineTo(w * 0.7, h * 0.84);
      c.lineTo(w * 0.3, h * 0.84);
      c.lineTo(w * 0.3, h * 0.73);
      c.lineTo(w * 0.2, h * 0.74);
      c.lineTo(w * 0.14, h * 0.34);
      c.closePath();
      c.fill();
      c.fillStyle = '#f7f2e6';
      c.beginPath();
      c.moveTo(w * 0.42, h * 0.2);
      c.lineTo(w * 0.58, h * 0.2);
      c.lineTo(w * 0.5, h * 0.5);
      c.fill();
      c.fillStyle = '#a8323e';
      c.fillRect(w * 0.485, h * 0.23, w * 0.03, h * 0.2);
    });
}

function mart(r: Room): void {
  const { g, k, left, right, front, back, shop, random } = r;
  wallCovering(
    r,
    lifted(
      surface('stucco', {
        tile: 2.4,
        bump: 0.2,
        blotches: 0.04,
        bare: true,
        tint: new THREE.Color('#d9d5c6'),
      }),
      0.2,
    ),
    0,
    SHOP_CEILING,
  );
  mouldings(r, 'matte', '#2f2f35', [[0.08, 0.16, 0.03]]);
  mouldings(r, 'gloss', '#2f7d4c', [[3.55, 0.36, 0.03]]);
  mouldings(r, 'gloss', '#d9a63a', [[3.33, 0.07, 0.032]]);
  ceiling(r, dropCeiling, 1.25);
  lightPanels(r);
  counter(r, '#2f7d4c', 'gloss', '#d8d4c8');
  // Speckled vinyl tiles.
  const map = canvasTexture(
    512,
    512,
    (c, s) => {
      const speck = seeded(21);
      for (const [x, y, base] of [
        [0, 0, '#d6d2c6'],
        [1, 1, '#d2cec2'],
        [1, 0, '#c2c9bb'],
        [0, 1, '#bfc7b8'],
      ] as const) {
        c.fillStyle = base;
        c.fillRect((x * s) / 2, (y * s) / 2, s / 2, s / 2);
      }
      for (let i = 0; i < 2600; i++) {
        c.fillStyle = ['#a9a698', '#eeeae0', '#94a08c'][i % 3]!;
        c.globalAlpha = 0.5;
        c.fillRect(speck() * s, speck() * s, 1 + speck() * 5, 1 + speck() * 3);
      }
      c.globalAlpha = 0.4;
      c.strokeStyle = '#77756a';
      c.lineWidth = 2;
      for (const v of [0, s / 2, s]) {
        c.strokeRect(v, -2, 0, s + 4);
        c.strokeRect(-2, v, s + 4, 0);
      }
    },
    [(right - left) / 1.4, LONG / 1.4],
  );
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(right - left, LONG),
    plain('#ffffff', 0.32, 0, { map }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(shop.x, 0.036, (front + 0.3 + back) / 2);
  floor.receiveShadow = true;
  g.add(floor);

  // The aisles: metal shelving, stocked both sides, with price strips and a sign on the end.
  for (const [n, dx] of [-2.6, -0.2].entries()) {
    const x = shop.x + dx;
    const z = front + 2.4;
    k.box('matte', '#d9d8d2', [0.06, 1.72, 2.4], [x, 0.88, z]);
    k.box('matte', '#3a3a40', [0.98, 0.1, 2.42], [x, 0.07, z]);
    for (const e of [-1, 1]) k.box('matte', '#cfcdc6', [0.9, 1.72, 0.04], [x, 0.88, z + e * 1.2]);
    for (const y of [0.14, 0.54, 0.94, 1.34]) {
      k.box('matte', '#e4e2dc', [0.94, 0.025, 2.36], [x, y, z]);
      for (const face of [-1, 1]) {
        k.box('gloss', '#d9a63a', [0.012, 0.05, 2.36], [x + face * 0.475, y, z]);
        stock(k, random, {
          x: x + face * 0.36,
          y: y + 0.013,
          z0: z - 1.14,
          z1: z + 1.14,
          face,
          tall: 0.34,
        });
      }
    }
    for (const e of [-1, 1])
      picture(
        r,
        [0.8, 0.42],
        [x, 1.42, z + e * 1.22],
        e > 0 ? 0 : Math.PI,
        '#2f7d4c',
        (c, w, h) => {
          c.fillStyle = '#2f7d4c';
          c.fillRect(0, 0, w, h);
          c.fillStyle = '#fff4d0';
          c.textAlign = 'center';
          c.font = `900 50px ${FONT}`;
          c.fillText(['SNACKS', 'PANTRY'][n]!, w / 2, h * 0.64);
        },
      );
  }
  // The fridge: lit inside, glass doors with handles, bottles in rows.
  const fx = left + 0.45;
  const fz = front + 3.2;
  k.box('matte', '#2b2d33', [0.9, 0.2, 4.2], [fx, 0.13, fz]);
  k.box('matte', '#2b2d33', [0.9, 0.34, 4.2], [fx, 2.3, fz]);
  k.box('matte', '#dfe6e8', [0.05, 2, 4.1], [left + 0.04, 1.2, fz]);
  for (const e of [-1, 1]) k.box('matte', '#2b2d33', [0.9, 2.2, 0.06], [fx, 1.2, fz + e * 2.07]);
  k.box('glow', '#dfeef4', [0.1, 0.03, 4], [fx + 0.3, 2.11, fz]);
  const drinks = ['#7a2a1c', '#c9661f', '#2f7d3c', '#b8c94a', '#2c5f94', '#8b2a62', '#d8dfe2'];
  for (const [row, y] of [0.25, 0.85, 1.45].entries()) {
    k.box('metal', '#c9ccd2', [0.7, 0.02, 4.05], [fx, y, fz]);
    for (let i = 0; i < 26; i++) {
      if (random() < 0.05) continue;
      const c = drinks[(Math.floor(i / 4) + row * 2) % drinks.length]!;
      bottle(
        k,
        c,
        i % 8 < 4 ? '#e8e4da' : '#b8322c',
        0.44,
        fx + 0.22,
        y + 0.01,
        fz - 1.95 + i * 0.155,
      );
    }
  }
  for (let i = 0; i <= 3; i++)
    k.box('metal', '#8f9298', [0.05, 1.96, 0.06], [fx + 0.45, 1.2, fz - 2.05 + i * 1.366]);
  for (let i = 0; i < 3; i++)
    k.bar(
      'metal',
      '#d5d8de',
      0.018,
      [fx + 0.52, 0.95, fz - 0.83 + i * 1.366],
      [fx + 0.52, 1.5, fz - 0.83 + i * 1.366],
    );
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(4.05, 1.92).rotateY(Math.PI / 2),
    noOutline(
      new THREE.MeshPhysicalMaterial({
        color: '#c4d8de',
        roughness: 0.03,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      }),
    ),
  );
  glass.position.set(fx + 0.46, 1.2, fz);
  g.add(glass);
  picture(r, [3.4, 0.26], [fx + 0.44, 2.3, fz], Math.PI / 2, '#2b2d33', (c, w, h) => {
    c.fillStyle = '#1f5f94';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#eaf6ff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 ${h * 0.8}px ${FONT}`;
    c.fillText('ICE COLD DRINKS', w / 2, h / 2 + 1);
  });
  // Shelves of more along the right wall, and behind the till.
  for (const y of [0.35, 0.8, 1.25, 1.7, 2.15]) {
    k.box('matte', '#e4e2dc', [0.21, 0.03, 6.4], [right - 0.115, y, front + 7], 0);
    k.box('gloss', '#d9a63a', [0.012, 0.05, 6.4], [right - 0.225, y, front + 7]);
    stock(k, random, {
      x: right - 0.13,
      y: y + 0.016,
      z0: front + 3.85,
      z1: front + 10.15,
      face: -1,
      tall: 0.38,
    });
  }
  for (const s of [-1, 0, 1])
    k.box('matte', '#cfcdc6', [0.22, 2.4, 0.04], [right - 0.12, 1.22, front + 7 + s * 3.2]);
  const shelf = new Kit();
  for (const y of [1.6, 2.1, 2.6]) {
    k.box('matte', '#e4e2dc', [3.6, 0.03, 0.19], [shop.counter.x, y, back - 0.1]);
    stock(shelf, random, { x: 0, y: y + 0.016, z0: -1.75, z1: 1.75, face: -1, tall: 0.38 });
  }
  const behind = new THREE.Group();
  behind.position.set(shop.counter.x, 0, back - 0.1);
  behind.rotation.y = -Math.PI / 2;
  g.add(behind);
  shelf.build(behind, r.g.userData.materials as Record<Stuff, THREE.Material>);
}

function gym(r: Room): void {
  const { g, k, left, right, front, back, shop } = r;
  wallCovering(
    r,
    lifted(
      surface('brick', {
        tile: 2.2,
        blotches: 0.2,
        tint: new THREE.Color('#b3aaa4').multiplyScalar(2.6),
      }),
      0.12,
    ),
    0,
    SHOP_CEILING,
  );
  mouldings(r, 'matte', '#1f1f24', [[0.1, 0.2, 0.04]]);
  mouldings(r, 'gloss', '#a8262e', [[3.7, 0.3, 0.02]]);
  ceiling(r, dropCeiling, 1.25);
  lightPanels(r);
  counter(r, '#2a2a30', 'gloss', '#a8262e');
  // Rubber matting with colored flecks.
  const map = canvasTexture(
    512,
    512,
    (c, s) => {
      c.fillStyle = '#5a5c63';
      c.fillRect(0, 0, s, s);
      const random = seeded(33);
      for (let i = 0; i < 3000; i++) {
        c.fillStyle = ['#74777f', '#45474d', '#8893a3', '#a35458'][i % 4]!;
        c.fillRect(random() * s, random() * s, 1 + random() * 4, 1 + random() * 3);
      }
      c.strokeStyle = '#1e1f23';
      c.lineWidth = 3;
      c.strokeRect(0, 0, s, s);
    },
    [(right - left) / 1.6, LONG / 1.6],
  );
  const mat = new THREE.Mesh(
    new THREE.PlaneGeometry(right - left, LONG),
    plain('#ffffff', 0.8, 0, { map }),
  );
  mat.rotation.x = -Math.PI / 2;
  mat.position.set(shop.x, 0.036, (front + 0.3 + back) / 2);
  mat.receiveShadow = true;
  g.add(mat);

  const steel = '#9ea3aa';
  for (const e of GYM_EQUIPMENT) {
    if (e.station === 'treadmill') {
      const { x, z } = e;
      k.box('gloss', '#26272c', [0.94, 0.2, 2.1], [x, 0.14, z], 0.05);
      k.box('matte', '#141416', [0.62, 0.05, 1.86], [x, 0.265, z], 0.02);
      for (const s of [-1, 1]) {
        k.box('metal', steel, [0.11, 0.03, 1.95], [x + s * 0.39, 0.275, z], 0.012);
        // Uprights leaning back to the console, and handrails.
        k.bar('metal', steel, 0.035, [x + s * 0.42, 0.2, z - 0.98], [x + s * 0.42, 1.42, z - 0.8]);
        k.bar(
          'matte',
          '#1c1c20',
          0.032,
          [x + s * 0.42, 1.2, z - 0.83],
          [x + s * 0.42, 1.12, z - 0.2],
        );
      }
      k.box('gloss', '#26272c', [0.7, 0.24, 0.36], [x, 0.3, z - 0.92], 0.07);
      k.add(
        'gloss',
        new RoundedBoxGeometry(0.96, 0.46, 0.09, 3, 0.04)
          .rotateX(-0.4)
          .translate(x, 1.55, z - 0.83),
        '#26272c',
      );
      k.add(
        'glow',
        new THREE.PlaneGeometry(0.6, 0.26).rotateX(-0.4).translate(x, 1.6, z - 0.795),
        '#3f7f94',
      );
      k.add(
        'gloss',
        new THREE.CylinderGeometry(0.035, 0.035, 0.02, 14)
          .rotateX(1.17)
          .translate(x + 0.38, 1.6, z - 0.795),
        '#c4262e',
      );
    } else if (e.station === 'bench') {
      const { x, z } = e;
      k.box('leather', '#8e1d26', [0.46, 0.13, 1.62], [x, 0.535, z + 0.3], 0.05);
      k.box('metal', steel, [0.09, 0.09, 1.5], [x, 0.43, z + 0.3]);
      for (const dz of [-0.35, 0.95]) {
        k.box('metal', steel, [0.09, 0.4, 0.09], [x, 0.22, z + dz]);
        k.box('metal', steel, [0.6, 0.06, 0.09], [x, 0.06, z + dz], 0.02);
      }
      for (const s of [-1, 1]) {
        k.box('metal', '#33343a', [0.09, 1.28, 0.09], [x + s * 0.55, 0.66, z - 0.45], 0.012);
        k.box('metal', '#33343a', [0.09, 0.07, 0.7], [x + s * 0.55, 0.06, z - 0.45], 0.02);
      }
      k.bar('metal', '#33343a', 0.03, [x - 0.55, 0.3, z - 0.45], [x + 0.55, 0.3, z - 0.45]);
    }
  }
  // Mirrors all down the right wall, and a rack of dumbbells under them.
  const mz = front + 6.6;
  for (let i = 0; i <= 4; i++)
    k.box('metal', '#33343a', [0.05, 2.06, 0.05], [right - 0.03, 2.2, mz - 4 + i * 2]);
  for (const s of [-1, 1])
    k.box('metal', '#33343a', [0.05, 0.05, 8.05], [right - 0.03, 2.2 + s * 1.02, mz]);
  mirrors(r, [right - 0.035, mz], -Math.PI / 2, [[0, 2.2, 8, 2]]);
  const rz = front + 4;
  for (const s of [-1, 1])
    k.box('matte', '#1f1f24', [0.34, 0.95, 0.07], [right - 0.18, 0.5, rz + s * 1.75], 0.015);
  for (const [row, y] of [0.42, 0.86].entries()) {
    k.box('matte', '#1f1f24', [0.32, 0.05, 3.5], [right - 0.18, y, rz]);
    for (let i = 0; i < 9; i++) {
      const size = 0.055 + i * 0.006 + (row ? 0 : 0.012);
      const z = rz - 1.5 + i * 0.375;
      k.bar(
        'metal',
        steel,
        0.018,
        [right - 0.32, y + size + 0.03, z],
        [right - 0.06, y + size + 0.03, z],
      );
      for (const s of [-1, 1])
        k.add(
          'matte',
          new THREE.CylinderGeometry(size, size, 0.09, 6)
            .rotateZ(Math.PI / 2)
            .translate(right - 0.19 + s * 0.1, y + size + 0.03, z),
          '#26262a',
        );
    }
  }
  // Posters on the left, and a clock over the counter.
  const lines = [
    ['NO PAWS', 'NO GAINS'],
    ['ONE MORE', 'REP'],
    ['TAILS UP', 'HEADS DOWN'],
  ];
  lines.forEach(([a, b], i) =>
    picture(
      r,
      [1.1, 1.45],
      [left, 2.45, front + 3 + i * 3.1],
      Math.PI / 2,
      '#1f1f24',
      (c, w, h) => {
        c.fillStyle = ['#d9a63a', '#a8262e', '#2f4f6e'][i]!;
        c.fillRect(0, 0, w, h);
        c.fillStyle = i ? '#f4ead6' : '#1f1f24';
        // A barbell.
        c.fillRect(w * 0.12, h * 0.71, w * 0.76, 8);
        for (const x of [0.16, 0.22, 0.74, 0.8])
          c.fillRect(
            w * x,
            h * (x === 0.16 || x === 0.8 ? 0.65 : 0.61),
            13,
            h * (x === 0.16 || x === 0.8 ? 0.145 : 0.225),
          );
        c.textAlign = 'center';
        c.font = `900 48px ${FONT}`;
        c.fillText(a!, w / 2, h * 0.24, w * 0.86);
        c.fillText(b!, w / 2, h * 0.41, w * 0.86);
      },
    ),
  );
  const cx = shop.counter.x;
  k.add(
    'matte',
    new THREE.CylinderGeometry(0.42, 0.42, 0.06, 32)
      .rotateX(Math.PI / 2)
      .translate(cx, 2.8, back - 0.04),
    '#1f1f24',
  );
  k.add(
    'gloss',
    new THREE.CylinderGeometry(0.37, 0.37, 0.07, 32)
      .rotateX(Math.PI / 2)
      .translate(cx, 2.8, back - 0.045),
    '#ece8de',
  );
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    k.box(
      'matte',
      '#1f1f24',
      [0.025, 0.05, 0.01],
      [cx + Math.sin(a) * 0.31, 2.8 + Math.cos(a) * 0.31, back - 0.085],
    );
  }
  k.bar('matte', '#1f1f24', 0.011, [cx, 2.8, back - 0.09], [cx - 0.13, 2.93, back - 0.09]);
  k.bar('matte', '#a8262e', 0.008, [cx, 2.8, back - 0.095], [cx + 0.08, 3.06, back - 0.095]);
}

let shared: Record<Stuff, THREE.Material> | null = null;

/** The usual materials, with the brands' labels on the goods. */
const stuffs = () =>
  (shared ??= { ...plainStuffs(), goods: plain('#ffffff', 0.45, 0, { map: labels() }) });

export function buildShopFittings(shop: ShopInterior): THREE.Group {
  const g = new THREE.Group();
  g.name = `fittings-${shop.kind}`;
  g.userData.materials = stuffs();
  const half = (STOREFRONT_WIDTH - 0.3) / 2 - 0.3;
  const room: Room = {
    shop,
    g,
    k: new Kit(),
    random: seeded(shop.kind.charCodeAt(0) * 31 + 7),
    left: shop.x - half,
    right: shop.x + half,
    front: STOREFRONT_Z,
    back: STOREFRONT_Z + SHOP_DEPTH - 0.3,
  };
  ({ salon, tailor, mart, gym, bank })[shop.kind](room);
  room.k.build(g, stuffs());
  return g;
}

/** The Acorn Bank: marble, dark wood and brass, and a rail in front of the vault. */
function bank(r: Room): void {
  const { g, k, left, right, front, back, shop } = r;
  const marble = (base: string, vein: string, seed: number, [u, v]: [number, number], grid = 0) =>
    canvasTexture(
      512,
      512,
      (c, s) => {
        c.fillStyle = base;
        c.fillRect(0, 0, s, s);
        const random = seeded(seed);
        c.strokeStyle = vein;
        for (let i = 0; i < 26; i++) {
          c.globalAlpha = 0.1 + random() * 0.3;
          c.lineWidth = 0.6 + random() * 2.4;
          let [x, y] = [random() * s, random() * s];
          c.beginPath();
          c.moveTo(x, y);
          for (let n = 0; n < 9; n++)
            c.lineTo((x += 10 + random() * 34), (y += random() * 44 - 14));
          c.stroke();
        }
        c.globalAlpha = 1;
        if (!grid) return;
        c.strokeStyle = '#8d8574';
        c.lineWidth = 3;
        for (let i = 0; i <= grid; i++) {
          const at = (i * s) / grid;
          c.strokeRect(at - 1, -4, 0.1, s + 8);
          c.strokeRect(-4, at - 1, s + 8, 0.1);
        }
      },
      [u, v],
    );
  // Dark panelling to the rail, warm plaster above.
  wallCovering(
    r,
    lifted(
      plain('#ffffff', 0.3, 0, { map: marble('#3f5a4a', '#a9c4b2', 5, [LONG / 2.4, 0.6]) }),
      0.16,
    ),
    0,
    1.35,
  );
  wallCovering(
    r,
    lifted(
      surface('stucco', {
        tile: 2.4,
        bump: 0.15,
        blotches: 0.04,
        bare: true,
        tint: new THREE.Color('#d8c7a0'),
      }),
      0.2,
    ),
    1.35,
    SHOP_CEILING,
  );
  mouldings(r, 'wood', '#4a2e1c', [
    [0.11, 0.22, 0.05],
    [1.38, 0.1, 0.06],
    [SHOP_CEILING - 0.12, 0.24, 0.12],
  ]);
  mouldings(r, 'metal', '#c79a4a', [[1.46, 0.025, 0.055]]);
  ceiling(r, tinCeiling('#d9cfb8', '#f2ead6', '#a89c80'), 1.5);
  lightPanels(r); // (hanging lamps get between you and the vault)
  counter(r, '#5a3822', 'wood', '#2f4a3b');
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(right - left, LONG),
    plain('#ffffff', 0.16, 0, {
      map: marble('#e4dcc8', '#8f846c', 12, [(right - left) / 2.8, LONG / 2.8], 2),
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(shop.x, 0.036, (front + 0.3 + back) / 2);
  floor.receiveShadow = true;
  g.add(floor);

  // Brass bars along the teller's counter, with a gap to pass things through.
  const { x: cx, z: cz } = shop.counter;
  const [low, high] = [1.17, 2.35];
  k.bar('metal', '#c79a4a', 0.03, [cx - 1.7, high, cz + 0.2], [cx + 1.7, high, cz + 0.2]);
  for (let i = 0; i <= 17; i++) {
    const x = cx - 1.7 + i * 0.2;
    if (Math.abs(x - (cx - 0.4)) < 0.45) continue;
    k.bar('metal', '#c79a4a', 0.011, [x, low, cz + 0.2], [x, high, cz + 0.2]);
  }
  // Writing desks, each with a pen, slips and a green-shaded lamp.
  for (const dz of [2.6, 5.4]) {
    const z = front + dz;
    const x = shop.x - 4.35;
    k.box('wood', '#5a3822', [0.62, 0.95, 1.2], [x, 0.5, z], 0.02);
    k.box('gloss', '#2f4a3b', [0.8, 0.06, 1.5], [x, 1.02, z], 0.02);
    k.box('matte', '#f4efe2', [0.24, 0.012, 0.34], [x + 0.1, 1.056, z - 0.2]);
    k.box('matte', '#f4efe2', [0.2, 0.05, 0.12], [x - 0.12, 1.07, z + 0.15]);
    k.bar('gloss', '#1c1c22', 0.008, [x + 0.12, 1.07, z - 0.1], [x + 0.2, 1.07, z - 0.28]);
    k.post('metal', '#c79a4a', [0.07, 0.09, 0.03], [x - 0.15, 1.065, z + 0.5]);
    k.post('metal', '#c79a4a', [0.012, 0.012, 0.32], [x - 0.15, 1.22, z + 0.5], 8);
    k.box('gloss', '#1f7a4c', [0.16, 0.09, 0.36], [x - 0.12, 1.42, z + 0.5], 0.04);
    k.box('glow', '#fff0c8', [0.12, 0.01, 0.3], [x - 0.12, 1.372, z + 0.5]);
  }
  // The rail and gate between the counter and the vault.
  for (const y of [0.4, 0.98])
    k.bar(
      'metal',
      '#c79a4a',
      0.025,
      [shop.x + 0.28, y, back - 1.95],
      [shop.x + 1.3, y, back - 1.95],
    );
  for (let i = 0; i <= 5; i++) {
    const x = shop.x + 0.32 + i * 0.19;
    k.bar('metal', '#c79a4a', 0.012, [x, 0.06, back - 1.95], [x, 0.98, back - 1.95]);
  }
  // The founder, and the rates.
  picture(r, [1.1, 1.4], [left, 2.55, front + 4], Math.PI / 2, '#8a6a2c', (c, w, h) => {
    c.fillStyle = '#33473a';
    c.fillRect(0, 0, w, h);
    // An acorn in a top hat.
    c.fillStyle = '#c98b4a';
    c.beginPath();
    c.ellipse(w / 2, h * 0.6, w * 0.22, h * 0.2, 0, 0, 7);
    c.fill();
    c.fillStyle = '#6b4426';
    c.beginPath();
    c.ellipse(w / 2, h * 0.47, w * 0.27, h * 0.08, 0, 0, 7);
    c.fill();
    c.fillStyle = '#17171d';
    c.fillRect(w * 0.36, h * 0.2, w * 0.28, h * 0.21);
    c.fillRect(w * 0.27, h * 0.39, w * 0.46, h * 0.035);
    c.fillStyle = '#e9d9a8';
    c.textAlign = 'center';
    c.font = `700 22px ${FONT}`;
    c.fillText('OUR FOUNDER', w / 2, h * 0.92, w * 0.8);
  });
  picture(r, [1.7, 1.1], [right, 2.5, front + 4.6], -Math.PI / 2, '#4a2e1c', (c, w, h) => {
    c.fillStyle = '#16261d';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#e9c76a';
    c.textAlign = 'center';
    c.font = `900 26px ${FONT}`;
    c.fillText('ACORN BANK', w / 2, h * 0.24, w * 0.86);
    c.fillStyle = '#e8efe6';
    c.font = `600 17px ${FONT}`;
    ['SAVINGS · 2% a winter', 'NUT LOANS · ask inside', 'VAULT · very safe'].forEach((t, i) =>
      c.fillText(t, w / 2, h * (0.46 + i * 0.19), w * 0.86),
    );
  });
}
