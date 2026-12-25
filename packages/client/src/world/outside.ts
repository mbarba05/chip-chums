/**
 * The front of the casino and the street outside it, built from the layout:
 * a front wall with sliding glass doors, a canopy and a big marquee sign, a
 * roof, then Main Street (sidewalks, a road with parked cars and lamp posts,
 * a row of shops across it, two of them open), the town beyond (town.ts), and
 * a night sky.
 *
 * The front wall is two pieces, one per storey, so the upper one hides with
 * the floor above when you're downstairs. Both fade out when they're between
 * the camera and you (see WallFader).
 */
import { buildShopInterior, type ShopModel } from './shopInterior';
import {
  MAPLE_LANE,
  DEALERSHIP,
  MOD_SHOP,
  SHOP_DEPTH,
  VALET_DRIVE,
  VALET_LOT,
  SHOP_INTERIORS,
  STOREFRONTS,
  STOREFRONT_WIDTH,
  STOREFRONT_Z,
  TOWN_EDGE,
  ROOF_COOLERS,
  shopHeight,
  storefrontAt,
  ROAD,
  STOREY_HEIGHT,
  STREET,
  STREET_LAMPS,
  WALL_GAP,
  isIndoors,
  type AreaLayout,
  type Doorway,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { addMechanic } from './modShop';
import { buildShowroom } from './showroom';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';
import { buildChipDowns, type ChipDownsScene } from './chipDowns';
import { buildSpeedway, type SpeedwayScene } from './speedway';
import { PARK_BOARD, buildTown } from './town';
import { buildValetLot } from './valetLot';
import { UPPER_WALL_HEIGHT } from './upstairs';
import { finish, plant } from '../style/finish';
import { Searchlight, addBladeSign } from './frontGlow';
import {
  casinoWallpaper,
  ceilingMaterial,
  facadeTexture,
  loungeWallpaper,
  wallMaterials,
} from './wallpaper';

/** How tall the doorway is. */
export const DOOR_HEIGHT = 4.6;
/** The front wall rises this far above the upper floor's walls, hiding the roof. */
const PARAPET = 1.8;
/** How tall the doorways out to the balcony are. */
export const BALCONY_DOOR_HEIGHT = 3.4;
export const WALL_THICKNESS = 0.5;
/** How wide the gold posts either side of the front doors are. */
const DOOR_POST = 0.3;
/** People this close to the doors make them slide open. */
const DOOR_SENSOR = 3.4;

export interface OutsideScene {
  /** Pieces that fade when they're between the camera and you. */
  fadeables: THREE.Object3D[];
  /** The casino's front walls, one for each floor (they're among the fadeables). */
  frontWalls: THREE.Object3D[];
  /** The roof over the building. */
  roof: THREE.Object3D;
  /** The roof's underside: the top floor's ceiling, which the camera stays under. */
  ceiling: THREE.Object3D;
  /** The shops you can walk into, with their workers. */
  shops: ShopModel[];
  /** The houses in town: the camera stays out of them. */
  houses: THREE.Object3D[];
  /** Chip Speedway: its best-time boards and start lights. */
  speedway: SpeedwayScene;
  /** Chip Downs, the horse track: the horses run the race book's races. */
  downs: ChipDownsScene;
  /** Animate: chasing marquee bulbs, the doors, and the sky following the camera. */
  update(
    time: number,
    dt: number,
    camera: THREE.Vector3,
    people: Array<{ x: number; z: number }>,
  ): void;
}

/**
 * Build the outside into `root`. `ground` and `upper` are the floor groups for
 * the ground floor and the one above it (null if there isn't one).
 */
export function buildOutside(
  root: THREE.Group,
  ground: THREE.Group,
  upper: THREE.Group | null,
  layout: AreaLayout,
): OutsideScene {
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const door = layout.frontDoor ?? { x: 0, width: 0 };
  const wallZ = maxZ + WALL_GAP;
  const front = wallZ + WALL_THICKNESS / 2;
  const left = minX - WALL_GAP - WALL_THICKNESS / 2;
  const right = maxX + WALL_GAP + WALL_THICKNESS / 2;
  const top = STOREY_HEIGHT + (upper ? UPPER_WALL_HEIGHT : 0);

  // One set of bulbs per piece that fades, since fading changes their materials.
  const bulbs = [new MarqueeBulbs(), new MarqueeBulbs(), new MarqueeBulbs()] as const;
  const lower = buildLowerFacade(wallZ, left, right, door, bulbs[0]);
  ground.add(lower.wall);
  const canopy = buildCanopy(door.x, front, bulbs[1]);
  ground.add(canopy);
  const fadeables: THREE.Object3D[] = [lower.wall, canopy];
  const frontWalls: THREE.Object3D[] = [lower.wall];
  if (upper) {
    const doors = layout.floors.find((f) => f.level === 1)?.balcony?.doors ?? [];
    const wall = buildUpperFacade(wallZ, left, right, bulbs[2], doors);
    upper.add(wall);
    fadeables.push(wall);
    frontWalls.push(wall);
  }
  // "CASINO" down both front corners.
  for (const x of [left + 0.65, right - 0.65]) addBladeSign(lower.wall, x, front, bulbs[0]);
  const back = minZ - WALL_GAP - WALL_THICKNESS / 2;
  const roof = buildRoof(left, right, back, front, top);
  root.add(roof);
  // Searchlights sweeping the sky from the back of the roof.
  const searchlights = [
    new Searchlight(left + 2.5, top + 0.3, back + 2.5, 0),
    new Searchlight(right - 2.5, top + 0.3, back + 2.5, Math.PI * 0.9),
  ];
  for (const s of searchlights) roof.add(s.root);

  const street = buildStreet(front, door.x, layout);
  root.add(street);
  root.add(buildValetLot());
  const shops = street.userData.shops as ShopModel[];
  const houses = street.userData.houses as THREE.Object3D[];
  const speedway = buildSpeedway();
  root.add(speedway.root);
  const downs = buildChipDowns();
  root.add(downs.root);
  for (const shop of shops) fadeables.push(...shop.fadeables);
  fadeables.push(...downs.fadeables);
  const parkBoard = street.getObjectByName(PARK_BOARD);
  if (parkBoard) fadeables.push(parkBoard);
  const sky = buildSky();
  root.add(sky);

  return {
    fadeables,
    frontWalls,
    roof,
    ceiling: roof.userData.ceilingMesh as THREE.Object3D,
    shops,
    houses,
    speedway,
    downs,
    update(time, dt, camera, people) {
      for (const shop of shops) shop.update(time);
      for (const b of bulbs) b.update(time);
      for (const s of searchlights) s.update(time);
      lower.doors.update(dt, people);
      sky.position.copy(camera);
    },
  };
}

// ------------------------------------------------------------------ the front wall

/** Glowing bulbs that chase around the signs: every third one lights at a time. */
export class MarqueeBulbs {
  private readonly materials = [0, 1, 2].map(() =>
    noOutline(new THREE.MeshBasicMaterial({ color: '#fff6c8' })),
  );
  private readonly geometry = new THREE.SphereGeometry(0.12, 8, 6);
  private count = 0;

  /** Add one bulb at a spot in `parent`. */
  add(parent: THREE.Object3D, x: number, y: number, z: number): void {
    const bulb = new THREE.Mesh(this.geometry, this.materials[this.count++ % 3]!);
    bulb.position.set(x, y, z);
    parent.add(bulb);
  }

  /** A row of bulbs from a to b, about `spacing` apart. */
  line(parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, spacing = 0.6): void {
    const n = Math.max(1, Math.round(a.distanceTo(b) / spacing));
    for (let i = 0; i < n; i++) {
      const p = a.clone().lerp(b, i / n);
      this.add(parent, p.x, p.y, p.z);
    }
  }

  update(time: number): void {
    const lit = Math.floor(time * 6) % 3;
    this.materials.forEach((m, i) => m.color.set(i === lit ? '#fff6c8' : '#a8742a'));
  }
}

/** Sliding glass doors that open when someone walks up. */
class SlidingDoors {
  private open = 0;

  constructor(
    private readonly panels: Array<{ mesh: THREE.Object3D; closedX: number; dir: number }>,
    private readonly travel: number,
    private readonly at: { x: number; z: number },
  ) {}

  update(dt: number, people: Array<{ x: number; z: number }>): void {
    const someone = people.some(
      (p) => Math.abs(p.x - this.at.x) < DOOR_SENSOR && Math.abs(p.z - this.at.z) < DOOR_SENSOR,
    );
    const wanted = someone ? 1 : 0;
    this.open += (wanted - this.open) * (1 - Math.exp(-dt * 7));
    for (const p of this.panels) p.mesh.position.x = p.closedX + p.dir * this.travel * this.open;
  }
}

function buildLowerFacade(
  wallZ: number,
  left: number,
  right: number,
  door: { x: number; width: number },
  bulbs: MarqueeBulbs,
): { wall: THREE.Group; doors: SlidingDoors } {
  const wall = new THREE.Group();
  wall.name = 'front-wall';
  const H = STOREY_HEIGHT;
  const d0 = door.x - door.width / 2;
  const d1 = door.x + door.width / 2;

  const inside = noOutline(
    finish(toon('#ffffff', { map: casinoWallpaper([(right - left) / 2.4, 3]) }), 'wallpaper'),
  );
  const piece = (x0: number, x1: number, y0: number, y1: number) => {
    const outside = noOutline(
      finish(
        toon('#ffffff', { map: facadeTexture([(x1 - x0) / 6, (y1 - y0) / STOREY_HEIGHT]) }),
        'stucco',
      ),
    );
    addMesh(
      wall,
      new THREE.BoxGeometry(x1 - x0, y1 - y0, WALL_THICKNESS),
      wallMaterials(outside, inside, '-z'),
      { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: wallZ },
    );
  };
  if (door.width > 0) {
    piece(left, d0, 0, H);
    piece(d1, right, 0, H);
    piece(d0, d1, DOOR_HEIGHT, H);
  } else piece(left, right, 0, H);

  // Inside: the same baseboard and neon as the other walls.
  const trim = toon('#24163a');
  // Clear of the wall's outer face and the doorway edges, or they flicker. It stops short of
  // the gold door posts too: their inner faces are in the same plane as its inner face.
  const inner = wallZ - 0.2;
  const post = DOOR_POST / 2 + 0.03;
  for (const [x0, x1] of door.width > 0
    ? [
        [left, d0 - post],
        [d1 + post, right],
      ]
    : [[left, right]]) {
    addMesh(wall, new THREE.BoxGeometry(x1! - x0! - 0.04, 1.6, 0.3), trim, {
      x: (x0! + x1!) / 2,
      y: 0.8,
      z: inner,
    });
  }
  const neonPink = noOutline(new THREE.MeshBasicMaterial({ color: PALETTE.neonPink }));
  addMesh(wall, new THREE.BoxGeometry(right - left, 0.12, 0.12), neonPink, {
    x: (left + right) / 2,
    y: 9,
    z: wallZ - 0.35,
  }).castShadow = false;

  // Outside: glowing windows between neon pilasters.
  const front = wallZ + WALL_THICKNESS / 2;
  const windowTex = canvasTexture(128, 192, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffe7a0');
    g.addColorStop(1, '#ff9d5c');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, h);
    c.lineTo(0, w / 2);
    c.arc(w / 2, w / 2, w / 2, Math.PI, 0);
    c.lineTo(w, h);
    c.fill();
    c.fillStyle = 'rgba(90, 40, 110, 0.55)';
    c.fillRect(w / 2 - 3, w / 2 - 20, 6, h);
    c.fillRect(0, h * 0.62, w, 6);
  });
  const windowMat = noOutline(
    new THREE.MeshBasicMaterial({ map: windowTex, transparent: true, alphaTest: 0.05 }),
  );
  const neonStrip = noOutline(new THREE.MeshBasicMaterial({ color: PALETTE.neonPink }));
  const span = Math.min(-left, right);
  for (const side of [-1, 1]) {
    for (const x of [6.8, 11.6, 16.4].filter((x) => x < span - 1.4)) {
      const pane = addMesh(wall, new THREE.PlaneGeometry(2.4, 3.6), windowMat, {
        x: door.x + side * x,
        y: 3.6,
        z: front + 0.02,
      });
      pane.castShadow = pane.receiveShadow = false;
    }
    for (const x of [9.2, 14]) {
      addMesh(wall, new THREE.BoxGeometry(0.14, 8.2, 0.14), neonStrip, {
        x: door.x + side * x,
        y: 4.6,
        z: front + 0.08,
      }).castShadow = false;
    }
  }

  // The doorway: a gold frame and two glass panels that slide into the wall.
  const gold = toon(PALETTE.gold);
  const panels: Array<{ mesh: THREE.Object3D; closedX: number; dir: number }> = [];
  if (door.width > 0) {
    for (const x of [d0, d1])
      addMesh(wall, new THREE.BoxGeometry(DOOR_POST, DOOR_HEIGHT, WALL_THICKNESS + 0.2), gold, {
        x,
        y: DOOR_HEIGHT / 2,
        z: wallZ,
      });
    // The lintel overhangs the posts a touch, front, back and sides: no shared faces to flicker.
    addMesh(
      wall,
      new THREE.BoxGeometry(door.width + DOOR_POST + 0.08, 0.3, WALL_THICKNESS + 0.26),
      gold,
      {
        x: door.x,
        y: DOOR_HEIGHT,
        z: wallZ,
      },
    );
    const glass = noOutline(
      toon('#9fe3ff', { transparent: true, opacity: 0.35, depthWrite: false }),
    );
    const half = door.width / 2;
    for (const dir of [-1, 1]) {
      const panel = new THREE.Group();
      const closedX = door.x + (dir * half) / 2;
      panel.position.set(closedX, 0, wallZ);
      const pane = addMesh(
        panel,
        new THREE.BoxGeometry(half - 0.1, DOOR_HEIGHT - 0.2, 0.08),
        glass,
        {
          y: (DOOR_HEIGHT - 0.2) / 2,
        },
      );
      pane.castShadow = false;
      addMesh(panel, new THREE.BoxGeometry(0.08, 1.4, 0.2), gold, {
        x: (-dir * (half - 0.4)) / 2,
        y: 2.1,
      });
      wall.add(panel);
      panels.push({ mesh: panel, closedX, dir });
    }
  }
  // A string of bulbs around the doorway.
  if (door.width > 0) {
    const z = front + 0.12;
    bulbs.line(
      wall,
      new THREE.Vector3(d0 - 0.35, 0.4, z),
      new THREE.Vector3(d0 - 0.35, DOOR_HEIGHT + 0.35, z),
    );
    bulbs.line(
      wall,
      new THREE.Vector3(d0 - 0.35, DOOR_HEIGHT + 0.35, z),
      new THREE.Vector3(d1 + 0.35, DOOR_HEIGHT + 0.35, z),
    );
    bulbs.line(
      wall,
      new THREE.Vector3(d1 + 0.35, DOOR_HEIGHT + 0.35, z),
      new THREE.Vector3(d1 + 0.35, 0.4, z),
    );
  }
  return {
    wall,
    doors: new SlidingDoors(panels, door.width / 2 - 0.1, { x: door.x, z: wallZ }),
  };
}

/** A red canopy over the doors, with "WELCOME" on its front and bulbs along its edge. */
function buildCanopy(x: number, front: number, bulbs: MarqueeBulbs): THREE.Group {
  const g = new THREE.Group();
  g.name = 'canopy';
  const width = 9.2;
  const depth = 3.2;
  const y = 5.3;
  const cz = front + depth / 2;
  addMesh(g, new THREE.BoxGeometry(width, 0.5, depth), toon(PALETTE.velvet), { x, y, z: cz });
  addMesh(g, new THREE.BoxGeometry(width + 0.2, 0.16, depth + 0.1), toon(PALETTE.gold), {
    x,
    y: y + 0.32,
    z: cz,
  });
  // The fascia along the front edge.
  const sign = canvasTexture(1024, 128, (c, w, h) => {
    c.fillStyle = PALETTE.velvet;
    c.fillRect(0, 0, w, h);
    c.fillStyle = PALETTE.gold;
    c.fillRect(0, 0, w, 10);
    c.fillRect(0, h - 10, w, 10);
    c.font = `900 78px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.cream;
    c.fillText('★  WELCOME, CHUMS!  ★', w / 2, h / 2 + 4);
  });
  const fascia = addMesh(
    g,
    new THREE.BoxGeometry(width + 0.04, 0.9, 0.12),
    [
      ...Array(4).fill(toon(PALETTE.velvet)),
      noOutline(toon('#ffffff', { map: sign })),
      toon(PALETTE.velvet),
    ],
    { x, y: y - 0.1, z: front + depth },
  );
  fascia.castShadow = false;
  bulbs.line(
    g,
    new THREE.Vector3(x - width / 2 + 0.2, y - 0.62, front + depth + 0.02),
    new THREE.Vector3(x + width / 2, y - 0.62, front + depth + 0.02),
    0.55,
  );
  // Cables up to the wall.
  const ink = toon(PALETTE.ink);
  for (const side of [-1, 1]) {
    const a = new THREE.Vector3(x + side * (width / 2 - 0.3), y + 0.3, front + depth - 0.1);
    const b = new THREE.Vector3(x + side * (width / 2 - 0.3), y + 3.2, front);
    const cable = addMesh(g, new THREE.CylinderGeometry(0.04, 0.04, a.distanceTo(b), 6), ink, {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      z: (a.z + b.z) / 2,
    });
    cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    cable.castShadow = false;
  }
  // Warm light on the red carpet below.
  const light = new THREE.PointLight('#ffcf73', 30, 9, 2);
  light.position.set(x, y - 0.8, front + depth / 2);
  g.add(light);
  return g;
}

/** The upper storey's front wall: the big CHIP CHUMS sign, and a giant chip on top. */
function buildUpperFacade(
  wallZ: number,
  left: number,
  right: number,
  bulbs: MarqueeBulbs,
  doors: readonly Doorway[] = [],
): THREE.Group {
  const wall = new THREE.Group();
  wall.name = 'front-wall-upper';
  const H = UPPER_WALL_HEIGHT + PARAPET;
  const W = right - left;
  const cx = (left + right) / 2;
  // A piece of wall from x0 to x1, y0 to y1, its stucco and wallpaper scaled to its size.
  const piece = (x0: number, x1: number, y0: number, y1: number) => {
    const w = x1 - x0;
    const h = y1 - y0;
    const outside = noOutline(
      finish(toon('#ffffff', { map: facadeTexture([w / 6, h / STOREY_HEIGHT]) }), 'stucco'),
    );
    const inside = noOutline(toon('#ffffff', { map: loungeWallpaper([w / 2.4, h / 3.9]) }));
    addMesh(
      wall,
      new THREE.BoxGeometry(w, h, WALL_THICKNESS),
      wallMaterials(outside, inside, '-z'),
      { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: wallZ },
    );
  };
  // Solid between the doors; above each door, a lintel up to the top.
  let from = left;
  for (const d of [...doors].sort((a, b) => a.x - b.x)) {
    const [a, b] = [d.x - d.width / 2, d.x + d.width / 2];
    piece(from, a, 0, H);
    piece(a, b, BALCONY_DOOR_HEIGHT, H);
    from = b;
    // A gold frame round the opening.
    const gold = toon(PALETTE.gold);
    for (const x of [a, b])
      addMesh(wall, new THREE.BoxGeometry(0.25, BALCONY_DOOR_HEIGHT, WALL_THICKNESS + 0.2), gold, {
        x,
        y: BALCONY_DOOR_HEIGHT / 2,
        z: wallZ,
      });
    addMesh(wall, new THREE.BoxGeometry(d.width + 0.25, 0.25, WALL_THICKNESS + 0.2), gold, {
      x: d.x,
      y: BALCONY_DOOR_HEIGHT,
      z: wallZ,
    });
  }
  piece(from, right, 0, H);
  // A gold cornice along the top.
  addMesh(wall, new THREE.BoxGeometry(W + 0.4, 0.35, WALL_THICKNESS + 0.5), toon(PALETTE.gold), {
    x: cx,
    y: H + 0.17,
    z: wallZ,
  });

  // The marquee sign, framed in chasing bulbs.
  const front = wallZ + WALL_THICKNESS / 2;
  const signW = Math.min(20, W - 4);
  const signH = signW / 4.2;
  const signY = UPPER_WALL_HEIGHT / 2 + 0.3;
  const tex = canvasTexture(1024, 244, (c, w, h) => {
    c.beginPath();
    c.roundRect(8, 8, w - 16, h - 16, 40);
    c.fillStyle = PALETTE.night;
    c.fill();
    c.lineWidth = 12;
    c.strokeStyle = PALETTE.gold;
    c.stroke();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 132px ${FONT}`;
    c.shadowColor = PALETTE.neonPink;
    c.shadowBlur = 30;
    c.lineWidth = 10;
    c.strokeStyle = PALETTE.neonPink;
    c.strokeText('CHIP CHUMS', w / 2, h * 0.43);
    c.fillStyle = PALETTE.cream;
    c.fillText('CHIP CHUMS', w / 2, h * 0.43);
    c.shadowColor = PALETTE.neonGold;
    c.font = `900 46px ${FONT}`;
    c.fillStyle = PALETTE.neonGold;
    c.fillText('★  C A S I N O  ★', w / 2, h * 0.82);
  });
  addMesh(
    wall,
    new THREE.PlaneGeometry(signW, signH),
    noOutline(new THREE.MeshBasicMaterial({ map: tex, transparent: true })),
    { x: cx, y: signY, z: front + 0.05 },
  ).castShadow = false;
  const z = front + 0.12;
  const [x0, x1] = [cx - signW / 2 - 0.3, cx + signW / 2 + 0.3];
  const [y0, y1] = [signY - signH / 2 - 0.3, signY + signH / 2 + 0.3];
  const corners = [
    new THREE.Vector3(x0, y0, z),
    new THREE.Vector3(x0, y1, z),
    new THREE.Vector3(x1, y1, z),
    new THREE.Vector3(x1, y0, z),
  ];
  for (let i = 0; i < 4; i++) bulbs.line(wall, corners[i]!, corners[(i + 1) % 4]!, 0.7);

  // A giant poker chip standing on the parapet.
  const chipTex = canvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = PALETTE.red;
    c.beginPath();
    c.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#fff';
    for (let i = 0; i < 8; i++) {
      c.save();
      c.translate(w / 2, h / 2);
      c.rotate((i / 8) * Math.PI * 2);
      c.fillRect(-12, -w / 2, 24, 34);
      c.restore();
    }
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.3, 0, Math.PI * 2);
    c.fillStyle = PALETTE.cream;
    c.fill();
    c.font = `900 92px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.red;
    c.fillText('CC', w / 2, h / 2 + 6);
  });
  const face = toon('#ffffff', { map: chipTex });
  const chip = addMesh(
    wall,
    new THREE.CylinderGeometry(2, 2, 0.5, 40),
    [toon(PALETTE.red), face, face],
    { x: cx, y: H + 2.2, z: wallZ },
  );
  chip.rotation.x = Math.PI / 2;
  return wall;
}

/** A flat roof with a low parapet and a few rooftop bits, seen from the street. */
function buildRoof(
  left: number,
  right: number,
  back: number,
  front: number,
  y: number,
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'roof';
  const W = right - left;
  const D = front - back;
  const cx = (left + right) / 2;
  const cz = (back + front) / 2;
  // Its underside is the top floor's ceiling. No shadow: it would darken the whole building.
  const top = finish(toon('#3a2850'), 'felt');
  const slab = addMesh(
    g,
    // It and its lips stop just short of the front wall's face, which rises past them: flush
    // with it, they'd flicker through.
    new THREE.BoxGeometry(W, 0.3, D - 0.1),
    [top, top, top, ceilingMaterial(W, D, '#1f4f5a', '#163a44'), top, top],
    { x: cx, y: y + 0.15, z: cz - 0.05 },
  );
  slab.castShadow = false;
  slab.userData.ceiling = true;
  g.userData.ceilingMesh = slab;
  const lip = toon('#4a2a6e');
  addMesh(g, new THREE.BoxGeometry(W, 1, 0.5), lip, { x: cx, y: y + 0.5, z: back });
  addMesh(g, new THREE.BoxGeometry(0.5, 1, D - 0.1), lip, { x: left, y: y + 0.5, z: cz - 0.05 });
  addMesh(g, new THREE.BoxGeometry(0.5, 1, D - 0.1), lip, { x: right, y: y + 0.5, z: cz - 0.05 });
  // Air conditioners and a water tank.
  const metal = finish(toon('#8f8aa8'), 'metal');
  const grille = toon('#35323f');
  for (const [x, z] of [
    [cx - 9, cz - 4],
    [cx - 5, cz - 4],
    [cx + 8, cz + 2],
  ] as const) {
    addMesh(g, new THREE.BoxGeometry(2.4, 1.4, 1.8), metal, { x, y: y + 1, z });
    // A fan on top, and slats down the front.
    addMesh(g, new THREE.CylinderGeometry(0.65, 0.65, 0.08, 20), grille, { x, y: y + 1.73, z });
    for (let n = 0; n < 6; n++)
      addMesh(g, new THREE.BoxGeometry(2, 0.07, 0.06), grille, {
        x,
        y: y + 0.6 + n * 0.16,
        z: z + 0.92,
      });
  }
  addMesh(g, new THREE.CylinderGeometry(1.5, 1.5, 2.6, 16), toon(PALETTE.wood), {
    x: cx + 10,
    y: y + 1.6,
    z: cz - 6,
  });
  return g;
}

// ------------------------------------------------------------------ the street

function buildStreet(front: number, doorX: number, layout: AreaLayout): THREE.Group {
  const g = new THREE.Group();
  g.name = 'street';
  const flat = (
    w: number,
    d: number,
    material: THREE.Material,
    x: number,
    z: number,
    y: number,
  ): THREE.Mesh => {
    const m = addMesh(g, new THREE.PlaneGeometry(w, d), material, { x, y, z });
    m.rotation.x = -Math.PI / 2;
    m.castShadow = false;
    return m;
  };
  const LONG = TOWN_EDGE * 2 + 20;

  // Grass under everything, then sidewalks and the road on top.
  // (And out past the woods, further than anyone can see from the air.)
  flat(2400, 2400, noOutline(finish(toon('#22382c'), 'grass')), 0, 180, -0.12);
  const tiles = (repeat: [number, number]) =>
    canvasTexture(
      64,
      64,
      (c, w, h) => {
        c.fillStyle = '#7d7896';
        c.fillRect(0, 0, w, h);
        c.strokeStyle = '#69647f';
        c.lineWidth = 3;
        c.strokeRect(0, 0, w, h);
      },
      repeat,
    );
  const nearDepth = ROAD.minZ - front;
  flat(
    LONG,
    nearDepth,
    noOutline(finish(toon('#ffffff', { map: tiles([LONG / 2, nearDepth / 2]) }), 'sidewalk')),
    0,
    front + nearDepth / 2,
    0.004,
  );
  const farDepth = STOREFRONT_Z - ROAD.maxZ;
  flat(
    LONG,
    farDepth,
    noOutline(finish(toon('#ffffff', { map: tiles([LONG / 2, farDepth / 2]) }), 'sidewalk')),
    0,
    ROAD.maxZ + farDepth / 2,
    0.004,
  );

  const roadDepth = ROAD.maxZ - ROAD.minZ;
  const asphalt = canvasTexture(
    256,
    128,
    (c, w, h) => {
      c.fillStyle = '#2e2a3a';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffd84d';
      c.fillRect(0, h / 2 - 3, w * 0.55, 6);
      c.fillStyle = '#d8d4e6';
      c.fillRect(0, 6, w, 4);
      c.fillRect(0, h - 10, w, 4);
    },
    [LONG / 8, 1],
  );
  flat(
    LONG,
    roadDepth,
    noOutline(finish(toon('#ffffff', { map: asphalt }), 'road')),
    0,
    (ROAD.minZ + ROAD.maxZ) / 2,
    0.002,
  );
  // A crosswalk from the casino's doors.
  const zebra = canvasTexture(128, 128, (c, w, h) => {
    c.fillStyle = '#f3f0ff';
    for (let i = 0; i < 4; i++) c.fillRect(i * (w / 4) + 6, 0, w / 4 - 12, h);
  });
  flat(
    4,
    roadDepth - 1,
    noOutline(finish(toon('#ffffff', { map: zebra, transparent: true }), 'paint')),
    doorX,
    (ROAD.minZ + ROAD.maxZ) / 2,
    0.006,
  );
  // Curbs.
  const curb = finish(toon('#b9b4cc'), 'concrete');
  // The near curb stops where the valet drive turns in and out.
  const driveLeft = VALET_DRIVE.x - VALET_DRIVE.rx - 0.3;
  const driveRight = VALET_DRIVE.x + VALET_DRIVE.rx + 0.3;
  for (const [a, b] of [
    [-LONG / 2, driveLeft],
    [driveRight, LONG / 2],
  ] as const)
    addMesh(g, new THREE.BoxGeometry(b - a, 0.08, 0.3), curb, {
      x: (a + b) / 2,
      y: 0.04,
      z: ROAD.minZ,
    }).castShadow = false;
  // The far curb stops where Maple Lane turns off.
  const laneLeft = MAPLE_LANE.x - MAPLE_LANE.roadWidth / 2;
  const laneRight = MAPLE_LANE.x + MAPLE_LANE.roadWidth / 2;
  for (const [a, b] of [
    [-LONG / 2, laneLeft],
    [laneRight, LONG / 2],
  ] as const)
    addMesh(g, new THREE.BoxGeometry(b - a, 0.08, 0.3), curb, {
      x: (a + b) / 2,
      y: 0.04,
      z: ROAD.maxZ,
    }).castShadow = false;

  // The red carpet out to the valet drive.
  const carpetLen = VALET_DRIVE.z - VALET_DRIVE.rz - 0.35 - front;
  flat(3.2, carpetLen, noOutline(toon(PALETTE.goldDeep)), doorX, front + carpetLen / 2, 0.008);
  flat(2.8, carpetLen, noOutline(toon(PALETTE.velvet)), doorX, front + carpetLen / 2, 0.01);

  for (const lamp of STREET_LAMPS) addLampPost(g, lamp.x, lamp.z, lamp.ax, lamp.az);
  g.userData.shops = [...addShops(g, STOREFRONT_Z), buildShowroom(g), addMechanic(g)];
  const town = buildTown(layout);
  g.add(town.root);
  // The camera stays out of the shut shops too: they're solid.
  g.userData.houses = [...town.blockers, ...(g.userData.solidShops as THREE.Object3D[])];
  addRoadblocks(g);
  addHedgesAndTrees(g, front, layout);
  return g;
}

/** Soft round glow, for lamp halos and pools of light on the ground. */
const glowTexture = (() => {
  let tex: THREE.Texture | null = null;
  return () =>
    (tex ??= canvasTexture(128, 128, (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255, 236, 170, 1)');
      g.addColorStop(0.4, 'rgba(255, 214, 120, 0.45)');
      g.addColorStop(1, 'rgba(255, 200, 100, 0)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }));
})();

/** A curly street lamp, its arm reaching out over the road toward (ax, az). */
function addLampPost(g: THREE.Group, x: number, z: number, ax: number, az: number): void {
  const iron = toon('#2a1838');
  addMesh(g, new THREE.CylinderGeometry(0.3, 0.38, 0.5, 12), iron, { x, y: 0.25, z });
  addMesh(g, new THREE.CylinderGeometry(0.1, 0.13, 5.4, 10), iron, { x, y: 2.9, z });
  // The arm starts inside the pole (an end flush with its surface flickers).
  addMesh(g, new THREE.BoxGeometry(ax ? 1.5 : 0.12, 0.12, az ? 1.5 : 0.12), iron, {
    x: x + ax * 0.55,
    y: 5.5,
    z: z + az * 0.6,
  });
  const head = addMesh(
    g,
    new THREE.ConeGeometry(0.45, 0.45, 16, 1, true),
    toon(PALETTE.gold, { side: THREE.DoubleSide }),
    {
      x: x + ax * 1.2,
      y: 5.3,
      z: z + az * 1.2,
    },
  );
  head.castShadow = false;
  addMesh(
    g,
    new THREE.SphereGeometry(0.22, 12, 8),
    noOutline(new THREE.MeshBasicMaterial({ color: '#fff3c2' })),
    {
      x: x + ax * 1.2,
      y: 5.1,
      z: z + az * 1.2,
    },
  ).castShadow = false;
  const halo = new THREE.Sprite(
    noOutline(
      new THREE.SpriteMaterial({
        map: glowTexture(),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    ),
  );
  halo.name = 'halo';
  halo.scale.set(2.6, 2.6, 1);
  halo.position.set(x + ax * 1.2, 5.1, z + az * 1.2);
  g.add(halo);
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(6, 6),
    noOutline(
      new THREE.MeshBasicMaterial({
        map: glowTexture(),
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    ),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(x + ax * 1.2, 0.02, z + az * 1.2);
  g.add(pool);
}

/**
 * Shops across the street. The salon and the clothing store are open (you
 * can walk in: see shopInterior.ts); the rest come later.
 */
function addShops(g: THREE.Group, frontZ: number): ShopModel[] {
  const width = STOREFRONT_WIDTH;
  const depth = SHOP_DEPTH;
  const open: ShopModel[] = [];
  const solid: THREE.Object3D[] = [];
  g.userData.solidShops = solid;
  // (The new look has fancier ones: see landmarks.ts.)
  const cooler = finish(toon('#8f8aa8'), 'hidden');
  for (const { y, coolers, vent } of ROOF_COOLERS) {
    for (const { x, z } of coolers)
      addMesh(g, new THREE.BoxGeometry(1.7, 1, 1.3), cooler, { x, y: y + 0.55, z });
    addMesh(g, new THREE.CylinderGeometry(0.14, 0.14, 0.9, 8), cooler, {
      x: vent.x,
      y: y + 0.45,
      z: vent.z,
    });
  }
  STOREFRONTS.forEach((shop, i) => {
    const { x, doorX } = storefrontAt(i);
    const height = shopHeight(i);
    const z = frontZ + depth / 2;
    const inside = SHOP_INTERIORS.find((s) => 'station' in shop && s.kind === shop.station);
    if (inside) open.push(buildShopInterior(g, inside, { color: shop.color, height }));
    else
      solid.push(
        addMesh(
          g,
          new THREE.BoxGeometry(width - 0.3, height, depth),
          finish(toon(shop.color), 'brick'),
          { x, y: height / 2, z },
        ),
      );
    addMesh(g, new THREE.BoxGeometry(width, 0.5, depth + 0.4), finish(toon('#2a1838'), 'felt'), {
      x,
      y: height + 0.25,
      z,
    });
    // A painted shop window saying "coming soon", and a shut door (open shops have real ones).
    if (!inside) {
      const window = canvasTexture(256, 160, (c, w, h) => {
        c.fillStyle = '#ffe7a0';
        c.fillRect(0, 0, w, h);
        c.fillStyle = 'rgba(90, 40, 110, 0.35)';
        c.fillRect(w / 2 - 3, 0, 6, h);
        c.save();
        c.translate(w / 2, h / 2);
        c.rotate(-0.12);
        c.fillStyle = '#fff';
        c.fillRect(-92, -26, 184, 52);
        const ink = PALETTE.red;
        c.strokeStyle = ink;
        c.lineWidth = 6;
        c.strokeRect(-92, -26, 184, 52);
        c.font = `900 30px ${FONT}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = ink;
        c.fillText('COMING SOON', 0, 2, 166); // squeezed to fit its sign
        c.restore();
      });
      addMesh(
        g,
        new THREE.PlaneGeometry(5.4, 3.2),
        noOutline(finish(new THREE.MeshBasicMaterial({ map: window }), 'hidden')),
        {
          x: x - 1.8,
          y: 2.4,
          z: frontZ - 0.02,
        },
      ).rotation.y = Math.PI;
      addMesh(g, new THREE.PlaneGeometry(1.8, 3.2), noOutline(finish(toon('#3a2850'), 'hidden')), {
        x: doorX,
        y: 1.6,
        z: frontZ - 0.02,
      }).rotation.y = Math.PI;
    }
    // A striped awning, tipped toward the street.
    const stripes = canvasTexture(128, 32, (c, w, h) => {
      for (let s = 0; s < 8; s++) {
        c.fillStyle = s % 2 ? shop.awning : '#fff7e8';
        c.fillRect((s * w) / 8, 0, w / 8, h);
      }
    });
    const awning = addMesh(
      g,
      new THREE.BoxGeometry(width - 1, 0.15, 2),
      finish(toon('#ffffff', { map: stripes }), 'canvas'),
      {
        x,
        y: 4.6,
        z: frontZ - 0.9,
      },
    );
    awning.rotation.x = -0.35;
    // The shop's name above.
    const sign = canvasTexture(512, 112, (c, w, h) => {
      c.beginPath();
      c.roundRect(6, 6, w - 12, h - 12, 24);
      c.fillStyle = PALETTE.night;
      c.fill();
      c.lineWidth = 6;
      c.strokeStyle = PALETTE.gold;
      c.stroke();
      // As big as fits: long names (PAW POWER GYM) shrink to stay on the board.
      let size = 60;
      c.font = `900 ${size}px ${FONT}`;
      while (size > 30 && c.measureText(shop.name).width > w - 56) {
        size -= 2;
        c.font = `900 ${size}px ${FONT}`;
      }
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = PALETTE.cream;
      c.fillText(shop.name, w / 2, h / 2 + 3);
    });
    addMesh(
      g,
      new THREE.PlaneGeometry(7, 1.53),
      noOutline(new THREE.MeshBasicMaterial({ map: sign, transparent: true })),
      {
        x,
        y: 6,
        z: frontZ - 0.05,
      },
    ).rotation.y = Math.PI;
  });
  return open;
}

/** Striped barriers at both ends of Main Street: more of the town opens later. */
function addRoadblocks(g: THREE.Group): void {
  const stripes = canvasTexture(128, 32, (c, w, h) => {
    for (let s = 0; s < 6; s++) {
      c.fillStyle = s % 2 ? '#ffffff' : '#ff7a2a';
      c.beginPath();
      c.moveTo((s * w) / 6, h);
      c.lineTo(((s + 1) * w) / 6, h);
      c.lineTo(((s + 1.6) * w) / 6, 0);
      c.lineTo(((s + 0.6) * w) / 6, 0);
      c.fill();
    }
  });
  const board = toon('#ffffff', { map: stripes });
  const leg = toon('#2a1838');
  const sign = canvasTexture(512, 192, (c, w, h) => {
    c.beginPath();
    c.roundRect(6, 6, w - 12, h - 12, 20);
    c.fillStyle = '#ff7a2a';
    c.fill();
    c.lineWidth = 8;
    c.strokeStyle = PALETTE.ink;
    c.stroke();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.ink;
    c.font = `900 62px ${FONT}`;
    c.fillText('ROAD CLOSED', w / 2, h * 0.38);
    c.font = `900 36px ${FONT}`;
    c.fillText('more town coming soon!', w / 2, h * 0.72);
  });
  for (const side of [-1, 1]) {
    const x = side * (TOWN_EDGE + 0.9);
    for (let z = STREET.minZ; z <= STREET.maxZ + 0.1; z += 3.4) {
      const b = new THREE.Group();
      b.position.set(x, 0, z + 1.7);
      addMesh(b, new THREE.BoxGeometry(0.2, 0.5, 3.2), board, { y: 1.1 });
      for (const lz of [-1.3, 1.3])
        addMesh(b, new THREE.BoxGeometry(0.15, 1.2, 0.15), leg, { y: 0.6, z: lz });
      g.add(b);
    }
    const plate = addMesh(
      g,
      new THREE.PlaneGeometry(4, 1.5),
      noOutline(toon('#ffffff', { map: sign })),
      {
        x: x + side * 0.05,
        y: 2.4,
        z: (ROAD.minZ + ROAD.maxZ) / 2,
      },
    );
    plate.rotation.y = -side * (Math.PI / 2);
    addMesh(g, new THREE.CylinderGeometry(0.08, 0.08, 1.6, 8), leg, {
      x,
      y: 0.8,
      z: (ROAD.minZ + ROAD.maxZ) / 2,
    });
  }
}

/** Hedges along the lawns beside the casino, and round trees behind them (clear of the wings). */
function addHedgesAndTrees(g: THREE.Group, front: number, layout: AreaLayout): void {
  const leaf = finish(toon('#3fbf6e'), 'hidden');
  const dark = finish(toon('#2f9a57'), 'hidden');
  for (const side of [-1, 1]) {
    for (let x = 20.2; x < TOWN_EDGE; x += 1.3) {
      // A gap for the car dealership's showroom, and the mod shop.
      if (side === 1 && Math.abs(x - DEALERSHIP.x) < DEALERSHIP.width / 2 + 0.5) continue;
      if (side === 1 && x > MOD_SHOP.minX - 0.8 && x < MOD_SHOP.maxX + 0.8) continue;
      // And for the valet lot's entrance.
      if (side === -1 && -x > VALET_LOT.minX - 0.5 && -x < VALET_LOT.maxX + 0.5) continue;
      const bush = addMesh(g, new THREE.IcosahedronGeometry(0.7, 0), x % 2.6 < 1.3 ? leaf : dark, {
        x: side * x,
        y: 0.5,
        z: front + 0.1,
      });
      plant(bush, 'bush', 0.5);
    }
    for (const [tx, tz] of [
      [25, 8],
      [31, 2],
      [27, -6],
      [36, 10],
      [40, -2],
      [23, 11],
      [30, 11.5],
      [45, 3],
    ] as const) {
      // A tree's crown reaches about 2.5 out: keep it clear of the building and its wings.
      const crown = [
        [0, 0],
        [2.5, 0],
        [-2.5, 0],
        [0, 2.5],
        [0, -2.5],
      ] as const;
      if (crown.some(([dx, dz]) => isIndoors(layout, side * tx + dx, tz + dz))) continue;
      const trunk = addMesh(
        g,
        new THREE.CylinderGeometry(0.3, 0.4, 2.6, 8),
        finish(toon(PALETTE.woodDark), 'hidden'),
        { x: side * tx, y: 1.3, z: tz },
      );
      plant(trunk, 'palm', 1.3);
      addMesh(g, new THREE.IcosahedronGeometry(2, 0), leaf, { x: side * tx, y: 3.6, z: tz });
      addMesh(g, new THREE.IcosahedronGeometry(1.3, 0), dark, {
        x: side * tx + 0.6,
        y: 4.9,
        z: tz - 0.3,
      });
    }
  }
}

/** The far-off city's band: its radius (inside the sky's), and how far it runs below and above eye level. */
export const CITY_RADIUS = 140;
const CITY_BELOW = 18;
const CITY_ABOVE = 34;
/** Below that it's plain haze this much further down: seen from the air, past the last of the ground. */
const CITY_SKIRT = 100;
/** How many times the band's picture goes round. */
const CITY_REPEAT = 3;

/** The far-off city's colors: its two rows of towers, the haze (r, g, b), and the ground (the fog's color). */
export interface CityColors {
  far: string;
  farWindows: string[];
  near: string;
  haze: string;
  hazeStrength: number;
  ground: string;
}
const NIGHT_CITY: CityColors = {
  far: '#3d2659',
  farWindows: ['#7a5a96', '#8e6aa8'],
  near: '#23153a',
  haze: '196, 87, 122',
  hazeStrength: 0.35,
  ground: '#1a1026',
};

/**
 * The city beyond the town: a painted band of towers round the horizon, lit windows and
 * all, nearer ones dark against farther ones in the haze. It moves with the sky (always
 * the same distance away), so it never fades into the fog, sits in the way, or blinks out
 * past the camera's reach the way solid towers out there would. One draw call.
 */
export function buildCityBand(colors: CityColors = NIGHT_CITY): THREE.Mesh {
  const W = 2048;
  const H = 320;
  const tex = canvasTexture(W, H, (c, w, h) => {
    const horizon = Math.round((h * CITY_ABOVE) / (CITY_ABOVE + CITY_BELOW));
    let seed = 99;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    // Draw a box, wrapped round the seam so the band joins up.
    const wrapRect = (x: number, y: number, bw: number, bh: number) => {
      c.fillRect(x, y, bw, bh);
      if (x + bw > w) c.fillRect(x - w, y, bw, bh);
      if (x < 0) c.fillRect(x + w, y, bw, bh);
    };
    // A row of towers: [color, how tall they get, how often windows are lit, window color].
    const row = (
      color: string,
      minH: number,
      maxH: number,
      lit: number,
      windowColors: string[],
      roofs: boolean,
    ) => {
      let x = rand() * 30;
      while (x < w) {
        const bw = 26 + rand() * 60;
        const bh = minH + rand() * (maxH - minH);
        const top = horizon - bh;
        c.fillStyle = color;
        wrapRect(x, top, bw, bh + 2);
        // A setback on some: a narrower block on top.
        if (rand() < 0.35) {
          const sw = bw * (0.4 + rand() * 0.3);
          const sh = 8 + rand() * 22;
          wrapRect(x + (bw - sw) / 2, top - sh, sw, sh + 1);
          if (roofs && rand() < 0.6) {
            // An antenna, with a red light on top.
            wrapRect(x + bw / 2 - 1, top - sh - 16, 2, 16);
            c.fillStyle = '#ff4a5a';
            wrapRect(x + bw / 2 - 2, top - sh - 19, 4, 4);
          }
        } else if (roofs && rand() < 0.25) {
          // A water tower.
          wrapRect(x + bw * 0.2, top - 10, 12, 8);
          wrapRect(x + bw * 0.2 + 2, top - 2, 2, 3);
          wrapRect(x + bw * 0.2 + 8, top - 2, 2, 3);
        }
        // Windows: a grid, some lit.
        for (let wy = top + 6; wy < horizon - 4; wy += 9)
          for (let wx = x + 5; wx < x + bw - 6; wx += 8) {
            if (rand() > lit) continue;
            c.fillStyle = windowColors[Math.floor(rand() * windowColors.length)]!;
            wrapRect(wx, wy, 4, 5);
          }
        x += bw + 2 + rand() * 18;
      }
    };
    // The far row, pale in the haze; then the near row, darker, with more windows lit.
    row(colors.far, 60, 150, 0.12, colors.farWindows, false);
    row(colors.near, 25, 105, 0.28, ['#ffd98a', '#ffe9b8', '#ff8ac8', '#8fe3ff'], true);
    // Haze along the horizon, and the ground below it the fog's color.
    const haze = c.createLinearGradient(0, horizon - 40, 0, horizon);
    haze.addColorStop(0, `rgba(${colors.haze}, 0)`);
    haze.addColorStop(1, `rgba(${colors.haze}, ${colors.hazeStrength})`);
    c.fillStyle = haze;
    c.fillRect(0, horizon - 40, w, 40);
    c.fillStyle = colors.ground;
    c.fillRect(0, horizon, w, h - horizon);
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(CITY_REPEAT, 1);
  const tall = CITY_BELOW + CITY_ABOVE;
  const shape = new THREE.CylinderGeometry(
    CITY_RADIUS,
    CITY_RADIUS,
    tall + CITY_SKIRT,
    96,
    1,
    true,
  ).translate(0, (CITY_ABOVE - CITY_BELOW - CITY_SKIRT) / 2, 0);
  // (The picture's bottom row, the ground's color, carries on down the skirt.)
  const uv = shape.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) if (uv.getY(i) < 0.5) uv.setY(i, -CITY_SKIRT / tall);
  const band = new THREE.Mesh(
    shape,
    noOutline(
      new THREE.MeshBasicMaterial({
        map: tex,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
        alphaTest: 0.5,
      }),
    ),
  );
  band.name = 'city';
  // After the sky, before everything else (which draws over it).
  band.renderOrder = -0.5;
  band.castShadow = band.receiveShadow = false;
  // It's drawn with everything else culled or not: it's all round you.
  band.frustumCulled = false;
  return band;
}

/** The night sky: a big dome with a sunset glow at the horizon, stars and a moon. */
function buildSky(): THREE.Mesh {
  const tex = canvasTexture(1024, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h / 2);
    g.addColorStop(0, '#0d0620');
    g.addColorStop(0.55, '#2b1450');
    g.addColorStop(0.85, '#6b2f78');
    g.addColorStop(1, '#c4577a');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h / 2);
    c.fillStyle = '#c4577a';
    c.fillRect(0, h / 2, w, h / 2);
    // Stars: a fixed pattern, so the sky looks the same every time.
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 260; i++) {
      const y = rand() * h * 0.4;
      c.globalAlpha = 0.4 + rand() * 0.6;
      c.fillStyle = '#fff6d8';
      c.fillRect(rand() * w, y, 2, 2);
    }
    c.globalAlpha = 1;
    // The moon, with a couple of craters.
    c.shadowColor = '#fff3c2';
    c.shadowBlur = 30;
    c.fillStyle = '#fff3c2';
    c.beginPath();
    c.arc(w * 0.62, h * 0.16, 22, 0, Math.PI * 2);
    c.fill();
    c.shadowBlur = 0;
    c.fillStyle = '#e8d9a0';
    for (const [dx, dy, r] of [
      [-7, -5, 5],
      [8, 6, 4],
    ] as const) {
      c.beginPath();
      c.arc(w * 0.62 + dx, h * 0.16 + dy, r, 0, Math.PI * 2);
      c.fill();
    }
  });
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(150, 32, 16),
    noOutline(
      new THREE.MeshBasicMaterial({
        map: tex,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      }),
    ),
  );
  sky.name = 'sky';
  sky.renderOrder = -1;
  // The city round the horizon, moving with the sky.
  sky.add(buildCityBand());
  return sky;
}
