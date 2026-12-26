/**
 * Bashing a car in: its panels are cut into small pieces, then pushed in where it's been hit,
 * scuffed down to the metal. Always the same way for the same dents, so everyone sees the
 * same wreck. Nothing's done to a car until it's first hit.
 */
import type { CarDents } from '@chip-chums/shared';
import * as THREE from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';

/** How far in each knock pushes an end, and a side (m). */
const END = 0.15;
const SIDE = 0.12;
/** How far along the car a crumpled end reaches (m). */
const CRUMPLE = 1.25;
/** Anything moved more than this is creased: it gets flat, sharp faces (m). */
const CREASED = 0.018;

/**
 * No edge longer than this once it's cut up (m). It has to be cut till that's so: stop early
 * and neighbouring pieces don't meet, and the panels come apart at the seams.
 */
const PIECE = 0.5;

/** Bumpy, from -1 to 1. */
const lumps = (a: number, b: number) =>
  (Math.sin(a * 2.9 + b * 1.7) + Math.sin(b * 4.1 - a * 2.2 + 1.3) + Math.sin((a + b) * 5.3)) / 3;

/** Where a spot on a car (`length` long, facing +z) ends up. Returns how far it moved. */
export function crumple(p: THREE.Vector3, length: number, dents: CarDents): number {
  const [front, back, left, right] = dents;
  const { x, y, z } = p;
  for (const [way, much] of [
    [1, front],
    [-1, back],
  ] as const) {
    if (!much) continue;
    const k = THREE.MathUtils.smoothstep(way * z, length / 2 - CRUMPLE, length / 2 + 0.05);
    if (!k) continue;
    const deep = much * END * k;
    p.z -= way * deep * (0.8 + 0.45 * lumps(x, y));
    // The hood buckles up in the middle.
    p.y += deep * 0.5 * lumps(x * 1.3, z * 1.6) + (y > 0.7 ? deep * 0.35 * Math.cos(x * 1.5) : 0);
    p.x += deep * 0.25 * lumps(y * 2, z * 1.2);
  }
  for (const [way, much] of [
    [1, left],
    [-1, right],
  ] as const) {
    if (!much) continue;
    const near = THREE.MathUtils.smoothstep(way * x, 0.45, 0.95);
    const k = near * Math.exp(-((z - 0.1) ** 2) / 1.1);
    if (k < 0.02) continue;
    p.x -= way * much * SIDE * k * (0.85 + 0.5 * lumps(z, y * 1.5));
  }
  return Math.hypot(p.x - x, p.y - y, p.z - z);
}

/** (The look that isn't showing is on a layer the camera doesn't see.) */
const drawn = (o: THREE.Object3D) => o.layers.isEnabled(0);

interface Panel {
  mesh: THREE.Mesh;
  whole: THREE.BufferGeometry;
  /** Cut up small, as it was before any dents, in the mesh's own space. */
  cut: THREE.BufferGeometry;
  toCar: THREE.Matrix4;
}

export class DentWork {
  private readonly panels: Panel[] = [];
  private readonly known = new Set<THREE.Mesh>();

  constructor(
    private readonly root: THREE.Object3D,
    private readonly length: number,
    /** Things not to touch: the wheels, whoever's driving. */
    private readonly leave: () => Set<THREE.Object3D>,
  ) {}

  /**
   * Dent it like this (null: good as new). Only what's drawn is worked on, so call it again
   * when the car's look is switched, or it's been given a new body.
   */
  show(dents: CarDents | null): void {
    if (dents) this.cutUp();
    for (const { mesh, whole, cut, toCar } of this.panels) {
      if (mesh.geometry !== whole) mesh.geometry.dispose();
      mesh.geometry = dents && drawn(mesh) ? this.bash(cut, toCar, dents) : whole;
    }
  }

  dispose(): void {
    this.show(null);
    for (const { cut } of this.panels) cut.dispose();
  }

  /** Get one panel ready ahead of any crash. False once there's no more to do. */
  prepare(): boolean {
    return this.cutUp(1) > 0;
  }

  /** Cut up (at most so many of) the panels that haven't been. Returns how many it did. */
  private cutUp(most = Infinity): number {
    let done = 0;
    this.root.updateWorldMatrix(true, true);
    const fromWorld = this.root.matrixWorld.clone().invert();
    const leave = this.leave();
    const visit = (o: THREE.Object3D) => {
      if (leave.has(o) || done >= most) return;
      if (o instanceof THREE.Mesh && drawn(o) && !this.known.has(o)) {
        const mesh = o as THREE.Mesh;
        this.known.add(mesh);
        done++;
        const whole = mesh.geometry;
        const cut = new TessellateModifier(PIECE, 12).modify(whole);
        const toCar = fromWorld.clone().multiply(mesh.matrixWorld);
        this.panels.push({ mesh, whole, cut, toCar });
      }
      for (const child of o.children) visit(child);
    };
    visit(this.root);
    return done;
  }

  private bash(cut: THREE.BufferGeometry, toCar: THREE.Matrix4, dents: CarDents) {
    const g = cut.clone();
    const at = g.getAttribute('position') as THREE.BufferAttribute;
    const normal = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const color = g.getAttribute('color') as THREE.BufferAttribute | undefined;
    const back = toCar.clone().invert();
    const tri = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
    const [ab, ac] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i + 2 < at.count; i += 3) {
      let most = 0;
      tri.forEach((v, k) => {
        v.fromBufferAttribute(at, i + k).applyMatrix4(toCar);
        const [y, z] = [v.y, v.z];
        const moved = crumple(v, this.length, dents);
        most = Math.max(most, moved);
        // Scuffed through to the metal here and there.
        if (color && moved > 0.05 && lumps(y * 3.1, z * 2.7) > 0.25) {
          const c = 0.32 + 0.2 * lumps(z * 4, y * 5);
          color.setXYZ(i + k, c, c, c);
        }
        v.applyMatrix4(back);
        at.setXYZ(i + k, v.x, v.y, v.z);
      });
      if (most < CREASED || !normal) continue;
      ab.subVectors(tri[1], tri[0]);
      ac.subVectors(tri[2], tri[0]);
      ab.cross(ac).normalize();
      if (ab.lengthSq() < 0.5) continue;
      for (let k = 0; k < 3; k++) normal.setXYZ(i + k, ab.x, ab.y, ab.z);
    }
    g.computeBoundingSphere();
    return g;
  }
}
