/**
 * Trying on a look at the salon or the clothing store, like a game's character
 * screen: you stand on a spot in the shop facing the camera, can't walk off, and
 * turn your critter round (drag, A/D or the arrows) to see the hair or clothes from
 * every side. A close-up for hair and faces, the full look for clothes. Esc (or the
 * shop's ✕) steps out.
 *
 * It's your own copy of the shop: everyone else is hidden while you're in it, so
 * two people shopping at once never stand in each other. The server isn't told you
 * moved: to everyone else you're still standing at the counter.
 */
import { SHOP_INTERIORS, type ShopInterior, type ShopKind } from '@chip-chums/shared';
import * as THREE from 'three';
import type { CameraShot } from '../engine/orbitCamera';
import { h } from '../ui/dom';

export type FittingView = 'full' | 'face';

/** Where you stand to try things on: mid-floor, facing the door (the counter behind you). */
export function fittingSpot(shop: ShopInterior): { x: number; z: number; rotY: number } {
  const { room } = shop;
  // The open floor in front of the counter, right of the racks, aisles and barber chairs (the
  // camera stands in front of you, and mustn't end up in a clothes rack).
  return { x: shop.x + 2, z: (room.minZ + room.maxZ) / 2 + 0.6, rotY: Math.PI };
}

/** The shortest and tallest a critter is framed as (hats and ears included). */
export const MIN_HEIGHT = 1.2;
export const MAX_HEIGHT = 2.6;

/** How fast your critter turns: radians per pixel dragged, and per second on a key. */
const DRAG_TURN = 0.012;
const KEY_TURN = 2.4;

interface Session {
  spot: { x: number; z: number; y: number };
  /** How far round you've turned yourself, from facing the camera. */
  turn: number;
  view: FittingView;
  /** Your critter's height (for framing). */
  height: number;
}

export class FittingRoom {
  private session: Session | null = null;
  private readonly bar: HTMLElement;
  private readonly viewButton: HTMLButtonElement;

  constructor(
    ui: HTMLElement,
    private readonly host: {
      setShot(shot: CameraShot | null): void;
      /** Everyone else in the world: hidden while you're trying things on. */
      setOthersHidden(hidden: boolean): void;
    },
  ) {
    const turnButton = (label: string, by: number) =>
      h(
        'button',
        {
          className: 'btn small',
          title: 'Turn around',
          onclick: () => this.turnBy(by),
        },
        label,
      );
    this.viewButton = h('button', { className: 'btn small', onclick: () => this.toggleView() }, '');
    this.bar = h(
      'div',
      { className: 'fitting-bar', hidden: true },
      turnButton('⟲', -Math.PI / 4),
      h('span', { className: 'fitting-hint' }, 'Drag or A / D to turn'),
      turnButton('⟳', Math.PI / 4),
      this.viewButton,
      h('span', { className: 'fitting-hint' }, 'Esc to leave'),
    );
    ui.append(this.bar);
  }

  get active(): boolean {
    return this.session !== null;
  }

  /**
   * Step onto the fitting spot of the shop you're in. `rig`: your critter (to measure),
   * `at`: where you are, `floorY`: the floor you stand on.
   */
  start(kind: ShopKind, rig: THREE.Object3D, at: { x: number; z: number }, floorY: number): void {
    const shop = nearestShop(kind, at);
    if (!shop) return;
    const spot = fittingSpot(shop);
    const size = new THREE.Box3().setFromObject(rig).getSize(new THREE.Vector3());
    this.session = {
      spot: { x: spot.x, z: spot.z, y: floorY },
      turn: 0,
      // Hair is best seen up close; clothes from head to toe.
      view: kind === 'salon' ? 'face' : 'full',
      height: THREE.MathUtils.clamp(size.y, MIN_HEIGHT, MAX_HEIGHT),
    };
    this.bar.hidden = false;
    this.host.setOthersHidden(true);
    this.frame();
  }

  stop(): void {
    if (!this.session) return;
    this.session = null;
    this.bar.hidden = true;
    this.host.setOthersHidden(false);
    this.host.setShot(null);
  }

  /**
   * Every frame while fitting: turn by the drag and keys, and put your critter on its spot
   * (after it's been moved as usual: this wins).
   */
  update(rig: THREE.Object3D, dragX: number, keyTurn: number, dt: number): void {
    const s = this.session;
    if (!s) return;
    s.turn += dragX * DRAG_TURN + keyTurn * KEY_TURN * dt;
    rig.position.set(s.spot.x, s.spot.y, s.spot.z);
    rig.rotation.y = Math.PI + s.turn;
  }

  private turnBy(by: number): void {
    if (this.session) this.session.turn += by;
  }

  private toggleView(): void {
    if (!this.session) return;
    this.session.view = this.session.view === 'face' ? 'full' : 'face';
    this.frame();
  }

  /** Point the camera at you (see fittingShot). */
  private frame(): void {
    const s = this.session;
    if (!s) return;
    this.viewButton.textContent = s.view === 'face' ? '🧍 Full look' : '🙂 Close-up';
    this.host.setShot(fittingShot(s.spot, s.height, s.view));
  }
}

/**
 * The camera on someone `height` tall standing at `spot` (facing -z): face on, from the door
 * side, aimed a little to their side so they stand left of the shop's panel on the screen.
 */
export function fittingShot(
  spot: { x: number; y: number; z: number },
  height: number,
  view: FittingView,
): CameraShot {
  const H = height;
  const face = view === 'face';
  const lookY = spot.y + (face ? H * 0.74 : H * 0.5);
  const back = face ? H * 1.15 + 0.6 : H * 1.6 + 1.1;
  const position = new THREE.Vector3(spot.x, lookY + (face ? 0.1 : 0.35), spot.z - back);
  // Looking along +z, the screen's right is -x.
  const lookAt = new THREE.Vector3(spot.x - back * 0.32, lookY, spot.z);
  return { position, lookAt };
}

/** The shop of this kind you're in (the nearest, if a kind ever has more than one). */
function nearestShop(kind: ShopKind, at: { x: number; z: number }): ShopInterior | null {
  let best: ShopInterior | null = null;
  let bestD = Infinity;
  for (const s of SHOP_INTERIORS) {
    if (s.kind !== kind) continue;
    const d = Math.hypot(s.counter.x - at.x, s.counter.z - at.z);
    if (d < bestD) [best, bestD] = [s, d];
  }
  return best;
}
