/** The gun stand at Chip Range: what they've got, and what you've bought. */
import { GUNS, GUN_IDS, type GunId } from '@chip-chums/shared';
import { h } from './dom';

export class GunPanel {
  private readonly el: HTMLElement;
  private readonly list = h('div', { className: 'gun-list' });
  private cash = 0;
  private owned: readonly GunId[] = [];

  constructor(
    parent: HTMLElement,
    private readonly buy: (gun: GunId) => void,
  ) {
    this.el = h(
      'div',
      { className: 'panel cashier', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        h('h2', {}, '🎯 The Gun Stand'),
        h('button', { className: 'btn small', onclick: () => this.close() }, '✕'),
      ),
      h(
        'div',
        { className: 'cashier-speech' },
        '🦊 “Outdoors only, and never at the police. They shoot back.”',
      ),
      this.list,
      h(
        'p',
        { className: 'cashier-note' },
        'Q gets a gun out (again for the next) · right mouse aims · left fires · R reloads',
      ),
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(cash: number, owned: readonly GunId[]): void {
    this.el.hidden = false;
    this.update(cash, owned);
  }

  close(): void {
    this.el.hidden = true;
  }

  update(cash: number, owned: readonly GunId[]): void {
    if (!this.open || (cash === this.cash && owned === this.owned && this.list.childElementCount))
      return;
    this.cash = cash;
    this.owned = owned;
    this.list.replaceChildren(
      ...GUN_IDS.map((id) => {
        const { name, about, price, damage, pellets } = GUNS[id];
        const mine = owned.includes(id);
        return h(
          'div',
          { className: 'gun-row' },
          h(
            'span',
            {},
            name,
            h('small', {}, `${about} · ${pellets > 1 ? `${pellets} × ` : ''}${damage} damage`),
          ),
          h(
            'button',
            { className: 'btn small', disabled: mine || cash < price, onclick: () => this.buy(id) },
            mine ? 'Yours' : `$${price.toLocaleString('en-US')}`,
          ),
        );
      }),
    );
  }
}
