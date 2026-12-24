/**
 * Hairstyles and facial hair, made of locks: tapered, curving strands that grow from a point
 * on the head, bend the way they're combed, and lie over whatever's under them. Each style is
 * one mesh, made once and shared by everyone who wears it.
 *
 * In the head's own space (a ball of radius 0.58 at the origin, eyes at y 0.1, face toward +z).
 */
import type { FacialHair, HairStyle, HatStyle } from '@chip-chums/shared';
import * as THREE from 'three';
import { finish } from '../style/finish';
import { addMesh, noOutline, toon } from '../style/toon';
import type { SnoutStyle } from './parts';

const TAU = Math.PI * 2;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** The same dice every time, so a style always looks the same. */
function dice(seed: number): (spread?: number) => number {
  let a = seed * 7919 + 13;
  /** Somewhere from -spread to spread. */
  return (spread = 1) => {
    a = (a * 16807) % 2147483647;
    return (((a - 1) / 2147483646) * 2 - 1) * spread;
  };
}

interface Shape {
  width: number;
  thick: number;
  /** How wide it is where it grows, and at its tip, next to its widest. */
  root?: number;
  tip?: number;
  /**
   * How much it's shaded as part of the whole head of hair (1) rather than as a separate
   * strand (0): the more, the smoother it looks.
   */
  soft?: number;
}

/** Builds up locks into one mesh. */
class Locks {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  /** Which way the hair runs, for its shine. */
  private readonly runs: number[] = [];
  private readonly index: number[] = [];
  count = 0;
  /** The middle of a cloud of curls: shaded as one round shape. */
  cloud: THREE.Vector3 | null = null;

  /** `light`: the same locks with far fewer triangles, for hair seen from a way off. */
  constructor(
    private readonly roll: (spread?: number) => number,
    private readonly light: boolean,
  ) {}

  /** A lock along a path: a flattened tube lying flat to the head, darker at the root. */
  add(
    full: THREE.Vector3[],
    { width, thick, root = 0.6, tip = 0.05, soft = 0.72 }: Shape,
    detail = 6,
  ): void {
    // A curl needs all its points, or it's a zigzag.
    const curly = detail < 6 && full.length > 8;
    const path =
      this.light && !curly ? full.filter((_, i) => i % 2 === 0 || i === full.length - 1) : full;
    const sides = this.light ? 3 : detail;
    const first = this.positions.length / 3;
    const tone = 1 + this.roll(0.09);
    const streak = this.count++ * 3.7;
    const last = path.length - 1;
    const flat = vec(0, 0, 0);
    path.forEach((p, i) => {
      const along = path[Math.min(last, i + 1)]!.clone()
        .sub(path[Math.max(0, i - 1)]!)
        .normalize();
      // The flat side faces out from the head, turning smoothly along the way.
      const out = p.clone().normalize();
      if (i === 0) flat.copy(out).add(vec(0.01, 0.02, 0.03));
      flat.lerp(out, 0.25).addScaledVector(along, -flat.dot(along)).normalize();
      const across = along.clone().cross(flat).normalize();
      const t = i / last;
      const size =
        t < 0.3 ? lerp(root, 1, smoothstep(t, 0, 0.3)) : lerp(tip, 1, 1 - ((t - 0.3) / 0.7) ** 2.2);
      const light = tone * lerp(0.8, 1.08, smoothstep(t, 0, 0.6));
      const whole = this.cloud ? p.clone().sub(this.cloud).normalize() : flat;
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * TAU;
        const [c, d] = [Math.cos(a), Math.sin(a)];
        const at = p
          .clone()
          .addScaledVector(across, c * width * size * 0.5)
          .addScaledVector(flat, d * thick * size * 0.5);
        const n = across
          .clone()
          .multiplyScalar(c / width)
          .addScaledVector(flat, d / thick)
          .normalize()
          .lerp(whole, soft)
          .normalize();
        this.positions.push(at.x, at.y, at.z);
        this.normals.push(n.x, n.y, n.z);
        this.uvs.push(streak + s / sides, t);
        this.runs.push(along.x, along.y, along.z);
        this.colors.push(light, light, light);
      }
    });
    const ring = sides + 1;
    for (let i = 0; i < last; i++)
      for (let s = 0; s < sides; s++) {
        const a = first + i * ring + s;
        this.index.push(a, a + 1, a + ring, a + 1, a + ring + 1, a + ring);
      }
  }

  /** A dark ball inside a cloud of curls, so you can't see through it. */
  fill(center: THREE.Vector3, radius: THREE.Vector3): void {
    const ball = new THREE.SphereGeometry(1, this.light ? 14 : 28, this.light ? 10 : 20);
    const first = this.positions.length / 3;
    const p = ball.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const n = vec(p.getX(i), p.getY(i), p.getZ(i));
      this.positions.push(...n.clone().multiply(radius).add(center).toArray());
      this.normals.push(...n.toArray());
      this.uvs.push(0, 0);
      this.runs.push(0, 0, 0);
      this.colors.push(0.62, 0.62, 0.62);
    }
    for (const i of ball.index!.array) this.index.push(first + i);
  }

  /** Dark roots all over the scalp, so no fur shows between the locks. */
  roots(lift = 0): void {
    const cap = new THREE.SphereGeometry(0.622, this.light ? 36 : 72, this.light ? 24 : 48);
    const p = cap.getAttribute('position');
    /** Where each point of the ball went, if it's under the hair. */
    const at = new Map<number, number>();
    for (let i = 0; i < p.count; i++) {
      const n = vec(p.getX(i), p.getY(i), p.getZ(i)).normalize();
      if (!hasHair(n, lift + 0.03)) continue;
      at.set(i, this.positions.length / 3);
      this.positions.push(p.getX(i), p.getY(i), p.getZ(i));
      this.normals.push(...n.toArray());
      this.uvs.push(Math.atan2(n.x, n.z) * 6, n.y);
      this.runs.push(0, 0, 0);
      this.colors.push(0.68, 0.68, 0.68);
    }
    const index = cap.index!.array;
    for (let i = 0; i < index.length; i += 3) {
      const tri = [index[i]!, index[i + 1]!, index[i + 2]!];
      if (tri.every((v) => at.has(v))) this.index.push(...tri.map((v) => at.get(v)!));
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.setAttribute('run', new THREE.Float32BufferAttribute(this.runs, 3));
    g.setIndex(this.index);
    g.userData.locks = this.count;
    return g;
  }
}

/** Something hair lies over rather than through: a squashed ball. */
interface Solid {
  at: THREE.Vector3;
  r: THREE.Vector3;
}
const ball = (r: number): Solid => ({ at: vec(0, 0, 0), r: vec(r, r, r) });
/** The top of the chest, under a beard. */
const CHEST: Solid = { at: vec(0, -0.98, 0), r: vec(0.52, 0.72, 0.5) };
const MUZZLES: Record<SnoutStyle, Solid> = {
  button: { at: vec(0, -0.17, 0.43), r: vec(0.33, 0.225, 0.225) },
  bunny: { at: vec(0, -0.17, 0.43), r: vec(0.33, 0.225, 0.225) },
  round: { at: vec(0, -0.17, 0.43), r: vec(0.41, 0.3, 0.29) },
  long: { at: vec(0, -0.14, 0.56), r: vec(0.2, 0.15, 0.3) },
  pointed: { at: vec(0, -0.15, 0.55), r: vec(0.17, 0.14, 0.24) },
};

/**
 * Grow a hair's path from a point: it sets off along `dir`, is pulled `pull` more and more of
 * the way as it goes, and slides over anything solid.
 */
function grow(
  from: THREE.Vector3,
  dir: THREE.Vector3,
  length: number,
  pull: (p: THREE.Vector3, t: number) => THREE.Vector3,
  solids: readonly Solid[] = [],
  steps = 8,
): THREE.Vector3[] {
  const path = [from.clone()];
  const p = from.clone();
  const d = dir.clone().normalize();
  for (let i = 1; i <= steps; i++) {
    d.addScaledVector(pull(p, i / steps), 3 / steps).normalize();
    p.addScaledVector(d, length / steps);
    for (const { at, r } of solids) {
      const q = p.clone().sub(at).divide(r);
      if (q.length() < 1) p.copy(q.normalize().multiply(r).add(at));
    }
    path.push(p.clone());
  }
  return path;
}

/** Wind a path into a corkscrew. */
function coil(path: THREE.Vector3[], radius: number, turns: number, start: number, points = 16) {
  const curve = new THREE.CatmullRomCurve3(path);
  const side = vec(0, 0, 0);
  return Array.from({ length: points }, (_, i) => {
    const t = i / (points - 1);
    const along = curve.getTangent(t);
    if (i === 0) side.copy(Math.abs(along.y) < 0.9 ? vec(0, 1, 0) : vec(1, 0, 0));
    side.addScaledVector(along, -side.dot(along)).normalize();
    const other = along.clone().cross(side);
    const a = start + t * turns * TAU;
    const r = radius * smoothstep(t, 0, 0.2);
    return curve
      .getPoint(t)
      .addScaledVector(side, Math.cos(a) * r)
      .addScaledVector(other, Math.sin(a) * r);
  });
}

/** Evenly spread directions, all round. */
const allRound = (n: number) =>
  Array.from({ length: n }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / n;
    const a = i * 2.39996;
    const r = Math.sqrt(1 - y * y);
    return vec(Math.cos(a) * r, y, Math.sin(a) * r);
  });

/**
 * Above the hairline: high on the forehead (highest at the temples, dipping a little in the
 * middle), down past the ears, and low at the back.
 */
const hasHair = (u: THREE.Vector3, lift = 0) => {
  const temples = u.z > 0 ? 0.09 * u.z * Math.sin(Math.min(1, Math.abs(u.x) * 2.2) * 2.4) : 0;
  return u.y > 0.22 + (u.z > 0 ? 0.52 : 0.7) * u.z + temples + lift;
};
const scalp = (n: number, lift = 0) => allRound(n).filter((u) => hasHair(u, lift));

/** Points evenly along the edge of the hair, all the way round. */
const hairline = (n: number) =>
  Array.from({ length: n }, (_, i) => {
    const around = (i / n) * TAU;
    let lat = 1.5;
    while (lat > -1.2 && hasHair(onFace(lat, around, 1))) lat -= 0.02;
    return onFace(lat, around, 1);
  });

/** Lying along the head at `p`, toward `to`. */
function toward(p: THREE.Vector3, to: THREE.Vector3): THREE.Vector3 {
  const out = p.clone().normalize();
  const d = to.clone().sub(p);
  return d.addScaledVector(out, -d.dot(out)).normalize();
}

/** Hair combed from the hairline to be tied at a point, with a few wisps that got away. */
function gathered(locks: Locks, tie: THREE.Vector3, roll: (s?: number) => number): void {
  // Pulled back loosely, so it stands up a bit over the crown.
  const head: Solid = { at: vec(0, 0.03, -0.02), r: vec(0.65, 0.68, 0.655) };
  locks.roots();
  for (const u of [...hairline(84), ...hairline(61), ...scalp(260)]) {
    // A soft, uneven edge, not a line.
    const from = u
      .clone()
      .setY(u.y + roll(0.035))
      .normalize()
      .multiplyScalar(0.6);
    const far = u.angleTo(tie) * 0.64;
    if (far < 0.12) continue;
    locks.add(
      grow(from, toward(from, tie), Math.min(0.72, far), (p) => toward(p, tie), [head], 9),
      { width: 0.15 + roll(0.03), thick: 0.04, root: 0.5, tip: 0.4, soft: 0.85 },
    );
  }
  // Two loose strands framing the face, and a few short hairs at the nape.
  for (const side of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const from = onFace(0.62 - i * 0.045, side * (0.72 + i * 0.07), 0.6);
      locks.add(
        grow(
          from,
          vec(side * 0.9, 0.25, 0.35),
          0.52 - i * 0.05 + roll(0.03),
          (p, t) => vec(t < 0.5 ? side * 0.25 : -side * 0.3, -0.9, p.z > 0.3 ? -0.2 : 0.05),
          [ball(0.66)],
          12,
        ),
        { width: 0.062, thick: 0.03, root: 0.5, tip: 0.02 },
      );
    }
}

type Grower = (locks: Locks, roll: (spread?: number) => number) => void;

const HAIR: Record<Exclude<HairStyle, 'none'>, Grower> = {
  // A quiff: a soft sweep of locks up off the crown, over and to one side.
  tuft(locks, roll) {
    for (let i = 0; i < 34; i++) {
      const [x, z] = [roll(0.2), roll(0.2)];
      const from = vec(x, Math.sqrt(0.33 - x * x - (z + 0.08) ** 2), z + 0.08);
      const over = vec(0.9, -0.62, 0.42);
      locks.add(
        grow(
          from,
          vec(x * 0.9 - 0.35, 1, 0.28 + z),
          0.44 + roll(0.07) - Math.abs(x) * 0.5,
          (_, t) => over.clone().multiplyScalar(t * 1.25),
          [ball(0.6)],
          11,
        ),
        { width: 0.13, thick: 0.055, root: 0.75, tip: 0.02, soft: 0.6 },
      );
    }
  },
  // Chunky, wind-swept spikes: up and back, each with a bend in it.
  spikes(locks, roll) {
    locks.roots(0.04);
    for (const u of [...hairline(26), ...scalp(120, 0.02)]) {
      const front = smoothstep(u.z, 0, 0.8);
      const dir = u.clone().add(vec(roll(0.16) + 0.12, 0.55 + 0.25 * front, -0.22 - 0.2 * front));
      const lean = roll(0.22) + 0.18;
      locks.add(
        grow(
          u.clone().multiplyScalar(0.57),
          dir,
          0.31 + 0.1 * front + 0.06 * u.y + roll(0.05),
          (_, t) => vec(lean * t, 0.16 - 0.2 * t, -0.3 * t),
          [],
          9,
        ),
        { width: 0.21, thick: 0.13, root: 0.85, tip: 0, soft: 0.5 },
        8,
      );
    }
  },
  mohawk(locks, roll) {
    for (let i = 0; i < 40; i++) {
      const t = i / 39;
      const theta = lerp(0.8, -1.75, t);
      // Tallest over the crown, tapering down the back.
      const tall = 0.5 * Math.sin(lerp(0.6, 2.75, t)) + 0.06;
      for (const x of [-0.09, -0.03, 0.03, 0.09]) {
        const from = vec(x + roll(0.012), Math.cos(theta) * 0.56, Math.sin(theta) * 0.56);
        const dir = from.clone().setX(-x * 0.7 + roll(0.05));
        const edge = 1 - 2.2 * Math.abs(x);
        locks.add(
          grow(from, dir, tall * edge + roll(0.03), (_, k) => vec(0, 0.04, -0.42 * k), [], 10),
          { width: 0.13, thick: 0.07, root: 0.9, tip: 0.06, soft: 0.55 },
        );
      }
    }
  },
  bun(locks, roll) {
    gathered(locks, vec(0, 0.62, -0.1), roll);
    // The bun: locks wound round and round.
    const middle = vec(0, 0.84, -0.1);
    locks.cloud = middle;
    locks.fill(middle, vec(0.235, 0.2, 0.235));
    for (let i = 0; i < 40; i++) {
      const axis = vec(roll(0.55), 1, roll(0.55)).normalize();
      const a = vec(1, 0, 0).cross(axis).normalize();
      const b = axis.clone().cross(a);
      const start = roll(Math.PI);
      const r = 0.25 + roll(0.014);
      const lift = roll(0.14);
      locks.add(
        Array.from({ length: 16 }, (_, k) => {
          const w = start + (k / 15) * 3.8;
          return a
            .clone()
            .multiplyScalar(Math.cos(w))
            .addScaledVector(b, Math.sin(w))
            .multiplyScalar(Math.sqrt(r * r - lift * lift))
            .addScaledVector(axis, lift)
            .multiply(vec(1, 0.85, 1))
            .add(middle);
        }),
        { width: 0.12, thick: 0.055, root: 0.3, tip: 0.2, soft: 0.6 },
      );
    }
    locks.cloud = null;
  },
  ponytail(locks, roll) {
    const tie = vec(0, 0.32, -0.62);
    gathered(locks, tie, roll);
    // A fringe, swept across the forehead to one side.
    for (let i = 0; i < 26; i++) {
      const k = i / 25;
      const from = onFace(0.86 - 0.16 * k + roll(0.05), lerp(-0.5, 0.62, k) + roll(0.03), 0.625);
      locks.add(
        grow(
          from,
          vec(0.75, 0.5, 0.6),
          lerp(0.5, 0.34, k) + roll(0.03),
          (_, t) => vec(0.75, -0.95 * smoothstep(t, 0.1, 0.6), -0.15),
          [ball(0.665)],
          12,
        ),
        { width: 0.13, thick: 0.04, root: 0.6, tip: 0.05, soft: 0.8 },
      );
    }
    // Up out of the tie, over, and down in one swing that flicks up at the end.
    for (let i = 0; i < 46; i++) {
      const from = tie.clone().add(vec(roll(0.05), roll(0.05), -0.02));
      const wide = roll(0.34);
      locks.add(
        grow(
          from,
          vec(wide, 0.55 + roll(0.22), -1),
          1.02 + roll(0.14),
          (p, t) => vec(t < 0.6 ? wide * 0.25 : -p.x * 1.3, -1.05, t > 0.72 ? -0.75 : 0.2),
          [],
          13,
        ),
        { width: 0.12, thick: 0.055, root: 0.45, tip: 0.02, soft: 0.6 },
      );
    }
  },
  // Parted in the middle, swept back off the face each side, and falling to the jaw.
  bob(locks, roll) {
    const head = ball(0.65);
    locks.roots();
    const parting = Array.from({ length: 56 }, (_, i) =>
      onFace(lerp(0.82, 3.5, i / 55), i % 2 ? 0.025 : -0.025, 1),
    );
    for (const u of [...parting, ...hairline(76), ...scalp(400)]) {
      const from = u.clone().multiplyScalar(0.605);
      const side = Math.sign(from.x) || 1;
      const front = smoothstep(u.z, 0.25, 0.75);
      const fall = (p: THREE.Vector3, t: number) =>
        p.y > 0.24
          ? vec(side * lerp(0.55, 1.15, front), -0.75, -0.25 * front)
          : // Below the ears: clear of the face, and tucked in at the ends.
            vec(t > 0.75 ? -side * 0.55 : 0, -1, p.z > 0.2 ? -0.75 : 0);
      locks.add(
        grow(
          from,
          toward(from, vec(side * 2, 0.1, from.z + 0.3 * front)),
          clamp(0.56 + u.y * 0.58, 0.24, 1.12) + roll(0.025),
          fall,
          [head],
          13,
        ),
        { width: 0.155, thick: 0.045, root: 0.6, tip: 0.3, soft: 0.84 },
      );
    }
  },
  // Big loose ringlets.
  curls(locks, roll) {
    locks.roots();
    locks.cloud = vec(0, 0.1, -0.08);
    for (const u of [...hairline(30), ...scalp(210)]) {
      const path = grow(
        u.clone().multiplyScalar(0.58),
        u.clone().add(vec(roll(0.35), roll(0.35) + 0.15, roll(0.35))),
        0.33 + roll(0.06),
        (p, t) => vec(p.x * 0.5, -1.1 * t, 0),
        [ball(0.63)],
        6,
      );
      locks.add(
        coil(path, 0.066, 1.7, roll(Math.PI), 20),
        { width: 0.105, thick: 0.08, root: 0.7, tip: 0.25, soft: 0.42 },
        6,
      );
    }
    locks.cloud = null;
  },
  pompadour(locks, roll) {
    const head = ball(0.645);
    locks.roots();
    // The back and sides, short and slicked back.
    for (const u of [...hairline(80), ...scalp(280)]) {
      const from = u.clone().multiplyScalar(0.605);
      locks.add(
        grow(
          from,
          toward(from, vec(0, 0.1, -2)),
          0.4,
          (p) => toward(p, vec(0, -0.3, -2)),
          [head],
          9,
        ),
        { width: 0.15, thick: 0.035, root: 0.5, tip: 0.2, soft: 0.88 },
      );
    }
    // The front: up off the forehead in a big wave, and rolled back over the top.
    for (let row = 0; row < 5; row++)
      for (let i = 0; i < 15; i++) {
        const x = lerp(-0.36, 0.36, i / 14) + roll(0.012);
        const z = Math.sqrt(Math.max(0, 0.36 - x * x)) * (0.72 - row * 0.15);
        const from = vec(x, Math.sqrt(Math.max(0.05, 0.345 - x * x - z * z)), z);
        const high = 1 - (x / 0.44) ** 2;
        locks.add(
          grow(
            from,
            vec(x * 0.8 + 0.12, 1, 0.95 - row * 0.24),
            (0.82 - row * 0.06) * (0.5 + 0.5 * high) + roll(0.02),
            (_, t) => vec(0.1 - x * 0.2, -0.95 * t, -1.2),
            [ball(0.665)],
            14,
          ),
          { width: 0.15, thick: 0.06, root: 0.7, tip: 0, soft: 0.74 },
        );
      }
  },
  afro(locks, roll) {
    const middle = vec(0, 0.38, -0.16);
    const size = vec(0.66, 0.62, 0.64);
    locks.cloud = middle;
    locks.fill(middle, size.clone().multiplyScalar(0.99));
    for (const u of allRound(620)) {
      const from = u.clone().multiply(size).add(middle);
      if (from.length() < 0.56 || (from.z > 0.1 && from.y < 0.33)) continue;
      const path = grow(
        from,
        u,
        0.085 + roll(0.015),
        () => vec(roll(0.5), roll(0.5), roll(0.5)),
        [],
        3,
      );
      locks.add(
        coil(path, 0.034, 1.3, roll(Math.PI), 9),
        { width: 0.055, thick: 0.046, tip: 0.1, soft: 0.68 },
        5,
      );
    }
    locks.cloud = null;
  },
};

/** Just under the nose, for each kind of snout. */
const UNDER_NOSE: Record<SnoutStyle, { y: number; z: number }> = {
  button: { y: -0.15, z: 0.655 },
  bunny: { y: -0.15, z: 0.655 },
  long: { y: -0.2, z: 0.8 },
  pointed: { y: -0.215, z: 0.73 },
  round: { y: -0.18, z: 0.715 },
};

/** Over the lip, combed out to each side; `curl` turns the ends up. */
function mustache(
  locks: Locks,
  roll: (s?: number) => number,
  snout: SnoutStyle,
  big: number,
  curl = false,
): void {
  const at = UNDER_NOSE[snout];
  const muzzle = MUZZLES[snout];
  // On a thin snout it can't lie round the sides, so it hangs.
  const thin = snout === 'long' || snout === 'pointed';
  for (const side of [-1, 1])
    for (let i = 0; i < 12; i++) {
      const from = vec(side * (0.012 + 0.006 * i), at.y + roll(0.018), at.z - 0.005 * i);
      locks.add(
        grow(
          from,
          vec(side, 0.12 + roll(0.22), 0.1),
          (curl ? 0.36 : 0.23 * big) + roll(0.03),
          (_, t) =>
            curl && t > 0.45 ? vec(side * -0.1, 1.5, 0) : vec(0, -0.42, thin ? -0.15 : -0.35),
          [muzzle],
        ),
        { width: 0.075 * big, thick: 0.04, root: 0.7, tip: 0.02, soft: 0.6 },
      );
    }
}

/** A point on the face: `lat` up from the middle and `around` from the front (radians). */
const onFace = (lat: number, around: number, r = 0.58) =>
  vec(
    Math.sin(around) * Math.cos(lat) * r,
    Math.sin(lat) * r,
    Math.cos(around) * Math.cos(lat) * r,
  );

function sideburns(locks: Locks, roll: (s?: number) => number): void {
  for (const side of [-1, 1])
    for (let i = 0; i < 20; i++) {
      const from = onFace(lerp(0.2, -0.4, i / 19), side * (1.28 + roll(0.16)));
      locks.add(
        grow(from, vec(side * 0.35, -1, 0.15), 0.19 + roll(0.03), () => vec(-side * 0.1, -0.4, 0), [
          ball(0.635),
        ]),
        { width: 0.11, thick: 0.045, tip: 0.1, soft: 0.8 },
      );
    }
}

const FACIAL: Record<
  Exclude<FacialHair, 'none'>,
  (...a: [...Parameters<Grower>, SnoutStyle]) => void
> = {
  soulPatch(locks, roll, snout) {
    const { at, r } = MUZZLES[snout];
    for (let i = 0; i < 9; i++)
      locks.add(
        grow(
          vec(roll(0.045), at.y - r.y * 0.72, at.z + r.z * 0.68),
          vec(roll(0.2), -1, 0.5),
          0.13 + roll(0.02),
          (p) => vec(-p.x * 6, -0.5, 0),
        ),
        { width: 0.06, thick: 0.04, soft: 0.6 },
      );
  },
  mustache: (locks, roll, snout) => mustache(locks, roll, snout, 1.25),
  handlebar: (locks, roll, snout) => mustache(locks, roll, snout, 1, true),
  sideburns,
  goatee(locks, roll, snout) {
    mustache(locks, roll, snout, 0.95);
    const { at, r } = MUZZLES[snout];
    for (let i = 0; i < 34; i++) {
      const x = roll(0.15);
      const from = vec(x, at.y - r.y * 0.85 + roll(0.03), at.z + 0.02 + roll(0.09));
      locks.add(
        grow(from, vec(x * 1.5, -1, 0.45), 0.34 + roll(0.05) - Math.abs(x) * 0.7, (p) =>
          vec(-p.x * 3.2, -0.5, -0.12),
        ),
        { width: 0.1, thick: 0.05, tip: 0.05, soft: 0.65 },
      );
    }
  },
  beard(locks, roll, snout) {
    const solids = [ball(0.63), MUZZLES[snout], CHEST];
    // Rows from the neck up, each lying over the one below.
    for (let row = 0; row < 8; row++)
      for (let i = 0; i < 23; i++) {
        const around = lerp(-1.42, 1.42, i / 22) + roll(0.05);
        const front = 1 - smoothstep(Math.abs(around), 0.35, 1.3);
        // Up to the ears at the sides, but only to under the mouth in front.
        const lat = lerp(-1.05, lerp(0.12, -0.52, front), row / 7) + roll(0.04);
        const from = onFace(lat, around);
        locks.add(
          grow(
            from,
            vec(from.x * 0.7, -0.8, from.z * 0.9),
            lerp(0.2, 0.36, front) + roll(0.04),
            (p) => vec(-p.x * 1.1, -0.65, 0),
            solids,
          ),
          { width: 0.15, thick: 0.055, tip: 0.1, soft: 0.74 },
        );
      }
    mustache(locks, roll, snout, 1.15);
  },
};

/** Each style's mesh, made the first time someone wears it. */
const made = new Map<string, THREE.BufferGeometry>();
function styled(style: string, grower: Grower, light: boolean): THREE.BufferGeometry {
  const key = `${style}|${light}`;
  let g = made.get(key);
  if (!g) {
    const roll = dice([...style].reduce((sum, c) => sum + c.charCodeAt(0), 1));
    const locks = new Locks(roll, light);
    grower(locks, roll);
    made.set(key, (g = locks.build()));
  }
  return g;
}

/** How far off hair is before the lighter version will do (metres). */
const CLOSE = 7;

/** Hair on a head: every lock up close, the lighter version from further off. */
function wear(
  head: THREE.Object3D,
  name: string,
  color: string,
  geometry: (light: boolean) => THREE.BufferGeometry,
): void {
  const lod = new THREE.LOD();
  const material = hairOf(color);
  for (const light of [false, true]) {
    const mesh = addMesh(lod, geometry(light), material);
    mesh.name = light ? `${name}-far` : name;
    lod.addLevel(mesh, light ? CLOSE : 0, 0.1);
  }
  head.add(lod);
}

const hairOf = (color: string) =>
  finish(noOutline(toon(color, { vertexColors: true, side: THREE.DoubleSide })), 'hair');

/** How far each style lifts the ears, so they still show above it. */
const EAR_LIFT: Partial<Record<HairStyle, number>> = {
  spikes: 0.1,
  bun: 0.06,
  ponytail: 0.06,
  bob: 0.07,
  curls: 0.13,
  pompadour: 0.07,
  afro: 0.36,
};

/** Hair pressed flat where a hat covers it, or pinched in by a headband. */
function underHat(
  hair: Exclude<HairStyle, 'none'>,
  hat: HatStyle,
  light: boolean,
): THREE.BufferGeometry {
  const loose = styled(hair, HAIR[hair], light);
  if (hat === 'none') return loose;
  const band = hat === 'headband';
  // A cap hugs the head; there's room under a brim for hair to lie over the fur.
  const snug = band || hat === 'cap' || hat === 'beanie' || !EAR_LIFT[hair];
  const flat = snug ? 0.6 : 0.64;
  const key = `${hair}|${band ? 'band' : flat}|${light}`;
  let g = made.get(key);
  if (g) return g;
  g = loose.clone();
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const v = vec(p.getX(i), p.getY(i), p.getZ(i));
    const covered = band
      ? 1 - smoothstep(Math.abs(v.y - 0.24 - v.z * 0.15), 0.05, 0.16)
      : smoothstep(v.y, 0.12, 0.34);
    const r = v.length();
    if (r > 0.6) v.multiplyScalar(lerp(1, (flat + (r - 0.6) * 0.04) / r, covered));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  made.set(key, g);
  return g;
}

/** The head grows no fur of its own under a full head of hair (see critter.ts). */
export function baldUnderHair(skull: THREE.BufferGeometry, hair: HairStyle): void {
  if (!EAR_LIFT[hair]) return;
  const p = skull.getAttribute('position');
  const bald = (skull.getAttribute('bald')?.array ?? new Float32Array(p.count)) as Float32Array;
  for (let i = 0; i < p.count; i++)
    if (hasHair(vec(p.getX(i), p.getY(i), p.getZ(i)).normalize(), 0.02)) bald[i] = 1;
  skull.setAttribute('bald', new THREE.BufferAttribute(bald, 1));
}

export function addHair(
  head: THREE.Object3D,
  hair: HairStyle,
  color: string,
  hat: HatStyle = 'none',
): void {
  if (hair === 'none') return;
  wear(head, 'hair', color, (light) => underHat(hair, hat, light));
  const covered = hat !== 'none' && hat !== 'headband';
  if (!covered)
    for (const ear of head.children)
      if (ear.name === 'ear')
        ear.position.multiplyScalar(1 + (EAR_LIFT[hair] ?? 0) / ear.position.length());
  if (covered && hair === 'bun') return;
  const tie = { bun: vec(0, 0.655, -0.1), ponytail: vec(0, 0.33, -0.64) }[hair as string];
  if (!tie) return;
  const band = addMesh(
    head,
    new THREE.TorusGeometry(hair === 'bun' ? 0.17 : 0.075, 0.036, 8, 18),
    finish(toon('#ff7aa8'), 'cloth'),
    tie,
  );
  if (hair === 'bun') band.rotation.x = Math.PI / 2;
}

export function addFacialHair(
  head: THREE.Object3D,
  facial: FacialHair,
  color: string,
  snout: SnoutStyle,
): void {
  if (facial === 'none') return;
  wear(head, 'facial-hair', color, (light) =>
    styled(`${facial}|${snout}`, (locks, roll) => FACIAL[facial](locks, roll, snout), light),
  );
}
