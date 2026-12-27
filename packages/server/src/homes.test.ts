import {
  START_HEALTH,
  CASINO_FLOOR,
  PAINTS,
  carWork,
  HOUSES,
  HOME_BAYS,
  HOME_DOOR,
  HOME_GARAGE_DOOR,
  HOME_REACH,
  stepMovement,
  doorstep,
  homeOrigin,
  housePrice,
  tradeIn,
  wayOut,
  HOME_CARS,
  MAX_GARAGE,
  THEFT_MIN_MS,
  TV_OFF,
  carResale,
  MOD_SHOP_SPOT,
  forSale,
  platesPrice,
  type House,
} from '@chip-chums/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryAccountStore } from './accounts/memoryStore';
import { SqliteAccountStore } from './accounts/sqliteStore';
import { GameServer } from './gameServer';
import { FakeClient } from './testUtils';

let time: number;
let server: GameServer;
const HOUSE = HOUSES[0]!;
const OTHER = HOUSES.find((h) => h.street !== HOUSE.street)!;

beforeEach(() => {
  time = 1_000_000;
  server = new GameServer({ now: () => time });
});

function player(name: string, cash = 20_000): FakeClient {
  const c = new FakeClient(server).hello(name);
  c.send({ type: 'joinPublic' });
  c.session.account.cash = cash;
  return c;
}
const stand = (c: FakeClient, p: { x: number; z: number }) => {
  c.session.x = p.x;
  c.session.z = p.z;
};
function buy(c: FakeClient, house: House = HOUSE): void {
  stand(c, doorstep(house, 'door'));
  c.send({ type: 'homeBuy', houseId: house.id });
}
const enter = (c: FakeClient, owner = c, by = 'door') =>
  c.send({ type: 'homeEnter', ownerId: owner.session.id, by });
const home = (c: FakeClient) => c.session.account.home!;

describe('the townsfolk’s own houses', () => {
  it('are not for sale', () => {
    const a = player('Ann', 1_000_000);
    const lived = HOUSES.filter((h) => !forSale(h));
    expect(lived.length).toBeGreaterThan(0);
    for (const house of lived) {
      buy(a, house);
      expect(a.last('error')!.message).toMatch(/not for sale/);
    }
    expect(a.session.account.home).toBeNull();
    expect(a.session.cash).toBe(1_000_000);
  });
});

describe('coming out of a house', () => {
  it('leaves you free to walk off, by either door of every house', () => {
    const a = player('Ann', 1_000_000);
    for (const house of HOUSES.filter(forSale))
      for (const by of ['door', 'garage'] as const) {
        buy(a, house);
        stand(a, doorstep(house, 'door'));
        enter(a);
        const o = homeOrigin(a.last('homeEntered')!.view.slot);
        const d = by === 'door' ? HOME_DOOR : HOME_GARAGE_DOOR;
        stand(a, { x: o.x + d.x, z: o.z + d.z - 0.5 });
        a.send({ type: 'homeExit', by });
        const out = a.last('homeLeft')!;
        expect(a.session.homeOf, house.id).toBeNull();
        // Still at the door, so you can go straight back in.
        const step = doorstep(house, by);
        expect(Math.hypot(out.x - step.x, out.z - step.z), house.id).toBeLessThan(HOME_REACH - 0.3);
        // Walk for the street, by the client's rules, telling the server each step.
        time += 1000;
        a.clear();
        let far = 0;
        for (const turn of [0, 0.5, -0.5, 1, -1]) {
          let at: { x: number; z: number; level: number } = { x: out.x, z: out.z, level: 0 };
          for (let i = 0; i < 40; i++)
            at = stepMovement(
              CASINO_FLOOR,
              at.x,
              at.z,
              Math.sin(house.rotY + turn) * 0.15,
              Math.cos(house.rotY + turn) * 0.15,
            );
          far = Math.max(far, Math.hypot(at.x - out.x, at.z - out.z));
        }
        expect(far, `${house.id} ${by}`).toBeGreaterThan(4);
        a.send({
          type: 'move',
          x: out.x + Math.sin(house.rotY) * 0.2,
          z: out.z + Math.cos(house.rotY) * 0.2,
          rotY: 0,
          seq: 1,
        });
        expect(a.received('correction'), `${house.id} ${by}`).toEqual([]);
      }
  });
});

describe('buying a house', () => {
  it('takes the cash, at the door only, and tells the lobby', () => {
    const a = player('Ann');
    const b = player('Bea');
    a.send({ type: 'homeBuy', houseId: HOUSE.id });
    expect(a.last('error')?.code).toBe('too_far');
    buy(a);
    expect(a.session.cash).toBe(20_000 - housePrice(HOUSE));
    expect(home(a).houseId).toBe(HOUSE.id);
    expect(b.last('homes')!.homes).toMatchObject([{ ownerName: 'Ann', houseId: HOUSE.id }]);
    // Again: no.
    a.send({ type: 'homeBuy', houseId: HOUSE.id });
    expect(a.session.cash).toBe(20_000 - housePrice(HOUSE));
  });

  it('needs the money', () => {
    const a = player('Ann', 10);
    buy(a);
    expect(a.last('error')?.code).toBe('insufficient_chips');
    expect(a.session.account.home).toBeNull();
  });

  it('moving house trades the old one in, and everything comes along', () => {
    const a = player('Ann');
    buy(a);
    enter(a);
    a.send({ type: 'homeItem', op: 'buy', item: 'couch' });
    a.send({ type: 'homeExit', by: 'door' });
    const before = a.session.cash;
    buy(a, OTHER);
    expect(a.session.cash).toBe(before - housePrice(OTHER) + tradeIn(HOUSE));
    expect(home(a)).toMatchObject({ houseId: OTHER.id, owned: { couch: 1, bed: 1 } });
  });

  it('is saved, in both kinds of store', () => {
    for (const store of [new MemoryAccountStore(), new SqliteAccountStore(':memory:')]) {
      server = new GameServer({ now: () => time, store });
      const a = player('Ann');
      buy(a);
      const token = a.last('welcome')!.token;
      a.disconnect();
      server.saveAccounts();
      server = new GameServer({ now: () => time, store });
      const again = new FakeClient(server).hello('Ann', token);
      again.send({ type: 'joinPublic' });
      expect(again.last('myHome')!.home).toMatchObject({ houseId: HOUSE.id, owned: { bed: 1 } });
    }
  });
});

describe('inside', () => {
  it('you walk round your own rooms, not through the walls or the furniture, and back out', () => {
    const a = player('Ann');
    buy(a);
    enter(a);
    const { view, x, z } = a.last('homeEntered')!;
    expect(view.ownerId).toBe(a.session.id);
    const o = homeOrigin(view.slot);
    time += 1000;
    a.send({ type: 'move', x, z: z - 2, rotY: 0, seq: 1 });
    expect(a.session.z).toBeCloseTo(z - 2);
    // Into the bed, and out through the back wall: put back.
    stand(a, { x: o.x - 6.1, z: o.z - 5 });
    time += 1000;
    a.send({ type: 'move', x: o.x - 7.3, z: o.z - 5, rotY: 0, seq: 2 });
    expect(a.last('correction')).toMatchObject({ seq: 2, x: o.x - 6.1 });
    stand(a, { x: o.x + HOME_DOOR.x, z: o.z + HOME_DOOR.z - 0.5 });
    a.send({ type: 'homeExit', by: 'door' });
    expect(a.last('homeLeft')).toMatchObject(wayOut(HOUSE, 'door'));
    expect(a.session.homeOf).toBeNull();
  });

  it('two owners of the same house each have their own inside', () => {
    const a = player('Ann');
    const b = player('Bea');
    buy(a);
    buy(b);
    enter(a);
    enter(b);
    expect(a.last('homeEntered')!.view.slot).not.toBe(b.last('homeEntered')!.view.slot);
  });

  it('friends can visit unless it’s locked, can’t touch anything, and leave when you do', () => {
    const a = player('Ann');
    const b = player('Bea');
    buy(a);
    stand(b, doorstep(HOUSE, 'door'));
    enter(b, a);
    expect(b.session.homeOf).toBe(a.session.id);
    b.send({ type: 'homeStyle', wall: '#6d5a8c' });
    b.send({ type: 'homeArrange', items: [] });
    expect(home(a).items.length).toBeGreaterThan(0);
    // They see it change.
    enter(a);
    a.send({ type: 'homeStyle', wall: '#6d5a8c' });
    expect(b.last('homeView')!.view.wall).toBe('#6d5a8c');
    a.disconnect();
    expect(b.last('homeLeft')).toMatchObject(wayOut(HOUSE, 'door'));
    expect(b.session.homeOf).toBeNull();

    const c = player('Cat');
    buy(c);
    enter(c);
    c.send({ type: 'homeLock', locked: true });
    stand(b, doorstep(HOUSE, 'door'));
    enter(b, c);
    expect(b.session.homeOf).toBeNull();
    expect(b.last('error')!.message).toMatch(/locked/);
  });

  it('furniture: buy, place, sit, put away, sell', () => {
    const a = player('Ann');
    buy(a);
    enter(a);
    const { slot } = a.last('homeEntered')!.view;
    const o = homeOrigin(slot);
    const start = a.session.cash;
    const items = home(a).items;
    const couch = { item: 'couch', x: 3, z: 0, turn: 0 };
    a.send({ type: 'homeArrange', items: [...items, couch] });
    expect(a.last('error')!.message).toMatch(/don’t have/);
    a.send({ type: 'homeItem', op: 'buy', item: 'couch' });
    expect(a.session.cash).toBe(start - 250);
    a.send({ type: 'homeArrange', items: [...items, couch] });
    expect(home(a).items).toHaveLength(items.length + 1);
    // Sold only once it's put away.
    a.send({ type: 'homeItem', op: 'sell', item: 'couch' });
    expect(home(a).owned.couch).toBe(1);
    stand(a, { x: o.x + 3, z: o.z + 1.2 });
    a.send({ type: 'perch', seatId: `home-${slot}-${items.length}-0` });
    expect(a.session.perchId).toBeTruthy();
    a.send({ type: 'homeArrange', items });
    expect(a.session.perchId).toBeNull();
    a.send({ type: 'homeItem', op: 'sell', item: 'couch' });
    expect(a.session.cash).toBe(start - 125);
  });

  it('furniture put down on a guest moves them out of it, not into it for good', () => {
    const a = player('Ann');
    const b = player('Bea');
    buy(a);
    stand(b, doorstep(HOUSE, 'door'));
    enter(b, a);
    enter(a);
    const o = homeOrigin(a.last('homeEntered')!.view.slot);
    a.send({ type: 'homeItem', op: 'buy', item: 'table' });
    stand(b, { x: o.x + 2, z: o.z });
    a.send({
      type: 'homeArrange',
      items: [...home(a).items, { item: 'table', x: 2, z: 0, turn: 0 }],
    });
    expect(b.last('homeView')!.view.items.at(-1)!.item).toBe('table');
    expect(b.last('correction')).toMatchObject({ x: b.session.x, z: b.session.z });
    expect(b.session.z).toBeGreaterThan(o.z + 2);
  });

  it('the TV: anyone there can change it, and everyone sees the same', () => {
    const a = player('Ann');
    const b = player('Bea');
    buy(a);
    enter(a);
    stand(b, doorstep(HOUSE, 'door'));
    enter(b, a);
    b.send({ type: 'homeTv', channel: 3 });
    expect(b.last('error')!.message).toMatch(/no TV/);
    a.send({ type: 'homeItem', op: 'buy', item: 'tv' });
    a.send({
      type: 'homeArrange',
      items: [...home(a).items, { item: 'tv', x: 0, z: -6, turn: 0 }],
    });
    b.send({ type: 'homeTv', channel: 3 });
    for (const c of [a, b]) expect(c.last('homeView')!.view.tv).toBe(3);
    a.send({ type: 'homeTv', channel: TV_OFF });
    expect(b.last('homeView')!.view.tv).toBe(TV_OFF);
    // Not from the street.
    b.send({ type: 'homeExit', by: 'door' });
    const c = player('Cat');
    c.send({ type: 'homeTv', channel: 2 });
    expect(a.last('homeView')!.view.tv).toBe(TV_OFF);
  });

  it('the fridge and kitchen: snacks are free, a dish costs its ingredients, guests too', () => {
    const a = player('Ann');
    const b = player('Bea', 5);
    buy(a);
    enter(a);
    stand(b, doorstep(HOUSE, 'door'));
    enter(b, a);
    const o = homeOrigin(a.last('homeEntered')!.view.slot);
    a.send({ type: 'homeSnack', item: 'apple' });
    expect(a.last('error')!.code).toBe('too_far');
    for (const item of ['fridge', 'kitchen']) a.send({ type: 'homeItem', op: 'buy', item });
    a.send({
      type: 'homeArrange',
      items: [
        ...home(a).items,
        { item: 'fridge', x: 0, z: -6, turn: 0 },
        { item: 'kitchen', x: 2.5, z: -6, turn: 0 },
      ],
    });
    for (const c of [a, b]) stand(c, { x: o.x + 1, z: o.z - 4.6 });
    const { cash } = a.session;
    a.send({ type: 'homeSnack', item: 'lobster' });
    expect(a.session.food).toBeNull();
    a.send({ type: 'homeSnack', item: 'apple' });
    expect(a.session.food).toMatchObject({ stall: 'fridge', item: 'apple' });
    expect(a.session.cash).toBe(cash);
    // Paws full.
    a.send({ type: 'homeCook', dish: 'soup', how: 'good' });
    expect(a.last('error')!.message).toMatch(/full/);
    a.session.food = null;
    a.send({ type: 'homeCook', dish: 'soup', how: 'best' });
    expect(a.session.food).toMatchObject({ stall: 'kitchen', item: 'soup-best' });
    expect(a.session.cash).toBe(cash - 8);
    b.send({ type: 'homeCook', dish: 'steak', how: 'best' });
    expect(b.last('error')!.code).toBe('insufficient_chips');
    b.send({ type: 'homeCook', dish: 'eggs', how: 'burnt' });
    expect(b.session.food).toMatchObject({ item: 'eggs-burnt' });
    expect(b.session.cash).toBe(1);
  });

  it('a home saved before the rooms got bigger is spread out as you arrive', () => {
    const store = new MemoryAccountStore();
    server = new GameServer({ now: () => time, store });
    const a = player('Ann');
    buy(a);
    const { size: _, ...old } = home(a);
    a.session.account.home = {
      ...old,
      items: [{ item: 'bed', x: -5.25, z: -3.25, turn: 0 }],
    };
    a.session.account.markDirty();
    const token = a.last('welcome')!.token;
    a.disconnect();
    server.saveAccounts();
    server = new GameServer({ now: () => time, store });
    const again = new FakeClient(server).hello('Ann', token);
    again.send({ type: 'joinPublic' });
    expect(again.last('myHome')!.home).toMatchObject({
      size: 2,
      items: [{ item: 'bed', x: -7.5, z: -5 }],
    });
  });

  it('a sleep sobers you up and heals you; the wardrobe keeps outfits', () => {
    const a = player('Ann');
    buy(a);
    enter(a);
    const o = homeOrigin(a.last('homeEntered')!.view.slot);
    a.session.intoxication = { level: 60, at: time };
    a.session.account.stats.body!.health = 20;
    stand(a, { x: o.x + 4, z: o.z + 3 });
    a.send({ type: 'homeSleep' });
    expect(a.last('error')!.code).toBe('too_far');
    stand(a, { x: o.x - 6.1, z: o.z - 5 });
    a.send({ type: 'homeSleep' });
    expect(a.session.drunkLevel(time)).toBe(0);
    expect(a.session.account.stats.body!.health).toBe(START_HEALTH);
    expect(a.session.asleep(time)).toBe(true);
    time += 5000;
    const first = a.session.avatar!;
    a.send({ type: 'homeOutfit', op: 'save', slot: 0 });
    a.session.avatar = { ...first, outfit: '#ffffff', hat: 'crown' } as typeof first;
    a.send({ type: 'homeOutfit', op: 'wear', slot: 0 });
    expect(a.session.avatar).toEqual(first);
    expect(a.last('restyled')!.avatar).toEqual(first);
  });
});

describe('the garage', () => {
  it('your cars stand in it: drive one out, drive it back, and it’s away again', () => {
    const a = player('Ann');
    a.session.account.garage = {
      cars: [
        { id: 'one', model: 'sedan', color: '#ffffff' },
        { id: 'two', model: 'roadster', color: '#ff0000' },
      ],
      active: 'one',
    };
    buy(a);
    stand(a, doorstep(HOUSE, 'garage'));
    enter(a, a, 'garage');
    const { view } = a.last('homeEntered')!;
    expect(view.cars.map((c) => c.id)).toEqual(['one', 'two']);
    a.send({ type: 'homeDrive', carId: 'two' });
    expect(a.last('error')!.code).toBe('too_far');
    const o = homeOrigin(view.slot);
    stand(a, { x: o.x + HOME_BAYS[1]!.x, z: o.z + 2 });
    a.send({ type: 'homeDrive', carId: 'two' });
    expect(a.session.homeOf).toBeNull();
    expect(a.session.carId).toBe('own-two');
    expect(a.last('carUpdate')!.car).toMatchObject({ id: 'own-two', driver: a.session.id });
    a.send({ type: 'homePark' });
    expect(a.session.carId).toBeNull();
    expect(a.last('carGone')!.carId).toBe('own-two');
    expect(a.last('homeEntered')!.view.cars).toHaveLength(2);
  });

  describe('a stolen car', () => {
    const street = HOME_CARS[0]!;
    /** Drive the car they're in somewhere (all at once). */
    function drivenTo(a: FakeClient, p: { x: number; z: number }): void {
      const lobby = server.lobbies.lobbies.get(a.session.lobbyId!)!;
      const lot = server.carsFor(lobby);
      Object.assign(lot.cars.get(a.session.carId!)!, { x: p.x, z: p.z });
      stand(a, p);
    }
    /** Someone with a house, at the wheel of a car they hot-wired, in the mod shop. */
    function thief(cash = 20_000): FakeClient {
      const a = player('Ann');
      buy(a);
      stand(a, { x: street.x, z: street.z - 2.4 });
      a.send({ type: 'stealCar', carId: street.id });
      time += THEFT_MIN_MS.pick + 500;
      a.send({ type: 'theftResult', carId: street.id, ok: true });
      time += THEFT_MIN_MS.wire + 500;
      a.send({ type: 'theftResult', carId: street.id, ok: true });
      if (!a.session.carId) a.send({ type: 'enterCar', carId: street.id });
      expect(a.session.carId).toBe(street.id);
      drivenTo(a, MOD_SHOP_SPOT);
      a.session.account.cash = cash;
      return a;
    }

    it('is yours once the mod shop puts new plates on it, and you drive it out', () => {
      const a = thief();
      a.send({ type: 'carPlates' });
      expect(a.session.cash).toBe(20_000 - platesPrice(street.model));
      const [car] = a.session.account.garage.cars;
      expect(car).toMatchObject({ model: street.model, color: street.color, stolen: true });
      expect(a.session.carId).toBe(`own-${car!.id}`);
      expect(a.last('carUpdate')!.car).toMatchObject({
        id: `own-${car!.id}`,
        kind: 'owned',
        driver: a.session.id,
        x: MOD_SHOP_SPOT.x,
        z: MOD_SHOP_SPOT.z,
      });
      // It has its plates now.
      a.send({ type: 'carPlates' });
      expect(a.last('error')!.message).toMatch(/doesn’t need/);
      // Home it goes.
      drivenTo(a, HOUSE.garage.door);
      a.send({ type: 'homePark' });
      const { view } = a.last('homeEntered')!;
      expect(view.cars).toHaveLength(1);
      // The street has its own back, locked.
      const back = a.received('carUpdate').filter((m) => m.car.id === street.id);
      expect(back.at(-1)!.car).toMatchObject({ x: street.x, driver: null, hotwiredBy: null });
      // And it drives like any other of yours.
      const o = homeOrigin(view.slot);
      stand(a, { x: o.x + HOME_BAYS[0]!.x, z: o.z + 2 });
      a.send({ type: 'homeDrive', carId: view.cars[0]!.id });
      expect(a.session.carId).toBe(`own-${view.cars[0]!.id}`);
      const { cash } = a.session;
      a.send({ type: 'homePark' });
      expect(a.last('homeEntered')!.view.cars).toHaveLength(1);
      expect(a.session.cash).toBe(cash);
      // No money in selling it: just the plates back.
      a.send({ type: 'sellCar', carId: view.cars[0]!.id });
      expect(a.session.cash).toBe(20_000);
      expect(a.session.account.garage).toEqual({ cars: [], active: null });
    });

    it('won’t go in your garage without them, and only the mod shop does them', () => {
      const a = thief();
      drivenTo(a, HOUSE.garage.door);
      a.send({ type: 'homePark' });
      expect(a.last('error')!.message).toMatch(/Chip Customs/);
      a.send({ type: 'carPlates' });
      expect(a.last('error')!.code).toBe('too_far');
      expect(a.session.carId).toBe(street.id);
      expect(a.session.cash).toBe(20_000);
    });

    it('takes the place of the car you had out', () => {
      const a = thief();
      const lot = server.carsFor(server.lobbies.lobbies.get(a.session.lobbyId!)!);
      a.session.account.garage = {
        cars: [{ id: 'one', model: 'sedan', color: '#ffffff' }],
        active: 'one',
      };
      a.send({ type: 'carPlates' });
      const { cars, active } = a.session.account.garage;
      expect(cars).toHaveLength(2);
      expect(active).toBe(cars[1]!.id);
      expect([...lot.cars.values()].filter((c) => c.kind === 'owned')).toHaveLength(1);
    });

    it('is back on its street only once there’s room', () => {
      const a = thief();
      const lot = server.carsFor(server.lobbies.lobbies.get(a.session.lobbyId!)!);
      const other = [...lot.cars.values()].find((c) => c.kind === 'street' && c.id !== street.id)!;
      const was = { x: other.x, z: other.z };
      Object.assign(other, { x: street.x, z: street.z });
      a.send({ type: 'carPlates' });
      expect(lot.cars.has(street.id)).toBe(false);
      lot.tick(time);
      expect(lot.cars.has(street.id)).toBe(false);
      Object.assign(other, was);
      lot.tick(time);
      expect(lot.cars.get(street.id)).toMatchObject({ x: street.x, driver: null });
    });

    it('stays stolen if you can’t pay, or have all the cars you can', () => {
      const poor = thief(5);
      poor.send({ type: 'carPlates' });
      expect(poor.last('error')!.message).toMatch(/plates/i);
      expect(poor.session.carId).toBe(street.id);
      poor.session.account.cash = 20_000;
      poor.session.account.garage = {
        cars: Array.from({ length: MAX_GARAGE }, (_, i) => ({
          id: `c${i}`,
          model: 'sedan' as const,
          color: '#ffffff',
        })),
        active: null,
      };
      poor.send({ type: 'carPlates' });
      expect(poor.last('error')!.message).toMatch(/more than/);
      expect(poor.session.cash).toBe(20_000);
      expect(poor.session.carId).toBe(street.id);
    });
  });

  describe('work at the mod shop', () => {
    /** Someone at the wheel of their own car, in the bay. */
    function customer(cash = 20_000): FakeClient {
      const a = player('Ann');
      a.session.account.garage = {
        cars: [{ id: 'one', model: 'sedan', color: '#4b8bff', stolen: true }],
        active: 'one',
      };
      const lot = server.carsFor(server.lobbies.lobbies.get(a.session.lobbyId!)!);
      a.send({ type: 'useCar', carId: 'one' });
      const car = lot.cars.get('own-one')!;
      stand(a, { x: car.x, z: car.z - 2.4 });
      a.send({ type: 'enterCar', carId: 'own-one' });
      expect(a.session.carId).toBe('own-one');
      Object.assign(car, MOD_SHOP_SPOT);
      stand(a, MOD_SHOP_SPOT);
      a.session.account.cash = cash;
      return a;
    }

    it('is paid for, saved with the car, and everyone sees it', () => {
      const a = customer();
      const work = { color: PAINTS[0].color, rims: 'gold', glow: 'rainbow', tune: 2 } as const;
      const { price } = carWork({ model: 'sedan', color: '#4b8bff' }, work)!;
      a.send({ type: 'carWork', ...work });
      expect(a.session.cash).toBe(20_000 - price);
      expect(a.session.account.garage.cars).toEqual([
        { id: 'one', model: 'sedan', stolen: true, ...work },
      ]);
      expect(a.last('carUpdate')!.car).toMatchObject({ ...work, driver: a.session.id });
      // Something off again: free, and gone.
      a.send({ type: 'carWork', glow: null });
      expect(a.session.cash).toBe(20_000 - price);
      expect(a.session.account.garage.cars[0]).not.toHaveProperty('glow');
      expect(a.last('carUpdate')!.car).not.toHaveProperty('glow');
      expect(a.last('carUpdate')!.car).toMatchObject({ rims: 'gold', tune: 2 });
      // Parked and brought out again, it's still like that; and it's worth no more to sell.
      a.send({ type: 'exitCar' });
      a.send({ type: 'useCar', carId: 'one' });
      expect(a.last('carUpdate')!.car).toMatchObject({ color: work.color, rims: 'gold', tune: 2 });
      expect(carResale(a.session.account.garage.cars[0]!)).toBe(platesPrice('sedan'));
    });

    it('only happens in the bay, to your own car, with a paint they have and the cash', () => {
      const a = customer(100);
      a.send({ type: 'carWork', rims: 'gold' });
      expect(a.last('error')!.code).toBe('insufficient_chips');
      a.session.account.cash = 20_000;
      a.send({ type: 'carWork', color: '#123456' });
      expect(a.last('error')!.message).toMatch(/can’t do/);
      const lot = server.carsFor(server.lobbies.lobbies.get(a.session.lobbyId!)!);
      Object.assign(lot.cars.get('own-one')!, { x: 50, z: 30 });
      a.send({ type: 'carWork', rims: 'gold' });
      expect(a.last('error')!.code).toBe('too_far');
      expect(a.session.cash).toBe(20_000);
      expect(a.session.account.garage.cars[0]).not.toHaveProperty('rims');
    });

    it('a tuned engine may go faster than a plain one, but no faster than that', () => {
      const a = customer();
      const lot = server.carsFor(server.lobbies.lobbies.get(a.session.lobbyId!)!);
      const car = lot.cars.get('own-one')!;
      const go = (tune?: 3) => {
        delete car.tune;
        if (tune) car.tune = tune;
        Object.assign(car, { x: -20, z: 29, rotY: Math.PI / 2 });
        car.lastDriveAt = time;
        time += 1000;
        // Between a plain sedan's reach in a second and a stage 3's.
        a.send({ type: 'drive', seq: 1, x: 10, z: 29, rotY: Math.PI / 2, speed: 20 });
        return car.x;
      };
      expect(go()).toBe(-20);
      expect(go(3)).toBe(10);
    });
  });

  it('selling: half price for one you bought, at home or the dealership, even if it’s out', () => {
    const a = player('Ann');
    a.session.account.garage = {
      cars: [
        { id: 'one', model: 'sedan', color: '#ffffff' },
        { id: 'two', model: 'roadster', color: '#ff0000' },
      ],
      active: 'two',
    };
    buy(a);
    const { cash } = a.session;
    a.send({ type: 'sellCar', carId: 'one' });
    expect(a.last('error')!.code).toBe('too_far');
    enter(a);
    a.send({ type: 'sellCar', carId: 'nope' });
    expect(a.session.cash).toBe(cash);
    a.send({ type: 'sellCar', carId: 'two' });
    expect(a.session.cash).toBe(cash + carResale({ model: 'roadster' }));
    expect(a.session.account.garage).toMatchObject({ cars: [{ id: 'one' }], active: 'one' });
    // Again: it's gone.
    a.send({ type: 'sellCar', carId: 'two' });
    expect(a.session.cash).toBe(cash + carResale({ model: 'roadster' }));
    // One that's out in town goes from the street too.
    a.send({ type: 'homeExit', by: 'door' });
    a.send({ type: 'useCar', carId: 'one' });
    enter(a);
    a.send({ type: 'sellCar', carId: 'one' });
    expect(a.last('carGone')!.carId).toBe('own-one');
    // Only half back, so buying and selling never pays.
    for (const model of ['sedan', 'bubble', 'roadster'] as const)
      expect(carResale({ model, stolen: true })).toBe(platesPrice(model));
  });

  it('only at your own garage, and only your own car', () => {
    const a = player('Ann');
    a.session.account.garage = {
      cars: [{ id: 'one', model: 'sedan', color: '#ffffff' }],
      active: 'one',
    };
    a.send({ type: 'homePark' });
    expect(a.last('error')!.message).toMatch(/garage/);
  });
});
