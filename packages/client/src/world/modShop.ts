/**
 * Chip Customs, the mod shop next to Chip Motors: a brick garage with three roll-up doors, the
 * middle one open to drive into. Inside, a car up on a lift, tools and tires, and a wall of
 * license plates. (It's merged with the rest of the town: see town.ts.)
 */
import { MOD_SHOP, MOD_SHOP_BAY, MOD_SHOP_SPOT } from '@chip-chums/shared';
import * as THREE from 'three';
import { finish } from '../style/finish';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';
import { buildCharacter } from '../characters/character';
import { buildDisplayCar } from './carFleet';
import type { ShopModel } from './shopInterior';

const HEIGHT = 6;
const DOOR_HEIGHT = 4.2;
const PLATES = ['CH1P 01', 'B1G W1N', 'LUCKY 7', 'NOT HOT', 'MEOW', '4CES'];

/** Wrench, the raccoon who does the work, by the bench. */
export function addMechanic(parent: THREE.Object3D): ShopModel {
  const worker = buildCharacter({
    species: 'raccoon',
    fur: '#8f93a3',
    outfit: '#ff7a3d',
    top: 'vest',
    eyewear: 'round',
    eyewearColor: '#2b2440',
  });
  worker.root.position.set(MOD_SHOP_BAY.maxX + 1.6, 0, MOD_SHOP_SPOT.z);
  worker.root.rotation.y = -Math.PI / 2;
  parent.add(worker.root);
  return {
    kind: 'modshop',
    worker,
    blockers: [],
    fadeables: [],
    update: (time) => worker.animate(time, 0),
    greet: (time) => worker.playEmote('wave', time),
    thank: (time) => worker.playEmote('cheer', time),
  };
}

export function addModShop(g: THREE.Group): void {
  const { minX, maxX, minZ, maxZ } = MOD_SHOP;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const front = maxZ;
  const brick = finish(toon('#5a4a78'), 'brick');
  const trim = toon('#ff7a3d');
  const steel = toon('#c9c4dc');
  const dark = toon('#2f2840');
  const glow = noOutline(new THREE.MeshBasicMaterial({ color: '#a8977a' }));
  const block = (
    [w, h, d]: [number, number, number],
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
  ) => addMesh(g, new THREE.BoxGeometry(w, h, d), material, { x, y, z });
  const ground = (r: typeof MOD_SHOP, material: THREE.Material, y: number) => {
    const m = addMesh(g, new THREE.PlaneGeometry(r.maxX - r.minX, r.maxZ - r.minZ), material, {
      x: (r.minX + r.maxX) / 2,
      y,
      z: (r.minZ + r.maxZ) / 2,
    });
    m.rotation.x = -Math.PI / 2;
    m.castShadow = false;
  };

  // The floor, and the drive out across the sidewalk.
  ground(MOD_SHOP, noOutline(finish(toon('#8d889f'), 'concrete')), 0.02);
  ground({ ...MOD_SHOP_BAY, minZ: front }, noOutline(finish(toon('#a29eb4'), 'concrete')), 0.03);

  // Walls and roof: the camera stays in here with you.
  const wall = (...args: Parameters<typeof block>) => {
    block(...args).userData.blocker = true;
  };
  wall([width, HEIGHT, 0.4], brick, cx, HEIGHT / 2, minZ);
  for (const x of [minX, maxX]) wall([0.4, HEIGHT, depth], brick, x, HEIGHT / 2, cz);
  wall([width + 0.8, 0.5, depth + 0.8], trim, cx, HEIGHT + 0.25, cz);
  // The front: brick either side of the open door, each with a door that's shut.
  const { minX: left, maxX: right } = MOD_SHOP_BAY;
  for (const [a, b] of [
    [minX, left],
    [right, maxX],
  ] as const) {
    const mid = (a + b) / 2;
    wall([b - a, HEIGHT, 0.4], brick, mid, HEIGHT / 2, front);
    block([4, 3.4, 0.08], steel, mid, 1.7, front + 0.22);
    for (let y = 0.68; y < 3.3; y += 0.68) block([4, 0.05, 0.05], dark, mid, y, front + 0.28);
    block([4.4, 0.2, 0.2], trim, mid, 3.5, front + 0.25);
  }
  wall([right - left, HEIGHT - DOOR_HEIGHT, 0.4], brick, cx, (HEIGHT + DOOR_HEIGHT) / 2, front);
  block([right - left + 0.3, 0.25, 0.5], trim, cx, DOOR_HEIGHT, front);
  // Striped posts either side of the way in.
  for (const x of [left - 0.1, right + 0.1])
    for (let i = 0; i < 6; i++)
      block([0.22, 0.7, 0.5], i % 2 ? dark : toon('#ffc83d'), x, 0.35 + i * 0.7, front);

  // Where they work on your car: a yellow box on the floor.
  const yellow = noOutline(toon('#ffc83d'));
  for (const s of [-1, 1]) {
    const line = { minX: MOD_SHOP_SPOT.x + s * 2.4 - 0.08, maxX: MOD_SHOP_SPOT.x + s * 2.4 + 0.08 };
    ground({ ...line, minZ: 5, maxZ: 12 }, yellow, 0.035);
  }
  // Strip lights: dim, and not right over the bay, where the camera would be in the glare.
  for (const x of [minX + 3.2, maxX - 3.2])
    block([0.25, 0.1, 8], glow, x, HEIGHT - 0.25, cz).castShadow = false;

  // On the left, a car up on a lift, halfway through its makeover.
  const liftX = minX + 3.1;
  for (const s of [-1, 1]) block([0.3, 3.6, 0.5], trim, liftX + s * 1.6, 1.8, cz - 0.5);
  block([3, 0.15, 3.4], steel, liftX, 1.5, cz - 0.5);
  const car = buildDisplayCar('roadster', '#b07be0');
  car.position.set(liftX, 1.58, cz - 0.5);
  g.add(car);

  // On the right, a tool chest, a workbench of spray cans, and stacks of tires.
  const red = toon('#e8414b');
  block([1, 1.5, 2.2], red, maxX - 0.8, 0.75, 4);
  for (const y of [0.4, 0.75, 1.1]) block([0.05, 0.05, 1.9], steel, maxX - 1.32, y, 4);
  block([1, 0.12, 3.4], toon('#9a6a3c'), maxX - 0.8, 1, 7.6);
  for (const z of [6.1, 9.1]) block([0.8, 1, 0.12], dark, maxX - 0.8, 0.5, z);
  ['#ff5fa2', '#4fd8ff', '#ffc83d', '#7be08a', '#b07be0'].forEach((color, i) =>
    addMesh(g, new THREE.CylinderGeometry(0.12, 0.12, 0.4, 10), toon(color), {
      x: maxX - 0.8,
      y: 1.26,
      z: 6.5 + i * 0.55,
    }),
  );
  const rubber = toon('#28242f');
  for (const [z, high] of [
    [11, 4],
    [12.6, 3],
  ] as const)
    for (let i = 0; i < high; i++)
      addMesh(g, new THREE.TorusGeometry(0.42, 0.2, 8, 16), rubber, {
        x: maxX - 1.1,
        y: 0.2 + i * 0.38,
        z,
      }).rotation.x = Math.PI / 2;

  // The back wall: plates, new and nearly new.
  const plates = canvasTexture(768, 256, (c, w, h) => {
    c.fillStyle = '#2f2840';
    c.fillRect(0, 0, w, h);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 42px ${FONT}`;
    PLATES.forEach((text, i) => {
      const x = 20 + (i % 3) * 248;
      const y = 16 + Math.floor(i / 3) * 118;
      c.beginPath();
      c.roundRect(x, y, 232, 104, 14);
      c.fillStyle = i % 2 ? '#ffe9a8' : '#ffffff';
      c.fill();
      c.lineWidth = 6;
      c.strokeStyle = '#4b8bff';
      c.stroke();
      c.fillStyle = '#1e3a8a';
      c.fillText(text, x + 116, y + 54);
    });
  });
  addMesh(
    g,
    new THREE.PlaneGeometry(6, 2),
    noOutline(new THREE.MeshBasicMaterial({ map: plates })),
    {
      x: cx,
      y: 2.6,
      z: minZ + 0.23,
    },
  ).castShadow = false;

  // The sign on the roof.
  const sign = canvasTexture(768, 160, (c, w, h) => {
    c.beginPath();
    c.roundRect(6, 6, w - 12, h - 12, 36);
    c.fillStyle = '#2a1838';
    c.fill();
    c.lineWidth = 8;
    c.strokeStyle = '#ff7a3d';
    c.stroke();
    c.font = `900 78px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.gold;
    c.fillText('🔧 CHIP CUSTOMS', w / 2, h / 2 + 4);
  });
  addMesh(
    g,
    new THREE.PlaneGeometry(13, 2.7),
    noOutline(new THREE.MeshBasicMaterial({ map: sign, transparent: true })),
    { x: cx, y: HEIGHT + 1.9, z: front - 0.5 },
  ).castShadow = false;
}
