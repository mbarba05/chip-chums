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
      h(
        'div',
        { className: 'cashier-speech' },
        'Fresh off the lot! Every one runs great, promise.',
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

  show(cash: number, garage: Garage): void {
    this.el.hidden = false;
    this.update(cash, garage);
  }

  update(cash: number, garage: Garage = this.garage): void {
    this.cash = cash;
    this.garage = garage;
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
            h('strong', {}, m.name),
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
