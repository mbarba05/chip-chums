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
  BANK_BOULDERS,
  STAND_RISE,
  STAND_RUN,
  standLocal,
  standRow,
  standStep,
  standWorld,
  type Grandstand,
  STAND_WALKS,
  RECORD_BOARDS,
  SPEEDWAY,
  SPEEDWAY_GATE,
  TRACKS,
  TRACK_IDS,
  locateOnTrack,
  terrainHeight,
  SPEEDWAY_NORTH_GATE,
  SPEEDWAY_ROUTES,
  roadLine,
  roadWidth,
  type Rect,
  trackHeight,
  trackPoint,
  BRIDGE,
  type RaceTrack,
  type TrackId,
  onSpeedwayRoad,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { finish, plant } from '../style/finish';
import { mergeStatic } from '../style/merge';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';

export interface SpeedwayScene {
  root: THREE.Group;
  /** The Pretzel's bridge, for the camera to keep under when you do. */
  bridge: THREE.Mesh;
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
      positions.push(p.x, y + roadHeight(track, s, p), p.z);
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

/** How high a track's road is there. (The Pretzel's goes over a bridge, where the ground doesn't.) */
const roadHeight = (track: RaceTrack, s: number, p: { x: number; z: number }) =>
  !hilly(track) ? 0 : track.id === 'pretzel' ? trackHeight(track, s) : terrainHeight(p.x, p.z);

const hilly = (track: RaceTrack) => track.heights.some((h) => h > 0);

/**
 * The roads across the lot (SPEEDWAY_ROUTES), following the ground, round their corners. The service roads are
 * like Main Street's (white edges, a dashed yellow line); a track entry has red-and-white
 * curbs and arrows instead, so it reads as a way on, not part of the course.
 */
/** Whether something this wide, standing here, would poke out over one of the roads. */
function crownOnRoad(at: { x: number; z: number }, r: number): boolean {
  return [0, 1, 2, 3, 4, 5, 6, 7, 8].some((i) =>
    i === 8
      ? onSpeedwayRoad(at.x, at.z)
      : onSpeedwayRoad(
          at.x + r * Math.cos((i * Math.PI) / 4),
          at.z + r * Math.sin((i * Math.PI) / 4),
        ),
  );
}

function addRoads(g: THREE.Group): void {
  const tar = noOutline(toon('#2e2a3a'));
  const white = noOutline(toon('#e9e4f5'));
  const yellow = noOutline(toon('#ffd84d'));
  const red = noOutline(toon('#e8414b'));
  for (const route of SPEEDWAY_ROUTES) {
    const line = roadLine(route);
    // Distance along the line at each point, and the way across it there (the average of
    // the pieces either side, so the strip bends smoothly round the corners).
    const at = [0];
    for (let i = 1; i < line.length; i++)
      at.push(at[i - 1]! + Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.z - line[i - 1]!.z));
    const length = at.at(-1)!;
    const across = line.map((p, i) => {
      const a = line[Math.max(0, i - 1)]!;
      const b = line[Math.min(line.length - 1, i + 1)]!;
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      return { x: -(b.z - a.z) / l, z: (b.x - a.x) / l };
    });
    /** The point `d` along the line, and the way across there. */
    const sample = (d: number) => {
      let i = 1;
      while (i < line.length - 1 && at[i]! < d) i++;
      const t = Math.max(0, Math.min(1, (d - at[i - 1]!) / (at[i]! - at[i - 1]! || 1)));
      const [p, q, n, m] = [line[i - 1]!, line[i]!, across[i - 1]!, across[i]!];
      const nx = n.x + (m.x - n.x) * t;
      const nz = n.z + (m.z - n.z) * t;
      const nl = Math.hypot(nx, nz) || 1;
      return { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t, nx: nx / nl, nz: nz / nl };
    };
    // A strip along the road between two offsets from its edges or middle (`side` picks
    // which: −1 the left edge, 0 the middle, +1 the right edge), at `y` above the ground;
    // `dash`: in dashes this long (gaps as long), or solid; `begin`: from this far along.
    const strip = (
      side: -1 | 0 | 1,
      from: number,
      to: number,
      y: number,
      material: THREE.Material,
      dash = 0,
      begin = 0,
    ) => {
      const positions: number[] = [];
      const index: number[] = [];
      for (let d = begin; d < length; d += dash ? dash * 2 : length) {
        const end = dash ? Math.min(d + dash, length) : length;
        const base = positions.length / 3;
        const n = Math.max(1, Math.ceil(end - d));
        for (let k = 0; k <= n; k++) {
          const s = sample(d + ((end - d) * k) / n);
          const edge = (side * roadWidth(route, d + ((end - d) * k) / n)) / 2;
          for (const off of [edge + from, edge + to]) {
            const x = s.x + s.nx * off;
            const z = s.z + s.nz * off;
            positions.push(x, terrainHeight(x, z) + y, z);
          }
          if (k < n) {
            const v = base + k * 2;
            index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
          }
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(new Array((positions.length / 3) * 2).fill(0), 2),
      );
      geometry.setIndex(index);
      geometry.computeVertexNormals();
      const normals = geometry.attributes.normal!;
      for (let i = 0; i < normals.count; i++)
        if (normals.getY(i) < 0)
          normals.setXYZ(i, -normals.getX(i), -normals.getY(i), -normals.getZ(i));
      material.side = THREE.DoubleSide;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      g.add(mesh);
    };
    // The tarmac: from one edge to the other.
    const tarmac = () => {
      const positions: number[] = [];
      const index: number[] = [];
      const n = Math.max(1, Math.ceil(length));
      for (let k = 0; k <= n; k++) {
        const d = (length * k) / n;
        const s = sample(d);
        const half = roadWidth(route, d) / 2;
        for (const off of [-half, half]) {
          const x = s.x + s.nx * off;
          const z = s.z + s.nz * off;
          positions.push(x, terrainHeight(x, z) + 0.03, z);
        }
        if (k < n) index.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(new Array((positions.length / 3) * 2).fill(0), 2),
      );
      geometry.setIndex(index);
      geometry.computeVertexNormals();
      tar.side = THREE.DoubleSide;
      const mesh = new THREE.Mesh(geometry, tar);
      mesh.receiveShadow = true;
      g.add(mesh);
    };
    tarmac();
    if (route.entry) {
      // Curbs from the service road's edge (it starts in the middle of one): white the
      // length of it, red blocks over the top.
      const begin = 3;
      strip(-1, 0, 0.7, 0.04, white, 0, begin);
      strip(-1, 0, 0.7, 0.05, red, 1, begin);
      strip(1, -0.7, 0, 0.04, white, 0, begin);
      strip(1, -0.7, 0, 0.05, red, 1, begin);
      // Chevrons pointing on to the track.
      const chevron = new THREE.ShapeGeometry(
        new THREE.Shape([
          new THREE.Vector2(-0.9, -0.5),
          new THREE.Vector2(0, 0.4),
          new THREE.Vector2(0.9, -0.5),
          new THREE.Vector2(0.9, 0.1),
          new THREE.Vector2(0, 1),
          new THREE.Vector2(-0.9, 0.1),
        ]),
      );
      chevron.rotateX(-Math.PI / 2);
      for (let d = begin + 1.5; d < length - 1.5; d += 3) {
        const s = sample(d);
        const mark = new THREE.Mesh(chevron, white);
        mark.position.set(s.x, terrainHeight(s.x, s.z) + 0.05, s.z);
        // Pointing along the road: its way across, turned a quarter.
        mark.rotation.y = Math.atan2(-s.nz, s.nx);
        g.add(mark);
      }
    } else {
      strip(-1, 0.3, 0.45, 0.04, white);
      strip(1, -0.45, -0.3, 0.04, white);
      strip(0, -0.08, 0.08, 0.04, yellow, 1.5);
    }
  }
}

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
    // The Pretzel's ramps end in walls (addBridge's), too sheer for this grid: it stops short.
    pos.setY(i, byBridge(x, z) ? 0 : terrainHeight(x, z));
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
  // (Deeper on the Pretzel, whose bumps are sharp for a grid this size.)
  for (const i of under) {
    const x = cx + pos.getX(i);
    const z = cz + pos.getZ(i);
    const sharp = pos.getY(i) > 0 && locateOnTrack(TRACKS.pretzel, x, z).off < 10;
    pos.setY(i, pos.getY(i) - (sharp ? 0.2 : 0.04));
  }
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

/** Just past the ends of the Pretzel's bridge, where its walls stand in for the ground. */
function byBridge(x: number, z: number): boolean {
  const { way, reach } = BRIDGE;
  const along = Math.abs((x - BRIDGE.x) * way.x + (z - BRIDGE.z) * way.z);
  const across = Math.abs((x - BRIDGE.x) * way.z - (z - BRIDGE.z) * way.x);
  return along < reach + WALL_DEEP - 0.6 && across < TRACKS.pretzel.width / 2 + 1.5;
}
/** How far back into the ramps the bridge's end walls go: past the grid's last square. */
const WALL_DEEP = 3.4;

/**
 * The Pretzel's bridge: a deck with parapets, on the walls its ramps end in. Returns the
 * deck, a ceiling for the camera when you're driving under it.
 */
function addBridge(g: THREE.Group): THREE.Mesh {
  const { x, z, way, height, reach } = BRIDGE;
  const width = TRACKS.pretzel.width + 2;
  const bridge = new THREE.Group();
  bridge.position.set(x, 0, z);
  // Its length runs along z, turned the way the road goes.
  bridge.rotation.y = Math.atan2(way.x, way.z);
  const stone = toon('#cfc6e0');
  const pink = toon('#ff6fb5');
  const deck = addMesh(
    bridge,
    new THREE.BoxGeometry(width, 0.6, reach * 2 + 0.2),
    toon('#7b4bd1'),
    { y: height - 0.32 },
  );
  deck.userData.dynamic = true;
  deck.userData.ceiling = true;
  for (const end of [-1, 1])
    addMesh(bridge, new THREE.BoxGeometry(width + 0.4, height - 0.3, WALL_DEEP), stone, {
      // (Under the road, which has begun to drop by the far side of it.)
      y: (height - 0.3) / 2,
      z: end * (reach + WALL_DEEP / 2),
    });
  const long = (reach + WALL_DEEP) * 2;
  for (const side of [-1, 1]) {
    const px = side * (width / 2 + 0.02);
    addMesh(bridge, new THREE.BoxGeometry(0.3, 1.3, long), stone, { x: px, y: height + 0.2 });
    addMesh(bridge, new THREE.BoxGeometry(0.44, 0.16, long + 0.1), pink, {
      x: px,
      y: height + 0.9,
    });
    // Its name along the side, for the cars going under.
    const name = addMesh(
      bridge,
      new THREE.PlaneGeometry(7, 1.2),
      noOutline(
        new THREE.MeshBasicMaterial({
          map: sign('🥨 THE PRETZEL', '#7b4bd1', 768, 132),
          transparent: true,
        }),
      ),
      { x: side * (width / 2 + 0.26), y: height + 0.12 },
    );
    name.rotation.y = (side * Math.PI) / 2;
    name.castShadow = false;
  }
  g.add(bridge);
  return deck;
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
      noOutline(finish(toon('#ffffff', { map: tex }), asphalt ? 'road' : 'dirt')),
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
    const gap = [SPEEDWAY_GATE, SPEEDWAY_NORTH_GATE].some(
      (gate) => z >= gate.minZ - 0.5 && z <= gate.maxZ + 0.5,
    );
    if (!gap) tire(minX - 0.5, z, i++);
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
    // As big as fits inside the border.
    let size = Math.round(h * 0.52);
    c.font = `900 ${size}px ${FONT}`;
    while (c.measureText(text).width > w - 70 && size > 12) {
      size -= 2;
      c.font = `900 ${size}px ${FONT}`;
    }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.fillText(text, w / 2, h / 2 + 4);
  });
}

/**
 * The arch over the gate from Oak Street: two posts, a beam across their tops, and the
 * sign standing on the beam, clear of the posts (so they never cut into it).
 */
function addGateArch(g: THREE.Group, gate: Rect, label: string): void {
  const x = SPEEDWAY.minX - 0.5;
  const z = (gate.minZ + gate.maxZ) / 2;
  const post = toon('#e8414b');
  const top = 5;
  for (const pz of [gate.minZ - 0.6, gate.maxZ + 0.6])
    addMesh(g, new THREE.BoxGeometry(0.6, top, 0.6), post, { x, y: top / 2, z: pz });
  const span = gate.maxZ - gate.minZ + 1.8;
  // The beam runs a touch past the posts' outsides (shared faces flicker).
  addMesh(g, new THREE.BoxGeometry(0.5, 0.5, span + 0.7), post, { x, y: top + 0.25, z });
  const height = 2.2;
  const material = noOutline(
    new THREE.MeshBasicMaterial({ map: sign(label, '#1a1026'), transparent: true }),
  );
  for (const turn of [-Math.PI / 2, Math.PI / 2]) {
    const board = addMesh(g, new THREE.PlaneGeometry(span + 0.6, height), material, {
      x: x + (turn > 0 ? 0.04 : -0.04),
      y: top + 0.5 + height / 2,
      z,
    });
    board.rotation.y = turn;
    board.castShadow = false;
  }
}

/**
 * The grandstands outside the west fence: solid steps you can climb, each topped with a
 * seat plank, a wall behind with flags along it, and paved walkways along the front and
 * over to the gate. And the grassy banks by the other tracks.
 */
function addGrandstands(g: THREE.Group): void {
  const step = toon('#d8d4e6');
  const seats = [toon('#4b8bff'), toon('#3a6fd8')];
  const paving = noOutline(toon('#7d7896'));
  const flagColors = ['#e8414b', '#ffc83d', '#4b8bff', '#2fae64'];
  // Chip Downs builds its own (see chipDowns.ts).
  const bleachers = GRANDSTANDS.filter((s) => s.style === 'bleachers' && s.track !== 'downs');
  for (const stand of GRANDSTANDS.filter((s) => s.style === 'bank')) addBank(g, stand);
  for (const stand of bleachers) {
    const length = stand.to - stand.from;
    const z = (stand.from + stand.to) / 2;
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
    for (let fz = stand.from + 1; fz <= stand.to - 1; fz += 4) {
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
  // Paving: along the front of each set of bleachers and over to the gate.
  for (const r of STAND_WALKS.slice(bleachers.length).concat(
    bleachers.map((s) => ({
      minX: s.front,
      maxX: STAND_WALKS[0]!.maxX,
      minZ: s.from,
      maxZ: s.to,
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

/** How far behind a bank its hillside runs down to the ground. */
const BANK_SLOPE = 2.6;
/** How long each piece of a bank's terraces is, so they follow the ground's rise and fall. */
const BANK_PIECE = 3;

/**
 * A grassy bank cut into terraces: earth risers with grass on top, a log bench along every
 * terrace, boulders along the front, bushes at the ends, and trees behind.
 */
function addBank(g: THREE.Group, stand: Grandstand): void {
  const { run, rise } = standStep(stand);
  const grass = toon('#5fae4a');
  const earth = toon('#8a5a3a');
  const terrace = [earth, earth, grass, earth, earth, earth];
  const bark = toon('#7a4a2a');
  const cut = toon('#e0b77a');
  const stone = toon('#9c97ad');
  const leaf = finish(toon('#3fbf6e'), 'hidden');
  const dark = finish(toon('#2f9a57'), 'hidden');
  const turn = stand.faces === 'east' ? Math.PI / 2 : 0;
  const length = stand.to - stand.from;
  // A box laid along the stand: `along` x `back` in the stand's terms.
  const box = (
    material: THREE.Material | THREE.Material[],
    along: number,
    back: number,
    alongLen: number,
    backLen: number,
    y0: number,
    y1: number,
  ) => {
    const at = standWorld(stand, along, back);
    addMesh(g, new THREE.BoxGeometry(alongLen, y1 - y0, backLen), material, {
      ...at,
      y: (y0 + y1) / 2,
    }).rotation.y = turn;
  };
  const pieces = Math.ceil(length / BANK_PIECE);
  for (let i = 0; i < pieces; i++) {
    const a0 = stand.from + (i * length) / pieces;
    const a1 = stand.from + ((i + 1) * length) / pieces;
    const mid = (a0 + a1) / 2;
    for (let row = 0; row < stand.rows; row++) {
      const p = standWorld(stand, mid, (row + 0.5) * run);
      const top = terrainHeight(p.x, p.z) + (row + 1) * rise;
      // Overlapping its neighbours a touch (matching faces flicker); each row starts a bit
      // further back than the last ends, so the tops don't meet in one plane.
      box(terrace, mid, (row + 0.5) * run + 0.01, a1 - a0 + 0.02 * ((i + row) % 2), run, -0.3, top);
    }
  }
  // The hillside sloping down behind the top terrace, a piece at a time like the terraces.
  const slope = BANK_SLOPE;
  for (let i = 0; i < pieces; i++) {
    const a0 = stand.from + (i * length) / pieces;
    const a1 = stand.from + ((i + 1) * length) / pieces;
    const backEdge = stand.rows * run;
    const p = standWorld(stand, (a0 + a1) / 2, backEdge + slope / 2);
    const ground = terrainHeight(p.x, p.z);
    const top = stand.rows * rise + 0.3;
    // Its axes: along the bank, up the slope, and out of it (up and back).
    const along = new THREE.Vector3(
      ...((stand.faces === 'east' ? [0, 0, 1] : [1, 0, 0]) as [number, number, number]),
    );
    const backDir = new THREE.Vector3(
      ...((stand.faces === 'east' ? [-1, 0, 0] : [0, 0, 1]) as [number, number, number]),
    );
    const up = backDir
      .clone()
      .multiplyScalar(-slope)
      .add(new THREE.Vector3(0, top, 0));
    const length2 = up.length();
    up.normalize();
    const hill = addMesh(g, new THREE.PlaneGeometry(a1 - a0 + 0.02, length2), grass, {
      ...p,
      y: ground - 0.3 + top / 2,
    });
    hill.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(along, up, along.clone().cross(up)),
    );
  }
  // A log bench along each terrace, in lengths with a little gap between.
  const log = new THREE.CylinderGeometry(0.15, 0.17, 1, 9);
  for (let row = 0; row < stand.rows; row++) {
    const logs = Math.ceil(length / 5);
    for (let k = 0; k < logs; k++) {
      const a0 = stand.from + (k * length) / logs + 0.15;
      const a1 = stand.from + ((k + 1) * length) / logs - 0.15;
      const at = standWorld(stand, (a0 + a1) / 2, row * run + 0.35);
      const y = terrainHeight(at.x, at.z) + (row + 1) * rise - 0.04;
      const mesh = addMesh(g, log, bark, { ...at, y });
      mesh.scale.y = a1 - a0;
      // Lying along the row.
      mesh.rotation.set(0, turn, Math.PI / 2);
      for (const end of [a0, a1]) {
        const e = standWorld(stand, end + (end === a0 ? -0.005 : 0.005), row * run + 0.35);
        const ring = addMesh(g, new THREE.CircleGeometry(0.15, 9), cut, { ...e, y });
        ring.rotation.y = turn + (end === a0 ? -Math.PI / 2 : Math.PI / 2);
        ring.castShadow = false;
      }
    }
  }
  // Boulders along the front (the cars' obstacles: see BANK_BOULDERS).
  for (const b of BANK_BOULDERS.filter(
    (b) => standRow(stand, b.x, b.z) < 0 && nearStand(stand, b),
  )) {
    const rock = addMesh(g, new THREE.DodecahedronGeometry(b.r, 0), stone, {
      x: b.x,
      y: terrainHeight(b.x, b.z) + b.r * 0.45,
      z: b.z,
    });
    rock.scale.y = 0.7;
    rock.rotation.y = (b.x * 3 + b.z * 7) % Math.PI;
  }
  // Bushes at both ends, and trees along the back.
  for (const end of [stand.from - 1.2, stand.to + 1.2])
    for (let row = 0; row < stand.rows; row++) {
      const at = standWorld(stand, end, (row + 0.5) * run);
      if (crownOnRoad(at, 0.9)) continue;
      const bush = addMesh(
        g,
        new THREE.IcosahedronGeometry(0.8 + 0.15 * (row % 2), 0),
        row % 2 ? dark : leaf,
        { ...at, y: terrainHeight(at.x, at.z) + (row + 1) * rise * 0.6 },
      );
      plant(bush, 'bush', 0.6);
    }
  const backAt = stand.rows * run + BANK_SLOPE + 1.2;
  for (let a = stand.from + 1.5; a <= stand.to - 1; a += 5.5) {
    const at = standWorld(stand, a + ((a * 7) % 2), backAt + ((a * 3) % 1.5));
    // Not where a road runs behind the stand: keep the whole crown off it.
    if (crownOnRoad(at, 2.6)) continue;
    const y0 = terrainHeight(at.x, at.z);
    const trunk = addMesh(
      g,
      new THREE.CylinderGeometry(0.3, 0.42, 3.4, 8),
      finish(toon(PALETTE.woodDark), 'hidden'),
      { ...at, y: y0 + 1.7 },
    );
    plant(trunk, 'tree', 1.7);
    addMesh(g, new THREE.IcosahedronGeometry(2.3, 0), leaf, { ...at, y: y0 + 4.4 });
    addMesh(g, new THREE.IcosahedronGeometry(1.4, 0), dark, {
      x: at.x + 0.6,
      y: y0 + 5.8,
      z: at.z - 0.3,
    });
  }
}

/** Is a boulder one of this bank's (along its front)? */
function nearStand(stand: Grandstand, b: { x: number; z: number }): boolean {
  const { along, back } = standLocal(stand, b.x, b.z);
  return along >= stand.from - 1.5 && along <= stand.to + 1.5 && back > -1.5 && back < 0;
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
    m.userData.live = true;
    reds.push(m);
    for (const face of [-0.31, 0.31])
      addMesh(gantry, new THREE.CircleGeometry(0.28, 16), noOutline(m), {
        x: -1.5 + i,
        y: 5.4,
        z: face,
      }).rotation.y = face < 0 ? Math.PI : 0;
  }
  const green = new THREE.MeshBasicMaterial({ color: '#103a18' });
  green.userData.live = true;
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

/** A race time as m:ss.t (or finer). */
export function formatRaceTime(ms: number, digits = 1): string {
  const total = Math.max(0, ms) / 1000;
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${m}:${s.toFixed(digits).padStart(3 + digits, '0')}`;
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
  addRoads(g);
  for (const id of TRACK_IDS) addTrack(g, TRACKS[id]);
  const bridge = addBridge(g);
  addTireWall(g);
  addGateArch(g, SPEEDWAY_GATE, '🏁 CHIP SPEEDWAY');
  addGateArch(g, SPEEDWAY_NORTH_GATE, '🏁 MUD · RIDGE · PRETZEL');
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
    pretzel: board('pretzel'),
  };
  mergeStatic(g);
  return {
    root: g,
    bridge,
    setRecords: (track, records) => boards[track](records),
    setLights(track, lights) {
      const { reds, green } = gantries[track];
      reds.forEach((m, i) => m.color.set(lights !== 'green' && i < lights ? '#ff2a2a' : '#3a1010'));
      green.color.set(lights === 'green' ? '#3dff6a' : '#103a18');
    },
  };
}
