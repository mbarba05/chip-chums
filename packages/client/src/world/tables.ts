/**
 * 3D models for each kind of game table, built from cartoon primitives.
 * Seat counts come from the layout, so a 5-seat blackjack table gets 5 chairs.
 */
import type { TableLayout } from '@chip-chums/shared';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';

export interface TableModel {
  layout: TableLayout;
  group: THREE.Group;
  /** World-space spots where seated avatars go, one per seat. */
  seats: THREE.Vector3[];
  update?(time: number, dt: number): void;
}

const rounded = (w: number, h: number, d: number, r = 0.1) => new RoundedBoxGeometry(w, h, d, 3, r);
const mat = {
  wood: toon(PALETTE.wood),
  woodDark: toon(PALETTE.woodDark),
  felt: toon(PALETTE.felt),
  velvet: toon(PALETTE.velvet),
  gold: toon(PALETTE.gold),
};
const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

export function buildTable(layout: TableLayout): TableModel {
  const group = new THREE.Group();
  group.name = layout.id;
  group.position.set(layout.x, 0, layout.z);
  group.rotation.y = layout.rotY;
  const local: THREE.Vector3[] = [];

  let update: TableModel['update'];
  switch (layout.game) {
    case 'holdem':
      buildHoldem(group, layout.seats, local);
      break;
    case 'blackjack':
      buildBlackjack(group, layout.seats, local);
      break;
    case 'roulette':
      update = buildRoulette(group, layout.seats, local);
      break;
    case 'slots':
      update = buildSlotMachine(group, layout.stakes.minBet >= 10 ? '#7b4bd1' : PALETTE.red, local);
      break;
  }

  group.updateMatrixWorld(true);
  const seats = local.map((p) => group.localToWorld(p.clone()));
  return { layout, group, seats, ...(update ? { update } : {}) };
}

// ---------------------------------------------------------------------------
// shared props

function chair(parent: THREE.Object3D, x: number, z: number, facing: number): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = facing;
  addMesh(g, new THREE.CylinderGeometry(0.08, 0.12, 0.6, 8), mat.gold, { y: 0.3 });
  addMesh(g, rounded(0.75, 0.2, 0.75, 0.08), mat.velvet, { y: 0.65 });
  addMesh(g, rounded(0.75, 0.8, 0.18, 0.08), mat.velvet, { y: 1.1, z: -0.32 });
  parent.add(g);
}

/** Place a chair facing the table center and record where its occupant sits. */
function seat(
  parent: THREE.Object3D,
  seats: THREE.Vector3[],
  x: number,
  z: number,
  cx = 0,
  cz = 0,
): void {
  chair(parent, x, z, Math.atan2(x - cx, z - cz) + Math.PI);
  seats.push(new THREE.Vector3(x, 0, z));
}

const chipGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.055, 18);
// Shared by every chip and card on every table, so redrawing a hand allocates no GPU resources.
const chipMats = new Map<string, THREE.Material>();
const cardGeo = new THREE.PlaneGeometry(0.34, 0.48);

export function chipStack(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  n: number,
  color: string,
): void {
  let m = chipMats.get(color);
  if (!m) chipMats.set(color, (m = toon(color)));
  for (let i = 0; i < n; i++) addMesh(parent, chipGeo, m, { x, y: y + 0.03 + i * 0.06, z });
}

const cardMats = new Map<string, THREE.Material>();
/** Face-up card or (rank 'back') card back, lying flat on the felt. */
export function cardMesh(
  parent: THREE.Object3D,
  rank: string,
  suit: string,
  x: number,
  y: number,
  z: number,
  rot = 0,
): THREE.Mesh {
  const key = rank + suit;
  if (!cardMats.has(key)) {
    const red = suit === '♥' || suit === '♦';
    const tex = canvasTexture(128, 180, (g, w, h) => {
      g.beginPath();
      g.roundRect(4, 4, w - 8, h - 8, 16);
      if (rank === 'back') {
        g.fillStyle = PALETTE.red;
        g.fill();
        g.lineWidth = 6;
        g.strokeStyle = PALETTE.ink;
        g.stroke();
        g.strokeStyle = '#ffd6db';
        g.lineWidth = 5;
        g.beginPath();
        g.roundRect(18, 18, w - 36, h - 36, 8);
        g.stroke();
        g.fillStyle = '#ffd6db';
        g.beginPath();
        g.moveTo(w / 2, 50);
        g.lineTo(w / 2 + 26, h / 2);
        g.lineTo(w / 2, h - 50);
        g.lineTo(w / 2 - 26, h / 2);
        g.fill();
      } else {
        g.fillStyle = '#fffaf0';
        g.fill();
        g.lineWidth = 6;
        g.strokeStyle = PALETTE.ink;
        g.stroke();
        g.fillStyle = red ? PALETTE.red : PALETTE.ink;
        g.font = `900 40px ${FONT}`;
        g.fillText(rank, 16, 48);
        g.font = '80px "Segoe UI Symbol", sans-serif';
        g.textAlign = 'center';
        g.fillText(suit, w / 2, h / 2 + 34);
      }
    });
    cardMats.set(key, noOutline(toon('#ffffff', { map: tex, transparent: true })));
  }
  const card = addMesh(parent, cardGeo, cardMats.get(key)!, {
    x,
    y,
    z,
  });
  card.rotation.set(-Math.PI / 2, 0, rot);
  card.castShadow = false;
  return card;
}

// ---------------------------------------------------------------------------
// tables

function buildHoldem(g: THREE.Group, seatCount: number, seats: THREE.Vector3[]): void {
  addMesh(g, new THREE.CylinderGeometry(0.45, 0.7, 0.9, 16), mat.woodDark, { y: 0.45 });
  addMesh(g, new THREE.CylinderGeometry(2.5, 2.5, 0.28, 48), mat.wood, { y: 1.0 }).scale.z = 0.62;
  addMesh(g, new THREE.CylinderGeometry(2.2, 2.2, 0.3, 48), mat.felt, { y: 1.03 }).scale.z = 0.6;
  const y = 1.19;
  chipStack(g, -0.3, y - 0.02, -0.55, 5, PALETTE.red);
  chipStack(g, 0, y - 0.02, -0.6, 7, PALETTE.gold);
  chipStack(g, 0.3, y - 0.02, -0.55, 4, PALETTE.blue);
  // Seats wrap around the oval, leaving a gap at the back for the dealer.
  for (let i = 0; i < seatCount; i++) {
    const a = -Math.PI * 0.2 + (i / Math.max(1, seatCount - 1)) * Math.PI * 1.4;
    seat(g, seats, Math.cos(a) * 3.0, Math.sin(a) * 2.0);
  }
}

function buildBlackjack(g: THREE.Group, seatCount: number, seats: THREE.Vector3[]): void {
  addMesh(g, new THREE.CylinderGeometry(0.45, 0.7, 0.9, 16), mat.woodDark, { y: 0.45 });
  const half = (r: number, h: number) =>
    new THREE.CylinderGeometry(r, r, h, 40, 1, false, -Math.PI / 2, Math.PI);
  addMesh(g, half(2.4, 0.28), mat.wood, { y: 1.0, z: -0.6 }).scale.z = 0.8;
  addMesh(g, half(2.15, 0.3), toon(PALETTE.feltBlue), { y: 1.03, z: -0.6 }).scale.z = 0.78;
  cardMesh(g, 'K', '♣', -0.2, 1.19, -0.25);
  cardMesh(g, 'back', '', 0.2, 1.19, -0.25);
  for (let i = 0; i < seatCount; i++) {
    const a = Math.PI * 0.15 + (i / Math.max(1, seatCount - 1)) * Math.PI * 0.7;
    seat(g, seats, Math.cos(a) * 2.6, -0.6 + Math.sin(a) * 2.2, 0, -0.6);
  }
}

function buildRoulette(
  g: THREE.Group,
  seatCount: number,
  seats: THREE.Vector3[],
): TableModel['update'] {
  addMesh(g, rounded(4.6, 0.9, 2.4), mat.woodDark, { y: 0.45 });
  addMesh(g, rounded(4.8, 0.25, 2.6), mat.wood, { y: 1.0 });
  const layoutTex = canvasTexture(512, 256, (c, w, h) => {
    c.fillStyle = PALETTE.felt;
    c.fillRect(0, 0, w, h);
    const cols = 12;
    const rows = 3;
    const cw = (w - 60) / cols;
    const rh = (h - 40) / rows;
    c.font = `bold 22px ${FONT}`;
    c.textAlign = 'center';
    for (let col = 0; col < cols; col++) {
      for (let r = 0; r < rows; r++) {
        const n = col * 3 + (3 - r);
        c.fillStyle = RED_NUMBERS.has(n) ? PALETTE.red : PALETTE.ink;
        c.fillRect(50 + col * cw + 2, 20 + r * rh + 2, cw - 4, rh - 4);
        c.fillStyle = '#fff';
        c.fillText(String(n), 50 + col * cw + cw / 2, 20 + r * rh + rh / 2 + 8);
      }
    }
    c.strokeStyle = '#fff';
    c.lineWidth = 3;
    c.strokeRect(10, 20, 36, h - 40);
    c.fillStyle = '#fff';
    c.fillText('0', 28, h / 2 + 8);
  });
  const felt = addMesh(
    g,
    new THREE.PlaneGeometry(2.6, 1.5),
    noOutline(toon('#ffffff', { map: layoutTex })),
    {
      x: 0.8,
      y: 1.13,
    },
  );
  felt.rotation.x = -Math.PI / 2;
  felt.castShadow = false;

  addMesh(g, new THREE.CylinderGeometry(0.95, 0.85, 0.25, 32), mat.wood, { x: -1.45, y: 1.2 });
  const wheelTex = canvasTexture(256, 256, (c, w) => {
    const n = 37;
    for (let i = 0; i < n; i++) {
      c.beginPath();
      c.moveTo(w / 2, w / 2);
      c.arc(w / 2, w / 2, w / 2, (i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2);
      c.fillStyle = i === 0 ? PALETTE.felt : i % 2 ? PALETTE.red : PALETTE.ink;
      c.fill();
    }
    c.fillStyle = PALETTE.gold;
    c.beginPath();
    c.arc(w / 2, w / 2, w * 0.18, 0, Math.PI * 2);
    c.fill();
  });
  const rim = noOutline(toon(PALETTE.woodDark));
  const wheel = addMesh(
    g,
    new THREE.CylinderGeometry(0.8, 0.8, 0.06, 37),
    [rim, noOutline(toon('#ffffff', { map: wheelTex })), rim],
    {
      x: -1.45,
      y: 1.35,
    },
  );
  addMesh(wheel, new THREE.ConeGeometry(0.12, 0.35, 8), mat.gold, { y: 0.2 });
  const ball = addMesh(g, new THREE.SphereGeometry(0.06, 12, 8), toon('#ffffff'));
  chipStack(g, 0.2, 1.12, -0.2, 3, PALETTE.red);
  chipStack(g, 1.4, 1.12, 0.35, 4, PALETTE.blue);
  for (let i = 0; i < seatCount; i++) {
    const x = -2.3 + (i / Math.max(1, seatCount - 1)) * 4.6;
    chair(g, x, 2.0, Math.PI);
    seats.push(new THREE.Vector3(x, 0, 2.0));
  }

  return (time, dt) => {
    wheel.rotation.y += dt * 1.8;
    ball.position.set(-1.45 + Math.cos(-time * 4) * 0.68, 1.42, Math.sin(-time * 4) * 0.68);
  };
}

function buildSlotMachine(
  g: THREE.Group,
  color: string,
  seats: THREE.Vector3[],
): TableModel['update'] {
  addMesh(g, rounded(1.5, 2.6, 1.1, 0.18), toon(color), { y: 1.3 });
  addMesh(g, rounded(1.6, 0.25, 1.2), mat.gold, { y: 2.62 });
  addMesh(g, rounded(1.3, 0.3, 0.5), toon(PALETTE.ink), { y: 1.05, z: 0.55 });
  const screen = canvasTexture(256, 160, (c, w, h) => {
    c.beginPath();
    c.roundRect(0, 0, w, h, 18);
    c.fillStyle = '#fffaf0';
    c.fill();
    c.font = `900 92px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.red;
    for (let i = 0; i < 3; i++) c.fillText('7', 45 + i * 83, h / 2 + 6);
    c.fillStyle = '#2a183844';
    c.fillRect(86, 10, 4, h - 20);
    c.fillRect(168, 10, 4, h - 20);
  });
  addMesh(
    g,
    new THREE.PlaneGeometry(1.1, 0.7),
    noOutline(new THREE.MeshBasicMaterial({ map: screen })),
    {
      y: 1.85,
      z: 0.56,
    },
  ).castShadow = false;
  addMesh(g, new THREE.CylinderGeometry(0.05, 0.05, 0.8, 8), toon('#c9c9d6'), {
    x: 0.9,
    y: 1.9,
    z: 0.1,
  });
  addMesh(g, new THREE.SphereGeometry(0.15, 16, 12), toon(PALETTE.red), {
    x: 0.9,
    y: 2.35,
    z: 0.1,
  });
  const lightMat = noOutline(new THREE.MeshBasicMaterial({ color: PALETTE.neonGold }));
  addMesh(g, new THREE.SphereGeometry(0.3, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), lightMat, {
    y: 2.74,
  });
  seats.push(new THREE.Vector3(0, 0, 1.3));
  const phase = Math.random() * 10;
  return (time) =>
    lightMat.color.set(Math.sin(time * 6 + phase) > 0 ? PALETTE.neonGold : PALETTE.neonPink);
}
