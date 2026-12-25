/**
 * The north side of town: Chip Field's runway, hangar and tower, downtown's office towers,
 * the lake with its lighthouse, and the woods all round the edge of everything, which are
 * mostly there to be flown over.
 */
import {
  AIRFIELD,
  AIRFIELD_WAY,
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
import { finish } from '../style/finish';
import { seeded } from '../style/kit';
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
  const wall = finish(toon('#d9d4e6'), 'siding');
  addMesh(g, new THREE.BoxGeometry(w, 5, d), wall, { x, y: 2.5, z }).userData.blocker = true;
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

/** Four floors of windows, four across: some lit. Repeated up and along each tower. */
function windows(wall: string, seed: number): THREE.CanvasTexture {
  const random = seeded(seed);
  return canvasTexture(
    256,
    256,
    (c, w, h) => {
      c.fillStyle = wall;
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) {
          const lit = random() < 0.42;
          c.fillStyle = lit ? (random() < 0.8 ? '#ffe2a0' : '#bfe6ff') : '#2b3350';
          c.fillRect(i * 64 + 12, j * 64 + 12, 40, 42);
          c.fillStyle = 'rgba(0, 0, 0, 0.22)';
          c.fillRect(i * 64 + 31, j * 64 + 12, 3, 42);
        }
    },
    [1, 1],
  );
}

/** A box whose picture is the same size however big it is: one repeat every `size` meters. */
function tiledBox(w: number, h: number, d: number, size: number): THREE.BoxGeometry {
  const box = new THREE.BoxGeometry(w, h, d);
  const uv = box.attributes.uv!;
  const normal = box.attributes.normal!;
  for (let i = 0; i < uv.count; i++) {
    const across = Math.abs(normal.getX(i)) > 0.5 ? d : w;
    // The top and bottom get a corner of the picture with only wall in it.
    if (Math.abs(normal.getY(i)) > 0.5) uv.setXY(i, 0.01, 0.01);
    else uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(across / size)), (uv.getY(i) * h) / size);
  }
  return box;
}

function addDowntown(g: THREE.Group): void {
  const paving = finish(toon('#8a8599'), 'sidewalk');
  const tops = ['#ff5fb0', '#4fd8ff', '#ffc83d', '#7be08a'];
  TOWERS.forEach((t, i) => {
    const w = t.maxX - t.minX;
    const d = t.maxZ - t.minZ;
    const x = (t.minX + t.maxX) / 2;
    const z = (t.minZ + t.maxZ) / 2;
    const south = z < 310;
    patch(
      g,
      { minX: t.minX - 2, maxX: t.maxX + 2, minZ: t.minZ - 1, maxZ: t.maxZ + 1 },
      paving,
      0.004,
    );
    const wall = toon('#ffffff', { map: windows(t.color, 40 + i) });
    addMesh(g, tiledBox(w, t.height, d, 12.8), wall, { x, y: t.height / 2, z }).userData.blocker =
      true;
    // A lobby along the front: glass, and an awning.
    const front = south ? t.maxZ : t.minZ;
    const out = south ? 1 : -1;
    const glass = addMesh(
      g,
      new THREE.BoxGeometry(w * 0.7, 3, 0.14),
      noOutline(new THREE.MeshBasicMaterial({ color: '#ffe7a0' })),
      { x, y: 1.5, z: front + out * 0.04 },
    );
    glass.castShadow = false;
    for (let k = -2; k <= 2; k++)
      addMesh(g, new THREE.BoxGeometry(0.18, 3, 0.24), toon('#2a1838'), {
        x: x + (k * w * 0.7) / 4,
        y: 1.5,
        z: front + out * 0.06,
      });
    addMesh(g, new THREE.BoxGeometry(w * 0.76, 0.3, 0.9), toon(tops[i % 4]!), {
      x,
      y: 3.25,
      z: front + out * 0.42,
    });
    // A parapet of light round the roof, and a big H to land on.
    const glow = noOutline(new THREE.MeshBasicMaterial({ color: tops[i % 4]! }));
    for (const s of [-1, 1]) {
      addMesh(g, new THREE.BoxGeometry(w, 0.35, 0.3), glow, {
        x,
        y: t.height + 0.1,
        z: z + s * (d / 2 - 0.1),
      }).castShadow = false;
      addMesh(g, new THREE.BoxGeometry(0.3, 0.35, d - 0.5), glow, {
        x: x + s * (w / 2 - 0.1),
        y: t.height + 0.1,
        z,
      }).castShadow = false;
    }
    const pad = canvasTexture(256, 256, (c, cw, ch) => {
      c.fillStyle = '#4a4658';
      c.fillRect(0, 0, cw, ch);
      c.strokeStyle = c.fillStyle = '#ffd84d';
      c.lineWidth = 12;
      c.beginPath();
      c.arc(cw / 2, ch / 2, 104, 0, Math.PI * 2);
      c.stroke();
      c.font = `900 130px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('H', cw / 2, ch / 2 + 8);
    });
    patch(
      g,
      { minX: x - 6, maxX: x + 6, minZ: z - 6, maxZ: z + 6 },
      finish(toon('#ffffff', { map: pad }), 'paint'),
      t.height + 0.03,
    );
  });
}

// ------------------------------------------------------------------ the lake

function addLake(g: THREE.Group): void {
  const { x, z, r } = LAKE;
  const disc = (radius: number, color: string, at: { x: number; z: number }, y: number) => {
    const m = addMesh(g, new THREE.CircleGeometry(radius, 56), noOutline(toon(color)), {
      ...at,
      y,
    });
    m.rotation.x = -Math.PI / 2;
    m.castShadow = false;
  };
  disc(r + 3, '#cdb98a', { x, z }, 0);
  disc(r, '#2f86b8', { x, z }, 0.03);
  disc(r * 0.72, '#256f9e', { x: x - 4, z: z - 4 }, 0.05);
  const at = { x: LIGHTHOUSE.x, z: LIGHTHOUSE.z };
  disc(11, '#cdb98a', at, 0.07);
  disc(9, '#4d8a4f', at, 0.09);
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

// ------------------------------------------------------------------ the woods

/** Trees round the edge of everything: two draw calls for the lot. */
function addWoods(g: THREE.Group): void {
  const random = seeded(31);
  // Clear of the town, the lots south of it, the airfield, downtown and the lake.
  const built: Rect[] = [
    { minX: -252, maxX: 280, minZ: -90, maxZ: 345 },
    { minX: -215, maxX: 100, minZ: 330, maxZ: 452 },
  ];
  const spots: Array<{ x: number; z: number; s: number }> = [];
  while (spots.length < 900) {
    const x = SKY.minX - 60 + random() * (SKY.maxX - SKY.minX + 120);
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
    new THREE.IcosahedronGeometry(2.5, 1),
    noOutline(toon('#ffffff')),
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
