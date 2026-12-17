/**
 * The bar: a long wooden counter with stools, shelves of glowing bottles, beer
 * taps, a neon sign, and a bartender who waves you over and slides your drink
 * across. Like the cashier, the bartender is scenery each client draws.
 */
import { BAR_STOOL_X, BAR_STOOL_Z, type StationLayout } from '@chip-chums/shared';
import * as THREE from 'three';
import { markDynamic, mergeStatic } from '../style/merge';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildCharacter, type CharacterRig } from '../characters/character';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';

export interface BarModel {
  group: THREE.Group;
  bartender: CharacterRig;
  /** Seats along the counter, in world space (NPCs sit here later). */
  stools: THREE.Vector3[];
  update(time: number): void;
  greet(time: number): void;
  serve(time: number): void;
}

const box = (w: number, h: number, d: number, r = 0.06) => new RoundedBoxGeometry(w, h, d, 3, r);
const BOTTLE_COLORS = ['#5fd38d', '#ff9f3a', '#8e1b3a', '#ffd84d', '#4b8bff', '#ff7aa8', '#c9741f'];

export function buildBar(station: StationLayout): BarModel {
  const g = new THREE.Group();
  g.name = station.id;
  g.position.set(station.x, 0, station.z);
  g.rotation.y = station.rotY;

  const wood = toon(PALETTE.wood);
  const dark = toon(PALETTE.woodDark);
  const gold = toon(PALETTE.gold);

  // Back wall with a mirror-ish panel and three shelves of bottles.
  addMesh(g, box(7.4, 4.2, 0.25), toon('#2c1a40'), { y: 2.1, z: -1.35 });
  addMesh(g, box(6.6, 2.0, 0.05, 0.02), noOutline(toon('#6b5a8e')), { y: 2.35, z: -1.2 });
  for (const [i, y] of [1.45, 2.15, 2.85].entries()) {
    addMesh(g, box(6.8, 0.08, 0.4, 0.02), wood, { y, z: -1.05 });
    for (let k = 0; k < 13; k++) {
      const x = -3.1 + k * 0.52 + (i % 2) * 0.2;
      const color = BOTTLE_COLORS[(k * 3 + i) % BOTTLE_COLORS.length]!;
      const tall = 0.32 + ((k + i) % 3) * 0.06;
      const mat = noOutline(
        new THREE.MeshToonMaterial({ color, emissive: color, emissiveIntensity: 0.35 }),
      );
      addMesh(g, new THREE.CylinderGeometry(0.07, 0.08, tall, 8), mat, {
        x,
        y: y + 0.04 + tall / 2,
        z: -1.05,
      });
      addMesh(g, new THREE.CylinderGeometry(0.025, 0.035, 0.1, 6), mat, {
        x,
        y: y + 0.09 + tall,
        z: -1.05,
      });
    }
  }

  // The counter: dark wood front, gold foot rail, polished top.
  addMesh(g, box(7.2, 1.15, 0.9), dark, { y: 0.58, z: 0.25 });
  addMesh(g, box(7.4, 0.12, 1.15), wood, { y: 1.2, z: 0.25 });
  addMesh(g, new THREE.CylinderGeometry(0.04, 0.04, 7.0, 8), gold, {
    y: 0.25,
    z: 0.78,
  }).rotation.z = Math.PI / 2;
  // Beer taps
  for (const [x, color] of [
    [-0.6, '#f2b233'],
    [-0.3, '#c9741f'],
    [0, '#ffd84d'],
  ] as const) {
    addMesh(g, new THREE.CylinderGeometry(0.03, 0.03, 0.4, 8), gold, { x, y: 1.46, z: 0.05 });
    addMesh(g, box(0.06, 0.18, 0.06, 0.02), toon(color), { x, y: 1.72, z: 0.05 });
  }

  // Stools on the room side of the counter.
  const stools: THREE.Vector3[] = [];
  // Same spots as the layout's stool seats (shared/world/layout.ts).
  const z = BAR_STOOL_Z;
  for (const x of BAR_STOOL_X) {
    addMesh(g, new THREE.CylinderGeometry(0.05, 0.05, 0.8, 8), gold, { x, y: 0.4, z });
    addMesh(g, new THREE.CylinderGeometry(0.22, 0.25, 0.04, 14), gold, { x, y: 0.02, z });
    addMesh(g, new THREE.CylinderGeometry(0.3, 0.28, 0.14, 16), toon(PALETTE.velvet), {
      x,
      y: 0.85,
      z,
    });
    stools.push(new THREE.Vector3(x, 0, z)); // local for now
  }

  // Neon sign above the shelves.
  const sign = canvasTexture(512, 160, (c, w, h) => {
    c.shadowColor = PALETTE.neonPink;
    c.shadowBlur = 24;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 96px ${FONT}`;
    c.lineWidth = 10;
    c.strokeStyle = PALETTE.ink;
    c.strokeText('🍸 BAR 🍺', w / 2, h / 2 + 6);
    c.fillStyle = PALETTE.neonPink;
    c.fillText('🍸 BAR 🍺', w / 2, h / 2 + 6);
  });
  const signMesh = addMesh(
    g,
    new THREE.PlaneGeometry(3.4, 1.06),
    noOutline(new THREE.MeshBasicMaterial({ map: sign, transparent: true })),
    { y: 3.75, z: -1.18 },
  );
  signMesh.castShadow = false;
  const glow = new THREE.PointLight(PALETTE.neonPink, 6, 7, 2);
  glow.position.set(0, 3.2, 0);
  g.add(glow);

  // The bartender: a bear with a bow tie and a towel over one shoulder.
  const bartender = buildCharacter({
    species: 'bear',
    fur: '#a0673d',
    outfit: '#2a1838',
    accessories: ['bowTie'],
  });
  bartender.root.position.set(1.2, 0, -0.5);
  g.add(bartender.root);
  // Everything but the bartender stands still: one mesh per look (a few draw calls, not 130).
  markDynamic(bartender.root);
  mergeStatic(g);
  g.updateMatrixWorld(true);
  for (const s of stools) g.localToWorld(s); // now in world space

  return {
    group: g,
    bartender,
    stools,
    update: (time) => bartender.animate(time, 0),
    greet: (time) => bartender.playEmote('wave', time),
    serve: (time) => bartender.playEmote('cheer', time),
  };
}
