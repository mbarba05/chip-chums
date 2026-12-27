/**
 * What stands along the streets, in both looks: traffic lights, hydrants, bins, newspaper
 * boxes, parking meters, mailboxes, palms, and power poles with their wires. Where they all
 * stand is in the shared layout, as they're solid.
 */
import {
  CURB_THINGS,
  LANE_OFFSET,
  SIGNAL_POSTS,
  signalColor,
  type CurbThing,
  type SignalColor,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finish, plant } from '../style/finish';
import { addMesh, noOutline, toon } from '../style/toon';

type Vec = [number, number, number];

/** Pieces gathered by color, then drawn as one mesh a color. */
class Pieces {
  private readonly by = new Map<string, THREE.BufferGeometry[]>();
  at = new THREE.Matrix4();

  add(color: string, g: THREE.BufferGeometry): this {
    const flat = g.index ? g.toNonIndexed() : g;
    this.by.set(color, [...(this.by.get(color) ?? []), flat.applyMatrix4(this.at)]);
    return this;
  }
  box(color: string, [w, h, d]: Vec, [x, y, z]: Vec): this {
    return this.add(color, new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  }
  can(color: string, [top, bottom, h]: Vec, [x, y, z]: Vec, sides = 12): this {
    return this.add(color, new THREE.CylinderGeometry(top, bottom, h, sides).translate(x, y, z));
  }
  bar(color: string, r: number, from: THREE.Vector3, to: THREE.Vector3, sides = 8): this {
    const way = to.clone().sub(from);
    const g = new THREE.CylinderGeometry(r, r, way.length(), sides, 1, sides < 5);
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        way.clone().normalize(),
      ),
    );
    const mid = from.clone().addScaledVector(way, 0.5);
    return this.add(color, g.translate(mid.x, mid.y, mid.z));
  }
  build(parent: THREE.Object3D, shadows = true): void {
    for (const [color, list] of this.by) {
      const mesh = new THREE.Mesh(mergeGeometries(list)!, toon(color));
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      parent.add(mesh);
      for (const g of list) g.dispose();
    }
  }
}

const IRON = '#23252b';
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Each built with its front facing +z. */
const BUILD: Record<Exclude<CurbThing['kind'], 'palm'>, (p: Pieces, n: number) => void> = {
  hydrant(p) {
    const red = '#c9342c';
    p.can(red, [0.21, 0.23, 0.1], [0, 0.05, 0]);
    p.can(red, [0.14, 0.15, 0.6], [0, 0.38, 0]);
    p.can(red, [0.18, 0.18, 0.06], [0, 0.66, 0]);
    p.add(red, new THREE.SphereGeometry(0.15, 12, 6, 0, 7, 0, Math.PI / 2).translate(0, 0.68, 0));
    p.can('#e8e2d2', [0.045, 0.045, 0.08], [0, 0.86, 0], 6);
    const cap = (r: number, long: number) => new THREE.CylinderGeometry(r, r, long, 10);
    p.add(
      red,
      cap(0.075, 0.5)
        .rotateZ(Math.PI / 2)
        .translate(0, 0.5, 0),
    );
    p.add(
      '#e8e2d2',
      cap(0.085, 0.06)
        .rotateZ(Math.PI / 2)
        .translate(0.26, 0.5, 0),
    );
    p.add(
      '#e8e2d2',
      cap(0.085, 0.06)
        .rotateZ(Math.PI / 2)
        .translate(-0.26, 0.5, 0),
    );
    p.add(
      '#e8e2d2',
      cap(0.1, 0.14)
        .rotateX(Math.PI / 2)
        .translate(0, 0.46, 0.17),
    );
  },
  bin(p) {
    p.can(IRON, [0.27, 0.24, 0.06], [0, 0.05, 0]);
    p.can('#3c4a44', [0.27, 0.23, 0.8], [0, 0.46, 0], 16);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const [x, z] = [Math.sin(a), Math.cos(a)];
      p.bar(IRON, 0.018, v(x * 0.27, 0.06, z * 0.27), v(x * 0.32, 0.92, z * 0.32), 5);
    }
    p.add(
      IRON,
      new THREE.TorusGeometry(0.32, 0.03, 6, 20).rotateX(Math.PI / 2).translate(0, 0.92, 0),
    );
    p.can(IRON, [0.14, 0.33, 0.1], [0, 1.16, 0], 16);
    for (const s of [-1, 1]) p.box(IRON, [0.04, 0.24, 0.04], [s * 0.28, 1.03, 0]);
  },
  news(p, n) {
    const color = ['#2f6fb8', '#d9a22b', '#b8323a'][n % 3]!;
    p.can(IRON, [0.05, 0.05, 0.4], [0, 0.2, 0]);
    p.box(IRON, [0.4, 0.04, 0.36], [0, 0.03, 0]);
    p.box(color, [0.52, 0.72, 0.44], [0, 0.74, 0]);
    p.box(color, [0.52, 0.2, 0.3], [0, 1.18, -0.05]);
    p.box(IRON, [0.42, 0.36, 0.02], [0, 0.86, 0.222]);
    p.box('#efe8d8', [0.34, 0.27, 0.02], [0, 0.85, 0.232]);
    p.box(IRON, [0.28, 0.05, 0.02], [0, 0.93, 0.24]);
    p.box('#d9d4c8', [0.2, 0.03, 0.05], [0, 0.6, 0.24]);
  },
  meter(p) {
    p.can('#6f757c', [0.035, 0.045, 1.15], [0, 0.57, 0], 8);
    p.box('#3d434a', [0.2, 0.28, 0.14], [0, 1.27, 0]);
    p.add(
      '#3d434a',
      new THREE.CylinderGeometry(0.1, 0.1, 0.14, 14, 1, false, 0, Math.PI)
        .rotateZ(Math.PI / 2)
        .rotateY(Math.PI / 2)
        .translate(0, 1.41, 0),
    );
    p.box('#cfe3d2', [0.13, 0.08, 0.01], [0, 1.41, 0.073]);
    p.box('#d9a22b', [0.03, 0.09, 0.01], [0, 1.24, 0.073]);
  },
  mailbox(p) {
    const blue = '#2a4f95';
    for (const x of [-0.24, 0.24])
      for (const z of [-0.2, 0.2]) p.box(blue, [0.06, 0.2, 0.06], [x, 0.1, z]);
    p.box(blue, [0.6, 0.82, 0.54], [0, 0.6, 0]);
    p.add(
      blue,
      new THREE.CylinderGeometry(0.27, 0.27, 0.6, 18).rotateZ(Math.PI / 2).translate(0, 1.01, 0),
    );
    p.box('#1c376b', [0.44, 0.05, 0.04], [0, 1.12, 0.25]);
    p.box('#efe8d8', [0.36, 0.22, 0.01], [0, 0.72, 0.275]);
    p.box('#b8323a', [0.36, 0.05, 0.012], [0, 0.72, 0.276]);
  },
  pole(p, n) {
    const wood = '#5d4634';
    p.can(wood, [0.12, 0.17, POLE_TOP], [0, POLE_TOP / 2, 0], 10);
    // The arm lies across the street's line, so its wires run along it.
    p.box(wood, [0.12, 0.14, 2.1], [0, ARM_Y, 0]);
    p.bar(IRON, 0.02, v(0, ARM_Y - 0.6, 0), v(0, ARM_Y, 0.7), 5);
    p.bar(IRON, 0.02, v(0, ARM_Y - 0.6, 0), v(0, ARM_Y, -0.7), 5);
    for (const z of WIRES) p.can('#7d8f8a', [0.03, 0.055, 0.16], [0, ARM_Y + 0.15, z], 8);
    if (n % 2) {
      p.can('#8b9094', [0.27, 0.27, 0.8], [0, 6.7, -0.42], 16);
      p.can('#6d7276', [0.1, 0.29, 0.1], [0, 7.14, -0.42], 16);
      p.box(IRON, [0.1, 0.5, 0.16], [0, 6.7, -0.15]);
    }
    // Bills stapled round it.
    p.box(n % 3 ? '#efe3b8' : '#cfe0ee', [0.2, 0.28, 0.01], [0, 1.6, 0.165]);
  },
};

const POLE_TOP = 8.8;
const ARM_Y = 8.2;
const WIRES = [-0.9, -0.35, 0.9];

/** From each power pole to the next one up the street, sagging. */
function addWires(p: Pieces): void {
  p.at = new THREE.Matrix4();
  const poles = CURB_THINGS.filter((c) => c.kind === 'pole');
  for (const a of poles) {
    // Its arm lies along its front, so the street runs the other way.
    const alongX = Math.abs(Math.cos(a.rotY)) > 0.5;
    const [line, spot] = alongX ? (['z', 'x'] as const) : (['x', 'z'] as const);
    const b = poles
      .filter((o) => Math.abs(o[line] - a[line]) < 0.1 && o[spot] > a[spot] + 1)
      .sort((q, r) => q[spot] - r[spot])[0];
    if (!b || b[spot] - a[spot] > 62) continue;
    const sag = (b[spot] - a[spot]) * 0.022;
    for (const w of WIRES) {
      const end = (o: CurbThing) =>
        v(o.x + Math.sin(o.rotY) * w, ARM_Y + 0.24, o.z + Math.cos(o.rotY) * w);
      const [from, to] = [end(a), end(b)];
      const point = (k: number) => {
        const q = from.clone().lerp(to, k);
        q.y -= sag * 4 * k * (1 - k);
        return q;
      };
      for (let i = 0; i < 8; i++) p.bar('#17181b', 0.018, point(i / 8), point((i + 1) / 8), 3);
    }
  }
}

/** A tall palm, like the ones along the streets. */
export function addPalm(g: THREE.Object3D, x: number, z: number): void {
  const leaf = finish(toon('#3fbf6e'), 'hidden');
  const bark = finish(toon('#7a5a3a'), 'hidden');
  plant(
    addMesh(g, new THREE.CylinderGeometry(0.13, 0.2, 11, 8), bark, { x, y: 5.5, z }),
    'streetPalm',
    5.5,
  );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const frond = addMesh(g, new THREE.ConeGeometry(0.3, 2, 4), leaf, {
      x: x + Math.sin(a) * 0.85,
      y: 10.95,
      z: z + Math.cos(a) * 0.85,
    });
    frond.rotation.set(Math.cos(a) * 1.95, 0, -Math.sin(a) * 1.95);
  }
}

function addPalms(g: THREE.Group): void {
  for (const { kind, x, z } of CURB_THINGS) if (kind === 'palm') addPalm(g, x, z);
}

/** Traffic lights: the posts and arms stand still, the lamps change. */
export class SignalLights {
  readonly root = new THREE.Group();
  private readonly lamps: THREE.InstancedMesh;
  /** Which light each lamp is one of, and its color. */
  private readonly which: Array<{ post: (typeof SIGNAL_POSTS)[number]; color: SignalColor }> = [];
  private shown = '';

  constructor(p: Pieces) {
    const at: THREE.Matrix4[] = [];
    const lens = new THREE.CircleGeometry(0.125, 16);
    for (const post of SIGNAL_POSTS) {
      const { along, dir, crossing } = post;
      // Facing the traffic coming in; the arm reaches out to its left, over its lane.
      const face = along === 'x' ? (-dir * Math.PI) / 2 : dir > 0 ? Math.PI : 0;
      const m = new THREE.Matrix4().makeRotationY(face).setPosition(post.x, 0, post.z);
      p.at = m;
      const reach = (along === 'x' ? crossing.halfX : crossing.halfZ) + 0.8 - LANE_OFFSET;
      p.can(IRON, [0.2, 0.24, 0.5], [0, 0.25, 0]);
      p.can(IRON, [0.08, 0.12, 6], [0, 3, 0]);
      // (Facing them, their left is this way.)
      p.bar(IRON, 0.06, v(0, 5.7, 0), v(reach + 0.5, 6, 0));
      const head = (x: number, y: number, z: number) => {
        p.box('#1b1c20', [0.38, 1.12, 0.26], [x, y, z]);
        p.box('#d9a22b', [0.52, 1.26, 0.03], [x, y, z - 0.09]);
        (['red', 'amber', 'green'] as const).forEach((color, i) => {
          const ly = y + 0.35 - i * 0.35;
          p.add(
            '#1b1c20',
            new THREE.CylinderGeometry(0.155, 0.155, 0.2, 12, 1, true, Math.PI / 2, Math.PI)
              .rotateX(Math.PI / 2)
              .translate(x, ly, z + 0.21),
          );
          at.push(m.clone().multiply(new THREE.Matrix4().makeTranslation(x, ly, z + 0.136)));
          this.which.push({ post, color });
        });
      };
      head(reach, 5.4, 0.12);
      head(0, 3.3, 0.24);
    }
    const glow = noOutline(new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    glow.userData.live = true;
    this.lamps = new THREE.InstancedMesh(lens, glow, at.length);
    at.forEach((m, i) => this.lamps.setMatrixAt(i, m));
    this.lamps.frustumCulled = false;
    this.root.add(this.lamps);
    this.update(0);
  }

  /** `now` is the shared clock (ms): everybody sees the same lights, as do the drivers. */
  update(now: number): void {
    const lit = this.which.map(
      ({ post, color }) => signalColor(post.crossing, post.along, now) === color,
    );
    const key = lit.map(Number).join('');
    if (key === this.shown) return;
    this.shown = key;
    const c = new THREE.Color();
    this.which.forEach(({ color }, i) => {
      c.set(SHINE[color]).multiplyScalar(lit[i] ? 2.2 : 0.07);
      this.lamps.setColorAt(i, c);
    });
    this.lamps.instanceColor!.needsUpdate = true;
  }
}
const SHINE: Record<SignalColor, string> = { red: '#ff2a1c', amber: '#ffae1a', green: '#2bff7a' };

/** The white line you stop behind at the lights. */
function addStopLines(g: THREE.Group): void {
  const paint = noOutline(toon('#d8d4e6'));
  for (const { crossing: s, along, dir } of SIGNAL_POSTS) {
    const half = along === 'x' ? s.halfX : s.halfZ;
    const wide = half - 0.9;
    // The right-hand half of the road, short of the crosswalk.
    const side = 0.35 + wide / 2;
    const back = -dir * 10.45;
    const [x, z] = along === 'x' ? [s.x + back, s.z + dir * side] : [s.x - dir * side, s.z + back];
    const line = addMesh(
      g,
      new THREE.BoxGeometry(along === 'x' ? 0.42 : wide, 0.02, along === 'x' ? wide : 0.42),
      paint,
      { x, y: 0.003, z },
    );
    line.castShadow = false;
  }
}

export function buildStreetThings(): { root: THREE.Group; signals: SignalLights } {
  const root = new THREE.Group();
  root.name = 'street-things';
  const p = new Pieces();
  CURB_THINGS.forEach(({ kind, x, z, rotY }, i) => {
    if (kind === 'palm') return;
    p.at = new THREE.Matrix4().makeRotationY(rotY).setPosition(x, 0, z);
    BUILD[kind](p, i);
  });
  const signals = new SignalLights(p);
  p.build(root);
  const wires = new Pieces();
  addWires(wires);
  wires.build(root, false);
  addPalms(root);
  addStopLines(root);
  root.add(signals.root);
  return { root, signals };
}
