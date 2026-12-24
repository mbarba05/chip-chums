/**
 * Chip Motors, the car dealership: a glass-fronted showroom you can walk round, with cars on
 * turntables (their prices on stands beside them), armchairs to think it over in, and Honest
 * Hal behind his desk at the back. He's up for a chat (see dealershipPanel.ts).
 *
 * The building and what's in it stand still, so they're merged; only Hal moves.
 */
import {
  CAR_MODELS,
  DEALERSHIP,
  SALES_DESK,
  SHOWROOM_DOOR,
  SHOW_CARS,
  SHOW_SOFAS,
  showStand,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { buildCharacter } from '../characters/character';
import { finish, plant } from '../style/finish';
import { mergeStatic } from '../style/merge';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';
import { buildDisplayCar } from './carFleet';
import { buildCouch } from './lounge';
import type { ShopModel } from './shopInterior';

const HEIGHT = 6.5;
const DOOR_HEIGHT = 3.4;
const BLUE = '#2f6fe0';

type Size = [number, number, number];

export function buildShowroom(parent: THREE.Object3D): ShopModel {
  const g = new THREE.Group();
  g.name = 'shop-dealership';
  parent.add(g);
  const still = new THREE.Group();
  g.add(still);
  const { x, width, minZ, maxZ } = DEALERSHIP;
  const depth = maxZ - minZ;
  const cz = (minZ + maxZ) / 2;
  const left = x - width / 2;
  const right = x + width / 2;

  const wall = toon('#f3f0ff');
  const blue = toon(BLUE);
  const navy = toon('#1b2550');
  const gold = toon(PALETTE.gold);
  const steel = toon('#c9c4dc');
  const neon = noOutline(new THREE.MeshBasicMaterial({ color: '#7fc4ff' }));
  const warm = noOutline(new THREE.MeshBasicMaterial({ color: '#ffe9bd' }));
  const block = (size: Size, material: THREE.Material, px: number, y: number, z: number) =>
    addMesh(still, new THREE.BoxGeometry(...size), material, { x: px, y, z });
  const floor = (w: number, d: number, m: THREE.Material, px: number, z: number, y: number) => {
    const mesh = addMesh(still, new THREE.PlaneGeometry(w, d), noOutline(m), { x: px, y, z });
    mesh.rotation.x = -Math.PI / 2;
    mesh.castShadow = false;
    return mesh;
  };
  const picture = (
    w: number,
    h: number,
    map: THREE.Texture,
    at: { x: number; y: number; z: number },
    turn = 0,
  ) => {
    const m = addMesh(
      still,
      new THREE.PlaneGeometry(w, h),
      noOutline(new THREE.MeshBasicMaterial({ map, transparent: true })),
      at,
    );
    m.rotation.y = turn;
    m.castShadow = false;
  };

  // ---------------------------------------------------------------- the building

  block([width, HEIGHT, 0.4], wall, x, HEIGHT / 2, minZ).userData.blocker = true;
  for (const wx of [left, right])
    block([0.4, HEIGHT, depth], wall, wx, HEIGHT / 2, cz).userData.blocker = true;
  // A navy band round the foot of the walls, a gold line over it.
  block([width - 0.5, 1.1, 0.08], navy, x, 0.55, minZ + 0.23);
  block([width - 0.5, 0.08, 0.1], gold, x, 1.14, minZ + 0.24);
  for (const [wx, s] of [
    [left, 1],
    [right, -1],
  ] as const) {
    block([0.08, 1.1, depth - 0.5], navy, wx + s * 0.23, 0.55, cz);
    block([0.1, 0.08, depth - 0.5], gold, wx + s * 0.24, 1.14, cz);
  }
  // The roof: a deep blue edge, with a line of neon under it and a canopy over the door.
  block([width + 1, 0.3, depth + 1], navy, x, HEIGHT + 0.15, cz);
  block([width + 1.2, 0.8, 0.5], blue, x, HEIGHT + 0.25, maxZ + 0.4);
  for (const wx of [left - 0.35, right + 0.35])
    block([0.5, 0.8, depth + 1], blue, wx, HEIGHT + 0.25, cz);
  block([width + 1.2, 0.09, 0.09], neon, x, HEIGHT - 0.2, maxZ + 0.6).castShadow = false;
  const { minX: doorL, maxX: doorR } = SHOWROOM_DOOR;
  block([doorR - doorL + 2, 0.25, 1.3], blue, x, DOOR_HEIGHT + 0.25, maxZ + 0.5);
  block([doorR - doorL + 2, 0.07, 0.07], neon, x, DOOR_HEIGHT + 0.09, maxZ + 1.13).castShadow =
    false;

  // The glass front, either side of the open door and over it.
  const glass = noOutline(
    new THREE.MeshBasicMaterial({
      color: '#bfeaff',
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
  );
  const pane = (a: number, b: number, low: number, high: number) => {
    addMesh(still, new THREE.PlaneGeometry(b - a, high - low), glass, {
      x: (a + b) / 2,
      y: (low + high) / 2,
      z: maxZ - 0.05,
    }).castShadow = false;
  };
  pane(left, doorL, 0, HEIGHT);
  pane(doorR, right, 0, HEIGHT);
  pane(doorL, doorR, DOOR_HEIGHT, HEIGHT);
  for (const [a, b] of [
    [left, doorL],
    [doorR, right],
  ] as const) {
    block([b - a, 0.45, 0.35], navy, (a + b) / 2, 0.22, maxZ);
    for (let i = 0; i <= 3; i++)
      block([0.16, HEIGHT, 0.2], steel, a + ((b - a) * i) / 3, HEIGHT / 2, maxZ);
  }
  block([doorR - doorL, 0.16, 0.2], steel, x, DOOR_HEIGHT, maxZ);

  // ---------------------------------------------------------------- the floor

  const tiles = canvasTexture(
    128,
    128,
    (c, w, h) => {
      c.fillStyle = '#e9e6f4';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#dcd8ec';
      c.fillRect(0, 0, w / 2, h / 2);
      c.fillRect(w / 2, h / 2, w / 2, h / 2);
    },
    [width / 3, depth / 3],
  );
  floor(width - 0.4, depth, finish(toon('#ffffff', { map: tiles }), 'tile'), x, cz, 0.02);
  // A blue runner from the door to the desk, edged in gold, like a racing stripe.
  const runner = maxZ - (SALES_DESK.z + 0.8);
  floor(3.4, runner, toon(PALETTE.gold), x, maxZ - runner / 2, 0.028);
  floor(3, runner, toon(BLUE), x, maxZ - runner / 2, 0.034);

  // ---------------------------------------------------------------- the cars

  for (const show of SHOW_CARS) {
    const { price, name } = CAR_MODELS[show.model];
    const round = (r: number, tall: number, m: THREE.Material) =>
      addMesh(still, new THREE.CylinderGeometry(r, r, tall, 40), m, {
        x: show.x,
        y: tall / 2,
        z: show.z,
      });
    round(2.95, 0.07, neon).castShadow = false;
    round(2.85, 0.12, navy);
    const car = buildDisplayCar(show.model, show.color);
    car.position.set(show.x, 0.12, show.z);
    car.rotation.y = show.rotY;
    still.add(car);
    // Its price, on a stand turned to the aisle and the door.
    const at = showStand(show);
    const turn = Math.sign(x - show.x) * 0.6;
    const card = canvasTexture(256, 176, (c, w, h) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, w, h);
      c.fillStyle = BLUE;
      c.fillRect(0, 0, w, 62);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#ffffff';
      c.font = `900 40px ${FONT}`;
      c.fillText(name.toUpperCase(), w / 2, 33, w - 24);
      c.fillStyle = '#1b2550';
      c.font = `900 66px ${FONT}`;
      c.fillText(`$${price.toLocaleString('en-US')}`, w / 2, 122, w - 24);
    });
    addMesh(still, new THREE.CylinderGeometry(0.24, 0.28, 0.06, 16), steel, { ...at, y: 0.03 });
    addMesh(still, new THREE.CylinderGeometry(0.035, 0.035, 1.1, 8), steel, { ...at, y: 0.55 });
    const board = addMesh(still, new THREE.BoxGeometry(0.98, 0.7, 0.05), navy, { ...at, y: 1.35 });
    board.rotation.y = turn;
    picture(
      0.9,
      0.62,
      card,
      { x: at.x + Math.sin(turn) * 0.035, y: 1.35, z: at.z + Math.cos(turn) * 0.035 },
      turn,
    );
    // A ring of light over it.
    const halo = addMesh(still, new THREE.TorusGeometry(1.7, 0.06, 8, 40), warm, {
      x: show.x,
      y: HEIGHT - 0.8,
      z: show.z,
    });
    halo.rotation.x = Math.PI / 2;
    halo.castShadow = false;
    for (const s of [-1, 1])
      block([0.03, 0.8, 0.03], steel, show.x + s * 1.7, HEIGHT - 0.4, show.z);
  }

  // ---------------------------------------------------------------- the rest of the room

  for (const [i, sofa] of SHOW_SOFAS.entries())
    still.add(buildCouch([{ id: `show-sofa-${i}`, kind: 'couch', height: 0.5, ...sofa }]));
  for (const px of [left + 1.4, right - 1.4]) {
    addMesh(still, new THREE.CylinderGeometry(0.42, 0.32, 0.7, 14), navy, {
      x: px,
      y: 0.35,
      z: minZ + 1.4,
    });
    plant(
      addMesh(still, new THREE.IcosahedronGeometry(0.7, 0), finish(toon('#2fae64'), 'hidden'), {
        x: px,
        y: 1.3,
        z: minZ + 1.4,
      }),
      'potted',
      0.65,
    );
  }
  // Posters down the walls.
  const poster = (big: string, small: string, back: string) =>
    canvasTexture(384, 256, (c, w, h) => {
      c.fillStyle = back;
      c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(255, 255, 255, 0.16)';
      for (let i = 0; i < 5; i++) {
        c.beginPath();
        c.moveTo(i * 100 - 60, h);
        c.lineTo(i * 100 + 60, 0);
        c.lineTo(i * 100 + 90, 0);
        c.lineTo(i * 100 - 30, h);
        c.fill();
      }
      c.strokeStyle = PALETTE.gold;
      c.lineWidth = 12;
      c.strokeRect(6, 6, w - 12, h - 12);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#ffffff';
      c.font = `900 82px ${FONT}`;
      c.fillText(big, w / 2, h * 0.42, w - 50);
      c.font = `800 32px ${FONT}`;
      c.fillText(small, w / 2, h * 0.74, w - 50);
    });
  const walls: Array<[string, string, string]> = [
    ['VROOM!', 'feel the wind in your fur', '#d9344a'],
    ['0% DOWN', '(100% up front)', '#7b4bd1'],
    ['BEEP BEEP', 'horn included, no charge', '#1f8f5a'],
    ['GO FAR', 'or just to the casino', '#d9702b'],
  ];
  walls.forEach(([big, small, back], i) => {
    const onLeft = i < 2;
    picture(
      3.6,
      2.4,
      poster(big, small, back),
      { x: onLeft ? left + 0.23 : right - 0.23, y: 3.3, z: i % 2 ? 9.8 : 1.6 },
      onLeft ? Math.PI / 2 : -Math.PI / 2,
    );
  });

  // Hal's desk: a curved front, a computer, a bell, and a tiny car. His name's over it.
  const { x: dx, z: dz } = SALES_DESK;
  block([3.2, 0.95, 0.8], navy, dx, 0.48, dz);
  block([3.4, 0.09, 1], wall, dx, 1, dz);
  block([3.2, 0.06, 0.03], neon, dx, 0.72, dz + 0.42).castShadow = false;
  block([0.62, 0.42, 0.05], steel, dx - 1, 1.36, dz - 0.05);
  block([0.12, 0.16, 0.12], steel, dx - 1, 1.1, dz - 0.05);
  addMesh(still, new THREE.SphereGeometry(0.09, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), gold, {
    x: dx + 0.55,
    y: 1.05,
    z: dz + 0.2,
  });
  const toy = buildDisplayCar('bubble', '#e8414b');
  toy.scale.setScalar(0.13);
  toy.position.set(dx + 1.15, 1.05, dz);
  toy.rotation.y = 0.9;
  still.add(toy);
  const sign = (
    w: number,
    h: number,
    text: string,
    font: number,
    [back, edge, ink]: [string, string, string],
  ) =>
    canvasTexture(w, h, (c) => {
      c.beginPath();
      c.roundRect(6, 6, w - 12, h - 12, h * 0.22);
      c.fillStyle = back;
      c.fill();
      c.lineWidth = 8;
      c.strokeStyle = edge;
      c.stroke();
      c.font = `900 ${font}px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = ink;
      c.fillText(text, w / 2, h / 2 + 4, w - 40);
    });
  picture(8, 1.5, sign(768, 144, 'HONEST HAL’S DEALS', 74, ['#1b2550', '#7fc4ff', '#ffffff']), {
    x,
    y: 4.4,
    z: minZ + 0.24,
  });

  // ---------------------------------------------------------------- on the roof

  const top = HEIGHT + 0.65;
  picture(13, 2.7, sign(768, 160, 'CHIP MOTORS', 100, [BLUE, PALETTE.gold, '#ffffff']), {
    x: x + 2,
    y: top + 1.4,
    z: maxZ + 0.3,
  });
  for (const px of [-3.5, 7.5]) block([0.2, 2.2, 0.2], steel, x + px, top + 1, maxZ);
  // One of the cars, up on a post beside the sign, nose in the air.
  addMesh(still, new THREE.CylinderGeometry(0.2, 0.3, 1.2, 12), steel, {
    x: x - 8,
    y: top + 0.3,
    z: maxZ - 1.6,
  });
  const high = buildDisplayCar('roadster', '#ffb000');
  high.position.set(x - 8, top + 0.9, maxZ - 1.6);
  high.rotation.set(-0.22, 0.7, 0, 'YXZ');
  still.add(high);
  // Bunting: little flags strung along the front.
  const colors = ['#e8414b', '#ffc83d', '#4b8bff', '#2fae64'];
  for (let i = 0; i < 18; i++) {
    const flag = addMesh(
      still,
      new THREE.ConeGeometry(0.24, 0.5, 3),
      noOutline(toon(colors[i % colors.length]!)),
      { x: left + 0.8 + i * ((width - 1.6) / 17), y: HEIGHT - 0.55, z: maxZ + 0.45 },
    );
    flag.rotation.x = Math.PI;
    flag.castShadow = false;
  }

  const blockers: THREE.Object3D[] = mergeStatic(still);

  const lamp = new THREE.PointLight('#fff1d6', 42, 26, 1.4);
  lamp.position.set(x, HEIGHT - 0.9, cz);
  g.add(lamp);

  // Honest Hal: a fox in a sharp blue blazer.
  const hal = buildCharacter({
    species: 'fox',
    fur: '#d9652a',
    outfit: BLUE,
    top: 'blazer',
    fit: 'slim',
    facial: 'handlebar',
    hairColor: '#6b3f22',
  });
  hal.root.position.set(dx, 0, dz - 1.15);
  g.add(hal.root);

  return {
    kind: 'dealership',
    worker: hal,
    blockers,
    fadeables: [],
    update: (time) => hal.animate(time, 0),
    greet: (time) => hal.playEmote('wave', time),
    thank: (time) => hal.playEmote('cheer', time),
  };
}
