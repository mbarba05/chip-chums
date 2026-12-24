/** The ⚙️ settings panel: graphics and sound volumes (saved on this device). */
import { sound } from '../audio/sound';
import type { SoundSettings } from '../audio/soundLogic';
import { GRAPHICS, GRAPHICS_LABELS, type Graphics } from '../engine/graphicsLogic';
import { h } from './dom';

type Level = 'master' | 'effects' | 'music' | 'ambience';

const LEVELS: [Level, string, string][] = [
  ['master', 'Master volume', 'Everything at once'],
  ['effects', 'Game sounds', 'Chips, cards, dice, the wheel, slots, wins'],
  ['music', 'Music', 'The lounge band in the casino'],
  ['ambience', 'Ambience', 'The crowd, the street outside, and the TVs'],
];

export class SettingsPanel {
  readonly el: HTMLElement;
  private readonly sliders = new Map<Level, HTMLInputElement>();
  private readonly values = new Map<Level, HTMLElement>();
  private readonly mute: HTMLInputElement;
  private readonly graphics: HTMLSelectElement;
  private readonly graphicsNote = h('small', { className: 'muted' });

  constructor(parent: HTMLElement, onGraphics: (graphics: Graphics) => void) {
    this.graphics = h(
      'select',
      { className: 'field', onchange: () => onGraphics(this.graphics.value as Graphics) },
      ...GRAPHICS.map((g) => h('option', { value: g }, GRAPHICS_LABELS[g])),
    );
    this.graphics.setAttribute('aria-label', 'Graphics');
    const rows = LEVELS.map(([key, name, help]) => {
      const slider = h('input', {
        type: 'range',
        min: '0',
        max: '100',
        step: '5',
        oninput: () => sound.set({ [key]: Number(slider.value) / 100 }),
        // Let go of a slider: play a chip so you can hear the new level.
        onchange: () => sound.play('chip'),
      });
      slider.setAttribute('aria-label', name);
      const value = h('span', { className: 'settings-value' });
      this.sliders.set(key, slider);
      this.values.set(key, value);
      return h(
        'label',
        { className: 'settings-row' },
        h('span', { className: 'settings-name' }, name, h('small', { className: 'muted' }, help)),
        slider,
        value,
      );
    });
    this.mute = h('input', {
      type: 'checkbox',
      onchange: () => sound.set({ muted: this.mute.checked }),
    });
    this.el = h(
      'div',
      { className: 'panel settings', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        h('h2', {}, '⚙️ Settings'),
        h('button', { className: 'btn small', onclick: () => this.close() }, '✕'),
      ),
      h('h3', {}, '🖥️ Graphics'),
      h(
        'label',
        { className: 'settings-row' },
        h('span', { className: 'settings-name' }, 'Quality', this.graphicsNote),
        this.graphics,
      ),
      h('h3', {}, '🔊 Sound'),
      ...rows,
      h('label', { className: 'settings-row mute' }, this.mute, 'Mute all sound'),
      h('p', { className: 'muted small' }, 'Sound starts after your first click or key press.'),
    );
    parent.append(this.el);
    sound.onChange((s) => this.render(s));
    this.render(sound.current);
  }

  /** Show the graphics chosen, and whether they're still getting ready. */
  showGraphics(chosen: Graphics, waiting: boolean): void {
    this.graphics.value = chosen;
    this.graphicsNote.textContent = waiting
      ? 'Getting it ready…'
      : 'If the game feels slow, try low';
  }

  private render(s: SoundSettings): void {
    for (const [key, slider] of this.sliders) {
      slider.value = String(Math.round(s[key] * 100));
      this.values.get(key)!.textContent = `${Math.round(s[key] * 100)}%`;
      slider.disabled = s.muted;
    }
    this.mute.checked = s.muted;
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  toggle(): void {
    this.el.hidden = !this.el.hidden;
  }

  close(): void {
    this.el.hidden = true;
  }
}
