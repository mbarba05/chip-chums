/**
 * Players' homes in one lobby (see shared world/homes.ts): buying a house, going in and out,
 * furnishing it, sleeping, changing clothes, and the cars in its garage.
 *
 * Someone inside a home really is there, as far as the server's concerned: their position is
 * in its rooms (far off the map), checked against its own walls and furniture.
 */
import {
  BAY_REACH,
  CAR_MODELS,
  DISHES,
  FRIDGE,
  GARAGE_REACH,
  HOMES_FROM,
  HOME_BAYS,
  HOME_DOOR,
  HOME_GARAGE_DOOR,
  HOME_REACH,
  KITCHEN,
  MAX_OF_ONE,
  OUTFIT_SLOTS,
  REDECORATE_PRICE,
  SLEEP_MS,
  SOBER,
  TV_START,
  USE_REACH,
  curbSpots,
  doorstep,
  dressedIn,
  forSale,
  furniture,
  homeArea,
  homeOrigin,
  homeSpawn,
  homeUses,
  houseById,
  housePrice,
  isWalkable,
  layoutProblem,
  newHome,
  outfitOf,
  resale,
  roomier,
  servingId,
  tradeIn,
  wayOut,
  type AreaLayout,
  type ClientMessage,
  type ErrorCode,
  type Home,
  type HomeDoor,
  type HomeListing,
  type HomeUse,
  type HomeView,
} from '@chip-chums/shared';
import type { CarLot } from './cars/carLot';
import { SERVER_CONFIG } from './config';
import type { Lobby } from './lobby';
import type { Session } from './session';

export type HomeMessage = Extract<ClientMessage, { type: `home${string}` }>;

export interface HomeHost {
  now(): number;
  fail(session: Session, code: ErrorCode, message: string): void;
  log(session: Session, cashDelta: number): void;
  cars: CarLot;
  /** Tell the lobby how a player is (drunk, asleep). */
  status(session: Session): void;
  /** Put something to eat in their paw. */
  serve(session: Session, from: string, item: string): void;
  /** Back to full health. */
  rested(session: Session): void;
}

const near = (a: { x: number; z: number }, b: { x: number; z: number }, reach: number) =>
  Math.hypot(a.x - b.x, a.z - b.z) <= reach + SERVER_CONFIG.moveTolerance;

export class HomeKeeper {
  /** Which of the lobby's homes is whose (by session id). */
  private readonly slots = new Map<string, number>();
  /** Each home as last shown to whoever's in it, and as somewhere to walk. */
  private readonly shown = new Map<string, { json: string; view: HomeView; area: AreaLayout }>();

  /** What's on each home's TV, if anyone's changed it. */
  private readonly channels = new Map<string, number>();
  /** Each home as whoever's in it last heard of it. */
  private readonly told = new Map<string, string>();

  constructor(
    private readonly lobby: Lobby,
    private readonly host: HomeHost,
  ) {}

  // ---------------------------------------------------------------- coming and going

  /** A player arrived in the lobby. */
  join(session: Session): void {
    if (session.isNpc) return;
    const { account } = session;
    if (account.home && account.home.size !== 2) {
      account.home = roomier(account.home);
      account.markDirty();
    }
    session.send({ type: 'myHome', home: session.account.home });
    if (session.account.home) this.list();
    else session.send({ type: 'homes', homes: this.listings() });
  }

  /** A player left: anyone visiting them is shown out. */
  leave(session: Session): void {
    session.homeOf = null;
    if (!this.slots.has(session.id)) return;
    for (const guest of this.inside(session.id)) this.showOut(guest, 'door');
    this.slots.delete(session.id);
    this.shown.delete(session.id);
    this.told.delete(session.id);
    this.channels.delete(session.id);
    this.list();
  }

  private listings(): HomeListing[] {
    return [...this.lobby.members.values()].flatMap((m) =>
      m.account.home && !m.isNpc
        ? [
            {
              ownerId: m.id,
              ownerName: m.name ?? '???',
              houseId: m.account.home.houseId,
              locked: m.account.home.locked,
            },
          ]
        : [],
    );
  }

  private list(): void {
    this.lobby.broadcast({ type: 'homes', homes: this.listings() });
  }

  private inside(ownerId: string): Session[] {
    return [...this.lobby.members.values()].filter((m) => m.homeOf === ownerId);
  }

  private slotOf(ownerId: string): number {
    let slot = this.slots.get(ownerId);
    if (slot === undefined) {
      const taken = new Set(this.slots.values());
      for (slot = 0; taken.has(slot);) slot++;
      this.slots.set(ownerId, slot);
    }
    return slot;
  }

  /** A home as it is now (its walls and furniture worked out again only when it's changed). */
  private look(ownerId: string): { view: HomeView; area: AreaLayout; json: string } | null {
    const owner = this.lobby.members.get(ownerId);
    const home = owner?.account.home;
    if (!owner || !home) return null;
    const view: HomeView = {
      ownerId,
      ownerName: owner.name ?? '???',
      slot: this.slotOf(ownerId),
      houseId: home.houseId,
      wall: home.wall,
      floor: home.floor,
      items: home.items,
      tv: this.channels.get(ownerId) ?? TV_START,
      cars: owner.account.garage.cars.filter((c) => !this.host.cars.isOut(c.id)),
    };
    const json = JSON.stringify(view);
    const was = this.shown.get(ownerId);
    if (was?.json === json) return was;
    const now = { json, view, area: homeArea(view) };
    this.shown.set(ownerId, now);
    return now;
  }

  /** Where this player can walk: the home they're in, or the town. */
  areaOf(session: Session): AreaLayout {
    // Whisked off somewhere (a paintball match starting): not at home any more.
    if (session.homeOf && session.x < HOMES_FROM) session.homeOf = null;
    return (session.homeOf && this.look(session.homeOf)?.area) || this.lobby.layout;
  }

  /** Show everyone in a home how it is, if that's changed. */
  private refresh(ownerId: string): void {
    const now = this.look(ownerId);
    if (!now || this.told.get(ownerId) === now.json) return;
    this.told.set(ownerId, now.json);
    for (const m of this.inside(ownerId)) {
      m.send({ type: 'homeView', view: now.view });
      // Something was put right where they stood (they'd be stuck in it): over by the door.
      if (isWalkable(now.area, m.x, m.z)) continue;
      const at = homeSpawn(now.view.slot, 'door');
      this.put(m, at);
      m.send({ type: 'correction', seq: 0, x: at.x, z: at.z, level: 0 });
    }
  }

  /** Now and then: a car bought or brought round changes what's in the garage. */
  tick(): void {
    const owners = new Set<string>();
    for (const m of this.lobby.members.values()) if (m.homeOf) owners.add(m.homeOf);
    for (const id of owners) this.refresh(id);
  }

  private put(session: Session, at: { x: number; z: number; rotY: number }): void {
    session.x = at.x;
    session.z = at.z;
    session.rotY = at.rotY;
    session.level = 0;
    session.lastMoveAt = this.host.now();
    this.lobby.moved.add(session.id);
  }

  private showIn(session: Session, ownerId: string, by: HomeDoor): void {
    // Anyone in there already hears of any change first: they're not sent it again.
    this.refresh(ownerId);
    const home = this.look(ownerId);
    if (!home) return;
    const at = homeSpawn(home.view.slot, by);
    session.homeOf = ownerId;
    this.put(session, at);
    session.send({ type: 'homeEntered', view: home.view, ...at });
  }

  private showOut(session: Session, by: HomeDoor): void {
    const owner = session.homeOf ? this.lobby.members.get(session.homeOf) : undefined;
    const house =
      houseById(owner?.account.home?.houseId ?? '') ??
      houseById(this.shown.get(session.homeOf ?? '')?.view.houseId ?? '');
    this.getUp(session);
    session.homeOf = null;
    const spot = house
      ? wayOut(house, by, (p) => this.host.cars.roomToStand(p))
      : this.lobby.layout.spawn;
    const at = { x: spot.x, z: spot.z, rotY: house?.rotY ?? 0 };
    this.put(session, at);
    session.send({ type: 'homeLeft', ...at });
  }

  /** Whisked from a home to somewhere in town. */
  takeAway(session: Session, at: { x: number; z: number; rotY: number }): void {
    session.homeOf = null;
    this.put(session, at);
    session.send({ type: 'homeLeft', x: at.x, z: at.z, rotY: at.rotY });
  }

  private getUp(session: Session): void {
    if (!session.perchId) return;
    session.perchId = null;
    this.lobby.broadcast({ type: 'perched', playerId: session.id, seatId: null });
  }

  // ---------------------------------------------------------------- messages

  handle(session: Session, m: HomeMessage): void {
    if (session.isNpc) return;
    const no = (why: string, code: ErrorCode = 'illegal_action') =>
      this.host.fail(session, code, why);
    if (session.asleep(this.host.now())) return no('You’re napping');
    if (session.tableId) return no('Stand up first');
    const { account } = session;
    const { home } = account;

    if (m.type === 'homePark') return this.park(session, home);
    if (session.carId) return no('Park your car first');

    if (m.type === 'homeBuy') {
      const house = houseById(m.houseId);
      if (!house) return no('No such house');
      if (!forSale(house)) return no('This one’s not for sale: someone lives here');
      if (!account.id) return no('Sign in to buy a house');
      if (session.homeOf || !near(session, doorstep(house, 'door'), HOME_REACH))
        return no('Walk up to the front door first', 'too_far');
      if (home?.houseId === house.id) return no('You live here already');
      const old = home && houseById(home.houseId);
      const price = housePrice(house) - (old ? tradeIn(old) : 0);
      if (account.cash < price) return no(`This house costs ${price} cash`, 'insufficient_chips');
      // Anyone round at the old place is shown out first.
      for (const guest of this.inside(session.id)) this.showOut(guest, 'door');
      account.cash -= price;
      this.host.log(session, -price);
      // Moving: everything you have comes with you.
      this.save(session, home ? { ...home, houseId: house.id } : newHome(house.id));
      this.list();
      return;
    }
    if (m.type === 'homeEnter') {
      if (session.homeOf || session.perchId) return;
      if (this.host.cars.jobs.carrying(session)) return no('Your arms are full: put it down first');
      const owner = this.lobby.members.get(m.ownerId);
      const theirs = owner?.account.home;
      const house = theirs && houseById(theirs.houseId);
      if (!owner || !theirs || !house) return no('Nobody’s home');
      if (!near(session, doorstep(house, m.by), HOME_REACH))
        return no('Walk up to the door first', 'too_far');
      if (owner !== session && theirs.locked) return no('It’s locked');
      return this.showIn(session, owner.id, m.by);
    }
    if (m.type === 'homeExit') {
      if (!session.homeOf) return;
      const o = homeOrigin(this.slotOf(session.homeOf));
      const d = m.by === 'garage' ? HOME_GARAGE_DOOR : HOME_DOOR;
      if (!near(session, { x: o.x + d.x, z: o.z + d.z }, HOME_REACH))
        return no('Walk up to the door first', 'too_far');
      return this.showOut(session, m.by);
    }

    if (m.type === 'homeTv') {
      const at = session.homeOf;
      if (!at || !this.look(at)?.view.items.some((p) => furniture(p.item).use === 'tv'))
        return no('There’s no TV here');
      this.channels.set(at, m.channel);
      return this.refresh(at);
    }

    if (m.type === 'homeSnack') {
      if (!this.at(session, 'snack')) return no('Walk up to a fridge first', 'too_far');
      if (!FRIDGE.menu.some((i) => i.id === m.item)) return no('There’s none of that');
      if (session.drink || session.food) return no('Your paws are full: finish that first');
      return this.host.serve(session, FRIDGE.id, m.item);
    }
    if (m.type === 'homeCook') {
      const dish = DISHES.find((d) => d.id === m.dish);
      if (!this.at(session, 'cook')) return no('Walk up to a kitchen first', 'too_far');
      if (!dish) return no('Nobody knows how to make that');
      if (session.drink || session.food) return no('Your paws are full: finish that first');
      if (account.cash < dish.cost)
        return no(`The ingredients cost ${dish.cost} cash`, 'insufficient_chips');
      account.cash -= dish.cost;
      account.markDirty();
      this.host.log(session, -dish.cost);
      return this.host.serve(session, KITCHEN.id, servingId(dish.id, m.how));
    }

    // Everything else is for the owner, at home.
    if (!home || session.homeOf !== session.id) return no('You have to be at home for that');
    switch (m.type) {
      case 'homeItem': {
        const { price, name, won } = furniture(m.item);
        const have = home.owned[m.item] ?? 0;
        if (m.op === 'buy') {
          if (have >= MAX_OF_ONE) return no(`${MAX_OF_ONE} of those is plenty`);
          if (won && have >= (account.stats[won] ?? 0))
            return no(
              won === 'cupsWon'
                ? `Win ${have ? 'another' : 'a'} Chip Cup at the speedway to get one`
                : `Win ${have ? 'another' : 'one'} at the ring toss, on the pier`,
            );
          if (account.cash < price) return no(`${name} costs ${price} cash`, 'insufficient_chips');
          account.cash -= price;
          this.host.log(session, -price);
          return this.save(session, { ...home, owned: { ...home.owned, [m.item]: have + 1 } });
        }
        if (have <= home.items.filter((p) => p.item === m.item).length)
          return no('Put it away first');
        account.cash += resale(m.item);
        this.host.log(session, resale(m.item));
        return this.save(session, { ...home, owned: { ...home.owned, [m.item]: have - 1 } });
      }
      case 'homeArrange': {
        const problem = layoutProblem(m.items, home.owned);
        if (problem) {
          no(problem);
          return session.send({ type: 'myHome', home }); // put it back as it was
        }
        // Whoever's sitting on something gets up first: it may be about to go.
        for (const s of this.inside(session.id)) this.getUp(s);
        return this.save(session, { ...home, items: m.items });
      }
      case 'homeStyle': {
        const wall = m.wall ?? home.wall;
        const floor = m.floor ?? home.floor;
        const price =
          (wall !== home.wall ? REDECORATE_PRICE : 0) +
          (floor !== home.floor ? REDECORATE_PRICE : 0);
        if (!price) return;
        if (account.cash < price) return no(`That costs ${price} cash`, 'insufficient_chips');
        account.cash -= price;
        this.host.log(session, -price);
        return this.save(session, { ...home, wall, floor });
      }
      case 'homeLock':
        this.save(session, { ...home, locked: m.locked });
        return this.list();
      case 'homeOutfit':
        return this.outfit(session, home, m.op, m.slot);
      case 'homeSleep': {
        if (!this.at(session, 'sleep')) return no('Walk up to your bed first', 'too_far');
        if (session.perchId) return no('Stand up first');
        const now = this.host.now();
        session.drink = null;
        session.food = null;
        session.intoxication = SOBER;
        session.asleepUntil = now + SLEEP_MS;
        this.host.rested(session);
        return this.host.status(session);
      }
      case 'homeDrive':
        return this.drive(session, home, m.carId);
    }
  }

  private save(session: Session, home: Home): void {
    session.account.home = home;
    session.account.markDirty();
    session.send({ type: 'myHome', home });
    this.refresh(session.id);
  }

  /** Beside something that does this, in the home they're in. */
  private at(session: Session, use: HomeUse): boolean {
    const view = session.homeOf ? this.look(session.homeOf)?.view : undefined;
    return !!view && homeUses(view).some((u) => u.use === use && near(session, u, USE_REACH));
  }

  private outfit(session: Session, home: Home, op: 'save' | 'wear' | 'forget', slot: number): void {
    if (slot >= OUTFIT_SLOTS) return;
    if (!this.at(session, 'dress'))
      return this.host.fail(session, 'too_far', 'Walk up to your wardrobe first');
    const outfits = Array.from({ length: OUTFIT_SLOTS }, (_, i) => home.outfits[i] ?? null);
    if (op === 'wear') {
      const outfit = outfits[slot];
      if (!outfit) return;
      const look = dressedIn(session.avatar!, outfit);
      session.avatar = look;
      session.account.avatar = look;
      session.account.markDirty();
      return this.lobby.broadcast({ type: 'restyled', playerId: session.id, avatar: look });
    }
    outfits[slot] = op === 'save' ? outfitOf(session.avatar!) : null;
    this.save(session, { ...home, outfits });
  }

  // ---------------------------------------------------------------- the garage

  /** Drive one of your cars out of the garage. */
  private drive(session: Session, home: Home, carId: string): void {
    const no = (why: string) => this.host.fail(session, 'illegal_action', why);
    const view = this.look(session.id)?.view;
    const house = houseById(home.houseId);
    const i = view ? view.cars.findIndex((c) => c.id === carId) : -1;
    const bay = HOME_BAYS[i];
    if (!view || !house || !bay) return no('That car isn’t in the garage');
    const o = homeOrigin(view.slot);
    if (!near(session, { x: o.x + bay.x, z: o.z + bay.z }, BAY_REACH + 1))
      return this.host.fail(session, 'too_far', 'Walk up to the car');
    if (session.perchId) return no('Stand up first');
    if (session.job) return no('Finish your shift first');
    const model = view.cars[i]!.model;
    const spots = curbSpots(house, model);
    const spot = spots.find((p) => this.host.cars.clear(p, CAR_MODELS[model].length));
    if (!spot) return no('No room out front right now: try again in a moment');
    session.homeOf = null;
    session.send({ type: 'homeLeft', ...spot });
    this.host.cars.takeOut(session, carId, spot);
    this.refresh(session.id);
  }

  /** Put the car you're driving away in your garage (and go in with it). */
  private park(session: Session, home: Home | null): void {
    const no = (why: string) => this.host.fail(session, 'illegal_action', why);
    const house = home && houseById(home.houseId);
    if (!house) return no('You don’t have a garage');
    if (!near(session, house.garage.door, GARAGE_REACH))
      return this.host.fail(session, 'too_far', 'Drive up to your garage first');
    const problem = this.host.cars.stow(session);
    if (problem) return no(problem);
    this.showIn(session, session.id, 'garage');
  }
}
