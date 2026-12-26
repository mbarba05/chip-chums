/**
 * Chip Customs: paint, rims, underglow and engine for the car you've driven in. Whatever you
 * pick goes on your car right away to look at (only you see it), and nothing's paid for till
 * you say so; closing it puts the car back how it was.
 */
import {
  CAR_MODELS,
  GLOWS,
  GLOW_IDS,
  PAINTS,
  REPAIR_PRICE,
  RIMS,
  RIM_IDS,
  TUNES,
  carWork,
  sameLook,
  tunePrice,
  tunedModel,
  type CarLook,
  type CarWork,
  type OwnedCar,
} from '@chip-chums/shared';
import { h } from './dom';

const money = (n: number) => (n ? `$${n.toLocaleString('en-US')}` : 'Free');
const RAINBOW = 'conic-gradient(#ff4f4f, #ffc23d, #4dff88, #3fa9ff, #a566ff, #ff4fa3, #ff4f4f)';
/** The quickest anything here goes, for the speed bar. */
const TOP_SPEED = tunedModel({ model: 'roadster', tune: 3 }).maxSpeed;

export class ModShopPanel {
  readonly el: HTMLElement;
  private readonly speech = h('div', { className: 'cashier-speech' });
  private readonly body = h('div', { className: 'modshop-body' });
  private readonly foot = h('div', { className: 'modshop-foot' });
  private car: OwnedCar | null = null;
  private work: CarWork = {};
  private cash = 0;
  /** Asked for the work, and waiting to hear it's done. */
  private asked = false;
  /** The mechanic waves you in, and cheers when it's done. */
  onOpen: () => void = () => {};
  onDone: () => void = () => {};

  constructor(
    parent: HTMLElement,
    private readonly tryOn: (look: CarLook | null) => void,
    private readonly buy: (work: CarWork) => void,
    private readonly onClose: () => void,
  ) {
    this.el = h(
      'div',
      { className: 'panel cashier carshop modshop', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        h('h2', {}, '🔧 Chip Customs'),
        h('button', { className: 'btn small', onclick: () => this.close() }, '✕'),
      ),
      this.speech,
      this.body,
      this.foot,
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  private say(line: string): void {
    this.speech.textContent = `🦝 “${line}”`;
  }

  /** It's been in the wars. */
  private bashed = false;

  /** Its dents are out. */
  mended(): void {
    if (!this.open || !this.bashed) return;
    this.bashed = false;
    delete this.work.fix;
    if (this.asked) {
      this.asked = false;
      this.say('There. Like it never happened. Mind the lamp posts.');
      this.onDone();
    }
    this.render();
  }

  show(car: OwnedCar, cash: number, bashed = false): void {
    this.bashed = bashed;
    this.car = car;
    this.cash = cash;
    this.work = {};
    this.asked = false;
    this.el.hidden = false;
    this.say(
      bashed
        ? 'Ouch. What did you hit? No, don’t tell me. I can hammer that out.'
        : car.tune === 3
          ? 'Back again? There’s no more engine to give her. Paint, though…'
          : `Nice ${CAR_MODELS[car.model].name}. Try anything you like. Looking’s free.`,
    );
    this.onOpen();
    this.render();
  }

  /** Your cash or your cars changed. */
  update(cash: number, cars?: readonly OwnedCar[]): void {
    this.cash = cash;
    if (!this.open || !this.car) return;
    const now = cars?.find((c) => c.id === this.car!.id);
    if (now && !sameLook(now, this.car)) {
      this.car = now;
      this.work = {};
      if (this.asked) {
        this.say('All done. Don’t touch the paint for an hour. Or do, I’m not your mother.');
        this.onDone();
      }
      this.asked = false;
    }
    this.render();
  }

  /** The shop said no. */
  refused(): void {
    if (!this.asked) return;
    this.asked = false;
    this.render();
  }

  close(): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.car = null;
    this.tryOn(null);
    this.onClose();
  }

  private pick(work: CarWork): void {
    this.work = { ...this.work, ...work };
    this.render();
  }

  private render(): void {
    const { car } = this;
    if (!car) return;
    const done = carWork(car, this.work) ?? { look: car, price: 0 };
    const { look, price } = done;
    const restyled = !sameLook(car, look);
    const changed = restyled || !!this.work.fix;
    this.tryOn(restyled ? look : null);

    const swatch = (
      background: string,
      name: string,
      cost: number,
      picked: boolean,
      work: CarWork,
    ) =>
      h('button', {
        className: `shop-swatch${picked ? ' picked' : ''}`,
        style: `background:${background}`,
        title: `${name} · ${money(cost)}`,
        ariaLabel: `${name}, ${money(cost)}`,
        onclick: () => this.pick(work),
      });
    const none = (picked: boolean, work: CarWork) =>
      h(
        'button',
        {
          className: `shop-swatch modshop-none${picked ? ' picked' : ''}`,
          title: 'None',
          ariaLabel: 'None',
          onclick: () => this.pick(work),
        },
        '✕',
      );
    /** What's on it now, by name, and what that adds to the bill. */
    const row = (title: string, name: string, cost: number, ...picks: HTMLElement[]) =>
      h(
        'section',
        { className: 'modshop-row' },
        h('h3', {}, title, h('small', {}, cost ? `${name} · ${money(cost)}` : name)),
        h('div', { className: 'modshop-picks' }, ...picks),
      );

    const paint = PAINTS.find((p) => p.color === look.color);
    const own = !PAINTS.some((p) => p.color.toLowerCase() === car.color.toLowerCase());
    const had = car.tune ?? 0;
    const tune = look.tune ?? 0;
    const speed = (l: CarLook) => tunedModel({ model: car.model, ...l }).maxSpeed;
    const { fix } = this.work;
    const dents = this.bashed
      ? [
          row(
            '🔨 Dents',
            'New paint gets them out too',
            0,
            h(
              'button',
              {
                className: `btn small modshop-tune${fix ? ' picked' : ''}`,
                onclick: () => this.pick({ fix: fix ? undefined : true }),
              },
              h('span', {}, 'Hammer them out'),
              h('small', {}, money(REPAIR_PRICE)),
            ),
          ),
        ]
      : [];
    this.body.replaceChildren(
      ...dents,
      row(
        '🎨 Paint',
        paint?.name ?? 'As it came',
        look.color === car.color ? 0 : (paint?.price ?? 0),
        ...(own
          ? [swatch(car.color, 'As it is', 0, look.color === car.color, { color: car.color })]
          : []),
        ...PAINTS.map((p) =>
          swatch(
            p.color,
            p.name,
            p.color === car.color ? 0 : p.price,
            p.color.toLowerCase() === look.color.toLowerCase(),
            { color: p.color },
          ),
        ),
      ),
      row(
        '🛞 Rims',
        look.rims ? RIMS[look.rims].name : 'Plain',
        look.rims && look.rims !== car.rims ? RIMS[look.rims].price : 0,
        none(!look.rims, { rims: null }),
        ...RIM_IDS.map((id) =>
          swatch(
            RIMS[id].color,
            RIMS[id].name,
            id === car.rims ? 0 : RIMS[id].price,
            id === look.rims,
            {
              rims: id,
            },
          ),
        ),
      ),
      row(
        '✨ Underglow',
        look.glow ? GLOWS[look.glow].name : 'None',
        look.glow && look.glow !== car.glow ? GLOWS[look.glow].price : 0,
        none(!look.glow, { glow: null }),
        ...GLOW_IDS.map((id) =>
          swatch(
            id === 'rainbow' ? RAINBOW : GLOWS[id].color,
            GLOWS[id].name,
            id === car.glow ? 0 : GLOWS[id].price,
            id === look.glow,
            { glow: id },
          ),
        ),
      ),
      row(
        '⚡ Engine',
        tune ? TUNES[tune - 1]!.name : 'As it came',
        0,
        ...TUNES.map((t, i) => {
          const level = (i + 1) as 1 | 2 | 3;
          const fitted = level <= had;
          return h(
            'button',
            {
              className: `btn small modshop-tune${level <= tune ? ' picked' : ''}`,
              disabled: fitted,
              title: fitted ? 'Already in' : 'Each stage goes on top of the one before',
              onclick: () => {
                // Again on the one picked: changed your mind.
                if (this.work.tune === level) {
                  delete this.work.tune;
                  this.pick({});
                } else this.pick({ tune: level });
              },
            },
            h('span', {}, t.name),
            h('small', {}, fitted ? '✓ fitted' : money(tunePrice(car.model, level))),
          );
        }),
      ),
      h(
        'div',
        { className: 'modshop-speed', title: 'Top speed' },
        h('span', { className: 'more', style: `width:${(speed(look) / TOP_SPEED) * 100}%` }),
        h('span', { style: `width:${(speed(car) / TOP_SPEED) * 100}%` }),
      ),
    );
    const poor = price > this.cash;
    this.foot.replaceChildren(
      h('span', { className: 'cash' }, `💵 ${this.cash.toLocaleString('en-US')}`),
      h(
        'button',
        {
          className: 'btn',
          disabled: !changed || poor || this.asked,
          onclick: () => {
            this.asked = true;
            this.buy(this.work);
            this.render();
          },
        },
        !changed
          ? 'Pick something'
          : poor
            ? `${money(price)}: not enough cash`
            : price
              ? `Do it · ${money(price)}`
              : 'Do it · Free',
      ),
      h(
        'p',
        { className: 'cashier-note' },
        'Drag to look round your car · upgrades don’t add to what it sells for',
      ),
    );
  }
}
