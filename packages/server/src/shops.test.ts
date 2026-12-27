import {
  CASINO_FLOOR,
  ECONOMY,
  ICE_CREAM,
  isWalkable,
  SALON_DYES,
  SCRATCH_TICKETS,
  BITE_COOLDOWN_MS,
  bitesOf,
  findFood,
  TAILOR_OUTFITS,
  gridPrize,
} from '@chip-chums/shared';
import { describe, expect, it } from 'vitest';
import { MemoryAccountStore } from './accounts/memoryStore';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

let time = 1_000_000;
const newServer = (store = new MemoryAccountStore()) => new GameServer({ now: () => time, store });
const station = (kind: 'salon' | 'tailor' | 'mart') =>
  CASINO_FLOOR.stations.find((s) => s.kind === kind)!;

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

describe('the wardrobe', () => {
  it('sells a basket of clothes and accessories at the clothing store, all at once', () => {
    const server = newServer();
    const a = joined(server);
    const b = joined(server, 'Bo');
    inside(a, 'tailor');
    a.send({
      type: 'buyLook',
      changes: {
        top: 'hoodie',
        fit: 'baggy',
        hat: 'cap',
        hatColor: '#d9344a',
        eyewear: 'sunglasses',
      },
    });
    const price = 80 + 25 + 50 + 20 + 90;
    expect(a.last('wallet')).toMatchObject({ cash: ECONOMY.startingCash - price });
    expect(b.last('restyled')!.avatar).toMatchObject({
      top: 'hoodie',
      fit: 'baggy',
      hat: 'cap',
      hatColor: '#d9344a',
      eyewear: 'sunglasses',
    });
    expect(a.session.account.avatar).toMatchObject({ hat: 'cap' });
  });

  it('does hair and facial hair at the salon, not at the clothing store', () => {
    const server = newServer();
    const a = joined(server);
    a.send({ type: 'buyLook', changes: { hair: 'mohawk' } });
    expect(a.last('error')).toMatchObject({ code: 'too_far', message: /salon/ });
    inside(a, 'tailor');
    a.send({ type: 'buyLook', changes: { hair: 'mohawk' } });
    expect(a.last('error')?.message).toMatch(/don’t do that here/);
    inside(a, 'salon');
    // A mixed basket: the salon doesn't sell hats.
    a.send({ type: 'buyLook', changes: { hair: 'mohawk', hat: 'cap' } });
    expect(a.last('error')?.message).toMatch(/don’t do that here/);
    a.send({ type: 'buyLook', changes: { hair: 'mohawk', hairColor: '#4b8bff', facial: 'beard' } });
    expect(a.session.avatar).toMatchObject({
      hair: 'mohawk',
      hairColor: '#4b8bff',
      facial: 'beard',
    });
    expect(a.session.account.cash).toBe(ECONOMY.startingCash - (80 + 80 + 120));
  });

  it('charges nothing for what you already have, refuses what you can’t afford, and takes things off for free', () => {
    const server = newServer();
    const a = joined(server);
    inside(a, 'tailor');
    a.send({ type: 'buyLook', changes: { top: 'tee', fit: 'regular' } });
    expect(a.last('error')?.message).toMatch(/already/);
    a.session.account.cash = 100;
    a.send({ type: 'buyLook', changes: { hat: 'crown' } });
    expect(a.last('error')?.code).toBe('insufficient_chips');
    a.send({ type: 'buyLook', changes: { hat: 'beanie' } });
    a.send({ type: 'buyLook', changes: { hat: 'none' } });
    expect(a.session.avatar!.hat).toBe('none');
    expect(a.session.account.cash).toBe(50);
  });
});

describe('the food court', () => {
  const stallAt = (id: string) => CASINO_FLOOR.stations.find((s) => s.id === `food-${id}`)!;

  it('sells food at its stall for cash, into your paw, eaten a bite at a time that sobers you up', () => {
    const server = newServer();
    const a = joined(server);
    const b = joined(server, 'Bo');
    a.session.intoxication = { level: 50, at: time };
    const s = stallAt('burger');
    Object.assign(a.session, { x: s.x, z: s.z });
    a.send({ type: 'buyFood', stall: 'burger', item: 'burger' });
    expect(b.last('ate')).toEqual({
      type: 'ate',
      playerId: a.session.id,
      stall: 'burger',
      item: 'burger',
    });
    expect(a.session.account.cash).toBe(ECONOMY.startingCash - 18);
    // Held, everyone sees it, and not eaten yet.
    const bites = bitesOf(findFood('burger', 'burger')!.item!);
    expect(b.last('drinkStatus')?.status.food).toEqual({
      stall: 'burger',
      item: 'burger',
      fill: 1,
    });
    expect(a.session.intoxication.level).toBe(50);
    // A bite: a share of the burger, and of its sobering up.
    a.send({ type: 'bite' });
    expect(b.last('drinkStatus')?.status.food?.fill).toBeCloseTo((bites - 1) / bites);
    expect(a.session.intoxication.level).toBeCloseTo(50 - 25 / bites);
    // Still chewing: a second bite this soon doesn't count.
    a.send({ type: 'bite' });
    expect(b.last('drinkStatus')?.status.food?.fill).toBeCloseTo((bites - 1) / bites);
    // Holding F: bite after bite till it's gone.
    for (let i = 1; i < bites; i++) {
      time += BITE_COOLDOWN_MS;
      a.send({ type: 'bite' });
    }
    expect(b.last('finished')).toMatchObject({ playerId: a.session.id, item: 'burger' });
    expect(b.last('drinkStatus')?.status.food).toBeNull();
    // (less a little, for the drinks wearing off as you chew)
    expect(a.session.intoxication.level).toBeCloseTo(25, 0);
    a.send({ type: 'bite' });
    expect(a.last('error')?.message).toMatch(/not holding any food/);
  });

  it('holds one thing at a time: no food with a drink in your paw, and food can be put down', () => {
    const server = newServer();
    const a = joined(server);
    const s = stallAt('tacos');
    Object.assign(a.session, { x: s.x, z: s.z });
    a.session.drink = { id: 'beer', sipsLeft: 2 };
    a.send({ type: 'buyFood', stall: 'tacos', item: 'taco' });
    expect(a.last('error')?.message).toMatch(/Finish the drink/);
    a.session.drink = null;
    a.send({ type: 'buyFood', stall: 'tacos', item: 'taco' });
    a.send({ type: 'buyFood', stall: 'tacos', item: 'burrito' });
    expect(a.last('error')?.message).toMatch(/Finish what you’re eating/);
    a.send({ type: 'putDown' });
    expect(a.session.food).toBeNull();
    expect(a.last('finished')).toBeUndefined();
  });

  it('sells ice cream on the pier, from the open side of the stall', () => {
    const server = newServer();
    const a = joined(server);
    const s = stallAt('pier');
    expect(isWalkable(CASINO_FLOOR, s.x, s.z)).toBe(true);
    expect(isWalkable(CASINO_FLOOR, ICE_CREAM.x, ICE_CREAM.front - 1.3)).toBe(false);
    a.send({ type: 'buyFood', stall: 'pier', item: 'mint' });
    expect(a.last('error')?.code).toBe('too_far');
    Object.assign(a.session, { x: s.x, z: s.z });
    a.send({ type: 'buyFood', stall: 'pier', item: 'mint' });
    expect(a.session.account.cash).toBe(ECONOMY.startingCash - 7);
    expect(a.session.food).toMatchObject({ stall: 'pier', item: 'mint' });
  });

  it('only sells what a stall has, where it is, to those who can pay', () => {
    const server = newServer();
    const a = joined(server);
    const s = stallAt('pizza');
    a.send({ type: 'buyFood', stall: 'pizza', item: 'slice' });
    expect(a.last('error')?.code).toBe('too_far');
    Object.assign(a.session, { x: s.x, z: s.z });
    a.send({ type: 'buyFood', stall: 'pizza', item: 'taco' });
    expect(a.last('error')?.message).toMatch(/don’t sell/);
    a.session.account.cash = 5;
    a.send({ type: 'buyFood', stall: 'pizza', item: 'slice' });
    expect(a.last('error')?.code).toBe('insufficient_chips');
  });
});

describe('the corner mart', () => {
  const at = (c: FakeClient) => {
    const s = station('mart');
    Object.assign(c.session, { x: s.x, z: s.z, level: 0 });
  };

  it('sells snacks that sober you up, and caps and shades off the rack', () => {
    const server = newServer();
    const a = joined(server);
    at(a);
    a.session.intoxication = { level: 30, at: time };
    a.send({ type: 'buyFood', stall: 'mart', item: 'energy' });
    expect(a.session.account.cash).toBe(ECONOMY.startingCash - 5);
    for (let i = 0; i < 6 && a.session.food; i++) {
      time += BITE_COOLDOWN_MS;
      a.send({ type: 'bite' });
    }
    expect(a.session.food).toBeNull();
    expect(a.session.intoxication.level).toBeCloseTo(10, 0);
    a.send({ type: 'buyLook', changes: { hat: 'cap', eyewear: 'sunglasses' } });
    expect(a.session.avatar).toMatchObject({ hat: 'cap', eyewear: 'sunglasses' });
    a.send({ type: 'buyLook', changes: { top: 'suit' } });
    expect(a.last('error')?.message).toMatch(/don’t do that here/);
  });

  it('sells scratch-offs at the register and pays what the grid shows once scratched', () => {
    const server = newServer();
    const a = joined(server);
    a.send({ type: 'buyTicket', ticket: 'gold' });
    expect(a.last('error')?.code).toBe('too_far');
    at(a);
    let cash = ECONOMY.startingCash;
    for (let i = 0; i < 5; i++) {
      a.send({ type: 'buyTicket', ticket: 'gold' });
      cash -= SCRATCH_TICKETS.gold.price;
      expect(a.session.account.cash).toBe(cash);
    }
    // Five unscratched is the limit.
    a.send({ type: 'buyTicket', ticket: 'gold' });
    expect(a.last('error')?.message).toMatch(/Scratch the tickets/);
    for (const t of a.received('scratchTicket')) {
      a.send({ type: 'claimTicket', ticketId: t.ticketId });
      const paid = a.last('ticketPaid')!;
      expect(paid).toEqual({ type: 'ticketPaid', ticketId: t.ticketId, prize: gridPrize(t.grid) });
      cash += paid.prize;
      expect(a.session.account.cash).toBe(cash);
      // Claiming twice pays nothing more.
      a.send({ type: 'claimTicket', ticketId: t.ticketId });
      expect(a.session.account.cash).toBe(cash);
    }
  });

  it('pays out unscratched tickets when you leave', () => {
    const server = newServer();
    const a = joined(server);
    at(a);
    a.send({ type: 'buyTicket', ticket: 'paws' });
    const t = a.last('scratchTicket')!;
    const before = a.session.account.cash;
    a.disconnect();
    expect(a.session.account.cash).toBe(before + gridPrize(t.grid));
  });
});
