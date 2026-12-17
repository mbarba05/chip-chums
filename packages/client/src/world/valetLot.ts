/**
 * Where the jobs are: the job board beside the casino's doors, the valet
 * stand at the curb (with its red "valet only" curb), and the valet lot west
 * of the food court, its bays painted and numbered.
 */
import {
  JOB_BOARD,
  ROAD,
  VALET_BAYS,
  VALET_BAY_DEPTH,
  VALET_BAY_WIDTH,
  VALET_CURB_ZONE,
  VALET_LOT,
  VALET_STAND,
  STREET,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';

/** Pixels per meter on the painted lot. */
const PX = 32;

export function buildValetLot(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'valet';
  addLot(g);
  addStand(g);
  addJobBoard(g);
  return g;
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
    noOutline(toon('#ffffff', { map: paint })),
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

/** The valet stand: a podium under a striped umbrella, and the red curb where guests pull up. */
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

  // The curb painted red, and VALET ONLY on the road.
  const zone = VALET_CURB_ZONE;
  addMesh(
    g,
    new THREE.BoxGeometry(zone.maxX - zone.minX, 0.06, 0.25),
    noOutline(toon(PALETTE.red)),
    {
      x: (zone.minX + zone.maxX) / 2,
      y: 0.03,
      z: ROAD.minZ + 0.12,
    },
  );
  const words = canvasTexture(256, 64, (c, w, h) => {
    c.fillStyle = '#ffffff';
    c.font = `900 44px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('VALET ONLY', w / 2, h / 2 + 2);
  });
  const text = flat(
    g,
    4,
    1,
    noOutline(toon('#ffffff', { map: words, transparent: true, opacity: 0.85 })),
    x,
    ROAD.minZ + 2.4,
    0.012,
  );
  // Readable from the sidewalk, looking out at the road.
  text.rotation.z = Math.PI;
}

/** The job board: a cork board on legs, with notices pinned to it. */
function addJobBoard(g: THREE.Group): void {
  const { x, z } = JOB_BOARD;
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
    note(70, 100, -0.06, '#fff4b8', ['VALET', 'NOW HIRING!', '🅿️ 🚗']);
    note(186, 102, 0.05, '#c8f0ff', ['MORE JOBS', 'COMING', 'SOON']);
  });
  addMesh(g, new THREE.PlaneGeometry(2.3, 1.4), noOutline(toon('#ffffff', { map: cork })), {
    x,
    y: 1.75,
    z: z + 0.1, // well clear of the board behind it, or the two flicker
  });
}
