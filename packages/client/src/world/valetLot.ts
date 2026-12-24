/**
 * Where the jobs are: the job board beside the casino's doors, the valet
 * drive (a half circle in off Main Street to the doors, round a flowerbed) with
 * its stand, and the valet lot west of the food court, its bays painted and numbered.
 */
import {
  JOB_BOARD,
  VALET_BAYS,
  VALET_BAY_DEPTH,
  VALET_BAY_WIDTH,
  VALET_CURB_ZONE,
  VALET_DRIVE,
  VALET_GAP,
  VALET_LOT,
  VALET_PICKUP,
  VALET_STAND,
  ROAD,
  STREET,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { finish, plant, type Finish } from '../style/finish';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';

/** Pixels per meter on the painted lot. */
const PX = 32;

export function buildValetLot(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'valet';
  addLot(g);
  addDrive(g);
  addStand(g);
  addPickup(g);
  addJobBoard(g);
  return g;
}

/**
 * The valet pick-up: a red box painted along the far curb of Main Street, lettered, with a
 * sign on the sidewalk, where fetched cars wait for their guests.
 */
function addPickup(g: THREE.Group): void {
  const P = VALET_PICKUP;
  const w = P.maxX - P.minX;
  const d = 2.9;
  const paint = canvasTexture(w * PX, d * PX, (c, cw, ch) => {
    c.strokeStyle = '#e8414b';
    c.lineWidth = 8;
    c.strokeRect(4, 4, cw - 8, ch - 8);
    // Hatching at each end, like a loading zone.
    c.lineWidth = 4;
    for (const end of [0, cw - 40])
      for (let i = -2; i < 6; i++) {
        c.beginPath();
        c.moveTo(end + i * 10, ch);
        c.lineTo(end + i * 10 + 30, 0);
        c.stroke();
      }
    c.fillStyle = '#ffffff';
    c.font = `900 34px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('VALET PICK-UP', cw / 2, ch / 2 + 2);
  });
  // Above the road and its lane paint (clear of both, or they flicker).
  flat(
    g,
    w,
    d,
    noOutline(toon('#ffffff', { map: paint, transparent: true, depthWrite: false })),
    (P.minX + P.maxX) / 2,
    ROAD.maxZ - d / 2,
    0.018,
  ).rotation.z = Math.PI; // read from the road, as it was on the near curb
  // A sign on the sidewalk at the east end, the front of the box (you pull in heading east).
  const x = P.maxX - 0.8;
  const z = ROAD.maxZ + 0.7;
  addMesh(g, new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8), toon('#2a1838'), { x, y: 1.2, z });
  const sign = canvasTexture(256, 160, (c, sw, sh) => {
    c.fillStyle = '#e8414b';
    c.beginPath();
    c.roundRect(4, 4, sw - 8, sh - 8, 18);
    c.fill();
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 64px ${FONT}`;
    c.fillText('🅿️', sw / 2, 52);
    c.font = `900 34px ${FONT}`;
    c.fillText('VALET PICK-UP', sw / 2, 118);
  });
  const material = noOutline(new THREE.MeshBasicMaterial({ map: sign, transparent: true }));
  // Two faces back to back, clear of each other: readable from the street and the sidewalk.
  for (const turn of [0, Math.PI]) {
    const face = addMesh(g, new THREE.PlaneGeometry(0.9, 0.56), material, {
      x,
      y: 2.55,
      z: z + (turn ? -0.08 : 0.08),
    });
    face.rotation.y = turn;
    face.castShadow = false;
  }
  addMesh(g, new THREE.BoxGeometry(0.94, 0.6, 0.1), toon('#2a1838'), { x, y: 2.55, z });
}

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

function addLot(g: THREE.Group): void {
  // Paved up to the sidewalk (the lot's ground runs on under it, for cars turning in).
  const L = { ...VALET_LOT, maxZ: STREET.minZ };
  const w = L.maxX - L.minX;
  const d = L.maxZ - L.minZ;
  // Canvas x runs with world x; canvas y with world z (the top is the back of the lot).
  const paint = canvasTexture(w * PX, d * PX, (c) => {
    c.fillStyle = '#2e2a3a';
    c.fillRect(0, 0, w * PX, d * PX);
    const px = (x: number) => (x - L.minX) * PX;
    const pz = (z: number) => (z - L.minZ) * PX;
    c.strokeStyle = '#d8d4e6';
    c.lineWidth = 5;
    const top = VALET_BAYS[0]!.z - VALET_BAY_DEPTH / 2;
    const bottom = VALET_BAYS[0]!.z + VALET_BAY_DEPTH / 2;
    for (const b of VALET_BAYS)
      for (const side of [-1, 1]) {
        const x = px(b.x + (side * VALET_BAY_WIDTH) / 2);
        c.beginPath();
        c.moveTo(x, pz(top));
        c.lineTo(x, pz(bottom));
        c.stroke();
      }
    c.font = `900 ${1.3 * PX}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffd84d';
    for (const b of VALET_BAYS) c.fillText(String(b.number), px(b.x), pz(bottom - 1));
    // VALET across the aisle, readable driving in.
    c.font = `900 ${1.6 * PX}px ${FONT}`;
    c.fillStyle = 'rgba(216, 212, 230, 0.8)';
    c.fillText('VALET', w * PX * 0.5, pz(bottom + 2.6));
  });
  flat(
    g,
    w,
    d,
    noOutline(finish(toon('#ffffff', { map: paint }), 'linedRoad')),
    (L.minX + L.maxX) / 2,
    (L.minZ + L.maxZ) / 2,
    0.006,
  );

  // A low wall round the back and sides (the front opens onto the sidewalk).
  const wall = toon('#8a6e9e');
  const h = 0.6;
  addMesh(g, new THREE.BoxGeometry(w + 0.6, h, 0.3), wall, {
    x: (L.minX + L.maxX) / 2,
    y: h / 2,
    z: L.minZ - 0.15,
  });
  for (const x of [L.minX - 0.15, L.maxX + 0.15])
    addMesh(g, new THREE.BoxGeometry(0.3, h, d - 1.6), wall, {
      x,
      y: h / 2,
      z: L.minZ + (d - 1.6) / 2,
    });

  // A sign at the entrance.
  const sign = canvasTexture(256, 128, (c, cw, ch) => {
    c.fillStyle = PALETTE.red;
    c.fillRect(0, 0, cw, ch);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 6;
    c.strokeRect(6, 6, cw - 12, ch - 12);
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 46px ${FONT}`;
    c.fillText('🅿 VALET', cw / 2, ch / 2 - 18);
    c.font = `700 24px ${FONT}`;
    c.fillText('STAFF ONLY', cw / 2, ch / 2 + 30);
  });
  const post = toon('#2a1838');
  const sx = L.maxX + 0.9;
  const sz = L.maxZ - 3;
  addMesh(g, new THREE.CylinderGeometry(0.08, 0.08, 2.6, 8), post, { x: sx, y: 1.3, z: sz });
  const board = addMesh(g, new THREE.BoxGeometry(1.84, 0.94, 0.06), post, { x: sx, y: 2.9, z: sz });
  board.rotation.y = 0;
  const face = noOutline(toon('#ffffff', { map: sign }));
  for (const back of [0, Math.PI]) {
    const plate = addMesh(g, new THREE.PlaneGeometry(1.8, 0.9), face, {
      x: sx,
      y: 2.9,
      z: sz + Math.cos(back) * 0.07, // well clear of the board, or the faces flicker
    });
    plate.rotation.y = back;
  }
}

/** The valet stand, by the front doors: a podium under a striped umbrella. */
function addStand(g: THREE.Group): void {
  const { x, z } = VALET_STAND;
  addMesh(g, new THREE.BoxGeometry(0.9, 1.1, 0.6), toon(PALETTE.woodDark), { x, y: 0.55, z });
  addMesh(g, new THREE.BoxGeometry(1.05, 0.08, 0.75), toon(PALETTE.wood), { x, y: 1.14, z });
  const label = canvasTexture(128, 64, (c, w, h) => {
    c.fillStyle = PALETTE.red;
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffffff';
    c.font = `900 34px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('VALET', w / 2, h / 2 + 2);
  });
  addMesh(g, new THREE.PlaneGeometry(0.8, 0.4), noOutline(toon('#ffffff', { map: label })), {
    x,
    y: 0.75,
    z: z + 0.34,
  });
  // The umbrella: a pole and a striped cone.
  addMesh(g, new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6), toon('#d8d4e6'), {
    x: x - 0.6,
    y: 1.3,
    z,
  });
  const stripes = canvasTexture(128, 8, (c, w, h) => {
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 ? '#ffffff' : PALETTE.red;
      c.fillRect((i * w) / 8, 0, w / 8, h);
    }
  });
  addMesh(
    g,
    new THREE.ConeGeometry(1.4, 0.6, 16, 1, true),
    toon('#ffffff', { map: stripes, side: THREE.DoubleSide }),
    {
      x: x - 0.6,
      y: 2.75,
      z,
    },
  );
}

/** A job board: a cork board on legs, with notices pinned to it (facing +z). */
export function addJobBoard(
  g: THREE.Group,
  { x, z } = JOB_BOARD,
  notes: Array<{ color: string; lines: string[] }> = [
    { color: '#fff4b8', lines: ['VALET', 'NOW HIRING!', '🅿️ 🚗'] },
    { color: '#c8f0ff', lines: ['MAIL? SEE', 'THE POST', 'OFFICE 📮'] },
  ],
): void {
  const wood = toon(PALETTE.woodDark);
  for (const dx of [-1, 1])
    addMesh(g, new THREE.BoxGeometry(0.12, 2.4, 0.12), wood, { x: x + dx * 1.05, y: 1.2, z });
  addMesh(g, new THREE.BoxGeometry(2.4, 1.5, 0.1), wood, { x, y: 1.75, z });
  const cork = canvasTexture(256, 160, (c, w, h) => {
    c.fillStyle = '#c99a5b';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffffff';
    c.font = `900 30px ${FONT}`;
    c.textAlign = 'center';
    c.fillStyle = '#2a1838';
    c.fillText('JOBS', w / 2, 32);
    const note = (nx: number, ny: number, tilt: number, color: string, lines: string[]) => {
      c.save();
      c.translate(nx, ny);
      c.rotate(tilt);
      c.fillStyle = color;
      c.fillRect(-52, -38, 104, 76);
      c.fillStyle = PALETTE.red;
      c.beginPath();
      c.arc(0, -32, 5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#2a1838';
      c.font = `800 15px ${FONT}`;
      lines.forEach((l, i) => c.fillText(l, 0, -6 + i * 18));
      c.restore();
    };
    note(70, 100, -0.06, notes[0]!.color, notes[0]!.lines);
    note(186, 102, 0.05, notes[1]!.color, notes[1]!.lines);
  });
  addMesh(g, new THREE.PlaneGeometry(2.3, 1.4), noOutline(toon('#ffffff', { map: cork })), {
    x,
    y: 1.75,
    z: z + 0.1, // well clear of the board behind it, or the two flicker
  });
}

/**
 * A band of an ellipse centered on the drive, from the inner ellipse out to the outer one,
 * over the casino's half (angles 0 to PI, 0 east), flat on the ground at height y.
 */
function ellipseBand(
  inner: { rx: number; rz: number },
  outer: { rx: number; rz: number },
  a0 = 0,
  a1 = Math.PI,
  steps = 48,
): THREE.BufferGeometry {
  const { x, z } = VALET_DRIVE;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    pos.push(x + inner.rx * c, 0, z - inner.rz * sn, x + outer.rx * c, 0, z - outer.rz * sn);
    if (i < steps) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); // facing up
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** One side of the island, its edge `inset` in from the curb's, with rounded corners. */
function islandHalf(side: number, inset: number): THREE.BufferGeometry {
  const { x, z } = VALET_DRIVE;
  const [rx, rz] = [VALET_ISLAND.rx - inset, VALET_ISLAND.rz - inset];
  const [from, front] = [VALET_GAP + 0.15 + inset, inset];
  const deep = (u: number) => rz * Math.sqrt(Math.max(0, 1 - (u / rx) ** 2));
  const r = 0.3;
  const shape = new THREE.Shape();
  shape.moveTo(from + r, front);
  shape.lineTo(rx - 0.25, front);
  shape.quadraticCurveTo(rx, front, rx - 0.12, Math.max(front, deep(rx - 0.12)));
  for (let k = 1; k <= 16; k++) {
    const u = rx - 0.12 + ((from + r - rx + 0.12) * k) / 16;
    shape.lineTo(u, Math.max(front, deep(u)));
  }
  shape.quadraticCurveTo(from, deep(from), from, deep(from) - r);
  shape.lineTo(from, front + r);
  shape.quadraticCurveTo(from, front, from + r, front);
  const flatShape = new THREE.ShapeGeometry(shape, 6);
  const p = flatShape.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setXYZ(i, x + side * p.getX(i), 0, z - p.getY(i));
  const index = flatShape.getIndex()!;
  // Mirrored, the triangles wind the other way: keep them facing up.
  if (side < 0)
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i);
      index.setX(i, index.getX(i + 1));
      index.setX(i + 1, a);
    }
  flatShape.computeVertexNormals();
  return flatShape;
}

/** The island in the middle of the drive. */
export const VALET_ISLAND = { rx: 6, rz: 1 };

/**
 * The valet drive: asphalt in a half circle from Main Street to the front doors and back,
 * its edge curbed (red along the doors, where guests stop), round a flowerbed island.
 */
function addDrive(g: THREE.Group): void {
  const D = VALET_DRIVE;
  const outer = { rx: D.rx, rz: D.rz };
  const band = (geo: THREE.BufferGeometry, color: string, y: number, look: Finish = 'paint') => {
    const m = new THREE.Mesh(geo, noOutline(finish(toon(color), look)));
    m.position.y = y;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  band(ellipseBand({ rx: 0, rz: 0 }, outer), '#2e2a3a', 0.007, 'road');
  // A lane line round the middle, dashed.
  for (let i = 0; i < 14; i++) {
    const a = ((i + 0.25) / 14) * Math.PI;
    band(
      ellipseBand(
        { rx: (D.rx + VALET_ISLAND.rx) / 2 + 2.6, rz: (D.rz + VALET_ISLAND.rz) / 2 + 0.6 },
        { rx: (D.rx + VALET_ISLAND.rx) / 2 + 2.75, rz: (D.rz + VALET_ISLAND.rz) / 2 + 0.75 },
        a,
        a + Math.PI / 28,
        4,
      ),
      '#d8d4e6',
      0.009,
    );
  }
  // The curb round the outside, red where guests stop at the doors.
  const edge = { rx: D.rx + 0.3, rz: D.rz + 0.3 };
  const doors = Math.acos(8 / D.rx); // the stretch within 8 m of the middle
  band(ellipseBand(outer, edge), '#b9b4cc', 0.05, 'concrete');
  band(ellipseBand(outer, edge, doors, Math.PI - doors, 24), PALETTE.red, 0.055);
  // The island, in two halves with the crosswalk running on between them to the doors: raised
  // beds of grass with flowers and a little hedge, their curbs rounded.
  for (const side of [-1, 1]) {
    band(islandHalf(side, 0), '#b9b4cc', 0.1, 'concrete');
    band(islandHalf(side, 0.2), '#4fbf5a', 0.12, 'grass');
  }
  const zebra = finish(toon('#f3f0ff'), 'paint');
  for (let i = 0; i < 4; i++)
    flat(g, 0.62, D.rz - 0.5, noOutline(zebra), D.x - 1.5 + i, D.z - (D.rz - 0.5) / 2, 0.0095);
  const leaf = finish(toon('#2f9a4a'), 'hidden');
  const petals = ['#ff7aa8', '#ffd84d', '#f3f0ff', '#b58cff'].map((c) => toon(c));
  for (let i = 0; i < 9; i++) {
    const lx = (i - 4) * 1.15;
    if (Math.abs(lx) < VALET_GAP) continue; // the way through to the doors
    const depth = VALET_ISLAND.rz * Math.sqrt(Math.max(0, 1 - (lx / VALET_ISLAND.rx) ** 2));
    const bush = addMesh(g, new THREE.SphereGeometry(0.34, 10, 8), leaf, {
      x: D.x + lx,
      y: 0.32,
      z: D.z - depth * 0.45,
    });
    plant(bush, 'bush', 0.32);
    addMesh(g, new THREE.SphereGeometry(0.12, 8, 6), petals[i % petals.length]!, {
      x: D.x + lx + 0.22,
      y: 0.56,
      z: D.z - depth * 0.45 - 0.12,
    });
  }
  // VALET painted at the doors, readable as you drive in.
  const words = canvasTexture(256, 64, (c, w, h) => {
    c.fillStyle = '#ffffff';
    c.font = `900 44px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('VALET', w / 2, h / 2 + 2);
  });
  const text = flat(
    g,
    3.2,
    0.8,
    noOutline(toon('#ffffff', { map: words, transparent: true, opacity: 0.85 })),
    D.x,
    VALET_CURB_ZONE.maxZ - 1.3,
    0.012,
  );
  text.rotation.z = Math.PI;
}
