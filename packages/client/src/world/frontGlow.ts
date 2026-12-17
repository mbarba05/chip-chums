/**
 * The casino front's showier bits: tall "CASINO" blade signs on the corners,
 * framed in chasing bulbs, and two searchlights sweeping the sky from the roof.
 */
import * as THREE from 'three';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';
import type { MarqueeBulbs } from './outside';

/** How far a blade sign sticks out from the wall, and how tall it is. */
const BLADE_OUT = 1.5;
const BLADE_BOTTOM = 2.7;
const BLADE_TOP = 8.7;

/** A blade sign at `x`, sticking out from the wall's front face at `front`. */
export function addBladeSign(g: THREE.Group, x: number, front: number, bulbs: MarqueeBulbs): void {
  const h = BLADE_TOP - BLADE_BOTTOM;
  const y = (BLADE_BOTTOM + BLADE_TOP) / 2;
  const z = front + BLADE_OUT / 2 + 0.05;
  const tex = canvasTexture(192, 768, (c, w, hh) => {
    c.fillStyle = PALETTE.night;
    c.fillRect(0, 0, w, hh);
    c.lineWidth = 10;
    c.strokeStyle = PALETTE.neonPink;
    c.shadowColor = PALETTE.neonPink;
    c.shadowBlur = 18;
    c.strokeRect(14, 14, w - 28, hh - 28);
    c.font = `900 108px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.shadowColor = '#ffb13b';
    c.shadowBlur = 24;
    c.fillStyle = PALETTE.cream;
    const letters = 'CASINO';
    letters.split('').forEach((l, i) => c.fillText(l, w / 2, 70 + (i * (hh - 140)) / 5));
  });
  // The body, and a sign face on each side (just proud of it, so they don't flicker).
  addMesh(g, new THREE.BoxGeometry(0.3, h, BLADE_OUT), toon(PALETTE.goldDeep), {
    x,
    y,
    z,
  }).castShadow = false;
  const face = noOutline(new THREE.MeshBasicMaterial({ map: tex }));
  for (const side of [-1, 1]) {
    const plane = addMesh(g, new THREE.PlaneGeometry(BLADE_OUT - 0.16, h - 0.16), face, {
      x: x + side * 0.16,
      y,
      z,
    });
    plane.rotation.y = (side * Math.PI) / 2;
    plane.castShadow = plane.receiveShadow = false;
  }
  // A gold cap and foot, and bulbs up the sign's outer edge.
  for (const cy of [BLADE_BOTTOM - 0.1, BLADE_TOP + 0.1])
    addMesh(g, new THREE.BoxGeometry(0.42, 0.2, BLADE_OUT + 0.12), toon(PALETTE.gold), {
      x,
      y: cy,
      z,
    }).castShadow = false;
  const edge = front + BLADE_OUT + 0.14;
  bulbs.line(
    g,
    new THREE.Vector3(x, BLADE_BOTTOM + 0.15, edge),
    new THREE.Vector3(x, BLADE_TOP - 0.15, edge),
    0.45,
  );
}

/** A beam of light from a searchlight on the roof, sweeping round the sky. */
export class Searchlight {
  readonly root = new THREE.Group();
  private readonly tilt = new THREE.Group();

  constructor(
    x: number,
    y: number,
    z: number,
    private readonly phase: number,
  ) {
    this.root.position.set(x, y, z);
    this.root.add(this.tilt);
    const length = 70;
    const fade = canvasTexture(4, 128, (c, w, h) => {
      // The canvas's top is the beam's far end (uv v = 1).
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(255, 240, 200, 0)');
      g.addColorStop(0.6, 'rgba(255, 240, 200, 0.12)');
      g.addColorStop(1, 'rgba(255, 244, 214, 0.42)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    });
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 0.35, length, 20, 1, true).translate(0, length / 2, 0),
      noOutline(
        new THREE.MeshBasicMaterial({
          map: fade,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          fog: false,
        }),
      ),
    );
    beam.castShadow = beam.receiveShadow = false;
    beam.renderOrder = 2;
    this.tilt.add(beam);
    // The lamp it shines from.
    const lamp = addMesh(
      this.root,
      new THREE.CylinderGeometry(0.5, 0.6, 0.7, 14),
      toon('#2a1838'),
      {
        y: 0.35,
      },
    );
    lamp.castShadow = false;
    addMesh(
      this.root,
      new THREE.CircleGeometry(0.42, 16),
      noOutline(new THREE.MeshBasicMaterial({ color: '#fff6c8' })),
      { y: 0.71 },
    ).rotation.x = -Math.PI / 2;
  }

  update(time: number): void {
    // Lean out from upright, swinging round and nodding.
    this.tilt.rotation.z = 0.42 + Math.sin(time * 0.37 + this.phase) * 0.14;
    this.root.rotation.y = time * 0.28 + this.phase;
  }
}
