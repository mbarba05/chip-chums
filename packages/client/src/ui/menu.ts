/**
 * Main menu: pick a name and a look, then Play Online, create a private
 * lobby, or join friends with a code / invite link.
 */
import { MAX_NAME_LENGTH, SPECIES, type Avatar, type Species } from '@chip-chums/shared';
import { h } from './dom';
import { onlineAvailable } from '../net/connection';

export type MenuChoice =
  | { kind: 'public' }
  | { kind: 'private' }
  | { kind: 'join'; invite: string }
  | { kind: 'offline' }
  /** Sign in to an account from another device, then join the public casino. */
  | { kind: 'transfer'; code: string };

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
  /** Buttons that need the online server (disabled in an offline-only build). */
  private readonly onlineOnly = new Set<HTMLButtonElement>();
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
            if (!c) return (this.setStatus('Type a code first', true), codeInput.focus());
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...this.profile, name }));
            this.onPlay(c, { ...this.profile, name });
          },
        },
        label,
      );
      this.buttons.push(b);
      return b;
    };

    const online = onlineAvailable();
    this.status = h('p', { className: 'status' });
    const onlineButtons = [
      button('Play Online', 'primary', () => ({ kind: 'public' })),
      button('Create Private Lobby', 'secondary', () => ({ kind: 'private' })),
    ];
    const joinButton = button('Join', 'secondary', () => {
      const invite = codeInput.value.trim();
      return invite ? { kind: 'join', invite } : null;
    });
    const transferInput = h('input', {
      className: 'field code',
      placeholder: 'CHIP-XXXXXX',
      maxLength: 16,
    });
    const transferButton = button('Use code', 'secondary', () => {
      const code = transferInput.value.trim();
      return code ? { kind: 'transfer', code } : null;
    });
    const transfer = h(
      'details',
      { className: 'transfer' },
      h('summary', {}, 'Have a transfer code?'),
      h(
        'p',
        { className: 'muted small' },
        'Moving your chips from another device? On that device, open 🏆 and get a code.',
      ),
      h('div', { className: 'join' }, transferInput, transferButton),
    );
    const offlineButton = button(
      online ? 'Play Offline' : 'Play',
      online ? 'tertiary' : 'primary',
      () => ({ kind: 'offline' }),
    );
    offlineButton.title = 'Play solo with AI patrons. Runs entirely on this device.';
    if (!online) {
      for (const b of [...onlineButtons, joinButton]) this.onlineOnly.add(b);
      codeInput.disabled = true;
    }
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
      ...(online ? [] : [offlineButton]),
      ...onlineButtons,
      h('div', { className: 'join' }, codeInput, joinButton),
      ...(online
        ? [offlineButton, transfer]
        : [h('p', { className: 'muted small' }, 'Online play is coming soon for this version.')]),
      this.status,
    );
    parent.append(this.el);
    refresh();
    this.setBusy(false);
    if (invite) this.setStatus(`You were invited to a private lobby: press Join!`);
  }

  setStatus(text: string, error = false): void {
    this.status.textContent = text;
    this.status.classList.toggle('error', error);
  }

  setBusy(busy: boolean): void {
    for (const b of this.buttons) b.disabled = busy || this.onlineOnly.has(b);
  }

  show(visible: boolean): void {
    this.el.hidden = !visible;
  }
}
