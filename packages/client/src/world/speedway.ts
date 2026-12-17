/**
 * Chip Speedway, drawn from the shared track layout: the asphalt oval with
 * red-and-white curbs, the dirt track with hay bales, Ridge Run over its
 * hills (the ground is a grid lifted by terrainHeight), start/finish lines and
 * a light gantry over each, a wall of tires round the lot, the gate arch at
 * the end of Oak Street, grandstands you can climb and sit in, and a board of best times per track.
 *
 * All static except the boards and the start lights, so it's merged like
 * the rest of the town.
 */
import {
  BOARD_POST_SPREAD,
  GRANDSTANDS,
  STAND_RISE,
  STAND_RUN,
  STAND_WALKS,
  RECORD_BOARDS,
  SPEEDWAY,
  SPEEDWAY_GATE,
  TRACKS,
  TRACK_IDS,
  locateOnTrack,
  terrainHeight,
  trackPoint,
  type RaceTrack,
  type TrackId,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { mergeStatic } from '../style/merge';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';

export interface SpeedwayScene {
  root: THREE.Group;
  /** Show a track's best times on its board. */
  setRecords(track: TrackId, records: Array<{ name: string; ms: number }>): void;
  /** The start lights over a track: how many reds are lit (0–3), or green. */
  setLights(track: TrackId, lights: number | 'green'): void;
}

/** A band following a track: `from`–`to` meters out from its center line, `y` above the ground. */
function ribbon(
  track: RaceTrack,
  from: number,
  to: number,
  material: THREE.Material,
  y: number,
  vPerMeter: number,
): THREE.Mesh {
  const n = track.line.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = (i % n) * (track.length / n);
    for (const [k, off] of [from, to].entries()) {
      const p = trackPoint(track, s, off);
      positions.push(p.x, y + (hilly(track) ? terrainHeight(p.x, p.z) : 0), p.z);
      uvs.push(k, (i * track.length * vPerMeter) / n);
    }
    if (i < n) {
      const a = i * 2;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // Make sure it faces up whichever way the strip winds.
  const normals = geometry.attributes.normal!;
  for (let i = 0; i < normals.count; i++)
    if (normals.getY(i) < 0)
      normals.setXYZ(i, -normals.getX(i), -normals.getY(i), -normals.getZ(i));
  const mesh = new THREE.Mesh(geometry, material);
  material.side = THREE.DoubleSide;
  mesh.receiveShadow = true;
  return mesh;
}

const hilly = (track: RaceTrack) => track.heights.some((h) => h > 0);

/**
 * The lot's grass: a grid, lifted into hills round Ridge Run (flat everywhere else), and a
 * plain margin round the outside so the ground runs on past the fence.
 */
function addGround(g: THREE.Group): void {
  const CELL = 2;
  const { minX, maxX, minZ, maxZ } = SPEEDWAY;
  const nx = Math.ceil((maxX - minX) / CELL);
  const nz = Math.ceil((maxZ - minZ) / CELL);
  const geometry = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ, nx, nz);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position!;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const under: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = cx + pos.getX(i);
    const z = cz + pos.getZ(i);
    pos.setY(i, terrainHeight(x, z));
    if (
      TRACK_IDS.some((id) => {
        const t = TRACKS[id];
        return locateOnTrack(t, x, z).off < t.width / 2 + 1.6;
      })
    )
      under.push(i);
  }
  // Lit as the hills are, then tucked a little under the roads and their curbs (or the grass
  // shows through them in patches: the road is laid in long strips, the grass in a finer grid).
  geometry.computeVertexNormals();
  for (const i of under) pos.setY(i, pos.getY(i) - 0.04);
  const lawn = addMesh(g, geometry, noOutline(toon('#2c6b40')), { x: cx, y: 0.008, z: cz });
  lawn.castShadow = false;
  lawn.receiveShadow = true;
  // Past the fence (beyond the town's own grass, out east): the same dark grass as town.
  const MARGIN = 60;
  const outer = addMesh(
    g,
    new THREE.PlaneGeometry(maxX - minX + MARGIN * 2, maxZ - minZ + MARGIN * 2),
    noOutline(toon('#22382c')),
    { x: cx, y: -0.2, z: cz },
  );
  outer.rotation.x = -Math.PI / 2;
  outer.castShadow = false;
}

const surfaceTexture = (base: string, speck: string) =>
  canvasTexture(
    64,
    64,
    (c, w, h) => {
      c.fillStyle = base;
      c.fillRect(0, 0, w, h);
      c.fillStyle = speck;
      let seed = 3;
      const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
      for (let i = 0; i < 90; i++) c.fillRect(rand() * w, rand() * h, 2, 2);
    },
    [1, 1],
  );

function addTrack(g: THREE.Group, track: RaceTrack): void {
  const asphalt = track.surface === 'asphalt';
  const tex = asphalt ? surfaceTexture('#2e2a3a', '#3a3548') : surfaceTexture('#8a5a33', '#a06c40');
  tex.repeat.set(1, 1);
  g.add(
    ribbon(
      track,
      -track.width / 2,
      track.width / 2,
      noOutline(toon('#ffffff', { map: tex })),
      0.06,
      1 / 6,
    ),
  );
  if (asphalt) {
    // Red-and-white curbs down both edges.
    const stripes = canvasTexture(
      8,
      64,
      (c, w, h) => {
        c.fillStyle = '#f3f0ff';
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#e8414b';
        c.fillRect(0, 0, w, h / 2);
      },
      [1, 1],
    );
    for (const side of [-1, 1]) {
      const inner = (side * track.width) / 2;
      g.add(
        ribbon(
          track,
          inner,
          inner + side * 0.8,
          noOutline(toon('#ffffff', { map: stripes })),
          0.07,
          1 / 3,
        ),
      );
    }
  } else {
    // Rutted edges.
    for (const side of [-1, 1]) {
      const inner = (side * track.width) / 2;
      g.add(ribbon(track, inner, inner + side * 0.6, noOutline(toon('#6b4426')), 0.065, 1));
    }
    for (const b of track.bales) addBale(g, b.x, b.z);
  }
  // The start/finish line: a checkered band across the track.
  const checks = canvasTexture(128, 16, (c, w, h) => {
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 2; j++) {
        c.fillStyle = (i + j) % 2 ? '#1a1026' : '#f3f0ff';
        c.fillRect((i * w) / 16, (j * h) / 2, w / 16, h / 2);
      }
  });
  const start = trackPoint(track, 0, 0);
  const line = addMesh(
    g,
    new THREE.PlaneGeometry(track.width, 1.2),
    noOutline(toon('#ffffff', { map: checks })),
    { x: start.x, y: 0.08, z: start.z },
  );
  // Lying flat, across the way the track runs.
  line.rotation.order = 'YXZ';
  line.rotation.y = start.rotY;
  line.rotation.x = -Math.PI / 2;
  line.castShadow = false;
  // Grid boxes behind it.
  const white = noOutline(toon('#f3f0ff'));
  for (const slot of track.grid) {
    const mark = addMesh(g, new THREE.PlaneGeometry(2.4, 0.25), white, {
      x: slot.x + Math.sin(slot.rotY) * 2.6,
      y: 0.075,
      z: slot.z + Math.cos(slot.rotY) * 2.6,
    });
    mark.rotation.order = 'YXZ';
    mark.rotation.y = slot.rotY;
    mark.rotation.x = -Math.PI / 2;
    mark.castShadow = false;
  }
}

function addBale(g: THREE.Group, x: number, z: number): void {
  const straw = toon('#e8c35a');
  const bale = addMesh(g, new THREE.CylinderGeometry(0.7, 0.7, 1.1, 14), straw, { x, y: 0.7, z });
  bale.rotation.z = Math.PI / 2;
  bale.rotation.y = (x * 7 + z * 3) % Math.PI;
  addMesh(g, new THREE.TorusGeometry(0.7, 0.04, 4, 16), toon('#b5651d'), {
    x,
    y: 0.7,
    z,
  }).rotation.y = Math.PI / 2 + ((x * 7 + z * 3) % Math.PI);
}

/** A wall of stacked tires round the lot, open at the gate. */
function addTireWall(g: THREE.Group): void {
  const rubber = toon('#1e1628');
  const band = toon('#e8414b');
  const tire = (x: number, z: number, i: number) => {
    for (let k = 0; k < 2; k++)
      addMesh(
        g,
        new THREE.TorusGeometry(0.45, 0.2, 6, 12),
        k === 1 && i % 4 === 0 ? band : rubber,
        {
          x,
          y: 0.22 + k * 0.38,
          z,
        },
      ).rotation.x = Math.PI / 2;
  };
  const { minX, maxX, minZ, maxZ } = SPEEDWAY;
  let i = 0;
  for (let x = minX; x <= maxX; x += 1.3) {
    tire(x, minZ - 0.5, i++);
    tire(x, maxZ + 0.5, i++);
  }
  for (let z = minZ; z <= maxZ; z += 1.3) {
    if (z < SPEEDWAY_GATE.minZ - 0.5 || z > SPEEDWAY_GATE.maxZ + 0.5) tire(minX - 0.5, z, i++);
    tire(maxX + 0.5, z, i++);
  }
}

function sign(text: string, color: string, w = 768, h = 160): THREE.CanvasTexture {
  return canvasTexture(w, h, (c) => {
    c.beginPath();
    c.roundRect(6, 6, w - 12, h - 12, 36);
    c.fillStyle = color;
    c.fill();
    c.lineWidth = 8;
    c.strokeStyle = PALETTE.gold;
    c.stroke();
    c.font = `900 ${Math.round(h * 0.52)}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.fillText(text, w / 2, h / 2 + 4);
  });
}

/** The arch over the gate from Oak Street. */
function addGateArch(g: THREE.Group): void {
  const x = SPEEDWAY.minX - 0.5;
  const post = toon('#e8414b');
  for (const z of [SPEEDWAY_GATE.minZ - 0.6, SPEEDWAY_GATE.maxZ + 0.6])
    addMesh(g, new THREE.BoxGeometry(0.6, 6.5, 0.6), post, { x, y: 3.25, z });
  const width = SPEEDWAY_GATE.maxZ - SPEEDWAY_GATE.minZ + 1.8;
  // Faces in the same plane flicker: the beam runs a touch past the posts' outsides, and
  // the boards hang clear of the posts' faces and stop short of them.
  addMesh(g, new THREE.BoxGeometry(0.5, 0.5, width + 0.1), post, { x, y: 6.3, z: 110 });
  const material = noOutline(
    new THREE.MeshBasicMaterial({ map: sign('🏁 CHIP SPEEDWAY', '#1a1026'), transparent: true }),
  );
  for (const turn of [-Math.PI / 2, Math.PI / 2]) {
    const board = addMesh(g, new THREE.PlaneGeometry(width - 1.5, 2.1), material, {
      x: x + (turn > 0 ? 0.36 : -0.36),
      y: 5,
      z: 110,
    });
    board.rotation.y = turn;
    board.castShadow = false;
  }
}

/**
 * The grandstands outside the west fence: solid steps you can climb, each topped with a
 * seat plank, a wall behind with flags along it, and paved walkways along the front and
 * over to the gate.
 */
function addGrandstands(g: THREE.Group): void {
  const step = toon('#d8d4e6');
  const seats = [toon('#4b8bff'), toon('#3a6fd8')];
  const paving = noOutline(toon('#7d7896'));
  const flagColors = ['#e8414b', '#ffc83d', '#4b8bff', '#2fae64'];
  for (const stand of GRANDSTANDS) {
    const length = stand.maxZ - stand.minZ;
    const z = (stand.minZ + stand.maxZ) / 2;
    for (let row = 0; row < stand.rows; row++) {
      const top = (row + 1) * STAND_RISE;
      const x = stand.front - (row + 0.5) * STAND_RUN;
      // The step itself, from the ground up (so nothing shows under it)...
      addMesh(g, new THREE.BoxGeometry(STAND_RUN, top - 0.08, length), step, {
        x,
        y: (top - 0.08) / 2,
        z,
      });
      // ...and the seat plank on top, overhanging its edges a touch (matching faces flicker).
      addMesh(g, new THREE.BoxGeometry(STAND_RUN * 0.62, 0.12, length + 0.06), seats[row % 2]!, {
        x: stand.front - row * STAND_RUN - STAND_RUN * 0.31 + 0.02,
        y: top - 0.02,
        z,
      });
    }
    // A rail along the back (low, so you can see over it from behind), and flags along it.
    const back = stand.front - stand.rows * STAND_RUN - 0.15;
    const wallH = stand.rows * STAND_RISE + 0.9;
    addMesh(g, new THREE.BoxGeometry(0.3, wallH, length + 0.4), toon('#2a1838'), {
      x: back,
      y: wallH / 2,
      z,
    });
    for (let fz = stand.minZ + 1; fz <= stand.maxZ - 1; fz += 4) {
      addMesh(g, new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6), toon('#2a1838'), {
        x: back,
        y: wallH + 1.2,
        z: fz,
      });
      addMesh(g, new THREE.BoxGeometry(0.04, 0.6, 1), toon(flagColors[Math.round(fz) % 4]!), {
        x: back,
        y: wallH + 2.1,
        z: fz + 0.5,
      });
    }
  }
  // Paving: along the front of each stand and over to the gate.
  for (const r of STAND_WALKS.slice(GRANDSTANDS.length).concat(
    GRANDSTANDS.map((s) => ({
      minX: s.front,
      maxX: STAND_WALKS[0]!.maxX,
      minZ: s.minZ,
      maxZ: s.maxZ,
    })),
  )) {
    const p = addMesh(g, new THREE.PlaneGeometry(r.maxX - r.minX, r.maxZ - r.minZ), paving, {
      x: (r.minX + r.maxX) / 2,
      y: 0.012,
      z: (r.minZ + r.maxZ) / 2,
    });
    p.rotation.x = -Math.PI / 2;
    p.castShadow = false;
  }
}

interface Gantry {
  reds: THREE.MeshBasicMaterial[];
  green: THREE.MeshBasicMaterial;
}

/** A gantry over a track's start line, with three red lights and a green one. */
function addGantry(g: THREE.Group, track: RaceTrack): Gantry {
  const p = trackPoint(track, 0, 0);
  const span = track.width + 2;
  const gantry = new THREE.Group();
  gantry.position.set(p.x, 0, p.z);
  gantry.rotation.y = p.rotY;
  const steel = toon('#d8d4e6');
  for (const s of [-1, 1])
    addMesh(gantry, new THREE.BoxGeometry(0.4, 5.6, 0.4), steel, { x: (s * span) / 2, y: 2.8 });
  // The beam runs a touch past the posts' outsides (shared faces flicker).
  addMesh(gantry, new THREE.BoxGeometry(span + 0.5, 0.9, 0.5), toon('#1a1026'), { y: 5.4 });
  const reds: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.MeshBasicMaterial({ color: '#3a1010' });
    reds.push(m);
    for (const face of [-0.31, 0.31])
      addMesh(gantry, new THREE.CircleGeometry(0.28, 16), noOutline(m), {
        x: -1.5 + i,
        y: 5.4,
        z: face,
      }).rotation.y = face < 0 ? Math.PI : 0;
  }
  const green = new THREE.MeshBasicMaterial({ color: '#103a18' });
  for (const face of [-0.31, 0.31])
    addMesh(gantry, new THREE.CircleGeometry(0.28, 16), noOutline(green), {
      x: 1.6,
      y: 5.4,
      z: face,
    }).rotation.y = face < 0 ? Math.PI : 0;
  // The track's name on it.
  const label = noOutline(
    new THREE.MeshBasicMaterial({
      map: sign(track.name.toUpperCase(), '#e8414b', 512, 128),
      transparent: true,
    }),
  );
  for (const face of [-0.31, 0.31]) {
    const board = addMesh(gantry, new THREE.PlaneGeometry(3.2, 0.8), label, { y: 6.4, z: face });
    board.rotation.y = face < 0 ? Math.PI : 0;
    board.castShadow = false;
  }
  gantry.traverse((o) => (o.userData.dynamic = true));
  g.add(gantry);
  return { reds, green };
}

/** A board of best times for a track, outside the fence. */
function addBoard(g: THREE.Group, track: RaceTrack, x: number, z: number, turn: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const draw = (records: Array<{ name: string; ms: number }>) => {
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#1a1026';
    c.fillRect(0, 0, 512, 384);
    c.strokeStyle = PALETTE.gold;
    c.lineWidth = 10;
    c.strokeRect(5, 5, 502, 374);
    c.fillStyle = PALETTE.gold;
    c.font = `900 44px ${FONT}`;
    c.textAlign = 'center';
    c.fillText(`🏆 ${track.name.toUpperCase()}`, 256, 62);
    c.font = `700 30px ${FONT}`;
    c.fillStyle = '#f3f0ff';
    if (records.length === 0) c.fillText('No times yet: be the first!', 256, 200);
    records.slice(0, 5).forEach((r, i) => {
      c.textAlign = 'left';
      c.fillText(`${i + 1}. ${r.name}`, 40, 120 + i * 52);
      c.textAlign = 'right';
      c.fillText(formatRaceTime(r.ms), 472, 120 + i * 52);
    });
    texture.needsUpdate = true;
  };
  draw([]);
  const board = new THREE.Group();
  board.position.set(x, 0, z);
  board.rotation.y = turn;
  for (const s of [-1, 1])
    addMesh(board, new THREE.BoxGeometry(0.25, 4.5, 0.25), toon('#2a1838'), {
      x: s * BOARD_POST_SPREAD,
      y: 2.25,
    });
  // A face on each side: readable from the street and from the track.
  const material = noOutline(new THREE.MeshBasicMaterial({ map: texture }));
  // Between the posts and well clear of the backing, or the faces flicker where they meet.
  for (const side of [1, -1]) {
    const face = addMesh(board, new THREE.PlaneGeometry(3.8, 2.85), material, {
      y: 3.2,
      z: side * 0.16,
    });
    if (side < 0) face.rotation.y = Math.PI;
    face.castShadow = false;
  }
  addMesh(board, new THREE.BoxGeometry(4.5, 3.4, 0.2), toon('#2a1838'), { y: 3.2 });
  board.traverse((o) => (o.userData.dynamic = true));
  g.add(board);
  return draw;
}

/** A race time as m:ss.t. */
export function formatRaceTime(ms: number): string {
  const total = Math.max(0, ms) / 1000;
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export function buildSpeedway(): SpeedwayScene {
  const g = new THREE.Group();
  g.name = 'speedway';
  // The infield grass, a shade brighter than the town's (and hilly out east).
  addGround(g);
  // The gate's apron from the end of Oak Street.
  const apron = addMesh(
    g,
    new THREE.PlaneGeometry(
      SPEEDWAY_GATE.maxX - SPEEDWAY_GATE.minX,
      SPEEDWAY_GATE.maxZ - SPEEDWAY_GATE.minZ,
    ),
    noOutline(toon('#2e2a3a')),
    { x: (SPEEDWAY_GATE.minX + SPEEDWAY_GATE.maxX) / 2, y: 0.009, z: 110 },
  );
  apron.rotation.x = -Math.PI / 2;
  apron.castShadow = false;
  for (const id of TRACK_IDS) addTrack(g, TRACKS[id]);
  addTireWall(g);
  addGateArch(g);
  addGrandstands(g);
  const gantries = Object.fromEntries(
    TRACK_IDS.map((id) => [id, addGantry(g, TRACKS[id])]),
  ) as Record<TrackId, Gantry>;
  const board = (id: TrackId) => {
    const b = RECORD_BOARDS[id];
    return addBoard(g, TRACKS[id], b.x, b.z, b.rotY);
  };
  const boards: Record<TrackId, (r: Array<{ name: string; ms: number }>) => void> = {
    // The oval's at the gate's south corner, between it and the stands: you pass it on the
    // way in. The others stand by their tracks, on the flat.
    oval: board('oval'),
    dirt: board('dirt'),
    ridge: board('ridge'),
  };
  mergeStatic(g);
  return {
    root: g,
    setRecords: (track, records) => boards[track](records),
    setLights(track, lights) {
      const { reds, green } = gantries[track];
      reds.forEach((m, i) => m.color.set(lights !== 'green' && i < lights ? '#ff2a2a' : '#3a1010'));
      green.color.set(lights === 'green' ? '#3dff6a' : '#103a18');
    },
  };
}
