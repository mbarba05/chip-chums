/**
 * Players' homes, on your screen: the doors you can walk up to in town, the home you're in
 * (its room, its walls and furniture to walk round), and decorating your own (B): pick things
 * up and put them down in front of you, on a grid. The server has the last word on all of it.
 */
import {
  BAY_REACH,
  CAR_MODELS,
  GARAGE_REACH,
  GUEST_USES,
  HOMES_FROM,
  HOME_BAYS,
  HOME_BENCH,
  HOME_DOOR,
  HOME_GARAGE_DOOR,
  HOME_REACH,
  HOUSES,
  forSale,
  USE_REACH,
  MAX_PLACED,
  TV_START,
  cantPlace,
  doorstep,
  footprint,
  furniture,
  homeArea,
  homeOrigin,
  homeUses,
  houseById,
  housePrice,
  putAway,
  snapToRoom,
  type AreaLayout,
  type ClientMessage,
  type FurnitureId,
  type Home,
  type HomeDoor,
  type HomeUse,
  type CarModelId,
  type HomeListing,
  type HomeView,
  type PlacedItem,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { sound } from '../audio/sound';
import { reachInBox } from '../engine/orbitCamera';
import type { Input } from '../engine/input';
import type { CameraShot } from '../engine/orbitCamera';
import type { Connection } from '../net/connection';
import type { PlayerController } from '../player/playerController';
import { FONT, PALETTE, canvasTexture, noOutline } from '../style/toon';
import { ArcadePanel } from '../ui/arcadePanel';
import { h } from '../ui/dom';
import {
  DecoratePanel,
  FridgePanel,
  GaragePanel,
  HousePanel,
  KitchenPanel,
  RemotePanel,
  WardrobePanel,
  addressOf,
  type RoomChange,
} from '../ui/homePanels';
import { floorSpot, lookedAt, type Look } from './decorateLogic';
import { furniturePictures } from './furniturePictures';
import { Ghost, HOME_BOXES, Highlight, HomeRoom } from './homeRoom';
import { seatInteractions, type InteractionPoint } from './interactions';

export interface HomeHost {
  me(): string | null;
  cash(): number;
  player: PlayerController;
  /** The view: what the mouse is grabbed by, and which way we're looking. */
  canvas: HTMLElement;
  look(): { yaw: number; pitch: number };
  /** What's on the TV: every channel, and putting it on one. */
  channels(): ReadonlyArray<{ name: string; now: string }>;
  tune(channel: number): void;
  /** Holding a drink or some food already. */
  pawsFull(): boolean;
  /** Show your stats and trophies. */
  trophies(): void;
  /** Working a shift: letters and removals happen at these same doors. */
  onShift(): boolean;
  send(message: ClientMessage): void;
  toast(text: string): void;
  /** Moved to a different place altogether: this is where you walk now (null: town). */
  moved(at: { x: number; z: number; rotY: number }, area: AreaLayout | null): void;
  /** The seats or walls round you changed. */
  changed(area: AreaLayout): void;
}

/** What you're carrying about while decorating: a thing, and which of the room's it was (-1: new). */
interface Held {
  item: FurnitureId;
  turn: number;
  from: number;
}

/** Signs over homes show from this close (meters). */
const SIGN_NEAR = 45;
/** Your eyes, decorating: this high up. */
const EYES = 2.05;
/** How far off you can point at things, and put them down. */
const LOOK_REACH = 13;
const PUT_REACH = 9;
/** From a couch, the remote works a TV this far off. */
const REMOTE_REACH = 10;

/** What the things in a home offer to do. */
const USES: Record<HomeUse, { label: string; detail: string }> = {
  sleep: { label: 'sleep', detail: 'Clears your head and heals you up' },
  dress: { label: 'open your wardrobe', detail: 'Keep outfits, and change' },
  tv: { label: 'use the TV remote', detail: 'Change the channel, or turn it off' },
  arcade: { label: 'play Chip Invaders', detail: 'Beat your best score' },
  trophies: { label: 'look at your trophies', detail: 'Your stats and the leaderboard' },
  fish: { label: 'feed the fish', detail: '' },
  snack: { label: 'open the fridge', detail: 'Grab a snack' },
  cook: { label: 'cook something', detail: 'Take it off the heat just in time' },
};

export class HomeClient {
  readonly group = new THREE.Group();
  readonly room: HomeRoom;
  /** Your own home, if you have one. */
  mine: Home | null = null;
  /** The home you're in now. */
  private view: HomeView | null = null;
  private area: AreaLayout | null = null;
  private listings: HomeListing[] = [];
  private readonly signs = new Map<string, THREE.Sprite>();
  private readonly ghost: Ghost;
  private readonly highlight: Highlight;
  /** In the middle of the view while decorating, with the name of what it's on. */
  private readonly crossName = h('span', {});
  private readonly cross = h(
    'div',
    { className: 'decorate-cross', hidden: true },
    h('i', {}),
    this.crossName,
  );
  /** Choosing things by looking at them, in first person. */
  private readonly won = { cupsWon: 0, plushWon: 0 };
  decorating = false;
  /** What the mouse did since the last frame. */
  private clicked: 'use' | 'back' | 'escape' | null = null;
  private lettingGo = false;
  private turns = 0;
  private shelfWasOpen = false;
  /** Wallpaper and floor being tried out. */
  private trial: RoomChange = {};
  /** An arrangement the server hasn't answered yet. */
  private asked = false;
  private held: Held | null = null;
  private readonly house: HousePanel;
  private readonly shelf: DecoratePanel;
  private readonly wardrobe: WardrobePanel;
  private readonly remote: RemotePanel;
  private readonly arcade: ArcadePanel;
  private readonly fridge: FridgePanel;
  private readonly kitchen: KitchenPanel;
  private readonly cars: GaragePanel;

  constructor(
    ui: HTMLElement,
    screen: THREE.Material,
    private readonly host: HomeHost,
  ) {
    this.room = new HomeRoom(screen);
    this.ghost = new Ghost(this.room);
    this.highlight = new Highlight(this.room);
    this.group.add(this.room.group, this.ghost.group, this.highlight.group);
    ui.append(this.cross);
    this.listenToMouse();
    this.ghost.show(null);
    const { send } = host;
    this.house = new HousePanel(ui, {
      buy: (houseId) => send({ type: 'homeBuy', houseId }),
      visit: (ownerId) => send({ type: 'homeEnter', ownerId, by: 'door' }),
    });
    this.shelf = new DecoratePanel(ui, {
      won: (what) => this.won[what],
      picture: (item) => furniturePictures().get(item),
      sell: (item) => {
        if (this.held?.item === item) this.hold(null);
        send({ type: 'homeItem', op: 'sell', item });
        this.unfocus();
      },
      place: (item) => {
        this.hold({ item, turn: this.facing(), from: -1 });
        this.unfocus();
        this.shelf.close();
      },
      preview: (change) => {
        this.trial = change;
        this.draw();
      },
      style: (change) => send({ type: 'homeStyle', ...change }),
      lock: (locked) => send({ type: 'homeLock', locked }),
    });
    this.wardrobe = new WardrobePanel(ui, (op, slot) => {
      send({ type: 'homeOutfit', op, slot });
      this.unfocus();
    });
    this.remote = new RemotePanel(ui, host.channels, (channel) => {
      send({ type: 'homeTv', channel });
      sound.play('tv');
      this.unfocus();
    });
    this.arcade = new ArcadePanel(ui);
    this.fridge = new FridgePanel(ui, (item) => {
      send({ type: 'homeSnack', item });
      this.fridge.close();
      this.unfocus();
    });
    this.kitchen = new KitchenPanel(
      ui,
      () => sound.play('pour'),
      (dish, how) => {
        send({ type: 'homeCook', dish: dish.id, how });
        sound.play(how === 'burnt' ? 'thud' : how === 'best' ? 'win' : 'bell');
        host.toast(
          how === 'best'
            ? `👨‍🍳 Perfect! The best ${dish.name.toLowerCase()} in town`
            : how === 'good'
              ? `${dish.icon} Not bad at all!`
              : '🔥 Burnt! Well, it’s still food…',
        );
        this.kitchen.close();
        this.unfocus();
      },
    );
    this.cars = new GaragePanel(ui, (carId) => {
      send({ type: 'sellCar', carId });
      sound.play('register');
      this.unfocus();
    });
  }

  /** Playing the arcade cabinet: the keys are the game's. */
  get playing(): boolean {
    return this.arcade.open;
  }

  /** Let the keys go back to walking, not to pressing the button again. */
  private unfocus(): void {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  // ---------------------------------------------------------------- what the server says

  listen(conn: Connection): void {
    for (const what of ['cupsWon', 'plushWon'] as const)
      conn.on(what, (m) => {
        this.won[what] = m.won;
        if (this.mine) this.shelf.update(this.mine);
      });
    conn.on('myHome', (m) => {
      const before = this.mine;
      this.mine = m.home;
      if (m.home) {
        this.shelf.update(m.home);
        this.wardrobe.update(m.home);
        if (JSON.stringify(m.home.items) === JSON.stringify(this.view?.items)) this.asked = false;
        if (this.house.open && before?.houseId !== m.home.houseId) {
          this.house.close();
          sound.play('bigWin');
          this.host.toast(
            `🔑 ${addressOf(m.home.houseId)} is yours! Press E at the door to go in.`,
          );
        }
      }
    });
    conn.on('homes', (m) => {
      this.listings = m.homes;
      this.putUpSigns();
    });
    conn.on('homeEntered', (m) => {
      this.house.close();
      this.setView(m.view);
      sound.play('door');
      this.host.moved(m, this.area);
      const own = m.view.ownerId === this.host.me();
      this.host.toast(
        own
          ? '🏠 Home sweet home! Press B to decorate'
          : `🏠 Welcome to ${m.view.ownerName}’s home`,
      );
    });
    conn.on('homeView', (m) => {
      if (!this.view) return;
      this.setView(m.view);
      this.host.changed(this.area!);
    });
    conn.on('homeLeft', (m) => {
      this.away();
      sound.play('door');
      this.host.moved(m, null);
    });
    conn.on('error', () => {
      // It didn't take what we just put down: show the room as it really is.
      if (!this.asked || !this.view || !this.own || !this.mine) return;
      this.asked = false;
      this.setView({ ...this.view, items: this.mine.items });
      this.host.changed(this.area!);
    });
  }

  private setView(view: HomeView): void {
    this.view = view;
    this.area = homeArea(view);
    const tv = view.tv ?? TV_START;
    this.host.tune(tv);
    this.remote.update(tv);
    this.cars.update(view.cars);
    if (!homeUses(view).some((u) => u.use === 'cook')) this.kitchen.close();
    if (!homeUses(view).some((u) => u.use === 'arcade')) this.arcade.close();
    if (!homeUses(view).some((u) => u.use === 'tv')) this.remote.close();
    this.draw();
  }

  /** Show the room: without what's in your hands, and with anything you're trying out. */
  private draw(): void {
    if (this.view) this.room.show({ ...this.view, ...this.trial }, this.held?.from);
  }

  /** Not in a home any more (you walked out, or were whisked off). */
  private away(): void {
    this.stopDecorating();
    this.wardrobe.close();
    this.remote.close();
    this.arcade.close();
    this.fridge.close();
    this.kitchen.close();
    this.cars.close();
    this.view = null;
    this.area = null;
    this.room.show(null);
  }

  /** Left the lobby. */
  reset(): void {
    this.away();
    this.house.close();
    this.mine = null;
    this.listings = [];
    this.putUpSigns();
  }

  setCash(cash: number): void {
    this.house.setCash(cash);
    this.shelf.setCash(cash);
    this.kitchen.setCash(cash);
    this.cars.setCash(cash);
  }

  // ---------------------------------------------------------------- where you are

  get inside(): boolean {
    return this.view !== null;
  }

  /** Where you walk while you're in a home. */
  get layout(): AreaLayout | null {
    return this.area;
  }

  /** Your own critter would be in the way: placing things, or the camera backed up to it. */
  hidesYou(camera: THREE.Vector3): boolean {
    const { x, z } = this.host.player;
    return this.decorating || Math.hypot(camera.x - x, camera.y - 2, camera.z - z) < 1.6;
  }

  /** Where the home you're in is in town (for the map). */
  get address(): { x: number; z: number } | null {
    const house = this.view && houseById(this.view.houseId);
    return house ? doorstep(house, 'door') : null;
  }

  /** Your own house, for a mark on the map. */
  get mark(): { x: number; z: number } | null {
    const house = this.mine && houseById(this.mine.houseId);
    return house ? { x: house.x, z: house.z } : null;
  }

  /** Keep the camera in the room you're in. */
  reach(at: { x: number; z: number }) {
    if (!this.view) return null;
    const o = homeOrigin(this.view.slot);
    const x = at.x - o.x;
    const z = at.z - o.z;
    const box = HOME_BOXES.find((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ);
    if (!box) return null;
    return (from: { x: number; z: number }, dir: { x: number; z: number }) =>
      reachInBox(box, { x: from.x - o.x, z: from.z - o.z }, dir);
  }

  /** At home in your own house. */
  get own(): boolean {
    return !!this.view && this.view.ownerId === this.host.me();
  }

  // ---------------------------------------------------------------- walking up to things

  points(): InteractionPoint[] {
    return this.view ? this.pointsInside(this.view) : this.doors();
  }

  /** The house doors near you in town. */
  private doors(): InteractionPoint[] {
    const { player } = this.host;
    if (player.level !== 0) return [];
    const near = HOUSES.filter((h) => Math.hypot(h.x - player.x, h.z - player.z) < 14);
    return near.flatMap((house) => {
      const at = (by: HomeDoor) => ({
        ...doorstep(house, by),
        radius: HOME_REACH - 0.3,
        kind: 'home' as const,
        level: 0,
      });
      const points: InteractionPoint[] = [];
      if (this.mine?.houseId === house.id) {
        points.push(
          { ...at('door'), id: `in-door`, label: 'go home', detail: addressOf(house.id) },
          { ...at('garage'), id: `in-garage`, label: 'go into your garage' },
        );
      } else if (forSale(house) && !this.host.onShift()) {
        const others = this.others(house.id);
        const price = `For sale: $${housePrice(house).toLocaleString('en-US')}`;
        points.push({
          ...at('door'),
          id: `board-${house.id}`,
          label: others.length ? `visit ${others[0]!.ownerName}` : 'look at this house',
          detail: others.length ? addressOf(house.id) : price,
        });
      }
      return points;
    });
  }

  /** Pulled up by your garage in your own car: put it away. (One you stole needs plates first.) */
  parkPoint(
    car: { x: number; z: number; stolen?: CarModelId } | null,
  ): InteractionPoint | undefined {
    const house = car && this.mine && houseById(this.mine.houseId);
    if (!house) return undefined;
    const { x, z } = house.garage.door;
    if (Math.hypot(x - car.x, z - car.z) > GARAGE_REACH) return undefined;
    return {
      id: car.stolen ? 'no-plates' : 'park',
      x,
      z,
      radius: GARAGE_REACH,
      label: car.stolen ? 'find the mod shop' : 'put your car in the garage',
      detail: car.stolen ? 'It’s stolen: it needs new plates before it can go in your garage' : '',
      kind: 'home',
      level: 0,
      key: 'F',
    };
  }

  private others(houseId: string): HomeListing[] {
    const me = this.host.me();
    return this.listings.filter((l) => l.houseId === houseId && l.ownerId !== me);
  }

  private pointsInside(view: HomeView): InteractionPoint[] {
    if (this.decorating) return [];
    const o = homeOrigin(view.slot);
    const at = (p: { x: number; z: number }, radius: number) => ({
      x: p.x + o.x,
      z: p.z + o.z,
      radius,
      kind: 'home' as const,
      level: 0,
    });
    const points: InteractionPoint[] = [
      { ...at(HOME_DOOR, HOME_REACH - 0.3), id: 'out-door', label: 'go outside' },
      { ...at(HOME_GARAGE_DOOR, HOME_REACH - 0.3), id: 'out-garage', label: 'go outside' },
      ...seatInteractions(this.area!),
    ];
    for (const u of homeUses(view)) {
      if (!this.own && !GUEST_USES.includes(u.use)) continue;
      points.push({
        ...u,
        radius: USE_REACH - 0.2,
        kind: 'home',
        level: 0,
        id: u.use,
        ...USES[u.use],
      });
    }
    if (!this.own) return points;
    points.push({
      ...at(HOME_BENCH, 2.2),
      id: 'bench',
      label: 'sell a car',
      detail: `${view.cars.length} in your garage`,
    });
    view.cars.forEach((c, i) => {
      const bay = HOME_BAYS[i];
      if (bay)
        points.push({
          ...at(bay, BAY_REACH),
          id: `car-${c.id}`,
          label: `drive your ${CAR_MODELS[c.model].name}`,
        });
    });
    return points;
  }

  /** E at one of the points above. */
  use(point: InteractionPoint): void {
    const { host } = this;
    const { id } = point;
    if (id === 'in-door' || id === 'in-garage')
      host.send({
        type: 'homeEnter',
        ownerId: host.me()!,
        by: id === 'in-door' ? 'door' : 'garage',
      });
    else if (id === 'out-door' || id === 'out-garage')
      host.send({ type: 'homeExit', by: id === 'out-door' ? 'door' : 'garage' });
    else if (id.startsWith('board-')) {
      const houseId = id.slice('board-'.length);
      this.house.show({ houseId, mine: this.mine, others: this.others(houseId) }, host.cash());
    } else if (id === 'sleep') host.send({ type: 'homeSleep' });
    else if (id === 'dress' && this.mine) this.wardrobe.show(this.mine);
    else if (id === 'tv') this.openRemote();
    else if (id === 'arcade') this.arcade.show();
    else if (id === 'bench' && this.view) this.cars.show(this.view.cars, host.cash());
    else if (id === 'snack' || id === 'cook') {
      if (host.pawsFull()) host.toast('Finish what’s in your paws first (or X to put it down)');
      else if (id === 'snack') this.fridge.show();
      else this.kitchen.show(host.cash());
    } else if (id === 'trophies') host.trophies();
    else if (id === 'fish' && this.view) {
      const o = homeOrigin(this.view.slot);
      this.room.feedFish(point.x - o.x, point.z - o.z);
      sound.play('sip');
    } else if (id.startsWith('car-')) host.send({ type: 'homeDrive', carId: id.slice(4) });
  }

  private openRemote(): void {
    if (this.view) this.remote.show(this.view.tv ?? TV_START);
  }

  /** The nearest TV here (in the world), if it's this close. */
  nearestTv(reach = REMOTE_REACH): { x: number; z: number } | null {
    if (!this.view) return null;
    const { x, z } = this.host.player;
    const far = (p: { x: number; z: number }) => Math.hypot(p.x - x, p.z - z);
    const [tv] = homeUses(this.view)
      .filter((u) => u.use === 'tv')
      .sort((a, b) => far(a) - far(b));
    return tv && far(tv) < reach ? tv : null;
  }

  /** Sitting down at home: the remote's in reach. Returns whether it's open, and what to prompt. */
  sittingFrame(input: Input): { busy: boolean; prompt?: InteractionPoint } {
    if (this.remote.open) {
      if (input.wasPressed('Escape') || input.wasPressed('KeyE')) this.remote.close();
      return { busy: true };
    }
    const tv = this.nearestTv();
    if (!tv) return { busy: false };
    if (input.wasPressed('KeyE')) {
      this.openRemote();
      return { busy: true };
    }
    return {
      busy: false,
      prompt: { ...tv, ...USES.tv, id: 'tv', radius: REMOTE_REACH, kind: 'home', level: 0 },
    };
  }

  /** The simple panels here, by the point each belongs to. */
  private get panels() {
    return { snack: this.fridge, cook: this.kitchen, bench: this.cars };
  }

  /** A panel's open: it closes on Esc, or when you walk off. Returns whether one is. */
  panelFrame(near: InteractionPoint | undefined, input: Input): boolean {
    const { house, wardrobe, remote } = this;
    for (const [id, panel] of Object.entries(this.panels)) {
      if (!panel.open) continue;
      if (input.wasPressed('Escape') || near?.id !== id) panel.close();
      else if (panel === this.kitchen) this.kitchen.frame(input.wasPressed('KeyE'));
      return true;
    }
    if (remote.open) {
      if (input.wasPressed('Escape') || near?.id !== 'tv') remote.close();
      return true;
    }
    const escape = input.wasPressed('Escape');
    if (house.open) {
      if (escape || near?.id !== `board-${house.houseId}`) house.close();
      return true;
    }
    if (wardrobe.open) {
      if (escape || near?.id !== 'dress') wardrobe.close();
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- decorating

  /** Every frame in a home. Returns the prompt to show while you're decorating. */
  frame(input: Input, dt: number): { busy: boolean; prompt?: InteractionPoint | undefined } {
    const { view, host } = this;
    if (!view) return { busy: false };
    // Whisked off to town by something else (a paintball match starting).
    if (host.player.x < HOMES_FROM) {
      const { x, z, rotY } = host.player;
      this.away();
      host.moved({ x, z, rotY }, null);
      return { busy: false };
    }
    if (this.arcade.open) {
      this.arcade.frame(input, dt);
      return { busy: true };
    }
    if (!this.own || !this.mine) return { busy: false };
    if (input.wasPressed('KeyB')) {
      if (this.decorating) this.stopDecorating();
      else if (!host.player.seated) this.startDecorating();
    }
    const { clicked, turns } = this;
    this.clicked = null;
    this.turns = 0;
    if (!this.decorating) return { busy: false };

    // The catalogue: the mouse is free for it, and grabbed again when it's put away.
    if (input.wasPressed('KeyQ') || (this.shelf.open && input.wasPressed('Escape'))) {
      if (this.shelf.open) this.shelf.close();
      else this.openShelf();
    }
    if (this.shelfWasOpen && !this.shelf.open) this.grabMouse();
    this.shelfWasOpen = this.shelf.open;
    this.cross.hidden = this.shelf.open;
    if (this.shelf.open) {
      this.highlight.show(null);
      return { busy: true };
    }

    const use = input.wasPressed('KeyE') || clicked === 'use';
    const back = input.wasPressed('KeyX') || clicked === 'back';
    const escape = input.wasPressed('Escape') || clicked === 'escape';
    const say = (id: string, label: string, detail: string, key = 'E'): InteractionPoint => ({
      id,
      label,
      detail,
      key,
      x: 0,
      z: 0,
      radius: 0,
      kind: 'home',
      level: 0,
    });
    const { held } = this;
    if (held) {
      if (input.wasPressed('KeyR')) held.turn = (held.turn + 1) % 4;
      held.turn = (((held.turn + turns) % 4) + 4) % 4;
      const { name, price } = furniture(held.item);
      const buying = held.from < 0 && putAway(this.mine, held.item) <= 0;
      const spot = this.aim(held);
      const rest = view.items.filter((_, i) => i !== held.from);
      const no =
        rest.length >= MAX_PLACED
          ? 'The room’s full'
          : this.onMe(spot)
            ? 'You’re standing there'
            : cantPlace(spot, rest);
      const short = buying ? price - host.cash() : 0;
      const free = buying && price === 0;
      this.highlight.show(null);
      this.ghost.show(spot, view.slot, !no);
      this.point(!no, buying && !free ? `${name} · ${money(price)}` : name);
      if (use) {
        if (no) host.toast(no);
        else if (short > 0) host.toast(`You need ${money(short)} more cash for that`);
        else {
          sound.play(buying && !free ? 'register' : 'knock');
          if (buying) host.send({ type: 'homeItem', op: 'buy', item: held.item });
          this.arrange([...rest, spot]);
        }
      } else if (back || escape) {
        const trying = held.from < 0;
        if (back && !trying) this.arrange(rest);
        else this.hold(null);
        // Not that one, then: back to choosing.
        if (back && trying) this.openShelf();
      }
      const put = buying && !free ? `buy it for ${money(price)} and put it here` : 'put it here';
      return {
        busy: true,
        prompt: say(
          `put-${no ?? ''}`,
          no ?? (short > 0 ? `${money(short)} short: just looking` : put),
          `R or wheel turn · X ${held.from < 0 ? 'back to the catalogue' : 'put away'}`,
        ),
      };
    }
    const i = lookedAt(this.sight(), view.items, (id) => this.room.high(id), LOOK_REACH);
    const item = view.items[i];
    this.highlight.show(item ?? null, view.slot);
    this.point(!!item, item ? furniture(item.item).name : '');
    if (item && use) {
      sound.play('click');
      this.hold({ item: item.item, turn: item.turn, from: i });
    } else if (item && back) {
      sound.play('click');
      this.arrange(view.items.filter((_, n) => n !== i));
    } else if (escape) this.stopDecorating();
    return {
      busy: true,
      prompt: item
        ? say(
            `pick-${i}`,
            `move the ${furniture(item.item).name.toLowerCase()}`,
            'X put away · Q catalogue · B done',
          )
        : say('browse', 'open the catalogue', 'or look at something to move it · B done', 'Q'),
    };
  }

  /** The crosshair: lit up on something, with its name under it. */
  private point(on: boolean, name: string): void {
    this.cross.classList.toggle('on', on);
    if (this.crossName.textContent !== name) this.crossName.textContent = name;
  }

  private startDecorating(): void {
    this.decorating = true;
    this.wardrobe.close();
    this.remote.close();
    for (const panel of Object.values(this.panels)) panel.close();
    this.grabMouse();
  }

  private stopDecorating(): void {
    if (!this.decorating) return;
    this.decorating = false;
    this.hold(null);
    this.shelf.close();
    this.shelfWasOpen = false;
    this.highlight.show(null);
    this.cross.hidden = true;
    this.freeMouse();
  }

  private openShelf(): void {
    if (!this.mine) return;
    this.hold(null);
    this.freeMouse();
    this.shelf.show(this.mine, this.host.cash());
  }

  // ---- the mouse: grabbed, to look round with; free, for the catalogue

  private get grabbed(): boolean {
    return document.pointerLockElement === this.host.canvas;
  }

  private grabMouse(): void {
    // Refused (too soon after letting go, say): dragging looks round, and a click tries again.
    void Promise.resolve(this.host.canvas.requestPointerLock?.()).catch(() => {});
  }

  private freeMouse(): void {
    if (!this.grabbed) return;
    this.lettingGo = true;
    document.exitPointerLock();
  }

  private listenToMouse(): void {
    const { canvas } = this.host;
    canvas.addEventListener('mousedown', (e) => {
      if (!this.decorating) return;
      if (this.shelf.open) this.shelf.close();
      else if (!this.grabbed) {
        if (e.button === 0) this.grabMouse();
      } else if (e.button === 0) this.clicked = 'use';
      else if (e.button === 2) this.clicked = 'back';
    });
    document.addEventListener('pointerlockchange', () => {
      if (this.grabbed) return;
      // The browser keeps the Esc that lets go of the mouse to itself: count it as one.
      if (this.decorating && !this.lettingGo && document.hasFocus()) this.clicked = 'escape';
      this.lettingGo = false;
    });
  }

  /** The mouse wheel turns what's in your hands. */
  wheel(by: number): void {
    if (this.decorating && this.held) this.turns += Math.sign(by);
  }

  // ---- looking

  /** Your eyes, and the way they're looking, in the room's own coordinates. */
  private sight(): Look {
    const { yaw, pitch } = this.host.look();
    const { x, z } = this.at();
    return {
      from: { x, y: EYES, z },
      dir: {
        x: Math.sin(yaw) * Math.cos(pitch),
        y: Math.sin(pitch),
        z: Math.cos(yaw) * Math.cos(pitch),
      },
    };
  }

  /** The view while decorating: through your own eyes. */
  eyes(): CameraShot | null {
    if (!this.decorating || !this.view) return null;
    const o = homeOrigin(this.view.slot);
    const { from, dir } = this.sight();
    const position = new THREE.Vector3(from.x + o.x, from.y, from.z + o.z);
    return { position, lookAt: position.clone().add(new THREE.Vector3(dir.x, dir.y, dir.z)) };
  }

  /** Which quarter turn has a new thing facing you. */
  private facing(): number {
    return ((Math.round((this.host.look().yaw + Math.PI) / (Math.PI / 2)) % 4) + 4) % 4;
  }

  private hold(held: Held | null): void {
    this.held = held;
    if (!held) this.ghost.show(null);
    this.draw();
  }

  /** Put the room this way: shown at once, and the server says if it's allowed. */
  private arrange(items: PlacedItem[]): void {
    if (!this.view) return;
    this.hold(null);
    this.asked = true;
    this.setView({ ...this.view, items });
    this.host.changed(this.area!);
    this.host.send({ type: 'homeArrange', items });
  }

  /** You, in the room. */
  private at(): { x: number; z: number } {
    const o = homeOrigin(this.view!.slot);
    return { x: this.host.player.x - o.x, z: this.host.player.z - o.z };
  }

  /** Where what you're holding would go: on the floor where you're looking. */
  private aim(held: Held): PlacedItem {
    const f = furniture(held.item);
    const nearest = 0.6 + Math.max(f.w, f.d) / 2;
    return snapToRoom({
      item: held.item,
      ...floorSpot(this.sight(), nearest, PUT_REACH),
      turn: held.turn,
    });
  }

  private onMe(p: PlacedItem): boolean {
    if (furniture(p.item).flat) return false;
    return fromEdge(p, this.at()) < 0.45;
  }

  // ---------------------------------------------------------------- signs

  /** A name over the front door of everyone's home. */
  private putUpSigns(): void {
    const names = new Map<string, string[]>();
    for (const l of this.listings)
      names.set(l.houseId, [...(names.get(l.houseId) ?? []), l.ownerName]);
    for (const [key, sprite] of this.signs) {
      this.group.remove(sprite);
      sprite.material.map?.dispose();
      sprite.material.dispose();
      this.signs.delete(key);
    }
    for (const [houseId, who] of names) {
      const house = houseById(houseId);
      if (!house) continue;
      const text = who.length > 2 ? `${who[0]} + ${who.length - 1} more` : who.join(' & ');
      const sign = nameSign(`🏠 ${text}`);
      const p = doorstep(house, 'door');
      sign.position.set(p.x, 4.6, p.z);
      this.signs.set(houseId, sign);
      this.group.add(sign);
    }
  }

  update(time: number, camera: THREE.Vector3, real: boolean): void {
    this.room.setReal(real);
    this.room.update(time);
    this.highlight.update(time);
    for (const s of this.signs.values()) s.visible = s.position.distanceTo(camera) < SIGN_NEAR;
  }
}

/** How far a spot is from the edge of a placed thing (0 inside it). */
function fromEdge(p: PlacedItem, at: { x: number; z: number }): number {
  const r = footprint(p);
  return Math.hypot(
    Math.max(r.minX - at.x, 0, at.x - r.maxX),
    Math.max(r.minZ - at.z, 0, at.z - r.maxZ),
  );
}

const money = (n: number) => `$${n.toLocaleString('en-US')}`;

function nameSign(text: string): THREE.Sprite {
  const map = canvasTexture(512, 96, (c, w, h) => {
    c.font = `900 42px ${FONT}`;
    const tw = Math.min(w - 16, c.measureText(text).width + 44);
    c.beginPath();
    c.roundRect((w - tw) / 2, 8, tw, h - 16, 30);
    c.fillStyle = 'rgba(42, 24, 56, 0.88)';
    c.fill();
    c.lineWidth = 5;
    c.strokeStyle = PALETTE.gold;
    c.stroke();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.cream;
    c.fillText(text, w / 2, h / 2 + 2, w - 40);
  });
  const sprite = new THREE.Sprite(
    noOutline(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false })),
  );
  sprite.scale.set(3.4, 0.64, 1);
  return sprite;
}
