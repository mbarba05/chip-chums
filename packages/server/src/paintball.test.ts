import {
  PAINT_DECK,
  PAINT_DESK,
  PAINT_FEE,
  PAINT_FIELD,
  PAINT_FIGHTERS,
  PAINT_FIRE_MS,
  PAINT_MATCH_MS,
  PAINT_OUT_MS,
  PAINT_SAFE_MS,
  PAINT_TAG_CASH,
  PAINT_WIN_CASH,
  CASINO_FLOOR,
  clearShot,
  isWalkable,
} from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryAccountStore } from './accounts/memoryStore';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

let time: number;
let server: GameServer;
beforeEach(() => {
  time = 1_000_000;
  server = new GameServer({ now: () => time, store: new MemoryAccountStore(), npcs: false });
});

const FX = (PAINT_FIELD.minX + PAINT_FIELD.maxX) / 2;
const FZ = (PAINT_FIELD.minZ + PAINT_FIELD.maxZ) / 2;

function joined(name: string): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  return c;
}

/** At the desk, signed up. */
function player(name: string): FakeClient {
  const c = joined(name);
  Object.assign(c.session, { x: PAINT_DESK.x, z: PAINT_DESK.z + 1.5, level: 0 });
  c.send({ type: 'paintJoin' });
  return c;
}

interface Fighter {
  id: string;
  bot: boolean;
  score: number;
  x: number;
  z: number;
  safeUntil: number;
  nextShotAt: number;
  pauseUntil: number;
  goal: unknown;
}
const fighters = (): Map<string, Fighter> =>
  [
    ...(
      server as unknown as {
        paintballs: Map<string, { match: { fighters: Map<string, Fighter> } | null }>;
      }
    ).paintballs.values(),
  ][0]!.match!.fighters;

/** Just the players: the bots sent home (so they can't get in the way). */
function noBots(): void {
  for (const [id, f] of fighters()) if (f.bot) fighters().delete(id);
}
/** Everyone tag-able right now. */
function unsafe(): void {
  for (const f of fighters().values()) f.safeUntil = 0;
}
function run(ms: number): void {
  for (let t = 0; t < ms; t += 100) {
    time += 100;
    server.tick();
  }
}

describe('paintball', () => {
  it('signs you up at the desk for the fee, onto the field, with bots to make up the numbers', () => {
    const c = joined('Ann');
    c.send({ type: 'paintJoin' });
    expect(c.last('error')?.code).toBe('too_far');
    const cash = c.session.account.cash;
    Object.assign(c.session, { x: PAINT_DESK.x, z: PAINT_DESK.z + 1.5, level: 0 });
    c.send({ type: 'paintJoin' });
    expect(c.session.account.cash).toBe(cash - PAINT_FEE);
    const match = c.last('paintMatch')!.match!;
    expect(match.fighters).toHaveLength(PAINT_FIGHTERS);
    expect(match.fighters.filter((f) => f.bot)).toHaveLength(PAINT_FIGHTERS - 1);
    expect(match.endsAt).toBe(time + PAINT_MATCH_MS);
    // Put on the field.
    const at = c.received('paintRespawn').find((r) => r.id === c.session.id)!;
    expect(c.session).toMatchObject({ x: at.x, z: at.z });
    expect(at.x).toBeGreaterThan(PAINT_FIELD.minX);
    expect(at.z).toBeLessThan(PAINT_FIELD.maxZ);
    // Someone else joining takes a bot's place.
    const b = player('Ben');
    const now = b.last('paintMatch')!.match!;
    expect(now.fighters).toHaveLength(PAINT_FIGHTERS);
    expect(now.fighters.filter((f) => !f.bot)).toHaveLength(2);
  });

  it('tags whoever a ball reaches first, and keeps them out a moment', () => {
    const a = player('Ann');
    const b = player('Ben');
    noBots();
    unsafe();
    // Down the west edge of the field, nothing between them.
    Object.assign(a.session, { x: PAINT_FIELD.minX + 2, z: PAINT_FIELD.minZ + 2 });
    Object.assign(b.session, { x: PAINT_FIELD.minX + 2, z: PAINT_FIELD.minZ + 8 });
    a.send({ type: 'paintShot', yaw: 0 });
    expect(b.last('paintSplat')).toMatchObject({ by: a.session.id, hit: b.session.id });
    expect(fighters().get(a.session.id)!.score).toBe(1);
    // Out: Ben can't move.
    const { x, z } = b.session;
    time += 100;
    b.send({ type: 'move', x: x + 0.3, z, rotY: 0, seq: 1 });
    expect(b.session.x).toBe(x);
    // Back in later, somewhere else, safe for a moment.
    b.clear();
    run(PAINT_OUT_MS + 200);
    const back = b.received('paintRespawn').find((r) => r.id === b.session.id)!;
    expect(back).toBeDefined();
    expect(Math.hypot(back.x - x, back.z - z)).toBeGreaterThan(3);
    time += PAINT_FIRE_MS;
    a.send({ type: 'paintShot', yaw: Math.atan2(back.x - a.session.x, back.z - a.session.z) });
    expect(a.last('paintSplat')!.hit).toBeNull();
    void PAINT_SAFE_MS;
  });

  it('stops a ball at a bunker, and only lets you fire so fast', () => {
    const a = player('Ann');
    const b = player('Ben');
    noBots();
    unsafe();
    // The big can in the middle of the field is between them.
    Object.assign(a.session, { x: FX, z: FZ - 6 });
    Object.assign(b.session, { x: FX, z: FZ + 4 });
    a.send({ type: 'paintShot', yaw: 0 });
    const splat = a.last('paintSplat')!;
    expect(splat.hit).toBeNull();
    expect(splat.to.z).toBeLessThan(FZ);
    a.clear();
    time += 50;
    a.send({ type: 'paintShot', yaw: 0 });
    expect(a.received('paintSplat')).toHaveLength(0);
  });

  it('counts a ball aimed where you saw them, if they were just there', () => {
    const a = player('Ann');
    const b = player('Ben');
    noBots();
    unsafe();
    const id = b.session.id;
    const [x, z] = [PAINT_FIELD.minX + 2, PAINT_FIELD.minZ + 2];
    Object.assign(a.session, { x, z });
    // Ben runs across, 8 m off, and is 1.2 m past where Ann's screen has him.
    for (let i = 0; i <= 6; i++) {
      Object.assign(b.session, { x: x + i * 0.4, z: z + 8 });
      time += 66;
      server.tick();
    }
    const saw = { x: x + 1.2, z: z + 8 };
    const yaw = Math.atan2(saw.x - x, 8);
    a.send({ type: 'paintShot', yaw: Math.atan2(0.4, 8) });
    expect(a.last('paintSplat')!.hit).toBeNull();
    // Somewhere he never was isn't believed.
    time += PAINT_FIRE_MS;
    a.send({ type: 'paintShot', yaw: -0.3, seen: [{ id, x: x - 2.5, z: z + 8 }] });
    expect(a.last('paintSplat')!.hit).toBeNull();
    time += PAINT_FIRE_MS;
    a.send({ type: 'paintShot', yaw, seen: [{ id, ...saw }] });
    expect(a.last('paintSplat')!.hit).toBe(id);
  });

  it('takes every shot of a held trigger, though some arrive a little early', () => {
    const a = player('Ann');
    noBots();
    a.clear();
    for (const late of [0, 60, -40, 30, 0, 50, -50, 0]) {
      time += PAINT_FIRE_MS + late - 30 * Number(late > 50);
      a.send({ type: 'paintShot', yaw: 0 });
    }
    expect(a.received('paintSplat')).toHaveLength(8);
    // But no faster than that for long.
    a.clear();
    for (let t = 0; t < 2800; t += 100) {
      time += 100;
      a.send({ type: 'paintShot', yaw: 0 });
    }
    expect(a.received('paintSplat').length).toBeLessThanOrEqual(11);
  });

  it('says so when a ball bursts on someone who is still safe', () => {
    const a = player('Ann');
    const b = player('Ben');
    noBots();
    Object.assign(a.session, { x: PAINT_FIELD.minX + 2, z: PAINT_FIELD.minZ + 2 });
    Object.assign(b.session, { x: PAINT_FIELD.minX + 2, z: PAINT_FIELD.minZ + 8 });
    a.send({ type: 'paintShot', yaw: 0 });
    expect(a.last('paintSplat')).toMatchObject({ hit: null, safe: b.session.id });
    expect(fighters().get(a.session.id)!.score).toBe(0);
  });

  it('pays for tags, and a bonus to the winner, when time runs out', () => {
    const a = player('Ann');
    const b = player('Ben');
    noBots();
    unsafe();
    Object.assign(a.session, { x: PAINT_FIELD.minX + 2, z: PAINT_FIELD.minZ + 2 });
    Object.assign(b.session, { x: PAINT_FIELD.minX + 2, z: PAINT_FIELD.minZ + 8 });
    a.send({ type: 'paintShot', yaw: 0 });
    const cash = a.session.account.cash;
    // Nobody left to step in: the bots stay home.
    (server as unknown as { paintballs: Map<string, { fillBots: () => void }> }).paintballs
      .values()
      .next().value!.fillBots = () => {};
    run(PAINT_MATCH_MS);
    const result = a.last('paintResult')!;
    expect(result).toMatchObject({ tags: 1, rank: 1, prize: PAINT_TAG_CASH + PAINT_WIN_CASH });
    expect(a.session.account.cash).toBe(cash + PAINT_TAG_CASH + PAINT_WIN_CASH);
    expect(b.last('paintResult')).toMatchObject({ tags: 0, outs: 1, rank: 2, prize: 0 });
    expect(a.last('paintMatch')!.match).toBeNull();
  });

  it('takes you out of the match when you walk off the field', () => {
    const a = player('Ann');
    expect(fighters().has(a.session.id)).toBe(true);
    // Out through the gap in the netting onto the deck.
    Object.assign(a.session, { x: -199, z: PAINT_DECK.minZ + 0.2, level: 0 });
    time += 200;
    a.send({ type: 'move', x: -199, z: PAINT_DECK.minZ + 0.6, rotY: 0, seq: 1 });
    expect(a.last('paintMatch')!.match).toBeNull();
  });

  it('keeps you in the match right up against the netting', () => {
    const a = player('Ann');
    // Hugging the side netting: standing on the very edge of the field.
    Object.assign(a.session, { x: PAINT_FIELD.minX + 0.4, z: FZ, level: 0 });
    time += 200;
    a.send({ type: 'move', x: PAINT_FIELD.minX, z: FZ + 0.4, rotY: 0, seq: 1 });
    time += 200;
    a.send({ type: 'move', x: PAINT_FIELD.minX, z: PAINT_FIELD.minZ, rotY: 0, seq: 2 });
    expect(fighters().has(a.session.id)).toBe(true);
  });

  it('has bots that run about and fire at people', () => {
    const a = player('Ann');
    const start = new Map([...fighters()].map(([id, f]) => [id, { x: f.x, z: f.z }]));
    // Long enough on the big field, with bots taking a moment to aim at whoever they spot.
    run(30_000);
    const shots = a.received('paintSplat').filter((s) => s.by.startsWith('paintbot-'));
    expect(shots.length).toBeGreaterThan(5);
    const moved = [...fighters().values()].filter(
      (f) => f.bot && Math.hypot(f.x - start.get(f.id)!.x, f.z - start.get(f.id)!.z) > 2,
    );
    expect(moved.length).toBeGreaterThan(2);
    // Every bot stays on the field.
    for (const f of fighters().values())
      if (f.bot) {
        expect(f.x).toBeGreaterThan(PAINT_FIELD.minX);
        expect(f.x).toBeLessThan(PAINT_FIELD.maxX);
        expect(f.z).toBeGreaterThan(PAINT_FIELD.minZ);
        expect(f.z).toBeLessThan(PAINT_FIELD.maxZ);
      }
  });

  it('gives you a moment when a bot spots you, and its first ball goes wide', () => {
    const a = player('Ann');
    unsafe();
    // One bot, standing still in clear sight 8 m away.
    const bot = [...fighters().values()].find((f) => f.bot)!;
    for (const [id, f] of fighters()) if (f.bot && f !== bot) fighters().delete(id);
    let spot: { x: number; z: number } | null = null;
    for (let x = PAINT_FIELD.minX + 3; x < PAINT_FIELD.maxX - 11 && !spot; x += 0.5)
      for (let z = PAINT_FIELD.minZ + 3; z < PAINT_FIELD.maxZ - 3 && !spot; z += 0.5)
        if (clearShot({ x, z }, { x: x + 8, z }) && isWalkable(CASINO_FLOOR, x + 8, z, 0))
          spot = { x, z };
    Object.assign(bot, { ...spot!, pauseUntil: Infinity, goal: null, nextShotAt: 0 });
    Object.assign(a.session, { x: spot!.x + 8, z: spot!.z });
    run(1000);
    expect(a.received('paintSplat').filter((s) => s.by === bot.id)).toHaveLength(0);
    run(4000);
    const shots = a.received('paintSplat').filter((s) => s.by === bot.id);
    expect(shots.length).toBeGreaterThan(0);
    expect(shots[0]!.hit).toBeNull();
  });
});
