/**
 * Top-level game flow: main menu → connect → lobby, and back.
 *
 * Owns the scene objects and wires server messages to them. Rendering-only
 * concerns live in the world/ and characters/ modules; this file is the glue.
 */
import {
  CASINO_FLOOR,
  PROTOCOL_VERSION,
  type Avatar,
  type LobbyInfo,
  type TableInfo,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { showBubble } from './characters/bubble';
import { buildCharacter, type CharacterRig } from './characters/character';
import { Input } from './engine/input';
import { OrbitCamera, type CameraShot } from './engine/orbitCamera';
import { createRenderer } from './engine/renderer';
import { Connection } from './net/connection';
import { RemotePlayers } from './net/remotePlayers';
import { PlayerController } from './player/playerController';
import { createOutlineEffect } from './style/toon';
import { ChatBox } from './ui/chat';
import { Hud } from './ui/hud';
import { MainMenu, loadProfile, type MenuChoice, type MenuProfile } from './ui/menu';
import { InteractPrompt, toast } from './ui/prompt';
import { buildCasino, type CasinoScene } from './world/casino';
import { findNearest, tableInteractions } from './world/interactions';

/** Movement updates sent per second (matches the server tick). */
const SEND_RATE = 15;

type Seat = { x: number; z: number; rotY: number };

export class Game {
  private readonly renderer;
  private readonly scene;
  private readonly camera;
  private readonly outline;
  private readonly casino: CasinoScene;
  private readonly input: Input;
  private readonly orbit: OrbitCamera;
  private readonly player: PlayerController;
  private readonly remotes: RemotePlayers;
  private readonly interactions = tableInteractions(CASINO_FLOOR);
  private readonly ui: HTMLElement;
  private readonly menu: MainMenu;
  private readonly hud: Hud;
  private readonly prompt: InteractPrompt;
  private readonly hint: HTMLElement;
  private readonly chat: ChatBox;
  private readonly timer = new THREE.Timer();

  private conn: Connection | undefined;
  private me: string | null = null;
  private lobby: LobbyInfo | null = null;
  private tables = new Map<string, TableInfo>();
  private seq = 0;
  private sendTimer = 0;
  private lastSent = { x: NaN, z: NaN, rotY: NaN };

  constructor(gameEl: HTMLElement, uiEl: HTMLElement) {
    ({ renderer: this.renderer, scene: this.scene, camera: this.camera } = createRenderer(gameEl));
    this.outline = createOutlineEffect(this.renderer);
    this.scene.fog = new THREE.Fog('#1a1026', 35, 70);
    this.casino = buildCasino(CASINO_FLOOR);
    this.scene.add(this.casino.root);

    this.input = new Input(this.renderer.domElement);
    this.orbit = new OrbitCamera(this.camera, this.casino.cameraBlockers);
    this.player = new PlayerController(buildCharacter(loadProfile().avatar), CASINO_FLOOR);
    this.scene.add(this.player.rig.root);
    this.remotes = new RemotePlayers(this.scene);

    this.ui = uiEl;
    this.prompt = new InteractPrompt(uiEl);
    this.hint = document.createElement('div');
    this.hint.className = 'hint';
    this.hint.textContent =
      'WASD walk · drag to look · scroll to zoom · E interact · Enter chat · 1–6 emotes';
    uiEl.append(this.hint);
    this.hud = new Hud(uiEl, () => this.leave());
    this.chat = new ChatBox(
      uiEl,
      (text) => this.conn?.send({ type: 'chat', text }),
      (emote) => this.conn?.send({ type: 'emote', emote }),
    );
    this.menu = new MainMenu(
      uiEl,
      (avatar) => this.setLook(avatar),
      (choice, profile) => void this.play(choice, profile),
    );
    this.showMenu();
    this.timer.connect(document); // pauses cleanly when the tab is hidden
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  // ---------------------------------------------------------------- flow

  private showMenu(): void {
    this.player.frozen = true;
    this.player.seatAt(null);
    this.orbit.setShot(null);
    this.player.teleport(CASINO_FLOOR.spawn.x, CASINO_FLOOR.spawn.z, 0);
    this.orbit.state = { yaw: 0.5, pitch: 0.25, distance: 7 };
    this.menu.show(true);
    this.menu.setBusy(false);
    this.hud.show(false);
    this.chat.show(false);
    this.hint.hidden = true;
  }

  private setLook(avatar: Avatar): void {
    const old = this.player.setRig(buildCharacter(avatar));
    this.scene.remove(old.root);
    this.scene.add(this.player.rig.root);
  }

  private async play(choice: MenuChoice, profile: MenuProfile): Promise<void> {
    this.menu.setBusy(true);
    this.menu.setStatus('Connecting…');
    const conn = new Connection();
    try {
      await conn.connect();
      this.listen(conn);
      conn.send({
        type: 'hello',
        protocol: PROTOCOL_VERSION,
        name: profile.name,
        avatar: profile.avatar,
      });
      const welcome = await conn.next('welcome');
      this.hud.setChips(welcome.chips);
      conn.send(
        choice.kind === 'public'
          ? { type: 'joinPublic' }
          : choice.kind === 'private'
            ? { type: 'createPrivate' }
            : { type: 'joinPrivate', invite: choice.invite },
      );
      await conn.next('lobbyJoined');
    } catch (err) {
      conn.close();
      this.conn = undefined;
      this.menu.setBusy(false);
      const msg = err instanceof Error ? err.message : String(err);
      this.menu.setStatus(
        msg.startsWith('Could not reach') ? `${msg}. Is it running? (npm run server)` : msg,
        true,
      );
    }
  }

  private leave(): void {
    this.conn?.send({ type: 'leaveLobby' });
    this.disconnect();
  }

  private disconnect(): void {
    const conn = this.conn;
    this.conn = undefined;
    if (conn) {
      conn.onClose = undefined;
      conn.close();
    }
    this.me = null;
    this.lobby = null;
    this.tables.clear();
    this.remotes.clear();
    this.showMenu();
    // Drop ?join= from the address bar so a refresh doesn't re-join.
    if (location.search) history.replaceState(null, '', location.pathname);
  }

  // ---------------------------------------------------------------- server messages

  private listen(conn: Connection): void {
    this.conn = conn;
    conn.onClose = (reason) => {
      if (this.conn !== conn) return;
      this.disconnect();
      this.menu.setStatus(`Disconnected: ${reason}`, true);
    };
    conn.on('lobbyJoined', (m) => {
      this.me = m.you;
      this.lobby = m.lobby;
      this.remotes.clear();
      const now = performance.now();
      for (const p of m.players) {
        if (p.id === m.you) this.player.teleport(p.x, p.z, p.rotY);
        else this.remotes.add(p, now);
      }
      this.tables = new Map(m.tables.map((t) => [t.id, t]));
      this.applySeats();
      this.menu.show(false);
      this.hud.show(true);
      this.chat.show(true);
      this.hud.setLobby(m.lobby);
      this.updatePlayerCount();
      this.hint.hidden = false;
      this.player.frozen = false;
      this.orbit.state = { yaw: 0, pitch: 0.45, distance: 9 };
      this.lastSent = { x: NaN, z: NaN, rotY: NaN };
      toast(
        this.ui,
        m.lobby.kind === 'private'
          ? 'Private lobby ready: share the invite code!'
          : `Welcome to ${m.lobby.name}!`,
      );
    });
    conn.on('playerJoined', (m) => {
      this.remotes.add(m.player, performance.now());
      this.updatePlayerCount();
      this.chat.add('', `${m.player.name} joined the casino`, true);
    });
    conn.on('playerLeft', (m) => {
      this.remotes.remove(m.playerId);
      this.updatePlayerCount();
    });
    conn.on('positions', (m) => {
      const now = performance.now();
      for (const p of m.players)
        if (p.id !== this.me) this.remotes.push(p.id, now, p.x, p.z, p.rotY);
    });
    conn.on('correction', (m) => this.player.teleport(m.x, m.z));
    conn.on('tableUpdate', (m) => {
      this.tables.set(m.table.id, m.table);
      this.applySeats();
    });
    conn.on('chips', (m) => this.hud.setChips(m.chips));
    conn.on('chat', (m) => {
      this.chat.add(m.name, m.text);
      const rig = this.rigOf(m.from);
      if (rig) showBubble(rig.root, { text: m.text });
    });
    conn.on('emote', (m) => {
      const rig = this.rigOf(m.from);
      if (!rig) return;
      rig.playEmote(m.emote, this.timer.getElapsed());
      showBubble(rig.root, { emote: m.emote });
    });
    conn.on('error', (m) => {
      if (this.lobby) toast(this.ui, m.message);
    });
  }

  private rigOf(playerId: string): CharacterRig | undefined {
    return playerId === this.me ? this.player.rig : this.remotes.rig(playerId);
  }

  private updatePlayerCount(): void {
    if (this.lobby) this.hud.setPlayerCount(this.remotes.count + 1, this.lobby.capacity);
  }

  /** Put every seated player (including us) in the right chair. */
  private applySeats(): void {
    const seatOf = new Map<string, { seat: Seat; table: TableInfo }>();
    for (const table of this.tables.values()) {
      const model = this.casino.tables.get(table.id);
      if (!model) continue;
      table.occupants.forEach((id, i) => {
        const pos = model.seats[i];
        if (!id || !pos) return;
        const rotY = Math.atan2(model.layout.x - pos.x, model.layout.z - pos.z);
        seatOf.set(id, { seat: { x: pos.x, z: pos.z, rotY }, table });
      });
    }
    const now = performance.now();
    for (const id of this.remotes.ids())
      this.remotes.setSeat(id, seatOf.get(id)?.seat ?? null, now);
    const mine = this.me ? seatOf.get(this.me) : undefined;
    if (!!mine !== this.player.seated) {
      this.player.seatAt(mine?.seat ?? null);
      this.orbit.setShot(mine ? this.tableShot(mine.table.id, mine.seat) : null);
    }
    this.hud.setSeated(mine?.table.name ?? null);
  }

  /** Over-the-shoulder view of a table from a seat, looking at the felt. */
  private tableShot(tableId: string, seat: Seat): CameraShot {
    const layout = this.casino.tables.get(tableId)!.layout;
    const toTable = new THREE.Vector3(layout.x - seat.x, 0, layout.z - seat.z).normalize();
    const slots = layout.game === 'slots';
    const back = slots ? 2.2 : 2.6;
    const up = slots ? 2.9 : 4.2;
    const position = new THREE.Vector3(seat.x, up, seat.z).addScaledVector(toTable, -back);
    const lookAt = slots
      ? new THREE.Vector3(layout.x, 1.9, layout.z)
      : new THREE.Vector3(layout.x, 1.0, layout.z).addScaledVector(toTable, -0.4);
    return { position, lookAt };
  }

  // ---------------------------------------------------------------- per frame

  private frame(timestamp: number): void {
    this.timer.update(timestamp);
    const dt = Math.min(this.timer.getDelta(), 0.05);
    const time = this.timer.getElapsed();
    const inLobby = this.lobby !== null;

    const look = this.input.consumeLook();
    if (inLobby && !this.orbit.inShot) this.orbit.look(look.dx, look.dy, look.wheel);
    else this.orbit.state.yaw += dt * 0.15; // slow showcase spin behind the menu

    this.player.update(this.input, this.orbit.state.yaw, time, dt);
    const focus = this.player.focus;
    this.orbit.update(new THREE.Vector3(focus.x, inLobby ? 2.2 : 1.6, focus.z), dt);

    if (inLobby) this.lobbyFrame(dt);
    else this.prompt.show(undefined);

    this.remotes.update(performance.now(), time);
    this.casino.update(time, dt);
    this.outline.render(this.scene, this.camera);
  }

  private lobbyFrame(dt: number): void {
    const conn = this.conn;
    if (!conn) return;
    if (this.player.seated) {
      this.prompt.show(undefined);
      if (this.input.wasPressed('Escape')) conn.send({ type: 'stand' });
      return;
    }
    const near = findNearest(this.interactions, this.player.x, this.player.z);
    this.prompt.show(near);
    if (near && this.input.wasPressed('KeyE')) conn.send({ type: 'sit', tableId: near.id });

    // Send our position at the server's tick rate, only when it changed.
    this.sendTimer += dt;
    if (this.sendTimer >= 1 / SEND_RATE) {
      this.sendTimer = 0;
      const { x, z, rotY } = this.player;
      const last = this.lastSent;
      if (x !== last.x || z !== last.z || Math.abs(rotY - last.rotY) > 0.01) {
        conn.send({ type: 'move', x, z, rotY, seq: ++this.seq });
        this.lastSent = { x, z, rotY };
      }
    }
  }
}
