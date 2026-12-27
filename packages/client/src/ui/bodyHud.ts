/**
 * Your health and stamina bars, under the lobby card, with your fitness levels beside them
 * (see the shared body.ts). The stamina runs on this screen; health comes from the server.
 */
import {
  LOW_HEALTH,
  START_HEALTH,
  shownLevel,
  staminaMax,
  stepStamina,
  type BodyView,
} from '@chip-chums/shared';
import { h } from './dom';

export class BodyHud {
  private readonly healthFill = h('div', { className: 'body-fill health' });
  private readonly staminaFill = h('div', { className: 'body-fill stamina' });
  private readonly healthTrack = h('div', { className: 'body-track' }, this.healthFill);
  private readonly staminaTrack = h('div', { className: 'body-track' }, this.staminaFill);
  private readonly healthLeft = h('span', { className: 'body-left' });
  private readonly levels = h('div', { className: 'body-levels' });
  private readonly el: HTMLElement;
  body: BodyView = {
    health: START_HEALTH,
    maxHealth: START_HEALTH,
    endurance: 0,
    strength: 0,
    enduranceNext: 0,
    strengthNext: 0,
  };
  private stamina = { value: staminaMax(0), rest: 0, winded: false };

  constructor(parent: HTMLElement) {
    this.el = h(
      'div',
      { className: 'body-hud', hidden: true },
      h(
        'div',
        { className: 'body-bar', title: 'Health' },
        h('span', {}, '❤️'),
        this.healthTrack,
        this.healthLeft,
      ),
      h(
        'div',
        { className: 'body-bar', title: 'Stamina: for running and swimming' },
        h('span', {}, '⚡'),
        this.staminaTrack,
      ),
      this.levels,
    );
    parent.append(this.el);
    this.set(this.body);
  }

  show(visible: boolean): void {
    this.el.hidden = !visible;
  }

  set(body: BodyView): void {
    this.body = body;
    this.healthFill.style.width = `${(body.health / body.maxHealth) * 100}%`;
    this.healthLeft.textContent = `${body.health}`;
    // The bars get longer as you get fitter.
    this.healthTrack.style.width = `${body.maxHealth * 0.75}px`;
    this.staminaTrack.style.width = `${staminaMax(body.endurance) * 0.7}px`;
    this.healthFill.classList.toggle('low', body.health < LOW_HEALTH);
    const e = shownLevel(body.endurance);
    const s = shownLevel(body.strength);
    this.levels.textContent = `🏃 ${e}  💪 ${s}`;
    this.levels.title = `Endurance level ${e} · Strength level ${s} (train at Paw Power Gym) · Health ${body.health} of ${body.maxHealth}`;
  }

  /** One frame: drain while running or swimming, refill after. Returns whether you can run now. */
  frame(sprinting: boolean, dt: number, swimming = false): boolean {
    this.stamina = stepStamina(this.stamina, sprinting, this.body.endurance, dt, swimming);
    const max = staminaMax(this.body.endurance);
    this.staminaFill.style.width = `${(this.stamina.value / max) * 100}%`;
    this.staminaFill.classList.toggle('low', this.stamina.winded);
    return !this.stamina.winded && this.body.health >= LOW_HEALTH;
  }
}
