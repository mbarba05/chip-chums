/** What Slick's got for you: each mission, what it pays, and how long till he has it again. */
import {
  MISSIONS,
  MISSION_IDS,
  type MissionId,
  type MissionRecord,
  type MissionView,
} from '@chip-chums/shared';
import { h } from './dom';

export class MissionPanel {
  private readonly el: HTMLElement;
  private readonly list = h('div', { className: 'gun-list' });
  private shown = '';

  constructor(
    parent: HTMLElement,
    private readonly host: {
      start(id: MissionId): void;
      quit(): void;
      current(): MissionView | null;
      won(): MissionRecord['won'];
      /** How long till this one's going again (ms; 0: now). */
      rest(id: MissionId): number;
    },
  ) {
    this.el = h(
      'div',
      { className: 'panel cashier', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        h('h2', {}, '🕶️ Slick'),
        h('button', { className: 'btn small', onclick: () => this.close() }, '✕'),
      ),
      h(
        'div',
        { className: 'cashier-speech' },
        '🦝 “You didn’t get this from me. Don’t come back with a tail.”',
      ),
      this.list,
      h('p', { className: 'cashier-note' }, 'Get busted or knocked out and you’ve blown it'),
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(): void {
    this.el.hidden = false;
    this.shown = '';
    this.update();
  }

  close(): void {
    this.el.hidden = true;
  }

  /** Every frame while it's open (it only redraws when something's changed). */
  update(): void {
    if (!this.open) return;
    const { host } = this;
    const current = host.current();
    const rests = MISSION_IDS.map((id) => Math.ceil(host.rest(id) / 60_000));
    const key = JSON.stringify([current?.id, rests, host.won()]);
    if (key === this.shown) return;
    this.shown = key;
    this.list.replaceChildren(
      ...MISSION_IDS.map((id, i) => {
        const { name, emoji, blurb, payLine } = MISSIONS[id];
        const times = host.won()[id] ?? 0;
        const mine = current?.id === id;
        const button = h(
          'button',
          {
            className: 'btn small',
            disabled: !mine && (!!current || rests[i]! > 0),
            onclick: () => (mine ? host.quit() : host.start(id)),
          },
          mine ? 'Give up' : rests[i] ? `${rests[i]} min` : 'I’m in',
        );
        return h(
          'div',
          { className: 'gun-row' },
          h(
            'span',
            {},
            `${emoji} ${name}`,
            h('small', {}, blurb),
            h('small', {}, `💵 ${payLine}${times ? ` · done ${times}×` : ''}`),
          ),
          button,
        );
      }),
    );
  }
}
