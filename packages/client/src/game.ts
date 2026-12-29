/**
 * Top-level game flow: main menu → connect → lobby, and back.
 *
 * Owns the scene objects and wires server messages to them. Rendering-only
 * concerns live in the world/ and characters/ modules; this file is the glue.
 */
import {
  ROOF_LEVEL,
  BAR,
  DOWNS_TRACK,
  GRANDSTANDS,
  TRACKS,
  standRow,
  BITE_COOLDOWN_MS,
  FOOD_STALLS,
  MART_STALL,
  PIER_STALL,
  FRIDGE,
  KITCHEN,
  findFood,
  CASINO_BACK,
  CASINO_FLOOR,
  floorHeight,
  heightAt,
  levelOf,
  drunkStage,
  PROTOCOL_VERSION,
  SHOP_INTERIORS,
  SHOWROOM,
  STOREY_HEIGHT,
  type Avatar,
  type JobId,
  wornLook,
  type LobbyInfo,
  type LoungeSeat,
  type TableInfo,
  type ShopKind,
  type TableView,
  type TableViews,
  HOMES_FROM,
  RANGE_AMMO,
  RANGE_FEE,
  RINGS,
  RING_FEE,
  RING_SPOT,
  LADDER_REACH,
  shownLevel,
  PIER_LADDERS,
  SEA_Y,
  inSea,
  onPier,
  CABIN_BENCH,
  WHEEL_FARE,
  WHEEL_GATE,
  onWheel,
  wheelSeat,
  RANGE_LANES,
  RANGE_ROUND_MS,
  SLAP_COOLDOWN_MS,
  COMBO_MS,
  FAINT_MS,
  GUN_STAND,
  PUNCH_GAP_MS,
  MOD_SHOP_SPOT,
  MOD_SPEED,
  SLAP_DOWN_MS,
  JOBS,
  SLAP_FLIGHT_MS,
  SLAP_REACH,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { CarController } from './cars/carController';
import { Visibility, type Sight } from './engine/visibility';
import { AircraftClient } from './cars/aircraftClient';
import { BoatClient } from './cars/boatClient';
import { CITY_RADIUS } from './world/outside';
import { clearAir, haze, horizonDip } from './cars/airLogic';
import { showBubble } from './characters/bubble';
import { buildCharacter, type CharacterRig } from './characters/character';
import { Input } from './engine/input';
import { OrbitCamera, reachInBox, type CameraShot } from './engine/orbitCamera';
import { DrunkPass } from './engine/drunkPass';
import { createRenderer } from './engine/renderer';
import { RealLook } from './world/realLook';
import { SlowWatch, pickedHigh, savePicked } from './engine/graphicsLogic';
import { WallFader } from './engine/wallFader';
import { DrinkHud } from './drinks/drinkHud';
import {
  effectAmount,
  loadEffectSetting,
  saveEffectSetting,
  wanderAngle,
  type EffectSetting,
} from './drinks/drinkLogic';
import { Drinks } from './drinks/drinks';
import { loadToken, saveToken } from './net/account';
import { ServerClock } from './net/clock';
import { Connection } from './net/connection';
import { Knockouts } from './player/knockouts';
import { Gunplay } from './player/gunplay';
import { GunPanel } from './ui/gunPanel';
import { MissionClient } from './missions/missionClient';
import { RangeClient } from './world/rangeClient';
import { IceCreamSeller } from './world/iceCreamStall';
import { RingToss } from './world/ringToss';
import { Ripples } from './world/ripples';
import { PaintballClient } from './world/paintballClient';
import { GymClient } from './world/gymClient';
import { HomeClient } from './world/homeClient';
import { ModPanel } from './ui/modPanel';
import { BodyHud } from './ui/bodyHud';
import { RemotePlayers } from './net/remotePlayers';
import { PlayerController } from './player/playerController';
import { createOutlineEffect } from './style/toon';
import { BarPanel } from './ui/barPanel';
import { FoodPanel } from './ui/foodPanel';
import { MartPanel } from './ui/martPanel';
import { JobsPanel } from './ui/jobsPanel';
import { SportsbookPanel, showSportsResults } from './ui/sportsbookPanel';
import { JobClient } from './jobs/jobClient';
import { MovingProps } from './jobs/movingProps';
import { SkyShow } from './world/skyShow';
import { driverLook } from './world/carFleet';
import { Townsfolk } from './world/townsfolk';
import { RaceClient } from './cars/raceClient';
import { SpeedwayFans } from './world/speedwayFans';
import { ScratchCard } from './ui/scratchCard';
import { ShopPanel } from './ui/shopPanel';
import { FittingRoom } from './world/fittingRoom';
import { CashierPanel } from './ui/cashierPanel';
import { ChatBox } from './ui/chat';
import { BlackjackPanel } from './ui/blackjackPanel';
import { HoldemPanel } from './ui/holdemPanel';
import { Hud } from './ui/hud';
import { CharacterCreator, defaultAvatar } from './ui/creator';
import { playIntro } from './ui/intro';
import { MainMenu, loadProfile, saveProfile, type MenuChoice, type MenuProfile } from './ui/menu';
import { ProfilePanel } from './ui/profilePanel';
import { InteractPrompt, toast } from './ui/prompt';
import { CrapsPanel } from './ui/crapsPanel';
import { RoulettePanel } from './ui/roulettePanel';
import { SlotsPanel } from './ui/slotsPanel';
import { WheelPanel } from './ui/wheelPanel';
import { PlinkoPanel } from './ui/plinkoPanel';
import { HorsesPanel } from './ui/horsesPanel';
import { TownMap } from './ui/minimap';
import { raceFeed } from './ui/horsesLogic';
import type { FairnessProof, TableScreen } from './ui/tableKit';
import { VerifyDialog } from './ui/verifyDialog';
import { SettingsPanel } from './ui/settingsPanel';
import { sound } from './audio/sound';
import { nearestTv } from './audio/soundLogic';
import { tableCues } from './audio/tableCues';
import { buildCasino, type CasinoScene } from './world/casino';
import { casinoRooms } from './world/casinoRooms';
import { areaInteractions, findNearest, type InteractionPoint } from './world/interactions';
import { HEART_POINT, LoveTree } from './world/loveTree';
import type { ShopModel } from './world/shopInterior';
import { createVisual, type TableVisual } from './world/tableVisuals';

/** Movement updates sent per second (matches the server tick). */
const SEND_RATE = 15;
/** How much higher than a table chair a seat cushion puts you (table chairs are 0.75 high). */
const sitLift = (height: number) => height - 0.53;
/** The casino's front wall: past it, you're out on the street. */
const CASINO_FLOOR_EDGE = 14.2;
/** Out of doors: in front of the casino, behind it (Chip Downs), or past either wing. */
const underTheSky = (at: { x: number; z: number }) =>
  at.x < HOMES_FROM &&
  (at.z > CASINO_FLOOR_EDGE || at.z < CASINO_BACK || at.x < -47.5 || at.x > 41.5);

interface FogRange {
  near: number;
  far: number;
}

const HINT =
  'WASD walk · Shift sprint · Space jump · drag to look · scroll to zoom · E interact · F fight · Q gun · M map · G old/new look · Enter chat · 1–6 emotes';
const HOME_HINT =
  'B decorate · WASD walk · drag to look · scroll to zoom · E interact · Enter chat · 1–6 emotes';
const DECORATE_HINT =
  'Mouse look · click or E move things · right-click or X put away · R or wheel turn · Q catalogue · B done';
const WHEEL_HINT = 'Esc to get off · drag to look round · Enter chat · 1–6 emotes';
const PERCHED_HINT = 'Esc or WASD to stand up · drag to look · Enter chat · 1–6 emotes';
/** How often to re-sync the server clock while in a lobby. */
const PING_INTERVAL_MS = 10_000;

type Seat = { x: number; z: number; rotY: number };
type GameKind = TableView['game'];

/**
 * Camera framing while seated, per game: `focus` is the point of interest in
 * the table's local space; the camera sits `back` behind the seat and `up`
 * high, aiming `lead` short of the focus and `drop` below it, which pushes
 * the focus up the screen, clear of the betting controls at the bottom.
 */
const TABLE_SHOTS: Record<
  GameKind,
  { focus: [number, number, number]; back: number; up: number; lead: number; drop: number }
> = {
  holdem: { focus: [0, 1.0, 0], back: 3.6, up: 5.8, lead: 0.4, drop: 0 },
  // From just past your chair, over the table's edge: your cards in front of your head, not
  // under it, and the camera under the lamp.
  blackjack: { focus: [0, 1.0, 0.3], back: -0.5, up: 5.3, lead: 0.2, drop: 0.3 },
  roulette: { focus: [-1.45, 1.3, 0], back: 0.4, up: 5.4, lead: 0.7, drop: 0.7 },
  slots: { focus: [0, 1.9, 0], back: 2.4, up: 3.1, lead: 0, drop: 0 },
  craps: { focus: [0.6, 1.2, -0.3], back: 1.6, up: 5.6, lead: 0.5, drop: 0.6 },
  wheel: { focus: [0, 2.6, 0], back: 6.4, up: 2.9, lead: 0, drop: 0.2 },
  plinko: { focus: [0, 2.25, 0], back: 5.4, up: 2.5, lead: 0, drop: -0.05 },
  // Looking down at the counter: the race itself is on the betting screen.
  horses: { focus: [0, 0.9, -0.2], back: 2.4, up: 4.6, lead: 0, drop: 0 },
};
/** Sat at the Track Window: your own eyes (you're hidden), looking over the counter at the race. */
const TRACK_WINDOW_SHOT = { focus: [0, 0.6, -14], back: 0.5, up: 1.9, lead: 0, drop: 0 } as const;
/** Each game's table screen, typed to the view that game's tables send. */
type Screens = { [G in GameKind]: TableScreen<TableViews[G]> & { readonly spinning?: boolean } };

/** From up high, smaller than this for how far off it is (radius over distance) is a speck. */
const SPECK_ALOFT = 0.0025;

export class Game {
  private readonly renderer;
  private readonly scene;
  private readonly camera;
  private readonly outline;
  private readonly casino: CasinoScene;
  private readonly input: Input;
  /** The tree in the park with a heart cut in it. */
  private readonly loveTree = new LoveTree();
  private readonly orbit: OrbitCamera;
  /** Fades the front wall while it's between the camera and you. */
  private readonly fader = new WallFader();
  private readonly slowWatch = new SlowWatch();
  private lastFrameAt = 0;
  private readonly player: PlayerController;
  private readonly remotes: RemotePlayers;
  private readonly townsfolk: Townsfolk;
  private readonly interactions = areaInteractions(CASINO_FLOOR);
  private readonly cashierPanel: CashierPanel;
  private readonly settingsPanel: SettingsPanel;
  private readonly profilePanel: ProfilePanel;
  private readonly barPanel: BarPanel;
  private readonly foodPanel: FoodPanel;
  private readonly martPanel: MartPanel;
  private readonly jobsPanel: JobsPanel;
  private readonly sportsPanel: SportsbookPanel;
  private readonly jobs: JobClient;
  /** The moving job's boxes and furniture, piled up and carried about. */
  private readonly moving: MovingProps;
  private readonly scratchCard: ScratchCard;
  private readonly shopPanel: ShopPanel;
  /** Trying things on at a shop: on a spot, facing the camera, on your own. */
  private readonly fitting: FittingRoom;
  private readonly cars: CarController;
  private readonly air: AircraftClient;
  private readonly boats: BoatClient;
  private readonly races: RaceClient;
  private readonly drinks: Drinks;
  private readonly drinkHud: DrinkHud;
  private readonly drunkPass: DrunkPass;
  /** The realistic look being tried out on the casino's block (G switches it). */
  private readonly sky: SkyShow;
  private readonly real: RealLook;
  private effectSetting: EffectSetting = loadEffectSetting();
  /** Was the player at the cashier last frame (so the attendant waves once per visit)? */
  private atCashier = false;
  private atBar = false;
  /** When we last asked for a sip (performance.now), to pace held-down F. */
  private lastSipAt = 0;
  private readonly ui: HTMLElement;
  private readonly menu: MainMenu;
  private readonly creator: CharacterCreator;
  private readonly hud: Hud;
  /** The minimap in the corner, and the full town map (M). */
  readonly townMap: TownMap;
  private readonly prompt: InteractPrompt;
  private readonly hint: HTMLElement;
  private readonly chat: ChatBox;
  private readonly screens: Screens;
  private readonly verifyDialog: VerifyDialog;
  /** 3D state of every table (cards on the felt, the wheel, slot screens). */
  private readonly visuals = new Map<string, TableVisual>();
  /** Latest state per table, so a screen can draw immediately on sitting down. */
  private readonly tableViews = new Map<string, TableView>();
  /** A chip update arrived while a wheel or reels were still turning. */
  private chipsDirty = false;
  /** The total last shown in the HUD. */
  private shownChips = 0;
  /**
   * A spin we've paid for: the HUD shows the stake gone straight away, and the win (or not)
   * once the reels or wheel stop. `answered` once the server has sent the new wallet.
   */
  private spinStake: { from: number; bet: number; answered: boolean } | null = null;
  private readonly clock = new ServerClock();
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  /** The table we're seated at, if any. */
  private myTable: TableInfo | null = null;
  /** Who's sitting on which bar stool or couch seat (player id → seat id). */
  private readonly perches = new Map<string, string>();
  private readonly fans = new SpeedwayFans();
  /** A round at Chip Range, when you're shooting one. */
  private range!: RangeClient;
  private paint!: PaintballClient;
  private guns!: Gunplay;
  private gunPanel!: GunPanel;
  private missions!: MissionClient;
  private gym!: GymClient;
  private homes!: HomeClient;
  private modPanel!: ModPanel;
  /** Showing paintball's first-person view. */
  private paintView = false;
  /** Seeing the room through our own eyes, to decorate it. */
  private decorView = false;
  private bodyHud!: BodyHud;
  private rings!: RingToss;
  private iceCream!: IceCreamSeller;
  private readonly ripples = new Ripples();
  /** In the water: when you last heard an arm go through it. */
  private strokeAt = 0;
  private wasSwimming = false;
  /** Where whoever's on the big wheel is sat, moved along each frame (by player). */
  private readonly wheelSeats = new Map<string, WheelSeat>();
  /** Each lane at Chip Range: step up and press E. */
  private readonly rangeLanes: InteractionPoint[] = RANGE_LANES.map((l) => ({
    id: `lane-${l.lane}`,
    x: l.x,
    z: l.z,
    radius: 1.6,
    label: `shoot a round in lane ${l.lane + 1}`,
    detail: `${RANGE_FEE} cash · ${RANGE_AMMO} shots · ${RANGE_ROUND_MS / 1000} s`,
    kind: 'range',
    level: 0,
  }));
  /** When we last asked to stand up from a perch (performance.now), so held keys don't spam. */
  private lastStandAt = 0;
  /** Chips in our wallet, as last reported by the server. */
  private wallet = 0;
  /** In-game cash (traded for chips at the cashier). */
  private cash = 0;
  /** The name we signed in with. */
  private myName = '';
  /** How you look (as the server has it), to put back after trying things on in a shop. */
  private myAvatar: Avatar | null = null;
  /** The job I'm on a shift at: I wear its uniform until I clock off. */
  private myJob: JobId | null = null;
  private readonly timer = new THREE.Timer();

  private conn: Connection | undefined;
  private me: string | null = null;
  private lastTvCheck = 0;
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
    this.visibility = new Visibility(this.scene, casinoRooms(CASINO_FLOOR));
    // Before the fader, so the new look's walls fade too.
    this.sky = new SkyShow(this.scene, uiEl, this.casino.outside!.heavens);
    this.real = new RealLook(this.renderer, this.scene, this.camera, this.casino, this.sky);
    for (const piece of this.casino.outside?.fadeables ?? []) this.fader.add(piece);
    this.real.start();

    this.input = new Input(this.renderer.domElement);
    this.orbit = new OrbitCamera(this.camera, this.casino.cameraBlockers);
    this.player = new PlayerController(
      buildCharacter(loadProfile()?.avatar ?? defaultAvatar()),
      CASINO_FLOOR,
    );
    this.scene.add(this.player.rig.root);
    this.remotes = new RemotePlayers(this.scene, CASINO_FLOOR);
    this.townsfolk = new Townsfolk(this.scene);
    for (const [id, model] of this.casino.tables) this.visuals.set(id, createVisual(model));

    this.ui = uiEl;
    this.prompt = new InteractPrompt(uiEl);
    this.hint = document.createElement('div');
    this.hint.className = 'hint';
    this.hint.textContent = HINT;
    uiEl.append(this.hint);
    this.hud = new Hud(
      uiEl,
      () => this.leave(),
      () => {
        if (this.profilePanel.toggle()) this.conn?.send({ type: 'getProfile' });
      },
      () => this.settingsPanel.toggle(),
      () => this.modPanel.toggle(),
    );
    this.settingsPanel = new SettingsPanel(uiEl, (graphics) => {
      // Let the keys go back to walking, not to changing the choice.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      savePicked(graphics);
      void this.real.choose(graphics);
    });
    const showGraphics = () => this.settingsPanel.showGraphics(this.real.chosen, this.real.waiting);
    this.real.onChange = showGraphics;
    showGraphics();
    this.townMap = new TownMap(uiEl);
    sound.install();
    this.cashierPanel = new CashierPanel(
      uiEl,
      (direction, amount) => this.conn?.send({ type: 'exchange', direction, amount }),
      () => this.orbit.setShot(null),
    );
    this.barPanel = new BarPanel(
      uiEl,
      (drink) => this.conn?.send({ type: 'buyDrink', drink }),
      () => this.orbit.setShot(null),
    );
    this.foodPanel = new FoodPanel(
      uiEl,
      (stall, item) => this.conn?.send({ type: 'buyFood', stall, item }),
      () => {},
    );
    this.martPanel = new MartPanel(uiEl, {
      snacks: () => {
        this.martPanel.close();
        this.foodPanel.show(MART_STALL.id, this.cash);
      },
      wear: () => {
        this.martPanel.close();
        this.openShop('mart');
      },
      ticket: (ticket) => this.conn?.send({ type: 'buyTicket', ticket }),
    });
    this.scratchCard = new ScratchCard(uiEl, (ticketId) =>
      this.conn?.send({ type: 'claimTicket', ticketId }),
    );
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const game = this;
    this.cars = new CarController(this.scene, uiEl, {
      get me() {
        return game.me;
      },
      get cash() {
        return game.cash;
      },
      get player() {
        return game.player;
      },
      input: this.input,
      orbit: this.orbit,
      remotes: this.remotes,
      send: (message) => this.conn?.send(message),
      toast: (text) => toast(uiEl, text),
      time: () => this.timer.getElapsed(),
      valet: () => game.jobs?.current?.job === 'valet',
      commotion: (what, at) => {
        const time = this.timer.getElapsed();
        if (what === 'horn') this.townsfolk.startle(at, time);
        else this.townsfolk.scare(at, what === 'crash' ? 13 : 9, time);
      },
      thrownOut: (carId, at) => {
        const time = this.timer.getElapsed();
        const car = this.cars.fleet.poseOf(carId) ?? { ...at, rotY: 0 };
        this.townsfolk.thrownOut(driverLook(carId), at, car, time);
        this.townsfolk.scare(at, 14, time);
      },
    });
    this.cars.customs.onOpen = () => {
      const shop = this.shopOf('modshop');
      shop?.greet(this.timer.getElapsed());
      if (shop) showBubble(shop.worker.root, { text: 'Bring her in, bring her in!' });
    };
    this.cars.customs.onDone = () => {
      this.shopOf('modshop')?.thank(this.timer.getElapsed());
      sound.play('register');
      toast(this.ui, '🔧 Looking sharp!');
    };
    this.races = new RaceClient(this.scene, uiEl, this.casino.outside?.speedway ?? null, {
      send: (message) => this.conn?.send(message),
      me: () => this.me,
      driving: () => this.cars.drivingPose(),
      model: () => this.cars.model,
      smoke: (x, y, z, strength) => this.cars.puff(x, y, z, strength),
    });
    this.cars.racers = () => this.races.cars();
    this.air = new AircraftClient(this.scene, uiEl, {
      get me() {
        return game.me;
      },
      get cash() {
        return game.cash;
      },
      get garage() {
        return game.cars.garage;
      },
      get player() {
        return game.player;
      },
      input: this.input,
      orbit: this.orbit,
      remotes: this.remotes,
      send: (message) => this.conn?.send(message),
      toast: (text) => toast(uiEl, text),
      puff: (x, y, z, strength) => this.cars.puff(x, y, z, strength),
      cars: () => this.cars.fleet.hulls(this.player.focus.y),
    });
    this.boats = new BoatClient(this.scene, uiEl, {
      get me() {
        return game.me;
      },
      get cash() {
        return game.cash;
      },
      get garage() {
        return game.cars.garage;
      },
      get player() {
        return game.player;
      },
      input: this.input,
      orbit: this.orbit,
      remotes: this.remotes,
      send: (message) => this.conn?.send(message),
      toast: (text) => toast(uiEl, text),
    });
    this.cars.aircraft = () => [...this.air.hulls(), ...this.boats.hulls()];
    this.remotes.aboard = (id) => this.air.holds(id) || this.boats.holds(id);
    // Fans in the grandstands (out of doors only: the speedway's in the town).
    if (this.casino.outside?.speedway) this.scene.add(this.fans.group);
    this.range = new RangeClient(this.camera, this.renderer.domElement, uiEl, (t, hit) =>
      this.conn?.send({ type: 'rangeShot', t, hit }),
    );
    this.scene.add(this.range.group);
    this.iceCream = new IceCreamSeller(this.scene);
    this.scene.add(this.ripples.group);
    this.player.onSplash = () => sound.play('splash');
    this.rings = new RingToss(this.scene, this.renderer.domElement, uiEl, (m) =>
      this.conn?.send(m),
    );
    this.scene.add(this.loveTree.group, this.loveTree.blossom.mesh);
    this.paint = new PaintballClient(this.camera, this.renderer.domElement, uiEl, {
      me: () => this.me,
      rigOf: (id) => this.rigOf(id),
      teleport: (x, z) => this.player.teleport(x, z, this.player.rotY, 0),
      toast: (text) => toast(this.ui, text),
      now: () => this.clock.now(),
      // The orbit camera sits behind, looking forward: we look the opposite way it sits.
      look: () => ({ yaw: this.orbit.state.yaw + Math.PI, pitch: -this.orbit.state.pitch }),
      tellPosition: () => this.sendPosition(),
      feet: () => this.player.rig.root.position,
      send: (message) => this.conn?.send(message),
    });
    this.scene.add(this.paint.group);
    this.guns = new Gunplay(this.scene, this.renderer.domElement, uiEl, {
      me: () => this.me,
      rigOf: (id) => this.rigOf(id),
      area: CASINO_FLOOR,
      camera: this.camera,
      bodies: () => [
        ...this.remotes.standing(),
        ...this.townsfolk.standing(),
        ...this.cars.officers.standing(),
      ],
      cars: () => this.cars.fleet.hulls(0),
      tellPosition: () => this.sendPosition(),
      send: (message) => this.conn?.send(message),
      toast: (text) => toast(this.ui, text),
    });
    this.gunPanel = new GunPanel(uiEl, (gun) => this.conn?.send({ type: 'buyGun', gun }));
    this.bodyHud = new BodyHud(uiEl);
    this.gym = new GymClient(uiEl, {
      rig: () => this.player.rig,
      rigOf: (id) => this.rigOf(id),
      place: (x, z, rotY) => this.player.teleport(x, z, rotY, 0),
      strength: () => this.bodyHud.body.strength,
      send: (message) => this.conn?.send(message),
      toast: (text) => toast(this.ui, text),
    });
    this.scene.add(this.gym.group);
    const homeTv = { id: 'home-tv', x: 0, y: 0, z: 0, rotY: 0, width: 1.76 };
    this.homes = new HomeClient(uiEl, this.casino.tvs.screenFor(homeTv, 1).screen, {
      me: () => this.me,
      cash: () => this.cash,
      player: this.player,
      canvas: this.renderer.domElement,
      look: () => ({ yaw: this.orbit.state.yaw + Math.PI, pitch: -this.orbit.state.pitch }),
      onShift: () => !!this.jobs.current,
      channels: () => this.casino.tvs.guide(),
      tune: (channel) => this.casino.tvs.tune('home-tv', channel),
      pawsFull: () => this.holding,
      trophies: () => {
        if (this.profilePanel.toggle()) this.conn?.send({ type: 'getProfile' });
      },
      send: (message) => this.conn?.send(message),
      toast: (text) => toast(this.ui, text),
      moved: (at, area) => {
        this.player.teleport(at.x, at.z, at.rotY, 0, area ?? CASINO_FLOOR);
        this.orbit.state.yaw = at.rotY + Math.PI; // behind you
        this.player.rig.root.visible = true;
        this.applySeats();
      },
      changed: (area) => {
        const { x, z, rotY, level } = this.player;
        this.player.teleport(x, z, rotY, level, area);
        this.applySeats();
      },
    });
    this.scene.add(this.homes.group);
    this.real.roomsLamps.push(...this.homes.room.lamps);
    this.casino.cameraBlockers.push(this.homes.room.ceiling);
    this.modPanel = new ModPanel(
      uiEl,
      (command) => this.conn?.send({ type: 'mod', command }),
      (allowed) => this.hud.showMod(allowed),
    );
    this.jobsPanel = new JobsPanel(
      uiEl,
      (job) => this.conn?.send({ type: 'startJob', job }),
      () => this.conn?.send({ type: 'quitJob' }),
    );
    this.sportsPanel = new SportsbookPanel(uiEl, (picks, stake) =>
      this.conn?.send({ type: 'sportsBet', picks, stake }),
    );
    this.moving = new MovingProps((id) => this.rigOf(id));
    this.scene.add(this.moving.group);
    this.jobs = new JobClient(this.scene, uiEl, {
      me: () => this.me,
      drivingId: () => this.cars.drivingPose()?.carId ?? null,
      carAt: (carId) => this.cars.fleet.poseOf(carId),
      toast: (text) => toast(uiEl, text),
      where: () => ({ x: this.player.x, z: this.player.z }),
    });
    this.missions = new MissionClient(this.scene, uiEl, {
      send: (message) => this.conn?.send(message),
      toast: (text) => toast(uiEl, text),
      now: () => this.clock.now(),
      where: () => ({ x: this.player.x, z: this.player.z }),
      stars: () => this.cars.stars,
      townie: (id) => {
        const root = this.townsfolk.find(id)?.rig.root;
        return root ? { x: root.position.x, z: root.position.z, out: root.visible } : null;
      },
      vault: this.shopOf('bank')?.vault ?? null,
    });
    this.shopPanel = new ShopPanel(
      uiEl,
      // The shop only offers values from the catalog, which the server checks again.
      (changes) =>
        this.conn?.send({
          type: 'buyLook',
          changes: changes as Extract<
            Parameters<Connection['send']>[0],
            { type: 'buyLook' }
          >['changes'],
        }),
      (look) => {
        // A drink in your paw lives on your critter: no trying things on while holding one.
        const wear = look ?? this.wornAvatar();
        if (wear && !this.holding) this.setLook(wear);
      },
      () => this.fitting.stop(),
    );
    this.fitting = new FittingRoom(uiEl, {
      setShot: (shot) => this.orbit.setShot(shot),
      setOthersHidden: (hidden) => this.remotes.setAllHidden(hidden),
    });
    this.drinks = new Drinks(
      (id) => this.rigOf(id),
      () => this.clock.now(),
    );
    this.drinkHud = new DrinkHud(uiEl);
    this.drunkPass = new DrunkPass(this.renderer);
    this.profilePanel = new ProfilePanel(
      uiEl,
      (setting) => {
        this.effectSetting = setting;
        saveEffectSetting(setting);
        this.profilePanel.setEffectSetting(setting);
      },
      () => this.conn?.send({ type: 'getTransferCode' }),
    );
    this.profilePanel.setEffectSetting(this.effectSetting);
    this.verifyDialog = new VerifyDialog(uiEl);
    // The races on screens and TVs keep the server's time.
    raceFeed.now = () => this.clock.now();
    const verify = (proof: FairnessProof) => void this.verifyDialog.show(proof);
    this.screens = {
      holdem: new HoldemPanel(
        uiEl,
        (action) => this.act({ game: 'holdem', action }),
        this.clock,
        verify,
      ),
      blackjack: new BlackjackPanel(
        uiEl,
        (action) => this.act({ game: 'blackjack', action }),
        this.clock,
        verify,
      ),
      roulette: new RoulettePanel(
        uiEl,
        (bets) => this.act({ game: 'roulette', action: { type: 'bets', bets } }),
        this.clock,
        verify,
        (message) => toast(uiEl, message),
      ),
      slots: new SlotsPanel(
        uiEl,
        (bet) => this.act({ game: 'slots', action: { type: 'spin', bet } }),
        verify,
      ),
      plinko: new PlinkoPanel(
        uiEl,
        (bet) => this.act({ game: 'plinko', action: { type: 'drop', bet } }),
        verify,
      ),
      wheel: new WheelPanel(
        uiEl,
        (bet) => this.act({ game: 'wheel', action: { type: 'spin', bet } }),
        verify,
      ),
      horses: new HorsesPanel(
        uiEl,
        (runner, amount) => this.act({ game: 'horses', action: { type: 'bet', runner, amount } }),
        this.clock,
        verify,
      ),
      craps: new CrapsPanel(
        uiEl,
        (bets) => this.act({ game: 'craps', action: { type: 'bets', bets } }),
        () => this.act({ game: 'craps', action: { type: 'roll' } }),
        this.clock,
        verify,
        (message) => toast(uiEl, message),
        (spot) => this.act({ game: 'craps', action: { type: 'remove', spot } }),
        (working) => this.act({ game: 'craps', action: { type: 'working', working } }),
      ),
    };
    this.chat = new ChatBox(
      uiEl,
      (text) => this.conn?.send({ type: 'chat', text }),
      (emote) => this.conn?.send({ type: 'emote', emote }),
    );
    const saved = loadProfile();
    this.menu = new MainMenu(
      uiEl,
      saved ?? { name: '', avatar: defaultAvatar() },
      (choice, profile) => void this.play(choice, profile),
      () => {
        this.creator.edit(loadProfile() ?? { name: '', avatar: defaultAvatar() });
        this.menu.show(false);
        this.creator.show(true);
      },
    );
    // A new device makes its character first; after that it's straight to the menu.
    this.creator = new CharacterCreator(
      uiEl,
      (avatar) => this.setLook(avatar),
      (profile) => {
        saveProfile(profile);
        this.menu.setProfile(profile);
        this.creator.show(false);
        this.showMenu();
      },
      () => {
        this.creator.show(false);
        this.setLook(loadProfile()?.avatar ?? defaultAvatar());
        this.showMenu();
      },
    );
    this.showMenu();
    if (!saved) {
      this.menu.show(false);
      this.creator.show(true);
    }
    void playIntro(uiEl);
    this.timer.connect(document); // pauses cleanly when the tab is hidden
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  // ---------------------------------------------------------------- flow

  private showMenu(): void {
    this.player.frozen = true;
    this.player.seatAt(null);
    this.orbit.setShot(null);
    this.player.teleport(CASINO_FLOOR.spawn.x, CASINO_FLOOR.spawn.z, 0, 0, CASINO_FLOOR);
    this.orbit.state = { yaw: 0.5, pitch: 0.25, distance: 7 };
    this.menu.show(true);
    this.menu.setBusy(false);
    this.hud.show(false);
    this.chat.show(false);
    this.hint.hidden = true;
  }

  /** Out of the uniform without waiting to hear it (left the lobby or the game). */
  private clockOff(): void {
    if (!this.myJob) return;
    this.myJob = null;
    if (this.myAvatar) this.setLook(this.myAvatar);
  }

  /** My look as everyone sees it: in uniform while on a shift. */
  private wornAvatar(): Avatar | null {
    return this.myAvatar && wornLook(this.myAvatar, this.myJob);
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
    const offline = choice.kind === 'offline';
    const transferCode = choice.kind === 'transfer' ? choice.code : null;
    try {
      if (offline) await conn.connectOffline();
      else await conn.connect();
      this.listen(conn);
      conn.send({
        type: 'hello',
        protocol: PROTOCOL_VERSION,
        name: profile.name,
        avatar: profile.avatar,
        ...(profile.remade ? { remade: true } : {}),
        ...(transferCode
          ? { transferCode }
          : loadToken(offline)
            ? { token: loadToken(offline)! }
            : {}),
      });
      const welcome = await conn.next('welcome');
      // The account's character wins (made once; another device may have made it).
      const me: MenuProfile = {
        name: welcome.name ?? profile.name,
        avatar: welcome.avatar ?? profile.avatar,
        // Offline play has its own account: keep the new look for the online one too.
        ...(offline && profile.remade ? { remade: true } : {}),
      };
      saveProfile(me);
      this.menu.setProfile(me);
      if (JSON.stringify(me.avatar) !== JSON.stringify(profile.avatar)) this.setLook(me.avatar);
      this.myName = me.name;
      this.myAvatar = me.avatar;
      saveToken(welcome.token, offline);
      this.wallet = welcome.chips;
      this.cash = welcome.cash;
      this.refreshChips();
      if (welcome.dailyBonus) {
        toast(
          this.ui,
          `Daily bonus! +${welcome.dailyBonus.toLocaleString('en-US')} chips 🎁`,
          4000,
        );
      } else if (transferCode) {
        toast(this.ui, 'Account moved to this device! Your chips came with you. 🎉', 4500);
      } else if (welcome.isNew) {
        toast(
          this.ui,
          'Welcome to Chip Chums! Your chips save automatically on this device.',
          4500,
        );
      }
      conn.send(
        choice.kind === 'public' || choice.kind === 'transfer' || offline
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
        msg.startsWith('Could not reach') || msg.startsWith('Timed out')
          ? `${msg}. You can still press Play Offline!`
          : msg,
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
    sound.setSeated(false);
    this.myTable = null;
    this.tables.clear();
    clearInterval(this.pingTimer);
    for (const screen of Object.values(this.screens)) screen.show(false);
    this.verifyDialog.close();
    this.cashierPanel.close();
    this.barPanel.close();
    this.shopPanel.close();
    this.foodPanel.close();
    this.martPanel.close();
    this.jobsPanel.close();
    this.sportsPanel.close();
    this.jobs.reset();
    this.missions.reset();
    this.rings.reset();
    this.moving.reset();
    this.clockOff();
    this.scratchCard.reset();
    this.cars.reset();
    this.air.reset();
    this.boats.reset();
    this.races.reset();
    this.homes.reset();
    this.leaveDecorView();
    this.modPanel.reset();
    this.profilePanel.close();
    this.drinks.clear();
    this.perches.clear();
    this.drinkHud.hide();
    this.tableViews.clear();
    for (const v of this.visuals.values()) v.reset();
    this.remotes.clear();
    this.showMenu();
    // Drop ?join= from the address bar so a refresh doesn't re-join.
    if (location.search) history.replaceState(null, '', location.pathname);
  }

  // ---------------------------------------------------------------- server messages

  private listen(conn: Connection): void {
    this.conn = conn;
    this.homes.listen(conn);
    this.cars.listen(conn);
    this.air.listen(conn);
    this.boats.listen(conn);
    this.missions.listen(conn);
    this.rings.listen(conn, () => this.me);
    conn.on('garage', () => this.air.fillShelf());
    conn.on('race', (m) => this.races.onRace(m.track, m.race));
    conn.on('racerMoves', (m) => this.races.onMoves(m.track, m.racers));
    conn.on('raceRecords', (m) => this.races.onRecords(m.track, m.records));
    conn.on('trialBests', (m) => this.races.trials.onBests(m.bests));
    conn.on('trialLap', (m) => this.races.trials.onLap(m));
    conn.on('trial', (m) => {
      this.races.trials.onTrial(m);
      if (m.why) toast(this.ui, m.why);
    });
    conn.on('sportsBoard', (m) => {
      this.sportsPanel.update(m.board);
      this.casino.sportsbook?.setBoard(m.board);
    });
    conn.on('sportsResults', (m) => {
      showSportsResults(this.ui, m.results);
      if (m.results.some((b) => b.status === 'won')) sound.play('bigWin');
    });
    conn.on('onShift', (m) => {
      if (m.playerId !== this.me) {
        this.remotes.dress(m.playerId, m.job);
        this.applySeats();
        return;
      }
      this.myJob = m.job;
      if (this.myAvatar) this.setLook(this.wornAvatar()!);
      if (m.job) showBubble(this.player.rig.root, { text: 'Uniform on! 🫡' });
    });
    conn.on('job', (m) => {
      this.jobs.onJob(m.job);
      this.moving.show(m.job?.moving);
      if (this.jobsPanel.open) this.jobsPanel.update(m.job);
    });
    conn.on('jobPaid', (m) => this.jobs.onPaid(m.fee, m.tip, m.roundDone, m.shiftDone));
    conn.on('shiftEnded', (m) => {
      const what = m.job === 'mail' ? 'letters' : m.job === 'moving' ? 'moves' : 'cars';
      const mins = Math.round(m.restMs / 60_000);
      toast(
        this.ui,
        `🕔 Shift over! ${m.done} ${what}, 💵 ${m.earned} cash. Your next ${JOBS[m.job].name} shift opens in ${mins} minutes.`,
      );
    });
    conn.on('valetDesk', (m) => this.jobs.onDesk(m.tasks));
    conn.on('carrying', (m) => this.moving.onCarrying(m.playerId, m.item));
    conn.onClose = (reason) => {
      if (this.conn !== conn) return;
      this.disconnect();
      this.menu.setStatus(`Disconnected: ${reason}`, true);
    };
    conn.on('lobbyJoined', (m) => {
      // The odds for the board over the sportsbook counter.
      if (this.casino.sportsbook) conn.send({ type: 'sportsBoard' });
      this.me = m.you;
      this.lobby = m.lobby;
      // A new lobby: no shift here yet (the old one ended as we left).
      this.clockOff();
      this.homes.reset();
      this.remotes.clear();
      this.guns.forget();
      const now = performance.now();
      this.drinks.clear();
      this.perches.clear();
      for (const p of m.players) {
        if (p.perch) this.perches.set(p.id, p.perch);
        if (p.id === m.you) this.player.teleport(p.x, p.z, p.rotY, p.level, CASINO_FLOOR);
        else this.remotes.add(p, now);
        if (p.gun) this.guns.onDrawn(p.id, p.gun);
        this.drinks.set(p.id, p.drink, this.timer.getElapsed());
      }
      this.profilePanel.setOnline(!conn.offline);
      this.tables = new Map(m.tables.map((t) => [t.id, t]));
      this.applySeats();
      this.menu.show(false);
      this.hud.show(true);
      this.chat.show(true);
      this.hud.setLobby(conn.offline ? { ...m.lobby, name: `${m.lobby.name} · offline` } : m.lobby);
      this.updatePlayerCount();
      this.hint.hidden = false;
      this.player.frozen = false;
      this.orbit.state = { yaw: 0, pitch: 0.45, distance: 9 };
      this.lastSent = { x: NaN, z: NaN, rotY: NaN };
      const ping = () => conn.send({ type: 'ping', t: Date.now() });
      ping();
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(ping, PING_INTERVAL_MS);
      toast(
        this.ui,
        m.lobby.kind === 'private'
          ? 'Private lobby ready: share the invite code!'
          : `Welcome to ${m.lobby.name}!`,
      );
    });
    conn.on('playerJoined', (m) => {
      this.remotes.add(m.player, performance.now());
      this.drinks.set(m.player.id, m.player.drink, this.timer.getElapsed());
      if (m.player.perch) this.perches.set(m.player.id, m.player.perch);
      if (m.player.gun) this.guns.onDrawn(m.player.id, m.player.gun);
      // Already sitting somewhere (e.g. an NPC that was here before you)? Put them there.
      if (m.player.perch || m.player.tableId) this.applySeats();
      this.updatePlayerCount();
      this.cars.applyDrivers();
      if (!m.player.npc) this.chat.add('', `${m.player.name} joined the casino`, true);
    });
    conn.on('playerLeft', (m) => {
      this.drinks.remove(m.playerId);
      this.guns.forget(m.playerId);
      this.perches.delete(m.playerId);
      this.remotes.remove(m.playerId);
      this.updatePlayerCount();
    });
    conn.on('positions', (m) => {
      const now = performance.now();
      for (const p of m.players)
        if (p.id !== this.me) this.remotes.push(p.id, now, p.x, p.z, p.rotY, p.level);
    });
    conn.on('correction', (m) => {
      const { player } = this;
      const from = player.level === 0 && onPier(player.x, player.z) ? player.focus.y : null;
      player.teleport(m.x, m.z, player.rotY, m.level ?? 0);
      if (from !== null && player.inDeep) player.dive(from);
    });
    conn.on('jumped', (m) => this.remotes.jump(m.playerId, this.timer.getElapsed()));
    conn.on('tableUpdate', (m) => {
      this.tables.set(m.table.id, m.table);
      this.applySeats();
    });
    conn.on('wallet', (m) => {
      this.wallet = m.chips;
      if (this.spinStake) this.spinStake.answered = true;
      this.cash = m.cash;
      this.refreshChips();
      this.cashierPanel.setWallet({ chips: m.chips, cash: m.cash });
      this.sportsPanel.setWallet(m.chips);
      this.barPanel.update(m.cash, this.holding);
      this.foodPanel.update(m.cash);
      this.martPanel.update(m.cash);
      if (this.myAvatar) this.shopPanel.update(this.myAvatar, m.cash);
      this.cars.dealer.update(m.cash);
      this.cars.customs.update(m.cash);
      this.air.fillShelf();
      this.boats.fillShelf();
      this.homes.setCash(m.cash);
      const view = this.myTable && this.tableViews.get(this.myTable.id);
      if (view) this.renderScreen(view); // re-enable chips the player can now afford
    });
    conn.on('pong', (m) => this.clock.addSample(m.t, m.serverTime, Date.now()));
    conn.on('tableState', (m) => {
      const { type: _type, tableId, ...view } = m;
      this.tableSounds(tableId, this.tableViews.get(tableId) ?? null, view);
      this.tableViews.set(tableId, view);
      this.visuals.get(tableId)?.update(view);
      this.casino.dealers.get(tableId)?.react(view, this.timer.getElapsed());
      if (this.myTable?.id === tableId) {
        this.renderScreen(view);
        this.refreshChips();
      }
    });
    conn.on('exchanged', (m) => {
      this.cashierPanel.done(m.direction, m.amount);
      sound.play('register');
      const cashier = this.casino.cashier;
      if (cashier) {
        cashier.thank(this.timer.getElapsed());
        showBubble(cashier.attendant.root, {
          text: m.direction === 'buyChips' ? 'Good luck!' : 'Come back soon!',
        });
      }
    });
    conn.on('perched', (m) => {
      if (m.seatId) this.perches.set(m.playerId, m.seatId);
      else this.perches.delete(m.playerId);
      this.applySeats();
    });
    conn.on('drinkStatus', (m) => {
      this.drinks.set(m.playerId, m.status, this.timer.getElapsed());
      if (m.playerId === this.me) this.barPanel.update(this.cash, this.holding);
    });
    conn.on('drinkBought', (m) => {
      const bar = this.casino.bar;
      if (bar) {
        bar.serve(this.timer.getElapsed());
        showBubble(bar.bartender.root, {
          text: m.drink === 'water' ? 'Stay hydrated!' : 'Cheers! 🍻',
        });
      }
      this.barPanel.close();
      sound.play('pour');
      toast(this.ui, 'Hold F to sip your drink');
    });
    // Bought: it's in their paw now (their drink status), eaten a bite at a time.
    conn.on('ate', (m) => {
      if (m.playerId !== this.me) return;
      const food = findFood(m.stall, m.item)?.item;
      this.foodPanel.close();
      this.cookAt(m.stall)?.playEmote('cheer', this.timer.getElapsed());
      const atHome = m.stall === FRIDGE.id || m.stall === KITCHEN.id;
      if (m.stall === MART_STALL.id) this.shopOf('mart')?.thank(this.timer.getElapsed());
      if (!atHome) sound.play('register');
      const what = food?.drink ? 'a sip' : 'a bite';
      toast(this.ui, `Tap F for ${what}, or hold F to finish it · X to put it down`);
    });
    // The last bite: all gone, and happy about it.
    conn.on('finished', (m) => {
      const food = findFood(m.stall, m.item)?.item;
      const rig = this.rigOf(m.playerId);
      const time = this.timer.getElapsed();
      if (rig && food) {
        rig.playEmote('cheer', time);
        showBubble(rig.root, { text: `${food.icon} Yum!` });
      }
    });
    conn.on('scratchTicket', (m) => {
      sound.play('register');
      this.scratchCard.add(m);
    });
    conn.on('ticketPaid', (m) => {
      this.scratchCard.paid(m.ticketId, m.prize);
      if (m.prize > 0) {
        sound.play(m.prize >= 100 ? 'bigWin' : 'win');
        showBubble(this.player.rig.root, { text: `🎟️ +$${m.prize}!` });
        this.shopOf('mart')?.thank(this.timer.getElapsed());
      }
    });
    conn.on('restyled', (m) => {
      if (m.playerId === this.me) {
        this.myAvatar = m.avatar;
        this.setLook(this.wornAvatar()!);
        saveProfile({ name: this.myName, avatar: m.avatar });
        this.menu.setProfile({ name: this.myName, avatar: m.avatar });
        this.shopPanel.update(m.avatar, this.cash);
        sound.play('register');
        showBubble(this.player.rig.root, { text: 'Looking good! ✨' });
        const shop = this.shopOf(this.shopPanel.which);
        if (shop && this.shopPanel.open) {
          shop.thank(this.timer.getElapsed());
          showBubble(shop.worker.root, { text: 'Gorgeous! Come back soon!' });
        }
      } else {
        this.remotes.restyle(m.playerId, m.avatar);
        this.applySeats();
      }
    });
    conn.on('transferCode', (m) =>
      this.profilePanel.showTransferCode(m.code, m.expiresAt, this.clock.now()),
    );
    conn.on('profile', (m) => {
      if (this.profilePanel.open)
        this.profilePanel.render(m.name, m.accountId, m.stats, m.leaderboard);
    });
    conn.on('chat', (m) => {
      // The NPC patrons' chatter shows over their heads, not in the chat log.
      if (!this.remotes.isNpc(m.from)) this.chat.add(m.name, m.text);
      const rig = this.rigOf(m.from);
      if (rig) showBubble(rig.root, { text: m.text });
    });
    conn.on('rangeRound', (m) => {
      this.range.start(m.lane, m.seed);
      this.player.rotY = Math.PI; // facing downrange
    });
    conn.on('rangeResult', (m) => {
      this.range.result(m);
      this.orbit.setShot(null);
      this.player.rig.root.visible = true;
    });
    conn.on('rangeFired', (m) => this.range.heard(m.lane));
    conn.on('sky', ({ shift, weather }) => (this.sky.setting = { shift, weather }));
    conn.on('modMenu', (m) => this.modPanel.set(m));
    conn.on('modMoved', (m) => {
      this.player.teleport(m.x, m.z, m.rotY, m.level);
      this.orbit.state.yaw = m.rotY + Math.PI; // behind you
    });
    conn.on('body', (m) => {
      // (At the gym, the end of the set says so.)
      if (this.player.inDeep && m.body.endurance > this.bodyHud.body.endurance)
        toast(this.ui, `🏊 Endurance up to level ${shownLevel(m.body.endurance)}!`);
      this.bodyHud.set(m.body);
    });
    conn.on('gymUse', (m) => this.gym.onUse(m.playerId, m.spot, this.me));
    conn.on('gymResult', (m) =>
      this.gym.result(
        m,
        m.station === 'treadmill' ? this.bodyHud.body.endurance : this.bodyHud.body.strength,
      ),
    );
    conn.on('fainted', (m) => {
      const time = this.timer.getElapsed();
      const rig = this.rigOf(m.playerId);
      if (!rig) return;
      const at = { x: m.x, z: m.z };
      this.knockouts.start(m.playerId, at, at, time, lieAt(rig.root.position.y), FAINT_MS / 1000);
      showBubble(rig.root, { text: '😵' });
      if (m.playerId === this.me)
        toast(
          this.ui,
          '😵 You fainted! Eat something, or rest on a bench, to get your health back.',
        );
    });
    conn.on('paintMatch', (m) => this.paint.onMatch(m.match));
    conn.on('paintBots', (m) => this.paint.onBots(m.bots));
    conn.on('paintCrouch', (m) => this.paint.onCrouch(m.id, m.on));
    conn.on('paintSplat', (m) => this.paint.onSplat(m));
    conn.on('paintRespawn', (m) => this.paint.onRespawn(m));
    conn.on('paintResult', (m) => this.paint.onResult(m));
    conn.on('slapped', (m) => {
      const time = this.timer.getElapsed();
      if (m.target.startsWith('townie-'))
        this.townsfolk.knock(m.target, m.to, time + SLAP_DOWN_MS / 1000);
      if (this.levelOf(m.by) === 0) this.townsfolk.scare(m.from, 11, time, m.target);
      const rig = this.rigOf(m.target);
      if (!m.shot) this.rigOf(m.by)?.gesture('slap', time);
      if (!rig) return;
      const mine = m.target === this.me;
      const down = (m.downMs ?? SLAP_DOWN_MS) / 1000;
      this.knockouts.start(m.target, m.from, m.to, time, lieAt(rig.root.position.y), down);
      showBubble(rig.root, { text: '💥' });
      const p = rig.root.position;
      const at = mine ? undefined : { x: p.x, z: p.z, level: this.remotes.levelOf(m.target) };
      if (!m.shot) sound.play('slap', { at });
      window.setTimeout(() => {
        sound.play('thud', {
          at: mine ? undefined : { x: m.to.x, z: m.to.z, level: at?.level ?? 0 },
        });
        if (rig) showBubble(rig.root, { text: '💫' });
      }, SLAP_FLIGHT_MS);
      if (mine) toast(this.ui, `💥 ${this.remotes.nameOf(m.by) ?? 'Someone'} slapped you!`);
    });
    conn.on('guns', (m) => {
      const more = m.owned.length > this.guns.owned.length && this.gunPanel.open;
      this.guns.owned = m.owned;
      if (more) toast(this.ui, 'All yours! Q to get it out');
    });
    conn.on('gunDrawn', (m) => this.guns.onDrawn(m.id, m.gun));
    conn.on('shots', (m) => {
      this.guns.onShots(m);
      const at = this.rigOf(m.by)?.root.position;
      if (at) this.townsfolk.scare(at, 26, this.timer.getElapsed());
    });
    conn.on('punched', (m) => {
      const time = this.timer.getElapsed();
      const rig = this.rigOf(m.target);
      if (m.by !== this.me) this.rigOf(m.by)?.gesture(Math.random() < 0.5 ? 'jab' : 'cross', time);
      if (this.levelOf(m.by) === 0) this.townsfolk.scare(m, 9, time);
      if (!rig) return;
      rig.gesture('flinch', time);
      showBubble(rig.root, { text: '💢' });
      const mine = m.target === this.me;
      sound.play('thud', mine ? {} : { at: { x: m.x, z: m.z, level: this.levelOf(m.target) } });
      if (mine) this.player.teleport(m.x, m.z, this.player.rotY, this.player.level);
    });
    conn.on('emote', (m) => {
      const rig = this.rigOf(m.from);
      if (!rig) return;
      rig.playEmote(m.emote, this.timer.getElapsed());
      showBubble(rig.root, { emote: m.emote });
      // Each critter has its own voice, a little higher or lower than the next.
      const p = rig.root.position;
      const level = p.y > STOREY_HEIGHT / 2 ? 1 : 0;
      if (level === 0) this.townsfolk.answer(p, m.emote, this.timer.getElapsed());
      sound.play(m.emote, {
        at: m.from === this.me ? undefined : { x: p.x, z: p.z, level },
        pitch: 0.85 + (hashOf(m.from) % 40) / 100,
      });
    });
    conn.on('error', (m) => {
      if (this.lobby) toast(this.ui, m.message);
      this.cars.customs.refused();
      // A spin that was turned down: the stake never left.
      if (this.spinStake) {
        this.spinStake = null;
        this.refreshChips();
      }
    });
  }

  /**
   * Chips shown in the HUD: the wallet plus anything on the table in a hand
   * that's still being played (Hold'em moves your stack onto the table).
   */
  private refreshChips(): void {
    // Don't spoil a spin: show the stake gone, but not the result until the wheel or reels stop.
    const spinning = this.myScreen()?.spinning ?? false;
    if (this.spinStake && (spinning || !this.spinStake.answered)) {
      this.chipsDirty = true;
      return this.showChips(this.spinStake.from - this.spinStake.bet);
    }
    if (spinning) {
      this.chipsDirty = true;
      return;
    }
    this.chipsDirty = false;
    this.spinStake = null;
    const view = this.myTable && this.tableViews.get(this.myTable.id);
    const hand = view?.game === 'holdem' && view.state.phase === 'playing' ? view.state : null;
    const me = hand?.players.find((p) => p.id === this.me);
    // A blackjack bet waiting for the deal is already out of your hands.
    const waiting =
      view?.game === 'blackjack' && view.state.phase === 'betting'
        ? (this.me && view.state.bets[this.me]) || 0
        : 0;
    this.showChips(this.wallet + (me ? me.stack + me.committed : 0) - waiting);
  }

  private showChips(chips: number): void {
    this.shownChips = chips;
    this.hud.setWallet(chips, this.cash);
  }

  /** Every seat at this table is taken, and at least one by a patron (who could move along). */
  private nudgeable(tableId: string): boolean {
    const occupants = this.tables.get(tableId)?.occupants;
    if (!occupants || occupants.includes(null)) return false;
    return occupants.some((id) => id !== null && this.remotes.isNpc(id));
  }

  /** Open a shop's shelves, and step onto its fitting spot to try things on. */
  private openShop(kind: ShopKind): void {
    if (!this.myAvatar) return;
    this.shopPanel.show(kind, this.myAvatar, this.cash);
    const rig = this.player.rig.root;
    this.fitting.start(kind, rig, this.player, rig.position.y);
  }

  /** An open shop's model (with its worker), if this area has it. */
  /** Step back from the heart in the tree, if we're looking at it. */
  private leaveHeart(): void {
    if (!this.loveTree.looking) return;
    this.orbit.dropShot(this.loveTree.leave());
    this.player.rig.root.visible = true;
  }

  private shopOf(kind: ShopModel['kind']) {
    return this.casino.outside?.shops.find((s) => s.kind === kind) ?? null;
  }

  /** The sounds of a table changing: yours in full, others only from close by. */
  private tableSounds(tableId: string, prev: TableView | null, next: TableView): void {
    if (!this.me) return;
    const table = CASINO_FLOOR.tables.find((t) => t.id === tableId);
    if (!table) return;
    const mine = this.myTable?.id === tableId;
    const at = { x: table.x, z: table.z, level: table.level ?? 0 };
    const near =
      at.level === this.player.level && Math.hypot(at.x - this.player.x, at.z - this.player.z) < 8;
    if (!mine && !near) return;
    for (const cue of tableCues(prev, next, this.me)) {
      if (cue === 'yourTurn' && !mine) continue;
      sound.play(cue, { at: mine ? undefined : at });
    }
  }

  private act(
    action: Extract<Parameters<Connection['send']>[0], { type: 'tableAction' }>['action'],
  ): void {
    if (!this.myTable) return;
    this.conn?.send({ type: 'tableAction', tableId: this.myTable.id, action });
    if (action.action.type === 'drop' && this.spinStake) {
      // Another plinko chip while others are still falling: its stake leaves too.
      this.spinStake.bet += action.action.bet;
      this.spinStake.answered = false;
      this.refreshChips();
    } else if (action.action.type === 'spin' || action.action.type === 'drop') {
      this.spinStake = { from: this.shownChips, bet: action.action.bet, answered: false };
      this.refreshChips();
    }
    // Chips going down on the felt (the slots lever and the dice have their own sounds).
    const a = action.action as { type: string };
    if (['bet', 'bets', 'call', 'raise', 'allIn', 'double', 'split'].includes(a.type))
      sound.play('chip');
  }

  private myScreen(): Screens[GameKind] | null {
    return this.myTable ? this.screens[this.myTable.game] : null;
  }

  /** Draw a table's state on its game's screen. */
  private renderScreen(view: TableView): void {
    if (!this.me) return;
    switch (view.game) {
      case 'holdem':
        return this.screens.holdem.render(view.state, this.me, this.wallet);
      case 'blackjack':
        return this.screens.blackjack.render(view.state, this.me, this.wallet);
      case 'roulette':
        return this.screens.roulette.render(view.state, this.me, this.wallet);
      case 'slots':
        return this.screens.slots.render(view.state, this.me, this.wallet);
      case 'craps':
        return this.screens.craps.render(view.state, this.me, this.wallet);
      case 'wheel':
        return this.screens.wheel.render(view.state, this.me, this.wallet);
      case 'plinko':
        return this.screens.plinko.render(view.state, this.me, this.wallet);
      case 'horses':
        return this.screens.horses.render(view.state, this.me, this.wallet);
    }
  }

  /** F: slap whoever's beside you (or swipe at thin air). */
  private trySlap(conn: Connection): void {
    const time = this.timer.getElapsed();
    if (time - this.lastPunchAt < PUNCH_GAP_MS / 1000) return;
    if (time - this.lastSlapAt < SLAP_COOLDOWN_MS / 1000) return;
    if (this.player.seated || this.knockouts.isDown(this.me, time)) return;
    const p = this.player;
    const player = this.remotes.nearestStanding(p.x, p.z, p.level, SLAP_REACH);
    const townie = p.level === 0 ? this.townsfolk.nearest(p.x, p.z, SLAP_REACH) : null;
    const playerAt = player && this.remotes.rig(player.id)?.root.position;
    const officer = p.level === 0 ? this.cars.officers.nearest(p.x, p.z, SLAP_REACH) : null;
    const who =
      officer ??
      (townie && (!playerAt || townie.d < Math.hypot(playerAt.x - p.x, playerAt.z - p.z))
        ? townie
        : player);
    if (who) {
      // Face them, then swing (the crack comes when the server says it landed).
      const them = this.rigOf(who.id)?.root.position;
      if (them) p.rotY = Math.atan2(them.x - p.x, them.z - p.z);
      // Another player: two punches, then the big one.
      if (who === player && this.punch(time) < 2) {
        conn.send({ type: 'punch', targetId: who.id });
        return;
      }
      this.punches = 0;
      this.lastSlapAt = time;
      conn.send({ type: 'slap', targetId: who.id });
    } else {
      this.punch(time);
      sound.play('whoosh');
    }
  }
  /** Throw the next punch of a run. Returns how many came before it. */
  private punch(time: number): number {
    const n = time - this.lastPunchAt < COMBO_MS / 1000 ? this.punches : 0;
    if (n < 2) this.player.rig.gesture(n % 2 ? 'cross' : 'jab', time);
    else this.player.rig.gesture('slap', time);
    this.lastPunchAt = time;
    this.punches = n >= 2 ? 0 : n + 1;
    return n;
  }
  private punches = 0;
  private lastPunchAt = -Infinity;
  private lastSlapAt = -Infinity;
  private readonly knockouts = new Knockouts();

  private levelOf(playerId: string): number {
    return playerId === this.me ? this.player.level : this.remotes.levelOf(playerId);
  }

  private rigOf(playerId: string): CharacterRig | undefined {
    if (playerId === this.me) return this.player.rig;
    return (
      this.remotes.rig(playerId) ??
      this.townsfolk.find(playerId)?.rig ??
      this.cars.officers.rig(playerId)
    );
  }

  private updatePlayerCount(): void {
    if (this.lobby) {
      this.hud.setPlayerCount(this.remotes.humanCount + 1, this.lobby.capacity);
    }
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
      this.remotes.setSeat(id, seatOf.get(id)?.seat ?? this.perchSeat(id), now);
    const mine = this.me ? seatOf.get(this.me) : undefined;
    const myPerch = this.me ? this.perchSeat(this.me) : null;
    if (!!(mine ?? myPerch) !== this.player.seated) {
      this.player.seatAt(mine?.seat ?? myPerch);
      // Always through standShot, which also ends a stand's view (and shows you again).
      const fromStand = this.standShot(mine ? null : this.myPerch);
      const atTable = mine ? this.tableShot(mine.table.id, mine.seat) : null;
      this.tableView = atTable ? { base: atTable, yaw: 0, pitch: 0, zoom: 1 } : null;
      this.orbit.setShot(mine ? atTable : fromStand);
      // At the Track Window you see from your own eyes, as in the stands: your critter
      // hidden, and dragging turns your head (not round the table).
      if (mine?.table.id === 'horses-2' && atTable) {
        this.player.rig.root.visible = false;
        const d = atTable.lookAt.clone().sub(atTable.position);
        const yaw = Math.atan2(d.x, d.z);
        this.standView = {
          eye: atTable.position.clone(),
          yaw,
          pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)),
          facing: yaw,
        };
        this.tableView = null;
      }
    }
    this.hint.textContent = onWheel(this.myPerch) ? WHEEL_HINT : myPerch ? PERCHED_HINT : HINT;
    const wasAt = this.myTable?.id;
    this.myTable = mine?.table ?? null;
    sound.setSeated(this.myTable !== null);
    // A smaller chat while a game's controls fill the bottom of the screen.
    this.chat.setCompact(this.myTable !== null);
    if (this.myTable?.id !== wasAt) {
      for (const [game, screen] of Object.entries(this.screens)) {
        screen.show(game === this.myTable?.game);
      }
      if (!this.myTable) this.verifyDialog.close();
      const view = this.myTable && this.tableViews.get(this.myTable.id);
      if (view) this.renderScreen(view);
    }
    this.hint.hidden = !this.lobby || this.myTable !== null;
    for (const [id, label] of this.casino.labels) label.visible = id !== this.myTable?.id;
    const tablemates = new Set(
      this.myTable ? this.myTable.occupants.filter((id): id is string => !!id) : [],
    );
    this.remotes.hideTagsFor(tablemates);
    this.refreshChips();
  }

  /**
   * Facing the cashier across the counter, from off to the player's left.
   * The player ends up behind the trade panel (on the right of the screen)
   * and the attendant stays in view on the left.
   */
  /** A stool, couch or bench by its id, in town or in the home you're in. */
  private seatBy(id: string | null | undefined): LoungeSeat | undefined {
    if (!id) return undefined;
    const { seats } = (id.startsWith('home-') && this.homes.layout) || CASINO_FLOOR;
    return seats.find((s) => s.id === id);
  }

  /** Where a player sits if they're on a bar stool or couch. */
  private perchSeat(
    playerId: string,
  ): { x: number; y?: number; z: number; rotY: number; lift: number } | null {
    const id = this.perches.get(playerId);
    const cabin = id && wheelSeat(id, this.clock.now());
    if (cabin) {
      const at = { ...cabin, lift: sitLift(CABIN_BENCH) };
      this.wheelSeats.set(playerId, at);
      return at;
    }
    this.wheelSeats.delete(playerId);
    const seat = this.seatBy(id);
    return seat ? { x: seat.x, z: seat.z, rotY: seat.rotY, lift: sitLift(seat.height) } : null;
  }

  /**
   * Sitting in the stands: the view over your shoulder, across the middle of the track it
   * looks over (the orbit camera would sit behind the stand).
   */
  /**
   * Sat on a seat that isn't at a table (a couch, a bench, a bar stool, the stands): your own
   * eyes, first person, facing the way the seat faces (in the stands, the middle of the track
   * it looks over). Drag to look round (see lookFromStand); your critter is hidden so its head
   * isn't in the way.
   */
  private standShot(perch: string | null): CameraShot | null {
    this.standView = null;
    this.player.rig.root.visible = true;
    const cabin = perch && wheelSeat(perch, this.clock.now());
    if (cabin) {
      const { rotY } = cabin;
      this.standView = { eye: wheelEye(cabin), yaw: rotY, pitch: -0.08, facing: rotY };
      this.player.rig.root.visible = false;
      return this.standViewShot();
    }
    const seat = this.seatBy(perch);
    if (!seat) return null;
    const stand = GRANDSTANDS.find((s) => standRow(s, seat.x, seat.z) >= 0);
    let yaw = seat.rotY;
    let pitch = -0.08;
    let eye: THREE.Vector3;
    if ((seat.kind === 'bleacher' || seat.kind === 'log') && stand) {
      // A stand's seats are at their height above the ground already.
      eye = new THREE.Vector3(seat.x, seat.height + 0.95, seat.z);
      const line = stand.track === 'downs' ? [DOWNS_TRACK] : TRACKS[stand.track].line;
      const mid = line.reduce(
        (m, p) => ({ x: m.x + p.x / line.length, z: m.z + p.z / line.length }),
        { x: 0, z: 0 },
      );
      yaw = Math.atan2(mid.x - seat.x, mid.z - seat.z);
      pitch = -Math.atan2(eye.y, Math.hypot(mid.x - seat.x, mid.z - seat.z));
    } else {
      const ground = heightAt(CASINO_FLOOR, seat.x, seat.z, levelOf(seat));
      // The head sits over the back of the seat, a little behind its middle.
      eye = new THREE.Vector3(
        seat.x - Math.sin(seat.rotY) * 0.3,
        ground + seat.height + 0.95,
        seat.z - Math.cos(seat.rotY) * 0.3,
      );
      // On a couch facing a TV: look at the TV (it hangs high on the wall).
      const level = levelOf(seat);
      const tv = CASINO_FLOOR.tvs.find((t) => {
        const dx = t.x - seat.x;
        const dz = t.z - seat.z;
        const d = Math.hypot(dx, dz);
        return (
          levelOf(t) === level &&
          d < 12 &&
          (dx * Math.sin(seat.rotY) + dz * Math.cos(seat.rotY)) / d > 0.6
        );
      });
      if (tv) {
        const y = floorHeight(CASINO_FLOOR, level) + tv.y;
        yaw = Math.atan2(tv.x - seat.x, tv.z - seat.z);
        // Not straight up at it: tilted that far the picture looks skewed. Most of the TV
        // shows in the top of the view, and dragging looks up the rest of the way.
        pitch = Math.min(0.25, Math.atan2(y - eye.y, Math.hypot(tv.x - seat.x, tv.z - seat.z)));
      }
    }
    this.standView = { eye, yaw, pitch, facing: seat.rotY };
    this.player.rig.root.visible = false;
    return this.standViewShot();
  }

  /** Sat at a game table: its shot, and how far you've turned the camera round from it. */
  private tableView: { base: CameraShot; yaw: number; pitch: number; zoom: number } | null = null;

  /**
   * At a table, drag to swing the camera round the table (and up or down), and scroll to
   * move in or out; it stays on the table, so the game is always in view.
   */
  private lookAtTable(dx: number, dy: number, wheel: number): void {
    const v = this.tableView!;
    if (!dx && !dy && !wheel) return;
    const sens = 0.004;
    v.yaw = Math.max(-1.4, Math.min(1.4, v.yaw - dx * sens));
    v.zoom = Math.max(0.6, Math.min(1.8, v.zoom * 1.1 ** wheel));
    const off = v.base.position.clone().sub(v.base.lookAt);
    const r = off.length();
    const elevation = Math.asin(off.y / r);
    v.pitch = Math.max(0.12 - elevation, Math.min(1.35 - elevation, v.pitch + dy * sens));
    const heading = Math.atan2(off.x, off.z) + v.yaw;
    const up = elevation + v.pitch;
    const dist = r * v.zoom;
    const position = v.base.lookAt
      .clone()
      .add(
        new THREE.Vector3(
          Math.sin(heading) * Math.cos(up) * dist,
          Math.sin(up) * dist,
          Math.cos(heading) * Math.cos(up) * dist,
        ),
      );
    this.orbit.setShot({ position, lookAt: v.base.lookAt.clone() });
  }

  /** The first-person view from a seat (not at a table), while you're on one. */
  private standView: { eye: THREE.Vector3; yaw: number; pitch: number; facing: number } | null =
    null;

  private standViewShot(): CameraShot | null {
    const v = this.standView;
    if (!v) return null;
    const dir = new THREE.Vector3(
      Math.sin(v.yaw) * Math.cos(v.pitch),
      Math.sin(v.pitch),
      Math.cos(v.yaw) * Math.cos(v.pitch),
    );
    return { position: v.eye.clone(), lookAt: v.eye.clone().add(dir) };
  }

  /** Drag to look round from your seat: well round to either side, up and down a little. */
  private lookFromStand(dx: number, dy: number): void {
    const v = this.standView!;
    const sens = 0.004;
    const turn = Math.atan2(
      Math.sin(v.yaw - dx * sens - v.facing),
      Math.cos(v.yaw - dx * sens - v.facing),
    );
    v.yaw = v.facing + Math.max(-2, Math.min(2, turn));
    v.pitch = Math.max(-0.9, Math.min(0.9, v.pitch - dy * sens));
    this.orbit.setShot(this.standViewShot());
  }

  /** Round they go: whoever's on the big wheel, and your view if you're on it. */
  private turnWheel(): void {
    for (const [id, seat] of this.wheelSeats) {
      const cabin = wheelSeat(this.perches.get(id) ?? '', this.clock.now());
      if (!cabin) {
        this.wheelSeats.delete(id);
        continue;
      }
      Object.assign(seat, cabin);
      if (id !== this.me || !this.standView) continue;
      this.standView.eye.copy(wheelEye(cabin));
      this.orbit.setShot(this.standViewShot());
    }
  }

  private get myPerch(): string | null {
    return (this.me && this.perches.get(this.me)) ?? null;
  }

  /** A drink or food in your paw. */
  private get holding(): boolean {
    const status = this.me ? this.drinks.status(this.me) : undefined;
    return !!(status?.held || status?.food);
  }

  /** Who serves at a food stall. */
  private cookAt(stall: string): CharacterRig | undefined {
    return stall === PIER_STALL.id ? this.iceCream.rig : this.casino.food?.cooks.get(stall);
  }

  private stationShot(kind: 'cashier' | 'bar' | 'dealership'): CameraShot | null {
    const s = CASINO_FLOOR.stations.find((x) => x.kind === kind);
    if (!s) return null;
    const front = { x: Math.sin(s.rotY), z: Math.cos(s.rotY) };
    // Looking at the counter (toward -front), screen-right is this direction.
    const right = { x: front.z, z: -front.x };
    const floorY = floorHeight(CASINO_FLOOR, levelOf(s));
    const at = (side: number, out: number, y: number) =>
      new THREE.Vector3(
        s.x + right.x * side + front.x * out,
        floorY + y,
        s.z + right.z * side + front.z * out,
      );
    return { position: at(-2.6, 4.6, 3.4), lookAt: at(1.0, 0, 1.9) };
  }

  /** Over-the-shoulder view of a table from a seat, looking at the felt. */
  /** A job's pin on the town map (the next mailbox), kept up to date; yours is left alone. */
  private syncJobPin(): void {
    const want = this.jobs.mapPin() ?? this.missions.mapPin();
    const have = this.townMap.currentPin;
    if (want) {
      if (have?.by !== 'job' || have.x !== want.x || have.z !== want.z) this.townMap.setPin(want);
    } else if (have?.by === 'job') this.townMap.setPin(null);
  }

  private tableShot(tableId: string, seat: Seat): CameraShot {
    const model = this.casino.tables.get(tableId)!;
    // The Track Window: out over the counter at the track, not down at a screen.
    const shot =
      model.layout.game === 'horses' && model.layout.z < CASINO_BACK
        ? TRACK_WINDOW_SHOT
        : TABLE_SHOTS[model.layout.game];
    // What to look at, in the table's own coordinates (e.g. the roulette wheel).
    const focus = model.group.localToWorld(new THREE.Vector3(...shot.focus));
    // A prize wheel is watched face on, from straight out in front (past the player at its side).
    if (model.layout.game === 'wheel' || model.layout.game === 'plinko')
      return {
        position: model.group.localToWorld(new THREE.Vector3(0, shot.up, shot.back)),
        lookAt: focus.clone().setY(focus.y - shot.drop),
      };
    const toFocus = new THREE.Vector3(focus.x - seat.x, 0, focus.z - seat.z).normalize();
    const floorY = floorHeight(CASINO_FLOOR, levelOf(model.layout));
    const position = new THREE.Vector3(seat.x, floorY + shot.up, seat.z).addScaledVector(
      toFocus,
      -shot.back,
    );
    // Aim a little short of the focus so it sits above the screen's controls.
    const lookAt = focus
      .clone()
      .addScaledVector(toFocus, -shot.lead)
      .setY(focus.y - shot.drop);
    return { position, lookAt };
  }

  // ---------------------------------------------------------------- per frame

  /** Running slowly on High? Go down to Low, unless they picked High themselves. */
  private watchSpeed(timestamp: number): void {
    const ms = timestamp - this.lastFrameAt;
    this.lastFrameAt = timestamp;
    const { real } = this;
    if (this.lobby) real.pace(ms);
    if (!this.lobby || !real.on || real.waiting || real.chosen !== 'high')
      return this.slowWatch.reset();
    if (!this.slowWatch.add(ms) || pickedHigh()) return;
    void real.choose('low');
    toast(this.ui, 'Running slowly, so graphics are now on Low · change it in ⚙️ Settings', 6000);
  }

  private frame(timestamp: number): void {
    this.watchSpeed(timestamp);
    this.timer.update(timestamp);
    const dt = Math.min(this.timer.getDelta(), 0.05);
    const time = this.timer.getElapsed();
    const inLobby = this.lobby !== null;

    const look = this.input.consumeLook();
    if (inLobby && this.standView) this.lookFromStand(look.dx, look.dy);
    else if (inLobby && this.tableView) this.lookAtTable(look.dx, look.dy, look.wheel);
    // Paintball's first person: the mouse turns your head (no zoom).
    else if (inLobby && (this.paint.playing || this.homes.decorating)) {
      this.orbit.look(look.dx, look.dy, 0);
      this.homes.wheel(look.wheel);
    } else if (inLobby && !this.orbit.inShot) this.orbit.look(look.dx, look.dy, look.wheel);
    else if (!inLobby) this.orbit.state.yaw += dt * 0.15; // slow showcase spin behind the menu

    const drunkAmount = this.drunkFrame(inLobby, time, dt);
    // Behind the wheel the car moves you; during a break-in you stay put.
    // Holding the mouse down to look round: the car camera stays where you point it.
    const flying = inLobby && this.air.frame(dt, this.input.looking);
    const sailing = inLobby && !flying && this.boats.frame(dt, this.input.looking);
    const driving = flying || sailing || (inLobby && this.cars.driveFrame(dt, this.input.looking));
    if (inLobby) {
      this.races.frame(this.input);
      this.fans.update(
        time,
        this.player,
        (track) =>
          track === 'downs'
            ? this.casino.outside?.downs.racing(this.clock.now())
              ? 'racing'
              : null
            : this.races.crowd(track),
        new Set(this.perches.values()),
      );
    }
    if (inLobby) {
      this.jobs.frame(time);
      this.missions.frame(time);
      this.moving.frame();
    }
    const knocked = this.knockouts.isDown(this.me, time);
    this.player.frozen =
      !inLobby ||
      driving ||
      this.cars.heist.open ||
      this.missions.busy ||
      this.fitting.active ||
      knocked ||
      this.range.busy ||
      this.rings.busy ||
      this.paint.out ||
      this.gym.busy ||
      this.homes.playing;
    this.turnWheel();
    this.rings.update(time, dt, this.player);
    this.iceCream.update(time, this.player);
    this.gunFrame(inLobby && !driving && !knocked, dt);
    // GTA-style: walking always goes the way the camera points, so dragging while walking
    // steers you (the critter turns smoothly). The camera stays wherever you leave it.
    // Running uses stamina; out of it (or badly hurt), you walk.
    this.bodyHud.show(inLobby);
    const walking = this.input.moveAxes();
    const running =
      this.input.sprinting && (walking.x !== 0 || walking.y !== 0) && !this.player.frozen;
    // Arms full (a mover carrying something): no running.
    this.swimFrame(time, walking.x !== 0 || walking.y !== 0);
    const stroking = this.player.inDeep && (walking.x !== 0 || walking.y !== 0);
    this.player.canSprint =
      this.bodyHud.frame(running, dt, stroking && !this.player.frozen) &&
      !this.moving.isCarrying(this.me);
    this.player.update(this.input, this.orbit.state.yaw, time, dt);
    if (knocked) {
      // Flying: the camera follows you through the air.
      const at = this.knockouts.spot(this.me, time);
      if (at) [this.player.x, this.player.z] = [at.x, at.z];
    }
    this.knockouts.apply(this.me, this.player.rig, time);
    this.guns.update(time, dt);
    if (this.fitting.active) {
      // Trying things on: drag or A/D turn your critter round on its spot.
      const key = (...codes: string[]) => (codes.some((c) => this.input.isDown(c)) ? 1 : 0);
      const turn = key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft');
      this.fitting.update(this.player.rig.root, look.dx, turn, dt);
    }
    if (inLobby && !flying && !sailing) this.cars.keepOut();
    // Walked off (or sat down, been bowled over, or left) while looking at the heart in the tree.
    if (!inLobby || knocked || this.player.seated || this.loveTree.gone(this.player))
      this.leaveHeart();
    this.loveTree.update(dt, time, this.player, this.sky.light.night);
    const focus = this.player.focus;
    const head = new THREE.Vector3(focus.x, focus.y + (inLobby ? 2.2 : 1.6), focus.z);
    this.orbit.reach =
      inLobby && !this.onRoof && !this.air.busy && !sailing
        ? (this.homes.reach(focus) ?? shopReach(focus))
        : null;
    this.orbit.update(head, dt);
    if (this.homes.inside && !this.player.seated)
      this.player.rig.root.visible = !this.homes.hidesYou(this.camera.position);
    this.fader.update(this.camera.position, head, dt);
    // Light the floor we're on.
    this.casino.setViewLevel(this.onRoof ? 0 : this.player.level);
    this.casino.outside?.downs.update(this.clock.now(), dt, focus);
    this.casino.outside?.signals.update(this.clock.now());
    this.casino.outside?.outskirts.update(this.clock.now());
    this.casino.outside?.update(time, dt, this.camera.position, [
      focus,
      ...this.remotes.positions(),
    ]);
    // The room tilts gently when you've had a few.
    if (drunkAmount > 0) this.camera.rotateZ(Math.sin(time * 0.7) * 0.07 * drunkAmount);

    // The map: in a lobby, but not while sat at a table (its screen fills the corner).
    const mapShown = inLobby && !this.player.seated && !this.fitting.active;
    this.townMap.show(mapShown);
    if (mapShown) {
      if (this.input.wasPressed('KeyM')) this.townMap.toggleBig();
      if (this.townMap.bigOpen && this.input.wasPressed('Escape')) this.townMap.closeBig();
      // At home, you're where your house is.
      this.townMap.home = this.homes.mark;
      const cars = this.cars.onMap();
      this.townMap.car = cars.mine;
      this.townMap.drivers = cars.drivers;
      const sirens = this.cars.fleet.sirens();
      this.townMap.police = sirens;
      sound.setSiren(sirens);
      this.townMap.pilots = this.air.pilots();
      this.townMap.skippers = this.boats.skippers();
      this.townMap.flying = this.air.busy || this.boats.busy;
      this.townMap.update(
        this.homes.address ?? focus,
        this.orbit.state.yaw,
        this.remotes.humanPositions(),
        dt,
      );
      this.syncJobPin();
    }
    const tips = !this.homes.own || this.player.seated ? HINT : HOME_HINT;
    const hint = this.homes.decorating ? DECORATE_HINT : tips;
    const now = this.hint.textContent;
    if (now !== hint && (now === HINT || now === HOME_HINT || now === DECORATE_HINT))
      this.hint.textContent = hint;
    if (inLobby) this.lobbyFrame(dt);
    else this.prompt.show(undefined);

    const screen = this.myScreen();
    if (screen?.visible) screen.tick();
    if (this.chipsDirty && !screen?.spinning) this.refreshChips();
    this.remotes.update(performance.now(), time);
    for (const id of this.remotes.ids()) {
      const rig = this.remotes.rig(id);
      if (rig) this.knockouts.apply(id, rig, time);
    }
    // Whoever's on a gym machine, posed on it (after everyone's moved).
    if (inLobby) this.gym.pose(time, dt, this.me);
    const fleet = this.cars.fleet;
    fleet.viewer = this.camera.position;
    this.clearTheAir();
    this.cars.update(performance.now(), time, dt);
    this.air.update(performance.now(), time, dt);
    this.boats.update(performance.now(), time, dt);
    this.townsfolk.rain = this.sky.weather.rain;
    this.townsfolk.update(
      // The server's clock, so everyone (and the server, for slaps) sees each one in one spot.
      this.clock.now() / 1000,
      time,
      dt,
      this.camera.position,
      fleet.ids().flatMap((id) => {
        const pose = fleet.poseOf(id);
        return pose ? [{ id, x: pose.x, z: pose.z }] : [];
      }),
    );
    if (inLobby && !driving && this.player.level === 0)
      this.townsfolk.meet(this.player, this.cars.stars, this.sky.light.night > 0.5, time);
    for (const id of this.townsfolk.downIds()) {
      const rig = this.townsfolk.find(id)?.rig;
      if (rig) this.knockouts.apply(id, rig, time);
    }
    for (const id of this.cars.officers.downIds()) {
      const rig = this.cars.officers.rig(id);
      if (rig) this.knockouts.apply(id, rig, time);
    }
    if (inLobby && this.input.wasPressed('KeyG')) {
      this.real.toggle();
      toast(
        this.ui,
        this.real.chosen === 'cartoon'
          ? 'Old look · G for the new one'
          : this.real.waiting
            ? 'New look coming up…'
            : 'New look on · G for the old one',
      );
    }
    this.cars.fleet.setRealIfChanged(this.real.on);
    this.races.setReal(this.real.on);
    this.homes.update(time, this.camera.position, this.real.on);
    const outside = underTheSky(focus) || this.onRoof || this.air.height > 9;
    this.sky.update(this.clock.now(), dt, time, this.camera.position, {
      out: outside,
      aloft: this.lookout > 1,
      inLobby,
      lowDetail: this.real.chosen === 'low',
    });
    const mine = this.cars.drivingPose();
    this.real.headlights = mine && { ...mine, y: this.cars.fleet.heightOf(mine.carId) };
    this.cars.fleet.lampGlow = this.real.on ? 1 + 2.5 * this.sky.light.lamps : 1;
    this.real.update(dt, outside, this.camera.position, focus);
    this.casino.followShadow(focus);
    this.casino.update(time, dt);
    this.drinks.update(time);
    // The nearest TV in earshot, a few times a second.
    if (time - this.lastTvCheck > 0.3) {
      this.lastTvCheck = time;
      const ear = { x: focus.x, z: focus.z, level: this.player.level };
      const indoors = focus.z <= CASINO_FLOOR_EDGE;
      const i = inLobby && indoors ? nearestTv(CASINO_FLOOR.tvs, ear) : -1;
      const homeTv = this.homes.nearestTv();
      const tv = homeTv ? { ...homeTv, id: 'home-tv', level: 0 } : CASINO_FLOOR.tvs[i];
      const kind = tv ? this.casino.tvs.audioOf(tv.id) : null;
      sound.setTv(
        tv && kind
          ? { at: { x: tv.x, z: tv.z, level: tv.level ?? 0 }, kind, home: !!homeTv }
          : null,
      );
    }
    // Sounds get quieter with distance from you; the murmur drops outside.
    sound.setListener(
      { x: focus.x, z: focus.z, level: this.player.level },
      inLobby && (focus.z > CASINO_FLOOR_EDGE || this.homes.inside),
    );
    this.visibility.draw(time, this.camera.position, this.sight(), () => this.draw(time));
    this.input.endFrame();
  }

  private draw(time: number): void {
    if (this.real.on && !this.drunkPass.active) this.real.render();
    else
      this.drunkPass.render(
        () => (this.real.on ? this.real.picture() : this.outline.render(this.scene, this.camera)),
        time,
      );
  }

  /** What's worth drawing from here (see Visibility). */
  private sight(): Sight {
    const front = this.casino.outside?.frontWalls ?? [];
    return {
      // Up in the air the whole town's in view, and most of the things in it are specks.
      speck: Math.max(this.lookout > 12 ? SPECK_ALOFT : 0, this.real.speck),
      walls: !front.some((wall) => this.fader.isFaded(wall)),
    };
  }

  /**
   * How drunk we are this frame: slows and bends our walk, and sets the
   * screen effect. Returns the effect amount (0–1) for the camera tilt.
   */
  private drunkFrame(inLobby: boolean, time: number, dt: number): number {
    const state = inLobby && this.me ? this.drinks.state(this.me) : null;
    const level = state?.level ?? 0;
    this.player.speedScale = (state?.speed ?? 1) * (this.modPanel.speed ? MOD_SPEED : 1);
    this.player.wander = state ? wanderAngle(level, time, this.effectSetting) : 0;
    const ease = Math.min(1, dt * 2);
    const pass = this.drunkPass;
    pass.amount += (effectAmount(level, this.effectSetting) - pass.amount) * ease;
    pass.sleep += ((state?.asleep ? 1 : 0) - pass.sleep) * Math.min(1, dt * 3);
    if (pass.amount < 0.002) pass.amount = 0;
    if (pass.sleep < 0.002) pass.sleep = 0;
    if (this.me && inLobby) {
      const status = this.drinks.status(this.me);
      const asleepFor = status ? status.asleepUntil - this.clock.now() : 0;
      this.drinkHud.render(status, level, asleepFor, this.myTable !== null);
    }
    return pass.amount;
  }

  private openBar(): void {
    const stage = drunkStage(this.me ? this.drinks.state(this.me).level : 0);
    this.barPanel.show(this.myName, stage, this.cash, this.holding);
    this.orbit.setShot(this.stationShot('bar'));
  }

  /** On a bar stool or couch: E orders from a stool, Esc or WASD stands up. */
  private perchedFrame(conn: Connection, seatId: string): void {
    if (onWheel(seatId)) {
      // (Only Esc: a stray key would have you off at the top.)
      this.prompt.show(undefined);
      const t = performance.now();
      if (this.input.wasPressed('Escape') && t - this.lastStandAt > 800) {
        this.lastStandAt = t;
        conn.send({ type: 'stand' });
      }
      return;
    }
    const onStool = seatId.startsWith('stool');
    const order = this.interactions.find((p) => p.kind === 'bar');
    if (this.barPanel.open) {
      this.prompt.show(undefined);
      if (this.input.wasPressed('Escape')) this.barPanel.close();
      return;
    }
    if (this.homes.inside) {
      const { busy, prompt } = this.homes.sittingFrame(this.input);
      this.prompt.show(prompt);
      if (busy) return;
    } else this.prompt.show(onStool ? order : undefined);
    if (onStool && this.input.wasPressed('KeyE')) return this.openBar();
    const move = this.input.moveAxes();
    const now = performance.now();
    if ((this.input.wasPressed('Escape') || move.x || move.y) && now - this.lastStandAt > 800) {
      this.lastStandAt = now;
      conn.send({ type: 'stand' });
    }
  }

  /**
   * F to sip your drink or take a bite of your food (hold it to keep going till it's gone),
   * X to put it down.
   */
  private drinkControls(conn: Connection): void {
    if (!this.holding) return;
    if (this.input.wasPressed('KeyX')) {
      conn.send({ type: 'putDown' });
      return;
    }
    const now = performance.now();
    const food = this.me ? this.drinks.status(this.me)?.food : null;
    const gap = food ? BITE_COOLDOWN_MS : BAR.sipCooldownMs;
    if (this.input.isDown('KeyF') && now - this.lastSipAt > gap + 60) {
      this.lastSipAt = now;
      if (food) {
        conn.send({ type: 'bite' });
        sound.play(findFood(food.stall, food.item)?.item?.drink ? 'sip' : 'chomp');
      } else {
        conn.send({ type: 'sip' });
        sound.play('sip');
      }
    }
  }

  private get onRoof(): boolean {
    return this.player.level === ROOF_LEVEL;
  }

  /** How high up we are: flying, on a rooftop or the big wheel (0 on the ground, or indoors). */
  private get lookout(): number {
    return this.onRoof || onWheel(this.myPerch) ? this.player.focus.y : this.air.height;
  }

  /** Up in the air the haze draws back, so there's a town to look down on. */
  private clearTheAir(): void {
    const fog = this.scene.fog as THREE.Fog;
    // (Each look has its own fog: how it is on the ground, kept on it.)
    const ground = this.groundHaze.get(fog) ?? { near: fog.near, far: fog.far };
    this.groundHaze.set(fog, ground);
    const clear = clearAir(this.lookout);
    // (Rain and fog bring it in closer.)
    const closer = THREE.MathUtils.lerp(
      1,
      this.sky.light.clear,
      underTheSky(this.player.focus) ? 1 : 0,
    );
    Object.assign(fog, haze(ground.near * closer, ground.far * (0.35 + 0.65 * closer), clear));
    this.cars.fleet.farther = 1 + clear * 2;
    this.fans.farther = 1 + clear * 2;
    this.townsfolk.farther = 1 + clear * 4;
    // The city round the horizon.
    const dip = horizonDip(this.camera.position.y, fog.far, clear, CITY_RADIUS);
    this.sky.heavens.dip = dip;
    const far = Math.max(200, clear ? fog.far + 40 : 0);
    if (Math.abs(this.camera.far - far) < 0.5) return;
    this.camera.far = far;
    this.camera.updateProjectionMatrix();
  }
  private readonly visibility: Visibility;
  private readonly groundHaze = new WeakMap<THREE.Fog, FogRange>();

  /** The camera's still over the ring toss counter. */
  private ringView = false;

  private lobbyFrame(dt: number): void {
    const conn = this.conn;
    if (!conn) return;
    if (this.input.wasPressed('Backquote')) this.modPanel.toggle();
    this.drinkControls(conn);
    if (this.air.busy || this.boats.busy) return this.prompt.show(undefined);
    if (this.missions.vaultPanel.open) return this.prompt.show(undefined);
    if (this.cars.isDriving || this.cars.heist.open) {
      const pose = this.cars.inWorkCar ? this.cars.drivingPose() : null;
      const stop = pose ? this.jobs.truckPoint(pose.x, pose.z) : undefined;
      const garage = stop ? undefined : this.homes.parkPoint(this.cars.myCarPose);
      const shop = this.cars.shopPoint();
      this.prompt.show(stop ?? shop ?? garage);
      if (shop && this.input.wasPressed('KeyF')) this.cars.useShop();
      if (stop && this.input.wasPressed('KeyF'))
        conn.send({ type: 'deliverMail', houseId: stop.id });
      if (garage && this.input.wasPressed('KeyF')) {
        if (garage.id === 'park') conn.send({ type: 'homePark' });
        else {
          this.townMap.setPin({ ...MOD_SHOP_SPOT, label: 'Chip Customs', by: 'you' });
          toast(this.ui, '📍 Chip Customs is on your map');
        }
      }
      return;
    }
    const perch = this.myPerch;
    if (perch) return this.perchedFrame(conn, perch);
    if (this.player.seated) {
      this.prompt.show(undefined);
      if (this.input.wasPressed('Escape')) {
        if (this.verifyDialog.open) this.verifyDialog.close();
        else conn.send({ type: 'stand' });
      }
      return;
    }
    // Looking at the heart in the tree: E or Esc to step back.
    if (this.loveTree.looking) {
      this.player.rig.root.visible = false;
      this.prompt.show(this.loveTree.prompt);
      if (this.input.wasPressed('KeyE') || this.input.wasPressed('Escape')) this.leaveHeart();
      return;
    }
    // At the range: shooting, nothing else (Esc to stop early).
    this.paint.restingFov = this.range.fov;
    this.paint.frame(dt, this.timer.getElapsed());
    // Paintball: in first person, with shooter controls (see paintballClient.ts).
    if (this.paint.playing) {
      const moving = this.input.moveAxes();
      this.paint.controls(this.input, this.input.sprinting && (moving.x !== 0 || moving.y !== 0));
      this.player.crouching = this.paint.crouching;
      this.player.aiming = this.paint.aiming;
      this.player.rig.root.visible = false;
      // First person: look (and fire) almost straight up.
      this.orbit.minPitch = -1.4;
      this.orbit.setShot(this.paint.view());
      this.paintView = true;
    } else if (this.paintView) {
      // The match is over (or we quit): back to the usual camera.
      this.paintView = false;
      this.paint.crouch(false);
      this.player.crouching = false;
      this.player.aiming = false;
      this.player.rig.root.visible = true;
      this.orbit.resetLookLimit();
      this.orbit.setShot(null);
    }
    // On a gym machine: the workout, nothing else (Esc to stop).
    if (this.gym.busy) {
      this.prompt.show(undefined);
      this.gym.frame(this.input, this.timer.getElapsed(), dt);
      return;
    }
    if (this.range.frame(dt)) conn.send({ type: 'rangeDone' });
    if (this.range.busy) {
      this.prompt.show(undefined);
      this.player.rig.root.visible = false;
      this.orbit.setShot(this.range.shot());
      if (this.input.wasPressed('Escape') && this.range.escape()) conn.send({ type: 'rangeDone' });
      return;
    }
    // At the ring toss: throwing, nothing else (Esc to stop early).
    if (this.rings.busy) {
      this.prompt.show(undefined);
      this.player.rig.root.visible = false;
      this.orbit.setShot(this.rings.shot());
      this.ringView = true;
      this.rings.controls(this.input, dt, this.timer.getElapsed());
      if (this.input.wasPressed('Escape')) conn.send({ type: 'ringDone' });
      return;
    }
    if (this.ringView) {
      this.ringView = false;
      this.player.rig.root.visible = true;
      this.orbit.setShot(null);
    }
    const taken = new Set(this.perches.values());
    const free = (points: InteractionPoint[]) =>
      points.filter((p) => p.kind !== 'seat' || !taken.has(p.id));
    const decorating = this.homes.frame(this.input, dt);
    if (this.homes.playing) return this.prompt.show(undefined);
    // Decorating: through your own eyes, so you can point at things.
    if (this.homes.decorating) {
      this.orbit.minPitch = -1.2;
      this.orbit.setShot(this.homes.eyes());
      this.decorView = true;
    } else this.leaveDecorView();
    const near =
      findNearest(
        [
          ...free(this.homes.points()),
          ...free(this.interactions),
          ...this.jobs.mailPoints(),
          ...this.jobs.movePoints(),
          ...this.missions.points(),
          ...this.rangeLanes,
          GUN_POINT,
          WHEEL_POINT,
          ...ladderPoints(this.player),
          RINGS_POINT,
          HEART_POINT,
          ...(this.paint.playing ? [] : [this.paint.desk]),
          ...this.gym.points(this.me),
        ],
        this.player.x,
        this.player.z,
        this.player.level,
      ) ??
      this.cars.nearbyCar() ??
      this.air.nearby() ??
      this.boats.nearby();
    if (this.input.wasPressed('Space') && this.player.jump()) conn.send({ type: 'jump' });
    // F by an aircraft is for buying one, unless there's someone there to slap.
    if (near?.kind === 'aircraft' && this.input.wasPressed('KeyF')) this.air.toggleShop();
    if (near?.kind === 'boat' && this.input.wasPressed('KeyF')) this.boats.toggleShop();
    if (this.input.wasPressed('KeyF')) this.trySlap(conn);
    // Playing paintball: Esc quits the match (walking off the field does too).
    if (this.paint.playing && this.input.wasPressed('Escape')) this.paint.escape();
    const cashier = this.casino.cashier;
    const atCashier = near?.kind === 'cashier';
    if (atCashier && !this.atCashier && cashier) {
      cashier.greet(this.timer.getElapsed()); // the attendant waves as you walk up
    }
    this.atCashier = atCashier;
    const bar = this.casino.bar;
    const atBar = near?.kind === 'bar';
    if (atBar && !this.atBar && bar) bar.greet(this.timer.getElapsed());
    this.atBar = atBar;
    if (this.missions.panel.open) {
      this.prompt.show(undefined);
      if (near?.kind !== 'slick' || this.input.wasPressed('Escape')) this.missions.panel.close();
    } else if (this.gunPanel.open) {
      this.prompt.show(undefined);
      this.gunPanel.update(this.cash, this.guns.owned);
      if (near?.kind !== 'guns' || this.input.wasPressed('Escape')) this.gunPanel.close();
    } else if (this.cashierPanel.open) {
      this.prompt.show(undefined);
      if (!atCashier || this.input.wasPressed('Escape')) this.cashierPanel.close();
    } else if (this.barPanel.open) {
      this.prompt.show(undefined);
      if (!atBar || this.input.wasPressed('Escape')) this.barPanel.close();
    } else if (this.foodPanel.open) {
      this.prompt.show(undefined);
      if (near?.id !== this.foodPanel.station || this.input.wasPressed('Escape'))
        this.foodPanel.close();
    } else if (this.martPanel.open) {
      this.prompt.show(undefined);
      if (near?.kind !== 'mart' || this.input.wasPressed('Escape')) this.martPanel.close();
    } else if (this.cars.dealer.open) {
      this.prompt.show(undefined);
      if (near?.kind !== 'dealership' || this.input.wasPressed('Escape')) this.cars.dealer.close();
    } else if (this.air.shopOpen) {
      this.prompt.show(undefined);
      if (this.input.wasPressed('Escape')) this.air.closeShop();
    } else if (this.boats.shopOpen) {
      this.prompt.show(undefined);
      if (this.input.wasPressed('Escape')) this.boats.closeShop();
    } else if (this.jobsPanel.open) {
      this.prompt.show(undefined);
      if (near?.kind !== 'jobs' || this.input.wasPressed('Escape')) this.jobsPanel.close();
    } else if (this.sportsPanel.open) {
      this.prompt.show(undefined);
      if (near?.kind !== 'sportsbook' || this.input.wasPressed('Escape')) this.sportsPanel.close();
    } else if (this.shopPanel.open) {
      this.prompt.show(undefined);
      const at = this.shopPanel.which;
      if (near?.kind !== at || this.input.wasPressed('Escape')) this.shopPanel.close();
    } else if (decorating.busy) {
      this.prompt.show(decorating.prompt);
    } else if (this.homes.panelFrame(near, this.input)) {
      this.prompt.show(undefined);
    } else {
      // A full table with a patron in it: ask one to move along instead.
      const nudge = near?.kind === 'table' && this.nudgeable(near.id);
      this.prompt.show(
        nudge && near
          ? {
              ...near,
              label: 'nudge a patron for their seat',
              detail: 'They’ll grumble, but they’ll move',
            }
          : near,
      );
      if (nudge && near && this.input.wasPressed('KeyE')) {
        conn.send({ type: 'nudge', tableId: near.id });
      } else if (near && this.input.wasPressed('KeyE')) {
        if (near.kind === 'cashier') {
          this.cashierPanel.show(this.myName, { chips: this.wallet, cash: this.cash });
          this.orbit.setShot(this.stationShot('cashier'));
          if (cashier) showBubble(cashier.attendant.root, { text: 'Hi there!' });
        } else if (near.kind === 'bar') {
          this.openBar();
        } else if (near.kind === 'salon' || near.kind === 'tailor') {
          this.openShop(near.kind);
          const shop = this.shopOf(near.kind);
          if (shop) {
            shop.greet(this.timer.getElapsed());
            showBubble(shop.worker.root, {
              text: near.kind === 'salon' ? 'Hi hon! Take a look!' : 'Welcome to Threads!',
            });
          }
        } else if (near.kind === 'mart') {
          this.martPanel.show(this.cash);
          const shop = this.shopOf('mart');
          if (shop) {
            shop.greet(this.timer.getElapsed());
            showBubble(shop.worker.root, { text: 'Welcome to the Corner Mart!' });
          }
        } else if (near.kind === 'food') {
          const stall = near.id.slice('food-'.length);
          this.foodPanel.show(stall, this.cash);
          const cook = this.cookAt(stall);
          if (cook) {
            cook.playEmote('wave', this.timer.getElapsed());
            const line = [...FOOD_STALLS, PIER_STALL].find((s) => s.id === stall)?.greeting;
            if (line) showBubble(cook.root, { text: line });
          }
        } else if (near.kind === 'jobs') {
          this.jobsPanel.show(this.jobs.current, near.id);
        } else if (near.kind === 'sportsbook') {
          this.sportsPanel.show(this.wallet);
          conn.send({ type: 'sportsBoard' });
        } else if (near.kind === 'dealership') {
          this.cars.dealer.show(this.myName, this.cash, this.cars.garage);
          const shop = this.shopOf('dealership');
          this.orbit.setShot(this.stationShot('dealership'));
          this.cars.dealer.onSold = () => shop?.thank(this.timer.getElapsed());
          if (shop) {
            shop.greet(this.timer.getElapsed());
            showBubble(shop.worker.root, { text: 'Hey hey! Welcome to Chip Motors!' });
          }
        } else if (near.kind === 'car') {
          this.cars.interact(near);
        } else if (near.kind === 'aircraft' || near.kind === 'edge') {
          if (near.kind === 'edge') this.sendPosition();
          this.air.interact(near);
        } else if (near.kind === 'boat') {
          this.boats.interact(near);
        } else if (near.kind === 'tv') {
          this.casino.tvs.flip(near.id); // just on your screen
          sound.play('tv');
        } else if (near.kind === 'heart') {
          this.orbit.setShot(this.loveTree.look(this.player));
          sound.play('love');
        } else if (near.kind === 'seat') {
          conn.send({ type: 'perch', seatId: near.id });
        } else if (near.kind === 'home') {
          this.homes.use(near);
        } else if (near.kind === 'workout') {
          conn.send({ type: 'gymStart', spot: near.id });
        } else if (near.kind === 'gym') {
          conn.send({ type: 'buyShake' });
        } else if (near.kind === 'paint') {
          conn.send({ type: 'paintJoin' });
        } else if (near.kind === 'guns') {
          this.guns.letGo();
          this.gunPanel.show(this.cash, this.guns.owned);
        } else if (near.kind === 'slick') {
          this.missions.panel.show();
        } else if (near.kind === 'vault') {
          this.missions.useVault();
        } else if (near.kind === 'bank') {
          const shop = this.shopOf('bank');
          if (shop) {
            shop.greet(this.timer.getElapsed());
            showBubble(shop.worker.root, { text: 'The vault? Very safe. Please don’t touch it.' });
          }
        } else if (near.kind === 'range') {
          conn.send({ type: 'rangeStart', lane: Number(near.id.replace('lane-', '')) });
        } else if (near.kind === 'ride') {
          conn.send({ type: 'rideWheel' });
        } else if (near.kind === 'ladder') {
          this.sendPosition();
          conn.send({ type: 'pierLadder' });
        } else if (near.kind === 'rings') {
          conn.send({ type: 'ringStart' });
        } else if (near.kind === 'move') {
          conn.send({ type: near.id === 'take' ? 'moveTake' : 'movePut' });
        } else if (near.kind === 'mail') {
          conn.send({ type: 'deliverMail', houseId: near.id });
        } else {
          conn.send({ type: 'sit', tableId: near.id });
        }
      }
    }
    if (this.profilePanel.open && this.input.wasPressed('Escape')) this.profilePanel.close();

    // Send our position at the server's tick rate, only when it changed.
    this.sendTimer += dt;
    if (this.sendTimer >= 1 / SEND_RATE) {
      this.sendTimer = 0;
      this.sendPosition();
    }
  }

  /** Done decorating: back to the usual camera. */
  private leaveDecorView(): void {
    if (!this.decorView) return;
    this.decorView = false;
    this.orbit.resetLookLimit();
    this.orbit.setShot(null);
  }

  /** What you see and hear of the water: everyone's ripples, your splashes and strokes. */
  private swimFrame(time: number, moving: boolean): void {
    const { player } = this;
    const deep = player.inDeep;
    if (deep !== this.wasSwimming) {
      this.wasSwimming = deep;
      this.strokeAt = time;
      if (deep) toast(this.ui, '🏊 Swimming uses stamina: hold Shift to go faster');
    }
    if (deep && moving && time - this.strokeAt > 0.75) {
      this.strokeAt = time;
      sound.play('stroke');
    }
    const feet = [player.rig.root, ...this.remotes.rigs()].filter((r) => r.visible);
    this.ripples.update(
      time,
      feet.map((r) => r.position),
    );
  }

  /** Guns: only out in the open, on your feet, with nothing else in your paws. */
  private gunFrame(free: boolean, dt: number): void {
    const { player, guns } = this;
    const can =
      free &&
      !player.seated &&
      player.level === 0 &&
      !player.inDeep &&
      underTheSky(player.focus) &&
      !this.homes.inside &&
      !this.paint.playing &&
      !this.range.busy &&
      !this.gym.busy &&
      !this.foodPanel.open &&
      !this.moving.isCarrying(this.me);
    if (!can) guns.putAway();
    else if (this.holding && !guns.gun) {
      if (this.input.wasPressed('KeyQ')) toast(this.ui, 'Your paws are full: X puts it down');
    } else guns.controls(this.input, this.orbit.state.yaw + Math.PI, dt);
    player.facing = guns.up ? this.orbit.state.yaw + Math.PI : null;
    if (!this.paint.playing) player.aiming = guns.aiming;
    this.orbit.shoulder = guns.aiming ? 1 : guns.gun ? 0.5 : 0;
  }

  /** Tell the server where we are, if that's changed. */
  private sendPosition(): void {
    const { x, z, rotY } = this.player;
    const last = this.lastSent;
    if (x === last.x && z === last.z && Math.abs(rotY - last.rotY) <= 0.01) return;
    this.conn?.send({ type: 'move', x, z, rotY, seq: ++this.seq });
    this.lastSent = { x, z, rotY };
  }
}

/** Where you buy a gun. */
const GUN_POINT: InteractionPoint = {
  id: 'gun-stand',
  x: GUN_STAND.x - 1.6,
  z: GUN_STAND.z,
  radius: 2.4,
  label: 'see what’s for sale',
  detail: 'The Gun Stand',
  kind: 'guns',
  level: 0,
};

type WheelSeat = { x: number; y: number; z: number; rotY: number; lift: number };
/** Your eyes, sat in a cabin. */
const wheelEye = (seat: { x: number; y: number; z: number }) =>
  new THREE.Vector3(seat.x, seat.y + CABIN_BENCH + 0.95, seat.z);

const WHEEL_POINT: InteractionPoint = {
  id: 'big-wheel',
  x: WHEEL_GATE.x,
  z: WHEEL_GATE.z,
  radius: WHEEL_GATE.reach,
  label: 'ride the big wheel',
  detail: `${WHEEL_FARE} cash · stay on as long as you like`,
  kind: 'ride',
  level: 0,
};
/** Knocked flat with your feet at this height: where you lie (in the water, you float on it). */
const lieAt = (y: number) => (y < SEA_Y ? SEA_Y - 0.12 : y);

/** The pier's ladders: down, if you're up on it, or up, if you're in the water. */
const ladderPoints = (you: { x: number; z: number }): InteractionPoint[] =>
  PIER_LADDERS.map((l, i) => {
    const wet = inSea(you.x, you.z);
    return {
      id: `ladder-${i}`,
      ...(wet ? l.foot : l.top),
      radius: LADDER_REACH,
      label: wet ? 'climb up onto the pier' : 'dive in',
      detail: wet ? 'Up the ladder' : 'Mind the seagulls',
      kind: 'ladder',
      level: 0,
    };
  });
const RINGS_POINT: InteractionPoint = {
  id: 'ring-toss',
  x: RING_SPOT.x,
  z: RING_SPOT.z,
  radius: RING_SPOT.reach,
  label: 'play the ring toss',
  detail: `${RING_FEE} cash · ${RINGS} rings · gold wins a plush`,
  kind: 'rings',
  level: 0,
};

/** A small stable number from a string (an id), for per-player variety. */
function hashOf(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * Inside a shop, the camera stays in the room: it backs up to the walls (the front one too,
 * which isn't solid to the camera, being glass and a door) instead of out into the street.
 */
function shopReach(at: { x: number; z: number }) {
  const room = [...SHOP_INTERIORS.map((s) => s.room), SHOWROOM].find(
    (r) => at.x > r.minX && at.x < r.maxX && at.z > r.minZ && at.z < r.maxZ,
  );
  if (!room) return null;
  // The walkable room stops short of the walls; the camera can go nearly to them.
  const walls = {
    minX: room.minX - 0.4,
    maxX: room.maxX + 0.4,
    minZ: room.minZ - 0.2,
    maxZ: room.maxZ + 0.3,
  };
  return (from: { x: number; z: number }, dir: { x: number; z: number }) =>
    reachInBox(walls, from, dir);
}
