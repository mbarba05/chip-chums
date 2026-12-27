/**
 * Realistic bodies for the cars: a sculpted shell over the same wheelbase, so
 * driving, bumping and the driver's seat don't change. The cartoon parts are
 * hidden (by layer) while the shell shows. Trucks keep their boxy shape, in
 * glossy paint.
 */
import { CAR_DESIGNS, RIMS, type CarModelId, type RimId } from '@chip-chums/shared';
import * as THREE from 'three';
import {
  mergeGeometries,
  mergeVertices,
  toCreasedNormals,
} from 'three/addons/utils/BufferGeometryUtils.js';
import { noOutline } from '../style/toon';
import { plain } from '../style/realMaterials';
import type { CarParts } from './carFleet';
import { overGlow } from './carFleet';

export interface CarDress {
  show(on: boolean): void;
  dispose(): void;
}

/** Things on this layer aren't drawn (the camera only sees layer 0). */
export const HIDDEN_LAYER = 31;

const W = 2;
const WHEEL_R = 0.42;

/** Shared by every car. */
const shared = (() => {
  let made: ReturnType<typeof make> | null = null;
  const make = () => ({
    tire: plain('#15151a', 0.85),
    rim: plain('#c9ccd4', 0.22, 1),
    dark: plain('#0c0c10', 0.5, 0.2),
    chrome: plain('#e6e8ee', 0.12, 1),
    seat: plain('#3a2a26', 0.7),
    glass: noOutline(
      new THREE.MeshPhysicalMaterial({
        color: '#0d1418',
        roughness: 0.04,
        metalness: 0,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    ),
    tireGeo: wheelTire(),
    rimGeo: wheelRim(),
  });
  return () => (made ??= make());
})();

/** `scuffs`: its panels say (in their colors) where the paint's come off. */
const paint = (color: string, scuffs = false) =>
  noOutline(
    new THREE.MeshPhysicalMaterial({
      vertexColors: scuffs,
      color: new THREE.Color(color).lerp(new THREE.Color('#20202a'), 0.12),
      metalness: 0.35,
      roughness: 0.38,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
    }),
  );

/** Rims from the mod shop, one material each for every car that has them. */
const rimPaints = new Map<RimId, THREE.Material>();
function rimPaint(id: RimId): THREE.Material {
  let made = rimPaints.get(id);
  if (!made) {
    const { color } = RIMS[id];
    made =
      id === 'chrome'
        ? plain(color, 0.05, 1, { envMapIntensity: 1.8 })
        : id === 'gold'
          ? plain(color, 0.18, 1, { envMapIntensity: 1.6 })
          : plain(color, 0.3, 0.35);
    rimPaints.set(id, made);
  }
  return made;
}

function wheelTire(): THREE.BufferGeometry {
  const r = WHEEL_R;
  const points = (
    [
      [0.27, -0.12],
      [r - 0.05, -0.14],
      [r, -0.09],
      [r, 0.09],
      [r - 0.05, 0.14],
      [0.27, 0.12],
    ] as const
  ).map(([x, y]) => new THREE.Vector2(x, y));
  return toCreasedNormals(new THREE.LatheGeometry(points, 32), 0.6).rotateZ(Math.PI / 2);
}

/** Five twin spokes, a hub and a lip, on both faces. */
function wheelRim(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry) => parts.push(g.index ? g.toNonIndexed() : g);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      const a = (Math.floor(i / 2) / 5) * Math.PI * 2 + (i % 2 ? 0.16 : -0.16);
      add(new THREE.BoxGeometry(0.035, 0.24, 0.042).translate(side * 0.1, 0.15, 0).rotateX(a));
    }
    add(
      new THREE.CylinderGeometry(0.06, 0.07, 0.05, 16)
        .rotateZ(Math.PI / 2)
        .translate(side * 0.11, 0, 0),
    );
    add(
      new THREE.TorusGeometry(0.268, 0.02, 8, 32)
        .rotateY(Math.PI / 2)
        .translate(side * 0.115, 0, 0),
    );
  }
  return mergeGeometries(parts)!;
}

/** A side view (z forward, y up) pulled out to `width`, its edges rounded, narrowing as `pinch` says. */
function extrudeSide(
  shape: THREE.Shape,
  width: number,
  bevel: number,
  pinch: (y: number, z: number) => number,
): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelSize: bevel * 0.8,
    bevelThickness: bevel,
    bevelOffset: -bevel * 0.8,
    bevelSegments: 4,
    curveSegments: 14,
  });
  g.translate(0, 0, -(width - bevel * 2) / 2).rotateY(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * pinch(p.getY(i), p.getZ(i)));
  return toCreasedNormals(mergeVertices(g), 0.55);
}

/** A bar from a to b. */
function strut(a: THREE.Vector3, b: THREE.Vector3, w: number, d: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, a.distanceTo(b), d);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      b.clone().sub(a).normalize(),
    ),
  );
  const mid = a.clone().add(b).multiplyScalar(0.5);
  return g.translate(mid.x, mid.y, mid.z);
}

interface Shell {
  group: THREE.Group;
  /** Hidden while you're sat inside. */
  cabin: THREE.Object3D[];
  materials: THREE.Material[];
}

function buildShell(modelId: CarModelId, color: string, lights: CarParts['lights']): Shell {
  const s = shared();
  const { length: L, height } = CAR_DESIGNS[modelId];
  const low = modelId === 'roadster';
  const pickup = modelId === 'pickup';
  const bubble = modelId === 'bubble';
  const body = paint(color, true);
  const group = new THREE.Group();
  const cabin: THREE.Object3D[] = [];
  const mesh = (
    g: THREE.BufferGeometry,
    m: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    shadow = true,
  ): THREE.Mesh => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = shadow;
    o.receiveShadow = true;
    group.add(o);
    return o;
  };

  // ---- the body, from the side
  const belt = low ? 0.95 : 1.15; // where the windows start (as the cartoon car's)
  const base = 0.24;
  const hz = L / 2;
  const axle = L * 0.32;
  const arch = WHEEL_R + 0.09;
  const nose = belt - (low ? 0.26 : bubble ? 0.2 : 0.22);
  // How far the arch runs along the sill (the wheel's center is above it).
  const half = Math.sqrt(arch * arch - (WHEEL_R - base) ** 2);
  const a0 = Math.asin((base - WHEEL_R) / arch);
  const wind = pickup ? L * 0.33 : bubble ? L * 0.3 : L * 0.2; // windshield's foot
  const shape = new THREE.Shape();
  shape.moveTo(-hz + 0.1, base + 0.06);
  shape.lineTo(-axle - half, base);
  shape.absarc(-axle, WHEEL_R, arch, Math.PI - a0, a0, true);
  shape.lineTo(axle - half, base);
  shape.absarc(axle, WHEEL_R, arch, Math.PI - a0, a0, true);
  shape.lineTo(hz - 0.12, base + 0.04);
  shape.quadraticCurveTo(hz + 0.02, base + 0.06, hz, nose - 0.22);
  shape.quadraticCurveTo(hz - 0.02, nose, hz - 0.34, nose + 0.04);
  shape.quadraticCurveTo(wind + (hz - wind) * 0.45, belt - 0.02, wind, belt);
  if (pickup) shape.lineTo(-hz + 0.06, belt);
  else {
    shape.lineTo(-hz + L * 0.2, belt + (low ? 0.05 : 0));
    shape.quadraticCurveTo(-hz + 0.1, belt + 0.01, -hz + 0.03, belt - 0.12);
  }
  shape.quadraticCurveTo(-hz - 0.03, belt - 0.4, -hz + 0.1, base + 0.06);
  const pinch = (y: number, z: number) => {
    const end = Math.max(0, Math.abs(z) / hz - 0.62) / 0.38;
    const waist = THREE.MathUtils.clamp((y - 0.7) / 0.5, 0, 1);
    return 1 - (pickup ? 0.04 : bubble ? 0.14 : 0.1) * end * end - 0.06 * waist;
  };
  mesh(extrudeSide(shape, W, 0.1, pinch), body);
  // Dark inside the arches, and a sill along the bottom.
  mesh(new THREE.BoxGeometry(W * 0.74, 0.36, L * 0.86), s.dark, 0, 0.45, 0, false);
  mesh(new THREE.BoxGeometry(W * 0.97, 0.1, axle * 2 - arch * 2), s.dark, 0, 0.25, 0, false);

  // ---- windows and roof
  const taper = 0.8;
  const halfW = W * 0.43;
  if (!low) {
    const cabinL = pickup ? L * 0.36 : bubble ? L * 0.62 : L * 0.5;
    const cz = pickup ? L * 0.15 : -L * 0.04;
    const front = Math.min(wind + 0.02, cz + cabinL / 2 + 0.25);
    const back = cz - cabinL / 2 - (pickup ? 0 : 0.22);
    const roofF = cz + cabinL / 2 - (bubble ? 0.35 : 0.42);
    const roofB = cz - cabinL / 2 + (pickup ? 0.08 : bubble ? 0.12 : 0.3);
    const roofY = height - 0.05;
    const lean = (y: number) =>
      1 - (1 - taper) * THREE.MathUtils.clamp((y - belt) / (roofY - belt), 0, 1);
    const windows = new THREE.Shape();
    windows.moveTo(back, belt - 0.03);
    windows.lineTo(front, belt - 0.03);
    windows.quadraticCurveTo(
      (front + roofF) / 2 + 0.03,
      (belt + roofY) / 2 + 0.06,
      roofF,
      roofY - 0.03,
    );
    windows.lineTo(roofB, roofY - 0.03);
    windows.quadraticCurveTo(
      (back + roofB) / 2 - 0.04,
      (belt + roofY) / 2 + 0.06,
      back,
      belt - 0.03,
    );
    const glass = mesh(extrudeSide(windows, halfW * 2, 0, lean), s.glass, 0, 0, 0, false);
    const roof = new THREE.Shape();
    roof.moveTo(roofB - 0.06, roofY - 0.07);
    roof.lineTo(roofF + 0.06, roofY - 0.07);
    roof.quadraticCurveTo((roofF + roofB) / 2, roofY + 0.1, roofB - 0.06, roofY - 0.07);
    const top = mesh(
      extrudeSide(roof, halfW * 2 * taper + 0.08, 0.03, () => 1),
      body,
    );
    const posts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const at = (z: number, y: number) => new THREE.Vector3(side * halfW * lean(y), y, z);
      const midZ = cz - cabinL * 0.06;
      posts.push(
        strut(at(front - 0.03, belt - 0.03), at(roofF, roofY - 0.04), 0.07, 0.08),
        strut(at(back + 0.03, belt - 0.03), at(roofB, roofY - 0.04), 0.08, pickup ? 0.12 : 0.2),
      );
      if (!pickup) posts.push(strut(at(midZ, belt - 0.03), at(midZ, roofY - 0.04), 0.05, 0.09));
    }
    const pillars = mesh(mergeGeometries(posts)!, body);
    cabin.push(glass, top, pillars);
  } else {
    // An open car: a raked windshield in a chrome frame, two seats, a roll hoop each.
    const foot = L * 0.13;
    const pane = mesh(
      new THREE.BoxGeometry(W * 0.76, 0.46, 0.03),
      s.glass,
      0,
      belt + 0.18,
      foot - 0.1,
      false,
    );
    pane.rotation.x = -0.55;
    const frame: THREE.BufferGeometry[] = [];
    const tl = new THREE.Vector3(W * 0.37, belt + 0.38, foot - 0.24);
    const bl = new THREE.Vector3(W * 0.42, belt - 0.03, foot + 0.03);
    const flip = (v: THREE.Vector3) => new THREE.Vector3(-v.x, v.y, v.z);
    frame.push(
      strut(bl, tl, 0.05, 0.05),
      strut(flip(bl), flip(tl), 0.05, 0.05),
      strut(tl, flip(tl), 0.05, 0.05),
    );
    mesh(mergeGeometries(frame)!, s.chrome);
    mesh(new THREE.BoxGeometry(W * 0.72, 0.05, 1.15), s.dark, 0, belt + 0.03, -L * 0.07, false);
    for (const x of [-0.42, 0.42]) {
      mesh(
        new THREE.CapsuleGeometry(0.2, 0.3, 4, 12).scale(1.2, 1, 0.5),
        s.seat,
        x,
        belt + 0.16,
        -L * 0.18,
      );
      mesh(new THREE.TorusGeometry(0.2, 0.03, 8, 20, Math.PI), s.chrome, x, belt + 0.22, -L * 0.23);
    }
  }
  if (pickup) {
    // The bed: a dark floor sunk between its walls.
    const bedL = L * 0.36;
    const bz = -hz + bedL / 2 + 0.12;
    mesh(new THREE.BoxGeometry(W * 0.74, 0.04, bedL), s.dark, 0, belt + 0.02, bz, false);
    const rails: THREE.BufferGeometry[] = [
      new THREE.BoxGeometry(W * 0.86, 0.22, 0.09).translate(0, belt + 0.09, -hz + 0.12),
    ];
    for (const x of [-1, 1])
      rails.push(new THREE.BoxGeometry(0.1, 0.22, bedL).translate(x * W * 0.42, belt + 0.09, bz));
    mesh(mergeGeometries(rails)!, body);
  }

  // ---- the small things that make it read as a car
  const seams: THREE.BufferGeometry[] = [];
  const chrome: THREE.BufferGeometry[] = [];
  const doorF = pickup ? L * 0.3 : L * 0.17;
  const doorB = pickup ? L * 0.0 : -L * 0.12;
  for (const x of [-1, 1]) {
    const at = (y: number, z: number, out = 0.004) => x * ((W / 2) * pinch(y, z) + out);
    for (const z of [doorF, doorB])
      seams.push(
        strut(
          new THREE.Vector3(at(0.4, z), 0.4, z),
          new THREE.Vector3(at(0.72, z), 0.72, z),
          0.012,
          0.018,
        ),
        strut(
          new THREE.Vector3(at(0.72, z), 0.72, z),
          new THREE.Vector3(at(belt - 0.1, z), belt - 0.1, z),
          0.012,
          0.018,
        ),
      );
    const y = belt - 0.2;
    chrome.push(
      new THREE.BoxGeometry(0.03, 0.035, 0.2).translate(at(y, doorB + 0.2, 0.015), y, doorB + 0.2),
    );
    // Mirrors.
    const mz = low ? L * 0.1 : doorF - 0.02;
    group.add(
      Object.assign(
        new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8).scale(1, 0.75, 0.6), body),
        {
          castShadow: true,
        },
      )
        .translateX(x * (W / 2 + 0.05))
        .translateY(belt + 0.06)
        .translateZ(mz),
    );
  }
  mesh(mergeGeometries(seams)!, s.dark, 0, 0, 0, false);
  // Grille, bumper strips, plates.
  mesh(new THREE.BoxGeometry(W * 0.52, 0.17, 0.06), s.dark, 0, base + 0.25, hz - 0.01, false);
  for (const y of [0.19, 0.25, 0.31])
    chrome.push(new THREE.BoxGeometry(W * 0.5, 0.018, 0.05).translate(0, base + y, hz + 0.012));
  mesh(new THREE.BoxGeometry(W * 0.76, 0.12, 0.07), s.dark, 0, base + 0.12, -hz + 0.05, false);
  chrome.push(new THREE.BoxGeometry(0.36, 0.13, 0.02).translate(0, belt - 0.42, -hz - 0.02));
  chrome.push(
    new THREE.CylinderGeometry(0.045, 0.045, 0.16, 12)
      .rotateX(Math.PI / 2)
      .translate(-0.55, base + 0.03, -hz + 0.08),
  );
  mesh(
    mergeGeometries(chrome.map((g) => (g.index ? g.toNonIndexed() : g)))!,
    s.chrome,
    0,
    0,
    0,
    false,
  );
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.material !== body) return;
    const g = o.geometry as THREE.BufferGeometry;
    const white = new Float32Array(g.getAttribute('position').count * 3).fill(1);
    g.setAttribute('color', new THREE.BufferAttribute(white, 3));
  });
  // Lights: the same materials the alarm flashes.
  const [head, tail] = lights;
  for (const x of [-1, 1]) {
    const lamp =
      bubble || pickup
        ? new THREE.SphereGeometry(0.15, 16, 10).scale(1, 1, 0.4)
        : new THREE.CapsuleGeometry(0.055, 0.26, 4, 10).rotateZ(Math.PI / 2 + x * 0.12);
    mesh(lamp, head!, x * 0.66, nose - 0.13, hz - 0.03, false);
    mesh(new THREE.BoxGeometry(0.42, 0.09, 0.05), tail!, x * 0.56, belt - 0.24, -hz + 0.01, false);
  }
  return { group, cabin, materials: [body] };
}

/** Get a car's realistic body ready (hidden until `show(true)`). */
export function dressCar(
  parts: CarParts,
  modelId: CarModelId,
  color: string,
  rims?: RimId,
): CarDress {
  const toonMeshes: THREE.Mesh[] = [];
  parts.root.traverse((o) => {
    if (o instanceof THREE.Mesh) toonMeshes.push(o as THREE.Mesh);
  });
  if (modelId === 'mailtruck' || modelId === 'movingtruck') {
    // Trucks: the same boxes, in real paint.
    const made = new Map<THREE.Material, THREE.Material>();
    const swaps = toonMeshes.flatMap((mesh) => {
      const old = mesh.material as THREE.Material;
      if (!(old instanceof THREE.MeshToonMaterial) || old.map) return [];
      let real = made.get(old);
      if (!real) {
        real = old.transparent ? shared().glass.clone() : paint(`#${old.color.getHexString()}`);
        made.set(old, real);
      }
      return [{ mesh, old, real }];
    });
    return {
      show: (on) => swaps.forEach((s) => (s.mesh.material = on ? s.real : s.old)),
      dispose: () => made.forEach((m) => m.dispose()),
    };
  }
  const s = shared();
  const rim = rims ? rimPaint(rims) : s.rim;
  const shell = buildShell(modelId, color, parts.lights);
  parts.root.add(shell.group);
  parts.cabin.push(...shell.cabin);
  const real: THREE.Object3D[] = [];
  shell.group.traverse((o) => real.push(o));
  for (const wheel of parts.wheels)
    for (const [geo, mat] of [
      [s.tireGeo, s.tire],
      [s.rimGeo, rim],
    ] as const) {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = mat === s.tire;
      wheel.add(m);
      real.push(m);
    }
  if (parts.glow.length) overGlow(parts.root);
  // The dashboard and steering wheel stay: you look over them when you're sat inside.
  const inWheels = new Set(parts.wheels.flatMap((w) => w.children));
  const kept = (m: THREE.Mesh) => {
    const mat = m.material as THREE.MeshToonMaterial;
    const hex = mat.color.getHexString();
    return !inWheels.has(m) && (hex === '3a2850' || hex === '1e1628' || m.position.y < 0);
  };
  const old = toonMeshes.filter((m) => !m.userData.always && !kept(m));
  return {
    show(on) {
      for (const o of old) o.layers.set(on ? HIDDEN_LAYER : 0);
      for (const o of real) o.layers.set(on ? 0 : HIDDEN_LAYER);
    },
    dispose() {
      shell.group.traverse((o) => {
        if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose();
      });
      for (const m of shell.materials) m.dispose();
    },
  };
}
