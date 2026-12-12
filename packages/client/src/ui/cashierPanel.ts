/**
 * The cashier window: trade in-game cash for chips, or cash chips out.
 * The server checks everything (you're at the counter, you have the money);
 * this screen just makes the trade easy to set up and confirm.
 */
import { ECONOMY, type ExchangeDirection } from '@chip-chums/shared';
import { describeTrade, maxAmount, parseAmount, presets, thanks } from './cashierLogic';
import { h } from './dom';
import { fmt } from './tableKit';

export class CashierPanel {
  readonly el: HTMLElement;
  private readonly speech = h('div', { className: 'cashier-speech' });
  private readonly balances = h('div', { className: 'cashier-balances' });
  private readonly tabs = h('div', { className: 'cashier-tabs' });
  private readonly input = h('input', {
    className: 'field cashier-amount',
    inputMode: 'numeric',
    placeholder: '0',
    oninput: () => this.update(),
  });
  private readonly presetRow = h('div', { className: 'cashier-presets' });
  private readonly preview = h('div', { className: 'cashier-preview' });
  private readonly confirm = h('button', {
    className: 'btn primary',
    onclick: () => this.submit(),
  });
  private direction: ExchangeDirection = 'buyChips';
  private wallet = { chips: 0, cash: 0 };

  constructor(
    parent: HTMLElement,
    private readonly send: (direction: ExchangeDirection, amount: number) => void,
    private readonly onClose: () => void,
  ) {
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.submit();
      if (e.key === 'Escape') this.close();
    });
    this.el = h(
      'div',
      { className: 'panel cashier', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        h('h2', {}, '💵 Cashier 🪙'),
        h('button', { className: 'btn small', onclick: () => this.close() }, '✕'),
      ),
      this.speech,
      this.balances,
      this.tabs,
      h('div', { className: 'cashier-row' }, this.input, this.presetRow),
      this.preview,
      this.confirm,
      h(
        'p',
        { className: 'cashier-note' },
        `1 cash = ${ECONOMY.chipsPerCash} chip · play money only, nothing here is real money`,
      ),
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(name: string, wallet: { chips: number; cash: number }): void {
    this.wallet = wallet;
    this.el.hidden = false;
    this.speech.textContent = `Hi ${name}! Trading cash for chips today, or cashing out?`;
    this.input.value = '';
    this.setDirection(wallet.cash > 0 ? 'buyChips' : 'cashOut');
    this.input.focus();
  }

  close(): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.input.blur();
    this.onClose();
  }

  setWallet(wallet: { chips: number; cash: number }): void {
    this.wallet = wallet;
    if (this.open) this.update();
  }

  /** The server confirmed a trade. */
  done(direction: ExchangeDirection, amount: number): void {
    this.speech.textContent = thanks(direction, amount);
    this.input.value = '';
    this.update();
  }

  private setDirection(direction: ExchangeDirection): void {
    this.direction = direction;
    const tab = (d: ExchangeDirection, label: string) =>
      h(
        'button',
        {
          className: `btn small${d === direction ? ' picked' : ''}`,
          onclick: () => this.setDirection(d),
        },
        label,
      );
    this.tabs.replaceChildren(tab('buyChips', 'Buy chips'), tab('cashOut', 'Cash out chips'));
    this.update();
  }

  private update(): void {
    const max = maxAmount(this.direction, this.wallet);
    this.balances.replaceChildren(
      h('span', { className: 'cash' }, `💵 ${fmt(this.wallet.cash)}`),
      h('span', { className: 'chips' }, `🪙 ${fmt(this.wallet.chips)}`),
    );
    this.presetRow.replaceChildren(
      ...presets(max).map((p) =>
        h(
          'button',
          {
            className: 'btn small',
            onclick: () => {
              this.input.value = String(p.amount);
              this.update();
            },
          },
          p.label,
        ),
      ),
    );
    const amount = parseAmount(this.input.value, max);
    if (this.input.value && String(amount) !== this.input.value)
      this.input.value = amount ? String(amount) : '';
    const { give, get } = describeTrade(this.direction, amount);
    this.preview.textContent = amount
      ? `You give ${give} · you get ${get}`
      : max
        ? 'How much?'
        : this.emptyMessage();
    this.confirm.textContent = this.direction === 'buyChips' ? 'Buy chips' : 'Cash out';
    this.confirm.disabled = amount <= 0;
  }

  private emptyMessage(): string {
    return this.direction === 'buyChips'
      ? 'No cash to trade yet. Jobs to earn more are coming!'
      : 'No chips to cash out.';
  }

  private submit(): void {
    const amount = parseAmount(this.input.value, maxAmount(this.direction, this.wallet));
    if (amount > 0) this.send(this.direction, amount);
  }
}
