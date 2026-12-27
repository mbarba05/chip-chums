/**
 * Downtown's towers: brick ones, stone ones and glass ones, each with its lobby on Sunset
 * Boulevard, and a roof with an H to land on.
 *
 * Their windows are all one picture (windowSheet), a different corner of it for each, so every
 * window downtown is drawn in one go.
 */
import { TOWERS, TOWER_HUT, TOWER_ROOFS, type Tower } from '@chip-chums/shared';
import * as THREE from 'three';
import { finish, plant } from '../style/finish';
import { seeded } from '../style/kit';
import { FONT, addMesh, canvasTexture, noOutline, toon } from '../style/toon';

/** The sheet of windows: this many across and down, each this big (px). */
const ACROSS = 8;
const DOWN = 4;
const CELL = 128;
/** Its rows: windows with curtains (two rows), office glass, and lobbies (two cells wide). */
const HOMES = [0, 1];
const OFFICES = 2;
const LOBBY = 3;

type Ctx = CanvasRenderingContext2D;

/** Evening sky in a dark pane. */
function darkGlass(c: Ctx, w: number, h: number, blue: boolean): void {
  const g = c.createLinearGradient(0, 0, w * 0.4, h);
  g.addColorStop(0, blue ? '#5f7fa3' : '#4b5570');
  g.addColorStop(0.5, blue ? '#33496b' : '#2a3148');
  g.addColorStop(1, blue ? '#1d2c47' : '#191d2e');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(255, 255, 255, 0.07)';
  c.beginPath();
  c.moveTo(w * 0.15, h);
  c.lineTo(w * 0.6, 0);
  c.lineTo(w * 0.85, 0);
  c.lineTo(w * 0.4, h);
  c.fill();
}

/** A lit room: lighter up by its lamp, darker toward the floor. */
function litRoom(c: Ctx, w: number, h: number, warm: string, deep: string): void {
  const g = c.createRadialGradient(w * 0.5, h * 0.2, 4, w * 0.5, h * 0.4, h * 0.9);
  g.addColorStop(0, '#fff3cf');
  g.addColorStop(0.35, warm);
  g.addColorStop(1, deep);
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}

/** One flat's window; what's in it goes by its number. */
function homeWindow(c: Ctx, i: number, random: () => number): void {
  const s = CELL;
  const lit = i % 16 < 7;
  if (lit) {
    const [warm, deep] = (
      [
        ['#f2b866', '#7a4526'],
        ['#eec48a', '#6d4a3a'],
        ['#d8c9a8', '#4f5868'],
      ] as const
    )[i % 3]!;
    litRoom(c, s, s, warm, deep);
    c.fillStyle = 'rgba(40, 20, 20, 0.5)';
    if (i % 4 === 0) {
      // A bookcase.
      c.fillRect(s * 0.58, s * 0.35, s * 0.28, s * 0.65);
      for (let n = 0; n < 12; n++) {
        c.fillStyle = ['#a8423a', '#3f6f8f', '#c99a3f', '#5b7f4a'][n % 4]!;
        c.fillRect(s * (0.6 + (n % 4) * 0.06), s * (0.4 + Math.floor(n / 4) * 0.2), 6, 18);
      }
    } else if (i % 4 === 1) {
      // Somebody home, and a picture on the wall.
      c.beginPath();
      c.arc(s * 0.36, s * 0.55, s * 0.09, 0, Math.PI * 2);
      c.fill();
      c.fillRect(s * 0.25, s * 0.64, s * 0.22, s * 0.36);
      c.fillRect(s * 0.62, s * 0.3, s * 0.2, s * 0.16);
    } else if (i % 4 === 2) {
      // A plant on the sill.
      c.fillRect(s * 0.42, s * 0.8, s * 0.16, s * 0.2);
      c.fillStyle = 'rgba(30, 70, 40, 0.85)';
      for (let n = 0; n < 7; n++) {
        c.beginPath();
        c.ellipse(s * (0.38 + n * 0.04), s * 0.68, 5, 18, (n - 3) * 0.35, 0, Math.PI * 2);
        c.fill();
      }
    }
  } else darkGlass(c, s, s, false);
  // Curtains on some, a blind part way down on others.
  if (i % 5 < 2) {
    for (const side of [0, 1]) {
      const wide = s * (0.18 + random() * 0.1);
      for (let n = 0; n < 5; n++) {
        const v = (lit ? 190 : 84) - (n % 2) * 26;
        c.fillStyle = `rgb(${v}, ${v * 0.86}, ${v * 0.78})`;
        c.fillRect(side ? s - (n + 1) * (wide / 5) : n * (wide / 5), 0, wide / 5 + 1, s);
      }
    }
  } else if (i % 5 === 3) {
    const down = s * (0.25 + random() * 0.45);
    for (let y = 0; y < down; y += 7) {
      c.fillStyle = lit ? '#d9c79c' : '#6d6a74';
      c.fillRect(0, y, s, 5);
      c.fillStyle = 'rgba(0, 0, 0, 0.35)';
      c.fillRect(0, y + 5, s, 2);
    }
  }
  // The sash: a pale frame, a bar up the middle and one across.
  c.fillStyle = '#ddd6cb';
  for (const [x, y, w, h] of [
    [0, 0, s, 8],
    [0, s - 9, s, 9],
    [0, 0, 8, s],
    [s - 8, 0, 8, s],
    [s / 2 - 3, 0, 6, s],
    [0, s * 0.42, s, 6],
  ] as const)
    c.fillRect(x, y, w, h);
  // Shade under the lintel.
  const shade = c.createLinearGradient(0, 0, 0, s * 0.3);
  shade.addColorStop(0, 'rgba(0, 0, 0, 0.5)');
  shade.addColorStop(1, 'rgba(0, 0, 0, 0)');
  c.fillStyle = shade;
  c.fillRect(0, 0, s, s * 0.3);
}

/** A pane of an office tower: strip lights along the ceiling if they're working late. */
function officeWindow(c: Ctx, i: number): void {
  const s = CELL;
  darkGlass(c, s, s, true);
  if (i % 8 < 3) {
    const g = c.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, 'rgba(255, 236, 190, 0.95)');
    g.addColorStop(0.5, 'rgba(214, 178, 120, 0.75)');
    g.addColorStop(1, 'rgba(70, 70, 90, 0.4)');
    c.fillStyle = g;
    c.fillRect(0, 0, s, s);
    c.fillStyle = '#fffbe8';
    for (const y of [10, 26]) c.fillRect(s * 0.12, y, s * 0.76, 5);
    c.fillStyle = 'rgba(30, 34, 52, 0.75)';
    c.fillRect(s * 0.1, s * 0.72, s * 0.8, 6);
    for (const x of [0.2, 0.55]) c.fillRect(s * x, s * 0.52, s * 0.2, s * 0.16);
  }
}

/** A lobby: a desk, lamps and a palm, behind glass. Two cells wide. */
function lobbyWindow(c: Ctx, i: number): void {
  const w = CELL * 2;
  const h = CELL;
  litRoom(c, w, h, ['#efbd78', '#e6c79a', '#f0b0a0', '#c9cfe0'][i]!, '#6a4030');
  c.fillStyle = 'rgba(255, 246, 214, 0.95)';
  for (const x of [0.2, 0.5, 0.8]) {
    c.beginPath();
    c.arc(w * x, 26, 9, 0, Math.PI * 2);
    c.fill();
    c.fillRect(w * x - 1, 0, 2, 20);
  }
  // Marble on the floor.
  c.fillStyle = 'rgba(250, 236, 214, 0.35)';
  c.fillRect(0, h * 0.84, w, h * 0.16);
  c.fillStyle = '#5b3524';
  c.fillRect(w * 0.34, h * 0.58, w * 0.32, h * 0.28);
  c.fillStyle = '#d9a24a';
  c.fillRect(w * 0.33, h * 0.56, w * 0.34, 5);
  c.fillStyle = '#2b2030';
  c.beginPath();
  c.arc(w * 0.5, h * 0.42, 10, 0, Math.PI * 2);
  c.fill();
  c.fillRect(w * 0.5 - 13, h * 0.49, 26, 12);
  for (const x of [0.12, 0.88]) {
    c.fillStyle = '#7a4a2c';
    c.fillRect(w * x - 9, h * 0.74, 18, 18);
    c.fillStyle = '#2f6b42';
    for (let n = 0; n < 9; n++) {
      c.beginPath();
      c.ellipse(w * x + (n - 4) * 4, h * 0.6, 4, 22, (n - 4) * 0.28, 0, Math.PI * 2);
      c.fill();
    }
  }
}

let sheet: THREE.CanvasTexture | null = null;
/** Every kind of window there is downtown, in one picture. */
export function windowSheet(): THREE.CanvasTexture {
  return (sheet ??= canvasTexture(ACROSS * CELL, DOWN * CELL, (c) => {
    const random = seeded(17);
    const cell = (i: number, row: number, wide: number, draw: () => void) => {
      c.save();
      c.translate(i * CELL * wide, row * CELL);
      c.beginPath();
      c.rect(0, 0, CELL * wide, CELL);
      c.clip();
      draw();
      c.restore();
    };
    for (const row of HOMES)
      for (let i = 0; i < ACROSS; i++)
        cell(i, row, 1, () => homeWindow(c, row * ACROSS + i, random));
    for (let i = 0; i < ACROSS; i++) cell(i, OFFICES, 1, () => officeWindow(c, i));
    for (let i = 0; i < ACROSS / 2; i++) cell(i, LOBBY, 2, () => lobbyWindow(c, i));
  }));
}

/** A pane `w` by `h`, showing one of the sheet's windows. */
function pane(w: number, h: number, col: number, row: number, wide = 1): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute('uv');
  // (A hair inside the cell, so its neighbors don't bleed in from far off.)
  const inset = 0.02;
  for (let i = 0; i < uv.count; i++) {
    const u = inset + uv.getX(i) * (1 - inset * 2);
    const v = inset + uv.getY(i) * (1 - inset * 2);
    uv.setXY(i, ((col + u) * wide) / ACROSS, 1 - (row + 1 - v) / DOWN);
  }
  return g;
}

/** The ground floor's height, the band under the roof, and the wall round the roof's edge. */
const LOBBY_HEIGHT = 4.4;
const CROWN = 1.1;
const PARAPET = 0.85;
const NEON = ['#ff5fb0', '#4fd8ff', '#ffc83d', '#7be08a'];
const NAMES = [
  'THE ACORN',
  'BIG PAW BANK',
  'MAPLE HOUSE',
  'CHIP TOWER',
  'THE WHISKER',
  'BLUE NOTE',
  'PEBBLE INN',
  'VIOLET ARMS',
  'SKYLARK',
  'AMBER COURT',
  'FERN & CO',
  'ROSE HOTEL',
  // Beach Drive.
  'SEA BREEZE',
  'THE CORAL',
  'PIER HOTEL',
  'SAND DOLLAR',
  'FLAMINGO',
  'LAGOON COURT',
  'THE SURFSIDE',
  // Main Street.
  'OCEAN VIEW',
  'SANDY PAWS',
  'THE DRIFTWOOD',
  'HAZEL HOUSE',
  'WILLOW POINT',
  'PINE COURT',
  'PALM VILLAS',
  'THE PELICAN',
  'HOTEL CLOVER',
  // Ash Street.
  'PIT LANE LOFTS',
  'CHECKERS',
  'THE GRANDSTAND',
  'TURN ONE',
  'FASTEST LAP',
  'ASH HOUSE',
  'KING CORNER',
  'THE FOUNDRY',
  'DEPOT FLATS',
  // Sunset Boulevard.
  'EAST GATE',
  'NIGHT OWL',
  'BLUE JAY PLAZA',
  'THE MARLOWE',
  'LAST STOP INN',
];
type Style = 'brick' | 'stone' | 'glass';
const STYLES: Style[] = [
  'brick',
  'glass',
  'stone',
  'glass',
  'brick',
  'stone',
  'brick',
  'stone',
  'glass',
  'brick',
  'stone',
  'brick',
];

interface Paints {
  wall: THREE.Material;
  trim: THREE.Material;
  dark: THREE.Material;
  windows: THREE.Material;
}

/** One side of a tower: a group whose +z faces out, its middle at the foot of the wall. */
function addFace(
  g: THREE.Group,
  t: Tower,
  style: Style,
  w: number,
  paint: Paints,
  random: () => number,
  front: boolean,
): void {
  const add = (
    size: [number, number, number],
    at: [number, number, number],
    material: THREE.Material,
  ) => {
    const m = addMesh(g, new THREE.BoxGeometry(...size), material, {
      x: at[0],
      y: at[1],
      z: at[2],
    });
    return m;
  };
  const tall = t.height - LOBBY_HEIGHT - CROWN;
  const floors = Math.max(2, Math.round(tall / (style === 'glass' ? 3 : 3.3)));
  const floor = tall / floors;
  const bays = Math.max(3, Math.round((w - 1) / (style === 'glass' ? 2.2 : 2.9)));
  const bay = (w - 1) / bays;
  const left = -(w - 1) / 2;
  const glass = style === 'glass';
  const [pw, ph] = glass ? [bay - 0.1, floor - 0.5] : [bay * 0.58, floor * 0.62];
  const mid = LOBBY_HEIGHT + tall / 2;

  for (let f = 0; f < floors; f++) {
    const y = LOBBY_HEIGHT + (f + 0.5) * floor;
    for (let b = 0; b < bays; b++) {
      const x = left + (b + 0.5) * bay;
      const col = Math.floor(random() * ACROSS);
      const row = glass ? OFFICES : HOMES[Math.floor(random() * 2)]!;
      const m = new THREE.Mesh(pane(pw, ph, col, row), paint.windows);
      m.position.set(x, y + (glass ? 0.1 : 0), 0.03);
      g.add(m);
      // A sill and a lintel.
      if (!glass) {
        add([pw + 0.3, 0.14, 0.34], [x, y - ph / 2 - 0.07, 0.12], paint.trim);
        add([pw + 0.24, 0.24, 0.16], [x, y + ph / 2 + 0.12, 0.05], paint.trim);
      }
    }
    // A band at each floor: metal on glass towers, and a stone course every few on brick.
    const foot = LOBBY_HEIGHT + f * floor;
    if (glass) add([w, 0.34, 0.2], [0, foot + 0.12, 0.06], paint.trim);
    else if (style === 'brick' && f && f % 3 === 0)
      add([w + 0.1, 0.22, 0.22], [0, foot, 0.06], paint.trim);
  }
  // Piers between the windows, standing out so that they sit back in the wall.
  for (let b = 0; b <= bays; b++) {
    const x = left + b * bay;
    const end = b === 0 || b === bays;
    if (glass) add([end ? 0.5 : 0.12, tall, end ? 0.3 : 0.24], [x, mid, 0.08], paint.trim);
    else if (style === 'stone')
      add([end ? 1 : 0.55, tall + 0.4, 0.42], [x, mid + 0.2, 0.12], paint.wall);
    else if (end || b % 2 === 0) add([end ? 1 : 0.5, tall, 0.26], [x, mid, 0.06], paint.wall);
  }
  // Under the roof: a cornice in steps, on brackets.
  const top = t.height;
  add([w + 0.5, 0.35, 0.5], [0, top - CROWN + 0.2, 0.1], paint.trim);
  if (!glass) {
    add([w + 1, 0.3, 0.85], [0, top - 0.2, 0.2], paint.trim);
    for (let x = -w / 2 + 0.5; x < w / 2; x += 1.15)
      add([0.24, 0.45, 0.5], [x, top - 0.55, 0.2], paint.trim);
  }
  // The ground floor: stone, with a step out at its top and foot.
  add([w + 0.3, 0.4, 0.42], [0, LOBBY_HEIGHT - 0.1, 0.1], paint.trim);
  add([w + 0.24, 0.6, 0.3], [0, 0.3, 0.04], paint.trim);
  if (front) return;
  for (let b = 0; b < bays; b++) {
    if (b % 2) continue;
    const m = new THREE.Mesh(
      pane(1.5, 1.6, Math.floor(random() * ACROSS), HOMES[b % 4 ? 1 : 0]!),
      paint.windows,
    );
    m.position.set(left + (b + 0.5) * bay, 2.3, 0.18);
    g.add(m);
  }
}

/** The way in: lobby windows either side of the doors, a canopy, and the name in lights. */
function addFront(g: THREE.Group, i: number, w: number, paint: Paints): void {
  const neon = NEON[i % 4]!;
  const box = (
    size: [number, number, number],
    at: [number, number, number],
    material: THREE.Material,
  ) => addMesh(g, new THREE.BoxGeometry(...size), material, { x: at[0], y: at[1], z: at[2] });
  const wide = (w - 5.4) / 2;
  for (const s of [-1, 1]) {
    const x = s * (1.9 + wide / 2);
    const m = new THREE.Mesh(pane(wide, 2.6, (i + (s > 0 ? 1 : 0)) % 4, LOBBY, 2), paint.windows);
    m.position.set(x, 2.1, 0.19);
    g.add(m);
    for (const k of [-0.5, 0, 0.5]) box([0.12, 2.7, 0.16], [x + k * wide, 2.1, 0.2], paint.dark);
    for (const y of [0.76, 3.44]) box([wide + 0.12, 0.12, 0.16], [x, y, 0.2], paint.dark);
    // A planter under each.
    box([wide * 0.7, 0.5, 0.6], [x, 0.25, 0.55], paint.trim);
    const leaf = finish(toon('#3fbf6e'), 'hidden');
    for (let k = -1; k <= 1; k++)
      plant(
        addMesh(g, new THREE.IcosahedronGeometry(0.4, 0), leaf, {
          x: x + k * wide * 0.22,
          y: 0.75,
          z: 0.55,
        }),
        'bush',
        0.3,
      );
    // A brass lamp by the door.
    box([0.16, 0.5, 0.2], [s * 1.62, 2.6, 0.28], toon('#d9a24a'));
    addMesh(
      g,
      new THREE.SphereGeometry(0.16, 10, 8),
      noOutline(new THREE.MeshBasicMaterial({ color: '#ffe9b0' })),
      { x: s * 1.62, y: 2.98, z: 0.3 },
    ).castShadow = false;
  }
  // The doors: glass, in a dark frame, with brass handles.
  for (const s of [-1, 1]) {
    const door = new THREE.Mesh(pane(1.2, 2.7, i % 4, LOBBY, 2), paint.windows);
    door.position.set(s * 0.65, 1.4, 0.19);
    g.add(door);
    box([0.1, 2.8, 0.18], [s * 1.3, 1.4, 0.2], paint.dark);
    box([0.05, 0.9, 0.08], [s * 0.16, 1.35, 0.3], toon('#d9a24a'));
  }
  box([0.1, 2.8, 0.18], [0, 1.4, 0.2], paint.dark);
  box([2.7, 0.14, 0.18], [0, 2.82, 0.2], paint.dark);
  // The canopy, lit along its edge.
  box([w * 0.62, 0.22, 0.95], [0, 3.72, 0.55], paint.dark);
  box(
    [w * 0.62, 0.08, 0.05],
    [0, 3.72, 1.04],
    noOutline(new THREE.MeshBasicMaterial({ color: neon })),
  ).castShadow = false;
  const name = canvasTexture(512, 96, (c, cw, ch) => {
    c.fillStyle = '#1c1528';
    c.fillRect(0, 0, cw, ch);
    c.font = `900 62px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.shadowColor = neon;
    c.shadowBlur = 16;
    c.fillStyle = '#fff6e0';
    c.fillText(NAMES[i % NAMES.length]!, cw / 2, ch / 2 + 4, cw * 0.92);
  });
  addMesh(
    g,
    new THREE.PlaneGeometry(6.4, 1.2),
    noOutline(new THREE.MeshBasicMaterial({ map: name })),
    { x: 0, y: 4.55, z: 0.62 },
  ).castShadow = false;
  box([6.6, 1.35, 0.24], [0, 4.55, 0.48], paint.dark);
}

function helipad(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#4a4658';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = c.fillStyle = '#ffd84d';
    c.lineWidth = 12;
    c.beginPath();
    c.arc(w / 2, h / 2, 104, 0, Math.PI * 2);
    c.stroke();
    c.font = `900 130px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('H', w / 2, h / 2 + 8);
  });
}

function addRoof(g: THREE.Group, t: Tower, i: number, paint: Paints, pad: THREE.Material): void {
  const w = t.maxX - t.minX;
  const d = t.maxZ - t.minZ;
  const x = (t.minX + t.maxX) / 2;
  const z = (t.minZ + t.maxZ) / 2;
  const y = t.height;
  const lay = (width: number, depth: number, material: THREE.Material, up: number) => {
    const m = addMesh(g, new THREE.PlaneGeometry(width, depth), noOutline(material), {
      x,
      y: y + up,
      z,
    });
    m.rotation.x = -Math.PI / 2;
    m.castShadow = false;
  };
  lay(w, d, finish(toon('#4d4759'), 'felt'), 0.015);
  lay(11, 11, pad, 0.03);
  // A low wall round the edge, with a line of neon along the outside.
  const glow = noOutline(new THREE.MeshBasicMaterial({ color: NEON[i % 4]! }));
  for (const s of [-1, 1]) {
    addMesh(g, new THREE.BoxGeometry(w + 0.1, PARAPET, 0.35), paint.wall, {
      x,
      y: y + PARAPET / 2,
      z: z + s * (d / 2 - 0.12),
    });
    addMesh(g, new THREE.BoxGeometry(0.35, PARAPET, d - 0.5), paint.wall, {
      x: x + s * (w / 2 - 0.12),
      y: y + PARAPET / 2,
      z,
    });
    addMesh(g, new THREE.BoxGeometry(w + 0.3, 0.12, 0.5), paint.trim, {
      x,
      y: y + PARAPET + 0.05,
      z: z + s * (d / 2 - 0.12),
    });
    addMesh(g, new THREE.BoxGeometry(0.5, 0.12, d - 0.5), paint.trim, {
      x: x + s * (w / 2 - 0.12),
      y: y + PARAPET + 0.05,
      z,
    });
    addMesh(g, new THREE.BoxGeometry(w + 0.2, 0.1, 0.08), glow, {
      x,
      y: y + 0.55,
      z: z + s * (d / 2 + 0.1),
    }).castShadow = false;
    addMesh(g, new THREE.BoxGeometry(0.08, 0.1, d + 0.2), glow, {
      x: x + s * (w / 2 + 0.1),
      y: y + 0.55,
      z,
    }).castShadow = false;
  }
  // The hut at the top of the stairs, with its door, and an air conditioner.
  const { hut, cooler } = TOWER_ROOFS[i]!;
  const { width, depth, height } = TOWER_HUT;
  addMesh(g, new THREE.BoxGeometry(width, height, depth), paint.wall, {
    x: hut.x,
    y: y + height / 2,
    z: hut.z,
  });
  addMesh(g, new THREE.BoxGeometry(width + 0.3, 0.2, depth + 0.3), paint.trim, {
    x: hut.x,
    y: y + height + 0.1,
    z: hut.z,
  });
  addMesh(g, new THREE.BoxGeometry(1.1, 2, 0.1), toon('#6b3a34'), {
    x: hut.x,
    y: y + 1,
    z: hut.z - depth / 2 - 0.03,
  });
  addMesh(g, new THREE.BoxGeometry(2, 1.1, 1.6), finish(toon('#a9a9b4'), 'metal'), {
    x: cooler.x,
    y: y + 0.65,
    z: cooler.z,
  });
  addMesh(g, new THREE.CylinderGeometry(0.6, 0.6, 0.12, 20), paint.dark, {
    x: cooler.x,
    y: y + 1.25,
    z: cooler.z,
  });
  // A mast on the tall ones, with a red light for low-flying critters.
  if (t.height < 28) return;
  const mast = t.height * 0.16;
  addMesh(g, new THREE.CylinderGeometry(0.05, 0.12, mast, 8), paint.dark, {
    x: hut.x,
    y: y + height + mast / 2,
    z: hut.z,
  });
  addMesh(
    g,
    new THREE.SphereGeometry(0.2, 10, 8),
    noOutline(new THREE.MeshBasicMaterial({ color: '#ff4a5a' })),
    { x: hut.x, y: y + height + mast, z: hut.z },
  ).castShadow = false;
}

export function addTowers(g: THREE.Group): void {
  const windows = finish(noOutline(new THREE.MeshBasicMaterial({ map: windowSheet() })), 'window');
  const pad = finish(toon('#ffffff', { map: helipad() }), 'paint');
  const dark = finish(toon('#2b2833'), 'metal');
  TOWERS.forEach((t, i) => {
    const style = STYLES[i % STYLES.length]!;
    const w = t.maxX - t.minX;
    const d = t.maxZ - t.minZ;
    const x = (t.minX + t.maxX) / 2;
    const z = (t.minZ + t.maxZ) / 2;
    const paint: Paints = {
      wall:
        style === 'brick'
          ? finish(toon(t.color), 'brick')
          : style === 'stone'
            ? finish(toon(t.color), 'stucco')
            : finish(toon('#46566f'), 'metal'),
      trim:
        style === 'glass'
          ? finish(toon('#9aa3b5'), 'metal')
          : finish(toon(style === 'brick' ? '#d8cbb4' : '#efe6d6'), 'stucco'),
      dark,
      windows,
    };
    addMesh(g, new THREE.BoxGeometry(w, t.height, d), paint.wall, {
      x,
      y: t.height / 2,
      z,
    }).userData.blocker = true;
    // The ground floor, faced in stone, a little proud of the rest.
    addMesh(g, new THREE.BoxGeometry(w + 0.3, LOBBY_HEIGHT, d + 0.3), paint.trim, {
      x,
      y: LOBBY_HEIGHT / 2,
      z,
    });
    const random = seeded(60 + i * 7);
    for (const [turn, width, out] of [
      [0, w, d / 2],
      [Math.PI, w, d / 2],
      [Math.PI / 2, d, w / 2],
      [-Math.PI / 2, d, w / 2],
    ] as const) {
      const front = turn === t.rotY;
      const face = new THREE.Group();
      face.position.set(x + Math.sin(turn) * out, 0, z + Math.cos(turn) * out);
      face.rotation.y = turn;
      g.add(face);
      addFace(face, t, style, width, paint, random, front);
      if (front) addFront(face, i, width, paint);
    }
    addRoof(g, t, i, paint, pad);
  });
}
