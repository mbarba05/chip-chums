/**
 * The shape of Chip Park's dirt paths: worn by feet, not laid with a ruler. The way in from the
 * sidewalk spreads out at both ends, where people cut the corners; the edges wander; and a bit
 * of dirt gets tracked out onto the paving.
 */
import { FOUNTAIN, PARK_GATE, POND, STREET } from '@chip-chums/shared';
import * as THREE from 'three';
import { seeded } from '../style/kit';

const GATE_X = (PARK_GATE.minX + PARK_GATE.maxX) / 2;
/** Where the paving stops and the dirt starts. */
const PAVING = STREET.maxZ;
/** Where it runs into the path round the fountain. */
const RING = FOUNTAIN.z - FOUNTAIN.r - 4.2;

const wander = (a: number, side: number) =>
  0.09 * Math.sin(a * 2.9 + side * 2) +
  0.05 * Math.sin(a * 6.7 + side * 5) +
  0.03 * Math.sin(a * 13 + side);

/** How far the way in reaches to a side (-1 or 1) of its middle, at `z`. */
export function wayInReach(z: number, side: number): number {
  const t = THREE.MathUtils.clamp((z - PAVING) / (RING + 0.5 - PAVING), 0, 1);
  return 1.45 + 1.5 * Math.abs(t * 2 - 1) ** 2.2 + wander(z, side);
}
/** How far out from the middle of the fountain the path round it goes, by the way you face. */
export const ringReach = (angle: number) =>
  FOUNTAIN.r +
  4.2 +
  0.15 * Math.sin(angle * 5 + 1) +
  0.08 * Math.sin(angle * 11) +
  0.05 * Math.sin(angle * 23 + 2);
/** Half the width of the path to the pond, `along` it from the fountain. */
const pondReach = (along: number, side: number) => 1.15 + wander(along, side + 3) * 1.3;

const POND_WAY = new THREE.Vector2(POND.x - FOUNTAIN.x, POND.z - FOUNTAIN.z);
const POND_LENGTH = POND_WAY.length();
POND_WAY.normalize();

/** Whether a spot's on one of the paths (or within `room` of one). */
export function onParkPath(x: number, z: number, room = 0): boolean {
  const [dx, dz] = [x - FOUNTAIN.x, z - FOUNTAIN.z];
  if (Math.hypot(dx, dz) < ringReach(Math.atan2(dx, dz)) + room) return true;
  const side = Math.sign(x - GATE_X) || 1;
  if (z < FOUNTAIN.z && Math.abs(x - GATE_X) < wayInReach(z, side) + room) return true;
  const along = dx * POND_WAY.x + dz * POND_WAY.y;
  const across = dx * POND_WAY.y - dz * POND_WAY.x;
  return (
    along > 0 &&
    along < POND_LENGTH &&
    Math.abs(across) < pondReach(along, Math.sign(across) || 1) + room
  );
}

/** A sheet lying on the ground, `rows` by `cols`, each corner put where `at(u, v)` says. */
function sheet(cols: number, rows: number, at: (u: number, v: number) => [number, number]) {
  const position: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const [x, z] = at(i / cols, j / rows);
      position.push(x, 0, z);
      if (i === cols || j === rows) continue;
      const a = j * (cols + 1) + i;
      const b = a + cols + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  const n = position.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      Array.from({ length: n * 3 }, (_, k) => (k % 3 === 1 ? 1 : 0)),
      3,
    ),
  );
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array<number>(n * 2).fill(0), 2));
  g.setIndex(index);
  return g;
}

/** All the paths, each with how high to lay it so they don't flicker through each other. */
export function parkPaths(): Array<{ geometry: THREE.BufferGeometry; y: number }> {
  const across = (u: number, reach: (side: number) => number) => {
    const s = u * 2 - 1;
    return s * reach(s < 0 ? -1 : 1);
  };
  const wayIn = sheet(28, 36, (u, v) => {
    // It spills over the edge of the paving, further in some places than others.
    const spill = 0.16 + 0.1 * Math.sin(u * 17 + 1) + 0.06 * Math.sin(u * 41);
    const z = THREE.MathUtils.lerp(PAVING - spill, RING + 1.2, v);
    return [GATE_X + across(u, (side) => wayInReach(z, side)), z];
  });
  const ring = sheet(160, 1, (u, v) => {
    const a = u * Math.PI * 2;
    const r = v === 0 ? FOUNTAIN.r + 1.2 : ringReach(a);
    return [FOUNTAIN.x + Math.sin(a) * r, FOUNTAIN.z + Math.cos(a) * r];
  });
  const toPond = sheet(2, 80, (u, v) => {
    const along = v * POND_LENGTH;
    const off = across(u, (side) => pondReach(along, side));
    return [
      FOUNTAIN.x + POND_WAY.x * along + POND_WAY.y * off,
      FOUNTAIN.z + POND_WAY.y * along - POND_WAY.x * off,
    ];
  });
  const paths = [
    { geometry: wayIn, y: 0.0065 },
    { geometry: ring, y: 0.0075 },
    { geometry: toPond, y: 0.006 },
  ];
  // Dirt off people's shoes, on the paving outside.
  const random = seeded(31);
  for (let i = 0; i < 46; i++) {
    const [x, z] = [GATE_X + (random() - 0.5) * 5, PAVING - 0.2 - random() ** 2 * 1.2];
    const [r, turn] = [0.012 + random() ** 2 * 0.055, random() * 6];
    paths.push({
      y: 0.0065,
      geometry: sheet(12, 1, (u, v) => {
        const a = u * Math.PI * 2;
        const out = v * r * (1 + 0.3 * Math.sin(a * 2 + turn) + 0.15 * Math.sin(a * 5));
        return [x + Math.sin(a) * out * 1.5, z + Math.cos(a) * out];
      }),
    });
  }
  return paths;
}

/** Spots just off the paths' edges, where the grass grows long and stones get kicked. */
export function pathEdges(count: number, random: () => number): Array<{ x: number; z: number }> {
  const spots: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < count; i++) {
    const off = 0.02 + random() ** 2 * 0.45;
    let x: number;
    let z: number;
    if (i % 3) {
      const side = random() < 0.5 ? -1 : 1;
      z = PAVING + 0.15 + random() * (RING - PAVING + 0.3);
      x = GATE_X + side * (wayInReach(z, side) + off);
    } else {
      const a = random() * Math.PI * 2;
      x = FOUNTAIN.x + Math.sin(a) * (ringReach(a) + off);
      z = FOUNTAIN.z + Math.cos(a) * (ringReach(a) + off);
    }
    if (!onParkPath(x, z)) spots.push({ x, z });
  }
  return spots;
}
