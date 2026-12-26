/**
 * The inside of an open shop on Main Street: a hollow building you can walk
 * into, with a counter and a worker behind it who waves when you come up
 * and cheers when you buy something.
 *
 * Critter Cuts has barber chairs facing mirrors, a waiting bench and a shelf
 * of products; Threads has round clothes racks, a mannequin, a hat stand and
 * a long mirror; the Corner Mart has aisles of snacks, a drinks fridge and a
 * rack of scratch-off tickets by the till. The front wall fades while it's between the camera and
 * you (like the casino's), and the other walls and ceiling keep the camera in.
 */
import {
  SHOP_DEPTH,
  STOREFRONT_WIDTH,
  STOREFRONT_Z,
  type ShopInterior,
  GYM_EQUIPMENT,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { finish, plant } from '../style/finish';
import { buildCharacter, type CharacterLook, type CharacterRig } from '../characters/character';
import { buildVault, type VaultModel } from './vault';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';

export interface ShopModel {
  kind: ShopInterior['kind'] | 'dealership' | 'modshop';
  worker: CharacterRig;
  /** Walls the camera stays in front of, and the ceiling it slides under. */
  blockers: THREE.Object3D[];
  /** The front wall and window, which fade while they're in the camera's way. */
  fadeables: THREE.Group[];
  /** The bank's vault. */
  vault?: VaultModel;
  update(time: number): void;
  greet(time: number): void;
  thank(time: number): void;
}

/** The inside is a storey tall; the shop's front carries on up above it. */
export const SHOP_CEILING = 4.4;
const WALL = 0.3;

/** Cartoon materials for what the realistic look has its own of (see shopFittings.ts). */
const swap = (...a: Parameters<typeof toon>) => finish(toon(...a), 'hidden');
const swapBasic = (p: THREE.MeshBasicMaterialParameters) =>
  finish(new THREE.MeshBasicMaterial(p), 'hidden');

const WORKERS: Record<ShopInterior['kind'], CharacterLook> = {
  // A bunny stylist with a pink bob, in a smock.
  salon: {
    species: 'bunny',
    fur: '#f5f0e6',
    outfit: '#3cc6c0',
    top: 'vest',
    hair: 'bob',
    hairColor: '#ff7aa8',
    eyewear: 'round',
    eyewearColor: '#2b2440',
  },
  // A dapper fox tailor in a blazer and monocle.
  tailor: {
    species: 'fox',
    fur: '#ff9f3a',
    outfit: '#7b4bd1',
    top: 'blazer',
    fit: 'slim',
    eyewear: 'monocle',
    facial: 'handlebar',
    hairColor: '#6b3f22',
  },
  // A beefy bear trainer in a red vest.
  gym: {
    species: 'bear',
    fur: '#a0703a',
    outfit: '#e8414b',
    top: 'vest',
    fit: 'baggy',
  },
  // A cat teller in a green blazer and round glasses.
  bank: {
    species: 'cat',
    fur: '#d8c3a0',
    outfit: '#1f6b45',
    top: 'blazer',
    eyewear: 'round',
    eyewearColor: '#2b2440',
  },
  // A raccoon clerk in a green polo and a cap.
  mart: {
    species: 'raccoon',
    fur: '#9aa0b5',
    outfit: '#2fae64',
    top: 'polo',
    hat: 'cap',
    hatColor: '#ffd84d',
  },
};

const THEMES: Record<
  ShopInterior['kind'],
  { wall: string; floor: [string, string]; trim: string }
> = {
  salon: { wall: '#dff6f2', floor: ['#ffffff', '#2b2440'], trim: '#3cc6c0' },
  tailor: { wall: '#fff1d6', floor: ['#c98b52', '#b57a45'], trim: '#7b4bd1' },
  gym: { wall: '#e9e6f5', floor: ['#3a3a48', '#33333f'], trim: '#e8414b' },
  bank: { wall: '#efe6d2', floor: ['#f3ecdc', '#dccfb2'], trim: '#1f6b45' },
  mart: { wall: '#f4fff0', floor: ['#ffffff', '#d7e6d2'], trim: '#2fae64' },
};

export function buildShopInterior(
  parent: THREE.Object3D,
  shop: ShopInterior,
  look: { color: string; height: number },
): ShopModel {
  const g = new THREE.Group();
  g.name = `shop-${shop.kind}`;
  parent.add(g);
  const theme = THEMES[shop.kind];
  const width = STOREFRONT_WIDTH - 0.3;
  const front = STOREFRONT_Z;
  const back = STOREFRONT_Z + SHOP_DEPTH;
  const midZ = (front + back) / 2;
  const { x } = shop;
  const left = x - width / 2;
  const right = x + width / 2;
  const outside = finish(toon(look.color), 'brick');
  const inside = toon(theme.wall);
  const blockers: THREE.Object3D[] = [];

  // Above the ceiling, the building's front carries on up as before.
  const upper = addMesh(
    g,
    new THREE.BoxGeometry(width, look.height - SHOP_CEILING, SHOP_DEPTH),
    [outside, outside, outside, inside, outside, outside],
    { x, y: (SHOP_CEILING + look.height) / 2, z: midZ },
  );
  upper.userData.ceiling = true;
  blockers.push(upper);
  // Back and side walls.
  blockers.push(
    addMesh(g, new THREE.BoxGeometry(width, SHOP_CEILING, WALL), inside, {
      x,
      y: SHOP_CEILING / 2,
      z: back - WALL / 2,
    }),
  );
  for (const side of [-1, 1])
    blockers.push(
      // Their outsides just inside the ends of the front and back walls: flush, they flicker.
      // (Not their insides: everything on the walls is hung on those.)
      addMesh(g, new THREE.BoxGeometry(WALL - 0.02, SHOP_CEILING, SHOP_DEPTH - 0.04), inside, {
        x: x + side * (width / 2 - WALL / 2 - 0.01),
        y: SHOP_CEILING / 2,
        z: midZ,
      }),
    );
  // A colored stripe around the room.
  const trim = swap(theme.trim);
  addMesh(g, new THREE.BoxGeometry(width - 2 * WALL, 0.25, 0.04), trim, {
    x,
    y: 1.1,
    z: back - WALL - 0.02,
  });
  for (const side of [-1, 1])
    addMesh(g, new THREE.BoxGeometry(0.04, 0.25, SHOP_DEPTH - WALL), trim, {
      x: x + side * (width / 2 - WALL - 0.02),
      y: 1.1,
      z: midZ,
    });

  // The floor: checkerboard tiles in the salon, wooden boards in the clothing store.
  const floorTex = canvasTexture(
    128,
    128,
    (c, w, h) => {
      const [a, b] = theme.floor;
      if (shop.kind === 'salon' || shop.kind === 'bank') {
        for (let i = 0; i < 2; i++)
          for (let j = 0; j < 2; j++) {
            c.fillStyle = (i + j) % 2 ? a : b;
            c.fillRect((i * w) / 2, (j * h) / 2, w / 2, h / 2);
          }
      } else {
        for (let i = 0; i < 4; i++) {
          c.fillStyle = i % 2 ? a : b;
          c.fillRect(0, (i * h) / 4, w, h / 4);
          c.fillStyle = 'rgba(60, 30, 10, 0.35)';
          c.fillRect(0, (i * h) / 4, w, 2);
          c.fillRect(((i * 37) % 4) * 32 + 10, (i * h) / 4, 2, h / 4);
        }
      }
    },
    [width / 1.2, SHOP_DEPTH / 1.2],
  );
  const floor = addMesh(
    g,
    new THREE.PlaneGeometry(width - 2 * WALL, SHOP_DEPTH - WALL),
    noOutline(finish(toon('#ffffff', { map: floorTex }), 'tile')),
    { x, y: 0.03, z: midZ + WALL / 2 },
  );
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;

  const fadeables = [buildFront(g, shop, outside, left, right)];

  // A warm ceiling lamp.
  const lamp = new THREE.PointLight('#fff1d6', 14, 13, 1.6);
  lamp.position.set(x, SHOP_CEILING - 0.6, midZ);
  g.add(lamp);
  for (const dz of [-2, 2])
    addMesh(
      g,
      new THREE.CylinderGeometry(0.5, 0.5, 0.08, 16),
      noOutline(swapBasic({ color: '#fff6d8' })),
      {
        x,
        y: SHOP_CEILING - 0.05,
        z: midZ + dz,
      },
    );

  // The counter, and the worker behind it.
  const { counter } = shop;
  addMesh(
    g,
    new THREE.BoxGeometry(3.4, 1.05, 0.9),
    swap(
      { salon: '#ffffff', mart: '#2fae64', tailor: '#8a5a3c', gym: '#2a1f3d', bank: '#6b4426' }[
        shop.kind
      ],
    ),
    {
      x: counter.x,
      y: 0.525,
      z: counter.z,
    },
  );
  addMesh(g, new THREE.BoxGeometry(3.6, 0.1, 1.05), trim, { x: counter.x, y: 1.1, z: counter.z });
  // A till.
  addMesh(g, new THREE.BoxGeometry(0.5, 0.3, 0.4), swap(PALETTE.ink), {
    x: counter.x + 1,
    y: 1.3,
    z: counter.z,
  });
  addMesh(g, new THREE.BoxGeometry(0.4, 0.2, 0.05), noOutline(swapBasic({ color: '#7be08a' })), {
    x: counter.x + 1,
    y: 1.5,
    z: counter.z - 0.15,
  }).rotation.x = -0.4;
  const worker = buildCharacter(WORKERS[shop.kind]);
  worker.root.position.set(counter.x - 0.4, 0, counter.z + 1.0);
  worker.root.rotation.y = Math.PI;
  g.add(worker.root);

  if (shop.kind === 'salon') furnishSalon(g, shop, left, right, front, back);
  else if (shop.kind === 'mart') furnishMart(g, shop, left, front);
  else if (shop.kind === 'gym') furnishGym(g, right, front);
  else if (shop.kind === 'bank') furnishBank(g, shop, left, back);
  else furnishTailor(g, shop, left, right, front, back);

  return {
    kind: shop.kind,
    worker,
    blockers,
    fadeables,
    ...(shop.kind === 'bank' && { vault: buildVault(g) }),
    update: (time) => worker.animate(time, 0),
    greet: (time) => worker.playEmote('wave', time),
    thank: (time) => worker.playEmote('cheer', time),
  };
}

/** The shop front: a big window, an open doorway, and the wall around them. */
function buildFront(
  parent: THREE.Object3D,
  shop: ShopInterior,
  mat: THREE.Material,
  left: number,
  right: number,
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'shop-front';
  parent.add(g);
  const z = STOREFRONT_Z + WALL / 2;
  const d0 = shop.doorX - 0.9;
  const d1 = shop.doorX + 0.9;
  const box = (x0: number, x1: number, y0: number, y1: number) =>
    addMesh(g, new THREE.BoxGeometry(x1 - x0, y1 - y0, WALL), mat, {
      x: (x0 + x1) / 2,
      y: (y0 + y1) / 2,
      z,
    });
  // The window runs from the left corner most of the way to the door.
  const w0 = left + 0.6;
  const w1 = d0 - 0.6;
  box(left, w0, 0, SHOP_CEILING);
  box(w1, d0, 0, SHOP_CEILING);
  box(w0, w1, 0, 0.8);
  box(w0, w1, 3.4, SHOP_CEILING);
  box(d0, d1, 3.2, SHOP_CEILING);
  box(d1, right, 0, SHOP_CEILING);
  const glass = addMesh(
    g,
    new THREE.PlaneGeometry(w1 - w0, 2.6),
    noOutline(
      new THREE.MeshBasicMaterial({
        color: '#bfe8ff',
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
    { x: (w0 + w1) / 2, y: 2.1, z: STOREFRONT_Z + 0.02 },
  );
  glass.castShadow = false;
  // An "OPEN" sign hanging in the window, facing the street.
  const sign = canvasTexture(256, 96, (c, w, h) => {
    c.beginPath();
    c.roundRect(4, 4, w - 8, h - 8, 18);
    c.fillStyle = PALETTE.night;
    c.fill();
    c.font = `900 56px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#7be08a';
    c.fillText('OPEN', w / 2, h / 2 + 3);
  });
  addMesh(
    g,
    new THREE.PlaneGeometry(1.4, 0.52),
    noOutline(new THREE.MeshBasicMaterial({ map: sign, side: THREE.DoubleSide })),
    {
      x: w1 - 1,
      y: 2.9,
      z: STOREFRONT_Z + 0.06,
    },
  ).rotation.y = Math.PI;
  return g;
}

function furnishSalon(
  g: THREE.Object3D,
  shop: ShopInterior,
  left: number,
  right: number,
  front: number,
  back: number,
): void {
  const chrome = swap('#c9ccd8');
  const leather = swap('#d9344a');
  const mirrorMat = noOutline(swapBasic({ color: '#d6f1ff' }));
  const frame = swap(PALETTE.gold);
  for (const dz of [2.6, 4.9]) {
    const z = front + dz;
    const cx = left + 1.4;
    // A barber chair facing the mirror on the left wall.
    addMesh(g, new THREE.CylinderGeometry(0.3, 0.4, 0.1, 16), chrome, { x: cx, y: 0.05, z });
    addMesh(g, new THREE.CylinderGeometry(0.07, 0.07, 0.5, 8), chrome, { x: cx, y: 0.3, z });
    addMesh(g, new THREE.BoxGeometry(0.75, 0.2, 0.75), leather, { x: cx, y: 0.62, z });
    addMesh(g, new THREE.BoxGeometry(0.16, 0.8, 0.75), leather, { x: cx + 0.33, y: 1.1, z });
    for (const s of [-1, 1])
      addMesh(g, new THREE.BoxGeometry(0.6, 0.08, 0.1), chrome, {
        x: cx,
        y: 0.92,
        z: z + s * 0.36,
      });
    // The mirror, with lights round it.
    addMesh(g, new THREE.BoxGeometry(0.06, 1.7, 1.3), frame, { x: left + 0.33, y: 2.1, z });
    addMesh(g, new THREE.PlaneGeometry(1.1, 1.5), mirrorMat, {
      x: left + 0.37,
      y: 2.1,
      z,
    }).rotation.y = Math.PI / 2;
    for (const dy of [-0.7, 0, 0.7])
      for (const s of [-1, 1])
        addMesh(
          g,
          new THREE.SphereGeometry(0.05, 8, 6),
          noOutline(swapBasic({ color: '#fff6c8' })),
          {
            x: left + 0.38,
            y: 2.1 + dy,
            z: z + s * 0.62,
          },
        );
  }
  // A waiting bench along the right wall.
  const wood = swap('#8a5a3c');
  addMesh(g, new THREE.BoxGeometry(0.7, 0.12, 2.2), wood, {
    x: right - 0.75,
    y: 0.5,
    z: back - 2.8,
  });
  addMesh(g, new THREE.BoxGeometry(0.1, 0.6, 2.2), wood, {
    x: right - 0.45,
    y: 0.85,
    z: back - 2.8,
  });
  for (const s of [-1, 1])
    addMesh(g, new THREE.BoxGeometry(0.6, 0.45, 0.1), wood, {
      x: right - 0.75,
      y: 0.22,
      z: back - 2.8 + s,
    });
  // A shelf of shampoos and dyes on the back wall.
  addMesh(g, new THREE.BoxGeometry(3, 0.08, 0.4), wood, { x: right - 2.2, y: 1.8, z: back - 0.5 });
  ['#ff7aa8', '#4b8bff', '#ffd66b', '#3fc46e', '#9b5de5', '#e8742a', '#ffffff'].forEach((c, i) =>
    addMesh(g, new THREE.CylinderGeometry(0.1, 0.12, 0.35, 10), swap(c), {
      x: right - 3.4 + i * 0.4,
      y: 2.02,
      z: back - 0.5,
    }),
  );
  addPlant(g, right - 0.6, front + 0.9);
}

/** Snack aisles, a drinks fridge along the wall, and the scratch-offs by the till. */
function furnishMart(g: THREE.Object3D, shop: ShopInterior, left: number, front: number): void {
  const shelf = swap('#e8ecf2');
  const goods = ['#e8414b', '#ffc83d', '#4b8bff', '#2fae64', '#ff8fb1', '#ff9f3a', '#7b4bd1'];
  // Two aisles of shelves (two-sided), stocked with little boxes and bags.
  for (const dx of [-2.6, -0.2]) {
    const sx = shop.x + dx;
    const sz = front + 2.4;
    addMesh(g, new THREE.BoxGeometry(0.9, 1.7, 2.4), shelf, { x: sx, y: 0.85, z: sz });
    for (let level = 0; level < 3; level++)
      for (let i = 0; i < 5; i++)
        for (const side of [-1, 1]) {
          const color = goods[(i + level * 2 + (side > 0 ? 3 : 0)) % goods.length]!;
          addMesh(g, new THREE.BoxGeometry(0.16, 0.3, 0.34), swap(color), {
            x: sx + side * 0.5,
            y: 0.35 + level * 0.5,
            z: sz - 0.92 + i * 0.46,
          }).castShadow = false;
        }
  }
  // The drinks fridge against the side wall: glass doors and bottles behind them.
  const fx = left + 0.75;
  const fz = front + 3.2;
  addMesh(g, new THREE.BoxGeometry(0.9, 2.3, 4.2), swap('#c9ccd8'), { x: fx, y: 1.15, z: fz });
  addMesh(
    g,
    new THREE.BoxGeometry(0.04, 1.9, 3.9),
    noOutline(swapBasic({ color: '#bfefff', transparent: true, opacity: 0.55 })),
    { x: fx + 0.47, y: 1.2, z: fz },
  );
  for (let level = 0; level < 3; level++)
    for (let i = 0; i < 8; i++)
      addMesh(
        g,
        new THREE.CylinderGeometry(0.08, 0.08, 0.38, 8),
        swap(goods[(i + level) % goods.length]!),
        {
          x: fx + 0.25,
          y: 0.5 + level * 0.6,
          z: fz - 1.7 + i * 0.48,
        },
      ).castShadow = false;
  // A rack of scratch-off tickets on the counter, by the till.
  const { counter } = shop;
  const rack = canvasTexture(256, 128, (c, w, h) => {
    c.fillStyle = '#2b2440';
    c.fillRect(0, 0, w, h);
    const colors = ['#7be08a', '#ffd84d', '#6fd3ff'];
    colors.forEach((color, i) => {
      c.fillStyle = color;
      c.fillRect(12 + i * 82, 14, 68, h - 28);
      c.fillStyle = '#c9ccd8';
      c.fillRect(20 + i * 82, 44, 52, 54);
    });
  });
  const display = addMesh(
    g,
    new THREE.BoxGeometry(1, 0.55, 0.08),
    noOutline(new THREE.MeshBasicMaterial({ map: rack })),
    {
      x: counter.x - 0.9,
      y: 1.45,
      z: counter.z - 0.2,
    },
  );
  display.rotation.y = Math.PI;
  display.rotation.x = 0.25;
}

function furnishTailor(
  g: THREE.Object3D,
  shop: ShopInterior,
  left: number,
  right: number,
  front: number,
  back: number,
): void {
  const chrome = swap('#c9ccd8');
  const colors = [
    '#d9344a',
    '#4b8bff',
    '#ffc83d',
    '#2fae64',
    '#7b4bd1',
    '#ff8fb1',
    '#f5f5f5',
    '#1d1d2b',
    '#3cc6c0',
  ];
  // Two round racks of shirts on hangers.
  [shop.x - 3.4, shop.x - 0.6].forEach((rx, r) => {
    const z = front + 2.8;
    addMesh(g, new THREE.CylinderGeometry(0.06, 0.06, 1.5, 8), chrome, { x: rx, y: 0.75, z });
    addMesh(g, new THREE.CylinderGeometry(0.35, 0.4, 0.06, 16), chrome, { x: rx, y: 0.03, z });
    const ring = addMesh(g, new THREE.TorusGeometry(0.75, 0.03, 6, 24), chrome, {
      x: rx,
      y: 1.5,
      z,
    });
    ring.rotation.x = Math.PI / 2;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const shirt = addMesh(
        g,
        new THREE.BoxGeometry(0.5, 0.75, 0.06),
        swap(colors[(i + r * 4) % colors.length]!),
        {
          x: rx + Math.cos(a) * 0.75,
          y: 1.08,
          z: z + Math.sin(a) * 0.75,
        },
      );
      shirt.rotation.y = -a;
    }
  });
  // A mannequin in a suit and fedora, on a stand.
  const dummy = buildCharacter({
    species: 'bear',
    fur: '#e8dcc8',
    outfit: '#1d1d2b',
    top: 'suit',
    hat: 'fedora',
    eyewear: 'aviators',
  });
  dummy.root.position.set(right - 1.1, 0.12, back - 1.4);
  dummy.root.rotation.y = -Math.PI * 0.85;
  dummy.root.scale.setScalar(0.92);
  dummy.animate(0, 0);
  g.add(dummy.root);
  addMesh(g, new THREE.CylinderGeometry(0.45, 0.5, 0.12, 16), toon(PALETTE.gold), {
    x: right - 1.1,
    y: 0.06,
    z: back - 1.4,
  });
  // A hat stand.
  const hx = right - 1.1;
  const hz = back - 3.2;
  addMesh(g, new THREE.CylinderGeometry(0.05, 0.05, 1.9, 8), toon('#8a5a3c'), {
    x: hx,
    y: 0.95,
    z: hz,
  });
  addMesh(g, new THREE.CylinderGeometry(0.35, 0.35, 0.06, 12), toon('#8a5a3c'), {
    x: hx,
    y: 0.03,
    z: hz,
  });
  [
    ['#2b2440', 1.95, 0],
    ['#d9344a', 1.55, 2.1],
    ['#ffc83d', 1.25, 4.2],
  ].forEach(([c, y, a]) => {
    const hat = new THREE.Group();
    hat.position.set(
      hx + Math.cos(a as number) * 0.22,
      y as number,
      hz + Math.sin(a as number) * 0.22,
    );
    addMesh(hat, new THREE.CylinderGeometry(0.16, 0.18, 0.18, 12), toon(c as string), { y: 0.09 });
    addMesh(hat, new THREE.CylinderGeometry(0.3, 0.3, 0.025, 16), toon(c as string), {});
    g.add(hat);
  });
  // A long mirror on the left wall, and folded sweaters on a shelf at the back.
  addMesh(g, new THREE.BoxGeometry(0.06, 2.6, 1.1), swap(PALETTE.gold), {
    x: left + 0.33,
    y: 1.5,
    z: back - 1.5,
  });
  addMesh(g, new THREE.PlaneGeometry(0.9, 2.4), noOutline(swapBasic({ color: '#d6f1ff' })), {
    x: left + 0.37,
    y: 1.5,
    z: back - 1.5,
  }).rotation.y = Math.PI / 2;
  const wood = swap('#8a5a3c');
  for (const y of [1.4, 2.2]) {
    addMesh(g, new THREE.BoxGeometry(3.2, 0.08, 0.45), wood, {
      x: shop.counter.x,
      y,
      z: back - 0.5,
    });
    for (let i = 0; i < 5; i++)
      addMesh(
        g,
        new THREE.BoxGeometry(0.5, 0.22, 0.38),
        swap(colors[(i * 2 + (y > 2 ? 1 : 0)) % colors.length]!),
        {
          x: shop.counter.x - 1.25 + i * 0.62,
          y: y + 0.15,
          z: back - 0.5,
        },
      );
  }
  addPlant(g, left + 0.7, front + 0.9);
}

/**
 * The gym: two treadmills along the left wall, a punching bag hanging in the middle, a
 * bench press on the right, mirrors on the right wall and a motivational poster.
 */
function furnishGym(g: THREE.Object3D, right: number, front: number): void {
  const dark = swap('#2a2a36');
  const metal = swap('#b9bfcc');
  const red = swap('#e8414b');
  for (const e of GYM_EQUIPMENT) {
    if (e.station === 'treadmill') {
      // A base, a dark belt on top, and the console on two posts at the front.
      addMesh(g, new THREE.BoxGeometry(0.9, 0.25, 2), swap('#4a4a5a'), {
        x: e.x,
        y: 0.125,
        z: e.z,
      });
      addMesh(g, new THREE.BoxGeometry(0.7, 0.04, 1.8), dark, { x: e.x, y: 0.27, z: e.z });
      for (const s of [-1, 1])
        addMesh(g, new THREE.BoxGeometry(0.06, 1.2, 0.06), metal, {
          x: e.x + s * 0.4,
          y: 0.85,
          z: e.z - 0.9,
        });
      addMesh(g, new THREE.BoxGeometry(0.9, 0.3, 0.2), red, { x: e.x, y: 1.45, z: e.z - 0.9 });
      addMesh(g, new THREE.PlaneGeometry(0.5, 0.16), noOutline(swapBasic({ color: '#7be08a' })), {
        x: e.x,
        y: 1.47,
        z: e.z - 0.79,
      });
    } else if (e.station === 'bag') {
      // The bag itself swings, so the gym's own code draws it (see gymClient.ts).
    } else {
      // A padded bench along z, and the rack at its head.
      addMesh(g, new THREE.BoxGeometry(0.5, 0.18, 1.6), red, { x: e.x, y: 0.5, z: e.z + 0.3 });
      for (const dz of [-0.3, 0.9])
        addMesh(g, new THREE.BoxGeometry(0.1, 0.42, 0.1), metal, { x: e.x, y: 0.21, z: e.z + dz });
      for (const s of [-1, 1])
        addMesh(g, new THREE.BoxGeometry(0.08, 1.3, 0.08), metal, {
          x: e.x + s * 0.55,
          y: 0.65,
          z: e.z - 0.45,
        });
      // The barbell gets lifted, so the gym's own code draws it (see gymClient.ts).
    }
  }
  // Mirrors along the right wall.
  const mirror = addMesh(
    g,
    new THREE.PlaneGeometry(6, 1.8),
    noOutline(swap('#cfe8ff', { emissive: '#3a4a66' })),
    { x: right - 0.33, y: 1.9, z: front + 6 },
  );
  mirror.rotation.y = -Math.PI / 2;
  // A poster.
  const poster = canvasTexture(256, 320, (c, w, h) => {
    c.fillStyle = '#ffd84d';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#2a1f3d';
    c.textAlign = 'center';
    c.font = `900 46px ${FONT}`;
    c.fillText('NO PAWS', w / 2, 90);
    c.fillText('NO GAINS', w / 2, 150);
    c.font = '110px sans-serif';
    c.fillText('💪', w / 2, 280);
  });
  const p = addMesh(
    g,
    new THREE.PlaneGeometry(1.1, 1.4),
    noOutline(swap('#ffffff', { map: poster })),
    {
      x: GYM_EQUIPMENT[0]!.x - 1.05,
      y: 2.2,
      z: front + 8.5,
    },
  );
  p.rotation.y = Math.PI / 2;
}

/** The bank: two writing desks along the left wall, a plant, and the gate beside the counter. */
function furnishBank(g: THREE.Object3D, shop: ShopInterior, left: number, back: number): void {
  const wood = swap('#6b4426');
  const brass = swap(PALETTE.gold);
  for (const dz of [2.6, 5.4]) {
    const z = STOREFRONT_Z + dz;
    const x = shop.x - 4.3;
    addMesh(g, new THREE.BoxGeometry(0.8, 0.1, 1.5), wood, { x, y: 1.05, z });
    addMesh(g, new THREE.BoxGeometry(0.5, 1, 1.2), wood, { x, y: 0.5, z });
    addMesh(g, new THREE.BoxGeometry(0.3, 0.01, 0.42), swap('#ffffff'), { x, y: 1.11, z });
  }
  for (const y of [0.35, 1])
    addMesh(g, new THREE.BoxGeometry(1.1, 0.08, 0.08), brass, {
      x: shop.x + 0.75,
      y,
      z: back - 1.95,
    });
  addPlant(g, left + 1, back - 4.6);
}

function addPlant(g: THREE.Object3D, x: number, z: number): void {
  addMesh(g, new THREE.CylinderGeometry(0.28, 0.22, 0.5, 12), toon('#d9a33a'), { x, y: 0.25, z });
  plant(
    addMesh(g, new THREE.IcosahedronGeometry(0.5, 0), swap('#2fae64'), { x, y: 0.95, z }),
    'potted',
    0.95,
  );
}
