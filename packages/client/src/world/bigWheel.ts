/** The big wheel on the pier, face on to the beach, with its cabins always hanging level. */
import {
  BIG_WHEEL,
  CABIN_BENCH,
  CABIN_DROP,
  WHEEL_CABINS,
  WHEEL_FARE,
  WHEEL_GATE,
  WHEEL_HUB,
  cabinAt,
  wheelTurn,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mergeStatic } from '../style/merge';
import { addMesh, noOutline, toon } from '../style/toon';
import { board } from './signBoard';

const CABIN_COLORS = ['#e8414b', '#4b8bff', '#ffc83d', '#3cc6c0', '#ff7aa8'];
/** The rims are this far either side of the middle (m): the cabins swing between them. */
const RIM = 1.5;
const LEGS = 2.05;

/** A cabin's parts, hung from y 0: the painted tub and roof, and the poles and bench. */
function cabinParts(): { painted: THREE.BufferGeometry; plain: THREE.BufferGeometry } {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const floor = -CABIN_DROP;
  const [w, d] = [2.2, 2.9];
  const painted = mergeGeometries([
    box(w, 0.12, d, 0, floor - 0.06, 0),
    box(0.08, 1, d, -w / 2, floor + 0.44, 0),
    // (Lower at the front, to see over.)
    box(0.08, 0.72, d, w / 2, floor + 0.3, 0),
    box(w, 0.86, 0.08, 0, floor + 0.37, -d / 2),
    box(w, 0.86, 0.08, 0, floor + 0.37, d / 2),
    new THREE.ConeGeometry(1.95, 0.55, 4, 1)
      .rotateY(Math.PI / 4)
      .scale(0.88, 1, 1.12)
      .translate(0, 0.12, 0),
  ]);
  const poles = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) =>
      box(0.07, CABIN_DROP - 0.1, 0.07, (sx * w) / 2, floor / 2 - 0.05, (sz * d) / 2),
    ),
  );
  const plain = mergeGeometries([
    ...poles,
    box(0.6, 0.1, d - 0.2, -0.55, floor + CABIN_BENCH - 0.05, 0),
    box(RIM * 2, 0.12, 0.12, 0, 0, 0),
  ]);
  return { painted, plain };
}

export class BigWheel {
  readonly root = new THREE.Group();
  private readonly turning = new THREE.Group();
  private readonly cabins: THREE.InstancedMesh[] = [];
  private readonly m = new THREE.Matrix4();

  constructor() {
    const { x, z, r } = BIG_WHEEL;
    this.root.position.set(x, 0, z);
    const white = toon('#f3f0ff');
    const red = toon('#e8414b');
    const stand = new THREE.Group();
    // Two pairs of legs up to the hub, in line with what's solid at its foot.
    for (const sx of [-LEGS, LEGS])
      for (const sz of [-4, 4]) {
        const leg = addMesh(
          stand,
          new THREE.CylinderGeometry(0.16, 0.24, Math.hypot(WHEEL_HUB, sz), 8),
          white,
          { x: sx, y: WHEEL_HUB / 2, z: sz / 2 },
        );
        leg.rotation.x = -Math.atan2(sz, WHEEL_HUB);
      }
    const axle = addMesh(stand, new THREE.CylinderGeometry(0.4, 0.4, LEGS * 2 + 0.6, 12), red, {
      y: WHEEL_HUB,
    });
    axle.rotation.z = Math.PI / 2;
    addMesh(stand, new THREE.BoxGeometry(LEGS * 2 + 0.6, 0.4, 8.6), toon('#4b6fd0'), { y: 0.2 });
    // Steps up to the cabins, and what it costs.
    const step = WHEEL_GATE.x - x - 0.75;
    addMesh(stand, new THREE.BoxGeometry(0.5, 0.2, 2.4), toon('#ffc83d'), { x: step, y: 0.1 });
    const post = toon('#2a1838');
    const sign = { x: step + 0.1, z: 2.3 };
    addMesh(stand, new THREE.BoxGeometry(0.12, 2.5, 0.12), post, { ...sign, y: 1.25 });
    addMesh(stand, new THREE.BoxGeometry(0.08, 0.8, 1.9), post, {
      ...sign,
      x: sign.x + 0.08,
      y: 2.5,
    });
    addMesh(
      stand,
      new THREE.PlaneGeometry(1.8, 0.7),
      noOutline(
        new THREE.MeshBasicMaterial({ map: board(`🎡 ${WHEEL_FARE} CASH`, '#1f4f7a', 512, 200) }),
      ),
      { ...sign, x: sign.x + 0.13, y: 2.5 },
    ).rotation.y = Math.PI / 2;
    mergeStatic(stand);
    this.root.add(stand);

    this.turning.position.y = WHEEL_HUB;
    const lamp = noOutline(new THREE.MeshBasicMaterial({ color: '#ffe27a' }));
    for (const sx of [-RIM, RIM]) {
      const rim = addMesh(this.turning, new THREE.TorusGeometry(r, 0.11, 6, 48), white, { x: sx });
      rim.rotation.y = Math.PI / 2;
      for (let i = 0; i < WHEEL_CABINS; i++) {
        const a = (i / WHEEL_CABINS) * Math.PI * 2;
        const spoke = addMesh(this.turning, new THREE.BoxGeometry(0.1, r, 0.1), white, {
          x: sx,
          y: (Math.cos(a) * r) / 2,
          z: (Math.sin(a) * r) / 2,
        });
        spoke.rotation.x = a;
        for (const k of [0, 1 / 3, 2 / 3]) {
          const b = a + (k / WHEEL_CABINS) * Math.PI * 2;
          addMesh(this.turning, new THREE.SphereGeometry(0.15, 6, 4), lamp, {
            x: sx * 1.08,
            y: Math.cos(b) * r,
            z: Math.sin(b) * r,
          }).castShadow = false;
        }
      }
    }
    mergeStatic(this.turning);
    this.root.add(this.turning);

    const { painted, plain } = cabinParts();
    for (const [geometry, colored] of [
      [painted, true],
      [plain, false],
    ] as const) {
      const mesh = new THREE.InstancedMesh(geometry, toon('#ffffff'), WHEEL_CABINS);
      mesh.castShadow = true;
      // (They move about inside it: always drawn if the wheel is.)
      mesh.frustumCulled = false;
      if (colored)
        for (let i = 0; i < WHEEL_CABINS; i++)
          mesh.setColorAt(i, new THREE.Color(CABIN_COLORS[i % CABIN_COLORS.length]!));
      this.cabins.push(mesh);
      this.root.add(mesh);
    }
    this.root.traverse((o) => (o.userData.dynamic = true));
    this.update(0);
  }

  update(now: number): void {
    this.turning.rotation.x = wheelTurn(now);
    for (let i = 0; i < WHEEL_CABINS; i++) {
      const { y, z } = cabinAt(i, now);
      this.m.makeTranslation(0, y, z - BIG_WHEEL.z);
      for (const c of this.cabins) c.setMatrixAt(i, this.m);
    }
    for (const c of this.cabins) c.instanceMatrix.needsUpdate = true;
  }
}
