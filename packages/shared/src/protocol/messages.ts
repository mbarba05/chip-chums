/**
 * Network protocol between the game client and the server.
 *
 * Messages are JSON objects with a `type` field. Everything a CLIENT sends is
 * untrusted, so each client message has a Zod schema and the server parses
 * (never just casts) incoming data with `parseClientMessage`. Server
 * messages are plain TypeScript types: the client trusts its own server.
 */
import {
  MISSION_IDS,
  type MissionId,
  type MissionRecord,
  type MissionView,
  type VaultView,
} from '../world/missions';
import { GUN_IDS, type GunId } from '../world/weapons';
import { CAR_SIDES, type CarDents } from '../world/dents';
import type { MoveItem } from '../world/moving';
import type { RingRoundView } from '../world/pier';
import type { BodyStats, BodyView, GymStation } from '../world/body';
import { z } from 'zod';
import {
  FURNITURE_IDS,
  HOME_FLOORS,
  HOME_WALLS,
  MAX_CHANNEL,
  MAX_PLACED,
  TV_OFF,
  type Home,
  type HomeListing,
  type HomeView,
} from '../world/homes';
import { WEATHERS, type SkySetting } from '../world/sky';
import { MOD_MAX_GRANT, MOD_PLACE_IDS } from '../world/mod';
import { SCRATCH_TICKET_IDS, type ScratchTicketId } from '../core/lottery';
import { DRINK_IDS, type DrinkId, type DrinkStatus } from '../core/bar';
import type { ExchangeDirection } from '../core/economy';
import { EYEWEAR, FACIAL_HAIR, FITS, HAIRSTYLES, HATS, TOPS } from '../core/wardrobe';
import type { TableView } from './views';
import { TRACK_IDS, type TrackId } from '../world/speedway';
import type { Medal, TrialBests } from '../world/trials';
import type { CupScore } from '../world/cup';
import type { Slip } from '../world/racers';
import { SPORTS_LIMITS, type SportsBet, type SportsBoard } from '../sports/sportsbook';
import { COOKED } from '../core/homeFood';
import { GLOW_IDS, RIM_IDS, type CarMods } from '../world/carMods';
import { CAR_MODEL_IDS, type CarModelId, type Garage, type TheftStage } from '../world/cars';
import { AIRCRAFT_IDS, type AircraftId, type ChutePose } from '../world/aircraft';
import { BOAT_IDS, type BoatId } from '../world/boats';
import {
  JOB_IDS,
  type JobId,
  type JobView,
  type ValetGuestView,
  type ValetTask,
} from '../world/jobs';

// ---------------------------------------------------------------------------
// shared pieces

export const MAX_NAME_LENGTH = 16;
export const MAX_CHAT_LENGTH = 200;
export const LOBBY_CAPACITY = 24;

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i, 'Expected a #rrggbb color');

export const SPECIES = ['cat', 'bunny', 'raccoon', 'bear', 'fox'] as const;
export type Species = (typeof SPECIES)[number];

/**
 * How a player's character looks: species, fur and outfit color, and the
 * wardrobe from the shops in town (all optional: unset is the plain default).
 */
export const avatarSchema = z.object({
  species: z.enum(SPECIES),
  fur: hexColor,
  outfit: hexColor,
  top: z.enum(TOPS).optional(),
  fit: z.enum(FITS).optional(),
  hat: z.enum(HATS).optional(),
  hatColor: hexColor.optional(),
  eyewear: z.enum(EYEWEAR).optional(),
  eyewearColor: hexColor.optional(),
  hair: z.enum(HAIRSTYLES).optional(),
  hairColor: hexColor.optional(),
  facial: z.enum(FACIAL_HAIR).optional(),
});
export type Avatar = z.infer<typeof avatarSchema>;

export const EMOTES = ['wave', 'cheer', 'laugh', 'cry', 'angry', 'heart'] as const;
export type Emote = (typeof EMOTES)[number];

const playerName = z
  .string()
  .trim()
  .min(1, 'Name is required')
  .max(MAX_NAME_LENGTH, `Names are at most ${MAX_NAME_LENGTH} characters`)
  .regex(/^[\p{L}\p{N} _'-]+$/u, "Names may use letters, numbers, spaces, _ - and '");

const finite = z.number().finite();
const chips = z.number().int().positive();

// Game-specific table actions ------------------------------------------------

const holdemAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('fold') }),
  z.object({ type: z.literal('check') }),
  z.object({ type: z.literal('call') }),
  z.object({ type: z.literal('raise'), to: chips }),
  z.object({ type: z.literal('allIn') }),
]);

const rouletteBet = z.discriminatedUnion('type', [
  z.object({ type: z.literal('straight'), number: z.number().int().min(0).max(36), amount: chips }),
  z.object({ type: z.enum(['red', 'black', 'odd', 'even', 'low', 'high']), amount: chips }),
  z.object({
    type: z.enum(['dozen', 'column']),
    index: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    amount: chips,
  }),
]);

const crapsPoint = z.union([
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(8),
  z.literal(9),
  z.literal(10),
]);
const die = z.number().int().min(1).max(6);
const crapsBet = z.discriminatedUnion('type', [
  z.object({ type: z.enum(['pass', 'dontPass', 'come', 'dontCome', 'field']), amount: chips }),
  z.object({
    type: z.literal('odds'),
    on: z.enum(['pass', 'dontPass', 'come', 'dontCome']),
    point: crapsPoint.optional(),
    amount: chips,
  }),
  z.object({ type: z.enum(['place', 'buy', 'lay']), number: crapsPoint, amount: chips }),
  z.object({
    type: z.literal('big'),
    number: z.union([z.literal(6), z.literal(8)]),
    amount: chips,
  }),
  z.object({
    type: z.literal('hard'),
    number: z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(10)]),
    amount: chips,
  }),
  z.object({
    type: z.literal('prop'),
    prop: z.enum(['any7', 'anyCraps', 'two', 'three', 'yo', 'twelve', 'horn', 'ce']),
    amount: chips,
  }),
  z.object({ type: z.literal('hop'), dice: z.tuple([die, die]), amount: chips }),
]);

export const tableActionSchema = z.discriminatedUnion('game', [
  z.object({ game: z.literal('holdem'), action: holdemAction }),
  z.object({
    game: z.literal('blackjack'),
    action: z.discriminatedUnion('type', [
      // `pairs`, `threes`: optional Perfect Pairs and 21+3 side bets, each up to the main bet.
      z.object({
        type: z.literal('bet'),
        amount: chips,
        pairs: chips.optional(),
        threes: chips.optional(),
      }),
      // insure / noInsurance: answering the insurance offer when the dealer shows an ace.
      z.object({ type: z.enum(['hit', 'stand', 'double', 'split', 'insure', 'noInsurance']) }),
    ]),
  }),
  z.object({
    game: z.literal('roulette'),
    action: z.object({ type: z.literal('bets'), bets: z.array(rouletteBet).min(1).max(20) }),
  }),
  z.object({ game: z.literal('slots'), action: z.object({ type: z.literal('spin'), bet: chips }) }),
  z.object({ game: z.literal('wheel'), action: z.object({ type: z.literal('spin'), bet: chips }) }),
  z.object({
    game: z.literal('plinko'),
    action: z.object({ type: z.literal('drop'), bet: chips }),
  }),
  z.object({
    game: z.literal('horses'),
    action: z.object({
      type: z.literal('bet'),
      runner: z.number().int().min(0).max(5),
      amount: chips,
    }),
  }),
  z.object({
    game: z.literal('craps'),
    action: z.discriminatedUnion('type', [
      z.object({ type: z.literal('bets'), bets: z.array(crapsBet).min(1).max(6) }),
      // The shooter throws the dice (otherwise they're thrown when betting time runs out).
      z.object({ type: z.literal('roll') }),
      // Take a bet down (named by its spot, see craps.spotOf).
      z.object({ type: z.literal('remove'), spot: z.string().max(40) }),
      // Place, buy and hardway bets (and come odds) play on come-out rolls too.
      z.object({ type: z.literal('working'), working: z.boolean() }),
    ]),
  }),
]);
export type TableAction = z.infer<typeof tableActionSchema>;

// ---------------------------------------------------------------------------
// client → server

export const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('hello'),
    protocol: z.number().int(),
    name: playerName,
    avatar: avatarSchema,
    /** Saved account token from a previous visit; omitted on a first visit. */
    token: z.string().min(16).max(128).optional(),
    /** A transfer code from another device: signs in to that account instead. */
    transferCode: z.string().trim().min(8).max(16).optional(),
    /**
     * The player just made (or remade) this character in the creator: it
     * replaces the account's name and look instead of the account's winning.
     */
    remade: z.boolean().optional(),
  }),
  z.object({ type: z.literal('joinPublic') }),
  z.object({ type: z.literal('createPrivate') }),
  z.object({ type: z.literal('joinPrivate'), invite: z.string().trim().min(4).max(64) }),
  z.object({ type: z.literal('leaveLobby') }),
  z.object({
    type: z.literal('move'),
    x: finite,
    z: finite,
    rotY: finite,
    /** Client's increasing sequence number, echoed back so it can reconcile. */
    seq: z.number().int().nonnegative(),
  }),
  z.object({ type: z.literal('chat'), text: z.string().trim().min(1).max(MAX_CHAT_LENGTH) }),
  z.object({ type: z.literal('emote'), emote: z.enum(EMOTES) }),
  /** Slap the player beside you (see slap.ts). */
  z.object({ type: z.literal('slap'), targetId: z.string().max(64) }),
  /** Punch them: the first two of a run, before the big one (see weapons.ts). */
  z.object({ type: z.literal('punch'), targetId: z.string().max(64) }),
  /** Get a gun out (or put it away), buy one, and fire it: facing where, and who it hit. */
  z.object({ type: z.literal('drawGun'), gun: z.enum(GUN_IDS).nullable() }),
  z.object({ type: z.literal('buyGun'), gun: z.enum(GUN_IDS) }),
  z.object({
    type: z.literal('shoot'),
    yaw: z.number().finite(),
    /** Where each bullet ended up, for everyone to see. */
    ends: z
      .array(z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]))
      .min(1)
      .max(7),
    hits: z.array(z.object({ id: z.string().max(64), n: z.number().int().min(1).max(7) })).max(7),
  }),
  /** At the gym (see body.ts): start a set on a machine, finish it, or buy a protein shake. */
  z.object({ type: z.literal('gymStart'), spot: z.string().max(32) }),
  z.object({ type: z.literal('gymDone'), reps: z.number().int().min(0).max(1000) }),
  z.object({ type: z.literal('buyShake') }),
  /** Sign up at Splat Park's desk for a paintball match (see paintball.ts), or quit it. */
  z.object({ type: z.literal('paintJoin') }),
  z.object({ type: z.literal('paintLeave') }),
  /** Fire a paint ball the way you face (rotY). */
  z.object({
    type: z.literal('paintShot'),
    yaw: z.number().min(-20).max(20),
    /** Up (+) or down (−) the ball goes, in radians (level when left out). */
    pitch: z.number().min(-1.6).max(1.6).optional(),
    /** Where the others were on the shooter's screen: a little behind where they are by now. */
    seen: z
      .array(z.object({ id: z.string().max(64), x: finite, z: finite }))
      .max(16)
      .optional(),
  }),
  /** Crouching down (behind a bunker), or standing back up. */
  z.object({ type: z.literal('paintCrouch'), on: z.boolean() }),
  /** Pay for a round at a Chip Range lane (see range.ts). */
  z.object({ type: z.literal('rangeStart'), lane: z.number().int().min(0).max(9) }),
  /** A shot, `t` ms into the round: at a target (where on it, m from its middle) or at nothing. */
  z.object({
    type: z.literal('rangeShot'),
    t: z.number().min(0).max(120_000),
    hit: z
      .object({
        id: z.number().int().min(0).max(999),
        u: z.number().min(-5).max(5),
        v: z.number().min(-5).max(5),
      })
      .nullable(),
  }),
  /** Done (out of shots or time), or walking away: settle up. */
  z.object({ type: z.literal('rangeDone') }),
  z.object({ type: z.literal('sit'), tableId: z.string().max(32) }),
  z.object({ type: z.literal('stand') }),
  /** Hop! Only for show: it doesn't change where you can go. */
  z.object({ type: z.literal('jump') }),
  z.object({
    type: z.literal('tableAction'),
    tableId: z.string().max(32),
    action: tableActionSchema,
  }),
  z.object({ type: z.literal('ping'), t: finite }),
  /** Trade at the cashier: cash → chips, or chips → cash. */
  z.object({
    type: z.literal('exchange'),
    direction: z.enum(['buyChips', 'cashOut']),
    amount: z.number().int().positive().max(1_000_000),
  }),
  /** Ask for your stats and the leaderboard. */
  z.object({ type: z.literal('getProfile') }),
  /** Sit on a bar stool or lounge couch ('stand' gets up). */
  z.object({ type: z.literal('perch'), seatId: z.string().max(32) }),
  /** Get on the big wheel ('stand' gets off), and play the ring toss beside it. */
  z.object({ type: z.literal('rideWheel') }),
  /** Dive off the pier, or climb back up, at the ladder you're by. */
  z.object({ type: z.literal('pierLadder') }),
  z.object({ type: z.literal('ringStart') }),
  z.object({
    type: z.literal('ringThrow'),
    aim: z.number().min(-1).max(1),
    power: z.number().min(0).max(1),
  }),
  z.object({ type: z.literal('ringDone') }),
  /** Buy a drink at the bar (paid in cash). */
  z.object({ type: z.literal('buyDrink'), drink: z.enum(DRINK_IDS) }),
  /** Take a sip of the drink in your hand. */
  z.object({ type: z.literal('sip') }),
  /** Take a bite of the food in your hand. */
  z.object({ type: z.literal('bite') }),
  /** Put your drink (or food) down (it's gone). */
  z.object({ type: z.literal('putDown') }),
  /** Get a one-time code to sign in to this account on another device. */
  z.object({ type: z.literal('getTransferCode') }),
  // Cars: get in and out, drive (the pose, checked like walking), break into
  // a parked car (start, then report each mini-game), and the dealership.
  z.object({ type: z.literal('enterCar'), carId: z.string().max(32) }),
  z.object({ type: z.literal('exitCar') }),
  z.object({
    type: z.literal('drive'),
    seq: z.number().int().nonnegative(),
    x: finite,
    z: finite,
    rotY: finite,
    speed: finite,
  }),
  /** Press (on) and let go of (off) the horn: it blares for as long as it's held. */
  z.object({ type: z.literal('honk'), on: z.boolean().default(true) }),
  /** Your car just hit something: everyone hears the bang and sees the smoke. */
  z.object({
    type: z.literal('carCrash'),
    /** Which part of it, how hard (0 to 1), and whose car it was, if it was one. */
    side: z.enum(CAR_SIDES).optional(),
    hard: z.number().min(0).max(1).optional(),
    into: z.string().max(32).optional(),
  }),
  /** Caught a moving car by the corner: another player's, or one of a race's rivals. */
  z.object({
    type: z.literal('carBump'),
    target: z.union([
      z.object({ carId: z.string().max(32) }),
      z.object({ track: z.enum(TRACK_IDS), index: z.number().int().min(0).max(9) }),
    ]),
    /** Which way it sends them round (1: to their left). */
    turn: z.union([z.literal(1), z.literal(-1)]),
  }),
  /** Line up on a speedway track's grid (driving, near its start line). */
  z.object({ type: z.literal('joinRace'), track: z.enum(TRACK_IDS) }),
  /** Enter the Chip Cup (driving, near any track's start line). */
  z.object({ type: z.literal('joinCup') }),
  /** Start a time trial on a track, from by its start line. (leaveRace ends it.) */
  z.object({ type: z.literal('joinTrial'), track: z.enum(TRACK_IDS) }),
  /** Pull out of the race you're in (and the cup, if it's part of one). */
  z.object({ type: z.literal('leaveRace') }),
  /** Ask a patron (an NPC) to give up their seat at a full table: they move along, you sit. */
  z.object({ type: z.literal('nudge'), tableId: z.string().max(32) }),
  /** Start a shift (or switch to another job), at the job board. */
  z.object({ type: z.literal('startJob'), job: z.enum(JOB_IDS) }),
  /** Clock off. */
  z.object({ type: z.literal('quitJob') }),
  /** Take on a mission, beside Slick; or give it up. */
  z.object({ type: z.literal('startMission'), mission: z.enum(MISSION_IDS) }),
  z.object({ type: z.literal('quitMission') }),
  /** At the bank's vault: start on the lock, how that went, or fill a bag. */
  z.object({ type: z.literal('vault'), do: z.enum(['try', 'cracked', 'slipped', 'bag']) }),
  /** Valet: take a guest's keys, at their car by the front doors. */
  z.object({ type: z.literal('takeKeys'), carId: z.string().max(32) }),
  /** A mail carrier at a mailbox: post the letter for that house. */
  /** A mover: pick up the next thing (from the pile or the truck), or put it down (in the truck or at the new door). */
  z.object({ type: z.literal('moveTake') }),
  z.object({ type: z.literal('movePut') }),
  z.object({ type: z.literal('deliverMail'), houseId: z.string().max(32) }),
  z.object({ type: z.literal('stealCar'), carId: z.string().max(32) }),
  z.object({ type: z.literal('theftResult'), carId: z.string().max(32), ok: z.boolean() }),
  z.object({ type: z.literal('buyCar'), model: z.enum(CAR_MODEL_IDS), color: hexColor }),
  z.object({ type: z.literal('useCar'), carId: z.string().max(32) }),
  /** New plates for the stolen car you've driven into the mod shop: it's yours. */
  z.object({ type: z.literal('carPlates') }),
  /** Work on the car of yours you've driven into the mod shop (null takes something off). */
  z.object({
    type: z.literal('carWork'),
    color: hexColor.optional(),
    rims: z.enum(RIM_IDS).nullable().optional(),
    glow: z.enum(GLOW_IDS).nullable().optional(),
    tune: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    fix: z.literal(true).optional(),
  }),
  /** Sell one of your cars: at the dealership, or at home. */
  z.object({ type: z.literal('sellCar'), carId: z.string().max(32) }),
  // Aircraft at Chip Field (see aircraft.ts): climb in, fly (checked like driving), and down
  // again: out on the ground, or out in the air under a parachute.
  z.object({ type: z.literal('boardAircraft'), id: z.string().max(16) }),
  z.object({ type: z.literal('buyAircraft'), model: z.enum(AIRCRAFT_IDS) }),
  z.object({
    type: z.literal('fly'),
    seq: z.number().int().nonnegative(),
    x: finite,
    y: finite,
    z: finite,
    rotY: finite,
    pitch: finite,
    roll: finite,
    speed: finite,
  }),
  /** Get out: beside it on the ground, or into thin air. */
  z.object({ type: z.literal('leaveAircraft') }),
  /** Flew it into something. */
  z.object({ type: z.literal('crashAircraft') }),
  /** Where your parachute's got to, and that you're down. */
  z.object({ type: z.literal('chute'), x: finite, y: finite, z: finite }),
  z.object({ type: z.literal('chuteDown') }),
  // Boats at the pier (see boats.ts): climb in, sail (checked like driving), and out again.
  z.object({ type: z.literal('boardBoat'), id: z.string().max(16) }),
  z.object({ type: z.literal('buyBoat'), model: z.enum(BOAT_IDS) }),
  z.object({
    type: z.literal('sail'),
    seq: z.number().int().nonnegative(),
    x: finite,
    z: finite,
    rotY: finite,
    speed: finite,
  }),
  z.object({ type: z.literal('leaveBoat') }),
  /** Jump off the edge of a roof, with a parachute. */
  z.object({ type: z.literal('jumpOff') }),
  // Your house (see homes.ts): buy one at its door, go in and out, furnish it, and use it.
  z.object({ type: z.literal('homeBuy'), houseId: z.string().max(32) }),
  z.object({
    type: z.literal('homeEnter'),
    ownerId: z.string().max(64),
    by: z.enum(['door', 'garage']),
  }),
  z.object({ type: z.literal('homeExit'), by: z.enum(['door', 'garage']) }),
  z.object({
    type: z.literal('homeItem'),
    op: z.enum(['buy', 'sell']),
    item: z.enum(FURNITURE_IDS),
  }),
  /** Where everything stands now (the server checks it all fits, and that it's yours). */
  z.object({
    type: z.literal('homeArrange'),
    items: z
      .array(
        z.object({
          item: z.enum(FURNITURE_IDS),
          x: finite,
          z: finite,
          turn: z.number().int().min(0).max(3),
        }),
      )
      .max(MAX_PLACED),
  }),
  z.object({
    type: z.literal('homeStyle'),
    wall: z.enum(HOME_WALLS).optional(),
    floor: z.enum(HOME_FLOORS).optional(),
  }),
  z.object({ type: z.literal('homeLock'), locked: z.boolean() }),
  /** Your wardrobe: keep what you have on in a slot, change into one, or clear it. */
  z.object({
    type: z.literal('homeOutfit'),
    op: z.enum(['save', 'wear', 'forget']),
    slot: z.number().int().min(0).max(20),
  }),
  z.object({ type: z.literal('homeSleep') }),
  /** Something out of the fridge, or a dish you cooked (and how it came out). */
  z.object({ type: z.literal('homeSnack'), item: z.string().max(32) }),
  z.object({ type: z.literal('homeCook'), dish: z.string().max(32), how: z.enum(COOKED) }),
  /** The TV's remote: anyone in the home can use it, and everyone there sees the same. */
  z.object({
    type: z.literal('homeTv'),
    channel: z.number().int().min(TV_OFF).max(MAX_CHANNEL),
  }),
  /** Drive a car out of your garage, or put the one you're driving in it. */
  z.object({ type: z.literal('homeDrive'), carId: z.string().max(32) }),
  z.object({ type: z.literal('homePark') }),
  /** The mod menu, for testing (see mod.ts): refused unless the server knows you as a mod. */
  z.object({
    type: z.literal('mod'),
    command: z.discriminatedUnion('op', [
      z.object({
        op: z.literal('give'),
        chips: z.number().int().positive().max(MOD_MAX_GRANT).optional(),
        cash: z.number().int().positive().max(MOD_MAX_GRANT).optional(),
      }),
      z.object({ op: z.literal('go'), place: z.enum([...MOD_PLACE_IDS, 'home', 'forsale']) }),
      z.object({
        op: z.literal('switch'),
        speed: z.boolean().optional(),
        sturdy: z.boolean().optional(),
      }),
      z.object({ op: z.literal('fixMe') }),
      z.object({ op: z.literal('restJobs') }),
      z.object({
        op: z.literal('sky'),
        hour: z.number().min(0).lt(24).optional(),
        /** 'auto': whatever it would be. */
        weather: z.enum([...WEATHERS, 'auto']).optional(),
      }),
    ]),
  }),
  /** Buy a new fur color at the salon, or an outfit at the clothing store. */
  z.object({ type: z.literal('restyle'), part: z.enum(['fur', 'outfit']), color: hexColor }),
  /** Buy a scratch-off ticket at the Corner Mart's register (paid in cash). */
  z.object({ type: z.literal('buyTicket'), ticket: z.enum(SCRATCH_TICKET_IDS) }),
  /** At the sportsbook: send me the board (the games, their odds, my bets). */
  z.object({ type: z.literal('sportsBoard') }),
  /** Bet chips on real games: one pick is a straight bet, more is a parlay. */
  z.object({
    type: z.literal('sportsBet'),
    picks: z
      .array(z.object({ gameId: z.string().min(1).max(64), side: z.enum(['home', 'away']) }))
      .min(1)
      .max(SPORTS_LIMITS.maxLegs),
    stake: z.number().int().min(SPORTS_LIMITS.minBet).max(SPORTS_LIMITS.maxBet),
  }),
  /** Done scratching a ticket: collect whatever it won. */
  z.object({ type: z.literal('claimTicket'), ticketId: z.string().min(1).max(32) }),
  /** Order something at a food court stall (eaten on the spot, paid in cash). */
  z.object({
    type: z.literal('buyFood'),
    stall: z.string().min(1).max(32),
    item: z.string().min(1).max(32),
  }),
  /** Buy a basket of look changes at the shop you're standing in (one shop's things only). */
  z.object({
    type: z.literal('buyLook'),
    changes: avatarSchema.omit({ species: true }).partial(),
  }),
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

export type ParseResult = { ok: true; message: ClientMessage } | { ok: false; error: string };

/** Safely parse raw text from a socket. Never throws. */
export function parseClientMessage(raw: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Message is not valid JSON' };
  }
  const result = clientMessageSchema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    return {
      ok: false,
      error: issue ? `${issue.path.join('.') || 'message'}: ${issue.message}` : 'Invalid message',
    };
  }
  return { ok: true, message: result.data };
}

// ---------------------------------------------------------------------------
// server → client

/** Where an aircraft is, and which way up. */
export interface AirMove {
  id: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  pitch: number;
  roll: number;
  speed: number;
}

export interface AircraftView extends AirMove {
  model: AircraftId;
  /** Who's flying it, and who's hired it (theirs till it's back on its stand). */
  pilot: string | null;
  hirer: string | null;
}

/** Where a boat is. */
export interface BoatMove {
  id: string;
  x: number;
  z: number;
  rotY: number;
  speed: number;
}

export interface BoatView extends BoatMove {
  model: BoatId;
  /** Who's at the wheel, and who's hired it (theirs till it's back at its mooring). */
  skipper: string | null;
  hirer: string | null;
}

/** A police officer on foot. */
export interface OfficerSnapshot {
  id: string;
  x: number;
  z: number;
  rotY: number;
  doing: 'chase' | 'grab' | 'look' | 'back' | 'down' | 'shoot';
}

/** A car in the lobby, as everyone sees it. */
export interface CarSnapshot extends CarMods {
  id: string;
  model: CarModelId;
  color: string;
  x: number;
  z: number;
  rotY: number;
  /**
   * Parked on the street (anyone can steal it), someone's own car, a guest's car
   * a valet is looking after (ownerId is the valet: only they can drive it), or one that
   * comes with a job (the mail truck: ownerId is the carrier). Or one of the townsfolk's, out
   * for a drive (its driver is the car's own id, until somebody takes it off them).
   */
  kind: 'street' | 'owned' | 'valet' | 'work' | 'police' | 'traffic';
  /** A police car with its siren going. */
  siren?: boolean;
  /** A valet guest's car: the guest beside it, or waiting at the valet stand for it. */
  guest?: ValetGuestView | null;
  /** The owner's name, for owned cars. */
  ownerName: string | null;
  /** The player who owns it (if they're here), who's driving it, who hot-wired it. */
  ownerId: string | null;
  driver: string | null;
  hotwiredBy: string | null;
  /** Someone's breaking in right now (door open, hood up). */
  breakIn: boolean;
  /** How bashed about it is (not there: not at all). */
  dents?: CarDents;
  /** There's a crate of cheese strapped to it. */
  cargo?: boolean;
}

export interface PlayerSnapshot {
  id: string;
  name: string;
  avatar: Avatar;
  x: number;
  z: number;
  rotY: number;
  /** Table the player is seated at, if any. */
  tableId: string | null;
  /** True for AI casino patrons run by the server. */
  npc: boolean;
  /** Drink in hand, how drunk, napping. */
  drink: DrinkStatus;
  /** Lounge seat (bar stool, couch) the player is sitting on, if any. */
  perch: string | null;
  /** Which floor they're on (0 is the ground floor). */
  level: number;
  /** The gun they've got out, if they have. */
  gun?: GunId;
  /** The job they're working, if on a shift (they wear its uniform). */
  job?: JobId | null;
}

export type LobbyKind = 'public' | 'private';

export interface LobbyInfo {
  id: string;
  kind: LobbyKind;
  name: string;
  /** Private lobbies only: short code and link friends can use to join. */
  inviteCode: string | null;
  capacity: number;
}

export type GameKind =
  'holdem' | 'blackjack' | 'roulette' | 'slots' | 'craps' | 'wheel' | 'horses' | 'plinko';

/**
 * Betting limits for a table. For Hold'em, `minBet` is the big blind (the
 * small blind is half) and `maxBet` is the largest stack you can bring to
 * the table (the max buy-in). For the other games they limit each bet.
 */
export interface TableStakes {
  minBet: number;
  maxBet: number;
}

export interface TableInfo {
  id: string;
  game: GameKind;
  /** Display name, e.g. "High Limit Blackjack". */
  name: string;
  stakes: TableStakes;
  seats: number;
  /** Player id in each seat, in seat order (null = empty), so clients can place avatars. */
  occupants: Array<string | null>;
}

export type ErrorCode =
  | 'bad_message'
  | 'protocol_mismatch'
  | 'not_ready'
  | 'lobby_full'
  | 'lobby_not_found'
  | 'not_in_lobby'
  | 'table_not_found'
  | 'table_full'
  | 'not_seated'
  | 'illegal_action'
  | 'insufficient_chips'
  | 'too_far'
  | 'signed_in_elsewhere'
  | 'bad_transfer_code'
  | 'rate_limited';

export interface PlayerStats {
  /** Rounds played across all games (a hand, a spin, a blackjack round). */
  roundsPlayed: number;
  roundsByGame: Record<GameKind, number>;
  /** Most chips won (profit) in a single round. */
  biggestWin: number;
  /** Total chips won minus lost at the tables. */
  netWinnings: number;
  /** Health and fitness (see body.ts); missing on accounts from before the gym. */
  body?: BodyStats;
  /** Chip Cups won at the speedway (missing: none). */
  cupsWon?: number;
  /** Giant plushes won at the ring toss (missing: none). */
  plushWon?: number;
  /** Best time-trial laps (missing: none). */
  trials?: TrialBests;
  /** Guns bought at Chip Range (missing: none). */
  guns?: GunId[];
  /** Missions pulled off for Slick, and when he'll next have each (missing: none). */
  missions?: MissionRecord;
}

export interface LeaderboardEntry {
  name: string;
  /** Chips plus cash. */
  worth: number;
  you: boolean;
}

/** A paintball match, as everyone sees it. */
export interface PaintMatchView {
  endsAt: number;
  fighters: Array<{ id: string; name: string; bot: boolean; color: string; score: number }>;
}

export type ServerMessage =
  | {
      type: 'welcome';
      playerId: string;
      /** Your character as the account has it (made once; changed only in town). */
      name: string;
      avatar: Avatar;
      protocol: number;
      chips: number;
      cash: number;
      /** Save this and send it in the next hello to come back to the same account. */
      token: string;
      /** True the first time this account was created. */
      isNew: boolean;
      /** Free chips granted on this visit (first visit of the UTC day), or 0. */
      dailyBonus: number;
    }
  | { type: 'error'; code: ErrorCode; message: string }
  | {
      type: 'lobbyJoined';
      lobby: LobbyInfo;
      you: string;
      players: PlayerSnapshot[];
      tables: TableInfo[];
    }
  | { type: 'lobbyLeft' }
  | { type: 'playerJoined'; player: PlayerSnapshot }
  | { type: 'playerLeft'; playerId: string }
  /** Batched positions of every player who moved since the last tick. */
  | {
      type: 'positions';
      tick: number;
      players: Array<{ id: string; x: number; z: number; rotY: number; level: number }>;
    }
  /** Sent only to the mover when the server rejected or corrected a move. */
  | { type: 'correction'; seq: number; x: number; z: number; level: number }
  | { type: 'chat'; from: string; name: string; text: string }
  | { type: 'emote'; from: string; emote: Emote }
  | { type: 'tableUpdate'; table: TableInfo }
  /** Game state for one table, already filtered to what this player may see. */
  | ({ type: 'tableState'; tableId: string } & TableView)
  /** The sportsbook: the games on the board with their odds, and your bets. */
  | { type: 'sportsBoard'; board: SportsBoard }
  /** Sports bets of yours that have been settled (already paid into your chips). */
  | { type: 'sportsResults'; results: SportsBet[] }
  /** Your balances changed (a bet, a payout, the cashier). */
  | { type: 'wallet'; chips: number; cash: number }
  | { type: 'exchanged'; direction: ExchangeDirection; amount: number }
  | { type: 'drinkBought'; drink: DrinkId }
  /** Someone sat on a bar stool or couch (seatId), or got up (null). */
  | { type: 'perched'; playerId: string; seatId: string | null }
  /** Someone jumped (everyone but the jumper sees this; they already did). */
  | { type: 'jumped'; playerId: string }
  /** Your round at the range: its targets come from `seed` (rangeTargets). */
  | { type: 'rangeRound'; lane: number; seed: number }
  /** Someone's arms are full (a mover carrying something), or empty again. */
  | { type: 'carrying'; playerId: string; item: MoveItem | null }
  /** Your health and fitness (see body.ts). */
  | { type: 'body'; body: BodyView }
  /** Someone ran out of health and keeled over where they stood. */
  | { type: 'fainted'; playerId: string; x: number; z: number }
  /** Someone's on a gym machine (or got off it: null). */
  | { type: 'gymUse'; playerId: string; spot: string | null }
  /** Your set's done: how it went and what it earned. */
  | { type: 'gymResult'; station: GymStation; reps: number; xp: number; leveled: boolean }
  /** The paintball match on now (or none): when it ends (server ms), and who's in it. */
  | { type: 'paintMatch'; match: PaintMatchView | null }
  /** Where the computer players are on the field. */
  | {
      type: 'paintBots';
      bots: Array<{ id: string; x: number; z: number; rotY: number; crouched: boolean }>;
    }
  /** A player crouched down or stood up. */
  | { type: 'paintCrouch'; id: string; on: boolean }
  /** A paint ball: who fired it, from and to, and who it splatted (if anyone). */
  | {
      type: 'paintSplat';
      by: string;
      from: { x: number; z: number };
      to: { x: number; z: number };
      /** How high it left and where it ended (meters off the ground). */
      fromY: number;
      toY: number;
      hit: string | null;
      /** Who it burst on without counting: just back in, and safe for a moment. */
      safe?: string | null;
    }
  /** Back in after a tag, here (or, joining, put on the field). */
  | { type: 'paintRespawn'; id: string; x: number; z: number }
  /** Your match is over: how you did, what it paid, and the scoreboard. */
  | {
      type: 'paintResult';
      tags: number;
      outs: number;
      rank: number;
      prize: number;
      board: Array<{ name: string; score: number; bot: boolean }>;
    }
  /** Your round's over: what it scored and paid, and your best this visit. */
  | { type: 'rangeResult'; score: number; hits: number; shots: number; prize: number; best: number }
  /** Someone fired at the range (for the bang). */
  | { type: 'rangeFired'; playerId: string; lane: number }
  /** Someone got slapped: flying from `from` to `to` (where they now are). */
  | {
      type: 'slapped';
      /** It was a shot that did it. */
      shot?: true;
      /** How long they're down (ms), if it's not the usual. */
      downMs?: number;
      by: string;
      target: string;
      from: { x: number; z: number };
      to: { x: number; z: number };
    }
  /** Someone was punched, and shoved back to here. */
  | { type: 'punched'; by: string; target: string; x: number; z: number }
  /** The mission you're on, and what's next (null: none). */
  | { type: 'mission'; mission: MissionView | null }
  /** It's over: paid, or why not. */
  | { type: 'missionOver'; mission: MissionId; won: boolean; pay: number; why?: string }
  /** What you've done for Slick, and how long (ms) till he has each one again. */
  | {
      type: 'missionRecord';
      won: MissionRecord['won'];
      rest: Partial<Record<MissionId, number>>;
    }
  /** The bank's vault opened, shut, or has a bag less in it. */
  | { type: 'vaultIs'; vault: VaultView }
  /** The guns you own. */
  | { type: 'guns'; owned: GunId[] }
  /** Someone got a gun out, or put it away. */
  | { type: 'gunDrawn'; id: string; gun: GunId | null }
  /** Shots: who from (a player or an officer), where each bullet ended up, and who was hit. */
  | {
      type: 'shots';
      by: string;
      gun: GunId;
      ends: Array<[number, number, number]>;
      hit: string[];
      /** An officer's: who at, and where they were. They've moved on by the time you see it. */
      aimedAt?: { id: string; x: number; z: number };
    }
  | { type: 'restyled'; playerId: string; avatar: Avatar }
  /** Someone clocked on (job) or off (null): dress them in the uniform, or back in their own look. */
  | { type: 'onShift'; playerId: string; job: JobId | null }
  /** A scratch-off you bought: the nine amounts under the silver. */
  | { type: 'scratchTicket'; ticketId: string; ticket: ScratchTicketId; grid: number[] }
  /** A ticket you scratched paid out (0: no luck). */
  | { type: 'ticketPaid'; ticketId: string; prize: number }
  /** Someone bought food (it's in their paw now; their status says how much is left). */
  | { type: 'ate'; playerId: string; stall: string; item: string }
  /** Someone finished their food, the last bite. */
  | { type: 'finished'; playerId: string; stall: string; item: string }
  | { type: 'cars'; cars: CarSnapshot[] }
  | { type: 'carUpdate'; car: CarSnapshot }
  /** The aircraft, on arrival; then one that's changed hands or gone back to its stand. */
  | { type: 'aircraft'; aircraft: AircraftView[] }
  | { type: 'aircraftUpdate'; aircraft: AircraftView }
  /** Whatever's in the air (or taxiing), several times a second. */
  | { type: 'airMoves'; aircraft: AirMove[]; chutes: Array<ChutePose & { id: string }> }
  /** Yours isn't where you said: it's here. */
  | { type: 'airCorrection'; id: string; at: AirMove }
  /** Someone's under a parachute, from here (and whether they were thrown clear of a crash). */
  | { type: 'chuteOpen'; playerId: string; at: ChutePose; crash: ChutePose | null }
  | { type: 'chuteGone'; playerId: string }
  /** The boats, on arrival; then one that's changed hands or gone back to its mooring. */
  | { type: 'boats'; boats: BoatView[] }
  | { type: 'boatUpdate'; boat: BoatView }
  /** Whatever's under way, several times a second. */
  | { type: 'boatMoves'; boats: BoatMove[] }
  /** Yours isn't where you said: it's here. */
  | { type: 'boatCorrection'; at: BoatMove }
  | { type: 'carGone'; carId: string }
  /** A player threw one of the townsfolk out of their car: they're here, and running. */
  | { type: 'carjacked'; carId: string; by: string; x: number; z: number }
  /**
   * How wanted you are, and whether the police can see you. `why`: what's just happened.
   * `looking`: they're on their way to an alarm you set off, not knowing it was you.
   */
  | { type: 'wanted'; stars: number; seen: boolean; why?: string; looking?: boolean }
  /** Every police officer out of their car (each known by the car's id). Empty: none now. */
  | { type: 'officers'; officers: OfficerSnapshot[] }
  /** The police got you: what it cost, and whether they took the car. */
  | { type: 'busted'; stars: number; fine: number; impounded: boolean }
  | { type: 'carMoves'; cars: Array<{ id: string; x: number; z: number; rotY: number }> }
  | { type: 'carCorrection'; seq: number; carId: string; x: number; z: number; rotY: number }
  | { type: 'theftStage'; carId: string; stage: TheftStage; timeLimitMs: number }
  | { type: 'carAlarm'; carId: string }
  | { type: 'honk'; carId: string; on: boolean }
  | { type: 'carCrashed'; carId: string }
  /** A player's car was caught by the corner and spins out (a rival's spin comes in racerMoves). */
  | { type: 'spunOut'; carId: string; turn: 1 | -1 }
  /** A race at the speedway started, moved on or ended (null: no race there now). */
  | { type: 'race'; track: TrackId; race: RaceView | null }
  /**
   * Where the computer's racers are on a track, several times a second: which one, how far
   * they've gone, how far left of the middle, how fast that's changing, and their speed.
   */
  | { type: 'racerMoves'; track: TrackId; racers: RacerMove[] }
  /** A track's board of best times (each racer's best), on arrival and after every finish. */
  | { type: 'raceRecords'; track: TrackId; records: Array<{ name: string; ms: number }> }
  /** How many Chip Cups you've won (each is a trophy for your home). */
  | { type: 'cupsWon'; won: number }
  | { type: 'plushWon'; won: number }
  /** The round at the pier's ring toss (null: nobody's playing), and each ring thrown. */
  | { type: 'ringRound'; round: RingRoundView | null }
  | { type: 'ringThrown'; playerId: string; aim: number; power: number; hit: number | null }
  /** How your round went. */
  | {
      type: 'ringResult';
      score: number;
      hits: number;
      prize: number;
      plush: boolean;
      best: number;
    }
  /** Your best time-trial laps, when you join and as you beat them. */
  | { type: 'trialBests'; bests: TrialBests }
  /** You're in a time trial (with bronze, silver and gold to beat), or it's over (track null). */
  | { type: 'trial'; track: TrackId | null; goals: [number, number, number]; why?: string }
  /** A lap of your time trial, as the server timed it. `best`: your best yet. */
  | { type: 'trialLap'; track: TrackId; ms: number; medal: Medal; best: boolean }
  | { type: 'garage'; garage: Garage }
  /** Your own home, as saved (null: you haven't got one). */
  | { type: 'myHome'; home: Home | null }
  /** Whose homes are where in this lobby. */
  | { type: 'homes'; homes: HomeListing[] }
  /** You went into a home (yours or a friend's): you're here in it now. */
  | { type: 'homeEntered'; view: HomeView; x: number; z: number; rotY: number }
  /** The home you're in changed. */
  | { type: 'homeView'; view: HomeView }
  /** You're back out in town. */
  | { type: 'homeLeft'; x: number; z: number; rotY: number }
  /** Your job, and what it wants doing now (null: not working). */
  | { type: 'job'; job: JobView | null }
  /** A job just paid you: the fee, and the tip. */
  | { type: 'jobPaid'; fee: number; tip: number; roundDone?: boolean; shiftDone?: boolean }
  /** The shift's over: what it came to, and how long until you can work that job again. */
  | { type: 'shiftEnded'; job: JobId; earned: number; done: number; restMs: number }
  /** The cars that need a valet (sent to every valet on shift when it changes). */
  | { type: 'valetDesk'; tasks: ValetTask[] }
  /** A player's drink or drunkenness changed (sent to everyone in the lobby). */
  | { type: 'drinkStatus'; playerId: string; status: DrinkStatus }
  | { type: 'transferCode'; code: string; expiresAt: number }
  | {
      type: 'profile';
      name: string;
      /** Your own account's id (null: not saved). It can't be used to sign in. */
      accountId: string | null;
      stats: PlayerStats;
      leaderboard: LeaderboardEntry[];
    }
  /** You're a mod: super speed and no damage, on or off. Never sent to anyone else. */
  | { type: 'modMenu'; speed: boolean; sturdy: boolean }
  /** A mod's changed the time or the weather here (see sky.ts: the clock says the rest). */
  | ({ type: 'sky' } & SkySetting)
  /** The mod menu put you here. */
  | { type: 'modMoved'; x: number; z: number; rotY: number; level: number }
  | { type: 'pong'; t: number; serverTime: number };

export interface RacerMove {
  index: number;
  dist: number;
  off: number;
  drift: number;
  speed: number;
  /** What they're getting wrong just now, if anything (and which way round, in a spin). */
  slip?: Slip;
  turn?: 1 | -1;
}

/** A race at the speedway, as everyone sees it. */
export interface RaceView {
  track: TrackId;
  phase: 'gathering' | 'countdown' | 'racing' | 'done';
  /**
   * The race clock when this was sent (ms): negative before the green light
   * (counting up to it), then the time since.
   */
  clockMs: number;
  /** While gathering: ms until the countdown starts. */
  gatherMs: number;
  laps: number;
  racers: Array<{
    id: string;
    name: string;
    carId: string;
    slot: number;
    /** Laps done, and checkpoints passed on this one. */
    lap: number;
    checkpoint: number;
    /** Race time at the finish (ms), if finished. */
    finishMs: number | null;
    out: boolean;
    /** Where they finished, counting the rivals (1 = first), and the cash it paid. */
    place?: number | null;
    prize?: number;
  }>;
  /**
   * The computer's racers: which of the track's rivals, from which grid slot, and their race
   * time once home (ms). Where they are comes in racerMoves.
   */
  rivals: Array<{ index: number; slot: number; finishMs: number | null }>;
  /** How hard they push (see racePace): set from the fastest car on the grid at the countdown. */
  pace: number;
  /** The best race times on this track since the server started. */
  records: Array<{ name: string; ms: number }>;
  /** It's a race in the Chip Cup (with the cup's rivals, not the track's). */
  cup?: CupView;
}

/** The Chip Cup as it stands. */
export interface CupView {
  /** Which of its races this is (0: the first). */
  round: number;
  /** Everyone in it, leader first: a player (`id`) or one of CUP_RIVALS (`rival`). */
  table: Array<CupScore & { name: string; id: string | null; rival: number | null; prize: number }>;
  /** That was the last race. */
  over: boolean;
}
