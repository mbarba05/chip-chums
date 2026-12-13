/**
 * The town around the casino, built from the shared layout: Maple Lane (a
 * street of houses off the west end of Main Street) and Chip Park (lawns, a
 * fountain, a pond and benches) off the east end. Main Street itself, its
 * shops and lamps are built with the rest of the street in outside.ts.
 *
 * Everything here is static, so it's merged into few meshes where it's cheap
 * to do so; the houses are simple boxes with a roof, a door and windows.
 */
import {
  DEALERSHIP,
  FOUNTAIN,
  HOUSES,
  MAPLE_LANE,
  PARK,
  PARK_GATE,
  PARK_TREES,
  POND,
  ROAD,
  STREET,
  type AreaLayout,
  type House,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';
import { buildCarMesh } from './carFleet';

export function buildTown(layout: AreaLayout): THREE.Group {
  const g = new THREE.Group();
  g.name = 'town';
  addMapleLane(g);
  for (const house of HOUSES) addHouse(g, house);
  addPark(g, layout);
  addDealership(g);
  return g;
}

// ------------------------------------------------------------------ Chip Motors

/** The car dealership: a glass showroom with cars on display, its door onto the sidewalk. */
function addDealership(g: THREE.Group): void {
  const { x, width, minZ, maxZ } = DEALERSHIP;
  const depth = maxZ - minZ;
  const height = 6.5;
  const cz = (minZ + maxZ) / 2;
  const wall = toon('#f3f0ff');
  const trim = toon('#4b8bff');
  // Back and side walls, a roof, and a shiny floor.
  addMesh(g, new THREE.BoxGeometry(width, height, 0.4), wall, { x, y: height / 2, z: minZ });
  for (const s of [-1, 1])
    addMesh(g, new THREE.BoxGeometry(0.4, height, depth), wall, {
      x: x + (s * width) / 2,
      y: height / 2,
      z: cz,
    });
  addMesh(g, new THREE.BoxGeometry(width + 0.8, 0.5, depth + 0.8), trim, {
    x,
    y: height + 0.25,
    z: cz,
  });
  flat(g, width, depth, noOutline(toon('#d8d4e6')), x, cz, 0.02);
  // The glass front, in panes, with a door in the middle.
  const glass = noOutline(
    new THREE.MeshBasicMaterial({
      color: '#bfeaff',
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    }),
  );
  const front = addMesh(g, new THREE.PlaneGeometry(width, height), glass, {
    x,
    y: height / 2,
    z: maxZ,
  });
  front.castShadow = false;
  for (let px = -width / 2; px <= width / 2 + 0.01; px += 4)
    addMesh(g, new THREE.BoxGeometry(0.2, height, 0.2), trim, {
      x: x + px,
      y: height / 2,
      z: maxZ,
    });
  addMesh(g, new THREE.BoxGeometry(2.4, 0.2, 0.25), trim, { x, y: 3.4, z: maxZ });
  // Cars on display, turned to show off.
  const display = [
    { model: 'roadster', color: '#e8414b', dx: -7, turn: 0.6 },
    { model: 'pickup', color: '#2fae64', dx: 0, turn: Math.PI / 2 },
    { model: 'bubble', color: '#6fd3ff', dx: 7, turn: -0.6 },
  ] as const;
  for (const d of display) {
    const car = buildCarMesh(d.model, d.color).root;
    car.position.set(x + d.dx, 0.05, cz + 1);
    car.rotation.y = d.turn;
    g.add(car);
    // A turntable under each.
    const disc = flat(g, 1, 1, noOutline(toon('#ffc83d')), x + d.dx, cz + 1, 0.03);
    disc.geometry = new THREE.CircleGeometry(3.2, 32);
  }
  // The big sign on the roof.
  const sign = canvasTexture(768, 160, (c, w, h) => {
    c.beginPath();
    c.roundRect(6, 6, w - 12, h - 12, 36);
    c.fillStyle = '#4b8bff';
    c.fill();
    c.lineWidth = 8;
    c.strokeStyle = PALETTE.gold;
    c.stroke();
    c.font = `900 84px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.fillText('🚗 CHIP MOTORS', w / 2, h / 2 + 4);
  });
  const board = addMesh(
    g,
    new THREE.PlaneGeometry(14, 2.9),
    noOutline(new THREE.MeshBasicMaterial({ map: sign, transparent: true })),
    { x, y: height + 2, z: maxZ - 0.5 },
  );
  board.castShadow = false;
  // Bunting: little flags strung along the front.
  const colors = ['#e8414b', '#ffc83d', '#4b8bff', '#2fae64'];
  for (let i = 0; i < 16; i++) {
    const flag = addMesh(
      g,
      new THREE.ConeGeometry(0.3, 0.6, 3),
      noOutline(toon(colors[i % colors.length]!)),
      { x: x - width / 2 + 0.8 + i * ((width - 1.6) / 15), y: height - 0.6, z: maxZ + 0.3 },
    );
    flag.rotation.x = Math.PI;
    flag.castShadow = false;
  }
}

/** A flat, unlit-by-shadow plane lying on the ground. */
function flat(
  g: THREE.Group,
  w: number,
  d: number,
  material: THREE.Material,
  x: number,
  z: number,
  y: number,
): THREE.Mesh {
  const m = addMesh(g, new THREE.PlaneGeometry(w, d), material, { x, y, z });
  m.rotation.x = -Math.PI / 2;
  m.castShadow = false;
  return m;
}

const sidewalkTexture = (repeat: [number, number]) =>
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

// ------------------------------------------------------------------ Maple Lane

function addMapleLane(g: THREE.Group): void {
  const { x, roadWidth, sidewalk, maxZ } = MAPLE_LANE;
  // The lane's road starts at Main Street's far curb and crosses its far sidewalk.
  const minZ = ROAD.maxZ;
  const length = maxZ - minZ;
  const asphalt = canvasTexture(
    128,
    256,
    (c, w, h) => {
      c.fillStyle = '#2e2a3a';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffd84d';
      c.fillRect(w / 2 - 3, 0, 6, h * 0.55);
      c.fillStyle = '#d8d4e6';
      c.fillRect(6, 0, 4, h);
      c.fillRect(w - 10, 0, 4, h);
    },
    [1, length / 8],
  );
  flat(
    g,
    roadWidth,
    length,
    noOutline(toon('#ffffff', { map: asphalt })),
    x,
    minZ + length / 2,
    0.006,
  );
  // Sidewalks either side, from Main Street's sidewalk up the lane.
  const walkStart = STREET.maxZ - 0.2;
  const walkLength = maxZ - walkStart;
  for (const side of [-1, 1]) {
    flat(
      g,
      sidewalk,
      walkLength,
      noOutline(toon('#ffffff', { map: sidewalkTexture([sidewalk / 2, walkLength / 2]) })),
      x + side * (roadWidth / 2 + sidewalk / 2),
      walkStart + walkLength / 2,
      0.005,
    );
    addMesh(g, new THREE.BoxGeometry(0.3, 0.08, walkLength), toon('#b9b4cc'), {
      x: x + side * (roadWidth / 2),
      y: 0.04,
      z: walkStart + walkLength / 2,
    }).castShadow = false;
  }
  // A street sign at the corner.
  const sign = canvasTexture(256, 64, (c, w, h) => {
    c.fillStyle = '#2f9a57';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 4;
    c.strokeRect(4, 4, w - 8, h - 8);
    c.font = `900 34px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.fillText('MAPLE LN', w / 2, h / 2 + 2);
  });
  const corner = { x: x + roadWidth / 2 + sidewalk - 0.5, z: STREET.maxZ + 0.5 };
  addMesh(g, new THREE.CylinderGeometry(0.07, 0.07, 3.6, 8), toon('#2a1838'), {
    ...corner,
    y: 1.8,
  });
  const plate = addMesh(
    g,
    new THREE.PlaneGeometry(2, 0.5),
    noOutline(toon('#ffffff', { map: sign, side: THREE.DoubleSide })),
    { ...corner, y: 3.4 },
  );
  plate.rotation.y = Math.PI / 2;
  addLaneEnd(g, x, maxZ, roadWidth + sidewalk * 2);
}

/** A white fence and a turning circle sign at the top of the lane. */
function addLaneEnd(g: THREE.Group, x: number, z: number, width: number): void {
  const white = toon('#f3f0ff');
  for (let px = -width / 2; px <= width / 2 + 0.01; px += 1)
    addMesh(g, new THREE.BoxGeometry(0.14, 1.1, 0.14), white, { x: x + px, y: 0.55, z: z + 0.3 });
  for (const y of [0.4, 0.85])
    addMesh(g, new THREE.BoxGeometry(width, 0.1, 0.08), white, { x, y, z: z + 0.3 });
}

/** A cartoon house facing the lane: a painted box, a roof, a door, windows and a path. */
function addHouse(g: THREE.Group, house: House): void {
  const width = 9; // along the lane (z)
  const depth = 8; // away from it (x)
  const height = 4.6;
  const h = new THREE.Group();
  h.position.set(house.x, 0, house.z);
  // Built facing +x, then turned to face the lane.
  h.rotation.y = house.facing === 1 ? 0 : Math.PI;
  addMesh(h, new THREE.BoxGeometry(depth, height, width), toon(house.color), { y: height / 2 });
  // A gable roof: a triangular prism along z.
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-depth / 2 - 0.6, 0);
  roofShape.lineTo(depth / 2 + 0.6, 0);
  roofShape.lineTo(0, 2.8);
  roofShape.closePath();
  const roof = addMesh(
    h,
    new THREE.ExtrudeGeometry(roofShape, { depth: width + 0.8, bevelEnabled: false }),
    toon(house.roof),
    { y: height, z: -(width + 0.8) / 2 },
  );
  roof.castShadow = true;
  // A chimney.
  addMesh(h, new THREE.BoxGeometry(0.9, 2, 0.9), toon('#8a3b2a'), {
    x: -1.6,
    y: height + 2,
    z: 2.6,
  });
  // The front: door, windows, a step and a little porch light.
  const front = depth / 2 + 0.02;
  const door = addMesh(h, new THREE.PlaneGeometry(1.5, 2.6), noOutline(toon('#5a3420')), {
    x: front,
    y: 1.3,
  });
  door.rotation.y = Math.PI / 2;
  const knob = addMesh(h, new THREE.SphereGeometry(0.08, 8, 6), toon(PALETTE.gold), {
    x: front + 0.04,
    y: 1.3,
    z: 0.5,
  });
  knob.castShadow = false;
  const glow = noOutline(new THREE.MeshBasicMaterial({ color: '#ffe7a0' }));
  for (const wz of [-2.8, 2.8]) {
    const win = addMesh(h, new THREE.PlaneGeometry(1.8, 1.4), glow, { x: front, y: 2.6, z: wz });
    win.rotation.y = Math.PI / 2;
    const frame = addMesh(h, new THREE.BoxGeometry(0.08, 1.6, 2), toon('#ffffff'), {
      x: front - 0.03,
      y: 2.6,
      z: wz,
    });
    frame.castShadow = false;
    // Shutters.
    for (const s of [-1, 1])
      addMesh(h, new THREE.BoxGeometry(0.1, 1.5, 0.45), toon(house.roof), {
        x: front + 0.03,
        y: 2.6,
        z: wz + s * 1.2,
      }).castShadow = false;
  }
  addMesh(h, new THREE.BoxGeometry(1.2, 0.2, 2.2), toon('#b9b4cc'), { x: front + 0.6, y: 0.1 });
  addMesh(h, new THREE.SphereGeometry(0.16, 10, 8), glow, { x: front + 0.15, y: 2.9, z: -1.1 });
  // A path from the door to the sidewalk, and a mailbox by it.
  const pathLength =
    Math.abs(house.x - MAPLE_LANE.x) - MAPLE_LANE.roadWidth / 2 - MAPLE_LANE.sidewalk - depth / 2;
  flat(h, pathLength, 1.4, noOutline(toon('#b9b4cc')), front + pathLength / 2, 0, 0.01);
  const post = toon(PALETTE.woodDark);
  addMesh(h, new THREE.BoxGeometry(0.12, 1.1, 0.12), post, {
    x: front + pathLength - 0.6,
    y: 0.55,
    z: 1.4,
  });
  addMesh(h, new THREE.BoxGeometry(0.6, 0.4, 0.35), toon(house.roof), {
    x: front + pathLength - 0.6,
    y: 1.25,
    z: 1.4,
  });
  // A picket fence along the front of the yard, open at the path.
  const white = toon('#f3f0ff');
  const fenceX = front + pathLength - 0.2;
  for (let pz = -width / 2 - 1; pz <= width / 2 + 1.01; pz += 0.7) {
    if (Math.abs(pz) < 1) continue;
    addMesh(h, new THREE.BoxGeometry(0.1, 0.8, 0.1), white, { x: fenceX, y: 0.4, z: pz });
  }
  // Bushes either side of the door.
  const leaf = toon('#3fbf6e');
  for (const bz of [-1.6, 1.6])
    addMesh(h, new THREE.IcosahedronGeometry(0.55, 0), leaf, { x: front + 0.5, y: 0.4, z: bz });
  // The house number, above the door.
  const number = canvasTexture(64, 64, (c, w, hh) => {
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(w / 2, hh / 2, w / 2 - 2, 0, Math.PI * 2);
    c.fill();
    c.font = `900 34px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.ink;
    c.fillText(house.id.replace('house-', ''), w / 2, hh / 2 + 2);
  });
  const plate = addMesh(
    h,
    new THREE.PlaneGeometry(0.55, 0.55),
    noOutline(new THREE.MeshBasicMaterial({ map: number, transparent: true })),
    { x: front + 0.01, y: 2.95 },
  );
  plate.rotation.y = Math.PI / 2;
  g.add(h);
}

// ------------------------------------------------------------------ Chip Park

function addPark(g: THREE.Group, layout: AreaLayout): void {
  const w = PARK.maxX - PARK.minX;
  const d = PARK.maxZ - PARK.minZ;
  const cx = (PARK.minX + PARK.maxX) / 2;
  const cz = (PARK.minZ + PARK.maxZ) / 2;
  // Brighter lawn, mowed in stripes.
  const lawn = canvasTexture(
    64,
    64,
    (c, cw, ch) => {
      c.fillStyle = '#2f6b45';
      c.fillRect(0, 0, cw, ch);
      c.fillStyle = '#33744b';
      c.fillRect(0, 0, cw / 2, ch);
    },
    [w / 4, 1],
  );
  flat(g, w, d, noOutline(toon('#ffffff', { map: lawn })), cx, cz, 0.003);
  // Paths: from the gate to the fountain, then round it and out to the pond.
  const path = noOutline(toon('#c9b98f'));
  const gateX = (PARK_GATE.minX + PARK_GATE.maxX) / 2;
  flat(g, 3, FOUNTAIN.z - PARK_GATE.minZ, path, gateX, (PARK_GATE.minZ + FOUNTAIN.z) / 2, 0.006);
  const ring = new THREE.Mesh(new THREE.RingGeometry(FOUNTAIN.r + 1.2, FOUNTAIN.r + 4.2, 40), path);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(FOUNTAIN.x, 0.007, FOUNTAIN.z);
  g.add(ring);
  const toPond = new THREE.Vector2(POND.x - FOUNTAIN.x, POND.z - FOUNTAIN.z);
  const pondPath = flat(
    g,
    2.4,
    toPond.length(),
    path,
    (POND.x + FOUNTAIN.x) / 2,
    (POND.z + FOUNTAIN.z) / 2,
    0.006,
  );
  pondPath.rotation.z = -Math.atan2(toPond.x, toPond.y);

  addFountain(g);
  addPond(g);
  const leaf = toon('#3fbf6e');
  const dark = toon('#2f9a57');
  for (const t of PARK_TREES) {
    addMesh(g, new THREE.CylinderGeometry(0.35, 0.45, 2.8, 8), toon(PALETTE.woodDark), {
      x: t.x,
      y: 1.4,
      z: t.z,
    });
    addMesh(g, new THREE.IcosahedronGeometry(2.3, 0), leaf, { x: t.x, y: 4, z: t.z });
    addMesh(g, new THREE.IcosahedronGeometry(1.5, 0), dark, { x: t.x + 0.7, y: 5.4, z: t.z - 0.3 });
  }
  for (const seat of layout.seats) if (seat.kind === 'bench') addBenchSeat(g, seat);
  addParkHedges(g);
  addParkSign(g, gateX);
}

function addFountain(g: THREE.Group): void {
  const stone = toon('#d8d4e6');
  const water = noOutline(toon('#5fc8ff', { transparent: true, opacity: 0.85 }));
  const { x, z, r } = FOUNTAIN;
  addMesh(g, new THREE.CylinderGeometry(r, r + 0.2, 0.8, 32), stone, { x, y: 0.4, z });
  flat(g, 1, 1, water, x, z, 0.82).geometry = new THREE.CircleGeometry(r - 0.3, 32);
  addMesh(g, new THREE.CylinderGeometry(0.35, 0.5, 2.2, 12), stone, { x, y: 1.6, z });
  addMesh(g, new THREE.CylinderGeometry(1.3, 0.4, 0.4, 20), stone, { x, y: 2.7, z });
  // A jet of water from the top bowl, splashing back down.
  const jet = noOutline(toon('#bfeaff', { transparent: true, opacity: 0.7 }));
  addMesh(g, new THREE.CylinderGeometry(0.1, 0.16, 1.4, 10), jet, { x, y: 3.6, z }).castShadow =
    false;
  addMesh(g, new THREE.SphereGeometry(0.32, 12, 8), jet, { x, y: 4.3, z }).castShadow = false;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addMesh(g, new THREE.SphereGeometry(0.14, 8, 6), jet, {
      x: x + Math.sin(a) * 0.9,
      y: 3.1,
      z: z + Math.cos(a) * 0.9,
    }).castShadow = false;
  }
}

function addPond(g: THREE.Group): void {
  const { x, z, r } = POND;
  const rim = new THREE.Mesh(
    new THREE.RingGeometry(r - 0.2, r + 0.5, 40),
    noOutline(toon('#9a8f7a')),
  );
  rim.rotation.x = -Math.PI / 2;
  rim.position.set(x, 0.012, z);
  g.add(rim);
  const water = flat(g, 1, 1, noOutline(toon('#3a8fd0')), x, z, 0.01);
  water.geometry = new THREE.CircleGeometry(r - 0.2, 40);
  // Lily pads.
  const pad = noOutline(toon('#3fbf6e'));
  for (const [dx, dz] of [
    [1.2, 0.8],
    [-1.6, -0.4],
    [0.2, -2],
    [-0.4, 1.9],
  ] as const) {
    const lily = flat(g, 1, 1, pad, x + dx, z + dz, 0.02);
    lily.geometry = new THREE.CircleGeometry(0.45, 12, 0.3, Math.PI * 1.8);
  }
}

/** One seat of a park bench: two seats side by side make a bench. */
function addBenchSeat(g: THREE.Group, seat: { x: number; z: number; rotY: number }): void {
  const b = new THREE.Group();
  b.position.set(seat.x, 0, seat.z);
  b.rotation.y = seat.rotY;
  const wood = toon('#b5651d');
  const iron = toon('#2a1838');
  addMesh(b, new THREE.BoxGeometry(1.25, 0.1, 0.6), wood, { y: 0.5 });
  addMesh(b, new THREE.BoxGeometry(1.25, 0.5, 0.08), wood, { y: 0.85, z: -0.32 });
  for (const lx of [-0.55, 0.55])
    addMesh(b, new THREE.BoxGeometry(0.08, 0.5, 0.55), iron, { x: lx, y: 0.25 });
  g.add(b);
}

/** Hedges round the park, open at the gate. */
function addParkHedges(g: THREE.Group): void {
  const leaf = toon('#3fbf6e');
  const dark = toon('#2f9a57');
  const bush = (x: number, z: number, i: number) =>
    addMesh(g, new THREE.IcosahedronGeometry(0.7, 0), i % 2 ? leaf : dark, { x, y: 0.5, z });
  let i = 0;
  const frontZ = PARK.minZ - 0.9;
  for (let x = PARK.minX - 0.6; x <= PARK.maxX + 0.6; x += 1.3)
    if (x < PARK_GATE.minX - 0.4 || x > PARK_GATE.maxX + 0.4) bush(x, frontZ, i++);
  for (let x = PARK.minX - 0.6; x <= PARK.maxX + 0.6; x += 1.3) bush(x, PARK.maxZ + 0.6, i++);
  for (const x of [PARK.minX - 0.7, PARK.maxX + 0.7])
    for (let z = frontZ; z <= PARK.maxZ + 0.6; z += 1.3) bush(x, z, i++);
}

function addParkSign(g: THREE.Group, gateX: number): void {
  const sign = canvasTexture(512, 128, (c, w, h) => {
    c.beginPath();
    c.roundRect(6, 6, w - 12, h - 12, 30);
    c.fillStyle = '#2f9a57';
    c.fill();
    c.lineWidth = 8;
    c.strokeStyle = PALETTE.gold;
    c.stroke();
    c.font = `900 62px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.cream;
    c.fillText('🌳 CHIP PARK', w / 2, h / 2 + 3);
  });
  const wood = toon(PALETTE.woodDark);
  const z = PARK.minZ - 0.9;
  for (const side of [-1, 1])
    addMesh(g, new THREE.BoxGeometry(0.3, 3.6, 0.3), wood, {
      x: gateX + side * ((PARK_GATE.maxX - PARK_GATE.minX) / 2 + 0.3),
      y: 1.8,
      z,
    });
  // Two faces back to back, so it reads the right way round from the street and the park.
  for (const turn of [Math.PI, 0]) {
    const plate = addMesh(
      g,
      new THREE.PlaneGeometry(PARK_GATE.maxX - PARK_GATE.minX + 0.6, 1.8),
      noOutline(new THREE.MeshBasicMaterial({ map: sign, transparent: true })),
      { x: gateX, y: 3.4, z: z + (turn ? -0.02 : 0.02) },
    );
    plate.rotation.y = turn;
  }
}
