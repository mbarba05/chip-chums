/**
 * Chip Invaders, the game on the arcade cabinet you can buy for your house: rows of rowdy chips
 * march down on you, faster as there are fewer of them, and each wave starts lower. Just the
 * rules, so they can be tested without a screen (see ui/arcadePanel.ts for the picture).
 */
export const FIELD = { w: 240, h: 300 };
export const SHIP = { y: 280, half: 10, speed: 130 };
const COLS = 8;
const ROWS = 4;
const ALIEN = { half: 8, gapX: 24, gapY: 20 };
const SHOT_SPEED = 300;
const BOMB_SPEED = 95;
const FIRE_GAP = 0.32;
/** Safe for this long after losing a life (seconds). */
const SAFE = 1.6;
/** A lost frame or two never makes anything jump past something else. */
const LONGEST_STEP = 1 / 60;

export interface Alien {
  x: number;
  y: number;
  row: number;
}
interface Spot {
  x: number;
  y: number;
}
export interface Invaders {
  ship: number;
  lives: number;
  score: number;
  wave: number;
  aliens: Alien[];
  /** Which way they're marching: 1 right, -1 left. */
  dir: 1 | -1;
  shots: Spot[];
  bombs: Spot[];
  reload: number;
  safe: number;
  over: boolean;
}
export type ArcadeEvent = 'fire' | 'hit' | 'hurt' | 'wave' | 'over';

const lineUp = (wave: number): Alien[] =>
  Array.from({ length: COLS * ROWS }, (_, i) => ({
    x: 30 + (i % COLS) * ALIEN.gapX,
    y: 36 + Math.floor(i / COLS) * ALIEN.gapY + Math.min(5, wave - 1) * 12,
    row: Math.floor(i / COLS),
  }));

export const newGame = (): Invaders => ({
  ship: FIELD.w / 2,
  lives: 3,
  score: 0,
  wave: 1,
  aliens: lineUp(1),
  dir: 1,
  shots: [],
  bombs: [],
  reload: 0,
  safe: 0,
  over: false,
});

/** The back rows are worth more. */
export const worth = (row: number): number => (ROWS - row) * 10;

/** Play on for `dt` seconds. Returns what happened, for the sounds. */
export function play(
  g: Invaders,
  input: { move: number; fire: boolean },
  dt: number,
  rand: () => number = Math.random,
): ArcadeEvent[] {
  const events: ArcadeEvent[] = [];
  for (let left = dt; left > 1e-9 && !g.over; left -= LONGEST_STEP)
    step(g, input, Math.min(left, LONGEST_STEP), rand, events);
  return events;
}

function step(
  g: Invaders,
  input: { move: number; fire: boolean },
  dt: number,
  rand: () => number,
  events: ArcadeEvent[],
): void {
  g.ship = Math.min(
    FIELD.w - SHIP.half,
    Math.max(SHIP.half, g.ship + Math.sign(input.move) * SHIP.speed * dt),
  );
  g.reload -= dt;
  g.safe = Math.max(0, g.safe - dt);
  if (input.fire && g.reload <= 0) {
    g.reload = FIRE_GAP;
    g.shots.push({ x: g.ship, y: SHIP.y - 10 });
    events.push('fire');
  }

  // The march: along, then down a step and back at the edge.
  const gone = 1 - g.aliens.length / (COLS * ROWS);
  const pace = (12 + g.wave * 4) * (1 + gone * 3);
  for (const a of g.aliens) a.x += g.dir * pace * dt;
  const turned = g.aliens.some((a) =>
    g.dir > 0 ? a.x > FIELD.w - ALIEN.half - 2 : a.x < ALIEN.half + 2,
  );
  if (turned) {
    g.dir = g.dir > 0 ? -1 : 1;
    for (const a of g.aliens) a.y += 9;
  }

  for (const s of g.shots) s.y -= SHOT_SPEED * dt;
  g.shots = g.shots.filter((s) => {
    const i = g.aliens.findIndex(
      (a) => Math.abs(a.x - s.x) < ALIEN.half + 1 && Math.abs(a.y - s.y) < ALIEN.half,
    );
    if (i < 0) return s.y > 0;
    g.score += worth(g.aliens[i]!.row);
    g.aliens.splice(i, 1);
    events.push('hit');
    return false;
  });

  if (g.aliens.length && g.bombs.length < 2 + g.wave && rand() < (0.5 + g.wave * 0.2) * dt) {
    const from = g.aliens[Math.floor(rand() * g.aliens.length)]!;
    g.bombs.push({ x: from.x, y: from.y + ALIEN.half });
  }
  let hurt = false;
  for (const b of g.bombs) b.y += (BOMB_SPEED + g.wave * 6) * dt;
  g.bombs = g.bombs.filter((b) => {
    if (!g.safe && Math.abs(b.x - g.ship) < SHIP.half && Math.abs(b.y - SHIP.y) < 7) {
      hurt = true;
      return false;
    }
    return b.y < FIELD.h;
  });
  if (hurt) {
    g.lives--;
    g.safe = SAFE;
    g.bombs = [];
    events.push('hurt');
  }
  // Out of lives, or they've landed.
  if (g.lives <= 0 || g.aliens.some((a) => a.y > SHIP.y - 14)) {
    g.over = true;
    events.push('over');
  } else if (!g.aliens.length) {
    g.wave++;
    g.aliens = lineUp(g.wave);
    g.dir = 1;
    g.shots = [];
    g.bombs = [];
    events.push('wave');
  }
}
