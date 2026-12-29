import {
  SLAP_COOLDOWN_MS,
  SLAP_DOWN_MS,
  SLAP_REACH,
  slapLanding,
  BAR,
  BITE_COOLDOWN_MS,
  bitesOf,
  SEAT_REACH,
  DRINKS,
  ECONOMY,
  afterSip,
  findFood,
  MART_STALL,
  MAX_UNSCRATCHED,
  SCRATCH_TICKETS,
  MOD_SPEED,
  landing,
  offField,
  SLAP_THROW,
  slapDamage,
  slapThrowScale,
  SPORTS_LIMITS,
  drawPrize,
  scratchGrid,
  type ScratchTicketId,
  levelAt,
  priceLook,
  shopFor,
  type LookChanges,
  type LookField,
  type ShopKind,
  SHOP_CATALOG,
  type LookPart,
  walkSpeedFactor,
  type DrinkId,
  PROTOCOL_VERSION,
  type Avatar,
  keepToGround,
  levelOf,
  swimming,
  tryMove,
  type Circle,
  type OnLevel,
  parseClientMessage,
  type ClientMessage,
  type ErrorCode,
  pedestrians,
  pedestrianPose,
  shiftTo,
} from '@chip-chums/shared';
import type { PlayerAccount } from './accounts/account';
import { AccountService } from './accounts/service';
import { TransferCodes } from './accounts/transfer';
import { randomHex, randomInt, randomUUID } from './random';
import { MemoryAccountStore } from './accounts/memoryStore';
import type { AccountStore } from './accounts/types';
import { SERVER_CONFIG } from './config';
import { Boats } from './boats';
import { Airfield } from './cars/airfield';
import { CarLot } from './cars/carLot';
import { Pier } from './pier';
import { RangeKeeper } from './range';
import { PaintballArena } from './paintball';
import { Combat } from './combat';
import { BodyKeeper, FOOD_HEALTH_PER_CASH } from './body';
import { HomeKeeper } from './homes';
import { ModTools } from './mods';
import { Lobby } from './lobby';
import { LobbyManager } from './lobbyManager';
import { NpcDirector } from './npc/director';
import type { Random } from './npc/strategy';
import { Session, type Transport } from './session';
import type { OddsFeed } from './sports/oddsApi';
import { Sportsbook, toBet } from './sports/sportsbook';

export interface GameServerOptions {
  /** Clock in milliseconds; injectable so tests can control time. */
  now?: () => number;
  /** ID generator; injectable for readable test output. */
  newId?: () => string;
  startingChips?: number;
  /** Override lobby creation (capacity, deterministic invite codes) in tests. */
  lobbies?: LobbyManager;
  /** Fill lobbies with NPC patrons. Off by default so tests stay deterministic. */
  npcs?: boolean;
  /** Random source for NPC behaviour; injectable for reproducible tests. */
  random?: Random;
  /** Where accounts are saved. Defaults to a throwaway in-memory database. */
  store?: AccountStore;
  /** Where the sportsbook gets real games and odds (none: the sportsbook is closed). */
  sportsFeed?: OddsFeed | null;
  /** The accounts that get the mod menu (nobody, unless the server's told). */
  mods?: ReadonlySet<string>;
}

/** Jumps are only for show; this keeps a held Space bar from flooding the lobby. */
export const JUMP_COOLDOWN_MS = 600;

/**
 * The authoritative game server, independent of any network library.
 *
 * The transport layer (see wsServer.ts) calls connect / receive / disconnect
 * and tick; everything else (validation, lobbies, games) happens here. Keeping
 * sockets out of this class means almost all server behaviour can be unit
 * tested with fake transports and a fake clock.
 */
/** What you can't do from behind the wheel. */
const IN_CAR_BLOCKED = new Set<ClientMessage['type']>([
  'takeKeys',
  'slap',
  'punch',
  'shoot',
  'buyGun',
  'move',
  'jump',
  'sit',
  'nudge',
  'perch',
  'rideWheel',
  'pierLadder',
  'ringStart',
  'buyDrink',
  'restyle',
  'buyLook',
  'buyFood',
  'buyTicket',
  'exchange',
  'sportsBet',
  'gymStart',
  'buyShake',
  'startMission',
  'vault',
]);

export class GameServer {
  readonly sessions = new Map<string, Session>();

  /** Connected real players (NPC patrons aren't counted). */
  get playerCount(): number {
    let n = 0;
    for (const s of this.sessions.values()) if (!s.isNpc) n++;
    return n;
  }
  readonly lobbies: LobbyManager;
  protected readonly now: () => number;
  private readonly newId: () => string;
  private readonly startingChips: number;
  private readonly npcsEnabled: boolean;
  private readonly random: Random;
  /** One NPC director per lobby (only when NPCs are enabled). */
  readonly npcDirectors = new Map<string, NpcDirector>();
  readonly accounts: AccountService;
  readonly transferCodes = new TransferCodes();
  readonly sports: Sportsbook;
  /** Players who've looked at the sportsbook: sent the new board when the odds change. */
  private readonly sportsWatchers = new Set<Session>();
  private lastSaveAt = 0;
  private readonly mods: ModTools;

  constructor(options: GameServerOptions = {}) {
    this.npcsEnabled = options.npcs ?? false;
    this.random = options.random ?? Math.random;
    this.now = options.now ?? Date.now;
    this.newId = options.newId ?? randomUUID;
    this.startingChips = options.startingChips ?? ECONOMY.startingChips;
    this.lobbies = options.lobbies ?? new LobbyManager({ newId: this.newId, now: this.now });
    this.accounts = new AccountService(
      options.store ?? new MemoryAccountStore(),
      this.newId,
      this.startingChips,
    );
    this.mods = new ModTools(options.mods ?? new Set(), {
      refuse: (session, why) => this.fail(session, 'illegal_action', why),
      log: (session, chipsDelta, cashDelta) => {
        const id = session.account.id;
        if (id) this.accounts.store.log(id, 'mod', chipsDelta, cashDelta, this.now());
      },
      stuck: (session) => this.modStuck(session),
      landing: (session, at) => {
        const lobby = this.lobbyOf(session);
        return lobby ? landing(lobby.layout, at) : null;
      },
      moveTo: (session, at) => this.modMove(session, at),
      heal: (session) => this.body.heal(session, Infinity),
      status: (session) => this.broadcastDrink(session),
      rested: (session) => {
        const lobby = this.lobbyOf(session);
        if (!lobby) return;
        this.carsFor(lobby).jobs.clearRests(session);
        this.carsFor(lobby).missions.clearRests(session);
      },
      sky: (session, { hour, weather }) => {
        const lobby = this.lobbyOf(session);
        if (!lobby) return;
        lobby.sky = {
          shift: hour === undefined ? lobby.sky.shift : shiftTo(this.now(), hour),
          weather: weather === undefined ? lobby.sky.weather : weather === 'auto' ? null : weather,
        };
        lobby.broadcast({ type: 'sky', ...lobby.sky });
      },
    });
    this.lastSaveAt = this.now();
    this.sports = new Sportsbook(
      this.accounts.store,
      options.sportsFeed ?? null,
      this.newId,
      (ids) => {
        for (const s of this.sessions.values())
          if (s.account.id && ids.has(s.account.id) && s.account.owner === s) this.payOutSports(s);
      },
      () => {
        for (const s of this.sportsWatchers) this.sendSportsBoard(s);
      },
    );
  }

  /** Bets are waiting on games (so a sleeping server should wake now and then to settle them). */
  get sportsWaiting(): boolean {
    return this.sports.waiting;
  }

  /** Settle any sports bets whose games are over (fetching the scores if due). */
  async settleSports(): Promise<void> {
    await this.sports.settle(this.now());
  }

  connect(transport: Transport): Session {
    const session = new Session(this.newId(), this.startingChips, transport, this.now());
    this.sessions.set(session.id, session);
    return session;
  }

  disconnect(session: Session): void {
    this.payTickets(session);
    this.sportsWatchers.delete(session);
    this.leaveLobby(session);
    this.sessions.delete(session.id);
    // The account stays in memory until it's saved and has nothing on a table.
    if (session.account.owner === session) session.account.owner = null;
  }

  /** Save every changed account now. */
  saveAccounts(): number {
    this.lastSaveAt = this.now();
    return this.accounts.flush((account) => this.inPlay(account), this.now());
  }

  /** Save everything and close the database (process shutdown). */
  shutdown(): void {
    this.saveAccounts();
    this.accounts.store.close();
  }

  /** Chips an account has on any table right now. */
  private inPlay(account: PlayerAccount): number {
    let total = 0;
    for (const lobby of this.lobbies.lobbies.values()) {
      for (const table of lobby.tables.values()) total += table.inPlay(account);
    }
    return total;
  }

  /** Handle one raw message from a client. Never throws. */
  receive(session: Session, raw: string): void {
    if (!session.limiter.take(this.now())) {
      session.strikes++;
      if (session.strikes === 1) this.fail(session, 'rate_limited', 'Slow down! Too many messages');
      if (session.strikes >= SERVER_CONFIG.floodDisconnectAfter) session.close(4008, 'flooding');
      return;
    }
    session.strikes = 0;
    const parsed = parseClientMessage(raw);
    if (!parsed.ok) return this.fail(session, 'bad_message', parsed.error);
    const message = parsed.message;

    if (message.type === 'hello') return this.onHello(session, message);
    if (message.type === 'ping') {
      return session.send({ type: 'pong', t: message.t, serverTime: this.now() });
    }
    if (!session.ready) return this.fail(session, 'not_ready', 'Say hello first');

    try {
      this.handle(session, message);
    } catch (error) {
      // A bug in one handler must never take down the server for everyone.
      console.error('Unhandled error while processing', message.type, error);
      this.fail(session, 'bad_message', 'Something went wrong handling that message');
    }
  }

  private tickCount = 0;

  /** Called on a fixed interval by the transport layer. */
  tick(): void {
    this.tickCount++;
    const now = this.now();
    this.range.tick(now);
    for (const lobby of [...this.lobbies.lobbies.values()]) {
      for (const table of lobby.tables.values()) table.update(now);
      if (this.npcsEnabled) this.directorFor(lobby).tick(now);
      this.carsFor(lobby).tick(now);
      this.airfields.get(lobby.id)?.tick(now);
      this.fleets.get(lobby.id)?.tick(now);
      this.paintballs.get(lobby.id)?.tick(now);
      this.piers.get(lobby.id)?.tick(now);
      if (this.tickCount % SERVER_CONFIG.tickRate === 0) {
        this.body.tick(lobby.members.values());
        this.homes.get(lobby.id)?.tick();
      }
      this.broadcastPositions(lobby);
    }
    if (now - this.lastSaveAt >= SERVER_CONFIG.saveIntervalMs) this.saveAccounts();
    void this.sports.update(now);
  }

  /** Rounds at Chip Range. */
  private readonly range = new RangeKeeper({
    now: () => this.now(),
    fail: (session, code, message) => this.fail(session, code, message),
    others: (session, message) => {
      for (const m of this.lobbyOf(session)?.members.values() ?? [])
        if (m !== session) m.send(message);
    },
    log: (session, cashDelta) => {
      const id = session.account.id;
      if (id) this.accounts.store.log(id, 'range', 0, cashDelta, this.now());
    },
  });

  /** The big wheel and the ring toss, per lobby. */
  private readonly piers = new Map<string, Pier>();
  private pierFor(lobby: Lobby): Pier {
    let pier = this.piers.get(lobby.id);
    if (!pier) {
      pier = new Pier(lobby, {
        now: () => this.now(),
        fail: (session, code, message) => this.fail(session, code, message),
        log: (session, cashDelta) => {
          const id = session.account.id;
          if (id) this.accounts.store.log(id, 'pier', 0, cashDelta, this.now());
        },
        busy: (session) => {
          if (session.carId) return 'Get out of the car first';
          if (session.tableId || session.perchId) return 'Stand up first';
          if (session.asleep(this.now()) || this.now() < session.knockedUntil)
            return 'Get up first';
          const cars = this.carsFor(lobby);
          if (cars.jobs.carrying(session)) return 'Put down what you’re carrying first';
          return cars.police.stars(session.id) ? 'Not with the police after you!' : null;
        },
      });
      this.piers.set(lobby.id, pier);
    }
    return pier;
  }

  // ---------------------------------------------------------------- cars

  private readonly carLots = new Map<string, CarLot>();
  /** Health, fainting and workouts (see body.ts). */
  private readonly body = new BodyKeeper({
    now: () => this.now(),
    fail: (session, code, message) => this.fail(session, code, message),
    broadcast: (session, message) => this.lobbyOf(session)?.broadcast(message),
    log: (session, kind, cashDelta) => {
      const id = session.account.id;
      if (id) this.accounts.store.log(id, kind, 0, cashDelta, this.now());
    },
    fainted: (session) => {
      const lobby = this.lobbyOf(session);
      if (lobby) this.carsFor(lobby).missions.fail(session, 'You were knocked out');
    },
  });
  /** Splat Park's paintball match, per lobby (made when someone first signs up). */
  private readonly paintballs = new Map<string, PaintballArena>();
  private paintballFor(lobby: Lobby): PaintballArena {
    let arena = this.paintballs.get(lobby.id);
    if (!arena) {
      arena = new PaintballArena(lobby, {
        now: () => this.now(),
        fail: (session, code, message) => this.fail(session, code, message),
        log: (session, cashDelta) => {
          const id = session.account.id;
          if (id) this.accounts.store.log(id, 'paintball', 0, cashDelta, this.now());
        },
      });
      this.paintballs.set(lobby.id, arena);
    }
    return arena;
  }

  /** Players' homes, per lobby. */
  private readonly homes = new Map<string, HomeKeeper>();
  private homesFor(lobby: Lobby): HomeKeeper {
    let homes = this.homes.get(lobby.id);
    if (!homes) {
      homes = new HomeKeeper(lobby, {
        now: () => this.now(),
        fail: (session, code, message) => this.fail(session, code, message),
        log: (session, cashDelta) => {
          const id = session.account.id;
          if (id) this.accounts.store.log(id, 'home', 0, cashDelta, this.now());
        },
        cars: this.carsFor(lobby),
        status: (session) => this.broadcastDrink(session),
        serve: (session, from, item) => this.serve(lobby, session, from, item),
        rested: (session) => this.body.heal(session, Infinity),
      });
      this.homes.set(lobby.id, homes);
    }
    return homes;
  }

  /** The aircraft at each lobby's airfield. */
  private readonly airfields = new Map<string, Airfield>();
  private airfieldFor(lobby: Lobby): Airfield {
    let field = this.airfields.get(lobby.id);
    if (!field) {
      field = new Airfield(lobby, {
        now: () => this.now(),
        fail: (session, code, message) => this.fail(session, code, message),
        log: (session, cashDelta) => {
          const id = session.account.id;
          if (id) this.accounts.store.log(id, 'aircraft', 0, cashDelta, this.now());
        },
        cars: this.carsFor(lobby),
      });
      this.airfields.set(lobby.id, field);
    }
    return field;
  }

  /** The boats at each lobby's pier. */
  private readonly fleets = new Map<string, Boats>();
  private boatsFor(lobby: Lobby): Boats {
    let boats = this.fleets.get(lobby.id);
    if (!boats) {
      boats = new Boats(lobby, {
        now: () => this.now(),
        fail: (session, code, message) => this.fail(session, code, message),
        log: (session, cashDelta) => {
          const id = session.account.id;
          if (id) this.accounts.store.log(id, 'boat', 0, cashDelta, this.now());
        },
        cars: this.carsFor(lobby),
      });
      this.fleets.set(lobby.id, boats);
    }
    return boats;
  }

  /** The cars in a lobby (made the first time someone needs them). */
  carsFor(lobby: Lobby): CarLot {
    let lot = this.carLots.get(lobby.id);
    if (!lot) {
      lot = new CarLot(lobby, {
        now: () => this.now(),
        fail: (session, code, message) => this.fail(session, code, message),
        log: (session, kind, cashDelta) => {
          const id = session.account.id;
          if (id) this.accounts.store.log(id, kind, 0, cashDelta, this.now());
        },
        recordTime: (session, track, ms) => {
          // Guests and the computer's players aren't saved, so they don't make the boards.
          const id = session.account.id;
          if (id) this.accounts.store.recordRaceTime(track, id, ms, this.now());
        },
        hurt: (session, amount) => this.body.hurt(session, amount),
        ashore: (session) => this.fleets.get(lobby.id)?.seize(session),
        bests: (track, limit) =>
          this.accounts.store.raceBests(track, limit).map(({ name, ms }) => ({ name, ms })),
      });
      lot.traffic.on = this.npcsEnabled;
      this.carLots.set(lobby.id, lot);
    }
    return lot;
  }

  // ---------------------------------------------------------------- NPC patrons

  private directorFor(lobby: Lobby): NpcDirector {
    let director = this.npcDirectors.get(lobby.id);
    if (!director) {
      director = new NpcDirector(
        lobby,
        {
          now: () => this.now(),
          // NPCs act through the same entry point (and validation) as real players.
          receive: (session, message) => this.receive(session, JSON.stringify(message)),
          addNpc: (l, name, avatar, chips, deliver, quiet) =>
            this.addNpc(l, name, avatar, chips, deliver, quiet),
          announce: (session) => {
            const lobby = this.lobbyOf(session);
            lobby?.broadcast({ type: 'playerJoined', player: Lobby.snapshot(session) }, session.id);
          },
          removeNpc: (session) => this.disconnect(session),
        },
        this.random,
      );
      this.npcDirectors.set(lobby.id, director);
    }
    return director;
  }

  /**
   * Create a socket-less NPC session and walk it into a lobby through the
   * normal join path. `quiet`: don't tell anyone yet (it's about to be placed
   * somewhere; announce it afterwards).
   */
  private addNpc(
    lobby: Lobby,
    name: string,
    avatar: Avatar,
    chips: number,
    deliver: (message: Parameters<Session['send']>[0]) => void,
    quiet = false,
  ): Session | null {
    const session = new Session(
      this.newId(),
      chips,
      { send: () => {}, close: () => {}, deliver },
      this.now(),
    );
    session.isNpc = true;
    session.name = name;
    session.avatar = avatar;
    this.sessions.set(session.id, session);
    this.joinLobby(session, lobby, !quiet);
    if (session.lobbyId !== lobby.id) {
      this.sessions.delete(session.id);
      return null;
    }
    return session;
  }

  /**
   * Send everyone in the lobby the latest positions of players who moved.
   * Batching per tick (instead of relaying every move instantly) caps the
   * bandwidth: one message per player per tick, however often clients send.
   */
  private broadcastPositions(lobby: Lobby): void {
    if (lobby.moved.size === 0) return;
    const round = (n: number) => Math.round(n * 100) / 100;
    const players = [...lobby.moved]
      .map((id) => lobby.members.get(id))
      .filter((m): m is Session => m !== undefined)
      .map((m) => ({
        id: m.id,
        x: round(m.x),
        z: round(m.z),
        rotY: round(m.rotY),
        level: m.level,
      }));
    lobby.moved.clear();
    if (players.length) lobby.broadcast({ type: 'positions', tick: this.tickCount, players });
  }

  /**
   * Validate a movement update. The client moves its own character
   * immediately (so controls feel instant) and the server checks the result:
   * a move that is too far for the time elapsed, leaves the room, or ends
   * inside a table is refused, and the client is snapped back.
   */
  private onMove(session: Session, message: Extract<ClientMessage, { type: 'move' }>): void {
    const lobby = this.lobbyOf(session);
    if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
    if (session.tableId || session.perchId) return; // seated players don't walk

    const now = this.now();
    const correct = () =>
      session.send({
        type: 'correction',
        seq: message.seq,
        x: session.x,
        z: session.z,
        level: session.level,
      });
    if (session.asleep(now)) return correct();
    // Flying through the air, or flat on your back: the server already put you where you land.
    if (now < session.knockedUntil) return;
    const elapsed = Math.max(now - session.lastMoveAt, 1000 / SERVER_CONFIG.tickRate) / 1000;
    // Drunk critters walk slower; the client slows down by the same rule.
    const speed =
      SERVER_CONFIG.maxWalkSpeed *
      walkSpeedFactor(session.drunkLevel(now)) *
      (session.modSpeed ? MOD_SPEED : 1);
    const maxDistance = speed * elapsed + SERVER_CONFIG.moveTolerance;
    const area = this.homesFor(lobby).areaOf(session);
    const target = keepToGround(area, message.x, message.z, session.level);
    const distance = Math.hypot(target.x - session.x, target.z - session.z);
    // The same rule the client walks by: walls, obstacles on this floor, stair railings.
    const next = tryMove(area, session, target.x, target.z);
    if (distance > maxDistance || !next) return correct();
    if (!session.homeOf && next.level === 0 && swimming(next.x, next.z))
      this.body.swam(session, distance);
    session.x = next.x;
    session.z = next.z;
    session.level = next.level;
    session.rotY = message.rotY;
    session.lastMoveAt = now;
    lobby.moved.add(session.id);
    // Walked off the firing line: that's the round over.
    if (this.range.awayFromLane(session)) this.range.done(session);
    // Walked off the paintball field: out of the match.
    const arena = this.paintballs.get(lobby.id);
    if (arena?.playing(session) && offField(session)) arena.leave(session);
    // Off the gym machine: the set's off.
    this.body.moved(session);
  }

  /** Route a validated message from a ready player. */
  protected handle(session: Session, message: ClientMessage): void {
    if (session.carId && IN_CAR_BLOCKED.has(message.type)) {
      // Behind the wheel your feet are on the pedals: walking and jumping just don't happen.
      if (message.type === 'move' || message.type === 'jump') return;
      return this.fail(session, 'illegal_action', 'Get out of the car first');
    }
    switch (message.type) {
      case 'enterCar':
      case 'exitCar':
      case 'drive':
      case 'honk':
      case 'carCrash':
      case 'carBump':
      case 'stealCar':
      case 'theftResult':
      case 'buyCar':
      case 'useCar':
      case 'sellCar':
      case 'carPlates':
      case 'carWork':
      case 'joinRace':
      case 'joinCup':
      case 'joinTrial':
      case 'leaveRace':
      case 'startJob':
      case 'quitJob':
      case 'startMission':
      case 'quitMission':
      case 'vault':
      case 'takeKeys':
      case 'deliverMail':
      case 'moveTake':
      case 'movePut': {
        const lobby = this.lobbyOf(session);
        if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
        // A crash knocks the driver about a bit.
        if (message.type === 'carCrash' && session.carId) this.body.crashed(session);
        return this.carsFor(lobby).handle(session, message);
      }
      case 'boardAircraft':
      case 'buyAircraft':
      case 'fly':
      case 'leaveAircraft':
      case 'crashAircraft':
      case 'chute':
      case 'chuteDown':
      case 'jumpOff': {
        const lobby = this.lobbyOf(session);
        if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
        return this.airfieldFor(lobby).handle(session, message);
      }
      case 'boardBoat':
      case 'buyBoat':
      case 'sail':
      case 'leaveBoat': {
        const lobby = this.lobbyOf(session);
        if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
        return this.boatsFor(lobby).handle(session, message);
      }
      case 'homeBuy':
      case 'homeEnter':
      case 'homeExit':
      case 'homeItem':
      case 'homeArrange':
      case 'homeStyle':
      case 'homeLock':
      case 'homeOutfit':
      case 'homeSleep':
      case 'homeTv':
      case 'homeSnack':
      case 'homeCook':
      case 'homeDrive':
      case 'homePark': {
        const lobby = this.lobbyOf(session);
        if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
        return this.homesFor(lobby).handle(session, message);
      }
      case 'mod':
        return this.mods.handle(session, message.command);
      case 'joinPublic':
        return this.joinLobby(session, this.lobbies.findPublic());
      case 'createPrivate':
        return this.joinLobby(session, this.lobbies.createPrivate(session.name!));
      case 'joinPrivate': {
        const lobby = this.lobbies.findByInvite(message.invite);
        if (!lobby)
          return this.fail(session, 'lobby_not_found', 'That invite code doesn’t match any lobby');
        return this.joinLobby(session, lobby);
      }
      case 'leaveLobby':
        this.leaveLobby(session);
        return session.send({ type: 'lobbyLeft' });
      case 'move':
        return this.onMove(session, message);
      case 'sit':
        if (session.asleep(this.now()))
          return this.fail(session, 'illegal_action', 'You’re napping');
        if (session.perchId) return this.fail(session, 'illegal_action', 'Stand up first');
        return this.onSit(session, message.tableId);
      case 'nudge':
        if (session.asleep(this.now()))
          return this.fail(session, 'illegal_action', 'You’re napping');
        if (session.perchId) return this.fail(session, 'illegal_action', 'Stand up first');
        return this.onNudge(session, message.tableId);
      case 'buyDrink':
        return this.onBuyDrink(session, message.drink);
      case 'sip':
        return this.onSip(session);
      case 'bite':
        return this.onBite(session);
      case 'putDown':
        if (!session.drink && !session.food) return;
        session.drink = null;
        session.food = null;
        return this.broadcastDrink(session);
      case 'restyle':
        return this.onRestyle(session, message.part, message.color);
      case 'buyTicket':
        return this.onBuyTicket(session, message.ticket);
      case 'sportsBoard':
        this.sportsWatchers.add(session);
        return this.sendSportsBoard(session);
      case 'sportsBet':
        return this.onSportsBet(session, message.picks, message.stake);
      case 'claimTicket':
        return this.onClaimTicket(session, message.ticketId);
      case 'buyFood':
        return this.onBuyFood(session, message.stall, message.item);
      case 'buyLook':
        return this.onBuyLook(session, message.changes as LookChanges);
      case 'getTransferCode': {
        const id = session.account.id;
        if (!id) return this.fail(session, 'illegal_action', 'This account can’t be transferred');
        return session.send({ type: 'transferCode', ...this.transferCodes.issue(id, this.now()) });
      }
      case 'stand':
        if (session.perchId) return this.unperch(session);
        if (!session.tableId) return this.fail(session, 'not_seated', 'You are not seated');
        return this.standUp(session);
      case 'perch':
        return this.onPerch(session, message.seatId);
      case 'tableAction': {
        const lobby = this.lobbyOf(session);
        const table = lobby?.tables.get(message.tableId);
        if (!table || session.tableId !== table.id) {
          return this.fail(session, 'not_seated', 'Sit at that table first');
        }
        if (message.action.game !== table.game) {
          return this.fail(session, 'illegal_action', `That is not a ${message.action.game} table`);
        }
        const error = table.handleAction(session, message.action.action);
        if (error) this.fail(session, error.code, error.message);
        return;
      }
      case 'chat': {
        const lobby = this.lobbyOf(session);
        if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby to chat');
        return lobby.broadcast({
          type: 'chat',
          from: session.id,
          name: session.name!,
          text: message.text,
        });
      }
      case 'exchange':
        return this.onExchange(session, message.direction, message.amount);
      case 'getProfile': {
        this.saveAccounts(); // so the leaderboard includes everyone's latest balance
        const { account } = session;
        return session.send({
          type: 'profile',
          name: session.name!,
          accountId: account.id,
          stats: account.stats,
          leaderboard: this.accounts.leaderboard(10, account.id),
        });
      }
      case 'jump':
        return this.onJump(session);
      case 'rideWheel':
      case 'pierLadder':
      case 'ringStart':
      case 'ringThrow':
      case 'ringDone': {
        const lobby = this.lobbyOf(session);
        if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
        const pier = this.pierFor(lobby);
        if (message.type === 'rideWheel') return pier.ride(session);
        if (message.type === 'pierLadder') return pier.ladder(session);
        if (message.type === 'ringStart') return pier.start(session);
        if (message.type === 'ringDone') return pier.finish(session);
        return pier.throwRing(session, message.aim, message.power);
      }
      case 'rangeStart':
        if (!this.lobbyOf(session)) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
        return this.range.start(session, message.lane);
      case 'gymStart':
        return this.body.start(session, message.spot);
      case 'gymDone':
        return this.body.done(session, message.reps);
      case 'buyShake':
        return this.body.shake(session);
      case 'paintJoin': {
        const lobby = this.lobbyOf(session);
        return lobby && this.paintballFor(lobby).join(session);
      }
      case 'paintLeave': {
        const lobby = this.lobbyOf(session);
        return lobby && this.paintballs.get(lobby.id)?.leave(session);
      }
      case 'paintCrouch': {
        const lobby = this.lobbyOf(session);
        return lobby && this.paintballs.get(lobby.id)?.crouch(session, message.on);
      }
      case 'paintShot': {
        const lobby = this.lobbyOf(session);
        return (
          lobby &&
          this.paintballs.get(lobby.id)?.shoot(session, message.yaw, message.pitch, message.seen)
        );
      }
      case 'rangeShot':
        return this.range.shot(session, message.t, message.hit);
      case 'rangeDone':
        return this.range.done(session);
      case 'slap':
        return this.onSlap(session, message.targetId);
      case 'punch':
        return this.combat.punch(session, message.targetId);
      case 'buyGun':
        return this.combat.buy(session, message.gun);
      case 'drawGun':
        return this.combat.draw(session, message.gun);
      case 'shoot':
        return this.combat.shoot(session, message.yaw, message.ends, message.hits);
      case 'emote': {
        const lobby = this.lobbyOf(session);
        if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
        return lobby.broadcast({ type: 'emote', from: session.id, emote: message.emote });
      }
      default:
        return this.fail(session, 'bad_message', `Unsupported message: ${message.type}`);
    }
  }

  /** Why a mod can't be moved right now, if they can't. */
  private modStuck(session: Session): string | null {
    const lobby = this.lobbyOf(session);
    if (!lobby) return 'Join a lobby first';
    if (session.carId) return 'Get out of the car first';
    if (session.tableId || session.perchId) return 'Stand up first';
    if (session.asleep(this.now()) || this.now() < session.knockedUntil) return 'Get up first';
    if (this.carsFor(lobby).jobs.carrying(session)) return 'Put down what you’re carrying first';
    if (this.paintballs.get(lobby.id)?.playing(session)) return 'Leave the paintball match first';
    return null;
  }

  private modMove(
    session: Session,
    at: { x: number; z: number; rotY: number; level: number },
  ): void {
    const lobby = this.lobbyOf(session);
    if (!lobby) return;
    if (session.homeOf) this.homesFor(lobby).takeAway(session, at);
    session.x = at.x;
    session.z = at.z;
    session.rotY = at.rotY;
    session.level = at.level;
    session.lastMoveAt = this.now();
    lobby.moved.add(session.id);
    session.send({ type: 'modMoved', ...at });
    if (this.range.awayFromLane(session)) this.range.done(session);
    this.body.moved(session);
  }

  /** Is the player on the same floor as something, and within reach of it? */
  private within(
    at: { x: number; z: number; level: number },
    thing: Circle | (OnLevel & { x: number; z: number }),
    reach: number,
  ): boolean {
    return (
      levelOf(thing) === at.level &&
      Math.hypot(at.x - thing.x, at.z - thing.z) <= reach + SERVER_CONFIG.moveTolerance
    );
  }

  protected lobbyOf(session: Session): Lobby | undefined {
    return session.lobbyId ? this.lobbies.lobbies.get(session.lobbyId) : undefined;
  }

  /** Trade cash for chips (or back) at the cashier. You have to be standing at the counter. */
  private onExchange(session: Session, direction: 'buyChips' | 'cashOut', amount: number): void {
    const lobby = this.lobbyOf(session);
    if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
    if (session.tableId) return this.fail(session, 'illegal_action', 'Stand up first');
    const cashier = lobby.layout.stations.find((s) => s.kind === 'cashier');
    if (!cashier || !this.within(session, cashier, cashier.interactRadius)) {
      return this.fail(session, 'too_far', 'Walk up to the cashier first');
    }
    const error = this.accounts.exchange(session.account, direction, amount, this.now());
    if (error) {
      const code = error.includes('don’t have') ? 'insufficient_chips' : 'illegal_action';
      return this.fail(session, code, error);
    }
    session.send({ type: 'exchanged', direction, amount });
  }

  /**
   * Sit on a bar stool or couch. Like a table seat, the server keeps the spot
   * you were standing on; clients draw you on the seat, and standing up puts
   * you back where you were, so you never get stuck inside furniture.
   */
  private onPerch(session: Session, seatId: string): void {
    const lobby = this.lobbyOf(session);
    if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
    if (session.tableId || session.perchId)
      return this.fail(session, 'illegal_action', 'Stand up first');
    if (session.asleep(this.now())) return this.fail(session, 'illegal_action', 'You’re napping');
    const seat = this.homesFor(lobby)
      .areaOf(session)
      .seats.find((s) => s.id === seatId);
    if (!seat) return this.fail(session, 'illegal_action', 'No such seat');
    if (!this.within(session, seat, SEAT_REACH)) {
      return this.fail(session, 'too_far', 'Walk closer to sit down');
    }
    if (lobby.perchedOn(seatId))
      return this.fail(session, 'illegal_action', 'Someone’s sitting there');
    session.perchId = seatId;
    lobby.broadcast({ type: 'perched', playerId: session.id, seatId });
  }

  /** A hop, for show. Not while seated or napping, and at most every 600 ms. */
  private onJump(session: Session): void {
    const lobby = this.lobbyOf(session);
    if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
    const now = this.now();
    if (session.tableId || session.perchId || session.asleep(now)) return;
    if (now < session.knockedUntil) return;
    if (now - session.lastJumpAt < JUMP_COOLDOWN_MS) return;
    session.lastJumpAt = now;
    for (const member of lobby.members.values())
      if (member !== session) member.send({ type: 'jumped', playerId: session.id });
  }

  /** Slap the player beside you: they go flying (see slap.ts). */
  private onSlap(session: Session, targetId: string): void {
    const lobby = this.lobbyOf(session);
    if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
    const now = this.now();
    if (session.tableId || session.perchId)
      return this.fail(session, 'illegal_action', 'Stand up first');
    if (session.asleep(now) || now < session.knockedUntil) return;
    if (now - session.lastSlapAt < SLAP_COOLDOWN_MS) return;
    if (targetId.startsWith('townie-')) return this.slapTownie(session, lobby, targetId, now);
    if (targetId.startsWith('police-')) {
      const reach = SLAP_THROW * slapThrowScale(this.body.strength(session));
      if (!this.carsFor(lobby).police.slapped(session, targetId, reach))
        return this.fail(session, 'too_far', 'Get closer');
      session.lastSlapAt = now;
      return;
    }
    const target = lobby.members.get(targetId);
    if (!target || target === session)
      return this.fail(session, 'illegal_action', 'Nobody there to slap');
    if (target.carId) return this.fail(session, 'illegal_action', 'They’re in a car');
    if (target.tableId || target.perchId)
      return this.fail(session, 'illegal_action', 'Not while they’re sitting down or playing');
    if (now < target.knockedUntil) return; // already down: no kicking them
    if (
      target.level !== session.level ||
      Math.hypot(target.x - session.x, target.z - session.z) >
        SLAP_REACH + SERVER_CONFIG.moveTolerance
    )
      return this.fail(session, 'too_far', 'Get closer');
    session.lastSlapAt = now;
    const from = { x: target.x, z: target.z };
    const strength = this.body.strength(session);
    const to = slapLanding(
      this.homesFor(lobby).areaOf(target),
      session,
      target,
      session.rotY,
      SLAP_THROW * slapThrowScale(strength),
    );
    target.x = to.x;
    target.z = to.z;
    target.level = to.level;
    target.knockedUntil = now + SLAP_DOWN_MS;
    target.lastMoveAt = now;
    lobby.moved.add(target.id);
    lobby.broadcast({
      type: 'slapped',
      by: session.id,
      target: target.id,
      from,
      to: { x: to.x, z: to.z },
    });
    // It hurts (more from someone who's been lifting).
    this.body.hurt(target, slapDamage(strength));
  }

  /** When each slapped townsperson is back on their feet (so they can't be slapped again). */
  private readonly townieDownUntil = new Map<string, number>();

  /** Punches and guns (see combat.ts). */
  private readonly combat = new Combat({
    now: () => this.now(),
    fail: (session, code, why) => this.fail(session, code, why),
    log: (session, kind, cashDelta) => {
      const id = session.account.id;
      if (id) this.accounts.store.log(id, kind, 0, cashDelta, this.now());
    },
    lobbyOf: (session) => this.lobbyOf(session),
    police: (lobby) => this.carsFor(lobby).police,
    areaOf: (lobby, session) => this.homesFor(lobby).areaOf(session),
    strength: (session) => this.body.strength(session),
    hurt: (session, amount) => this.body.hurt(session, amount),
    busy: (lobby, session) => this.paintballs.get(lobby.id)?.playing(session) ?? false,
    townieDownUntil: this.townieDownUntil,
    floored: (lobby, by, townie) => this.carsFor(lobby).missions.floored(by, townie),
  });

  /**
   * Slap one of the townsfolk outside. They follow the shared schedule (pedestrianPose), so
   * the server knows where they are; clocks drift a little, so being beside them any time in
   * the last or next couple of seconds counts. Like players: not while sitting or indoors.
   */
  private slapTownie(session: Session, lobby: Lobby, id: string, now: number): void {
    const p = pedestrians().find((t) => t.id === id);
    if (!p || session.level !== 0)
      return this.fail(session, 'illegal_action', 'Nobody there to slap');
    if (now < (this.townieDownUntil.get(id) ?? 0)) return;
    let at: { x: number; z: number } | null = null;
    for (let dt = -2000; dt <= 2000; dt += 250) {
      const pose = pedestrianPose(p, (now + dt) / 1000);
      if (pose.activity !== 'walk' && pose.activity !== 'browse') continue;
      const d = Math.hypot(pose.x - session.x, pose.z - session.z);
      if (
        d <= SLAP_REACH + SERVER_CONFIG.moveTolerance &&
        (!at || d < Math.hypot(at.x - session.x, at.z - session.z))
      )
        at = { x: pose.x, z: pose.z };
    }
    if (!at) return this.fail(session, 'too_far', 'Get closer');
    session.lastSlapAt = now;
    this.townieDownUntil.set(id, now + SLAP_DOWN_MS);
    const to = slapLanding(
      lobby.layout,
      session,
      { ...at, level: 0 },
      session.rotY,
      SLAP_THROW * slapThrowScale(this.body.strength(session)),
    );
    lobby.broadcast({
      type: 'slapped',
      by: session.id,
      target: id,
      from: at,
      to: { x: to.x, z: to.z },
    });
    this.carsFor(lobby).police.crime(session, 'slap');
    this.carsFor(lobby).missions.floored(session, id);
  }

  private unperch(session: Session): void {
    session.perchId = null;
    this.lobbyOf(session)?.broadcast({ type: 'perched', playerId: session.id, seatId: null });
  }

  private onBuyDrink(session: Session, id: DrinkId): void {
    const lobby = this.lobbyOf(session);
    if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
    const now = this.now();
    if (session.asleep(now)) return this.fail(session, 'illegal_action', 'You’re napping');
    if (session.tableId) return this.fail(session, 'illegal_action', 'Stand up first');
    const bar = lobby.layout.stations.find((s) => s.kind === 'bar');
    // On a stool you're where the stool is, not where you stood before sitting.
    const seat = session.perchId ? lobby.layout.seats.find((s) => s.id === session.perchId) : null;
    const at = seat ? { ...seat, level: levelOf(seat) } : session;
    if (!bar || !this.within(at, bar, bar.interactRadius)) {
      return this.fail(session, 'too_far', 'Walk up to the bar first');
    }
    if (session.drink)
      return this.fail(session, 'illegal_action', 'Finish the drink in your hand first');
    if (session.food)
      return this.fail(session, 'illegal_action', 'Finish what you’re eating first');
    const drink = DRINKS[id];
    const { account } = session;
    if (account.cash < drink.price) {
      return this.fail(session, 'insufficient_chips', `A ${drink.name} costs ${drink.price} cash`);
    }
    account.cash -= drink.price;
    if (account.id) this.accounts.store.log(account.id, 'drink', 0, -drink.price, now);
    session.drink = { id, sipsLeft: drink.sips };
    session.send({ type: 'drinkBought', drink: id });
    this.broadcastDrink(session);
  }

  /** Pay the salon or clothing store for a new look; everyone in the lobby sees it. */
  private onRestyle(session: Session, part: LookPart, color: string): void {
    // The older one-color message: the same as a basket with one thing in it.
    this.onBuyLook(session, { [part]: color }, SHOP_CATALOG[part].station);
  }

  /**
   * Buy a basket of look changes at one shop: hair and dye at the salon,
   * clothes and accessories at the clothing store. All or nothing.
   */
  private onBuyLook(session: Session, changes: LookChanges, only?: ShopKind): void {
    const lobby = this.lobbyOf(session);
    if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
    if (session.asleep(this.now())) return this.fail(session, 'illegal_action', 'You’re napping');
    if (session.tableId || session.perchId)
      return this.fail(session, 'illegal_action', 'Stand up first');
    const fields = Object.keys(changes) as LookField[];
    if (!fields.length) return this.fail(session, 'illegal_action', 'Pick something first');
    // The shop you're standing in (the basket must be that shop's things).
    const shop = lobby.layout.stations.find(
      (s) =>
        (s.kind === 'salon' || s.kind === 'tailor' || s.kind === 'mart') &&
        (!only || s.kind === only) &&
        this.within(session, s, s.interactRadius),
    );
    if (!shop) {
      const wanted = only ?? shopFor(fields[0]!);
      return this.fail(
        session,
        'too_far',
        wanted === 'salon' ? 'Walk up to the salon first' : 'Walk up to the clothing store first',
      );
    }
    const kind = shop.kind as ShopKind;
    if (session.drink) return this.fail(session, 'illegal_action', 'Finish your drink first');
    const avatar = session.avatar!;
    const priced = priceLook(avatar, changes, kind);
    if ('error' in priced) return this.fail(session, 'illegal_action', priced.error);
    const { account } = session;
    if (account.cash < priced.price) {
      return this.fail(session, 'insufficient_chips', `That comes to ${priced.price} cash`);
    }
    account.cash -= priced.price;
    const look: Avatar = { ...avatar };
    for (const field of priced.changed) (look as Record<string, string>)[field] = changes[field]!;
    session.avatar = look;
    account.avatar = look;
    account.dirty = true;
    if (account.id) this.accounts.store.log(account.id, 'restyle', 0, -priced.price, this.now());
    lobby.broadcast({ type: 'restyled', playerId: session.id, avatar: look });
  }

  private sendSportsBoard(session: Session): void {
    session.send({
      type: 'sportsBoard',
      board: this.sports.board(session.account.id, this.now()),
    });
  }

  /** A bet at the sportsbook: on real games, paid in chips, settled when they finish. */
  private onSportsBet(
    session: Session,
    picks: Array<{ gameId: string; side: 'home' | 'away' }>,
    stake: number,
  ): void {
    const lobby = this.lobbyOf(session);
    if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
    const { account } = session;
    if (session.isNpc || !account.id) return;
    const counter = lobby.layout.stations.find((s) => s.kind === 'sportsbook');
    if (!counter || !this.within(session, counter, counter.interactRadius))
      return this.fail(session, 'too_far', 'Walk up to the sportsbook counter first');
    if (!this.sports.available)
      return this.fail(session, 'illegal_action', 'The sportsbook is closed right now');
    if (this.sports.openCount(account.id) >= SPORTS_LIMITS.maxOpen)
      return this.fail(
        session,
        'illegal_action',
        'That’s plenty of open bets: wait for some to finish',
      );
    const now = this.now();
    const problem = this.sports.check(picks, stake, now);
    if (problem) return this.fail(session, 'illegal_action', problem);
    if (account.chips < stake) return this.fail(session, 'insufficient_chips', 'Not enough chips');
    account.chips -= stake;
    const bet = this.sports.place(account.id, picks, stake, now);
    if ('error' in bet) {
      account.chips += stake;
      return this.fail(session, 'illegal_action', bet.error);
    }
    this.accounts.store.log(account.id, 'sports', -stake, 0, now);
    this.saveAccounts(); // the stake is gone for good, whatever happens to the server
    this.sendSportsBoard(session);
  }

  /** Pay out (or just tell them about) sports bets settled since they last heard. */
  private payOutSports(session: Session): void {
    const { account } = session;
    if (!account.id) return;
    const bets = this.accounts.store.unseenSportsBets(account.id);
    if (!bets.length) return;
    const won = bets.reduce((sum, b) => sum + b.payout, 0);
    if (won > 0) {
      account.chips += won;
      this.accounts.store.log(account.id, 'sports', won, 0, this.now());
    }
    // Saved before they're marked as paid: a crash in between pays twice, never not at all.
    this.saveAccounts();
    this.accounts.store.markSportsBetsSeen(bets.map((b) => b.id));
    session.send({ type: 'sportsResults', results: bets.map(toBet) });
    if (this.sportsWatchers.has(session)) this.sendSportsBoard(session);
  }

  /** A scratch-off at the Corner Mart: pay cash; what it won is decided now, paid when scratched. */
  private onBuyTicket(session: Session, ticketId: ScratchTicketId): void {
    const lobby = this.lobbyOf(session);
    if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
    if (session.isNpc) return;
    const ticket = SCRATCH_TICKETS[ticketId];
    const till = lobby.layout.stations.find((s) => s.kind === 'mart');
    if (!till || !this.within(session, till, till.interactRadius))
      return this.fail(session, 'too_far', 'Walk up to the Corner Mart’s register first');
    if (session.tickets.size >= MAX_UNSCRATCHED)
      return this.fail(session, 'illegal_action', 'Scratch the tickets you’ve got first');
    const { account } = session;
    if (account.cash < ticket.price)
      return this.fail(session, 'insufficient_chips', `${ticket.name} costs ${ticket.price} cash`);
    const now = this.now();
    account.cash -= ticket.price;
    account.dirty = true;
    if (account.id) this.accounts.store.log(account.id, 'lottery', 0, -ticket.price, now);
    const random = () => randomInt(2 ** 30) / 2 ** 30;
    const prize = drawPrize(ticket.price, random);
    const id = randomHex(6);
    session.tickets.set(id, { ticket: ticketId, prize });
    session.send({
      type: 'scratchTicket',
      ticketId: id,
      ticket: ticketId,
      grid: scratchGrid(ticket.price, prize, random),
    });
  }

  /** Scratched: pay what the ticket won. */
  private onClaimTicket(session: Session, ticketId: string): void {
    const pending = session.tickets.get(ticketId);
    if (!pending) return;
    session.tickets.delete(ticketId);
    this.payTicket(session, ticketId, pending.prize);
  }

  private payTicket(session: Session, ticketId: string, prize: number): void {
    if (prize > 0) {
      const { account } = session;
      account.cash += prize;
      account.dirty = true;
      if (account.id) this.accounts.store.log(account.id, 'lottery', 0, prize, this.now());
    }
    session.send({ type: 'ticketPaid', ticketId, prize });
  }

  /** Leaving with tickets still unscratched: they pay out all the same. */
  private payTickets(session: Session): void {
    for (const [id, t] of session.tickets) this.payTicket(session, id, t.prize);
    session.tickets.clear();
  }

  /** Order at a food court stall: pay cash, eat it, and sober up a little. */
  private onBuyFood(session: Session, stallId: string, itemId: string): void {
    const lobby = this.lobbyOf(session);
    if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
    const now = this.now();
    if (session.asleep(now)) return this.fail(session, 'illegal_action', 'You’re napping');
    if (session.tableId) return this.fail(session, 'illegal_action', 'Stand up first');
    const found = findFood(stallId, itemId);
    if (!found?.item) return this.fail(session, 'illegal_action', 'They don’t sell that here');
    // The food court's stalls, or the Corner Mart's counter.
    const stall = lobby.layout.stations.find((s) =>
      stallId === MART_STALL.id ? s.kind === 'mart' : s.id === `food-${stallId}`,
    );
    if (!stall || !this.within(session, stall, stall.interactRadius))
      return this.fail(session, 'too_far', `Walk up to ${found.stall.name} first`);
    const { item } = found;
    // One thing in your paw at a time.
    if (session.drink)
      return this.fail(session, 'illegal_action', 'Finish the drink in your hand first');
    if (session.food)
      return this.fail(session, 'illegal_action', 'Finish what you’re eating first');
    const { account } = session;
    if (account.cash < item.price)
      return this.fail(session, 'insufficient_chips', `${item.name} costs ${item.price} cash`);
    account.cash -= item.price;
    account.dirty = true;
    if (account.id) this.accounts.store.log(account.id, 'food', 0, -item.price, now);
    this.serve(lobby, session, stallId, itemId);
  }

  /** Food handed over: eaten a bite at a time. */
  private serve(lobby: Lobby, session: Session, stall: string, itemId: string): void {
    const item = findFood(stall, itemId)?.item;
    if (!item) return;
    const bites = bitesOf(item);
    session.food = { stall, item: itemId, bites, bitesLeft: bites };
    session.lastBiteAt = 0;
    lobby.broadcast({ type: 'ate', playerId: session.id, stall, item: itemId });
    this.broadcastDrink(session);
  }

  /** A bite of the food in your paw: each takes its share of the edge off a few too many drinks. */
  private onBite(session: Session): void {
    const now = this.now();
    const food = session.food;
    if (!food) return this.fail(session, 'illegal_action', 'You’re not holding any food');
    if (session.asleep(now)) return this.fail(session, 'illegal_action', 'You’re napping');
    if (now - session.lastBiteAt < BITE_COOLDOWN_MS) return; // still chewing
    session.lastBiteAt = now;
    const item = findFood(food.stall, food.item)?.item;
    const sober = item ? item.sober / food.bites : 0;
    session.intoxication = {
      level: Math.max(0, levelAt(session.intoxication, now) - sober),
      at: now,
    };
    food.bitesLeft -= 1;
    if (item) this.body.heal(session, (item.price * FOOD_HEALTH_PER_CASH) / food.bites);
    if (food.bitesLeft <= 0) {
      session.food = null;
      this.lobbyOf(session)?.broadcast({
        type: 'finished',
        playerId: session.id,
        stall: food.stall,
        item: food.item,
      });
    }
    this.broadcastDrink(session);
  }

  private onSip(session: Session): void {
    const now = this.now();
    const held = session.drink;
    if (!held) return this.fail(session, 'illegal_action', 'You’re not holding a drink');
    if (session.asleep(now)) return this.fail(session, 'illegal_action', 'You’re napping');
    if (now - session.lastSipAt < BAR.sipCooldownMs) return; // still swallowing
    session.lastSipAt = now;
    const drink = DRINKS[held.id];
    session.intoxication = afterSip(session.intoxication, drink, now);
    held.sipsLeft -= 1;
    if (held.sipsLeft <= 0) session.drink = null; // empty glass goes back on the bar
    if (session.intoxication.level >= BAR.passOutAt) {
      // Too much: nod off for a bit, then wake up still pretty wobbly.
      session.drink = null;
      session.asleepUntil = now + BAR.napMs;
      session.intoxication = { level: BAR.afterNap, at: session.asleepUntil };
    }
    this.broadcastDrink(session);
  }

  private broadcastDrink(session: Session): void {
    const message = {
      type: 'drinkStatus',
      playerId: session.id,
      status: session.drinkStatus,
    } as const;
    const lobby = this.lobbyOf(session);
    if (lobby) lobby.broadcast(message);
    else session.send(message);
  }

  private onSit(session: Session, tableId: string): void {
    const lobby = this.lobbyOf(session);
    if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
    const table = lobby.tables.get(tableId);
    if (!table) return this.fail(session, 'table_not_found', 'No such table');
    if (session.tableId)
      return this.fail(session, 'illegal_action', 'Stand up from your current table first');
    if (!this.within(session, table.layout, table.layout.interactRadius)) {
      return this.fail(session, 'illegal_action', 'Walk closer to the table to sit down');
    }
    const error = table.sit(session);
    if (error) return this.fail(session, error.code, error.message);
    session.tableId = table.id;
    lobby.broadcast({ type: 'tableUpdate', table: table.info() });
  }

  /** At a full table, ask a patron to give up their seat for you. */
  private onNudge(session: Session, tableId: string): void {
    const lobby = this.lobbyOf(session);
    if (!lobby) return this.fail(session, 'not_in_lobby', 'Join a lobby first');
    const table = lobby.tables.get(tableId);
    if (!table) return this.fail(session, 'table_not_found', 'No such table');
    if (session.tableId)
      return this.fail(session, 'illegal_action', 'Stand up from your current table first');
    if (!this.within(session, table.layout, table.layout.interactRadius))
      return this.fail(session, 'illegal_action', 'Walk closer to the table first');
    // A free seat after all: just sit.
    if (table.seats.includes(null)) return this.onSit(session, tableId);
    if (!this.npcsEnabled || !this.directorFor(lobby).nudge(session, tableId))
      return this.fail(session, 'table_full', 'Every seat is taken by players');
  }

  protected standUp(session: Session): void {
    const lobby = this.lobbyOf(session);
    const table = session.tableId ? lobby?.tables.get(session.tableId) : undefined;
    session.tableId = null;
    if (!lobby || !table) return;
    table.stand(session);
    lobby.broadcast({ type: 'tableUpdate', table: table.info() });
  }

  private joinLobby(session: Session, lobby: Lobby, announce = true): void {
    if (session.lobbyId === lobby.id)
      return this.fail(session, 'bad_message', 'You are already in this lobby');
    if (lobby.isFull) return this.fail(session, 'lobby_full', 'That lobby is full');
    this.leaveLobby(session);

    const { spawn } = lobby.layout;
    session.lobbyId = lobby.id;
    session.x = spawn.x;
    session.z = spawn.z;
    session.level = 0;
    session.rotY = spawn.rotY;
    session.lastMoveAt = this.now();

    if (announce) lobby.broadcast({ type: 'playerJoined', player: Lobby.snapshot(session) });
    lobby.members.set(session.id, session);
    session.send({
      type: 'lobbyJoined',
      lobby: lobby.info(),
      you: session.id,
      players: [...lobby.members.values()].map((m) => Lobby.snapshot(m)),
      tables: [...lobby.tables.values()].map((t) => t.info()),
    });
    for (const table of lobby.tables.values()) {
      session.send({ type: 'tableState', tableId: table.id, ...table.viewFor(session.id) });
    }
    session.send({ type: 'sky', ...lobby.sky });
    this.carsFor(lobby).join(session);
    this.airfieldFor(lobby).join(session);
    this.boatsFor(lobby).join(session);
    this.homesFor(lobby).join(session);
    this.pierFor(lobby).join(session);
    this.mods.tell(session);
    this.paintballs.get(lobby.id)?.hello(session);
    this.body.send(session, true);
    this.combat.tell(session);
    for (const use of this.body.inUse())
      if (this.lobbies.lobbies.get(lobby.id)?.members.has(use.playerId))
        session.send({ type: 'gymUse', ...use });
  }

  protected leaveLobby(session: Session): void {
    if (session.tableId) this.standUp(session);
    if (session.perchId) this.unperch(session);
    session.gun = null;
    const lobby = this.lobbyOf(session);
    session.lobbyId = null;
    this.range.leave(session);
    if (!lobby) return;
    this.pierFor(lobby).finish(session);
    this.airfieldFor(lobby).leave(session);
    this.boatsFor(lobby).leave(session);
    this.carsFor(lobby).leave(session);
    this.paintballs.get(lobby.id)?.leave(session);
    this.body.leave(session);
    lobby.members.delete(session.id);
    this.homesFor(lobby).leave(session);
    lobby.moved.delete(session.id);
    lobby.broadcast({ type: 'playerLeft', playerId: session.id });
    if (lobby.isEmpty) {
      // The last real player left: send the NPCs home too, then clean up.
      this.npcDirectors.get(lobby.id)?.dispose();
      this.npcDirectors.delete(lobby.id);
      this.carLots.delete(lobby.id);
      this.airfields.delete(lobby.id);
      this.fleets.delete(lobby.id);
      this.homes.delete(lobby.id);
      this.paintballs.delete(lobby.id);
      this.piers.delete(lobby.id);
    }
    this.lobbies.removeIfEmpty(lobby);
  }

  protected fail(session: Session, code: ErrorCode, message: string): void {
    session.send({ type: 'error', code, message });
  }

  private onHello(session: Session, message: Extract<ClientMessage, { type: 'hello' }>): void {
    if (message.protocol !== PROTOCOL_VERSION) {
      this.fail(
        session,
        'protocol_mismatch',
        `Client protocol ${message.protocol} does not match server protocol ${PROTOCOL_VERSION}. Please update the game.`,
      );
      return session.close(4000, 'protocol mismatch');
    }
    if (session.ready) return this.fail(session, 'bad_message', 'Already said hello');
    let login;
    if (message.transferCode) {
      const redeemed = this.transferCodes.redeem(message.transferCode, this.now());
      login =
        'accountId' in redeemed
          ? this.accounts.loginById(
              redeemed.accountId,
              message.name,
              message.avatar,
              this.now(),
              message.remade,
            )
          : null;
      if (!login) {
        const why = 'error' in redeemed ? redeemed.error : 'That account no longer exists';
        this.fail(session, 'bad_transfer_code', why);
        return session.close(4001, 'bad transfer code');
      }
    } else {
      login = this.accounts.login(
        message.token,
        message.name,
        message.avatar,
        this.now(),
        message.remade,
      );
    }
    const { account } = login;

    // One connection per account: a second tab or device takes over.
    const previous = account.owner;
    if (previous instanceof Session && previous !== session && this.sessions.has(previous.id)) {
      const why = 'You opened Chip Chums in another tab or device';
      this.fail(previous, 'signed_in_elsewhere', why);
      previous.close(4009, why);
      this.disconnect(previous);
    }
    account.owner = session;
    session.account = account;
    session.name = account.name ?? message.name;
    session.avatar = account.avatar ?? message.avatar;
    session.send({
      type: 'welcome',
      name: session.name,
      avatar: session.avatar,
      playerId: session.id,
      protocol: PROTOCOL_VERSION,
      chips: account.chips,
      cash: account.cash,
      token: login.token,
      isNew: login.isNew,
      dailyBonus: login.dailyBonus,
    });
    this.payOutSports(session);
  }
}
