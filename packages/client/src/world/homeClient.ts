/**
 * Players' homes, on your screen: the doors you can walk up to in town, the home you're in
 * (its room, its walls and furniture to walk round), and decorating your own (B): pick things
 * up and put them down in front of you, on a grid. The server has the last word on all of it.
 */
import {
  BAY_REACH,
  CAR_MODELS,
  GARAGE_REACH,
  HOMES_FROM,
  HOME_BAYS,
  HOME_DOOR,
  HOME_GARAGE_DOOR,
  HOME_REACH,
  HOUSES,
  USE_REACH,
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
  type HomeListing,
  type HomeView,
  type PlacedItem,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { sound } from '../audio/sound';
import { reachInBox } from '../engine/orbitCamera';
import type { Input } from '../engine/input';
import type { Connection } from '../net/connection';
import type { PlayerController } from '../player/playerController';
import { FONT, PALETTE, canvasTexture, noOutline } from '../style/toon';
import { DecoratePanel, HousePanel, WardrobePanel, addressOf } from '../ui/homePanels';
import { Ghost, HOME_BOXES, HomeRoom } from './homeRoom';
import { seatInteractions, type InteractionPoint } from './interactions';

export interface HomeHost {
  me(): string | null;
  cash(): number;
  player: PlayerController;
  /** Which way the camera's turned. */
  yaw(): number;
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
/** How close to a thing's edge you can pick it up from. */
const PICK_REACH = 1.6;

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
  private readonly ghost = new Ghost();
  private decorating = false;
  private held: Held | null = null;
  /** Just bought: put it in your hands once it's yours. */
  private wanted: FurnitureId | null = null;
  private readonly house: HousePanel;
  private readonly shelf: DecoratePanel;
  private readonly wardrobe: WardrobePanel;

  constructor(
    ui: HTMLElement,
    screen: THREE.Material,
    private readonly host: HomeHost,
  ) {
    this.room = new HomeRoom(screen);
    this.group.add(this.room.group, this.ghost.group);
    this.ghost.show(null);
    const { send } = host;
    this.house = new HousePanel(ui, {
      buy: (houseId) => send({ type: 'homeBuy', houseId }),
      visit: (ownerId) => send({ type: 'homeEnter', ownerId, by: 'door' }),
    });
    this.shelf = new DecoratePanel(ui, {
      buy: (item) => {
        this.wanted = item;
        send({ type: 'homeItem', op: 'buy', item });
        this.unfocus();
      },
      sell: (item) => {
        if (this.held?.item === item) this.hold(null);
        send({ type: 'homeItem', op: 'sell', item });
        this.unfocus();
      },
      place: (item) => {
        this.hold({ item, turn: 0, from: -1 });
        this.unfocus();
      },
      style: (change) => send({ type: 'homeStyle', ...change }),
      lock: (locked) => send({ type: 'homeLock', locked }),
    });
    this.wardrobe = new WardrobePanel(ui, (op, slot) => {
      send({ type: 'homeOutfit', op, slot });
      this.unfocus();
    });
  }

  /** Let the keys go back to walking, not to pressing the button again. */
  private unfocus(): void {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  // ---------------------------------------------------------------- what the server says

  listen(conn: Connection): void {
    conn.on('myHome', (m) => {
      const before = this.mine;
      this.mine = m.home;
      if (m.home) {
        this.shelf.update(m.home);
        this.wardrobe.update(m.home);
        const { wanted } = this;
        if (wanted && putAway(m.home, wanted) > 0) {
          this.wanted = null;
          sound.play('register');
          if (this.decorating) this.hold({ item: wanted, turn: 0, from: -1 });
        }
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
    conn.on('error', () => (this.wanted = null));
  }

  private setView(view: HomeView): void {
    this.view = view;
    this.area = homeArea(view);
    this.room.show(view, this.held?.from);
  }

  /** Not in a home any more (you walked out, or were whisked off). */
  private away(): void {
    this.stopDecorating();
    this.wardrobe.close();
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
      } else if (!this.host.onShift()) {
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

  /** Pulled up in your own car by your garage: put it away. */
  parkPoint(car: { x: number; z: number } | null): InteractionPoint | undefined {
    const house = car && this.mine && houseById(this.mine.houseId);
    if (!house) return undefined;
    const { x, z } = house.garage.door;
    if (Math.hypot(x - car.x, z - car.z) > GARAGE_REACH) return undefined;
    return {
      id: 'park',
      x,
      z,
      radius: GARAGE_REACH,
      label: 'put your car in the garage',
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
    if (!this.own) return points;
    for (const u of homeUses(view))
      points.push({
        ...u,
        radius: USE_REACH - 0.2,
        kind: 'home',
        level: 0,
        id: u.use,
        label: u.use === 'sleep' ? 'sleep' : 'open your wardrobe',
        detail:
          u.use === 'sleep' ? 'Clears your head and heals you up' : 'Keep outfits, and change',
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
    else if (id.startsWith('car-')) host.send({ type: 'homeDrive', carId: id.slice(4) });
  }

  /** A panel's open: it closes on Esc, or when you walk off. Returns whether one is. */
  panelFrame(near: InteractionPoint | undefined, input: Input): boolean {
    const { house, wardrobe } = this;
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
  frame(input: Input): { busy: boolean; prompt?: InteractionPoint | undefined } {
    const { view, host } = this;
    if (!view) return { busy: false };
    // Whisked off to town by something else (a paintball match starting).
    if (host.player.x < HOMES_FROM) {
      const { x, z, rotY } = host.player;
      this.away();
      host.moved({ x, z, rotY }, null);
      return { busy: false };
    }
    if (!this.own || !this.mine) return { busy: false };
    if (input.wasPressed('KeyB')) {
      if (this.decorating) this.stopDecorating();
      else if (!host.player.seated) {
        this.decorating = true;
        this.wardrobe.close();
        this.shelf.show(this.mine, host.cash());
      }
    }
    if (this.decorating && !this.shelf.open) this.stopDecorating(); // closed with its ✕
    if (!this.decorating) return { busy: false };
    const say = (id: string, label: string, detail: string): InteractionPoint => ({
      id,
      label,
      detail,
      x: 0,
      z: 0,
      radius: 0,
      kind: 'home',
      level: 0,
    });
    const { held } = this;
    if (held) {
      if (input.wasPressed('KeyR')) held.turn = (held.turn + 1) % 4;
      const spot = this.inFront(held);
      const rest = view.items.filter((_, i) => i !== held.from);
      const no = this.onMe(spot) ? 'You’re standing there' : cantPlace(spot, rest);
      this.ghost.show(spot, view.slot, !no);
      const { name } = furniture(held.item);
      if (input.wasPressed('KeyE')) {
        if (no) host.toast(no);
        else {
          sound.play('knock');
          this.arrange([...rest, spot]);
          this.held = null;
          this.ghost.show(null);
        }
      } else if (input.wasPressed('KeyX')) {
        if (held.from >= 0) this.arrange(rest);
        this.held = null;
        this.ghost.show(null);
      } else if (input.wasPressed('Escape')) this.hold(null);
      return {
        busy: true,
        prompt: say(
          `put-${no ?? ''}`,
          no ?? `put the ${name.toLowerCase()} here`,
          'R turn · X put away',
        ),
      };
    }
    const i = this.nearestItem(view);
    const item = view.items[i];
    if (item && input.wasPressed('KeyE')) {
      sound.play('click');
      this.hold({ item: item.item, turn: item.turn, from: i });
    } else if (input.wasPressed('Escape')) this.stopDecorating();
    return {
      busy: true,
      prompt: item
        ? say(
            `pick-${i}`,
            `pick up the ${furniture(item.item).name.toLowerCase()}`,
            'B when you’re done',
          )
        : undefined,
    };
  }

  private stopDecorating(): void {
    this.decorating = false;
    this.wanted = null;
    this.hold(null);
    this.shelf.close();
  }

  private hold(held: Held | null): void {
    this.held = held;
    if (!held) this.ghost.show(null);
    if (this.view) this.room.show(this.view, held?.from);
  }

  /** Put the room this way: shown at once, and the server says if it's allowed. */
  private arrange(items: PlacedItem[]): void {
    if (!this.view) return;
    this.setView({ ...this.view, items });
    this.room.show(this.view, -1);
    this.host.changed(this.area!);
    this.host.send({ type: 'homeArrange', items });
  }

  /** You, in the room. */
  private at(): { x: number; z: number } {
    const o = homeOrigin(this.view!.slot);
    return { x: this.host.player.x - o.x, z: this.host.player.z - o.z };
  }

  /** Where what you're holding would go: a step in front of you, the way the camera looks. */
  private inFront(held: Held): PlacedItem {
    const me = this.at();
    const yaw = this.host.yaw();
    const f = furniture(held.item);
    const out = 0.9 + Math.max(f.w, f.d) / 2;
    return snapToRoom({
      item: held.item,
      x: me.x - Math.sin(yaw) * out,
      z: me.z - Math.cos(yaw) * out,
      turn: held.turn,
    });
  }

  private onMe(p: PlacedItem): boolean {
    if (furniture(p.item).flat) return false;
    return fromEdge(p, this.at()) < 0.45;
  }

  /** The thing you're beside (a rug only if there's nothing else), or -1. */
  private nearestItem(view: HomeView): number {
    const me = this.at();
    let best = -1;
    let bestD = PICK_REACH;
    view.items.forEach((p, i) => {
      const d = fromEdge(p, me) + (furniture(p.item).flat ? 1.2 : 0);
      if (d < bestD) [best, bestD] = [i, d];
    });
    return best;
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
