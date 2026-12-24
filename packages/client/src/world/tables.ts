/**
 * 3D models for each kind of game table, built from cartoon primitives.
 * Seat counts come from the layout, and chair spots from the shared seats.ts.
 */
import { CASINO_BACK, localSeats, type TableLayout } from '@chip-chums/shared';
import * as THREE from 'three';
import { finish } from '../style/finish';
import { mergeStatic } from '../style/merge';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';
import { CHIP_COLORS, DENOMINATIONS, chipBreakdown, chipColor } from '../ui/chips';
import { DICE_ROLL_MS, pointBox } from '../ui/crapsLogic';
import { BOARD, FELT, ROULETTE_SPIN_MS, feltRect, type FeltRect } from '../ui/rouletteLogic';
import { drawWheelFace, easeOutCubic, pocketLocal } from './rouletteWheel';
import { drawWheel } from '../ui/wheelLogic';
import { BOARD as PLINKO_BOARD, FALL_MS, chipAt, drawBoard, toFraction } from '../ui/plinkoLogic';
import { drawRace, raceFeed } from '../ui/horsesLogic';

export interface TableModel {
  layout: TableLayout;
  group: THREE.Group;
  /** World-space spots where seated avatars go, one per seat. */
  seats: THREE.Vector3[];
  update?(time: number, dt: number): void;
  /** Roulette: spin the wheel so the ball lands on `number` (or just put it there). */
  spinTo?(number: number, animate: boolean): void;
  /** Slots: show this pay line on the machine's screen. */
  showLine?(icons: readonly string[]): void;
  /** Craps: throw the dice so they land showing these faces (or just put them there). */
  rollDice?(dice: readonly [number, number], animate: boolean): void;
  /** Craps: move the ON/OFF puck to the point (null: OFF). */
  setPoint?(point: number | null): void;
  /** Prize wheel: turn the wheel to this angle (clockwise from the top, see wheelLogic). */
  turnWheel?(angle: number): void;
  /** Plinko: drop a chip down the board along this path (0 left, 1 right at each row). */
  dropChip?(path: readonly number[]): void;
}

type Extras = Pick<
  TableModel,
  'update' | 'spinTo' | 'showLine' | 'rollDice' | 'setPoint' | 'turnWheel' | 'dropChip'
>;

const rounded = (w: number, h: number, d: number, r = 0.1) => new RoundedBoxGeometry(w, h, d, 3, r);
const mat = {
  wood: toon(PALETTE.wood),
  woodDark: toon(PALETTE.woodDark),
  felt: finish(toon(PALETTE.felt), 'cloth'),
  velvet: toon(PALETTE.velvet),
  gold: toon(PALETTE.gold),
};
const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

export function buildTable(layout: TableLayout): TableModel {
  const group = new THREE.Group();
  group.name = layout.id;
  group.position.set(layout.x, 0, layout.z);
  group.rotation.y = layout.rotY;
  const local: THREE.Vector3[] = [];

  let extras: Extras = {};
  switch (layout.game) {
    case 'holdem':
      buildHoldem(group, layout.seats, local, layout.stakes.minBet >= 25);
      break;
    case 'blackjack':
      buildBlackjack(group, layout.seats, local);
      break;
    case 'roulette':
      extras = buildRoulette(group, layout.seats, local);
      break;
    case 'slots':
      extras = buildSlotMachine(group, layout.stakes.minBet >= 10 ? '#7b4bd1' : PALETTE.red, local);
      break;
    case 'craps':
      extras = buildCraps(group, layout.seats, local);
      break;
    case 'wheel':
      extras = buildPrizeWheel(group, layout.stakes.minBet >= 100, local);
      break;
    case 'plinko':
      extras = buildPlinkoBoard(group, layout.stakes.minBet >= 25, local);
      break;
    case 'horses':
      extras = buildRaceBook(group, layout.seats, local, layout.z < CASINO_BACK);
      break;
  }

  // A table with nothing that moves (the cards and chips come later, in their own layer)
  // merges into a few meshes. One with a wheel, dice or a screen keeps its parts.
  if (Object.keys(extras).length === 0) mergeStatic(group);
  group.updateMatrixWorld(true);
  const seats = local.map((p) => group.localToWorld(p.clone()));
  return { layout, group, seats, ...extras };
}

// ---------------------------------------------------------------------------
// shared props

function chair(parent: THREE.Object3D, x: number, z: number, facing: number): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = facing;
  addMesh(g, new THREE.CylinderGeometry(0.08, 0.12, 0.6, 8), mat.gold, { y: 0.3 });
  addMesh(g, rounded(0.75, 0.2, 0.75, 0.08), mat.velvet, { y: 0.65 });
  addMesh(g, rounded(0.75, 0.8, 0.18, 0.08), mat.velvet, { y: 1.1, z: -0.32 });
  parent.add(g);
}

/** Place the table's chairs (from the shared layout) and record where their occupants sit. */
function addSeats(
  parent: THREE.Object3D,
  game: TableLayout['game'],
  count: number,
  seats: THREE.Vector3[],
): void {
  for (const s of localSeats(game, count)) {
    chair(parent, s.x, s.z, Math.atan2(s.x - s.faceX, s.z - s.faceZ) + Math.PI);
    seats.push(new THREE.Vector3(s.x, 0, s.z));
  }
}

/**
 * Chips. A stack is one mesh with one material, not a mesh per chip with three: a dealer's
 * tray is dozens of chips, and every mesh costs draw calls (drawn, outlined, shadowed). The
 * chip's texture has its edge, spots and all, in its top half and its face's color in the
 * bottom half; the cylinder's side and faces are mapped onto those halves.
 */
const CHIP_HEIGHT = 0.055;
const CHIP_STEP = 0.06;
const chipGeo = (() => {
  const g = new THREE.CylinderGeometry(0.13, 0.13, CHIP_HEIGHT, 18).toNonIndexed();
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // Groups: the side first, then the top and bottom faces.
  const side = g.groups[0]!;
  for (let i = 0; i < uv.count; i++) {
    const onSide = i >= side.start && i < side.start + side.count;
    if (onSide) uv.setXY(i, uv.getX(i), 0.5 + uv.getY(i) * 0.5);
    else uv.setXY(i, 0.5, 0.25);
  }
  g.clearGroups();
  return g;
})();
const stackGeos = new Map<number, THREE.BufferGeometry>();
/** ${n} chips, one on another, the bottom one resting at y = 0. */
function stackGeometry(n: number): THREE.BufferGeometry {
  let g = stackGeos.get(n);
  if (!g) {
    const chips = Array.from({ length: n }, (_, i) =>
      chipGeo.clone().translate(0, 0.03 + i * CHIP_STEP, 0),
    );
    g = mergeGeometries(chips)!;
    for (const c of chips) c.dispose();
    stackGeos.set(n, g);
  }
  return g;
}

const chipMats = new Map<string, THREE.Material>();

/**
 * A chip's look: its color with white edge spots round the side, like a real casino chip
 * (dark spots on a white chip).
 */
function chipMaterial(color: string): THREE.Material {
  let m = chipMats.get(color);
  if (m) return m;
  const light = color === CHIP_COLORS[1];
  const tex = canvasTexture(128, 32, (c, w, hh) => {
    c.fillStyle = color;
    c.fillRect(0, 0, w, hh);
    // The top half (the side of the chip): spots round the edge.
    c.fillStyle = light ? '#4b8bff' : '#ffffff';
    for (let i = 0; i < 8; i++) c.fillRect(i * (w / 8) + 4, 0, w / 16, hh / 2);
  });
  m = toon('#ffffff', { map: tex });
  chipMats.set(color, m);
  return m;
}

/** A stack of ${n} chips of one color, resting on y. */
function stackMesh(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  n: number,
  color: string,
  size: number,
): void {
  if (n <= 0) return;
  addMesh(parent, stackGeometry(n), chipMaterial(color), { x, y, z }).scale.set(size, 1, size);
}
const cardGeo = new THREE.PlaneGeometry(0.34, 0.48);

export function chipStack(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  n: number,
  color: string,
  /** Smaller chips (e.g. to fit several players' stacks in a craps box). */
  size = 1,
): void {
  stackMesh(parent, x, y, z, n, color, size);
}

/**
 * An amount on the felt as the chips a dealer would use: each chip its denomination's
 * color, the big ones at the bottom, so you can read a bet from across the room.
 */
export function valueStack(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  amount: number,
  size = 1,
): void {
  // Runs of one color are one stack each.
  const colors = chipBreakdown(amount, 10).map(chipColor);
  for (let i = 0; i < colors.length;) {
    let j = i;
    while (j < colors.length && colors[j] === colors[i]) j++;
    stackMesh(parent, x, y + i * CHIP_STEP, z, j - i, colors[i]!, size);
    i = j;
  }
}

/** The dealer's chip tray: rows of stacks in every color, like a real table (just for show). */
const TRAY_COLORS = DENOMINATIONS.filter((d) => d >= 5 && d <= 1000).map(chipColor);
export function chipTray(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  width = 1.2,
): void {
  addMesh(parent, rounded(width, 0.06, 0.36, 0.02), toon('#1d1428'), { x, y: y + 0.03, z });
  const cols = Math.floor((width - 0.1) / 0.17);
  for (let row = 0; row < 2; row++)
    for (let i = 0; i < cols; i++)
      chipStack(
        parent,
        x + (i - (cols - 1) / 2) * 0.17,
        y + 0.03,
        z + (row - 0.5) * 0.16,
        4 + ((i * 3 + row * 5) % 4),
        TRAY_COLORS[i % TRAY_COLORS.length]!,
        0.58,
      );
}

const cardMats = new Map<string, THREE.Material>();
/** Face-up card or (rank 'back') card back, lying flat on the felt. */
export function cardMesh(
  parent: THREE.Object3D,
  rank: string,
  suit: string,
  x: number,
  y: number,
  z: number,
  rot = 0,
): THREE.Mesh {
  const key = rank + suit;
  if (!cardMats.has(key)) {
    const red = suit === '♥' || suit === '♦';
    const tex = canvasTexture(128, 180, (g, w, h) => {
      g.beginPath();
      g.roundRect(4, 4, w - 8, h - 8, 16);
      if (rank === 'back') {
        g.fillStyle = PALETTE.red;
        g.fill();
        g.lineWidth = 6;
        g.strokeStyle = PALETTE.ink;
        g.stroke();
        g.strokeStyle = '#ffd6db';
        g.lineWidth = 5;
        g.beginPath();
        g.roundRect(18, 18, w - 36, h - 36, 8);
        g.stroke();
        g.fillStyle = '#ffd6db';
        g.beginPath();
        g.moveTo(w / 2, 50);
        g.lineTo(w / 2 + 26, h / 2);
        g.lineTo(w / 2, h - 50);
        g.lineTo(w / 2 - 26, h / 2);
        g.fill();
      } else {
        g.fillStyle = '#fffaf0';
        g.fill();
        g.lineWidth = 6;
        g.strokeStyle = PALETTE.ink;
        g.stroke();
        g.fillStyle = red ? PALETTE.red : PALETTE.ink;
        g.font = `900 40px ${FONT}`;
        g.fillText(rank, 16, 48);
        g.font = '80px "Segoe UI Symbol", sans-serif';
        g.textAlign = 'center';
        g.fillText(suit, w / 2, h / 2 + 34);
      }
    });
    cardMats.set(key, noOutline(toon('#ffffff', { map: tex, transparent: true })));
  }
  const card = addMesh(parent, cardGeo, cardMats.get(key)!, {
    x,
    y,
    z,
  });
  card.rotation.set(-Math.PI / 2, 0, rot);
  card.castShadow = false;
  return card;
}

// ---------------------------------------------------------------------------
// tables

/** The hold'em felt's half-width, and its depth as a share of that. */
const HOLDEM_FELT_R = 2.2;
const HOLDEM_FELT_SQUASH = 0.6;

function buildHoldem(
  g: THREE.Group,
  seatCount: number,
  seats: THREE.Vector3[],
  highStakes: boolean,
): void {
  addMesh(g, new THREE.CylinderGeometry(0.45, 0.7, 0.9, 16), mat.woodDark, { y: 0.45 });
  addMesh(g, new THREE.CylinderGeometry(2.5, 2.5, 0.28, 48), mat.wood, { y: 1.0 }).scale.z = 0.62;
  // High stakes play on deep red felt; the friendly tables on green.
  addMesh(
    g,
    new THREE.CylinderGeometry(HOLDEM_FELT_R, HOLDEM_FELT_R, 0.3, 48),
    highStakes ? finish(toon(HOLDEM_RED_FELT), 'cloth') : mat.felt,
    { y: 1.03 },
  ).scale.z = HOLDEM_FELT_SQUASH;
  addHoldemLayout(g, highStakes);
  const y = 1.19;
  // The dealer's chip tray, at the edge in front of them.
  chipTray(g, 0, y - 0.02, -1.08);
  addSeats(g, 'holdem', seatCount, seats);
}

/** The blackjack felt: a half-oval this wide (from the middle) and deep (from the straight edge). */
const BJ_FELT_R = 2.15;
const BJ_FELT_DEPTH = BJ_FELT_R * 0.95;
/** The straight edge, where the dealer stands. */
const BJ_EDGE_Z = -0.6;

function buildBlackjack(g: THREE.Group, seatCount: number, seats: THREE.Vector3[]): void {
  addMesh(g, new THREE.CylinderGeometry(0.45, 0.7, 0.9, 16), mat.woodDark, { y: 0.45 });
  const half = (r: number, h: number) =>
    new THREE.CylinderGeometry(r, r, h, 40, 1, false, -Math.PI / 2, Math.PI);
  addMesh(g, half(2.4, 0.28), mat.wood, { y: 1.0, z: BJ_EDGE_Z }).scale.z = 0.98;
  addMesh(g, half(BJ_FELT_R, 0.3), finish(toon(PALETTE.feltBlue), 'cloth'), {
    y: 1.03,
    z: BJ_EDGE_Z,
  }).scale.z = BJ_FELT_DEPTH / BJ_FELT_R;
  addBlackjackLayout(g, seatCount);
  chipTray(g, 0, BLACKJACK_FELT_Y - 0.01, -0.5, 1.0);
  addPlacard(g, 1.85, -0.5, -0.35, 'PERFECT PAIRS', PALETTE.gold, [
    'Perfect pair  25:1',
    'Colored pair  12:1',
    'Mixed pair  6:1',
  ]);
  addPlacard(g, -1.85, -0.5, 0.35, '21+3', '#ff8cbe', [
    'Suited trips  100:1',
    'Straight flush  40:1',
    'Three of a kind  30:1',
    'Straight  10:1  ·  Flush  5:1',
  ]);
  addSeats(g, 'blackjack', seatCount, seats);
}

/** The blackjack felt's top. */
export const BLACKJACK_FELT_Y = 1.18;

/** A little stand-up sign at one of the dealer's corners with a side bet's pay table. */
function addPlacard(
  g: THREE.Group,
  x: number,
  z: number,
  turn: number,
  title: string,
  color: string,
  lines: string[],
): void {
  const tex = canvasTexture(320, 200, (c, w, h) => {
    c.fillStyle = PALETTE.night;
    c.beginPath();
    c.roundRect(4, 4, w - 8, h - 8, 22);
    c.fill();
    c.lineWidth = 6;
    c.strokeStyle = color;
    c.stroke();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = color;
    c.font = `900 34px ${FONT}`;
    c.fillText(title, w / 2, 40);
    c.fillStyle = PALETTE.cream;
    const size = lines.length > 3 ? 22 : 27;
    c.font = `800 ${size}px ${FONT}`;
    const gap = lines.length > 3 ? 30 : 36;
    lines.forEach((line, i) => c.fillText(line, w / 2, 92 + i * gap - (lines.length > 3 ? 8 : 0)));
  });
  const stand = new THREE.Group();
  stand.position.set(x, BLACKJACK_FELT_Y, z);
  // Leaning back a little, facing the players.
  const face = addMesh(
    stand,
    new THREE.PlaneGeometry(0.48, 0.3),
    noOutline(new THREE.MeshBasicMaterial({ map: tex, transparent: true })),
    { y: 0.17, z: 0.03 },
  );
  face.rotation.x = -0.2;
  face.castShadow = false;
  const back = addMesh(stand, new THREE.BoxGeometry(0.5, 0.32, 0.02), toon(PALETTE.gold), {
    y: 0.17,
  });
  back.rotation.x = -0.2;
  stand.rotation.y = turn;
  g.add(stand);
}

/** How far out the insurance line runs (as a share of the way to the rail). */
const BJ_INSURANCE_F = 0.48;

/** Where the dealer's cards go: just in front of the chip tray. */
export const BLACKJACK_DEALER_Z = -0.08;

/** A point on the felt `f` of the way out from the dealer to the rail, toward angle `a`. */
const feltAt = (a: number, f: number) =>
  new THREE.Vector3(Math.cos(a) * BJ_FELT_R * f, 0, BJ_EDGE_Z + Math.sin(a) * BJ_FELT_DEPTH * f);

/**
 * Where a blackjack seat's cards and bets go, in the table's own x/z, in rows out from the
 * dealer toward its chair: the card box, then the betting circle, with the Perfect Pairs
 * circle beside it. All well inside the rail, so nothing's hidden under it.
 */
export function blackjackSpots(seatCount: number): Array<{
  bet: THREE.Vector3;
  pairs: THREE.Vector3;
  /** The 21+3 circle: on the betting circle's other side, a little toward the dealer. */
  threes: THREE.Vector3;
  /** Where insurance chips go: on the insurance line, in front of the cards. */
  insurance: THREE.Vector3;
  cards: THREE.Vector3;
  facing: number;
}> {
  return localSeats('blackjack', seatCount).map((s) => {
    const a = Math.atan2(s.z - BJ_EDGE_Z, s.x);
    const cards = feltAt(a, 0.69);
    const bet = feltAt(a, 0.882);
    const facing = Math.atan2(cards.x, cards.z - BJ_EDGE_Z);
    // Beside the betting circle, to the player's right (chips won stack on the other side).
    const pairs = bet
      .clone()
      .add(new THREE.Vector3(-Math.cos(facing), 0, Math.sin(facing)).multiplyScalar(0.38));
    // Clear of the winnings, which stack on that side of the betting circle.
    const threes = feltAt(a, 0.76).add(
      new THREE.Vector3(Math.cos(facing), 0, -Math.sin(facing)).multiplyScalar(0.36),
    );
    const insurance = feltAt(a, BJ_INSURANCE_F);
    return { bet, pairs, threes, insurance, cards, facing };
  });
}

const HOLDEM_RED_FELT = '#8e1f33';

/**
 * The print on a hold'em felt: a line round the inside of the rail, the betting line,
 * five boxes for the board, and the casino's name, like a real poker table.
 */
function addHoldemLayout(g: THREE.Group, highStakes: boolean): void {
  const R = HOLDEM_FELT_R;
  const D = R * HOLDEM_FELT_SQUASH;
  const PX = 220; // canvas pixels per meter
  const tex = canvasTexture(R * 2 * PX, D * 2 * PX, (c, w, h) => {
    // Canvas x runs with the table's x, canvas y with z: read from the +z side.
    const px = (x: number) => w / 2 + x * PX;
    const pz = (z: number) => h / 2 + z * PX;
    const line = highStakes ? 'rgba(255, 216, 77, 0.9)' : 'rgba(255, 255, 255, 0.8)';
    const gold = 'rgba(255, 216, 77, 0.95)';
    c.strokeStyle = line;
    c.lineWidth = 5;
    c.beginPath();
    c.ellipse(px(0), pz(0), (R - 0.1) * PX, (D - 0.1) * PX, 0, 0, Math.PI * 2);
    c.stroke();
    // The betting line: chips past it are in the pot.
    c.setLineDash([18, 12]);
    c.lineWidth = 4;
    c.beginPath();
    c.ellipse(px(0), pz(0), 1.62 * PX, 1.62 * HOLDEM_FELT_SQUASH * PX, 0, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    // The board: five card boxes where the dealer lays the flop, turn and river.
    c.lineWidth = 4;
    for (let i = 0; i < 5; i++) {
      c.beginPath();
      c.roundRect(px(-0.84 + i * 0.42 - 0.17), pz(0.15 - 0.23), 0.34 * PX, 0.46 * PX, 10);
      c.stroke();
    }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = gold;
    c.font = `900 ${0.16 * PX}px ${FONT}`;
    c.fillText('CHIP CHUMS', px(0), pz(0.6));
    c.fillStyle = line;
    c.font = `900 ${0.075 * PX}px ${FONT}`;
    c.fillText(
      highStakes ? "HIGH STAKES  ·  NO LIMIT HOLD'EM" : "NO LIMIT TEXAS HOLD'EM",
      px(0),
      pz(-0.32),
    );
  });
  // A flat sheet just above the felt; clear of it, so the two never flicker.
  const sheet = addMesh(
    g,
    new THREE.PlaneGeometry(R * 2, D * 2),
    noOutline(toon('#ffffff', { map: tex, transparent: true, depthWrite: false })),
    { y: 1.184 },
  );
  sheet.rotation.x = -Math.PI / 2;
  sheet.castShadow = false;
}

/**
 * The print on the blackjack felt: a card box, betting circle and Perfect Pairs circle at
 * every seat, and the house rules in arcs between them and the dealer's cards.
 */
function addBlackjackLayout(g: THREE.Group, seatCount: number): void {
  const R = BJ_FELT_R;
  const D = BJ_FELT_DEPTH;
  const PX = 240; // canvas pixels per meter
  const W = R * 2;
  const tex = canvasTexture(W * PX, D * PX, (c) => {
    // Canvas x runs with the table's x; canvas y with z (the straight edge at the top).
    const px = (x: number) => (x + R) * PX;
    const pz = (z: number) => (z - BJ_EDGE_Z) * PX;
    const white = 'rgba(255, 255, 255, 0.85)';
    const gold = 'rgba(255, 216, 77, 0.95)';
    const pink = 'rgba(255, 140, 190, 0.95)';
    c.strokeStyle = white;
    c.fillStyle = white;
    c.lineWidth = 5;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    // Text in an arc round the middle, `f` of the way out to the rail.
    const arc = (text: string, f: number, size: number) => {
      c.font = `900 ${size}px ${FONT}`;
      const rx = R * f * PX;
      const total = c.measureText(text).width / rx;
      let a = Math.PI / 2 + total / 2;
      for (const ch of text) {
        const step = c.measureText(ch).width / rx;
        a -= step / 2;
        const p = feltAt(a, f);
        c.save();
        c.translate(px(p.x), pz(p.z));
        c.rotate(a - Math.PI / 2);
        c.fillText(ch, 0, 0);
        c.restore();
        a -= step / 2;
      }
    };
    c.fillStyle = gold;
    arc('BLACKJACK PAYS 3 TO 2', 0.4, 30);
    // The insurance line: a band of its own, where insurance bets sit.
    for (const edge of [BJ_INSURANCE_F - 0.035, BJ_INSURANCE_F + 0.035]) {
      c.strokeStyle = gold;
      c.lineWidth = 3;
      c.beginPath();
      c.ellipse(px(0), pz(BJ_EDGE_Z), R * edge * PX, D * edge * PX, 0, 0.12, Math.PI - 0.12);
      c.stroke();
    }
    c.fillStyle = white;
    arc('INSURANCE PAYS 2 TO 1', BJ_INSURANCE_F, 20);
    arc('DEALER STANDS ON ALL 17s', 0.555, 18);
    // A line round the inside of the rail.
    c.beginPath();
    c.ellipse(px(0), pz(BJ_EDGE_Z), (R - 0.1) * PX, (D - 0.1) * PX, 0, 0, Math.PI);
    c.stroke();
    for (const spot of blackjackSpots(seatCount)) {
      // The betting circle.
      c.strokeStyle = white;
      c.lineWidth = 5;
      c.beginPath();
      c.arc(px(spot.bet.x), pz(spot.bet.z), 0.13 * PX, 0, Math.PI * 2);
      c.stroke();
      // The Perfect Pairs circle, smaller, in gold.
      c.strokeStyle = gold;
      c.lineWidth = 4;
      c.beginPath();
      c.arc(px(spot.pairs.x), pz(spot.pairs.z), 0.1 * PX, 0, Math.PI * 2);
      c.stroke();
      c.save();
      c.translate(px(spot.pairs.x), pz(spot.pairs.z));
      c.rotate(-spot.facing);
      c.font = `900 15px ${FONT}`;
      c.fillStyle = gold;
      c.fillText('PAIRS', 0, 1);
      c.restore();
      // The 21+3 circle, in pink.
      c.strokeStyle = pink;
      c.lineWidth = 4;
      c.beginPath();
      c.arc(px(spot.threes.x), pz(spot.threes.z), 0.1 * PX, 0, Math.PI * 2);
      c.stroke();
      c.save();
      c.translate(px(spot.threes.x), pz(spot.threes.z));
      c.rotate(-spot.facing);
      c.font = `900 17px ${FONT}`;
      c.fillStyle = pink;
      c.fillText('21+3', 0, 1);
      c.restore();
      // The card box, turned to face its chair: upright, the shape of the cards dealt in it.
      c.strokeStyle = white;
      c.lineWidth = 5;
      c.save();
      c.translate(px(spot.cards.x), pz(spot.cards.z));
      c.rotate(-spot.facing);
      c.strokeRect(-0.2 * PX, -0.26 * PX, 0.4 * PX, 0.52 * PX);
      c.restore();
    }
  });
  // A flat sheet just above the felt; clear of it, so the two never flicker.
  const sheet = addMesh(
    g,
    new THREE.PlaneGeometry(W, D),
    noOutline(toon('#ffffff', { map: tex, transparent: true, depthWrite: false })),
    { y: BLACKJACK_FELT_Y + 0.004, z: BJ_EDGE_Z + D / 2 },
  );
  sheet.rotation.x = -Math.PI / 2;
  sheet.castShadow = false;
}

/** The roulette felt's height: chips for bets sit on it. */
export const ROULETTE_FELT_Y = 1.13;

function buildRoulette(g: THREE.Group, seatCount: number, seats: THREE.Vector3[]): Extras {
  addMesh(g, rounded(4.6, 0.9, 2.4), mat.woodDark, { y: 0.45 });
  addMesh(g, rounded(4.8, 0.25, 2.6), mat.wood, { y: 1.0 });
  const layoutTex = canvasTexture(FELT.w, FELT.h, (c, w, h) => {
    c.fillStyle = PALETTE.felt;
    c.fillRect(0, 0, w, h);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 3;
    c.strokeStyle = '#fff';
    const label = (r: FeltRect, text: string, size: number) => {
      c.fillStyle = '#fff';
      c.font = `bold ${size}px ${FONT}`;
      c.fillText(text, r.x + r.w / 2, r.y + r.h / 2 + 2);
    };
    for (const cell of BOARD) {
      const r = feltRect(cell.spot);
      const spot = cell.spot;
      if (spot.type === 'straight') {
        // Numbers on their own red or black; zero on the green.
        if (spot.number > 0) {
          c.fillStyle = RED_NUMBERS.has(spot.number) ? PALETTE.red : PALETTE.ink;
          c.fillRect(r.x + 6, r.y + 6, r.w - 12, r.h - 12);
        }
        c.strokeRect(r.x, r.y, r.w, r.h);
        label(r, String(spot.number), 34);
      } else if (spot.type === 'red' || spot.type === 'black') {
        // A big diamond in the color.
        c.strokeRect(r.x, r.y, r.w, r.h);
        const [mx, my] = [r.x + r.w / 2, r.y + r.h / 2];
        c.fillStyle = spot.type === 'red' ? PALETTE.red : PALETTE.ink;
        c.beginPath();
        c.moveTo(mx, r.y + 14);
        c.lineTo(r.x + r.w - 18, my);
        c.lineTo(mx, r.y + r.h - 14);
        c.lineTo(r.x + 18, my);
        c.closePath();
        c.fill();
        c.stroke();
      } else {
        c.strokeRect(r.x, r.y, r.w, r.h);
        label(r, cell.label, spot.type === 'column' ? 30 : 36);
      }
    }
  });
  const felt = addMesh(
    g,
    new THREE.PlaneGeometry(FELT.width, FELT.depth),
    noOutline(finish(toon('#ffffff', { map: layoutTex }), 'cloth')),
    {
      x: FELT.x,
      y: ROULETTE_FELT_Y,
    },
  );
  felt.rotation.x = -Math.PI / 2;
  felt.castShadow = false;

  addMesh(g, new THREE.CylinderGeometry(0.95, 0.85, 0.25, 32), mat.wood, { x: -1.45, y: 1.2 });
  const wheelTex = canvasTexture(512, 512, (c, w) =>
    drawWheelFace(c, w, {
      red: PALETTE.red,
      black: PALETTE.ink,
      green: PALETTE.felt,
      gold: PALETTE.gold,
      font: FONT,
    }),
  );
  const rim = noOutline(toon(PALETTE.woodDark));
  const wheel = addMesh(
    g,
    new THREE.CylinderGeometry(0.8, 0.8, 0.06, 37),
    [rim, noOutline(toon('#ffffff', { map: wheelTex })), rim],
    {
      x: -1.45,
      y: 1.35,
    },
  );
  addMesh(wheel, new THREE.ConeGeometry(0.12, 0.35, 8), mat.gold, { y: 0.2 });
  const ball = addMesh(g, new THREE.SphereGeometry(0.06, 12, 8), toon('#ffffff'));
  chipTray(g, 0.25, ROULETTE_FELT_Y - 0.01, -1.0, 1.0);
  addSeats(g, 'roulette', seatCount, seats);

  // The ball rests in a pocket and turns with the wheel. A spin turns the wheel
  // three times while the ball circles the other way, slowing, and drops into
  // the target pocket exactly as the wheel stops.
  const centre = new THREE.Vector3(-1.45, 1.4, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const REST_R = 0.5;
  let resting = 0;
  let spin: { start: number; from: number; to: number; endAngle: number } | null = null;
  const pocketAt = (n: number, wheelAngle: number, r: number) => {
    const p = pocketLocal(n, r);
    return new THREE.Vector3(p.x, 0, p.z).applyAxisAngle(up, wheelAngle);
  };
  const placeBall = (offset: THREE.Vector3, lift = 0) =>
    ball.position
      .copy(centre)
      .add(offset)
      .setY(centre.y + lift);

  return {
    update(_time, dt) {
      const now = performance.now();
      if (!spin) {
        wheel.rotation.y += dt * 0.5;
        placeBall(pocketAt(resting, wheel.rotation.y, REST_R));
        return;
      }
      const t = Math.min(1, (now - spin.start) / ROULETTE_SPIN_MS);
      wheel.rotation.y = spin.from + (spin.to - spin.from) * easeOutCubic(t);
      // Ball angle in the table's x/z plane; it ends on the pocket.
      const angle = spin.endAngle - Math.PI * 2 * 5 * (1 - easeOutCubic(Math.min(1, t * 1.15)));
      const drop = Math.max(0, (t - 0.6) / 0.4);
      const r = 0.74 - (0.74 - REST_R) * easeOutCubic(drop);
      const bounce =
        drop > 0 && drop < 1 ? Math.abs(Math.sin(drop * Math.PI * 4)) * 0.05 * (1 - drop) : 0;
      placeBall(new THREE.Vector3(Math.cos(angle) * r, 0, Math.sin(angle) * r), bounce);
      if (t >= 1) spin = null;
    },
    spinTo(number, animate) {
      resting = number;
      if (!animate) {
        spin = null;
        return;
      }
      const from = wheel.rotation.y;
      const to = from + Math.PI * 2 * 3;
      const end = pocketAt(number, to, REST_R);
      spin = { start: performance.now(), from, to, endAngle: Math.atan2(end.z, end.x) };
    },
  };
}

/**
 * The race book: a long counter with the bookie behind it, and a big screen on
 * the wall above showing the race (the same drawing as the betting screen and
 * the TVs). Players stand in a row in front.
 */
function buildRaceBook(
  g: THREE.Group,
  count: number,
  seats: THREE.Vector3[],
  /** Out at the track: an open booth (the race is right there), not a counter under a screen. */
  booth = false,
): Extras {
  addMesh(g, rounded(6, 1.1, 0.9, 0.08), mat.wood, { y: 0.55 });
  addMesh(g, rounded(6.2, 0.12, 1.05, 0.05), mat.gold, { y: 1.16 });
  addMesh(g, rounded(5.8, 0.6, 0.06, 0.03), toon('#2fae64'), { y: 0.55, z: 0.46 });
  if (booth) {
    buildTrackBooth(g);
    for (const s of localSeats('horses', count)) seats.push(new THREE.Vector3(s.x, 0, s.z));
    return {};
  }
  // The screen and its frame, up on the wall behind.
  const W = 640;
  const H = 300;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  addMesh(g, rounded(6.1, 2.95, 0.2, 0.08), toon(PALETTE.ink), { y: 3.35, z: -1.32 });
  const screen = addMesh(
    g,
    new THREE.PlaneGeometry(5.8, 5.8 * (H / W)),
    noOutline(new THREE.MeshBasicMaterial({ map: texture })),
    { y: 3.35, z: -1.2 },
  );
  screen.castShadow = false;
  const sign = canvasTexture(512, 96, (c, w, h) => {
    c.beginPath();
    c.roundRect(4, 4, w - 8, h - 8, 30);
    c.fillStyle = '#2fae64';
    c.fill();
    c.lineWidth = 6;
    c.strokeStyle = PALETTE.gold;
    c.stroke();
    c.font = `900 54px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.fillText('🏇 CHIP DOWNS', w / 2, h / 2 + 3);
  });
  addMesh(
    g,
    new THREE.PlaneGeometry(3.4, 0.64),
    noOutline(new THREE.MeshBasicMaterial({ map: sign, transparent: true })),
    { y: 5.25, z: -1.2 },
  ).castShadow = false;
  for (const s of localSeats('horses', count)) seats.push(new THREE.Vector3(s.x, 0, s.z));
  let last = -1;
  return {
    update(time: number) {
      // About ten pictures a second is plenty for a screen across the room.
      if (time - last < 0.1) return;
      last = time;
      drawRace(canvas.getContext('2d')!, W, H, raceFeed.view, raceFeed.now());
      texture.needsUpdate = true;
    },
  };
}

/**
 * The Track Window's booth round its counter: white posts, a green-and-white striped roof,
 * and a sign on its front. Open at the back, so you look over the clerk at the track.
 */
function buildTrackBooth(g: THREE.Group): void {
  const white = toon('#f3efe6');
  for (const x of [-3.2, 3.2])
    for (const z of [-1.5, 0.75])
      addMesh(g, new THREE.CylinderGeometry(0.09, 0.09, 3.2, 8), white, { x, y: 1.6, z });
  const stripes = canvasTexture(256, 32, (c, w, h) => {
    for (let i = 0; i < 12; i++) {
      c.fillStyle = i % 2 ? '#2fae64' : '#fff7e8';
      c.fillRect((i * w) / 12, 0, w / 12, h);
    }
  });
  const roof = addMesh(g, new THREE.BoxGeometry(7.2, 0.14, 3), toon('#ffffff', { map: stripes }), {
    y: 3.28,
    z: -0.375,
  });
  roof.rotation.x = -0.08;
  // A scalloped edge along the front.
  for (let i = 0; i < 12; i++)
    addMesh(
      g,
      new THREE.CylinderGeometry(0.3, 0.3, 0.06, 12, 1, false, 0, Math.PI),
      toon(i % 2 ? '#2fae64' : '#fff7e8'),
      { x: -3.3 + i * 0.6, y: 3.1, z: 1.12 },
    ).rotation.set(Math.PI / 2, Math.PI / 2, 0);
  const sign = canvasTexture(512, 112, (c, w, h) => {
    c.beginPath();
    c.roundRect(4, 4, w - 8, h - 8, 30);
    c.fillStyle = '#2fae64';
    c.fill();
    c.lineWidth = 6;
    c.strokeStyle = PALETTE.gold;
    c.stroke();
    c.font = `900 52px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.fillText('🎟️ BET HERE', w / 2, h / 2 + 3);
  });
  const board = addMesh(
    g,
    new THREE.PlaneGeometry(3.4, 0.74),
    noOutline(new THREE.MeshBasicMaterial({ map: sign, transparent: true })),
    { y: 3.85, z: 1.0 },
  );
  board.castShadow = false;
  // The sign's backing.
  addMesh(g, new THREE.BoxGeometry(3.3, 0.66, 0.05), toon('#1d5c38'), { y: 3.85, z: 0.97 });
}

/**
 * A prize wheel on a stand, upright and facing the player: the face drawn
 * from the same slices as the playing screen, a gold rim of bulbs that chase
 * round while it turns, and the pointer at the top.
 */
function buildPrizeWheel(g: THREE.Group, big: boolean, seats: THREE.Vector3[]): Extras {
  const radius = big ? 1.75 : 1.5;
  const hubY = radius + 1.05;
  // The stand: a base, and an A-frame behind the wheel.
  addMesh(g, rounded(2.6, 0.3, 1.6, 0.12), mat.woodDark, { y: 0.15, z: -0.3 });
  for (const s of [-1, 1]) {
    const leg = addMesh(g, rounded(0.22, hubY + 0.4, 0.22, 0.06), mat.gold, {
      x: s * 0.55,
      y: (hubY + 0.4) / 2,
      z: -0.45,
    });
    leg.rotation.z = s * 0.18;
  }
  const spinner = new THREE.Group();
  spinner.position.set(0, hubY, -0.2);
  g.add(spinner);
  const face = canvasTexture(1024, 1024, (c, w) => drawWheel(c, w));
  addMesh(spinner, new THREE.CylinderGeometry(radius, radius, 0.18, 48), mat.gold, {}).rotation.x =
    Math.PI / 2;
  // The face, unlit so its colors match the playing screen's key, just in front of the disc.
  const faceMesh = addMesh(
    spinner,
    new THREE.CircleGeometry(radius * 0.98, 64),
    noOutline(new THREE.MeshBasicMaterial({ map: face })),
    { z: 0.1 },
  );
  faceMesh.castShadow = false;
  const bulbs: THREE.MeshBasicMaterial[] = [];
  const bulbOn = new THREE.Color('#fff3b0');
  const bulbOff = new THREE.Color('#8a6a20');
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const m = new THREE.MeshBasicMaterial({ color: bulbOff });
    bulbs.push(m);
    addMesh(g, new THREE.SphereGeometry(0.07, 8, 6), noOutline(m), {
      x: Math.sin(a) * (radius + 0.16),
      y: hubY + Math.cos(a) * (radius + 0.16),
      z: -0.2,
    });
  }
  addMesh(g, new THREE.TorusGeometry(radius + 0.16, 0.06, 6, 48), mat.gold, { y: hubY, z: -0.2 });
  // The pointer at the top, pointing down into the wheel.
  const pointer = addMesh(g, new THREE.ConeGeometry(0.2, 0.5, 4), toon(PALETTE.red), {
    y: hubY + radius + 0.3,
    z: 0.0,
  });
  pointer.rotation.z = Math.PI;
  // A chair off to one side, so you don't block your own view of the wheel.
  addSeats(g, 'wheel', 1, seats);
  let angle = 0;
  let last = 0;
  return {
    turnWheel(to: number) {
      angle = to;
      // Clockwise as seen by the player, who looks along -z.
      spinner.rotation.z = -to;
    },
    update(time: number) {
      // Bulbs chase while it's turning, and twinkle slowly when it's still.
      const moving = Math.abs(angle - last) > 1e-4;
      last = angle;
      const lead = moving ? Math.floor(angle / ((Math.PI * 2) / 24)) : Math.floor(time * 2);
      bulbs.forEach((m, i) => m.color.copy((i + lead) % (moving ? 3 : 2) === 0 ? bulbOn : bulbOff));
    },
  };
}

/** How wide a plinko board's face is (m); its height follows from the board's shape. */
const PLINKO_W = 2.3;
const PLINKO_H = (PLINKO_W * PLINKO_BOARD.height) / PLINKO_BOARD.width;
const PLINKO_BOTTOM = 0.75;

/**
 * A plinko board standing against the wall: a tall panel of pegs in a gold frame, lights
 * along the top. Chips dropped on it fall down the face, peg to peg, into their pockets.
 */
function buildPlinkoBoard(g: THREE.Group, big: boolean, seats: THREE.Vector3[]): Extras {
  const W = PLINKO_W;
  const H = PLINKO_H;
  const y0 = PLINKO_BOTTOM;
  // The cabinet behind the face, its base, and a gold frame round the face.
  addMesh(g, rounded(W + 0.5, H + 0.7, 0.45, 0.1), toon(big ? '#7b4bd1' : '#e8414b'), {
    y: y0 + H / 2 + 0.1,
    z: -0.35,
  });
  addMesh(g, rounded(W + 0.8, y0, 1.1, 0.1), mat.woodDark, { y: y0 / 2, z: -0.25 });
  for (const sx of [-1, 1])
    addMesh(g, rounded(0.12, H + 0.2, 0.14, 0.04), mat.gold, {
      x: (sx * (W + 0.12)) / 2,
      y: y0 + H / 2,
      z: -0.06,
    });
  for (const sy of [0, 1])
    addMesh(g, rounded(W + 0.24, 0.12, 0.14, 0.04), mat.gold, { y: y0 + sy * H, z: -0.06 });
  const face = canvasTexture(
    512,
    Math.round((512 * PLINKO_BOARD.height) / PLINKO_BOARD.width),
    (c, w, h) => drawBoard(c, w, h),
  );
  const faceMesh = addMesh(
    g,
    new THREE.PlaneGeometry(W, H),
    noOutline(new THREE.MeshBasicMaterial({ map: face })),
    { y: y0 + H / 2, z: -0.1 },
  );
  faceMesh.castShadow = false;
  // A marquee on top: PLINKO in lights.
  const sign = canvasTexture(512, 128, (c, w, h) => {
    c.fillStyle = '#1d1238';
    c.beginPath();
    c.roundRect(0, 0, w, h, 28);
    c.fill();
    c.font = `900 84px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.gold;
    c.fillText('PLINKO', w / 2, h / 2 + 4);
  });
  const marquee = addMesh(
    g,
    new THREE.PlaneGeometry(W * 0.8, W * 0.2),
    noOutline(new THREE.MeshBasicMaterial({ map: sign, transparent: true })),
    { y: y0 + H + 0.55, z: -0.1 },
  );
  marquee.castShadow = false;
  const bulbs: THREE.MeshBasicMaterial[] = [];
  const bulbOn = new THREE.Color('#fff3b0');
  const bulbOff = new THREE.Color('#8a6a20');
  for (let i = 0; i < 12; i++) {
    const m = new THREE.MeshBasicMaterial({ color: bulbOff });
    bulbs.push(m);
    addMesh(g, new THREE.SphereGeometry(0.06, 8, 6), noOutline(m), {
      x: -W / 2 + (i + 0.5) * (W / 12),
      y: y0 + H + 0.2,
      z: -0.08,
    });
  }
  addSeats(g, 'plinko', 1, seats);

  // The chips falling now, each a red disc facing out; spares kept for the next drops.
  const unit = W / PLINKO_BOARD.width;
  const chipGeo = new THREE.CylinderGeometry(unit * 0.34, unit * 0.34, 0.05, 20);
  const chipMat = toon(PALETTE.red);
  const falling: Array<{
    mesh: THREE.Mesh;
    path: readonly number[];
    start: number;
    landed: boolean;
  }> = [];
  const spare: THREE.Mesh[] = [];
  const place = (mesh: THREE.Object3D, p: { u: number; v: number }) => {
    const { fx, fy } = toFraction(p);
    mesh.position.set((fx - 0.5) * W, y0 + (1 - fy) * H, -0.04);
  };
  // A glow over the pocket a chip lands in.
  const glowMat = new THREE.MeshBasicMaterial({ color: '#fff3b0', transparent: true, opacity: 0 });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(unit * 0.95, unit * 1.6), noOutline(glowMat));
  g.add(glow);
  let glowAt = -Infinity;
  return {
    dropChip(path) {
      const mesh = spare.pop() ?? new THREE.Mesh(chipGeo, chipMat);
      mesh.rotation.x = Math.PI / 2;
      mesh.visible = true;
      g.add(mesh);
      falling.push({ mesh, path, start: performance.now(), landed: false });
    },
    update(time: number) {
      const now = performance.now();
      for (let i = falling.length - 1; i >= 0; i--) {
        const c = falling[i]!;
        const t = (now - c.start) / FALL_MS;
        place(c.mesh, chipAt(c.path, t));
        if (t >= 1 && !c.landed) {
          // In its pocket: light it up.
          c.landed = true;
          glowAt = now;
          place(glow, chipAt(c.path, 1));
          glow.position.z = -0.02;
        }
        if (t < 1.25) continue;
        c.mesh.visible = false;
        spare.push(c.mesh);
        falling.splice(i, 1);
      }
      glowMat.opacity = Math.max(0, 0.55 - (now - glowAt) / 1200);
      // The bulbs chase while chips fall, and twinkle when the board's quiet.
      const lit = falling.length ? Math.floor(time * 12) : Math.floor(time * 2);
      bulbs.forEach((m, i) =>
        m.color.copy((i + lit) % (falling.length ? 3 : 2) === 0 ? bulbOn : bulbOff),
      );
    },
  };
}

function buildSlotMachine(g: THREE.Group, color: string, seats: THREE.Vector3[]): Extras {
  addMesh(g, rounded(1.5, 2.6, 1.1, 0.18), toon(color), { y: 1.3 });
  addMesh(g, rounded(1.6, 0.25, 1.2), mat.gold, { y: 2.62 });
  addMesh(g, rounded(1.3, 0.3, 0.5), toon(PALETTE.ink), { y: 1.05, z: 0.55 });
  const drawScreen =
    (icons: readonly string[]) => (c: CanvasRenderingContext2D, w: number, h: number) => {
      c.clearRect(0, 0, w, h);
      c.beginPath();
      c.roundRect(0, 0, w, h, 18);
      c.fillStyle = '#fffaf0';
      c.fill();
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      icons.forEach((icon, i) => {
        const seven = icon === '7';
        c.font = seven
          ? `900 92px ${FONT}`
          : '72px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
        c.fillStyle = PALETTE.red;
        c.fillText(icon, 45 + i * 83, h / 2 + 6);
      });
      c.fillStyle = '#2a183844';
      c.fillRect(86, 10, 4, h - 20);
      c.fillRect(168, 10, 4, h - 20);
    };
  const screen = canvasTexture(256, 160, drawScreen(['7', '7', '7']));
  addMesh(
    g,
    new THREE.PlaneGeometry(1.1, 0.7),
    noOutline(new THREE.MeshBasicMaterial({ map: screen })),
    {
      y: 1.85,
      z: 0.56,
    },
  ).castShadow = false;
  addMesh(g, new THREE.CylinderGeometry(0.05, 0.05, 0.8, 8), toon('#c9c9d6'), {
    x: 0.9,
    y: 1.9,
    z: 0.1,
  });
  addMesh(g, new THREE.SphereGeometry(0.15, 16, 12), toon(PALETTE.red), {
    x: 0.9,
    y: 2.35,
    z: 0.1,
  });
  const lightMat = noOutline(new THREE.MeshBasicMaterial({ color: PALETTE.neonGold }));
  lightMat.userData.live = true;
  addMesh(g, new THREE.SphereGeometry(0.3, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), lightMat, {
    y: 2.74,
  });
  // A chair in front of the machine, like the tables'.
  addSeats(g, 'slots', 1, seats);
  const phase = Math.random() * 10;
  return {
    update: (time) =>
      lightMat.color.set(Math.sin(time * 6 + phase) > 0 ? PALETTE.neonGold : PALETTE.neonPink),
    showLine(icons) {
      const canvas = screen.image as HTMLCanvasElement;
      drawScreen(icons)(canvas.getContext('2d')!, canvas.width, canvas.height);
      screen.needsUpdate = true;
    },
  };
}

// ---------------------------------------------------------------------------
// craps

/** The six faces of a die, for BoxGeometry's material order (+x, -x, +y, -y, +z, -z). */
const DIE_FACE_VALUES = [3, 4, 1, 6, 2, 5];
/** Rotation that turns each value up (+y), given DIE_FACE_VALUES. */
const DIE_UP: Record<number, THREE.Euler> = {
  1: new THREE.Euler(0, 0, 0),
  6: new THREE.Euler(Math.PI, 0, 0),
  2: new THREE.Euler(-Math.PI / 2, 0, 0),
  5: new THREE.Euler(Math.PI / 2, 0, 0),
  3: new THREE.Euler(0, 0, Math.PI / 2),
  4: new THREE.Euler(0, 0, -Math.PI / 2),
};
const PIPS: Record<number, Array<[number, number]>> = {
  1: [[0, 0]],
  2: [
    [-1, -1],
    [1, 1],
  ],
  3: [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
};
let dieMaterials: THREE.Material[] | null = null;

function dieMesh(): THREE.Mesh {
  dieMaterials ??= DIE_FACE_VALUES.map((v) =>
    noOutline(
      toon('#ffffff', {
        map: canvasTexture(96, 96, (c, w) => {
          c.fillStyle = '#fff8f0';
          c.fillRect(0, 0, w, w);
          c.fillStyle = v === 1 ? PALETTE.red : PALETTE.ink;
          for (const [x, y] of PIPS[v]!) {
            c.beginPath();
            c.arc(w / 2 + x * 26, w / 2 + y * 26, v === 1 ? 14 : 10, 0, Math.PI * 2);
            c.fill();
          }
        }),
      }),
    ),
  );
  const die = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.24, 0.24, 2, 0.04), dieMaterials);
  die.castShadow = true;
  return die;
}

/** Where each point's number box is on the felt (table space). */
export const crapsPointBox = pointBox;

function buildCraps(g: THREE.Group, seatCount: number, seats: THREE.Vector3[]): Extras {
  const W = 6.4;
  const D = 3.0;
  const TOP = 1.15;
  addMesh(g, rounded(W - 0.8, 0.9, D - 0.8), mat.woodDark, { y: 0.45 });
  addMesh(g, rounded(W, 0.3, D, 0.08), mat.wood, { y: TOP - 0.15 });
  // The felt, with the layout printed on it
  const felt = canvasTexture(1024, 480, (c, w, h) => {
    c.fillStyle = PALETTE.felt;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#fff';
    c.lineWidth = 5;
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const box = (x: number, y: number, bw: number, bh: number, text: string, size: number) => {
      c.strokeRect(x, y, bw, bh);
      c.font = `900 ${size}px ${FONT}`;
      c.fillText(text, x + bw / 2, y + bh / 2);
    };
    // Point boxes along the back, the come and field areas, then the pass line at the front.
    [4, 5, 6, 8, 9, 10].forEach((n, i) =>
      box(160 + i * 112, 30, 112, 90, n === 6 ? 'SIX' : n === 9 ? 'NINE' : String(n), 40),
    );
    box(40, 30, 110, 90, "DON'T COME", 18);
    box(40, 130, 944, 100, 'COME', 54);
    c.fillStyle = '#ffd84d';
    c.font = `900 34px ${FONT}`;
    c.strokeRect(40, 240, 944, 90);
    c.fillText('FIELD   2 · 3 · 4 · 9 · 10 · 11 · 12', 512, 285);
    c.fillStyle = '#fff';
    box(40, 340, 944, 50, "DON'T PASS BAR", 26);
    box(40, 395, 944, 70, 'PASS LINE', 44);
  });
  const top = addMesh(
    g,
    new THREE.PlaneGeometry(W - 0.5, D - 0.5),
    noOutline(finish(toon('#ffffff', { map: felt }), 'cloth')),
    { y: TOP + 0.005 },
  );
  top.rotation.x = -Math.PI / 2;
  top.castShadow = false;
  // The box man's chips, in front of the dealer on the far side.
  chipTray(g, 0, TOP + 0.005, -1.08, 1.4);
  // Rails around the edge for the dice to bounce off
  for (const side of [-1, 1]) {
    addMesh(g, rounded(W, 0.3, 0.25, 0.06), mat.wood, { y: TOP + 0.12, z: side * (D / 2 - 0.12) });
    addMesh(g, rounded(0.25, 0.3, D, 0.06), mat.wood, { x: side * (W / 2 - 0.12), y: TOP + 0.12 });
  }
  addSeats(g, 'craps', seatCount, seats);

  // The ON/OFF puck: white side up on the point's box, black "OFF" side up beside it.
  const puckTex = (on: boolean) =>
    canvasTexture(128, 128, (c, w) => {
      c.fillStyle = on ? '#ffffff' : '#2a1838';
      c.beginPath();
      c.arc(w / 2, w / 2, w / 2, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = on ? '#2a1838' : '#ffffff';
      c.font = `900 44px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(on ? 'ON' : 'OFF', w / 2, w / 2 + 2);
    });
  const onMat = noOutline(toon('#ffffff', { map: puckTex(true), transparent: true }));
  const offMat = noOutline(toon('#ffffff', { map: puckTex(false), transparent: true }));
  const puck = addMesh(g, new THREE.CircleGeometry(0.2, 24), offMat, { y: TOP + 0.03 });
  puck.rotation.x = -Math.PI / 2;
  puck.castShadow = false;
  const placePuck = (point: number | null) => {
    const at = point ? crapsPointBox(point) : { x: -2.6, z: -0.85 };
    puck.position.set(at.x, TOP + 0.03, at.z);
    puck.material = point ? onMat : offMat;
  };
  placePuck(null);

  // The dice rest in front of the stickman until thrown.
  const dice = [dieMesh(), dieMesh()];
  const rest = [
    new THREE.Vector3(0.1, TOP + 0.12, -0.35),
    new THREE.Vector3(0.45, TOP + 0.12, -0.3),
  ];
  dice.forEach((d, i) => {
    d.position.copy(rest[i]!);
    g.add(d);
  });
  let showing: [number, number] = [5, 2];
  let pendingPoint: number | null | undefined;
  let throwState: {
    start: number;
    from: THREE.Vector3[];
    to: THREE.Vector3[];
    yaw: number[];
    spin: THREE.Vector3[];
  } | null = null;
  const faceUp = (d: THREE.Mesh, value: number, yaw: number) => {
    d.quaternion
      .setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
      .multiply(new THREE.Quaternion().setFromEuler(DIE_UP[value]!));
  };
  dice.forEach((d, i) => faceUp(d, showing[i]!, i * 0.4));

  return {
    update() {
      if (!throwState) return;
      const t = Math.min(1, (performance.now() - throwState.start) / DICE_ROLL_MS);
      dice.forEach((d, i) => {
        const from = throwState!.from[i]!;
        const to = throwState!.to[i]!;
        // Out across the felt, bouncing lower each time, slowing to a stop.
        const k = easeOutCubic(t);
        d.position.lerpVectors(from, to, k);
        const bounce = Math.abs(Math.sin(t * Math.PI * 3.5)) * 0.7 * (1 - t) * (1 - t);
        d.position.y = to.y + bounce;
        faceUp(d, showing[i]!, throwState!.yaw[i]!);
        const left = (1 - t) * (1 - t);
        const spin = throwState!.spin[i]!;
        d.quaternion.premultiply(
          new THREE.Quaternion().setFromEuler(
            new THREE.Euler(spin.x * left, spin.y * left, spin.z * left),
          ),
        );
      });
      if (t >= 1) {
        throwState = null;
        if (pendingPoint !== undefined) placePuck(pendingPoint);
        pendingPoint = undefined;
      }
    },
    rollDice(values, animate) {
      showing = [values[0], values[1]];
      const to = [
        new THREE.Vector3(0.6 + Math.random() * 1.2, TOP + 0.12, -0.5 + Math.random() * 0.5),
        new THREE.Vector3(1.0 + Math.random() * 1.2, TOP + 0.12, -0.1 + Math.random() * 0.5),
      ];
      const yaw = [Math.random() * Math.PI * 2, Math.random() * Math.PI * 2];
      if (!animate) {
        dice.forEach((d, i) => {
          d.position.copy(to[i]!);
          faceUp(d, showing[i]!, yaw[i]!);
        });
        return;
      }
      const from = [
        new THREE.Vector3(-2.6, TOP + 0.6, 0.9),
        new THREE.Vector3(-2.4, TOP + 0.7, 1.0),
      ];
      const spin = [0, 1].map(
        () =>
          new THREE.Vector3(8 + Math.random() * 8, 4 + Math.random() * 6, 8 + Math.random() * 8),
      );
      throwState = { start: performance.now(), from, to, yaw, spin };
    },
    setPoint(point) {
      // Mid-throw: move the puck when the dice land.
      if (throwState) pendingPoint = point;
      else placePuck(point);
    },
  };
}
