/**
 * Missions, on this side (see the shared missions.ts): Slick on his corner, the card saying
 * what to do next, the arrow over it and its pin on the map, the bank's vault, and the big
 * words when it's over. The server decides everything; this only shows it.
 */
import {
  BANK_VAULT,
  CAR_MODELS,
  MISSIONS,
  SLICK,
  SLICK_TALK,
  VAULT_BAGS,
  VAULT_BAG_MS,
  VAULT_REACH,
  atVault,
  type ClientMessage,
  type MissionId,
  type MissionRecord,
  type MissionView,
  type VaultView,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { sound } from '../audio/sound';
import { showBubble } from '../characters/bubble';
import { buildCharacter, type CharacterRig } from '../characters/character';
import { buildMarker } from '../jobs/marker';
import type { Connection } from '../net/connection';
import { h } from '../ui/dom';
import type { MapPin } from '../ui/minimap';
import { MissionPanel } from '../ui/missionPanel';
import { VaultPanel } from '../ui/vaultPanel';
import type { InteractionPoint } from '../world/interactions';
import { CheeseBoat, buildCrate } from '../world/cheese';
import type { VaultModel } from '../world/vault';

type Point = { x: number; z: number };

export interface MissionHost {
  send(message: ClientMessage): void;
  toast(text: string): void;
  /** The server's clock. */
  now(): number;
  where(): Point;
  /** How wanted you are. */
  stars(): number;
  /** Where one of the townsfolk is, and whether they can be seen. */
  townie(id: string): { x: number; z: number; out: boolean } | null;
  vault: VaultModel | null;
}

const OVER_MS = 4200;
/** Slick's only worth drawing from this near (m). */
const SEEN = 90;
/** The bank's bell can be heard this far off (m), and goes this often (s). */
const BELL = { reach: 70, every: 1.6 };

const LINES = {
  take: ['Easy money. Off you go.', 'I never saw you.', 'Don’t scratch it.'],
  paid: ['Pleasure doing business.', 'Knew you had it in you.', 'Now make yourself scarce.'],
};
/** What his cousin on the boat says. */
const COUSIN = {
  good: ['Not a bruise on it!', 'Lovely. Tell Slick we’re even.', 'Smells expensive. Bye!'],
  bad: ['What did you do to it?!', 'It’s practically grated!', 'I’ll take it. Barely.'],
};
/** The boat's worth drawing from this near (m). */
const BOAT_SEEN = 140;
const pick = (lines: readonly string[]) => lines[Math.floor(Math.random() * lines.length)]!;

/** Minutes and seconds left. */
export const countdown = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** What to do next, in a line, and a smaller one under it. */
export function objective(m: MissionView, stars: number, townieOut = true): [string, string] {
  const lose = 'Lose the police first: get out of their sight';
  const back = (what: string) => (stars ? lose : `${what} to Slick on Oak Street`);
  switch (m.step) {
    case 'steal':
      return [`Steal a ${CAR_MODELS[m.model!].name}`, 'The nearest one’s on your map'];
    case 'deliver':
      return [back('Bring it'), 'Stop on the spot at the curb'];
    case 'drop':
      return [
        `Take a parcel to ${m.place}`,
        m.left === 1 ? 'The last one' : `${m.left} parcels left`,
      ];
    case 'find':
      return [
        `Find ${m.townie!.name} and knock them flat`,
        townieOut ? 'F when you’re beside them' : 'They’ve gone indoors: wait for them',
      ];
    case 'load':
      return [
        'Pick up the cheese at Chip Freight',
        m.loadAt ? 'Strapping it on: don’t move' : 'Bring a car, and stop beside the crate',
      ];
    case 'run':
      return ['Get the cheese to the boat', `Worth ${m.worth} cash: mind the bumps`];
    case 'return':
      return ['Get back in the car', 'The cheese is still on it'];
    case 'vault':
      return ['Get to the vault at the Acorn Bank', 'It’s on Main Street, across from the casino'];
    case 'crack':
      return ['Crack the vault', 'Three slips and the alarm goes off'];
    case 'grab':
      return [
        `Fill your bags: ${m.bags ?? 0} of ${VAULT_BAGS}`,
        stars
          ? 'The police are on their way!'
          : m.bags
            ? 'Leave whenever you like'
            : 'Quick, before the teller phones the police',
      ];
    case 'back':
      return [
        back(m.id === 'bank' ? 'Take the money' : 'Go back'),
        m.id === 'bank'
          ? `${m.bags} bag${m.bags === 1 ? '' : 's'}: ${(m.bags ?? 0) * MISSIONS.bank.pay} cash`
          : 'He’ll want to hear about it',
      ];
  }
}

export class MissionClient {
  readonly group = new THREE.Group();
  readonly panel: MissionPanel;
  readonly vaultPanel: VaultPanel;
  private readonly slick: CharacterRig;
  private readonly marker: ReturnType<typeof buildMarker>;
  private readonly crate = buildCrate();
  private readonly boat = new CheeseBoat();
  /** The scene's clock, as of the last frame (s). */
  private time = 0;
  private readonly title = h('strong', {});
  private readonly line = h('div', { className: 'job-line' });
  private readonly note = h('small', {});
  private readonly clock = h('div', { className: 'mission-clock' });
  private readonly card = h(
    'div',
    { className: 'job-hud', hidden: true },
    h('div', { className: 'job-head' }, this.title),
    this.line,
    this.note,
    this.clock,
  );
  private readonly overEl = h('div', { className: 'busted mission-over', hidden: true });
  private mission: MissionView | null = null;
  private won: MissionRecord['won'] = {};
  /** performance.now() when each one's going again. */
  private readonly restUntil = new Map<MissionId, number>();
  private vault: VaultView = { open: false, bags: VAULT_BAGS };
  /** performance.now() when the bag being filled will be full. */
  private bagAt: number | null = null;
  private hideAt: number | undefined;
  private nextBell = 0;
  private lastSecond = 0;

  constructor(
    scene: THREE.Scene,
    parent: HTMLElement,
    private readonly host: MissionHost,
  ) {
    parent.append(this.card, this.overEl);
    this.marker = buildMarker(scene);
    this.vaultPanel = new VaultPanel(parent, (ok) =>
      host.send({ type: 'vault', do: ok ? 'cracked' : 'slipped' }),
    );
    this.panel = new MissionPanel(parent, {
      start: (mission) => host.send({ type: 'startMission', mission }),
      quit: () => host.send({ type: 'quitMission' }),
      current: () => this.mission,
      won: () => this.won,
      rest: (id) => Math.max(0, (this.restUntil.get(id) ?? 0) - performance.now()),
    });
    this.slick = buildCharacter({
      species: 'raccoon',
      fur: '#7d8296',
      outfit: '#3a3f55',
      top: 'jacket',
      hat: 'fedora',
      hatColor: '#23232e',
      eyewear: 'sunglasses',
      eyewearColor: '#17171d',
    });
    this.slick.root.position.set(SLICK.x, 0, SLICK.z);
    this.slick.root.rotation.y = SLICK.rotY;
    this.group.add(this.slick.root);
    this.crate.visible = false;
    scene.add(this.group, this.crate, this.boat.root);
  }

  get current(): MissionView | null {
    return this.mission;
  }

  /** At the vault's dial, or stuffing a bag: no wandering off. */
  get busy(): boolean {
    return this.vaultPanel.open || this.bagAt !== null;
  }

  listen(conn: Connection): void {
    conn.on('mission', (m) => this.onMission(m.mission));
    conn.on('missionOver', (m) => this.onOver(m));
    conn.on('missionRecord', (m) => {
      this.won = m.won;
      this.restUntil.clear();
      for (const [id, ms] of Object.entries(m.rest) as Array<[MissionId, number]>)
        this.restUntil.set(id, performance.now() + ms);
    });
    conn.on('vaultIs', (m) => {
      this.vault = m.vault;
      this.host.vault?.set(m.vault);
    });
  }

  reset(): void {
    this.onMission(null);
    this.boat.hide();
    this.panel.close();
    this.overEl.hidden = true;
    this.vault = { open: false, bags: VAULT_BAGS };
    this.host.vault?.set(this.vault);
  }

  private onMission(mission: MissionView | null): void {
    const was = this.mission;
    this.mission = mission;
    if (mission?.step !== 'crack') this.vaultPanel.close();
    else if (was?.step !== 'crack') this.vaultPanel.start();
    if (mission?.step !== 'grab') this.bagAt = null;
    // The crate waits at the end of its stack; the boat, once you've got it.
    this.crate.visible = mission?.step === 'load';
    if (mission?.step === 'load') this.crate.position.set(mission.at!.x, 0, mission.at!.z + 2.8);
    if (mission?.step === 'run' && was?.step === 'load') this.boat.wait(mission.at!);
    if (!mission) {
      this.card.hidden = this.marker.arrow.visible = this.marker.spot.visible = false;
      this.card.hidden = true;
      return;
    }
    if (!was) {
      this.panel.close();
      showBubble(this.slick.root, { text: pick(LINES.take) });
      sound.play('yourTurn');
    } else if (was.step !== mission.step || was.place !== mission.place) sound.play('yourTurn');
    if ((mission.bags ?? 0) > (was?.bags ?? 0)) sound.play('register');
    if (mission.loadAt && !was?.loadAt) sound.play('chips');
  }

  private onOver(m: { mission: MissionId; won: boolean; pay: number; why?: string }): void {
    const { name } = MISSIONS[m.mission];
    if (m.mission === 'smuggle') {
      this.boat.sail(this.time, m.won);
      const lines = m.pay > MISSIONS.smuggle.pay * 0.7 ? COUSIN.good : COUSIN.bad;
      if (m.won) showBubble(this.boat.captain.root, { text: pick(lines) });
    }
    if (m.won) {
      sound.play('bigWin');
      if (m.mission !== 'smuggle') showBubble(this.slick.root, { text: pick(LINES.paid) });
    } else {
      sound.play('fold');
      // (BUSTED has the screen to itself.)
      if (m.why === 'You were busted') return this.host.toast(`❌ You blew it: ${name}`);
    }
    this.overEl.classList.toggle('won', m.won);
    this.overEl.replaceChildren(
      h('strong', {}, m.won ? 'MISSION PASSED' : 'MISSION FAILED'),
      h('span', {}, m.won ? `${name} · +${m.pay.toLocaleString('en-US')} cash` : m.why),
    );
    this.overEl.hidden = false;
    window.clearTimeout(this.hideAt);
    this.hideAt = window.setTimeout(() => (this.overEl.hidden = true), OVER_MS);
  }

  // ---------------------------------------------------------------- walking up to things

  points(): InteractionPoint[] {
    const out: InteractionPoint[] = [
      {
        id: 'slick',
        x: SLICK.x,
        z: SLICK.z,
        radius: SLICK_TALK,
        label: 'talk to Slick',
        detail: 'He’s always got work going',
        kind: 'slick',
        level: 0,
      },
    ];
    const step = this.mission?.step;
    if ((step === 'vault' && !this.vaultPanel.open) || (step === 'grab' && this.vault.bags > 0))
      out.push({
        id: 'vault',
        ...BANK_VAULT.spot,
        radius: VAULT_REACH - 0.2,
        label:
          step === 'vault'
            ? 'crack the vault'
            : this.bagAt
              ? 'fill a bag…'
              : 'fill a bag with cash',
        detail:
          step === 'vault'
            ? 'You’ll need a steady paw'
            : `${this.vault.bags} left · ${MISSIONS.bank.pay} cash each`,
        kind: 'vault',
        level: 0,
      });
    return out;
  }

  useVault(): void {
    if (this.mission?.step === 'vault') this.host.send({ type: 'vault', do: 'try' });
    else if (this.mission?.step === 'grab' && this.bagAt === null) {
      this.bagAt = performance.now() + VAULT_BAG_MS;
      sound.play('chips');
    }
  }

  /** Where to go next, if it's anywhere. */
  private target(): Point | null {
    const m = this.mission;
    if (!m) return null;
    if (m.townie && m.step === 'find') return this.host.townie(m.townie.id);
    return m.at ?? null;
  }

  mapPin(): MapPin | null {
    const at = this.target();
    if (!at || !this.mission) return null;
    // (To the nearest couple of meters: someone walking would have it redrawn every frame.)
    const near = (n: number) => (this.mission!.step === 'find' ? Math.round(n / 3) * 3 : n);
    const { name, emoji } = MISSIONS[this.mission.id];
    return { x: near(at.x), z: near(at.z), label: `${emoji} ${name}`, by: 'job' };
  }

  // ---------------------------------------------------------------- every frame

  frame(time: number): void {
    this.time = time;
    const you = this.host.where();
    const { root } = this.boat;
    if (Math.hypot(you.x - root.position.x, you.z - root.position.z) < BOAT_SEEN || this.mission)
      this.boat.update(time);
    else this.boat.hide();
    const far = Math.hypot(you.x - SLICK.x, you.z - SLICK.z);
    this.group.visible = far < SEEN;
    if (this.group.visible) this.slick.animate(time, 0);
    this.host.vault?.update(time);
    this.panel.update();
    if (this.vault.open && time >= this.nextBell) {
      this.nextBell = time + BELL.every;
      const { x, front } = BANK_VAULT;
      if (Math.hypot(you.x - x, you.z - front) < BELL.reach)
        sound.play('alarm', { at: { x, z: front, level: 0 } });
    }
    if (this.bagAt !== null) {
      if (!atVault(you)) this.bagAt = null;
      else if (performance.now() >= this.bagAt) {
        this.bagAt = null;
        this.host.send({ type: 'vault', do: 'bag' });
      }
    }
    this.showCard();
    this.point(time);
  }

  private showCard(): void {
    const m = this.mission;
    this.card.hidden = !m || this.vaultPanel.open;
    if (!m) return;
    const { name, emoji } = MISSIONS[m.id];
    const stars = this.host.stars();
    const out = !m.townie || (this.host.townie(m.townie.id)?.out ?? false);
    const [line, note] = objective(m, stars, out);
    const write = (el: HTMLElement, text: string) => {
      if (el.textContent !== text) el.textContent = text;
    };
    write(this.title, `${emoji} ${name}`);
    write(this.line, line);
    write(this.note, this.bagAt !== null ? 'Stuffing a bag…' : note);
    const left = m.endsAt ? m.endsAt - this.host.now() : null;
    const call = m.callAt ? m.callAt - this.host.now() : null;
    write(
      this.clock,
      call !== null
        ? `📞 Police called in ${countdown(call)}`
        : left !== null
          ? `⏱ ${countdown(left)}`
          : '',
    );
    this.clock.classList.toggle('late', left !== null && left < 10_000);
    const second = left === null ? 0 : Math.ceil(left / 1000);
    if (second !== this.lastSecond && second > 0 && second <= 5) sound.play('countdown');
    this.lastSecond = second;
  }

  private point(time: number): void {
    const { arrow, spot } = this.marker;
    const m = this.mission;
    const at = this.target();
    const show = !!at && !(m?.step === 'find' && !this.host.townie(m.townie!.id)?.out);
    // Working at the vault you don't need telling where it is.
    const working = m?.step === 'crack' || m?.step === 'grab';
    arrow.visible = show && !working;
    arrow.scale.setScalar(m?.step === 'vault' ? 0.6 : 1);
    spot.visible =
      arrow.visible && m?.step !== 'steal' && m?.step !== 'find' && m?.step !== 'return';
    if (!show || !at) return;
    const bob = Math.sin(time * 4) * 0.25;
    arrow.position.set(at.x, (m?.step === 'back' ? 4 : 3.3) + bob, at.z);
    arrow.rotation.y = time * 2;
    spot.position.set(at.x, 0.04, at.z);
    const size = m?.step === 'vault' ? 1.6 : m?.step === 'run' ? 9 : m?.step === 'load' ? 6 : 4;
    spot.scale.set(m?.step === 'deliver' ? 6 : size, m?.step === 'deliver' ? 2.8 : size, 1);
    spot.material.opacity = 0.3 + Math.sin(time * 5) * 0.12;
  }
}
