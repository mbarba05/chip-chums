/**
 * Character creation, shown once on a new device: a name, a critter, fur and
 * an outfit. After that the character is yours for good; your look changes
 * later in town, at the salon and the clothing store.
 */
import {
  MAX_NAME_LENGTH,
  SPECIES,
  STARTER_FURS,
  STARTER_OUTFITS,
  type Avatar,
  type Species,
} from '@chip-chums/shared';
import { h } from './dom';
import type { MenuProfile } from './menu';

export const FURS = STARTER_FURS;
export const OUTFITS = STARTER_OUTFITS;
export const SPECIES_ICONS: Record<Species, string> = {
  cat: '🐱',
  bunny: '🐰',
  raccoon: '🦝',
  bear: '🐻',
  fox: '🦊',
};

export const defaultAvatar = (): Avatar => ({ species: 'cat', fur: FURS[0]!, outfit: OUTFITS[0]! });

export class CharacterCreator {
  readonly el: HTMLElement;
  private readonly profile: MenuProfile = { name: '', avatar: defaultAvatar() };
  private readonly status = h('p', { className: 'status error' });
  private readonly nameInput: HTMLInputElement;
  private readonly refresh: () => void;
  private readonly back: HTMLButtonElement;

  constructor(
    parent: HTMLElement,
    private readonly onLook: (avatar: Avatar) => void,
    private readonly onDone: (profile: MenuProfile) => void,
    /** Back to the menu without changing anything (only when remaking). */
    private readonly onCancel: () => void = () => {},
  ) {
    const nameInput = (this.nameInput = h('input', {
      className: 'field',
      placeholder: 'Your name',
      maxLength: MAX_NAME_LENGTH,
      oninput: () => {
        this.profile.name = nameInput.value;
      },
    }));
    const speciesRow = h('div', { className: 'row' });
    const furRow = h('div', { className: 'row' });
    const outfitRow = h('div', { className: 'row' });
    const refresh = () => {
      for (const [row, values, key] of [
        [speciesRow, SPECIES, 'species'],
        [furRow, FURS, 'fur'],
        [outfitRow, OUTFITS, 'outfit'],
      ] as const) {
        row.querySelectorAll('button').forEach((b, i) => {
          b.classList.toggle('picked', this.profile.avatar[key] === values[i]);
        });
      }
      this.onLook(this.profile.avatar);
    };
    this.refresh = refresh;
    for (const s of SPECIES) {
      speciesRow.append(
        h(
          'button',
          {
            className: 'pick species',
            title: s,
            onclick: () => ((this.profile.avatar.species = s), refresh()),
          },
          SPECIES_ICONS[s],
        ),
      );
    }
    for (const [row, colors, key] of [
      [furRow, FURS, 'fur'],
      [outfitRow, OUTFITS, 'outfit'],
    ] as const) {
      for (const c of colors) {
        row.append(
          h('button', {
            className: 'pick swatch',
            title: c,
            style: `background:${c}`,
            onclick: () => ((this.profile.avatar[key] = c), refresh()),
          }),
        );
      }
    }
    const done = h(
      'button',
      {
        className: 'btn primary',
        onclick: () => {
          const name = this.profile.name.trim();
          if (!name) return ((this.status.textContent = 'Pick a name first!'), nameInput.focus());
          this.onDone({ name, avatar: { ...this.profile.avatar }, remade: true });
        },
      },
      'That’s me!',
    );
    this.el = h(
      'div',
      { className: 'menu creator', hidden: true },
      h('h1', { className: 'logo small' }, 'Make your critter'),
      h(
        'p',
        { className: 'tagline' },
        'New colors and outfits come from the salon and clothing store in town. You can remake your critter from the menu.',
      ),
      h('label', {}, 'Name'),
      nameInput,
      h('label', {}, 'Critter'),
      speciesRow,
      h('label', {}, 'Fur'),
      furRow,
      h('label', {}, 'Outfit'),
      outfitRow,
      done,
      (this.back = h(
        'button',
        { className: 'btn secondary', hidden: true, onclick: () => this.onCancel() },
        'Back',
      )),
      this.status,
    );
    parent.append(this.el);
    refresh();
  }

  /** Start from an existing character (to change it). */
  edit(profile: MenuProfile): void {
    this.profile.name = profile.name;
    this.profile.avatar = { ...profile.avatar };
    this.nameInput.value = profile.name;
    this.status.textContent = '';
    this.back.hidden = false;
    this.refresh();
  }

  show(visible: boolean): void {
    this.el.hidden = !visible;
    if (visible) this.onLook(this.profile.avatar);
  }
}
