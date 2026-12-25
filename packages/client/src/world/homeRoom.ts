/**
 * The inside of a player's home: the living room with their furniture, the way through, and the
 * garage with their cars in it. It's one room, moved to wherever the home you're in stands
 * (see homeOrigin) and redone as it changes. The same materials do for both looks.
 */
import {
  HOME_BAYS,
  HOME_CEILING,
  HOME_DOOR,
  HOME_GARAGE,
  HOME_GARAGE_DOOR,
  HOME_PASSAGE,
  HOME_ROOM,
  HOME_WALL_GAP,
  furniture,
  homeOrigin,
  type FurnitureId,
  type HomeFloor,
  type HomeView,
  type PlacedItem,
  type OwnedCar,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { Kit, plainStuffs, type Stuff } from '../style/kit';
import { plain } from '../style/realMaterials';
import { canvasTexture, noOutline } from '../style/toon';
import { buildCarMesh, glowColor, lookKey } from './carFleet';
import { drawFurniture } from './furniture';
import { HIDDEN_LAYER, dressCar, type CarDress } from './realCars';

const G = HOME_WALL_GAP;
/** The insides of the walls. */
const LIVING = {
  minX: HOME_ROOM.minX - G,
  maxX: HOME_ROOM.maxX + G,
  minZ: HOME_ROOM.minZ - G,
  maxZ: HOME_ROOM.maxZ + G,
};
const GARAGE = {
  minX: HOME_GARAGE.minX - G,
  maxX: HOME_GARAGE.maxX + G,
  minZ: HOME_GARAGE.minZ - G,
  maxZ: HOME_GARAGE.maxZ + G,
};
const PASSAGE_HALF = HOME_PASSAGE.maxZ + G;
const PASSAGE_HIGH = 3;
/** The living room's two ceiling lights: this far either side of the middle. */
const LAMP_X = 4.2;
/** Where the camera can go, room by room. */
export const HOME_BOXES = [
  LIVING,
  GARAGE,
  { minX: LIVING.maxX - 0.5, maxX: GARAGE.minX + 0.5, minZ: -PASSAGE_HALF, maxZ: PASSAGE_HALF },
];

const FLOORS: Record<HomeFloor, { tile: number; rough: number; draw: Draw }> = {
  oak: { tile: 2, rough: 0.5, draw: boards('#c4905a') },
  walnut: { tile: 2, rough: 0.45, draw: boards('#7a4c30') },
  tile: {
    tile: 1.6,
    rough: 0.25,
    draw(c, w, h) {
      for (let i = 0; i < 2; i++)
        for (let j = 0; j < 2; j++) {
          c.fillStyle = (i + j) % 2 ? '#e9e4da' : '#8fa6a8';
          c.fillRect((i * w) / 2, (j * h) / 2, w / 2, h / 2);
          c.strokeStyle = 'rgba(70, 70, 80, 0.45)';
          c.lineWidth = 3;
          c.strokeRect((i * w) / 2, (j * h) / 2, w / 2, h / 2);
        }
    },
  },
  'carpet-red': { tile: 1.2, rough: 1, draw: carpet('#a8424c') },
  'carpet-blue': { tile: 1.2, rough: 1, draw: carpet('#4a679c') },
};
type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;

function boards(color: string): Draw {
  return (c, w, h) => {
    const base = new THREE.Color(color);
    for (let i = 0; i < 8; i++) {
      const y = (i * h) / 8;
      const joint = ((i * 5) % 8) / 8;
      for (const [from, to, n] of [
        [0, joint, 0],
        [joint, 1, 1],
      ] as const) {
        const shade = 0.86 + ((i * 37 + n * 53) % 28) / 100;
        c.fillStyle = `#${base.clone().multiplyScalar(shade).getHexString()}`;
        c.fillRect(from * w, y, (to - from) * w, h / 8);
        // The grain.
        c.fillStyle = 'rgba(50, 25, 8, 0.07)';
        for (let g = 0; g < 5; g++)
          c.fillRect(
            from * w,
            y + 4 + ((g * 11 + i * 7) % 26) * (h / 8 / 30),
            (to - from) * w,
            1.5,
          );
      }
      c.fillStyle = 'rgba(40, 20, 8, 0.45)';
      c.fillRect(0, y, w, 1.5);
      if (joint) c.fillRect(joint * w, y, 1.5, h / 8);
    }
  };
}
function carpet(color: string): Draw {
  return (c, w, h) => {
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      c.fillStyle = i % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
      c.fillRect((i * 97.3) % w, (i * 57.7) % h, 2, 2);
    }
  };
}

/** A flat rectangle of wall or floor, its texture measured in meters. */
function pane(w: number, h: number, tile: number): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / tile, (uv.getY(i) * h) / tile);
  return g;
}

export class HomeRoom {
  readonly group = new THREE.Group();
  /** Its lamps, for the realistic look's lights to stand in for (hidden: they light nothing here). */
  readonly lamps: THREE.PointLight[] = [];
  /** Keeps the camera under it. */
  readonly ceiling: THREE.Mesh;
  private readonly stuffs = plainStuffs();
  private readonly walls = plain('#ffffff', 0.92);
  private readonly floor = plain('#ffffff', 0.5);
  private readonly furniture = new THREE.Group();
  private readonly garage = new THREE.Group();
  private readonly cars: Array<{
    key: string;
    root: THREE.Object3D;
    dress: CarDress;
    /** Its underglow, if that's the kind that keeps changing. */
    rainbow: THREE.MeshBasicMaterial[];
  }> = [];
  private readonly fish: Array<{ mesh: THREE.Mesh; at: THREE.Matrix4; n: number }> = [];
  private readonly fishShape: THREE.BufferGeometry;
  private readonly fishSkins = ['#ff8a3d', '#ffd84d', '#ff5f7a'].map((c) => plain(c, 0.4));
  private readonly water = noOutline(
    new THREE.MeshBasicMaterial({
      color: '#7fd0ff',
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    }),
  );
  /** The tank that was just fed, and when. */
  private fed: { at: THREE.Matrix4; since: number | null } | null = null;
  private readonly flakes = Array.from(
    { length: 9 },
    () => new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 4), plain('#c9713a', 0.8)),
  );
  private shown = { wall: '', floor: '', items: '' };
  private real = false;

  /** `screen` is what's on the TV. */
  constructor(private readonly screen: THREE.Material) {
    this.group.name = 'home';
    this.group.visible = false;
    this.group.add(this.furniture, this.garage, ...this.flakes);
    const body = new THREE.SphereGeometry(0.07, 12, 8).scale(1.4, 0.9, 0.45);
    const tail = new THREE.ConeGeometry(0.055, 0.09, 8)
      .rotateZ(-Math.PI / 2)
      .translate(-0.12, 0, 0);
    const kit = new Kit().add('matte', body, '#ffffff').add('matte', tail, '#ffffff');
    const holder = new THREE.Group();
    kit.build(holder, this.stuffs);
    this.fishShape = (holder.children[0] as THREE.Mesh).geometry;
    this.ceiling = this.buildShell();
    // Over the living room, and two along the garage.
    for (const [x, strength] of [
      [-LAMP_X, 62],
      [LAMP_X, 62],
      [HOME_GARAGE.minX + 4.6, 48],
      [HOME_GARAGE.minX + 14.6, 48],
    ] as const) {
      const lamp = new THREE.PointLight('#ffe6c2', strength, 20, 1.4);
      lamp.position.set(x, HOME_CEILING - 0.35, 0);
      lamp.layers.set(HIDDEN_LAYER);
      this.lamps.push(lamp);
      this.group.add(lamp);
    }
  }

  private buildShell(): THREE.Mesh {
    const { group } = this;
    const flat = (g: THREE.BufferGeometry, m: THREE.Material, at: THREE.Vector3Like, turn = 0) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.copy(at);
      mesh.rotation.y = turn;
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    const kit = new Kit();
    const grey = plain('#c9ccd3', 0.9);
    const high = HOME_CEILING;
    /** A wall between two points, with the room on its left walking from a to b. */
    const wall = (
      m: THREE.Material,
      a: [number, number],
      b: [number, number],
      from = 0,
      to = high,
    ) => {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const mid = new THREE.Vector3((a[0] + b[0]) / 2, (from + to) / 2, (a[1] + b[1]) / 2);
      flat(pane(long, to - from, 1), m, mid, Math.atan2(-(b[1] - a[1]), b[0] - a[0]));
    };
    const L = LIVING;
    const R = GARAGE;
    const P = PASSAGE_HALF;
    for (const [r, m] of [
      [L, this.walls],
      [R, grey],
    ] as const) {
      wall(m, [r.minX, r.minZ], [r.maxX, r.minZ]);
      wall(m, [r.maxX, r.maxZ], [r.minX, r.maxZ]);
    }
    wall(this.walls, [L.minX, L.maxZ], [L.minX, L.minZ]);
    wall(grey, [R.maxX, R.minZ], [R.maxX, R.maxZ]);
    // The walls the way through goes through.
    wall(this.walls, [L.maxX, L.minZ], [L.maxX, -P]);
    wall(this.walls, [L.maxX, P], [L.maxX, L.maxZ]);
    wall(this.walls, [L.maxX, -P], [L.maxX, P], PASSAGE_HIGH);
    wall(grey, [R.minX, R.maxZ], [R.minX, P]);
    wall(grey, [R.minX, -P], [R.minX, R.minZ]);
    wall(grey, [R.minX, P], [R.minX, -P], PASSAGE_HIGH);
    wall(this.walls, [L.maxX, -P], [R.minX, -P], 0, PASSAGE_HIGH);
    wall(this.walls, [R.minX, P], [L.maxX, P], 0, PASSAGE_HIGH);

    // Floors and ceilings.
    const lay = (
      m: THREE.Material,
      r: { minX: number; maxX: number; minZ: number; maxZ: number },
      y: number,
      up: boolean,
    ) => {
      const mesh = flat(
        pane(r.maxX - r.minX, r.maxZ - r.minZ, 1),
        m,
        new THREE.Vector3((r.minX + r.maxX) / 2, y, (r.minZ + r.maxZ) / 2),
      );
      mesh.rotation.x = up ? -Math.PI / 2 : Math.PI / 2;
      return mesh;
    };
    const way = { minX: L.maxX, maxX: R.minX, minZ: -P, maxZ: P };
    lay(this.floor, L, 0, true);
    lay(this.floor, way, 0, true);
    const concrete = plain('#ffffff', 0.55, 0, {
      map: canvasTexture(
        256,
        256,
        (c, w, h) => {
          c.fillStyle = '#8f9097';
          c.fillRect(0, 0, w, h);
          for (let i = 0; i < 2600; i++) {
            c.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
            const s = 1 + (i % 4);
            c.fillRect((i * 83.1) % w, (i * 47.9) % h, s, s);
          }
          c.fillStyle = 'rgba(40,40,50,0.35)';
          c.fillRect(0, 0, w, 2);
          c.fillRect(0, 0, 2, h);
        },
        [1 / 3, 1 / 3],
      ),
    });
    lay(concrete, R, 0, true);
    // (Glowing a little: the only light from below is the sky's dark purple.)
    const white = plain('#f6f1e8', 0.95, 0, { emissive: '#a3947a' });
    lay(white, way, PASSAGE_HIGH, false);
    const ceiling = lay(white, { ...L, maxX: R.maxX }, high, false);
    ceiling.userData.ceiling = true;

    // Skirting boards, coving, and frames round the way through.
    const trim = '#fbf7ee';
    const run = (x0: number, z0: number, x1: number, z1: number, coving = true) => {
      const w = Math.abs(x1 - x0) || 0.05;
      const d = Math.abs(z1 - z0) || 0.05;
      kit.box('gloss', trim, [w, 0.18, d], [(x0 + x1) / 2, 0.09, (z0 + z1) / 2], 0.012);
      if (coving) kit.box('matte', trim, [w, 0.12, d], [(x0 + x1) / 2, high - 0.06, (z0 + z1) / 2]);
    };
    const e = 0.02;
    run(L.minX, L.minZ + e, L.maxX, L.minZ + e);
    run(L.minX, L.maxZ - e, HOME_DOOR.x - 0.75, L.maxZ - e, false);
    run(HOME_DOOR.x + 0.75, L.maxZ - e, L.maxX, L.maxZ - e, false);
    kit.box('matte', trim, [L.maxX - L.minX, 0.12, 0.05], [0, high - 0.06, L.maxZ - e]);
    kit.box('matte', trim, [0.05, 0.12, P * 2], [L.maxX - e, high - 0.06, 0]);
    run(L.minX + e, L.minZ, L.minX + e, L.maxZ);
    run(L.maxX - e, L.minZ, L.maxX - e, -P);
    run(L.maxX - e, P, L.maxX - e, L.maxZ);
    for (const x of [L.maxX, R.minX]) {
      for (const s of [-1, 1])
        kit.box(
          'gloss',
          trim,
          [0.12, PASSAGE_HIGH, 0.14],
          [x, PASSAGE_HIGH / 2, s * (P - 0.03)],
          0.02,
        );
      kit.box('gloss', trim, [0.12, 0.14, P * 2 + 0.1], [x, PASSAGE_HIGH, 0], 0.02);
    }

    // The front door, with a mat inside it.
    const dz = L.maxZ;
    kit.box('gloss', trim, [1.6, 2.75, 0.1], [HOME_DOOR.x, 1.37, dz - 0.03], 0.02);
    kit.box('wood', '#a03c34', [1.3, 2.55, 0.08], [HOME_DOOR.x, 1.28, dz - 0.09], 0.02);
    for (const [y, h] of [
      [1.85, 1.05],
      [0.65, 0.85],
    ] as const)
      for (const s of [-1, 1])
        kit.box('wood', '#8a302a', [0.46, h, 0.03], [HOME_DOOR.x + s * 0.3, y, dz - 0.14], 0.015);
    kit.add(
      'gloss',
      new THREE.SphereGeometry(0.06, 16, 12).translate(HOME_DOOR.x - 0.54, 1.2, dz - 0.2),
      '#d9a43b',
    );
    kit.box('cloth', '#8a6a42', [1.3, 0.02, 0.7], [HOME_DOOR.x, 0.011, dz - 0.65]);

    // Windows with the evening sky in them, and curtains.
    const sky = noOutline(
      new THREE.MeshBasicMaterial({
        map: canvasTexture(256, 192, (c, w, h) => {
          const g = c.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0, '#6fb4ea');
          g.addColorStop(0.7, '#ffe0b8');
          c.fillStyle = g;
          c.fillRect(0, 0, w, h);
          c.fillStyle = '#5f9a5a';
          for (const [x, r] of [
            [30, 42],
            [85, 30],
            [150, 46],
            [222, 38],
          ] as const) {
            c.beginPath();
            c.arc(x, h, r, 0, Math.PI * 2);
            c.fill();
          }
        }),
      }),
    );
    const window_ = (at: THREE.Matrix4) => {
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.4), sky);
      glass.applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, 0.02).premultiply(at));
      group.add(glass);
      kit.at = at;
      for (const s of [-1, 1]) {
        kit.box('gloss', trim, [0.1, 1.6, 0.1], [s * 0.93, 0, 0.04], 0.02);
        kit.box('gloss', trim, [1.96, 0.1, s < 0 ? 0.2 : 0.1], [0, s * 0.75, 0.05], 0.02);
        // Folds of curtain.
        for (let i = 0; i < 5; i++)
          kit.post(
            'cloth',
            '#d98a6a',
            [0.06, 0.075, 1.95],
            [s * (0.86 + i * 0.09), -0.08, 0.15],
            10,
          );
      }
      kit.box('gloss', trim, [0.05, 1.4, 0.05], [0, 0, 0.04]);
      kit.box('gloss', trim, [1.8, 0.05, 0.05], [0, 0, 0.04]);
      kit.bar('gloss', '#d9a43b', 0.03, [-1.45, 0.93, 0.15], [1.45, 0.93, 0.15]);
      kit.at = null;
    };
    const facing = (x: number, y: number, z: number, turn: number) =>
      new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);
    for (const x of [-4.9, 4.9]) window_(facing(x, 2.6, L.maxZ, Math.PI));
    for (const z of [-2.6, 2.6]) window_(facing(L.minX, 2.6, z, Math.PI / 2));

    // Ceiling lights.
    for (const x of [-LAMP_X, LAMP_X]) {
      kit.post('gloss', '#d9a43b', [0.34, 0.3, 0.06], [x, high - 0.03, 0], 28);
      kit.add(
        'glow',
        new THREE.SphereGeometry(0.28, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)
          .scale(1, 0.6, 1)
          .translate(x, high - 0.06, 0),
        '#ffedc8',
      );
    }
    for (const b of HOME_BAYS.filter((_, i) => i % 2 === 0))
      kit.box('glow', '#f2f6ff', [2.4, 0.05, 0.22], [b.x + 1.6, high - 0.04, 0], 0.02);

    // The garage: a rolling door, a line between each two bays, a workbench of tools.
    const gx = HOME_GARAGE_DOOR.x;
    for (let i = 0; i < 7; i++)
      kit.box(
        'gloss',
        i % 2 ? '#e6e8ee' : '#dadde5',
        [3.6, 0.4, 0.06],
        [gx, 0.22 + i * 0.42, R.maxZ - 0.04],
        0.02,
      );
    for (const s of [-1, 1])
      kit.box('gloss', '#5b5f6c', [0.14, 3.1, 0.12], [gx + s * 1.88, 1.55, R.maxZ - 0.05]);
    kit.box('gloss', '#5b5f6c', [3.9, 0.22, 0.2], [gx, 3.12, R.maxZ - 0.09]);
    for (let i = 0; i <= HOME_BAYS.length; i++)
      kit.box('matte', '#ffd23f', [0.09, 0.008, 5.2], [HOME_GARAGE.minX + i * 3.2, 0.006, -1.7]);
    const stripe = (r: number, z: number) =>
      kit.box('matte', '#d9584a', [r, 0.35, 0.012], [(R.minX + R.maxX) / 2, 1.5, z]);
    stripe(R.maxX - R.minX, R.minZ + 0.012);
    for (let i = 0; i < 4; i++) {
      const x = R.minX + 1 + i * 1;
      kit.box('gloss', '#8b2f2a', [0.94, 0.9, 0.42], [x, 0.45, R.maxZ - 0.22], 0.02);
      for (const y of [0.22, 0.5, 0.76])
        kit.box('gloss', '#c3c8d2', [0.5, 0.03, 0.03], [x, y, R.maxZ - 0.45], 0.01);
    }
    kit.box('wood', '#b07a45', [4.1, 0.07, 0.48], [R.minX + 2.5, 0.94, R.maxZ - 0.24], 0.015);
    kit.box('matte', '#4a4f5c', [3.6, 1.1, 0.03], [R.minX + 2.5, 1.85, R.maxZ - 0.02]);
    for (let i = 0; i < 7; i++) {
      const x = R.minX + 1 + i * 0.5;
      const long = 0.35 + (i % 3) * 0.12;
      kit.box('gloss', '#c3c8d2', [0.05, long, 0.03], [x, 1.95, R.maxZ - 0.06], 0.01);
      kit.box(
        'gloss',
        i % 2 ? '#d9344a' : '#ffb02e',
        [0.07, 0.18, 0.05],
        [x, 1.95 - long / 2, R.maxZ - 0.06],
        0.02,
      );
    }
    // A stack of tires in the far corner.
    for (let i = 0; i < 3; i++)
      kit.add(
        'matte',
        new THREE.TorusGeometry(0.28, 0.12, 12, 28)
          .rotateX(Math.PI / 2)
          .translate(R.maxX - 0.55, 0.13 + i * 0.23, R.maxZ - 0.6),
        '#22212a',
      );
    kit.build(group, this.stuffs);
    return ceiling;
  }

  /** Show a home as it is now (null: nobody's in one). `hide` leaves one thing out (it's in hand). */
  show(view: HomeView | null, hide = -1): void {
    this.group.visible = !!view;
    if (!view) return;
    const o = homeOrigin(view.slot);
    this.group.position.set(o.x, 0, o.z);
    if (this.shown.wall !== view.wall) {
      this.shown.wall = view.wall;
      this.repaint(this.walls, 1, papered(view.wall));
    }
    if (this.shown.floor !== view.floor) {
      this.shown.floor = view.floor;
      const { tile, rough, draw } = FLOORS[view.floor];
      this.repaint(this.floor, tile, draw);
      this.floor.roughness = rough;
    }
    const items = JSON.stringify([view.items, hide]);
    if (this.shown.items !== items) {
      this.shown.items = items;
      this.furnish(view.items.filter((_, i) => i !== hide));
    }
    view.cars.forEach((c, i) => {
      const key = lookKey(c.model, c);
      if (this.cars[i]?.key !== key) this.standCar(i, key, c);
    });
    for (const gone of this.cars.splice(view.cars.length)) this.dropCar(gone);
  }

  private repaint(m: THREE.MeshStandardMaterial, tile: number, draw: Draw): void {
    m.map?.dispose();
    const fresh = !m.map;
    m.map = canvasTexture(512, 512, draw, [1 / tile, 1 / tile]);
    if (fresh) m.needsUpdate = true;
  }

  /** A piece of furniture by itself. */
  model(item: FurnitureId): THREE.Group {
    return furnitureModel(item, this.stuffs, this.screen, this.water);
  }

  private readonly heights = new Map<FurnitureId, number>();
  /** How tall a piece is. */
  high(item: FurnitureId): number {
    let high = this.heights.get(item);
    if (high === undefined) {
      const model = this.model(item);
      high = new THREE.Box3().setFromObject(model).max.y;
      emptied(model);
      this.heights.set(item, high);
    }
    return high;
  }

  private furnish(items: PlacedItem[]): void {
    for (const o of this.furniture.children) {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry !== this.fishShape) mesh.geometry.dispose();
    }
    this.furniture.clear();
    this.fish.length = 0;
    this.fed = null;
    if (!items.length) return;
    const kit = new Kit();
    for (const p of items) {
      const at = placed(p);
      kit.at = at;
      drawFurniture(kit, p.item);
      if (p.item === 'tv') this.fit(tvGlass(), this.screen, at);
      if (p.item === 'aquarium') {
        this.fit(tankWater(), this.water, at);
        this.fishSkins.forEach((skin, n) => {
          const mesh = new THREE.Mesh(this.fishShape, skin);
          this.furniture.add(mesh);
          this.fish.push({ mesh, at, n });
        });
      }
    }
    kit.build(this.furniture, this.stuffs, true);
  }

  /** A pinch of flakes in the tank nearest here (in the room): its fish race up for them. */
  feedFish(x: number, z: number): void {
    const far = (at: THREE.Matrix4) => Math.hypot(at.elements[12] - x, at.elements[14] - z);
    const [first] = [...this.fish].sort((a, b) => far(a.at) - far(b.at));
    this.fed = first ? { at: first.at, since: null } : null;
  }

  private fit(g: THREE.BufferGeometry, m: THREE.Material, at: THREE.Matrix4): void {
    this.furniture.add(new THREE.Mesh(g.applyMatrix4(at), m));
  }

  private standCar(i: number, key: string, car: OwnedCar): void {
    const old = this.cars[i];
    if (old) this.dropCar(old);
    const parts = buildCarMesh(car.model, car.color, car);
    const bay = HOME_BAYS[i]!;
    parts.root.position.set(bay.x, 0, bay.z);
    const dress = dressCar(parts, car.model, car.color, car.rims);
    dress.show(this.real);
    this.garage.add(parts.root);
    const rainbow = car.glow === 'rainbow' ? parts.glow : [];
    this.cars[i] = { key, root: parts.root, dress, rainbow };
  }

  private dropCar(car: { root: THREE.Object3D; dress: CarDress }): void {
    car.dress.dispose();
    this.garage.remove(car.root);
  }

  /** Switch the cars to the realistic look, or back. */
  setReal(on: boolean): void {
    if (on === this.real) return;
    this.real = on;
    for (const c of this.cars) c.dress.show(on);
  }

  update(time: number): void {
    if (!this.group.visible) return;
    for (const c of this.cars) for (const m of c.rainbow) glowColor('rainbow', time, m.color);
    const { fed } = this;
    if (fed) fed.since ??= time;
    const since = fed ? time - fed.since! : FEED_SECONDS;
    if (since >= FEED_SECONDS) this.fed = null;
    // Up they come, and back down once it's eaten.
    const eager = Math.max(0, Math.min(1, since * 1.5, (FEED_SECONDS - since) / 1.5));
    this.flakes.forEach((flake, i) => {
      flake.visible = since < 1.2 + i * 0.55 && since < FEED_SECONDS;
      if (!flake.visible) return;
      const sway = Math.sin(time * 2 + i) * 0.02;
      flake.position
        .set(
          ((i * 0.37) % 1) * 0.5 - 0.25 + sway,
          1.46 - since * 0.03,
          ((i * 0.61) % 1) * 0.3 - 0.15,
        )
        .applyMatrix4(fed!.at);
    });
    for (const { mesh, at, n } of this.fish) {
      const t = time * (0.5 + n * 0.13) + n * 2;
      const up = fed?.at === at ? eager : 0;
      mesh.position.set(
        Math.sin(t) * 0.52 * (1 - up) + Math.sin(time * 4 + n * 2) * 0.2 * up,
        (1 + n * 0.17) * (1 - up) + (1.36 + n * 0.02) * up + Math.sin(t * 2.3) * 0.03,
        0.02 + n * 0.05,
      );
      // Nose the way it's swimming.
      mesh.rotation.set(0, Math.cos(t) > 0 ? 0 : Math.PI, 0);
      mesh.updateMatrix();
      mesh.matrix.premultiply(at).decompose(mesh.position, mesh.quaternion, mesh.scale);
    }
  }
}

/** How long the fish take over a meal. */
const FEED_SECONDS = 7;

const papered =
  (color: string): Draw =>
  (c, w, h) => {
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255, 255, 255, 0.13)';
    for (let i = 0; i < 4; i++) c.fillRect((i * w) / 4, 0, w / 8, h);
  };

/** The TV's picture, and the water in the fish tank: the parts with stuffs of their own. */
const tvGlass = () => new THREE.PlaneGeometry(1.76, 0.99).translate(0, 1.16, 0.045);
const tankWater = () => new THREE.BoxGeometry(1.5, 0.8, 0.54).translate(0, 1.1, 0);

/** Where a placed thing goes. */
const placed = (p: PlacedItem) =>
  new THREE.Matrix4().makeRotationY((p.turn * Math.PI) / 2).setPosition(p.x, 0, p.z);

/** A piece of furniture by itself, as it looks in the room (but no fish). */
export function furnitureModel(
  item: FurnitureId,
  stuffs: Record<Stuff, THREE.Material>,
  screen: THREE.Material,
  water: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const kit = new Kit();
  drawFurniture(kit, item);
  kit.build(group, stuffs, true);
  const fit = (g: THREE.BufferGeometry, m: THREE.Material) => group.add(new THREE.Mesh(g, m));
  if (item === 'tv') fit(tvGlass(), screen);
  if (item === 'aquarium') fit(tankWater(), water);
  return group;
}

const emptied = (group: THREE.Object3D) => {
  group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  group.clear();
};

/** One see-through color for every stuff. */
const allOne = (skin: THREE.Material) =>
  Object.fromEntries(
    ['matte', 'gloss', 'cloth', 'leather', 'metal', 'wood', 'glow', 'goods'].map((s) => [s, skin]),
  ) as unknown as Record<Stuff, THREE.Material>;
const seeThrough = (color: string, opacity: number) =>
  noOutline(
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
const CAN = '#6dff9a';
const CANT = '#ff5f6a';

/**
 * The thing in your hands, just as it'll look, over the patch of floor it would cover: green
 * where it can stand; red (and the thing itself reddened) where it can't.
 */
export class Ghost {
  readonly group = new THREE.Group();
  private readonly model = new THREE.Group();
  private readonly redness = new THREE.Group();
  private readonly red = seeThrough(CANT, 0.5);
  private readonly pad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), seeThrough(CAN, 0.4));
  private item: FurnitureId | null = null;

  constructor(private readonly room: HomeRoom) {
    this.pad.rotation.x = -Math.PI / 2;
    this.pad.position.y = 0.035;
    this.group.add(this.model, this.redness, this.pad);
  }

  show(p: PlacedItem | null, slot = 0, ok = true): void {
    this.group.visible = !!p;
    if (!p) return;
    if (this.item !== p.item) {
      this.item = p.item;
      emptied(this.model);
      emptied(this.redness);
      this.model.add(this.room.model(p.item));
      const kit = new Kit();
      drawFurniture(kit, p.item);
      kit.build(this.redness, allOne(this.red));
      const { w, d } = furniture(p.item);
      this.pad.scale.set(w + 0.2, d + 0.2, 1);
    }
    stand(this.group, p, slot);
    this.redness.visible = !ok;
    this.pad.material.color.set(ok ? CAN : CANT);
  }
}

/** The thing the crosshair is on: it glows, in a bright frame. */
export class Highlight {
  readonly group = new THREE.Group();
  private readonly glow = new THREE.Group();
  private readonly skin = seeThrough('#ffe27a', 0.35);
  private readonly frame = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)),
    noOutline(new THREE.LineBasicMaterial({ color: '#ffd84d' })),
  );
  private item: FurnitureId | null = null;

  constructor(private readonly room: HomeRoom) {
    this.group.add(this.glow, this.frame);
    this.group.visible = false;
  }

  show(p: PlacedItem | null, slot = 0): void {
    this.group.visible = !!p;
    if (!p) return;
    if (this.item !== p.item) {
      this.item = p.item;
      emptied(this.glow);
      const kit = new Kit();
      drawFurniture(kit, p.item);
      kit.build(this.glow, allOne(this.skin));
      const { w, d } = furniture(p.item);
      this.frame.scale.set(w + 0.06, this.room.high(p.item) + 0.04, d + 0.06);
    }
    stand(this.group, p, slot);
  }

  update(time: number): void {
    if (this.group.visible) this.skin.opacity = 0.3 + 0.12 * Math.sin(time * 5);
  }
}

function stand(group: THREE.Object3D, p: PlacedItem, slot: number): void {
  const o = homeOrigin(slot);
  group.position.set(o.x + p.x, 0, o.z + p.z);
  group.rotation.y = (p.turn * Math.PI) / 2;
}
