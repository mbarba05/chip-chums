/**
 * The panels for houses: the board at a house's front door (buy it, or visit whoever lives
 * there), the decorating shelf at home (B), and the wardrobe. The server checks every purchase.
 */
import {
  CAR_MODELS,
  DISHES,
  FRIDGE,
  JUST_RIGHT,
  READY,
  cookedAt,
  FURNITURE_IDS,
  HOME_FLOORS,
  HOME_WALLS,
  MAX_OF_ONE,
  OUTFIT_SLOTS,
  REDECORATE_PRICE,
  TV_OFF,
  TV_START,
  furniture,
  houseById,
  housePrice,
  mailboxFor,
  putAway,
  resale,
  tradeIn,
  type Cooked,
  type Dish,
  type OwnedCar,
  type FurnitureId,
  type Home,
  type HomeFloor,
  type HomeListing,
  type HomeWall,
} from '@chip-chums/shared';
import { h } from './dom';
import { sobering } from './foodPanel';
import { sellButton } from './sellButton';

const money = (n: number) => `$${n.toLocaleString('en-US')}`;

/** A house's address ("12 Maple Lane"). */
export const addressOf = (houseId: string): string => mailboxFor(houseId)?.address ?? 'this house';

/** A side panel with a title, a cash line and a close button. */
abstract class SidePanel {
  readonly el: HTMLElement;
  protected readonly title = h('h2', {});
  protected readonly body = h('div', { className: 'home-body' });
  protected cash = 0;

  constructor(parent: HTMLElement, className: string) {
    this.el = h(
      'div',
      { className: `panel cashier ${className}`, hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        this.title,
        h('button', { className: 'btn small', onclick: () => this.close() }, '✕'),
      ),
      this.body,
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  close(): void {
    this.el.hidden = true;
  }

  setCash(cash: number): void {
    if (cash === this.cash) return;
    this.cash = cash;
    if (this.open) this.render();
  }

  protected cashLine(): HTMLElement {
    return h(
      'div',
      { className: 'bar-cash' },
      h('span', { className: 'cash' }, `💵 ${this.cash.toLocaleString('en-US')}`),
    );
  }

  protected abstract render(): void;
}

export interface Door {
  houseId: string;
  mine: Home | null;
  /** Who else in the lobby lives here. */
  others: HomeListing[];
}

export class HousePanel extends SidePanel {
  private door: Door | null = null;

  constructor(
    parent: HTMLElement,
    private readonly host: { buy(houseId: string): void; visit(ownerId: string): void },
  ) {
    super(parent, 'house-panel');
  }

  get houseId(): string | null {
    return this.open ? (this.door?.houseId ?? null) : null;
  }

  show(door: Door, cash: number): void {
    this.door = door;
    this.cash = cash;
    this.el.hidden = false;
    this.render();
  }

  protected render(): void {
    const { door } = this;
    const house = door && houseById(door.houseId);
    if (!door || !house) return;
    this.title.textContent = `🏠 ${addressOf(house.id)}`;
    const price = housePrice(house);
    const old = door.mine && houseById(door.mine.houseId);
    const due = price - (old ? tradeIn(old) : 0);
    const parts: Array<Node | false> = [
      ...door.others.map((o) =>
        h(
          'div',
          { className: 'home-row' },
          h('span', {}, `${o.ownerName} lives here`),
          h(
            'button',
            {
              className: 'btn small',
              disabled: o.locked,
              onclick: () => this.host.visit(o.ownerId),
            },
            o.locked ? '🔒 Locked' : 'Visit',
          ),
        ),
      ),
      h(
        'div',
        { className: 'cashier-speech' },
        old
          ? 'Fancy a move? Your furniture comes with you.'
          : 'A place of your own: a room to furnish and a garage for your cars. Bed, wardrobe and lamp included!',
      ),
      this.cashLine(),
      h('div', { className: 'home-row' }, h('span', {}, 'This house'), h('b', {}, money(price))),
      ...(old
        ? [
            h(
              'div',
              { className: 'home-row' },
              h('span', {}, `Trade in ${addressOf(old.id)}`),
              h('b', {}, `−${money(tradeIn(old))}`),
            ),
          ]
        : []),
      this.cash < due &&
        h('div', { className: 'home-short' }, `You need ${money(due - this.cash)} more cash`),
      h(
        'button',
        {
          className: 'btn',
          disabled: this.cash < due,
          onclick: () => this.host.buy(house.id),
        },
        due < 0
          ? `Move here and get ${money(-due)} back`
          : `${old ? 'Move here' : 'Buy it'} for ${money(due)}`,
      ),
      h(
        'p',
        { className: 'cashier-note' },
        'Friends can live at the same address: each of you gets your own home inside · play money only',
      ),
    ];
    this.body.replaceChildren(...parts.filter((p) => p !== false));
  }
}

const FLOOR_LOOKS: Record<HomeFloor, { name: string; color: string }> = {
  oak: { name: 'Oak boards', color: '#c4905a' },
  walnut: { name: 'Walnut boards', color: '#7a4c30' },
  tile: {
    name: 'Tiles',
    color: 'repeating-conic-gradient(#e9e4da 0 25%, #8fa6a8 0 50%) 50% / 16px 16px',
  },
  'carpet-red': { name: 'Red carpet', color: '#a8424c' },
  'carpet-blue': { name: 'Blue carpet', color: '#4a679c' },
};

export interface RoomChange {
  wall?: HomeWall;
  floor?: HomeFloor;
}

export class DecoratePanel extends SidePanel {
  private home: Home | null = null;
  /** Wallpaper and floor being looked at, not bought. */
  private trial: RoomChange = {};
  private tab: 'furniture' | 'room' = 'furniture';

  constructor(
    parent: HTMLElement,
    private readonly host: {
      /** What a piece looks like (a picture's address), if there's one. */
      picture(item: FurnitureId): string | undefined;
      /** How many Chip Cups or ring toss plushes you've won (one each for your home). */
      won(what: 'cupsWon' | 'plushWon'): number;
      sell(item: FurnitureId): void;
      /** Take one in hand: one you have put away, or to try before buying it. */
      place(item: FurnitureId): void;
      /** See the room with this on the walls and floor (nothing's bought yet). */
      preview(change: RoomChange): void;
      style(change: RoomChange): void;
      lock(locked: boolean): void;
    },
  ) {
    super(parent, 'decorate-panel');
    this.title.textContent = '🛋️ Catalogue';
  }

  show(home: Home, cash: number): void {
    this.cash = cash;
    this.el.hidden = false;
    this.update(home);
  }

  update(home: Home): void {
    this.home = home;
    if (this.open) this.look(this.trial);
  }

  override close(): void {
    super.close();
    this.look({});
  }

  /** Look at the room this way (what it has already doesn't count as a change). */
  private look(change: RoomChange): void {
    const { wall, floor } = change;
    this.trial = {
      ...(wall && wall !== this.home?.wall ? { wall } : {}),
      ...(floor && floor !== this.home?.floor ? { floor } : {}),
    };
    this.host.preview(this.trial);
    if (this.open) this.render();
  }

  protected render(): void {
    const { home } = this;
    if (!home) return;
    const tab = (id: DecoratePanel['tab'], text: string) =>
      h(
        'button',
        {
          className: `shop-tab${this.tab === id ? ' picked' : ''}`,
          onclick: () => {
            this.tab = id;
            this.render();
          },
        },
        text,
      );
    const scrolled = this.body.querySelector('.home-list')?.scrollTop ?? 0;
    this.body.replaceChildren(
      this.cashLine(),
      h(
        'div',
        { className: 'shop-tabs' },
        tab('furniture', 'Furniture'),
        tab('room', 'Walls & floor'),
      ),
      this.tab === 'furniture' ? this.shelf(home) : this.room(home),
      h(
        'p',
        { className: 'cashier-note' },
        this.tab === 'furniture'
          ? 'Try anything in the room first: you only pay when you put it down · sells back at half price'
          : `Pick one to see it in the room · ${money(REDECORATE_PRICE)} each to keep`,
      ),
    );
    const list = this.body.querySelector('.home-list');
    if (list) list.scrollTop = scrolled;
  }

  private shelf(home: Home): HTMLElement {
    return h(
      'div',
      { className: 'home-list' },
      ...FURNITURE_IDS.map((id) => {
        const f = furniture(id);
        const spare = putAway(home, id);
        const have = home.owned[id] ?? 0;
        const picture = this.host.picture(id);
        // One for each won.
        const toWin = !!f.won && have >= this.host.won(f.won);
        return h(
          'div',
          { className: 'home-item' },
          picture
            ? h('img', { className: 'home-picture', src: picture, alt: '' })
            : h('span', { className: 'shop-icon' }, f.icon),
          h(
            'div',
            { className: 'home-item-name' },
            h('strong', {}, f.name),
            h(
              'small',
              {},
              have
                ? `${have - spare} in the room · ${spare} put away`
                : toWin
                  ? f.won === 'cupsWon'
                    ? 'Win the Chip Cup at the speedway to get one'
                    : 'Ring the gold bottle on the pier to get one'
                  : f.won
                    ? 'You won this!'
                    : 'You don’t have one',
            ),
          ),
          spare > 0 &&
            !f.won &&
            h(
              'button',
              {
                className: 'btn small',
                title: `Sell one for ${money(resale(id))}`,
                onclick: () => this.host.sell(id),
              },
              `Sell ${money(resale(id))}`,
            ),
          spare > 0
            ? h('button', { className: 'btn small', onclick: () => this.host.place(id) }, 'Place')
            : h(
                'button',
                {
                  className: 'btn small',
                  disabled: have >= MAX_OF_ONE || toWin,
                  title: f.won
                    ? 'One for each Chip Cup you win'
                    : 'See it in the room before you buy it',
                  onclick: () => this.host.place(id),
                },
                f.won ? (toWin ? 'Win it' : 'Place') : `Try it · ${money(f.price)}`,
              ),
        );
      }),
    );
  }

  private room(home: Home): HTMLElement {
    const wallNow = this.trial.wall ?? home.wall;
    const floorNow = this.trial.floor ?? home.floor;
    const due = Object.keys(this.trial).length * REDECORATE_PRICE;
    return h(
      'div',
      { className: 'home-list' },
      h('strong', {}, 'Wallpaper'),
      h(
        'div',
        { className: 'home-swatches' },
        ...HOME_WALLS.map((wall) =>
          h('button', {
            className: `shop-swatch${wall === wallNow ? ' picked' : ''}`,
            style: `background:${wall}`,
            title: wall === home.wall ? 'What you have now' : 'See this wallpaper',
            onclick: () => this.look({ ...this.trial, wall }),
          }),
        ),
      ),
      h('strong', {}, 'Floor'),
      h(
        'div',
        { className: 'home-swatches' },
        ...HOME_FLOORS.map((floor) =>
          h('button', {
            className: `shop-swatch${floor === floorNow ? ' picked' : ''}`,
            style: `background:${FLOOR_LOOKS[floor].color}`,
            title: FLOOR_LOOKS[floor].name,
            onclick: () => this.look({ ...this.trial, floor }),
          }),
        ),
      ),
      due > 0 &&
        h(
          'div',
          { className: 'home-row' },
          h(
            'span',
            {},
            this.cash < due ? `You need ${money(due - this.cash)} more cash` : 'Like it?',
          ),
          h('button', { className: 'btn small', onclick: () => this.look({}) }, 'Put it back'),
          h(
            'button',
            {
              className: 'btn small',
              disabled: this.cash < due,
              onclick: () => this.host.style(this.trial),
            },
            `Buy · ${money(due)}`,
          ),
        ),
      h('strong', {}, 'Visitors'),
      h(
        'div',
        { className: 'home-row' },
        h('span', {}, home.locked ? 'Only you can come in' : 'Anyone in your lobby can come in'),
        h(
          'button',
          { className: 'btn small', onclick: () => this.host.lock(!home.locked) },
          home.locked ? '🔓 Unlock' : '🔒 Lock',
        ),
      ),
    );
  }
}

export class WardrobePanel extends SidePanel {
  private home: Home | null = null;

  constructor(
    parent: HTMLElement,
    private readonly outfit: (op: 'save' | 'wear' | 'forget', slot: number) => void,
  ) {
    super(parent, 'wardrobe-panel');
    this.title.textContent = '👕 Wardrobe';
  }

  show(home: Home): void {
    this.el.hidden = false;
    this.update(home);
  }

  update(home: Home): void {
    this.home = home;
    if (this.open) this.render();
  }

  protected render(): void {
    const { home } = this;
    if (!home) return;
    this.body.replaceChildren(
      h('div', { className: 'cashier-speech' }, 'Keep an outfit here and change into it for free.'),
      ...Array.from({ length: OUTFIT_SLOTS }, (_, i) => {
        const o = home.outfits[i];
        const colors = o
          ? [o.outfit, o.hat && o.hatColor, o.eyewear && o.eyewearColor].filter((c) => !!c)
          : [];
        const extras = o ? [o.top, o.hat, o.eyewear].filter((x) => x && x !== 'none') : [];
        return h(
          'div',
          { className: 'home-row' },
          h(
            'span',
            { className: 'home-outfit' },
            ...colors.map((c) => h('span', { className: 'shop-swatch', style: `background:${c}` })),
            o ? extras.join(' · ') || 'Plain' : `Empty hanger ${i + 1}`,
          ),
          !o &&
            h(
              'button',
              { className: 'btn small', onclick: () => this.outfit('save', i) },
              'Keep what I have on',
            ),
          o &&
            h(
              'button',
              { className: 'btn small', onclick: () => this.outfit('forget', i) },
              'Clear',
            ),
          o &&
            h('button', { className: 'btn small', onclick: () => this.outfit('wear', i) }, 'Wear'),
        );
      }),
    );
  }
}

/** The TV's remote: what's on each channel, and the off button. Everyone in the home sees the change. */
export class RemotePanel extends SidePanel {
  private channel = TV_OFF;

  constructor(
    parent: HTMLElement,
    private readonly channels: () => ReadonlyArray<{ name: string; now: string }>,
    private readonly tune: (channel: number) => void,
  ) {
    super(parent, 'remote-panel');
    this.title.textContent = '📺 TV remote';
  }

  show(channel: number): void {
    this.el.hidden = false;
    this.channel = channel;
    this.render();
  }

  /** Someone changed the channel (you, or a friend here). */
  update(channel: number): void {
    if (channel === this.channel) return;
    this.channel = channel;
    if (this.open) this.render();
  }

  protected render(): void {
    const list = this.channels();
    const step = (by: number) =>
      this.tune(
        this.channel === TV_OFF
          ? by > 0
            ? 0
            : list.length - 1
          : (this.channel + by + list.length) % list.length,
      );
    const button = (label: string, onclick: () => void) =>
      h('button', { className: 'btn small', onclick }, label);
    this.body.replaceChildren(
      h(
        'div',
        { className: 'home-row' },
        button('◀ Channel', () => step(-1)),
        button('Channel ▶', () => step(1)),
        this.channel === TV_OFF
          ? button('⏻ Turn on', () => this.tune(TV_START))
          : button('⏻ Turn off', () => this.tune(TV_OFF)),
      ),
      h(
        'div',
        { className: 'home-list' },
        ...list.map(({ name, now }, i) =>
          h(
            'button',
            {
              className: `remote-channel${i === this.channel ? ' on' : ''}`,
              onclick: () => this.tune(i),
            },
            h('b', {}, `${i + 1}`),
            h('span', {}, name, h('small', {}, now)),
          ),
        ),
      ),
    );
  }
}

/** What's in the fridge: free, one thing at a time. */
export class FridgePanel extends SidePanel {
  constructor(
    parent: HTMLElement,
    private readonly take: (item: string) => void,
  ) {
    super(parent, 'fridge-panel');
    this.title.textContent = '🧊 Fridge';
  }

  show(): void {
    this.el.hidden = false;
    this.render();
  }

  protected render(): void {
    this.body.replaceChildren(
      h('div', { className: 'cashier-speech' }, 'Help yourself!'),
      ...FRIDGE.menu.map((i) =>
        h(
          'button',
          { className: 'bar-item', onclick: () => this.take(i.id) },
          h('span', { className: 'bar-emoji' }, i.icon),
          h('span', { className: 'bar-name' }, i.name, h('small', {}, sobering(i.sober))),
        ),
      ),
    );
  }
}

/** Cooking: pick a dish, then take it off the heat while it's in the green (gold is perfect). */
export class KitchenPanel extends SidePanel {
  private cooking: { dish: Dish; since: number } | null = null;
  private readonly needle = h('i', {});
  private readonly state = h('div', { className: 'cashier-speech' });

  constructor(
    parent: HTMLElement,
    private readonly started: () => void,
    private readonly done: (dish: Dish, how: Cooked) => void,
  ) {
    super(parent, 'kitchen-panel');
    this.title.textContent = '🍳 Kitchen';
  }

  show(cash: number): void {
    this.el.hidden = false;
    this.cash = cash;
    this.cooking = null;
    this.render();
  }

  override close(): void {
    super.close();
    this.cooking = null;
  }

  private get share(): number {
    const { cooking } = this;
    return cooking ? (performance.now() - cooking.since) / 1000 / cooking.dish.seconds : 0;
  }

  /** Off the heat, if it's cooked at all. */
  private takeOff(): void {
    const { cooking } = this;
    const how = cookedAt(this.share);
    if (cooking && how) this.done(cooking.dish, how);
  }

  /** Every frame while it's open; `off`: E was pressed. */
  frame(off: boolean): void {
    if (!this.cooking) return;
    const { share } = this;
    this.needle.style.left = `${Math.min(1, share) * 100}%`;
    const how = cookedAt(share);
    const text =
      how === null
        ? 'Not yet…'
        : how === 'burnt'
          ? 'It’s burning!'
          : how === 'best'
            ? 'NOW! Press E!'
            : 'Ready: press E';
    if (this.state.textContent !== text) this.state.textContent = text;
    if (off || share >= 1) this.takeOff();
  }

  protected render(): void {
    // (The cash changing doesn't start the picture over halfway through a dish.)
    if (this.cooking) return;
    this.body.replaceChildren(
      this.cashLine(),
      ...DISHES.map((dish) =>
        h(
          'button',
          {
            className: 'bar-item',
            disabled: this.cash < dish.cost,
            onclick: () => this.cook(dish),
          },
          h('span', { className: 'bar-emoji' }, dish.icon),
          h('span', { className: 'bar-name' }, dish.name, h('small', {}, sobering(dish.sober))),
          h('span', { className: 'cash' }, money(dish.cost)),
        ),
      ),
      h('p', { className: 'cashier-note' }, 'You pay for the ingredients when it’s done'),
    );
  }

  private cook(dish: Dish): void {
    this.cooking = { dish, since: performance.now() };
    this.started();
    const zone = (className: string, { from, to }: { from: number; to: number }) =>
      h('b', { className, style: `left:${from * 100}%;width:${(to - from) * 100}%` });
    this.body.replaceChildren(
      h('div', { className: 'cook-pan' }, dish.icon),
      h(
        'div',
        { className: 'cook-gauge' },
        zone('ready', READY),
        zone('best', JUST_RIGHT),
        this.needle,
      ),
      this.state,
      h('button', { className: 'btn', onclick: () => this.takeOff() }, 'Take it off the heat (E)'),
    );
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }
}

/** The garage's workbench: sell the cars standing in it. */
export class GaragePanel extends SidePanel {
  private cars: readonly OwnedCar[] = [];

  constructor(
    parent: HTMLElement,
    private readonly sell: (carId: string) => void,
  ) {
    super(parent, 'garage-panel');
    this.title.textContent = '🔧 Sell a car';
  }

  show(cars: readonly OwnedCar[], cash: number): void {
    this.el.hidden = false;
    this.cars = cars;
    this.cash = cash;
    this.render();
  }

  update(cars: readonly OwnedCar[]): void {
    if (JSON.stringify(cars) === JSON.stringify(this.cars)) return;
    this.cars = cars;
    if (this.open) this.render();
  }

  protected render(): void {
    this.body.replaceChildren(
      this.cashLine(),
      ...this.cars.map((c) =>
        h(
          'div',
          { className: 'carshop-owned' },
          h('span', { className: 'shop-swatch', style: `background:${c.color}` }),
          h('span', {}, CAR_MODELS[c.model].name, c.stolen && h('small', {}, ' (stolen)')),
          sellButton(c, this.sell),
        ),
      ),
      h(
        'p',
        { className: 'cashier-note' },
        this.cars.length
          ? 'Half price for one you bought · a stolen one only gets back what its plates cost'
          : 'No cars in here right now',
      ),
    );
  }
}
