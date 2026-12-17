/**
 * The sportsbook on the Games Floor: a betting counter against the back wall, under a big
 * board of the next NFL games and their prices (redrawn whenever the odds come in).
 */
import {
  SPORTSBOOK,
  WALL_GAP,
  fairChances,
  formatPrice,
  type SportsBoard,
  type StationLayout,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { FONT, PALETTE, addMesh, noOutline, toon } from '../style/toon';
import { shortName } from '../ui/sportsbookLogic';

export interface SportsbookCounter {
  group: THREE.Group;
  /** Show these games on the big board. */
  setBoard(board: SportsBoard): void;
}

// Under the floor's name sign, above the counter.
const BOARD_W = 5.4;
const BOARD_H = 1.8;
const BOARD_Y = 2.25;
const PX = 320; // canvas pixels per metre
/** Games that fit on the board at once. */
const ROWS = 5;

export function buildSportsbook(station: StationLayout, backWallZ: number): SportsbookCounter {
  const group = new THREE.Group();
  group.name = 'sportsbook';
  const { x, z } = SPORTSBOOK;

  // The counter: dark wood, a gold rim, a green felt top like a betting window's.
  const wood = toon('#4a2a1c');
  addMesh(group, new THREE.BoxGeometry(3.9, 1.05, 0.85), wood, { x, y: 0.525, z });
  addMesh(group, new THREE.BoxGeometry(4.05, 0.08, 1), toon(PALETTE.gold), {
    x,
    y: 1.09,
    z,
  });
  addMesh(group, new THREE.BoxGeometry(3.7, 0.02, 0.7), toon('#1f7a4a'), { x, y: 1.14, z });
  // A stripe of team colors across its front.
  const stripes = ['#c8102e', '#203731', '#002244', '#ffb612', '#0085ca', '#a71930'];
  stripes.forEach((c, i) => {
    addMesh(group, new THREE.BoxGeometry(0.6, 0.18, 0.02), noOutline(toon(c)), {
      x: x - 1.5 + i * 0.6,
      y: 0.78,
      z: z + 0.435,
    });
  });

  // The big board on the back wall.
  const canvas = document.createElement('canvas');
  canvas.width = BOARD_W * PX;
  canvas.height = BOARD_H * PX;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  // On the wall's inner face (it's half a metre thick), clear of the baseboard.
  const wallZ = backWallZ + 0.32;
  addMesh(group, new THREE.BoxGeometry(BOARD_W + 0.3, BOARD_H + 0.3, 0.12), toon(PALETTE.ink), {
    x,
    y: BOARD_Y,
    z: wallZ,
  });
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(BOARD_W, BOARD_H),
    noOutline(new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })),
  );
  screen.position.set(x, BOARD_Y, wallZ + 0.07);
  group.add(screen);

  const draw = (board: SportsBoard | null) => {
    const g = canvas.getContext('2d')!;
    const w = canvas.width;
    const h = canvas.height;
    g.fillStyle = '#0d1a2b';
    g.fillRect(0, 0, w, h);
    // Header.
    const head = 110;
    g.fillStyle = '#ffc83d';
    g.fillRect(0, 0, w, head);
    g.fillStyle = '#1a1026';
    g.font = `900 70px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('SPORTSBOOK  ·  NFL MONEYLINE', w / 2, head / 2 + 4);
    const games = board?.games.slice(0, ROWS) ?? [];
    if (!games.length) {
      g.fillStyle = '#ffffff';
      g.font = `900 64px ${FONT}`;
      const why = !board
        ? 'LOADING THE ODDS…'
        : board.open
          ? 'NO GAMES ON THE BOARD'
          : 'BOARD CLOSED';
      g.fillText(why, w / 2, (h + head) / 2);
    }
    const rowH = (h - head - 10) / ROWS;
    games.forEach((game, i) => {
      const y = head + 5 + i * rowH + rowH / 2;
      if (i % 2) {
        g.fillStyle = 'rgba(255,255,255,0.06)';
        g.fillRect(0, y - rowH / 2, w, rowH);
      }
      const chance = fairChances(game);
      const price = (p: number, right: number) => {
        g.textAlign = 'right';
        g.fillStyle = p < 0 ? '#7cf29a' : '#ffd66b';
        g.fillText(formatPrice(p), right, y);
      };
      g.textBaseline = 'middle';
      g.font = `900 44px ${FONT}`;
      g.textAlign = 'left';
      g.fillStyle = '#ffffff';
      g.fillText(shortName(game.away).toUpperCase(), 36, y);
      g.fillText(`@ ${shortName(game.home).toUpperCase()}`, w * 0.33, y);
      price(game.awayPrice, w * 0.3);
      price(game.homePrice, w * 0.63);
      g.textAlign = 'right';
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.font = `700 34px ${FONT}`;
      g.fillText(
        `${Math.round(chance.away * 100)}% · ${Math.round(chance.home * 100)}%`,
        w * 0.77,
        y,
      );
      g.fillText(boardTime(game.start), w - 30, y);
    });
    texture.needsUpdate = true;
  };
  draw(null);

  group.userData.station = station.id;
  return { group, setBoard: draw };
}

/** Where the Games Floor's back wall stands. */
export function backWallOf(minZ: number): number {
  return minZ - WALL_GAP;
}

const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
const CLOCK = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

/** "SUN 10:00 AM": short enough for the board. */
function boardTime(start: number): string {
  const d = new Date(start);
  return `${WEEKDAY.format(d)} ${CLOCK.format(d)}`.toUpperCase();
}
