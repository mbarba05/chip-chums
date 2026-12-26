/**
 * The mod menu (the ` key, or 🛠️ in the HUD): shortcuts for testing. It only exists on screen
 * once the server says this account is a mod, and the server checks again on every button.
 */
import {
  MOD_PLACES,
  MOD_PLACE_IDS,
  type ClientMessage,
  type ServerMessage,
} from '@chip-chums/shared';
import { h } from './dom';

type Command = Extract<ClientMessage, { type: 'mod' }>['command'];
type Switches = Omit<Extract<ServerMessage, { type: 'modMenu' }>, 'type'>;

const AMOUNTS = [1_000, 10_000, 100_000];

export class ModPanel {
  readonly el: HTMLElement;
  private readonly body = h('div', { className: 'home-body' });
  /** What's switched on, once the server's said we're a mod (null: we aren't one). */
  private on: Switches | null = null;

  constructor(
    parent: HTMLElement,
    private readonly send: (command: Command) => void,
    /** Mod or not: show or hide the way in. */
    private readonly onAllowed: (allowed: boolean) => void,
  ) {
    this.el = h(
      'div',
      { className: 'panel cashier mod-panel', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        h('h2', {}, '🛠️ Mod menu'),
        h('button', { className: 'btn small', onclick: () => this.close() }, '✕'),
      ),
      this.body,
    );
    parent.append(this.el);
  }

  get speed(): boolean {
    return this.on?.speed ?? false;
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  set(on: Switches): void {
    this.on = on;
    this.onAllowed(true);
    this.render();
  }

  /** Left the lobby: not a mod until the server says so again. */
  reset(): void {
    this.on = null;
    this.onAllowed(false);
    this.close();
  }

  toggle(): void {
    if (this.on) this.el.hidden = !this.el.hidden;
  }

  close(): void {
    this.el.hidden = true;
  }

  private render(): void {
    const { on } = this;
    if (!on) return;
    const button = (label: string, command: Command, picked = false) =>
      h(
        'button',
        {
          className: `btn small${picked ? ' picked' : ''}`,
          onclick: (e: Event) => {
            this.send(command);
            // Let the keys go back to walking, not to pressing the button again.
            (e.currentTarget as HTMLElement).blur();
          },
        },
        label,
      );
    const row = (...buttons: HTMLElement[]) => h('div', { className: 'mod-row' }, ...buttons);
    const plus = (n: number) => `+${n.toLocaleString('en-US')}`;
    this.body.replaceChildren(
      h('h3', {}, '💵 Cash'),
      row(...AMOUNTS.map((cash) => button(plus(cash), { op: 'give', cash }))),
      h('h3', {}, '🪙 Chips'),
      row(...AMOUNTS.map((chips) => button(plus(chips), { op: 'give', chips }))),
      h('h3', {}, 'You'),
      row(
        button(
          `Super speed: ${on.speed ? 'on' : 'off'}`,
          { op: 'switch', speed: !on.speed },
          on.speed,
        ),
        button(
          `No damage: ${on.sturdy ? 'on' : 'off'}`,
          { op: 'switch', sturdy: !on.sturdy },
          on.sturdy,
        ),
        button('Heal & sober up', { op: 'fixMe' }),
        button('Skip job waits', { op: 'restJobs' }),
      ),
      h('h3', {}, 'Time and weather (for everyone here)'),
      row(
        button('🌅 Dawn', { op: 'sky', hour: 6.2 }),
        button('☀️ Noon', { op: 'sky', hour: 12 }),
        button('🌇 Sunset', { op: 'sky', hour: 18.2 }),
        button('🌙 Night', { op: 'sky', hour: 22 }),
      ),
      row(
        button('Clear', { op: 'sky', weather: 'clear' }),
        button('Cloudy', { op: 'sky', weather: 'cloudy' }),
        button('Rain', { op: 'sky', weather: 'rain' }),
        button('Storm', { op: 'sky', weather: 'storm' }),
        button('Fog', { op: 'sky', weather: 'fog' }),
        button('Whatever comes', { op: 'sky', weather: 'auto' }),
      ),
      h('h3', {}, 'Go to'),
      row(
        button('🏠 My house', { op: 'go', place: 'home' }),
        button('🔑 A house for sale', { op: 'go', place: 'forsale' }),
        ...MOD_PLACE_IDS.map((place) => button(MOD_PLACES[place].name, { op: 'go', place })),
      ),
    );
  }
}
