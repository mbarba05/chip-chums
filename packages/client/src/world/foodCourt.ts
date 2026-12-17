/**
 * The Food Court's furniture: six stalls (a counter, a striped awning, a
 * menu board and a cook behind it), and café tables with chairs you can sit
 * on. The room itself (floor, walls, doorway) is a wing: see wing.ts.
 */
import {
  CAFE_TABLES,
  FOOD_STALLS,
  FOOD_STALL_SPOTS,
  localPoint,
  type AreaLayout,
  type FoodStall,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { markDynamic, mergeStatic } from '../style/merge';
import { buildCharacter, type CharacterRig } from '../characters/character';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';

export interface FoodCourtModel {
  /** The cook at each stall, by stall id. */
  cooks: Map<string, CharacterRig>;
  /** The stalls' back and side walls: the camera stays in front of them. */
  blockers: THREE.Object3D[];
  update(time: number): void;
  greet(stall: string, time: number): void;
  thank(stall: string, time: number): void;
}

const COOK_HATS = {
  pizza: 'beret',
  burger: 'cap',
  noodles: 'headband',
  tacos: 'cowboy',
  scoops: 'party',
  coffee: 'beanie',
} as const;

export function buildFoodCourt(parent: THREE.Object3D, layout: AreaLayout): FoodCourtModel {
  const g = new THREE.Group();
  g.name = 'food-court';
  parent.add(g);
  const cooks = new Map<string, CharacterRig>();
  const blockers: THREE.Object3D[] = [];
  for (const spot of FOOD_STALL_SPOTS) {
    const stall = FOOD_STALLS.find((s) => s.id === spot.stall)!;
    const group = buildStall(stall, blockers);
    group.position.set(spot.x, 0, spot.z);
    group.rotation.y = spot.rotY;
    g.add(group);
    const cook = buildCharacter({
      ...stall.cook,
      top: stall.id === 'coffee' ? 'polo' : 'tee',
      hat: COOK_HATS[stall.id as keyof typeof COOK_HATS] ?? 'cap',
      hatColor: '#f5f5f5',
    });
    const at = localPoint(spot, 0.6, -0.8);
    cook.root.position.set(at.x, 0, at.z);
    cook.root.rotation.y = spot.rotY;
    g.add(cook.root);
    cooks.set(stall.id, cook);
  }
  CAFE_TABLES.forEach((t, i) => addTable(g, t.x, t.z, i));
  for (const seat of layout.seats)
    if (seat.kind === 'chair') addChair(g, seat.x, seat.z, seat.rotY);
  // Hanging lights over the tables.
  for (const t of CAFE_TABLES) {
    addMesh(g, new THREE.CylinderGeometry(0.02, 0.02, 3, 4), toon(PALETTE.ink), {
      x: t.x,
      y: 8,
      z: t.z,
    });
    addMesh(
      g,
      new THREE.ConeGeometry(0.5, 0.45, 14, 1, true),
      noOutline(toon('#ffd84d', { side: THREE.DoubleSide })),
      {
        x: t.x,
        y: 6.3,
        z: t.z,
      },
    );
    addMesh(
      g,
      new THREE.SphereGeometry(0.16, 10, 8),
      noOutline(new THREE.MeshBasicMaterial({ color: '#fff6c8' })),
      {
        x: t.x,
        y: 6.15,
        z: t.z,
      },
    );
  }
  // Everything but the cooks stands still: merge it (hundreds of meshes into a few).
  for (const cook of cooks.values()) markDynamic(cook.root);
  for (const b of blockers) b.userData.blocker = true;
  blockers.splice(0, blockers.length, ...mergeStatic(g));
  const light = new THREE.PointLight('#ffe2b0', 40, 26, 1.4);
  light.position.set(CAFE_TABLES[2]!.x, 7, (CAFE_TABLES[0]!.z + CAFE_TABLES[1]!.z) / 2);
  g.add(light);
  return {
    cooks,
    blockers,
    update(time) {
      for (const c of cooks.values()) c.animate(time, 0);
    },
    greet: (stall, time) => cooks.get(stall)?.playEmote('wave', time),
    thank: (stall, time) => cooks.get(stall)?.playEmote('cheer', time),
  };
}

/** A stall in its own space: the counter's front faces +z, the cook stands behind (-z). */
function buildStall(stall: FoodStall, blockers: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  const body = toon(stall.color);
  const top = toon('#f5f0e6');
  // The counter, and a back wall with shelves.
  addMesh(g, new THREE.BoxGeometry(4.2, 1.05, 0.9), body, { y: 0.525 });
  addMesh(g, new THREE.BoxGeometry(4.4, 0.1, 1.05), top, { y: 1.1 });
  // (The stall stands 1.4 out from the room's edge: its back wall stays just inside.)
  blockers.push(addMesh(g, new THREE.BoxGeometry(4.4, 4.2, 0.25), body, { y: 2.1, z: -1.2 }));
  for (const x of [-2.1, 2.1])
    blockers.push(addMesh(g, new THREE.BoxGeometry(0.2, 4.2, 1.3), body, { x, y: 2.1, z: -0.55 }));
  // A striped awning over the counter.
  const stripes = canvasTexture(128, 32, (c, w, h) => {
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 ? stall.awning : '#fff7e8';
      c.fillRect((i * w) / 8, 0, w / 8, h);
    }
  });
  const awning = addMesh(
    g,
    new THREE.BoxGeometry(4.6, 0.12, 1.8),
    toon('#ffffff', { map: stripes }),
    {
      y: 3.5,
      z: 0.1,
    },
  );
  awning.rotation.x = 0.3;
  blockers.push(awning);
  // The name above, and the menu on the back wall.
  const sign = canvasTexture(512, 112, (c, w, h) => {
    c.beginPath();
    c.roundRect(6, 6, w - 12, h - 12, 24);
    c.fillStyle = PALETTE.night;
    c.fill();
    c.lineWidth = 6;
    c.strokeStyle = stall.awning;
    c.stroke();
    c.font = `900 58px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.cream;
    c.fillText(stall.name, w / 2, h / 2 + 3, w - 30);
  });
  addMesh(
    g,
    new THREE.PlaneGeometry(4, 0.88),
    noOutline(new THREE.MeshBasicMaterial({ map: sign, transparent: true })),
    {
      y: 4.5,
      z: 0.2,
    },
  );
  const menu = canvasTexture(256, 160, (c, w, h) => {
    c.fillStyle = '#1f2a24';
    c.fillRect(0, 0, w, h);
    c.font = `700 22px ${FONT}`;
    c.textBaseline = 'middle';
    stall.menu.forEach((item, i) => {
      const y = 30 + i * 42;
      c.fillStyle = '#ffffff';
      c.textAlign = 'left';
      c.fillText(`${item.icon} ${item.name}`, 12, y);
      c.fillStyle = '#ffe066';
      c.textAlign = 'right';
      c.fillText(`$${item.price}`, w - 12, y);
    });
  });
  addMesh(
    g,
    new THREE.PlaneGeometry(1.9, 1.2),
    noOutline(new THREE.MeshBasicMaterial({ map: menu })),
    {
      x: -0.9,
      y: 2.5,
      z: -1.06,
    },
  );
  // A few things on the counter: a till and a little display of the food.
  addMesh(g, new THREE.BoxGeometry(0.5, 0.3, 0.4), toon(PALETTE.ink), { x: 1.4, y: 1.3 });
  stall.menu.forEach((item, i) => {
    const plate = addMesh(g, new THREE.CylinderGeometry(0.22, 0.22, 0.03, 14), toon('#ffffff'), {
      x: -1.4 + i * 0.6,
      y: 1.17,
      z: 0.15,
    });
    plate.castShadow = false;
    addMesh(g, new THREE.SphereGeometry(0.14, 10, 8), toon(FOOD_TINTS[item.id] ?? stall.awning), {
      x: -1.4 + i * 0.6,
      y: 1.27,
      z: 0.15,
    }).scale.set(1, 0.6, 1);
  });
  return g;
}

/** A rough color for each food, for the little plates on the counter. */
export const FOOD_TINTS: Record<string, string> = {
  slice: '#ffc83d',
  pie: '#e04a4a',
  burger: '#a0703a',
  fries: '#ffd66b',
  hotdog: '#d9344a',
  ramen: '#ffe7b0',
  dumplings: '#f5f0e6',
  sushi: '#ff8fb1',
  taco: '#e8a33a',
  burrito: '#e8c690',
  cone: '#ffd1e3',
  sundae: '#b58cff',
  cake: '#ff8fb1',
  coffee: '#6b3f22',
  donut: '#ff7aa8',
  cookie: '#c98b52',
};

function addTable(g: THREE.Object3D, x: number, z: number, i: number): void {
  const tops = ['#ff8fb1', '#6fd3ff', '#ffd66b', '#7be08a'];
  addMesh(g, new THREE.CylinderGeometry(0.75, 0.75, 0.08, 24), toon(tops[i % tops.length]!), {
    x,
    y: 0.82,
    z,
  });
  addMesh(g, new THREE.CylinderGeometry(0.07, 0.07, 0.8, 8), toon('#c9ccd8'), { x, y: 0.41, z });
  addMesh(g, new THREE.CylinderGeometry(0.35, 0.4, 0.05, 14), toon('#c9ccd8'), { x, y: 0.03, z });
  // A napkin holder and a little vase.
  addMesh(g, new THREE.BoxGeometry(0.2, 0.16, 0.1), toon('#c9ccd8'), { x: x + 0.2, y: 0.94, z });
  addMesh(g, new THREE.CylinderGeometry(0.06, 0.05, 0.18, 8), toon('#6fd3ff'), {
    x: x - 0.2,
    y: 0.95,
    z,
  });
  addMesh(g, new THREE.SphereGeometry(0.08, 8, 6), toon('#ff5fb0'), { x: x - 0.2, y: 1.1, z });
}

/** A café chair; `rotY` is the way a seated critter faces (toward the table). */
function addChair(g: THREE.Object3D, x: number, z: number, rotY: number): void {
  const chair = new THREE.Group();
  chair.position.set(x, 0, z);
  chair.rotation.y = rotY;
  g.add(chair);
  const seat = toon('#d9344a');
  const metal = toon('#c9ccd8');
  addMesh(chair, new THREE.BoxGeometry(0.6, 0.08, 0.6), seat, { y: 0.5 });
  addMesh(chair, new THREE.BoxGeometry(0.6, 0.6, 0.08), seat, { y: 0.85, z: -0.28 });
  for (const [lx, lz] of [
    [-0.25, -0.25],
    [0.25, -0.25],
    [-0.25, 0.25],
    [0.25, 0.25],
  ] as const)
    addMesh(chair, new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), metal, {
      x: lx,
      y: 0.25,
      z: lz,
    });
}
