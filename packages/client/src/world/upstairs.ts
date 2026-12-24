/**
 * The upper floor and the stairs up to it, built from the layout's floors and
 * stairs. An upper floor is a slab (with openings like the stairwell cut out),
 * shorter walls, and railings along the open front and around the openings.
 */
import {
  STOREY_HEIGHT,
  WALL_GAP,
  floorHeight,
  openingsIn,
  type AreaLayout,
  type Balcony,
  type FloorLayout,
  type Rect,
  type Stairs,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { finish } from '../style/finish';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';
import { ceilingMaterial, facadeTexture, loungeWallpaper, wallMaterials } from './wallpaper';

/** Upstairs is a lounge, not a hall: lower walls. */
export const UPPER_WALL_HEIGHT = 6;
const SLAB = 0.4;

/** Split a rectangle into the pieces left after cutting out some holes (holes must touch an edge or not overlap each other). */
export function slabPieces(outer: Rect, holes: readonly Rect[]): Rect[] {
  let pieces: Rect[] = [outer];
  for (const h of holes) {
    const next: Rect[] = [];
    for (const p of pieces) {
      const ix = { minX: Math.max(p.minX, h.minX), maxX: Math.min(p.maxX, h.maxX) };
      const iz = { minZ: Math.max(p.minZ, h.minZ), maxZ: Math.min(p.maxZ, h.maxZ) };
      if (ix.minX >= ix.maxX || iz.minZ >= iz.maxZ) {
        next.push(p);
        continue;
      }
      // Bands above and below the hole, then the parts left and right of it.
      if (p.minZ < iz.minZ) next.push({ ...p, maxZ: iz.minZ });
      if (iz.maxZ < p.maxZ) next.push({ ...p, minZ: iz.maxZ });
      if (p.minX < ix.minX) next.push({ ...iz, minX: p.minX, maxX: ix.minX });
      if (ix.maxX < p.maxX) next.push({ ...iz, minX: ix.maxX, maxX: p.maxX });
    }
    pieces = next;
  }
  return pieces;
}

/**
 * Builds an upper floor into its group (already raised to the floor's height).
 * Returns what blocks the camera: its walls, and its slab (the ceiling below).
 */
export function addUpperFloor(
  g: THREE.Group,
  layout: AreaLayout,
  floor: FloorLayout,
): THREE.Object3D[] {
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const left = minX - WALL_GAP;
  const right = maxX + WALL_GAP;
  const back = minZ - WALL_GAP;
  const front = maxZ + 0.6;
  const W = right - left;
  const D = front - back;
  const cx = (left + right) / 2;
  const cz = (back + front) / 2;

  // The slab: a gold-and-teal VIP carpet on top, with openings cut out.
  const carpet = canvasTexture(
    128,
    128,
    (c, w, h) => {
      c.fillStyle = '#1f6f78';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = PALETTE.gold;
      c.lineWidth = 4;
      c.strokeRect(10, 10, w - 20, h - 20);
      c.fillStyle = PALETTE.goldDeep;
      c.beginPath();
      c.arc(w / 2, h / 2, 9, 0, Math.PI * 2);
      c.fill();
    },
    [W / 2.5, D / 2.5],
  );
  const top = noOutline(finish(toon('#ffffff', { map: carpet }), 'carpet'));
  const edge = toon(PALETTE.woodDark);
  // Holes reach the back wall, so the slab doesn't cover the stairwell behind the bounds.
  const holes = floor.holes.map((h) => ({ ...h, minZ: h.minZ <= minZ ? back : h.minZ }));
  const slabs: THREE.Object3D[] = [];
  for (const p of slabPieces({ minX: left, maxX: right, minZ: back, maxZ: front }, holes)) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const px = (p.minX + p.maxX) / 2;
    const pz = (p.minZ + p.maxZ) / 2;
    // The underside is the ceiling of the floor below.
    const slab = addMesh(
      g,
      new THREE.BoxGeometry(w, SLAB, d),
      [edge, edge, edge, ceilingMaterial(w, d, '#3a2456', '#24163a'), edge, edge],
      { x: px, y: -SLAB / 2 - 0.01, z: pz },
    );
    // The roof already shades the building; the slab shouldn't darken the room below again.
    slab.castShadow = false;
    slab.userData.ceiling = true;
    slabs.push(slab);
    const surface = addMesh(g, new THREE.PlaneGeometry(w, d), top, { x: px, y: 0.005, z: pz });
    surface.rotation.x = -Math.PI / 2;
    // Line the texture up across pieces.
    const uv = surface.geometry.attributes.uv!;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      uv.setXY(i, (p.minX + u * w - left) / W, (front - (p.maxZ - v * d)) / D);
    }
  }

  // Over an opening (not a stairwell), a ceiling only the camera sees: from
  // the floor below, the camera stays in its own room instead of rising
  // through the gap; from up here it's below you, so looking down still works.
  for (const h of openingsIn(layout, floor.level)) {
    const lid = addMesh(
      g,
      new THREE.PlaneGeometry(h.maxX - h.minX, h.maxZ - h.minZ),
      noOutline(new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })),
      { x: (h.minX + h.maxX) / 2, y: -SLAB, z: (h.minZ + h.maxZ) / 2 },
    );
    lid.rotation.x = Math.PI / 2;
    lid.castShadow = false;
    lid.userData.ceiling = true;
    slabs.push(lid);
  }

  // Walls: deep teal with gold stripes.
  const wallMat = noOutline(
    finish(toon('#ffffff', { map: loungeWallpaper([W / 2.4, 2]) }), 'wallpaper'),
  );
  const H = UPPER_WALL_HEIGHT;
  // The building's stucco outside, at the same scale as downstairs.
  const outside = (length: number) =>
    noOutline(
      finish(toon('#ffffff', { map: facadeTexture([length / 6, H / STOREY_HEIGHT]) }), 'stucco'),
    );
  const walls = [
    addMesh(g, new THREE.BoxGeometry(W + 0.5, H, 0.5), wallMaterials(outside(W), wallMat, '+z'), {
      x: cx,
      y: H / 2,
      z: back,
    }),
    // From the back wall's inner face (it covers the corners): starting at its middle, their
    // outer faces would share a plane with its ends, and flicker.
    addMesh(g, new THREE.BoxGeometry(0.5, H, D - 0.25), wallMaterials(outside(D), wallMat, '+x'), {
      x: left,
      y: H / 2,
      z: cz + 0.125,
    }),
    addMesh(g, new THREE.BoxGeometry(0.5, H, D - 0.25), wallMaterials(outside(D), wallMat, '-x'), {
      x: right,
      y: H / 2,
      z: cz + 0.125,
    }),
  ];
  const trim = toon('#163a44');
  // The baseboard sits on the wall's inner face. It must not reach the outer
  // face (or the wall's ends): two faces in the same plane flicker in and out.
  addMesh(g, new THREE.BoxGeometry(W - 0.04, 1, 0.3), trim, { x: cx, y: 0.5, z: back + 0.2 });
  addMesh(g, new THREE.BoxGeometry(0.3, 1, D - 0.04), trim, { x: left + 0.2, y: 0.5, z: cz });
  addMesh(g, new THREE.BoxGeometry(0.3, 1, D - 0.04), trim, { x: right - 0.2, y: 0.5, z: cz });
  const neon = noOutline(new THREE.MeshBasicMaterial({ color: PALETTE.neonGold }));
  addMesh(g, new THREE.BoxGeometry(W, 0.1, 0.1), neon, { x: cx, y: H - 0.5, z: back + 0.35 });
  addMesh(g, new THREE.BoxGeometry(0.1, 0.1, D), neon, { x: left + 0.35, y: H - 0.5, z: cz });
  addMesh(g, new THREE.BoxGeometry(0.1, 0.1, D), neon, { x: right - 0.35, y: H - 0.5, z: cz });

  // Railings: along the open front (with gaps for the balcony doors), and around
  // each opening (except the stairs' top end).
  const doors = floor.balcony?.doors ?? [];
  const gaps = doors.map((d) => [d.x - d.width / 2, d.x + d.width / 2] as const);
  let from = left + 0.3;
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
    railing(g, { x: from, z: maxZ + 0.35 }, { x: a, z: maxZ + 0.35 });
    from = b;
  }
  railing(g, { x: from, z: maxZ + 0.35 }, { x: right - 0.3, z: maxZ + 0.35 });
  if (floor.balcony) addBalcony(g, floor.balcony, front);
  for (const h of floor.holes) {
    const stairs = layout.stairs.find(
      (s) => s.minX === h.minX && s.maxX === h.maxX && s.minZ === h.minZ && s.maxZ === h.maxZ,
    );
    const openEnd = stairs ? topEndEdge(stairs) : null;
    const edges: Array<[string, { x: number; z: number }, { x: number; z: number }]> = [
      ['minZ', { x: h.minX, z: h.minZ }, { x: h.maxX, z: h.minZ }],
      ['maxZ', { x: h.minX, z: h.maxZ }, { x: h.maxX, z: h.maxZ }],
      ['minX', { x: h.minX, z: h.minZ }, { x: h.minX, z: h.maxZ }],
      ['maxX', { x: h.maxX, z: h.minZ }, { x: h.maxX, z: h.maxZ }],
    ];
    for (const [side, a, b] of edges) {
      if (side === openEnd) continue;
      if (side === 'minZ' && h.minZ <= minZ) continue; // against the back wall
      railing(g, a, b);
    }
  }

  // A sign over the landing, so you know where you are.
  const sign = canvasTexture(768, 160, (c, w, h) => {
    c.beginPath();
    c.roundRect(10, 10, w - 20, h - 20, 50);
    c.fillStyle = PALETTE.night;
    c.fill();
    c.lineWidth = 10;
    c.strokeStyle = PALETTE.neonGold;
    c.shadowColor = PALETTE.neonGold;
    c.shadowBlur = 24;
    c.stroke();
    // Shrink the text until it fits inside the frame.
    const text = floor.name.toUpperCase();
    let size = 78;
    do c.font = `900 ${size--}px ${FONT}`;
    while (c.measureText(text).width > w - 90 && size > 20);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.cream;
    c.fillText(text, w / 2, h / 2 + 4);
  });
  addMesh(
    g,
    new THREE.PlaneGeometry(9, 1.9),
    noOutline(new THREE.MeshBasicMaterial({ map: sign, transparent: true })),
    { x: 12, y: H - 1.8, z: back + 0.3 },
  ).castShadow = false;
  return [...walls, ...slabs];
}

/**
 * The balcony out front: a tiled deck from the slab's edge, through the door
 * gaps in the front wall, out over the sidewalk; a railing round its three open
 * sides, and potted palms at the ends.
 */
function addBalcony(floor: THREE.Group, b: Balcony, slabFront: number): void {
  const g = new THREE.Group();
  g.name = 'balcony';
  floor.add(g);
  const x0 = b.minX - 0.6;
  const x1 = b.maxX + 0.6;
  const z0 = slabFront;
  const z1 = b.maxZ + 0.5;
  const w = x1 - x0;
  const d = z1 - z0;
  const tiles = canvasTexture(
    128,
    128,
    (c, tw, th) => {
      c.fillStyle = '#c9b48a';
      c.fillRect(0, 0, tw, th);
      c.strokeStyle = '#9c845c';
      c.lineWidth = 4;
      c.strokeRect(2, 2, tw - 4, th - 4);
      c.fillStyle = '#b39c70';
      c.fillRect(tw / 2 - 6, th / 2 - 6, 12, 12);
    },
    [w / 1.6, d / 1.6],
  );
  const deck = addMesh(
    g,
    new THREE.BoxGeometry(w, SLAB, d),
    [
      toon(PALETTE.woodDark),
      toon(PALETTE.woodDark),
      noOutline(toon('#ffffff', { map: tiles })),
      toon('#3a2456'),
      toon(PALETTE.woodDark),
      toon(PALETTE.woodDark),
    ],
    { x: (x0 + x1) / 2, y: -SLAB / 2 + 0.01, z: (z0 + z1) / 2 },
  );
  deck.receiveShadow = true;
  // A gold band along the deck's edge, seen from the street.
  addMesh(g, new THREE.BoxGeometry(w + 0.1, 0.18, 0.12), toon(PALETTE.gold), {
    x: (x0 + x1) / 2,
    y: -SLAB + 0.05,
    z: z1 + 0.02,
  });
  const rz = z1 - 0.15;
  railing(g, { x: x0 + 0.15, z: rz }, { x: x1 - 0.15, z: rz });
  railing(g, { x: x0 + 0.15, z: z0 + 0.6 }, { x: x0 + 0.15, z: rz });
  railing(g, { x: x1 - 0.15, z: z0 + 0.6 }, { x: x1 - 0.15, z: rz });
  for (const x of [b.minX + 0.1, b.maxX - 0.1]) {
    const z = (b.minZ + b.maxZ) / 2;
    addMesh(g, new THREE.CylinderGeometry(0.45, 0.35, 0.8, 12), toon(PALETTE.gold), {
      x,
      y: 0.4,
      z,
    });
    addMesh(g, new THREE.CylinderGeometry(0.07, 0.09, 1.6, 6), toon(PALETTE.woodDark), {
      x,
      y: 1.5,
      z,
    });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const leaf = addMesh(g, new THREE.ConeGeometry(0.22, 1.3, 5), toon('#3fbf6e'), {
        x: x + Math.cos(a) * 0.45,
        y: 2.25,
        z: z + Math.sin(a) * 0.45,
      });
      leaf.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2);
    }
  }
}

/** Which edge of the stairwell is the stairs' top end (left open to walk off). */
function topEndEdge(s: Stairs): 'minX' | 'maxX' | 'minZ' | 'maxZ' {
  if (s.axis === 'x') return s.ascends === 1 ? 'maxX' : 'minX';
  return s.ascends === 1 ? 'maxZ' : 'minZ';
}

/** A gold handrail on posts, from a to b. */
function railing(
  g: THREE.Object3D,
  a: { x: number; z: number },
  b: { x: number; z: number },
  y0 = 0,
  y1 = 0,
): void {
  const gold = toon(PALETTE.gold);
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const posts = Math.max(2, Math.round(len / 1.4) + 1);
  for (let i = 0; i < posts; i++) {
    const t = i / (posts - 1);
    addMesh(g, new THREE.CylinderGeometry(0.06, 0.06, 1.1, 8), gold, {
      x: a.x + (b.x - a.x) * t,
      y: y0 + (y1 - y0) * t + 0.55,
      z: a.z + (b.z - a.z) * t,
    });
  }
  const rail = addMesh(
    g,
    new THREE.CylinderGeometry(0.08, 0.08, Math.hypot(len, y1 - y0), 10),
    gold,
    { x: (a.x + b.x) / 2, y: (y0 + y1) / 2 + 1.1, z: (a.z + b.z) / 2 },
  );
  // Lay the cylinder along the rail, tilted to follow the slope.
  const dir = new THREE.Vector3(b.x - a.x, y1 - y0, b.z - a.z).normalize();
  rail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
}

/** A flight of carpeted steps, solid underneath, with a railing on the open side. */
export function addStairs(g: THREE.Group, layout: AreaLayout, s: Stairs): void {
  const rise = floorHeight(layout, s.to) - floorHeight(layout, s.from) || STOREY_HEIGHT;
  const along = s.axis === 'x' ? s.maxX - s.minX : s.maxZ - s.minZ;
  const steps = Math.round(rise / 0.5);
  const run = along / steps;
  const { minZ } = layout.bounds;
  // Steps reach back to the wall when the stairs stand against it.
  const acrossMin =
    s.axis === 'x' && s.minZ <= minZ ? minZ - WALL_GAP : s.axis === 'x' ? s.minZ : s.minX;
  const acrossMax = s.axis === 'x' ? s.maxZ : s.maxX;
  const width = acrossMax - acrossMin;
  const mid = (acrossMin + acrossMax) / 2;
  const tread = noOutline(finish(toon(PALETTE.velvet), 'carpet'));
  const riser = toon(PALETTE.woodDark);
  const nosing = toon(PALETTE.gold);
  for (let i = 0; i < steps; i++) {
    const top = (rise * (i + 1)) / steps;
    // Distance along the stairs from the bottom end to this step's center.
    const d = run * (i + 0.5);
    const a =
      s.ascends === 1
        ? (s.axis === 'x' ? s.minX : s.minZ) + d
        : (s.axis === 'x' ? s.maxX : s.maxZ) - d;
    const [x, z, w, dd] = s.axis === 'x' ? [a, mid, run, width] : [mid, a, width, run];
    addMesh(g, new THREE.BoxGeometry(w, top - 0.08, dd), riser, { x, y: (top - 0.08) / 2, z });
    addMesh(g, new THREE.BoxGeometry(w, 0.08, dd), tread, { x, y: top - 0.04, z });
    const [nx, nz] =
      s.axis === 'x' ? [x - (run / 2) * s.ascends, z] : [x, z - (run / 2) * s.ascends];
    addMesh(
      g,
      new THREE.BoxGeometry(s.axis === 'x' ? 0.06 : width, 0.06, s.axis === 'x' ? width : 0.06),
      nosing,
      { x: nx, y: top, z: nz },
    );
  }
  // Railing up the open side, following the slope.
  const [lo, hi] = s.axis === 'x' ? [s.minX, s.maxX] : [s.minZ, s.maxZ];
  const [y0, y1] = s.ascends === 1 ? [0, rise] : [rise, 0];
  if (s.axis === 'x') railing(g, { x: lo, z: s.maxZ }, { x: hi, z: s.maxZ }, y0, y1);
  else railing(g, { x: s.maxX, z: lo }, { x: s.maxX, z: hi }, y0, y1);
}
