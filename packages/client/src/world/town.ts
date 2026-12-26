/**
 * The town around the casino, built from the shared layout: the side streets
 * of houses (Maple Lane off the west end of Main Street, Oak Street across the
 * top of town and Birch Lane off that), Chip Park (lawns, a fountain, a pond
 * and benches) off the east end, the car dealership, and the post office. Main Street itself,
 * its shops and the lamps are built with the rest of the street in outside.ts.
 *
 * Everything here is static, so it's merged into a few meshes per color at
 * the end (see mergeStatic); the houses are boxes with a roof, a door and
 * windows, and their walls keep the camera out.
 */
import {
  GARAGE_OFFSET,
  GARAGE_WIDTH,
  FOUNTAIN,
  HOUSES,
  HOUSE_DEPTH,
  HOUSE_WIDTH,
  HOUSE_YARD,
  LANE_ROAD,
  LANE_SIDEWALK,
  PARK,
  PARK_GATE,
  PARK_TREES,
  POND,
  POST_BOARD,
  POST_OFFICE,
  POST_OFFICE_BAY,
  POST_OFFICE_YARD,
  ROAD,
  SIDE_STREETS,
  STREET,
  streetPoint,
  type AreaLayout,
  type House,
  type SideStreet,
  PAINTBALL_LOT,
  PAINT_BUNKERS,
  PAINT_DECK,
  PAINT_DESK,
  PAINT_ENTRY,
  PAINT_FEE,
  PAINT_FIELD,
  PAINT_GATE,
  PAINT_MATCH_MS,
  PAINT_TAG_CASH,
  PAINT_WIN_CASH,
  RANGE_DISTANCES,
  RANGE_GATE,
  RANGE_LANES,
  RANGE_LANE_WIDTH,
  RANGE_LINE_Z,
  RANGE_LOT,
  GUN_STAND,
  SLICK_CRATES,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { buildPistol, buildShotgun, buildSmg } from './guns';
import { bunkerParts, bunkerTargets } from './bunkers';
import { firstHit, splatMaterial, splatOn } from './paintSplat';
import { finish, plant } from '../style/finish';
import { mergeStatic } from '../style/merge';
import { seeded } from '../style/kit';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';
import { buildDisplayCar } from './carFleet';
import { HEART_SPAN, HEART_TREE, buildCarving } from './carving';
import { addModShop } from './modShop';
import { addNorthSide } from './northSide';
import { parkPaths, pathEdges } from './parkPaths';
import { addJobBoard } from './valetLot';

export interface Town {
  root: THREE.Group;
  /** The houses' walls and roofs: the camera stays outside them. */
  blockers: THREE.Object3D[];
}

export function buildTown(layout: AreaLayout): Town {
  const g = new THREE.Group();
  g.name = 'town';
  for (const street of SIDE_STREETS) addSideStreet(g, street);
  for (const house of HOUSES) addHouse(g, house);
  addPark(g, layout);
  addModShop(g);
  addPostOffice(g);
  addPaintball(g);
  addRange(g);
  addNorthSide(g);
  const blockers = mergeStatic(g);
  return { root: g, blockers };
}

// ------------------------------------------------------------------ the lot out west

/**
 * The paintball course off the west end of Oak Street: a chain-link fence round it, an arch
 * over the open gate, a wooden deck with the sign-up desk, tall netting round the field (a
 * gap to walk on through), and the field's bunkers: inflatable cans and wedges, barrels and
 * plywood walls, already well splattered.
 */
function addPaintball(g: THREE.Group): void {
  const { minX, maxX, minZ, maxZ } = PAINTBALL_LOT;
  const cx = (PAINT_GATE.minX + PAINT_GATE.maxX) / 2;
  const w = maxX - minX;
  const d = maxZ - minZ;
  const dirt = addMesh(g, new THREE.PlaneGeometry(w, d), noOutline(toon('#7a5a3a')), {
    x: (minX + maxX) / 2,
    y: 0.004,
    z: (minZ + maxZ) / 2,
  });
  dirt.rotation.x = -Math.PI / 2;
  dirt.castShadow = false;
  // The deck: wooden boards.
  const deck = PAINT_DECK;
  flat(
    g,
    deck.maxX - deck.minX,
    deck.maxZ - deck.minZ + 1,
    noOutline(toon('#b98a5a')),
    (deck.minX + deck.maxX) / 2,
    (deck.minZ + deck.maxZ) / 2,
    0.02,
  );
  for (let x = deck.minX + 1.5; x < deck.maxX; x += 1.5)
    flat(
      g,
      0.06,
      deck.maxZ - deck.minZ + 1,
      noOutline(toon('#8a623c')),
      x,
      (deck.minZ + deck.maxZ) / 2,
      0.025,
    );
  // Chain-link round the lot: posts every few meters, a top rail, and a see-through mesh.
  const post = toon('#8c93a3');
  const chain = noOutline(
    toon('#aab2c2', { transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
  );
  const fence = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    H: number,
    mesh: THREE.Material,
  ) => {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.1) return;
    const rotY = Math.atan2(bx - ax, bz - az) - Math.PI / 2;
    const n = Math.max(1, Math.round(len / 4));
    for (let i = 0; i <= n; i++)
      addMesh(g, new THREE.CylinderGeometry(0.07, 0.07, H, 6), post, {
        x: ax + ((bx - ax) * i) / n,
        y: H / 2,
        z: az + ((bz - az) * i) / n,
      });
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    addMesh(g, new THREE.BoxGeometry(len, 0.06, 0.06), post, { x: mx, y: H, z: mz }).rotation.y =
      rotY;
    const net = addMesh(g, new THREE.PlaneGeometry(len, H - 0.1), mesh, { x: mx, y: H / 2, z: mz });
    net.rotation.y = rotY;
    net.castShadow = false;
  };
  fence(minX, minZ, maxX, minZ, 2.6, chain);
  fence(minX, minZ, minX, maxZ, 2.6, chain);
  fence(maxX, minZ, maxX, maxZ, 2.6, chain);
  fence(minX, maxZ, PAINT_GATE.minX, maxZ, 2.6, chain);
  fence(PAINT_GATE.maxX, maxZ, maxX, maxZ, 2.6, chain);
  // Tall netting between the deck and the field (stray paint stays on the field), open at
  // the entry.
  const netting = noOutline(
    toon('#1f2a24', { transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
  );
  const nz = (PAINT_FIELD.maxZ + PAINT_DECK.minZ) / 2;
  fence(PAINT_FIELD.minX, nz, PAINT_ENTRY.minX, nz, 4, netting);
  fence(PAINT_ENTRY.maxX, nz, PAINT_FIELD.maxX, nz, 4, netting);
  // The arch over the gate.
  const sign = canvasTexture(1024, 256, (c, cw, ch) => {
    c.fillStyle = '#2a1f3d';
    c.fillRect(0, 0, cw, ch);
    c.strokeStyle = '#ff7aa8';
    c.lineWidth = 16;
    c.strokeRect(8, 8, cw - 16, ch - 16);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 96px ${FONT}`;
    const words = ['SPLAT', ' PARK'];
    const colors = ['#5fe08a', '#ffd84d'];
    const widths = words.map((t) => c.measureText(t).width);
    let x = cw / 2 - (widths[0]! + widths[1]!) / 2;
    words.forEach((t, i) => {
      c.fillStyle = colors[i]!;
      c.textAlign = 'left';
      c.fillText(t, x, ch * 0.42);
      x += widths[i]!;
    });
    c.textAlign = 'center';
    c.fillStyle = '#ffffff';
    c.font = `900 52px ${FONT}`;
    c.fillText('🎨 PAINTBALL', cw / 2, ch * 0.8);
  });
  const archW = PAINT_GATE.maxX - PAINT_GATE.minX + 1.2;
  // On both faces of the arch, reading the right way round from either side.
  for (const side of [1, -1]) {
    const face = addMesh(
      g,
      new THREE.PlaneGeometry(archW - 0.6, 2.2),
      noOutline(toon('#ffffff', { map: sign })),
      { x: cx, y: 4.6, z: maxZ + side * 0.08 },
    );
    face.rotation.y = side > 0 ? 0 : Math.PI;
    face.castShadow = false;
  }
  addMesh(g, new THREE.BoxGeometry(archW, 2.5, 0.14), toon('#3a2c55'), { x: cx, y: 4.6, z: maxZ });
  for (const k of [-1, 1])
    addMesh(g, new THREE.BoxGeometry(0.4, 5.9, 0.4), toon('#ff7aa8'), {
      x: cx + (k * archW) / 2,
      y: 2.95,
      z: maxZ,
    });
  // The desk: a counter with masks on top and a board of the prices.
  const desk = toon('#3cc6c0');
  addMesh(g, new THREE.BoxGeometry(3.4, 1.1, 1), desk, {
    x: PAINT_DESK.x + 0.8,
    y: 0.55,
    z: PAINT_DESK.z - 0.3,
  });
  addMesh(g, new THREE.BoxGeometry(3.6, 0.1, 1.2), toon('#f3f0ff'), {
    x: PAINT_DESK.x + 0.8,
    y: 1.15,
    z: PAINT_DESK.z - 0.3,
  });
  ['#e8414b', '#4b8bff', '#ffc83d', '#7be08a'].forEach((col, i) => {
    addMesh(g, new THREE.BoxGeometry(0.42, 0.24, 0.2), toon(col), {
      x: PAINT_DESK.x - 0.4 + i * 0.8,
      y: 1.32,
      z: PAINT_DESK.z - 0.3,
    });
  });
  const board = canvasTexture(512, 256, (c, cw, ch) => {
    // (Not pure white: it faces the sun.)
    c.fillStyle = '#d8d0e4';
    c.fillRect(0, 0, cw, ch);
    c.fillStyle = '#2a1f3d';
    c.textAlign = 'center';
    c.font = `900 54px ${FONT}`;
    c.fillText('SIGN UP HERE', cw / 2, 70);
    c.font = `700 34px ${FONT}`;
    c.fillText(`${PAINT_FEE} cash · ${PAINT_MATCH_MS / 60_000} min match`, cw / 2, 140);
    c.fillText(`${PAINT_TAG_CASH} cash a tag · win +${PAINT_WIN_CASH}`, cw / 2, 200);
  });
  // The price board behind the counter, facing the gate and Oak Street (where you walk in);
  // from the field side it's a plain painted back.
  addMesh(g, new THREE.BoxGeometry(2.8, 1.5, 0.1), toon('#3a2c55'), {
    x: PAINT_DESK.x + 0.8,
    y: 2.6,
    z: PAINT_DESK.z - 0.85,
  });
  addMesh(g, new THREE.PlaneGeometry(2.6, 1.3), noOutline(toon('#ffffff', { map: board })), {
    x: PAINT_DESK.x + 0.8,
    y: 2.6,
    z: PAINT_DESK.z - 0.79,
  });
  for (const k of [-1, 1])
    addMesh(g, new THREE.BoxGeometry(0.12, 2.6, 0.12), post, {
      x: PAINT_DESK.x + 0.8 + k * 1.2,
      y: 1.3,
      z: PAINT_DESK.z - 0.92,
    });
  // The bunkers, each with a few old splats on it.
  for (const b of PAINT_BUNKERS)
    for (const { geometry, color, x, y, z, rotY } of bunkerParts(b)) {
      const mesh = addMesh(g, geometry, toon(color), { x, y, z });
      mesh.rotation.y = rotY;
      if (b.kind === 'wall') mesh.userData.blocker = true;
    }
  const colors = ['#e8414b', '#4b8bff', '#ffc83d', '#7be08a', '#ff7aa8', '#b07be0'];
  let seed = 5;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (const [n, b] of PAINT_BUNKERS.entries()) {
    const targets = bunkerTargets([b]);
    for (let i = 0; i < 4; i++) {
      // Thrown at it from somewhere round about.
      const a = (i + random()) * (Math.PI / 2);
      const aside = b.kind === 'wall' ? (random() - 0.5) * (b.length - 1) : 0;
      const at = new THREE.Vector3(
        b.x + (b.kind === 'wall' && b.along === 'x' ? aside : 0),
        0.45 + random() * 0.6,
        b.z + (b.kind === 'wall' && b.along === 'z' ? aside : 0),
      );
      const out = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
      const hit = firstHit(targets, at.clone().addScaledVector(out, 5), out.clone().negate(), 5);
      const splat = hit && splatOn(targets, hit.point, hit.normal, 0.5 + random() * 0.35, random);
      if (!splat) continue;
      const mesh = addMesh(g, splat, splatMaterial(colors[(n + i) % colors.length]!));
      mesh.castShadow = false;
    }
  }
}

// ------------------------------------------------------------------ Chip Range

/**
 * The bank behind the targets: a long, uneven grassy hill that runs down to the ground all
 * round, its face worn to bare earth where the shots land.
 */
function addBerm(g: THREE.Group, minX: number, maxX: number, minZ: number, maxZ: number): void {
  const CELL = 0.4;
  const nx = Math.round((maxX - minX) / CELL);
  const nz = Math.round((maxZ - minZ) / CELL);
  const ease = (t: number) => THREE.MathUtils.smoothstep(t, 0, 1);
  // Slow waves of different lengths: lumps that don't seem to repeat.
  const lumps = (x: number, z: number) =>
    Math.sin(x * 0.31 + 1) * 0.5 +
    Math.sin(x * 0.83 + z * 0.6) * 0.3 +
    Math.sin(x * 1.9 - z * 1.3 + 2) * 0.2;
  const height = (x: number, z: number) => {
    const ends = ease(Math.min(x - minX, maxX - x) / 8);
    const front = ease((maxZ - z) / 3.9);
    const back = ease((z - minZ) / 2.6);
    return Math.max(0, front * back * ends * (3.3 + lumps(x, z) * 0.45));
  };
  const positions: number[] = [];
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = minX + ((maxX - minX) * i) / nx;
      const z = minZ + ((maxZ - minZ) * j) / nz;
      positions.push(x, height(x, z), z);
    }
  // Bare earth in a ragged patch behind each lane, at the height the targets stand.
  const worn = (x: number, z: number) =>
    RANGE_LANES.some((lane) => {
      const across = (x - lane.x) / 3;
      const up = (height(x, z) - 1.5) / 1.05;
      return z > (minZ + maxZ) / 2 && Math.hypot(across, up) < 0.85 + lumps(x * 2, z * 2) * 0.3;
    });
  const grass: number[] = [];
  const earth: number[] = [];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const c = a + nx + 1;
      for (const tri of [
        [a, c, a + 1],
        [a + 1, c, c + 1],
      ]) {
        const mid = (k: number) => tri.reduce((sum, v) => sum + positions[v * 3 + k]!, 0) / 3;
        (worn(mid(0), mid(2)) ? earth : grass).push(...tri);
      }
    }
  const all = new THREE.BufferGeometry();
  all.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  all.setIndex([...grass, ...earth]);
  all.computeVertexNormals();
  for (const [index, color] of [
    [grass, '#3f7a46'],
    [earth, '#7a5a3a'],
  ] as const) {
    const piece = all.clone();
    piece.setIndex(index);
    addMesh(g, piece, noOutline(toon(color)), { x: 0, y: 0, z: 0 });
  }
}

/** Slick's corner: a few crates to lean on, one with its lid off. */
function addSlicksCorner(g: THREE.Group): void {
  const wood = toon('#9a6a3a');
  const slat = toon('#7a5230');
  const crate = (x: number, y: number, z: number, size: number, turn: number) => {
    const c = new THREE.Group();
    c.position.set(x, y + size / 2, z);
    c.rotation.y = turn;
    g.add(c);
    addMesh(c, new THREE.BoxGeometry(size * 0.94, size * 0.94, size * 0.94), wood, {});
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        addMesh(c, new THREE.BoxGeometry(size, size * 0.12, size * 0.12), slat, {
          y: s * size * 0.44,
          z: t * size * 0.44,
        });
        addMesh(c, new THREE.BoxGeometry(size * 0.12, size, size * 0.12), slat, {
          x: s * size * 0.44,
          z: t * size * 0.44,
        });
        addMesh(c, new THREE.BoxGeometry(size * 0.12, size * 0.12, size), slat, {
          x: s * size * 0.44,
          y: t * size * 0.44,
        });
      }
  };
  const [big, small] = SLICK_CRATES;
  crate(big!.x, 0, big!.z, 0.85, 0.2);
  crate(big!.x + 0.05, 0.85, big!.z - 0.02, 0.6, -0.25);
  crate(small!.x, 0, small!.z, 0.7, -0.3);
}

/** The gun stand: a counter under an awning, with what's for sale on the board behind it. */
function addGunStand(g: THREE.Group): void {
  const s = new THREE.Group();
  s.position.set(GUN_STAND.x, 0, GUN_STAND.z);
  s.rotation.y = -Math.PI / 2; // facing the yard
  g.add(s);
  const dark = toon('#2a1f3d');
  addMesh(s, new THREE.BoxGeometry(4.2, 1.05, 0.8), toon('#9a6a3a'), { y: 0.525, z: 0.35 });
  addMesh(s, new THREE.BoxGeometry(4.5, 0.1, 1), toon('#c48a4a'), { y: 1.1, z: 0.35 });
  addMesh(s, new THREE.BoxGeometry(4.4, 3, 0.15), toon('#6b4426'), { y: 1.5, z: -0.8 });
  for (const x of [-2.15, 2.15])
    addMesh(s, new THREE.BoxGeometry(0.15, 3.1, 0.15), dark, { x, y: 1.55, z: 0.75 });
  const awning = addMesh(s, new THREE.BoxGeometry(4.8, 0.12, 2.1), toon('#e8414b'), { y: 3.2 });
  awning.rotation.x = 0.12;
  [buildShotgun(), buildSmg(), buildPistol().group].forEach((gun, i) => {
    gun.traverse((o) => (o.renderOrder = 0));
    gun.scale.setScalar(2.6);
    gun.position.set([-0.7, -0.9, 1.1][i]!, [2.3, 1.65, 1.9][i]!, -0.66);
    gun.rotation.y = Math.PI / 2;
    s.add(gun);
  });
  const sign = canvasTexture(512, 96, (c, cw, ch) => {
    c.fillStyle = '#ffd84d';
    c.fillRect(0, 0, cw, ch);
    c.fillStyle = '#2a1f3d';
    c.font = `900 60px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('THE GUN STAND', cw / 2, ch / 2 + 4);
  });
  const board = noOutline(toon('#ffffff', { map: sign }));
  addMesh(s, new THREE.PlaneGeometry(4, 0.75), board, { y: 3.75, z: 0.95 }).castShadow = false;
  addMesh(s, new THREE.BoxGeometry(4.15, 0.9, 0.1), dark, { y: 3.75, z: 0.88 });
}

/**
 * Chip Range: a gravel yard behind a long wooden counter (the firing line), split into
 * lanes by low partitions with a number over each; a grassy range out front with distance
 * boards, and a high earth berm at the back to stop the shots. A fence round it, open to
 * Oak Street at the gate under the big sign.
 */
function addRange(g: THREE.Group): void {
  const { minX, maxX, minZ, maxZ } = RANGE_LOT;
  const cx = (minX + maxX) / 2;
  const w = maxX - minX;
  const ground = (color: string, z0: number, z1: number, y: number) => {
    const m = addMesh(g, new THREE.PlaneGeometry(w, z1 - z0), noOutline(toon(color)), {
      x: cx,
      y,
      z: (z0 + z1) / 2,
    });
    m.rotation.x = -Math.PI / 2;
    m.castShadow = false;
  };
  ground('#3f7a46', minZ, RANGE_LINE_Z, 0.004); // the range: mown grass
  ground('#a89a86', RANGE_LINE_Z, maxZ, 0.004); // the yard: gravel
  // Lane stripes down the range.
  for (const lane of RANGE_LANES)
    for (const side of [-1, 1]) {
      const m = addMesh(
        g,
        new THREE.PlaneGeometry(0.12, RANGE_LINE_Z - minZ - 6),
        noOutline(toon('#e9e2cf')),
        {
          x: lane.x + (side * RANGE_LANE_WIDTH) / 2,
          y: 0.008,
          z: (RANGE_LINE_Z + minZ + 6) / 2,
        },
      );
      m.rotation.x = -Math.PI / 2;
    }
  addBerm(g, minX + 0.6, maxX - 0.6, minZ + 0.5, minZ + 6.6);
  // The counter: one long bench along the firing line.
  const wood = toon('#9a6a3a');
  addMesh(g, new THREE.BoxGeometry(w - 4, 1.05, 0.7), wood, { x: cx, y: 0.525, z: RANGE_LINE_Z });
  addMesh(g, new THREE.BoxGeometry(w - 3.6, 0.1, 0.9), toon('#c48a4a'), {
    x: cx,
    y: 1.1,
    z: RANGE_LINE_Z,
  });
  // Partitions between lanes, and a number board over each.
  const panel = toon('#3a5bd9');
  for (let i = 0; i <= RANGE_LANES.length; i++) {
    const x = RANGE_LANES[0]!.x - RANGE_LANE_WIDTH / 2 + i * RANGE_LANE_WIDTH;
    addMesh(g, new THREE.BoxGeometry(0.15, 2.4, 2.4), panel, { x, y: 1.2, z: RANGE_LINE_Z + 1 });
  }
  for (const lane of RANGE_LANES) {
    const tag = canvasTexture(128, 128, (c, cw, ch) => {
      c.fillStyle = '#ffd84d';
      c.fillRect(0, 0, cw, ch);
      c.fillStyle = '#2a1f3d';
      c.font = `900 96px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(lane.lane + 1), cw / 2, ch / 2 + 6);
    });
    // High over the counter, facing the yard: out of the way of the shooter's view downrange.
    addMesh(g, new THREE.PlaneGeometry(0.9, 0.9), noOutline(toon('#ffffff', { map: tag })), {
      x: lane.x,
      y: 3.5,
      z: RANGE_LINE_Z + 0.4,
    }).castShadow = false;
    addMesh(g, new THREE.BoxGeometry(1.05, 1.05, 0.1), toon('#2a1f3d'), {
      x: lane.x,
      y: 3.5,
      z: RANGE_LINE_Z + 0.33,
    });
  }
  // The beam the lane numbers hang from, on a post at each end of the line.
  const beam = toon('#2a1f3d');
  addMesh(g, new THREE.BoxGeometry(w - 3, 0.2, 0.2), beam, {
    x: cx,
    y: 4.15,
    z: RANGE_LINE_Z + 0.33,
  });
  for (const x of [minX + 1.6, maxX - 1.6])
    addMesh(g, new THREE.BoxGeometry(0.25, 4.25, 0.25), beam, {
      x,
      y: 2.12,
      z: RANGE_LINE_Z + 0.33,
    });
  // Distance boards down the left side of the range.
  for (const d of RANGE_DISTANCES) {
    const tex = canvasTexture(128, 64, (c, cw, ch) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, cw, ch);
      c.fillStyle = '#e8414b';
      c.font = `900 40px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(`${d} m`, cw / 2, ch / 2 + 2);
    });
    addMesh(g, new THREE.PlaneGeometry(1.6, 0.8), noOutline(toon('#ffffff', { map: tex })), {
      x: minX + 3.2,
      y: 1.4,
      z: RANGE_LINE_Z - d,
    }).castShadow = false;
    addMesh(g, new THREE.BoxGeometry(0.1, 1.1, 0.1), toon('#2a1f3d'), {
      x: minX + 3.2,
      y: 0.55,
      z: RANGE_LINE_Z - d - 0.05,
    });
  }
  addGunStand(g);
  addSlicksCorner(g);
  // The fence: chain-link round three sides, and the front either side of the gate.
  const post = toon('#8c93a3');
  const net = noOutline(
    toon('#aab2c2', { transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
  );
  const H = 2.6;
  const run = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    const rotY = Math.atan2(bx - ax, bz - az) - Math.PI / 2;
    const n = Math.max(1, Math.round(len / 4));
    for (let i = 0; i <= n; i++)
      addMesh(g, new THREE.CylinderGeometry(0.07, 0.07, H, 6), post, {
        x: ax + ((bx - ax) * i) / n,
        y: H / 2,
        z: az + ((bz - az) * i) / n,
      });
    const mesh = addMesh(g, new THREE.PlaneGeometry(len, H - 0.1), net, {
      x: (ax + bx) / 2,
      y: H / 2,
      z: (az + bz) / 2,
    });
    mesh.rotation.y = rotY;
    mesh.castShadow = false;
  };
  run(minX, minZ, maxX, minZ);
  run(minX, minZ, minX, maxZ);
  run(maxX, minZ, maxX, maxZ);
  run(minX, maxZ, RANGE_GATE.minX, maxZ);
  run(RANGE_GATE.maxX, maxZ, maxX, maxZ);
  // The sign, on an arch over the gate.
  const gx = (RANGE_GATE.minX + RANGE_GATE.maxX) / 2;
  for (const x of [RANGE_GATE.minX, RANGE_GATE.maxX])
    addMesh(g, new THREE.BoxGeometry(0.35, 4.6, 0.35), toon('#2a1f3d'), { x, y: 2.3, z: maxZ });
  const sign = canvasTexture(768, 160, (c, cw, ch) => {
    c.fillStyle = '#e8414b';
    c.fillRect(0, 0, cw, ch);
    c.strokeStyle = '#ffd84d';
    c.lineWidth = 12;
    c.strokeRect(6, 6, cw - 12, ch - 12);
    c.fillStyle = '#ffffff';
    c.font = `900 84px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('🎯 CHIP RANGE', cw / 2, ch / 2 + 4);
  });
  const mat = noOutline(toon('#ffffff', { map: sign }));
  addMesh(g, new THREE.PlaneGeometry(8.6, 1.8), mat, { x: gx, y: 5.2, z: maxZ + 0.05 }).castShadow =
    false;
  const back = addMesh(g, new THREE.PlaneGeometry(8.6, 1.8), mat, {
    x: gx,
    y: 5.2,
    z: maxZ - 0.05,
  });
  back.rotation.y = Math.PI;
  back.castShadow = false;
}

// ------------------------------------------------------------------ the post office

/**
 * The post office: a brick block with a white cornice, a big sign and a flag, a paved
 * forecourt with a blue mailbox and its job board, and the truck bay down the east side.
 */
function addPostOffice(g: THREE.Group): void {
  const { minX, maxX, minZ, maxZ } = POST_OFFICE;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const height = 6;
  addMesh(g, new THREE.BoxGeometry(width, height, depth), toon('#b5523b'), {
    x: cx,
    y: height / 2,
    z: cz,
  }).userData.blocker = true;
  const white = toon('#f3f0ff');
  addMesh(g, new THREE.BoxGeometry(width + 0.6, 0.6, depth + 0.6), white, {
    x: cx,
    y: height + 0.3,
    z: cz,
  });
  // Paving: the forecourt and the bay, with white lines either side of the bay.
  const paving = noOutline(toon('#a9a4bd'));
  for (const r of [POST_OFFICE_YARD, POST_OFFICE_BAY])
    flat(
      g,
      r.maxX - r.minX,
      r.maxZ - r.minZ,
      paving,
      (r.minX + r.maxX) / 2,
      (r.minZ + r.maxZ) / 2,
      0.025,
    );
  for (const x of [POST_OFFICE_BAY.minX + 0.2, POST_OFFICE_BAY.maxX - 0.2])
    flat(g, 0.18, 9, noOutline(white), x, POST_OFFICE_BAY.minZ + 5, 0.035);
  // The front: steps up to double doors, windows either side, and the sign over them.
  const front = maxZ + 0.02;
  const dark = finish(toon('#2a1838'), 'hidden');
  const step = finish(toon('#f3f0ff'), 'hidden');
  const blue = finish(toon('#3a5bd9'), 'hidden');
  addMesh(g, new THREE.BoxGeometry(3, 0.2, 1.2), step, { x: cx, y: 0.1, z: maxZ + 0.6 });
  addMesh(g, new THREE.BoxGeometry(2.4, 3, 0.1), blue, { x: cx, y: 1.6, z: front });
  addMesh(g, new THREE.BoxGeometry(0.06, 3, 0.12), dark, { x: cx, y: 1.6, z: front + 0.01 });
  const glass = noOutline(finish(toon('#bfeeff'), 'hidden'));
  for (const dx of [-4.5, 4.5]) {
    addMesh(g, new THREE.BoxGeometry(2.6, 2, 0.1), glass, { x: cx + dx, y: 2.4, z: front });
    addMesh(g, new THREE.BoxGeometry(2.9, 0.2, 0.25), step, {
      x: cx + dx,
      y: 1.35,
      z: front + 0.05,
    });
  }
  const sign = canvasTexture(768, 128, (c, w, h) => {
    c.fillStyle = '#1e3a8a';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = PALETTE.gold;
    c.lineWidth = 8;
    c.strokeRect(6, 6, w - 12, h - 12);
    c.fillStyle = '#ffffff';
    c.font = `900 64px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('📮 POST OFFICE', w / 2, h / 2 + 4);
  });
  addMesh(g, new THREE.PlaneGeometry(9, 1.5), noOutline(toon('#ffffff', { map: sign })), {
    x: cx,
    y: 4.4,
    z: front + 0.03,
  }).castShadow = false;
  // A flagpole at the corner, flying blue and red.
  const poleX = maxX - 0.8;
  addMesh(g, new THREE.CylinderGeometry(0.08, 0.08, 9, 8), white, {
    x: poleX,
    y: 4.5,
    z: maxZ + 1.4,
  });
  addMesh(g, new THREE.BoxGeometry(0.04, 0.6, 1.6), blue, {
    x: poleX,
    y: 8.4,
    z: maxZ + 2.2,
  });
  addMesh(g, new THREE.BoxGeometry(0.04, 0.4, 1.6), finish(toon('#e8414b'), 'hidden'), {
    x: poleX,
    y: 7.9,
    z: maxZ + 2.2,
  });
  // A blue drop box by the steps.
  addMesh(g, new THREE.BoxGeometry(0.9, 1.1, 0.8), blue, { x: cx + 2.6, y: 0.65, z: maxZ + 1.4 });
  addMesh(g, new THREE.CylinderGeometry(0.45, 0.45, 0.8, 12, 1, false, 0, Math.PI), blue, {
    x: cx + 2.6,
    y: 1.2,
    z: maxZ + 1.4,
  }).rotation.set(Math.PI / 2, 0, Math.PI / 2);
  addJobBoard(g, POST_BOARD, [
    { color: '#c8f0ff', lines: ['MAIL', 'CARRIERS', 'WANTED 📬'] },
    { color: '#ffe0e6', lines: ['YOUR TRUCK', 'IS IN', 'THE BAY 🚚'] },
  ]);
}

/** A flat, unlit-by-shadow plane lying on the ground. */
function flat(
  g: THREE.Group,
  w: number,
  d: number,
  material: THREE.Material,
  x: number,
  z: number,
  y: number,
): THREE.Mesh {
  const m = addMesh(g, new THREE.PlaneGeometry(w, d), material, { x, y, z });
  m.rotation.x = -Math.PI / 2;
  m.castShadow = false;
  return m;
}

const sidewalkTexture = (repeat: [number, number]) =>
  canvasTexture(
    64,
    64,
    (c, w, h) => {
      c.fillStyle = '#7d7896';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#69647f';
      c.lineWidth = 3;
      c.strokeRect(0, 0, w, h);
    },
    repeat,
  );

// ------------------------------------------------------------------ side streets

const LANE_HALF = LANE_ROAD / 2 + LANE_SIDEWALK;

/** A flat strip lying along a street: `along` from a to b, `across` from its center line. */
function strip(
  g: THREE.Group,
  street: SideStreet,
  a: number,
  b: number,
  across: number,
  width: number,
  material: THREE.Material,
  y: number,
): THREE.Mesh {
  const at = streetPoint(street, (a + b) / 2, across);
  const m = flat(g, width, b - a, material, at.x, at.z, y);
  // Planes are laid along z; turn the ones on an east–west street.
  if (street.along === 'x') m.rotation.z = Math.PI / 2;
  return m;
}

/** The streets that run into this one: where its curb is cut for them, and on which side. */
function junctionsOn(street: SideStreet): Array<{ at: number; side: 1 | -1 }> {
  return SIDE_STREETS.filter((t) => t.along !== street.along).flatMap((t) => {
    const ends = [...(t.joins.from ? [t.from] : []), ...(t.joins.to ? [t.to] : [])];
    return ends
      .filter((end) => Math.abs(Math.abs(end - street.at) - LANE_ROAD / 2) < 0.01)
      .filter(() => t.at >= street.from && t.at <= street.to)
      .map((end) => ({ at: t.at, side: (end > street.at ? 1 : -1) as 1 | -1 }));
  });
}

function addSideStreet(g: THREE.Group, street: SideStreet): void {
  const length = street.to - street.from;
  const asphalt = canvasTexture(
    128,
    256,
    (c, w, h) => {
      c.fillStyle = '#2e2a3a';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffd84d';
      c.fillRect(w / 2 - 3, 0, 6, h * 0.55);
      c.fillStyle = '#d8d4e6';
      c.fillRect(6, 0, 4, h);
      c.fillRect(w - 10, 0, 4, h);
    },
    [1, length / 8],
  );
  strip(
    g,
    street,
    street.from,
    street.to,
    0,
    LANE_ROAD,
    noOutline(finish(toon('#ffffff', { map: asphalt }), 'linedRoad')),
    0.006,
  );

  // The sidewalks stop at the sidewalk of a street they run into. (Maple Lane's
  // start where Main Street's wide far sidewalk does.)
  const fromMain = street.along === 'z' && street.from === ROAD.maxZ;
  const start = street.joins.from
    ? fromMain
      ? STREET.maxZ - 0.2
      : street.from + LANE_SIDEWALK
    : street.from;
  const end = street.joins.to ? street.to - LANE_SIDEWALK : street.to;
  const curb = toon('#b9b4cc');
  const cuts = junctionsOn(street);
  for (const side of [-1, 1] as const) {
    // The sidewalk and its curb, both cut where another street runs in (that street's road
    // fills the gap: laid over one another, the two would flicker).
    const gaps = cuts
      .filter((c) => c.side === side)
      .map((c) => [c.at - LANE_ROAD / 2, c.at + LANE_ROAD / 2] as const);
    let from = start;
    for (const [a, b] of [...gaps, [end, end] as const].sort((p, q) => p[0] - q[0])) {
      if (a > from) {
        strip(
          g,
          street,
          from,
          a,
          side * (LANE_ROAD / 2 + LANE_SIDEWALK / 2),
          LANE_SIDEWALK,
          noOutline(
            finish(
              toon('#ffffff', { map: sidewalkTexture([LANE_SIDEWALK / 2, (a - from) / 2]) }),
              'sidewalk',
            ),
          ),
          0.005,
        );
        const at = streetPoint(street, (from + a) / 2, side * (LANE_ROAD / 2));
        const long = a - from;
        addMesh(
          g,
          street.along === 'z'
            ? new THREE.BoxGeometry(0.3, 0.08, long)
            : new THREE.BoxGeometry(long, 0.08, 0.3),
          curb,
          { ...at, y: 0.04 },
        ).castShadow = false;
      }
      from = Math.max(from, b);
    }
  }
  // A crosswalk across the mouth of this street where it runs into another, in line with
  // that one's sidewalk.
  if (street.joins.from)
    addCrosswalk(
      g,
      street,
      fromMain ? (ROAD.maxZ + STREET.maxZ) / 2 : street.from + LANE_SIDEWALK / 2,
    );
  if (street.joins.to) addCrosswalk(g, street, street.to - LANE_SIDEWALK / 2);

  // The street sign, on the corner where it starts.
  if (street.joins.from) {
    const corner = streetPoint(
      street,
      fromMain ? STREET.maxZ + 0.5 : street.from + LANE_SIDEWALK + 0.5,
      LANE_HALF - 0.5,
    );
    addStreetSign(g, street.name, corner.x, corner.z, street.along === 'z' ? Math.PI / 2 : 0);
  } else {
    // A street with no way in from its start (Oak Street) gets its sign where one joins it.
    const j = cuts[0];
    if (j) {
      const corner = streetPoint(street, j.at + LANE_ROAD / 2 + 0.5, j.side * (LANE_HALF - 0.5));
      addStreetSign(g, street.name, corner.x, corner.z, street.along === 'z' ? Math.PI / 2 : 0);
    }
  }
  // A fence across each end that doesn't run into another street.
  if (!street.joins.from) addStreetEnd(g, street, street.from, -1);
  if (!street.joins.to && !street.openEnd) addStreetEnd(g, street, street.to, 1);
}

/** Zebra stripes across a street's road, at `along`. */
function addCrosswalk(g: THREE.Group, street: SideStreet, along: number): void {
  // Zebra stripes: thin white bars running with the traffic, side by side across the road.
  const paint = noOutline(toon('#f3f0ff'));
  const bars = 8;
  const span = LANE_ROAD - 1.2;
  const long = LANE_SIDEWALK - 0.5;
  // Plain asphalt under it: the center line stops short of a crossing.
  const mid = streetPoint(street, along, 0);
  const patch = flat(
    g,
    LANE_ROAD - 0.9,
    LANE_SIDEWALK + 0.8,
    noOutline(toon('#2e2a3a')),
    mid.x,
    mid.z,
    0.009,
  );
  if (street.along === 'x') patch.rotation.z = Math.PI / 2;
  for (let i = 0; i < bars; i++) {
    const across = -span / 2 + (span * (i + 0.5)) / bars;
    const at = streetPoint(street, along, across);
    const w = (span / bars) * 0.55;
    const bar = addMesh(
      g,
      street.along === 'z'
        ? new THREE.BoxGeometry(w, 0.02, long)
        : new THREE.BoxGeometry(long, 0.02, w),
      paint,
      { ...at, y: 0.012 },
    );
    bar.castShadow = false;
  }
}

function addStreetSign(g: THREE.Group, name: string, x: number, z: number, turn: number): void {
  const sign = canvasTexture(256, 64, (c, w, h) => {
    c.fillStyle = '#2f9a57';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 4;
    c.strokeRect(4, 4, w - 8, h - 8);
    c.font = `900 34px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.fillText(name, w / 2, h / 2 + 2);
  });
  // The post holds the sign up from below: it stops at the sign's bottom edge, so it never
  // shows through the lettering.
  const post = toon('#2a1838');
  addMesh(g, new THREE.CylinderGeometry(0.07, 0.07, 3.15, 8), post, { x, z, y: 1.575 });
  const board = addMesh(g, new THREE.BoxGeometry(2.04, 0.54, 0.05), post, { x, z, y: 3.42 });
  board.rotation.y = turn;
  // Two faces back to back on the board, so it reads the right way round from either side.
  // Clear of the board's faces (5 mm flickered from down the street), and pulled toward
  // the camera in the depth test as well.
  const material = noOutline(
    toon('#ffffff', {
      map: sign,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  for (const back of [0, Math.PI]) {
    const plate = addMesh(g, new THREE.PlaneGeometry(2, 0.5), material, {
      x: x + Math.sin(turn + back) * 0.045,
      z: z + Math.cos(turn + back) * 0.045,
      y: 3.42,
    });
    plate.rotation.y = turn + back;
  }
}

/** A white fence across the end of a street (`dir`: which way is past the end). */
function addStreetEnd(g: THREE.Group, street: SideStreet, along: number, dir: 1 | -1): void {
  const white = toon('#f3f0ff');
  const width = LANE_HALF * 2;
  const z = along + dir * 0.3;
  for (let px = -width / 2; px <= width / 2 + 0.01; px += 1)
    addMesh(g, new THREE.BoxGeometry(0.14, 1.1, 0.14), white, {
      ...streetPoint(street, z, px),
      y: 0.55,
    });
  for (const y of [0.4, 0.85])
    addMesh(
      g,
      street.along === 'z'
        ? new THREE.BoxGeometry(width, 0.1, 0.08)
        : new THREE.BoxGeometry(0.08, 0.1, width),
      white,
      { ...streetPoint(street, z, 0), y },
    );
}

/** A cartoon house facing its street: a painted box, a roof, a door, windows and a path. */
/**
 * A house's garage: a roll-up door in one end of the front and a driveway across the yard.
 * With a car home, the door's up and the car sits nose-out.
 */
function addGarage(h: THREE.Group, house: House, front: number, gz: number): void {
  const doorH = 2.6;
  flat(h, HOUSE_YARD, GARAGE_WIDTH, noOutline(toon('#a29eb4')), front + HOUSE_YARD / 2, gz, 0.012);
  if (house.parked === 'garage') {
    const dark = addMesh(
      h,
      new THREE.PlaneGeometry(GARAGE_WIDTH, doorH),
      noOutline(toon('#241c30')),
      {
        x: front + 0.03,
        y: doorH / 2,
        z: gz,
      },
    );
    dark.rotation.y = Math.PI / 2;
    const i = Number(house.id.replace('house-', ''));
    const car = buildDisplayCar(
      (['sedan', 'bubble', 'roadster', 'pickup'] as const)[i % 4]!,
      ['#4b8bff', '#e8414b', '#ffc83d', '#7be08a', '#b07be0'][i % 5]!,
    );
    car.position.set(front - 0.5, 0, gz); // creeping out onto the drive
    car.rotation.y = Math.PI / 2;
    h.add(car);
  } else {
    const door = addMesh(h, new THREE.PlaneGeometry(GARAGE_WIDTH, doorH), toon('#f3f0ff'), {
      x: front + 0.03,
      y: doorH / 2,
      z: gz,
    });
    door.rotation.y = Math.PI / 2;
    // The panels' seams.
    for (let y = 0.65; y < doorH; y += 0.65)
      addMesh(h, new THREE.BoxGeometry(0.04, 0.05, GARAGE_WIDTH), toon('#c9c4dc'), {
        x: front + 0.05,
        y,
        z: gz,
      }).castShadow = false;
  }
  // The trim round the door.
  const trim = toon(house.roof);
  for (const s of [-1, 1])
    addMesh(h, new THREE.BoxGeometry(0.12, doorH + 0.1, 0.15), trim, {
      x: front + 0.04,
      y: doorH / 2,
      z: gz + s * (GARAGE_WIDTH / 2 + 0.05),
    }).castShadow = false;
  addMesh(h, new THREE.BoxGeometry(0.12, 0.15, GARAGE_WIDTH + 0.3), trim, {
    x: front + 0.04,
    y: doorH + 0.05,
    z: gz,
  }).castShadow = false;
}

function addHouse(g: THREE.Group, house: House): void {
  const width = HOUSE_WIDTH; // along the street
  const depth = HOUSE_DEPTH; // away from it
  const height = 4.6;
  // Most are clapboard, some brick or stucco (the cartoon look paints them all flat).
  const walls = (['siding', 'brick', 'siding', 'stucco'] as const)[
    Number(house.id.replace('house-', '')) % 4
  ]!;
  const h = new THREE.Group();
  h.position.set(house.x, 0, house.z);
  // Built facing +x (rotY π/2), then turned to face the street.
  h.rotation.y = house.rotY - Math.PI / 2;
  // Which end of the front the garage is at, in the house's own frame (z along the street).
  const turn = h.rotation.y;
  const gz =
    Math.sign(
      (house.garage.door.x - house.x) * Math.sin(turn) +
        (house.garage.door.z - house.z) * Math.cos(turn),
    ) * GARAGE_OFFSET;
  const onGarageSide = (z: number) => Math.sign(z) === Math.sign(gz);
  addMesh(h, new THREE.BoxGeometry(depth, height, width), finish(toon(house.color), walls), {
    y: height / 2,
  }).userData.blocker = true;
  // A gable roof: a triangular prism along z.
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-depth / 2 - 0.6, 0);
  roofShape.lineTo(depth / 2 + 0.6, 0);
  roofShape.lineTo(0, 2.8);
  roofShape.closePath();
  const roof = addMesh(
    h,
    new THREE.ExtrudeGeometry(roofShape, { depth: width + 0.8, bevelEnabled: false }),
    finish(toon(house.roof), 'roof'),
    { y: height, z: -(width + 0.8) / 2 },
  );
  roof.castShadow = true;
  roof.userData.blocker = true;
  // A chimney.
  addMesh(h, new THREE.BoxGeometry(0.9, 2, 0.9), toon('#8a3b2a'), {
    x: -1.6,
    y: height + 2,
    z: 2.6,
  });
  // The front: door, windows, a step and a little porch light.
  const front = depth / 2 + 0.02;
  const door = addMesh(
    h,
    new THREE.PlaneGeometry(1.5, 2.6),
    noOutline(finish(toon('#5a3420'), 'hidden')),
    {
      x: front,
      y: 1.3,
    },
  );
  door.rotation.y = Math.PI / 2;
  const knob = addMesh(h, new THREE.SphereGeometry(0.08, 8, 6), toon(PALETTE.gold), {
    x: front + 0.04,
    y: 1.3,
    z: 0.5,
  });
  knob.castShadow = false;
  const glow = noOutline(new THREE.MeshBasicMaterial({ color: '#ffe7a0' }));
  // The realistic look has rooms behind its windows, and doors with panels (facades.ts).
  const pane = finish(noOutline(new THREE.MeshBasicMaterial({ color: '#ffe7a0' })), 'hidden');
  for (const wz of [-2.8, 2.8]) {
    if (onGarageSide(wz)) continue;
    const win = addMesh(h, new THREE.PlaneGeometry(1.8, 1.4), pane, {
      x: front + 0.025, // proud of the frame behind it
      y: 2.6,
      z: wz,
    });
    win.rotation.y = Math.PI / 2;
    const frame = addMesh(h, new THREE.BoxGeometry(0.08, 1.6, 2), toon('#ffffff'), {
      x: front - 0.03,
      y: 2.6,
      z: wz,
    });
    frame.castShadow = false;
    // Shutters.
    for (const s of [-1, 1])
      addMesh(h, new THREE.BoxGeometry(0.1, 1.5, 0.45), toon(house.roof), {
        x: front + 0.03,
        y: 2.6,
        z: wz + s * 1.2,
      }).castShadow = false;
  }
  addMesh(h, new THREE.BoxGeometry(1.2, 0.2, 2.2), toon('#b9b4cc'), { x: front + 0.6, y: 0.1 });
  addMesh(h, new THREE.SphereGeometry(0.16, 10, 8), glow, { x: front + 0.15, y: 2.9, z: -1.1 });
  // A path from the door to the sidewalk, and a mailbox by it.
  const pathLength = HOUSE_YARD;
  flat(h, pathLength, 1.4, noOutline(toon('#b9b4cc')), front + pathLength / 2, 0, 0.01);
  const post = toon(PALETTE.woodDark);
  addMesh(h, new THREE.BoxGeometry(0.12, 1.1, 0.12), post, {
    x: front + pathLength - 0.6,
    y: 0.55,
    z: -Math.sign(gz) * 1.4,
  });
  addMesh(h, new THREE.BoxGeometry(0.6, 0.4, 0.35), toon(house.roof), {
    x: front + pathLength - 0.6,
    y: 1.25,
    z: -Math.sign(gz) * 1.4,
  });
  addGarage(h, house, front, gz);
  // A picket fence along the front of the yard, open at the path.
  const white = toon('#f3f0ff');
  const fenceX = front + pathLength - 0.2;
  for (let pz = -width / 2 - 1; pz <= width / 2 + 1.01; pz += 0.7) {
    if (Math.abs(pz) < 1 || Math.abs(pz - gz) < GARAGE_WIDTH / 2 + 0.2) continue;
    addMesh(h, new THREE.BoxGeometry(0.1, 0.8, 0.1), white, { x: fenceX, y: 0.4, z: pz });
  }
  // Bushes either side of the door.
  const leaf = finish(toon('#3fbf6e'), 'hidden');
  for (const bz of [-1.6, 1.6].filter((z) => !onGarageSide(z)))
    plant(
      addMesh(h, new THREE.IcosahedronGeometry(0.55, 0), leaf, { x: front + 0.5, y: 0.4, z: bz }),
      'bush',
      0.4,
    );
  // The house number, above the door.
  const number = canvasTexture(64, 64, (c, w, hh) => {
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(w / 2, hh / 2, w / 2 - 2, 0, Math.PI * 2);
    c.fill();
    c.font = `900 34px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.ink;
    c.fillText(house.id.replace('house-', ''), w / 2, hh / 2 + 2);
  });
  const plate = addMesh(
    h,
    new THREE.PlaneGeometry(0.55, 0.55),
    noOutline(finish(new THREE.MeshBasicMaterial({ map: number, transparent: true }), 'paint')),
    { x: front + 0.01, y: 2.95 },
  );
  plate.rotation.y = Math.PI / 2;
  g.add(h);
}

// ------------------------------------------------------------------ Chip Park

function addPark(g: THREE.Group, layout: AreaLayout): void {
  const w = PARK.maxX - PARK.minX;
  const d = PARK.maxZ - PARK.minZ;
  const cx = (PARK.minX + PARK.maxX) / 2;
  const cz = (PARK.minZ + PARK.maxZ) / 2;
  // Brighter lawn, mowed in stripes.
  const lawn = canvasTexture(
    64,
    64,
    (c, cw, ch) => {
      c.fillStyle = '#2f6b45';
      c.fillRect(0, 0, cw, ch);
      c.fillStyle = '#33744b';
      c.fillRect(0, 0, cw / 2, ch);
    },
    [w / 4, 1],
  );
  flat(g, w, d, noOutline(finish(toon('#ffffff', { map: lawn }), 'grass')), cx, cz, 0.003);
  // Paths: from the gate to the fountain, then round it and out to the pond.
  const path = noOutline(toon('#c9b98f'));
  const gateX = (PARK_GATE.minX + PARK_GATE.maxX) / 2;
  for (const { geometry, y } of parkPaths()) addMesh(g, geometry, path, { y }).castShadow = false;
  // Stones kicked to the edges, half sunk in.
  const random = seeded(12);
  const stones = ['#a39a8b', '#8d8478', '#b8ad9a'].map((c) => finish(toon(c), 'concrete'));
  pathEdges(64, random).forEach(({ x, z }, i) => {
    const r = 0.04 + random() ** 2 * 0.09;
    const stone = addMesh(g, new THREE.IcosahedronGeometry(r, 0), noOutline(stones[i % 3]!), {
      x,
      y: r * 0.25,
      z,
    });
    stone.scale.set(1.3, 0.75, 1);
    stone.rotation.y = random() * 6;
  });

  addFountain(g);
  addPond(g);
  const leaf = finish(toon('#3fbf6e'), 'hidden');
  const dark = finish(toon('#2f9a57'), 'hidden');
  for (const t of PARK_TREES) {
    const trunk = addMesh(
      g,
      new THREE.CylinderGeometry(0.35, 0.45, 2.8, 8),
      finish(toon(PALETTE.woodDark), 'hidden'),
      { x: t.x, y: 1.4, z: t.z },
    );
    plant(trunk, 'tree', 1.4);
    addMesh(g, new THREE.IcosahedronGeometry(2.3, 0), leaf, { x: t.x, y: 4, z: t.z });
    addMesh(g, new THREE.IcosahedronGeometry(1.5, 0), dark, { x: t.x + 0.7, y: 5.4, z: t.z - 0.3 });
  }
  // The heart cut into one of them (the realistic look carves its own tree: see realPlants.ts).
  const trunkAt = (y: number) => 0.45 - (0.1 * y) / 2.8;
  const heart = buildCarving(trunkAt(HEART_SPAN[0]), trunkAt(HEART_SPAN[1]), cartoon('#ffffff'));
  noOutline(heart.material as THREE.Material);
  heart.position.set(HEART_TREE.x, 0, HEART_TREE.z);
  heart.userData.dynamic = true; // (merging would lose how it's laid over the bark)
  g.add(heart);
  for (const seat of layout.seats) if (seat.kind === 'bench') addBenchSeat(g, seat);
  addParkHedges(g);
  addParkSign(g, gateX);
}

/** For what the realistic look has its own of (see landmarks.ts). */
const cartoon = (...a: Parameters<typeof toon>) => finish(toon(...a), 'hidden');

function addFountain(g: THREE.Group): void {
  const stone = cartoon('#d8d4e6');
  const water = noOutline(cartoon('#5fc8ff', { transparent: true, opacity: 0.85 }));
  const { x, z, r } = FOUNTAIN;
  addMesh(g, new THREE.CylinderGeometry(r, r + 0.2, 0.8, 32), stone, { x, y: 0.4, z });
  flat(g, 1, 1, water, x, z, 0.82).geometry = new THREE.CircleGeometry(r - 0.3, 32);
  addMesh(g, new THREE.CylinderGeometry(0.35, 0.5, 2.2, 12), stone, { x, y: 1.6, z });
  addMesh(g, new THREE.CylinderGeometry(1.3, 0.4, 0.4, 20), stone, { x, y: 2.7, z });
  // A jet of water from the top bowl, splashing back down.
  const jet = noOutline(cartoon('#bfeaff', { transparent: true, opacity: 0.7 }));
  addMesh(g, new THREE.CylinderGeometry(0.1, 0.16, 1.4, 10), jet, { x, y: 3.6, z }).castShadow =
    false;
  addMesh(g, new THREE.SphereGeometry(0.32, 12, 8), jet, { x, y: 4.3, z }).castShadow = false;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addMesh(g, new THREE.SphereGeometry(0.14, 8, 6), jet, {
      x: x + Math.sin(a) * 0.9,
      y: 3.1,
      z: z + Math.cos(a) * 0.9,
    }).castShadow = false;
  }
}

function addPond(g: THREE.Group): void {
  const { x, z, r } = POND;
  const rim = new THREE.Mesh(
    new THREE.RingGeometry(r - 0.2, r + 0.5, 40),
    noOutline(cartoon('#9a8f7a')),
  );
  rim.rotation.x = -Math.PI / 2;
  rim.position.set(x, 0.012, z);
  g.add(rim);
  const water = flat(g, 1, 1, noOutline(cartoon('#3a8fd0')), x, z, 0.01);
  water.geometry = new THREE.CircleGeometry(r - 0.2, 40);
  // Lily pads.
  const pad = noOutline(cartoon('#3fbf6e'));
  for (const [dx, dz] of [
    [1.2, 0.8],
    [-1.6, -0.4],
    [0.2, -2],
    [-0.4, 1.9],
  ] as const) {
    const lily = flat(g, 1, 1, pad, x + dx, z + dz, 0.02);
    lily.geometry = new THREE.CircleGeometry(0.45, 12, 0.3, Math.PI * 1.8);
  }
}

/** One seat of a park bench: two seats side by side make a bench. */
function addBenchSeat(g: THREE.Group, seat: { x: number; z: number; rotY: number }): void {
  const b = new THREE.Group();
  b.position.set(seat.x, 0, seat.z);
  b.rotation.y = seat.rotY;
  const wood = cartoon('#b5651d');
  const iron = cartoon('#2a1838');
  addMesh(b, new THREE.BoxGeometry(1.25, 0.1, 0.6), wood, { y: 0.5 });
  addMesh(b, new THREE.BoxGeometry(1.25, 0.5, 0.08), wood, { y: 0.85, z: -0.32 });
  for (const lx of [-0.55, 0.55])
    addMesh(b, new THREE.BoxGeometry(0.08, 0.5, 0.55), iron, { x: lx, y: 0.25 });
  g.add(b);
}

/** Hedges round the park, open at the gate. */
function addParkHedges(g: THREE.Group): void {
  const leaf = finish(toon('#3fbf6e'), 'hidden');
  const dark = finish(toon('#2f9a57'), 'hidden');
  const bush = (x: number, z: number, i: number) =>
    plant(
      addMesh(g, new THREE.IcosahedronGeometry(0.7, 0), i % 2 ? leaf : dark, { x, y: 0.5, z }),
      'bush',
      0.5,
    );
  let i = 0;
  const frontZ = PARK.minZ - 0.9;
  for (let x = PARK.minX - 0.6; x <= PARK.maxX + 0.6; x += 1.3)
    if (x < PARK_GATE.minX - 0.4 || x > PARK_GATE.maxX + 0.4) bush(x, frontZ, i++);
  for (let x = PARK.minX - 0.6; x <= PARK.maxX + 0.6; x += 1.3) bush(x, PARK.maxZ + 0.6, i++);
  for (const x of [PARK.minX - 0.7, PARK.maxX + 0.7])
    for (let z = frontZ; z <= PARK.maxZ + 0.6; z += 1.3) bush(x, z, i++);
}

/** The middle of the sign over the gate: its foot well clear of the tallest hat. */
export const PARK_SIGN_Y = 5.2;
export const PARK_BOARD = 'park-board';
function addParkSign(g: THREE.Group, gateX: number): void {
  const sign = canvasTexture(512, 128, (c, w, h) => {
    c.beginPath();
    c.roundRect(6, 6, w - 12, h - 12, 30);
    c.fillStyle = '#2f9a57';
    c.fill();
    c.lineWidth = 8;
    c.strokeStyle = PALETTE.gold;
    c.stroke();
    c.font = `900 62px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.cream;
    c.fillText('🌳 CHIP PARK', w / 2, h / 2 + 3);
  });
  const wood = toon(PALETTE.woodDark);
  const z = PARK.minZ - 0.9;
  for (const side of [-1, 1])
    addMesh(g, new THREE.BoxGeometry(0.3, PARK_SIGN_Y + 0.4, 0.3), wood, {
      x: gateX + side * ((PARK_GATE.maxX - PARK_GATE.minX) / 2 + 0.3),
      y: (PARK_SIGN_Y + 0.4) / 2,
      z,
    });
  // The board fades out of the camera's way as you go under it (see WallFader), so it's kept
  // apart from what gets merged.
  const board = new THREE.Group();
  board.name = PARK_BOARD;
  board.userData.fadeAbove = true;
  g.add(board);
  // Two faces back to back, so it reads the right way round from the street and the park.
  for (const turn of [Math.PI, 0]) {
    const plate = addMesh(
      board,
      new THREE.PlaneGeometry(PARK_GATE.maxX - PARK_GATE.minX + 0.6, 1.8),
      noOutline(new THREE.MeshBasicMaterial({ map: sign, transparent: true })),
      { x: gateX, y: PARK_SIGN_Y, z: z + (turn ? -0.02 : 0.02) },
    );
    plate.rotation.y = turn;
    plate.userData.dynamic = true;
  }
}
