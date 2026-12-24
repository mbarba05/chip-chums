/**
 * Brass lamps along the casino's walls, washing them with light above and below (realistic look
 * only). They go wherever there's a clear stretch of wallpaper, found by feeling for it, so a
 * new door or screen never ends up with a lamp across it.
 */
import { FOOD_COURT, type AreaLayout, type Rect } from '@chip-chums/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finishOf } from '../style/finish';
import { glowing, plain } from '../style/realMaterials';
import { canvasTexture } from '../style/toon';

const HEIGHT = 3.1;
const SPACING = 3.8;
/** The wash of light: how wide and tall it is on the wall. */
const WASH = { width: 4.2, height: 5 };

interface Spot {
  at: THREE.Vector3;
  /** Into the room. */
  out: THREE.Vector3;
}

const isWallpaper = (hit: THREE.Intersection) => {
  const { material } = hit.object as THREE.Mesh;
  const m = Array.isArray(material) ? material[hit.face?.materialIndex ?? 0] : material;
  return m !== undefined && finishOf(m) === 'wallpaper';
};

/** Clear stretches of wallpaper along the walls of one room, on the floor at height `y`. */
export function clearWall(solid: THREE.Object3D[], room: Rect, y: number, front: boolean): Spot[] {
  const cx = (room.minX + room.maxX) / 2;
  const cz = (room.minZ + room.maxZ) / 2;
  const w = room.maxX - room.minX;
  const d = room.maxZ - room.minZ;
  const sides = [
    { dir: new THREE.Vector3(0, 0, -1), length: w, half: d / 2 },
    { dir: new THREE.Vector3(-1, 0, 0), length: d, half: w / 2 },
    { dir: new THREE.Vector3(1, 0, 0), length: d, half: w / 2 },
    ...(front ? [{ dir: new THREE.Vector3(0, 0, 1), length: w, half: d / 2 }] : []),
  ];
  const ray = new THREE.Raycaster();
  ray.far = 4;
  const spots: Spot[] = [];
  for (const { dir, length, half } of sides) {
    const along = new THREE.Vector3(-dir.z, 0, dir.x);
    const n = Math.max(1, Math.floor(length / SPACING));
    for (let i = 0; i < n; i++) {
      const from = new THREE.Vector3(cx, y + HEIGHT, cz)
        .addScaledVector(dir, half - 1.2)
        .addScaledVector(along, ((i + 0.5) / n - 0.5) * length);
      let wall: number | null = null;
      const clear = [
        [0, 0],
        [-0.9, 0],
        [0.9, 0],
        [0, 1.2],
        [0, -1],
      ].every(([a, up]) => {
        const p = from.clone().addScaledVector(along, a!);
        p.y += up!;
        ray.set(p, dir);
        const hit = ray.intersectObjects(solid, false)[0];
        if (!hit || !isWallpaper(hit)) return false;
        wall ??= hit.distance;
        return Math.abs(hit.distance - wall) < 0.05;
      });
      if (clear && wall !== null)
        spots.push({ at: from.addScaledVector(dir, wall), out: dir.clone().negate() });
    }
  }
  return spots;
}

/** Light on the wall: two soft cones, from the lamp up and (shorter) down. */
function washTexture(): THREE.Texture {
  return canvasTexture(128, 160, (c, w, h) => {
    const image = c.createImageData(w, h);
    const lamp = h / 2;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const up = (lamp - y) / lamp;
        const reach = Math.abs(up);
        const side = Math.abs(x / w - 0.5) * 2;
        const cone = Math.exp(-((side / (0.2 + reach * 0.62)) ** 2) * 1.6);
        const along = Math.max(0, 1 - reach) ** 1.5 * THREE.MathUtils.smoothstep(reach, 0, 0.12);
        const edge = 1 - THREE.MathUtils.smoothstep(side, 0.7, 1);
        const v = Math.round(255 * cone * along * edge * (up > 0 ? 1 : 0.65));
        image.data.set([v, v, v, 255], (y * w + x) * 4);
      }
    c.putImageData(image, 0, 0);
  });
}

export function buildSconces(root: THREE.Object3D, layout: AreaLayout): THREE.Group {
  const g = new THREE.Group();
  g.name = 'sconces';
  const solid: THREE.Object3D[] = [];
  const find = (o: THREE.Object3D) => {
    if (o.userData.animal) return;
    if (o instanceof THREE.Mesh) solid.push(o);
    o.children.forEach(find);
  };
  root.traverse((o) => {
    if (/^floor-/.test(o.name)) find(o);
  });
  const floors = layout.floors.length ? layout.floors : [{ y: 0 }];
  const spots = floors.flatMap(({ y }) => clearWall(solid, layout.bounds, y, false));
  for (const wing of layout.wings ?? [])
    // The food court's bright enough already.
    if (wing.id !== FOOD_COURT.id) spots.push(...clearWall(solid, wing.bounds, 0, true));
  if (!spots.length) return g;

  const plate = new THREE.CylinderGeometry(0.13, 0.13, 0.04, 20).rotateX(Math.PI / 2);
  const arm = new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8).rotateX(Math.PI / 2);
  const shade = new THREE.CylinderGeometry(0.13, 0.13, 0.34, 20, 1, true).translate(0, 0, 0.22);
  const rims = [-0.17, 0.17].map((y) =>
    new THREE.TorusGeometry(0.13, 0.012, 6, 20).rotateX(Math.PI / 2).translate(0, y, 0.22),
  );
  const brass = mergeGeometries([plate, arm.translate(0, 0, 0.1), shade, ...rims])!;
  const bulbs = mergeGeometries(
    [-0.15, 0.15].map((y) =>
      new THREE.CircleGeometry(0.115, 20).rotateX(-Math.PI / 2).translate(0, y, 0.22),
    ),
  )!;
  // Light multiplies what's there, so the wallpaper's pattern shows through it.
  const map = washTexture();
  map.colorSpace = THREE.NoColorSpace; // it's an amount of light, not a picture
  const wash = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.OneFactor,
  });
  wash.color.set('#ffcf98').multiplyScalar(20);
  // And a little that's the lamp's own color, whatever the wall's.
  const warmth = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  warmth.color.set('#ff9c48').multiplyScalar(0.42);
  const lit = glowing('#ffd79a', 2.4);
  lit.side = THREE.DoubleSide;
  const metal = plain('#b8822f', 0.4, 0.85, { side: THREE.DoubleSide });
  const sheet = new THREE.PlaneGeometry(WASH.width, WASH.height).translate(0, 0, 0.012);
  const place = new THREE.Object3D();
  for (const [geometry, material] of [
    [brass, metal],
    [bulbs, lit],
    [sheet, wash],
    [sheet, warmth],
  ] as const) {
    const all = new THREE.InstancedMesh(geometry, material, spots.length);
    spots.forEach(({ at, out }, i) => {
      place.position.copy(at);
      place.rotation.y = Math.atan2(out.x, out.z);
      place.updateMatrix();
      all.setMatrixAt(i, place.matrix);
    });
    g.add(all);
  }
  return g;
}
