/**
 * A heart somebody cut into one of the trees in Chip Park long ago, with "MB + SM" inside:
 * a few passes of a penknife through the bark to the pale wood, darkened at the edges since.
 */
import { PARK_TREES } from '@chip-chums/shared';
import * as THREE from 'three';
import { seeded } from '../style/kit';
import { canvasTexture } from '../style/toon';

/** The tree behind the fountain, and which way the heart faces: back toward it. */
export const HEART_TREE = PARK_TREES[1]!;
export const HEART_FACES = Math.PI;
/** How high up the trunk its middle is. */
export const HEART_Y = 1.8;
export const HEART_SIZE = 1.35;
const SIZE = HEART_SIZE;

type Point = readonly [number, number];
/** Letters as straight knife cuts, in a box 1 wide and 1 high. */
const LETTERS: Record<string, Point[][]> = {
  M: [
    [
      [0.02, 1],
      [0.08, 0],
      [0.5, 0.62],
      [0.92, 0.02],
      [1, 1],
    ],
  ],
  B: [
    [
      [0.12, 0],
      [0.1, 1],
    ],
    [
      [0.12, 0.02],
      [0.72, 0.1],
      [0.76, 0.38],
      [0.14, 0.48],
      [0.86, 0.6],
      [0.84, 0.88],
      [0.1, 1],
    ],
  ],
  S: [
    [
      [0.86, 0.1],
      [0.4, 0],
      [0.12, 0.22],
      [0.3, 0.44],
      [0.72, 0.54],
      [0.9, 0.78],
      [0.6, 1],
      [0.1, 0.9],
    ],
  ],
  '+': [
    [
      [0.5, 0.1],
      [0.48, 0.92],
    ],
    [
      [0.08, 0.52],
      [0.94, 0.48],
    ],
  ],
};

let texture: THREE.Texture | null = null;
/** What each look's carving is made of, to light up. */
const lit = new Set<THREE.MeshStandardMaterial>();
/** Have the cuts glow, 0 (not at all) to 1. */
export function glowCarvings(amount: number): void {
  for (const m of lit) m.emissiveIntensity = amount * 1.6;
}
const carvingTexture = () =>
  (texture ??= canvasTexture(512, 512, (c, w) => {
    const random = seeded(23);
    const shake = (by: number) => (random() - 0.5) * 2 * by;
    const cuts: Array<{ points: Point[]; width: number }> = [];
    // The heart, in two goes from the notch at the top to the point, not quite meeting.
    for (const side of [-1, 1]) {
      const points: Point[] = [];
      for (let i = 0; i <= 22; i++) {
        const t = (i / 22) * Math.PI * (side > 0 ? 1 : 1.02);
        const x = 16 * Math.sin(t) ** 3;
        const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        points.push([w / 2 + side * x * 14 + shake(3), 232 - y * 14 + shake(3)]);
      }
      cuts.push({ points, width: 17 });
    }
    // What's in it: MB, a plus, and SM under that where the heart narrows.
    const write = (text: string, x: number, y: number, width: number, height: number) => {
      [...text].forEach((letter, i) => {
        const left = x + i * width * 1.3;
        const lean = shake(0.05);
        for (const line of LETTERS[letter]!)
          cuts.push({
            width: 11,
            points: line.map(([px, py]) => [
              left + px * width + (py - 0.5) * lean * height + shake(2.5),
              y + py * height + shake(2.5),
            ]),
          });
      });
    };
    write('MB', 166, 138, 78, 76);
    write('+', 233, 228, 46, 44);
    write('SM', 180, 284, 66, 66);

    c.lineJoin = 'round';
    c.lineCap = 'butt';
    const pass = (color: string, extra: number, dx: number, dy: number, alpha = 1) => {
      c.strokeStyle = color;
      c.globalAlpha = alpha;
      for (const { points, width } of cuts) {
        for (let i = 1; i < points.length; i++) {
          // Each stretch its own pull of the knife: a bit wider or narrower than the last.
          c.lineWidth = Math.max(2, width + extra + shake(1.5));
          c.beginPath();
          c.moveTo(points[i - 1]![0] + dx, points[i - 1]![1] + dy);
          c.lineTo(points[i]![0] + dx, points[i]![1] + dy);
          c.stroke();
        }
      }
    };
    // Bark healed up round the cuts, the dark edge of each, then the wood in the bottom: in
    // shadow under its top edge, and catching the light along the lower one.
    pass('#2a1c12', 13, 0, 0, 0.35);
    pass('#23160d', 5, 0, -1);
    pass('#8f683f', -2, 0, 1);
    pass('#d8ae76', -6, 1, 3);
    c.globalAlpha = 1;
    // The grain running up through it, and a few splits where the bark has dried.
    c.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 240; i++) {
      const x = random() * w;
      const y = random() * w;
      c.strokeStyle = random() < 0.6 ? 'rgba(60, 36, 18, 0.4)' : 'rgba(235, 205, 160, 0.25)';
      c.lineWidth = 1 + random() * 1.5;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + shake(3), y + 14 + random() * 34);
      c.stroke();
    }
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = 'rgba(28, 17, 10, 0.75)';
    for (const { points } of cuts)
      for (const [x, y] of points) {
        if (random() > 0.16) continue;
        c.lineWidth = 2 + random() * 2;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + shake(4), y + (random() < 0.5 ? -1 : 1) * (12 + random() * 18));
        c.stroke();
      }
  }));

/**
 * The carving, wrapped round a trunk standing at the origin that's `below` in radius at the
 * foot of the heart and `above` at the top of it.
 */
export function buildCarving(below: number, above: number, material: THREE.Material): THREE.Mesh {
  const m = material as THREE.MeshStandardMaterial;
  m.map = m.emissiveMap = carvingTexture();
  m.emissive.set('#ff4f7d');
  m.emissiveIntensity = 0;
  lit.add(m);
  m.transparent = true;
  m.depthWrite = false;
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  const round = SIZE / ((below + above) / 2);
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(
      above + 0.012,
      below + 0.012,
      SIZE,
      32,
      1,
      true,
      HEART_FACES - round / 2,
      round,
    ).translate(0, HEART_Y, 0),
    material,
  );
  mesh.name = 'heart-carving';
  mesh.receiveShadow = true;
  return mesh;
}
/** Its foot and top, up the trunk. */
export const HEART_SPAN = [HEART_Y - SIZE / 2, HEART_Y + SIZE / 2] as const;
