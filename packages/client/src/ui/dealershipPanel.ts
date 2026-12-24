/**
 * Chip Motors, the car dealership: pick a model and a color and pay in cash,
 * or choose which of your cars waits outside for you. The server checks
 * you're at the showroom and can pay.
 */
import {
  CAR_MODELS,
  CAR_MODEL_IDS,
  MAX_GARAGE,
  type SaleModelId,
  type Garage,
} from '@chip-chums/shared';
import { h } from './dom';
import { sellButton } from './sellButton';

/** What Honest Hal has to say when you walk up, by how many cars of yours he can see. */
export function greeting(name: string, garage: Garage): string {
  const n = garage.cars.length;
  if (n >= MAX_GARAGE) return `${name}! Where do you put them all? Sell me one, I'll make room.`;
  if (garage.cars.some((c) => c.stolen))
    return `Welcome back, ${name}. Nice plates. I didn't see a thing.`;
  if (n > 0)
    return `${name}! Back for another? How's that ${CAR_MODELS[garage.cars[0]!.model].name} treating you?`;
  return `Welcome to Chip Motors, ${name}! Honest Hal's the name. What'll we put you in today?`;
}

/** Press him on a car and he'll tell you about it. */
const PITCHES: Record<SaleModelId, string> = {
  bubble: 'The Bubble! Turns on a dime and parks in a teacup. Great first car.',
  sedan: 'The Cruiser. Sensible, comfy, quick enough. My mother drives one. Fast.',
  pickup: 'The Hauler, big as a barn. Not the quickest, but nobody cuts you up.',
  roadster:
    'Oh, the Roadster. Fastest thing I sell. Take it round the speedway and send me a postcard.',
};

/** Small talk: one after another, round and round. */
const CHAT = [
  'Honest? It’s on the sign, isn’t it?',
  'Bored of a car? I buy them back for half. I never said I was generous.',
  'If a car… falls into your lap, the folks next door at Chip Customs do plates. You didn’t hear it from me.',
  'Take her down Oak Street to the speedway. Mud Run eats Bubbles for breakfast.',
  'Hold Shift for a boost. I’m supposed to say “responsibly”.',
  'That one on the roof? Drove up there himself. We don’t talk about it.',
  'Buy a house and your cars get their own garage. Everybody’s happy.',
];

const TOP_SPEED = Math.max(...CAR_MODEL_IDS.map((id) => CAR_MODELS[id].maxSpeed));

export class DealershipPanel {
  readonly el: HTMLElement;
  private readonly cashLine = h('div', { className: 'bar-cash' });
  private readonly list = h('div', { className: 'carshop-list' });
  private readonly garageEl = h('div', { className: 'carshop-garage' });
  /** The paint picked for each model. */
  private readonly paint = new Map<SaleModelId, string>(
    CAR_MODEL_IDS.map((id) => [id, CAR_MODELS[id].colors[0]!]),
  );
  private readonly speech = h('div', { className: 'cashier-speech' });
  /** Which bit of small talk is next. */
  private chatter = 0;
  /** Called when he sells you a car. */
  onSold: () => void = () => {};
  private cash = 0;
  private garage: Garage = { cars: [], active: null };

  constructor(
    parent: HTMLElement,
    private readonly buy: (model: SaleModelId, color: string) => void,
    private readonly use: (carId: string) => void,
    private readonly sell: (carId: string) => void,
    private readonly onClose: () => void,
  ) {
    this.el = h(
      'div',
      { className: 'panel cashier carshop', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        h('h2', {}, '🚗 Chip Motors'),
        h('button', { className: 'btn small', onclick: () => this.close() }, '✕'),
      ),
      this.speech,
      h(
        'button',
        {
          className: 'btn small carshop-chat',
          onclick: () => this.say(CHAT[this.chatter++ % CHAT.length]!),
        },
        '💬 Chat with Hal',
      ),
      this.cashLine,
      this.list,
      this.garageEl,
      h(
        'p',
        { className: 'cashier-note' },
        'Your car waits outside whenever you visit · play money only',
      ),
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  private say(line: string): void {
    this.speech.textContent = `🦊 “${line}”`;
  }

  show(name: string, cash: number, garage: Garage): void {
    this.el.hidden = false;
    this.say(greeting(name, garage));
    this.update(cash, garage);
  }

  update(cash: number, garage: Garage = this.garage): void {
    const had = new Set(this.garage.cars.map((c) => c.id));
    const sold = this.open && garage !== this.garage && garage.cars.find((c) => !had.has(c.id));
    const bought = this.open && garage.cars.length < this.garage.cars.length;
    this.cash = cash;
    this.garage = garage;
    if (sold) {
      this.say(`Sold! One ${CAR_MODELS[sold.model].name}, waiting outside. Mind the paint.`);
      this.onSold();
    } else if (bought) this.say('A pleasure. I’ll find it a good home. Probably.');
    if (this.open) this.render();
  }

  close(): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.onClose();
  }

  private render(): void {
    this.cashLine.replaceChildren(
      h('span', { className: 'cash' }, `💵 ${this.cash.toLocaleString('en-US')}`),
    );
    const full = this.garage.cars.length >= MAX_GARAGE;
    this.list.replaceChildren(
      ...CAR_MODEL_IDS.map((id) => {
        const m = CAR_MODELS[id];
        const picked = this.paint.get(id)!;
        const swatches = h(
          'div',
          { className: 'carshop-paints' },
          ...m.colors.map((c) =>
            h('button', {
              className: `shop-swatch${c === picked ? ' picked' : ''}`,
              style: `background:${c}`,
              title: 'Pick this paint',
              onclick: () => {
                this.paint.set(id, c);
                this.render();
              },
            }),
          ),
        );
        return h(
          'div',
          { className: 'carshop-car' },
          h(
            'div',
            { className: 'carshop-info' },
            h(
              'button',
              {
                className: 'carshop-name',
                title: 'Ask Hal about it',
                onclick: () => this.say(PITCHES[id]),
              },
              `${m.name} 💬`,
            ),
            h('small', {}, m.blurb),
            h(
              'div',
              { className: 'carshop-speed' },
              h('span', { style: `width:${(m.maxSpeed / TOP_SPEED) * 100}%` }),
            ),
          ),
          swatches,
          h(
            'button',
            {
              className: 'btn small',
              disabled: full || this.cash < m.price,
              onclick: () => this.buy(id, this.paint.get(id)!),
            },
            `$${m.price.toLocaleString('en-US')}`,
          ),
        );
      }),
    );
    this.garageEl.replaceChildren();
    if (!this.garage.cars.length) return;
    this.garageEl.append(
      h('h3', {}, `Your garage (${this.garage.cars.length}/${MAX_GARAGE})`),
      ...this.garage.cars.map((c) =>
        h(
          'div',
          { className: 'carshop-owned' },
          h('span', { className: 'shop-swatch', style: `background:${c.color}` }),
          h('span', {}, CAR_MODELS[c.model].name),
          c.id === this.garage.active
            ? h('span', { className: 'muted small' }, 'parked outside')
            : h(
                'button',
                { className: 'btn small', onclick: () => this.use(c.id) },
                'Bring it out',
              ),
          sellButton(c, this.sell),
        ),
      ),
    );
  }
}
