/**
 * The north side of town: Chip Field's runway, hangar and tower, downtown's office towers,
 * the lake with its lighthouse, and the woods all round the edge of everything, which are
 * mostly there to be flown over.
 */
import {
  AIRFIELD,
  AIRFIELD_WAY,
  BEACH,
  CONTROL_TOWER,
  HANGAR,
  LAKE,
  LIGHTHOUSE,
  RUNWAY,
  SKY,
  TOWERS,
  type Rect,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finish } from '../style/finish';
import { seeded } from '../style/kit';
import { addTowers } from './downtown';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';

export function addNorthSide(g: THREE.Group): void {
  addAirfield(g);
  addDowntown(g);
  addLake(g);
  addWoods(g);
}

/** A flat patch on the ground. */
function patch(g: THREE.Object3D, r: Rect, material: THREE.Material, y: number): THREE.Mesh {
  const m = addMesh(
    g,
    new THREE.PlaneGeometry(r.maxX - r.minX, r.maxZ - r.minZ),
    noOutline(material),
    { x: (r.minX + r.maxX) / 2, y, z: (r.minZ + r.maxZ) / 2 },
  );
  m.rotation.x = -Math.PI / 2;
  m.castShadow = false;
  return m;
}

/** A sign with words on, `w` by `h` meters. */
function sign(text: string, w: number, h: number, color: string): THREE.Mesh {
  const tex = canvasTexture(1024, Math.round((1024 * h) / w), (c, cw, ch) => {
    c.fillStyle = color;
    c.fillRect(0, 0, cw, ch);
    c.strokeStyle = PALETTE.gold;
    c.lineWidth = ch * 0.07;
    c.strokeRect(ch * 0.06, ch * 0.06, cw - ch * 0.12, ch * 0.88);
    c.font = `900 ${ch * 0.56}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.cream;
    c.fillText(text, cw / 2, ch * 0.53, cw * 0.92);
  });
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    noOutline(new THREE.MeshBasicMaterial({ map: tex })),
  );
}

// ------------------------------------------------------------------ Chip Field

function addAirfield(g: THREE.Group): void {
  // The apron, with the way in; grass between it and the runway.
  const concrete = finish(toon('#8d889c'), 'concrete');
  const apron = { minX: -150, maxX: 30, minZ: AIRFIELD.minZ, maxZ: 390 };
  patch(g, apron, concrete, 0.012);
  patch(g, { ...AIRFIELD_WAY, maxZ: AIRFIELD.minZ }, concrete, 0.012);
  // The joints between its slabs.
  const joint = toon('#6f6a7d');
  for (let x = apron.minX + 10; x < apron.maxX; x += 10)
    patch(g, { ...apron, minX: x - 0.05, maxX: x + 0.05 }, joint, 0.016);
  for (let z = apron.minZ + 8; z < apron.maxZ; z += 8)
    patch(g, { ...apron, minZ: z - 0.05, maxZ: z + 0.05 }, joint, 0.016);
  // Taxiways out to the runway, at both ends of the apron.
  const tarmac = finish(toon('#3a3646'), 'road');
  for (const x of [-140, 20])
    patch(g, { minX: x - 7, maxX: x + 7, minZ: 390, maxZ: RUNWAY.minZ }, tarmac, 0.012);
  patch(g, RUNWAY, tarmac, 0.016);

  const white = toon('#f3f0ff');
  const yellow = toon('#ffc83d');
  const mid = (RUNWAY.minZ + RUNWAY.maxZ) / 2;
  const mark = (x: number, z: number, w: number, d: number, color = white) =>
    patch(g, { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 }, color, 0.03);
  for (let x = RUNWAY.minX + 34; x < RUNWAY.maxX - 30; x += 14) mark(x, mid, 7, 0.6);
  for (const z of [RUNWAY.minZ + 0.7, RUNWAY.maxZ - 0.7])
    mark((RUNWAY.minX + RUNWAY.maxX) / 2, z, RUNWAY.maxX - RUNWAY.minX, 0.4);
  // Piano keys at each end, and the runway's number (read coming in).
  for (const end of [-1, 1]) {
    const x = end < 0 ? RUNWAY.minX : RUNWAY.maxX;
    for (let i = 0; i < 8; i++) mark(x - end * 7, RUNWAY.minZ + 3 + i * 2.28, 8, 1.2);
    const number = canvasTexture(256, 256, (c, w, h) => {
      c.font = `900 200px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#f3f0ff';
      c.fillText(end < 0 ? '09' : '27', w / 2, h / 2 + 8, w);
    });
    const plate = patch(
      g,
      { minX: x - end * 20 - 5, maxX: x - end * 20 + 5, minZ: mid - 5, maxZ: mid + 5 },
      finish(toon('#ffffff', { map: number, transparent: true, depthWrite: false }), 'paint'),
      0.032,
    );
    plate.rotation.z = end < 0 ? -Math.PI / 2 : Math.PI / 2;
  }
  // A yellow line from the stands to the taxiways.
  mark(-60, 384, 160, 0.3, yellow);
  for (const x of [-140, 20]) mark(x, (384 + mid) / 2, 0.3, mid - 384, yellow);

  // Lights down both sides of the runway: white, green where you come in.
  const lamp = noOutline(new THREE.MeshBasicMaterial({ color: '#fff2c4' }));
  const green = noOutline(new THREE.MeshBasicMaterial({ color: '#6dff9a' }));
  const bulb = new THREE.SphereGeometry(0.2, 6, 4);
  for (let x = RUNWAY.minX; x <= RUNWAY.maxX; x += 13)
    for (const z of [RUNWAY.minZ - 0.8, RUNWAY.maxZ + 0.8])
      addMesh(g, bulb, lamp, { x, y: 0.18, z }).castShadow = false;
  for (const x of [RUNWAY.minX - 1, RUNWAY.maxX + 1])
    for (let z = RUNWAY.minZ + 1; z < RUNWAY.maxZ; z += 2.5)
      addMesh(g, bulb, green, { x, y: 0.18, z }).castShadow = false;

  addHangar(g);
  addControlTower(g);
  addWindsock(g, 48, 398);
}

function addHangar(g: THREE.Group): void {
  const w = HANGAR.maxX - HANGAR.minX;
  const d = HANGAR.maxZ - HANGAR.minZ;
  const x = (HANGAR.minX + HANGAR.maxX) / 2;
  const z = (HANGAR.minZ + HANGAR.maxZ) / 2;
  const wall = finish(toon('#d9d4e6'), 'metal');
  addMesh(g, new THREE.BoxGeometry(w, 5, d), wall, { x, y: 2.5, z }).userData.blocker = true;
  // Ribbed, like all the best hangars.
  for (let k = 0; k <= w; k += 0.9)
    for (const s of [-1, 1])
      addMesh(g, new THREE.BoxGeometry(0.18, 5, 0.1), wall, {
        x: x - w / 2 + k,
        y: 2.5,
        z: z + (s * d) / 2,
      });
  for (let k = 0.45; k < d; k += 0.9)
    for (const s of [-1, 1])
      addMesh(g, new THREE.BoxGeometry(0.1, 5, 0.18), wall, {
        x: x + (s * w) / 2,
        y: 2.5,
        z: z - d / 2 + k,
      });
  // A round roof: the top of a wide barrel lying front to back.
  const roof = addMesh(
    g,
    new THREE.CylinderGeometry(w / 2, w / 2, d + 0.8, 24, 1, false, Math.PI / 2, Math.PI),
    finish(toon('#c0395b'), 'roof'),
    { x, y: 5, z },
  );
  roof.rotation.x = Math.PI / 2;
  roof.rotation.y = 0;
  roof.scale.z = 0.24;
  roof.userData.blocker = true;
  // The big doors, shut, and the name over them.
  const front = HANGAR.maxZ + 0.04;
  for (let i = 0; i < 6; i++)
    addMesh(g, new THREE.BoxGeometry(4, 4.2, 0.12), toon(i % 2 ? '#6f7fa8' : '#7b8cb8'), {
      x: x - 10.4 + i * 4.16,
      y: 2.1,
      z: front,
    });
  const board = sign('✈️ CHIP FIELD', 17, 2.6, '#1f4f7a');
  board.position.set(x, 6.7, HANGAR.maxZ + 0.55);
  g.add(board);
}

function addControlTower(g: THREE.Group): void {
  const { x, z, r, height } = CONTROL_TOWER;
  const white = finish(toon('#f1ecf7'), 'stucco');
  const red = toon('#e8414b');
  addMesh(g, new THREE.CylinderGeometry(r * 0.62, r * 0.85, height - 5, 16), white, {
    x,
    y: (height - 5) / 2,
    z,
  }).userData.blocker = true;
  for (const y of [4, 9])
    addMesh(g, new THREE.CylinderGeometry(r * 0.8, r * 0.83, 1.2, 16), red, { x, y, z });
  // The glass room on top, lit, with a cap and a mast.
  addMesh(g, new THREE.CylinderGeometry(r * 1.05, r * 0.7, 1, 12), white, {
    x,
    y: height - 4.6,
    z,
  });
  addMesh(
    g,
    new THREE.CylinderGeometry(r * 1.15, r, 2.4, 12),
    noOutline(new THREE.MeshBasicMaterial({ color: '#ffe7a0' })),
    { x, y: height - 2.9, z },
  );
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    addMesh(g, new THREE.BoxGeometry(0.16, 2.4, 0.16), white, {
      x: x + Math.sin(a) * r * 1.09,
      y: height - 2.9,
      z: z + Math.cos(a) * r * 1.09,
    });
  }
  addMesh(g, new THREE.CylinderGeometry(r * 1.25, r * 1.3, 0.6, 12), red, {
    x,
    y: height - 1.4,
    z,
  });
  addMesh(g, new THREE.CylinderGeometry(0.08, 0.08, 3.4, 6), toon('#2a1838'), {
    x,
    y: height + 0.6,
    z,
  });
  addMesh(
    g,
    new THREE.SphereGeometry(0.3, 8, 6),
    noOutline(new THREE.MeshBasicMaterial({ color: '#ff4a5a' })),
    { x, y: height + 2.4, z },
  );
}

/** An orange-and-white sock on a pole, blowing down the runway. */
function addWindsock(g: THREE.Group, x: number, z: number): void {
  addMesh(g, new THREE.CylinderGeometry(0.08, 0.1, 5.4, 8), toon('#f3f0ff'), { x, y: 2.7, z });
  for (let i = 0; i < 4; i++) {
    const piece = addMesh(
      g,
      new THREE.CylinderGeometry(0.42 - i * 0.07, 0.49 - i * 0.07, 0.75, 10),
      toon(i % 2 ? '#f3f0ff' : '#ff8a3d'),
      { x: x + 0.5 + i * 0.73, y: 5.2 - i * 0.07, z },
    );
    piece.rotation.z = -Math.PI / 2 - 0.1;
  }
}

// ------------------------------------------------------------------ downtown

function addDowntown(g: THREE.Group): void {
  const paving = finish(toon('#8a8599'), 'sidewalk');
  for (const t of TOWERS)
    patch(
      g,
      { minX: t.minX - 2, maxX: t.maxX + 2, minZ: t.minZ - 1, maxZ: t.maxZ + 1 },
      paving,
      0.004,
    );
  addTowers(g);
}

// ------------------------------------------------------------------ the lake

function addLake(g: THREE.Group): void {
  const { x, z, r } = LAKE;
  /** A round patch with a wandering edge. */
  const blot = (
    radius: number,
    wander: number,
    material: THREE.Material,
    at: { x: number; z: number },
    y: number,
  ) => {
    const shape = new THREE.CircleGeometry(radius, 96);
    const p = shape.getAttribute('position');
    for (let i = 1; i < p.count; i++) {
      const a = Math.atan2(p.getY(i), p.getX(i));
      const by = Math.sin(a * 3 + 1) * 0.5 + Math.sin(a * 5 + 4) * 0.3 + Math.sin(a * 11) * 0.2;
      const k = 1 + (by * wander) / radius;
      p.setXY(i, p.getX(i) * k, p.getY(i) * k);
    }
    const m = addMesh(g, shape, noOutline(material), { ...at, y });
    m.rotation.x = -Math.PI / 2;
    m.castShadow = false;
  };
  const sand = finish(toon('#cdb98a'), 'sand');
  blot(r + 4, 2.6, sand, { x, z }, 0);
  blot(r, 1, finish(toon('#4aa3bd'), 'water'), { x, z }, 0.03);
  blot(r - 4, 2, finish(toon('#2f7fa8'), 'water'), { x, z }, 0.05);
  const at = { x: LIGHTHOUSE.x, z: LIGHTHOUSE.z };
  blot(11, 1.2, sand, at, 0.07);
  blot(8.6, 0.8, finish(toon('#4d8a4f'), 'grass'), at, 0.09);
  addShore(g);
  // The lighthouse: red and white hoops, a lit lamp room and a cap.
  const h = LIGHTHOUSE.height;
  const hoops = 5;
  for (let i = 0; i < hoops; i++) {
    const tall = (h - 4) / hoops;
    const radius = (k: number) => LIGHTHOUSE.r * (0.95 - 0.35 * (k / hoops));
    addMesh(
      g,
      new THREE.CylinderGeometry(radius(i + 1), radius(i), tall, 18),
      toon(i % 2 ? '#e8414b' : '#f3f0ff'),
      { ...at, y: tall * (i + 0.5) },
    ).userData.blocker = true;
  }
  addMesh(g, new THREE.CylinderGeometry(1.9, 1.9, 0.3, 16), toon('#2a1838'), { ...at, y: h - 3.9 });
  addMesh(
    g,
    new THREE.CylinderGeometry(1, 1, 2, 12),
    noOutline(new THREE.MeshBasicMaterial({ color: '#fff2c4' })),
    { ...at, y: h - 2.8 },
  );
  addMesh(g, new THREE.ConeGeometry(1.7, 1.7, 14), toon('#e8414b'), { ...at, y: h - 0.95 });
}

/** Rocks and reeds round the water's edge, and a jetty with a rowing boat. */
function addShore(g: THREE.Group): void {
  const { x, z, r } = LAKE;
  const random = seeded(23);
  const stone = [toon('#8b8794'), toon('#757180')].map((m) => finish(m, 'stucco'));
  const reed = toon('#6f8a3f');
  const head = toon('#6b4a2c');
  for (let i = 0; i < 46; i++) {
    const a = random() * Math.PI * 2;
    const out = r + 1.5 + random() * 2;
    const size = 0.35 + random() * 0.8;
    const rock = addMesh(g, new THREE.DodecahedronGeometry(size, 1), stone[i % 2]!, {
      x: x + Math.sin(a) * out,
      y: size * 0.25,
      z: z + Math.cos(a) * out,
    });
    rock.scale.set(1, 0.6, 0.8);
    rock.rotation.y = random() * 6;
  }
  for (let i = 0; i < 26; i++) {
    const a = random() * Math.PI * 2;
    for (let k = 0; k < 7; k++) {
      const px = x + Math.sin(a) * (r - 0.5) + (random() - 0.5) * 1.8;
      const pz = z + Math.cos(a) * (r - 0.5) + (random() - 0.5) * 1.8;
      const tall = 1 + random() * 0.8;
      addMesh(g, new THREE.CylinderGeometry(0.02, 0.04, tall, 5), reed, {
        x: px,
        y: tall / 2,
        z: pz,
      });
      if (k % 2)
        addMesh(g, new THREE.CylinderGeometry(0.06, 0.06, 0.3, 6), head, {
          x: px,
          y: tall,
          z: pz,
        });
    }
  }
  // The jetty, out from the south shore.
  const plank = toon('#8a6242');
  const post = toon('#5a3f2c');
  for (let k = 0; k < 24; k++)
    addMesh(g, new THREE.BoxGeometry(2.2, 0.1, 0.44), plank, { x, y: 0.6, z: z - r - 1 + k * 0.5 });
  for (let k = 0; k < 5; k++)
    for (const s of [-1, 1])
      addMesh(g, new THREE.CylinderGeometry(0.1, 0.1, 1.2, 8), post, {
        x: x + s * 1.1,
        y: 0.5,
        z: z - r - 1 + k * 2.8,
      });
  const boat = new THREE.Group();
  boat.position.set(x + 2.6, 0.05, z - r + 8);
  boat.rotation.y = 0.2;
  g.add(boat);
  const hull = toon('#c0395b', { side: THREE.DoubleSide });
  const shell = addMesh(
    boat,
    new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    hull,
    { y: 0.5 },
  );
  shell.scale.set(0.75, 0.6, 1.8);
  for (const bz of [-0.6, 0.5])
    addMesh(boat, new THREE.BoxGeometry(1.3, 0.08, 0.36), plank, { y: 0.4, z: bz });
}

// ------------------------------------------------------------------ the woods

/** A tree's crown: a few lumpy clumps, rather than a ball. */
function crown(): THREE.BufferGeometry {
  const random = seeded(8);
  const clumps = (
    [
      [0, 0.5, 0, 2],
      [1.3, -0.4, 0.4, 1.5],
      [-1.1, -0.3, 0.9, 1.6],
      [-0.2, -0.5, -1.3, 1.5],
    ] as const
  ).map(([x, y, z, r]) => {
    const g = new THREE.IcosahedronGeometry(r, 1);
    const p = g.getAttribute('position');
    // (Corners shared by faces move together.)
    const by = new Map<string, number>();
    for (let i = 0; i < p.count; i++) {
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map((n) => n.toFixed(2)).join();
      if (!by.has(key)) by.set(key, 0.86 + random() * 0.28);
      const k = by.get(key)!;
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    return g.translate(x, y, z);
  });
  return mergeGeometries(clumps)!;
}

/** Trees round the edge of everything: two draw calls for the lot. */
function addWoods(g: THREE.Group): void {
  const random = seeded(31);
  // Clear of the town, the lots south of it, the airfield, downtown and the lake.
  const built: Rect[] = [
    { minX: -360, maxX: 335, minZ: -90, maxZ: 345 },
    { minX: -215, maxX: 100, minZ: 330, maxZ: 452 },
  ];
  const spots: Array<{ x: number; z: number; s: number }> = [];
  while (spots.length < 900) {
    const x = BEACH.maxX + 4 + random() * (SKY.maxX + 60 - BEACH.maxX);
    const z = SKY.minZ - 60 + random() * (SKY.maxZ - SKY.minZ + 120);
    if (built.some((r) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ)) continue;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 9) continue;
    spots.push({ x, z, s: 0.8 + random() * 0.9 });
  }
  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.3, 0.42, 3, 6),
    noOutline(toon(PALETTE.woodDark)),
    spots.length,
  );
  const tops = new THREE.InstancedMesh(
    crown(),
    noOutline(finish(toon('#ffffff'), 'leaves')),
    spots.length,
  );
  const m = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const greens = ['#3f8f55', '#4a9d58', '#357a4c', '#5aa552'].map((c) => new THREE.Color(c));
  spots.forEach(({ x, z, s }, i) => {
    trunks.setMatrixAt(
      i,
      m.compose(new THREE.Vector3(x, 1.4 * s, z), turn, new THREE.Vector3(s, s, s)),
    );
    tops.setMatrixAt(
      i,
      m.compose(new THREE.Vector3(x, 4.6 * s, z), turn, new THREE.Vector3(s, s * 1.15, s)),
    );
    tops.setColorAt(i, greens[i % greens.length]!);
  });
  for (const mesh of [trunks, tops]) {
    mesh.userData.dynamic = true; // (not to be merged)
    g.add(mesh);
  }
}
