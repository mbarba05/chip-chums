import type * as THREE from 'three';
import { FONT, PALETTE, canvasTexture } from '../style/toon';

/** Words on a painted board with a gold edge. */
export function board(text: string, color: string, w: number, h: number): THREE.CanvasTexture {
  return canvasTexture(w, h, (c) => {
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = PALETTE.gold;
    c.lineWidth = h * 0.07;
    c.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h * 0.88);
    c.font = `900 ${h * 0.56}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.cream;
    c.fillText(text, w / 2, h * 0.53, w * 0.9);
  });
}
