/**
 * Where each number sits on the 3D roulette wheel.
 *
 * The wheel is a cylinder whose top cap shows a canvas texture with the 37
 * pockets drawn in real European order (WHEEL_ORDER), clockwise from 0. To
 * drop the ball into the server's number, we need that pocket's position in
 * the wheel's own coordinates, which depends on how three.js maps the texture
 * onto a cylinder cap. The test checks this against three.js's real geometry.
 */
import { roulette } from '@chip-chums/shared';

const N = roulette.WHEEL_ORDER.length;

/** Canvas angle (radians, clockwise from +x on the texture) of a pocket's centre. */
export function pocketCanvasAngle(number: number): number {
  const index = roulette.WHEEL_ORDER.indexOf(number as (typeof roulette.WHEEL_ORDER)[number]);
  if (index === -1) throw new Error(`No pocket ${number}`);
  return ((index + 0.5) / N) * Math.PI * 2;
}

/**
 * A pocket's position on the cap in the wheel's local x/z, at `radius`.
 * three.js puts cap vertex θ at (r·sinθ, r·cosθ) with uv (0.5+0.5cosθ,
 * 0.5+0.5sinθ); a flipped canvas texture maps canvas angle a to uv
 * (0.5+0.5cos a, 0.5−0.5sin a). So θ = −a.
 */
export function pocketLocal(number: number, radius: number): { x: number; z: number } {
  const a = pocketCanvasAngle(number);
  return { x: -Math.sin(a) * radius, z: Math.cos(a) * radius };
}

/** Draw the wheel face: coloured pockets with their numbers, and a gold hub. */
export function drawWheelFace(
  c: CanvasRenderingContext2D,
  size: number,
  colors: { red: string; black: string; green: string; gold: string; font: string },
): void {
  const mid = size / 2;
  roulette.WHEEL_ORDER.forEach((n, i) => {
    const a0 = (i / N) * Math.PI * 2;
    const a1 = ((i + 1) / N) * Math.PI * 2;
    c.beginPath();
    c.moveTo(mid, mid);
    c.arc(mid, mid, mid, a0, a1);
    const color = roulette.pocketColor(n);
    c.fillStyle = color === 'green' ? colors.green : color === 'red' ? colors.red : colors.black;
    c.fill();
    c.save();
    c.translate(mid, mid);
    c.rotate((a0 + a1) / 2);
    c.fillStyle = '#fff';
    c.font = `bold ${Math.round(size * 0.042)}px ${colors.font}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.translate(mid * 0.86, 0);
    c.rotate(Math.PI / 2);
    c.fillText(String(n), 0, 0);
    c.restore();
  });
  c.strokeStyle = 'rgba(255,255,255,0.5)';
  c.lineWidth = size * 0.006;
  c.beginPath();
  c.arc(mid, mid, mid * 0.74, 0, Math.PI * 2);
  c.stroke();
  c.fillStyle = colors.gold;
  c.beginPath();
  c.arc(mid, mid, mid * 0.36, 0, Math.PI * 2);
  c.fill();
}

export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
