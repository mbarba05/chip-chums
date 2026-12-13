/**
 * Wall and ceiling finishes: purple stripes on the casino floor, teal and gold
 * on the Games Floor, burgundy in the High Roller Room, the stucco outside,
 * and coffered ceilings. Shared so walls built in different places match.
 */
import type * as THREE from 'three';
import { PALETTE, canvasTexture, noOutline, toon } from '../style/toon';

/** The casino floor's wallpaper, repeated `[across, up]` times. */
export function casinoWallpaper(repeat: [number, number]): THREE.CanvasTexture {
  return canvasTexture(
    128,
    128,
    (g, w, h) => {
      g.fillStyle = PALETTE.wall;
      g.fillRect(0, 0, w, h);
      g.fillStyle = PALETTE.wallStripe;
      g.fillRect(0, 0, w / 2, h);
      g.fillStyle = '#6a4590';
      g.beginPath();
      g.arc(w * 0.75, h / 2, 7, 0, Math.PI * 2);
      g.fill();
    },
    repeat,
  );
}

/** The Games Floor's wallpaper, repeated `[across, up]` times. */
export function loungeWallpaper(repeat: [number, number]): THREE.CanvasTexture {
  return canvasTexture(
    128,
    128,
    (c, w, h) => {
      c.fillStyle = '#245a66';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#2d6e7c';
      c.fillRect(0, 0, w / 2, h);
      c.fillStyle = PALETTE.gold;
      c.fillRect(w / 2 - 2, 0, 4, h);
    },
    repeat,
  );
}

/**
 * The outside of the building: deep plum stucco with gold art-deco pilasters,
 * repeated `[across, up]` times.
 */
export function facadeTexture(repeat: [number, number]): THREE.CanvasTexture {
  return canvasTexture(
    128,
    256,
    (c, w, h) => {
      c.fillStyle = '#4a2a6e';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#553279';
      c.fillRect(w * 0.42, 0, w * 0.16, h);
      c.fillStyle = PALETTE.goldDeep;
      c.fillRect(w * 0.42, 0, 3, h);
      c.fillRect(w * 0.58 - 3, 0, 3, h);
      // A little deco chevron at the top of each pilaster
      c.beginPath();
      c.moveTo(w * 0.42, 22);
      c.lineTo(w / 2, 6);
      c.lineTo(w * 0.58, 22);
      c.lineWidth = 3;
      c.strokeStyle = PALETTE.gold;
      c.stroke();
    },
    repeat,
  );
}

/**
 * A box (a wall) with one material outside and another inside. `inside` names
 * the box face that looks into the building.
 */
export function wallMaterials(
  outside: THREE.Material,
  inside: THREE.Material,
  insideFace: '+x' | '-x' | '+z' | '-z',
): THREE.Material[] {
  // BoxGeometry's material order: +x, -x, +y, -y, +z, -z.
  const order = ['+x', '-x', '+y', '-y', '+z', '-z'];
  return order.map((face) => (face === insideFace ? inside : outside));
}

/** The High Roller Room's wallpaper: deep burgundy with gold diamonds, repeated `[across, up]` times. */
export function highRollerWallpaper(repeat: [number, number]): THREE.CanvasTexture {
  return canvasTexture(
    128,
    128,
    (c, w, h) => {
      c.fillStyle = '#5a1530';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#6b1d3a';
      c.fillRect(0, 0, w / 2, h);
      c.fillStyle = PALETTE.goldDeep;
      c.beginPath();
      c.moveTo(w * 0.75, h / 2 - 12);
      c.lineTo(w * 0.75 + 8, h / 2);
      c.lineTo(w * 0.75, h / 2 + 12);
      c.lineTo(w * 0.75 - 8, h / 2);
      c.closePath();
      c.fill();
    },
    repeat,
  );
}

/** A coffered ceiling: square panels framed in gold, repeated `[across, deep]` times. */
export function ceilingTexture(
  repeat: [number, number],
  panel: string,
  frame: string,
): THREE.CanvasTexture {
  return canvasTexture(
    128,
    128,
    (c, w, h) => {
      c.fillStyle = frame;
      c.fillRect(0, 0, w, h);
      c.fillStyle = panel;
      c.fillRect(10, 10, w - 20, h - 20);
      c.strokeStyle = PALETTE.goldDeep;
      c.lineWidth = 3;
      c.strokeRect(10, 10, w - 20, h - 20);
      // A little recessed light in the middle of every panel
      c.fillStyle = '#fff3c2';
      c.beginPath();
      c.arc(w / 2, h / 2, 7, 0, Math.PI * 2);
      c.fill();
    },
    repeat,
  );
}

/** A ceiling material for a `w` × `d` underside (a box's -y face). */
export function ceilingMaterial(
  w: number,
  d: number,
  panel: string,
  frame: string,
): THREE.Material {
  return noOutline(toon('#ffffff', { map: ceilingTexture([w / 3, d / 3], panel, frame) }));
}
