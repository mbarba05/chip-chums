/**
 * The edges of town: the beach with its pier and big wheel out west, and the freight yard and
 * warehouses out east. Each side is merged on its own, so the one you can't see isn't drawn.
 */
import {
  BEACH,
  BEACH_PALMS,
  BIG_WHEEL,
  CONTAINER,
  CONTAINERS,
  FREIGHT_GATES,
  FREIGHT_YARD,
  LIFEGUARDS,
  PIER,
  PIER_HEAD,
  SHORE_X,
  SPEEDWAY,
  SUNSHADES,
  WAREHOUSES,
  type Rect,
  type Warehouse,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { finish, plant } from '../style/finish';
import { seeded } from '../style/kit';
import { mergeStatic } from '../style/merge';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';
import { addPalm } from './streetThings';

/** Where the land stops being grass and is sand instead: the ground's cut off here. */
export const GRASS_ENDS = BEACH.minX + 12;
/** How far down the sea is, below the pier. */
const SEA = -0.75;
/** The coast runs on this far past the town, further than you can see from the air. */
const COAST = { minZ: -1000, maxZ: 1400 };

export interface Outskirts {
  root: THREE.Group;
  blockers: THREE.Object3D[];
  /** The big wheel goes round by the shared clock (ms). */
  update(now: number): void;
}

export function buildOutskirts(): Outskirts {
  const root = new THREE.Group();
  root.name = 'outskirts';
  const west = new THREE.Group();
  addSea(west);
  addBeachThings(west);
  addPier(west);
  const east = new THREE.Group();
  addYard(east);
  for (const [i, w] of WAREHOUSES.entries()) addWarehouse(east, w, i);
  addVerge(east);
  const blockers = [...mergeStatic(west), ...mergeStatic(east)];
  root.add(west, east);
  const wheel = new BigWheel();
  root.add(wheel.root);
  return { root, blockers, update: (now) => wheel.update(now) };
}

/** A flat patch on the ground. */
function patch(g: THREE.Object3D, r: Rect, material: THREE.Material, y: number): THREE.Mesh {
  const m = addMesh(
    g,
    new THREE.PlaneGeometry(r.maxX - r.minX, r.maxZ - r.minZ),
    noOutline(material),
    { x: (r.minX + r.maxX) / 2, y, z: (r.minZ + r.maxZ) / 2 },
  );
  m.rotation.x = -Math.PI / 2;
  m.castShadow = false;
  return m;
}

// ------------------------------------------------------------------ the beach

function addSea(g: THREE.Group): void {
  const sand = finish(toon('#e0cc98'), 'sand');
  patch(g, { ...COAST, minX: SHORE_X + 7, maxX: BEACH.maxX - 3.6 }, sand, 0.001);
  // Down into the water.
  const [top, foot] = [SHORE_X + 7, SHORE_X - 9];
  const drop = 1.5;
  const slope = addMesh(
    g,
    new THREE.PlaneGeometry(Math.hypot(top - foot, drop), COAST.maxZ - COAST.minZ),
    noOutline(sand),
    { x: (top + foot) / 2, y: -drop / 2 + 0.001, z: (COAST.minZ + COAST.maxZ) / 2 },
  );
  slope.rotation.order = 'ZXY';
  slope.rotation.x = -Math.PI / 2;
  slope.rotation.z = Math.atan2(drop, top - foot);
  slope.castShadow = false;
  // Shallows, then the deep.
  const edge = top - (-SEA / drop) * (top - foot);
  patch(g, { ...COAST, minX: edge - 9, maxX: edge + 1 }, finish(toon('#5fc0cf'), 'water'), SEA);
  patch(g, { ...COAST, minX: -1700, maxX: edge - 9 }, finish(toon('#2f86ae'), 'water'), SEA);
  // Foam where the waves run up: a wandering white line.
  const foam = noOutline(toon('#f4fbff'));
  const random = seeded(12);
  for (let z = -120; z < 440; z += 4) {
    const line = patch(
      g,
      { minX: edge - 0.6, maxX: edge - 0.6 + 0.35 + random() * 0.5, minZ: z, maxZ: z + 4.6 },
      foam,
      SEA + 0.05,
    );
    line.position.x += Math.sin(z * 0.11) * 0.5;
    line.rotation.z = Math.cos(z * 0.11) * 0.06;
  }
}

const SHADES = ['#e8414b', '#4b8bff', '#ffc83d', '#3cc6c0', '#ff7aa8'];

function addBeachThings(g: THREE.Group): void {
  for (const { x, z } of BEACH_PALMS) addPalm(g, x, z);
  const pole = toon('#f3f0ff');
  const wood = toon('#c79a63');
  SUNSHADES.forEach(({ x, z }, i) => {
    const color = toon(SHADES[i % SHADES.length]!);
    addMesh(g, new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6), pole, { x, y: 1.2, z });
    // Eight panels, every other one white.
    for (let k = 0; k < 8; k++)
      addMesh(
        g,
        new THREE.ConeGeometry(1.7, 0.7, 1, 1, false, (k * Math.PI) / 4, Math.PI / 4),
        toon(k % 2 ? '#fff7e8' : SHADES[i % SHADES.length]!, { side: THREE.DoubleSide }),
        { x, y: 2.5, z },
      );
    // A towel in its shade, and a ball or a bucket by it.
    patch(g, { minX: x - 1.9, maxX: x - 0.1, minZ: z + 0.5, maxZ: z + 1.3 }, color, 0.02);
    patch(
      g,
      { minX: x - 1.5, maxX: x - 1.2, minZ: z + 0.5, maxZ: z + 1.3 },
      toon('#fff7e8'),
      0.024,
    );
    if (i % 3 === 0)
      addMesh(g, new THREE.SphereGeometry(0.24, 12, 8), toon(SHADES[(i + 2) % 5]!), {
        x: x - 1.6,
        y: 0.24,
        z: z - 0.7,
      });
  });
  // The lifeguards' huts: up on legs, looking out to sea, with a ramp up from behind.
  for (const { x, z } of LIFEGUARDS) {
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        addMesh(g, new THREE.CylinderGeometry(0.09, 0.09, 1.5, 6), wood, {
          x: x + sx,
          y: 0.75,
          z: z + sz,
        });
    addMesh(g, new THREE.BoxGeometry(3, 0.14, 2.7), wood, { x: x - 0.2, y: 1.5, z });
    addMesh(g, new THREE.BoxGeometry(1.8, 1.7, 2), toon('#ffe08a'), { x: x + 0.3, y: 2.4, z });
    addMesh(
      g,
      new THREE.PlaneGeometry(1.5, 0.8),
      noOutline(finish(new THREE.MeshBasicMaterial({ color: '#274a63' }), 'gloss')),
      { x: x - 0.62, y: 2.6, z },
    ).rotation.y = -Math.PI / 2;
    const roof = addMesh(g, new THREE.BoxGeometry(3, 0.14, 2.6), toon('#e8414b'), {
      x: x - 0.1,
      y: 3.4,
      z,
    });
    roof.rotation.z = -0.1;
    const ramp = addMesh(g, new THREE.BoxGeometry(1.1, 0.1, 1), wood, { x: x + 1.5, y: 0.9, z });
    ramp.rotation.z = -0.95;
    addMesh(g, new THREE.CylinderGeometry(0.03, 0.03, 1.4, 5), pole, { x: x + 0.3, y: 4.1, z });
    addMesh(g, new THREE.BoxGeometry(0.03, 0.4, 0.7), toon('#ffc83d'), {
      x: x + 0.3,
      y: 4.55,
      z: z + 0.38,
    });
  }
}

// ------------------------------------------------------------------ the pier

function addPier(g: THREE.Group): void {
  const plank = toon('#a67c52');
  const gap = toon('#6f4f33');
  const pile = toon('#5a3f2c');
  const rail = toon('#f3f0ff');
  for (const r of [PIER, PIER_HEAD]) {
    const w = r.maxX - r.minX;
    const d = r.maxZ - r.minZ;
    addMesh(g, new THREE.BoxGeometry(w, 0.3, d), plank, {
      x: (r.minX + r.maxX) / 2,
      y: r === PIER ? -0.14 : -0.135,
      z: (r.minZ + r.maxZ) / 2,
    });
    for (let x = r.minX + 0.8; x < r.maxX; x += 0.8)
      patch(g, { ...r, minX: x - 0.03, maxX: x + 0.03 }, gap, 0.022);
    for (let x = r.minX + 1; x < r.maxX; x += 6)
      for (const z of [r.minZ + 0.6, r.maxZ - 0.6])
        addMesh(g, new THREE.CylinderGeometry(0.28, 0.32, 3, 8), pile, { x, y: -1.7, z });
  }
  /** A white railing from a to b, along x or z. */
  const railing = (ax: number, az: number, bx: number, bz: number) => {
    const long = Math.hypot(bx - ax, bz - az);
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
    for (const y of [0.5, 1.05])
      addMesh(
        g,
        alongX ? new THREE.BoxGeometry(long, 0.08, 0.08) : new THREE.BoxGeometry(0.08, 0.08, long),
        rail,
        { x: (ax + bx) / 2, y, z: (az + bz) / 2 },
      );
    const n = Math.round(long / 2);
    for (let i = 0; i <= n; i++)
      addMesh(g, new THREE.BoxGeometry(0.1, 1.1, 0.1), rail, {
        x: ax + ((bx - ax) * i) / n,
        y: 0.55,
        z: az + ((bz - az) * i) / n,
      });
  };
  const { minX, maxX, minZ, maxZ } = PIER_HEAD;
  for (const z of [PIER.minZ, PIER.maxZ]) railing(maxX, z, SHORE_X + 4, z);
  railing(minX, minZ, maxX, minZ);
  railing(minX, maxZ, maxX, maxZ);
  railing(minX, minZ, minX, maxZ);
  railing(maxX, minZ, maxX, PIER.minZ);
  railing(maxX, PIER.maxZ, maxX, maxZ);
  // Strings of bulbs over the way out, from post to post.
  const bulb = noOutline(new THREE.MeshBasicMaterial({ color: '#ffe9b0' }));
  const post = toon('#2a1838');
  const ball = new THREE.SphereGeometry(0.09, 6, 4);
  for (const z of [PIER.minZ + 0.25, PIER.maxZ - 0.25])
    for (let x = maxX + 2; x < SHORE_X; x += 12) {
      addMesh(g, new THREE.CylinderGeometry(0.07, 0.09, 4.2, 6), post, { x, y: 2.1, z });
      if (x + 12 >= SHORE_X) continue;
      for (let k = 0; k <= 12; k++)
        addMesh(g, ball, bulb, {
          x: x + k,
          y: 4.1 - Math.sin((k / 12) * Math.PI) * 0.9,
          z,
        }).castShadow = false;
    }
  // The arch over the way on, readable from Beach Drive.
  const at = BEACH.minX + 8;
  const mid = (PIER.minZ + PIER.maxZ) / 2;
  for (const z of [PIER.minZ, PIER.maxZ])
    addMesh(g, new THREE.BoxGeometry(0.5, 6.4, 0.5), toon('#3cc6c0'), { x: at, y: 3.2, z });
  addMesh(g, new THREE.BoxGeometry(0.3, 2, 10.6), post, { x: at, y: 6, z: mid });
  const sign = board('🎡 CHIP PIER', '#1f4f7a', 1024, 180);
  for (const s of [1, -1])
    addMesh(
      g,
      new THREE.PlaneGeometry(10, 1.76),
      noOutline(new THREE.MeshBasicMaterial({ map: sign })),
      { x: at + s * 0.17, y: 6, z: mid },
    ).rotation.y = (s * Math.PI) / 2;
  // Stalls either side of the wheel.
  for (const [z, awning, text] of [
    [PIER_HEAD.minZ + 2.4, '#e8414b', 'ICE CREAM'],
    [PIER_HEAD.maxZ - 2.4, '#4b8bff', 'RING TOSS'],
  ] as const) {
    const side = z < mid ? 1 : -1;
    const x = PIER_HEAD.maxX - 5;
    addMesh(g, new THREE.BoxGeometry(4.4, 2.6, 2), toon('#fff1d6'), { x, y: 1.3, z });
    addMesh(g, new THREE.BoxGeometry(3.4, 1.1, 0.1), toon('#3a2850'), {
      x,
      y: 1.75,
      z: z + side * 1.01,
    });
    const top = addMesh(g, new THREE.BoxGeometry(4.8, 0.12, 1.5), toon(awning), {
      x,
      y: 2.75,
      z: z + side * 1.4,
    });
    top.rotation.x = side * 0.3;
    addMesh(
      g,
      new THREE.PlaneGeometry(4, 0.8),
      noOutline(new THREE.MeshBasicMaterial({ map: board(text, awning, 512, 102) })),
      { x, y: 3.35, z: z + side * 0.95 },
    ).rotation.y = side > 0 ? 0 : Math.PI;
  }
}

/** Words on a painted board with a gold edge. */
function board(text: string, color: string, w: number, h: number): THREE.CanvasTexture {
  return canvasTexture(w, h, (c) => {
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = PALETTE.gold;
    c.lineWidth = h * 0.07;
    c.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h * 0.88);
    c.font = `900 ${h * 0.56}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.cream;
    c.fillText(text, w / 2, h * 0.53, w * 0.9);
  });
}

/** The big wheel, face on to the beach, with its cabins always hanging level. */
class BigWheel {
  readonly root = new THREE.Group();
  private readonly turning = new THREE.Group();
  private readonly cabins: THREE.InstancedMesh[] = [];
  private readonly count = 12;
  private readonly m = new THREE.Matrix4();

  constructor() {
    const { x, z, r } = BIG_WHEEL;
    const hub = r + 1.7;
    this.root.position.set(x, 0, z);
    const white = toon('#f3f0ff');
    const stand = new THREE.Group();
    // Two pairs of legs up to the hub, in line with what's solid at its foot.
    for (const sx of [-1.5, 1.5])
      for (const sz of [-4, 4]) {
        const leg = addMesh(
          stand,
          new THREE.CylinderGeometry(0.16, 0.24, Math.hypot(hub, sz), 8),
          white,
          { x: sx, y: hub / 2, z: sz / 2 },
        );
        leg.rotation.x = -Math.atan2(sz, hub);
      }
    const axle = addMesh(stand, new THREE.CylinderGeometry(0.4, 0.4, 3.6, 12), toon('#e8414b'), {
      y: hub,
    });
    axle.rotation.z = Math.PI / 2;
    addMesh(stand, new THREE.BoxGeometry(4.2, 0.5, 8.6), toon('#4b6fd0'), { y: 0.25 });
    mergeStatic(stand);
    this.root.add(stand);

    this.turning.position.y = hub;
    const lamp = noOutline(new THREE.MeshBasicMaterial({ color: '#ffe27a' }));
    for (const sx of [-0.9, 0.9]) {
      const rim = addMesh(this.turning, new THREE.TorusGeometry(r, 0.11, 6, 48), white, { x: sx });
      rim.rotation.y = Math.PI / 2;
      for (let i = 0; i < this.count; i++) {
        const a = (i / this.count) * Math.PI * 2;
        const spoke = addMesh(this.turning, new THREE.BoxGeometry(0.1, r, 0.1), white, {
          x: sx,
          y: (Math.cos(a) * r) / 2,
          z: (Math.sin(a) * r) / 2,
        });
        spoke.rotation.x = a;
        for (const k of [0, 1 / 3, 2 / 3]) {
          const b = a + (k / this.count) * Math.PI * 2;
          addMesh(this.turning, new THREE.SphereGeometry(0.15, 6, 4), lamp, {
            x: sx * 1.12,
            y: Math.cos(b) * r,
            z: Math.sin(b) * r,
          }).castShadow = false;
        }
      }
    }
    mergeStatic(this.turning);
    this.root.add(this.turning);

    for (const [geometry, painted] of [
      [new THREE.BoxGeometry(1.3, 0.8, 1.7).translate(0, -1.5, 0), true],
      [new THREE.ConeGeometry(1.25, 0.6, 8).translate(0, -0.15, 0), true],
      [new THREE.BoxGeometry(0.08, 1.1, 1.5).translate(0, -0.75, 0), false],
    ] as const) {
      const mesh = new THREE.InstancedMesh(geometry, toon('#ffffff'), this.count);
      mesh.castShadow = true;
      // (They move about inside it: always drawn if the wheel is.)
      mesh.frustumCulled = false;
      if (painted)
        for (let i = 0; i < this.count; i++)
          mesh.setColorAt(i, new THREE.Color(SHADES[i % SHADES.length]!));
      this.cabins.push(mesh);
      this.root.add(mesh);
    }
    this.root.traverse((o) => (o.userData.dynamic = true));
    this.update(0);
  }

  update(now: number): void {
    // Once round every minute and a half.
    const turn = ((now % 90_000) / 90_000) * Math.PI * 2;
    this.turning.rotation.x = turn;
    const { r } = BIG_WHEEL;
    for (let i = 0; i < this.count; i++) {
      const a = (i / this.count) * Math.PI * 2 + turn;
      this.m.makeTranslation(0, r + 1.7 + Math.cos(a) * r, Math.sin(a) * r);
      for (const c of this.cabins) c.setMatrixAt(i, this.m);
    }
    for (const c of this.cabins) c.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ the freight yard

const LINERS = ['#b5483a', '#2f6f9f', '#cf9433', '#3f7f58', '#6b5a86', '#8d959e'];

function addYard(g: THREE.Group): void {
  const ground = finish(toon('#4a4754'), 'road');
  patch(g, { ...FREIGHT_YARD, minX: FREIGHT_YARD.minX - 1 }, ground, 0.003);
  for (const r of FREIGHT_GATES) patch(g, r, ground, 0.0045);
  const random = seeded(90);
  const { long, wide, high } = CONTAINER;
  const door = finish(toon('#c9ccd2'), 'metal');
  for (const c of CONTAINERS)
    for (let level = 0; level < c.high; level++) {
      const paint = finish(toon(LINERS[Math.floor(random() * LINERS.length)]!), 'metal');
      const y = level * high;
      const { x, z } = c;
      addMesh(g, new THREE.BoxGeometry(long, high - 0.06, wide), paint, {
        x,
        y: y + high / 2,
        z,
      }).userData.blocker = true;
      // Ribs down both sides.
      for (let k = -long / 2 + 0.4; k < long / 2; k += 0.62)
        addMesh(g, new THREE.BoxGeometry(0.28, high - 0.4, wide + 0.1), paint, {
          x: x + k,
          y: y + high / 2,
          z,
        });
      // Its doors, at one end: the bars that lock them.
      const end = random() < 0.5 ? -1 : 1;
      for (const dz of [-0.8, -0.35, 0.35, 0.8])
        addMesh(g, new THREE.BoxGeometry(0.06, high - 0.4, 0.06), door, {
          x: x + end * (long / 2 + 0.03),
          y: y + high / 2,
          z: z + dz,
        });
    }
  // Chain-link all round, but for the gates.
  const post = toon('#8c93a3');
  const chain = noOutline(
    toon('#aab2c2', { transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
  );
  const fence = (ax: number, az: number, bx: number, bz: number) => {
    const span = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(span / 4));
    for (let i = 0; i <= n; i++)
      addMesh(g, new THREE.CylinderGeometry(0.07, 0.07, 2.8, 6), post, {
        x: ax + ((bx - ax) * i) / n,
        y: 1.4,
        z: az + ((bz - az) * i) / n,
      });
    const net = addMesh(g, new THREE.PlaneGeometry(span, 2.7), chain, {
      x: (ax + bx) / 2,
      y: 1.4,
      z: (az + bz) / 2,
    });
    net.rotation.y = Math.abs(bz - az) > 0.1 ? Math.PI / 2 : 0;
    net.castShadow = false;
  };
  const { minX, maxX, minZ, maxZ } = FREIGHT_YARD;
  const [first, second, side] = FREIGHT_GATES as [Rect, Rect, Rect];
  const [west, south, north] = [minX - 0.3, minZ - 0.3, maxZ + 0.3];
  fence(west, south, first.minX, south);
  fence(first.maxX, south, second.minX, south);
  fence(second.maxX, south, maxX + 0.3, south);
  fence(west, north, maxX + 0.3, north);
  fence(west, south, west, north);
  fence(maxX + 0.3, south, maxX + 0.3, side.minZ);
  fence(maxX + 0.3, side.maxZ, maxX + 0.3, north);
  // Its name over the gates on Main Street.
  const sign = board('📦 CHIP FREIGHT', '#2a3f5a', 1024, 180);
  for (const gate of [first, second]) {
    const x = (gate.minX + gate.maxX) / 2;
    for (const px of [gate.minX - 0.3, gate.maxX + 0.3])
      addMesh(g, new THREE.BoxGeometry(0.4, 6.4, 0.4), toon('#ffb02e'), {
        x: px,
        y: 3.2,
        z: south,
      });
    addMesh(g, new THREE.BoxGeometry(8, 1.6, 0.2), toon('#2a1838'), { x, y: 5.7, z: south });
    for (const s of [1, -1])
      addMesh(
        g,
        new THREE.PlaneGeometry(7.8, 1.37),
        noOutline(new THREE.MeshBasicMaterial({ map: sign })),
        { x, y: 5.7, z: south + s * 0.12 },
      ).rotation.y = s > 0 ? 0 : Math.PI;
  }
}

const FIRMS = ['ACORN & SONS', 'BIG PAW MOVERS', 'COLD NOSE FISH', 'NUTS IN BULK', 'TAIL LIGHT CO'];
const firmSigns = new Map<string, THREE.Material>();
function firmSign(i: number): THREE.Material {
  const name = FIRMS[i % FIRMS.length]!;
  const made =
    firmSigns.get(name) ??
    noOutline(new THREE.MeshBasicMaterial({ map: board(name, '#23303f', 1024, 150) }));
  firmSigns.set(name, made);
  return made;
}

/** A warehouse: ribbed metal walls, loading doors along the front, and skylights on top. */
function addWarehouse(g: THREE.Group, w: Warehouse, i: number): void {
  const b = new THREE.Group();
  b.position.set((w.minX + w.maxX) / 2, 0, (w.minZ + w.maxZ) / 2);
  b.rotation.y = w.rotY;
  g.add(b);
  const turned = Math.abs(Math.sin(w.rotY)) > 0.5;
  const [wide, deep] = turned
    ? [w.maxZ - w.minZ, w.maxX - w.minX]
    : [w.maxX - w.minX, w.maxZ - w.minZ];
  const wall = finish(toon(w.color), 'metal');
  const trim = toon('#2f2b38');
  const brick = finish(toon('#8d7f78'), 'brick');
  const front = deep / 2;
  const h = w.height;
  addMesh(b, new THREE.BoxGeometry(wide, h, deep), wall, { y: h / 2 }).userData.blocker = true;
  addMesh(b, new THREE.BoxGeometry(wide + 0.14, 1.1, deep + 0.14), brick, { y: 0.55 });
  for (let k = -wide / 2 + 0.5; k < wide / 2; k += 1)
    addMesh(b, new THREE.BoxGeometry(0.22, h - 1.1, deep + 0.16), wall, {
      x: k,
      y: (h + 1.1) / 2,
    });
  for (let k = -deep / 2 + 0.5; k < deep / 2; k += 1)
    addMesh(b, new THREE.BoxGeometry(wide + 0.16, h - 1.1, 0.22), wall, {
      y: (h + 1.1) / 2,
      z: k,
    });
  // The roof's edge (what's flat on top is level with the walls: see roofs.ts).
  for (const s of [-1, 1]) {
    addMesh(b, new THREE.BoxGeometry(wide + 0.5, 0.4, 0.25), trim, { y: h, z: s * (front + 0.12) });
    addMesh(b, new THREE.BoxGeometry(0.25, 0.4, deep + 0.4), trim, {
      x: s * (wide / 2 + 0.12),
      y: h,
    });
  }
  const top = addMesh(
    b,
    new THREE.PlaneGeometry(wide, deep),
    noOutline(finish(toon('#5b5866'), 'felt')),
    { y: h + 0.012 },
  );
  top.rotation.x = -Math.PI / 2;
  for (const x of [-wide / 4, wide / 4]) {
    const light = addMesh(
      b,
      new THREE.PlaneGeometry(wide / 5, deep * 0.6),
      noOutline(toon('#a9c4d2')),
      { x, y: h + 0.03 },
    );
    light.rotation.x = -Math.PI / 2;
  }
  // The loading doors: roll-up shutters, one of them half open, with bumpers either side.
  const doors = 4;
  const step = (wide - 3) / doors;
  const slat = toon('#7d8390');
  for (let d = 0; d < doors; d++) {
    const x = -wide / 2 + 1.5 + step * (d + 0.5);
    const open = d === i % doors;
    addMesh(b, new THREE.BoxGeometry(4.2, 4.2, 0.1), trim, { x, y: 2.1, z: front + 0.1 });
    const [from, to] = [open ? 2.2 : 0.1, 4];
    for (let y = from; y < to; y += 0.36)
      addMesh(b, new THREE.BoxGeometry(3.8, 0.32, 0.1), slat, { x, y: y + 0.16, z: front + 0.18 });
    for (const s of [-1, 1])
      addMesh(b, new THREE.BoxGeometry(0.3, 1, 0.3), toon('#ffc83d'), {
        x: x + s * 2.25,
        y: 0.5,
        z: front + 0.2,
      });
    addMesh(b, new THREE.BoxGeometry(4.4, 0.14, 0.9), trim, { x, y: 4.4, z: front + 0.45 });
  }
  addMesh(b, new THREE.PlaneGeometry(11, 1.6), firmSign(i), { y: h - 1.1, z: front + 0.2 });
}

/** Trees along the strip between the speedway's fence and Freight Road. */
function addVerge(g: THREE.Group): void {
  const leaf = finish(toon('#3f9f5e'), 'hidden');
  const bark = finish(toon(PALETTE.woodDark), 'hidden');
  for (let i = 0; i < 13; i++) {
    const x = SPEEDWAY.maxX + 6 + (i % 2) * 5;
    const z = 92 + i * 10.6;
    plant(
      addMesh(g, new THREE.CylinderGeometry(0.28, 0.4, 2.8, 8), bark, { x, y: 1.4, z }),
      'tree',
      1.4,
    );
    addMesh(g, new THREE.IcosahedronGeometry(2, 1), leaf, { x, y: 4, z });
  }
}
