/**
 * Main menu: pick a name and a look, then Play Online, create a private
 * lobby, or join friends with a code / invite link.
 */
import { MAX_NAME_LENGTH, SPECIES, type Avatar, type Species } from '@chip-chums/shared';
import { h } from './dom';

export type MenuChoice =
  { kind: 'public' } | { kind: 'private' } | { kind: 'join'; invite: string };

export interface MenuProfile {
  name: string;
  avatar: Avatar;
}

const FURS = ['#ff9f3a', '#f5f0e6', '#9aa0b5', '#a0703a', '#ff7aa8', '#5b5b6e'];
const OUTFITS = ['#3cc6c0', '#d9344a', '#4b8bff', '#ffc83d', '#7b4bd1', '#2fae64'];
const SPECIES_ICONS: Record<Species, string> = {
  cat: '🐱',
  bunny: '🐰',
  raccoon: '🦝',
  bear: '🐻',
  fox: '🦊',
};
const STORAGE_KEY = 'chipchums.profile';

export function loadProfile(): MenuProfile {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as MenuProfile | null;
    if (saved?.name && SPECIES.includes(saved.avatar.species)) return saved;
  } catch {
    /* fall through to default */
  }
  return { name: '', avatar: { species: 'cat', fur: FURS[0]!, outfit: OUTFITS[0]! } };
}

/** Reads an invite code from the page URL (?join=AB3K9Z), if present. */
export function inviteFromUrl(search = location.search): string | null {
  const code = new URLSearchParams(search).get('join');
  return code && /^[A-Za-z0-9]{6}$/.test(code) ? code.toUpperCase() : null;
}

export class MainMenu {
  readonly el: HTMLElement;
  private readonly status: HTMLElement;
  private readonly buttons: HTMLButtonElement[] = [];
  private profile = loadProfile();

  constructor(
    parent: HTMLElement,
    private readonly onLook: (avatar: Avatar) => void,
    private readonly onPlay: (choice: MenuChoice, profile: MenuProfile) => void,
  ) {
    const invite = inviteFromUrl();
    const nameInput = h('input', {
      className: 'field',
      placeholder: 'Your name',
      maxLength: MAX_NAME_LENGTH,
      value: this.profile.name,
      oninput: () => {
        this.profile.name = nameInput.value;
      },
    });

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

    const codeInput = h('input', {
      className: 'field code',
      placeholder: 'Invite code',
      maxLength: 64,
      value: invite ?? '',
    });
    const button = (label: string, cls: string, choice: () => MenuChoice | null) => {
      const b = h(
        'button',
        {
          className: `btn ${cls}`,
          onclick: () => {
            const name = this.profile.name.trim();
            if (!name) return (this.setStatus('Pick a name first!', true), nameInput.focus());
            const c = choice();
            if (!c)
              return (
                this.setStatus('Enter an invite code or paste a link', true),
                codeInput.focus()
              );
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...this.profile, name }));
            this.onPlay(c, { ...this.profile, name });
          },
        },
        label,
      );
      this.buttons.push(b);
      return b;
    };

    this.status = h('p', { className: 'status' });
    this.el = h(
      'div',
      { className: 'menu' },
      h('h1', { className: 'logo' }, 'Chip Chums'),
      h(
        'p',
        { className: 'tagline' },
        'The cartoon casino for you and your friends · play money only',
      ),
      h('label', {}, 'Name'),
      nameInput,
      h('label', {}, 'Critter'),
      speciesRow,
      h('label', {}, 'Fur'),
      furRow,
      h('label', {}, 'Outfit'),
      outfitRow,
      button('Play Online', 'primary', () => ({ kind: 'public' })),
      button('Create Private Lobby', 'secondary', () => ({ kind: 'private' })),
      h(
        'div',
        { className: 'join' },
        codeInput,
        button('Join', 'secondary', () => {
          const invite = codeInput.value.trim();
          return invite ? { kind: 'join', invite } : null;
        }),
      ),
      this.status,
    );
    parent.append(this.el);
    refresh();
    if (invite) this.setStatus(`You were invited to a private lobby: press Join!`);
  }

  setStatus(text: string, error = false): void {
    this.status.textContent = text;
    this.status.classList.toggle('error', error);
  }

  setBusy(busy: boolean): void {
    for (const b of this.buttons) b.disabled = busy;
  }

  show(visible: boolean): void {
    this.el.hidden = !visible;
  }
}
