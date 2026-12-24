/**
 * Paint: glossy splats that wrap round whatever they land on, and the drops that fly off when
 * a ball bursts.
 */
import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { noOutline } from '../style/toon';

const TILE = 192; // pixels across one splat
/** Shapes in the sheet: two round ones for the ground, then two that drip for upright things. */
const SHEET = 2;

let sheet: { map: THREE.DataTexture; normalMap: THREE.DataTexture } | null = null;

/** Draw the splats: blobs that run together, thicker in the middle, with a normal map to match. */
function splatSheet() {
  if (sheet) return sheet;
  let seed = 11;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const size = TILE * SHEET;
  const heights = new Float32Array(size * size);
  const color = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  for (let tile = 0; tile < SHEET * SHEET; tile++) {
    // Streaks from a to b, each as thick as r (a drop has a and b the same).
    const blobs: Array<[ax: number, ay: number, bx: number, by: number, r: number]> = [
      [0, 0, 0, 0, 0.2],
    ];
    const arms = 11;
    for (let i = 0; i < arms; i++) {
      const a = ((i + rand() * 0.8) / arms) * Math.PI * 2;
      const far = 0.2 + rand() * 0.14;
      const [x, y] = [Math.cos(a), Math.sin(a)];
      blobs.push([x * 0.12, y * 0.12, x * far, y * far, 0.022 + rand() * 0.025]);
      // The arm's rounded end, and a drop thrown clear of it.
      blobs.push([x * far, y * far, x * far, y * far, 0.03 + rand() * 0.025]);
      const off = far + 0.07 + rand() * 0.06;
      if (rand() > 0.35) blobs.push([x * off, y * off, x * off, y * off, 0.01 + rand() * 0.016]);
    }
    if (tile >= SHEET)
      for (const x of [-0.13, -0.02, 0.1]) {
        const end = -0.26 - rand() * 0.16;
        blobs.push([x, -0.1, x, end, 0.017], [x, end, x, end, 0.03]);
      }
    const ox = (tile % SHEET) * TILE;
    const oy = Math.floor(tile / SHEET) * TILE;
    for (let py = 0; py < TILE; py++)
      for (let px = 0; px < TILE; px++) {
        const x = (px + 0.5) / TILE - 0.5;
        const y = (py + 0.5) / TILE - 0.5;
        let field = 0;
        for (const [ax, ay, bx, by, r] of blobs) {
          const dx = bx - ax;
          const dy = by - ay;
          const l2 = dx * dx + dy * dy;
          const t = l2 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
          const d2 = (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2;
          const k = (r * r) / (d2 + 1e-6);
          field += Math.min(k * k, 50);
        }
        const i = (oy + py) * size + ox + px;
        heights[i] = 1 - Math.exp(-Math.max(0, field - 0.8) * 0.55);
        const edge = Math.min(1, (0.5 - Math.max(Math.abs(x), Math.abs(y))) * 40);
        const alpha = THREE.MathUtils.smoothstep(field, 0.8, 1.15) * edge;
        // Thin at the rim, where the color underneath shows through a little.
        const shade = 205 + 50 * heights[i]!;
        color.set([shade, shade, shade, alpha * 255], i * 4);
      }
  }
  const at = (x: number, y: number) =>
    heights[Math.min(size - 1, Math.max(0, y)) * size + Math.min(size - 1, Math.max(0, x))]!;
  const n = new THREE.Vector3();
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      n.set((at(x - 1, y) - at(x + 1, y)) * 4, (at(x, y - 1) - at(x, y + 1)) * 4, 1).normalize();
      normal.set([n.x * 127 + 128, n.y * 127 + 128, n.z * 127 + 128, 255], (y * size + x) * 4);
    }
  const texture = (data: Uint8Array<ArrayBuffer>, space: THREE.ColorSpace) => {
    const t = new THREE.DataTexture(data, size, size);
    t.colorSpace = space;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  sheet = {
    map: texture(color, THREE.SRGBColorSpace),
    normalMap: texture(normal, THREE.NoColorSpace),
  };
  return sheet;
}

const materials = new Map<string, THREE.MeshStandardMaterial>();

/** Wet paint of a color, in both looks. */
export function splatMaterial(color: string): THREE.MeshStandardMaterial {
  let m = materials.get(color);
  if (!m) {
    m = noOutline(
      new THREE.MeshStandardMaterial({
        ...splatSheet(),
        color,
        roughness: 0.2,
        transparent: true,
        depthWrite: false,
        // Drawn as if a hair nearer than what it's on, so the two don't flicker.
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    );
    materials.set(color, m);
  }
  return m;
}

/** Point a splat's 0–1 texture coordinates at one of the shapes. */
function pickShape(g: THREE.BufferGeometry, tile: number): void {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++)
    uv.setXY(
      i,
      (uv.getX(i) + (tile % SHEET)) / SHEET,
      (uv.getY(i) + Math.floor(tile / SHEET)) / SHEET,
    );
}

/** A splat flat on the ground, centered at the origin. */
export function groundSplat(size: number, random = Math.random): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(size, size);
  pickShape(g, random() < 0.5 ? 0 : 1);
  return g.rotateZ(random() * Math.PI * 2).rotateX(-Math.PI / 2);
}

/**
 * A splat at a point on a surface (in the world, as is the geometry), bending with it and over
 * every one of `meshes` it reaches. Null if there's nothing there to stick to.
 */
export function splatOn(
  meshes: readonly THREE.Mesh[],
  point: THREE.Vector3,
  normal: THREE.Vector3,
  size: number,
  random = Math.random,
): THREE.BufferGeometry | null {
  // Facing out of the surface, with its drips running down.
  const facing = new THREE.Object3D();
  facing.lookAt(normal);
  const upright = Math.abs(normal.y) < 0.8;
  facing.rotateZ(upright ? (random() - 0.5) * 0.4 : random() * Math.PI * 2);
  const box = new THREE.Vector3(size, size, size * 0.7);
  // Leave out what faces away (round a corner, or the far side of something thin).
  const kept = { position: [] as number[], normal: [] as number[], uv: [] as number[] };
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const mesh of meshes) {
    const g = new DecalGeometry(mesh, point, facing.rotation, box);
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    for (let i = 0; i < (p && n && uv ? p.count : 0); i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1).sub(a);
      c.fromBufferAttribute(p, i + 2).sub(a);
      if (b.cross(c).normalize().dot(normal) < 0.25) continue;
      for (let k = i; k < i + 3; k++) {
        kept.position.push(p.getX(k), p.getY(k), p.getZ(k));
        kept.normal.push(n.getX(k), n.getY(k), n.getZ(k));
        kept.uv.push(uv.getX(k), uv.getY(k));
      }
    }
    g.dispose();
  }
  if (!kept.position.length) return null;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(kept.position, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(kept.normal, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(kept.uv, 2));
  pickShape(out, (upright ? SHEET : 0) + (random() < 0.5 ? 0 : 1));
  return out;
}

/** A mesh and the others beside it in its group: what a splat on it could reach. */
export const pieceOf = (mesh: THREE.Mesh): THREE.Mesh[] =>
  (mesh.parent?.children ?? [mesh]).filter(
    (o): o is THREE.Mesh =>
      o instanceof THREE.Mesh && o.name !== 'coat' && !!o.geometry.attributes.normal,
  );

const caster = new THREE.Raycaster();

/** The first of `meshes` a ball meets, going from `from` along `dir` (a unit vector). */
export function firstHit(
  meshes: THREE.Object3D[],
  from: THREE.Vector3,
  dir: THREE.Vector3,
  far: number,
): { mesh: THREE.Mesh; point: THREE.Vector3; normal: THREE.Vector3; distance: number } | null {
  caster.set(from, dir);
  caster.far = far;
  const hit = caster.intersectObjects(meshes, false)[0];
  if (!hit?.face) return null;
  const mesh = hit.object as THREE.Mesh;
  const normal = hit.face.normal.clone().transformDirection(mesh.matrixWorld);
  return { mesh, point: hit.point, normal, distance: hit.distance };
}

const DROPS = 160;

/** The drops thrown off by bursting balls. */
export class PaintDrops {
  readonly mesh: THREE.InstancedMesh;
  private readonly drops: Array<{
    at: THREE.Vector3;
    v: THREE.Vector3;
    size: number;
    color: THREE.Color;
  }> = [];

  constructor() {
    this.mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 8, 6),
      noOutline(new THREE.MeshStandardMaterial({ roughness: 0.2 })),
      DROPS,
    );
    this.mesh.setColorAt(0, new THREE.Color()); // so it's drawn in colors from the start
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
  }

  /** Burst at a point, spraying out along `away`. */
  burst(at: THREE.Vector3, away: THREE.Vector3, color: string, count = 14): void {
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(1 + Math.random() * 2);
      v.addScaledVector(away, 1 + Math.random() * 2.2).setY(v.y + 1);
      this.drops.push({ at: at.clone(), v, size: 0.01 + Math.random() * 0.024, color: c });
    }
    this.drops.splice(0, Math.max(0, this.drops.length - DROPS));
  }

  update(dt: number): void {
    if (!this.drops.length && !this.mesh.count) return;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]!;
      d.v.y -= 12 * dt;
      d.at.addScaledVector(d.v, dt);
      if (d.at.y < 0) this.drops.splice(i, 1);
    }
    const m = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const ahead = new THREE.Vector3(0, 0, 1);
    this.drops.forEach((d, i) => {
      // Stretched the way it's flying.
      turn.setFromUnitVectors(ahead, d.v.clone().normalize());
      const long = 1 + Math.min(1.5, d.v.length() * 0.25);
      this.mesh.setMatrixAt(
        i,
        m.compose(d.at, turn, new THREE.Vector3(d.size, d.size, d.size * long)),
      );
      this.mesh.setColorAt(i, d.color);
    });
    this.mesh.count = this.drops.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
