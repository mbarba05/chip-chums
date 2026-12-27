/**
 * A critter's face: a head shaped like one (sockets, brow, cheeks), the markings in its fur, and
 * the parts that move: eyes that look about, lids that blink, brows, and a jaw.
 *
 * In the head's own space (a ball of radius 0.58 at the origin, eyes at y 0.1, face toward +z),
 * which hats, hair and glasses are fitted to.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Species } from '@chip-chums/shared';
import { finish } from '../style/finish';
import { mergePieces } from '../style/merge';
import { PALETTE, addMesh, noOutline, toon } from '../style/toon';
import { bellyColor, type SnoutStyle, type SpeciesParts } from './parts';
import { shade } from './wardrobe';

const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** How somebody feels, as far as their face shows it. */
export type Mood = 'calm' | 'happy' | 'laugh' | 'angry' | 'scared' | 'sad' | 'hurt';

interface Expression {
  /** How open the eyes are: 0 shut, 1 wide. */
  lids: number;
  /** How far the inner ends of the lids and brows are pulled down (up, if less than 0). */
  slant: number;
  /** How far the brows are lifted (m). */
  brow: number;
  /** How far the mouth's open (0-1). */
  jaw: number;
  frown?: boolean;
}

export const EXPRESSIONS: Readonly<Record<Mood, Expression>> = {
  calm: { lids: 0.76, slant: 0.02, brow: 0.014, jaw: 0 },
  happy: { lids: 0.8, slant: -0.08, brow: 0.025, jaw: 0.45 },
  laugh: { lids: 0.16, slant: -0.1, brow: 0.03, jaw: 0.85 },
  angry: { lids: 0.62, slant: 0.42, brow: -0.035, jaw: 0.12, frown: true },
  scared: { lids: 1, slant: -0.3, brow: 0.045, jaw: 0.6, frown: true },
  sad: { lids: 0.5, slant: -0.36, brow: 0.015, jaw: 0.1, frown: true },
  hurt: { lids: 0.12, slant: 0.35, brow: -0.03, jaw: 0.6, frown: true },
};

const EYE = { x: 0.21, y: 0.1, z: 0.455, r: 0.13 };
/** The iris is a cap on the front of the eyeball, reaching this far round it (radians). */
const IRIS = 0.56;

type Ball = readonly [x: number, y: number, z: number, rx: number, ry: number, rz: number];
interface Muzzle {
  upper: readonly Ball[];
  jaw: readonly Ball[];
  nose: Ball;
  /** The line of the mouth on one side, from the middle outward: x, y smiling, y frowning. */
  lip: readonly (readonly [x: number, smile: number, frown: number])[];
}

const SMALL: Muzzle = {
  upper: [
    [-0.095, -0.175, 0.49, 0.165, 0.12, 0.155],
    [0.095, -0.175, 0.49, 0.165, 0.12, 0.155],
    [0, -0.12, 0.49, 0.12, 0.1, 0.14],
  ],
  jaw: [[0, -0.3, 0.44, 0.17, 0.09, 0.15]],
  nose: [0, -0.085, 0.635, 0.062, 0.045, 0.04],
  lip: [
    [0, -0.13, -0.13],
    [0.006, -0.215, -0.215],
    [0.075, -0.258, -0.24],
    [0.16, -0.245, -0.262],
    [0.23, -0.19, -0.285],
  ],
};
const MUZZLE: Readonly<Record<SnoutStyle, Muzzle>> = {
  button: SMALL,
  bunny: SMALL,
  // A bear's big round one.
  round: {
    upper: [[0, -0.14, 0.45, 0.34, 0.2, 0.25]],
    jaw: [[0, -0.33, 0.4, 0.26, 0.11, 0.2]],
    nose: [0, -0.05, 0.69, 0.125, 0.085, 0.075],
    lip: [
      [0, -0.14, -0.14],
      [0.006, -0.25, -0.24],
      [0.11, -0.285, -0.255],
      [0.21, -0.25, -0.265],
      [0.28, -0.175, -0.28],
    ],
  },
  // A fox's, long and narrow.
  long: {
    upper: [
      [0, -0.1, 0.45, 0.22, 0.17, 0.16],
      [0, -0.135, 0.6, 0.135, 0.098, 0.285],
    ],
    jaw: [[0, -0.235, 0.55, 0.1, 0.055, 0.26]],
    nose: [0, -0.095, 0.875, 0.062, 0.05, 0.05],
    lip: [
      [0, -0.2, -0.2],
      [0.05, -0.205, -0.2],
      [0.1, -0.2, -0.205],
      [0.145, -0.165, -0.225],
    ],
  },
  // A raccoon's, shorter and sharper.
  pointed: {
    upper: [
      [0, -0.12, 0.45, 0.2, 0.15, 0.15],
      [0, -0.15, 0.56, 0.135, 0.095, 0.225],
    ],
    jaw: [[0, -0.24, 0.49, 0.1, 0.06, 0.2]],
    nose: [0, -0.11, 0.785, 0.062, 0.05, 0.05],
    lip: [
      [0, -0.21, -0.21],
      [0.05, -0.215, -0.21],
      [0.1, -0.205, -0.215],
      [0.15, -0.165, -0.235],
    ],
  },
};

const balls = (of: readonly Ball[], dx = 0, dy = 0, dz = 0) =>
  mergeGeometries(
    of.map(([x, y, z, rx, ry, rz]) =>
      new THREE.SphereGeometry(1, 20, 13).scale(rx, ry, rz).translate(x - dx, y - dy, z - dz),
    ),
  );

/** How far forward the front of some balls is at (x, y). */
function frontOf(of: readonly Ball[], x: number, y: number): number {
  let z = 0;
  for (const [bx, by, bz, rx, ry, rz] of of) {
    const k = 1 - ((x - bx) / rx) ** 2 - ((y - by) / ry) ** 2;
    if (k > 0) z = Math.max(z, bz + rz * Math.sqrt(k));
  }
  return z || Math.sqrt(Math.max(0, 0.585 ** 2 - x * x - y * y));
}

/** The head: a ball with sockets for the eyes, a brow, cheeks, and a narrower jaw. */
export function skullShape(jawWidth: number): THREE.BufferGeometry {
  // Its poles at the front and back, with more of its rings on the face than behind.
  const rings = 28;
  const around = 40;
  const g = new THREE.SphereGeometry(0.58, around, rings);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const ring = Math.floor(i / (around + 1));
    const polar = Math.PI * (ring / rings) ** 1.3;
    const round = ((i % (around + 1)) / around) * Math.PI * 2;
    let x = Math.sin(polar) * Math.cos(round) * 0.58;
    const y = Math.sin(polar) * Math.sin(round) * 0.58;
    let z = Math.cos(polar) * 0.58;
    const front = smoothstep(z, 0, 0.3);
    const side = Math.abs(x);
    const near = (px: number, py: number, r: number) =>
      Math.exp(-(((side - px) / r) ** 2 + ((y - py) / r) ** 2)) * front;
    z -= 0.05 * near(EYE.x, EYE.y, 0.13);
    z += 0.02 * near(0.2, 0.3, 0.12) + 0.03 * near(0.33, -0.1, 0.13);
    x *= 1 - (1 - jawWidth) * smoothstep(-y, 0, 0.55);
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  // The seam's two edges are the same place, so they face the same way.
  const n = g.getAttribute('normal');
  for (let r = 0; r <= rings; r++) {
    const [a, b] = [r * (around + 1), r * (around + 1) + around];
    const v = new THREE.Vector3(
      n.getX(a) + n.getX(b),
      n.getY(a) + n.getY(b),
      n.getZ(a) + n.getZ(b),
    );
    v.normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

/** How much of a second color is in the fur at a place on the head (0-1), if the animal has any. */
type Marking = (x: number, y: number, z: number) => number;
const inside = (d: number, soft = 0.12) => 1 - smoothstep(d, 1 - soft, 1 + soft);
const oval = (x: number, y: number, cx: number, cy: number, rx: number, ry: number, tilt = 0) => {
  const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
  const [dx, dy] = [x - cx, y - cy];
  return Math.hypot((dx * c + dy * s) / rx, (dy * c - dx * s) / ry);
};
const MARKINGS: Readonly<
  Record<Species, readonly { color: (fur: string) => string; where: Marking }[]>
> = {
  // Tabby: stripes up the forehead, and off the cheeks.
  cat: [
    {
      color: (fur) => shade(fur, 0.38),
      where: (x, y, z) => {
        const ax = Math.abs(x);
        const brow =
          Math.max(inside(ax / 0.03, 0.4), inside(Math.abs(ax - 0.125) / 0.028, 0.4)) *
          smoothstep(y, 0.27, 0.33) *
          smoothstep(z, -0.25, -0.1);
        const cheek =
          Math.max(
            inside(Math.abs(y + 0.02 - 0.12 * (0.5 - z)) / 0.03, 0.4),
            inside(Math.abs(y + 0.17 - 0.12 * (0.5 - z)) / 0.03, 0.4),
          ) *
          smoothstep(ax, 0.42, 0.48) *
          smoothstep(z, -0.12, 0);
        return Math.max(brow, cheek);
      },
    },
  ],
  // White cheeks, up beside the nose.
  fox: [
    {
      color: bellyColor,
      where: (x, y, z) =>
        z < 0
          ? 0
          : inside(oval(Math.abs(x), y, 0.27, -0.2, 0.3, 0.17, 0.45)) * smoothstep(z, 0, 0.12),
    },
  ],
  // A pale blaze up between the eyes.
  bunny: [
    {
      color: (fur) => bellyColor(bellyColor(fur)),
      where: (x, y, z) => (z < 0 ? 0 : inside(oval(x, y, 0, 0.02, 0.085, 0.42), 0.3)),
    },
  ],
  // The mask, with white over and under it.
  raccoon: [
    {
      color: (fur) => bellyColor(bellyColor(fur)),
      where: (x, y, z) =>
        z < 0
          ? 0
          : Math.max(
              inside(oval(Math.abs(x), y, 0.27, 0.235, 0.22, 0.095, 0.05)),
              inside(oval(Math.abs(x), y, 0.25, -0.17, 0.24, 0.13, 0.4)),
            ),
    },
    {
      color: () => PALETTE.ink,
      where: (x, y, z) =>
        z < 0
          ? 0
          : Math.max(
              inside(oval(Math.abs(x), y, 0.28, 0.055, 0.25, 0.145, -0.35)),
              inside(oval(x, y, 0, 0.12, 0.05, 0.3), 0.3),
            ),
    },
  ],
  bear: [
    {
      color: (fur) => shade(fur, 0.22),
      where: (x, y, z) =>
        z < 0 ? 0 : 0.8 * inside(oval(Math.abs(x), y, 0.21, 0.1, 0.2, 0.2), 0.4),
    },
  ],
};

/** Paint the markings into the head's fur. */
function paint(skull: THREE.BufferGeometry, species: Species, fur: string): void {
  const p = skull.getAttribute('position');
  const colors = new Float32Array(p.count * 3);
  const base = new THREE.Color(fur);
  const marks = MARKINGS[species].map((m) => ({ ...m, paint: new THREE.Color(m.color(fur)) }));
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    c.copy(base);
    for (const m of marks) c.lerp(m.paint, m.where(p.getX(i), p.getY(i), p.getZ(i)));
    c.toArray(colors, i * 3);
  }
  skull.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/** An eyebrow: a tuft, thick at the inner end and thin at the outer. */
function browShape(side: number): THREE.BufferGeometry {
  const g = new THREE.CapsuleGeometry(0.026, 0.13, 4, 10).rotateZ(Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const out = clamp((p.getX(i) * side) / 0.09, -1, 1);
    const thick = 1 - 0.35 * out;
    p.setXYZ(
      i,
      p.getX(i),
      p.getY(i) * thick - 0.02 * out * out,
      p.getZ(i) * thick - 0.035 * up(out),
    );
  }
  g.computeVertexNormals();
  return g;
}
const up = (x: number) => Math.max(0, x);

/** Black in the cartoon look; an iris of this color round the pupil in the realistic one. */
function pupilOf(iris: string): THREE.Material {
  const m = finish(noOutline(new THREE.MeshBasicMaterial({ color: PALETTE.ink })), 'iris');
  m.userData.iris = iris;
  return m;
}

export interface Face {
  skull: THREE.BufferGeometry;
  /** What the face is doing at a moment. `drowsy` weighs the eyes down (0-1). */
  update(time: number, mood: Mood, drowsy: number, asleep: boolean): void;
  /** Move the mouth, as if talking, until this moment. */
  talk(until: number): void;
}

export interface FaceLook {
  species: Species;
  fur: string;
  parts: SpeciesParts;
  browColor: string;
  /** Glasses you can't see through: no need for eyes behind them. */
  hideEyes: boolean;
  /** A hat pulled down over them. */
  hideBrows: boolean;
  /** A beard, over the mouth. */
  hideLips: boolean;
  /** Something of its own, so that a crowd doesn't blink together. */
  phase: number;
}

export function buildFace(head: THREE.Object3D, look: FaceLook): Face {
  const { species, fur, parts, phase } = look;
  const muzzle = MUZZLE[parts.snout];
  const furry = (c: string) => finish(toon(c), 'fur');
  const belly = furry(bellyColor(fur));
  const dark = noOutline(toon('#3a1420'));
  const ink = noOutline(toon(PALETTE.ink));

  const skull = skullShape(species === 'bear' ? 0.97 : 0.86);
  paint(skull, species, fur);

  addMesh(head, balls(muzzle.upper), species === 'fox' ? furry(fur) : belly).name = 'muzzle';
  const [nx, ny, nz, ...nr] = muzzle.nose;
  const pink = species === 'cat' || species === 'bunny';
  const nose = new THREE.SphereGeometry(1, 18, 12);
  // Broad on top, coming to a point below.
  const np = nose.getAttribute('position');
  for (let i = 0; i < np.count; i++) np.setX(i, np.getX(i) * (0.78 + 0.34 * np.getY(i)));
  nose.computeVertexNormals();
  addMesh(head, nose, finish(toon(pink ? '#e8728f' : PALETTE.ink), 'gloss'), {
    x: nx,
    y: ny,
    z: nz,
  }).scale.set(...nr);

  // The jaw, hinged back under the ears, and what you see when it drops.
  const jaw = new THREE.Group();
  jaw.name = 'jaw';
  const hinge = { y: -0.16, z: 0.12 };
  jaw.position.set(0, hinge.y, hinge.z);
  head.add(jaw);
  const [[, jy, jz, jrx, jry, jrz]] = muzzle.jaw as readonly [Ball];
  addMesh(jaw, balls(muzzle.jaw, 0, hinge.y, hinge.z), belly).name = 'chin';
  addMesh(
    jaw,
    balls([[0, jy + jry * 0.45, jz, jrx * 0.86, jry * 0.66, jrz * 0.92]], 0, hinge.y, hinge.z),
    dark,
  );
  addMesh(
    jaw,
    balls(
      [[0, jy + jry * 0.85, jz + jrz * 0.12, jrx * 0.5, jry * 0.4, jrz * 0.72]],
      0,
      hinge.y,
      hinge.z,
    ),
    noOutline(toon('#e06a80')),
  );
  if (parts.teeth)
    for (const side of [-1, 1])
      addMesh(head, new THREE.BoxGeometry(0.058, 0.085, 0.03), toon('#ffffff'), {
        x: side * 0.031,
        y: -0.25,
        z: 0.6,
      });

  // The line of the mouth: one curling up, one turned down.
  const lips = look.hideLips
    ? []
    : ([1, 2] as const).map((bend) => {
        const line = mergeGeometries(
          [-1, 1].map((side) => {
            const path = muzzle.lip.map((l) => {
              const y = l[bend];
              return new THREE.Vector3(side * l[0], y, frontOf(muzzle.upper, l[0], y) + 0.007);
            });
            return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 16, 0.0085, 5);
          }),
        );
        const mesh = addMesh(head, line, ink);
        mesh.name = 'lip';
        mesh.castShadow = false;
        return mesh;
      });

  if (parts.whiskers) {
    const line = noOutline(new THREE.MeshBasicMaterial({ color: '#f3ece0' }));
    for (const side of [-1, 1])
      for (const tilt of [-0.2, 0, 0.2]) {
        const w = addMesh(head, new THREE.CylinderGeometry(0.0015, 0.0045, 0.36, 4), line, {
          x: side * 0.35,
          y: -0.18 + tilt * 0.35,
          z: 0.56,
        });
        w.rotation.set(0, side * 0.35, side * (tilt - Math.PI / 2));
        w.castShadow = false;
      }
  }

  const irises: THREE.Mesh[] = [];
  const lids: THREE.Mesh[] = [];
  const brows: THREE.Mesh[] = [];
  const lidFur = finish(
    noOutline(
      toon(species === 'raccoon' ? '#3d2a4c' : shade(fur, 0.16), { side: THREE.DoubleSide }),
    ),
    'fur',
  );
  if (!look.hideEyes) {
    const white = finish(toon('#fbf8f2'), 'gloss');
    const glint = noOutline(new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    const lower: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const at = { x: side * EYE.x, y: EYE.y, z: EYE.z };
      addMesh(head, new THREE.SphereGeometry(EYE.r, 24, 16), white, at);
      const iris = addMesh(
        head,
        new THREE.SphereGeometry(EYE.r + 0.004, 22, 8, 0, Math.PI * 2, 0, IRIS).rotateX(
          Math.PI / 2,
        ),
        pupilOf(parts.iris),
        at,
      );
      iris.name = 'iris';
      // Drawn from as far off as the whites are (they're joined up, so they count as bigger):
      // or the eyes would go blank (see Visibility).
      iris.userData.sizeAs = EYE.x + EYE.r;
      irises.push(iris);
      addMesh(head, new THREE.SphereGeometry(0.017, 8, 6), glint, {
        x: at.x + 0.035,
        y: at.y + 0.035,
        z: at.z + EYE.r - 0.019,
      });
      const shell = (r: number) =>
        new THREE.SphereGeometry(r, 24, 9, 0, Math.PI * 2, 0, Math.PI / 2);
      const lid = addMesh(head, shell(EYE.r + 0.014), lidFur, at);
      lid.name = 'lid';
      lid.rotation.order = 'ZXY';
      lid.userData.bare = true;
      lids.push(lid);
      lower.push(
        shell(EYE.r + 0.011)
          .rotateX(Math.PI + 0.62)
          .translate(at.x, at.y, at.z),
      );
    }
    const under = addMesh(head, mergeGeometries(lower), lidFur);
    under.name = 'lid';
    under.userData.bare = true;
  }
  if (!look.hideBrows)
    for (const side of [-1, 1]) {
      const brow = addMesh(head, browShape(side), finish(noOutline(toon(look.browColor)), 'fur'), {
        x: side * 0.215,
        y: 0.265,
        z: 0.51,
      });
      brow.name = 'brow';
      brow.userData.bare = true;
      brow.rotation.order = 'ZXY';
      brow.rotation.y = side * 0.38;
      brows.push(brow);
    }
  mergePieces(jaw);

  /** What's showing, on its way to what's felt. */
  const now = { lids: 0.74, slant: 0, brow: 0, jaw: 0 };
  const gaze = { x: 0, y: 0, tx: 0, ty: 0, next: 0 };
  let blinkAt = phase % 4;
  let last = 0;
  let talkUntil = -Infinity;
  const rand = () => Math.random() - 0.5;

  return {
    skull,
    talk(until) {
      talkUntil = until;
    },
    update(time, mood, drowsy, asleep) {
      const want = EXPRESSIONS[mood];
      const dt = clamp(time - last, 0, 0.1);
      last = time;
      const k = Math.min(1, dt * 14);
      for (const f of ['lids', 'slant', 'brow', 'jaw'] as const) now[f] = lerp(now[f], want[f], k);

      // Eyes flick from one thing to another, and rest there.
      if (time > gaze.next || gaze.next > time + 10) {
        const away = Math.random() < 0.55;
        gaze.tx = away ? rand() * 0.85 : 0;
        gaze.ty = away ? rand() * 0.3 : 0;
        gaze.next = time + 0.5 + Math.random() * 2.4;
      }
      const flick = Math.min(1, dt * 26);
      gaze.x = lerp(gaze.x, gaze.tx, flick);
      gaze.y = lerp(gaze.y, gaze.ty, flick);
      for (const iris of irises) iris.rotation.set(gaze.y, gaze.x, 0);

      if (time > blinkAt + 0.16 || blinkAt > time + 10)
        blinkAt = time + (Math.random() < 0.15 ? 0.1 : 1.5 + Math.random() * 4);
      const blink = clamp(1 - Math.abs((time - blinkAt - 0.08) / 0.08), 0, 1);
      const open = asleep ? 0 : now.lids * (1 - 0.65 * drowsy) * (1 - blink);
      lids.forEach((lid, i) => {
        lid.rotation.x = lerp(0.6, -0.95, open);
        lid.rotation.z = (i ? 1 : -1) * now.slant * 0.8 * Math.min(1, open * 2);
      });
      brows.forEach((brow, i) => {
        brow.position.y = 0.265 + now.brow - 0.012 * blink;
        brow.rotation.z = (i ? 1 : -1) * (now.slant + 0.03);
      });

      const talking = time < talkUntil;
      const words = talking
        ? 0.12 + 0.5 * Math.abs(Math.sin(time * 9.5) * Math.sin(time * 5.3 + 1))
        : 0;
      const breath = asleep ? 0.3 + 0.12 * Math.sin(time * 1.4) : 0;
      const laugh = mood === 'laugh' ? 0.15 * Math.sin(time * 20) : 0;
      jaw.rotation.x = 0.42 * Math.max(now.jaw + laugh, words, breath);
      lips.forEach((lip, i) => (lip.visible = (i === 1) === !!want.frown));
    },
  };
}
