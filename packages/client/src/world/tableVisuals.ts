/**
 * What each table shows in 3D, so anyone walking past can watch: Hold'em and
 * blackjack cards on the felt, the roulette wheel spinning to the real result,
 * a slot machine's last pay line on its screen, and the craps dice and puck.
 */
import type {
  BlackjackView,
  CrapsView,
  RouletteView,
  SlotsView,
  TableView,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { sound } from '../audio/sound';
import type { Place } from '../audio/soundLogic';
import { cardParts } from '../ui/cards';
import { DICE_ROLL_MS, betSpot, feltSpotKey } from '../ui/crapsLogic';
import { ROULETTE_SPIN_MS, feltSpot, spotKey } from '../ui/rouletteLogic';
import { REEL_STOP_MS, SYMBOL_ICONS } from '../ui/slotsLogic';
import { angleAt, clickTimes, targetAngle } from '../ui/wheelLogic';
import { pegTimes } from '../ui/plinkoLogic';
import { raceFeed } from '../ui/horsesLogic';
import { HoldemVisual } from './holdemVisual';
import {
  BLACKJACK_DEALER_Z,
  BLACKJACK_FELT_Y,
  ROULETTE_FELT_Y,
  blackjackSpots,
  cardMesh,
  valueStack,
  type TableModel,
} from './tables';

export interface TableVisual {
  update(view: TableView): void;
  /** Forget everything (e.g. after leaving the lobby). */
  reset(): void;
}

/** Where a table is, for sounds that fade with distance. */
const placeOf = (model: TableModel): Place => ({
  x: model.layout.x,
  z: model.layout.z,
  level: model.layout.level ?? 0,
});

/** A card being dealt for each new card (a few at most, one after another). */
function dealSounds(model: TableModel, count: number): void {
  for (let i = 0; i < Math.min(count, 4); i++)
    setTimeout(() => sound.play('card', { at: placeOf(model) }), i * 120);
}

export function createVisual(model: TableModel): TableVisual {
  switch (model.layout.game) {
    case 'holdem': {
      const v = new HoldemVisual(model);
      let hand = -1;
      let cards = -1;
      return {
        update: (t) => {
          if (t.game !== 'holdem') return;
          v.update(t.state);
          const view = t.state;
          if (view.phase === 'waiting') return;
          const n = view.board.length + view.players.length * 2;
          // A new hand deals everyone's cards; then each street adds to the board.
          if (cards >= 0)
            dealSounds(model, view.handNumber !== hand ? view.players.length * 2 : n - cards);
          hand = view.handNumber;
          cards = n;
        },
        reset: () => {
          v.reset();
          hand = -1;
          cards = -1;
        },
      };
    }
    case 'blackjack':
      return new BlackjackVisual(model);
    case 'roulette':
      return new RouletteVisual(model);
    case 'slots':
      return new SlotsVisual(model);
    case 'craps':
      return new CrapsVisual(model);
    case 'wheel':
      return new WheelVisual(model);
    case 'plinko':
      return new PlinkoVisual(model);
    case 'horses':
      return new HorsesVisual(model);
  }
}

/** The race book: keeps the race feed (for its screen and the TVs) and sounds the start. */
class HorsesVisual implements TableVisual {
  private seen: number | null = null;

  constructor(private readonly model: TableModel) {}

  update(t: TableView): void {
    if (t.game !== 'horses') return;
    raceFeed.view = t.state;
    const started = t.state.run ? t.state.race : null;
    // The bugle as the gates open (not for a race already running when we arrived).
    if (
      started !== null &&
      this.seen !== null &&
      started !== this.seen &&
      t.state.phase === 'running'
    )
      sound.play('go', { at: placeOf(this.model) });
    this.seen = started ?? (this.seen === null ? -1 : this.seen);
  }

  reset(): void {
    this.seen = null;
    raceFeed.view = null;
  }
}

/** Each new plinko drop falls down the board, clicking on its pegs. */
class PlinkoVisual implements TableVisual {
  /** Drops already shown (null: none seen yet, so what's there now is old news). */
  private seen: Set<string> | null = null;

  constructor(private readonly model: TableModel) {}

  update(t: TableView): void {
    if (t.game !== 'plinko') return;
    const first = this.seen === null;
    const seen = (this.seen ??= new Set());
    for (const d of t.state.drops) {
      if (seen.has(d.commitment)) continue;
      seen.add(d.commitment);
      if (first) continue;
      this.model.dropChip?.(d.path);
      sound.play('plinko', { at: placeOf(this.model), ticks: pegTimes(d.path) });
    }
    // Forget drops that have scrolled off the board's list.
    if (seen.size > 40) this.seen = new Set(t.state.drops.map((d) => d.commitment));
  }

  reset(): void {
    this.seen = null;
  }
}

/** The prize wheel turns to the real result, clicking over its pegs as it slows. */
class WheelVisual implements TableVisual {
  private seen: string | null = null;
  private angle = 0;
  private frame = 0;

  constructor(private readonly model: TableModel) {}

  update(t: TableView): void {
    if (t.game !== 'wheel') return;
    // Watching a table with no result yet: its first result happens in front of us.
    if (!t.state.lastResult) {
      this.seen ??= '';
      return;
    }
    const r = t.state.lastResult;
    if (r.commitment === this.seen) return;
    const animate = this.seen !== null;
    this.seen = r.commitment;
    cancelAnimationFrame(this.frame);
    const from = this.angle;
    const to = targetAngle(from, r.slice);
    if (!animate) {
      this.angle = to;
      this.model.turnWheel?.(to);
      return;
    }
    sound.play('wheel', { at: placeOf(this.model), ticks: clickTimes(to - from) });
    const start = performance.now();
    const step = () => {
      this.angle = angleAt(from, to, performance.now() - start);
      this.model.turnWheel?.(this.angle);
      if (this.angle !== to) this.frame = requestAnimationFrame(step);
    };
    step();
  }

  reset(): void {
    this.seen = null;
    cancelAnimationFrame(this.frame);
  }
}

class CrapsVisual implements TableVisual {
  private seen: string | null = null;
  /**
   * The chips on the felt change when the dice land, not when the server rolls them (a
   * moment earlier): a bet that lost disappears, and one that won is paid, once you can
   * see why.
   */
  private holdUntil = 0;
  private latest: CrapsView | null = null;
  private landing: ReturnType<typeof setTimeout> | null = null;
  /** Everyone's chips on the felt, in their seat's color. */
  private readonly chips = new THREE.Group();
  private chipsKey = '';

  constructor(private readonly model: TableModel) {
    model.group.add(this.chips);
  }

  /** Lay out every bet on the table, rebuilt only when the bets change. */
  private placeChips(view: CrapsView): void {
    const key = JSON.stringify([view.bets, view.seats.map((s) => s?.id ?? null)]);
    if (key === this.chipsKey) return;
    this.chipsKey = key;
    this.chips.clear();
    const seatOf = new Map(view.seats.flatMap((s, i) => (s ? [[s.id, i] as const] : [])));
    // Players who stood up keep their bets riding: they go after the seated ones.
    const away = Object.keys(view.bets).filter((id) => !seatOf.has(id));
    const order = (id: string) => seatOf.get(id) ?? view.seats.length + away.indexOf(id);
    // Players take turns on each spot (in seat order), so stacks there sit side by side.
    const onSpot = new Map<string, string[]>();
    for (const id of Object.keys(view.bets).sort((a, b) => order(a) - order(b)))
      for (const bet of view.bets[id]!) {
        const players = onSpot.get(feltSpotKey(bet)) ?? [];
        if (!players.includes(id)) players.push(id);
        onSpot.set(feltSpotKey(bet), players);
      }
    for (const [id, bets] of Object.entries(view.bets)) {
      const seat = seatOf.get(id);
      const slot = order(id);
      // Along the line bets, your chips sit in front of your chair.
      const chair = seat === undefined ? undefined : this.model.seats[seat];
      const local = chair ? this.model.group.worldToLocal(chair.clone()) : null;
      const x = Math.max(-2.6, Math.min(2.6, local ? local.x : -2 + slot * 0.6));
      for (const bet of bets) {
        const at = betSpot(bet, x, onSpot.get(feltSpotKey(bet))!.indexOf(id));
        // The real chips that make the bet, each colored by its value.
        valueStack(this.chips, at.x, CRAPS_FELT_Y, at.z, bet.amount, 0.72);
      }
    }
  }

  update(t: TableView): void {
    if (t.game !== 'craps') return;
    this.latest = t.state;
    const r = t.state.lastRoll;
    if (r && r.commitment !== this.seen) {
      // Rolls we saw happen are thrown; one from before we arrived just lies there.
      const thrown = this.seen !== null;
      this.model.rollDice?.(r.dice, thrown);
      if (thrown) {
        sound.play('dice', { at: placeOf(this.model), duration: DICE_ROLL_MS });
        this.holdUntil = performance.now() + DICE_ROLL_MS;
        if (this.landing) clearTimeout(this.landing);
        this.landing = setTimeout(() => {
          this.landing = null;
          if (this.latest) this.placeChips(this.latest);
        }, DICE_ROLL_MS);
      }
      this.seen = r.commitment;
    } else if (!r) this.seen ??= '';
    if (performance.now() >= this.holdUntil) this.placeChips(t.state);
    this.model.setPoint?.(t.state.point);
  }

  reset(): void {
    if (this.landing) clearTimeout(this.landing);
    this.landing = null;
    this.holdUntil = 0;
    this.latest = null;
    this.seen = null;
    this.chips.clear();
    this.chipsKey = '';
  }
}

/** The craps felt's surface (chip stacks start here). */
const CRAPS_FELT_Y = 1.155;
const FELT_Y = 1.19;
const cardAt = (
  layer: THREE.Object3D,
  card: string | null,
  x: number,
  z: number,
  rot: number,
  i: number,
) => {
  const p = card ? cardParts(card) : { rank: 'back', suit: '' };
  cardMesh(layer, p.rank, p.suit, x, FELT_Y + 0.003 * i, z, rot);
};

class BlackjackVisual implements TableVisual {
  private readonly layer = new THREE.Group();
  private lastKey = '';
  private cards = -1;

  constructor(private readonly model: TableModel) {
    model.group.add(this.layer);
  }

  update(t: TableView): void {
    if (t.game !== 'blackjack') return;
    const view: BlackjackView = t.state;
    const key = JSON.stringify([
      view.phase,
      view.dealer,
      view.players,
      view.bets,
      view.pairBets,
      view.threesBets,
      view.insurance,
    ]);
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.layer.clear();
    const cards =
      view.dealer.length +
      view.players.reduce((n, p) => n + p.hands.reduce((m, x) => m + x.cards.length, 0), 0);
    if (this.cards >= 0 && cards > this.cards) dealSounds(this.model, cards - this.cards);
    this.cards = cards;

    // The dealer's cards, fanned a little overlapped just in front of the chip tray (clear
    // of the rules printed on the felt).
    view.dealer.forEach((c, i) =>
      cardAt(this.layer, c, (i - (view.dealer.length - 1) / 2) * 0.26, BLACKJACK_DEALER_Z, 0, i),
    );
    const spots = blackjackSpots(view.seats.length);
    /** An amount on the felt in real chips, each colored by its value. */
    const chips = (at: THREE.Vector3, amount: number, nudge = 0, facing = 0) =>
      valueStack(
        this.layer,
        at.x + Math.cos(facing) * nudge,
        BLACKJACK_FELT_Y - 0.02,
        at.z - Math.sin(facing) * nudge,
        amount,
        0.8,
      );

    view.seats.forEach((seat, i) => {
      const at = spots[i];
      if (!seat || !at) return;
      const spot = at.cards;
      const facing = at.facing;
      const p = view.players.find((x) => x.id === seat.id);
      if (!p) {
        // Bet down, waiting for the deal: the chips sit in the betting circle.
        const bet = view.bets[seat.id];
        if (bet) chips(at.bet, bet);
        const pairs = view.pairBets?.[seat.id];
        if (pairs) chips(at.pairs, pairs);
        const threes = view.threesBets?.[seat.id];
        if (threes) chips(at.threes, threes);
        return;
      }
      // 21+3 the same way, and insurance on the insurance line (paid beside it).
      if (p.threes && (p.threes.result !== null || view.phase !== 'result'))
        chips(at.threes, p.threes.bet);
      if (p.threes && p.threes.payout > 0)
        chips(at.threes, p.threes.payout - p.threes.bet, 0.26, facing);
      // The dealer collects insurance as soon as they've peeked and play goes on: it shows while
      // the offer's open, and again when it paid.
      if (p.insurance && (view.insurance || p.insurance.payout > 0))
        chips(at.insurance, p.insurance.bet);
      if (p.insurance && p.insurance.payout > 0)
        chips(at.insurance, p.insurance.payout - p.insurance.bet, 0.26, facing);
      // Perfect Pairs: the chips sit in their circle till it's settled; a pair is paid beside them.
      if (p.pairs && (p.pairs.result !== null || view.phase !== 'result'))
        chips(at.pairs, p.pairs.bet);
      if (p.pairs && p.pairs.payout > 0)
        chips(at.pairs, p.pairs.payout - p.pairs.bet, -0.26, facing);
      p.hands.forEach((hand, h) => {
        // The chips stay in the circle till the hand is settled: a win is paid beside them,
        // a loss is taken away, a push stays put.
        const handOffset = (h - (p.hands.length - 1) / 2) * 0.32;
        if (hand.outcome === null || hand.payout > 0) chips(at.bet, hand.bet, handOffset, facing);
        if (hand.outcome !== null && hand.payout > hand.bet)
          chips(at.bet, hand.payout - hand.bet, handOffset + 0.24, facing);
      });
      p.hands.forEach((hand, h) => {
        const handOffset = (h - (p.hands.length - 1) / 2) * 0.5;
        hand.cards.forEach((c, k) => {
          const along = handOffset + (k - (hand.cards.length - 1) / 2) * 0.16;
          cardAt(
            this.layer,
            c,
            spot.x + Math.cos(facing) * along,
            spot.z - Math.sin(facing) * along,
            facing,
            k,
          );
        });
      });
    });
  }

  reset(): void {
    this.lastKey = '';
    this.cards = -1;
    this.layer.clear();
  }
}

class RouletteVisual implements TableVisual {
  private seen: string | null = null;
  /** Everyone's chips on the felt, in their seat's color. */
  private readonly chips = new THREE.Group();
  private chipsKey = '';

  constructor(private readonly model: TableModel) {
    model.group.add(this.chips);
  }

  /** Lay out every bet on the felt, rebuilt only when the bets change. */
  private placeChips(view: RouletteView): void {
    const key = JSON.stringify([view.bets, view.seats.map((s) => s?.id ?? null)]);
    if (key === this.chipsKey) return;
    this.chipsKey = key;
    this.chips.clear();
    const seatOf = new Map(view.seats.flatMap((s, i) => (s ? [[s.id, i] as const] : [])));
    const away = Object.keys(view.bets).filter((id) => !seatOf.has(id));
    const order = (id: string) => seatOf.get(id) ?? view.seats.length + away.indexOf(id);
    // Players take turns on each spot (in seat order), so their stacks sit side by side.
    const onSpot = new Map<string, number>();
    for (const id of Object.keys(view.bets).sort((a, b) => order(a) - order(b))) {
      for (const bet of view.bets[id]!) {
        const k = spotKey(bet);
        const slot = onSpot.get(k) ?? 0;
        onSpot.set(k, slot + 1);
        const at = feltSpot(bet, slot);
        valueStack(this.chips, at.x, ROULETTE_FELT_Y, at.z, bet.amount, 0.55);
      }
    }
  }

  update(t: TableView): void {
    if (t.game !== 'roulette') return;
    this.placeChips(t.state);
    // Watching a table with no result yet: its first result happens in front of us.
    if (!t.state.lastResult) {
      this.seen ??= '';
      return;
    }
    const r = t.state.lastResult;
    if (r.commitment === this.seen) return;
    // Spins we saw happen animate; a result from before we arrived just sits there.
    this.model.spinTo?.(r.number, this.seen !== null);
    if (this.seen !== null)
      sound.play('rouletteSpin', { at: placeOf(this.model), duration: ROULETTE_SPIN_MS });
    this.seen = r.commitment;
  }

  reset(): void {
    this.seen = null;
  }
}

class SlotsVisual implements TableVisual {
  private seen: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly model: TableModel) {}

  update(t: TableView): void {
    if (t.game !== 'slots') return;
    // Watching a table with no result yet: its first result happens in front of us.
    if (!t.state.lastResult) {
      this.seen ??= '';
      return;
    }
    const r: NonNullable<SlotsView['lastResult']> = t.state.lastResult;
    if (r.commitment === this.seen) return;
    const delay = this.seen === null ? 0 : REEL_STOP_MS[2];
    if (this.seen !== null) sound.play('reels', { at: placeOf(this.model), stops: REEL_STOP_MS });
    this.seen = r.commitment;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.model.showLine?.(r.line.map((s) => SYMBOL_ICONS[s])), delay);
  }

  reset(): void {
    this.seen = null;
    clearTimeout(this.timer);
  }
}
