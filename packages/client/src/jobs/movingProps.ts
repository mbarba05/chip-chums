/**
 * The moving job's things, drawn (see the shared moving.ts): the family's boxes and furniture
 * piled by their old front door, what's been carried into the new house stacked by its door,
 * and whatever a mover has in their arms (anyone's: everyone sees movers carrying).
 */
import { HOUSES, moveSpot, type MoveItem, type MoveView } from '@chip-chums/shared';
import * as THREE from 'three';
import type { CharacterRig } from '../characters/character';
import { addMesh, toon } from '../style/toon';

const cardboard = toon('#c8955a');
const tape = toon('#e9d7a8');
const dark = toon('#2a2a36');
const wood = toon('#8a5a3c');
const green = toon('#3fae5a');
const cream = toon('#fff3d6');
const pot = toon('#d0643c');

/** One thing, its bottom at y = 0, about a box's size. */
export function buildItem(kind: MoveItem): THREE.Group {
  const g = new THREE.Group();
  const box = (y: number, s = 0.5) => {
    addMesh(g, new THREE.BoxGeometry(s, s * 0.8, s), cardboard, { y: y + s * 0.4 });
    addMesh(g, new THREE.BoxGeometry(s + 0.01, 0.05, 0.12), tape, { y: y + s * 0.8 });
  };
  if (kind === 'box') box(0);
  else if (kind === 'boxes') {
    box(0, 0.55);
    box(0.44, 0.42);
  } else if (kind === 'lamp') {
    addMesh(g, new THREE.CylinderGeometry(0.16, 0.18, 0.06, 12), dark, { y: 0.03 });
    addMesh(g, new THREE.CylinderGeometry(0.025, 0.025, 0.8, 6), dark, { y: 0.43 });
    addMesh(g, new THREE.CylinderGeometry(0.14, 0.24, 0.26, 12, 1, true), cream, { y: 0.88 });
  } else if (kind === 'chair') {
    addMesh(g, new THREE.BoxGeometry(0.46, 0.07, 0.46), wood, { y: 0.45 });
    addMesh(g, new THREE.BoxGeometry(0.46, 0.5, 0.06), wood, { y: 0.72, z: -0.2 });
    for (const x of [-0.19, 0.19])
      for (const z of [-0.19, 0.19])
        addMesh(g, new THREE.BoxGeometry(0.05, 0.45, 0.05), wood, { x, y: 0.22, z });
  } else if (kind === 'tv') {
    addMesh(g, new THREE.BoxGeometry(0.75, 0.48, 0.12), dark, { y: 0.3 });
    addMesh(g, new THREE.PlaneGeometry(0.66, 0.38), toon('#4d7bd6'), { y: 0.31, z: 0.062 });
    addMesh(g, new THREE.BoxGeometry(0.3, 0.06, 0.2), dark, { y: 0.03 });
  } else {
    addMesh(g, new THREE.CylinderGeometry(0.17, 0.13, 0.3, 12), pot, { y: 0.15 });
    addMesh(g, new THREE.SphereGeometry(0.28, 10, 8), green, { y: 0.52 });
  }
  return g;
}

/** Where each thing in a pile goes, round the spot: a tidy little heap. */
function pileOffset(i: number): { x: number; z: number; r: number } {
  const ring = [
    [0, 0],
    [0.65, 0.1],
    [-0.65, 0.05],
    [0.3, 0.7],
    [-0.35, 0.7],
    [0.95, 0.75],
    [-1, 0.75],
  ][i % 7]!;
  return { x: ring[0]!, z: ring[1]!, r: (i * 1.7) % (Math.PI * 2) };
}

export class MovingProps {
  readonly group = new THREE.Group();
  private pileGroup = new THREE.Group();
  private doorGroup = new THREE.Group();
  private lastKey = '';
  /** What each player's carrying, and the mesh in their arms. */
  private readonly carried = new Map<string, { item: MoveItem; mesh: THREE.Group }>();

  constructor(private readonly rigOf: (id: string) => CharacterRig | undefined) {
    this.group.add(this.pileGroup, this.doorGroup);
  }

  /** The move changed: lay out the pile and the delivered things again. */
  show(move: MoveView | null | undefined): void {
    const key = move ? `${move.from}|${move.to}|${move.pile.join()}|${move.delivered.join()}` : '';
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.pileGroup.clear();
    this.doorGroup.clear();
    if (!move) return;
    this.lay(this.pileGroup, move.from, move.pile);
    this.lay(this.doorGroup, move.to, move.delivered);
  }

  private lay(into: THREE.Group, houseId: string, items: MoveItem[]): void {
    const house = HOUSES.find((h) => h.id === houseId);
    if (!house) return;
    const spot = moveSpot(house);
    into.position.set(spot.x, 0, spot.z);
    into.rotation.y = house.rotY;
    items.forEach((kind, i) => {
      const item = buildItem(kind);
      const o = pileOffset(i);
      item.position.set(o.x, 0, o.z);
      item.rotation.y = o.r;
      into.add(item);
    });
  }

  /** Someone picked something up (or put it down: null). */
  onCarrying(playerId: string, item: MoveItem | null): void {
    const was = this.carried.get(playerId);
    if (was) {
      was.mesh.removeFromParent();
      this.carried.delete(playerId);
      this.rigOf(playerId)?.setStance(0, false);
    }
    if (item) this.carried.set(playerId, { item, mesh: buildItem(item) });
  }

  isCarrying(playerId: string | null): boolean {
    return !!playerId && this.carried.has(playerId);
  }

  /** Every frame: the things held out in front of whoever's carrying them, arms round them. */
  frame(): void {
    for (const [id, c] of this.carried) {
      const rig = this.rigOf(id);
      if (!rig) continue;
      if (c.mesh.parent !== rig.root) {
        rig.root.add(c.mesh);
        // Out in front of the belly (0.44 round), where the arms reach.
        c.mesh.position.set(0, 0.8, 0.78);
      }
      rig.setStance(0, true);
    }
  }

  reset(): void {
    for (const id of [...this.carried.keys()]) this.onCarrying(id, null);
    this.show(null);
  }
}
