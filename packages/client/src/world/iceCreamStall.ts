/** The ice cream stall on the pier: tubs in a glass-topped freezer, and someone to scoop. */
import { ICE_CREAM } from '@chip-chums/shared';
import * as THREE from 'three';
import { SCOOPS } from '../characters/coneHeld';
import { buildCharacter } from '../characters/character';
import { addMesh, canvasTexture, noOutline, toon } from '../style/toon';
import { board } from './signBoard';

const { x: X, front, wide, deep } = ICE_CREAM;
/** Past this far you can't make out who's serving (m). */
const SEEN = 90;

/** The stall itself, which stands still. It opens toward +z. */
export function addIceCreamStall(g: THREE.Group): void {
  const cream = toon('#fff1d6');
  const mint = toon('#8fe3c8');
  const pink = toon('#ff8fb1');
  const mid = front - deep / 2;
  const box = (
    m: THREE.Material,
    [w, h, d]: [number, number, number],
    at: { x: number; y: number; z: number },
  ) => addMesh(g, new THREE.BoxGeometry(w, h, d), m, at);
  // Back, sides and roof.
  box(cream, [wide, 3, 0.12], { x: X, y: 1.5, z: front - deep });
  for (const s of [-1, 1]) {
    box(mint, [0.12, 3, deep], { x: X + (s * wide) / 2, y: 1.5, z: mid });
    box(pink, [0.16, 3, 0.16], { x: X + (s * wide) / 2, y: 1.5, z: front });
  }
  box(pink, [wide + 0.3, 0.12, deep + 0.3], { x: X, y: 3.05, z: mid });
  // The counter, in stripes, with the tubs sunk in the top.
  for (let i = 0; i < 9; i++)
    box(i % 2 ? cream : pink, [wide / 9, 0.92, 0.8], {
      x: X - wide / 2 + ((i + 0.5) * wide) / 9,
      y: 0.46,
      z: front - 0.4,
    });
  box(toon('#dfe6ee'), [wide, 0.08, 0.86], { x: X, y: 0.94, z: front - 0.4 });
  const tubs = [
    SCOOPS.strawberry![0]!,
    SCOOPS.mint![0]!,
    SCOOPS.choc![0]!,
    '#fff3cf',
    '#b58cff',
    '#ffb45e',
  ];
  tubs.forEach((color, i) => {
    const x = X - 1.45 + i * 0.44;
    addMesh(g, new THREE.CylinderGeometry(0.19, 0.19, 0.06, 16), toon('#aab4c4'), {
      x,
      y: 1,
      z: front - 0.42,
    });
    const scoop = addMesh(g, new THREE.SphereGeometry(0.17, 14, 10), toon(color), {
      x,
      y: 1.02,
      z: front - 0.42,
    });
    scoop.scale.y = 0.55;
  });
  // Cones stacked in a jar at the end of the counter, points down.
  addMesh(g, new THREE.CylinderGeometry(0.13, 0.11, 0.2, 14), toon('#4b8bff'), {
    x: X + 1.6,
    y: 1.08,
    z: front - 0.42,
  });
  for (let i = 0; i < 4; i++)
    addMesh(g, new THREE.ConeGeometry(0.1, 0.28, 12), toon(i % 2 ? '#c98a40' : '#d99a4e'), {
      x: X + 1.6,
      y: 1.14 + i * 0.08,
      z: front - 0.42,
    }).rotation.x = Math.PI;
  // The menu, on the back wall.
  const menu = canvasTexture(320, 200, (c, w, h) => {
    c.fillStyle = '#1f4f7a';
    c.fillRect(0, 0, w, h);
    c.textBaseline = 'middle';
    ICE_CREAM.menu.forEach((item, i) => {
      const y = 24 + i * 38;
      c.font = '700 24px sans-serif';
      c.fillStyle = '#ffffff';
      c.textAlign = 'left';
      c.fillText(item.name, 14, y);
      c.fillStyle = '#ffe066';
      c.textAlign = 'right';
      c.fillText(`$${item.price}`, w - 14, y);
    });
  });
  addMesh(
    g,
    new THREE.PlaneGeometry(1.76, 1.1),
    noOutline(new THREE.MeshBasicMaterial({ map: menu })),
    { x: X - 1.05, y: 2, z: front - deep + 0.08 },
  );
  // The striped awning, and the name over it.
  for (let i = 0; i < 8; i++) {
    const strip = box(i % 2 ? cream : pink, [(wide + 0.4) / 8, 0.08, 1.1], {
      x: X - (wide + 0.4) / 2 + ((i + 0.5) * (wide + 0.4)) / 8,
      y: 2.95,
      z: front + 0.4,
    });
    strip.rotation.x = 0.32;
  }
  box(pink, [4.3, 0.94, 0.1], { x: X, y: 3.6, z: front + 0.05 });
  addMesh(
    g,
    new THREE.PlaneGeometry(4.2, 0.84),
    noOutline(new THREE.MeshBasicMaterial({ map: board('ICE CREAM', '#e8414b', 512, 102) })),
    { x: X, y: 3.6, z: front + 0.12 },
  );
  const glow = noOutline(new THREE.MeshBasicMaterial({ color: '#ffe9b0' }));
  for (let i = 0; i < 7; i++)
    addMesh(g, new THREE.SphereGeometry(0.07, 8, 6), glow, {
      x: X - 1.8 + i * 0.6,
      y: 2.9,
      z: front - 0.12,
    }).castShadow = false;
  // A giant cone on the roof, to be seen from the beach.
  addMesh(g, new THREE.ConeGeometry(0.62, 1.7, 16), toon('#d99a4e'), {
    x: X,
    y: 4.35,
    z: mid,
  }).rotation.x = Math.PI;
  [pink, cream, mint].forEach((m, i) =>
    addMesh(g, new THREE.SphereGeometry(0.7 - i * 0.13, 18, 14), m, {
      x: X,
      y: 5.4 + i * 0.62,
      z: mid,
    }),
  );
  addMesh(g, new THREE.SphereGeometry(0.17, 12, 10), toon('#e8414b'), {
    x: X,
    y: 7.15,
    z: mid,
  });
}

/** Who's behind the counter. */
export class IceCreamSeller {
  readonly rig = buildCharacter({
    ...ICE_CREAM.cook,
    top: 'polo',
    hat: 'cap',
    hatColor: '#ffffff',
  });

  constructor(scene: THREE.Scene) {
    this.rig.root.name = 'ice-cream-seller';
    this.rig.root.position.set(X + 0.3, 0, front - 1.3);
    scene.add(this.rig.root);
  }

  update(time: number, you: { x: number; z: number }): void {
    this.rig.root.visible = Math.hypot(you.x - X, you.z - front) < SEEN;
    if (this.rig.root.visible) this.rig.animate(time, 0);
  }
}
