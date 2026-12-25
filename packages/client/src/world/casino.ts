/**
 * Builds the 3D casino from an AreaLayout.
 *
 * The room is sized from the layout bounds and every table is placed from the
 * layout's table list, so the server's view of the world and what players
 * see always match. Add a table to the layout and it appears here.
 */
import {
  LOUNGE_X,
  DOWNS_DOOR,
  floorHeight,
  levelOf,
  openingsIn,
  type AreaLayout,
  type OnLevel,
  type Rect,
  type TableLayout,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { backWallOf, buildSportsbook, type SportsbookCounter } from './sportsbookCounter';
import { finish, plant } from '../style/finish';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';
import { ShadowFollow, trimShadows } from '../style/detail';
import { buildBar, type BarModel } from './bar';
import { buildCashier, type CashierModel } from './cashier';
import { Dealer } from './dealers';
import { buildCouch, buildTv, couchGroups } from './lounge';
import { MarqueeBulbs, buildOutside, type OutsideScene } from './outside';
import { TvNetwork } from './tvChannel';
import { addSideWall, buildWing } from './wing';
import { buildFoodCourt, type FoodCourtModel } from './foodCourt';
import { casinoWallpaper, facadeTexture, wallMaterials } from './wallpaper';
import { buildTable, type TableModel } from './tables';
import { addChandelier } from './chandelier';
import { addStairs, addUpperFloor, UPPER_WALL_HEIGHT } from './upstairs';

export interface CasinoScene {
  root: THREE.Group;
  /** Solid meshes the camera should not pass through. */
  cameraBlockers: THREE.Object3D[];
  tables: Map<string, TableModel>;
  /** Floating name signs of the big tables, by table id. */
  labels: Map<string, THREE.Object3D>;
  /** The cashier cage, if this area has one. */
  cashier: CashierModel | null;
  /** The bar, if this area has one. */
  bar: BarModel | null;
  /** The sportsbook counter and its odds board, if this area has one. */
  sportsbook: SportsbookCounter | null;
  /** The dealer at each table that has one, by table id. */
  dealers: Map<string, Dealer>;
  /** The TVs, and what each one is showing. */
  tvs: TvNetwork;
  /** The food court's stalls and cooks, if this area has one. */
  food: FoodCourtModel | null;
  /** The front of the building and the street, if this area has a way out. */
  outside: OutsideScene | null;
  /**
   * Light the floor you're on. Every floor is always there (with ceilings
   * between them); only the lamps of the floor you're on are lit, since
   * lighting every floor at once costs frame rate.
   */
  setViewLevel(level: number): void;
  /** Keep the sun's shadows round you (the focus), where they can be seen. */
  followShadow(focus: { x: number; y: number; z: number }): void;
  /** The sun and the sky's glow (their colors and strength can be changed). */
  sun: THREE.DirectionalLight;
  skyGlow: THREE.HemisphereLight;
  /** Move the sun: `toward` points at it. */
  aimSun(toward: THREE.Vector3): void;
  update(time: number, dt: number): void;
}

const WALL_HEIGHT = 9.5;

const inRect = (r: Rect, x: number, z: number) =>
  x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;

export function buildCasino(layout: AreaLayout): CasinoScene {
  const root = new THREE.Group();
  root.name = layout.id;
  const cameraBlockers: THREE.Object3D[] = [];

  const { sun, skyGlow } = addLights(root);
  const shadow = new ShadowFollow(sun);
  // One group per floor, raised to its height. Everything on a floor goes in its group.
  const floors = new Map<number, THREE.Group>();
  for (const floor of layout.floors.length ? layout.floors : [{ level: 0, y: 0 }]) {
    const g = new THREE.Group();
    g.name = `floor-${floor.level}`;
    g.position.y = floor.y;
    root.add(g);
    floors.set(floor.level, g);
  }
  const ground = floors.get(0)!;
  const on = (thing: OnLevel) => floors.get(levelOf(thing)) ?? ground;
  /** How high a hanging lamp's cord reaches on a floor. */
  // A thing's ceiling; under an opening in the floor above, that floor's own ceiling.
  const ceiling = (thing: OnLevel & { x: number; z: number }) => {
    const level = levelOf(thing);
    const above = layout.floors.find((f) => f.level === level + 1);
    const open = above && openingsIn(layout, above.level).some((r) => inRect(r, thing.x, thing.z));
    if (open) return above.y - floorHeight(layout, level) + UPPER_WALL_HEIGHT;
    return level === 0 ? WALL_HEIGHT : UPPER_WALL_HEIGHT;
  };

  // Bulbs chasing round the big sign on the back wall.
  const signBulbs = new MarqueeBulbs();
  cameraBlockers.push(...addRoom(ground, layout, signBulbs));
  for (const floor of layout.floors.filter((f) => f.level > 0))
    cameraBlockers.push(...addUpperFloor(floors.get(floor.level)!, layout, floor));
  for (const stairs of layout.stairs) addStairs(ground, layout, stairs);

  const tables = new Map<string, TableModel>();
  const dealers = new Map<string, Dealer>();
  const labels = new Map<string, THREE.Object3D>();
  let cashier: CashierModel | null = null;
  let bar: BarModel | null = null;
  let sportsbook: SportsbookCounter | null = null;
  for (const s of layout.stations) {
    if (s.kind === 'sportsbook') {
      sportsbook = buildSportsbook(s, backWallOf(layout.bounds.minZ));
      on(s).add(sportsbook.group);
    }
    if (s.kind === 'cashier') {
      cashier = buildCashier(s);
      on(s).add(cashier.group);
    } else if (s.kind === 'bar') {
      bar = buildBar(s);
      on(s).add(bar.group);
    }
  }
  for (const t of layout.tables) {
    const model = buildTable(t);
    on(t).add(model.group);
    tables.set(t.id, model);
    if (t.game !== 'slots' && t.game !== 'wheel' && t.game !== 'plinko')
      dealers.set(t.id, new Dealer(t, dealers.size, on(t)));
    if (t.game !== 'slots') {
      // A wheel stands tall, and the race book has its big screen: no lamp hanging in
      // front of either. A wheel's sign goes above it.
      const wheel = t.game === 'wheel' || t.game === 'plinko';
      if (!wheel && t.game !== 'horses')
        addLamp(on(t), t.x, t.z, Math.min(6, ceiling(t) - 1.4), ceiling(t));
      // The race book's sign sits low over its counter, under the big screen.
      const label =
        t.game === 'horses'
          ? tableLabel(t, t.x, 1.95, t.z + 0.9, 0.8)
          : tableLabel(
              t,
              t.x,
              t.game === 'plinko' ? 4.75 : wheel ? (t.stakes.minBet >= 100 ? 5.65 : 5) : 3.9,
              t.z,
              1,
            );
      labels.set(t.id, label);
      on(t).add(label);
    }
  }
  // Slot machines share one sign per bank (e.g. "Penny Slots"), floating in front of them.
  const banks = new Map<string, TableLayout[]>();
  for (const t of layout.tables.filter((x) => x.game === 'slots')) {
    banks.set(t.name, [...(banks.get(t.name) ?? []), t]);
  }
  for (const bank of banks.values()) {
    const first = bank[0]!;
    const z = bank.reduce((s, t) => s + t.z, 0) / bank.length;
    const facing = new THREE.Vector3(0, 0, 1.6).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      first.rotY,
    );
    on(first).add(tableLabel(first, first.x + facing.x, 3.5, z + facing.z, 0.75));
    // One lamp for each row of machines.
    addLamp(
      on(first),
      first.x + facing.x * 1.6,
      z,
      Math.min(6, ceiling(first) - 1.4),
      ceiling(first),
    );
  }

  addPlants(ground, layout);
  for (const wing of layout.wings ?? [])
    cameraBlockers.push(...buildWing(ground, root, wing).walls);
  const food = layout.wings?.some((w) => w.theme === 'foodCourt')
    ? buildFoodCourt(ground, layout)
    : null;
  if (food) cameraBlockers.push(...food.blockers);
  const outside = layout.frontDoor
    ? buildOutside(root, ground, floors.get(1) ?? null, layout)
    : null;
  if (outside)
    cameraBlockers.push(
      outside.ceiling,
      outside.speedway.bridge,
      ...outside.shops.flatMap((s) => s.blockers),
      ...outside.houses,
    );

  // The lounges: couches, and TVs each on their own channel.
  for (const seats of couchGroups(layout.seats)) on(seats[0]!).add(buildCouch(seats));
  const tvs = new TvNetwork();
  layout.tvs.forEach((tv, i) => on(tv).add(buildTv(tv, tvs.screenFor(tv, i))));

  // Each floor's lamp lights, so a floor you're standing above can go dark (it's mostly
  // hidden under the slab, and lighting two floors at once costs frame rate).
  // Lamps under an opening stay lit from the floor above too, so looking down isn't into the dark.
  const lamps = new Map<number, THREE.Light[]>();
  const seenFromAbove = new Set<THREE.Light>();
  for (const [level, g] of floors) {
    const lights: THREE.Light[] = [];
    const openings = openingsIn(layout, level + 1);
    g.traverse((o) => {
      if (!(o instanceof THREE.PointLight)) return;
      lights.push(o);
      if (openings.some((r) => inRect(r, o.position.x, o.position.z))) seenFromAbove.add(o);
    });
    lamps.set(level, lights);
  }

  trimShadows(root);
  return {
    root,
    cameraBlockers,
    tables,
    labels,
    cashier,
    bar,
    sportsbook,
    dealers,
    outside,
    tvs,
    food,
    followShadow: (focus) => shadow.update(focus),
    sun,
    skyGlow,
    aimSun: (toward) => shadow.aim(toward),
    setViewLevel(level) {
      for (const [l, lights] of lamps)
        for (const light of lights)
          light.visible = l === level || (l === level - 1 && seenFromAbove.has(light));
    },
    update(time, dt) {
      for (const model of tables.values()) model.update?.(time, dt);
      for (const dealer of dealers.values())
        if (dealer.rig.root.parent?.visible) dealer.update(time);
      cashier?.update(time);
      bar?.update(time);
      food?.update(time);
      tvs.update(time);
      signBulbs.update(time);
    },
  };
}

/** The lights over everything: sky glow, and a sun that casts the shadows. */
function addLights(root: THREE.Group): {
  sun: THREE.DirectionalLight;
  skyGlow: THREE.HemisphereLight;
} {
  const skyGlow = new THREE.HemisphereLight('#ffe9c7', '#5a2f7a', 1.6);
  root.add(skyGlow);
  const sun = new THREE.DirectionalLight('#fff1d6', 1.6);
  sun.position.set(8, 20, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  root.add(sun, sun.target);
  return { sun, skyGlow };
}

function addRoom(root: THREE.Group, layout: AreaLayout, bulbs: MarqueeBulbs): THREE.Object3D[] {
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const W = maxX - minX + 2;
  const D = maxZ - minZ + 2;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const back = minZ - 1;
  const left = minX - 1;
  const right = maxX + 1;

  const carpet = canvasTexture(
    128,
    128,
    (g, w, h) => {
      g.fillStyle = PALETTE.carpet;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = PALETTE.carpetLine;
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(w / 2, 6);
      g.lineTo(w - 6, h / 2);
      g.lineTo(w / 2, h - 6);
      g.lineTo(6, h / 2);
      g.closePath();
      g.stroke();
      g.fillStyle = PALETTE.goldDeep;
      for (const [x, y] of [
        [0, 0],
        [w, 0],
        [0, h],
        [w, h],
        [w / 2, h / 2],
      ] as const) {
        g.beginPath();
        g.arc(x, y, 5, 0, Math.PI * 2);
        g.fill();
      }
    },
    [W / 3, D / 3],
  );
  const floor = addMesh(
    root,
    // Just under the walls: outside the front doors, the sidewalk takes over.
    new THREE.PlaneGeometry(W + 0.5, D + 0.5),
    noOutline(finish(toon('#ffffff', { map: carpet }), 'carpet')),
    {
      x: cx,
      z: cz,
    },
  );
  floor.rotation.x = -Math.PI / 2;

  // Wallpaper inside, the building's stucco outside (seen from the street).
  const wallMat = noOutline(
    finish(toon('#ffffff', { map: casinoWallpaper([W / 2.4, 3]) }), 'wallpaper'),
  );
  const outside = (length: number) =>
    noOutline(finish(toon('#ffffff', { map: facadeTexture([length / 6, 1]) }), 'stucco'));
  const y = WALL_HEIGHT / 2;
  // The back wall: in one piece, or (out of doors, where Chip Downs is behind it) in pieces
  // round the back door, each with its own wallpaper so the pattern keeps its size.
  const door = layout.outdoors
    ? { x0: DOWNS_DOOR.x - DOWNS_DOOR.width / 2, x1: DOWNS_DOOR.x + DOWNS_DOOR.width / 2 }
    : null;
  const backPiece = (x0: number, x1: number, y0: number) => {
    const w = x1 - x0;
    const h = WALL_HEIGHT - y0;
    const paper = noOutline(
      finish(
        toon('#ffffff', { map: casinoWallpaper([w / 2.4, (3 * h) / WALL_HEIGHT]) }),
        'wallpaper',
      ),
    );
    return addMesh(root, new THREE.BoxGeometry(w, h, 0.5), wallMaterials(outside(w), paper, '+z'), {
      x: (x0 + x1) / 2,
      y: (y0 + WALL_HEIGHT) / 2,
      z: back,
    });
  };
  const backWall = door
    ? [
        backPiece(left, door.x0, 0),
        backPiece(door.x1, right, 0),
        backPiece(door.x0, door.x1, BACK_DOOR_HEIGHT),
      ]
    : [
        addMesh(
          root,
          new THREE.BoxGeometry(W, WALL_HEIGHT, 0.5),
          wallMaterials(outside(W), wallMat, '+z'),
          {
            x: cx,
            y,
            z: back,
          },
        ),
      ];
  const walls = [
    ...backWall,
    // The side walls have doorways into the wings (and their own baseboards).
    ...addSideWall(root, layout, wallMat, -1),
    ...addSideWall(root, layout, wallMat, 1),
  ];

  // The baseboard sits on the wall's inner face. It must not reach the outer
  // face (or the wall's ends): two faces in the same plane flicker in and out.
  const trim = toon('#24163a');
  // Each side of the back door, clear of its posts (matching faces would flicker).
  const along = (x0: number, x1: number, make: (w: number, x: number) => void) => {
    if (!door) return make(x1 - x0, (x0 + x1) / 2);
    const post = BACK_DOOR_POST / 2 + 0.03;
    make(door.x0 - post - x0, (x0 + door.x0 - post) / 2);
    make(x1 - door.x1 - post, (door.x1 + post + x1) / 2);
  };
  along(left + 0.02, right - 0.02, (w, x) =>
    addMesh(root, new THREE.BoxGeometry(w, 1.6, 0.3), trim, { x, y: 0.8, z: back + 0.2 }),
  );
  if (door) addBackDoor(root, back);

  const neonPink = noOutline(new THREE.MeshBasicMaterial({ color: PALETTE.neonPink }));
  const neonGold = noOutline(new THREE.MeshBasicMaterial({ color: PALETTE.neonGold }));
  addMesh(root, new THREE.BoxGeometry(W, 0.12, 0.12), neonPink, { x: cx, y: 9, z: back + 0.35 });
  addMesh(root, new THREE.BoxGeometry(0.12, 0.12, D), neonPink, { x: left + 0.35, y: 9, z: cz });
  addMesh(root, new THREE.BoxGeometry(0.12, 0.12, D), neonPink, { x: right - 0.35, y: 9, z: cz });
  along(left, right, (w, x) =>
    addMesh(root, new THREE.BoxGeometry(w, 0.1, 0.1), neonGold, { x, y: 1.65, z: back + 0.4 }),
  );

  const signTex = canvasTexture(1024, 256, (g, w, h) => {
    g.beginPath();
    g.roundRect(12, 12, w - 24, h - 24, 60);
    g.fillStyle = PALETTE.night;
    g.fill();
    g.lineWidth = 14;
    g.strokeStyle = PALETTE.neonPink;
    g.shadowColor = PALETTE.neonPink;
    g.shadowBlur = 30;
    g.stroke();
    g.font = `900 140px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = '#ffb13b';
    g.shadowBlur = 40;
    g.fillStyle = PALETTE.cream;
    g.fillText('CHIP CHUMS', w / 2, h / 2 + 8);
  });
  // Above the lounge TV (the stairs run up the middle of the back wall).
  const sign = addMesh(
    root,
    new THREE.PlaneGeometry(9, 2.25),
    noOutline(new THREE.MeshBasicMaterial({ map: signTex, transparent: true })),
    { x: LOUNGE_X, y: 7.75, z: back + 0.3 },
  );
  sign.castShadow = false;
  // Framed in chasing bulbs, just proud of the wall.
  const [sx, sy, sz, hw, hh] = [LOUNGE_X, 7.75, back + 0.42, 4.75, 1.4];
  const corner = (dx: number, dy: number) => new THREE.Vector3(sx + dx * hw, sy + dy * hh, sz);
  bulbs.line(root, corner(-1, -1), corner(1, -1), 0.55);
  bulbs.line(root, corner(1, -1), corner(1, 1), 0.55);
  bulbs.line(root, corner(1, 1), corner(-1, 1), 0.55);
  bulbs.line(root, corner(-1, 1), corner(-1, -1), 0.55);

  return walls;
}

export const BACK_DOOR_HEIGHT = 4.4;
const BACK_DOOR_POST = 0.3;

/** The back door out to Chip Downs: a gold frame, and a sign over it on both sides. */
function addBackDoor(root: THREE.Group, wallZ: number): void {
  const gold = toon(PALETTE.gold);
  const { x, width } = DOWNS_DOOR;
  for (const side of [-1, 1])
    addMesh(root, new THREE.BoxGeometry(BACK_DOOR_POST, BACK_DOOR_HEIGHT, 0.7), gold, {
      x: x + (side * width) / 2,
      y: BACK_DOOR_HEIGHT / 2,
      z: wallZ,
    });
  // Overhanging the posts a little on every side: matching faces would flicker.
  addMesh(root, new THREE.BoxGeometry(width + BACK_DOOR_POST + 0.08, 0.3, 0.76), gold, {
    x,
    y: BACK_DOOR_HEIGHT,
    z: wallZ,
  });
  const sign = (text: string) =>
    canvasTexture(768, 160, (c, w, h) => {
      c.beginPath();
      c.roundRect(8, 8, w - 16, h - 16, 40);
      c.fillStyle = '#2c6b40';
      c.fill();
      c.lineWidth = 10;
      c.strokeStyle = PALETTE.gold;
      c.stroke();
      c.font = `900 74px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = PALETTE.cream;
      c.fillText(text, w / 2, h / 2 + 4);
    });
  // Inside, over the door; outside, the same from the track.
  for (const [face, text] of [
    [1, '🏇 CHIP DOWNS'],
    [-1, '🎰 CASINO'],
  ] as const) {
    const plate = addMesh(
      root,
      new THREE.PlaneGeometry(4.2, 0.875),
      noOutline(new THREE.MeshBasicMaterial({ map: sign(text), transparent: true })),
      { x, y: BACK_DOOR_HEIGHT + 0.8, z: wallZ + face * 0.27 },
    );
    plate.rotation.y = face === 1 ? 0 : Math.PI;
    plate.castShadow = false;
  }
}

/** A chandelier over a table or a row of machines (smaller under the low upstairs ceilings). */
function addLamp(root: THREE.Group, x: number, z: number, y = 6, top = WALL_HEIGHT): void {
  if (top - y < 2.5) {
    // Upstairs: tucked up under the ceiling, clear of the table signs.
    addChandelier(root, x, z, top - 1, top, 0.7);
    return;
  }
  addChandelier(root, x, z, y + 0.2, top);
}

const LABEL_COLORS: Record<TableLayout['game'], string> = {
  holdem: PALETTE.felt,
  blackjack: PALETTE.feltBlue,
  roulette: PALETTE.red,
  slots: '#7b4bd1',
  craps: '#ff8a3d',
  wheel: '#ffc83d',
  horses: '#2fae64',
  plinko: '#4b8bff',
};

export function formatStakes(t: TableLayout): string {
  const n = (v: number) => v.toLocaleString('en-US');
  if (t.game === 'holdem') {
    return `Blinds ${n(Math.max(1, Math.floor(t.stakes.minBet / 2)))}/${n(t.stakes.minBet)}`;
  }
  return `${n(t.stakes.minBet)}–${n(t.stakes.maxBet)}`;
}

/** Floating name + stakes sign. */
function tableLabel(
  t: TableLayout,
  x: number,
  y: number,
  z: number,
  scale: number,
): THREE.Object3D {
  const tex = canvasTexture(640, 200, (g, w, h) => {
    g.beginPath();
    g.roundRect(10, 10, w - 20, h - 20, 70);
    g.fillStyle = LABEL_COLORS[t.game];
    g.fill();
    g.lineWidth = 12;
    g.strokeStyle = PALETTE.ink;
    g.stroke();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const line = (text: string, size: number, y: number) => {
      g.font = `900 ${size}px ${FONT}`;
      g.lineWidth = size / 7;
      g.strokeStyle = PALETTE.ink;
      g.strokeText(text, w / 2, y);
      g.fillStyle = '#fff';
      g.fillText(text, w / 2, y);
    };
    line(t.name.toUpperCase(), t.name.length > 16 ? 44 : 56, 78);
    line(formatStakes(t), 40, 140);
  });
  const sprite = new THREE.Sprite(noOutline(new THREE.SpriteMaterial({ map: tex })));
  sprite.scale.set(3.8 * scale, 1.19 * scale, 1);
  sprite.position.set(x, y, z);
  // Nearer than this it shrinks, to look no bigger than it does from here: it'd fill the view.
  const nearest = 12;
  const from = new THREE.Vector3();
  const at = new THREE.Vector3();
  sprite.onBeforeRender = (_renderer, _scene, camera) => {
    from.setFromMatrixPosition(camera.matrixWorld);
    at.setFromMatrixPosition(sprite.matrixWorld); // upstairs, its floor is raised
    const k = scale * THREE.MathUtils.clamp(from.distanceTo(at) / nearest, 0.25, 1);
    sprite.scale.set(3.8 * k, 1.19 * k, 1);
    sprite.updateMatrixWorld();
  };
  return sprite;
}

function addPlants(root: THREE.Group, layout: AreaLayout): void {
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  // Plants sit in the strip between the walkable bounds and the walls, so they
  // never block a spot the server considers open.
  const spots: Array<[number, number]> = [
    [minX - 0.3, minZ - 0.3],
    [maxX + 0.3, minZ - 0.3],
    [minX - 0.3, maxZ - 1],
    [-6, minZ - 0.3],
  ];
  for (const [x, z] of spots) {
    addMesh(root, new THREE.CylinderGeometry(0.45, 0.35, 0.8, 12), toon(PALETTE.gold), {
      x,
      y: 0.4,
      z,
    });
    plant(
      addMesh(root, new THREE.IcosahedronGeometry(0.75, 0), finish(toon('#3fbf6e'), 'hidden'), {
        x,
        y: 1.4,
        z,
      }),
      'potted',
      0.65, // it grows from the top of the pot
    );
    addMesh(root, new THREE.IcosahedronGeometry(0.5, 0), finish(toon('#55d685'), 'hidden'), {
      x: x + 0.2,
      y: 2.0,
      z: z - 0.1,
    });
  }
}
