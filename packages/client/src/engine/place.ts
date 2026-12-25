/**
 * Working out where everything is, before a picture's drawn. Three.js does this afresh for every
 * last thing, every frame; but nearly everything in town stands still. This does the sums only
 * for what's moved (or is on something that has), which is a good deal quicker.
 */
import * as THREE from 'three';

/** How a thing stood when its place was last worked out, and what it was on. */
interface Stood {
  parent: THREE.Object3D | null;
  at: Float64Array;
}
const STOOD = Symbol('stood');
type Placed = THREE.Object3D & { [STOOD]?: Stood };

/** Has it moved (or been put on something else) since last time? Remembers how it is now. */
function moved(o: Placed): boolean {
  const { position: p, quaternion: q, scale: s } = o;
  let was = o[STOOD];
  if (!was) o[STOOD] = was = { parent: null, at: new Float64Array(10).fill(NaN) };
  const { at } = was;
  if (
    was.parent === o.parent &&
    at[0] === p.x &&
    at[1] === p.y &&
    at[2] === p.z &&
    at[3] === q.x &&
    at[4] === q.y &&
    at[5] === q.z &&
    at[6] === q.w &&
    at[7] === s.x &&
    at[8] === s.y &&
    at[9] === s.z
  )
    return false;
  was.parent = o.parent;
  at[0] = p.x;
  at[1] = p.y;
  at[2] = p.z;
  at[3] = q.x;
  at[4] = q.y;
  at[5] = q.z;
  at[6] = q.w;
  at[7] = s.x;
  at[8] = s.y;
  at[9] = s.z;
  return true;
}

/** The same as `o.updateMatrixWorld(force)`, but quicker when little has moved. */
export function place(o: THREE.Object3D, force = false): void {
  // Some kinds (cameras, skinned meshes) have more to do, and anything placed by hand
  // can change without its position doing so. Leave those to Three.js.
  if (
    o.updateMatrixWorld !== THREE.Object3D.prototype.updateMatrixWorld ||
    !o.matrixAutoUpdate ||
    !o.matrixWorldAutoUpdate ||
    o.pivot
  ) {
    o.updateMatrixWorld(true);
    return;
  }
  if (moved(o) || force) {
    o.updateMatrix();
    if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);
    else o.matrixWorld.copy(o.matrix);
    force = true;
  }
  o.matrixWorldNeedsUpdate = false;
  const { children } = o;
  for (let i = 0; i < children.length; i++) place(children[i]!, force);
}
