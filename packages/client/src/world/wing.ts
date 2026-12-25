/**
 * Wings: rooms off the main room on the ground floor, like the High Roller
 * Room (on the right) and the Food Court (on the left). Each has its own floor
 * and wallpaper, and joins the main room through a doorway in the main room's
 * side wall (which this module builds too, since the doorways cut through
 * it). From the street, a wing shows the building's stucco and its own roof.
 */
import { WALL_GAP, type AreaLayout, type Wing } from '@chip-chums/shared';
import * as THREE from 'three';
import { finish } from '../style/finish';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';
import { ceilingMaterial, facadeTexture, highRollerWallpaper, wallMaterials } from './wallpaper';

const WALL_HEIGHT = 9.5;
const THICKNESS = 0.5;
/** How thick a wing doorway's gold posts are. */
const DOOR_POST = 0.3;

/** How tall a doorway into a wing is. */
export const DOOR_HEIGHT = 5.4;

const stucco = (length: number) =>
  noOutline(finish(toon('#ffffff', { map: facadeTexture([length / 6, 1]) }), 'stucco'));

const sideOf = (w: Wing) => w.side ?? 1;

/**
 * One of the main room's side walls (side +1 the right, -1 the left):
 * wallpaper on the room side; on the other side, each wing's wallpaper where
 * it borders a wing and stucco elsewhere, with a doorway through to every
 * wing on that side. Returns the wall's pieces, which block the camera.
 */
export function addSideWall(
  root: THREE.Object3D,
  layout: AreaLayout,
  inside: THREE.Material,
  side: 1 | -1,
): THREE.Object3D[] {
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const x = side === 1 ? maxX + WALL_GAP : minX - WALL_GAP;
  const z0 = minZ - WALL_GAP;
  // To the front wall's inner face: that wall runs the building's full width, so ending
  // here leaves no faces of the two in the same plane (they'd flicker at the corner).
  const z1 = maxZ + WALL_GAP - THICKNESS / 2;
  const wings = (layout.wings ?? []).filter((w) => sideOf(w) === side);
  const gaps = wings.map((w) => [w.door.z - w.door.width / 2, w.door.z + w.door.width / 2]);
  const cuts = [
    z0,
    z1,
    ...gaps.flat(),
    ...wings.flatMap((w) => [w.bounds.minZ - WALL_GAP, w.bounds.maxZ + WALL_GAP]),
  ]
    .filter((z) => z >= z0 && z <= z1)
    .sort((a, b) => a - b);
  const wingPaper = new Map(wings.map((w) => [w.id, wingWallpaper(w)]));
  const trim = toon('#24163a');
  const pieces: THREE.Object3D[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [a, b] = [cuts[i]!, cuts[i + 1]!];
    if (b - a < 1e-6) continue;
    const mid = (a + b) / 2;
    const beside = wings.find(
      (w) => mid > w.bounds.minZ - WALL_GAP && mid < w.bounds.maxZ + WALL_GAP,
    );
    const outside = beside ? wingPaper.get(beside.id)! : stucco(b - a);
    const isGap = gaps.some(([g0, g1]) => mid > g0! && mid < g1!);
    const y0 = isGap ? DOOR_HEIGHT : 0;
    pieces.push(
      addMesh(
        root,
        new THREE.BoxGeometry(THICKNESS, WALL_HEIGHT - y0, b - a),
        wallMaterials(outside, inside, side === 1 ? '-x' : '+x'),
        { x, y: (y0 + WALL_HEIGHT) / 2, z: mid },
      ),
    );
    if (!isGap) {
      // Clear of the wall's outer face, and stopping short of the doorway's gold posts (whose
      // faces it would otherwise share, so the two flicker as you walk past).
      const post = DOOR_POST / 2 + 0.03;
      const nearGap = (z: number) =>
        gaps.some(([g0, g1]) => Math.abs(z - g0!) < 1e-6 || Math.abs(z - g1!) < 1e-6);
      const t0 = a + (nearGap(a) ? post : 0.02);
      const t1 = b - (nearGap(b) ? post : 0.02);
      if (t1 > t0)
        addMesh(root, new THREE.BoxGeometry(0.3, 1.6, t1 - t0), trim, {
          x: x - side * 0.2,
          y: 0.8,
          z: (t0 + t1) / 2,
        });
    }
  }
  for (const w of wings) addDoorway(root, x, w);
  return pieces;
}

/** A gold frame, a sign, and (to the High Roller Room) velvet ropes either side of a wing's doorway. */
function addDoorway(root: THREE.Object3D, wallX: number, wing: Wing): void {
  // Toward the main room from the wall.
  const inward = -sideOf(wing);
  const food = wing.theme === 'foodCourt';
  const gold = toon(PALETTE.gold);
  const { z, width } = wing.door;
  for (const side of [-1, 1])
    addMesh(root, new THREE.BoxGeometry(THICKNESS + 0.2, DOOR_HEIGHT, DOOR_POST), gold, {
      x: wallX,
      y: DOOR_HEIGHT / 2,
      z: z + (side * width) / 2,
    });
  // The lintel overhangs the posts a little on every side: matching faces would flicker.
  addMesh(root, new THREE.BoxGeometry(THICKNESS + 0.26, 0.3, width + DOOR_POST + 0.08), gold, {
    x: wallX,
    y: DOOR_HEIGHT,
    z,
  });

  const sign = canvasTexture(768, 160, (c, w, h) => {
    c.beginPath();
    c.roundRect(8, 8, w - 16, h - 16, 40);
    c.fillStyle = food ? '#1f3a2c' : '#2a0f1c';
    c.fill();
    c.lineWidth = 10;
    c.strokeStyle = food ? '#7be08a' : PALETTE.gold;
    c.shadowColor = food ? '#7be08a' : PALETTE.neonGold;
    c.shadowBlur = 24;
    c.stroke();
    c.font = `900 70px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = food ? '#ffe066' : PALETTE.neonGold;
    c.fillText(`★ ${wing.name.toUpperCase()} ★`, w / 2, h / 2 + 4, w - 60);
  });
  const plaque = addMesh(
    root,
    new THREE.PlaneGeometry(5.6, 1.17),
    noOutline(new THREE.MeshBasicMaterial({ map: sign, transparent: true })),
    { x: wallX + inward * (THICKNESS / 2 + 0.05), y: DOOR_HEIGHT + 1.3, z },
  );
  plaque.rotation.y = (inward * Math.PI) / 2;
  plaque.castShadow = false;
  if (food) return; // no velvet ropes: everyone's welcome

  // Brass posts on the main room side, with a red rope from each to the door frame.
  const brass = toon(PALETTE.goldDeep);
  const rope = toon(PALETTE.velvet);
  for (const side of [-1, 1]) {
    const post = new THREE.Vector3(wallX + inward * 1.7, 0, z + side * (width / 2 + 0.6));
    addMesh(root, new THREE.CylinderGeometry(0.28, 0.32, 0.12, 14), brass, {
      x: post.x,
      y: 0.06,
      z: post.z,
    });
    addMesh(root, new THREE.CylinderGeometry(0.06, 0.06, 1.05, 10), brass, {
      x: post.x,
      y: 0.55,
      z: post.z,
    });
    addMesh(root, new THREE.SphereGeometry(0.12, 12, 8), brass, { x: post.x, y: 1.1, z: post.z });
    // The rope sags in a gentle curve to the frame.
    const end = new THREE.Vector3(wallX + inward * (THICKNESS / 2), 0.95, z + (side * width) / 2);
    const start = post.clone().setY(0.95);
    const sag = start.clone().lerp(end, 0.5).setY(0.65);
    const curve = new THREE.QuadraticBezierCurve3(start, sag, end);
    addMesh(root, new THREE.TubeGeometry(curve, 12, 0.05, 6), rope).castShadow = false;
  }
}

/** The inside of a wing's walls. */
function wingWallpaper(wing: Wing): THREE.Material {
  const { minX, maxX } = wing.bounds;
  const repeat: [number, number] = [(maxX - minX) / 2.4, 3];
  if (wing.theme === 'foodCourt') {
    // Cheerful candy stripes over cream.
    const paper = canvasTexture(
      128,
      128,
      (c, w, h) => {
        c.fillStyle = '#fff3dc';
        c.fillRect(0, 0, w, h);
        const colors = ['#ff8fb1', '#ffd66b', '#7be08a', '#6fd3ff'];
        c.globalAlpha = 0.55;
        colors.forEach((color, i) => {
          c.fillStyle = color;
          c.fillRect(i * 32 + 10, 0, 12, h);
        });
        c.globalAlpha = 1;
      },
      repeat,
    );
    return noOutline(finish(toon('#ffffff', { map: paper }), 'wallpaper'));
  }
  return noOutline(finish(toon('#ffffff', { map: highRollerWallpaper(repeat) }), 'wallpaper'));
}

/**
 * Build a wing into the ground floor's group: its floor, its three own walls
 * (the fourth is the main room's), trim and neon. Returns the walls and
 * ceiling (they keep the camera in the room) and its roof.
 */
export function buildWing(
  ground: THREE.Object3D,
  root: THREE.Object3D,
  wing: Wing,
): { walls: THREE.Object3D[]; roof: THREE.Object3D } {
  // (walls includes the ceiling: both keep the camera in the room.)
  const { minX, maxX, minZ, maxZ } = wing.bounds;
  const side = sideOf(wing);
  const food = wing.theme === 'foodCourt';
  const left = minX - WALL_GAP;
  const right = maxX + WALL_GAP;
  const back = minZ - WALL_GAP;
  const front = maxZ + WALL_GAP;
  const W = right - left;
  const D = front - back;
  const cx = (left + right) / 2;
  const cz = (back + front) / 2;

  // The far wall: the one opposite the main room.
  const far = side === 1 ? right : left;
  // Black carpet with gold diamonds, or the food court's sunny tiles.
  const carpet = canvasTexture(
    128,
    128,
    (c, w, h) => {
      if (food) {
        for (let i = 0; i < 2; i++)
          for (let j = 0; j < 2; j++) {
            c.fillStyle = (i + j) % 2 ? '#ffe7b0' : '#f5a65b';
            c.fillRect((i * w) / 2, (j * h) / 2, w / 2, h / 2);
          }
        return;
      }
      c.fillStyle = '#1c1024';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = PALETTE.goldDeep;
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(w / 2, 8);
      c.lineTo(w - 8, h / 2);
      c.lineTo(w / 2, h - 8);
      c.lineTo(8, h / 2);
      c.closePath();
      c.stroke();
      c.fillStyle = PALETTE.gold;
      c.beginPath();
      c.arc(w / 2, h / 2, 6, 0, Math.PI * 2);
      c.fill();
    },
    [W / 3, D / 3],
  );
  const floor = addMesh(
    ground,
    new THREE.PlaneGeometry(W, D),
    noOutline(finish(toon('#ffffff', { map: carpet }), food ? 'tile' : 'carpet')),
    { x: cx, y: 0.001, z: cz },
  );
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;

  const inside = wingWallpaper(wing);
  const y = WALL_HEIGHT / 2;
  // The walls across the wing run from the far wall's inner face (that wall covers the
  // corners) to the main room's wall, stopping at its middle, inside it. Where two walls meet,
  // no face of one may lie in the same plane as a face of the other facing the same way: they
  // fight, in a flickering strip (along the wallpaper, if they reached the main wall's inner face).
  const acrossW = W - THICKNESS / 2;
  const acrossX = cx - (side * THICKNESS) / 4;
  // The roof covers it all, out to the far wall's outer face.
  const roofW = W + THICKNESS / 2;
  const roofX = cx + (side * THICKNESS) / 4;
  const walls = [
    addMesh(
      ground,
      new THREE.BoxGeometry(acrossW, WALL_HEIGHT, THICKNESS),
      wallMaterials(stucco(W), inside, '+z'),
      { x: acrossX, y, z: back },
    ),
    addMesh(
      ground,
      new THREE.BoxGeometry(acrossW, WALL_HEIGHT, THICKNESS),
      wallMaterials(stucco(W), inside, '-z'),
      { x: acrossX, y, z: front },
    ),
    addMesh(
      ground,
      new THREE.BoxGeometry(THICKNESS, WALL_HEIGHT, D + THICKNESS),
      wallMaterials(stucco(D), inside, side === 1 ? '-x' : '+x'),
      { x: far, y, z: cz },
    ),
  ];

  // The baseboard sits on the wall's inner face. It must not reach the outer
  // face (or the wall's ends): two faces in the same plane flicker in and out.
  const trim = toon(food ? '#d9704a' : '#24163a');
  addMesh(ground, new THREE.BoxGeometry(W - 0.04, 1.6, 0.3), trim, {
    x: cx,
    y: 0.8,
    z: back + 0.2,
  });
  addMesh(ground, new THREE.BoxGeometry(W - 0.04, 1.6, 0.3), trim, {
    x: cx,
    y: 0.8,
    z: front - 0.2,
  });
  addMesh(ground, new THREE.BoxGeometry(0.3, 1.6, D - 0.04), trim, {
    x: far - side * 0.2,
    y: 0.8,
    z: cz,
  });
  const neon = noOutline(new THREE.MeshBasicMaterial({ color: PALETTE.neonGold }));
  for (const [w, d, x, z] of [
    [W, 0.12, cx, back + 0.35],
    [W, 0.12, cx, front - 0.35],
    [0.12, D, far - side * 0.35, cz],
  ] as const)
    addMesh(ground, new THREE.BoxGeometry(w, 0.12, d), neon, { x, y: 9, z }).castShadow = false;

  const roof = new THREE.Group();
  roof.name = `${wing.id}-roof`;
  const top = toon('#3a2850');
  const ceiling = addMesh(
    roof,
    new THREE.BoxGeometry(roofW, 0.3, D + THICKNESS),
    [
      top,
      top,
      top,
      food
        ? ceilingMaterial(W, D, '#fff1d6', '#ffd9a0')
        : ceilingMaterial(W, D, '#4a1028', '#2a0f1c'),
      top,
      top,
    ],
    { x: roofX, y: WALL_HEIGHT + 0.15, z: cz },
  );
  ceiling.castShadow = false;
  ceiling.userData.ceiling = true;
  const lip = toon('#4a2a6e');
  for (const [w, d, x, z] of [
    [roofW, THICKNESS, roofX, back],
    [roofW, THICKNESS, roofX, front],
    [THICKNESS, D, far, cz],
  ] as const)
    // A touch proud of the roof all round, and up off its underside: flush, they'd flicker.
    addMesh(roof, new THREE.BoxGeometry(w + 0.04, 0.8, d + 0.04), lip, {
      x,
      y: WALL_HEIGHT + 0.42,
      z,
    });
  root.add(roof);
  return { walls: [...walls, ceiling], roof };
}
