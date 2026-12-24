/**
 * The tree with the heart cut in it, behind the fountain in Chip Park. Press E and you lean in
 * for a close look: the carving glows with a slow heartbeat, hearts float up round it and a
 * music box plays. E again (or walking off) and you step back.
 */
import * as THREE from 'three';
import type { CameraShot } from '../engine/orbitCamera';
import { canvasTexture, noOutline } from '../style/toon';
import { HEART_TREE, HEART_Y, glowCarvings } from './carving';
import type { InteractionPoint } from './interactions';

/** Where you stand to look at it: on the fountain's side. */
export const HEART_POINT: InteractionPoint = {
  id: 'heart-tree',
  kind: 'heart',
  x: HEART_TREE.x,
  z: HEART_TREE.z - 1.7,
  radius: 1.9,
  label: 'look at the carving',
  detail: 'Somebody was here…',
  level: 0,
};
const LEAVE: InteractionPoint = { ...HEART_POINT, label: 'step back', detail: 'or walk away' };

const SHOT: CameraShot = {
  position: new THREE.Vector3(HEART_TREE.x + 0.05, HEART_Y + 0.12, HEART_TREE.z - 2),
  lookAt: new THREE.Vector3(HEART_TREE.x, HEART_Y + 0.03, HEART_TREE.z - 0.3),
};
/** Seconds for the hearts to come and go. */
const FADE = 1.2;
const BEAT = 1.5;
const COLORS = ['#ff5c8a', '#ff8fb3', '#ff3b5c', '#ffd1e0', '#ffc46b'];

/** A slow heartbeat, 0 to 1: lub-dub, then a rest. */
export function heartbeat(time: number): number {
  const t = (time % BEAT) / BEAT;
  const thump = (at: number, size: number) => size * Math.exp(-(((t - at) / 0.07) ** 2));
  return Math.min(1, thump(0.15, 1) + thump(0.38, 0.65));
}

/** A heart: filled in, or just its outline. */
const heartTexture = (filled: boolean) =>
  canvasTexture(128, 128, (c) => {
    c.beginPath();
    c.moveTo(64, 112);
    c.bezierCurveTo(8, 70, 8, 18, 38, 18);
    c.bezierCurveTo(52, 18, 62, 28, 64, 40);
    c.bezierCurveTo(66, 28, 76, 18, 90, 18);
    c.bezierCurveTo(120, 18, 120, 70, 64, 112);
    c.shadowColor = '#ffffff';
    c.shadowBlur = 10;
    if (filled) {
      c.fillStyle = '#ffffff';
      c.fill();
    } else {
      c.lineWidth = 5;
      c.strokeStyle = '#ffffff';
      c.stroke();
    }
  });

interface Floater {
  sprite: THREE.Sprite;
  x: number;
  z: number;
  size: number;
  seconds: number;
  offset: number;
}

export class LoveTree {
  readonly group = new THREE.Group();
  looking = false;
  private readonly floaters: Floater[] = [];
  private readonly ripples: THREE.Sprite[] = [];
  /** How much of it is showing, 0 to 1. */
  private love = 0;
  private time = 0;
  /** Where you were when you leaned in. */
  private from = { x: 0, z: 0 };

  constructor() {
    this.group.name = 'love-tree';
    this.group.visible = false;
    this.group.position.set(HEART_TREE.x, 0, HEART_TREE.z);
    const sprite = (map: THREE.Texture, color: string) => {
      const s = new THREE.Sprite(
        noOutline(new THREE.SpriteMaterial({ map, color, transparent: true, depthWrite: false })),
      );
      this.group.add(s);
      return s;
    };
    const full = heartTexture(true);
    for (let i = 0; i < 34; i++) {
      // Most go up either side of the trunk, clear of the letters; a few little ones cross it.
      const across = i % 6 === 0;
      const side = i % 2 ? 1 : -1;
      this.floaters.push({
        sprite: sprite(full, COLORS[i % COLORS.length]!),
        x: across ? (Math.random() - 0.5) * 0.5 : side * (0.34 + Math.random() * 0.5),
        z: -0.45 - Math.random() * 0.5,
        size: across ? 0.04 : 0.05 + Math.random() * 0.08,
        seconds: 4 + Math.random() * 3,
        offset: Math.random(),
      });
    }
    const outline = heartTexture(false);
    for (let i = 0; i < 2; i++) this.ripples.push(sprite(outline, '#ff8fb3'));
  }

  /** Lean in. */
  look(at: { x: number; z: number }): CameraShot {
    this.looking = true;
    this.time = 0;
    this.from = { x: at.x, z: at.z };
    return SHOT;
  }

  /** Step back; the shot to let go of. */
  leave(): CameraShot {
    this.looking = false;
    return SHOT;
  }

  /** Whether you've wandered off (or been carried off) since leaning in. */
  gone(at: { x: number; z: number }): boolean {
    return Math.hypot(at.x - this.from.x, at.z - this.from.z) > 0.05;
  }

  get prompt(): InteractionPoint {
    return LEAVE;
  }

  update(dt: number): void {
    if (!this.looking && this.love === 0) return;
    this.time += dt;
    this.love = THREE.MathUtils.clamp(this.love + (this.looking ? dt : -dt) / FADE, 0, 1);
    this.group.visible = this.love > 0;
    const beat = heartbeat(this.time);
    glowCarvings(this.love * (0.35 + 0.65 * beat));
    for (const f of this.floaters) {
      const t = (this.time / f.seconds + f.offset) % 1;
      f.sprite.position.set(
        f.x + Math.sin((t * 2 + f.offset) * Math.PI * 2) * 0.07,
        HEART_Y - 0.9 + t * 1.9,
        f.z,
      );
      f.sprite.scale.setScalar(f.size * (1 + 0.15 * beat));
      f.sprite.material.rotation = Math.sin((t * 1.5 + f.offset) * Math.PI * 2) * 0.3;
      f.sprite.material.opacity = this.love * Math.sin(t * Math.PI) * 0.95;
    }
    // Each beat sends an outline of the heart rippling out from the bark.
    this.ripples.forEach((s, i) => {
      const t = ((((this.time / BEAT - 0.15) / 2 + i / 2) % 1) + 1) % 1;
      s.position.set(0, HEART_Y, -0.42);
      s.scale.setScalar(0.55 + t * 1.1);
      s.material.opacity = this.love * (1 - t) ** 2 * 0.6;
    });
  }
}
