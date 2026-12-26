/**
 * How wanted you are: stars under the money, steady while the police can see you and blinking
 * while they're looking; and BUSTED across the screen when they get you.
 */
import { MAX_STARS, type ServerMessage } from '@chip-chums/shared';
import { sound } from '../audio/sound';
import { h } from '../ui/dom';

const BUSTED_MS = 3600;

export class WantedPanel {
  private readonly stars = h('div', { className: 'wanted', hidden: true });
  private readonly busted = h('div', { className: 'busted', hidden: true });
  private shown = 0;
  private hideAt: number | undefined;

  constructor(
    parent: HTMLElement,
    private readonly toast: (text: string) => void,
  ) {
    parent.append(this.stars, this.busted);
  }

  /** How many stars you've got. */
  get level(): number {
    return this.shown;
  }

  onWanted(m: Extract<ServerMessage, { type: 'wanted' }>): void {
    if (m.stars > this.shown) sound.play('alert');
    this.show(m.stars, m.seen);
    if (m.why) this.toast(`${m.looking ? '👀' : m.stars ? '🚨' : '😮‍💨'} ${m.why}`);
  }

  onBusted(m: Extract<ServerMessage, { type: 'busted' }>): void {
    this.show(0, false);
    const cost = m.fine ? `Fined ${m.fine.toLocaleString('en-US')}` : 'Let off with a warning';
    this.busted.replaceChildren(
      h('strong', {}, 'BUSTED'),
      h('span', {}, `${cost}${m.impounded ? ' · they took the car' : ''}`),
    );
    this.busted.hidden = false;
    sound.play('thud');
    window.clearTimeout(this.hideAt);
    this.hideAt = window.setTimeout(() => (this.busted.hidden = true), BUSTED_MS);
  }

  reset(): void {
    this.show(0, false);
    this.busted.hidden = true;
  }

  private show(stars: number, seen: boolean): void {
    this.shown = stars;
    this.stars.hidden = stars === 0;
    this.stars.classList.toggle('searching', !seen);
    this.stars.title = seen ? 'The police can see you' : 'They’ve lost sight of you: stay hidden';
    this.stars.replaceChildren(
      ...Array.from({ length: MAX_STARS }, (_, i) =>
        h('span', { className: i < stars ? 'on' : '' }, '★'),
      ),
    );
  }
}
