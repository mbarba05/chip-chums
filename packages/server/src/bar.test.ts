import {
  BAR,
  CASINO_FLOOR,
  DRINKS,
  ECONOMY,
  PROTOCOL_VERSION,
  walkSpeedFactor,
} from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryAccountStore } from './accounts/memoryStore';
import { SERVER_CONFIG } from './config';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

let time: number;
beforeEach(() => {
  time = 1_000_000;
});
const newServer = (store = new MemoryAccountStore()) => new GameServer({ now: () => time, store });
const bar = CASINO_FLOOR.stations.find((s) => s.kind === 'bar')!;

function joined(server: GameServer, name = 'Ann'): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  return c;
}
function atBar(c: FakeClient): void {
  // Stand in front of the counter, on the side it faces.
  c.session.x = bar.x + Math.sin(bar.rotY) * (bar.interactRadius - 0.6);
  c.session.z = bar.z + Math.cos(bar.rotY) * (bar.interactRadius - 0.6);
}
/** Sip, waiting out the swallow cooldown first. */
function sip(c: FakeClient): void {
  time += BAR.sipCooldownMs;
  c.send({ type: 'sip' });
}

describe('the bar', () => {
  it('sells drinks for cash, not chips, and tells everyone what you’re holding', () => {
    const server = newServer();
    const a = joined(server);
    const b = joined(server, 'Bo');
    atBar(a);
    a.send({ type: 'buyDrink', drink: 'beer' });
    expect(a.last('drinkBought')).toEqual({ type: 'drinkBought', drink: 'beer' });
    expect(a.last('wallet')).toMatchObject({
      chips: ECONOMY.startingChips,
      cash: ECONOMY.startingCash - DRINKS.beer.price,
    });
    expect(b.last('drinkStatus')).toMatchObject({
      playerId: a.session.id,
      status: { held: { drink: 'beer', fill: 1 } },
    });
    expect(server.accounts.store.ledger(a.session.account.id!).at(-1)).toEqual({
      kind: 'drink',
      chipsDelta: 0,
      cashDelta: -DRINKS.beer.price,
    });
  });

  it('only serves you at the bar, one drink at a time, if you can pay', () => {
    const server = newServer();
    const a = joined(server);
    a.send({ type: 'buyDrink', drink: 'beer' });
    expect(a.last('error')?.code).toBe('too_far');
    atBar(a);
    a.send({ type: 'buyDrink', drink: 'beer' });
    a.send({ type: 'buyDrink', drink: 'wine' });
    expect(a.last('error')?.message).toMatch(/Finish the drink/);
    a.session.drink = null;
    a.session.account.cash = 1;
    a.send({ type: 'buyDrink', drink: 'cocktail' });
    expect(a.last('error')?.code).toBe('insufficient_chips');
  });

  it('empties the glass one sip at a time, and you get tipsier', () => {
    const server = newServer();
    const a = joined(server);
    atBar(a);
    a.send({ type: 'buyDrink', drink: 'beer' });
    for (let i = 1; i <= DRINKS.beer.sips; i++) {
      sip(a);
      const status = a.last('drinkStatus')!.status;
      if (i < DRINKS.beer.sips) expect(status.held?.fill).toBeCloseTo(1 - i / DRINKS.beer.sips);
      else expect(status.held).toBeNull();
    }
    expect(a.session.drunkLevel(time)).toBeCloseTo(DRINKS.beer.strength, 0);
    sip(a);
    expect(a.last('error')?.message).toMatch(/not holding/);
  });

  it('ignores sips faster than you can swallow', () => {
    const server = newServer();
    const a = joined(server);
    atBar(a);
    a.send({ type: 'buyDrink', drink: 'beer' });
    sip(a);
    a.send({ type: 'sip' });
    a.send({ type: 'sip' });
    expect(a.session.drink?.sipsLeft).toBe(DRINKS.beer.sips - 1);
  });

  it('lets you put a drink down', () => {
    const server = newServer();
    const a = joined(server);
    atBar(a);
    a.send({ type: 'buyDrink', drink: 'wine' });
    a.send({ type: 'putDown' });
    expect(a.last('drinkStatus')!.status.held).toBeNull();
  });

  it('nods you off when you’ve had way too much, then you wake up wobbly', () => {
    const server = newServer();
    const a = joined(server);
    atBar(a);
    a.session.account.cash = 10_000;
    while (!a.session.asleep(time)) {
      a.send({ type: 'buyDrink', drink: 'shot' });
      sip(a);
    }
    expect(a.last('drinkStatus')!.status.asleepUntil).toBe(time + BAR.napMs);
    // Napping: no walking, drinking or sitting down.
    a.send({ type: 'move', x: a.session.x + 0.3, z: a.session.z, rotY: 0, seq: 1 });
    expect(a.last('correction')).toBeDefined();
    a.send({ type: 'buyDrink', drink: 'beer' });
    expect(a.last('error')?.message).toMatch(/napping/);
    time += BAR.napMs;
    expect(a.session.asleep(time)).toBe(false);
    expect(a.session.drunkLevel(time)).toBeCloseTo(BAR.afterNap);
  });

  it('makes drunk players walk slower, and the effect wears off', () => {
    const server = newServer();
    const a = joined(server);
    a.session.intoxication = { level: 90, at: time };
    const step = SERVER_CONFIG.maxWalkSpeed * 0.5; // half a second at full sober speed
    const start = a.session.x;
    a.session.lastMoveAt = time;
    time += 500;
    a.send({
      type: 'move',
      x: start + step * walkSpeedFactor(90) + 0.6,
      z: a.session.z,
      rotY: 0,
      seq: 1,
    });
    expect(a.last('correction')?.seq).toBe(1);
    a.send({
      type: 'move',
      x: start + step * walkSpeedFactor(90),
      z: a.session.z,
      rotY: 0,
      seq: 2,
    });
    expect(a.last('correction')?.seq).toBe(1); // accepted
    expect(a.session.drunkLevel(time + 20 * 60_000)).toBe(0);
  });

  it('includes drink status when you join, so newcomers see who’s holding what', () => {
    const server = newServer();
    const a = joined(server);
    atBar(a);
    a.send({ type: 'buyDrink', drink: 'cocktail' });
    const b = joined(server, 'Bo');
    const ann = b.last('lobbyJoined')!.players.find((p) => p.id === a.session.id)!;
    expect(ann.drink.held).toEqual({ drink: 'cocktail', fill: 1 });
  });
});

describe('transfer codes', () => {
  it('signs a second device in to the same account, and both keep working', () => {
    const store = new MemoryAccountStore();
    const server = newServer(store);
    const phone = new FakeClient(server).hello('Ann');
    const phoneToken = phone.last('welcome')!.token;
    phone.session.account.chips = 4321;
    phone.send({ type: 'getTransferCode' });
    const { code, expiresAt } = phone.last('transferCode')!;
    expect(expiresAt).toBe(time + 10 * 60_000);

    const laptop = new FakeClient(server);
    laptop.send({
      type: 'hello',
      protocol: PROTOCOL_VERSION,
      name: 'Ann',
      avatar: phone.session.avatar,
      transferCode: code,
    });
    const welcome = laptop.last('welcome')!;
    expect(welcome.chips).toBe(4321);
    expect(welcome.isNew).toBe(false);
    expect(welcome.token).not.toBe(phoneToken);
    expect(laptop.session.account).toBe(phone.session.account);

    // Later, each device signs in with its own token.
    server.saveAccounts();
    const server2 = newServer(store);
    expect(new FakeClient(server2).hello('Ann', phoneToken).last('welcome')!.chips).toBe(4321);
    expect(new FakeClient(server2).hello('Ann', welcome.token).last('welcome')!.chips).toBe(4321);
  });

  it('rejects a wrong or reused code without signing in', () => {
    const server = newServer();
    const phone = new FakeClient(server).hello('Ann');
    phone.send({ type: 'getTransferCode' });
    const { code } = phone.last('transferCode')!;
    new FakeClient(server).send({
      type: 'hello',
      protocol: PROTOCOL_VERSION,
      name: 'X',
      avatar: phone.session.avatar,
      transferCode: code,
    });
    const again = new FakeClient(server);
    again.send({
      type: 'hello',
      protocol: PROTOCOL_VERSION,
      name: 'X',
      avatar: phone.session.avatar,
      transferCode: code,
    });
    expect(again.last('error')?.code).toBe('bad_transfer_code');
    expect(again.last('welcome')).toBeUndefined();
    expect(again.closed?.code).toBe(4001);
  });
});
