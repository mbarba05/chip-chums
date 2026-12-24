/**
 * Chip Downs' grandstand and everything that dresses the track up: the finish gantry, the
 * sponsors' boards, the pond and flowers in the infield, floodlights and trees. Built of
 * merged pieces (style/kit.ts), the same in both looks.
 */
import {
  DOWNS_BARN,
  DOWNS_BOARD,
  DOWNS_FLOODLIGHTS,
  DOWNS_LAP,
  DOWNS_POLES,
  DOWNS_POND,
  DOWNS_RAILS,
  DOWNS_STAND,
  DOWNS_TRACK,
  DOWNS_TREES,
  STAND_RISE,
  STAND_RUN,
  STAND_SEATS,
  downsPoint,
  standRow,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { finish, plant } from '../style/finish';
import { Kit, plainStuffs, seeded } from '../style/kit';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';

const NORTH = DOWNS_TRACK.z + DOWNS_TRACK.radius;
const SOUTH = DOWNS_TRACK.z - DOWNS_TRACK.radius;
const IRON = '#f1ede4';
const GREEN = '#1f5f3f';
const GOLD = '#e2ab45';

let stuffs: ReturnType<typeof plainStuffs> | null = null;
export const venueStuffs = () => (stuffs ??= plainStuffs());

const board = (map: THREE.Texture) =>
  noOutline(new THREE.MeshStandardMaterial({ map, roughness: 0.7 }));

/** A picture on a flat panel, facing `turn`. */
function panel(
  parent: THREE.Object3D,
  material: THREE.Material,
  [w, h]: [number, number],
  [x, y, z]: [number, number, number],
  turn: number,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  m.position.set(x, y, z);
  m.rotation.y = turn;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/**
 * The grandstand: concrete tiers with a tip-up seat at every place, bunting along the front,
 * and a white iron roof with a scalloped edge, strings of bulbs and twin spires. Returns the
 * roof and back wall, which fade out while they're between the camera and you.
 */
export function buildGrandstand(parent: THREE.Object3D): THREE.Group {
  const s = DOWNS_STAND;
  const length = s.to - s.from;
  const x = (s.from + s.to) / 2;
  const tiers = new Kit();
  for (let row = 0; row < s.rows; row++) {
    const top = (row + 1) * STAND_RISE;
    tiers.box(
      'matte',
      '#b9b3bd',
      [length, top, STAND_RUN],
      [x, top / 2, s.front + (row + 0.5) * STAND_RUN],
    );
    // A painted nosing along each step's edge.
    tiers.box(
      'matte',
      '#efe9da',
      [length + 0.02, 0.05, 0.07],
      [x, top - 0.015, s.front + row * STAND_RUN + 0.025],
    );
  }
  for (const seat of STAND_SEATS) {
    const row = standRow(s, seat.x, seat.z);
    if (row < 0) continue;
    const y = (row + 1) * STAND_RISE;
    const color = row % 2 ? '#2a7a4f' : GREEN;
    tiers.box('goods', color, [0.92, 0.07, 0.44], [seat.x, y + 0.025, seat.z - 0.03], 0.03);
    tiers.box('goods', color, [0.92, 0.28, 0.05], [seat.x, y + 0.2, seat.z + 0.13], 0.03);
    for (const dx of [-0.42, 0.42])
      tiers.box('metal', '#8d8f99', [0.04, 0.27, 0.05], [seat.x + dx, y + 0.14, seat.z + 0.165]);
  }
  // Bunting along the front of the lowest tier.
  const flags = [PALETTE.red, '#f7f2e6', '#2d62c4'];
  const swags = 24;
  for (let i = 0; i < swags; i++) {
    const w = length / swags;
    const swag = new THREE.Shape();
    swag.moveTo(-w / 2, 0);
    swag.absarc(0, 0, w / 2, Math.PI, Math.PI * 2, false);
    for (const [k, r] of [1, 0.68, 0.36].entries()) {
      const g = new THREE.ShapeGeometry(swag, 12)
        .scale(r, r * 0.62, 1)
        .rotateY(Math.PI)
        .translate(s.from + (i + 0.5) * w, STAND_RISE - 0.03, s.front - 0.02 - k * 0.006);
      tiers.add('cloth', g, flags[k]!);
    }
  }
  const ground = new THREE.Group();
  tiers.build(ground, venueStuffs(), false);
  parent.add(ground);

  const cover = new THREE.Group();
  cover.name = 'downs-stand-cover';
  const kit = new Kit();
  const back = s.front + s.rows * STAND_RUN + 0.15;
  const wallH = s.rows * STAND_RISE + 1.1;
  // The back wall, paneled, with a row of arched openings above it.
  kit.box('matte', '#efe8d8', [length + 0.6, wallH, 0.3], [x, wallH / 2, back]);
  kit.box('matte', GREEN, [length + 0.7, 0.9, 0.36], [x, 0.45, back]);
  kit.box('matte', GREEN, [length + 0.8, 0.14, 0.46], [x, wallH + 0.05, back]);
  const roofY = wallH + 3;
  const bays = 6;
  const deep = s.rows * STAND_RUN + 1.6;
  const front = back - deep;
  const eaves = roofY - 0.55;
  for (let i = 0; i <= bays; i++) {
    const px = s.from + (length * i) / bays;
    // The columns stand along the back, and hold the roof up with brackets: nothing in the
    // way of the view.
    kit.post('matte', IRON, [0.1, 0.13, roofY], [px, roofY / 2, back - 0.28], 12);
    kit.post('matte', GOLD, [0.17, 0.17, 0.12], [px, wallH + 0.3, back - 0.28], 12);
    kit.bar('matte', IRON, 0.075, [px, roofY - 0.05, back - 0.2], [px, eaves + 0.02, front + 0.2]);
    kit.bar(
      'matte',
      IRON,
      0.06,
      [px, roofY - 2.2, back - 0.28],
      [px, roofY - 0.32, back - deep * 0.5],
    );
    for (let k = 1; k <= 4; k++) {
      const t = k / 5;
      const z = back - 0.28 - (deep * 0.5 - 0.28) * t;
      kit.bar(
        'matte',
        IRON,
        0.03,
        [px, roofY - 2.2 + 1.88 * t, z],
        [px, roofY - 0.1 - 0.25 * t, z],
      );
    }
    if (i < bays) {
      // An arch between each pair of columns.
      const w = length / bays;
      const arch = new THREE.TorusGeometry(w / 2 - 0.1, 0.05, 8, 28, Math.PI)
        .scale(1, 0.32, 1)
        .translate(px + w / 2, roofY - 1.25, back - 0.28);
      kit.add('matte', arch, IRON);
    }
  }
  // The roof: standing-seam green metal, cream underneath, sloping down to the front.
  const pitch = Math.atan2(roofY - eaves, deep);
  const slope = deep / Math.cos(pitch);
  const tilt = (g: THREE.BufferGeometry, up: number) =>
    g.rotateX(-pitch).translate(x, (roofY + eaves) / 2 + up, back - deep / 2 + 0.1);
  kit.add('matte', tilt(new THREE.BoxGeometry(length + 1.2, 0.1, slope), 0.06), '#f3ecdc');
  kit.add('matte', tilt(new THREE.BoxGeometry(length + 1.3, 0.08, slope + 0.1), 0.15), '#2b6b4c');
  for (let i = 0; i <= 60; i++) {
    const g = new THREE.BoxGeometry(0.05, 0.06, slope + 0.1)
      .rotateX(-pitch)
      .translate(
        s.from - 0.6 + ((length + 1.2) * i) / 60,
        (roofY + eaves) / 2 + 0.21,
        back - deep / 2 + 0.1,
      );
    kit.add('matte', g, '#24593f');
  }
  // The scalloped edge along the front, striped like an awning, and bulbs under it.
  const scallops = Math.round((length + 1.2) / 0.6);
  for (let i = 0; i < scallops; i++) {
    const cx = s.from - 0.6 + 0.3 + i * 0.6;
    const shape = new THREE.Shape();
    shape.moveTo(-0.3, 0.16);
    shape.lineTo(-0.3, -0.12);
    shape.absarc(0, -0.12, 0.3, Math.PI, Math.PI * 2, false);
    shape.lineTo(0.3, 0.16);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: 0.03,
      bevelEnabled: false,
      curveSegments: 8,
    });
    kit.add('matte', g.translate(cx, eaves + 0.02, front + 0.02), i % 2 ? '#f7f2e6' : PALETTE.red);
    if (i % 2)
      kit.add(
        'glow',
        new THREE.SphereGeometry(0.055, 8, 6).translate(cx + 0.3, eaves - 0.2, front + 0.16),
        '#ffd58a',
      );
  }
  // The twin spires, and the clock gable between them.
  for (const dx of [-6, 6]) {
    const sx = x + dx;
    const z = back - 1.6;
    const y = roofY - 0.1;
    kit.box('matte', '#f3ecdc', [1.9, 1.5, 1.9], [sx, y + 0.6, z], 0.04);
    kit.box('matte', GREEN, [2.15, 0.14, 2.15], [sx, y + 1.38, z], 0.03);
    for (const turn of [0, 1, 2, 3]) {
      const a = (turn * Math.PI) / 2;
      kit.add(
        'glow',
        new THREE.CircleGeometry(0.42, 20)
          .rotateY(a)
          .translate(sx + Math.sin(a) * 0.96, y + 0.75, z + Math.cos(a) * 0.96),
        '#c99a50',
      );
      kit.add(
        'matte',
        new THREE.TorusGeometry(0.44, 0.05, 8, 24)
          .rotateY(a)
          .translate(sx + Math.sin(a) * 0.96, y + 0.75, z + Math.cos(a) * 0.96),
        GOLD,
      );
    }
    kit.add(
      'matte',
      new THREE.CylinderGeometry(0.06, 1.32, 4.4, 8)
        .rotateY(Math.PI / 8)
        .translate(sx, y + 3.62, z),
      '#59636b',
    );
    for (let k = 0; k < 4; k++)
      kit.add(
        'matte',
        new THREE.TorusGeometry(1.1 - k * 0.29, 0.03, 6, 8)
          .rotateX(Math.PI / 2)
          .rotateY(Math.PI / 8)
          .translate(sx, y + 1.95 + k * 1.02, z),
        '#6d7780',
      );
    kit.add('metal', new THREE.SphereGeometry(0.13, 14, 10).translate(sx, y + 5.9, z), GOLD);
    kit.post('metal', GOLD, [0.02, 0.03, 0.9], [sx, y + 6.35, z], 8);
    const pennant = new THREE.BufferGeometry();
    pennant.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [0, 0, 0, 0, 0.42, 0, 0.95, 0.21, 0.05, 0, 0.42, 0, 0, 0, 0, 0.95, 0.21, 0.05],
        3,
      ),
    );
    pennant.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(12), 2));
    pennant.computeVertexNormals();
    kit.add('cloth', pennant.translate(sx, y + 6.35, z), PALETTE.red);
  }
  kit.build(cover, venueStuffs(), false);
  const name = canvasTexture(1024, 160, (c, w, h) => {
    c.fillStyle = '#1b4a33';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#f0c766';
    c.lineWidth = 8;
    c.strokeRect(12, 12, w - 24, h - 24);
    c.fillStyle = '#fbf3df';
    c.font = `900 96px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('★  CHIP DOWNS  ★', w / 2, h / 2 + 6);
  });
  // Over the roof between the spires, to the track; and on the back wall, to the casino.
  panel(cover, board(name), [9, 1.4], [x, roofY + 0.75, back - 1.4], Math.PI);
  panel(cover, board(name), [9, 1.4], [x, roofY + 0.75, back - 1.36], 0);
  parent.add(cover);
  // Fades all at once, so its parts need their own materials (nothing else may fade with them).
  const own = new Map<THREE.Material, THREE.Material>();
  cover.traverse((o) => {
    o.userData.dynamic = true;
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.Material;
    if (!own.has(m)) own.set(m, m.clone());
    o.material = own.get(m)!;
  });
  return cover;
}

const SPONSORS: Array<[string, string, string]> = [
  ['ACORN BANK', '#1f6b45', '#ffe9a8'],
  ['MOON DINER', '#23408f', '#ffffff'],
  ['CHIP MOTORS', '#c22f3a', '#ffffff'],
  ['PAW POWER GYM', '#2a1f3d', '#ffc83d'],
  ['CRITTER CUTS', '#138a84', '#ffffff'],
  ['CORNER MART', '#e07a1f', '#ffffff'],
];

/** Everything round the track but the stand. */
export function buildVenue(parent: THREE.Object3D): void {
  const kit = new Kit();
  const random = seeded(77);

  // ---- The finish: a gantry reaching out over the track from the outside rail.
  const fx = DOWNS_TRACK.finishX;
  const post = downsPoint(0, DOWNS_RAILS.outer + 0.3);
  const tip = NORTH - DOWNS_TRACK.width / 2 + 0.3;
  const top = 4.9;
  kit.post('matte', IRON, [0.1, 0.14, top + 0.5], [fx, (top + 0.5) / 2, post.z], 14);
  kit.post('matte', GOLD, [0.2, 0.24, 0.3], [fx, 0.15, post.z], 14);
  kit.add('metal', new THREE.SphereGeometry(0.17, 16, 12).translate(fx, top + 0.6, post.z), GOLD);
  for (const [dx, y] of [
    [-0.14, top],
    [0.14, top],
    [0, top + 0.3],
  ] as const)
    kit.bar('matte', IRON, 0.035, [fx + dx, y, post.z], [fx + dx, y, tip]);
  const bays = 12;
  for (let i = 0; i < bays; i++) {
    const z0 = post.z + ((tip - post.z) * i) / bays;
    const z1 = post.z + ((tip - post.z) * (i + 1)) / bays;
    for (const dx of [-0.14, 0.14])
      kit.bar('matte', IRON, 0.018, [fx + dx, top, z0], [fx, top + 0.3, z1]);
    kit.add(
      'glow',
      new THREE.SphereGeometry(0.05, 8, 6).translate(fx, top + 0.36, (z0 + z1) / 2),
      '#ffd58a',
    );
  }
  kit.bar('matte', IRON, 0.03, [fx, top - 1.1, post.z], [fx, top, post.z - 1.4]);
  const banner = canvasTexture(1024, 128, (c, w, h) => {
    const n = 4;
    const q = h / n;
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#17121c';
    for (let i = 0; i < w / q; i++)
      for (let j = 0; j < n; j++) if ((i + j) % 2) c.fillRect(i * q, j * q, q, q);
    c.fillStyle = PALETTE.red;
    c.fillRect(w * 0.24, 0, w * 0.52, h);
    c.fillStyle = '#ffffff';
    c.font = `900 104px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('FINISH', w / 2, h / 2 + 8);
  });
  for (const side of [-1, 1])
    panel(
      parent,
      board(banner),
      [6.8, 0.85],
      [fx + side * 0.17, top - 0.5, (post.z + tip) / 2 - 0.4],
      (side * Math.PI) / 2,
    );

  // ---- Sponsors' boards: on the infield side of the home straight, and beyond the back one.
  const signs = SPONSORS.map(([text, back, ink]) =>
    board(
      canvasTexture(512, 96, (c, w, h) => {
        c.fillStyle = back;
        c.fillRect(0, 0, w, h);
        c.fillStyle = ink;
        c.fillRect(0, 0, w, 5);
        c.fillRect(0, h - 5, w, 5);
        c.font = `900 58px ${FONT}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(text, w / 2, h / 2 + 5);
      }),
    ),
  );
  const west = DOWNS_TRACK.x - DOWNS_TRACK.halfStraight;
  const east = DOWNS_TRACK.x + DOWNS_TRACK.halfStraight;
  const row = (z: number, from: number, to: number, first: number) => {
    const n = Math.floor((to - from) / 3.3);
    for (let i = 0; i < n; i++) {
      const cx = from + ((i + 0.5) * (to - from)) / n;
      panel(parent, signs[(i + first) % signs.length]!, [3.2, 0.6], [cx, 0.42, z + 0.05], 0);
      kit.box('matte', '#2d2a35', [3.26, 0.66, 0.07], [cx, 0.42, z]);
    }
  };
  const inside = NORTH + DOWNS_RAILS.inner - 0.16;
  row(inside, west, fx - DOWNS_RAILS.gateGap - 0.3, 0);
  row(inside, fx + DOWNS_RAILS.gateGap + 0.3, east, 2);
  row(SOUTH - DOWNS_RAILS.outer - 0.3, west, east, 1);

  // ---- Striped poles marking the quarters of the lap.
  for (const p of DOWNS_POLES) {
    for (let i = 0; i < 6; i++)
      kit.post(
        'matte',
        i % 2 ? '#ffffff' : PALETTE.red,
        [0.07, 0.07, 0.45],
        [p.x, 0.225 + i * 0.45, p.z],
        12,
      );
    kit.add('metal', new THREE.SphereGeometry(0.14, 14, 10).translate(p.x, 2.82, p.z), GOLD);
  }

  // ---- The infield: mown in stripes, a pond with reeds and a fountain, beds of flowers.
  const reach = DOWNS_TRACK.radius + DOWNS_RAILS.inner - 0.35;
  const halfDepth = (px: number) => {
    const past = Math.max(0, Math.abs(px - DOWNS_TRACK.x) - DOWNS_TRACK.halfStraight);
    return Math.sqrt(Math.max(0, reach * reach - past * past));
  };
  const stripe: number[] = [];
  const end = DOWNS_TRACK.halfStraight + reach;
  for (let px = DOWNS_TRACK.x - end, k = 0; px < DOWNS_TRACK.x + end; px += 0.5, k++) {
    if (Math.floor(k / 5) % 2) continue;
    const [a, b] = [halfDepth(px), halfDepth(px + 0.5)];
    const z = DOWNS_TRACK.z;
    const [q0, q1] = [px, px + 0.5];
    stripe.push(q0, 0, z - a, q0, 0, z + a, q1, 0, z + b, q0, 0, z - a, q1, 0, z + b, q1, 0, z - b);
  }
  const mown = new THREE.BufferGeometry();
  mown.setAttribute('position', new THREE.Float32BufferAttribute(stripe, 3));
  mown.computeVertexNormals();
  const stripes = new THREE.Mesh(
    mown,
    noOutline(
      new THREE.MeshStandardMaterial({
        color: '#b9e08a',
        transparent: true,
        opacity: 0.13,
        depthWrite: false,
        roughness: 1,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    ),
  );
  stripes.position.y = 0.016;
  stripes.receiveShadow = true;
  parent.add(stripes);

  const pond = new THREE.Mesh(
    new THREE.CircleGeometry(DOWNS_POND.r - 0.25, 48).rotateX(-Math.PI / 2),
    noOutline(
      new THREE.MeshStandardMaterial({ color: '#2f6f8f', roughness: 0.06, metalness: 0.35 }),
    ),
  );
  pond.position.set(DOWNS_POND.x, 0.05, DOWNS_POND.z);
  pond.receiveShadow = true;
  parent.add(pond);
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const r = DOWNS_POND.r - 0.12 + random() * 0.14;
    const size = 0.2 + random() * 0.14;
    kit.add(
      'matte',
      new THREE.DodecahedronGeometry(size, 0)
        .scale(1.2, 0.65, 1)
        .rotateY(random() * 3)
        .translate(DOWNS_POND.x + Math.cos(a) * r, 0.07, DOWNS_POND.z + Math.sin(a) * r),
      ['#a9a3a0', '#8f8b8c', '#bdb6ae'][i % 3]!,
    );
  }
  for (let i = 0; i < 7; i++) {
    const a = 0.5 + i * 0.93;
    const r = DOWNS_POND.r * (0.3 + 0.4 * random());
    const [lx, lz] = [DOWNS_POND.x + Math.cos(a) * r, DOWNS_POND.z + Math.sin(a) * r];
    kit.add(
      'cloth',
      new THREE.CylinderGeometry(0.26, 0.26, 0.015, 16, 1, false, a, Math.PI * 1.8).translate(
        lx,
        0.065,
        lz,
      ),
      '#4c9a4e',
    );
    if (i % 2)
      kit.add(
        'cloth',
        new THREE.SphereGeometry(0.09, 8, 6).scale(1, 0.8, 1).translate(lx, 0.11, lz),
        '#ffb3d1',
      );
  }
  const petals = ['#ff5d8f', '#ffd447', '#ffffff', '#b57bff', '#ff8a3d'];
  const bed = (cx: number, cz: number, w: number, d: number) => {
    kit.box('matte', '#5a3d2a', [w, 0.12, d], [cx, 0.06, cz], 0.05);
    const n = Math.round(w * d * 16);
    for (let i = 0; i < n; i++) {
      const lx = cx + (random() - 0.5) * (w - 0.2);
      const lz = cz + (random() - 0.5) * (d - 0.15);
      const y = 0.2 + random() * 0.12;
      kit.add(
        'cloth',
        new THREE.IcosahedronGeometry(0.1, 0).scale(1, 0.8, 1).translate(lx, y - 0.08, lz),
        '#3c8a45',
      );
      // In bands of color along the bed.
      const band = Math.floor(((lx - cx) / w + 0.5) * 9);
      kit.add(
        'cloth',
        new THREE.IcosahedronGeometry(0.065, 0).translate(lx, y, lz),
        petals[band % petals.length]!,
      );
    }
  };
  bed(DOWNS_BOARD.x, DOWNS_BOARD.z + 1.1, DOWNS_BOARD.width, 1);
  bed(DOWNS_POND.x, DOWNS_POND.z + DOWNS_POND.r + 0.8, 3.4, 0.6);

  // ---- Floodlights at the corners, and trees all round.
  for (const l of DOWNS_FLOODLIGHTS) {
    kit.post('metal', '#7d8290', [0.09, 0.16, 11], [l.x, 5.5, l.z], 12);
    const to = Math.atan2(DOWNS_TRACK.x - l.x, DOWNS_TRACK.z - l.z);
    const place = (g: THREE.BufferGeometry) => g.rotateX(0.45).rotateY(to).translate(l.x, 11, l.z);
    kit.add('metal', place(new THREE.BoxGeometry(2.4, 1.3, 0.14)), '#50545f');
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 2; j++)
        kit.add(
          'glow',
          place(
            new THREE.CircleGeometry(0.23, 16).translate(-0.86 + i * 0.575, -0.3 + j * 0.6, 0.09),
          ),
          '#fff0cf',
        );
  }
  const leaf = finish(toon('#3fbf6e'), 'hidden');
  const dark = finish(toon('#2f9a57'), 'hidden');
  const bark = finish(toon(PALETTE.woodDark), 'hidden');
  for (const t of DOWNS_TREES) {
    const trunk = addMesh(parent, new THREE.CylinderGeometry(0.3, 0.42, 3.4, 8), bark, {
      ...t,
      y: 1.7,
    });
    plant(trunk, 'tree', 1.7);
    addMesh(parent, new THREE.IcosahedronGeometry(2.3, 0), leaf, { ...t, y: 4.4 });
    addMesh(parent, new THREE.IcosahedronGeometry(1.4, 0), dark, {
      x: t.x + 0.6,
      y: 5.8,
      z: t.z - 0.3,
    });
  }

  // ---- The barn's trimmings: a cupola with a weathervane, lanterns, and hay by the door.
  const b = DOWNS_BARN;
  const bx = (b.minX + b.maxX) / 2;
  const bz = (b.minZ + b.maxZ) / 2;
  kit.box('matte', IRON, [1.3, 1.3, 1.3], [bx, 6.7, bz]);
  kit.add(
    'matte',
    new THREE.ConeGeometry(1.15, 0.9, 4).rotateY(Math.PI / 4).translate(bx, 7.8, bz),
    '#4a3a3a',
  );
  for (const dz of [-0.35, 0, 0.35])
    kit.box('matte', '#7c2228', [1.34, 0.9, 0.18], [bx, 6.75, bz + dz]);
  kit.post('metal', GOLD, [0.02, 0.02, 1], [bx, 8.6, bz], 8);
  // The vane: an arrow, with a running horse over it.
  kit.bar('metal', GOLD, 0.025, [bx, 8.75, bz - 0.7], [bx, 8.75, bz + 0.6]);
  kit.add(
    'metal',
    new THREE.ConeGeometry(0.11, 0.28, 10).rotateX(Math.PI / 2).translate(bx, 8.75, bz + 0.72),
    GOLD,
  );
  kit.box('metal', GOLD, [0.03, 0.26, 0.26], [bx, 8.75, bz - 0.68]);
  const vane = new THREE.Shape();
  for (const [u, v] of [
    [-0.62, 0.42],
    [-0.42, 0.5],
    [-0.05, 0.46],
    [0.18, 0.52],
    [0.36, 0.78],
    [0.42, 0.86],
    [0.46, 0.78],
    [0.64, 0.62],
    [0.6, 0.55],
    [0.44, 0.6],
    [0.34, 0.38],
    [0.6, 0.24],
    [0.72, 0.1],
    [0.5, 0.17],
    [0.24, 0.27],
    [-0.14, 0.27],
    [-0.4, 0.17],
    [-0.66, 0.02],
    [-0.5, 0.2],
    [-0.42, 0.34],
  ] as const)
    vane.lineTo(u, v);
  kit.add(
    'metal',
    new THREE.ExtrudeGeometry(vane, { depth: 0.03, bevelEnabled: false })
      .rotateY(-Math.PI / 2)
      .translate(bx + 0.015, 8.8, bz),
    GOLD,
  );
  for (const dz of [-2.5, 2.5]) {
    kit.box('matte', '#2b2530', [0.3, 0.06, 0.06], [b.maxX + 0.15, 2.75, b.doorZ + dz]);
    kit.box('glow', '#ffcf85', [0.18, 0.26, 0.18], [b.maxX + 0.28, 2.55, b.doorZ + dz], 0.04);
  }
  for (const [dx, y, dz] of [
    [0.7, 0.3, 3.4],
    [0.7, 0.3, 4.6],
    [0.75, 0.88, 4],
    [0.7, 0.3, -3.6],
  ] as const) {
    kit.box('cloth', '#d9b25a', [0.75, 0.56, 1.1], [b.maxX + dx, y, b.doorZ + dz], 0.06);
    for (const k of [-0.3, 0.3])
      kit.box('matte', '#8a5a2a', [0.77, 0.58, 0.03], [b.maxX + dx, y, b.doorZ + dz + k]);
  }
  kit.build(parent, venueStuffs(), true);
}

/** White running rails either side of the dirt: round rails on posts that lean in from outside. */
export function buildRails(
  parent: THREE.Object3D,
  open: (off: number, s: number) => boolean,
): void {
  const kit = new Kit();
  const step = 0.75;
  const n = Math.round(DOWNS_LAP / step);
  for (const off of [DOWNS_RAILS.inner, DOWNS_RAILS.outer]) {
    const away = Math.sign(off) * 0.28;
    for (let i = 0; i < n; i++) {
      const s0 = (i / n) * DOWNS_LAP;
      const s1 = ((i + 1) / n) * DOWNS_LAP;
      if (open(off, s0) || open(off, s1)) continue;
      const a = downsPoint(s0, off);
      const b = downsPoint(s1, off);
      kit.bar('gloss', '#e9e6df', 0.055, [a.x, 1.02, a.z], [b.x, 1.02, b.z]);
      if (i % 3) continue;
      const foot = downsPoint(s0, off + away);
      kit.bar('gloss', '#e0ddd6', 0.035, [foot.x, 0, foot.z], [foot.x, 0.72, foot.z]);
      kit.bar('gloss', '#e0ddd6', 0.035, [foot.x, 0.7, foot.z], [a.x, 1.0, a.z]);
    }
  }
  kit.build(parent, venueStuffs(), true);
}

/** Dirt kicked up behind the field at a gallop: soft puffs that spread and settle. */
export class Dust {
  private readonly room = 260;
  private readonly at = new Float32Array(this.room * 3);
  private readonly look = new Float32Array(this.room * 2);
  private readonly life = new Float32Array(this.room);
  private readonly drift = new Float32Array(this.room * 3);
  private next = 0;
  private readonly geometry = new THREE.BufferGeometry();
  readonly points: THREE.Points;

  constructor() {
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.at, 3));
    this.geometry.setAttribute('look', new THREE.BufferAttribute(this.look, 2));
    const material = noOutline(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { color: { value: new THREE.Color('#c49a72') } },
        vertexShader: /* glsl */ `
          attribute vec2 look;
          varying float vFade;
          void main() {
            vFade = look.y;
            vec4 eye = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = min(220.0, look.x * 700.0 / max(0.5, -eye.z));
            gl_Position = projectionMatrix * eye;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 color;
          varying float vFade;
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            float a = vFade * smoothstep(1.0, 0.15, d);
            if (a < 0.004) discard;
            gl_FragColor = vec4(color, a);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.points = new THREE.Points(this.geometry, material);
    this.points.frustumCulled = false;
    this.points.name = 'downs-dust';
  }

  kick(x: number, z: number, rotY: number): void {
    const i = this.next;
    this.next = (i + 1) % this.room;
    const back = 0.6 + Math.random() * 0.7;
    this.at.set(
      [
        x - Math.sin(rotY) * back + (Math.random() - 0.5) * 0.5,
        0.12,
        z - Math.cos(rotY) * back + (Math.random() - 0.5) * 0.5,
      ],
      i * 3,
    );
    this.drift.set(
      [
        Math.sin(rotY) * 1.2 + (Math.random() - 0.5) * 0.8,
        0.5 + Math.random() * 0.7,
        Math.cos(rotY) * 1.2 + (Math.random() - 0.5) * 0.8,
      ],
      i * 3,
    );
    this.life[i] = 1;
  }

  update(dt: number): void {
    let any = false;
    for (let i = 0; i < this.room; i++) {
      if (this.life[i]! <= 0) continue;
      any = true;
      const left = (this.life[i] = Math.max(0, this.life[i]! - dt / 1.3));
      for (let k = 0; k < 3; k++) {
        this.at[i * 3 + k]! += this.drift[i * 3 + k]! * dt;
        this.drift[i * 3 + k]! *= 1 - Math.min(1, dt * 1.6);
      }
      this.look[i * 2] = 0.5 + (1 - left) * 1.5;
      this.look[i * 2 + 1] = 0.5 * left * Math.min(1, (1 - left) * 8);
    }
    this.points.visible = any;
    if (!any) return;
    this.geometry.getAttribute('position').needsUpdate = true;
    this.geometry.getAttribute('look').needsUpdate = true;
  }
}
