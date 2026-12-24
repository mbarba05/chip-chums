/**
 * A racehorse and its jockey, facing +z: a smooth, muscled body, legs with knees and
 * fetlocks that walk and gallop, a mane and tail that stream out behind, tack, and a little
 * critter in the owner's silks standing up in the stirrups.
 *
 * Each part that moves on its own (body, neck, every half of a leg, tail, jockey) is one
 * merged piece, so a field of six costs few draw calls.
 */
import type { horses, horsePose } from '@chip-chums/shared';
import * as THREE from 'three';
import { Kit, plainStuffs, seeded } from '../style/kit';
import { FONT, PALETTE, canvasTexture, noOutline } from '../style/toon';

const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** One slice of a rounded shape: where its middle is, half its width and half its depth. */
type Slice = readonly [y: number, z: number, wide: number, deep: number];

/** A smooth skin over a row of oval slices, each square to the way the row runs. */
export function loft(slices: readonly Slice[], sides = 14, x = 0): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  slices.forEach(([y, z, wide, deep], i) => {
    const a = slices[Math.max(0, i - 1)]!;
    const b = slices[Math.min(slices.length - 1, i + 1)]!;
    const run = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // Square to the run, in the y-z plane.
    const [ny, nz] = [(b[1] - a[1]) / run, -(b[0] - a[0]) / run];
    for (let k = 0; k < sides; k++) {
      const t = (k / sides) * Math.PI * 2;
      pos.push(x + Math.cos(t) * wide, y + Math.sin(t) * deep * ny, z + Math.sin(t) * deep * nz);
      if (i === slices.length - 1) continue;
      const p = i * sides + k;
      const q = i * sides + ((k + 1) % sides);
      index.push(p, q, p + sides, q, q + sides, p + sides);
    }
  });
  for (const [ring, flip] of [
    [0, true],
    [slices.length - 1, false],
  ] as const) {
    const [y, z] = slices[ring]!;
    const mid = pos.length / 3;
    pos.push(x, y, z);
    for (let k = 0; k < sides; k++) {
      const p = ring * sides + k;
      const q = ring * sides + ((k + 1) % sides);
      if (flip) index.push(mid, q, p);
      else index.push(mid, p, q);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** The same shape with more slices, eased between the ones given. */
function smooth(slices: readonly Slice[], per: number): Slice[] {
  const out: Slice[] = [];
  const at = (i: number) => slices[clamp(i, 0, slices.length - 1)]!;
  for (let i = 0; i < slices.length - 1; i++)
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const n = [0, 1, 2, 3].map((c) => {
        const [a, b, d, e] = [at(i - 1)[c]!, at(i)[c]!, at(i + 1)[c]!, at(i + 2)[c]!];
        return b + 0.5 * t * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * (b - d) + e - a)));
      });
      out.push([n[0]!, n[1]!, Math.max(0.03, n[2]!), Math.max(0.03, n[3]!)]);
    }
  out.push(slices.at(-1)!);
  return out;
}

/** A flat, tapering lock of hair through some points, `width` across at its root. */
function lock(points: THREE.Vector3[], width: number, across: THREE.Vector3): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  const curve = new THREE.CatmullRomCurve3(points);
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const p = curve.getPoint(i / steps);
    const w = (width / 2) * (1 - (i / steps) ** 2 * 0.9);
    pos.push(p.x - across.x * w, p.y - across.y * w, p.z - across.z * w);
    pos.push(p.x + across.x * w, p.y + across.y * w, p.z + across.z * w);
    if (i === steps) continue;
    const k = i * 2;
    // Both faces.
    index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  const front = new THREE.BufferGeometry();
  front.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  front.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2),
  );
  front.setIndex([...index, ...index.map((_, i) => index[i - (i % 3) + (2 - (i % 3))]!)]);
  // Lit like the coat under it: outward and up, not by which face it is.
  const normals: number[] = [];
  for (let i = 0; i < pos.length; i += 3) {
    const n = new THREE.Vector3(pos[i]! * 3, 0.7, 0).normalize();
    normals.push(n.x, n.y, n.z);
  }
  front.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return front;
}

let stuffs: ReturnType<typeof plainStuffs> | null = null;
const materials = () => {
  if (!stuffs) {
    stuffs = plainStuffs();
    // A groomed coat: a soft shine.
    stuffs.goods = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.52,
      sheen: 0.35,
      sheenRoughness: 0.4,
      sheenColor: new THREE.Color('#ffe6c4'),
    });
  }
  return stuffs;
};

const numberTags = new Map<number, THREE.Material>();
function numberTag(n: number): THREE.Material {
  let tag = numberTags.get(n);
  if (!tag) {
    const map = canvasTexture(64, 64, (c, w, h) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, w, h);
      c.fillStyle = PALETTE.ink;
      c.font = `900 52px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(n), w / 2, h / 2 + 3);
    });
    tag = noOutline(new THREE.MeshStandardMaterial({ map, roughness: 0.9 }));
    numberTags.set(n, tag);
  }
  return tag;
}

const shade = (color: string, k: number) =>
  `#${new THREE.Color(color).multiplyScalar(k).getHexString()}`;

/** Where each leg hangs from, how long its halves are, and when in the stride it lands. */
const LEGS = [
  // Hind left, hind right, then the forelegs: the beats of a gallop, then a moment in the air.
  { x: -0.17, y: 1.2, z: -0.62, hind: true, gallop: 0, walk: 0 },
  { x: 0.17, y: 1.2, z: -0.62, hind: true, gallop: 0.13, walk: 0.5 },
  { x: -0.16, y: 1.2, z: 0.56, hind: false, gallop: 0.42, walk: 0.25 },
  { x: 0.16, y: 1.2, z: 0.56, hind: false, gallop: 0.55, walk: 0.75 },
] as const;
const UPPER = 0.6;

const JOCKEY_FUR = ['#ff9f3a', '#f5f0e6', '#9aa0b5', '#a0703a', '#5b5b6e', '#d9a066'];

export class HorseModel {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly neck = new THREE.Group();
  private readonly tail = new THREE.Group();
  private readonly jockey = new THREE.Group();
  private readonly legs: Array<{ hip: THREE.Group; knee: THREE.Group; foot: THREE.Group }> = [];
  private phase = Math.random();
  private heading: number | null = null;
  /** 0 walking or standing, 1 at a full gallop: eased between. */
  private pace = 0;

  constructor(runner: horses.Runner, number: number) {
    const random = seeded(number * 7919 + runner.name.length * 131 + 7);
    for (let i = 0; i < 4; i++) random();
    const pale = new THREE.Color(runner.coat).getHSL({ h: 0, s: 0, l: 0 }).l > 0.6;
    const points = pale ? shade(runner.coat, 0.62) : shade(runner.coat, 0.3);
    const hair = pale ? '#e9dfcf' : random() < 0.25 ? '#d9b676' : shade(runner.coat, 0.22);
    this.root.name = 'racehorse';
    this.root.add(this.body);

    this.buildBody(runner, number);
    this.buildNeck(runner, hair, points, random);
    this.buildTail(hair, random);
    for (const leg of LEGS) this.buildLeg(leg, runner.coat, points, random() < 0.45);
    this.buildJockey(runner, number);
    this.root.visible = false;
  }

  private buildBody(runner: horses.Runner, number: number): void {
    const kit = new Kit();
    // Quarters, loin, ribs, and a deep chest, in one skin that swells over the muscles.
    const body = loft(
      smooth(
        [
          [1.3, -1.0, 0.06, 0.08],
          [1.3, -0.96, 0.2, 0.22],
          [1.32, -0.82, 0.3, 0.33],
          [1.33, -0.6, 0.34, 0.36],
          [1.31, -0.35, 0.325, 0.335],
          [1.27, -0.08, 0.325, 0.33],
          [1.25, 0.2, 0.325, 0.355],
          [1.27, 0.46, 0.31, 0.38],
          [1.31, 0.66, 0.27, 0.34],
          [1.36, 0.8, 0.2, 0.25],
          [1.38, 0.9, 0.09, 0.12],
        ],
        4,
      ),
      32,
    );
    // Shoulders and haunches: [y, z, how tall, how long, how far out].
    const muscles = [
      [1.2, 0.56, 0.26, 0.17, 0.05],
      [1.2, -0.68, 0.27, 0.19, 0.055],
    ] as const;
    const at = body.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      const side = clamp(x / 0.2, -1, 1);
      for (const [my, mz, tall, long, out] of muscles)
        at.setX(
          i,
          at.getX(i) + side * out * Math.exp(-(((y - my) / tall) ** 2) - ((z - mz) / long) ** 2),
        );
    }
    body.computeVertexNormals();
    kit.add('goods', body, runner.coat);
    // The saddle cloth in the silks' color, its white number panel, the girth and saddle.
    const drape = (lift: number, half: number, z0: number, z1: number) => {
      const slices = 18;
      const pos: number[] = [];
      const index: number[] = [];
      for (let i = 0; i <= slices; i++) {
        const t = -half + (2 * half * i) / slices;
        for (const z of [z0, z1])
          pos.push(Math.sin(t) * (0.33 + lift), 1.262 + Math.cos(t) * (0.35 + lift), z);
        if (i < slices) {
          const k = i * 2;
          index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2),
      );
      g.setIndex(index);
      g.computeVertexNormals();
      return g;
    };
    kit.add('cloth', drape(0.02, 1.75, -0.36, 0.3), runner.silks);
    kit.add('cloth', drape(0.026, 1.78, -0.39, -0.35), '#ffffff');
    kit.add('cloth', drape(0.026, 1.78, 0.29, 0.33), '#ffffff');
    kit.add('leather', drape(0.034, 1.0, -0.2, 0.2), '#5a2f1a');
    kit.add('leather', drape(0.018, Math.PI, 0.08, 0.16), '#f3efe6');
    kit.build(this.body, materials(), true);
    for (const side of [-1, 1]) {
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), numberTag(number));
      plate.position.set(side * 0.366, 1.27, -0.2);
      plate.rotation.y = (side * Math.PI) / 2;
      this.body.add(plate);
    }
  }

  private buildNeck(
    runner: horses.Runner,
    hair: string,
    points: string,
    random: () => number,
  ): void {
    this.neck.position.set(0, 1.44, 0.66);
    this.body.add(this.neck);
    const kit = new Kit();
    const crest: Slice[] = [
      [-0.12, -0.12, 0.2, 0.3],
      [0.06, 0.06, 0.175, 0.27],
      [0.26, 0.22, 0.14, 0.225],
      [0.46, 0.37, 0.115, 0.185],
      [0.62, 0.5, 0.105, 0.165],
      [0.7, 0.58, 0.09, 0.12],
    ];
    kit.add('goods', loft(crest, 16), runner.coat);
    // The head: poll, cheeks, down the nose to the muzzle.
    kit.add(
      'goods',
      loft(
        [
          [0.77, 0.5, 0.05, 0.06],
          [0.74, 0.54, 0.105, 0.13],
          [0.67, 0.64, 0.125, 0.165],
          [0.58, 0.75, 0.11, 0.145],
          [0.48, 0.87, 0.085, 0.108],
          [0.4, 0.97, 0.075, 0.092],
        ],
        16,
      ),
      runner.coat,
    );
    kit.add(
      'goods',
      loft(
        [
          [0.42, 0.945, 0.074, 0.092],
          [0.35, 1.03, 0.08, 0.092],
          [0.3, 1.085, 0.068, 0.072],
          [0.275, 1.11, 0.03, 0.03],
        ],
        14,
      ),
      points,
    );
    // A blaze down some faces.
    if (random() < 0.55)
      kit.add(
        'goods',
        loft(
          [
            [0.79, 0.665, 0.012, 0.012],
            [0.735, 0.735, 0.045, 0.02],
            [0.62, 0.855, 0.03, 0.02],
            [0.5, 0.975, 0.024, 0.016],
          ],
          8,
        ),
        '#fbf6ec',
      );
    for (const side of [-1, 1]) {
      // Ears pricked forward, eyes, nostrils.
      kit.add(
        'goods',
        new THREE.ConeGeometry(0.045, 0.19, 8)
          .scale(1, 1, 0.6)
          .rotateX(0.15)
          .rotateZ(-side * 0.18)
          .translate(side * 0.075, 0.91, 0.545),
        runner.coat,
      );
      kit.add(
        'gloss',
        new THREE.SphereGeometry(0.036, 12, 10).translate(side * 0.112, 0.7, 0.67),
        '#140c08',
      );
      kit.add(
        'glow',
        new THREE.SphereGeometry(0.008, 6, 5).translate(side * 0.143, 0.718, 0.685),
        '#ffffff',
      );
      kit.add(
        'matte',
        new THREE.SphereGeometry(0.02, 8, 6).scale(0.5, 1, 1).translate(side * 0.07, 0.355, 1.06),
        '#120a08',
      );
      // The bridle's cheek strap, and the reins back to the jockey's paws.
      kit.bar('leather', '#3a1f12', 0.011, [side * 0.115, 0.8, 0.56], [side * 0.09, 0.44, 0.9]);
      kit.bar('leather', '#3a1f12', 0.01, [side * 0.085, 0.42, 0.93], [side * 0.15, 0.42, -0.02]);
    }
    const strap = (y: number, z: number, wide: number, deep: number, tilt: number) =>
      kit.add(
        'leather',
        new THREE.TorusGeometry(1, 0.1, 6, 20)
          .scale(wide, deep, 0.12)
          .rotateX(tilt)
          .translate(0, y, z),
        '#3a1f12',
      );
    strap(0.475, 0.875, 0.09, 0.112, 0.72);
    strap(0.69, 0.61, 0.125, 0.16, 0.72);
    // The mane, falling to one side in overlapping locks; and a forelock between the ears.
    const along = new THREE.CatmullRomCurve3(
      crest.map(([y, z, , deep]) => new THREE.Vector3(0, y + deep * 0.68, z - deep * 0.72)),
    );
    for (let i = 0; i < 34; i++) {
      const p = along.getPoint(i / 33);
      const long = 0.27 + random() * 0.09;
      const out = 0.13 + random() * 0.03;
      kit.add(
        'cloth',
        lock(
          [
            p.clone().add(new THREE.Vector3(-0.01, 0.0, 0)),
            p.clone().add(new THREE.Vector3(out * 0.55, 0.035, -0.02)),
            p.clone().add(new THREE.Vector3(out + 0.02, -long * 0.45, -0.05)),
            p.clone().add(new THREE.Vector3(out + 0.035, -long, -0.08 - random() * 0.05)),
          ],
          0.1,
          new THREE.Vector3(0, 0.45, 0.9).normalize(),
        ),
        i % 3 ? hair : shade(hair, 1.25),
      );
    }
    for (let i = 0; i < 5; i++)
      kit.add(
        'cloth',
        lock(
          [
            new THREE.Vector3((i - 2) * 0.014, 0.84, 0.55),
            new THREE.Vector3((i - 2) * 0.02, 0.84, 0.66),
            new THREE.Vector3((i - 2) * 0.024, 0.72, 0.78),
          ],
          0.04,
          new THREE.Vector3(1, 0, 0),
        ),
        hair,
      );
    kit.build(this.neck, materials(), true);
  }

  private buildTail(hair: string, random: () => number): void {
    this.tail.position.set(0, 1.46, -0.95);
    this.body.add(this.tail);
    const kit = new Kit();
    kit.add(
      'cloth',
      loft(
        [
          [0.04, 0.04, 0.05, 0.05],
          [-0.04, -0.1, 0.07, 0.065],
          [-0.25, -0.19, 0.095, 0.085],
          [-0.5, -0.22, 0.09, 0.08],
          [-0.74, -0.22, 0.05, 0.05],
          [-0.86, -0.21, 0.01, 0.01],
        ],
        10,
      ),
      hair,
    );
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const [x, z] = [Math.cos(a) * 0.075, Math.sin(a) * 0.07];
      kit.add(
        'cloth',
        lock(
          [
            new THREE.Vector3(x * 0.4, -0.02, -0.08 + z * 0.4),
            new THREE.Vector3(x * 1.2, -0.3, -0.2 + z * 1.2),
            new THREE.Vector3(x * 1.3, -0.62, -0.22 + z * 1.3),
            new THREE.Vector3(x * 0.7, -0.88 - random() * 0.14, -0.21 + z),
          ],
          0.07,
          new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)),
        ),
        i % 3 ? hair : shade(hair, 1.25),
      );
    }
    kit.build(this.tail, materials(), true);
  }

  private buildLeg(at: (typeof LEGS)[number], coat: string, points: string, sock: boolean): void {
    const hip = new THREE.Group();
    hip.position.set(at.x, at.y, at.z);
    this.body.add(hip);
    const upper = new Kit().add(
      'goods',
      loft(
        at.hind
          ? [
              [0.12, 0, 0.1, 0.16],
              [-0.05, 0, 0.125, 0.2],
              [-0.22, 0, 0.105, 0.155],
              [-0.42, -0.01, 0.07, 0.095],
              [-0.56, -0.02, 0.058, 0.078],
              [-UPPER - 0.03, -0.02, 0.045, 0.055],
            ]
          : [
              [0.12, 0, 0.09, 0.13],
              [-0.05, 0, 0.105, 0.145],
              [-0.25, 0, 0.082, 0.1],
              [-0.45, 0, 0.06, 0.066],
              [-0.58, 0, 0.06, 0.064],
              [-UPPER - 0.03, 0, 0.045, 0.045],
            ],
        12,
      ),
      coat,
    );
    upper.build(hip, materials(), true);
    const knee = new THREE.Group();
    knee.position.y = -UPPER;
    hip.add(knee);
    new Kit()
      .add(
        'goods',
        loft(
          [
            [0.05, 0, 0.054, 0.058],
            [-0.06, 0, 0.046, 0.05],
            [-0.2, 0, 0.036, 0.042],
            [-0.34, 0, 0.038, 0.044],
            [-0.41, 0, 0.05, 0.054],
            [-0.45, 0.005, 0.03, 0.03],
          ],
          10,
        ),
        sock ? '#f5efe4' : points,
      )
      .build(knee, materials(), true);
    const foot = new THREE.Group();
    foot.position.y = -0.41;
    knee.add(foot);
    new Kit()
      .add(
        'goods',
        loft(
          [
            [0.02, 0, 0.044, 0.046],
            [-0.06, 0.03, 0.04, 0.042],
            [-0.11, 0.045, 0.05, 0.052],
          ],
          10,
        ),
        sock ? '#f5efe4' : points,
      )
      .add(
        'gloss',
        new THREE.CylinderGeometry(0.052, 0.072, 0.085, 12).translate(0, -0.147, 0.055),
        '#241812',
      )
      .build(foot, materials(), true);
    this.legs.push({ hip, knee, foot });
  }

  /** A little critter, up in the stirrups over the withers. */
  private buildJockey(runner: horses.Runner, number: number): void {
    this.jockey.position.set(0, 1.62, 0.02);
    this.body.add(this.jockey);
    const kit = new Kit();
    const fur = JOCKEY_FUR[(number * 5 + runner.name.length) % JOCKEY_FUR.length]!;
    const trim = '#ffffff';
    // Bent legs: white breeches, black boots in the stirrups.
    for (const side of [-1, 1]) {
      kit.add(
        'cloth',
        loft(
          [
            [0.3, -0.2, 0.09, 0.1],
            [0.2, -0.02, 0.095, 0.1],
            [0.08, 0.16, 0.075, 0.08],
            [0.03, 0.22, 0.04, 0.05],
          ],
          10,
          side * 0.2,
        ),
        trim,
      );
      kit.add(
        'leather',
        loft(
          [
            [0.12, 0.2, 0.065, 0.065],
            [-0.02, 0.08, 0.06, 0.062],
            [-0.17, -0.02, 0.05, 0.055],
            [-0.22, 0.03, 0.05, 0.05],
            [-0.23, 0.12, 0.042, 0.035],
          ],
          10,
          side * 0.33,
        ),
        '#17121c',
      );
      kit.bar('metal', '#d8dbe4', 0.012, [side * 0.33, -0.27, 0.09], [side * 0.3, 0.02, 0.05]);
      // Arms down the neck to the reins, with white cuffs and paws.
      kit.bar('cloth', runner.silks, 0.062, [side * 0.18, 0.5, 0.24], [side * 0.21, 0.3, 0.42]);
      kit.bar('cloth', runner.silks, 0.055, [side * 0.21, 0.3, 0.42], [side * 0.15, 0.27, 0.6]);
      kit.add(
        'goods',
        new THREE.SphereGeometry(0.066, 12, 10).translate(side * 0.145, 0.265, 0.63),
        fur,
      );
      kit.add(
        'cloth',
        new THREE.SphereGeometry(0.075, 12, 10).translate(side * 0.18, 0.5, 0.24),
        trim,
      );
    }
    // The back, flat over the neck, with a sash across the silks.
    kit.add(
      'cloth',
      loft(
        [
          [0.27, -0.36, 0.06, 0.06],
          [0.31, -0.28, 0.17, 0.15],
          [0.4, -0.08, 0.175, 0.15],
          [0.5, 0.12, 0.195, 0.155],
          [0.56, 0.26, 0.15, 0.13],
          [0.6, 0.33, 0.07, 0.07],
        ],
        16,
      ),
      runner.silks,
    );
    kit.add(
      'cloth',
      loft(
        [
          [0.412, -0.055, 0.182, 0.157],
          [0.455, 0.035, 0.19, 0.16],
        ],
        16,
      ),
      trim,
    );
    // The head: a round critter's, ears out of the sides of a silk cap, goggles.
    const head: [number, number, number] = [0, 0.75, 0.4];
    kit.add('goods', new THREE.SphereGeometry(0.2, 20, 16).translate(...head), fur);
    kit.add(
      'goods',
      new THREE.SphereGeometry(0.1, 14, 10).scale(1.1, 0.75, 0.8).translate(0, 0.69, 0.57),
      '#fbf3e4',
    );
    kit.add('gloss', new THREE.SphereGeometry(0.03, 10, 8).translate(0, 0.72, 0.655), '#1a1020');
    kit.add(
      'cloth',
      new THREE.SphereGeometry(0.217, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)
        .rotateX(-0.18)
        .translate(0, 0.785, 0.39),
      runner.silks,
    );
    kit.add(
      'cloth',
      new THREE.CylinderGeometry(0.13, 0.13, 0.02, 16, 1, false, -Math.PI / 2, Math.PI)
        .scale(1.25, 1, 1)
        .rotateX(0.12)
        .translate(0, 0.83, 0.57),
      trim,
    );
    kit.add('cloth', new THREE.SphereGeometry(0.035, 10, 8).translate(0, 1.0, 0.355), trim);
    for (const side of [-1, 1]) {
      kit.add(
        'goods',
        new THREE.SphereGeometry(0.068, 12, 10).scale(1, 1, 0.5).translate(side * 0.21, 0.83, 0.34),
        fur,
      );
      kit.add(
        'gloss',
        new THREE.SphereGeometry(0.06, 12, 10)
          .scale(1, 0.85, 0.5)
          .translate(side * 0.075, 0.785, 0.565),
        '#ffb53a',
      );
    }
    kit.add(
      'leather',
      new THREE.TorusGeometry(0.203, 0.014, 6, 24).rotateX(Math.PI / 2).translate(0, 0.785, 0.4),
      '#17121c',
    );
    kit.build(this.jockey, materials(), true);
  }

  /** Put it where it is (null: in the barn), and move it for how fast it's going. */
  place(pose: ReturnType<typeof horsePose>, dt: number): void {
    this.root.visible = pose !== null;
    if (!pose) {
      this.heading = null;
      return;
    }
    this.root.position.set(pose.x, 0, pose.z);
    // Turn smoothly (a quick about-turn in the gate, not a snap).
    if (this.heading === null) this.heading = pose.rotY;
    const diff = Math.atan2(Math.sin(pose.rotY - this.heading), Math.cos(pose.rotY - this.heading));
    this.heading += diff * Math.min(1, dt * 5);
    this.root.rotation.y = this.heading;

    const target = clamp((pose.speed - 2.2) / 4, 0, 1);
    this.pace += (target - this.pace) * Math.min(1, dt * 3);
    const run = smoothstep(this.pace, 0, 1);
    const moving = clamp(pose.speed / 1.2, 0, 1);
    // A stride covers so much ground, so the feet keep up with the track under them.
    this.phase = (this.phase + (dt * pose.speed) / lerp(1.7, 4.1, run)) % 1;
    const turn = Math.PI * 2;
    this.legs.forEach(({ hip, knee, foot }, i) => {
      const leg = LEGS[i]!;
      const a = (this.phase + lerp(leg.walk, leg.gallop, run)) * turn;
      const reach = lerp(0.36, leg.hind ? 0.78 : 0.86, run) * moving;
      // Forward is a negative turn about x. The leg folds as it comes through, straight to land.
      const swing = Math.sin(a);
      const lifting = Math.max(0, Math.cos(a));
      hip.rotation.x = -(swing * reach + (leg.hind ? 0.06 : -0.02) * run);
      const fold = lerp(0.75, leg.hind ? 1.35 : 1.75, run) * moving * lifting ** 1.3;
      knee.rotation.x = fold + (leg.hind ? 0.02 : 0);
      foot.rotation.x = fold * 0.55 - Math.max(0, -swing) * 0.25 * run;
    });
    const beat = this.phase * turn;
    // Rocking from haunches to shoulders; up off the ground once a stride.
    this.body.position.y = run * (0.05 + 0.07 * Math.sin(beat - 0.6)) - run * 0.06;
    this.body.rotation.x = run * 0.055 * Math.sin(beat + 0.9);
    this.neck.rotation.x = lerp(
      0.05 + 0.05 * Math.sin(beat * 2) * moving,
      0.36 + 0.13 * Math.sin(beat + 2.4),
      run,
    );
    this.tail.rotation.x = lerp(0.04, 1.05, run) + Math.sin(beat * (run > 0.5 ? 1 : 2)) * 0.07;
    this.tail.rotation.z = Math.sin(beat * 0.5) * lerp(0.1, 0.06, run);
    // The jockey stays level over it all, pushing with the neck.
    this.jockey.rotation.x = -this.body.rotation.x * 0.7 + lerp(-0.28, 0.02, run);
    this.jockey.position.y = 1.62 + run * (0.05 - 0.035 * Math.sin(beat - 0.6));
    this.jockey.position.z = 0.02 + run * 0.03 * Math.sin(beat + 2.4);
  }
}
