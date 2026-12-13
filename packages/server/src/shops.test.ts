import { CASINO_FLOOR, ECONOMY, SALON_DYES, TAILOR_OUTFITS } from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { MemoryAccountStore } from './accounts/memoryStore';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

const time = 1_000_000;
const newServer = (store = new MemoryAccountStore()) => new GameServer({ now: () => time, store });
const station = (kind: 'salon' | 'tailor') => CASINO_FLOOR.stations.find((s) => s.kind === kind)!;

function joined(server: GameServer, name = 'Ann'): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  return c;
}
function inside(c: FakeClient, kind: 'salon' | 'tailor'): void {
  const s = station(kind);
  c.session.x = s.x;
  c.session.z = s.z;
}

describe('the salon and clothing store', () => {
  it('stand at the shop doors across the street, on the ground floor', () => {
    for (const kind of ['salon', 'tailor'] as const) {
      const s = station(kind);
      expect(s.level ?? 0).toBe(0);
      expect(s.z).toBeGreaterThan(30);
    }
  });

  it('dyes your fur for cash, saves it, and shows everyone', () => {
    const store = new MemoryAccountStore();
    const server = newServer(store);
    const a = joined(server);
    const b = joined(server, 'Bo');
    const dye = SALON_DYES.find((d) => d.color !== a.session.avatar!.fur && d.price > 100)!;
    inside(a, 'salon');
    a.send({ type: 'restyle', part: 'fur', color: dye.color });
    expect(b.last('restyled')).toEqual({
      type: 'restyled',
      playerId: a.session.id,
      avatar: { ...a.session.avatar!, fur: dye.color },
    });
    expect(a.last('wallet')).toMatchObject({ cash: ECONOMY.startingCash - dye.price });
    expect(a.session.account.avatar?.fur).toBe(dye.color);
    expect(store.ledger(a.session.account.id!).at(-1)).toEqual({
      kind: 'restyle',
      chipsDelta: 0,
      cashDelta: -dye.price,
    });
  });

  it('sells outfits only at the clothing store, and only ones it stocks', () => {
    const server = newServer();
    const a = joined(server);
    const outfit = TAILOR_OUTFITS.find((o) => o.color !== a.session.avatar!.outfit)!;
    inside(a, 'salon');
    a.send({ type: 'restyle', part: 'outfit', color: outfit.color });
    expect(a.last('error')?.code).toBe('too_far');
    inside(a, 'tailor');
    a.send({ type: 'restyle', part: 'outfit', color: '#123456' });
    expect(a.last('error')?.message).toMatch(/don’t sell/);
    a.send({ type: 'restyle', part: 'outfit', color: outfit.color });
    expect(a.session.avatar!.outfit).toBe(outfit.color);
    a.send({ type: 'restyle', part: 'outfit', color: outfit.color });
    expect(a.last('error')?.message).toMatch(/already/);
  });

  it('won’t restyle you if you can’t pay', () => {
    const server = newServer();
    const a = joined(server);
    const dye = SALON_DYES.find((d) => d.color !== a.session.avatar!.fur)!;
    inside(a, 'salon');
    a.session.account.cash = dye.price - 1;
    a.send({ type: 'restyle', part: 'fur', color: dye.color });
    expect(a.last('error')?.code).toBe('insufficient_chips');
    expect(a.session.avatar!.fur).not.toBe(dye.color);
  });
});
