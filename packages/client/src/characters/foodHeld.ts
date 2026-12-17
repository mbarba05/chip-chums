/**
 * Food in a critter's paw: its icon as a little card that always faces the
 * camera, with a bite taken out of it for every bite eaten, so everyone can
 * see how far along you are.
 */
import * as THREE from 'three';
import { canvasTexture } from '../style/toon';

export interface HeldFood {
  group: THREE.Group;
  /** Which food this is (`stall:item`), to tell when it changes. */
  key: string;
  /** 1 = untouched, 0 = gone. */
  setFill(fill: number): void;
}

const SIZE = 128;

/** Where the bites come out of: round the top-right edge, one after another. */
export function biteCenters(fill: number): { x: number; y: number }[] {
  const eaten = Math.round((1 - Math.min(1, Math.max(0, fill))) * 6);
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < eaten; i++) {
    const a = -0.35 + i * 0.62;
    out.push({ x: 0.5 + Math.cos(a) * 0.44, y: 0.5 - Math.sin(a) * 0.44 });
  }
  return out;
}

export function buildHeldFood(key: string, icon: string): HeldFood {
  const group = new THREE.Group();
  group.name = `food-${key}`;
  let fill = 1;
  const texture = canvasTexture(SIZE, SIZE, (c) => draw(c, icon, fill));
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  sprite.scale.setScalar(0.42);
  sprite.position.y = 0.16;
  group.add(sprite);

  return {
    group,
    key,
    setFill(f) {
      if (f === fill) return;
      fill = f;
      const canvas = texture.image as HTMLCanvasElement;
      draw(canvas.getContext('2d')!, icon, fill);
      texture.needsUpdate = true;
    },
  };
}

function draw(c: CanvasRenderingContext2D, icon: string, fill: number): void {
  c.clearRect(0, 0, SIZE, SIZE);
  c.globalCompositeOperation = 'source-over';
  c.font = `${SIZE * 0.78}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(icon, SIZE / 2, SIZE / 2 + 6);
  // Bites out of it: rounded nibbles, cut clean.
  c.globalCompositeOperation = 'destination-out';
  for (const b of biteCenters(fill)) {
    c.beginPath();
    c.arc(b.x * SIZE, b.y * SIZE, SIZE * 0.2, 0, Math.PI * 2);
    c.fill();
  }
  c.globalCompositeOperation = 'source-over';
}
